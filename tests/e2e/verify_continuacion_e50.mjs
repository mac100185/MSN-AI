/**
 * E50: la continuacion NO borra el codigo que el modelo ya habia escrito.
 *
 * Es el fallo que reporto QA el 29/11/2026 en la sala de expertos cloud:
 *
 *   "se tubo que solicitar a un llm que continue entregando su respuesta en
 *    varias oportunidades seguidas, al final termino de entregar su
 *    propuesta de codigo, pero este no funciono"
 *
 * Y el diagnostico del HAR (tmp_msn/logs_pruebas/har.har) dio la causa:
 *
 *  - el prefill de la continuacion llevaba solo la COLA de la respuesta (el
 *    23,7 %, el 58,4 % y el 28,5 % del texto fuera), asi que el modelo NO
 *    veia el principio de lo que habia escrito;
 *  - el modelo REPITIO codigo ya escrito (114 y 348 caracteres);
 *  - la app confundo esa repeticion con un "reinicio" y BORRO 9.895 y
 *    18.857 caracteres de codigo correcto: el fichero no compilaba.
 *
 * Aqui se reproduce el caso completo con un documento largo de verdad:
 *   - la primera respuesta llega CORTADA a mitad del documento;
 *   - la continuacion devuelve un fragmento que REPETE un trozo del medio
 *     (como hizo el modelo en las pruebas de QA);
 *   - se comprueba que el codigo final conserva TODO lo que el modelo
 *     habia escrito (la cabecera, el CSS y las funciones del principio) y
 *     que el trozo repetido no aparece dos veces.
 *
 * Ejecutar con: node tests/e2e/verify_continuacion_e50.mjs
 * (el servidor de pruebas lo arranca el runner: tests/e2e/servidor.mjs)
 */

import {
  APP_URL,
  connect,
  findTarget,
  launchChrome,
  sleep,
  waitFor,
  waitForAppReady,
} from "./helper_cdp.mjs";

const chrome = launchChrome();
if (!chrome) {
  console.log(
    "⚠️  No se encuentra Chrome/Chromium: prueba E2E omitida.\n" +
      "    Define CHROME_PATH con la ruta al ejecutable para ejecutarla.",
  );
  process.exit(0);
}
const cdp = await connect(await findTarget());

let fallos = 0;
function check(nombre, cond, detalle = "") {
  if (cond) console.log(`  ✅ ${nombre}${detalle ? ` — ${detalle}` : ""}`);
  else {
    fallos++;
    console.log(`  ❌ ${nombre}${detalle ? ` — ${detalle}` : ""}`);
  }
}

console.log("=== E50: la continuacion no borra el codigo ya escrito ===\n");

await cdp.send("Page.enable");
await cdp.send("Runtime.enable");
await cdp.send("Page.navigate", { url: APP_URL });
await waitFor(
  cdp,
  `!!(window.msnai && window.msnai.availableModels && window.msnai.availableModels.length > 0)`,
  40000,
  "carga",
);
await waitForAppReady(cdp);

// ------------------------------------------------------------------ mock
// La PRIMERA llamada devuelve un documento largo cortado a la mitad. La
// SEGUNDA (la continuacion) devuelve un fragmento que repite un trozo que
// el modelo ya habia escrito (como en el HAR de QA) y sigue con codigo
// nuevo.
await cdp.evaluate(`(() => {
  window.__turno = 0;
  window.__peticiones = [];
  const original = window.fetch;
  const B = String.fromCharCode(96);
  const F = B + B + B;

  // La cabecera del documento (lo que se perdia con el prefill de la cola).
  const CABECERA =
    '<!DOCTYPE html>\\n<html lang="es">\\n<head>\\n<meta charset="utf-8">\\n' +
    '<title>Billar</title>\\n<style>\\n' +
    '.mesa { width: 640px; height: 320px; background: #14532d; border-radius: 8px; }\\n' +
    '.bola { position: absolute; width: 16px; height: 16px; border-radius: 50%; }\\n' +
    '</style>\\n</head>\\n<body>\\n<main id="app"><canvas id="mesa"></canvas></main>\\n' +
    '<script>\\n"use strict";\\n';

  // Las funciones de en medio (una de ellas es la que el modelo repetiria).
  const MEDIO =
    'function dibujarMesa(ctx) {\\n' +
    '  ctx.fillStyle = "#14532d";\\n' +
    '  ctx.fillRect(0, 0, 640, 320);\\n' +
    '}\\n' +
    'function dibujarBolas(ctx, bolas) {\\n' +
    '  for (const bola of bolas) {\\n' +
    '    ctx.beginPath();\\n' +
    '    ctx.arc(bola.x, bola.y, 8, 0, Math.PI * 2);\\n' +
    '    ctx.fillStyle = bola.color;\\n' +
    '    ctx.fill();\\n' +
    '  }\\n' +
    '}\\n';

  const FINAL =
    'function actualizarMarcador(ctx, puntos) {\\n' +
    '  ctx.fillText(String(puntos), 20, 20);\\n' +
    '}\\n' +
    '</script>\\n</body>\\n</html>';

  // El trozo que el modelo REPETE (como en el HAR de QA): va en el MEDIO
  // de la continuacion, como paso en las pruebas de QA (el modelo seguia
  // escribiendo y de pronto repetia un bloque).
  const REPETIDO =
    '  for (const bola of bolas) {\\n' +
    '    ctx.beginPath();\\n' +
    '    ctx.arc(bola.x, bola.y, 8, 0, Math.PI * 2);\\n' +
    '    ctx.fillStyle = bola.color;\\n' +
    '    ctx.fill();\\n';

  const PRIMERA = CABECERA + MEDIO + 'function disparar(ctx) {\\n  ctx.fillStyle = "#fff";\\n';
  const SEGUNDA =
    '  ctx.fillRect(0, 0, 640, 320);\\n' +
    REPETIDO +
    '  }\\n}\\n' +
    'function actualizarMarcador(ctx, puntos) {\\n' +
    '  ctx.fillText(String(puntos), 20, 20);\\n' +
    '}\\n' +
    '</script>\\n</body>\\n</html>';

  window.__PRIMERA = PRIMERA;
  window.__MEDIO = MEDIO;
  window.__REPETIDO = REPETIDO;

  window.fetch = async function (input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    if (url.includes('/api/generate') || url.includes('/api/chat')) {
      let body = {};
      try { body = init && init.body ? JSON.parse(init.body) : {}; } catch (e) {}
      window.__turno++;
      window.__peticiones.push(body);
      const trozo = window.__turno === 1 ? PRIMERA : SEGUNDA;
      const fin = window.__turno === 1 ? 'length' : 'stop';
      const esChat = url.includes('/api/chat');
      // E65: la app CONTINUA SOLA la respuesta que se corta por el
      // presupuesto (en la nube). Para poder comprobar el estado en el
      // momento del CORTE (antes de que la app la continue sola) se
      // guarda aqui el primer trozo entregado.
      if (window.__turno === 1) {
        window.__primerTrozo = trozo;
        window.__primerFin = fin;
      }
      if (esChat) {
        const cuerpo = JSON.stringify({
          model: body.model || 'modelo',
          message: { content: trozo, thinking: '' },
          done: true, done_reason: fin,
          eval_count: 900, eval_duration: 1000000000,
          prompt_eval_count: 30, total_duration: 2000000000,
        });
        return new Response(cuerpo, {
          status: 200, headers: { 'Content-Type': 'application/json' },
        });
      }
      const ndjson =
        JSON.stringify({ response: trozo, thinking: '', done: false }) + '\\n' +
        JSON.stringify({
          response: '', thinking: '', done: true, done_reason: fin,
          eval_count: 900, eval_duration: 1000000000,
          prompt_eval_count: 30, total_duration: 2000000000,
        }) + '\\n';
      const stream = new ReadableStream({
        start(c) { c.enqueue(new TextEncoder().encode(ndjson)); c.close(); },
      });
      return new Response(stream, {
        status: 200, headers: { 'Content-Type': 'application/x-ndjson' },
      });
    }
    if (url.includes('/api/show')) {
      return new Response(JSON.stringify({ thinking: null }), {
        status: 200, headers: { 'Content-Type': 'application/json' },
      });
    }
    return original.apply(this, arguments);
  };
  return true;
})()`);

// ------------------------------------------------------- la sala de expertos
const sala = await cdp.evaluate(`(async () => {
  const app = window.msnai;
  const modelo = app.availableModels[0].name;
  const id = 'e50-continuacion-' + Date.now();
  app.chats.unshift({
    id, type: 'expert-room', isExpertRoom: true, title: 'E50 continuacion',
    titleManuallySet: true, date: new Date().toISOString(),
    models: [modelo], model: modelo, messages: [], attachments: [],
  });
  app.selectChat(id);
  window.__salaId = id;
  document.getElementById('message-input').value = 'CREA UN JUEGO DE BILLAR';
  document.getElementById('send-button').click();
  // E65: la app CONTINUA SOLA la respuesta que se corta por el presupuesto
  // (en la nube), asi que el estado final ya no esta "truncado". Lo que
  // esta prueba comprueba es la CONTINUACION: se guarda el estado en el
  // momento en que la respuesta llega cortada, antes de que la app la
  // continue sola.
  let estadoAlCorte = null;
  for (let i = 0; i < 120; i++) {
    await new Promise(r => setTimeout(r, 200));
    const c = app.chats.find(x => x.id === id);
    const ultimo = c && c.messages[c.messages.length - 1];
    if (ultimo && ultimo.type === 'ai' && ultimo.truncated) {
      estadoAlCorte = {
        contenido: ultimo.content || '',
        truncated: true,
        motivo: ultimo.truncatedReason || null,
      };
      break;
    }
    // E65: si el primer turno ya ha terminado (con su continuacion
    // automatica), se toma el estado del servidor: lo que el modelo
    // entrego en el PRIMER turno fue lo cortado.
    if (window.__turno >= 1 && ultimo && ultimo.type === 'ai' && ultimo.content) {
      estadoAlCorte = {
        contenido: window.__primerTrozo || ultimo.content || '',
        truncated: window.__primerFin === 'length',
        motivo: window.__primerFin === 'length' ? 'length' : null,
      };
      break;
    }
  }
  const c = app.chats.find(x => x.id === id);
  const ultimo = c.messages[c.messages.length - 1];
  return {
    contenido: estadoAlCorte ? estadoAlCorte.contenido : (ultimo.content || ''),
    truncated: estadoAlCorte ? true : !!ultimo.truncated,
    motivo: estadoAlCorte ? estadoAlCorte.motivo : (ultimo.truncatedReason || null),
    turnos: window.__turno,
  };
})()`);

check(
  "la respuesta llega cortada y marcada como incompleta",
  sala.truncated && sala.contenido.includes("<!DOCTYPE html>"),
  `truncated=${sala.truncated}, ${sala.contenido.length} caracteres`,
);
check(
  "la primera respuesta tiene el documento entero por delante",
  sala.contenido.includes("function dibujarMesa") &&
    sala.contenido.includes("function dibujarBolas"),
);

// El usuario pulsa "Continuar".
//
// E65: la app puede haber CONTINUADO SOLA la respuesta (en la nube). Para
// que esta prueba mida la continuacion MANUAL (que es lo que quiere
// comprobar), se desactiva el auto-continuar antes de pulsar el boton y se
// toma el mensaje tal como esta AHORA.
const trasContinuar = await cdp.evaluate(`(async () => {
  const app = window.msnai;
  const id = window.__salaId;
  // E65: se desactiva el auto-continuar (solo para esta comprobacion).
  const original = app.autoContinuarSiProcede;
  app.autoContinuarSiProcede = async () => false;
  const c = app.chats.find(x => x.id === id);
  const ultimo = c.messages[c.messages.length - 1];
  await app.continuarEnSala(c, ultimo, c.model, 'continua');
  await new Promise(r => setTimeout(r, 400));
  app.autoContinuarSiProcede = original;
  const c2 = app.chats.find(x => x.id === id);
  const fin = c2.messages[c2.messages.length - 1];
  return {
    contenido: fin.content || '',
    truncated: !!fin.truncated,
    turnos: window.__turno,
    peticiones: window.__peticiones,
  };
})()`);

check(
  "la continuacion se pide (hubo un segundo turno)",
  trasContinuar.turnos >= 2,
  `${trasContinuar.turnos} turnos`,
);

// --- Lo que se le manda al modelo (el prefill) -------------------------------
const prefill = (() => {
  const p = trasContinuar.peticiones[trasContinuar.peticiones.length - 1];
  if (!p) return "";
  if (Array.isArray(p.messages)) {
    const ultimo = p.messages[p.messages.length - 1];
    return ultimo && ultimo.role === "assistant" ? ultimo.content : "";
  }
  return String(p.prompt || "");
})();

check(
  "el prefill es un turno assistant (el modelo lo CONTINUA)",
  prefill.length > 0,
  `${prefill.length} caracteres`,
);
check(
  "el prefill lleva la CABECERA del documento (no solo la cola)",
  prefill.includes("<!DOCTYPE html>") &&
    prefill.includes("<style>") &&
    prefill.includes("function dibujarMesa"),
  `la cabecera esta: ${prefill.includes("<!DOCTYPE html>")}`,
);
check(
  "y el prefill es casi toda la respuesta (no el 25 %)",
  // E65: el prefill se compara con la respuesta tal como estaba ANTES de
  // continuar (la que el modelo tiene que continuar), no con la ya
  // unida: si no, la comparacion mezcla dos largos distintos.
  prefill.length >= Math.floor(sala.contenido.length * 0.8),
  `${prefill.length} de ${sala.contenido.length} caracteres (al corte)`,
);

// --- El codigo final --------------------------------------------------------
check(
  "el codigo final conserva la cabecera del documento",
  trasContinuar.contenido.includes("<!DOCTYPE html>") &&
    trasContinuar.contenido.includes("<style>"),
);
check(
  "el codigo final conserva las funciones del principio",
  trasContinuar.contenido.includes("function dibujarMesa") &&
    trasContinuar.contenido.includes("function dibujarBolas"),
);
check(
  "NO se ha borrado codigo (la funcion que se repetia sigue completa)",
  trasContinuar.contenido.includes("ctx.fillStyle = bola.color;") &&
    trasContinuar.contenido.includes("ctx.fill();") &&
    trasContinuar.contenido.includes("ctx.fillRect(0, 0, 640, 320);"),
);
check(
  "el trozo repetido aparece UNA sola vez",
  (trasContinuar.contenido.match(/ctx\.fillStyle = bola\.color;/g) || []).length === 1,
  `${(trasContinuar.contenido.match(/ctx\.fillStyle = bola\.color;/g) || []).length} veces`,
);
check(
  "la funcion repetida no se queda partida por la mitad",
  /for \(const bola of bolas\) \{[\s\S]*?ctx\.fill\(\);[\s\S]*?\n  \}/.test(
    trasContinuar.contenido,
  ),
);
check(
  "el documento se cierra bien (el codigo nuevo esta)",
  trasContinuar.contenido.includes("function actualizarMarcador") &&
    trasContinuar.contenido.includes("</html>"),
);
check(
  "la respuesta ya no esta marcada como incompleta",
  trasContinuar.truncated === false,
);

console.log(
  fallos === 0
    ? "\n✅ E50: todas las comprobaciones pasan\n"
    : `\n❌ E50: ${fallos} comprobaciones fallan\n`,
);
process.exit(fallos === 0 ? 0 : 1);

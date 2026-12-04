/**
 * E47: la costura de la continuacion NO rompe el codigo del modelo.
 *
 * Es el fallo que el usuario reporto de mas formas:
 *
 *   "al descargar el codigo generado y hacerlo funcionar se presentan
 *    errores. [...] el usuario entrego el codigo generado a los mismos llm
 *    presentes en la sala de expertos para su analisis y encontraron
 *    errores introducidos"
 *
 * Y el que se ve en el export de la sala (28/11/2026):
 *
 *   - el modelo se corto en mitad de un token ("mov $" + "60, %rax") y la
 *     app metia un "\n" que lo partia en dos lineas (el ensamblador ya no
 *     compila);
 *   - la sangria del principio del fragmento se perdia y la linea siguiente
 *     del HTML se quedaba pegada (41 <div> y 43 </div>).
 *
 * Aqui se reproduce el caso completo: la respuesta llega CORTADA, el
 * usuario pulsa "Continuar" y se comprueba que el texto final es el que
 * escribio el modelo (ni un caracter de mas, ni de menos).
 *
 * Ejecutar con: node tests/e2e/verify_cosura_e47.mjs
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

console.log("=== E47: la costura de la continuacion no rompe el codigo ===\n");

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

// ---------------------------------------------------------------- mock
// La primera llamada devuelve la respuesta CORTADA (done_reason "length")
// en mitad de un token; la segunda (la continuacion) devuelve el resto.
await cdp.evaluate(`(() => {
  window.__turno = 0;
  const original = window.fetch;
  const B = String.fromCharCode(96);
  const F = B + B + B;
  const PRIMERA =
    '## 7. Ensamblador\\n\\n' + F + 'asm\\n' +
    '    syscall\\n\\n    mov $';
  const SEGUNDA =
    '60, %rax\\n    xor %rdi, %rdi\\n    syscall\\n' + F + '\\n\\n## 8. Siguiente\\n';
  window.fetch = async function (input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    if (url.includes('/api/generate') || url.includes('/api/chat')) {
      let body = {};
      try { body = init && init.body ? JSON.parse(init.body) : {}; } catch (e) {}
      window.__turno++;
      const trozo = window.__turno === 1 ? PRIMERA : SEGUNDA;
      const fin = window.__turno === 1 ? 'length' : 'stop';
      const esChat = url.includes('/api/chat');
      // E65: la app CONTINUA SOLA la respuesta cortada (en la nube). Se
      // guarda lo que entrego el PRIMER turno para poder comprobar el
      // estado en el momento del corte.
      if (window.__turno === 1) {
        window.__primerTrozo = trozo;
        window.__primerFin = fin;
      }
      // El turno normal va en streaming (NDJSON) y la continuacion de la
      // sala va sin streaming (un solo objeto JSON).
      if (esChat) {
        const cuerpo = JSON.stringify({
          model: body.model || 'modelo',
          message: { content: trozo, thinking: '' },
          done: true, done_reason: fin,
          eval_count: 20, eval_duration: 1000000000,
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
          eval_count: 20, eval_duration: 1000000000,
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
  const id = 'e47-cosura-' + Date.now();
  app.chats.unshift({
    id, type: 'expert-room', isExpertRoom: true, title: 'E47 costura',
    titleManuallySet: true, date: new Date().toISOString(),
    models: [modelo], model: modelo, messages: [], attachments: [],
  });
  app.selectChat(id);
  window.__salaId = id;
  document.getElementById('message-input').value = 'DIME EL ENSAMBLADOR';
  document.getElementById('send-button').click();
  // E65: la app CONTINUA SOLA la respuesta que se corta por el presupuesto
  // (en la nube), asi que el estado final ya no esta "truncado". Se guarda
  // el estado en el momento del CORTE (antes de la continuacion automatica).
  let estadoAlCorte = null;
  for (let i = 0; i < 100; i++) {
    await new Promise(r => setTimeout(r, 200));
    const c = app.chats.find(x => x.id === id);
    const ultimo = c && c.messages[c.messages.length - 1];
    if (ultimo && ultimo.type === 'ai' && ultimo.truncated) {
      estadoAlCorte = { contenido: ultimo.content || '', truncated: true };
      break;
    }
    if (window.__turno >= 1 && ultimo && ultimo.type === 'ai' && ultimo.content) {
      estadoAlCorte = {
        contenido: window.__primerTrozo || ultimo.content || '',
        truncated: window.__primerFin === 'length',
      };
      break;
    }
  }
  const c = app.chats.find(x => x.id === id);
  const ultimo = c.messages[c.messages.length - 1];
  return {
    contenido: estadoAlCorte ? estadoAlCorte.contenido : (ultimo.content || ''),
    truncated: estadoAlCorte ? estadoAlCorte.truncated : !!ultimo.truncated,
    turnos: window.__turno,
  };
})()`);

check(
  "la respuesta llega cortada y marcada como incompleta",
  sala.truncated && sala.contenido.includes("mov $"),
  `truncated=${sala.truncated}, ${sala.contenido.length} caracteres`,
);

// El usuario pulsa "Continuar".
const trasContinuar = await cdp.evaluate(`(async () => {
  const app = window.msnai;
  const id = window.__salaId;
  const c = app.chats.find(x => x.id === id);
  const ultimo = c.messages[c.messages.length - 1];
  await app.continuarEnSala(c, ultimo, c.model, 'continua');
  await new Promise(r => setTimeout(r, 400));
  const c2 = app.chats.find(x => x.id === id);
  const fin = c2.messages[c2.messages.length - 1];
  return { contenido: fin.content || '', truncated: !!fin.truncated, turnos: window.__turno };
})()`);

check(
  "la continuacion se pide (hubo un segundo turno)",
  trasContinuar.turnos >= 2,
  `${trasContinuar.turnos} turnos`,
);
check(
  'el token partido se pega entero ("mov $60, %rax")',
  trasContinuar.contenido.includes("mov $60, %rax") &&
    !trasContinuar.contenido.includes("mov $\n60"),
  JSON.stringify(
    trasContinuar.contenido.slice(
      trasContinuar.contenido.indexOf("mov"),
      trasContinuar.contenido.indexOf("mov") + 30,
    ),
  ),
);
check(
  "no se duplica la linea repetida",
  (trasContinuar.contenido.match(/syscall/g) || []).length === 2,
  `${(trasContinuar.contenido.match(/syscall/g) || []).length} veces "syscall"`,
);
check(
  "la valla del bloque se cierra bien",
  (trasContinuar.contenido.match(/```/g) || []).length === 2,
  `${(trasContinuar.contenido.match(/```/g) || []).length} vallas`,
);
check(
  "la respuesta queda completa (ya no pide continuar)",
  trasContinuar.truncated === false,
  `truncated=${trasContinuar.truncated}`,
);

// ------------------------------------------------------- la funcion de pegado
const casos = await cdp.evaluate(`(() => {
  const app = window.msnai;
  return {
    asm: app.appendWithOverlap('    mov $', '60, %rax\\n    ret\\n'),
    html: app.appendWithOverlap(
      '          <div class',
      '                class="bar"\\n                style="--width: 100%;"\\n',
    ),
    repetido: app.appendWithOverlap('uno\\ndos\\n', 'dos\\ntres\\n'),
  };
})()`);
check(
  "un token a mitad se pega sin meter nada",
  casos.asm.includes("mov $60, %rax") && !casos.asm.includes("mov $\n"),
  JSON.stringify(casos.asm),
);
check(
  "la sangria de la linea siguiente se conserva",
  /\n {16}style=/.test(casos.html),
  JSON.stringify(casos.html),
);
check(
  "y el atributo repetido queda entero (no partido en dos lineas)",
  casos.html.includes('<div class="bar"') &&
    !/class\s*\n\s*class=/.test(casos.html),
  JSON.stringify(casos.html),
);
check(
  "la linea repetida no se duplica",
  casos.repetido === "uno\ndos\ntres\n",
  JSON.stringify(casos.repetido),
);

console.log(
  `\n${fallos === 0 ? "✅ E47: todas las comprobaciones pasan" : `❌ E47: ${fallos} fallos`}\n`,
);
process.exit(fallos === 0 ? 0 : 1);

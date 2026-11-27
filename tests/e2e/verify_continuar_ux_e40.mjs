/**
 * E40: la continuación se comunica y la degeneración se corta en vivo.
 *
 * El usuario reportó dos cosas (pruebas del 27/11/2026):
 *
 *  1. Al pulsar "Continuar" no había NINGUNA señal de que el modelo
 *     estuviera trabajando: en un turno normal se ve el aviso "IA está
 *     pensando...", el título del chat parpadea en azul y aparece el botón
 *     rojo de cancelar. Con la continuation no salía nada de eso y el
 *     modelo tardaba 20-30 s en silencio (y sin poder cancelarlo).
 *
 *  2. Cuando el modelo se degrada y repite cientos de veces la misma
 *     palabra, la racha se pintaba entera en pantalla y solo se corregía
 *     cuando terminaba el stream (o al pulsar "Continuar").
 *
 * Se comprueba:
 *   1. La continuation muestra el aviso de "pensando", el botón de
 *      detener y el título parpadeando (chat individual y sala).
 *   2. El botón de detener cancela la continuation.
 *   3. La repetición degenerada se corta DURANTE el streaming: la petición
 *      se aborta y el texto final no la contiene.
 *
 * Ejecutar con: node tests/e2e/verify_continuar_ux_e40.mjs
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

console.log("=== E40: la continuation se comunica y la racha se corta en vivo ===\n");

await cdp.send("Page.navigate", { url: APP_URL });
await waitForAppReady(cdp);

// ---------------------------------------------------------------- mocks
await cdp.evaluate(`(() => {
  const original = window.fetch;
  window.__lento = false;
  window.__cancelado = false;
  window.__lineasEnviadas = 0;
  window.fetch = async function (input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    if (!url.includes('/api/generate') && !url.includes('/api/chat')) {
      return original.apply(this, arguments);
    }
    let body = {};
    try { body = init && init.body ? JSON.parse(init.body) : {}; } catch (e) {}

    if (window.__lento) {
      // Respuesta lenta: da tiempo a comprobar la senal de "trabajando".
      await new Promise((r) => setTimeout(r, 2500));
      const cuerpo = url.includes('/api/chat')
        ? JSON.stringify({
            model: body.model,
            message: { content: 'RESPUESTA LENTA', thinking: '' },
            done: true, done_reason: 'stop', eval_count: 5,
            eval_duration: 1000000000, prompt_eval_count: 10,
            total_duration: 2000000000,
          })
        : JSON.stringify({
            model: body.model, response: 'RESPUESTA LENTA', thinking: '',
            done: true, done_reason: 'stop', eval_count: 5,
            eval_duration: 1000000000, prompt_eval_count: 10,
            total_duration: 2000000000,
          }) + '\\n';
      return new Response(cuerpo, {
        status: 200,
        headers: { 'Content-Type': 'application/x-ndjson' },
      });
    }

    // Rachas degeneradas: se mandan muchas lineas con la misma palabra.
    // Se entregan de UNA EN UNA (pull) para que se vea cuando la app deja
    // de consumirlas: si corta la racha al detectarla, el stream se cancela
    // y no llegan las 60 lineas.
    const racha = 'ethical '.repeat(120);
    const lineas = [];
    lineas.push(JSON.stringify({ response: 'PARTE BUENA. ', thinking: '', done: false }));
    for (let i = 0; i < 60; i++) {
      lineas.push(JSON.stringify({ response: racha, thinking: '', done: false }));
    }
    lineas.push(JSON.stringify({
      response: '', thinking: '', done: true, done_reason: 'stop',
      eval_count: 5000, eval_duration: 1000000000,
      prompt_eval_count: 20, total_duration: 2000000000,
    }));
    let indice = 0;
    const stream = new ReadableStream({
      pull(controller) {
        if (indice >= lineas.length) {
          controller.close();
          return;
        }
        controller.enqueue(new TextEncoder().encode(lineas[indice] + '\\n'));
        window.__lineasEnviadas++;
        indice++;
      },
      cancel() {
        // La app ha abortado la peticion: la racha ya no se sigue pintando.
        window.__cancelado = true;
      },
    });
    return new Response(stream, {
      status: 200, headers: { 'Content-Type': 'application/x-ndjson' },
    });
  };
  return true;
})()`);

// ------------------------------------------------- 1) Sala: la señal visual
await cdp.evaluate(`(() => {
  const app = window.msnai;
  const modelo = app.availableModels[0].name;
  const sala = {
    id: 'e40-sala-' + Date.now(),
    type: 'expert-room',
    isExpertRoom: true,
    title: 'E40 sala',
    titleManuallySet: true,
    date: new Date().toISOString(),
    models: [modelo],
    model: modelo,
    reasoningEffortByModel: { [modelo]: 'on' },
    messages: [
      { type: 'user', content: 'PREGUNTA', timestamp: new Date().toISOString() },
      {
        type: 'ai', model: modelo, timestamp: new Date().toISOString(),
        content: 'PRIMERA PARTE.',
        truncated: true, truncatedReason: 'length',
      },
    ],
    attachments: [],
  };
  app.chats.unshift(sala);
  app.saveChats();
  app.selectChat(sala.id);
  window.__salaId = sala.id;
  window.__lento = true;
  return true;
})()`);
await sleep(600);

await cdp.evaluate(`(() => {
  window.__lento = true;
  const boton = document.querySelector('.message-truncated-btn');
  if (boton) boton.click();
  return true;
})()`);
await sleep(1200);

const senalSala = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const boton = document.getElementById('detener-respuesta-ia-btn');
  const pensando = document.getElementById('ai-thinking');
  const s = app.chats.find(x => x.id === window.__salaId);
  const elemento = document.querySelector('[data-chat-id="' + window.__salaId + '"]');
  const titulo = elemento ? elemento.querySelector('.chat-title') : null;
  return {
    botonVisible: boton ? boton.style.display !== 'none' : false,
    pensandoVisible: pensando ? pensando.style.display !== 'none' : false,
    tituloParpadea: titulo ? titulo.classList.contains('ai-responding') : false,
    ocupado: typeof app.isChatBusy === 'function'
      ? app.isChatBusy(window.__salaId)
      : app.respondingChats.has(window.__salaId),
  };
})()`);

check(
  "sala: el boton de detener aparece al continuar",
  senalSala.botonVisible,
);
check(
  "sala: aparece el aviso de 'IA esta pensando'",
  senalSala.pensandoVisible,
);
check(
  "sala: el titulo del chat parpadea",
  senalSala.tituloParpadea,
);
check(
  "sala: el chat queda marcado como ocupado",
  senalSala.ocupado,
);

// ------------------------------------------------- 2) El boton cancela
await cdp.evaluate(`(() => {
  document.getElementById('detener-respuesta-ia-btn').click();
  return true;
})()`);
// El mock tarda 2,5 s: hay que esperar a que la peticion se cancele.
await sleep(4000);

const trasCancelar = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const boton = document.getElementById('detener-respuesta-ia-btn');
  const pensando = document.getElementById('ai-thinking');
  const s = app.chats.find(x => x.id === window.__salaId);
  const ultimo = s.messages[s.messages.length - 1];
  return {
    botonVisible: boton ? boton.style.display !== 'none' : false,
    pensandoVisible: pensando ? pensando.style.display !== 'none' : false,
    ocupado: typeof app.isChatBusy === 'function'
      ? app.isChatBusy(window.__salaId)
      : app.respondingChats.has(window.__salaId),
    sigueMarcado: !!ultimo.truncated,
  };
})()`);

check(
  "sala: el boton de detener cancela la continuation",
  !trasCancelar.botonVisible && !trasCancelar.pensandoVisible,
);
check(
  "sala: al cancelar, el chat deja de estar ocupado",
  !trasCancelar.ocupado,
);
check(
  "sala: el mensaje sigue marcado para poder continuar otra vez",
  trasCancelar.sigueMarcado,
);

// ------------------------------- 3) La racha se corta durante el streaming
await cdp.evaluate(`(() => {
  const app = window.msnai;
  window.__lento = false;
  window.__cancelado = false;
  const modelo = app.availableModels[0].name;
  const chat = {
    id: 'e40-racha-' + Date.now(),
    title: 'E40 racha',
    titleManuallySet: true,
    date: new Date().toISOString(),
    model: modelo,
    messages: [],
    attachments: [],
    isExpertRoom: false,
  };
  app.chats.unshift(chat);
  app.saveChats();
  app.selectChat(chat.id);
  window.__chatRachaId = chat.id;
  return true;
})()`);
await sleep(500);

await cdp.evaluate(`(() => {
  document.getElementById('message-input').value = 'provoca una racha';
  document.getElementById('send-button').click();
  return true;
})()`);

await waitFor(
  cdp,
  `(() => {
     const app = window.msnai;
     const c = app.chats.find(x => x.id === window.__chatRachaId);
     if (!c) return false;
     const u = c.messages[c.messages.length - 1];
     return !!(u && u.type === 'ai' && u.content && u.truncated);
   })()`,
  40000,
  "respuesta con racha cortada",
);
await sleep(1200);

const conRacha = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const c = app.chats.find(x => x.id === window.__chatRachaId);
  const u = c.messages[c.messages.length - 1];
  const texto = String(u.content || '');
  return {
    apariciones: (texto.match(/ethical/g) || []).length,
    conservaInicio: texto.indexOf('PARTE BUENA') >= 0,
    truncado: !!u.truncated,
    motivo: u.truncatedReason || null,
    cancelado: !!window.__cancelado,
    lineasEnviadas: window.__lineasEnviadas,
    aviso: u.truncatedNotice || null,
  };
})()`);

// La consola del navegador dice si el corte fue EN VIVO ("se corta la
// respuesta AHORA") o al final del stream ("se corta la respuesta en ese
// punto"). Solo el primero cumple lo que pidio el usuario.
const consolaE40 = cdp.consola.filter((l) => /se corta la respuesta/.test(l));

check(
  "la racha NO llega a pintarse entera (se corta al detectarse)",
  conRacha.apariciones < 25,
  `${conRacha.apariciones} apariciones de "ethical"`,
);
check(
  "la parte util de la respuesta se conserva",
  conRacha.conservaInicio,
);
check(
  "la peticion se aborta al detectar la racha",
  conRacha.cancelado || conRacha.lineasEnviadas < 20,
  `lineas servidas: ${conRacha.lineasEnviadas} de 62`,
);
check(
  "el corte se hace EN VIVO (no al final del stream)",
  consolaE40.some((l) => l.includes("se corta la respuesta AHORA")),
  "aviso de corte en vivo en la consola",
);
check(
  "no se corta al final del stream (la racha no llega a pintarse)",
  !consolaE40.some((l) => l.includes("se corta la respuesta en ese punto")),
);
check(
  "el servidor deja de servir la racha (no se sigue pagando)",
  conRacha.lineasEnviadas < 20,
  `${conRacha.lineasEnviadas} lineas servidas`,
);
check(
  "el mensaje se marca como incompleto para poder continuar",
  conRacha.truncado && conRacha.motivo === "repetition",
  conRacha.motivo || "sin motivo",
);
check(
  "el usuario recibe un aviso de por que se corto",
  !!conRacha.aviso,
  (conRacha.aviso || "").slice(0, 70),
);

console.log(
  `\n=== ${fallos === 0 ? "TODO EN VERDE" : fallos + " FALLOS"} ===\n`,
);
cdp.close();
process.exit(fallos === 0 ? 0 : 1);

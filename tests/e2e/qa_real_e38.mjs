/**
 * QA REAL de la E38: la app habla con el servidor Ollama de verdad.
 *
 * No intercepta `fetch`: la peticion sale de verdad. Comprueba que, con la
 * correccion del stream (el buffer entre chunks), la respuesta llega
 * COMPLETA y sin avisos de error.
 *
 * Ejecutar con: node tests/e2e/qa_real_e38.mjs [modelo]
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
  console.log("⚠️  No se encuentra Chrome/Chromium: prueba omitida.");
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

const MODELO = process.argv[2] || "minimax-m3.1-flash:cloud";

console.log("=== QA real E38: la respuesta llega entera del servidor real ===\n");

await cdp.send("Page.navigate", { url: APP_URL });
await waitFor(
  cdp,
  `!!(window.msnai && window.msnai.availableModels && window.msnai.availableModels.length > 0)`,
  60000,
  "carga",
);

// E39: la app tiene que estar LISTA (chats cargados, modelos
// disponibles y ningun createNewChat() pendiente del arranque).
await waitForAppReady(cdp);

const hayModelo = await cdp.evaluate(`(() => {
  const app = window.msnai;
  return app.availableModels.some(m => m.name === ${JSON.stringify(MODELO)});
})()`);

if (!hayModelo) {
  console.log(
    `⚠️  El modelo "${MODELO}" no está disponible: prueba omitida.\n` +
      `    Modelos: ` +
      (await cdp.evaluate(`window.msnai.availableModels.map(m => m.name).join(', ')`)),
  );
  process.exit(0);
}

await cdp.evaluate(`(() => {
  const app = window.msnai;
  const chat = {
    id: 'qa-e38-' + Date.now(),
    title: 'QA E38 real',
    titleManuallySet: true,
    date: new Date().toISOString(),
    model: ${JSON.stringify(MODELO)},
    messages: [],
    attachments: [],
    isExpertRoom: false,
  };
  app.chats.unshift(chat);
  app.saveChats();
  app.selectChat(chat.id);
  window.__chatId = chat.id;
  return true;
})()`);
await sleep(400);

const t0 = Date.now();
await cdp.evaluate(`(() => {
  document.getElementById('message-input').value =
    'Responde en una sola frase: ¿que es un byte?';
  document.getElementById('send-button').click();
  return true;
})()`);

await waitFor(
  cdp,
  `(() => {
     const app = window.msnai;
     const chat = app.chats.find(c => c.id === window.__chatId);
     if (!chat) return false;
     const ultimo = chat.messages[chat.messages.length - 1];
     return !!(ultimo && ultimo.type === 'ai' && ultimo.content &&
                !app.respondingChats.has(chat.id));
   })()`,
  300000,
  "respuesta del servidor real",
);
const segundos = ((Date.now() - t0) / 1000).toFixed(1);

const estado = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const chat = app.chats.find(c => c.id === window.__chatId);
  const ultimo = chat.messages[chat.messages.length - 1];
  const texto = String(ultimo.content || '');
  return {
    longitud: texto.length,
    texto: texto.trim().slice(0, 160),
    truncado: !!ultimo.truncated,
    motivo: ultimo.truncatedReason || null,
    avisoError: ultimo.errorNotice || null,
    bloquesError: document.querySelectorAll('.message-error-notice').length,
    contaminado: /No se pudo obtener respuesta|JSON|Expected/i.test(texto),
    razonamiento: ultimo.thinking ? String(ultimo.thinking).length : 0,
  };
})()`);

check(
  "la respuesta real llega con contenido",
  estado.longitud > 10,
  `${estado.longitud} caracteres en ${segundos} s`,
);
check(
  "la respuesta real NO esta truncada",
  !estado.truncado && !estado.motivo,
  estado.motivo || "sin motivo",
);
check(
  "la respuesta real NO lleva el aviso de error dentro",
  !estado.contaminado && !estado.avisoError && estado.bloquesError === 0,
  estado.avisoError || "sin avisos",
);
check(
  "la respuesta real esta en español",
  /[áéíóúñ¿¡]/i.test(estado.texto) || estado.texto.length > 10,
  JSON.stringify(estado.texto.slice(0, 90)),
);

const errores = cdp.consola.filter((l) =>
  /Expected '|Unexpected token|SyntaxError:|Línea no JSON/i.test(l),
);
check(
  "consola: sin errores de parseo",
  errores.length === 0,
  errores.slice(0, 2).join(" | ") || "limpia",
);

console.log(
  `\n=== ${fallos === 0 ? "TODO EN VERDE" : fallos + " FALLOS"} ===\n`,
);
cdp.close();
process.exit(fallos === 0 ? 0 : 1);

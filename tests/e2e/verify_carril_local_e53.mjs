/**
 * E53.15: el carril local NO se abre antes de tiempo (la RAM no se desborda).
 *
 * Medido el 01/12/2026: con `stream: true`, `fetch()` resuelve en cuanto
 * llegan las CABECERAS (5,1 s) pero el modelo sigue generando (24 s). Si el
 * rate limiter liberase la plaza al resolver el fetch, el carril local
 * dejaria entrar a OTRO modelo mientras este sigue cargado en RAM: en una
 * sala de 3 locales, los 3 se cargarian a la vez y la RAM se desbordaria.
 *
 * Esto es justo lo que el usuario reporto: "el carril local encolaba las
 * peticiones" (lo que quiere) y "los modelos no se cargaban en memoria RAM"
 * (el sintoma del problema).
 *
 * Que mide:
 *   1. Con 2 locales en la sala, el segundo NO se despacha hasta que el
 *      primero ha TERMINADO de generar.
 *   2. El carril local mantiene `activeRequests` en 1 mientras genera.
 *
 * Ejecutar con: node tests/e2e/verify_carril_local_e53.mjs
 */

import {
  APP_URL,
  connect,
  findTarget,
  launchChrome,
  sleep,
  waitFor,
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

console.log("=== El carril local no se abre antes de tiempo (E53) ===\n");

await cdp.send("Page.navigate", { url: APP_URL });
await waitFor(
  cdp,
  `!!(window.msnai && window.msnai.availableModels && window.msnai.availableModels.length > 0)`,
  40000,
  "carga",
);

// Dos modelos LOCALES pequenos (para que la prueba no tarde minutos).
// Se cogen los mas rapidos: el objetivo es comprobar la SERIALIZACION del
// carril, no medir la velocidad de cada modelo.
const modelos = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const nombres = (app.availableModels || []).map(m => m.name);
  const locales = nombres.filter(
    n => app.isLocalModel(n) && !/vl|vision|embed/i.test(n)
  );
  // Los dos mas pequeños por nombre (los ":0.8b" y "1b" suelen ser los
  // rapidos); si no hay, los dos primeros.
  const Preference = locales.filter(n => /0\.8b|1b\b|small|tiny/i.test(n));
  const elegidos = (Preference.length >= 2 ? Preference : locales).slice(0, 2);
  return elegidos;
})()`);

if (!modelos || modelos.length < 2) {
  console.log(
    "⚠️  Hacen falta 2 modelos locales: prueba E2E omitida.\n" +
      "    (Instala dos con: ollama pull qwen3.5:0.8b qwen3.5:4b)",
  );
  process.exit(0);
}
console.log(`  Modelos locales de la prueba: ${modelos.join(", ")}\n`);

// Se manda la pregunta en una sala con los dos locales y se VIGILA el carril
// local mientras dura: se comprueba que nunca hay dos locales en vuelo a
// la vez (que es lo que desborda la RAM).
await cdp.evaluate(`(() => {
  const app = window.msnai;
  const id = 'sala-carril-e53';
  const chat = {
    id, type: 'chat', isExpertRoom: true,
    title: 'Carril', models: ${JSON.stringify(modelos)},
    messages: [], attachments: [],
  };
  app.chats.unshift(chat);
  app.selectChat(id);
  const input = document.getElementById('message-input');
  input.value = 'Escribe un parrafo largo (6 frases) sobre el mar.';
  app.sendExpertRoomMessage();

  // Vigilante: cada 100 ms se apunta el estado del carril local.
  window.__muestrasCarril = [];
  window.__vigilante = setInterval(() => {
    const lane = app.rateLimiter?.lanes?.get?.('local');
    window.__muestrasCarril.push({
      activos: lane?.activeRequests || 0,
      max: lane?.maxConcurrent || 0,
      cola: app.rateLimiter?.requestQueue?.length || 0,
    });
  }, 100);
  return true;
})()`);

// Se espera a que la sala termine.
await waitFor(
  cdp,
  `(() => {
     const app = window.msnai;
     const chat = app.chats.find(c => c.id === 'sala-carril-e53');
     if (!chat) return false;
     return !app.respondingChats.has(chat.id) &&
       chat.messages.filter(m => m.type === 'ai').length >= 2;
   })()`,
  600000,
  "la sala termina",
);

await sleep(300);

const r = await cdp.evaluate(`(() => {
  const app = window.msnai;
  clearInterval(window.__vigilante);
  const muestras = window.__muestrasCarril || [];
  const maxActivos = muestras.reduce((m, s) => Math.max(m, s.activos), 0);
  const conCola = muestras.filter(s => s.cola > 0).length;
  const chat = app.chats.find(c => c.id === 'sala-carril-e53');
  const respuestas = chat
    ? chat.messages.filter(m => m.type === 'ai' && !m.isError && !m.isPendingSlot)
    : [];
  const i = app.chats.findIndex(c => c.id === 'sala-carril-e53');
  if (i >= 0) app.chats.splice(i, 1);
  app.saveChats();
  return {
    maxActivos,
    conCola,
    total: muestras.length,
    respuestas: respuestas.length,
    conTexto: respuestas.filter(m => String(m.content || '').trim().length > 0).length,
    largo: respuestas.map(m => String(m.content || '').length),
  };
})()`);

console.log(
  `  ${r.total} muestras | max ${r.maxActivos} local(es) en vuelo | ` +
    `${r.conCola} con cola\n`,
);

check(
  "NUNCA hay dos locales en vuelo a la vez (la RAM no se desborda)",
  r.maxActivos <= 1,
  `maximo ${r.maxActivos} en vuelo`,
);
check(
  "el segundo local ESPERA en la cola (no se cuela)",
  r.conCola > 0,
  `${r.conCola} muestras con cola`,
);
check(
  "los dos participantes responden",
  r.respuestas === 2,
  `${r.respuestas} respuestas`,
);
check(
  "y los dos responden CON texto",
  r.conTexto === 2,
  r.largo.join(" y ") + " caracteres",
);

console.log(
  `\n${fallos === 0 ? "✅" : "❌"} Carril local: ${fallos === 0 ? "todo en verde" : `${fallos} fallos`}\n`,
);
process.exit(fallos === 0 ? 0 : 1);

/**
 * QA REAL E39: el boton "Continuar" contra el servidor de verdad.
 *
 * Sin mocks: la peticion sale de verdad al servidor Ollama. Comprueba que la
 * continuacion de una SALA DE EXPERTOS con un modelo en la nube trae texto.
 *
 * Con el fallo del 27/11/2026 esto devovia HTTP 200 con
 * `done_reason: "load"` y contenido VACIO (0,2 s), y el boton "Continuar"
 * no funcionaba nunca.
 *
 * Ejecutar con: node tests/e2e/qa_real_continuar_e39.mjs [modelo]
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

console.log(
  "=== QA real E39: el boton Continuar contra el servidor real ===\n",
);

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
    `⚠️  El modelo "${MODELO}" no está disponible: prueba omitida.`,
  );
  process.exit(0);
}

await cdp.evaluate(`(() => {
  const app = window.msnai;
  const modelo = ${JSON.stringify(MODELO)};
  const otro = 'participante-ajeno';
  const sala = {
    id: 'qa-e39-' + Date.now(),
    type: 'expert-room',
    isExpertRoom: true,
    title: 'QA E39 real',
    titleManuallySet: true,
    date: new Date().toISOString(),
    models: [modelo, otro],
    model: modelo,
    reasoningEffortByModel: { [modelo]: 'on' },
    messages: [
      { type: 'user', content: 'Escribe una lista numerada del 1 al 8, uno por linea, y nada mas.', timestamp: new Date().toISOString() },
      {
        type: 'ai', model: otro, timestamp: new Date().toISOString(),
        content: 'Yo opino que la lista deberia ir de la 1 a la 8.',
      },
      {
        type: 'ai', model: modelo, timestamp: new Date().toISOString(),
        content: '1. Uno\\n2. Dos\\n3. Tres',
        truncated: true, truncatedReason: 'length',
      },
    ],
    attachments: [],
  };
  app.chats.unshift(sala);
  app.saveChats();
  app.selectChat(sala.id);
  window.__salaId = sala.id;
  return true;
})()`);
await sleep(800);

const t0 = Date.now();
await cdp.evaluate(`(() => {
  const boton = document.querySelector('.message-truncated-btn');
  if (boton) boton.click();
  return true;
})()`);

let ok = true;
try {
  await waitFor(
    cdp,
    `(() => {
       const app = window.msnai;
       const s = app.chats.find(x => x.id === window.__salaId);
       if (!s) return false;
       const u = s.messages[s.messages.length - 1];
       return !!(u && u.content && u.content.length > 40);
     })()`,
    180000,
    "continuacion real",
  );
} catch (e) {
  ok = false;
  console.log(`  ⚠️  La continuacion no llego: ${e.message}`);
}
const segundos = ((Date.now() - t0) / 1000).toFixed(1);

const estado = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const s = app.chats.find(x => x.id === window.__salaId);
  const u = s.messages[s.messages.length - 1];
  return {
    texto: String(u.content || ''),
    truncado: !!u.truncated,
    motivo: u.truncatedReason || null,
  };
})()`);

check(
  "la continuacion real trae texto",
  ok && estado.texto.length > 40,
  `${estado.texto.length} caracteres en ${segundos} s`,
);
check(
  "la continuacion NO esta vacia (antes: done_reason 'load')",
  estado.texto.trim().length > 0,
  JSON.stringify(estado.texto.slice(-90)),
);
check(
  "el mensaje deja de estar incompleto",
  !estado.truncado,
  estado.motivo || "sin motivo",
);

console.log(
  `\n=== ${fallos === 0 ? "TODO EN VERDE" : fallos + " FALLOS"} ===\n`,
);
cdp.close();
process.exit(fallos === 0 ? 0 : 1);

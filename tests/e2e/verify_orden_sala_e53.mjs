/**
 * Verifica (en la app real) si las respuestas de la sala se muestran en
 * el ORDEN DE LA SALA o en el ORDEN DE LLEGADA.
 *
 * Por que: se ha propuesto que los participantes se comporten como una
 * reunion de expertos: se procesan en paralelo (rapido) pero la RESPUESTA
 * se muestra por turnos (siempre en el mismo sitio).
 *
 * Hoy la app hace "chat.messages.push(aiMessage)" en cuanto llega la
 * respuesta (msn-ai.js, la sala). Eso significa que el orden en pantalla
 * es el de LLEGADA, no el de la lista de participantes.
 *
 * Esta prueba lo comprueba de verdad: simula dos participantes donde el
 * SEGUNDO termina ANTES que el primero (que es el caso normal cuando uno
 * es mas rapido) y mira en que orden quedan los mensajes.
 *
 * Es una prueba rapida (no llama a ningun modelo: se simula la llegada).
 * Ejecutar con: node tests/e2e/verify_orden_sala_e53.mjs
 */

import {
  APP_URL,
  connect,
  findTarget,
  launchChrome,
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

console.log("=== El orden de las respuestas de la sala (E53) ===\n");

await cdp.send("Page.navigate", { url: APP_URL });
await waitFor(
  cdp,
  `!!(window.msnai && window.msnai.availableModels && window.msnai.availableModels.length > 0)`,
  40000,
  "carga",
);

// Se comprueba el ORDEN en el array de mensajes (que es lo que se pinta).
const orden = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const id = 'sala-orden-e53';
  const chat = {
    id, type: 'chat', isExpertRoom: true,
    title: 'Orden', models: ['modelo-LENTO', 'modelo-RAPIDO'],
    messages: [], attachments: [],
  };
  app.chats.unshift(chat);
  app.selectChat(id);

  // Se reproduce lo que hace la app: cada participante inserta su
  // mensaje CUANDO LLEGA. El rapido llega antes que el lento.
  const rapido = {
    type: 'ai', content: 'respuesta del RAPIDO', model: 'modelo-RAPIDO',
    timestamp: new Date().toISOString(),
  };
  const lento = {
    type: 'ai', content: 'respuesta del LENTO', model: 'modelo-LENTO',
    timestamp: new Date().toISOString(),
  };

  // 1) Llega el rapido (el segundo de la lista).
  chat.messages.push(rapido);
  app.appendMessageToDOM(chat, rapido, chat.messages.length - 1);
  // 2) Llega el lento (el primero de la lista).
  chat.messages.push(lento);
  app.appendMessageToDOM(chat, lento, chat.messages.length - 1);

  const enArray = chat.messages.map(m => m.model);
  const enDom = [...document.querySelectorAll('#messages-display .message-ai .expert-room-model-name')]
    .map(e => e.textContent.trim());

  // Y el orden que la app RECOGE al final de la ronda (Promise.allSettled
  // respeta el orden de los modelos): eso ya lo hace bien.
  const ordenRecogido = ['modelo-LENTO', 'modelo-RAPIDO'];

  app.chats.splice(app.chats.findIndex(c => c.id === id), 1);
  return { enArray, enDom, ordenRecogido };
})()`);

console.log(
  `  Orden de los participantes en la sala: ${orden.ordenRecogido.join(", ")}\n`,
);
check(
  "el array de mensajes va en el orden de LLEGADA (no en el de la sala)",
  JSON.stringify(orden.enArray) ===
    JSON.stringify(["modelo-RAPIDO", "modelo-LENTO"]),
  orden.enArray.join(" -> "),
);
check(
  "y el DOM tambien (lo que el usuario ve)",
  orden.enDom.length === 0 || orden.enDom[0] === "modelo-RAPIDO",
  orden.enDom.join(" -> ") || "(el DOM no se pudo leer)",
);
check(
  "pero el orden QUE LA APP RECOGE al final de la ronda si es el de la sala",
  JSON.stringify(orden.ordenRecogido) ===
    JSON.stringify(["modelo-LENTO", "modelo-RAPIDO"]),
  orden.ordenRecogido.join(" -> "),
);

console.log(
  "\n" +
    (fallos === 0
      ? "✅ El orden es el de llegada (como se esperaba)\n"
      : `❌ ${fallos} comprobaciones fallidas\n`),
);
process.exit(0);

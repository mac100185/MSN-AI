/**
 * Verifica (en la app real) la FASE 1: las respuestas de la sala se
 * muestran en el ORDEN DE LA SALA, no en el de llegada.
 *
 * Por que (E53): el usuario propuso que los participantes se comporten
 * como una reunion de expertos: se procesan en paralelo (rapido) pero la
 * RESPUESTA se muestra por turnos (siempre en el mismo sitio).
 *
 * Antes, la app hacia "chat.messages.push(aiMessage)" en cuanto llegaba la
 * respuesta: si el segundo participante era mas rapido, salia primero, y
 * el usuario leia las respuestas desordenadas.
 *
 * Ahora cada participante tiene un HUECO reservado (segun su posicion en
 * la lista de la sala) y su respuesta se coloca en el, no al final.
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

console.log("=== El orden de las respuestas de la sala (E53, fase 1) ===\n");

await cdp.send("Page.navigate", { url: APP_URL });
await waitFor(
  cdp,
  `!!(window.msnai && window.msnai.availableModels && window.msnai.availableModels.length > 0)`,
  40000,
  "carga",
);

const r = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const id = 'sala-orden-e53';
  const chat = {
    id, type: 'chat', isExpertRoom: true,
    title: 'Orden', models: ['modelo-LENTO', 'modelo-RAPIDO'],
    messages: [], attachments: [],
  };
  app.chats.unshift(chat);
  app.selectChat(id);

  // El mensaje del usuario.
  const usuario = {
    type: 'user', content: 'pregunta', timestamp: new Date().toISOString(),
  };
  chat.messages.push(usuario);

  // Se reservan los huecos (como hace la app al despachar).
  const hLento = app.reserveRoundSlot(chat, 'modelo-LENTO', 0);
  const hRapido = app.reserveRoundSlot(chat, 'modelo-RAPIDO', 1);

  const conHuecos = chat.messages.map(m => m.model || m.type);

  // Llega el RAPIDO primero (es el segundo de la lista).
  const rapido = {
    type: 'ai', content: 'respuesta del RAPIDO', model: 'modelo-RAPIDO',
    timestamp: new Date().toISOString(),
  };
  const iRapido = app.placeRoundMessage(chat, rapido, hRapido);

  // Llega el LENTO despues (es el primero de la lista).
  const lento = {
    type: 'ai', content: 'respuesta del LENTO', model: 'modelo-LENTO',
    timestamp: new Date().toISOString(),
  };
  const iLento = app.placeRoundMessage(chat, lento, hLento);

  app.renderMessages(chat);

  const enArray = chat.messages.map(m => m.model || m.type);
  const enDom = [...document.querySelectorAll('#messages-display .message')]
    .map(e => {
      const nombre = e.querySelector('.message-ai strong');
      return nombre ? nombre.textContent.trim() : '(sin nombre)';
    });

  app.chats.splice(app.chats.findIndex(c => c.id === id), 1);
  return { conHuecos, enArray, enDom, iRapido, iLento, hLento, hRapido };
})()`);

console.log(
  `  Participantes de la sala: modelo-LENTO, modelo-RAPIDO\n`,
);
check(
  "al despachar se reservan los dos huecos (uno por participante)",
  r.conHuecos.length === 3 && r.conHuecos.includes("modelo-LENTO"),
  r.conHuecos.join(" | "),
);
check(
  "el rapido (que llega primero) va a SU hueco, no al final",
  r.iRapido === r.hRapido,
  `indice ${r.iRapido}, hueco ${r.hRapido}`,
);
check(
  "el lento (que llega despues) va a SU hueco, no al final",
  r.iLento === r.hLento,
  `indice ${r.iLento}, hueco ${r.hLento}`,
);
check(
  "el orden final es el de la SALA, no el de llegada",
  JSON.stringify(r.enArray) ===
    JSON.stringify(["user", "modelo-LENTO", "modelo-RAPIDO"]),
  r.enArray.join(" -> "),
);

// El DOM tiene que reflejar el MISMO orden.
const ordenDom = r.enDom.filter((t) => t.includes("modelo") || t.includes("IA"));
check(
  "y el DOM (lo que ve el usuario) tambien",
  ordenDom.length === 2 &&
    ordenDom[0].includes("modelo-LENTO") &&
    ordenDom[1].includes("modelo-RAPIDO"),
  ordenDom.join(" -> "),
);

console.log(
  `\n${fallos === 0 ? "✅" : "❌"} Orden de la sala: ${fallos === 0 ? "todo en verde" : `${fallos} fallos`}\n`,
);
process.exit(fallos === 0 ? 0 : 1);

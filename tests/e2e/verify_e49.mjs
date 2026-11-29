/**
 * E49: el arranque no llena la lista de chats y el resumen llega como
 * CONTEXTO (no como un mensaje del usuario).
 *
 * Reportado por QA el 29/11/2026:
 *
 *  1. "Al aperturar la app por primera vez en un entorno limpio, este abre
 *     mas de 20 chats individuales en blanco. El usuario eliminó manualmente
 *     todas las salas de chat individuales."
 *  2. "La opción de resumen de chat funciona correctamente, sin embargo al
 *     continuar con la conversación los participantes no 'recuerdan' nada
 *     antes del resumen, el usuario tuvo que suministrar información
 *     adicional para que los llm terminen su tarea."
 *  3. "En la sala de expertos cloud ... la cantidad de iteraciones ha llamado
 *     la atención a QA, quizás el porcentaje de envío de tokens durante la
 *     ejecución del botón continuar, esté interfiriendo."
 *
 * Ejecutar con: node tests/e2e/verify_e49.mjs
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

console.log("=== E49: el arranque y el resumen ===\n");

await cdp.send("Page.enable");
await cdp.send("Runtime.enable");
await cdp.send("Network.enable");

// --- 1. Entorno limpio: ni navegador ni disco con chats -----------------
await cdp.send("Page.navigate", { url: APP_URL });
await waitFor(
  cdp,
  `!!(window.msnai && window.msnai.availableModels)`,
  40000,
  "carga",
);
await waitForAppReady(cdp);
await cdp.evaluate(`(() => {
  localStorage.clear();
  return true;
})()`);
// El disco tambien: el servidor de pruebas usa su propia carpeta.
await cdp.evaluate(`(async () => {
  await fetch('/api/msn-chats', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ version: 1, savedAt: new Date().toISOString(), chats: [] }),
  });
  return true;
})()`);

await cdp.send("Page.navigate", { url: APP_URL });
await waitFor(
  cdp,
  `!!(window.msnai && window.msnai.availableModels)`,
  40000,
  "carga",
);
await waitForAppReady(cdp);
await sleep(2500);

const limpio = await cdp.evaluate(`(() => {
  const app = window.msnai;
  return {
    total: app.chats.length,
    vacios: app.chats.filter((c) => !(c.messages || []).length).length,
    titulos: app.chats.map((c) => (c.title || '').slice(0, 30)),
    actual: (app.chats.find((c) => c.id === app.currentChatId) || {}).title || '',
  };
})()`);
check(
  "en un entorno limpio se abre UN chat (no veinte)",
  limpio.total === 1,
  `${limpio.total} chats (${limpio.titulos.join(" | ")}), activo="${limpio.actual}"`,
);

// --- 2. Reiniciar NO crea chats nuevos -----------------------------------
for (let vuelta = 0; vuelta < 3; vuelta++) {
  await cdp.send("Page.navigate", { url: APP_URL });
  await waitFor(
    cdp,
    `!!(window.msnai && window.msnai.availableModels)`,
    40000,
    "carga",
  );
  await waitForAppReady(cdp);
  await sleep(800);
}
const trasReinicios = await cdp.evaluate(`(() => {
  const app = window.msnai;
  return {
    total: app.chats.length,
    vacios: app.chats.filter((c) => !(c.messages || []).length).length,
  };
})()`);
check(
  "tres reinicios seguidos no acumulan chats en blanco",
  trasReinicios.total <= 2,
  `${trasReinicios.total} chats, ${trasReinicios.vacios} vacios`,
);

// --- 3. El resumen se manda como CONTEXTO, no como mensaje del usuario ---
const resumen = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const id = 'e49-sala-' + Date.now();
  app.chats.unshift({
    id, type: 'expert-room', isExpertRoom: true, title: 'E49 resumen',
    titleManuallySet: true, date: new Date().toISOString(),
    models: ['m1', 'm2'], model: 'm1', messages: [], attachments: [],
  });
  const chat = app.chats.find((c) => c.id === id);
  chat.messages.push(
    { type: 'user', content: ' hazme un juego de billar', timestamp: new Date().toISOString() },
    { type: 'ai', model: 'm1', content: ' aqui esta el codigo\\n\\n' + String.fromCharCode(96).repeat(3) + 'html\\n<p>x</p>\\n' + String.fromCharCode(96).repeat(3), timestamp: new Date().toISOString() },
    { type: 'user', content: ' ahora con dos jugadores', timestamp: new Date().toISOString() },
  );
  app.applyCompaction(chat, 'Resumen: juego de billar en HTML, fichero index.html, falta el modo de dos jugadores.', 2, [
    { type: 'user', content: ' ahora con dos jugadores', timestamp: new Date().toISOString() },
  ], chat.messages.slice(0, 2));
  const historial = app.buildExpertRoomHistory(chat, 'm2');
  const prompt = app.getExpertRoomSystemPrompt(chat);
  return {
    roles: historial.map((m) => m.role),
    conResumen: historial.some((m) => m.content.includes('Resumen: juego de billar')),
    resumenComoUser: historial.some(
      (m) => m.role === 'user' && m.content.includes('Resumen: juego de billar')),
    resumenComoSystem: historial.some(
      (m) => m.role === 'system' && m.content.includes('Resumen: juego de billar')),
    promptDeclaraElResumen: /RESUMEN/i.test(prompt),
  };
})()`);
check(
  "el resumen va en el historial como 'system'",
  resumen.resumenComoSystem && !resumen.resumenComoUser,
  `roles: ${resumen.roles.join(", ")}`,
);
check(
  "y NO como un mensaje del usuario (que era el fallo)",
  !resumen.resumenComoUser,
  `roles: ${resumen.roles.join(", ")}`,
);
check(
  "el system prompt de la sala avisa de que hay un resumen",
  resumen.promptDeclaraElResumen,
);

// --- 4. El codigo de otro participante no llena el prompt -----------------
const contexto = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const id = 'e49-ctx-' + Date.now();
  const T = String.fromCharCode(96).repeat(3);
  const codigo = T + 'html\\n' + '<p>linea</p>\\n'.repeat(4000) + T;
  app.chats.unshift({
    id, type: 'expert-room', isExpertRoom: true, title: 'E49 contexto',
    titleManuallySet: true, date: new Date().toISOString(),
    models: ['m1', 'm2'], model: 'm1', messages: [], attachments: [],
  });
  const chat = app.chats.find((c) => c.id === id);
  chat.messages.push(
    { type: 'ai', model: 'm1', content: ' mi respuesta\\n\\n' + codigo, timestamp: new Date().toISOString() },
    { type: 'ai', model: 'm2', content: ' mi respuesta\\n\\n' + codigo, timestamp: new Date().toISOString() },
  );
  const historial = app.buildExpertRoomHistory(chat, 'm1');
  const chars = historial.reduce((a, m) => a + m.content.length, 0);
  const marcado = historial.filter((m) => m.content.includes('[codigo ')).length;
  return { chars, marcado, turnos: historial.length };
})()`);
check(
  "el codigo del otro participante NO se copia entero al prompt",
  contexto.chars < 20000,
  `${contexto.chars} caracteres en el historial`,
);
check(
  "y se deja una marca con su tamano",
  contexto.marcado > 0,
  `${contexto.marcado} bloques marcados`,
);

console.log(
  `\n${fallos === 0 ? "✅ E49: todas las comprobaciones pasan" : `❌ E49: ${fallos} fallos`}\n`,
);
process.exit(fallos === 0 ? 0 : 1);

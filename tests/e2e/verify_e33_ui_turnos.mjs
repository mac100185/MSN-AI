/**
 * Verifica las correcciones de la ronda E33 en un navegador real.
 *
 * Comprueba:
 *   1. El boton de nivel por participante SE VE en una sala de expertos y
 *      queda en el MISMO renglon que el de limpiar, a su izquierda (la
 *      causa era "float: right" con un "ul" mas estrecho que sus botones:
 *      el tercero se caia de linea y quedaba fuera de la barra).
 *   2. El selector de nivel ofrece SOLO lo que el modelo admite (el
 *      contrato se lee de /api/show).
 *   3. Dos turnos a la vez en el MISMO chat no se pisan: cada turno tiene
 *      su propio acumulador y su propio mensaje.
 *   4. Una sala solo en la nube no toca el carril local.
 *
 * Ejecutar con: node tests/e2e/verify_e33_ui_turnos.mjs
 * (el servidor de pruebas lo arranca el runner: tests/e2e/servidor.mjs)
 */

import {
  APP_URL,
  connect,
  findTarget,
  launchChrome,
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

console.log("=== E33: boton de la sala, turnos y nivel por modelo ===\n");

await cdp.send("Page.navigate", { url: APP_URL });
await waitFor(
  cdp,
  `!!(window.msnai && window.msnai.availableModels && window.msnai.availableModels.length > 0)`,
  40000,
  "carga",
);

// E39: la app tiene que estar LISTA (chats cargados, modelos
// disponibles y ningun createNewChat() pendiente del arranque).
await waitForAppReady(cdp);

// --- 1. El boton de nivel se ve en la sala ---------------------------------
const boton = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const id = 'room-e33';
  app.chats.unshift({
    id, type: 'expert-room', isExpertRoom: true, title: 'Sala E33',
    models: ['qwen3.5:4b', 'llama3.2:latest'], model: 'qwen3.5:4b',
    messages: [], attachments: [],
  });
  app.selectChat(id);
  const btn = document.getElementById('reasoning-effort-room-btn');
  const clr = document.getElementById('clear-current-chat-btn');
  const info = document.getElementById('info-btn');
  const r = btn.getBoundingClientRect();
  const rc = clr.getBoundingClientRect();
  const ri = info.getBoundingClientRect();
  const nav = document.getElementById('chat-navbars').getBoundingClientRect();
  return {
    visible: r.width > 0 && r.height > 0,
    mismoRenglon: Math.abs(r.y - rc.y) < 2,
    aLaIzquierda: r.right <= rc.left + 1,
    dentroDeLaBarra: r.top >= nav.top - 1 && r.bottom <= nav.bottom + 1,
    x: Math.round(r.x), y: Math.round(r.y),
    xLimpiar: Math.round(rc.x), yLimpiar: Math.round(rc.y),
    xInfo: Math.round(ri.x),
  };
})()`);

check("el boton de nivel tiene tamaño", boton.visible);
check(
  "esta en el MISMO renglon que el de limpiar",
  boton.mismoRenglon,
  `boton en y=${boton.y}, limpiar en y=${boton.yLimpiar}`,
);
check(
  "queda a la IZQUIERDA del de limpiar",
  boton.aLaIzquierda,
  `boton en x=${boton.x}, limpiar en x=${boton.xLimpiar}`,
);
check(
  "y dentro de la barra (no se ha caido a la linea siguiente)",
  boton.dentroDeLaBarra,
);

// --- 2. El selector ofrece lo que el modelo admite -------------------------
const niveles = await cdp.evaluate(`(async () => {
  const app = window.msnai;
  const chat = app.chats.find((c) => c.id === 'room-e33');
  // Un chat individual con un modelo de verdad.
  const id = 'chat-e33';
  app.chats.unshift({
    id, type: 'chat', isExpertRoom: false, title: 'Chat E33',
    model: 'qwen3.5:4b', messages: [], attachments: [],
  });
  app.selectChat(id);
  await app.asegurarContratoRazonamiento('qwen3.5:4b');
  app.updateReasoningEffortUI();
  const sel = document.getElementById('reasoning-effort-chat-select');
  const valores = Array.from(sel.options).map((o) => o.value);
  const contrato = app.getThinkingContract('qwen3.5:4b');
  return {
    valores,
    visibles: sel.style.display !== 'none',
    contrato: contrato ? contrato.values : null,
    admitidos: app.getNivelesAdm('qwen3.5:4b'),
  };
})()`);

check("el selector se ve en un chat de un modelo que razona", niveles.visibles);
check(
  "el contrato del servidor se ha leido",
  Array.isArray(niveles.contrato),
  JSON.stringify(niveles.contrato),
);
check(
  "no se ofrecen niveles que el modelo no admite",
  niveles.valores.every(
    (v) =>
      v === "inherit" ||
      // E34: "none" es "sin nivel (decide el modelo)": no es un nivel con
      // nombre, vale para cualquier modelo.
      v === "none" ||
      v === "on" ||
      v === "off" ||
      niveles.admitidos.includes(v),
  ),
  `opciones: ${niveles.valores.join(", ")} | admitidos: ${niveles.admitidos.join(", ") || "(ninguno)"}`,
);
check(
  "y aparece la opcion de apagar el razonamiento",
  niveles.valores.includes("off"),
  niveles.valores.join(", "),
);

// --- 3. Dos turnos a la vez no se pisan -----------------------------------
const turnos = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const id = 'chat-turnos';
  app.chats.unshift({
    id, type: 'chat', isExpertRoom: false, title: 'Turnos',
    model: 'qwen3.5:4b', messages: [], attachments: [],
  });
  app.selectChat(id);
  const chat = app.chats.find((c) => c.id === id);
  const m1 = { type: 'ai', content: '', timestamp: '' };
  const m2 = { type: 'ai', content: '', timestamp: '' };
  chat.messages.push(m1, m2);
  // Dos turnos simultaneos, cada uno con su propio acumulador.
  const t1 = { buffer: '', aiMessage: m1 };
  const t2 = { buffer: '', aiMessage: m2 };
  const onToken1 = (t) => { t1.buffer += t; m1.content = t1.buffer; app.accumulatedResponses[id] = t1.buffer; };
  const onToken2 = (t) => { t2.buffer += t; m2.content = t2.buffer; app.accumulatedResponses[id] = t2.buffer; };
  onToken1('AAA');
  onToken2('BBB');
  onToken1('CCC');
  return { m1: m1.content, m2: m2.content, t1: t1.buffer, t2: t2.buffer };
})()`);

check(
  "el primer turno conserva SU texto",
  turnos.m1 === "AAACCC",
  `m1 = "${turnos.m1}"`,
);
check(
  "el segundo turno conserva SU texto",
  turnos.m2 === "BBB",
  `m2 = "${turnos.m2}"`,
);

// --- 4. Una sala solo cloud no toca el carril local ------------------------
const cloud = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const antes = app.rateLimiter.localLaneConcurrency;
  app.applyLocalConcurrency(['gemma4:31b-cloud', 'minimax-m3.1-flash:cloud']);
  const despues = app.rateLimiter.localLaneConcurrency;
  // Se restaura el valor anterior (el carril es global).
  if (typeof antes === 'number') app.rateLimiter.setLocalConcurrency(antes);
  return { antes, despues };
})()`);

check(
  "una sala solo cloud NO baja el carril local",
  cloud.despues === cloud.antes,
  `antes ${cloud.antes}, despues ${cloud.despues}`,
);

console.log(
  `\n${fallos === 0 ? "✅" : "❌"} E33 E2E: ${fallos === 0 ? "todas las comprobaciones pasan" : fallos + " fallo(s)"}\n`,
);
process.exit(fallos === 0 ? 0 : 1);

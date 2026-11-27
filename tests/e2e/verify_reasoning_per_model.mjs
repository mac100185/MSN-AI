/**
 * Verifica el nivel de razonamiento POR CHAT y POR PARTICIPANTE (E31).
 *
 * El ajuste general es el valor por defecto, pero cada chat puede
 * desviarse y, en una sala de expertos, cada participante tiene el suyo.
 *
 * Comprueba:
 *   1. En un chat individual con un modelo que razona, el selector aparece
 *      junto a los botones de la zona de texto, y al cambiarlo se guarda.
 *   2. En un chat individual con un modelo que NO razona, el selector no
 *      aparece (no hay nada que configurar).
 *   3. En una sala, el boton de la cabecera abre un panel con un selector
 *      POR participante; los que no razonan reciben el aviso.
 *   4. El nivel del chat manda sobre el general.
 *
 * Ejecutar con: node tests/e2e/verify_reasoning_per_model.mjs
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

console.log("=== E31: el nivel de razonamiento por chat y por participante ===\n");

await cdp.send("Page.navigate", { url: APP_URL });
await waitFor(
  cdp,
  `!!(window.msnai && window.msnai.availableModels && window.msnai.availableModels.length > 0)`,
  40000,
  "carga",
);

// E39: la app tiene que estar LISTA (chats cargados, modelos
// disponibles y ningun createNewChat() pendiente).
await waitForAppReady(cdp);

// --- Preparacion: un chat con un modelo que razona y otro que no ---------
await cdp.evaluate(`(() => {
  const app = window.msnai;
  const ahora = new Date().toISOString();

  const razona = {
    id: 'e31-razona-' + Date.now(),
    title: 'E31 razona',
    date: ahora,
    model: 'minimax-m3.1-flash:cloud',
    messages: [],
    attachments: [],
    isExpertRoom: false,
  };
  const noRazona = {
    id: 'e31-plano-' + Date.now(),
    title: 'E31 plano',
    date: ahora,
    model: 'llama3.2:latest',
    messages: [],
    attachments: [],
    isExpertRoom: false,
  };
  const sala = {
    id: 'e31-sala-' + Date.now(),
    title: 'E31 sala',
    date: ahora,
    models: ['minimax-m3.1-flash:cloud', 'llama3.2:latest'],
    model: 'minimax-m3.1-flash:cloud',
    messages: [],
    attachments: [],
    isExpertRoom: true,
  };

  app.chats.unshift(razona, noRazona, sala);
  app.saveChats();
  return true;
})()`);

// --- 1. Chat individual con un modelo que razona --------------------------
console.log("--- Chat individual ---");
await cdp.evaluate(`(() => {
  const app = window.msnai;
  app.selectChat(app.chats.find(c => c.title === 'E31 razona').id);
  return true;
})()`);
await sleep(300);

const individual = await cdp.evaluate(`(() => {
  const el = document.getElementById('reasoning-effort-chat-select');
  return {
    existe: !!el,
    visible: !!el && el.style.display !== 'none',
    valor: el ? el.value : null,
    opciones: el ? Array.from(el.options).map(o => o.value) : [],
  };
})()`);
check("el selector del chat existe", individual.existe);
check(
  "se muestra con un modelo que razona",
  individual.visible,
  `display=${individual.visible ? "visible" : "oculto"}`,
);
check(
  "ofrece heredar, sin nivel y los cuatro niveles",
  ["inherit", "none", "low", "medium", "high", "max"].every((v) =>
    individual.opciones.includes(v),
  ),
  individual.opciones.join(", "),
);
check(
  "por defecto hereda el ajuste general",
  individual.valor === "inherit",
  `valor=${individual.valor}`,
);

// Cambiarlo a "low" debe guardarse en el chat.
const guardado = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const el = document.getElementById('reasoning-effort-chat-select');
  el.value = 'low';
  el.dispatchEvent(new Event('change'));
  const chat = app.chats.find(c => c.title === 'E31 razona');
  return {
    nivel: chat.reasoningEffort,
    aplicado: app.getThinkOption(chat.model, 4000, chat),
    general: app.getReasoningEffort(),
  };
})()`);
check(
  "el nivel elegido se guarda en el chat",
  guardado.nivel === "low",
  `nivel=${guardado.nivel}`,
);
check(
  "y se aplica a ese chat",
  guardado.aplicado === "low",
  `think=${JSON.stringify(guardado.aplicado)}`,
);

// --- 2. Chat individual con un modelo que NO razona ----------------------
await cdp.evaluate(`(() => {
  const app = window.msnai;
  app.selectChat(app.chats.find(c => c.title === 'E31 plano').id);
  return true;
})()`);
await sleep(300);

const plano = await cdp.evaluate(`(() => {
  const el = document.getElementById('reasoning-effort-chat-select');
  return {
    visible: !!el && el.style.display !== 'none',
    razonamiento: window.msnai.isThinkingModel('llama3.2:latest'),
  };
})()`);
check(
  "un modelo sin razonamiento NO tiene selector de nivel",
  plano.visible === false,
);
check(
  "y la app lo sabe (no razona)",
  plano.razonamiento === false,
);

// --- 3. Sala de expertos: un nivel POR PARTICIPANTE ----------------------
console.log("\n--- Sala de expertos ---");
await cdp.evaluate(`(() => {
  const app = window.msnai;
  app.selectChat(app.chats.find(c => c.title === 'E31 sala').id);
  return true;
})()`);
await sleep(300);

const sala = await cdp.evaluate(`(() => {
  const btn = document.getElementById('reasoning-effort-room-btn');
  return { existe: !!btn, visible: !!btn && btn.style.display !== 'none' };
})()`);
check("el boton de la sala existe", sala.existe);
check("se muestra en una sala de expertos", sala.visible);

const panel = await cdp.evaluate(`(() => {
  const app = window.msnai;
  app.openReasoningEffortRoomPanel();
  const lista = document.getElementById('reasoning-effort-room-list');
  const filas = Array.from(lista.querySelectorAll('.reasoning-effort-room-row')).map(
    (f) => ({
      modelo: f.querySelector('.reasoning-effort-room-model').textContent,
      select: !!f.querySelector('select'),
      nota: f.querySelector('.reasoning-effort-room-note')
        ? f.querySelector('.reasoning-effort-room-note').textContent
        : null,
    }),
  );
  return { abierto: document.getElementById('reasoning-effort-room-panel').style.display === 'block', filas };
})()`);
check("el panel se abre", panel.abierto);
check(
  "lista a los dos participantes",
  panel.filas.length === 2,
  panel.filas.map((f) => f.modelo).join(", "),
);
const filaCloud = panel.filas.find((f) => f.modelo.includes("minimax"));
const filaPlano = panel.filas.find((f) => f.modelo.includes("llama3.2"));
check(
  "el que razona tiene selector de nivel",
  !!(filaCloud && filaCloud.select),
);
check(
  "el que NO razona recibe el aviso y no selector",
  !!(filaPlano && !filaPlano.select && filaPlano.nota),
  filaPlano ? filaPlano.nota : "",
);

// Cambiar el nivel de un participante y comprobar que se guarda.
const porParticipante = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const chat = app.chats.find(c => c.title === 'E31 sala');
  const select = document.querySelector(
    '#reasoning-effort-room-list select[data-model="minimax-m3.1-flash:cloud"]',
  );
  if (!select) return { error: 'no hay selector' };
  select.value = 'high';
  select.dispatchEvent(new Event('change'));
  return {
    mapa: chat.reasoningEffortByModel,
    aplicado: app.getThinkOption('minimax-m3.1-flash:cloud', 4000, chat),
    otro: app.getThinkOption('llama3.2:latest', 4000, chat),
  };
})()`);
check(
  "el nivel se guarda POR PARTICIPANTE",
  porParticipante.mapa &&
    porParticipante.mapa["minimax-m3.1-flash:cloud"] === "high",
  JSON.stringify(porParticipante.mapa),
);
check(
  "y se aplica a ese participante",
  porParticipante.aplicado === "high",
  `think=${JSON.stringify(porParticipante.aplicado)}`,
);
check(
  "los demas participantes no se ven afectados",
  porParticipante.otro === undefined,
  `think=${JSON.stringify(porParticipante.otro)}`,
);

// --- 4. El ajuste general sigue siendo el valor por defecto --------------
console.log("\n--- El ajuste general manda si el chat no lo cambia ---");
const general = await cdp.evaluate(`(() => {
  const app = window.msnai;
  app.settings.reasoningEffort = 'medium';
  const chat = app.chats.find(c => c.title === 'E31 sala');
  // El participante sin nivel propio hereda el general.
  return app.getThinkOption('minimax-m3.1-flash:cloud', 4000, {
    isExpertRoom: true,
    models: ['minimax-m3.1-flash:cloud'],
    reasoningEffortByModel: {},
  });
})()`);
check(
  "sin nivel propio, se usa el general",
  general === "medium",
  `think=${JSON.stringify(general)}`,
);

console.log(
  `\n${fallos === 0 ? "✅ E31: todas las comprobaciones pasan" : `❌ E31: ${fallos} fallos`}`,
);
process.exit(fallos > 0 ? 1 : 0);

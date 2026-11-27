/**
 * Verifica las correcciones de la ronda E32.
 *
 * Comprueba:
 *   1. El selector de nivel NO muestra el marcador "{value}" sin
 *      substituir, y dice que nivel hereda.
 *   2. El boton de nivel por participante esta en la barra de la derecha,
 *      junto al de limpiar, y con el icono del MSN.
 *   3. Los botones del modal de sala parecen botones.
 *   4. El texto de un chat que responde en segundo plano NO borra el que
 *      se esta leyendo (el "flash").
 *   5. El modal de sala dice la RAM TOTAL del equipo y distingue el piso
 *      de lo recomendado.
 *
 * Ejecutar con: node tests/e2e/verify_e32_ui_ram.mjs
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

console.log("=== E32: nivel, estilos, parpadeo y RAM ===\n");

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

// --- 1. El selector de nivel dice que nivel hereda ------------------------
const selector = await cdp.evaluate(`(() => {
  const sel = document.getElementById('reasoning-effort-chat-select');
  if (!sel) return { existe: false };
  const op = sel.querySelector('option[value="inherit"]');
  return {
    existe: true,
    texto: op ? op.textContent : '',
    tieneMarcador: op ? op.textContent.includes('{value}') : false,
  };
})()`);

check("el selector de nivel existe", selector.existe);
check(
  "la opcion General no muestra el marcador {value}",
  !selector.tieneMarcador,
  selector.texto,
);
check(
  "y dice que hereda el ajuste general",
  /general/i.test(selector.texto || ""),
  selector.texto,
);

// --- 2. El boton de la sala esta en la barra derecha ----------------------
const botonSala = await cdp.evaluate(`(() => {
  const b = document.getElementById('reasoning-effort-room-btn');
  if (!b) return { existe: false };
  const padre = b.parentElement;
  const ul = padre && padre.closest('ul');
  const limpiar = document.getElementById('clear-current-chat-btn');
  const rB = b.getBoundingClientRect();
  const rL = limpiar ? limpiar.getBoundingClientRect() : null;
  return {
    existe: true,
    enBarraDerecha: !!ul && ul.id === 'right',
    clase: b.className,
    icono: b.style.background || '',
    aLaIzquierda: rL ? rB.left < rL.left : false,
  };
})()`);

check("el boton de nivel por participante existe", botonSala.existe);
check(
  "esta en la barra de la derecha",
  botonSala.enBarraDerecha,
  botonSala.clase,
);
check(
  "usa el icono del MSN (no un emoji)",
  /1539\.png/.test(botonSala.icono) && !/🧠/.test(botonSala.icono),
  botonSala.icono,
);
check(
  "y queda a la izquierda del boton de limpiar",
  botonSala.aLaIzquierda,
);

// --- 3. Los botones del modal parecen botones ---------------------------
const botones = await cdp.evaluate(`(() => {
  const ids = ['room-system-prompt-default-btn','cancel-expert-room-btn','create-expert-room-btn'];
  const out = {};
  for (const id of ids) {
    const b = document.getElementById(id);
    out[id] = b ? getComputedStyle(b).borderImageSource : null;
  }
  return out;
})()`);
for (const [id, src] of Object.entries(botones)) {
  check(
    `${id} tiene el borde del MSN`,
    typeof src === "string" && src.includes("button_border"),
    src || "sin estilo",
  );
}

// --- 4. Un chat en segundo plano NO borra el que se lee -----------------
const parpadeo = await cdp.evaluate(`(async () => {
  const app = window.msnai;
  const ahora = new Date().toISOString();

  const visible = {
    id: 'e32-visible-' + Date.now(),
    title: 'E32 visible',
    date: ahora,
    model: 'llama3.2:latest',
    messages: [
      { type: 'user', content: 'hola', timestamp: ahora },
      { type: 'ai', content: 'texto que se esta leyendo', timestamp: ahora, model: 'llama3.2:latest' },
    ],
    attachments: [],
    isExpertRoom: false,
  };
  const fondo = {
    id: 'e32-fondo-' + Date.now(),
    title: 'E32 fondo',
    date: ahora,
    model: 'llama3.2:latest',
    messages: [
      { type: 'user', content: 'otro', timestamp: ahora },
      { type: 'ai', content: 'RESPUESTA DEL FONDO', timestamp: ahora, model: 'llama3.2:latest' },
    ],
    attachments: [],
    isExpertRoom: false,
  };
  app.chats.push(visible, fondo);
  app.selectChat(visible.id);
  await new Promise((r) => setTimeout(r, 120));

  const antes = document.getElementById('messages-area').textContent;

  // Al pintar el chat de fondo NO se debe tocar el area del chat visible.
  app.renderMessages(fondo);
  await new Promise((r) => setTimeout(r, 120));
  const despues = document.getElementById('messages-area').textContent;

  app.chats = app.chats.filter((c) => c.id !== visible.id && c.id !== fondo.id);
  return { antes, despues };
})()`);

check(
  "el chat visible no se borra cuando se pinta otro chat",
  parpadeo.despues.includes("texto que se esta leyendo"),
);
check(
  "y el contenido del chat de fondo no aparece en el visible",
  !parpadeo.despues.includes("RESPUESTA DEL FONDO"),
);

// --- 5. El modal de sala dice la RAM del equipo --------------------------
const ram = await cdp.evaluate(`(async () => {
  const app = window.msnai;
  app.availableModels = [
    { name: 'qwen3-vl:2b', size: 1.9e9, details: { context_length: 32768, parameter_size: '2B' }, capabilities: ['completion','thinking'] },
    { name: 'llama3.2:latest', size: 2.0e9, details: { context_length: 131072, parameter_size: '3.2B' }, capabilities: ['completion'] },
  ];
  app.showExpertRoomModal();
  await new Promise((r) => setTimeout(r, 200));
  const casillas = Array.from(document.querySelectorAll('.expert-room-model-checkbox'));
  for (const c of casillas) { c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); }
  await new Promise((r) => setTimeout(r, 200));
  const resumen = document.getElementById('expert-room-memory-summary');
  const texto = resumen ? resumen.textContent : '';
  const equipo = app.getServerTotalRamBytes ? app.getServerTotalRamBytes() : 0;
  const modal = document.getElementById('expert-room-modal');
  if (modal) modal.style.display = 'none';
  return { texto, equipo };
})()`);

check(
  "el modal dice la RAM total del equipo",
  /equipo/i.test(ram.texto),
  ram.texto.slice(0, 160),
);
check(
  "y distingue la RAM minima de la recomendada",
  /m.nima/i.test(ram.texto) && /recomendada/i.test(ram.texto),
);
check(
  "no anuncia la RAM LIBRE como si fuera la del equipo",
  !/Disponible:/.test(ram.texto),
);

console.log(
  fallos === 0
    ? "\n✅ E32: todo correcto\n"
    : `\n❌ E32: ${fallos} fallos\n`,
);
process.exit(fallos > 0 ? 1 : 0);

/**
 * Verifica que los NIVELES de razonamiento se ofrecian solo donde sirven
 * (E34).
 *
 * Lo que se comprueba:
 *   1. El ajuste general no ofrece como activos los niveles que NINGUN
 *      modelo disponible admite (antes los ofrecia siempre y el servidor los
 *      descartaba en silencio: el usuario creia que no hacia nada).
 *   2. El selector de un chat con un modelo LOCAL (que solo admite
 *      encendido/apagado) ofrece solo eso: ni un nivel con nombre.
 *   3. Ese selector NO esta bloqueado: el usuario siempre puede encender o
 *      apagar el razonamiento.
 *   4. El nivel general que un modelo no admite NO se le manda: se razona
 *      como el modelo decida.
 *   5. La nota que explica el alcance del ajuste general esta escrita.
 *
 * Ejecutar con: node tests/e2e/verify_reasoning_niveles_honestos.mjs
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

console.log("=== E34: los niveles se ofrecen solo donde sirven ===\n");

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

// Los contratos se consultan al conectar: se espera a tenerlos todos.
let completos = false;
try {
  await waitFor(
    cdp,
    `!!(window.msnai.contratosRazonamientoCompletos && window.msnai.contratosRazonamientoCompletos())`,
    20000,
    "contratos",
  );
  completos = true;
} catch {
  completos = false;
}
check(
  "se consulta el contrato de razonamiento de todos los modelos",
  completos,
  completos
    ? "todos los modelos tienen contrato"
    : "la prueba sigue con lo que haya",
);

// --- 1. El ajuste general no ofrece lo que nadie admite -------------------
console.log("\n--- El ajuste general ---");
const general = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const sel = document.getElementById('reasoning-effort-select');
  const nota = document.getElementById('reasoning-effort-scope-note');
  const admitidos = app.nivelesAdmitidosGlobal();
  const opciones = sel
    ? Array.from(sel.options).filter(o => ['low','medium','high','max'].includes(o.value))
        .map(o => ({ valor: o.value, deshabilitado: o.disabled }))
    : [];
  return {
    admitidos,
    opciones,
    nota: nota ? nota.textContent.trim() : null,
    hayNota: !!nota,
  };
})()`);

check(
  "el ajuste general tiene los cuatro niveles en la lista",
  general.opciones.length === 4,
  general.opciones.map((o) => o.valor).join(", "),
);

const coherencia = general.opciones.every(
  (o) => o.deshabilitado === !general.admitidos.includes(o.valor),
);
check(
  "cada nivel esta deshabilitado si y solo si ningun modelo lo admite",
  coherencia,
  `admitidos: ${general.admitidos.join(", ") || "ninguno"}`,
);

check(
  "hay una nota que explica el alcance del ajuste",
  general.hayNota && general.nota && general.nota.length > 10,
  general.nota ? general.nota.slice(0, 90) : "sin nota",
);

// --- 2 y 3. El selector de un chat con un modelo local -------------------
console.log("\n--- El selector del chat ---");
const preparacion = await cdp.evaluate(`(() => {
  const app = window.msnai;
  // Un modelo LOCAL que razona pero que NO admite niveles con nombre
  // (su contrato es solo encendido/apagado).
  let local = null;
  for (const m of app.availableModels) {
    const nombre = m.name || m.model;
    const c = app.modelThinkingContract && app.modelThinkingContract[nombre];
    if (!c || !Array.isArray(c.values)) continue;
    if (!c.values.some(v => typeof v === 'string')) {
      if ((m.capabilities || []).includes('thinking')) { local = nombre; break; }
    }
  }
  if (!local) return { local: null };

  const ahora = new Date().toISOString();
  const chat = {
    id: 'e34-local-' + Date.now(),
    title: 'E34 local',
    date: ahora,
    model: local,
    messages: [],
    attachments: [],
    isExpertRoom: false,
  };
  app.chats.unshift(chat);
  app.saveChats();
  app.selectChat(chat.id);
  return { local, id: chat.id };
})()`);

if (!preparacion.local) {
  console.log(
    "  ℹ️  No hay ningun modelo local que solo admita encendido/apagado: " +
      "se omite esta parte.",
  );
} else {
  await sleep(400);
  const chat = await cdp.evaluate(`(() => {
    const el = document.getElementById('reasoning-effort-chat-select');
    return {
      visible: !!el && el.style.display !== 'none',
      deshabilitado: el ? el.disabled : null,
      valores: el ? Array.from(el.options).map(o => o.value) : [],
    };
  })()`);

  check(
    "el selector se ve con un modelo local",
    chat.visible,
    preparacion.local,
  );
  check(
    "NO se ofrece ningun nivel con nombre (el modelo no los admite)",
    !chat.valores.some((v) =>
      ["low", "medium", "high", "max"].includes(v),
    ),
    chat.valores.join(", "),
  );
  check(
    "el selector NO esta bloqueado (el usuario puede encender o apagar)",
    chat.deshabilitado === false,
    `disabled=${chat.deshabilitado}`,
  );
  check(
    "se puede elegir apagar el razonamiento",
    chat.valores.includes("off"),
  );

  // --- 4. El nivel general no admitido no se manda ------------------------
  const nivel = await cdp.evaluate(`(() => {
    const app = window.msnai;
    const s = JSON.parse(localStorage.getItem('msnai-settings') || '{}');
    s.reasoningEffort = 'high';
    s.modelThinking = 'on';
    localStorage.setItem('msnai-settings', JSON.stringify(s));
    app.settings.reasoningEffort = 'high';
    app.settings.modelThinking = 'on';
    const chat = app.chats.find(c => c.title === 'E34 local');
    const think = app.getThinkOption('${preparacion.local}', 4000, chat);
    return {
      think,
      efectivo: app.nivelEfectivoGeneral('${preparacion.local}'),
    };
  })()`);

  check(
    "a un modelo que no admite el nivel no se le manda el nivel",
    nivel.think !== "high",
    `think=${JSON.stringify(nivel.think)}`,
  );
  check(
    "y lo que hereda es 'sin nivel'",
    nivel.efectivo === "",
    `efectivo=${JSON.stringify(nivel.efectivo)}`,
  );

  // Se deja el ajuste como estaba.
  await cdp.evaluate(`(() => {
    const s = JSON.parse(localStorage.getItem('msnai-settings') || '{}');
    s.reasoningEffort = '';
    s.modelThinking = 'auto';
    localStorage.setItem('msnai-settings', JSON.stringify(s));
    window.msnai.settings.reasoningEffort = '';
    window.msnai.settings.modelThinking = 'auto';
    return true;
  })()`);
}

console.log(
  `\n${fallos === 0 ? "✅ E34: todas las comprobaciones pasan" : `❌ E34: ${fallos} fallos`}`,
);
process.exit(fallos > 0 ? 1 : 0);

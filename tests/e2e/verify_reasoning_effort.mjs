/**
 * Verifica el NIVEL DE EFUERZO del razonamiento (E30).
 *
 * Comprueba tres cosas:
 *   1. La interfaz ofrece el selector con los cuatro niveles que acepta el
 *      servidor (low, medium, high, max) mas la opcion de no poner nivel.
 *   2. El nivel se guarda y se recupera, y se deshabilita cuando el
 *      razonamiento esta apagado.
 *   3. El nivel llega de verdad al servidor: se manda un mensaje con nivel
 *      "low" a un modelo que razona y se comprueba que la respuesta llega
 *      (con "low" el modelo casi no razona: es la prueba de que el campo
 *      "think" con nivel no lo rechaza el servidor).
 *
 * Ejecutar con: node tests/e2e/verify_reasoning_effort.mjs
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

console.log("=== E30: el nivel de esfuerzo del razonamiento ===\n");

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

// --- 1. La interfaz ------------------------------------------------------
console.log("--- La interfaz ---");
const select = await cdp.evaluate(`(() => {
  const el = document.getElementById('reasoning-effort-select');
  if (!el) return null;
  return {
    valores: Array.from(el.options).map(o => o.value),
    nivel: el.value,
    deshabilitado: el.disabled,
  };
})()`);
check("el selector de nivel existe", select !== null);
if (select) {
  check(
    "ofrece los cuatro niveles del servidor",
    ["low", "medium", "high", "max"].every((v) =>
      select.valores.includes(v),
    ),
    select.valores.join(", "),
  );
  check(
    "ofrece la opcion de no poner nivel",
    select.valores.includes(""),
  );
}

// --- 2. Se guarda y se deshabilita con el razonamiento apagado -----------
console.log("\n--- El ajuste ---");
await cdp.evaluate(`(() => {
  const s = JSON.parse(localStorage.getItem('msnai-settings') || '{}');
  s.reasoningEffort = 'low';
  localStorage.setItem('msnai-settings', JSON.stringify(s));
  return true;
})()`);
await cdp.send("Page.reload", {});
await waitFor(
  cdp,
  `!!(window.msnai && window.msnai.availableModels && window.msnai.availableModels.length > 0)`,
  40000,
  "recarga",
);

const leido = await cdp.evaluate(`(() => ({
  ajuste: window.msnai.getReasoningEffort(),
  select: (document.getElementById('reasoning-effort-select') || {}).value,
}))()`);
check("el nivel guardado se recupera", leido.ajuste === "low", `ajuste=${leido.ajuste}`);
check("el selector muestra el nivel guardado", leido.select === "low", `select=${leido.select}`);

await cdp.evaluate(`(() => {
  const s = JSON.parse(localStorage.getItem('msnai-settings') || '{}');
  s.modelThinking = 'off';
  localStorage.setItem('msnai-settings', JSON.stringify(s));
  return true;
})()`);
await cdp.send("Page.reload", {});
await waitFor(
  cdp,
  `!!(window.msnai && window.msnai.availableModels && window.msnai.availableModels.length > 0)`,
  40000,
  "recarga",
);
const off = await cdp.evaluate(`(() => ({
  deshabilitado: (document.getElementById('reasoning-effort-select') || {}).disabled,
  think: window.msnai.getThinkOption('minimax-m3.1-flash:cloud', 4000),
}))()`);
check(
  "con el razonamiento apagado, el selector se deshabilita",
  off.deshabilitado === true,
);
check(
  "con el razonamiento apagado, no se pide razonamiento",
  off.think === false,
  `think=${off.think}`,
);

// --- 3. El nivel llega al servidor --------------------------------------
console.log("\n--- El nivel llega al servidor ---");
await cdp.evaluate(`(() => {
  const s = JSON.parse(localStorage.getItem('msnai-settings') || '{}');
  s.modelThinking = 'auto';
  s.reasoningEffort = 'low';
  s.selectedModel = 'minimax-m3.1-flash:cloud';
  s.maxTokens = 1500;
  localStorage.setItem('msnai-settings', JSON.stringify(s));
  return true;
})()`);
await cdp.send("Page.reload", {});
await waitFor(
  cdp,
  `!!(window.msnai && window.msnai.availableModels && window.msnai.availableModels.length > 0)`,
  40000,
  "recarga",
);

// Lo que la app calcula para este modelo con nivel "low".
const decidido = await cdp.evaluate(`(() => ({
  think: window.msnai.getThinkOption('minimax-m3.1-flash:cloud', 1500),
  sinNivel: window.msnai.getThinkOption('llama3.2:latest', 1500),
}))()`);
check(
  "con nivel \"low\" la app pide \"low\"",
  decidido.think === "low",
  `think=${JSON.stringify(decidido.think)}`,
);
check(
  "a un modelo SIN razonamiento no se le pide nada",
  decidido.sinNivel === undefined,
  `think=${JSON.stringify(decidido.sinNivel)}`,
);

// Peticion real: el servidor tiene que ACEPTAR el nivel.
const respuesta = await cdp.evaluate(`(async () => {
  try {
    const servidor = (window.msnai && window.msnai.settings && window.msnai.settings.ollamaServer) || 'http://localhost:11434';
    const r = await fetch(servidor + '/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'minimax-m3.1-flash:cloud',
        stream: false,
        think: 'low',
        messages: [{ role: 'user', content: 'Di solo: ok' }],
        options: { num_predict: 64 },
      }),
    });
    const cuerpo = await r.json();
    return {
      ok: r.ok,
      estado: r.status,
      error: cuerpo.error ? String(cuerpo.error).slice(0, 160) : null,
      chars: (cuerpo.message && cuerpo.message.content || '').length,
    };
  } catch (e) {
    return { ok: false, estado: 0, error: String(e), chars: 0 };
  }
})()`);
check(
  "el servidor acepta el nivel \"low\"",
  respuesta.ok === true,
  respuesta.error ? respuesta.error : `estado=${respuesta.estado}`,
);
check(
  "y el modelo responde con el nivel \"low\"",
  respuesta.ok === true && respuesta.chars > 0,
  `${respuesta.chars} caracteres`,
);

console.log(
  `\n${fallos === 0 ? "✅ E30: todas las comprobaciones pasan" : `❌ E30: ${fallos} fallos`}`,
);
process.exit(fallos > 0 ? 1 : 0);

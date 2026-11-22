/**
 * Diagnostico de la UI al arrancar: selector de modelo, etiqueta del modelo
 * actual y los controles nuevos de Ajustes -> Avanzado.
 */

import {
  CDP,
  APP_URL,
  connect,
  findTarget,
  launchChrome,
  sleep,
  waitFor,
} from "./helper_cdp.mjs";

// --- Arranque (navegador + conexion) -------------------------------------
const chrome = launchChrome();
if (!chrome) {
  console.log(
    "⚠️  No se encuentra Chrome/Chromium: prueba E2E omitida.\n" +
      "    Define CHROME_PATH con la ruta al ejecutable para ejecutarla.",
  );
  process.exit(0);
}
const cdp = await connect(await findTarget());

await cdp.send("Page.setInterceptFileChooserDialog", { enabled: false }).catch(() => {});

await cdp.send("Page.navigate", { url: APP_URL });
await waitFor(
  cdp,
  `!!(window.msnai && window.msnai.availableModels && window.msnai.availableModels.length > 0)`,
  40000,
  "carga",
);
await sleep(2500);

const ui = await cdp.evaluate(`(() => {
  const a = window.msnai;
  const sel = document.getElementById('model-select');
  const cur = document.getElementById('current-model');
  const th = document.getElementById('model-thinking-select');
  const to = document.getElementById('api-timeout-input');
  return JSON.stringify({
    selectedModel: a.settings.selectedModel,
    valor_select: sel && sel.value,
    opciones_select: sel ? sel.options.length : -1,
    texto_modelo_actual: cur && cur.textContent.trim(),
    thinking_select: th ? th.value : null,
    thinking_opciones: th ? Array.from(th.options).map(o => o.value) : null,
    timeout_input: to ? to.value : null,
    timeout_min: to ? to.min : null,
    timeout_max: to ? to.max : null,
    modelos_disponibles: a.availableModels.length,
    conectado: a.isConnected,
    hostInfoLevel: a.hostInfoLevel,
    residentSizes: Object.keys(a.residentModelSizes || {}).length,
  });
})()`);
console.log("=== UI al arrancar ===");
console.log(JSON.stringify(JSON.parse(ui), null, 2));

// Comprobar el guardado de los ajustes nuevos (se guardan con el boton).
const guardado = await cdp.evaluate(`(() => {
  const a = window.msnai;
  const th = document.getElementById('model-thinking-select');
  const to = document.getElementById('api-timeout-input');
  th.value = 'off'; th.dispatchEvent(new Event('change'));
  to.value = '300'; to.dispatchEvent(new Event('change'));
  document.getElementById('save-settings').click();
  return JSON.stringify({
    modelThinking: a.settings.modelThinking,
    apiTimeout: a.settings.apiTimeout,
  });
})()`);
console.log("\n=== Guardado de los ajustes nuevos ===");
console.log(guardado);

await sleep(800);
const persistido = await cdp.evaluate(`(() => {
  const s = JSON.parse(localStorage.getItem('msnai-settings') || '{}');
  return JSON.stringify({ modelThinking: s.modelThinking, apiTimeout: s.apiTimeout });
})()`);
console.log("Persistido en localStorage:", persistido);

// Volver a "auto" para no ensuciar la configuracion.
await cdp.evaluate(`(() => {
  const a = window.msnai;
  document.getElementById('model-thinking-select').value = 'auto';
  document.getElementById('api-timeout-input').value = '180';
  document.getElementById('save-settings').click();
  return true;
})()`);

// Abrir el modal de sala de expertos y MARCAR un modelo local para que
// aparezca el resumen de RAM.
await cdp.evaluate(`document.getElementById('new-room-btn').click(); true`);
await sleep(3000);
await cdp.evaluate(`(() => {
  const cb = document.querySelector('input.expert-room-model-checkbox[value="qwen3.5:4b"]');
  if (!cb) throw new Error('no se encuentra qwen3.5:4b');
  cb.click();
  return true;
})()`);
await sleep(1500);
const modal = await cdp.evaluate(`(() => {
  const m = document.getElementById('expert-room-modal');
  const mem = document.getElementById('expert-room-memory-summary');
  return JSON.stringify({
    modal_visible: getComputedStyle(m).display,
    checkboxes: document.querySelectorAll('.expert-room-model-checkbox').length,
    marcados: document.querySelectorAll('.expert-room-model-checkbox:checked').length,
    resumen_ram_visible: mem ? getComputedStyle(mem).display : null,
    resumen_ram_texto: mem ? mem.textContent.trim().slice(0, 400) : null,
    hay_warning_ram: !!document.querySelector('.expert-room-ram-warning'),
  });
})()`);
console.log("\n=== Modal de sala de expertos (con 1 local marcado) ===");
console.log(JSON.stringify(JSON.parse(modal), null, 2));

console.log("\n=== Errores de consola ===");
console.log(
  cdp.consola.filter((c) => c.startsWith("[error]")).join("\n") || "(ninguno)",
);
console.log("\n=== Dialogos nativos ===");
console.log(cdp.dialogos?.join("\n") || "(ninguno)");

cdp.close();
chrome.kill("SIGKILL");
process.exit(0);

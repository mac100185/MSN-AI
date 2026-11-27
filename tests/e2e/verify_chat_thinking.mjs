/**
 * Verifica el bloque de razonamiento en el CHAT INDIVIDUAL (camino con
 * streaming, /api/generate). El camino de la sala ya esta cubierto por
 * verify_thinking_e2e.mjs.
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

let fallos = 0;
function check(nombre, cond, detalle = "") {
  if (cond) console.log(`  ✅ ${nombre}${detalle ? ` — ${detalle}` : ""}`);
  else {
    fallos++;
    console.log(`  ❌ ${nombre}${detalle ? ` — ${detalle}` : ""}`);
  }
}


console.log("=== CHAT INDIVIDUAL: el razonamiento se pliega ===\n");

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

// Modelo cloud que razona + razonamiento SIEMPRE.
await cdp.evaluate(`(() => {
  const s = JSON.parse(localStorage.getItem('msnai-settings') || '{}');
  s.maxTokens = 1500; s.numCtx = 16384; s.modelThinking = 'on';
  s.selectedModel = 'minimax-m3.1-flash:cloud';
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

await cdp.evaluate(`(() => {
  const a = window.msnai;
  a.createNewChat();
  const sel = document.getElementById('model-select');
  if (sel) { sel.value = 'minimax-m3.1-flash:cloud'; sel.dispatchEvent(new Event('change')); }
  return true;
})()`);
await sleep(1000);

await cdp.evaluate(`(() => {
  // Interceptar /api/generate para ver el estado y el cuerpo de la respuesta.
  window.__gen = [];
  const original = window.fetch;
  window.fetch = async function (input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    if (String(url).includes('/api/generate')) {
      const body = init && init.body ? JSON.parse(init.body) : null;
      try {
        const res = await original.apply(this, arguments);
        const clone = res.clone();
        const texto = await clone.text();
        window.__gen.push({
          status: res.status,
          ok: res.ok,
          body: body && { model: body.model, think: body.think, num_predict: body.options && body.options.num_predict, num_ctx: body.options && body.options.num_ctx },
          respuesta: texto.slice(0, 600),
        });
        return res;
      } catch (e) {
        window.__gen.push({ error: String(e) });
        throw e;
      }
    }
    return original.apply(this, arguments);
  };
  return true;
})()`);

await cdp.evaluate(`(() => {
  document.getElementById('message-input').value = 'En dos frases: que es el barroco.';
  document.getElementById('send-button').click();
  return true;
})()`);

console.log("→ Esperando el bloque de razonamiento...");
try {
  await waitFor(
    cdp,
    `document.querySelectorAll('details.thinking-block').length > 0`,
    180000,
    "bloque",
  );
} catch {
  console.log("   NO llegó. Estado:");
  console.log(
    JSON.stringify(
      JSON.parse(
        await cdp.evaluate(`JSON.stringify({
          mensajes: document.querySelectorAll('#messages-area .message').length,
          bloques: document.querySelectorAll('details.thinking-block').length,
          html: (document.getElementById('messages-area')?.innerHTML || '').slice(-800),
        })`),
      ),
      null,
      2,
    ),
  );
  console.log("\n=== RESPUESTAS DE /api/generate ===");
  console.log(
    await cdp.evaluate(`JSON.stringify(window.__gen, null, 2)`),
  );
  console.log(
    "\n=== CONSOLA (errores y últimos avisos) ===",
  );
  console.log(
    cdp.consola
      .filter((c) => c.includes("error") || c.includes("Error") || c.includes("❌"))
      .slice(-15)
      .join("\n") || "(sin errores en consola)",
  );
  console.log("\n=== CONSOLA (últimas 25 líneas) ===");
  console.log(cdp.consola.slice(-25).join("\n"));
  cdp.close();
  chrome.kill("SIGKILL");
  process.exit(1);
}
await sleep(2500);

const r = JSON.parse(
  await cdp.evaluate(`(() => {
  const b = document.querySelector('details.thinking-block');
  const body = b.querySelector('.thinking-body');
  const msg = b.closest('.message');
  const content = msg ? msg.querySelector('.message-content') : null;
  const razonamiento = body ? body.textContent.trim() : '';
  // innerText respeta el renderizado: si el bloque esta plegado, el
  // razonamiento NO aparece en el texto visible del mensaje.
  const visible = content ? content.innerText : '';
  return JSON.stringify({
    etiqueta: b.tagName,
    tiene_open: b.hasAttribute('open'),
    display_cuerpo: body ? getComputedStyle(body).display : null,
    resumen: b.querySelector('summary').textContent.trim(),
    longitud: razonamiento.length,
    razonamiento_visible_en_mensaje: visible.includes(razonamiento.slice(0, 60)),
    texto_visible: visible.slice(0, 200),
    texto_mensaje: content ? content.textContent.trim().slice(0, 150) : null,
  });
})()`),
);

console.log(JSON.stringify(r, null, 2));
check("es un <details>", r.etiqueta === "DETAILS");
check("nace plegado", r.tiene_open === false);
check("el cuerpo está oculto", r.display_cuerpo === "none", r.display_cuerpo);
check("tiene razonamiento", r.longitud > 0, `${r.longitud} caracteres`);
check(
  "el razonamiento NO es visible en el mensaje (esta plegado)",
  r.razonamiento_visible_en_mensaje === false,
);

const abierto = JSON.parse(
  await cdp.evaluate(`(() => {
  const b = document.querySelector('details.thinking-block');
  b.querySelector('summary').click();
  const body = b.querySelector('.thinking-body');
  return JSON.stringify({
    open: b.hasAttribute('open'),
    display: getComputedStyle(body).display,
    alto: Math.round(body.getBoundingClientRect().height),
  });
})()`),
);
console.log("Al desplegar:", JSON.stringify(abierto));
check("se despliega al hacer click", abierto.open === true && abierto.alto > 0);

console.log("\nErrores de consola:");
console.log(
  cdp.consola.filter((c) => c.startsWith("[error]")).join("\n") || "  (ninguno)",
);

console.log(`\n=== ${fallos === 0 ? "TODO EN VERDE" : fallos + " FALLOS"} ===\n`);
cdp.close();
chrome.kill("SIGKILL");
process.exit(fallos === 0 ? 0 : 1);

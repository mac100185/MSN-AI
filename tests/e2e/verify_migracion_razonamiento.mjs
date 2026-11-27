/**
 * Verifica la migración de los chats antiguos: un mensaje guardado con el
 * HTML del razonamiento DENTRO del contenido debe quedar separado al
 * arrancar.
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


console.log("=== MIGRACIÓN DE CHATS ANTIGUOS ===\n");

await cdp.send("Page.navigate", { url: APP_URL });
await waitFor(
  cdp,
  `!!(window.msnai && window.msnai.availableModels)`,
  40000,
  "carga",
);

// E39: la app tiene que estar LISTA (chats cargados, modelos
// disponibles y ningun createNewChat() pendiente del arranque).
await waitForAppReady(cdp);

// Sembrar un chat con el razonamiento dentro del contenido (formato antiguo).
await cdp.evaluate(`(() => {
  const legacy = [{
    id: 'legacy-1',
    title: 'Chat antiguo',
    date: new Date().toISOString(),
    model: 'llama3.2:latest',
    attachments: [],
    messages: [
      { type: 'user', content: 'Hola', timestamp: new Date().toISOString() },
      {
        type: 'ai',
        content: '<details class="thinking-block"><summary>🤔 IA está pensando</summary><div class="thinking-body">Razonamiento antiguo de prueba.</div></details>La respuesta antigua.',
        timestamp: new Date().toISOString(),
      },
    ],
  }];
  localStorage.setItem('msnai-chats', JSON.stringify(legacy));
  return true;
})()`);
await cdp.send("Page.reload", {});
await waitFor(
  cdp,
  `!!(window.msnai && window.msnai.availableModels)`,
  40000,
  "recarga",
);
await sleep(1500);

const r = JSON.parse(
  await cdp.evaluate(`(() => {
  const a = window.msnai;
  const chat = a.chats.find(c => c.id === 'legacy-1');
  const m = chat && chat.messages.find(x => x.type === 'ai');
  return JSON.stringify({
    encontrado: !!m,
    thinking: m ? m.thinking : null,
    content: m ? m.content : null,
  });
})()`),
);

console.log(JSON.stringify(r, null, 2));
check("el chat antiguo se ha cargado", r.encontrado === true);
check(
  "el razonamiento se ha movido a su campo",
  r.thinking === "Razonamiento antiguo de prueba.",
  r.thinking,
);
check(
  "el contenido ya NO lleva el HTML",
  r.content === "La respuesta antigua.",
  r.content,
);

// Y el bloque plegable debe seguir viendose en la interfaz.
const bloque = JSON.parse(
  await cdp.evaluate(`(() => {
  const a = window.msnai;
  a.selectChat('legacy-1');
  return new Promise(res => setTimeout(() => {
    const b = document.querySelector('details.thinking-block');
    res(JSON.stringify({
      hay_bloque: !!b,
      tiene_open: b ? b.hasAttribute('open') : null,
      display_cuerpo: b ? getComputedStyle(b.querySelector('.thinking-body')).display : null,
      texto: b ? b.querySelector('.thinking-body').textContent.trim() : null,
    }));
  }, 1200));
})()`),
);
console.log("\n--- Bloque en la interfaz ---");
console.log(JSON.stringify(bloque, null, 2));
check("el bloque plegable se sigue mostrando", bloque.hay_bloque === true);
check("y nace plegado", bloque.tiene_open === false);
check("con el cuerpo oculto", bloque.display_cuerpo === "none");
check(
  "con el razonamiento dentro",
  bloque.texto === "Razonamiento antiguo de prueba.",
);

console.log(
  "\n=== " + (fallos === 0 ? "TODO EN VERDE" : fallos + " FALLOS") + " ===\n",
);
cdp.close();
chrome.kill("SIGKILL");
process.exit(fallos === 0 ? 0 : 1);

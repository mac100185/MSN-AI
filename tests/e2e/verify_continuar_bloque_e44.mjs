/**
 * E44: al continuar una respuesta cortada POR DENTRO de un bloque de codigo,
 * el modelo tiene que enterarse de que el bloque sigue abierto.
 *
 * Por que: QA (28/11/2026) reporto que al continuar una respuesta en la sala
 * de expertos "la presentacion de la informacion aparecia mal formateada en
 * el markdown". La causa real NO era el render: era que la app nunca le
 * decia al modelo que el bloque de codigo seguia abierto (asi que el modelo
 * no lo cerraba) y todo lo que venia despues se quedaba dentro del bloque.
 *
 * El bug era de DOS partes:
 *  1. `buildContinuationPrefill` solo calculaba el estado de las vallas en el
 *     camino de la COLA (respuestas largas). Con una respuesta CORTA (la de
 *     QA: 7.156 caracteres) salia SIEMPRE `openFence: null`.
 *  2. El conteo de vallas era ingenuo (`/```/g`): una valla de CUATRO
 *     backticks (un documento de markdown) se contaba como una sola.
 *
 * Este test comprueba, en un navegador real, que:
 *  - la instruccion "el bloque sigue abierto" llega al prompt del modelo;
 *  - no se manda cuando el bloque estaba cerrado;
 *  - una valla de 4 backticks se detecta bien.
 *
 * Ejecutar con: node tests/e2e/verify_continuar_bloque_e44.mjs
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

console.log("=== E44: al continuar, el modelo sabe que el bloque sigue abierto ===\n");

await cdp.send("Page.enable");
await cdp.send("Runtime.enable");
await cdp.send("Page.navigate", { url: APP_URL });
await waitFor(
  cdp,
  `!!(window.msnai && window.msnai.availableModels && window.msnai.availableModels.length > 0)`,
  40000,
  "carga",
);
await waitForAppReady(cdp);

// --- 1. El servidor simulado captura el prompt ------------------------------
await cdp.evaluate(`(() => {
  window.__peticiones = [];
  const original = window.fetch;
  window.fetch = async function (input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    if (url.includes('/api/generate')) {
      let body = {};
      try { body = init && init.body ? JSON.parse(init.body) : {}; } catch (e) {}
      window.__peticiones.push(body);
      const ndjson =
        JSON.stringify({ response: '  border-radius: 4px;\\n}\\n\`\`\`\\n\\n## 8. Siguiente\\n', thinking: '', done: false }) + '\\n' +
        JSON.stringify({
          response: '', thinking: '', done: true, done_reason: 'stop',
          eval_count: 20, eval_duration: 1000000000,
          prompt_eval_count: 30, total_duration: 2000000000,
        }) + '\\n';
      const stream = new ReadableStream({
        start(c) { c.enqueue(new TextEncoder().encode(ndjson)); c.close(); },
      });
      return new Response(stream, {
        status: 200, headers: { 'Content-Type': 'application/x-ndjson' },
      });
    }
    if (url.includes('/api/show')) {
      return new Response(JSON.stringify({ thinking: null }), {
        status: 200, headers: { 'Content-Type': 'application/json' },
      });
    }
    return original.apply(this, arguments);
  };
  return true;
})()`);

// --- 2. El estado de las vallas, con el codigo real de la app ---------------
const estado = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const casos = {
    cortoDentro: '## 7\\n\\n\`\`\`css\\n.badge {\\n  color: #335;',
    cortoCerrado: '## 7\\n\\n\`\`\`css\\n.badge{}\\n\`\`\`\\n\\nTexto.',
    cuatroAbierta: '\`\`\`\`markdown\\n# Manual\\n\\n\`\`\`text\\nx\\n\`\`\`\\n',
    cuatroCerrada: '\`\`\`\`markdown\\n# Manual\\n\`\`\`\`\\n\\nTexto.',
  };
  const salida = {};
  for (const [k, v] of Object.entries(casos)) {
    const p = app.buildContinuationPrefill(v, 14000);
    salida[k] = { openFence: p.openFence, fenceLength: p.fenceLength };
  }
  return salida;
})()`);

check(
  "una respuesta CORTA cortada dentro de un bloque avisa del bloque abierto",
  estado.cortoDentro.openFence === "css",
  `openFence=${JSON.stringify(estado.cortoDentro.openFence)}`,
);
check(
  "una respuesta con el bloque cerrado no avisa",
  estado.cortoCerrado.openFence === null,
  `openFence=${JSON.stringify(estado.cortoCerrado.openFence)}`,
);
check(
  "una valla de 4 backticks abierta se detecta",
  estado.cuatroAbierta.openFence === "markdown" &&
    estado.cuatroAbierta.fenceLength === 4,
  JSON.stringify(estado.cuatroAbierta),
);
check(
  "una valla de 4 backticks cerrada NO esta abierta",
  estado.cuatroCerrada.openFence === null,
  `openFence=${JSON.stringify(estado.cuatroCerrada.openFence)}`,
);

// --- 3. La instruccion llega al prompt del modelo ---------------------------
// Se crea un chat con una respuesta cortada por dentro de un bloque y se
// pulsa "Continuar".
await cdp.evaluate(`(() => {
  const app = window.msnai;
  const modelo = app.availableModels[0].name;
  const id = 'e44-cont-' + Date.now();
  app.chats.unshift({
    id, type: 'chat', isExpertRoom: false, title: 'E44 continuacion',
    titleManuallySet: true, date: new Date().toISOString(),
    model: modelo, messages: [], attachments: [],
  });
  app.selectChat(id);
  app.chats.find(c => c.id === id).messages.push(
    { type: 'user', content: 'CAMBIA EL COLOR', timestamp: new Date().toISOString() },
    {
      type: 'ai', model: modelo, timestamp: new Date().toISOString(),
      content: '## 7\\n\\n\`\`\`css\\n.badge {\\n  color: #335;',
      truncated: true, truncatedReason: 'length',
    },
  );
  app.renderMessages(app.chats.find(c => c.id === id));
  return true;
})()`);

await sleep(400);
const pulso = await cdp.evaluate(`(() => {
  const btn = document.querySelector('#messages-area .message-truncated-btn');
  if (!btn) return { error: 'no hay boton Continuar' };
  btn.click();
  return { ok: true };
})()`);
check("se encuentra el boton de Continuar", !!pulso.ok, pulso.error || "");

await sleep(2500);

const prompt = await cdp.evaluate(`(() => {
  const p = window.__peticiones || [];
  if (!p.length) return { error: 'no se capturo ninguna peticion' };
  const ultimo = p[p.length - 1];
  const texto = JSON.stringify(ultimo);
  return {
    llamadas: p.length,
    tieneInstruccion: /sigue abierto|follows|still open/i.test(texto),
    mencionaBloque: /bloque de c[oó]digo|code block/i.test(texto),
    muestra: texto.slice(0, 1200),
  };
})()`);

check(
  "la peticion de continuacion se manda al servidor",
  !prompt.error,
  prompt.error || `${prompt.llamadas} llamadas`,
);
check(
  "el prompt AVISA de que el bloque de codigo sigue abierto",
  prompt.tieneInstruccion && prompt.mencionaBloque,
  prompt.tieneInstruccion ? "la instruccion esta en el prompt" : prompt.muestra?.slice(0, 300),
);

console.log(
  fallos === 0
    ? "\n=== TODO EN VERDE ===\n"
    : `\n=== ${fallos} COMPROBACIONES FALLIDAS ===\n`,
);
process.exit(fallos === 0 ? 0 : 1);

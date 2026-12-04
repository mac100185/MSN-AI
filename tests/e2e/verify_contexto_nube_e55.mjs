/**
 * E55: el CONTEXTO que se ENVIA, segun donde corran los modelos.
 *
 * Lo que se acordo: la restriccion de contexto existe en funcion de los
 * modelos LOCALES.
 *
 *   - chat individual con llm LOCAL  -> num_ctx restringido (la manda la RAM)
 *   - chat individual con llm CLOUD  -> num_ctx del PROVEEDOR
 *   - sala SOLO cloud                -> num_ctx del PROVEEDOR
 *   - sala MIXTA o solo local        -> num_ctx restringido
 *
 * Y lo que la QA reporto el 02/12/2026: en el chat individual con un modelo
 * cloud, el techo de generacion se calculaba contra 32 768 tokens de
 * contexto, asi que en un chat largo la respuesta salia cortada y el
 * usuario tenia que pulsar "Continuar" varias veces seguidas.
 *
 * Aqui se comprueba contra la app real (con el fetch interceptado) el
 * `num_ctx` y el `num_predict` que salen en cada escenario.
 *
 * Ejecutar con: node tests/e2e/verify_contexto_nube_e55.mjs
 */
import {
  APP_URL,
  connect,
  findTarget,
  launchChrome,
  sleep,
  waitFor,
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

console.log("=== El contexto se pide segun donde corran los modelos (E55) ===\n");

await cdp.send("Page.navigate", { url: APP_URL });
await waitFor(
  cdp,
  `!!(window.msnai && window.msnai.availableModels && window.msnai.availableModels.length > 0)`,
  40000,
  "carga",
);

// Se eligen un modelo cloud y uno local.
const modelos = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const nombres = (app.availableModels || []).map(m => m.name);
  return {
    cloud: nombres.find(n => !app.isLocalModel(n)) || null,
    local: nombres.find(n => app.isLocalModel(n)) || null,
  };
})()`);

if (!modelos.cloud || !modelos.local) {
  console.log(
    "⚠️  Se necesitan un modelo cloud y uno local: prueba E2E omitida.",
  );
  process.exit(0);
}
console.log(`  cloud: ${modelos.cloud}   local: ${modelos.local}\n`);

await cdp.evaluate(
  `window.__mCloud = ${JSON.stringify(modelos.cloud)}; ` +
    `window.__mLocal = ${JSON.stringify(modelos.local)}; true;`,
);

// --- El interceptor: guarda el cuerpo de cada peticion ------------------
await cdp.evaluate(`(() => {
  const original = window.fetch;
  window.__peticiones = [];
  window.fetch = async function (input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    if (url.includes('/api/generate') || url.includes('/api/chat')) {
      let body = {};
      try { body = init && init.body ? JSON.parse(init.body) : {}; } catch (e) {}
      window.__peticiones.push({
        num_ctx: (body.options && body.options.num_ctx) || null,
        num_predict: (body.options && body.options.num_predict) || null,
        think: body.think === undefined ? null : body.think,
      });
      // Se responde una linea vacia para no gastar nada.
      const ndjson =
        JSON.stringify({ response: 'ok', thinking: '', done: false }) + '\\n' +
        JSON.stringify({ response: '', thinking: '', done: true, done_reason: 'stop', eval_count: 1, eval_duration: 1e6, prompt_eval_count: 1, total_duration: 1e6 }) + '\\n';
      const stream = new ReadableStream({
        start(c) { c.enqueue(new TextEncoder().encode(ndjson)); c.close(); },
      });
      return new Response(stream, {
        status: 200, headers: { 'Content-Type': 'application/x-ndjson' },
      });
    }
    return original.apply(this, arguments);
  };
  return true;
})()`);

// --- CASO 1: chat individual con un modelo CLOUD -------------------------
{
  const r = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    window.__peticiones = [];
    // La conexion con Ollama no es lo que se mide aqui: se fuerza para que
    // el turno llegue a construirse la peticion.
    app.isConnected = true;
    const id = 'ctx-cloud-' + Date.now();
    const ahora = new Date().toISOString();
    const chat = {
      id, type: 'chat', isExpertRoom: false, title: 'C',
      titleManuallySet: true, date: ahora,
      model: window.__mCloud,
      messages: [
        { type: 'user', content: 'escribe', timestamp: ahora },
        { type: 'ai', content: 'respuesta', model: window.__mCloud, timestamp: ahora },
      ],
      attachments: [],
    };
    app.chats.unshift(chat);
    app.selectChat(id);
    await new Promise(r => setTimeout(r, 300));
    // OJO: sendMessage lee el texto del input (no recibe argumentos).
    const input = document.getElementById('message-input');
    input.value = 'otra pregunta mas larga para forzar un turno real';
    await app.sendMessage();
    await new Promise(r => setTimeout(r, 2500));
    const p = window.__peticiones[window.__peticiones.length - 1] || {};
    const i = app.chats.findIndex(c => c.id === id);
    if (i >= 0) app.chats.splice(i, 1);
    return { num_ctx: p.num_ctx || 0, num_predict: p.num_predict || 0, total: window.__peticiones.length };
  })()`);

  check(
    "el chat individual con un modelo cloud pide el contexto del PROVEEDOR",
    r.num_ctx >= 131072,
    `num_ctx=${r.num_ctx} (el tope de RAM serian 32768)`,
  );
  check(
    "y no se queda en el tope de RAM",
    r.num_ctx > 32768,
    `num_ctx=${r.num_ctx}`,
  );
  check(
    "el presupuesto de generacion NO esta recortado (se OMITE)",
    // E66: en la nube el `num_predict` no se manda: lo pone el API de Ollama
    // (`DefaultOptions` lo deja en -1) y es el PROVEEDOR el que impone su
    // limite real, que es POR MODELO (no un numero unico). La app no puede
    // inventarlo, asi que lo omite.
    r.num_predict === 0,
    `num_predict=${r.num_predict} (0 = omitido: lo decide el proveedor)`,
  );
}

// --- CASO 2: chat individual con un modelo LOCAL -------------------------
{
  const r = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    window.__peticiones = [];
    app.isConnected = true;
    const id = 'ctx-local-' + Date.now();
    const ahora = new Date().toISOString();
    const chat = {
      id, type: 'chat', isExpertRoom: false, title: 'L',
      titleManuallySet: true, date: ahora,
      model: window.__mLocal,
      messages: [
        { type: 'user', content: 'escribe', timestamp: ahora },
        { type: 'ai', content: 'respuesta', model: window.__mLocal, timestamp: ahora },
      ],
      attachments: [],
    };
    app.chats.unshift(chat);
    app.selectChat(id);
    await new Promise(r => setTimeout(r, 300));
    const input = document.getElementById('message-input');
    input.value = 'otra pregunta';
    await app.sendMessage();
    await new Promise(r => setTimeout(r, 2500));
    const p = window.__peticiones[window.__peticiones.length - 1] || {};
    const i = app.chats.findIndex(c => c.id === id);
    if (i >= 0) app.chats.splice(i, 1);
    return { num_ctx: p.num_ctx || 0, num_predict: p.num_predict || 0 };
  })()`);

  check(
    "el chat individual con un modelo local SI respeta el tope",
    r.num_ctx > 0 && r.num_ctx <= 32768,
    `num_ctx=${r.num_ctx}`,
  );
  check(
    "y el local SI manda su presupuesto de generacion (el limite es la CPU)",
    // En el local el recorte es real (la CPU es el cuello de botella), asi
    // que la opcion se manda. En la nube se omite (la decide el proveedor).
    r.num_predict > 0,
    `num_predict=${r.num_predict}`,
  );
}

// --- CASO 3: el calculo del techo con un historial largo -----------------
{
  // El caso de la QA: con 30 000 tokens de historial, el techo con el tope
  // de RAM se hundia a ~2 700 tokens (la respuesta salia cortada).
  const r = await cdp.evaluate(`(() => {
    const app = window.msnai;
    const modelo = window.__mCloud;
    const largo = 30000;
    const ctxNube = app.getEffectiveContextSize(modelo, null);
    const techoNube = app.getBudgetCeiling(modelo, largo, null, ctxNube);
    const techoRam = app.getBudgetCeiling(modelo, largo, null, app.settings.maxContextSize);
    return { ctxNube, techoNube, techoRam, maxContextSize: app.settings.maxContextSize };
  })()`);

  check(
    "el chat individual con cloud usa el contexto del proveedor",
    r.ctxNube >= 131072,
    `${r.ctxNube} tokens`,
  );
  check(
    "con 30 000 tokens de historial el techo NO se hunde",
    r.techoNube > r.techoRam,
    `nube=${r.techoNube} vs ram=${r.techoRam} (el de RAM se hunde)`,
  );
  check(
    "y el techo con el tope de RAM se hunde de verdad (el bug de la QA)",
    r.techoRam < 4000,
    `techo con RAM=${r.techoRam} tokens`,
  );
}

// --- CASO 4: sala SOLO cloud --------------------------------------------
{
  const r = await cdp.evaluate(`(() => {
    const app = window.msnai;
    const nube = { models: [window.__mCloud], isExpertRoom: true };
    const mixta = { models: [window.__mCloud, window.__mLocal], isExpertRoom: true };
    return {
      ctxNube: app.getRoomDebateContextSize(nube, window.__mCloud),
      ctxMixta: app.getRoomDebateContextSize(mixta, window.__mCloud),
      ctxLocal: app.getRoomDebateContextSize(mixta, window.__mLocal),
      maxContextSize: app.settings.maxContextSize,
    };
  })()`);

  check(
    "la sala SOLO cloud usa el contexto del proveedor",
    r.ctxNube >= 131072,
    `${r.ctxNube} tokens`,
  );
  check(
    "la sala MIXTA mantiene la restriccion (tambien para el cloud)",
    r.ctxMixta <= r.maxContextSize,
    `${r.ctxMixta} tokens (tope: ${r.maxContextSize})`,
  );
  check(
    "y el local de la sala mixta tambien",
    r.ctxLocal <= r.maxContextSize,
    `${r.ctxLocal} tokens`,
  );
}

console.log(
  `\n${fallos === 0 ? "✅" : "❌"} Contexto: ${fallos === 0 ? "todo en verde" : `${fallos} fallos`}\n`,
);
process.exit(fallos === 0 ? 0 : 1);

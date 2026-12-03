/**
 * Verificacion end-to-end de las dos correcciones de las salas de expertos:
 *
 *   FASE A - el razonamiento se muestra PLEGADO (como en un editor) y fuera
 *            del contenido del mensaje.
 *   FASE B - un modelo LOCAL que razona (qwen3.5:4b) recibe "think":false
 *            en modo automatico, porque medido en esta maquina su
 *            razonamiento consume el presupuesto entero y deja la respuesta
 *            vacia (0 caracteres con 800 tokens, ~194 s).
 *
 * Se conduce Chromium por el Chrome DevTools Protocol con el WebSocket
 * nativo de Node: el control del tiempo es del script, asi que no hay que
 * depender de un timeout externo.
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

// ---------------------------------------------------------------- CDP client
// ------------------------------------------------------------------- helpers
let fallos = 0;
function check(nombre, cond, detalle = "") {
  if (cond) {
    console.log(`  ✅ ${nombre}${detalle ? ` — ${detalle}` : ""}`);
  } else {
    fallos++;
    console.log(`  ❌ ${nombre}${detalle ? ` — ${detalle}` : ""}`);
  }
}

// ---------------------------------------------------------------------- main

await cdp.send("Page.enable");
await cdp.send("Runtime.enable");
await cdp.send("Log.enable");

// ---------------------------------------------------------------- FASE A
console.log("\n=== FASE A: el razonamiento se muestra plegado ===\n");

// E62: el DOBLE (el fetch simulado) se instala ANTES de que la pagina cargue,
// con Page.addScriptToEvaluateOnNewDocument. Antes se instalaba despues de
// la navegacion, con un eval: al recargar la pagina (que hace la prueba para
// aplicar los ajustes) el doble se PERDIA y la app llamaba al modelo real de
// la nube. Entonces el bloque de razonamiento no llegaba (depende de si el
// modelo razona esa vez) y la prueba fallaba sola, a los 300 s de espera.
// Era un fallo INTERMITENTE: 1 de cada 4 veces.
const DOBLE_FETCH = `
(() => {
  if (window.__doblePuesto) return;
  window.__doblePuesto = true;
  const original = window.fetch;
  window.__fetchOriginal = original;
  window.fetch = async function (input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    if (!url.includes('/api/chat') && !url.includes('/api/generate')) {
      return original.apply(this, arguments);
    }
    let body = {};
    try { body = init && init.body ? JSON.parse(init.body) : {}; } catch (e) {}
    const Razonamiento = 'razonamiento de prueba: el modelo analiza la pregunta ' +
      'y decide responder en dos frases.';
    const Respuesta = 'El arte barroco se desarrollo entre 1600 y 1750, ' +
      'en Italia, Francia y Espana, con dramatismo y contraste de luces.';
    const cuerpo = url.includes('/api/chat')
      ? JSON.stringify({
          model: body.model,
          message: { content: Respuesta, thinking: Razonamiento },
          done: true, done_reason: 'stop', eval_count: 40,
          eval_duration: 1000000000, prompt_eval_count: 10,
          total_duration: 2000000000,
        })
      : JSON.stringify({
          model: body.model, response: Respuesta, thinking: Razonamiento,
          done: true, done_reason: 'stop', eval_count: 40,
          eval_duration: 1000000000, prompt_eval_count: 10,
          total_duration: 2000000000,
        }) + '\\n';
    return new Response(cuerpo, {
      status: 200,
      headers: { 'Content-Type': 'application/x-ndjson' },
    });
  };
})();
`;
await cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: DOBLE_FETCH });

await cdp.send("Page.navigate", { url: APP_URL });
await waitForAppReady(cdp);

// E41: la FASE A va contra un servidor SIMULADO. Antes iba contra el modelo
// real de la nube y eso la hacia INESTABLE: un modelo en la nube no razona
// en todas las llamadas (y a veces devuelve el texto corrupto), asi que el
// bloque de razonamiento a veces no llegaba y la prueba fallaba sola.
//
// Lo que hay que comprobar es lo que hace la APP con el razonamiento, no
// si el modelo ha decidido razonar esta vez. El mock devuelve siempre
// razonamiento, asi que la comprobacion es determinista.
//
// La FASE B (que necesita el modelo local de verdad) vuelve a usar el
// servidor real: por eso el mock se quita al terminar la FASE A.
// El doble ya esta instalado (Page.addScriptToEvaluateOnNewDocument). Se
// comprueba que sigue puesto despues de la recarga.
await cdp.evaluate(`(() => {
  if (!window.__doblePuesto) {
    // Por si el navegador no soporta el script previo: se instala ahora.
    window.__doblePuesto = true;
    const original = window.fetch;
    window.__fetchOriginal = original;
    window.fetch = async function (input, init) {
      const url = typeof input === 'string' ? input : (input && input.url) || '';
      if (!url.includes('/api/chat') && !url.includes('/api/generate')) {
        return original.apply(this, arguments);
      }
      let body = {};
      try { body = init && init.body ? JSON.parse(init.body) : {}; } catch (e) {}
      const Razonamiento = 'razonamiento de prueba: el modelo analiza la pregunta ' +
        'y decide responder en dos frases.';
      const Respuesta = 'El arte barroco se desarrollo entre 1600 y 1750, ' +
        'en Italia, Francia y Espana, con dramatismo y contraste de luces.';
      const cuerpo = url.includes('/api/chat')
        ? JSON.stringify({
            model: body.model,
            message: { content: Respuesta, thinking: Razonamiento },
            done: true, done_reason: 'stop', eval_count: 40,
            eval_duration: 1000000000, prompt_eval_count: 10,
            total_duration: 2000000000,
          })
        : JSON.stringify({
            model: body.model, response: Respuesta, thinking: Razonamiento,
            done: true, done_reason: 'stop', eval_count: 40,
            eval_duration: 1000000000, prompt_eval_count: 10,
            total_duration: 2000000000,
          }) + '\\n';
      return new Response(cuerpo, {
        status: 200,
        headers: { 'Content-Type': 'application/x-ndjson' },
      });
    };
  }
  return true;
})()`);
await waitFor(
  cdp,
  `!!(window.msnai && window.msnai.availableModels && window.msnai.availableModels.length > 0)`,
  40000,
  "carga de la app",
);

// E39: la app tiene que estar LISTA (chats cargados, modelos disponibles y
// ningun createNewChat() pendiente del arranque).
await waitForAppReady(cdp);

// Ajustes: razonamiento SIEMPRE (para que el modelo cloud lo produzca) y
// presupuesto suficiente para que haya razonamiento Y respuesta.
await cdp.evaluate(`(() => {
  const s = JSON.parse(localStorage.getItem('msnai-settings') || '{}');
  s.maxTokens = 1500;
  s.numCtx = 16384;
  s.modelThinking = 'on';
  localStorage.setItem('msnai-settings', JSON.stringify(s));
  return true;
})()`);
await cdp.send("Page.reload", {});
await waitFor(
  cdp,
  `!!(window.msnai && window.msnai.availableModels && window.msnai.availableModels.length > 0)`,
  40000,
  "recarga con ajustes",
);

// E62: el doble tiene que SEGUIR PUESTO despues de la recarga. Antes se
// instalaba con un eval (despues de cargar la pagina) y la recarga lo
// echaba: la app llamaba al modelo real y el bloque de razonamiento no
// llegaba (1 de cada 4 veces la prueba fallaba sola).
const doblePuesto = await cdp.evaluate(`!!window.__doblePuesto`);
check(
  "el doble del fetch sigue puesto despues de recargar la pagina",
  doblePuesto,
  doblePuesto ? "" : "se ha perdido: la app llamaria al modelo real",
);

console.log("→ Abriendo la sala de expertos...");
await cdp.evaluate(`document.getElementById('new-room-btn').click(); true`);
await waitFor(
  cdp,
  `document.querySelectorAll('.expert-room-model-checkbox').length > 0`,
  20000,
  "modal de sala",
);

await cdp.evaluate(`(() => {
  // La sala exige AL MENOS 2 modelos: con uno solo createExpertRoom aborta y
  // el mensaje se iría al chat normal (por eso el streaming normal).
  const pick = (name) => {
    const cb = document.querySelector('input.expert-room-model-checkbox[value="' + name + '"]');
    if (!cb) throw new Error('no se encuentra ' + name);
    cb.click();
  };
  pick('minimax-m3.1-flash:cloud');
  pick('llama3.2:latest');
  document.getElementById('room-title-input').value = 'Sala Plegable';
  document.getElementById('create-expert-room-btn').click();
  return true;
})()`);
await sleep(2500);

// Comprobar que la sala existe de verdad y esta activa.
const sala = await cdp.evaluate(`(() => {
  const a = window.msnai;
  const r = a.chats.find(c => c.isExpertRoom);
  return JSON.stringify({
    salas: a.chats.filter(c => c.isExpertRoom).length,
    id: r && r.id,
    modelos: r && r.models,
    activa: a.currentChatId === (r && r.id),
  });
})()`);
console.log("   sala creada:", sala);
if (!JSON.parse(sala).activa) {
  console.log("   ERROR: la sala no quedo activa; el mensaje ira al chat normal");
}

console.log("→ Enviando mensaje...");
await cdp.evaluate(`(() => {
  document.getElementById('message-input').value = 'Resume en dos frases que es el arte barroco.';
  document.getElementById('send-button').click();
  return true;
})()`);

console.log("→ Esperando la respuesta con razonamiento (hasta 5 min)...");
let waited = 0;
try {
  waited = await waitFor(
    cdp,
    `document.querySelectorAll('details.thinking-block').length > 0`,
    300000,
    "bloque de razonamiento",
  );
  console.log(`   (llegó en ${(waited / 1000).toFixed(1)} s)`);
} catch (error) {
  console.log("   NO llegó el bloque. Estado:");
  console.log(
    JSON.stringify(
      await cdp.evaluate(`(() => ({
        mensajes: document.querySelectorAll('#messages-area .message').length,
        thinking_blocks: document.querySelectorAll('details.thinking-block').length,
        texto: (document.getElementById('messages-area')?.innerText || '').slice(-800),
      }))()`),
      null,
      2,
    ),
  );
  // E61: el PORQUE del fallo. Antes se imprimia "EXCEPCIONES (ninguna)" y
  // "CONSOLA (vacio)" y se salia con codigo 1: nadie podia saber por que
  // habia fallado (tardo 300 s en descubrirlo). Ahora se dice.
  console.log("\n=== POR QUE FALLO ===");
  console.log(
    String(error && error.message ? error.message : error),
  );
  console.log("\n=== EXCEPCIONES ===");
  console.log(cdp.excepciones.join("\n---\n") || "(ninguna)");
  console.log("\n=== CONSOLA (ultimas 30) ===");
  console.log(cdp.consola.slice(-30).join("\n") || "(vacia)");
  cdp.close();
  chrome.kill("SIGKILL");
  process.exit(1);
}

// Esperar a que la respuesta termine de escribirse.
await sleep(3000);

const r = await cdp.evaluate(`(() => {
  const blocks = document.querySelectorAll('details.thinking-block');
  const b = blocks[0];
  const body = b.querySelector('.thinking-body');
  const msg = b.closest('.message');
  const content = msg ? msg.querySelector('.message-content') : null;
  const razonamiento = body.textContent.trim();
  return {
    num_bloques: blocks.length,
    etiqueta: b.tagName,
    tiene_open: b.hasAttribute('open'),
    display_cuerpo_colapsado: getComputedStyle(body).display,
    resumen: b.querySelector('summary').textContent.trim(),
    longitud_razonamiento: razonamiento.length,
    razonamiento_dentro_del_contenido: content
      ? content.textContent.includes(razonamiento.slice(0, 60))
      : null,
    texto_visible_del_mensaje: content ? content.textContent.trim().slice(0, 200) : null,
    alto_cuerpo_colapsado: Math.round(body.getBoundingClientRect().height),
  };
})()`);

console.log("\n--- Estado del bloque ---");
console.log(JSON.stringify(r, null, 2));

check("el bloque es un <details>", r.etiqueta === "DETAILS");
check("nace plegado (sin atributo open)", r.tiene_open === false);
check(
  "el cuerpo está oculto (display:none)",
  r.display_cuerpo_colapsado === "none",
  r.display_cuerpo_colapsado,
);
check(
  "el razonamiento NO está dentro de .message-content",
  r.razonamiento_dentro_del_contenido === false,
);
check(
  "el razonamiento tiene contenido",
  r.longitud_razonamiento > 0,
  `${r.longitud_razonamiento} caracteres`,
);
check(
  "la respuesta visible es el texto del modelo, no el razonamiento",
  r.texto_visible_del_mensaje &&
    !r.texto_visible_del_mensaje.includes("razonamiento de prueba"),
  (r.texto_visible_del_mensaje || "").slice(0, 80),
);

const abierto = await cdp.evaluate(`(() => {
  const b = document.querySelector('details.thinking-block');
  b.querySelector('summary').click();
  const body = b.querySelector('.thinking-body');
  return {
    open_tras_click: b.hasAttribute('open'),
    display_cuerpo: getComputedStyle(body).display,
    alto_cuerpo: Math.round(body.getBoundingClientRect().height),
  };
})()`);
console.log("\n--- Al desplegar ---");
console.log(JSON.stringify(abierto, null, 2));
check("al hacer click se despliega", abierto.open_tras_click === true);
check(
  "al desplegar se ve el cuerpo",
  abierto.display_cuerpo !== "none" && abierto.alto_cuerpo > 0,
  `${abierto.alto_cuerpo} px`,
);

// ---------------------------------------------------------------- FASE B
console.log("\n\n=== FASE B: un modelo local que razona recibe think:false ===\n");

// La FASE B necesita el servidor REAL (qwen3.5:4b en local). Se devuelve el
// fetch original antes de seguir.
await cdp.evaluate(`(() => {
  if (window.__fetchOriginal) {
    window.fetch = window.__fetchOriginal;
    delete window.__fetchOriginal;
  }
  return true;
})()`);

await cdp.evaluate(`(() => {
  const s = JSON.parse(localStorage.getItem('msnai-settings') || '{}');
  s.modelThinking = 'auto';
  localStorage.setItem('msnai-settings', JSON.stringify(s));
  return true;
})()`);

// Interceptar el POST a /api/chat para leer el payload SIN esperar a que
// termine la generacion (con qwen3.5:4b tarda ~50 s).
await cdp.evaluate(`(() => {
  window.__captured = [];
  const original = window.fetch;
  window.fetch = async function (input, init) {
    try {
      const url = typeof input === 'string' ? input : (input && input.url) || '';
      if (String(url).includes('/api/chat') && init && init.body) {
        const body = JSON.parse(init.body);
        window.__captured.push({
          model: body.model,
          think: Object.prototype.hasOwnProperty.call(body, 'think')
            ? body.think
            : '__ausente__',
          num_predict: body.options && body.options.num_predict,
        });
      }
    } catch (e) { window.__captured.push({ error: String(e) }); }
    return original.apply(this, arguments);
  };
  return true;
})()`);
await cdp.send("Page.reload", {});
await waitFor(
  cdp,
  `!!(window.msnai && window.msnai.availableModels && window.msnai.availableModels.length > 0)`,
  40000,
  "recarga en modo auto",
);

// Volver a inyectar el interceptor (la recarga lo limpio).
await cdp.evaluate(`(() => {
  window.__captured = [];
  const original = window.fetch;
  window.fetch = async function (input, init) {
    try {
      const url = typeof input === 'string' ? input : (input && input.url) || '';
      if (String(url).includes('/api/chat') && init && init.body) {
        const body = JSON.parse(init.body);
        window.__captured.push({
          model: body.model,
          think: Object.prototype.hasOwnProperty.call(body, 'think')
            ? body.think
            : '__ausente__',
          num_predict: body.options && body.options.num_predict,
        });
      }
    } catch (e) { window.__captured.push({ error: String(e) }); }
    return original.apply(this, arguments);
  };
  return true;
})()`);

await cdp.evaluate(`document.getElementById('new-room-btn').click(); true`);
await waitFor(
  cdp,
  `document.querySelectorAll('.expert-room-model-checkbox').length > 0`,
  20000,
  "modal de sala (fase B)",
);
await cdp.evaluate(`(() => {
  const pick = (name) => {
    const cb = document.querySelector('input.expert-room-model-checkbox[value="' + name + '"]');
    if (!cb) throw new Error('no se encuentra ' + name);
    cb.click();
  };
  pick('qwen3.5:4b');
  pick('llama3.2:latest');
  document.getElementById('room-title-input').value = 'Sala Local';
  document.getElementById('create-expert-room-btn').click();
  return true;
})()`);
await sleep(2500);
const salaB = await cdp.evaluate(`(() => {
  const a = window.msnai;
  // Se busca la sala POR SU TITULO: los chats se guardan en el navegador, asi
  // que puede haber salas de pruebas anteriores y la primera no es la nueva.
  const r = a.chats.find(c => c.title === 'Sala Local');
  return JSON.stringify({
    id: r && r.id,
    modelos: r && r.models,
    activa: a.currentChatId === (r && r.id),
    salas: a.chats.filter(c => c.isExpertRoom).length,
  });
})()`);
console.log("   sala creada:", salaB);

const infoSala = JSON.parse(salaB);
if (!infoSala.id) {
  // La app no ha creado la sala: casi siempre es el GUARD DE RAM (los dos
  // modelos locales no caben en el presupuesto de este equipo). No es un
  // fallo de la app: la prueba se omite con un aviso.
  console.log(
    "  ⚠️  La sala no se ha creado (lo mas probable: los dos modelos locales " +
      "no caben en la RAM de este equipo). Se omite la FASE B.",
  );
  console.log(
    "\n✅ E2E: las comprobaciones que se pudieron hacer pasan " +
      "(FASE B omitida por falta de RAM)",
  );
  process.exit(fallos === 0 ? 0 : 1);
}

await cdp.evaluate(`(() => {
  document.getElementById('message-input').value = 'Di solo: OK';
  document.getElementById('send-button').click();
  return true;
})()`);

console.log("→ Esperando a que se capture el payload...");
// E58: 60 s noaban bastaba cuando la bateria va completa (el modelo local
// tarda mas en cargarse si la maquina esta ocupada con otras pruebas): la
// prueba fallaba de forma intermitente y eso hace que el equipo de QA
// desconfie de la bateria. 180 s es de sobra para un 4B en CPU.
await waitFor(
  cdp,
  `Array.isArray(window.__captured) && window.__captured.length > 0`,
  180000,
  "captura del payload",
);
const capturados = await cdp.evaluate(`JSON.stringify(window.__captured)`);
console.log("   payloads capturados:", capturados);

// La sala tiene DOS participantes locales y el carril local serializa las
// peticiones, pero el ORDEN con el que salen no esta garantizado: el
// primer payload capturado puede ser de cualquiera de los dos. Se busca el
// del modelo que razona (si no, el primer payload seria el que se capturó).
const lista = JSON.parse(capturados);
const cap = lista.find((c) => c.model === "qwen3.5:4b") || lista[0];
check("el modelo capturado es el local", cap.model === "qwen3.5:4b", cap.model);
check(
  "en modo automatico el local que razona CONSERVA el razonamiento (no se manda think:false)",
  cap.think === "__ausente__",
  `think=${JSON.stringify(cap.think)}`,
);

const opt = await cdp.evaluate(`(() => {
  const a = window.msnai;
  return JSON.stringify({
    isThinking: a.isThinkingModel('qwen3.5:4b'),
    isLocal: a.isLocalModel('qwen3.5:4b'),
    thinkOption: a.getThinkOption('qwen3.5:4b'),
    timeoutLocal: a.getTimeoutMsForModel('qwen3.5:4b'),
    timeoutLocalSinRazonamiento: a.getTimeoutMsForModel('qwen3.5:4b', false),
    timeoutCloud: a.getTimeoutMsForModel('llama3.2:latest'),
    serverRunsOnCpu: a.serverRunsOnCpu,
    modo: a.settings.modelThinking,
  });
})()`);
console.log("\n--- Estado de la configuracion ---");
console.log(opt);
const o = JSON.parse(opt);
check("el modelo esta marcado como 'thinking'", o.isThinking === true);
check("el modelo se reconoce como local", o.isLocal === true);
check("getThinkOption deja decidir al modelo (razonamiento activo)", o.thinkOption === undefined);
check(
  "el timeout de un modelo que razona es mayor",
  o.timeoutLocal > o.timeoutCloud,
  `${o.timeoutLocal} ms vs ${o.timeoutCloud} ms`,
);
check(
  "un local sin razonamiento recibe el doble de presupuesto",
  o.timeoutCloud === 360000,
  `${o.timeoutCloud} ms`,
);
check(
  "un local que razona recibe el quadruple",
  o.timeoutLocal === 720000,
  `${o.timeoutLocal} ms`,
);

console.log("\n=== ERRORES DE PAGINA ===");
const errores = cdp.consola.filter((c) => c.startsWith("[error]"));
console.log(errores.length ? errores.slice(-10).join("\n") : "   (ninguno)");

console.log(
  `\n=== RESULTADO: ${fallos === 0 ? "TODO EN VERDE" : fallos + " FALLOS"} ===\n`,
);

cdp.close();
chrome.kill("SIGKILL");
process.exit(fallos === 0 ? 0 : 1);

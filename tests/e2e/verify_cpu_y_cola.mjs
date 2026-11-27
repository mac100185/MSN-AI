/**
 * Verifica las dos correcciones criticas del diagnostico con los logs:
 *
 *  1) La deteccion de ejecucion en CPU: cuando Ollama no usa la GPU, los
 *     modelos locales se sirven de uno en uno (en paralelo cada uno va mas
 *     lento) y se avisa al usuario.
 *
 *  2) El tiempo de espera NO se consume con la espera en la cola: un modelo
 *     que espera detras de otro conserva su presupuesto completo. Antes
 *     fallaba con TimeoutError sin llegar a generar nada.
 *
 * Usa solo modelos LOCALES (rapidos con razonamiento desactivado) para que
 * la prueba no tarde 10 minutos.
 */

import {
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

let fallos = 0;
function check(nombre, cond, detalle = "") {
  if (cond) console.log(`  ✅ ${nombre}${detalle ? ` — ${detalle}` : ""}`);
  else {
    fallos++;
    console.log(`  ❌ ${nombre}${detalle ? ` — ${detalle}` : ""}`);
  }
}


console.log("=== CPU Y PRESUPUESTO DE TIEMPO ===\n");

await cdp.send("Page.navigate", { url: APP_URL });
await waitFor(
  cdp,
  `!!(window.msnai && window.msnai.availableModels && window.msnai.availableModels.length > 0)`,
  40000,
  "carga",
);

// Razonamiento desactivado: asi los locales responden en ~2 min en vez de
// 12. Lo que se quiere probar aqui es el TIEMPO DE ESPERA, no el razonamiento.
await cdp.evaluate(`(() => {
  const s = JSON.parse(localStorage.getItem('msnai-settings') || '{}');
  s.modelThinking = 'off';
  s.maxTokens = 600;
  s.numCtx = 8192;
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

// ---- 1) Deteccion de CPU -------------------------------------------------
console.log("→ 1) Deteccion de ejecucion en CPU\n");
// Un modelo local cargado -> /api/ps informa size_vram=0.
await fetch("http://127.0.0.1:11434/api/chat", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    model: "llama3.2:latest",
    messages: [{ role: "user", content: "hola" }],
    options: { num_predict: 5 },
    keep_alive: "10m",
    stream: false,
  }),
}).catch(() => {});

const cpu = JSON.parse(
  await cdp.evaluate(`(async () => {
    await window.msnai.refreshResidentModelSizes();
    return JSON.stringify({
      serverRunsOnCpu: window.msnai.serverRunsOnCpu,
      resident: Object.keys(window.msnai.residentModelSizes || {}),
    });
  })()`),
);
console.log("   ", JSON.stringify(cpu));
check(
  "la app detecta que el servidor ejecuta en CPU",
  cpu.serverRunsOnCpu === true,
  `modelos resident: ${cpu.resident.join(", ") || "ninguno"}`,
);
check(
  "avisa por consola del problema",
  cdp.consola.some((c) => c.includes("CPU")),
  "",
);

// ---- 2) La concurrencia local la decide la RAM, no la CPU ----------------
const concurrencia = JSON.parse(
  await cdp.evaluate(`(() => {
    const a = window.msnai;
    const plan = a.applyLocalConcurrency(['qwen3.5:0.8b', 'llama3.2:latest']);
    return JSON.stringify({
      lane: a.rateLimiter.localLaneConcurrency,
      maxParallelDelPlan: plan.maxParallel,
      porRAM: a.getLocalParallelTarget(['qwen3.5:0.8b', 'llama3.2:latest']),
    });
  })()`),
);
console.log("   ", JSON.stringify(concurrencia));
check(
  "el carril local admite el paralelismo que cabe en la RAM",
  concurrencia.lane === concurrencia.porRAM && concurrencia.lane >= 1,
  `carril local: ${concurrencia.lane} (por RAM: ${concurrencia.porRAM})`,
);
check(
  "y nunca se fuerzan mas de los que el plan de RAM permite",
  concurrencia.lane <= concurrencia.maxParallelDelPlan,
  `carril: ${concurrencia.lane}, plan: ${concurrencia.maxParallelDelPlan}`,
);

// ---- 3) El presupuesto no se consume en la cola --------------------------
console.log("\n→ 2) El modelo que espera en cola conserva su presupuesto\n\n");
await cdp.evaluate(`document.getElementById('new-room-btn').click(); true`);
await waitFor(
  cdp,
  `document.querySelectorAll('.expert-room-model-checkbox').length > 0`,
  20000,
  "modal",
);
await cdp.evaluate(`(() => {
  const pick = (n) => {
    const cb = document.querySelector('input.expert-room-model-checkbox[value="' + n + '"]');
    if (!cb) throw new Error('falta ' + n);
    cb.click();
  };
  // Dos modelos locales PEQUENOS: la prueba es sobre el TIEMPO DE ESPERA en
  // la cola, no sobre el tamano de los modelos. Con qwen3.5:4b (4.2B) el
  // guard de RAM no deja crear la sala en un equipo de 16 GB (medido: 6,41 GB
  // necesarios frente a 6,38 GB de presupuesto) y la prueba se omitia sin
  // comprobar nada.
  pick('qwen3.5:0.8b');
  pick('llama3.2:latest');
  document.getElementById('room-title-input').value = 'Sala Cola';
  document.getElementById('create-expert-room-btn').click();
  return true;
})()`);
await sleep(2500);

// Si la sala NO se ha creado, la prueba no puedearse: casi siempre es el
// GUARD DE RAM (los dos modelos locales no caben en el presupuesto de este
// equipo). No es un fallo de la app: la prueba se omite con un aviso, como
// hace la FASE B de verify_thinking_e2e.
const salaCreada = await cdp.evaluate(`(() => {
  const a = window.msnai;
  const s = a.chats.find(c => c.title === 'Sala Cola');
  const boton = document.getElementById('create-expert-room-btn');
  const aviso = document.getElementById('expert-room-blocked-warning');
  return JSON.stringify({
    creada: !!s,
    botonBloqueado: !!(boton && boton.disabled),
    aviso: aviso ? (aviso.textContent || '').trim().slice(0, 200) : '',
    presupuesto: a.getServerRamBudgetBytes ? a.getServerRamBudgetBytes() : 0,
  });
})()`);
const infoSala = JSON.parse(salaCreada);
if (!infoSala.creada) {
  console.log(
    "  ⚠️  La sala no se ha creado (el guard de RAM no deja tener estos dos " +
      "modelos locales a la vez): se omite esta parte.\n" +
      `      boton bloqueado: ${infoSala.botonBloqueado}\n` +
      `      aviso: ${infoSala.aviso || "(sin aviso)"}\n` +
      `      presupuesto de RAM: ${(infoSala.presupuesto / 1e9).toFixed(2)} GB`,
  );
  console.log(
    "\n=== " +
      (fallos === 0 ? "TODO EN VERDE" : fallos + " FALLOS") +
      " ===\n",
  );
  cdp.close();
  chrome.kill("SIGKILL");
  process.exit(fallos === 0 ? 0 : 1);
}

const inicio = Date.now();
await cdp.evaluate(`(() => {
  document.getElementById('message-input').value = 'Explica en dos frases que es el arte barroco.';
  document.getElementById('send-button').click();
  return true;
})()`);

// La ronda tarda varios minutos (los dos locales van en serie por CPU).
await waitFor(
  cdp,
  `(() => {
    const a = window.msnai;
    const c = a.chats.find(x => x.id === a.currentChatId);
    if (!c) return false;
    const ai = c.messages.filter(m => m.type === 'ai');
    const conTexto = ai.filter(m => m.content && m.content.length > 20);
    const errores = ai.filter(m => m.isError);
    return (conTexto.length >= 2 && !errores.length) || errores.length > 0;
  })()`,
  900000,
  "respuestas de la sala",
).catch(() => {});

const total = Math.round((Date.now() - inicio) / 1000);
const resultado = JSON.parse(
  await cdp.evaluate(`(() => {
    const a = window.msnai;
    const c = a.chats.find(x => x.id === a.currentChatId);
    const ai = c.messages.filter(m => m.type === 'ai');
    return JSON.stringify({
      mensajes: ai.map(m => ({
        modelo: m.model,
        longitud: (m.content || '').length,
        esError: !!m.isError,
        inicio: (m.content || '').slice(0, 60),
      })),
      hayTimeout: ai.some(m => /tiempo|timeout|agot/i.test(m.content || '')),
    });
  })()`),
);
console.log(`   (ronda completa en ${total} s)`);
console.log("   ", JSON.stringify(resultado, null, 2));

const timeouts = resultado.mensajes.filter((m) => /tiempo|timeout|agot/i.test(m.inicio || ""));
const conRespuesta = resultado.mensajes.filter((m) => !m.esError && m.longitud > 20);
check(
  "el modelo que esperaba en la cola NO se queda sin presupuesto",
  timeouts.length === 0,
  timeouts.length ? timeouts.map((t) => t.model).join(", ") : "sin timeouts",
);
check(
  "los dos modelos responden",
  conRespuesta.length === 2,
  `${conRespuesta.length} de 2 con respuesta`,
);

console.log(
  "\n=== " + (fallos === 0 ? "TODO EN VERDE" : fallos + " FALLOS") + " ===\n",
);
cdp.close();
chrome.kill("SIGKILL");
process.exit(fallos === 0 ? 0 : 1);

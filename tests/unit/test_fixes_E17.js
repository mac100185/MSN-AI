/**
 * Pruebas de las correcciones E17 (velocidad de generacion y presupuesto).
 *
 * E17: la app no guardaba la velocidad de generacion que ya midia y
 *       mostraba en las estadisticas. Sin ella no podia saber si el
 *       presupuesto de generacion pedido cabia en el tiempo de espera.
 *
 *       Medido en un Mac con chip Intel (Ollama en CPU):
 *         llama3.2:latest  8,5 tok/s   (641 tokens en 75,82 s)
 *         gemma4:latest    4,9-5,0 tok/s
 *         qwen3.5:4b      3,7-5,6 tok/s (2473 tokens en 670,56 s -> 693 s)
 *
 *       Con num_predict = 8000, esas velocidades piden 24-36 minutos de
 *       generacion con un tiempo de espera de 720 s: la peticion no podia
 *       completarse nunca y solo la salvaba que el modelo acabara antes.
 *
 * Ademas:
 *   - El chat individual NO registraba cuanto tardaba el razonamiento (solo
 *     las salas de expertos), asi que la app nunca aprendia que un modelo
 *     era lento y lo repetia en cada turno.
 *   - Un modelo que tardaba 693 s de 720 s (el 96 %) no se marcaba nunca
 *     como lento, porque solo se marcaba al SUPERAR el presupuesto.
 *   - El contexto (num_ctx) se pedia siempre a 32768, sin mirar la RAM.
 *
 * Ejecutar con: node tests/unit/test_fixes_E17.js
 */
const fs = require("fs");
const path = require("path");

const REPO = path.join(__dirname, "..", "..");
const SRC = path.join(REPO, "msn-ai.js");
const src = fs.readFileSync(SRC, "utf8");

let passed = 0,
  failed = 0;
function check(name, cond, detail = "") {
  if (cond) {
    passed++;
    console.log(`  ✅ ${name}${detail ? ` — ${detail}` : ""}`);
  } else {
    failed++;
    console.log(`  ❌ ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

// --- Extraccion de codigo real del fichero --------------------------------
function matchBrace(openIdx) {
  let depth = 0;
  let k = openIdx;
  let quote = null;
  while (k < src.length) {
    const ch = src[k];
    if (quote) {
      if (ch === "\\") {
        k += 2;
        continue;
      }
      if (ch === quote) quote = null;
      k++;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch;
      k++;
      continue;
    }
    if (ch === "/" && src[k + 1] === "/") {
      while (k < src.length && src[k] !== "\n") k++;
      continue;
    }
    if (ch === "/" && src[k + 1] === "*") {
      k = src.indexOf("*/", k) + 2;
      continue;
    }
    if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) return k;
    }
    k++;
  }
  return -1;
}

function extractMethod(name) {
  const re = new RegExp(
    `MSNAI\\.prototype\\.${name} = (?:async )?function \\(`,
  );
  const m = src.match(re);
  if (!m) throw new Error(`No se encontro ${name}`);
  const i = m.index;
  const j = src.indexOf("{", i);
  const k = matchBrace(j);
  return src.slice(i, k + 1);
}

const METODOS = [
  "noteModelSpeed",
  "getEstimatedTokensPerSecond",
  // E22: la deteccion de CPU no se borra sola (tres estados: true, false y
  // null = "no se sabe"), asi que hace falta su metodo auxiliar.
  "serverIsKnownToRunOnCpu",
  "canReasoningFit",
  "getLocalContextCap",
  "getServerRamBudgetBytes",
  "getEffectiveContextSize",
  "getSafeNumPredict",
  "getTimeoutMsForModel",
  "noteReasoningDuration",
  "isReasoningTooSlow",
];

function MSNAI() {}
// eslint-disable-next-line no-new-func
new Function("MSNAI", METODOS.map(extractMethod).join("\n\n"))(MSNAI);
// Constante de prototipo (no es un metodo): la usan los calculos de RAM.
MSNAI.prototype.LOCAL_RAM_BUDGET_RATIO = 0.75;

// --- Aplicacion de prueba -------------------------------------------------
function makeApp(over = {}) {
  const app = new MSNAI();
  app.settings = {
    numCtx: 0,
    minContextSize: 8192,
    maxContextSize: 32768,
    maxTokens: 4000,
    apiTimeout: 180000,
    ...(over.settings || {}),
  };
  app.availableModels = over.availableModels || [];
  app.modelTokensPerSecond = {};
  app.modelReasoningMs = {};
  app.modelReasoningTooSlow = {};
  app.serverRunsOnCpu = !!over.serverRunsOnCpu;
  app.hostInfoLevel = over.hostInfoLevel || "unknown";
  app.hostInfo = over.hostInfo || null;
  app.residentModelSizes = {};
  app.isThinkingModel = over.isThinkingModel || (() => true);
  app.isLocalModel = over.isLocalModel || (() => true);
  app.getModelMemoryBytes = over.getModelMemoryBytes || (() => 4e9);
  app.getLocalRamBudgetBytes =
    over.getLocalRamBudgetBytes || (() => Math.floor(16 * 1e9 * 0.75));
  return app;
}

// Los datos reales medidos en la maquina del usuario.
const QWEN = {
  name: "qwen3.5:4b",
  details: { parameter_size: "4.2B", context_length: 262144 },
};
const GEMMA = {
  name: "gemma4:latest",
  details: { parameter_size: "7.5B", context_length: 131072 },
};

console.log("\n=== E17: se guarda la velocidad medida ===\n");
{
  const app = makeApp();
  app.noteModelSpeed("qwen3.5:4b", 2473, 670.56);
  const v = app.getEstimatedTokensPerSecond("qwen3.5:4b");
  check(
    "la velocidad medida se guarda y se usa",
    Math.abs(v - 2473 / 670.56) < 0.01,
    `${v.toFixed(2)} tok/s`,
  );

  // Medido real del log: 3,7 tok/s.
  check(
    "coincide con la velocidad del log (3,7 tok/s)",
    Math.abs(v - 3.7) < 0.1,
    `${v.toFixed(1)} tok/s`,
  );

  const app2 = makeApp();
  app2.noteModelSpeed("m", 0, 10);
  app2.noteModelSpeed("m", 100, 0);
  app2.noteModelSpeed("", 100, 10);
  check(
    "las mediciones invalidas se ignoran",
    app2.getEstimatedTokensPerSecond("m") === 0,
  );

  const app3 = makeApp({ serverRunsOnCpu: true });
  check(
    "sin medicion, en CPU se estima 4 tok/s (medido: 3,7-8,5)",
    app3.getEstimatedTokensPerSecond("qwen3.5:4b") === 4,
  );

  const app4 = makeApp({ serverRunsOnCpu: false });
  check(
    "sin medicion y sin CPU NO se estima (no se recorta nada a ciegas)",
    app4.getEstimatedTokensPerSecond("qwen3.5:4b") === 0,
  );
}

console.log("\n=== E17: se predice si el razonamiento cabe ===\n");
{
  // Caso real del log: 8000 tokens a 3,7 tok/s = 2162 s, con 720 s.
  //
  // E22: el tiempo de espera ya no es fijo, sino que se ajusta al trabajo que
  // se le pide al modelo. Con el limite fijo de 720 s, la peticion NUNCA
  // podia completarse (2162 s de trabajo en 720 s de espera) y TODOS los
  // turnos locales terminaban en timeout. Medido: gemma4:latest y qwen3.5:4b
  // agotaron exactamente los 720 s, y llama3.2 los 360 s.
  const app = makeApp({ availableModels: [QWEN] });
  app.noteModelSpeed("qwen3.5:4b", 2473, 670.56);

  // Sin saber cuanto se va a pedir, se mantiene el minimo de siempre.
  const timeout = app.getTimeoutMsForModel("qwen3.5:4b", true);
  check(
    "el tiempo de espera minimo de un modelo local que razona es de 720 s",
    timeout === 720000,
    `${timeout / 1000} s`,
  );

  // Con el presupuesto real, el tiempo de espera se amplia para que la
  // peticion QUEPA: si no, el timeout esta condemningo a fallar.
  const timeoutReal = app.getTimeoutMsForModel("qwen3.5:4b", true, 8000);
  check(
    "con 8000 tokens a 3,7 tok/s el tiempo de espera se amplia",
    timeoutReal > 720000,
    `${Math.round(timeoutReal / 1000)} s`,
  );
  check(
    "y da tiempo suficiente para terminar la peticion",
    timeoutReal >= (8000 / 3.7) * 1000,
    `${Math.round(timeoutReal / 1000)} s para 2162 s de trabajo`,
  );
  check(
    "con el presupuesto real el razonamiento SI cabe (ya no se condemna)",
    app.canReasoningFit("qwen3.5:4b", true, 8000) === true,
  );
  check(
    "pero si no se pide razonamiento, siempre cabe",
    app.canReasoningFit("qwen3.5:4b", false) === true,
  );

  // Sin medicion no se decide nada (no se recorta a ciegas).
  const app2 = makeApp({ availableModels: [QWEN] });
  check(
    "sin medicion no se desactiva el razonamiento (no se decide a ciegas)",
    app2.canReasoningFit("qwen3.5:4b", true) === true,
  );

  // En un equipo con GPU (modelo rapido) el razonamiento si cabe.
  const app3 = makeApp({ availableModels: [QWEN] });
  app3.noteModelSpeed("qwen3.5:4b", 20000, 200); // 100 tok/s
  check(
    "con un modelo rapido (100 tok/s) el razonamiento si cabe",
    app3.canReasoningFit("qwen3.5:4b", true) === true,
  );
}

console.log("\n=== E17: el razonamiento lento se marca aunque no se supere ===\n");
{
  const app = makeApp({ availableModels: [QWEN] });
  const budget = app.getTimeoutMsForModel("qwen3.5:4b", true);

  // Caso real del log: 693,66 s de 720 s (el 96 %).
  app.noteReasoningDuration("qwen3.5:4b", 693660, false);
  check(
    "un razonamiento que se come el 96 % del presupuesto se marca como lento",
    app.isReasoningTooSlow("qwen3.5:4b") === true,
  );

  const app2 = makeApp({ availableModels: [QWEN] });
  app2.noteReasoningDuration("qwen3.5:4b", budget * 0.3, false);
  check(
    "uno que solo usa el 30 % NO se marca",
    app2.isReasoningTooSlow("qwen3.5:4b") === false,
  );

  const app3 = makeApp({ availableModels: [QWEN] });
  app3.noteReasoningDuration("qwen3.5:4b", budget * 1.2, true);
  check(
    "uno que agota el tiempo de espera se marca",
    app3.isReasoningTooSlow("qwen3.5:4b") === true,
  );

  const app4 = makeApp({ availableModels: [QWEN] });
  app4.noteReasoningDuration("qwen3.5:4b", budget * 0.9, false);
  app4.noteReasoningDuration("qwen3.5:4b", budget * 0.2, false);
  check(
    "si vuelve a caber, se vuelve a pedir razonamiento",
    app4.isReasoningTooSlow("qwen3.5:4b") === false,
  );
}

console.log("\n=== E17: el chat individual registra el razonamiento ===\n");
{
  check(
    "el streaming del chat individual llama a noteReasoningDuration",
    /accumulatedThinking\.trim\(\)\) \{\s*this\.noteReasoningDuration\(/.test(src),
  );
  check(
    "y mide desde el inicio del turno (reloj de pared)",
    src.includes("const streamStartWall = Date.now();"),
  );
  check(
    "la velocidad se guarda aunque las estadisticas no se muestren",
    /if \(json\.eval_count > 0 && json\.eval_duration > 0\) \{\s*this\.noteModelSpeed\(/.test(
      src,
    ),
  );
  check(
    "getThinkOption consulta la prediccion",
    /if \(!this\.canReasoningFit\(model, true(, numPredict)?\)\) \{/.test(src),
  );
}

console.log("\n=== E17: el contexto se limita por la RAM ===\n");
{
  const app = makeApp({ availableModels: [QWEN, GEMMA] });
  const ctx = app.getEffectiveContextSize("qwen3.5:4b");
  check(
    "el contexto local no supera el tope de RAM",
    ctx <= 32768 && ctx > 0,
    `${ctx} tokens`,
  );

  // Con mucha RAM no se recorta.
  const app2 = makeApp({
    availableModels: [QWEN],
    getLocalRamBudgetBytes: () => 64 * 1e9,
  });
  check(
    "con RAM de sobra se mantiene el contexto del modelo",
    app2.getEffectiveContextSize("qwen3.5:4b") === 32768,
    `${app2.getEffectiveContextSize("qwen3.5:4b")} tokens`,
  );

  // El ajuste manual del usuario tiene prioridad.
  const app3 = makeApp({
    availableModels: [QWEN],
    settings: { numCtx: 16384 },
  });
  check(
    "el ajuste manual del usuario manda sobre todo lo demas",
    app3.getEffectiveContextSize("qwen3.5:4b") === 16384,
  );

  // Un modelo cloud (no local) no se toca.
  const app4 = makeApp({ availableModels: [QWEN], isLocalModel: () => false });
  check(
    "los modelos cloud no se recortan por la RAM local",
    app4.getEffectiveContextSize("qwen3.5:4b") === 32768,
  );

  // Sin datos de RAM no se toca nada.
  const app5 = makeApp({
    availableModels: [QWEN],
    getLocalRamBudgetBytes: () => 0,
  });
  check(
    "sin datos de RAM el contexto no se toca",
    app5.getEffectiveContextSize("qwen3.5:4b") === 32768,
  );

  // Nunca por debajo del minimo configurado.
  const app6 = makeApp({
    availableModels: [QWEN],
    getLocalRamBudgetBytes: () => 1e9,
    getModelMemoryBytes: () => 5e9,
  });
  check(
    "el contexto nunca baja del minimo configurado",
    app6.getEffectiveContextSize("qwen3.5:4b") >= 8192,
    `${app6.getEffectiveContextSize("qwen3.5:4b")} tokens`,
  );
}

console.log("\n=== E19: la RAM que se usa es la del SERVIDOR de Ollama ===\n");
{
  // Ollama en OTRO equipo: la unica RAM que conoce la app es la del
  // navegador, que no describe al servidor. No se debe recortar nada.
  const remoto = makeApp({
    availableModels: [QWEN],
    hostInfoLevel: "approximate",
    browserMemoryGB: 8,
  });
  check(
    "con Ollama remoto y deteccion aproximada no se conoce la RAM del servidor",
    remoto.getServerRamBudgetBytes() === 0,
  );
  check(
    "y por tanto no se recorta el contexto",
    remoto.getLocalContextCap("qwen3.5:4b") === 0,
  );
  check(
    "el contexto del servidor remoto se queda como el declara el modelo",
    remoto.getEffectiveContextSize("qwen3.5:4b") === 32768,
  );

  // Ollama en la MISMA maquina: el lanzador publico host-info.json con la
  // RAM real, y si se conoce la de ese servidor.
  const local = makeApp({
    availableModels: [QWEN],
    hostInfoLevel: "exact",
    hostInfo: { total_ram_bytes: 17179869184 },
  });
  check(
    "con deteccion exacta se usa la RAM del servidor",
    Math.abs(local.getServerRamBudgetBytes() - 17179869184 * 0.75) < 1024,
    `${(local.getServerRamBudgetBytes() / 1e9).toFixed(1)} GB`,
  );

  // El usuario puede indicar a mano la RAM del servidor (util si esta
  // remoto y la deteccion no llega).
  const manual = makeApp({
    availableModels: [QWEN],
    hostInfoLevel: "unknown",
    settings: { serverRamGB: 8 },
  });
  check(
    "el ajuste manual del usuario si se usa (describe el servidor)",
    manual.getServerRamBudgetBytes() > 0,
    `${(manual.getServerRamBudgetBytes() / 1e9).toFixed(1)} GB`,
  );

  check(
    "el tope de contexto NO usa la RAM del navegador",
    !src.includes("getLocalRamBudgetBytes();\n  if (!(budget > 0)) return 0;"),
  );
}

console.log("\n=== E17: no se recorta el presupuesto de generacion ===\n");
{
  check(
    "el presupuesto num_predict NO se recorta (recortarlo truncaba respuestas)",
    !src.includes("getFeasibleNumPredict"),
    "num_predict es un techo, no una reserva",
  );
  check(
    "el presupuesto que se envia sale del techo del usuario, no de un recorte",
    src.includes("const safeNumPredict = this.getSafeNumPredict(") &&
      // E66: en la nube el num_predict va a -1 ("genera hasta que el modelo
      // pare"); en los locales, el presupuesto ajustado.
      src.includes("getNumPredictParaEnviar("),
    "E66: cloud sin recorte (-1), local con el presupuesto ajustado",
  );
}

console.log(`\nRESULTADO: ${passed} pruebas correctas, ${failed} fallidas\n`);
process.exit(failed > 0 ? 1 : 0);

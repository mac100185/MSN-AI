/**
 * Pruebas de las correcciones E22 (tiempos de espera, congelacion y
 * compactacion).
 *
 * Contexto: en las pruebas reales de esta maquina (Mac con chip Intel,
 * Ollama 0.35 en CPU) seebo lo siguiente:
 *
 *  1. Los turnos locales terminaban SIEMPRE en timeout. La peticion pedia
 *     8000 tokens a 3,7 tok/s (2162 s de trabajo) con un tiempo de espera
 *     fijo de 720 s: era MATEMATICAMENTE IMPOSIBLE que terminara. En el HAR
 *     se ve como gemma4:latest y qwen3.5:4b agotan exactamente los 720 s y
 *     llama3.2 los 360 s.
 *
 *  2. Tres modelos locales se generaban EN PARALELO (0,86 tok/s cada uno,
 *     frente a 4,9 tok/s de uno en uno). La deteccion de CPU se BORRABA
 *     cada vez que /api/ps devolvia la lista vacia (el caso normal entre
 *     turnos, o justo despues de que Ollama descargase los modelos), asi que
 *     el limite de "uno en uno" no se aplicaba.
 *
 *  3. Las mediciones (velocidad, perfil de consumo) vivian solo en memoria:
 *     recargar la pagina borraba todo lo aprendido y la app volvia a pedir
 *     8000 tokens.
 *
 *  4. La comprobacion de compatibilidad de la compactacion daba "ADMITE" con
 *     cualquier HTTP 400, sin mirar el cuerpo de la respuesta.
 *
 *  5. La compactacion del servidor devuelve el resumen SIEMPRE en ingles
 *     (su prompt interno es ingles), aunque la conversacion sea en español.
 *
 *  6. No habia ninguna marca visual de que se hubiera resumido la
 *     conversacion: el usuario veia el chat mas corto y sin explicación.
 *
 * Ejecutar con: node tests/unit/test_fixes_E22.js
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
    if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) return k;
    }
    k++;
  }
  return src.length - 1;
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
  "noteModelProfile",
  "getModelCapabilities",
  "isThinkingModel",
  "isLocalModel",
  "getEstimatedTokensPerSecond",
  "canReasoningFit",
  "getSafeNumPredict",
  "getDimensionedNumPredict",
  "getTimeoutMsForModel",
  "noteReasoningDuration",
  "isReasoningTooSlow",
  "noteCpuInference",
  "serverIsKnownToRunOnCpu",
  "applyCpuLocalConcurrency",
  "looksLikeEnglish",
  "loadModelMeasurements",
  "saveModelMeasurements",
];

function MSNAI() {}
// eslint-disable-next-line no-new-func
new Function("MSNAI", METODOS.map(extractMethod).join("\n\n"))(MSNAI);

// --- Utilidades de prueba -------------------------------------------------
const QWEN = {
  name: "qwen3.5:4b",
  model: "qwen3.5:4b",
  size: 3300000000,
  capabilities: ["completion", "vision", "tools", "thinking"],
  details: { context_length: 262144, parameter_size: "4B" },
};
const LLAMA = {
  name: "llama3.2:latest",
  model: "llama3.2:latest",
  size: 2000000000,
  capabilities: ["completion", "tools"],
  details: { context_length: 131072, parameter_size: "3B" },
};
const CLOUD = {
  name: "minimax-m3.1-flash:cloud",
  model: "minimax-m3.1-flash:cloud",
  size: 0,
  capabilities: ["completion", "tools", "thinking"],
  details: { context_length: 1000000, parameter_size: "0B" },
};

function makeApp(extra = {}) {
  const app = new MSNAI();
  app.availableModels = extra.availableModels || [];
  app.settings = Object.assign(
    { apiTimeout: 180000, maxTokens: 4000, modelThinking: "auto" },
    extra.settings,
  );
  app.modelTokensPerSecond = {};
  app.modelProfile = {};
  app.modelReasoningTooSlow = {};
  app.modelFirstCallMs = {};
  app.residentModelSizes = {};
  app.serverRunsOnCpu = extra.serverRunsOnCpu;
  app.hostInfo = extra.hostInfo || null;
  app.hostInfoLevel = extra.hostInfoLevel || "unknown";
  app.LOCAL_RAM_BUDGET_RATIO = 0.75;
  app.LOCAL_RAM_DISK_FACTOR = 1.6;
  app.MODEL_PROFILE_SAMPLES = 8;
  // Avisos: en Node no hay interfaz, pero el metodo debe existir para que
  // noteCpuInference no falle al avisar.
  app.showNotification = () => {};
  app.rateLimiter = extra.rateLimiter || {
    localLaneConcurrency: 1,
    setLocalConcurrency(n) {
      this.localLaneConcurrency = n;
    },
  };
  // localStorage simulado (el navegador no existe en Node).
  app._store = {};
  global.localStorage = {
    getItem: (k) => (k in app._store ? app._store[k] : null),
    setItem: (k, v) => {
      app._store[k] = String(v);
    },
  };
  return app;
}

console.log("\n=== E22: el tiempo de espera cabe el trabajo que se pide ===\n");
{
  // El caso real: 8000 tokens a 3,7 tok/s = 2162 s de trabajo.
  const app = makeApp({ availableModels: [QWEN] });
  app.noteModelSpeed("qwen3.5:4b", 2473, 670.56); // 3,69 tok/s

  const con8000 = app.getTimeoutMsForModel("qwen3.5:4b", true, 8000);
  check(
    "con 8000 tokens el tiempo de espera se amplia (ya no esta condenado)",
    con8000 > 720000,
    `${Math.round(con8000 / 1000)} s (antes 720 s)`,
  );
  check(
    "y da tiempo suficiente para terminar la peticion",
    con8000 >= (8000 / 3.69) * 1000,
    `${Math.round(con8000 / 1000)} s para ${Math.round((8000 / 3.69) * 1000 / 1000)} s de trabajo`,
  );

  // Sin saber cuanto se pide, se mantiene el minimo de siempre.
  const minimo = app.getTimeoutMsForModel("qwen3.5:4b", true);
  check(
    "sin presupuesto conocido se mantiene el minimo de siempre",
    minimo === 720000,
    `${minimo / 1000} s`,
  );

  // Un presupuesto mas pequeno necesita menos espera.
  const con2000 = app.getTimeoutMsForModel("qwen3.5:4b", true, 2000);
  check(
    "un presupuesto mas pequeno necesita menos espera",
    con2000 < con8000,
    `${Math.round(con2000 / 1000)} s para 2000 tokens`,
  );

  // El tope maximo existe: la espera no puede ser infinita.
  const appLento = makeApp({ availableModels: [QWEN] });
  appLento.noteModelSpeed("qwen3.5:4b", 1, 3600); // 0,28 tok/s
  const lento = appLento.getTimeoutMsForModel("qwen3.5:4b", true, 8000);
  check(
    "la espera tiene un tope maximo (no se bloquea para siempre)",
    lento <= 45 * 60 * 1000,
    `${Math.round(lento / 60000)} min`,
  );

  // Un modelo rapido (GPU) no ve ampliada su espera: ya le sobra.
  const appRapido = makeApp({ availableModels: [QWEN] });
  appRapido.noteModelSpeed("qwen3.5:4b", 20000, 200); // 100 tok/s
  const rapido = appRapido.getTimeoutMsForModel("qwen3.5:4b", true, 8000);
  check(
    "un modelo rapido conserva su tiempo de espera minimo",
    rapido === 720000,
    `${rapido / 1000} s`,
  );
}

console.log("\n=== E22: la prediccion usa el presupuesto real ===\n");
{
  const app = makeApp({ availableModels: [QWEN] });
  app.noteModelSpeed("qwen3.5:4b", 2473, 670.56);

  // Con el presupuesto real (el dimensionado) el razonamiento cabe.
  check(
    "con el presupuesto real el razonamiento SI cabe",
    app.canReasoningFit("qwen3.5:4b", true, 2000) === true,
  );
  check(
    "y se comprueba contra el presupuesto REAL, no contra el techo",
    src.includes("canReasoningFit(model, true, numPredict)") ||
      src.includes("canReasoningFit(chat.model, firstAttemptNumPredict)"),
  );
  check(
    "getThinkOption recibe el presupuesto de la peticion",
    src.includes("getThinkOption(model, firstAttemptNumPredict, chat)") &&
      src.includes("getThinkOption(chat.model, firstAttemptNumPredict, chat)"),
  );
  check(
    "y el chat, para que cada uno pueda tener su nivel (E31)",
    src.includes("getThinkOption(model, firstAttemptNumPredict, chat)") &&
      src.includes("getThinkOption(chat.model, firstAttemptNumPredict, chat)"),
  );
}

console.log("\n=== E22: la deteccion de CPU no se borra sola ===\n");
{
  const app = makeApp({ availableModels: [QWEN] });

  // 1) Se confirma la CPU.
  app.noteCpuInference(true);
  check("la CPU se confirma cuando un modelo va sin VRAM", app.serverRunsOnCpu === true);

  // 2) /api/ps vuelve vacio (no hay modelos cargados): NO se borra.
  app.noteCpuInference(null);
  check(
    "una lista de /api/ps vacia NO borra la deteccion de CPU",
    app.serverRunsOnCpu === true,
  );

  // 3) Tampoco la borra un undefined.
  app.noteCpuInference(undefined);
  check(
    "un undefined tampoco borra la deteccion de CPU",
    app.serverRunsOnCpu === true,
  );

  // 4) Si se VE un modelo en la GPU, se descarta.
  const app2 = makeApp({ availableModels: [QWEN] });
  app2.noteCpuInference(true);
  app2.noteCpuInference(false);
  check(
    "un modelo con VRAM si descarta la deteccion de CPU",
    app2.serverRunsOnCpu === false,
  );

  // 5) El hardware (Mac Intel) es una senal que no depende de /api/ps.
  const appMac = makeApp({
    availableModels: [QWEN],
    hostInfo: { os: "Darwin", arch: "x86_64" },
    hostInfoLevel: "exact",
  });
  check(
    "un Mac Intel se sabe que va por CPU sin necesidad de /api/ps",
    appMac.serverIsKnownToRunOnCpu() === true,
  );
  const appApple = makeApp({
    availableModels: [QWEN],
    hostInfo: { os: "Darwin", arch: "arm64" },
    hostInfoLevel: "exact",
  });
  check(
    "un Mac con Apple Silicon no se presume que vaya por CPU",
    appApple.serverIsKnownToRunOnCpu() === false,
  );
}

console.log("\n=== E22: el carril local lo decide la RAM, no la CPU ===\n");
{
  // E22 limitaba el carril local a UNA peticion cuando el servidor iba por
  // CPU. La medicion de E23 dio lo contrario: con un contexto adecuado,
  // servir tres modelos locales EN PARALELO termina antes que de uno en uno
  // (19 s frente a 23 s, dos repeticiones). Lo que hundia el equipo no era el
  // paralelismo, sino pedir 32k de contexto a cada modelo: la cache KV no
  // cabia en la RAM y el sistema intercambiaba paginas (0,7 tok/s cada uno
  // en vez de 5,5).
  const limiter = {
    localLaneConcurrency: 3,
    setLocalConcurrency(n) {
      this.localLaneConcurrency = n;
    },
  };
  const app = makeApp({ availableModels: [QWEN], rateLimiter: limiter });
  app.noteCpuInference(true);
  app.applyCpuLocalConcurrency();
  check(
    "estar en CPU ya no obliga a servir los locales de uno en uno",
    limiter.localLaneConcurrency === 3,
    `carril local: ${limiter.localLaneConcurrency} en vuelo`,
  );

  // Sin informacion de RAM no se inventa nada: se conserva el carril.
  const limiter2 = {
    localLaneConcurrency: 3,
    setLocalConcurrency(n) {
      this.localLaneConcurrency = n;
    },
  };
  const app2 = makeApp({
    availableModels: [QWEN],
    rateLimiter: limiter2,
    serverRunsOnCpu: false,
  });
  app2.applyCpuLocalConcurrency();
  check(
    "sin CPU el limite de RAM se respeta (no se baja a uno)",
    limiter2.localLaneConcurrency === 3,
    `${limiter2.localLaneConcurrency} en vuelo`,
  );

  // Y el chat individual tambien lo aplica (no solo las salas).
  check(
    "el chat individual tambien ajusta el carril local",
    src.includes("this.applyCpuLocalConcurrency();") &&
      /sendToAI[\s\S]{0,6000}applyCpuLocalConcurrency\(\)/.test(src),
  );
}

console.log("\n=== E22: las mediciones se guardan entre recargas ===\n");
{
  const app = makeApp({ availableModels: [QWEN] });
  app.noteModelSpeed("qwen3.5:4b", 2473, 670.56);
  app.noteModelProfile("qwen3.5:4b", 2473, "razonamiento", "respuesta");
  check(
    "la medicion de velocidad se guarda en disco",
    app._store["msnai-model-measurements"] !== undefined,
  );

  // Una app nueva (recarga) recupera lo medido.
  const app2 = makeApp({ availableModels: [QWEN] });
  app2._store = app._store;
  const recargado = app2.loadModelMeasurements();
  check(
    "al recargar se recupera la velocidad medida",
    recargado.tokensPerSecond["qwen3.5:4b"] > 3.6,
    `${recargado.tokensPerSecond["qwen3.5:4b"]?.toFixed(2)} tok/s`,
  );
  check(
    "y tambien el perfil de consumo",
    recargado.profile["qwen3.5:4b"]?.samples?.length === 1,
  );
  check(
    "y la marca de los modelos que ya han resultado lentos",
    typeof recargado.reasoningTooSlow === "object",
  );
  check(
    "las mediciones se guardan con una clave propia",
    src.includes('"msnai-model-measurements"'),
  );
}

console.log("\n=== E22: la compactacion se comprueba bien ===\n");
{
  // La comprobacion mira el CUERPO del 400, no solo el codigo.
  check(
    "la comprobacion de compatibilidad mira el cuerpo de la respuesta",
    src.includes("invalid_request_error") && src.includes("ambiguous-400"),
  );
  check(
    "la deteccion exige la FORMA del error de la API de Ollama",
    /json\.error\.type === "invalid_request_error"/.test(src),
  );
  check(
    "un 400 sin pista NO se toma como 'compactacion admitida'",
    src.includes('resultado.reason = "ambiguous-400"'),
  );
  check(
    "un 404 sigue siendo 'no esta disponible'",
    src.includes('resultado.reason = "endpoint-missing"'),
  );
}

console.log("\n=== E22: el resumen sale en el idioma de la conversacion ===\n");
{
  const app = makeApp({ availableModels: [QWEN] });

  const ingles = "The user asked for an explanation of how to use synthetic DNA storage and quantum computing.";
  check("se detecta un resumen en ingles", app.looksLikeEnglish(ingles) === true);

  const espanol =
    "El usuario ha solicitado una explicacion de como usar el almacenamiento en ADN sintetico y la computacion cuantica.";
  check("un resumen en español NO se marca como ingles", app.looksLikeEnglish(espanol) === false);

  check(
    "si el resumen del servidor viene en ingles se rehace en el idioma",
    src.includes("looksLikeEnglish(resumen)") &&
      src.includes("summarizeLocally(chat, modelo, aCompactar, aConservar)"),
  );
}

console.log("\n=== E22: hay una marca visible de compactacion ===\n");
{
  check(
    "el mensaje de compactacion se marca como tal",
    src.includes("isCompaction: true"),
  );
  check(
    "se guarda cuantos mensajes se han sustituido",
    src.includes("compactionCount: count"),
  );
  check(
    "se construye un marcador visual propio",
    src.includes("buildCompactionMarker"),
  );
  check(
    "el marcador tiene estilo propio",
    fs.existsSync(path.join(REPO, "styles.css")) &&
      fs
        .readFileSync(path.join(REPO, "styles.css"), "utf8")
        .includes(".compaction-marker"),
  );
  check(
    "el resumen queda plegado (no llena el chat)",
    src.includes("compaction-summary") && src.includes("compaction_show_summary"),
  );
  check(
    "las 22 traducciones tienen las claves nuevas",
    (() => {
      const langDir = path.join(REPO, "lang");
      const files = fs
        .readdirSync(langDir)
        .filter((f) => f.endsWith(".json") && f !== "index.json");
      return files.every((f) => {
        const data = JSON.parse(
          fs.readFileSync(path.join(langDir, f), "utf8"),
        );
        return (
          data.chat?.compaction_marker &&
          data.chat?.compaction_show_summary &&
          data.chat?.queue_wait
        );
      });
    })(),
  );
}

console.log("\n=== E22: la cola se avisa (la app no parece congelada) ===\n");
{
  check(
    "el limitador avisa cuando una peticion tiene que esperar",
    src.includes("onQueueWait"),
  );
  check(
    "la app suscribe ese aviso",
    src.includes("this.rateLimiter.onQueueWait = (info) => {"),
  );
  check(
    "y el aviso se muestra al usuario",
    src.includes("chat.queue_wait"),
  );
}

console.log(`\nRESULTADO: ${passed} pruebas correctas, ${failed} fallidas`);
process.exit(failed > 0 ? 1 : 0);

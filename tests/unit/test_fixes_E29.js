/**
 * Pruebas de las correcciones E29 (sesion del 24/11/2026: presupuestos,
 * respuestas vacias, respuestas cortadas y compactacion).
 *
 * Contexto: el usuario ejecuto la app y报告显示 cuatro sintomas.
 *
 *  1. Los modelos LOCALES devolvian la respuesta VACIA: se gastaban todo
 *     el presupuesto razonando. Medido en el HAR:
 *       qwen3.5:0.8b  num_predict=2304  content=0     thinking=8446
 *       qwen3.5:0.8b  num_predict=8000  content=0     thinking=31292
 *       lfm3-vl        num_predict=2304  content=0     thinking=9612
 *     La sala pagaba un intento INTERMEDIO con mas tokens (150-660 s) antes
 *     de llegar al reintento con think=false, que es el que funciona.
 *
 *  2. Los modelos CLOUD se cortaban y la sala pagaba 2-3 peticiones por
 *     turno: minimax-m3.1-flash:cloud se corto con 8385 tokens y volvio a
 *     cortarse con 12578. Con 16000 completa. El techo de 12578 no daba
 *     margen, y el primer intento usaba el dimensionado optimista en vez
 *     del techo.
 *
 *  3. Las respuestas cloud cortadas NO llevaban el marcador de "incompleta":
 *     un reintento con think=false terminaba con "done: stop" y la app lo
 *     tomaba por una respuesta completa, aunque el texto acabara a media
 *     frase.
 *
 *  4. La deteccion de compactacion usaba un regex laxo
 *     (/input|required|model/i) que da falsos positivos con cualquier 400
 *     de Ollama que mencione "model".
 *
 * Ademas se detecto que el techo de presupuesto podia COLAPSAR a 256
 * tokens cuando el prompt ocupaba todo el contexto: una respuesta de 256
 * tokens es inservible y el turno se pierde siempre.
 *
 * Ejecutar con: node tests/unit/test_fixes_E29.js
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
  for (let i = openIdx; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}") {
      depth--;
      if (depth === 0) return i;
    }
  }
  throw new Error("no se encontro la llave de cierre");
}

function extractFn(name) {
  const idx = src.indexOf(`MSNAI.prototype.${name} = function`);
  if (idx === -1) throw new Error(`no existe la funcion ${name}`);
  const braceIdx = src.indexOf("{", idx);
  const end = matchBrace(braceIdx);
  return src.slice(idx, end + 1);
}

/**
 * Extrae una funcion `async` (las de la sala) hasta su llave de cierre.
 *
 * Antes se usaba una ventana fija de 40 000 caracteres: al crecer la funcion
 * (E39: el turno del usuario en la continuacion) el codigo que se busca se
 * quedaba fuera de la ventana y la prueba fallaba sin motivo.
 */
function extractAsyncFnSource(name) {
  const idx = src.indexOf(`MSNAI.prototype.${name} = async function`);
  if (idx === -1) throw new Error(`no existe la funcion ${name}`);
  const braceIdx = src.indexOf("{", idx);
  const end = matchBrace(braceIdx);
  return src.slice(idx, end + 1);
}

/**
 * Extrae una funcion junto con las que necesita, evaluandolas en un
 * contexto de pruebas. Devuelve la funcionexpuesta en `app`.
 */
function buildApp(extraFns = []) {
  const nombres = [
    "isThinkingModel",
    "isLocalModel",
    "isCloudModel",
    "getModelCapabilities",
    "getEffectiveContextSize",
    "getSafeNumPredict",
    "getMaxTokensForTimeout",
    "getEstimatedTokensPerSecond",
    "getBudgetCeiling",
    "getDimensionedNumPredict",
    "getModelObservedTokens",
    "getModelBudgetFloor",
    "noteModelProfile",
    "serverIsKnownToRunOnCpu",
    "getTimeoutMsForModel",
    "getLocalContextCap",
    "getServerRamBudgetBytes",
    "getLocalRamBudgetBytes",
    "ajustarContextoAlUso",
    "estimateTokens",
    "isResponseSpentOnReasoning",
    ...extraFns,
  ];

  global.OllamaRateLimiter = { getRemoteHost: () => null };

  const cuerpo = nombres.map(extractFn).join("\n\n");
  const MSNAI = function () {
    this.settings = {
      maxTokens: 4000,
      numCtx: 0,
      minContextSize: 8192,
      maxContextSize: 32768,
      apiTimeout: 180000,
      modelThinking: "auto",
      temperature: 0.7,
      topK: 40,
      topP: 0.9,
      seed: 0,
      minP: 0,
      stopSequences: "",
      responseFormat: "",
      ollamaServer: "http://localhost:11434",
    };
    this.availableModels = [
      {
        name: "qwen3.5:0.8b",
        size: 1322069277,
        details: { context_length: 32768, parameter_size: "0.8B" },
        capabilities: ["completion", "thinking"],
      },
      {
        name: "minimax-m3.1-flash:cloud",
        size: 321,
        details: { context_length: 32768 },
        capabilities: ["completion", "thinking"],
      },
    ];
    this.modelProfile = {};
    this.modelTokensPerSecond = {};
    this.hostInfo = { os: "Darwin", arch: "x86_64" };
  };
  eval(cuerpo);

  const app = new MSNAI();
  // isCloudModel depende de isLocalModel: un modelo con sufijo ":cloud" es
  // remoto. El limitador de pruebas no lo sabe, asi que se ajusta aqui.
  app.isLocalModel = function (model) {
    return !String(model || "").endsWith(":cloud");
  };
  app.isCloudModel = function (model) {
    return String(model || "").endsWith(":cloud");
  };
  return app;
}

console.log("\n=== E29.1: la respuesta que se fue entera al razonamiento ===");
{
  const app = buildApp();
  const reasonada = {
    done_reason: "length",
    message: { content: "", thinking: "mucho razonamiento..." },
  };
  const normal = {
    done_reason: "stop",
    message: { content: "una respuesta", thinking: "" },
  };
  const soloThinking = { done_reason: "length", message: { content: "", thinking: "" } };

  check(
    "detecta la respuesta gastada en razonamiento",
    app.isResponseSpentOnReasoning(reasonada) === true,
  );
  check(
    "no confunde una respuesta normal con una vacia",
    app.isResponseSpentOnReasoning(normal) === false,
  );
  check(
    "no confunde una respuesta vacia SIN razonamiento",
    app.isResponseSpentOnReasoning(soloThinking) === false,
  );
  check(
    "aguanta una respuesta nula",
    app.isResponseSpentOnReasoning(null) === false,
  );
}

console.log("\n=== E29.2: techo cloud suficiente ===");
{
  const app = buildApp();
  const cloud = "minimax-m3.1-flash:cloud";

  // El modelo se corto con 8385 tokens: el suelo aprende ese valor.
  app.noteModelProfile(cloud, 0, "", "", 8385);
  const suelo = app.getModelBudgetFloor(cloud);
  check("el suelo guarda el presupuesto del corte", suelo === 8385, `suelo=${suelo}`);

  const techo = app.getBudgetCeiling(cloud, 2000, null);
  check(
    "el techo cloud supera con holgura el presupuesto del corte",
    techo > 8385,
    `techo=${techo} (corte=8385)`,
  );
  check(
    "el techo cloud alcanza lo que el modelo necesita de verdad (16000)",
    techo >= 15000,
    `techo=${techo}`,
  );

  // Con el suelo ya aprendido, el PRIMER intento pide el techo completo:
  // antes pedia el dimensionado optimista (8385) y se cortaba otra vez.
  const primerIntento = app.getDimensionedNumPredict(cloud, techo);
  check(
    "el primer intento cloud usa el techo, no el dimensionado optimista",
    primerIntento === techo,
    `primer=${primerIntento} techo=${techo}`,
  );

  // Un modelo local NO se comporta igual: ahi pedir mas son mas minutos.
  // Se simula una maquina rapida (30 tok/s medidos) para que el dimensionado
  // optimista y el techo sean distintos.
  const local = "qwen3.5:0.8b";
  app.modelTokensPerSecond[local] = 30;
  // Una respuesta real medida (razonamiento + respuesta).
  app.noteModelProfile(local, 800, "razonamiento medido", "respuesta medida");
  app.noteModelProfile(local, 0, "", "", 2304);
  const techoLocal = app.getBudgetCeiling(local, 2000, null);
  const primerLocal = app.getDimensionedNumPredict(local, techoLocal);
  check(
    "el modelo local conserva el dimensionado optimista",
    primerLocal < techoLocal,
    `local primer=${primerLocal} techo=${techoLocal}`,
  );
}

console.log("\n=== E29.3: el marcador de respuesta incompleta ===");
{
  // La sala marca la respuesta como incompleta cuando un intento se corto,
  // aunque el reintento termine con "done: stop".
  const idx = src.indexOf("huboCorteReal");
  check("la sala registra que hubo un corte real", idx !== -1);
  check(
    "el marcador se aplica tambien cuando el reintento termina bien",
    /respuestaIncompleta\s*=\s*true/.test(src),
  );
  check(
    "el marcador final contempla la respuesta incompleta",
    /data\.done_reason === "length" \|\| respuestaIncompleta/.test(src),
  );
  check(
    "el reintento con think=false se registra como corte si tambien se corta",
    // E48: entre el reintento y la comprobacion hay ahora el guardado del
    // razonamiento del primer intento, asi que la distancia es mayor.
    /requestOnce\(sinRazonamiento, false\)[\s\S]{0,900}done_reason === "length"\) huboCorteReal = true/.test(
      src,
    ),
  );
}

console.log("\n=== E29.4: deteccion de compactacion sin falsos positivos ===");
{
  const cuerpo = src.slice(
    src.indexOf("MSNAI.prototype.checkCompactionSupport"),
    src.indexOf("MSNAI.prototype.checkCompactionSupport") + 6000,
  );
  check(
    "la deteccion exige la forma de error de la API de Ollama",
    /error\.type === "invalid_request_error"/.test(cuerpo),
  );
  check(
    "la deteccion ya no usa el regex laxo /input|required|model/i",
    !/hablaDeInput/.test(cuerpo),
  );
  check(
    "un 404 sigue significando que la ruta no existe",
    /endpoint-missing/.test(cuerpo),
  );
}

console.log("\n=== E29.5: el techo no puede colapsar a un valor inservible ===");
{
  const app = buildApp();
  const local = "qwen3.5:0.8b";

  // Contexto local pequeno (el equipo tiene poca RAM y el contexto se
  // recorta) y un prompt que DEJA SITIO para generar.
  app.settings.numCtx = 8192;
  const prompt = 1000;
  const ctx = app.getEffectiveContextSize(local, null);
  const disponible = ctx - prompt;
  const techo = app.getBudgetCeiling(local, prompt, null);

  check(
    "el techo NO colapsa a 256 tokens",
    techo > 256,
    `techo=${techo} (ctx=${ctx})`,
  );
  check(
    "el techo da un minimo util (>=512)",
    techo >= 512,
    `techo=${techo}`,
  );
  check(
    "el techo NUNCA supera el contexto disponible",
    techo <= disponible,
    `techo=${techo} disponible=${disponible}`,
  );

  // Con un suelo alto tampoco debe caer por debajo de lo util.
  app.noteModelProfile(local, 0, "", "", 8000);
  const techoTrasCorte = app.getBudgetCeiling(local, prompt, null);
  check(
    "tras un corte el techo sigue siendo utilizable",
    techoTrasCorte >= 512,
    `techo=${techoTrasCorte}`,
  );
  check(
    "tras un corte el techo tampoco supera el contexto",
    techoTrasCorte <= disponible,
    `techo=${techoTrasCorte} disponible=${disponible}`,
  );

  // El tiempo de espera manda en local: el techo no puede superar lo que
  // el modelo es capaz de generar dentro del tiempo disponible.
  const maxPorTiempo = app.getMaxTokensForTimeout(local);
  check(
    "el techo local respeta el limite de tiempo de espera",
    techoTrasCorte <= maxPorTiempo,
    `techo=${techoTrasCorte} maxPorTiempo=${maxPorTiempo}`,
  );
  check(
    "el limite de tiempo de espera es real (no 0)",
    maxPorTiempo > 0,
    `maxPorTiempo=${maxPorTiempo}`,
  );

  // Cuando el prompt NO deja sitio (un PDF con OCR que ocupa todo el
  // contexto), el espacio se libera recortando el prompt: el chat individual
  // suelta el historial y la sala recorta el prompt.
  const promptEnorme = 11500;
  const techoSinSitio = app.getBudgetCeiling(local, promptEnorme, null);
  check(
    "sin sitio, el techo se reduce (el prompt se recorta antes)",
    techoSinSitio < 512,
    `techo=${techoSinSitio}`,
  );

  const chat = src.slice(
    src.indexOf("  async sendToAI("),
    src.indexOf("  async sendToAI(") + 60000,
  );
  check(
    "el chat individual suelta el historial si el prompt no deja sitio",
    // E53: se sueltan INTERVENCIONES completas del historial, no lineas
    // sueltas (que partian el mensaje mas antiguo y el modelo recibia
    // fragmentos de su entrega anterior).
    /espacioParaGenerar/.test(chat) && /entradas\.shift\(\)/.test(chat),
  );
  check(
    "el chat individual avisa de que soltó historial",
    /soltaron las intervenciones mas antiguas del historial/i.test(chat),
  );
}

console.log("\n=== E29.6: la sala recorta el prompt si no deja sitio ===");
{
  const sala = src.slice(
    src.indexOf("MSNAI.prototype.sendToAIWithoutStreaming = async function"),
    src.indexOf("MSNAI.prototype.sendToAIWithoutStreaming = async function") +
      40000,
  );
  check(
    "la sala recorta el prompt cuando no cabe el presupuesto de generacion",
    /no dejaba sitio para generar/.test(sala),
  );
  check(
    "el recorte usa reducePromptForContext",
    /reducePromptForContext/.test(sala),
  );
}

console.log("\n=== E29.7: el reintento sin razonamiento pide el techo ===");
{
  // E29: con la peticion SIN razonamiento, todo el presupuesto es para la
  // respuesta: pedir el dimensionado optimista (o el minimo) es pedir justo
  // lo que ya demostro que no daba. Con el techo, el turno entra.
  const chat = src.slice(
    src.indexOf("  async sendToAI("),
    src.indexOf("  async sendToAI(") + 60000,
  );
  check(
    "el chat individual pide el techo cuando la peticion va sin razonamiento",
    /thinkOption === false && budgetCeiling > firstAttemptNumPredict/.test(chat),
  );
  check(
    "el presupuesto de la peticion se sustituye por el techo",
    /requestBody\.options\.num_predict = budgetCeiling/.test(chat),
  );
  check(
    "el contexto se vuelve a ajustar al uso real",
    // E53 (Fase 3): el ajuste usa `ctxEfectivo` (el contexto ya calculado
    // para ESTA peticion), no `effectiveCtx` (que ya estaria ajustado al
    // intento anterior).
    /ajustarContextoAlUso\(\s*ctxEfectivo,\s*promptTokens,\s*budgetCeiling/.test(
      chat,
    ),
  );

  // La sala: el reintento por "respuesta gastada en razonamiento" pide el
  // techo, no el presupuesto minimo.
  const sala = extractAsyncFnSource("sendToAIWithoutStreaming");
  check(
    "la sala calcula el techo para el reintento sin razonamiento",
    /techoSinRazonamiento/.test(sala),
  );
  check(
    "la sala reintenta con el techo y sin razonamiento",
    /requestOnce\(techoSinRazonamiento, false\)/.test(sala),
  );
  check(
    "la sala marca como incompleta la respuesta que se corta al reintentar",
    /if \(data\.done_reason === "length"\) huboCorteReal = true;/.test(sala),
  );
}

console.log("\n=== E29.8: el resumen propio de la app no se gasta razonando ===");
{
  const idx = src.indexOf("MSNAI.prototype.summarizeLocally = async function");
  const zona = src.slice(idx, idx + 5000);
  check(
    "el resumen propio pide think=false a los modelos que razonan",
    /isThinkingModel\(modelo\) \? false : undefined/.test(zona),
  );
  check(
    "el resumen propio reintenta sin razonamiento si vuelve vacio",
    /pedirResumen\(false\)/.test(zona),
  );
  check(
    "el resumen propio sigue usando el modelo del chat",
    /model: modelo/.test(zona),
  );
}

console.log(
  `\n=== RESULTADO E29: ${passed} pruebas pasadas, ${failed} fallidas ===`,
);
process.exit(failed > 0 ? 1 : 0);

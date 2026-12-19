/**
 * Pruebas del nivel de esfuerzo del razonamiento (E30).
 *
 * Contexto: Ollama 0.40.17 (la version que tiene el usuario) acepta un
 * NIVEL SEMANTICO en el campo "think". Verificado contra el servidor real:
 *
 *   think="low"    -> vale (medido: 0 caracteres de razonamiento)
 *   think="medium" -> vale (medido: 144 caracteres de razonamiento)
 *   think="high"   -> vale (medido: 151 caracteres)
 *   think="max"    -> vale
 *   think=true     -> vale
 *   think=false    -> vale (TAMBIEN en un modelo que no razona)
 *   think="off"|"on"|"bogus"|"LOW"
 *                  -> HTTP 400 "invalid think value: ... must be
 *                     \"high\", \"medium\", \"low\", \"max\", true, or false"
 *   think=<nivel> a un modelo SIN la capability "thinking"
 *                  -> HTTP 400 "\"llama3.2:latest\" does not support thinking"
 *
 * El nivel NO es un presupuesto de tokens: es "piensa mas o menos". Es la
 * palanca que faltaba para los modelos que se gastan el presupuesto
 * razonando y devuelven la respuesta vacia (E29).
 *
 * Ejecutar con: node tests/unit/test_fixes_E30.js
 */
const fs = require("fs");
const { textoDeClase } = require("./extraer_metodo");
const path = require("path");

const REPO = path.join(__dirname, "..", "..");
const SRC = path.join(REPO, "msn-ai.js");
const src = fs.readFileSync(SRC, "utf8");
const html = fs.readFileSync(path.join(REPO, "msn-ai.html"), "utf8");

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
  return src.slice(idx, matchBrace(braceIdx) + 1);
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
  return src.slice(idx, matchBrace(braceIdx) + 1);
}

const LOCAL = {
  name: "qwen3.5:0.8b",
  size: 1322069277,
  details: { context_length: 32768, parameter_size: "0.8B" },
  capabilities: ["completion", "thinking"],
};
const CLOUD = {
  name: "minimax-m3.1-flash:cloud",
  size: 321,
  details: { context_length: 32768 },
  capabilities: ["completion", "thinking"],
};
const PLANO = {
  name: "llama3.2:latest",
  size: 2019393189,
  details: { context_length: 32768, parameter_size: "3.2B" },
  capabilities: ["completion", "tools"],
};

function buildApp(settings = {}) {
  const cuerpo = [
    extractFn("getModelCapabilities"),
    extractFn("isThinkingModel"),
    extractFn("getReasoningEffort"),
    extractFn("noteModelIgnoresNivel"),
    extractFn("getThinkOption"),
    extractFn("isReasoningTooSlow"),
    extractFn("getTimeoutMsForModel"),
    extractFn("canReasoningFit"),
  ].join("\n\n");

  const MSNAI = function () {
    this.settings = {
      modelThinking: "auto",
      reasoningEffort: "",
      apiTimeout: 180000,
      ...settings,
    };
    this.availableModels = [LOCAL, CLOUD, PLANO];
    this.modelReasoningTooSlow = {};
    this.modelTokensPerSecond = {};
  };
  eval(cuerpo);

  const app = new MSNAI();
  // Por defecto el servidor va por GPU: el razonamiento cabe en el tiempo.
  app.serverIsKnownToRunOnCpu = function () {
    return false;
  };
  app.getEstimatedTokensPerSecond = function () {
    return 0;
  };
  // El aviso al usuario no forma parte de esta prueba.
  app.notifyThinkingDisabled = function () {};
  return app;
}

console.log("\n=== E30.1: el nivel se normaliza ===");
{
  const app = buildApp();
  check("sin nivel, no hay nivel", app.getReasoningEffort() === "");
  app.settings.reasoningEffort = "low";
  check("low", app.getReasoningEffort() === "low");
  app.settings.reasoningEffort = "medium";
  check("medium", app.getReasoningEffort() === "medium");
  app.settings.reasoningEffort = "high";
  check("high", app.getReasoningEffort() === "high");
  app.settings.reasoningEffort = "max";
  check("max", app.getReasoningEffort() === "max");

  // El servidor NO acepta mayusculas: "LOW" es un 400.
  app.settings.reasoningEffort = "LOW";
  check("las mayusculas se normalizan a minusculas", app.getReasoningEffort() === "low");
  app.settings.reasoningEffort = "  High  ";
  check("los espacios sobrantes se ignoran", app.getReasoningEffort() === "high");

  // Valores que el servidor rechazaria (HTTP 400) nunca se envian.
  app.settings.reasoningEffort = "on";
  check("\"on\" no se acepta (el servidor lo rechaza)", app.getReasoningEffort() === "");
  app.settings.reasoningEffort = "off";
  check("\"off\" no se acepta (el servidor lo rechaza)", app.getReasoningEffort() === "");
  app.settings.reasoningEffort = "bogus";
  check("un nivel inventado no se acepta", app.getReasoningEffort() === "");
  app.settings.reasoningEffort = undefined;
  check("undefined no rompe nada", app.getReasoningEffort() === "");
}

console.log("\n=== E30.2: el interruptor de razonamiento manda ===");
{
  const off = buildApp({ modelThinking: "off", reasoningEffort: "high" });
  check(
    "off: nunca se pide razonamiento",
    off.getThinkOption("qwen3.5:0.8b") === false &&
      off.getThinkOption("llama3.2:latest") === false,
  );

  const on = buildApp({ modelThinking: "on" });
  check(
    "on: se pide razonamiento completo a los modelos que lo soportan",
    on.getThinkOption("qwen3.5:0.8b") === true &&
      on.getThinkOption("minimax-m3.1-flash:cloud") === true,
  );
  check(
    "on: a un modelo SIN thinking no se le pide (HTTP 400)",
    on.getThinkOption("llama3.2:latest") === undefined,
  );

  const onNivel = buildApp({ modelThinking: "on", reasoningEffort: "medium" });
  check(
    "on + nivel: se pide ese nivel",
    onNivel.getThinkOption("qwen3.5:0.8b") === "medium",
  );
  check(
    "on + nivel: a un modelo SIN thinking tampoco (HTTP 400)",
    onNivel.getThinkOption("llama3.2:latest") === undefined,
  );
}

console.log("\n=== E30.3: el modo automatico ===");
{
  const auto = buildApp();
  check(
    "auto SIN nivel: decide el modelo (comportamiento de siempre)",
    auto.getThinkOption("qwen3.5:0.8b") === undefined &&
      auto.getThinkOption("minimax-m3.1-flash:cloud") === undefined &&
      auto.getThinkOption("llama3.2:latest") === undefined,
  );

  const autoBajo = buildApp({ reasoningEffort: "low" });
  check(
    "auto + \"low\": se pide \"low\" (no se desactiva nunca)",
    autoBajo.getThinkOption("qwen3.5:0.8b") === "low" &&
      autoBajo.getThinkOption("minimax-m3.1-flash:cloud") === "low",
  );
  check(
    "auto + \"low\": a un modelo SIN thinking no se le pide",
    autoBajo.getThinkOption("llama3.2:latest") === undefined,
  );

  const autoMedio = buildApp({ reasoningEffort: "medium" });
  check(
    "auto + \"medium\": se pide ese nivel",
    autoMedio.getThinkOption("qwen3.5:0.8b") === "medium",
  );

  // Un modelo que ya se sabe lento: con nivel medio se desactiva (igual que
  // sin nivel), pero con "low" NO (es justo lo que se ha pedido).
  const lento = buildApp({ reasoningEffort: "medium" });
  lento.modelReasoningTooSlow["qwen3.5:0.8b"] = true;
  check(
    "auto + \"medium\": un modelo lento se desactiva (avisa)",
    lento.getThinkOption("qwen3.5:0.8b") === false,
  );
  check(
    "...pero solo ese modelo",
    lento.getThinkOption("minimax-m3.1-flash:cloud") === "medium",
  );

  const lentoBajo = buildApp({ reasoningEffort: "low" });
  lentoBajo.modelReasoningTooSlow["qwen3.5:0.8b"] = true;
  check(
    "auto + \"low\": un modelo lento SIGUE con \"low\"",
    lentoBajo.getThinkOption("qwen3.5:0.8b") === "low",
  );
}

console.log("\n=== E30.4: la UI ===");
{
  check(
    "el HTML tiene el selector de nivel",
    html.includes('id="reasoning-effort-select"'),
  );
  for (const valor of ["low", "medium", "high", "max"]) {
    check(
      `el HTML ofrece el nivel "${valor}"`,
      html.includes(`value="${valor}"`),
    );
  }
  check(
    "el HTML ofrece la opcion de no poner nivel",
    html.includes('value="" data-i18n="settings.reasoning_effort_default"'),
  );
  check(
    "la UI lee el ajuste guardado",
    /sel\.value = this\.getReasoningEffort\(\)/.test(src),
    "E34: el ajuste general lo pinta `actualizarSelectorNivelGlobal()`",
  );
  check(
    "la UI guarda el nivel elegido",
    /settings\.reasoningEffort = nivel/.test(src),
  );
  check(
    "la UI deshabilita el nivel cuando el razonamiento esta apagado",
    /sel\.disabled = razonamientoApagado/.test(src),
  );
  check(
    "el ajuste tiene valor por defecto (sin nivel): no cambia a los usuarios",
    /reasoningEffort: ""/.test(src),
  );
}

console.log("\n=== E30.5: los 22 idiomas ===");
{
  const langDir = path.join(REPO, "lang");
  const claves = [
    "reasoning_effort",
    "reasoning_effort_default",
    "reasoning_effort_low",
    "reasoning_effort_medium",
    "reasoning_effort_high",
    "reasoning_effort_max",
    "reasoning_effort_description",
    "reasoning_effort_disabled",
  ];
  const faltan = [];
  let idiomas = 0;
  for (const fichero of fs.readdirSync(langDir).sort()) {
    if (!fichero.endsWith(".json") || fichero === "index.json") continue;
    idiomas++;
    const datos = JSON.parse(
      fs.readFileSync(path.join(langDir, fichero), "utf8"),
    );
    const ajustes = datos.settings || {};
    for (const clave of claves) {
      if (!ajustes[clave]) faltan.push(`${fichero}:${clave}`);
    }
  }
  check(
    `los ${idiomas} idiomas tienen las ${claves.length} claves`,
    faltan.length === 0,
    faltan.join(", "),
  );
}

console.log("\n=== E30.6: los dos caminos usan el nivel ===");
{
  // El chat individual: el think sale de getThinkOption.
  //
  // La ventana es amplia (E54: al limpiar el texto del modelo al final del
  // turno, el "requestBody.think" quedo fuera de los 40 000 caracteres).
  const chat = textoDeClase(src, "sendToAI");
  check(
    "el chat individual pide el nivel a getThinkOption",
    /this\.getThinkOption\(chat\.model, firstAttemptNumPredict, chat\)/.test(
      chat,
    ),
  );
  check(
    "el chat individual manda el valor en el cuerpo de la peticion",
    /requestBody\.think = thinkOption/.test(chat),
  );

  // La sala de expertos: idem.
  //
  // E89: la ventana era FIJA (40 000 caracteres) y se quedaba corta en
  // cuanto el metodo crecia (los comentarios de una correccion lo
  // empujaron fuera del recorte y esta comprobacion fallo sin que
  // cambiara el comportamiento). Ahora se extrae el metodo entero,
  // contando las llaves: no depende de lo que mida.
  const sala = extractAsyncFnSource("sendToAIWithoutStreaming");
  check(
    "la sala pide el nivel a getThinkOption",
    /this\.getThinkOption\(model, firstAttemptNumPredict, chat\)/.test(sala),
  );
  check(
    "la sala manda el valor en el cuerpo de la peticion",
    /attemptPayload\.think = think/.test(sala),
  );
  check(
    "y la extraccion del metodo es completa (no una ventana fija)",
    sala.includes("attemptPayload.think = think") &&
      sala.includes("getExpertRoomSystemPrompt"),
  );
}

console.log("\n=== E30.7: compatibilidad con servidores antiguos ===");
{
  // E51: la ventana de 40000 caracteres se queda corta: el codigo que se
  // busca esta a 39542 (el mensaje de "invalid think value") y a 40114 (el
  // reintento con think=true), y el metodo sendToAI es largo. Se amplia a
  // 60000 para que el test no dependa de cuanto codigo hay por encima.
  const chat = textoDeClase(src, "sendToAI");
  check(
    "el chat individual reintenta con think=true si el servidor no conoce el nivel",
    /invalid think value/.test(chat) && /requestBody\.think = true/.test(chat),
  );

  const sala = src.slice(
    src.indexOf("MSNAI.prototype.sendToAIWithoutStreaming = async function"),
    src.indexOf("MSNAI.prototype.sendToAIWithoutStreaming = async function") +
      60000,
  );
  check(
    "la sala reintenta con think=true si el servidor no conoce el nivel",
    /invalid think value/.test(sala) && /attemptPayload\.think = true/.test(sala),
  );
}

console.log("\n=== E30.8: hay modelos que ignoran el nivel ===");
{
  // Medido el 24/11/2026 con qwen3.5:0.8b (local): acepta think="low" pero
  // razona igual (9580 caracteres de razonamiento y respuesta vacia). En
  // cambio, minimax-m3.1-flash:cloud con "low" no genero NINGUNO.
  const app = buildApp({ reasoningEffort: "low" });
  app.showNotification = function () {};
  app.t = function () {
    return "";
  };

  check(
    "antes de comprobarlo, se pide el nivel",
    app.getThinkOption("qwen3.5:0.8b") === "low",
  );

  app.noteModelIgnoresNivel("qwen3.5:0.8b");
  check(
    "un modelo que lo ignora deja de recibir el nivel",
    app.getThinkOption("qwen3.5:0.8b") === undefined,
  );
  check(
    "los demas modelos siguen con su nivel",
    app.getThinkOption("minimax-m3.1-flash:cloud") === "low",
  );

  // La sala y el chat individual tienen que marcar el modelo cuando
  // detectan que se gasto el presupuesto razonando.
  const sala = extractAsyncFnSource("sendToAIWithoutStreaming");
  check(
    "la sala marca el modelo que ignora el nivel",
    /noteModelIgnoresNivel\(model[,)]/.test(sala),
  );

  const chat = textoDeClase(src, "sendMessage");
  check(
    "el chat individual marca el modelo que ignora el nivel",
    /noteModelIgnoresNivel\(chat\.model[,)]/.test(chat),
  );
}

console.log(
  `\n=== RESULTADO E30: ${passed} pruebas pasadas, ${failed} fallidas ===`,
);
process.exit(failed > 0 ? 1 : 0);

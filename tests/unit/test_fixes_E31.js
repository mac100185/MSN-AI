/**
 * Pruebas del nivel de razonamiento POR CHAT y POR PARTICIPANTE (E31).
 *
 * El ajuste general (settings.reasoningEffort) es el valor por defecto, pero
 * cada chat puede desviarse y, en una sala de expertos, cada participante
 * tiene el suyo. Es lo que hace util la sala: un participante puede razonar
 * a fondo mientras otro responde rapido.
 *
 * Ejecutar con: node tests/unit/test_fixes_E31.js
 */
const fs = require("fs");
const path = require("path");

const REPO = path.join(__dirname, "..", "..");
const SRC = path.join(REPO, "msn-ai.js");
const HTML = path.join(REPO, "msn-ai.html");
const src = fs.readFileSync(SRC, "utf8");
const html = fs.readFileSync(HTML, "utf8");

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
    extractFn("getReasoningEffortFor"),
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
  app.serverIsKnownToRunOnCpu = function () {
    return false;
  };
  app.getEstimatedTokensPerSecond = function () {
    return 0;
  };
  app.notifyThinkingDisabled = function () {};
  app.showNotification = function () {};
  app.t = function () {
    return "";
  };
  return app;
}

console.log("\n=== E31.1: el nivel del chat manda sobre el general ===");
{
  const app = buildApp({ reasoningEffort: "medium" });

  check(
    "sin chat, se usa el ajuste general",
    app.getReasoningEffortFor("minimax-m3.1-flash:cloud") === "medium",
  );

  const chatIndividual = {
    isExpertRoom: false,
    model: "minimax-m3.1-flash:cloud",
    reasoningEffort: "low",
  };
  check(
    "el chat individual tiene su propio nivel",
    app.getReasoningEffortFor("minimax-m3.1-flash:cloud", chatIndividual) ===
      "low",
  );
  check(
    "otro chat (sin nivel propio) sigue con el general",
    app.getReasoningEffortFor("minimax-m3.1-flash:cloud", {
      isExpertRoom: false,
      model: "minimax-m3.1-flash:cloud",
    }) === "medium",
  );
  check(
    "un chat puede pedir explícitamente SIN nivel",
    app.getReasoningEffortFor("minimax-m3.1-flash:cloud", {
      isExpertRoom: false,
      model: "minimax-m3.1-flash:cloud",
      reasoningEffort: "",
    }) === "",
  );
}

console.log("\n=== E31.2: en la sala, cada participante tiene el suyo ===");
{
  const app = buildApp({ reasoningEffort: "medium" });
  const sala = {
    isExpertRoom: true,
    models: ["minimax-m3.1-flash:cloud", "qwen3.5:0.8b", "llama3.2:latest"],
    reasoningEffortByModel: {
      "minimax-m3.1-flash:cloud": "high",
      "qwen3.5:0.8b": "",
    },
  };

  check(
    "el primer participante usa su nivel",
    app.getReasoningEffortFor("minimax-m3.1-flash:cloud", sala) === "high",
  );
  check(
    "el segundo puede pedir sin nivel",
    app.getReasoningEffortFor("qwen3.5:0.8b", sala) === "",
  );
  check(
    "el tercero (sin nivel propio) hereda el general",
    app.getReasoningEffortFor("llama3.2:latest", sala) === "medium",
  );
  check(
    "un modelo que no esta en la sala hereda el general",
    app.getReasoningEffortFor("otro-modelo", sala) === "medium",
  );
}

console.log("\n=== E31.3: el nivel se aplica al think de cada uno ===");
{
  const app = buildApp({ reasoningEffort: "medium" });
  const sala = {
    isExpertRoom: true,
    models: ["minimax-m3.1-flash:cloud", "llama3.2:latest"],
    reasoningEffortByModel: { "minimax-m3.1-flash:cloud": "low" },
  };

  check(
    "el participante con nivel \"low\" pide \"low\"",
    app.getThinkOption("minimax-m3.1-flash:cloud", 4000, sala) === "low",
  );
  check(
    "el que hereda pide el general",
    app.getThinkOption("llama3.2:latest", 4000, sala) === undefined,
  );
  check(
    "un modelo sin razonamiento no recibe nada",
    app.getThinkOption("llama3.2:latest", 4000, sala) === undefined,
  );
}

console.log("\n=== E31.4: la interfaz ===");
{
  check(
    "el chat individual tiene su selector junto a los botones",
    html.includes('id="reasoning-effort-chat-select"'),
  );
  check(
    "la sala tiene su boton en la cabecera",
    html.includes('id="reasoning-effort-room-btn"'),
  );
  check(
    "y su panel por participante",
    html.includes('id="reasoning-effort-room-panel"') &&
      html.includes('id="reasoning-effort-room-list"'),
  );

  check(
    "la app actualiza los controles al abrir un chat",
    /updateReasoningEffortUI\(\)/.test(src),
  );
  check(
    "el selector del chat se oculta en una sala",
    /if \(!chat \|\| esSala\)/.test(src),
  );
  check(
    "y se oculta si el modelo no razona",
    /!this\.isThinkingModel\(modelo\)/.test(src),
  );
  check(
    "el panel informa de los modelos que no razonan",
    /chat\.reasoning_effort_not_supported/.test(src),
  );
  check(
    "el panel avisa de los que ignoran el nivel",
    /chat\.reasoning_effort_ignored_model/.test(src),
  );
  check(
    "el nivel del chat se guarda con el chat",
    /this\.saveChats\(\)/.test(src),
  );
}

console.log("\n=== E31.5: los 22 idiomas ===");
{
  const langDir = path.join(REPO, "lang");
  const claves = [
    "chat.reasoning_effort_inherit",
    "chat.reasoning_effort_none",
    "chat.reasoning_effort_not_supported",
    "chat.reasoning_effort_ignored_model",
    "chat.reasoning_effort_room_title",
    "chat.reasoning_effort_room_hint",
    "tooltips.reasoning_effort",
    "tooltips.reasoning_effort_room",
  ];
  const faltan = [];
  let idiomas = 0;
  for (const fichero of fs.readdirSync(langDir).sort()) {
    if (!fichero.endsWith(".json") || fichero === "index.json") continue;
    idiomas++;
    const datos = JSON.parse(
      fs.readFileSync(path.join(langDir, fichero), "utf8"),
    );
    for (const clave of claves) {
      const partes = clave.split(".");
      let valor = datos;
      for (const p of partes) {
        valor = valor && typeof valor === "object" ? valor[p] : undefined;
      }
      if (typeof valor !== "string") faltan.push(`${fichero}:${clave}`);
    }
  }
  check(
    `los ${idiomas} idiomas tienen las ${claves.length} claves`,
    faltan.length === 0,
    faltan.join(", "),
  );
}

console.log(
  `\n=== RESULTADO E31: ${passed} pruebas pasadas, ${failed} fallidas ===`,
);
process.exit(failed > 0 ? 1 : 0);

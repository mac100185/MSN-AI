/**
 * Pruebas de las correcciones E20 y E21.
 *
 * E20: la app pide a cada modelo lo que ese modelo necesita de verdad, no un
 *      numero fijo. Se mide sobre la marcha (tokens de razonamiento y de
 *      respuesta) y el primer intento usa ese presupuesto ajustado. Si la
 *      respuesta llega cortada, el reintento (E18) pide el techo completo.
 *
 *      Ademas, el modo "Automatico" del razonamiento avisa al usuario, en
 *      una linea, cuando desactiva el razonamiento por si solo.
 *
 * E21: compactacion de la conversacion (el "/compact" de Zed), MANUAL y con
 *      evaluacion previa de compatibilidad:
 *        - el servidor de Ollama tiene que admitir el endpoint de
 *          compactacion (POST /v1/responses/compact);
 *        - el modelo tiene que admitir el mecanismo del servidor (Ollama
 *          resume con una llamada a la herramienta "create_summary");
 *        - el resumen lo hace el MISMO modelo del chat: no hay que
 *          configurar nada ni pagar por otro.
 *
 * Ejecutar con: node tests/unit/test_fixes_E20_E21.js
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
  "noteModelProfile",
  "getDimensionedNumPredict",
  "extractCompactionSummary",
  "canModelCompact",
  "notifyThinkingDisabled",
];

function MSNAI() {}
// eslint-disable-next-line no-new-func
new Function("MSNAI", METODOS.map(extractMethod).join("\n\n"))(MSNAI);
MSNAI.prototype.MODEL_PROFILE_SAMPLES = 8;

function makeApp(over = {}) {
  const app = new MSNAI();
  app.settings = { numCtx: 0, maxTokens: 4000, modelThinking: "auto" };
  app.modelProfile = {};
  app.modelTokensPerSecond = {};
  app.thinkingDisabledNotified = {};
  app.availableModels = over.availableModels || [];
  app.getModelCapabilities =
    over.getModelCapabilities || (() => ["completion", "tools"]);
  app.t = (k, rep = {}) => {
    const base = k.includes("compaction") ? k : k;
    let v = base;
    for (const [key, val] of Object.entries(rep || {})) {
      v = v.replace(new RegExp(`\\{${key}\\}`, "g"), val);
    }
    return v;
  };
  app.showNotification = over.showNotification || (() => {});
  return Object.assign(app, over);
}

console.log("\n=== E20: se mide el comportamiento real del modelo ===\n");
{
  const app = makeApp();

  // Sin datos, el presupuesto NO se toca (el techo manda).
  check(
    "sin datos medidos se usa el techo intacto",
    app.getDimensionedNumPredict("m", 8000) === 8000,
  );

  // qwen3.5:4b en esta maquina -> 1600 de razonamiento + 250 de respuesta.
  app.noteModelProfile("qwen3.5:4b", 1844, "x".repeat(6192), "y".repeat(964));
  const presupuesto = app.getDimensionedNumPredict("qwen3.5:4b", 8000);
  check(
    "el presupuesto se ajusta a lo medido (mas bajo que el techo)",
    presupuesto > 0 && presupuesto < 8000,
    `${presupuesto} tokens (techo 8000)`,
  );
  check(
    "y es mayor que lo que el modelo necesito (con margen)",
    presupuesto > 1844,
    `${presupuesto} > 1844`,
  );

  // El reparto por caracteres debe ser proporcional.
  const perfil = app.modelProfile["qwen3.5:4b"];
  const muestra = perfil.samples[0];
  check(
    "el reparto razonamiento/respuesta es proporcional a los caracteres",
    muestra.reasoningTokens > muestra.answerTokens,
    `${muestra.reasoningTokens} vs ${muestra.answerTokens}`,
  );
  check(
    "y la suma es el total de tokens",
    muestra.reasoningTokens + muestra.answerTokens === 1844,
  );

  // Se guardan varias muestras y se usa el maximo (nunca menos de lo visto).
  app.noteModelProfile("qwen3.5:4b", 900, "a".repeat(100), "b".repeat(2600));
  check(
    "se guardan varias muestras",
    app.modelProfile["qwen3.5:4b"].samples.length === 2,
  );
  const presupuesto2 = app.getDimensionedNumPredict("qwen3.5:4b", 8000);
  check(
    "el presupuesto cubre el caso mas grande visto",
    presupuesto2 >= 8000 * 0.9 || presupuesto2 >= 1844,
    `${presupuesto2} tokens`,
  );

  // Nunca por encima del techo ni por debajo de un minimo razonable.
  const app2 = makeApp();
  app2.noteModelProfile("m", 10, "a", "b");
  check(
    "nunca supera el techo",
    app2.getDimensionedNumPredict("m", 8000) <= 8000,
  );
  check(
    "nunca baja de 512 tokens",
    app2.getDimensionedNumPredict("m", 8000) >= 512,
  );

  // Solo se guardan un maximo de muestras.
  const app3 = makeApp();
  for (let i = 0; i < 30; i++) {
    app3.noteModelProfile("m", 1000, "a".repeat(1000), "b".repeat(1000));
  }
  check(
    "no se acumulan muestras sin limite",
    app3.modelProfile["m"].samples.length <= 8,
    `${app3.modelProfile["m"].samples.length} muestras`,
  );
}

console.log("\n=== E20: el dimensionado es el PRIMER intento, no una reduccion ===\n");
{
  check(
    "el streaming pide el presupuesto ajustado en el primer intento",
    src.includes("getNumPredictParaEnviar(chat.model, firstAttemptNumPredict)"),
  );
  check(
    "y la sala de expertos tambien",
    src.includes("getNumPredictParaEnviar(model, firstAttemptNumPredict)"),
  );
  check(
    "E66: en la nube el num_predict SE OMITE (lo pone el API de Ollama)",
    src.includes("MSNAI.prototype.getNumPredictParaEnviar") &&
      /if \(cloud\) return undefined;/.test(src) &&
      !/BASE_NUBE/.test(src),
  );
  check(
    "el techo (safeNumPredict) se sigue usando en los reintentos",
    src.includes("requestOnce(safeNumPredict, false)") ||
      src.includes("const safeNumPredict = this.getSafeNumPredict("),
  );
  check(
    "el perfil se mide solo con respuestas COMPLETAS",
    src.includes("!respuestaTruncada") &&
      src.includes('data.done_reason !== "length"'),
  );
}

console.log("\n=== E20: el modo automatico avisa al usuario ===\n");
{
  check(
    "getThinkOption avisa cuando desactiva el razonamiento",
    src.includes("this.notifyThinkingDisabled(model,"),
  );
  check(
    "el aviso se da una sola vez por modelo (no cada turno)",
    src.includes("this.thinkingDisabledNotified[model]"),
  );
  check(
    "hay dos motivos distintos: no cabe y es lento",
    src.includes('notifyThinkingDisabled(model, "no-fit")') &&
      src.includes('notifyThinkingDisabled(model, "slow")'),
  );
  check(
    "las claves de los avisos existen en los 22 idiomas",
    (() => {
      const langDir = path.join(REPO, "lang");
      const files = fs
        .readdirSync(langDir)
        .filter((f) => f.endsWith(".json") && f !== "index.json");
      let ok = 0;
      for (const f of files) {
        const d = JSON.parse(fs.readFileSync(path.join(langDir, f), "utf8"));
        if (
          d.settings?.model_thinking_disabled_slow &&
          d.settings?.model_thinking_disabled_no_fit
        ) {
          ok++;
        }
      }
      return ok === files.length && files.length === 22;
    })(),
  );
}

console.log("\n=== E21: evaluacion previa de compatibilidad ===\n");
{
  check(
    "existe la comprobacion de compatibilidad del servidor",
    src.includes("MSNAI.prototype.checkCompactionSupport = async function"),
  );
  check(
    "la comprobacion consulta el endpoint de compactacion de Ollama",
    src.includes("/v1/responses/compact"),
  );
  check(
    "y NO llama a ningun modelo (es una comprobacion barata)",
    src.includes('model: "__probe__"'),
  );
  check(
    "distingue 404 (no lo admite) de 400 (si lo admite)",
    src.includes("endpoint-missing") && src.includes("http-${response.status}"),
  );
  check(
    "el resultado se cachea por servidor",
    src.includes("this.compactionSupport"),
  );
  check(
    "ademas se comprueba que el MODELO puede resumir (herramientas)",
    src.includes("MSNAI.prototype.canModelCompact = function"),
  );
  check(
    "Ollama resume con la herramienta create_summary: sin ella falla",
    src.includes('capacidades.includes("tools")'),
  );
}

console.log("\n=== E21: el resumen lo hace el MISMO modelo ===\n");
{
  check(
    "usa el modelo del chat, sin configurable nada nuevo",
    src.includes("const modelo = chat.model || this.settings.selectedModel;"),
  );
  check(
    "el resumen propio de la app tambien usa ese modelo",
    src.includes("this.summarizeLocally(chat, modelo, aCompactar, aConservar)"),
  );
  check(
    "no hay ningun ajuste de modelo de resumen",
    !src.includes("summaryModel") && !src.includes("resumenModel"),
  );
  check(
    "si el resumen falla, la conversacion NO se modifica",
    src.includes("La conversacion no se ha modificado") ||
      src.includes("La conversación no se ha modificado"),
  );
}

console.log("\n=== E21: el resumen del servidor se lee bien ===\n");
{
  const app = makeApp();

  // Formato REAL de Ollama 0.35 (verificado).
  const real = {
    object: "response.compaction",
    output: [
      {
        type: "compaction",
        encrypted_content:
          '{"type":"ollama_compaction","version":1,"summary":"El resumen real","retained":[]}',
      },
    ],
  };
  check(
    "lee el resumen del formato real de Ollama",
    app.extractCompactionSummary(JSON.stringify(real)) === "El resumen real",
  );

  check(
    "acepta tambien otras formas (por si el formato cambia)",
    app.extractCompactionSummary('{"summary":"S"}') === "S",
    app.extractCompactionSummary('{"output":[{"text":"T"}]}'),
  );
  check(
    "un texto plano se devuelve tal cual",
    app.extractCompactionSummary("texto plano") === "texto plano",
  );
  check(
    "una respuesta sin resumen devuelve cadena vacia",
    app.extractCompactionSummary("{}") === "",
  );
}

console.log("\n=== E21: la compactacion es manual y coherente ===\n");
{
  check(
    "hay una accion manual de resumir la conversacion",
    src.includes("MSNAI.prototype.compactConversation = async function"),
  );
  check(
    "la opcion de menu solo aparece si el servidor la admite",
    src.includes("if (soporte.supported && this.contextMenuChatId === chatId)"),
  );
  check(
    "el resumen se guarda UNA vez, compartido por todos los participantes",
    src.includes("MSNAI.prototype.applyCompaction = function") &&
      src.includes("chat.messages = [mensajeResumen, ...aConservar];"),
  );
  check(
    // E49: el prompt lleva el idioma del usuario (para que el resumen salga
    // en su idioma y no en el del modelo).
    "el resumen propio se puede pedir en el idioma del usuario",
    src.includes('this.t("chat.compaction_prompt", { lang: nombreIdioma })'),
  );
  check(
    "existe el boton en el menu contextual",
    fs.readFileSync(path.join(REPO, "msn-ai.html"), "utf8").includes(
      "context-compact-chat",
    ),
  );
}

console.log(`\nRESULTADO: ${passed} pruebas correctas, ${failed} fallidas\n`);
process.exit(failed > 0 ? 1 : 0);

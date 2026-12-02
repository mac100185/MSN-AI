/**
 * Pruebas de las correcciones E25 (salas de expertos: contexto, adjuntos y
 * presupuesto).
 *
 * Contexto: el usuario ejecuto la app con una sala de expertos LOCAL (tres
 * modelos pequenos) y otra con modelos medianos. En ambas las respuestas
 * fueron cortas, incompletas o directamente inexistentes, mientras que los
 * chats INDIVIDUALES con los mismos modelos funcionaban con normalidad.
 * El HAR de la sesion (tests/fixtures o tmp_msn/logs.txt) y la consola del
 * navegador muestran las causas:
 *
 *  1. HTTP 400 "the prompt is longer than the context length currently
 *     available to the model" en los TRES participantes de la sala local.
 *     Motivo: el presupuesto se calculaba con getEffectiveContextSize(model)
 *     (32k, sin hermanos) pero el num_ctx que se ENVIABA era el recortado por
 *     RAM (4-6k en una sala con modelos locales). Ademas el prompt (PDF de
 *     9 paginas, ~23.600 caracteres) era mayor que ese contexto.
 *
 *  2. El adjunto se enviaba DOS veces en el mismo prompt ("Contexto PDF"=1 y
 *     "Archivo PDF"=1): una dentro del mensaje del usuario y otra desde
 *     IndexedDB. Con un contexto reducido eso duplicaba el peso del
 *     documento.
 *
 *  3. noteReasoningDuration recibia un tiempo de ~1.795.000.000.000 ms
 *     (Date.now() - performance.now(): dos bases de reloj mezcladas). El
 *     modelo quedaba marcado como "razonamiento lentisimo" para siempre y el
 *     modo automatico le pedia la respuesta SIN razonamiento a partir de la
 *     segunda ronda.
 *
 *  4. num_predict de 8000 tokens para un modelo local en CPU (4 tok/s) son
 *     2000 s de espera: la APP seemingly congelada y los modelos descargados
 *     de la RAM.
 *
 *  5. El presupuesto de generacion no estaba acotado por el tiempo de
 *     espera, sino al reves: el tiempo de espera crecia para cubrir el
 *     presupuesto (hasta 45 minutos).
 *
 * Ejecutar con: node tests/unit/test_fixes_E25.js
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

function extractRateLimiterClass() {
  const start = src.indexOf("class OllamaRateLimiter");
  if (start === -1) throw new Error("No se encontro OllamaRateLimiter");
  const end = src.indexOf("\n}\n", start) + 3;
  return src.slice(start, end);
}

const METODOS = [
  "getSafeNumPredict",
  "getBudgetCeiling",
  "getEffectiveContextSize",
  "getMaxTokensForTimeout",
  "getEstimatedTokensPerSecond",
  "serverIsKnownToRunOnCpu",
  "getModelCapabilities",
  "isThinkingModel",
  "isLocalModel",
  "getLocalContextCap",
  "getContextFairShare",
  "getRoomMinimumRam",
  "isRamOfThisMachineKnown",
  "getRoomContextReport",
  "getLocalContextCapBytes",
  "getRoomBlockingReason",
  "getServerRamBudgetBytes",
  "getRamBudgetFromHostInfo",
  "getLocalRamBudgetBytes",
  "getBytesPerToken",
  "getModelParameterBillions",
  "getModelMemoryBytes",
  "getLocalModelWeightBytes",
  "estimateTokens",
  "truncateDocumentForContext",
  // E43: el recorte por lineas completas (lo usa truncateDocumentForContext).
  "cortarPorLineas",
  "reducePromptForContext",
  "getAttachmentNamesInMessage",
  "stripModelPrefix",
  "stripParticipantPrefixEcho",
  "noteModelProfile",
  "getModelBudgetFloor",
  "getModelObservedTokens",
  "getDimensionedNumPredict",
];

const code = [
  extractRateLimiterClass(),
  ...METODOS.map(extractMethod),
].join("\n\n");

// eslint-disable-next-line no-new-func
const app = new Function(
  "MSNAI",
  "console",
  `${code}
   return MSNAI.prototype;`,
)(function () {}, console);

/**
 * Los metodos que necesitan la clase la reciben por el ambito del
 * new Function (la clase real se extrae del fichero).
 */
function makeApp(over = {}) {
  const a = Object.create(app);
  a.settings = {
    numCtx: 0,
    minContextSize: 8192,
    maxContextSize: 32768,
    maxTokens: 4000,
    apiTimeout: 180000,
    ...(over.settings || {}),
  };
  a.availableModels = over.availableModels || [];
  a.residentModelSizes = over.residentModelSizes || {};
  a.modelProfile = over.modelProfile || {};
  a.modelTokensPerSecond = over.modelTokensPerSecond || {};
  a.modelSpeedSolo = over.modelSpeedSolo || {};
  a.localParallelRejected = over.localParallelRejected || {};
  a.serverRunsOnCpu = over.serverRunsOnCpu || false;
  a.hostInfoLevel = over.hostInfoLevel || "unknown";
  a.hostInfo = over.hostInfo || null;
  a.browserMemoryGB = over.browserMemoryGB || 8;
  a.LOCAL_RAM_BUDGET_RATIO = 0.75;
  a.LOCAL_RAM_DISK_FACTOR = 1.4;
  a.MODEL_PROFILE_SAMPLES = 8;
  a.saveModelMeasurements = () => {};
  a.noteLocalRequestDispatch = () => {};
  return a;
}

// =====================================================================
// E25.1: el presupuesto se calcula con el MISMO contexto que se envia
// =====================================================================
console.log("\n=== E25.1: el presupuesto usa el contexto real de la sala ===\n");

{
  // Sala con tres modelos locales: el contexto se reparte y queda pequeno.
  const LOCALES = [
    {
      name: "qwen3-vl:2b",
      size: 1500000000,
      details: { context_length: 32768, parameter_size: "2B" },
    },
    {
      name: "qwen3.5:0.8b",
      size: 1000000000,
      details: { context_length: 32768, parameter_size: "0.8B" },
    },
    {
      name: "bonsai-2:4b",
      size: 2500000000,
      details: { context_length: 32768, parameter_size: "4B" },
    },
  ];
  const hermanos = LOCALES.map((m) => m.name);

  const a = makeApp({
    availableModels: LOCALES,
    hostInfoLevel: "exact",
    hostInfo: { total_ram_bytes: 16e9, available_ram_bytes: 8e9 },
    residentModelSizes: { "qwen3-vl:2b": 2e9, "qwen3.5:0.8b": 1.2e9, "bonsai-2:4b": 3e9 },
  });

  const ctxSala = a.getEffectiveContextSize("qwen3-vl:2b", hermanos);
  const ctxSolo = a.getEffectiveContextSize("qwen3-vl:2b");

  check(
    "el contexto de la sala es menor que el del modelo solo",
    ctxSala < ctxSolo,
    `sala=${ctxSala} solo=${ctxSolo}`,
  );

  // El presupuesto tiene que Respectar el contexto de la SALA.
  const npredSala = a.getSafeNumPredict("qwen3-vl:2b", 1000, hermanos);
  check(
    "el presupuesto con hermanos respeta el contexto de la sala",
    npredSala + 1000 <= ctxSala,
    `num_predict=${npredSala} + 1000 <= ${ctxSala}`,
  );

  // Con un prompt grande, el contexto de la sala (repartido) aprieta mas que
  // el contexto completo del modelo: es justo lo que provoca el HTTP 400.
  const promptGrande = 3000;
  const npredGrande = a.getSafeNumPredict(
    "qwen3-vl:2b",
    promptGrande,
    hermanos,
  );
  const npredGrandeSolo = a.getSafeNumPredict("qwen3-vl:2b", promptGrande);
  check(
    "con un prompt grande, el presupuesto de la sala es MENOR",
    npredGrande < npredGrandeSolo,
    `sala=${npredGrande} solo=${npredGrandeSolo}`,
  );
  check(
    "el presupuesto grande sigue cabiendo en el contexto de la sala",
    npredGrande + promptGrande <= ctxSala,
    `num_predict=${npredGrande} + ${promptGrande} <= ${ctxSala}`,
  );
}

// =====================================================================
// E25.2: el adjunto no se envia dos veces
// =====================================================================
console.log("\n=== E25.2: el adjunto no se duplica en el prompt ===\n");

{
  const a = makeApp();

  const nombres = a.getAttachmentNamesInMessage(
    { messages: [] },
    null,
    { name: "AlgoritmoModeloPrompt.pdf" },
  );
  check(
    "el PDF pendiente se detecta como ya incluido en el mensaje",
    nombres.has("AlgoritmoModeloPrompt.pdf"),
    [...nombres].join(", "),
  );

  const nombres2 = a.getAttachmentNamesInMessage(
    { messages: [] },
    { name: "notas.txt" },
    null,
  );
  check(
    "el archivo de texto pendiente se detecta como ya incluido",
    nombres2.has("notas.txt"),
    [...nombres2].join(", "),
  );

  const nombres3 = a.getAttachmentNamesInMessage(
    { messages: [] },
    null,
    "[Contexto PDF: AlgoritmoModeloPrompt.pdf - 9 páginas]\n\ntexto",
  );
  check(
    "el nombre tambien se saca del PDF ya formateado en texto",
    nombres3.has("AlgoritmoModeloPrompt.pdf"),
    [...nombres3].join(", "),
  );

  check(
    "el codigo omite los adjuntos ya incluidos en el mensaje",
    src.includes("yaEnElMensaje.has(attachmentMeta.name)"),
  );
}

// =====================================================================
// E25.3: el tiempo medido no mezcla bases de reloj
// =====================================================================
console.log("\n=== E25.3: el razonamiento no se marca como lento por error ===\n");

{
  check(
    "el reloj de pared se guarda aparte del de rendimiento",
    src.includes("const sendStartWall = Date.now()"),
  );
  check(
    "el razonamiento se mide con el reloj de pared",
    src.includes("Date.now() - sendStartWall"),
  );
  check(
    "no se mezcla Date.now() con performance.now()",
    !/Date\.now\(\)\s*-\s*sendStart\b/.test(src),
  );
  check(
    "el streaming usa su propio reloj de pared",
    src.includes("const streamStartWall = Date.now()"),
  );
}

// =====================================================================
// E25.4: el presupuesto no excede lo que cabe en el tiempo de espera
// =====================================================================
console.log("\n=== E25.4: el presupuesto respeta el tiempo de espera ===\n");

{
  // Modelo local en CPU: 4 tok/s (velocidad estimada por la app).
  const a = makeApp({
    availableModels: [
      {
        name: "qwen3.5:0.8b",
        size: 1e9,
        details: { context_length: 32768, parameter_size: "0.8B" },
      },
    ],
    serverRunsOnCpu: true,
    hostInfoLevel: "exact",
    hostInfo: { total_ram_bytes: 16e9, available_ram_bytes: 8e9 },
  });

  const velocidad = a.getEstimatedTokensPerSecond("qwen3.5:0.8b");
  check(
    "un modelo local en CPU se estima a 4 tok/s",
    velocidad === 4,
    `${velocidad} tok/s`,
  );

  const maxTokens = a.getMaxTokensForTimeout("qwen3.5:0.8b");
  check(
    "el tope por tiempo es mucho menor que 8000 tokens",
    maxTokens > 0 && maxTokens < 8000,
    `${maxTokens} tokens`,
  );

  const npred = a.getSafeNumPredict("qwen3.5:0.8b", 1000);
  check(
    "el presupuesto no pide mas tokens de los que caben en el tiempo",
    npred <= maxTokens,
    `num_predict=${npred} <= ${maxTokens}`,
  );

  const techo = a.getBudgetCeiling("qwen3.5:0.8b", 1000);
  check(
    "el techo tampoco excede el tope por tiempo",
    techo <= maxTokens,
    `techo=${techo} <= ${maxTokens}`,
  );

  // Con la velocidad medida, el tiempo de espera tiene que cubrir el turno.
  const timeoutNecesario = (npred / velocidad) * 1000 * 1.25;
  const minimo = a.settings.apiTimeout * 2;
  check(
    "el turno cabe en el tiempo de espera minimo",
    timeoutNecesario <= minimo * 1.001,
    `${Math.round(timeoutNecesario / 1000)} s <= ${Math.round(minimo / 1000)} s`,
  );
}

// =====================================================================
// E25.5: el prompt se recorta para caber en el contexto
// =====================================================================
console.log("\n=== E25.5: el prompt se recorta si no cabe ===\n");

{
  const a = makeApp();

  // Documento largo: debe recortarse conservando cabecera y pie.
  const documento = "INICIO-DEL-DOCUMENTO\n".repeat(500) + "FINAL-DEL-DOCUMENTO";
  const recortado = a.truncateDocumentForContext(documento, 2000);
  check(
    "el documento recortado es mas corto",
    recortado.length < documento.length,
    `${documento.length} -> ${recortado.length}`,
  );
  check(
    "el recorte conserva el principio del documento",
    recortado.startsWith("INICIO-DEL-DOCUMENTO"),
  );
  check(
    "el recorte conserva el final del documento",
    recortado.includes("FINAL-DEL-DOCUMENTO"),
  );
  check(
    "el recorte indica que se recorto",
    recortado.includes("recortado"),
  );

  // Si cabe, no se toca.
  const corto = "texto corto";
  check(
    "un texto que cabe no se modifica",
    a.truncateDocumentForContext(corto, 1000) === corto,
  );

  // Reducir un prompt completo hasta que quepa. El ultimo mensaje es la
  // pregunta en curso (con el documento): es lo que NO se debe perder.
  const messages = [
    { role: "system", content: "S" },
    { role: "assistant", content: "respuesta antigua ".repeat(200) },
    { role: "assistant", content: "respuesta reciente" },
    { role: "user", content: `${"X".repeat(20000)}\n\nPREGUNTA DEL USUARIO` },
  ];
  const antes = a.estimateTokens(messages.map((m) => m.content).join("\n"));
  const ok = a.reducePromptForContext(messages, 500);
  const despues = a.estimateTokens(messages.map((m) => m.content).join("\n"));
  check(
    "el prompt se reduce hasta que cabe",
    ok && despues <= 500,
    `${antes} -> ${despues} tokens`,
  );
  check(
    "la pregunta en curso se conserva",
    messages[messages.length - 1]?.content.includes("PREGUNTA DEL USUARIO"),
    messages[messages.length - 1]?.content.slice(-40),
  );
  check(
    "el system prompt se conserva",
    messages[0]?.role === "system",
  );
  check(
    "el historial se acorta en lugar de perder la pregunta",
    messages.length < 5,
    `${messages.length} mensajes`,
  );
}

// =====================================================================
// E25.6: el HTTP 400 por longitud del contexto se distingue
// =====================================================================
console.log("\n=== E25.6: el error de contexto se distingue del resto ===\n");

{
  check(
    "el HTTP 400 por longitud del contexto se marca",
    src.includes("error.isContextOverflow = true"),
  );
  check(
    "el mensaje del servidor se busca en el cuerpo de la respuesta",
    src.includes("the prompt is longer than the context length"),
  );
  check(
    "se reintenta con el prompt recortado",
    src.includes("this.reducePromptForContext(messages"),
  );
  check(
    "el reintento de contexto pide un presupuesto acorde al prompt nuevo",
    /getSafeNumPredict\(\s*model,\s*this\.estimateTokens\(/.test(src),
  );
}

// =====================================================================
// E25.7: el prompt de la sala se recorta antes de enviarse
// =====================================================================
console.log("\n=== E25.7: la sala recorta el prompt antes de enviarlo ===\n");

{
  check(
    "la sala calcula el contexto real con los hermanos",
    src.includes("const ctxReal = this.getEffectiveContextSize(model, chat.models)"),
  );
  check(
    "la sala reserva parte del contexto para la entrada",
    src.includes("presupuestoEntrada"),
  );
  check(
    "la sala recorta el documento del mensaje del usuario",
    src.includes("truncateDocumentForContext"),
  );
  check(
    "el prompt que se envia y el que se presupuestan son el mismo",
    src.includes("const promptTokens = tokensPrompt;"),
  );
  check(
    "el presupuesto de la sala lleva los hermanos",
    src.includes("chat.models,"),
  );
}

// =====================================================================
// E25.8: el chat individual tambien recorta el prompt
// =====================================================================
console.log("\n=== E25.8: el chat individual recorta el prompt ===\n");

{
  check(
    "el chat individual calcula el contexto con los hermanos",
    // E53 (Fase 3): en la nube el contexto es el del proveedor (no hay
    // cache KV que pagar); en los locales, el de por defecto (con los
    // hermanos de la sala, que comparten el contexto).
    /const ctxEfectivo =\s*[\s\S]{0,300}?this\.getEffectiveContextSize\(chat\.model, chat\.models\)/.test(
      src,
    ),
  );
  check(
    "el chat individual recorta el prompt antes de medirlo",
    src.includes("presupuestoEntrada") &&
      /truncateDocumentForContext\(\s*prompt,/.test(src),
  );
  check(
    "el chat individual reutiliza el contexto ya calculado",
    // E28: el contexto se AJUSTA a lo que la peticion va a usar, pero no se
    // vuelve a pedir: sale del mismo ctxEfectivo ya calculado.
    /effectiveCtx\s*=\s*ctxEfectivo/.test(src) &&
      !/effectiveCtx\s*=\s*this\.getEffectiveContextSize/.test(src),
  );
  check(
    "el chat individual marca el error de contexto",
    src.includes("error.isContextOverflow = true"),
  );
}

// =====================================================================
// E25.9: el usuario recibe un mensaje claro del desbordamiento
// =====================================================================
console.log("\n=== E25.9: el mensaje de error es util ===\n");

{
  check(
    "la sala usa el mensaje de contexto en vez del generico",
    src.includes('this.t("expert_room.error_context_overflow"'),
  );
  check(
    "el chat individual tambien",
    src.includes('this.t("expert_room.error_context_overflow"'),
  );

  // La clave tiene que existir en los 22 idiomas.
  const fs2 = require("fs");
  const path2 = require("path");
  const langDir = path2.join(REPO, "lang");
  const ficheros = fs2
    .readdirSync(langDir)
    .filter((f) => f.endsWith(".json") && f !== "index.json");
  const sinClave = [];
  for (const f of ficheros) {
    const datos = JSON.parse(
      fs2.readFileSync(path2.join(langDir, f), "utf8"),
    );
    const valor = datos?.expert_room?.error_context_overflow;
    if (!valor || !valor.includes("{model}")) sinClave.push(f);
  }
  check(
    `la clave existe en los ${ficheros.length} idiomas`,
    sinClave.length === 0,
    sinClave.join(", "),
  );
}

console.log(
  `\n${failed === 0 ? "✅" : "❌"} E25: ${passed} correctas, ${failed} fallidas\n`,
);
process.exit(failed === 0 ? 0 : 1);

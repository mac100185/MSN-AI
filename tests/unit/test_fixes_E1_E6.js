/**
 * Pruebas de las correcciones E1-E6 (errores detectados en la sala grupal).
 *
 * E1: contexto adaptativo al modelo (num_ctx) + num_predict seguro
 * E2: el modelo no se re-presenta (fin de la duplicacion)
 * E3: el prefijo [modelo]: se elimina del contenido
 * E4: los idiomas se cargan desde lang/index.json (sin 404 masivos)
 * E5: el campo thinking del modelo se conserva y se muestra
 * E6: el nombre deformado del modelo no llega a la UI
 *
 * Ejecutar con: node tests/unit/test_fixes_E1_E6.js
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

// --- Extraer los metodos que necesitamos del fichero real -----------------
function extractMethod(name) {
  const marker = `MSNAI.prototype.${name} = function (`;
  const i = src.indexOf(marker);
  if (i === -1) throw new Error(`No se encontro ${name}`);
  const j = src.indexOf("{", i);
  let depth = 0;
  let k = j;
  while (k < src.length) {
    if (src[k] === "{") depth++;
    else if (src[k] === "}") {
      depth--;
      if (depth === 0) break;
    }
    k++;
  }
  return src.slice(i, k + 1);
}

const methods = ["getEffectiveContextSize", "getSafeNumPredict", "estimateTokens",
  "stripModelPrefix", "normalizeModelName", "isSameModelName", "levenshtein",
  "getModelCapabilities", "isThinkingModel",
  // E17: getEffectiveContextSize consulta el tope de contexto por RAM.
  "getLocalContextCap", "getLocalRamBudgetBytes", "getModelMemoryBytes",
  "getEstimatedTokensPerSecond", "canReasoningFit"];
const code = methods.map(extractMethod).join("\n\n");
function MSNAI() {}
// eslint-disable-next-line no-new-func
new Function("MSNAI", code)(MSNAI);

function makeApp(settings = {}, models = []) {
  const app = {
    settings: {
      numCtx: 0,
      minContextSize: 8192,
      maxContextSize: 32768,
      maxTokens: 4000,
      ...settings,
    },
    availableModels: models,
    t: (k) => (k === "chat.ai_thinking" ? "IA está pensando..." : k),
    // E17: getEffectiveContextSize solo aplica el tope por RAM a los modelos
    // LOCALES. En estas pruebas todos los modelos se consideran cloud.
    isLocalModel: () => false,
    serverRunsOnCpu: false,
    modelTokensPerSecond: {},
    hostInfoLevel: "unknown",
    hostInfo: null,
  };
  // Enlazar los metodos reales extraidos del fichero.
  for (const name of methods) {
    app[name] = MSNAI.prototype[name].bind(app);
  }
  return app;
}

// =======================================================================
console.log("\n=== E1: contexto adaptativo al modelo ===");
// =======================================================================
{
  const app = makeApp({}, [
    { name: "minimax-m3.1-flash:cloud", details: { context_length: 1000000 } },
    { name: "llama3.2:latest", details: { context_length: 131072 } },
    { name: "modelo-desconocido", details: {} },
  ]);

  check(
    "Usa el contexto real del modelo cloud (1M -> acotado a 32768)",
    app.getEffectiveContextSize("minimax-m3.1-flash:cloud") === 32768,
    `ctx=${app.getEffectiveContextSize("minimax-m3.1-flash:cloud")}`,
  );
  check(
    "Usa el contexto real del modelo local (131072 -> acotado a 32768)",
    app.getEffectiveContextSize("llama3.2:latest") === 32768,
    `ctx=${app.getEffectiveContextSize("llama3.2:latest")}`,
  );
  check(
    "Modelo desconocido -> minimo garantizado (8192)",
    app.getEffectiveContextSize("modelo-desconocido") === 8192,
    `ctx=${app.getEffectiveContextSize("modelo-desconocido")}`,
  );

  // Con el valor antiguo (4096) la sala se truncaba. Verificamos que ya no.
  const appManual = makeApp({ numCtx: 4096 }, []);
  check(
    "Un valor manual del usuario se respeta",
    appManual.getEffectiveContextSize("llama3.2:latest") === 4096,
  );

  // num_predict seguro: el system prompt de las salas ~1750 tokens.
  const app2 = makeApp({}, [
    { name: "minimax-m3.1-flash:cloud", details: { context_length: 1000000 } },
  ]);
  const promptTok = app2.estimateTokens(
    "x".repeat(1750 * 3.4), // ~1750 tokens de system prompt
  );
  const np = app2.getSafeNumPredict("minimax-m3.1-flash:cloud", promptTok);
  const ctx = app2.getEffectiveContextSize("minimax-m3.1-flash:cloud");
  check(
    `num_predict + prompt <= num_ctx (${np} + ${promptTok} <= ${ctx})`,
    np + promptTok <= ctx,
    `suma=${np + promptTok} ctx=${ctx}`,
  );
  check(
    "num_predict no baja de 256 (siempre deja margen util)",
    np >= 256,
    `np=${np}`,
  );
  check(
    "Con el contexto automatico ya NO hay truncamiento (E1 resuelto)",
    ctx >= 8192 && promptTok + np <= ctx,
  );

  // Contexto automatico vs el antiguo 4096
  const appOld = makeApp({ numCtx: 4096 }, []);
  const npOld = appOld.getSafeNumPredict("llama3.2:latest", promptTok);
  check(
    "El contexto automatico da MAS margen que el 4096 fijo",
    ctx > 4096 && np > npOld,
    `auto=${np} vs fijo=${npOld}`,
  );
}

// =======================================================================
console.log("\n=== E3 / E6: limpieza del prefijo de auto-identificación ===");
// =======================================================================
{
  const app = makeApp();

  const c1 = app.stripModelPrefix(
    "[minimax-m3.1-flash:cloud]: - Contexto grupal confirmado. Hola equipo",
    "minimax-m3.1-flash:cloud",
  );
  check(
    "Elimina el prefijo con el nombre exacto",
    c1 === "Hola equipo",
    `resultado=${JSON.stringify(c1)}`,
  );

  const c2 = app.stripModelPrefix(
    "[llama3.2:latest] - Contexto grupal confirmado\n\nEl arte barroco es...",
    "llama3.2:latest",
  );
  check(
    "Elimina el prefijo con guion (sin dos puntos)",
    !c2.startsWith("[") && !c2.includes("Contexto grupal confirmado"),
    `resultado=${JSON.stringify(c2.slice(0, 40))}`,
  );

  // E6: el modelo se deformo el nombre
  const c3 = app.stripModelPrefix(
    "[lamina3.2:latest] - Contexto grupal confirmado\n\nRespuesta",
    "llama3.2:latest",
  );
  check(
    "E6: elimina un prefijo con el nombre deformado (lamina3.2)",
    !c3.includes("lamina3.2"),
    `resultado=${JSON.stringify(c3.slice(0, 40))}`,
  );

  // No debe tocar prefijo de OTRO modelo
  const c4 = app.stripModelPrefix(
    "[otro-modelo:cloud]: Hola",
    "minimax-m3.1-flash:cloud",
  );
  check(
    "NO elimina el prefijo de otro modelo",
    c4.includes("otro-modelo"),
    `resultado=${JSON.stringify(c4)}`,
  );

  // Contenido normal intacto
  const c5 = app.stripModelPrefix(
    "El arte barroco es una corriente artística.",
    "minimax-m3.1-flash:cloud",
  );
  check(
    "Un contenido sin prefijo queda intacto",
    c5 === "El arte barroco es una corriente artística.",
  );

  // Prefijo sin la frase de confirmacion
  const c6 = app.stripModelPrefix(
    "[minimax-m3.1-flash:cloud]: Respuesta directa",
    "minimax-m3.1-flash:cloud",
  );
  check(
    "Elimina el prefijo aunque no haya frase de confirmacion",
    c6 === "Respuesta directa",
    `resultado=${JSON.stringify(c6)}`,
  );
}

// =======================================================================
console.log("\n=== E2: el modelo no se re-presenta ===");
// =======================================================================
{
  // El historial que recibe el modelo ya NO lleva prefijo (porque se limpia
  // al almacenar), asi que el modelo no ve su propia firma y no re-emite.
  const app2 = makeApp();
  const stored = app2.stripModelPrefix(
    "[minimax-m3.1-flash:cloud]: - Contexto grupal confirmado. Primera respuesta",
    "minimax-m3.1-flash:cloud",
  );
  check(
    "El contenido almacenado no contiene el prefijo (el modelo no lo ve)",
    !stored.includes("[minimax"),
    `almacenado=${JSON.stringify(stored)}`,
  );
  check(
    "El contenido almacenado no contiene la frase de confirmacion",
    !stored.includes("Contexto grupal confirmado"),
  );
  const occurrences = (stored.match(/Contexto grupal confirmado/g) || []).length;
  check(
    "Cero ocurrencias de auto-confirmacion en el historial (E2 resuelto)",
    occurrences === 0,
    `ocurrencias=${occurrences}`,
  );
}

// =======================================================================
console.log("\n=== E4: indice de idiomas (sin 404 masivos) ===");
// =======================================================================
{
  const indexPath = path.join(REPO, "lang", "index.json");
  check("Existe lang/index.json", fs.existsSync(indexPath));
  if (fs.existsSync(indexPath)) {
    const index = JSON.parse(fs.readFileSync(indexPath, "utf8"));
    check(
      "El indice lista los 22 idiomas reales",
      Array.isArray(index.languages) && index.languages.length === 22,
      `listados=${index.languages?.length}`,
    );
    const real = fs
      .readdirSync(path.join(REPO, "lang"))
      .filter((f) => f.endsWith(".json") && f !== "index.json")
      .map((f) => f.replace(".json", ""));
    const faltan = real.filter((c) => !index.languages.includes(c));
    const sobran = index.languages.filter((c) => !real.includes(c));
    check(
      "El indice coincide con los ficheros reales",
      faltan.length === 0 && sobran.length === 0,
      `faltan=${faltan.join(",")} sobran=${sobran.join(",")}`,
    );
  }
  check(
    "loadLanguages consulta lang/index.json",
    src.includes('fetch("lang/index.json")'),
  );
  check(
    "Ya no se itera sobre una lista de 183 codigos en el metodo",
    !/const commonLanguages = \[\s*"aa"/.test(src),
  );
  check(
    "Existe la lista de reserva como constante de clase",
    src.includes("static FALLBACK_LANGUAGE_CODES"),
  );
}

// =======================================================================
console.log("\n=== E5: el campo thinking del modelo se conserva ===");
// =======================================================================
{
  check(
    "sendToAIWithoutStreaming devuelve { content, thinking }",
    // E37/E38: el objeto devuelto tiene mas campos (adjuntosEnviados) y el
    // contenido se llama "contenidoFinal", asi que se comprueba el contrato
    // (que devuelve content y thinking) y no el formato exacto de una linea.
    /return \{\s*content: contenidoFinal,\s*thinking/.test(src),
  );
  check(
    "Se lee data.message?.thinking",
    src.includes("data.message?.thinking"),
  );
  check(
    "La sala guarda el razonamiento en un campo propio",
    src.includes("aiMessage.thinking = thinking;"),
  );
  check(
    "La sala ya NO mete el HTML del razonamiento dentro del contenido",
    !src.includes('<details><summary>🤔 ${this.t("chat.ai_thinking")'),
  );
  check(
    "El razonamiento se construye como elemento del DOM (plegable)",
    src.includes("MSNAI.prototype.buildThinkingDetails = function"),
  );
  check(
    "El bloque se inserta antes del contenido del mensaje",
    src.includes("MSNAI.prototype.attachThinkingBlock = function"),
  );
  check(
    "El chat normal construye el bloque como elemento del DOM (nunca HTML en el contenido)",
    src.includes("MSNAI.prototype.buildThinkingDetails = function"),
  );
  check(
    "El texto del razonamiento se inserta con textContent (no se interpreta como HTML)",
    src.includes("body.textContent = text;"),
  );
}

// =======================================================================
console.log("\n=== I: el razonamiento se puede plegar ===");
// =======================================================================
{
  check(
    "El sanitizador permite <details> y <summary>",
    /ALLOWED_TAGS:\s*\[[\s\S]*?"details",[\s\S]*?"summary",/.test(src),
  );
  check(
    "El bloque de razonamiento tiene estilo propio",
    src.includes("thinking-block"),
  );
}

// =======================================================================
console.log("\n=== J: el tiempo de espera se adapta al modelo ===");
// =======================================================================
{
  check(
    "Se detecta la capability 'thinking'",
    src.includes("MSNAI.prototype.isThinkingModel = function"),
  );
  check(
    "El timeout depende del modelo",
    src.includes("MSNAI.prototype.getTimeoutMsForModel = function"),
  );
  check(
    "Cada intento de peticion tiene su propia ventana de timeout",
    src.includes("let timeoutSignal = null;"),
  );
  check(
    "El timeout se crea dentro de cada intento",
    // E53 (Fase 3): la lectura del stream va dentro del slot del limiter,
    // asi que el bloque entre `requestOnce` y el timeout es mas largo.
    /const requestOnce = async \(numPredict[^)]*\) => \{[\s\S]{0,4000}?timeoutSignal = AbortSignal\.timeout\(/.test(
      src,
    ),
  );
  check(
    "El timeout NO se crea antes de encolar (la espera en cola no lo consume)",
    /const requestOnce = async \(numPredict[^)]*\) => \{[\s\S]{0,400}?AbortSignal\.timeout/.test(
      src,
    ) === false,
  );
}

// =======================================================================
console.log("\n=== K: el modelo no se autoatribuye la voz de otro ===");
// =======================================================================
{
  check(
    "Existe el saneado de prefijos de otros participantes",
    src.includes("MSNAI.prototype.stripParticipantPrefixEcho = function"),
  );
  check(
    "Se aplica a la respuesta de la sala",
    src.includes("this.stripParticipantPrefixEcho("),
  );
}

// =======================================================================
console.log("\n=== Integracion: migracion de ajustes ===");
// =======================================================================
{
  check(
    "numCtx por defecto = 0 (automatico)",
    /numCtx: 0,/.test(src),
  );
  check(
    "Existe migracion del 4096 guardado a automatico",
    src.includes("savedSettings.numCtx === 4096"),
  );
  check(
    "El input HTML acepta 0 como valor automatico",
    /id="num-ctx-input"[\s\S]{0,300}min="0"/.test(
      fs.readFileSync(path.join(REPO, "msn-ai.html"), "utf8"),
    ),
  );
}

console.log("\n" + "=".repeat(56));
console.log(`RESULTADO: ${passed} correctos, ${failed} fallidos`);
console.log("=".repeat(56));
process.exit(failed === 0 ? 0 : 1);

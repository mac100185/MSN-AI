/**
 * Pruebas de las correcciones E23 (matematicas, respuestas cortadas y el
 * carril local).
 *
 * Contexto: en las pruebas reales de esta maquina (MacBook Pro Intel i9,
 * 16 GB, Ollama 0.40.17 en CPU) se vio lo siguiente:
 *
 *  1. En las salas de expertos el markdown NO se renderizaba: las formulas
 *     se veian en crudo ("$\rightarrow$"). marked v12 no entiende LaTeX y no
 *     hay KaTeX ni MathJax en el proyecto.
 *
 *  2. Las respuestas se cortaban SIEMPRE en el primer intento. En el HAR se
 *     veia el patron: num_predict 8000 -> respuesta cortada, y luego un
 *     reintento con 24000 -> respuesta completa. Es decir, la peticion se
 *     pagaba DOS veces en cada ronda.
 *
 *  3. El carril local estaba limitado a UNA peticion en vuelo (limite de E22)
 *     y las salas se encolaban. La medicion dio lo contrario: con un
 *     contexto adecuado, tres modelos locales en PARALELO terminan antes que
 *     de uno en uno (19 s frente a 23 s). Lo que hundia el equipo era pedir
 *     32k de contexto a cada modelo: la cache KV no cabia en la RAM y el
 *     sistema intercambiaba paginas (0,7 tok/s cada uno en vez de 5,5).
 *
 * Ejecutar con: node tests/unit/test_fixes_E23.js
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

// E61: el extractor COMPARTIDO (tests/unit/extraer_metodo.js) salta los
// comentarios, las cadenas, las plantillas y las expresiones regulares al
// contar las llaves. Antes se contaba a pelo, y con "latexToHtml" (que
// tiene llaves sin cerrar dentro de las cadenas de LaTeX) se extraia el
// metodo equivocado: el test comprobaba otro codigo.
const { textoDe: extraerMetodoCompartido } = require("./extraer_metodo");

function extractMethod(name) {
  const cuerpo = extraerMetodoCompartido(src, name);
  if (!cuerpo) throw new Error(`No se encontro ${name}`);
  return cuerpo;
}

function extractPrototypeConst(name) {
  const re = new RegExp(`MSNAI\\.prototype\\.${name} = ([^;]+);`);
  const m = src.match(re);
  if (!m) throw new Error(`No se encontro la constante ${name}`);
  return `MSNAI.prototype.${name} = ${m[1]};`;
}

// La clase OllamaRateLimiter hace falta para saber si un modelo es local.
function extractRateLimiterClass() {
  const start = src.indexOf("class OllamaRateLimiter");
  if (start === -1) throw new Error("No se encontro OllamaRateLimiter");
  const end = src.indexOf("\n}\n", start) + 3;
  return src.slice(start, end);
}

const METODOS = [
  // E23: matematicas.
  "getLatexSymbolTable",
  "latexToHtml",
  "protectMathBlocks",
  "restoreMathBlocks",
  // E23: presupuesto de generacion.
  "noteModelProfile",
  "getModelBudgetFloor",
  "getModelObservedTokens",
  "getBudgetCeiling",
  "getDimensionedNumPredict",
  "getSafeNumPredict",
  "getEffectiveContextSize",
  "getModelCapabilities",
  "isThinkingModel",
  // E23: RAM y carril local.
  "getLocalContextCap",
  // E26: el contexto se reparte de forma justa entre los participantes.
  "getContextFairShare",
  "getModelObservedTokens",
  "getServerRamBudgetBytes",
  "getLocalRamBudgetBytes",
  "getRamBudgetFromHostInfo",
  "getBytesPerToken",
  "getModelParameterBillions",
  "noteLocalRequestDispatch",
  "serverIsKnownToRunOnCpu",
  "noteModelSpeed",
  "saveModelMeasurements",
  "getLocalModelWeightBytes",
  "getLocalModelSizeBytes",
  "getModelMemoryBytes",
  "getOllamaMaxLoadedModels",
  "isLocalModel",
  "planLocalResidency",
  "getLocalParallelTarget",
  "applyCpuLocalConcurrency",
  "applyLocalConcurrency",
  "formatBytes",
];

const CONSTANTES = [
  "LOCAL_RAM_BUDGET_RATIO",
  "LOCAL_RAM_DISK_FACTOR",
  "LOCAL_RAM_WEIGHT_FACTOR",
];

function MSNAI() {}
const codigo = [
  ...CONSTANTES.map(extractPrototypeConst),
  METODOS.map(extractMethod).join("\n\n"),
].join("\n\n");
// eslint-disable-next-line no-new-func
new Function("MSNAI", `${extractRateLimiterClass()}\n${codigo}`)(MSNAI);

// --- Utilidades de prueba -------------------------------------------------
const GB = 1e9;

// Modelos reales de la maquina del usuario.
const LOCAL_A = {
  name: "qwen3.5:4b",
  model: "qwen3.5:4b",
  size: 3.3 * GB,
  capabilities: ["completion", "tools", "thinking"],
  details: { context_length: 262144, parameter_size: "4B" },
};
const LOCAL_B = {
  name: "llama3.2:latest",
  model: "llama3.2:latest",
  size: 2.0 * GB,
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

function makeApp(over = {}) {
  const app = new MSNAI();
  app.settings = Object.assign(
    {
      numCtx: 0,
      minContextSize: 8192,
      maxContextSize: 32768,
      maxTokens: 4000,
      apiTimeout: 180000,
      modelThinking: "auto",
      serverRamGB: 0,
    },
    over.settings,
  );
  app.availableModels = over.availableModels || [];
  app.modelProfile = over.modelProfile || {};
  app.modelTokensPerSecond = {};
  app.residentModelSizes = over.residentModelSizes || {};
  app.hostInfo = over.hostInfo || null;
  app.hostInfoLevel = over.hostInfoLevel || "unknown";
  app.MODEL_PROFILE_SAMPLES = 8;
  app.rateLimiter = over.rateLimiter || {
    localLaneConcurrency: 1,
    maxConcurrentRequests: 4,
    setLocalConcurrency(n) {
      this.localLaneConcurrency = n;
    },
    ensureGlobalConcurrency(n) {
      if (this.maxConcurrentRequests < n) this.maxConcurrentRequests = n;
    },
  };
  app._store = {};
  global.localStorage = {
    getItem: (k) => (k in app._store ? app._store[k] : null),
    setItem: (k, v) => {
      app._store[k] = String(v);
    },
  };
  return app;
}

console.log("\n=== E23: las matematicas se renderizan ===\n");
{
  const app = makeApp();

  // El caso que reporto el usuario: $\rightarrow$ se imprimia en crudo.
  const flecha = app.latexToHtml("\\rightarrow");
  check("una flecha se convierte en su simbolo", flecha.includes("→"), flecha);
  check("y no queda el LaTeX crudo", !flecha.includes("\\rightarrow"), flecha);

  check(
    "las griegas tambien",
    app.latexToHtml("\\alpha + \\beta").includes("α + β"),
    app.latexToHtml("\\alpha + \\beta"),
  );
  check(
    "y los operadores de relacion",
    app.latexToHtml("a \\neq b").includes("≠"),
    app.latexToHtml("a \\neq b"),
  );

  // Fracciones, raices, sub y superindices.
  const frac = app.latexToHtml("\\frac{1}{2}");
  check("una fraccion se construye con numerador y denominador", frac.includes("math-num") && frac.includes("math-den"), frac);
  const raiz = app.latexToHtml("\\sqrt{x}");
  check("una raiz conserva el radicando", raiz.includes("math-body") && raiz.includes("x"), raiz);
  check("un superindice usa <sup>", app.latexToHtml("x^2").includes("<sup>2</sup>"), app.latexToHtml("x^2"));
  check("un subindice usa <sub>", app.latexToHtml("x_i").includes("<sub>i</sub>"), app.latexToHtml("x_i"));

  // Lo que marked NO entiende, la app lo resuelve antes de convertir.
  const protegido = app.protectMathBlocks("Mira $\\rightarrow$ esto");
  check(
    "el LaTeX se aparta antes de pasar por marked",
    protegido.markdown.includes("xMSNAIMATH") &&
      !protegido.markdown.includes("\\rightarrow"),
    protegido.markdown,
  );
  check(
    "y se guarda el contenido de la formula",
    protegido.bloques.length === 1 &&
      protegido.bloques[0].contenido === "\\rightarrow",
  );

  const restaurado = app.restoreMathBlocks(
    "<p>Mira xMSNAIMATH0FIN esto</p>",
    protegido.bloques,
  );
  check(
    "al final vuelve al HTML con la formula ya renderizada",
    restaurado.includes("→") && !restaurado.includes("xMSNAIMATH"),
    restaurado,
  );

  // El codigo NO se toca: un "$" en un ejemplo es texto, no una formula.
  const conCodigo = app.protectMathBlocks(
    "```js\nconst a = \"$x$\";\n```\n\nPrecio: $100 y $200.",
  );
  check(
    "el codigo no se interpreta como matematicas",
    conCodigo.bloques.length === 0,
    `${conCodigo.bloques.length} bloques`,
  );
  check(
    "y los precios en dolares tampoco",
    conCodigo.markdown.includes("$100 y $200"),
    conCodigo.markdown,
  );

  // El markdown de verdad pasa por el render de matematicas.
  check(
    "el renderizador de markdown invoca la proteccion de matematicas",
    src.includes("this.protectMathBlocks(markdownSinCodigo)") &&
      src.includes("this.restoreMathBlocks("),
  );
  check(
    "y los bloques de codigo se protegen ANTES que las matematicas",
    // E44: dentro de un bloque de codigo el texto es literal, asi que un
    // "$\\rightarrow$" es codigo, no una formula.
    src.indexOf("this.protectCodeBlocks(markdown)") <
      src.indexOf("this.protectMathBlocks(markdownSinCodigo)"),
  );
  check(
    "y los saltos de linea se normalizan (un CR rompe el markdown)",
    src.includes("markdown.replace(/\\r\\n?/g, \"\\n\")"),
  );
  check(
    "y DOMPurify permite <sup> y <sub>",
    src.includes('"sup",') && src.includes('"sub",'),
  );
  check(
    "las matematicas tienen estilo propio",
    fs.readFileSync(path.join(REPO, "styles.css"), "utf8").includes(
      ".math-inline",
    ),
  );

  // La impresion clona el DOM: hereda el render de las matematicas.
  check(
    "la impresion usa el DOM ya renderizado (hereda las formulas)",
    src.includes("const contenidoHTML = messagesArea.innerHTML;"),
  );
}

console.log("\n=== E23: la respuesta cortada se aprende ===\n");
{
  const app = makeApp({ availableModels: [CLOUD] });

  // Sin datos, el primer intento pide el techo completo.
  check(
    "sin datos medidos el primer intento pide el techo",
    app.getDimensionedNumPredict("minimax-m3.1-flash:cloud", 8000) === 8000,
  );

  // El caso real: el modelo se corta con 6360 tokens.
  app.noteModelProfile(
    "minimax-m3.1-flash:cloud",
    0,
    "",
    "",
    6360,
  );
  check(
    "el corte se guarda como suelo del modelo",
    app.getModelBudgetFloor("minimax-m3.1-flash:cloud") === 6360,
    `${app.getModelBudgetFloor("minimax-m3.1-flash:cloud")} tokens`,
  );

  // El suelo hace que el siguiente turno NO vuelva a cortarse en el mismo
  // sitio: antes se pedian 6360 y se volvia a cortar (peticion pagada dos
  // veces en cada ronda).
  const siguiente = app.getDimensionedNumPredict(
    "minimax-m3.1-flash:cloud",
    app.getBudgetCeiling("minimax-m3.1-flash:cloud", 2000),
  );
  check(
    "el siguiente turno pide MAS que el presupuesto que se corto",
    siguiente > 6360,
    `${siguiente} tokens (se cortó con 6360)`,
  );

  // Y el techo sube con lo que el modelo ha demostrado necesitar.
  const techo = app.getBudgetCeiling("minimax-m3.1-flash:cloud", 2000);
  check(
    "el techo crece con el suelo aprendido",
    techo > 8000,
    `${techo} tokens (el techo del usuario son 8000)`,
  );

  // Con una respuesta completa, lo observado pasa a ser la referencia.
  const app2 = makeApp({ availableModels: [CLOUD] });
  app2.noteModelProfile(
    "minimax-m3.1-flash:cloud",
    9000,
    "x".repeat(7000),
    "y".repeat(2000),
  );
  check(
    "el total de la muestra se guarda",
    app2.getModelObservedTokens("minimax-m3.1-flash:cloud") === 9000,
  );
  check(
    "el techo cubre lo observado con margen",
    app2.getBudgetCeiling("minimax-m3.1-flash:cloud", 2000) > 9000,
    `${app2.getBudgetCeiling("minimax-m3.1-flash:cloud", 2000)} tokens`,
  );

  // El techo nunca supera lo que cabe en el contexto.
  const app3 = makeApp({
    availableModels: [CLOUD],
    settings: { numCtx: 8192, minContextSize: 8192 },
  });
  app3.noteModelProfile("minimax-m3.1-flash:cloud", 0, "", "", 60000);
  check(
    "el techo no puede superar el contexto disponible",
    app3.getBudgetCeiling("minimax-m3.1-flash:cloud", 2000) <= 8192 - 2000,
    `${app3.getBudgetCeiling("minimax-m3.1-flash:cloud", 2000)} tokens`,
  );

  check(
    "el suelo se guarda con la respuesta cortada",
    src.includes("truncatedBudget = 0") &&
      src.includes("this.noteModelProfile(") &&
      src.includes("firstAttemptNumPredict,"),
  );
  check(
    "el reintento usa el techo aprendido (no un multiplo a ciegas)",
    // E25: la llamada lleva los hermanos de la sala, porque el techo tiene
    // que calcularse con el MISMO contexto que se envia.
    //
    // E53 (Fase 2): ademas lleva el contexto EFECTIVO (el que se manda de
    // verdad: en la nube puede ser 131 072, no 32 768).
    src.includes("this.getBudgetCeiling(") &&
      /getBudgetCeiling\(\s*model,\s*promptTokens\s*,\s*chat\.models\s*,\s*effectiveCtx\s*,?\s*\)/s.test(
        src,
      ),
  );
}

console.log("\n=== E23: la RAM disponible manda en el contexto ===\n");
{
  // La maquina del usuario: 17,2 GB totales pero solo 7,8 GB libres.
  const app = makeApp({
    availableModels: [LOCAL_A, LOCAL_B],
    hostInfoLevel: "exact",
    hostInfo: {
      total_ram_bytes: 17.2 * GB,
      available_ram_bytes: 7.8 * GB,
    },
  });

  const presupuesto = app.getLocalRamBudgetBytes();
  check(
    "el presupuesto no supera la RAM libre",
    presupuesto <= 7.8 * GB,
    `${(presupuesto / GB).toFixed(2)} GB de 7,80 GB libres`,
  );
  check(
    "pero tampoco es cero (sigue habiendo sitio)",
    presupuesto > 1 * GB,
    `${(presupuesto / GB).toFixed(2)} GB`,
  );

  // Sin el dato de RAM libre se usa la total (como antes).
  const app2 = makeApp({
    availableModels: [LOCAL_A],
    hostInfoLevel: "exact",
    hostInfo: { total_ram_bytes: 16 * GB },
  });
  check(
    "sin el dato de RAM libre se sigue usando la total",
    Math.abs(app2.getLocalRamBudgetBytes() - 12 * GB) < 1e6,
    `${(app2.getLocalRamBudgetBytes() / GB).toFixed(1)} GB`,
  );

  // El contexto se reparte entre los modelos que van a estar cargados a la
  // vez: con tres participantes, el contexto de cada uno tiene que caber en
  // la RAM que queda.
  const capSolo = app.getLocalContextCap("qwen3.5:4b");
  const capSala = app.getLocalContextCap("qwen3.5:4b", [
    "qwen3.5:4b",
    "llama3.2:latest",
  ]);
  check(
    "el contexto se recorta cuando hay mas de un modelo local",
    capSala < capSolo,
    `sala: ${capSala} tokens, solo: ${capSolo} tokens`,
  );
  check(
    "y el contexto efectivo nunca baja del minimo util",
    app.getEffectiveContextSize("qwen3.5:4b", [
      "qwen3.5:4b",
      "llama3.2:latest",
    ]) >= 4096,
    `${app.getEffectiveContextSize("qwen3.5:4b", ["qwen3.5:4b", "llama3.2:latest"])} tokens`,
  );

  // El contexto efectivo usa ese tope.
  check(
    "el contexto efectivo respeta el tope de RAM",
    app.getEffectiveContextSize("qwen3.5:4b", [
      "qwen3.5:4b",
      "llama3.2:latest",
    ]) <= 32768,
    `${app.getEffectiveContextSize("qwen3.5:4b", ["qwen3.5:4b", "llama3.2:latest"])} tokens`,
  );

  // Con Ollama remoto no se recorta nada.
  const remoto = makeApp({
    availableModels: [LOCAL_A],
    hostInfoLevel: "approximate",
  });
  check(
    "con Ollama remoto no se recorta el contexto",
    remoto.getServerRamBudgetBytes() === 0 &&
      remoto.getLocalContextCap("qwen3.5:4b") === 0,
  );
}

console.log("\n=== E23: el carril local admite el paralelismo que cabe ===\n");
{
  // Dos modelos locales de 3,3 GB y 2 GB: caben de sobra en 7,8 GB libres.
  const app = makeApp({
    availableModels: [LOCAL_A, LOCAL_B],
    hostInfoLevel: "exact",
    hostInfo: {
      total_ram_bytes: 17.2 * GB,
      available_ram_bytes: 7.8 * GB,
    },
    rateLimiter: {
      localLaneConcurrency: 1,
      maxConcurrentRequests: 4,
      setLocalConcurrency(n) {
        this.localLaneConcurrency = n;
      },
      ensureGlobalConcurrency(n) {
        if (this.maxConcurrentRequests < n) this.maxConcurrentRequests = n;
      },
    },
  });

  check(
    "los dos locales caben a la vez",
    app.getLocalParallelTarget(["qwen3.5:4b", "llama3.2:latest"]) === 2,
    `${app.getLocalParallelTarget(["qwen3.5:4b", "llama3.2:latest"])} en paralelo`,
  );

  app.applyLocalConcurrency(["qwen3.5:4b", "llama3.2:latest"]);
  check(
    "la sala abre un carril paralelo",
    app.rateLimiter.localLaneConcurrency === 2,
    `carril local: ${app.rateLimiter.localLaneConcurrency} en vuelo`,
  );
  check(
    "y el techo global no lo bloquea",
    app.rateLimiter.maxConcurrentRequests >= 2,
  );

  // Con la RAM justa, el carril se reduce: no se promete mas de lo que hay.
  const app2 = makeApp({
    availableModels: [LOCAL_A, LOCAL_B],
    hostInfoLevel: "exact",
    hostInfo: {
      total_ram_bytes: 17.2 * GB,
      available_ram_bytes: 3.5 * GB,
    },
  });
  check(
    "con poca RAM el paralelismo se recorta",
    app2.getLocalParallelTarget(["qwen3.5:4b", "llama3.2:latest"]) === 1,
    `${app2.getLocalParallelTarget(["qwen3.5:4b", "llama3.2:latest"])} en paralelo`,
  );

  // E23: en un servidor por CPU, generar en paralelo es CONTRAPRODUCTIVO:
  // cada modelo lanza sus propios hilos y la CPU se satura. Medido en la
  // maquina del usuario (tres modelos locales, num_ctx 4096): en serie 93 s,
  // en paralelo 363 s. El cuello de botella es la CPU, no la RAM.
  const appCpu = makeApp({
    availableModels: [LOCAL_A, LOCAL_B],
    hostInfoLevel: "exact",
    hostInfo: {
      os: "Darwin",
      arch: "x86_64",
      total_ram_bytes: 17.2 * GB,
      available_ram_bytes: 7.8 * GB,
    },
  });
  check(
    "en un servidor por CPU no se abre el carril paralelo",
    appCpu.getLocalParallelTarget(["qwen3.5:4b", "llama3.2:latest"]) === 1,
    `${appCpu.getLocalParallelTarget(["qwen3.5:4b", "llama3.2:latest"])} en vuelo`,
  );

  // El usuario puede forzar el paralelismo si quiere probarlo.
  const appForzado = makeApp({
    availableModels: [LOCAL_A, LOCAL_B],
    hostInfoLevel: "exact",
    hostInfo: {
      os: "Darwin",
      arch: "x86_64",
      total_ram_bytes: 17.2 * GB,
      available_ram_bytes: 7.8 * GB,
    },
    settings: { parallelLocalModels: "always" },
  });
  check(
    "el usuario puede forzar el paralelismo",
    appForzado.getLocalParallelTarget(["qwen3.5:4b", "llama3.2:latest"]) === 2,
    `${appForzado.getLocalParallelTarget(["qwen3.5:4b", "llama3.2:latest"])} en vuelo`,
  );

  // Y la app MEIDE si el paralelismo le hace dano al modelo.
  const appMedida = makeApp({
    availableModels: [LOCAL_A],
    hostInfoLevel: "exact",
    hostInfo: {
      total_ram_bytes: 17.2 * GB,
      available_ram_bytes: 7.8 * GB,
    },
    settings: { parallelLocalModels: "always" },
  });
  appMedida.showNotification = () => {};
  // En solitario: 10 tok/s.
  appMedida.noteModelSpeed("qwen3.5:4b", 1000, 100);
  // Con otro modelo en paralelo: 3 tok/s (se ha degradado).
  appMedida.modelRequestConcurrency = { "qwen3.5:4b": 2 };
  appMedida.noteModelSpeed("qwen3.5:4b", 300, 100);
  check(
    "la app detecta que el paralelismo degrada al modelo",
    appMedida.localParallelRejected["qwen3.5:4b"] === true,
  );
  check(
    "y guarda la referencia de velocidad en solitario",
    appMedida.modelSpeedSolo["qwen3.5:4b"] === 10,
    `${appMedida.modelSpeedSolo["qwen3.5:4b"]} tok/s`,
  );
  check(
    "la medida se guarda entre recargas",
    appMedida._store["msnai-model-measurements"] !== undefined &&
      JSON.parse(appMedida._store["msnai-model-measurements"]).parallelRejected[
        "qwen3.5:4b"
      ] === true,
  );

  // El sondeo de la lista de modelos no compite con las generaciones.
  check(
    "el sondeo de /api/tags no se encola con las generaciones",
    src.includes("{ priority: \"low\", skipQueue: true }"),
  );
  check(
    "y la CPU ya no fuerza el uno en uno",
    !src.includes("this.rateLimiter.setLocalConcurrency(1);"),
  );

  // El ajuste existe en la interfaz y en los 22 idiomas.
  check(
    "el ajuste esta en la interfaz",
    fs.readFileSync(path.join(REPO, "msn-ai.html"), "utf8").includes(
      "parallel-local-models-select",
    ),
  );
  check(
    "las 22 traducciones tienen las claves nuevas",
    (() => {
      const langDir = path.join(REPO, "lang");
      const files = fs
        .readdirSync(langDir)
        .filter((f) => f.endsWith(".json") && f !== "index.json");
      return (
        files.length === 22 &&
        files.every((f) => {
          const data = JSON.parse(
            fs.readFileSync(path.join(langDir, f), "utf8"),
          );
          return (
            data.settings?.parallel_local_models &&
            data.settings?.parallel_local_models_auto &&
            data.settings?.parallel_local_models_always &&
            data.settings?.parallel_local_models_never &&
            data.settings?.parallel_local_models_description
          );
        })
      );
    })(),
  );
  check(
    "el ajuste se guarda y se aplica al carril",
    src.includes("this.settings.parallelLocalModels = modo;") &&
      src.includes("parallel-local-models-select"),
  );
}

console.log("\n=== E23: el CSS no deja avisos de compatibilidad ===\n");
{
  const css = fs.readFileSync(path.join(REPO, "styles.css"), "utf8");

  // Propiedades que se usan con prefijo de proveedor y tienen equivalente
  // estándar. Si falta el equivalente, los validadores de CSS avisan
  // ("Also define the standard property ... for compatibility").
  const CON_EQUIVALENTE = [
    "line-clamp",
    "box-sizing",
    "appearance",
    "text-size-adjust",
    "user-select",
    "backdrop-filter",
    "background-clip",
    "mask-image",
    "hyphens",
    "writing-mode",
    "text-orientation",
  ];

  const bloques = css.match(/[^{}]+\{[^{}]*\}/g) || [];
  const faltantes = [];
  for (const bloque of bloques) {
    for (const prop of CON_EQUIVALENTE) {
      if (!new RegExp(`-webkit-${prop}\\s*:`, "i").test(bloque)) continue;
      // El equivalente estandar no puede ser el propio prefijo.
      if (!new RegExp(`(^|[;{\\s])${prop}\\s*:`, "im").test(bloque)) {
        faltantes.push(
          `${prop} en "${bloque.split("{")[0].trim().slice(0, 60)}"`,
        );
      }
    }
  }

  check(
    "ninguna propiedad con prefijo se queda sin su equivalente estándar",
    faltantes.length === 0,
    faltantes.join(" | "),
  );
  check(
    "el recorte de las tarjetas no usa ninguna propiedad con prefijo",
    !/-webkit-line-clamp\s*:/.test(css) &&
      !/-webkit-box-orient\s*:/.test(css),
  );
  check(
    "usa el alto de dos lineas en su lugar",
    /\.prompt-card-description\s*\{[^}]*max-height:\s*2\.8em/s.test(css),
  );
  check(
    "y los puntos suspensivos se markan solo cuando el texto se corta",
    css.includes(".prompt-card-description.is-clipped::after") &&
      src.includes("markClippedDescriptions") &&
      src.includes("el.classList.toggle(\"is-clipped\""),
  );
}

console.log(`\nRESULTADO: ${passed} pruebas correctas, ${failed} fallidas`);
process.exit(failed > 0 ? 1 : 0);

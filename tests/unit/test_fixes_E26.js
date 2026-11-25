/**
 * Pruebas de las correcciones E26 (informacion de RAM y contexto de las salas
 * de expertos: las 4 capas).
 *
 * Contexto: tras corregir E25 (el prompt no cabia en el contexto de la sala y
 * producia HTTP 400), el usuario pidio que se le INFORMARA de la RAM y del
 * contexto antes de crear la sala, y que se RESTRINGIERA la creacion de salas
 * que no pueden funcionar.
 *
 * Las 4 capas implementadas:
 *
 *  Capa 1  Avisar en el modal de cuanto contexto le toca a cada participante
 *          y si le llega un documento largo.
 *  Capa 2  Repartir el contexto de forma justa: cada modelo recibe lo que
 *          necesita de verdad, no la mitad. Antes todos recibian el mismo
 *          numero de tokens y anadir un modelo grande REDUCIA el contexto de
 *          los demas (medido: una sala con 3 modelos pequenos daba 6298 tokens
 *          y una con 2 medianos solo 4096).
 *  Capa 3  Impedir crear una sala que no cabe en la RAM de la maquina, e
 *          informar de la RAM minima que hace falta.
 *  Capa 4  Usar como contexto lo que cada modelo ha demostrado necesitar
 *          (el perfil medido), no el maximo declarado.
 *
 * Los datos son los REALES de la maquina del usuario (host-info.json):
 * 16 GB totales, 7,87 GB libres, Ollama 0.40.17 en CPU (Mac Intel).
 *
 * Ejecutar con: node tests/unit/test_fixes_E26.js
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
  "getContextFairShare",
  "getLocalContextCap",
  "getEffectiveContextSize",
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
  "getModelObservedTokens",
  "getModelBudgetFloor",
  "noteModelProfile",
  "getBudgetCeiling",
  "getSafeNumPredict",
  "getMaxTokensForTimeout",
  "getEstimatedTokensPerSecond",
  "getModelCapabilities",
  "isThinkingModel",
  "isLocalModel",
  "estimateTokens",
  "serverIsKnownToRunOnCpu",
  "formatBytes",
  "planLocalResidency",
];

const code = [extractRateLimiterClass(), ...METODOS.map(extractMethod)].join(
  "\n\n",
);

// eslint-disable-next-line no-new-func
const app = new Function("MSNAI", "console", `${code}
   return MSNAI.prototype;`)(function () {}, console);

const GB = 1e9;

// --- Datos REALES de la maquina del usuario -------------------------------
const HOST = {
  total_ram_bytes: 16 * GB,
  available_ram_bytes: 7.87 * GB,
};

const MODELOS = [
  {
    name: "qwen3.5:0.8b",
    size: 1.3 * GB,
    details: { context_length: 32768, parameter_size: "0.8B" },
  },
  {
    name: "qwen3-vl:2b",
    size: 1.9 * GB,
    details: { context_length: 32768, parameter_size: "2B" },
  },
  {
    name: "bonsai-2:4b",
    size: 1.6 * GB,
    details: { context_length: 32768, parameter_size: "4B" },
  },
  {
    name: "qwen3.5:4b",
    size: 3.3 * GB,
    details: { context_length: 32768, parameter_size: "4B" },
  },
  {
    name: "llama3.2:latest",
    size: 2.0 * GB,
    details: { context_length: 131072, parameter_size: "3.2B" },
  },
  {
    name: "gemma4:latest",
    size: 6.6 * GB,
    details: { context_length: 32768, parameter_size: "8B" },
  },
];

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
  a.availableModels = over.availableModels || MODELOS;
  a.residentModelSizes = over.residentModelSizes || {};
  a.modelProfile = over.modelProfile || {};
  a.modelTokensPerSecond = over.modelTokensPerSecond || {};
  a.serverRunsOnCpu = over.serverRunsOnCpu || false;
  a.hostInfoLevel = over.hostInfoLevel === undefined ? "exact" : over.hostInfoLevel;
  a.hostInfo = over.hostInfo === undefined ? HOST : over.hostInfo;
  a.browserMemoryGB = 8;
  a.LOCAL_RAM_BUDGET_RATIO = 0.75;
  a.LOCAL_RAM_DISK_FACTOR = 1.4;
  a.LOCAL_RAM_WEIGHT_FACTOR = 1.2;
  a.MODEL_PROFILE_SAMPLES = 8;
  a.saveModelMeasurements = () => {};
  // Stub de traduccion: devuelve la clave con los parametros interpolados.
  a.t = (clave, params = {}) => {
    let texto = clave;
    for (const [k, v] of Object.entries(params || {})) {
      texto = texto.replace(new RegExp(`\\{${k}\\}`, "g"), String(v));
    }
    return texto;
  };
  return a;
}

// =====================================================================
// E26.1 (Capa 3): la RAM minima que necesita la maquina
// =====================================================================
console.log("\n=== E26.1: la RAM minima de la maquina ===\n");

{
  const a = makeApp();

  check(
    "se sabe si la RAM es de esta maquina",
    a.isRamOfThisMachineKnown() === true,
  );

  const minimo = a.getRoomMinimumRam([
    "qwen3.5:0.8b",
    "qwen3-vl:2b",
    "bonsai-2:4b",
  ]);
  check(
    "la RAM minima se calcula",
    minimo.known && minimo.totalBytes > 0,
    `${(minimo.totalBytes / GB).toFixed(2)} GB`,
  );
  check(
    "la RAM minima incluye los pesos de los modelos",
    minimo.weightsBytes > 0,
    `${(minimo.weightsBytes / GB).toFixed(2)} GB`,
  );
  check(
    "la RAM minima incluye la cache KV",
    minimo.kvBytes > 0,
    `${(minimo.kvBytes / GB).toFixed(2)} GB`,
  );
  // E32: el PISO (lo que hace falta si o si) usa el contexto MINIMO
  // (4096 tokens por participante). La cifra RECOMENDADA (el contexto que
  // la sala pide de verdad) es la que lleva la cache KV completa.
  check(
    "la RAM minima es la suma de pesos + cache minima + margen",
    minimo.totalBytes ===
      minimo.weightsBytes + minimo.minKvBytes + minimo.marginBytes,
  );
  check(
    "y la RAM recomendada es la suma de pesos + cache completa + margen",
    minimo.recommendedBytes ===
      minimo.weightsBytes + minimo.kvBytes + minimo.marginBytes,
  );
  check(
    "la cache minima no es mayor que la cache completa",
    minimo.minKvBytes <= minimo.kvBytes,
    `${(minimo.minKvBytes / GB).toFixed(2)} <= ${(minimo.kvBytes / GB).toFixed(2)} GB`,
  );

  // Con mas modelos, la RAM minima sube.
  const menos = a.getRoomMinimumRam(["qwen3.5:0.8b"]);
  const mas = a.getRoomMinimumRam([
    "qwen3.5:0.8b",
    "qwen3-vl:2b",
    "bonsai-2:4b",
  ]);
  check(
    "mas modelos necesitan mas RAM minima",
    mas.totalBytes > menos.totalBytes,
    `${(menos.totalBytes / GB).toFixed(2)} -> ${(mas.totalBytes / GB).toFixed(2)} GB`,
  );

  // Una sala solo de cloud no tiene requisitos de RAM local.
  const cloud = a.getRoomMinimumRam(["gemma4:31b-cloud", "minimax-m3.1-flash:cloud"]);
  check(
    "una sala solo cloud no pide RAM local",
    cloud.known === false && cloud.totalBytes === 0,
  );
}

// =====================================================================
// E26.2 (Capa 2): el reparto justo del contexto
// =====================================================================
console.log("\n=== E26.2: el contexto se reparte de forma justa ===\n");

{
  const a = makeApp();

  const locales = ["qwen3.5:0.8b", "qwen3-vl:2b", "bonsai-2:4b"];
  const disponible = a.getLocalContextCapBytes(locales, locales);
  check(
    "hay presupuesto de RAM para la cache KV",
    disponible > 0,
    `${(disponible / GB).toFixed(2)} GB`,
  );

  const reparto = a.getContextFairShare(locales, disponible);

  check(
    "todos los participantes reciben contexto",
    locales.every((m) => reparto[m] > 0),
    JSON.stringify(reparto),
  );

  check(
    "ningun participante baja del minimo de trabajo",
    locales.every((m) => reparto[m] >= 4096),
    JSON.stringify(reparto),
  );

  check(
    "ningun participante sube del tope configurado",
    locales.every((m) => reparto[m] <= 32768),
    JSON.stringify(reparto),
  );

  // La suma de las caches no puede pasar del presupuesto.
  const suma = locales.reduce(
    (s, m) => s + reparto[m] * a.getBytesPerToken(m),
    0,
  );
  check(
    "la cache KV total cabe en el presupuesto",
    suma <= disponible * 1.02,
    `${(suma / GB).toFixed(2)} GB <= ${(disponible / GB).toFixed(2)} GB`,
  );

  // Capa 2: un modelo grande NO puede castigar al pequeno.
  //
  // Antes el contexto se repartia a partes iguales y el mas grande (que
  // gasta mas cache por token) dejaba menos sitio para el pequeno.
  //
  // Con el reparto justo, anadir un modelo grande NO reduce el contexto del
  // pequeno por debajo de lo que necesita: el presupuesto se reparte segun
  // lo que cada uno PIDE, no a partes iguales.
  const conGrande = a.getContextFairShare(
    ["qwen3.5:0.8b", "qwen3.5:4b"],
    disponible,
  );
  check(
    "anadir un modelo grande no deja al pequeno sin contexto",
    conGrande["qwen3.5:0.8b"] >= 4096,
    `pequeno=${conGrande["qwen3.5:0.8b"]} grande=${conGrande["qwen3.5:4b"]}`,
  );
  check(
    "el reparto gasta el presupuesto sin pasarse",
    (() => {
      const suma = Object.keys(conGrande).reduce(
        (s, m) => s + conGrande[m] * a.getBytesPerToken(m),
        0,
      );
      return suma <= disponible * 1.02;
    })(),
    "la cache KV de los dos cabe en el presupuesto",
  );
  check(
    "quien gasta menos cache por token recibe mas contexto",
    conGrande["qwen3.5:0.8b"] > conGrande["qwen3.5:4b"],
    `pequeno=${conGrande["qwen3.5:0.8b"]} grande=${conGrande["qwen3.5:4b"]}`,
  );
}

// =====================================================================
// E26.3 (Capa 4): el contexto se ajusta a lo que el modelo usa
// =====================================================================
console.log("\n=== E26.3: el contexto se ajusta a lo demostrado ===\n");

{
  // Un modelo que ya ha demostrado responder en 900 tokens.
  const a = makeApp({
    modelProfile: {
      "qwen3.5:0.8b": {
        samples: [{ reasoningTokens: 200, answerTokens: 700, totalTokens: 900 }],
      },
    },
  });

  const locales = ["qwen3.5:0.8b", "qwen3-vl:2b", "bonsai-2:4b"];
  const disponible = a.getLocalContextCapBytes(locales, locales);
  const reparto = a.getContextFairShare(locales, disponible);

  check(
    "el modelo medido recibe contexto segun lo que usa",
    reparto["qwen3.5:0.8b"] >= 2250 && reparto["qwen3.5:0.8b"] < 32768,
    `${reparto["qwen3.5:0.8b"]} tokens (usa ~900)`,
  );

  check(
    "el modelo sin medir recibe MAS contexto que el medido",
    reparto["bonsai-2:4b"] > reparto["qwen3.5:0.8b"],
    `sin medir=${reparto["bonsai-2:4b"]} medido=${reparto["qwen3.5:0.8b"]}`,
  );

  // Con el reparto justo, el modelo pequeno deja de reservarse 32k.
  const sinMedir = makeApp();
  const repartoSinMedir = sinMedir.getContextFairShare(
    locales,
    sinMedir.getLocalContextCapBytes(locales, locales),
  );
  check(
    "medir el modelo libera contexto para los demas",
    reparto["qwen3.5:0.8b"] <= repartoSinMedir["qwen3.5:0.8b"],
    `medido=${reparto["qwen3.5:0.8b"]} sin=${repartoSinMedir["qwen3.5:0.8b"]}`,
  );
}

// =====================================================================
// E26.4 (Capa 3): se bloquean las salas inviables
// =====================================================================
console.log("\n=== E26.4: las salas inviables se bloquean ===\n");

{
  const a = makeApp();

  // La sala del usuario (3 modelos) SI cabe con el contexto minimo
  // (5,76 GB de pesos + 1,02 GB de cache + 0,5 GB de margen = 7,28 GB
  // frente a 7,87 GB libres): no se bloquea, pero se avisa de que el
  // contexto por participante sera reducido.
  const motivo = a.getRoomBlockingReason([
    "qwen3.5:0.8b",
    "qwen3-vl:2b",
    "bonsai-2:4b",
  ]);
  check(
    "una sala que cabe con contexto minimo NO se bloquea",
    motivo === "",
    motivo.slice(0, 90),
  );

  // Una sala que NO cabe ni con el contexto minimo si se bloquea.
  const pesados = ["gemma4:latest", "qwen3.5:4b", "qwen3-vl:2b"];
  const motivoPesados = a.getRoomBlockingReason(pesados);
  check(
    "una sala que no cabe ni con el minimo SI se bloquea",
    motivoPesados.length > 0,
    motivoPesados.slice(0, 110),
  );
  check(
    "el motivo menciona la RAM",
    /RAM|memoria/i.test(motivoPesados),
  );

  // Una sala con un solo modelo pequeno SI cabe.
  const motivoOk = a.getRoomBlockingReason(["qwen3.5:0.8b"]);
  check(
    "una sala que cabe NO se bloquea",
    motivoOk === "",
    motivoOk,
  );

  // Una sala solo de cloud nunca se bloquea (no usa RAM local).
  const cloud = a.getRoomBlockingReason([
    "gemma4:31b-cloud",
    "minimax-m3.1-flash:cloud",
  ]);
  check(
    "una sala solo cloud nunca se bloquea",
    cloud === "",
    cloud,
  );

  // Si no se conoce la RAM del servidor, no se restringe nada.
  const sinDatos = makeApp({ hostInfoLevel: "unknown", hostInfo: null });
  check(
    "sin datos de RAM no se bloquea nada",
    sinDatos.getRoomBlockingReason(["qwen3.5:0.8b", "bonsai-2:4b"]) === "",
  );

  // Si el servidor esta en OTRA maquina, la RAM de aqui no dice nada.
  const remoto = makeApp({ hostInfoLevel: "unknown", hostInfo: null });
  check(
    "con el servidor en otra maquina no se restringe",
    remoto.getRoomBlockingReason(["qwen3.5:0.8b", "bonsai-2:4b"]) === "",
  );
}

// =====================================================================
// E26.5 (Capa 1): el informe de contexto del modal
// =====================================================================
console.log("\n=== E26.5: el informe de contexto del modal ===\n");

{
  const a = makeApp();
  const informe = a.getRoomContextReport([
    "qwen3.5:0.8b",
    "qwen3-vl:2b",
    "bonsai-2:4b",
  ]);

  check(
    "el informe existe para salas con locales",
    informe && informe.participantes.length === 3,
  );
  check(
    "cada participante tiene su contexto",
    informe.participantes.every((p) => p.contexto > 0),
    informe.participantes.map((p) => `${p.model}:${p.contexto}`).join(" "),
  );
  check(
    "cada participante tiene un nivel",
    informe.participantes.every(
      (p) => ["ok", "justo", "bajo"].includes(p.nivel),
    ),
  );
  check(
    "hay aviso cuando el contexto es insuficiente",
    informe.aviso.length > 0,
    informe.aviso.slice(0, 100),
  );

  // Una sala solo de cloud no genera informe (no hay reparto de RAM).
  check(
    "una sala solo cloud no genera informe de contexto",
    a.getRoomContextReport(["gemma4:31b-cloud"]) === null,
  );

  check(
    "el modal tiene el hueco del aviso de bloqueo",
    fs.existsSync(
      path.join(REPO, "msn-ai.html"),
    ) &&
      fs
        .readFileSync(path.join(REPO, "msn-ai.html"), "utf8")
        .includes('id="expert-room-blocked-warning"'),
  );

  check(
    "el boton de crear se puede bloquear",
    src.includes("setExpertRoomCreationBlocked"),
  );
  check(
    "crear la sala comprueba el bloqueo",
    src.includes("getRoomBlockingReason(selectedModels)"),
  );
}

// =====================================================================
// E26.6: las claves de i18n existen en los 22 idiomas
// =====================================================================
console.log("\n=== E26.6: los mensajes existen en los 22 idiomas ===\n");

{
  const claves = [
    "context_report_title",
    "context_report_warning",
    "minimum_ram",
    "minimum_ram_short",
    "blocked_ram_weights",
    "blocked_ram_context",
  ];
  const langDir = path.join(REPO, "lang");
  const ficheros = fs
    .readdirSync(langDir)
    .filter((f) => f.endsWith(".json") && f !== "index.json");
  const faltan = [];
  for (const f of ficheros) {
    const datos = JSON.parse(fs.readFileSync(path.join(langDir, f), "utf8"));
    const sala = datos?.expert_room || {};
    for (const c of claves) {
      if (!sala[c]) faltan.push(`${f}:${c}`);
    }
  }
  check(
    `las ${claves.length} claves existen en los ${ficheros.length} idiomas`,
    faltan.length === 0,
    faltan.slice(0, 5).join(", "),
  );
}

console.log(
  `\n${failed === 0 ? "✅" : "❌"} E26: ${passed} correctas, ${failed} fallidas\n`,
);
process.exit(failed === 0 ? 0 : 1);

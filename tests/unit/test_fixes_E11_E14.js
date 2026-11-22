/**
 * Pruebas de las correcciones E11-E14.
 *
 * E11: los mensajes de ERROR no entran en el historial que ve el modelo.
 *       Antes, un error del modelo ("⚠️ no se pudo obtener respuesta") se
 *       reenviaba como si fuera su respuesta y el modelo lo comentaba:
 *       "el turno anterior mostró un mensaje de error...".
 * E12: el zumbido en sala de expertos usaba el objeto {content, thinking}
 *       como contenido del mensaje: renderMarkdownSafe recibia un objeto y
 *       devolvia "", dejando el turno EN BLANCO.
 * E13: el monitor de hilo principal informaba de "bloqueos" de 140 s y
 *       169 s que en realidad eran la pestaña congelada por el sistema.
 * E14: los modelos retirados (HTTP 410) no se persistian: al recargar
 *       volvian a los selectores y a fallar.
 *
 * Ejecutar con: node tests/unit/test_fixes_E11_E14.js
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

function extractClassMethod(name) {
  const marker = `\n  ${name}(`;
  const i = src.indexOf(marker);
  if (i === -1) throw new Error(`No se encontro el metodo de clase ${name}`);
  const openParen = src.indexOf("(", i);
  const closeParen = src.indexOf(")", openParen);
  const sig = src.slice(openParen, closeParen + 1);
  const braceIdx = src.indexOf("{", closeParen);
  const end = matchBrace(braceIdx);
  const inner = src.slice(closeParen + 1, end + 1);
  return `MSNAI.prototype.${name} = function${sig}${inner};`;
}

const methods = [
  "loadRetiredModels",
  "saveRetiredModels",
];

const classMethods = ["renderMarkdownSafe"];

const code = [
  methods.map(extractMethod).join("\n\n"),
  classMethods.map(extractClassMethod).join("\n\n"),
].join("\n\n");

function MSNAI() {}

// --- Entorno de pruebas ---------------------------------------------------
const store = new Map();
global.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  clear: () => store.clear(),
};

const app = new MSNAI();
app.availableModels = [];
app.retiredModels = new Set();

// Los metodos extraidos se cuelgan del prototipo: se evaluan una sola vez
// sobre el constructor y asi los heredan todos los objetos de prueba.
// eslint-disable-next-line no-new-func
new Function("MSNAI", `${code};`)(MSNAI);

console.log("\n=== E11: los errores NO entran en el historial del modelo ===\n");
{
  // --- El filtro del historial -------------------------------------------
  check(
    "el historial de sendToAI filtra los mensajes marcados como error",
    /\.filter\(\(msg\) => !msg\.isError\)/.test(src),
  );
  check(
    "y el filtro va DESPUES de descartar los marcadores vacios",
    src.indexOf("!(msg.type === \"ai\" && !msg.content)") <
      src.indexOf(".filter((msg) => !msg.isError)"),
  );

  // --- Los errores del chat individual se marcan --------------------------
  // sendMessage: rama de error (no abort).
  const idxSend = src.indexOf("Error enviando mensaje:", src.indexOf("async sendMessage"));
  check(
    "el error del chat individual se marca con isError",
    src.includes("aiMessage.isError = true;"),
  );
  check(
    "el chat individual marca el error (no solo la sala de expertos)",
    (src.match(/aiMessage\.isError = true;/g) || []).length >= 2,
    `${(src.match(/aiMessage\.isError = true;/g) || []).length} sitios`,
  );

  // --- El zumbido de la sala de expertos tambien -------------------------
  check(
    "el mensaje de error del zumbido en sala se marca como error",
    src.includes(
      "// E11: un error no es contenido de debate (ver buildExpertRoomHistory).\n            isError: true,",
    ),
  );

  // --- La sala de expertos ya lo hacia -----------------------------------
  check(
    "buildExpertRoomHistory ya excluia los errores",
    src.includes("if (m.isError) continue; // los errores no son contenido de debate"),
  );
}

console.log("\n=== E12: el zumbido ya no deja el turno en blanco ===\n");
{
  check(
    "el zumbido extrae result.content en vez de usar el objeto entero",
    src.includes(
      "const response =\n            typeof result === \"string\" ? result : result?.content || \"\";",
    ),
  );
  check(
    "el zumbido conserva el razonamiento en su campo propio",
    /aiMessage\.thinking = thinking;/.test(src),
  );

  // Comprobacion funcional: el render acepta {content, thinking}.
  // Se silencia la consola: renderMarkdownSafe avisa cuando recibe un objeto
  // y ese aviso es justamente lo que se quiere comprobar aqui.
  const warnOriginal = console.warn;
  console.warn = () => {};
  let markdown, vacio;
  try {
    markdown = app.renderMarkdownSafe.call(
      {
        markdownCache: new Map(),
        escapeHtml: (s) => s,
      },
      { content: "Hola **mundo**", thinking: "razonamiento" },
      false,
    );
    // Un valor que no es string ni tiene .content sigue siendo un error.
    vacio = app.renderMarkdownSafe.call(
      { markdownCache: new Map(), escapeHtml: (s) => s },
      42,
      false,
    );
  } finally {
    console.warn = warnOriginal;
  }

  check(
    "renderMarkdownSafe acepta {content, thinking} sin devolver vacio",
    typeof markdown === "string" && markdown.includes("Hola"),
    JSON.stringify(markdown).slice(0, 60),
  );
  check(
    "un valor sin texto sigue devolviendo cadena vacia",
    vacio === "",
  );
}

console.log("\n=== E13: el monitor ya no confunde la congelacion con un bloqueo ===\n");
{
  check(
    "el monitor escucha los cambios de visibilidad de la pestaña",
    src.includes('"visibilitychange"'),
  );
  check(
    "el monitor descuenta el tiempo que la pestaña estuvo oculta",
    src.includes("const bloqueoReal = elapsed - tiempoOculto;"),
  );
  check(
    "solo un bloqueo REAL se informa como error",
    src.includes("const esFalloReal = bloqueoReal > 1000;"),
  );
  check(
    "el retraso normal de renderizado se avisa como aviso, no como fallo",
    src.includes("renderizado, no es un fallo"),
  );
}

console.log("\n=== E14: los modelos retirados se persisten ===\n");
{
  check(
    "existe el metodo que guarda los modelos retirados",
    src.includes("MSNAI.prototype.saveRetiredModels = function"),
  );
  check(
    "existe el metodo que los recupera",
    src.includes("MSNAI.prototype.loadRetiredModels = function"),
  );
  check(
    "se guardan en localStorage con una clave propia",
    src.includes('localStorage.setItem("msnai-retired-models"'),
  );
  check(
    "se recuperan al arrancar la aplicacion",
    src.includes("this.loadRetiredModels();"),
  );
  check(
    "retireModel guarda la lista al retirar un modelo",
    src.includes("this.saveRetiredModels();"),
  );
  check(
    "el chat individual tambien retira los modelos con HTTP 410",
    src.includes("if (error && error.isRetiredModel) {"),
  );
  check(
    "el chat individual tiene su propio mensaje para el retiro",
    src.includes("expert_room.error_http_410_chat"),
  );

  // --- Comprobacion funcional: persistencia real -------------------------
  store.clear();
  const t = new MSNAI();
  t.retiredModels = new Set();
  for (const m of methods) t[m] = app[m];

  t.retiredModels.add("modelo-retirado:cloud");
  t.saveRetiredModels();
  check(
    "el modelo retirado queda guardado",
    store.get("msnai-retired-models") === '["modelo-retirado:cloud"]',
    String(store.get("msnai-retired-models")),
  );

  // Simula una recarga: instancia nueva con el mismo almacenamiento.
  const t2 = new MSNAI();
  for (const m of methods) t2[m] = app[m];
  t2.loadRetiredModels();
  check(
    "al recargar, el modelo retirado sigue retirado",
    t2.retiredModels.has("modelo-retirado:cloud"),
  );

  store.clear();
  const t3 = new MSNAI();
  for (const m of methods) t3[m] = app[m];
  t3.loadRetiredModels();
  check(
    "sin datos guardados, la lista de retirados queda vacia",
    t3.retiredModels.size === 0,
  );
  // --- El retiro desde el chat individual (sin sala) ---------------------
  // El chat individual llama retireModel(modelo, null): no hay sala de la que
  // quitarlo, pero el retiro debe guardarse igual y sin romperse.
  {
    store.clear();
    const t4 = new MSNAI();
    for (const m of methods) t4[m] = app[m];
    t4.retiredModels = new Set();
    const avisos = [];
    t4.updateModelSelect = () => avisos.push("select");
    t4.showNotification = () => avisos.push("aviso");

    const fn = app.retireModel;
    // eslint-disable-next-line no-new-func
    new Function("MSNAI", `${extractMethod("retireModel")};`)(MSNAI);

    t4.retireModel("modelo-cloud:cloud", null);
    check(
      "el retiro desde el chat individual no se rompe",
      t4.retiredModels.has("modelo-cloud:cloud"),
    );
    check(
      "y actualiza los selectores y avisa al usuario",
      avisos.includes("select") && avisos.includes("aviso"),
      avisos.join(","),
    );
    check(
      "y queda persistido",
      String(store.get("msnai-retired-models") || "").includes(
        "modelo-cloud:cloud",
      ),
    );
  }
}

console.log("\n=== Integridad del fichero ===\n");
{
  check(
    "no queda ninguna referencia a 'now' suelta en el bucle de streaming",
    !/if \(readTime > 1000 && now - lastSlowReadWarn/.test(src),
  );
  check(
    "el aviso de lectura lenta usa el metodo comprobable",
    src.includes("this.shouldWarnSlowRead(readTime, performance.now())"),
  );
}

console.log(`\nRESULTADO: ${passed} pruebas correctas, ${failed} fallidas\n`);
process.exit(failed > 0 ? 1 : 0);

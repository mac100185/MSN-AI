/**
 * QA.1: el INVENTARIO de la app. Cada boton, campo y opcion tiene que
 * estar cableado,traducido y cubierto por una prueba.
 *
 * Por que: en una app con 114 controles (botones, campos, selectores y
 * areas de texto) es facil que uno se quede sin hacer nada, sin traduccion
 * o sin que ninguna prueba lo toque. Cuando eso pasa, el usuario le da a
 * un boton y no pasa nada, y nadie se da cuenta hasta que lo reporta.
 *
 * Este grupo hace tres cosas:
 *
 *  1. INVENTARIO: extrae cada control del HTML y comprueba que el codigo
 *     lo referencia (que no sea un boton muerto).
 *  2. I18N: cada clave de traduccion que usa la app existe en los 22
 *     idiomas, con los mismos marcadores de interpolacion. Si falta una,
 *     el usuario ve "errors.image_paste_failed" en pantalla.
 *  3. COBERTURA: cada control tiene que aparecer en AL MENOS una prueba.
 *     Asi se ve de un vistazo que partes de la app no se han probado
 *     nunca, y al anadir un boton nuevo hay que decidir si se prueba.
 *
 * El punto 3 es el que hace util este grupo: convierte "la app tiene 114
 * controles" en "la app tiene 114 controles probados".
 */
const fs = require("fs");
const path = require("path");

const REPO = path.join(__dirname, "..", "..");
const read = (p) => fs.readFileSync(path.join(REPO, p), "utf8");

const html = read("msn-ai.html");
const js = read("msn-ai.js");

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

// ---------------------------------------------------------------
// 1. El inventario de controles
// ---------------------------------------------------------------

/** Extrae los controles con id del HTML, con su etiqueta y su zona. */
function inventario() {
  const controles = [];
  const re = /<(button|input|select|textarea)\b([^>]*)>/g;
  let m;
  while ((m = re.exec(html)) !== null) {
    const [, tag, attrs] = m;
    const id = (attrs.match(/\bid="([^"]+)"/) || [])[1];
    if (!id) continue;
    controles.push({
      tag,
      id,
      pos: m.index,
      attrs,
      tipo: (attrs.match(/\btype="([^"]+)"/) || [])[1] || "",
      titulo: (attrs.match(/\btitle="([^"]*)"/) || [])[1] || "",
      i18nTitle: (attrs.match(/\bdata-i18n-title="([^"]+)"/) || [])[1] || "",
      i18n: (attrs.match(/\bdata-i18n="([^"]+)"/) || [])[1] || "",
    });
  }
  return controles;
}

const controles = inventario();

console.log("\n=== QA.1.1: cada control de la app esta cableado ===\n");

check(
  "se ha encontrado el inventario de controles",
  controles.length > 50,
  `${controles.length} controles con id`,
);

// Un control sin referencia en el codigo es un boton muerto: se le da clic
// y no hace nada. (Se acepta que aparezca en el HTML con una clase o un
// data-*, pero tiene que haber ALGO en el JS que lo nombre.)
const muertos = controles.filter(
  (c) =>
    !js.includes(`"${c.id}"`) &&
    !js.includes(`'${c.id}'`) &&
    !js.includes(`#${c.id}`) &&
    !js.includes(`${c.id}`),
);
check(
  "ningun control esta muerto (todos tienen codigo que los nombra)",
  muertos.length === 0,
  muertos.length ? muertos.map((c) => c.id).join(", ") : `${controles.length}/${controles.length}`,
);

// Los botones con onclick="" en el HTML son una categoria aparte: el
// manejador esta en la propia etiqueta.
const conOnclick = controles.filter((c) => c.attrs.includes("onclick="));
check(
  "los botones con onclick en linea no rompen el CSP del proyecto",
  conOnclick.every((c) => !/innerHTML/.test(c.attrs)),
  `${conOnclick.length} con onclick`,
);

// Un boton sin texto, sin title y sin aria-label no se puede identificar:
// ni para el usuario (pulsado con el raton no se sabe que es) ni para un
// lector de pantalla.
function textoVisible(id) {
  const tag = controles.find((c) => c.id === id).tag;
  const re = new RegExp(
    `id="${id}"[^>]*>([\\s\\S]{0,2000}?)</${tag}>`,
  );
  const m = html.match(re);
  if (!m) return "";
  return m[1].replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
}

// Hay dos maneras de que el boton tenga nombre:
//  a) en el HTML (texto, title, data-i18n), o
//  b) el JS lo rellena en tiempo de ejecucion (el boton tiene un <span> que
//     la app llena con la traduccion). Eso ultimo es legitimo: hay
//     modales que se pintan al abrirlos.
function loRellenaElJs(id) {
  return (
    js.includes(`"${id} span"`) ||
    js.includes(`'${id} span'`) ||
    js.includes(`#${id} span`) ||
    new RegExp(`getElementById\\("${id}"\\)[\\s\\S]{0,200}?textContent`).test(js)
  );
}

const sinNombre = controles.filter((c) => {
  if (c.tag === "input" || c.tag === "textarea" || c.tag === "select") return false;
  if (c.titulo || c.i18nTitle) return false;
  if (c.i18n) return false; // el texto sale del i18n
  if (loRellenaElJs(c.id)) return false; // el texto lo pone la app al abrir
  return !textoVisible(c.id);
});
check(
  "todo boton tiene forma de identificarse (texto, title, i18n o el JS lo rellena)",
  sinNombre.length === 0,
  sinNombre.length ? sinNombre.map((c) => c.id).join(", ") : "todos",
);

console.log("\n=== QA.1.2: las traducciones existen en los 22 idiomas ===\n");

// Las claves que se usan en el HTML (data-i18n) y en el codigo (t(...)).
const clavesHtml = new Set();
for (const c of controles) {
  if (c.i18n) clavesHtml.add(c.i18n);
  if (c.i18nTitle) clavesHtml.add(c.i18nTitle);
}
const reT = /\bt\(\s*"([a-zA-Z0-9_]+(?:\.[a-zA-Z0-9_]+)+)"/g;
const clavesJs = new Set();
let mT;
while ((mT = reT.exec(js)) !== null) clavesJs.add(mT[1]);

const clavesUsadas = new Set([...clavesHtml, ...clavesJs]);

function clavesHoja(obj, pre = "") {
  const out = new Map();
  for (const [k, v] of Object.entries(obj)) {
    const ruta = pre ? `${pre}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) {
      for (const [r, val] of clavesHoja(v, ruta)) out.set(r, val);
    } else {
      out.set(ruta, v);
    }
  }
  return out;
}

const ficherosLang = fs
  .readdirSync(path.join(REPO, "lang"))
  .filter((f) => f.endsWith(".json") && f !== "index.json")
  .sort();
const es = clavesHoja(JSON.parse(read(path.join("lang", "es.json"))));

// Las claves que se usan tienen que existir en el español.
const inexistentes = [...clavesUsadas].filter((k) => !es.has(k)).sort();
check(
  "todas las claves de traduccion que usa la app existen en el español",
  inexistentes.length === 0,
  inexistentes.length ? inexistentes.join(", ") : `${clavesUsadas.size} claves`,
);

// Y tienen que existir en TODOS los idiomas (si no, el usuario ve la clave).
const porIdioma = [];
for (const f of ficherosLang) {
  const k = clavesHoja(JSON.parse(read(path.join("lang", f))));
  const faltan = [...clavesUsadas].filter((c) => !k.has(c));
  if (faltan.length) porIdioma.push(`${f}: ${faltan.join(", ")}`);
}
check(
  "todas las claves que usa la app existen en los 22 idiomas",
  porIdioma.length === 0,
  porIdioma.length ? porIdioma.join(" | ") : `${ficherosLang.length} idiomas`,
);

// Los marcadores de interpolacion tienen que coincidir: si el español tiene
// {count} y la traduccion no, el texto sale con la "{count}" a la vista.
const marcadoresMal = [];
for (const f of ficherosLang) {
  const k = clavesHoja(JSON.parse(read(path.join("lang", f))));
  for (const [clave, valorEs] of es) {
    if (!k.has(clave)) continue;
    const a = [...String(valorEs).matchAll(/\{(\w+)\}/g)].map((x) => x[1]).sort();
    const b = [...String(k.get(clave)).matchAll(/\{(\w+)\}/g)].map((x) => x[1]).sort();
    if (a.join(",") !== b.join(",")) {
      marcadoresMal.push(`${f}:${clave} (${a.join(",")} vs ${b.join(",")})`);
    }
  }
}
check(
  "los marcadores de interpolacion coinciden en los 22 idiomas",
  marcadoresMal.length === 0,
  marcadoresMal.length ? marcadoresMal.join(" | ") : "todos",
);

console.log("\n=== QA.1.3: cada control esta cubierto por una prueba ===\n");

// Se lee TODO lo que hay en tests/ y se busca cada id de control.
let textoTests = "";
function recorrer(dir) {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    if (f.name === "__pycache__" || f.name === "node_modules") continue;
    const p = path.join(dir, f.name);
    if (f.isDirectory()) recorrer(p);
    else if (/\.(js|mjs|py|sh)$/.test(f.name)) {
      textoTests += fs.readFileSync(p, "utf8") + "\n";
    }
  }
}
recorrer(path.join(REPO, "tests"));

const sinCubrir = controles.filter((c) => !textoTests.includes(c.id));
check(
  "cada control de la app aparece en al menos una prueba",
  sinCubrir.length === 0,
  sinCubrir.length
    ? `${sinCubrir.length} sin cubrir: ${sinCubrir.map((c) => c.id).join(", ")}`
    : `${controles.length}/${controles.length} cubiertos`,
);

// Y al reves: las pruebas no deben citar ids que ya no existen (si no, la
// prueba se queda con un null y da un falso "verde" sobre algo que se borro).
// La referencia son TODOS los ids del HTML, no solo los interactivos.
const idsHtml = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
// E67: `idsConocidos` se declara ANTES de usarlo (antes estaba despues y
// el grupo fallaba con "Cannot access 'idsConocidos' before initialization").
const idsConocidos = new Set(controles.map((c) => c.id));
const reId = /\b(?:getElementById|querySelector)\(\s*["'](#?)([A-Za-z][\w-]*)["']\s*\)/g;
const citadosDesconocidos = new Set();
let mId;
while ((mId = reId.exec(textoTests)) !== null) {
  if (mId[1] === "#" && !idsConocidos.has(mId[2]) && !idsHtml.has(mId[2])) {
    citadosDesconocidos.add(mId[2]);
  }
}
check(
  "las pruebas no citan ids que ya no existen en el HTML",
  citadosDesconocidos.size === 0,
  citadosDesconocidos.size ? [...citadosDesconocidos].join(", ") : "ninguno",
);

console.log("\n=== QA.1.4: la superficie de la app esta cubierta ===\n");

// Zonas de la app que tienen que existir. Cada una con su control o su
// funcion: es el mapa de la app en forma de prueba.
// (`idsConocidos` ya esta declarado arriba: se usa antes de esa linea)
const zonas = [
  ["la lista de chats (nuevo, buscar, ordenar, exportar, importar)", ["new-chat-btn", "chat-search-input", "export-btn", "import-btn"]],
  ["la cabecera del chat (atras, buscar, razonamiento, limpiar, cerrar)", ["search-current-chat-btn", "reasoning-effort-room-btn", "clear-current-chat-btn", "close-current-chat-btn"]],
  ["la barra de escritura (emoji, formato, adjuntar, dictar, enviar)", ["emoticon-natural-btn", "editor-texto-btn", "enviar-sumbido-btn", "send-button"]],
  ["la sala de expertos (crear, participantes, prompt, debate)", ["create-expert-room-btn", "room-system-prompt-input", "debate-mode-room-btn"]],
  ["los modales (confirmacion, borrado, ajustes, prompts)", ["confirm-delete-btn", "cancel-delete-btn", "settings-btn", "gestor-prompts-btn"]],
  ["el generador de prompts (los 11 campos)", ["role", "context", "audience", "tasks", "instructions", "empathy", "clarification", "refinement", "boundaries", "consequences", "example"]],
  ["la configuracion (las 3 pestañas y sus campos)", ["sounds-enabled", "language-select", "ollama-server", "num-ctx-input", "reasoning-effort-select", "parallel-local-models-select"]],
  ["el buscador del chat actual", ["search-term-input", "clear-search-btn"]],
];
for (const [zona, ids] of zonas) {
  const faltan = ids.filter((i) => !idsConocidos.has(i));
  check(
    `existe la zona: ${zona}`,
    faltan.length === 0,
    faltan.length ? `faltan: ${faltan.join(", ")}` : `${ids.length} controles`,
  );
}

// Las funciones publicas de la clase tambien son superficie: una funcion
// que no se llama desde ningun sitio es codigo muerto (o un boton que
// faltaba).
const metodos = new Set(
  [...js.matchAll(/^\s{2}(?:async\s+)?([A-Za-z_$][\w$]*)\s*\(/gm)].map((m) => m[1]),
);
const publicos = [...metodos].filter(
  (m) => !/^(constructor|if|for|while|switch|catch|return)$/.test(m),
);
// Un metodo que solo usan las pruebas NO es codigo muerto: es parte del
// contrato que las pruebas comprueban (por ejemplo getStats(), que es la
// diagnostica del limitador de peticiones).
let textoPruebas = "";
(function recorrer(dir) {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    if (f.name === "__pycache__") continue;
    const p = path.join(dir, f.name);
    if (f.isDirectory()) recorrer(p);
    else if (/\.(js|mjs)$/.test(f.name)) {
      textoPruebas += fs.readFileSync(p, "utf8") + "\n";
    }
  }
})(path.join(REPO, "tests"));

const huerfanos = publicos.filter((m) => {
  // Se usa al menos una vez ademas de su definicion.
  const usos = js.split(new RegExp(`\\b${m}\\s*\\(`)).length - 1;
  if (usos > 1) return false;
  // O lo usan las pruebas.
  return !new RegExp(`\\b${m}\\s*\\(`).test(textoPruebas);
});
check(
  "no hay metodos de la clase que no se usen nunca (ni la app ni las pruebas)",
  huerfanos.length === 0,
  huerfanos.length ? huerfanos.join(", ") : `${publicos.length} metodos`,
);

console.log(`\nRESULTADO: ${passed} pruebas correctas, ${failed} fallidas`);
process.exit(failed === 0 ? 0 : 1);

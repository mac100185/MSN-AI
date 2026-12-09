/**
 * E72: EL RESALTADO DE SINTAXIS (tree-sitter + shiki + highlight.js).
 *
 * QUE COMPRUEBA Y POR QUE:
 *
 *   1. Las CONSULTAS de tree-sitter (las de nvim-treesitter) compilan
 *      enteras contra las gramaticas de la app. Antes se PODABAN (se
 *      quitaba el patron que no compilaba), pero el podador era ingenuo:
 *      solo seguia los parentesis, asi que se leia la consulta como si
 *      cada `(...)` fuera un patron. Con ello se perdia el nombre de la
 *      captura (`@keyword` se quedaba sin `@`) y las alternancias de
 *      primer nivel (que es COMO se escriben las palabras clave en
 *      nvim). El resultado: el resaltado no tenia ni una palabra clave.
 *
 *   2. El podador ya no rompe las capturas ni las alternancias.
 *
 *   3. La traduccion de `#lua-match?` a `#match?`: el runtime del
 *      navegador compila `#lua-match?` pero NO lo evalua, asi que el
 *      patron capturaba de mas (marcaba como "tipo" cualquier
 *      identificador). Con la traduccion se captura solo lo que
 *      corresponde.
 *
 *   4. Las clases CSS: cada captura de tree-sitter se traduce a una
 *      clase que el tema de la app YA tiene (las de highlight.js), para
 *      que el bloque se vea igual que los demas.
 *
 *   5. El mapeo de lenguajes: "js" -> "javascript", "ps1" -> "powershell",
 *      etc., para tree-sitter y para shiki.
 */
"use strict";

const fs = require("fs");
const path = require("path");

const REPO = path.join(__dirname, "..", "..");

let pasadas = 0;
let fallidas = 0;
const detalle = [];

function check(nombre, cond, info = "") {
  if (cond) {
    pasadas++;
    console.log(`  ✅ ${nombre}${info ? " — " + info : ""}`);
  } else {
    fallidas++;
    detalle.push(`${nombre}${info ? " — " + info : ""}`);
    console.log(`  ❌ ${nombre}${info ? " — " + info : ""}`);
  }
}

console.log("=== E72: el resaltado de sintaxis ===\n");

// --------------------------------------------------------------- 1) PODADOR
console.log("--- 1) el podador de consultas ---");
(async () => {
  const m = await import(
    path.join(REPO, "tests", "tools", "limpiar_consultas.mjs")
  );

  // La alternancia de primer nivel (como escribe nvim las palabras
  // clave) tiene que verse como UN patron, con su captura.
  const patrones = m.patronesDePrimerNivel(
    '[\n  "break"\n  "const"\n] @keyword\n\n(identifier) @variable\n',
  );
  check(
    "la alternancia de primer nivel se ve como un patron",
    patrones.some((p) => p.includes("@keyword")),
    `${patrones.length} patrones`,
  );
  check(
    "la captura despues del parentesis se conserva",
    patrones.some((p) => p.trim() === "(identifier) @variable"),
  );

  // La traduccion de #lua-match? a #match?.
  const traducido = m.traduceLuaMatch(
    '((identifier) @type (#lua-match? @type "^[A-Z]"))',
  );
  check(
    "#lua-match? se traduce a #match?",
    traducido.includes("#match?") && !traducido.includes("#lua-match?"),
    traducido.trim(),
  );
  check(
    "el patron de Lua se convierte en regex",
    traducido.includes('"^[A-Z]"'),
    traducido.trim(),
  );

  // Las clases de Lua se convierten bien.
  check(
    "la clase %u de Lua se convierte en [A-Z]",
    m.luaMatchARegex("^%u") === "^[A-Z]",
    m.luaMatchARegex("^%u"),
  );
  check(
    "la clase %d de Lua se convierte en [0-9]",
    m.luaMatchARegex("%d") === "[0-9]",
    m.luaMatchARegex("%d"),
  );
  check(
    "las clases dentro de corchetes se convierten",
    m.luaMatchARegex("^[A-Z][A-Z%d_]*$") === "^[A-Z][A-Z0-9_]*$",
    m.luaMatchARegex("^[A-Z][A-Z%d_]*$"),
  );
  check(
    "la clase negada se convierte",
    m.luaMatchARegex("%D") === "[^0-9]",
    m.luaMatchARegex("%D"),
  );

  // Las directivas no soportadas se quitan POR GRUPO (para no romper el
  // balance de parentesis).
  const conSet = m.quitaDirectivas(
    '((comment) @c (#set! @c bo.commentstring "/* %s */"))',
  );
  check(
    "el #set! de 3 argumentos se quita entero",
    !conSet.includes("#set!"),
    conSet.trim(),
  );
  check(
    "el patron sigue con los parentesis balanceados",
    (conSet.match(/\(/g) || []).length === (conSet.match(/\)/g) || []).length,
    conSet.trim(),
  );

  const conIs = m.quitaDirectivas('((x) @t (#is? @t local))');
  check(
    "el #is? con argumentos que no son texto se quita",
    !conIs.includes("#is?"),
    conIs.trim(),
  );

  // ------------------------------------------- 2) LAS CONSULTAS COMPILAN
  console.log("\n--- 2) las consultas de tree-sitter ---");
  const { Parser, Language, Query } = await import(
    path.join(REPO, "vendor", "tree-sitter", "tree-sitter.js")
  );
  await Parser.init();

  const QDIR = path.join(REPO, "vendor", "tree-sitter", "queries");
  const GDIR = path.join(REPO, "vendor", "tree-sitter", "gramaticas");
  const consultas = fs
    .readdirSync(QDIR)
    .filter((f) => f.endsWith(".scm"))
    .sort();

  check(
    "hay consultas vendorizadas",
    consultas.length >= 30,
    `${consultas.length} consultas`,
  );

  let compilan = 0;
  const noCompilan = [];
  for (const f of consultas) {
    const leng = f.replace(/\.scm$/, "");
    const wasm = path.join(GDIR, `tree-sitter-${leng}.wasm`);
    if (!fs.existsSync(wasm)) continue;
    const lang = await Language.load(wasm);
    try {
      new Query(lang, fs.readFileSync(path.join(QDIR, f), "utf8"));
      compilan++;
    } catch (e) {
      noCompilan.push(`${leng}: ${String(e.message).slice(0, 60)}`);
    }
  }
  check(
    "TODAS las consultas compilan enteras",
    noCompilan.length === 0,
    noCompilan.slice(0, 3).join(" | "),
  );
  check(
    "hay al menos 30 consultas que compilan",
    compilan >= 30,
    `${compilan} compilan`,
  );

  // ------------------------------------------- 3) LAS PALABRAS CLAVE SALEN
  console.log("\n--- 3) el resaltado de verdad ---");
  const langJs = await Language.load(
    path.join(GDIR, "tree-sitter-javascript.wasm"),
  );
  const consultaJs = fs.readFileSync(
    path.join(QDIR, "javascript.scm"),
    "utf8",
  );
  const queryJs = new Query(langJs, consultaJs);
  const parserJs = new Parser();
  parserJs.setLanguage(langJs);
  const arbol = parserJs.parse(
    "const x = 1;\nlet y = 'hola';\nfunction f() { return x; }\n",
  );
  const nombres = new Set(
    queryJs.captures(arbol.rootNode).map((c) => c.name),
  );
  check(
    "la consulta de javascript captura palabras clave",
    nombres.has("keyword"),
    [...nombres].join(", "),
  );
  check(
    "la consulta de javascript captura cadenas",
    nombres.has("string"),
  );
  check(
    "la consulta de javascript captura funciones",
    nombres.has("function"),
  );

  // Python tambien (su consulta es distinta).
  const langPy = await Language.load(
    path.join(GDIR, "tree-sitter-python.wasm"),
  );
  const queryPy = new Query(
    langPy,
    fs.readFileSync(path.join(QDIR, "python.scm"), "utf8"),
  );
  const parserPy = new Parser();
  parserPy.setLanguage(langPy);
  const arbolPy = parserPy.parse(
    "def f(x):\n    if x:\n        pass\n    return x\n",
  );
  const nombresPy = new Set(
    queryPy.captures(arbolPy.rootNode).map((c) => c.name),
  );
  check(
    "la consulta de python captura palabras clave",
    nombresPy.has("keyword"),
    [...nombresPy].join(", "),
  );

  // ------------------------------------------------ 4) LA CLASE CSS DE CADA
  console.log("\n--- 4) las clases CSS y el mapeo de lenguajes ---");
  const app = fs.readFileSync(path.join(REPO, "msn-ai.js"), "utf8");

  check(
    "existe el mapa de clases de captura",
    app.includes("MSNAI.CLASES_CAPTURA"),
  );
  check(
    "las palabras clave van a la clase de hljs",
    /keyword:\s*"hljs-keyword"/.test(app),
  );
  check(
    "los parametros van a la clase de params",
    /"variable\.parameter":\s*"hljs-params"/.test(app),
  );
  check(
    "existe el mapeo de alias de tree-sitter",
    app.includes("MSNAI.ALIAS_TREESITTER"),
  );
  check(
    "existe el mapeo de alias de shiki",
    app.includes("MSNAI.ALIAS_SHIKI"),
  );
  check(
    "la app usa tree-sitter para resaltar",
    app.includes("resaltarConTreesitter"),
  );
  check(
    "la app usa shiki para resaltar",
    app.includes("resaltarConShiki"),
  );

  // El CSS tiene que tener las clases nuevas.
  const css = fs.readFileSync(path.join(REPO, "styles.css"), "utf8");
  check(
    "el CSS tiene la clase de la puntuacion",
    css.includes("hljs-punctuation"),
  );
  check(
    "el CSS tiene la clase de los operadores",
    css.includes("hljs-operator"),
  );

  // ---------------------------------------------------- 5) SHIKI VENDORIZADO
  console.log("\n--- 5) shiki vendorizado ---");
  const shiki = path.join(REPO, "vendor", "shiki");
  check("la carpeta de shiki existe", fs.existsSync(shiki));
  const entry = path.join(shiki, "shiki.mjs");
  check("el punto de entrada de shiki existe", fs.existsSync(entry));
  const lista = path.join(shiki, "lenguajes.json");
  check("la lista de lenguajes de shiki existe", fs.existsSync(lista));
  if (fs.existsSync(lista)) {
    const ids = JSON.parse(fs.readFileSync(lista, "utf8"));
    check(
      "hay mas de 100 lenguajes de shiki",
      ids.length > 100,
      `${ids.length} lenguajes`,
    );
    for (const necesario of ["javascript", "python", "rust", "powershell"]) {
      check(
        `shiki tiene "${necesario}"`,
        ids.includes(necesario),
      );
    }
  }
  const manifiesto = JSON.parse(
    fs.readFileSync(path.join(REPO, "vendor", "manifiesto.json"), "utf8"),
  );
  check(
    "el manifiesto declara las consultas de tree-sitter",
    Object.keys(manifiesto.ficheros).some((k) =>
      k.startsWith("tree-sitter/queries/"),
    ),
  );
  check(
    "el manifiesto declara el modulo de shiki",
    "shiki/shiki.mjs" in manifiesto.ficheros,
  );
  check(
    "el manifiesto declara la lista de lenguajes",
    "shiki/lenguajes.json" in manifiesto.ficheros,
  );

  console.log("\n" + "=".repeat(60));
  if (fallidas) {
    console.log(`❌ ${fallidas} comprobaciones fallidas:`);
    for (const d of detalle) console.log(`   - ${d}`);
    process.exit(1);
  }
  console.log(`✅ ${pasadas} comprobaciones OK`);
  process.exit(0);
})().catch((e) => {
  console.error("fallo:", e);
  process.exit(1);
});

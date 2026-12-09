/**
 * E72: el SERVIDOR sirve los modulos de ES como JavaScript.
 *
 * QUE COMPRUEBA Y POR QUE:
 *
 *   Los modulos de shiki son ficheros ".mjs". El navegador NO los ejecuta
 *   si el servidor no dice que son JavaScript:
 *
 *     "Failed to load module script: Expected a JavaScript module script
 *      but the server responded with a MIME type of application/octet-stream"
 *
 *   Y la tabla de "mimetypes" de Python NO tiene ".mjs" hasta la version
 *   3.12. La imagen de Docker usa Python 3.11, y en Windows no hay
 *   "/etc/mime.types" (de donde Linux lo sacaria). Asi que, sin
 *   declararlo a mano, el modulo de shiki no se carga en Docker ni en
 *   Windows: el resaltado no funciona y no se ve por que.
 *
 *   El servidor de Node si lo tenia (su mapa de tipos lleva ".mjs"), pero
 *   el de Python no.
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

console.log("=== E72: el servidor sirve los modulos de ES ===\n");

// --- El servidor de Python (el de Docker y el de Windows) ----------------
console.log("--- el servidor de Python (server.py) ---");
const py = fs.readFileSync(path.join(REPO, "tools", "server.py"), "utf8");

check(
  "el servidor de Python declara los tipos MIME a mano",
  py.includes("extensions_map"),
  "extensions_map",
);
check(
  "los modulos .mjs se sirven como JavaScript",
  /\.mjs["']?\s*:\s*["']text\/javascript["']/.test(py),
);
check(
  "los .wasm se sirven como WASM",
  /\.wasm["']?\s*:\s*["']application\/wasm["']/.test(py),
);
check(
  "el mapa de tipos se BASSA en el de la clase base (no lo reemplaza)",
  /extensions_map\s*=\s*\{[^}]*SimpleHTTPRequestHandler\.extensions_map/.test(py),
);

// --- El servidor de Node -------------------------------------------------
console.log("\n--- el servidor de Node (server.mjs) ---");
const mjs = fs.readFileSync(path.join(REPO, "tools", "server.mjs"), "utf8");
check(
  "el servidor de Node sirve los .mjs como JavaScript",
  /\.mjs["']?\s*:\s*["']text\/javascript/.test(mjs),
);
check(
  "el servidor de Node sirve los .wasm como WASM",
  /\.wasm["']?\s*:\s*["']application\/wasm/.test(mjs),
);

// --- Que los ficheros que hay que servir EXISTEN --------------------------
console.log("\n--- los ficheros que el navegador pide ---");
const necesita = [
  "vendor/shiki/shiki.mjs",
  "vendor/shiki/lenguajes.json",
  "vendor/shiki/nodo/@shikijs__themes__dist__github-dark.mjs",
  "vendor/shiki/nodo/@shikijs__langs__dist__javascript.mjs",
  "vendor/tree-sitter/tree-sitter.js",
  "vendor/tree-sitter/tree-sitter.wasm",
  "vendor/tree-sitter/queries/javascript.scm",
];
for (const f of necesita) {
  const p = path.join(REPO, f);
  check(`existe ${f}`, fs.existsSync(p));
}

// --- Que el manifiesto los declara (si no, la app no los pide) -----------
console.log("\n--- el manifiesto los declara ---");
const manifiesto = JSON.parse(
  fs.readFileSync(path.join(REPO, "vendor", "manifiesto.json"), "utf8"),
);
for (const f of necesita) {
  // Las claves del manifiesto son RELATIVAS a "vendor/".
  const relativa = f.replace(/^vendor\//, "");
  check(`el manifiesto declara ${relativa}`, relativa in manifiesto.ficheros);
}

console.log("\n" + "=".repeat(60));
if (fallidas) {
  console.log(`❌ ${fallidas} comprobaciones fallidas:`);
  for (const d of detalle) console.log(`   - ${d}`);
  process.exit(1);
}
console.log(`✅ ${pasadas} comprobaciones OK`);
process.exit(0);

/**
 * QA.2: el mapa de cobertura de la app.
 *
 * Aqui no se prueba la app: se comprueba el MAPA. Cada control del HTML
 * tiene que estar apuntado en tests/qa/cobertura.json, y el fichero de
 * pruebas que lo apunta tiene que existir y nombrarlo de verdad.
 *
 * Por que un mapa y no solo "cada control aparece en algun test": porque
 * "aparecer" no es lo mismo que "probarse". Un test puede citar un id y
 * no llegar a pulsarlo. El mapa dice QUE prueba cubre CADA control, y la
 * comprobacion de que el fichero nombrado menciona ese id hace que el
 * mapa no pueda mentir.
 *
 * Formato de cobertura.json:
 *
 *   {
 *     "controles": {
 *       "send-button": { "testeado_por": "tests/unit/test_qa_chat.js" },
 *       "lo-que-sea": { "testeado_por": "tests/e2e/verify_qa_interfaz.mjs",
 *                       "dinamico": true }
 *     }
 *   }
 *
 * "dinamico": true significa que la prueba recorre TODOS los controles
 * del HTML en tiempo de ejecucion (no los nombra uno a uno). Ese fichero
 * tiene que llevar el testigo QA-DINAMICO-TODOS.
 */
const fs = require("fs");
const path = require("path");

const REPO = path.join(__dirname, "..", "..");
const read = (p) => fs.readFileSync(path.join(REPO, p), "utf8");

const html = read("msn-ai.html");
const mapa = JSON.parse(read(path.join("tests", "qa", "cobertura.json")));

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

// Los controles del HTML.
const controles = new Set();
for (const m of html.matchAll(
  /<(button|input|select|textarea)\b([^>]*)>/g,
)) {
  const id = (m[2].match(/\bid="([^"]+)"/) || [])[1];
  if (id) controles.add(id);
}

console.log("\n=== QA.2.1: el mapa cubre todos los controles ===\n");

const enMapa = new Set(Object.keys(mapa.controles || {}));
const sinMapa = [...controles].filter((c) => !enMapa.has(c)).sort();
check(
  "todos los controles del HTML estan en el mapa de cobertura",
  sinMapa.length === 0,
  sinMapa.length
    ? `${sinMapa.length} sin mapa: ${sinMapa.join(", ")}`
    : `${controles.size} controles`,
);

const deMas = [...enMapa].filter((c) => !controles.has(c)).sort();
check(
  "el mapa no apunta a controles que ya no existen",
  deMas.length === 0,
  deMas.length ? deMas.join(", ") : "ninguno",
);

console.log("\n=== QA.2.2: cada prueba del mapa existe y de verdad toca el control ===\n");

const ficheros = new Map();
function leerFichero(rel) {
  if (!ficheros.has(rel)) {
    const p = path.join(REPO, rel);
    ficheros.set(rel, fs.existsSync(p) ? fs.readFileSync(p, "utf8") : null);
  }
  return ficheros.get(rel);
}

const sinFichero = [];
const noLoMenciona = [];
const dinamicosSinTestigo = [];
const dinamicos = [];

for (const [id, entrada] of Object.entries(mapa.controles || {})) {
  const rel = entrada.testeado_por;
  const texto = leerFichero(rel);
  if (texto === null) {
    sinFichero.push(`${id} -> ${rel}`);
    continue;
  }
  if (entrada.dinamico) {
    dinamicos.push(rel);
    if (!texto.includes("QA-DINAMICO-TODOS")) {
      dinamicosSinTestigo.push(rel);
    }
    continue;
  }
  // La prueba tiene que NOMBRAR el control. Asi el mapa no puede mentir:
  // si la prueba deja de mencionar el id, el mapa falla.
  if (!texto.includes(id)) {
    noLoMenciona.push(`${id} (${rel})`);
  }
}

check(
  "todas las pruebas del mapa existen",
  sinFichero.length === 0,
  sinFichero.length ? sinFichero.join(", ") : `${new Set(Object.values(mapa.controles || {}).map((e) => e.testeado_por)).size} ficheros`,
);
check(
  "cada prueba nombrada menciona de verdad el control que dice cubrir",
  noLoMenciona.length === 0,
  noLoMenciona.length ? noLoMenciona.join(", ") : "todos",
);
check(
  "las pruebas dinamicas llevan el testigo QA-DINAMICO-TODOS",
  dinamicosSinTestigo.length === 0,
  dinamicosSinTestigo.length ? dinamicosSinTestigo.join(", ") : `${dinamicos.length} dinamicas`,
);

console.log("\n=== QA.2.3: el mapa esta equilibrado ===\n");

// Que ningun fichero se lleve todos los controles: si un solo test
// "cubre" 100 controles, el mapa no dice nada.
const reparto = {};
for (const entrada of Object.values(mapa.controles || {})) {
  reparto[entrada.testeado_por] = (reparto[entrada.testeado_por] || 0) + 1;
}
const mayor = Math.max(...Object.values(reparto));
check(
  "ningun fichero se lleva mas de la mitad de los controles",
  mayor <= controles.size / 2,
  `${mayor} de ${controles.size} en el mas cargado`,
);

// Y que las pruebas dinamicas no se escurran la responsabilidad de probarlo
// todo: tiene que haber tambien pruebas que nombren controles uno a uno.
const nombrados = Object.values(mapa.controles || {}).filter((e) => !e.dinamico).length;
check(
  "hay pruebas que nombran los controles uno a uno (no solo la dinamica)",
  nombrados >= controles.size / 2,
  `${nombrados} de ${controles.size} con prueba nominal`,
);

// Cada prueba del mapa tiene que estar wired en el runner: si no se
// ejecuta, el mapa promete cobertura que no existe.
const runSh = read(path.join("tests", "run.sh"));
const noEjecutadas = [...new Set(Object.values(mapa.controles || {}).map((e) => e.testeado_por))]
  .filter((rel) => {
    const nombre = path.basename(rel);
    if (!runSh.includes(nombre)) return true;
    return false;
  });
check(
  "todas las pruebas del mapa se ejecutan en el runner",
  noEjecutadas.length === 0,
  noEjecutadas.length ? noEjecutadas.join(", ") : "todas",
);

console.log(`\nRESULTADO: ${passed} pruebas correctas, ${failed} fallidas`);
process.exit(failed === 0 ? 0 : 1);

/**
 * Auditoría del propio runner de pruebas (tests/run.sh).
 *
 * Que vigila: el numero de grupos que se anuncian, el numero de grupos que
 * de verdad se ejecutan y el numero de etiquetas numeradas sean el mismo.
 *
 * Por que: al añadir el grupo de la E45 se duplico una etiqueta ("37/38"
 * dos veces) y el resumen decia "37 grupos" mientras las etiquetas llegaban
 * a "38/38". Un runner que se contradice a si mismo no sirve para saber si
 * la bateria esta completa: hay que poder fiarse del numero.
 */
const fs = require("fs");
const path = require("path");

const REPO = path.join(__dirname, "..", "..");
const sh = fs.readFileSync(path.join(REPO, "tests", "run.sh"), "utf8");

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

console.log("\n=== AUDITORIA.1: las etiquetas de los grupos son correlativas ===\n");

// Las etiquetas del runner: "▸ N/M <texto>".
const etiquetas = [...sh.matchAll(/▸ (\d+)\/(\d+) /g)].map((m) => ({
  numero: Number(m[1]),
  de: Number(m[2]),
}));

check(
  "el runner tiene grupos numerados",
  etiquetas.length > 0,
  `${etiquetas.length} etiquetas`,
);

const numeros = etiquetas.map((e) => e.numero);
const correlativos = numeros.every((n, i) => n === i + 1);
check(
  "los grupos van del 1 al ultimo, sin repeticiones ni saltos",
  correlativos,
  correlativos ? "1.." + numeros.length : numeros.join(","),
);

const denominadores = [...new Set(etiquetas.map((e) => e.de))];
check(
  "todas las etiquetas usan el mismo denominador",
  denominadores.length === 1,
  denominadores.join(", "),
);

check(
  "el denominador es el numero total de grupos",
  denominadores.length === 1 && denominadores[0] === etiquetas.length,
  `${denominadores[0]} vs ${etiquetas.length}`,
);

console.log("\n=== AUDITORIA.2: el resumen dice cuantos grupos se ejecutan ===\n");

// Los grupos que se ejecutan son los que pasan por `run` (los indented
// tambien cuentan: el de la prueba en vivo esta dentro de un `if`), mas
// el grupo 1 (la comprobacion de sintaxis, que va aparte).
const llamadasRun = (sh.match(/^\s*run "/gm) || []).length;
const grupoSintaxisCuenta = /TOTAL=\$\(\(TOTAL \+ 1\)\)/.test(
  sh.slice(sh.indexOf("Sintaxis"), sh.indexOf("Sintaxis") + 900),
);

check(
  "el grupo de la sintaxis cuenta para el total",
  grupoSintaxisCuenta,
);
check(
  "los grupos que se ejecutan son los numerados",
  llamadasRun + 1 === etiquetas.length,
  `${llamadasRun} llamadas run + 1 (sintaxis) = ${llamadasRun + 1}, etiquetas ${etiquetas.length}`,
);

// Ademas: cada etiqueta (menos la de la sintaxis) tiene que ir seguida de
// su llamada a `run`, antes de la siguiente etiqueta.
const lineas = sh.split("\n");
const sinRun = [];
for (let i = 0; i < lineas.length; i++) {
  const m = lineas[i].match(/▸ (\d+)\/(\d+) /);
  if (!m) continue;
  if (Number(m[1]) === 1) continue; // la de la sintaxis va aparte
  let hayRun = false;
  for (let k = i + 1; k < lineas.length; k++) {
    if (/▸ \d+\/\d+ /.test(lineas[k])) break; // la siguiente etiqueta
    if (/^\s*run "/.test(lineas[k])) {
      hayRun = true;
      break;
    }
  }
  if (!hayRun) sinRun.push(m[1]);
}
check(
  "cada grupo tiene su prueba (ninguno se queda sin ejecutar)",
  sinRun.length === 0,
  sinRun.length ? `sin run: ${sinRun.join(", ")}` : "todos",
);

check(
  "el resumen menciona los grupos omitidos",
  /OMITIDAS/.test(sh) && /\$OMITIDAS omitida/.test(sh),
);
check(
  "y las E2E se cuentan aparte (no son grupos de la suite)",
  /E2E_TOTAL/.test(sh) && /E2E/.test(sh),
);

console.log(`\nRESULTADO: ${passed} pruebas correctas, ${failed} fallidas`);
process.exit(failed === 0 ? 0 : 1);

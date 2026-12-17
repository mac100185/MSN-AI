/**
 * Renumera los grupos de `tests/run.sh` (los "▸ N/M") y deja el total
 * coherente con el numero de grupos.
 *
 * Por que existe: el numero del grupo va en el echo, y si se anade uno
 * nuevo hay que renumerar todos los que van detras (el "N/M" se ve en la
 * salida de la suite, y un "78/101" con 102 grupos se ve descuadrado).
 *
 * Uso: node tools/renumerar_grupos_run_sh.js
 */
const fs = require("fs");
const path = require("node:path");

const REPO = path.join(__dirname, "..");
const RUN = path.join(REPO, "tests", "run.sh");

const lineas = fs.readFileSync(RUN, "utf8").split("\n");

// Se cuentan los grupos: una linea que empieza por "echo "▸ N/M".
const RE = /^(\s*echo ")▸ (\d+)\/(\d+)(.*)$/;

let total = 0;
for (const l of lineas) {
  if (/^\s*echo "▸ \d+\/\d+/.test(l)) total++;
}
if (!total) {
  console.error("No se ha encontrado ningun grupo en tests/run.sh");
  process.exit(1);
}

let n = 0;
const salida = lineas.map((l) => {
  if (!/^\s*echo "▸ \d+\/\d+/.test(l)) return l;
  n++;
  return l.replace(RE, (todo, ini, _viejo, _den, resto) => `${ini}▸ ${n}/${total}${resto}`);
});

fs.writeFileSync(RUN, salida.join("\n"), "utf8");
console.log(`Grupos renumerados: ${n} (total ${total})`);

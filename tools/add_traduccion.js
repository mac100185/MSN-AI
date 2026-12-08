/**
 * Anade una clave de traduccion a TODOS los idiomas (los 23 ficheros de
 * lang/), con el mismo texto en espanol como base.
 *
 * Por que existe: el grupo de pruebas `test_readme_cifras.js` comprueba que
 * todos los idiomas tienen las MISMAS claves que el espanol. Anadir una clave
 * solo al espanol rompe la paridad y las 22 traducciones se quedan sin ella.
 *
 * Para traducir de verdad hay que editar el fichero de cada idioma; este
 * script solo propaga el texto en espanol para que la app no falle mientras
 * se traduce (el texto en espanol es un fallback aceptable, y el aviso de
 * "traduccion no encontrada" no aparece).
 *
 * Uso: node tools/add_traduccion.js <seccion>.<clave> [texto]
 */
const fs = require("fs");
const path = require("node:path");

const REPO = path.join(__dirname, "..");
const LANG = path.join(REPO, "lang");

const clave = process.argv[2];
if (!clave) {
  console.error("uso: node tools/add_traduccion.js <seccion>.<clave> [texto]");
  process.exit(1);
}

const [seccion, subClave] = clave.split(".");
if (!seccion || !subClave) {
  console.error("la clave tiene que ser <seccion>.<clave>");
  process.exit(1);
}

// El texto por defecto: el del espanol (o el que se pase por parametro).
const esPath = path.join(LANG, "es.json");
const es = JSON.parse(fs.readFileSync(esPath, "utf8"));
const texto =
  process.argv[3] ||
  (es[seccion] && es[seccion][subClave]) ||
  "";

if (!texto) {
  console.error(
    `la clave "${clave}" no existe todavia en espanol: primero anadela a ` +
      `lang/es.json y luego ejecuta este script`,
  );
  process.exit(1);
}

const ficheros = fs
  .readdirSync(LANG)
  .filter((f) => f.endsWith(".json") && f !== "index.json");

let anadidas = 0;
let yaEstaban = 0;

for (const fichero of ficheros) {
  const p = path.join(LANG, fichero);
  const datos = JSON.parse(fs.readFileSync(p, "utf8"));
  if (!datos[seccion] || typeof datos[seccion] !== "object") {
    console.log(`  ${fichero}: la seccion "${seccion}" no existe, se salta`);
    continue;
  }
  if (datos[seccion][subClave] !== undefined) {
    yaEstaban++;
    continue;
  }
  // Se respeta el orden del fichero de espanol: la clave se inserta justo
  // despues de la anterior, para que el JSON se lea igual en todos.
  const clavesEs = Object.keys(es[seccion]);
  const indice = clavesEs.indexOf(subClave);
  const anterior = indice > 0 ? clavesEs[indice - 1] : null;
  const nuevo = {};
  for (const [k, v] of Object.entries(datos[seccion])) {
    nuevo[k] = v;
    if (anterior && k === anterior) {
      nuevo[subClave] = texto;
    }
  }
  if (!(subClave in nuevo)) {
    nuevo[subClave] = texto;
  }
  datos[seccion] = nuevo;
  fs.writeFileSync(p, JSON.stringify(datos, null, 2) + "\n");
  anadidas++;
}

console.log(
  `anadidas ${anadidas}, ya estaban ${yaEstaban} (de ${ficheros.length} idiomas)`,
);
console.log(`texto: ${JSON.stringify(texto)}`);

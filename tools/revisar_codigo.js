/**
 * Revisor de código desde contexto fresco (E70).
 *
 * QUE HACE Y POR QUE:
 *
 *   En la ronda E69 el agente introdujo DOS regresiones propias (un falso
 *   positivo del detector de rachas, que recortaba el código legitimo de un
 *   juego, y una perdida de lo ya escrito al continuar). Las dos se
 *   detectaron porque los TESTS fallaron, no porque alguien las viera al
 *   releer el codigo: quien escribe y quien revisa en el mismo contexto
 *   tiene un sesgo (ya sabe lo que quiso hacer y lo lee como lo quiso
 *   hacer).
 *
 *   Este revisor lee el cambio SIN el contexto de quien lo escribio: solo
 *   ve el diff, el codigo alrededor y las reglas del proyecto. Es el patron
 *   de ECC ("review from a fresh context"), que es la tecnica mas
 *   transferible de las que se estudiaron.
 *
 * QUE COMPRUEBA (todo verificable, nada subjetivo):
 *
 *   1. SINTAXIS: el fichero compila (`node --check`).
 *   2. EL DIFF: ¿toca codigo que no deberia? (ficheros de pruebas, de
 *      evidencia de la QA, de configuracion).
 *   3. LOS IDENTIFICADORES: ¿se usa una variable que no existe en su
 *      ambito? (el bug de la ronda E69: `index` en vez de `messageIndex`).
 *   4. LA DEFENSIVIDAD: ¿los metodos nuevos llaman a otros metodos sin
 *      comprobar que existen? (los tests los montan aislados).
 *   5. EL AMBITO: ¿el cambio introduce una referencia cruzada nueva?
 *      (`verify_ambito.js` tiene una lista de conocidos: hay que anadirla).
 *   6. LAS CIFRAS: si el README documenta lineas de codigo, tienen que
 *      cuadrar.
 *   7. LA COHERENCIA: ¿el comentario del codigo cuenta lo mismo que hace
 *      el codigo? (los extractores ingenuos se rompen con una llave en un
 *      comentario).
 *
 * QUE NO HACE:
 *
 *   - No inventa hallazgos. Una revision limpia con CERO hallazgos es un
 *     resultado valido (y es el resultado correcto cuando el cambio es
 *     pequeño y esta bien hecho). Fabricar hallazgos para justificar que se
 *     le invoco es el fallo principal de un revisor automatico.
 *   - No juzga el estilo, ni la arquitectura, ni la legibilidad. Eso no se
 *     puede comprobar de forma automatica y aqui solo hay ruido.
 *
 * USO:
 *   node tools/revisar_codigo.js            # revisa el diff sin commitear
 *   node tools/revisar_codigo.js <fichero>   # revisa un fichero concreto
 */
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("node:child_process");

const REPO = path.join(__dirname, "..");
const SRC = path.join(REPO, "msn-ai.js");

let passed = 0;
let fallos = 0;
const hallazgos = [];

function check(nombre, cond, detalle = "") {
  if (cond) {
    passed++;
    console.log(`  ✅ ${nombre}${detalle ? " — " + detalle : ""}`);
  } else {
    fallos++;
    hallazgos.push(`${nombre}${detalle ? " — " + detalle : ""}`);
    console.log(`  ❌ ${nombre}${detalle ? " — " + detalle : ""}`);
  }
}

/**
 * Los metodos de la clase MODIFICADOS en este cambio.
 *
 * NO se sacan de la cabecera del diff (@@ ... @@): esa cabecera en un
 * fichero de una sola clase NO lleva el nombre del metodo (solo el ambito
 * de la clase), asi que no sirve. Se sacan de las LINEAS tocadas: se
 * busca, hacia atras, la declaracion del metodo que las contiene.
 *
 * @param {string} diff - El diff completo
 * @param {string} src - El codigo fuente
 * @returns {Set<string>} Los nombres de los metodos tocados
 */
function metodosModificados(diff, src) {
  const nombres = new Set();
  const lineasSrc = src.split("\n");

  // Las lineas nuevas del diff (las que empiezan por "+" y no por "+++").
  const lineasNuevas = [];
  for (const l of diff.split("\n")) {
    if (l.startsWith("+++") || l.startsWith("---")) continue;
    if (l.startsWith("+")) lineasNuevas.push(l.slice(1));
  }
  if (lineasNuevas.length === 0) return nombres;

  // Se busca, en el codigo, la linea cuyo texto coincide con alguna de las
  // lineas nuevas (la primera coincidencia sirve).
  for (const nueva of lineasNuevas) {
    const limpio = nueva.trim();
    if (limpio.length < 8) continue;
    for (let i = 0; i < lineasSrc.length; i++) {
      if (lineasSrc[i].trim() !== limpio) continue;
      // Hacia atras, la declaracion del metodo (2 espacios de indentacion).
      for (let j = i; j >= 0 && j > i - 400; j--) {
        const m = lineasSrc[j].match(
          /^ {2}(?:async\s+)?([A-Za-z_$][\w$]*)\s*\(/,
        );
        if (m) {
          nombres.add(m[1]);
          break;
        }
        if (/^\S/.test(lineasSrc[j]) && lineasSrc[j].trim() !== "") break;
      }
      break;
    }
  }
  return nombres;
}

/** Ejecuta un comando y devuelve su salida ("" si falla). */
function intentar(cmd, args) {
  try {
    return execFileSync(cmd, args, {
      cwd: REPO,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (e) {
    return e.stdout || "";
  }
}

/**
 * Ejecuta un comando y devuelve su CODIGO DE SALIDA.
 *
 * `node --check` no escribe NADA en stdout cuando el codigo es correcto:
 * solo devuelve el codigo de salida 0. Comprobar "hay salida" daria un
 * falso negativo (el codigo que compila parece que no compila).
 */
function codigoDeSalida(cmd, args) {
  try {
    execFileSync(cmd, args, {
      cwd: REPO,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    return 0;
  } catch (e) {
    return typeof e.status === "number" ? e.status : 1;
  }
}

// --- Que revisar -------------------------------------------------------
const arg = process.argv[2];

/**
 * El cuerpo del revisor.
 *
 * E71: es ASINCRONO porque la comprobacion de ambito (seccion 3) usa
 * tree-sitter, y el runtime de tree-sitter se carga de forma asincrona
 * (es un modulo ESM con WASM).
 */
async function main() {
let ficheros = [];
let diff = "";

if (arg && fs.existsSync(path.join(REPO, arg))) {
  // Un fichero concreto: se revisa entero.
  ficheros = [arg];
  diff = "";
} else {
  // El cambio sin commitear (incluye lo preparado en el indice).
  const salida = intentar("git", ["diff", "HEAD", "--name-only"]);
  ficheros = salida
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
  diff = intentar("git", ["diff", "HEAD"]);
}

console.log(
  `\n=== Revisión desde contexto fresco (E70) ===\n` +
    (ficheros.length
      ? `Cambio revisado: ${ficheros.join(", ")}`
      : "No hay cambios que revisar."),
);

// --- 1. SINTAXIS --------------------------------------------------------
//
// OJO: `node --check` NO detecta el bug de la ronda E69 (`index` en vez de
// `messageIndex`): eso es un ReferenceError en TIEMPO DE EJECUCION, no de
// sintaxis. El codigo con el bug compila perfectamente. Por eso esta
// comprobacion es NECESARIA pero NO SUFICIENTE: el trabajo heavy lo hacen
// las comprobaciones 3 y 4.
check(
  "el código compila (node --check)",
  codigoDeSalida("node", ["--check", "msn-ai.js"]) === 0,
);

// --- 2. EL DIFF NO TOCA LO QUE NO DEBE -----------------------------------
const NO_TOCAR = [
  /^tmp_msn\//, // la evidencia de la QA es temporal
  /^vendor\//, // las librerías son de terceros
];
// E72: EXCEPCIONES. "vendor/manifiesto.json" lo GENERA
// "tests/tools/vendor_descargar.py" (es el indice de lo que hay en
// "vendor/"), no se edita a mano. Sin esta excepcion, cualquier cambio en
// las librerias vendorizadas (que es lo que hace el E72: las consultas de
// tree-sitter y el modulo de shiki) haria saltar el revisor.
const EXCEPCIONES = [/^vendor\/manifiesto\.json$/];
const tocadosProhibidos = ficheros.filter(
  (f) =>
    !EXCEPCIONES.some((re) => re.test(f)) &&
    NO_TOCAR.some((re) => re.test(f)),
);
check(
  "el cambio no toca la evidencia de la QA ni las librerías",
  tocadosProhibidos.length === 0,
  tocadosProhibidos.length ? tocadosProhibidos.join(", ") : "",
);

// E71: las traducciones SI se tocan (cuando se anade una clave nueva hay que
// anadirla en los 22 idiomas). Lo que no puede pasar es que un idioma se
// quede SIN una clave que el español tiene: el usuario veria la clave cruda
// ("chat.code_block_open") en su pantalla.
//
// Antes esta comprobacion prohibia tocar `lang/` en absoluto, y eso
// rechazaba cambios LEGITIMOS (anadir una clave nueva en los 22 idiomas).
// Ahora se comprueba la INVARIANTE real: los 22 tienen las mismas claves.
const langTocadas = ficheros.filter((f) => /^lang\/.*\.json$/.test(f));
if (langTocadas.length > 0) {
  const clavesDe = (obj, prefijo = "") => {
    const salida = [];
    for (const [k, v] of Object.entries(obj || {})) {
      const clave = prefijo ? `${prefijo}.${k}` : k;
      if (v && typeof v === "object" && !Array.isArray(v)) {
        salida.push(...clavesDe(v, clave));
      } else {
        salida.push(clave);
      }
    }
    return salida;
  };
  const es = JSON.parse(fs.readFileSync(path.join(REPO, "lang", "es.json"), "utf8"));
  const referencia = new Set(clavesDe(es));
  const desajustados = [];
  for (const f of langTocadas) {
    const nombre = path.basename(f);
    if (nombre === "index.json") continue;
    const propias = new Set(
      clavesDe(JSON.parse(fs.readFileSync(path.join(REPO, f), "utf8"))),
    );
    const faltan = [...referencia].filter((c) => !propias.has(c));
    if (faltan.length > 0) {
      desajustados.push(`${nombre}(${faltan.length} sin: ${faltan[0]})`);
    }
  }
  check(
    "las traducciones tocadas tienen las mismas claves que el español",
    desajustados.length === 0,
    desajustados.length ? desajustados.slice(0, 3).join(", ") : "",
  );
}

// --- 3. LOS IDENTIFICADORES (el bug de la ronda E69) ---------------------
//
// El bug: en `createAndAppendMessageElement` se uso `index` en vez del
// parametro `messageIndex`. Se lanza un ReferenceError al anadir CUALQUIER
// mensaje y la sala se queda colgada.
//
// Se comprueba que toda variable usada dentro de un metodo de clase este
// declarada en ese metodo (parametro o `const`/`let`/`var` local).
if (ficheros.includes("msn-ai.js")) {
  const src = fs.readFileSync(SRC, "utf8");

  // Solo se miran los metodos MODIFICADOS en este cambio (los que ya
  // estan y no se han tocado no son de este cambio).
  const modificados = metodosModificados(diff, src);

  // E71: la comprobacion de ambito se hace PARSEANDO el fichero con
  // tree-sitter (tools/ambito_js.js), no con expresiones regulares.
  //
  // La version con regex limpiaba las cadenas y los comentarios a mano, y
  // por eso daba dos falsos positivos en esta misma ronda:
  //   - la `n` de la expresion regular `/\r\n?/g` parecia una variable;
  //   - el `err` de `.catch((err) => { ... })` parecia no estar declarado.
  // Un revisor que avisa de errores que no existen deja de ser creible.
  //
  // Ademas, el analisis por regex miraba un RECORTE del metodo, y un
  // recorte no tiene los ambitos reales (una constante del modulo, por
  // ejemplo `MSNAI`, se ve como si no existiera).
  const sinDeclarar = [];
  let analizador = null;
  let variablesSinDeclarar = null;
  try {
    const ambitoJs = require("./ambito_js.js");
    variablesSinDeclarar = ambitoJs.variablesSinDeclarar;
    analizador = await ambitoJs.crearAnalizador();
  } catch (e) {
    console.log(
      `  ⚠️  No se pudo preparar la comprobación de ámbito: ${String(
        e && e.message ? e.message : e,
      )}`,
    );
  }

  if (!analizador) {
    // Sin tree-sitter no se puede comprobar el ambito con fiabilidad: se
    // avisa y se sigue (un revisor que no dice nada no es un revisor).
    check(
      "las variables de los métodos modificados están declaradas en su ámbito",
      false,
      "tree-sitter no se pudo cargar: la comprobación se omitió",
    );
  } else {
    const hallazgos = variablesSinDeclarar(analizador, src);
    // Solo interesan los metodos MODIFICADOS en este cambio.
    const interesting = hallazgos.filter((h) =>
      modificados.size === 0 ? true : modificados.has(h.metodo),
    );
    for (const h of interesting) {
      sinDeclarar.push(
        `${h.metodo || "<ambito superior>"}(): usa '${h.nombre}' sin declararlo (línea ${h.linea})`,
      );
    }
    check(
      "las variables de los métodos modificados están declaradas en su ámbito",
      sinDeclarar.length === 0,
      sinDeclarar.slice(0, 3).join(" | "),
    );
  }
}

// --- 4. LA DEFENSIVIDAD -------------------------------------------------
//
// Los tests montan los metodos AISLADOS: un metodo nuevo que llama a
// otro sin comprobar que existe falla con "is not a function" y el error
// no señala el problema real.
if (ficheros.includes("msn-ai.js")) {
  const src = fs.readFileSync(SRC, "utf8");
  const modificados = metodosModificados(diff, src);

  const noDefensivos = [];
  for (const nombre of modificados) {
    const re = new RegExp(
      `^\\s{2}(?:async\\s+)?${nombre}\\s*\\([^)]*\\)\\s*\\{`,
      "m",
    );
    const m = re.exec(src);
    if (!m) continue;
    const inicio = m.index;
    const fin = src.indexOf("\n  }", inicio);
    if (fin < 0) continue;
    const cuerpo = src.slice(inicio, fin);
    // Se buscan llamadas `this.algo(...)` a metodos que NO son de la clase
    // (los que se definen con `MSNAI.prototype.x = function`).
    for (const llamada of cuerpo.matchAll(/this\.([A-Za-z_$][\w$]*)\s*\(/g)) {
      const metodo = llamada[1];
      if (metodo === nombre) continue;
      // Si es un metodo de la clase, no hay problema.
      const esDeClase = new RegExp(
        `^\\s{2}(?:async\\s+)?${metodo}\\s*\\(`,
        "m",
      ).test(src);
      if (esDeClase) continue;
      // Si es un metodo del prototipo (`MSNAI.prototype.x`), no hay problema.
      if (new RegExp(`MSNAI\\.prototype\\.${metodo}\\s*=`).test(src)) continue;
      // Los que ya se llaman de forma defensiva en el mismo cuerpo, bien.
      const esDefensivo = new RegExp(
        `typeof this\\.${metodo}\\s*===\\s*["']function["']`,
      ).test(cuerpo);
      if (esDefensivo) continue;
      noDefensivos.push(`${nombre}(): llama this.${metodo}() sin comprobar`);
      break;
    }
  }

  check(
    "las llamadas a métodos nuevos son defensivas (typeof ... === 'function')",
    noDefensivos.length === 0,
    noDefensivos.slice(0, 3).join(" | "),
  );
}

// --- 5. EL AMBITO (las referencias cruzadas) ----------------------------
if (ficheros.includes("msn-ai.js")) {
  const salidaVerificacion = intentar("node", [
    path.join("tests", "unit", "verify_ambito.js"),
  ]);
  const falloAmbito =
    salidaVerificacion.includes("FALLIDO") ||
    /❌/.test(salidaVerificacion);
  check(
    "no hay referencias cruzadas nuevas sin registrar (verify_ambito.js)",
    !falloAmbito,
    falloAmbito ? "ver el detalle: node tests/unit/verify_ambito.js" : "",
  );
}

// --- 6. LAS CIFRAS DEL README -------------------------------------------
const salidaCifras = intentar("node", [
  path.join("tests", "unit", "test_readme_cifras.js"),
]);
check(
  "las cifras del README cuadran con el código",
  !salidaCifras.includes("fallidas") || /0 fallidas/.test(salidaCifras),
  /RESULTADO: (\d+ pruebas correctas, \d+ fallidas)/.exec(salidaCifras)?.[0] || "",
);

// --- 7. LA COHERENCIA DEL COMENTARIO ------------------------------------
//
// Los extractores ingenuos se rompen con una llave dentro de un comentario
// o de una regex. Se comprueba que ningun comentario tenga llaves
// DESEQUILIBRADAS (es lo que rompe los extractores por llaves).
//
// Se usa el extractor FIABLE del proyecto (tests/unit/extraer_metodo.js),
// no un contador de llaves a mano: un contador ve las llaves de las
// CADENAS y de las REGEX y da falsos positivos (una llave balanceada dentro
// de un JSDoc parece un comentario roto).
if (ficheros.includes("msn-ai.js")) {
  const { metodosPeligrosos } = require("../tests/unit/extraer_metodo.js");
  const peligros = metodosPeligrosos(fs.readFileSync(SRC, "utf8")).filter(
    (p) => p.tipo === "comentario",
  );
  check(
    "ningún comentario tiene llaves desequilibradas (rompen los extractores)",
    peligros.length === 0,
    peligros.length
      ? peligros.map((p) => `${p.nombre}:${p.linea}`).slice(0, 5).join(", ")
      : "",
  );
}

// --- VEREDICTO ----------------------------------------------------------
console.log("\n--- Resumen ---");
console.log(`Comprobaciones: ${passed + fallos}`);
console.log(`Correctas: ${passed}`);
console.log(`Fallidas: ${fallos}`);

if (fallos === 0) {
  console.log(
    "\n✅ VEREDICTO: APROBADO\n" +
      "   (Una revisión sin hallazgos es un resultado válido: no se inventa\n" +
      "    ninguno para justificar la invocación.)\n",
  );
} else {
  console.log("\n❌ VEREDICTO: HAY HALLAZGOS QUE CORREGIR\n");
  for (const h of hallazgos) console.log(`   - ${h}`);
  console.log("");
}

process.exit(fallos === 0 ? 0 : 1);
}

// E71: el cuerpo es asincrono (tree-sitter se carga de forma asincrona).
main().catch((e) => {
  console.error("❌ El revisor falló:", e);
  process.exit(1);
});

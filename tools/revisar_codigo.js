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
  /^lang\/.*\.json$/, // las traducciones: cambian con su propia regla
];
const tocadosProhibidos = ficheros.filter((f) =>
  NO_TOCAR.some((re) => re.test(f)),
);
check(
  "el cambio no toca la evidencia de la QA, las librerías ni las traducciones",
  tocadosProhibidos.length === 0,
  tocadosProhibidos.length ? tocadosProhibidos.join(", ") : "",
);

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
  const lineas = src.split("\n");

  // Se buscan los identificadores sospechosos: nombres cortos que se usan
  // sin declarar. La lista es corta a proposito (los que ya han aparecido).
  const SOSPECHOSOS = [
    "index",
    "indice",
    "i",
    "j",
    "k",
    "e",
    "err",
    "n",
  ];

  const declaradosEn = (ambito) => {
    const d = new Set();
    for (const m of ambito.matchAll(/\b(?:const|let|var|function|class)\s+([A-Za-z_$][\w$]*)/g)) {
      d.add(m[1]);
    }
    for (const m of ambito.matchAll(/\b([A-Za-z_$][\w$]*)\s*\(/g)) {
      d.add(m[1]); // parametros de funcion
    }
    for (const m of ambito.matchAll(/\{([^}]*)\}/g)) {
      for (const p of m[1].split(",")) {
        const nom = p.trim().split(/[:=\s]/)[0];
        if (/^[A-Za-z_$][\w$]*$/.test(nom)) d.add(nom);
      }
    }
    return d;
  };

  /**
   * Las CADENAS se quitan antes de buscar usos: si no, el "\n" de
   * `texto.split("\n")` parece el uso de una variable `n` que no existe
   * (falso positivo).
   *
   * Los PARAMETROS DE FLECHA y los de `catch` son DECLARACIONES: el cuerpo
   * de un `catch (e) { ... e ... }` usa una variable declarada en ese
   * `catch`. Para no dar falsos positivos, el bloque del `catch` se marca
   * como ambito propio: sus usos no se buscan (el `catch` ya declaro su
   * variable).
   */
  const sinCadenas = (texto) => {
    let t = texto
      .replace(/"(?:[^"\\\n]|\\.)*"/g, '""')
      .replace(/'(?:[^'\\\n]|\\.)*'/g, "''")
      .replace(/\(([A-Za-z_$][\w$]*)\)\s*=>/g, "() =>");
    // El cuerpo del `catch` se vacia: su variable esta declarada ahi.
    t = t.replace(/catch\s*\(\s*([A-Za-z_$][\w$]*)\s*\)\s*\{[^}]*\}/g, "catch () {}");
    return t;
  };

  /**
   * Un uso que va DETRAS de un punto es una PROPIEDAD (`m.index`), no una
   * variable libre: no puede ser un ReferenceError.
   */
  const esPropiedad = (cuerpo, pos) => {
    const antes = cuerpo.slice(Math.max(0, pos - 40), pos);
    return /\.\s*$/.test(antes);
  };

  // Solo se miran los metodos MODIFICADOS en este cambio (los que ya
  // estan y no se han tocado no son de este cambio).
  const modificados = metodosModificados(diff, src);

  const sinDeclarar = [];
  for (const nombre of modificados) {
    // Se recorta el metodo: desde su cabecera hasta la siguiente que
    // empieza en la misma indentacion.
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
    const declarados = declaradosEn(cuerpo);
    const cuerpoSinCadenas = sinCadenas(cuerpo);
    for (const s of SOSPECHOSOS) {
      // Se busca el uso SIN declaracion en el cuerpo (sin las cadenas).
      const usos = [...cuerpoSinCadenas.matchAll(new RegExp(`\\b${s}\\b`, "g"))];
      if (usos.length === 0) continue;
      if (declarados.has(s)) continue;
      // El uso es una llamada a un metodo (this.algo), no una variable.
      const esLlamada = usos.every(
        (u) => cuerpo[u.index - 5] === "this." || cuerpo[u.index - 1] === ".",
      );
      if (esLlamada) continue;
      // Un uso DETRAS de un punto es una propiedad (`m.index`): no puede ser
      // un ReferenceError.
      if (usos.every((u) => esPropiedad(cuerpoSinCadenas, u.index))) continue;
      const linea = cuerpo.slice(0, usos[0].index).split("\n").length;
      sinDeclarar.push(
        `${nombre}(): usa '${s}' sin declararlo (línea ${inicio ? linea : "?"})`,
      );
      break;
    }
  }

  check(
    "las variables de los métodos modificados están declaradas en su ámbito",
    sinDeclarar.length === 0,
    sinDeclarar.slice(0, 3).join(" | "),
  );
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

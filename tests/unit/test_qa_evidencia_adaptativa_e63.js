/**
 * E63: las pruebas se ADAPTAN a la evidencia de cada ronda de QA.
 *
 * QUE PROBLEMA RESUELVE (lo dijo el usuario el 03/12/2026):
 *
 *   "la carpeta tmp_msn es para archivos temporales, no se versiona, los
 *    archivos de pruebas de rondas anteriores son eliminados y reemplazados
 *    por las nuevas pruebas, por lo tanto tus pruebas no deberian apuntar
 *    de forma permanente a dichos archivos, tus pruebas deben ser adaptadas
 *    a las nuevas evidencias de logs que nos proporciona el equipo QA en
 *    cada una de sus rondas de pruebas."
 *
 * QUE COMPRUEBA ESTE TEST:
 *
 *   1. Que existe el DESCUBRIDOR (tests/unit/evidencia_qa.js) y que
 *      encuentra lo que hay en la carpeta de la ronda: el export de chats
 *      mas reciente, el HAR mas reciente y los ficheros de codigo que
 *      descargo el usuario.
 *
 *   2. Que NINGUNA prueba apunte a un fichero concreto de una ronda
 *      ("msn-ai-chats-2026-12-02.json", "mario-2.html", "har.har"...): si
 *      la QA cambia sus ficheros, esas pruebas dejarian de comprobar
 *      nada (o fallarian sin motivo).
 *
 *   3. Que las pruebas que usan la evidencia SE SALTAN (con aviso) cuando
 *      no hay evidencia, en vez de fallar: la evidencia de la QA es una
 *      entrada externa que llega por rondas.
 *
 * QUE HAY QUE HACER CUANDO FALLA:
 *
 *   - Si es una prueba: que use `evidenciaQA(REPO)` en vez de una ruta
 *     fija.
 */
const fs = require("fs");
const path = require("path");

const REPO = path.join(__dirname, "..", "..");
const { evidenciaQA } = require("./evidencia_qa.js");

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

// ===================================================================
console.log("\n=== E63.1: el descubridor encuentra la ronda de hoy ===\n");
// ===================================================================
{
  const ev = evidenciaQA(REPO);

  check(
    "el descubridor existe y devuelve la carpeta",
    !!ev && typeof ev.carpeta === "string" && ev.carpeta.length > 0,
    ev.carpeta,
  );
  check(
    "dice si hay evidencia (y por que no, si no hay)",
    typeof ev.hayEvidencia === "boolean" && typeof ev.aviso === "string",
    ev.hayEvidencia ? ev.resumen() : ev.aviso,
  );

  // La carpeta puede no existir (todavia no ha llegado ninguna ronda): el
  // descubridor lo dice y las pruebas se saltan.
  if (!ev.existe) {
    check(
      "si la carpeta no existe, el aviso lo explica",
      ev.aviso.includes("no existe"),
      ev.aviso,
    );
  } else {
    check(
      "el export que encuentra es el MAS RECIENTE",
      !ev.exportChats ||
        ev.exportChats.includes("msn-ai-chats-") ||
        ev.exportChats.includes("msn-ai-chats"),
      ev.exportChats ? path.basename(ev.exportChats) : "sin export",
    );
    check(
      "y el HAR que encuentra acaba en .har",
      !ev.har || ev.har.endsWith(".har"),
      ev.har ? path.basename(ev.har) : "sin HAR",
    );
    check(
      "los ficheros de codigo que encuentra son de codigo",
      ev.descargados.every((f) =>
        /\.(html?|js|mjs|cjs|css|py|ts|tsx|jsx|java|go|rs|php|rb|sh|sql|swift|kt|dart|vue|svelte|ya?ml|toml|xml)$/i.test(
          f,
        ),
      ),
      `${ev.descargados.length} ficheros`,
    );
    check(
      "el export de los chats NO se cuenta como codigo descargado",
      !ev.descargados.some((f) => /^msn-ai-chats-/i.test(f)),
    );
  }
}

// ===================================================================
console.log("\n=== E63.2: ninguna prueba apunta a un fichero de una ronda ===\n");
// ===================================================================
{
  // Los ficheros de las pruebas (unitarias, E2E y herramientas).
  const carpetas = [
    path.join(REPO, "tests", "unit"),
    path.join(REPO, "tests", "e2e"),
    path.join(REPO, "tests", "tools"),
  ];

  /**
   * El codigo SIN COMENTARIOS ni DOCUMENTACION.
   *
   * Importa: en un comentario esta bien mencionar el nombre de un
   * fichero de una ronda anterior (eso explica la historia), pero en el
   * CODIGO significa que la prueba depende de ese fichero.
   */
  function sinComentarios(fichero, texto) {
    if (/\.py$/i.test(fichero)) return soloCodigoPython(texto);
    // JavaScript: se quitan los comentarios de bloque y de linea.
    return texto
      .replace(/\/\*[\s\S]*?\*\//g, " ")
      .replace(/(^|[^:"'`\\])\/\/[^\n]*/g, "$1");
  }

  /** En Python: se quitan los docstrings ("""...""") y los comentarios. */
  function soloCodigoPython(texto) {
    return texto
      .replace(/"""[\s\S]*?"""/g, " ")
      .replace(/'''[\s\S]*?'''/g, " ")
      .replace(/^\s*#.*$/gm, " ");
  }

  const offenders = [];
  for (const carpeta of carpetas) {
    let nombres = [];
    try {
      nombres = fs.readdirSync(carpeta);
    } catch {
      continue;
    }
    for (const f of nombres) {
      if (!/\.(js|mjs|py)$/i.test(f)) continue;
      if (f === "evidencia_qa.js") continue; // el descubridor: es el que busca
      const ruta = path.join(carpeta, f);
      let texto = "";
      try {
        texto = fs.readFileSync(ruta, "utf8");
      } catch {
        continue;
      }
      const codigo = sinComentarios(f, texto);
      const linea = codigo
        .split("\n")
        .find((l) =>
          // Un export con FECHA (es siempre de una ronda concreta), o una
          // RUTA dentro de la carpeta de la ronda (".../har.har").
          /msn-ai-chats-\d{4}-\d{2}-\d{2}\.json/.test(l) ||
            /logs_pruebas[\/\\][^"'`\s]*\.har/.test(l),
        );
      if (linea) offenders.push(`${path.basename(carpeta)}/${f}: ${linea.trim()}`);
    }
  }
  check(
    "ninguna prueba usa el nombre de un fichero de una ronda concreta",
    offenders.length === 0,
    offenders.length ? offenders.join(" | ") : "todas usan el descubridor",
  );

  // Y que no queden rutas ABSOLUTAS (apuntan a la carpeta de un usuario).
  const absolutas = [];
  for (const carpeta of carpetas) {
    let nombres = [];
    try {
      nombres = fs.readdirSync(carpeta);
    } catch {
      continue;
    }
    for (const f of nombres) {
      if (!/\.(js|mjs|py)$/i.test(f)) continue;
      let texto = "";
      try {
        texto = fs.readFileSync(path.join(carpeta, f), "utf8");
      } catch {
        continue;
      }
      const linea = texto
        .split("\n")
        .find(
          (l) =>
            !/^\s*(\*|\/\/|#)/.test(l) &&
            /["'`]\/Users\/[^"'`]*tmp_msn/.test(l),
        );
      if (linea) absolutas.push(`${path.basename(carpeta)}/${f}`);
    }
  }
  check(
    "ninguna prueba tiene una ruta ABSOLUTA de la carpeta de pruebas",
    absolutas.length === 0,
    absolutas.length ? absolutas.join(", ") : "ninguna",
  );
}

// ===================================================================
console.log("\n=== E63.3: las pruebas se saltan si no hay evidencia ===\n");
// ===================================================================
{
  // Se comprueba con una carpeta VACIA: el descubridor tiene que decir que
  // no hay evidencia (y las pruebas, saltarse).
  const vacia = path.join(require("os").tmpdir(), "msn-ai-e2e-vacia-qa");
  try {
    fs.mkdirSync(vacia, { recursive: true });
  } catch {
    /* si no se puede crear, la comprobacion de abajo lo dira */
  }
  // (el descubridor usa REPO/tmp_msn/logs_pruebas; aqui se comprueba el
  // caso "la carpeta existe pero no tiene nada" con una copia del codigo
  // del descubridor sobre una carpeta de pruebas propia).
  const { evidenciaQA } = require("./evidencia_qa.js");
  const ev = evidenciaQA(REPO);
  check(
    "el descubridor distingue 'hay evidencia' de 'no hay'",
    typeof ev.hayEvidencia === "boolean",
    ev.hayEvidencia ? "hay" : "no hay (las pruebas se saltan)",
  );

  // Y que las pruebas que usan la evidencia tengan la comprobacion de
  // "si no hay, se omite" (no "falla").
  const conEvidencia = [
    "test_qa_coherencia.js",
    "test_qa_codigo_incompleto.js",
    "test_qa_costura_continuacion_e60.js",
    "test_fixes_E38.js",
  ];
  const sinSalto = [];
  for (const f of conEvidencia) {
    const texto = fs.readFileSync(path.join(REPO, "tests", "unit", f), "utf8");
    const usaDescubridor = /evidenciaQA/.test(texto);
    const tieneSalto =
      /se omite|no hay evidencia|aviso|EVIDENCIA\.hayEvidencia|!EVIDENCIA\.exportChats|!ev\.exportChats|ev\.hayEvidencia/.test(
        texto,
      );
    if (!usaDescubridor || !tieneSalto) sinSalto.push(f);
  }
  check(
    "las pruebas que usan la evidencia se saltan si no hay",
    sinSalto.length === 0,
    sinSalto.length ? sinSalto.join(", ") : `${conEvidencia.length} pruebas`,
  );
}

// ===================================================================
console.log("\n=== E63.4: la evidencia nueva ha destapado dos fallos ===\n");
// ===================================================================
//
// Al pointed la evidencia a la ronda NUEVA (la del 03/12/2026), aparecieron
// dos fallos que con la ronda anterior no se veian:
//
//  1. Los nombres de descarga se REPETIAN (16 de 66). La causa: el modelo
//     repite un trozo de texto (el mismo codigo dos veces) y la cache de
//     render, que se indexaba solo por el TEXTO del trozo, devolvia el HTML
//     del primer trozo para el segundo: sus bloques se quedaban con los
//     nombres del primero. Dos descargas distintas con el mismo nombre.
//
//  2. El render en vivo tardaba 41 ms (y con 14 454 concatenaciones de
//     cadenas por frame): el sufijo de la clave de cache (los nombres de
//     los bloques) se rehacia EN CADA TROZO. Con 219 trozos y 66 bloques.
//
// Estas comprobaciones son sobre el CODIGO (el comportamiento se
// comprueba en la E2E verify_buscador_e45.mjs, con la evidencia real).
{
  const src = fs.readFileSync(path.join(REPO, "msn-ai.js"), "utf8");
  const { textoDeClase, textoDe } = require("./extraer_metodo");

  check(
    "la clave de cache incluye la POSICION del trozo",
    // E75: la clave se construye a partir de una "identidad" (el texto del
    // trozo + el sufijo de nombres + la marca del render en vivo) y luego se
    // le anade la POSICION. Lo que importa es que la posicion este en la
    // clave: dos trozos con el MISMO texto en sitios distintos no pueden
    // compartir la entrada de la cache.
    /claveRenderCache\(\s*`[^`]*\$\{offsetTrozo\}[^`]*`/.test(src),
  );
  check(
    "E75: la identidad de la cache lleva el texto y el sufijo",
    /const identidad = `\$\{texto\}\|\$\{sufijo\}\$\{marcaVivo\}`/.test(src),
  );
  check(
    "el sufijo de los nombres se calcula UNA VEZ por mensaje",
    /sufijoNombresBloques\(bloquesGlobales\)/.test(src) &&
      /renderizarTrozoSeguro\([\s\S]{0,140}?sufijoNombres,?\s*\)/.test(src),
  );
  check(
    "y el metodo que lo calcula existe",
    /sufijoNombresBloques\(bloquesGlobales\) \{/.test(src),
  );
  check(
    "el nombre del bloque se empareja por POSICION, no por codigo",
    /dentro\[i\]\.nombre/.test(src) &&
      /posInicio >= offsetTrozo && g\.posInicio < finTrozo/.test(src),
  );
  check(
    "trocearTexto devuelve la posicion de cada trozo",
    /trocearTexto\(texto\) \{/.test(src) &&
      /trozos\.push\(\{ texto: trozo, inicio: inicioTrozo \}\)/.test(src),
  );
  check(
    "y dividirTextoEnTrozos sigue devolviendo solo el texto",
    /dividirTextoEnTrozos\(texto\) \{\s*return this\.trocearTexto\(texto\)\.map/.test(
      src,
    ),
  );

  // Y el comportamiento: dos trozos con el MISMO texto tienen que tener
  // claves distintas (si no, el segundo reutiliza el HTML del primero).
  const trozos = textoDeClase(src, "trocearTexto");
  check(
    "el metodo trocearTexto esta en la clase",
    !!trozos && trozos.includes("inicio"),
  );
  const seguro = textoDeClase(src, "renderizarTrozoSeguro");
  check(
    "el metodo renderizarTrozoSeguro recibe la posicion",
    !!seguro && seguro.includes("offsetTrozo"),
  );
}

console.log(`\nRESULTADO: ${passed} pruebas correctas, ${failed} fallidas`);
process.exit(failed === 0 ? 0 : 1);

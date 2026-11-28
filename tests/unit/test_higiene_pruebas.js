/**
 * Higiene de las pruebas: NO deben dejar basura en el equipo del usuario.
 *
 * Se Перdio la costumbre de comprobar esto y salio caro: la prueba que
 * exporta un chat (verify_vivo_y_export.mjs) interceptaba el blob, pero
 * dejaba que la app pulsara el enlace de descarga. El navegador guardaba
 * el fichero DE VERDAD en la carpeta de Descargas del usuario. Como la
 * prueba se ejecuto muchas veces, se llegaron a acumular 30 ficheros
 * "chat-*.txt" ahi, con nombres larguisimos y numeritos "(12)", "(13)"...
 *
 * Estas comprobaciones vigilan las DOS barreras:
 *   1. el navegador de las pruebas tiene las descargas denegadas;
 *   2. las pruebas que exportan interceptan el click del enlace.
 */
const fs = require("fs");
const path = require("path");

const REPO = path.join(__dirname, "..", "..");
const read = (p) => fs.readFileSync(path.join(REPO, p), "utf8");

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
console.log("\n=== HIGIENE.1: el navegador de pruebas no descarga nada ===\n");
// ===================================================================
{
  const helper = read("tests/e2e/helper_cdp.mjs");
  check(
    "el helper deniega las descargas del navegador",
    /Browser\.setDownloadBehavior/.test(helper) &&
      /behavior:\s*"deny"/.test(helper),
  );
  check(
    "y lo hace al conectar (antes de que la prueba haga nada)",
    /setDownloadBehavior[\s\S]{0,400}deny/.test(helper) ||
      /deny[\s\S]{0,400}setDownloadBehavior/.test(helper),
  );
}

// ===================================================================
console.log("\n=== HIGIENE.2: las pruebas que exportan no pulsan el enlace ===\n");
// ===================================================================
{
  // Todas las pruebas E2E que llaman a exportCurrentChat().
  const dir = path.join(REPO, "tests", "e2e");
  const queExportan = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".mjs"))
    .filter((f) => /exportCurrentChat/.test(read(path.join("tests/e2e", f))));

  check(
    "hay pruebas que exportan (si no, este test no vigilaria nada)",
    queExportan.length > 0,
    `${queExportan.length} pruebas: ${queExportan.join(", ")}`,
  );

  const sinProteccion = [];
  for (const f of queExportan) {
    const src = read(path.join("tests/e2e", f));
    // Se protege si intercepta el click del ancla O si el blob que crea es
    // un stub (con "blob:fake" el href no es valido y no hay descarga).
    const interceptaClick = /HTMLAnchorElement\.prototype\.click/.test(src);
    const blobStub = /blob:(fake|stub)/.test(src);
    if (!interceptaClick && !blobStub) sinProteccion.push(f);
  }
  check(
    "ninguna deja que el navegador descargue el fichero de verdad",
    sinProteccion.length === 0,
    sinProteccion.length ? sinProteccion.join(", ") : "todas protegetidas",
  );

  // Y el caso concreto que llenaba la carpeta de descargas.
  const vivo = read("tests/e2e/verify_vivo_y_export.mjs");
  check(
    "la prueba que exportaba el chat intercepta el click",
    /HTMLAnchorElement\.prototype\.click/.test(vivo),
  );
}

// ===================================================================
console.log("\n=== HIGIENE.3: las pruebas no dejan ficheros en el equipo ===\n");
// ===================================================================
{
  const helper = read("tests/e2e/helper_cdp.mjs");
  check(
    "el perfil del navegador headless se borra al terminar",
    /rmSync\(userDataDir/.test(helper),
  );
  check(
    "y tambien si la prueba se interrumpe",
    /SIGINT[\s\S]{0,400}rmSync\(userDataDir/.test(helper),
  );
  check(
    "el perfil se crea en /tmp (no en la carpeta del usuario)",
    /\/tmp\/cdp-profile-msnai-/.test(helper),
  );

  // Ninguna prueba debe escribir en la carpeta de descargas del sistema.
  const dir = path.join(REPO, "tests", "e2e");
  const sospechosos = [];
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".mjs"))) {
    const src = read(path.join("tests/e2e", f));
    if (/Downloads/.test(src)) sospechosos.push(f);
  }
  check(
    "ninguna prueba menciona la carpeta de descargas del sistema",
    sospechosos.length === 0,
    sospechosos.length ? sospechosos.join(", ") : "0 casos",
  );
}

console.log(`\nRESULTADO: ${passed} pruebas correctas, ${failed} fallidas`);
process.exit(failed === 0 ? 0 : 1);

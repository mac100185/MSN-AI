/**
 * E85: la ronda de QA del 16/12/2026 (Windows).
 *
 * QUE PASABA (medido en los chats, la captura y el informe de la QA):
 *
 *   1. El HTML del modelo se pinnaba como una PAGINA WEB dentro del chat.
 *      Una respuesta que EXPLICABA un HTML ("...con la etiqueta `<html>` y
 *      define el lenguaje...")在职 el lanzador creia que el modelo habia
 *      entregado un documento entero y envolvia todo lo que venia despues en
 *      una valla: el usuario veia media respuesta como un bloque de codigo
 *      gigante y SIN palabras clave (es prosa, no codigo).
 *
 *   2. Un turno que se agota con el codigo A MEDIAS no se marcaba como
 *      incompleto: el mensaje llevaba el aviso de error pero NO el boton de
 *      "Continuar", y el usuario se quedaba con un fichero cortado a media
 *      linea ("// Calculamos deriv") sin forma de pedir el resto.
 *
 *   3. El lanzador de WINDOWS comprobaba la salud del servidor pidiendo la
 *      RAIZ ("/"): los dos servidores del proyecto responden 404 a proposito
 *      (por seguridad no se sirve el proyecto entero). Con la raiz, el
 *      lanzador decia "El servidor puede no estar respondiendo correctamente"
 *      y volcaba por pantalla el HTML de la pagina de error (con su CSS),
 *      aunque el servidor estuviese PERFECTO.
 *
 * QUE SE COMPRUEBA AQUI:
 *
 *   A. Que una respuesta que menciona `<html>` en linea NO se parta en dos.
 *   B. Que un documento HTML de verdad (con el ancla al principio de una
 *      linea) SI se proteja.
 *   C. Que un turno con la valla abierta se detecte como incompleto.
 *   D. Que el lanzador de Windows pida la pagina de la app, no la raiz.
 */
const fs = require("fs");
const path = require("path");
const {
  crearInformador,
  crearApp,
  crearDom,
  crearTraductor,
  montarConDependencias,
} = require("./qa_helpers.js");

(async function main() {
  const { check, seccion, resumen } = crearInformador("E85");

  const REPO = path.join(__dirname, "..", "..");
  const SRC = fs.readFileSync(path.join(REPO, "msn-ai.js"), "utf8");
  const WIN = fs.readFileSync(
    path.join(REPO, "windows", "start-msnai.ps1"),
    "utf8",
  );

  const app = crearApp({
    dom: crearDom(),
    stubs: { settings: {}, chats: [], t: crearTraductor() },
  });
  app.settings = { sendReasoning: false };
  montarConDependencias(app, [
    "envolverHtmlSinValla",
    "envolverDocumentosSinValla",
    "envolverParaMostrar",
    "analizarVallas",
    "turnoIncompletoPorCodigoAbierto",
  ]);

  const T = String.fromCharCode(96);
  const FENCE = T + T + T;

  // ===================================================================
  seccion("E85.1: una respuesta que HABLA de HTML no se parte");

  // El caso real de la QA (llama3.2 sobre el visor de imagenes): prosa que
  // menciona las etiquetas en linea y termina en un aviso.
  const mensajeQA = [
    "El archivo proporcionado es un archivo HTML que contiene el codigo fuente de una aplicacion de visor de imagenes.",
    "",
    "**Estructura y formato**",
    "",
    "El archivo comienza con la etiqueta `<html>` y define el lenguaje como espanol (`<html lang=\"es\">`).",
    "",
    "**Elementos y eventos**",
    "",
    "*   `<header>`, que define la seccion de encabezado de la pagina.",
    "*   `<button>`, que define un boton con el que se puede interactuar.",
    "*   `<input>`, que define un campo de texto.",
    "*   `<script>`, que define un script que se ejecuta en el navegador.",
    "",
    "En resumen, el archivo contiene una estructura clasica para una pagina web.",
  ].join("\n");

  check(
    "el mensaje de la QA menciona '<html>' en linea",
    /`<html>`/.test(mensajeQA),
  );

  const protegido = app.envolverHtmlSinValla(mensajeQA);
  check(
    "el mensaje NO se envuelve en una valla (se queda entero como prosa)",
    protegido === mensajeQA,
    protegido === mensajeQA
      ? "intacto"
      : `ha cambiado (${mensajeQA.length} -> ${protegido.length})`,
  );
  check(
    "y no aparece ninguna valla nueva",
    !protegido.includes(FENCE),
  );

  // Un documento HTML de VERDAD (el ancla al principio de una linea) si se
  // protege: es lo que evita que se pierda el codigo.
  const documentoReal = [
    "Aqui tienes el archivo:",
    "",
    "<!DOCTYPE html>",
    '<html lang="es">',
    "<head>",
    "  <title>Visor</title>",
    "</head>",
    "<body>",
    "  " + "<p>hola</p>",
    "  " + "<!-- relleno para llegar a los 2000 caracteres -->".repeat(40),
    "</body>",
    "</html>",
  ].join("\n");
  const protegidoReal = app.envolverHtmlSinValla(documentoReal);
  check(
    "un documento HTML de verdad SI se envuelve en una valla",
    protegidoReal.includes(FENCE) && protegidoReal !== documentoReal,
    protegidoReal.includes(FENCE) ? "envuelto" : "NO envuelto",
  );
  check(
    "y el documento no se pierde (esta dentro de la valla)",
    protegidoReal.includes("<!DOCTYPE html>"),
  );

  // Y con el camino completo de la app.
  const viaApp = app.envolverParaMostrar(mensajeQA, false);
  check(
    "el camino de la app tampoco lo parte",
    viaApp === mensajeQA,
  );

  // ===================================================================
  seccion("E85.2: un turno con el codigo a medias se detecta");

  check(
    "existe turnoIncompletoPorCodigoAbierto",
    typeof app.turnoIncompletoPorCodigoAbierto === "function",
  );

  const cortado = [
    "Aqui tienes el archivo:",
    "",
    FENCE + "html",
    "<!DOCTYPE html>",
    "<html>",
    "<script>",
    "  // Calculamos deriv",
  ].join("\n");
  check(
    "un bloque de codigo ABIERTO se detecta como incompleto",
    app.turnoIncompletoPorCodigoAbierto(cortado) === true,
  );

  const completo = [
    "Aqui tienes el archivo:",
    "",
    FENCE + "html",
    "<!DOCTYPE html>",
    "<html>",
    "</html>",
    FENCE,
  ].join("\n");
  check(
    "un bloque de codigo CERRADO no se marca como incompleto",
    app.turnoIncompletoPorCodigoAbierto(completo) === false,
  );
  check(
    "un texto sin codigo tampoco",
    app.turnoIncompletoPorCodigoAbierto("Solo prosa.") === false,
  );
  check(
    "un texto vacio tampoco",
    app.turnoIncompletoPorCodigoAbierto("") === false,
  );

  // Y que el camino del error lo use de verdad.
  const iDecision = SRC.indexOf("turnoIncompletoPorCodigoAbierto(");
  const iMarca = SRC.indexOf('aiMessage.truncated = true;', iDecision);
  check(
    "el camino del error marca el mensaje como incompleto",
    iDecision > 0 && iMarca > iDecision,
    `decision=${iDecision}, marca=${iMarca}`,
  );
  check(
    "y conserva el aviso de error aparte (E38)",
    /vallaAbierta[\s\S]{0,900}aiMessage\.errorNotice = errorMsg;/.test(SRC),
  );

  // ===================================================================
  seccion("E85.3: el lanzador de Windows pide la pagina de la app");

  check(
    "el lanzador comprueba '/msn-ai.html'",
    WIN.includes('/msn-ai.html"'),
  );
  check(
    "el lanzador NO pide la raiz (que da 404 en los dos servidores)",
    !/\$testUrl\s*=\s*"http:\/\/localhost:\$script:ServerPort"/.test(WIN),
  );
  check(
    "el aviso del servidor no vuelca el HTML de la respuesta",
    /Error: \$\(\$excepcion\.Message\)/.test(WIN),
  );
  check(
    "el valor de retorno de Open-Application se descarta (no sale un 'False' suelto)",
    /\$null = Open-Application/.test(WIN),
  );
  check(
    "y la URL base se deja puesta siempre (nunca '/msn-ai.html' sin host)",
    (WIN.match(/\$script:ServerUrl = "http:\/\/localhost:\$script:ServerPort"/g) || [])
      .length >= 2,
  );

  console.log("");
  resumen();
})();

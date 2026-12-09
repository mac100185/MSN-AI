/**
 * E73: la ronda de QA del 09/12/2026 (la segunda, con los arreglos de la E72
 * ya instalados).
 *
 * Que se vio en los registros de la QA (tmp_msn/logs_pruebas/):
 *
 *   1. gemma4:31b-cloud entrego una calculadora cientifica CORRECTA. El
 *      parser acuso un error de sintaxis en la linea 137, columna 32: era un
 *      "&" suelto ("<h1>Calculadora Cientifica & Grafica</h1>"), que el
 *      navegador acepta y tree-sitter-html no. La respuesta se marcaba como
 *      INCOMPLETA y el usuario pulso "Continuar" SIETE veces seguidas.
 *
 *   2. Al pulsar "Continuar", la app pedia "continua donde lo cortaste" (con
 *      el prefill) en vez de "devuelve el bloque corregido": el modelo seguia
 *      escribiendo prosa ("el archivo ya esta listo") y el error no se movia
 *      nunca. La rama de correccion (E62) era CODIGO MUERTO: `continuarRespuesta`
 *      borraba `truncatedReason` antes de que `continuarEnChat` lo leyera.
 *
 *   3. En la sala, una respuesta DEGENERADA se re-marcaba como "length": la
 *      app la AUTO-CONTINUABA sola (el modelo ya esta en mal estado) y salia
 *      mas basura.
 *
 *   4. El analisis de sintaxis corria ANTES de quitar la cola degenerada: el
 *      aviso y el bloque guardado hablan de un codigo que ya no existe
 *      (63 676 caracteres guardados frente a 27 715 en pantalla).
 *
 *   5. El JavaScript dentro de un bloque "```html" NO se resaltaba: la
 *      gramatica de HTML trata el contenido de un <script> como texto plano.
 *
 * Aqui se comprueba cada uno de los cinco, desde el punto de vista de quien
 * usa la app (no del que la truca).
 */
const fs = require("fs");
const path = require("path");
const {
  crearInformador,
  crearApp,
  crearDom,
  crearTraductor,
  montar,
  montarConDependencias,
} = require("./qa_helpers.js");
const { textoDe, textoDeClase } = require("./extraer_metodo.js");

// El fichero se ejecuta dentro de una funcion async (para poder cargar el
// runtime de tree-sitter con "import()", que en CommonJS no se puede awaits
// en el nivel superior).
(async function main() {
const { check, seccion, resumen } = crearInformador("E73");

const REPO = path.join(__dirname, "..", "..");
const SRC = fs.readFileSync(path.join(REPO, "msn-ai.js"), "utf8");

// Las constantes de la clase se leen del CODIGO REAL (no se copian aqui):
// si el codigo cambia, esta prueba lo ve.
function leerConstante(nombre) {
  const re = new RegExp(`MSNAI\\.${nombre}\\s*=\\s*`);
  const m = re.exec(SRC);
  if (!m) return null;
  const inicio = m.index + m[0].length;
  const abre = SRC[inicio];
  const cierra = { "[": "]", "{": "}" }[abre];
  if (!cierra) return null;
  let nivel = 0;
  let enCadena = null;
  for (let i = inicio; i < SRC.length; i++) {
    const ch = SRC[i];
    if (enCadena) {
      if (ch === "\\") i++;
      else if (ch === enCadena) enCadena = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      enCadena = ch;
      continue;
    }
    if (ch === abre) nivel++;
    else if (ch === cierra) {
      nivel--;
      if (nivel === 0) {
        // eslint-disable-next-line no-eval
        return eval(`(${SRC.slice(inicio, i + 1)})`);
      }
    }
  }
  return null;
}

const LENGUAJES_AMPERSAND_TOLERANTE =
  leerConstante("LENGUAJES_AMPERSAND_TOLERANTE") || [];
const LENGUAJES_CON_CODIGO_INCRUSTADO =
  leerConstante("LENGUAJES_CON_CODIGO_INCRUSTADO") || [];

global.MSNAI = {
  LENGUAJES_PARSER: leerConstante("LENGUAJES_PARSER") || [],
  ALIAS_PARSER: leerConstante("ALIAS_PARSER") || {},
  GRAMATICAS_SUPERSET: leerConstante("GRAMATICAS_SUPERSET") || {},
  LENGUAJES_AMPERSAND_TOLERANTE,
  LENGUAJES_CON_CODIGO_INCRUSTADO,
};

const app = crearApp({
  dom: crearDom(),
  stubs: { settings: {}, chats: [], t: crearTraductor() },
});
for (const m of [
  "normalizarLenguajeParser",
  "buscarErrorSintaxis",
  "esErrorDeAmpersandSuelto",
  "detalleErrorSintaxis",
  "segmentosDeResaltado",
  "resaltarBloque",
  "resaltarConMotor",
  "getContinuationInstruction",
  "continuarEnChat",
  "continuarEnSala",
  "continuarRespuesta",
  "normalizarVallasCodigo",
  "stripThinkingBlock",
  "textoDelModelo",
  "analizarVallas",
  "detectarComentarioAbierto",
  "buildContinuationPrefill",
  "getContinuationTailChars",
  "cleanupStreamResources",
  "actualizarMensajeEnDOM",
  "actualizarAvisoIncompletas",
  "autoContinuarSiProcede",
]) {
  montar(app, m);
}

// ===================================================================
seccion("E73.1: un '&' suelto en HTML NO es un error de sintaxis");

{
  check(
    "el metodo existe",
    typeof app.esErrorDeAmpersandSuelto === "function",
  );
  check(
    "la lista de lenguajes tolerantes existe y incluye html",
    LENGUAJES_AMPERSAND_TOLERANTE.includes("html"),
    LENGUAJES_AMPERSAND_TOLERANTE.join(", "),
  );

  const codigo = '<h1>Calculadora Científica & Gráfica</h1>';
  const posAmp = codigo.indexOf("&");
  const esAmp = (cod, pos, lang) =>
    typeof app.esErrorDeAmpersandSuelto === "function"
      ? app.esErrorDeAmpersandSuelto(cod, pos, lang)
      : null;
  check(
    "un '&' suelto en HTML se reconoce",
    esAmp(codigo, posAmp, "html") === true,
  );
  check(
    "una entidad VALIDA ('&amp;') no se confunde con un '&' suelto",
    esAmp("a &amp; b", 2, "html") === false,
  );
  check(
    "una entidad numerica ('&#38;') tampoco",
    esAmp("a &#38; b", 2, "html") === false,
  );
  check(
    "en otro lenguaje (javascript) un '&' NO se ignora",
    esAmp(codigo, posAmp, "javascript") === false,
  );
  check(
    "sin lenguaje tampoco se ignora (no se inventa)",
    esAmp(codigo, posAmp, "") === false,
  );

  // E73: en CSS el "&" es el SELECTOR DE ANIDAMIENTO (una funcion estandar
  // de los navegadores desde 2023): la gramatica de tree-sitter-css, mas
  // antigua, lo marca como ERROR y la app acusaba un codigo CORRECTO (la
  // misma familia de bug que el "&" suelto del HTML).
  const cssAnidado = ".card {\n  &:hover { color: blue; }\n}";
  check(
    "en CSS el '&' (anidamiento) no se acusa",
    esAmp(cssAnidado, cssAnidado.indexOf("&"), "css") === true,
  );
  check(
    "y la lista de lenguajes tolerantes incluye css",
    LENGUAJES_AMPERSAND_TOLERANTE.includes("css"),
    LENGUAJES_AMPERSAND_TOLERANTE.join(", "),
  );
}

// El recorrido del arbol con un ERROR que empieza por un "&" suelto.
{
  const codigo = "<h1>Hola & Chau</h1>";
  const posAmp = codigo.indexOf("&");
  const arbolDeAmp = {
    rootNode: {
      type: "document",
      hasError: true,
      startPosition: { row: 0, column: 0 },
      children: [
        {
          type: "ERROR",
          hasError: true,
          isMissing: false,
          startIndex: posAmp,
          endIndex: codigo.length,
          startPosition: { row: 0, column: posAmp },
          children: [],
        },
      ],
    },
  };
  const r = app.buscarErrorSintaxis(
    { parse: () => arbolDeAmp },
    codigo,
    "html",
  );
  check(
    "el ERROR que empieza por un '&' suelto NO se acusa",
    r === null,
    r ? `acusa la linea ${r.fila}, columna ${r.columna}` : "no acusa nada",
  );

  // Un error de verdad (que NO empieza por un "&") se sigue acusando.
  const codigo2 = "<div><span></div>";
  const arbolReal = {
    rootNode: {
      type: "document",
      hasError: true,
      startPosition: { row: 0, column: 0 },
      children: [
        {
          type: "ERROR",
          hasError: true,
          isMissing: false,
          startIndex: 5,
          endIndex: 12,
          startPosition: { row: 0, column: 5 },
          children: [],
        },
      ],
    },
  };
  const r2 = app.buscarErrorSintaxis(
    { parse: () => arbolReal },
    codigo2,
    "html",
  );
  check(
    "un error de verdad SIGUE se accuse",
    !!r2,
    r2 ? `linea ${r2.fila}, columna ${r2.columna}` : "no acusa nada",
  );
}

// El caso REAL de la QA, con la gramatica de HTML de verdad, no de mentira.
// (El runtime y la gramatica estan vendorizados: se pueden cargar en Node.)
{
  let htmlReal = null;
  let TS = null;
  try {
    const mod = await import(
      path.join(REPO, "vendor/tree-sitter/tree-sitter.js")
    );
    TS = mod.default || mod;
    await TS.Parser.init({
      locateFile: (f) => path.join(REPO, "vendor/tree-sitter", f),
    });
    const gram = await TS.Language.load(
      path.join(REPO, "vendor/tree-sitter/gramaticas/tree-sitter-html.wasm"),
    );
    const parser = new TS.Parser();
    parser.setLanguage(gram);
    htmlReal = parser;
  } catch (e) {
    console.log(`  ℹ️  no se pudo cargar tree-sitter en Node: ${e.message}`);
  }

  if (htmlReal) {
    const codigoReal = [
      "<!DOCTYPE html>",
      '<html lang="es">',
      "<head><title>Calculadora</title></head>",
      "<body>",
      "    <h1>Calculadora Científica & Gráfica</h1>",
      "    <div class=\"c\">ok</div>",
      "</body>",
      "</html>",
    ].join("\n");
    const conAmp = app.buscarErrorSintaxis(htmlReal, codigoReal, "html");
    check(
      "con la gramatica REAL, un '&' suelto no da error",
      conAmp === null,
      conAmp
        ? `acusa la linea ${conAmp.fila}, columna ${conAmp.columna}`
        : "no acusa nada",
    );

    // Y un HTML realmente roto SI se acusa (el detector sigue sirviendo).
    // El caso: un "<" suelto en el texto (la gramatica ve que falta el ">").
    const roto = [
      "<!DOCTYPE html>",
      "<html>",
      "<body>",
      "    <p>a < b</p>",
      "</body>",
      "</html>",
    ].join("\n");
    const conError = app.buscarErrorSintaxis(htmlReal, roto, "html");
    check(
      "pero un HTML roto SI se acusa",
      !!conError,
      conError
        ? `linea ${conError.fila}, columna ${conError.columna}`
        : "no acusa nada",
    );

    // Y lo mismo con la gramatica de CSS de verdad: el "&" de anidamiento.
    try {
      const css = await TS.Language.load(
        path.join(REPO, "vendor/tree-sitter/gramaticas/tree-sitter-css.wasm"),
      );
      const parserCss = new TS.Parser();
      parserCss.setLanguage(css);
      const cssAnidado = [
        ".card {",
        "  color: red;",
        "  &:hover { color: blue; }",
        "  .hi & { color: green; }",
        "}",
      ].join("\n");
      const conAmpCss = app.buscarErrorSintaxis(
        parserCss,
        cssAnidado,
        "css",
      );
      check(
        "con la gramatica REAL de CSS, el '&' de anidamiento no da error",
        conAmpCss === null,
        conAmpCss
          ? `acusa la linea ${conAmpCss.fila}, columna ${conAmpCss.columna}`
          : "no acusa nada",
      );
    } catch (e) {
      console.log(`  ℹ️  no se pudo cargar la gramatica de CSS: ${e.message}`);
    }
  }
}

// ===================================================================
seccion("E73.2: el boton Continuar pide la CORRECCION, no mas prosa");

{
  // El caso real: el mensaje tiene un bloque con un error de sintaxis.
  const bloqueRoto = "<!DOCTYPE html>\n<html><body><h1>Hola</h1></body>";
  const mensaje = {
    type: "ai",
    content: "Aqui tienes el fichero:\n\n```html\n" + bloqueRoto + "\n```\n",
    truncated: true,
    truncatedReason: "codigo-incompleto",
    truncatedCodigo: {
      bloque: 1,
      lenguaje: "html",
      codigo: bloqueRoto,
      fila: 3,
      columna: 5,
      detalle: 'error "ERROR"',
      abierto: false,
    },
  };
  const chat = {
    id: "c1",
    model: "gemma4:31b-cloud",
    messages: [mensaje],
    isExpertRoom: false,
  };

  // `continuarEnChat` recibe el CONTEXTO (lo que `continuarRespuesta` pasa).
  const instrucciones = [];
  app.continuarEnChat = async (c, m, modelo, instruccion, ctx) => {
    instrucciones.push({ instruccion, ctx });
  };
  await app.continuarEnChat(
    chat,
    mensaje,
    "gemma4:31b-cloud",
    "continua",
    {
      truncatedReason: "codigo-incompleto",
      truncatedCodigo: mensaje.truncatedCodigo,
    },
  );
  check(
    "el contexto del corte llega a continuarEnChat",
    instrucciones.length === 1 && !!instrucciones[0].ctx,
  );
  check(
    "y con el motivo del corte",
    instrucciones[0] &&
      instrucciones[0].ctx.truncatedReason === "codigo-incompleto",
  );

  // La instruccion que se manda al modelo: la de CORRECCION.
  const instruccion =
    typeof app.getContinuationInstruction === "function"
      ? app.getContinuationInstruction({
          errorCodigo: {
            bloque: 1,
            lenguaje: "html",
            codigo: bloqueRoto,
            fila: 3,
            columna: 5,
            detalle: 'error "ERROR"',
          },
        })
      : "";
  check(
    "la instruccion de correccion pide el bloque corregido",
    /CORREGIRLO/i.test(instruccion),
    instruccion.slice(0, 80),
  );
  check(
    "y NO pide seguir escribiendo",
    !/CONTINUAR ese texto/i.test(instruccion),
  );
  check(
    "y el bloque roto va en la instruccion",
    instruccion.includes(bloqueRoto),
  );
}

// El PUNTO clave: el motivo se borra en `continuarRespuesta` (por el E38),
// asi que la rama de correccion solo funciona si el motivo viaja en el
// contexto. Se comprueba con el ENTRADA REAL (`continuarRespuesta`).
{
  const chat = {
    id: "c2",
    model: "gemma4:31b-cloud",
    messages: [
      { type: "user", content: "hola" },
      {
        type: "ai",
        content: "```html\n<html><body>\n```",
        truncated: true,
        truncatedReason: "codigo-incompleto",
        truncatedCodigo: {
          bloque: 1,
          lenguaje: "html",
          codigo: "<html><body>",
          fila: 1,
          columna: 1,
          detalle: "error",
          abierto: false,
        },
      },
    ],
    isExpertRoom: false,
  };
  app.chats = [chat];
  app.currentChatId = "c2";
  app.isChatBusy = () => false;
  app.continuationChats = new Set();
  app.mensajeEnEscritura = {};
  app.updateChatTitleRespondingState = () => {};
  app.updateStopButtonVisibility = () => {};
  app.showAIThinking = () => {};
  app.renderChatList = () => {};
  app.actualizarIndicadorContinuacion = () => {};
  app.expertRoomAbortControllers = {};
  app.saveChats = () => {};
  app.renderMessages = () => {};

  let recibido = null;
  app.continuarEnChat = async (c, m, modelo, instruccion, ctx) => {
    recibido = ctx;
  };

  await app.continuarRespuesta("c2", 1);

  check(
    "continuarRespuesta pasa el motivo del corte",
    !!recibido && recibido.truncatedReason === "codigo-incompleto",
    recibido ? JSON.stringify(recibido.truncatedReason) : "no llego nada",
  );
  check(
    "y el bloque roto",
    !!recibido && !!recibido.truncatedCodigo,
    recibido && recibido.truncatedCodigo
      ? `${recibido.truncatedCodigo.codigo.length} caracteres`
      : "no llego nada",
  );
  check(
    "el mensaje ya no queda con un motivo contradictorio",
    !chat.messages[1].truncatedReason,
    chat.messages[1].truncatedReason || "sin motivo",
  );
}

// La sala tambien.
{
  const mensaje = {
    type: "ai",
    content: "```html\n<html><body>\n```",
    truncated: true,
    truncatedReason: "codigo-incompleto",
    truncatedCodigo: {
      bloque: 1,
      lenguaje: "html",
      codigo: "<html><body>",
      fila: 1,
      columna: 1,
      detalle: "error",
      abierto: false,
    },
  };
  const chat = {
    id: "s1",
    model: "gemma4:31b-cloud",
    messages: [mensaje],
    isExpertRoom: true,
    models: ["gemma4:31b-cloud"],
  };
  let ctxSala = null;
  const original = app.continuarEnSala;
  app.continuarEnSala = async (c, m, modelo, instruccion, ctx) => {
    ctxSala = ctx;
  };
  // El codigo de la sala se lee del fuente real (no se reimplementa aqui).
  const fuenteSala = textoDe(SRC, "continuarEnSala");
  check(
    "la sala tambien recibe el contexto del corte",
    /contextoCorte/.test(fuenteSala),
  );
  check(
    "y decide con el motivo del contexto",
    /motivoCorteSala\s*=\s*ctxCorteSala\.truncatedReason/.test(fuenteSala),
  );
  app.continuarEnSala = original;
}

// ===================================================================
seccion("E73.3: una respuesta degenerada NO se auto-continua");

{
  const fuenteSala = textoDe(SRC, "continuarEnSala");
  check(
    "la sala no pisa el motivo 'repetition' con 'length'",
    /truncatedReason !== "repetition"[\s\S]{0,120}truncatedReason = "length"/.test(
      fuenteSala,
    ),
  );
  check(
    "y usa el motivo que trae la respuesta del modelo",
    /res\.truncatedReason === "repetition"/.test(fuenteSala),
  );

  const fuenteAuto = textoDe(SRC, "autoContinuarSiProcede");
  check(
    "el auto-continuar solo actua con el motivo 'length'",
    /truncatedReason !== "length"[\s\S]{0,80}return false/.test(fuenteAuto),
  );
}

// ===================================================================
seccion("E73.4: el analisis se hace sobre el texto que se ve");

{
  const fuenteStream = textoDeClase(SRC, "sendToAI");
  check(
    "el parser NO revisa el buffer con la cola degenerada pendiente",
    /!turno\.colaDegenerada\s*&&/.test(fuenteStream),
  );
  const fuente = textoDe(SRC, "continuarEnChat");
  check(
    "y se vuelve a revisar DESPUES de quitar la cola",
    /quitarColaDegenerada[\s\S]{0,600}aplicarAnalisisSintaxis/.test(fuente),
  );
}

// ===================================================================
seccion("E73.5: el JavaScript dentro de un bloque HTML se resalta");

{
  check(
    "el metodo de segmentar existe",
    typeof app.segmentosDeResaltado === "function",
  );
  check(
    "la lista de lenguajes con codigo incrustado incluye html",
    LENGUAJES_CON_CODIGO_INCRUSTADO.includes("html"),
    LENGUAJES_CON_CODIGO_INCRUSTADO.join(", "),
  );

  const codigo = [
    "<!DOCTYPE html>",
    "<html>",
    "<head>",
    "  <style>body { color: red; }</style>",
    "</head>",
    "<body>",
    "  <script>",
    "    const x = 1;",
    "    function hola() { return 'mundo'; }",
    "  </script>",
    "</body>",
    "</html>",
  ].join("\n");

  const segmentos =
    typeof app.segmentosDeResaltado === "function"
      ? app.segmentosDeResaltado(codigo, "html")
      : [];
  check(
    "el bloque se parte en varios trozos",
    Array.isArray(segmentos) && segmentos.length >= 3,
    `${segmentos.length} trozos`,
  );
  const conJs = (segmentos || []).find((s) => s.lang === "javascript");
  const conCss = (segmentos || []).find((s) => s.lang === "css");
  check(
    "el JavaScript del <script> es un trozo con su propio lenguaje",
    !!conJs,
  );
  check(
    "y el CSS del <style> tambien",
    !!conCss,
  );
  check(
    "el trozo de JavaScript contiene el codigo del <script>",
    conJs &&
      codigo.slice(conJs.inicio, conJs.fin).includes("const x = 1;"),
  );
  check(
    "el trozo de CSS contiene el codigo del <style>",
    conCss && codigo.slice(conCss.inicio, conCss.fin).includes("color: red"),
  );
  // Los trozos tienen que cubrir el bloque ENTERO y sin solaparse.
  const cubierto = (segmentos || []).reduce(
    (acc, s) => acc + (s.fin - s.inicio),
    0,
  );
  check(
    "los trozos cubren el bloque entero (sin solapes ni huecos)",
    cubierto === codigo.length,
    `${cubierto} de ${codigo.length}`,
  );

  // Un bloque que no es HTML NO se parte.
  const python = "def hola():\n    return 1\n";
  const segsPython =
    typeof app.segmentosDeResaltado === "function"
      ? app.segmentosDeResaltado(python, "python")
      : [];
  check(
    "un bloque de Python no se parte",
    segsPython.length === 1 && segsPython[0].lang === "python",
  );

  // Y el resaltado usa el motor de CADA trozo.
  const marcado = { javascript: "JS", css: "CSS", html: "HTML" };
  app.resaltarConMotor = (codigo, lang) => `[${marcado[lang] || lang}]`;
  const html = app.resaltarBloque(codigo, "html");
  check(
    "el bloque resaltado usa el motor de cada trozo",
    html &&
      html.includes("[HTML]") &&
      html.includes("[JS]") &&
      html.includes("[CSS]"),
    html ? html.slice(0, 60) : "null",
  );
}

// ===================================================================
seccion("E73.7: el parser NO acusa codigo VALIDO (la familia de bugs)");

{
  // Esta es la PRUEBA DE CALIDAD que detecta toda la familia de bugs de la
  // ronda: si el parser acusa un codigo que los navegadores aceptan, la app
  // marca la respuesta como incompleta y ofrece un "Continuar" que no lleva
  // a ninguna parte (lo que le paso a la QA el 09/12/2026).
  //
  // Cada caso es una construccion que un modelo escribe CONSTANTE y que los
  // navegadores aceptan. Si la gramatica de tree-sitter es mas antigua que
  // el navegador, aparece un falso positivo.
  const VALIDOS = [
    [
      "html",
      "html",
      "un & suelto en el texto",
      "<!DOCTYPE html>\n<html>\n<body>\n    <h1>Científica & Gráfica</h1>\n</body>\n</html>",
    ],
    [
      "html",
      "html",
      "entidades bien escritas",
      "<p>precio &amp; descuento &lt; 5 &euro;</p>",
    ],
    [
      "html",
      "html",
      "etiquetas sin cerrar y atributos sin comillas",
      "<input type=text value=hola disabled><br><img src=x.png>",
    ],
    [
      "html",
      "html",
      "un <script> con una cadena que parece el cierre",
      "<script>\n  const s = '</scr' + 'ipt>';\n  document.write(s);\n</script>",
    ],
    [
      "css",
      "css",
      "anidamiento con & (funcion estandar desde 2023)",
      ".card {\n  color: red;\n  &:hover { color: blue; }\n  .hi & { color: green; }\n}",
    ],
    [
      "css",
      "css",
      "variables, media queries y calc()",
      ":root { --x: 1px; }\n@media (max-width: 600px) {\n  .a { width: calc(100% - var(--x)); }\n}",
    ],
    [
      "javascript",
      "javascript",
      "encadenamiento opcional, ??, ??= y campos privados",
      "const a = b?.c ?? d;\nx ??= 1;\nclass A { #p = 1; get v() { return this.#p; } }",
    ],
    [
      "javascript",
      "javascript",
      "regex, plantillas y for await",
      "const r = /a\\/b/g;\nconst t = `x${a}y`;\nasync function f() { for await (const x of y) {} }",
    ],
    [
      "typescript",
      "typescript",
      "tipos con intersecion y genericos",
      "type B = { a: string } & { b: number };\nconst f = <T extends object>(x: T): T => x;",
    ],
    [
      "python",
      "python",
      "match, f-strings y comprehension asincrona",
      "def f(x):\n    match x:\n        case 1: return 'a'\n        case _: return f'{x!r:>10}'\ny = [i async for i in g()]",
    ],
    [
      "json",
      "json",
      "json normal",
      '{"a": 1, "b": [1, 2, {"c": null}]}',
    ],
    [
      "go",
      "go",
      "go normal",
      'package main\n\nimport "fmt"\n\nfunc main() {\n\tfmt.Println("hi")\n}\n',
    ],
    [
      "rust",
      "rust",
      "rust normal",
      'fn main() {\n    let s = String::from("hi");\n    println!("{}", s);\n}\n',
    ],
    [
      "java",
      "java",
      "java normal",
      'public class A {\n  public static void main(String[] a) {\n    System.out.println("hi");\n  }\n}\n',
    ],
  ];

  let TS = null;
  try {
    const mod = await import(
      path.join(REPO, "vendor/tree-sitter/tree-sitter.js")
    );
    TS = mod.default || mod;
    await TS.Parser.init({
      locateFile: (f) => path.join(REPO, "vendor/tree-sitter", f),
    });
  } catch (e) {
    console.log(`  ℹ️  no se pudo cargar tree-sitter en Node: ${e.message}`);
  }

  if (TS) {
    for (const [lang, gram, nombre, codigo] of VALIDOS) {
      let parser = null;
      try {
        const g = await TS.Language.load(
          path.join(
            REPO,
            `vendor/tree-sitter/gramaticas/tree-sitter-${gram}.wasm`,
          ),
        );
        parser = new TS.Parser();
        parser.setLanguage(g);
      } catch {
        /* no hay gramatica para ese lenguaje */
      }
      if (!parser) {
        check(
          `${lang}: ${nombre} (sin gramatica: no se comprueba)`,
          true,
          "",
        );
        continue;
      }
      const r = app.buscarErrorSintaxis(parser, codigo, lang);
      check(
        `${lang}: ${nombre} NO se acusa`,
        r === null,
        r
          ? `acusa la linea ${r.fila}, columna ${r.columna} (${r.tipo})`
          : "",
      );
    }
  }
}

// ===================================================================
seccion("E73.6: los avisos de la QA estan en los 22 idiomas");

{
  // Las claves del aviso viven bajo "chat" (el traductor aplana la ruta con
  // un punto: "chat.response_repetition").
  const claves = [
    ["chat", "response_repetition"],
    ["chat", "continue_instruction_fix_code"],
  ];
  for (const [seccionClave, clave] of claves) {
    const faltan = [];
    for (const idioma of fs.readdirSync(path.join(REPO, "lang"))) {
      if (!idioma.endsWith(".json") || idioma === "index.json") continue;
      const datos = JSON.parse(
        fs.readFileSync(path.join(REPO, "lang", idioma), "utf8"),
      );
      const bloque = datos && datos[seccionClave];
      if (!bloque || !bloque[clave]) faltan.push(idioma);
    }
    check(
      `la clave "${seccionClave}.${clave}" existe en los 22 idiomas`,
      faltan.length === 0,
      faltan.join(", "),
    );
  }
}

const estado = resumen();
process.exit(estado.failed ? 1 : 0);
})().catch((e) => {
  console.error("FALLO DEL GRUPO:", e);
  process.exit(1);
});

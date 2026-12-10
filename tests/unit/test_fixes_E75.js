/**
 * E75: la app puede GESTIONAR mucho codigo generado?
 *
 * Es el caso que la QA reporta: "siempre pide construir software
 * relativamente grande en un solo archivo ... y alli es donde el app presenta
 * errores".
 *
 * Lo que se comprueba aqui (sin navegador: la logica):
 *
 *   A. Un documento HTML entregado SIN valla de markdown se envuelve en una
 *      valla (si no, el markdown lo renderiza como una pagina web y el
 *      usuario pierde el codigo: el JavaScript lo quita el saneador).
 *   B. Un HTML con valla NO se toca (no se envuelve dos veces).
 *   C. Un fragmento pequeno de HTML NO se envuelve (sigue siendo HTML).
 *   D. En la vista en vivo, un bloque grande se pinta SIN resaltar (el HTML
 *      resaltado es 17 veces mas grande y el frame se va a 300 ms) y al
 *      terminar el turno se vuelve a pintar resaltado.
 *   E. La cache distingue las dos versiones (si no, la version sin
 *      resaltar se leeria en la vista final).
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

(async function main() {
const {
  check,
  seccion,
  resumen,
} = crearInformador("E75");

const REPO = path.join(__dirname, "..", "..");
const SRC = fs.readFileSync(path.join(REPO, "msn-ai.js"), "utf8");

function leerConstante(nombre) {
  const re = new RegExp(`MSNAI\\.${nombre}\\s*=\\s*`);
  const m = re.exec(SRC);
  if (!m) return null;
  const inicio = m.index + m[0].length;
  const abre = SRC[inicio];
  if (!abre || !/[\[{]/.test(abre)) {
    // Un numero: se lee hasta el separador.
    const m2 = /^([0-9.]+)/.exec(SRC.slice(inicio));
    return m2 ? Number(m2[1]) : null;
  }
  const cierra = { "[": "]", "{": "}" }[abre];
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

global.MSNAI = {
  LENGUAJES_PARSER: leerConstante("LENGUAJES_PARSER") || [],
  ALIAS_PARSER: leerConstante("ALIAS_PARSER") || {},
  GRAMATICAS_SUPERSET: leerConstante("GRAMATICAS_SUPERSET") || {},
  LENGUAJES_CON_CODIGO_INCRUSTADO:
    leerConstante("LENGUAJES_CON_CODIGO_INCRUSTADO") || [],
  MAX_CHARS_RESALTADO_VIVO: leerConstante("MAX_CHARS_RESALTADO_VIVO") || 0,
  // E75: los metodos de resaltado leen estas tablas (para saber que motor
  // le toca a cada lenguaje).
  LENGUAJES_TREESITTER: leerConstante("LENGUAJES_TREESITTER") || [],
  LENGUAJES_SHIKI: leerConstante("LENGUAJES_SHIKI") || [],
  ALIAS_TREESITTER: leerConstante("ALIAS_TREESITTER") || {},
  ALIAS_SHIKI: leerConstante("ALIAS_SHIKI") || {},
  // E75: los lenguajes en los que un ">" a pelo en el texto es valido.
  LENGUAJES_MAYOR_QUE_TOLERANTE:
    leerConstante("LENGUAJES_MAYOR_QUE_TOLERANTE") || [],
  LENGUAJES_AMPERSAND_TOLERANTE:
    leerConstante("LENGUAJES_AMPERSAND_TOLERANTE") || [],
};

const MAX_VIVO = leerConstante("MAX_CHARS_RESALTADO_VIVO");

const app = crearApp({
  dom: crearDom(),
  stubs: { settings: {}, chats: [], t: crearTraductor() },
});
app.cacheResaltado = new Map();
app.cacheResaltadoBytes = 0;
app.cacheTrozos = new Map();
app.cacheTrozosBytes = 0;
for (const m of [
  "envolverHtmlSinValla",
  "renderCodeBlock",
  "claveRenderCache",
  "escapeHtml",
  "normalizarLenguajeHljs",
  "resaltarBloque",
  "resaltarConMotor",
  "segmentosDeResaltado",
  "guardarEnCacheRender",
  "tamanoValorCache",
  "reaprovecharResaltadoPorPrefijo",
]) {
  montar(app, m);
}

// ===================================================================
seccion("E75.1: un HTML sin valla se envuelve en una valla");

{
  check(
    "el metodo existe",
    typeof app.envolverHtmlSinValla === "function",
  );

  const grande = `<!DOCTYPE html>\n<html>\n<body>\n${"  <p>hola</p>\n".repeat(
    200,
  )}</body>\n</html>`;
  check(
    "el fichero de prueba es grande",
    grande.length > 2000,
    `${grande.length} caracteres`,
  );

  const envolver =
    typeof app.envolverHtmlSinValla === "function"
      ? app.envolverHtmlSinValla
      : () => null;
  const envuelto = envolver(`Aqui tienes el archivo:\n\n${grande}`) || "";
  check(
    "el documento SIN valla se envuelve en una valla",
    envuelto.includes("```html") && envuelto.includes("```"),
  );
  check(
    "el codigo queda DENTRO de la valla",
    envuelto.indexOf("```html") < envuelto.indexOf("<!DOCTYPE"),
  );
  check(
    "y el documento esta entero",
    envuelto.includes("</html>"),
  );
  check(
    "la prosa de antes se conserva",
    envuelto.trimStart().startsWith("Aqui tienes el archivo:"),
  );

  // Con valla: no se toca (no se envuelve dos veces).
  const conValla = `Aqui tienes el archivo:\n\n\`\`\`html\n${grande}\n\`\`\``;
  check(
    "un texto que YA tiene valla no se toca",
    envolver(conValla) === conValla,
  );

  // Un fragmento pequeno: se queda como HTML (es una caracteristica de la app).
  const pequeno = "<b>negrita</b> y <i>cursiva</i>";
  check(
    "un fragmento pequeno de HTML NO se envuelve",
    envolver(pequeno) === pequeno,
  );
  check(
    "y un texto sin HTML no se toca",
    envolver("Hola, que tal") === "Hola, que tal",
  );
}

// ===================================================================
seccion("E75.2: en la vista en vivo un bloque grande no se resalta");

{
  check(
    "el limite esta definido",
    typeof MAX_VIVO === "number" && MAX_VIVO > 0,
    `${MAX_VIVO} caracteres`,
  );

  const codigo = "const a = 1;\n".repeat(6000); // ~72 KB
  check(
    "el bloque de prueba pasa del limite",
    codigo.length > MAX_VIVO,
    `${codigo.length} caracteres`,
  );

  // El doble del motor: devuelve HTML con una marca.
  let usa = 0;
  app.resaltarBloque = () => {
    usa++;
    return "<span class=\"hljs-keyword\">resaltado</span>";
  };
  app.reaprovecharResaltadoPorPrefijo = () => null;
  app.prepararResaltado = () => {};

  // Con la suspension puesta: el bloque se pinta SIN resaltar.
  app._resaltadoVivoSuspendido = true;
  const vivo = app.renderCodeBlock(codigo, "javascript");
  check(
    "en la vista en vivo el bloque NO se resalta",
    !vivo.includes("hljs-keyword"),
    vivo.slice(0, 80),
  );
  check(
    "pero el texto del bloque esta entero",
    vivo.includes("const a = 1;") && vivo.includes("</code>"),
  );
  check(
    "y el motor NO se ha llamado",
    usa === 0,
    `${usa} llamadas`,
  );

  // Sin la suspension (la vista final): se resalta.
  app._resaltadoVivoSuspendido = false;
  const final = app.renderCodeBlock(codigo, "javascript");
  check(
    "en la vista final el bloque SI se resalta",
    final.includes("hljs-keyword"),
  );
  check(
    "y el motor se ha llamado",
    usa === 1,
    `${usa} llamadas`,
  );

  // La cache distingue las dos versiones.
  const claveVivo = app.claveRenderCache(codigo, "javascript|sin-resaltar");
  const claveFinal = app.claveRenderCache(codigo, "javascript");
  check(
    "la cache distingue la version sin resaltar de la normal",
    claveVivo !== claveFinal,
  );
}

// ===================================================================
seccion("E75.3: el codigo incrustado se sigue resaltando");

{
  const codigo = [
    "<!DOCTYPE html>",
    "<html>",
    "<head><style>body { color: red; }</style></head>",
    "<body>",
    "<script>",
    "const x = 1;",
    "function hola() { return 'mundo'; }",
    "</script>",
    "</body>",
    "</html>",
  ].join("\n");
  const segmentos = app.segmentosDeResaltado(codigo, "html");
  const conJs = segmentos.find((s) => s.lang === "javascript");
  const conCss = segmentos.find((s) => s.lang === "css");
  check(
    "el JavaScript incrustado es un trozo con su lenguaje",
    !!conJs,
  );
  check(
    "y el CSS tambien",
    !!conCss,
  );
  check(
    "el trozo de JavaScript contiene el codigo",
    conJs && codigo.slice(conJs.inicio, conJs.fin).includes("const x = 1;"),
  );
}

// ===================================================================
seccion("E75.4: el render final NO reutiliza el HTML plano del render en vivo");

{
  // El fallo (medido el 09/12/2026 en el navegador real): el render en vivo
  // de un bloque grande se pinta SIN resaltar y deja su HTML en la cache de
  // trozos. El render final del turno encuentra esa MISMA entrada (el texto
  // es el mismo) y devuelve el HTML plano: el bloque se queda sin palabras
  // clave PARA SIEMPRE.
  //
  // Con el arreglo, la entrada del render en vivo va marcada y el render
  // final no la puede reutilizar.
  montar(app, "renderizarTrozoSeguro");
  montar(app, "contenidoDeBloque");
  montar(app, "limiteResaltadoVivo");
  montar(app, "guardarEnCacheRender");
  montar(app, "tamanoValorCache");

  // El nucleo del render se sustituye por uno que RESPETA la regla real
  // (plano en la vista en vivo, resaltado al final): lo que se comprueba es
  // la CACHE (que es lo que se rompe), no el markdown.
  app.renderMarkdownNucleo = (texto) =>
    `<pre><code>${
      app._resaltadoVivoSuspendido === true ? "PLANO" : "RESALTADO"
    }</code></pre>`;

  const LARGO = "x".repeat(50000);
  const CORTO = "texto corto";

  app._resaltadoVivoSuspendido = true;
  const vivoLargo = app.renderizarTrozoSeguro(LARGO, null, [], 0, "");
  const vivoCorto = app.renderizarTrozoSeguro(CORTO, null, [], 0, "");
  app._resaltadoVivoSuspendido = false;
  const finalLargo = app.renderizarTrozoSeguro(LARGO, null, [], 0, "");
  const finalCorto = app.renderizarTrozoSeguro(CORTO, null, [], 0, "");

  check(
    "el render en vivo de un trozo grande se pinta SIN resaltar",
    vivoLargo.includes("PLANO"),
  );
  check(
    "el render final del mismo trozo NO reutiliza el HTML plano",
    !finalLargo.includes("PLANO"),
    finalLargo.includes("RESALTADO") ? "vuelve a renderizar" : "",
  );
  check(
    "un trozo corto SI reutiliza su HTML (no se re-renderiza por gusto)",
    vivoCorto === finalCorto,
  );
}

// ===================================================================
seccion("E75.5: el repintado no anida el <pre> dentro del <code>");

{
  montar(app, "contenidoDeBloque");
  check(
    "el metodo existe",
    typeof app.contenidoDeBloque === "function",
  );
  check(
    "saca el contenido sin la envoltura",
    app.contenidoDeBloque(
      '<pre><code class="language-html">const a = 1;</code></pre>',
    ) === "const a = 1;",
  );
  check(
    "saca el contenido de un bloque sin lenguaje",
    app.contenidoDeBloque("<pre><code>hola</code></pre>") === "hola",
  );
  check(
    "con el codigo escapado dentro",
    app.contenidoDeBloque(
      "<pre><code>const a = 1 &lt; 2;</code></pre>",
    ) === "const a = 1 &lt; 2;",
  );
}

// ===================================================================
seccion("E75.6: el reuso por prefijo no se usa en el render FINAL");

{
  // E75: el reuso por prefijo (E69) devuelve el prefijo RESALTADO + la cola
  // nueva sin resaltar. Eso vale mientras el bloque CRECE (la vista en
  // vivo), pero en el render FINAL el bloque tiene que quedar resaltado
  // ENTERO: si se reusaba el prefijo de la vista en vivo (que va plano), el
  // bloque se quedaba SIN palabras clave para siempre.
  montarConDependencias(app, [
    "renderCodeBlock",
    "reaprovecharResaltadoPorPrefijo",
  ]);

  const LARGO = "x".repeat(50000);
  // Se simula la vista en vivo: el bloque se guarda SIN resaltar.
  app.cacheResaltado.clear();
  app.cacheResaltadoBytes = 0;
  app._resaltadoVivoSuspendido = true;
  app.renderCodeBlock(LARGO, "html");
  app._resaltadoVivoSuspendido = false;

  const entradas = [...app.cacheResaltado.values()];
  check(
    "la entrada de la vista en vivo se guarda marcada como SIN resaltar",
    entradas.length > 0 && entradas.every((e) => e.sinResaltar === true),
    `${entradas.length} entrada(s)`,
  );

  // El reuso por prefijo NO puede devolver esa entrada.
  const reuso = app.reaprovecharResaltadoPorPrefijo(LARGO + "y", "html");
  check(
    "el reuso por prefijo NO devuelve una entrada sin resaltar",
    reuso === null,
    reuso === null ? "null" : "ha devuelto HTML",
  );

  // Y el reuso por prefijo sigue funcionando con una entrada RESALTADA
  // (el E69: mientras el bloque crece, se reaprovecha el prefijo ya
  // resaltado y solo se resalta la cola nueva).
  app.cacheResaltado.clear();
  app.cacheResaltadoBytes = 0;
  const clave = app.claveRenderCache(LARGO, "html");
  app.cacheResaltado.set(clave, {
    src: LARGO,
    html: `<pre><code class="language-html">${LARGO}</code></pre>`,
    lang: "html",
    sinResaltar: false,
  });
  const reusoOk = app.reaprovecharResaltadoPorPrefijo(LARGO + "y", "html");
  check(
    "pero SI reusa una entrada resaltada",
    typeof reusoOk === "string" && reusoOk.includes(LARGO),
    reusoOk === null ? "null" : `${reusoOk.length} caracteres`,
  );
}

// ===================================================================
seccion("E75.7: el reuso por prefijo solo se usa en la vista EN VIVO");

{
  const SRC_FUENTE = fs.readFileSync(path.join(REPO, "msn-ai.js"), "utf8");
  check(
    "el codigo solo reusa por prefijo cuando el render es EN VIVO",
    /sinResaltar \|\| this\._renderEnVivo !== true/.test(SRC_FUENTE),
  );
  check(
    "y el flag de render en vivo se pone y se quita",
    /this\._renderEnVivo = true/.test(SRC_FUENTE) &&
      /this\._renderEnVivo = false/.test(SRC_FUENTE),
  );
}

// ===================================================================
seccion("E75.8: el repintado no resalta un bloque grande mientras se escribe");

{
  // E75: el repintado es ASINCRONO (llega 120 ms despues, cuando el motor
  // termina de cargar), asi que el flag del render ya esta quitado. Sin
  // mirar si hay algun chat respondiendo, el repintado pintaba el bloque
  // grande resaltado en mitad del streaming: un frame de ~1 s (el HTML
  // resaltado es 17 veces mas grande).
  montarConDependencias(app, ["resaltarBloquesEnPantalla"]);

  const area = {
    querySelectorAll: () => [codeEl],
  };
  const codeEl = {
    classList: { clase: "language-html" },
    textContent: "x".repeat(50000),
    innerHTML: "",
    parentElement: { scrollTop: 0 },
    querySelectorAll: () => [],
  };
  // El classList del doble: solo hace falta "find" sobre un array.
  codeEl.classList = ["language-html"];
  codeEl.classList.find = undefined;

  const domOriginal = global.document;
  global.document = {
    getElementById: (id) => (id === "messages-area" ? area : null),
  };
  try {
    // 1) Mientras hay un chat respondiendo: el bloque grande se deja.
    app.respondingChats = new Set(["chat-1"]);
    app._resaltadoVivoSuspendido = false;
    app.resaltarBloquesEnPantalla(new Set(["html"]));
    check(
      "con un turno en marcha, el bloque grande NO se repinta",
      codeEl.innerHTML === "",
      codeEl.innerHTML ? `se pintaron ${codeEl.innerHTML.length} caracteres` : "sigue plano",
    );

    // 2) Cuando no hay ningun turno: el bloque se repinta.
    app.respondingChats = new Set();
    app.resaltarBloquesEnPantalla(new Set(["html"]));
    check(
      "sin turno en marcha, el bloque se repinta",
      codeEl.innerHTML !== "",
      codeEl.innerHTML ? `${codeEl.innerHTML.length} caracteres` : "sigue plano",
    );
  } finally {
    global.document = domOriginal;
  }
}

// ===================================================================
seccion("E75.9: el parser no acusa un '>' a pelo en el texto HTML");

{
  // E75: un ">" a pelo en el TEXTO es HTML valido (el navegador lo pinta
  // tal cual) pero tree-sitter lo marca como ERROR. Con eso, una respuesta
  // CORRECTA se marcaba como INCOMPLETA y se ofrecia un "Continuar" que no
  // arreglaba nada (medido el 10/12/2026 en los registros de la QA: la sala
  // de expertos entrego un fichero con "Postquemador (AB) - requiere gases
  // > 90 %" y el parser lo acuso en la linea 40, columna 68).
  montarConDependencias(app, [
    "esErrorDeMayorQueSuelto",
    "esErrorDeAmpersandSuelto",
  ]);
  const CODIGO = "xxxx> yyy";
  const posMayor = CODIGO.indexOf(">");

  check(
    "un '>' a pelo en el texto de un elemento NO se acusa",
    app.esErrorDeMayorQueSuelto(CODIGO, posMayor, "html", "element"),
  );
  check(
    "pero dentro de una etiqueta (que lo cierra) si se acusa",
    !app.esErrorDeMayorQueSuelto(CODIGO, posMayor, "html", "start_tag"),
  );
  check(
    "y en otro lenguaje (el '>' es un operador) tambien se acusa",
    !app.esErrorDeMayorQueSuelto("const a = 1 > 2;", 12, "javascript", "element"),
  );
  check(
    "el '&' a pelo sigue sin acusarse (el caso de la E73)",
    app.esErrorDeAmpersandSuelto(
      "<h1>a & b</h1>",
      "<h1>a & b</h1>".indexOf("&"),
      "html",
    ),
  );

  // Y lo importante: que el parser USE ese dato (no basta con que el
  // metodo exista).
  montarConDependencias(app, ["buscarErrorSintaxis"]);
  const arbolConError = (tipoPadre) => ({
    type: "document",
    hasError: true,
    startIndex: 0,
    endIndex: 20,
    startPosition: { row: 0, column: 0 },
    children: [
      {
        type: tipoPadre,
        startIndex: 0,
        endIndex: 20,
        startPosition: { row: 0, column: 0 },
        children: [
          {
            type: "ERROR",
            startIndex: 4,
            endIndex: 9,
            startPosition: { row: 0, column: 4 },
            children: [],
          },
        ],
      },
    ],
  });
  const parserFalso = (tipoPadre) => ({
    parse: () => ({ rootNode: arbolConError(tipoPadre) }),
  });
  check(
    "el parser NO acusa el '>' que esta en el texto de un elemento",
    app.buscarErrorSintaxis(
      parserFalso("element"),
      "xxxx> yyy",
      "html",
    ) === null,
  );
  check(
    "pero SI acusa el '>' que esta dentro de una etiqueta",
    app.buscarErrorSintaxis(
      parserFalso("start_tag"),
      "xxxx> yyy",
      "html",
    ) !== null,
  );
}

// ===================================================================
seccion("E75.10: la sala no re-pinta el chat entero al terminar un participante");

{
  // E75: con 18 mensajes y varios bloques grandes (85 568 nodos del DOM y
  // 4,6 MB de HTML en la sala de la QA del 10/12/2026) el render completo
  // costaba 440 ms de JS y bloqueaba el hilo principal mas de un segundo.
  const SRC_FUENTE = fs.readFileSync(path.join(REPO, "msn-ai.js"), "utf8");
  montarConDependencias(app, [
    "actualizarMensajeDeSalaEnDOM",
    "insertarHuecoSalaEnDOM",
  ]);
  check(
    "la respuesta del participante se sustituye EN SU SITIO",
    /actualizarMensajeDeSalaEnDOM\(\s*chat,\s*aiMessage,/.test(
      SRC_FUENTE,
    ),
  );
  check(
    "y el hueco reservado se inserta sin re-pintar la sala",
    /insertarHuecoSalaEnDOM\(chat, marcador, destino\)/.test(SRC_FUENTE),
  );
  check(
    "el metodo que sustituye el hueco existe",
    typeof app.actualizarMensajeDeSalaEnDOM === "function",
  );
  check(
    "y el que inserta el hueco tambien",
    typeof app.insertarHuecoSalaEnDOM === "function",
  );
}

const estado = resumen();
process.exit(estado.failed ? 1 : 0);
})().catch((e) => {
  console.error("FALLO DEL GRUPO:", e);
  process.exit(1);
});

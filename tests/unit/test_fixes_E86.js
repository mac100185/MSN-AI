/**
 * E86: el MULTIMEDIA y las HERRAMIENTAS de los modelos.
 *
 * QUE COMPRUEBA Y POR QUE:
 *
 *   1. QUE EL MODELO PUEDA ENTREGAR UNA IMAGEN (o un audio, o un video) Y
 *      QUE LA APP LA PINTE. Antes esto NO era posible: la API de Ollama
 *      entrega las imagenes generadas en el campo "images" (base64 PURO,
 *      sin la cabecera "data:") y la app las ignoraba. Ademas DOMPurify
 *      quitaba las etiquetas "img"/"audio"/"video" del HTML del modelo, de
 *      modo que una imagen escrita en el markdown Tambien se perdia.
 *
 *   2. QUE SE DETECTE EL TIPO POR LOS BYTES MAGICOS (que es como lo hace
 *      el servidor: el campo "images" tambien transporta audio).
 *
 *   3. QUE LAS LLAMADAS A HERRAMIENTAS SE VEAN (y no se pierdan).
 *
 *   4. QUE LAS HERRAMIENTAS SE EJECUTEN Y SE DEVUELVAN AL MODELO (el ciclo
 *      completo: declarar -> ejecutar -> devolver con role "tool").
 *
 *   5. QUE LA CALCULADORA NO USE eval (el texto viene del modelo: con eval
 *      ejecutaria codigo arbitrario).
 *
 *   6. QUE SOLO SE DECLAREN HERRAMIENTAS A LOS MODELOS QUE LAS ADMITEN (lo
 *      declara el servidor en /api/show, en el campo "capabilities").
 *
 *   7. QUE EL CHAT INDIVIDUAL VAYA POR /api/chat CUANDO HAY HERRAMIENTAS
 *      (/api/generate no tiene campo "tools": ver api/types.go de Ollama).
 */
"use strict";

const fs = require("fs");
const path = require("path");
const {
  crearInformador,
  crearApp,
  crearDom,
  crearTraductor,
  montarConDependencias,
  montar,
} = require("./qa_helpers.js");

(async function main() {
  const { check, seccion, resumen } = crearInformador("E86");
  const REPO = path.join(__dirname, "..", "..");
  const SRC = fs.readFileSync(path.join(REPO, "msn-ai.js"), "utf8");
  // E87: el REGISTRO de herramientas vive en su propio fichero (herramientas.js).
  const SRC_HERR = fs.readFileSync(path.join(REPO, "herramientas.js"), "utf8");
  const CSS = fs.readFileSync(path.join(REPO, "styles.css"), "utf8");
  const HTML = fs.readFileSync(path.join(REPO, "msn-ai.html"), "utf8");

  const app = crearApp({
    dom: crearDom(),
    stubs: { settings: {}, chats: [], t: crearTraductor() },
  });
  app.settings = {
    toolsEnabled: true,
    customTools: "",
    sendReasoning: false,
  };
  // E87: primero el REGISTRO (herramientas.js), luego lo de msn-ai.js (que
  // llama al registro).
  montarConDependencias(
    app,
    [
      "crearContextoHerramienta",
      "getRegistroHerramientas",
      "registrarHerramientasIntegradas",
      "registrarPuentesHerramientas",
      "registrarHerramientasPropias",
      "getCatalogoHerramientas",
      "herramientaDisponible",
      "getListadoHerramientasPrompt",
      "getPresupuestoEsquemaHerramientas",
      "debeUsarCatalogoProgresivo",
      "buscarHerramientas",
      "ejecutarHerramientaEnRegistro",
      "getPermisoHerramienta",
      "permisoConcedido",
      "pedirAutorizacionHerramienta",
      "responderSolicitudPermiso",
      "buscarSolicitudPermiso",
      "pintarSolicitudPermiso",
      "retirarSolicitudPermiso",
      "guardarResultadoGrande",
      "leerResultadoGrande",
      "attachReaccionesBlock",
    ],
    SRC_HERR,
  );
  montarConDependencias(app, [
    "detectarMimeMultimodal",
    "extraerMultimodalDeRespuesta",
    "evaluarExpresionMatematica",
    "getHerramientasIntegradas",
    "getHerramientasPropias",
    "getConfiguracionHerramientasPropias",
    "getHerramientasParaElModelo",
    "modelAdmiteHerramientas",
    "getModelCapabilities",
    "ejecutarHerramienta",
    "ejecutarHerramientasPedidas",
    "construirTurnosParaChatApi",
    "getContenidoParaHistorial",
    "attachMediaBlock",
    "attachToolCallsBlock",
    "anadirResultadosHerramientas",
    "stripMetrics",
  ]);

  // ---------------------------------------------------------------
  seccion("A) el tipo del multimedia se detecta por los bytes magicos");

  // Un PNG de verdad (la cabecera magica).
  const PNG =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PzWvWQAAAABJRU5ErkJggg==";
  const JPEG = "/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==";
  const GIF = "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
  const WAV =
    "UklGRiQAAABXQVZFZm10IBAAAAABAAEAgD4AAAB9AAACABAAZGF0YQAAAAA=";

  check(
    "una imagen PNG se detecta como image/png",
    app.detectarMimeMultimodal(PNG) === "image/png",
    app.detectarMimeMultimodal(PNG),
  );
  check(
    "una imagen JPEG se detecta como image/jpeg",
    app.detectarMimeMultimodal(JPEG) === "image/jpeg",
    app.detectarMimeMultimodal(JPEG),
  );
  check(
    "una imagen GIF se detecta como image/gif",
    app.detectarMimeMultimodal(GIF) === "image/gif",
    app.detectarMimeMultimodal(GIF),
  );
  check(
    "un audio WAV se detecta como audio/wav",
    app.detectarMimeMultimodal(WAV) === "audio/wav",
    app.detectarMimeMultimodal(WAV),
  );
  check(
    "una data: URI respeta el tipo que trae",
    app.detectarMimeMultimodal("data:image/webp;base64,AAAA") ===
      "image/webp",
  );
  check(
    "una data: URI sin prefijo de tipo no inventa uno",
    app.detectarMimeMultimodal("data:;base64,AAAA") === "",
  );
  check(
    "una base64 que no es multimedia no se clasifica",
    app.detectarMimeMultimodal("aGVsbG8gd29ybGQ=") === "",
  );
  check(
    "una cadena vacia no se clasifica",
    app.detectarMimeMultimodal("") === "",
  );

  // ---------------------------------------------------------------
  seccion("B) lo que entrega el modelo se extrae (imagen, audio, herramientas)");

  const r1 = app.extraerMultimodalDeRespuesta({
    message: {
      role: "assistant",
      content: "Aqui tienes el dibujo",
      images: [PNG],
    },
  });
  check(
    "la imagen del mensaje se extrae",
    r1.media.length === 1 && r1.media[0].mime === "image/png",
    JSON.stringify(r1.media.map((m) => m.mime)),
  );
  check(
    "la imagen se guarda como data: URI (el navegador la pinta)",
    typeof r1.media[0]?.url === "string" &&
      r1.media[0].url.startsWith("data:image/png;base64,"),
  );
  check(
    "la imagen se marca como imagen (no como audio)",
    r1.media[0]?.tipo === "image",
  );

  const r2 = app.extraerMultimodalDeRespuesta({
    message: {
      role: "assistant",
      content: "",
      images: [WAV],
    },
  });
  check(
    "el audio del mismo campo se detecta como audio",
    r2.media.length === 1 && r2.media[0].tipo === "audio",
  );

  // La forma de /api/generate: las imagenes van en la raiz.
  const r3 = app.extraerMultimodalDeRespuesta({
    model: "x",
    response: "listo",
    images: [PNG],
    done: true,
  });
  check(
    "la imagen de /api/generate (en la raiz) tambien se extrae",
    r3.media.length === 1 && r3.media[0].mime === "image/png",
  );

  // Las llamadas a herramientas: con argumentos OBJETO (la API de Ollama) y
  // con argumentos STRING (la capa compatible con OpenAI).
  const r4 = app.extraerMultimodalDeRespuesta({
    message: {
      role: "assistant",
      content: "",
      tool_calls: [
        {
          id: "call_1",
          function: { name: "hora_actual", arguments: { zona: "es" } },
        },
      ],
    },
  });
  check(
    "la llamada a una herramienta se extrae",
    r4.toolCalls.length === 1 &&
      r4.toolCalls[0].nombre === "hora_actual" &&
      r4.toolCalls[0].id === "call_1",
    JSON.stringify(r4.toolCalls),
  );
  check(
    "los argumentos en objeto se conservan",
    r4.toolCalls[0]?.argumentos?.zona === "es",
  );

  const r5 = app.extraerMultimodalDeRespuesta({
    message: {
      role: "assistant",
      content: "",
      tool_calls: [
        {
          id: "call_2",
          function: { name: "calcular", arguments: '{"expresion":"2+2"}' },
        },
      ],
    },
  });
  check(
    "los argumentos en texto (OpenAI) se convierten en objeto",
    r5.toolCalls[0]?.argumentos?.expresion === "2+2",
    JSON.stringify(r5.toolCalls[0]?.argumentos),
  );

  const r6 = app.extraerMultimodalDeRespuesta({});
  check(
    "una respuesta sin nada no da error",
    r6.media.length === 0 && r6.toolCalls.length === 0,
  );
  check(
    "una respuesta que no es un objeto no da error",
    app.extraerMultimodalDeRespuesta(null).media.length === 0,
  );

  // ---------------------------------------------------------------
  seccion("C) el multimedia se PINTA en el mensaje");

  const elemento = document.createElement("div");
  const contenido = document.createElement("div");
  contenido.className = "message-content";
  elemento.appendChild(contenido);
  app.attachMediaBlock(elemento, {
    media: [{ mime: "image/png", tipo: "image", url: `data:image/png;base64,${PNG}` }],
  });
  const bloqueMedia = elemento.children.find((c) => c.className === "message-media");
  check(
    "la imagen se pinta en un bloque .message-media",
    !!bloqueMedia,
    elemento.children.map((c) => c.className).join(","),
  );
  const imagenes = (bloqueMedia?.children || []).filter(
    (c) => c.className === "message-media-item",
  );
  check(
    "la imagen se pinta como <img> con su fuente",
    imagenes.length === 1 &&
      imagenes[0].children.some(
        (c) => c.tagName === "IMG" && String(c.src || "").startsWith("data:image/png"),
      ),
    imagenes.length ? imagenes[0].children.map((c) => c.tagName).join(",") : "sin imagen",
  );
  check(
    "la imagen tiene un enlace para descargarla",
    imagenes.length === 1 &&
      imagenes[0].children.some((c) => c.tagName === "A" && c.className === "message-media-descarga"),
  );

  const elemento2 = document.createElement("div");
  app.attachMediaBlock(elemento2, { media: [] });
  check(
    "un mensaje SIN multimedia no pinta bloque (no hay ruido)",
    !elemento2.children.some((c) => c.className === "message-media"),
  );

  const elemento3 = document.createElement("div");
  app.attachToolCallsBlock(elemento3, {
    toolCalls: [{ id: "c1", nombre: "hora_actual", argumentos: { zona: "es" } }],
  });
  const bloqueTools = elemento3.children.find((c) => c.className === "message-toolcalls");
  check(
    "la llamada a la herramienta se pinta en un bloque plegable",
    !!bloqueTools,
  );
  check(
    "el bloque de herramientas dice cuantas se pidieron",
    String((bloqueTools?.children || [])[0]?.textContent || "").includes(
      "herramienta",
    ),
    String((bloqueTools?.children || [])[0]?.textContent || "").slice(0, 80),
  );
  check(
    "el bloque de herramientas muestra el nombre y los argumentos",
    (bloqueTools?.children || []).some(
      (c) =>
        c.className === "message-toolcall" &&
        (c.children || []).some(
          (h) => h.className === "message-toolcall-name" && h.textContent === "hora_actual",
        ),
    ),
  );

  // ---------------------------------------------------------------
  seccion("D) DOMPurify deja pasar el multimedia del HTML del modelo");

  check(
    "DOMPurify permite <img>",
    /ALLOWED_TAGS:[\s\S]{0,3000}"img"/.test(SRC),
  );
  check(
    "DOMPurify permite <audio> y <video>",
    /ALLOWED_TAGS:[\s\S]{0,3000}"audio"/.test(SRC) &&
      /ALLOWED_TAGS:[\s\S]{0,3000}"video"/.test(SRC),
  );
  check(
    "DOMPurify permite el atributo src (sin el, la imagen no pinta)",
    /ALLOWED_ATTR:[\s\S]{0,3000}"src"/.test(SRC),
  );
  check(
    "DOMPurify permite el atributo controls (sin el, no hay reproductor)",
    /ALLOWED_ATTR:[\s\S]{0,3000}"controls"/.test(SRC),
  );
  check(
    "el CSS tiene estilo para el bloque de multimedia",
    CSS.includes(".message-media") && CSS.includes(".message-media-image"),
  );
  check(
    "el CSS tiene estilo para el bloque de herramientas",
    CSS.includes(".message-toolcalls") && CSS.includes(".message-toolcall"),
  );

  // ---------------------------------------------------------------
  seccion("E) la calculadora NO usa eval");

  check(
    "el evaluador no es un eval",
    !/evaluarExpresionMatematica[\s\S]{0,4000}\beval\s*\(/.test(SRC),
  );
  check(
    "(12+3)*4/2 = 30",
    app.evaluarExpresionMatematica("(12+3)*4/2") === 30,
    String(app.evaluarExpresionMatematica("(12+3)*4/2")),
  );
  check(
    "2^10 = 1024",
    app.evaluarExpresionMatematica("2^10") === 1024,
  );
  check(
    "sqrt(16) = 4",
    app.evaluarExpresionMatematica("sqrt(16)") === 4,
  );
  check(
    "max(3, 9) = 9",
    app.evaluarExpresionMatematica("max(3,9)") === 9,
  );
  check(
    "-5 + 2 = -3",
    app.evaluarExpresionMatematica("-5+2") === -3,
  );
  let lanzo = false;
  try {
    app.evaluarExpresionMatematica("process.exit(1)");
  } catch (e) {
    lanzo = true;
  }
  check("una expresion con codigo se rechaza", lanzo);
  lanzo = false;
  try {
    app.evaluarExpresionMatematica("alert(1)");
  } catch (e) {
    lanzo = true;
  }
  check("una expresion con una llamada se rechaza", lanzo);

  // ---------------------------------------------------------------
  seccion("F) las herramientas se ejecutan y se devuelven al modelo");

  const rH = await app.ejecutarHerramienta("hora_actual", {}, {});
  check("la hora actual se ejecuta", rH.ok === true, rH.resultado);
  check(
    "la hora actual devuelve una fecha ISO",
    /"iso":"\d{4}-\d{2}-\d{2}T/.test(rH.resultado),
    rH.resultado.slice(0, 60),
  );

  const rC = await app.ejecutarHerramienta("calcular", { expresion: "6*7" }, {});
  check("la calculadora se ejecuta", rC.ok === true && rC.resultado === "42", rC.resultado);

  app.chats = [
    {
      id: "c1",
      messages: [
        { type: "user", content: "hola" },
        { type: "ai", content: "buenas" },
      ],
      attachments: [],
    },
  ];
  const chat = app.chats[0];
  const rR = await app.ejecutarHerramienta("resumen_conversacion", {}, { chat });
  check(
    "el resumen de la conversacion cuenta los mensajes",
    rR.ok === true && JSON.parse(rR.resultado).mensajes === 2,
    rR.resultado,
  );

  const rL = await app.ejecutarHerramienta("listar_adjuntos", {}, { chat });
  check("la lista de adjuntos se ejecuta", rL.ok === true, rL.resultado);

  const rX = await app.ejecutarHerramienta("inventada", {}, { chat });
  check(
    "una herramienta que no existe NO da error (devuelve un aviso)",
    rX.ok === false && String(rX.resultado).includes("no existe"),
    rX.resultado,
  );

  // La herramienta PROPIA del usuario (texto fijo).
  app.settings.customTools = JSON.stringify([
    {
      name: "mi_dato",
      description: "Devuelve un dato de la empresa",
      parameters: { type: "object", properties: {} },
      kind: "texto",
      respuesta: "El dato es 42",
    },
  ]);
  // E87: al cambiar los ajustes hay que volver a registrar las herramientas
  // propias (el registro se construye una vez).
  app.registrarHerramientasPropias();
  const cfg = app.getConfiguracionHerramientasPropias();
  check(
    "la herramienta propia se lee de los ajustes",
    cfg.length === 1 && cfg[0].name === "mi_dato",
    JSON.stringify(cfg.map((c) => c.name)),
  );
  const rP = await app.ejecutarHerramienta("mi_dato", {}, { chat });
  check(
    "la herramienta propia de texto devuelve su respuesta",
    rP.ok === true && rP.resultado === "El dato es 42",
    rP.resultado,
  );

  // Un JSON roto en los ajustes NO rompe nada.
  app.settings.customTools = "{esto no es json";
  check(
    "unas herramientas propias con JSON roto se ignoran (no rompen la app)",
    app.getConfiguracionHerramientasPropias().length === 0,
  );
  app.settings.customTools = "";

  // El ciclo: se ejecutan varias y se devuelven en el formato del servidor.
  const resultados = await app.ejecutarHerramientasPedidas(
    [
      { id: "c1", nombre: "hora_actual", argumentos: {} },
      { id: "c2", nombre: "calcular", argumentos: { expresion: "1+1" } },
    ],
    { chat },
  );
  check(
    "las herramientas se ejecutan una a una",
    resultados.length === 2 && resultados[0].ok && resultados[1].ok,
    JSON.stringify(resultados.map((r) => `${r.nombre}:${r.ok}`)),
  );
  check(
    "cada resultado lleva el id de la llamada (para emparejarla)",
    resultados[1].id === "c2",
  );

  // E86: el resultado se anade a la llamada que se pinta (el usuario tiene
  // que ver que hizo la app en su nombre).
  const llamadas = [
    { id: "c1", nombre: "hora_actual", argumentos: {} },
    { id: "c2", nombre: "calcular", argumentos: { expresion: "1+1" } },
  ];
  app.anadirResultadosHerramientas(llamadas, resultados);
  check(
    "la llamada recibe su resultado",
    llamadas[0].resultado && llamadas[0].resultado.includes("iso"),
    String(llamadas[0].resultado).slice(0, 40),
  );
  check(
    "la llamada recibe si la herramienta fue bien",
    llamadas[0].ok === true && llamadas[1].ok === true,
  );

  // ---------------------------------------------------------------
  seccion("G) las herramientas SOLO se declaran a quien las admite");

  const declaradas = app.getHerramientasParaElModelo("m1", chat);
  check(
    "sin la capacidad 'tools' NO se declara ninguna",
    declaradas.length === 0,
    `${declaradas.length}`,
  );

  app.modelCapabilities = { m1: ["completion", "tools", "vision"] };
  const declaradas2 = app.getHerramientasParaElModelo("m1", chat);
  check(
    "con la capacidad 'tools' se declaran las de la app",
    declaradas2.length >= 7,
    `${declaradas2.length}`,
  );
  check(
    "las herramientas tienen el formato que espera Ollama",
    declaradas2.every(
      (h) =>
        h.type === "function" &&
        h.function &&
        h.function.name &&
        h.function.parameters &&
        h.function.parameters.type === "object",
    ),
  );
  check(
    "el modelo con 'tools' se detecta",
    app.modelAdmiteHerramientas("m1") === true,
  );
  check(
    "el modelo SIN 'tools' no se detecta",
    app.modelAdmiteHerramientas("m2") === false,
  );

  // El interruptor general.
  app.settings.toolsEnabled = false;
  check(
    "con el interruptor apagado no se declara ninguna",
    app.getHerramientasParaElModelo("m1", chat).length === 0,
  );
  app.settings.toolsEnabled = true;

  // El interruptor por chat.
  check(
    "un chat con las herramientas desactivadas no las declara",
    app.getHerramientasParaElModelo("m1", { toolsEnabled: false }).length === 0,
  );

  // ---------------------------------------------------------------
  seccion("H) el chat individual construye los turnos de /api/chat");

  montar(app, "marcarCodigoParaContexto");
  montar(app, "recorteConPrincipioYFinal");
  const turnos = app.construirTurnosParaChatApi(
    // OJO: en el flujo real, el ultimo turno del usuario se saca del
    // historial (se manda aparte, al final). Aqui se hace lo mismo.
    [
      { type: "user", content: "hola" },
      { type: "ai", content: "buenas" },
    ],
    "la ultima",
    { idioma: "Responde en español\n\n", adjuntos: "", pdf: "" },
  );
  check(
    "los turnos se construyen con su rol",
    turnos.length === 4 &&
      turnos[0].role === "system" &&
      turnos[1].role === "user" &&
      turnos[2].role === "assistant" &&
      turnos[3].role === "user",
    turnos.map((t) => t.role).join(","),
  );
  check(
    "la instruccion de idioma va en el turno de sistema",
    String(turnos[0].content).includes("Responde en español"),
  );
  check(
    "la ultima pregunta del usuario va al final",
    turnos[turnos.length - 1].content === "la ultima",
    turnos[turnos.length - 1].content,
  );

  // ---------------------------------------------------------------
  seccion("I) el ciclo de herramientas en la sala y en el chat individual");

  check(
    "la sala declara las herramientas en el payload",
    /payload\.tools = herramientasE86/.test(SRC),
  );
  check(
    "la sala ejecuta las herramientas y devuelve el resultado con role tool",
    /role: "tool"/.test(SRC) && /tool_name: r\.nombre/.test(SRC),
  );
  check(
    "la sala pone un tope de rondas (no hay bucle infinito)",
    /maxRondas = 4/.test(SRC),
  );
  check(
    "el chat individual va por /api/chat cuando hay herramientas",
    /usarChatApi/.test(SRC) && /\/api\/chat/.test(SRC),
  );
  check(
    "el chat individual declara las herramientas en el payload",
    /requestBody\.tools = herramientasIndividuales/.test(SRC),
  );
  check(
    "el chat individual NO cambia de endpoint en una continuacion",
    /herramientasIndividuales = continuation\s*\n\s*\?\s*\[\]/.test(SRC),
  );

  // ---------------------------------------------------------------
  seccion("J) los ajustes tienen el interruptor y las herramientas propias");

  check(
    "el HTML tiene el interruptor de herramientas",
    HTML.includes('id="tools-enabled-select"') &&
      HTML.includes("settings.tools_enabled"),
  );
  check(
    "el HTML tiene el hueco para las herramientas propias",
    HTML.includes('id="custom-tools-input"'),
  );
  check(
    "el ajuste por defecto es NO (no se activa solo)",
    /toolsEnabled: false/.test(SRC),
  );

  console.log("");
  const r = resumen();
  process.exit(r.failed ? 1 : 0);
})();

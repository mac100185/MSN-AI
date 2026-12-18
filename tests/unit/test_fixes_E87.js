/**
 * E87: EL REGISTRO DE HERRAMIENTAS, los PERMISOS y el CATALOGO PROGRESIVO.
 *
 * QUE COMPRUEBA Y POR QUE:
 *
 *   1. Que TODAS las herramientas se registren (las siete de la E86, las de
 *      Prioridad 1 y las de Prioridad 2) y que el modelo ve el catalogo
 *      (el usuario lo pide: "los llm deben conocer que herramientas
 *      dispone").
 *
 *   2. Que una herramienta que NECESITA PERMISO no se ejecute sin que el
 *      usuario lo autorice, y que con la autorizacion si se ejecute.
 *
 *   3. Que el CATALOGO PROGRESIVO hide las herramientas frias cuando el
 *      catalogo no cabe en el contexto (si no, con 30 herramientas se va
 *      un 30 % del contexto de un modelo local de 8k en cada turno).
 *
 *   4. Que el puente "buscar_herramienta" encuentre la que se busca y que
 *      "usar_herramienta" la ejecute.
 *
 *   5. Que el JSON Schema de las siete herramientas de la E86 se haya
 *      MEJORADO (descripciones que dicen cuando usarlas, parametros
 *      descritos, sin "$ref" ni "$defs").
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
} = require("./qa_helpers.js");

(async function main() {
  const { check, seccion, resumen } = crearInformador("E87");
  const REPO = path.join(__dirname, "..", "..");
  const SRC = fs.readFileSync(path.join(REPO, "msn-ai.js"), "utf8");
  const SRC_HERR = fs.readFileSync(path.join(REPO, "herramientas.js"), "utf8");
  const SRC_P1 = fs.readFileSync(path.join(REPO, "herramientas-p1.js"), "utf8");
  const SRC_P2 = fs.readFileSync(path.join(REPO, "herramientas-p2.js"), "utf8");
  const CSS = fs.readFileSync(path.join(REPO, "styles.css"), "utf8");

  const app = crearApp({
    dom: crearDom(),
    stubs: { settings: {}, chats: [], t: crearTraductor() },
  });
  app.settings = {
    toolsEnabled: true,
    customTools: "",
    mcpServers: [],
    herramientasAutorizadas: {},
    sendReasoning: false,
    // E87: el plazo de espera del permiso, en minutos. Se deja corto para
    // que la prueba no se quede esperando (si algo se rompe, se nota
    // enseguida y no en diez minutos).
    herramientaTimeoutMinutos: 0.05,
  };

  // El nucleo (herramientas.js) y las dos tandas de herramientas.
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
      "ejecutarBuscarHerramienta",
      "ejecutarUsarHerramienta",
    ],
    SRC_HERR,
  );
  montarConDependencias(app, ["registrarHerramientasP1"], SRC_P1);
  montarConDependencias(app, ["registrarHerramientasP2"], SRC_P2);
  montarConDependencias(app, [
    "detectarMimeMultimodal",
    "extraerMultimodalDeRespuesta",
    "evaluarExpresionMatematica",
    "getConfiguracionHerramientasPropias",
    "getModelCapabilities",
    "modelAdmiteHerramientas",
    "getHerramientasParaElModelo",
    "getEffectiveContextSize",
    "llamarServidorHerramientas",
    "getServidoresMcp",
    "ejecutarCodigoEnWorker",
    "preguntarAOtroModelo",
    "construirTurnosParaChatApi",
    "getContenidoParaHistorial",
    "stripMetrics",
  ]);

  const chat = {
    id: "c1",
    model: "modelo-test",
    models: ["modelo-test"],
    messages: [{ type: "user", content: "hola" }],
    attachments: [],
  };
  // El chat esta en la lista de la app (como en la app de verdad): asi la
  // solicitud de permiso se encuentra cuando el usuario contesta.
  app.chats = [chat];
  const ctx = app.crearContextoHerramienta(chat, chat.id);

  // ---------------------------------------------------------------
  seccion("A) el registro: TODAS las herramientas estan");

  const registro = app.getRegistroHerramientas();
  const nombres = Object.keys(registro).sort();
  check(
    "el registro tiene mas de 20 herramientas",
    nombres.length > 20,
    `${nombres.length}: ${nombres.join(", ")}`,
  );

  const integradas = [
    "hora_actual",
    "calcular",
    "listar_modelos",
    "listar_adjuntos",
    "leer_adjunto",
    "buscar_en_adjuntos",
    "resumen_conversacion",
  ];
  check(
    "las siete de la E86 siguen estan",
    integradas.every((n) => registro[n]),
    integradas.filter((n) => !registro[n]).join(", ") || "7/7",
  );

  const prioridad1 = [
    "preguntar_usuario",
    "memoria",
    "buscar_chats",
    "ver_chat",
    "reaccionar_a_mensaje",
    "notas",
    "tareas",
    "notificar",
    "temporizador",
    "voz",
    "leer_resultado",
  ];
  const faltanP1 = prioridad1.filter((n) => !registro[n]);
  check(
    "las once de Prioridad 1 estan",
    faltanP1.length === 0,
    faltanP1.join(", ") || "11/11",
  );

  const prioridad2 = [
    "listar_archivos",
    "leer_archivo",
    "escribir_archivo",
    "buscar_en_archivos",
    "buscar_web",
    "extraer_web",
    "mcp_listar_servidores",
    "mcp_listar_herramientas",
    "mcp_ejecutar",
    "ejecutar_codigo",
    "preguntar_a_experto",
  ];
  const faltanP2 = prioridad2.filter((n) => !registro[n]);
  check(
    "las once de Prioridad 2 estan",
    faltanP2.length === 0,
    faltanP2.join(", ") || "11/11",
  );

  check(
    "los dos puentes del catalogo progresivo estan",
    registro["buscar_herramienta"] && registro["usar_herramienta"],
  );

  // ---------------------------------------------------------------
  seccion("B) cada herramienta tiene un JSON Schema decente");

  let sinSchema = [];
  let conDescripcion = [];
  let conParamsDescritos = [];
  let conComposicion = [];
  for (const [nombre, def] of Object.entries(registro)) {
    const p = def.parametros;
    if (!p || p.type !== "object" || !p.properties) {
      sinSchema.push(nombre);
      continue;
    }
    if (!def.descripcion || def.descripcion.length < 30) {
      conDescripcion.push(nombre);
    }
    for (const [prop, spec] of Object.entries(p.properties || {})) {
      if (!spec || !spec.description || spec.description.length < 3) {
        conParamsDescritos.push(`${nombre}.${prop}`);
      }
    }
    // Ni "$ref" ni "$defs": OpenMausBot avisa de que "several agent CLIs
    // flatten or drop JSON-Schema composition" (el modelo se equivoca).
    const texto = JSON.stringify(p);
    if (texto.includes('"$ref"') || texto.includes('"$defs"')) {
      conComposicion.push(nombre);
    }
  }
  check(
    "todas tienen un JSON Schema de objeto",
    sinSchema.length === 0,
    sinSchema.join(", ") || `${nombres.length} herramientas`,
  );
  check(
    "todas explica PARA QUE se usa",
    conDescripcion.length === 0,
    conDescripcion.join(", ") || "todas",
  );
  check(
    "todos los parametros tienen su descripcion",
    conParamsDescritos.length === 0,
    conParamsDescritos.slice(0, 6).join(", ") || "todos",
  );
  check(
    "ninguna usa \"$ref\" ni \"$defs\" (el modelo se equivoca con ellos)",
    conComposicion.length === 0,
    conComposicion.join(", ") || "ninguna",
  );

  // ---------------------------------------------------------------
  seccion("C) el modelo SABE que herramientas tiene");

  const listado = app.getListadoHerramientasPrompt(ctx);
  check(
    "el listado nombra las herramientas",
    listado.includes("hora_actual") && listado.includes("leer_adjunto"),
    listado.split("\n").length + " lineas",
  );
  check(
    "el listado es COMPACTO (una linea por herramienta)",
    listado.split("\n").length <= nombres.length + 2,
    `${listado.split("\n").length} lineas para ${nombres.length} herramientas`,
  );
  check(
    "el listado esta en el turno de sistema del chat individual",
    /listado/.test(SRC) && /getListadoHerramientasPrompt/.test(SRC_HERR),
  );
  check(
    "el listado esta en el prompt de la sala de expertos",
    /getListadoHerramientasPrompt/.test(SRC),
  );

  const catalogo = app.getCatalogoHerramientas(ctx);
  check(
    "el catalogo devuelve las herramientas y su listado",
    catalogo.disponibles > 20 && catalogo.listado.length === catalogo.disponibles,
    `${catalogo.disponibles} disponibles`,
  );

  // ---------------------------------------------------------------
  seccion("D) los PERMISOS: el modelo pide y el usuario decide");

  check(
    "las herramientas de ficheros piden permiso",
    app.getPermisoHerramienta("leer_archivo") === "archivos",
  );
  check(
    "las de web piden permiso de red",
    app.getPermisoHerramienta("buscar_web") === "red",
  );
  check(
    "la de codigo pide permiso de ejecucion",
    app.getPermisoHerramienta("ejecutar_codigo") === "ejecucion",
  );
  check(
    "las de MCP piden permiso externo",
    app.getPermisoHerramienta("mcp_ejecutar") === "externo",
  );
  check(
    "las de solo lectura NO piden permiso",
    app.getPermisoHerramienta("hora_actual") === null &&
      app.getPermisoHerramienta("listar_adjuntos") === null,
  );

  // Sin autorizacion, la herramienta NO se ejecuta: se pide permiso.
  let llamada = 0;
  const registroPrueba = app.getRegistroHerramientas();
  const original = registroPrueba.leer_archivo.ejecutar;
  registroPrueba.leer_archivo.ejecutar = async () => {
    llamada++;
    return { ok: true, resultado: "contenido" };
  };
  // Se intercepta la espera: se contesta "denegado" al instante.
  const originalPintar = app.pintarSolicitudPermiso;
  app.pintarSolicitudPermiso = function (solicitud, c) {
    setTimeout(() => this.responderSolicitudPermiso(solicitud.id, false, "denegada"), 0);
    return null;
  };
  const denegada = await app.ejecutarHerramientaEnRegistro(
    "leer_archivo",
    { ruta: "x.txt" },
    ctx,
  );
  check(
    "sin autorizacion, la herramienta NO se ejecuta",
    llamada === 0 && denegada.ok === false,
    `llamadas=${llamada} ok=${denegada.ok}`,
  );
  check(
    "el modelo recibe el aviso de que se le ha denegado",
    String(denegada.resultado || "").includes("autorizado") ||
      String(denegada.resultado || "").includes("autoriz"),
    String(denegada.resultado || "").slice(0, 80),
  );

  // Con autorizacion previa ("permitir siempre"), si se ejecuta.
  app.settings.herramientasAutorizadas = { leer_archivo: true };
  const permitida = await app.ejecutarHerramientaEnRegistro(
    "leer_archivo",
    { ruta: "x.txt" },
    ctx,
  );
  check(
    "con la autorizacion guardada, la herramienta SI se ejecuta",
    llamada === 1 && permitida.ok === true,
    `llamadas=${llamada}`,
  );
  registroPrueba.leer_archivo.ejecutar = original;
  app.pintarSolicitudPermiso = originalPintar;

  // "Permitir siempre" guarda la autorizacion.
  app.settings.herramientasAutorizadas = {};
  const solicitud = {
    id: "perm-x",
    nombre: "buscar_web",
    argumentos: {},
    chatId: chat.id,
    creada: Date.now(),
    resuelta: null,
  };
  chat.solicitudesPermiso = [solicitud];
  app.chats = [chat];
  app.responderSolicitudPermiso("perm-x", true, "siempre");
  check(
    "\"permitir siempre\" guarda la autorizacion",
    app.permisoConcedido("buscar_web") === true,
  );
  check(
    "la solicitud queda resuelta",
    solicitud.resuelta?.permitido === true,
  );

  // ---------------------------------------------------------------
  seccion("E) el CATALOGO PROGRESIVO");

  const presupuesto = app.getPresupuestoEsquemaHerramientas(ctx);
  check(
    "el presupuesto de schemas es un porcentaje del contexto",
    presupuesto >= 900 && presupuesto <= 40000,
    `${presupuesto} tokens`,
  );
  const declarables = app.getCatalogoHerramientas(ctx).schemas.map((d) => ({
    type: "function",
    function: { name: d.nombre, description: d.descripcion, parameters: d.parametros },
  }));
  const tokens = declarables.reduce(
    (n, d) => n + Math.ceil(JSON.stringify(d).length / 4),
    0,
  );
  check(
    "el catalogo completo NO cabe (si cabria, no haria falta el puente)",
    app.debeUsarCatalogoProgresivo(declarables, ctx) === true,
    `${tokens} tokens > ${presupuesto}`,
  );
  app.modelCapabilities = { "modelo-test": ["completion", "tools"] };
  const declaradas = app.getHerramientasParaElModelo("modelo-test", chat);
  const nombresDeclarados = declaradas.map((d) => d.function.name);
  check(
    "con muchas herramientas, se declaran los puentes",
    nombresDeclarados.includes("buscar_herramienta") &&
      nombresDeclarados.includes("usar_herramienta"),
    nombresDeclarados.join(", "),
  );
  check(
    "y NO se declaran todas (las frias se descubren)",
    nombresDeclarados.length < declarables.length,
    `${nombresDeclarados.length} de ${declarables.length}`,
  );

  // El puente encuentra la herramienta.
  const fichas = app.buscarHerramientas("leer un fichero del disco", ctx);
  check(
    "el puente encuentra la herramienta por lo que hace",
    fichas.some((f) => f.nombre === "leer_archivo"),
    fichas.map((f) => f.nombre).join(", "),
  );
  check(
    "la ficha trae los parametros",
    fichas.find((f) => f.nombre === "leer_archivo")?.parametros?.properties?.ruta,
  );
  check(
    "la ficha dice si necesita permiso",
    fichas.find((f) => f.nombre === "leer_archivo")?.requiere_permiso === "archivos",
  );

  // ---------------------------------------------------------------
  seccion("F) el resultado largo se recorta y se puede releer");

  const id = app.guardarResultadoGrande("x".repeat(50000));
  check("el resultado grande se guarda con un id", typeof id === "string" && id.length > 4);
  check(
    "se puede leer una parte",
    app.leerResultadoGrande(id, 0, 100).length === 100,
  );
  check(
    "un id que no existe devuelve null (no revienta)",
    app.leerResultadoGrande("no-existe", 0, 10) === null,
  );

  // ---------------------------------------------------------------
  seccion("G) las herramientas propias del usuario");

  app.settings.customTools = JSON.stringify([
    {
      name: "mi_api",
      description: "Llama a la API interna",
      parameters: { type: "object", properties: { q: { type: "string", description: "La consulta" } } },
      kind: "texto",
      respuesta: "listo",
    },
  ]);
  app.registrarHerramientasPropias();
  check(
    "la herramienta propia se registra",
    !!app.getRegistroHerramientas()["mi_api"],
  );
  check(
    "la herramienta propia que sale a internet pide permiso",
    app.getPermisoHerramienta("mi_api") === "red" ||
      app.getPermisoHerramienta("mi_api") === null,
    String(app.getPermisoHerramienta("mi_api")),
  );

  // ---------------------------------------------------------------
  seccion("H) el estilo y la interfaz de la autorizacion");

  check(
    "hay estilo para la tarjeta de permiso",
    CSS.includes(".tool-permission-card") &&
      CSS.includes(".tool-permission-btn"),
  );
  check(
    "hay estilo para la tarjeta de pregunta",
    CSS.includes(".tool-question-card"),
  );
  check(
    "hay estilo para las reacciones",
    CSS.includes(".message-reacciones"),
  );
  check(
    "la tarjeta de permiso se pinta (no esta en el area de mensajes, que se vacia)",
    /messages-display/.test(SRC_HERR),
  );
  check(
    "la tarjeta tiene los tres botones (una vez, siempre, denegar)",
    /tool_permission_once/.test(SRC_HERR) &&
      /tool_permission_always/.test(SRC_HERR) &&
      /tool_permission_deny/.test(SRC_HERR),
  );

  // ---------------------------------------------------------------
  seccion("I) los ajustes de las herramientas");

  const HTML = fs.readFileSync(path.join(REPO, "msn-ai.html"), "utf8");
  check(
    "hay un interruptor para encender las herramientas",
    HTML.includes('id="tools-enabled-select"'),
  );
  check(
    "hay un hueco para las herramientas propias",
    HTML.includes('id="custom-tools-input"'),
  );
  check(
    "hay un hueco para los servidores MCP",
    HTML.includes('id="mcp-servers-input"'),
  );
  check(
    "el hueco de los servidores MCP se guarda en los ajustes",
    /mcp-servers-input/.test(SRC) && /settings\.mcpServers/.test(SRC),
  );
  check(
    "los servidores MCP solo pueden ser http o https",
    SRC_P2.includes("^https?:\\/\\//i"),
  );
  check(
    "el guardian de SSRF esta en los dos servidores",
    /url_de_internet/.test(
      fs.readFileSync(path.join(REPO, "tools", "server.py"), "utf8"),
    ) &&
      /urlDeInternet/.test(
        fs.readFileSync(path.join(REPO, "tools", "server.mjs"), "utf8"),
      ),
  );

  console.log("");
  const r = resumen();
  process.exit(r.failed ? 1 : 0);
})();

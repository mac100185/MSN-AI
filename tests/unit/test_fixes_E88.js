/**
 * E88: la ronda de QA del 18/12/2026 (macOS) — las herramientas que NO
 * FUNCIONABAN.
 *
 * QUE PASABA (medido en los chats y en el HAR que dejo la QA)
 * ------------------------------------------------------
 *
 *   1. El modelo escribia los argumentos con OTRO nombre y la herramienta
 *      contestaba un error que no entendia:
 *        - buscar_web con {"texto": "..."}      -> "consulta vacia"
 *        - ejecutar_codigo con {"code": "..."}   -> "el codigo no ha impreso nada"
 *        - preguntar_a_experto con {"consulta": "..."} -> "No se ha indicado a que
 *          modelo preguntar"
 *      Y el modelo lo repetia (hasta tres veces en el mismo turno).
 *
 *   2. El modelo DESCUBRIA una herramienta (buscar_herramienta) y se
 *      quedaba pensando en voz alta ("voy a buscar...") sin llamarla: el
 *      turno se terminaba con su prosa y el usuario se quedaba sin
 *      resultado. Pregunto dos veces "por que no presentas tu respuesta".
 *
 *   3. `leer_resultado` con {"desde": "16000"} (un TEXTO) ignoraba el
 *      desplazamiento: devolvia el principio otra vez.
 *
 *   4. `buscar_web` no servia para nada: DuckDuckGo responde con una pagina
 *      de reto (anti-bot) y el modelo se llevaba un
 *      "1. here https://duckduckgo.com/".
 *
 *   5. `ejecutar_codigo` daba "Error: process is not defined" y el modelo
 *      lo intentaba tres veces: el entorno es JavaScript de NAVEGADOR y
 *      no de Node, y no se le decia.
 *
 *   6. El error de las herramientas NO aparecia en el registro de la
 *      consola (el que se manda a la QA): solo se guardaba el nombre.
 *
 * QUE SE COMPRUEBA AQUI
 * ----------------------
 *
 *   A. Que los argumentos se normalicen (alias y tipos).
 *   B. Que el error de un parametro que falta diga cual falta.
 *   C. Que la ficha de una herramienta diga COMO llamarla.
 *   D. Que el recordatorio existe y se dispara una sola vez.
 *   E. Que el entorno de codigo explique que es de navegador (y tenga cwd).
 *   F. Que el error de preguntar_a_experto liste los modelos.
 *   G. Que el error de la herramienta aparezca en el registro.
 *   H. Que "ok" sea siempre booleano.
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
  const { check, seccion, resumen } = crearInformador("E88");
  const REPO = path.join(__dirname, "..", "..");
  const SRC = fs.readFileSync(path.join(REPO, "msn-ai.js"), "utf8");
  const SRC_HERR = fs.readFileSync(path.join(REPO, "herramientas.js"), "utf8");
  const SRC_P1 = fs.readFileSync(path.join(REPO, "herramientas-p1.js"), "utf8");
  const SRC_P2 = fs.readFileSync(path.join(REPO, "herramientas-p2.js"), "utf8");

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
    herramientaTimeoutMinutos: 0.05,
  };
  app.chats = [
    {
      id: "c1",
      model: "modelo-test",
      models: ["modelo-test"],
      messages: [],
      attachments: [],
    },
  ];
  montarConDependencias(
    app,
    [
      "getRegistroHerramientas",
      "registrarHerramientasIntegradas",
      "registrarPuentesHerramientas",
      "registrarHerramientasPropias",
      "getCatalogoHerramientas",
      "getListadoHerramientasPrompt",
      "buscarHerramientas",
      "ejecutarHerramientaEnRegistro",
      "ejecutarBuscarHerramienta",
      "ejecutarUsarHerramienta",
      "normalizarArgumentosHerramienta",
      "coercionarValorHerramienta",
      "getAliasesParametros",
      "anadirResultadosHerramientas",
      "guardarResultadoGrande",
      "leerResultadoGrande",
    ],
    SRC_HERR,
  );
  montarConDependencias(app, ["registrarHerramientasP1"], SRC_P1);
  montarConDependencias(
    app,
    [
      "registrarHerramientasP2",
      "getRaizWorkspace",
      "llamarServidorHerramientas",
      "preguntarAOtroModelo",
      "ejecutarCodigoEnWorker",
    ],
    SRC_P2,
  );
  montarConDependencias(app, [
    "crearContextoHerramienta",
    "getConfiguracionHerramientasPropias",
    "getModelCapabilities",
    "extraerMultimodalDeRespuesta",
  ]);

  const chat = app.chats[0];
  const ctx = app.crearContextoHerramienta(chat, chat.id);

  // ---------------------------------------------------------------
  seccion("A) los argumentos se normalizan (alias y tipos)");

  const def = app.getRegistroHerramientas()["buscar_web"];
  check("la herramienta de buscar web existe", !!def);

  const n1 = app.normalizarArgumentosHerramienta(def, {
    texto: "algo que buscar",
  });
  check(
    '"texto" se convierte en "consulta"',
    n1.ok === true && n1.argumentos.consulta === "algo que buscar",
    JSON.stringify(n1.argumentos),
  );

  const n2 = app.normalizarArgumentosHerramienta(def, {
    consulta: "lo de verdad",
    max_resultados: "7",
  });
  check(
    'un numero en texto ("7") se convierte en numero',
    n2.ok === true && n2.argumentos.max_resultados === 7,
    String(n2.argumentos.max_resultados),
  );
  check(
    "el parametro que ya venia bien no se toca",
    n2.argumentos.consulta === "lo de verdad",
  );

  const defCodigo = app.getRegistroHerramientas()["ejecutar_codigo"];
  const n3 = app.normalizarArgumentosHerramienta(defCodigo, {
    code: "console.log(1)",
  });
  check(
    '"code" se convierte en "codigo"',
    n3.ok === true && n3.argumentos.codigo === "console.log(1)",
    JSON.stringify(n3.argumentos),
  );

  const defExperto = app.getRegistroHerramientas()["preguntar_a_experto"];
  const n4 = app.normalizarArgumentosHerramienta(defExperto, {
    consulta: "¿que tal?",
    modelo: "otro-modelo",
  });
  check(
    '"consulta" se convierte en "pregunta" en preguntar_a_experto',
    n4.ok === true && n4.argumentos.pregunta === "¿que tal?",
    JSON.stringify(n4.argumentos),
  );

  const n5 = app.normalizarArgumentosHerramienta(
    app.getRegistroHerramientas()["leer_resultado"],
    { id: "res-1", desde: "16000" },
  );
  check(
    'un desplazamiento en texto ("16000") se convierte en numero',
    n5.ok === true && n5.argumentos.desde === 16000,
    String(n5.argumentos.desde),
  );

  // ---------------------------------------------------------------
  seccion("B) el error de un parametro que falta DICE cual falta");

  const n6 = app.normalizarArgumentosHerramienta(def, {});
  check("faltando un parametro obligatorio, la normalizacion falla", n6.ok === false);
  check(
    'el error nombra el parametro que falta ("consulta")',
    String(n6.error || "").includes("consulta"),
    String(n6.error || "").slice(0, 90),
  );
  check(
    "el error dice que se acepta",
    String(n6.error || "").includes("Acepta"),
    String(n6.error || "").slice(0, 90),
  );

  const salida = await app.ejecutarHerramientaEnRegistro(
    "buscar_web",
    { texto: "x" },
    ctx,
  );
  check(
    "con el alias, la herramienta se ejecuta de verdad (no hay error de argumentos)",
    salida.ok !== false || !String(salida.resultado || "").includes("le falta"),
    String(salida.resultado || "").slice(0, 90),
  );

  // ---------------------------------------------------------------
  seccion("C) la ficha dice COMO llamar a la herramienta");

  const ficha = await app.ejecutarBuscarHerramienta(
    { consulta: "buscar en internet" },
    ctx,
  );
  let datos = null;
  try {
    datos = JSON.parse(String(ficha.resultado || ""));
  } catch (e) {
    datos = null;
  }
  check("el resultado de buscar_herramienta es un JSON", !!datos);
  check(
    "el resultado incluye la llamada siguiente (nombre y argumentos)",
    datos?.siguiente_llamada?.nombre &&
      typeof datos.siguiente_llamada.argumentos === "object",
    JSON.stringify(datos?.siguiente_llamada || {}).slice(0, 90),
  );
  check(
    "y una instruccion que dice que hay que llamarla YA",
    String(datos?.instruccion || "").includes("usar_herramienta"),
    String(datos?.instruccion || "").slice(0, 90),
  );
  check(
    "la descripcion de usar_herramienta avisa de que la llame de inmediato",
    /INMEDIATAMENTE/.test(
      app.getRegistroHerramientas()["usar_herramienta"].descripcion,
    ),
  );

  // ---------------------------------------------------------------
  seccion("D) el recordatorio: si descubre y no llama, se le recuerda");

  check(
    "el chat individual tiene el bloque de recordatorio",
    /recordatorioHerramientasE87Hecho/.test(SRC) &&
      /has descubierto estas herramientas/i.test(SRC),
  );
  check(
    "la sala tambien",
    /recordatorioE87Hecho/.test(SRC) &&
      /ha descubierto herramientas y no ha/.test(SRC),
  );
  check(
    "el recordatorio se dispara UNA sola vez",
    /recordatorioE87Hecho = true/.test(SRC) &&
      /recordatorioHerramientasE87Hecho = true/.test(SRC),
  );
  check(
    "el puente cuenta como haber ejecutado la herramienta de dentro",
    /argumentos\?\.nombre/.test(SRC),
  );

  // ---------------------------------------------------------------
  seccion("E) el entorno de codigo explica que es de navegador");

  check(
    "la descripcion de ejecutar_codigo dice que es JavaScript de navegador",
    /NAVEGADOR/.test(app.getRegistroHerramientas()["ejecutar_codigo"].descripcion),
  );
  check(
    "el worker inyecta un process.cwd() minimo",
    /self\.process\s*=\s*\{/.test(SRC_P2) && /cwd: function/.test(SRC_P2),
  );
  check(
    "el error explica que no hay process ni require",
    /no hay process/.test(SRC_P2),
  );
  check(
    "la herramienta de listar archivos dice cual es la ruta de trabajo",
    /Directorio de trabajo/.test(SRC_P2),
  );

  // ---------------------------------------------------------------
  seccion("F) preguntar_a_experto dice que modelos hay");

  app.availableModels = [{ name: "modelo-a" }, { name: "modelo-b" }];
  const sinModelo = await app.preguntarAOtroModelo("", "hola");
  check(
    "el error dice que falta el parametro 'modelo'",
    String(sinModelo.resultado || "").includes("modelo"),
    String(sinModelo.resultado || "").slice(0, 80),
  );
  check(
    "y lista los modelos que hay",
    String(sinModelo.resultado || "").includes("modelo-a") &&
      String(sinModelo.resultado || "").includes("modelo-b"),
    String(sinModelo.resultado || "").slice(0, 100),
  );

  // ---------------------------------------------------------------
  seccion("G) el error de la herramienta aparece en el registro");

  check(
    "el registro escribe el mensaje de error (no solo el nombre)",
    /Herramienta "\$\{nombre\}": error —/.test(SRC),
  );
  check(
    "y el que se lanza desde el registro tambien",
    /La herramienta "\$\{nombre\}" falló/.test(SRC_HERR),
  );

  // ---------------------------------------------------------------
  seccion("H) \"ok\" es siempre booleano");

  const llamadas = app.extraerMultimodalDeRespuesta
    ? app.extraerMultimodalDeRespuesta({
        message: {
          role: "assistant",
          content: "",
          tool_calls: [{ id: "c1", function: { name: "hora_actual", arguments: {} } }],
        },
      })
    : null;
  check(
    "una llamada sin ejecutar tiene 'ok' a null (no ausente)",
    llamadas && llamadas.toolCalls[0].ok === null,
    String(llamadas && llamadas.toolCalls[0].ok),
  );

  // ---------------------------------------------------------------
  seccion("I) el servidor: la busqueda web que funciona y la raiz");

  const servidorPy = fs.readFileSync(path.join(REPO, "tools", "server.py"), "utf8");
  const servidorJs = fs.readFileSync(path.join(REPO, "tools", "server.mjs"), "utf8");
  check(
    "el servidor de Python tiene el proveedor de GitHub",
    /def buscar_github/.test(servidorPy),
  );
  check(
    "y el de Wikipedia",
    /def buscar_wikipedia/.test(servidorPy),
  );
  check(
    "el de Node tambien",
    /async function buscarGithub/.test(servidorJs) &&
      /async function buscarWikipedia/.test(servidorJs),
  );
  check(
    "el error dice que se configure la clave de Brave",
    /MSN_AI_WEB_SEARCH_KEY/.test(servidorPy) &&
      /MSN_AI_WEB_SEARCH_KEY/.test(servidorJs),
  );
  check(
    "hay una accion para saber la raiz del directorio de trabajo",
    /def accion_raiz/.test(servidorPy) &&
      /function accionRaiz/.test(servidorJs),
  );

  // ---------------------------------------------------------------
  seccion("J) el listado dice COMO se llama cada herramienta");

  // QUE PASABA (medido el 18/12/2026 en el chat exportado de la QA)
  //
  // ------------------------------------------------------
  // El prompt de la sala listaba las 30 herramientas como si todas se
  // pudieran llamar por su nombre, pero con el catalogo progresivo solo
  // se declaran 10 (8 "calientes" + los dos puentes). El gemma4 llamo a
  // "preguntar_a_experto" por su nombre, no pudo, y se INVENTO la respuesta
  // ("Respuesta del experto (llama3.1)"). Cuando el usuario le pregunto de
  // donde la habia sacado, el modelo admitio que se la habia inventado.
  //
  // Que se hace: el listado se parte en dos grupos. Las declaradas (las
  // que se pueden llamar por su nombre) y las demas (que hay que buscar y
  // ejecutar por el puente), y se dice explicitamente que no se invente.
  const declaradas = [
    "hora_actual",
    "calcular",
    "listar_modelos",
    "listar_adjuntos",
    "leer_adjunto",
    "buscar_en_adjuntos",
    "resumen_conversacion",
    "preguntar_usuario",
    "buscar_herramienta",
    "usar_herramienta",
  ];
  const listadoE88 = app.getListadoHerramientasPrompt(ctx, declaradas);
  check(
    "las declaradas salen en el grupo de las directas",
    listadoE88.includes("- hora_actual:") &&
      listadoE88.indexOf("- hora_actual:") <
        listadoE88.indexOf("- listar_archivos:"),
    "",
  );
  check(
    "las que NO estan declaradas salen en el grupo del puente",
    listadoE88.includes("- listar_archivos:"),
    "",
  );
  check(
    "el listado dice que hay que usar el puente para las frias",
    /usar_herramienta/.test(listadoE88) &&
      /buscar_herramienta/.test(listadoE88),
    "",
  );
  check(
    "y dice que no se invente el resultado de una herramienta",
    /NUNCA digas que has usado/i.test(listadoE88),
    "",
  );

  // El listado SIN la lista de declaradas (el camino de "no hay catalogo
  // progresivo") lista todo como directo: es lo que espera la prueba.
  const listadoSinFiltro = app.getListadoHerramientasPrompt(ctx);
  check(
    "sin filtro, todas las herramientas son directas",
    listadoSinFiltro.includes("- listar_archivos:") &&
      !/NUNCA digas que has usado/i.test(listadoSinFiltro),
    "",
  );

  // ---------------------------------------------------------------
  seccion("K) la respuesta NDJSON de /api/chat se parsea");

  // QUE PASABA (medido el 18/12/2026)
  //
  // ------------------------------------------------------
  // "preguntar_a_experto" hacia `res.json()` sobre la respuesta de
  // /api/chat y el proveedor devolvio NDJSON (un objeto JSON por linea).
  // `res.json()` peta con "Unexpected non-whitespace character after JSON
  // at position 210 (line 2 column 1)" y la herramienta fallaba con un
  // error de sintaxis, sin decir nada util.
  const ndjson =
    '{"model":"m","message":{"content":"","tool_calls":[]},"done":false}\n' +
    '{"model":"m","message":{"role":"assistant","content":"la respuesta"},"done":true}\n';
  const parseado = app.parsearRespuestaChat(ndjson);
  check(
    "una respuesta NDJSON se lee y devuelve el ultimo objeto",
    parseado && parseado.message?.content === "la respuesta",
    JSON.stringify(parseado && parseado.message),
  );
  const jsonSimple = app.parsearRespuestaChat(
    '{"model":"m","message":{"content":"una sola"}}',
  );
  check(
    "una respuesta JSON normal tambien se lee",
    jsonSimple && jsonSimple.message?.content === "una sola",
    JSON.stringify(jsonSimple && jsonSimple.message),
  );
  check(
    "una respuesta vacia no rompe nada",
    app.parsearRespuestaChat("") &&
      Object.keys(app.parsearRespuestaChat("")).length === 0,
  );
  check(
    "una basura no rompe nada",
    app.parsearRespuestaChat("esto no es json") &&
      Object.keys(app.parsearRespuestaChat("esto no es json")).length === 0,
  );
  check(
    "la herramienta usa el parser (no res.json())",
    /parsearRespuestaChat/.test(SRC_P2) &&
      !/const datos = await r\.json\(\)/.test(SRC_P2),
  );

  // ---------------------------------------------------------------
  seccion("L) preguntar_a_experto avisa si el modelo no existe");

  // QUE PASABA (medido el 18/12/2026 en el chat de la QA)
  //
  // ------------------------------------------------------
  // El gemma4 pregunto a "llama3.1", que NO estaba en el servidor, y se
  // invento la respuesta del "experto". Ahora la herramienta lo dice
  // antes de preguntar y le da la lista de los que SI hay.
  app.availableModels = [{ name: "modelo-a" }, { name: "modelo-b" }];
  const modeloInexistente = await app.preguntarAOtroModelo(
    "llama3.1",
    "hola",
  );
  check(
    "dice que el modelo no esta en el servidor",
    modeloInexistente.ok === false &&
      /no esta en el servidor/.test(String(modeloInexistente.resultado || "")),
    String(modeloInexistente.resultado || "").slice(0, 90),
  );
  check(
    "y le da la lista de los que si hay",
    String(modeloInexistente.resultado || "").includes("modelo-a") &&
      String(modeloInexistente.resultado || "").includes("modelo-b"),
    String(modeloInexistente.resultado || "").slice(0, 120),
  );
  check(
    "y le dice que no lo invente",
    /no lo inventes/i.test(String(modeloInexistente.resultado || "")),
    String(modeloInexistente.resultado || "").slice(0, 120),
  );

  // ---------------------------------------------------------------
  seccion("M) el error de una ruta dice cual es la raiz valida");

  // QUE PASABA (medido el 18/12/2026 en el HAR de la QA)
  //
  // ------------------------------------------------------
  // El modelo probo "/" (ruta invalida) y ".." (fuera del sandbox) y
  // recibio un error seco, sin forma de acertar: solo acertó con ".".
  // Ahora el error dice cual es la raiz y como hay que escribir la ruta.
  check(
    "el servidor de Node dice que las rutas son relativas",
    /las rutas son RELATIVAS a la raiz/.test(servidorJs),
  );
  check(
    "y el de Python tambien",
    /las rutas son RELATIVAS a la raiz/.test(servidorPy),
  );
  check(
    'y el error de "fuera del sandbox" tambien dice la raiz',
    /ruta fuera del sandbox: no se puede subir por encima de la raiz/.test(
      servidorJs,
    ) &&
      /ruta fuera del sandbox: no se puede subir por encima de la raiz/.test(
        servidorPy,
      ),
  );

  // ---------------------------------------------------------------
  seccion("N) el participante de la sala no se queda sin respuesta");

  // QUE PASABA (medido el 18/12/2026 en el chat de la sala de la QA)
  //
  // ------------------------------------------------------
  // El minimax se gasto el turno en las rondas de herramientas y no
  // entrego texto: en su hueco appeared "El modelo consumio todo su
  // presupuesto razonando y no llego a responder" (que no era lo que
  // habia pasado: si que habia herramientas) y el usuario tuvo que
  // preguntar "¿que paso, no entregaste tu respuesta?".
  check(
    "la sala le pide un resumen si ha usado herramientas y no responde",
    /has usado las herramientas. NO llames a ninguna mas/.test(SRC),
  );
  check(
    "el aviso dice que no se invente el resultado de una herramienta",
    /no lo inventes/.test(SRC),
  );
  check(
    "y la sala marca el numero de herramientas que se usaron",
    /ha usado \$\{toolCallsE86\.length\}/.test(SRC),
  );

  // ---------------------------------------------------------------
  seccion("O) la cuota del navegador: los chats NO se pierden");

  // QUE PASABA (medido el 18/12/2026 en la ronda de la QA)
  //
  // ------------------------------------------------------
  // Con la cuota del localStorage llena (5 MB), `saveChats` solo avisaba
  // por la consola y el usuario se quedaba SIN COPIA en el navegador: al
  // reiniciar, perdia los chats. Medido en la E2E: la consola del
  // navegador repetia "❌ [Chats] no se pudo guardar en el navegador
  // (QuotaExceededError)" y la copia del disco no siempre estaba al dia.
  check(
    "saveChats recorta cuando la cuota no da",
    /guardarChatsRecortados/.test(SRC),
  );
  check(
    "el recorte guarda los chats mas recientes",
    /chats\.slice\(chats\.length - n\)/.test(SRC),
  );
  check(
    "y el chat ACTIVO se conserva siempre",
    /quedan\.unshift\(activo\)/.test(SRC),
  );
  check(
    "el aviso dice cuantos se han guardado",
    /Se han guardado solo los \$\{guardados\} chats mas recientes/.test(SRC),
  );
  check(
    "el recorte NO serializa en O(n^2) (bloqueaba el hilo principal)",
    // El recorte medido es O(n) (una serializacion por chat para medirlo) y
    // un numero ACOTADO de intentos (se recorta a la mitad). Antes
    // serializaba todos los chats en cada intento: con 30 chats de 100 KB
    // eran 30 serializaciones de 3 MB y el hilo principal se bloqueaba mas
    // de un segundo (medido el 18/12/2026).
    !/for \(let n = chats\.length; n >= 1; n--\)/.test(SRC) &&
      /JSON\.stringify\(c\)\.length/.test(SRC) &&
      /n = Math\.floor\(n \/ 2\)/.test(SRC),
  );

  // Y el recorte funciona: se comprueba con un almacenimitado en memoria.
  const almacen = new Map();
  let limite = 400;
  const localStorageFalso = {
    get length() {
      return almacen.size;
    },
    key: (i) => [...almacen.keys()][i],
    getItem: (k) => (almacen.has(k) ? almacen.get(k) : null),
    setItem: (k, v) => {
      if (String(v).length > limite) {
        const e = new Error("Cuota excedida");
        e.name = "QuotaExceededError";
        throw e;
      }
      almacen.set(k, String(v));
    },
    removeItem: (k) => almacen.delete(k),
  };
  const app2 = crearApp({
    dom: crearDom(),
    stubs: { settings: {}, chats: [], t: crearTraductor() },
  });
  app2.chatsGuardadosEn = "";
  app2.currentChatId = "c-reciente";
  app2.chats = [
    { id: "c-viejo", messages: [{ type: "user", content: "x".repeat(3000) }] },
    { id: "c-medio", messages: [{ type: "user", content: "y".repeat(3000) }] },
    { id: "c-reciente", messages: [{ type: "user", content: "z".repeat(100) }] },
  ];
  app2.chatsParaGuardar = function () {
    return this.chats;
  };
  // El metodo vive en la clase: se monta como los demas (los metodos nuevos
  // se prueban con `montarConDependencias`, no contando llaves).
  montarConDependencias(app2, ["guardarChatsRecortados"], SRC);
  // El metodo usa el localStorage GLOBAL: se sustituye por uno con la
  // cuota justa para que el recorte tenga que trabajar.
  const localStorageReal = global.localStorage;
  global.localStorage = localStorageFalso;
  let guardado = 0;
  try {
    guardado = app2.guardarChatsRecortados();
  } finally {
    global.localStorage = localStorageReal;
  }
  check(
    "el recorte guarda ALGO (no se queda sin copia)",
    guardado > 0,
    `${guardado} chats`,
  );
  check(
    "y guarda el chat ACTIVO",
    String(almacen.get("msnai-chats") || "").includes("c-reciente"),
    "",
  );

  // ---------------------------------------------------------------
  seccion("P) las llamadas que NO se ejecutan se dicen (E88)");

  // QUE PASABA (medido el 18/12/2026 en la ronda en vivo, con
  // minimax-m3.1-flash:cloud y el prompt de la QA de buscar en internet)
  //
  // ------------------------------------------------------
  // El modelo pidio 9 busquedas en internet. Se ejecutaron 7 y las 2
  // ULTIMAS quedaron con "ok" a null: el turno habia llegado al tope de
  // rondas (4) y se quedaron sin ejecutar, SIN decir nada. El usuario veia
  // en el chat que el modelo habia pedido una herramienta que no se habia
  // ejecutado, y el modelo decia "voy a buscar varias alternativas" sin
  // explicar que no las habia buscado.
  check(
    "el tope de rondas marca las llamadas que no se ejecutan",
    /No se ha ejecutado: el turno ha llegado al tope de/.test(SRC),
  );
  check(
    "y se lo dice al modelo (para que no diga que lo consulto)",
    // El texto va partido en varias lineas (por el limite de longitud de
    // las lineas del codigo), asi que se comprueba por partes.
    /NO se han/.test(SRC) && /ejecutado\. Dilo con claridad/.test(SRC),
  );
  check(
    "el aviso de la consola cuenta cuantas son",
    /llamada\(s\) no se ejecutan/.test(SRC),
  );

  // Y el servidor descarta la pagina de RETO del buscador (que no es un
  // resultado: el modelo se llevaba un "1. here https://duckduckgo.com/").
  check(
    "el servidor de Node descarta la pagina de reto",
    /function esRetoDeBuscador/.test(servidorJs) &&
      /unusual traffic\|challenge\|captcha/.test(servidorJs),
  );
  check(
    "y el de Python tambien",
    /def es_reto_de_buscador/.test(servidorPy) &&
      /unusual traffic\|challenge\|captcha/.test(servidorPy),
  );
  check(
    "y se usa al parsear los resultados",
    /esRetoDeBuscador\(titulo, url\)/.test(servidorJs) &&
      /es_reto_de_buscador\(titulo, url\)/.test(servidorPy),
  );

  // ---------------------------------------------------------------
  seccion("Q) la busqueda funciona con la frase del usuario (E88)");

  // QUE PASABA (medido el 18/12/2026 en la ronda EN VIVO, con el prompt
  // EXACTO de la QA)
  //
  // ------------------------------------------------------
  // "busca en internet los proyectos de github que permitan realizar
  // busquedas de personas" devolvia "no hay ningun motor de busqueda
  // disponible": la API de GitHub busca REPOSITORIOS con PALABRAS, no con
  // frases (la frase entera da 0 resultados; "people search osint" da 48).
  // Y la busqueda Instant Answer de DuckDuckGo (que tampoco necesita
  // clave) era el ultimo recurso: sin ella no habia nada cuando la
  // consulta no era de Wikipedia.
  check(
    "la busqueda en GitHub prueba con las palabras significativas",
    /function consultasAGitHub/.test(servidorJs) &&
      /def consultas_a_github/.test(servidorPy),
  );
  check(
    "la respuesta instantanea de DuckDuckGo es el ultimo recurso",
    /buscarDuckduckgoInstantanea/.test(servidorJs) &&
      /buscar_duckduckgo_instantanea/.test(servidorPy),
  );
  check(
    "y se prueba antes que la pagina lite (que da el reto)",
    // El orden en el codigo: Brave, GitHub, Wikipedia, instantanea, lite.
    /buscarDuckduckgoInstantanea/.test(servidorJs) &&
      servidorJs.indexOf("buscarDuckduckgoInstantanea") <
        servidorJs.indexOf("await buscarDuckduckgo(consulta, maximo)"),
    "",
  );
  check(
    "GitHub se usa tambien cuando la consulta habla de PROYECTOS",
    /pareceDeProyectos/.test(servidorJs) &&
      /parece_de_proyectos/.test(servidorPy),
  );

  console.log("");
  const r = resumen();
  process.exit(r.failed ? 1 : 0);
})();

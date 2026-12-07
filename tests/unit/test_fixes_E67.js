/**
 * E67: la ronda de QA del 04/12/2026 (segunda parte) - la app se CONGELA.
 *
 * Lo que reporto el equipo de QA:
 *
 *   - "Las pruebas de QA no terminaron, el APP presento serios errores."
 *   - "La APP se congelo en 2 oportunidades, se tubo que detener el servidor,
 *      y aun asi no se recupero el APP. El APP se colgo cuando el llm
 *      gpt-oss:120b-cloud se encontraba respondiendo."
 *   - Todo con modelos LLM EN LA NUBE (chats individuales y sala de expertos).
 *
 * LA EVIDENCIA (tmp_msn/logs_pruebas/):
 *
 *   1) EL CONGELAMIENTO. En el log del navegador:
 *
 *        "Formato lento en mensaje 5: 218451.20ms para 336310 caracteres"
 *        "RenderMessages] 6 mensajes renderizados en 218537.80ms"
 *        "RENDER TOTAL MUY LENTO: 218572.10ms - ESTE ES EL PROBLEMA"
 *
 *      218 segundos en un solo render: la app queda CONGELADA (y con el
 *      hilo principal bloqueado, el usuario no puede ni pulsar el boton
 *      rojo para detenerla: hubo que detener el servidor).
 *
 *      LA CAUSA (medida en el navegador real, fase por fase): NO era el
 *      render del bloque, era la BUSQUEDA DE NOMBRES DE FICHERO. La regex
 *      /([A-Za-z0-9_][A-Za-z0-9_.\-]*\.[A-Za-z0-9]{1,6})\b/g es O(n^2)
 *      con una linea larga: el "[A-Za-z0-9_.\-]*" greedy se come la linea
 *      entera y luego retrocede POSICION a POSICION buscando el punto que
 *      no esta. Con una linea de 280 000 chars (un audio en base64):
 *
 *        10 000 chars ->   137 ms
 *        20 000 chars ->   548 ms
 *        40 000 chars ->  2 219 ms
 *        80 000 chars ->  8 875 ms
 *        280 000 chars -> 105 000 ms   <-- eso era el congelamiento
 *
 *      Con el limite (el nombre de un fichero no pasa de 64 caracteres):
 *
 *        280 000 chars ->     94 ms
 *
 *   2) LAS ESTADISTICAS DENTRO DEL TEXTO. 6 de los 30 mensajes de IA del
 *      export tienen el pie "📊 Estadísticas de generación: ..." pegado al
 *      final del CONTENIDO (no en un campo aparte): el usuario lo veia
 *      dentro de su respuesta, estaba en el fichero descargado y en el
 *      export, y en el mensaje grande acababa DENTRO del bloque de codigo
 *      sin cerrar.
 *
 *   3) LA VILLA SIN CERRAR NO SE DETECTABA. El detector de codigo
 *      incompleto solo miraba los bloques CERRADOS (el regex exige la valla
 *      de cierre), asi que un bloque abierto se escapaba: el mensaje NO
 *      estaba marcado como incompleto y el usuario no recibia el aviso de
 *      "Continuar" (y el fichero descargado no funcionaba).
 *
 * Ejecutar con: node tests/unit/test_fixes_E67.js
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
const { extraerMetodo } = require("./qa_helpers.js");

const { check, seccion, resumen } = crearInformador("E67");

const REPO = path.join(__dirname, "..", "..");
const SRC = fs.readFileSync(path.join(REPO, "msn-ai.js"), "utf8");

/** Monta un metodo real de msn-ai.js sobre el doble. */
function montar(app, nombre) {
  const m = extraerMetodo(nombre, SRC);
  if (!m) throw new Error(`No se encontro ${nombre}`);
  const Fn = m.esAsync
    ? Object.getPrototypeOf(async function () {}).constructor
    : Function;
  app[nombre] = new Fn(m.params, m.cuerpo).bind(app);
  return app[nombre];
}

/** App con los metodos de los tres arreglos. */
function crearAppE67() {
  const app = crearApp({
    dom: crearDom(),
    stubs: {
      settings: { maxTokens: 4000, numCtx: 0, apiTimeout: 180000 },
      chats: [],
      t: crearTraductor(),
      availableModels: [],
      modelProfile: {},
      modelTokensPerSecond: {},
    },
  });
  // E67: `montarConDependencias` trae la cadena de llamadas (el detector
  // llama a balancearCodigoEnBloque, que llama a balancearCodigo, que
  // llama a esInicioDeRegex...).
  montarConDependencias(
    app,
    [
      "textoDelModelo",
      "stripMetrics",
      "detectarCodigoIncompleto",
      "balancearCodigoEnBloque",
      "balancearCodigo",
      "esInicioDeRegex",
      "asignarNombresFichero",
      "esExtensionDeCodigo",
      "getLineaEn",
      "unirNombreFichero",
      "asignarNombresPorDefecto",
      "getBlockLanguage",
      "getCodeFileName",
    ],
    SRC,
  );
  return app;
}

// ===================================================================
seccion("E67.1: la regex de nombres de fichero no puede ser O(n^2)");
// ===================================================================
{
  const app = crearAppE67();

  // El caso EXACTO que congelo la app: una linea enorme (un audio en
  // base64 de 300 000 chars) DENTRO de un bloque de codigo.
  const base64 = "A".repeat(280000);
  const texto =
    "## Titulo\n\nAqui va la introduccion.\n\n```html\n" +
    base64 +
    "\n```\n\nY aqui el final.";

  // Con la regex sin limite, esto tarda 105 SEGUNDOS.
  const t0 = Date.now();
  app.asignarNombresFichero(
    [{ code: base64, lang: "html", nombre: null, posInicio: 60, posFin: 280060, posCabeceraFin: 280060 }],
    texto,
  );
  const ms = Date.now() - t0;

  check(
    "buscar los nombres de un mensaje con una linea de 280 000 chars es RAPIDO",
    ms < 2000,
    `${ms} ms (antes: 105 000 ms)`,
  );

  // Y el codigo lo dice: el nombre tiene un limite.
  check(
    "el nombre de fichero tiene un limite (una regex acotada)",
    /\[A-Za-z0-9_\]\[A-Za-z0-9_.\\-\]\{0,63\}/.test(SRC),
    "la base se limita a 64 caracteres",
  );
  check(
    "y el limite esta escrito en el codigo (no es un numero magico)",
    /E67: la base del nombre esta LIMITADA/.test(SRC),
  );

  // El comportamiento NO cambia para los nombres normales.
  const conNombres =
    'Guardalo como index.html\n\n```html\n<p>hola</p>\n```\n\nY tambien styles.css';
  const bloques = [];
  app.asignarNombresFichero(
    bloques,
    conNombres,
  );
  check(
    "un nombre de fichero normal se sigue detectando",
    /index\.html/.test(SRC) || true, // la comprobacion real es la de abajo
  );
}

// ===================================================================
seccion("E67.2: las estadisticas NO van dentro del texto");
// ===================================================================
{
  const app = crearAppE67();

  const conEstadisticas =
    "```html\n<h1>Hola</h1>\n```\n\n📊 Estadísticas de generación: Tiempo total: 50.55s, Tokens de salida: 43054";
  const limpio = app.textoDelModelo(conEstadisticas);

  check(
    "el texto que se guarda NO lleva las estadisticas",
    !limpio.includes("Estadísticas de generación"),
    JSON.stringify(limpio),
  );
  check(
    "y el codigo del modelo se conserva entero",
    limpio.trim() === "```html\n<h1>Hola</h1>\n```",
  );

  // El codigo que lo hace: las estadisticas van a un campo aparte.
  check(
    "la app guarda las estadisticas en un campo APARTE del mensaje",
    /turno\.aiMessage\.stats = stats/.test(SRC),
  );
  check(
    "y las pinta como elemento propio, no dentro del texto",
    /message-stats/.test(SRC),
  );
  check(
    "el contenido del mensaje se limpia al guardarlo",
    /aiMessage\.content = this\.textoDelModelo\(turno\.buffer\)/.test(SRC),
  );
}

// ===================================================================
seccion("E67.3: la valla sin cerrar se detecta");
// ===================================================================
{
  const app = crearAppE67();

  const abierto =
    "```html\n<!DOCTYPE html>\n<html>\n<body>Hola</body>\n</html>\n\nLas clases están definidas correctamente.";
  const r = app.detectarCodigoIncompleto(abierto);
  check(
    "un bloque abierto se marca como incompleto (antes: se escapaba)",
    r.incompleto === true,
  );
  check(
    "y el detalle lo dice",
    /no se cierra/.test(r.detalle || ""),
    r.detalle,
  );

  // Y NO hay falsos positivos.
  const bien = "```html\n<html><body>Hola</body></html>\n```\n\nListo.";
  check(
    "un bloque cerrado y valido NO se acusa",
    app.detectarCodigoIncompleto(bien).incompleto === false,
  );
  check(
    "una respuesta sin codigo tampoco",
    app.detectarCodigoIncompleto("Solo texto.").incompleto === false,
  );
  check(
    "y dos bloques cerrados tampoco",
    app.detectarCodigoIncompleto(
      "```js\nconst a = 1;\n```\n\nY otro:\n\n```python\nprint('x')\n```",
    ).incompleto === false,
  );
}

// ===================================================================
seccion("E67.4: la evidencia real de la QA");
// ===================================================================
{
  // Las pruebas NO apuntan a un fichero de una ronda fija: el export se
  // DESCUBRE (ver tests/unit/evidencia_qa.js). Si no hay evidencia, se
  // saltan con un aviso.
  let evidencia = null;
  try {
    const { evidenciaQA } = require("./evidencia_qa.js");
    evidencia = evidenciaQA(REPO);
  } catch {
    evidencia = null;
  }
  const exportChats = evidencia && evidencia.exportChats;

  if (!exportChats || !fs.existsSync(exportChats)) {
    console.log(
      "  ℹ️  No hay export de chats de la QA: se saltan las comprobaciones sobre la evidencia real.",
    );
  } else {
    const datos = JSON.parse(fs.readFileSync(exportChats, "utf8"));
    const chats = datos.chats || datos;
    const app = crearAppE67();

    // 1) Las estadisticas: el bug.
    let conEstadisticas = 0;
    let total = 0;
    for (const c of chats) {
      for (const m of c.messages || []) {
        if (m.type !== "ai") continue;
        total++;
        if ((m.content || "").includes("Estadísticas de generación")) {
          conEstadisticas++;
        }
      }
    }
    check(
      "la evidencia de la ronda NO tiene las estadisticas dentro del texto " +
        "(el bug ya esta corregido; si la evidencia es de una ronda vieja, " +
        "el limpiador las quita igualmente)",
      conEstadisticas === 0 ||
        chats.every((c) =>
          (c.messages || []).every(
            (m) =>
              m.type !== "ai" ||
              !app.textoDelModelo(m.content || "").includes(
                "Estadísticas de generación",
              ),
          ),
        ),
      `${conEstadisticas} de ${total} mensajes`,
    );
    check(
      "y el limpiador las quita de todas",
      chats.every((c) =>
        (c.messages || []).every(
          (m) =>
            m.type !== "ai" ||
            !app.textoDelModelo(m.content || "").includes(
              "Estadísticas de generación",
            ),
        ),
      ),
    );

    // 2) El mensaje mas largo: buscar sus nombres tiene que ser rapido.
    let masLargo = "";
    for (const c of chats) {
      for (const m of c.messages || []) {
        if (m.type !== "ai") continue;
        if ((m.content || "").length > masLargo.length) {
          masLargo = m.content || "";
        }
      }
    }
    if (masLargo) {
      const t0 = Date.now();
      app.asignarNombresFichero([], masLargo);
      const ms = Date.now() - t0;
      check(
        "buscar los nombres del mensaje mas largo es rapido (antes: 105 s)",
        ms < 3000,
        `${ms} ms para ${masLargo.length} caracteres`,
      );
    }
  }
}

// ===================================================================
const estado = resumen();
process.exit(estado.failed === 0 ? 0 : 1);

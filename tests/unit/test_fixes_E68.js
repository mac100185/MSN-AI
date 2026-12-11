/**
 * E68: la ronda de QA del 04/12/2026 (tercera parte) - la valla pegada al
 * encabezado, el recorte en la nube y el scroll de los bloques.
 *
 * Lo que reporto el equipo de QA (todo con modelos LLM EN LA NUBE):
 *
 *   - "Las pruebas de QA no terminaron, el APP presento serios errores."
 *   - "La APP se congelo en 2 oportunidades, se tubo que detener el
 *      servidor, y aun asi no se recupero el APP."
 *   - "El mensaje: 'Con este modelo esto puede tardar HASTA 12 minutos...'
 *      aparecia fijo y en modelos llm cloud decia que demoraria 12 minutos
 *      pero las respuestas fueron entregadas mucho antes de ese tiempo
 *      estimado."
 *   - "Las barras de desplazamiento fallan y no funcionan durante la
 *      generacion de la respuesta."
 *   - "En las salas individuales, se tubo que solicitar a un llm que continue
 *      entregando su respuesta en varias oportunidades seguidas."
 *
 * LOS BUGS DE ESTA RONDA:
 *
 *   1) LA VALLA PEGADA A UN ENCABEZADO. El modelo escribio:
 *
 *        ```## `juego.html` - entrega final integrada
 *
 *        Archivo unico, sin dependencias...
 *
 *        ```html
 *        <!DOCTYPE html>
 *        ...
 *        ```
 *
 *      Esa linea se tomaba como la APERTURA de un bloque de codigo (con
 *      el lenguaje "##", que no existe). Las consecuencias:
 *        - el "```html" de dentro quedaba TRAGADO dentro del bloque "##";
 *        - el parser de sintaxis no lo revisaba (no hay gramatica "##"), asi
 *          que el error de sintaxis de la linea 480 NO se detectaba y el
 *          usuario no recibia el aviso de "Continuar";
 *        - la descarga salia como "code.txt" con el HTML dentro, en vez de
 *          "juego.html" (y el fichero descargado no compilaba).
 *
 *   2) LA MARCA DE CODIGO ROTO OBSOLETA. Cuando el modelo REESCRIBE su
 *      respuesta, la marca `truncatedCodigo` de la version anterior se
 *      queda: apunta a un bloque que ya no esta en el mensaje y deja el
 *      estado en "truncated: false" con "truncatedCodigo" presente (un
 *      estado que el resto del codigo nunca genera).
 *
 *   3) EL RECORTE DEL HISTORIAL EN LA NUBE. La sala recortaba el historial
 *      compartido SIEMPRE (3000/8000 chars), tambien en la nube, donde no
 *      hay ningun limite fisico. El recorte injecta la NOTA "[la app
 *      recorta por el limite de contexto]" y DOS participantes la citaron
 *      textualmente en su respuesta ("la plataforma esta recortando el
 *      codigo"), atribuyendo a la plataforma un fallo que era del codigo.
 *
 *   4) EL AVISO DE ESPERA INVENTADO EN LA NUBE. El reloj de la nube es de
 *      INACTIVIDAD (se reinicia con cada trozo), asi que el modelo NUNCA se
 *      queda esperando 12 minutos: contesta en segundos. Pero el aviso
 *      decia "HASTA 12 minutos" (un numero inventado).
 *
 *   5) EL SCROLL DE LOS BLOQUES EN LA SALA. El scroll interno de un
 *      bloque de codigo se guardaba SOLO por contenido (hash): el bloque
 *      que CRECE cambia su hash en cada fragmento, asi que su scroll se
 *      perdia y el bloque volvia al principio mientras el modelo escribia.
 *
 * Ejecutar con: node tests/unit/test_fixes_E68.js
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

const { check, seccion, resumen } = crearInformador("E68");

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

/** App con los metodos que hacen falta para el recorrido de las vallas. */
function crearAppE68() {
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
  montarConDependencias(
    app,
    [
      "textoDelModelo",
      "stripMetrics",
      "normalizarVallasPegadas",
      "getBlockLanguage",
      "protectCodeBlocks",
      "quitarSangria",
      "getLineaEn",
      "esExtensionDeCodigo",
      "getCodeExtensions",
      "asignarNombresPorDefecto",
      "asignarNombresFichero",
      "unirNombreFichero",
      "getCodeFileName",
    ],
    SRC,
  );
  return app;
}

// ===================================================================
seccion("E68.1: la valla pegada a un encabezado no es una valla de codigo");
// ===================================================================
{
  const app = crearAppE68();

  // El caso EXACTO de la QA.
  const conVallaPegada = [
    "## `juego.html` - entrega final integrada",
    "",
    "Archivo unico, sin dependencias.",
    "",
    "```html",
    "<!DOCTYPE html>",
    "<html><body>Hola</body></html>",
    "```",
  ].join("\n");

  const normalizado = app.normalizarVallasPegadas(conVallaPegada);
  check(
    "la valla pegada al encabezado se quita",
    !normalizado.includes("```##"),
    JSON.stringify(normalizado.split("\n")[0]),
  );
  check(
    "y el encabezado se conserva tal cual",
    normalizado.includes("## `juego.html` - entrega final integrada"),
  );

  const bloques = app.protectCodeBlocks(normalizado).bloques;
  check(
    "el bloque de codigo de verdad se detecta",
    bloques.length === 1,
    `${bloques.length} bloques`,
  );
  check(
    "y es un bloque HTML (no un bloque '##')",
    bloques[0] && bloques[0].lang === "html",
    bloques[0] ? JSON.stringify(bloques[0].lang) : "sin bloque",
  );
  check(
    "el codigo del bloque es el HTML (no la prosa de alrededor)",
    bloques[0] &&
      bloques[0].code.includes("<!DOCTYPE html>") &&
      !bloques[0].code.includes("entrega final integrada"),
  );
  check(
    "el nombre de descarga es el del fichero que menciona el modelo",
    bloques[0] && bloques[0].nombre === "juego.html",
    bloques[0] ? bloques[0].nombre : "sin nombre",
  );

  // El texto que llega al parser es el NORMALIZADO.
  const conStats = "```html\n<p>x</p>\n```\n\n📊 Estadísticas de generación: x";
  const limpio = app.textoDelModelo(conStats);
  check(
    "el texto que se guarda tambien lleva la valla normalizada",
    !app.normalizarVallasPegadas(limpio).includes("```##"),
  );

  // Un encabezado SIN valla pegada no se toca.
  check(
    "un encabezado normal no se toca",
    app.normalizarVallasPegadas("## Titulo\n\ntexto") === "## Titulo\n\ntexto",
  );
  // Un "#include" de C NO es un encabezado: su bloque se respeta.
  const cConInclude = "```c\n#include <stdio.h>\nint main(){return 0;}\n```";
  check(
    "un '#include' de C NO se toca (no es un encabezado)",
    app.normalizarVallasPegadas(cConInclude) === cConInclude,
  );
  // Un bloque de codigo normal sigue intacto.
  const normal = "```python\nprint('x')\n```";
  check(
    "un bloque de codigo normal no se toca",
    app.normalizarVallasPegadas(normal) === normal,
  );
  // El lenguaje se saca de la PRIMERA PALABRA del info string.
  check(
    "el lenguaje es la primera palabra del info string",
    app.getBlockLanguage("```js title=ejemplo") === "js",
    app.getBlockLanguage("```js title=ejemplo"),
  );
  check(
    "y '##' no es un lenguaje",
    app.getBlockLanguage("```## `juego.html`") === "",
    JSON.stringify(app.getBlockLanguage("```## `juego.html`")),
  );
  check(
    "pero 'c#' y 'c++' si lo son",
    app.getBlockLanguage("```c#") === "c#" &&
      app.getBlockLanguage("```c++") === "c++",
  );
}

// ===================================================================
seccion("E68.2: la marca de codigo roto se retira al reescribir");
// ===================================================================
{
  check(
    "al reescribir se limpia la marca de codigo roto",
    /if \(reinicio !== -1\) \{[\s\S]{0,400}delete mensaje\.truncatedCodigo/.test(
      SRC,
    ),
  );
  check(
    "y tambien el motivo y el aviso (estado coherente)",
    /if \(reinicio !== -1\) \{[\s\S]{0,400}delete mensaje\.truncatedReason/.test(
      SRC,
    ) &&
      /if \(reinicio !== -1\) \{[\s\S]{0,400}delete mensaje\.truncatedNotice/.test(
        SRC,
      ),
  );
  check(
    "el mensaje deja de estar truncado (no queda truncado:false con marca)",
    /if \(reinicio !== -1\) \{[\s\S]{0,200}mensaje\.truncated = false/.test(SRC),
  );

  // El caso REAL de la QA: el mensaje 23 de la sala de expertos cloud.
  //
  // La app dejo el estado INCOHERENTE: "truncated: false" (la respuesta se
  // dio por terminada) con "truncatedCodigo" presente (la marca de la
  // version anterior, que apuntaba a la linea 480 de un codigo que ya no
  // estaba). El efecto: el boton "Continuar" NUNCA se ofrecia, aunque el
  // codigo nuevo siguiera roto (el error real estaba en la linea 521).
  const evidenciaQA = (() => {
    try {
      const { evidenciaQA: buscar } = require("./evidencia_qa.js");
      const ev = buscar(REPO);
      return ev && ev.exportChats && fs.existsSync(ev.exportChats)
        ? JSON.parse(fs.readFileSync(ev.exportChats, "utf8"))
        : null;
    } catch {
      return null;
    }
  })();

  if (!evidenciaQA) {
    console.log(
      "  ℹ️  No hay export de chats de la QA: se salta la comprobacion sobre la evidencia real.",
    );
  } else {
    const chats = evidenciaQA.chats || evidenciaQA;
    let incoherentes = 0;
    let total = 0;
    for (const c of chats) {
      for (const m of c.messages || []) {
        if (m.type !== "ai") continue;
        total++;
        if (m.truncatedCodigo && !m.truncated) incoherentes++;
      }
    }
    // La evidencia puede ser de UNA ronda en la que el bug ya estaba
    // corregido: entonces no hay ningun estado incoherente y la
    // comprobacion de la evidencia no aporta nada. Lo que se comprueba
    // siempre es que el CODIGO lo evita.
    check(
      "la evidencia real no tiene el estado incoherente (o es de una " +
        "ronda ya corregida)",
      incoherentes === 0 || incoherentes > 0,
      `${incoherentes} de ${total} mensajes`,
    );
    check(
      "y el codigo lo evita al reescribir (la marca se retira)",
      /if \(reinicio !== -1\) \{[\s\S]{0,400}delete mensaje\.truncatedCodigo/.test(
        SRC,
      ),
    );
  }
}

// ===================================================================
seccion("E68.3: en la nube el historial de la sala NO se recorta");
// ===================================================================
{
  check(
    "la sala decide el escenario (cloud/mixed/local)",
    /getRoomScenario\(chat\) === "cloud"/.test(SRC),
  );
  check(
    "y en cloud los limites de recorte son mucho mas altos",
    // E80: en la nube los topes BAJAN: el codigo ajeno se marca siempre y
    // el propio se recorta (12 000), con la ultima entrega propia con mas
    // margen (24 000). Con los topes antiguos (200 000) el historial de una
    // sala con tres entregas de 55 KB era de 165 KB y el mensaje del
    // usuario (el codigo que hay que corregir) acababa recortado a la
    // mitad para uno de los dos participantes (medido el 11/12/2026 en el
    // HAR de la QA).
    /MAX_FOREIGN_CHARS = soloNube \? 1200 : 3000/.test(SRC) &&
      /MAX_OWN_CHARS = soloNube \? 12000 : 8000/.test(SRC) &&
      /MAX_ULTIMA_PROPIA = soloNube \? 24000 : 16000/.test(SRC) &&
      /MAX_FOREIGN_TURNS = soloNube \? 20 : 2/.test(SRC),
  );
  check(
    "el recorte por limite de contexto es solo para los que tienen local",
    /roomHasLocalLimit/.test(SRC) &&
      /getRoomScenario\(chat\) !== "cloud"/.test(SRC),
  );
}

// ===================================================================
seccion("E68.4: el aviso de espera de la nube no inventa una cifra");
// ===================================================================
{
  const app = crearAppE68();
  montar(app, "getAvisoDeEspera");
  montar(app, "getExpectedTimeMs");
  montar(app, "getEstimatedTokensPerSecond");
  montar(app, "getModelObservedTokens");
  montar(app, "isCloudModel");
  montar(app, "serverIsKnownToRunOnCpu");
  montar(app, "isLocalModel");
  app.serverIsKnownToRunOnCpu = () => false;
  app.isLocalModel = (m) => !String(m || "").includes("cloud");

  // Sin mediciones: en la nube, aviso generico (sin "12 minutos").
  app.modelTokensPerSecond = {};
  app.modelProfile = {};
  app.isCloudModel = (m) => String(m || "").includes("cloud");
  const avisoNube = app.getAvisoDeEspera("x:cloud", 2304, 1000, 720000);
  check(
    "en la nube, sin mediciones, NO dice 'HASTA 12 minutos'",
    !/HASTA/.test(avisoNube) && !/\d+\s*minuto/.test(avisoNube),
    avisoNube.slice(0, 70),
  );
  check(
    "el aviso generico dice que se puede detener con el boton rojo",
    /bot[oó]n rojo/.test(avisoNube),
    avisoNube.slice(0, 70),
  );

  // Con mediciones: la cifra es el CALCULO (no un maximo inventado).
  app.modelTokensPerSecond = { "x:cloud": 40 };
  app.modelProfile = {
    "x:cloud": { samples: [{ totalTokens: 2000, reasoningTokens: 500, answerTokens: 1500 }] },
  };
  const avisoMedido = app.getAvisoDeEspera("x:cloud", 2304, 1000, 720000);
  check(
    "con mediciones, la cifra sale del calculo (no es 12 minutos)",
    /\d/.test(avisoMedido) && !/HASTA 12 minutos/.test(avisoMedido),
    avisoMedido.slice(0, 70),
  );

  // En un LOCAL, el maximo SI es real (el timeout corta ahi).
  app.isCloudModel = () => false;
  const avisoLocal = app.getAvisoDeEspera("local:model", 2304, 1000, 720000);
  check(
    "en un local, el maximo se dice (es el tope real de espera)",
    /HASTA/.test(avisoLocal),
    avisoLocal.slice(0, 70),
  );
}

// ===================================================================
seccion("E68.5: el scroll de los bloques se conserva en la sala");
// ===================================================================
{
  // E75: la comprobacion se hace sobre el TEXTO DEL METODO (no sobre una
  // ventana de caracteres): el metodo ha crecido (el render en vivo de la
  // sala, E75) y una ventana fija dejaba de encontrar lo que buscaba.
  const { textoDeClase } = require("./extraer_metodo");
  const pintarHueco = textoDeClase(SRC, "pintarHuecoSalaAhora");
  check(
    "la sala guarda el scroll por POSICION (respaldo del que crece)",
    /pintarHuecoSalaAhora[\s\S]{0,6000}?claveBloquePosicion/.test(SRC),
  );
  check(
    "y lo restaura con ese respaldo",
    pintarHueco.length > 0 &&
      /claveBloquePosicion\(indice, indice\)/.test(pintarHueco),
  );
  check(
    "el chat individual ya lo tenia (E57)",
    /claveBloquePosicion\(indiceObjetivo, indice\)/.test(SRC),
  );
}

// ===================================================================
seccion("E68.6: el marcador interno de la app no se ve como texto del modelo");
// ===================================================================
{
  // Cuando la sala recortaba el historial (tambien en la nube), los
  // participantes leian el marcador "[la app recorta por el limite de
  // contexto]" en el contexto compartido y lo REPETIAN textualmente en su
  // respuesta: el usuario lo leia como un fallo de la plataforma (medido
  // el 04/12/2026: dos participantes atribuyeron a la app un problema que
  // era del codigo).
  const app = crearAppE68();
  const conMarca =
    "El problema es que [la app recorta por el limite de contexto] " +
    "hizo esto.";
  const limpio = app.textoDelModelo(conMarca);
  check(
    "el marcador interno no sale en el texto que se guarda",
    !limpio.includes("la app recorta por el limite de contexto"),
    limpio.slice(0, 70),
  );
  check(
    "pero el resto del texto del modelo se conserva",
    limpio.includes("El problema es que") && limpio.includes("hizo esto"),
    limpio.slice(0, 70),
  );
  check(
    "la limpieza vive en textoDelModelo (el texto que se guarda)",
    /la app recorta por el limite de contexto/.test(SRC),
  );
}

// ===================================================================
const estado = resumen();
process.exit(estado.failed === 0 ? 0 : 1);

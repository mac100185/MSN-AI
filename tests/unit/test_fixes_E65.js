/**
 * E65: las correcciones de la ronda de QA del 04/12/2026.
 *
 * La evidencia (tmp_msn/logs_pruebas/, 847 lineas de consola + HAR +
 * export) mostraba cuatro problemas:
 *
 *  1. El usuario veía la CLAVE CRUDA en el desplegable de nivel de
 *     razonamiento:
 *        "⚠️ Traducción no encontrada: settings.reasoning_effort_xhigh_short"
 *     El servidor puede informar niveles que la app no conocia (xhigh,
 *     minimal, ultra). El desplegable必须 mostrar el nombre del nivel.
 *
 *  2. Al pulsar STOP en la sala, la app reintentaba sin razonamiento y
 *     acababa mostrando un error ("HTTP 200: empty response") cuando lo
 *     que el usuario habia pedido era PARAR.
 *
 *  3. El render era lentisimo: "RENDER TOTAL MUY LENTO: 509.70ms - ESTE ES
 *     EL PROBLEMA" y el hilo principal se quedaba bloqueado 696 ms (con 14
 *     mensajes, el navegador hacia 14 layouts: uno por mensaje).
 *
 *  4. "Limpiar chat" vaciaba la conversacion SIN preguntar: el usuario lo
 *     pulso en tres chats y perdio el contenido (los tres chats salieron
 *     vacios en la exportacion).
 *
 * Y, al revisar la evidencia a fondo, un quinto problema de fondo:
 *
 *  5. En la nube, el PRIMER intento se dimensionaba a la baja (512 tokens)
 *     con una medicion de una ronda anterior MUY corta. Los tres
 *     participantes se cortaron y el usuario tuvo que pulsar "Continuar" a
 *     mano en cada uno. En la nube, `num_predict` es un MAXIMO: pedir mas
 *     no cuesta nada y pedir de menos obliga a repetir (que es lo que cuesta
 *     tiempo y dinero).
 *
 * Ejecutar con: node tests/unit/test_fixes_E65.js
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

// E61: el extractor COMPARTIDO (salta comentarios, cadenas y plantillas al
// contar las llaves). Contar llaves a pelo se rompe con una llave dentro de
// un comentario: lo vigila test_lint_extractores_e61.js.
const { textoDe, textoDeClase } = require("./extraer_metodo.js");

// El extractor compartido recibe la FUENTE como primer argumento.
const dePrototype = (nombre) => textoDe(SRC, nombre);
const deClase = (nombre) => textoDeClase(SRC, nombre);

const { check, seccion, resumen } = crearInformador("E65");

const SRC = fs.readFileSync(
  path.join(__dirname, "..", "..", "msn-ai.js"),
  "utf8",
);

// ===================================================================
seccion("E65.1: el nivel de razonamiento desconocido se muestra legible");
// ===================================================================
{
  const app = crearApp({
    dom: crearDom(),
    stubs: { settings: {}, chats: [], t: crearTraductor() },
  });
  montar(app, "etiquetaNivelRazonamiento");

  // El traductor de pruebas devuelve la CLAVE cuando no la encuentra (es lo
  // que hacia la app real: por eso el usuario veía la clave cruda).
  const etiqueta = app.etiquetaNivelRazonamiento("xhigh");
  check(
    "un nivel sin traduccion NO se muestra como la clave cruda",
    !String(etiqueta).includes("settings.reasoning_effort"),
    `${etiqueta}`,
  );
  check(
    "y se muestra el nombre del nivel (legible)",
    /^[A-Za-zÀ-ÿ]/.test(String(etiqueta)),
    `${etiqueta}`,
  );

  // Con traduccion, se usa la traduccion (el idioma del usuario).
  const app2 = crearApp({
    dom: crearDom(),
    stubs: { settings: {}, chats: [] },
  });
  montar(app2, "etiquetaNivelRazonamiento");
  app2.t = (k) => (k === "settings.reasoning_effort_low_short" ? "Bajo" : k);
  check(
    "un nivel CON traduccion usa la traduccion",
    app2.etiquetaNivelRazonamiento("low") === "Bajo",
    app2.etiquetaNivelRazonamiento("low"),
  );

  // El sufijo largo tambien se pide con el helper (no con una clave a pelo).
  const largo = app2.etiquetaNivelRazonamiento("xhigh", "");
  check(
    "el sufijo largo tambien devuelve algo legible",
    largo === "Xhigh",
    largo,
  );

  // Los 8 puntos donde se construia la etiqueta a pelo usan el helper.
  const sueltos = SRC.match(
    /this\.t\(\s*`settings\.reasoning_effort_\$\{/g,
  );
  check(
    "ningun punto construye la etiqueta del nivel a pelo",
    !sueltos,
    `${sueltos ? sueltos.length : 0} sitios`,
  );
  check(
    "y todos usan el helper",
    (SRC.match(/etiquetaNivelRazonamiento\(/g) || []).length >= 8,
    `${(SRC.match(/etiquetaNivelRazonamiento\(/g) || []).length} usos`,
  );
}

// ===================================================================
seccion("E65.2: STOP en la sala no reintenta ni muestra error");
// ===================================================================
{
  const fuente = dePrototype("sendToAIWithoutStreaming");
  check(
    "antes de reintentar sin razonamiento se comprueba si el usuario paro",
    /respondingChats\s*&&\s*!this\.respondingChats\.has\(chat\.id\)/.test(
      fuente.replace(/\s+/g, " "),
    ),
  );
  check(
    "y si paro, se lanza una cancelacion (no un error)",
    /throw new DOMException\(\s*"Request aborted by user",\s*"AbortError"\s*\)/.test(
      fuente,
    ),
  );
  check(
    "el reintento abortado tambien se propaga como cancelacion",
    /retryError\?\.name === "AbortError"/.test(fuente),
  );
}

// ===================================================================
seccion("E65.3: el render se hace en un fragmento (un solo layout)");
// ===================================================================
{
  const fuente = deClase("renderMessages");
  check(
    "los mensajes se montan en un fragmento",
    /document\.createDocumentFragment\(\)/.test(fuente),
  );
  check(
    "y el fragmento se inserta de UNA vez",
    /messagesArea\.appendChild\(fragmento\)/.test(fuente),
  );
  // Lo importante: NO se cuelga cada MENSAJE del DOM por separado (eso
  // hacia un layout por mensaje). Los adjuntos si se cuelgan al final (no
  // son mensajes) y el fragmento se inserta de una vez.
  const colgados = fuente.match(/messagesArea\.appendChild\(/g) || [];
  check(
    "no se cuelga cada mensaje del DOM por separado (un layout por mensaje)",
    !/messagesArea\.appendChild\(messageElement\)/.test(fuente),
    `${colgados.length} appendChild al area`,
  );
  // E80: el render se inserta por LOTES cuando el chat es grande (el hilo
  // principal no se bloquea mas de 2 s). Para un chat que cabe en un lote,
  // el rendu sigue siendo sincrono (una sola insercion).
  check(
    "y el fragmento se inserta de UNA vez (un solo layout)",
    (fuente.match(/messagesArea\.appendChild\(fragmento\)/g) || []).length === 1,
  );
  check(
    "E80: los chats grandes se insertan por lotes (un frame por lote)",
    /programarSiguienteLote\(procesarLote\)/.test(fuente) &&
      /_tokenRenderMensajes/.test(fuente),
  );
}

// ===================================================================
seccion("E65.4: limpiar el chat pide confirmacion");
// ===================================================================
{
  const fuente = deClase("setupEventListeners");
  check(
    "limpiar el chat pregunta antes de vaciar",
    /clear-current-chat-btn[\s\S]{0,1200}confirm\(/.test(fuente),
  );
  check(
    "y si el usuario dice que no, no se vacia",
    /if \(\s*!confirm\([\s\S]{0,300}?\)\s*\) \{\s*return;/.test(fuente),
  );
  check(
    "el aviso sale de la traduccion",
    /chat\.clear_confirm/.test(fuente),
  );

  // La clave existe en los 22 idiomas.
  const lang = path.join(__dirname, "..", "..", "lang");
  const ficheros = fs
    .readdirSync(lang)
    .filter((f) => f.endsWith(".json") && f !== "index.json");
  const sinClave = ficheros.filter((f) => {
    const datos = JSON.parse(fs.readFileSync(path.join(lang, f), "utf8"));
    return !datos.chat || !datos.chat.clear_confirm;
  });
  check(
    "la clave de confirmacion esta en los 22 idiomas",
    sinClave.length === 0,
    sinClave.length ? sinClave.join(", ") : `${ficheros.length} idiomas`,
  );
}

// ===================================================================
seccion("E65.5: en la nube el primer intento pide el techo completo");
// ===================================================================
{
  const app = crearApp({
    dom: crearDom(),
    stubs: { settings: {}, chats: [], modelProfile: {} },
  });
  montarConDependencias(app, [
    "getDimensionedNumPredict",
    "getModelBudgetFloor",
    "getModelObservedTokens",
    "getBudgetCeiling",
    "getSafeNumPredict",
    "getMaxTokensForTimeout",
    "getEffectiveContextSize",
    "isCloudModel",
    "isLocalModel",
    "noteModelProfile",
  ]);
  app.isCloudModel = (m) => /:cloud$|-cloud$/.test(String(m || ""));
  app.isLocalModel = (m) => !app.isCloudModel(m);

  const cloud = "gpt-oss:120b-cloud";
  const local = "qwen3.5:4b";

  // Una medicion MUY corta (la de una ronda de confirmacion).
  app.noteModelProfile(cloud, 143, "r".repeat(74 * 4), "a".repeat(69 * 4));

  const techo = app.getBudgetCeiling(cloud, 2000, null);
  const primer = app.getDimensionedNumPredict(cloud, techo);
  check(
    "en la nube el primer intento pide el TECHO (no el dimensionado a la baja)",
    primer === techo,
    `primer=${primer} techo=${techo}`,
  );
  check(
    "y el techo es mucho mayor que el dimensionado a la baja (512)",
    primer > 512,
    `${primer} tokens`,
  );

  // En un LOCAL se conserva el dimensionado optimista: ahi pedir mas son
  // mas minutos de espera en la CPU.
  app.noteModelProfile(local, 800, "r".repeat(4000), "a".repeat(4000));
  const techoLocal = app.getBudgetCeiling(local, 2000, null);
  const primerLocal = app.getDimensionedNumPredict(local, techoLocal);
  check(
    "en un modelo LOCAL se conserva el dimensionado optimista",
    primerLocal < techoLocal,
    `local primer=${primerLocal} techo=${techoLocal}`,
  );

  // El motivo esta escrito en el codigo (para que no se deshaga sin querer).
  const fuente = dePrototype("getDimensionedNumPredict");
  check(
    "el codigo explica por que en la nube se pide el techo",
    /num_predict.{0,120}MAXIMO|MAXIMO.{0,120}num_predict/.test(fuente) ||
      /pedir de mas es gratis/.test(fuente),
  );
}

// ===================================================================
seccion("E65.6: el auto-continuar tambien funciona en la sala");
// ===================================================================
{
  // La continuacion de la sala se hace AL FINAL de la ronda (no durante):
  // durante la ronda el chat esta "ocupado" y dos participantes en paralelo
  // se pisarian.
  const sala = dePrototype("sendExpertRoomMessage");
  check(
    "la sala continua sola las respuestas que se cortaron",
    /continuarRespuestasCortadasDeLaSala/.test(sala),
    `${sala.length} caracteres`,
  );

  const metodo = dePrototype("continuarRespuestasCortadasDeLaSala");
  check(
    "el metodo existe y continua solo lo que se corto en ESTA ronda",
    /inicioRonda/.test(metodo) && /truncatedReason === "length"/.test(metodo),
  );
  check(
    "y las continua de una en una (no en paralelo)",
    /for \(const mensaje of candidatos\)/.test(metodo),
  );

  const fuente = dePrototype("autoContinuarSiProcede");
  check(
    "el modelo que decide es el del MENSAJE (en una sala mixta, chat.model es el primero)",
    /mensaje\.model \|\| chat\.model/.test(fuente),
  );
  check(
    "la continuacion interna salta el control de 'ocupado' (si no, no podria encadenarse)",
    /interno:\s*true/.test(fuente),
  );

  const entrada = dePrototype("continuarRespuesta");
  check(
    "el punto de entrada acepta la llamada interna",
    /opciones/.test(entrada) && /opciones\.interno|const interno/.test(entrada),
  );

  // Y la sala ENCADENA: si la continuacion tambien se corta, se continua
  // sola otra vez.
  const enSala = dePrototype("continuarEnSala");
  check(
    "la continuacion de la sala se encadena sola",
    /autoContinuarSiProcede/.test(enSala),
  );
}

// ===================================================================
comprobar();

function comprobar() {
  // (todo lo de arriba es sincrono: se ejecuta al cargar el fichero)
  const estado = resumen();
  process.exit(estado.failed === 0 ? 0 : 1);
}

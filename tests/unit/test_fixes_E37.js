/**
 * Pruebas de la ronda E37: la continuacion que no cabe y los adjuntos que
 * se acumulan.
 *
 * E37 responde a lo que el usuario vio en las pruebas del 26/11/2026
 * (modelos en la nube, chats individuales y salas de expertos):
 *
 *  1. Al pulsar "Continuar" en un chat individual solo se veian las
 *     ESTADISTICAS del proceso: la respuesta no se completaba.
 *  2. Las respuestas eran incoherentes: en la sala, los dos participantes
 *     respondieron sobre un documento distinto del que preguntaba el
 *     usuario ("el archivo es hibrido", "contaminacion de archivos").
 *
 * Las causas (comprobadas con el HAR de las pruebas y con el modelo real):
 *
 *  A) La continuacion recarga TODOS los adjuntos del chat y reconstruia el
 *     prompt con el historial COMPLETO: el prompt llego a 217 976 tokens
 *     para un contexto de 32 768 y el modelo no genero nada (0 tokens).
 *  B) Los adjuntos se acumulaban: `chat.attachments` guarda todos los
 *     PDF del chat y se mandaban enteros en cada turno (691 577 caracteres).
 *  C) En la sala, el PRIMER participante marcaba el adjunto como leido y el
 *     segundo recibia solo una referencia: los prompts del mismo turno eran
 *     distintos (56 015 frente a 28 401 caracteres).
 *  D) Las estadisticas de la app se concatenaban al final del mensaje, asi
 *     que al continuar quedaban EN MEDIO del texto y el modelo las leia como
 *     parte de su propia respuesta.
 */
const fs = require("fs");
const path = require("path");

const REPO = path.join(__dirname, "..", "..");
const src = fs.readFileSync(path.join(REPO, "msn-ai.js"), "utf8");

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

function matchBrace(openIdx) {
  let depth = 0;
  for (let i = openIdx; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}") {
      depth--;
      if (depth === 0) return i;
    }
  }
  throw new Error("no se encontro la llave de cierre");
}

function extractFn(name) {
  let i = src.indexOf(`MSNAI.prototype.${name} = function`);
  const idxAsync = src.indexOf(`MSNAI.prototype.${name} = async function`);
  if (i === -1) i = idxAsync;
  if (i === -1) throw new Error(`no existe la funcion ${name}`);
  const braceIdx = src.indexOf("{", i);
  return src.slice(i, matchBrace(braceIdx) + 1);
}

function extractMethod(name) {
  const re = new RegExp(`\\n  (async )?${name}\\s*\\([^)]*\\)\\s*\\{`);
  const m = src.match(re);
  if (!m) throw new Error(`no existe el metodo ${name}`);
  const braceIdx = src.indexOf("{", m.index + m[0].length - 1);
  return src.slice(m.index, matchBrace(braceIdx) + 1);
}

/**
 * Evalua una funcion suelta de MSNAI.prototype contra un `this` de mentira.
 * Sirve para comprobar el COMPORTAMIENTO, no solo que el codigo exista.
 */
function instantiate(fnSource, fakeThis) {
  const factory = new Function(
    fnSource.replace(
      /^MSNAI\.prototype\.[A-Za-z0-9_]+ = function/,
      "return function",
    ),
  );
  const inner = factory();
  return (...args) => inner.apply(fakeThis, args);
}

/**
 * Construye un `this` de mentira con varios metodos reales de la app, para
 * poder comprobar el comportamiento encadenado (p. ej. un metodo que llama
 * a otro).
 */
function fakeApp(nombres) {
  const app = {};
  for (const nombre of nombres) {
    app[nombre] = instantiate(extractFn(nombre), app);
  }
  return app;
}

// ===================================================================
console.log("\n=== E37.1: las estadisticas no se cuelan en el mensaje ===\n");
// ===================================================================
{
  const strip = extractFn("stripMetrics");
  check(
    "existe stripMetrics (quita las estadisticas de la app)",
    strip.length > 0,
  );
  check(
    "busca el texto de las estadisticas de generacion",
    strip.includes("Estadísticas de generación"),
  );
  check(
    "y las quita linea a linea",
    strip.includes(".split(\"\\n\")") && strip.includes(".filter("),
  );

  // Comportamiento real.
  const fn = instantiate(strip, {});
  const conStats =
    "Hola, aqui esta la respuesta.\n\n📊 Estadísticas de generación: Tiempo total: 31.70s, Tokens de entrada: 19066";
  const limpio = fn(conStats);
  check(
    "las estadisticas desaparecen del texto",
    !limpio.includes("Estadísticas de generación"),
    JSON.stringify(limpio.slice(-40)),
  );
  check(
    "pero el resto del texto se conserva",
    limpio.includes("Hola, aqui esta la respuesta."),
  );
  check(
    "un texto sin estadisticas no se toca",
    fn("sin nada que quitar") === "sin nada que quitar",
  );

  // El historial que ve el modelo va sin estadisticas.
  const sendToAI = extractMethod("sendToAI");
  check(
    "el historial que se manda al modelo va sin estadisticas",
    sendToAI.includes("this.stripMetrics(msg.content)"),
  );
}

// ===================================================================
console.log("\n=== E37.2: las estadisticas honestas (nube) ===\n");
// ===================================================================
{
  const sendToAI = extractMethod("sendToAI");
  check(
    "se distingue si el servidor dio eval_duration",
    sendToAI.includes("hayDuracion"),
  );
  check(
    "si no lo dio, la velocidad se muestra como '-' (no como 0)",
    sendToAI.includes('stats.speed === null ? "-"'),
  );
  check(
    "y tambien el tiempo de evaluacion",
    sendToAI.includes('stats.evalTime === null ? "-"'),
  );
}

// ===================================================================
console.log("\n=== E37.3: los adjuntos no se acumulan ===\n");
// ===================================================================
{
  const completos = extractFn("getAttachmentsToSendInFull");
  check(
    "existe getAttachmentsToSendInFull",
    completos.length > 0,
  );
  check(
    "un adjunto sin leer se manda entero",
    completos.includes("if (!meta.leido)"),
  );
  check(
    "un adjunto ya leido solo se manda si el mensaje lo nombra",
    completos.includes("isAttachmentMentioned("),
  );
  check(
    "la deteccion del nombre usa el texto del mensaje",
    extractFn("isAttachmentMentioned").includes("mensaje.includes(nombre)") ||
      extractFn("isAttachmentMentioned").includes("texto || \"\").includes(nombre)"),
  );

  // Comportamiento real.
  const app = fakeApp([
    "getAttachmentsToSendInFull",
    "isAttachmentMentioned",
    "ordenarAdjuntosParaEnvio",
    "ajustarContenidoAlHueco",
    "truncateDocumentForContext",
    // E43: el recorte por lineas completas (lo usa truncateDocumentForContext).
    "cortarPorLineas",
  ]);
  const chat = {
    attachments: [
      { id: "a1", name: "informe.pdf" },
      { id: "a2", name: "notas.txt", leido: true },
    ],
  };
  const fn = app.getAttachmentsToSendInFull;
  let ids = fn(chat, "hola");
  check(
    "el adjunto sin leer se manda entero",
    ids.has("a1") && !ids.has("a2"),
    `ids: ${[...ids].join(",")}`,
  );
  ids = fn(chat, "mira el notas.txt por favor");
  check(
    "si el mensaje nombra un adjunto ya leido, se vuelve a mandar",
    ids.has("a1") && ids.has("a2"),
    `ids: ${[...ids].join(",")}`,
  );

  // El orden: primero los que el usuario ha nombrado.
  const orden = app.ordenarAdjuntosParaEnvio(
    {
      attachments: [
        { id: "a1", name: "informe.pdf" },
        { id: "a2", name: "notas.txt" },
        { id: "a3", name: "otro.pdf" },
      ],
    },
    "mira notas.txt",
  );
  check(
    "los adjuntos nombrados por el usuario van primero",
    orden[0] && orden[0].name === "notas.txt",
    `orden: ${orden.map((a) => a.name).join(",")}`,
  );

  // El recorte: un documento que no cabe se RECORTA (cabecera + pie), no se
  // degrada a referencia. Es lo que necesitan las salas con modelos locales.
  const largo = "INICIO ".repeat(400) + "FINAL_UNICO";
  const ajuste = app.ajustarContenidoAlHueco(largo, 1000);
  check(
    "un documento que no cabe se recorta (no se degrada a referencia)",
    ajuste.recortado === true && ajuste.texto.length > 0,
    `len=${ajuste.texto.length}`,
  );
  check(
    "el recorte conserva el principio del documento",
    ajuste.texto.includes("INICIO"),
  );
  check(
    "y tambien el final",
    ajuste.texto.includes("FINAL_UNICO"),
  );
  check(
    "un documento que no cabe ni recortado se queda sin texto",
    app.ajustarContenidoAlHueco(largo, 100).texto === "",
  );
  check(
    "un documento que cabe entero no se toca",
    app.ajustarContenidoAlHueco("corto", 1000).recortado === false,
  );

  const referencia = extractFn("getAttachmentReference");
  check(
    "existe getAttachmentReference",
    referencia.length > 0,
  );
  check(
    "usa la clave de traduccion del adjunto ya leido",
    referencia.includes("chat.attachment_already_read"),
  );
  check(
    "e incluye un extracto para que el modelo distinga los documentos",
    referencia.includes("getAttachmentHeadExcerpt"),
  );

  const extracto = extractFn("getAttachmentHeadExcerpt");
  check(
    "existe getAttachmentHeadExcerpt",
    extracto.length > 0,
  );
  const fnExtracto = instantiate(extracto, {});
  check(
    "el extracto se cachea en el propio adjunto",
    fnExtracto({ id: "x", cabeza: "texto cacheado" }) === "texto cacheado",
  );

  const setExtracto = extractFn("setAttachmentHeadExcerpt");
  const meta = { id: "z" };
  const fnSet = instantiate(setExtracto, {});
  fnSet(meta, "a".repeat(2000));
  check(
    // E49: 400 caracteres eran muy pocos para distinguir un documento de
    // otro (el modelo recibia "Archivo ya leido: index.txt" y poco mas).
    "el extracto se limita a 1200 caracteres",
    meta.cabeza && meta.cabeza.length === 1200,
    `len: ${meta.cabeza ? meta.cabeza.length : 0}`,
  );
}

// ===================================================================
console.log("\n=== E37.4: marcar los adjuntos como leidos (solo si el turno fue bien) ===\n");
// ===================================================================
{
  const marcar = extractFn("markAttachmentsAsRead");
  check("existe markAttachmentsAsRead", marcar.length > 0);
  check(
    "marca la bandera 'leido'",
    marcar.includes("meta.leido = true"),
  );
  check(
    "y guarda el chat",
    marcar.includes("this.saveChats()"),
  );

  const marcarTurno = extractFn("markTurnAttachmentsAsRead");
  check(
    "existe markTurnAttachmentsAsRead (incluye los adjuntos del turno)",
    marcarTurno.length > 0,
  );
  check(
    "busca los adjuntos por nombre",
    marcarTurno.includes("String(p.nombre).trim()"),
  );

  // Comportamiento real: solo se marca lo que se mando.
  const chat = {
    attachments: [
      { id: "a1", name: "uno.pdf" },
      { id: "a2", name: "dos.pdf" },
    ],
  };
  let guardadas = 0;
  const fn = instantiate(marcar, {
    saveChats() {
      guardadas++;
    },
  });
  fn(chat, new Set(["a1"]));
  check(
    "solo se marca el adjunto que se mando",
    chat.attachments[0].leido === true && chat.attachments[1].leido === undefined,
  );
  check("y se guarda el chat una vez", guardadas === 1, `guardadas: ${guardadas}`);
}

// ===================================================================
console.log("\n=== E37.5: en la sala todos los participantes reciben lo mismo ===\n");
// ===================================================================
{
  const sala = extractFn("sendExpertRoomMessage");
  check(
    "la sala calcula el conjunto de adjuntos UNA vez",
    sala.includes("getAttachmentsToSendInFull("),
  );
  check(
    "y lo pasa a los participantes",
    // E53 (Fase 3): el objeto de opciones lleva tambien el callback de
    // progreso del streaming (no solo el conjunto de adjuntos).
    sala.includes("{ adjuntosCompletos, alProgresar }"),
  );
  check(
    "los adjuntos se marcan al FINAL de la ronda",
    sala.includes("markTurnAttachmentsAsRead("),
  );
  check(
    "y solo si alguien respondio bien",
    sala.includes("algunExito"),
  );

  const retry = extractFn("sendToAIWithRetry");
  check(
    "sendToAIWithRetry acepta las opciones",
    retry.includes("opciones = null"),
  );
  check(
    "y las pasa a sendToAIWithoutStreaming",
    retry.includes("opciones,"),
  );

  const sinStream = extractFn("sendToAIWithoutStreaming");
  check(
    "sendToAIWithoutStreaming acepta las opciones",
    sinStream.includes("opciones = null"),
  );
  check(
    "y usa el conjunto recibido (no uno propio por participante)",
    sinStream.includes("opciones.adjuntosCompletos instanceof Set"),
  );
  check(
    "NO marca los adjuntos como leidos dentro (lo hace la sala)",
    !/attachmentMeta\.leido = true/.test(sinStream),
  );
  check(
    "y devuelve los adjuntos que mando",
    sinStream.includes("adjuntosEnviados:"),
  );
}

// ===================================================================
console.log("\n=== E37.6: la continuacion no recarga los adjuntos ===\n");
// ===================================================================
{
  const sendToAI = extractMethod("sendToAI");
  check(
    "el chat individual no recarga los adjuntos al continuar",
    /if \(!continuation && chat\.attachments/.test(sendToAI),
  );

  const sinStream = extractFn("sendToAIWithoutStreaming");
  check(
    "la sala tampoco",
    sinStream.includes("if (!continuation && chat.attachments"),
  );

  // El prompt de la continuacion se arma SIN documento: solo historial,
  // instruccion y prefill.
  check(
    "el prompt de la continuacion no incluye los adjuntos",
    sendToAI.includes("partes.documento") &&
      sendToAI.includes('documento: ""'),
  );
  check(
    "ni el contexto PDF",
    !/partes\.documento\s*=\s*attachmentsContext/.test(sendToAI),
  );
  check(
    "el historial se suelta por INTERVENCION, no por linea",
    sendToAI.includes("partes.historial.shift()"),
  );
  check(
    "y hay una garantia de que el prompt cabe",
    sendToAI.includes("presupuestoEntrada - 600"),
  );
  check(
    "el recorte final recorta el PREFILL (lo que hay que continuar)",
    sendToAI.includes("buildContinuationPrefill("),
  );
  check(
    "la garantia NUNCA agranda el prefill (solo lo reduce)",
    sendToAI.includes("Math.min(\n          partes.prefill.length,"),
    "si creciera, el prompt volveria a no caber y la garantia seria falsa",
  );
  check(
    "se avisa del tamano del prompt de la continuacion",
    sendToAI.includes("[Continuar] prompt:"),
  );
}

// ===================================================================
console.log("\n=== E37.7: la clave de traduccion en los 22 idiomas ===\n");
// ===================================================================
{
  const idiomas = [
    "ar", "ay", "bn", "de", "en", "es", "fr", "hi", "id", "ja", "ko",
    "mr", "pa", "pt", "qu", "ru", "ta", "te", "tr", "ur", "vi", "zh",
  ];
  const faltan = [];
  for (const idioma of idiomas) {
    const ruta = path.join(REPO, "lang", idioma + ".json");
    const datos = JSON.parse(fs.readFileSync(ruta, "utf8"));
    const valor = datos.chat && datos.chat.attachment_already_read;
    if (!valor || !String(valor).trim()) faltan.push(idioma);
  }
  check(
    "los 22 idiomas tienen la clave chat.attachment_already_read",
    faltan.length === 0,
    faltan.length ? `faltan: ${faltan.join(", ")}` : "22/22",
  );

  // Y el formato del archivo se conserva (2 espacios + salto final).
  const ruta = path.join(REPO, "lang", "es.json");
  const crudo = fs.readFileSync(ruta, "utf8");
  check(
    "los JSON de idioma siguen con formato estable",
    crudo.endsWith("}\n") && crudo.includes('\n  "chat": {'),
  );
}

// ===================================================================
console.log("\n=== E37.9: el contenido de los adjuntos tiene tope ===\n");
// ===================================================================
{
  const sendToAI = extractMethod("sendToAI");
  check(
    "el tope se calcula antes de mandar los adjuntos",
    sendToAI.indexOf("topeAdjuntosChars") <
      sendToAI.indexOf("if (!continuation && chat.attachments"),
    "el tope se define antes del bucle de adjuntos",
  );
  check(
    "el tope es una fraccion del presupuesto de entrada",
    sendToAI.includes("presupuestoEntrada * 0.6 * 3.4"),
  );
  check(
    "si el adjunto no cabe, se RECORTA (no se degrada a referencia)",
    sendToAI.includes("ajustarContenidoAlHueco("),
    "imprescindible en las salas locales (contexto por participante pequeno)",
  );
  check(
    "si no cabe ni recortado, se manda su referencia",
    sendToAI.includes("no cabe "),
  );
  check(
    "y se avisa por consola",
    sendToAI.includes("se ha "),
  );
  check(
    "los adjuntos nombrados por el usuario van primero",
    sendToAI.includes("ordenarAdjuntosParaEnvio("),
  );

  const sinStream = extractFn("sendToAIWithoutStreaming");
  check(
    "la sala tambien tiene tope",
    sinStream.includes("topeAdjuntosChars"),
  );
  check(
    "la sala tambien recorta en vez de degradar",
    sinStream.includes("ajustarContenidoAlHueco("),
  );
  check(
    "y avisa cuando un adjunto no cabe",
    sinStream.includes("no cabe ni recortado"),
  );
}

// ===================================================================
console.log("\n=== E37.10: la sintaxis sigue siendo valida ===\n");
// ===================================================================
{
  const { execFileSync } = require("child_process");
  let ok = true;
  try {
    execFileSync(process.execPath, ["--check", path.join(REPO, "msn-ai.js")]);
  } catch (e) {
    ok = false;
  }
  check("msn-ai.js no tiene errores de sintaxis", ok);
}

// ===================================================================
console.log(`\nRESULTADO: ${passed} correctas, ${failed} fallidas\n`);
process.exit(failed > 0 ? 1 : 0);

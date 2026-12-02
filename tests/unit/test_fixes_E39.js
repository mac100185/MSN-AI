/**
 * Pruebas de la ronda E39: el boton "Continuar" no funcionaba.
 *
 * E39 responde a lo que el usuario vio en las pruebas del 27/11/2026
 * (modelos en la nube y locales, chats individuales y salas de expertos),
 * revisando el HAR, la consola del navegador y los ficheros exportados:
 *
 *  1. En la SALA DE EXPERTOS, la continuacion no funcionaba NUNCA: el boton
 *     daba error ("HTTP 200: empty response") las cinco veces que se pulsó.
 *     El HAR lo explica: la peticion era
 *     `[system, assistant(gemma4), assistant(prefill)]` y el servidor
 *     contestaba HTTP 200 con `done_reason: "load"` y contenido VACIO en
 *     0,2 s. La conversacion tiene que terminar en UN turno `assistant`:
 *     dos `assistant` seguidos al final la hacen fallar. El turno del
 *     usuario se quedaba fuera (el historial lo deja "para el final", y en
 *     la continuacion ese final es el prefill).
 *  2. En el CHAT INDIVIDUAL, una continuacion que no traia texto (el modelo
 *     se gastaba todo el presupuesto razonando: 0 tokens de respuesta)
 *     dejaba el mensaje con `truncated: false` y el texto cortado: el
 *     usuario veia una respuesta incompleta SIN boton de Continuar, y la
 *     exportacion la presentaba como si estuviera completa.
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

function extractFnSource(name) {
  let i = src.indexOf(`MSNAI.prototype.${name} = function`);
  const idxAsync = src.indexOf(`MSNAI.prototype.${name} = async function`);
  if (i === -1) i = idxAsync;
  if (i === -1) throw new Error(`no existe la funcion ${name}`);
  const braceIdx = src.indexOf("{", i);
  return src.slice(i, matchBrace(braceIdx) + 1);
}

/**
 * Extrae el codigo de un METODO de la clase (no un prototype).
 *
 * `sendToAI` es un metodo de clase (`async sendToAI(...)`), asi que no se
 * encuentra con el patron `MSNAI.prototype.<nombre> = function`.
 */
function extractMethodSource(name) {
  for (const patron of [
    `MSNAI.prototype.${name} = function`,
    `MSNAI.prototype.${name} = async function`,
    `\n  async ${name}(`,
    `\n  ${name}(`,
  ]) {
    const i = src.indexOf(patron);
    if (i === -1) continue;
    // El cuerpo empieza en la llave que cierra la firma del metodo.
    const firma = src.indexOf(") {", i);
    if (firma === -1) continue;
    const braceIdx = src.indexOf("{", firma);
    return src.slice(i, matchBrace(braceIdx) + 1);
  }
  throw new Error(`no existe el metodo ${name}`);
}

function extractFn(name) {
  const s = extractFnSource(name);
  return new Function(
    s.replace(
      /^MSNAI\.prototype\.[A-Za-z0-9_]+ = (async )?function/,
      (_m, asy) => `return ${asy || ""}function`,
    ),
  )();
}

/** Devuelve la funcion con un `this` fijo. */
function boundFn(name, app) {
  const inner = extractFn(name);
  return (...args) => inner.apply(app, args);
}

function fakeApp(nombres) {
  const app = {};
  for (const nombre of nombres) {
    app[nombre] = boundFn(nombre, app);
  }
  return app;
}

(async () => {
  // ===================================================================
  console.log(
    "\n=== E39.1: el turno del usuario vuelve a la continuacion de la sala ===\n",
  );
  // ===================================================================
  {
    const app = fakeApp(["getLastUserMessageForContinuation"]);
    const chat = {
      messages: [
        { type: "user", content: "primera pregunta" },
        { type: "ai", model: "a", content: "respuesta" },
        { type: "user", content: "segunda pregunta" },
        { type: "ai", model: "b", content: "otra respuesta" },
      ],
    };
    check(
      "devuelve el ULTIMO mensaje del usuario",
      app.getLastUserMessageForContinuation(chat) === "segunda pregunta",
      JSON.stringify(app.getLastUserMessageForContinuation(chat)),
    );
    check(
      "ignora los mensajes de la IA",
      app.getLastUserMessageForContinuation({
        messages: [{ type: "ai", content: "x" }],
      }) === "",
    );
    check(
      "no rompe con un chat sin mensajes",
      app.getLastUserMessageForContinuation({}) === "" &&
        app.getLastUserMessageForContinuation(null) === "",
    );

    // La rama de continuacion de la sala tiene que meter el turno del usuario
    // ENTRE el historial y el prefill.
    const fuente = extractFnSource("sendToAIWithoutStreaming");
    const iUsuario = fuente.indexOf(
      "getLastUserMessageForContinuation(chat)",
    );
    const iPrefill = fuente.indexOf(
      'role: "assistant",\n      content: continuation.content',
    );
    check(
      "la continuacion de la sala busca el mensaje del usuario",
      iUsuario !== -1,
    );
    check(
      "el turno del usuario va ANTES del prefill",
      iUsuario !== -1 && iPrefill !== -1 && iUsuario < iPrefill,
      `usuario en ${iUsuario}, prefill en ${iPrefill}`,
    );
    check(
      "el turno del usuario se manda con rol 'user'",
      /role: "user",[\s\S]{0,300}?content:\s*\n?\s*ultimoUsuario/.test(
        fuente,
      ),
    );
  }

  // ===================================================================
  console.log(
    "\n=== E39.2: la continuacion sin texto deja el mensaje incompleto ===\n",
  );
  // ===================================================================
  {
    const fuente = extractMethodSource("sendToAI");
    check(
      "sendToAI detecta la continuacion sin texto nuevo",
      fuente.includes("continuationSinNadaNuevo"),
    );
    check(
      "y vuelve a marcar el mensaje como incompleto",
      /continuationSinNadaNuevo[\s\S]{0,900}destino\.truncated = true/.test(
        fuente,
      ),
    );
    check(
      "la respuesta vacia NO se lanza en una continuacion",
      /contentChars === 0 && !textoEnElTurno/.test(fuente),
    );
  }

  // ===================================================================
  console.log(
    "\n=== E39.3: la continuacion se reintenta sin razonamiento ===\n",
  );
  // ===================================================================
  {
    const app = fakeApp([
      "continuarEnChat",
      "stripMetrics",
      "stripThinkingBlock",
      "buildContinuationPrefill",
      "getContinuationTailChars",
      "textoDelModelo",
      "analizarVallas",
    ]);
    app.stripMetrics = (t) => String(t || "").replace(/\n📊.*$/s, "");
    app.stripThinkingBlock = (t) => String(t || "");
    // E53: el prefill usa el texto EXACTO del modelo (sin las estadisticas
    // ni el salto que la app anade con ellas).
    app.textoDelModelo = (t) =>
      String(t || "").replace(/\n*📊.*$/s, "").replace(/\n+$/, "");
    // E53: una respuesta con el bloque de codigo abierto NO esta completa.
    // E53: las vallas se normalizan igual que en el prefill.
    app.normalizarVallasCodigo = (t) => String(t || "");
    app.analizarVallas = (t) => {
      const total = (String(t || "").match(/^\s*`{3,}/gm) || []).length;
      return { total, abierta: total % 2 === 1, lenguaje: "", largo: 3 };
    };
    app.buildContinuationPrefill = (t) => ({
      content: String(t || ""),
      openFence: null,
    });
    app.getContinuationTailChars = () => 8000;

    const llamadas = [];
    app.sendToAI = async (
      instruccion,
      chatId,
      onToken,
      pdf,
      img,
      thinkOverride,
      turno,
      continuation,
    ) => {
      llamadas.push({
        thinkOverride:
          thinkOverride === undefined ? "__ausente__" : thinkOverride,
        prefill: continuation ? continuation.content : null,
      });
      // El primer intento NO trae texto (solo razonamiento).
      if (llamadas.length === 1) return "";
      onToken("PARTE NUEVA");
      return "";
    };
    app.cleanupStreamResources = () => {};
    app.accumulatedResponses = {};
    // E53 (Fase 3): el mensaje que se esta escribiendo. En una
    // continuacion NO es el ultimo del chat (hay mensajes despues), asi que
    // la app lo apunta para repintar en su sitio.
    app.mensajeEnEscritura = {};
    app.scheduleStreamUpdate = () => {};
    app.currentChatId = "c1";
    // E53 (Fase 3): al terminar, el mensaje se repinta (asi se quita el
    // boton de "Continuar" que se habia quedado obsoleto).
    app.actualizarMensajeEnDOM = () => {};
    app.actualizarAvisoIncompletas = () => {};

    const chat = { id: "c1", model: "m", messages: [] };
    const mensaje = { type: "ai", model: "m", content: "TEXTO ANTERIOR" };
    chat.messages.push(mensaje);

    await app.continuarEnChat(chat, mensaje, "m", "continua");

    check(
      "la continuacion se pide primero con el interruptor del chat",
      llamadas.length >= 2 && llamadas[0].thinkOverride === "__ausente__",
      `thinkOverride=${llamadas[0]?.thinkOverride}`,
    );
    check(
      "si no trae texto, se reintenta SIN razonamiento",
      llamadas.length >= 2 && llamadas[1].thinkOverride === false,
      `thinkOverride=${llamadas[1]?.thinkOverride}`,
    );
    check(
      "el reintento lleva el MISMO prefill",
      llamadas.length >= 2 && llamadas[1].prefill === llamadas[0].prefill,
    );
    check(
      "el texto se conserva y se le pega el nuevo",
      mensaje.content === "TEXTO ANTERIORPARTE NUEVA",
      JSON.stringify(mensaje.content),
    );

    // Si la primera llamada SI trae texto, no debe haber reintento.
    llamadas.length = 0;
    app.sendToAI = async (i, c, onToken) => {
      llamadas.push(1);
      onToken("CONTINUACION");
      return "";
    };
    const mensaje2 = { type: "ai", model: "m", content: "BASE" };
    chat.messages.push(mensaje2);
    await app.continuarEnChat(chat, mensaje2, "m", "continua");
    check(
      "si la primera vez trae texto, NO se reintenta",
      llamadas.length === 1,
      `llamadas=${llamadas.length}`,
    );
    check(
      "y el texto se pega al final",
      mensaje2.content === "BASECONTINUACION",
      JSON.stringify(mensaje2.content),
    );
  }

  // ===================================================================
  console.log(
    "\n=== E39.4: la forma de los mensajes es la que acepta el servidor ===\n",
  );
  // ===================================================================
  {
    // El servidor (y el proxy de la nube) devuelve `done_reason: "load"` y
    // contenido vacio cuando la conversacion termina en DOS turnos assistant.
    // Esta comprobacion es sobre la FORMA que construye la app.
    const fuente = extractFnSource("sendToAIWithoutStreaming");
    const iPrefill = fuente.lastIndexOf('role: "assistant"');
    const iUser = fuente.lastIndexOf('role: "user"', iPrefill);
    const entre = fuente.slice(iUser, iPrefill);
    check(
      "la rama de continuacion mete 'user' y luego 'assistant'",
      iUser !== -1 && iPrefill !== -1 && iUser < iPrefill,
      `user en ${iUser}, assistant en ${iPrefill}`,
    );
    check(
      "el prefill es el ULTIMO turno de la conversacion",
      !entre.includes('role: "assistant"'),
      "no hay ningun assistant entre el user y el prefill",
    );
    check(
      "no hay DOS turnos assistant al final (el servidor los rechaza)",
      (fuente.match(/role: "assistant"/g) || []).length >= 1 &&
        fuente.indexOf('role: "assistant"', iPrefill + 10) === -1,
    );
  }

  // ===================================================================
  console.log("\n=== E39.5: la pregunta del usuario no se pierde al continuar ===\n");
  // ===================================================================
  {
    // Mismo fallo que en la sala, pero en el prompt plano del chat
    // individual: el ultimo mensaje del usuario se sacaba del historial
    // ("se envia aparte, al final"), pero en una continuacion lo que va al
    // final es el PREFILL, no la pregunta.
    const fuente = extractMethodSource("sendToAI");
    check(
      // E49: entre la condicion y el pop() hay ahora la comprobacion del
      // mensaje de compactacion (que tambien es "user" pero no es una
      // pregunta), asi que el margen es mayor.
      "el mensaje del usuario NO se saca del historial al continuar",
      /!continuation &&[\s\S]{0,420}historyWindow\.pop\(\)/.test(fuente),
    );
    check(
      "el prompt de la continuacion conserva la pregunta en el historial",
      fuente.includes("Historial de conversación:"),
    );
  }

  // ===================================================================
  console.log("\n=== E39.6: un turno de usuario vacio tampoco lo procesa ===\n");
  // ===================================================================
  {
    const app = fakeApp(["getEmptyUserTurnPlaceholder"]);
    app.t = () => "TEXTO DE RESERVA";
    check(
      "hay un texto de reserva para el turno de usuario vacio",
      app.getEmptyUserTurnPlaceholder().length > 0,
      JSON.stringify(app.getEmptyUserTurnPlaceholder()),
    );

    const fuente = extractFnSource("sendToAIWithoutStreaming");
    check(
      "la continuacion NUNCA manda un turno de usuario vacio",
      /content:\s*\n?\s*ultimoUsuario \|\| this\.getEmptyUserTurnPlaceholder\(\)/.test(
        fuente,
      ),
    );
    check(
      "el turno normal NUNCA se manda vacio",
      /String\(finalMessage \|\| ""\)\.trim\(\) \|\|\s*\n\s*this\.getEmptyUserTurnPlaceholder\(\)/.test(
        fuente,
      ),
    );
  }

  // ===================================================================
  console.log("\n=== E39.7: el servidor puede responder 'load' (no procesa) ===\n");
  // ===================================================================
  {
    // Documentacion de Ollama: `done_reason: "load"` es la respuesta que
    // devuelve cuando no hay mensajes que procesar ("If the messages array
    // is empty, the model will be loaded into memory"). El proxy de la nube
    // lo devuelve tambien cuando la conversacion no tiene turno de usuario.
    const fuente = extractFnSource("sendToAIWithoutStreaming");
    check(
      "la sala detecta el done_reason 'load'",
      fuente.includes('data.done_reason === "load"'),
    );
    check(
      "y reintenta una vez si la peticion lleva turno de usuario",
      /done_reason === "load"[\s\S]{0,1200}intentoLoad/.test(fuente),
    );
    check(
      "el reintento solo ocurre una vez",
      fuente.includes("if (tieneUsuario && !intentoLoad)"),
    );
  }

  // ===================================================================
  console.log("\n=== E39.8: la sintaxis sigue siendo valida ===\n");
  // ===================================================================
  {
    check(
      "msn-ai.js sigue siendo JS valido",
      (() => {
        try {
          new Function(src);
          return true;
        } catch (e) {
          console.log("     " + e.message);
          return false;
        }
      })(),
    );
  }

  // ===================================================================
  console.log(`\nRESULTADO: ${passed} correctas, ${failed} fallidas\n`);
  // ===================================================================
  process.exit(failed === 0 ? 0 : 1);
})();

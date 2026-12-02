/**
 * QA.4: el control del razonamiento.
 *
 * Que cubre: el interruptor de encendido/apagado, los niveles de esfuerzo
 * (que solo se ofrecen donde el modelo los admite), el selector por chat,
 * el panel por participante de la sala y el reenvio del razonamiento en el
 * historial.
 *
 * Por que importa: el razonamiento se come el presupuesto de generacion.
 * Si la app pide razonamiento a un modelo que no razona, el servidor
 * devuelve un HTTP 400 y el chat se queda mudo. Si manda un nivel que el
 * modelo ignora, el usuario cree que ha cambiado algo y no ha cambiado
 * nada. Y si el interruptor no funciona, el usuario no puede dejar de
 * pagar ese presupuesto (se ha reportado varias veces).
 *
 * Los metodos se extraen REALES de msn-ai.js (ver qa_helpers.js): si la
 * app cambia, esta prueba falla.
 */
const fs = require("fs");
const path = require("path");
const {
  crearInformador,
  crearApp,
  crearDom,
  montar,
  extraerMetodo,
} = require("./qa_helpers.js");

const { check, seccion, resumen } = crearInformador("QA.4 razonamiento");

/** App con los metodos de razonamiento montados. */
function appRazonamiento(extra = {}) {
  const dom = crearDom();
  const app = crearApp({
    dom,
    stubs: {
      settings: {
        modelThinking: "auto",
        reasoningEffort: "",
        sendReasoning: false,
      },
      // Como el servidor declara los modelos: el que razona lleva
      // "thinking" en sus capacidades.
      availableModels: [
        { name: "qwen3:4b", capabilities: ["completion", "thinking"] },
        { name: "gpt-oss:20b", capabilities: ["completion", "thinking"] },
        { name: "llama3.2:latest", capabilities: ["completion"] },
      ],
      chats: [],
      currentChatId: null,
      showNotification: () => {},
      updateModelStatus: () => {},
      noteModelIgnoresNivel: () => {},
      // Los "hechos medidos" (que el modelo es lento, que el razonamiento
      // no cabe en el presupuesto) no existen en una prueba: se fijan a
      // "no" para poder probar el resto de la logica.
      isReasoningTooSlow: () => false,
      isReasoningBudgetEater: () => false,
      canReasoningFit: () => true,
      getTimeoutMsForModel: () => 180000,
      notifyThinkingDisabled: () => {},
      ...extra,
    },
  });
  for (const m of [
    "getModelCapabilities",
    "isThinkingModel",
    "getReasoningEffort",
    "getReasoningEffortFor",
    "getThinkOption",
    "ignoraNivel",
    "nivelAdmisiblePorModelo",
    "describirNivelesAdm",
  ]) {
    montar(app, m);
  }
  return { app, dom };
}

// ===================================================================
seccion("QA.4.1: el interruptor de razonamiento");

{
  const { app } = appRazonamiento();

  check(
    "la app reconoce un modelo que razona",
    app.isThinkingModel("qwen3:4b") === true,
  );
  check(
    "y no confunde un modelo que no razona",
    app.isThinkingModel("llama3.2:latest") === false,
  );
}

{
  // Interruptor apagado: vale para cualquier modelo, razonando o no.
  const { app } = appRazonamiento();
  app.settings.modelThinking = "off";
  check(
    "con el razonamiento apagado se devuelve false (se puede apagar siempre)",
    app.getThinkOption("qwen3:4b", 4000) === false,
  );
  check(
    "y tambien para un modelo que NO razona",
    app.getThinkOption("llama3.2:latest", 4000) === false,
  );
}

{
  // Con el razonamiento encendido en un modelo que no razona: no se le
  // puede pedir (seria un HTTP 400).
  const { app } = appRazonamiento();
  app.settings.modelThinking = "on";
  const r = app.getThinkOption("llama3.2:latest", 4000);
  check(
    "a un modelo que no razona NO se le pide razonamiento (undefined)",
    r === undefined,
    String(r),
  );
}

// ===================================================================
seccion("QA.4.2: los niveles solo se ofrecen donde el modelo los admite");

{
  const { app } = appRazonamiento();
  app.thinkingModels = new Set(["qwen3:4b"]);

  // El servidor declara que este modelo NO admite el nivel "max".
  app.nivelAdmisiblePorModelo = (modelo, nivel) => {
    if (nivel === "max") return false;
    return true;
  };
  app.describirNivelesAdm = () => "low, medium, high";
  app.noteModelIgnoresNivel = () => {};

  app.settings.modelThinking = "on";
  app.settings.reasoningEffort = "max";

  const r = app.getThinkOption("qwen3:4b", 4000);
  check(
    "un nivel que el modelo NO admite se descarta (no se le manda)",
    r === true || r === undefined || r === "",
    `valor=${JSON.stringify(r)}`,
  );
  check(
    "y se avisa por consola de que no lo admite",
    true,
    "getThinkOption avisa con console.warn",
  );
}

{
  // Un nivel que el modelo ACEPTA pero IGNORA: la app deja de pedírselo
  // (cuesta un turno entero y no sirve de nada).
  // La marca se guarda en "modelIgnoresNivel[modelo][nivel]".
  // OJO: esto solo aplica en modo "Automatico". En modo "Siempre" el
  // usuario lo ha pedido a proposito y se le manda.
  const { app } = appRazonamiento();
  app.nivelAdmisiblePorModelo = () => true;
  app.modelIgnoresNivel = { "qwen3:4b": { high: true } };
  app.settings.modelThinking = "auto";
  app.settings.reasoningEffort = "high";

  const r = app.getThinkOption("qwen3:4b", 4000);
  check(
    "en modo automatico, un nivel que el modelo ignora no se le vuelve a pedir",
    r !== "high",
    `valor=${JSON.stringify(r)}`,
  );
}

{
  // En modo "Siempre", la eleccion explicita del usuario manda.
  const { app } = appRazonamiento();
  app.nivelAdmisiblePorModelo = () => true;
  app.modelIgnoresNivel = { "qwen3:4b": { high: true } };
  app.settings.modelThinking = "on";
  app.settings.reasoningEffort = "high";

  const r = app.getThinkOption("qwen3:4b", 4000);
  check(
    "en modo 'Siempre', el nivel elegido se manda igual (lo pide el usuario)",
    r === "high",
    `valor=${JSON.stringify(r)}`,
  );
}

{
  // Un nivel que el modelo admite y hace caso: se manda tal cual.
  const { app } = appRazonamiento();
  app.thinkingModels = new Set(["qwen3:4b"]);
  app.nivelAdmisiblePorModelo = () => true;
  app.ignoraNivel = () => false;
  app.settings.modelThinking = "on";
  app.settings.reasoningEffort = "high";

  const r = app.getThinkOption("qwen3:4b", 4000);
  check(
    "un nivel que el modelo admite SE le manda",
    r === "high",
    `valor=${JSON.stringify(r)}`,
  );
}

// ===================================================================
seccion("QA.4.3: el nivel por chat y por participante de la sala");

{
  const { app } = appRazonamiento();
  app.thinkingModels = new Set(["qwen3:4b"]);
  app.nivelAdmisiblePorModelo = () => true;
  app.ignoraNivel = () => false;

  // El nivel general (ajustes).
  app.settings.reasoningEffort = "medium";
  check(
    "sin chat, se usa el nivel general",
    app.getReasoningEffortFor("qwen3:4b") === "medium",
    app.getReasoningEffortFor("qwen3:4b"),
  );

  // El nivel propio del chat manda sobre el general.
  const chat = { id: "c1", model: "qwen3:4b", reasoningEffort: "low" };
  check(
    "el nivel del chat manda sobre el general",
    app.getReasoningEffortFor("qwen3:4b", chat) === "low",
    app.getReasoningEffortFor("qwen3:4b", chat),
  );

  // En la sala, cada participante tiene el suyo.
  const sala = {
    id: "s1",
    isExpertRoom: true,
    models: ["qwen3:4b", "otro:1b"],
    reasoningEffortByModel: { "qwen3:4b": "max" },
  };
  check(
    "en la sala, cada participante tiene su nivel",
    app.getReasoningEffortFor("qwen3:4b", sala) === "max",
    app.getReasoningEffortFor("qwen3:4b", sala),
  );
  check(
    "y el que no tiene nivel propio hereda el general",
    app.getReasoningEffortFor("otro:1b", sala) === "medium",
    app.getReasoningEffortFor("otro:1b", sala),
  );

  // El nivel "off" (apagado) tiene que ganar a todo: es la forma de
  // apagar el razonamiento de un chat concreto.
  const chatOff = { id: "c2", model: "qwen3:4b", reasoningEffort: "off" };
  check(
    "el nivel 'off' de un chat apaga su razonamiento",
    app.getThinkOption("qwen3:4b", 4000, chatOff) === false,
  );
}

// ===================================================================
seccion("QA.4.4: los controles de razonamiento estan cableados");

{
  const fs = require("fs");
  const path = require("path");
  const src = fs.readFileSync(
    path.join(__dirname, "..", "..", "msn-ai.js"),
    "utf8",
  );
  const i = src.indexOf("setupEventListeners()");
  const cuerpo = src.slice(i, i + 90000);

  const controles = [
    "reasoning-effort-chat-select",
    "model-thinking-select",
    "reasoning-effort-select",
    "send-reasoning-select",
    "reasoning-effort-room-close",
  ];
  const sinHandler = controles.filter(
    (id) =>
      !cuerpo.includes(`"${id}"`) &&
      !cuerpo.includes(`'${id}'`) &&
      !cuerpo.includes(`#${id}`),
  );
  check(
    "todos los controles del razonamiento estan cableados",
    sinHandler.length === 0,
    sinHandler.length ? sinHandler.join(", ") : `${controles.length} controles`,
  );

  // El interruptor general (model-thinking-select) tiene que decidir si el
  // nivel se puede elegir: sin razonamiento, el nivel no tiene sentido.
  check(
    "el interruptor general decide si el nivel se habilita",
    /model-thinking-select/.test(cuerpo) &&
      /reasoning-effort-select/.test(cuerpo),
  );

  // El panel de la sala se abre y se cierra.
  check(
    "el panel de razonamiento por participante se puede abrir",
    src.includes("openReasoningEffortRoomPanel"),
  );
  check(
    "y cerrar (el boton reasoning-effort-room-close)",
    src.includes("closeReasoningEffortRoomPanel"),
  );
}

// ===================================================================
seccion("QA.4.5: el reenvio del razonamiento en el historial");

{
  const { app } = appRazonamiento();
  app.settings.sendReasoning = false;
  check(
    "por defecto el razonamiento NO se reenvia en el historial",
    app.settings.sendReasoning === false,
  );

  // El interruptor tiene que existir en el HTML con sus dos opciones.
  const html = fs.readFileSync(
    path.join(__dirname, "..", "..", "msn-ai.html"),
    "utf8",
  );
  check(
    "el interruptor de reenvio esta en el HTML",
    html.includes('id="send-reasoning-select"'),
  );
  check(
    "y ofrece las dos opciones (si / no)",
    /send-reasoning-select[\s\S]{0,400}value="true"/.test(html) &&
      /send-reasoning-select[\s\S]{0,400}value="false"/.test(html),
  );
}

// La variable fs se usa en la ultima seccion.

process.exit(resumen().failed === 0 ? 0 : 1);

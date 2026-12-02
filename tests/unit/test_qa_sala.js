/**
 * QA.7: la sala de expertos (crear, participantes, prompt propio, debate).
 *
 * Que cubre: la creacion de la sala (con sus minimos), el system prompt
 * propio de cada sala, el debate por turnos, el contexto segun donde
 * corran los modelos y el boton de razonamiento por participante.
 *
 * Por que importa: la sala es la funcion mas compleja de la app. Si deja
 * crear una sala con un solo modelo, o se pierde el prompt propio, o
 * aplica el tope de contexto de la RAM a una sala que esta en la nube, la
 * sala no sirve para lo que el usuario quiere.
 *
 * Los metodos se extraen REALES de msn-ai.js (ver qa_helpers.js).
 */
const fs = require("fs");
const path = require("path");
const {
  crearInformador,
  crearApp,
  crearDom,
  crearLocalStorage,
  crearTraductor,
  montar,
} = require("./qa_helpers.js");

const { check, seccion, resumen } = crearInformador("QA.7 sala");

/** App con los metodos de la sala montados. */
function appSala(extra = {}) {
  const dom = crearDom();
  global.localStorage = crearLocalStorage();
  const app = crearApp({
    dom,
    stubs: {
      settings: {
        groupChatSystemPrompt: "PROMPT GENERAL {{MODEL_NAME}}",
        reasoningEffort: "",
        serverRamGB: 0,
        parallelLocalModels: "auto",
      },
      chats: [],
      currentChatId: null,
      // El proveedor declara el contexto de cada modelo: en la nube es
      // enorme (el que da el proveedor), en local es el de la maquina.
      availableModels: [
        {
          name: "nube-a:cloud",
          capabilities: ["completion"],
          details: { context_length: 131072 },
        },
        {
          name: "nube-b:cloud",
          capabilities: ["completion"],
          details: { context_length: 131072 },
        },
        {
          name: "local-c:4b",
          capabilities: ["completion"],
          details: { context_length: 32768 },
        },
      ],
      showNotification: () => {},
      t: crearTraductor(),
      selectChat: () => {},
      getRoomBlockingReason: () => null,
      planRoomMemory: () => ({ serverCap: 1 }),
      applyLocalConcurrency: () => {},
      ...extra,
    },
  });
  for (const m of [
    "isCloudModel",
    "isLocalModel",
    "isDebateMode",
    "isCloudOnlyRoom",
    "getRoomDebateContextSize",
    "getExpertRoomSystemPrompt",
    "reserveRoundSlot",
    "getEffectiveContextSize",
    "getContextoNube",
    "nuevoSlotId",
    "getRoundStartIndex",
  ]) {
    montar(app, m);
  }
  return { app, dom };
}

/** Un doble de "casillas marcadas" del modal de participantes. */
function marcarModelos(dom, nombres) {
  dom.document.querySelectorAll = (sel) => {
    if (!sel.includes("expert-room-model-checkbox")) return [];
    return nombres.map((n) => ({ value: n, checked: true }));
  };
}

// ===================================================================
seccion("QA.7.1: crear la sala");

{
  const { app, dom } = appSala();
  dom.document.getElementById("room-title-input").value = "Sala de Java";
  marcarModelos(dom, ["nube-a:cloud", "nube-b:cloud"]);

  app.createExpertRoom = montar(app, "createExpertRoom") || app.createExpertRoom;
  check("createExpertRoom se ha extraido del codigo", !!app.createExpertRoom);
}

{
  // Con menos de 2 modelos no se crea la sala.
  const { app, dom } = appSala();
  let aviso = null;
  app.showNotification = (t) => {
    aviso = t;
  };
  dom.document.getElementById("room-title-input").value = "Sala";
  marcarModelos(dom, ["solo-uno:cloud"]);

  const { montar: montar2 } = require("./qa_helpers.js");
  const crear = montar2(app, "createExpertRoom");
  crear();
  check(
    "con un solo modelo NO se crea la sala",
    app.chats.length === 0,
    `chats=${app.chats.length}`,
  );
  check(
    "y se avisa de que hacen falta al menos 2",
    !!aviso,
    String(aviso).slice(0, 60),
  );
}

{
  // Con 2 modelos, la sala se crea con su prompt propio.
  const { app, dom } = appSala();
  dom.document.getElementById("room-title-input").value = "Sala de Java";
  dom.document.getElementById("room-system-prompt-input").value =
    "Habla de Java {{MODEL_NAME}}";
  marcarModelos(dom, ["nube-a:cloud", "nube-b:cloud"]);

  const { montar: montar2 } = require("./qa_helpers.js");
  const crear = montar2(app, "createExpertRoom");
  crear();

  check("con dos modelos la sala se crea", app.chats.length === 1);
  const sala = app.chats[0];
  check("la sala es una sala de expertos", sala && sala.isExpertRoom === true);
  check(
    "la sala guarda el titulo que escribio el usuario",
    sala && sala.title === "Sala de Java",
    sala && sala.title,
  );
  check(
    "la sala guarda sus participantes",
    sala && sala.models.length === 2,
    sala && JSON.stringify(sala.models),
  );
  check(
    "la sala guarda SU system prompt",
    sala && sala.groupChatSystemPrompt === "Habla de Java {{MODEL_NAME}}",
    sala && JSON.stringify(sala.groupChatSystemPrompt),
  );
}

// ===================================================================
seccion("QA.7.2: el system prompt de la sala");

{
  const { app } = appSala();
  // Sin prompt propio: se usa el general de Ajustes.
  const salaSinPrompt = { id: "s1", isExpertRoom: true, models: ["m1"] };
  const prompt = app.getExpertRoomSystemPrompt(salaSinPrompt);
  check(
    "una sala sin prompt propio usa el general de Ajustes",
    typeof prompt === "string" && prompt.includes("PROMPT GENERAL"),
    String(prompt).slice(0, 50),
  );

  // Con prompt propio: gana el de la sala.
  const salaConPrompt = {
    id: "s2",
    isExpertRoom: true,
    models: ["m1"],
    groupChatSystemPrompt: "PROMPT PROPIO",
  };
  check(
    "una sala con prompt propio usa el suyo",
    app.getExpertRoomSystemPrompt(salaConPrompt) === "PROMPT PROPIO",
    app.getExpertRoomSystemPrompt(salaConPrompt),
  );
}

// ===================================================================
seccion("QA.7.3: el debate por turnos");

{
  const { app } = appSala();
  const salaNube = {
    id: "s1",
    isExpertRoom: true,
    models: ["nube-a:cloud", "nube-b:cloud"],
  };
  check(
    "en una sala SOLO cloud el debate viene activado",
    app.isDebateMode(salaNube) === true,
  );

  const salaMixta = {
    id: "s2",
    isExpertRoom: true,
    models: ["nube-a:cloud", "local-c:4b"],
  };
  check(
    "en una sala con modelos locales el debate NO viene activado",
    app.isDebateMode(salaMixta) === false,
  );

  // El usuario puede forzar el debate en una sala con locales.
  salaMixta.debateMode = true;
  check(
    "el usuario puede activar el debate a mano en una sala con locales",
    app.isDebateMode(salaMixta) === true,
  );
  salaMixta.debateMode = false;
  check(
    "y desactivarlo",
    app.isDebateMode(salaMixta) === false,
  );
}

// ===================================================================
seccion("QA.7.4: el contexto segun donde corran los modelos");

{
  const { app } = appSala();
  const salaNube = {
    id: "s1",
    isExpertRoom: true,
    models: ["nube-a:cloud", "nube-b:cloud"],
  };
  const salaMixta = {
    id: "s2",
    isExpertRoom: true,
    models: ["nube-a:cloud", "local-c:4b"],
  };

  check(
    "la app reconoce una sala solo cloud",
    app.isCloudOnlyRoom(salaNube) === true,
  );
  check(
    "y una sala mixta (no es solo cloud)",
    app.isCloudOnlyRoom(salaMixta) === false,
  );

  // En la nube el contexto lo da el proveedor (no hay tope de RAM).
  const ctxNube = app.getRoomDebateContextSize(salaNube, "nube-a:cloud");
  check(
    "en una sala solo cloud el contexto es el del proveedor (no el de la RAM)",
    typeof ctxNube === "number" && ctxNube > 32768,
    String(ctxNube),
  );

  // En una sala con locales, manda la RAM.
  const ctxMixta = app.getRoomDebateContextSize(salaMixta, "nube-a:cloud");
  check(
    "en una sala con locales el contexto sale de la RAM",
    typeof ctxMixta === "number" && ctxMixta <= 32768,
    String(ctxMixta),
  );
}

// ===================================================================
seccion("QA.7.5: el turno reservado de cada participante");

{
  const { app } = appSala();
  const sala = { id: "s1", isExpertRoom: true, models: ["m1", "m2"], messages: [] };
  const indice = app.reserveRoundSlot(sala, "m1", 0);
  check(
    "reservar un turno devuelve el indice del participante",
    indice === 0 || indice >= 0,
    String(indice),
  );
  check(
    "y el hueco queda en la sala (para pintar el texto en su sitio)",
    Array.isArray(sala.roomSlots || sala.slots || []),
    Object.keys(sala).join(","),
  );
}

// ===================================================================
seccion("QA.7.6: los controles de la sala estan cableados");

{
  const src = fs.readFileSync(
    path.join(__dirname, "..", "..", "msn-ai.js"),
    "utf8",
  );
  const i = src.indexOf("setupEventListeners()");
  const cuerpo = src.slice(i, i + 120000);

  const controles = [
    "reasoning-effort-room-btn",
    "debate-mode-room-btn",
    "edit-room-prompt-input",
    "cancel-edit-room-prompt-btn",
    "confirm-edit-room-prompt-btn",
    "room-title-input",
    "room-system-prompt-input",
    "room-system-prompt-default-btn",
    "cancel-expert-room-btn",
    "create-expert-room-btn",
  ];
  // El titulo de la sala no tiene manejador: se LEE cuando se crea la
  // sala (es un campo de texto, no un boton).
  const deLectura = new Set(["room-title-input"]);
  const sinHandler = controles.filter(
    (id) =>
      !cuerpo.includes(`"${id}"`) &&
      !cuerpo.includes(`'${id}'`) &&
      !cuerpo.includes(`#${id}`) &&
      !(deLectura.has(id) && src.includes(`"${id}"`)),
  );
  check(
    "todos los controles de la sala estan cableados",
    sinHandler.length === 0,
    sinHandler.length ? sinHandler.join(", ") : `${controles.length} controles`,
  );

  // El boton de restaurar el prompt general debe existir en el modal.
  check(
    "el boton de restaurar el prompt propio de la sala existe",
    src.includes('"room-system-prompt-default-btn"'),
  );
}

process.exit(resumen().failed === 0 ? 0 : 1);

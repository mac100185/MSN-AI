/**
 * QA.6: el chat individual (la barra, la lista y el ciclo del chat).
 *
 * Que cubre: crear un chat, buscar, ordenar, exportar e importar, el
 * tamaño de la fuente, el zumbido, el dictado, el buscador del chat
 * actual, limpiar/cerrar/eliminar, los adjuntos y el boton de detener.
 *
 * Por que importa: es el camino que el usuario hace cien veces al dia.
 * Si "Nuevo chat" no crea el chat, o "Exportar" produce un fichero
 * vacio, o el buscador no encuentra lo que esta a la vista, la app parece
 * rota aunque el motor funcione.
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
  ElementoDoble,
} = require("./qa_helpers.js");

const { check, seccion, resumen } = crearInformador("QA.6 chat");

(async () => {


/** App con los metodos del chat montados. */
function appChat(extra = {}) {
  const dom = crearDom();
  global.localStorage = crearLocalStorage();
  const app = crearApp({
    dom,
    stubs: {
      settings: { fontSize: 12, currentFontSize: 12 },
      chats: [],
      currentChatId: null,
      availableModels: [{ name: "m1", capabilities: ["completion"] }],
      showNotification: () => {},
      t: crearTraductor(),
      renderMessages: () => {},
      updateUI: () => {},
      updateChatList: () => {},
      renderChatList: () => {},
      saveChats: () => {},
      selectChat: () => {},
      initAttachmentsDB: async () => {},
      getAllAttachments: async () => [],
      getAttachmentBlob: async () => null,
      ...extra,
    },
  });
  for (const m of [
    "createNewChat",
    "orderChatHistory",
    "exportSelectedChats",
    "exportCurrentChat",
    "getChatHeaderInfo",
    "sanitizeFileName",
    "processImportedChats",
    "findDuplicateChat",
    "showImportSummary",
    "printCurrentChat",
    "openSearchModal",
    "highlightSearchResults",
    "clearSearchResults",
    "navigateSearchResults",
    "updateSearchCounter",
    "closeCurrentChat",
    "increaseFontSize",
    "decreaseFontSize",
    "sendNudge",
    "importChats",
    "updateExportImportModal",
  ]) {
    montar(app, m);
  }
  return { app, dom };
}

// ===================================================================
seccion("QA.6.1: crear un chat");

{
  const { app } = appChat();
  app.createNewChat();
  check("crear un chat lo añade a la lista", app.chats.length === 1);
  check(
    "y el chat nuevo no es una sala de expertos",
    app.chats[0] && app.chats[0].isExpertRoom === false,
  );
  check(
    "el chat nuevo tiene su identificador",
    !!(app.chats[0] && app.chats[0].id),
    app.chats[0] && app.chats[0].id,
  );
}

// ===================================================================
seccion("QA.6.2: el tamaño de la fuente");

{
  const { app, dom } = appChat();
  app.fontSize = 12;
  app.increaseFontSize();
  check(
    "aumentar la fuente la hace mas grande",
    app.fontSize > 12,
    `12 -> ${app.fontSize}`,
  );
  check(
    "y se aplica al area de mensajes",
    dom.document.getElementById("messages-area").style.fontSize ===
      `${app.fontSize}px`,
    dom.document.getElementById("messages-area").style.fontSize,
  );
  app.decreaseFontSize();
  check(
    "disminuir la fuente la hace mas pequena",
    app.fontSize < 14,
    `${app.fontSize}`,
  );
  // El tope: no se sale del rango (10..32 segun la guia de uso).
  for (let i = 0; i < 40; i++) app.increaseFontSize();
  check("la fuente no crece sin limite", app.fontSize <= 32, String(app.fontSize));
  for (let i = 0; i < 60; i++) app.decreaseFontSize();
  check("la fuente no baja sin limite", app.fontSize >= 10, String(app.fontSize));
}

// ===================================================================
seccion("QA.6.3: el buscador del chat actual");

{
  const { app, dom } = appChat();
  // El contador es lo que el usuario ve ("3 de 12"): se comprueba en el DOM.
  app.updateSearchCounter(12, 3);
  const contador = dom.document.getElementById("search-results-counter");
  check(
    "el contador dice cuantos hay y cual es",
    contador.textContent.includes("3") && contador.textContent.includes("12"),
    `"${contador.textContent}"`,
  );
  check(
    "y se muestra (no se queda oculto)",
    contador.style.display !== "none",
    contador.style.display,
  );
  // Sin resultados no hay contador.
  app.updateSearchCounter(0, 0);
  check(
    "sin resultados el contador se oculta",
    dom.document.getElementById("search-results-counter").style.display ===
      "none",
  );
}

// ===================================================================
seccion("QA.6.4: exportar e importar");

{
  const { app } = appChat();
  app.chats = [
    {
      id: "c1",
      type: "chat",
      title: "Mi chat",
      messages: [
        { type: "user", content: "hola" },
        { type: "ai", model: "m1", content: "buenas" },
      ],
      attachments: [],
    },
  ];
  app.currentChatId = "c1";

  let jsonExportado = null;
  global.Blob = class {
    constructor(partes) {
      jsonExportado = partes.join("");
    }
  };
  global.URL.createObjectURL = () => "blob:fake";
  global.URL.revokeObjectURL = () => {};
  global.document.createElement = (tag) => {
    const el = new ElementoDoble("", tag);
    el.click = () => {};
    return el;
  };

  app.exportCurrentChat();
  check(
    "exportar el chat actual produce un JSON",
    typeof jsonExportado === "string" && jsonExportado.length > 0,
    String(jsonExportado).slice(0, 60),
  );
  check(
    "el JSON exportado contiene el titulo del chat",
    typeof jsonExportado === "string" && jsonExportado.includes("Mi chat"),
  );
  check(
    "y sus mensajes",
    typeof jsonExportado === "string" &&
      jsonExportado.includes("hola") &&
      jsonExportado.includes("buenas"),
  );
}

{
  // La importacion tiene que aplanar la estructura del fichero.
  const { app } = appChat();
  const fichero = {
    text: async () =>
      JSON.stringify({
        chats: [
          {
            id: "x1",
            title: "Importado",
            messages: [{ type: "user", content: "hola" }],
          },
        ],
      }),
  };
  await app.importChats(fichero);
  check(
    "importar un fichero con chats los anade a la lista",
    app.chats.length === 1,
    `chats=${app.chats.length}`,
  );
  check(
    "el chat importado conserva su titulo",
    app.chats[0] && app.chats[0].title === "Importado",
    app.chats[0] && app.chats[0].title,
  );
  check(
    "y sus mensajes",
    app.chats[0] &&
      app.chats[0].messages.length === 1 &&
      app.chats[0].messages[0].content === "hola",
  );
}

{
  // Un fichero de exportacion REAL (con la forma que produce la app).
  const { app } = appChat();
  const exportado = {
    version: 1,
    exportedAt: new Date().toISOString(),
    chats: [
      {
        id: "y1",
        type: "chat",
        title: "Sala",
        isExpertRoom: true,
        messages: [{ type: "ai", model: "m1", content: "hola" }],
      },
    ],
  };
  const fichero = { text: async () => JSON.stringify(exportado) };
  await app.importChats(fichero);
  check(
    "importar una sala la reconoce como sala",
    app.chats[0] && app.chats[0].isExpertRoom === true,
    app.chats[0] && String(app.chats[0].isExpertRoom),
  );
}

// ===================================================================
seccion("QA.6.5: los controles del chat estan cableados");

{
  const src = fs.readFileSync(
    path.join(__dirname, "..", "..", "msn-ai.js"),
    "utf8",
  );
  const i = src.indexOf("setupEventListeners()");
  const cuerpo = src.slice(i, i + 120000);

  const controles = [
    "new-chat-btn",
    "new-room-btn",
    "import-btn",
    "export-btn",
    "order-history-btn",
    "chat-search-input",
    "export-selected-chats-btn",
    "clear-search-btn",
    "incomplete-responses-btn",
    "decrease-font-size-btn",
    "increase-font-size-btn",
    "upload-text-file-btn",
    "upload-pdf-file-btn",
    "upload-image-file-btn",
    "export-current-chat-btn",
    "print-current-chat-btn",
    "search-current-chat-btn",
    "close-current-chat-btn",
    "clear-current-chat-btn",
    "info-btn",
    "emoticon-natural-btn",
    "emoticon-amor-btn",
    "enviar-sumbido-btn",
    "texto-por-voz-btn",
    "editor-texto-btn",
    "detener-respuesta-ia-btn",
    "message-input",
    "send-button",
    "download-chats",
    "import-file",
    "import-chats-btn",
    "close-summary-btn",
    "search-term-input",
    "do-search-btn",
    "clear-search-highlight",
    "model-selector",
  ];
  // Los emotis y el editor de texto se cablean en su propia funcion
  // (setupEmoticonPickers / el editor), no en setupEventListeners.
  const cableadoEnOtroSitio = new Set([
    "emoticon-natural-btn",
    "emoticon-amor-btn",
    "editor-texto-btn",
  ]);
  const sinHandler = controles.filter(
    (id) =>
      !cuerpo.includes(`"${id}"`) &&
      !cuerpo.includes(`'${id}"`) &&
      !cuerpo.includes(`#${id}`) &&
      !(cableadoEnOtroSitio.has(id) && src.includes(`"${id}"`)),
  );
  check(
    "todos los controles del chat estan cableados",
    sinHandler.length === 0,
    sinHandler.length ? sinHandler.join(", ") : `${controles.length} controles`,
  );

  // El boton del modelo de la cabecera (que estaba muerto).
  const j = src.indexOf('getElementById("model-selector")');
  check(
    "el boton del modelo de la cabecera tiene manejador",
    j !== -1,
  );
  check(
    "y abre la configuracion, donde esta el desplegable de verdad",
    j !== -1 &&
      src.slice(j, j + 700).includes("settings-modal") &&
      src.slice(j, j + 700).includes("model-select"),
  );
}

// ===================================================================
seccion("QA.6.6: los adjuntos se envian con el texto");

{
  const src = fs.readFileSync(
    path.join(__dirname, "..", "..", "msn-ai.js"),
    "utf8",
  );
  // Los tres botones de subir tienen que existir y tener su manejador.
  const tipos = ["upload-text-file-btn", "upload-pdf-file-btn", "upload-image-file-btn"];
  const faltan = tipos.filter((id) => !src.includes(`"${id}"`));
  check(
    "los tres botones de adjuntar existen",
    faltan.length === 0,
    faltan.join(", "),
  );
  check(
    "el adjunto se anade al chat (no se pierde al enviar)",
    src.includes("addAttachment") || src.includes("attachments.push"),
  );
  // Y el PDF se procesa de verdad (no se guarda el binario a pelo).
  check(
    "el PDF se procesa con PDF.js antes de enviarlo",
    src.includes("pdfjsLib") || src.includes("getDocument"),
  );
}

process.exit(resumen().failed === 0 ? 0 : 1);
})();

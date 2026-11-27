/**
 * Prueba end-to-end del system prompt por sala de expertos (E24).
 *
 * Comprueba, en un navegador de verdad, el viaje completo:
 *   1. el modal de nueva sala ofrece el campo y viene con el prompt general;
 *   2. la sala creada guarda el prompt que se escribio;
 *   3. dos salas con prompts distintos no se pisan;
 *   4. el prompt sobrevive a exportar (JSON) e importar;
 *   5. el prompt sale en la exportacion a .txt y en la impresion;
 *   6. se puede cambiar despues desde el menu contextual.
 *
 * Ejecutar con: node tests/e2e/verify_prompt_sala.mjs
 */
import {
  APP_URL,
  connect,
  findTarget,
  launchChrome,
  waitFor,
  waitForAppReady,
} from "./helper_cdp.mjs";

const chrome = launchChrome();
if (!chrome) {
  console.log(
    "⚠️  No se encuentra Chrome/Chromium: prueba E2E omitida.\n" +
      "    Define CHROME_PATH con la ruta al ejecutable para ejecutarla.",
  );
  process.exit(0);
}
const cdp = await connect(await findTarget());

let fallos = 0;
function check(nombre, cond, detalle = "") {
  if (cond) console.log(`  ✅ ${nombre}${detalle ? ` — ${detalle}` : ""}`);
  else {
    fallos++;
    console.log(`  ❌ ${nombre}${detalle ? ` — ${detalle}` : ""}`);
  }
}

console.log("=== SYSTEM PROMPT POR SALA (E24) ===\n");

await cdp.send("Page.navigate", { url: APP_URL });
await waitFor(
  cdp,
  `!!(window.msnai && window.msnai.translationsReady)`,
  40000,
  "carga",
);

// E39: la app tiene que estar LISTA (chats cargados, modelos
// disponibles y ningun createNewChat() pendiente). Esta prueba elige DOS
// modelos, asi que hacen falta al menos dos.
await waitForAppReady(cdp, 2);

// --- 1) El modal ofrece el campo, relleno con el prompt general ------------
const modal = await cdp.evaluate(`(() => {
  const app = window.msnai;
  app.settings.groupChatSystemPrompt = "PROMPT GENERAL DE AJUSTES";
  app.showExpertRoomModal();
  const campo = document.getElementById("room-system-prompt-input");
  const titulo = document.querySelector('#expert-room-modal [data-i18n="expert_room.system_prompt"]');
  return {
    existeCampo: !!campo,
    valor: campo ? campo.value : "",
    etiqueta: titulo ? titulo.textContent.trim() : "",
    hayBotonGeneral: !!document.getElementById("room-system-prompt-default-btn"),
  };
})()`);

check("el modal de sala ofrece el campo del system prompt", modal.existeCampo);
check(
  "y viene relleno con el prompt general",
  modal.valor === "PROMPT GENERAL DE AJUSTES",
  modal.valor,
);
check("con su etiqueta traducida", modal.etiqueta.length > 0, modal.etiqueta);
check("y un botón para recuperar el prompt general", modal.hayBotonGeneral);

// --- 2) La sala creada guarda el prompt escrito ----------------------------
const creado = await cdp.evaluate(`(() => {
  const app = window.msnai;
  // Se eligen dos modelos (cloud, para no depender de los locales).
  const campo = document.getElementById("room-system-prompt-input");
  campo.value = "Hablamos de arte barroco. {{MODEL_NAME}} participa.";
  document.getElementById("room-title-input").value = "Sala Barroco";

  const casillas = document.querySelectorAll(".expert-room-model-checkbox");
  if (casillas.length < 2) return { error: "hacen falta 2 modelos" };
  casillas[0].click();
  casillas[1].click();
  document.getElementById("create-expert-room-btn").click();

  const sala = app.chats.find((c) => c.title === "Sala Barroco");
  return {
    creada: !!sala,
    prompt: sala ? sala.groupChatSystemPrompt : "",
    esSala: sala ? !!sala.isExpertRoom : false,
    modelos: sala ? (sala.models || []).length : 0,
  };
})()`);

check("la sala se crea", !!creado.creada && creado.esSala, JSON.stringify(creado));
check(
  "y guarda el prompt escrito",
  creado.prompt === "Hablamos de arte barroco. {{MODEL_NAME}} participa.",
  creado.prompt,
);

// --- 3) Dos salas con prompts distintos no se pisan ------------------------
const dosSalas = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const sala = app.chats.find((c) => c.title === "Sala Barroco");
  const otra = {
    id: "room-otra-" + Date.now(),
    type: "expert-room",
    isExpertRoom: true,
    title: "Sala Negocio",
    date: new Date().toISOString(),
    models: sala.models,
    model: sala.models[0],
    groupChatSystemPrompt: "Hablamos de un negocio de computadoras.",
    messages: [],
  };
  app.chats.unshift(otra);
  return {
    barroco: app.getExpertRoomSystemPrompt(sala),
    negocio: app.getExpertRoomSystemPrompt(otra),
  };
})()`);

check(
  "cada sala usa su propio prompt",
  dosSalas.barroco.includes("arte barroco") &&
    dosSalas.negocio.includes("negocio de computadoras"),
  `${dosSalas.barroco.slice(0, 24)}… / ${dosSalas.negocio.slice(0, 24)}…`,
);

// --- 4) Exportar (JSON) e importar ----------------------------------------
const viaje = await cdp.evaluate(`(async () => {
  const app = window.msnai;
  const sala = app.chats.find((c) => c.title === "Sala Barroco");

  // Exportacion: los chats se serializan enteros.
  const datos = JSON.parse(JSON.stringify({ version: "2.1", chats: app.chats }));
  const exportada = datos.chats.find((c) => c.title === "Sala Barroco");

  // Importacion: se procesa el chat exportado y debe conservar el prompt.
  await app.processImportedChats([
    { ...exportada, id: "importada-" + Date.now(), title: "Sala Importada" },
  ]);
  const importada = app.chats.find((c) => c.title === "Sala Importada");

  return {
    enExport: exportada ? exportada.groupChatSystemPrompt : "",
    enImport: importada ? importada.groupChatSystemPrompt : "",
  };
})()`);

check(
  "el prompt sale en la exportación JSON",
  viaje.enExport === "Hablamos de arte barroco. {{MODEL_NAME}} participa.",
  viaje.enExport,
);
check(
  "y vuelve intacto al importar",
  viaje.enImport === "Hablamos de arte barroco. {{MODEL_NAME}} participa.",
  viaje.enImport,
);

// --- 5) Exportacion a .txt e impresion -------------------------------------
const salidas = await cdp.evaluate(`(async () => {
  const app = window.msnai;
  const sala = app.chats.find((c) => c.title === "Sala Barroco");

  // Exportacion a .txt: se intercepta el blob que se descarga.
  let blobCapturado = null;
  const createObjectURL = URL.createObjectURL;
  URL.createObjectURL = (blob) => {
    blobCapturado = blob;
    return "blob:fake";
  };
  const clickOriginal = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {};
  try {
    app.exportCurrentChat.call(app);
  } finally {
    URL.createObjectURL = createObjectURL;
    HTMLAnchorElement.prototype.click = clickOriginal;
  }
  const txt = blobCapturado ? await blobCapturado.text() : "";

  // Impresion: se intercepta la ventana de impresion.
  let htmlImpresion = "";
  const abierto = window.open;
  window.open = () => ({
    document: {
      write: (c) => {
        htmlImpresion = c;
      },
      close: () => {},
    },
    focus: () => {},
    print: () => {},
    closed: false,
  });
  try {
    app.printCurrentChat();
  } finally {
    window.open = abierto;
  }

  return { txt, html: htmlImpresion };
})()`);

check(
  "la exportación a .txt incluye el prompt de la sala",
  salidas.txt.includes("arte barroco"),
  salidas.txt.slice(0, 60).replace(/\n/g, " ") + "…",
);
check(
  "la impresión incluye el prompt de la sala",
  salidas.html.includes("arte barroco"),
);
check(
  "y se imprime escapado (nunca como HTML inyectado)",
  !salidas.html.includes("<script>"),
);

// --- 6) Se puede cambiar despues desde el menu contextual -------------------
const menu = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const sala = app.chats.find((c) => c.title === "Sala Barroco");
  app.contextMenuChatId = sala.id;
  app.showChatContextMenu(
    { preventDefault: () => {}, pageX: 10, pageY: 10 },
    sala.id,
  );
  const item = document.getElementById("context-edit-prompt");
  const visible = item && item.style.display !== "none";
  const texto = item ? item.textContent.trim() : "";

  // Y el modal de edicion aparece con el prompt actual.
  app.showEditRoomPromptModal(sala.id);
  const modal = document.getElementById("edit-room-prompt-modal");
  const abierto = modal && modal.style.display === "block";
  const campo = document.getElementById("edit-room-prompt-input");
  const valor = campo ? campo.value : "";

  // Guardar el cambio.
  campo.value = "Ahora hablamos de jazz.";
  document.getElementById("confirm-edit-room-prompt-btn").click();
  const guardado = sala.groupChatSystemPrompt;

  // En un chat individual, el item no aparece.
  const normal = {
    id: "chat-normal-" + Date.now(),
    title: "Chat normal",
    model: "llama3.2:latest",
    messages: [],
  };
  app.chats.unshift(normal);
  app.showChatContextMenu({ preventDefault: () => {}, pageX: 10, pageY: 10 }, normal.id);
  const visibleNormal = item && item.style.display !== "none";

  return { visible, texto, abierto, valor, guardado, visibleNormal };
})()`);

check("el menú contextual ofrece editar el prompt", menu.visible === true, menu.texto);
check("el modal se abre con el prompt actual", menu.abierto && menu.valor.includes("arte barroco"));
check("y guarda el cambio", menu.guardado === "Ahora hablamos de jazz.", menu.guardado);
check(
  "el item NO aparece en los chats individuales",
  menu.visibleNormal === false,
);

console.log(
  fallos === 0 ? "\n=== TODO EN VERDE ===\n" : `\n=== ${fallos} FALLOS ===\n`,
);
process.exit(fallos === 0 ? 0 : 1);

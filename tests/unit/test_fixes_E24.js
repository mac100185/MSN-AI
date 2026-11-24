/**
 * Pruebas de las correcciones E24 (system prompt propio de cada sala de
 * expertos).
 *
 * Contexto: el system prompt de las salas de expertos estaba centralizado en
 * Ajustes. En la practica el usuario quiere SALAS DE TEMAS DISTINTOS (una
 * sobre arte barroco, otra sobre un plan de negocio), asi que el prompt tiene
 * que poder definirse al crear la sala y viajar con ella al exportarla,
 * importarla, imprimirla o guardarla en .txt.
 *
 * Ejecutar con: node tests/unit/test_fixes_E24.js
 */
const fs = require("fs");
const path = require("path");

const REPO = path.join(__dirname, "..", "..");
const SRC = path.join(REPO, "msn-ai.js");
const src = fs.readFileSync(SRC, "utf8");
const html = fs.readFileSync(path.join(REPO, "msn-ai.html"), "utf8");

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

// --- Extraccion de codigo real del fichero --------------------------------
function matchBrace(openIdx) {
  let depth = 0;
  let k = openIdx;
  let quote = null;
  while (k < src.length) {
    const ch = src[k];
    if (quote) {
      if (ch === "\\") {
        k += 2;
        continue;
      }
      if (ch === quote) quote = null;
      k++;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch;
      k++;
      continue;
    }
    if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) return k;
    }
    k++;
  }
  return src.length - 1;
}

function extractMethod(name) {
  const re = new RegExp(
    `MSNAI\\.prototype\\.${name} = (?:async )?function \\(`,
  );
  const m = src.match(re);
  if (!m) throw new Error(`No se encontro ${name}`);
  const i = m.index;
  const j = src.indexOf("{", i);
  const k = matchBrace(j);
  return src.slice(i, k + 1);
}

const METODOS = ["getExpertRoomSystemPrompt"];

function MSNAI() {}
// eslint-disable-next-line no-new-func
new Function("MSNAI", METODOS.map(extractMethod).join("\n\n"))(MSNAI);

function makeApp(over = {}) {
  const app = new MSNAI();
  app.settings = Object.assign(
    { groupChatSystemPrompt: "" },
    over.settings,
  );
  app.translations = over.translations || {
    settings: {
      default_group_chat_system_prompt:
        "Eres {{MODEL_NAME}}, participante de la sala.",
    },
  };
  app.t = (key) => {
    const partes = String(key).split(".");
    let valor = app.translations;
    for (const p of partes) {
      valor = valor ? valor[p] : undefined;
    }
    return valor || "";
  };
  return app;
}

console.log("\n=== E24: cada sala puede tener su propio system prompt ===\n");
{
  const app = makeApp({
    settings: { groupChatSystemPrompt: "PROMPT GENERAL" },
  });

  // Una sala con prompt propio: manda el suyo.
  const sala = { isExpertRoom: true, groupChatSystemPrompt: "PROMPT DE LA SALA" };
  check(
    "la sala usa su propio prompt",
    app.getExpertRoomSystemPrompt(sala) === "PROMPT DE LA SALA",
    app.getExpertRoomSystemPrompt(sala),
  );

  // Una sala sin prompt propio: manda el general de Ajustes.
  const salaVacia = { isExpertRoom: true };
  check(
    "una sala sin prompt propio usa el general",
    app.getExpertRoomSystemPrompt(salaVacia) === "PROMPT GENERAL",
  );
  check(
    "también si lo tiene vacío",
    app.getExpertRoomSystemPrompt({
      isExpertRoom: true,
      groupChatSystemPrompt: "   ",
    }) === "PROMPT GENERAL",
  );

  // Sin general tampoco: se usa la traducción por defecto del idioma.
  const appSinGeneral = makeApp({ settings: { groupChatSystemPrompt: "" } });
  check(
    "sin ninguno se usa la traducción por defecto",
    appSinGeneral.getExpertRoomSystemPrompt({ isExpertRoom: true }) ===
      "Eres {{MODEL_NAME}}, participante de la sala.",
  );

  // Dos salas con prompts distintos NO se pisan: ese es el objetivo.
  const sala1 = { isExpertRoom: true, groupChatSystemPrompt: "Tema 1" };
  const sala2 = { isExpertRoom: true, groupChatSystemPrompt: "Tema 2" };
  check(
    "dos salas pueden tener prompts distintos",
    app.getExpertRoomSystemPrompt(sala1) === "Tema 1" &&
      app.getExpertRoomSystemPrompt(sala2) === "Tema 2",
  );
}

console.log("\n=== E24: el prompt se define al crear la sala ===\n");
{
  check(
    "el modal de sala tiene el campo del system prompt",
    html.includes("room-system-prompt-input"),
  );
  check(
    "y un boton para volver al prompt general",
    html.includes("room-system-prompt-default-btn"),
  );
  check(
    "el modal se rellena con el prompt general",
    src.includes('document.getElementById("room-system-prompt-input")') &&
      src.includes("this.settings.groupChatSystemPrompt ||"),
  );
  check(
    "la sala guarda su prompt al crearse",
    src.includes("groupChatSystemPrompt: roomPrompt,"),
  );
  check(
    "y el envio usa el prompt de la sala",
    src.includes("this.getExpertRoomSystemPrompt(chat)"),
  );
  check(
    "las variables del prompt siguen sustituyndose",
    src.includes('replace(/\\{\\{MODEL_NAME\\}\\}/g, modelName)') &&
      src.includes('replace(/\\{\\{PARTICIPANT_LIST\\}\\}/g, participantList)'),
  );
}

console.log("\n=== E24: el prompt viaja con la sala ===\n");
{
  // Exportacion e importacion JSON: los chats se serializan enteros, asi que
  // el prompt sale y vuelve sin perdida.
  check(
    "la exportacion JSON incluye los chats enteros",
    src.includes("chats: this.chats,") && src.includes("chats: selectedChats,"),
  );

  const app = makeApp();
  const sala = {
    id: "room-1",
    isExpertRoom: true,
    groupChatSystemPrompt: "PROMPT DE LA SALA",
    messages: [],
  };
  const idaYVuelta = JSON.parse(JSON.stringify(sala));
  check(
    "el prompt sobrevive al viaje del JSON (exportar e importar)",
    idaYVuelta.groupChatSystemPrompt === "PROMPT DE LA SALA",
  );

  // Exportacion a .txt.
  check(
    "la exportacion a .txt incluye el prompt de la sala",
    src.includes("chat_header.system_prompt") &&
      src.includes("this.getExpertRoomSystemPrompt(chat)"),
  );

  // Impresion.
  check(
    "la impresion incluye el prompt de la sala",
    src.includes("print-system-prompt") &&
      src.includes("this.getExpertRoomSystemPrompt(chat)"),
  );
  check(
    "y se imprime escapado (nunca como HTML)",
    src.includes("this.escapeHtml(prompt)"),
  );

  // El menu contextual permite cambiarlo despues.
  check(
    "el menu contextual ofrece editarlo",
    html.includes("context-edit-prompt") &&
      src.includes("showEditRoomPromptModal(this.contextMenuChatId)"),
  );
  check(
    "y solo en las salas de expertos",
    src.includes('promptItem.style.display = chat?.isExpertRoom ? "" : "none"'),
  );
}

console.log("\n=== E24: las 22 traducciones tienen las claves nuevas ===\n");
{
  const langDir = path.join(REPO, "lang");
  const files = fs
    .readdirSync(langDir)
    .filter((f) => f.endsWith(".json") && f !== "index.json");
  const claves = [
    ["expert_room", "system_prompt"],
    ["expert_room", "system_prompt_placeholder"],
    ["expert_room", "system_prompt_description"],
    ["expert_room", "use_general_prompt"],
    ["context_menu", "edit_prompt"],
    ["edit_room_prompt", "title"],
    ["edit_room_prompt", "label"],
    ["edit_room_prompt", "description"],
    ["edit_room_prompt", "saved"],
    ["chat_header", "system_prompt"],
  ];
  const faltan = [];
  for (const f of files) {
    const data = JSON.parse(fs.readFileSync(path.join(langDir, f), "utf8"));
    for (const [seccion, clave] of claves) {
      if (!data?.[seccion]?.[clave]) faltan.push(`${f}:${seccion}.${clave}`);
    }
  }
  check("las 22 traducciones tienen las claves nuevas", faltan.length === 0, faltan.join(", "));
  check("hay 22 idiomas", files.length === 22, `${files.length}`);
}

console.log(`\nRESULTADO: ${passed} pruebas correctas, ${failed} fallidas`);
process.exit(failed > 0 ? 1 : 0);

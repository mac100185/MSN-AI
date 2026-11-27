/**
 * Pruebas de las correcciones E15.
 *
 * E15: la cabecera del chat (exportar a .txt e imprimir) debe indicar el
 *       modelo con el que se converso. En el chat individual no lo indicaba:
 *       habia que anotarlo a mano en el archivo exportado, y al imprimir
 *       salia "Modelos: —".
 *
 *       Ademas, cada respuesta se atribuye a su modelo (tambien en el chat
 *       individual) y la respuesta PARCIAL no se pierde cuando la peticion
 *       falla a mitad (por ejemplo, al agotarse el tiempo de espera).
 *
 * Ejecutar con: node tests/unit/test_fixes_E15.js
 */
const fs = require("fs");
const path = require("path");

const REPO = path.join(__dirname, "..", "..");
const SRC = path.join(REPO, "msn-ai.js");
const src = fs.readFileSync(SRC, "utf8");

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
    if (ch === "/" && src[k + 1] === "/") {
      while (k < src.length && src[k] !== "\n") k++;
      continue;
    }
    if (ch === "/" && src[k + 1] === "*") {
      k = src.indexOf("*/", k) + 2;
      continue;
    }
    if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) return k;
    }
    k++;
  }
  return -1;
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

function extractClassMethod(name) {
  const marker = `\n  ${name}(`;
  const i = src.indexOf(marker);
  if (i === -1) throw new Error(`No se encontro el metodo de clase ${name}`);
  const openParen = src.indexOf("(", i);
  const closeParen = src.indexOf(")", openParen);
  const sig = src.slice(openParen, closeParen + 1);
  const braceIdx = src.indexOf("{", closeParen);
  const end = matchBrace(braceIdx);
  const inner = src.slice(closeParen + 1, end + 1);
  return `MSNAI.prototype.${name} = function${sig}${inner};`;
}

const methods = [];
const classMethods = ["getChatHeaderInfo", "exportCurrentChat", "printCurrentChat"];

const code = [
  methods.map(extractMethod).join("\n\n"),
  classMethods.map(extractClassMethod).join("\n\n"),
].join("\n\n");

function MSNAI() {}

// eslint-disable-next-line no-new-func
new Function("MSNAI", `${code};`)(MSNAI);

const TR = {
  "chat_header.model": "Modelo",
  "chat_header.participants": "Participantes",
  "chat_header.date": "Fecha",
  "chat.you": "Tú",
  "chat.ai": "IA",
};

function makeApp() {
  const app = new MSNAI();
  app.translations = TR;
  app.translationsReady = true;
  app.currentLanguage = "es";
  app.availableLanguages = [];
  app.t = function (key, rep = {}) {
    let v = TR[key];
    if (v === undefined) return key;
    if (Object.keys(rep).length) {
      v = v.replace(/\{(\w+)\}/g, (m, k) => (rep[k] !== undefined ? rep[k] : m));
    }
    return v;
  };
  app.escapeHtml = (s) =>
    String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  return app;
}

console.log("\n=== E15: la cabecera indica el modelo ===\n");
{
  const app = makeApp();

  // --- Chat individual ----------------------------------------------------
  const individual = {
    id: "c1",
    title: "Explícame la ecuación Dirac",
    date: "2026-11-22T23:13:23.000Z",
    model: "gemma4:31b-cloud",
    messages: [],
  };
  const info = app.getChatHeaderInfo(individual);
  check(
    "el chat individual indica su modelo",
    info.modelos === "gemma4:31b-cloud",
    info.modelos,
  );
  check(
    "y la etiqueta es singular (\"Modelo\")",
    info.etiqueta === "Modelo",
    info.etiqueta,
  );
  check(
    "no se confunde con una sala de expertos",
    info.esSala === false,
  );

  // --- Sala de expertos ---------------------------------------------------
  const sala = {
    id: "r1",
    title: "Sala de Expertos Cloud",
    date: "2026-11-22T23:24:36.000Z",
    isExpertRoom: true,
    models: ["gemma4:31b-cloud", "minimax-m3.1-flash:cloud"],
    messages: [],
  };
  const infoSala = app.getChatHeaderInfo(sala);
  check(
    "la sala de expertos indica los participantes",
    infoSala.modelos === "gemma4:31b-cloud, minimax-m3.1-flash:cloud",
    infoSala.modelos,
  );
  check(
    "con la etiqueta en plural",
    infoSala.etiqueta === "Participantes",
    infoSala.etiqueta,
  );

  // --- Chat sin modelo (no debe romperse) --------------------------------
  const sinModelo = { id: "c2", title: "Sin modelo", date: "2026-11-22" };
  const infoSin = app.getChatHeaderInfo(sinModelo);
  check(
    "un chat sin modelo no rompe la cabecera",
    infoSin.modelos === "—",
    infoSin.modelos,
  );
}

console.log("\n=== E15: la exportación .txt incluye el modelo ===\n");
{
  check(
    "la exportación usa el helper de cabecera",
    src.includes("const info = this.getChatHeaderInfo(chat);"),
  );
  check(
    "y escribe la etiqueta del modelo en la cabecera",
    src.includes('header += `${info.etiqueta}: ${info.modelos}\\n`;'),
  );
  check(
    "la cabecera de la exportación ya no distingue sala/individual a mano",
    !src.includes('header += `Participantes: ${chat.models.join(", ")}\\n`;'),
  );
  check(
    "cada respuesta se atribuye a su modelo",
    src.includes("const modelo = m.model || (chat.isExpertRoom ? null : chat.model);"),
  );
  check(
    "el remitente incluye el modelo entre parentesis",
    src.includes('`${this.t("chat.ai")} (${modelo})`'),
  );
}

console.log("\n=== E15: la impresión incluye el modelo ===\n");
{
  check(
    "la impresión usa el mismo helper que la exportación",
    src.includes("const info = this.getChatHeaderInfo(chat);"),
  );
  check(
    "y lo muestra en la cabecera",
    src.includes("${this.escapeHtml(info.etiqueta)}:</strong>"),
  );
  check(
    "ya no imprime el literal \"Modelos:\"",
    !src.includes("<strong>Modelos:</strong>"),
  );
  check(
    "ni el literal \"Fecha:\"",
    !src.includes("<strong>Fecha:</strong>"),
  );
}

console.log("\n=== E15: la respuesta parcial no se pierde ===\n");
{
  // E38: el aviso de error ya NO se pega al contenido. Se guardaba aparte
  // (message.errorNotice) porque el contenido se le reenvia al modelo en los
  // turnos siguientes: si el aviso va dentro, el modelo lee su propio aviso
  // de error como parte de su respuesta.
  check(
    "si ya hay contenido, se conserva LIMPIO (sin el aviso pegado)",
    !src.includes("aiMessage.content += `\\n\\n---\\n\\n${errorMsg}`;"),
    "E38: el aviso contaminaba la respuesta, la exportacion y el historial",
  );
  check(
    "y el aviso se guarda aparte (message.errorNotice)",
    src.includes("aiMessage.errorNotice = errorMsg;"),
  );
  check(
    "el aviso se pinta aparte del contenido",
    src.includes("attachErrorNotice("),
  );
  check(
    "si NO hay contenido, se marca como error (solo aviso de la app)",
    src.includes("aiMessage.isError = true;"),
  );
}

console.log("\n=== E15: los mensajes guardan su modelo ===\n");
{
  const conModelo = (src.match(/model: chat\.model,/g) || []).length;
  check(
    "los mensajes de IA guardan el modelo que responde",
    conModelo >= 3,
    `${conModelo} sitios`,
  );
  check(
    "el mensaje de bienvenida tambien",
    src.includes("model: this.settings.selectedModel,"),
  );
}

console.log("\n=== E15: traducciones de la cabecera ===\n");
{
  const langDir = path.join(REPO, "lang");
  const files = fs
    .readdirSync(langDir)
    .filter((f) => f.endsWith(".json") && f !== "index.json");
  let completos = 0;
  for (const f of files) {
    const data = JSON.parse(fs.readFileSync(path.join(langDir, f), "utf8"));
    const h = data.chat_header;
    if (h && h.model && h.participants && h.date) completos++;
    else console.log(`  ❌ ${f} incompleto`);
  }
  check(
    "los 22 idiomas tienen las claves de la cabecera",
    completos === files.length,
    `${completos}/${files.length}`,
  );
}

console.log(`\nRESULTADO: ${passed} pruebas correctas, ${failed} fallidas\n`);
process.exit(failed > 0 ? 1 : 0);

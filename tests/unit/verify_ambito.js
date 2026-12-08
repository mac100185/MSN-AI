/**
 * Verificacion de referencias cruzadas entre metodos (E28).
 *
 * El bug E28.1 (originalAttachment) era una variable local de sendMessage()
 * usada dentro de sendToAI(). Ese patron NO lo detecta el linter del editor:
 * el nombre existe en el fichero, asi que solo falla en tiempo de ejecucion
 * (ReferenceError), y solo cuando se ejecuta esa rama.
 *
 * Esta prueba trocea msn-ai.js en sus metodos, extrae de cada uno los nombres
 * que DECLARA (const/let/var, destructuring, parametros de la firma, de
 * funciones internas y de flechas, catch) y los que USA, y avisa de los
 * nombres que un metodo usa sin declararlos y que solo estan declarados en
 * otro metodo.
 *
 * Como el analisis es heuristico, hay una lista de falsos positivos
 * CONOCIDOS (parametros de flechas internas, claves de objeto, cadenas y
 * regex que el limpiador no quita). Si aparece un candidato NUEVO, la
 * prueba falla: eso es exactamente lo que pasaria con un nuevo bug de este
 * tipo.
 *
 * Ejecutar con: node tests/unit/verify_ambito.js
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

// --- Emparejador de llaves consciente de cadenas, comentarios y regex -----
function matchBrace(openIdx) {
  let depth = 0;
  let i = openIdx;
  const n = src.length;
  const ultimoSignificativo = () => {
    for (let k = i - 1; k >= 0; k--) {
      const ch = src[k];
      if (ch === " " || ch === "\t" || ch === "\n" || ch === "\r") continue;
      return ch;
    }
    return "";
  };
  while (i < n) {
    const c = src[i];
    if (c === "/" && src[i + 1] === "/") {
      while (i < n && src[i] !== "\n") i++;
      continue;
    }
    if (c === "/" && src[i + 1] === "*") {
      i += 2;
      while (i < n && !(src[i] === "*" && src[i + 1] === "/")) i++;
      i += 2;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") {
      const q = c;
      i++;
      while (i < n) {
        if (src[i] === "\\") {
          i += 2;
          continue;
        }
        if (src[i] === q) break;
        i++;
      }
      i++;
      continue;
    }
    if (c === "/") {
      const p = ultimoSignificativo();
      if (p && !/[A-Za-z0-9_$)\]]/.test(p)) {
        i++;
        let enClase = false;
        while (i < n) {
          if (src[i] === "\\") {
            i += 2;
            continue;
          }
          if (src[i] === "[") enClase = true;
          else if (src[i] === "]") enClase = false;
          else if (src[i] === "/" && !enClase) break;
          else if (src[i] === "\n") break;
          i++;
        }
        i++;
        continue;
      }
    }
    if (c === "{") depth++;
    else if (c === "}") {
      depth--;
      if (depth === 0) return i;
    }
    i++;
  }
  return -1;
}

// --- Troceado en metodos ---------------------------------------------------
const RESERVADOS = new Set([
  "if", "else", "for", "while", "do", "switch", "case", "return", "catch",
  "try", "finally", "function", "class", "new", "typeof", "await", "async",
  "constructor", "get", "set", "super", "this", "delete", "void", "in", "of",
]);

const metodos = [];
const re = /(?:^|\n)(  (?:async )?([a-zA-Z_$][\w$]*)\s*\(|MSNAI\.prototype\.([a-zA-Z_$][\w$]*)\s*=\s*(?:async\s+)?function)/g;
let m;
while ((m = re.exec(src)) !== null) {
  const esClase = !!m[2];
  const nombre = esClase ? m[2] : m[3];
  if (RESERVADOS.has(nombre)) continue;
  const firma = m[1];
  const abre = src.indexOf("{", m.index + firma.length - 1);
  if (abre === -1) continue;
  const cierra = matchBrace(abre);
  if (cierra === -1) continue;
  const pIni = src.indexOf("(", m.index + (esClase ? 2 : 0));
  let params = "";
  if (pIni !== -1 && pIni < abre) {
    const pFin = src.indexOf(")", pIni);
    if (pFin !== -1) params = src.slice(pIni + 1, pFin);
  }
  metodos.push({
    nombre,
    ini: src.slice(0, m.index + 1).split("\n").length,
    texto: src.slice(m.index, cierra + 1),
    params,
  });
  re.lastIndex = cierra;
}

// --- Nombres declarados y usados ------------------------------------------
function sinLiterales(t) {
  return t
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/(^|[^:])\/\/[^\n]*/g, "$1 ")
    .replace(/`(?:\\.|[^`\\])*`/g, "``")
    .replace(/"(?:\\.|[^"\\])*"/g, '""')
    .replace(/'(?:\\.|[^'\\])*'/g, "''");
}

const PALABRAS = new Set([
  "if", "else", "for", "while", "do", "switch", "case", "break", "continue",
  "return", "new", "typeof", "instanceof", "in", "of", "this", "null",
  "undefined", "true", "false", "function", "class", "extends", "super",
  "try", "catch", "finally", "throw", "await", "async", "yield", "delete",
  "void", "static", "get", "set", "constructor", "import", "export", "from",
  "as", "default", "let", "const", "var", "with", "debugger", "String",
  "Number", "Boolean", "Object", "Array", "JSON", "Math", "Date", "Promise",
  "Error", "Set", "Map", "console", "window", "document", "parseInt",
  "parseFloat", "isNaN", "setTimeout", "setInterval", "clearTimeout",
  "clearInterval", "fetch", "URL", "Blob", "File", "FileReader", "FormData",
  "AbortController", "TextDecoder", "TextEncoder", "Uint8Array",
  "ArrayBuffer", "Intl", "localStorage", "sessionStorage", "navigator",
  "location", "history", "performance", "structuredClone", "globalThis",
  "self", "name", "length", "message", "stack", "prototype",
]);

function declarados(t, paramsPropios = "") {
  const c = sinLiterales(t);
  const set = new Set();
  let d;
  const reDecl = /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)/g;
  while ((d = reDecl.exec(c)) !== null) set.add(d[1]);
  const reDestr = /\b(?:const|let|var)\s*[{[]([^}\]]*)[}\]]/g;
  while ((d = reDestr.exec(c)) !== null) {
    for (const parte of d[1].split(",")) {
      const t2 = parte.split(":").pop().split("=")[0].trim().replace(/^\.\.\./, "");
      if (/^[A-Za-z_$][\w$]*$/.test(t2)) set.add(t2);
    }
  }
  for (const parte of paramsPropios.split(",")) {
    const t2 = parte.split("=")[0].trim().replace(/^\.\.\./, "");
    if (/^[A-Za-z_$][\w$]*$/.test(t2)) set.add(t2);
  }
  // Solo "function f(...)": un regex generico de parentesis confundiria una
  // llamada f(a, b) con una declaracion de parametros, y el bug se
  // esconderia justo.
  const rePar = /\bfunction\s*[A-Za-z_$]*\s*\(([^()]*)\)/g;
  while ((d = rePar.exec(c)) !== null) {
    for (const parte of d[1].split(",")) {
      const t2 = parte.split("=")[0].trim().replace(/^\.\.\./, "");
      if (/^[A-Za-z_$][\w$]*$/.test(t2)) set.add(t2);
    }
  }
  const reCatch = /catch\s*\(\s*([A-Za-z_$][\w$]*)/g;
  while ((d = reCatch.exec(c)) !== null) set.add(d[1]);
  const reFor = /for\s*\(\s*(?:const|let|var)\s+([A-Za-z_$][\w$]*)/g;
  while ((d = reFor.exec(c)) !== null) set.add(d[1]);
  return set;
}

function usados(t) {
  const c = sinLiterales(t);
  const set = new Set();
  const r = /(?<![\w$.])([a-zA-Z_$][\w$]*)/g;
  let u;
  while ((u = r.exec(c)) !== null) {
    const n = u[1];
    if (PALABRAS.has(n)) continue;
    const despues = c.slice(u.index + n.length).match(/^\s*:/);
    if (despues) {
      const antes = c.slice(0, u.index).replace(/\s+$/, "");
      const ultimo = antes.slice(-1);
      if (ultimo === "{" || ultimo === ",") continue; // clave de objeto
    }
    set.add(n);
  }
  return set;
}

// --- Falsos positivos conocidos -------------------------------------------
// Cada uno es un nombre que el analisis heuristico senala y que NO es una
// fuga: parametros de flechas internas, claves de objeto, palabras dentro de
// cadenas o de expresiones regulares.
const CONOCIDOS = new Set([
  "bloque|renderMessages|restoreMathBlocks",
  "category|updateCategoryFilter|filterByCategory",
  "controller|stopAIResponse|checkConnection",
  "escapeHtml|escapeHtml|generatePrompt,generateMarkdownFromPrompt",
  "existingChat|findDuplicateChat|showImportConflictModal,mergeChats",
  "header|updateModelHeadersVisual|exportCurrentChat,printCurrentChat",
  "inicio|protectMathBlocks|latexToHtml,truncateDocumentForContext",
  "longer|sendToAI|isSameModelName",
  "longer|sendToAIWithoutStreaming|isSameModelName",
  "merged|showImportConflictModal|processImportedChats,showImportSummary",
  "replaced|showImportConflictModal|processImportedChats,showImportSummary",
  "skipped|showImportConflictModal|processImportedChats,showImportSummary",
  "soporte|showChatContextMenu|setupEventListeners,compactConversation",
  "thinkOverride|sendToAIWithoutStreaming|sendToAI",
  // E67: las llamadas REALES entre metodos que el detector no conocia (las
  // anadio el arreglo de los bloques de codigo sin cerrar):
  //   - detectarCodigoIncompleto llama a balancearCodigoEnBloque (que a su
  //     vez llama a balancearCodigo) y a elegirBloqueCorregido.
  "parentesis|detectarCodigoIncompleto|balancearCodigoEnBloque,balancearCodigo",
  "numero|detectarCodigoIncompleto|elegirBloqueCorregido",
  // E68: la sala cloud NO recorta el historial (el recorte por limite de
  // contexto solo tiene sentido con un local). La variable que lo decide la
  // declara buildExpertRoomHistory y la consulta updateReasoningEffortUI.
  "soloNube|updateReasoningEffortUI|buildExpertRoomHistory",
  // E70: al marcar el codigo para el contexto se consulta si el bloque esta
  // abierto (para avisar al usuario de que la respuesta esta incompleta).
  "lenguaje|marcarCodigoParaContexto|detectarCodigoIncompleto",
]);

// --- Analisis --------------------------------------------------------------
const declEn = new Map();
for (const met of metodos) {
  for (const n of declarados(met.texto, met.params)) {
    if (!declEn.has(n)) declEn.set(n, []);
    declEn.get(n).push(met.nombre);
  }
}

const COMUNES = new Set([
  "element", "language", "bloques", "prompt", "status", "chatId", "content",
  "contentLength", "attachments", "fileAttachments", "success", "messages",
  "headers", "priority", "options", "model", "models", "name", "value",
  "file", "files", "items", "index", "key", "type", "id", "title", "body",
  "node", "parent", "child", "list", "state", "label", "target", "event",
  "callback", "result", "error", "text", "html", "code", "lang", "data",
  "option", "button", "input", "select", "message", "chat", "user",
  "response", "request", "config", "settings", "url", "date", "time", "num",
  // E44: "markdown" es el nombre de un LENGUAJE (aparece como literal en
  // la regex de extensiones de fichero), no un identificador.
  "markdown",
  // E44: "despues" es el texto que va detras de una valla de codigo, no
  // un identificador.
  "despues",
]);

const nuevos = [];
for (const met of metodos) {
  const propios = declarados(met.texto, met.params);
  for (const n of usados(met.texto)) {
    if (propios.has(n)) continue;
    const otros = declEn.get(n);
    if (!otros || otros.length === 0) continue;
    if (n.length < 6) continue;
    if (COMUNES.has(n)) continue;
    if (otros.length > 2) continue;
    const clave = `${n}|${met.nombre}|${[...new Set(otros)].join(",")}`;
    if (CONOCIDOS.has(clave)) continue;
    nuevos.push(`${clave}  (L${met.ini})`);
  }
}

console.log("\n=== E28.6: no hay referencias cruzadas entre metodos ===\n");
check(
  "el fichero se trocea en metodos",
  metodos.length > 150,
  `${metodos.length} metodos`,
);
check(
  "no aparece ninguna referencia cruzada nueva",
  nuevos.length === 0,
  nuevos.length ? nuevos.join(" | ") : "sin candidatos nuevos",
);
check(
  "el fallo original (originalAttachment) no puede volver",
  !/getAttachmentNamesInMessage\(chat,\s*originalAttachment/.test(src),
  "sendToAI deduce los adjuntos del propio mensaje",
);

console.log(
  `\n${failed === 0 ? "✅" : "❌"} ambito: ${passed} correctas, ${failed} fallidas\n`,
);
process.exit(failed === 0 ? 0 : 1);

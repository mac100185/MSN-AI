/**
 * Pruebas de la ronda E49: el arranque no llena la lista de chats, el
 * resumen llega como CONTEXTO y el historial no se come el contexto.
 *
 * Reportado por QA el 29/11/2026:
 *
 *  1. "Al aperturar el app por primera vez en un entorno limpio, este abre
 *     mas de 20 chats individuales en blanco. El usuario eliminó manualmente
 *     todas las salas de chat individuales."
 *  2. "La opción de resumen de chat funciona correctamente, sin embargo al
 *     continuar con la conversación los participantes no 'recuerdan' nada
 *     antes del resumen, el usuario tuvo que suministrar información
 *     adicional para que los llm terminen su tarea."
 *  3. "En la sala de expertos cloud ... la cantidad de iteraciones ha llamado
 *     la atención a QA, quizás el porcentaje de envío de tokens durante la
 *     ejecución del botón continuar, esté interfiriendo en el entendimiento
 *     de una tarea del llm dada la cantidad de tokens de contexto que
 *     necesita para terminar con una tarea dada."
 */
const fs = require("fs");
const path = require("path");

const REPO = path.join(__dirname, "..", "..");
const read = (p) => fs.readFileSync(path.join(REPO, p), "utf8");
const src = read("msn-ai.js");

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

/** Extrae un metodo de MSNAI.prototype (con o sin async). */
function extraer(nombre) {
  let i = src.indexOf(`MSNAI.prototype.${nombre} = function`);
  const idxAsync = src.indexOf(`MSNAI.prototype.${nombre} = async function`);
  if (i === -1) i = idxAsync;
  if (i === -1) return null;
  const ini = src.indexOf("{", i);
  let depth = 0,
    fin = ini;
  for (; fin < src.length; fin++) {
    if (src[fin] === "{") depth++;
    else if (src[fin] === "}") {
      depth--;
      if (depth === 0) break;
    }
  }
  const s = src.slice(i, fin + 1);
  return new Function(
    s.replace(
      /^MSNAI\.prototype\.([A-Za-z0-9_]+) = (async )?function/,
      "return $2function $1",
    ),
  )();
}

/** Extrae un metodo DECLARADO dentro de la clase. */
function extraerDeClase(nombre) {
  const re = new RegExp(`\\n  ${nombre}\\s*\\(([^)]*)\\)\\s*\\{`);
  const m = re.exec(src);
  if (!m) return null;
  const ini = src.indexOf("{", m.index);
  let depth = 0,
    fin = ini;
  for (; fin < src.length; fin++) {
    if (src[fin] === "{") depth++;
    else if (src[fin] === "}") {
      depth--;
      if (depth === 0) break;
    }
  }
  const cuerpo = src.slice(ini + 1, fin);
  return new Function(`return function ${nombre}(${m[1]}) {${cuerpo}}`)();
}

// ===================================================================
console.log("\n=== E49.1: el arranque no llena la lista de chats ===\n");
// ===================================================================
{
  check(
    "existe abrirChatAlArrancar",
    !!extraerDeClase("abrirChatAlArrancar"),
  );
  check(
    "el arranque REUTILIZA el chat vacio en vez de crear otro",
    /abrirChatAlArrancar\(\)/.test(src) &&
      /createNewChat\(\);\s*\n\s*this\.playSound\("login"\)/.test(src) ===
        false &&
      !/this\.renderChatList\(\);\s*\n\s*this\.createNewChat\(\);\s*\n\s*this\.playSound\("login"\);/.test(
        src,
      ),
  );
  check(
    "el chat de bienvenida se marca para poder reutilizarlo",
    /esBienvenida: true/.test(src) &&
      /c\.esBienvenida &&/.test(src),
  );
  check(
    "existe limpiarChatsVacios (los chats en blanco sobrantes se quitan)",
    !!extraerDeClase("limpiarChatsVacios"),
  );
  const limpiar = extraerDeClase("limpiarChatsVacios");
  if (limpiar) {
    const app = {
      chats: [
        { id: "a", messages: [], attachments: [] },
        { id: "b", messages: [], attachments: [] },
        { id: "c", messages: [], attachments: [] },
        { id: "d", messages: [], attachments: [] },
        { id: "e", messages: [], attachments: [] },
        { id: "f", messages: [], attachments: [] },
        { id: "g", messages: [], attachments: [] },
        { id: "con", messages: [{ type: "user", content: "hola" }], attachments: [] },
        { id: "sala", isExpertRoom: true, messages: [], attachments: [] },
      ],
    };
    const quitados = limpiar.call(app);
    check(
      "se quitan los chats vacios sobrantes (y solo los vacios)",
      quitados === 2 && app.chats.length === 7,
      `${quitados} quitados, quedan ${app.chats.length}`,
    );
    check(
      "no se toca ningun chat con mensajes ni las salas",
      app.chats.some((c) => c.id === "con") && app.chats.some((c) => c.id === "sala"),
    );
  }
}

// ===================================================================
console.log("\n=== E49.2: el resumen llega como CONTEXTO ===\n");
// ===================================================================
{
  check(
    "el mensaje de compactacion se marca (isCompaction)",
    /isCompaction: true/.test(src),
  );
  check(
    "en el historial de la sala va con rol 'system'",
    /if \(m\.isCompaction\) \{[\s\S]{0,600}?role: "system"/.test(src),
  );
  check(
    "y NO como un turno 'user' (que era el fallo: el modelo lo tomaba " +
      "por una peticion del usuario)",
    /if \(m\.isCompaction\) \{[\s\S]{0,600}?role: "user"/.test(src) === false,
  );
  check(
    "el resumen no se confunde con 'la ultima pregunta del usuario'",
    /if \(chat\.messages\[i\]\.isCompaction\) continue;/.test(src),
  );
  check(
    "el system prompt de la sala avisa de que hay un resumen",
    /tieneResumen/.test(src) && /compaction_system_notice/.test(src),
  );
  check(
    "el aviso del resumen va en el prompt (contexto heredado)",
    /compaction_context_notice/.test(src),
  );
  check(
    "el prompt del resumen pide lo pendiente y los nombres de fichero",
    /compaction_prompt_extra/.test(src) &&
      /this\.t\("chat\.compaction_prompt", \{ lang: nombreIdioma \}\)/.test(src),
  );
  check(
    "tras resumir, los adjuntos se vuelven a mandar enteros",
    /const compactada = \(chat\.messages \|\| \[\]\)\.some\(\(m\) => m\.isCompaction\)/.test(
      src,
    ),
  );
  check(
    "el extracto del adjunto ya no son 400 caracteres",
    /meta\.cabeza = texto\.slice\(0, 1200\)/.test(src),
  );
  check(
    "en el chat INDIVIDUAL el resumen tambien se etiqueta como contexto",
    /chat\.compaction_context_notice/.test(src),
  );
  check(
    "y se manda SIEMPRE, aunque se caiga de la ventana de 12 mensajes (E50)",
    /addCompactionToHistory/.test(src) &&
      /historyWindow\.unshift\(resumen\)/.test(src),
  );
  check(
    "y no se saca del historial por ser 'el ultimo mensaje del usuario'",
    /!historyWindow\[historyWindow\.length - 1\]\.isCompaction/.test(src),
  );
  check(
    "el codigo del modelo tampoco se copia al historial del chat individual",
    /this\.marcarCodigoParaContexto\(msg\.content\)/.test(src),
  );
}

// ===================================================================
console.log("\n=== E49.3: el historial no se come el contexto ===\n");
// ===================================================================
{
  const marcar = extraer("marcarCodigoParaContexto");
  check("existe marcarCodigoParaContexto", !!marcar);
  if (marcar) {
    const T = "\x60".repeat(3);
    const conCodigo = `Antes:\n\n${T}html\n<p>x</p>\n${T}\n\nDespues`;
    const salida = marcar(conCodigo);
    check(
      "el bloque de codigo se sustituye por una marca con su tamano",
      !salida.includes("<p>x</p>") && /\[codigo html: 1 lineas/.test(salida),
      JSON.stringify(salida),
    );
    check(
      "la prosa de alrededor se conserva",
      salida.includes("Antes:") && salida.includes("Despues"),
    );
    const cuatro = `x\n\n${"\x60".repeat(4)}markdown\n# Titulo\n${"\x60".repeat(3)}js\ncode\n${"\x60".repeat(3)}\n${"\x60".repeat(4)}\nfin`;
    const salida4 = marcar(cuatro);
    check(
      "un bloque de CUATRO vallas tambien se marca entero (no se parte)",
      !salida4.includes("# Titulo") && /\[codigo markdown/.test(salida4),
      JSON.stringify(salida4),
    );
    check(
      "un texto sin codigo no se toca",
      marcar("nada que ver aqui") === "nada que ver aqui",
    );
  }

  check(
    "el historial de la sala marca el codigo de los OTROS participantes",
    /paraContexto\s*=\s*\n?\s*isOwn/.test(src) &&
      /this\.marcarCodigoParaContexto\(body, MAX_FOREIGN_CHARS\)/.test(src),
  );
  check(
    "y el recorte por turno se ha mantenido acotado",
    /MAX_FOREIGN_CHARS = soloNube \? \d+ : \d+/.test(src) &&
      // E80: en la nube el codigo AJENO se marca SIEMPRE (con un extracto) y
      // el PROPIO se recorta. Antes los dos topes de la nube eran de 200 000
      // caracteres: con un fichero de 55 KB eso no se alcanzaba, el codigo
      // propio se copiaba ENTERO y el mensaje del usuario (el que hay que
      // corregir) acababa recortado para uno de los dos participantes
      // (medido el 11/12/2026 en el HAR de la QA).
      /MAX_FOREIGN_CHARS = soloNube \? 1200 : 3000/.test(src) &&
      /MAX_OWN_CHARS = soloNube \? 12000 : 8000/.test(src),
  );
}

// ===================================================================
console.log("\n=== E49.4: las versiones que el modelo reescribio ===\n");
// ===================================================================
{
  check(
    "existe attachPreviousVersions (el usuario puede recuperar lo que el modelo reescribio)",
    !!extraerDeClase("attachPreviousVersions"),
  );
  check(
    "la version anterior se guarda al detectar el reinicio",
    /mensaje\.versionesAnteriores/.test(src) &&
      /detectarReinicioRespuesta\(base, res\.content\)/.test(src) &&
      /reinicio !== -1/.test(src),
  );
  check(
    "y se pinta plegada en el chat",
    /previous-versions/.test(src) && /chat\.previous_versions/.test(src),
  );
}

// ===================================================================
console.log("\n=== E49.5: las claves nuevas estan en los 22 idiomas ===\n");
// ===================================================================
{
  const langs = fs
    .readdirSync(path.join(REPO, "lang"))
    .filter((f) => f.endsWith(".json") && f !== "index.json");
  const faltan = [];
  for (const f of langs) {
    const d = JSON.parse(read(path.join("lang", f)));
    for (const clave of [
      "compaction_context_notice",
      "compaction_system_notice",
      "compaction_prompt_extra",
      "previous_versions",
      "compaction_prompt",
    ]) {
      if (!d.chat || !d.chat[clave]) faltan.push(`${f}:${clave}`);
    }
  }
  check(
    "las cinco claves estan en los 22 idiomas",
    faltan.length === 0 && langs.length === 22,
    faltan.length ? faltan.slice(0, 4).join(", ") : `${langs.length} idiomas`,
  );
}

console.log(`\nRESULTADO: ${passed} pruebas correctas, ${failed} fallidas`);
process.exit(failed === 0 ? 0 : 1);

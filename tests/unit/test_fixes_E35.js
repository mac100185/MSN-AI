/**
 * Pruebas de la ronda E35: la respuesta cortada deja de ser un error.
 *
 * E35 responde a lo que el usuario vio en las pruebas del 26/11/2026
 * (modelos en la nube, chats individuales y salas de expertos):
 *
 *  1. El streaming se cortaba y SALIA UN MENSAJE DE ERROR, aunque el modelo
 *     siguiera dando su respuesta. Con el HAR de las pruebas se ve que la
 *     app hacia TRES peticiones por turno (51 s + 57 s + 18 s) y sustituia
 *     el texto ya escrito por el aviso de error.
 *  2. El texto que el modelo YA HABIA escrito se tiraba: la app reintentaba
 *     desde cero.
 *  3. El aviso de "respuesta incompleta" iba PEGADO dentro del texto: el
 *     modelo lo releia como parte de su respuesta en los turnos siguientes.
 *
 * Ahora: la respuesta cortada con texto se conserva tal cual, se marca y se
 * ofrece "Continuar" (el modelo sigue escribiendo donde lo dejo).
 */
const fs = require("fs");
const path = require("path");

const REPO = path.join(__dirname, "..", "..");
const src = fs.readFileSync(path.join(REPO, "msn-ai.js"), "utf8");
const html = fs.readFileSync(path.join(REPO, "msn-ai.html"), "utf8");
const css = fs.readFileSync(path.join(REPO, "styles.css"), "utf8");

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

/**
 * Devuelve el bloque que empieza en una llave, CONTANDO SUS PROPIAS LLAVES.
 *
 * No se puede usar matchBrace (que trabaja sobre `src`): aqui el bloque
 * vive dentro de un texto ya recortado y hay que contar las llaves de ESE
 * texto (si no, la llave de cierre que se encuentra es la de otro bloque
 * y el "bloque" sale truncado).
 */
function bloqueDesde(texto, inicio) {
  let depth = 0;
  for (let i = inicio; i < texto.length; i++) {
    if (texto[i] === "{") depth++;
    else if (texto[i] === "}") {
      depth--;
      if (depth === 0) return texto.slice(inicio, i + 1);
    }
  }
  return texto.slice(inicio);
}

function extractFn(name) {
  const idx = src.indexOf(`MSNAI.prototype.${name} = function`);
  const idxAsync = src.indexOf(`MSNAI.prototype.${name} = async function`);
  const i = idx === -1 ? idxAsync : idx;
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

// ===================================================================
console.log("\n=== E35.1: la respuesta cortada NO es un error ===\n");
// ===================================================================
{
  const stream = extractMethod("sendToAI");

  check(
    "el streaming detecta la respuesta cortada",
    stream.includes('respuestaTruncada = json.done_reason === "length";'),
  );
  check(
    "pero NO lanza un error si ya hay texto",
    // Se comprueba la ESTRUCTURA, no la distancia: dentro del bloque
    // "if (respuestaTruncada && contentChars > 0)" se marca el mensaje como
    // incompleto y NO se lanza ningun error (el texto se devuelve tal cual).
    //
    // Antes se media la distancia en caracteres entre el "if" y la marca, y
    // ese limite (900) se rompia en cuanto se anadia un comentario o una
    // comprobacion nueva en el bloque (E51).
    (() => {
      const inicio = stream.indexOf(
        "if (respuestaTruncada && contentChars > 0) {",
      );
      if (inicio < 0) return false;
      const bloque = bloqueDesde(stream, stream.indexOf("{", inicio));
      return (
        /destino\.truncated = true;/.test(bloque) &&
        /destino\.truncatedReason = "length";/.test(bloque) &&
        // No se lanza un error en este camino.
        !/throw /.test(bloque)
      );
    })(),
    "E35: el error sustituia el texto ya escrito",
  );
  check(
    "el mensaje queda marcado como incompleto",
    stream.includes("destino.truncatedReason = \"length\";"),
  );
  check(
    "y el texto se devuelve tal cual",
    stream.includes("return fullResponse;"),
  );
  check(
    "la respuesta VACIA (todo razonamiento) si se relanza como error",
    stream.includes("emptyError.isEmptyResponse = true;"),
    "ahi si se reintenta sin razonamiento: no hay nada que perder",
  );

  const enviar = extractMethod("sendMessage");
  check(
    "el chat individual no reintenta una respuesta que ya tiene texto",
    /!error\.isTruncatedResponse &&/.test(enviar),
    "E35: reintentar desde cero tiraba el trabajo ya pagado",
  );
}

// ===================================================================
console.log("\n=== E35.2: la sala tampoco lo tira ===\n");
// ===================================================================
{
  // E36: la funcion ha crecido (la continuacion por prefill anade el bloque
  // de instruccion y el prefill), asi que la ventana de analisis tiene que
  // llegar hasta el final de la respuesta.
  //
  // E53 (Fase 3): la funcion ha vuelto a crecer (la lectura del stream va
  // DENTRO del slot del limiter), asi que la ventana se amplia otra vez.
  // E86: la ventana ya NO es fija: la funcion ha vuelto a crecer (el ciclo
  // de herramientas), asi que se recorta hasta la siguiente definicion de
  // la clase. Con una ventana de 75 000 caracteres, los "return" del final
  // (con el contenido y la marca de incompleta) se quedaban FUERA y la
  // prueba fallaba sin que hubiera ningun fallo de verdad.
  const inicioSala = src.indexOf(
    "MSNAI.prototype.sendToAIWithoutStreaming = async function",
  );
  const finSala = src.indexOf("\nMSNAI.prototype.", inicioSala + 10);
  const sala = src.slice(
    inicioSala,
    finSala > inicioSala ? finSala : inicioSala + 75000,
  );

  check(
    "la sala comprueba la respuesta cortada",
    sala.includes('respuestaTruncada = data.done_reason === "length";'),
  );
  check(
    "NO reintenta con mas presupuesto (una peticion waste)",
    !/Reintentando con num_predict/.test(sala),
    "E35: tres peticiones por turno (51 s + 57 s + 18 s)",
  );
  check(
    "solo reintenta sin razonamiento si NO hay texto",
    sala.includes("if (sigueVacia && thinkOption !== false) {"),
  );
  check(
    "el contenido vuelve LIMPIO (sin el aviso pegado)",
    sala.includes("content: contenidoFinal,"),
  );
  check(
    "y se marca como incompleta para el llamante",
    sala.includes("truncated: true,"),
  );

  check(
    "la sala marca el mensaje del participante",
    /if \(result\.truncated\) \{[\s\S]{0,200}?aiMessage\.truncated = true;/.test(
      src,
    ),
  );
}

// ===================================================================
console.log("\n=== E35.3: el aviso va aparte del texto ===\n");
// ===================================================================
{
  check(
    "el aviso no se pega al contenido",
    !/content = parcial\s*\n?\s*\?\s*`\$\{parcial\}\\n\\n\$\{aviso\}/.test(src),
    "E35: el modelo releia el aviso como parte de su respuesta",
  );
  check(
    "el texto que se entrega es el texto del modelo",
    // E72: antes era "aiMessage.content = parcial || razonamiento". El
    // "|| razonamiento" metia 68 000 caracteres de razonamiento DONDE el
    // usuario esperaba la respuesta (el bloque de codigo que el modelo
    // deliveria no aparecia por ningun lado: "se pintaba en el chat, pero
    // luego desaparecia", medido el 09/12/2026 en los registros de la QA).
    //
    // Ahora el razonamiento se queda en su bloque plegable (donde el
    // usuario lo vio crecer) y el contenido es el texto del modelo. Si no
    // hay texto, el contenido se queda vacio y el mensaje se marca como
    // incompleto (para que aparezca el boton "Continuar").
    src.includes("aiMessage.content = parcial;") &&
      !/aiMessage\.content\s*=\s*parcial\s*\|\|/.test(src),
    "E72: el razonamiento no se copia al contenido",
  );
  check(
    "el razonamiento NO se vacia (se queda en su bloque plegable)",
    !/aiMessage\.thinking\s*=\s*""/.test(src),
    "E72: el razonamiento no se pierde",
  );
  check(
    "el aviso se guarda aparte",
    src.includes("aiMessage.truncatedNotice ="),
  );

  const exportar = extractMethod("exportCurrentChat");
  check(
    "la exportacion a .txt marca la respuesta incompleta",
    exportar.includes("m.truncated") &&
      exportar.includes('this.t("chat.response_truncated")'),
  );
}

// ===================================================================
console.log("\n=== E35.4: el boton de 'Continuar' ===\n");
// ===================================================================
{
  check(
    "existe el aviso con boton",
    /attachTruncatedNotice = function/.test(src),
  );
  check(
    "el boton llama a continuarRespuesta",
    /this\.continuarRespuesta\(chat\.id, index\)/.test(src),
  );
  check(
    "existe continuarRespuesta",
    /continuarRespuesta = async function/.test(src),
  );
  check(
    "y continua en el chat y en la sala",
    /continuarEnChat = async function/.test(src) &&
      /continuarEnSala = async function/.test(src),
  );
  check(
    "la continuacion RESPETA el interruptor de razonamiento",
    // E35 (QA): no se fuerza think=false. La continuacion usa el mismo
    // control que el resto del turno (getThinkOption): si el usuario ha
    // puesto "Razona" o un nivel, razona; si ha puesto "Sin
    // razonamiento", no razona.
    //
    // E53: la ventana se amplia (3000 -> 5000) porque el metodo grew al
    // explicar el prefill (textoDelModelo). Lo que se comprueba es que el
    // argumento del razonamiento sea "undefined" (que es lo que hace que
    // lo decida getThinkOption) y no "false".
    //
    // E60: se mira el METODO entero, no una ventana de caracteres: el
    // metodo ha seguido creciendo (la costura de la continuacion) y una
    // ventana fija deja de encontrar lo que busca. Es el mismo motivo por el
    // que el E35 dejo de medir la distancia dentro del bloque "if".
    /sendToAI\(\s*[^)]*?undefined,/.test(extractFn("continuarEnChat")) &&
      /sendToAIWithoutStreaming\([\s\S]{0,600}?undefined,/.test(
        extractFn("continuarEnSala"),
      ),
    "E35: antes se forzaba think=false (QA lo pidio al reves)",
  );
  check(
    "los controles booleanos 'on' y 'off' no se filtran como niveles",
    /if \(nivel === "on" \|\| nivel === "off"\) return true;/.test(
      extractFn("nivelAdmisiblePorModelo"),
    ),
    "E35: el 'Razona' se descartaba en silencio si el modelo publicaba contrato",
  );
  check(
    "el boton explica que se respeta el nivel del chat",
    src.includes("chat.continue_response_hint"),
  );
  check(
    "el aviso se pinta en los tres renderizadores",
    (src.match(/attachTruncatedNotice\(/g) || []).length >= 3,
    "render completo, mensaje anadido y actualizacion del final",
  );
  check(
    "el CSS tiene el bloque del aviso",
    css.includes(".message-truncated {") && css.includes(".message-truncated-btn"),
  );
  check(
    "y al imprimir el boton no sale",
    css.includes("@media print") &&
      /\.message-truncated-btn \{\s*display: none;/.test(css),
  );
  check(
    "el HTML no necesita cambios (el bloque se crea al vuelo)",
    !html.includes("message-truncated-btn"),
  );
}

// ===================================================================
console.log("\n=== E35.5: los textos existen en los 22 idiomas ===\n");
// ===================================================================
{
  const claves = [
    "continue_response",
    "continue_prompt",
    "continue_busy",
    "continue_failed",
    "continue_response_hint",
  ];
  const dir = path.join(REPO, "lang");
  const idiomas = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".json") && f !== "index.json")
    .sort();

  check("hay 22 idiomas", idiomas.length === 22, `${idiomas.length}`);

  const faltan = [];
  for (const f of idiomas) {
    const datos = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
    for (const clave of claves) {
      if (!datos.chat || typeof datos.chat[clave] !== "string") {
        faltan.push(`${f}:chat.${clave}`);
      }
    }
  }
  check(
    "las claves nuevas estan en todos los idiomas",
    faltan.length === 0,
    faltan.slice(0, 4).join(", "),
  );
}

console.log(
  `\n=== RESULTADO E35: ${passed} pruebas pasadas, ${failed} fallidas ===`,
);
process.exit(failed > 0 ? 1 : 0);

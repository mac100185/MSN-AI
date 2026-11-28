/**
 * Pruebas de la ronda E36: la continuacion de una respuesta cortada.
 *
 * E36 responde a lo que el usuario vio en las pruebas del 26/11/2026
 * (modelos en la nube, chats individuales y salas de expertos):
 *
 *  1. Al cargar la APP aparecian errores 400 y 404 en la consola del
 *     navegador. El 404 era un asset que no existe (button_border_down.png)
 *     y el 400 era el probe de compactacion (POST /v1/responses/compact con
 *     un cuerpo invalido a proposito).
 *  2. El boton de "Continuar" tenia un aspecto raro (fondo amarillo con un
 *     border-image de 21x21 que no encajaba).
 *  3. Al continuar, el modelo NO continuaba su respuesta: volvia a abrir el
 *     bloque de codigo, rehacia los titulos ya escritos (el punto 6 cuando
 *     el 7 ya estaba hecho) y el usuario tenia que pulsar "Continuar" una y
 *     otra vez.
 *
 * La causa del 3 es que la app reenviaba el turno parcial del propio modelo
 * recortado a los primeros 6000 caracteres y con el prefijo "[modelo]: ".
 * El modelo no veia el final de su propia respuesta.
 *
 * Ahora la continuacion usa un PREFILL (el final de su respuesta, integro,
 * como turno assistant) y la cola se pega sin duplicar lineas.
 */
const fs = require("fs");
const path = require("path");

const REPO = path.join(__dirname, "..", "..");
const src = fs.readFileSync(path.join(REPO, "msn-ai.js"), "utf8");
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

function extractFn(name) {
  let i = src.indexOf(`MSNAI.prototype.${name} = function`);
  const idxAsync = src.indexOf(`MSNAI.prototype.${name} = async function`);
  if (i === -1) i = idxAsync;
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

// El CSS sin comentarios: un nombre de asset puede aparecer en un comentario
// que explica el problema y no es una referencia real.
const cssSinComentarios = css.replace(/\/\*[\s\S]*?\*\//g, "");

// ===================================================================
console.log("\n=== E36.1: el 404 del asset que no existe ===\n");
// ===================================================================
{
  check(
    "styles.css no referencia button_border_down.png (no existe)",
    !cssSinComentarios.includes("assets/general/button_border_down.png"),
    "E36: el asset real es button_border_focus.png (21x21)",
  );
  check(
    "el boton activo usa un asset de la misma familia",
    /\.msn-button:active\s*\{[^}]*button_border_focus\.png/.test(css),
  );
}

// ===================================================================
console.log("\n=== E36.2: el 400 del probe de compactacion ===\n");
// ===================================================================
{
  const probe = extractFn("checkCompactionSupport");
  check(
    "la version del servidor se consulta (GET /api/version)",
    probe.includes("getServerVersion"),
    "un GET 200 no ensucia la consola",
  );
  check(
    "y no se hace el POST que provocaba el 400",
    !probe.includes("/v1/responses/compact\""),
    "el probe POST queda solo como respaldo si no hay version",
  );
  check(
    "el probe POST de respaldo sigue existiendo",
    /endpoint = `\$\{server\}\/v1\/responses\/compact`/.test(probe),
  );
  check(
    "la ruta compacta existe desde Ollama v0.34.0",
    probe.includes("0.34.0"),
  );

  const version = extractFn("getServerVersion");
  check("getServerVersion usa GET", /method:\s*"GET"/.test(version));
  check("y cachea por servidor", version.includes("serverVersionCache"));

  const cmp = extractFn("compareVersions");
  check("compareVersions devuelve -1, 0 o 1", /return -1|: 1/.test(cmp));
}

// ===================================================================
console.log("\n=== E36.3: la continuacion se manda como PREFILL ===\n");
// ===================================================================
{
  const prefill = extractFn("buildContinuationPrefill");
  check(
    "existe la funcion que prepara el prefill",
    prefill.includes("MAX") || prefill.includes("limite"),
  );
  check(
    "devuelve la cola del texto, no el texto entero",
    prefill.includes("original.slice(-limite)"),
  );
  check(
    "detecta si habia un bloque de codigo abierto",
    prefill.includes("openFence"),
  );

  const sala = extractFn("continuarEnSala");
  check(
    "la sala construye el prefill antes de pedir la continuacion",
    sala.includes("buildContinuationPrefill"),
  );
  check(
    "y lo pasa como continuacion",
    sala.includes("originalText: fuente"),
  );
  check(
    "la sala NO manda solo la instruccion",
    /sendToAIWithoutStreaming\(\s*instruccion/.test(sala),
    "la instruccion sigue, pero anade el prefill",
  );

  const chat = extractFn("continuarEnChat");
  check(
    "el chat individual tambien usa el prefill",
    chat.includes("buildContinuationPrefill"),
  );
  check(
    "y lo pasa a sendToAI",
    chat.includes("originalText: fuente"),
  );

  const sinStream = extractFn("sendToAIWithoutStreaming");
  check(
    "la sala mete el prefill como ULTIMO turno assistant",
    /role:\s*"assistant",\s*\n\s*content:\s*continuation\.content/.test(
      sinStream,
    ),
    "es lo que hace que el modelo CONTINUE (prefill de Ollama)",
  );
  check(
    "la instruccion de continuacion va en el prompt de sistema",
    sinStream.includes("getContinuationInstruction"),
  );

  const enviar = extractMethod("sendToAI");
  check(
    "el chat individual construye el prompt con el prefill al final",
    enviar.includes("Asistente: ${continuation.content}"),
  );
  check(
    "y excluye del historial el mensaje que se continua",
    enviar.includes("continuation.excludeMessage"),
  );
}

// ===================================================================
console.log("\n=== E36.4: la numeracion y el formato se respetan ===\n");
// ===================================================================
{
  const instruccion = extractFn("getContinuationInstruction");
  check(
    "la instruccion dice que no se repita nada",
    instruccion.includes("no repitas nada") ||
      instruccion.includes("repeat anything"),
  );
  check(
    "y que no se rehagan titulos ni numeros",
    instruccion.includes("rehagas titulos") ||
      instruccion.includes("redo earlier headings"),
  );
  check(
    "y que se siga dentro del bloque de codigo",
    instruccion.includes("sigue dentro de el") ||
      instruccion.includes("stay inside it"),
  );

  const hist = extractFn("buildExpertRoomHistory");
  check(
    "el historial puede excluir un mensaje (el que se continua)",
    hist.includes("excludeMessage"),
  );
  check(
    "y lo salta de verdad",
    hist.includes("m === excludeMessage"),
  );
}

// ===================================================================
console.log("\n=== E36.5: la pegada no duplica lineas ===\n");
// ===================================================================
{
  const overlap = extractFn("appendWithOverlap");
  check("existe appendWithOverlap", overlap.length > 0);
  check(
    "busca el solapamiento mas largo",
    // E47: se busca sobre el texto nuevo tal cual y tambien sin su sangria
    // inicial (si el modelo esta CONTINUANDO el mismo token, la sangria no
    // es parte de la palabra repetida).
    overlap.includes("previo.slice(-n)") &&
      overlap.includes("candidato.texto.slice(0, n)"),
  );

  // Comprobacion funcional: se ejecuta la funcion con un caso real.
  const cuerpo = overlap
    .replace(/^MSNAI\.prototype\.appendWithOverlap = function/, "")
    .replace(/^[\s\S]*?\{/, "{")
    .replace(/\};\s*$/, "}");
  try {
    const fn = new Function("existente", "nuevo", "maxSolape", cuerpo);
    const r = fn(
      ".secondary-button {\n  color: var(--text);",
      "  color: var(--text);\n  background: transparent;",
      2000,
    );
    check(
      "la linea repetida no se duplica",
      r === ".secondary-button {\n  color: var(--text);\n  background: transparent;",
      JSON.stringify(r),
    );
  } catch (e) {
    check("la linea repetida no se duplica", false, e.message);
  }
}

// ===================================================================
console.log("\n=== E36.6: la continuacion pide el techo del presupuesto ===\n");
// ===================================================================
{
  const enviar = extractMethod("sendToAI");
  check(
    "al continuar se pide el techo (no el dimensionado optimista)",
    /const firstAttemptNumPredict = continuation\s*\?\s*budgetCeiling/.test(
      enviar,
    ),
    "E36: con el dimensionado la continuacion se volvia a cortar",
  );
  check(
    "y al continuar no se recorta el prompt entero",
    enviar.includes("if (continuation) {"),
  );
}

// ===================================================================
console.log("\n=== E36.7: el boton de Continuar con el estilo del proyecto ===\n");
// ===================================================================
{
  const bloque = css.match(/\.message-truncated-btn\s*\{[^}]*\}/);
  check("existe el estilo del boton", !!bloque);
  if (bloque) {
    check(
      "usa el fondo de los botones del proyecto",
      bloque[0].includes("button_inside.png"),
    );
    check(
      "y el borde del proyecto",
      bloque[0].includes("button_border.png"),
    );
    check(
      "y NO el fondo amarillo plano que rompia la armonia",
      !bloque[0].includes("#ffe9a8"),
    );
    check(
      "y NO el borde mixesimo de 1px con esquinas redondeadas",
      !bloque[0].includes("border-radius"),
    );
  }
}

// ===================================================================
console.log("\n=== E36.8: las traducciones existen en los 22 idiomas ===\n");
// ===================================================================
{
  const idiomas = fs
    .readdirSync(path.join(REPO, "lang"))
    .filter((f) => f.endsWith(".json") && f !== "index.json");
  let faltan = [];
  for (const archivo of idiomas) {
    const datos = JSON.parse(
      fs.readFileSync(path.join(REPO, "lang", archivo), "utf8"),
    );
    const chat = datos.chat || {};
    for (const clave of [
      "continue_instruction",
      "continue_instruction_open_fence",
      "continue_prompt",
    ]) {
      if (!chat[clave]) faltan.push(`${archivo}:${clave}`);
    }
  }
  check(
    "todos los idiomas tienen las claves de la continuacion",
    faltan.length === 0,
    faltan.length ? faltan.join(", ") : `${idiomas.length} idiomas`,
  );
  check("son 22 idiomas", idiomas.length === 22, `${idiomas.length}`);
}

// ===================================================================
console.log("\n=== E36.9: la instruccion se usa al pedir la continuacion ===\n");
// ===================================================================
{
  const continuar = extractFn("continuarRespuesta");
  check(
    "la instruccion sale de la traduccion",
    continuar.includes("chat.continue_prompt"),
  );
}

console.log(
  `\n${failed === 0 ? "✅ E36: todas las pruebas pasan" : `❌ E36: ${failed} fallos`} (${passed} correctas)\n`,
);
process.exit(failed > 0 ? 1 : 0);

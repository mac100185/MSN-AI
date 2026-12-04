/**
 * Pruebas de la ronda E38: el stream se partia, el error se colaba en el
 * mensaje y la repeticion degenerada se guardaba tal cual.
 *
 * E38 responde a lo que el usuario vio en las pruebas del 26/11/2026
 * (modelos en la nube y locales, chats individuales y salas de expertos),
 * revisando los registros, la exportacion de los chats y el HAR:
 *
 *  1. Los turnos de los modelos LOCALES se perdian enteros ("No se pudo
 *     obtener respuesta") aunque el modelo habia respondido. El HAR lo
 *     demuestra: HTTP 200, 2112 lineas NDJSON PERFECTAMENTE VALIDAS y el
 *     error "Expected ',' or ']' after array element in JSON at position
 *     4089". La app partia cada CHUNK DE RED en lineas, sin arrastrar el
 *     resto: un objeto JSON partido entre dos lecturas no se podia parsear.
 *  2. El texto del error ("⚠️ ... No se pudo obtener respuesta en este
 *     momento.") quedaba PEGADO al final de la respuesta del modelo:
 *     contaminaba lo que veia el usuario, la exportacion y el historial que
 *     el modelo recibe en los turnos siguientes.
 *  3. Un modelo metido en un bucle de repeticion (3 343 apariciones seguidas
 *     de "ethical") se guardaba tal cual y ademas se reenviaba como prefill
 *     de la continuacion.
 *  4. Un modelo LOCAL con un prompt de 17 745 tokens expiraba a los 360 s
 *     sin haber generado un solo token: el tiempo de espera no tenia en
 *     cuenta el PREFILL del prompt.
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

function extractFnSource(name) {
  let i = src.indexOf(`MSNAI.prototype.${name} = function`);
  const idxAsync = src.indexOf(`MSNAI.prototype.${name} = async function`);
  if (i === -1) i = idxAsync;
  if (i === -1) throw new Error(`no existe la funcion ${name}`);
  const braceIdx = src.indexOf("{", i);
  return src.slice(i, matchBrace(braceIdx) + 1);
}

function extractFn(name) {
  const s = extractFnSource(name);
  return new Function(
    s.replace(/^MSNAI\.prototype\.[A-Za-z0-9_]+ = function/, "return function"),
  )();
}

/**
 * Devuelve la funcion con un `this` fijo (para que un metodo que llama a
 * otro los encuentre a los dos).
 */
function boundFn(name, app) {
  const inner = extractFn(name);
  return (...args) => inner.apply(app, args);
}

function fakeApp(nombres) {
  const app = {};
  for (const nombre of nombres) {
    app[nombre] = boundFn(nombre, app);
  }
  return app;
}

// ===================================================================
console.log("\n=== E38.1: el stream NDJSON no se parte en los chunks ===\n");
// ===================================================================
{
  const sep = extractFn("separarLineasStream");
  check("existe separarLineasStream", typeof sep === "function");

  // El caso real: una linea partida entre dos chunks.
  const completa = '{"model":"x","response":"hola","done":false}';
  const mitad = Math.floor(completa.length / 2);
  let r = sep("", completa.slice(0, mitad), false);
  check(
    "una linea partida NO se devuelve todavia",
    r.lineas.length === 0 && r.buffer.length === mitad,
    `buffer=${r.buffer.length} chars`,
  );
  r = sep(r.buffer, completa.slice(mitad), true);
  check(
    "al llegar el resto, la linea se devuelve COMPLETA",
    r.lineas.length === 1 && r.lineas[0] === completa,
    JSON.stringify(r.lineas[0] || ""),
  );
  check("y el buffer queda vacio", r.buffer === "");

  // Con el NDJSON real del HAR: el stream partido en trozos arbitrarios
  // tiene que devolver EXACTAMENTE las mismas lineas.
  //
  // E63: el HAR se DESCUBRE (tests/unit/evidencia_qa.js). No se apunta a
  // "har.har": tmp_msn/ es una carpeta temporal y el nombre del HAR puede
  // cambiar en cada ronda de QA.
  const { evidenciaQA } = require("./evidencia_qa.js");
  const evidencia = evidenciaQA(REPO);
  const harPath = evidencia.har;
  if (harPath) {
    const har = JSON.parse(fs.readFileSync(harPath, "utf8"));
    const entradas = har.log.entries;
    // La respuesta del modelo que la app no pudo parsear. Se busca la
    // PRIMERA respuesta con razonamiento (el HAR cambia en cada ronda: no
    // se puede apuntar a un modelo concreto).
    const buena = entradas.find(
      (e) =>
        e.request.url.includes("/api/generate") &&
        e.request.postData &&
        e.request.postData.text &&
        e.response.content &&
        e.response.content.text &&
        e.response.content.text.includes('"thinking"'),
    );
    if (buena) {
      const cuerpo = buena.response.content.text;
      const lineasOriginales = cuerpo.split("\n").filter((l) => l.trim());
      check(
        "el NDJSON real del HAR tiene lineas validas",
        (() => {
          try {
            for (const l of lineasOriginales) JSON.parse(l);
            return true;
          } catch {
            return false;
          }
        })(),
        `${lineasOriginales.length} lineas`,
      );

      // Se parte el cuerpo en trozos de 1, 7, 64, 1000 y 4096 caracteres
      // (todos los cortes caen en mitad de linea).
      for (const tam of [1, 7, 64, 1000, 4096]) {
        let buffer = "";
        const recibidas = [];
        for (let i = 0; i < cuerpo.length; i += tam) {
          const trozo = cuerpo.slice(i, i + tam);
          const fin = i + tam >= cuerpo.length;
          const s = sep(buffer, trozo, fin);
          buffer = s.buffer;
          recibidas.push(...s.lineas);
        }
        const iguales =
          recibidas.length === lineasOriginales.length &&
          recibidas.every((l, i) => l === lineasOriginales[i]);
        check(
          `el NDJSON real se recupera IGUAL partiendolo en trozos de ${tam}`,
          iguales,
          `recuperadas ${recibidas.length} de ${lineasOriginales.length}`,
        );
      }
    } else {
      console.log(
        "  ⚠️  No se ha encontrado en el HAR una respuesta con razonamiento",
      );
    }
  } else {
    console.log(
      "  ⚠️  No hay HAR en tmp_msn/logs_pruebas: se omite la prueba con el NDJSON real",
    );
  }
}

const sendToAI = (() => {
  const re = /\n  (async )?sendToAI\s*\([^)]*\)\s*\{/;
  const m = src.match(re);
  if (!m) throw new Error("no existe el metodo sendToAI");
  const braceIdx = src.indexOf("{", m.index + m[0].length - 1);
  return src.slice(m.index, matchBrace(braceIdx) + 1);
})();

check(
  "el streaming acumula el resto entre chunks",
  sendToAI.includes("bufferStream"),
);
check(
  "y usa el helper que separa las lineas completas",
  sendToAI.includes("separarLineasStream("),
);
check(
  "ya no se parte cada chunk por separado",
  !sendToAI.includes('chunk.split("\\n")'),
  "E38: un chunk de red no es una linea NDJSON",
);

// ===================================================================
console.log("\n=== E38.2: la tolerancia al error de parseo JSON ===\n");
// ===================================================================
{
  check(
    "se distingue el error de PARSEO por su tipo (SyntaxError)",
    sendToAI.includes("e instanceof SyntaxError"),
  );
  check(
    "ya no se busca la palabra 'Unexpected' en el mensaje",
    !sendToAI.includes('e.message.includes("Unexpected")'),
    "V8 moderno dice 'Expected ... at position N'",
  );
  check(
    "una linea corrupta no relanza el error",
    sendToAI.includes("⚠️ [Stream] Línea no JSON:"),
  );
}

// ===================================================================
console.log("\n=== E38.3: el aviso de error NO va dentro del mensaje ===\n");
// ===================================================================
{
  check(
    "el aviso de error NO se concatena al contenido",
    !src.includes("aiMessage.content += `\\n\\n---\\n\\n${errorMsg}`;"),
    "E38: contaminaba la respuesta, la exportacion y el historial",
  );
  check("el aviso se guarda aparte", src.includes("aiMessage.errorNotice = errorMsg;"));
  check(
    "y se pinta aparte del contenido",
    src.includes("attachErrorNotice("),
  );
  check(
    "hay estilos para el aviso de error",
    css.includes(".message-error-notice"),
  );
  check(
    "el aviso no se confunde con el de respuesta incompleta",
    css.includes(".message-truncated") && css.includes(".message-error-notice"),
  );
}

// ===================================================================
console.log("\n=== E38.4: la repeticion degenerada se corta ===\n");
// ===================================================================
{
  const app = fakeApp([
    "detectarRepeticionDegenerada",
    "recortarRepeticionDegenerada",
  ]);

  // El caso real del 26/11/2026.
  const malo =
    "contenido util ".repeat(50) + "ethical\n".repeat(3343) + "cola";
  const det = app.detectarRepeticionDegenerada(malo);
  check(
    "se detecta la racha de repeticion",
    det && det.palabra === "ethical" && det.repeticiones === 3343,
    det ? `${det.palabra} x${det.repeticiones}` : "no detectada",
  );
  const recortado = app.recortarRepeticionDegenerada(malo);
  check(
    "la respuesta se corta en el inicio de la racha",
    recortado.texto.length < 1000 && recortado.texto.includes("contenido util"),
    `quedan ${recortado.texto.length} chars`,
  );
  check(
    "la basura no se guarda",
    !recortado.texto.includes("ethical"),
  );

  // No debe tocar una respuesta normal.
  const normal =
    "Este es el informe.\n\n- Primero\n- Segundo\n- Tercero\n\n" +
    "Fin del informe.";
  check(
    "una respuesta normal no se toca",
    app.recortarRepeticionDegenerada(normal).degenerada === null,
  );
  check(
    "un texto corto no se toca",
    app.recortarRepeticionDegenerada("hola").degenerada === null,
  );

  check(
    "el chat individual marca el mensaje como incompleto",
    src.includes("destino.truncatedReason = \"repetition\""),
  );
  check(
    "la sala tambien",
    src.includes('result.truncatedReason === "repetition"'),
  );
  check(
    "hay clave de traduccion para el aviso",
    src.includes("chat.response_repetition"),
  );
}

// ===================================================================
console.log("\n=== E38.5: el estado de 'cortada' es coherente ===\n");
// ===================================================================
{
  check(
    "al continuar se borra tambien el motivo",
    src.includes("delete mensaje.truncatedReason;"),
    "E38: quedaba truncated:false con truncatedReason:'length'",
  );
  check(
    "y el aviso de error anterior",
    src.includes("delete mensaje.errorNotice;"),
  );
}

// ===================================================================
console.log("\n=== E38.6: el tiempo de espera cubre el prefill ===\n");
// ===================================================================
{
  const timeout = extractFnSource("getTimeoutMsForModel");
  check(
    "el tiempo de espera recibe el tamano del prompt",
    timeout.includes("promptTokens = 0"),
  );
  check(
    "y lo tiene en cuenta",
    timeout.includes("tiempoPrefill"),
  );
  check(
    "el chat individual pasa el tamano del prompt",
    src.includes("this.estimateTokens(prompt),"),
  );
  check(
    "la sala tambien",
    src.includes('(attemptPayload.messages || [])'),
  );
}

// ===================================================================
console.log("\n=== E38.7: la clave de traduccion en los 22 idiomas ===\n");
// ===================================================================
{
  const idiomas = [
    "ar", "ay", "bn", "de", "en", "es", "fr", "hi", "id", "ja", "ko",
    "mr", "pa", "pt", "qu", "ru", "ta", "te", "tr", "ur", "vi", "zh",
  ];
  const faltan = [];
  for (const idioma of idiomas) {
    const ruta = path.join(REPO, "lang", idioma + ".json");
    const datos = JSON.parse(fs.readFileSync(ruta, "utf8"));
    const valor = datos.chat && datos.chat.response_repetition;
    if (!valor || !String(valor).trim()) faltan.push(idioma);
  }
  check(
    "los 22 idiomas tienen la clave chat.response_repetition",
    faltan.length === 0,
    faltan.length ? `faltan: ${faltan.join(", ")}` : "22/22",
  );
}

// ===================================================================
console.log("\n=== E38.8: la sintaxis sigue siendo valida ===\n");
// ===================================================================
{
  const { execFileSync } = require("child_process");
  let ok = true;
  try {
    execFileSync(process.execPath, ["--check", path.join(REPO, "msn-ai.js")]);
  } catch (e) {
    ok = false;
  }
  check("msn-ai.js no tiene errores de sintaxis", ok);
}

// ===================================================================
console.log(`\nRESULTADO: ${passed} correctas, ${failed} fallidas\n`);
process.exit(failed > 0 ? 1 : 0);

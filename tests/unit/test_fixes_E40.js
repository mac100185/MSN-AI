/**
 * Pruebas de la ronda E40: la continuación se comunica y la degeneración se
 * corta EN VIVO.
 *
 * E40 responde a lo que el usuario vio en las pruebas del 27/11/2026:
 *
 *  1. Al pulsar "Continuar" no había ninguna señal de que el modelo
 *     estuviera trabajando. En un turno normal se ve el aviso "IA está
 *     pensando...", el título del chat parpadea en azul y aparece el botón
 *     rojo de cancelar; con la continuación no salía nada de eso (y el
 *     modelo tardaba 20-30 s en silencio, sin poder cancelarlo).
 *
 *  2. Cuando el modelo se degrada y repite cientos de veces la misma
 *     palabra, la racha se pintaba entera en pantalla y solo se corregía
 *     cuando terminaba el stream. Ahora se corta en cuanto se detecta y se
 *     para la petición (el modelo ya no produce nada útil y cada token
 *     cuesta dinero).
 */
const fs = require("fs");
const path = require("path");

const REPO = path.join(__dirname, "..", "..");
const src = fs.readFileSync(path.join(REPO, "msn-ai.js"), "utf8");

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
    s.replace(
      /^MSNAI\.prototype\.[A-Za-z0-9_]+ = (async )?function/,
      (_m, asy) => `return ${asy || ""}function`,
    ),
  )();
}

/** Extrae un metodo de la clase (`async sendToAI(...)`). */
function extractMethodSource(name) {
  const re = new RegExp(`\\n  (async )?${name}\\s*\\([^)]*\\)\\s*\\{`);
  const m = src.match(re);
  if (!m) throw new Error(`no existe el metodo ${name}`);
  const braceIdx = src.indexOf("{", m.index + m[0].length - 1);
  return src.slice(m.index, matchBrace(braceIdx) + 1);
}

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
console.log(
  "\n=== E40.1: la continuacion avisa de que el modelo esta trabajando ===\n",
);
// ===================================================================
{
  const fuente = extractFnSource("continuarRespuesta");

  check(
    "la continuacion marca el chat como ocupado (set aparte)",
    fuente.includes("this.continuationChats.add(chatId)"),
  );
  check(
    "y lo libera al terminar",
    fuente.includes("this.continuationChats.delete(chatId)"),
  );
  check(
    "el titulo parpadea durante la continuacion",
    fuente.includes("this.updateChatTitleRespondingState(chatId, true)"),
  );
  check(
    "aparece el boton de detener",
    fuente.includes("this.updateStopButtonVisibility()"),
  );
  check(
    "aparece el aviso de 'IA esta pensando'",
    /showAIThinking\(true\)/.test(fuente),
  );
  check(
    "la lista de chats se repinta (el titulo parpadea en la lista)",
    fuente.includes("this.renderChatList()"),
  );
  check(
    "la sala registra sus controladores de abort (para poder cancelar)",
    /expertRoomAbortControllers\[chatId\] = \[\]/.test(fuente),
  );
  check(
    "no se puede continuar dos veces a la vez",
    /isChatBusy\(chatId\)/.test(fuente),
  );

  // El estado del chat se consulta en un unico sitio.
  const fuenteUpdate = extractMethodSource("updateStopButtonVisibility");
  check(
    "el boton de.detach aparece con un turno normal O con una continuacion",
    fuenteUpdate.includes("this.isChatBusy(this.currentChatId)"),
  );

  // El titulo de la lista: se comprueba sobre el fuente entero (el metodo
  // `renderChatList` tiene llaves dentro de plantillas y el emparejado
  // ingenuo de llaves no llega hasta su final).
  check(
    "el titulo de la lista parpadea con un turno normal O con una continuacion",
    /if \(this\.isChatBusy\(chat\.id\)\) \{\s*\n\s*titleDiv\.classList\.add\("ai-responding"\)/.test(
      src,
    ),
  );

  const fuenteStop = extractMethodSource("stopAIResponse");
  check(
    "el boton de detener tambien corta una continuacion",
    fuenteStop.includes("this.isChatBusy(this.currentChatId)"),
  );
  check(
    "y quita la continuacion del set",
    fuenteStop.includes("this.continuationChats.delete(this.currentChatId)"),
  );
}

// ===================================================================
console.log(
  "\n=== E40.2: la repeticion degenerada se corta EN VIVO ===\n",
);
// ===================================================================
{
  const app = fakeApp(["detectarRepeticionEnCola", "detectarRepeticionDegenerada"]);

  // La racha real de las pruebas: "ethical" repetido cientos de veces.
  const racha = "Antes de la racha. " + "ethical ".repeat(200);
  const det = app.detectarRepeticionEnCola(racha);
  check(
    "la racha se detecta en la cola del texto",
    det && det.palabra === "ethical",
    det ? `${det.repeticiones} repeticiones` : "no detectada",
  );
  check(
    "y se sabe donde empieza",
    det && det.inicio === "Antes de la racha. ".length,
    det ? `inicio=${det.inicio}` : "",
  );

  check(
    "un texto normal NO se marca",
    app.detectarRepeticionEnCola(
      "Una respuesta normal y corriente, sin repeticiones de ninguna clase.",
    ) === null,
  );
  check(
    "un texto corto NO se marca (no hay racha posible)",
    app.detectarRepeticionEnCola("hola") === null,
  );
  check(
    "la deteccion en cola y la completa coinciden",
    (() => {
      const a = app.detectarRepeticionEnCola(racha);
      const b = app.detectarRepeticionDegenerada(racha);
      return a && b && a.inicio === b.inicio && a.palabra === b.palabra;
    })(),
  );

  // El corte se hace durante el streaming, no al final.
  const fuente = extractMethodSource("sendToAI");
  check(
    "sendToAI comprueba la racha durante el streaming",
    // E64: la racha se mira sobre el texto COMPLETO del turno (en una
    // continuacion, `fullResponse` son solo los tokens nuevos).
    /this\.detectarRepeticionEnCola\(textoParaCorte\)/.test(fuente) &&
      /textoCompletoDelTurno\(\s*turno,\s*fullResponse,?\s*\)/.test(fuente),
  );
  check(
    "y el corte se hace sobre el texto completo (no se pierde lo ya escrito)",
    /aplicarCorteDeRepeticion\(\s*turno,\s*fullResponse,\s*racha,?\s*\)/.test(
      fuente,
    ) &&
      /textoCompletoDelTurno\(\s*turno,\s*fullResponse,?\s*\)/.test(fuente),
  );
  check(
    "y corta el texto en el momento",
    /slice\(0, racha\.inicio\)/.test(fuente) ||
      /aplicarCorteDeRepeticion/.test(fuente),
  );
  check(
    "la peticion se aborta (el modelo deja de generar)",
    fuente.includes("this.abortControllers[chatId].abort()"),
  );
  check(
    "el bucle de LECTURA entero se para (no solo el de lineas)",
    // E53: la condicion se amplio para que el corte por razonamiento (que
    // tambien tiene que parar el stream) use el mismo break.
    /if \(degeneracionDetectada(\s*\|\|\s*cortePorRazonamiento)?\) \{\s*\n\s*break;/.test(
      fuente,
    ),
  );
  check(
    "el abort por racha NO se confunde con el usuario cancelando",
    /if \(respuestaDegenerada\) \{[\s\S]{0,200}marcarDegeneracion\(\);/.test(
      fuente,
    ),
  );
  check(
    "el mensaje se marca como incompleto para poder continuar",
    fuente.includes('destino.truncatedReason = "repetition"'),
  );
}

// ===================================================================
console.log("\n=== E40.3: la sintaxis sigue siendo valida ===\n");
// ===================================================================
{
  check(
    "msn-ai.js sigue siendo JS valido",
    (() => {
      try {
        new Function(src);
        return true;
      } catch (e) {
        console.log("     " + e.message);
        return false;
      }
    })(),
  );
}

// ===================================================================
console.log(`\nRESULTADO: ${passed} correctas, ${failed} fallidas\n`);
// ===================================================================
process.exit(failed === 0 ? 0 : 1);

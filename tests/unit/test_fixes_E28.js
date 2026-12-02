/**
 * Pruebas de las correcciones E28 (sesion del 24/11/2026: adjuntos, OCR,
 * contexto y carriles).
 *
 * Contexto: el usuario ejecuto la app y encontro cuatro fallos.
 *
 *  1. TODOS los chats individuales fallaban con
 *     "ReferenceError: originalAttachment is not defined" y la app pintaba
 *     ese error como si fuera la respuesta del modelo. Causa: sendToAI()
 *     usaba una variable local de sendMessage() (E25 las vacia antes de
 *     llamar). Consecuencia: ningun chat individual respondio, ni con texto
 *     ni con adjuntos.
 *
 *  2. Los PDFs escaneados llegaban a los modelos SOLO con el titulo (103
 *     caracteres de un PDF de 4 paginas) y los modelos contestaban "no tengo
 *     acceso al documento". Causa: PDF.js transfiere (desconecta) el
 *     ArrayBuffer que se le pasa; el OCR reutilizaba ese buffer ya
 *     desconectado y reventaba con "Cannot perform Construct on a detached
 *     ArrayBuffer".
 *
 *  3. La primera peticion a un modelo local pedia num_ctx=32768 con
 *     num_predict=2304: se reservaba una cache KV de 32k tokens para generar
 *     2304. Medido: 90,7 s y 167,1 s por respuesta (Mac Intel, Ollama en
 *     CPU), el sistema intercambiaba paginas y la APP se quedaba colgada.
 *     Con el contexto ajustado a lo que se usa: 86,6 s y 72,8 s.
 *
 *  4. El carril local va estrictamente encolado: cinco peticiones locales
 *     ocuparon 10 min 7 s, con los dos modelos conviviendo en RAM (2,4 GB
 *     de 16 GB, mas del 50 % libre).
 *
 * Ejecutar con: node tests/unit/test_fixes_E28.js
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
  for (let i = openIdx; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}") {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function extractMethod(name) {
  const re = new RegExp(
    `MSNAI\\.prototype\\.${name}\\s*=\\s*(?:async\\s+)?function`,
  );
  const m = src.match(re);
  if (m) {
    const braceIdx = src.indexOf("{", m.index);
    const end = matchBrace(braceIdx);
    if (end !== -1) return src.slice(m.index, end + 1);
  }
  // Metodo de la clase: "  async nombre(" o "  nombre("
  const reClase = new RegExp(`^  (?:async )?${name}\\s*\\(`, "m");
  const mc = src.match(reClase);
  if (mc) {
    const braceIdx = src.indexOf("{", mc.index + mc[0].length - 1);
    const end = matchBrace(braceIdx);
    if (end !== -1) return src.slice(mc.index, end + 1);
  }
  return null;
}

// --- Evaluacion de un metodo aislado ---------------------------------------
function runMethod(name, extra = "") {
  const code = extractMethod(name);
  if (!code) return null;
  const MSNAI = function () {};
  try {
    eval(`${extra}\n${code}`);
  } catch (e) {
    return { error: e };
  }
  const inst = new MSNAI();
  return { inst, code };
}

// =====================================================================
// E28.1: los chats individuales no deben romperse
// =====================================================================
console.log("\n=== E28.1: el chat individual vuelve a funcionar ===\n");

{
  const cuerpo = extractMethod("sendToAI") || "";

  check(
    "sendToAI no usa variables de otro ambito",
    !/getAttachmentNamesInMessage\(chat,\s*originalAttachment/.test(cuerpo),
    "no debe referenciar originalAttachment",
  );
  check(
    "sendToAI deduce los adjuntos ya incluidos en el mensaje",
    /getAttachmentNamesInMessage\(chat,\s*null,\s*pdfContext\)/.test(cuerpo) &&
      /marcaArchivo/.test(cuerpo),
  );
  check(
    "sendToAI sigue preguntando por los adjuntos de IndexedDB",
    /chat\.attachments/.test(cuerpo),
  );
  check(
    "el nombre de originalAttachment no se USA en sendToAI",
    // Los comentarios si lo mencionan (explican el bug): lo que no puede
    // aparecer es su uso como variable.
    !/\boriginalAttachment\b(?![^\n]*\/\/)/.test(
      cuerpo
        .split("\n")
        .filter((l) => !l.trim().startsWith("//"))
        .join("\n"),
    ),
  );
  // Y en el codigo entero: la variable solo debe existir donde se declara.
  const declaraciones = src.match(/const originalAttachment/g) || [];
  check(
    "originalAttachment solo se declara donde tiene sentido",
    declaraciones.length === 2,
    `${declaraciones.length} declaraciones (sendMessage y sendExpertRoomMessage)`,
  );
}

// =====================================================================
// E28.2: el OCR de los PDFs escaneados funciona
// =====================================================================
console.log("\n=== E28.2: el OCR de los PDFs escaneados funciona ===\n");

{
  const pdf = extractMethod("processPdfFile") || "";
  const ocr = extractMethod("applyOcrToPdf") || "";

  check(
    "processPdfFile no entrega su buffer a PDF.js",
    !/getDocument\(\{\s*data:\s*arrayBuffer\s*\}\)/.test(pdf),
    "PDF.js desconecta el buffer que recibe",
  );
  check(
    "processPdfFile entrega una copia del buffer",
    (pdf.match(/getDocument\(\{[\s\S]{0,80}?data:\s*arrayBuffer\.slice\(0\)/g) ||
      []).length >= 1,
  );
  check(
    "applyOcrToPdf entrega una copia del buffer",
    /data:\s*arrayBuffer\.slice\(0\)/.test(ocr),
  );
  check(
    "el OCR se sigue intentando cuando hay poco texto",
    /applyOcrToPdf/.test(pdf),
  );
}

// =====================================================================
// E28.3: el contexto pedido se ajusta al que se usa
// =====================================================================
console.log("\n=== E28.3: el contexto pedido se ajusta al que se va a usar ===\n");

{
  const ajuste = runMethod("ajustarContextoAlUso");

  check("existe el metodo ajustarContextoAlUso", !!ajuste, ajuste?.error?.message || "");
  check("existe en el codigo", src.includes("ajustarContextoAlUso = function"));

  if (ajuste && ajuste.inst) {
    const f = ajuste.inst.ajustarContextoAlUso.bind(ajuste.inst);

    check(
      "no se agranda un contexto que ya basta",
      f(4096, 1000, 2000) === 4096,
      "4096 con prompt 1000 y generacion 2000 -> 4096",
    );
    check(
      "reduce un contexto sobredimensionado",
      f(32768, 1792, 2304) === 4352,
      "32768 con prompt 1792 y generacion 2304 -> 4352",
    );
    check(
      "nunca baja del suelo de 4096 tokens",
      f(32768, 100, 100) === 4096,
      "un prompt minimo no baja de 4096",
    );
    check(
      "respeta un contexto menor que el minimo",
      f(2048, 100, 100) === 2048,
      "un contexto ya pequeno no se toca",
    );
    check(
      "un contexto invalido se devuelve tal cual",
      f(0, 100, 100) === 0,
    );
  }

  check(
    "el chat individual aplica el ajuste",
    /effectiveCtx\s*=\s*this\.ajustarContextoAlUso\(/.test(src),
  );
  check(
    "la sala de expertos aplica el ajuste",
    (extractMethod("sendToAIWithoutStreaming") || "").includes(
      "ajustarContextoAlUso",
    ),
  );
  check(
    "el ajuste solo se aplica a modelos locales",
    /isLocalModel\(chat\.model\)[\s\S]{0,200}?ajustarContextoAlUso/.test(src) ||
      /isLocalModel\(model\)[\s\S]{0,200}?ajustarContextoAlUso/.test(src),
  );
}

// =====================================================================
// E28.4: el carril local no se queda encolado sin motivo
// =====================================================================
console.log("\n=== E28.4: el carril local no se queda encolado sin motivo ===\n");

{
  check(
    "el veto de CPU se puede levantar con una medicion",
    src.includes("localParallelRejected"),
    "el detector de degradacion por medicion existe",
  );
  check(
    "el modo automatico decide con datos, no solo con el sistema operativo",
    /parallelLocalModels:\s*"auto"/.test(src),
  );
  check(
    "la sala informa de la RAM minima que hace falta",
    src.includes("getRoomMinimumRam"),
  );
  check(
    "la sala puede bloquearse si no cabe en la RAM",
    src.includes("getRoomBlockingReason"),
  );
  check(
    "el usuario recibe el aviso de que el carril local se serializa",
    src.includes("avisarCarrilLocalEnCpu") &&
      src.includes("El cuello de botella es la CPU, no la RAM"),
  );
  check(
    "el aviso no se repite en cada recalculo del carril",
    src.includes("_avisoCarrilCpuMostrado"),
  );
  check(
    "el aviso solo sale si hay mas de un modelo local",
    /avisarCarrilLocalEnCpu[\s\S]{0,80}?porRAM\s*>=\s*2/.test(src),
  );
}

// =====================================================================
// E28.5: el razonamiento y el contexto se miden con la misma base
// =====================================================================
console.log("\n=== E28.5: las bases de reloj no se mezclan ===\n");

{
  check(
    "sendMessage usa el reloj de pared para medir el razonamiento",
    src.includes("Date.now() - sendStartWall"),
  );
  check(
    "sendToAI calcula el presupuesto con los hermanos de la sala",
    // E34: el calculo con los hermanos vive en el camino de SALA
    // (sendToAIWithoutStreaming: el modelo es el participante y la lista de
    // hermanos es chat.models). En el chat individual el presupuesto se
    // pedia con getBudgetCeiling (abajo).
    //
    // E54: ademas se le pasa el contexto que se ENVIA (el 4º argumento): en
    // la nube es el del proveedor, no el tope de RAM.
    /getSafeNumPredict\(\s*model,\s*promptTokens,\s*chat\.models,\s*ctxDebate,?\s*\)/.test(
      src,
    ),
  );
  check(
    "sendToAI calcula el techo con los hermanos de la sala",
    // E54: con el contexto que se envia (ver arriba).
    /getBudgetCeiling\(\s*chat\.model,\s*promptTokens,\s*chat\.models,\s*ctxEfectivo,?\s*\)/.test(
      src,
    ),
  );
}

// =====================================================================
// E28.6: la marca de sala de expertos es un booleano, no "undefined"
// =====================================================================
console.log("\n=== E28.6: la marca de sala de expertos siempre es booleano ===\n");

{
  check(
    "los chats individuales se crean con la marca a false",
    /isExpertRoom:\s*false/.test(src),
  );
  check(
    "los chats guardados se normalizan al cargar",
    /chat\.isExpertRoom\s*=\s*!!chat\.isExpertRoom/.test(src),
  );
  check(
    "el estado guardado se avisa con claridad cuando no hay",
    /es el primer arranque/.test(src),
  );
}

console.log(
  `\n${failed === 0 ? "✅" : "❌"} E28: ${passed} correctas, ${failed} fallidas\n`,
);
process.exit(failed === 0 ? 0 : 1);

/**
 * Pruebas de la ronda E50: la continuacion de una respuesta cortada NO rompe
 * el codigo que el modelo entrega.
 *
 * Reportado por QA el 29/11/2026 (sala de expertos cloud):
 *
 *  "En la sala de expertos cloud se tubo que solicitar a un llm que continue
 *   entregando su respuesta en varias oportunidades seguidas, al final
 *   termino de entregar su propuesta de codigo, pero este no funciono,
 *   quiza el porcentaje de envio de tokens durante la ejecucion del boton
 *   continuar, este interfiriendo en el entendimiento de una tarea del llm".
 *
 * Y el diagnostico del HAR de esas pruebas (tmp_msn/logs_pruebas/har.har):
 *
 *  - 5 continuaciones. En 3 de ellas el prefill llevaba solo la COLA de la
 *    respuesta (23,7 %, 58,4 % y 28,5 % del texto fuera), asi que el modelo
 *    NO veia el principio de lo que habia escrito.
 *  - El modelo repitio 114 y 348 caracteres de codigo ya escrito (creia que
 *    abria un documento nuevo).
 *  - La app confundo esa repeticion con un "reinicio" de la respuesta y
 *    BORRO 9.895 y 18.857 caracteres de codigo correcto: el fichero entregado
 *    no compilaba (12 de 16 funciones desaparecidas).
 *
 * Los tres fallos se corrigen aqui:
 *  1. el prefill lleva la respuesta ENTERA (no una cola);
 *  2. el detector de reinicio es conservador (una repeticion en medio del
 *     texto NO es un reinicio);
 *  3. la repeticion se QUITA de la respuesta nueva en vez de borrar lo ya
 *     escrito.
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
  const crear = new Function(
    "MSNAI",
    "hljs",
    s.replace(
      /^MSNAI\.prototype\.([A-Za-z0-9_]+) = (async )?function/,
      "return $2function $1",
    ),
  );
  return crear(
    { LENGUAJES_HIGHLIGHT: [], ALIAS_LENGUAJE: {} },
    { getLanguage: () => undefined, listLanguages: () => [] },
  );
}

/** Objeto con los metodos de MSNAI que se usan entre si. */
function crearApp() {
  const app = {};
  for (const nombre of [
    "detectarReinicioRespuesta",
    "normalizarParaComparar",
    "appendWithOverlap",
    "quitarReemisiones",
    "buildContinuationPrefill",
    "normalizarVallasCodigo",
    "analizarVallas",
    "getContinuationTailChars",
    "ajustarPrefillAlContexto",
  ]) {
    const m = extraer(nombre);
    if (m) app[nombre] = m;
  }
  app.MINIMO_BLOQUE_REINICIO = 150;
  app.getEffectiveContextSize = () => 32768;
  app.estimateTokens = (t) => Math.ceil(String(t || "").length / 3.4);
  return app;
}

// ===================================================================
console.log("\n=== E50.1: el prefill lleva la respuesta ENTERA ===\n");
// ===================================================================
{
  const app = crearApp();
  const cola = app.getContinuationTailChars;
  check("existe getContinuationTailChars", !!cola);
  if (cola) {
    const maximo = cola.call(app, "minimax-m3.1-flash:cloud", []);
    check(
      "con un contexto de 32k el prefill no se queda en 14 000 caracteres",
      maximo > 14000,
      `${maximo} caracteres`,
    );
    check(
      "y da para una respuesta entera de 40 000 caracteres",
      maximo >= 40000,
      `${maximo} >= 40000`,
    );

    const local = cola.call(app, "qwen3.5:4b", []);
    check(
      "el modelo local sigue con un prefill acotado por su contexto",
      local > 0 && local <= 120000,
      `${local} caracteres`,
    );
  }

  const ajustar = app.ajustarPrefillAlContexto;
  check("existe ajustarPrefillAlContexto", !!ajustar);
  if (ajustar) {
    const original = "x".repeat(50000);
    const cont = { content: original, originalText: original, openFence: null };
    ajustar.call(app, cont, 2000);
    check(
      "si no cabe, el prefill se recorta a la cola",
      cont.content.length < original.length && cont.content.length > 0,
      `${cont.content.length} caracteres`,
    );
    check(
      "y se avisa por consola (no se pierde en silencio)",
      /📐 \[Continuar\] el prefill se redujo/.test(src),
    );

    // Si cabe, no se toca.
    const corto = { content: "hola", originalText: "hola", openFence: null };
    ajustar.call(app, corto, 10000);
    check("si cabe, el prefill no se toca", corto.content === "hola");
  }
}

// ===================================================================
console.log("\n=== E50.2: una repeticion en medio NO es un reinicio ===\n");
// ===================================================================
{
  const app = crearApp();
  const detectar = app.detectarReinicioRespuesta;
  check("existe detectarReinicioRespuesta", !!detectar);
  if (detectar) {
    // Caso real del HAR (29/11/2026): el modelo repitio 114 caracteres que
    // estaban en el 46 % del documento. Antes se tomaba por un reinicio y la
    // app borraba 9.895 caracteres de codigo correcto.
    const repetido = "function cargarNivel(nuevoNivel = 1) { nivel = nuevoNivel; puntos = 0; vidas = 3; }";
    const previo =
      "cabecera\n".repeat(200) +
      repetido +
      "cola del documento que el modelo ya habia escrito\n".repeat(200);
    const added =
      "ctx.save();\n".repeat(20) +
      repetido +
      "mas codigo nuevo\n".repeat(20);
    const corte = detectar.call(app, previo, added);
    check(
      "una repeticion de 114 caracteres en el 46 % del texto NO es un reinicio",
      corte === -1,
      `corte=${corte}`,
    );

    // Un reinicio de verdad: el modelo vuelve a escribir el documento desde
    // el principio.
    const documento =
      "Aqui tienes el archivo:\n<!DOCTYPE html>\n<html><body>" +
      "contenido del documento ".repeat(20) +
      "\n</body></html>";
    const reinicio = detectar.call(app, documento, documento + "\nListo.");
    check(
      "un reinicio de verdad SI se detecta",
      reinicio !== -1,
      `corte=${reinicio}`,
    );
    check(
      "y el corte esta al principio (la version nueva sustituye a la otra)",
      reinicio === 0,
      `corte=${reinicio}`,
    );

    // Un texto corto nunca es un reinicio.
    check(
      "un texto corto no se marca como reinicio",
      detectar.call(app, "corto", "corto") === -1,
    );
  }
}

// ===================================================================
console.log("\n=== E50.3: la repeticion se quita, no se borra lo escrito ===\n");
// ===================================================================
{
  const app = crearApp();
  const pegar = app.appendWithOverlap;
  check("existe appendWithOverlap", !!pegar);

  if (pegar) {
    // Caso real del HAR: el modelo repite 348 caracteres de codigo ya
    // escrito (que estaban en el 44 % del documento). Lo escrito se
    // conserva ENTERO y el trozo repetido se quita de la respuesta nueva.
    const bloque =
      "const disparo = { impactoBola: 0, velocidad: 1, angulo: 0.5, rebote: true };\n" +
      "const Bola = class { constructor(x, y) { this.x = x; this.y = y; } };\n";
    const previo =
      "function actualizar() {\n" +
      "cola del documento\n".repeat(40) +
      bloque +
      "\n}\n" +
      "final del documento\n".repeat(40);
    const added = "nueva parte del codigo\n" + bloque + "\nmas codigo\n";
    const pegado = pegar.call(app, previo, added);
    check(
      "lo ya escrito NO se borra",
      pegado.includes("function actualizar() {") &&
        pegado.includes("cola del documento") &&
        pegado.includes("final del documento"),
      `${pegado.length} caracteres (el original tenia ${previo.length})`,
    );
    check(
      "el trozo repetido aparece UNA sola vez",
      (pegado.match(/const disparo = \{ impactoBola/g) || []).length === 1,
      `${(pegado.match(/const disparo = \{ impactoBola/g) || []).length} veces`,
    );
    check(
      "y el codigo nuevo del modelo sigue ahi",
      pegado.includes("nueva parte del codigo") && pegado.includes("mas codigo"),
    );

    // La costura normal sigue funcionando.
    const normal = pegar.call(app, "uno\ndos\n", "tres\ncuatro\n");
    check(
      "una continuacion normal se pega tal cual",
      normal === "uno\ndos\ntres\ncuatro\n",
      JSON.stringify(normal),
    );

    // Un reinicio real: el documento no se duplica.
    const documento = "<!DOCTYPE html>\n<html><body>" + "x".repeat(120);
    const reinicio = pegar.call(
      app,
      "Aqui tienes el archivo:\n" + documento + "\n</body></html>",
      "Aqui tienes el archivo:\n" + documento + "\n</body></html>\nListo.",
    );
    check(
      "si el modelo reinicia la respuesta no se duplica el documento",
      (reinicio.match(/<!DOCTYPE html>/g) || []).length === 1,
      `${(reinicio.match(/<!DOCTYPE html>/g) || []).length} copias`,
    );
  }

  const quitar = app.quitarReemisiones;
  check("existe quitarReemisiones", !!quitar);
  if (quitar) {
    const repetido =
      "const x = 1;\nconst y = 2;\nconst z = 3;\nconst w = 4;\nconst v = 5;\n" +
      "const u = 6;\nconst t = 7;\nconst s = 8;\nconst r = 9;\nconst q = 10;\n";
    const p = "cola del documento\n".repeat(20) + repetido + "final\n";
    const limpio = quitar.call(app, p, "antes\n" + repetido + "despues");
    check(
      "el trozo repetido se quita de la respuesta nueva",
      !limpio.includes("const x = 1;\nconst y = 2;"),
      `${limpio.length} caracteres`,
    );
    check("y el resto del texto se conserva", limpio.includes("antes") && limpio.includes("despues"));
    check(
      "y no se pegan dos lineas al quitar el trozo",
      !/codigo despues/.test(limpio) && !/[^ \n]despues/.test(limpio),
      JSON.stringify(limpio.slice(0, 40)),
    );

    // Dos lineas parecidas NO se tocan.
    const parecido = "  display: flex;\n  align-items: center;\n  gap: 8px;\n";
    const dosVeces = "a\n" + parecido + "b\n" + parecido + "c\n";
    check(
      "un bloque de estilos repetido corto NO se quita",
      quitar.call(app, "otra cosa " + parecido, dosVeces) === dosVeces,
    );
  }
}

// ===================================================================
console.log("\n=== E50.4: la sala no tira el turno del usuario ===\n");
// ===================================================================
{
  check(
    "la continuacion de la sala protege el turno del usuario y el prefill",
    /const minimoAConservar = continuation \? 3 : 2;/.test(src) &&
      /messages\.length > minimoAConservar/.test(src),
  );
  check(
    "y si aun asi no cabe, se recorta el prefill (no se manda un prompt mayor que el contexto)",
    /ajustarPrefillAlContexto\(continuation, presupuestoEntrada\)/.test(src),
  );
  check(
    "la sala avisa si el prompt sigue sin caber",
    /\[Continuar\] el prompt sigue sin caber/.test(src),
  );
}

// ===================================================================
console.log("\n=== E50.5: la instruccion de continuacion es explicita ===\n");
// ===================================================================
{
  const lang = JSON.parse(read("lang/es.json"));
  const instr = lang.chat?.continue_instruction || "";
  check(
    "la instruccion dice que NO se responda de nuevo",
    /NO est[aá]s respondiendo a una pregunta nueva/.test(instr),
  );
  check(
    "y que se mantenga la numeracion (el fallo que reporto QA)",
    /numeraci/.test(instr),
  );
  check(
    "y que se cierre el bloque de codigo cuando toca",
    /continue_instruction_open_fence/.test(JSON.stringify(lang.chat)),
  );
}

// ===================================================================
console.log("\n=== E50.6: el resumen se parece al /compact de Zed ===\n");
// ===================================================================
{
  // El "/compact" de Zed y las apps de referencia (openclaw, opencode,
  // hermes-agent) NO dejan que el modelo resuma en prosa libre: le exigen
  // una PLANTILLA de secciones fijas. Asi el resumen conserva el objetivo,
  // lo que queda pendiente y los nombres de fichero.
  const idiomas = fs
    .readdirSync(path.join(REPO, "lang"))
    .filter((f) => f.endsWith(".json") && f !== "index.json");

  let conPlantilla = 0;
  let conMarco = 0;
  for (const fichero of idiomas) {
    const datos = JSON.parse(
      fs.readFileSync(path.join(REPO, "lang", fichero), "utf8"),
    );
    const chat = datos.chat || {};
    const prompt = String(chat.compaction_prompt || "");
    // La plantilla: al menos 5 secciones ("## ...").
    const seccionesEncontradas = (prompt.match(/##\s/g) || []).length;
    if (seccionesEncontradas >= 5) {
      conPlantilla++;
    }
    // El marco "solo referencia": empieza con una marca entre corchetes
    // (independiente del idioma) y explica que el resumen NO es una
    // peticion nueva.
    const marco = String(chat.compaction_context_notice || "");
    if (marco.trim().startsWith("[") && marco.includes("]") && marco.length > 100) {
      conMarco++;
    }
  }
  check(
    "los 22 idiomas piden el resumen con una plantilla de secciones",
    conPlantilla === idiomas.length,
    `${conPlantilla} de ${idiomas.length}`,
  );
  check(
    "los 22 idiomas enmarcan el resumen como 'solo referencia'",
    conMarco === idiomas.length,
    `${conMarco} de ${idiomas.length}`,
  );

  check(
    "el aviso del sistema tambien dice que el resumen no es una peticion nueva",
    (() => {
      const datos = JSON.parse(
        fs.readFileSync(path.join(REPO, "lang", "es.json"), "utf8"),
      );
      const aviso = datos.chat.compaction_system_notice || "";
      return /NO una petici[óo]n nueva/i.test(aviso);
    })(),
  );

  check(
    "el chat individual manda el resumen SIEMPRE (no solo si esta en la ventana)",
    /addCompactionToHistory/.test(src) &&
      /historyWindow\.unshift\(resumen\)/.test(src),
  );
  check(
    "el marco del resumen lo da un metodo propio (igual para chat y sala)",
    /getCompactionContextNotice = function/.test(src),
  );
  check(
    "y la sala usa ese mismo marco",
    /getCompactionContextNotice/.test(
      src.slice(
        src.indexOf("MSNAI.prototype.buildExpertRoomHistory"),
        src.indexOf("MSNAI.prototype.buildExpertRoomHistory") + 8000,
      ),
    ),
  );
}

// ===================================================================
console.log("\n=== E50.7: la costura no pega dos lineas ===\n");
// ===================================================================
{
  const app = crearApp();
  const quitar = app.quitarReemisiones;
  check("existe quitarReemisiones", !!quitar);
  if (quitar) {
    // El modelo repite un bucle y ADEMAS cierra la funcion en la que
    // estaba escribiendo: el "}" de cierre NO es parte del bloque
    // repetido (si se quita, la funcion se queda sin cerrar).
    const previo =
      "function dibujarBolas(ctx, bolas) {\n" +
      "  for (const bola of bolas) {\n" +
      "    ctx.fillStyle = bola.color;\n" +
      "    ctx.fill();\n" +
      "  }\n" +
      "}\n" +
      "function disparar(ctx) {\n" +
      '  ctx.fillStyle = "#fff";\n';
    const repetido =
      "  for (const bola of bolas) {\n" +
      "    ctx.fillStyle = bola.color;\n" +
      "    ctx.fill();\n";
    const respuesta =
      "  ctx.fillRect(0, 0, 640, 320);\n" + repetido + "  }\n}\nfunction nueva() {\n}\n";
    const limpio = quitar.call(app, previo, respuesta);
    check(
      "el bloque repetido se quita",
      !limpio.includes("ctx.fillStyle = bola.color;"),
      JSON.stringify(limpio.slice(0, 60)),
    );
    check(
      "pero el cierre de la funcion se conserva",
      limpio.includes("}\nfunction nueva()"),
      JSON.stringify(limpio.slice(-40)),
    );
    check(
      "y el codigo nuevo del modelo se conserva",
      limpio.includes("ctx.fillRect(0, 0, 640, 320);"),
    );
  }

  // E50: stripMetrics NO puede quitar el salto final: si lo quita, la
  // costura cree que el modelo seguia escribiendo la misma linea y pega el
  // fragmento nuevo sin salto.
  check(
    "stripMetrics conserva el salto final",
    /replace\(\/\\n\+\$\/, \"\\n\"\)/.test(src) &&
      !/stripMetrics[\s\S]{0,400}?\.trimEnd\(\)/.test(src),
  );
}

console.log(
  `\nRESULTADO: ${passed} pruebas correctas, ${failed} fallidas\n`,
);
process.exit(failed > 0 ? 1 : 0);

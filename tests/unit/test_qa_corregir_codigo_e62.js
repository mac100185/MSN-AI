/**
 * Pruebas de la ronda E62: "Continuar" que pide una CORRECCION.
 *
 * QUE PROBLEMA RESUELVE (lo reporto la QA el 03/12/2026):
 *
 *   "En las salas individuales se tuvo que solicitar a un llm que continue
 *    entregando su respuesta en varias oportunidades seguidas, al final
 *    termino de entregar su propuesta de codigo el cual SI funciono. Lo que
 *    llama la atencion es que el boton continuar se queda PEGADO en el chat,
 *    indicando que falta completar el mensaje: 'El codigo entregado tiene un
 *    error de sintaxis (linea 331, columna 5): no puede funcionar asi'."
 *
 * En los registros de la QA se ve exactamente por que:
 *
 *   - El usuario pulso "Continuar" OCHO VECES seguidas (el mensaje fue de
 *     28 310 a 85 562 caracteres).
 *   - El boton seguia ahi con el aviso del error de sintaxis.
 *
 * LA CAUSA: el boton "Continuar" hacia siempre lo mismo: "continua tu
 * respuesta donde se corto". Pero cuando lo que falta no es TEXTO sino un
 * ARREGLO (el codigo tiene un error de sintaxis en medio), continuar NO lo
 * arregla: el modelo seguia escribiendo prosa y el bloque roto se quedaba
 * roto. Y como el aviso se vuelve a poner, el boton se quedaba pegado.
 *
 * LO QUE HACE ESTA RONDA:
 *
 *   1. Cuando el motivo es un error de codigo, se pide la CORRECCION: el
 *      modelo recibe el bloque roto y devuelve el bloque corregido.
 *   2. El bloque corregido SUSTITUYE al roto (no se queda pegado el
 *      error).
 *   3. Si el modelo no consigue corregirlo, el boton NO se vuelve a
 *      ofrecer (no hay bucle de pulsaciones).
 */
const fs = require("fs");
const path = require("path");

const REPO = path.join(__dirname, "..", "..");
const read = (p) => fs.readFileSync(path.join(REPO, p), "utf8");
const src = read("msn-ai.js");

const { textoDe, textoDeClase } = require("./extraer_metodo");
const {
  montarConDependencias,
  crearApp,
  crearDom,
  crearTraductor,
} = require("./qa_helpers");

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

/** Monta una app con TODOS los metodos (prototipo y de clase). */
function montarTodo() {
  const app = crearApp({
    dom: crearDom(),
    stubs: { settings: {}, chats: [], t: crearTraductor() },
  });
  // montarConDependencias monta tambien lo que estos metodos necesitan
  // (protectCodeBlocks -> asignarNombresFichero -> ...). Si falta uno, el
  // error se traga dentro de un try/catch y el metodo devuelve null sin
  // decir por que (pasó al escribir esta prueba).
  const montados = montarConDependencias(
    app,
    [
      "getContinuationInstruction",
      "elegirBloqueCorregido",
      "bloquesDeCodigo",
      "fichaBloque",
      "reemplazarBloquePorCodigo",
      "detectarCodigoIncompleto",
      "balancearCodigo",
      "esInicioDeRegex",
      "analizarVallas",
      "normalizarVallasCodigo",
      "textoDelModelo",
      "stripThinkingBlock",
      "stripMetrics",
      "protectCodeBlocks",
      "getBlockLanguage",
      "quitarSangria",
      "quitarVallaFinal",
      "asignarNombresFichero",
      "esExtensionDeCodigo",
      "getCodeFileName",
      "getCodeExtensions",
      "sanearTextoCorrupto",
      "limpiarReiniciosDeValla",
      "recortarRepeticionDegenerada",
      "detectarReinicioRespuesta",
      "appendWithOverlap",
      "quitarReemisiones",
      "normalizarParaComparar",
      "detectarSolapeContinuacion",
    ],
    src,
  );
  return { app, montados };
}

// ===================================================================
console.log("\n=== E62.1: la instruccion depende del motivo ===\n");
// ===================================================================
{
  const { app, montados } = montarTodo();
  check(
    "se montan todos los metodos que hacen falta",
    montados.includes("protectCodeBlocks") &&
      montados.includes("asignarNombresPorDefecto"),
    `${montados.length} metodos`,
  );
  const instruccionContinuar = app.getContinuationInstruction({
    content: "cola",
    openFence: null,
  });
  check(
    "sin error de codigo, se sigue continuando",
    /CONTINUAR|continuar/i.test(instruccionContinuar) &&
      !/CORREGIRLO/.test(instruccionContinuar),
  );

  const instruccionCorregir = app.getContinuationInstruction({
    content: "",
    openFence: null,
    errorCodigo: {
      bloque: 2,
      lenguaje: "html",
      codigo: "function f() { return 1;",
      fila: 12,
      columna: 5,
      detalle: "falta la llave de cierre",
    },
  });
  check(
    "con error de codigo, se pide CORREGIRLO",
    /CORREGIRLO/.test(instruccionCorregir),
  );
  check(
    "y se dice que no es una pregunta nueva",
    /NO est[aá]s respondiendo a una pregunta nueva/.test(instruccionCorregir),
  );
  check(
    "y se incluye el codigo que hay que corregir",
    instruccionCorregir.includes("function f() { return 1;"),
  );
  check(
    "y se dice donde esta el error",
    /linea 12/.test(instruccionCorregir) &&
      /columna 5/.test(instruccionCorregir),
  );
  check(
    "y se pide SOLO el bloque corregido (sin prosa)",
    /[ÚU]NICAMENTE el bloque de c[oó]digo corregido/.test(instruccionCorregir),
  );
}

// ===================================================================
console.log("\n=== E62.2: el bloque roto se guarda al detectarlo ===\n");
// ===================================================================
{
  const { app } = montarTodo();

  // El detector de llaves guarda el codigo del bloque roto.
  const roto = "```html\nfunction f() {\n  return 1;\n```";
  const r = app.detectarCodigoIncompleto(roto);
  check("el detector de llaves ve el bloque incompleto", r.incompleto, r.detalle);
  check(
    "y guarda el codigo del bloque (para poder pedir la correccion)",
    typeof r.codigo === "string" && r.codigo.includes("function f()"),
    r.codigo ? `${r.codigo.length} caracteres` : "no guardado",
  );
  check("y el lenguaje del bloque", r.lenguaje === "html", r.lenguaje);

  // Y el parser tambien (el veredicto lleva el bloque entero).
  const ver = src.match(
    /codigoBloque: codigo,[\s\S]{0,220}?posInicio: bloque\.posInicio,[\s\S]{0,60}?posFin: bloque\.posFin,/,
  );
  check(
    "el parser tambien guarda el bloque y su posicion",
    !!ver,
  );
  check(
    "y guarda si el bloque esta ABIERTO (eso es continuar, no corregir)",
    /abierto:[\s\S]{0,80}posFin/.test(src),
  );
}

// ===================================================================
console.log("\n=== E62.3: el bloque corregido sustituye al roto ===\n");
// ===================================================================
{
  const { app } = montarTodo();

  const contenido =
    "Aqui va la respuesta:\n\n" +
    "```html\n" +
    "<html><body>\n" +
    "  <script>\n" +
    "    function f() { return 1;\n" +
    "  </script>\n" +
    "</body></html>\n" +
    "```\n\n" +
    "Y despues, mas texto.";

  const bloques = app.bloquesDeCodigo(contenido);
  const bloque = bloques.length
    ? app.fichaBloque(bloques[0], 1, contenido)
    : null;
  check("se localiza el bloque 1", !!bloque);
  if (!bloque) {
    console.log(
      "  (no se puede seguir: no se han encontrado los bloques; revisar la " +
        "cadena de dependencias del banco de pruebas)",
    );
  }
  check("el bloque esta CERRADO (hay que corregirlo)", !!bloque && !bloque.abierto);
  check(
    "y su codigo es el que hay que corregir",
    !!bloque && bloque.codigo.includes("function f()"),
  );

  const corregido = "```html\n<html><body>\n  <script>\n    function f() { return 1; }\n  </script>\n</body></html>\n```";
  const resultado = app.reemplazarBloquePorCodigo(
    contenido,
    bloque.codigo,
    corregido,
  );
  check("el contenido se puede rehacer", resultado !== null);
  check(
    "el bloque roto desaparece",
    !!resultado && !resultado.includes("function f() { return 1;\n"),
  );
  check(
    "y aparece el corregido",
    !!resultado && resultado.includes("function f() { return 1; }"),
  );
  check(
    "y el resto del mensaje no se toca",
    !!resultado &&
      resultado.includes("Aqui va la respuesta:") &&
      resultado.includes("Y despues, mas texto."),
  );
  check(
    "y el contenido no crece (no se pega el bloque al final)",
    !!resultado && resultado.length < contenido.length + 60,
    `${contenido.length} -> ${resultado ? resultado.length : "-"}`,
  );

  // Si el codigo no existe, no se toca nada.
  check(
    "si el bloque no esta, no se modifica el contenido",
    app.reemplazarBloquePorCodigo(contenido, "nada que ver", corregido) === null,
  );

  // El bloque corregido se elige por ser DISTINTO del roto.
  const respuesta =
    "Aqui esta el bloque corregido:\n\n" +
    "```html\n<html><body>\n  <script>\n    function f() { return 1; }\n  </script>\n</body></html>\n```";
  const elegido = app.elegirBloqueCorregido(respuesta, "function f() { return 1;");
  check(
    "se elige el bloque corregido de la respuesta del modelo",
    !!elegido && elegido.codigo.includes("function f() { return 1; }"),
  );
  check(
    "y si el modelo devuelve lo MISMO, no se elige nada (no ha corregido)",
    app.elegirBloqueCorregido(
      "```html\nfunction f() { return 1;\n```",
      "function f() { return 1;",
    ) === null,
  );
  check(
    "y si no devuelve ningun bloque, no se elige nada",
    app.elegirBloqueCorregido("no hay codigo aqui", "function f()") === null,
  );
}

// ===================================================================
console.log("\n=== E62.4: la correccion se pide con el prefill VACIO ===\n");
// ===================================================================
{
  const chat = textoDe(src, "continuarEnChat");
  const sala = textoDe(src, "continuarEnSala");

  check(
    "el chat individual pide la correccion",
    /errorCodigo/.test(chat),
  );
  check(
    "con el prefill vacio (el modelo no continua: devuelve el bloque)",
    /errorCodigo\s*\?\s*\{\s*content:\s*"",\s*cutIndex:\s*0/.test(chat),
  );
  check(
    "y solo si el bloque esta CERRADO (si esta abierto, hay que continuar)",
    /!info\.abierto/.test(chat),
  );
  check(
    "la sala hace lo mismo",
    /errorCodigo/.test(sala) &&
      /errorCodigo\s*\?\s*\{\s*content:\s*"",\s*cutIndex:\s*0/.test(sala),
  );
  check(
    "y la sala tambien comprueba que el bloque este cerrado",
    /!info\.abierto/.test(sala),
  );
}

// ===================================================================
console.log("\n=== E62.5: no hay bucle de pulsaciones ===\n");
// ===================================================================
{
  const chat = textoDe(src, "continuarEnChat");
  const sala = textoDe(src, "continuarEnSala");

  check(
    "si el modelo no devuelve el bloque corregido, se avisa",
    /continue_fix_failed/.test(chat),
  );
  check(
    "y el mensaje deja de estar marcado como incompleto (el boton desaparece)",
    /mensaje\.truncated = false;[\s\S]{0,400}continue_fix_failed/.test(chat) ||
      /continue_fix_failed[\s\S]{0,700}mensaje\.truncated = false;/.test(chat),
  );
  check(
    "y los recursos del streaming se limpian (el chat no se queda 'respondiendo')",
    /cleanupStreamResources/.test(chat),
  );
  check(
    "el repintado del mensaje es DESPUES de limpiar (si no, no se ve)",
    chat.indexOf("cleanupStreamResources") <
      chat.indexOf("actualizarMensajeEnDOM(chat, mensaje)"),
  );
  // E62: si el codigo SIGUE roto despues de corregirlo, el boton no vuelve.
  check(
    "si el codigo corregido sigue roto, no se vuelve a ofrecer 'Continuar'",
    /continue_fix_still_broken/.test(chat),
  );
  check(
    "y se revisa el codigo en segundo plano (no bloquea el hilo principal)",
    /aplicarAnalisisSintaxis\(chat, mensaje, sustituido\)[\s\S]{0,120}?\.then\(/.test(
      chat,
    ),
  );
  check(
    "la sala tambien avisa si el codigo sigue roto",
    /continue_fix_still_broken/.test(sala),
  );
  check(
    "y la sala revisa el codigo en segundo plano",
    /aplicarAnalisisSintaxis\(chat, mensaje\)[\s\S]{0,120}?\.then\(/.test(sala),
  );
  // E62: si el modelo se corta MIENTRAS corrige, el estado lo manda la
  // correccion (no "se corto a mitad"): si no, el boton vuelve a aparecer y
  // el usuario vuelve a pulsarlo.
  check(
    "en la sala, un corte durante la correccion no vuelve a marcar el mensaje",
    /if \(res\.truncated && !errorCodigo\)/.test(sala),
  );
  check(
    "y la valla abierta no vuelve a marcarlo tampoco",
    /if \(!errorCodigo\)[\s\S]{0,200}analizarVallas/.test(sala),
  );
  // E62: el limite de intentos. Sin el, el usuario tendria que pulsar
  // "Continuar" una y otra vez sin resultado.
  check(
    "el chat no pide una correccion mas de dos veces",
    /correccionesIntentadas[\s\S]{0,80}?intentos < 2/.test(chat),
  );
  check(
    "y la sala tampoco",
    /correccionesIntentadas[\s\S]{0,80}?intentos < 2/.test(sala),
  );
}

// ===================================================================
console.log("\n=== E62.6: las claves de traduccion existen ===\n");
// ===================================================================
{
  const langDir = path.join(REPO, "lang");
  const ficheros = fs
    .readdirSync(langDir)
    .filter((f) => f.endsWith(".json") && f !== "index.json");
  const faltan = [];
  for (const f of ficheros) {
    const datos = JSON.parse(fs.readFileSync(path.join(langDir, f), "utf8"));
    for (const clave of [
      "continue_instruction_fix_code",
      "continue_fix_failed",
      "continue_fix_still_broken",
    ]) {
      if (!datos?.chat?.[clave]) faltan.push(`${f}: chat.${clave}`);
    }
  }
  check(
    `las claves existen en los ${ficheros.length} idiomas`,
    faltan.length === 0,
    faltan.slice(0, 4).join(", "),
  );
}

console.log(`\nRESULTADO: ${passed} pruebas correctas, ${failed} fallidas`);
process.exit(failed === 0 ? 0 : 1);

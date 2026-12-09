/**
 * E72: los tres bugs de la ronda de QA del 09/12/2026 (con modelos SOLO
 * en la nube).
 *
 * QUE COMPRUEBA Y POR QUE:
 *
 *   1. LA RESPUESTA VACIA (solo razonamiento). El modelo se gasto todo el
 *      presupuesto pensando (68 652 caracteres de razonamiento) y no
 *      dejo respuesta. Antes el mensaje se quedaba con `truncated: false`:
 *      sin boton "Continuar" y sin forma de pedir la respuesta. Y el
 *      razonamiento se copiaba al CONTENIDO (68 000 caracteres donde el
 *      usuario esperaba la respuesta), asi que el bloque de codigo que el
 *      modelo deliveria no aparecia por ningun lado.
 *
 *   2. EL COMENTARIO DE BLOQUE ABIERTO EN LA SALA. La sala va por otro
 *      camino (sin streaming), asi que el cierre automatico no se
 *      aplicaba: el prefill de la continuacion terminaba dentro del
 *      comentario y el modelo se ponia a repetir la estructura ("──
 *      Entrada ─" x13) una y otra vez.
 *
 *   3. UNA RESPUESTA DEGENERADA NO SE AUTO-CONTINUA. Degenerarse no es
 *      "quedarse sin presupuesto": es que el modelo esta en mal estado.
 *      Antes se marcaba como "length" y la app la continuaba sola (hasta
 *      3 veces), y cada continuacion degeneraba otra vez.
 */
"use strict";

const fs = require("fs");
const path = require("path");

const {
  crearApp,
  crearDom,
  crearTraductor,
  extraerMetodo,
  montarConDependencias,
} = require("./qa_helpers.js");

const REPO = path.join(__dirname, "..", "..");

let pasadas = 0;
let fallidas = 0;
const detalle = [];

function check(nombre, cond, info = "") {
  if (cond) {
    pasadas++;
    console.log(`  ✅ ${nombre}${info ? " — " + info : ""}`);
  } else {
    fallidas++;
    detalle.push(`${nombre}${info ? " — " + info : ""}`);
    console.log(`  ❌ ${nombre}${info ? " — " + info : ""}`);
  }
}

console.log("=== E72: la ronda de QA del 09/12/2026 ===\n");

const app = crearApp({
  dom: crearDom(),
  stubs: { settings: {}, chats: [], t: crearTraductor() },
});
montarConDependencias(app, [
  "detectarComentarioAbierto",
  "cerrarComentarioAbiertoEnTexto",
]);

const fuente = fs.readFileSync(path.join(REPO, "msn-ai.js"), "utf8");

// ===================================================================
console.log("--- 1) la respuesta vacia (solo razonamiento) ---");
// ===================================================================

// 1a) El mensaje se marca como incompleto ANTES de lanzar el error: sin
// eso no hay boton "Continuar" y el usuario no puede pedir la respuesta.
{
  const m = extraerMetodo("sendToAI", fuente);
  check("el metodo sendToAI existe", !!m);
  if (m) {
    const trozo = m.cuerpo.slice(
      m.cuerpo.indexOf("devolvió respuesta vacía"),
      m.cuerpo.indexOf("devolvió respuesta vacía") + 2200,
    );
    check(
      "el mensaje se marca como truncado antes de lanzar el error",
      /truncated\s*=\s*true/.test(trozo),
    );
    check(
      "con su motivo propio (no se pierde el aviso)",
      /truncatedReason\s*=\s*"solo-razonamiento"/.test(trozo),
    );
    check(
      "y con un aviso para el usuario",
      /truncatedNotice/.test(trozo),
    );
  }
}

// 1b) El razonamiento NO se copia al contenido: se queda en el bloque
// plegable (donde el usuario lo vio crecer).
{
  const m = extraerMetodo("entregarRazonamientoComoRespuesta", fuente);
  check("el metodo entregarRazonamientoComoRespuesta existe", !!m);
  if (m) {
    check(
      "el razonamiento NO se copia al contenido",
      !/aiMessage\.content\s*=\s*parcial\s*\|\|\s*razonamiento/.test(
        m.cuerpo,
      ),
    );
    check(
      "el contenido solo se rellena si hay respuesta",
      /if \(parcial\)\s*\{[\s\S]{0,200}aiMessage\.content\s*=\s*parcial/.test(
        m.cuerpo,
      ),
    );
    check(
      "el razonamiento se conserva en su bloque (no se vacia)",
      !/aiMessage\.thinking\s*=\s*""/.test(m.cuerpo),
    );
    check(
      "el mensaje se marca como incompleto",
      /aiMessage\.truncated\s*=\s*true/.test(m.cuerpo),
    );
  }
}

// ===================================================================
console.log("\n--- 2) el comentario se cierra TAMBIEN en la sala ---");
// ===================================================================
{
  const m = extraerMetodo("sendToAIWithoutStreaming", fuente);
  check("el metodo sendToAIWithoutStreaming existe", !!m);
  if (m) {
    check(
      "la sala cierra el comentario abierto (este camino va SIN streaming)",
      /cerrarComentarioAbiertoEnTexto/.test(m.cuerpo),
    );
  }
  // Y el camino del streaming.
  const s = extraerMetodo("sendToAI", fuente);
  check(
    "el camino del streaming tambien lo cierra",
    !!s && /cerrarComentarioAbiertoEnTexto/.test(s.cuerpo),
  );
}

// ===================================================================
console.log("\n--- 3) una respuesta degenerada NO se auto-continua ---");
// ===================================================================
{
  const m = extractorSinFallo("sendToAIWithoutStreaming", fuente);
  check("el metodo sendToAIWithoutStreaming existe", !!m);
  if (m) {
    const posDegenerada = m.cuerpo.indexOf("la respuesta estaba degenerada");
    const posLength = m.cuerpo.indexOf(
      "la respuesta sigue cortada por el limite de generacion",
    );
    check("los dos casos estan", posDegenerada > 0 && posLength > 0);
    check(
      "el caso DEGENERADA se comprueba ANTES que el corte por presupuesto",
      posDegenerada > 0 && posLength > 0 && posDegenerada < posLength,
      `degenerada en ${posDegenerada}, length en ${posLength}`,
    );
    check(
      "el caso degenerado se marca con su propio motivo",
      /truncatedReason:\s*"repetition"/.test(m.cuerpo),
    );
  }
  // Y el auto-continuar solo acepta "length".
  const a = extraerMetodo("autoContinuarSiProcede", fuente);
  check("el metodo autoContinuarSiProcede existe", !!a);
  if (a) {
    check(
      "el auto-continuar solo actua con el motivo 'length'",
      /truncatedReason\s*!==\s*"length"/.test(a.cuerpo),
    );
    check(
      "el motivo 'repetition' NO se auto-continua",
      !/truncatedReason\s*!==\s*"repetition"/.test(a.cuerpo),
    );
  }
}

// ===================================================================
console.log("\n--- 4) la traduccion del aviso ---");
// ===================================================================
{
  const langDir = path.join(REPO, "lang");
  const ficheros = fs
    .readdirSync(langDir)
    .filter((f) => f.endsWith(".json") && f !== "index.json");
  let todosOk = true;
  for (const f of ficheros) {
    const datos = JSON.parse(fs.readFileSync(path.join(langDir, f), "utf8"));
    const texto = datos.chat && datos.chat.reasoning_only_answer;
    if (typeof texto !== "string" || !texto.includes("{model}")) {
      todosOk = false;
      console.log(`     ❌ ${f}`);
    }
  }
  check(
    "el aviso de 'solo razonamiento' existe en los 22 idiomas",
    todosOk,
  );
  // Y que no diga "Esto es lo que genero" (ya no se copia al contenido).
  const es = JSON.parse(
    fs.readFileSync(path.join(langDir, "es.json"), "utf8"),
  );
  check(
    "el aviso ya no dice 'Esto es lo que generó'",
    !es.chat.reasoning_only_answer.includes("Esto es lo que"),
    es.chat.reasoning_only_answer.slice(0, 60),
  );
}

console.log("\n" + "=".repeat(60));
if (fallidas) {
  console.log(`❌ ${fallidas} comprobaciones fallidas:`);
  for (const d of detalle) console.log(`   - ${d}`);
  process.exit(1);
}
console.log(`✅ ${pasadas} comprobaciones OK`);
process.exit(0);

/**
 * Igual que `extraerMetodo`, pero no lanza si el metodo no existe.
 *
 * @param {string} nombre - Nombre del metodo
 * @param {string} src - El codigo fuente
 * @returns {object|null} El metodo o null
 */
function extractorSinFallo(nombre, src) {
  try {
    return extraerMetodo(nombre, src);
  } catch {
    return null;
  }
}

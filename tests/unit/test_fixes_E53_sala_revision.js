/**
 * E53.15: los fallos que se colaron en la Fase 3 (orden, debate, streaming).
 *
 * Son los problemas que encontró la revisión del código después de dar las
 * tres fases por buenas. Cada uno es un fallo REAL que se.notó en la app:
 *
 * 1. El slot del rate limiter se liberaba al PRIMER TOKEN (5,1 s) en vez de
 *    al final de la generación (24 s). Con eso, el carril local dejaba
 *    entrar a otro modelo mientras el primero seguía en RAM: en una sala de
 *    3 locales, los 3 se cargaban a la vez y la RAM se desbordaba.
 *
 * 2. El pintado del texto en vivo NO tenía throttle adaptativo: con una
 *    respuesta larga el markdown tardaba 192 ms y la app se congelaba (el
 *    bug que E45 ya arregló en el chat individual).
 *
 * 3. El techo de presupuesto se calculaba con el contexto por defecto
 *    (32 768) mientras el contexto enviado en la nube es 131 072: el modelo
 *    se cortaba antes de tiempo.
 *
 * 4. Al cancelar, el hueco reservado se quedaba huérfano ("esta pensando…"
 *    para siempre) y el razonamiento ya pagado se perdía.
 *
 * 5. El razonamiento se perdía cuando el turno acababa en error.
 *
 * 6. El hueco reservado se GUARDABA con los chats: al recargar, un
 *    participante se quedaba pensando para siempre.
 */
const fs = require("fs");
const path = require("path");

const REPO = path.join(__dirname, "..", "..");
const src = fs.readFileSync(path.join(REPO, "msn-ai.js"), "utf8");

let passed = 0;
let failed = 0;
function check(nombre, cond, detalle = "") {
  if (cond) {
    passed++;
    console.log(`  ✅ ${nombre}${detalle ? ` — ${detalle}` : ""}`);
  } else {
    failed++;
    console.log(`  ❌ ${nombre}${detalle ? ` — ${detalle}` : ""}`);
  }
}

/**
 * Corta el codigo de una funcion por su nombre de prototipo.
 *
 * E81: la ventana tiene que ser SUFICIENTE para llegar al final de la
 * funcion. Con una ventana fija (40 000 chars) el patron que se busca se
 * queda fuera en cuanto la funcion crece un poco, y la prueba falla sin que
 * haya pasado nada (medido el 12/12/2026: al anadir el aviso de
 * "continuacion sin razonamiento" la funcion paso de 39 663 a 40 359
 * caracteres antes del punto que se comprueba).
 *
 * Si no se dice el tamano, se corta hasta el FIN de la funcion (la siguiente
 * definicion de `MSNAI.prototype.`).
 */
function bloque(nombre, desde = "MSNAI.prototype.", largo = 0) {
  const i = src.indexOf(desde + nombre);
  if (i < 0) return "";
  if (largo > 0) return src.slice(i, i + largo);
  const fin = src.indexOf("\nMSNAI.prototype.", i + desde.length + nombre.length);
  return fin < 0 ? src.slice(i) : src.slice(i, fin);
}

/** Corta el codigo de una funcion cuyo prototipo esta partido en lineas. */
function bloqueFlexible(marcador, largo = 4000) {
  const i = src.indexOf(marcador);
  if (i < 0) return "";
  return src.slice(i, i + largo);
}

// ===================================================================
console.log("\n=== E53.15.1: el slot del limiter se aguanta hasta el final ===\n");
// ===================================================================
{
  const sala = bloque("sendToAIWithoutStreaming = async function");
  check(
    "la sala LEE el cuerpo dentro de la funcion del limiter",
    // Si se leyera FUERA, la plaza se liberaria al resolver el fetch (al
    // primer token) y el carril local dejaria entrar a otro modelo.
    /cuerpoRespuesta = await this\.readExpertRoomStream\(/.test(sala),
  );
  check(
    "la lectura ocurre ANTES de devolver la respuesta (dentro del slot)",
    (() => {
      const i = sala.indexOf("cuerpoRespuesta = await this.readExpertRoomStream(");
      const j = sala.indexOf("return respuesta;", i);
      return i > 0 && j > i;
    })(),
  );
  check(
    "el cuerpo se reinicia en cada intento (un reintento no hereda el anterior)",
    /cuerpoRespuesta = null;[\s\S]{0,400}?this\.noteLocalRequestDispatch/.test(sala),
  );
}

// ===================================================================
console.log("\n=== E53.15.2: el pintado en vivo no congela la app ===\n");
// ===================================================================
{
  const sala = bloque("sendToAIWithoutStreaming = async function");
  check(
    "el pintado tiene throttle ADAPTATIVO (como el chat individual, E45)",
    /throttle = Math\.max\(\s*50,/.test(src) && /costeRender/.test(src),
  );
  check(
    "el throttle se guarda por hueco (cada participante va a su ritmo)",
    /estado\.ultimoPintado/.test(src),
  );
  check(
    "el coste del render se mide (para poder adaptarlo)",
    /estado\.costeRender = performance\.now\(\) - inicio/.test(src),
  );
  void sala;
}

// ===================================================================
console.log("\n=== E53.15.3: el techo usa el contexto que se ENVIA ===\n");
// ===================================================================
{
  const techo = bloqueFlexible("MSNAI.prototype.getBudgetCeiling = function", 4000);
  check(
    "getBudgetCeiling acepta el contexto efectivo",
    /getBudgetCeiling = function \([\s\S]{0,300}?contextoEfectivo = 0/.test(techo),
  );
  check(
    "y lo usa cuando se le pasa",
    /const ctx =\s*contextoEfectivo > 0\s*\?\s*contextoEfectivo/.test(techo),
  );
  const sala = bloque("sendToAIWithoutStreaming = async function");
  check(
    "la sala se lo pasa (sino, en la nube el techo se queda en 32 768)",
    (sala.match(/getBudgetCeiling\([\s\S]{0,250}?effectiveCtx/g) || []).length >= 2,
    `${(sala.match(/getBudgetCeiling\([\s\S]{0,250}?effectiveCtx/g) || []).length} llamadas`,
  );
}

// ===================================================================
console.log("\n=== E53.15.4: al cancelar no se pierde el trabajo ===\n");
// ===================================================================
{
  check(
    "al cancelar se conserva el TEXTO parcial",
    /streamingContent \|\| ""/.test(src),
  );
  check(
    "al cancelar se conserva el RAZONAMIENTO parcial",
    /streamingThinking \|\| ""/.test(src),
  );
  check(
    "y si no habia nada escrito, el marcador se retira (no queda huerfano)",
    /chat\.messages\.splice\(indiceHueco, 1\)/.test(src),
  );
}

// ===================================================================
console.log("\n=== E53.15.5: el razonamiento no se pierde al acabar en error ===\n");
// ===================================================================
{
  check(
    "el stream interrumpido adjunta lo que se leyo al error",
    /errorLector\.thinking = razonamiento/.test(src),
  );
  check(
    "la sala usa el razonamiento del error",
    /error\.thinking \|\|/.test(src),
  );
  check(
    "el mensaje de error lo lleva (en su campo propio)",
    /errorMsg\.thinking = razonamientoDelError/.test(src),
  );
  check(
    "el chat individual tambien lo conserva",
    /emptyError\.thinking = accumulatedThinking/.test(src),
  );
}

// ===================================================================
console.log("\n=== E53.15.6: el hueco reservado no se guarda ===\n");
// ===================================================================
{
  check(
    "hay una lista de chats SIN los marcadores de hueco",
    /chatsParaGuardar\(\)/.test(src),
  );
  check(
    "el navegador guarda esa lista (no la entera)",
    /JSON\.stringify\(this\.chatsParaGuardar\(\)\)/.test(src),
  );
  check(
    "y el disco tambien",
    /chats: this\.chatsParaGuardar\(\),/.test(src),
  );
  check(
    "el hueco se quita del guardado (no se queda pensando para siempre)",
    /messages: chat\.messages\.filter\(\(m\) => !\(m && m\.isPendingSlot\)\)/.test(
      src,
    ),
  );
}

// ===================================================================
console.log(`\n✅ E53.15: ${passed} correctas, ${failed} fallidas\n`);
// ===================================================================
if (failed > 0) process.exit(1);

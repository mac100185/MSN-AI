/**
 * E53.17: los fallos que reporto la QA el 02/12/2026.
 *
 * Los logs y los chats de las pruebas de QA evidenciaron:
 *
 *   1. "Con este modelo esto puede tardar unos 13 minutos. Puedes detenerlo
 *      con el boton rojo" queda PEGADO en los chats.
 *      -> El aviso lo pone `sendToAI` y solo lo quitaba `sendMessage` (y
 *         solo si el turno no fallaba): con un reintento, se quedaba.
 *
 *   2. "El boton continuar no funciona... el mensaje recursivo: 'Respuesta
 *      incompleta: el modelo agoto el limite de generacion'" y "se queda
 *      congelado" (31 peticiones identicas en el HAR).
 *      -> El reintento sin razonamiento no comprobaba si habia servido, y
 *         la app no learnia que el modelo se come el presupuesto.
 *
 *   3. "Durante la generacion aparece un boton azul llamado 'Copiar al
 *      chat'".
 *      -> El modal del prompt generado se quedaba abierto encima del chat.
 *
 *   4. "Las barras de desplazamiento de los objetos internos dejan de
 *      funcionar" durante la continuacion.
 *      -> El repintado en vivo actualizaba SIEMPRE el ultimo mensaje (no
 *         el que se continua) y el scroll de los bloques se guardaba por
 *         indice (se desplazaba al anadir un bloque).
 */
const fs = require("fs");
const { textoDe, textoDeClase } = require("./extraer_metodo");
const path = require("path");

const REPO = path.join(__dirname, "..", "..");
const src = fs.readFileSync(path.join(REPO, "msn-ai.js"), "utf8");
const html = fs.readFileSync(path.join(REPO, "msn-ai.html"), "utf8");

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

// ===================================================================
console.log("\n=== E53.17.1: el aviso de espera no queda pegado ===\n");
// ===================================================================
{
  const enviar = textoDeClase(src, "sendToAI");
  check(
    "sendToAI limpia SU PROPIO aviso al terminar (en su finally)",
    /setStatusNotice\(chat, turno\.aiMessage, ""\)/.test(enviar),
  );
  check(
    "y lo hace siempre que el aviso estaba puesto",
    /turno\.aiMessage\.statusNotice/.test(enviar),
  );
  check(
    "el aviso se pone con la espera estimada",
    // E66: el texto del aviso lo compone el helper `getAvisoDeEspera` (que
    // calcula el tiempo con lo que el modelo REALMENTE entrega). Lo que se
    // comprueba aqui es que sendToAI lo llama y lo pone en el mensaje.
    /getAvisoDeEspera\(/.test(enviar) &&
      /setStatusNotice\(chat, turno\.aiMessage, texto\)/.test(enviar),
  );
}

// ===================================================================
console.log("\n=== E53.17.2: la continuacion no se cuelga en bucle ===\n");
// ===================================================================
{
  const continuar = textoDe(src, "continuarEnChat");
  check(
    "si el reintento SIN razonamiento tampoco trae texto, se PARA",
    /ni con razonamiento ni sin el/.test(continuar),
  );
  check(
    "y se avisa al usuario (no se queda en silencio)",
    /chat\.continue_no_text/.test(continuar),
  );
  check(
    "el mensaje vuelve a quedar marcado como incompleto",
    /mensaje\.truncated = true/.test(continuar),
  );
  check(
    "la continuacion registra que el modelo se come el presupuesto",
    // Sin esto, el modelo razonaba en cada pulsacion y la app no aprendia.
    /noteReasoningBudgetEater/.test(continuar),
  );
  check(
    "el fallo del reintento no se propaga a medias",
    /errorReintento = error/.test(continuar),
  );
}

// ===================================================================
console.log("\n=== E53.17.3: el boton 'Copiar al Chat' no tapa el chat ===\n");
// ===================================================================
{
  const enviar = textoDeClase(src, "sendMessage");
  check(
    "al enviar un mensaje se cierra el modal del prompt generado",
    /prompt-result-modal/.test(enviar) &&
      /style\.display = "none"/.test(enviar),
  );
  check(
    "el boton 'Copiar al Chat' es el del modal del prompt (no del chat)",
    html.includes("copyMarkdownButton"),
  );
}

// ===================================================================
console.log("\n=== E53.17.4: la continuacion se pinta en SU mensaje ===\n");
// ===================================================================
{
  check(
    "hay un metodo que localiza el mensaje que se esta escribiendo",
    /getMensajeEnEscritura\(chat\) \{/.test(src),
  );
  check(
    "el repintado lo usa (no siempre el ultimo)",
    /const indiceObjetivo = this\.getMensajeEnEscritura\(chat\)/.test(src),
  );
  check(
    "la continuacion apunta a su mensaje",
    /this\.mensajeEnEscritura\[chat\.id\] = mensaje/.test(src),
  );
  check(
    "y el estado se suelta al terminar el turno",
    /delete this\.mensajeEnEscritura\[chatId\]/.test(src),
  );
}

// ===================================================================
console.log("\n=== E53.17.5: el scroll interno se conserva ===\n");
// ===================================================================
{
  check(
    "el scroll se guarda POR CONTENIDO del bloque (no por indice)",
    /claveBloqueCodigo\(pre, indice\) \{/.test(src) &&
      /scrollsBloques\.set\(clave/.test(src),
  );
  check(
    "y se restaura por la misma clave",
    /scrollsBloques\.get\(clave\)/.test(src),
  );
}

// ===================================================================
console.log("\n=== E53.17.6: la nube usa el contexto del PROVEEDOR ===\n");
// ===================================================================
{
  check(
    "hay un metodo con el contexto del proveedor",
    /getContextoNube\(model\) \{/.test(src),
  );
  check(
    "el chat individual lo usa en la nube",
    /this\.isCloudModel\(chat\.model\)[\s\S]{0,200}?this\.getContextoNube\(chat\.model\)/.test(
      src,
    ),
  );
  check(
    "el prefill de la continuacion tambien (si no, se recorta)",
    /getContinuationTailChars = function[\s\S]{0,1200}?getContextoNube/.test(
      src,
    ),
  );
  check(
    "y la sala usa el mismo criterio (coherencia)",
    /getRoomDebateContextSize\(chat, model\) \{[\s\S]{0,900}?getContextoNube/.test(
      src,
    ),
  );
  check(
    "el tope es generoso pero no infinito",
    /topeNube = 131072/.test(src),
  );
}

// ===================================================================
console.log(`\n✅ E53.17: ${passed} correctas, ${failed} fallidas\n`);
// ===================================================================
if (failed > 0) process.exit(1);

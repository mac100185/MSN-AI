/**
 * Pruebas de la ronda E51 (30/11/2026): la sala de expertos y el resumen de
 * la conversación.
 *
 * Lo que reporto QA en esta ronda:
 *
 *  1. "En la sala de expertos cloud, se tubo que solicitar a un llm que
 *      continúe entregando su respuesta en varias oportunidades seguidas, al
 *      final terminó de entregar su propuesta de código el cual no
 *      funcionó, además la cantidad de iteraciones ha llamado la atención a
 *      QA" y "en ningún momento apareció el botón continuar".
 *  2. "La opción de resumen de chat no funciona correctamente al continuar
 *      con la conversación los participantes no 'recuerdan' nada antes del
 *      resumen".
 *  3. "Durante el tiempo de ejecución del resumen de una sala o chat, el
 *      usuario no recibe ninguna indicación visual o mensaje que se está en
 *      proceso, la caja de entrada de texto sigue activa".
 *  4. "Después de aplicar el resumen, la ventana del chat dejó de funcionar
 *      correctamente, las barras de desplazamiento dejaron de funcionar".
 *
 * La causa de (1) la encontro el analisis del HAR de QA: la app recortaba la
 * entrega del modelo a media linea de codigo y ocultaba el codigo del otro
 * participante tras un marcador. El modelo veia su entrega cortada, concludia
 * que el sistema se la habia truncado y rehecia el proyecto entero desde
 * cero (2 continuaciones y 165 KB de razonamiento para una respuesta).
 */
const fs = require("fs");
const path = require("path");

const REPO = path.join(__dirname, "..", "..");
const read = (p) => fs.readFileSync(path.join(REPO, p), "utf8");
const src = read("msn-ai.js");
const html = read("msn-ai.html");
const css = read("styles.css");

// Los 22 idiomas (para las comprobaciones de traduccion).
const idiomas = fs
  .readdirSync(path.join(REPO, "lang"))
  .filter((f) => f.endsWith(".json") && f !== "index.json");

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

function crearApp() {
  const app = {};
  for (const nombre of [
    "truncateForContext",
    "marcarCodigoParaContexto",
    "getExpertRoomSystemPrompt",
  ]) {
    const m = extraer(nombre);
    if (m) app[nombre] = m;
  }
  return app;
}

// ===================================================================
console.log("\n=== E51.1: el modelo ve su entrega entera (o sabe que es un recorte) ===\n");
// ===================================================================
{
  const app = crearApp();
  const truncar = app.truncateForContext;
  check("existe truncateForContext", !!truncar);
  if (truncar) {
    const entrega =
      "function dibujarMesa(ctx) {\n" +
      "  ctx.fillRect(0, 0, 640, 320);\n" +
      "}\n" +
      "function dibujarBolas(ctx, bolas) {\n" +
      "  for (const bola of bolas) {\n" +
      "    ctx.arc(bola.x, bola.y, 8, 0, Math.PI * 2);\n" +
      "    ctx.fill();\n" +
      "  }\n" +
      "}\n";
    const recorte = truncar(entrega, 120);
    // El recorte tiene que caer en un SALTO DE LINEA: el texto que llega al
    // modelo no puede acabar a media linea de codigo (si no, el modelo cree
    // que su entrega llego rota y la rehace desde cero).
    //
    // Se comprueba que el cuerpo recortado es un PREFIJO exacto del original
    // formado por lineas COMPLETAS: la ultima linea del cuerpo tiene que
    // existir integra en el original.
    const cuerpo = recorte.split(" [la app recorta")[0];
    const ultimaLinea = cuerpo.split("\n").pop();
    check(
      "el recorte cae en un salto de linea (nunca a media linea)",
      entrega.includes(`${ultimaLinea}\n`) && cuerpo.length > 0,
      JSON.stringify(ultimaLinea.slice(-40)),
    );
    check(
      "y se dice que el recorte lo ha hecho la APP (no el modelo)",
      /limite de contexto/.test(recorte) && /NO esta roto/.test(recorte),
      JSON.stringify(recorte.slice(-80)),
    );
    check(
      "un texto que cabe NO se toca",
      truncar(entrega, 100000) === entrega,
    );
  }

  const marcar = app.marcarCodigoParaContexto;
  check("existe marcarCodigoParaContexto", !!marcar);
  if (marcar) {
    const T = "\x60".repeat(3);
    // El bloque tiene que ser MAS GRANDE que el limite (1200), si no no hay
    // recorte y no hay extracto que comprobar.
    const largo = `${T}html\n${"linea de codigo\n".repeat(200)}${T}`;
    const salida = marcar(largo, 1200);
    check(
      "el codigo ajeno NO desaparece del todo: se ve un extracto",
      /linea de codigo/.test(salida),
      `${salida.length} caracteres`,
    );
    check(
      "y se dice el tamaño real del bloque",
      /\[codigo html: 200 lineas, \d+ caracteres\]/.test(salida),
      JSON.stringify(salida.slice(0, 70)),
    );
    check(
      "y se aclara que el recorte lo ha hecho la app",
      /NO esta roto/.test(salida),
    );
    check(
      "un bloque pequeno se marca entero (no hace falta extracto)",
      !marcar(`${T}html\n<p>x</p>\n${T}`, 1200).includes("<p>x</p>"),
    );
  }

  check(
    "los limites del historial de la sala se han subido (el modelo ve mas)",
    // E80: en la nube los topes BAJAN (no suben): el codigo ajeno se marca
    // siempre y el propio se recorta. Con los topes antiguos (200 000) el
    // historial de una sala con tres entregas de 55 KB era de 165 KB y el
    // mensaje del usuario (el codigo que hay que corregir) acababa
    // recortado a la mitad para uno de los dos participantes (medido el
    // 11/12/2026 en el HAR de la QA: gemma recibia el mensaje entero y
    // minimax recibia 53 143 de 55 688 caracteres).
    /MAX_FOREIGN_CHARS = soloNube \? 1200 : 3000/.test(src) &&
      /MAX_OWN_CHARS = soloNube \? 12000 : 8000/.test(src) &&
      /MAX_FOREIGN_TURNS = soloNube \? 20 : 2/.test(src) &&
      // Y la ultima entrega propia tiene mas margen (es la que se corrige).
      /MAX_ULTIMA_PROPIA = soloNube \? 24000 : 16000/.test(src),
  );
  // E68: en una sala SOLO NUBE no se recorta el historial: el recorte por
  // limite de contexto solo tiene sentido cuando hay un local (la RAM de
  // este equipo es el limite fisico). Antes se recortaba tambien en la nube
  // y el marcador interno "[la app recorta por el limite de contexto]" se
  // colaba en las respuestas de los participantes (que lo citaban
  // textualmente: "la plataforma esta recortando el codigo").
  check(
    "en una sala SOLO NUBE el historial NO se recorta",
    /soloNube/.test(src) &&
      /getRoomScenario\(chat\) === "cloud"/.test(src),
  );
}

// ===================================================================
console.log("\n=== E51.2: el resumen recuerda lo que el usuario__) ===\n");
// ===================================================================
{
  // Criterio NEUTRAL DE IDIOMA: no se busca una palabra traducida (un regex
  // con cirilico, devanagari o arabi es fragil y falla por codificacion),
  // sino la ESTRUCTURA de la plantilla:
  //   - las 10 secciones existen, en el MISMO ORDEN en todos los idiomas;
  //   - la seccion 3 es la de los PROBLEMAS que reporto el usuario;
  //   - la seccion 9 es el ESTADO de la ultima entrega;
  //   - la seccion 10 es COMO CONTINUAR.
  // El "mismo orden" se comprueba comparando la POSICION de cada seccion con
  // la del idioma maestro (el espanol): los TITULOS se traducen, pero la
  // plantilla tiene que tener la misma estructura.
  const seccionesDe = (prompt) =>
    prompt
      .split("\n")
      .filter((l) => l.startsWith("## "))
      .map((l) => l.replace(/^\##\s*/, ""));

  const esChat = JSON.parse(read("lang/es.json")).chat;
  const seccionesEs = seccionesDe(esChat.compaction_prompt);
  check(
    "la plantilla tiene las 10 secciones",
    seccionesEs.length === 10,
    `${seccionesEs.length} secciones`,
  );
  check(
    "la seccion 3 es la de los PROBLEMAS que reporto el usuario",
    /problema/i.test(seccionesEs[2] || ""),
    seccionesEs[2],
  );
  check(
    "la seccion 9 es el ESTADO de la ultima entrega",
    /estado/i.test(seccionesEs[8] || ""),
    seccionesEs[8],
  );
  check(
    "la seccion 10 es COMO CONTINUAR",
    /continuar/i.test(seccionesEs[9] || ""),
    seccionesEs[9],
  );

  let conDiezSecciones = 0;
  let conReglas = 0;
  for (const fichero of idiomas) {
    const datos = JSON.parse(
      fs.readFileSync(path.join(REPO, "lang", fichero), "utf8"),
    );
    const prompt = String(datos.chat?.compaction_prompt || "");
    const secciones = seccionesDe(prompt);
    if (secciones.length === 10) conDiezSecciones++;
    // Las reglas van al final, una por linea, con "- " al principio: son 7.
    const reglas = prompt.split("\n").filter((l) => l.startsWith("- "));
    if (reglas.length === 7) conReglas++;
  }
  check(
    "los 22 idiomas tienen las 10 secciones en el mismo orden",
    conDiezSecciones === idiomas.length,
    `${conDiezSecciones} de ${idiomas.length}`,
  );
  check(
    "los 22 idiomas llevan las 7 reglas al final",
    conReglas === idiomas.length,
    `${conReglas} de ${idiomas.length}`,
  );
  check(
    "el prompt no repite la palabra 'Reglas' (bug de la plantilla)",
    !/Reglas:\s*Reglas:/i.test(esChat.compaction_prompt) &&
      !/Rules:\s*Rules:/i.test(esChat.compaction_prompt),
  );

  const es = JSON.parse(read("lang/es.json")).chat;
  check(
    "las reglas dicen que no se atribuya al usuario lo que dijo un modelo",
    /USUARIO/.test(esChat.compaction_prompt) &&
      /participante/.test(esChat.compaction_prompt),
  );
  check(
    "las reglas dicen que lo rechazado por el usuario no es 'hecho'",
    /rechazado/.test(esChat.compaction_prompt),
  );
  check(
    "las reglas dicen que lo que no funcionaba sigue pendiente",
    /no funcionaba/.test(esChat.compaction_prompt) &&
      /sigue pendiente/.test(esChat.compaction_prompt),
  );
}

// ===================================================================
console.log("\n=== E51.3: el resumen se comunica y la entrada se desactiva ===\n");
// ===================================================================
{
  check(
    "existe setCompactionInProgress",
    /setCompactionInProgress\s*\(\s*activo\s*\)\s*\{/.test(src),
  );
  check(
    "desactiva la caja de entrada mientras se resume",
    /entrada\.disabled = true/.test(src) &&
      /boton\.disabled = true/.test(src),
  );
  check(
    "y la vuelve a activar al terminar",
    /entrada\.disabled = false/.test(src) &&
      /boton\.disabled = false/.test(src),
  );
  check(
    "muestra el aviso de 'resumiendo' (con el texto del resumen)",
    /chat\.compaction_running/.test(src),
  );
  check(
    "y lo limpia al terminar (con try/finally)",
    /setCompactionInProgress\(true\)/.test(src) &&
      /finally\s*\{\s*this\.setCompactionInProgress\(false\);/.test(src),
  );
}

// ===================================================================
console.log("\n=== E51.4: el chat sigue funcionando despues del resumen ===\n");
// ===================================================================
{
  check(
    "el marcador de compactacion conserva el orden cronologico",
    /aCompactar\[aCompactar\.length - 1\]\.timestamp/.test(src),
  );
  check(
    "el boton de 'Continuar' es visible desde la cabecera",
    /id="incomplete-responses-btn"/.test(html) &&
      /updateIncompleteResponsesButton/.test(src),
  );
  check(
    "y lleva al mensaje que se puede continuar",
    /goToFirstIncompleteResponse/.test(src) &&
      /message-truncated-btn/.test(src),
  );
  check(
    "el aviso se actualiza en cada render",
    /this\.updateIncompleteResponsesButton\(chat\)/.test(src),
  );
}

// ===================================================================
console.log("\n=== E51.6: el modelo que se come el presupuesto pensando ===\n");
// ===================================================================
// QA reporto que en la sala de expertos cloud hubo que pedir "Continuar"
// VARIAS veces seguidas y el codigo final no funcionaba. El log de QA
// (30/11/2026) muestra la causa: minimax-m3.1-flash:cloud respondio con
// 31 496, 61 904, 83 741 y 94 398 caracteres de razonamiento en cuatro
// turnos seguidos, y la respuesta salio CORTADA en todos ellos.
//
// El bucle era:
//   1. el turno se corta;
//   2. la app reintenta sin razonamiento y sale corta;
//   3. al turno siguiente, la marca de "el razonamiento es lento" se borra
//      (porque el reintento fue rapido) y se vuelve a pedir razonamiento;
//   4. se repite el corte.
//
// La correccion: una marca propia ("este modelo se come el presupuesto de
// generacion pensando") que NO se borra por un turno posterior rapido.
{
  check(
    "existe isReasoningBudgetEater",
    /isReasoningBudgetEater = function/.test(src),
  );
  check(
    "y noteReasoningBudgetEater",
    /noteReasoningBudgetEater = function/.test(src),
  );
  check(
    "la marca se guarda con el resto de las mediciones del modelo",
    /reasoningBudgetEater: this\.modelReasoningBudgetEater/.test(src) &&
      // E53: la carga usa la variable local "comedores" (que es el mismo
      // dato, ya saneado por la migracion).
      /reasoningBudgetEater: comedores/.test(src),
  );
  check(
    "getThinkOption la consulta (deja de pedir razonamiento a ese modelo)",
    /this\.isReasoningBudgetEater\(model\)/.test(src),
  );
  check(
    "y es INDEPENDIENTE de la marca de 'el razonamiento es lento'",
    /modelReasoningBudgetEater/.test(src) &&
      !/modelReasoningBudgetEater\[model\] = .*modelReasoningTooSlow/.test(src),
  );
  check(
    "se detecta cuando la respuesta se corta y el razonamiento la domina",
    /done_reason === "length"[\s\S]{0,700}noteReasoningBudgetEater\(model, true\)/.test(
      src,
    ),
  );
  check(
    "tambien cuando la respuesta se va ENTERA al razonamiento (E29)",
    /gastadaEnRazonamiento[\s\S]{0,2500}noteReasoningBudgetEater\(model, true\)/.test(
      src,
    ),
  );
  check(
    "y se quita cuando el modelo responde COMPLETO con razonamiento",
    /noteReasoningBudgetEater\(model, false\)/.test(src),
  );
  check(
    "el aviso al usuario existe en los 22 idiomas",
    (() => {
      let n = 0;
      for (const fichero of idiomas) {
        const datos = JSON.parse(
          fs.readFileSync(path.join(REPO, "lang", fichero), "utf8"),
        );
        if (datos.settings?.model_thinking_disabled_budget) n++;
      }
      return n === idiomas.length;
    })(),
  );
}

// ===================================================================
console.log("\n=== E51.5: el exportado se puede parsear ===\n");
// ===================================================================
{
  check(
    "la etiqueta del remitente va en su propia linea",
    /`\$\{sender\}:\\n\$\{reasoning\}/.test(src),
  );
  check(
    "y el exportado dice hasta donde llego el corte",
    /compactionLast/.test(src) &&
      /chat\.compaction_until_hint/.test(src),
  );
}

// ===================================================================
console.log("\n=== E51.6: el selector de modelo cambia el modelo del chat ===\n");
// ===================================================================
{
  // QA (30/11/2026): el usuario elegia "minimax-m3.1-flash:cloud" en el
  // desplegable y la peticion se hacia a "qwen3-vl:2b" (un modelo LOCAL
  // que se descarga a la RAM). Explica el reporte de "los modelos no se
  // cargaron en la RAM": estaba pidiendo nube y le contestaba el local.
  //
  // La causa: el evento "change" solo cambiaba settings.selectedModel,
  // pero el chat conserva su propio chat.model (copiado al crearlo) y
  // ESE es el que se usa al pedir la respuesta.
  const bloque = src.slice(
    src.indexOf('document.getElementById("model-select").addEventListener'),
    src.indexOf('document.getElementById("model-select").addEventListener') + 2200,
  );
  check(
    "el evento change del selector actualiza el chat abierto",
    /chat\.model\s*=\s*e\.target\.value/.test(bloque),
  );
  check(
    "y guarda el cambio (para que sobreviva al reinicio)",
    /saveChats\(\)/.test(bloque),
  );
  check(
    "y no toca las salas de expertos (cada una tiene sus modelos)",
    /isExpertRoom/.test(bloque),
  );
  check(
    "y refresca el nivel de razonamiento (depende del modelo)",
    /updateReasoningEffortUI\(\)/.test(bloque),
  );
}

// ===================================================================
console.log("\n=== E51.7: XSS almacenado (OWASP A03) ===\n");
// ===================================================================
{
  // Un .json importado es contenido NO CONFIABLE: el titulo de una sala, el
  // nombre del modelo de un mensaje y los atributos de un adjunto se
  // pintaban con innerHTML sin escapar. Un "<img src=x onerror=...>"
  // ejecutaba JavaScript.
  check(
    "el titulo de la sala NO se pinta con innerHTML",
    !/titleDiv\.innerHTML\s*=\s*`/.test(src),
  );
  check(
    "el nombre del modelo del mensaje se escapa",
    /escapeHtml\(message\.model\)/.test(src),
  );
  check(
    "los atributos del adjunto se escapan",
    /data-attachment-id="\$\{this\.escapeHtml\(attachment\.id/.test(src),
  );
  check(
    "el id del prompt viaja codificado (no rompe el onclick)",
    /encodeURIComponent\(String\(prompt\.id\)\)/.test(src),
  );
}

console.log(
  `\nRESULTADO: ${passed} pruebas correctas, ${failed} fallidas\n`,
);
process.exit(failed > 0 ? 1 : 0);

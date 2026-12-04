/**
 * Pruebas de la ronda E33.
 *
 * E33 corrige lo que el usuario vio en las pruebas del 25/11:
 *
 *  1. El boton de nivel por participante NO aparecia en las salas de
 *     expertos: la barra derecha se alineaba con "float: right" y el "ul"
 *     era mas estrecho que sus tres botones, asi que el tercero se caia a la
 *     linea siguiente y quedaba fuera de la barra.
 *  2. En los chats individuales las respuestas se sobreescribian: el
 *     acumulador de texto era POR CHAT, asi que un segundo turno en el
 *     mismo chat vaciaba el buffer del primero y los dos textos se mezclaban.
 *  3. Una sala SOLO CLOUD no depende del hardware local, pero la app le
 *     aplicaba el plan de residencia local y le bajaba el carril local a 1
 *     (frenando los chats locales que estuvieran abiertos).
 *  4. El nivel de razonamiento no tenia efecto: la app mandaba un nivel
 *     ("low", "medium"...) a modelos que solo admiten encendido/apagado.
 *     Ollama NO da error: lo descarta en silencio y razona a tope, comiendose
 *     el presupuesto de generacion.
 *
 * Ejecutar con: node tests/unit/test_fixes_E33.js
 */
const fs = require("fs");
const path = require("path");

const REPO = path.join(__dirname, "..", "..");
const src = fs.readFileSync(path.join(REPO, "msn-ai.js"), "utf8");
const html = fs.readFileSync(path.join(REPO, "msn-ai.html"), "utf8");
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
  const idx = src.indexOf(`MSNAI.prototype.${name} = function`);
  const idxAsync = src.indexOf(`MSNAI.prototype.${name} = async function`);
  const i = idx === -1 ? idxAsync : idx;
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

// ===================================================================
console.log("\n=== E33.1: el boton de nivel por participante se ve ===\n");
// ===================================================================
{
  const derecha = html.match(/<ul class="chatnav" id="right">[\s\S]*?<\/ul>/);
  check("existe la barra derecha", !!derecha);
  const barra = derecha ? derecha[0] : "";

  check(
    "el boton de nivel esta en la barra derecha",
    barra.includes('id="reasoning-effort-room-btn"'),
  );

  // E33: con flex, el orden del DOM es el orden en pantalla. El boton de
  // nivel va ANTES del de limpiar en el DOM para quedar a su izquierda.
  const posBoton = barra.indexOf('id="reasoning-effort-room-btn"');
  const posLimpiar = barra.indexOf('id="clear-current-chat-btn"');
  check(
    "queda a la IZQUIERDA del boton de limpiar",
    posBoton !== -1 && posLimpiar !== -1 && posBoton < posLimpiar,
    `razonamiento en ${posBoton}, limpiar en ${posLimpiar}`,
  );

  // La causa: float con un "ul" mas estrecho que sus botones.
  check(
    "la barra ya no usa float (el boton se caia de linea)",
    !/\.chatnav#right > \.chat-nav-action\s*\{[^}]*float/.test(css),
  );
  check(
    "la barra es flex",
    /\.chatnav\s*\{[^}]*display:\s*flex/.test(css),
  );
  check(
    "y el boton no se encoge",
    /\.chatnav > \*\s*\{[^}]*flex:\s*0 0 auto/.test(css),
  );

  // Los ids duplicados (left/right existian dos veces) se renombraron.
  check(
    "no hay dos elementos con id 'right'",
    (html.match(/id="right"/g) || []).length === 1,
  );
  check(
    "no hay dos elementos con id 'left'",
    (html.match(/id="left"/g) || []).length === 1,
  );
  check(
    "la barra de iconos tiene su propio id",
    html.includes('id="iconbar-left"') && html.includes('id="iconbar-right"'),
  );
  check(
    "y el CSS lo usa",
    css.includes("#iconbar-left > .chataction") &&
      css.includes("#iconbar-right > .chataction"),
  );
}

// ===================================================================
console.log("\n=== E33.2: las respuestas no se sobreescriben ===\n");
// ===================================================================
{
  const sendToAI = extractMethod("sendToAI");
  check(
    "sendToAI recibe el turno",
    /sendToAI\(\s*[\s\S]*?turno\s*=\s*null/.test(sendToAI),
  );
  check(
    "el acumulado por chat NO se usa como acumulador del turno",
    !/this\.accumulatedResponses\[[^\]]+\] \+= token/.test(src),
  );
  check(
    "el buffer del turno se reinicia, no el del chat",
    /turno\.buffer = ""/.test(sendToAI),
  );
  check(
    "el contenido se escribe en el mensaje DEL TURNO",
    // E67: el contenido que se guarda es el texto del MODELO (sin las
    // estadisticas que la app anade al final), asi que la asignacion pasa
    // por textoDelModelo. Lo importante es que se escriba en el mensaje del
    // turno (no en el ultimo del chat).
    /turno\.aiMessage && turno\.buffer/.test(sendToAI) &&
      /turno\.aiMessage\.content = (this\.textoDelModelo\()?turno\.buffer/.test(
        sendToAI,
      ),
  );

  const sendMessage = extractMethod("sendMessage");
  check(
    "el turno tiene su propio acumulador y su mensaje",
    /const turno = \{ buffer: "", aiMessage \}/.test(sendMessage),
  );
  check(
    "onToken acumula en el turno, no en el chat",
    /turno\.buffer \+= token/.test(sendMessage),
  );
  check(
    "y el reintento reinicia el turno, no el chat",
    /turno\.buffer = ""/.test(sendMessage),
  );

  // selectChat ya no pisa el ultimo mensaje con el acumulado del chat.
  const selectChat = extractMethod("selectChat");
  check(
    "selectChat no sobrescribe el ultimo mensaje",
    !/lastMessage\.content = this\.accumulatedResponses/.test(selectChat),
  );

  // El contenido se media dos veces (bug E33): el perfil del modelo aprendia
  // respuestas el doble de largas.
  check(
    "el contenido NO se suma dos veces al medirlo",
    !/fullResponse \+= tokenContent;[\s\S]{0,400}fullResponse \+= tokenBatch/.test(
      src,
    ),
  );
}

// ===================================================================
console.log("\n=== E33.3: una sala solo cloud no depende del hardware local ===\n");
// ===================================================================
{
  const aplicar = extractFn("applyLocalConcurrency");
  check(
    "no toca el carril local si no hay modelos locales",
    /plan\.localModels\.length === 0/.test(aplicar) &&
      /return plan;/.test(aplicar.split("localModels.length === 0")[1] || ""),
  );
  check(
    "y lo explica por consola",
    /Sala solo en la nube/.test(aplicar),
  );
  check(
    "el ajuste del carril local va DESPUES de esa comprobacion",
    aplicar.indexOf("localModels.length === 0") <
      aplicar.indexOf("setLocalConcurrency"),
  );
}

// ===================================================================
console.log("\n=== E33.4: el nivel de razonamiento se ajusta al modelo ===\n");
// ===================================================================
{
  check(
    "se guarda el contrato de razonamiento por modelo",
    /this\.modelThinkingContract = \{\}/.test(src),
  );

  const fetchC = extractFn("fetchThinkingContract");
  check(
    "el contrato se lee de /api/show",
    fetchC.includes("/api/show"),
  );
  check(
    "y se guardan los valores y el valor por defecto",
    fetchC.includes("values: thinking.values") &&
      fetchC.includes("default: thinking.default"),
  );

  const niveles = extractFn("getNivelesAdm");
  check(
    "los niveles admitidos son los que el servidor anuncia",
    niveles.includes('typeof v === "string"'),
  );
  check(
    "si el modelo NO publica descriptor pero ya se ha preguntado, valen los niveles que el servidor acepta",
    /thinkingContractConsultado\(model\)/.test(niveles) &&
      /"low", "medium", "high", "max"/.test(niveles),
    "ValidateLegacyThinking de Ollama acepta low/medium/high/max sin metadatos",
  );
  check(
    "si aun no se ha preguntado, no se ofrece ningun nivel",
    /return \[\];/.test(niveles),
    "E34: ofrecer niveles sin saber si el modelo los admite era mentir",
  );

  const puedeOff = extractFn("puedeDesactivarRazonamiento");
  check(
    "se puede desactivar el razonamiento si el modelo lo admite",
    puedeOff.includes("c.values.includes(false)"),
  );

  const admisible = extractFn("nivelAdmisiblePorModelo");
  check(
    "un nivel es admisible si el modelo lo anuncia",
    admisible.includes("c.values.includes(nivel)"),
  );

  const think = extractFn("getThinkOption");
  check(
    "no se manda un nivel que el modelo no admite",
    think.includes("nivelAdmisiblePorModelo(model, nivel)"),
  );
  check(
    "y en ese caso se razona como el modelo decida",
    think.includes('nivel = ""'),
  );
  check(
    "el control booleano 'off' se respeta",
    /nivel === "off"[\s\S]{0,40}return false/.test(think),
  );
  check(
    "el control booleano 'on' se respeta",
    /nivel === "on"[\s\S]{0,40}return true/.test(think),
  );

  const construir = extractMethod("construirOpcionesNivel");
  check(
    "el selector ofrece los niveles que el modelo admite",
    construir.includes("this.getNivelesAdm(model)"),
  );
  check(
    "y si no admite niveles, ofrece encendido/apagado",
    construir.includes('op("on", this.t("chat.reasoning_effort_on"))') &&
      construir.includes('op("off", this.t("chat.reasoning_effort_off"))'),
  );

  const panel = extractMethod("openReasoningEffortRoomPanel");
  check(
    "el panel de la sala hace lo mismo por participante",
    panel.includes("this.getNivelesAdm(modelo)"),
  );

  check(
    "se avisa cuando el modelo no admite niveles",
    src.includes("chat.reasoning_effort_no_levels") &&
      src.includes("chat.reasoning_effort_only_on_off"),
  );
}

// ===================================================================
console.log("\n=== E33.5: el refresco del nivel no puede congelar la app ===\n");
// ===================================================================
{
  // El fallo: al pedir el contrato (/api/show) y rehacer el selector al
  // llegar, el "then" volvia a llamar al metodo, que pedia el contrato
  // otra vez (ya cacheado, pero resolvia al instante) -> bucle infinito que
  // congelaba el hilo principal y dejaba la APP sin responder.
  // E34: la comprobacion es "se ha CONSULTADO", no "tiene descriptor". Un
  // modelo que el servidor declara sin descriptor (nube sin contrato propio)
  // se guarda igual: preguntar por el descriptor otra vez entraba en bucle.
  const ui = extractMethod("updateReasoningEffortUI");
  check(
    "el contrato solo se pide si aun NO se ha consultado",
    /if \(!this\.thinkingContractConsultado\(modelo\)\)/.test(ui),
  );
  check(
    "y el refresco vuelve a pintar el selector (una sola vez)",
    /this\.asegurarContratoRazonamiento\(modelo\)[\s\S]{0,300}updateReasoningEffortUI\(\)/.test(
      ui,
    ),
  );

  const panel = extractMethod("openReasoningEffortRoomPanel");
  check(
    "el panel solo pide los contratos que faltan",
    /faltaAlguno/.test(panel) &&
      /some\(\s*\(m\) => m && !this\.thinkingContractConsultado\(m\)/.test(panel),
  );
  check(
    "y el panel no se reabre en bucle",
    /refreshThinkingContracts[\s\S]{0,300}openReasoningEffortRoomPanel\(\)/.test(
      panel,
    ),
  );
}

// ===================================================================
console.log("\n=== E33.6: el tiempo de carga se mide, no se supone ===\n");
// ===================================================================
{
  // Medido el 25/11/2026 en un MacBook Pro Intel con Ollama en CPU: cargar
  // qwen3.5:4b tardo 905 s y la heuristica de tamano decia 11 s (79 veces
  // menos). El tiempo real solo se media en las salas, asi que el chat
  // individual nunca lo aprendia.
  const sendToAI = extractMethod("sendToAI");
  check(
    "el chat individual cronometra la primera llamada al modelo",
    /llamadaIniciada = Date\.now\(\)/.test(sendToAI) &&
      /this\.modelFirstCallMs\[chat\.model\] = Date\.now\(\) - llamadaIniciada/.test(
        sendToAI,
      ),
  );
  check(
    "y lo guarda para las siguientes estimaciones",
    sendToAI.includes("saveModelMeasurements"),
  );

  const estimador = extractFn("estimateLocalLoadMs");
  check(
    "la estimacion usa el dato medido cuando lo hay",
    /this\.modelFirstCallMs\?\.\[model\]/.test(estimador),
  );

  const resumen = extractFn("updateExpertRoomMemorySummary");
  check(
    "el modal avisa de que la primera carga puede tardar mas",
    resumen.includes("estimated_wait_first_load"),
  );
}

// ===================================================================
console.log("\n=== E33.7: el monitor no confunde la suspension con un fallo ===\n");
// ===================================================================
{
  // Medido el 25/11/2026: la laptop se durmio durante las pruebas y al
  // volver el monitor dijo "HILO PRINCIPAL BLOQUEADO por 6819330ms" (113
  // minutos). En Javascript no hay ninguna operacion de la app que tarde
  // eso: era el equipo suspendido.
  const monitor = extractMethod("startMainThreadMonitor");
  check(
    "un hueco de varios segundos se informa como suspension",
    /esSuspension = bloqueoReal > 5000/.test(monitor),
  );
  check(
    "y no como un bloqueo del hilo principal",
    monitor.includes("El equipo se suspendio") &&
      monitor.includes("no es un fallo de la app"),
  );
  check(
    "un hueco de 1 a 5 s sigue siendo un fallo real",
    /esFalloReal = bloqueoReal > 1000/.test(monitor),
  );
}

// ===================================================================
console.log("\n=== E33.8: las claves de traduccion existen en los 22 idiomas ===\n");
// ===================================================================
{
  const langDir = path.join(REPO, "lang");
  const files = fs
    .readdirSync(langDir)
    .filter((f) => f.endsWith(".json") && f !== "index.json");
  check("hay 22 idiomas", files.length === 22, `${files.length}`);

  const claves = [
    "chat.reasoning_effort_on",
    "chat.reasoning_effort_off",
    "chat.reasoning_effort_only_on_off",
    "chat.reasoning_effort_no_levels",
    "expert_room.estimated_wait_first_load",
  ];
  let faltan = [];
  for (const f of files) {
    const data = JSON.parse(fs.readFileSync(path.join(langDir, f), "utf8"));
    for (const c of claves) {
      const [seccion, clave] = c.split(".");
      if (!data[seccion] || !data[seccion][clave]) faltan.push(`${f}:${c}`);
    }
  }
  check(
    "todos los idiomas tienen las claves nuevas",
    faltan.length === 0,
    faltan.join(", "),
  );
}

// ===================================================================
console.log(
  `\n${failed === 0 ? "✅" : "❌"} E33: ${passed} pruebas pasadas, ${failed} fallidas\n`,
);
process.exit(failed === 0 ? 0 : 1);

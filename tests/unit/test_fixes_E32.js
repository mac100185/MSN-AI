/**
 * Pruebas de la ronda E32.
 *
 * E32 corrige cuatro cosas que el usuario vio en las pruebas del 24-25/11:
 *
 *  1. El selector de nivel mostraba "General ({value})": el aplicador
 *     generico de data-i18n no sustituye marcadores.
 *  2. El boton de nivel por participante estaba suelto en la cabecera, con
 *     un emoji sobre fondo blanco, y los botones del modal de sala no
 *     parecian botones.
 *  3. En las salas (y en los chats que respondian en segundo plano) el
 *     texto parpadeaba: renderMessages() repintaba el area de mensajes del
 *     chat visible con el contenido de OTRO chat.
 *  4. El dimensionamiento de RAM del modal de sala era incoherente:
 *     anunciaba "necesitas 14 GB" para una sala que la app ejecutaba sin
 *     problema, y comparaba esa cifra con la RAM libre en el arranque en
 *     lugar de con la RAM del equipo.
 *
 * Ejecutar con: node tests/unit/test_fixes_E32.js
 */
const fs = require("fs");
const path = require("path");

const REPO = path.join(__dirname, "..", "..");
const SRC = path.join(REPO, "msn-ai.js");
const HTML = path.join(REPO, "msn-ai.html");
const CSS = path.join(REPO, "styles.css");
const src = fs.readFileSync(SRC, "utf8");
const html = fs.readFileSync(HTML, "utf8");
const css = fs.readFileSync(CSS, "utf8");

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
  if (idx === -1) throw new Error(`no existe la funcion ${name}`);
  const braceIdx = src.indexOf("{", idx);
  return src.slice(idx, matchBrace(braceIdx) + 1);
}

// Los metodos de la clase se declaran como "nombre(args) { ... }".
function extractMethod(name) {
  const re = new RegExp(`\\n  (async )?${name}\\s*\\([^)]*\\)\\s*\\{`);
  const m = src.match(re);
  if (!m) throw new Error(`no existe el metodo ${name}`);
  const braceIdx = src.indexOf("{", m.index + m[0].length - 1);
  return src.slice(m.index, matchBrace(braceIdx) + 1);
}

// ===================================================================
console.log("\n=== E32.1: el selector de nivel dice que nivel hereda ===\n");
// ===================================================================
{
  // El fallo: la opcion "inherit" usaba data-i18n, y el aplicador generico
  // pone el texto tal cual: "General ({value})" se veia en pantalla.
  const opcion = html.match(
    /<select id="reasoning-effort-chat-select"[\s\S]*?<\/select>/,
  );
  check(
    "existe el selector de nivel del chat individual",
    !!opcion,
  );
  check(
    "la opcion General NO usa data-i18n (no sustituye marcadores)",
    !/<option value="inherit"[^>]*data-i18n=/.test(opcion ? opcion[0] : ""),
  );
  check(
    "las demas opciones las monta el JS (E33)",
    !/<option value="low"/.test(opcion ? opcion[0] : ""),
    "las opciones dependen de lo que admita cada modelo",
  );

  check(
    "existe la funcion que monta las opciones del selector",
    src.includes("construirOpcionesNivel(select, modelo, propio)") &&
      src.includes("construirOpcionesNivel(select, model, valorActual) {"),
  );

  check(
    "existe la funcion que monta el texto de la opcion General",
    src.includes("updateReasoningInheritOption(select)") &&
      src.includes("updateReasoningInheritOption(select) {"),
  );
  const fn = extractMethod("updateReasoningInheritOption");
  check(
    "sustituye el marcador {value} con el nivel general",
    fn.includes("chat.reasoning_effort_inherit") && fn.includes("value:"),
  );
  check(
    "y el nivel sale del ajuste general",
    fn.includes("getReasoningEffort()"),
  );

  // El texto se refresca en cada pasada de traducciones (para que al
  // cambiar de idioma no quede el texto viejo).
  const updateI18n = extractMethod("updateDataI18nElements");
  check(
    "se refresca al cambiar el idioma",
    updateI18n.includes("updateReasoningInheritOption()"),
  );
}

console.log("\n=== E32.2: nombres cortos del nivel ===\n");
{
  // El selector es estrecho: las etiquetas largas ("Bajo (casi no razona,
  // muy rapido)") no caben. Se usan nombres cortos.
  const construir = extractMethod("construirOpcionesNivel");
  check(
    "el selector usa las etiquetas cortas",
    /etiquetaNivelRazonamiento\(/.test(construir) ||
      construir.includes("settings.reasoning_effort_${n}_short"),
  );
  const fn = extractMethod("openReasoningEffortRoomPanel");
  check(
    "el panel de la sala tambien usa las etiquetas cortas",
    /etiquetaNivelRazonamiento\(/.test(fn) ||
      fn.includes("settings.reasoning_effort_${n}_short"),
  );
  // E65: si el servidor informa de un nivel que la app no conoce ("xhigh"),
  // el usuario NO debe ver la clave cruda de la traduccion.
  const etiqueta = extractMethod("etiquetaNivelRazonamiento");
  check(
    "si el nivel no tiene traduccion, se muestra el nombre del nivel",
    !!etiqueta &&
      etiqueta.includes("texto !== clave") &&
      etiqueta.includes("charAt(0).toUpperCase()"),
  );
}

console.log("\n=== E32.3: el boton de la sala esta en la barra de la derecha ===\n");
{
  const derecha = html.match(
    /<ul class="chatnav" id="right">[\s\S]*?<\/ul>/,
  );
  check("existe la barra derecha", !!derecha);
  const barra = derecha ? derecha[0] : "";

  check(
    "el boton de nivel por participante esta en la barra derecha",
    barra.includes('id="reasoning-effort-room-btn"'),
  );
  check(
    "usa el mismo icono que el indicador de 'la IA esta pensando'",
    barra.includes("assets/chat-window/1539.png"),
  );
  check(
    "y es una accion mas de la barra (misma clase que sus vecinos)",
    /<button[^>]*class="aerobutton chat-nav-action"[^>]*id="reasoning-effort-room-btn"/.test(
      barra,
    ),
  );

  // E33: la barra derecha es FLEX, no float. Con float, el tercer boton se
  // caia a la linea siguiente (el "ul" no cabia) y el boton de nivel
  // aparecia debajo de la barra, fuera de la vista: el usuario no lo veia.
  // Con flex, el orden del DOM es el orden en pantalla.
  const posBoton = barra.indexOf('id="reasoning-effort-room-btn"');
  const posLimpiar = barra.indexOf('id="clear-current-chat-btn"');
  check(
    "queda a la IZQUIERDA del boton de limpiar",
    posBoton !== -1 && posLimpiar !== -1 && posBoton < posLimpiar,
    `limpiar en ${posLimpiar}, razonamiento en ${posBoton}`,
  );

  check(
    "la barra derecha es flex (no float): el boton no se cae de linea",
    /\.chatnav\s*\{[^}]*display:\s*flex/.test(css) &&
      !/\.chatnav#right > \.chat-nav-action\s*\{\s*float/.test(css),
  );

  check(
    "no queda ningun emoji suelto en la cabecera",
    !html.includes(">🧠</button>"),
  );
}

console.log("\n=== E32.4: los botones del modal parecen botones ===\n");
{
  for (const id of [
    "room-system-prompt-default-btn",
    "cancel-expert-room-btn",
    "create-expert-room-btn",
  ]) {
    const re = new RegExp(
      `<button[^>]*class="([^"]*)"[^>]*id="${id}"`,
    );
    const m = html.match(re);
    check(
      `${id} usa la clase .msn-button`,
      !!m && m[1].includes("msn-button"),
      m ? m[1] : "no encontrado",
    );
  }
  check(
    "existe el estilo .msn-button con el borde del MSN",
    css.includes(".msn-button {") &&
      css.includes('border-image: url("assets/general/button_border.png") 3;'),
  );
  check(
    "y el relleno blanco del boton",
    css.includes('background-image: url("assets/general/button_inside.png");'),
  );
}

console.log("\n=== E32.5: el selector tiene el aspecto de los emoticonos ===\n");
{
  const bloque = css.match(/\.reasoning-effort-select \{[\s\S]*?\n\}/);
  check("existe el estilo del selector", !!bloque);
  const est = bloque ? bloque[0] : "";
  check(
    "misma altura que los botones de emoticonos (24px)",
    /height:\s*24px/.test(est),
  );
  check(
    "se encola como ellos (float: left)",
    /float:\s*left/.test(est),
  );
  check(
    "misma tipografia (Tahoma)",
    /font-family:\s*Tahoma/.test(est),
  );
  check(
    "y el color de texto del MSN",
    /color:\s*#001563/.test(est),
  );
}

console.log("\n=== E32.6: el texto ya no parpadea ===\n");
// ===================================================================
{
  // El fallo: renderMessages(chat) reconstruia el area de mensajes con
  // CUALQUIER chat, incluso con uno que no era el abierto. Una sala que
  // terminaba de responder en segundo plano tapaba el texto que el
  // usuario estaba leyendo.
  const render = extractMethod("renderMessages");
  check(
    "renderMessages no pinta un chat que no es el abierto",
    render.includes("chat.id !== this.currentChatId") &&
      render.includes("Se omite el render"),
  );

  const stream = extractMethod("updateLastMessageStream");
  check(
    "el streaming en vivo solo toca el chat abierto",
    stream.includes("chatId !== this.currentChatId"),
  );

  const final = extractMethod("updateFinalMessage");
  check(
    "el render final solo toca el chat abierto",
    final.includes("chat.id !== this.currentChatId"),
  );

  const append = extractMethod("appendMessageToDOM");
  check(
    "anadir un mensaje al DOM solo ocurre en el chat abierto",
    append.includes("chat.id !== this.currentChatId"),
  );
}

console.log("\n=== E32.7: el dimensionamiento de RAM ===\n");
// ===================================================================
{
  const fn = extractFn("getRoomMinimumRam");
  check(
    "la RAM minima usa el contexto MINIMO (el piso)",
    fn.includes("minKvBytes") && fn.includes("resultado.totalBytes = pesos + kvMinima + margen;"),
  );
  check(
    "y la recomendada usa el contexto que la sala pide",
    fn.includes("resultado.recommendedBytes = pesos + kv + margen;"),
  );
  check(
    "el contexto sale del reparto real, no del maximo declarado",
    fn.includes("getContextFairShare(locales, Number.POSITIVE_INFINITY)"),
  );
  check(
    "no se multiplica el contexto declarado por los bytes por token",
    !fn.includes("details?.context_length"),
  );

  check(
    "existe la RAM TOTAL del equipo (no solo la libre al arrancar)",
    src.includes("MSNAI.prototype.getServerTotalRamBytes"),
  );
  const total = extractFn("getServerTotalRamBytes");
  check(
    "y sale de host-info.json o del ajuste manual",
    total.includes("hostInfo?.total_ram_bytes") &&
      total.includes("settings.serverRamGB"),
  );

  const resumen = extractFn("updateExpertRoomMemorySummary");
  check(
    "el modal dice la RAM TOTAL del equipo",
    resumen.includes("expert_room.machine_ram") &&
      resumen.includes("getServerTotalRamBytes()"),
  );
  check(
    "y diferencia el piso de lo recomendado",
    resumen.includes("expert_room.minimum_ram") &&
      resumen.includes("expert_room.recommended_ram"),
  );
  check(
    "el piso que no cabe avisa; lo recomendado que no cabe, recorta",
    resumen.includes("expert_room.minimum_ram_short") &&
      resumen.includes("expert_room.recommended_ram_short"),
  );
}

console.log("\n=== E32.8: el aviso del razonamiento dice la verdad ===\n");
// ===================================================================
{
  const fn = extractFn("noteReasoningDuration");
  check(
    "el aviso distingue agotar el tiempo de agotar el presupuesto",
    fn.includes('motivo === "presupuesto"') && fn.includes('motivo === "timeout"'),
  );
  check(
    "y el motivo se propaga desde los llamantes",
    src.includes('"presupuesto",') && src.includes('"timeout",'),
  );
}

console.log("\n=== E32.9: un turno nunca queda en blanco ===\n");
// ===================================================================
{
  check(
    "existe la funcion que entrega el razonamiento como respuesta",
    src.includes("MSNAI.prototype.entregarRazonamientoComoRespuesta"),
  );
  const fn = extractFn("entregarRazonamientoComoRespuesta");
  check(
    "solo entrega si hay algo que entregar",
    fn.includes("if (!parcial && !razonamiento) return false;"),
  );
  check(
    "y avisa de que la respuesta esta incompleta",
    fn.includes("chat.response_truncated"),
  );

  check(
    "se anotan los modelos que razonan aunque se pida think=false",
    src.includes("MSNAI.prototype.noteModelIgnoraThink"),
  );
  check(
    "y no se vuelve a pagar un reintento inutil con esos modelos",
    src.includes("!this.modelIgnoraThink?.[chat.model]"),
  );

  const chat = extractMethod("sendMessage");
  check(
    "el chat individual usa el entrega-razonamiento",
    chat.includes("entregarRazonamientoComoRespuesta"),
  );
}

console.log("\n=== E32.10: las claves de traduccion existen en los 22 idiomas ===\n");
// ===================================================================
{
  const langDir = path.join(REPO, "lang");
  const claves = [
    "chat.reasoning_only_answer",
    "chat.reasoning_effort_inherit",
    "settings.reasoning_effort_default_short",
    "settings.reasoning_effort_low_short",
    "settings.reasoning_effort_medium_short",
    "settings.reasoning_effort_high_short",
    "settings.reasoning_effort_max_short",
    "expert_room.minimum_ram",
    "expert_room.recommended_ram",
    "expert_room.machine_ram",
    "expert_room.minimum_ram_short",
    "expert_room.recommended_ram_short",
    "expert_room.blocked_ram_weights",
    "expert_room.blocked_ram_context",
  ];
  let idiomas = 0;
  const faltan = [];
  for (const fichero of fs.readdirSync(langDir)) {
    if (!fichero.endsWith(".json") || fichero === "index.json") continue;
    idiomas++;
    const datos = JSON.parse(
      fs.readFileSync(path.join(langDir, fichero), "utf8"),
    );
    for (const clave of claves) {
      const partes = clave.split(".");
      let valor = datos;
      for (const p of partes) {
        valor = valor && typeof valor === "object" ? valor[p] : undefined;
      }
      if (typeof valor !== "string" || !valor.trim()) {
        faltan.push(`${fichero}:${clave}`);
      }
    }
  }
  check(
    `los ${idiomas} idiomas tienen las ${claves.length} claves`,
    faltan.length === 0,
    faltan.join(", "),
  );

  // El texto de "General" debe llevar el marcador en todos los idiomas.
  const sinMarcador = [];
  for (const fichero of fs.readdirSync(langDir)) {
    if (!fichero.endsWith(".json") || fichero === "index.json") continue;
    const datos = JSON.parse(
      fs.readFileSync(path.join(langDir, fichero), "utf8"),
    );
    const v = datos?.chat?.reasoning_effort_inherit;
    if (typeof v !== "string" || !v.includes("{value}")) {
      sinMarcador.push(fichero);
    }
  }
  check(
    "la clave 'General ({value})' conserva el marcador en todos los idiomas",
    sinMarcador.length === 0,
    sinMarcador.join(", "),
  );
}

console.log(
  `\n=== RESULTADO E32: ${passed} pruebas pasadas, ${failed} fallidas ===`,
);
process.exit(failed > 0 ? 1 : 0);

/**
 * Pruebas de la ronda E34.
 *
 * E34 responde a la pregunta del usuario sobre los NIVELES de razonamiento
 * (encima del interruptor de encendido/apagado) y arregla tres fallos de
 * honestidad de la interfaz:
 *
 *  1. El selector GENERAL de Ajustes ofrecia los cuatro niveles siempre.
 *     Ningun modelo LOCAL los admite (su contrato es solo encendido/apagado:
 *     verificado contra el servidor real con /api/show) y solo algunos de la
 *     nube sin descriptor propio los aceptan. El usuario elegia "Alto" y no
 *     pasaba nada: el servidor lo descartaba en silencio.
 *  2. Cuando un modelo se marcaba como "ignora el nivel", el SELECTOR
 *     ENTERO quedaba deshabilitado: el usuario no podia ni encender ni
 *     apagar el razonamiento de ese chat. Ahora la marca es POR NIVEL y el
 *     selector nunca se bloquea.
 *  3. Un modelo que no admite el nivel general lo recibia igualmente (se
 *     descartaba en el servidor). Ahora lo heredado se calcula POR MODELO.
 *
 * Ademas: /api/show ahora tiene limite de tiempo (un modelo en la nube que
 * no responde dejaba la promesa pendiente para siempre) y el contrato se
 * consulta para TODOS los modelos al conectar (0,1 s por modelo), de modo que
 * la app nunca ofrece un control que el servidor va a descartar.
 *
 * Ejecutar con: node tests/unit/test_fixes_E34.js
 */
const fs = require("fs");
const path = require("path");

const REPO = path.join(__dirname, "..", "..");
const src = fs.readFileSync(path.join(REPO, "msn-ai.js"), "utf8");
const html = fs.readFileSync(path.join(REPO, "msn-ai.html"), "utf8");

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

/** Un metodo de clase ("nombre(args) { ... }") como expresion de funcion. */
function extractMethodFn(name) {
  const m = extractMethod(name);
  const i = m.indexOf("{");
  const cabeza = m.slice(0, i);
  const args = (cabeza.match(/\(([^)]*)\)\s*$/) || [, ""])[1];
  return `function (${args}) ${m.slice(i)}`;
}

// ===================================================================
console.log("\n=== E34.1: el contrato se distingue de lo que no se sabe ===\n");
// ===================================================================
{
  check(
    "hay una marca de 'contrato consultado'",
    /thinkingContractConsultado = function/.test(src),
  );

  const get = extractFn("getThinkingContract");
  check(
    "un descriptor sin valores no es un contrato",
    get.includes("!c.values.length"),
  );

  const consultado = extractFn("thinkingContractConsultado");
  check(
    "se distingue 'preguntado y sin descriptor' de 'sin preguntar'",
    consultado.includes("hasOwnProperty.call"),
  );

  const fetchC = extractFn("fetchThinkingContract");
  check(
    "un modelo sin descriptor se marca como consultado",
    fetchC.includes("sinDescriptor: true"),
  );
  check(
    "la consulta a /api/show tiene limite de tiempo",
    fetchC.includes("AbortController") && fetchC.includes("abort()"),
    "sin limite, un modelo en la nube colgado dejaba la promesa pendiente",
  );
}

// ===================================================================
console.log("\n=== E34.2: solo se ofrece lo que el modelo admite ===\n");
// ===================================================================
{
  const niveles = extractFn("getNivelesAdm");
  check(
    "sin descriptor pero ya consultado: niveles legacy",
    /thinkingContractConsultado\(model\)[\s\S]{0,160}"low", "medium", "high", "max"/.test(
      niveles,
    ),
  );
  check(
    "sin consultar: no se ofrece ningun nivel",
    /return \[\];/.test(niveles),
  );

  const admisible = extractFn("nivelAdmisiblePorModelo");
  check(
    "un nivel es admisible si el modelo lo anuncia",
    admisible.includes("c.values.includes(nivel)"),
  );
  check(
    "los controles booleanos 'on' y 'off' SIEMPRE son admisibles",
    // E35: son el interruptor de encendido/apagado, no niveles con nombre.
    // Filtrarlos como si lo fueran hacia que "Razona" se descartara en
    // silencio en cuanto el modelo publicaba un contrato.
    admisible.includes('nivel === "on" || nivel === "off"'),
  );
  check(
    "sin contrato no se recorta nada",
    /if \(!c\) return true/.test(admisible),
  );

  // Comportamiento real de getNivelesAdm.
  const cuerpo = [
    extractFn("getThinkingContract"),
    extractFn("thinkingContractConsultado"),
    extractFn("getNivelesAdm"),
  ].join("\n\n");
  const MSNAI = function () {
    this.modelThinkingContract = {};
  };
  eval(cuerpo);
  const app = new MSNAI();

  app.modelThinkingContract = {
    "qwen3.5:4b": { values: [false, true], default: true },
    "minimax-m3.1-flash:cloud": { values: [], default: null, sinDescriptor: true },
  };

  check(
    "un modelo local con descriptor no tiene niveles",
    app.getNivelesAdm("qwen3.5:4b").length === 0,
    "contrato real medido: [false, true]",
  );
  check(
    "un modelo de la nube sin descriptor tiene los legacy",
    app.getNivelesAdm("minimax-m3.1-flash:cloud").length === 4,
  );
  check(
    "un modelo sin consultar no tiene niveles (todavia)",
    app.getNivelesAdm("desconocido:1b").length === 0,
  );
  check(
    "un modelo sin consultar no se da por consultado",
    app.thinkingContractConsultado("desconocido:1b") === false,
  );
  check(
    "un modelo consultado sin descriptor si se da por consultado",
    app.thinkingContractConsultado("minimax-m3.1-flash:cloud") === true,
  );
}

// ===================================================================
console.log("\n=== E34.3: el nivel general se hereda POR MODELO ===\n");
// ===================================================================
{
  const cuerpo = [
    extractFn("getReasoningEffort"),
    extractFn("getThinkingContract"),
    extractFn("thinkingContractConsultado"),
    extractFn("nivelAdmisiblePorModelo"),
    `MSNAI.prototype.nivelEfectivoGeneral = ${extractMethodFn("nivelEfectivoGeneral")};`,
  ].join("\n\n");
  const MSNAI = function () {
    this.settings = { reasoningEffort: "high" };
    this.modelThinkingContract = {
      "qwen3.5:4b": { values: [false, true], default: true },
      "minimax-m3.1-flash:cloud": { values: [], default: null, sinDescriptor: true },
    };
  };
  eval(cuerpo);
  const app = new MSNAI();

  check(
    "un modelo que admite el nivel lo hereda",
    app.nivelEfectivoGeneral("minimax-m3.1-flash:cloud") === "high",
  );
  check(
    "un modelo que NO admite el nivel hereda 'sin nivel'",
    app.nivelEfectivoGeneral("qwen3.5:4b") === "",
    "si no, el servidor lo descarta en silencio y razona a tope",
  );
  check(
    "sin contrato conocido no se recorta",
    app.nivelEfectivoGeneral("otro:1b") === "high",
  );
}

// ===================================================================
console.log("\n=== E34.4: la marca 'ignora el nivel' es por nivel ===\n");
// ===================================================================
{
  const cuerpo = [
    extractFn("noteModelIgnoresNivel"),
    extractFn("ignoraNivel"),
  ].join("\n\n");
  const MSNAI = function () {
    this.modelIgnoresNivel = {};
    this.avisoNivelNoAdmitido = {};
    this.avisos = [];
  };
  eval(cuerpo);
  const app = new MSNAI();
  // E34: el arnés se construye con `eval`, asi que el analizador no ve los
  // metodos que se añaden al prototipo: se usa una vista sin tipo.
  const appAny = /** @type {any} */ (app);
  app.t = function () {
    return "";
  };
  app.showNotification = function (txt) {
    app.avisos.push(txt);
  };

  appAny.noteModelIgnoresNivel("qwen3.5:0.8b", "low");
  check(
    "el nivel ignorado se marca",
    app.ignoraNivel("qwen3.5:0.8b", "low") === true,
  );
  check(
    "otro nivel del mismo modelo sigue disponible",
    app.ignoraNivel("qwen3.5:0.8b", "high") === false,
  );
  check(
    "otro modelo no se ve afectado",
    app.ignoraNivel("otro:1b", "low") === false,
  );

  // "no admite" NO marca el modelo: el contrato ya lo dice.
  appAny.noteModelIgnoresNivel("qwen3.5:4b", "high", "no-admite");
  check(
    "un nivel no admitido NO bloquea el modelo entero",
    app.ignoraNivel("qwen3.5:4b", "high") === false,
    "antes bloqueaba el selector entero",
  );

  // Compatibilidad con la llamada antigua (sin nivel).
  appAny.noteModelIgnoresNivel("legacy:1b");
  check(
    "la llamada sin nivel marca el modelo entero (compatibilidad)",
    app.ignoraNivel("legacy:1b", "low") === true &&
      app.ignoraNivel("legacy:1b", "max") === true,
  );
}

// ===================================================================
console.log("\n=== E34.5: el selector de un chat nunca se bloquea ===\n");
// ===================================================================
{
  const ui = extractMethod("updateReasoningEffortUI");
  check(
    "el selector del chat no se deshabilita entero",
    ui.includes("select.disabled = false"),
    "antes: select.disabled = ignora (el usuario no podia encender ni apagar)",
  );
  check(
    "no queda el bloqueo por modelo",
    !/select\.disabled = ignora/.test(ui),
  );

  const construir = extractMethod("construirOpcionesNivel");
  check(
    "el nivel ignorado se MARCA en la lista (no se esconde)",
    construir.includes("chat.reasoning_effort_level_ignored_short"),
  );
  check(
    "y se marca con el nivel concreto de ese modelo",
    construir.includes("this.ignoraNivel(model, n)"),
  );
  check(
    "el texto de heredar usa el nivel efectivo del modelo",
    construir.includes("this.nivelEfectivoGeneral(model)"),
  );
  check(
    "se explica cuando el nivel general no le sirve al modelo",
    construir.includes("chat.reasoning_effort_general_not_admitted"),
  );

  const panel = extractMethod("openReasoningEffortRoomPanel");
  check(
    "el panel de la sala hace lo mismo por participante",
    panel.includes("this.ignoraNivel(modelo, n)") &&
      panel.includes("chat.reasoning_effort_level_ignored_short"),
  );
  check(
    "y el panel no bloquea el selector del participante",
    !/sel\.disabled = true/.test(panel),
  );
}

// ===================================================================
console.log("\n=== E34.6: el ajuste general no puede mentir ===\n");
// ===================================================================
{
  check(
    "existe el selector global honesto",
    /actualizarSelectorNivelGlobal = function/.test(src),
  );

  const global = extractFn("actualizarSelectorNivelGlobal");
  check(
    "deshabilita los niveles que ningun modelo admite",
    global.includes("op.disabled = !ok"),
  );
  check(
    "limpia el nivel general si ya no lo admite nadie",
    global.includes("admitidos.includes(actual)") &&
      global.includes('this.settings.reasoningEffort = ""'),
  );
  check(
    "y avisa de ello",
    global.includes("settings.reasoning_effort_reset"),
  );
  check(
    "no usa saveSettings() (entraria en bucle)",
    !global.includes("this.saveSettings()"),
  );

  const nivelesGlobal = extractFn("nivelesAdmitidosGlobal");
  check(
    "los niveles globales son la union de los que admiten los modelos",
    nivelesGlobal.includes("niveles.add(v)"),
  );
  check(
    "sin ningun modelo consultado no se recorta nada",
    /if \(!consultados\) return \["low", "medium", "high", "max"\]/.test(
      nivelesGlobal,
    ),
  );

  check(
    "el HTML tiene la nota que explica el alcance",
    html.includes('id="reasoning-effort-scope-note"'),
  );
  check(
    "y el ajuste global se pinta con el selector honesto",
    extractMethod("updateSettingsUI").includes(
      "this.actualizarSelectorNivelGlobal()",
    ),
  );
}

// ===================================================================
console.log("\n=== E34.7: los contratos se piden al conectar ===\n");
// ===================================================================
{
  check(
    "al conectar se consultan los contratos de razonamiento",
    src.includes("this.refrescarContratosRazonamiento().catch(() => {})"),
  );

  const refrescar = extractFn("refrescarContratosRazonamiento");
  check(
    "se consulta uno por modelo y solo si falta",
    refrescar.includes("refreshThinkingContracts(nombres)"),
  );
  check(
    "y despues se repintan los selectores",
    refrescar.includes("this.actualizarSelectorNivelGlobal()") &&
      refrescar.includes("this.updateReasoningEffortUI()"),
  );
  check(
    "no se vuelve a pedir el contrato en bucle",
    /lista = \(models \|\| \[\]\)\.filter\(\s*\(m\) => m && !this\.modelThinkingContract\?\.\[m\]/.test(
      src,
    ),
  );
}

// ===================================================================
console.log("\n=== E34.8: los textos existen en los 22 idiomas ===\n");
// ===================================================================
{
  const claves = [
    ["settings", "reasoning_effort_scope_all"],
    ["settings", "reasoning_effort_scope_some"],
    ["settings", "reasoning_effort_scope_none"],
    ["settings", "reasoning_effort_reset"],
    ["chat", "reasoning_effort_level_ignored_short"],
    ["chat", "reasoning_effort_general_not_admitted"],
  ];
  const dir = path.join(REPO, "lang");
  const idiomas = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".json") && f !== "index.json")
    .sort();

  check("hay 22 idiomas", idiomas.length === 22, `${idiomas.length}`);

  const faltan = [];
  for (const f of idiomas) {
    const datos = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
    for (const [grupo, clave] of claves) {
      if (!datos[grupo] || typeof datos[grupo][clave] !== "string") {
        faltan.push(`${f}:${grupo}.${clave}`);
      }
    }
  }
  check(
    "las claves nuevas estan en todos los idiomas",
    faltan.length === 0,
    faltan.slice(0, 4).join(", "),
  );
}

// ===================================================================
console.log("\n=== E34.9: 'sin nivel' vuelve a existir ===\n");
// ===================================================================
{
  // La E31 ofrecia "sin nivel" (decide el modelo) en el chat y por
  // participante. La E33 rehizo el selector y la perdio: con un nivel general
  // puesto, el usuario NO podia quitarlo en un chat concreto.
  const construir = extractMethod("construirOpcionesNivel");
  check(
    "el selector del chat ofrece 'sin nivel'",
    construir.includes('op("none"'),
  );
  check(
    "y el valor guardado '' se muestra como 'sin nivel'",
    construir.includes('valorActual === ""'),
  );

  const panel = extractMethod("openReasoningEffortRoomPanel");
  check(
    "el panel por participante tambien lo ofrece",
    panel.includes('["none"'),
  );
  check(
    "y al elegirlo se guarda como cadena vacia",
    panel.includes('chat.reasoningEffortByModel[modelo] = ""'),
  );

  const handler = src.slice(
    src.indexOf('razonamientoChatEl.addEventListener("change"'),
    src.indexOf('razonamientoChatEl.addEventListener("change"') + 2000,
  );
  check(
    "el chat individual guarda el valor como cadena vacia",
    /valor === "none"[\s\S]{0,120}chat\.reasoningEffort = ""/.test(handler),
  );
}

// ===================================================================
console.log("\n=== E34.10: pedir el contrato NO puede congelar la app ===\n");
// ===================================================================
{
  // Fallo REAL de E34: un modelo sin descriptor (los de la nube sin
  // contrato propio) se guarda en el mapa de contratos, asi que pedirlo otra
  // vez resolvia al instante y el "then" volvia a pintar el selector: bucle
  // infinito que congela el navegador (la E2E se colgaba).
  const ui = extractMethod("updateReasoningEffortUI");
  check(
    "el chat pide el contrato solo si NO se ha consultado",
    /if \(!this\.thinkingContractConsultado\(modelo\)\)/.test(ui),
    "preguntar por 'tiene descriptor' hacia bucle con los modelos sin descriptor",
  );

  const panel = extractMethod("openReasoningEffortRoomPanel");
  check(
    "el panel hace lo mismo",
    /some\(\s*\(m\) => m && !this\.thinkingContractConsultado\(m\)/.test(panel),
  );

  const refrescar = extractFn("refrescarContratosRazonamiento");
  check(
    "el refresco global consulta una sola vez por modelo",
    refrescar.includes("refreshThinkingContracts(nombres)") &&
      /!this\.modelThinkingContract\?\.\[m\]/.test(
        extractFn("refreshThinkingContracts"),
      ),
  );
}

// ===================================================================
console.log("\n=== E34.11: los diagnosticos del editor estan limpios ===\n");
// ===================================================================
{
  // El usuario ve el panel de problemas de Zed. Estos avisos eran ruido que
  // tapaba los problemas de verdad.
  const sendMessage = extractMethod("sendMessage");
  check(
    "sendMessage no guarda la respuesta en una variable que no se leia",
    !/let response;/.test(sendMessage) &&
      !/response = await this\.sendToAI/.test(sendMessage),
    "E34: 'response' no se leia nunca",
  );
  check(
    "sendMessage no calcula el presupuesto que no usaba",
    !/const safeNumPredict = this\.getSafeNumPredict/.test(sendMessage),
    "E34: codigo muerto",
  );

  const render = extractMethod("renderMessages");
  check(
    "renderMessages no mide un tiempo de scroll que no usaba",
    !/scrollTime/.test(render),
    "E34: codigo muerto",
  );

  check(
    "las fechas se comparan con getTime (restar Dates marca aviso)",
    /new Date\(a\.timestamp\)\.getTime\(\) - new Date\(b\.timestamp\)\.getTime\(\)/.test(
      src,
    ),
  );

  check(
    "sendToAIWithRetry documenta que devuelve un objeto, no un string",
    /@returns \{Promise<\{content: string, thinking: string/.test(src),
    "E34: el JSDoc mentia (por eso el aviso de tipo)",
  );

  check(
    "los elementos del DOM que se usan como input llevan su tipo",
    (src.match(/@type \{HTMLInputElement\}/g) || []).length >= 2 &&
      (src.match(/@type \{HTMLTextAreaElement\}/g) || []).length >= 2,
  );

  check(
    "las librerias del CDN estan declaradas para el analizador",
    fs.existsSync(path.join(REPO, "types", "globals.d.ts")) &&
      src.includes('/// <reference path="./types/globals.d.ts" />'),
  );
  check(
    "y hay un jsconfig.json que fija el lenguaje del proyecto",
    fs.existsSync(path.join(REPO, "jsconfig.json")),
    "sin el, el editor deduce el proyecto y avisa de cosas que no son errores",
  );
}

console.log(
  `\n=== RESULTADO E34: ${passed} pruebas pasadas, ${failed} fallidas ===`,
);
process.exit(failed > 0 ? 1 : 0);

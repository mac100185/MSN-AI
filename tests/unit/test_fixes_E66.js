/**
 * E66: el recorte de presupuesto SOLO aplica a los modelos locales.
 *
 * Lo que pedio el usuario (04/12/2026):
 *
 *   "Se habia ya indicado que los limites de presupuestos solamente aplica
 *    a salas de expertos con participantes mixto (llm locales y llm en
 *    nube), tambien aplicaba para las salas individuales con llm locales.
 *    Para salas de expertos donde todos los participantes llm son de nube,
 *    los presupuestos acortados no eran aplicables puesto que dependia del
 *    proveedor y todos los modelos llm en nube entregan grandes presupuestos,
 *    esto tambien aplica a salas individuales con llm en nube."
 *
 * El BUG: el tope de generacion cloud era `maxTokens` x 2 (8 000 con el
 * valor por defecto). Ese ajuste es un limite de HARDWARE (en un local
 * lento, 32 000 tokens son 2 200 s de espera) y se estaba aplicando a
 * modelos que NO corrian en esta maquina. Con un modelo de nube que
 * declara 131 072 de contexto, la respuesta se cortaba a los 8 000 tokens
 * y el usuario tenia que pulsar "Continuar" una y otra vez (medido el
 * 04/12/2026 en la sala de expertos cloud: los tres participantes se
 * cortaron y hubo tres pulsaciones en una sola ronda).
 *
 * Contexto: el CONTEXTO ya estaba bien (E53 Fase 2 / E54): en la nube se
 * usa el que declara el proveedor. Lo que faltaba era el PRESUPUESTO DE
 * GENERACION.
 *
 * Ejecutar con: node tests/unit/test_fixes_E66.js
 */
const fs = require("fs");
const path = require("path");

const {
  crearInformador,
  crearApp,
  crearDom,
  crearTraductor,
} = require("./qa_helpers.js");
const { extraerMetodo } = require("./qa_helpers.js");

const { check, seccion, resumen } = crearInformador("E66");

const REPO = path.join(__dirname, "..", "..");
const SRC = fs.readFileSync(path.join(REPO, "msn-ai.js"), "utf8");

/** Monta un metodo real de msn-ai.js sobre el doble. */
function montar(app, nombre) {
  const m = extraerMetodo(nombre, SRC);
  if (!m) throw new Error(`No se encontro ${nombre}`);
  const Fn = m.esAsync
    ? Object.getPrototypeOf(async function () {}).constructor
    : Function;
  app[nombre] = new Fn(m.params, m.cuerpo).bind(app);
  return app[nombre];
}

const CLOUD = "gpt-oss:120b-cloud";
const CLOUD_MINI = "minimax-m3.1-flash:cloud";
const LOCAL = "qwen3.5:4b";

/** App con los metodos de presupuesto montados. */
function crearAppPresupuesto(ajustes = {}) {
  const app = crearApp({
    dom: crearDom(),
    stubs: {
      settings: {
        maxTokens: 4000,
        numCtx: 0,
        minContextSize: 8192,
        maxContextSize: 32768,
        apiTimeout: 180000,
        modelThinking: "auto",
        ...ajustes,
      },
      chats: [],
      t: crearTraductor(),
      availableModels: [
        { name: CLOUD, details: { context_length: 131072 } },
        { name: CLOUD_MINI, details: { context_length: 1000000 } },
        { name: LOCAL, details: { context_length: 262144 } },
      ],
      modelProfile: {},
      modelTokensPerSecond: {},
      hostInfo: { os: "Darwin", arch: "x86_64", total_ram_bytes: 16e9 },
    },
  });
  for (const m of [
    "getEffectiveContextSize",
    "getSafeNumPredict",
    "getBudgetCeiling",
    "getDimensionedNumPredict",
    "getModelBudgetFloor",
    "getModelObservedTokens",
    "getMaxTokensForTimeout",
    "isCloudModel",
    "isLocalModel",
    "isThinkingModel",
    "getEstimatedTokensPerSecond",
    "getTimeoutMsForModel",
    "getExpectedTimeMs",
    "getContextoNube",
    "isCloudOnlyRoom",
    "getRoomDebateContextSize",
    // Las del reparto de RAM (para el recorte de los locales).
    "getLocalContextCap",
    "getLocalRamBudgetBytes",
    "getBytesPerToken",
    "getModelMemoryBytes",
    "getLocalModelWeightBytes",
    "getLocalModelSizeBytes",
    "getServerRamBudgetBytes",
    "getRamBudgetFromHostInfo",
    "getLocalContextCapBytes",
    "getModelParameterBillions",
    "getOllamaMaxLoadedModels",
    "serverIsKnownToRunOnCpu",
    "getModelCapabilities",
  ]) {
    montar(app, m);
  }
  // El reparto nube/local lo decide el limitador (una clase que no existe en
  // el doble de pruebas): aqui se decide con el mismo criterio.
  app.isCloudModel = (m) => /[:\-]cloud$/.test(String(m || ""));
  app.isLocalModel = (m) => !app.isCloudModel(m);
  app.isThinkingModel = () => true;
  return app;
}

// ===================================================================
seccion("E66.1: en la nube el techo NO se recorta por maxTokens");
// ===================================================================
{
  const app = crearAppPresupuesto();
  const ctx = app.getContextoNube(CLOUD);
  const techo = app.getBudgetCeiling(CLOUD, 2000, null, ctx);

  check(
    "el contexto de la nube es el que declara el proveedor",
    ctx === 131072,
    `${ctx}`,
  );
  check(
    "el techo de generacion en la nube es holgado (no 8 000)",
    techo > 16000,
    `${techo} tokens`,
  );
  check(
    "y sale del margen cloud sobre el ajuste del usuario (8 x 4 000)",
    techo === 32000,
    `${techo} tokens`,
  );
  check(
    "el primer intento pide el techo (no un dimensionado a la baja)",
    app.getDimensionedNumPredict(CLOUD, techo) === techo,
    `${app.getDimensionedNumPredict(CLOUD, techo)}`,
  );
}

// ===================================================================
seccion("E66.2: el usuario sigue mandando con Ajustes");
// ===================================================================
{
  const app = crearAppPresupuesto({ maxTokens: 1024 });
  const techo = app.getBudgetCeiling(
    CLOUD,
    2000,
    null,
    app.getContextoNube(CLOUD),
  );
  check(
    "si el usuario BAJA maxTokens, el tope cloud baja con el",
    techo === 8192,
    `${techo} tokens (maxTokens=1024)`,
  );

  const app2 = crearAppPresupuesto({ maxTokens: 8192 });
  const techo2 = app2.getBudgetCeiling(
    CLOUD,
    2000,
    null,
    app2.getContextoNube(CLOUD),
  );
  check(
    "y si lo SUBE, el tope cloud sube",
    techo2 === 65536,
    `${techo2} tokens (maxTokens=8192)`,
  );
}

// ===================================================================
seccion("E66.3: los LOCALES conservan su recorte");
// ===================================================================
{
  const app = crearAppPresupuesto();
  const ctxLocal = app.getEffectiveContextSize(LOCAL, null);
  const techo = app.getBudgetCeiling(LOCAL, 2000, null, ctxLocal);

  check(
    "en un local el techo sigue siendo el del usuario (2 304)",
    techo === 2304,
    `${techo} tokens`,
  );

  // Con mediciones, el local se dimensiona a la baja (eso NO cambia: es lo
  // que hace que un turno normal en CPU sea rapido).
  montar(app, "noteModelProfile");
  app.noteModelProfile(LOCAL, 800, "r".repeat(4000), "a".repeat(4000));
  const dimensionado = app.getDimensionedNumPredict(LOCAL, techo);
  check(
    "y el primer intento se dimensiona a la baja (sin cambios)",
    dimensionado < techo,
    `${dimensionado} de ${techo}`,
  );
}

// ===================================================================
seccion("E66.4: las salas (solo nube, mixta y solo local)");
// ===================================================================
{
  const app = crearAppPresupuesto();

  // Sala SOLO NUBE: el techo es el cloud (holgado).
  const salaNube = { models: [CLOUD, CLOUD_MINI] };
  const ctxNube = app.getRoomDebateContextSize(salaNube, CLOUD);
  const techoNube = app.getBudgetCeiling(CLOUD, 2000, salaNube.models, ctxNube);
  check(
    "sala SOLO NUBE: el contexto es el del proveedor",
    ctxNube === 131072,
    `${ctxNube}`,
  );
  check(
    "sala SOLO NUBE: el techo es holgado (no se recorta)",
    techoNube > 16000,
    `${techoNube} tokens`,
  );

  // Sala MIXTA: el historial compartido lo manda el mas pequeno (el local).
  const salaMixta = { models: [LOCAL, CLOUD] };
  const ctxMixta = app.getRoomDebateContextSize(salaMixta, LOCAL);
  const techoMixto = app.getBudgetCeiling(
    LOCAL,
    2000,
    salaMixta.models,
    ctxMixta,
  );
  check(
    "sala MIXTA: el local conserva su recorte (el historial es compartido)",
    techoMixto === 2304,
    `${techoMixto} tokens`,
  );

  // Sala SOLO LOCAL: igual que un local suelto.
  const salaLocal = { models: [LOCAL] };
  const ctxLocalSala = app.getRoomDebateContextSize(salaLocal, LOCAL);
  const techoLocalSala = app.getBudgetCeiling(
    LOCAL,
    2000,
    salaLocal.models,
    ctxLocalSala,
  );
  check(
    "sala SOLO LOCAL: el techo es el del usuario",
    techoLocalSala === 2304,
    `${techoLocalSala} tokens`,
  );
}

// ===================================================================
seccion("E66.5: el aviso de espera no miente");
// ===================================================================
{
  const app = crearAppPresupuesto();
  app.modelTokensPerSecond[CLOUD] = 80;

  // Sin mediciones: el aviso usa el techo (es lo que se sabe).
  const sinMedir = app.getExpectedTimeMs(CLOUD, 32000, 2000);
  check(
    "sin mediciones, el aviso sale del techo",
    sinMedir > 0,
    `${Math.round(sinMedir / 1000)} s`,
  );

  // Con mediciones: el aviso sale de lo que el modelo REALMENTE entrega.
  montar(app, "noteModelProfile");
  app.noteModelProfile(CLOUD, 2000, "r".repeat(1000), "a".repeat(4000));
  const conMedir = app.getExpectedTimeMs(CLOUD, 32000, 2000);
  check(
    "con mediciones, el aviso dice lo que el modelo suele tardar",
    conMedir > 0 && conMedir < sinMedir / 2,
    `${Math.round(conMedir / 1000)} s frente a ${Math.round(sinMedir / 1000)} s`,
  );

  // Y el tiempo de espera sigue cubriendo el techo (nunca se corta antes).
  const timeout = app.getTimeoutMsForModel(CLOUD, true, 32000, 2000);
  check(
    "el tiempo de espera cubre el techo pedido",
    timeout >= sinMedir,
    `tope=${Math.round(timeout / 1000)} s`,
  );
}

// ===================================================================
seccion("E66.6: el codigo lo dice (para que no se deshaga sin querer)");
// ===================================================================
{
  const iTecho = SRC.indexOf("getBudgetCeiling = function");
  const bloque = SRC.slice(iTecho, iTecho + 6000);
  check(
    "la nube tiene su propio tope (maximoNube)",
    /maximoNube/.test(bloque),
  );
  check(
    "que sale del ajuste del usuario por un margen holgado",
    /settings\.maxTokens[\s\S]{0,60}\*\s*8/.test(bloque),
  );
  check(
    "y el techo sigue acotado por el contexto disponible",
    /Math\.min\(disponible/.test(bloque),
  );

  const iAviso = SRC.indexOf("getExpectedTimeMs = function");
  const bloqueAviso = SRC.slice(iAviso, iAviso + 2000);
  check(
    "el aviso de espera usa lo que el modelo REALMENTE entrega",
    /getModelObservedTokens/.test(bloqueAviso),
  );
}

// ===================================================================
const estado = resumen();
process.exit(estado.failed === 0 ? 0 : 1);

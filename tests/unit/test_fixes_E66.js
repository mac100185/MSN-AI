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
    // La clasificacion del escenario (E66): decide el recorte.
    "getEscenarioDeSala",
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
  // E66: el techo sin recorte es el de una sala SOLO nube, asi que se pasan
  // los HERMANOS (los demas participantes). Sin hermanos no se puede saber si
  // la sala es mixta, y entonces el recorte es el prudente (ver E66.8).
  const techo = app.getBudgetCeiling(CLOUD, 2000, [CLOUD], ctx);

  check(
    "el contexto de la nube es el que declara el proveedor",
    ctx === 131072,
    `${ctx}`,
  );
  check(
    "el techo de generacion en la nube es el contexto disponible (sin recorte)",
    techo === 129072,
    `${techo} tokens (contexto 131 072 menos 2 000 del prompt)`,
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
  // E66: en la nube el ajuste `maxTokens` NO recorta (es un limite de
  // hardware local): el techo es el del proveedor. El usuario sigue
  // mandando en lo que SI es suyo: el contexto, el razonamiento y el
  // boton rojo.
  const app = crearAppPresupuesto({ maxTokens: 1024 });
  const techo = app.getBudgetCeiling(
    CLOUD,
    2000,
    [CLOUD],
    app.getContextoNube(CLOUD),
  );
  check(
    "el ajuste maxTokens NO recorta el tope de la nube",
    techo === 129072,
    `${techo} tokens (maxTokens=1024)`,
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

  // E66: en una sala MIXTA, el cloud NO puede usar el contexto del
  // proveedor: el historial es compartido y tiene que caber en el local mas
  // pequeno (si no, los participantes no verian lo mismo).
  const techoMixtoCloud = app.getBudgetCeiling(
    CLOUD,
    2000,
    salaMixta.models,
    ctxMixta,
  );
  check(
    "sala MIXTA: el cloud TAMBien se recorta (manda el local mas pequeno)",
    techoMixtoCloud < 16000,
    `${techoMixtoCloud} tokens (el cloud solo llegaria a ${techoNube})`,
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
seccion("E66.4b: la app sabe en que escenario esta");
// ===================================================================
{
  const app = crearAppPresupuesto();
  montar(app, "getRoomScenario");
  montar(app, "getEscenarioDeSala");
  montar(app, "roomHasLocalLimit");

  check(
    "sala SOLO NUBE -> escenario 'cloud'",
    app.getRoomScenario({ models: [CLOUD, CLOUD_MINI] }) === "cloud",
  );
  check(
    "sala MIXTA -> escenario 'mixed'",
    app.getRoomScenario({ models: [LOCAL, CLOUD] }) === "mixed",
  );
  check(
    "sala SOLO LOCAL -> escenario 'local'",
    app.getRoomScenario({ models: [LOCAL] }) === "local",
  );
  check(
    "chat individual de nube -> 'cloud'",
    app.getRoomScenario({ model: CLOUD }) === "cloud",
  );
  check(
    "chat individual local -> 'local'",
    app.getRoomScenario({ model: LOCAL }) === "local",
  );

  check(
    "el limite fisico solo existe si hay algun local",
    app.roomHasLocalLimit({ models: [CLOUD] }) === false &&
      app.roomHasLocalLimit({ models: [LOCAL, CLOUD] }) === true &&
      app.roomHasLocalLimit({ models: [LOCAL] }) === true,
  );
  check(
    "y la version por lista de modelos dice lo mismo",
    app.getEscenarioDeSala([CLOUD, CLOUD_MINI]) === "cloud" &&
      app.getEscenarioDeSala([LOCAL, CLOUD]) === "mixed" &&
      app.getEscenarioDeSala([LOCAL]) === "local",
  );

  // El escenario MIXTA es el que no se puede tratar ni como nube ni como
  // local: el cloud se recorta (el historial lo manda el local) pero la
  // espera no es la de la CPU.
  check(
    "el escenario MIXTA no se confunde con el cloud",
    app.getEscenarioDeSala([LOCAL, CLOUD]) !== "cloud",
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
  check(
    "el num_predict de la nube se OMITE (lo pone el API de Ollama)",
    /getNumPredictParaEnviar/.test(SRC) &&
      /if \(cloud\) return undefined;/.test(SRC),
  );
  check(
    "no se manda -1 ni 0 (el proxy de la nube los rechaza)",
    !/getNumPredictParaEnviar[\s\S]{0,600}return -1;/.test(SRC) &&
      !/getNumPredictParaEnviar[\s\S]{0,600}return 0;/.test(SRC),
  );
  check(
    "no se inventa un numero de contexto para la nube",
    !/BASE_NUBE/.test(SRC),
    "el limite lo impone el proveedor y es por modelo",
  );
  check(
    "el num_predict se aplica en el chat individual y en la sala",
    /getNumPredictParaEnviar\(chat\.model, firstAttemptNumPredict\)/.test(SRC) &&
      /getNumPredictParaEnviar\(model, firstAttemptNumPredict\)/.test(SRC),
  );
  check(
    "y tambien en los reintentos de la sala",
    /getNumPredictParaEnviar\(model, numPredict\)/.test(SRC),
  );
  check(
    "el techo sigue acotado por el contexto disponible",
    /Math\.min\(disponible/.test(SRC),
  );
  check(
    "el tiempo de espera de la nube es de INACTIVIDAD (no un tope total)",
    /crearRelojDeInactividad/.test(SRC) &&
      /relojInactividad\.tocar\(\)/.test(SRC),
  );
  check(
    "el aviso de espera es CALCULADO (lleva la cantidad en los dos casos)",
    /getAvisoDeEspera = function/.test(SRC) &&
      /getExpectedTimeMs/.test(SRC.slice(SRC.indexOf("getAvisoDeEspera = function"), SRC.indexOf("getAvisoDeEspera = function") + 2000)),
  );
  check(
    "y si no hay mediciones, no inventa: dice el maximo o el aviso generico",
    /chat\.long_wait_generic/.test(SRC) && /chat\.long_wait_max/.test(SRC),
  );

  const iAviso = SRC.indexOf("getExpectedTimeMs = function");
  const bloqueAviso = SRC.slice(iAviso, iAviso + 2000);
  check(
    "el aviso de espera usa lo que el modelo REALMENTE entrega",
    /getModelObservedTokens/.test(bloqueAviso),
  );
}

// ===================================================================
seccion("E66.7: el reloj de inactividad y el aviso generico");
// ===================================================================
{
  const app = crearAppPresupuesto();
  montar(app, "crearRelojDeInactividad");

  // El reloj se rearma con cada trozo: una respuesta larga NO se corta.
  const reloj = app.crearRelojDeInactividad(10000);
  check("el reloj tiene una senal de aborto", !!reloj.signal);
  check("y se puede tocar (reiniciarlo) y cancelar", typeof reloj.tocar === "function" && typeof reloj.cancelar === "function");

  let abortion = false;
  reloj.signal.addEventListener("abort", () => {
    abortion = true;
  });
  reloj.cancelar();
  check("cancelado, no aborta", abortion === false);

  // E66: el reloj TIENE que abortar cuando se cumple la inactividad. Sin
  // esta comprobacion, un reloj que nunca abortara pasaria la suite igual
  // (solo se comprobaba que se podia cancelar).
  //
  // No se espera el tiempo real (el suelo del reloj son 10 s): se sustituye
  // el `setTimeout` global por uno que guarda el callback, y se dispara a
  // mano. El reloj usa el global (no `window.setTimeout`), asi que el
  // sustituto lo ve.
  {
    const realSetTimeout = global.setTimeout;
    const realClearTimeout = global.clearTimeout;
    let armado = null;
    global.setTimeout = (fn, ms) => {
      if (ms >= 10000 && !armado) {
        armado = { fn, ms };
        return 1;
      }
      return realSetTimeout(fn, ms);
    };
    global.clearTimeout = () => {};
    try {
      const r = app.crearRelojDeInactividad(600000);
      let abortado = false;
      r.signal.addEventListener("abort", () => {
        abortado = true;
      });
      check("el reloj arma su temporizador", !!armado, armado ? `${armado.ms} ms` : "no");
      if (armado) armado.fn();
      check("y ABORTA cuando se cumple la inactividad", abortado === true);

      // Tocarlo lo rearma: el temporizador viejo se cancela y se vuelve a armar.
      armado = null;
      const r2 = app.crearRelojDeInactividad(600000);
      r2.tocar();
      check("tocarlo lo rearma", !!armado);
    } finally {
      global.setTimeout = realSetTimeout;
      global.clearTimeout = realClearTimeout;
    }
  }

  // El aviso lleva la CANTIDAD calculada (con la velocidad medida), tanto
  // en la nube como en los locales: el calculo es fiable en los dos.
  montar(app, "getAvisoDeEspera");
  const avisoLocal = app.getAvisoDeEspera(LOCAL, 2304, 1000, 600000);
  check(
    "el aviso lleva la cantidad (el calculo usa la velocidad medida)",
    /\d/.test(avisoLocal),
    avisoLocal.slice(0, 60),
  );
  check(
    "el aviso no es generico: usa el calculo, no una cifra inventada",
    /getAvisoDeEspera/.test(SRC) &&
      /getExpectedTimeMs/.test(SRC) &&
      !/long_wait_minutes[\s\S]{0,400}esNube/.test(SRC),
  );
  // Sin mediciones, no se inventa una cifra.
  //
  // E68: en la NUBE el tope de espera NO es un tope (el reloj es de
  // INACTIVIDAD: se reinicia con cada trozo), asi que un "HASTA 12 minutos"
  // era un numero INVENTADO: el modelo contestaba en 20 segundos (lo
  // reporto la QA el 04/12/2026). Sin mediciones, en la nube se usa el aviso
  // GENERICO (sin cantidad). En un local, el tope SI es real y se dice.
  const appSinMedir = crearAppPresupuesto();
  montar(appSinMedir, "getAvisoDeEspera");
  montar(appSinMedir, "isCloudModel");
  appSinMedir.isCloudModel = (m) => m === CLOUD;
  const avisoSinMedir = appSinMedir.getAvisoDeEspera(CLOUD, 2304, 1000, 600000);
  check(
    "sin mediciones, en la nube NO se inventa una cifra (aviso generico)",
    !/\d+\s*minuto/.test(avisoSinMedir) && !/HASTA/.test(avisoSinMedir),
    avisoSinMedir.slice(0, 60),
  );
  check(
    "y el generico dice que se puede detener con el boton rojo",
    /bot[oó]n rojo/.test(avisoSinMedir),
    avisoSinMedir.slice(0, 60),
  );
}

// ===================================================================
const estado = resumen();
process.exit(estado.failed === 0 ? 0 : 1);

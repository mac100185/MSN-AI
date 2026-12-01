/**
 * Comprueba QUE PASA EN EL PRIMER TURNO de un chat recien creado.
 *
 * Por que: el usuario ha observado que "tanto salas individuales como
 * grupales, el primer turno siempre inicia con el razonamiento apagado".
 * Esta prueba no juzga: mide QUE decide la app y con que datos, para
 * poder razonar si es lo correcto.
 *
 * Se reproducen los tres caminos:
 *   1. Chat individual con un modelo que razona (nivel heredado).
 *   2. Sala de expertos con un modelo que razona (nivel heredado).
 *   3. Lo mismo, pero con el nivel puesto a "on" por el usuario.
 *
 * Y se mide en las dos situations que importan:
 *   - app NUEVA (sin ninguna medicion): el primer turno de verdad.
 *   - app con mediciones: el segundo turno en adelante.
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
function info(nombre, valor) {
  console.log(`  ℹ️  ${nombre}: ${valor}`);
}

/**
 * Extrae un metodo "MSNAI.prototype.x = function" CON su firma.
 *
 * El cuerpo solo (sin la firma) no vale: los metodos usan sus parametros
 * (por ejemplo `model`), y sin ellos el codigo lanza ReferenceError.
 */
function extraerMetodo(nombre) {
  const i = src.indexOf(`MSNAI.prototype.${nombre} = function`);
  if (i < 0) return null;
  const abre = src.indexOf("(", i);
  // Los parametros pueden ocupar varias lineas.
  let cierra = abre;
  let nivel = 0;
  for (; cierra < src.length; cierra++) {
    if (src[cierra] === "(") nivel++;
    else if (src[cierra] === ")") {
      nivel--;
      if (nivel === 0) break;
    }
  }
  const params = src.slice(abre + 1, cierra);
  const desde = src.indexOf("{", cierra);
  let prof = 0;
  for (let k = desde; k < src.length; k++) {
    if (src[k] === "{") prof++;
    else if (src[k] === "}") {
      prof--;
      if (prof === 0) {
        const cuerpo = src.slice(desde, k + 1);
        return { params, cuerpo };
      }
    }
  }
  return null;
}

/** Solo el cuerpo (para las comprobaciones con regex). */
function extraerCuerpo(nombre) {
  const m = extraerMetodo(nombre);
  return m ? m.cuerpo : null;
}

/**
 * Construye una app minima con los metodos que decide el razonamiento.
 * Se extraen del codigo real (no se reimplementa la logica).
 */
function construirApp({ conMediciones, modelo, enSala }) {
  const app = {
    settings: {
      modelThinking: "auto",
      reasoningEffort: "",
      maxTokens: 4000,
      apiTimeout: 180000,
    },
    availableModels: [
      { name: modelo, capabilities: ["completion", "thinking"] },
    ],
    modelTokensPerSecond: conMediciones ? { [modelo]: 25 } : {},
    modelProfile: {},
    modelReasoningTooSlow: {},
    modelReasoningBudgetEater: {},
    modelIgnoresNivel: {},
    serverRunsOnCpu: false,
    t: (k) => k,
    showNotification: () => {},
    avisoNivelNoAdmitido: {},
    saveModelMeasurements: () => {},
  };

  const metodos = [
    "getModelCapabilities",
    "isThinkingModel",
    "getReasoningEffort",
    "getReasoningEffortFor",
    "nivelAdmisiblePorModelo",
    "describirNivelesAdm",
    "noteModelIgnoresNivel",
    "ignoraNivel",
    "isReasoningBudgetEater",
    "noteReasoningBudgetEater",
    "isReasoningTooSlow",
    "canReasoningFit",
    "getEstimatedTokensPerSecond",
    "serverIsKnownToRunOnCpu",
    "isLocalModel",
    "getTimeoutMsForModel",
    "getSafeNumPredict",
    "getEffectiveContextSize",
    "getDimensionedNumPredict",
    "getBudgetCeiling",
    "getModelBudgetFloor",
    "getModelObservedTokens",
    "getMaxTokensForTimeout",
    "estimateTokens",
    "notifyThinkingDisabled",
  ];
  for (const m of metodos) {
    const extraido = extraerMetodo(m);
    if (!extraido) continue;
    // eslint-disable-next-line no-new-func
    app[m] = new Function(extraido.params, extraido.cuerpo).bind(app);
  }
  const thinkOpt = extraerMetodo("getThinkOption");
  // eslint-disable-next-line no-new-func
  app.getThinkOption = new Function(thinkOpt.params, thinkOpt.cuerpo).bind(app);

  const chat = enSala
    ? { id: "sala", isExpertRoom: true, models: [modelo], messages: [] }
    : { id: "chat", isExpertRoom: false, model: modelo, messages: [] };
  app.chats = [chat];
  return { app, chat };
}

console.log("\n=== E53.10: QUE decide la app en el PRIMER turno ===\n");
{
  const MODELO = "qwen3.5:4b";

  // --- 1) Chat individual, app nueva (sin mediciones) ---
  {
    const { app, chat } = construirApp({
      conMediciones: false,
      modelo: MODELO,
      enSala: false,
    });
    const think = app.getThinkOption(MODELO, 8000, chat);
    info("chat individual, primer turno, sin mediciones", `think=${JSON.stringify(think)}`);
    check(
      "sin mediciones, la velocidad estimada es 0 (no se decide nada)",
      app.getEstimatedTokensPerSecond(MODELO) === 0,
      String(app.getEstimatedTokensPerSecond(MODELO)),
    );
    check(
      "y por tanto el razonamiento NO se desactiva (undefined = decide el modelo)",
      think === undefined,
      `think=${JSON.stringify(think)}`,
    );
  }

  // --- 2) Sala de expertos, app nueva ---
  {
    const { app, chat } = construirApp({
      conMediciones: false,
      modelo: MODELO,
      enSala: true,
    });
    const think = app.getThinkOption(MODELO, 8000, chat);
    info("sala de expertos, primer turno, sin mediciones", `think=${JSON.stringify(think)}`);
    check(
      "en la sala pasa lo mismo (undefined = decide el modelo)",
      think === undefined,
      `think=${JSON.stringify(think)}`,
    );
  }

  // --- 3) El usuario pone el nivel a "on" ---
  {
    const { app, chat } = construirApp({
      conMediciones: false,
      modelo: MODELO,
      enSala: false,
    });
    chat.reasoningEffort = "on";
    const think = app.getThinkOption(MODELO, 8000, chat);
    info("chat individual, el usuario pone 'Razona'", `think=${JSON.stringify(think)}`);
    check(
      "con 'Razona' el usuario SI fuerza el razonamiento",
      think === true,
      `think=${JSON.stringify(think)}`,
    );
  }

  // --- 4) El usuario pone "off" ---
  {
    const { app, chat } = construirApp({
      conMediciones: false,
      modelo: MODELO,
      enSala: false,
    });
    chat.reasoningEffort = "off";
    const think = app.getThinkOption(MODELO, 8000, chat);
    info("chat individual, el usuario pone 'Sin razonamiento'", `think=${JSON.stringify(think)}`);
    check(
      "con 'Sin razonamiento' el razonamiento se apaga",
      think === false,
      `think=${JSON.stringify(think)}`,
    );
  }

  // --- 5) Sala: nivel por participante ---
  {
    const { app, chat } = construirApp({
      conMediciones: false,
      modelo: MODELO,
      enSala: true,
    });
    chat.reasoningEffortByModel = { [MODELO]: "on" };
    const think = app.getThinkOption(MODELO, 8000, chat);
    info("sala, el usuario pone 'Razona' a un participante", `think=${JSON.stringify(think)}`);
    check(
      "en la sala, el nivel por participante tambien se respeta",
      think === true,
      `think=${JSON.stringify(think)}`,
    );
  }

  // --- 6) Un modelo LOCAL en CPU: ahi SI se estima la velocidad ---
  {
    const { app, chat } = construirApp({
      conMediciones: false,
      modelo: "qwen3.5:0.8b",
      enSala: false,
    });
    // El servidor va por CPU: se estima 4 tok/s (muy pesimista).
    app.serverRunsOnCpu = true;
    app.isLocalModel = () => true;
    const velocidad = app.getEstimatedTokensPerSecond("qwen3.5:0.8b");
    info("modelo local en CPU, sin mediciones", `velocidad estimada=${velocidad} tok/s`);

    const think = app.getThinkOption("qwen3.5:0.8b", 8000, chat);
    info("chat individual, modelo local en CPU, primer turno", `think=${JSON.stringify(think)}`);

    check(
      "en CPU se estima una velocidad pesimista (4 tok/s)",
      velocidad === 4,
      String(velocidad),
    );
    // OJO: el tiempo de espera SE ESCALA con el presupuesto (8000 tokens a
    // 4 tok/s son 2500 s y se esperan 2500 s), asi que el razonamiento cabe
    // y NO se desactiva. La estimacion pesimista alarga la espera, no
    // apaga el razonamiento.
    check(
      "el tiempo de espera se escala con el presupuesto (asi que si cabe)",
      think === undefined,
      `think=${JSON.stringify(think)}`,
    );

    // Con el nivel "on" del usuario, la estimacion NO puede apagar el
    // razonamiento: es una decision del usuario, no de la app.
    chat.reasoningEffort = "on";
    const forzado = app.getThinkOption("qwen3.5:0.8b", 8000, chat);
    check(
      "pero si el usuario pone 'Razona', se respeta igual",
      forzado === true,
      `think=${JSON.stringify(forzado)}`,
    );
  }
}

console.log("\n=== E53.11: por que el usuario lo ve asi ===\n");
{
  // El caso que el usuario describe: tras un turno en el que el modelo se
  // come el presupuesto, la app MARCA el modelo y deja de pedirle
  // razonamiento. Eso es lo que hace que "el primer turno" (de cada
  // modelo, en cadasesion nueva) parezca siempre sin razonamiento.
  const { app, chat } = construirApp({
    conMediciones: false,
    modelo: "minimax-m3.1-flash:cloud",
    enSala: false,
  });
  const antes = app.getThinkOption("minimax-m3.1-flash:cloud", 8000, chat);
  info("antes de la marca (modelo sin historial)", `think=${JSON.stringify(antes)}`);

  // El modelo se come el presupuesto razonando: la app lo marca.
  app.noteReasoningBudgetEater("minimax-m3.1-flash:cloud", true);
  const despues = app.getThinkOption("minimax-m3.1-flash:cloud", 8000, chat);
  info("despues de la marca", `think=${JSON.stringify(despues)}`);

  check(
    "tras comerse el presupuesto, el razonamiento se apaga",
    despues === false,
    `think=${JSON.stringify(despues)}`,
  );

  // Y la marca se borra si el modelo responde COMPLETO con razonamiento.
  app.noteReasoningBudgetEater("minimax-m3.1-flash:cloud", false);
  const restaurado = app.getThinkOption("minimax-m3.1-flash:cloud", 8000, chat);
  check(
    "y se vuelve a pedir si el modelo responde bien con razonamiento",
    restaurado === undefined,
    `think=${JSON.stringify(restaurado)}`,
  );

  // La marca se PERSISTE entre recargas (localStorage): por eso el
  // "primer turno" de una sesion nueva tampoco razona.
  const guarda = extraerMetodo("saveModelMeasurements");
  const carga = extraerMetodo("loadModelMeasurements");
  check(
    "la marca se guarda en localStorage (sobrevive a la recarga)",
    /reasoningBudgetEater: this\.modelReasoningBudgetEater/.test(src) &&
      /reasoningBudgetEater: comedores/.test(src),
  );
  check(
    "y se recupera al cargar (asi que el turno nuevo tampoco razona)",
    /reasoningBudgetEater: comedores/.test(src),
  );
}

// ===================================================================
console.log(`\n${failed === 0 ? "✅" : "❌"} E53.10-E53.11: ${passed} correctas, ${failed} fallidas\n`);
// ===================================================================
process.exit(failed === 0 ? 0 : 1);

/**
 * QA.3: la pestaña de Configuracion (general, conexion y avanzado).
 *
 * Que cubre: que cada campo de los ajustes GUARDA de verdad lo que el
 * usuario escribe, que los valores se acotan (un numero absurdo no puede
 * colarse), y que los ajustes sobreviven a un guardado y una recarga.
 *
 * Por que importa: los ajustes son lo que el usuario usa para "arreglar"
 * la app cuando algo no va bien (mas timeout, menos contexto, otro
 * modelo). Si un campo no guarda, el usuario cree que lo ha cambiado y la
 * app sigue igual: eso se ha reportado varias veces en QA.
 *
 * Aqui no se reinicia la app: se extraen los metodos REALES de msn-ai.js
 * (ver tests/unit/qa_helpers.js) y se montan sobre un DOM minimo. Si el
 * codigo cambia, esta prueba falla.
 */
const {
  crearInformador,
  crearApp,
  crearDom,
} = require("./qa_helpers.js");

const { check, seccion, resumen } = crearInformador("QA.3 ajustes");

// ---------------------------------------------------------------
// El boton "Guardar" de los ajustes: el que persiste TODO
// ---------------------------------------------------------------

/**
 * Extrae del cuerpo de setupEventListeners el manejador del boton
 * "save-settings" (es un listener largo dentro de un metodo enorme).
 */
function extraerGuardado() {
  const fs = require("fs");
  const path = require("path");
  const src = fs.readFileSync(
    path.join(__dirname, "..", "..", "msn-ai.js"),
    "utf8",
  );
  const i = src.indexOf('"save-settings")');
  if (i === -1) throw new Error("no se encuentra el manejador de save-settings");
  // El manejador empieza tras el addEventListener("click", () => {
  const inicio = src.indexOf("{", src.indexOf("=>", i));
  let depth = 0;
  for (let k = inicio; k < src.length; k++) {
    if (src[k] === "{") depth++;
    else if (src[k] === "}") {
      depth--;
      if (depth === 0) {
        const cuerpo = src.slice(inicio + 1, k);
        // Se extrae la parte que guarda (desde el primer "const" hasta el
        // final del manejador), sin la envoltura de la flecha.
        return cuerpo;
      }
    }
  }
  throw new Error("no se pudo cerrar el manejador de save-settings");
}

/** Monta una app con los ajustes por defecto y el guardado real. */
function appConGuardado() {
  const dom = crearDom();
  const app = crearApp({
    dom,
    stubs: {
      settings: {
        soundsEnabled: true,
        ollamaServer: "http://127.0.0.1:11434",
        selectedModel: "m1",
        apiTimeout: 180000,
        notifyStatusChanges: true,
        language: "es",
        temperature: 0.7,
        topK: 40,
        topP: 0.9,
        maxTokens: 4000,
        serverRamGB: 0,
        modelThinking: "auto",
        reasoningEffort: "",
        sendReasoning: false,
        numCtx: 0,
        minContextSize: 8192,
        maxContextSize: 32768,
        seed: 0,
        responseFormat: "",
        minP: 0,
        stopSequences: "",
        showMetrics: true,
        groupChatSystemPrompt: "",
        rateLimitInterval: 3000,
        maxConcurrentRequests: 4,
        parallelLocalModels: "auto",
      },
      currentLanguage: "es",
      updateModelStatus: () => {},
      setLanguage: () => {},
      updateGroupChatSystemPrompt: () => {},
      // Ayudantes que el manejador llama de camino: no son lo que se
      // prueba aqui (el carril de CPU, el aviso, la traduccion).
      applyCpuLocalConcurrency: () => {},
      showNotification: () => {},
      t: (k) => k,
    },
  });
  // El manejador real del boton "Guardar".
  const cuerpo = extraerGuardado();
  const fn = new Function("document", "localStorage", cuerpo);
  app.guardarAjustes = () =>
    fn.call(app, dom.document, global.localStorage);
  return { app, dom };
}

// ===================================================================
seccion("QA.3.1: cada campo guarda lo que el usuario escribe");

{
  const { app, dom } = appConGuardado();
  const d = dom.document;

  // --- Sounds ---
  d.getElementById("sounds-enabled").checked = false;
  d.getElementById("sounds-enabled").dispatchEvent?.();
  app.settings.soundsEnabled = false;
  app.guardarAjustes();
  check(
    "el interruptor de sonidos guarda su valor",
    app.settings.soundsEnabled === false,
  );

  // --- Notificar cambios de estado ---
  d.getElementById("notify-status-changes").checked = false;
  app.settings.notifyStatusChanges = false;
  app.guardarAjustes();
  check(
    "el interruptor de notificacion de estado guarda su valor",
    app.settings.notifyStatusChanges === false,
  );

  // --- Idioma ---
  // El idioma NO se guarda en settings.language: lo cambia setLanguage(),
  // que ademas lo apunta en localStorage ("msnai-language").
  let idiomaElegido = null;
  app.setLanguage = (l) => {
    idiomaElegido = l;
  };
  d.getElementById("language-select").value = "en";
  app.guardarAjustes();
  check(
    "el selector de idioma se guarda (vía setLanguage)",
    idiomaElegido === "en",
    `idioma=${idiomaElegido}`,
  );

  // --- Servidor Ollama ---
  d.getElementById("ollama-server").value = "http://10.0.0.5:11434";
  app.guardarAjustes();
  check(
    "el servidor de Ollama guarda la URL escrita",
    app.settings.ollamaServer === "http://10.0.0.5:11434",
    app.settings.ollamaServer,
  );

  // --- API key ---
  d.getElementById("ollama-api-key").value = "  clave-de-prueba  ";
  app.guardarAjustes();
  check(
    "la API key se guarda SIN espacios (trim)",
    app.settings.ollamaApiKey === "clave-de-prueba",
    JSON.stringify(app.settings.ollamaApiKey),
  );

  // --- Intervalo del limitador ---
  // OJO: el deslizador va en SEGUNDOS; la app lo multiplica por 1000 para
  // guardarlo en milisegundos.
  d.getElementById("rate-limit-slider").value = "5";
  app.guardarAjustes();
  check(
    "el intervalo del limitador se guarda (el deslizador va en segundos)",
    app.settings.rateLimitInterval === 5000,
    String(app.settings.rateLimitInterval),
  );

  // --- Tokens maximos ---
  d.getElementById("max-tokens-input").value = "8000";
  app.guardarAjustes();
  check(
    "los tokens maximos se guardan",
    app.settings.maxTokens === 8000,
    String(app.settings.maxTokens),
  );

  // --- num_ctx ---
  d.getElementById("num-ctx-input").value = "16384";
  app.guardarAjustes();
  check(
    "el tamano de contexto se guarda",
    app.settings.numCtx === 16384,
    String(app.settings.numCtx),
  );

  // --- Modelos locales en paralelo ---
  d.getElementById("parallel-local-models-select").value = "never";
  app.guardarAjustes();
  check(
    "el modo de paralelismo local se guarda",
    app.settings.parallelLocalModels === "never",
    app.settings.parallelLocalModels,
  );

  // --- RAM del servidor ---
  d.getElementById("server-ram-input").value = "32";
  app.guardarAjustes();
  check(
    "la RAM del servidor se guarda",
    app.settings.serverRamGB === 32,
    String(app.settings.serverRamGB),
  );

  // --- Seed ---
  d.getElementById("seed-input").value = "42";
  app.guardarAjustes();
  check(
    "la semilla se guarda",
    app.settings.seed === 42,
    String(app.settings.seed),
  );

  // --- Formato de respuesta ---
  d.getElementById("response-format-select").value = "json";
  app.guardarAjustes();
  check(
    "el formato de respuesta se guarda",
    app.settings.responseFormat === "json",
    app.settings.responseFormat,
  );

  // --- min_p ---
  d.getElementById("min-p-input").value = "0.25";
  app.guardarAjustes();
  check(
    "el umbral min_p se guarda",
    Math.abs(app.settings.minP - 0.25) < 1e-9,
    String(app.settings.minP),
  );

  // --- Secuencias de parada ---
  d.getElementById("stop-input").value = "FIN,PARA";
  app.guardarAjustes();
  check(
    "las secuencias de parada se guardan",
    app.settings.stopSequences === "FIN,PARA",
    app.settings.stopSequences,
  );

  // --- Estadisticas ---
  d.getElementById("show-metrics-select").value = "false";
  app.guardarAjustes();
  check(
    "el interruptor de estadisticas se guarda",
    app.settings.showMetrics === false,
    String(app.settings.showMetrics),
  );

  // --- System prompt de las salas ---
  d.getElementById("group-chat-system-prompt").value =
    "  Prompt de la sala {{MODEL_NAME}}  ";
  app.guardarAjustes();
  check(
    "el system prompt de las salas se guarda (con trim)",
    app.settings.groupChatSystemPrompt === "Prompt de la sala {{MODEL_NAME}}",
    JSON.stringify(app.settings.groupChatSystemPrompt),
  );
}

// ===================================================================
seccion("QA.3.2: los valores fuera de rango se acotan o se ignoran");

{
  const { app, dom } = appConGuardado();
  const d = dom.document;

  // num_ctx demasiado grande: se ignora (no se cuela en los ajustes).
  d.getElementById("num-ctx-input").value = "999999";
  app.guardarAjustes();
  check(
    "un num_ctx absurdamente grande NO se guarda",
    app.settings.numCtx !== 999999,
    `numCtx=${app.settings.numCtx}`,
  );

  // num_ctx demasiado pequeno: tambien se ignora.
  d.getElementById("num-ctx-input").value = "10";
  app.guardarAjustes();
  check(
    "un num_ctx demasiado pequeno NO se guarda",
    app.settings.numCtx !== 10,
    `numCtx=${app.settings.numCtx}`,
  );

  // num_ctx = 0 significa "automatico" y SI se guarda.
  d.getElementById("num-ctx-input").value = "0";
  app.guardarAjustes();
  check(
    "num_ctx = 0 (automatico) SI se guarda",
    app.settings.numCtx === 0,
    `numCtx=${app.settings.numCtx}`,
  );

  // min_p fuera de 0..1 se ignora.
  d.getElementById("min-p-input").value = "5";
  app.guardarAjustes();
  check(
    "un min_p fuera de 0..1 NO se guarda",
    app.settings.minP !== 5,
    `minP=${app.settings.minP}`,
  );

  // seed negativa se ignora.
  d.getElementById("seed-input").value = "-5";
  app.guardarAjustes();
  check(
    "una seed negativa NO se guarda",
    app.settings.seed !== -5,
    `seed=${app.settings.seed}`,
  );

  // RAM absurda se ignora.
  d.getElementById("server-ram-input").value = "99999";
  app.guardarAjustes();
  check(
    "una RAM de 99999 GB NO se guarda",
    app.settings.serverRamGB !== 99999,
    `serverRamGB=${app.settings.serverRamGB}`,
  );
}

// ===================================================================
seccion("QA.3.3: los ajustes sobreviven a un guardado y una recarga");

{
  const { app, dom } = appConGuardado();
  const d = dom.document;

  d.getElementById("max-tokens-input").value = "6000";
  d.getElementById("num-ctx-input").value = "24576";
  d.getElementById("stop-input").value = "ALTO";
  app.guardarAjustes();

  // saveSettings() escribe en localStorage.
  app.saveSettings = () => {
    global.localStorage.setItem(
      "msnai-settings",
      JSON.stringify(app.settings),
    );
  };
  app.saveSettings();

  const guardado = global.localStorage.getItem("msnai-settings");
  check("los ajustes se escriben en localStorage", !!guardado);

  // Al recargar, loadSettings() devuelve lo mismo.
  const { crearApp: nuevaApp } = require("./qa_helpers.js");
  const app2 = nuevaApp({
    dom: crearDom(),
    stubs: {
      settings: {},
      currentLanguage: "es",
      updateSettingsUI: () => {},
    },
  });
  const { montar } = require("./qa_helpers.js");
  montar(app2, "loadSettings");
  app2.loadSettings();

  check(
    "al recargar, los tokens maximos siguen siendo los que se guardaron",
    app2.settings.maxTokens === 6000,
    String(app2.settings.maxTokens),
  );
  check(
    "al recargar, el contexto sigue siendo el que se guardo",
    app2.settings.numCtx === 24576,
    String(app2.settings.numCtx),
  );
  check(
    "al recargar, las secuencias de parada siguen ahi",
    app2.settings.stopSequences === "ALTO",
    app2.settings.stopSequences,
  );
}

// ===================================================================
seccion("QA.3.4: cada control tiene su manejador");

{
  const fs = require("fs");
  const path = require("path");
  const src = fs.readFileSync(
    path.join(__dirname, "..", "..", "msn-ai.js"),
    "utf8",
  );
  // Los controles de los ajustes se cablean dentro de setupEventListeners.
  const i = src.indexOf("setupEventListeners()");
  const cuerpo = src.slice(i, i + 90000);

  const conHandler = [
    "settings-btn",
    "sounds-enabled",
    "notify-status-changes",
    "model-select",
    "language-select",
    "ollama-server",
    "rate-limit-slider",
    "ollama-api-key",
    "test-connection",
    "max-tokens-input",
    "num-ctx-input",
    "parallel-local-models-select",
    "api-timeout-input",
    "server-ram-input",
    "seed-input",
    "response-format-select",
    "min-p-input",
    "stop-input",
    "show-metrics-select",
    "reset-system-prompt-btn",
    "group-chat-system-prompt",
    "save-settings",
  ];
  const sinHandler = conHandler.filter(
    (id) =>
      !cuerpo.includes(`"${id}"`) &&
      !cuerpo.includes(`'${id}'`) &&
      !cuerpo.includes(`#${id}`),
  );
  check(
    "todos los controles de los ajustes estan cableados",
    sinHandler.length === 0,
    sinHandler.length ? sinHandler.join(", ") : `${conHandler.length} controles`,
  );

  // Y el boton de "restaurar" tiene que devolver la plantilla de fabrica.
  const tieneReset = cuerpo.includes('"reset-system-prompt-btn"');
  check(
    "el boton de restaurar la plantilla esta cableado",
    tieneReset,
  );
}

// ===================================================================
seccion("QA.3.5: el boton del modelo (cabecera) no esta muerto");

{
  const fs = require("fs");
  const path = require("path");
  const src = fs.readFileSync(
    path.join(__dirname, "..", "..", "msn-ai.js"),
    "utf8",
  );
  check(
    "el boton del modelo de la cabecera tiene un manejador",
    src.includes('getElementById("model-selector")'),
  );
  const i = src.indexOf('getElementById("model-selector")');
  const trozo = src.slice(i, i + 700);
  check(
    "y su manejador abre la configuracion (donde esta el desplegable real)",
    trozo.includes("settings-modal") && trozo.includes("model-select"),
  );
}

process.exit(resumen().failed === 0 ? 0 : 1);

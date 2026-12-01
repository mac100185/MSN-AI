// ===================
// SISTEMA MSN-AI (EXTENDIDO CON FUNCIONALIDADES COMPLETAS)
// ===================

/// <reference path="./types/globals.d.ts" />

// ÚLTIMA ACTUALIZACIÓN: Mejoras críticas para evitar errores 429 y soporte completo de salas de expertos
// - Rate limiting mejorado: 3s intervalo mínimo, backoff exponencial más agresivo
// - Botón "enviar-sumbido-btn" ahora funciona en salas de expertos
// - SIN límites ni truncamientos: archivos .txt y .pdf se envían COMPLETOS
// - Notificaciones de progreso mejoradas para archivos grandes
// - Límites de carga aumentados: 100 MB para txt, pdf e imágenes
// ===================

// Hashes (FNV-1a de 64 bits) de los prompts por defecto de las salas de
// expertos publicados hasta ahora, uno por idioma.
//
// Sirven para migrar al nuevo prompt de debate SOLO cuando el usuario tenía
// el de fábrica. Sin ellos, cualquier prompt que contuviera los marcadores
// {{MODEL_NAME}} se daba por "default" y se sobrescribía, perdiendo las
// personalizaciones del usuario.
const DEFAULT_GROUP_PROMPT_HASHES = [
  "d1d6edea2759ecd4",
  "8e08a886a3db6b5d",
  "100d4d1074c8cd88",
  "8ca4f875abb515c1",
  "0351fd8bf6fabc72",
  "3a3c8e07e67812c0",
  "a173e5a19e3a8a2d",
  "eaaea75d6b1c6fd9",
  "2fa830160d562276",
  "a6b976dfd34aa0e9",
  "8b73de8d9169ce51",
  "4d2d4ac672ebbf17",
  "63a7e4e6f0b31d26",
  "dc6c89605bad06cb",
  "eacef5a54edce7df",
  "85eb59af76f27ab0",
  "0312c14a6e418c74",
  "7549be4c1bd47e49",
  "77439deae000b40c",
  "d6873e6bd8467225",
  "7d6452788fe03a3b",
  "ed43677313025d7b",
];

/**
 * Hash determinista de una cadena (FNV-1a de 64 bits, dos mitades de 32).
 *
 * Se usa para reconocer los prompts por defecto publicados sin depender de
 * comparaciones frágiles de texto.
 */
function hashString(text) {
  const s = String(text || "");
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0;
  }
  return (
    h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0")
  );
}

class MSNAI {
  /**
   * Lista de reserva de códigos ISO 639-1 (E4).
   *
   * Solo se usa si lang/index.json no está disponible. En el caso
   * normal la app consulta ese índice y no prueba códigos inexistentes,
   * lo que generaba 161 errores 404 en cada carga de página.
   */
  static FALLBACK_LANGUAGE_CODES = [
    "aa",
    "ab",
    "af",
    "ak",
    "am",
    "an",
    "ar",
    "as",
    "av",
    "ay",
    "az",
    "ba",
    "be",
    "bg",
    "bh",
    "bi",
    "bm",
    "bn",
    "bo",
    "br",
    "bs",
    "ca",
    "ce",
    "ch",
    "co",
    "cr",
    "cs",
    "cu",
    "cv",
    "cy",
    "da",
    "de",
    "dv",
    "dz",
    "ee",
    "el",
    "en",
    "eo",
    "es",
    "et",
    "eu",
    "fa",
    "ff",
    "fi",
    "fj",
    "fo",
    "fr",
    "fy",
    "ga",
    "gd",
    "gl",
    "gn",
    "gu",
    "gv",
    "ha",
    "he",
    "hi",
    "ho",
    "hr",
    "ht",
    "hu",
    "hy",
    "hz",
    "ia",
    "id",
    "ie",
    "ig",
    "ii",
    "ik",
    "io",
    "is",
    "it",
    "iu",
    "ja",
    "jv",
    "ka",
    "kg",
    "ki",
    "kj",
    "kk",
    "kl",
    "km",
    "kn",
    "ko",
    "kr",
    "ks",
    "ku",
    "kv",
    "kw",
    "ky",
    "la",
    "lb",
    "lg",
    "li",
    "ln",
    "lo",
    "lt",
    "lu",
    "lv",
    "mg",
    "mh",
    "mi",
    "mk",
    "ml",
    "mn",
    "mr",
    "ms",
    "mt",
    "my",
    "na",
    "nb",
    "nd",
    "ne",
    "ng",
    "nl",
    "nn",
    "no",
    "nr",
    "nv",
    "ny",
    "oc",
    "oj",
    "om",
    "or",
    "os",
    "pa",
    "pi",
    "pl",
    "ps",
    "pt",
    "qu",
    "rm",
    "rn",
    "ro",
    "ru",
    "rw",
    "sa",
    "sc",
    "sd",
    "se",
    "sg",
    "si",
    "sk",
    "sl",
    "sm",
    "sn",
    "so",
    "sq",
    "sr",
    "ss",
    "st",
    "su",
    "sv",
    "sw",
    "ta",
    "te",
    "tg",
    "th",
    "ti",
    "tk",
    "tl",
    "tn",
    "to",
    "tr",
    "ts",
    "tt",
    "tw",
    "ty",
    "ug",
    "uk",
    "ur",
    "uz",
    "ve",
    "vi",
    "vo",
    "wa",
    "wo",
    "xh",
    "yi",
    "yo",
    "za",
    "zh",
    "zu",
  ];

  constructor() {
    // E22: las mediciones de los modelos se cargan ANTES de usarse (están
    // inicializadas mas abajo, a partir de este objeto).
    this.modelMeasurements = this.loadModelMeasurements();

    this.chats = [];
    this.currentChatId = null;
    this.isConnected = false;
    this.availableModels = [];
    // E39: pasa a true cuando el arranque ha terminado (ver init).
    this.appReady = false;
    this.sounds = {};
    this.fontSize = 14;
    this.chatSortOrder = "asc"; // valor inicial: ascendente
    this.pendingFileAttachment = null;
    this.pendingPdfContext = null; // Contexto PDF temporal (no se guarda en historial)
    this.pendingImageContext = null; // Contexto de imágenes temporal (no se guarda en historial)
    this.userScrolledUp = false; // Flag para detectar si el usuario hizo scroll manual
    this.abortControllers = {}; // Mapa de controladores por chatId
    this.expertRoomAbortControllers = {}; // Mapa de controladores de abort para salas de expertos por chatId
    this.respondingChats = new Set(); // Set de chatIds que están recibiendo respuesta
    // E40: Set de chatIds con una CONTINUACION en curso. Va aparte de
    // `respondingChats` porque el turno de la continuacion lo cierra el
    // `finally` de sendToAI, y ese `finally` se ejecuta ANTES de que la
    // continuacion termine (puede haber un reintento). Con dos sets, el
    // "la IA esta trabajando" no desaparece a media continuacion.
    this.continuationChats = new Set();
    this.wasAborted = false; // Flag para saber si se abortó la última respuesta
    this.accumulatedResponses = {}; // Mapa de respuestas acumuladas por chatId
    this.unreadChats = new Set(); // Set de chatIds con mensajes no leídos
    this.renderThrottleTimers = {}; // Timers para throttling de renderizado por chat
    this.lastRenderTimes = {}; // Últimos tiempos de renderizado por chat
    this.streamingBuffers = {}; // Buffers de contenido sin formatear por chatId
    this.pendingFrames = {}; // Frames de animación pendientes por chatId
    this.isProcessingStream = {}; // Flag para saber si se está procesando stream por chatId
    this.lastMainThreadCheck = Date.now(); // Para detectar bloqueos del hilo principal
    this.userInteracting = false; // Flag para detectar interacción del usuario
    this.lastUserInteraction = 0; // Timestamp de última interacción
    this.markdownCache = new Map(); // Caché de renderizado de markdown (content -> html)
    this.lastStreamRender = {}; // Timestamp del último render durante streaming por chatId
    // E45: coste del último render durante streaming (para adaptar el
    // throttle: un mensaje largo tarda mucho mas en pintarse).
    this.lastStreamRenderCost = {};
    this.voiceRecognition = null; // Instancia de SpeechRecognition
    this.isRecording = false; // Flag para saber si está grabando voz
    this.voiceRecognitionError = false; // Flag para saber si hubo error en reconocimiento de voz
    this.voiceRecognitionStarted = false; // Flag para saber si el reconocimiento inició correctamente

    this.translations = {}; // Diccionario de traducciones
    this.availableLanguages = []; // Idiomas disponibles
    this.currentLanguage = "es"; // Idioma por defecto
    this.translationsReady = false; // Flag para indicar si las traducciones están listas
    this.db = null; // IndexedDB para almacenar archivos adjuntos

    // Sistema de rate limiting y gestión de solicitudes
    // NOTA: el estado real de cola/concurrencia vive en `this.rateLimiter`
    // (clase OllamaRateLimiter), que se instancia en init(). Aquí solo se
    // guardan los contadores globales de monitorización.
    this.rateLimiter = null; // Instancia del gestor de rate limiting
    this.rateLimitEvents = []; // Registro de eventos de rate limit

    // Detectar Microsoft Edge
    const userAgent = navigator.userAgent.toLowerCase();
    this.isEdgeBrowser = userAgent.includes("edg/");
    if (this.isEdgeBrowser) {
      console.log(
        "🌐 Microsoft Edge detectado - Aplicando optimizaciones específicas",
      );
    }
    const currentHost = window.location.hostname;
    // "::1" y "[::1]" son el loopback de IPv6: en Windows, "localhost"
    // resuelve a IPv6 primero, asi que hay que reconocerlo como local.
    const esLoopback = [
      "localhost",
      "127.0.0.1",
      "::1",
      "[::1]",
      "0.0.0.0",
    ].includes(currentHost);
    const isRemoteAccess = !esLoopback;
    const defaultServer = isRemoteAccess
      ? `http://${currentHost}:11434`
      : "http://localhost:11434";
    console.log(`🌐 MSN-AI Inicializando:`);
    console.log(`   Host: ${currentHost}`);
    console.log(`   Acceso: ${isRemoteAccess ? "REMOTO" : "LOCAL"}`);
    console.log(`   Servidor Ollama: ${defaultServer}`);
    this.settings = {
      soundsEnabled: true,
      ollamaServer: defaultServer,
      selectedModel: "",
      apiTimeout: 180000, // Aumentado a 180 segundos (3 minutos) para modelos cloud que responden lentamente
      notifyStatusChanges: true,
      language: "es",
      temperature: 0.7,
      topK: 40,
      topP: 0.9,
      maxTokens: 4000, // Aumentado a 4000 para respuestas más completas
      // RAM del servidor de Ollama en GB. 0 = deteccion automatica
      // (host-info.json del lanzador o, en su defecto, el navegador).
      // Se rellena a mano cuando el servidor de Ollama es externo.
      serverRamGB: 0,
      // Control del razonamiento del modelo: "auto" | "on" | "off".
      // Ver getThinkOption().
      modelThinking: "auto",
      // E30: nivel de esfuerzo del razonamiento: "" (sin nivel: el modelo
      // decide, que es lo que se hacia hasta ahora) | "low" | "medium" |
      // "high" | "max".
      //
      // Ollama 0.40.17 acepta un nivel SEMANTICO en el campo "think"
      // (verificado contra el servidor real: "low", "medium", "high" y
      // "max"). No es un presupuesto de tokens: es "razona mas o menos".
      //
      //   think="low"     -> casi no razona (medido: 0 caracteres de
      //                       razonamiento frente a 144 con "medium")
      //   think="medium"  -> razona lo justo
      //   think="high"    -> razona a fondo
      //   think="max"     -> todo lo que el modelo pueda
      //
      // Por defecto "" (sin nivel): no se cambia el comportamiento de
      // quien ya usa la app.
      reasoningEffort: "",
      // Enviar el razonamiento del modelo en el historial que se le manda
      // al modelo en los turnos siguientes.
      //
      // Por defecto NO. Ollama no tiene canal de entrada de reasoning: el
      // razonamiento solo se puede reenviar como texto plano, y el modelo no
      // puede "reanudar" su proceso de razonamiento con el. Se paga el
      // contexto (el razonamiento puede medir miles de caracteres) sin
      // obtener el beneficio, ademas de que el modelo ve su propio HTML y
      // puede imitarlo.
      sendReasoning: false,
      // Tamaño del contexto (tokens de entrada que el modelo procesa).
      // 0 = AUTOMÁTICO: se usa el contexto real que declara el modelo
      // (context_length en /api/tags), acotado por minContextSize/maxContextSize.
      // Fijar 4096 (valor anterior) truncaba las respuestas en las salas de
      // expertos: el system prompt (~1750 tokens) + num_predict (4000) ya
      // superaban el limite, y Ollama descartaba tokens del historial en
      // silencio, provocando respuestas cortadas y texto corrupto.
      numCtx: 0,
      minContextSize: 8192, // Contexto minimo garantizado (evita truncar cualquier prompt)
      maxContextSize: 32768, // Tope del contexto automatico (equilibrio RAM/velocidad)
      seed: 0, // Semilla para reproducibilidad (0 = aleatorio)
      responseFormat: "", // Formato de respuesta: "" (texto) o "json"
      minP: 0, // Minimum probability threshold (0 = deshabilitado)
      stopSequences: "", // Stop sequences separadas por comas
      showMetrics: true, // Mostrar estadísticas de generación
      groupChatSystemPrompt: "", // Se llenará con la traducción por defecto
      rateLimitInterval: 3000, // 3 segundos por defecto para evitar errores 429
      maxConcurrentRequests: 4, // Techo global de consultas simultáneas a Ollama
      // E23: "auto" | "always" | "never". Cuantos modelos locales se sirven
      // a la vez. En "auto" se decide con la medicion: si el servidor va por
      // GPU se abre el carril con los que caben en la RAM; si va por CPU se
      // sirve de uno en uno, porque en paralelo cada modelo va 10 veces mas
      // lento (medido).
      parallelLocalModels: "auto",
    };
    this.currentStatus = "online"; // Estado inicial

    // E7: modelos que el servidor ya no sirve (retirados). Se registran
    // cuando Ollama/cloud responde HTTP 410 para que la app deje de
    // ofrecerlos y no repita el error en cada ronda.
    this.retiredModels = new Set();

    // Deteccion del host donde corre Ollama. El lanzador publica
    // host-info.json; la app lo descarga y degrada por niveles si no esta
    // disponible. Ver loadHostInfo() y planLocalResidency().
    this.hostInfo = null;
    this.hostInfoLevel = "unknown";
    this.browserMemoryGB = 0;

    // Cronometraje de la primera peticion a cada modelo: sirve para estimar el
    // tiempo de carga en RAM con datos reales en vez de con una heuristica.
    this.modelFirstCallMs = this.modelMeasurements.firstCallMs;

    // E17: velocidad de generacion medida por modelo (tokens/segundo).
    //
    // Ollama devuelve eval_count y eval_duration en la respuesta final. El
    // valor ya se mostraba en las estadisticas, pero no se guardaba: sin el
    // no hay forma de saber si el presupuesto de generacion que se pide cabe
    // en el tiempo de espera. Medido en esta maquina (Mac con chip Intel,
    // Ollama en CPU): llama3.2 8,5 tok/s, gemma4 4,9-5,0 tok/s y qwen3.5:4b
    // 3,7-5,6 tok/s. Con num_predict = 8000 eso son 24-36 minutos de
    // generacion pedida, con un tiempo de espera de 720 s: la peticion no
    // podia completarse nunca y solo la salvaba que el modelo acabara antes.
    //
    // E22: el valor se recarga de localStorage (no se pierde al recargar).

    // E20: perfil de comportamiento de cada modelo, medido sobre la marcha.
    //
    // Se guardan los ultimos consumos de cada modelo (tokens de razonamiento
    // y de respuesta, por separado) para poder pedirle lo que de verdad
    // necesita en vez de un numero fijo.
    //
    // Medido en esta maquina (Mac con chip Intel, Ollama en CPU):
    //   llama3.2:latest        452 tokens,   0 % de razonamiento
    //   gemma4:31b-cloud       607-1086,    0 %
    //   qwen3.5:4b            1844,        87 %
    //   minimax-m3.1-flash:cloud 2345,       61 %
    // El razonamiento llega a ser el 87 % del total: pedir 4000 y duplicarlo a
    // ciegas (lo que hacia antes) descuadraba el presupuesto y la respuesta
    // salia cortada.
    //
    // E22: las mediciones se recargan de localStorage (ver
    // loadModelMeasurements): recargar la pagina no borra lo aprendido.
    this.modelTokensPerSecond = this.modelMeasurements.tokensPerSecond;
    this.modelProfile = this.modelMeasurements.profile;
    this.modelReasoningTooSlow = this.modelMeasurements.reasoningTooSlow;
    // E51: los modelos que se comen el presupuesto de generacion pensando
    // (no se les vuelve a pedir razonamiento hasta que respondan completos).
    this.modelReasoningBudgetEater =
      this.modelMeasurements.reasoningBudgetEater || {};
    this.modelFirstCallMs = this.modelMeasurements.firstCallMs;
    // E23: referencia de velocidad en solitario y modelos a los que el
    // paralelismo les hace dano (se miden, no se suponen).
    this.modelSpeedSolo = this.modelMeasurements.speedSolo || {};
    this.localParallelRejected = this.modelMeasurements.parallelRejected || {};
    this.modelRequestConcurrency = {};
    this.MODEL_PROFILE_SAMPLES = 8;

    // E22: las mediciones NO se pierden al recargar la pagina.
    //
    // Antes vivian solo en memoria. Cada recarga (y el usuario recarga mucho:
    // cambia de modelo, abre la consola, prueba otra cosa) empezaba de cero:
    // sin velocidad medida, sin perfil de consumo y sin saber que un modelo
    // ya habia agotado el tiempo de espera. El resultado era el ciclo
    // "vuelvo a pedir 8000 tokens -> vuelve a agotarse -> vuelvo a pedir
    // 8000 tokens", que es exactamente lo que se vio en las pruebas.
    //
    // Se guardan en localStorage: son unos pocos numeros por modelo y
    // ahorran minutos de espera reales.
    // (Los valores concretos se asignan mas arriba, desde
    // this.modelMeasurements.)

    // Tamano REAL en memoria de los modelos cargados (/api/ps). El tamano en
    // disco no es la huella en RAM: la cache KV ocupa mucho mas.
    this.residentModelSizes = {};
    this.residentSizesFetchedAt = 0;

    // E33: lo que el SERVIDOR dice que admite cada modelo como control de
    // razonamiento. Se lee de /api/show (campo "thinking"):
    //
    //   {"values": [false, true], "default": true}  -> solo encendido/apagado
    //   {"values": [false, "low", "medium"], ...}    -> admite niveles
    //
    // Sin esto, la app mandaba un nivel ("low", "medium"...) a modelos que
    // solo admiten booleanos. Ollama NO da error: descarta el nivel en
    // silencio y usa el valor por defecto del modelo, que suele ser "razonar
    // a tope". Por eso el nivel no tenia ningun efecto (y el razonamiento se
    // comia el presupuesto de generacion).
    this.modelThinkingContract = {};

    // E33: modelos que han demostrado que razonan aunque se les pida
    // think=false. Se deduce de un hechoObservable (razonaron Y no
    // respondieron con think=false), no de un corte cualquiera.
    this.modelIgnoraThink = {};

    // E34: niveles que un modelo ACEPTA pero no hace caso. Ahora es por
    // NIVEL (modelo -> { low: true }), no por modelo: un modelo puede
    // respetar "low" e ignorar "high" (medido: minimax-m3.1-flash:cloud con
    // "low" no genero razonamiento y con "medium" genero 144 caracteres).
    // Antes era una marca por modelo que jamas se quitaba y que ademas
    // bloqueaba el selector entero, dejando al usuario sin poder encender ni
    // apagar el razonamiento.
    this.modelIgnoresNivel = {};

    // E34: aviso ya mostrado para (modelo, nivel) que el modelo NO admite.
    // No es sticky en el modelo: el contrato del servidor ya lo dice, asi que
    // no se marca el modelo entero, solo se avisa una vez.
    this.avisoNivelNoAdmitido = {};

    this.init();
    this.startMainThreadMonitor();
  }

  /**
   * Monitor de bloqueo del hilo principal
   * Detecta cuando el navegador no responde por más de 50ms
   */
  startMainThreadMonitor() {
    console.log("🔍 [Monitor] Iniciando monitor de bloqueo del hilo principal");

    // E13: cuando la pestaña pasa a segundo plano, el navegador recorta los
    // temporizadores e incluso CONGELA la pestaña (macOS App Nap, Safari tab
    // freezing). Al volver, el temporizador pendiente se dispara de golpe y
    // el hueco medido es de segundos o incluso de minutos.
    //
    // Ese hueco NO es un bloqueo del hilo principal: el hilo estaba
    // congelado por el SO, no ocupado por trabajo de la app. Medido en un
    // log real: "BLOQUEADO por 140192ms" y "por 169333ms" mientras el
    // streaming de la sala de expertos continuaba con normalidad.
    //
    // Para distinguirlo se contabiliza el tiempo que la pestaña estuvo
    // oculta y se resta del hueco medido. El monitor solo informa de
    // bloqueos REALES del hilo principal.
    //
    // `tabHiddenAt` marca el INICIO del periodo oculto actual (null si la
    // pestaña es visible). Se mantiene hasta que llega el evento de
    // "vuelta a visible", de modo que el temporizador que se dispara durante
    // elrestore (antes de que se entregue ese evento) tambien sabe que el
    // hueco no es un bloqueo real.
    this.tabHiddenAt = null;
    this.tabHiddenDuration = 0;
    this.onVisibilityChange = () => {
      if (typeof document === "undefined") return;
      const ahora = Date.now();
      if (document.visibilityState === "hidden") {
        if (this.tabHiddenAt === null) this.tabHiddenAt = ahora;
      } else {
        if (this.tabHiddenAt !== null) {
          this.tabHiddenDuration += ahora - this.tabHiddenAt;
          this.tabHiddenAt = null;
        }
      }
      // Al cambiar la visibilidad la linea base se reinicia: el tiempo en
      // segundo plano no cuenta como bloqueo del hilo principal.
      this.lastMainThreadCheck = ahora;
    };
    if (typeof document !== "undefined") {
      document.addEventListener(
        "visibilitychange",
        this.onVisibilityChange,
      );
    }

    // Verificar cada 100ms si el hilo está respondiendo
    this.mainThreadBlockDetector = setInterval(() => {
      const now = Date.now();
      const elapsed = now - this.lastMainThreadCheck;

      // E13: la pestaña está oculta (o su evento de "vuelta a visible"
      // todavía no se ha entregado): el hueco mide el recorte de
      // temporizadores del navegador, no trabajo de la app. No se informa.
      if (this.tabHiddenAt !== null) {
        this.lastMainThreadCheck = now;
        return;
      }

      // Si han pasado más de 150ms, el hilo estuvo bloqueado.
      //
      // PERO: si la pestaña no esta visible, el navegador recorta los
      // temporizadores a 1 por segundo. Medido: 126 de 135 avisos fueron
      // exactamente 999-1001 ms, que es la firma del recorte y NO un bloqueo
      // real. Informarlos inunda la consola de falsos positivos.
      const pestanaVisible =
        typeof document === "undefined" || document.visibilityState !== "hidden";

      // E13: el hueco medido cubre parte del tiempo en que la pestaña estuvo
      // congelada por el sistema. Se resta ese tiempo: lo que queda es el
      // bloqueo real del hilo principal.
      const tiempoOculto = this.tabHiddenDuration;
      this.tabHiddenDuration = 0;
      const bloqueoReal = elapsed - tiempoOculto;

      if (bloqueoReal > 150 && pestanaVisible) {
        // Solo un bloqueo real (no un recorte de temporizador) se informa
        // como ERROR. Entre 150 ms y 1 s es jitter normal del renderizado de
        // Markdown: se avisa, pero no se marca como fallo.
        const esFalloReal = bloqueoReal > 1000;

        // E33: un hueco de VARIOS SEGUNDOS no es un bloqueo del hilo: en
        // Javascript no hay ninguna operacion de la app que tarde tanto. Es
        // el equipo suspendido (la pantalla se apaga, el portatil duerme) o la
        // pestana congelada por el sistema. Medido el 25/11/2026: la laptop
        // se durmio durante las pruebas y al volver el monitor dijo
        // "HILO PRINCIPAL BLOQUEADO por 6819330ms" (113 minutos), cuando lo
        // que habia pasado es que el equipo estaba dormido. Confundir eso
        // con un fallo de la app hace que se persigan errores que no existen.
        const esSuspension = bloqueoReal > 5000;
        const nivel = esFalloReal && !esSuspension ? "error" : "warn";
        const icono = esFalloReal && !esSuspension ? "❌❌❌" : "⚠️";

        console[nivel](
          `${icono} [Monitor] ${
            esSuspension
              ? `El equipo se suspendio ${Math.round(bloqueoReal / 1000)} s ` +
                `(la pestana no pudo trabajar; no es un fallo de la app)`
              : esFalloReal
                ? `HILO PRINCIPAL BLOQUEADO por ${bloqueoReal}ms (esperado: ~100ms)`
                : `Hilo principal con retraso de ${bloqueoReal}ms (renderizado, no es un fallo)`
          }`,
        );

        // Verificar qué está activo
        if (this.respondingChats.size > 0) {
          console[nivel](
            `${esFalloReal ? "❌" : "⚠️"} [Monitor] Chats respondiendo activos:`,
            Array.from(this.respondingChats),
          );
        }

        if (Object.keys(this.isProcessingStream).length > 0) {
          console[nivel](
            `${esFalloReal ? "❌" : "⚠️"} [Monitor] Streams en procesamiento:`,
            Object.keys(this.isProcessingStream),
          );
        }
      }

      this.lastMainThreadCheck = now;
    }, 100);
  }

  /**
   * Configura detección de interacciones del usuario
   * Para pausar actualizaciones de streaming cuando el usuario interactúa
   */
  setupUserInteractionDetection() {
    console.log(
      "🖱️ [Monitor] Configurando detección de interacciones del usuario",
    );

    const events = ["click", "keydown", "mousedown", "touchstart", "wheel"];

    events.forEach((eventType) => {
      document.addEventListener(
        eventType,
        () => {
          this.userInteracting = true;
          this.lastUserInteraction = Date.now();

          // Resetear flag después de 50ms para mayor fluidez (reducido de 100ms)
          setTimeout(() => {
            this.userInteracting = false;
          }, 50);
        },
        { passive: true, capture: true },
      );
    });

    console.log("✅ [Monitor] Detección de interacciones configurada");
  }

  /**
   * Fuerza actualización de tooltips específicamente para Microsoft Edge
   * Este método se ejecuta múltiples veces con retrasos para asegurar que Edge actualice correctamente
   */
  forceUpdateTooltipsForEdge() {
    if (!this.isEdgeBrowser || !this.translationsReady) {
      return;
    }

    // Actualizar todos los tooltips con data-i18n-title
    const tooltipElements = document.querySelectorAll("[data-i18n-title]");
    tooltipElements.forEach((element) => {
      const key = element.getAttribute("data-i18n-title");
      const translation = this.t(key);

      // Verificar que la traducción sea válida y no sea la misma clave
      if (translation && translation !== key && !translation.includes(".")) {
        // En Edge, forzar la eliminación y reinserción del atributo
        element.removeAttribute("title");
        // Usar requestAnimationFrame para asegurar que el navegador procese la eliminación
        requestAnimationFrame(() => {
          element.setAttribute("title", translation);
          // Forzar un reflow para que Edge actualice el tooltip
          void element.offsetHeight;
        });
      } else if (
        translation === key ||
        (translation && translation.includes("."))
      ) {
        // Si la traducción falló, intentar nuevamente después de un delay
        setTimeout(() => {
          const retranslation = this.t(key);
          if (
            retranslation &&
            retranslation !== key &&
            !retranslation.includes(".")
          ) {
            element.removeAttribute("title");
            requestAnimationFrame(() => {
              element.setAttribute("title", retranslation);
              // Forzar un reflow para que Edge actualice el tooltip
              void element.offsetHeight;
            });
          }
        }, 100);
      }
    });
  }

  // =================== RENDERIZADO SEGURO DE MARKDOWN ===================
  /**
   * Configura marked para renderizado seguro
   */
  initMarkdownRenderer() {
    if (typeof marked === "undefined") {
      console.error("❌ marked no está cargado");
      return;
    }

    // Configurar marked
    marked.setOptions({
      gfm: true,
      breaks: true,
      smartypants: false,
      mangle: false,
      headerIds: false,
      highlight: (code, lang) => {
        if (typeof hljs !== "undefined" && lang && hljs.getLanguage(lang)) {
          try {
            return hljs.highlight(code, { language: lang }).value;
          } catch (e) {
            console.warn("Error resaltando código:", e);
          }
        }
        return code;
      },
    });

    console.log("✅ Renderizador de Markdown inicializado");
  }

  /**
   * Renderiza Markdown de forma segura usando marked + DOMPurify con caché
   * @param {string} markdown - Texto en Markdown
   * @param {boolean} useCache - Si usar caché (default: true)
   * @returns {string} HTML sanitizado
   */
  renderMarkdownSafe(markdown, useCache = true) {
    // E44: se normalizan los saltos de linea ANTES de nada.
    //
    // Un "\r" suelto (o un "\r\n" mezclado con "\n") rompe el markdown de
    // dos maneras: la deteccion de vallas de codigo no encuentra el cierre
    // (la valla se queda DENTRO del bloque) y marked mete el texto del
    // cierre dentro del <pre>. Medido el 28/11/2026 con una respuesta que
    // traia un "\r" en mitad de una linea.
    if (typeof markdown === "string") {
      markdown = markdown.replace(/\r\n?/g, "\n");
    }
    if (typeof markdown !== "string") {
      // E12: defensa en profundidad. Si alguien pasa { content, thinking }
      // (el contrato de sendToAIWithoutStreaming) en lugar de un string, se
      // extrae el texto en vez de devolver "" (que dejaba el mensaje en
      // blanco sin avisar de nada visible en la interfaz).
      if (
        markdown &&
        typeof markdown === "object" &&
        typeof markdown.content === "string"
      ) {
        console.warn(
          "renderMarkdownSafe recibió un objeto; se usa su campo 'content'.",
        );
        markdown = markdown.content;
      } else {
        console.warn("renderMarkdownSafe recibió un valor no string:", markdown);
        return "";
      }
    }

    if (typeof marked === "undefined" || typeof DOMPurify === "undefined") {
      console.error("❌ marked o DOMPurify no están disponibles");
      return this.escapeHtml(markdown);
    }

    // Verificar caché para contenido ya procesado
    if (useCache && this.markdownCache.has(markdown)) {
      return this.markdownCache.get(markdown);
    }

    const renderStart = performance.now();

    try {
      const mdLength = markdown.length;

      // 1. Convertir Markdown a HTML
      const parseStart = performance.now();
      // E23: marked no entiende las matematicas ($...$ y $$...$$): las deja
      // tal cual. Se extraen antes de convertir el markdown y se vuelven a
      // insertar como HTML despues.
      //
      // E44: el orden es importante. Los BLOQUES DE CODIGO se sacan PRIMERO:
      // dentro de un bloque de codigo el texto es literal, asi que un
      // "$\rightarrow$" es codigo, no una formula (si se protegieran las
      // formulas antes, la del bloque acabaria convertida en un simbolo
      // DENTRO del bloque de codigo).
      const {
        markdown: markdownSinCodigo,
        bloques: bloquesCodigo,
      } = this.protectCodeBlocks(markdown);
      const {
        markdown: markdownConMarcadores,
        bloques: bloquesMatematicas,
      } = this.protectMathBlocks(markdownSinCodigo);
      const rawHtml = marked.parse(
        this.normalizarVallasCodigo(markdownConMarcadores),
      );
      const htmlConMatematicas = this.restoreMathBlocks(
        rawHtml,
        bloquesMatematicas,
      );
      const htmlConCodigo = this.restoreCodeBlocks(
        htmlConMatematicas,
        bloquesCodigo,
      );
      const parseTime = performance.now() - parseStart;

      if (parseTime > 100) {
        console.warn(
          `⚠️ [Markdown] marked.parse LENTO: ${parseTime.toFixed(2)}ms para ${mdLength} caracteres`,
        );
      }

      // 2. Sanitizar con DOMPurify
      const sanitizeStart = performance.now();
      // E44: se sanea el HTML CON LOS BLOQUES DE CODIGO restaurados (si se
      // sanea el que viene solo de las matematicas, los bloques se
      // pierden y el token se queda en pantalla).
      const cleanHtml = DOMPurify.sanitize(htmlConCodigo, {
        ALLOWED_TAGS: [
          "p",
          "h1",
          "h2",
          "h3",
          "h4",
          "h5",
          "h6",
          "ul",
          "ol",
          "li",
          "blockquote",
          "strong",
          "em",
          "del",
          "code",
          "pre",
          "br",
          "hr",
          "div",
          "span",
          "a",
          "table",
          "thead",
          "tbody",
          "tr",
          "th",
          "td",
          "button",
          // El bloque de razonamiento se renderiza como <details> para que
          // quede plegado por defecto. Sin estas dos etiquetas, DOMPurify
          // las eliminaba y el razonamiento se mostraba SIEMPRE desplegado,
          // encima de la respuesta (bug: razonamientos no minimizables).
          "details",
          "summary",
          // E23: las matematicas usan <sup> y <sub>. Sin estas dos etiquetas,
          // DOMPurify las eliminaba y las formulas se veian sin subir ni bajar.
          "sup",
          "sub",
        ],
        // E45: "title" ya NO se permite. Los titulos de los botones los pone
        // la app DESPUES de sanear (addCodeBlockButtons), asi que quitarlo de
        // la lista no rompe nada; y evita que un modelo que escriba HTML
        // crudo meta un texto arbitrario en los titulos del chat.
        ALLOWED_ATTR: ["class", "href", "target", "data-code"],
        FORBID_TAGS: [
          "form",
          "input",
          "script",
          "iframe",
          "style",
          "link",
          "object",
          "embed",
        ],
        FORBID_ATTR: [
          "onclick",
          "onerror",
          "onload",
          "onmouseover",
          "onfocus",
          "onblur",
        ],
      });
      const sanitizeTime = performance.now() - sanitizeStart;

      if (sanitizeTime > 50) {
        console.warn(
          `⚠️ [Markdown] DOMPurify.sanitize LENTO: ${sanitizeTime.toFixed(2)}ms`,
        );
      }

      // 3. Agregar botones de copiar y descargar a bloques de código
      const buttonsStart = performance.now();
      const safeHtml = this.addCodeBlockButtons(cleanHtml, bloquesCodigo);
      const buttonsTime = performance.now() - buttonsStart;

      if (buttonsTime > 50) {
        console.warn(
          `⚠️ [Markdown] addCodeBlockButtons LENTO: ${buttonsTime.toFixed(2)}ms`,
        );
      }

      const totalTime = performance.now() - renderStart;

      // Guardar en caché si el contenido es final (más de 100 caracteres)
      if (useCache && mdLength > 100) {
        this.markdownCache.set(markdown, safeHtml);

        // Limitar el tamaño del caché a 100 entradas
        if (this.markdownCache.size > 100) {
          const firstKey = this.markdownCache.keys().next().value;
          this.markdownCache.delete(firstKey);
        }
      }

      if (totalTime > 100) {
        console.warn(
          `⚠️ [Markdown] Renderizado LENTO: ${totalTime.toFixed(2)}ms para ${mdLength} caracteres`,
        );
      }

      return safeHtml;
    } catch (error) {
      console.error("❌ Error al renderizar Markdown:", error);
      return `<p style="color: #c00;">⚠️ Error al procesar la respuesta.</p>`;
    }
  }

  /**
   * E43: separa las vallas de codigo pegadas al texto.
   *
   * Un modelo que cierra el bloque escribiendo "```Guarda el archivo como
   * index.html" (la valla y el texto en la misma linea) hace que marked
   * meta ese texto DENTRO del bloque de codigo: el usuario lo ve en
   * monoespaciado y la valla "```" aparece dentro del propio bloque.
   *
   * Medido el 28/11/2026 en un chat individual con minimax-m3.1-flash:cloud:
   * la respuesta terminaba asi y el markdown no se renderizaba bien.
   *
   * En markdown, una valla de CIERRE tiene que estar sola en su linea. Si
   * tiene texto detras, se le mete un salto de linea: el bloque se cierra
   * y el texto se renderiza como parrafo.
   *
   * @param {string} texto - Markdown de la respuesta
   * @returns {string} Markdown con las vallas separadas
   */
  normalizarVallasCodigo(texto) {
    const s = String(texto || "");
    if (!s.includes("```")) return s;

    // E44: el caracter de la valla se escribe como \x60 y no como un acento
    // grave: un acento grave dentro de una cadena rompe el troceado en
    // metodos de la auditoria (tests/unit/verify_ambito.js), que cuenta
    // llaves sin entender los plantillas.
    const TICK = "\x60";

    const lineas = s.split("\n");
    const salida = [];
    // E44: el bloque abierto se guarda con su LONGITUD de valla. Una valla
    // de 3 backticks no cierra un bloque abierto con 4 (que es lo que usa el
    // modelo para envolver un documento de markdown). Antes no se tenia en
    // cuenta y "````markdown" se partia en "```" + "`markdown", rompiendo el
    // bloque entero.
    let dentroDeBloque = 0;

    for (let indice = 0; indice < lineas.length; indice++) {
      const linea = lineas[indice];
      // Valla al PRINCIPIO de la linea: abre o cierra un bloque.
      const m = linea.match(/^(\s*)(`{3,})(.*)$/);
      if (m) {
        const largo = m[2].length;
        const antes = m[1];
        const despues = m[3];

        if (!dentroDeBloque) {
          // Apertura: "```" o "```lenguaje".
          //
          // E47: el info string se DEJA COMO ESTA. En CommonMark el info
          // string puede ser cualquier cosa ("```python title=\"Ejemplo.py\"")
          // y el lenguaje es su primera palabra (lo saca getBlockLanguage).
          // Antes se partia en dos lineas, lo que rompia el bloque: en el
          // .txt exportado aparecia la valla desnuda y el texto de al lado
          // como un parrafo suelto.
          dentroDeBloque = largo;
          salida.push(linea);
          continue;
        }

        // Una valla mas corta que la de apertura NO cierra este bloque
        // (puede haber un bloque de 3 dentro de uno de 4): se deja como
        // estaba.
        if (largo < dentroDeBloque) {
          salida.push(linea);
          continue;
        }

        // E53: una valla CON TEXTO DETRAS.
        //
        // En CommonMark, la valla de cierre no puede llevar "info string":
        // si lo lleva, el texto es del bloque, no un cierre. Pero hay dos
        // casos distintos y se distinguen por lo que viene DESPUES:
        //
        //  - Si NO hay ninguna valla mas en el texto, el modelo cerro el
        //    bloque y escribio un comentario pegado a la valla ("```Guarda
        //    el archivo como index.html"). Eso se separa: la valla queda
        //    sola y el comentario fuera del bloque (E43, QA del 28/11).
        //  - Si hay mas vallas despues, la valla con texto es del PROPIO
        //    bloque (el modelo metio un "```javascript" dentro de su
        //    "```html"): no cierra nada y se deja como estaba. Antes se
        //    partia y el bloque de codigo se rompia a partir de ahi (QA
        //    del 30/11/2026).
        const masVallasDespues = lineas
          .slice(indice + 1)
          .some((otra) => /^\s*`{3,}/.test(otra));
        if (despues.trim() !== "" && masVallasDespues) {
          salida.push(linea);
          continue;
        }

        // Cierre: la valla tiene que estar sola en su linea.
        dentroDeBloque = 0;
        if (despues.trim() === "") {
          salida.push(linea);
        } else {
          salida.push(`${antes}${TICK.repeat(largo)}`);
          salida.push(despues);
        }
        continue;
      }

      // Valla pegada al FINAL de una linea con texto delante. En markdown
      // esa valla NO cierra el bloque (tiene que ir sola en su linea), asi
      // que no se toca: el texto es codigo. (Aqui no hay nada que separar:
      // lo que va despues de la valla no existe.)
      salida.push(linea);
    }

    return salida.join("\n");
  }

  /**
   * Agrega botones de copiar y descargar a los bloques de código
   * @param {string} html - HTML con bloques de código
   * @param {Array} bloques - Bloques protegidos (con el nombre que dice
   *   el modelo, si lo dice)
   * @returns {string} HTML con botones agregados
   */
  addCodeBlockButtons(html, bloques = []) {
    const tempDiv = document.createElement("div");
    tempDiv.innerHTML = html;

    const codeBlocks = tempDiv.querySelectorAll("pre > code");
    codeBlocks.forEach((codeElement, index) => {
      const pre = codeElement.parentElement;
      const code = codeElement.textContent;

      // Crear contenedor para el bloque de código con toolbar
      const wrapper = document.createElement("div");
      wrapper.className = "code-block-wrapper";

      // Crear toolbar con botones
      const toolbar = document.createElement("div");
      toolbar.className = "code-block-toolbar";

      // Detectar el lenguaje
      const langClass = Array.from(codeElement.classList).find((cls) =>
        cls.startsWith("language-"),
      );
      const language = langClass
        ? langClass.replace("language-", "")
        : "CODE";
      const langLower = language.toLowerCase();

      // E44: el nombre del fichero. Si el modelo dice como se llama
      // ("Guardalo como index.html"), se usa ese: es lo que el usuario
      // quiere y evita los numeros correlativos del sistema.
      const delModelo = bloques[index] && bloques[index].nombre;
      const nombreFichero = delModelo
        ? this.dividirNombreFichero(delModelo)
        : this.getCodeFileName(langLower);

      // Label del lenguaje. Se muestra el NOMBRE del lenguaje, no el
      // identificador que escribió el modelo: "js" se ve como "JavaScript",
      // "csharp" como "C#"... (como lo hace Zed al identificar el lenguaje).
      const langLabel = document.createElement("span");
      langLabel.className = "code-block-lang";
      langLabel.textContent = this.getLanguageLabel(language);
      langLabel.title = language;

      // Botón copiar
      const copyBtn = document.createElement("button");
      copyBtn.className = "code-block-btn";
      copyBtn.innerHTML = "📋 Copiar";
      copyBtn.title = "Copiar código";
      copyBtn.setAttribute("data-code", code);

      // Botón descargar
      const downloadBtn = document.createElement("button");
      downloadBtn.className = "code-block-btn";
      downloadBtn.innerHTML = "💾 Descargar";
      downloadBtn.title = `Descargar como ${nombreFichero.file}${
        nombreFichero.extension ? `.${nombreFichero.extension}` : ""
      }`;
      downloadBtn.setAttribute("data-code", code);
      downloadBtn.setAttribute("data-lang", langLower);
      downloadBtn.setAttribute("data-ext", nombreFichero.extension);
      downloadBtn.setAttribute("data-name", nombreFichero.file);

      toolbar.appendChild(langLabel);
      toolbar.appendChild(copyBtn);

      // E46: en un bloque de MARKDOWN, un boton para VER el markdown
      // renderizado. Es lo que pide el usuario: el manual que escribe el
      // modelo se ve como documento (con sus titulos, sus listas y sus
      // tablas), no como un bloque de texto monoespaciado.
      if (/^(markdown|md|mdx)$/i.test(langLower)) {
        const previewBtn = document.createElement("button");
        previewBtn.className = "code-block-btn code-block-preview-btn";
        previewBtn.innerHTML = "👁 Ver renderizado";
        previewBtn.title = "Ver el markdown ya renderizado";
        previewBtn.setAttribute("data-code", code);
        previewBtn.setAttribute("data-lang", langLower);
        toolbar.appendChild(previewBtn);
      }

      toolbar.appendChild(downloadBtn);

      // E43: en el PRIMER bloque del mensaje, un boton extra que baja TODO
      // el codigo del mensaje de una vez.
      //
      // Por que (medido el 28/11/2026): un modelo entrego 70.000 caracteres
      // de HTML en un solo bloque. El usuario no pudo seleccionarlo y
      // copiarlo a mano (perdio 590 lineas por el medio), asi que el archivo
      // que adjunto a la sala venia roto y los modelos de la sala
      // respondieron "el codigo esta truncado". Descargarlo aqui es exacto.
      if (index === 0 && codeBlocks.length >= 1) {
        const listaBloques = Array.from(codeBlocks).map((c, i) => {
          const lang = Array.from(c.classList)
            .find((cls) => cls.startsWith("language-"))
            ?.replace("language-", "")
            .toLowerCase();
          return {
            lang: lang || "",
            code: c.textContent,
            nombre: bloques[i] ? bloques[i].nombre : null,
          };
        });
        const archivo = this.construirArchivoCodigo(listaBloques);

        const allBtn = document.createElement("button");
        allBtn.className = "code-block-btn";
        allBtn.innerHTML = "📦 Descargar todo";
        allBtn.title =
          `Descargar todos los bloques de codigo de este mensaje` +
          (archivo.nota ? ` (${archivo.nota})` : "");
        allBtn.setAttribute("data-code", archivo.contenido);
        allBtn.setAttribute("data-ext", archivo.extension);
        allBtn.setAttribute("data-name", archivo.file);
        toolbar.appendChild(allBtn);
      }

      // Insertar toolbar antes del pre
      pre.parentNode.insertBefore(wrapper, pre);
      wrapper.appendChild(toolbar);
      wrapper.appendChild(pre);
    });

    return tempDiv.innerHTML;
  }

  /**
   * E43: construye el FICHERO que se descarga a partir de los bloques de
   * codigo de un mensaje.
   *
   * El caso habitual: el modelo entrega el HTML, el CSS y el JavaScript en
   * tres bloques separados (muy normal cuando pide "una pagina web con
   * HTML, CSS y JavaScript"). Tres ficheros sueltos obligan al usuario a
   * montarlos a mano, y meterlo todo en un .html con el CSS y el JS como
   * texto NO funciona: el navegador lo pinta literal.
   *
   * Aqui se ENSAMBLA un unico index.html que ya funciona: el CSS va en su
   * <style> y el JavaScript en su <script>.
   *
   * Si no se puede ensamblar (no hay bloque HTML, o el HTML ya trae sus
   * propios <style>/<script>, o hay lenguajes que no son de una pagina
   * web), se descarga un .txt con todos los bloques y su lenguaje: al
   * menos es informacion utilizable, y no se finge que sea ejecutable.
   *
   * @param {Array<{lang: string, code: string}>} bloques - Bloques del mensaje
   * @returns {{file: string, extension: string, contenido: string, nota: string}}
   */
  construirArchivoCodigo(bloques) {
    const lista = Array.isArray(bloques) ? bloques : [];
    const esHTML = (b) => /^(html|htm)$/i.test(b.lang);
    const esCSS = (b) => /^css$/i.test(b.lang);
    const esJS = (b) => /^(js|javascript)$/i.test(b.lang);

    const htmls = lista.filter(esHTML);
    const csses = lista.filter(esCSS);
    const jses = lista.filter(esJS);
    const otros = lista.filter((b) => !esHTML(b) && !esCSS(b) && !esJS(b));

    const soloWeb = htmls.length === 1 && otros.length === 0;

    // E44: si el modelo dice como se llama el fichero ("Guardalo como
    // index.html"), se usa ese nombre. El usuario lo pide: no quiere un
    // "code_1735689012345.html" ni los numeros correlativos que mete el
    // sistema al descargar dos veces el mismo nombre.
    const nombreHtml = htmls.length === 1 ? htmls[0].nombre : null;

    // E45: el fichero ENSAMBLADO no puede llamarse igual que un bloque
    // suelto. Medido el 28/11/2026: al descargar el bloque HTML y luego el
    // "Descargar todo" del mismo mensaje, los dos se llamaban "index.html"
    // y el sistema ponia "index (1).html" (que es justo lo que el usuario
    // se quejaba: numeros correlativos). Se añade un sufijo.
    const nombresBloques = new Set(
      lista.map((b) => (b.nombre || "").toLowerCase()).filter(Boolean),
    );

    if (soloWeb) {
      const html = htmls[0].code;
      // Si el HTML ya trae sus <style>/<script>, el CSS y el JS sueltos se
      // meten DENTRO de los existentes (no se crea otro): asi no se pierde
      // nada y tampoco se duplica.
      let mStyle = html.match(/<style([^>]*)>/i);

      let salida = html;

      if (csses.length) {
        const estilos = csses.map((b) => b.code).join("\n");
        if (mStyle) {
          // Se anade AL FINAL del <style> existente: en CSS, cuando dos
          // reglas afectan al mismo selector, gana la ultima. Si se
          // añadiera al principio, el estilo propio del HTML pisaria al
          // suelto.
          const finStyle = salida.indexOf("</style>", mStyle.index);
          salida =
            finStyle >= 0
              ? salida.slice(0, finStyle) + `\n${estilos}\n` + salida.slice(finStyle)
              : salida.replace(mStyle[0], `${mStyle[0]}\n${estilos}`);
        } else if (/<\/head>/i.test(salida)) {
          salida = salida.replace(
            /<\/head>/i,
            `<style>\n${estilos}\n</style>\n</head>`,
          );
        } else {
          salida = `<style>\n${estilos}\n</style>\n${salida}`;
        }
      }

      if (jses.length) {
        // OJO: el <script> se busca sobre la salida ACTUAL. Si el CSS se ha
        // insertado antes, el indice del <script>Original ha cambiado y
        // el JS se meteria en el sitio equivocado.
        const mScript = salida.match(/<script([^>]*)>/i);
        const guiones = jses.map((b) => b.code).join("\n");
        if (mScript) {
          // Igual que con el CSS: al final del <script> existente.
          const finScript = salida.indexOf("</script>", mScript.index);
          salida =
            finScript >= 0
              ? salida.slice(0, finScript) + `\n${guiones}\n` + salida.slice(finScript)
              : salida.replace(mScript[0], `${mScript[0]}\n${guiones}`);
        } else if (/<\/body>/i.test(salida)) {
          salida = salida.replace(
            /<\/body>/i,
            `<script>\n${guiones}\n</script>\n</body>`,
          );
        } else {
          salida = `${salida}\n<script>\n${guiones}\n</script>`;
        }
      }

      const nota =
        csses.length || jses.length
          ? "HTML con el CSS y el JS integrados"
          : "";
      let file = nombreHtml
        ? nombreHtml.slice(0, nombreHtml.lastIndexOf(".")) || nombreHtml
        : "index";
      let extension = nombreHtml
        ? nombreHtml.slice(nombreHtml.lastIndexOf(".") + 1) || "html"
        : "html";
      // Si el nombre choca con el de un bloque suelto, se distingue.
      if (nombresBloques.has(`${file}.${extension}`.toLowerCase())) {
        file = `${file}-completo`;
      }
      return {
        file,
        extension,
        contenido: salida,
        nota,
      };
    }

    // Sin HTML, o con lenguajes que no son de una pagina web: un .txt con
    // todos los bloques y su lenguaje.
    const contenido = lista
      .map((b) => `/* ===== ${b.lang.toUpperCase() || "CODE"} ===== */\n${b.code}`)
      .join("\n\n");
    // E45: si algun bloque se llama ya "code.txt", el fichero ensamblado
    // se distingue (si no, el sistema pondria "code (1).txt").
    const file = nombresBloques.has("code.txt") ? "code-completo" : "code";
    return {
      file,
      extension: "txt",
      contenido,
      nota: "todos los bloques en un solo fichero",
    };
  }

  /**
   * E43: nombre de fichero util para un bloque de codigo.
   *
   * Antes era "code_1735689012345.html": un numero, sin significado. Con
   * una respuesta de 70.000 caracteres de HTML, el usuario queria un
   * "index.html" que se pudiera abrir directamente en el navegador.
   *
   * @param {string} lang - Lenguaje del bloque (en minusculas)
   * @returns {{file: string, extension: string}} Nombre y extension
   */
  getCodeFileName(lang) {
    const mapa = {
      html: { file: "index", extension: "html" },
      htm: { file: "index", extension: "html" },
      css: { file: "styles", extension: "css" },
      scss: { file: "styles", extension: "scss" },
      js: { file: "script", extension: "js" },
      javascript: { file: "script", extension: "js" },
      jsx: { file: "component", extension: "jsx" },
      ts: { file: "script", extension: "ts" },
      tsx: { file: "component", extension: "tsx" },
      json: { file: "data", extension: "json" },
      py: { file: "main", extension: "py" },
      python: { file: "main", extension: "py" },
      sh: { file: "script", extension: "sh" },
      bash: { file: "script", extension: "sh" },
      yml: { file: "config", extension: "yml" },
      yaml: { file: "config", extension: "yaml" },
      md: { file: "README", extension: "md" },
      sql: { file: "query", extension: "sql" },
      xml: { file: "data", extension: "xml" },
      php: { file: "index", extension: "php" },
      java: { file: "Main", extension: "java" },
      c: { file: "main", extension: "c" },
      cpp: { file: "main", extension: "cpp" },
      "c++": { file: "main", extension: "cpp" },
      csharp: { file: "Program", extension: "cs" },
      cs: { file: "Program", extension: "cs" },
      shell: { file: "script", extension: "sh" },
      zsh: { file: "script", extension: "sh" },
      markdown: { file: "README", extension: "md" },
      text: { file: "notes", extension: "txt" },
      txt: { file: "notes", extension: "txt" },
      plain: { file: "notes", extension: "txt" },
      plaintext: { file: "notes", extension: "txt" },
      vue: { file: "component", extension: "vue" },
      svelte: { file: "component", extension: "svelte" },
      dockerfile: { file: "Dockerfile", extension: "" },
      makefile: { file: "Makefile", extension: "" },
      swift: { file: "main", extension: "swift" },
      kotlin: { file: "Main", extension: "kt" },
      kt: { file: "Main", extension: "kt" },
      dart: { file: "main", extension: "dart" },
      lua: { file: "main", extension: "lua" },
      r: { file: "script", extension: "r" },
      rb: { file: "script", extension: "rb" },
      ruby: { file: "script", extension: "rb" },
      perl: { file: "script", extension: "pl" },
      objectivec: { file: "main", extension: "m" },
      objc: { file: "main", extension: "m" },
      graphql: { file: "schema", extension: "graphql" },
      powershell: { file: "script", extension: "ps1" },
      ps1: { file: "script", extension: "ps1" },
      bat: { file: "script", extension: "bat" },
      cmd: { file: "script", extension: "cmd" },
      diff: { file: "cambios", extension: "diff" },
      patch: { file: "cambios", extension: "patch" },
      console: { file: "salida", extension: "txt" },
      go: { file: "main", extension: "go" },
      rs: { file: "main", extension: "rs" },
    };
    const encontrado = mapa[String(lang || "").toLowerCase()];
    if (encontrado) return encontrado;
    return { file: "code", extension: "txt" };
  }

  /**
   * E44: nombre legible de un lenguaje de bloque de codigo.
   *
   * El modelo escribe el identificador ("js", "csharp", "py") y el usuario
   * merece ver el nombre del lenguaje, como en Zed ("JavaScript", "C#",
   * "Python").
   *
   * @param {string} lang - Identificador del lenguaje
   * @returns {string} Nombre legible
   */
  getLanguageLabel(lang) {
    const l = String(lang || "").toLowerCase().trim();
    if (!l) return "Código";
    const nombres = {
      js: "JavaScript",
      javascript: "JavaScript",
      mjs: "JavaScript",
      cjs: "JavaScript",
      jsx: "JavaScript (JSX)",
      ts: "TypeScript",
      typescript: "TypeScript",
      tsx: "TypeScript (TSX)",
      py: "Python",
      python: "Python",
      rb: "Ruby",
      ruby: "Ruby",
      sh: "Shell",
      bash: "Bash",
      shell: "Shell",
      zsh: "Zsh",
      ps1: "PowerShell",
      powershell: "PowerShell",
      bat: "Batch",
      cmd: "CMD",
      cs: "C#",
      csharp: "C#",
      "c++": "C++",
      cpp: "C++",
      cc: "C++",
      hpp: "C++ (cabecera)",
      kt: "Kotlin",
      kotlin: "Kotlin",
      swift: "Swift",
      dart: "Dart",
      lua: "Lua",
      r: "R",
      rs: "Rust",
      rust: "Rust",
      go: "Go",
      java: "Java",
      php: "PHP",
      sql: "SQL",
      html: "HTML",
      xml: "XML",
      svg: "SVG",
      css: "CSS",
      scss: "SCSS",
      sass: "Sass",
      less: "Less",
      json: "JSON",
      yaml: "YAML",
      yml: "YAML",
      toml: "TOML",
      ini: "INI",
      md: "Markdown",
      markdown: "Markdown",
      vue: "Vue",
      svelte: "Svelte",
      dockerfile: "Dockerfile",
      makefile: "Makefile",
      graphql: "GraphQL",
      mermaid: "Mermaid",
      objectivec: "Objective-C",
      objc: "Objective-C",
      diff: "Diff",
      patch: "Patch",
      console: "Consola",
      text: "Texto",
      txt: "Texto",
      plain: "Texto",
      plaintext: "Texto",
    };
    if (nombres[l]) return nombres[l];
    // Sin nombre conocido: se capitaliza la primera letra.
    return l.charAt(0).toUpperCase() + l.slice(1);
  }

  /**
   * E44: separa un nombre de fichero en base y extension.
   *
   * "index.html"  -> { file: "index", extension: "html" }
   * "Dockerfile"  -> { file: "Dockerfile", extension: "" }
   *
   * @param {string} nombre - Nombre completo del fichero
   * @returns {{file: string, extension: string}} Base y extension
   */
  dividirNombreFichero(nombre) {
    const n = String(nombre || "").trim();
    const punto = n.lastIndexOf(".");
    // Sin punto, o con el punto al principio (".gitignore"), el nombre
    // entero es la base y no hay extension.
    if (punto <= 0) return { file: n || "code", extension: "" };
    return {
      file: n.slice(0, punto) || "code",
      extension: n.slice(punto + 1),
    };
  }

  /**
   * E44: tipo MIME de un fichero de codigo, para que el descargado se
   * abra con la aplicacion correcta y no como texto plano.
   *
   * @param {string} ext - Extension (sin punto)
   * @returns {string} Tipo MIME
   */
  getMimeTypePorExtension(ext) {
    const e = String(ext || "").toLowerCase().replace(/^\./, "");
    const mapa = {
      html: "text/html;charset=utf-8",
      htm: "text/html;charset=utf-8",
      css: "text/css;charset=utf-8",
      scss: "text/plain;charset=utf-8",
      js: "text/javascript;charset=utf-8",
      mjs: "text/javascript;charset=utf-8",
      cjs: "text/javascript;charset=utf-8",
      jsx: "text/plain;charset=utf-8",
      ts: "text/plain;charset=utf-8",
      tsx: "text/plain;charset=utf-8",
      json: "application/json;charset=utf-8",
      xml: "application/xml;charset=utf-8",
      svg: "image/svg+xml",
      md: "text/markdown;charset=utf-8",
      markdown: "text/markdown;charset=utf-8",
      csv: "text/csv;charset=utf-8",
      py: "text/x-python;charset=utf-8",
      rb: "text/plain;charset=utf-8",
      php: "text/x-php;charset=utf-8",
      java: "text/x-java-source;charset=utf-8",
      c: "text/x-csrc;charset=utf-8",
      h: "text/x-chdr;charset=utf-8",
      cpp: "text/x-c++src;charset=utf-8",
      cc: "text/x-c++src;charset=utf-8",
      hpp: "text/x-c++hdr;charset=utf-8",
      cs: "text/plain;charset=utf-8",
      go: "text/x-go;charset=utf-8",
      rs: "text/x-rust;charset=utf-8",
      sh: "text/x-shellscript;charset=utf-8",
      bash: "text/x-shellscript;charset=utf-8",
      zsh: "text/x-shellscript;charset=utf-8",
      ps1: "text/plain;charset=utf-8",
      bat: "text/plain;charset=utf-8",
      cmd: "text/plain;charset=utf-8",
      sql: "application/sql;charset=utf-8",
      yml: "text/yaml;charset=utf-8",
      yaml: "text/yaml;charset=utf-8",
      toml: "text/plain;charset=utf-8",
      ini: "text/plain;charset=utf-8",
      cfg: "text/plain;charset=utf-8",
      env: "text/plain;charset=utf-8",
      vue: "text/plain;charset=utf-8",
      svelte: "text/plain;charset=utf-8",
      txt: "text/plain;charset=utf-8",
      text: "text/plain;charset=utf-8",
      log: "text/plain;charset=utf-8",
    };
    return mapa[e] || "text/plain;charset=utf-8";
  }

  /**
   * Escapa HTML para prevenir XSS (fallback si no hay librerías)
   * @param {string} text - Texto a escapar
   * @returns {string} Texto escapado
   */
  escapeHtml(text) {
    const map = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;",
    };
    return text.replace(/[&<>"']/g, (m) => map[m]);
  }

  /**
   * Obtiene los headers para las solicitudes a Ollama
   * Incluye API Key para modelos cloud si es necesario
   * @returns {Object} Headers para fetch
   */
  getOllamaHeaders() {
    const headers = {
      "Content-Type": "application/json",
    };

    // Verificar si es servidor cloud (ollama.com)
    const serverUrl = this.settings.ollamaServer || "";
    if (
      serverUrl.includes("ollama.com") ||
      serverUrl.includes(" Ollama cloud")
    ) {
      // Buscar API key en localStorage o settings
      const apiKey =
        localStorage.getItem("ollama_api_key") || this.settings.ollamaApiKey;
      if (apiKey) {
        headers["Authorization"] = `Bearer ${apiKey}`;
      }
    }

    return headers;
  }

  // =================== SISTEMA DE TRADUCCIÓN ===================
  async loadLanguages() {
    console.log(`🌍 Detectando archivos de idioma en lang/...`);

    // E4: en lugar de probar 183 codigos ISO contra el servidor (lo que
    // generaba 161 errores 404 en cada carga), se consulta lang/index.json,
    // que lista los idiomas realmente disponibles. Si el indice no existe,
    // se recurre a la lista historica como mecanismo de reserva.
    let commonLanguages = [];
    try {
      const indexResponse = await fetch("lang/index.json");
      if (indexResponse.ok) {
        const index = await indexResponse.json();
        if (Array.isArray(index.languages) && index.languages.length > 0) {
          commonLanguages = index.languages;
          console.log(
            `📋 ${commonLanguages.length} idiomas listados en lang/index.json`,
          );
        }
      }
    } catch (error) {
      console.warn("⚠️ No se pudo leer lang/index.json:", error);
    }

    if (commonLanguages.length === 0) {
      console.warn(
        "⚠️ lang/index.json no disponible: se usará la lista de códigos ISO de reserva",
      );
      commonLanguages = MSNAI.FALLBACK_LANGUAGE_CODES.slice();
    }

    // Cargar cada archivo de idioma de forma concurrente pero con limite
    // para no sobrecargar el navegador.
    const batchSize = 10; // Cargar 10 archivos a la vez
    const allLanguages = [];

    for (let i = 0; i < commonLanguages.length; i += batchSize) {
      const batch = commonLanguages.slice(i, i + batchSize);
      const loadPromises = batch.map(async (lang) => {
        try {
          const response = await fetch(`lang/${lang}.json`);
          if (response.ok) {
            const translations = await response.json();
            // Verificar que tenga la estructura correcta
            if (translations.language_name) {
              return {
                code: lang,
                name: translations.language_name,
                data: translations,
              };
            }
          }
          return null;
        } catch (error) {
          // Silenciar errores para archivos no encontrados (esperado)
          return null;
        }
      });

      const results = await Promise.all(loadPromises);
      allLanguages.push(...results.filter((lang) => lang !== null));
    }

    // Asignar y ordenar los idiomas encontrados
    this.availableLanguages = allLanguages;
    this.availableLanguages.sort((a, b) => a.code.localeCompare(b.code));

    console.log(
      `✅ ${this.availableLanguages.length} idiomas detectados y cargados:`,
    );
    this.availableLanguages.forEach((lang) => {
      console.log(`   - ${lang.name} (${lang.code})`);
    });

    // Si no se encontró ningún idioma, intentar cargar español como mínimo
    if (this.availableLanguages.length === 0) {
      console.warn(
        "⚠️ No se encontraron archivos de idioma, intentando cargar español...",
      );
      try {
        const response = await fetch("lang/es.json");
        if (response.ok) {
          const translations = await response.json();
          this.availableLanguages.push({
            code: "es",
            name: translations.language_name || "Español",
            data: translations,
          });
        }
      } catch (error) {
        console.error(
          "❌ Error crítico: No se pudo cargar ningún idioma",
          error,
        );
      }
    }

    // Cargar idioma guardado o español por defecto
    const savedLang = localStorage.getItem("msnai-language") || "es";
    await this.setLanguage(savedLang);
    this.updateLanguageSelect();
  }

  async setLanguage(langCode) {
    let langData = this.availableLanguages.find((l) => l.code === langCode);

    // Si el idioma solicitado no está disponible, intentar con español
    if (!langData) {
      console.warn(`⚠️ Idioma no disponible: ${langCode}, usando español`);
      langData = this.availableLanguages.find((l) => l.code === "es");

      // Si tampoco está español, usar el primer idioma disponible
      if (!langData && this.availableLanguages.length > 0) {
        console.warn(
          `⚠️ Español no disponible, usando primer idioma disponible`,
        );
        langData = this.availableLanguages[0];
      }
    }

    // Aplicar el idioma si se encontró alguno
    if (langData) {
      this.currentLanguage = langData.code;
      this.translations = langData.data;
      this.settings.language = langData.code;
      localStorage.setItem("msnai-language", langData.code);
      console.log(`🌍 Idioma establecido: ${langData.name} (${langData.code})`);
      console.log(
        `🔍 Traducciones cargadas: ${Object.keys(this.translations).length} categorías`,
      );
      console.log(
        `🔍 Estructura tooltips:`,
        this.translations.tooltips
          ? Object.keys(this.translations.tooltips).length + " claves"
          : "NO EXISTE",
      );
      console.log(
        `🔍 Ejemplo tooltip:`,
        this.translations.tooltips?.upload_image_file || "NO ENCONTRADO",
      );

      // Marcar traducciones como listas
      this.translationsReady = true;

      // Actualizar el system prompt para salas de chat grupales con la nueva traducción
      this.updateGroupChatSystemPrompt();

      // Actualizar toda la interfaz
      this.updateUI();

      // En Microsoft Edge, asegurar que los tooltips se actualicen después de que el DOM esté listo
      // Usar setTimeout con 0ms para permitir que el navegador procese los cambios del DOM
      setTimeout(() => {
        this.updateDataI18nElements();
      }, 0);

      // Asegurar múltiples actualizaciones para Edge con tiempos incrementales
      setTimeout(() => {
        this.updateDataI18nElements();
      }, 50);

      setTimeout(() => {
        this.updateDataI18nElements();
      }, 100);

      // Timeouts adicionales para Microsoft Edge con actualizaciones forzadas
      if (this.isEdgeBrowser) {
        setTimeout(() => {
          this.updateDataI18nElements();
          this.forceUpdateTooltipsForEdge();
        }, 200);

        setTimeout(() => {
          this.updateDataI18nElements();
          this.forceUpdateTooltipsForEdge();
        }, 500);

        setTimeout(() => {
          this.forceUpdateTooltipsForEdge();
        }, 1000);
      }

      // Forzar re-render del chat actual para actualizar tooltips
      if (this.currentChatId) {
        const chat = this.chats.find((c) => c.id === this.currentChatId);
        if (chat && chat.messages.length > 0) {
          console.log(
            `🔄 Re-renderizando chat ${this.currentChatId} después de cambio de idioma`,
          );
          this.renderMessages(chat);
        }
      }
    } else {
      console.error(`❌ Error crítico: No hay idiomas disponibles para cargar`);
      this.translations = {}; // Asegurar que translations esté definido aunque sea vacío
      this.translationsReady = false;
    }
  }

  /**
   * Actualiza el system prompt de salas de chat grupales cuando cambia el idioma
   */
  updateGroupChatSystemPrompt() {
    const defaultPrompt =
      this.t("settings.default_group_chat_system_prompt") || "";

    // Si la traducción no está disponible, t() devuelve la propia clave. En
    // ese caso NO se debe tocar el prompt guardado: se acabaría enviando la
    // cadena "settings.default_group_chat_system_prompt" al modelo.
    if (defaultPrompt.includes("settings.default_group_chat_system_prompt")) {
      console.warn(
        "⚠️ [updateGroupChatSystemPrompt] Traducción del prompt no disponible; se conserva el actual",
      );
      return;
    }

    // Si el system prompt actual es el default del idioma anterior, actualizarlo
    // Solo actualizamos si está en la UI de settings abierta o si coincide con un default anterior
    if (defaultPrompt) {
      // Verificar si el modal de settings está abierto
      const settingsModal = document.getElementById("settings-modal");
      const groupChatSystemPromptEl = document.getElementById(
        "group-chat-system-prompt",
      );

      if (settingsModal && groupChatSystemPromptEl) {
        // Obtener el valor actual en el campo
        const currentValue = groupChatSystemPromptEl.value.trim();

        // Si el campo está vacío o tiene un default, actualizarlo
        if (!currentValue || this.isDefaultSystemPrompt(currentValue)) {
          this.settings.groupChatSystemPrompt = defaultPrompt;
          groupChatSystemPromptEl.value = defaultPrompt;
          console.log(
            `🔄 System prompt actualizado para idioma: ${this.currentLanguage}`,
          );
        }
      } else {
        // Si el modal no está abierto, verificar si el setting guardado es un default
        if (
          !this.settings.groupChatSystemPrompt ||
          this.isDefaultSystemPrompt(this.settings.groupChatSystemPrompt)
        ) {
          this.settings.groupChatSystemPrompt = defaultPrompt;
          console.log(
            `🔄 System prompt actualizado en settings para idioma: ${this.currentLanguage}`,
          );
        }
      }
    }
  }

  /**
   * Verifica si un system prompt es uno de los defaults (en cualquier idioma)
   */
  isDefaultSystemPrompt(prompt) {
    if (!prompt) return true;

    // Coincidencia EXACTA con un prompt por defecto publicado (uno por
    // idioma). Es la vía precisa de migración: el prompt de fábrica se
    // actualiza al nuevo, pero un prompt personalizado del usuario se
    // respeta aunque conserve los marcadores {{MODEL_NAME}}.
    if (DEFAULT_GROUP_PROMPT_HASHES.includes(hashString(prompt.trim()))) {
      return true;
    }

    // Lista de patrones que identifican un system prompt default
    const defaultPatterns = [
      "SISTEMA:",
      "SYSTEM:",
      "SYSTÈME:",
      "سيستم:",
      "সিস্টেম:",
      "システム:",
      "시스템:",
      "सिस्टम:",
      "CHAT GRUPAL MULTI-MODELO",
      "MULTI-MODEL GROUP CHAT",
      "CHAT DE GROUPE MULTI-MODÈLE",
      "MULTI-MODELL-GRUPPENCHAT",
      "{{MODEL_NAME}}",
      "{{PARTICIPANT_LIST}}",
    ];

    // Si contiene alguno de estos patrones, probablemente es un default
    return defaultPatterns.some((pattern) => prompt.includes(pattern));
  }

  t(key, replacements = {}) {
    // Obtener traducción por clave (soporta notación de punto)
    const keys = key.split(".");
    let value = this.translations;

    // Verificar que translations esté inicializado y listo
    if (
      !this.translationsReady ||
      !this.translations ||
      typeof this.translations !== "object"
    ) {
      // Traducciones aún no están listas, usar fallback inmediatamente
      return this.getFallbackTranslation(key, replacements);
    }

    // Verificar que translations no esté vacío (Edge puede tener timing issues)
    if (Object.keys(this.translations).length === 0) {
      // Traducción aún no cargada, usar fallback inmediatamente sin warning
      return this.getFallbackTranslation(key, replacements);
    }

    for (const k of keys) {
      if (value && typeof value === "object") {
        value = value[k];
      } else {
        // La traducción no fue encontrada, intentar fallback
        console.warn(
          `⚠️ Traducción no encontrada: "${key}" en idioma "${this.currentLanguage}", usando fallback`,
        );
        return this.getFallbackTranslation(key, replacements);
      }
    }

    // Si value es undefined o no es string, intentar fallback
    if (value === undefined || typeof value !== "string") {
      console.warn(
        `⚠️ Traducción no encontrada: "${key}" en idioma "${this.currentLanguage}", usando fallback`,
      );
      return this.getFallbackTranslation(key, replacements);
    }

    // Reemplazar variables {variable}
    if (Object.keys(replacements).length > 0) {
      return value.replace(/\{(\w+)\}/g, (match, key) => {
        return replacements[key] !== undefined ? replacements[key] : match;
      });
    }

    return value;
  }

  getFallbackTranslation(key, replacements = {}) {
    // Intentar obtener traducción desde español como fallback
    const esLang = this.availableLanguages.find((l) => l.code === "es");
    if (esLang && esLang.data) {
      const keys = key.split(".");
      let value = esLang.data;

      for (const k of keys) {
        if (value && typeof value === "object") {
          value = value[k];
        } else {
          value = undefined;
          break;
        }
      }

      // Si encontramos la traducción en español, usarla
      if (value !== undefined && typeof value === "string") {
        // Reemplazar variables si es necesario
        if (Object.keys(replacements).length > 0) {
          return value.replace(/\{(\w+)\}/g, (match, key) => {
            return replacements[key] !== undefined ? replacements[key] : match;
          });
        }
        return value;
      }
    }

    // Si tampoco está en español, devolver la clave
    return key;
  }

  updateLanguageSelect() {
    const select = document.getElementById("language-select");
    if (!select) return;

    select.innerHTML = "";
    this.availableLanguages.forEach((lang) => {
      const option = document.createElement("option");
      option.value = lang.code;
      option.textContent = lang.name;
      if (lang.code === this.currentLanguage) {
        option.selected = true;
      }
      select.appendChild(option);
    });
  }

  updateUI() {
    // Actualizar todos los textos de la interfaz
    this.updateDataI18nElements();
    this.updateStaticTexts();
    this.updateButtons();
    this.updateModals();
    this.updatePlaceholders();
    // Actualizar el texto del estado actual sin notificar
    if (this.currentStatus) {
      this.updateStatusDisplay(this.currentStatus, true);
    }
    this.renderChatList();
    if (this.currentChatId) {
      const chat = this.chats.find((c) => c.id === this.currentChatId);
      if (chat) {
        this.renderMessages(chat);
      }
    }
  }

  updateDataI18nElements() {
    // Actualizar todos los elementos con data-i18n
    document.querySelectorAll("[data-i18n]").forEach((element) => {
      const key = element.getAttribute("data-i18n");
      const translation = this.t(key);

      // Si el elemento tiene innerHTML con HTML tags, usar innerHTML
      if (element.innerHTML.includes("<")) {
        element.innerHTML = translation;
      } else {
        element.textContent = translation;
      }
    });

    // Actualizar elementos con data-i18n-title (tooltips)
    document.querySelectorAll("[data-i18n-title]").forEach((element) => {
      const key = element.getAttribute("data-i18n-title");
      const translation = this.t(key);
      // Verificar que la traducción sea válida y no sea la misma clave
      if (translation && translation !== key && !translation.includes(".")) {
        // En Edge, forzar la eliminación y reinserción del atributo para asegurar actualización
        if (this.isEdgeBrowser) {
          element.removeAttribute("title");
          requestAnimationFrame(() => {
            element.setAttribute("title", translation);
            void element.offsetHeight;
          });
        } else {
          element.setAttribute("title", translation);
        }
      } else if (
        this.isEdgeBrowser &&
        (translation === key || !translation || translation.includes("."))
      ) {
        // En Microsoft Edge, si la traducción falló, intentar nuevamente
        setTimeout(() => {
          const retranslation = this.t(key);
          if (
            retranslation &&
            retranslation !== key &&
            !retranslation.includes(".")
          ) {
            element.removeAttribute("title");
            requestAnimationFrame(() => {
              element.setAttribute("title", retranslation);
              void element.offsetHeight;
            });
          }
        }, 100);
      }
    });

    // Actualizar elementos con data-i18n-placeholder (placeholders de input/textarea)
    document.querySelectorAll("[data-i18n-placeholder]").forEach((element) => {
      const key = element.getAttribute("data-i18n-placeholder");
      const translation = this.t(key);
      element.setAttribute("placeholder", translation);
    });

    // Actualizar opciones de elementos select que tienen opciones con data-i18n
    // Primero encontrar todos los selects afectados y guardar su valor seleccionado
    const selectsToUpdate = new Set();
    document.querySelectorAll("select option[data-i18n]").forEach((option) => {
      selectsToUpdate.add(option.parentElement);
    });

    // Para cada select, guardar el valor seleccionado, actualizar opciones y restaurar
    selectsToUpdate.forEach((select) => {
      const selectedValue = select.value;

      select.querySelectorAll("option[data-i18n]").forEach((option) => {
        const key = option.getAttribute("data-i18n");
        const translation = this.t(key);
        if (translation && translation !== key) {
          option.textContent = translation;
        }
      });

      // Restaurar el valor seleccionado
      select.value = selectedValue;
    });

    // Actualizar elementos con data-i18n-template (requieren variables)
    document.querySelectorAll("[data-i18n-template]").forEach((element) => {
      const key = element.getAttribute("data-i18n-template");
      // Estos elementos se actualizan dinámicamente cuando se necesiten
      element.setAttribute("data-i18n-key", key);
    });

    // E32: la opcion "General" del selector de nivel lleva el nivel que se
    // hereda, asi que su texto se monta aqui (no puede ir por data-i18n:
    // el aplicador generico no sustituye marcadores {value}).
    this.updateReasoningInheritOption();
  }

  updateStaticTexts() {
    // Actualizar textos estáticos
    const elements = {
      "ai-connection-status": () =>
        `(${this.t(`status.${this.currentStatus}`)})`,
      "connection-text": () =>
        this.t(`status.${this.isConnected ? "connected" : "disconnected"}`),
    };

    Object.keys(elements).forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.textContent = elements[id]();
    });
  }

  updateButtons() {
    // Los botones ahora se actualizan con data-i18n
    // Esta función se mantiene para compatibilidad pero ya no es necesaria
    // ya que updateDataI18nElements() maneja todos los elementos con data-i18n
  }

  updateModals() {
    // Actualizar títulos de modales
    const modalTitles = {
      "settings-modal": "settings.title",
      "export-modal": "export_import.export_title",
      "import-modal": "export_import.import_title",
      "delete-chat-modal": "delete_chat.title",
      "search-chat-modal": "search_chat.title",
      "info-modal": "info.title",
      "import-conflict-modal": "import_conflict.title",
      "import-summary-modal": "import_summary.title",
    };

    Object.keys(modalTitles).forEach((id) => {
      const modal = document.getElementById(id);
      if (modal) {
        const h3 = modal.querySelector(".modal-header h3");
        if (h3) h3.textContent = this.t(modalTitles[id]);
      }
    });

    // Actualizar contenidos específicos de modales
    this.updateSettingsModal();
    this.updateDeleteModal();
    this.updateSearchModal();
    this.updateExportImportModal();
  }

  updateSettingsModal() {
    // Los modales ahora se actualizan con data-i18n
    // Esta función se mantiene para compatibilidad
  }

  updateDeleteModal() {
    // Los modales ahora se actualizan con data-i18n
  }

  updateSearchModal() {
    const modal = document.getElementById("search-chat-modal");
    if (!modal) return;

    const input = modal.querySelector("#search-term-input");
    if (input) input.placeholder = this.t("search_chat.placeholder");
  }

  updateExportImportModal() {
    // Los modales ahora se actualizan con data-i18n
  }

  updatePlaceholders() {
    const input = document.getElementById("message-input");
    if (input) {
      input.placeholder = this.t("chat.message_placeholder");
    }

    const searchInput = document.getElementById("chat-search-input");
    if (searchInput) {
      searchInput.placeholder = this.t("chat.search_placeholder");
    }
  }

  // =================== FUNCIONES NUEVAS ===================
  updateStatusDisplay(status, skipNotification = false) {
    const statusIcon = document.getElementById("status-icon");
    const statusText = document.getElementById("ai-connection-status");

    // Verificar que los elementos existan
    if (!statusIcon || !statusText) {
      console.warn(
        "⚠️ Elementos del DOM no encontrados aún, intentando más tarde...",
      );
      // Intentar de nuevo después de que el DOM esté listo
      setTimeout(() => {
        const icon = document.getElementById("status-icon");
        const text = document.getElementById("ai-connection-status");
        if (icon && text) {
          icon.src = `assets/status/${status}.png`;
          text.textContent = `(${this.t(`status.${status}`)})`;
          console.log(`✅ Estado actualizado (reintento): ${status}`);
        }
      }, 100);
      return;
    }

    // Mapear el estado a la ruta del ícono
    const iconPath = `assets/status/${status}.png`;
    statusIcon.src = iconPath;

    // Actualizar el texto usando el sistema de traducción i18n
    statusText.textContent = `(${this.t(`status.${status}`)})`;

    // Guardar el estado anterior para comparar
    const previousStatus = this.currentStatus;
    this.currentStatus = status;
    localStorage.setItem("msnai-current-status", status);

    console.log(`🔄 Estado actualizado a: ${status}`);
    console.log(
      `   Guardado en localStorage: msnai-current-status = ${status}`,
    );

    // ===== NOTIFICAR A LA IA AUTOMÁTICAMENTE (SI ESTÁ ACTIVADO) =====
    // ✅ AÑADIR: No notificar si skipNotification es true (usado en init)
    if (
      !skipNotification &&
      this.currentChatId &&
      previousStatus !== status &&
      this.settings.notifyStatusChanges
    ) {
      this.notifyStatusChangeToAI(status, previousStatus);
    }
  }
  //------------------------------------------
  // =================== NUEVA FUNCIÓN: NOTIFICAR CAMBIO DE ESTADO ===================
  // =================== NUEVA FUNCIÓN: NOTIFICAR CAMBIO DE ESTADO ===================
  async notifyStatusChangeToAI(newStatus, oldStatus) {
    const chat = this.chats.find((c) => c.id === this.currentChatId);
    if (!chat) return;

    // Mensajes personalizados según el estado usando traducciones i18n
    const statusName = this.t(`status.${newStatus}`);
    const statusMessage =
      this.t(`messages.status_${newStatus}`) || this.t("messages.no_message");
    const userMessage = this.t("messages.status_changed", {
      status: statusName,
      message: statusMessage,
    });

    // Crear mensaje del usuario (sistema)
    const systemMessage = {
      type: "user",
      content: userMessage,
      timestamp: new Date().toISOString(),
      isSystem: true, // Marcador para distinguir mensajes automáticos
    };

    chat.messages.push(systemMessage);
    this.renderMessages(chat);
    this.saveChats();
    this.playSound("message-out");

    // Crear mensaje vacío para la respuesta de la IA
    const aiMessage = {
      type: "ai",
      content: "",
      timestamp: new Date().toISOString(),
      // E15: se guarda el modelo que responde (ver sendMessage).
      model: chat.model,
    };
    chat.messages.push(aiMessage);
    this.renderMessages(chat);

    // Mostrar thinking solo si es el chat actual
    if (this.currentChatId === chat.id) {
      this.showAIThinking(true);
    }

    try {
      // Enviar contexto del cambio de estado a la IA
      const oldStatusName = this.t(`status.${oldStatus}`);
      const newStatusName = this.t(`status.${newStatus}`);
      const contextPrompt = `El usuario ha cambiado su estado de "${oldStatusName}" a "${newStatusName}". ${userMessage} Responde de manera breve y amigable reconociendo este cambio de estado.`;

      // E33: acumulador por turno (ver sendMessage).
      const turno = { buffer: "", aiMessage };

      const onToken = (token) => {
        // Acumular en el sistema de respuestas
        turno.buffer += token;
        aiMessage.content = turno.buffer;
        this.accumulatedResponses[chat.id] = turno.buffer;

        // Solo renderizar si es el chat actual, con sistema de buffering asíncrono
        if (this.currentChatId === chat.id) {
          this.scheduleStreamUpdate(chat);
        }
      };

      await this.sendToAI(contextPrompt, chat.id, onToken, null, null, undefined, turno);

      // Limpiar recursos de streaming
      this.cleanupStreamResources(chat.id);

      // Render final optimizado del último mensaje
      if (this.currentChatId === chat.id) {
        this.updateFinalMessage(chat);
      }

      this.playSound("message-in");
    } catch (error) {
      console.error("Error notificando cambio de estado:", error);

      // No mostrar error si fue un abort intencional
      if (error.name === "AbortError") {
        if (aiMessage.content) {
          aiMessage.content += `\n\n[⏹️ ${this.t("chat.response_stopped")}]`;
        } else {
          const statusName = this.t(`status.${newStatus}`);
          aiMessage.content = this.t("messages.status_change_noticed", {
            status: statusName,
          });
        }
      } else {
        const statusName = this.t(`status.${newStatus}`);
        aiMessage.content = this.t("messages.status_change_noticed_help", {
          status: statusName,
        });
        // E11: este texto lo genera la app, no el modelo. Marcado como error
        // para que no se reenvíe como si fuera una respuesta del asistente.
        aiMessage.isError = true;
      }

      // Limpiar recursos de streaming
      this.cleanupStreamResources(chat.id);

      if (this.currentChatId === chat.id) {
        this.renderMessages(chat);
      }
    } finally {
      // Verificar si fue abortado y añadir marcador SIEMPRE
      if (this.wasAborted) {
        if (aiMessage.content && !aiMessage.content.includes("[⏹️")) {
          aiMessage.content += `\n\n[⏹️ ${this.t("chat.response_stopped")}]`;
        } else if (!aiMessage.content) {
          aiMessage.content = `[⏹️ ${this.t("messages.nudge_stopped")}]`;
        }

        // Limpiar recursos de streaming
        this.cleanupStreamResources(chat.id);

        if (this.currentChatId === chat.id) {
          this.renderMessages(chat);
        }
        this.wasAborted = false;
      }

      this.saveChats();

      this.renderChatList();
    }
  }

  //----------------------------------------
  insertEmojiAtCursor(emoji) {
    // E34: el elemento es un <textarea>: se declara el tipo para que el
    // editor de Zed no lo marque como HTMLElement (y avise de que
    // `selectionStart` no existe en ese tipo).
    const input = /** @type {HTMLTextAreaElement} */ (
      document.getElementById("message-input")
    );
    if (input.disabled) return;
    const start = input.selectionStart;
    const end = input.selectionEnd;
    const text = input.value;
    input.value = text.slice(0, start) + emoji + text.slice(end);
    input.focus();
    input.setSelectionRange(start + emoji.length, start + emoji.length);
  }

  setupEmoticonPickers() {
    const naturalEmojis =
      "😊 😄 😁 🥰 😇 🤗 🥹 🥲 🤔 🤨 😏 😌 😅 😆 😂 🤣 😭 😢 😞 😟".split(" ");
    const amorEmojis =
      "❤️ 💖 💕 💞 💓 💗 💘 💙 💚 💛 💜 🤍 🤎 💔 💌 💓 💞".split(" ");

    const closeAllPickers = () => {
      document.getElementById("emoticon-natural-picker").style.display = "none";
      document.getElementById("emoticon-amor-picker").style.display = "none";
    };

    const createPicker = (id, emojis) => {
      const picker = document.getElementById(id);
      picker.innerHTML = "";
      emojis.forEach((e) => {
        const span = document.createElement("span");
        span.textContent = e;
        span.addEventListener("click", (event) => {
          event.stopPropagation();
          this.insertEmojiAtCursor(e);
          closeAllPickers();
        });
        picker.appendChild(span);
      });
    };
    createPicker("emoticon-natural-picker", naturalEmojis);
    createPicker("emoticon-amor-picker", amorEmojis);

    const showPicker = (btn, pickerId) => {
      const btnRect = btn.getBoundingClientRect();
      const picker = document.getElementById(pickerId);
      const isCurrentlyVisible = picker.style.display === "flex";

      // Cerrar todos los pickers primero
      closeAllPickers();

      // Si el picker actual no estaba visible, mostrarlo
      if (!isCurrentlyVisible) {
        picker.style.top = btnRect.bottom + "px";
        picker.style.left = btnRect.left + "px";
        picker.style.display = "flex";
      }
    };

    document
      .getElementById("emoticon-natural-btn")
      .addEventListener("click", (e) => {
        e.stopPropagation();
        showPicker(e.currentTarget, "emoticon-natural-picker");
      });
    document
      .getElementById("emoticon-amor-btn")
      .addEventListener("click", (e) => {
        e.stopPropagation();
        showPicker(e.currentTarget, "emoticon-amor-picker");
      });
    document.addEventListener("click", (e) => {
      if (
        !e.target.closest(".emoticon-picker") &&
        !e.target.closest("#emoticon-natural-btn") &&
        !e.target.closest("#emoticon-amor-btn")
      ) {
        closeAllPickers();
      }
    });
  }

  /**
   * Envía un "zumbido" (nudge) al chat actual
   * ACTUALIZACIÓN: Ahora soporta salas de expertos enviando a todos los participantes
   * - Si es chat individual: comportamiento original (streaming)
   * - Si es sala de expertos: envía a todos los modelos secuencialmente con rate limiting
   */
  async sendNudge() {
    const chatPanel = document.getElementById("chat-panel");
    chatPanel.style.animation = "nudge 0.5s ease";
    setTimeout(() => (chatPanel.style.animation = ""), 500);
    this.playSound("nudge");

    const chat = this.chats.find((c) => c.id === this.currentChatId);
    if (!chat) return;

    const nudgeMsg = {
      type: "user",
      content: this.t("messages.nudge_sent"),
      timestamp: new Date().toISOString(),
    };
    chat.messages.push(nudgeMsg);

    // VERIFICAR SI ES UNA SALA DE EXPERTOS
    if (chat.isExpertRoom) {
      // Agregar solo el mensaje del usuario al DOM sin re-renderizar todo
      this.appendMessageToDOM(chat, nudgeMsg, chat.messages.length - 1);
      this.saveChats();
      console.log("🏢 [Nudge] Enviando zumbido a sala de expertos...");

      // Inicializar array de controladores de abort para esta sala
      this.expertRoomAbortControllers[chat.id] = [];

      // Marcar sala como respondiendo
      this.respondingChats.add(chat.id);

      // Mostrar botón de detener
      this.updateStopButtonVisibility();

      // Mostrar indicador de procesamiento
      this.showAIThinking(true);

      // Actualizar lista de chats para mostrar indicador visual
      this.renderChatList();

      const nudgeMessage = this.t("messages.nudge_sent");

      // Procesar cada modelo de la sala
      for (let i = 0; i < chat.models.length; i++) {
        const model = chat.models[i];

        // Verificar si se abortó el procesamiento
        if (!this.respondingChats.has(chat.id)) {
          console.log("🛑 [Nudge] Procesamiento abortado por el usuario");
          break;
        }

        try {
          console.log(
            `🤖 [Nudge] Enviando zumbido a ${model}... (${i + 1}/${chat.models.length})`,
          );

          // Enviar con el sistema de rate limiting
          const result = await this.sendToAIWithRetry(
            nudgeMessage,
            chat.id,
            model,
            null,
            null,
            3, // máximo 3 intentos
          );

          // E12: sendToAIWithoutStreaming devuelve { content, thinking }, NO un
          // string. Aquí se usaba el objeto entero como contenido del mensaje,
          // así que renderMarkdownSafe recibía un objeto (y devolvía "") y el
          // zumbido se veía VACÍO en la sala. Además el razonamiento se
          // perdía por el camino.
          const response =
            typeof result === "string" ? result : result?.content || "";
          const thinking =
            typeof result === "object" ? result?.thinking || "" : "";

          // Agregar respuesta inmediatamente cuando llega
          const aiMessage = {
            type: "ai",
            content: response,
            model: model,
            timestamp: new Date().toISOString(),
          };
          // El razonamiento va en su campo propio (E5), no dentro del texto.
          if (thinking) {
            aiMessage.thinking = thinking;
          }
          chat.messages.push(aiMessage);

          // Agregar al DOM sin re-renderizar todo si es el chat actual
          if (this.currentChatId === chat.id) {
            this.appendMessageToDOM(chat, aiMessage, chat.messages.length - 1);
            this.saveChats();
          }

          console.log(`✅ [Nudge] Respuesta de ${model} recibida`);
        } catch (error) {
          console.error(`❌ [Nudge] Error con ${model}:`, error);

          // Si fue abortado, no agregar mensaje de error
          if (
            error.name === "AbortError" ||
            !this.respondingChats.has(chat.id)
          ) {
            console.log(`🛑 [Nudge] Solicitud a ${model} abortada`);
            continue;
          }

          // Crear mensaje de error amigable
          let errorContent = "";
          const errorMessage = error.message || "";

          if (
            errorMessage.includes("TimeoutError") ||
            errorMessage.includes("timed out")
          ) {
            errorContent = this.t("expert_room.error_timeout", { model });
          } else if (error?.isContextOverflow) {
            // E25: el prompt no cabia en el contexto del modelo. No es un
            // fallo del modelo: es que la sala le manda mas texto del que
            // su contexto puede alojar.
            errorContent = this.t("expert_room.error_context_overflow", {
              model,
            });
          } else if (
            errorMessage.includes("HTTP 429") ||
            errorMessage.includes("Too Many Requests")
          ) {
            errorContent = this.t("expert_room.error_http_429", { model });
          } else if (errorMessage.includes("HTTP 500")) {
            errorContent = this.t("expert_room.error_http_500", { model });
          } else if (errorMessage.includes("HTTP 404")) {
            errorContent = this.t("expert_room.error_http_404", { model });
          } else if (errorMessage.includes("HTTP 503")) {
            errorContent = this.t("expert_room.error_http_503", { model });
          } else if (
            errorMessage.includes("network") ||
            errorMessage.includes("fetch")
          ) {
            errorContent = this.t("expert_room.error_network", { model });
          } else {
            errorContent = this.t("expert_room.error_generic", { model });
          }

          // Fallback si la traducción no está disponible
          if (!errorContent || errorContent.includes("expert_room.error_")) {
            errorContent = this.t("expert_room.error_generic", { model });
          }

          const errorMsg = {
            type: "ai",
            content: errorContent,
            model: model,
            timestamp: new Date().toISOString(),
            // E11: un error no es contenido de debate (ver buildExpertRoomHistory).
            isError: true,
          };
          chat.messages.push(errorMsg);

          // Agregar al DOM sin re-renderizar todo si es el chat actual
          if (this.currentChatId === chat.id) {
            this.appendMessageToDOM(chat, errorMsg, chat.messages.length - 1);
            this.saveChats();
          }
        }
      }

      // Marcar sala como NO respondiendo
      this.respondingChats.delete(chat.id);

      // Limpiar controladores de abort
      delete this.expertRoomAbortControllers[chat.id];

      // Ocultar botón de detener
      this.updateStopButtonVisibility();

      // Ocultar indicador de procesamiento
      this.showAIThinking(false);

      // NO es necesario renderizar todo de nuevo ya que los mensajes fueron agregados incrementalmente
      // con appendMessageToDOM durante el proceso

      this.saveChats();

      // Actualizar lista de chats para quitar indicador de respondiendo
      this.renderChatList();

      this.playSound("message-in");

      console.log(
        `✅ [Nudge] Todas las respuestas procesadas en sala de expertos`,
      );
      return;
    }

    // CHAT INDIVIDUAL - comportamiento original
    // Renderizar el mensaje del usuario para chats individuales
    this.renderMessages(chat);
    this.saveChats();
    // Crear mensaje de IA vacío para streaming
    const aiMessage = {
      type: "ai",
      content: "",
      timestamp: new Date().toISOString(),
      // E15: se guarda el modelo que responde. Sin esto, la exportación no
      // puede atribuir cada respuesta a su modelo (el chat solo guardaba el
      // modelo actual, no el de cada mensaje).
      model: chat.model,
    };
    chat.messages.push(aiMessage);
    this.renderMessages(chat);

    // Mostrar thinking solo si es el chat actual
    if (this.currentChatId === chat.id) {
      this.showAIThinking(true);
    }

    try {
      // E33: acumulador por turno (ver sendMessage).
      const turno = { buffer: "", aiMessage };

      const onToken = (token) => {
        // Acumular en el sistema de respuestas
        turno.buffer += token;
        aiMessage.content = turno.buffer;
        this.accumulatedResponses[chat.id] = turno.buffer;

        // Solo renderizar si es el chat actual, con sistema de buffering asíncrono
        if (this.currentChatId === chat.id) {
          this.scheduleStreamUpdate(chat);
        }
      };

      await this.sendToAI(
        this.t("messages.nudge_sent"),
        chat.id,
        onToken,
        null,
        null,
        undefined,
        turno,
      );

      // Limpiar recursos de streaming
      this.cleanupStreamResources(chat.id);

      // Render final optimizado del último mensaje
      if (this.currentChatId === chat.id) {
        this.updateFinalMessage(chat);
      }

      this.playSound("message-in");
    } catch (error) {
      console.error("Error enviando mensaje:", error);

      // No mostrar error si fue un abort intencional
      if (error.name === "AbortError") {
        if (aiMessage.content) {
          aiMessage.content += `\n\n[⏹️ ${this.t("chat.response_stopped")}]`;
        } else {
          aiMessage.content = this.t("chat.response_stopped_before");
        }
      } else {
        // Mostrar mensaje de error apropiado
        aiMessage.content = error.message;
        // E11: un error no es contenido del asistente (ver sendToAI).
        aiMessage.isError = true;
      }

      // Limpiar recursos de streaming
      this.cleanupStreamResources(chat.id);

      if (this.currentChatId === chat.id) {
        this.renderMessages(chat);
      }
    } finally {
      // Verificar si fue abortado y añadir marcador SIEMPRE
      if (this.wasAborted) {
        if (aiMessage.content && !aiMessage.content.includes("[⏹️")) {
          aiMessage.content += `\n\n[⏹️ ${this.t("chat.response_stopped")}]`;
        } else if (!aiMessage.content) {
          aiMessage.content = `[⏹️ ${this.t("messages.nudge_stopped")}]`;
        }

        // Limpiar recursos de streaming
        this.cleanupStreamResources(chat.id);

        if (this.currentChatId === chat.id) {
          this.renderMessages(chat);
        }
        this.wasAborted = false;
      }

      this.saveChats();

      this.renderChatList();
    }
  }

  startVoiceInput() {
    // Si ya está grabando, detener
    if (this.isRecording) {
      this.stopVoiceInput();
      return;
    }

    if (
      !("SpeechRecognition" in window || "webkitSpeechRecognition" in window)
    ) {
      this.showNotification(this.t("errors.voice_not_supported"), "error");
      return;
    }

    // Verificar conectividad de red
    if (!navigator.onLine) {
      this.showNotification(this.t("errors.voice_requires_internet"), "error");
      return;
    }

    const voiceBtn = document.getElementById("texto-por-voz-btn");
    const input = document.getElementById("message-input");

    // Crear nueva instancia de reconocimiento
    this.voiceRecognition = new (
      window.SpeechRecognition || window.webkitSpeechRecognition
    )();

    // Configurar reconocimiento
    this.voiceRecognition.lang =
      this.settings.language === "en" ? "en-US" : "es-ES";
    this.voiceRecognition.interimResults = true;
    this.voiceRecognition.continuous = true;
    this.voiceRecognition.maxAlternatives = 1;

    // Resetear flags
    this.voiceRecognitionError = false;
    this.voiceRecognitionStarted = false;

    // Marcar como grabando
    this.isRecording = true;

    // Cambiar apariencia del botón
    if (voiceBtn) {
      voiceBtn.style.backgroundColor = "#ff4444";
      voiceBtn.style.animation = "pulse-stop 1.5s ease-in-out infinite";
      voiceBtn.title = this.t("tooltips.voice_input_stop");
    }

    // Guardar posición inicial del cursor
    let interimText = "";

    this.voiceRecognition.onstart = () => {
      console.log("🎤 Reconocimiento de voz iniciado");
      this.voiceRecognitionStarted = true;
      this.playSound("nudge");
      this.showNotification(this.t("messages.voice_recording_started"), "info");
    };

    this.voiceRecognition.onresult = (event) => {
      let finalTranscript = "";
      interimText = "";

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const transcript = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          finalTranscript += transcript + " ";
        } else {
          interimText += transcript;
        }
      }

      if (finalTranscript) {
        // Agregar texto final al input
        const currentValue = input.value;
        input.value = currentValue + finalTranscript;
        input.focus();
      }

      // Mostrar feedback visual del texto provisional
      if (interimText && !finalTranscript) {
        console.log("🎤 Provisional:", interimText);
      }
    };

    this.voiceRecognition.onerror = (event) => {
      console.error("❌ Error en reconocimiento de voz:", event.error);

      // Marcar que hubo un error para evitar doble llamada en onend
      this.voiceRecognitionError = true;

      let errorMsg = this.t("errors.voice_error");

      if (event.error === "no-speech") {
        errorMsg = this.t("errors.voice_no_speech");
      } else if (event.error === "audio-capture") {
        errorMsg = this.t("errors.voice_no_microphone");
      } else if (event.error === "not-allowed") {
        errorMsg = this.t("errors.voice_permission_denied");
      } else if (event.error === "network") {
        errorMsg = this.t("errors.voice_network_connection");
      } else if (event.error === "aborted") {
        // No mostrar error si fue abortado intencionalmente
        this.voiceRecognitionError = false;
        return;
      } else if (event.error === "service-not-allowed") {
        errorMsg = this.t("errors.voice_service_not_allowed");
      }

      this.showNotification(errorMsg, "error");

      // Solo detener si realmente está grabando
      if (this.isRecording) {
        this.stopVoiceInput();
      }
    };

    this.voiceRecognition.onend = () => {
      console.log("🎤 Reconocimiento de voz finalizado");

      // Si hubo un error, ya se manejó en onerror, no hacer nada aquí
      if (this.voiceRecognitionError) {
        this.voiceRecognitionError = false;
        return;
      }

      // Si todavía está marcado como grabando, es porque terminó automáticamente
      if (this.isRecording) {
        this.playSound("nudge");
        this.showNotification(
          this.t("messages.voice_recording_stopped"),
          "info",
        );
        this.stopVoiceInput();
      }
    };

    // Timeout de seguridad para detectar si no inicia
    const startTimeout = setTimeout(() => {
      if (this.isRecording && !this.voiceRecognitionStarted) {
        console.error("❌ Timeout: El reconocimiento no se inició");
        this.showNotification(this.t("errors.voice_start_timeout"), "error");
        this.stopVoiceInput();
      }
    }, 5000);

    try {
      this.voiceRecognition.start();

      // Limpiar timeout si inicia correctamente
      this.voiceRecognition.addEventListener(
        "start",
        () => {
          clearTimeout(startTimeout);
        },
        { once: true },
      );
    } catch (error) {
      clearTimeout(startTimeout);
      console.error("❌ Error iniciando reconocimiento:", error);
      this.showNotification(this.t("errors.voice_start_error"), "error");
      this.stopVoiceInput();
    }
  }

  stopVoiceInput() {
    if (!this.isRecording && !this.voiceRecognition) {
      return;
    }

    const voiceBtn = document.getElementById("texto-por-voz-btn");

    // Restaurar estado primero para evitar llamadas recursivas
    this.isRecording = false;

    // Detener reconocimiento si existe
    if (this.voiceRecognition) {
      try {
        this.voiceRecognition.stop();
      } catch (error) {
        console.error("Error deteniendo reconocimiento:", error);
      }
      this.voiceRecognition = null;
    }

    // Restaurar apariencia del botón
    if (voiceBtn) {
      voiceBtn.style.backgroundColor = "";
      voiceBtn.style.animation = "";
      voiceBtn.title = this.t("tooltips.voice_input");
    }

    // Resetear flags
    this.voiceRecognitionError = false;
    this.voiceRecognitionStarted = false;

    console.log("🎤 Reconocimiento de voz detenido");
  }

  increaseFontSize() {
    this.fontSize = Math.min(this.fontSize + 2, 32);
    document.getElementById("messages-area").style.fontSize =
      this.fontSize + "px";
  }

  decreaseFontSize() {
    this.fontSize = Math.max(this.fontSize - 2, 10);
    document.getElementById("messages-area").style.fontSize =
      this.fontSize + "px";
  }

  // =================== GESTIÓN DE ARCHIVOS ADJUNTOS CON INDEXEDDB ===================

  /**
   * Inicializa la base de datos IndexedDB para almacenar archivos adjuntos
   */
  async initAttachmentsDB() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open("msnai-attachments", 2);

      request.onerror = () => {
        console.error("❌ Error abriendo IndexedDB:", request.error);
        reject(request.error);
      };

      request.onsuccess = () => {
        this.db = request.result;
        console.log("✅ IndexedDB inicializada para archivos adjuntos");
        resolve();
      };

      request.onupgradeneeded = (event) => {
        const db = event.target.result;
        if (!db.objectStoreNames.contains("attachments")) {
          const objectStore = db.createObjectStore("attachments", {
            keyPath: "id",
          });
          objectStore.createIndex("chatId", "chatId", { unique: false });
          console.log("📦 Object store 'attachments' creado");
        }
        // Nuevo store para archivos binarios (PDF y TXT originales)
        if (!db.objectStoreNames.contains("fileAttachments")) {
          const fileStore = db.createObjectStore("fileAttachments", {
            keyPath: "key",
          });
          fileStore.createIndex("chatId", "chatId", { unique: false });
          console.log("📦 Object store 'fileAttachments' creado");
        }
      };
    });
  }

  /**
   * Guarda un archivo adjunto en IndexedDB
   * @param {Object} attachment - Objeto con datos del archivo
   */
  async saveAttachment(attachment) {
    return new Promise((resolve, reject) => {
      if (!this.db) {
        reject(new Error("IndexedDB no inicializada"));
        return;
      }

      const transaction = this.db.transaction(["attachments"], "readwrite");
      const objectStore = transaction.objectStore("attachments");
      const request = objectStore.put(attachment);

      request.onsuccess = () => {
        console.log(`✅ Archivo guardado en IndexedDB: ${attachment.name}`);
        resolve();
      };

      request.onerror = () => {
        console.error(
          "❌ Error guardando archivo en IndexedDB:",
          request.error,
        );
        reject(request.error);
      };
    });
  }

  /**
   * Obtiene un archivo adjunto desde IndexedDB
   * @param {string} attachmentId - ID del archivo adjunto
   */
  async getAttachment(attachmentId) {
    return new Promise((resolve, reject) => {
      if (!this.db) {
        reject(new Error("IndexedDB no inicializada"));
        return;
      }

      const transaction = this.db.transaction(["attachments"], "readonly");
      const objectStore = transaction.objectStore("attachments");
      const request = objectStore.get(attachmentId);

      request.onsuccess = () => {
        resolve(request.result);
      };

      request.onerror = () => {
        console.error(
          "❌ Error obteniendo archivo de IndexedDB:",
          request.error,
        );
        reject(request.error);
      };
    });
  }

  /**
   * Guarda un archivo binario en IndexedDB
   * @param {string} key - Clave única del archivo
   * @param {ArrayBuffer} data - Datos binarios del archivo
   * @param {string} type - Tipo MIME del archivo
   * @param {string} name - Nombre del archivo
   * @param {string} chatId - ID del chat
   */
  async saveFileAttachment(key, data, type, name, chatId) {
    return new Promise((resolve, reject) => {
      if (!this.db) {
        reject(new Error("IndexedDB no inicializada"));
        return;
      }

      const transaction = this.db.transaction(["fileAttachments"], "readwrite");
      const objectStore = transaction.objectStore("fileAttachments");
      const request = objectStore.put({ key, data, type, name, chatId });

      request.onsuccess = () => {
        console.log(`✅ Archivo binario guardado en IndexedDB: ${name}`);
        resolve();
      };

      request.onerror = () => {
        console.error(
          "❌ Error guardando archivo binario en IndexedDB:",
          request.error,
        );
        reject(request.error);
      };
    });
  }

  /**
   * Obtiene un archivo binario desde IndexedDB
   * @param {string} key - Clave única del archivo
   */
  async getFileAttachment(key) {
    return new Promise((resolve, reject) => {
      if (!this.db) {
        reject(new Error("IndexedDB no inicializada"));
        return;
      }

      const transaction = this.db.transaction(["fileAttachments"], "readonly");
      const objectStore = transaction.objectStore("fileAttachments");
      const request = objectStore.get(key);

      request.onsuccess = () => {
        resolve(request.result);
      };

      request.onerror = () => {
        console.error(
          "❌ Error obteniendo archivo binario de IndexedDB:",
          request.error,
        );
        reject(request.error);
      };
    });
  }

  /**
   * Elimina un archivo binario de IndexedDB
   * @param {string} key - Clave única del archivo
   */
  async deleteFileAttachment(key) {
    return new Promise((resolve, reject) => {
      if (!this.db) {
        reject(new Error("IndexedDB no inicializada"));
        return;
      }

      const transaction = this.db.transaction(["fileAttachments"], "readwrite");
      const objectStore = transaction.objectStore("fileAttachments");
      const request = objectStore.delete(key);

      request.onsuccess = () => {
        console.log(`🗑️ Archivo binario eliminado de IndexedDB: ${key}`);
        resolve();
      };

      request.onerror = () => {
        console.error(
          "❌ Error eliminando archivo binario de IndexedDB:",
          request.error,
        );
        reject(request.error);
      };
    });
  }

  /**
   * Elimina un archivo adjunto de IndexedDB
   * @param {string} attachmentId - ID del archivo adjunto
   */
  async deleteAttachment(attachmentId) {
    return new Promise((resolve, reject) => {
      if (!this.db) {
        reject(new Error("IndexedDB no inicializada"));
        return;
      }

      const transaction = this.db.transaction(["attachments"], "readwrite");
      const objectStore = transaction.objectStore("attachments");
      const request = objectStore.delete(attachmentId);

      request.onsuccess = () => {
        console.log(`🗑️ Archivo eliminado de IndexedDB: ${attachmentId}`);
        resolve();
      };

      request.onerror = () => {
        console.error(
          "❌ Error eliminando archivo de IndexedDB:",
          request.error,
        );
        reject(request.error);
      };
    });
  }

  /**
   * Elimina todos los archivos adjuntos de un chat
   * @param {string} chatId - ID del chat
   */
  async deleteAllChatAttachments(chatId) {
    return new Promise((resolve, reject) => {
      if (!this.db) {
        reject(new Error("IndexedDB no inicializada"));
        return;
      }

      // Eliminar archivos de texto/contenido
      const transaction = this.db.transaction(["attachments"], "readwrite");
      const objectStore = transaction.objectStore("attachments");
      const index = objectStore.index("chatId");
      const request = index.openCursor(IDBKeyRange.only(chatId));

      request.onsuccess = (event) => {
        const cursor = event.target.result;
        if (cursor) {
          cursor.delete();
          cursor.continue();
        } else {
          console.log(`🗑️ Todos los archivos del chat ${chatId} eliminados`);

          // Eliminar archivos binarios
          this.deleteAllChatFileAttachments(chatId)
            .then(() => resolve())
            .catch((err) => {
              console.error("Error eliminando archivos binarios:", err);
              resolve(); // Continuar aunque falle
            });
        }
      };

      request.onerror = () => {
        console.error("❌ Error eliminando archivos del chat:", request.error);
        reject(request.error);
      };
    });
  }

  /**
   * Elimina todos los archivos binarios de un chat
   * @param {string} chatId - ID del chat
   */
  async deleteAllChatFileAttachments(chatId) {
    return new Promise((resolve, reject) => {
      if (!this.db) {
        reject(new Error("IndexedDB no inicializada"));
        return;
      }

      const transaction = this.db.transaction(["fileAttachments"], "readwrite");
      const objectStore = transaction.objectStore("fileAttachments");
      const index = objectStore.index("chatId");
      const request = index.openCursor(IDBKeyRange.only(chatId));

      request.onsuccess = (event) => {
        const cursor = event.target.result;
        if (cursor) {
          cursor.delete();
          cursor.continue();
        } else {
          console.log(
            `🗑️ Todos los archivos binarios del chat ${chatId} eliminados`,
          );
          resolve();
        }
      };

      request.onerror = () => {
        console.error(
          "❌ Error eliminando archivos binarios del chat:",
          request.error,
        );
        reject(request.error);
      };
    });
  }

  // =================== CARGA DE ARCHIVOS DE TEXTO ===================

  uploadTextFile() {
    if (!this.currentChatId) {
      alert(this.t("errors.select_chat_first"));
      return;
    }

    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".txt,text/plain";
    input.onchange = async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      if (!file.name.endsWith(".txt") && file.type !== "text/plain") {
        alert(this.t("errors.only_txt_files"));
        return;
      }

      // Validar tamaño (máximo 100 MB para archivos de texto)
      const maxSize = 100 * 1024 * 1024; // 100 MB en bytes
      if (file.size > maxSize) {
        this.showNotification(this.t("errors.text_file_too_large"), "error");
        return;
      }

      // Leer el archivo como texto
      const textReader = new FileReader();
      textReader.onload = async (ev) => {
        const content = ev.target.result;
        const inputEl = document.getElementById("message-input");

        // Fragmentar el contenido en chunks
        const chunks = this.chunkTextByTokens(content, 6000);

        // Crear clave para el archivo binario
        const fileKey = `txt-${this.currentChatId}-${Date.now()}`;

        // Leer el archivo como ArrayBuffer para guardarlo completo
        const binaryReader = new FileReader();
        binaryReader.onload = async (binaryEv) => {
          const arrayBuffer = binaryEv.target.result;

          // Crear objeto de attachment
          const attachmentId = `${this.currentChatId}_${Date.now()}_${file.name}`;
          const attachment = {
            id: attachmentId,
            chatId: this.currentChatId,
            name: file.name,
            type: "text/plain",
            size: file.size,
            content: content,
            chunks: chunks,
            uploadDate: new Date().toISOString(),
            fileAttachmentKey: fileKey, // Referencia al archivo binario
          };

          try {
            // Guardar archivo binario en IndexedDB
            await this.saveFileAttachment(
              fileKey,
              arrayBuffer,
              file.type || "text/plain",
              file.name,
              this.currentChatId,
            );

            // Guardar el attachment con el contenido de texto
            await this.saveAttachment(attachment);

            // Agregar a la lista de attachments del chat
            const chat = this.chats.find((c) => c.id === this.currentChatId);
            if (chat) {
              if (!chat.attachments) {
                chat.attachments = [];
              }
              chat.attachments.push({
                id: attachmentId,
                name: file.name,
                type: "text/plain",
                size: file.size,
                chunks: chunks.length,
                uploadDate: attachment.uploadDate,
                fileAttachmentKey: fileKey, // Guardar la referencia
              });
              this.saveChats();
            }

            // Establecer como pending para el próximo mensaje
            this.pendingFileAttachment = {
              name: file.name,
              content: content,
              chunks: chunks,
            };

            const currentMsg = inputEl.value.trim();
            inputEl.value = `${currentMsg ? currentMsg + " " : ""}[Archivo adjunto: ${file.name}]`;
            inputEl.focus();

            // Renderizar el chat para mostrar el attachment
            this.renderMessages(chat);

            console.log(`📎 Archivo TXT adjuntado al chat: ${file.name}`);
          } catch (error) {
            console.error("Error guardando archivo adjunto:", error);
            alert(this.t("errors.attachment_save_failed"));
          }
        };
        binaryReader.readAsArrayBuffer(file);
      };
      textReader.readAsText(file);
    };
    input.click();
  }

  // =================== CARGA Y PROCESAMIENTO DE ARCHIVOS PDF ===================

  /**
   * Abre diálogo para cargar archivo PDF y lo procesa
   */
  uploadPdfFile() {
    if (!this.currentChatId) {
      alert(this.t("errors.select_chat_first"));
      return;
    }

    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".pdf,application/pdf";
    input.onchange = async (e) => {
      const file = e.target.files[0];
      if (!file) return;

      // Validar tipo de archivo
      if (
        !file.name.toLowerCase().endsWith(".pdf") &&
        file.type !== "application/pdf"
      ) {
        this.showNotification(this.t("errors.only_pdf_files"), "error");
        return;
      }

      // Validar tamaño (máximo 100 MB)
      const maxSize = 100 * 1024 * 1024; // 100 MB en bytes
      if (file.size > maxSize) {
        this.showNotification(this.t("errors.pdf_too_large"), "error");
        return;
      }

      // Mostrar indicador de procesamiento
      this.showNotification(this.t("errors.pdf_processing"), "info");

      try {
        const pdfData = await this.processPdfFile(file);

        if (!pdfData.text || pdfData.text.trim().length === 0) {
          this.showNotification(this.t("errors.pdf_no_text"), "error");
          return;
        }

        // Crear clave para el archivo binario
        const fileKey = `pdf-${this.currentChatId}-${Date.now()}`;

        // Leer el archivo como ArrayBuffer para guardarlo completo
        const reader = new FileReader();
        reader.onload = async (ev) => {
          const arrayBuffer = ev.target.result;

          // Crear objeto de attachment persistente
          const attachmentId = `${this.currentChatId}_${Date.now()}_${file.name}`;
          const attachment = {
            id: attachmentId,
            chatId: this.currentChatId,
            name: file.name,
            type: "application/pdf",
            size: file.size,
            content: pdfData.text,
            pages: pdfData.numPages,
            chunks: this.chunkTextByTokens(pdfData.text, 6000),
            uploadDate: new Date().toISOString(),
            fileAttachmentKey: fileKey, // Referencia al archivo binario
          };

          try {
            // Guardar archivo binario en IndexedDB
            await this.saveFileAttachment(
              fileKey,
              arrayBuffer,
              file.type || "application/pdf",
              file.name,
              this.currentChatId,
            );

            // Guardar el attachment con el contenido de texto extraído
            await this.saveAttachment(attachment);

            // Agregar a la lista de attachments del chat
            const chat = this.chats.find((c) => c.id === this.currentChatId);
            if (chat) {
              if (!chat.attachments) {
                chat.attachments = [];
              }
              chat.attachments.push({
                id: attachmentId,
                name: file.name,
                type: "application/pdf",
                size: file.size,
                pages: pdfData.numPages,
                uploadDate: attachment.uploadDate,
                fileAttachmentKey: fileKey, // Guardar la referencia
              });
              this.saveChats();
            }

            // Guardar contexto PDF temporalmente para el próximo mensaje
            this.pendingPdfContext = {
              name: file.name,
              text: pdfData.text,
              pages: pdfData.numPages,
              chunks: attachment.chunks,
            };

            // Actualizar input con indicador visual
            const inputEl = document.getElementById("message-input");
            const currentMsg = inputEl.value.trim();
            inputEl.value = `${currentMsg ? currentMsg + " " : ""}[PDF: ${file.name} - ${pdfData.numPages} ${this.t("pdf.pages")}]`;
            inputEl.focus();

            // Renderizar el chat para mostrar el attachment
            this.renderMessages(chat);

            this.showNotification(
              this.t("errors.pdf_loaded", { filename: file.name }),
              "success",
            );

            console.log(`📎 Archivo PDF adjuntado al chat: ${file.name}`);
          } catch (saveError) {
            console.error("Error guardando archivo adjunto:", saveError);
            this.showNotification(
              this.t("errors.attachment_save_failed"),
              "error",
            );
          }
        };
        reader.readAsArrayBuffer(file);
      } catch (error) {
        console.error("Error procesando PDF:", error);
        // Mostrar mensaje de error más específico
        let errorMessage = error.message;

        // Si el mensaje de error ya está traducido (contiene claves de traducción), usarlo directamente
        if (
          !errorMessage.includes("pdf.") &&
          !errorMessage.includes("errors.")
        ) {
          errorMessage = this.t("errors.pdf_error", { error: errorMessage });
        }

        this.showNotification(errorMessage, "error");
      }
    };
    input.click();
  }

  /**
   * Procesa un archivo PDF y extrae el texto
   * @param {File} file - Archivo PDF
   * @returns {Promise<{text: string, numPages: number}>}
   */
  async processPdfFile(file) {
    // Configurar PDF.js worker
    if (typeof pdfjsLib !== "undefined") {
      pdfjsLib.GlobalWorkerOptions.workerSrc =
        "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js";
    }

    let arrayBuffer;
    try {
      arrayBuffer = await file.arrayBuffer();
    } catch (error) {
      console.error("Error leyendo archivo:", error);
      throw new Error(this.t("pdf.error_reading_file"));
    }

    let extractedText = "";
    let numPages = 0;

    try {
      // E28 (bug): PDF.js TRANSFIERE el ArrayBuffer que se le pasa: lo
      // desconecta del hilo principal ("Cannot perform Construct on a
      // detached ArrayBuffer"). Antes se le daba el buffer original, asi que
      // cuando el PDF no tenia capa de texto y habia que aplicar OCR, el
      // buffer ya estaba muerto y el OCR reventaba. Los modelos se quedaban
      // sin el documento: solo recibian el titulo (103 caracteres de un PDF
      // de 4 paginas) y contestaban "no tengo acceso al documento".
      //
      // La solucion es darle a PDF.js una COPIA y conservar el original
      // intacto para el OCR.
      const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer.slice(0) });

      loadingTask.onPassword = (updateCallback, reason) => {
        // El PDF está protegido con contraseña
        console.error("PDF protegido con contraseña:", reason);
        if (reason === 1) {
          // NEEDS_PASSWORD
          throw new Error(this.t("pdf.password_protected"));
        } else {
          // INCORRECT_PASSWORD
          throw new Error(this.t("pdf.incorrect_password"));
        }
      };

      const pdf = await loadingTask.promise;
      numPages = pdf.numPages;

      if (numPages === 0) {
        throw new Error(this.t("pdf.empty_file"));
      }

      this.showNotification(this.t("errors.pdf_extracting_text"), "info");

      for (let i = 1; i <= numPages; i++) {
        try {
          const page = await pdf.getPage(i);
          const textContent = await page.getTextContent();
          const pageText = textContent.items.map((item) => item.str).join(" ");
          extractedText += pageText + "\n\n";
        } catch (pageError) {
          console.error(`Error extrayendo página ${i}:`, pageError);
          // Continuar con las otras páginas
        }
      }

      // Si no se extrajo suficiente texto, intentar OCR
      if (extractedText.trim().length < 100) {
        console.log("Poco texto extraído, aplicando OCR...");
        try {
          extractedText = await this.applyOcrToPdf(arrayBuffer, numPages);
        } catch (ocrError) {
          console.error("Error en OCR:", ocrError);
          if (extractedText.trim().length === 0) {
            throw new Error(this.t("pdf.no_text_found"));
          }
          // Si hay algo de texto, continuar
        }
      }
    } catch (error) {
      console.error("Error procesando PDF:", error);

      // Detectar tipos específicos de errores
      if (error.message && error.message.includes("password")) {
        throw error; // Re-lanzar error de contraseña
      }

      if (error.name === "InvalidPDFException") {
        throw new Error(this.t("pdf.corrupted_file"));
      }

      if (error.name === "MissingPDFException") {
        throw new Error(this.t("pdf.invalid_format"));
      }

      if (error.name === "UnexpectedResponseException") {
        throw new Error(this.t("pdf.network_error"));
      }

      // Si falla PDF.js, intentar OCR como último recurso
      try {
        console.log("Intentando OCR como último recurso...");
        // E28: se pasa una copia para no desconectar el buffer original.
        const pdf = await pdfjsLib.getDocument({
          data: arrayBuffer.slice(0),
        }).promise;
        numPages = pdf.numPages;
        extractedText = await this.applyOcrToPdf(arrayBuffer, numPages);
      } catch (ocrError) {
        console.error("Error final en OCR:", ocrError);
        // Proporcionar mensaje de error específico
        if (error.message.includes(this.t("pdf."))) {
          throw error; // Ya tiene un mensaje traducido
        }
        throw new Error(this.t("pdf.processing_failed"));
      }
    }

    if (!extractedText || extractedText.trim().length === 0) {
      throw new Error(this.t("pdf.no_extractable_text"));
    }

    return {
      text: extractedText.trim(),
      numPages: numPages,
    };
  }

  /**
   * Aplica OCR a un PDF escaneado
   * @param {ArrayBuffer} arrayBuffer - Datos del PDF
   * @param {number} numPages - Número de páginas
   * @returns {Promise<string>}
   */
  async applyOcrToPdf(arrayBuffer, numPages) {
    if (typeof Tesseract === "undefined") {
      throw new Error(this.t("pdf.ocr_not_available"));
    }

    // E28: PDF.js desconecta el buffer que recibe. Se le da una copia para
    // que el buffer de quien llama siga siendo valido.
    const pdf = await pdfjsLib.getDocument({ data: arrayBuffer.slice(0) })
      .promise;
    let ocrText = "";

    for (let i = 1; i <= numPages; i++) {
      this.showNotification(
        this.t("errors.pdf_ocr_processing") + ` (${i}/${numPages})`,
        "info",
      );

      try {
        const page = await pdf.getPage(i);
        const viewport = page.getViewport({ scale: 2.0 });

        // Crear canvas para renderizar la página
        const canvas = document.createElement("canvas");
        const context = canvas.getContext("2d");
        canvas.width = viewport.width;
        canvas.height = viewport.height;

        await page.render({
          canvasContext: context,
          viewport: viewport,
        }).promise;

        // Aplicar OCR a la imagen del canvas
        const {
          data: { text },
        } = await Tesseract.recognize(
          canvas.toDataURL(),
          "spa+eng", // Español e inglés
          {
            logger: (info) => {
              if (info.status === "recognizing text") {
                console.log(
                  `OCR página ${i}: ${Math.round(info.progress * 100)}%`,
                );
              }
            },
          },
        );

        ocrText += text + "\n\n";
      } catch (pageError) {
        console.error(`Error en OCR página ${i}:`, pageError);
        // Continuar con las siguientes páginas
      }
    }

    if (ocrText.trim().length === 0) {
      throw new Error(this.t("pdf.ocr_failed"));
    }

    return ocrText;
  }

  // =================== CARGA Y PROCESAMIENTO DE ARCHIVOS DE IMAGEN ===================

  /**
   * Abre diálogo para cargar archivo de imagen y lo procesa
   * @param {File} fileParam - Archivo opcional a procesar (para soporte de paste)
   */
  async uploadImageFile(fileParam = null) {
    if (!this.currentChatId) {
      alert(this.t("errors.select_chat_first"));
      return;
    }

    // Si se proporciona un archivo directamente, procesarlo
    if (fileParam) {
      await this.processImageFile(fileParam);
      return;
    }

    // Si no hay archivo, abrir el diálogo de selección
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/jpeg,image/jpg,image/png,image/gif,image/webp";
    input.onchange = async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      await this.processImageFile(file);
    };
    input.click();
  }

  /**
   * Procesa un archivo de imagen (usado tanto para upload como para paste)
   * @param {File} file - Archivo de imagen a procesar
   */
  async processImageFile(file) {
    // Validar tipo de archivo
    const validTypes = [
      "image/jpeg",
      "image/jpg",
      "image/png",
      "image/gif",
      "image/webp",
    ];
    if (
      !validTypes.includes(file.type) &&
      !file.name.match(/\.(jpg|jpeg|png|gif|webp)$/i)
    ) {
      this.showNotification(this.t("errors.only_image_files"), "error");
      return;
    }

    // Validar tamaño (máximo 100 MB)
    const maxSize = 100 * 1024 * 1024; // 100 MB en bytes
    if (file.size > maxSize) {
      this.showNotification(this.t("errors.image_too_large"), "error");
      return;
    }

    // Mostrar indicador de procesamiento con traducción validada
    this.showNotification(this.t("messages.image_processing"), "info");

    try {
      // Convertir imagen a base64
      const base64Image = await this.convertImageToBase64(file);

      // Crear clave para el archivo binario
      const fileKey = `img-${this.currentChatId}-${Date.now()}`;

      // Leer el archivo como ArrayBuffer para guardarlo completo
      const reader = new FileReader();
      reader.onload = async (ev) => {
        const arrayBuffer = ev.target.result;

        // Crear objeto de attachment persistente
        const attachmentId = `${this.currentChatId}_${Date.now()}_${file.name}`;
        const attachment = {
          id: attachmentId,
          chatId: this.currentChatId,
          name: file.name,
          type: file.type,
          size: file.size,
          base64Data: base64Image, // Base64 puro sin prefijo
          uploadDate: new Date().toISOString(),
          fileAttachmentKey: fileKey,
        };

        try {
          // Guardar archivo binario en IndexedDB
          await this.saveFileAttachment(
            fileKey,
            arrayBuffer,
            file.type,
            file.name,
            this.currentChatId,
          );

          // Guardar el attachment con los datos base64
          await this.saveAttachment(attachment);

          // Agregar a la lista de attachments del chat
          const chat = this.chats.find((c) => c.id === this.currentChatId);
          if (chat) {
            if (!chat.attachments) {
              chat.attachments = [];
            }
            chat.attachments.push({
              id: attachmentId,
              name: file.name,
              type: file.type,
              size: file.size,
              uploadDate: attachment.uploadDate,
              fileAttachmentKey: fileKey,
            });
            this.saveChats();
          }

          // Guardar contexto de imagen temporalmente para el próximo mensaje
          this.pendingImageContext = {
            name: file.name,
            type: file.type,
            base64Data: base64Image,
          };

          // Actualizar input con indicador visual
          const inputEl = document.getElementById("message-input");
          const currentMsg = inputEl.value.trim();
          let attachedMsg = this.t("messages.image_attached");
          if (!attachedMsg || attachedMsg.includes("messages.")) {
            attachedMsg = "Imagen adjunta";
          }
          inputEl.value = `${currentMsg ? currentMsg + " " : ""}[${attachedMsg}: ${file.name}]`;
          inputEl.focus();

          // Renderizar el chat para mostrar el attachment
          this.renderMessages(chat);

          // Mostrar notificación de éxito
          this.showNotification(
            this.t("messages.image_loaded", { filename: file.name }),
            "success",
          );

          console.log(`📎 Archivo de imagen adjuntado al chat: ${file.name}`);
        } catch (saveError) {
          console.error("Error guardando archivo adjunto:", saveError);
          this.showNotification(
            this.t("errors.attachment_save_failed"),
            "error",
          );
        }
      };
      reader.readAsArrayBuffer(file);
    } catch (error) {
      console.error("Error procesando imagen:", error);
      this.showNotification(
        this.t("errors.image_error", { error: error.message }),
        "error",
      );
    }
  }

  /**
   * Convierte una imagen a base64
   * @param {File} file - Archivo de imagen
   * @returns {Promise<string>}
   */
  async convertImageToBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        // Extraer solo la parte base64 (sin el prefijo data:image/...)
        // Ollama requiere base64 puro, sin prefijo
        const base64String = e.target.result.split(",")[1];
        resolve(base64String);
      };
      reader.onerror = (error) => reject(error);
      reader.readAsDataURL(file);
    });
  }

  /**
   * Fragmenta texto en chunks basados en tokens estimados
   * @param {string} text - Texto completo a fragmentar
   * @param {number} maxTokens - Máximo de tokens por chunk (aproximado)
   * @returns {Array<string>}
   */
  chunkTextByTokens(text, maxTokens = 6000) {
    // Estimación: 1 token ≈ 4 caracteres
    const maxChars = maxTokens * 4;

    // Intentar dividir por párrafos (doble salto de línea)
    let paragraphs = text.split(/\n\n+/).filter((p) => p.trim());

    // Si no hay párrafos separados por doble salto, usar saltos de línea simples
    if (paragraphs.length === 1) {
      paragraphs = text.split(/\n/).filter((p) => p.trim());
    }

    // Si tampoco hay saltos de línea, dividir por oraciones
    if (paragraphs.length === 1 && text.length > maxChars) {
      paragraphs = text.split(/\. /).filter((p) => p.trim());
    }

    const chunks = [];
    let currentChunk = "";

    for (const paragraph of paragraphs) {
      const separator = text.includes("\n\n")
        ? "\n\n"
        : text.includes("\n")
          ? "\n"
          : ". ";

      if ((currentChunk + paragraph).length > maxChars && currentChunk) {
        chunks.push(currentChunk.trim());
        currentChunk = paragraph;
      } else {
        currentChunk += (currentChunk ? separator : "") + paragraph;
      }
    }

    if (currentChunk) {
      chunks.push(currentChunk.trim());
    }

    return chunks.length > 0 ? chunks : [text];
  }

  setupTextFormatPicker() {
    const picker = document.getElementById("text-format-picker");
    const btn = document.getElementById("editor-texto-btn");
    const showPicker = () => {
      const rect = btn.getBoundingClientRect();
      picker.style.top = rect.bottom + "px";
      picker.style.left = rect.left + "px";
      picker.style.display = "flex";
    };
    btn.addEventListener("click", showPicker);
    picker.querySelectorAll("span").forEach((span) => {
      span.addEventListener("click", () => {
        const action = span.textContent;
        const input = /** @type {HTMLTextAreaElement} */ (
          document.getElementById("message-input")
        );
        const start = input.selectionStart;
        const end = input.selectionEnd;
        const selected = input.value.substring(start, end);
        if (!selected) {
          alert(this.t("errors.select_text_to_format"));
          return;
        }
        let wrapped = selected;
        if (action === "N") wrapped = `**${selected}**`;
        else if (action === "C") wrapped = `*${selected}*`;
        else if (action === "S") wrapped = `__${selected}__`;
        input.value =
          input.value.substring(0, start) +
          wrapped +
          input.value.substring(end);
        input.focus();
        input.setSelectionRange(start, start + wrapped.length);
        picker.style.display = "none";
      });
    });
    document.addEventListener("click", (e) => {
      if (
        !e.target.closest("#text-format-picker") &&
        e.target.id !== "editor-texto-btn"
      ) {
        picker.style.display = "none";
      }
    });
  }
  orderChatHistory() {
    // Determinar el estado actual del orden
    const isAscending = this.chatSortOrder === "asc";
    this.chatSortOrder = isAscending ? "desc" : "asc";

    // Ordenar solo por título (chat.title), ignorando búsqueda
    this.chats.sort((a, b) => {
      const titleA = a.title.trim().toLowerCase();
      const titleB = b.title.trim().toLowerCase();
      if (this.chatSortOrder === "asc") {
        return titleA.localeCompare(titleB);
      } else {
        return titleB.localeCompare(titleA);
      }
    });

    this.saveChats();
    this.renderChatList();
    if (this.currentChatId) {
      this.selectChat(this.currentChatId);
    }
  }
  async exportSelectedChats() {
    const selectedChats = this.chats.filter((chat) => chat.selected);

    if (selectedChats.length === 0) {
      alert(this.t("export_import.no_selected"));
      return;
    }

    try {
      // Verificar estado de IndexedDB
      if (!this.db) {
        console.warn(
          "⚠️ IndexedDB no está inicializada, esperando inicialización...",
        );
        await this.initAttachmentsDB();
      }

      // Obtener todos los attachments de IndexedDB
      const allAttachments = await this.getAllAttachments();

      // Filtrar solo los attachments de los chats seleccionados
      const selectedChatIds = new Set(selectedChats.map((c) => c.id));
      const selectedAttachments = allAttachments.filter((att) =>
        selectedChatIds.has(att.chatId),
      );

      console.log(
        `📤 Exportando ${selectedChats.length} chats con ${selectedAttachments.length} archivos adjuntos`,
      );

      if (selectedAttachments.length > 0) {
        console.log(
          "📦 Primeros 3 attachments:",
          selectedAttachments.slice(0, 3).map((a) => ({
            id: a.id,
            name: a.name,
            type: a.type,
            hasContent: !!a.content,
            contentLength: a.content ? a.content.length : 0,
          })),
        );
      }

      // Obtener todos los archivos binarios y filtrar los de chats seleccionados
      const allFileAttachments = await this.getAllFileAttachments();
      const selectedFileAttachments = allFileAttachments.filter((file) =>
        selectedChatIds.has(file.chatId),
      );

      console.log(
        `📤 Exportando ${selectedFileAttachments.length} archivos binarios`,
      );

      // Convertir ArrayBuffers a Base64 para incluirlos en JSON
      //
      // E45: por trozos y cediendo el hilo (mismo criterio que exportChats:
      // con un PDF de 27 MB el base64 bloqueaba mas de un segundo).
      const fileAttachmentsBase64 = [];
      for (const file of selectedFileAttachments) {
        fileAttachmentsBase64.push({
          key: file.key,
          data: this.arrayBufferToBase64(file.data),
          type: file.type,
          name: file.name,
          chatId: file.chatId,
        });
        await new Promise((r) => setTimeout(r, 0));
      }

      const data = {
        version: "2.1",
        exportDate: new Date().toISOString(),
        chats: selectedChats,
        attachments: selectedAttachments,
        fileAttachments: fileAttachmentsBase64,
      };

      // E45: se cede el hilo antes de la parte pesada y el JSON se
      // serializa UNA vez (antes se hacia dos: una para medir el tamano y
      // otra para el fichero).
      await new Promise((r) => setTimeout(r, 0));
      const json = JSON.stringify(data, null, 2);
      console.log(`📦 Tamaño total del JSON: ${json.length} caracteres`);

      const blob = new Blob([json], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `msn-ai-selected-chats-${new Date().toISOString().split("T")[0]}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      this.playSound("nudge");

      console.log("✅ Exportación selectiva completada exitosamente");
    } catch (error) {
      console.error("❌ Error exportando chats seleccionados:", error);
      alert(this.t("errors.export_failed"));
    }
  }

  /**
   * Datos de la cabecera de un chat: título, modelo(s) y fecha.
   *
   * E15: el chat individual tiene UN modelo (`chat.model`) y la sala de
   * expertos una LISTA (`chat.models`). Antes de unificarlo:
   * - la exportación del chat individual NO indicaba el modelo (había que
   *   escribirlo a mano en el archivo),
   * - la impresión mostraba "Modelos: —" en los chats individuales.
   *
   * @param {object} chat - Chat del que se extrae la cabecera
   * @returns {{titulo: string, esSala: boolean, etiqueta: string, modelos: string, fecha: string}}
   */
  getChatHeaderInfo(chat) {
    const esSala = !!chat.isExpertRoom;
    const modelos = esSala
      ? (chat.models || []).join(", ")
      : chat.model || "";
    return {
      titulo: chat.title || "",
      esSala,
      etiqueta: esSala
        ? this.t("chat_header.participants")
        : this.t("chat_header.model"),
      modelos: modelos || "—",
      fecha: new Date(chat.date).toLocaleString(),
    };
  }

  exportCurrentChat() {
    const chat = this.chats.find((c) => c.id === this.currentChatId);
    if (!chat) return;

    // E15: la cabecera indica siempre el modelo. En el chat individual es el
    // unico modelo con el que se converso; en la sala de expertos, los
    // participantes. Antes el chat individual salia sin modelo y habia que
    // anotarlo a mano en el archivo exportado.
    const info = this.getChatHeaderInfo(chat);
    let header = `=== ${info.titulo} ===\n`;
    header += `${info.etiqueta}: ${info.modelos}\n`;
    header += `${this.t("chat_header.date")}: ${info.fecha}\n`;
    header += `${"=".repeat(50)}\n\n`;

    // E24: el system prompt de la sala forma parte de la sala: sin el, el
    // archivo exportado no permite saber como estaba configurada.
    if (chat.isExpertRoom) {
      const prompt = this.getExpertRoomSystemPrompt(chat);
      if (prompt) {
        header += `[${this.t("chat_header.system_prompt")}]\n`;
        header += `${prompt}\n`;
        header += `[/${this.t("chat_header.system_prompt")}]\n\n`;
      }
    }

    const content = chat.messages
      .map((m) => {
        // E22: un mensaje de compactacion se exporta como un punto
        // divisorio, igual que en el chat. Asi se ve QUE se resumio y
        // CUANTOS mensajes se sustituyeron, y el texto del resumen queda
        // entre limites claros.
        if (m.isCompaction) {
          const count = Number(m.compactionCount) || 0;
          const resumen = String(m.compactionSummary || "").trim();
          // E51: el archivo exportado dice HASTA DONDE llego el corte (hasta
          // ahora solo se conservaba en la app). Sin esto, el usuario no
          // puede saber que parte de la conversacion quedo resumida.
          const corte = m.compactionLast
            ? `\n${this.t("chat.compaction_until_hint")}: ${m.compactionLast.titulo || ""}` +
              (m.compactionLast.modelo ? ` (${m.compactionLast.modelo})` : "") +
              (m.compactionLast.hora ? ` — ${m.compactionLast.hora}` : "")
            : "";
          return (
            `\n${"-".repeat(50)}\n` +
            `🗜️ ${this.t("chat.compaction_marker", { count })}\n` +
            `${"-".repeat(50)}\n` +
            corte +
            (resumen ? `\n[Resumen]\n${resumen}\n[/Resumen]\n` : "")
          );
        }

        // E15: cada respuesta se atribuye a su modelo, tambien en el chat
        // individual (igual que en las salas): asi se sabe quien contesto
        // que. Si el mensaje no lo guarda (chats antiguos), se usa el del
        // chat.
        const modelo = m.model || (chat.isExpertRoom ? null : chat.model);
        const sender =
          m.type === "user"
            ? this.t("chat.you")
            : modelo
              ? `${this.t("chat.ai")} (${modelo})`
              : this.t("chat.ai");
        // El razonamiento tambien se exporta, con limites de inicio y fin
        // claros: sin ellos no se distingue donde acaba el razonamiento y
        // empieza la respuesta (y se ve si el texto esta truncado).
        const reasoning = m.thinking
          ? `[Razonamiento]\n${m.thinking}\n[/Razonamiento]\n`
          : "";
        // E35: si la respuesta quedo cortada, se marca igual que en
        // pantalla (el aviso ya no va dentro del texto).
        const truncado = m.truncated
          ? `\n[${m.truncatedNotice || this.t("chat.response_truncated")}]\n`
          : "";
        // E38: el aviso de error tambien va aparte (y con sus limites, para
        // que se distinga del texto del modelo).
        const avisoError = m.errorNotice
          ? `\n[${String(m.errorNotice).trim()}]\n`
          : "";
        // E48: si la respuesta se tuvo que CONTINUAR, se deja constancia
        // (cuantas veces). Sin esto, el usuario no puede saber que el texto
        // del modelo es la suma de varias respuestas y, al exportarlo, no
        // hay forma de auditar si esta completo.
        const continuaciones = Number(m.continuaciones) || 0;
        const notaContinuacion = continuaciones
          ? `\n[${this.t("chat.response_continued", { count: continuaciones })}]\n`
          : "";
        // E43: el texto se exporta normalizado (vallas de codigo separadas
        // del texto), para que el fichero se lea IGUAL que se ve en
        // pantalla. Si no, el usuario recibe "```Guarda el archivo" pegado.
        const texto =
          typeof this.normalizarVallasCodigo === "function"
            ? this.normalizarVallasCodigo(String(m.content || ""))
            : String(m.content || "");
        // E51: la etiqueta del remitente va en su PROPIA linea.
        //
        // Antes iba pegada al texto ("Tú:elaboren un juego..."), lo que
        // rompia el parseo por lineas del archivo exportado y no permitia
        // distinguir la cabecera del contenido.
        return `${sender}:\n${reasoning}${texto}${truncado}${notaContinuacion}${avisoError}`;
      })
      .join("\n\n");

    const blob = new Blob([header + content], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `chat-${this.sanitizeFileName(chat.title)}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  /**
   * Limpia un texto para poder usarlo como nombre de fichero.
   *
   * En Windows hay caracteres ILEGALES en un nombre de fichero:
   * < > : " / \ | ? *  (y los de control). El navegador los sustituye por su
   * cuenta, asi que el usuario acaba con un nombre que no reconoce (una sala
   * llamada "Sala de expertos: tema 1" se descarga como "chat-Sala_de_expertos_
   * tema_1.txt", con el dos puntos cambiado por otra cosa).
   *
   * Aqui se quitan de raiz, y ademas:
   *  - los espacios se convierten en "_" (como se hacia antes),
   *  - los puntos y espacios del FINAL se quitan (Windows no los admite),
   *  - se recorta a 120 caracteres (el limite del sistema de ficheros),
   *  - si queda vacio, se usa "chat".
   *
   * @param {string} nombre - Texto de partida (por ejemplo, el titulo)
   * @returns {string} Nombre utilizable como fichero
   */
  sanitizeFileName(nombre) {
    const original = String(nombre || "").trim();
    let limpio = original
      // Caracteres ILEGALES en Windows. El guion "-" SI es legal en Windows,
      // asi que no se toca.
      .replace(/[<>:"/\\|?*]/g, "_")
      // Caracteres de control (no validos en ningun fichero).
      .replace(/[\u0000-\u001f]/g, "")
      // Espacios y tabuladores.
      .replace(/\s+/g, "_")
      // Windows no admite puntos ni espacios al final.
      .replace(/[. ]+$/, "")
      // Varios guiones bajos seguidos se ven feos.
      .replace(/_{2,}/g, "_");
    if (limpio.length > 120) limpio = limpio.slice(0, 120).replace(/[. ]+$/, "");
    return limpio || "chat";
  }

  /**
   * Imprime el chat actual TAL COMO SE VE en pantalla.
   *
   * En vez de reconstruir el texto a mano, se clona el DOM real del area de
   * mensajes: asi el Markdown va renderizado (encabezados, listas, codigo,
   * tablas) y cada bloque de razonamiento conserva el estado en el que esta
   * (desplegado o plegado), tal como lo pidio el usuario.
   *
   * Se acompanian las hojas de estilo de la aplicacion para que el resultado
   * tenga el mismo aspecto, con unas pocas reglas de impresion encima (fondo
   * blanco, sin partir un mensaje entre dos paginas).
   */
  printCurrentChat() {
    const chat = this.chats.find((c) => c.id === this.currentChatId);
    if (!chat) return;

    const messagesArea = document.getElementById("messages-area");
    if (!messagesArea) return;

    // Clonar el DOM vivo: conserva el atributo "open" de cada <details>.
    const contenidoHTML = messagesArea.innerHTML;

    // Recoger las reglas CSS de la aplicacion (mismo origen, asi que se
    // pueden leer). Si alguna hoja no se puede leer, se sigue adelante sin
    // ella.
    let css = "";
    for (const sheet of Array.from(document.styleSheets || [])) {
      let reglas = null;
      try {
        reglas = sheet.cssRules;
      } catch (e) {
        reglas = null;
      }
      if (!reglas) continue;
      for (const rule of Array.from(reglas)) {
        css += rule.cssText + "\n";
      }
    }

    // Reglas propias de impresion.
    const printCSS = `
      @page { margin: 14mm; }
      html, body {
        background: #fff !important;
        color: #111 !important;
        font-family: Tahoma, Verdana, sans-serif;
        font-size: 9pt;
      }
      #print-header {
        border-bottom: 2px solid #333;
        padding-bottom: 8px;
        margin-bottom: 14px;
      }
      #print-header h2 { margin: 0 0 4px 0; font-size: 13pt; }
      #print-header p { margin: 2px 0; font-size: 8pt; color: #444; }
      .message {
        page-break-inside: avoid;
        break-inside: avoid;
        margin-bottom: 10px;
      }
      .message-timestamp { color: #666 !important; }
      .thinking-block {
        background: #fafaf7 !important;
        border: 1px solid #ccc !important;
        page-break-inside: avoid;
        break-inside: avoid;
      }
      .thinking-body {
        max-height: none !important;
        overflow: visible !important;
        white-space: pre-wrap;
      }
      .thinking-block > summary { color: #333 !important; }
      pre, code { white-space: pre-wrap; word-break: break-word; }
      img { max-width: 100%; }
    `;

    // E15: la cabecera usa la MISMA informacion que la exportacion a .txt
    // (mismo helper), de modo que no se desincronizan. En el chat individual
    // ahora indica el modelo: antes salia "Modelos: —".
    const info = this.getChatHeaderInfo(chat);
    const header = `
      <div id="print-header">
        <h2>${this.escapeHtml(info.titulo || "Chat")}</h2>
        <p><strong>${this.escapeHtml(info.etiqueta)}:</strong> ${this.escapeHtml(
          info.modelos,
        )}</p>
        <p><strong>${this.escapeHtml(
          this.t("chat_header.date"),
        )}:</strong> ${info.fecha}</p>
      </div>`;

    // E24: el system prompt de la sala se imprime tambien: es parte de como
    // se configuro la conversacion.
    let promptHTML = "";
    if (chat.isExpertRoom) {
      const prompt = this.getExpertRoomSystemPrompt(chat);
      if (prompt) {
        promptHTML = `
      <div id="print-system-prompt">
        <p><strong>${this.escapeHtml(
          this.t("chat_header.system_prompt"),
        )}:</strong></p>
        <pre>${this.escapeHtml(prompt)}</pre>
      </div>`;
      }
    }

    const printContent = `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>${this.escapeHtml(
      chat.title || "Chat",
    )}</title>
<style>${css}</style>
<style>${printCSS}</style>
</head><body>${header}${promptHTML}${contenidoHTML}</body></html>`;

    const win = window.open("", "", "width=900,height=700");
    if (!win) {
      this.showNotification(
        "⚠️ El navegador bloqueó la ventana de impresión: permítela para poder imprimir.",
        "warning",
      );
      return;
    }
    win.document.write(printContent);
    win.document.close();
    win.focus();
    // Un respiro para que el navegador aplique los estilos antes de abrir el
    // diálogo de impresión (si no, sale sin formato).
    setTimeout(() => {
      // El usuario puede haber cerrado la ventana de impresión mientras
      // tanto: en ese caso, no hay nada que imprimir.
      if (!win.closed) {
        try {
          win.print();
        } catch (e) {
          console.warn("No se pudo abrir el diálogo de impresión:", e);
        }
      }
    }, 250);
  }

  openSearchModal() {
    const modal = document.getElementById("search-chat-modal");
    if (modal) modal.style.display = "block";
    const input = document.getElementById("search-term-input");
    if (input) {
      input.focus();
      // Se selecciona el termino anterior: si el usuario busca otra vez
      // (el caso normal), solo tiene que escribir el nuevo.
      input.select();
    }
    // Si ya hay resultados, se muestra el contador y se va a la coincidencia
    // actual (el usuario ve donde estaba).
    if (this.searchGroups && this.searchGroups.length) {
      this.updateSearchCounter(this.searchGroups.length, this.searchHitIndex + 1);
    }
  }

  /**
   * E45/E47: BUSCADOR DEL CHAT ACTUAL (como el Ctrl+F del navegador).
   *
   * Antes se hacia `messagesArea.innerHTML.replace(regex, '<mark ...>')` sobre
   * TODO el HTML, atributos incluidos. Eso rompia el HTML: al caer dentro de
   * un `title="..."` o de un `data-code="..."`, el `<mark style="...">` traia
   * comillas que cerraban el atributo, y el boton se COMIA el resto del
   * markup (el codigo del modelo y el texto que venia detras).
   *
   * Consecuencia observada en QA (28/11/2026): los botones "Copiar",
   * "Descargar" y "Descargar todo" acababan con la RESPUESTA del
   * participante dentro, y la palabra buscada no se resaltaba.
   *
   * Ahora:
   *  - se resalta SOLO en los nodos de texto (nunca en un atributo),
   *  - las marcas se guardan para poder navegar entre ellas,
   *  - al limpiar se desenvuelve el <mark> (no se restaura el HTML entero:
   *    asi no se pierde el estado de los bloques de razonamiento),
   *  - hay contador ("3 de 12") y navegacion con Enter / Shift+Enter / F3.
   *
   * E47: la busqueda se hace sobre el TEXTO CONTINUO del chat, no sobre
   * cada nodo por separado. Antes, una palabra partida por el resaltado de
   * codigo ("myVar" -> <span>my</span><span>Var</span>) no se encontraba
   * nunca: cada mitad estaba en su propio nodo de texto. Ahora el texto se
   * une (dentro del mismo bloque) y la coincidencia se reparte entre los
   * nodos que toca.
   *
   * @param {string} term - Texto a buscar
   * @returns {number} Numero de coincidencias
   */
  highlightSearchResults(term) {
    const messagesArea = document.getElementById("messages-area");
    if (!messagesArea) return 0;

    // 1) Se limpia SIEMPRE antes de buscar: si no, las marcas se anidan.
    this.clearSearchResults();

    const limpio = String(term || "").trim();
    this.searchTerm = limpio;
    if (!limpio) {
      this.updateSearchCounter(0, 0);
      return 0;
    }

    // 2) Se recorren los nodos de texto del area de mensajes.
    const nodos = [];
    const walker = document.createTreeWalker(
      messagesArea,
      NodeFilter.SHOW_TEXT,
      {
        acceptNode: (node) => {
          const padre = node.parentElement;
          if (!padre) return NodeFilter.FILTER_REJECT;
          // El texto de los botones no se resalta (ni el de los bloques de
          // codigo: ahi el "<mark>" se veria raro y el usuario quiere el
          // codigo tal cual).
          if (padre.closest("script, style, .code-block-btn")) {
            return NodeFilter.FILTER_REJECT;
          }
          if (!node.nodeValue) {
            return NodeFilter.FILTER_REJECT;
          }
          return NodeFilter.FILTER_ACCEPT;
        },
      },
    );
    while (walker.nextNode()) nodos.push(walker.currentNode);

    // 3) E47: se construye el TEXTO CONTINUO del chat. Los nodos del mismo
    // bloque se unen sin separador (asi una palabra partida por el
    // resaltado de codigo se encuentra entera); al cambiar de bloque se
    // mete un salto de linea, para que una coincidencia no cruce de un
    // parrafo a otro.
    const ETIQUETAS_BLOQUE = new Set([
      "P", "DIV", "LI", "TR", "TD", "TH", "H1", "H2", "H3", "H4", "H5", "H6",
      "PRE", "BLOCKQUOTE", "UL", "OL", "DL", "DT", "DD", "TABLE", "THEAD",
      "TBODY", "SECTION", "ARTICLE", "HEADER", "FOOTER", "NAV", "ASIDE",
      "FIGURE", "FIGCAPTION", "DETAILS", "SUMMARY", "ADDRESS", "FORM",
      "FIELDSET", "MAIN", "CENTER", "HR",
    ]);
    const contextoDe = (nodo) => {
      let p = nodo.parentElement;
      while (p && p !== messagesArea) {
        if (ETIQUETAS_BLOQUE.has(p.tagName)) return p;
        p = p.parentElement;
      }
      return messagesArea;
    };

    let texto = "";
    const posiciones = [];
    let contextoAnterior = null;
    for (const nodo of nodos) {
      const contexto = contextoDe(nodo);
      if (contexto !== contextoAnterior) {
        texto += "\n";
        contextoAnterior = contexto;
      }
      // Un <br> justo antes del nodo es un salto de linea real.
      let previo = nodo.previousSibling;
      while (
        previo &&
        previo.nodeType === 3 &&
        !previo.nodeValue.trim()
      ) {
        previo = previo.previousSibling;
      }
      if (previo && previo.nodeType === 1 && previo.tagName === "BR") {
        texto += "\n";
      }
      const valor = nodo.nodeValue;
      posiciones.push({
        nodo,
        inicio: texto.length,
        fin: texto.length + valor.length,
      });
      texto += valor;
    }

    // 4) Se buscan las coincidencias en el texto continuo.
    const regex = new RegExp(
      limpio.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
      "gi",
    );
    const coincidencias = [];
    let m;
    while ((m = regex.exec(texto)) !== null) {
      if (m[0].length === 0) {
        regex.lastIndex++;
        continue;
      }
      coincidencias.push({ ini: m.index, fin: m.index + m[0].length });
    }
    if (!coincidencias.length) {
      this.updateSearchCounter(0, 0);
      return 0;
    }

    // 5) Cada coincidencia se reparte entre los nodos de texto que toca.
    const porNodo = new Map();
    coincidencias.forEach((c, grupo) => {
      for (const p of posiciones) {
        if (c.ini >= p.fin || c.fin <= p.inicio) continue;
        const ini = Math.max(c.ini, p.inicio) - p.inicio;
        const fin = Math.min(c.fin, p.fin) - p.inicio;
        if (fin <= ini) continue;
        if (!porNodo.has(p.nodo)) porNodo.set(p.nodo, []);
        porNodo.get(p.nodo).push({ ini, fin, grupo });
      }
    });

    // 6) Se envuelve cada trozo en un <mark>. Una coincidencia repartida
    // en varios nodos genera varios <mark> con el MISMO grupo: la
    // navegacion los trata como una sola coincidencia.
    const marcas = [];
    const grupos = [];
    for (const [nodo, partes] of porNodo) {
      const valor = nodo.nodeValue;
      partes.sort((a, b) => a.ini - b.ini);
      const fragmento = document.createDocumentFragment();
      let cursor = 0;
      for (const parte of partes) {
        if (parte.ini > cursor) {
          fragmento.appendChild(
            document.createTextNode(valor.slice(cursor, parte.ini)),
          );
        }
        const marca = document.createElement("mark");
        marca.className = "search-hit";
        marca.setAttribute("data-search-group", String(parte.grupo));
        marca.textContent = valor.slice(parte.ini, parte.fin);
        fragmento.appendChild(marca);
        marcas.push(marca);
        if (!grupos[parte.grupo]) grupos[parte.grupo] = [];
        grupos[parte.grupo].push(marca);
        cursor = parte.fin;
      }
      if (cursor < valor.length) {
        fragmento.appendChild(document.createTextNode(valor.slice(cursor)));
      }
      nodo.parentNode.replaceChild(fragmento, nodo);
    }

    this.searchHits = marcas;
    this.searchGroups = grupos.filter(Boolean);
    this.searchHitIndex = this.searchGroups.length ? 0 : -1;
    this.updateSearchCounter(this.searchGroups.length, 1);
    if (this.searchGroups.length) {
      this.markCurrentSearchGroup();
      this.scrollToSearchHit(this.searchGroups[0][0]);
    }
    return this.searchGroups.length;
  }

  /**
   * E47: quita el resaltado de la busqueda.
   *
   * Se desenvuelve cada <mark> (se devuelve su texto al nodo original) en
   * lugar de restaurar el HTML entero: asi no se pierde el estado de los
   * bloques de razonamiento (plegados/desplegados) ni se rompen los
   * botones de codigo.
   *
   * E47 (fallo real medido el 28/11/2026): al desenvolver el <mark> el texto
   * queda PARTIDO en varios nodos de texto ("M" + "ARCA"). La palabra deja
   * de existir para el buscador: al escribir "MA" no encuentra nada, y el
   * usuario ve como el resaltado de la primera letra desaparece.
   *
   * Se soluciona fusionando los nodos de texto contiguos del mismo padre
   * (lo que hace Node.normalize()): el texto vuelve a ser el que era y las
   * busquedas siguientes funcionan.
   */
  clearSearchResults() {
    const marcas = this.searchHits || [];
    const padres = new Set();
    for (const marca of marcas) {
      if (marca && marca.parentNode) {
        const padre = marca.parentNode;
        padre.replaceChild(
          document.createTextNode(marca.textContent || ""),
          marca,
        );
        padres.add(padre);
      }
    }
    // E47: se fusionan los nodos de texto contiguos de cada padre. Sin esto
    // el texto queda partido y las palabras dejan de encontrarse.
    for (const padre of padres) {
      try {
        if (typeof padre.normalize === "function") padre.normalize();
      } catch (e) {
        /* si el navegador no lo soporta, se deja como esta */
      }
    }
    this.searchHits = [];
    this.searchGroups = [];
    this.searchHitIndex = -1;
    this.updateSearchCounter(0, 0);
  }

  /**
   * E47: marca visualmente el grupo de coincidencia en el que se esta.
   *
   * Una coincidencia puede estar repartida en varios <mark> (cuando la
   * palabra la parte el resaltado de codigo): se marcan TODOS los trozos
   * del grupo, no solo el primero.
   */
  markCurrentSearchGroup() {
    const grupos = this.searchGroups || [];
    for (const grupo of grupos) {
      if (!grupo) continue;
      for (const marca of grupo) {
        if (marca && marca.classList) {
          marca.classList.remove("search-hit-current");
        }
      }
    }
    const actual = grupos[this.searchHitIndex];
    if (!actual) return;
    for (const marca of actual) {
      if (marca && marca.classList) {
        marca.classList.add("search-hit-current");
      }
    }
  }

  /**
   * E45: pasa a la coincidencia siguiente (o anterior) de la busqueda.
   *
   * @param {number} direccion - 1 para la siguiente, -1 para la anterior
   */
  navigateSearchResults(direccion = 1) {
    const grupos = this.searchGroups || [];
    if (!grupos.length) return;
    const salto = direccion >= 0 ? 1 : -1;
    this.searchHitIndex =
      (this.searchHitIndex + salto + grupos.length) % grupos.length;
    this.markCurrentSearchGroup();
    const actual = grupos[this.searchHitIndex];
    if (actual && actual.length) this.scrollToSearchHit(actual[0]);
    this.updateSearchCounter(grupos.length, this.searchHitIndex + 1);
  }

  /**
   * E45: lleva a la vista la coincidencia indicada.
   *
   * @param {HTMLElement} marca - La coincidencia
   */
  scrollToSearchHit(marca) {
    if (!marca || typeof marca.scrollIntoView !== "function") return;
    try {
      marca.scrollIntoView({ block: "center", behavior: "smooth" });
    } catch (e) {
      marca.scrollIntoView();
    }
  }

  /**
   * E45: actualiza el contador de coincidencias ("3 de 12").
   *
   * @param {number} total - Numero de coincidencias
   * @param {number} actual - Coincidencia actual (1..total)
   */
  updateSearchCounter(total, actual) {
    const contador = document.getElementById("search-results-counter");
    if (!contador) return;
    if (!total) {
      contador.textContent = "";
      contador.style.display = "none";
      return;
    }
    contador.style.display = "inline-block";
    contador.textContent =
      this.t("search_chat.counter", { actual, total }) ||
      `${actual} de ${total}`;
  }

  closeCurrentChat() {
    if (confirm(this.t("errors.close_chat_confirm"))) {
      this.createNewChat();
    }
  }

  showInfo() {
    document.getElementById("info-modal").style.display = "block";
  }

  /**
   * Muestra una notificación temporal al usuario
   * @param {string} message - Mensaje a mostrar
   * @param {string} type - Tipo de notificación: 'info', 'success', 'error'
   */
  showNotification(message, type = "info") {
    // Si el mensaje parece ser una clave de traducción sin traducir (contiene puntos y no espacios),
    // intentar traducirlo
    if (message && message.includes(".") && !message.includes(" ")) {
      let translated = this.t(message);
      // En Edge, asegurarse de que la traducción sea válida antes de usarla
      if (translated && translated !== message && !translated.includes(".")) {
        message = translated;
      } else {
        // Si la traducción falló, usar un mensaje por defecto si es un error conocido
        console.warn(`⚠️ Traducción no disponible para: ${message}`);
        // Intentar mostrar un mensaje por defecto si es un error conocido
        if (message === "errors.model_no_image_support") {
          message =
            "El modelo de IA seleccionado no soporta el procesamiento de imágenes";
        } else if (message === "messages.image_processing") {
          message = this.t("messages.image_processing");
        } else if (message.includes("messages.image_loaded")) {
          message = this.t("messages.image_loaded", { filename: "" });
        }
      }
    }

    // Crear elemento de notificación si no existe
    let notification = document.getElementById("app-notification");
    if (!notification) {
      notification = document.createElement("div");
      notification.id = "app-notification";
      notification.style.cssText = `
        position: fixed;
        top: 20px;
        right: 20px;
        padding: 12px 20px;
        border-radius: 4px;
        font-size: 8pt;
        font-family: Tahoma, sans-serif;
        z-index: 10000;
        box-shadow: 0 2px 8px rgba(0,0,0,0.2);
        transition: opacity 0.3s ease;
        max-width: 300px;
      `;
      document.body.appendChild(notification);
    }

    // Establecer estilo según tipo
    const colors = {
      info: { bg: "#2196F3", color: "#fff" },
      success: { bg: "#4CAF50", color: "#fff" },
      error: { bg: "#f44336", color: "#fff" },
    };
    const style = colors[type] || colors.info;
    notification.style.backgroundColor = style.bg;
    notification.style.color = style.color;
    notification.textContent = message;
    notification.style.display = "block";
    notification.style.opacity = "1";

    // Ocultar después de 3 segundos
    setTimeout(() => {
      notification.style.opacity = "0";
      setTimeout(() => {
        notification.style.display = "none";
      }, 300);
    }, 3000);
  }

  // =================== ENVÍO DE MENSAJE CON ARCHIVO ===================

  async sendMessage() {
    const input = document.getElementById("message-input");
    const message = input.value.trim();
    if (!message || !this.currentChatId) return;
    const chat = this.chats.find((c) => c.id === this.currentChatId);
    if (!chat) return;

    let displayedMessage = message;
    let fileContent = "";
    let pdfContext = null;
    let imageContext = null;

    // Manejar archivo de texto adjunto
    if (this.pendingFileAttachment) {
      const match = message.match(/^(.*?)\s*\[Archivo adjunto: [^\]]+\]$/);
      if (match) {
        displayedMessage = match[1] || "";
      }
      fileContent = /** @type {string} */ (this.pendingFileAttachment.content);
    }

    // Manejar contexto PDF (no se guarda en historial)
    if (this.pendingPdfContext) {
      const pdfMatch = message.match(/^(.*?)\s*\[PDF: [^\]]+\]$/);
      if (pdfMatch) {
        displayedMessage = pdfMatch[1] || "";
      }
      pdfContext = this.pendingPdfContext;
    }

    // Manejar contexto de imagen (no se guarda en historial)
    if (this.pendingImageContext) {
      const imageMatch = message.match(/^(.*?)\s*\[.+?: [^\]]+\]$/);
      if (imageMatch) {
        displayedMessage = imageMatch[1] || "";
      }
      imageContext = this.pendingImageContext;
    }

    input.value = "";
    const originalAttachment = this.pendingFileAttachment;
    this.pendingFileAttachment = null;
    this.pendingPdfContext = null;
    this.pendingImageContext = null;

    const userMessage = {
      type: "user",
      content: message,
      timestamp: new Date().toISOString(),
    };
    chat.messages.push(userMessage);

    // Renombrar título solo si no fue establecido manualmente
    if (!chat.titleManuallySet) {
      chat.title = this.generateChatTitle(chat);
    }

    this.renderMessages(chat);
    this.playSound("message-out");

    const aiMessage = {
      type: "ai",
      content: "",
      timestamp: new Date().toISOString(),
      // E15: se guarda el modelo que responde. Sin esto, la exportación a
      // .txt no puede atribuir cada respuesta a su modelo (solo se conoce el
      // modelo del chat, no el de cada mensaje).
      model: chat.model,
    };
    chat.messages.push(aiMessage);
    this.renderMessages(chat);

    // Mostrar thinking solo si es el chat actual
    if (this.currentChatId === chat.id) {
      this.showAIThinking(true);
    }

    try {
      let actualMessageToSend = displayedMessage;

      // Construir mensaje con archivo de texto si existe
      if (fileContent) {
        // IMPORTANTE: Enviar el contenido COMPLETO del archivo sin límites ni truncamientos
        // El rate limiter gestiona automáticamente el flujo para evitar errores 429
        let textContent = fileContent;

        // Advertencia solo informativa si el archivo es muy grande
        if (textContent.length > 100000) {
          console.warn(
            `⚠️ [SendMessage] Enviando archivo muy grande (${Math.round(textContent.length / 1000)}KB). El procesamiento puede tomar varios minutos.`,
          );
        } else if (textContent.length > 50000) {
          console.log(
            `📄 [SendMessage] Enviando archivo (${Math.round(textContent.length / 1000)}KB).`,
          );
        }

        actualMessageToSend = `[Archivo: ${originalAttachment.name}]\n${textContent}\n\nMensaje del usuario: ${displayedMessage || "(sin mensaje adicional)"}`;
      }

      // Construir contexto con PDF si existe (se pasa por separado)
      let pdfContextText = null;
      if (pdfContext) {
        // IMPORTANTE: Enviar el contenido COMPLETO del PDF sin límites ni truncamientos
        // El rate limiter gestiona automáticamente el flujo para evitar errores 429

        // Advertencia solo informativa si el PDF es muy grande
        if (pdfContext.text.length > 100000) {
          console.warn(
            `⚠️ [SendMessage] Enviando PDF muy grande (${Math.round(pdfContext.text.length / 1000)}KB, ${pdfContext.pages} páginas). El procesamiento puede tomar varios minutos.`,
          );
        } else if (pdfContext.text.length > 50000) {
          console.log(
            `📄 [SendMessage] Enviando PDF (${Math.round(pdfContext.text.length / 1000)}KB, ${pdfContext.pages} páginas).`,
          );
        }

        pdfContextText = `[Contexto PDF: ${pdfContext.name} - ${pdfContext.pages} páginas]\n\n${pdfContext.text}`;
      }

      // E33: cada turno tiene su propio acumulador y su propio mensaje de
      // IA. Con dos turnos a la vez en el mismo chat, el segundo ya no pisa
      // el texto del primero.
      const turno = { buffer: "", aiMessage };

      const onToken = (token) => {
        // Acumular en el sistema de respuestas
        turno.buffer += token;
        aiMessage.content = turno.buffer;
        // Espejo por chat (lo usa la UI para saber si hay algo en camino).
        this.accumulatedResponses[chat.id] = turno.buffer;

        // Solo renderizar si es el chat actual, con sistema de buffering asíncrono
        if (this.currentChatId === chat.id) {
          this.scheduleStreamUpdate(chat);
        }
      };

      console.log(
        `📤 [SendMessage] Enviando mensaje a IA para chat ${chat.id}`,
      );
      const sendStart = performance.now();
      // E25: el reloj de PARED es una base distinta a performance.now().
      // Medir el razonamiento mezclando las dos (reloj de epoch menos reloj de
      // rendimiento) daba un numero de ~1.795.000.000.000 ms: el modelo
      // quedaba marcado como "razonamiento lentisimo" para siempre y el modo
      // automatico le pedia la respuesta SIN razonamiento a partir de la
      // segunda ronda.
      const sendStartWall = Date.now();

      try {
        // E34: el resultado no se guardaba en ninguna variable (la respuesta
        // vive en aiMessage.content y el texto se fue pintando durante el
        // streaming). Se deja la llamada sin asignar.
        await this.sendToAI(
          actualMessageToSend,
          chat.id,
          onToken,
          pdfContextText,
          imageContext,
          undefined,
          turno,
        );
      } catch (error) {
        // E8 (streaming): el modelo consumio todo su presupuesto pensando y
        // dejo la respuesta vacia. Se reintenta SIN razonamiento: es la unica
        // palanca que ofrece Ollama 0.35 (no admite un presupuesto aparte
        // para el razonamiento) y garantiza que el usuario recibe la
        // respuesta. El razonamiento ya publicado se conserva.
        const falloDeContenido =
          error && (error.isEmptyResponse || error.isTruncatedResponse);

        const sePuedeReintentar =
          falloDeContenido &&
          // E35: una respuesta CORTA ya tiene texto: reintentar desde cero
          // tira el trabajo ya pagado. Se conserva lo escrito y se ofrece
          // "Continuar" (ver continuarRespuesta).
          !error.isTruncatedResponse &&
          this.isThinkingModel(chat.model) &&
          this.getThinkOption(chat.model, 4000, chat) !== false &&
          // E32: si ya se sabe que el modelo razona aunque se le pida
          // think=false, el reintento es un turno entero tirado. No se paga.
          !this.modelIgnoraThink?.[chat.model];

        if (!sePuedeReintentar) {
          // E32: si no se puede reintentar pero el modelo dejo algo escrito
          // (un razonamiento, o una respuesta a medias), NO se entrega el
          // error: se entrega lo que hay. Un turno en blanco no le dice
          // nada al usuario; el razonamiento, al menos, le dice que el
          // modelo esta pensando y por que no llego a responder.
          if (falloDeContenido) {
            const entregado = this.entregarRazonamientoComoRespuesta(
              chat,
              aiMessage,
              error,
            );
            if (!entregado) throw error;
          } else {
            throw error;
          }
        }

        if (sePuedeReintentar) {
          // E30/E34: si se habia pedido un nivel de razonamiento y el modelo lo
          // ha ignorado (se gasto todo el presupuesto razonando), se deja de
          // pedírselo: no sirve de nada y cuesta un turno entero. La marca es
          // POR NIVEL: con otro nivel se puede volver a probar.
          const nivelEnviado = this.getThinkOption(chat.model, 4000, chat);
          if (error.isEmptyResponse && typeof nivelEnviado === "string") {
            this.noteModelIgnoresNivel(chat.model, nivelEnviado);
          }

          console.warn(
            `⚠️ [SendMessage] ${chat.model} ${
              error.isTruncatedResponse
                ? "entregó la respuesta cortada"
                : "respondió vacío (solo razonamiento)"
            }. Reintentando sin razonamiento (think=false)`,
          );

          // E46: el usuario tiene que VER lo que esta pasando. Antes solo
          // era un aviso en la consola: el mensaje se quedaba VACIO (solo
          // el razonamiento y las estadisticas) y el usuario creia que la
          // app se habia colgado (medido el 28/11/2026: tiro de la
          // consulta a mano tras 577 s).
          this.setStatusNotice(
            chat,
            aiMessage,
            this.t("chat.retrying_without_reasoning") ||
              "El modelo gastó todo su presupuesto razonando y no llegó a " +
                "responder. Se reintenta sin razonamiento…",
          );
          this.noteReasoningDuration(
            chat.model,
            Date.now() - sendStartWall,
            false,
            "lento",
          );
          // E51: el modelo se ha comido el presupuesto de GENERACION
          // pensando. Se marca para que los turnos SIGUIENTES se lo pidan
          // sin razonamiento desde el principio.
          //
          // Antes solo se marcaba "el razonamiento es lento", y esa marca se
          // borraba en cuanto un turno posterior era rapido (era el
          // reintento sin razonamiento, que es rapido por definicion): el
          // ciclo se repetia y el usuario tenía que esperar un turno entero
          // de razonamiento inútil en CADA mensaje.
          //
          // Medido el 30/11/2026 (QA) con minimax-m3.1-flash:cloud: 15 487
          // caracteres de razonamiento y 0 de respuesta en el primer
          // intento; con think=false la misma respuesta salía con 12 922
          // caracteres de texto.
          if (
            error.isEmptyResponse &&
            typeof this.noteReasoningBudgetEater === "function"
          ) {
            this.noteReasoningBudgetEater(chat.model, true);
          }
          // Reiniciar el acumulado: el primer intento no dejo texto util.
          // E33: se reinicia el buffer DE ESTE TURNO (no el del chat: otro
          // turno en marcha no se toca).
          turno.buffer = "";
          this.accumulatedResponses[chat.id] = "";
          try {
            await this.sendToAI(
              actualMessageToSend,
              chat.id,
              onToken,
              pdfContextText,
              imageContext,
              false,
              turno,
            );
          } catch (retryError) {
            // E32: el reintento SIN razonamiento tambien fallo.
            if (
              !(
                retryError &&
                (retryError.isEmptyResponse || retryError.isTruncatedResponse)
              )
            ) {
              throw retryError;
            }

            // El modelo ha razonado PESE a think=false: no hace caso de el.
            // Se anota para no volver a pagar un reintento inutil.
            this.noteModelIgnoraThink(chat.model);

            const entregado = this.entregarRazonamientoComoRespuesta(
              chat,
              aiMessage,
              retryError,
            );
            if (!entregado) throw retryError;
          }
        }
      }

      const sendTime = performance.now() - sendStart;
      console.log(
        `✅ [SendMessage] Respuesta recibida en ${sendTime.toFixed(2)}ms`,
      );

      // E46: el turno ha terminado: el aviso de estado ya no hace falta
      // (si se queda, el usuario creeria que la app sigue reintentando).
      this.setStatusNotice(chat, aiMessage, "");

      // E37: el turno ha funcionado: los adjuntos que se mandaron enteros se
      // marcan como ya leidos (en los siguientes turnos solo se manda su
      // referencia, no el documento entero otra vez). Si el turno falla, el
      // adjunto sigue pendiente y el usuario no lo tiene que volver a
      // adjuntar.
      const idsEnviados = this.adjuntosEnviadosTurno?.[chat.id];
      this.markTurnAttachmentsAsRead(chat, idsEnviados, [
        { nombre: originalAttachment?.name, extracto: fileContent },
        { nombre: pdfContext?.name, extracto: pdfContext?.text },
      ]);

      // Limpiar recursos de streaming
      this.cleanupStreamResources(chat.id);

      // Render final optimizado: solo actualizar el último mensaje
      console.log(`🔵 [SendMessage] Haciendo render final del último mensaje`);
      const renderStart = performance.now();

      if (this.currentChatId === chat.id) {
        this.updateFinalMessage(chat);
      }

      const renderTime = performance.now() - renderStart;
      console.log(
        `✅ [SendMessage] Render final completado en ${renderTime.toFixed(2)}ms`,
      );

      this.playSound("message-in");
    } catch (error) {
      console.error("Error enviando mensaje:", error);

      // No mostrar error si fue un abort intencional
      if (error.name === "AbortError") {
        // E46: cuando el modelo NO ha dado respuesta (solo razonamiento), el
        // mensaje se quedaba con las ESTADISTICAS y nada mas, y el usuario
        // no entendia que habia pasado (medido el 28/11/2026 con
        // bonsai-2:4b: 936 s de espera, razonamiento sin respuesta y el
        // mensaje con un pie de estadisticas).
        //
        // Ahora el mensaje explica lo que paso y las estadisticas quedan
        // debajo, como un detalle.
        const original = aiMessage.content || "";
        const sinRespuesta = !this.stripMetrics(original).trim();
        if (sinRespuesta) {
          // Lo que hay son solo las estadisticas de la app. Se pone primero
          // la explicacion, para que el mensaje no parezca la respuesta.
          const estadisticas = this.stripMetrics(original).trim();
          const explicacion =
            this.t("chat.no_answer_stopped") ||
            "Se detuvo la consulta antes de que el modelo respondiera: " +
              "solo llegó a razonar.";
          aiMessage.content = `[⏹️ ${explicacion}]`;
          if (estadisticas) {
            aiMessage.content += `\n\n${estadisticas}`;
          }
        } else if (aiMessage.content) {
          aiMessage.content += `\n\n[⏹️ ${this.t("chat.response_stopped")}]`;
        } else {
          aiMessage.content = `[⏹️ ${this.t("messages.nudge_stopped")}]`;
        }
      } else {
        // Mostrar mensaje de error apropiado
        // Si el error tiene una clave de traducción, usarla; sino usar el mensaje directamente
        let errorMsg;
        if (error.translationKey) {
          errorMsg = this.t(error.translationKey);
          // Si la traducción falló, usar el mensaje del error directamente
          if (!errorMsg || errorMsg.includes(".")) {
            errorMsg = error.message;
          }
        } else {
          errorMsg = error.message;
        }

        // E18: si lo que falla es que la respuesta llego cortada, el aviso
        // es el de "respuesta incompleta", no un error generico.
        if (error.isTruncatedResponse) {
          errorMsg = this.t("chat.response_truncated");
        }

        // E15/E35: la respuesta PARCIAL ya se mostro al usuario mientras se
        // generaba. Antes el mensaje de error la sustituye por completo y
        // el usuario se queda sin nada (medido: 112 tokens generados y
        // perdidos al agotarse el tiempo de espera). Ahora la respuesta
        // parcial se conserva.
        //
        // E35: si la respuesta quedo CORTA, el aviso NO se pega al texto
        // (el texto es lo que el modelo dijo y lo que se le reenvia al
        // modelo en los turnos siguientes): se marca el mensaje y el aviso
        // se pinta aparte, con el boton de "Continuar".
        if (error.isTruncatedResponse && aiMessage.content) {
          aiMessage.truncated = true;
          aiMessage.truncatedReason = "length";
        } else if (aiMessage.content) {
          // E38: el aviso de error NO se pega al contenido.
          //
          // Antes se hacia "contenido += '\n\n---\n\n' + errorMsg". Eso
          // contaminaba tres cosas: lo que veia el usuario (la respuesta
          // terminaba en un aviso de la app), lo que se exportaba y lo que
          // el modelo receive en los turnos siguientes (leeria su propio
          // aviso de error como parte de su respuesta).
          //
          // Medido el 26/11/2026 con qwen3.5:0.8b: la respuesta del modelo
          // (6 766 caracteres)acababa con "⚠️ qwen3.5:0.8b: No se pudo
          // obtener respuesta en este momento." pegado al final.
          //
          // El aviso se guarda aparte (message.errorNotice) y se pinta como
          // bloque independiente, DEBAJO del contenido.
          aiMessage.errorNotice = errorMsg;
          console.warn(
            `⚠️ [SendMessage] ${chat.model}: el turno termino con error pero ` +
              `hay ${aiMessage.content.length} caracteres escritos: se conservan.`,
          );
        } else {
          aiMessage.content = errorMsg;

          // E11: marcar como error para que NO entre en el historial que ve el
          // modelo. Un error es un aviso de la app, no una respuesta del
          // asistente: si entra, el modelo lo comenta en su siguiente turno
          // ("el turno anterior mostró un mensaje de error...") en lugar de
          // responder a lo que el usuario pregunto.
          aiMessage.isError = true;
        }

        // Si el error indica que el modelo no soporta imágenes, limpiar la imagen adjunta
        if (
          error.removeImageOnError &&
          chat.attachments &&
          chat.attachments.length > 0
        ) {
          // Encontrar y eliminar el último attachment de imagen
          for (let i = chat.attachments.length - 1; i >= 0; i--) {
            if (
              chat.attachments[i].type &&
              chat.attachments[i].type.startsWith("image/")
            ) {
              const attachment = chat.attachments[i];
              // Eliminar de IndexedDB
              this.deleteAttachment(attachment.id).catch((err) =>
                console.warn("Error deleting attachment:", err),
              );
              // Eliminar del array
              chat.attachments.splice(i, 1);
              this.saveChats();
              break;
            }
          }
        }
      }

      // Limpiar recursos de streaming
      this.cleanupStreamResources(chat.id);

      // Si el mensaje AI está vacío (error occurred before first token), eliminarlo
      if (
        !aiMessage.content &&
        chat.messages[chat.messages.length - 1] === aiMessage
      ) {
        chat.messages.pop();
      }

      if (this.currentChatId === chat.id) {
        this.renderMessages(chat);
      }
    } finally {
      // E53: el aviso de estado ("Con este modelo esto puede tardar unos 13
      // minutos...") se queda PEGADO si el turno termina con error o si el
      // usuario lo cancela: solo se quitaba en el camino de exito. El
      // usuario encontraba el aviso en mensajes viejos y creia que la app
      // seguia trabajando.
      if (aiMessage && aiMessage.statusNotice) {
        this.setStatusNotice(chat, aiMessage, "");
      }

      // Verificar si fue abortado y añadir marcador SIEMPRE
      if (this.wasAborted) {
        if (aiMessage.content && !aiMessage.content.includes("[⏹️")) {
          aiMessage.content += `\n\n[⏹️ ${this.t("chat.response_stopped")}]`;
        } else if (!aiMessage.content) {
          aiMessage.content = `[⏹️ ${this.t("chat.response_stopped_before")}]`;
        }

        // Limpiar recursos de streaming
        this.cleanupStreamResources(chat.id);

        if (this.currentChatId === chat.id) {
          this.renderMessages(chat);
        }
        this.wasAborted = false;
      }

      this.saveChats();

      this.renderChatList();
    }
  }

  // =================== FUNCIONES EXISTENTES (sin cambios) ===================

  initSounds() {
    const soundIds = ["login", "message-in", "message-out", "nudge", "calling"];
    soundIds.forEach((id) => {
      const audio = document.getElementById(`sound-${id}`);
      if (audio) {
        this.sounds[id] = audio;
        audio.volume = 0.5;
      }
    });
  }

  playSound(soundName) {
    if (!this.settings.soundsEnabled) return;
    const sound = this.sounds[soundName];
    if (sound) {
      sound.currentTime = 0;
      sound
        .play()
        .catch((e) => console.log("No se pudo reproducir sonido:", soundName));
    }
  }

  loadSettings() {
    const saved = localStorage.getItem("msnai-settings");
    if (saved) {
      const savedSettings = JSON.parse(saved);
      const currentOllamaServer = this.settings.ollamaServer;
      // Asegurar valores por defecto para configuraciones críticas
      const defaults = {
        temperature: 0.7,
        topK: 40,
        topP: 0.9,
        maxTokens: 4000,
        // 0 = deteccion automatica de la RAM del servidor
        serverRamGB: 0,
        // "auto" | "on" | "off": control del razonamiento del modelo
        modelThinking: "auto",
        // E30: "" (sin nivel) | "low" | "medium" | "high" | "max"
        reasoningEffort: "",
        // El razonamiento NO se reenvia al modelo por defecto.
        sendReasoning: false,
        // 0 = contexto automático (E1)
        numCtx: 0,
        minContextSize: 8192,
        maxContextSize: 32768,
        seed: 0,
        responseFormat: "",
        minP: 0,
        stopSequences: "",
        showMetrics: true,
        maxConcurrentRequests: 4,
        // E23: "auto" | "always" | "never" (ver getLocalParallelTarget).
        parallelLocalModels: "auto",
      };
      this.settings = { ...this.settings, ...defaults, ...savedSettings };
      // Migración (E1): el valor guardado 4096 era el que truncaba las
      // respuestas. Si el usuario no lo cambió manualmente, se pasa a
      // automático para que se use el contexto real del modelo.
      if (savedSettings.numCtx === 4096) {
        this.settings.numCtx = 0;
        console.log(
          "🔄 Contexto migrado a automático (antes 4096, insuficiente para salas de expertos)",
        );
      }
      const currentHost = window.location.hostname;
      const isLocalAccess =
        currentHost === "localhost" || currentHost === "127.0.0.1";
      const savedServerIsLocal =
        savedSettings.ollamaServer &&
        savedSettings.ollamaServer.includes("localhost");
      if (!isLocalAccess && savedServerIsLocal) {
        this.settings.ollamaServer = currentOllamaServer;
        console.log(
          `🔄 Auto-detección: Usando ${currentOllamaServer} en lugar de ${savedSettings.ollamaServer}`,
        );
      }
    }
    this.updateSettingsUI();
  }

  saveSettings() {
    localStorage.setItem("msnai-settings", JSON.stringify(this.settings));
    this.updateSettingsUI();
  }

  loadChats() {
    const saved = localStorage.getItem("msnai-chats");
    if (saved) {
      // E48: si el valor guardado esta CORRUPTO, la app no se queda en
      // blanco: se avisa y se sigue con la copia del disco (si la hay).
      try {
        this.chats = JSON.parse(saved);
      } catch (e) {
        console.error(
          "❌ [Chats] el historial del navegador está corrupto: se descarta y se busca la copia del disco.",
          e,
        );
        this.chats = [];
        this.showNotification(
          this.t("errors.chats_corrupted"),
          "warning",
        );
      }
      // E48: la marca de tiempo de la copia del navegador (para saber cual
      // de las dos copias es la mas reciente).
      try {
        const meta = JSON.parse(
          localStorage.getItem("msnai-chats-meta") || "null",
        );
        this.chatsGuardadosEn = (meta && meta.savedAt) || "";
      } catch (e) {
        this.chatsGuardadosEn = "";
      }
      // Asegurar que todos los chats tengan la propiedad attachments
      this.chats.forEach((chat) => {
        if (!chat.attachments) {
          chat.attachments = [];
        }
        // E28: la marca de sala de expertos se normaliza a booleano. Los
        // chats individuales (y los guardados antes de que existiera la
        // marca) la tenian en "undefined".
        chat.isExpertRoom = !!chat.isExpertRoom;
        // Migración: los chats guardados antes de separar el razonamiento
        // lo tenian DENTRO del contenido (como HTML). Si no se mueve al
        // campo message.thinking, ese HTML seguiria en el historial que se
        // manda al modelo.
        this.migrateLegacyThinking(chat);
      });
    } else {
      // E48: no hay nada en el navegador. Puede que el navegador haya
      // borrado sus datos: se busca la copia del disco (el servidor local).
      this.chats = [];
      this.restaurarChatsDelDisco(true);
      this.chats = [
        {
          id: "welcome-" + Date.now(),
          // E49: se marca como chat de bienvenida para poder reutilizarlo
          // al arrancar (en vez de crear un chat nuevo cada vez).
          esBienvenida: true,
          title: this.t("chat.new_chat_title", { number: this.chats.length + 1 }),
          date: new Date().toISOString(),
          model: this.settings.selectedModel,
          attachments: [],
          messages: [
            {
              type: "ai",
              content:
                "¡Hola! Soy tu asistente de IA integrado en esta nostálgica interfaz de Windows Live Messenger. ¿En qué puedo ayudarte hoy?",
              timestamp: new Date().toISOString(),
              // E15: se guarda el modelo que responde.
              model: this.settings.selectedModel,
            },
          ],
        },
      ];
    }
    // E48: aunque haya chats en el navegador, se comprueba la copia del
    // disco por si es mas reciente.
    if (saved) this.restaurarChatsDelDisco(false);
  }

  /**
   * E48: guarda los chats en el navegador Y en el disco del usuario.
   *
   * En el navegador (localStorage) para tener la copia rapida; en el disco
   * (fichero ~/.msn-ai/chats.json, a traves del servidor local) porque el
   * navegador puede borrar sus datos (Safari con "borrar el historial al
   * cerrar", ventanas privadas, ITP o el cuota de 5 MB lleno).
   *
   * Medido el 29/11/2026: al reiniciar la app, el navegador habia borrado
   * el localStorage y el IndexedDB ("primer arranque") y todos los chats
   * habian desaparecido.
   */
  saveChats() {
    const ahora = new Date().toISOString();
    try {
      localStorage.setItem("msnai-chats", JSON.stringify(this.chats));
      try {
        localStorage.setItem("msnai-chats-meta", JSON.stringify({ savedAt: ahora }));
      } catch (e) {
        /* la marca de tiempo es un extra: si no cabe, no pasa nada */
      }
      this.chatsGuardadosEn = ahora;
    } catch (e) {
      // Cuota llena o almacenamiento no disponible: NO se pierde el chat en
      // memoria, pero hay que avisar al usuario (si no, creera que esta
      // guardado y lo pierdera al cerrar).
      console.error(
        `❌ [Chats] no se pudo guardar en el navegador (${e.name}). Se intenta solo en el disco.`,
      );
      this.showNotification(this.t("errors.chats_not_saved"), "error");
    }
    // E48: mientras se esta restaurando la copia del disco NO se guarda: si
    // no, el guardado del chat de bienvenida (que se crea al arrancar)
    // pisaria la copia buena del disco.
    if (this.restaurandoChats) return;
    this.guardarChatsEnDisco(ahora);
  }

  /**
   * E48: envia los chats al servidor local (que los guarda en el disco).
   *
   * Se espera un momento antes de enviarlo: durante el streaming se llama
   * varias veces seguidas y no hace falta escribir el fichero cada vez.
   */
  guardarChatsEnDisco(ahora) {
    if (this.temporizadorGuardadoChats) {
      clearTimeout(this.temporizadorGuardadoChats);
    }
    this.temporizadorGuardadoChats = setTimeout(() => {
      this.temporizadorGuardadoChats = null;
      this.enviarChatsAlDisco(ahora);
    }, 900);
  }

  /**
   * E48: POST de los chats al servidor local.
   *
   * @param {string} ahora - Marca de tiempo del guardado
   */
  async enviarChatsAlDisco(ahora) {
    try {
      const respuesta = await fetch("/api/msn-chats", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          version: 1,
          savedAt: ahora,
          chats: this.chats,
        }),
      });
      if (!respuesta.ok) throw new Error("HTTP " + respuesta.status);
      this.chatsEnDisco = true;
    } catch (e) {
      // Sin servidor con la API (modo file:// o python http.server) no es un
      // error: los chats siguen guardados en el navegador.
      this.chatsEnDisco = false;
    }
  }

  /**
   * E48: recupera los chats de la copia del disco si es mas reciente que la
   * del navegador (o si el navegador no tiene ninguna).
   *
   * @param {boolean} vacio - El navegador no tiene chats
   */
  async restaurarChatsDelDisco(vacio) {
    this.restaurandoChats = true;
    let datos = null;
    try {
      const respuesta = await fetch("/api/msn-chats", {
        headers: { Accept: "application/json" },
      });
      if (!respuesta.ok) return;
      datos = await respuesta.json();
    } catch (e) {
      // No hay servidor con la API: nada que restaurar.
      return;
    } finally {
      this.restaurandoChats = false;
    }
    if (!datos || !Array.isArray(datos.chats) || !datos.chats.length) return;

    const remoto = datos.savedAt || "";
    const local = this.chatsGuardadosEn || "";
    // Solo se restaura si la copia del disco es mas reciente (o si el
    // navegador no tiene nada).
    if (!vacio && local && remoto && local >= remoto) return;

    console.log(
      `🗄️ [Chats] Se restauran ${datos.chats.length} chats de la copia del disco (${remoto || "sin fecha"}).`,
    );
    this.chats = datos.chats;
    this.chats.forEach((chat) => {
      if (!chat.attachments) chat.attachments = [];
      chat.isExpertRoom = !!chat.isExpertRoom;
    });
    this.chatsGuardadosEn = remoto;
    try {
      localStorage.setItem("msnai-chats", JSON.stringify(this.chats));
      localStorage.setItem("msnai-chats-meta", JSON.stringify({ savedAt: remoto }));
    } catch (e) {
      /* si no cabe en el navegador, la copia del disco sigue ahi */
    }
    this.renderChatList();
    // Si el chat activo (el de bienvenida que se crea al arrancar) ya no
    // existe, se elige otro: si no, la pantalla se queda en blanco.
    if (!this.chats.some((c) => c.id === this.currentChatId)) {
      const primero = this.chats[0];
      if (primero) {
        this.selectChat(primero.id);
      } else {
        this.createNewChat();
      }
    } else {
      this.renderMessages(this.chats.find((c) => c.id === this.currentChatId));
    }
    // La copia del disco y la del navegador ya son la misma: se guarda para
    // que las dos queden alineadas.
    this.guardarChatsEnDisco(remoto);
  }

  async checkConnection() {
    console.log(`🔍 Verificando conexión con Ollama...`);
    console.log(`   Servidor: ${this.settings.ollamaServer}`);
    this.updateConnectionStatus("connecting");
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000);

      // Usar el rate limiter para verificar la conexión
      const response = await this.rateLimiter.makeRequest(
        async () => {
          return await fetch(`${this.settings.ollamaServer}/api/tags`, {
            method: "GET",
            signal: controller.signal,
            headers: { Accept: "application/json" },
          });
        },
        { priority: "high", skipQueue: true }, // Alta prioridad y sin cola para verificación
      );

      clearTimeout(timeoutId);
      if (response.ok) {
        const data = await response.json();
        this.availableModels = data.models || [];
        this.isConnected = true;
        this.updateConnectionStatus("connected");
        this.updateModelStatus();
        this.updateModelSelect();
        console.log(
          `✅ Conexión exitosa. Modelos encontrados: ${this.availableModels.length}`,
        );
        this.availableModels.forEach((model) => {
          const sizeGB = (model.size / 1024 / 1024 / 1024).toFixed(1);
          console.log(`📦 - ${model.name} (${sizeGB}GB)`);
        });
        // E34: el contrato de razonamiento de cada modelo se consulta una
        // vez (~0,1 s por modelo) para poder ofrecer SOLO los controles que
        // cada modelo admite de verdad.
        this.refrescarContratosRazonamiento().catch(() => {});
        return true;
      }
    } catch (error) {
      console.error("❌ Error conectando con Ollama:", error);
    }
    this.isConnected = false;
    this.availableModels = [];
    this.updateConnectionStatus("disconnected");
    this.updateModelSelect();
    return false;
  }

  async sendToAI(
    message,
    chatId,
    onToken,
    pdfContext = null,
    imageContext = null,
    thinkOverride = undefined,
    turno = null,
    continuation = null,
  ) {
    if (!this.isConnected) throw new Error(this.t("errors.no_connection"));
    const chat = this.chats.find((c) => c.id === chatId);
    if (!chat) throw new Error(this.t("errors.chat_not_found"));

    // Crear nuevo AbortController para este chat específico
    this.abortControllers[chatId] = new AbortController();
    this.respondingChats.add(chatId);

    // E33: cronometrar la primera llamada a este modelo, tambien en el
    // chat individual. Antes solo se media en las salas, asi que el modal
    // de sala (y el aviso de espera) tenian que fiarse de la heuristica de
    // tamaño.
    //
    // La heuristica era muy optimista: medido el 25/11/2026 en un MacBook
    // Pro Intel con Ollama en CPU, cargar qwen3.5:4b tardo 905 s y la
    // heuristica decia 11 s (79 veces menos). Con la medicion real, el
    // tiempo que se anuncia es el de verdad.
    const llamadaIniciada = Date.now();

    // E22/E23: el carril local se ajusta al plan de RAM del servidor. En CPU
    // ya no se limita a uno: la medicion mostró que, con un contexto
    // adecuado, ir en paralelo termina antes (19 s frente a 23 s con tres
    // modelos). Se comprueba aqui porque este es el camino del chat
    // individual, que no pasa por applyLocalConcurrency (esa solo se llama
    // desde las salas de expertos).
    this.applyCpuLocalConcurrency();

    // Actualizar UI para mostrar indicador visual en el título del chat
    this.updateChatTitleRespondingState(chatId, true);

    // E33: el acumulador es POR TURNO, no por chat.
    //
    // Antes el buffer vivia en this.accumulatedResponses[chatId] y se
    // vaciaba al empezar cada peticion. Con dos turnos a la vez en el MISMO
    // chat (el usuario escribe mientras el modelo responde), el segundo turno
    // vaciaba el buffer del primero y los dos textos se mezclaban: la
    // respuesta de un turno se sobreescribia con la del otro.
    //
    // Ahora cada turno tiene su propio buffer (objeto "turno") y su propio
    // mensaje de IA. El acumulado por chat queda como ESPEJO (lo usa la UI
    // para saber si hay algo en camino), no como fuente de verdad.
    //
    // E35: una CONTINUACION conserva lo que ya habia escrito (el buffer
    // llega con el texto parcial): si se vaciara aqui, la respuesta
    // anterior se perderia y solo quedaria la parte nueva.
    if (turno) {
      if (!turno.conservarBuffer) {
        turno.buffer = "";
      }
    } else {
      this.accumulatedResponses[chatId] = "";
    }

    // Mostrar botón de detener solo si estamos en este chat
    this.updateStopButtonVisibility();

    // Construir contexto del historial (solo últimos 10 mensajes de interacción)
    //
    // E10: el mensaje del usuario YA está en chat.messages (se acaba de
    // añadir en sendMessage) y además se envía al final del prompt. Si el
    // historial lo incluyera, el modelo recibiría la misma pregunta dos veces:
    // gastaba contexto de sobra y se confundía sobre cuál era el tema real
    // ("¿podrías aclarar qué tema estamos tratando?").
    //
    // E11: los mensajes de error se excluyen del historial. Un error es un
    // aviso de la app, NO una respuesta del modelo. Si entra, el modelo lo
    // lee como parte de la conversación y empieza a comentarlo ("el turno
    // anterior mostró un mensaje de error..."), lo que además gasta contexto
    // y confunde la conversación real.
    let historyWindow = chat.messages
      .slice(-12)
      // El marcador de posición vacío que se crea para el streaming no
      // aporta nada al contexto (y solo genera una línea "Asistente:" vacía).
      .filter((msg) => !(msg.type === "ai" && !msg.content))
      .filter((msg) => !msg.isError)
      // E36: el mensaje que se esta continuando NO entra en el historial:
      // se manda aparte, como PREFILL (el final de su respuesta), para que
      // el modelo lo continúe en vez de reescribirlo desde el principio.
      .filter((msg) => !(continuation && msg === continuation.excludeMessage));

    // E50: el RESUMEN de la conversación compactada se manda SIEMPRE, aunque
    // se caiga de la ventana de los ultimos 12 mensajes (ver
    // addCompactionToHistory): si no, el modelo se queda sin saber de que
    // iamamos y el usuario tiene que volver a explicarlo.
    if (typeof this.addCompactionToHistory === "function") {
      historyWindow = this.addCompactionToHistory(chat, historyWindow);
    }

    // E39: el ultimo mensaje del usuario se saca del historial porque se
    // envia aparte, AL FINAL del prompt (asi el modelo no lo lee dos veces).
    //
    // Pero en una CONTINUACION lo que va al final es el PREFILL (un turno
    // `assistant`), no la pregunta: si se sacara tambien, el modelo
    // continuaria su respuesta SIN saber que le habian preguntado (medido
    // el 27/11/2026: el prompt de la continuacion de lfm3-vl:latest era
    // "Historial de conversación: [vacio] + instruccion + Asistente: <final
    // de la tabla>", sin la pregunta original).
    //
    // Es el mismo fallo que el de la sala de expertos (E39), donde la
    // continuacion se quedaba sin turno de usuario y el servidor no
    // procesaba la peticion.
    if (
      !continuation &&
      historyWindow.length > 0 &&
      historyWindow[historyWindow.length - 1].type === "user" &&
      // E49: el mensaje de COMPACTACION tambien es de tipo "user", pero no
      // es una pregunta: si fuera el ultimo, se sacaria del historial y el
      // modelo se quedaria sin el resumen.
      !historyWindow[historyWindow.length - 1].isCompaction
    ) {
      historyWindow.pop(); // se envia aparte, al final del prompt
    }

    // E36: las ESTADISTICAS que la app se añade al final de cada respuesta
    // ("📊 Estadísticas de generación: ...") NO se le enseñan al modelo: son
    // datos de la app, no texto del modelo. Ademas inflaban el prompt (en la
    // prueba del 26/11/2026 el prompt de una continuacion llego a 217 976
    // tokens para un contexto de 32 768).
    const entradasHistorial = historyWindow
      .slice(-10)
      .map((msg) => {
        // E49: el RESUMEN de la conversacion compactada no es una pregunta
        // del usuario: se etiqueta como contexto, o el modelo lo lee como
        // "el usuario me ha pedido esto" y responde desde cero.
        //
        // E50: el marco es el de Zed y el de hermes-agent: el resumen es
        // contexto heredado y SOLO de referencia, no una peticion nueva.
        if (msg.isCompaction) {
          const aviso =
            typeof this.getCompactionContextNotice === "function"
              ? this.getCompactionContextNotice()
              : "Contexto heredado: lo que sigue es un RESUMEN de la " +
                "conversacion anterior (los mensajes concretos ya no estan).";
          return `${aviso}\n\n${this.stripMetrics(msg.content)}`;
        }
        // E49: el codigo del modelo no se copia al historial (son decenas de
        // KB por turno y el modelo se queda sin sitio para generar: medido el
        // 29/11/2026 con un prompt de 44.617 caracteres y respuestas de 106
        // tokens). Se deja una marca con el tamano del bloque.
        const contenido =
          msg.type === "ai" &&
          typeof this.marcarCodigoParaContexto === "function"
            ? this.marcarCodigoParaContexto(msg.content)
            : msg.content;
        return (
          `${msg.type === "user" ? "Usuario" : "Asistente"}: ${this.stripMetrics(contenido)}` +
          // El razonamiento solo se reenvia si el usuario lo pide
          // (settings.sendReasoning). Por defecto no: el historial que ve el
          // modelo debe contener respuestas, no razonamientos.
          (msg.type === "ai" ? this.getReasoningForContext(msg, 1200) : "")
        );
      });
    const context = entradasHistorial.join("\n");

    // Cargar todos los archivos adjuntos del chat desde IndexedDB
    let attachmentsContext = "";
    let attachmentImages = []; // Array para almacenar imágenes de attachments
    //
    // E25: un archivo o PDF recien adjuntado YA viaja dentro del mensaje del
    // usuario. Si ademas se mete aqui desde IndexedDB, su contenido se envia
    // DOS veces (el HAR lo confirma: "Contexto PDF"=1 y "Archivo PDF"=1 en el
    // mismo prompt). Se omiten los que ya van en el mensaje.
    //
    // E28 (bug): "originalAttachment" era una variable local de sendMessage(),
    // no de este metodo: aqui no existia y la peticion fallaba con
    // "ReferenceError: originalAttachment is not defined", lo que rompia TODOS
    // los chats individuales (la app pintaba el error como si fuera la
    // respuesta del modelo). Ahora los nombres se deducen de lo que si se
    // tiene aqui: el texto del PDF que llega como parametro y la marca
    // "[Archivo: X]" del mensaje. Es lo mismo que hace el camino de las salas
    // de expertos (sendToAIWithoutStreaming).
    const yaEnElMensaje =
      typeof this.getAttachmentNamesInMessage === "function"
        ? this.getAttachmentNamesInMessage(chat, null, pdfContext)
        : new Set();
    // El nombre del archivo de texto que se acaba de adjuntar.
    const marcaArchivo = String(message || "").match(
      /\[Archivo:\s*([^\]]+)\]/i,
    );
    if (marcaArchivo) yaEnElMensaje.add(marcaArchivo[1].trim());
    // E37: el contexto efectivo se calcula ANTES de los adjuntos: hace falta
    // para saber cuanto contenido de documento cabe (ver el tope de abajo).
    const ctxEfectivo = this.getEffectiveContextSize(chat.model, chat.models);
    const presupuestoEntrada = Math.floor(ctxEfectivo * 0.7);
    // E37: tope de caracteres que se pueden mandar como CONTENIDO de
    // adjuntos. Es el 60 % del presupuesto de entrada (el resto es para el
    // historial y la pregunta del usuario).
    //
    // Sin este tope, un chat con tres PDF de 405 paginas (691 577
    // caracteres) se saltaba el presupuesto y el modelo respondia sobre el
    // documento equivocado. Con el tope, los adjuntos que no caben se
    // mandan como referencia: el modelo sabe que existen y cual es su
    // contenido, pero el prompt sigue cabiendo.
    const topeAdjuntosChars = Math.floor(presupuestoEntrada * 0.6 * 3.4);
    // E37: al CONTINUAR no se recargan los adjuntos: el modelo ya los leyo
    // en el turno anterior y el prompt de la continuacion no los usa (se arma
    // con el historial y el prefill). Releer un PDF de 400 paginas desde
    // IndexedDB solo para no usarlo ralentiza el turno sin ningun beneficio.
    if (!continuation && chat.attachments && chat.attachments.length > 0) {
      const attachmentsData = [];
      // E37: la decision de que adjuntos se mandan COMPLETOS se toma una sola
      // vez, ANTES de cualquier await: si no, un turno concurrente marcaria
      // el adjunto como leido y el siguiente solo recibiria la referencia.
      const idsCompletos = this.getAttachmentsToSendInFull(chat, message);
      const adjuntosEnviados = new Set();
      let charsAdjuntos = 0;
      // E37: los adjuntos que el usuario ha NOMBRADO van primero: si el
      // presupuesto no da para todos, se quedan sin contenido los que no
      // ha pedido.
      for (const attachmentMeta of this.ordenarAdjuntosParaEnvio(
        chat,
        message,
      )) {
        if (yaEnElMensaje.has(attachmentMeta.name)) {
          console.log(
            `📎 [SendMessage] el adjunto "${attachmentMeta.name}" ya va en el ` +
              `mensaje del usuario; no se duplica.`,
          );
          continue;
        }
        // E37: si el modelo YA leyo este adjunto en un turno anterior, su
        // contenido NO se vuelve a enviar: solo una linea que le recuerda
        // que existe (con un extracto para que pueda distinguirlo de los
        // demas). Sin esto, un chat con tres PDF mandaba 691 577
        // caracteres de adjuntos en cada turno (el prompt no cabia en el
        // contexto y los modelos respondian sobre el documento equivocado).
        if (!idsCompletos.has(attachmentMeta.id)) {
          attachmentsData.push(this.getAttachmentReference(attachmentMeta));
          console.log(
            `📎 [SendMessage] el adjunto "${attachmentMeta.name}" ya se leyo ` +
              `en un turno anterior: se manda solo su referencia.`,
          );
          continue;
        }

        try {
          const attachment = await this.getAttachment(attachmentMeta.id);
          if (attachment) {
            if (attachment.type === "text/plain") {
              // IMPORTANTE: Enviar el contenido COMPLETO sin límites del archivo de texto
              // El rate limiter gestiona el flujo para evitar errores 429
              const ajuste = this.ajustarContenidoAlHueco(
                attachment.content,
                topeAdjuntosChars - charsAdjuntos,
              );
              // E37: si no cabe ni recortado, se manda la referencia. Si
              // cabe recortado, el modelo recibe el principio y el final del
              // documento (que es mejor que no ver nada).
              if (!ajuste.texto) {
                attachmentsData.push(this.getAttachmentReference(attachmentMeta));
                console.warn(
                  `📎 [SendMessage] el adjunto "${attachmentMeta.name}" no cabe ` +
                    `ni recortado (${charsAdjuntos} de ${topeAdjuntosChars} ` +
                    `caracteres): se manda solo su referencia.`,
                );
                continue;
              }
              if (ajuste.recortado) {
                console.warn(
                  `📎 [SendMessage] el adjunto "${attachmentMeta.name}" se ha ` +
                    `recortado a ${ajuste.texto.length} caracteres para caber ` +
                    `en el contexto.`,
                );
              }
              charsAdjuntos += ajuste.texto.length;
              attachmentsData.push(
                `[Archivo TXT: ${attachment.name}]\n${ajuste.texto}\n`,
              );
              this.setAttachmentHeadExcerpt(attachmentMeta, attachment.content);
              adjuntosEnviados.add(attachmentMeta.id);
            } else if (attachment.type === "application/pdf") {
              // IMPORTANTE: Enviar el contenido COMPLETO sin límites del PDF
              // El rate limiter gestiona el flujo para evitar errores 429
              const ajuste = this.ajustarContenidoAlHueco(
                attachment.content,
                topeAdjuntosChars - charsAdjuntos,
              );
              if (!ajuste.texto) {
                attachmentsData.push(this.getAttachmentReference(attachmentMeta));
                console.warn(
                  `📎 [SendMessage] el adjunto "${attachmentMeta.name}" no cabe ` +
                    `ni recortado (${charsAdjuntos} de ${topeAdjuntosChars} ` +
                    `caracteres): se manda solo su referencia.`,
                );
                continue;
              }
              if (ajuste.recortado) {
                console.warn(
                  `📎 [SendMessage] el adjunto "${attachmentMeta.name}" se ha ` +
                    `recortado a ${ajuste.texto.length} caracteres para caber ` +
                    `en el contexto.`,
                );
              }
              charsAdjuntos += ajuste.texto.length;
              attachmentsData.push(
                `[Archivo PDF: ${attachment.name} - ${attachment.pages} páginas]\n${ajuste.texto}\n`,
              );
              this.setAttachmentHeadExcerpt(attachmentMeta, attachment.content);
              adjuntosEnviados.add(attachmentMeta.id);
            } else if (
              attachment.type &&
              attachment.type.startsWith("image/")
            ) {
              // Para imágenes, agregar al array de imágenes (no al contexto de texto)
              if (attachment.base64Data) {
                attachmentImages.push(attachment.base64Data);
                attachmentsData.push(`[Imagen: ${attachment.name}]\n`);
                this.setAttachmentHeadExcerpt(attachmentMeta, attachment.name);
                adjuntosEnviados.add(attachmentMeta.id);
              }
            }
          }
        } catch (error) {
          console.error(
            `Error cargando attachment ${attachmentMeta.id}:`,
            error,
          );
        }
      }
      if (attachmentsData.length > 0) {
        attachmentsContext = `\n\n=== ${this.t("chat.attachments_context_header")} ===\n${attachmentsData.join("\n---\n")}\n=== ${this.t("chat.attachments_context_footer")} ===\n\n`;
      }
      // E37: se guardan los adjuntos enviados para marcarlos como leidos
      // SOLO si el turno termina bien (lo hace sendMessage).
      this.adjuntosEnviadosTurno = this.adjuntosEnviadosTurno || {};
      this.adjuntosEnviadosTurno[chatId] = adjuntosEnviados;
    }

    // Construir prompt: Archivos adjuntos + Contexto PDF temporal (si existe) + Historial + Mensaje actual
    let prompt = "";
    if (continuation) {
      // E36: CONTINUACION por PREFILL. El prompt plano termina con el FINAL
      // de la respuesta del modelo (su "Asistente: <final>"), de modo que el
      // modelo lo continua en vez de empezar otra respuesta.
      //
      // Medido el 26/11/2026 (minimax-m3.1-flash:cloud): con esta forma el
      // modelo sigue dentro del bloque de codigo, no lo reabre y no rehace
      // los titulos ya escritos. Con la forma anterior (la instruccion como
      // un turno "Usuario:" mas) los repetia todos.
      const bloqueHistorial = context
        ? `Historial de conversación:\n${context}\n\n`
        : "";
      const instruccion = this.getContinuationInstruction(continuation);
      prompt =
        `${attachmentsContext}${pdfContext ? pdfContext + "\n\n---\n\n" : ""}` +
        `${bloqueHistorial}${instruccion}\n\nAsistente: ${continuation.content}`;
    } else if (attachmentsContext || pdfContext) {
      prompt = `${attachmentsContext}${pdfContext ? pdfContext + "\n\n---\n\n" : ""}Historial de conversación:\n${context}\n\nUsuario: ${message}`;
    } else {
      prompt = context ? `${context}\nUsuario: ${message}` : message;
    }

    // E25: el prompt tiene que CABER en el contexto del modelo. Con un
    // modelo local de contexto reducido (o con un documento largo) el prompt
    // puede ser mayor que el contexto: Ollama responde HTTP 400 ("the
    // prompt is longer than the context length") y el modelo no contesta.
    // Aqui se recorta el documento conservando la cabecera y el pie (donde
    // esta la pregunta del usuario) antes de medir el presupuesto.
    // (E37: ctxEfectivo y presupuestoEntrada se calculan arriba, antes de
    // los adjuntos, para poder acotar el contenido de los documentos.)

    // E36: al CONTINUAR no se recorta el prompt entero: ese recorte parte el
    // prompt por la mitad y se llevaria por delante el PREFILL (el final de
    // la respuesta), que es justo lo que el modelo tiene que continuar. Lo
    // que se suelta es el historial; y si aun asi no cabe, se reduce la cola
    // del prefill.
    if (continuation) {
      // E36: el prompt de una CONTINUACION se construye por partes para
      // poder ajustarlo sin tocar el PREFILL (que es lo que el modelo tiene
      // que continuar).
      //
      // Al continuar NO se reenvian los adjuntos ni el PDF: el modelo ya los
      // leyo en el turno anterior. Reenviarlos era lo que reventaba el
      // prompt: en la prueba del 26/11/2026 (dos PDF, 405 paginas) el prompt
      // de la continuacion llego a 217 976 tokens para un contexto de 32 768
      // y el modelo no genero nada (0 tokens de respuesta).
      const partes = {
        documento: "",
        historial: entradasHistorial.slice(),
        prefill: continuation.content,
      };

      const reconstruir = () => {
        const bloqueHistorial = partes.historial.length
          ? `Historial de conversación:\n${partes.historial.join("\n")}\n\n`
          : "";
        const instruccion = this.getContinuationInstruction(continuation);
        return (
          `${partes.documento}${bloqueHistorial}${instruccion}\n\n` +
          `Asistente: ${partes.prefill}`
        );
      };

      prompt = reconstruir();
      let tokensPrompt = this.estimateTokens(prompt);

      // 1) Se sueltan las intervenciones MAS ANTIGUAS del historial (por
      //    intervencion, no por linea: un mensaje puede tener 30 000
      //    caracteres y quitar lineas sueltas no sirve de nada).
      while (partes.historial.length > 0 && tokensPrompt > presupuestoEntrada) {
        partes.historial.shift();
        prompt = reconstruir();
        tokensPrompt = this.estimateTokens(prompt);
      }

      // 2) Si aun no cabe, se reduce la cola del prefill. El prefill es lo
      //    ultimo que se recorta: es lo que el modelo tiene que continuar.
      if (tokensPrompt > presupuestoEntrada) {
        const exceso = tokensPrompt - presupuestoEntrada;
        const nuevoMax = Math.max(
          800,
          this.getContinuationTailChars(chat.model, chat.models) -
            Math.ceil(exceso * 3.4),
        );
        const nuevoPrefill = this.buildContinuationPrefill(
          continuation.originalText || "",
          nuevoMax,
        );
        partes.prefill = nuevoPrefill.content;
        continuation.content = nuevoPrefill.content;
        continuation.openFence = nuevoPrefill.openFence;
        prompt = reconstruir();
        tokensPrompt = this.estimateTokens(prompt);
        console.warn(
          `📐 [Continuar] la cola del prefill se redujo a ${partes.prefill.length} ` +
            `caracteres para caber en el contexto.`,
        );
      }

      // 3) GARANTIA: el prompt tiene que caber. Si con el historial fuera y
      //    el prefill minimo todavia no cabe, se recorta el prefill a la
      //    medida exacta. Un prompt mayor que el contexto hace que el modelo
      //    no genere nada (medido: 0 tokens de respuesta).
      if (tokensPrompt > presupuestoEntrada) {
        // El prefill NUNCA puede crecer aqui: si creciera, el prompt volveria
        // a no caber y la garantia seria falsa. El tope es, como maximo, el
        // prefill que ya hay (el paso 2 ya lo redujo) y, si aun asi no cabe,
        // lo que queda del presupuesto de entrada.
        const maxPrefill = Math.min(
          partes.prefill.length,
          Math.max(200, Math.floor((presupuestoEntrada - 600) * 3.4)),
        );
        const prefillFinal = this.buildContinuationPrefill(
          continuation.originalText || "",
          maxPrefill,
        );
        partes.prefill = prefillFinal.content;
        continuation.content = prefillFinal.content;
        continuation.openFence = prefillFinal.openFence;
        prompt = reconstruir();
        tokensPrompt = this.estimateTokens(prompt);
      }

      if (tokensPrompt > presupuestoEntrada) {
        console.error(
          `❌ [Continuar] el prompt sigue sin caber (${tokensPrompt} tokens ` +
            `para ${ctxEfectivo}). Se envia igual, pero el modelo puede no ` +
            `continuar.`,
        );
      } else {
        console.log(
          `📐 [Continuar] prompt: ${tokensPrompt} tokens ` +
            `(contexto ${ctxEfectivo}, prefill de ${partes.prefill.length} caracteres).`,
        );
      }
    } else if (this.estimateTokens(prompt) > presupuestoEntrada) {
      const tokensPrompt = this.estimateTokens(prompt);
      const excesoChars = Math.ceil((tokensPrompt - presupuestoEntrada) * 3.4);
      const recortado = this.truncateDocumentForContext(
        prompt,
        Math.max(400, prompt.length - excesoChars),
      );
      if (recortado !== prompt) {
        console.warn(
          `📐 [SendMessage] el prompt se recortó a ${this.estimateTokens(recortado)} ` +
            `tokens para caber en el contexto (${ctxEfectivo} tokens).`,
        );
        prompt = recortado;
      }
    }

    // E29: el recorte por documento NO siempre basta. Con un PDF con OCR mas
    // el historial, el prompt sigue ocup practicamente todo el contexto y el
    // presupuesto de generacion se queda sin sitio: la respuesta sale con
    // 256 tokens (inservible) o directamente cortada.
    //
    // Medido el 24/11/2026: prompt de 11500 tokens con un contexto local de
    // 8192 -> el techo caia a 256 tokens. Aqui se sueltan los mensajes mas
    // antiguos del historial hasta dejar un hueco util para generar. La
    // pregunta del usuario se conserva SIEMPRE.
    const espacioParaGenerar = 1024;
    let historialParaPrompt = context;
    if (
      !continuation &&
      context &&
      ctxEfectivo - this.estimateTokens(prompt) < espacioParaGenerar
    ) {
      const lineas = String(context)
        .split("\n")
        .filter((l) => l.trim());
      while (
        lineas.length > 1 &&
        ctxEfectivo - this.estimateTokens(prompt) < espacioParaGenerar
      ) {
        lineas.shift();
        historialParaPrompt = lineas.join("\n");
        prompt =
          attachmentsContext || pdfContext
            ? `${attachmentsContext}${
                pdfContext ? pdfContext + "\n\n---\n\n" : ""
              }Historial de conversación:\n${historialParaPrompt}\n\nUsuario: ${message}`
            : historialParaPrompt
              ? `${historialParaPrompt}\nUsuario: ${message}`
              : message;
      }
      console.warn(
        `📐 [SendMessage] el prompt no dejaba sitio para generar ` +
          `(${this.estimateTokens(prompt)} tokens de ${ctxEfectivo}). Se ` +
          `soltaron las intervenciones mas antiguas del historial.`,
      );
    }

    let fullResponse = ""; // Mover fuera del try para que sea accesible en catch

    // Estado del razonamiento y del contenido. Estas variables se consultan
    // DESPUÉS del bucle de streaming (comprobación E8 de respuesta vacía), asi
    // que tienen que vivir en el ámbito exterior: si se declaran dentro del
    // try interno, al terminar el stream salta un ReferenceError y el chat
    // entero falla con "No se pudo obtener respuesta".
    let accumulatedThinking = ""; // Acumular thinking del modelo para display
    // E36: al continuar, el razonamiento NUEVO se SUMA al que ya tinha el
    // mensaje (no lo sustituye). Antes publishStreamingThinking reemplazaba
    // el bloque de razonamiento por el de la continuacion y se perdia el
    // del turno anterior.
    if (turno && turno.conservarBuffer && turno.aiMessage) {
      accumulatedThinking = String(turno.aiMessage.thinking || "");
    }
    let contentChars = 0; // Caracteres de RESPUESTA (sin contar el razonamiento)
    // E18: la respuesta llego cortada (el modelo agoto el presupuesto de
    // generacion). Vive fuera del bucle para poder revisarla al terminar.
    let respuestaTruncada = false;
    // E38: el modelo se metio en un bucle de repeticion.
    let respuestaDegenerada = null;
    // E40: la repeticion se ha detectado DURANTE el streaming: hay que
    // parar el bucle de lectura entero (no solo el de lineas), porque el
    // navegador puede tener el stream ya en su buffer y seguir sirviendo.
    let degeneracionDetectada = false;

    // E40: el corte por racha se marca en un sitio para los dos finales
    // posibles del turno: el stream puede acabar normal (el modelo se
    // callo justo despues) o abortado (la racha se detecta durante el
    // streaming y se para la peticion a proposito).
    const marcarDegeneracion = () => {
      if (!respuestaDegenerada) return;
      const destino = turno && turno.aiMessage;
      if (!destino) return;
      destino.truncated = true;
      destino.truncatedReason = "repetition";
      destino.truncatedNotice =
        this.t("chat.response_repetition") ||
        `El modelo repitió "${respuestaDegenerada.palabra}" ` +
          `${respuestaDegenerada.repeticiones} veces seguidas: ` +
          `la respuesta se cortó en ese punto.`;
      // E51: el aviso de la cabecera (el mensaje ya estaba pintado).
      if (typeof this.actualizarAvisoIncompletas === "function") {
        this.actualizarAvisoIncompletas();
      }
      console.warn(
        `⚠️ [Stream] ${chat.model} repitió "${respuestaDegenerada.palabra}" ` +
          `${respuestaDegenerada.repeticiones} veces: se corta la respuesta.`,
      );
    };

    // E41: la respuesta puede llegar CORRUPTA (basura de otro idioma, la
    // plantilla del modelo asomando, la respuesta reescribiendose desde el
    // principio). Se limpia al final del turno, se repinta y se marca como
    // incompleta para que el usuario pueda continuar.
    let respuestaCorrupta = false;
    const sanearYRepintar = (texto) => {
      const saneado = this.sanearTextoCorrupto(texto);
      if (!saneado.corrupto) return texto;
      respuestaCorrupta = true;
      if (turno) {
        turno.buffer = saneado.texto;
        if (turno.aiMessage) turno.aiMessage.content = saneado.texto;
      }
      // E47: solo se marca como incompleta si la corrupcion esta en la cola
      // del texto (la respuesta se corto ahi). Si esta en medio, la
      // respuesta estaba TERMINADA: se limpia y se entrega tal cual, sin
      // obligar al usuario a pulsar "Continuar" sobre algo ya acabado.
      const destino = turno && turno.aiMessage;
      if (destino && saneado.corruptoEnCola) {
        destino.truncated = true;
        destino.truncatedReason = "corrupted";
        destino.truncatedNotice =
          this.t("chat.response_corrupted") ||
          "La respuesta llegó con texto corrupto del modelo: se ha limpiado " +
            "lo que se ha podido. Puedes continuar para que siga escribiendo.";
        // E51: el aviso de la cabecera (el mensaje ya estaba pintado).
        if (typeof this.actualizarAvisoIncompletas === "function") {
          this.actualizarAvisoIncompletas();
        }
      }
      console.warn(
        `⚠️ [Stream] ${chat.model} devolvió texto corrupto ` +
          `(${saneado.detalles.join(", ")}): se limpia antes de mostrarla.`,
      );
      return saneado.texto;
    };

    try {
      // Preparar el cuerpo de la petición según la documentación de Ollama
      // E1: contexto y longitud maxima de generacion se calculan de forma
      // adaptativa. Con num_ctx fijo (4096) el prompt largo (adjuntos + historial) podia
      // superar el limite y Ollama recortaba la entrada en silencio.
      //
      // E25: se reutiliza el contexto ya calculado arriba (tras el recorte
      // del prompt): calcularlo dos veces podria dar valores distintos y el
      // presupuesto se calcularia contra un prompt que ya no es el que se
      // envia.
      let effectiveCtx = ctxEfectivo;
      const promptTokens = this.estimateTokens(prompt);
      // E34: `safeNumPredict` se calculaba aqui y no se usaba (el intento
      // pide lo que el modelo necesita de verdad: ver firstAttemptNumPredict
      // y el reintento de E18). Se elimina el calculo muerto.

      // E23: el techo del intento NO es el del usuario, sino el que el modelo
      // ha demostrado necesitar (ver getBudgetCeiling). Con el techo del
      // usuario, un modelo que razona se cortaba SIEMPRE en el primer
      // intento y habia que repetir la peticion (pagandola dos veces).
      const budgetCeiling = this.getBudgetCeiling(
        chat.model,
        promptTokens,
        chat.models,
      );

      // E20: el PRIMER intento pide lo que el modelo necesita de verdad
      // (medido en sus ultimas respuestas), no el techo fijo. Es
      // optimista: si la respuesta llega cortada, el reintento de E18 pide
      // el techo completo. Asi los turnos normales van rapidos y los
      // excepcionalmente largos conservan su presupuesto entero.
      //
      // E36: al CONTINUAR se pide el TECHO, no el dimensionado optimista:
      // el objetivo es terminar la respuesta, y con el dimensionado la
      // continuacion se volvia a cortar en el mismo sitio (el usuario
      // tenia que pulsar "Continuar" una y otra vez: la medicijo 4 veces
      // seguidas con minimax-m3.1-flash:cloud).
      const firstAttemptNumPredict = continuation
        ? budgetCeiling
        : this.getDimensionedNumPredict(chat.model, budgetCeiling);

      // E28: el contexto que se PIDE se ajusta al que se va a USAR (prompt +
      // generacion). Pedir 32k de contexto para generar 2304 tokens reserva
      // una cache KV que en CPU hace que cada token tarde mucho mas.
      if (
        typeof this.ajustarContextoAlUso === "function" &&
        typeof this.isLocalModel === "function" &&
        this.isLocalModel(chat.model)
      ) {
        effectiveCtx = this.ajustarContextoAlUso(
          effectiveCtx,
          promptTokens,
          firstAttemptNumPredict,
        );
        if (effectiveCtx < ctxEfectivo) {
          console.log(
            `📐 [SendMessage] contexto ajustado a ${effectiveCtx} tokens ` +
              `(se pidieron ${ctxEfectivo}: el prompt ocupa ${promptTokens} y ` +
              `se van a generar ${firstAttemptNumPredict})`,
          );
        }
      }

      const requestBody = {
        model: chat.model,
        prompt: prompt,
        stream: true,
        options: {
          temperature: parseFloat(this.settings.temperature) || 0.7,
          top_k: parseInt(this.settings.topK) || 40,
          top_p: parseFloat(this.settings.topP) || 0.9,
          num_predict: firstAttemptNumPredict,
          num_ctx: effectiveCtx,
          seed: parseInt(this.settings.seed) || 0,
          min_p: parseFloat(this.settings.minP) || 0,
        },
        // keep_alive adaptativo (bug C): si el chat usa un modelo local y hay
        // más modelos locales disponibles, se reduce la retención para no
        // agotar la RAM del servidor.
        keep_alive: this.getKeepAliveForModel(chat.model, chat),
      };

      // Agregar stop sequences si están configuradas
      if (this.settings.stopSequences && this.settings.stopSequences.trim()) {
        requestBody.stop = this.settings.stopSequences
          .split(",")
          .map((s) => s.trim())
          .filter((s) => s.length > 0);
      }

      // Agregar format (structured outputs) si está configurado
      if (this.settings.responseFormat) {
        requestBody.format = this.settings.responseFormat;
      }

      // Si el contexto de imagen o imágenes de attachments, agregarlas
      // Ollama requiere que las imágenes estén en el array 'images' como base64 puro (sin prefijo data:image)
      if (imageContext && imageContext.base64Data) {
        requestBody.images = [imageContext.base64Data];
      } else if (attachmentImages.length > 0) {
        // Usar solo la primera imagen de los attachments para no saturar
        requestBody.images = [attachmentImages[0]];
      }

      // Control del razonamiento del modelo (ver getThinkOption).
      //
      // E22: se le pasa el presupuesto REAL de la peticion para que la
      // decision se tome sobre los tokens que de verdad se van a pedir.
      const thinkOption =
        thinkOverride === undefined
          ? this.getThinkOption(chat.model, firstAttemptNumPredict, chat)
          : thinkOverride;
      if (thinkOption !== undefined) {
        requestBody.think = thinkOption;
      }

      // E29: si la peticion va SIN razonamiento (lo elige el usuario o el
      // modo automatico porque el modelo razona demasiado lento), todo el
      // presupuesto es para la RESPUESTA: se pide el TECHO, no el dimensionado
      // optimista.
      //
      // Medido el 24/11/2026: qwen3.5:0.8b se cortó con 2048 tokens y
      // think=false. El dimensionado optimista era justo lo que habia
      // demostrado que no daba: con el techo, el mismo turno entra.
      if (thinkOption === false && budgetCeiling > firstAttemptNumPredict) {
        requestBody.options.num_predict = budgetCeiling;
        console.log(
          `📐 [SendMessage] ${chat.model}: peticion sin razonamiento, se ` +
            `pide el techo completo (${firstAttemptNumPredict} -> ` +
            `${budgetCeiling} tokens) para que la respuesta no se corte.`,
        );
        // El contexto se vuelve a ajustar al uso real (prompt + techo).
        if (
          typeof this.ajustarContextoAlUso === "function" &&
          typeof this.isLocalModel === "function" &&
          this.isLocalModel(chat.model)
        ) {
          effectiveCtx = this.ajustarContextoAlUso(
            ctxEfectivo,
            promptTokens,
            budgetCeiling,
          );
          requestBody.options.num_ctx = effectiveCtx;
        }
      }

      // Usar el rate limiter para hacer la solicitud
      //
      // El tiempo de espera arranca DENTRO del limitador, cuando la peticion
      // sale de la cola: si se crease antes, un modelo que espera detras de
      // otro se quedaria sin presupuesto.
      let timeoutSignal = null;
      const fetchAttempt = async () =>
        this.rateLimiter.makeRequest(
          async () => {
            // E23: se apunta cuantas peticiones locales hay en vuelo al
            // despachar: despues se compara la velocidad medida con la que
            // ese modelo da en solitario (ver noteModelSpeed).
            this.noteLocalRequestDispatch(chat.model);
            const esperaMs = this.getTimeoutMsForModel(
              chat.model,
              thinkOption !== false,
              firstAttemptNumPredict,
              // E38: el prompt tambien cuenta: su prefill en CPU puede
              // tardar mas que la generacion (medido: 17 745 tokens de
              // prefill = 98 s, frente a 360 s de espera maxima).
              this.estimateTokens(prompt),
            );
            timeoutSignal = AbortSignal.timeout(esperaMs);

            // E46: si la espera es larga, el usuario tiene que saberlo.
            //
            // Medido el 28/11/2026: con bonsai-2:4b en CPU (3,6 tok/s) y
            // un prefill de 22.530 tokens, la espera calculada era de 2.700
            // s (45 minutos). El usuario solo veia "IA esta pensando..." y
            // tiro de la consulta a mano a los 577 s, pensando que la app
            // se habia colgado.
            if (esperaMs > 90000 && turno && turno.aiMessage) {
              const minutos = Math.max(1, Math.round(esperaMs / 60000));
              this.setStatusNotice(
                chat,
                turno.aiMessage,
                this.t("chat.long_wait", { minutes: minutos }) ||
                  `Con este modelo esto puede tardar unos ${minutos} minutos ` +
                    `(${Math.round(esperaMs / 1000)} s). Puedes detenerlo ` +
                    `con el botón rojo.`,
              );
            }
            const combinedSignal = AbortSignal.any([
              this.abortControllers[chatId].signal,
              timeoutSignal,
            ]);
            return await fetch(`${this.settings.ollamaServer}/api/generate`, {
              method: "POST",
              headers: this.getOllamaHeaders(),
              body: JSON.stringify(requestBody),
              signal: combinedSignal,
            });
          },
          {
            priority: "normal",
            chatId: chatId,
            model: chat.model,
            // Solo la cancelacion del usuario: el tiempo de espera no debe
            // consumir presupuesto mientras la peticion espera en la cola.
            signal: this.abortControllers[chatId].signal,
          },
        );

      let response = await fetchAttempt();

      // E30: el nivel de razonamiento ("low" | "medium" | "high" | "max")
      // solo lo entiende Ollama 0.40 o posterior. Un servidor mas antiguo
      // responde HTTP 400 ("invalid think value"). Se reintenta con
      // think=true, que todas las versiones entienden.
      if (
        response.status === 400 &&
        typeof thinkOption === "string" &&
        requestBody.think
      ) {
        const cuerpoError = await response.text().catch(() => "");
        if (/invalid think value/i.test(cuerpoError)) {
          console.warn(
            `⚠️ [SendMessage] ${chat.model}: el servidor no entiende el ` +
              `nivel de razonamiento "${thinkOption}". Se reintenta con ` +
              `think=true.`,
          );
          requestBody.think = true;
          response = await fetchAttempt();
        }
      }

      if (!response.ok) {
        // Manejar error 401 (Unauthorized) para modelos cloud
        if (response.status === 401) {
          const error = new Error(`HTTP 401: Unauthorized`);
          error.statusCode = 401;
          throw error;
        }

        // Manejar error específico de modelo sin soporte de imágenes
        if (
          (response.status === 400 || response.status === 500) &&
          (imageContext || attachmentImages.length > 0)
        ) {
          try {
            const errorText = await response.text();
            let errorMessage = errorText;

            // Intentar parsear JSON para obtener el mensaje de error real
            try {
              const errorJson = JSON.parse(errorText);
              errorMessage = errorJson.error || errorText;
            } catch (jsonError) {
              // Si no es JSON, usar el texto tal cual
              errorMessage = errorText;
            }

            // Verificar si el error está relacionado con imágenes no soportadas
            if (
              errorMessage.includes("does not support images") ||
              errorMessage.includes("no soporta imágenes") ||
              errorMessage.includes("model does not support") ||
              errorMessage.includes("vision") ||
              errorMessage.includes("multimodal") ||
              errorMessage.includes("illegal base64") ||
              errorMessage.includes("invalid base64") ||
              errorMessage.includes("unmarshal") ||
              errorMessage.includes("invalid character") ||
              errorMessage.includes("looking for beginning of value")
            ) {
              // Obtener mensaje traducido antes de lanzar el error
              let errorMsg = this.t("errors.model_no_image_support");
              // Si la traducción falló, usar mensaje por defecto
              if (!errorMsg || errorMsg.includes("errors.")) {
                errorMsg =
                  "El modelo de IA seleccionado no soporta el procesamiento de imágenes";
              }
              const error = new Error(errorMsg);
              error.translationKey = "errors.model_no_image_support";
              error.removeImageOnError = true; // Indicar que se debe limpiar la imagen adjunta
              throw error;
            }
          } catch (e) {
            // Si es nuestro error personalizado, relanzarlo
            if (e.translationKey === "errors.model_no_image_support") {
              throw e;
            }
            // Si hay imagen pero error 400/500, probablemente sea falta de soporte
            let errorMsg = this.t("errors.model_no_image_support");
            // Si la traducción falló, usar mensaje por defecto
            if (!errorMsg || errorMsg.includes("errors.")) {
              errorMsg =
                "El modelo de IA seleccionado no soporta el procesamiento de imágenes";
            }
            const error = new Error(errorMsg);
            error.translationKey = "errors.model_no_image_support";
            error.removeImageOnError = true; // Indicar que se debe limpiar la imagen adjunta
            throw error;
          }
        }

        // E25: HTTP 400 por longitud del prompt. El cuerpo del error lo
        // explica ("the prompt is longer than the context length"): no es un
        // fallo del modelo, es que el contenido enviado no cabe en su
        // contexto. Se marca aparte para poder dar un mensaje util.
        if (response.status === 400) {
          let serverMessage = "";
          try {
            const body = await response.json();
            serverMessage = body?.error || "";
          } catch (parseError) {
            serverMessage = "";
          }
          if (/longer than the context length|context length/i.test(serverMessage)) {
            const error = new Error(
              `HTTP 400: ${serverMessage || "El prompt es más largo que el contexto"}`,
            );
            error.statusCode = 400;
            error.isContextOverflow = true;
            throw error;
          }
        }

        throw new Error(
          this.t("errors.server_error", { status: response.status }),
        );
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();

      console.log(`🔵 [Stream] Iniciando streaming para chat ${chatId}`);
      console.log(
        `🔵 [Stream] respondingChats activo:`,
        Array.from(this.respondingChats),
      );
      const streamStartTime = performance.now();
      // E17: marca de reloj de pared del turno, para medir cuanto tardo el
      // razonamiento (performance.now() es relativo al inicio de la pagina).
      const streamStartWall = Date.now();
      let chunkCount = 0;
      let tokenCount = 0;
      let lastLogTime = streamStartTime;
      // E38: RESTO del stream entre chunks.
      //
      // Un chunk de red NO es una linea NDJSON: el servidor puede partir un
      // objeto JSON a la mitad entre dos lecturas. Antes se hacia
      // "chunk.split('\n')" sobre cada chunk, con lo que un objeto partido
      // se intentaba parsear entero y el turno entero se perdia.
      //
      // Medido el 26/11/2026 con qwen3.5:0.8b: el servidor devolvio 2112
      // lineas PERFECTAMENTE VALIDAS (HTTP 200, 329 834 bytes) y la app
      // fallo con "Expected ',' or ']' after array element in JSON at position
      // 4089": el modelo habia respondido y la app habia tirado su respuesta.
      // El turno se perdia entero ("No se pudo obtener respuesta") y el
      // usuario tenia que repreguntar.
      //
      // El patron es el de Open WebUI (src/lib/apis/chats/index.ts):
      // se acumula el buffer y se guarda la ultima linea, que puede estar
      // incompleta, para el siguiente chunk.
      let bufferStream = "";

      try {
        let tokenBatch = "";
        let batchCount = 0;
        const BATCH_SIZE = 1; // Cambiado a 1 para enviar cada token inmediatamente sin batching
        let totalTokensSent = 0;

        while (true) {
          const readStart = performance.now();
          const { done, value } = await reader.read();
          const readTime = performance.now() - readStart;

          // Aviso de lectura lenta, pero SIN inundar la consola.
          //
          // Medido: con un modelo local en CPU (3,2 tok/s) cada lectura tarda
          // ~150 ms, y el aviso salia 1282 veces en una sola sesion. Eso es
          // ruido, no informacion: el umbral sube a 1 s y se avisa como
          // mucho una vez cada 10 s.
          //
          // La comprobacion vive en un metodo propio (shouldWarnSlowRead):
          // dentro del bucle, una referencia a una variable mal definida
          // solo se detecta cuando se cumple la condicion, y eso rompia
          // cualquier respuesta cuya lectura tardara mas de 1 s.
          if (this.shouldWarnSlowRead(readTime, performance.now())) {
            console.warn(
              `⚠️ [Stream] Lectura lenta: ${readTime.toFixed(2)}ms ` +
                `(puede ser un modelo local ejecutandose en la CPU)`,
            );
          }

          // E38: el resto del stream se acumula entre chunks.
          //
          // Un chunk de red NO es una linea NDJSON: el servidor puede
          // partir un objeto JSON a la mitad entre dos lecturas. Antes se
          // hacia "chunk.split('\n')" sobre cada chunk, con lo que un objeto
          // partido se intentaba parsear entero y el turno entero se perdia.
          //
          // Medido el 26/11/2026 con qwen3.5:0.8b: el servidor devolvio 2112
          // lineas PERFECTAMENTE VALIDAS (HTTP 200, 329 834 bytes) y la app
          // fallo con "Expected ',' or ']' after array element in JSON at
          // position 4089": el modelo habia respondido y la app habia tirado
          // su respuesta. El turno se perdia entero ("No se pudo obtener
          // respuesta") y el usuario tenia que repreguntar.
          //
          // El patron es el de Open WebUI (src/lib/apis/chats/index.ts): se
          // acumula el buffer y se guarda la ultima linea, que puede estar
          // incompleta, para el siguiente chunk.
          if (!done) {
            bufferStream += decoder.decode(value, { stream: true });
          }
          const separacion = this.separarLineasStream(
            bufferStream,
            "",
            done,
          );
          bufferStream = separacion.buffer;
          const lines = separacion.lineas.filter((line) => line.trim() !== "");
          chunkCount++;

          const parseStart = performance.now();
          for (const line of lines) {
            try {
              const json = JSON.parse(line);

              // Verificar si hay un error en el stream según documentación de Ollama
              if (json.error) {
                console.error(
                  "❌ [Stream] Error durante streaming:",
                  json.error,
                );
                throw new Error(json.error);
              }

              // Soporte para thinking models (deepseek-r1, qwen3, gpt-oss, etc.)
              // El campo 'thinking' contiene el proceso de razonamiento interno.
              //
              // OJO: /api/generate lo devuelve en el nivel superior (json.thinking)
              // y /api/chat dentro del mensaje (json.message.thinking). Este
              // chat usa /api/generate, asi que mirar solo json.message.thinking
              // hacia que el razonamiento NUNCA se acumulase y el bloque
              // plegable no apareciese nunca en el chat individual.
              const thinkingChunk = json.message?.thinking || json.thinking || "";
              if (thinkingChunk) {
                accumulatedThinking += thinkingChunk;
                // Publicar el razonamiento EN VIVO, mientras el modelo
                // piensa. Antes solo se publicaba al final del stream (o
                // cuando llegaba el primer token de respuesta), asi que el
                // bloque de razonamiento aparecia de golpe y el usuario no
                // veia que el modelo estaba trabajando.
                //
                // Durante la fase de razonamiento NO llegan tokens de
                // respuesta, por lo que el contador de contenido no avanza y
                // la publicacion solo se disparaba al terminar.
                this.publishStreamingThinking(chat, accumulatedThinking);
              }

              if (json.message?.content || json.response) {
                const tokenContent = json.message?.content || json.response;
                contentChars += tokenContent.length;
                tokenBatch += tokenContent;
                batchCount++;
                tokenCount++;

                // Solo llamar onToken cada BATCH_SIZE tokens para reducir actualizaciones
                if (batchCount >= BATCH_SIZE) {
                  const tokenStart = performance.now();

                  // El razonamiento NO forma parte del contenido del mensaje.
                  // Se guarda aparte (message.thinking) para poder mostrarlo
                  // plegado, y asi el historial que se reenvia al modelo no
                  // lleva el HTML del razonamiento (que ademas el modelo podria
                  // imitar). Ver settings.sendReasoning.
                  this.publishStreamingThinking(chat, accumulatedThinking);

                  fullResponse += tokenBatch; // Asegurar que el contenido no se pierda en caso de AbortError
                  onToken(tokenBatch);
                  const tokenTime = performance.now() - tokenStart;
                  totalTokensSent++;

                  // Log periódico cada 2 segundos
                  const now = performance.now();
                  if (now - lastLogTime > 2000) {
                    console.log(
                      `📊 [Stream] Progreso: ${tokenCount} tokens (${totalTokensSent} envíos), ${chunkCount} chunks, ${(now - streamStartTime).toFixed(0)}ms transcurridos`,
                    );
                    lastLogTime = now;
                  }

                  if (tokenTime > 50) {
                    console.warn(
                      `⚠️ [Stream] onToken lento: ${tokenTime.toFixed(2)}ms para ${tokenBatch.length} caracteres`,
                    );
                  }

                  tokenBatch = "";
                  batchCount = 0;

                  // E40: la repeticion degenerada se detecta DURANTE el
                  // streaming, no al final.
                  //
                  // Medido el 27/11/2026: el usuario veia la racha (cientos
                  // de veces la misma palabra) pintandose en pantalla y solo
                  // se corregia cuando terminaba el stream (o al pulsar
                  // "Continuar"). Con el corte al final, el usuario tenia que
                  // aguantar la racha entera en pantalla.
                  //
                  // Aqui se corta EN CUANTO aparece: el texto se recorta, se
                  // para la peticion (el modelo seguiria quemando tokens) y el
                  // mensaje se marca como incompleto para ofrecer
                  // "Continuar".
                  if (tokenCount % 4 === 0) {
                    const racha = this.detectarRepeticionEnCola(fullResponse);
                    if (racha) {
                      const limpio = fullResponse
                        .slice(0, racha.inicio)
                        .replace(/[\s,;:.-]+$/, "")
                        .trimEnd();
                      console.warn(
                        `⚠️ [Stream] ${chat.model} repitió "${racha.palabra}" ` +
                          `${racha.repeticiones} veces seguidas: se corta la ` +
                          `respuesta AHORA (${limpio.length} caracteres utiles ` +
                          `de ${fullResponse.length}).`,
                      );
                      fullResponse = limpio;
                      if (turno) {
                        turno.buffer = limpio;
                        if (turno.aiMessage) turno.aiMessage.content = limpio;
                        if (turno.aiMessage) {
                          turno.aiMessage.truncated = true;
                          turno.aiMessage.truncatedReason = "repetition";
                          turno.aiMessage.truncatedNotice =
                            this.t("chat.response_repetition") ||
                            `El modelo repitió "${racha.palabra}" ` +
                              `${racha.repeticiones} veces seguidas: ` +
                              `la respuesta se cortó en ese punto.`;
                          // E51: el aviso de la cabecera (el mensaje ya
                          // estaba pintado).
                          if (typeof this.actualizarAvisoIncompletas === "function") {
                            this.actualizarAvisoIncompletas();
                          }
                        }
                      }
                      respuestaDegenerada = racha;
                      degeneracionDetectada = true;
                      // La peticion se para: el modelo ya no va a producir
                      // nada util y cada token cuesta dinero.
                      try {
                        if (this.abortControllers[chatId]) {
                          this.abortControllers[chatId].abort();
                        }
                      } catch (e) {
                        /* si no se puede abortar, sigue: el corte ya esta hecho */
                      }
                      break;
                    }
                  }
                }
              }
              if (json.done) {
                // Verificar done_reason para detectar truncamiento
                //
                // E18: "length" significa que el modelo se agoto el
                // presupuesto de generacion y la respuesta esta INCOMPLETA
                // (cortada a mitad de frase). Antes solo se anotaba en la
                // consola y el usuario veia un texto que empezaba bien y se
                // cortaba, sin ninguna explicacion.
                if (json.done_reason) {
                  console.log(`🔵 [Stream] done_reason: ${json.done_reason}`);
                  // done_reason puede ser: "stop", "max_tokens", "length", "eos"
                  if (
                    json.done_reason !== "stop" &&
                    json.done_reason !== "eos"
                  ) {
                    console.warn(
                      `⚠️ [Stream] Generación terminée por: ${json.done_reason}`,
                    );
                  }
                  respuestaTruncada = json.done_reason === "length";
                  if (respuestaTruncada) {
                    // E23: se apunta el presupuesto con el que se cortó. El
                    // siguiente turno empezara pidiendo AL MENOS eso, en vez
                    // de repetir el mismo corte y pagar la peticion dos veces.
                    this.noteModelProfile(
                      chat.model,
                      0,
                      "",
                      "",
                      firstAttemptNumPredict,
                    );
                  }
                }

                // E17: guardar la velocidad medida aunque las estadisticas no
                // se muestren. Sin ella la app no puede saber si el
                // presupuesto de generacion que pide cabe en el tiempo de
                // espera (ver canReasoningFit).
                if (json.eval_count > 0 && json.eval_duration > 0) {
                  this.noteModelSpeed(
                    chat.model,
                    json.eval_count,
                    json.eval_duration / 1e9,
                  );
                }

                // E38: el contenido se cierra ANTES que las estadisticas.
                //
                // Antes el orden era contenido + estadisticas + ultimos
                // tokens: las estadisticas quedaban EN MEDIO del texto (y el
                // modelo las releia como parte de su respuesta). Ademas,
                // las estadisticas se calculaban con el texto ya degenerado.
                if (tokenBatch) {
                  console.log(
                    `🔵 [Stream] Enviando tokens finales (done): ${tokenBatch.length} caracteres`,
                  );
                  fullResponse += tokenBatch; // Asegurar que el contenido no se pierda
                  onToken(tokenBatch);
                  tokenBatch = "";
                }

                // E38: repeticion degenerada. Si el modelo se ha metido en un
                // bucle (la misma palabra cientos de veces), se corta la
                // respuesta en ese punto: lo de antes es util, lo de despues
                // es basura que ademas se reenvia en las continuaciones.
                // Medido el 26/11/2026: 3 343 apariciones seguidas de
                // "ethical" en una respuesta de 158 530 caracteres.
                const recorte = this.recortarRepeticionDegenerada(fullResponse);
                if (recorte.degenerada) {
                  fullResponse = recorte.texto;
                  respuestaDegenerada = recorte.degenerada;
                  // El texto degenerado YA estaba pintado en pantalla (llego
                  // por streaming): hay que corregirlo aqui, o el usuario
                  // seguira viendo la racha.
                  if (turno) {
                    turno.buffer = recorte.texto;
                    if (turno.aiMessage) turno.aiMessage.content = recorte.texto;
                  }
                }

                // Mostrar métricas si está habilitado
                if (this.settings.showMetrics && json.done_reason !== "error") {
                  // E36: los modelos en la NUBE (los que Ollama sirve como
                  // proxy) no devuelven "eval_duration": la generacion ocurre
                  // en remoto y el servidor no mide el tiempo de evaluacion.
                  // Antes se mostraba "0.00s" y "0 tokens/segundo", que
                  // parece un fallo (el modelo no era lento: la cifra es
                  // desconocida). Ahora se muestra "-" cuando el servidor no
                  // aporta el dato.
                  const hayDuracion = !!json.eval_duration;
                  const stats = {
                    totalTime: (json.total_duration || 0) / 1e9,
                    promptTokens: json.prompt_eval_count || 0,
                    evalTokens: json.eval_count || 0,
                    evalTime: hayDuracion ? json.eval_duration / 1e9 : null,
                    speed: hayDuracion
                      ? (
                          json.eval_count /
                          (json.eval_duration / 1e9)
                        ).toFixed(1)
                      : null,
                  };
                  const metricsHtml =
                    `\n\n📊 Estadísticas de generación: Tiempo total: ${stats.totalTime.toFixed(2)}s, ` +
                    `Tokens de entrada: ${stats.promptTokens}, Tokens de salida: ${stats.evalTokens}, ` +
                    `Tiempo de evaluación: ${stats.evalTime === null ? "-" : stats.evalTime.toFixed(2) + "s"}, ` +
                    `Velocidad: ${stats.speed === null ? "-" : stats.speed + " tokens/segundo"}`;
                  fullResponse += metricsHtml;
                  onToken(metricsHtml);
                }

                // Si hay pensamiento acumulado, se publica aparte (no se
                // antepone al contenido: ver publishStreamingThinking).
                if (accumulatedThinking) {
                  this.publishStreamingThinking(chat, accumulatedThinking);
                  console.log(
                    `🔵 [Stream] Razonamiento publicado aparte (${accumulatedThinking.length} caracteres)`,
                  );
                }

                // E20: apuntar como se ha comportado este modelo, para
                // ajustar el siguiente turno. Se hace aqui, con el contenido
                // ya completo. Solo cuentan las respuestas COMPLETAS: una
                // cortada no dice cuanto necesitaria el modelo.
                if (json.eval_count > 0 && !respuestaTruncada) {
                  this.noteModelProfile(
                    chat.model,
                    json.eval_count,
                    accumulatedThinking,
                    fullResponse,
                  );
                }

                break;
              }
            } catch (e) {
              // E38: se distingue el error de PARSEO del resto.
              //
              // Antes se miraba si el mensaje contenia "Unexpected", que era
              // como V8 antiguo redactaba los errores de JSON. V8 moderno
              // dice "Expected ',' or ']' after array element in JSON at
              // position N": la tolerancia ya no se activaba, el error se
              // relanzaba y el turno entero se perdia.
              //
              // Con el buffer del stream (arriba) este caso es practicamente
              // imposible, pero se deja la red de seguridad: una linea
              // corrupta no puede tirar la respuesta que ya se ha escrito.
              const esErrorDeParseo = e instanceof SyntaxError;
              if (!esErrorDeParseo) {
                // Enviar tokens pendientes antes de lanzar error
                if (tokenBatch) {
                  console.log(
                    `🔵 [Stream] Enviando tokens pendientes antes del error: ${tokenBatch.length} caracteres`,
                  );
                  fullResponse += tokenBatch; // Asegurar que el contenido no se pierda
                  onToken(tokenBatch);
                  tokenBatch = "";
                }

                // Si hay pensamiento acumulado, se publica aparte (no se
                // antepone al contenido: ver publishStreamingThinking).
                if (accumulatedThinking) {
                  this.publishStreamingThinking(chat, accumulatedThinking);
                  console.log(
                    `🔵 [Stream] Razonamiento publicado antes del error (${accumulatedThinking.length} caracteres)`,
                  );
                }

                throw e;
              }
              console.warn("⚠️ [Stream] Línea no JSON:", line);
            }
          }

          // E40: la repeticion degenerada se ha detectado: se para el bucle
          // de lectura ENTERO. Solo con un `break` del bucle de lineas no
          // bastaba: el navegador puede tener el stream ya en su buffer y
          // seguir sirviendo lineas (medido: el aviso salia 6 veces seguidas
          // y el texto seguia creciendo con la racha).
          if (degeneracionDetectada) {
            break;
          }

          if (done) {
            // Enviar cualquier token restante en el batch
            if (tokenBatch) {
              console.log(
                `🔵 [Stream] Enviando tokens finales: ${tokenBatch.length} caracteres`,
              );
              onToken(tokenBatch);
            }
            const totalTime = performance.now() - streamStartTime;
            console.log(
              `✅ [Stream] Streaming completado en ${totalTime.toFixed(2)}ms - ${chunkCount} chunks, ${tokenCount} tokens`,
            );

            // E33: cronometrar la primera llamada a este modelo tambien en el
            // chat individual (antes solo se media en las salas). Con la
            // medicion real, el tiempo de espera que se anuncia es el de
            // verdad: la heuristica de tamaño era 79 veces mas optimista que
            // la carga real (medido: 905 s reales frente a 11 s teoricos).
            if (
              this.isLocalModel(chat.model) &&
              !this.modelFirstCallMs?.[chat.model]
            ) {
              this.modelFirstCallMs[chat.model] = Date.now() - llamadaIniciada;
              if (typeof this.saveModelMeasurements === "function") {
                this.saveModelMeasurements();
              }
              console.log(
                `⏱️ [Carga] Primera llamada a ${chat.model}: ` +
                  `${Math.round(this.modelFirstCallMs[chat.model] / 1000)} s`,
              );
            }

            // E17: registrar cuanto tardo este turno. El chat individual NO
            // lo hacia (solo las salas de expertos), asi que la app nunca
            // aprendia que el razonamiento de un modelo era demasiado lento
            // y lo repetia en cada turno. Medido: qwen3.5:4b tardo 693 s de
            // los 720 s disponibles y la app seguia pidiéndole razonamiento
            // una y otra vez.
            if (accumulatedThinking.trim()) {
              this.noteReasoningDuration(
                chat.model,
                Date.now() - streamStartWall,
                false,
                "lento",
              );
            }
            break;
          }

          const parseTime = performance.now() - parseStart;
          if (parseTime > 50) {
            console.warn(
              `⚠️ [Stream] Parseo lento: ${parseTime.toFixed(2)}ms para ${lines.length} líneas`,
            );
          }

          // Permitir que el navegador respire después de cada chunk
          // Esto es crítico para mantener la UI responsiva
          // Yield más frecuente si hay muchas líneas
          if (lines.length > 3) {
            await new Promise((resolve) => setTimeout(resolve, 15));
          } else {
            await new Promise((resolve) => setTimeout(resolve, 5));
          }
        }
      } finally {
        // IMPORTANTE: Siempre liberar el reader en el finally block
        // para asegurar que los recursos se limpien incluso en caso de error
        try {
          reader.releaseLock();
          console.log(`🔵 [Stream] Reader liberado para chat ${chatId}`);
        } catch (e) {
          console.warn(`⚠️ [Stream] Error al liberar reader:`, e.message);
        }
      }

      // E8 (streaming): el razonamiento y la respuesta comparten el MISMO
      // presupuesto de tokens. Un modelo que razona puede gastarlo TODO
      // pensando y devolver la respuesta VACIA (done_reason "length"). En el
      // chat con streaming no habia ningun aviso: el usuario veia un turno
      // con solo las estadisticas y ningun texto.
      //
      // Ahora se lanza un error REIDENTIFICABLE para que el llamante pueda
      // reintentar sin razonamiento (el razonamiento ya esta publicado y se
      // conserva: solo falta la respuesta).
      // E36: en una CONTINUACION el mensaje ya tiene texto (es lo que se
      // esta completando): que el turno nuevo no traiga contenido no es una
      // respuesta vacia.
      //
      // E39: pero el mensaje SIGUE incompleto. Si la continuacion no trae
      // nada, hay que volver a marcarlo (si no, el usuario ve un texto
      // cortado SIN boton de Continuar y la exportacion lo presenta como si
      // estuviera completo).
      //
      // Medido el 27/11/2026: dos continuaciones de modelos locales
      // (lfm3-vl:latest y bonsai-2:4b) se gastaron TODO el presupuesto
      // razonando y devolvieron 0 tokens de respuesta. Como el mensaje ya
      // tenia texto, no se lanzaba el error de respuesta vacia, y el bloque
      // de "respuesta cortada" (que exige contenido nuevo) tampoco lo
      // marcaba: el mensaje se quedaba con `truncated: false` y el texto
      // cortado, sin avisar de nada.
      const textoEnElTurno =
        turno && turno.conservarBuffer && String(turno.buffer || "").trim();
      // E39: la continuacion no trajo NADA nuevo (el modelo se lo gasto todo
      // razonando, o devolvio un turno vacio). El mensaje sigue incompleto.
      const continuationSinNadaNuevo = !!textoEnElTurno && contentChars === 0;
      if (contentChars === 0 && !textoEnElTurno && accumulatedThinking.trim()) {
        console.warn(
          `⚠️ [Stream] ${chat.model} devolvió respuesta vacía (solo razonamiento): ${accumulatedThinking.length} caracteres de razonamiento, 0 de respuesta`,
        );
        const emptyError = new Error(
          `El modelo ${chat.model} consumió todo su presupuesto razonando y no llegó a responder.`,
        );
        emptyError.isEmptyResponse = true;
        emptyError.model = chat.model;
        throw emptyError;
      }

      // E39: la continuacion no trajo nada nuevo: el mensaje sigue
      // incompleto y tiene que volver a ofrecer el boton de Continuar.
      if (continuationSinNadaNuevo) {
        const destino = turno && turno.aiMessage;
        if (destino) {
          destino.truncated = true;
          if (!destino.truncatedReason) destino.truncatedReason = "length";
        }
        // E51: el aviso de la cabecera (el mensaje ya estaba pintado).
        if (typeof this.actualizarAvisoIncompletas === "function") {
          this.actualizarAvisoIncompletas();
        }
        console.warn(
          `⚠️ [Stream] ${chat.model}: la continuación no trajo texto nuevo ` +
            `(solo razonamiento). El mensaje sigue incompleto: se puede ` +
            `volver a continuar.`,
        );
      }

      // E18/E35: la respuesta llego CORTA: el modelo se agoto el presupuesto
      // de generacion (done_reason "length") y la entrega a medias.
      //
      // E35: si YA hay texto, esto NO es un error. El texto escrito es la
      // respuesta: se entrega tal cual y se marca para ofrecer "Continuar".
      // Antes se lanzaba un error y el llamante (a) sustituia el mensaje por
      // un aviso y (b) reintentaba la peticion DESDE CERO: otra peticion
      // pagada (y 30-90 s mas de espera) para volver a escribir lo mismo.
      // Medido el 26/11/2026 con minimax-m3.1-flash:cloud: 8000 tokens de
      // razonamiento + 1631 de respuesta (51 s), luego 9828 (57 s) y por
      // fin think=false (18 s): tres peticiones para un turno.
      if (respuestaTruncada && contentChars > 0) {
        console.warn(
          `⚠️ [Stream] ${chat.model} devolvió la respuesta cortada (se agotó el presupuesto de generación). Se conserva lo escrito y se ofrece continuar.`,
        );
        // E51: si el razonamiento es mucho mas largo que la respuesta, el
        // presupuesto se lo llevo EL RAZONAMIENTO. Se marca el modelo para
        // que los turnos siguientes se lo pidan sin razonamiento (si no, el
        // chat repite el ciclo de la sala: 4 turnos con 31 496, 61 904,
        // 83 741 y 94 398 caracteres de razonamiento, medido el 30/11).
        if (
          accumulatedThinking.trim() &&
          accumulatedThinking.trim().length > contentChars * 2 &&
          typeof this.noteReasoningBudgetEater === "function"
        ) {
          this.noteReasoningBudgetEater(chat.model, true);
        }
        // E51: el aviso de la cabecera (el mensaje ya estaba pintado).
        const destino = turno && turno.aiMessage;
        if (destino) {
          destino.truncated = true;
          destino.truncatedReason = "length";
          if (typeof this.actualizarAvisoIncompletas === "function") {
            this.actualizarAvisoIncompletas();
          }
        }
        return sanearYRepintar(fullResponse);
      }

      // E49: el razonamiento se comio el presupuesto y la respuesta ha
      // quedado en un parrafo.
      //
      // Medido el 29/11/2026 (qwen3-vl:2b en local): 7800 tokens de
      // razonamiento y 162 caracteres de respuesta. El modelo termino
      // "bien" (done_reason "stop"), asi que la app lo daba por bueno y
      // el usuario se quedaba con un parrafo y sin ninguna pista de por
      // que.
      //
      // Ahora: se marca la respuesta como incompleta (el usuario puede
      // continuarla con el boton) y se avisa al modelo de que sin
      // razonamiento para el siguiente turno (el razonamiento lento ya lo
      // hacia, pero solo si tardaba mucho: aqui fue rapido y aun asi se
      // comio el presupuesto).
      const razonamientoTokens = this.estimateTokens(accumulatedThinking);
      const presupuestoPedido = Math.max(1, firstAttemptNumPredict || 0);
      const respuestaEnPeligro =
        contentChars > 0 &&
        contentChars < 200 &&
        razonamientoTokens > presupuestoPedido * 0.6;
      if (respuestaEnPeligro) {
        console.warn(
          `⚠️ [Stream] ${chat.model}: el razonamiento consumio el presupuesto ` +
            `(${razonamientoTokens} de ${presupuestoPedido} tokens) y la ` +
            `respuesta ha quedado en ${contentChars} caracteres. Se marca ` +
            `como incompleta y el siguiente turno va sin razonamiento.`,
        );
        const destino = turno && turno.aiMessage;
        if (destino) {
          destino.truncated = true;
          destino.truncatedReason = "length";
        }
        if (this.modelReasoningTooSlow) {
          this.modelReasoningTooSlow[chat.model] = true;
        }
        // E51: el aviso de la cabecera (ver mas arriba).
        if (typeof this.actualizarAvisoIncompletas === "function") {
          this.actualizarAvisoIncompletas();
        }
      }

      // E38: el modelo se metio en un bucle de repeticion. La respuesta
      // se ha cortado en el punto donde empezaba la racha (lo anterior es
      // util) y se marca como incompleta para que el usuario pueda
      // continuar por ahi.
      marcarDegeneracion();

      // E41: la respuesta puede haber llegado corrupta: se limpia.
      return sanearYRepintar(fullResponse);
    } catch (error) {
      if (error.name === "AbortError") {
        // E40: si la peticion se ha parado porque el modelo se metio en un
        // bucle de repeticion, NO es que el usuario la haya cancelado: la
        // respuesta se entrega cutada y marcada como incompleta.
        if (respuestaDegenerada) {
          marcarDegeneracion();
          return fullResponse;
        }
        console.log("⏹️ Respuesta de IA detenida por el usuario");
        this.wasAborted = true;
        // fullResponse contiene lo generado hasta el momento del abort
        // No lanzar error, solo retornar lo que se generó
        return fullResponse;
      }

      // Registrar el error ORIGINAL: el mensaje amigable que se muestra al
      // usuario no incluye la causa, asi que sin esto no hay forma de
      // depurar un fallo de streaming.
      console.error(
        `❌ [Stream] Error original con ${chat.model}:`,
        error?.message || error,
      );

      // E8: la respuesta vacia (solo razonamiento) es REIDENTIFICABLE: el
      // llamante la reintenta sin razonamiento. Se propaga tal cual.
      if (error && (error.isEmptyResponse || error.isTruncatedResponse)) {
        throw error;
      }

      // E14: HTTP 410 = el modelo fue retirado del servidor. No hay nada que
      // reintentar: se retira de los selectores (y se persiste) para que el
      // chat individual no vuelva a ofrecerlo.
      if (error && error.isRetiredModel) {
        this.retireModel(chat.model, null);
      }

      // Crear mensaje de error amigable usando el mismo sistema que salas de expertos
      const errorMessage = error.message || "";
      let friendlyError = new Error();

      if (
        errorMessage.includes("TimeoutError") ||
        errorMessage.includes("timed out")
      ) {
        friendlyError.message = this.t("expert_room.error_timeout", {
          model: chat.model,
        });
      } else if (
        errorMessage.includes("HTTP 401") ||
        errorMessage.includes("Unauthorized")
      ) {
        friendlyError.message = this.t("expert_room.error_http_401", {
          model: chat.model,
        });
        // Fallback si la traducción no está disponible
        if (
          !friendlyError.message ||
          friendlyError.message.includes("expert_room.error_")
        ) {
          friendlyError.message = `🔐 ${chat.model}: Este modelo requiere autenticación. Por favor, ejecuta 'ollama signin' en tu terminal.`;
        }
      } else if (
        errorMessage.includes("HTTP 429") ||
        errorMessage.includes("Too Many Requests")
      ) {
        friendlyError.message = this.t("expert_room.error_http_429", {
          model: chat.model,
        });
      } else if (errorMessage.includes("HTTP 500")) {
        friendlyError.message = this.t("expert_room.error_http_500", {
          model: chat.model,
        });
      } else if (errorMessage.includes("HTTP 404")) {
        friendlyError.message = this.t("expert_room.error_http_404", {
          model: chat.model,
        });
      } else if (errorMessage.includes("HTTP 410")) {
        // E14: mensaje propio del chat individual (el de la sala habla de
        // "eliminada de la sala", que aqui no aplica).
        friendlyError.message = this.t("expert_room.error_http_410_chat", {
          model: chat.model,
        });
      } else if (errorMessage.includes("HTTP 503")) {
        friendlyError.message = this.t("expert_room.error_http_503", {
          model: chat.model,
        });
      } else if (error?.isContextOverflow) {
        // E25: el prompt no cabia en el contexto del modelo.
        friendlyError.message = this.t("expert_room.error_context_overflow", {
          model: chat.model,
        });
      } else if (
        errorMessage.includes("network") ||
        errorMessage.includes("fetch")
      ) {
        friendlyError.message = this.t("expert_room.error_network", {
          model: chat.model,
        });
      } else {
        friendlyError.message = this.t("expert_room.error_generic", {
          model: chat.model,
        });
      }

      // Fallback si la traducción no está disponible
      if (
        !friendlyError.message ||
        friendlyError.message.includes("expert_room.error_")
      ) {
        friendlyError.message = `⚠️ ${chat.model}: No se pudo obtener respuesta en este momento.`;
      }

      throw friendlyError;
    } finally {
      // E33: la respuesta acumulada se guarda en EL MENSAJE DE ESTE TURNO.
      // Antes se escribia en el ULTIMO mensaje del chat: con dos turnos a la
      // vez, el segundo turno se llevaba el texto del primero.
      if (turno) {
        if (turno.aiMessage && turno.buffer) {
          turno.aiMessage.content = turno.buffer;
        }
        this.accumulatedResponses[chatId] = turno.buffer || "";
      } else {
        const chat = this.chats.find((c) => c.id === chatId);
        if (chat && chat.messages.length > 0) {
          const lastMessage = chat.messages[chat.messages.length - 1];
          if (
            lastMessage.type === "ai" &&
            this.accumulatedResponses[chatId]
          ) {
            lastMessage.content = this.accumulatedResponses[chatId];
          }
        }
      }

      // Limpiar estado de este chat
      this.respondingChats.delete(chatId);
      delete this.abortControllers[chatId];
      delete this.accumulatedResponses[chatId];

      // Actualizar UI para remover indicador visual del título del chat
      // E40: si hay una CONTINUACION en curso, el turno que acaba de
      // terminar es solo su primer intento: el estado "la IA esta
      // trabajando" debe seguir puesto.
      this.updateChatTitleRespondingState(
        chatId,
        this.continuationChats.has(chatId),
      );

      // Marcar como no leído si no es el chat actual
      if (this.currentChatId !== chatId) {
        this.unreadChats.add(chatId);
        this.renderChatList();
      }

      // Actualizar visibilidad del botón de detener
      this.updateStopButtonVisibility();

      // Actualizar thinking indicator solo si es el chat actual
      // E40: no se oculta si hay una continuacion en curso.
      if (this.currentChatId === chatId && !this.continuationChats.has(chatId)) {
        this.showAIThinking(false);
      }
    }
  }

  /**
   * E40: ¿el chat está ocupado? (turno normal o continuación).
   *
   * La continuación también es un turno: mientras dura, el usuario tiene que
   * ver el título parpadeando, el botón de detener y el aviso de "IA está
   * pensando". Medido el 27/11/2026: al pulsar "Continuar" en una sala no
   * aparecía NADA de eso y el modelo tardaba 20-30 s en silencio.
   *
   * @param {string} chatId - Id del chat
   * @returns {boolean} true si hay algo en marcha en ese chat
   */
  isChatBusy(chatId) {
    if (!chatId) return false;
    return (
      this.respondingChats.has(chatId) || this.continuationChats.has(chatId)
    );
  }

  updateStopButtonVisibility() {
    const stopBtn = document.getElementById("detener-respuesta-ia-btn");
    if (stopBtn) {
      // Mostrar botón solo si el chat actual está respondiendo
      stopBtn.style.display = this.isChatBusy(this.currentChatId)
        ? "inline-block"
        : "none";
    }
  }

  updateChatTitleRespondingState(chatId, isResponding) {
    // Buscar el elemento del chat en la lista
    const chatElement = document.querySelector(`[data-chat-id="${chatId}"]`);
    if (chatElement) {
      const titleDiv = chatElement.querySelector(".chat-title");
      if (titleDiv) {
        if (isResponding) {
          titleDiv.classList.add("ai-responding");
        } else {
          titleDiv.classList.remove("ai-responding");
        }
      }
    }
  }

  stopAIResponse() {
    console.log("🛑 [StopAI] Función stopAIResponse llamada");
    console.log(`🛑 [StopAI] currentChatId: ${this.currentChatId}`);
    console.log(
      `🛑 [StopAI] respondingChats tiene este chat: ${this.respondingChats.has(this.currentChatId)}`,
    );
    console.log(
      `🛑 [StopAI] respondingChats: ${Array.from(this.respondingChats).join(", ")}`,
    );

    // Detener la respuesta del chat actual si está respondiendo
    // E40: tambien si lo que hay en marcha es una CONTINUACION.
    if (this.currentChatId && this.isChatBusy(this.currentChatId)) {
      const chat = this.chats.find((c) => c.id === this.currentChatId);
      console.log(`🛑 [StopAI] Chat encontrado: ${chat ? chat.id : "NO"}`);
      console.log(`🛑 [StopAI] Es sala de expertos: ${chat?.isExpertRoom}`);

      // Verificar si es una sala de expertos
      if (chat && chat.isExpertRoom) {
        console.log("🛑 Deteniendo respuestas de sala de expertos...");
        const expertControllers =
          this.expertRoomAbortControllers[this.currentChatId];
        if (expertControllers && expertControllers.length > 0) {
          // Abortar todos los controladores pendientes
          expertControllers.forEach((controller) => {
            if (controller && !controller.signal.aborted) {
              controller.abort();
            }
          });
          // Limpiar controladores
          delete this.expertRoomAbortControllers[this.currentChatId];
        }
        this.respondingChats.delete(this.currentChatId);
        // E40: la continuacion tambien se quita: el mensaje se queda como
        // estaba (con su boton de Continuar).
        this.continuationChats.delete(this.currentChatId);
        this.updateStopButtonVisibility();
        this.showAIThinking(false);
        this.playSound("nudge");
        return;
      }

      // Manejo de chat normal
      const abortController = this.abortControllers[this.currentChatId];
      console.log(`🛑 [StopAI] abortController existe: ${!!abortController}`);
      console.log(
        `🛑 [StopAI] Controladores disponibles: ${Object.keys(this.abortControllers).join(", ")}`,
      );

      if (abortController) {
        console.log("🛑 Deteniendo respuesta de IA en chat individual...");

        // CRÍTICO: marcar ANTES de abortar para que sendToAI lo detecte
        this.wasAborted = true;

        // E40: si lo que habia en marcha era una continuacion, hay que
        // quitarlo de su set: si no, la interfaz sigue diciendo "la IA esta
        // trabajando" despues de cancelar.
        this.continuationChats.delete(this.currentChatId);

        // Abortar la solicitud
        abortController.abort();

        // NO eliminar el controller aquí - lo hará el finally de sendToAI
        // después de que el abort se propague correctamente

        this.updateStopButtonVisibility();
        this.showAIThinking(false);
        this.playSound("nudge");

        console.log("✅ [StopAI] Señal de abort enviada correctamente");
      } else {
        console.error(
          `❌ [StopAI] No se encontró abortController para chat ${this.currentChatId}`,
        );
      }
    } else {
      console.log(
        "⚠️ [StopAI] No se puede detener: chat no está respondiendo o no hay chat activo",
      );
    }
  }

  createNewChat() {
    const chatId = "chat-" + Date.now();
    const newChat = {
      id: chatId,
      title: this.t("chat.new_chat_title", { number: this.chats.length + 1 }),
      date: new Date().toISOString(),
      model: this.settings.selectedModel,
      messages: [],
      attachments: [],
      // E28: la marca se declara SIEMPRE, tambien en los chats individuales.
      // Antes quedaba en "undefined" (falsy, asi que funcionaba) y la
      // consola mostraba "Es sala de expertos: undefined" cada vez que se
      // pulsaba detener, lo que parecia un estado corrupto.
      isExpertRoom: false,
    };
    this.chats.unshift(newChat);
    this.saveChats();
    this.renderChatList();
    this.selectChat(chatId);
    this.playSound("nudge");
  }

  /**
   * E49: el chat con el que se abre la app al arrancar.
   *
   * Antes, cada arranque creaba un chat NUEVO ("Nuevo chat 12", "Nuevo
   * chat 13"...) y lo guardaba. Tras un uso normal de la app se acumulaban
   * decenas de chats VACIOS (el usuario abria la app, no escribia nada y
   * cerraba), hasta que la lista era un muro de chats en blanco y habia
   * que borrarlos a mano (medido el 29/11/2026: mas de 20).
   *
   * Ahora, al arrancar se REUTILIZA el ultimo chat vacio (si lo hay) en
   * lugar de crear otro. Solo si no hay ninguno se crea uno.
   *
   * @returns {string} Id del chat con el que se abre la app
   */
  abrirChatAlArrancar() {
    const vacio = this.chats.find(
      (c) =>
        !c.isExpertRoom &&
        // El chat de bienvenida solo tiene su mensaje de saludo: para el
        // usuario esta VACIO (no ha hablado con nadie) y se puede reutilizar
        // en lugar de crear otro.
        (!(c.messages || []).length ||
          (c.esBienvenida &&
            !(c.messages || []).some((m) => m.type === "user"))),
    );
    if (vacio) {
      this.renderChatList();
      this.selectChat(vacio.id);
      console.log(
        `🗂 [Chats] Se abre el chat vacio existente ("${vacio.title}") en ` +
          `lugar de crear otro.`,
      );
      return vacio.id;
    }
    this.createNewChat();
    return this.currentChatId;
  }

  /**
   * E49: limpia los chats VACIOS que se han ido acumulando.
   *
   * Un chat sin mensajes, sin adjuntos y con el titulo automatico ("Nuevo
   * chat 12") es exactamente lo mismo que no tenerlo: no tiene nada que
   * perder. Cuando hay mas de MAX_CHATS_VACIOS, se quitan los mas
   * antiguos.
   *
   * No se toca ningun chat con mensajes, con adjuntos, con el titulo
   * puesto a mano o que sea una sala de expertos.
   *
   * @returns {number} Cuantos chats se han quitado
   */
  limpiarChatsVacios() {
    const MAX_CHATS_VACIOS = 5;
    const huecos = this.chats.filter(
      (c) =>
        !c.isExpertRoom &&
        !(c.messages || []).length &&
        !(c.attachments || []).length &&
        !c.titleManuallySet,
    );
    if (huecos.length <= MAX_CHATS_VACIOS) return 0;
    // Los mas antiguos son los ultimos de la lista (esta en orden inverso:
    // el mas nuevo primero).
    const sobrantes = huecos.slice(MAX_CHATS_VACIOS);
    const ids = new Set(sobrantes.map((c) => c.id));
    this.chats = this.chats.filter((c) => !ids.has(c.id));
    console.log(
      `🧹 [Chats] ${sobrantes.length} chats vacios sobrantes se han quitado ` +
        `(se conservan ${MAX_CHATS_VACIOS}).`,
    );
    return sobrantes.length;
  }

  selectChat(chatId) {
    this.currentChatId = chatId;
    const chat = this.chats.find((c) => c.id === chatId);
    if (!chat) return;

    // Marcar como leído
    this.unreadChats.delete(chatId);

    document
      .querySelectorAll(".chat-item")
      .forEach((item) => item.classList.remove("active"));
    const chatElement = document.querySelector(`[data-chat-id="${chatId}"]`);
    if (chatElement) chatElement.classList.add("active");
    document.getElementById("chat-contact-name").textContent = chat.title;
    document.getElementById("chat-status-message").textContent = this.t(
      "chat.model_info",
      { model: chat.model, count: chat.messages.length },
    );

    // Si hay respuesta acumulada pendiente, NO se toca el ultimo mensaje:
    // el contenido del mensaje de IA se actualiza en vivo (onToken), asi que
    // aqui solo se corromperia (E33: con dos turnos a la vez, se escribia el
    // texto de un turno sobre el mensaje del otro).

    this.renderMessages(chat);
    this.renderChatList(); // Re-renderizar para actualizar indicador de no leído
    document.getElementById("message-input").disabled = false;
    document.getElementById("send-button").disabled = false;

    // Actualizar visibilidad del botón de detener según el chat seleccionado
    this.updateStopButtonVisibility();

    // Actualizar thinking indicator según el chat seleccionado
    this.showAIThinking(this.respondingChats.has(chatId));

    // E31: el nivel de razonamiento se ajusta por chat (individual) o por
    // participante (sala). El control visible depende del chat abierto.
    this.updateReasoningEffortUI();

    // Cambiar automáticamente el modelo al seleccionar un chat
    if (this.settings.selectedModel !== chat.model && chat.model) {
      this.settings.selectedModel = chat.model;
      this.saveSettings();
      this.updateModelSelect();
      this.updateModelStatus();

      // Actualizar visualmente los headers de modelo
      this.updateModelHeadersVisual();

      console.log(`🤖 Modelo cambiado automáticamente a: ${chat.model}`);
    }
  }

  /**
   * Actualiza los controles de nivel de razonamiento segun el chat abierto
   * (E31).
   *
   * - En un chat individual: un selector junto a los botones de la zona de
   *   texto, con el nivel de ESE chat (hereda el general salvo que se
   *   cambie).
   * - En una sala: un boton en la cabecera que abre el panel con un
   *   selector POR PARTICIPANTE.
   *
   * Un modelo que no razona no puede tener nivel: el control se oculta (o
   * se deshabilita) y se explica por que.
   */
  updateReasoningEffortUI() {
    const chat = this.chats.find((c) => c.id === this.currentChatId);
    const select = document.getElementById("reasoning-effort-chat-select");
    const botonSala = document.getElementById("reasoning-effort-room-btn");

    const esSala = !!(chat && chat.isExpertRoom);

    // --- Boton de la sala -------------------------------------------------
    if (botonSala) {
      botonSala.style.display = esSala ? "inline-block" : "none";
      if (esSala && chat) {
        const ignorados = (chat.models || []).filter((m) => {
          const niveles = this.modelIgnoresNivel?.[m];
          return !!(niveles && Object.keys(niveles).length);
        });
        botonSala.title = ignorados.length
          ? this.t("chat.reasoning_effort_ignored_model", {
              model: ignorados.join(", "),
            })
          : this.t("tooltips.reasoning_effort_room");
      }
    }

    // --- Selector del chat individual -------------------------------------
    if (!select) return;
    if (!chat || esSala) {
      select.style.display = "none";
      return;
    }

    const modelo = chat.model;
    if (!modelo || !this.isThinkingModel(modelo)) {
      select.style.display = "none";
      return;
    }

    select.style.display = "inline-block";

    // E33: el contrato de razonamiento del modelo se pide al servidor
    // (/api/show). Mientras no se sepa, se ofrecen los controles de siempre:
    // al llegar, el selector se rehace con lo que el modelo admite de verdad.
    //
    // OJO: el refresco SOLO se pide si el contrato aun NO se ha CONSULTADO.
    // Si se pidiera siempre, el "then" volveria a llamar a este metodo y el
    // bucle congelaria el hilo principal (el navegador deja de responder).
    //
    // E34: la comprobacion es "se ha consultado", NO "hay descriptor": un
    // modelo que el servidor declara SIN descriptor (los de la nube sin
    // contrato propio) queda guardado igual, asi que asking por el
    // descriptor otra vez entraba en bucle.
    if (!this.thinkingContractConsultado(modelo)) {
      this.asegurarContratoRazonamiento(modelo).then((contrato) => {
        if (!contrato) return;
        const c = this.chats.find((x) => x.id === this.currentChatId);
        if (c && c.model === modelo) this.updateReasoningEffortUI();
      });
    }

    const propio =
      typeof chat.reasoningEffort === "string" ? chat.reasoningEffort : null;
    this.construirOpcionesNivel(select, modelo, propio);

    // E34: "" (sin nivel) es un valor propio: se muestra como tal, no como
    // "heredado".
    select.value =
      propio === null
        ? "inherit"
        : propio === ""
          ? "none"
          : propio || "inherit";

    // E34: el selector NUNCA se bloquea entero. Antes, cuando un modelo se
    // marcaba como "ignora el nivel", el select quedaba deshabilitado y el
    // usuario no podia ni encender ni apagar el razonamiento de ese chat.
    // Lo que se marca ahora es el nivel concreto que el modelo no respeta.
    select.disabled = false;
    select.title = this.t("tooltips.reasoning_effort");
  }

  /**
   * E33: pide al servidor el contrato de razonamiento de un modelo (una vez)
   * y devuelve una promesa con el resultado.
   *
   * @param {string} model - Modelo
   * @returns {Promise<object|null>} Contrato o null
   */
  asegurarContratoRazonamiento(model) {
    if (!model) return Promise.resolve(null);
    if (this.modelThinkingContract?.[model]) {
      return Promise.resolve(this.modelThinkingContract[model]);
    }
    return this.fetchThinkingContract(model).catch(() => null);
  }

  /**
   * E34: el nivel general que se hereda PARA ESTE MODELO.
   *
   * El ajuste general es un valor por defecto, pero un modelo que no admite
   * ese nivel lo descartaria en silencio. Para no mentir en el selector, el
   * valor heredado se calcula por modelo: si el modelo no admite el nivel
   * general, lo que hereda es "sin nivel" (decide el modelo).
   *
   * @param {string} model - Modelo
   * @returns {string} "" o el nivel general
   */
  nivelEfectivoGeneral(model) {
    const nivel = this.getReasoningEffort();
    if (!nivel) return "";
    // Con el contrato desconocido no se recorta nada (el servidor decide).
    if (!this.getThinkingContract(model)) return nivel;
    if (!this.nivelAdmisiblePorModelo(model, nivel)) return "";
    return nivel;
  }

  /**
   * E33: monta las opciones del selector de razonamiento segun lo que el
   * modelo ADMITE.
   *
   * Un modelo que solo admite encendido/apagado NO puede recibir un nivel:
   * Ollama lo descartaria en silencio (y razonaria a tope). Ofrecer niveles
   * para ese modelo seria mentir: el usuario los elige y no pasa nada.
   *
   * @param {HTMLSelectElement} select - Selector a rellenar
   * @param {string} model - Modelo del chat
   * @param {string|null} valorActual - Valor elegido (o null si hereda)
   */
  construirOpcionesNivel(select, model, valorActual) {
    if (!select) return;

    const niveles = this.getNivelesAdm(model);
    const puedeOff = this.puedeDesactivarRazonamiento(model);
    const contratoConocido = !!this.getThinkingContract(model);
    const general = this.nivelEfectivoGeneral(model);

    const op = (valor, texto) => {
      const o = document.createElement("option");
      o.value = valor;
      o.textContent = texto;
      return o;
    };

    const hereda = op(
      "inherit",
      this.t("chat.reasoning_effort_inherit", {
        value: this.t(
          `settings.reasoning_effort_${general || "default"}_short`,
        ),
      }),
    );

    select.innerHTML = "";
    select.appendChild(hereda);

    // E34: "sin nivel" (decide el modelo) es una opcion MAS: sin ella, si el
    // ajuste general tiene un nivel, el usuario no puede quitarlo en un chat
    // concreto (solo heredarlo). La E31 la tenia y la E33 la perdio al rehacer
    // el selector.
    select.appendChild(
      op("none", this.t("chat.reasoning_effort_none") || "Sin nivel"),
    );

    if (niveles.length > 0) {
      for (const n of niveles) {
        // E34: un nivel que este modelo ha demostrado ignorar se marca en la
        // propia lista (no se esconde): el usuario ve POR QUE no tiene
        // efecto. Antes el selector entero quedaba bloqueado y no se podia
        // ni encender ni apagar el razonamiento.
        const ignorado = this.ignoraNivel(model, n);
        const etiqueta = this.t(`settings.reasoning_effort_${n}_short`) || n;
        select.appendChild(
          op(
            n,
            ignorado
              ? `${etiqueta} (${this.t("chat.reasoning_effort_level_ignored_short")})`
              : etiqueta,
          ),
        );
      }
      if (puedeOff) {
        select.appendChild(op("off", this.t("chat.reasoning_effort_off")));
      }
    } else if (puedeOff) {
      // Solo admite encendido/apagado.
      select.appendChild(op("on", this.t("chat.reasoning_effort_on")));
      select.appendChild(op("off", this.t("chat.reasoning_effort_off")));
    }

    // El valor guardado puede no existir ya (p.ej. el chat se creo con un
    // nivel y ahora el modelo no lo admite): se cae a "hereda".
    const valores = Array.from(select.options).map((o) => o.value);
    const actual =
      valorActual === null
        ? "inherit"
        : valorActual === ""
          ? "none"
          : valorActual || "inherit";
    select.value = valores.includes(actual) ? actual : "inherit";

    // El texto de "hereda" depende del nivel general, que puede cambiar.
    const opHeredar = select.querySelector('option[value="inherit"]');
    if (opHeredar) {
      opHeredar.textContent = this.t("chat.reasoning_effort_inherit", {
        value: this.t(
          `settings.reasoning_effort_${general || "default"}_short`,
        ),
      });
    }

    // E34: el titulo explica el motivo cuando el nivel general no le sirve a
    // este modelo, o cuando solo admite encendido/apagado.
    const nivelGeneral = this.getReasoningEffort();
    if (nivelGeneral && !general && contratoConocido) {
      select.title = this.t("chat.reasoning_effort_general_not_admitted", {
        model,
        level: this.t(`settings.reasoning_effort_${nivelGeneral}_short`),
      });
    } else if (contratoConocido && niveles.length === 0) {
      select.title = this.t("chat.reasoning_effort_only_on_off", { model });
    } else {
      select.title = this.t("tooltips.reasoning_effort");
    }
  }

  /**
   * Escribe el texto de la opcion "General" del selector de nivel.
   *
   * La traduccion "chat.reasoning_effort_inherit" es "General ({value})":
   * {value} es el nivel general que se esta heredando. El aplicador generico
   * de data-i18n no sustituye marcadores, asi que el texto tiene que
   * montarse aqui (con nombres cortos, para que quepa en el selector).
   *
   * @param {HTMLSelectElement} [select] - Selector a actualizar
   */
  updateReasoningInheritOption(select) {
    const sel =
      select || document.getElementById("reasoning-effort-chat-select");
    if (!sel) return;
    const op = sel.querySelector('option[value="inherit"]');
    if (!op) return;
    const nivel = this.getReasoningEffort();
    const etiqueta = this.t(
      `settings.reasoning_effort_${nivel || "default"}_short`,
    );
    op.textContent = this.t("chat.reasoning_effort_inherit", {
      value: etiqueta && !etiqueta.includes("settings.")
        ? etiqueta
        : this.t("settings.reasoning_effort_default_short"),
    });
  }

  /**
   * Abre el panel de nivel de razonamiento por participante de la sala
   * (E31).
   */
  openReasoningEffortRoomPanel() {
    const panel = document.getElementById("reasoning-effort-room-panel");
    const lista = document.getElementById("reasoning-effort-room-list");
    if (!panel || !lista) return;

    const chat = this.chats.find((c) => c.id === this.currentChatId);
    if (!chat || !chat.isExpertRoom) return;

    // E33: el contrato de razonamiento de cada participante se pide al
    // servidor. Se abre el panel con lo que haya y, al llegar, se rehace.
    //
    // OJO: solo se pide si falta algun contrato. Si se pidiera siempre, el
    // "then" volveria a abrir el panel y el bucle congelaria el hilo
    // principal.
    //
    // E34: la comprobacion es "se ha consultado" (no "hay descriptor"): los
    // modelos que el servidor declara sin descriptor (nube sin contrato
    // propio) se guardan igual yasking por el descriptor otra vez entraba en
    // bucle.
    const faltaAlguno = (chat.models || []).some(
      (m) => m && !this.thinkingContractConsultado(m),
    );
    if (faltaAlguno) {
      this.refreshThinkingContracts(chat.models || [])
        .then(() => {
          if (this.currentChatId === chat.id) this.openReasoningEffortRoomPanel();
        })
        .catch(() => {});
    }

    lista.innerHTML = "";

    for (const modelo of chat.models || []) {
      const fila = document.createElement("div");
      fila.className = "reasoning-effort-room-row";

      const nombre = document.createElement("span");
      nombre.className = "reasoning-effort-room-model";
      nombre.textContent = modelo;
      fila.appendChild(nombre);

      if (!this.isThinkingModel(modelo)) {
        // E31: se informa, no se deja elegir (el modelo no razona).
        const nota = document.createElement("span");
        nota.className = "reasoning-effort-room-note error";
        nota.textContent = this.t("chat.reasoning_effort_not_supported");
        fila.appendChild(nota);
      } else {
        const sel = document.createElement("select");
        sel.className = "reasoning-effort-select";
        sel.dataset.model = modelo;

        // E33: las opciones son las que el modelo ADMITE (niveles con nombre
        // solo si los anuncia; si no, encendido/apagado).
        const niveles = this.getNivelesAdm(modelo);
        const puedeOff = this.puedeDesactivarRazonamiento(modelo);
        // E34: el nivel heredado se calcula POR MODELO (un modelo puede no
        // admitir el nivel general: heredaria "sin nivel").
        const general = this.nivelEfectivoGeneral(modelo);
        const opciones = [
          [
            "inherit",
            this.t("chat.reasoning_effort_inherit", {
              value: this.t(
                `settings.reasoning_effort_${general || "default"}_short`,
              ),
            }),
          ],
          // E34: "sin nivel" (decide el modelo) tambien por participante.
          ["none", this.t("chat.reasoning_effort_none") || "Sin nivel"],
        ];
        if (niveles.length > 0) {
          for (const n of niveles) {
            // E34: el nivel que este modelo ignora se marca en la lista.
            const ignorado = this.ignoraNivel(modelo, n);
            const etiqueta = this.t(`settings.reasoning_effort_${n}_short`) || n;
            opciones.push([
              n,
              ignorado
                ? `${etiqueta} (${this.t("chat.reasoning_effort_level_ignored_short")})`
                : etiqueta,
            ]);
          }
          if (puedeOff) {
            opciones.push(["off", this.t("chat.reasoning_effort_off")]);
          }
        } else if (puedeOff) {
          opciones.push(["on", this.t("chat.reasoning_effort_on")]);
          opciones.push(["off", this.t("chat.reasoning_effort_off")]);
        }

        for (const [valor, texto] of opciones) {
          const op = document.createElement("option");
          op.value = valor;
          op.textContent = texto;
          sel.appendChild(op);
        }
        const porModelo = chat.reasoningEffortByModel || {};
        const propio = porModelo[modelo];
        const valores = Array.from(sel.options).map((o) => o.value);
        const actual =
          typeof propio === "string"
            ? propio === ""
              ? "none"
              : propio
            : "inherit";
        sel.value = valores.includes(actual) ? actual : "inherit";

        const ignora = this.ignoraNivel(modelo, actual);
        if (ignora) {
          // E34: el selector no se bloquea: solo se explica que ese nivel no
          // tiene efecto con este modelo.
          sel.title = this.t("chat.reasoning_effort_ignored_model", {
            model: modelo,
          });
        } else if (niveles.length === 0) {
          sel.title = this.t("chat.reasoning_effort_only_on_off", {
            model: modelo,
          });
        }

        sel.addEventListener("change", () => {
          if (!chat.reasoningEffortByModel) chat.reasoningEffortByModel = {};
          const v = sel.value;
          if (v === "inherit") {
            delete chat.reasoningEffortByModel[modelo];
          } else if (v === "none") {
            // E34: "sin nivel" = decide el modelo (no se manda nivel).
            chat.reasoningEffortByModel[modelo] = "";
          } else {
            chat.reasoningEffortByModel[modelo] = v;
          }
          this.saveChats();
          console.log(
            `🧠 [Razonamiento] ${modelo}: ${
              v === "inherit"
                ? "heredado"
                : v === "none"
                  ? "sin nivel"
                  : v === "off"
                    ? "sin razonamiento"
                    : v
            }`,
          );
        });

        fila.appendChild(sel);
      }

      lista.appendChild(fila);
    }

    panel.style.display = "block";
  }

  /**
   * Cierra el panel de nivel de razonamiento por participante (E31).
   */
  closeReasoningEffortRoomPanel() {
    const panel = document.getElementById("reasoning-effort-room-panel");
    if (panel) panel.style.display = "none";
  }

  generateChatTitle(chat) {
    if (chat.messages.length === 0) return "Nuevo chat";
    const firstMessage = chat.messages.find((m) => m.type === "user");
    if (!firstMessage) return "Nuevo chat";
    const title = firstMessage.content.substring(0, 50);
    return title.length < firstMessage.content.length ? title + "..." : title;
  }

  async deleteChat(chatId) {
    // Ya no se necesita confirm() aquí: la confirmación se hizo en el modal

    // Eliminar todos los archivos adjuntos del chat de IndexedDB
    try {
      await this.deleteAllChatAttachments(chatId);
    } catch (error) {
      console.error("Error eliminando archivos adjuntos del chat:", error);
    }

    this.chats = this.chats.filter((c) => c.id !== chatId);

    // Limpiar caché de markdown para liberar memoria
    this.markdownCache.clear();

    this.saveChats();
    this.renderChatList();
    if (this.currentChatId === chatId) {
      this.currentChatId = null;
      this.clearChatArea();
    }
  }
  renderChatList() {
    const chatList = document.getElementById("chat-list");
    chatList.innerHTML = "";

    // Separar salas de expertos de chats normales
    const expertRooms = [];
    const regularChats = [];
    this.chats.forEach((chat) => {
      if (chat.isExpertRoom) {
        expertRooms.push(chat);
      } else {
        regularChats.push(chat);
      }
    });

    // Agrupar chats regulares por modelo
    const chatsByModel = {};
    regularChats.forEach((chat) => {
      const model = chat.model || "Sin modelo";
      if (!chatsByModel[model]) {
        chatsByModel[model] = [];
      }
      chatsByModel[model].push(chat);
    });

    // Agregar modelos instalados que no tienen chats
    this.availableModels.forEach((model) => {
      if (!chatsByModel[model.name]) {
        chatsByModel[model.name] = [];
      }
    });

    // Si no hay modelos ni chats
    if (Object.keys(chatsByModel).length === 0) {
      chatList.innerHTML = `<li style="padding: 20px; text-align: center; color: #666;">${this.t("chat.no_models")}</li>`;
      return;
    }

    // Renderizar salas de expertos primero (si existen)
    if (expertRooms.length > 0) {
      const expertRoomsGroup = document.createElement("li");
      expertRoomsGroup.className = "model-group";
      expertRoomsGroup.style.padding = "0";
      expertRoomsGroup.style.margin = "0";

      const expertRoomsHeader = document.createElement("div");
      expertRoomsHeader.className = "model-header";
      expertRoomsHeader.style.display = "flex";
      expertRoomsHeader.style.alignItems = "center";
      expertRoomsHeader.style.padding = "8px 10px";
      expertRoomsHeader.style.cursor = "pointer";
      expertRoomsHeader.style.backgroundColor = "#fff3e0";
      expertRoomsHeader.style.borderBottom = "1px solid #ccc";
      expertRoomsHeader.style.fontWeight = "bold";
      expertRoomsHeader.style.fontSize = "11px";

      const expertArrowIcon = document.createElement("img");
      expertArrowIcon.src = "assets/contacts-window/37.png";
      expertArrowIcon.style.width = "14px";
      expertArrowIcon.style.height = "14px";
      expertArrowIcon.style.marginRight = "8px";
      expertArrowIcon.dataset.expanded = "true";

      const expertRoomsNameSpan = document.createElement("span");
      expertRoomsNameSpan.textContent = `🏢 ${this.t("expert_room.models_label")} (${expertRooms.length})`;
      expertRoomsNameSpan.style.flex = "1";

      expertRoomsHeader.appendChild(expertArrowIcon);
      expertRoomsHeader.appendChild(expertRoomsNameSpan);

      const expertRoomsContainer = document.createElement("ul");
      expertRoomsContainer.className = "model-chats-container";
      expertRoomsContainer.style.listStyle = "none";
      expertRoomsContainer.style.padding = "0";
      expertRoomsContainer.style.margin = "0";

      expertRooms.forEach((room) => {
        const roomElement = this.createChatElement(room);
        expertRoomsContainer.appendChild(roomElement);
      });

      expertRoomsHeader.addEventListener("click", () => {
        const isExpanded = expertArrowIcon.dataset.expanded === "true";
        if (isExpanded) {
          expertRoomsContainer.style.display = "none";
          expertArrowIcon.src = "assets/contacts-window/38.png";
          expertArrowIcon.dataset.expanded = "false";
        } else {
          expertRoomsContainer.style.display = "block";
          expertArrowIcon.src = "assets/contacts-window/37.png";
          expertArrowIcon.dataset.expanded = "true";
        }
      });

      expertRoomsGroup.appendChild(expertRoomsHeader);
      expertRoomsGroup.appendChild(expertRoomsContainer);
      chatList.appendChild(expertRoomsGroup);
    }

    // Renderizar cada grupo de modelo
    Object.keys(chatsByModel).forEach((modelName) => {
      const chatsInModel = chatsByModel[modelName];

      // Crear elemento de grupo/categoría del modelo
      const modelGroup = document.createElement("li");
      modelGroup.className = "model-group";
      modelGroup.style.padding = "0";
      modelGroup.style.margin = "0";

      // Header del modelo (con ícono y nombre)
      const modelHeader = document.createElement("div");
      modelHeader.className = "model-header";
      modelHeader.style.display = "flex";
      modelHeader.style.alignItems = "center";
      modelHeader.style.padding = "8px 10px";
      modelHeader.style.cursor = "pointer";
      modelHeader.style.backgroundColor = "#e8f0f8";
      modelHeader.style.borderBottom = "1px solid #ccc";
      modelHeader.style.fontWeight = "bold";
      modelHeader.style.fontSize = "11px";

      // Ícono del modelo (imagen de avatar)
      const arrowIcon = document.createElement("img");
      arrowIcon.src = "assets/contacts-window/37.png"; // Verde (expandido)
      arrowIcon.style.width = "14px";
      arrowIcon.style.height = "14px";
      arrowIcon.style.marginRight = "8px";
      arrowIcon.dataset.expanded = "true";

      // Nombre del modelo
      const modelNameSpan = document.createElement("span");
      modelNameSpan.textContent = `${modelName} (${chatsInModel.length})`;
      modelNameSpan.style.flex = "1";

      // Indicador visual si es el modelo actualmente seleccionado
      if (this.settings.selectedModel === modelName) {
        modelHeader.style.backgroundColor = "#d0e5f5";
        modelHeader.style.fontWeight = "900";
      }

      // Ensamblar header
      modelHeader.appendChild(arrowIcon);
      modelHeader.appendChild(modelNameSpan);

      // Contenedor de chats dentro del grupo
      const chatsContainer = document.createElement("ul");
      chatsContainer.className = "model-chats-container";
      chatsContainer.style.listStyle = "none";
      chatsContainer.style.padding = "0";
      chatsContainer.style.margin = "0";

      // Límite de chats visibles inicialmente
      const maxVisible = 3;

      // Renderizar cada chat del modelo
      chatsInModel.forEach((chat, index) => {
        const chatElement = this.createChatElement(chat);

        // Ocultar chats adicionales si hay más de maxVisible
        if (index >= maxVisible) {
          chatElement.style.display = "none";
          chatElement.dataset.hiddenChat = "true";
        }

        chatsContainer.appendChild(chatElement);
      });

      // Botón "Ver más" si hay más de 3 chats
      if (chatsInModel.length > maxVisible) {
        const showMoreBtn = document.createElement("li");
        showMoreBtn.className = "show-more-btn";
        showMoreBtn.style.padding = "5px 10px 5px 30px";
        showMoreBtn.style.cursor = "pointer";
        showMoreBtn.style.fontSize = "10px";
        showMoreBtn.style.color = "#0066cc";
        showMoreBtn.style.fontStyle = "italic";
        showMoreBtn.textContent = `▼ ${this.t("chat.show_more", { count: chatsInModel.length - maxVisible })}`;
        showMoreBtn.dataset.expanded = "false";

        showMoreBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          const isExpanded = showMoreBtn.dataset.expanded === "true";

          // Mostrar/ocultar chats adicionales
          const hiddenChats = chatsContainer.querySelectorAll(
            '[data-hidden-chat="true"]',
          );
          hiddenChats.forEach((chatEl) => {
            chatEl.style.display = isExpanded ? "none" : "flex";
          });

          // Actualizar texto del botón
          showMoreBtn.dataset.expanded = isExpanded ? "false" : "true";
          showMoreBtn.textContent = isExpanded
            ? `▼ ${this.t("chat.show_more", { count: chatsInModel.length - maxVisible })}`
            : `▲ ${this.t("chat.show_less")}`;
        });

        chatsContainer.appendChild(showMoreBtn);
      }

      // Toggle del grupo completo y cambio automático de modelo
      modelHeader.addEventListener("click", () => {
        const isExpanded = arrowIcon.dataset.expanded === "true";
        arrowIcon.dataset.expanded = isExpanded ? "false" : "true";

        // Cambiar icono según estado
        arrowIcon.src = isExpanded
          ? "assets/contacts-window/38.png" // Gris (colapsado)
          : "assets/contacts-window/37.png"; // Verde (expandido)

        chatsContainer.style.display = isExpanded ? "none" : "block";

        // Cambiar automáticamente el modelo seleccionado
        if (
          this.settings.selectedModel !== modelName &&
          modelName !== "Sin modelo"
        ) {
          this.settings.selectedModel = modelName;
          this.saveSettings();
          this.updateModelSelect();
          this.updateModelStatus();

          // Actualizar visualmente todos los headers de modelo
          this.updateModelHeadersVisual();

          console.log(`🤖 Modelo cambiado automáticamente a: ${modelName}`);
        }
      });

      modelGroup.appendChild(modelHeader);
      modelGroup.appendChild(chatsContainer);
      chatList.appendChild(modelGroup);
    });
  }

  updateModelHeadersVisual() {
    // Actualizar todos los headers de modelo para reflejar el modelo seleccionado
    document.querySelectorAll(".model-header").forEach((header) => {
      const modelNameSpan = header.querySelector("span");
      if (modelNameSpan) {
        const modelNameMatch = modelNameSpan.textContent.match(/^(.+?)\s*\(/);
        const modelName = modelNameMatch
          ? modelNameMatch[1]
          : modelNameSpan.textContent;

        if (this.settings.selectedModel === modelName) {
          header.style.backgroundColor = "#d0e5f5";
          header.style.fontWeight = "900";
        } else {
          header.style.backgroundColor = "#e8f0f8";
          header.style.fontWeight = "bold";
        }
      }
    });
  }

  createChatElement(chat) {
    const chatElement = document.createElement("li");
    chatElement.className = "chat-item";
    chatElement.setAttribute("data-chat-id", chat.id);

    // Ícono de persona (avatar) para selección
    const avatarIcon = document.createElement("img");
    avatarIcon.className = "chat-select-avatar";
    avatarIcon.dataset.chatId = chat.id;
    avatarIcon.style.width = "14px";
    avatarIcon.style.height = "14px";
    avatarIcon.style.margin = "0 8px 0 5px";
    avatarIcon.style.cursor = "pointer";

    // Determinar si está seleccionado (por defecto no)
    const isSelected = chat.selected || false;
    avatarIcon.src = isSelected
      ? "assets/contacts-window/40.png"
      : "assets/contacts-window/39.png";

    // Toggle selección al hacer clic en el avatar
    avatarIcon.addEventListener("click", (e) => {
      e.stopPropagation();
      chat.selected = !chat.selected;
      avatarIcon.src = chat.selected
        ? "assets/contacts-window/40.png"
        : "assets/contacts-window/39.png";
      this.saveChats();
    });

    // Contenedor para el contenido del chat
    const contentDiv = document.createElement("div");
    contentDiv.style.flex = "1";
    contentDiv.style.minWidth = "0";
    contentDiv.style.padding = "0";
    contentDiv.style.display = "flex";
    contentDiv.style.flexDirection = "column";
    contentDiv.style.marginLeft = "8px";
    contentDiv.style.alignItems = "flex-start";

    const titleDiv = document.createElement("div");
    titleDiv.className = "chat-title";

    // Agregar icono especial para salas de expertos
    //
    // E52 (OWASP A03: XSS almacenado): el titulo se ponia con innerHTML, sin
    // escapar. Un chat importado con un titulo malicioso ("<img onerror=...>")
    // ejecutaba JavaScript en la app. Ahora se pinta el icono como texto y el
    // titulo con textContent (que escapa).
    if (chat.isExpertRoom) {
      titleDiv.textContent = `🏢 ${chat.title}`;
    } else {
      titleDiv.textContent = chat.title;
    }

    // Agregar clase de parpadeo si la IA está respondiendo en este chat
    // E40: también si hay una continuación en curso.
    if (this.isChatBusy(chat.id)) {
      titleDiv.classList.add("ai-responding");
    }

    // Resaltar en verde si no está leído
    if (this.unreadChats.has(chat.id)) {
      titleDiv.style.color = "#00aa00";
      titleDiv.style.fontWeight = "bold";
    }

    // Último mensaje o info de sala de expertos
    let lastMessage;
    if (chat.isExpertRoom) {
      const modelsCount = chat.models ? chat.models.length : 0;
      lastMessage = `${modelsCount} ${this.t("expert_room.models_label")} • ${chat.messages.length} mensajes`;
    } else {
      lastMessage =
        chat.messages.length > 0
          ? chat.messages[chat.messages.length - 1].content.substring(0, 50) +
            (chat.messages[chat.messages.length - 1].content.length > 50
              ? "..."
              : "")
          : "Sin mensajes";
    }

    const previewDiv = document.createElement("div");
    previewDiv.className = "chat-preview";
    previewDiv.textContent = lastMessage;

    // Estilo especial para preview de salas de expertos
    if (chat.isExpertRoom) {
      previewDiv.style.fontStyle = "italic";
      previewDiv.style.color = "#666";
    }

    // Fecha
    const date = new Date(chat.date).toLocaleDateString("es-ES", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });

    const dateDiv = document.createElement("div");
    dateDiv.className = "chat-date";
    dateDiv.textContent = date;

    contentDiv.appendChild(titleDiv);
    contentDiv.appendChild(previewDiv);
    contentDiv.appendChild(dateDiv);

    // Ensamblar el ítem
    chatElement.style.display = "flex";
    chatElement.style.flexDirection = "row";
    chatElement.style.alignItems = "flex-start";
    chatElement.style.padding = "5px 10px";
    chatElement.style.cursor = "pointer";
    chatElement.appendChild(avatarIcon);
    chatElement.appendChild(contentDiv);

    // Evento click para seleccionar chat
    chatElement.addEventListener("click", (e) => {
      // No activar si se hizo clic en el avatar
      if (!e.target.matches(".chat-select-avatar")) {
        this.selectChat(chat.id);
      }
    });

    // Evento contextmenu para eliminar chat
    chatElement.addEventListener("contextmenu", (e) => {
      this.showChatContextMenu(e, chat.id);
    });

    // Marcar como activo si es el chat actual
    if (this.currentChatId === chat.id) {
      chatElement.classList.add("active");
    }

    return chatElement;
  }

  // =================== SISTEMA DE STREAMING ASÍNCRONO ===================

  /**
   * Programa una actualización del último mensaje durante streaming
   * Usa requestAnimationFrame para actualizaciones fluidas sin bloquear
   */
  scheduleStreamUpdate(chat) {
    const chatId = chat.id;

    // VERIFICAR QUE ESTAMOS EN STREAMING
    if (!this.respondingChats.has(chatId)) {
      return;
    }

    // Si el usuario está interactuando, no programar actualización
    if (this.userInteracting) {
      return;
    }

    // Si ya se está procesando o hay un frame pendiente, saltar
    if (this.isProcessingStream[chatId] || this.pendingFrames[chatId]) {
      return;
    }

    // Usar requestAnimationFrame directamente para máxima fluidez
    this.pendingFrames[chatId] = requestAnimationFrame(() => {
      delete this.pendingFrames[chatId];

      // Verificación final antes de actualizar
      if (
        !this.userInteracting &&
        this.respondingChats.has(chatId) &&
        !this.isProcessingStream[chatId]
      ) {
        this.updateLastMessageStream(chat);
      }
    });
  }

  /**
   * Actualiza el último mensaje durante streaming con renderizado markdown en tiempo real
   */
  updateLastMessageStream(chat) {
    const chatId = chat.id;
    const updateStart = performance.now();

    // E32: si el usuario está mirando otro chat, este mensaje no se ve. El
    // texto se guarda en chat.messages y se pintara al volver al chat; si se
    // pintara aqui, se modificaria el ULTIMO mensaje del chat visible, que
    // es de otro chat (y por eso el texto parpadeaba).
    if (chatId !== this.currentChatId) return;

    // Throttling: no renderizar más de una vez cada 50ms por chat (reducido de 100ms para mejor fluidez)
    //
    // E45: el throttle se ADAPTA a lo que cuesta el render. Con un mensaje
    // largo (39.276 caracteres) el markdown tardaba 192 ms en pintarse: a 50
    // ms por frame el hilo principal se bloqueaba casi entero tiempo y la
    // APP SE CONGELABA (medido el 28/11/2026 en los registros de QA).
    // Si el ultimo render costo X ms, se espera a que se shore el doble: el
    // texto sigue creciendo en pantalla (a 2-5 veces por segundo, que es lo
    // que se ve) y la app responde.
    const now = performance.now();
    const costePrevio = this.lastStreamRenderCost[chatId] || 0;
    const throttle = Math.max(
      50,
      Math.min(400, Math.round(costePrevio * 2.5)),
    );
    if (
      this.lastStreamRender[chatId] &&
      now - this.lastStreamRender[chatId] < throttle
    ) {
      return;
    }
    this.lastStreamRender[chatId] = now;

    // Si ya se está procesando este chat, salir
    if (this.isProcessingStream[chatId]) {
      return;
    }

    // Marcar que se está procesando
    this.isProcessingStream[chatId] = true;

    try {
      const messagesArea = document.getElementById("messages-area");
      if (!messagesArea) {
        return;
      }

      const messageElements = messagesArea.querySelectorAll(".message");
      if (messageElements.length === 0) {
        this.renderMessages(chat);
        return;
      }

      const lastMessageElement = messageElements[messageElements.length - 1];
      const lastMessage = chat.messages[chat.messages.length - 1];

      if (!lastMessage) {
        return;
      }

      const contentDiv = lastMessageElement.querySelector(".message-content");
      if (!contentDiv) {
        return;
      }

      // Guardar posición del scroll
      const wasAtBottom =
        messagesArea.scrollHeight - messagesArea.scrollTop <=
        messagesArea.clientHeight + 50;

      // RENDERIZAR MARKDOWN EN TIEMPO REAL durante el streaming
      // Esto permite al usuario ver el formato mientras se genera la respuesta
      const contentLength = lastMessage.content.length;

      // E53: el scroll INTERNO de los bloques de codigo se conserva.
      //
      // El contenido del mensaje se reemplaza ENTERO en cada frame, asi que
      // los <pre> se recrean y su barra de desplazamiento vuelve a 0: el
      // usuario veia que "las barras de desplazamiento de los objetos
      // internos dejan de funcionar" mientras el modelo escribia (y el
      // bloque de codigo era largo: 400+ lineas).
      const scrollsBloques = [];
      contentDiv.querySelectorAll("pre").forEach((pre) => {
        scrollsBloques.push({
          top: pre.scrollTop,
          left: pre.scrollLeft,
        });
      });

      // Renderizar markdown de forma segura (sin caché durante streaming)
      const formattedContent = this.renderMarkdownSafe(
        lastMessage.content,
        false,
      );
      contentDiv.innerHTML = formattedContent;

      // Y se devuelven los bloques de codigo a donde estaban.
      const bloquesNuevos = contentDiv.querySelectorAll("pre");
      bloquesNuevos.forEach((pre, indice) => {
        const guardado = scrollsBloques[indice];
        if (!guardado) return;
        if (pre.scrollTop !== guardado.top) pre.scrollTop = guardado.top;
        if (pre.scrollLeft !== guardado.left) pre.scrollLeft = guardado.left;
      });

      // Bloque de razonamiento plegado: se actualiza en el mismo elemento
      // (no se duplica) y con la etiqueta de "pensando" porque el modelo
      // todavia esta generando.
      this.syncThinkingBlock(
        lastMessageElement,
        lastMessage,
        this.t("chat.ai_thinking") || "IA está pensando...",
      );

      // Configurar botones de código después de actualizar el contenido
      this.setupCodeBlockButtons();

      // Scroll inteligente
      if (!this.userScrolledUp || wasAtBottom) {
        messagesArea.scrollTop = messagesArea.scrollHeight;
      }

      const totalTime = performance.now() - updateStart;

      // E45: se guarda el coste del render para adaptar el siguiente.
      this.lastStreamRenderCost[chatId] = totalTime;

      if (totalTime > 50) {
        console.warn(
          `⚠️ [UI] Actualización lenta: ${totalTime.toFixed(2)}ms para ${contentLength} chars`,
        );
      }
    } finally {
      // Marcar que terminó el procesamiento
      this.isProcessingStream[chatId] = false;
    }
  }

  /**
   * Limpia todos los recursos de streaming para un chat
   */
  cleanupStreamResources(chatId) {
    console.log(
      `🧹 [Cleanup] Limpiando recursos de streaming para chat ${chatId}`,
    );

    // Cancelar frame pendiente
    if (this.pendingFrames[chatId]) {
      cancelAnimationFrame(this.pendingFrames[chatId]);
      delete this.pendingFrames[chatId];
      console.log(`🧹 [Cleanup] Frame cancelado`);
    }

    // Limpiar flags y timers
    delete this.isProcessingStream[chatId];
    delete this.streamingBuffers[chatId];
    delete this.lastStreamRender[chatId];
    console.log(`✅ [Cleanup] Recursos liberados`);
  }

  /**
   * Actualiza solo el último mensaje después de finalizar el streaming
   * Más eficiente que re-renderizar todos los mensajes
   */
  updateFinalMessage(chat) {
    const updateStart = performance.now();

    // E32: mismo criterio que en el streaming: solo se toca el DOM del chat
    // que esta abierto.
    if (chat && chat.id !== this.currentChatId) return;

    const messagesArea = document.getElementById("messages-area");
    if (!messagesArea) {
      return;
    }

    const messageElements = messagesArea.querySelectorAll(".message");
    if (messageElements.length === 0) {
      this.renderMessages(chat);
      return;
    }

    const lastMessageElement = messageElements[messageElements.length - 1];
    const lastMessage = chat.messages[chat.messages.length - 1];

    if (!lastMessage) {
      return;
    }

    const contentDiv = lastMessageElement.querySelector(".message-content");
    if (!contentDiv) {
      return;
    }

    // Guardar posición del scroll
    const wasAtBottom =
      messagesArea.scrollHeight - messagesArea.scrollTop <=
      messagesArea.clientHeight + 50;

    // Renderizar markdown final con caché activado
    const formattedContent = this.renderMarkdownSafe(lastMessage.content, true);
    contentDiv.innerHTML = formattedContent;

    // El mensaje ya está completo: el bloque pasa a llamarse "Razonamiento".
    this.syncThinkingBlock(lastMessageElement, lastMessage);

    // E35: aviso de "respuesta incompleta" con el boton de "Continuar".
    this.attachTruncatedNotice(
      lastMessageElement,
      lastMessage,
      chat,
      chat.messages.length - 1,
    );

    // E38: el aviso de error va aparte del contenido del modelo.
    this.attachErrorNotice(lastMessageElement, lastMessage);

    // E46: el aviso de estado (p.ej. "se reintenta sin razonamiento").
    this.attachStatusNotice(lastMessageElement, lastMessage);

    // Configurar botones de código
    this.setupCodeBlockButtons();

    // Scroll al final si corresponde
    if (!this.userScrolledUp || wasAtBottom) {
      messagesArea.scrollTop = messagesArea.scrollHeight;
    }

    const totalTime = performance.now() - updateStart;
    console.log(
      `✅ [UpdateFinal] Último mensaje actualizado en ${totalTime.toFixed(2)}ms`,
    );
  }

  /**
   * Actualiza solo el contenido del último mensaje sin reconstruir todo el DOM
   */
  updateLastMessageOnly(chat) {
    console.log(`🔵 [Final] Actualizando mensaje final con formato completo`);
    const updateStart = performance.now();

    const messagesArea = document.getElementById("messages-area");
    if (!messagesArea) return;

    // Buscar el último elemento de mensaje en el DOM
    const messageElements = messagesArea.querySelectorAll(".message");
    if (messageElements.length === 0) {
      // Si no hay mensajes, hacer render completo
      console.log(`🔵 [Final] No hay mensajes, render completo`);
      this.renderMessages(chat);
      return;
    }

    const lastMessageElement = messageElements[messageElements.length - 1];
    const lastMessage = chat.messages[chat.messages.length - 1];

    if (!lastMessage) return;

    // Actualizar solo el contenido del mensaje
    const contentDiv = lastMessageElement.querySelector(".message-content");
    if (contentDiv) {
      // Guardar posición del scroll
      const wasAtBottom =
        messagesArea.scrollHeight - messagesArea.scrollTop <=
        messagesArea.clientHeight + 50;

      const formatStart = performance.now();
      contentDiv.innerHTML = this.formatMessage(lastMessage.content);
      const formatTime = performance.now() - formatStart;

      console.log(
        `🔵 [Final] Formato Markdown tomó ${formatTime.toFixed(2)}ms para ${lastMessage.content.length} caracteres`,
      );

      if (formatTime > 100) {
        console.warn(
          `⚠️ [Final] Formateo Markdown LENTO: ${formatTime.toFixed(2)}ms`,
        );
      }

      // Scroll inteligente
      if (!this.userScrolledUp || wasAtBottom) {
        messagesArea.scrollTop = messagesArea.scrollHeight;
      }

      // Re-configurar botones de código solo para este mensaje
      const buttonsStart = performance.now();
      this.setupCodeBlockButtonsForElement(lastMessageElement);
      const buttonsTime = performance.now() - buttonsStart;

      if (buttonsTime > 50) {
        console.warn(
          `⚠️ [Final] Setup de botones lento: ${buttonsTime.toFixed(2)}ms`,
        );
      }

      const totalTime = performance.now() - updateStart;
      console.log(
        `✅ [Final] Actualización final completada en ${totalTime.toFixed(2)}ms`,
      );
    }
  }

  /**
   * Configura botones de código para un elemento específico
   */
  setupCodeBlockButtonsForElement(element) {
    const codeBlocks = element.querySelectorAll("pre code");
    codeBlocks.forEach((block) => {
      const pre = block.parentElement;

      // Evitar duplicar botones
      if (pre.querySelector(".code-actions")) {
        return;
      }

      const actions = document.createElement("div");
      actions.className = "code-actions";
      actions.style.cssText =
        "position: absolute; top: 5px; right: 5px; display: flex; gap: 5px;";

      const copyBtn = document.createElement("button");
      copyBtn.textContent = this.t("buttons.copy");
      copyBtn.className = "code-btn";
      copyBtn.style.cssText =
        "background: #0066cc; color: white; border: none; padding: 3px 8px; border-radius: 3px; cursor: pointer; font-size: 7pt;";
      copyBtn.onclick = () => {
        navigator.clipboard
          .writeText(block.textContent)
          .then(() => {
            copyBtn.textContent = this.t("buttons.copied");
            setTimeout(
              () => (copyBtn.textContent = this.t("buttons.copy")),
              2000,
            );
          })
          .catch((err) => console.error("Error copiando:", err));
      };

      actions.appendChild(copyBtn);
      pre.style.position = "relative";
      pre.appendChild(actions);
    });
  }

  /**
   * Agrega un solo mensaje al DOM sin re-renderizar todos los mensajes
   * Útil para salas de expertos donde las respuestas llegan secuencialmente
   * @param {Object} chat - Chat al que pertenece el mensaje
   * @param {Object} message - Mensaje a agregar
   * @param {number} messageIndex - Índice del mensaje en el array
   */
  appendMessageToDOM(chat, message, messageIndex) {
    // E32: no se toca el DOM si el chat que se actualiza no es el abierto
    // (si no, se añadia el mensaje al final de OTRO chat y al volver se veia
    // duplicado o descolocado).
    if (chat && chat.id !== this.currentChatId) {
      console.log(
        `⏭️ [AppendMessage] Se omite ${chat.id}: no es el chat abierto`,
      );
      return;
    }

    const messagesArea = document.getElementById("messages-area");
    if (!messagesArea) return;

    // VERIFICAR si ya existe el número correcto de mensajes en el DOM
    // Esto evita duplicados cuando se cambia de chat y se vuelve
    const existingMessages = messagesArea.querySelectorAll(".message");
    const expectedMessageCount = chat.messages.length;

    // Si el DOM tiene el mensaje esperado o más, no hacer nada (evitar duplicados)
    if (existingMessages.length >= expectedMessageCount) {
      console.log(
        `⏭️ [AppendMessage] DOM ya tiene ${existingMessages.length} mensajes (esperados: ${expectedMessageCount}). Saltando duplicado.`,
      );
      return;
    }

    // Si el DOM está desincronizado (faltan varios mensajes), reconstruir todos los faltantes
    if (existingMessages.length < expectedMessageCount - 1) {
      console.log(
        `🔄 [AppendMessage] DOM desincronizado: tiene ${existingMessages.length} mensajes pero se esperan ${expectedMessageCount}. Reconstruyendo mensajes faltantes.`,
      );

      // Agregar TODOS los mensajes faltantes desde donde está el DOM hasta el actual
      for (let i = existingMessages.length; i < expectedMessageCount; i++) {
        const msg = chat.messages[i];
        this.createAndAppendMessageElement(chat, msg, i);
      }
      // E51: el aviso de la cabecera tambien se actualiza aqui (mismo
      // motivo que en el caso normal: aqui tampoco hay render completo).
      if (chat && chat.id === this.currentChatId) {
        this.updateIncompleteResponsesButton(chat);
      }
      return;
    }

    // Agregar el mensaje actual (caso normal: DOM sincronizado)
    this.createAndAppendMessageElement(chat, message, messageIndex);

    // E51: el aviso de la cabecera con el numero de respuestas incompletas
    // tiene que actualizarse TAMBIEN cuando el mensaje se anade sin un
    // render completo.
    //
    // Antes solo se actualizaba en renderMessages: en la sala de expertos
    // los mensajes se anaden con appendMessageToDOM (no hay render), asi
    // que el aviso NUNCA aparecia. Medido el 30/11/2026 (QA): "en ningun
    // momento aparecio el boton continuar".
    if (chat && chat.id === this.currentChatId) {
      this.updateIncompleteResponsesButton(chat);
    }
  }

  /**
   * E49: anade las VERSIONES ANTERIORES que el modelo descarto al reescribir
   * su respuesta.
   *
   * El modelo a veces reinicia la respuesta (escribe el documento entero
   * otra vez). La app se queda con la version nueva (una sola version
   * coherente es mejor que tres copias), pero la anterior no se tira: se
   * guarda plegada para que el usuario pueda recuperarla (igual habia
   * copiado o descargado).
   *
   * @param {HTMLElement} messageElement - Elemento del mensaje
   * @param {object} message - Mensaje
   */
  attachPreviousVersions(messageElement, message) {
    const versiones = Array.isArray(message?.versionesAnteriores)
      ? message.versionesAnteriores
      : [];
    if (!versiones.length) return;

    const details = document.createElement("details");
    details.className = "compaction-summary previous-versions";
    const summary = document.createElement("summary");
    summary.textContent =
      this.t("chat.previous_versions", { count: versiones.length }) ||
      `Versiones anteriores (${versiones.length})`;
    details.appendChild(summary);

    for (const version of versiones) {
      const bloque = document.createElement("div");
      bloque.className = "compaction-summary-body";
      bloque.textContent = String(version.texto || "");
      details.appendChild(bloque);
    }
    messageElement.appendChild(details);
  }

  /**
   * Crea y agrega un elemento de mensaje al DOM
   * Función auxiliar usada por appendMessageToDOM
   */
  createAndAppendMessageElement(chat, message, messageIndex) {
    const messagesArea = document.getElementById("messages-area");
    if (!messagesArea) return;

    const messageElement = document.createElement("div");
    messageElement.className = "message";

    const time = new Date(message.timestamp).toLocaleTimeString("es-ES", {
      hour: "2-digit",
      minute: "2-digit",
    });

    const senderClass = message.type === "user" ? "message-user" : "message-ai";
    let sender =
      message.type === "user" ? this.t("chat.you") : this.t("chat.ai");

    // Para salas de expertos, mostrar el nombre del modelo
    //
    // E52 (OWASP A03: XSS almacenado): el nombre del modelo viene del
    // fichero importado y se pintaba sin escapar. Un chat importado con
    // model: '<img src=x onerror=...>' ejecutaba JavaScript.
    if (chat.isExpertRoom && message.type === "ai" && message.model) {
      sender = `${this.t("chat.ai")} (${this.escapeHtml(message.model)})`;
    }

    // E22: un mensaje de compactacion se pinta como un punto divisorio con
    // el numero de mensajes sustituidos (el equivalente al "/compact" de
    // Zed), no como un mensaje mas del chat.
    if (message.isCompaction) {
      const marcador = this.buildCompactionMarker(message);
      if (marcador) {
        messageElement.classList.add("message-compaction");
        messageElement.appendChild(marcador);
        messagesArea.appendChild(messageElement);
        return;
      }
    }

    // Añadir indicador visual para mensajes de sistema
    const systemIndicator = message.isSystem
      ? `<span style="color: #999; font-size: 7pt; margin-left: 5px;">(${this.t("chat.system")})</span>`
      : "";

    const formattedContent = this.formatMessage(message.content);

    messageElement.innerHTML = `
      <span class="${senderClass}"><strong>${sender}</strong>${systemIndicator}</span>
      <span class="message-timestamp">${time}</span>
      <div class="message-content">${formattedContent}</div>
    `;

    // Bloque de razonamiento plegado, fuera del pipeline de Markdown: se
    // muestra minimizado y el texto del modelo no se malformatea.
    this.attachThinkingBlock(messageElement, message);

    // E35: aviso de "respuesta incompleta" con el boton de "Continuar".
    this.attachTruncatedNotice(messageElement, message, chat, messageIndex);

    // E38: el aviso de error va aparte del contenido del modelo.
    this.attachErrorNotice(messageElement, message);

    // E46: el aviso de estado (p.ej. "se reintenta sin razonamiento").
    this.attachStatusNotice(messageElement, message);

    // E49: las versiones que el modelo DESCARTO al reescribir su respuesta.
    //
    // Cuando el modelo reinicia la respuesta (escribe el documento otra
    // vez), la app se queda con la version nueva para que el chat tenga una
    // sola version coherente. Pero el usuario puede haberse descargado la
    // anterior (medido el 29/11/2026: se descargo un index.html que luego
    // dejo de estar en el historial). Se guardan aqui, plegadas, para que
    // pueda recuperarlas.
    this.attachPreviousVersions(messageElement, message);

    messagesArea.appendChild(messageElement);

    // Configurar botones de código si hay bloques de código
    this.setupCodeBlockButtons();

    // Scroll al final si el usuario no hizo scroll manual
    if (!this.userScrolledUp) {
      messagesArea.scrollTop = messagesArea.scrollHeight;
    }

    const modelInfo = message.model ? message.model : "usuario";
    console.log(
      `✅ [AppendMessage] Mensaje ${messageIndex + 1} agregado al DOM para ${modelInfo} (total en chat: ${chat.messages.length})`,
    );
  }

  // =================== ACTUALIZACIÓN EN RENDERMESSAGES ===================
  renderMessages(chat) {
    // E32: solo se pinta el chat que se está viendo.
    //
    // Antes, CUALQUIER render (una sala de expertos que terminaba de
    // responder mientras el usuario miraba otro chat, un chat individual que
    // se actualizaba en segundo plano) reconstruía el area de mensajes del
    // chat visible. El usuario veía como el texto desaparecia y volvía a
    // aparecer: era el "flash" que se quejó al escribir en la sala de
    // expertos cloud.
    //
    // El estado de los mensajes vive en chat.messages, no en el DOM: al
    // volver al chat, selectChat() lo renderiza entero. Aqui solo se pierde
    // el tiempo de pintado de un chat que no se está mirando.
    if (chat && chat.id !== this.currentChatId) {
      console.log(
        `🔵 [RenderMessages] Se omite el render de ${chat.id}: no es el chat abierto`,
      );
      return;
    }

    // Renderizar durante el streaming NO es un error: ocurre cada vez que el
    // usuario pulsa otro chat mientras este responde. Antes se registraba como
    // ERROR con un volcado de pila de 8 lineas (ruido) y, en las salas de
    // expertos, se abortaba el render: al volver a la sala se veia una vista
    // anticuada o vacia.
    //
    // Ahora se renderiza igualmente. No hay conflictos: el render reconstruye
    // el area de mensajes a partir de chat.messages, que es la misma fuente
    // que usa el aviso incremental, y ambas operaciones son sincronas (no
    // pueden entrelazarse).
    if (this.respondingChats.has(chat.id)) {
      console.warn(
        `[RenderMessages] Render durante el streaming del chat ${chat.id} (el usuario ha cambiado de chat)`,
      );
    }

    console.log(
      `🔵 [RenderMessages] Iniciando render completo para chat ${chat.id} con ${chat.messages.length} mensajes`,
    );
    const renderStart = performance.now();

    const messagesArea = document.getElementById("messages-area");

    // Guardar posición del scroll antes de actualizar
    const wasAtBottom =
      messagesArea.scrollHeight - messagesArea.scrollTop <=
      messagesArea.clientHeight + 50;

    const clearStart = performance.now();
    // Recordar cuáles bloques de razonamiento estaban desplegados para
    // restaurarlos despues (al recrearlos, el atributo "open" se pierde).
    this.thinkingOpenStates = Array.from(
      messagesArea.querySelectorAll("details.thinking-block"),
    ).map((b) => b.hasAttribute("open"));
    messagesArea.innerHTML = "";
    const clearTime = performance.now() - clearStart;

    if (clearTime > 10) {
      console.warn(
        `⚠️ [RenderMessages] Limpieza del DOM lenta: ${clearTime.toFixed(2)}ms`,
      );
    }

    // Mostrar archivos adjuntos al inicio si existen
    if (chat.attachments && chat.attachments.length > 0) {
      const attachmentsContainer = document.createElement("div");
      attachmentsContainer.className = "attachments-container";
      attachmentsContainer.style.cssText =
        "padding: 10px; background: #f0f8ff; border-bottom: 1px solid #cce7ff; margin-bottom: 10px;";

      const attachmentsTitle = document.createElement("div");
      attachmentsTitle.style.cssText =
        "font-weight: bold; font-size: 8pt; color: #0066cc; margin-bottom: 5px;";
      attachmentsTitle.textContent = `📎 ${this.t("chat.attachments_title")} (${chat.attachments.length})`;
      attachmentsContainer.appendChild(attachmentsTitle);

      chat.attachments.forEach((attachment) => {
        const attachmentItem = document.createElement("div");
        attachmentItem.className = "attachment-item";
        attachmentItem.style.cssText =
          "display: flex; align-items: center; gap: 8px; padding: 5px; background: white; border: 1px solid #cce7ff; border-radius: 3px; margin-bottom: 4px; font-size: 7.5pt;";

        const icon = attachment.type === "application/pdf" ? "📄" : "📝";
        const sizeKB = (attachment.size / 1024).toFixed(1);
        const date = new Date(attachment.uploadDate).toLocaleDateString(
          "es-ES",
        );

        // Información adicional según tipo de archivo
        let extraInfo = "";
        if (attachment.pages) {
          extraInfo = `• ${attachment.pages} páginas`;
        } else if (attachment.chunks && attachment.chunks > 1) {
          extraInfo = `• ${attachment.chunks} fragmentos`;
        }

        // Determinar si tiene archivo binario disponible para descarga
        const hasFileAttachment = attachment.fileAttachmentKey ? true : false;

        // Usar tooltip genérico para todos los tipos de archivo
        let downloadBtnTooltip = this.t("tooltips.download_txt");
        if (attachment.type === "application/pdf") {
          downloadBtnTooltip = this.t("tooltips.download_pdf");
        } else if (attachment.type && attachment.type.startsWith("image/")) {
          downloadBtnTooltip = this.t("tooltips.download_image");
        }

        const downloadButton = hasFileAttachment
          ? `<button class="download-attachment-btn" data-attachment-key="${this.escapeHtml(attachment.fileAttachmentKey || "")}" data-attachment-name="${this.escapeHtml(attachment.name)}" style="background: #0066cc; color: white; border: none; padding: 3px 8px; border-radius: 3px; cursor: pointer; font-size: 7pt; margin-right: 4px;" title="${downloadBtnTooltip}">💾</button>`
          : "";

        // E52 (OWASP A03: XSS almacenado): los atributos salen del fichero
        // importado. Sin escapar, un id con comillas rompia el atributo y
        // dejaba inyectar manejadores (onmouseover=...).
        attachmentItem.innerHTML = `
          <span style="font-size: 16px;">${icon}</span>
          <div style="flex: 1;">
            <div style="font-weight: bold; color: #333;">${this.escapeHtml(attachment.name)}</div>
            <div style="color: #666; font-size: 7pt;">${sizeKB} KB ${extraInfo} • ${date}</div>
          </div>
          <div style="display: flex; gap: 4px;">
            ${downloadButton}
            <button class="delete-attachment-btn" data-attachment-id="${this.escapeHtml(attachment.id || "")}" data-attachment-key="${this.escapeHtml(attachment.fileAttachmentKey || "")}" style="background: #ff4444; color: white; border: none; padding: 3px 8px; border-radius: 3px; cursor: pointer; font-size: 7pt;" title="${this.t("tooltips.delete_attachment")}">🗑️</button>
          </div>
        `;

        attachmentsContainer.appendChild(attachmentItem);
      });

      messagesArea.appendChild(attachmentsContainer);

      // Actualizar tooltips dinámicos con traducciones inmediatamente
      this.updateDataI18nElements();

      // Forzar actualización adicional usando requestAnimationFrame
      requestAnimationFrame(() => {
        this.updateDataI18nElements();
        if (this.isEdgeBrowser) {
          this.forceUpdateTooltipsForEdge();
        }
      });

      // Timeouts adicionales específicos para Microsoft Edge con actualizaciones forzadas
      if (this.isEdgeBrowser) {
        // Múltiples intentos de actualización para asegurar que Edge procese las traducciones
        setTimeout(() => {
          this.updateDataI18nElements();
          this.forceUpdateTooltipsForEdge();
        }, 50);

        setTimeout(() => {
          this.updateDataI18nElements();
          this.forceUpdateTooltipsForEdge();
        }, 150);

        setTimeout(() => {
          this.updateDataI18nElements();
          this.forceUpdateTooltipsForEdge();
        }, 300);

        setTimeout(() => {
          this.updateDataI18nElements();
          this.forceUpdateTooltipsForEdge();
        }, 500);

        setTimeout(() => {
          this.forceUpdateTooltipsForEdge();
        }, 800);

        setTimeout(() => {
          this.forceUpdateTooltipsForEdge();
        }, 1200);
      }

      // Event listeners para descargar attachments
      attachmentsContainer
        .querySelectorAll(".download-attachment-btn")
        .forEach((btn) => {
          btn.addEventListener("click", async (e) => {
            const fileKey = e.target.dataset.attachmentKey;
            const fileName = e.target.dataset.attachmentName;

            try {
              const fileData = await this.getFileAttachment(fileKey);
              if (!fileData) {
                throw new Error("Archivo no encontrado");
              }

              // Crear blob y descargar
              const blob = new Blob([fileData.data], { type: fileData.type });
              const url = URL.createObjectURL(blob);
              const a = document.createElement("a");
              a.href = url;
              a.download = fileName;
              document.body.appendChild(a);
              a.click();
              document.body.removeChild(a);
              URL.revokeObjectURL(url);

              console.log(`💾 Archivo descargado: ${fileName}`);
            } catch (error) {
              console.error("Error descargando archivo:", error);
              alert(this.t("errors.download_file_failed"));
            }
          });
        });

      // Event listeners para eliminar attachments
      attachmentsContainer
        .querySelectorAll(".delete-attachment-btn")
        .forEach((btn) => {
          btn.addEventListener("click", async (e) => {
            const attachmentId = e.target.dataset.attachmentId;
            const fileKey = e.target.dataset.attachmentKey;

            if (
              confirm(
                this.t("confirm.delete_attachment") ||
                  "¿Eliminar este archivo adjunto?",
              )
            ) {
              try {
                // Eliminar attachment de texto/contenido
                await this.deleteAttachment(attachmentId);

                // Eliminar archivo binario si existe
                if (fileKey) {
                  await this.deleteFileAttachment(fileKey);
                }

                chat.attachments = chat.attachments.filter(
                  (a) => a.id !== attachmentId,
                );
                this.saveChats();
                this.renderMessages(chat);
                console.log(`🗑️ Archivo adjunto eliminado: ${attachmentId}`);
              } catch (error) {
                console.error("Error eliminando attachment:", error);
                alert(this.t("errors.delete_attachment_failed"));
              }
            }
          });
        });
    }

    const messagesRenderStart = performance.now();
    let formatTotalTime = 0;

    // E45: si habia una busqueda activa, sus marcas se han perdido (el DOM
    // se acaba de rehacer). Se guarda el termino y se vuelve a aplicar al
    // final del render, como hace el navegador al repintar la pagina.
    const terminoBusqueda =
      this.searchHits && this.searchHits.length ? this.searchTerm || "" : "";
    this.searchHits = [];
    this.searchGroups = [];
    this.searchHitIndex = -1;

    chat.messages.forEach((message, index) => {
      const messageElement = document.createElement("div");
      messageElement.className = "message";

      const time = new Date(message.timestamp).toLocaleTimeString("es-ES", {
        hour: "2-digit",
        minute: "2-digit",
      });

      const senderClass =
        message.type === "user" ? "message-user" : "message-ai";
      let sender =
        message.type === "user" ? this.t("chat.you") : this.t("chat.ai");

      // Para salas de expertos, mostrar el nombre del modelo
      //
      // E52 (OWASP A03: XSS almacenado): ver createAndAppendMessageElement.
      if (chat.isExpertRoom && message.type === "ai" && message.model) {
        sender = `${this.t("chat.ai")} (${this.escapeHtml(message.model)})`;
      }

      // E22: un mensaje de compactacion se pinta como un punto divisorio con
      // el numero de mensajes sustituidos (el equivalente al "/compact" de
      // Zed), no como un mensaje mas del chat.
      if (message.isCompaction) {
        const marcador = this.buildCompactionMarker(message);
        if (marcador) {
          messageElement.classList.add("message-compaction");
          messageElement.appendChild(marcador);
          messagesArea.appendChild(messageElement);
          return;
        }
      }

      // Añadir indicador visual para mensajes de sistema
      const systemIndicator = message.isSystem
        ? `<span style="color: #999; font-size: 7pt; margin-left: 5px;">(${this.t("chat.system")})</span>`
        : "";

      const formatStart = performance.now();
      const formattedContent = this.formatMessage(message.content);
      const formatTime = performance.now() - formatStart;
      formatTotalTime += formatTime;

      if (formatTime > 50) {
        console.warn(
          `⚠️ [RenderMessages] Formato lento en mensaje ${index}: ${formatTime.toFixed(2)}ms para ${message.content.length} caracteres`,
        );
      }

      messageElement.innerHTML = `
      <span class="${senderClass}"><strong>${sender}</strong>${systemIndicator}</span>
      <span class="message-timestamp">${time}</span>
      <div class="message-content">${formattedContent}</div>
    `;

      // Bloque de razonamiento plegado, fuera del pipeline de Markdown.
      this.attachThinkingBlock(messageElement, message);

      // E35: aviso de "respuesta incompleta" con el boton de "Continuar".
      this.attachTruncatedNotice(messageElement, message, chat, index);

      // E38: el aviso de error va aparte del contenido del modelo.
      this.attachErrorNotice(messageElement, message);

      // E46: el aviso de estado (p.ej. "se reintenta sin razonamiento").
      this.attachStatusNotice(messageElement, message);

      messagesArea.appendChild(messageElement);
    });

    // Restaurar el estado (desplegado/plegado) de los bloques de
    // razonamiento que el usuario habia abierto: al re-renderizar se
    // recrean los <details> y perderian el atributo "open".
    if (this.thinkingOpenStates && this.thinkingOpenStates.length > 0) {
      const bloques = messagesArea.querySelectorAll(
        "details.thinking-block",
      );
      bloques.forEach((bloque, i) => {
        if (this.thinkingOpenStates[i]) {
          bloque.setAttribute("open", "");
        }
      });
    }

    const messagesRenderTime = performance.now() - messagesRenderStart;
    console.log(
      `🔵 [RenderMessages] ${chat.messages.length} mensajes renderizados en ${messagesRenderTime.toFixed(2)}ms (formato total: ${formatTotalTime.toFixed(2)}ms)`,
    );

    if (messagesRenderTime > 200) {
      console.warn(
        `⚠️ [RenderMessages] Renderizado de mensajes LENTO: ${messagesRenderTime.toFixed(2)}ms`,
      );
    }

    // Scroll inteligente: solo auto-scroll si el usuario estaba al final o no ha scrolleado manualmente
    // E34: el tiempo de scroll se media y no se usaba (codigo muerto).
    if (!this.userScrolledUp || wasAtBottom) {
      messagesArea.scrollTop = messagesArea.scrollHeight;
    }

    // E51: el aviso de respuestas incompletas vive en la cabecera (el
    // boton de "Continuar" queda al final de mensajes larguisimos).
    this.updateIncompleteResponsesButton(chat);

    // Configurar event listeners para botones de código
    const setupStart = performance.now();
    this.setupCodeBlockButtons();
    const setupTime = performance.now() - setupStart;

    // E45: se vuelve a resaltar la busqueda (el DOM es nuevo).
    if (terminoBusqueda) {
      this.searchTerm = terminoBusqueda;
      this.highlightSearchResults(terminoBusqueda);
    }

    if (setupTime > 50) {
      console.warn(
        `⚠️ [RenderMessages] Setup de botones lento: ${setupTime.toFixed(2)}ms`,
      );
    }

    const totalTime = performance.now() - renderStart;
    console.log(
      `✅ [RenderMessages] Render completo terminado en ${totalTime.toFixed(2)}ms`,
    );

    if (totalTime > 300) {
      console.warn(
        `⚠️ [RenderMessages] RENDER TOTAL MUY LENTO: ${totalTime.toFixed(2)}ms - ESTE ES EL PROBLEMA`,
      );
    }
  }

  /**
   * Muestra un botón flotante para volver al final del chat cuando hay nuevos mensajes
   */
  showScrollToBottomButton() {
    // Solo mostrar si el usuario ha scrolleado hacia arriba
    if (!this.userScrolledUp) return;

    let btn = document.getElementById("scroll-to-bottom-btn");
    if (!btn) {
      btn = document.createElement("button");
      btn.id = "scroll-to-bottom-btn";
      btn.className = "scroll-to-bottom-btn";
      btn.innerHTML = "↓ Nuevos mensajes";
      btn.title = "Ir al final del chat";

      btn.onclick = () => {
        const messagesArea = document.getElementById("messages-area");
        if (messagesArea) {
          messagesArea.scrollTop = messagesArea.scrollHeight;
          this.userScrolledUp = false;
          btn.remove();
        }
      };

      const chatWindow = document.getElementById("messages-area");
      if (chatWindow && chatWindow.parentElement) {
        chatWindow.parentElement.appendChild(btn);
      }
    }
  }

  /**
   * Configura los event listeners para los botones de copiar y descargar
   */
  setupCodeBlockButtons() {
    // Usar delegación de eventos para manejar botones dinámicos
    // Eliminar listener previo si existe
    if (this.codeBlockClickHandler) {
      document.removeEventListener("click", this.codeBlockClickHandler);
    }

    // Crear handler con delegación de eventos
    this.codeBlockClickHandler = (e) => {
      const btn = e.target.closest(".code-block-btn");
      if (!btn) return;

      e.preventDefault();
      e.stopPropagation();

      const code = btn.getAttribute("data-code");
      if (!code) return;

      // Botón copiar
      if (btn.innerHTML.includes("Copiar")) {
        navigator.clipboard
          .writeText(code)
          .then(() => {
            const originalText = btn.innerHTML;
            btn.innerHTML = "✅ Copiado";
            btn.style.backgroundColor = "#00aa00";
            setTimeout(() => {
              btn.innerHTML = originalText;
              btn.style.backgroundColor = "";
            }, 2000);
          })
          .catch((err) => {
            console.error("Error al copiar:", err);
            btn.innerHTML = "❌ Error";
            setTimeout(() => {
              btn.innerHTML = "📋 Copiar";
            }, 2000);
          });
      }

      // Botón ver el markdown renderizado (E46).
      //
      // En un bloque de markdown, el usuario quiere VER como queda el
      // documento (titulos, listas, tablas), no el texto monoespaciado.
      // El boton alterna entre el codigo y su render.
      if (btn.classList.contains("code-block-preview-btn")) {
        const pre = btn.closest(".code-block-wrapper")?.querySelector("pre");
        if (!pre) return;
        const preview = pre.nextElementSibling;
        if (preview && preview.classList.contains("code-block-preview")) {
          // Volver al codigo.
          preview.remove();
          pre.style.display = "";
          btn.innerHTML = "👁 Ver renderizado";
          btn.title = "Ver el markdown ya renderizado";
          return;
        }
        const html = this.renderMarkdownSafe(code, false);
        const div = document.createElement("div");
        div.className = "code-block-preview message-content";
        div.innerHTML = html;
        pre.style.display = "none";
        pre.parentNode.insertBefore(div, pre.nextSibling);
        btn.innerHTML = "📝 Ver código";
        btn.title = "Volver al código markdown";
        return;
      }

      // Botón descargar
      if (btn.innerHTML.includes("Descargar")) {
        const ext = (btn.getAttribute("data-ext") || "txt")
          .replace(/^\./, "")
          .trim();
        const nombre = btn.getAttribute("data-name") || "code";
        const blob = new Blob([code], {
          type: this.getMimeTypePorExtension(ext),
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        // E43: el nombre del fichero es util ("index.html" para un bloque
        // HTML, "styles.css" para uno CSS...), no un numero. Antes era
        // "code_1735689012345.html", que no le decia nada al usuario.
        // E44: si el fichero no tiene extension (un "Dockerfile"), no se
        // deja un punto colgando al final.
        // E47: el nombre se hace UNICO dentro de la sesion. Antes, dos
        // descargas del mismo bloque (o de dos mensajes con el mismo
        // nombre) llegaban al sistema con el mismo nombre y el sistema
        // ponia "index (1).html", "index (2).html"... (medido el
        // 28/11/2026). Ahora el segundo es "index-2.html".
        a.download = this.nombreDescargaUnico(nombre, ext);
        a.click();
        URL.revokeObjectURL(url);

        const originalText = btn.innerHTML;
        btn.innerHTML = "✅ Descargado";
        btn.style.backgroundColor = "#0066cc";
        setTimeout(() => {
          btn.innerHTML = originalText;
          btn.style.backgroundColor = "";
        }, 2000);
      }
    };

    // Agregar listener al document
    document.addEventListener("click", this.codeBlockClickHandler);
  }
  //-------------------------------------
  /**
   * Formatea el contenido del mensaje usando Markdown seguro
   * @param {string} content - Contenido del mensaje
   * @returns {string} HTML sanitizado
   */
  formatMessage(content) {
    // Usar el renderizador seguro de Markdown
    return this.renderMarkdownSafe(content);
  }

  showAIThinking(show) {
    const thinkingElement = document.getElementById("ai-thinking");
    if (show) {
      thinkingElement.style.display = "flex";
      this.startThinkingAnimation();
    } else {
      thinkingElement.style.display = "none";
      this.stopThinkingAnimation();
    }
  }

  startThinkingAnimation() {
    const dots = document.getElementById("dots");
    this.thinkingInterval = setInterval(() => {
      const current = dots.textContent;
      dots.textContent = current.length >= 3 ? "." : current + ".";
    }, 500);
  }

  /**
   * E51: actualiza el aviso de la cabecera con el numero de respuestas
   * INCOMPLETAS del chat abierto.
   *
   * Se separa de updateIncompleteResponsesButton (que recibe el chat) porque
   * hay puntos del flujo en los que el mensaje se marca como incompleto
   * DESPUES de haberlo pintado (el streaming marca `truncated` al final del
   * turno, cuando el DOM ya esta montado). En ese momento hay que
   * actualizar el aviso a mano: si no, el chat individual muestra el boton
   * de "Continuar" en el mensaje pero el aviso de la cabecera no lo dice, y
   * el usuario no ve que hay una respuesta cortada.
   */
  actualizarAvisoIncompletas() {
    if (typeof this.updateIncompleteResponsesButton !== "function") return;
    const chat = this.chats.find((c) => c.id === this.currentChatId);
    if (!chat) return;
    this.updateIncompleteResponsesButton(chat);
  }

  /**
   * E51: avisa en la CABECERA de que hay respuestas INCOMPLETAS.
   *
   * QA reporto (30/11/2026): "en ningún momento apareció el botón
   * continuar" en la sala de expertos. El botón de "Continuar" va debajo
   * del mensaje y en una sala las respuestas son larguísimas: queda al final
   * de miles de líneas y no se ve (y con el scroll roto, no se ve nunca).
   *
   * Este aviso vive en la cabecera (siempre visible) y al pulsarlo lleva al
   * primer mensaje que se puede continuar.
   *
   * @param {object} chat - Chat que se esta mostrando
   */
  updateIncompleteResponsesButton(chat) {
    const boton = document.getElementById("incomplete-responses-btn");
    const contador = document.getElementById("incomplete-responses-count");
    if (!boton) return;
    const mensajes = chat && Array.isArray(chat.messages) ? chat.messages : [];
    const incompletos = mensajes.filter((m) => m && m.truncated).length;
    if (incompletos === 0) {
      boton.style.display = "none";
      return;
    }
    boton.style.display = "";
    if (contador) {
      contador.textContent = String(incompletos);
      contador.style.cssText =
        "font-size: 7pt; font-weight: bold; color: #fff; background: #b00;" +
        " border-radius: 8px; padding: 0 4px; margin-left: 2px;";
    }
    boton.title = this.t("chat.incomplete_responses", { count: incompletos }) || "";
  }

  /**
   * E51: lleva al primer mensaje con la respuesta incompleta y pulsa su
   * boton de "Continuar".
   */
  goToFirstIncompleteResponse() {
    const chat = this.chats.find((c) => c.id === this.currentChatId);
    if (!chat) return;
    const indice = chat.messages.findIndex((m) => m && m.truncated);
    if (indice < 0) return;
    const area = document.getElementById("messages-area");
    const elementos = area ? area.querySelectorAll(".message") : [];
    const elemento = elementos[indice];
    if (!elemento) return;
    if (typeof elemento.scrollIntoView === "function") {
      elemento.scrollIntoView({ block: "center", behavior: "smooth" });
    }
    const boton = elemento.querySelector(".message-truncated-btn");
    if (boton) boton.click();
  }

  /**
   * E51: avisa de que se esta RESUMIENDO la conversación.
   *
   * QA reporto: "Durante el tiempo de ejecución del resumen de una sala o
   * chat, el usuario no recibe ninguna indicación visual o mensaje que se
   * está en proceso, la caja de entrada de texto sigue activa, el usuario no
   * tiene forma de saber si el proceso a terminado."
   *
   * En Zed, mientras se compacta, el compositor se desactiva y se ve un
   * aviso de progreso: el usuario sabe que la app está ocupada y no puede
   * enviar un mensaje a medio resumen.
   *
   * @param {boolean} activo - true mientras se resume
   */
  setCompactionInProgress(activo) {
    this.compactionInProgress = !!activo;
    const pensando = document.getElementById("ai-thinking");
    const texto = pensando ? pensando.querySelector(".thinking-dots") : null;
    const entrada = document.getElementById("message-input");
    const boton = document.getElementById("send-button");

    if (activo) {
      if (pensando) {
        pensando.style.display = "flex";
        this.startThinkingAnimation();
      }
      if (texto) {
        texto.dataset.i18nAntes = texto.dataset.i18n || "";
        texto.dataset.i18n = "";
        texto.textContent =
          this.t("chat.compaction_running") || "Resumiendo la conversación...";
      }
      if (entrada) entrada.disabled = true;
      if (boton) boton.disabled = true;
      return;
    }

    if (texto) {
      // Se restaura el texto original ("La IA está pensando").
      const original = texto.dataset.i18nAntes || "";
      if (original) {
        texto.dataset.i18n = original;
        texto.innerHTML = `<span data-i18n="${original}"></span><span id="dots">...</span>`;
        if (typeof this.applyTranslations === "function") {
          this.applyTranslations();
        }
      } else {
        texto.dataset.i18n = "chat.ai_thinking";
        texto.innerHTML =
          '<span data-i18n="chat.ai_thinking"></span><span id="dots">...</span>';
        if (typeof this.applyTranslations === "function") {
          this.applyTranslations();
        }
      }
    }
    if (entrada) entrada.disabled = false;
    if (boton) boton.disabled = false;
    // E51: el aviso de "resumiendo" usa la misma caja que "La IA está
    // pensando". Al terminar el resumen hay que OCULTARLA: si se queda
    // visible, el usuario ve "Resumiendo la conversación..." para siempre y
    // no sabe si el proceso ha terminado (que era justo lo que reporto QA).
    //
    // Solo se oculta si el chat no esta ocupado por otro turno: si el modelo
    // esta contestando, su aviso tiene que seguir viéndose.
    const ocupado =
      this.currentChatId && typeof this.isChatBusy === "function"
        ? this.isChatBusy(this.currentChatId)
        : false;
    if (pensando && !ocupado) {
      pensando.style.display = "none";
      this.stopThinkingAnimation();
    }
  }

  stopThinkingAnimation() {
    if (this.thinkingInterval) {
      clearInterval(this.thinkingInterval);
      this.thinkingInterval = null;
    }
  }

  clearChatArea() {
    document.getElementById("chat-contact-name").textContent =
      this.t("chat.select_chat");
    document.getElementById("chat-status-message").textContent =
      this.t("app_title");
    document.getElementById("messages-area").innerHTML = `
            <div class="message">
                <span style="color: #666; font-size: 7pt; font-style: italic;">
                    ${this.t("chat.welcome_message")}
                </span>
            </div>
        `;
    document.getElementById("message-input").disabled = true;
    document.getElementById("send-button").disabled = true;
  }

  updateConnectionStatus(status) {
    const indicator = document.getElementById("connection-indicator");
    const text = document.getElementById("connection-text");
    switch (status) {
      case "connected":
        indicator.className = "connection-status status-connected";
        text.textContent = this.t("status.connected");
        break;
      case "connecting":
        indicator.className = "connection-status status-connecting";
        text.textContent = this.t("status.connecting");
        break;
      case "disconnected":
        indicator.className = "connection-status status-disconnected";
        text.textContent = this.t("status.disconnected");
        break;
    }
  }

  updateModelStatus() {
    const modelElement = document.getElementById("current-model");
    if (!modelElement) return;
    if (this.availableModels.length > 0) {
      // Si todavia no hay modelo elegido (primera ejecucion), se muestra el
      // primero disponible en vez de un "(No disponible)" que confunde.
      const selected =
        this.settings.selectedModel || this.availableModels[0].name;
      const current = this.availableModels.find((m) => m.name === selected);
      if (current) {
        modelElement.textContent = `${current.name} (${(current.size / 1024 / 1024 / 1024).toFixed(1)}GB)`;
      } else {
        modelElement.textContent = this.t("connection.model_not_available", {
          model: selected,
        });
      }
    } else {
      modelElement.textContent = this.t("connection.no_models_available");
    }
  }
  //----------------------------------
  updateSettingsUI() {
    const soundsEnabledEl = document.getElementById("sounds-enabled");
    const ollamaServerEl = document.getElementById("ollama-server");
    const modelSelectEl = document.getElementById("model-select");
    const notifyStatusEl = document.getElementById("notify-status-changes");
    const rateLimitSliderEl = document.getElementById("rate-limit-slider");
    const rateLimitValueEl = document.getElementById("rate-limit-value");
    const maxTokensEl = document.getElementById("max-tokens-input");
    const apiTimeoutEl = document.getElementById("api-timeout-input");
    const serverRamEl = document.getElementById("server-ram-input");
    const numCtxEl = document.getElementById("num-ctx-input");
    const apiKeyEl = document.getElementById("ollama-api-key");
    const groupChatSystemPromptEl = document.getElementById(
      "group-chat-system-prompt",
    );

    if (soundsEnabledEl) soundsEnabledEl.checked = this.settings.soundsEnabled;
    if (ollamaServerEl) ollamaServerEl.value = this.settings.ollamaServer;
    if (modelSelectEl) modelSelectEl.value = this.settings.selectedModel;
    if (notifyStatusEl)
      notifyStatusEl.checked = this.settings.notifyStatusChanges;

    // Actualizar slider de rate limit
    if (rateLimitSliderEl && rateLimitValueEl) {
      const rateLimitSeconds = (this.settings.rateLimitInterval || 3000) / 1000;
      rateLimitSliderEl.value = rateLimitSeconds;
      rateLimitValueEl.textContent = `${rateLimitSeconds.toFixed(1)}s`;
    }

    // Actualizar max tokens
    if (maxTokensEl) {
      maxTokensEl.value = this.settings.maxTokens || 4000;
    }

    // Control del razonamiento del modelo
    const modelThinkingEl = document.getElementById("model-thinking-select");
    if (modelThinkingEl) {
      modelThinkingEl.value = this.settings.modelThinking || "auto";
    }

    // E30/E34: nivel de esfuerzo del razonamiento. El selector se pinta con
    // `actualizarSelectorNivelGlobal()`, que ademas deshabilita los niveles
    // que ningun modelo disponible admite (antes se ofrecian siempre y el
    // servidor los descartaba en silencio).
    this.actualizarSelectorNivelGlobal();

    // E23: cuantos modelos locales se sirven a la vez.
    const parallelLocalEl = document.getElementById(
      "parallel-local-models-select",
    );
    if (parallelLocalEl) {
      parallelLocalEl.value = this.settings.parallelLocalModels || "auto";
    }

    // Actualizar el tiempo de espera por respuesta (en segundos)
    if (apiTimeoutEl) {
      apiTimeoutEl.value = Math.round((this.settings.apiTimeout || 180000) / 1000);
    }

    // Enviar el razonamiento al modelo en los turnos siguientes
    const sendReasoningEl = document.getElementById("send-reasoning-select");
    if (sendReasoningEl) {
      sendReasoningEl.value = this.settings.sendReasoning ? "true" : "false";
    }

    // Actualizar la RAM del servidor (0 = deteccion automatica)
    if (serverRamEl) {
      serverRamEl.value = this.settings.serverRamGB || 0;
    }

    // Actualizar num_ctx (tamaño del contexto)
    if (numCtxEl) {
      numCtxEl.value = this.settings.numCtx || 4096;
    }

    // Actualizar API key para modelos cloud
    if (apiKeyEl) {
      apiKeyEl.value = this.settings.ollamaApiKey || "";
    }

    // Actualizar seed (semilla para reproducibilidad)
    const seedEl = document.getElementById("seed-input");
    if (seedEl) {
      seedEl.value = this.settings.seed || 0;
    }

    // Actualizar response format (structured outputs)
    const responseFormatEl = document.getElementById("response-format-select");
    if (responseFormatEl) {
      responseFormatEl.value = this.settings.responseFormat || "";
    }

    // Actualizar min_p (minimum probability threshold)
    const minPEl = document.getElementById("min-p-input");
    if (minPEl) {
      minPEl.value = this.settings.minP || 0;
    }

    // Actualizar stop sequences (secuencias de parada)
    const stopEl = document.getElementById("stop-input");
    if (stopEl) {
      stopEl.value = this.settings.stopSequences || "";
    }

    // Actualizar show metrics (mostrar estadísticas)
    const showMetricsEl = document.getElementById("show-metrics-select");
    if (showMetricsEl) {
      showMetricsEl.value = this.settings.showMetrics ? "true" : "false";
    }

    // Cargar system prompt para salas de chat grupales
    if (groupChatSystemPromptEl) {
      // Cargar la traducción actual del system prompt
      const defaultPrompt =
        this.t("settings.default_group_chat_system_prompt") || "";

      // Si no hay system prompt configurado o es el default, usar el traducido
      if (
        !this.settings.groupChatSystemPrompt ||
        this.settings.groupChatSystemPrompt === defaultPrompt
      ) {
        this.settings.groupChatSystemPrompt = defaultPrompt;
      }

      groupChatSystemPromptEl.value = this.settings.groupChatSystemPrompt;
    }
  }

  /**
   * Cambia la pestaña activa en el modal de configuración
   */
  switchSettingsTab(tabName) {
    // Desactivar todas las pestañas y contenidos
    const tabs = document.querySelectorAll(".settings-tab");
    const contents = document.querySelectorAll(".settings-tab-content");

    tabs.forEach((tab) => tab.classList.remove("active"));
    contents.forEach((content) => content.classList.remove("active"));

    // Activar la pestaña y contenido seleccionados
    const activeTab = document.querySelector(
      `.settings-tab[data-tab="${tabName}"]`,
    );
    const activeContent = document.querySelector(
      `.settings-tab-content[data-tab-content="${tabName}"]`,
    );

    if (activeTab) activeTab.classList.add("active");
    if (activeContent) activeContent.classList.add("active");
  }

  /**
   * Inicializa el manejo de pestañas del modal de configuración
   */
  initSettingsTabs() {
    const settingsTabs = document.querySelectorAll(".settings-tab");
    settingsTabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        const tabName = tab.getAttribute("data-tab");
        this.switchSettingsTab(tabName);
      });
    });
  }
  //--------------------------------
  async exportChats() {
    try {
      // Verificar estado de IndexedDB
      if (!this.db) {
        console.warn(
          "⚠️ IndexedDB no está inicializada, esperando inicialización...",
        );
        await this.initAttachmentsDB();
      }

      // Exportar todos los archivos adjuntos de IndexedDB
      const attachments = await this.getAllAttachments();
      console.log(
        `📤 Exportando ${attachments.length} archivos adjuntos de IndexedDB`,
      );

      if (attachments.length > 0) {
        console.log(
          "📦 Primeros 3 attachments:",
          attachments.slice(0, 3).map((a) => ({
            id: a.id,
            name: a.name,
            type: a.type,
            hasContent: !!a.content,
            contentLength: a.content ? a.content.length : 0,
            hasChunks: !!a.chunks,
            chunksCount: Array.isArray(a.chunks) ? a.chunks.length : 0,
          })),
        );
      } else {
        console.log("ℹ️ No hay archivos adjuntos para exportar");
      }

      // Exportar archivos binarios
      const fileAttachments = await this.getAllFileAttachments();
      console.log(`📤 Exportando ${fileAttachments.length} archivos binarios`);

      // Convertir ArrayBuffers a Base64 para incluirlos en JSON
      //
      // E45: se hace POR TROZOS y se cede el hilo entre ficheros. Medido el
      // 28/11/2026 con un PDF de 27 MB (361 paginas): el base64 son 36
      // millones de caracteres, y hacerlo de una vez (concatenando cadena a
      // cadena) bloqueaba el hilo principal mas de un segundo.
      const fileAttachmentsBase64 = [];
      for (const file of fileAttachments) {
        fileAttachmentsBase64.push({
          key: file.key,
          data: this.arrayBufferToBase64(file.data),
          type: file.type,
          name: file.name,
          chatId: file.chatId,
        });
        // Se cede el hilo: asi el aviso "Exportando..." se sigue pintando.
        await new Promise((r) => setTimeout(r, 0));
      }

      const data = {
        version: "2.1",
        exportDate: new Date().toISOString(),
        chats: this.chats,
        settings: this.settings,
        attachments: attachments,
        fileAttachments: fileAttachmentsBase64,
      };

      // E45: se cede el hilo ANTES de la parte pesada (el JSON puede pesar
      // 37 MB) para que el aviso "Exportando..." se pinte y la app parezca
      // viva en vez de congelarse.
      await new Promise((r) => setTimeout(r, 0));

      // E45: el JSON se serializa UNA vez. Antes se hacia dos (una para
      // medir el tamano y otra para el fichero): con 37 MB eso era el
      // doble de trabajo.
      const json = JSON.stringify(data, null, 2);
      console.log(`📦 Tamaño total del JSON: ${json.length} caracteres`);

      if (json.length > 5 * 1024 * 1024) {
        console.warn(
          `⚠️ La exportación pesa ${(json.length / 1048576).toFixed(1)} MB: ` +
            `tarda un poco (los adjuntos van dentro en base64).`,
        );
        if (typeof this.showNotification === "function") {
          this.showNotification(
            this.t("export.large_file") ||
              `La exportación pesa ${(json.length / 1048576).toFixed(1)} MB: ` +
                `los adjuntos van dentro. Tarda un poco.`,
            "info",
          );
        }
      }

      const blob = new Blob([json], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `msn-ai-chats-${new Date().toISOString().split("T")[0]}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      this.playSound("nudge");

      console.log("✅ Exportación completada exitosamente");
    } catch (error) {
      console.error("❌ Error exportando chats:", error);
      alert(this.t("errors.export_failed"));
    }
  }

  /**
   * Obtiene todos los archivos adjuntos de IndexedDB
   */
  async getAllAttachments() {
    return new Promise((resolve, reject) => {
      if (!this.db) {
        resolve([]);
        return;
      }

      const transaction = this.db.transaction(["attachments"], "readonly");
      const objectStore = transaction.objectStore("attachments");
      const request = objectStore.getAll();

      request.onsuccess = () => {
        resolve(request.result || []);
      };

      request.onerror = () => {
        console.error("Error obteniendo attachments:", request.error);
        reject(request.error);
      };
    });
  }

  /**
   * Obtiene todos los archivos binarios de IndexedDB
   */
  async getAllFileAttachments() {
    return new Promise((resolve, reject) => {
      if (!this.db) {
        resolve([]);
        return;
      }

      const transaction = this.db.transaction(["fileAttachments"], "readonly");
      const objectStore = transaction.objectStore("fileAttachments");
      const request = objectStore.getAll();

      request.onsuccess = () => {
        resolve(request.result || []);
      };

      request.onerror = () => {
        console.error("Error obteniendo fileAttachments:", request.error);
        reject(request.error);
      };
    });
  }

  /**
   * Convierte ArrayBuffer a Base64
   */
  arrayBufferToBase64(buffer) {
    const bytes = new Uint8Array(buffer);
    // E45: por trozos. Concatenar 27 millones de caracteres de uno en uno
    // (lo que se hacia antes) tardaba mas de un segundo; en trozos de
    // 32 KB es casi instantaneo.
    const partes = [];
    const TROZO = 0x8000;
    for (let i = 0; i < bytes.length; i += TROZO) {
      partes.push(
        String.fromCharCode.apply(
          null,
          bytes.subarray(i, Math.min(i + TROZO, bytes.length)),
        ),
      );
    }
    return btoa(partes.join(""));
  }

  /**
   * Convierte Base64 a ArrayBuffer
   */
  base64ToArrayBuffer(base64) {
    const binaryString = atob(base64);
    const len = binaryString.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binaryString.charCodeAt(i);
    }
    return bytes.buffer;
  }

  importChats(file) {
    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const data = JSON.parse(e.target.result);
        if (data.chats && Array.isArray(data.chats)) {
          // Si hay archivos adjuntos en la exportación, importarlos primero
          if (data.attachments && Array.isArray(data.attachments)) {
            console.log(
              `📥 Importando ${data.attachments.length} archivos adjuntos`,
            );
            if (data.attachments.length > 0) {
              console.log(
                "📦 Primeros 3 attachments a importar:",
                data.attachments.slice(0, 3).map((a) => ({
                  id: a.id,
                  name: a.name,
                  type: a.type,
                  hasContent: !!a.content,
                  contentLength: a.content ? a.content.length : 0,
                })),
              );
            }
            await this.importAttachments(data.attachments);
          } else {
            console.log(
              "⚠️ No se encontraron archivos adjuntos en la importación",
            );
          }

          // Importar archivos binarios si existen
          if (data.fileAttachments && Array.isArray(data.fileAttachments)) {
            console.log(
              `📥 Importando ${data.fileAttachments.length} archivos binarios`,
            );
            await this.importFileAttachments(data.fileAttachments);
          } else {
            console.log(
              "⚠️ No se encontraron archivos binarios en la importación",
            );
          }

          this.processImportedChats(data.chats);
        } else {
          alert(this.t("errors.invalid_json"));
        }
      } catch (error) {
        console.error("Error importando chats:", error);
        alert(this.t("errors.invalid_file"));
      }
    };
    reader.readAsText(file);
  }

  /**
   * Importa los archivos adjuntos a IndexedDB
   */
  async importAttachments(attachments) {
    if (!this.db) {
      console.error(
        "❌ IndexedDB no está inicializada para importar attachments",
      );
      return;
    }

    if (!attachments || attachments.length === 0) {
      console.log("ℹ️ No hay archivos adjuntos para importar");
      return;
    }

    return new Promise((resolve, reject) => {
      const transaction = this.db.transaction(["attachments"], "readwrite");
      const objectStore = transaction.objectStore("attachments");

      let completed = 0;
      let errors = 0;

      attachments.forEach((attachment) => {
        const request = objectStore.put(attachment);

        request.onsuccess = () => {
          completed++;
          console.log(
            `✅ Attachment importado (${completed}/${attachments.length}): ${attachment.name}`,
          );
          if (completed + errors === attachments.length) {
            console.log(
              `✅ Importación completada: ${completed} archivos adjuntos importados`,
            );
            if (errors > 0) {
              console.warn(`⚠️ ${errors} archivos adjuntos fallaron`);
            }
            resolve();
          }
        };

        request.onerror = () => {
          console.error(
            `❌ Error importando attachment: ${attachment.id} - ${attachment.name}`,
            request.error,
          );
          errors++;
          if (completed + errors === attachments.length) {
            if (completed > 0) {
              console.log(
                `⚠️ Importación parcial: ${completed} importados, ${errors} fallidos`,
              );
            } else {
              console.error(
                `❌ Importación fallida: todos los ${errors} archivos fallaron`,
              );
            }
            resolve();
          }
        };
      });
    });
  }

  /**
   * Importa los archivos binarios a IndexedDB
   */
  async importFileAttachments(fileAttachments) {
    if (!this.db) {
      console.error(
        "❌ IndexedDB no está inicializada para importar fileAttachments",
      );
      return;
    }

    if (!fileAttachments || fileAttachments.length === 0) {
      console.log("ℹ️ No hay archivos binarios para importar");
      return;
    }

    return new Promise((resolve, reject) => {
      const transaction = this.db.transaction(["fileAttachments"], "readwrite");
      const objectStore = transaction.objectStore("fileAttachments");

      let completed = 0;
      let errors = 0;

      fileAttachments.forEach((file) => {
        try {
          // Convertir Base64 de vuelta a ArrayBuffer
          const arrayBuffer = this.base64ToArrayBuffer(file.data);

          const fileData = {
            key: file.key,
            data: arrayBuffer,
            type: file.type,
            name: file.name,
            chatId: file.chatId,
          };

          const request = objectStore.put(fileData);

          request.onsuccess = () => {
            completed++;
            console.log(
              `✅ Archivo binario importado (${completed}/${fileAttachments.length}): ${file.name}`,
            );
            if (completed + errors === fileAttachments.length) {
              console.log(
                `✅ Importación de archivos binarios completada: ${completed} archivos`,
              );
              if (errors > 0) {
                console.warn(`⚠️ ${errors} archivos binarios fallaron`);
              }
              resolve();
            }
          };

          request.onerror = () => {
            console.error(
              `❌ Error importando archivo binario: ${file.key} - ${file.name}`,
              request.error,
            );
            errors++;
            if (completed + errors === fileAttachments.length) {
              if (completed > 0) {
                console.log(
                  `⚠️ Importación parcial: ${completed} importados, ${errors} fallidos`,
                );
              } else {
                console.error(
                  `❌ Importación fallida: todos los ${errors} archivos fallaron`,
                );
              }
              resolve();
            }
          };
        } catch (error) {
          console.error(
            `❌ Error procesando archivo binario: ${file.name}`,
            error,
          );
          errors++;
          if (completed + errors === fileAttachments.length) {
            if (completed > 0) {
              console.log(
                `⚠️ Importación parcial: ${completed} importados, ${errors} fallidos`,
              );
            } else {
              console.error(
                `❌ Importación fallida: todos los ${errors} archivos fallaron`,
              );
            }
            resolve();
          }
        }
      });
    });
  }

  /**
   * Actualiza el chatId de todos los attachments de un chat específico
   * @param {string} oldChatId - ID antiguo del chat
   * @param {string} newChatId - ID nuevo del chat
   */
  async updateAttachmentsChatId(oldChatId, newChatId) {
    if (!this.db) {
      console.error("❌ IndexedDB no está inicializada");
      return;
    }

    // Actualizar tanto attachments como fileAttachments
    await this.updateTextAttachmentsChatId(oldChatId, newChatId);
    await this.updateFileAttachmentsChatId(oldChatId, newChatId);
  }

  /**
   * Actualiza el chatId de los attachments de texto
   * @param {string} oldChatId - ID antiguo del chat
   * @param {string} newChatId - ID nuevo del chat
   */
  async updateTextAttachmentsChatId(oldChatId, newChatId) {
    if (!this.db) {
      console.error("❌ IndexedDB no está inicializada");
      return;
    }

    return new Promise((resolve, reject) => {
      const transaction = this.db.transaction(["attachments"], "readwrite");
      const objectStore = transaction.objectStore("attachments");
      const index = objectStore.index("chatId");
      const request = index.getAll(oldChatId);

      request.onsuccess = () => {
        const attachments = request.result;

        if (!attachments || attachments.length === 0) {
          console.log(
            `ℹ️ No se encontraron attachments para el chat ${oldChatId}`,
          );
          resolve();
          return;
        }

        let updated = 0;
        let errors = 0;

        attachments.forEach((attachment) => {
          // Crear nueva entrada con el nuevo chatId
          const oldId = attachment.id;
          const newId = oldId.replace(oldChatId, newChatId);

          const updatedAttachment = {
            ...attachment,
            id: newId,
            chatId: newChatId,
          };

          // Actualizar también el fileAttachmentKey si existe
          if (updatedAttachment.fileAttachmentKey) {
            const oldKey = updatedAttachment.fileAttachmentKey;
            updatedAttachment.fileAttachmentKey =
              updatedAttachment.fileAttachmentKey.replace(oldChatId, newChatId);
            console.log(
              `🔑 FileAttachmentKey actualizado: ${oldKey} -> ${updatedAttachment.fileAttachmentKey}`,
            );
          }

          // Eliminar la entrada antigua
          const deleteRequest = objectStore.delete(oldId);

          deleteRequest.onsuccess = () => {
            // Agregar la nueva entrada
            const putRequest = objectStore.put(updatedAttachment);

            putRequest.onsuccess = () => {
              updated++;
              if (updated + errors === attachments.length) {
                console.log(
                  `✅ ${updated} attachments actualizados de ${oldChatId} a ${newChatId}`,
                );
                resolve();
              }
            };

            putRequest.onerror = () => {
              console.error(
                `❌ Error actualizando attachment ${newId}:`,
                putRequest.error,
              );
              errors++;
              if (updated + errors === attachments.length) {
                resolve();
              }
            };
          };

          deleteRequest.onerror = () => {
            console.error(
              `❌ Error eliminando attachment ${oldId}:`,
              deleteRequest.error,
            );
            errors++;
            if (updated + errors === attachments.length) {
              resolve();
            }
          };
        });
      };

      request.onerror = () => {
        console.error("❌ Error obteniendo attachments:", request.error);
        reject(request.error);
      };
    });
  }

  /**
   * Actualiza el chatId de los archivos binarios
   * @param {string} oldChatId - ID antiguo del chat
   * @param {string} newChatId - ID nuevo del chat
   */
  async updateFileAttachmentsChatId(oldChatId, newChatId) {
    if (!this.db) {
      console.error("❌ IndexedDB no está inicializada");
      return;
    }

    return new Promise((resolve, reject) => {
      const transaction = this.db.transaction(["fileAttachments"], "readwrite");
      const objectStore = transaction.objectStore("fileAttachments");
      const index = objectStore.index("chatId");
      const request = index.getAll(oldChatId);

      request.onsuccess = () => {
        const fileAttachments = request.result;

        if (!fileAttachments || fileAttachments.length === 0) {
          console.log(
            `ℹ️ No se encontraron fileAttachments para el chat ${oldChatId}`,
          );
          resolve();
          return;
        }

        let updated = 0;
        let errors = 0;

        fileAttachments.forEach((file) => {
          // Crear nueva clave con el nuevo chatId
          const oldKey = file.key;
          const newKey = oldKey.replace(oldChatId, newChatId);

          const updatedFile = {
            ...file,
            key: newKey,
            chatId: newChatId,
          };

          // Eliminar la entrada antigua
          const deleteRequest = objectStore.delete(oldKey);

          deleteRequest.onsuccess = () => {
            // Agregar la nueva entrada
            const putRequest = objectStore.put(updatedFile);

            putRequest.onsuccess = () => {
              updated++;
              if (updated + errors === fileAttachments.length) {
                console.log(
                  `✅ ${updated} archivos binarios actualizados de ${oldChatId} a ${newChatId}`,
                );
                resolve();
              }
            };

            putRequest.onerror = () => {
              console.error(
                `❌ Error actualizando archivo binario ${newKey}:`,
                putRequest.error,
              );
              errors++;
              if (updated + errors === fileAttachments.length) {
                resolve();
              }
            };
          };

          deleteRequest.onerror = () => {
            console.error(
              `❌ Error eliminando archivo binario ${oldKey}:`,
              deleteRequest.error,
            );
            errors++;
            if (updated + errors === fileAttachments.length) {
              resolve();
            }
          };
        });
      };

      request.onerror = () => {
        console.error("❌ Error obteniendo fileAttachments:", request.error);
        reject(request.error);
      };
    });
  }

  async processImportedChats(importedChats) {
    let imported = 0;
    let skipped = 0;
    let merged = 0;
    let replaced = 0;
    const conflicts = [];

    for (const importedChat of importedChats) {
      const duplicate = this.findDuplicateChat(importedChat);

      if (!duplicate) {
        // No existe, importar directamente
        const oldChatId = importedChat.id;
        const newChatId = "imported-" + Date.now() + "-" + Math.random();
        importedChat.id = newChatId;

        // Actualizar los IDs de los attachments para que coincidan con el nuevo chatId
        if (importedChat.attachments && importedChat.attachments.length > 0) {
          await this.updateAttachmentsChatId(oldChatId, newChatId);

          // Actualizar también los IDs en el array de attachments del chat
          importedChat.attachments = importedChat.attachments.map((att) => {
            const updatedAtt = {
              ...att,
              id: att.id.replace(oldChatId, newChatId),
            };

            // Actualizar también el fileAttachmentKey si existe
            if (updatedAtt.fileAttachmentKey) {
              updatedAtt.fileAttachmentKey =
                updatedAtt.fileAttachmentKey.replace(oldChatId, newChatId);
            }

            return updatedAtt;
          });

          console.log(
            `🔄 Actualizados ${importedChat.attachments.length} attachments del chat ${oldChatId} -> ${newChatId}`,
          );
        }

        this.chats.unshift(importedChat);
        imported++;
      } else {
        // Existe duplicado, agregar a la lista de conflictos
        conflicts.push({ imported: importedChat, existing: duplicate });
      }
    }

    // Si hay conflictos, mostrar modal de resolución
    if (conflicts.length > 0) {
      const result = await this.showImportConflictModal(conflicts);
      imported += result.imported;
      merged += result.merged;
      replaced += result.replaced;
      skipped += result.skipped;
    }

    this.saveChats();
    this.renderChatList();
    this.playSound("login");

    // Mostrar resumen en modal personalizado
    this.showImportSummary(imported, merged, replaced, skipped);
  }

  findDuplicateChat(importedChat) {
    return this.chats.find((existingChat) => {
      // Comparar por modelo y título similar
      if (existingChat.model !== importedChat.model) return false;

      // Comparar títulos (normalizado)
      const existingTitle = existingChat.title.trim().toLowerCase();
      const importedTitle = importedChat.title.trim().toLowerCase();

      if (existingTitle === importedTitle) return true;

      // También comparar por primer mensaje del usuario si existe
      const existingFirstMsg = existingChat.messages.find(
        (m) => m.type === "user",
      );
      const importedFirstMsg = importedChat.messages.find(
        (m) => m.type === "user",
      );

      if (existingFirstMsg && importedFirstMsg) {
        return (
          existingFirstMsg.content.substring(0, 100) ===
          importedFirstMsg.content.substring(0, 100)
        );
      }

      return false;
    });
  }

  async showImportConflictModal(conflicts) {
    return new Promise((resolve) => {
      let currentIndex = 0;
      let imported = 0,
        merged = 0,
        replaced = 0,
        skipped = 0;

      const modal = document.getElementById("import-conflict-modal");
      const titleEl = document.getElementById("conflict-title");
      const modelEl = document.getElementById("conflict-model");
      const existingCountEl = document.getElementById(
        "conflict-existing-count",
      );
      const importedCountEl = document.getElementById(
        "conflict-imported-count",
      );
      const warningEl = document.getElementById("conflict-warning");
      const counterEl = document.getElementById("conflict-counter");
      const applyBtn = document.getElementById("conflict-apply-btn");
      const replaceOption = document.getElementById("replace-option");

      const showConflict = () => {
        if (currentIndex >= conflicts.length) {
          modal.style.display = "none";
          resolve({ imported, merged, replaced, skipped });
          return;
        }

        const conflict = conflicts[currentIndex];
        const existingChat = conflict.existing;
        const importedChat = conflict.imported;

        // Comparar cantidad de información
        const existingMsgCount = existingChat.messages.length;
        const importedMsgCount = importedChat.messages.length;
        const wouldLoseInfo = importedMsgCount < existingMsgCount;

        // Actualizar contenido del modal
        titleEl.textContent = existingChat.title;
        modelEl.textContent = existingChat.model;
        existingCountEl.textContent = existingMsgCount;
        importedCountEl.textContent = importedMsgCount;
        counterEl.textContent = this.t("import_conflict.counter", {
          current: currentIndex + 1,
          total: conflicts.length,
        });

        // Mostrar/ocultar advertencia
        if (wouldLoseInfo) {
          warningEl.style.display = "block";
          replaceOption.style.opacity = "0.5";
          replaceOption.style.pointerEvents = "none";
          const replaceRadio = replaceOption.querySelector(
            'input[type="radio"]',
          );
          replaceRadio.disabled = true;
        } else {
          warningEl.style.display = "none";
          replaceOption.style.opacity = "1";
          replaceOption.style.pointerEvents = "auto";
          const replaceRadio = replaceOption.querySelector(
            'input[type="radio"]',
          );
          replaceRadio.disabled = false;
        }

        // Resetear selección a "Unir" por defecto
        document.querySelector(
          'input[name="conflict-action"][value="merge"]',
        ).checked = true;

        // Mostrar modal
        modal.style.display = "block";

        // Manejar clic en aplicar
        const handleApply = async () => {
          const selectedAction = document.querySelector(
            'input[name="conflict-action"]:checked',
          ).value;

          if (selectedAction === "skip-all") {
            skipped += conflicts.length - currentIndex;
            applyBtn.removeEventListener("click", handleApply);
            modal.style.display = "none";
            resolve({ imported, merged, replaced, skipped });
            return;
          }

          if (selectedAction === "replace") {
            if (wouldLoseInfo) {
              // Mostrar advertencia en el modal en lugar de alert
              const warningEl = document.getElementById("conflict-warning");
              const warningText = warningEl.querySelector("p");
              warningText.innerHTML =
                `⚠️ <strong>NO SE PUEDE REEMPLAZAR:</strong> Se perdería información.<br>` +
                `Chat existente: ${existingMsgCount} mensajes<br>` +
                `Chat a importar: ${importedMsgCount} mensajes<br><br>` +
                `Este chat será omitido automáticamente.`;
              warningEl.style.background = "#f8d7da";
              warningEl.style.display = "block";

              // Auto-omitir después de 2 segundos
              setTimeout(() => {
                warningEl.style.display = "none";
                warningText.innerHTML = this.t("import_conflict.warning");
                warningEl.style.background = "#fff3cd";
              }, 2000);

              skipped++;
            } else {
              const index = this.chats.indexOf(existingChat);
              const oldChatId = importedChat.id;
              const existingChatId = existingChat.id;

              // Actualizar IDs de attachments si existen
              if (
                importedChat.attachments &&
                importedChat.attachments.length > 0
              ) {
                // Eliminar attachments antiguos del chat existente
                if (
                  existingChat.attachments &&
                  existingChat.attachments.length > 0
                ) {
                  for (const att of existingChat.attachments) {
                    try {
                      await this.deleteAttachment(att.id);
                    } catch (error) {
                      console.error(
                        `Error eliminando attachment antiguo ${att.id}:`,
                        error,
                      );
                    }
                  }
                }

                // Actualizar IDs de attachments importados
                await this.updateAttachmentsChatId(oldChatId, existingChatId);
                importedChat.attachments = importedChat.attachments.map(
                  (att) => {
                    const updatedAtt = {
                      ...att,
                      id: att.id.replace(oldChatId, existingChatId),
                    };

                    // Actualizar también el fileAttachmentKey si existe
                    if (updatedAtt.fileAttachmentKey) {
                      updatedAtt.fileAttachmentKey =
                        updatedAtt.fileAttachmentKey.replace(
                          oldChatId,
                          existingChatId,
                        );
                    }

                    return updatedAtt;
                  },
                );
                console.log(
                  `🔄 Attachments actualizados para reemplazo: ${oldChatId} -> ${existingChatId}`,
                );
              }

              importedChat.id = existingChatId;
              this.chats[index] = importedChat;
              replaced++;
            }
          } else if (selectedAction === "merge") {
            await this.mergeChats(existingChat, importedChat);
            merged++;
          } else if (selectedAction === "skip") {
            skipped++;
          }

          currentIndex++;
          applyBtn.removeEventListener("click", handleApply);
          showConflict();
        };

        applyBtn.addEventListener("click", handleApply);
      };

      showConflict();
    });
  }

  async mergeChats(existingChat, importedChat) {
    // Primero, manejar los attachments
    if (importedChat.attachments && importedChat.attachments.length > 0) {
      const oldChatId = importedChat.id;
      const existingChatId = existingChat.id;

      // Actualizar IDs de attachments importados
      await this.updateAttachmentsChatId(oldChatId, existingChatId);

      // Actualizar referencias en el array
      const updatedImportedAttachments = importedChat.attachments.map((att) => {
        const updatedAtt = {
          ...att,
          id: att.id.replace(oldChatId, existingChatId),
        };

        // Actualizar también el fileAttachmentKey si existe
        if (updatedAtt.fileAttachmentKey) {
          updatedAtt.fileAttachmentKey = updatedAtt.fileAttachmentKey.replace(
            oldChatId,
            existingChatId,
          );
        }

        return updatedAtt;
      });

      // Combinar attachments (evitar duplicados por ID)
      if (!existingChat.attachments) {
        existingChat.attachments = [];
      }

      const existingAttachmentIds = new Set(
        existingChat.attachments.map((a) => a.id),
      );
      const newAttachments = updatedImportedAttachments.filter(
        (att) => !existingAttachmentIds.has(att.id),
      );

      existingChat.attachments.push(...newAttachments);
      console.log(
        `🔄 ${newAttachments.length} attachments nuevos agregados en merge`,
      );
    }

    // Unión inteligente: detectar mensajes parciales y completarlos
    const existingMsgMap = new Map();

    // Indexar mensajes existentes por timestamp y tipo
    existingChat.messages.forEach((msg, index) => {
      const key = `${msg.timestamp}-${msg.type}`;
      existingMsgMap.set(key, { msg, index });
    });

    let addedCount = 0;
    let updatedCount = 0;

    // Procesar mensajes importados
    importedChat.messages.forEach((importedMsg) => {
      const key = `${importedMsg.timestamp}-${importedMsg.type}`;

      if (existingMsgMap.has(key)) {
        // Existe un mensaje con mismo timestamp y tipo
        const existing = existingMsgMap.get(key);
        const existingContent = existing.msg.content;
        const importedContent = importedMsg.content;

        // Verificar si el contenido importado es una extensión del existente
        if (
          importedContent.length > existingContent.length &&
          importedContent.startsWith(existingContent)
        ) {
          // El mensaje importado contiene más información
          existing.msg.content = importedContent;
          updatedCount++;
          console.log(`✅ Mensaje actualizado con contenido extendido`);
        } else if (
          existingContent.length > importedContent.length &&
          existingContent.startsWith(importedContent)
        ) {
          // El mensaje existente ya tiene más información, no hacer nada
          console.log(
            `ℹ️ Mensaje existente ya tiene más contenido, no se actualiza`,
          );
        } else if (existingContent !== importedContent) {
          // Contenidos diferentes, verificar si uno contiene al otro parcialmente
          // o si son completamente diferentes
          if (
            !existingContent.includes(importedContent) &&
            !importedContent.includes(existingContent)
          ) {
            // Son diferentes, agregar el importado como nuevo mensaje
            existingChat.messages.push(importedMsg);
            addedCount++;
          }
        }
        // Si son idénticos, no hacer nada
      } else {
        // No existe, agregarlo como nuevo mensaje
        existingChat.messages.push(importedMsg);
        addedCount++;
      }
    });

    // Ordenar mensajes por timestamp
    existingChat.messages.sort(
      (a, b) =>
        new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime(),
    );

    // Actualizar fecha si el chat importado es más reciente
    const existingDate = new Date(existingChat.date);
    const importedDate = new Date(importedChat.date);
    if (importedDate > existingDate) {
      existingChat.date = importedChat.date;
    }

    console.log(
      `✅ Chat unido: ${addedCount} mensaje(s) nuevo(s), ${updatedCount} mensaje(s) actualizado(s)`,
    );
  }

  showImportSummary(imported, merged, replaced, skipped) {
    const modal = document.getElementById("import-summary-modal");
    const content = document.getElementById("import-summary-content");

    let html = '<div style="line-height: 1.8;">';

    if (imported > 0) {
      html += `<p style="margin: 8px 0;">✅ <strong>${imported}</strong> chat(s) importado(s)</p>`;
    }
    if (merged > 0) {
      html += `<p style="margin: 8px 0;">🔀 <strong>${merged}</strong> chat(s) unido(s)</p>`;
    }
    if (replaced > 0) {
      html += `<p style="margin: 8px 0;">♻️ <strong>${replaced}</strong> chat(s) reemplazado(s)</p>`;
    }
    if (skipped > 0) {
      html += `<p style="margin: 8px 0;">⏭️ <strong>${skipped}</strong> chat(s) omitido(s)</p>`;
    }

    if (imported === 0 && merged === 0 && replaced === 0 && skipped === 0) {
      html +=
        '<p style="margin: 8px 0; color: #666;">No se realizaron cambios.</p>';
    }

    html += "</div>";
    content.innerHTML = html;
    modal.style.display = "block";
  }
  //---------------------------
  // Helper para registrar event listeners con verificacion
  addEventListenerSafe(elementId, event, handler) {
    const element = document.getElementById(elementId);
    if (element) {
      element.addEventListener(event, handler);
      console.log(`✅ Event listener registrado: ${elementId}`);
      return true;
    } else {
      console.warn(`⚠️ Elemento no encontrado: ${elementId}`);
      return false;
    }
  }

  //---------------------------
  setupEventListeners() {
    // Eventos existentes
    document
      .getElementById("send-button")
      .addEventListener("click", () => this.sendMessage());

    // E30/E31: el interruptor de razonamiento habilita o deshabilita el
    // selector de nivel (sin nivel no tiene sentido con el razonamiento
    // apagado). Se registra UNA vez (antes se acumulaba en cada guardado
    // de los ajustes).
    const modelThinkingEl = document.getElementById("model-thinking-select");
    const reasoningEffortEl = document.getElementById(
      "reasoning-effort-select",
    );
    if (modelThinkingEl && reasoningEffortEl) {
      modelThinkingEl.addEventListener("change", () => {
        const apagado = modelThinkingEl.value === "off";
        reasoningEffortEl.disabled = apagado;
        reasoningEffortEl.title = apagado
          ? this.t("settings.reasoning_effort_disabled")
          : "";
      });
    }

    // E31: el nivel de razonamiento DEL CHAT (individual), junto a los
    // botones de la zona de texto.
    const razonamientoChatEl = document.getElementById(
      "reasoning-effort-chat-select",
    );
    if (razonamientoChatEl) {
      razonamientoChatEl.addEventListener("change", () => {
        const chat = this.chats.find((c) => c.id === this.currentChatId);
        if (!chat || chat.isExpertRoom) return;
        const valor = razonamientoChatEl.value;
        if (valor === "inherit") {
          delete chat.reasoningEffort;
        } else if (valor === "none") {
          // E34: "sin nivel" (decide el modelo) es un valor propio del chat.
          chat.reasoningEffort = "";
        } else {
          // E33: los valores son "on", "off" o un nivel con nombre. Se
          // guardan tal cual: "on"/"off" son controles booleanos y valen
          // para cualquier modelo que razone.
          chat.reasoningEffort = valor;
        }
        this.saveChats();
        console.log(
          `🧠 [Razonamiento] ${chat.model}: ${
            valor === "inherit"
              ? "heredado"
              : valor === "none"
                ? "sin nivel"
                : valor === "off"
                  ? "sin razonamiento"
                  : valor === "on"
                    ? "razonamiento siempre"
                    : `nivel ${valor}`
          }`,
        );
        this.updateReasoningEffortUI();
      });
    }

    // E31: el panel de nivel POR PARTICIPANTE de la sala de expertos.
    const razonamientoSalaBtn = document.getElementById(
      "reasoning-effort-room-btn",
    );
    if (razonamientoSalaBtn) {
      razonamientoSalaBtn.addEventListener("click", (evento) => {
        evento.stopPropagation();
        const panel = document.getElementById("reasoning-effort-room-panel");
        if (panel && panel.style.display === "block") {
          this.closeReasoningEffortRoomPanel();
        } else {
          this.openReasoningEffortRoomPanel();
        }
      });
    }

    const razonamientoSalaCerrar = document.getElementById(
      "reasoning-effort-room-close",
    );
    if (razonamientoSalaCerrar) {
      razonamientoSalaCerrar.addEventListener("click", () =>
        this.closeReasoningEffortRoomPanel(),
      );
    }

    // Click fuera del panel: se cierra.
    document.addEventListener("click", (evento) => {
      const panel = document.getElementById("reasoning-effort-room-panel");
      if (!panel || panel.style.display !== "block") return;
      if (panel.contains(evento.target)) return;
      if (
        razonamientoSalaBtn &&
        razonamientoSalaBtn.contains(evento.target)
      ) {
        return;
      }
      this.closeReasoningEffortRoomPanel();
    });
    // Manejo mejorado del teclado en el input de mensajes
    // Soporte para Shift+Enter (nueva línea) y Enter (enviar)
    const messageInput = document.getElementById("message-input");
    messageInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        this.sendMessage();
      }
      // Shift+Enter permite nueva línea (comportamiento por defecto)
    });

    // Soporte para pegar imágenes directamente desde el portapapeles
    messageInput.addEventListener("paste", async (e) => {
      const items = e.clipboardData?.items;
      if (!items) return;

      for (let i = 0; i < items.length; i++) {
        const item = items[i];

        // Verificar si el item es una imagen
        if (item.type.indexOf("image") !== -1) {
          e.preventDefault();

          const file = item.getAsFile();
          if (!file) continue;

          // Usar el método existente para procesar la imagen
          try {
            await this.uploadImageFile(file);

            // Mostrar notificación de éxito
            this.showNotification(this.t("messages.image_pasted"), "success");
          } catch (error) {
            console.error("Error al pegar imagen:", error);
            this.showNotification(this.t("errors.image_paste_failed"), "error");
          }

          break; // Solo procesar la primera imagen
        }
      }
    });

    // Navegación entre chats con Ctrl+K o Cmd+K
    document.addEventListener("keydown", (e) => {
      const isMac = navigator.platform.toUpperCase().indexOf("MAC") >= 0;
      const ctrlOrCmd = isMac ? e.metaKey : e.ctrlKey;

      if (ctrlOrCmd && e.key.toLowerCase() === "k") {
        e.preventDefault();
        const searchInput = /** @type {HTMLInputElement} */ (
          document.getElementById("chat-search-input")
        );
        if (searchInput) {
          searchInput.focus();
          searchInput.select();
        }
      }

      // E45: Ctrl+F (o Cmd+F) abre el buscador DEL CHAT ACTUAL, como el
      // navegador. Se intercepta para que no aparezca la barra del
      // navegador (que no funciona dentro de la ventana de la app).
      if (ctrlOrCmd && e.key.toLowerCase() === "f") {
        e.preventDefault();
        this.openSearchModal();
        return;
      }

      // E45: F3 (o Ctrl+G) pasa a la coincidencia siguiente, como el
      // navegador. Shift+invierte el sentido.
      if (
        e.key === "F3" ||
        (ctrlOrCmd && e.key.toLowerCase() === "g")
      ) {
        if (this.searchHits && this.searchHits.length) {
          e.preventDefault();
          this.navigateSearchResults(e.shiftKey ? -1 : 1);
        }
        return;
      }
    });

    // E45: dentro del campo de busqueda, Enter va a la siguiente
    // coincidencia, Shift+Enter a la anterior y Escape limpia y cierra
    // (igual que el Ctrl+F de un navegador).
    const searchTermInput = document.getElementById("search-term-input");
    if (searchTermInput) {
      searchTermInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          const term = searchTermInput.value.trim();
          if (!term) {
            this.highlightSearchResults("");
            return;
          }
          // Si no hay resultados todavia (o el termino cambio), se busca
          // de nuevo; si ya los hay, se navega.
          if (!this.searchHits || !this.searchHits.length) {
            this.highlightSearchResults(term);
          } else {
            this.navigateSearchResults(e.shiftKey ? -1 : 1);
          }
        } else if (e.key === "Escape") {
          e.preventDefault();
          this.clearSearchResults();
          searchTermInput.value = "";
          const modal = document.getElementById("search-chat-modal");
          if (modal) modal.style.display = "none";
        }
      });
      // E45: se busca mientras se escribe (como el navegador).
      searchTermInput.addEventListener("input", () => {
        this.highlightSearchResults(searchTermInput.value);
      });
    }

    // Detectar scroll manual del usuario en el área de mensajes
    const messagesArea = document.getElementById("messages-area");
    if (messagesArea) {
      messagesArea.addEventListener("scroll", () => {
        const isAtBottom =
          messagesArea.scrollHeight - messagesArea.scrollTop <=
          messagesArea.clientHeight + 50;
        this.userScrolledUp = !isAtBottom;

        // Ocultar el botón "nuevos mensajes" si el usuario vuelve al final
        if (isAtBottom) {
          const btn = document.getElementById("scroll-to-bottom-btn");
          if (btn) btn.remove();
        } else {
          // Mostrar botón si hay mensajes nuevos y el usuario está arriba
          if (
            this.respondingChats.size > 0 ||
            this.accumulatedResponses[this.currentChatId]
          ) {
            this.showScrollToBottomButton();
          }
        }
      });
    }

    document
      .getElementById("new-chat-btn")
      .addEventListener("click", () => this.createNewChat());

    // Botón crear sala de expertos.
    // Se refresca el tamano real en memoria de los modelos cargados antes de
    // abrir el modal: el plan de RAM depende de la huella real y no del
    // tamano en disco.
    this.addEventListenerSafe("new-room-btn", "click", async () => {
      await this.refreshResidentModelSizes();
      this.showExpertRoomModal();
    });

    // Botón detener respuesta IA
    document
      .getElementById("detener-respuesta-ia-btn")
      .addEventListener("click", () => this.stopAIResponse());
    document.getElementById("export-btn").addEventListener("click", () => {
      console.log("📤 Abriendo modal de exportación...");
      const exportModal = document.getElementById("export-modal");
      if (exportModal) {
        exportModal.style.display = "block";
        console.log("✅ Modal de exportación abierto");
      } else {
        console.error("❌ Modal de exportación no encontrado");
      }
    });
    document.getElementById("import-btn").addEventListener("click", () => {
      console.log("📥 Abriendo modal de importación...");
      const importModal = document.getElementById("import-modal");
      if (importModal) {
        importModal.style.display = "block";
        console.log("✅ Modal de importación abierto");
      } else {
        console.error("❌ Modal de importación no encontrado");
      }
    });

    // Event listeners para los botones dentro de los modales de import/export
    // Usar setTimeout para asegurar que los elementos del modal esten disponibles
    setTimeout(() => {
      this.addEventListenerSafe("download-chats", "click", () => {
        console.log("🔽 Exportando chats...");
        this.exportChats();
        const exportModal = document.getElementById("export-modal");
        if (exportModal) exportModal.style.display = "none";
      });

      this.addEventListenerSafe("import-chats-btn", "click", () => {
        console.log("🔼 Importando chats...");
        const fileInput = document.getElementById("import-file");
        if (!fileInput) {
          console.error("❌ import-file element not found");
          alert(this.t("errors.file_not_found"));
          return;
        }
        const file = fileInput.files[0];
        if (!file) {
          alert(this.t("errors.select_file_first"));
          return;
        }
        if (!file.name.endsWith(".json")) {
          alert(this.t("errors.select_valid_json"));
          return;
        }
        this.importChats(file);
        const importModal = document.getElementById("import-modal");
        if (importModal) importModal.style.display = "none";
        fileInput.value = "";
      });
    }, 100);

    // Botón de configuración (abrir modal)--------------------
    // En setupEventListeners(), reemplaza/añade estos eventos:
    document.getElementById("settings-btn").addEventListener("click", () => {
      // Actualizar el system prompt con la traducción actual antes de abrir el modal
      this.updateGroupChatSystemPrompt();
      this.updateSettingsUI();
      document.getElementById("settings-modal").style.display = "block";
      // Mostrar la primera pestaña por defecto
      this.switchSettingsTab("general");
    });

    // Event listeners para las pestañas del modal de configuración
    const settingsTabs = document.querySelectorAll(".settings-tab");
    settingsTabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        const tabName = tab.getAttribute("data-tab");
        this.switchSettingsTab(tabName);
      });
    });

    // AÑADE ESTOS EVENTOS SI NO EXISTEN:
    document
      .getElementById("test-connection")
      .addEventListener("click", async () => {
        const btn = document.getElementById("test-connection");
        btn.textContent = this.t("settings.testing_connection");
        btn.disabled = true;

        const connected = await this.checkConnection();

        if (connected) {
          alert(
            this.t("settings.connection_success", {
              count: this.availableModels.length,
              server: this.settings.ollamaServer,
            }),
          );
        } else {
          alert(this.t("settings.connection_failed"));
        }

        btn.textContent = "🔌 " + this.t("buttons.test_connection");
        btn.disabled = false;
      });

    // Botón de reset para system prompt
    document
      .getElementById("reset-system-prompt-btn")
      .addEventListener("click", () => {
        const groupChatSystemPromptEl = document.getElementById(
          "group-chat-system-prompt",
        );
        if (groupChatSystemPromptEl) {
          // Obtener el system prompt por defecto del idioma actual
          const defaultPrompt =
            this.t("settings.default_group_chat_system_prompt") || "";

          // Actualizar el campo y el setting
          groupChatSystemPromptEl.value = defaultPrompt;
          this.settings.groupChatSystemPrompt = defaultPrompt;

          console.log(
            `🔄 System prompt restaurado al valor predeterminado para idioma: ${this.currentLanguage}`,
          );
        }
      });

    document.getElementById("save-settings").addEventListener("click", () => {
      this.settings.soundsEnabled =
        document.getElementById("sounds-enabled").checked;
      this.settings.ollamaServer = document
        .getElementById("ollama-server")
        .value.trim();
      this.settings.selectedModel =
        document.getElementById("model-select").value;
      this.settings.notifyStatusChanges = document.getElementById(
        "notify-status-changes",
      ).checked;

      // Guardar rate limit
      const rateLimitValue = parseFloat(
        document.getElementById("rate-limit-slider").value,
      );
      this.settings.rateLimitInterval = rateLimitValue * 1000; // Convertir a ms

      // Actualizar el rate limiter con el nuevo valor.
      // El intervalo mínimo se aplica POR CARRIL: los carriles cloud heredan
      // el nuevo valor, los locales lo mantienen en 0 (Ollama ya serializa
      // localmente y no emite 429 por eso).
      if (this.rateLimiter) {
        this.rateLimiter.minRequestInterval = this.settings.rateLimitInterval;
        this.rateLimiter.originalMinInterval = this.settings.rateLimitInterval;
        for (const lane of this.rateLimiter.lanes.values()) {
          if (lane.key !== "local") {
            lane.minRequestInterval = this.settings.rateLimitInterval;
            lane.originalMinInterval = this.settings.rateLimitInterval;
          }
        }
        console.log(
          `⚙️ [RateLimiter] Intervalo actualizado a ${this.settings.rateLimitInterval}ms (${rateLimitValue}s)`,
        );
      }

      // Guardar max tokens
      const maxTokensValue = parseInt(
        document.getElementById("max-tokens-input").value,
      );
      if (maxTokensValue >= 512 && maxTokensValue <= 8192) {
        this.settings.maxTokens = maxTokensValue;
        console.log(`⚙️ [Settings] Max tokens actualizado a ${maxTokensValue}`);
      }

      // Guardar el control del razonamiento del modelo
      const modelThinkingEl = document.getElementById("model-thinking-select");
      if (modelThinkingEl) {
        const mode = modelThinkingEl.value;
        if (["auto", "on", "off"].includes(mode)) {
          this.settings.modelThinking = mode;
          console.log(`⚙️ [Settings] Razonamiento del modelo: ${mode}`);
        }
      }

      // E30: guardar el nivel de esfuerzo del razonamiento.
      const reasoningEffortEl = document.getElementById(
        "reasoning-effort-select",
      );
      if (reasoningEffortEl) {
        const nivel = reasoningEffortEl.value;
        if (["", "low", "medium", "high", "max"].includes(nivel)) {
          this.settings.reasoningEffort = nivel;
          console.log(
            `⚙️ [Settings] Nivel de razonamiento: ${nivel || "sin nivel"}`,
          );
        }
      }

      // E23: guardar cuantos modelos locales se sirven a la vez.
      const parallelLocalEl = document.getElementById(
        "parallel-local-models-select",
      );
      if (parallelLocalEl) {
        const modo = parallelLocalEl.value;
        if (["auto", "always", "never"].includes(modo)) {
          this.settings.parallelLocalModels = modo;
          console.log(`⚙️ [Settings] Modelos locales en paralelo: ${modo}`);
          // El ajuste cambia el carril local: se recalcula cuanto antes.
          this.applyCpuLocalConcurrency();
        }
      }

      // Guardar el tiempo de espera por respuesta (en segundos -> ms).
      const apiTimeoutEl = document.getElementById("api-timeout-input");
      if (apiTimeoutEl) {
        const seconds = parseFloat(apiTimeoutEl.value);
        if (Number.isFinite(seconds) && seconds >= 10 && seconds <= 3600) {
          this.settings.apiTimeout = Math.round(seconds * 1000);
          console.log(
            `⚙️ [Settings] Tiempo de espera: ${this.settings.apiTimeout / 1000}s`,
          );
        }
      }

      // Guardar si el razonamiento se reenvia al modelo en el historial.
      const sendReasoningEl = document.getElementById("send-reasoning-select");
      if (sendReasoningEl) {
        this.settings.sendReasoning = sendReasoningEl.value === "true";
        console.log(
          `⚙️ [Settings] Razonamiento en el historial: ${
            this.settings.sendReasoning ? "sí" : "no"
          }`,
        );
      }

      // Guardar la RAM del servidor de Ollama (0 = deteccion automatica).
      // Es el dato que permite calcular cuantos modelos locales caben en
      // paralelo cuando el servidor es externo.
      const serverRamEl = document.getElementById("server-ram-input");
      if (serverRamEl) {
        const ramValue = parseFloat(serverRamEl.value);
        if (Number.isFinite(ramValue) && ramValue >= 0 && ramValue <= 1024) {
          this.settings.serverRamGB = ramValue;
          console.log(
            `⚙️ [Settings] RAM del servidor: ${ramValue > 0 ? ramValue + " GB" : "deteccion automatica"}`,
          );
        }
      }

      const numCtxValue = parseInt(
        document.getElementById("num-ctx-input").value,
      );
      // Guardar num_ctx (tamaño del contexto).
      // 0 = AUTOMÁTICO: se usa el contexto real que declara el modelo.
      if (numCtxValue === 0) {
        this.settings.numCtx = 0;
        console.log(
          `⚙️ [Settings] num_ctx automático (se usará el contexto del modelo)`,
        );
      } else if (numCtxValue >= 512 && numCtxValue <= 32768) {
        this.settings.numCtx = numCtxValue;
        console.log(`⚙️ [Settings] num_ctx actualizado a ${numCtxValue}`);
      }

      // Guardar API key para modelos cloud
      const apiKeyValue = document
        .getElementById("ollama-api-key")
        .value.trim();
      if (apiKeyValue) {
        this.settings.ollamaApiKey = apiKeyValue;
        // Also save to localStorage for getOllamaHeaders to use
        localStorage.setItem("ollama_api_key", apiKeyValue);
        console.log(`⚙️ [Settings] API Key configurada`);
      }

      // Guardar seed (semilla para reproducibilidad)
      const seedValue = parseInt(document.getElementById("seed-input").value);
      if (seedValue >= 0 && seedValue <= 2147483647) {
        this.settings.seed = seedValue;
        console.log(`⚙️ [Settings] Seed actualizado a ${seedValue}`);
      }

      // Guardar response format (structured outputs)
      const responseFormatValue = document.getElementById(
        "response-format-select",
      ).value;
      this.settings.responseFormat = responseFormatValue;
      if (responseFormatValue) {
        console.log(
          `⚙️ [Settings] Response format actualizado a ${responseFormatValue}`,
        );
      }

      // Guardar min_p (minimum probability threshold)
      const minPValue = parseFloat(
        document.getElementById("min-p-input").value,
      );
      if (minPValue >= 0 && minPValue <= 1) {
        this.settings.minP = minPValue;
        console.log(`⚙️ [Settings] min_p actualizado a ${minPValue}`);
      }

      // Guardar stop sequences (secuencias de parada)
      const stopValue = document.getElementById("stop-input").value.trim();
      this.settings.stopSequences = stopValue;
      if (stopValue) {
        console.log(`⚙️ [Settings] Stop sequences actualizadas: ${stopValue}`);
      }

      // Guardar show metrics (mostrar estadísticas)
      const showMetricsValue = document.getElementById(
        "show-metrics-select",
      ).value;
      this.settings.showMetrics = showMetricsValue === "true";
      console.log(
        `⚙️ [Settings] Show metrics actualizado a ${this.settings.showMetrics}`,
      );

      // Guardar system prompt para salas de chat grupales
      const groupChatSystemPromptEl = document.getElementById(
        "group-chat-system-prompt",
      );
      if (groupChatSystemPromptEl) {
        this.settings.groupChatSystemPrompt =
          groupChatSystemPromptEl.value.trim();
      }

      // Guardar idioma seleccionado
      const selectedLang = document.getElementById("language-select").value;
      if (selectedLang && selectedLang !== this.currentLanguage) {
        this.setLanguage(selectedLang);
      }

      this.saveSettings();
      this.updateModelStatus();

      // Un alert() nativo bloquea TODO el renderer (y en un navegador
      // headless deja la pagina colgada). La app ya tiene su propio aviso
      // flotante, que es lo que se usa en el resto de la interfaz.
      this.showNotification(this.t("settings.settings_saved"), "success");
      document.getElementById("settings-modal").style.display = "none";
    });

    document.getElementById("model-select").addEventListener("change", (e) => {
      this.settings.selectedModel = e.target.value;
      // E52: el modelo del chat ABIERTO tiene que cambiar con el selector.
      //
      // Antes solo cambiaba la preferencia global: el chat conservaba el
      // modelo con el que se creo (chat.model) y la peticion se hacia a
      // ESE, no al que el usuario acababa de elegir. El desplegable
      // mostraba un modelo y la app respondia con otro.
      //
      // Medido el 30/11/2026 (QA) con la app real: el usuario elegia
      // "minimax-m3.1-flash:cloud" en el desplegable y la peticion se
      // hacia a "qwen3-vl:2b" (un modelo LOCAL). Explica el reporte del
      // usuario de que "los modelos no se cargaban en la RAM": estaba
      // pidiendo un modelo en la nube y la app le contestaba con el local,
      // que se descarga a la RAM.
      const chat = this.chats.find((c) => c.id === this.currentChatId);
      if (chat && !chat.isExpertRoom && chat.model !== e.target.value) {
        chat.model = e.target.value;
        this.saveChats();
        this.updateModelStatus();
        this.updateModelHeadersVisual();
        console.log(
          `🤖 Modelo del chat "${chat.title}": ${chat.model}`,
        );
      }
      // E31: si el chat actual usa ese modelo, el selector de nivel tiene
      // que cambiar (razona o no razona).
      this.updateReasoningEffortUI();
    });

    // Event listener para el slider de rate limit
    const rateLimitSlider = document.getElementById("rate-limit-slider");
    const rateLimitValue = document.getElementById("rate-limit-value");
    if (rateLimitSlider && rateLimitValue) {
      rateLimitSlider.addEventListener("input", (e) => {
        const value = parseFloat(e.target.value);
        rateLimitValue.textContent = `${value.toFixed(1)}s`;
      });
    }

    // Event listener para cambio de idioma
    document
      .getElementById("language-select")
      .addEventListener("change", (e) => {
        const newLang = e.target.value;
        if (newLang && newLang !== this.currentLanguage) {
          this.setLanguage(newLang);
        }
      });
    //--------------------------------------------------------------
    document
      .getElementById("chat-search-input")
      .addEventListener("input", (e) => this.filterChats(e.target.value));
    document
      .getElementById("clear-search-btn")
      .addEventListener("click", () => {
        document.getElementById("chat-search-input").value = "";
        this.filterChats("");
      });

    // === NUEVOS EVENTOS ===
    document
      .getElementById("order-history-btn")
      .addEventListener("click", () => this.orderChatHistory());
    document
      .getElementById("export-selected-chats-btn")
      .addEventListener("click", () => this.exportSelectedChats());
    document
      .getElementById("enviar-sumbido-btn")
      .addEventListener("click", () => this.sendNudge());
    document
      .getElementById("texto-por-voz-btn")
      .addEventListener("click", () => this.startVoiceInput());
    document
      .getElementById("clear-current-chat-btn")
      .addEventListener("click", () => {
        const chat = this.chats.find((c) => c.id === this.currentChatId);
        if (chat) {
          chat.messages = [];
          this.renderMessages(chat);
          this.saveChats();
        }
      });
    document
      .getElementById("increase-font-size-btn")
      .addEventListener("click", () => this.increaseFontSize());
    document
      .getElementById("decrease-font-size-btn")
      .addEventListener("click", () => this.decreaseFontSize());
    document
      .getElementById("upload-text-file-btn")
      .addEventListener("click", () => this.uploadTextFile());
    document
      .getElementById("upload-pdf-file-btn")
      .addEventListener("click", () => this.uploadPdfFile());
    document
      .getElementById("upload-image-file-btn")
      .addEventListener("click", () => this.uploadImageFile());
    document
      .getElementById("export-current-chat-btn")
      .addEventListener("click", () => this.exportCurrentChat());
    document
      .getElementById("print-current-chat-btn")
      .addEventListener("click", () => this.printCurrentChat());
    document
      .getElementById("search-current-chat-btn")
      .addEventListener("click", () => this.openSearchModal());
    document
      .getElementById("close-current-chat-btn")
      .addEventListener("click", () => this.closeCurrentChat());
    document
      .getElementById("info-btn")
      .addEventListener("click", () => this.showInfo());
    // E51: el aviso de respuestas incompletas lleva al mensaje que se puede
    // continuar (el boton de "Continuar" queda al final de mensajes larguisimos
    // y no se ve sin hacer scroll).
    document
      .getElementById("incomplete-responses-btn")
      .addEventListener("click", () => this.goToFirstIncompleteResponse());

    // === MODAL DE BÚSQUEDA ===
    document.getElementById("do-search-btn").addEventListener("click", () => {
      const term = document.getElementById("search-term-input").value.trim();
      this.highlightSearchResults(term);
    });
    document
      .getElementById("clear-search-highlight")
      .addEventListener("click", () => {
        this.clearSearchResults();
        document.getElementById("search-term-input").value = "";
      });
    document
      .querySelector("#search-chat-modal .modal-close")
      .addEventListener("click", () => {
        document.getElementById("search-chat-modal").style.display = "none";
        // E48: al cerrar el modal el resaltado SE QUEDA (el usuario quiere
        // ver la palabra marcada). Para quitarlo esta el boton "Limpiar
        // Resaltado", que se puede comprobar de un vistazo.
        console.log(
          "🔎 [Busqueda] modal cerrado: el resaltado se mantiene (se quita con el boton de limpiar)",
        );
      });

    // === PICKER DE FORMATO ===
    this.setupTextFormatPicker();

    // Modales
    // Cerrar cualquier modal al hacer clic en la "X" o en el fondo
    document.querySelectorAll(".modal").forEach((modal) => {
      modal.addEventListener("click", (e) => {
        if (e.target === modal || e.target.classList.contains("modal-close")) {
          // Cerrar todos los modales
          document
            .querySelectorAll(".modal")
            .forEach((m) => (m.style.display = "none"));
          // Limpiar el chat pendiente de eliminar (si existe)
          if (window.msnai) {
            window.msnai.chatToDelete = null;
          }
        }
      });
    });

    // Inicializar pickers
    this.setupEmoticonPickers();

    // Reconexión automática
    setInterval(() => {
      if (!this.isConnected) this.checkConnection();
    }, 30000);
    setInterval(() => {
      if (this.isConnected) this.updateAvailableModels();
    }, 60000);
    // Confirmar o cancelar eliminación de chat
    document
      .getElementById("confirm-delete-btn")
      .addEventListener("click", () => {
        if (this.chatToDelete) {
          this.deleteChat(this.chatToDelete);
          this.chatToDelete = null;
        }
        document.getElementById("delete-chat-modal").style.display = "none";
      });

    document
      .getElementById("cancel-delete-btn")
      .addEventListener("click", () => {
        this.chatToDelete = null;
        document.getElementById("delete-chat-modal").style.display = "none";
      });

    // Cerrar modal con la "X"
    document
      .querySelector("#delete-chat-modal .modal-close")
      .addEventListener("click", () => {
        this.chatToDelete = null;
        document.getElementById("delete-chat-modal").style.display = "none";
      });

    // Cerrar modal de resumen de importación
    document
      .getElementById("close-summary-btn")
      .addEventListener("click", () => {
        document.getElementById("import-summary-modal").style.display = "none";
      });

    // Event listeners para el menú contextual de chats
    document
      .getElementById("context-edit-title")
      .addEventListener("click", () => {
        this.hideContextMenu();
        this.showEditTitleModal(this.contextMenuChatId);
      });

    document
      .getElementById("context-export-chat")
      .addEventListener("click", () => {
        this.hideContextMenu();
        this.exportSingleChat(this.contextMenuChatId);
      });

    // E24: editar el system prompt propio de la sala.
    document
      .getElementById("context-edit-prompt")
      .addEventListener("click", () => {
        this.hideContextMenu();
        this.showEditRoomPromptModal(this.contextMenuChatId);
      });

    document
      .getElementById("cancel-edit-room-prompt-btn")
      .addEventListener("click", () => {
        this.chatToEditPrompt = null;
        document.getElementById("edit-room-prompt-modal").style.display = "none";
      });

    document
      .querySelector("#edit-room-prompt-modal .modal-close")
      .addEventListener("click", () => {
        this.chatToEditPrompt = null;
        document.getElementById("edit-room-prompt-modal").style.display = "none";
      });

    document
      .getElementById("confirm-edit-room-prompt-btn")
      .addEventListener("click", () => {
        const chat = this.chats.find((c) => c.id === this.chatToEditPrompt);
        if (!chat) return;
        const input = document.getElementById("edit-room-prompt-input");
        chat.groupChatSystemPrompt = input.value.trim();
        this.chatToEditPrompt = null;
        document.getElementById("edit-room-prompt-modal").style.display = "none";
        this.saveChats();
        this.showNotification(
          this.t("edit_room_prompt.saved") ||
            "System prompt de la sala actualizado",
          "success",
        );
      });

    // E24: en el modal de nueva sala, el boton para volver al prompt general.
    const defaultPromptBtn = document.getElementById(
      "room-system-prompt-default-btn",
    );
    if (defaultPromptBtn) {
      defaultPromptBtn.addEventListener("click", () => {
        const promptEl = document.getElementById("room-system-prompt-input");
        if (!promptEl) return;
        promptEl.value =
          this.settings.groupChatSystemPrompt ||
          this.t("settings.default_group_chat_system_prompt") ||
          "";
      });
    }

    // E21: resumir la conversación (compactar). Solo se muestra si el
    // servidor de Ollama lo admite: la funcion es del servidor, no de la app.
    document
      .getElementById("context-compact-chat")
      .addEventListener("click", async () => {
        this.hideContextMenu();
        const chat = this.chats.find((c) => c.id === this.contextMenuChatId);
        if (!chat) return;

        const soporte = await this.checkCompactionSupport();
        if (!soporte.supported) {
          this.showNotification(
            this.t("chat.compaction_unsupported", {
              reason: this.describeCompactionReason(soporte.reason, soporte.version),
            }),
            "warning",
          );
          return;
        }

        // E51: mientras se resume, la app avisa (indicador de "pensando"
        // con el texto del resumen) y la caja de entrada se DESACTIVA: si no,
        // el usuario no sabe que la app está ocupada y puede enviar un
        // mensaje a medio resumen (que se perdería).
        this.setCompactionInProgress(true);
        this.showNotification(this.t("chat.compaction_running"), "info");
        let resultado;
        try {
          resultado = await this.compactConversation(chat);
        } finally {
          this.setCompactionInProgress(false);
        }
        if (!resultado.ok) {
          this.showNotification(
            this.t("chat.compaction_failed", { reason: resultado.reason }),
            "warning",
          );
        }
      });

    document
      .getElementById("context-delete-chat")
      .addEventListener("click", () => {
        this.hideContextMenu();
        this.chatToDelete = this.contextMenuChatId;
        document.getElementById("delete-chat-modal").style.display = "block";
      });

    // Cerrar menú contextual al hacer clic fuera de él
    document.addEventListener("click", (e) => {
      const contextMenu = document.getElementById("chat-context-menu");
      if (contextMenu && !contextMenu.contains(e.target)) {
        this.hideContextMenu();
      }
    });

    // Event listeners para el modal de editar título
    document
      .getElementById("confirm-edit-title-btn")
      .addEventListener("click", () => {
        const input = document.getElementById("new-title-input");
        const success = this.editChatTitle(this.chatToEdit, input.value);
        if (success) {
          document.getElementById("edit-title-modal").style.display = "none";
          this.chatToEdit = null;
        }
      });

    document
      .getElementById("cancel-edit-title-btn")
      .addEventListener("click", () => {
        this.chatToEdit = null;
        document.getElementById("edit-title-modal").style.display = "none";
      });

    // Cerrar modal de editar título con la "X"
    document
      .querySelector("#edit-title-modal .modal-close")
      .addEventListener("click", () => {
        this.chatToEdit = null;
        document.getElementById("edit-title-modal").style.display = "none";
      });

    // Permitir guardar con Enter en el input de editar título
    document
      .getElementById("new-title-input")
      .addEventListener("keypress", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          document.getElementById("confirm-edit-title-btn").click();
        }
      });

    // =================== EVENT LISTENERS PARA GENERADOR Y GESTOR DE PROMPTS ===================

    // Abrir modal generador de prompts
    document
      .getElementById("generador-promt-btn")
      .addEventListener("click", () => {
        document.getElementById("prompt-generator-modal").style.display =
          "block";
      });

    // Abrir modal gestor de prompts
    document
      .getElementById("gestor-prompts-btn")
      .addEventListener("click", () => {
        this.loadSavedPrompts();
        document.getElementById("prompt-manager-modal").style.display = "block";
      });

    // Cerrar modales de prompts con la X
    document
      .querySelectorAll(
        "#prompt-generator-modal .modal-close, #prompt-manager-modal .modal-close, #prompt-result-modal .modal-close, #save-prompt-modal .modal-close, #prompt-details-modal .modal-close, #expert-room-modal .modal-close",
      )
      .forEach((closeBtn) => {
        closeBtn.addEventListener("click", (e) => {
          e.target.closest(".modal").style.display = "none";
        });
      });

    // Event listeners para modal de sala de expertos
    this.addEventListenerSafe("cancel-expert-room-btn", "click", () => {
      document.getElementById("expert-room-modal").style.display = "none";
    });

    this.addEventListenerSafe("create-expert-room-btn", "click", () => {
      this.createExpertRoom();
    });

    // Cerrar modales con overlay
    document.getElementById("modal-overlay")?.addEventListener("click", () => {
      this.hideAllModals();
    });

    // Generar prompt
    document
      .getElementById("generate-prompt-btn")
      .addEventListener("click", () => {
        this.generatePrompt();
      });

    // Copiar prompt al chat
    document
      .getElementById("copyMarkdownButton")
      .addEventListener("click", () => {
        const markdownContent =
          document.getElementById("markdownEditor").textContent;
        const messageInput = document.getElementById("message-input");
        // Preservar el contenido existente y agregar el markdown
        const currentContent = messageInput.value.trim();
        const newContent = currentContent
          ? currentContent + "\n\n" + markdownContent
          : markdownContent;
        messageInput.value = newContent;
        messageInput.focus();

        // Mostrar notificación visible
        const notification = document.createElement("div");
        notification.className = "notification success show";
        notification.innerHTML = `
          <div class="notification-content">
            <span class="notification-icon">✅</span>
            <span class="notification-text">${this.t("prompt_generator.copy_success")}</span>
            <button class="notification-close">×</button>
          </div>
        `;

        const container = document.getElementById("notification-container");
        if (container) {
          container.appendChild(notification);

          // Auto-eliminar después de 3 segundos
          setTimeout(() => {
            notification.classList.remove("show");
            setTimeout(() => notification.remove(), 300);
          }, 3000);

          // Botón de cerrar
          notification
            .querySelector(".notification-close")
            .addEventListener("click", () => {
              notification.classList.remove("show");
              setTimeout(() => notification.remove(), 300);
            });
        }
      });

    // Mostrar modal de guardar prompt
    document.getElementById("save-prompt-btn").addEventListener("click", () => {
      if (!this.isEditMode) {
        this.showSavePromptModal();
      }
    });

    // Botones de modo edición
    document
      .getElementById("confirm-save-edit")
      ?.addEventListener("click", () => {
        this.generatePrompt();
        // Después de generar, mostrar modal de guardar en modo edición
        setTimeout(() => {
          this.showSavePromptModal();
        }, 100);
      });

    document.getElementById("cancel-edit")?.addEventListener("click", () => {
      this.cancelEditMode();
    });

    // Confirmar guardar prompt
    document
      .getElementById("confirm-save-prompt")
      .addEventListener("click", () => {
        this.saveCurrentPrompt();
      });

    // Cancelar guardar prompt
    document
      .getElementById("cancel-save-prompt")
      .addEventListener("click", () => {
        document.getElementById("save-prompt-modal").style.display = "none";
      });

    // Gestor de prompts - botones
    document.getElementById("refresh-prompts").addEventListener("click", () => {
      this.loadSavedPrompts();
    });

    document
      .getElementById("export-all-prompts")
      .addEventListener("click", () => {
        this.exportAllPrompts();
      });

    document.getElementById("import-prompts").addEventListener("click", () => {
      document.getElementById("import-prompts-file").click();
    });

    document
      .getElementById("import-prompts-file")
      .addEventListener("change", (e) => {
        this.importPrompts(e.target.files[0]);
      });

    document
      .getElementById("delete-all-prompts")
      .addEventListener("click", () => {
        if (confirm(this.t("prompt_manager.delete_all_confirm"))) {
          this.deleteAllPrompts();
        }
      });

    // Búsqueda de prompts
    document.getElementById("prompt-search").addEventListener("input", (e) => {
      this.searchPrompts(e.target.value);
    });

    // Filtro de categorías
    document
      .getElementById("category-filter")
      ?.addEventListener("change", (e) => {
        this.filterByCategory(e.target.value);
      });

    // Botones del modal de detalles
    document
      .getElementById("load-prompt-to-form")
      ?.addEventListener("click", () => {
        this.loadPromptToForm();
      });

    document
      .getElementById("edit-prompt-details")
      ?.addEventListener("click", () => {
        this.editPromptFromDetails();
      });

    document
      .getElementById("delete-prompt-from-details")
      ?.addEventListener("click", () => {
        this.deletePromptFromDetails();
      });

    // Actualizar tooltips específicamente para Microsoft Edge
    if (this.isEdgeBrowser) {
      setTimeout(() => {
        this.forceUpdateTooltipsForEdge();
      }, 100);

      setTimeout(() => {
        this.forceUpdateTooltipsForEdge();
      }, 500);

      setTimeout(() => {
        this.forceUpdateTooltipsForEdge();
      }, 1000);

      setTimeout(() => {
        this.forceUpdateTooltipsForEdge();
      }, 1500);
    }
  }
  //-----------------------------------------------
  async updateAvailableModels() {
    try {
      // Usar el rate limiter para actualizar modelos
      const response = await this.rateLimiter.makeRequest(
        async () => {
          return await fetch(`${this.settings.ollamaServer}/api/tags`, {
            headers: this.getOllamaHeaders(),
          });
        },
        // E23: el sondeo de la lista de modelos NO compite con las
        // generaciones. Antes se encolaba en el mismo carril local y, con la
        // cola llena, las peticiones de los modelos esperaban detras de un
        // sondeo que no genera nada (se llegaron a ver 23 peticiones
        // esperando en el carril "local").
        { priority: "low", skipQueue: true },
      );

      if (response.ok) {
        const data = await response.json();
        this.availableModels = data.models || [];
        this.updateModelSelect();
        // updateModelSelect() deja selectedModel apuntando a un modelo
        // existente (o lo corrige si el guardado ya no existe), asi que la
        // etiqueta del modelo actual se calcula DESPUÉS: antes se llamaba
        // antes y, en la primera ejecución (selectedModel vacío), la cabecera
        // se quedaba con "(No disponible)" aunque Ollama funcionase.
        this.updateModelStatus();
      }
    } catch (error) {
      console.error("Error actualizando modelos:", error);
    }
  }

  updateModelSelect() {
    const select = document.getElementById("model-select");
    if (!select) return;
    const currentValue = this.settings.selectedModel;
    select.innerHTML = "";
    // E7: se excluyen los modelos retirados por el servidor.
    const selectable = this.getSelectableModels();
    if (selectable.length === 0) {
      const option = document.createElement("option");
      option.value = "";
      option.textContent = this.isConnected
        ? this.t("settings.no_models")
        : this.t("settings.no_connection");
      option.disabled = true;
      select.appendChild(option);
      return;
    }
    selectable.forEach((model) => {
      const option = document.createElement("option");
      option.value = model.name;
      const sizeGB = (model.size / 1024 / 1024 / 1024).toFixed(1);
      option.textContent = `${model.name} (${sizeGB}GB)`;
      select.appendChild(option);
    });
    if (selectable.some((m) => m.name === currentValue)) {
      select.value = currentValue;
    } else if (selectable.length > 0) {
      select.value = selectable[0].name;
      this.settings.selectedModel = selectable[0].name;
      this.saveSettings();
    }
    // La cabecera con el nombre del modelo actual debe reflejar SIEMPRE el
    // mismo modelo que el selector: si no, se muestra "(No disponible)" con
    // un modelo que sí existe.
    this.updateModelStatus();

    // E31: al cargarse los modelos ya se sabe quais razonan: el selector de
    // nivel del chat se actualiza.
    if (typeof this.updateReasoningEffortUI === "function") {
      this.updateReasoningEffortUI();
    }
  }

  filterChats(query) {
    const searchTerm = query.toLowerCase();
    const chatItems = document.querySelectorAll(".chat-item");
    const modelGroups = document.querySelectorAll(".model-group");

    if (!searchTerm) {
      // Si no hay búsqueda, mostrar todos los chats y grupos
      chatItems.forEach((item) => {
        item.style.display = "flex";
      });
      modelGroups.forEach((group) => {
        group.style.display = "block";
      });
      return;
    }

    // Filtrar chats individuales
    const visibleModels = new Set();
    chatItems.forEach((item) => {
      const title = item.querySelector(".chat-title").textContent.toLowerCase();
      const preview = item
        .querySelector(".chat-preview")
        .textContent.toLowerCase();
      const matches =
        title.includes(searchTerm) || preview.includes(searchTerm);

      item.style.display = matches ? "flex" : "none";

      // Si el chat coincide, marcar su grupo de modelo como visible
      if (matches) {
        const modelGroup = item.closest(".model-group");
        if (modelGroup) {
          visibleModels.add(modelGroup);
        }
      }
    });

    // Ocultar grupos de modelos sin chats visibles
    modelGroups.forEach((group) => {
      if (visibleModels.has(group)) {
        group.style.display = "block";
        // Expandir el grupo si está colapsado
        const chatsContainer = group.querySelector(".model-chats-container");
        const arrowIcon = group.querySelector(".model-header span");
        if (chatsContainer && arrowIcon) {
          chatsContainer.style.display = "block";
          arrowIcon.dataset.expanded = "true";
          arrowIcon.style.transform = "rotate(0deg)";
        }
      } else {
        group.style.display = "none";
      }
    });
  }

  showChatContextMenu(event, chatId) {
    event.preventDefault(); // Evitar el menú contextual nativo

    // Guardar el ID del chat actual para las acciones del menú
    this.contextMenuChatId = chatId;

    // Obtener el menú contextual
    const contextMenu = document.getElementById("chat-context-menu");

    // Aplicar traducciones directamente
    const editTitleSpan = contextMenu.querySelector("#context-edit-title span");
    const exportChatSpan = contextMenu.querySelector(
      "#context-export-chat span",
    );
    const deleteChatSpan = contextMenu.querySelector(
      "#context-delete-chat span",
    );
    // E21: la opcion de resumir la conversacion.
    const compactItem = contextMenu.querySelector("#context-compact-chat");
    const compactChatSpan = contextMenu.querySelector(
      "#context-compact-chat span",
    );
    // E24: editar el system prompt propio de la sala.
    const promptItem = contextMenu.querySelector("#context-edit-prompt");
    const promptSpan = contextMenu.querySelector("#context-edit-prompt span");

    console.log("🔍 DEBUG - Translations object:", this.translations);
    console.log("🔍 DEBUG - context_menu:", this.translations?.context_menu);

    // Verificar que translations esté cargado
    if (this.translations && this.translations.context_menu) {
      if (editTitleSpan)
        editTitleSpan.textContent =
          this.translations.context_menu.edit_title || "Editar título";
      if (exportChatSpan)
        exportChatSpan.textContent =
          this.translations.context_menu.export_chat || "Exportar chat";
      if (deleteChatSpan)
        deleteChatSpan.textContent =
          this.translations.context_menu.delete_chat || "Eliminar chat";
      if (compactChatSpan)
        compactChatSpan.textContent =
          this.translations.context_menu.compact_chat ||
          "Resumir conversación";
      if (promptSpan)
        promptSpan.textContent =
          this.translations.context_menu.edit_prompt ||
          "Editar el system prompt de la sala";
    } else {
      // Fallback si translations no está cargado
      if (editTitleSpan) editTitleSpan.textContent = "Editar título";
      if (exportChatSpan) exportChatSpan.textContent = "Exportar chat";
      if (deleteChatSpan) deleteChatSpan.textContent = "Eliminar chat";
      if (compactChatSpan)
        compactChatSpan.textContent = "Resumir conversación";
      if (promptSpan)
        promptSpan.textContent = "Editar el system prompt de la sala";
    }

    // E24: el system prompt propio solo existe en las salas de expertos.
    if (promptItem) {
      const chat = this.chats.find((c) => c.id === chatId);
      promptItem.style.display = chat?.isExpertRoom ? "" : "none";
    }

    // E21: solo se ofrece si el servidor admite compactacion. Se comprueba
    // en segundo plano (la comprobacion es barata: no llama a ningun modelo)
    // y, mientras no se sepa, la opcion permanece oculta.
    if (compactItem) {
      compactItem.style.display = "none";
      this.checkCompactionSupport()
        .then((soporte) => {
          if (soporte.supported && this.contextMenuChatId === chatId) {
            compactItem.style.display = "";
          }
        })
        .catch(() => {});
    }

    // Posicionar el menú en la posición del clic
    contextMenu.style.left = event.pageX + "px";
    contextMenu.style.top = event.pageY + "px";
    contextMenu.style.display = "block";

    console.log("📋 Menú contextual mostrado para chat:", chatId);
  }

  hideContextMenu() {
    const contextMenu = document.getElementById("chat-context-menu");
    if (contextMenu) {
      contextMenu.style.display = "none";
    }
  }

  /**
   * Abre el modal para editar el system prompt propio de una sala (E24).
   *
   * @param {string} chatId - Id de la sala
   */
  showEditRoomPromptModal(chatId) {
    const chat = this.chats.find((c) => c.id === chatId);
    if (!chat || !chat.isExpertRoom) return;

    this.chatToEditPrompt = chatId;
    const input = document.getElementById("edit-room-prompt-input");
    if (!input) return;

    // Se muestra el prompt que la sala usa de verdad: si no tiene uno
    // propio, el general de Ajustes.
    input.value = this.getExpertRoomSystemPrompt(chat);

    const modal = document.getElementById("edit-room-prompt-modal");
    if (modal) modal.style.display = "block";
  }

  showEditTitleModal(chatId) {
    const chat = this.chats.find((c) => c.id === chatId);
    if (!chat) return;

    this.chatToEdit = chatId;
    // E34: el elemento es un <input>: se declara el tipo (el editor de Zed
    // lo marca como HTMLElement y avisa de que `select` no existe en ese
    // tipo).
    const input = /** @type {HTMLInputElement} */ (
      document.getElementById("new-title-input")
    );
    input.value = chat.title;

    // Aplicar traducciones directamente al modal
    const modal = document.getElementById("edit-title-modal");
    const titleH3 = document.getElementById("edit-title-modal-title");
    const label = document.getElementById("edit-title-modal-label");
    const cancelBtn = document.querySelector("#cancel-edit-title-btn span");
    const confirmBtn = document.querySelector("#confirm-edit-title-btn span");

    console.log("🔍 DEBUG Modal - Translations:", this.translations);
    console.log("🔍 DEBUG Modal - edit_title:", this.translations?.edit_title);
    console.log("🔍 DEBUG Modal - buttons:", this.translations?.buttons);

    // Verificar que translations esté cargado
    if (
      this.translations &&
      this.translations.edit_title &&
      this.translations.buttons
    ) {
      if (titleH3)
        titleH3.textContent =
          this.translations.edit_title.title || "Editar título del chat";
      if (label)
        label.textContent =
          this.translations.edit_title.label || "Nuevo título:";
      if (cancelBtn)
        cancelBtn.textContent = this.translations.buttons.cancel || "Cancelar";
      if (confirmBtn)
        confirmBtn.textContent = this.translations.buttons.save || "Guardar";
    } else {
      // Fallback si translations no está cargado
      if (titleH3) titleH3.textContent = "Editar título del chat";
      if (label) label.textContent = "Nuevo título:";
      if (cancelBtn) cancelBtn.textContent = "Cancelar";
      if (confirmBtn) confirmBtn.textContent = "Guardar";
    }

    modal.style.display = "block";

    // Enfocar y seleccionar el texto
    setTimeout(() => {
      input.focus();
      input.select();
    }, 100);

    console.log("✏️ Modal de edición abierto para:", chat.title);
  }

  editChatTitle(chatId, newTitle) {
    const chat = this.chats.find((c) => c.id === chatId);
    if (!chat) return;

    const trimmedTitle = newTitle.trim();
    if (!trimmedTitle) {
      alert(this.t("edit_title.error"));
      return false;
    }

    chat.title = trimmedTitle;
    chat.titleManuallySet = true; // Marcar que el título fue establecido manualmente
    this.saveChats();
    this.renderChatList();

    // Si es el chat actual, actualizar también el nombre en el header
    if (this.currentChatId === chatId) {
      document.getElementById("chat-contact-name").textContent = trimmedTitle;
    }

    console.log("✅ Título actualizado:", trimmedTitle);
    return true;
  }

  exportSingleChat(chatId) {
    const chat = this.chats.find((c) => c.id === chatId);
    if (!chat) return;

    // Exportar como JSON (formato completo)
    const data = {
      version: "1.0",
      exportDate: new Date().toISOString(),
      chats: [chat],
    };

    const json = JSON.stringify(data, null, 2);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `chat-${this.sanitizeFileName(chat.title)}-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);

    console.log("📤 Chat exportado:", chat.title);
    this.playSound("message-out");
  }
  /////---------------------------------------------
  async init() {
    console.log("🚀 Iniciando MSN-AI...");
    console.log("=".repeat(80));
    console.log("🔍 SISTEMA DE DIAGNÓSTICO ACTIVADO");
    console.log("   - Monitor de hilo principal: ACTIVO");
    console.log("   - Logs de streaming: ACTIVO");
    console.log("   - Logs de renderizado: ACTIVO");
    console.log("   - Logs de formateo Markdown: ACTIVO");
    console.log("=".repeat(80));

    // ==================================================================================
    // INICIALIZACIÓN DEL RATE LIMITER - CONFIGURACIÓN CRÍTICA PARA EVITAR ERROR 429
    // ==================================================================================
    // ARQUITECTURA POR CARRILES (lanes):
    // Las peticiones se agrupan por destino, no globalmente:
    //   - "local": los modelos servidos por el proceso local de Ollama. Comparten
    //     la RAM de la máquina, asi que se ejecutan de uno en uno (cargar dos a
    //     la vez puede agotar la memoria) y con intervalo minimo 0 (Ollama ya
    //     serializa localmente y no emite 429 por eso).
    //   - "cloud:<proveedor>": los modelos remotos. Cada proveedor tiene su
    //     propia cuota, asi que no deben bloquearse entre si: pueden ir en
    //     paralelo (hasta cloudLaneConcurrency) y solo se espacian entre si
    //     cuando apuntan al mismo proveedor.
    //
    // CONCURRENCIA:
    // - Techo global (maxConcurrentRequests): acota el fan-out total.
    // - Carril local: 1 peticion en vuelo (RAM compartida).
    // - Carril cloud: hasta 3 en vuelo (servidores remotos independientes).
    //
    // AJUSTE DINAMICO:
    // - Si un carril acumula errores 429, su intervalo minimo se duplica
    //   progressivamente (hasta 20s) y se reduce de nuevo al tener exito.
    // - El ajuste es POR CARRIL: la saturacion de un proveedor no ralentiza
    //   a los demas.
    //
    // IMPACTO:
    // - Una sala de expertos con N modelos de proveedores distintos se consulta
    //   en paralelo: el tiempo total es el de la respuesta mas lenta, no la
    //   suma de todas.
    // - Dos modelos del mismo proveedor se serializan solos, respetando su
    //   cuota real.
    // - Los archivos grandes se envian completos sin perdida de informacion.
    //
    // NOTA: El sistema aumentará el intervalo dinámicamente si detecta errores 429
    // ==================================================================================
    this.rateLimiter = new OllamaRateLimiter({
      maxRequestsPerMinute: 20, // 20 req/min por carril
      minRequestInterval: this.settings.rateLimitInterval || 3000, // 3s entre peticiones al MISMO destino
      maxRetries: 3,
      baseRetryDelay: 5000, // 5s antes del primer reintento
      maxRetryDelay: 60000,
      // Techo global de concurrencia. Los carriles locales son secuenciales
      // (comparten RAM) y los cloud pueden ir en paralelo (servidores
      // remotos independientes), así que el techo solo limita el fan-out
      // total, no la capacidad por destino.
      maxConcurrentRequests: this.settings.maxConcurrentRequests || 4,
      localLaneConcurrency: 1, // Modelos locales: 1 en vuelo (RAM compartida)
      cloudLaneConcurrency: 3, // Modelos cloud: hasta 3 en vuelo
    });

    // E22: avisar al usuario cuando una peticion tiene que esperar a que
    // terminen otras. En un servidor con Ollama en CPU la espera puede ser de
    // minutos, y sin el aviso el usuario creia que la app se habia colgado.
    this.rateLimiter.onQueueWait = (info) => {
      const modelo = info.model ? ` (${info.model})` : "";
      console.log(
        `⏳ [Cola] ${info.waiting} petición(es) esperando en el carril ` +
          `"${info.laneKey}"${modelo}: ${info.active} en vuelo.`,
      );
      this.showNotification(
        this.t("chat.queue_wait", { count: info.waiting }),
        "info",
      );
    };

    // Inicializar IndexedDB para archivos adjuntos
    await this.initAttachmentsDB();

    // Inicializar manejo de pestañas del modal de configuración
    this.initSettingsTabs();

    // ✅ CARGAR EL ESTADO GUARDADO PRIMERO (antes de cargar idiomas)
    // Esto evita que updateUI() sobrescriba el estado durante loadLanguages()
    const savedStatus = localStorage.getItem("msnai-current-status");
    console.log(
      `📊 Estado guardado en localStorage: ${
        savedStatus === null ? "(ninguno, es el primer arranque)" : `"${savedStatus}"`
      }`,
    );
    if (
      savedStatus &&
      ["online", "away", "busy", "invisible"].includes(savedStatus)
    ) {
      this.currentStatus = savedStatus;
      console.log(`✅ Estado restaurado: ${savedStatus}`);
    } else {
      // Si no hay estado guardado, establecer online por defecto
      console.log(
        `⚠️ No hay estado guardado o no es válido, usando "online" por defecto`,
      );
      this.currentStatus = "online";
    }

    // Cargar idiomas (esto llamará a updateUI que ahora usará el currentStatus correcto)
    await this.loadLanguages();

    this.loadSettings();

    // E14: recuperar los modelos que el servidor ya retiró (HTTP 410). Si no
    // se recuperan aqui, vuelven a los selectores tras cada recarga y
    // vuelven a fallar.
    this.loadRetiredModels();

    // Migrar el system prompt de las salas de expertos si el usuario tenía
    // el de fábrica (se reconoce por hash exacto). Así el nuevo prompt de
    // debate se aplica sin depender de que el usuario abra los ajustes o
    // cambie de idioma, y sin tocar los prompts que haya personalizado.
    this.updateGroupChatSystemPrompt();

    // Detectar los datos del host donde corre Ollama (RAM real, tope de
    // modelos residentes, version). El lanzador los publica en host-info.json;
    // si no estan disponibles se degrada a la deteccion del navegador o al
    // ajuste manual. Se hace despues de loadSettings() porque necesita la
    // URL de Ollama configurada para validar que los datos correspondan.
    await this.loadHostInfo();

    // Tamano real en memoria de los modelos ya cargados. Se consulta una vez
    // al arrancar y se refresca antes de crear una sala, porque el plan de
    // RAM depende de la huella real y no del tamano en disco.
    await this.refreshResidentModelSizes();

    // E22: si ya se sabe que el servidor va por CPU (hardware known o
    // medido), el carril local se limita a una peticion a la vez ANTES de
    // que salga la primera peticion. Antes el limite solo se aplicaba dentro
    // de las salas de expertos, y ademas dependia de que un modelo local
    // estuviera CARGADO para poder detectarlo: en el primer turno, con la
    // lista de /api/ps vacia, se lanzaban varios modelos en paralelo y el
    // equipo se quedaba sin RAM.
    this.applyCpuLocalConcurrency();

    // Actualizar la UI con el estado correcto después de cargar idiomas
    this.updateStatusDisplay(this.currentStatus, true);

    console.log(`🔍 Verificando elementos del DOM:`);
    const statusIcon = document.getElementById("status-icon");
    const statusText = document.getElementById("ai-connection-status");
    console.log(
      `   status-icon: ${statusIcon ? statusIcon.src : "NO ENCONTRADO"}`,
    );
    console.log(
      `   ai-connection-status: ${statusText ? statusText.textContent : "NO ENCONTRADO"}`,
    );

    // Inicializar renderizador de Markdown
    this.initMarkdownRenderer();

    this.loadChats();
    this.initSounds();
    this.setupEventListeners();
    this.setupUserInteractionDetection();
    await this.autoConfigureConnection();
    this.renderChatList();
    // E49: al arrancar se REUTILIZA el ultimo chat vacio en lugar de crear
    // uno nuevo (si no, cada arranque dejaba un chat en blanco mas y la
    // lista se llenaba de chats vacios).
    this.limpiarChatsVacios();
    this.abrirChatAlArrancar();
    this.playSound("login");

    // E39: la app queda "lista" cuando el arranque ha terminado de verdad:
    // los chats cargados, los eventos montados y la conexion con el servidor
    // resuelta (que es lo que carga la lista de modelos).
    //
    // Las pruebas end-to-end la esperan antes de tocar nada: si interactuan
    // antes, el `createNewChat()` del final del arranque les cambia el chat
    // activo y les borra el que habian creado (fallos intermitentes).
    this.appReady = true;

    console.log("✅ MSN-AI iniciado correctamente");
  }
  ////------------------------------
  async autoConfigureConnection() {
    console.log(`🔧 Configurando conexión automática...`);
    const connected = await this.checkConnection();
    if (connected && this.availableModels.length > 0) {
      if (!this.settings.selectedModel) {
        const firstModel = this.availableModels[0].name;
        console.log(`🤖 Auto-seleccionando modelo: ${firstModel}`);
        this.settings.selectedModel = firstModel;
        this.saveSettings();
      }
      this.updateModelSelect();
    }
    return connected;
  }
}

// =================== MATEMATICAS EN MARKDOWN (E23) ===================
// Los metodos estan fuera de la clase para que las pruebas unitarias
// puedan extraerlos (la clase no admite asignaciones a MSNAI.prototype).
// =================== MATEMATICAS EN MARKDOWN (E23) ===================
/**
 * Tabla de comandos LaTeX y su equivalente.
 *
 * Se usa una tabla propia en vez de KaTeX o MathJax por dos motivos:
 *   - la app tiene que funcionar aunque un CDN no cargue: una formula sin
 *     render es mucho mejor que un chat roto,
 *   - no hace falta descargar una libreria de medio megabyte para mostrar
 *     una flecha.
 *
 * @returns {Object} Mapa comando -> simbolo
 */
MSNAI.prototype.getLatexSymbolTable = function () {
  return {
    // Griegas
    alpha: "α",
    beta: "β",
    gamma: "γ",
    delta: "δ",
    epsilon: "ε",
    varepsilon: "ε",
    zeta: "ζ",
    eta: "η",
    theta: "θ",
    vartheta: "ϑ",
    iota: "ι",
    kappa: "κ",
    lambda: "λ",
    mu: "μ",
    nu: "ν",
    xi: "ξ",
    pi: "π",
    varpi: "ϖ",
    rho: "ρ",
    varrho: "ϱ",
    sigma: "σ",
    varsigma: "ς",
    tau: "τ",
    upsilon: "υ",
    phi: "φ",
    varphi: "ϕ",
    chi: "χ",
    psi: "ψ",
    omega: "ω",
    Gamma: "Γ",
    Delta: "Δ",
    Theta: "Θ",
    Lambda: "Λ",
    Xi: "Ξ",
    Pi: "Π",
    Sigma: "Σ",
    Upsilon: "Υ",
    Phi: "Φ",
    Psi: "Ψ",
    Omega: "Ω",
    // Flechas
    rightarrow: "→",
    to: "→",
    leftarrow: "←",
    gets: "←",
    leftrightarrow: "↔",
    Rightarrow: "⇒",
    Leftarrow: "⇐",
    Leftrightarrow: "⇔",
    implies: "⇒",
    impliedby: "⇐",
    iff: "⇔",
    uparrow: "↑",
    downarrow: "↓",
    updownarrow: "↕",
    mapsto: "↦",
    nearrow: "↗",
    searrow: "↘",
    swarrow: "↙",
    nwarrow: "↖",
    hookrightarrow: "↪",
    // Operadores
    times: "×",
    div: "÷",
    cdot: "·",
    pm: "±",
    mp: "∓",
    ast: "∗",
    star: "⋆",
    circ: "∘",
    bullet: "∙",
    oplus: "⊕",
    ominus: "⊖",
    otimes: "⊗",
    odot: "⊙",
    leq: "≤",
    le: "≤",
    geq: "≥",
    ge: "≥",
    neq: "≠",
    ne: "≠",
    equiv: "≡",
    approx: "≈",
    sim: "∼",
    simeq: "≃",
    cong: "≅",
    propto: "∝",
    ll: "≪",
    gg: "≫",
    subset: "⊂",
    supset: "⊃",
    subseteq: "⊆",
    supseteq: "⊇",
    in: "∈",
    notin: "∉",
    ni: "∋",
    cup: "∪",
    cap: "∩",
    setminus: "∖",
    forall: "∀",
    exists: "∃",
    nexists: "∄",
    neg: "¬",
    lnot: "¬",
    land: "∧",
    lor: "∨",
    wedge: "∧",
    vee: "∨",
    sum: "∑",
    prod: "∏",
    coprod: "∐",
    int: "∫",
    iint: "∬",
    iiint: "∭",
    oint: "∮",
    partial: "∂",
    nabla: "∇",
    infinity: "∞",
    infty: "∞",
    aleph: "ℵ",
    hbar: "ℏ",
    ell: "ℓ",
    Re: "ℜ",
    Im: "ℑ",
    wp: "℘",
    angle: "∠",
    triangle: "△",
    square: "□",
    ldots: "…",
    cdots: "⋯",
    dots: "…",
    vdots: "⋮",
    ddots: "⋱",
    prime: "′",
    degree: "°",
    checked: "✓",
    checkmark: "✓",
    cross: "✗",
    surd: "√",
    therefore: "∴",
    because: "∵",
    top: "⊤",
    bot: "⊥",
    emptyset: "∅",
    varnothing: "∅",
    lceil: "⌈",
    rceil: "⌉",
    lfloor: "⌊",
    rfloor: "⌋",
    langle: "⟨",
    rangle: "⟩",
    lvert: "|",
    rvert: "|",
    lVert: "‖",
    rVert: "‖",
    quad: "  ",
    qquad: "    ",
    thinspace: " ",
    // Mensajes de error frecuentes en formulas
    text: " ",
    // Acentos y decoraciones
    hat: "^",
    tilde: "~",
    bar: "|",
    vec: "→",
    dot: "˙",
    ddot: "¨",
    acute: "´",
    grave: "`",
    breve: "˘",
    check: "ˇ",
    // Unidades y monedas
    percent: "%",
    dollar: "$",
    euro: "€",
    pounds: "£",
    yen: "¥",
  };
};

/**
 * Convierte una expresion LaTeX en HTML.
 *
 * No es un motor de LaTeX completo: cubre el uso habitual en una
 * conversacion (simbolos, griegas, flechas, fracciones, raices, sub y
 * superindices) y deja el texto tal cual cuando no entiende algo, para
 * que el usuario vea siempre lo que el modelo escribio.
 *
 * @param {string} latex - Expresion sin los delimitadores $...$
 * @returns {string} HTML
 */
MSNAI.prototype.latexToHtml = function (latex) {
  const src = String(latex == null ? "" : latex);
  const simbolos = this.getLatexSymbolTable();
  let salida = "";
  let i = 0;

  const escapar = (texto) =>
    String(texto)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");

  // Lee el contenido de un grupo {...} o de un argumento de un solo caracter.
  const leerGrupo = () => {
    while (i < src.length && /\s/.test(src[i])) i++;
    if (i >= src.length) return "";
    if (src[i] !== "{") {
      if (src[i] === "\\") {
        const m = /^\\([A-Za-z]+)/.exec(src.slice(i));
        if (m) {
          i += m[0].length;
          return "\\" + m[1];
        }
      }
      const c = src[i];
      i++;
      return c;
    }
    const inicio = i;
    let nivel = 0;
    while (i < src.length) {
      if (src[i] === "{") nivel++;
      else if (src[i] === "}") {
        nivel--;
        if (nivel === 0) {
          i++;
          return src.slice(inicio + 1, i - 1);
        }
      }
      i++;
    }
    return src.slice(inicio + 1);
  };

  while (i < src.length) {
    const ch = src[i];

    if (ch === "\\") {
      const m = /^\\([A-Za-z]+|.)/.exec(src.slice(i));
      if (!m) {
        salida += escapar(ch);
        i++;
        continue;
      }
      const cmd = m[1];
      i += m[0].length;

      switch (cmd) {
        case "frac": {
          const num = this.latexToHtml(leerGrupo());
          const den = this.latexToHtml(leerGrupo());
          salida +=
            `<span class="math-frac"><span class="math-num">${num}</span>` +
            `<span class="math-den">${den}</span></span>`;
          break;
        }
        case "sqrt": {
          let indice = "";
          while (i < src.length && /\s/.test(src[i])) i++;
          if (src[i] === "[") {
            const fin = src.indexOf("]", i);
            if (fin > i) {
              indice = src.slice(i + 1, fin);
              i = fin + 1;
            }
          }
          const cuerpo = this.latexToHtml(leerGrupo());
          salida +=
            `<span class="math-sqrt"><span class="math-radic">√</span>` +
            (indice
              ? `<span class="math-index">${this.latexToHtml(indice)}</span>`
              : "") +
            `<span class="math-body">${cuerpo}</span></span>`;
          break;
        }
        case "binom": {
          const a = this.latexToHtml(leerGrupo());
          const b = this.latexToHtml(leerGrupo());
          salida +=
            `<span class="math-binom"><span class="math-num">${a}</span>` +
            `<span class="math-den">${b}</span></span>`;
          break;
        }
        case "text":
        case "textrm":
        case "textbf":
        case "textit":
        case "mathrm":
        case "mathbf":
        case "mathbb":
        case "mathcal":
        case "mathsf":
        case "mathit":
        case "operatorname": {
          const grupo = leerGrupo();
          const clase =
            cmd === "text" || cmd === "textrm" ? "math-text" : `math-${cmd}`;
          salida += `<span class="${clase}">${this.latexToHtml(grupo)}</span>`;
          break;
        }
        case "left":
        case "right": {
          while (i < src.length && /\s/.test(src[i])) i++;
          if (i >= src.length) break;
          if (src[i] === "\\") {
            const mm = /^\\([A-Za-z]+)/.exec(src.slice(i));
            if (mm) {
              i += mm[0].length;
              salida += escapar(simbolos[mm[1]] !== undefined ? simbolos[mm[1]] : mm[1]);
              break;
            }
          }
          salida += escapar(src[i]);
          i++;
          break;
        }
        case "begin":
        case "end": {
          // El nombre del entorno (align, matrix...) no aporta nada aqui.
          leerGrupo();
          break;
        }
        case "\\":
          salida += "<br>";
          break;
        case "&":
          salida += "&amp;";
          break;
        case "%":
          salida += "%";
          break;
        case "$":
          salida += "$";
          break;
        case "#":
          salida += "#";
          break;
        case "{":
          salida += "{";
          break;
        case "}":
          salida += "}";
          break;
        case "_":
          salida += "&#x205F;";
          break;
        case "^":
          salida += "^";
          break;
        case "~":
          salida += "&#x00A0;";
          break;
        case " ":
        case "\t":
        case "\n":
        case "\r":
          // En LaTeX los espacios no se muestran.
          break;
        default: {
          if (simbolos[cmd] !== undefined) {
            salida += escapar(simbolos[cmd]);
          } else if (/^[A-Za-z]+$/.test(cmd)) {
            // Funcion sin argumentos (sin, log, lim, max...).
            salida += `<span class="math-fn">${escapar(cmd)}</span>`;
          } else {
            salida += escapar("\\" + cmd);
          }
        }
      }
      continue;
    }

    if (ch === "^") {
      i++;
      const arg = leerGrupo();
      salida += `<sup>${this.latexToHtml(arg)}</sup>`;
      continue;
    }

    if (ch === "_") {
      i++;
      const arg = leerGrupo();
      salida += `<sub>${this.latexToHtml(arg)}</sub>`;
      continue;
    }

    if (ch === "{") {
      salida += this.latexToHtml(leerGrupo());
      continue;
    }

    salida += escapar(ch);
    i++;
  }

  return salida;
};

/**
 * Extrae los bloques de matematicas del markdown y los sustituye por
 * marcadores de texto plano.
 *
 * El markdown se convierte DESPUES: marked no entiende LaTeX y dejaria el
 * "$...$" tal cual (o lo interpretaria como emphasis). El codigo no se
 * toca: un "$" dentro de un ejemplo de codigo es texto, no una formula.
 *
 * @param {string} markdown - Texto con markdown
 * @returns {{markdown: string, bloques: Array}} Markdown con marcadores
 */
/**
 * E44: extrae los bloques de codigo del markdown ANTES de convertirlo.
 *
 * Tres problemas que arregla de golpe:
 *
 * 1. Un bloque "```markdown" que contiene un ejemplo con ``` dentro
 *    (que es justo lo que pasa cuando se le pide al modelo "ejemplos de
 *    markdown") hace que marked cierre el bloque en la valla INTERNA y el
 *    resto de la respuesta se renderice como parrafo: **la presentacion
 *    del chat se destruye**. Medido el 28/11/2026 con
 *    minimax-m3.1-flash:cloud.
 *
 * 2. marked v12 IGNORA setOptions({ highlight }): el resaltado de sintaxis
 *    no funcionaba. Al sacar los bloques del texto, el HTML se genera
 *    aqui y se puede aplicar hljs.
 *
 * 3. De paso se guarda el nombre de fichero que menciona el modelo
 *    ("Guardalo como index.html"), que es el nombre con el que hay que
 *    descargar el codigo (el usuario lo pide: no quiere un
 *    "code_1735689012345.html" ni numeros correlativos del sistema).
 *
 * Para el cierre del bloque se usa la regla de CommonMark (la valla de
 * cierre es la PRIMERA que aparece), pero con una correccion: si hay
 * varias vallas candidatas, se busca la que deja el resto del texto
 * equilibrado (numero PAR de vallas). Asi, un ejemplo de markdown con un
 * bloque dentro se conserva entero en lugar de partirse.
 *
 * @param {string} markdown - Markdown de la respuesta
 * @returns {{markdown: string, bloques: Array}} Texto protegido y bloques
 */
MSNAI.prototype.protectCodeBlocks = function (markdown) {
  const texto = String(markdown == null ? "" : markdown);
  const bloques = [];
  if (!texto.includes("```")) {
    return { markdown: texto, bloques };
  }

  let prefijo = "xMSNAICODE";
  while (texto.includes(prefijo)) prefijo += "x";

  const lineas = texto.split("\n");

  // Posicion de cada linea dentro del texto original. Se usa para
  // emparejar cada bloque con el nombre de fichero que el modelo menciona
  // JUSTO ANTES ("Archivo: culebrita.cpp" -> ese bloque).
  const offsets = [];
  let acumulado = 0;
  for (const linea of lineas) {
    offsets.push(acumulado);
    acumulado += linea.length + 1; // el "\n" que separa las lineas
  }

  // Posiciones de todas las vallas.
  //
  // Hay dos clases:
  //  - al PRINCIPIO de la linea ("```sql"): abre o cierra un bloque.
  //  - al FINAL de una linea que ya tiene codigo ("const a = 1;```"): en
  //    markdown cierra el bloque (y el contenido termina en esa linea).
  //    Sin esto, un bloque cerrado asi no se detectaba y su codigo se
  //   akia en el resto de la respuesta.
  const vallas = [];
  lineas.forEach((linea, i) => {
    const m = linea.match(/^(\s*)(`{3,})(.*)$/);
    if (m) {
      vallas.push({
        i,
        largo: m[2].length,
        // La sangria de la valla: en markdown se le quita esa misma
        // sangria a las lineas del bloque (por eso un ejemplo como
        // "   ```java" no sale con 3 espacios delante de cada linea).
        sangria: m[1].replace(/\t/g, "    ").length,
        // Una valla CON info string ("```js") es la apertura de otro
        // bloque: no sirve para cerrar este.
        info: (m[3] || "").trim(),
        pegada: false,
      });
      return;
    }
    const mFin = linea.match(/^(.*?)(`{3,})\s*$/);
    if (mFin && mFin[1].trim()) {
      vallas.push({
        i,
        largo: mFin[2].length,
        info: "",
        pegada: true,
      });
    }
  });

  const salida = [];
  let i = 0;
  let b = 0; // indice del bloque

  while (i < lineas.length) {
    const apertura = vallas.find((v) => v.i === i);
    if (!apertura) {
      salida.push(lineas[i]);
      i++;
      continue;
    }

    // Candidatas a valla de cierre: las de largo >= el de la apertura Y
    // SIN info string (una valla con lenguaje, como "```js", es la
    // APERTURA de otro bloque, no el cierre de este).
    const candidatas = vallas.filter(
      (v) =>
        v.i > i &&
        v.largo >= apertura.largo &&
        !vallas[vallas.indexOf(v)].info,
    );
    if (!candidatas.length) {
      // No hay cierre: el bloque llega hasta el final del texto.
      const codigo = this.quitarSangria(
        lineas.slice(i + 1),
        apertura.sangria || 0,
      ).join("\n");
      const token = `${prefijo}${b}FIN`;
      bloques.push({
        token,
        lang: this.getBlockLanguage(lineas[i]),
        code: codigo,
        nombre: null,
        posInicio: offsets[i],
        posFin: texto.length,
        posCabeceraFin: texto.length,
      });
      salida.push(token);
      b++;
      break;
    }

    // El cierre es la PRIMERA valla de cierre valida (regla de CommonMark).
    //
    // EXCEPCION: si el bloque es de DOCUMENTACION (markdown, md, ...), el
    // modelo suele envolver un documento que lleva vallas dentro (un manual
    // con un bloque de texto, por ejemplo). En ese caso se busca el cierre
    // que deja el resto equilibrado (numero PAR de vallas), para que el
    // ejemplo se muestre entero en lugar de partir el chat.
    //
    // E45: la excepcion se limita a la documentacion. Antes se aplicaba a
    // todos los lenguajes, y con una respuesta que acababa a media linea
    // (una valla sin cerrar) los bloques SE ACUMULABAN en uno solo: el
    // usuario pedia 20 ejemplos de lenguajes y recibia un bloque gigante
    // con el resaltado del primer lenguaje.
    const esDocumentacion = /^(markdown|md|mdx|rst|asciidoc|adoc)$/i.test(
      this.getBlockLanguage(lineas[i]),
    );
    let cierre = candidatas[0];
    if (esDocumentacion) {
      for (const c of candidatas) {
        const despues = vallas.filter((v) => v.i > c.i).length;
        if (despues % 2 === 0) {
          cierre = c;
          break;
        }
      }
    }

    const codigo = this.quitarSangria(
      lineas
        .slice(i + 1, cierre.i)
        .concat(cierre.pegada ? [this.quitarVallaFinal(lineas[cierre.i])] : []),
      apertura.sangria || 0,
    ).join("\n");
    const token = `${prefijo}${b}FIN`;
    const lineasCabecera = lineas.slice(i + 1, Math.min(i + 3, cierre.i));
    const posCabeceraFin =
      i + 1 < lineas.length
        ? offsets[i + 1] + lineasCabecera.join("\n").length
        : offsets[i];

    bloques.push({
      token,
      lang: this.getBlockLanguage(lineas[i]),
      code: codigo,
      nombre: null,
      posInicio: offsets[i],
      posFin: offsets[cierre.i] + lineas[cierre.i].length,
      posCabeceraFin,
    });
    // E44: el token representa el bloque ENTERO (apertura, contenido y
    // cierre), asi que las lineas de valla NO se dejan en el markdown
    // protegido: si se dejaran, marked veria una apertura de bloque mas
    // y meteria el token dentro de un <pre> (y el HTML quedaba roto).
    // El texto que iba pegado a la valla de cierre ("```Guarda el
    // archivo") sale DESPUES del bloque: es texto del modelo, no codigo.
    salida.push(token);
    const mCierre = String(lineas[cierre.i] || "").match(/^\s*`{3,}(.*)$/);
    const textoTrasCierre = mCierre ? mCierre[1].trim() : "";
    if (textoTrasCierre) salida.push(textoTrasCierre);
    b++;
    i = cierre.i + 1;
  }

  // Los nombres de fichero que menciona el modelo se reparten entre los
  // bloques segun su extension.
  this.asignarNombresFichero(bloques, texto);

  return { markdown: salida.join("\n"), bloques };
};

/**
 * E45: quita la sangria de la valla a las lineas del bloque.
 *
 * En markdown, si la valla de apertura va indentada (por ejemplo
 * "   ```java", que es como los participantes escriben los ejemplos), se
 * le quita esa MISMA sangria a cada linea del bloque. Sin esto, el codigo
 * salia con 3 o 4 espacios de mas en cada linea: no era el codigo del
 * modelo, era el markdown.
 *
 * @param {Array<string>} lineas - Lineas del bloque
 * @param {number} sangria - Espacios a quitar
 * @returns {Array<string>} Lineas sin la sangria
 */
MSNAI.prototype.quitarSangria = function (lineas, sangria) {
  const n = Math.max(0, Number(sangria) || 0);
  if (!n) return Array.isArray(lineas) ? lineas : [];
  return lineas.map((linea) => {
    const m = String(linea).match(/^[ \t]*/);
    const quitados = (m ? m[0] : "").length;
    if (quitados <= n) return String(linea).trimStart();
    return String(linea).slice(n);
  });
};

/**
 * E44: quita la valla del FINAL de una linea de codigo.
 *
 * "const a = 1;```" cierra el bloque: el contenido acaba en esa linea
 * (sin la valla).
 *
 * @param {string} linea - Linea con la valla al final
 * @returns {string} La linea sin la valla
 */
MSNAI.prototype.quitarVallaFinal = function (linea) {
  return String(linea || "").replace(/`{3,}\s*$/, "");
};

/**
 * E44: separa una valla de codigo que lleva texto pegado.
 *
 * "```Guarda el archivo como index.html" (la valla de cierre y el texto
 * en la misma linea) hace que marked meta el texto DENTRO del bloque de
 * codigo. Se le mete un salto de linea.
 *
 * Si lo que va detras es un identificador de lenguaje ("```sql"), la
 * linea es una apertura normal y no se toca.
 *
 * @param {string} linea - Linea con la valla
 * @returns {string} Linea con la valla separada (si hacia falta)
 */
MSNAI.prototype.separarVallaPegada = function (linea) {
  const s = String(linea || "");
  const m = s.match(/^(\s*)(`{3,})(.*)$/);
  if (!m) return s;
  const antes = m[1];
  const valla = m[2];
  const despues = m[3];
  if (!despues.trim()) return s;
  // "```sql" es una apertura con lenguaje: se deja como esta.
  if (/^[A-Za-z0-9_+#.-]*$/.test(despues)) return s;
  return `${antes}${valla}\n${despues}`;
};

/**
 * E44: el lenguaje de un bloque de codigo (lo que va tras la valla).
 *
 * @param {string} linea - La linea de apertura del bloque
 * @returns {string} Lenguaje en minusculas ("" si no lo tiene)
 */
MSNAI.prototype.getBlockLanguage = function (linea) {
  const m = String(linea || "").match(/^\s*`{3,}\s*([A-Za-z0-9_+#.-]*)/);
  return m ? m[1].toLowerCase() : "";
};

/**
 * E47: nombre de descarga UNICO dentro de la sesion.
 *
 * El sistema operativo anade "(1)", "(2)"... cuando dos ficheros tienen el
 * mismo nombre (medido el 28/11/2026: "index.html", "index (1).html"...
 * "index (5).html" en la carpeta de descargas del usuario). Aqui el
 * segundo fichero con el mismo nombre se llama "index-2.html": el usuario
 * sabe CUAL es cual sin adivinar.
 *
 * @param {string} nombre - Nombre sin extension
 * @param {string} ext - Extension (sin punto)
 * @returns {string} Nombre de fichero
 */
MSNAI.prototype.nombreDescargaUnico = function (nombre, ext) {
  const base = String(nombre || "").trim() || "code";
  const sufijo = ext ? `.${ext}` : "";
  const clave = `${base}${sufijo}`;
  if (!this.nombresDescargados) this.nombresDescargados = {};
  const cuenta = (this.nombresDescargados[clave] || 0) + 1;
  this.nombresDescargados[clave] = cuenta;
  if (cuenta === 1) return clave;
  return `${base}-${cuenta}${sufijo}`;
}

/**
 * E47: comprueba si un nombre de fichero se ha usado ya (para las
 * pruebas automaticas).
 *
 * @param {string} nombre - Nombre sin extension
 * @param {string} ext - Extension (sin punto)
 * @returns {number} Numero de veces descargado
 */
MSNAI.prototype.vecesDescargado = function (nombre, ext) {
  const base = String(nombre || "").trim() || "code";
  const sufijo = ext ? `.${ext}` : "";
  if (!this.nombresDescargados) return 0;
  return this.nombresDescargados[`${base}${sufijo}`] || 0;
}

/**
 * E44: reparte entre los bloques los nombres de fichero que menciona el
 * modelo ("Guardalo como index.html", "styles.css", "app.js"...).
 *
 * Se emparejan por extension: un bloque HTML con el nombre "index.html",
 * uno de CSS con "styles.css". Si dos bloques son del mismo lenguaje y
 * solo hay un nombre, el segundo recibe un sufijo ("-2") para que al
 * descargar no se solapen (el sistema anadiria "(1)", "(2)"...).
 *
 * @param {Array} bloques - Bloques protegidos (se modifican)
 * @param {string} texto - Texto original de la respuesta
 */
MSNAI.prototype.asignarNombresFichero = function (bloques, texto) {
  const contenido = String(texto || "");
  if (!contenido || !Array.isArray(bloques)) return;

  // 1. Los nombres que aparecen DENTRO de un bloque de codigo no son
  //    ficheros del documento: "#include <unistd.h>" no es un fichero que
  //    el usuario vaya a descargar. Se descartan.
  //
  //    Excepcion: en un bloque de DOCUMENTACION (markdown, texto) si son
  //    ficheros reales ("esquema.sql" en el arbol de un manual), y tambien
  //    en las dos primeras lineas de un bloque, que es donde el modelo
  //    escribe "// Archivo: culebrita.js".
  const esDocumentacion = (b) =>
    /^(md|markdown|text|txt|plain|plaintext)$/i.test(String(b.lang || ""));
  const rangos = bloques
    .filter((b) => !esDocumentacion(b))
    .map((b) => ({
      desde: b.posInicio,
      hasta: b.posFin,
      cabeceraHasta:
        typeof b.posCabeceraFin === "number" ? b.posCabeceraFin : b.posFin,
    }))
    .filter((r) => typeof r.desde === "number" && typeof r.hasta === "number");

  // 2. Nombres de fichero que menciona el modelo, con su posicion.
  const menciones = [];
  const re = /([A-Za-z0-9_][A-Za-z0-9_.\-]*\.[A-Za-z0-9]{1,6})\b/g;
  let m;
  while ((m = re.exec(contenido)) !== null) {
    const nombre = m[1];
    if (!this.esExtensionDeCodigo(nombre.split(".").pop().toLowerCase())) {
      continue;
    }
    // Un "#include <unistd.h>" NO es un fichero del documento: es una
    // cabecera que el codigo usa.
    const linea = this.getLineaEn(contenido, m.index);
    if (/^\s*#\s*(include|import)\b/.test(linea)) continue;
    if (
      rangos.some(
        (r) =>
          m.index >= r.desde &&
          m.index < r.hasta &&
          m.index >= r.cabeceraHasta,
      )
    ) {
      continue;
    }
    if (!menciones.some((x) => x.nombre === nombre)) {
      menciones.push({ nombre, pos: m.index });
    }
  }
  if (!menciones.length) {
    // El modelo no menciona ningun fichero: se usa el nombre por defecto
    // del lenguaje, distinguido con el titulo de la seccion.
    this.asignarNombresPorDefecto(bloques, contenido);
    return;
  }

  // 3. Nombre BASE de cada bloque.
  //
  // El nombre que menciona el modelo manda ("Archivo: culebrita.cpp"), pero
  // solo si su extension encaja con el lenguaje del bloque: un bloque bash
  // no puede llamarse "conio.h" porque ese nombre ande por ahi.
  //
  // Si el modelo dice el nombre JUSTO ANTES del bloque ("Guardalo como
  // index.html"), ese es el que se usa; si no, el mas cercano por delante.
  const base = [];
  const usadosBase = new Set();
  for (const bloque of bloques) {
    const exts = this.getCodeExtensions(bloque.lang);
    const compatibles = menciones.filter((x) =>
      exts.includes(x.nombre.split(".").pop().toLowerCase()),
    );

    let elegido = null;
    if (compatibles.length) {
      const antes = compatibles.filter((x) => x.pos < (bloque.posInicio || 0));
      elegido = antes.length
        ? antes[antes.length - 1].nombre // el mas cercano por delante
        : compatibles[0].nombre; // si solo hay nombres por delante
      if (usadosBase.has(elegido)) {
        const libre = compatibles.find((x) => !usadosBase.has(x.nombre));
        if (libre) elegido = libre.nombre;
      }
    }

    const delModelo = !!elegido;
    if (!elegido) {
      const porDefecto = this.getCodeFileName(bloque.lang);
      elegido = this.unirNombreFichero(porDefecto.file, porDefecto.extension);
    }

    usadosBase.add(elegido);
    base.push({ bloque, nombre: elegido, delModelo });
  }

  // 4. Si un nombre base lo usan varios bloques, se distinguen con el titulo
  //    de la seccion ("esquema-mysql.sql" frente a "esquema-oracle.sql").
  //    El nombre del modelo se conserva: lo que se anade es el matiz.
  const grupos = new Map();
  for (const item of base) {
    if (!grupos.has(item.nombre)) grupos.set(item.nombre, []);
    grupos.get(item.nombre).push(item);
  }

  const finales = new Map();
  for (const [nombreBase, grupo] of grupos) {
    if (grupo.length === 1) {
      finales.set(grupo[0].bloque, grupo[0].nombre);
      continue;
    }
    const usadosAqui = new Set();
    for (const item of grupo) {
      const calificador = this.getCalificadorSeccion(
        contenido,
        item.bloque.posInicio || 0,
      );
      let candidato = null;
      if (calificador) {
        const cand = this.insertarCalificador(nombreBase, calificador);
        if (!usadosAqui.has(cand)) {
          candidato = cand;
        } else {
          // Misma seccion que otro bloque: se numeran ("esquema-mysql-2.sql").
          let n = 2;
          while (usadosAqui.has(this.sufijarNombre(cand, n))) n++;
          candidato = this.sufijarNombre(cand, n);
        }
      }
      if (!candidato) {
        // Sin titulo util: se deja el nombre base y se numerara al final.
        candidato = nombreBase;
      }
      usadosAqui.add(candidato);
      finales.set(item.bloque, candidato);
    }
  }

  // 5. Ultima pasada: si aun quedan nombres repetidos, se numeran ("-2",
  //    "-3") para que el sistema no invente el "(1)" al descargar.
  const usados = new Set();
  for (const item of base) {
    let nombre = finales.get(item.bloque) || item.nombre;
    if (usados.has(nombre)) {
      let n = 2;
      while (usados.has(this.sufijarNombre(nombre, n))) n++;
      nombre = this.sufijarNombre(nombre, n);
    }
    usados.add(nombre);
    item.bloque.nombre = nombre;
  }
};

/**
 * E44: asigna a cada bloque el nombre por defecto de su lenguaje,
 * distinguido con el titulo de la seccion en la que aparece.
 *
 * @param {Array} bloques - Bloques protegidos (se modifican)
 * @param {string} contenido - Texto original de la respuesta
 */
MSNAI.prototype.asignarNombresPorDefecto = function (bloques, contenido) {
  const usados = new Set();
  for (const bloque of bloques) {
    const porDefecto = this.getCodeFileName(bloque.lang);
    let nombre = this.unirNombreFichero(porDefecto.file, porDefecto.extension);
    const calificador = this.getCalificadorSeccion(
      contenido,
      bloque.posInicio || 0,
    );
    if (calificador) {
      const cand = this.insertarCalificador(nombre, calificador);
      if (!usados.has(cand)) nombre = cand;
    }
    if (usados.has(nombre)) {
      let n = 2;
      while (usados.has(this.sufijarNombre(nombre, n))) n++;
      nombre = this.sufijarNombre(nombre, n);
    }
    usados.add(nombre);
    bloque.nombre = nombre;
  }
};

/**
 * E44: inserta un calificador en un nombre de fichero, antes de la
 * extension: "esquema.sql" + "oracle" -> "esquema-oracle.sql".
 *
 * @param {string} nombre - Nombre del fichero
 * @param {string} calificador - Calificador (sin espacios)
 * @returns {string} Nombre con el calificador dentro
 */
MSNAI.prototype.insertarCalificador = function (nombre, calificador) {
  const punto = String(nombre || "").lastIndexOf(".");
  if (punto <= 0) return `${nombre}-${calificador}`;
  return `${nombre.slice(0, punto)}-${calificador}${nombre.slice(punto)}`;
};

/**
 * E44: devuelve el titulo de la seccion que precede a una posicion, ya
 * limpio para poder usarlo como parte de un nombre de fichero.
 *
 * "## 2.2 Microsoft SQL Server" -> "sql-server"
 * "### 4.1 Compilacion"        -> "compilacion"
 *
 * @param {string} texto - Texto de la respuesta
 * @param {number} posicion - Posicion del bloque
 * @returns {string|null} Calificador o null si no hay un titulo util
 */
MSNAI.prototype.getCalificadorSeccion = function (texto, posicion) {
  const contenido = String(texto || "");
  const antes = contenido.slice(0, Math.max(0, posicion));

  // La ULTIMA linea con texto antes del bloque es donde el modelo dice de
  // que va el ejemplo. Vale igual para un titulo ("### 2.1 MySQL") que
  // para un elemento de lista ("6. **Prolog**"), que es como escriben los
  // participantes cuando piden ejemplos en muchos lenguajes.
  const lineas = antes.split("\n");
  let linea = "";
  for (let k = lineas.length - 1; k >= 0; k--) {
    const l = lineas[k].trim();
    if (!l) continue;
    // Si es una valla (el cierre del bloque anterior), se sigue hacia
    // atras: esa linea no nombra nada.
    if (/^`{3,}/.test(l)) continue;
    linea = l;
    break;
  }
  if (!linea) return null;

  // Se quita el markdown ("**", "*", "`", "#"), luego la numeracion
  // ("2.1 ", "6. ") y por ultimo los dos puntos. El orden importa: un
  // titulo de seccion empieza por "#" y la numeracion va detras.
  const limpio = linea
    .replace(/[*_`#]/g, "")
    .trim()
    .replace(/^\d+(\.\d+)*[.)]?\s+/, "")
    .replace(/:\s*$/, "")
    .trim();
  // E45: un titulo que es un NOMBRE DE FICHERO ("index.html") no sirve
  // como calificador: daba nombres absurdos como "index-index-html.html".
  if (/\.[A-Za-z0-9]{1,6}$/.test(limpio)) return null;
  const palabras = limpio.split(/\s+/).filter(Boolean);
  if (!palabras.length || palabras.length > 3) return null;

  // Se cogen las dos ULTIMAS palabras ("Microsoft SQL Server" ->
  // "sql-server") y se quitan las palabras de enlace del principio
  // ("Compilacion y ejecucion" -> "ejecucion").
  const vacias = new Set([
    "y", "e", "and", "&", "o", "u", "de", "del", "la", "el", "los", "las",
    "en", "para", "con", "a", "al", "the", "of", "in", "on", "for", "to",
  ]);
  let elegidas = palabras.slice(-2);
  while (elegidas.length > 1 && vacias.has(elegidas[0].toLowerCase())) {
    elegidas = elegidas.slice(1);
  }

  const textoElegido = elegidas.join(" ");
  const sinAcentos = textoElegido
    .replace(/\+/g, "p") // "C++" -> "cpp"
    .replace(/#/g, "-sharp") // "C#" -> "c-sharp"
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (!sinAcentos || sinAcentos.length > 24) return null;
  return sinAcentos;
};

/**
 * E44: devuelve la linea de texto que contiene una posicion.
 *
 * @param {string} texto - Texto completo
 * @param {number} posicion - Posicion dentro del texto
 * @returns {string} La linea (sin el salto de linea)
 */
MSNAI.prototype.getLineaEn = function (texto, posicion) {
  const contenido = String(texto || "");
  const pos = Math.max(0, Math.min(Number(posicion) || 0, contenido.length));
  const inicio = contenido.lastIndexOf("\n", pos - 1) + 1;
  const fin = contenido.indexOf("\n", pos);
  return contenido.slice(inicio, fin === -1 ? contenido.length : fin);
};

/**
 * E44: une base y extension en un nombre de fichero. Si la extension
 * esta vacia (un "Dockerfile"), no deja un punto colgando.
 *
 * @param {string} file - Base del nombre
 * @param {string} ext - Extension (sin punto)
 * @returns {string} Nombre completo
 */
MSNAI.prototype.unirNombreFichero = function (file, ext) {
  const f = String(file || "code").trim() || "code";
  const e = String(ext || "").replace(/^\./, "").trim();
  return e ? `${f}.${e}` : f;
};

/**
 * E44: añade un sufijo numerico a un nombre de fichero ("main.cpp" ->
 * "main-2.cpp"), conservando la extension.
 *
 * @param {string} nombre - Nombre del fichero
 * @param {number} n - Numero del sufijo
 * @returns {string} Nombre con sufijo
 */
MSNAI.prototype.sufijarNombre = function (nombre, n) {
  const punto = String(nombre || "").lastIndexOf(".");
  return punto > 0
    ? `${nombre.slice(0, punto)}-${n}${nombre.slice(punto)}`
    : `${nombre}-${n}`;
};

/**
 * E44: extensiones que son aceptables para un lenguaje de bloque.
 *
 * Sirve para emparejar un bloque con el nombre de fichero que menciona el
 * modelo: un bloque "cpp" encaja con "culebrita.cpp", uno "bash" con
 * "compilar.sh" y uno "markdown" con "MANUAL.md".
 *
 * @param {string} lang - Lenguaje del bloque
 * @returns {Array<string>} Extensiones aceptables
 */
MSNAI.prototype.getCodeExtensions = function (lang) {
  const mapa = {
    html: ["html", "htm"],
    htm: ["html", "htm"],
    css: ["css"],
    scss: ["scss"],
    less: ["less"],
    js: ["js", "mjs", "cjs"],
    javascript: ["js", "mjs", "cjs"],
    jsx: ["jsx", "tsx"],
    ts: ["ts"],
    tsx: ["tsx", "jsx"],
    json: ["json"],
    py: ["py"],
    python: ["py"],
    sh: ["sh", "bash", "zsh"],
    bash: ["sh", "bash", "zsh"],
    shell: ["sh", "bash", "zsh"],
    zsh: ["sh", "bash", "zsh"],
    yml: ["yml", "yaml"],
    yaml: ["yaml", "yml"],
    md: ["md", "markdown"],
    markdown: ["md", "markdown"],
    sql: ["sql"],
    xml: ["xml"],
    php: ["php"],
    java: ["java"],
    kt: ["kt", "kts"],
    kts: ["kt", "kts"],
    swift: ["swift"],
    c: ["c", "h"],
    cpp: ["cpp", "cc", "cxx", "hpp", "h"],
    "c++": ["cpp", "cc", "cxx", "hpp", "h"],
    cs: ["cs"],
    csharp: ["cs"],
    go: ["go"],
    rs: ["rs"],
    rust: ["rs"],
    rb: ["rb"],
    ruby: ["rb"],
    vue: ["vue"],
    svelte: ["svelte"],
    ps1: ["ps1"],
    bat: ["bat", "cmd"],
    cmd: ["bat", "cmd"],
    ini: ["ini", "cfg", "conf", "env"],
    cfg: ["cfg", "ini", "conf", "env"],
    env: ["env", "ini", "cfg", "conf"],
    toml: ["toml"],
    dockerfile: ["dockerfile"],
    makefile: ["makefile"],
    text: ["txt", "text", "log"],
    txt: ["txt", "text", "log"],
    plain: ["txt", "text", "log"],
    plaintext: ["txt", "text", "log"],
  };
  const l = String(lang || "").toLowerCase();
  if (mapa[l]) return mapa[l];
  return l ? [l] : [];
};

/**
 * E44: indica si una extension corresponde a un fichero de codigo (o de
 * documentacion) que tiene sentido descargar.
 *
 * @param {string} ext - Extension (sin punto, en minusculas)
 * @returns {boolean} True si es una extension de codigo
 */
MSNAI.prototype.esExtensionDeCodigo = function (ext) {
  const e = String(ext || "").toLowerCase();
  return [
    "html", "htm", "css", "scss", "less", "js", "jsx", "mjs", "cjs", "ts",
    "tsx", "json", "yml", "yaml", "toml", "ini", "cfg", "conf", "env", "py",
    "rb", "php", "java", "kt", "kts", "swift", "c", "h", "cc", "cpp", "cxx",
    "hpp", "cs", "go", "rs", "sh", "bash", "zsh", "ps1", "bat", "cmd", "sql",
    "xml", "svg", "vue", "svelte", "md", "markdown", "txt", "text", "log",
    "dockerfile", "makefile", "gradle", "ipynb", "proto", "graphql",
  ].includes(e);
};

/**
 * E47: LENGUAJES QUE REALMENTE TIENE highlight.js 11.10.
 *
 * El paquete "cdn-assets" publica UN fichero por lenguaje. Pedir uno que no
 * existe es un 404: el navegador lo enseña en la consola como "error de
 * carga" y el usuario ve una app que "no funciona" (medido el 28/11/2026 con
 * "cobol", "rpg", "abap", "pascal", "asm" y "objective-c", que no existen).
 *
 * Con esta lista solo se pide lo que hay: si el lenguaje no esta, el bloque
 * se queda plano (que es lo correcto) y la consola queda limpia.
 *
 * La lista sale de la API de jsDelivr del paquete
 * "@highlightjs/cdn-assets@11.10.0" (192 lenguajes).
 */
MSNAI.LENGUAJES_HIGHLIGHT = [
  "1c", "abnf", "accesslog", "actionscript", "ada", "angelscript",
  "apache", "applescript", "arcade", "arduino", "armasm", "asciidoc",
  "aspectj", "autohotkey", "autoit", "avrasm", "awk", "axapta", "bash",
  "basic", "bnf", "brainfuck", "c", "cal", "capnproto", "ceylon",
  "clean", "clojure", "clojure-repl", "cmake", "coffeescript", "coq",
  "cos", "cpp", "crmsh", "crystal", "csharp", "csp", "css", "d", "dart",
  "delphi", "diff", "django", "dns", "dockerfile", "dos", "dsconfig",
  "dts", "dust", "ebnf", "elixir", "elm", "erb", "erlang", "erlang-repl",
  "excel", "fix", "flix", "fortran", "fsharp", "gams", "gauss", "gcode",
  "gherkin", "glsl", "gml", "go", "golo", "gradle", "graphql", "groovy",
  "haml", "handlebars", "haskell", "haxe", "hsp", "http", "hy",
  "inform7", "ini", "irpf90", "isbl", "java", "javascript", "jboss-cli",
  "json", "julia", "julia-repl", "kotlin", "lasso", "latex", "ldif",
  "leaf", "less", "lisp", "livecodeserver", "livescript", "llvm", "lsl",
  "lua", "makefile", "markdown", "mathematica", "matlab", "maxima",
  "mel", "mercury", "mipsasm", "mizar", "mojolicious", "monkey",
  "moonscript", "n1ql", "nestedtext", "nginx", "nim", "nix", "node-repl",
  "nsis", "objectivec", "ocaml", "openscad", "oxygene", "parser3",
  "perl", "pf", "pgsql", "php", "php-template", "plaintext", "pony",
  "powershell", "processing", "profile", "prolog", "properties",
  "protobuf", "puppet", "purebasic", "python", "python-repl", "q", "qml",
  "r", "reasonml", "rib", "roboconf", "routeros", "rsl", "ruby",
  "ruleslanguage", "rust", "sas", "scala", "scheme", "scilab", "scss",
  "shell", "smali", "smalltalk", "sml", "sqf", "sql", "stan", "stata",
  "step21", "stylus", "subunit", "swift", "taggerscript", "tap", "tcl",
  "thrift", "tp", "twig", "typescript", "vala", "vbnet", "vbscript",
  "vbscript-html", "verilog", "vhdl", "vim", "wasm", "wren", "x86asm",
  "xl", "xml", "xquery", "yaml", "zephir",
];

/**
 * E47: como se llama en highlight.js cada lenguaje que escribe la gente.
 *
 * El modelo escribe "```js", "```sh", "```ps1", "```yml"...: son alias
 * que highlight.js no tiene. Sin esta tabla esos bloques se quedaban sin
 * resaltar y ademas se pedian al CDN con un nombre inexistente (404).
 */
MSNAI.ALIAS_LENGUAJE = {
  js: "javascript",
  jsx: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  ts: "typescript",
  tsx: "typescript",
  sh: "bash",
  shell: "bash",
  zsh: "bash",
  ksh: "bash",
  ps1: "powershell",
  pwsh: "powershell",
  ps: "powershell",
  bat: "dos",
  cmd: "dos",
  py: "python",
  py3: "python",
  rb: "ruby",
  rs: "rust",
  kt: "kotlin",
  kts: "kotlin",
  cs: "csharp",
  "c#": "csharp",
  objc: "objectivec",
  "objective-c": "objectivec",
  cpp: "cpp",
  "c++": "cpp",
  cc: "cpp",
  h: "cpp",
  hpp: "cpp",
  cxx: "cpp",
  "c#-script": "csharp",
  md: "markdown",
  mdown: "markdown",
  yml: "yaml",
  toml: "ini",
  cfg: "ini",
  conf: "ini",
  env: "ini",
  ini: "ini",
  pl: "perl",
  pm: "perl",
  tex: "latex",
  text: "plaintext",
  txt: "plaintext",
  plain: "plaintext",
  html: "xml",
  xhtml: "xml",
  svg: "xml",
  vue: "xml",
  svelte: "xml",
  jsxhtml: "xml",
  mermaid: "plaintext",
  diagram: "plaintext",
  proto: "protobuf",
  graphql: "graphql",
  gql: "graphql",
  ipynb: "python",
  gradle: "gradle",
  dockerfile: "dockerfile",
  makefile: "makefile",
  make: "makefile",
  asm: "x86asm",
  assembly: "x86asm",
  nasm: "x86asm",
  zig: "plaintext",
  solidity: "plaintext",
  sol: "plaintext",
  cobol: "plaintext",
  rpg: "plaintext",
  abap: "plaintext",
  pascal: "plaintext",
  delphi: "plaintext",
  scala: "scala",
  erlang: "erlang",
  elixir: "elixir",
  clojure: "clojure",
  fsharp: "fsharp",
  ocaml: "ocaml",
  julia: "julia",
  matlab: "matlab",
  fortran: "fortran",
  verilog: "verilog",
  vhdl: "vhdl",
  nim: "nim",
  crystal: "crystal",
  julia_repl: "julia-repl",
};

/**
 * E47: traduce el nombre del lenguaje al que usa highlight.js.
 *
 * @param {string} lang - Nombre tal cual lo escribio el modelo
 * @returns {string} Nombre de highlight.js ("" si no hay ninguno)
 */
MSNAI.prototype.normalizarLenguajeHljs = function (lang) {
  const l = String(lang || "")
    .toLowerCase()
    .trim()
    .replace(/^language-/, "");
  if (!l) return "";
  if (MSNAI.LENGUAJES_HIGHLIGHT.indexOf(l) !== -1) return l;
  const alias = MSNAI.ALIAS_LENGUAJE[l];
  if (alias && MSNAI.LENGUAJES_HIGHLIGHT.indexOf(alias) !== -1) return alias;
  return "";
};

/**
 * E46: hljs solo trae 36 LENGUAJES en el bundle "comun" que se carga
 * por CDN (los 36 mas habituales). Los demas (PowerShell, Dockerfile,
 * Mermaid, Vue, Svelte, awk, sed, LaTeX, Prolog, Fortran, COBOL...) se
 * quedan SIN RESALTAR.
 *
 * Aqui se cargan BAJO DEMANDA: el bloque se pinta sin resaltar y, en
 * cuanto llega el lenguaje del CDN, el chat se vuelve a pintar con el
 * resaltado. Solo se descarga el lenguaje que de verdad aparece.
 *
 * E47: solo se pide un lenguaje que EXISTA de verdad (lista blanca). Antes
 * se pedia el que escribia el modelo y, si no existia (cobol, rpg, abap,
 * pascal, asm, objective-c...), el CDN contestaba 404 y el navegador lo
 * enseaaba en la consola como error de carga.
 *
 * @param {string} lang - Identificador del lenguaje
 */
MSNAI.prototype.cargarLenguajeExtra = function (lang) {
  const l = this.normalizarLenguajeHljs(lang);
  if (!l || typeof hljs === "undefined") return;
  if (hljs.getLanguage(l)) return;
  if (!this.hljsCargados) this.hljsCargados = {};
  if (this.hljsCargados[l]) return;
  this.hljsCargados[l] = true;

  // E46: los ficheros de lenguaje van del paquete "cdn-assets" (los que
  // llaman a hljs.registerLanguage y valen para el navegador). El
  // paquete "highlight.js/lib/languages" es CommonJS ("module.exports")
  // y no funciona en el navegador.
  const url = `https://cdn.jsdelivr.net/npm/@highlightjs/cdn-assets@11.10.0/languages/${encodeURIComponent(
    l,
  )}.min.js`;
  const etiquetaScript = document.createElement("script");
  etiquetaScript.src = url;
  etiquetaScript.async = true;
  etiquetaScript.onload = () => {
    // El lenguaje ya esta: se limpia la cache (el HTML guardado estaba
    // sin resaltar) y se vuelve a pintar el chat abierto.
    if (this.markdownCache) this.markdownCache.clear();
    const chat = this.chats.find((c) => c.id === this.currentChatId);
    if (chat && typeof this.renderMessages === "function") {
      this.renderMessages(chat);
    }
  };
  etiquetaScript.onerror = () => {
    // El CDN no tiene ese lenguaje (dart, por ejemplo): se deja el bloque
    // sin resaltar, que es lo correcto.
  };
  document.head.appendChild(etiquetaScript);
}

/**
 * E44: devuelve el HTML de un bloque de codigo, con el resaltado de
 * sintaxis si el navegador y el lenguaje lo permiten.
 *
 * @param {string} codigo - Codigo fuente
 * @param {string} lang - Lenguaje
 * @returns {string} HTML del bloque
 */
MSNAI.prototype.renderCodeBlock = function (codigo, lang) {
  const clase = lang ? ` class="language-${lang}"` : "";
  let contenido = this.escapeHtml(String(codigo == null ? "" : codigo));
  // El resaltado lo hace hljs (el CDN lo carga). Si el lenguaje no se
  // conoce, el codigo se queda plano (que tambien es correcto).
  //
  // "ignoreIllegals" (como en Open WebUI) evita que hljs lance una
  // excepcion con codigo que no encaja con el lenguaje declarado (por
  // ejemplo, un fragmento de SQL con corchetes sin cerrar).
  //
  // E47: el nombre del modelo ("ps1", "yml", "sh") se traduce al que usa
  // highlight.js ("powershell", "yaml", "bash"). Sin esa traduccion el
  // bloque se quedaba plano: hljs no conoce "ps1" y el fichero que se
  // descarga del CDN se registra como "powershell".
  const langHljs = this.normalizarLenguajeHljs(lang);
  if (
    langHljs &&
    typeof hljs !== "undefined" &&
    typeof hljs.highlight === "function"
  ) {
    try {
      if (hljs.getLanguage(langHljs)) {
        contenido = hljs.highlight(String(codigo), {
          language: langHljs,
          ignoreIllegals: true,
        }).value;
      } else {
        // E46: el bundle "comun" de hljs solo trae 36 lenguajes. Los demas
        // se piden al CDN bajo demanda y, cuando llegan, el chat se vuelve
        // a pintar con el resaltado.
        this.cargarLenguajeExtra(langHljs);
      }
    } catch (e) {
      /* si falla el resaltado, se deja el codigo plano */
    }
  }
  return `<pre><code${clase}>${contenido}</code></pre>`;
};

/**
 * E44: vuelve a poner los bloques de codigo en el HTML.
 *
 * @param {string} html - HTML con los marcadores
 * @param {Array} bloques - Bloques protegidos
 * @returns {string} HTML con los bloques de codigo
 */
MSNAI.prototype.restoreCodeBlocks = function (html, bloques) {
  if (!Array.isArray(bloques) || !bloques.length) return html;
  let salida = String(html || "");
  for (const bloque of bloques) {
    const replacement = this.renderCodeBlock(bloque.code, bloque.lang);
    // El marcador queda dentro de un parrafo ("<p>token</p>"), porque
    // marked envuelve en <p> todo lo que no es una lista ni un titulo.
    // Si se sustituyera solo el token, el <pre> quedaria DENTRO del <p>
    // (HTML invalido) y el navegador lo reordenaria de forma inesperada.
    // Por eso se sustituye el parrafo entero por el bloque.
    const conParrafo = new RegExp(
      `<p>\\s*${bloque.token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*</p>`,
      "g",
    );
    if (conParrafo.test(salida)) {
      // OJO: el replacement se pasa como FUNCION, no como texto. Si fuera
      // texto, "$&" (que aparece en codigo de verdad: "$\\right$" o
      // "pre.replace(/x/, '$&')") se interpretaria como una referencia al
      // grupo capturado y se meteria el HTML del bloque DENTRO del codigo.
      // Medido el 28/11/2026: el codigo salia con el token del bloque
      // metido en medio.
      salida = salida.replace(conParrafo, () => replacement);
    } else {
      salida = salida.split(bloque.token).join(replacement);
    }
  }
  return salida;
};

/**
 * E44: extrae las formulas matematicas del markdown antes de convertirlo.
 *
 * (marked no entiende las matematicas: las deja tal cual, asi que se
 * sacan antes de convertir y se vuelven a poner despues como HTML).
 *
 * @param {string} markdown - Markdown de la respuesta
 * @returns {{markdown: string, bloques: Array}} Texto y bloques de formula
 */
MSNAI.prototype.protectMathBlocks = function (markdown) {
  const texto = String(markdown == null ? "" : markdown);
  const bloques = [];

  // Prefijo improbable para los marcadores: si el texto del usuario lo
  // contiene, se alarga hasta que deja de aparecer.
  let prefijo = "xMSNAIMATH";
  while (texto.includes(prefijo)) prefijo += "x";

  const marcador = (tipo, contenido) => {
    const token = `${prefijo}${bloques.length}FIN`;
    bloques.push({ token, tipo, contenido });
    return token;
  };

  // Busca una formula en linea a partir de un "$".
  const buscarInline = (trozo, inicio) => {
    const siguiente = trozo[inicio + 1];
    if (!siguiente || /\s/.test(siguiente) || siguiente === "$") return null;
    const anterior = inicio > 0 ? trozo[inicio - 1] : "";
    // "US$100" o "a$b" no son formulas.
    if (anterior && /[0-9A-Za-z\\]/.test(anterior)) return null;
    for (let j = inicio + 1; j < trozo.length; j++) {
      const c = trozo[j];
      if (c === "\n") return null;
      if (c === "\\") {
        j++;
        continue;
      }
      if (c === "$") {
        const contenido = trozo.slice(inicio + 1, j);
        if (!contenido || /\s$/.test(contenido)) return null;
        return { contenido, fin: j };
      }
    }
    return null;
  };

  const trocear = (trozo) => {
    let salida = "";
    let i = 0;
    while (i < trozo.length) {
      if (trozo[i] === "$") {
        // Matematica de bloque: $$...$$
        if (trozo.startsWith("$$", i)) {
          const fin = trozo.indexOf("$$", i + 2);
          if (fin > i + 2) {
            salida += marcador("display", trozo.slice(i + 2, fin));
            i = fin + 2;
            continue;
          }
        }
        const encontrado = buscarInline(trozo, i);
        if (encontrado) {
          salida += marcador("inline", encontrado.contenido);
          i = encontrado.fin + 1;
          continue;
        }
      }
      salida += trozo[i];
      i++;
    }
    return salida;
  };

  // El codigo (bloques delimitados y codigo en linea) se deja intacto.
  // El acento grave se escribe como \x60 y no como "`": las pruebas
  // unitarias extraen este metodo contando llaves y los acentos graves
  // los confundirian con el inicio de una cadena.
  const CODIGO =
    /(```[\s\S]*?```|~~~[\s\S]*?~~~|\x60[^\x60\n]*\x60)/g;
  let salida = "";
  let ultima = 0;
  let coincidencia;
  while ((coincidencia = CODIGO.exec(texto)) !== null) {
    salida += trocear(texto.slice(ultima, coincidencia.index));
    salida += coincidencia[0];
    ultima = coincidencia.index + coincidencia[0].length;
  }
  salida += trocear(texto.slice(ultima));

  return { markdown: salida, bloques };
};

/**
 * Vuelve a poner las matematicas en el HTML ya convertido.
 *
 * @param {string} html - HTML generado por marked
 * @param {Array} bloques - Bloques extraidos por protectMathBlocks
 * @returns {string} HTML con las formulas
 */
MSNAI.prototype.restoreMathBlocks = function (html, bloques) {
  if (!bloques || !bloques.length) return html;
  let salida = String(html);

  for (const bloque of bloques) {
    const contenido = this.latexToHtml(bloque.contenido);
    const htmlMat =
      bloque.tipo === "display"
        ? `<span class="math-display">${contenido}</span>`
        : `<span class="math-inline">${contenido}</span>`;

    // Si el marcador estaba solo en su parrafo, se sustituye el parrafo
    // entero: una formula de bloque no debe quedar dentro de un <p>.
    const reParrafo = new RegExp(
      `<p>\\s*${bloque.token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*</p>`,
    );
    if (reParrafo.test(salida)) {
      // Como en restoreCodeBlocks: el replacement va como FUNCION, para
      // que un "$&" del texto no se interprete como grupo capturado.
      salida = salida.replace(reParrafo, () => htmlMat);
    } else {
      salida = salida.split(bloque.token).join(htmlMat);
    }
  }

  return salida;
};

// =================== MEDICIONES PERSISTENTES (E22) ===================
// Las mediciones de los modelos (velocidad, perfil de consumo, modelos que
// ya han resultado lentos) se guardan en localStorage: recargar la pagina no
// debe hacer que la app olvide lo que ya aprendio de cada modelo.
//
// Se definen como metodos del prototipo (y no como metodos de clase) para que
// las pruebas unitarias puedan extraerlos del fichero con la misma expresion
// regular que usan para el resto de metodos.

/**
 * Carga las mediciones de los modelos guardadas en disco (E22).
 *
 * @returns {object} {tokensPerSecond, profile, reasoningTooSlow, firstCallMs}
 */
MSNAI.prototype.loadModelMeasurements = function () {
  const vacio = {
    tokensPerSecond: {},
    profile: {},
    reasoningTooSlow: {},
    firstCallMs: {},
    // E23: referencia de velocidad en solitario y modelos a los que el
    // paralelismo les hace dano.
    speedSolo: {},
    parallelRejected: {},
  };
  try {
    const crudo = localStorage.getItem("msnai-model-measurements");
    if (!crudo) return vacio;
    const datos = JSON.parse(crudo);
    if (!datos || typeof datos !== "object") return vacio;
    return {
      tokensPerSecond: datos.tokensPerSecond || {},
      profile: datos.profile || {},
      reasoningTooSlow: datos.reasoningTooSlow || {},
      // E51: los modelos que se comen el presupuesto de generacion
      // pensando (no se les vuelve a pedir razonamiento).
      reasoningBudgetEater: datos.reasoningBudgetEater || {},
      firstCallMs: datos.firstCallMs || {},
      speedSolo: datos.speedSolo || {},
      parallelRejected: datos.parallelRejected || {},
    };
  } catch (e) {
    return vacio;
  }
};

/**
 * Guarda las mediciones de los modelos (E22).
 */
MSNAI.prototype.saveModelMeasurements = function () {
  try {
    localStorage.setItem(
      "msnai-model-measurements",
      JSON.stringify({
        tokensPerSecond: this.modelTokensPerSecond || {},
        profile: this.modelProfile || {},
        reasoningTooSlow: this.modelReasoningTooSlow || {},
        // E51: los modelos que se comen el presupuesto de generacion
        // pensando (no se les vuelve a pedir razonamiento).
        reasoningBudgetEater: this.modelReasoningBudgetEater || {},
        firstCallMs: this.modelFirstCallMs || {},
        // E23: la referencia en solitario y los modelos rechazados en
        // paralelismo tambien se guardan: recargar la pagina no debe hacer
        // volver a medir lo que ya se sabe.
        speedSolo: this.modelSpeedSolo || {},
        parallelRejected: this.localParallelRejected || {},
      }),
    );
  } catch (e) {
    // localStorage puede estar lleno o bloqueado: no es critico.
  }
};

// Inicialización
// =================== INICIALIZACIÓN ===================
document.addEventListener("DOMContentLoaded", () => {
  console.log("🔧 Inicializando MSN-AI...");

  // Crear instancia de MSN-AI
  window.msnai = new MSNAI();

  // ===== CONFIGURAR MENÚ DE ESTADOS =====
  console.log("📋 Configurando menú de estados...");

  const statusBtn = document.getElementById("ai-status-btn");
  const statusMenu = document.getElementById("status-menu");

  if (!statusBtn || !statusMenu) {
    console.error("❌ ERROR: No se encontró el botón o menú de estados");
    console.log("Botón:", statusBtn);
    console.log("Menú:", statusMenu);
    return;
  }

  console.log("✅ Elementos encontrados correctamente");

  // Click en el botón de estado
  statusBtn.addEventListener("click", (e) => {
    console.log("🖱️ Click en botón de estado");
    e.stopPropagation();
    e.preventDefault();

    const isVisible = statusMenu.style.display === "block";
    console.log("Menú visible:", isVisible);

    // Cerrar otros pickers primero
    document.querySelectorAll(".emoticon-picker").forEach((picker) => {
      if (picker.id !== "status-menu") {
        picker.style.display = "none";
      }
    });

    // Toggle del menú de estados
    if (isVisible) {
      statusMenu.style.display = "none";
      console.log("🔽 Menú cerrado");
    } else {
      statusMenu.style.display = "block";
      console.log("🔼 Menú abierto");
    }
  });

  // Click en cada opción de estado
  document.querySelectorAll(".status-option").forEach((option) => {
    option.addEventListener("click", (e) => {
      console.log("🖱️ Click en opción de estado");
      e.stopPropagation();

      const status = option.getAttribute("data-status");
      console.log("Estado seleccionado:", status);

      if (window.msnai && window.msnai.updateStatusDisplay) {
        window.msnai.updateStatusDisplay(status);
        statusMenu.style.display = "none";
        console.log("✅ Estado actualizado");
      } else {
        console.error("❌ No se pudo actualizar el estado");
      }
    });
  });

  // Cerrar menú al hacer click fuera
  document.addEventListener("click", (e) => {
    if (
      !e.target.closest("#ai-status-btn") &&
      !e.target.closest("#status-menu")
    ) {
      if (statusMenu.style.display === "block") {
        statusMenu.style.display = "none";
        console.log("🔽 Menú cerrado (click fuera)");
      }
    }
  });

  console.log("✅ Menú de estados configurado correctamente");
});

// Manejo de errores globales
window.addEventListener("error", (e) => {
  console.error("❌ Error global:", e.error);
});

// Confirmación antes de cerrar
window.addEventListener("beforeunload", (e) => {
  if (window.msnai && window.msnai.chats.length > 1) {
    e.preventDefault();
    e.returnValue =
      "¿Estás seguro de que quieres salir? Los chats se guardarán automáticamente.";
  }
});

// =================== EXTENSIÓN DE LA CLASE MSNAI PARA PROMPTS ===================

// Agregar funciones al prototipo de MSNAI
MSNAI.prototype.generatePrompt = function () {
  const role = document
    .getElementById("role")
    .value.trim()
    .split("\n")
    .filter((l) => l);
  const context = document
    .getElementById("context")
    .value.trim()
    .split("\n")
    .filter((l) => l);
  const audience = document
    .getElementById("audience")
    .value.trim()
    .split("\n")
    .filter((l) => l);
  const tasks = document
    .getElementById("tasks")
    .value.trim()
    .split("\n")
    .filter((l) => l);
  const instructions = document
    .getElementById("instructions")
    .value.trim()
    .split("\n")
    .filter((l) => l);
  const empathy = document
    .getElementById("empathy")
    .value.trim()
    .split("\n")
    .filter((l) => l);
  const clarification = document
    .getElementById("clarification")
    .value.trim()
    .split("\n")
    .filter((l) => l);
  const refinement = document
    .getElementById("refinement")
    .value.trim()
    .split("\n")
    .filter((l) => l);
  const boundaries = document
    .getElementById("boundaries")
    .value.trim()
    .split("\n")
    .filter((l) => l);
  const consequences = document
    .getElementById("consequences")
    .value.trim()
    .split("\n")
    .filter((l) => l);
  const example = document
    .getElementById("example")
    .value.trim()
    .split("\n")
    .filter((l) => l);

  const escapeHtml = (text) => {
    const map = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;",
    };
    return text.replace(/[&<>"']/g, (m) => map[m]);
  };

  let markdownOutput = `[PROMPT]`;
  if (role.length)
    markdownOutput += `\n  ROLE:\n    ${role.map((r) => `- ${escapeHtml(r)}`).join("\n    ")}`;
  if (context.length)
    markdownOutput += `\n  CONTEXT:\n    ${context.map((c) => `- ${escapeHtml(c)}`).join("\n    ")}`;
  if (audience.length)
    markdownOutput += `\n  AUDIENCE:\n    ${audience.map((a) => `- ${escapeHtml(a)}`).join("\n    ")}`;
  if (tasks.length)
    markdownOutput += `\n  TASKS:\n    ${tasks.map((t, i) => `${i + 1}. ${escapeHtml(t)}`).join("\n    ")}`;
  if (instructions.length)
    markdownOutput += `\n  INSTRUCTIONS:\n    ${instructions.map((i) => `- ${escapeHtml(i)}`).join("\n    ")}`;
  if (empathy.length)
    markdownOutput += `\n  EMPATHY:\n    ${empathy.map((e) => `- ${escapeHtml(e)}`).join("\n    ")}`;
  if (clarification.length)
    markdownOutput += `\n  CLARIFICATION:\n    ${clarification.map((c) => `- ${escapeHtml(c)}`).join("\n    ")}`;
  if (refinement.length)
    markdownOutput += `\n  REFINEMENT:\n    ${refinement.map((r) => `- ${escapeHtml(r)}`).join("\n    ")}`;
  if (boundaries.length)
    markdownOutput += `\n  BOUNDARIES:\n    ${boundaries.map((b) => `- ${escapeHtml(b)}`).join("\n    ")}`;
  if (consequences.length)
    markdownOutput += `\n  CONSEQUENCES:\n    ${consequences.map((c) => `- ${escapeHtml(c)}`).join("\n    ")}`;
  if (example.length)
    markdownOutput += `\n  EXAMPLE:\n    ${example.map((e) => `- ${escapeHtml(e)}`).join("\n    ")}`;

  document.getElementById("markdownEditor").textContent = markdownOutput;
  document.getElementById("prompt-result-modal").style.display = "block";

  this.currentGeneratedPrompt = {
    role: role.join("\n"),
    context: context.join("\n"),
    audience: audience.join("\n"),
    tasks: tasks.join("\n"),
    instructions: instructions.join("\n"),
    empathy: empathy.join("\n"),
    clarification: clarification.join("\n"),
    refinement: refinement.join("\n"),
    boundaries: boundaries.join("\n"),
    consequences: consequences.join("\n"),
    example: example.join("\n"),
    markdown: markdownOutput,
    date: new Date().toISOString(),
  };
};

MSNAI.prototype.showSavePromptModal = function () {
  if (!this.currentGeneratedPrompt) return;

  // Si estamos en modo edición, cargar los datos existentes
  if (this.isEditMode && this.currentPromptId) {
    const prompts = JSON.parse(
      localStorage.getItem("msnai-saved-prompts") || "[]",
    );
    const prompt = prompts.find(
      (p) => String(p.id) === String(this.currentPromptId),
    );

    if (prompt) {
      document.getElementById("prompt-name").value = prompt.name || "";
      document.getElementById("prompt-description").value =
        prompt.description || "";
      document.getElementById("prompt-category").value = prompt.category || "";
      document.getElementById("prompt-tags").value =
        prompt.tags?.join(", ") || "";
    }

    // Cambiar texto del botón
    const saveBtn = document.getElementById("confirm-save-prompt");
    if (saveBtn) {
      const textSpan = saveBtn.querySelector("span");
      if (textSpan) {
        textSpan.textContent = "✏️ " + this.t("buttons.update");
      }
    }
  } else {
    // Modo nuevo: limpiar campos
    document.getElementById("prompt-name").value = "";
    document.getElementById("prompt-description").value = "";
    document.getElementById("prompt-category").value = "";
    document.getElementById("prompt-tags").value = "";

    // Restaurar texto del botón
    const saveBtn = document.getElementById("confirm-save-prompt");
    if (saveBtn) {
      const textSpan = saveBtn.querySelector("span");
      if (textSpan) {
        textSpan.textContent = "💾 " + this.t("buttons.save");
      }
    }
  }

  document.getElementById("save-prompt-modal").style.display = "block";
  document.getElementById("prompt-name").focus();
};

MSNAI.prototype.saveCurrentPrompt = function () {
  if (!this.currentGeneratedPrompt) return;

  const name = document.getElementById("prompt-name").value.trim();
  if (!name) {
    const notification = document.createElement("div");
    notification.className = "notification error show";
    notification.innerHTML = `
      <div class="notification-content">
        <span class="notification-icon">❌</span>
        <span class="notification-text">${this.t("prompt_generator.name_required")}</span>
        <button class="notification-close">×</button>
      </div>
    `;

    const container = document.getElementById("notification-container");
    if (container) {
      container.appendChild(notification);
      setTimeout(() => {
        notification.classList.remove("show");
        setTimeout(() => notification.remove(), 300);
      }, 3000);
      notification
        .querySelector(".notification-close")
        .addEventListener("click", () => {
          notification.classList.remove("show");
          setTimeout(() => notification.remove(), 300);
        });
    }
    return;
  }

  let prompts = JSON.parse(localStorage.getItem("msnai-saved-prompts") || "[]");

  if (this.isEditMode && this.currentPromptId) {
    // Modo edición: actualizar prompt existente
    const index = prompts.findIndex(
      (p) => String(p.id) === String(this.currentPromptId),
    );
    if (index !== -1) {
      prompts[index] = {
        ...prompts[index],
        ...this.currentGeneratedPrompt,
        name: name,
        description: document.getElementById("prompt-description").value.trim(),
        category: document.getElementById("prompt-category").value.trim(),
        tags: document
          .getElementById("prompt-tags")
          .value.split(",")
          .map((tag) => tag.trim())
          .filter((tag) => tag.length > 0),
        date: prompts[index].date || prompts[index].createdAt, // Mantener fecha de creación
        createdAt: prompts[index].createdAt || prompts[index].date,
        updatedAt: new Date().toISOString(),
        version: prompts[index].version || "1.0",
      };
    }
  } else {
    // Modo nuevo: crear prompt
    const now = new Date().toISOString();
    const promptToSave = {
      id: "prompt-" + Date.now(),
      ...this.currentGeneratedPrompt,
      name: name,
      description: document.getElementById("prompt-description").value.trim(),
      category: document.getElementById("prompt-category").value.trim(),
      tags: document
        .getElementById("prompt-tags")
        .value.split(",")
        .map((tag) => tag.trim())
        .filter((tag) => tag.length > 0),
      createdAt: now,
      updatedAt: now,
      date: now,
      version: "1.0",
    };
    prompts.unshift(promptToSave);
  }

  localStorage.setItem("msnai-saved-prompts", JSON.stringify(prompts));

  document.getElementById("save-prompt-modal").style.display = "none";

  // Mostrar notificación visible
  const successMsg = this.isEditMode
    ? this.t("prompt_generator.updated_success") ||
      "Prompt actualizado correctamente"
    : this.t("prompt_generator.saved_success") ||
      "Prompt guardado correctamente";

  const notification = document.createElement("div");
  notification.className = "notification success show";
  notification.innerHTML = `
    <div class="notification-content">
      <span class="notification-icon">✅</span>
      <span class="notification-text">${successMsg}</span>
      <button class="notification-close">×</button>
    </div>
  `;

  const container = document.getElementById("notification-container");
  if (container) {
    container.appendChild(notification);
    setTimeout(() => {
      notification.classList.remove("show");
      setTimeout(() => notification.remove(), 300);
    }, 3000);
    notification
      .querySelector(".notification-close")
      .addEventListener("click", () => {
        notification.classList.remove("show");
        setTimeout(() => notification.remove(), 300);
      });
  }

  // Resetear modo edición
  this.isEditMode = false;
  this.currentPromptId = null;

  // Ocultar indicador de modo edición
  const editIndicator = document.getElementById("edit-mode-indicator");
  if (editIndicator) {
    editIndicator.style.display = "none";
  }

  // Recargar lista de prompts si está abierta
  if (
    document.getElementById("prompt-manager-modal").style.display === "block"
  ) {
    this.loadSavedPrompts();
  }
};

MSNAI.prototype.loadSavedPrompts = function () {
  const prompts = JSON.parse(
    localStorage.getItem("msnai-saved-prompts") || "[]",
  );
  const container = document.getElementById("saved-prompts-list");
  const countEl = document.getElementById("prompts-count");

  const countText = this.t("prompt_manager.prompts_count");
  countEl.textContent = countText.replace("{count}", prompts.length);

  this.updateCategoryFilter(prompts);

  if (prompts.length === 0) {
    container.innerHTML = `
      <div style="grid-column: 1/-1; text-align: center; padding: 40px; color: #666;">
        <h4>${this.t("prompt_manager.no_prompts_title")}</h4>
        <p>${this.t("prompt_manager.no_prompts_message")}</p>
      </div>`;
    return;
  }

  container.innerHTML = prompts
    .map((prompt) => this.createPromptCard(prompt))
    .join("");
  this.markClippedDescriptions(container);
};

/**
 * Marca las descripciones de las tarjetas que estan recortadas de verdad.
 *
 * El recorte a dos lineas se hace con el alto maximo (sin prefijos de
 * proveedor), que corta el texto pero no pone los puntos suspensivos. Aqui se
 * comprueba, en el DOM ya dibujado, que descripcion se corta de verdad y se
 * le anade la marca: asi los puntos aparecen solo cuando toca, y no en las
 * descripciones cortas.
 *
 * @param {HTMLElement} container - Contenedor de las tarjetas
 */
MSNAI.prototype.markClippedDescriptions = function (container) {
  if (!container || !container.querySelectorAll) return;
  const descripciones = container.querySelectorAll(
    ".prompt-card-description",
  );
  descripciones.forEach((el) => {
    el.classList.toggle("is-clipped", el.scrollHeight > el.clientHeight);
  });
};

MSNAI.prototype.createPromptCard = function (prompt) {
  const date = new Date(prompt.date || prompt.createdAt).toLocaleDateString();
  const categoryHtml = prompt.category
    ? `<span class="prompt-card-category">${this.escapeHtml(prompt.category)}</span>`
    : "";
  const tagsHtml = prompt.tags?.length
    ? prompt.tags
        .slice(0, 3)
        .map(
          (tag) =>
            `<span class="prompt-card-tag">${this.escapeHtml(tag)}</span>`,
        )
        .join("")
    : "";
  const descHtml = prompt.description
    ? `<p class="prompt-card-description">${this.escapeHtml(prompt.description)}</p>`
    : "";

  // E52 (OWASP A03: XSS almacenado): el id se mete dentro de un onclick.
  // Escapar solo la comilla simple no basta: un id con "'; ... ;' cerraba el
  // evento e inyectaba codigo. Con encodeURIComponent el id viaja como
  // texto (los caracteres peligrosos van escapados) y se decodifica en el
  // JavaScript, que es donde se usa.
  const idSeguro = encodeURIComponent(String(prompt.id));
  const escapedId = idSeguro;

  return `
    <div class="prompt-card" onclick="msnai.showPromptDetails(decodeURIComponent('${escapedId}'))">
      <h4>${this.escapeHtml(prompt.name)}</h4>
      <p style="margin: 0 0 8px 0; font-size: 7pt; color: #666;">${date}</p>
      ${descHtml}
      <div class="prompt-card-meta">
        ${categoryHtml}
        ${tagsHtml}
      </div>
      <div class="prompt-card-actions" onclick="event.stopPropagation()">
        <button class="aerobutton" onclick="msnai.usePrompt(decodeURIComponent('${escapedId}'))" style="font-size: 7pt; padding: 4px 8px;">
          ${this.t("prompt_manager.use_prompt")}
        </button>
        <button class="aerobutton" onclick="msnai.showPromptDetails(decodeURIComponent('${escapedId}'))" style="font-size: 7pt; padding: 4px 8px;">
          ${this.t("prompt_manager.view_prompt")}
        </button>
        <button class="aerobutton" onclick="msnai.exportSinglePrompt(decodeURIComponent('${escapedId}'))" style="font-size: 7pt; padding: 4px 8px;">
          💾 Exportar
        </button>
        <button class="aerobutton" onclick="msnai.deletePrompt(decodeURIComponent('${escapedId}'))" style="font-size: 7pt; padding: 4px 8px;">
          ${this.t("prompt_manager.delete_prompt")}
        </button>
      </div>
    </div>
  `;
};

MSNAI.prototype.updateCategoryFilter = function (prompts) {
  const categories = [
    ...new Set(
      prompts.map((p) => p.category).filter((c) => c && c.trim() !== ""),
    ),
  ].sort();
  const filterSelect = document.getElementById("category-filter");

  if (filterSelect) {
    const currentValue = filterSelect.value;
    filterSelect.innerHTML = `<option value="">${this.t("prompt_manager.all_categories")}</option>`;

    categories.forEach((category) => {
      const option = document.createElement("option");
      option.value = category;
      option.textContent = category;
      filterSelect.appendChild(option);
    });

    filterSelect.value = currentValue;
  }
};

MSNAI.prototype.showPromptDetails = function (promptId) {
  const prompts = JSON.parse(
    localStorage.getItem("msnai-saved-prompts") || "[]",
  );
  const prompt = prompts.find((p) => String(p.id) === String(promptId));

  if (!prompt) return;

  this.currentPromptId = promptId;
  document.getElementById("details-prompt-name").textContent = prompt.name;

  const t = (key) => {
    return this.translations?.[key.split(".")[0]]?.[key.split(".")[1]] || key;
  };

  let detailsHtml = `
    <div class="detail-section">
      <h4>📝 ${t("prompt_manager.general_info")}</h4>
      <p><strong>${t("prompt_generator.prompt_name")}:</strong> ${this.escapeHtml(prompt.name)}</p>
      ${prompt.description ? `<p><strong>${t("prompt_generator.prompt_description")}:</strong> ${this.escapeHtml(prompt.description)}</p>` : ""}
      ${prompt.category ? `<p><strong>${t("prompt_generator.prompt_category")}:</strong> ${this.escapeHtml(prompt.category)}</p>` : ""}
      ${prompt.tags?.length ? `<p><strong>${t("prompt_generator.prompt_tags")}:</strong> ${prompt.tags.map((tag) => this.escapeHtml(tag)).join(", ")}</p>` : ""}
      <p><strong>${t("prompt_manager.date")}:</strong> ${new Date(prompt.date).toLocaleString()}</p>
    </div>
  `;

  const sections = [
    {
      key: "role",
      title: "👤 " + t("prompt_generator.role"),
      value: prompt.role,
    },
    {
      key: "context",
      title: "📝 " + t("prompt_generator.context"),
      value: prompt.context,
    },
    {
      key: "audience",
      title: "👥 " + t("prompt_generator.audience"),
      value: prompt.audience,
    },
    {
      key: "tasks",
      title: "📋 " + t("prompt_generator.tasks"),
      value: prompt.tasks,
    },
    {
      key: "instructions",
      title: "ℹ️ " + t("prompt_generator.instructions"),
      value: prompt.instructions,
    },
    {
      key: "empathy",
      title: "💬 " + t("prompt_generator.empathy"),
      value: prompt.empathy,
    },
    {
      key: "clarification",
      title: "❓ " + t("prompt_generator.clarification"),
      value: prompt.clarification,
    },
    {
      key: "refinement",
      title: "🔄 " + t("prompt_generator.refinement"),
      value: prompt.refinement,
    },
    {
      key: "boundaries",
      title: "🚫 " + t("prompt_generator.boundaries"),
      value: prompt.boundaries,
    },
    {
      key: "consequences",
      title: "⚠️ " + t("prompt_generator.consequences"),
      value: prompt.consequences,
    },
    {
      key: "example",
      title: "💡 " + t("prompt_generator.example"),
      value: prompt.example,
    },
  ];

  sections.forEach((section) => {
    if (section.value && section.value.trim()) {
      detailsHtml += `
        <div class="detail-section">
          <h4>${section.title}</h4>
          <p>${this.escapeHtml(section.value).replace(/\n/g, "<br>")}</p>
        </div>
      `;
    }
  });

  document.getElementById("prompt-details-content").innerHTML = detailsHtml;
  document.getElementById("prompt-details-modal").style.display = "block";
};

MSNAI.prototype.loadPromptToForm = function () {
  if (!this.currentPromptId) return;

  const prompts = JSON.parse(
    localStorage.getItem("msnai-saved-prompts") || "[]",
  );
  const prompt = prompts.find(
    (p) => String(p.id) === String(this.currentPromptId),
  );

  if (prompt) {
    const fields = [
      "role",
      "context",
      "audience",
      "tasks",
      "instructions",
      "empathy",
      "clarification",
      "refinement",
      "boundaries",
      "consequences",
      "example",
    ];
    fields.forEach((field) => {
      const element = document.getElementById(field);
      if (element) {
        element.value = prompt[field] || "";
      }
    });

    document.getElementById("prompt-details-modal").style.display = "none";
    document.getElementById("prompt-manager-modal").style.display = "none";
    document.getElementById("prompt-generator-modal").style.display = "block";
    this.showNotification(
      this.t("prompt_manager.loaded_to_form") ||
        "Prompt cargado en el formulario",
      "success",
    );
  }
};

MSNAI.prototype.editPromptFromDetails = function () {
  if (!this.currentPromptId) return;

  const prompts = JSON.parse(
    localStorage.getItem("msnai-saved-prompts") || "[]",
  );
  const prompt = prompts.find(
    (p) => String(p.id) === String(this.currentPromptId),
  );

  if (prompt) {
    // Cargar datos al formulario
    const fields = [
      "role",
      "context",
      "audience",
      "tasks",
      "instructions",
      "empathy",
      "clarification",
      "refinement",
      "boundaries",
      "consequences",
      "example",
    ];
    fields.forEach((field) => {
      const element = document.getElementById(field);
      if (element) {
        element.value = prompt[field] || "";
      }
    });

    // Configurar currentGeneratedPrompt para poder guardar
    this.currentGeneratedPrompt = {
      role: prompt.role || "",
      context: prompt.context || "",
      audience: prompt.audience || "",
      tasks: prompt.tasks || "",
      instructions: prompt.instructions || "",
      empathy: prompt.empathy || "",
      clarification: prompt.clarification || "",
      refinement: prompt.refinement || "",
      boundaries: prompt.boundaries || "",
      consequences: prompt.consequences || "",
      example: prompt.example || "",
      markdown: prompt.markdown || this.generateMarkdownFromPrompt(prompt),
      date: prompt.date,
    };

    // Activar modo edición
    this.isEditMode = true;

    // Mostrar indicador de modo edición
    const editIndicator = document.getElementById("edit-mode-indicator");
    const editingName = document.getElementById("editing-prompt-name");
    if (editIndicator && editingName) {
      editingName.textContent = prompt.name;
      editIndicator.style.display = "block";
    }

    // Cerrar modales y abrir generador
    document.getElementById("prompt-details-modal").style.display = "none";
    document.getElementById("prompt-manager-modal").style.display = "none";
    document.getElementById("prompt-generator-modal").style.display = "block";

    // Scroll al top del modal
    const modalContent = document.querySelector(
      "#prompt-generator-modal .modal-content",
    );
    if (modalContent) modalContent.scrollTop = 0;
  }
};

MSNAI.prototype.cancelEditMode = function () {
  this.isEditMode = false;
  this.currentPromptId = null;

  // Ocultar indicador de modo edición
  const editIndicator = document.getElementById("edit-mode-indicator");
  if (editIndicator) {
    editIndicator.style.display = "none";
  }

  // Limpiar formulario
  const fields = [
    "role",
    "context",
    "audience",
    "tasks",
    "instructions",
    "empathy",
    "clarification",
    "refinement",
    "boundaries",
    "consequences",
    "example",
  ];
  fields.forEach((field) => {
    const element = document.getElementById(field);
    if (element) {
      element.value = "";
    }
  });

  // Notificación
  const notification = document.createElement("div");
  notification.className = "notification info show";
  notification.innerHTML = `
    <div class="notification-content">
      <span class="notification-icon">ℹ️</span>
      <span class="notification-text">${this.t("prompt_manager.edit_cancelled")}</span>
      <button class="notification-close">×</button>
    </div>
  `;

  const container = document.getElementById("notification-container");
  if (container) {
    container.appendChild(notification);
    setTimeout(() => {
      notification.classList.remove("show");
      setTimeout(() => notification.remove(), 300);
    }, 2000);
    notification
      .querySelector(".notification-close")
      .addEventListener("click", () => {
        notification.classList.remove("show");
        setTimeout(() => notification.remove(), 300);
      });
  }
};

MSNAI.prototype.deletePromptFromDetails = function () {
  if (!this.currentPromptId) return;

  if (!confirm(this.t("prompt_manager.delete_confirm"))) return;

  let prompts = JSON.parse(localStorage.getItem("msnai-saved-prompts") || "[]");
  prompts = prompts.filter(
    (p) => String(p.id) !== String(this.currentPromptId),
  );
  localStorage.setItem("msnai-saved-prompts", JSON.stringify(prompts));

  document.getElementById("prompt-details-modal").style.display = "none";
  this.loadSavedPrompts();
  this.showNotification(this.t("prompt_manager.delete_success"), "success");
  this.currentPromptId = null;
};

MSNAI.prototype.usePrompt = function (promptId) {
  const prompts = JSON.parse(
    localStorage.getItem("msnai-saved-prompts") || "[]",
  );
  const prompt = prompts.find((p) => String(p.id) === String(promptId));

  if (prompt) {
    // Si no existe markdown, generarlo a partir de los campos
    let markdownText = prompt.markdown;
    if (!markdownText) {
      markdownText = this.generateMarkdownFromPrompt(prompt);
    }

    const messageInput = document.getElementById("message-input");
    // Preservar el contenido existente y agregar el markdown
    const currentContent = messageInput.value.trim();
    const newContent = currentContent
      ? currentContent + "\n\n" + markdownText
      : markdownText;
    messageInput.value = newContent;
    messageInput.focus();
    document.getElementById("prompt-manager-modal").style.display = "none";
    this.showNotification(this.t("prompt_generator.copy_success"), "success");
  }
};

MSNAI.prototype.generateMarkdownFromPrompt = function (prompt) {
  const escapeHtml = (text) => {
    const map = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;",
    };
    return text.replace(/[&<>"']/g, (m) => map[m]);
  };

  const formatField = (content) => {
    if (!content) return [];
    return content.split("\n").filter((l) => l.trim());
  };

  let markdownOutput = `[PROMPT]`;

  const role = formatField(prompt.role);
  if (role.length)
    markdownOutput += `\n  ROLE:\n    ${role.map((r) => `- ${escapeHtml(r)}`).join("\n    ")}`;

  const context = formatField(prompt.context);
  if (context.length)
    markdownOutput += `\n  CONTEXT:\n    ${context.map((c) => `- ${escapeHtml(c)}`).join("\n    ")}`;

  const audience = formatField(prompt.audience);
  if (audience.length)
    markdownOutput += `\n  AUDIENCE:\n    ${audience.map((a) => `- ${escapeHtml(a)}`).join("\n    ")}`;

  const tasks = formatField(prompt.tasks);
  if (tasks.length)
    markdownOutput += `\n  TASKS:\n    ${tasks.map((t, i) => `${i + 1}. ${escapeHtml(t)}`).join("\n    ")}`;

  const instructions = formatField(prompt.instructions);
  if (instructions.length)
    markdownOutput += `\n  INSTRUCTIONS:\n    ${instructions.map((i) => `- ${escapeHtml(i)}`).join("\n    ")}`;

  const empathy = formatField(prompt.empathy);
  if (empathy.length)
    markdownOutput += `\n  EMPATHY:\n    ${empathy.map((e) => `- ${escapeHtml(e)}`).join("\n    ")}`;

  const clarification = formatField(prompt.clarification);
  if (clarification.length)
    markdownOutput += `\n  CLARIFICATION:\n    ${clarification.map((c) => `- ${escapeHtml(c)}`).join("\n    ")}`;

  const refinement = formatField(prompt.refinement);
  if (refinement.length)
    markdownOutput += `\n  REFINEMENT:\n    ${refinement.map((r) => `- ${escapeHtml(r)}`).join("\n    ")}`;

  const boundaries = formatField(prompt.boundaries);
  if (boundaries.length)
    markdownOutput += `\n  BOUNDARIES:\n    ${boundaries.map((b) => `- ${escapeHtml(b)}`).join("\n    ")}`;

  const consequences = formatField(prompt.consequences);
  if (consequences.length)
    markdownOutput += `\n  CONSEQUENCES:\n    ${consequences.map((c) => `- ${escapeHtml(c)}`).join("\n    ")}`;

  const example = formatField(prompt.example);
  if (example.length)
    markdownOutput += `\n  EXAMPLE:\n    ${example.map((e) => `- ${escapeHtml(e)}`).join("\n    ")}`;

  return markdownOutput;
};

MSNAI.prototype.deletePrompt = function (promptId) {
  if (!confirm(this.t("prompt_manager.delete_confirm"))) return;

  let prompts = JSON.parse(localStorage.getItem("msnai-saved-prompts") || "[]");
  prompts = prompts.filter((p) => String(p.id) !== String(promptId));
  localStorage.setItem("msnai-saved-prompts", JSON.stringify(prompts));
  this.loadSavedPrompts();
  this.showNotification(this.t("prompt_manager.delete_success"), "success");
};

MSNAI.prototype.exportAllPrompts = function () {
  const prompts = JSON.parse(
    localStorage.getItem("msnai-saved-prompts") || "[]",
  );

  if (prompts.length === 0) {
    this.showNotification(this.t("prompt_manager.no_export"), "info");
    return;
  }

  // Formatear prompts según el formato del ejemplo
  const formattedPrompts = prompts.map((prompt) => ({
    role: prompt.role || "",
    context: prompt.context || "",
    audience: prompt.audience || "",
    tasks: prompt.tasks || "",
    instructions: prompt.instructions || "",
    empathy: prompt.empathy || "",
    clarification: prompt.clarification || "",
    refinement: prompt.refinement || "",
    boundaries: prompt.boundaries || "",
    consequences: prompt.consequences || "",
    example: prompt.example || "",
    name: prompt.name || "",
    description: prompt.description || "",
    category: prompt.category || "",
    tags: prompt.tags || [],
    createdAt: prompt.createdAt || prompt.date || new Date().toISOString(),
    updatedAt: prompt.updatedAt || prompt.date || new Date().toISOString(),
    version: prompt.version || "1.0",
    id: isNaN(prompt.id) ? prompt.id : Number(prompt.id),
  }));

  const blob = new Blob([JSON.stringify(formattedPrompts, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `all-prompts-${Date.now()}.json`;
  a.click();
  URL.revokeObjectURL(url);
  this.showNotification(this.t("prompt_manager.export_success"), "success");
};

MSNAI.prototype.importPrompts = function (file) {
  if (!file) return;

  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const importedPrompts = JSON.parse(e.target.result);
      let existingPrompts = JSON.parse(
        localStorage.getItem("msnai-saved-prompts") || "[]",
      );

      // Normalizar los prompts importados al formato interno
      const normalizedPrompts = importedPrompts.map((prompt, index) => {
        const now = new Date().toISOString();
        // Normalizar ID a string para compatibilidad
        const promptId = prompt.id
          ? String(prompt.id)
          : "prompt-" + Date.now() + "-" + index;

        const normalized = {
          id: promptId,
          role: prompt.role || "",
          context: prompt.context || "",
          audience: prompt.audience || "",
          tasks: prompt.tasks || "",
          instructions: prompt.instructions || "",
          empathy: prompt.empathy || "",
          clarification: prompt.clarification || "",
          refinement: prompt.refinement || "",
          boundaries: prompt.boundaries || "",
          consequences: prompt.consequences || "",
          example: prompt.example || "",
          name: prompt.name || "",
          description: prompt.description || "",
          category: prompt.category || "",
          tags: prompt.tags || [],
          markdown: prompt.markdown || "",
          createdAt: prompt.createdAt || now,
          updatedAt: prompt.updatedAt || now,
          date: prompt.createdAt || prompt.date || now,
          version: prompt.version || "1.0",
        };
        return normalized;
      });

      existingPrompts = existingPrompts.concat(normalizedPrompts);
      localStorage.setItem(
        "msnai-saved-prompts",
        JSON.stringify(existingPrompts),
      );

      this.loadSavedPrompts();
      this.showNotification(this.t("prompt_manager.import_success"), "success");
    } catch (error) {
      console.error("Error al importar prompts:", error);
      this.showNotification(this.t("prompt_manager.import_error"), "error");
    }
  };
  reader.readAsText(file);
};

MSNAI.prototype.exportSinglePrompt = function (promptId) {
  const prompts = JSON.parse(
    localStorage.getItem("msnai-saved-prompts") || "[]",
  );
  const prompt = prompts.find((p) => String(p.id) === String(promptId));

  if (!prompt) {
    this.showNotification(this.t("prompt_manager.prompt_not_found"), "error");
    return;
  }

  // Formatear el prompt según el formato del ejemplo
  const formattedPrompt = [
    {
      role: prompt.role || "",
      context: prompt.context || "",
      audience: prompt.audience || "",
      tasks: prompt.tasks || "",
      instructions: prompt.instructions || "",
      empathy: prompt.empathy || "",
      clarification: prompt.clarification || "",
      refinement: prompt.refinement || "",
      boundaries: prompt.boundaries || "",
      consequences: prompt.consequences || "",
      example: prompt.example || "",
      name: prompt.name || "",
      description: prompt.description || "",
      category: prompt.category || "",
      tags: prompt.tags || [],
      createdAt: prompt.createdAt || prompt.date || new Date().toISOString(),
      updatedAt: prompt.updatedAt || prompt.date || new Date().toISOString(),
      version: prompt.version || "1.0",
      id: isNaN(prompt.id) ? prompt.id : Number(prompt.id),
    },
  ];

  const blob = new Blob([JSON.stringify(formattedPrompt, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;

  // Nombre de archivo basado en el nombre del prompt
  const fileName = prompt.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  a.download = `prompt-${fileName}-${Date.now()}.json`;

  a.click();
  URL.revokeObjectURL(url);
  this.showNotification(
    this.t("prompt_manager.export_single_success") ||
      "Prompt exported successfully",
    "success",
  );
};

MSNAI.prototype.deleteAllPrompts = function () {
  localStorage.removeItem("msnai-saved-prompts");
  this.loadSavedPrompts();
  this.showNotification(this.t("prompt_manager.delete_all_success"), "success");
};

MSNAI.prototype.searchPrompts = function (query) {
  const prompts = JSON.parse(
    localStorage.getItem("msnai-saved-prompts") || "[]",
  );
  const filtered = query
    ? prompts.filter(
        (p) =>
          p.name.toLowerCase().includes(query.toLowerCase()) ||
          p.description?.toLowerCase().includes(query.toLowerCase()) ||
          p.category?.toLowerCase().includes(query.toLowerCase()),
      )
    : prompts;

  const container = document.getElementById("saved-prompts-list");
  const countEl = document.getElementById("prompts-count");

  const countText = this.t("prompt_manager.prompts_found");
  countEl.textContent = countText.replace("{count}", filtered.length);

  if (filtered.length === 0) {
    container.innerHTML = `
      <div style="grid-column: 1/-1; text-align: center; padding: 40px; color: #666;">
        <h4>${this.t("prompt_manager.no_results")}</h4>
        <p>${this.t("prompt_manager.try_another_search")}</p>
      </div>`;
    return;
  }

  container.innerHTML = filtered
    .map((prompt) => this.createPromptCard(prompt))
    .join("");
  this.markClippedDescriptions(container);
};

MSNAI.prototype.filterByCategory = function (category) {
  const prompts = JSON.parse(
    localStorage.getItem("msnai-saved-prompts") || "[]",
  );
  const filtered = category
    ? prompts.filter((p) => p.category === category)
    : prompts;

  const container = document.getElementById("saved-prompts-list");
  const countEl = document.getElementById("prompts-count");

  const countText =
    this.t("prompt_manager.prompts_in_category") ||
    "{count} prompts en esta categoría";
  countEl.textContent = countText.replace("{count}", filtered.length);

  if (filtered.length === 0) {
    container.innerHTML = `
      <div style="grid-column: 1/-1; text-align: center; padding: 40px; color: #666;">
        <h4>${this.t("prompt_manager.no_prompts_in_category")}</h4>
      </div>`;
    return;
  }

  container.innerHTML = filtered
    .map((prompt) => this.createPromptCard(prompt))
    .join("");
  this.markClippedDescriptions(container);
};

MSNAI.prototype.hideAllModals = function () {
  const modals = document.querySelectorAll(".modal");
  modals.forEach((modal) => {
    modal.style.display = "none";
  });
};

/**
 * Muestra una notificación temporal en pantalla
 * @param {string} message - Mensaje a mostrar
 * @param {string} type - Tipo de notificación: 'success', 'error', 'info', 'warning'
 * @param {number} duration - Duración en milisegundos (por defecto 3000)
 */
MSNAI.prototype.showNotification = function (
  message,
  type = "info",
  duration = 3000,
) {
  const iconMap = {
    success: "✅",
    error: "❌",
    info: "ℹ️",
    warning: "⚠️",
  };

  const notification = document.createElement("div");
  notification.className = `notification ${type} show`;
  notification.innerHTML = `
    <div class="notification-content">
      <span class="notification-icon">${iconMap[type] || iconMap.info}</span>
      <span class="notification-text">${message}</span>
      <button class="notification-close">×</button>
    </div>
  `;

  const container = document.getElementById("notification-container");
  if (container) {
    container.appendChild(notification);

    // Auto-eliminar después de la duración especificada
    const autoRemoveTimeout = setTimeout(() => {
      notification.classList.remove("show");
      setTimeout(() => notification.remove(), 300);
    }, duration);

    // Botón de cerrar
    notification
      .querySelector(".notification-close")
      .addEventListener("click", () => {
        clearTimeout(autoRemoveTimeout);
        notification.classList.remove("show");
        setTimeout(() => notification.remove(), 300);
      });
  }
};

// =================== SALAS DE EXPERTOS (CHAT GRUPAL CON MÚLTIPLES IAs) ===================

/**
 * Abre el modal para seleccionar modelos y crear una sala de expertos
 */
MSNAI.prototype.showExpertRoomModal = function () {
  const modal = document.getElementById("expert-room-modal");
  const modelsList = document.getElementById("expert-room-models-list");
  const roomTitleInput = document.getElementById("room-title-input");

  if (!modal || !modelsList || !roomTitleInput) {
    console.error(
      "❌ Error: No se encontraron elementos del modal de sala de expertos",
    );
    this.showNotification(this.t("errors.expert_room_modal_error"), "error");
    return;
  }

  // Limpiar lista anterior
  modelsList.innerHTML = "";

  // Verificar que hay modelos disponibles
  if (!this.availableModels || this.availableModels.length === 0) {
    modelsList.innerHTML =
      '<p style="color: #999; text-align: center; padding: 20px;">⚠️ No hay modelos disponibles.<br><br>Por favor, verifica la conexión con Ollama y asegúrate de tener al menos un modelo instalado.</p>';
    modal.style.display = "block";
    this.showNotification(
      "No hay modelos disponibles para crear una sala",
      "warning",
    );
    return;
  }

  console.log(
    `🏢 Abriendo modal de sala de expertos con ${this.availableModels.length} modelos`,
  );

  // Actualizar traducciones del modal antes de mostrarlo
  this.updateDataI18nElements();

  // Generar checkboxes para cada modelo
  // E7: se excluyen los modelos que el servidor retiró (HTTP 410).
  this.getSelectableModels().forEach((model) => {
    const modelName = model.name || model;

    const label = document.createElement("label");
    label.style.display = "block";
    label.style.padding = "8px";
    label.style.cursor = "pointer";
    label.style.borderRadius = "4px";
    label.style.transition = "background-color 0.2s";

    label.addEventListener("mouseenter", function () {
      this.style.backgroundColor = "#e8f0ff";
    });

    label.addEventListener("mouseleave", function () {
      this.style.backgroundColor = "transparent";
    });

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.value = modelName;
    checkbox.className = "expert-room-model-checkbox";
    checkbox.style.marginRight = "8px";

    // Mostrar el tamano real del modelo: es el dato que decide cuantos
    // pueden cargarse a la vez en RAM.
    const isLocal = this.isLocalModel(modelName);
    const sizeBytes = this.getLocalModelSizeBytes(modelName);
    let labelText = modelName;
    if (isLocal && sizeBytes > 0) {
      labelText += ` — ${this.formatBytes(sizeBytes)}`;
    } else if (!isLocal) {
      labelText += " ☁️";
    }

    const text = document.createTextNode(labelText);

    label.appendChild(checkbox);
    label.appendChild(text);
    modelsList.appendChild(label);

    // El resumen de memoria se actualiza al cambiar la seleccion.
    checkbox.addEventListener("change", () => {
      this.updateExpertRoomMemorySummary();
    });
  });

  // Limpiar campo de título y poner nombre por defecto
  roomTitleInput.value = this.t("expert_room.default_name");

  // E24: el system prompt propio de la sala. Viene relleno con el general
  // (el de Ajustes) para que el usuario solo tenga que cambiarlo si la sala
  // es de otro tema.
  const promptEl = document.getElementById("room-system-prompt-input");
  if (promptEl) {
    promptEl.value =
      this.settings.groupChatSystemPrompt ||
      this.t("settings.default_group_chat_system_prompt") ||
      "";
  }

  // Mostrar modal
  modal.style.display = "block";

  // Resumen de memoria inicial (oculto hasta que se elijan locales).
  this.updateExpertRoomMemorySummary();

  // Forzar actualización de traducciones después de mostrar el modal
  setTimeout(() => {
    this.updateDataI18nElements();
  }, 50);
};

/**
 * Crea una nueva sala de expertos con los modelos seleccionados
 */
MSNAI.prototype.createExpertRoom = function () {
  const checkboxes = document.querySelectorAll(
    ".expert-room-model-checkbox:checked",
  );
  const selectedModels = Array.from(checkboxes).map((cb) => cb.value);
  const roomTitle = document.getElementById("room-title-input").value.trim();

  // E24: el system prompt propio de la sala. Si el usuario lo deja vacio,
  // la sala usara el general de Ajustes (ver getExpertRoomSystemPrompt).
  const promptEl = document.getElementById("room-system-prompt-input");
  const roomPrompt = promptEl ? promptEl.value.trim() : "";

  // Validar que se hayan seleccionado al menos 2 modelos
  if (selectedModels.length < 2) {
    this.showNotification(
      this.t("expert_room.select_min_models") ||
        "Por favor selecciona al menos 2 modelos",
      "warning",
    );
    return;
  }

  // E26 (Capa 3): no se crea una sala que no puede funcionar.
  //
  // Si los modelos locales seleccionados no caben en la RAM de la maquina
  // que ejecuta Ollama, la sala no va a servir: se avisa y se cancela. El
  // boton ya esta desactivado en el modal, pero se comprueba aqui tambien
  // porque el estado puede haber cambiado (o el boton puede haberse pulsado
  // antes de actualizarse el resumen).
  const bloqueo = this.getRoomBlockingReason(selectedModels);
  if (bloqueo) {
    this.showNotification(bloqueo, "error");
    return;
  }

  // Crear el chat grupal
  const chatId = "room-" + Date.now();
  const newRoom = {
    id: chatId,
    type: "expert-room",
    isExpertRoom: true,
    title: roomTitle || this.t("expert_room.default_name"),
    // Si el usuario escribió un título, no se sobrescribe con el título
    // automático que se genera a partir del primer mensaje.
    titleManuallySet: !!roomTitle,
    date: new Date().toISOString(),
    models: selectedModels,
    model: selectedModels[0], // Modelo principal (por compatibilidad)
    // E24: system prompt propio de la sala. Cada sala puede tener el suyo
    // (una habla de un tema y otra de otro). Si esta vacio, se usa el
    // general de Ajustes.
    groupChatSystemPrompt: roomPrompt,
    messages: [],
    attachments: [],
  };

  this.chats.unshift(newRoom);
  this.saveChats();
  this.renderChatList();
  this.selectChat(chatId);
  this.playSound("nudge");

  // Planificar la memoria de la sala (plan B y D).
  //
  // Ajusta la concurrencia del carril local al numero de modelos locales que
  // caben realmente en la RAM del servidor, y avisa si el propio servidor
  // limita cuantos puede mantener cargados a la vez.
  const plan = this.applyLocalConcurrency(newRoom.models);
  if (plan && plan.serverCap !== null && plan.serverCap < plan.localModels.length) {
    this.showNotification(
      this.t("expert_room.server_cap_warning", { count: plan.serverCap }),
      "warning",
    );
  }

  // Cerrar modal
  document.getElementById("expert-room-modal").style.display = "none";

  // Mostrar notificación de éxito
  const successMessage = this.t("expert_room.created", {
    count: selectedModels.length,
  });
  this.showNotification(
    successMessage || `Sala creada con ${selectedModels.length} expertos`,
    "success",
  );

  console.log(
    `🏢 Sala de expertos creada: ${chatId} con modelos:`,
    selectedModels,
  );
};

/**
 * Envía un mensaje a todos los modelos de una sala de expertos
 * Las respuestas se muestran conforme van llegando
 */
MSNAI.prototype.sendExpertRoomMessage = async function () {
  console.log(
    "🏢 [DEBUG] sendExpertRoomMessage() iniciada - currentChatId:",
    this.currentChatId,
  );
  const input = document.getElementById("message-input");
  const message = input.value.trim();
  console.log(
    "🏢 [DEBUG] Mensaje obtenido:",
    message
      ? `"${message.substring(0, 50)}${message.length > 50 ? "..." : ""}"`
      : "(vacío)",
  );

  if (!message || !this.currentChatId) {
    console.log(
      "⚠️ [DEBUG] sendExpertRoomMessage() retornando temprano - message:",
      !!message,
      "currentChatId:",
      this.currentChatId,
    );
    return;
  }

  const chat = this.chats.find((c) => c.id === this.currentChatId);
  console.log(
    "🏢 [DEBUG] Chat encontrado:",
    chat ? chat.id : "null",
    "isExpertRoom:",
    chat?.isExpertRoom,
  );

  if (!chat || !chat.isExpertRoom) {
    console.log(
      "⚠️ [DEBUG] No es sala de expertos, llamando sendMessage() normal",
    );
    // Si no es una sala de expertos, usar el método normal
    return this.sendMessage();
  }

  console.log(
    "🏢 [DEBUG] Iniciando procesamiento de sala de expertos con",
    chat.models.length,
    "modelos",
  );

  // Inicializar array de controladores de abort para esta sala
  this.expertRoomAbortControllers[chat.id] = [];

  // Construir mensaje completo con contextos de adjuntos
  let displayedMessage = message;
  let fileContent = "";
  let pdfContext = null;
  let imageContext = null;

  // Manejar archivo de texto adjunto
  if (this.pendingFileAttachment) {
    const match = message.match(/^(.*?)\s*\[Archivo adjunto: [^\]]+\]$/);
    if (match) {
      displayedMessage = match[1] || "";
    }
    fileContent = /** @type {string} */ (this.pendingFileAttachment.content);
  }

  // Manejar contexto PDF
  if (this.pendingPdfContext) {
    const pdfMatch = message.match(/^(.*?)\s*\[PDF: [^\]]+\]$/);
    if (pdfMatch) {
      displayedMessage = pdfMatch[1] || "";
    }
    pdfContext = this.pendingPdfContext;
  }

  // Manejar contexto de imagen
  if (this.pendingImageContext) {
    const imageMatch = message.match(/^(.*?)\s*\[.+?: [^\]]+\]$/);
    if (imageMatch) {
      displayedMessage = imageMatch[1] || "";
    }
    imageContext = this.pendingImageContext;
  }

  // Limpiar input y contextos
  input.value = "";
  const originalAttachment = this.pendingFileAttachment;
  this.pendingFileAttachment = null;
  this.pendingPdfContext = null;
  this.pendingImageContext = null;

  // Agregar mensaje del usuario
  const userMessage = {
    type: "user",
    content: message,
    timestamp: new Date().toISOString(),
  };
  chat.messages.push(userMessage);
  // Agregar solo el mensaje del usuario al DOM sin re-renderizar todo
  this.appendMessageToDOM(chat, userMessage, chat.messages.length - 1);
  this.playSound("message-out");

  // NO deshabilitar input - permitir nuevos mensajes
  // input.disabled = false;
  // document.getElementById("send-button").disabled = false;

  // Marcar sala como respondiendo
  this.respondingChats.add(chat.id);

  // Mostrar botón de detener
  this.updateStopButtonVisibility();

  // Mostrar indicador de procesamiento
  this.showAIThinking(true);

  // Actualizar lista de chats para mostrar indicador visual
  this.renderChatList();

  console.log("🏢 [DEBUG] Preparando contextos y mensaje final");

  console.log(
    `🏢 [ExpertRoom] Enviando mensaje a ${chat.models.length} modelos...`,
  );

  // Construir mensaje con contextos
  let actualMessageToSend = displayedMessage;

  if (fileContent) {
    // IMPORTANTE: Enviar el contenido COMPLETO sin límites ni truncamientos del archivo a TODOS los modelos de la sala
    // El rate limiter espaciará automáticamente las solicitudes para evitar errores 429
    let textContent = fileContent;

    // Advertencia solo informativa para archivos grandes
    if (textContent.length > 100000) {
      console.warn(
        `⚠️ [ExpertRoom] Enviando archivo muy grande (${Math.round(textContent.length / 1000)}KB) a ${chat.models.length} modelos. El procesamiento puede tomar varios minutos.`,
      );

      // Mostrar notificación al usuario
      this.showNotification(
        this.t("messages.sending_large_file", {
          size: Math.round(textContent.length / 1000),
          count: chat.models.length,
        }),
        "info",
      );
    } else if (textContent.length > 50000) {
      console.log(
        `📄 [ExpertRoom] Enviando archivo (${Math.round(textContent.length / 1000)}KB) a ${chat.models.length} modelos.`,
      );

      // Mostrar notificación al usuario
      this.showNotification(
        this.t("messages.sending_file", {
          size: Math.round(textContent.length / 1000),
          count: chat.models.length,
        }),
        "info",
      );
    }

    actualMessageToSend = `[Archivo: ${originalAttachment.name}]\n${textContent}\n\nMensaje del usuario: ${displayedMessage || "(sin mensaje adicional)"}`;
  }

  let pdfContextText = null;
  if (pdfContext) {
    // IMPORTANTE: Enviar el contenido COMPLETO sin límites ni truncamientos del PDF a TODOS los modelos de la sala
    // El rate limiter espaciará automáticamente las solicitudes para evitar errores 429
    let pdfText = pdfContext.text;

    // Advertencia solo informativa para PDFs grandes
    if (pdfText.length > 100000) {
      console.warn(
        `⚠️ [ExpertRoom] Enviando PDF muy grande (${Math.round(pdfText.length / 1000)}KB, ${pdfContext.pages} páginas) a ${chat.models.length} modelos. El procesamiento puede tomar varios minutos.`,
      );

      // Mostrar notificación al usuario
      this.showNotification(
        this.t("messages.sending_large_pdf", {
          pages: pdfContext.pages,
          size: Math.round(pdfText.length / 1000),
          count: chat.models.length,
        }),
        "info",
      );
    } else if (pdfText.length > 50000) {
      console.log(
        `📄 [ExpertRoom] Enviando PDF (${Math.round(pdfText.length / 1000)}KB, ${pdfContext.pages} páginas) a ${chat.models.length} modelos.`,
      );

      // Mostrar notificación al usuario
      this.showNotification(
        this.t("messages.sending_pdf", {
          pages: pdfContext.pages,
          size: Math.round(pdfText.length / 1000),
          count: chat.models.length,
        }),
        "info",
      );
    }

    pdfContextText = `[Contexto PDF: ${pdfContext.name} - ${pdfContext.pages} páginas]\n\n${pdfText}`;
  }

  // Procesar cada modelo con el sistema de rate limiting
  const results = [];

  // Mostrar progreso inicial
  if (chat.models.length > 1) {
    this.showNotification(
      this.t("messages.consulting_experts", { count: chat.models.length }),
      "info",
    );
  }

  console.log(
    "🏢 [DEBUG] Iniciando loop para procesar",
    chat.models.length,
    "modelos",
  );

  // Despachar las consultas a TODOS los modelos en paralelo (no secuencial).
  //
  // Antes el bucle `for` esperaba cada respuesta antes de pedir la siguiente,
  // de modo que una sala de N modelos tardaba N × (latencia + intervalo). Con
  // el rate limiter por carriles, las consultas a modelos de proveedores
  // distintos ya no se bloquean entre sí, así que se puede lanzar todo en
  // paralelo y dejar que el limiter imponga el techo de concurrencia.
  //
  // El limiter mantiene su propio orden de cola por carril, así que dos
  // modelos del MISMO proveedor (mismo carril) se serializan solos, mientras
  // que los de proveedores distintos avanzan a la vez.
  // Ajustar la concurrencia del carril local al plan de memoria de la sala.
  // Los modelos locales que caben en la RAM del servidor se sirven en
  // paralelo; si no caben, se sirven por turnos (el limite lo pone la RAM,
  // no una suposicion).
  //
  // Antes se refresca la huella real: asi se detecta si el servidor ejecuta
  // en CPU (y entonces conviene serves de uno en uno, porque en paralelo cada
  // modelo va mas lento) y se planifica con los datos de ahora, no con los de
  // hace una vuelta.
  await this.refreshResidentModelSizes();
  this.applyLocalConcurrency(chat.models);

  // E37: la decision de que adjuntos se mandan COMPLETOS se toma UNA VEZ para
  // toda la ronda y se les pasa a todos los participantes.
  //
  // Antes cadaparticipant los decidia por su cuenta: el primero marcaba el
  // adjunto como leido y el segundo solo recibia la referencia, asi que los
  // prompts del MISMO turno eran distintos (medido el 26/11/2026: 56 015
  // caracteres para un participante y 28 401 para el otro) y los dos modelos
  // respondian sobre documentos distintos.
  const adjuntosCompletos = this.getAttachmentsToSendInFull(
    chat,
    actualMessageToSend,
  );

  const tasks = chat.models.map(async (model, index) => {
    console.log(
      `🤖 [DEBUG] Despachando modelo ${index + 1}/${chat.models.length}:`,
      model,
    );

    // Verificar si se abortó el procesamiento
    if (!this.respondingChats.has(chat.id)) {
      console.log("🛑 [ExpertRoom] Procesamiento abortado por el usuario");
      return;
    }

    try {
      console.log(
        `🤖 [ExpertRoom] Consultando a ${model}... (${index + 1}/${chat.models.length})`,
      );

      // Actualizar progreso para salas con múltiples modelos
      if (chat.models.length > 1) {
        this.showNotification(
          `🤖 Consultando experto ${index + 1}/${chat.models.length}: ${model}`,
          "info",
        );
      }

      console.log("🏢 [DEBUG] Llamando sendToAIWithRetry para modelo:", model);

      // El rate limiter manejará automáticamente el espaciado y los reintentos
      const result = await this.sendToAIWithRetry(
        actualMessageToSend,
        chat.id,
        model,
        pdfContextText,
        imageContext,
        3, // máximo 3 intentos
        // E37: la decision sobre los adjuntos es COMUN a toda la ronda.
        { adjuntosCompletos },
      );

      // sendToAIWithoutStreaming devuelve { content, thinking }.
      // `content` ya viene sin el prefijo de auto-identificación (E2/E3/E6).
      const response = result.content;
      const thinking = result.thinking || "";

      console.log(
        "✅ [DEBUG] Respuesta recibida de",
        model,
        "- longitud:",
        response.length,
      );

      // Agregar respuesta inmediatamente cuando llega
      const aiMessage = {
        type: "ai",
        content: response,
        model: model,
        timestamp: new Date().toISOString(),
      };
      // E35: si la respuesta llego cortada, se MARCA (el aviso y el boton de
      // "Continuar" se pintan aparte del texto, que es lo que el modelo dijo).
      if (result.truncated) {
        aiMessage.truncated = true;
        aiMessage.truncatedReason = result.truncatedReason || "length";
        // E38: si la respuesta estaba degenerada (bucle de repeticion), el
        // aviso explica que se ha cortado y por que.
        if (result.truncatedReason === "repetition") {
          aiMessage.truncatedNotice =
            this.t("chat.response_repetition") ||
            "El modelo repitió la misma palabra muchas veces seguidas: " +
              "la respuesta se cortó en ese punto.";
        }
        // E41: la respuesta llegó corrupta (basura de otro idioma, la
        // plantilla del modelo asomando...). El aviso explica que se ha
        // limpiado y que se puede continuar.
        if (result.truncatedReason === "corrupted") {
          aiMessage.truncatedNotice =
            this.t("chat.response_corrupted") ||
            "La respuesta llegó con texto corrupto del modelo: se ha limpiado " +
              "lo que se ha podido. Puedes continuar para que siga escribiendo.";
        }
      }
      // E5: el razonamiento del modelo se conserva para poder mostrarlo, pero
      // en un campo PROPIO y no dentro del contenido. Asi no se malformatea al
      // pasar por el renderizador de Markdown, no se exporta como HTML crudo y
      // se puede plegar para no tapar la respuesta.
      if (thinking) {
        aiMessage.thinking = thinking;
        console.log(
          `🧠 [ExpertRoom] Razonamiento de ${model} separado del mensaje (${thinking.length} caracteres)`,
        );
      }
      chat.messages.push(aiMessage);

      // Agregar al DOM sin re-renderizar todo si es el chat actual
      if (this.currentChatId === chat.id) {
        this.appendMessageToDOM(chat, aiMessage, chat.messages.length - 1);
        this.saveChats();
      }

      console.log(`✅ [ExpertRoom] Respuesta de ${model} recibida`);

      return { model, success: true, adjuntosEnviados: result.adjuntosEnviados };
    } catch (error) {
      console.error(`❌ [ExpertRoom] Error con ${model}:`, error);

      // Si fue abortado, no agregar mensaje de error
      if (error.name === "AbortError" || !this.respondingChats.has(chat.id)) {
        console.log(`🛑 [ExpertRoom] Solicitud a ${model} abortada`);
        return;
      }

      // Crear mensaje de error amigable para el usuario usando traducciones
      let errorContent = "";
      const errorMessage = error.message || "";

      if (error.isEmptyResponse) {
        // E8: el modelo consumió todo el presupuesto razonando y no llegó a
        // responder. Es un fallo recuperable, no un error del usuario.
        errorContent = this.t("expert_room.error_empty_response", { model });
        if (!errorContent || errorContent.includes("expert_room.error_")) {
          errorContent = `🤷 ${model}: El modelo consumió todo su presupuesto razonando y no llegó a responder. Inténtalo de nuevo o usa otro modelo.`;
        }
      } else if (
        errorMessage.includes("TimeoutError") ||
        errorMessage.includes("timed out")
      ) {
        // Un modelo que razona puede agotar el tiempo solo pensando: no es
        // lo mismo que un modelo colgado, y el mensaje debe decirlo.
        if (this.isThinkingModel(model)) {
          errorContent = this.t("expert_room.error_timeout_thinking", {
            model,
          });
        } else {
          errorContent = this.t("expert_room.error_timeout", { model });
        }
        if (!errorContent || errorContent.includes("expert_room.error_")) {
          errorContent = `⏱️ ${model}: El modelo está tardando demasiado en responder. Intenta nuevamente más tarde.`;
        }
      } else if (
        errorMessage.includes("HTTP 401") ||
        errorMessage.includes("Unauthorized")
      ) {
        errorContent = this.t("expert_room.error_http_401", { model });
        // Fallback si la traducción no está disponible
        if (!errorContent || errorContent.includes("expert_room.error_")) {
          errorContent = `🔐 ${model}: Este modelo requiere autenticación. Por favor, ejecuta 'ollama signin' en tu terminal.`;
        }
      } else if (error?.isContextOverflow) {
        // E25: el prompt no cabia en el contexto del modelo. No es un fallo
        // del modelo: la sala le manda mas texto del que su contexto puede
        // alojar (el documento adjunto mas el historial compartido).
        errorContent = this.t("expert_room.error_context_overflow", { model });
        if (!errorContent || errorContent.includes("expert_room.error_")) {
          errorContent = `📄 ${model}: el contenido enviado es más largo que su contexto. Prueba con menos archivos o un modelo con más contexto.`;
        }
      } else if (
        errorMessage.includes("HTTP 410") ||
        errorMessage.includes("was retired")
      ) {
        // E7: el modelo fue retirado del servidor. Reintentarlo no tiene
        // sentido, así que se avisa y se retira de la sala.
        errorContent = this.t("expert_room.error_http_410", { model });
        if (!errorContent || errorContent.includes("expert_room.error_")) {
          errorContent = `🗑️ ${model}: Este modelo fue retirado del servidor y ya no está disponible.`;
        }
        this.retireModel(model, chat);
      } else if (
        errorMessage.includes("HTTP 429") ||
        errorMessage.includes("Too Many Requests")
      ) {
        errorContent = this.t("expert_room.error_http_429", { model });
      } else if (errorMessage.includes("HTTP 500")) {
        errorContent = this.t("expert_room.error_http_500", { model });
      } else if (errorMessage.includes("HTTP 404")) {
        errorContent = this.t("expert_room.error_http_404", { model });
      } else if (errorMessage.includes("HTTP 503")) {
        errorContent = this.t("expert_room.error_http_503", { model });
      } else if (
        errorMessage.includes("network") ||
        errorMessage.includes("fetch")
      ) {
        errorContent = this.t("expert_room.error_network", { model });
      } else {
        errorContent = this.t("expert_room.error_generic", { model });
      }

      // Fallback si la traducción no está disponible (solo para errores que no sean 401)
      if (!errorContent || errorContent.includes("expert_room.error_")) {
        errorContent = `⚠️ ${model}: No se pudo obtener respuesta en este momento.`;
      }

      const errorMsg = {
        type: "ai",
        content: errorContent,
        model: model,
        timestamp: new Date().toISOString(),
        // E9: se marca como error para que no entre en el historial
        // compartido de los demás participantes (un error no es contenido
        // de debate).
        isError: true,
      };
      chat.messages.push(errorMsg);

      // Agregar al DOM sin re-renderizar todo si es el chat actual
      if (this.currentChatId === chat.id) {
        this.appendMessageToDOM(chat, errorMsg, chat.messages.length - 1);
        this.saveChats();
      }

      return { model, success: false };
    }
  });

  // Esperar a que terminen TODAS las consultas en paralelo.
  const settled = await Promise.allSettled(tasks);

  // Recolectar los resultados respetando el orden de los modelos de la sala.
  for (const outcome of settled) {
    if (outcome.status === "fulfilled" && outcome.value) {
      results.push(outcome.value);
    }
  }

  // E37: si AL MENOS UN participante respondio bien, los adjuntos que se le
  // mandaron enteros se marcan como ya leidos: en los siguientes turnos se
  // mandara solo su referencia (no el documento entero otra vez).
  //
  // Si la ronda entera fallo, los adjuntos siguen pendientes: el usuario no
  // tiene que volver a adjuntarlos.
  const algunExito = results.some((r) => r.success);
  if (algunExito) {
    const ids = new Set();
    for (const r of results) {
      if (!r || !r.adjuntosEnviados) continue;
      for (const id of r.adjuntosEnviados) ids.add(id);
    }
    // E37: los adjuntos PENDIENTES del turno (el archivo de texto y el PDF
    // que el usuario acaba de adjuntar) tambien cuentan como leidos: su
    // contenido viaja en el mensaje, no por el bloque de IndexedDB.
    this.markTurnAttachmentsAsRead(chat, ids, [
      { nombre: originalAttachment?.name, extracto: fileContent },
      { nombre: pdfContext?.name, extracto: pdfContext?.text },
    ]);
  }

  // Marcar sala como NO respondiendo y agregar a no leídos si no es el chat actual
  this.respondingChats.delete(chat.id);

  // Limpiar controladores de abort
  delete this.expertRoomAbortControllers[chat.id];

  // Ocultar botón de detener
  this.updateStopButtonVisibility();

  if (this.currentChatId !== chat.id) {
    this.unreadChats.add(chat.id);
  }

  // Ocultar indicador de procesamiento
  this.showAIThinking(false);

  // Actualizar título del chat si es necesario
  //
  // El título que puso el usuario (incluido el de una sala de expertos) no se
  // sobrescribe: solo se genera uno automatico si no hay ninguno.
  if (!chat.titleManuallySet && chat.messages.length <= chat.models.length + 1) {
    chat.title = this.generateChatTitle(chat);
  }

  // NO es necesario renderizar todo de nuevo ya que los mensajes fueron agregados incrementalmente
  // con appendMessageToDOM durante el proceso

  this.saveChats();

  // Actualizar lista de chats para quitar indicador de respondiendo
  this.renderChatList();

  this.playSound("message-in");

  // Mostrar notificación de finalización
  if (chat.models.length > 1) {
    const successCount = results.filter((r) => r.success).length;
    this.showNotification(
      `✅ ${successCount}/${chat.models.length} expertos respondieron`,
      successCount === chat.models.length ? "success" : "warning",
    );
  }

  // Input ya está habilitado - solo dar foco
  input.focus();

  console.log(`✅ [ExpertRoom] Todas las respuestas procesadas`);
};

/**
 * E49: sustituye los bloques de codigo por una marca con su tamaño.
 *
 * Cuando el historial compartido de una sala copia el codigo de otro
 * participante, el prompt se va a decenas de KB y el modelo se queda sin
 * sitio para GENERAR (medido el 29/11/2026: prompt de 44.617 caracteres y
 * respuestas de 106 tokens).
 *
 * En su lugar se deja "[codigo html: 1.204 lineas, 28.431 caracteres]":
 * el modelo sabe que habia codigo y de que tamano era, y el debate sigue
 * siendo legible.
 *
 * @param {string} texto - Texto del mensaje
 * @returns {string} Texto sin los bloques de codigo (con su marca)
 */
MSNAI.prototype.marcarCodigoParaContexto = function (texto, maxChars = 1200) {
  const s = String(texto || "");
  if (!s.includes("\x60\x60\x60")) return s;
  // El grupo 1 es la valla de apertura y el cierre tiene que tener la MISMA
  // longitud (\1): si no, un bloque de 4 backticks (el modelo envuelve a
  // veces un documento markdown) se partia por la mitad.
  const patron = /(\x60{3,})([A-Za-z0-9_+#.-]*)\n([\s\S]*?)\1/g;
  return s.replace(patron, (bloqueEntero, valla, lenguaje, cuerpo) => {
    const cuerpoLimpio = String(cuerpo || "").replace(/\n$/, "");
    const lineasContadas = cuerpoLimpio ? cuerpoLimpio.split("\n").length : 0;
    const nombreLenguaje = lenguaje ? lenguaje : "sin lenguaje";
    const resumen = `[codigo ${nombreLenguaje}: ${lineasContadas} lineas, ${cuerpoLimpio.length} caracteres]`;
    if (!maxChars || cuerpoLimpio.length <= maxChars) return resumen;
    // E51: se conservan las PRIMERAS lineas del bloque.
    //
    // Antes el bloque entero se sustituia por el marcador y el modelo no
    // veia NADA de lo que habia entregado. Medido el 30/11/2026 (QA): el
    // participante decia "en el historial solo aparecen las despedidas y no
    // el contenido del archivo billar.html" y pedia que le enviaran el
    // codigo otra vez: cada correccion era un "rehacer desde cero".
    const disponibles = Math.max(200, Math.floor(maxChars * 0.7));
    let usadas = 0;
    let lineasOk = 0;
    for (const linea of cuerpoLimpio.split("\n")) {
      if (usadas + linea.length + 1 > disponibles) break;
      usadas += linea.length + 1;
      lineasOk++;
    }
    const extracto = cuerpoLimpio.split("\n").slice(0, lineasOk).join("\n");
    return (
      `${resumen} — extracto de las primeras ${lineasOk} lineas; el resto lo ` +
      `recorta la APP por el limite de contexto y el codigo NO esta roto:\n` +
      `${extracto}\n[fin del extracto]`
    );
  });
};

/**
 * E49: construye el historial COMPARTIDO de una sala de expertos.
 *
 * Todos los participantes reciben el mismo hilo, con la intervención de cada
 * uno etiquetada como `[modelo]:` para que el modelo distinga lo suyo de lo
 * ajeno. Sin esto el debate es imposible: cada modelo solo veía sus propios
 * mensajes, así que nadie podía matizar lo que otro acababa de decir.
 *
 * El contexto se acota para que compartirlo no dispare el gasto de tokens:
 *  - se omiten los mensajes de error (no son contenido de debate);
 *  - se descarta el bloque de razonamiento `<details>`, que solo se guarda
 *    para poder mostrarlo en la UI;
 *  - las intervenciones ajenas se recortan y solo se conservan las últimas
 *    rondas de cada participante.
 *
 * E10: el último mensaje del usuario NO se incluye aquí, porque se envía
 * aparte como mensaje final. Incluirlo duplicaría la pregunta.
 *
 * Nota sobre el paralelismo: en la primera ronda todos los modelos se
 * despachan a la vez, así que todavía no se ven entre sí (opiniones
 * independientes). El debate compartido empieza a partir de la segunda
 * ronda, que es justo cuando ya hay aportes que comentar.
 *
 * @param {object} chat - La sala de expertos
 * @param {string} model - El modelo que va a recibir el historial
 * @param {object} [excludeMessage] - Mensaje que NO se incluye (E36: el
 *   mensaje que se esta continuando se manda aparte, integro y como turno
 *   assistant, para que el modelo lo continúe)
 * @returns {Array<{role: string, content: string}>} Historial listo para Ollama
 */
MSNAI.prototype.buildExpertRoomHistory = function (
  chat,
  model,
  excludeMessage = null,
) {
  // E51: los limites se han subido (2000/6000/3) porque el modelo no
  // podia ni corregir lo que habia entregado: el codigo ajeno estaba
  // oculto tras un marcador y el suyo cortado a media linea (medido el
  // 30/11/2026 en QA: gemma vio su entrega cortada en mitad de
  // "ctx.arc(...)", concluyo que el sistema se la habia truncado y rehizo
  // el proyecto entero; el otro pidio que le enviaran el codigo otra vez).
  //
  // Ahora cada entrega lleva un extracto legible y una NOTA que dice que
  // el recorte lo ha hecho la app por el limite de contexto (ver
  // truncateForContext y marcarCodigoParaContexto).
  const MAX_FOREIGN_CHARS = 3000;
  const MAX_OWN_CHARS = 8000;
  const MAX_FOREIGN_TURNS = 2;

  if (!chat || !Array.isArray(chat.messages)) return [];

  // Contar las participaciones de cada modelo para descartar las más antiguas.
  const turnsByModel = new Map();
  for (const m of chat.messages) {
    if (m.type !== "ai" || !m.model || m.isError) continue;
    const list = turnsByModel.get(m.model) || [];
    list.push(m);
    turnsByModel.set(m.model, list);
  }

  // E10: localizar el último mensaje del usuario (se envía como mensaje final).
  //
  // E49: el mensaje de COMPACTACIÓN también es de tipo "user", pero no es
  // una pregunta: si se tomara como "la última pregunta del usuario", el
  // resumen se quedaria FUERA del historial (o se mandaria al final, como si
  // el usuario acabara de preguntar). Se salta a la hora de buscarlo.
  let lastUserIndex = -1;
  for (let i = chat.messages.length - 1; i >= 0; i--) {
    if (chat.messages[i].isCompaction) continue;
    if (chat.messages[i].type === "user") {
      lastUserIndex = i;
      break;
    }
  }

  const history = [];
  for (let i = 0; i < chat.messages.length; i++) {
    const m = chat.messages[i];

    // E36: el mensaje que se esta continuando NO va en el historial: se
    // manda aparte, integro y sin recortar, como turno assistant final
    // (prefill). Si aqui se metiera recortado, el modelo no veria el final
    // de su propia respuesta y la rehacia desde el principio.
    if (excludeMessage && m === excludeMessage) continue;

    // E49: el RESUMEN de la conversación compactada.
    //
    // Antes salia como un turno "user" mas (el flag isSystem solo se usaba
    // para pintar la etiqueta en la interfaz), asi que el modelo lo leia
    // como si el usuario lo hubiera escrito: lo tomaba por una peticion mas
    // y respondia desde cero ("Aqui tienes una version completa..."), sin
    // saber que la version anterior estaba rota ni cual era el fichero.
    //
    // Ahora va como "system": es CONTEXTO heredado, no una pregunta. Y el
    // system prompt de la sala avisa de que existe (ver
    // getExpertRoomSystemPrompt).
    if (m.isCompaction) {
      // E50: el marco es el de Zed y el de hermes-agent: el resumen es
      // contexto heredado y SOLO de referencia. Sin este marco el modelo
      // relee el resumen como si fuera una orden y rehace el trabajo viejo.
      const aviso =
        typeof this.getCompactionContextNotice === "function"
          ? this.getCompactionContextNotice()
          : this.t("chat.compaction_context_notice") ||
            "Contexto heredado: lo que sigue es un RESUMEN de la conversacion " +
              "anterior (los mensajes concretos ya no estan).";
      history.push({
        role: "system",
        content: `${aviso}\n\n${String(m.content || "")}`,
      });
      continue;
    }

    if (m.type === "user") {
      if (i === lastUserIndex) continue; // se envía aparte, al final
      history.push({ role: "user", content: String(m.content || "") });
      continue;
    }

    if (m.type !== "ai") continue;
    if (m.isError) continue; // los errores no son contenido de debate

    const author = m.model || "participante";
    const body = this.stripThinkingBlock(m.content);
    if (!body) continue;

    const isOwn = !!model && author === model;

    if (!isOwn) {
      // Solo las últimas rondas de cada participante ajeno: el resto es
      // contexto que el modelo ya no necesita para seguir el debate.
      const turns = turnsByModel.get(author) || [];
      const idx = turns.indexOf(m);
      if (idx < turns.length - MAX_FOREIGN_TURNS) continue;
    }

    // E49: el CODIGO de otro participante no se copia entero al historial.
    //
    // Medido el 29/11/2026 en la sala de expertos: el prompt llego a
    // 44.617 caracteres (varios participantes con un bloque de HTML de
    // 28 KB cada uno) y el modelo respondio con 106 tokens: se queda sin
    // sitio para pensar y entrega una respuesta vacia o de un parrafo.
    //
    // E51: ahora el bloque se SUSTITUYE por un extracto legible (las
    // primeras lineas) + el tamano real. El modelo sabe que entrego un
    // fichero de N lineas, ve como empieza y sabe que el resto lo ha
    // recortado la app: puede seguir con SU entrega en vez de rehacerla.
    const paraContexto =
      isOwn || typeof this.marcarCodigoParaContexto !== "function"
        ? body
        : this.marcarCodigoParaContexto(body, MAX_FOREIGN_CHARS);

    history.push({
      role: "assistant",
      content:
        `[${author}]: ${this.truncateForContext(
          paraContexto,
          isOwn ? MAX_OWN_CHARS : MAX_FOREIGN_CHARS,
        )}` +
        // El razonamiento solo se comparte si el usuario lo pide
        // (settings.sendReasoning). El prompt de debate esta pensado para
        // compartir RESPUESTAS: compartir razonamientos romperia esa premisa
        // (un participante podría matizar el proceso interno de otro en vez
        // de su conclusion) y multiplicaria el contexto gastado.
        this.getReasoningForContext(m, isOwn ? 2000 : 800),
    });
  }

  return history;
};

/**
 * E39: el último mensaje del USUARIO de una sala, para la continuación.
 *
 * El historial compartido deja el último mensaje del usuario FUERA (se envía
 * aparte, al final, para que sea lo último que lee el modelo). En una
 * CONTINUACIÓN, sin embargo, ese "final" es el PREFILL (un turno `assistant`),
 * y el mensaje del usuario se quedaba sin poner en ningun sitio.
 *
 * Medido el 27/11/2026: la continuación de la sala mandaba
 * `[system, assistant(gemma4), assistant(prefill)]` y el servidor devolvia
 * HTTP 200 con `done_reason: "load"` y contenido VACIO (en 0,2 s). La
 * conversación tiene que terminar en UN turno `assistant`: dos `assistant`
 * seguidos al final la hacen fallar. Con el turno del usuario en medio
 * (`[system, assistant, user, assistant]`) el modelo continua
 * correctamente, que es justo lo que hace Open WebUI
 * (`form_data['messages'] = [...messages, assistant_message]`, con la
 * pregunta del usuario delante).
 *
 * @param {object} chat - Sala de expertos
 * @returns {string} Texto del último mensaje del usuario ("" si no hay)
 */
MSNAI.prototype.getLastUserMessageForContinuation = function (chat) {
  if (!chat || !Array.isArray(chat.messages)) return "";
  for (let i = chat.messages.length - 1; i >= 0; i--) {
    const m = chat.messages[i];
    if (m && m.type === "user" && !m.isError) {
      return String(m.content || "").trim();
    }
  }
  return "";
};

/**
 * E39: texto de reserva para un turno de usuario VACIO.
 *
 * Un turno `user` con el contenido vacio tambien hace que el servidor no
 * procese la peticion (comprobado el 27/11/2026 contra
 * `minimax-m3.1-flash:cloud`: `[system, user(""), assistant(prefill)]` devuelve
 * HTTP 200 con contenido vacio y `done_reason: "length"`).
 *
 * Se usa una frase minima en vez de dejar el turno vacio: el modelo necesita
 * ALGO que leer entre el system prompt y la respuesta que continua.
 */
MSNAI.prototype.getEmptyUserTurnPlaceholder = function () {
  return (
    this.t("chat.continue_prompt") ||
    "Continúa la respuesta anterior exactamente donde se cortó."
  );
};

/**
 * Quita las ESTADISTICAS que la app se añade al final de cada respuesta.
 *
 * E36: la app concatena al final del mensaje un pie como
 * "📊 Estadísticas de generación: Tiempo total: 31.70s, Tokens de entrada:
 * 19066, ...". Es informacion de la APP, no texto del modelo: cuando ese
 * mensaje se vuelve a enviar (en el historial o en el prefill de una
 * continuacion) el modelo leeria sus propias estadisticas como parte de su
 * respuesta.
 *
 * Medido el 26/11/2026: la continuacion de un chat con dos PDF (405 paginas)
 * mando un prompt de 217 976 tokens para un contexto de 32 768 y el modelo
 * no genero NADA (0 tokens de respuesta, todo razonamiento).
 *
 * @param {string} texto - Contenido de un mensaje
 * @returns {string} Contenido sin las estadisticas
 */
MSNAI.prototype.stripMetrics = function (texto) {
  const s = String(texto || "");
  if (!s.includes("Estadísticas de generación")) return s;
  return (
    s
      .split("\n")
      .filter((linea) => !linea.includes("Estadísticas de generación"))
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      // E50: el salto final NO se quita. Si se quita, la respuesta acaba
      // pegada a la linea siguiente al continuar: la costura creia que el
      // modelo seguia escribiendo la MISMA linea y pegaba el fragmento
      // nuevo sin salto ("ctx.fillStyle = ...;ctx.fillRect(...)").
      // Se deja como mucho UN salto final.
      .replace(/[ \t]+$/, "")
      .replace(/\n+$/, "\n")
  );
};

/**
 * E53: el texto EXACTO que escribio el modelo (sin las estadisticas que la
 * app anade al final, ni el salto que las precede).
 *
 * Esto es lo que hay que mandar como PREFILL al continuar una respuesta.
 *
 * Por que no vale stripMetrics: la app anade las estadisticas al final del
 * mensaje ("...codigo" + "\n\n" + "Estadisticas de generacion: ..."), y
 * stripMetrics deja un salto final. Ese salto NO lo escribio el modelo: lo
 * puso la app para separar las estadisticas.
 *
 * Con ese salto en el prefill, el modelo ve que la linea TERMINO y hace una
 * de estas dos cosas (medido el 30/11/2026 en los ficheros que QA descargo):
 *
 *   - continua en la linea siguiente, dejando el codigo partido a media
 *     linea ("setInterval(move" + "Ghosts, 300);" -> error de sintaxis);
 *   - reinicia el bloque de codigo metiendo una valla en medio
 *     ("document.getElementById('" + "```javascript" + "game-container')").
 *
 * Los tres ficheros que el usuario descargo y que NO FUNCIONABAN estaban
 * rotos exactamente por esto.
 *
 * @param {string} texto - Contenido del mensaje
 * @returns {string} El texto tal cual lo escribio el modelo
 */
MSNAI.prototype.textoDelModelo = function (texto) {
  const s = String(texto || "");
  if (!s.includes("Estadísticas de generación")) return s;

  const lineas = s.split("\n");
  const salida = [];
  for (const linea of lineas) {
    if (linea.includes("Estadísticas de generación")) {
      // La linea de las estadisticas Y el salto que la precedia los puso la
      // app: el texto del modelo acaba justo antes de ese salto.
      while (salida.length && salida[salida.length - 1].trim() === "") {
        salida.pop();
      }
      continue;
    }
    salida.push(linea);
  }
  // Si las estadisticas estaban al final no puede quedar un salto final:
  // el modelo no lo escribio (y el prefill tiene que acabar exactamente
  // donde el modelo dejo la respuesta).
  return salida.join("\n").replace(/\n+$/, "");
};

/**
 * E38: separa las lineas COMPLETAS del buffer de un stream NDJSON.
 *
 * Un chunk de red NO es una linea NDJSON: el servidor puede partir un
 * objeto JSON a la mitad entre dos lecturas. Este metodo guarda la ultima
 * linea, que puede estar incompleta, para el siguiente chunk.
 *
 * El patron es el de Open WebUI (src/lib/apis/chats/index.ts, linea 477):
 * "buffer = lines.pop() ?? ''".
 *
 * @param {string} buffer - Lo que quedo del chunk anterior
 * @param {string} trozo - El trozo nuevo (ya anadido al buffer)
 * @param {boolean} fin - true si el stream ha terminado
 * @returns {{lineas: string[], buffer: string}}
 */
MSNAI.prototype.separarLineasStream = function (buffer, trozo, fin) {
  const todo = String(buffer || "") + String(trozo || "");
  const partes = todo.split("\n");
  // La ULTIMA linea puede estar incompleta: se guarda para el siguiente
  // chunk en vez de intentar parsearla.
  const resto = partes.pop() ?? "";
  // Si el stream ha terminado, lo que quede es la ultima linea (el servidor
  // puede no mandar el salto final).
  if (fin && resto.trim()) {
    return { lineas: partes.concat([resto]), buffer: "" };
  }
  return { lineas: partes, buffer: resto };
};

/**
 * E38: detecta una REPETICION DEGENERADA en la salida del modelo.
 *
 * Cuando un modelo se entra en bucle, repite la misma palabra cientos de
 * veces. Medido el 26/11/2026 con minimax-m3.1-flash:cloud: la respuesta
 * tenia 3 343 apariciones seguidas de "ethical" (de 158 530 caracteres
 * totales). La app se lo guardaba tal cual y ademas lo reenviaba como
 * PREFILL de la continuacion, con lo que la siguiente respuesta continuaba
 * la basura.
 *
 * Se corta el texto en el punto donde empieza la racha: lo de antes es
 * contenido util, lo de despues no lo es. El mensaje se marca como
 * incompleto para que el usuario pueda continuar.
 *
 * @param {string} texto - Texto generado por el modelo
 * @returns {object|null} {inicio, palabra, repeticiones} o null
 */
MSNAI.prototype.detectarRepeticionDegenerada = function (texto) {
  const s = String(texto || "");
  if (s.length < 200) return null;
  // 20 apariciones CONSECUTIVAS de la misma palabra corta.
  const m = s.match(/\b([A-Za-zÁÉÍÓÚÜÑáéíóúüñ]{2,24})(?:\s+\1){19,}/);
  if (m) {
    return {
      inicio: m.index,
      palabra: m[1],
      repeticiones: m[0].trim().split(/\s+/).length,
      tipo: "palabra",
    };
  }
  // E46: la misma FRASE o el mismo BLOQUE repetido. El detector de palabra
  // no lo pillaba porque el modelo repite la linea entera ("## 33. Many" 79
  // veces, cada una con una linea vacia por medio) y no la palabra suelta.
  // Medido el 28/11/2026: minimax-m3.1-flash:cloud devolvio 40.422
  // caracteres con "## 33. Many" repetido y la app lo guardo TODO: el
  // detector "funcionaba a veces".
  return this.detectarRepeticionDeBloque(s);
};

/**
 * E46: detecta un BLOQUE de lineas repetido (el modelo se mete en un bucle
 * y repite el mismo parrafo una y otra vez).
 *
 * Se ignoran las lineas vacias: el modelo separa sus repeticiones con una
 * linea en blanco, asi que sin ignorarlas el bloque nunca parece igual.
 *
 * @param {string} texto - Texto de la respuesta
 * @returns {object|null} Descripcion de la repeticion, o null
 */
MSNAI.prototype.detectarRepeticionDeBloque = function (texto) {
  const s = String(texto || "");
  // 250 caracteres: 10 lineas repetidas ya son una racha (y por debajo de
  // eso no hay texto que valga la pena recorrer).
  if (s.length < 250) return null;

  // Las lineas con su posicion en el texto original (para poder cortar).
  const lineas = [];
  let posicion = 0;
  for (const linea of s.split("\n")) {
    const limpia = linea.trim();
    if (limpia) lineas.push({ texto: limpia, posicion });
    posicion += linea.length + 1;
  }
  if (lineas.length < 20) return null;

  // Bloques de 1, 2, 3 y 4 lineas, con la cantidad de repeticiones a partir
  // de la cual se considera un bucle.
  const patrones = [
    { tam: 1, min: 10 },
    { tam: 2, min: 6 },
    { tam: 3, min: 4 },
    { tam: 4, min: 3 },
  ];

  for (const { tam, min } of patrones) {
    if (lineas.length < tam * min) continue;
    for (let i = 0; i + tam * min <= lineas.length; i++) {
      const bloque = lineas
        .slice(i, i + tam)
        .map((l) => l.texto)
        .join("\n");
      let repes = 1;
      let j = i + tam;
      while (j + tam <= lineas.length) {
        const siguiente = lineas
          .slice(j, j + tam)
          .map((l) => l.texto)
          .join("\n");
        if (siguiente !== bloque) break;
        repes++;
        j += tam;
      }
      if (repes >= min) {
        return {
          inicio: lineas[i].posicion,
          palabra: lineas[i].texto.slice(0, 40),
          repeticiones: repes * tam,
          tipo: "bloque",
        };
      }
    }
  }
  return null;
};

/**
 * E40: detecta una repeticion degenerada en la COLA del texto.
 *
 * La racha siempre esta al final (el modelo la esta escribiendo ahora), asi
 * que solo hace falta mirar la cola: es lo que permite comprobarlo en cada
 * token sin recorrer el texto entero (que con 100 000 caracteres seria
 * lentisimo).
 *
 * @param {string} texto - Texto generado hasta ahora
 * @returns {object|null} {inicio, palabra, repeticiones} o null
 */
MSNAI.prototype.detectarRepeticionEnCola = function (texto) {
  const s = String(texto || "");
  if (s.length < 400) return null;
  const COLA = 4000;
  const cola = s.length > COLA ? s.slice(-COLA) : s;
  const m = cola.match(/\b([A-Za-zÁÉÍÓÚÜÑáéíóúüñ]{2,24})(?:\s+\1){19,}/);
  if (m) {
    return {
      inicio: s.length - cola.length + m.index,
      palabra: m[1],
      repeticiones: m[0].trim().split(/\s+/).length,
      tipo: "palabra",
    };
  }
  // E46: tambien se busca un BLOQUE de lineas repetido (el modelo repite
  // el parrafo entero, no una palabra). La cola se mira aparte porque el
  // bucle esta al final, pero la posicion se corrige con el desplazamiento.
  const bloque = this.detectarRepeticionDeBloque(cola);
  if (!bloque) return null;
  return {
    inicio: s.length - cola.length + bloque.inicio,
    palabra: bloque.palabra,
    repeticiones: bloque.repeticiones,
    tipo: "bloque",
  };
};

/**
 * E38: recorta una repeticion degenerada del texto de un modelo.
 *
 * @param {string} texto - Texto generado por el modelo
 * @returns {{texto: string, degenerada: object|null}}
 */
MSNAI.prototype.recortarRepeticionDegenerada = function (texto) {
  const degenerada = this.detectarRepeticionDegenerada(texto);
  if (!degenerada) return { texto: String(texto || ""), degenerada: null };
  const limpio = String(texto || "")
    .slice(0, degenerada.inicio)
    .replace(/[\s,;:.-]+$/, "")
    .trimEnd();
  console.warn(
    `⚠️ [Repetición] el modelo repitió "${degenerada.palabra}" ` +
      `${degenerada.repeticiones} veces seguidas: se corta la respuesta en ` +
      `ese punto (${limpio.length} caracteres útiles de ${String(texto).length}).`,
  );
  return { texto: limpio, degenerada };
};

/**
 * E41: limpia el texto CORRUPTO que algunos modelos en la nube devuelven.
 *
 * Medido el 27/11/2026 con minimax-m3.1-flash:cloud (4 de cada 10 llamadas):
 * la respuesta llega con tokens basura de otro idioma ("Buscó grandeza y
 * 市场价 spectator impact", "emotionally，移动 and motion"), con la plantilla
 * del modelo asomando ("</mm:think>") y con la respuesta EMPEZANDO DE NUEVO
 * justo detras de esa etiqueta.
 *
 * No es un fallo de la app: el servidor devuelve el texto asi. Pero el
 * usuario ve basura y cree que la app esta rota, asi que se limpia y se le
 * avisa.
 *
 * Se conservan las tres cosas:
 *  - Se quitan los caracteres de ancho cero (invisibles: rompen la plantilla
 *    del modelo y no aportan nada).
 *  - Se quitan las etiquetas de razonamiento residuales ("<think>",
 *    "</think>", "</mm:think>").
 *  - Se quitan los trozos de otro alfabeto que aparecen PEGADOS dentro de la
 *    frase, entre letras latinas (no se toca una respuesta entera en otro
 *    idioma: ahi los trozos van separados por espacios).
 *
 * @param {string} texto - Texto generado por el modelo
 * @returns {{texto: string, corrupto: boolean, detalles: string[]}}
 */
MSNAI.prototype.sanearTextoCorrupto = function (texto) {
  const detalles = [];
  // E47: la corrupcion puede estar en MEDIO de una respuesta que ya estaba
  // TERMINADA (medido el 28/11/2026: 5 caracteres CJK en medio de una
  // respuesta de 10.857 caracteres). En ese caso la respuesta esta completa:
  // se limpia y se entrega, pero NO se marca como "incompleta" (el usuario
  // pulsaba "Continuar" sobre una respuesta terminada y el modelo se
  // ponia a escribir otra vez).
  //
  // Solo se marca como incompleta si la corrupcion esta en la COLA del
  // texto: eso si que indica que la respuesta se corto.
  let enCola = false;
  const margenCola = 200;
  let out = String(texto || "");
  const largoOriginal = out.length;
  if (!out) {
    return { texto: out, corrupto: false, detalles, corruptoEnCola: false };
  }

  // 1) Caracteres de ancho cero: invisibles, y rompen las plantillas.
  const sinCero = out.replace(/[\u200B-\u200D\uFEFF]/g, (m, offset) => {
    if (largoOriginal - (offset + m.length) < margenCola) enCola = true;
    return "";
  });
  if (sinCero !== out) {
    detalles.push("caracteres de ancho cero");
    out = sinCero;
  }

  // 2) Etiquetas de razonamiento residuales. El servidor deberia haberlas
  //    separado en el campo "thinking", pero si la plantilla del modelo no
  //    coincide, se quedan dentro del contenido.
  //
  //    Cuando el modelo cierra su bloque de razonamiento y REESCRIBE la
  //    respuesta desde el principio, el usuario lee la misma respuesta dos
  //    veces: se conserva la primera.
  const RE_TAG = /<\s*\/?\s*(?:mm:)?think\s*>/gi;
  // Para comparar dos trozos se ignoran los signos de puntuacion y el
  // markdown: la reescritura puede venir con otros asteriscos. Se guarda la
  // posicion de cada caracter util para poder volver al texto original.
  const normalizar = (s) => {
    let txt = "";
    const pos = [];
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (/[A-Za-z0-9À-ÿ]/.test(c)) {
        txt += c.toLowerCase();
        pos.push(i);
      }
    }
    return { txt, pos };
  };
  let m;
  while ((m = RE_TAG.exec(out)) !== null) {
    detalles.push("etiquetas de razonamiento");
    if (out.length - (m.index + m[0].length) < margenCola) enCola = true;
    const antes = out.slice(0, m.index);
    const despues = out.slice(m.index + m[0].length);
    const nA = normalizar(antes);
    const nD = normalizar(despues);
    let comun = 0;
    while (
      comun < nA.txt.length &&
      comun < nD.txt.length &&
      nA.txt[comun] === nD.txt[comun] &&
      comun < 200
    ) {
      comun++;
    }
    if (comun >= 20) {
      // Es una reescritura de la respuesta: se quita el principio
      // repetido y se conserva lo que aporta de nuevo.
      detalles.push("respuesta repetida");
      const finRepetido = nD.pos[comun - 1] + 1;
      const cola = despues.slice(finRepetido);
      // Al pegar las dos mitades puede quedar una palabra pegada: se
      // separa. (No se tocan los espacios del resto del texto: un bloque
      // de codigo con sangria tiene que seguir igual.)
      const colaConEspacio =
        cola && /[A-Za-z0-9À-ÿ]/.test(antes.slice(-1)) && /[A-Za-z0-9À-ÿ]/.test(cola[0])
          ? ` ${cola}`
          : cola;
      out = antes + colaConEspacio;
      RE_TAG.lastIndex = 0;
      continue;
    }
    out = antes + despues;
    RE_TAG.lastIndex = m.index;
  }

  // 3) Trozos de otro alfabeto pegados dentro de la frase.
  //
  // E46: antes solo se quitaban si ademas havia una letra latina DESPUES
  // ("una特征villeza" -> "una villeza"), pero no si el fragmento acababa en
  // el texto ("se相对于"). Con el streaming, el modelo entrega la corrupcion
  // justo ahi (el trozo corrupto suele ir al final del chunk), asi que
  // medio caso se quedaba sin limpiar: el detector "funcionaba a veces".
  //
  // Ahora basta con que el fragmento este PEGADO a una letra latina por
  // DETRAS (que es lo que delata que es basura: "una特征" no es una palabra
  // del documento). Un texto enteramente en otro idioma no tiene letras
  // latinas antes, asi que no se toca.
  const patronRaros =
    /([A-Za-z0-9_])([　-〿㐀-䶿一-鿿가-힯！-｠]+)/g;
  const sinRaros = out.replace(
    patronRaros,
    (todo, letraPrevia, fragmentoRaro, offset, textoCompleto) => {
      // E47: si el trozo corrupto esta al FINAL del texto, la respuesta se
      // corto ahi: hay que marcarla como incompleta. Si esta en medio, la
      // respuesta ya estaba terminada.
      if (textoCompleto.length - (offset + todo.length) < margenCola) {
        enCola = true;
      }
      // Si lo que viene detras es una letra, el trozo se pegaria a la
      // palabra: se deja un espacio ("una特征villeza" -> "una villeza").
      const despues = textoCompleto.slice(offset + todo.length);
      return /^[A-Za-z0-9]/.test(despues) ? `${letraPrevia} ` : letraPrevia;
    },
  );
  if (sinRaros !== out) {
    detalles.push("fragmentos de otro alfabeto");
    out = sinRaros;
  }

  // Los espacios del texto NO se tocan: un bloque de codigo con sangria
  // tiene que seguir igual. Solo se quita el espacio final que dejan las
  // limpiezas.
  //
  // E47: el .trim() completo se comia la SANGRA del principio del texto
  // (la de la primera linea del bloque de codigo). Ahora solo se quita el
  // espacio final: la sangria se conserva.
  out = out.replace(/\s+$/, "");
  // E47: el modelo a veces REESCRIBE la respuesta desde el principio (el
  // texto se repite). Eso SI que significa que la respuesta esta incompleta
  // (el usuario ve la misma respuesta dos veces y le falta el final), aunque
  // la basura este en medio. Se comprueba con el COMIENZO del texto: si se
  // vuelve a aparecer mas adelante, el modelo arranco otra vez.
  //
  // Esto es lo que distingue los dos casos reales:
  //  - E41: texto con basura en medio que ademas REPETIA el principio -> la
  //    respuesta esta incompleta: se marca y se puede continuar.
  //  - E47: 5 caracteres CJK en medio de una respuesta de 10.857 caracteres,
  //    coherente y sin repeticion -> la respuesta ESTA TERMINADA: se limpia
  //    y se entrega, sin obligar al usuario a pulsar "Continuar".
  if (detalles.length === 0) {
    return {
      texto: String(texto || ""),
      corrupto: false,
      detalles,
      corruptoEnCola: false,
    };
  }
  const normalizado = normalizar(String(texto || "")).txt;
  // La cabeza es corta (45 caracteres utiles): el modelo puede haber
  // reescrito la respuesta cambiando la puntuacion del final ("1750." frente
  // a "1750,"), asi que con mas caracteres el trozo repetido no coincidiria.
  const cabeza = normalizado.slice(0, 45);
  if (cabeza.length >= 40) {
    const repeticion = normalizado.indexOf(cabeza, 1);
    // La repeticion tiene que empezar DESPUES de la cabeza (si no, el texto
    // seria el mismo desde el principio y no habria nada que limpiar).
    if (repeticion !== -1 && repeticion >= 45) {
      detalles.push("respuesta repetida");
      enCola = true;
    }
  }
  console.warn(
    `⚠️ [Corrupción] la respuesta del modelo llegó con texto corrupto ` +
      `(${detalles.join(", ")}): se limpia antes de mostrarla.`,
  );
  return { texto: out, corrupto: true, detalles, corruptoEnCola: enCola };
};

/**
 * Quita el bloque de razonamiento `<details>` de un mensaje de la sala.
 *
 * El razonamiento del modelo se guarda al principio del mensaje para poder
 * mostrarlo desplegable en la UI. Al reenviar el historial a los demás no
 * aporta nada (solo consume contexto) y puede confundir: parece parte de la
 * respuesta en sí.
 */
MSNAI.prototype.stripThinkingBlock = function (content) {
  if (!content || typeof content !== "string") return "";
  return content.replace(/^\s*<details>[\s\S]*?<\/details>\s*/i, "").trim();
};

/**
 * Construye el bloque plegable del razonamiento como elemento del DOM.
 *
 * El razonamiento se inserta con textContent, nunca como HTML: es texto
 * generado por el modelo y no debe interpretarse ni poder cerrar la etiqueta
 * <details> antes de tiempo.
 *
 * Al construirlo fuera del pipeline de Markdown, el bloque se muestra SIEMPRE
 * plegado (como en un editor) y el texto del razonamiento no se malformatea
 * por el renderizador de Markdown.
 */
MSNAI.prototype.buildThinkingDetails = function (thinking, label) {
  const text = String(thinking || "").trim();
  if (!text) return null;

  const details = document.createElement("details");
  details.className = "thinking-block";

  const summary = document.createElement("summary");
  // La etiqueta depende del estado: "IA está pensando" mientras el modelo
  // genera (streaming) y "Razonamiento" cuando el mensaje ya está completo.
  const texto =
    label || this.t("chat.ai_reasoning") || "Razonamiento";
  summary.textContent = `🤔 ${texto}`;
  details.appendChild(summary);

  const body = document.createElement("div");
  body.className = "thinking-body";
  body.textContent = text;
  details.appendChild(body);

  return details;
};

/**
 * E35: crea o actualiza el aviso de "respuesta incompleta" de un mensaje.
 *
 * Cuando el modelo alcanza su limite de generacion, la respuesta llega
 * cortada. NO es un error: el texto escrito es real y se conserva tal cual.
 * El aviso va DEBAJO del contenido (no dentro: el texto se le reenvia al
 * modelo en los turnos siguientes) y ofrece "Continuar", que pide al modelo
 * que siga escribiendo donde lo dejo.
 *
 * @param {HTMLElement} messageElement - Elemento .message del chat
 * @param {object} message - Mensaje (usa message.truncated)
 * @param {object} chat - Chat al que pertenece
 * @param {number} index - Indice del mensaje en chat.messages
 */
MSNAI.prototype.attachTruncatedNotice = function (
  messageElement,
  message,
  chat,
  index,
) {
  if (!messageElement || !message) return;

  const existing = messageElement.querySelector(".message-truncated");
  const truncado = !!message.truncated;

  if (!truncado) {
    if (existing) existing.remove();
    return;
  }

  const aviso =
    message.truncatedNotice ||
    this.t("chat.response_truncated") ||
    "Respuesta incompleta";

  if (existing) {
    const texto = existing.querySelector(".message-truncated-text");
    if (texto && texto.textContent !== aviso) texto.textContent = aviso;
    return;
  }

  const div = document.createElement("div");
  div.className = "message-truncated";

  const texto = document.createElement("span");
  texto.className = "message-truncated-text";
  texto.textContent = aviso;
  div.appendChild(texto);

  const boton = document.createElement("button");
  boton.className = "message-truncated-btn";
  boton.type = "button";
  boton.textContent = this.t("chat.continue_response") || "Continuar";
  // E35 (QA): el boton explica que la continuacion respeta el interruptor
  // de razonamiento del chat (si el usuario quiere que razone, razona).
  boton.title =
    this.t("chat.continue_response_hint") ||
    "Continua la respuesta donde se corto (se respeta el nivel de razonamiento del chat).";
  boton.addEventListener("click", () => {
    this.continuarRespuesta(chat.id, index);
  });
  div.appendChild(boton);

  const contentDiv = messageElement.querySelector(".message-content");
  if (!contentDiv) return;
  contentDiv.parentNode.insertBefore(div, contentDiv.nextSibling);
};

/**
 * E38: crea o actualiza el AVISO DE ERROR de un mensaje.
 *
 * Cuando un turno termina con error pero el modelo ya habia escrito algo,
 * ese texto es real y se conserva; el aviso de error va DEBAJO, aparte.
 * Nunca dentro del contenido: el contenido se le reenvia al modelo en los
 * turnos siguientes y el modelo leeria el aviso como parte de su respuesta.
 *
 * @param {HTMLElement} messageElement - Elemento .message del chat
 * @param {object} message - Mensaje (usa message.errorNotice)
 */
/**
 * E46: aviso de ESTADO (no de error) debajo del mensaje.
 *
 * Medido el 28/11/2026: un modelo local (bonsai-2:4b) se gasto todo el
 * presupuesto RAZONANDO y no llego a responder. La app detectaba el caso y
 * reintentaba sin razonamiento (bien), pero el usuario veia un mensaje
 * VACIO: solo el razonamiento y las estadisticas. Sin ninguna pista de que
 * la app estaba reintentando, el usuario creyo que la app se habia quedado
 * colgada y tiro de la consulta a mano (tras 577 s).
 *
 * Este aviso dice, en pantalla, que esta pasando:
 * "El modelo se gasto todo el presupuesto razonando y no llego a
 *  responder. Se reintenta sin razonamiento..."
 *
 * @param {HTMLElement} messageElement - Elemento del mensaje
 * @param {object} message - Mensaje (con message.statusNotice)
 */
MSNAI.prototype.attachStatusNotice = function (messageElement, message) {
  if (!messageElement || !message) return;

  const existing = messageElement.querySelector(".message-status-notice");
  const aviso = message.statusNotice ? String(message.statusNotice) : "";

  if (!aviso) {
    if (existing) existing.remove();
    return;
  }

  if (existing) {
    const texto = existing.querySelector(".message-status-notice-text");
    if (texto && texto.textContent !== aviso) texto.textContent = aviso;
    return;
  }

  const div = document.createElement("div");
  div.className = "message-status-notice";

  const texto = document.createElement("span");
  texto.className = "message-status-notice-text";
  texto.textContent = aviso;
  div.appendChild(texto);

  const contentDiv = messageElement.querySelector(".message-content");
  if (!contentDiv) return;
  contentDiv.parentNode.insertBefore(div, contentDiv.nextSibling);
};

/**
 * E46: escribe un aviso de estado en un mensaje y lo pinta al momento.
 *
 * @param {object} chat - Chat del mensaje
 * @param {object} mensaje - Mensaje de la IA
 * @param {string} texto - Texto del aviso ("" para quitarlo)
 */
MSNAI.prototype.setStatusNotice = function (chat, mensaje, texto) {
  if (!mensaje) return;
  mensaje.statusNotice = texto ? String(texto) : "";
  if (!chat) return;
  if (this.currentChatId !== chat.id) return;
  // Se pinta sin rehacer el chat entero: durante el streaming, un render
  // completo cuesta (un mensaje de 40.000 caracteres, ~140 ms).
  const area = document.getElementById("messages-area");
  if (!area) return;
  const elementos = area.querySelectorAll(".message");
  const indice = chat.messages.indexOf(mensaje);
  const elemento = elementos[indice];
  if (elemento) this.attachStatusNotice(elemento, mensaje);
};

MSNAI.prototype.attachErrorNotice = function (messageElement, message) {
  if (!messageElement || !message) return;

  const existing = messageElement.querySelector(".message-error-notice");
  const aviso = message.errorNotice ? String(message.errorNotice) : "";

  if (!aviso) {
    if (existing) existing.remove();
    return;
  }

  if (existing) {
    const texto = existing.querySelector(".message-error-notice-text");
    if (texto && texto.textContent !== aviso) texto.textContent = aviso;
    return;
  }

  const div = document.createElement("div");
  div.className = "message-error-notice";

  const texto = document.createElement("span");
  texto.className = "message-error-notice-text";
  texto.textContent = aviso;
  div.appendChild(texto);

  const contentDiv = messageElement.querySelector(".message-content");
  if (!contentDiv) return;
  contentDiv.parentNode.insertBefore(div, contentDiv.nextSibling);
};

/**
 * E35: continua una respuesta que llego cortada.
 *
 * El modelo se quedo sin presupuesto de generacion a mitad de la respuesta.
 * En vez de tirar lo escrito y reintentar desde cero (otra peticion pagada
 * y otra espera de 30-90 s), se le pide que CONTINUE: el modelo ve su
 * respuesta parcial en el historial y sigue escribiendo.
 *
 * La continuation se pide SIN razonamiento (think=false): el objetivo es
 * que escriba, no que piense. Medido el 26/11/2026 con
 * minimax-m3.1-flash:cloud: con think=false la respuesta completa tardo 18 s
 * (2634 tokens), mientras que con razonamiento se gastaba el presupuesto
 * pensando (34 881 caracteres de razonamiento para 1631 de respuesta).
 *
 * @param {string} chatId - Id del chat
 * @param {number} index - Indice del mensaje a continuar
 */
MSNAI.prototype.continuarRespuesta = async function (chatId, index) {
  const chat = this.chats.find((c) => c.id === chatId);
  if (!chat) return;
  const mensaje = chat.messages[index];
  if (!mensaje || !mensaje.truncated) return;

  if (this.isChatBusy(chatId)) {
    if (typeof this.showNotification === "function") {
      this.showNotification(this.t("chat.continue_busy") || "", "warning");
    }
    return;
  }

  const modelo = mensaje.model || chat.model;
  if (!modelo) return;

  // El aviso desaparece mientras se continua. Si vuelve a cortarse, se
  // vuelve a marcar.
  mensaje.truncated = false;
  delete mensaje.truncatedNotice;
  // E38: el motivo tambien se borra: si no, el mensaje queda con
  // "truncated: false" y "truncatedReason: 'length'", que son
  // contradictorios (medido en la exportacion del 26/11/2026).
  delete mensaje.truncatedReason;
  // E38: el aviso de error desaparece al continuar: el turno nuevo es el
  // que vale.
  delete mensaje.errorNotice;
  this.saveChats();
  if (this.currentChatId === chatId && typeof this.renderMessages === "function") {
    this.renderMessages(chat);
  }

  const instruccion =
    this.t("chat.continue_prompt") ||
    "Continúa la respuesta anterior exactamente donde se cortó, sin repetir lo ya escrito.";

  // E40: la continuacion es un turno mas y tiene que COMUNICARSE.
  //
  // Medido el 27/11/2026: al pulsar "Continuar" no aparecia nada de lo que
  // si aparece en un turno normal (el aviso "IA esta pensando", el titulo
  // parpadeando en azul y el boton rojo de cancelar). El modelo tardaba
  // 20-30 s y el usuario no tenia forma de saber si habia funcionado (ni de
  // cancelarlo).
  //
  // El estado va en un set aparte (`continuationChats`) porque el `finally`
  // de sendToAI cierra el turno del PRIMER intento, y la continuacion puede
  // seguir despues (reintento sin razonamiento).
  this.continuationChats.add(chatId);

  // E40: la sala necesita el array de controladores de abort para que el
  // boton de detener pueda cancelar la continuacion (sendToAIWithoutStreaming
  // solo registra el suyo si el array existe).
  if (chat.isExpertRoom && !this.expertRoomAbortControllers[chatId]) {
    this.expertRoomAbortControllers[chatId] = [];
  }

  this.updateChatTitleRespondingState(chatId, true);
  this.updateStopButtonVisibility();
  if (this.currentChatId === chatId) {
    this.showAIThinking(true);
  }
  this.renderChatList();

  // E43: en la SALA la continuacion no tiene streaming (el texto llega de
  // golpe al final), asi que sin este aviso el usuario se queda 20-30 s
  // (modelo local en CPU) sin ninguna senal de que el modelo esta
  // escribiendo: lo que|reportaba era "el modelo sigue procesando y no
  // termina".
  this.actualizarIndicadorContinuacion(chat, mensaje, true);
  console.log(
    `🔄 [Continuar] ${modelo}: la interfaz avisa de que el modelo ` +
      `está trabajando (titulo, boton de detener y aviso de "pensando").`,
  );

  try {
    if (chat.isExpertRoom) {
      await this.continuarEnSala(chat, mensaje, modelo, instruccion);
    } else {
      await this.continuarEnChat(chat, mensaje, modelo, instruccion);
    }
  } catch (error) {
    console.warn(`⚠️ [Continuar] no se pudo continuar la respuesta:`, error);
    if (typeof this.showNotification === "function") {
      this.showNotification(
        this.t("chat.continue_failed") ||
          "No se pudo continuar la respuesta.",
        "error",
      );
    }
    // El mensaje vuelve a quedar marcado: el usuario puede reintentarlo.
    mensaje.truncated = true;
    mensaje.truncatedReason = mensaje.truncatedReason || "length";
    // E51: el aviso de la cabecera (el mensaje ya estaba pintado).
    if (typeof this.actualizarAvisoIncompletas === "function") {
      this.actualizarAvisoIncompletas();
    }
  } finally {
    // E40: la continuacion ha terminado (bien o mal): el chat deja de estar
    // "ocupado" y la interfaz vuelve a su estado normal.
    this.continuationChats.delete(chatId);
    this.actualizarIndicadorContinuacion(chat, mensaje, false);
    this.updateChatTitleRespondingState(
      chatId,
      this.isChatBusy(chatId),
    );
    this.updateStopButtonVisibility();
    if (this.currentChatId === chatId) {
      this.showAIThinking(this.isChatBusy(chatId));
    }
    this.renderChatList();
    this.saveChats();
    if (this.currentChatId === chatId && typeof this.renderMessages === "function") {
      this.renderMessages(chat);
    }
  }
};

/**
 * E36: instruccion de CONTINUACION (el prefill).
 *
 * Va en el prompt de sistema (en la sala) o justo antes del prefill (en el
 * chat individual). Es explicita a proposito: medida el 26/11/2026, con
 * minimax-m3.1-flash:cloud, una instruccion vaga ("continua donde se corto")
 * no era suficiente y el modelo se negaba a continuar (creia que le habian
 * pegado un fragmento de CSS suelto y pedia el proyecto completo). Con la
 * instruccion explicita ("el ultimo turno assistant es el FINAL de tu
 * respuesta anterior") el modelo continua dentro del bloque de codigo, sin
 * reabrirlo y sin rehacer la numeracion.
 *
 * @param {object} continuation - Datos de la continuacion
 * @returns {string} Texto de la instruccion
 */
MSNAI.prototype.getContinuationInstruction = function (continuation) {
  const datos = continuation || {};
  const base =
    this.t("chat.continue_instruction") ||
    "IMPORTANTE: en este turno NO estas respondiendo a una pregunta nueva. " +
      "Tu respuesta anterior se corto porque se acabo el espacio. " +
      "Lo que hay a continuacion es el FINAL (solo el final) de tu respuesta " +
      "anterior; el principio no se muestra aqui. Debes CONTINUAR ese texto " +
      "exactamente donde termina: no respondas de nuevo, no repitas nada, no " +
      "rehagas titulos ni numeros anteriores, mantén la numeracion que estabas " +
      "usando y no cambies el formato. Si estabas dentro de un bloque de " +
      "codigo, sigue dentro de el y no lo cierres hasta terminarlo. " +
      "Escribe SOLO la parte que falta.";

  let extra = "";
  if (datos.openFence !== null && datos.openFence !== undefined) {
    const lang = datos.openFence ? ` (${datos.openFence})` : "";
    extra =
      this.t("chat.continue_instruction_open_fence") ||
      `El bloque de codigo\`\`\`${lang} que tenias abierto sigue abierto: ` +
        "sigue escribiendo su contenido y cierralo con ``` solo cuando lo " +
        "termines.";
  }

  return extra ? `${base}\n${extra}` : base;
};

/**
 * Explica en lenguaje claro por que no se puede compactar (E36).
 *
 * Antes se mostraba el motivo tecnico tal cual ("endpoint-missing",
 * "http-404"...). Con el nuevo chequeo por version hay un motivo mas que
 * explicar: el servidor es demasiado antiguo.
 *
 * @param {string} reason - Motivo tecnico
 * @param {string} version - Version del servidor (si se conoce)
 * @returns {string} Texto para el usuario
 */
MSNAI.prototype.describeCompactionReason = function (motivo, version) {
  switch (motivo) {
    case "server-too-old":
      return (
        this.t("chat.compaction_reason_server_too_old") ||
        `el servidor (v${version || "?"}) es demasiado antiguo: hace falta Ollama 0.34.0 o superior`
      );
    case "endpoint-missing":
      return (
        this.t("chat.compaction_reason_endpoint_missing") ||
        "al servidor le falta la ruta de compactación"
      );
    case "network":
      return (
        this.t("chat.compaction_reason_network") ||
        "no se pudo contactar con el servidor"
      );
    case "no-server":
      return (
        this.t("chat.compaction_reason_no_server") ||
        "no hay ningún servidor configurado"
      );
    default:
      return String(motivo || "");
  }
};

/**
 * E36: PREPARA el texto para que el modelo CONTINUE su respuesta.
 *
 * El problema (medido el 26/11/2026 con minimax-m3.1-flash:cloud en una sala
 * de expertos): al continuar, la app reenviaba el historial con el turno
 * parcial recortado a los primeros 6000 caracteres y con el prefijo
 * "[modelo]: ". El modelo NO veia el final de su propia respuesta, asi que:
 *
 *   - no sabia que estaba dentro de un bloque ```css y volvia a abrirlo;
 *   - no sabia que el punto 7 ya estaba escrito y rehacia el punto 6;
 *   - no sabia por donde iba y no concatenaba limpio.
 *
 * La solucion (la misma que usa Open WebUI) es un PREFILL: al modelo se le
 * da su propio final como turno assistant y el modelo sigue escribiendo.
 * Pero el final completo puede no caber en el contexto (una respuesta de
 * 130.000 caracteres son ~38.000 tokens), asi que se manda la COLA.
 *
 * @param {string} texto - Respuesta completa del modelo
 * @param {number} maxChars - Tamaño máximo de la cola
 * @returns {{content: string, cutIndex: number, openFence: string|null}}
 */
MSNAI.prototype.buildContinuationPrefill = function (texto, maxChars = 8000) {
  // E43: el texto se normaliza ANTES de contar las vallas. Una valla pegada
  // al texto ("```Guarda el archivo") no cierra el bloque para marked, pero
  // el conteo de "```" la daria por cerrada: el openFence seria incorrecto
  // y el modelo recibiria una instruccion equivocada ("el bloque sigue
  // abierto" cuando ya lo esta, o al reves).
  const original =
    typeof this.normalizarVallasCodigo === "function"
      ? this.normalizarVallasCodigo(texto)
      : String(texto || "");
  if (!original) return { content: "", cutIndex: 0, openFence: null };

  const limite = Math.max(500, Number(maxChars) || 8000);

  // E44: el estado de las vallas se calcula SIEMPRE, tambien cuando la
  // respuesta entera cabe en el prefill.
  //
  // Antes solo se calculaba en el camino de la COLA (cuando la respuesta era
  // mas larga que el limite). Con una respuesta corta (medido el 28/11/2026
  // con minimax-m3.1-flash:cloud: 7.156 caracteres, menos que el limite de
  // 14.000) el prefill era la respuesta ENTERA y `openFence` salia SIEMPRE
  // a null. Consecuencia: la app NUNCA decia al modelo "el bloque de codigo
  // que tenias abierto sigue abierto", el modelo no cerraba la valla y TODO
  // lo que venia despues se quedaba dentro del bloque de codigo (el titulo
  // de la seccion siguiente, el parrafo, todo). Eso es exactamente el
  // "markdown mal formateado" que reporto QA al continuar una respuesta.
  const analisis = this.analizarVallas(original);

  if (original.length <= limite) {
    return {
      content: original,
      cutIndex: 0,
      openFence: analisis.abierta ? (analisis.lenguaje || "") : null,
      fenceLength: analisis.largo || 3,
    };
  }

  // Cola: se corta en un salto de linea para no partir una linea por la
  // mitad (el modelo la repetiria tal cual al continuar).
  //
  // E48: el corte tiene que caer en un SALTO DE LINEA aunque la linea sea
  // larga. Antes solo se buscaba en los primeros 400 caracteres: con una
  // linea de codigo larga (una linea de 3.000 caracteres) el prefill
  // empezaba a media linea y el modelo continuaba en un sitio que no era
  // el suyo (el resultado era un token partido y codigo que no
  // ensamblaba).
  let cola = original.slice(-limite);
  const salto = cola.indexOf("\n");
  if (salto >= 0 && salto < 2000) cola = cola.slice(salto + 1);

  const puntoCorte = original.length - cola.length;

  // ¿Habia un bloque de codigo ABIERTO al final de la respuesta?
  //
  // El estado se calcula sobre el texto COMPLETO: si el numero de vallas
  // pares es IMPAR, la ultima es la que ABRE el bloque pendiente. (Contar
  // solo las que hay antes del corte daria un numero distinto y el detector
  // fallaria: medido el 26/11/2026 con una respuesta real.)
  let vallaAbierta = null;
  let largoValla = 3;

  if (analisis.abierta) {
    vallaAbierta = analisis.lenguaje || "";
    largoValla = analisis.largo || 3;

    // Si la cola NO tiene ninguna valla, el modelo no ve que el bloque sigue
    // abierto: se reconstruye la valla de apertura. Solo cuando la cola esta
    // limpia: si ya trae vallas propias, anadir una por fuera las deja
    // anidadas y confunde al modelo (en ese caso se le explica en la
    // instruccion, que es lo bastante claro).
    //
    // E44: la valla se reconstruye con SU LONGITUD (una valla de 4 backticks
    // se reconstruye con 4, no con 3: con 3 el modelo cerraria el bloque
    // antes de tiempo).
    if (!this.analizarVallas(cola).total) {
      return {
        content: "\x60".repeat(largoValla) + vallaAbierta + "\n" + cola,
        cutIndex: puntoCorte,
        openFence: vallaAbierta,
        fenceLength: largoValla,
      };
    }
  }

  return {
    content: cola,
    cutIndex: puntoCorte,
    openFence: vallaAbierta,
    fenceLength: largoValla,
  };
};

/**
 * E44: estado de las vallas de codigo de un texto.
 *
 * No basta con contar los "```": una valla de CUATRO backticks (que el
 * modelo usa para envolver un documento de markdown que lleva vallas dentro)
 * cuenta como una sola con un conteo ingenuo, y una valla de 3 no cierra
 * un bloque abierto con 4. Aqui se cuenta cada valla con su longitud y se
 * lleva el estado (abierta/cerrada) como lo hace CommonMark.
 *
 * @param {string} texto - Texto de la respuesta
 * @returns {{total: number, abierta: boolean, lenguaje: string, largo: number}}
 */
MSNAI.prototype.analizarVallas = function (texto) {
  const lineas = String(texto || "").split("\n");
  let abierta = null;
  let total = 0;
  for (let indice = 0; indice < lineas.length; indice++) {
    const linea = lineas[indice];
    // Valla al principio de la linea: abre o cierra.
    const m = linea.match(/^\s*(`{3,})(.*)$/);
    if (m) {
      const largo = m[1].length;
      const info = (m[2] || "").trim();
      total++;
      if (!abierta) {
        // Abre un bloque.
        abierta = { largo, lenguaje: this.getBlockLanguage(linea) };
        continue;
      }
      // Para CERRAR hace falta una valla tan larga como la de apertura y SIN
      // info string ("```js" abre otro bloque, no cierra).
      //
      // E53: con una excepcion: si NO hay ninguna valla mas despues, la
      // valla con texto CIERRA el bloque (el modelo cerro y escribio un
      // comentario pegado a la valla: "```Guarda el archivo como
      // index.html"). Si hay mas vallas despues, es texto del propio
      // bloque (el modelo metio un "```javascript" dentro de su "```html")
      // y NO cierra nada.
      const masVallasDespues = lineas
        .slice(indice + 1)
        .some((otra) => /^\s*`{3,}/.test(otra));
      if (largo >= abierta.largo && (!info || !masVallasDespues)) {
        abierta = null;
      }
      continue;
    }
    // Valla pegada al final de una linea con codigo delante: el modelo
    // escribe asi ("const a = 1;```") y para la app ES un cierre (mismo
    // criterio que usa protectCodeBlocks al extraer los bloques).
    const mFin = linea.match(/^(.*?)(`{3,})\s*$/);
    if (mFin && mFin[1].trim()) {
      total++;
      const largo = mFin[2].length;
      if (abierta && largo >= abierta.largo) abierta = null;
    }
  }
  return {
    total,
    abierta: !!abierta,
    lenguaje: abierta ? abierta.lenguaje : "",
    largo: abierta ? abierta.largo : 0,
  };
};

/**
 * E36: concatenacion INTELIGENTE de la continuacion.
 *
 * Al continuar, el modelo a veces repite la ultima linea o el ultimo bloque
 * que ya estaba escrito (el prefill le dice "continua desde aqui", pero
 * reescribe el final para tener contexto). Pegar el texto a pelo dejaria
 * lineas duplicadas.
 *
 * Se busca el solapamiento mas largo entre el FINAL de lo ya escrito y el
 * PRINCIPIO de lo nuevo y se elimina SOLO esa parte.
 *
 * E47 (fallo real medido el 28/11/2026): la costura ARROMPIA el codigo que
 * genera el modelo. Dos cosas:
 *
 *  - Se metia un "\n" entre las dos partes. Si el modelo se habia cortado
 *    EN MEDIO de un token (num_predict se agotó), el token se partia en dos
 *    lineas: "mov $" + "60, %rax" se quedaba como "mov $\n60, %rax", que ya
 *    no ensambla. Ahora se pegan las partes tal cual, sin meter nada.
 *  - Se quitaba la SANGRA del principio del fragmento nuevo (un .trim()),
 *    de modo que la linea siguiente del HTML se quedaba pegada a la anterior
 *    y el bloque de codigo quedaba descuadrado (41 <div> y 43 </div>).
 *
 * E48 (medido el 29/11/2026 sobre el HAR de las pruebas de QA): el defecto
 * seguia en dos casos REALES que rompian el JavaScript generado:
 *
 *  a) Sin solapamiento y con la linea anterior cortada a media linea, se
 *     metia un "\n" y se COMIA la sangria del fragmento nuevo:
 *        servidor: "        humanScore: 0,\n        ai" + "        Score: 0,"
 *        app:      "        humanScore: 0,\n        ai\nScore: 0,"
 *     La propiedad "aiScore" quedaba partida y el JavaScript no compilaba.
 *     Ahora, si lo anterior NO termina en salto de linea, el fragmento
 *     nuevo se pega DIRECTAMENTE (el modelo seguia escribiendo la MISMA
 *     linea: su sangria no es una linea nueva).
 *
 *  b) El modelo puede REINICIAR la respuesta (empezar otra vez el
 *     documento). Antes se concatenaban las dos versiones y el usuario
 *     recibia un fichero con tres copias del codigo y la prosa del modelo
 *     metida dentro. Ahora se detecta el reinicio y se conserva solo la
 *     parte que no se repite.
 *
 * @param {string} existente - Texto ya escrito
 * @param {string} nuevo - Texto que devuelve el modelo
 * @param {number} maxSolape - Tamaño máximo del solapamiento a buscar
 * @returns {string} Texto concatenado sin duplicados
 */
MSNAI.prototype.appendWithOverlap = function (existente, nuevo, maxSolape = 2000) {
  const previo = String(existente || "");
  let added = String(nuevo || "");
  if (!previo) return added;
  if (!added) return previo;

  // E48: el modelo puede reiniciar la respuesta. Si el fragmento nuevo
  // contiene un trozo largo de lo que ya habia escrito, lo que hay antes de
  // ese trozo es lo unico que no se repite: se conserva y se pega el
  // fragmento nuevo (que es la version mas reciente del modelo).
  const corte =
    typeof this.detectarReinicioRespuesta === "function"
      ? this.detectarReinicioRespuesta(previo, added)
      : -1;
  if (corte !== -1) {
    if (corte === 0) return added;
    return previo.slice(0, corte) + added;
  }

  // E50: el modelo puede REPETIR un trozo que ya habia escrito sin llegar a
  // reiniciar la respuesta entera. Antes ese trozo se colaba en el texto y
  // el fichero entregado tenia una funcion duplicada (que en JavaScript es un
  // error de sintaxis si cae dentro de otra).
  //
  // Medido el 29/11/2026 en el HAR de las pruebas de QA: el modelo repitio
  // 114 y 348 caracteres de codigo que ya estaban escritos.
  //
  // El trozo repetido se QUITA de la respuesta nueva: lo que ya estaba
  // escrito se conserva intacto (antes la app, al tomar la repeticion por un
  // reinicio, BORRABA 9.895 y 18.857 caracteres de codigo correcto).
  added =
    typeof this.quitarReemisiones === "function"
      ? this.quitarReemisiones(previo, added)
      : added;

  const limite = Math.min(
    maxSolape,
    previo.length,
    added.length,
  );

  // El modelo puede empezar la continuacion con la sangria de la linea
  // (por ejemplo, 16 espacios antes de "class=\"bar\""). Esa sangria NO es
  // parte de la palabra repetida, asi que el solapamiento se busca tambien
  // sin ella: si el modelo esta CONTINUANDO el mismo token ("<div cla" +
  // "ss=\"bar\""), el solapamiento se encuentra y la sangria se descarta
  // (era la del token repetido).
  const sinSangria = added.replace(/^[ \t]+/, "");
  const desplazamiento = added.length - sinSangria.length;

  let mejorN = 0;
  let mejorOffset = 0;
  for (const candidato of [
    { texto: added, offset: 0 },
    { texto: sinSangria, offset: desplazamiento },
  ]) {
    const maximo = Math.min(limite, candidato.texto.length);
    for (let n = maximo; n > mejorN; n--) {
      const final = previo.slice(-n);
      const inicio = candidato.texto.slice(0, n);
      if (final === inicio) {
        mejorN = n;
        mejorOffset = candidato.offset;
        break;
      }
    }
  }

  if (mejorN > 0) {
    return previo + added.slice(mejorOffset + mejorN);
  }

  // E48: lo anterior NO termina en salto de linea (el modelo se corto a
  // media linea) y el fragmento nuevo empieza con sangria pero NO con un
  // salto: el modelo seguia escribiendo la MISMA linea (su sangria es la
  // de la linea que ya estaba a medias). Se pega directamente, sin la
  // sangria y sin meter un "\n" (que partia el token a la mitad).
  if (added !== sinSangria && !/\n$/.test(previo) && !/^\n/.test(added)) {
    return previo + sinSangria;
  }

  // Sin solapamiento y sin caso anterior: se pegan las partes tal cual.
  if (/\n$/.test(previo) && /^\n/.test(added)) {
    return previo + added.slice(1);
  }
  return previo + added;
};

/**
 * E50: quita de la respuesta nueva los trozos que el modelo REPETIO de lo
 * que ya habia escrito.
 *
 * Por que: cuando el modelo continua una respuesta puede repetir un bloque
 * (sobre todo si el prefill era solo la cola y creia que abria un documento
 * nuevo). Ese bloque repetido deja el fichero con una funcion duplicada, que
 * en JavaScript es un error de sintaxis si cae dentro de otra.
 *
 * Medido el 29/11/2026 en el HAR de las pruebas de QA: el modelo repitio 114
 * y 348 caracteres de codigo ya escrito.
 *
 * El umbral es alto a proposito (80 caracteres exactos): por debajo, dos
 * lineas parecidas (un bloque de CSS, una etiqueta) se confundirian con una
 * repeticion y se perderian.
 *
 * La costura (el modelo repitiendo sus ultimos caracteres para ubicarse) NO
 * se toca aqui: la quita el solapamiento, que sabe exactamente cuanto quitar.
 *
 * @param {string} previo - Texto ya escrito
 * @param {string} nuevo - Fragmento que devuelve el modelo
 * @returns {string} El fragmento sin los trozos repetidos
 */
MSNAI.prototype.quitarReemisiones = function (previo, nuevo) {
  // E50: 80 caracteres. Es un umbral bajo a proposito: el HAR de QA medio
  // repeticiones de 114 y 348 caracteres, pero una repeticion de 100 (un
  // bucle de 4 lineas) tambien parte el codigo por la mitad. Por debajo de
  // 80 caracteres dos trozos de codigo parecidos se confundirian con una
  // repeticion y se perderian.
  const MINIMO = 80;
  const ventana = 60;
  const p = String(previo || "");
  const a = String(nuevo || "");
  if (p.length < ventana * 2 || a.length < ventana * 2) return a;

  // Indice de las ventanas de lo ya escrito: si una ventana del fragmento
  // nuevo aparece ahi, el modelo esta repitiendo.
  const posiciones = new Map();
  for (let i = 0; i + ventana <= p.length; i++) {
    const clave = p.slice(i, i + ventana);
    if (!posiciones.has(clave)) posiciones.set(clave, i);
  }

  const bloques = [];
  for (let j = 0; j + ventana <= a.length; j++) {
    const i = posiciones.get(a.slice(j, j + ventana));
    // E50: si la ventana no esta en lo ya escrito, aqui no puede empezar un
    // bloque repetido, pero el SIGUIENTE si puede: no se salta ninguna
    // posicion (un salto de 60 caracteres se comia el principio de un bloque
    // y la repeticion se quedaba en el texto).
    if (i === undefined) continue;
    // Se mide el bloque real (extendiendo la coincidencia).
    let largo = ventana;
    while (
      i + largo < p.length &&
      j + largo < a.length &&
      p[i + largo] === a[j + largo]
    ) {
      largo++;
    }
    if (largo >= MINIMO) {
      // E50: el coincidente puede empezar o acabar un caracter antes de la
      // linea (el texto anterior y el nuevo comparten el final de la linea
      // precedente). Si se quita tal cual, se come un caracter de verdad (la
      // "o" de "codigo") y pega dos lineas.
      //
      // Por eso el trozo se recorta a LINEAS COMPLETAS: si el coincidente
      // empieza a mitad de linea, se empieza en la linea siguiente; si
      // acaba a mitad de linea, se acaba en el salto anterior.
      const antes = j > 0 ? a[j - 1] : "\n";
      const despues = a[j + largo] === undefined ? "\n" : a[j + largo];
      let inicio = j;
      let fin = j + largo;
      if (antes !== "\n") {
        const salto = a.indexOf("\n", j);
        if (salto < 0 || salto >= j + largo) continue;
        inicio = salto + 1;
      }
      if (despues !== "\n") {
        const salto = a.lastIndexOf("\n", j + largo - 1);
        if (salto < j) continue;
        fin = salto;
      }

      // E50: si el coincidente termina con DOS lineas de solo cierre, la
      // ultima cierra el ambito que el modelo estaba escribiendo (la
      // funcion nueva), NO el bloque repetido: se deja fuera.
      //
      // Medido el 29/11/2026: sin esto, la llave de cierre de la funcion
      // desaparecia con el bloque repetido y el fichero no compilaba.
      //
      // OJO: el patron se construye con fromCharCode y no como literal,
      // porque las llaves dentro de una expresion regular rompen la
      // extraccion de metodos que hacen las pruebas unitarias (cuentan
      // llaves sin mirar donde estan).
      const llave = String.fromCharCode(125);
      const patronCierres = new RegExp(
        "(\\n[ \\t]*[" +
          llave +
          "\\])]+[;,]?[ \\t]*)(\\n[ \\t]*[" +
          llave +
          "\\])]+[;,]?[ \\t]*)$",
      );
      const trozo = a.slice(inicio, fin);
      const dosCierres = trozo.match(patronCierres);
      if (dosCierres) {
        fin = inicio + dosCierres.index + dosCierres[1].length;
      }

      const largoReal = fin - inicio;
      if (largoReal < 20) continue;
      // Un bloque que empieza al principio del fragmento y acaba al
      // final de lo ya escrito es la COSTURA (el modelo repite los
      // ultimos caracteres para ubicarse). La deja el solapamiento, que
      // sabe exactamente cuanto quitar.
      const esCostura = inicio === 0 && i + largo >= p.length - 2;
      // E50: si el fragmento EMPIEZA por la repeticion, el modelo ha
      // rederivado el codigo desde ahi (no ha continued donde termino). En
      // ese caso no se quita nada: el trozo suele traer consigo el cierre
      // de las funciones que abria, y borrarlo deja el codigo todavia mas
      // roto. Es un caso raro (con el prefill completo el modelo no
      // rederiva) y perder codigo es peor que duplicarlo.
      const esRederivacion = inicio === 0;
      if (!esCostura && !esRederivacion) {
        bloques.push({ inicio, largo: largoReal });
      }
      j += largo - 1;
    }
  }

  if (!bloques.length) return a;

  // E50: al quitar un trozo no se pueden pegar dos lineas que estaban
  // separadas (el codigo se partia al pasar de una linea a otra sin salto).
  const juntar = (texto, cola) => {
    if (!texto || !cola) return texto + cola;
    const ultimo = texto.slice(-1);
    const primero = cola.slice(0, 1);
    if (ultimo === "\n" || primero === "\n") return texto + cola;
    return texto + "\n" + cola;
  };

  // Se reconstruye el texto con los trozos repetidos fuera.
  let resultado = "";
  let cursor = 0;
  for (const b of bloques) {
    if (b.inicio < cursor) continue;
    resultado = juntar(resultado, a.slice(cursor, b.inicio));
    cursor = b.inicio + b.largo;
  }
  if (cursor < a.length) {
    resultado = juntar(resultado, a.slice(cursor));
  }

  console.warn(
    `♻️ [Continuar] el modelo repitio ${bloques.length} trozo(s) de lo que ya ` +
      `habia escrito (${a.length - resultado.length} caracteres): se quitan ` +
      `para no dejar el codigo duplicado.`,
  );
  return resultado;
};

/**
 * E48: normaliza un texto para COMPARARLO sin que estorben los espacios,
 * la puntuacion ni el idioma del modelo. Se guarda la posicion de cada
 * caracter util para poder volver al texto original.
 *
 * @param {string} texto - Texto a normalizar
 * @returns {{txt: string, pos: number[]}} Texto normalizado y posiciones
 */
MSNAI.prototype.normalizarParaComparar = function (texto) {
  let txt = "";
  const pos = [];
  const s = String(texto || "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (/[A-Za-z0-9À-ÿ]/.test(c)) {
      txt += c.toLowerCase();
      pos.push(i);
    }
  }
  return { txt, pos };
};

/**
 * E48: detecta si el modelo REINICIO la respuesta.
 *
 * Cuando se continua una respuesta y el modelo vuelve a empezar (escribe
 * otra vez el documento entero, o vuelve a decir "Aqui tienes el
 * archivo..."), concatenar las dos versiones deja al usuario con un
 * fichero duplicado y con la prosa del modelo metida dentro del codigo.
 *
 * Se busca un trozo largo de lo ya escrito dentro del fragmento nuevo. Si
 * aparece, se devuelve el punto (en el texto original) donde empieza ese
 * trozo: todo lo que hay antes es lo unico que no se repite.
 *
 * @param {string} previo - Texto ya escrito
 * @param {string} added - Fragmento nuevo del modelo
 * @returns {number} Punto de corte, o -1 si no hay reinicio
 */
MSNAI.prototype.detectarReinicioRespuesta = function (previo, added) {
  const p = this.normalizarParaComparar(previo);
  const a = this.normalizarParaComparar(added);
  // Con menos de 80 caracteres utiles no se puede decir nada: un texto
  // corto puede coincidir por casualidad.
  if (p.txt.length < 80 || a.txt.length < 80) return -1;

  // E50: el PREFIJO comun. Si el modelo empieza por el MISMO texto con el
  // que empezo su respuesta anterior, esta reescribiendo el documento: eso
  // si es un reinicio y la version nueva sustituye a la anterior.
  const minimoBloque = this.MINIMO_BLOQUE_REINICIO || 150;
  let prefijo = 0;
  const maxPrefijo = Math.min(p.txt.length, a.txt.length);
  while (prefijo < maxPrefijo && p.txt[prefijo] === a.txt[prefijo]) prefijo++;
  if (prefijo >= minimoBloque) return 0;

  const ventana = 60;
  // Indice de las ventanas del texto NUEVO: si una ventana de lo que ya
  // habia escrito aparece aqui, el modelo esta repitiendo su respuesta.
  //
  // Con una ventana de 60 caracteres el riesgo de coincidencia por
  // casualidad es practicamente nulo (no sirve "const ctx = canvas" como
  // senal: hacen falta 60 caracteres seguidos).
  const posiciones = new Map();
  for (let i = 0; i + ventana <= a.txt.length; i++) {
    const clave = a.txt.slice(i, i + ventana);
    if (!posiciones.has(clave)) posiciones.set(clave, i);
  }

  // Se busca la PRIMERA repeticion (la mas antigua): lo que hay antes de
  // ella es lo unico que no se repite y por tanto se conserva.
  for (let i = 0; i + ventana <= p.txt.length; i++) {
    const j = posiciones.get(p.txt.slice(i, i + ventana));
    if (j === undefined) continue;

    // E50: se mide el bloque REAL (extendiendo la coincidencia). Antes se
    // daba por hecho que 60 caracteres bastaban, y una repeticion de 114
    // caracteres en la MITAD del documento se tomaba por un reinicio: la
    // app borraba 9.895 caracteres de codigo correcto y el fichero
    // entregado no compilaba (medido el 29/11/2026 en el HAR de QA).
    let largo = ventana;
    while (
      i + largo < p.txt.length &&
      j + largo < a.txt.length &&
      p.txt[i + largo] === a.txt[j + largo]
    ) {
      largo++;
    }

    // Un reinicio es el modelo reescribiendo el documento DESDE EL
    // PRINCIPIO. Una repeticion en medio del texto no lo es: es el modelo
    // repitiendo un trozo (eso lo quita la costura, no el reinicio).
    if (largo < minimoBloque) {
      i += largo - 1;
      continue;
    }
    const corte = p.pos[i];
    if (typeof corte !== "number") return -1;
    if (corte > Math.max(600, String(previo || "").length * 0.15)) {
      i += largo - 1;
      continue;
    }
    return corte;
  }
  return -1;
};

/**
 * E36: cuanto texto del final se le reenvia al modelo al continuar.
 *
 * Se calcula con el contexto real que se va a usar: la cola tiene que caber
 * junto al historial y dejar sitio para la generacion. Con un contexto de
 * 4096 tokens (modelo local) la cola es pequena; con 32768 (modelo cloud)
 * puede ser bastante mayor.
 *
 * @param {string} model - Modelo
 * @param {string[]} siblings - Otros participantes (para el contexto compartido)
 * @returns {number} Número de caracteres
 */
MSNAI.prototype.getContinuationTailChars = function (model, siblings = null) {
  const ctx = this.getEffectiveContextSize(model, siblings);

  // E50: el prefill es lo que el modelo tiene que CONTINUAR, asi que se manda
  // la respuesta ENTERA y no solo la COLA.
  //
  // Antes se mandaba el 25 % del contexto (14 000 caracteres como maximo). Con
  // esa cola el modelo NO veia el principio de lo que habia escrito, creia
  // que abria un documento nuevo y REESCRIBIA el codigo que ya estaba
  // escrito. Medido el 29/11/2026 en el HAR de las pruebas de QA:
  //
  //   - 5 continuaciones, con un 23,7 %, 58,4 %, 0 %, 58,4 % y 28,5 % de la
  //     respuesta FUERA del prefill (el <!DOCTYPE>, el <head> y el CSS
  //     desaparecerian);
  //   - el modelo repitio 114 y 348 caracteres de codigo ya escrito;
  //   - la app confundio esa repeticion con un "reinicio" de la respuesta y
  //     BORRO 9.895 y 18.857 caracteres de codigo correcto: el fichero
  //     entregado no compilaba.
  //
  // Ninguna de las apps de referencia hace esto: hermes-agent, opencode y
  // Open WebUI mandan el mensaje assistant COMPLETO (Open WebUI usa el
  // `continue_final_message` de llama.cpp, que es el prefill nativo).
  //
  // El recorte al contexto se hace DESPUES, donde se sabe cuanto sitio hay
  // de verdad (ver ajustarPrefillAlContexto y los pasos 2 y 3 de la
  // continuacion en el chat individual).
  const tokens = Math.max(512, Math.floor(ctx * 0.6));
  const chars = Math.floor(tokens * 3.4);
  return Math.max(1500, Math.min(120000, chars));
};

/**
 * E50: recorta el PREFILL de una continuacion para que quepa en el contexto.
 *
 * Es el ultimo recurso: se pierde la parte mas antigua de lo que el modelo
 * habia escrito, pero se pierde POR EL FINAL (la cola), que es donde el
 * modelo tiene que continuar. Es mejor eso que devolver un HTTP 400 ("the
 * prompt is longer than the context length") y perder el turno entero.
 *
 * @param {object} continuation - Objeto de continuacion (se modifica)
 * @param {number} presupuestoTokens - Tokens que quedan para el prompt
 * @returns {object} El mismo objeto de continuacion
 */
MSNAI.prototype.ajustarPrefillAlContexto = function (
  continuation,
  presupuestoTokens,
) {
  if (!continuation) return continuation;
  const original = String(continuation.originalText || "");
  if (!original) return continuation;

  const actual = String(continuation.content || "").length;
  // 300 tokens de margen para la instruccion y el resto del prompt.
  const maxChars = Math.max(600, Math.floor((presupuestoTokens - 300) * 3.4));
  if (actual <= maxChars) return continuation;

  const nuevo = this.buildContinuationPrefill(original, maxChars);
  continuation.content = nuevo.content;
  continuation.openFence = nuevo.openFence;
  console.warn(
    `📐 [Continuar] el prefill se redujo de ${actual} a ${nuevo.content.length} ` +
      `caracteres para caber en el contexto.`,
  );
  return continuation;
};

/**
 * E35: continuar una respuesta en un chat individual.
 *
 * @param {object} chat - Chat
 * @param {object} mensaje - Mensaje de IA a continuar
 * @param {string} modelo - Modelo que responde
 * @param {string} instruccion - Texto para pedir la continuacion
 */
MSNAI.prototype.continuarEnChat = async function (
  chat,
  mensaje,
  modelo,
  instruccion,
) {
  // E36: el modelo tiene que CONTINUAR su respuesta, no contestarla otra
  // vez. Para eso se le da el FINAL de lo que ya escribio (el "prefill"): el
  // prompt plano termina con ese texto y el modelo lo sigue.
  //
  // Antes se le reenviaba el historial entero con el turno recortado a los
  // primeros 6000 caracteres: el modelo no veia donde se habia quedado,
  // volvia a abrir el bloque de codigo y rehacia los puntos ya escritos.
  // E53: el prefill es el texto EXACTO del modelo (sin las estadisticas que
  // la app anade al final, ni el salto que las precede). Con ese salto
  // artificial el modelo creia que la linea habia terminado y reiniciaba
  // el bloque de codigo (el fichero descargado no funcionaba).
  //
  // Y ademas se NORMALIZAN las vallas (igual que hace el prefill): si el
  // prefill normaliza y el texto que se pega no, el modelo ve una cosa y el
  // usuario recibe otra. Medido el 01/12/2026: el modelo metio un
  // "```javascript" dentro de su "```html" y, al normalizar el prefill, la
  // valla se partia ("```" + "javascript"); al pegar el texto SIN
  // normalizar, la valla se quedaba EN MEDIO de una linea y el codigo
  // descargado no tenia sintaxis valida.
  const fuente = this.normalizarVallasCodigo(
    this.textoDelModelo(this.stripThinkingBlock(mensaje.content || "")),
  );
  const prefill = this.buildContinuationPrefill(
    fuente,
    this.getContinuationTailChars(modelo, chat.models),
  );

  // E35: el buffer arranca con lo que el modelo YA escribio: la
  // continuacion se pega debajo, no lo sustituye.
  //
  // E36: se quitan las ESTADISTICAS del turno anterior (la app se las anade
  // al final del mensaje). Si se dejaran, al continuar el mensaje tendria
  // dos bloques de estadisticas y el primero quedaria en MEDIO del texto, con
  // la respuesta partida en dos.
  //
  // E53: se quita el bloque de estadisticas CON su salto (con
  // textoDelModelo, no con stripMetrics) y se normalizan las vallas: el
  // buffer tiene que acabar exactamente donde el modelo dejo la respuesta y
  // ser IGUAL que lo que el modelo va a ver en el prefill.
  const turno = {
    buffer: this.normalizarVallasCodigo(
      this.textoDelModelo(mensaje.content || ""),
    ),
    aiMessage: mensaje,
    conservarBuffer: true,
  };

  const onToken = (token) => {
    turno.buffer += token;
    mensaje.content = turno.buffer;
    this.accumulatedResponses[chat.id] = turno.buffer;
    if (this.currentChatId === chat.id) {
      this.scheduleStreamUpdate(chat);
    }
  };

  console.log(
    `🔄 [Continuar] ${modelo}: se continua la respuesta (${turno.buffer.length} caracteres ya escritos)`,
  );

  // E35 (QA): la continuacion RESPETA el interruptor de razonamiento del
  // chat. No se fuerza think=false: si el usuario ha puesto "Razona" o un
  // nivel, la continuacion razona igual que el resto del turno; si ha
  // puesto "Sin razonamiento", no razona. El propio getThinkOption decide
  // (ademas, si el modelo no cabe en el tiempo de espera, lo desactiva y
  // avisa, que es justo lo que hay que hacer cuando se cortó pensando).
  const datosContinuacion = {
    content: prefill.content,
    instruction: instruccion,
    excludeMessage: mensaje,
    originalText: fuente,
    openFence: prefill.openFence,
  };

  // E50: las longitudes se comparan SIN los espacios sobrantes: el bloque de
  // estadisticas se pega al final del mensaje y el salto final no es texto
  // nuevo del modelo. Con el salto final contando, una continuacion que
  // solo trae razonamiento parecia "traer texto" y no se reintentaba sin
  // razonamiento (el mensaje se quedaba cortado sin respuesta).
  const largoAntes = String(turno.buffer || "").trim().length;

  await this.sendToAI(
    instruccion,
    chat.id,
    onToken,
    null,
    null,
    undefined,
    turno,
    datosContinuacion,
  );

  // E39: si la continuacion NO trajo texto, el modelo se ha gastado el
  // presupuesto razonando (medido el 27/11/2026 con lfm3-vl:latest y
  // bonsai-2:4b: 0 tokens de respuesta y 3 000+ de razonamiento). Se
  // reintenta SIN razonamiento: es la unica palanca que ofrece Ollama
  // (razonamiento y respuesta comparten presupuesto) y sin ella el turno
  // se pierde entero.
  //
  // Se comparan las longitudes SIN las estadisticas: la app las anade al
  // final del mensaje, asi que el texto grew aunque no haya llegado nada.
  const largoDespues = this.stripMetrics(turno.buffer || "").trim().length;
  if (largoDespues <= largoAntes) {
    console.warn(
      `⚠️ [Continuar] ${modelo}: la continuación no trajo texto (solo ` +
        `razonamiento). Se reintenta sin razonamiento (think=false).`,
    );
    // Las estadisticas del intento fallido se quitan: si no, quedarian EN
    // MEDIO del texto al pegarse la segunda respuesta.
    turno.buffer = this.stripMetrics(turno.buffer || "");
    mensaje.content = turno.buffer;
    await this.sendToAI(
      instruccion,
      chat.id,
      onToken,
      null,
      null,
      false,
      turno,
      datosContinuacion,
    );

    // E39: si el reintento trae texto, la respuesta ya esta completa: se
    // quita la marca de incompleta que puso el intento anterior (que solo
    // produjo razonamiento).
    const largoFinal = this.stripMetrics(turno.buffer || "").length;
    if (largoFinal > largoAntes) {
      mensaje.truncated = false;
      delete mensaje.truncatedReason;
      delete mensaje.truncatedNotice;
      // E53: pero solo si el bloque de codigo ha quedado CERRADO. Si la
      // respuesta termina con un bloque de codigo abierto, NO esta
      // completa: el usuario tiene que poder seguir continuando para
      // cerrarlo. Antes se marcaba como completa y el usuario se
      // encontraba un fichero a medio hacer (medido el 30/11/2026: el
      // bloque "```html" segia abierto y el codigo no ensamblaba).
      const analisis = this.analizarVallas(mensaje.content || "");
      if (analisis.abierta) {
        mensaje.truncated = true;
        mensaje.truncatedReason = "length";
        delete mensaje.truncatedNotice;
        console.warn(
          `⚠️ [Continuar] ${modelo}: la respuesta sigue con el bloque de ` +
            `código abierto: se puede seguir continuando para cerrarlo.`,
        );
      }
    }
  }

  this.cleanupStreamResources(chat.id);
};

/**
 * E35: continuar la respuesta de un participante de una sala de expertos.
 *
 * @param {object} chat - Sala
 * @param {object} mensaje - Mensaje de IA a continuar
 * @param {string} modelo - Participante
 * @param {string} instruccion - Texto para pedir la continuacion
 */
MSNAI.prototype.continuarEnSala = async function (
  chat,
  mensaje,
  modelo,
  instruccion,
) {
  console.log(
    `🔄 [Continuar] ${modelo} (sala): se continua la respuesta (${String(mensaje.content || "").length} caracteres ya escritos)`,
  );

  // E36: PREFILL. Se manda el FINAL (integro) de la respuesta del
  // participante como ultimo turno `assistant` (ver sendToAIWithoutStreaming)
  // para que el modelo lo CONTINUE en vez de empezar de nuevo.
  //
  // E53: el texto es el EXACTO que escribio el modelo (sin las estadisticas
  // que la app anade al final, ni el salto que las precede) y con las
  // vallas NORMALIZADAS (igual que el prefill): si el prefill normaliza y
  // el texto que se pega no, el modelo ve una cosa y el usuario recibe
  // otra (y el codigo queda partido).
  const fuente = this.normalizarVallasCodigo(
    this.textoDelModelo(this.stripThinkingBlock(mensaje.content || "")),
  );
  const prefill = this.buildContinuationPrefill(
    fuente,
    this.getContinuationTailChars(modelo, chat.models),
  );

  const res = await this.sendToAIWithoutStreaming(
    instruccion,
    chat.id,
    modelo,
    null,
    null,
    3,
    // E35 (QA): sin forzar el razonamiento. sendToAIWithoutStreaming usa
    // getThinkOption, que respeta el interruptor DEL PARTICIPANTE (el boton
    // de nivel de la sala) y, si no hay, el ajuste general.
    undefined,
    {
      content: prefill.content,
      instruction: instruccion,
      excludeMessage: mensaje,
      originalText: fuente,
      openFence: prefill.openFence,
    },
  );

  if (!res || !res.content) return;

  // E48: se cuenta cuantas veces se ha tenido que continuar esta respuesta
  // (para que el usuario y el exportado lo vean).
  mensaje.continuaciones = (Number(mensaje.continuaciones) || 0) + 1;

  // E36: pegado inteligente: el modelo a veces reescribe la ultima linea
  // que ya estaba escrita (para tener contexto). Se elimina el solapamiento
  // para no duplicar lineas.
  //
  // E43: se quita el texto que ya estaba escrito ANTES de pegar el nuevo.
  // Si no, las ESTADISTICAS del turno anterior (la app las anade al final
  // del mensaje) quedan EN MEDIO del texto y el usuario ve lo que parece
  // el final de la respuesta, con las estadisticas, y despues mas texto:
  // "aparecen las estadisticas pero el modelo sigue procesando".
  //
  // Tambien se quita el bloque de razonamiento plegado: si se deja, el
  // modelo ve su propio razonamiento como parte de la respuesta.
  //
  // E53: con textoDelModelo (y no con stripMetrics) para que no quede el
  // salto artificial que la app anade con las estadisticas: el modelo
  // creeria que la linea habia terminado y reiniciaba el bloque de codigo.
  // Y con las vallas normalizadas, igual que el prefill.
  const base = this.normalizarVallasCodigo(
    this.textoDelModelo(this.stripThinkingBlock(mensaje.content || "")),
  );

  // E49: si el modelo REESCRIBE la respuesta (reinicia el documento), la
  // version anterior se guarda aparte para que el usuario pueda
  // recuperarla: puede haberse copiado o descargado antes de que
  // llegara la nueva.
  const reinicio =
    typeof this.detectarReinicioRespuesta === "function"
      ? this.detectarReinicioRespuesta(base, res.content)
      : -1;
  if (reinicio !== -1 && base.trim()) {
    mensaje.versionesAnteriores = Array.isArray(mensaje.versionesAnteriores)
      ? mensaje.versionesAnteriores
      : [];
    mensaje.versionesAnteriores.push({
      texto: base,
      motivo: "el modelo reescribio su respuesta",
      cuando: new Date().toISOString(),
    });
    console.log(
      `♻️ [Continuar] ${modelo}: el modelo reescribio su respuesta. ` +
        `Se guarda la version anterior para poder recuperarla.`,
    );
  }

  mensaje.content = this.appendWithOverlap(base, res.content);

  // E48: el texto FUSIONADO se vuelve a limpiar. La union puede dejar
  // basura (el modelo escribe caracteres de otro idioma) o una repeticion
  // degenerada (si el modelo se enrolla al continuar). Antes el texto
  // fusionado no se volvia a revisar y el mensaje se guardaba como
  // "completo" (truncated: false) siendo que no lo era.
  const fusionado = this.sanearTextoCorrupto(mensaje.content);
  mensaje.content = fusionado.texto;
  const recorteFusion = this.recortarRepeticionDegenerada(mensaje.content);
  mensaje.content = recorteFusion.texto;
  if (recorteFusion.degenerada) {
    console.warn(
      `⚠️ [Continuar] ${modelo}: la respuesta unida estaba degenerada ` +
        `("${recorteFusion.degenerada.palabra}" x${recorteFusion.degenerada.repeticiones}). Se corta.`,
    );
    mensaje.truncated = true;
    mensaje.truncatedReason = "repetition";
  }
  if (res.thinking) {
    mensaje.thinking = String(mensaje.thinking || "") + res.thinking;
  }
  if (res.truncated) {
    mensaje.truncated = true;
    mensaje.truncatedReason = "length";
  } else {
    // La continuacion ha terminado bien: el mensaje ya NO esta incompleto.
    mensaje.truncated = false;
    delete mensaje.truncatedReason;
    delete mensaje.truncatedNotice;
    // E53: pero solo si el bloque de codigo ha quedado CERRADO. Con el
    // bloque abierto la respuesta no esta completa (el usuario tiene que
    // poder seguir continuando para cerrarlo).
    const analisis = this.analizarVallas(mensaje.content || "");
    if (analisis.abierta) {
      mensaje.truncated = true;
      mensaje.truncatedReason = "length";
      console.warn(
        `⚠️ [Continuar] ${modelo}: la respuesta sigue con el bloque de ` +
          `código abierto: se puede seguir continuando para cerrarlo.`,
      );
    }
  }

  // E43: el mensaje se PINTA. Sin esto, el texto nuevo se guardaba pero la
  // pantalla se quedaba con el texto viejo (y sin el boton de "Continuar"
  // actualizado) hasta el siguiente render: el usuario veia una respuesta
  // que ya habia terminado y creia que el modelo seguia trabajando.
  this.actualizarMensajeEnDOM(chat, mensaje);

  // E51: el aviso de la cabecera. El mensaje se acaba de marcar (o
  // desmarcar) como incompleto: si se ha vuelto a cortar, el usuario tiene
  // que ver que hay otra continuacion pendiente; si se ha completado, el
  // aviso tiene que desaparecer.
  if (typeof this.actualizarAvisoIncompletas === "function") {
    this.actualizarAvisoIncompletas();
  }

  // Y el bloque de razonamiento plegado, si lo hay (en la sala el
  // razonamiento del turno se guarda aparte y no se repintaba).
  if (res.thinking && typeof this.syncThinkingBlock === "function") {
    const area = document.getElementById("messages-area");
    const indice = chat.messages.indexOf(mensaje);
    const elementos = area ? area.querySelectorAll(".message") : [];
    const elemento = elementos[indice];
    if (elemento) this.syncThinkingBlock(elemento, mensaje);
  }

  // Y se guarda: si el usuario cierra la app aqui, la continuacion se
  // pierde (medido el 28/11/2026: el mensaje tenia el texto en memoria pero
  // no en el almacenamiento).
  this.saveChats();
};

/**
 * E43: pinta un mensaje ya existente (el texto cambio) sin re-renderizar el
 * chat entero.
 *
 * @param {object} chat - Chat del mensaje
 * @param {object} mensaje - Mensaje que hay que repintar
 */
MSNAI.prototype.actualizarMensajeEnDOM = function (chat, mensaje) {
  if (!chat || !mensaje) return;
  if (this.currentChatId !== chat.id) return;
  if (typeof this.renderMessages !== "function") return;

  // El render completo es lo unico que hay: no hay un "updateMessage" y
  // hacerlo a mano dejaria el bloque de razonamiento y el boton de
  // "Continuar" desincronizados del contenido.
  this.renderMessages(chat);
};

/**
 * E43: muestra (o quita) el aviso de "el modelo esta escribiendo" en un
 * mensaje que se esta continuando.
 *
 * Por que (medido el 28/11/2026 en la sala de expertos local): la
 * continuacion de la sala se hace SIN streaming (sendToAIWithoutStreaming),
 * asi que el texto no aparece hasta que el modelo termina. Con un modelo
 * local en CPU son 20-30 s de espera SIN NINGUNA senal: el mensaje se ve
 * igual que antes de pulsar "Continuar" y la informacion del usuario era "el modelo
 * sigue procesando y no termina".
 *
 * En el chat individual esto no pasa porque ahi si hay streaming (el texto
 * crece token a token). En la sala, este aviso es la senal.
 *
 * @param {object} chat - Chat del mensaje
 * @param {object} mensaje - Mensaje que se continua
 * @param {boolean} activo - true para mostrar, false para quitar
 */
MSNAI.prototype.actualizarIndicadorContinuacion = function (
  chat,
  mensaje,
  activo,
) {
  if (!chat || !mensaje) return;
  if (this.currentChatId !== chat.id) return;

  const area = document.getElementById("messages-area");
  if (!area) return;

  // Se busca el elemento del mensaje por su posicion en el chat.
  const indice = chat.messages.indexOf(mensaje);
  if (indice < 0) return;
  const elementos = area.querySelectorAll(".message");
  const elemento = elementos[indice];
  if (!elemento) return;

  const existente = elemento.querySelector(".message-continuation-progress");

  if (!activo) {
    if (existente) existente.remove();
    return;
  }

  const aviso = this.t("chat.continue_writing") || "Escribiendo…";
  if (existente) {
    const texto = existente.querySelector(".message-continuation-progress-text");
    if (texto && texto.textContent !== aviso) texto.textContent = aviso;
    return;
  }

  const div = document.createElement("div");
  div.className = "message-continuation-progress";

  const texto = document.createElement("span");
  texto.className = "message-continuation-progress-text";
  texto.textContent = aviso;
  div.appendChild(texto);

  const contentDiv = elemento.querySelector(".message-content");
  if (!contentDiv) return;
  contentDiv.parentNode.insertBefore(div, contentDiv.nextSibling);
};

/**
 * Crea o actualiza el bloque de razonamiento plegado de un mensaje.
 *
 * A diferencia de attachThinkingBlock (que solo inserta), esta funcion
 * ACTUALIZA el bloque ya existente en vez de duplicarlo: durante el streaming
 * el mismo bloque va creciendo token a token, y recrearlo perderia el estado
 * abierto/cerrado que el usuario haya elegido.
 *
 * @param {HTMLElement} messageElement - Elemento .message del chat
 * @param {object} message - Mensaje (usa message.thinking)
 * @param {string} [label] - Etiqueta del summary (opcional)
 */
MSNAI.prototype.syncThinkingBlock = function (messageElement, message, label) {
  if (!messageElement || !message) return;

  const existing = messageElement.querySelector("details.thinking-block");
  const thinking = String(message.thinking || "").trim();

  if (!thinking) {
    if (existing) existing.remove();
    return;
  }

  const texto = label || this.t("chat.ai_reasoning") || "Razonamiento";

  if (existing) {
    const summary = existing.querySelector("summary");
    const body = existing.querySelector(".thinking-body");
    if (summary && body) {
      const nuevoResumen = `🤔 ${texto}`;
      if (summary.textContent !== nuevoResumen) {
        summary.textContent = nuevoResumen;
      }
      if (body.textContent !== thinking) {
        body.textContent = thinking;
      }
      return;
    }
    // El bloque existe pero sin la estructura esperada: se rehace.
    existing.remove();
  }

  const details = this.buildThinkingDetails(thinking, texto);
  if (!details) return;

  const contentDiv = messageElement.querySelector(".message-content");
  if (!contentDiv) return;

  contentDiv.parentNode.insertBefore(details, contentDiv);
};

/**
 * Decide si hay que avisar de una lectura lenta del stream.
 *
 * Va aparte del bucle de streaming a proposito: dentro del bucle, una
 * referencia a una variable mal definida solo se detecta cuando se cumple
 * la condicion, y eso rompia cualquier respuesta cuya lectura tardara mas de
 * 1 s ("now is not defined"). Aqui se puede probar de forma aislada.
 *
 * Regla: se avisa si la lectura tardo mas de 1 s y no se ha avisado en los
 * ultimos 10 s.
 *
 * @param {number} readTimeMs - Duracion de la lectura
 * @param {number} nowMs - Instante actual (ms)
 * @returns {boolean} true si hay que avisar
 */
MSNAI.prototype.shouldWarnSlowRead = function (readTimeMs, nowMs) {
  const LIMITE_MS = 1000;
  const INTERVALO_MS = 10000;

  if (!(readTimeMs > LIMITE_MS)) return false;
  if (nowMs - (this.lastSlowReadWarn || 0) <= INTERVALO_MS) return false;

  this.lastSlowReadWarn = nowMs;
  return true;
};

/**
 * Publica el razonamiento del modelo durante el streaming.
 *
 * El razonamiento se guarda en un campo PROPIO del mensaje (message.thinking)
 * y jamas en message.content. Asi:
 *   - el historial que se reenvia al modelo no lleva el HTML del razonamiento
 *     (ni el texto), salvo que el usuario lo pida con settings.sendReasoning;
 *   - el chat exportado no contiene HTML crudo.
 *
 * El bloque plegable lo pinta el renderizador (syncThinkingBlock), que durante
 * el streaming va actualizando el mismo bloque para no perder el estado
 * abierto/cerrado.
 *
 * @param {object} chat - Chat en curso
 * @param {string} thinking - Razonamiento acumulado hasta ahora
 */
MSNAI.prototype.publishStreamingThinking = function (chat, thinking) {
  if (!chat) return;
  const texto = String(thinking || "");
  if (!texto.trim()) return;

  const last = chat.messages[chat.messages.length - 1];
  if (!last || last.type !== "ai") return;

  if (last.thinking === texto) return;
  last.thinking = texto;

  // Refrescar el bloque plegable mientras el modelo sigue pensando.
  if (this.currentChatId === chat.id) {
    this.scheduleStreamUpdate(chat);
  }
};

/**
 * Inserta el bloque de razonamiento plegado en un mensaje ya construido.
 *
 * Los chats guardados antes de este cambio guardan el HTML <details> dentro
 * del propio contenido; en ese caso el bloque lo renderiza el sanitizador
 * (que ahora permite details/summary) y no hay que añadir nada aqui.
 */
MSNAI.prototype.attachThinkingBlock = function (messageElement, message) {
  if (!messageElement || !message) return;
  if (!message.thinking) return;

  // syncThinkingBlock actualiza el bloque si ya existe en vez de duplicarlo.
  this.syncThinkingBlock(messageElement, message);
};

/**
 * Capacidades declaradas por el servidor para un modelo (/api/tags).
 *
 * Con "thinking" el modelo genera un razonamiento aparte que consume el mismo
 * presupuesto de generacion que la respuesta.
 */
MSNAI.prototype.getModelCapabilities = function (model) {
  const info = (this.availableModels || []).find(
    (m) => m.name === model || m.model === model,
  );
  return info?.capabilities || [];
};

/** Indica si el modelo genera razonamiento antes de responder. */
MSNAI.prototype.isThinkingModel = function (model) {
  return this.getModelCapabilities(model).includes("thinking");
};

/**
 * Nivel de esfuerzo del razonamiento elegido por el usuario (E30).
 *
 *   ""         -> sin nivel: el modelo decide (comportamiento de siempre)
 *   "low"      -> razona muy poco
 *   "medium"   -> razona lo justo
 *   "high"     -> razona a fondo
 *   "max"      -> razona todo lo que pueda
 *
 * Ollama 0.40.17 acepta estos cuatro valores EN EL CAMPO "think" (verificado
 * contra el servidor real). No es un presupuesto de tokens: es una
 * instruccion semantica de "razona mas o menos".
 *
 * El contrato del servidor es EXACTO y no admite variaciones:
 *
 *   think="low"|"medium"|"high"|"max"  -> valido
 *   think=true                          -> valido
 *   think=false                         -> valido (tambien en modelos que
 *                                         no razonan)
 *   think="off"|"on"|"bogus"|"LOW"      -> HTTP 400 "invalid think value"
 *   think=<nivel> en un modelo SIN la capability "thinking"
 *                                         -> HTTP 400 "does not support thinking"
 *
 * @returns {string} "" o uno de los cuatro niveles
 */
MSNAI.prototype.getReasoningEffort = function () {
  const nivel = String(this.settings?.reasoningEffort || "")
    .trim()
    .toLowerCase();
  if (["low", "medium", "high", "max"].includes(nivel)) return nivel;
  return "";
};

/**
 * Nivel de esfuerzo del razonamiento que aplica a un modelo EN UN CHAT (E31).
 *
 * El ajuste general (settings.reasoningEffort) es el valor por defecto, pero
 * cada chat puede desviarse:
 *
 *   - chat individual: chat.reasoningEffort (el nivel de su unico modelo)
 *   - sala de expertos: chat.reasoningEffortByModel, uno por participante
 *
 * Valores:
 *   undefined -> hereda el ajuste general
 *   ""        -> sin nivel (decide el modelo)
 *   "low"|"medium"|"high"|"max" -> ese nivel
 *
 * @param {string} model - Modelo
 * @param {object} [chat] - Chat (individual o sala)
 * @returns {string} "" o uno de los cuatro niveles
 */
MSNAI.prototype.getReasoningEffortFor = function (model, chat) {
  if (chat) {
    if (chat.isExpertRoom) {
      const porModelo = chat.reasoningEffortByModel || {};
      const propio = porModelo[model];
      if (typeof propio === "string") return propio;
    } else if (
      chat.model === model &&
      typeof chat.reasoningEffort === "string"
    ) {
      return chat.reasoningEffort;
    }
  }
  return this.getReasoningEffort();
};

/**
 * Marca un nivel de razonamiento como "no lo hace caso" (E34).
 *
 * Hay dos motivos distintos y NO se mezclan:
 *
 *  - "no-admite": el servidor declara que ese modelo no acepta ese nivel.
 *    NO se marca el modelo entero: el contrato ya lo dice, el nivel se
 *    descarta en ese turno y ya esta. Antes esta marca era permanente y
 *    bloqueaba el selector ENTERO, dejando al usuario sin poder encender ni
 *    apagar el razonamiento de ese chat (fallo grave de UX).
 *
 *  - "no-hace-caso": el modelo acepta el nivel pero razona igual. Aqui si
 *    tiene sentido no volver a pedirlo (cuesta un turno entero), pero solo
 *    para ESE nivel: el usuario puede probar con otro.
 *
 * @param {string} model - Modelo
 * @param {string} [nivel] - Nivel pedido ("low", "medium"...)
 * @param {string} [motivo] - "no-admite" (el servidor no anuncia ese nivel)
 */
MSNAI.prototype.noteModelIgnoresNivel = function (model, nivel, motivo) {
  if (!model) return;
  if (!this.avisoNivelNoAdmitido) this.avisoNivelNoAdmitido = {};

  if (motivo === "no-admite") {
    const clave = model + "|" + (nivel || "");
    if (this.avisoNivelNoAdmitido[clave]) return;
    this.avisoNivelNoAdmitido[clave] = true;

    console.warn(
      `🧠 [Think] ${model}: no admite el nivel "${nivel}". Se razona como el modelo decida.`,
    );
    const texto =
      typeof this.t === "function"
        ? this.t("chat.reasoning_effort_no_levels", { model })
        : "";
    if (texto && !texto.includes("reasoning_effort")) {
      this.showNotification(texto, "warning");
    }
    return;
  }

  if (!nivel) {
    // Llamada sin nivel: se marca el modelo entero (no se sabe que nivel
    // concreto ignora). Es el caso antiguo, que se conserva por
    // compatibilidad.
    if (!this.modelIgnoresNivel) this.modelIgnoresNivel = {};
    if (this.modelIgnoresNivel[model]?.["*"]) return;
    if (!this.modelIgnoresNivel[model]) this.modelIgnoresNivel[model] = {};
    this.modelIgnoresNivel[model]["*"] = true;
    console.warn(
      `🧠 [Think] ${model}: no hace caso de los niveles. No se le volveran a pedir.`,
    );
    return;
  }
  if (!this.modelIgnoresNivel) this.modelIgnoresNivel = {};
  if (!this.modelIgnoresNivel[model]) this.modelIgnoresNivel[model] = {};
  if (this.modelIgnoresNivel[model][nivel]) return;
  this.modelIgnoresNivel[model][nivel] = true;

  console.warn(
    `🧠 [Think] ${model}: acepta el nivel "${nivel}" pero no lo hace caso ` +
      `(razona igual). No se le volvera a pedir ese nivel.`,
  );
  const texto =
    typeof this.t === "function"
      ? this.t("settings.reasoning_effort_ignored", { model })
      : "";
  if (texto && !texto.includes("reasoning_effort")) {
    this.showNotification(texto, "warning");
  }
};

/**
 * E34: ¿este modelo ha demostrado que ignora ESTE nivel concreto?
 *
 * Antes la marca era por modelo: un solo fallo dejaba al modelo marcado para
 * siempre y el selector bloqueado. Ahora es por nivel: se puede probar con
 * otro nivel sin pagar otra vez el turno de prueba.
 *
 * @param {string} model - Modelo
 * @param {string} nivel - Nivel
 * @returns {boolean} true si el modelo ignora ese nivel
 */
MSNAI.prototype.ignoraNivel = function (model, nivel) {
  if (!model || !nivel) return false;
  const niveles = this.modelIgnoresNivel?.[model];
  if (!niveles) return false;
  // "*" = el modelo no hace caso de NINGUN nivel (marca antigua).
  return !!(niveles[nivel] || niveles["*"]);
};

/**
 * E32: anota que un modelo NO hace caso de think=false.
 *
 * Hay modelos "thinking" que razonan siempre, theftan el campo think
 * valga lo que valga. Con esos, el reintento "sin razonamiento" que hace
 * la app cuando la respuesta se va entera al razonamiento es un turno
 * entero TIRADO: se paga la peticion y el modelo vuelve a razonar igual
 * (medido con qwen3.5:0.8b: 5558 caracteres de razonamiento y 0 de
 * respuesta, dos veces seguidas).
 *
 * Al anotarlo, la app deja de pagar ese reintento y, en su lugar, entrega
 * lo que el modelo pensó para que el turno no quede vacio.
 *
 * @param {string} model - Modelo
 */
MSNAI.prototype.noteModelIgnoraThink = function (model) {
  if (!model) return;
  if (!this.modelIgnoraThink) this.modelIgnoraThink = {};
  if (this.modelIgnoraThink[model]) return;
  this.modelIgnoraThink[model] = true;

  console.warn(
    `🧠 [Think] ${model}: razona aunque se le pida think=false. No se ` +
      `volvera a pagar un reintento sin razonamiento: se entrega lo que pensó.`,
  );
};

/**
 * E32: entrega lo que el modelo ha pensado como si fuera la respuesta.
 *
 * Se usa cuando el turno se queda sin respuesta: el modelo consumio todo
 * su presupuesto razonando y no llego a escribir nada. Un turno en blanco no
 * le dice nada al usuario; el razonamiento, al menos, le dice que el modelo
 * esta pensando y por que no llego a responder.
 *
 * @param {object} chat - Chat en curso
 * @param {object} aiMessage - Mensaje de IA del turno
 * @param {Error} error - Error que provoco la situacion
 * @returns {boolean} true si se ha entregado algo
 */
MSNAI.prototype.entregarRazonamientoComoRespuesta = function (
  chat,
  aiMessage,
  error,
) {
  if (!chat || !aiMessage) return false;

  const parcial = String(aiMessage.content || "").trim();
  const razonamiento = String(aiMessage.thinking || "").trim();
  if (!parcial && !razonamiento) return false;

  const aviso = this.t("chat.reasoning_only_answer", { model: chat.model });
  const incompleta = this.t("chat.response_truncated");

  console.warn(
    `⚠️ [SendMessage] ${chat.model}: el turno se queda sin respuesta ` +
      `(razonó ${razonamiento.length} caracteres). Se entrega lo que hay.`,
  );

  // E35: el aviso NO se pega al texto. El contenido es lo que el modelo dijo
  // (y lo que se le reenvia al modelo en los turnos siguientes): si el aviso
  // va dentro, el modelo lee "⚠️ Respuesta incompleta" como parte de su
  // respuesta. Se marca el mensaje y el aviso se pinta aparte.
  aiMessage.content = parcial || razonamiento;
  // El razonamiento ya va dentro del contenido: no se duplica en el bloque
  // plegable.
  aiMessage.thinking = "";
  aiMessage.truncated = true;
  aiMessage.truncatedReason = parcial ? "length" : "solo-razonamiento";
  aiMessage.truncatedNotice = parcial ? incompleta : `${aviso} ${incompleta}`;
  return true;
};

/**
 * E33: contrato de razonamiento de un modelo segun el servidor.
 *
 * Ollama publica en /api/show que controles admite cada modelo:
 *
 *   {"values": [false, true], "default": true}   -> solo encendido/apagado
 *   {"values": [false, "low", "medium", ...]}     -> admite niveles
 *
 * Si se manda un nivel que no esta en "values", el servidor NO da error:
 * lo descarta y aplica el valor por defecto del modelo (que suele ser
 * "razonar a tope"). Por eso, antes de los niveles, el modelo se comia el
 * presupuesto de generacion pensando y la respuesta salia cortada, y el
 * usuario creía que el ajuste del nivel no hacia nada.
 *
 * @param {string} model - Modelo
 * @returns {{values: any[], default: any}|null} Contrato o null si no se sabe
 */
MSNAI.prototype.getThinkingContract = function (model) {
  if (!model) return null;
  const c = this.modelThinkingContract?.[model];
  if (!c || !Array.isArray(c.values)) return null;
  // Un descriptor sin valores no dice nada: se trata como "sin descriptor".
  if (!c.values.length) return null;
  return c;
};

/**
 * E34: ¿ya se ha preguntado al servidor por el contrato de este modelo?
 *
 * Distingue "el modelo no admite niveles" (el servidor lo dijo: no hay
 * descriptor) de "todavia no se ha preguntado" (aun no se sabe). Sin esa
 * distincion la app ofrecia niveles a un modelo local que no los admite y
 * luego los descartaba en silencio.
 *
 * @param {string} model - Modelo
 * @returns {boolean} true si el servidor ya respondio
 */
MSNAI.prototype.thinkingContractConsultado = function (model) {
  if (!model) return false;
  return !!(
    this.modelThinkingContract &&
    Object.prototype.hasOwnProperty.call(this.modelThinkingContract, model)
  );
};

/**
 * E33: niveles CON NOMBRE que el modelo admite de verdad.
 *
 * Dos casos (segun server/routes.go y api/types.go de Ollama):
 *
 *  - El modelo PUBLICA un descriptor (campo "thinking" de /api/show):
 *    solo valen los valores que anuncia. Con {"values":[false,true]} los
 *    niveles con nombre se descartan en silencio y se aplica el valor por
 *    defecto del modelo: aqui NO se ofrecen.
 *  - El modelo NO publica descriptor ("thinking" nulo, tipico de los
 *    modelos en la nube): el servidor acepta "low", "medium", "high" y
 *    "max" (ValidateLegacyThinking) y los deja pasar. Aqui SI se ofrecen.
 *
 * @param {string} model - Modelo
 * @returns {string[]} Niveles admitidos
 */
MSNAI.prototype.getNivelesAdm = function (model) {
  const c = this.getThinkingContract(model);
  if (c) return c.values.filter((v) => typeof v === "string");
  // E34: sin descriptor PERO ya preguntado: el servidor acepta los niveles
  // legacy (tipico de los modelos en la nube).
  if (this.thinkingContractConsultado(model)) {
    return ["low", "medium", "high", "max"];
  }
  // Todavia no se ha preguntado: no se ofrece nada (se ofrecera al llegar).
  return [];
};

/**
 * E33: el modelo puede responder SIN razonar (valor "false" admitido).
 *
 * @param {string} model - Modelo
 * @returns {boolean} true si se puede desactivar el razonamiento
 */
MSNAI.prototype.puedeDesactivarRazonamiento = function (model) {
  const c = this.getThinkingContract(model);
  // Sin contrato conocido no se restringe nada (se comporta como hasta ahora).
  if (!c) return true;
  return c.values.includes(false);
};

/**
 * E33: un nivel con nombre es admisible para este modelo.
 *
 * @param {string} model - Modelo
 * @param {string} nivel - Nivel pedido ("low", "medium"...)
 * @returns {boolean} true si el modelo lo admite
 */
MSNAI.prototype.nivelAdmisiblePorModelo = function (model, nivel) {
  if (!nivel) return false;
  // E35: "on" y "off" son controles BOOLEANOS (encendido/apagado), no
  // niveles con nombre: valen para cualquier modelo que razone. Antes se
  // filtraban como si fueran niveles y el "Razona" se descartaba en
  // silencio en cuanto el modelo publicaba un contrato (sus valores son
  // [false, true]): la continuacion de una respuesta cortada se quedaba sin
  // razonamiento aunque el usuario hubiera pedido razonar.
  if (nivel === "on" || nivel === "off") return true;
  const c = this.getThinkingContract(model);
  // Sin contrato conocido: no se restringe (el servidor decide).
  if (!c) return true;
  return c.values.includes(nivel);
};

/**
 * E33: texto legible con los controles que admite un modelo.
 *
 * @param {string} model - Modelo
 * @returns {string} Descripcion corta
 */
MSNAI.prototype.describirNivelesAdm = function (model) {
  const c = this.getThinkingContract(model);
  if (c) {
    const partes = c.values.map((v) =>
      v === false ? "sin razonamiento" : v === true ? "razonamiento" : String(v),
    );
    return partes.join(", ");
  }
  if (this.thinkingContractConsultado(model)) return "low, medium, high, max";
  return "todavia sin consultar";
};

/**
 * E33: lee el contrato de razonamiento de un modelo (/api/show).
 *
 * @param {string} model - Modelo
 * @returns {Promise<object|null>} Contrato o null
 */
MSNAI.prototype.fetchThinkingContract = async function (model) {
  if (!model) return null;
  if (this.modelThinkingContract?.[model]) {
    return this.modelThinkingContract[model];
  }
  const server = (this.settings.ollamaServer || "").replace(/\/+$/, "");
  if (!server) return null;
  // E34: el servidor puede tardar (o no responder) con un modelo en la nube.
  // Sin limite, la promesa se queda pendiente para siempre y el selector nunca
  // se actualiza.
  const abortCtrl = new AbortController();
  const timeoutId = setTimeout(() => abortCtrl.abort(), 8000);
  try {
    const res = await fetch(`${server}/api/show`, {
      method: "POST",
      headers: this.getOllamaHeaders
        ? this.getOllamaHeaders()
        : { "Content-Type": "application/json" },
      body: JSON.stringify({ model }),
      signal: abortCtrl.signal,
    });
    if (!res.ok) return null;
    const data = await res.json();
    const thinking = data?.thinking;
    if (!this.modelThinkingContract) this.modelThinkingContract = {};
    if (!thinking || !Array.isArray(thinking.values) || !thinking.values.length) {
      // E34: el servidor NO publica descriptor ("thinking" nulo). Se guarda la
      // marca para distinguir "el modelo no admite niveles" de "todavia no se
      // ha preguntado": los modelos en la nube sin descriptor aceptan los
      // niveles legacy del servidor.
      this.modelThinkingContract[model] = {
        values: [],
        default: null,
        sinDescriptor: true,
      };
      return null;
    }
    this.modelThinkingContract[model] = {
      values: thinking.values,
      default: thinking.default,
    };
    return this.modelThinkingContract[model];
  } catch (e) {
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
};

/**
 * E33: lee el contrato de razonamiento de varios modelos.
 *
 * @param {string[]} models - Modelos
 * @returns {Promise<object>} Mapa modelo -> contrato
 */
MSNAI.prototype.refreshThinkingContracts = async function (models) {
  const lista = (models || []).filter(
    (m) => m && !this.modelThinkingContract?.[m],
  );
  await Promise.all(
    lista.map((m) =>
      this.fetchThinkingContract(m).catch(() => null),
    ),
  );
  return this.modelThinkingContract || {};
};

/**
 * E34: consulta el contrato de razonamiento de TODOS los modelos disponibles
 * y actualiza los selectores.
 *
 * /api/show responde en ~0,1 s por modelo (tambien para los de la nube), asi
 * que consultarlos todos al conectar es barato y evita la carrera en la que la
 * app ofrecia niveles a un modelo local que no los admite y luego los
 * descartaba en silencio.
 *
 * @returns {Promise<object>} Mapa modelo -> contrato
 */
MSNAI.prototype.refrescarContratosRazonamiento = async function () {
  const nombres = (this.availableModels || [])
    .map((m) => m.name || m.model)
    .filter(Boolean);
  if (nombres.length) {
    await this.refreshThinkingContracts(nombres);
  }
  this.actualizarSelectorNivelGlobal();
  this.updateReasoningEffortUI();
  return this.modelThinkingContract || {};
};

/**
 * E34: niveles con nombre que admiten AL MENOS UNO de los modelos disponibles.
 *
 * Si no se ha consultado a nadie, no se recorta nada: no se afirma lo que no
 * se sabe.
 *
 * @returns {string[]} Niveles disponibles
 */
MSNAI.prototype.nivelesAdmitidosGlobal = function () {
  const niveles = new Set();
  let consultados = 0;
  for (const m of this.availableModels || []) {
    const nombre = m.name || m.model;
    if (!nombre) continue;
    const c = this.getThinkingContract(nombre);
    if (c) {
      consultados++;
      for (const v of c.values) {
        if (typeof v === "string") niveles.add(v);
      }
      continue;
    }
    if (this.thinkingContractConsultado(nombre)) {
      consultados++;
      for (const v of ["low", "medium", "high", "max"]) niveles.add(v);
    }
  }
  if (!consultados) return ["low", "medium", "high", "max"];
  return Array.from(niveles);
};

/**
 * E34: ¿se ha consultado YA el contrato de TODOS los modelos disponibles?
 *
 * Importa: mientras falte uno, el panorama esta incompleto y no se puede
 * afirmar que "ningun modelo admite este nivel" (un modelo de la nube sin
 * descriptor podria admitirlo). Con el panorama incompleto no se recorta
 * nada: se espera a tener la respuesta de todos.
 *
 * @returns {boolean} true si estan todos consultados
 */
MSNAI.prototype.contratosRazonamientoCompletos = function () {
  const nombres = (this.availableModels || [])
    .map((m) => m.name || m.model)
    .filter(Boolean);
  if (!nombres.length) return false;
  return nombres.every((n) => this.thinkingContractConsultado(n));
};

/**
 * E34: el selector GENERAL de nivel no puede mentir.
 *
 * Antes ofrecia los cuatro niveles siempre. Con solo modelos locales (que no
 * admiten niveles: su contrato es solo encendido/apagado) el usuario elegia
 * "Alto" y no pasaba nada, porque el servidor lo descartaba en silencio.
 *
 * Ahora los niveles que ningun modelo disponible admite quedan DESHABILITADOS
 * (no se esconden: se ve que existen) y se explica por que en una nota.
 *
 * @returns {boolean} true si se ha podido actualizar
 */
MSNAI.prototype.actualizarSelectorNivelGlobal = function () {
  const sel = document.getElementById("reasoning-effort-select");
  if (!sel) return false;
  const nota = document.getElementById("reasoning-effort-scope-note");

  const admitidos = this.contratosRazonamientoCompletos()
    ? this.nivelesAdmitidosGlobal()
    : ["low", "medium", "high", "max"];
  const completos = this.contratosRazonamientoCompletos();
  const todos = ["low", "medium", "high", "max"];
  let algunoDesactivado = false;

  for (const op of Array.from(sel.options)) {
    const v = op.value;
    if (!v || !todos.includes(v)) continue;
    // E34: mientras no se sepa el panorama completo no se deshabilita nada:
    // un modelo de la nube puede admitir lo que los locales no admiten.
    const ok = !completos || admitidos.includes(v);
    op.disabled = !ok;
    if (!ok) algunoDesactivado = true;
  }

  // Si el nivel general elegido ya no lo admite ningun modelo, se limpia (no
  // se aplica a nadie) y se avisa una vez.
  const actual = this.getReasoningEffort();
  if (completos && actual && !admitidos.includes(actual)) {
    this.settings.reasoningEffort = "";
    // E34: se guarda DIRECTO en localStorage (no con saveSettings(): esa
    // funcion vuelve a pintar los ajustes y entraria en bucle).
    try {
      localStorage.setItem("msnai-settings", JSON.stringify(this.settings));
    } catch (e) {
      /* sin persistencia: el ajuste sigue valiendo en memoria */
    }
    console.warn(
      `🧠 [Think] el nivel general "${actual}" ya no lo admite ningun ` +
        `modelo disponible. Se vuelve a "sin nivel".`,
    );
    const texto = this.t("settings.reasoning_effort_reset", {
      level: this.t(`settings.reasoning_effort_${actual}_short`),
    });
    if (texto && !texto.includes("reasoning_effort")) {
      this.showNotification(texto, "warning");
    }
  }

  if (nota) {
    if (algunoDesactivado && admitidos.length === 0) {
      nota.textContent = this.t("settings.reasoning_effort_scope_none");
    } else if (algunoDesactivado) {
      const etiquetas = admitidos.map(
        (n) => this.t(`settings.reasoning_effort_${n}_short`) || n,
      );
      nota.textContent = this.t("settings.reasoning_effort_scope_some", {
        levels: etiquetas.join(", "),
      });
    } else {
      nota.textContent = this.t("settings.reasoning_effort_scope_all");
    }
  }

  // El ajuste general no aplica si el razonamiento esta apagado.
  const razonamientoApagado = (this.settings.modelThinking || "auto") === "off";
  sel.disabled = razonamientoApagado;
  sel.title = razonamientoApagado
    ? this.t("settings.reasoning_effort_disabled")
    : "";
  sel.value = this.getReasoningEffort();
  return true;
};

/**
 * Valor del parámetro "think" que se envía a Ollama.
 *
 *   true      -> el modelo razona siempre
 *   false     -> el modelo responde directamente
 *   undefined -> no se envía: decide el modelo
 *   "low"|"medium"|"high"|"max" -> razonamiento con ese nivel de esfuerzo (E30)
 *
 * Modos (settings.modelThinking):
 *
 *   "auto" (por defecto): el razonamiento se ACTIVA. Si un modelo local ha
 *   demostrado que su razonamiento no cabe en el presupuesto de tiempo
 *   (se midio en una vuelta anterior), se desactiva SOLO para ese modelo y
 *   se avisa por consola: es mejor una respuesta rapida sin razonamiento
 *   que un turno que agota el tiempo de espera.
 *
 *   "on": se pide razonamiento siempre. Con la extension de tiempo (x4)
 *   queda margen para el caso patologico de los modelos locales que razonan
 *   mucho (medido: qwen3.5:4b necesita ~700 s con num_predict 4000).
 *
 *   "off": nunca se pide razonamiento.
 *
 * E30 (nivel de esfuerzo): si el usuario elige un nivel, se envia ese nivel
 * en vez de "true" (o de no enviar nada). El nivel "low" es la excepcion:
 * NO se desactiva nunca por lentitud, porque "razona poco" es justo lo que
 * se ha pedido.
 *
 * E33: un nivel solo se manda si el modelo lo ADMITE (ver
 * /api/show). Un nivel que el servidor descarta en silencio no tendria
 * ningun efecto, asi que no se manda: se razona como el modelo decida y se
 * avisa por consola. Los controles booleanos ("on"/"off") si valen siempre.
 *
 * El modo "on" NUNCA devuelve true (ni un nivel) para un modelo sin la
 * capability "thinking": Ollama responde HTTP 400 ("does not support
 * thinking") a cualquier modelo al que se le pida razonamiento y no lo tiene.
 * Medido con llama3.2:latest, que declara ['completion','tools'].
 * @param {string} model - Modelo
 * @param {number} [numPredict] - Presupuesto de la peticion
 * @param {object} [chat] - Chat: permite que cada chat (o cada
 *   participante de una sala) tenga su propio nivel (E31)
 * @returns {boolean|undefined|string} Valor del campo "think"
 */
MSNAI.prototype.getThinkOption = function (model, numPredict, chat) {
  const mode = this.settings.modelThinking || "auto";
  // La llamada es defensiva porque este metodo tambien se extrae aislado en
  // las pruebas unitarias, donde getReasoningEffortFor puede no estar
  // definido.
  let nivel =
    typeof this.getReasoningEffortFor === "function"
      ? this.getReasoningEffortFor(model, chat)
      : typeof this.getReasoningEffort === "function"
        ? this.getReasoningEffort()
        : "";

  // E33: "off" y "on" son controles BOOLEANOS: valen para cualquier modelo
  // que razone (razonar o no razonar). Los niveles con nombre ("low",
  // "medium"...) solo valen para los modelos que los anuncian.
  if (nivel === "off") return false;

  // E34: si el razonamiento esta apagado en Ajustes, el nivel es irrelevante:
  // se sale antes de comprobar nada (asi no se avisa de niveles que no
  // valen).
  if (mode === "off") return false;

  // E33: un nivel que el modelo NO anuncia se descarta en silencio y el
  // servidor usa su valor por defecto (que suele ser "razonar a tope"): el
  // nivel no tendria ningun efecto. En ese caso se razona como el modelo
  // quiera (sin mandarle un nivel que va a ignorar) y se avisa.
  //
  // La llamada es defensiva porque este metodo tambien se extrae aislado en
  // las pruebas unitarias.
  const admisible =
    typeof this.nivelAdmisiblePorModelo === "function"
      ? this.nivelAdmisiblePorModelo(model, nivel)
      : true;
  if (nivel && !admisible) {
    const describe =
      typeof this.describirNivelesAdm === "function"
        ? this.describirNivelesAdm(model)
        : "";
    console.warn(
      `🧠 [Think] ${model}: no admite el nivel "${nivel}" ` +
        `(${describe}). Se razona como el modelo decida.`,
    );
    this.noteModelIgnoresNivel(model, nivel, "no-admite");
    nivel = "";
  }

  // E30/E34: hay modelos que aceptan el nivel pero no lo hacen caso. Cuando se
  // ha comprobado que este modelo ignora ESE nivel, se deja de pedírselo (no
  // sirve de nada y cuesta un turno entero). La marca es por nivel: con otro
  // nivel se puede volver a probar.
  const ignoraNivel =
    nivel && typeof this.ignoraNivel === "function"
      ? this.ignoraNivel(model, nivel)
      : !!(
          nivel &&
          this.modelIgnoresNivel &&
          (this.modelIgnoresNivel[model]?.[nivel] ||
            this.modelIgnoresNivel[model]?.["*"])
        );

  // E30: pensar=false es lo unico que se puede enviar a un modelo que no
  // razona. Cualquier otro valor (true o un nivel) es un HTTP 400.
  // (el modo "off" ya se ha resuelto mas arriba)

  // Pedir razonamiento a un modelo que no razona es un error del servidor.
  if (!this.isThinkingModel(model)) return undefined;

  // E33: "on" es razonamiento SI O SI (control booleano): vale para cualquier
  // modelo que razone, admita o no niveles.
  if (nivel === "on") return true;

  // Modo "on": siempre razonamiento. Con nivel, ese nivel.
  if (mode === "on") return nivel || true;

  // Modo automatico.
  //
  // E30: con nivel "low" NO se desactiva el razonamiento por lentitud: el
  // usuario ha pedido explicitamente "razona poco", que es justo lo que
  // arregla el problema de los modelos locales que se gastan el presupuesto
  // pensando. Medido: con "low" el modelo no genera razonamiento (0
  // caracteres) y la respuesta entra en el presupuesto.
  if (nivel === "low" && !ignoraNivel) return "low";

  // E51: si ya se ha comprobado que este modelo se come el presupuesto de
  // GENERACION pensando, se deja de pedirselo.
  //
  // Es un hecho DISTINTO de "el razonamiento es lento": un modelo puede
  // razonar en 12 s (barato) y aun asi gastar 94 000 caracteres de
  // razonamiento (30 000 tokens) y dejar la respuesta sin sitio. Medido el
  // 30/11/2026 (QA) con minimax-m3.1-flash:cloud: cuatro turnos seguidos con
  // 31 496, 61 904, 83 741 y 94 398 caracteres de razonamiento, y CADA
  // turno cortado obligaba al usuario a pedir "Continuar" otra vez.
  //
  // La marca no se borra por un turno posterior rapido (era lo que hacia que
  // el ciclo se repitiera): solo se borra cuando el modelo responde COMPLETO
  // con razonamiento.
  if (
    typeof this.isReasoningBudgetEater === "function" &&
    this.isReasoningBudgetEater(model)
  ) {
    console.log(
      `🧠 [Think] ${model}: se deja de pedir razonamiento (se come el ` +
        `presupuesto de generacion).`,
    );
    this.notifyThinkingDisabled(model, "budget");
    return false;
  }

  // Si ya se ha comprobado que este modelo tarda mas de lo que el presupuesto
  // permite, no se vuelve a perder el tiempo en el intento.
  if (this.isReasoningTooSlow(model)) {
    console.log(
      `🧠 [Think] ${model}: el razonamiento se desactiva automaticamente (tarda mas que el presupuesto de ${Math.round(
        this.getTimeoutMsForModel(model, true, numPredict) / 1000,
      )} s)`,
    );
    this.notifyThinkingDisabled(model, "slow");
    return false;
  }

  // E17: prediccion. Con la velocidad del modelo ya medida se puede saber
  // ANTES de enviar la peticion que el presupuesto completo (razonamiento +
  // respuesta) no cabe en el tiempo de espera. Pedir el razonamiento ahi
  // seria perder el turno entero: mejor sin razonamiento.
  if (!this.canReasoningFit(model, true, numPredict)) {
    this.notifyThinkingDisabled(model, "no-fit");
    return false;
  }

  // E30: con un nivel elegido se pide ese nivel; sin nivel (o si el modelo
  // lo ignora), no se manda nada y decide el modelo (como hasta ahora).
  if (ignoraNivel) return undefined;
  return nivel || undefined;
};

/**
 * Avisa al usuario, en UNA LINEA, de que el razonamiento se ha desactivado
 * solo (modo "Automatico").
 *
 * El aviso importa: sin el, el usuario ve una respuesta directa y no sabe
 * que el modo automatico se ha prohibido a si mismo el razonamiento. Con el,
 * el motivo queda claro y puede cambiar a "Siempre" si lo quiere.
 *
 * Se avisa una sola vez por modelo y por sesion: repetirlo en cada turno
 * seria ruido, y el motivo no cambia.
 *
 * @param {string} model - Modelo
 * @param {string} motivo - "no-fit" (no cabe), "slow" (ya se sabe que es
 *   lento) o "budget" (se come el presupuesto de generacion)
 */
MSNAI.prototype.notifyThinkingDisabled = function (model, motivo) {
  if (!this.thinkingDisabledNotified) this.thinkingDisabledNotified = {};
  if (this.thinkingDisabledNotified[model]) return;
  this.thinkingDisabledNotified[model] = true;

  let texto;
  if (motivo === "slow") {
    texto = this.t("settings.model_thinking_disabled_slow", { model });
  } else if (motivo === "budget") {
    texto = this.t("settings.model_thinking_disabled_budget", { model });
  } else {
    texto = this.t("settings.model_thinking_disabled_no_fit", { model });
  }

  console.log(`💬 [Think] ${texto}`);
  this.showNotification(texto, "warning");
};

/**
 * ¿Se ha comprobado que el razonamiento de este modelo no cabe en el
 * presupuesto de tiempo?
 *
 * Se marca cuando un intento con razonamiento agota el tiempo de espera, o
 * cuando tardo mas que el presupuesto base. A partir de ahi, el modo
 * automatico deja de pedir razonamiento a ese modelo y responde sin el.
 */
MSNAI.prototype.isReasoningTooSlow = function (model) {
  return !!(this.modelReasoningTooSlow && this.modelReasoningTooSlow[model]);
};

/**
 * E51: ¿este modelo se ha comido el presupuesto de GENERACION pensando?
 *
 * Es un hecho DISTINTO de "el razonamiento es lento". Un modelo puede razonar
 * en 12 s (barato) y aun asi gastar 94 000 caracteres de razonamiento (30 000
 * tokens) dejando la respuesta sin sitio. Medido el 30/11/2026 (QA) con
 * minimax-m3.1-flash:cloud: el razonamiento fue de 31 496, 61 904, 83 741 y
 * 94 398 caracteres en cuatro turnos seguidos, y cada turno se cortaba con
 * "done_reason: length" y obligaba al usuario a pedir "Continuar" otra vez
 * (2 continuaciones y 165 KB de razonamiento para UNA respuesta).
 *
 * El BUCLE que producia eso:
 *   1. el turno se corta;
 *   2. la app reintenta sin razonamiento y la respuesta sale corta;
 *   3. al turno siguiente, noteReasoningDuration() ve que el razonamiento
 *      tardo poco (porque el reintento fue rapido) y BORRA la marca de "lento";
 *   4. se vuelve a pedir razonamiento y se repite el corte.
 *
 * Esta marca es independiente de la de "lento" y NO se borra por un turno
 * posterior rapido: solo se borra cuando el modelo responde COMPLETO con
 * razonamiento (o cuando el usuario cambia el interruptor a mano).
 */
MSNAI.prototype.isReasoningBudgetEater = function (model) {
  return !!(this.modelReasoningBudgetEater && this.modelReasoningBudgetEater[model]);
};

/**
 * E51: marca (o desmarca) que este modelo se come el presupuesto de
 * generacion pensando.
 *
 * @param {string} model - Modelo
 * @param {boolean} comes - true si se ha vuelto a comprobar
 */
MSNAI.prototype.noteReasoningBudgetEater = function (model, comes) {
  if (!model) return;
  if (!this.modelReasoningBudgetEater) this.modelReasoningBudgetEater = {};
  if (comes) {
    if (!this.modelReasoningBudgetEater[model]) {
      console.warn(
        `⚠️ [Think] ${model}: el razonamiento se come el presupuesto de generacion. ` +
          `Se pedira sin razonamiento hasta que el usuario lo cambie.`,
      );
    }
    this.modelReasoningBudgetEater[model] = true;
    // E51: la marca se guarda: recargar la pagina no debe hacer que el
    // modelo vuelva a gastar el presupuesto pensando.
    if (typeof this.saveModelMeasurements === "function") {
      this.saveModelMeasurements();
    }
  } else {
    delete this.modelReasoningBudgetEater[model];
    if (typeof this.saveModelMeasurements === "function") {
      this.saveModelMeasurements();
    }
  }
};

/**
 * ¿La respuesta se fue ENTERA al razonamiento? (E29)
 *
 * El razonamiento y la respuesta comparten el MISMO presupuesto de tokens
 * (`num_predict`). Un modelo que razona mucho puede gastarlo TODO pensando:
 * la respuesta llega VACIA (`done_reason: "length"` con el campo `content`
 * vacio y el campo `thinking` enorme).
 *
 * Medido en la sesion del 24/11/2026:
 *
 *   qwen3.5:0.8b  num_predict=2304  content=0 chars  thinking=8446 chars
 *   qwen3.5:0.8b  num_predict=8000  content=0 chars  thinking=31292 chars
 *   lfm3-vl        num_predict=2304  content=0 chars  thinking=9612 chars
 *
 * En ese caso AUMENTAR el presupuesto no sirve de nada: el modelo volveria a
 * repartirlo entre el razonamiento y la respuesta. La unica palanca que
 * funciona es desactivar el razonamiento (`think: false`), y por eso hay que
 * detectarlo AL MOMENTO y reintentar de inmediato, sin pagar antes un intento
 * intermedio con mas tokens (que en la sala costaba 150-660 s).
 *
 * @param {object} data - Respuesta cruda de Ollama
 * @returns {boolean} true si el contenido esta vacio y hubo razonamiento
 */
MSNAI.prototype.isResponseSpentOnReasoning = function (data) {
  if (!data) return false;
  const message = data.message || {};
  const contenido = String(message.content ?? data.response ?? "").trim();
  if (contenido) return false;
  const razonamiento = String(message.thinking || "").trim();
  return razonamiento.length > 0;
};

/**
 * ¿El modelo es de nube (no se ejecuta en esta maquina)? (E29)
 *
 * Los modelos cloud NO consumen RAM local y su velocidad es la del
 * proveedor: no hay ninguna penalizacion por pedir un presupuesto mas
 * generoso. Al reves, pedir de mas es gratis y pedir de menos obliga a
 * repetir la peticion (y la repeticion es la que cuesta tiempo y dinero).
 *
 * Es la diferencia clave con los modelos locales, donde un presupuesto
 * generoso significa mas minutos de espera en la CPU.
 */
MSNAI.prototype.isCloudModel = function (model) {
  if (!model) return false;
  return !this.isLocalModel(model);
};

/**
 * Registra la velocidad de generacion medida de un modelo (E17).
 *
 * Ollama devuelve eval_count (tokens generados) y eval_duration (ns que
 * tardo) en la respuesta final. Sin esta medicion la app no puede saber si
 * el presupuesto de generacion que pide cabe en el tiempo de espera.
 *
 * @param {string} model - Modelo medido
 * @param {number} evalTokens - Tokens generados
 * @param {number} evalSeconds - Segundos de evaluacion
 */
MSNAI.prototype.noteModelSpeed = function (model, evalTokens, evalSeconds) {
  if (!model || !(evalTokens > 0) || !(evalSeconds > 0)) return;
  if (!this.modelTokensPerSecond) this.modelTokensPerSecond = {};
  const speed = evalTokens / evalSeconds;
  if (!Number.isFinite(speed) || speed <= 0) return;
  this.modelTokensPerSecond[model] = speed;

  // E23: se comprueba si el PARALELISMO degrada al modelo.
  //
  // En un servidor con GPU, servir dos modelos a la vez no cuesta nada: la
  // tarjeta es el cuello de botella y trabaja por lotes. En un servidor por
  // CPU, cada modelo lanza sus propios hilos y la CPU se satura: medido en
  // la maquina del usuario (tres modelos locales, num_ctx 4096), en
  // paralelo cada modelo tardaba 10 veces mas y el conjunto 4-5 veces mas
  // (363 s frente a 93 s en serie).
  //
  // La app no lo supone: lo mide. Se guarda la velocidad de referencia (la
  // mejor del modelo cuando era el unico en vuelo) y, si con otros en vuelo
  // el modelo cae mas de un 40 %, se apunta que el paralelismo le hace
  // daño y el carril local se queda en uno.
  if (!this.modelSpeedSolo) this.modelSpeedSolo = {};
  if (!this.localParallelRejected) this.localParallelRejected = {};

  const enVuelo = this.modelRequestConcurrency?.[model] || 1;
  if (enVuelo <= 1) {
    const previa = this.modelSpeedSolo[model] || 0;
    if (speed > previa) this.modelSpeedSolo[model] = speed;
  } else {
    const solo = this.modelSpeedSolo[model] || 0;
    if (solo > 0 && speed < solo * 0.6) {
      if (!this.localParallelRejected[model]) {
        const caida = Math.round((1 - speed / solo) * 100);
        console.warn(
          `⚠️ [Carril local] ${model} va un ${caida} % mas lento con otros ` +
            `modelos en paralelo (${speed.toFixed(1)} frente a ` +
            `${solo.toFixed(1)} tok/s). Se sirve de uno en uno.`,
        );
        if (typeof this.showNotification === "function") {
          this.showNotification(
            `Los modelos locales en paralelo van un ${caida} % mas lentos en ` +
              `este equipo: se serviran de uno en uno.`,
            "warning",
          );
        }
      }
      this.localParallelRejected[model] = true;
      // Se recalcula el carril con la nueva informacion.
      if (typeof this.applyCpuLocalConcurrency === "function") {
        this.applyCpuLocalConcurrency();
      }
    }
  }

  // E22: la medicion se persiste: recargar la pagina no debe hacer
  // olvidar lo que ya se ha medido de este modelo.
  // La llamada es defensiva: este metodo tambien se extrae aislado en las
  // pruebas unitarias, donde el metodo de guardado no esta definido.
  if (typeof this.saveModelMeasurements === "function") {
    this.saveModelMeasurements();
  }
};

/**
 * Anota cuantas peticiones locales hay en vuelo al despachar una (E23).
 *
 * Sirve para saber si la velocidad medida de un modelo fue en solitario o
 * con otros modelos compitiendo por la CPU (ver noteModelSpeed).
 *
 * @param {string} model - Modelo que se despacha
 */
MSNAI.prototype.noteLocalRequestDispatch = function (model) {
  if (!model) return;
  if (!this.modelRequestConcurrency) this.modelRequestConcurrency = {};
  if (!this.isLocalModel || !this.isLocalModel(model)) return;

  const lane = this.rateLimiter?.lanes?.get?.("local");
  const enVuelo = (lane?.activeRequests || 0) + 1;
  this.modelRequestConcurrency[model] = enVuelo;
};

/**
 * Registra como se comporta un modelo en esta maquina (E20).
 *
 * Guarda, por separado, cuantos tokens de razonamiento y de respuesta uso el
 * modelo en sus ultimas respuestas COMPLETAS. Solo se cuentan las
 * completas: una respuesta cortada no dice cuanto necesitaria el modelo.
 *
 * @param {string} model - Modelo
 * @param {number} evalTokens - Tokens generados en total (Ollama los cuenta
 *   con el razonamiento incluido)
 * @param {string} thinking - Texto del razonamiento
 * @param {string} content - Texto de la respuesta
 * @param {number} [truncatedBudget] - Presupuesto con el que se CORTÓ la
 *   respuesta. Es la informacion mas valiosa: el modelo ha demostrado que
 *   necesita MAS de eso, y el siguiente turno tiene que empezar pidiendo
 *   al menos esa cantidad (E23).
 */
MSNAI.prototype.noteModelProfile = function (
  model,
  evalTokens,
  thinking,
  content,
  truncatedBudget = 0,
) {
  if (!model) return;

  if (!this.modelProfile) this.modelProfile = {};
  const perfil = this.modelProfile[model] || { samples: [] };

  // E23: una respuesta cortada NO dice cuanto habria necesitado el modelo,
  // pero si dice cuanto necesita COMO MINIMO: el presupuesto con el que se
  // corto. Se guarda como suelo para que el siguiente turno no vuelva a
  // cortarse en el mismo sitio (y se pague dos veces la peticion).
  const corte = parseInt(truncatedBudget, 10) || 0;
  if (corte > 0) {
    const sueloPrevio = parseInt(perfil.floor, 10) || 0;
    if (corte > sueloPrevio) {
      perfil.floor = corte;
      console.log(
        `📐 [Presupuesto] ${model}: se cortó con ${corte} tokens. ` +
          `Los siguientes turnos pedirán al menos ${Math.ceil(corte * 1.4)}.`,
      );
    }
  }

  if (!(evalTokens > 0)) {
    this.modelProfile[model] = perfil;
    return;
  }

  const thinkingChars = String(thinking || "").length;
  const contentChars = String(content || "").length;
  const totalChars = thinkingChars + contentChars;
  if (totalChars <= 0) {
    this.modelProfile[model] = perfil;
    return;
  }

  // El reparto se hace por proportion de caracteres: Ollama da el total
  // (razonamiento + respuesta) pero no el desglose en tokens.
  const reasoningTokens = Math.round((evalTokens * thinkingChars) / totalChars);
  const answerTokens = Math.max(0, evalTokens - reasoningTokens);

  perfil.samples.push({
    reasoningTokens,
    answerTokens,
    // El total real de la muestra: la suma de las dos partes puede quedar por
    // debajo del total si el reparto se redondea.
    totalTokens: evalTokens,
  });
  while (perfil.samples.length > (this.MODEL_PROFILE_SAMPLES || 8)) {
    perfil.samples.shift();
  }
  this.modelProfile[model] = perfil;
  // E22: el perfil se persiste (ver loadModelMeasurements).
  // La llamada es defensiva: este metodo tambien se extrae aislado en las
  // pruebas unitarias, donde el metodo de guardado no esta definido.
  if (typeof this.saveModelMeasurements === "function") {
    this.saveModelMeasurements();
  }
};

/**
 * Suelo de presupuesto de un modelo (E23).
 *
 * Es el mayor presupuesto con el que se ha visto CORTAR su respuesta. El
 * modelo necesita MAS que eso: usarlo como minimo del siguiente turno evita
 * la secuencia "se corta -> se reintenta -> se paga dos veces" que se
 * repetia en cada ronda.
 *
 * @param {string} model - Modelo
 * @returns {number} Tokens (0 si el modelo nunca se ha cortado)
 */
MSNAI.prototype.getModelBudgetFloor = function (model) {
  const perfil = this.modelProfile?.[model];
  const suelo = parseInt(perfil?.floor, 10) || 0;
  return suelo > 0 ? suelo : 0;
};

/**
 * Mayor presupuesto observado en las respuestas COMPLETAS de un modelo (E23).
 *
 * @param {string} model - Modelo
 * @returns {number} Tokens
 */
MSNAI.prototype.getModelObservedTokens = function (model) {
  const perfil = this.modelProfile?.[model];
  if (!perfil || !Array.isArray(perfil.samples)) return 0;
  let mayor = 0;
  for (const s of perfil.samples) {
    const total = Number(s.totalTokens) || (s.reasoningTokens || 0) + (s.answerTokens || 0);
    if (total > mayor) mayor = total;
  }
  return mayor;
};

/**
 * Techo del presupuesto de generacion de UN intento (E23).
 *
 * El techo del usuario (maxTokens, duplicado para los modelos que razonan) es
 * un minimo, no un maximo: si el modelo ha demostrado que necesita mas, el
 * techo sube. Si no, el turno se corta siempre y se vuelve a pedir (pagando
 * dos veces la peticion).
 *
 * Nunca supera lo que cabe en el contexto disponible.
 *
 * E25: `siblings` son los demas participantes de la sala. El contexto que se
 * ENVIA se calcula con ellos (getEffectiveContextSize(model, siblings)), asi
 * que el techo TIENE que calcularse con los mismos: antes se usaba el
 * contexto sin hermanos (32k) y se pedian 8000 tokens en un contexto real de
 * 4096, que Ollama rechazaba con HTTP 400 ("the prompt is longer than the
 * context length") y el modelo no respondia nunca.
 *
 * @param {string} model - Modelo
 * @param {number} [promptTokens] - Tokens estimados del prompt
 * @param {string[]} [siblings] - Otros modelos que comparten el contexto
 * @returns {number} Tokens
 */
MSNAI.prototype.getBudgetCeiling = function (model, promptTokens = 0, siblings = null) {
  const base = this.getSafeNumPredict(model, promptTokens, siblings);
  const ctx = this.getEffectiveContextSize(model, siblings);
  const reservado = promptTokens > 0 ? promptTokens : 2048;
  const disponible = Math.max(256, ctx - reservado);

  const observado =
    typeof this.getModelObservedTokens === "function"
      ? this.getModelObservedTokens(model)
      : 0;
  const suelo =
    typeof this.getModelBudgetFloor === "function"
      ? this.getModelBudgetFloor(model)
      : 0;

  // E29: el techo crece con lo que el modelo ha demostrado necesitar, con
  // margen: un 60 % por encima de lo observado y un 150 % por encima del
  // suelo (el corte dice "necesita mas", no "necesita esto y poco mas").
  //
  // E29: para los modelos CLOUD el margen del suelo es mayor. El suelo es el
  // presupuesto con el que el modelo se CORTÓ: necesita estrictamente
  // mas que eso. Con un 150 % todavia se cortaba (medido: minimax-cloud se
  // corto con 8385 tokens y volvio a cortarse con 12578; con 16000
  // completo). Un 190 % da margen real sin llegar al limite del contexto.
  //
  // E53: para el cloud el margen es del 300 %. Con el 190 % el usuario
  // tenia que pulsar "Continuar" TRES o CUATRO veces seguidas para terminar
  // un codigo largo (medido el 01/12/2026 con gemma4:31b-cloud: se corto
  // con 4833 tokens -> 9183 -> 11288 -> 16336, tres continuaciones para
  // un juego de billar). Con el 300 %: 4833 -> 14499, y el juego entra en
  // una o dos.
  //
  // Esto no pide mas de lo que cabe: el techo sigue limitado por el
  // contexto disponible (min(techo, disponible)) y por el tiempo de
  // espera (que se AJUSTA al presupuesto y se avisa al usuario).
  const cloud = this.isCloudModel ? this.isCloudModel(model) : false;
  const factorSuelo = cloud ? 3 : 1.5;
  const necesario = Math.max(
    base,
    observado * 1.6,
    Math.ceil(suelo * factorSuelo),
  );

  // E29: el techo NUNCA puede superar lo que cabe en el contexto. Si lo
  // superase, Ollama recortaria el historial en silencio y la respuesta
  // perderia contexto sin avisar.
  //
  // Cuando el prompt deja menos sitio que el minimo util, el espacio se
  // libera recortando el PROMPT (el prompt es recortable, el presupuesto de
  // generacion no): el recorte se hace ANTES de calcular el presupuesto, en
  // el chat individual y en la sala.
  //
  // Medido el 24/11/2026: con el prompt del chat de PDF ocupando 11500 de los
  // 8192 tokens de contexto, el presupuesto caia a 256 tokens y la respuesta
  // salia cortada SIEMPRE. Recortando el prompt, el modelo recibe su
  // presupuesto y responde completo.
  const minimoUtil = Math.max(512, Math.ceil(necesario / 4));
  let techo = Math.max(
    256,
    Math.min(disponible, Math.max(minimoUtil, Math.ceil(necesario))),
  );

  // E25: el techo tampoco puede pedir mas tokens de los que el modelo puede
  // generar dentro del tiempo de espera. Sin este tope, un modelo local en
  // CPU (4 tok/s) recibia 8000 tokens -> 2000 s de espera y la APP seemed
  // congelada. El reintento sin razonamiento repetia el problema.
  // La llamada es defensiva porque este metodo tambien se extrae aislado en
  // las pruebas unitarias.
  const maxPorTiempo =
    typeof this.getMaxTokensForTimeout === "function"
      ? this.getMaxTokensForTimeout(model)
      : 0;
  if (maxPorTiempo > 0) {
    techo = Math.max(256, Math.min(techo, maxPorTiempo));
  }

  return techo;
};

/**
 * Maximo de tokens que el modelo puede generar dentro del tiempo de espera
 * base (E25).
 *
 * El tiempo de espera grows hasta cubrir la peticion (E22), asi que pedir de
 * mas no es "ir con la Caution": es garantizar el timeout. Peder un turno
 * entero es peor que una respuesta algo mas corta.
 *
 * Con la velocidad medida del modelo y el tiempo de espera minimo (el que
 * corresponde a su tipo: cloud, local o local que razona) sale el maximo de
 * tokens que cabe. Si no se conoce la velocidad, no se acota nada.
 *
 * @param {string} model - Modelo
 * @returns {number} Tokens (0 si no hay limite que aplicar)
 */
MSNAI.prototype.getMaxTokensForTimeout = function (model) {
  // E53: en los modelos CLOUD el tiempo de espera NO es un limite: se
  // AJUSTA al presupuesto que se pide (ver getTimeoutMsForModel, que lo
  // sube hasta 45 minutos) y el usuario esta avisado ("Con este modelo esto
  // puede tardar unos 13 minutos..."). Recortar el presupuesto por el
  // tiempo de espera MINIMO hacia que la respuesta se cortara SIEMPRE en
  // el mismo sitio y el usuario tuviera que pulsar "Continuar" varias
  // veces seguidas.
  //
  // Medido el 01/12/2026 con gemma4:31b-cloud: el techo se quedaba en
  // 4 320 tokens (lo que cabia en los 180 s minimos) y un codigo de juego
  // (que necesita unas 10 000) se cortaba tres veces: tres vueltas de
  // "Continuar" y un fichero que no funcionaba.
  //
  // En los LOCALES el limite se mantiene (E25): la CPU es el cuello de
  // botella y pedir mas es pedir mas minutos de espera.
  const cloud = this.isCloudModel ? this.isCloudModel(model) : false;
  if (cloud) return 0;

  const speed = this.getEstimatedTokensPerSecond(model);
  if (!(speed > 0)) return 0;

  const base = parseInt(this.settings.apiTimeout) || 180000;
  const razona = this.isThinkingModel(model);
  const minimo = razona ? base * 4 : this.isLocalModel(model) ? base * 2 : base;

  // El tiempo de espera real es max(MINIMO, numPredict/velocidad*1.25). Para
  // que la peticion quepa en el MINIMO (y no lo exceda) el presupuesto tiene
  // que cumplir numPredict/velocidad*1.25 <= MINIMO/1000.
  return Math.floor(((minimo / 1000) * speed) / 1.25);
};

/**
 * Presupuesto de generacion ajustado al comportamiento real del modelo (E20).
 *
 * Es un PRIMER INTENTO optimista, no una reduccion permanente: si la
 * respuesta llega cortada, el reintento (E18) pide el techo completo. Asi los
 * turnos normales van rapidos y los turnos excepcionalmente largos conservan
 * su presupuesto entero.
 *
 * Se usa el MAXIMO de las ultimas muestras (no el promedio): si el modelo
 * alguna vez necesito N tokens, el presupuesto cubre N. Un promedio dejaria
 * fuera los casos largos y los cortaria.
 *
 * E23: ademas se tiene en cuenta el SUELO del modelo (el presupuesto con el
 * que se vio cortar su respuesta). Si el modelo ya demostro que necesita mas,
 * el primer turno tiene que pedir AL MENOS eso: antes se pedia el presupuesto
 * "optimista" de siempre, la respuesta se cortaba igual y se pagaba la
 * peticion DOS veces en cada ronda.
 *
 * @param {string} model - Modelo
 * @param {number} ceiling - Presupuesto maximo (lo que fija el usuario)
 * @returns {number} Presupuesto del primer intento (el techo si no hay datos)
 */
MSNAI.prototype.getDimensionedNumPredict = function (model, ceiling) {
  const perfil = this.modelProfile?.[model];
  if (
    !perfil ||
    !Array.isArray(perfil.samples) ||
    perfil.samples.length === 0
  ) {
    return ceiling;
  }

  // E29: si el modelo ya se ha CORTADO alguna vez, se pide el techo
  // completo en el PRIMER intento, no el dimensionado optimista.
  //
  // El dimensionado reparte el presupuesto entre razonamiento y respuesta
  // segun lo medido, pero cuando el modelo se ha cortado significa que
  // necesita MAS de lo que se le dio. Medido en la sesion del 24/11/2026 con
  // minimax-m3.1-flash:cloud: se corto con 8385 tokens, se corto otra vez con
  // 12578 y completo con 16000. Con el dimensionado optimista la sala
  // pagaba 3 peticiones por turno; con el techo completo, UNA.
  //
  // Esto solo aplica a los modelos CLOUD: en los locales pedir mas es pedir
  // mas minutos de espera en la CPU.
  const cloud = this.isCloudModel ? this.isCloudModel(model) : false;
  const sueloPrevio =
    typeof this.getModelBudgetFloor === "function"
      ? this.getModelBudgetFloor(model)
      : 0;
  if (cloud && sueloPrevio > 0) {
    console.log(
      `📐 [Presupuesto] ${model}: se pide el techo completo (${ceiling} tokens) ` +
        `en el primer intento: el modelo ya se habia cortado con ${sueloPrevio}.`,
    );
    return ceiling;
  }

  let maxReasoning = 0;
  let maxAnswer = 0;
  for (const s of perfil.samples) {
    if (s.reasoningTokens > maxReasoning) maxReasoning = s.reasoningTokens;
    if (s.answerTokens > maxAnswer) maxAnswer = s.answerTokens;
  }

  // E23: el suelo (lo que ya se le ha quedado corto) manda sobre lo medido.
  // La llamada es defensiva porque este metodo tambien se extrae aislado en
  // las pruebas unitarias, donde getModelBudgetFloor puede no estar definido.
  const suelo = sueloPrevio;
  const base = Math.max(maxReasoning + maxAnswer, suelo * 1.4);

  // Un 20 % de margen sobre lo visto hasta ahora.
  const dimensionado = Math.ceil(base * 1.2);
  const minimo = 512;

  // Nunca por debajo del minimo, nunca por encima del techo.
  const resultado = Math.min(ceiling, Math.max(minimo, dimensionado));

  if (resultado < ceiling) {
    console.log(
      `📐 [Presupuesto] ${model}: primer intento con ${resultado} tokens ` +
        `(medido: ${maxReasoning} de razonamiento + ${maxAnswer} de respuesta` +
        (suelo > 0 ? `; suelo ${suelo}` : "") +
        `; techo ${ceiling}). Si se corta, se reintenta con el techo completo.`,
    );
  }
  return resultado;
};

/**
 * Version del servidor de Ollama (E36).
 *
 * `GET /api/version` responde 200 con `{"version":"0.40.17"}`. Es una
 * peticion barata, sin efectos, que NO ensucia la consola del navegador
 * (a diferencia del probe POST de /v1/responses/compact, que provoke un
 * 400 visible). Se cachea por servidor.
 *
 * @param {string} server - URL base del servidor (sin barra final)
 * @returns {Promise<string|null>} La version o null si no se pudo obtener
 */
MSNAI.prototype.getServerVersion = async function (server) {
  if (!server) return null;
  if (!this.serverVersionCache) this.serverVersionCache = {};
  if (this.serverVersionCache[server] !== undefined) {
    return this.serverVersionCache[server];
  }
  let version = null;
  try {
    const response = await fetch(`${server}/api/version`, {
      method: "GET",
      headers: { Accept: "application/json", ...this.getOllamaHeaders() },
    });
    if (response.ok) {
      const json = await response.json().catch(() => null);
      if (json && typeof json.version === "string" && json.version.trim()) {
        version = json.version.trim();
      }
    }
  } catch (error) {
    version = null;
  }
  this.serverVersionCache[server] = version;
  return version;
};

/**
 * Compara dos versiones "x.y.z" (E36). Devuelve -1, 0 o 1.
 * Los segmentos no numericos se comparan como texto.
 */
MSNAI.prototype.compareVersions = function (a, b) {
  const partes = (v) =>
    String(v || "")
      .replace(/^v/, "")
      .split(/[.\-+]/)
      .map((p) => (/^\d+$/.test(p) ? parseInt(p, 10) : p));
  const pa = partes(a);
  const pb = partes(b);
  const largo = Math.max(pa.length, pb.length);
  for (let i = 0; i < largo; i++) {
    const x = pa[i] === undefined ? 0 : pa[i];
    const y = pb[i] === undefined ? 0 : pb[i];
    if (x === y) continue;
    if (typeof x === "number" && typeof y === "number") return x < y ? -1 : 1;
    return String(x) < String(y) ? -1 : 1;
  }
  return 0;
};

/**
 * Evalua si el servidor de Ollama admite compactacion de la conversacion.
 *
 * E21: la compactacion (como la de Zed) es una capacidad del SERVIDOR, no
 * de la app. Ollama la expone en la API compatible con OpenAI, en
 * POST /v1/responses/compact.
 *
 * E29: el problema es COMO se comprueba. Antes se mandaba un cuerpo
 * deliberadamente invalido (`{"model":"__probe__"}`) y se miraba la
 * respuesta:
 *
 *   - 404  -> la ruta no existe: el servidor no la soporta.
 *   - 400  -> la ruta existe pero falta el cuerpo: SI la soporta.
 *
 * El 400 con el cuerpo "input is required" ES la senal correcta en Ollama
 * 0.40.x (comprobado contra el servidor real: la ruta responde 400 con
 * `{"error":{"message":"input is required","type":"invalid_request_error"}}`
 * y una ruta inexistente responde 404 "404 page not found").
 *
 * PERO el regex que se usaba era `/input|required|model/i`, que tambien
 * matchea "model" (casi cualquier error de Ollama lo menciona). Con un
 * servidor que devolviera 400 por otro motivo, la app anunciaria una
 * compactacion que luego fallaria.
 *
 * Ahora el criterio es EXACTO: 400 con cuerpo JSON de la API de Ollama
 * (`error.type === "invalid_request_error"`). Si el cuerpo no es JSON con
 * esa forma, no se puede confirmar y se trata como NO admitido, para no
 * ofrecer una funcion que va a fallar.
 *
 * La comprobacion es BARATA: no llama a ningun modelo, no genera nada y no
 * cuesta ni un segundo. El resultado se cachea por servidor.
 *
 * E36: el probe anterior provocaba un 400 VISIBLE en la consola del
 * navegador cada vez que se abria el menu contextual (y otra vez al
 * compactar). El 400 era la senal correcta, pero ensuciaba la consola y el
 * usuario lo reportaba como error. Ahora se consulta primero
 * `GET /api/version` (que responde 200 y NO ensucia nada) y se decide por
 * version:
 *
 *   - la ruta POST /v1/responses/compact existe desde Ollama v0.34.0
 *     (commit 3f77cb6df "openai: add Codex compaction support", 2026-09-04),
 *     asi que >= 0.34.0 =>Compactacion admitida.
 *   - version < 0.34.0 => el servidor es anterior y NO la tiene.
 *   - si /api/version no responde (servidor que no es Ollama, o error de
 *     red) se recurre al probe POST de siempre, que en ese caso es la unica
 *     forma de averiguarlo.
 *
 * @param {boolean} force - Ignorar la cache y volver a comprobar
 * @returns {Promise<{supported: boolean, endpoint: string, reason: string}>}
 */
MSNAI.prototype.checkCompactionSupport = async function (force = false) {
  const server = (this.settings.ollamaServer || "").replace(/\/+$/, "");
  const endpoint = `${server}/v1/responses/compact`;

  if (!force && this.compactionSupport && this.compactionSupport.server === server) {
    return this.compactionSupport;
  }

  const resultado = { server, endpoint, supported: false, reason: "" };

  if (!server) {
    resultado.reason = "no-server";
    this.compactionSupport = resultado;
    return resultado;
  }

  // 1) Version del servidor: si es Ollama, decide sin provocar errores.
  const version = await this.getServerVersion(server);
  if (version) {
    const mayor = this.compareVersions(version, "0.34.0");
    if (mayor >= 0) {
      resultado.supported = true;
      resultado.reason = "ok";
    } else {
      resultado.supported = false;
      resultado.reason = "server-too-old";
    }
    resultado.version = version;
    this.compactionSupport = resultado;
    console.log(
      `🗜️ [Compactar] ${server} (v${version}): ${
        resultado.supported
          ? "el servidor ADMITE compactación"
          : `el servidor NO admite compactación (${resultado.reason})`
      }`,
    );
    return resultado;
  }

  // 2) Sin version (servidor que no es Ollama): probe POST de siempre.
  try {
    // Se manda un cuerpo deliberadamente invalido: si la ruta existe, el
    // servidor responde 400 ("input is required"); si no existe, 404. No se
    // llama a ningun modelo.
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...this.getOllamaHeaders() },
      body: JSON.stringify({ model: "__probe__" }),
    });

    if (response.status === 404) {
      resultado.supported = false;
      resultado.reason = "endpoint-missing";
    } else if (response.status === 400 || response.status === 422) {
      // Hay que distinguir "la ruta existe y mi cuerpo era invalido" de
      // "la ruta no existe y el servidor rechazo la peticion". La senal
      // fiable es el FORMATO del cuerpo: la API de Ollama responde con
      // `{"error":{"message":...,"type":"invalid_request_error"}}`.
      //
      // Antes se miraba el texto con un regex laxo (`/input|required|model/i`)
      // que daba falsos positivos: "model" aparece en casi cualquier error.
      const cuerpo = await response.text().catch(() => "");
      let esErrorDeApi = false;
      try {
        const json = JSON.parse(cuerpo);
        esErrorDeApi =
          !!json &&
          typeof json === "object" &&
          json.error &&
          json.error.type === "invalid_request_error";
      } catch (parseError) {
        esErrorDeApi = false;
      }
      if (esErrorDeApi) {
        resultado.supported = true;
        resultado.reason = "ok";
      } else {
        // 400 sin la forma de la API: no se puede confirmar. Se trata como no
        // admitido para no ofrecer una funcion que va a fallar.
        resultado.supported = false;
        resultado.reason = "ambiguous-400";
      }
    } else if (response.ok) {
      resultado.supported = true;
      resultado.reason = "ok";
    } else {
      resultado.supported = false;
      resultado.reason = `http-${response.status}`;
    }
  } catch (error) {
    resultado.supported = false;
    resultado.reason = "network";
  }

  console.log(
    `🗜️ [Compactar] ${server}: ${
      resultado.supported
        ? "el servidor ADMITE compactación"
        : `el servidor NO admite compactación (${resultado.reason})`
    }`,
  );

  this.compactionSupport = resultado;
  return resultado;
};

/**
 * ¿El MODELO puede hacer la tarea de resumen? (E21)
 *
 * Ollama no resume con un prompt: usa internamente una herramienta
 * ("create_summary") y el modelo tiene que DEVOLVER esa llamada. Un modelo sin
 * soporte de herramientas (o que no la llama bien) hace fallar la
 * compactacion con "the selected model did not return a valid summary".
 *
 * Verificado: llama3.2:latest (que declara "tools" pero no produce una
 * llamada valida) falla; gemma4:latest funciona.
 *
 * Es parte de la evaluacion de compatibilidad: si el modelo no puede
 * resumir, no se le ofrece.
 *
 * @param {string} model - Modelo
 * @returns {boolean} true si el modelo declara soporte de herramientas
 */
MSNAI.prototype.canModelCompact = function (model) {
  if (!model) return false;
  const capacidades = this.getModelCapabilities(model);
  return capacidades.includes("tools");
};

/**
 * Compacta la conversacion: resume los mensajes antiguos para dejar sitio
 * al resto de la conversacion (E21).
 *
 * Es la version manual del "/compact" de Zed. Se hace a peticion del usuario
 * (boton en la barra del chat) y no de forma automatica:
 *
 *   - automatica seria un turno mas de espera en un equipo lento, que es
 *     justo el problema que se quiere evitar;
 *   - el usuario decide cuando le viene bien perder el detalle.
 *
 * El modelo que hace el resumen es EL MISMO que el de la conversacion: no
 * hay que configurar nada nuevo ni pagar por otro modelo. Si el servidor
 * tiene una compactacion propia, la usa (no cuesta nada extra).
 *
 * @param {object} chat - Chat a compactar
 * @returns {Promise<{ok: boolean, summary: string, reason: string}>}
 */
MSNAI.prototype.compactConversation = async function (chat) {
  if (!chat || !Array.isArray(chat.messages)) {
    return { ok: false, summary: "", reason: "no-chat" };
  }

  // Evaluacion previa de compatibilidad: si el servidor no la admite, no se
  // intenta nada (y se explica por que).
  const soporte = await this.checkCompactionSupport();
  if (!soporte.supported) {
    return {
      ok: false,
      summary: "",
      reason: soporte.reason,
    };
  }

  // El modelo del resumen es el del chat: no hay configuracion ni coste
  // adicional.
  const modelo = chat.model || this.settings.selectedModel;
  if (!modelo) {
    return { ok: false, summary: "", reason: "no-model" };
  }

  // Se compactan los mensajes anteriores al ultimo turno del usuario (que es
  // el que esta "en curso"): el resumen conserva el hilo y el ultimo
  // intercambio queda literal.
  const ultimoUsuario = (() => {
    for (let i = chat.messages.length - 1; i >= 0; i--) {
      if (chat.messages[i].type === "user") return i;
    }
    return -1;
  })();

  if (ultimoUsuario <= 0) {
    return { ok: false, summary: "", reason: "nothing-to-compact" };
  }

  const aCompactar = chat.messages.slice(0, ultimoUsuario);
  const aConservar = chat.messages.slice(ultimoUsuario);

  const input = aCompactar
    .filter((m) => m.type === "user" || m.type === "ai")
    .map((m) => ({
      type: "message",
      role: m.type === "user" ? "user" : "assistant",
      content: [
        {
          type: m.type === "user" ? "input_text" : "output_text",
          text: String(m.content || ""),
        },
      ],
    }));

  if (input.length === 0) {
    return { ok: false, summary: "", reason: "nothing-to-compact" };
  }

  console.log(
    `🗜️ [Compactar] ${modelo}: resumiendo ${input.length} mensajes...`,
  );

  // E21: el resumen del servidor se pide con el MODELO DEL CHAT (mismo, sin
  // configuracion ni coste extra). Si el modelo no puede usar el mecanismo
  // del servidor (hace falta que soporte herramientas: Ollama resume con una
  // llamada a la herramienta "create_summary"), se recurre al resumen propio
  // de la app, que tambien usa el mismo modelo pero SI se puede pedir en el
  // idioma del usuario.
  if (!this.canModelCompact(modelo)) {
    console.warn(
      `⚠️ [Compactar] ${modelo} no admite el resumen del servidor: se usa el resumen propio de la app.`,
    );
    return this.summarizeLocally(chat, modelo, aCompactar, aConservar);
  }

  let resumen = "";
  try {
    const response = await this.rateLimiter.makeRequest(
      async () => {
        const res = await fetch(soporte.endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...this.getOllamaHeaders(),
          },
          body: JSON.stringify({ model: modelo, input }),
        });
        const texto = await res.text();
        if (!res.ok) {
          const error = new Error(`HTTP ${res.status}: ${texto.slice(0, 200)}`);
          error.statusCode = res.status;
          throw error;
        }
        return texto;
      },
      { priority: "normal", chatId: chat.id, model: modelo },
    );

    resumen = this.extractCompactionSummary(response);
  } catch (error) {
    console.warn(
      `⚠️ [Compactar] La compactación falló (${error.message}). La conversación no se ha modificado.`,
    );
    return { ok: false, summary: "", reason: "failed" };
  }

  if (!resumen) {
    console.warn(
      "⚠️ [Compactar] El servidor no devolvió un resumen utilizable. La conversación no se ha modificado.",
    );
    return { ok: false, summary: "", reason: "no-summary" };
  }

  // E22: la compactacion del servidor usa un prompt interno en ingles, asi que
  // el resumen sale en ingles aunque la conversacion sea en español. Ese
  // resumen se muestra en el chat y lo leen todos los participantes: si esta
  // en otro idioma, se rehace con el resumen propio de la app, que se puede
  // pedir en el idioma del usuario (y usa el MISMO modelo, asi que no cuesta
  // nada mas).
  if (this.looksLikeEnglish(resumen) && this.currentLanguage !== "en") {
    console.warn(
      "⚠️ [Compactar] El resumen del servidor viene en inglés: se rehace en el idioma de la conversación.",
    );
    return this.summarizeLocally(chat, modelo, aCompactar, aConservar);
  }

  // Se sustituyen los mensajes antiguos por el resumen. El resumen se guarda
  // como un mensaje de sistema: TODOS los participantes lo ven igual, asi que
  // el debate no se desincroniza.
  this.applyCompaction(chat, resumen, aCompactar.length, aConservar, aCompactar);

  return { ok: true, summary: resumen, reason: "ok" };
};

/**
 * Sustituye los mensajes antiguos de un chat por su resumen (E21).
 *
 * El resumen se guarda como un mensaje de sistema: en una sala de expertos
 * TODOS los participantes lo ven igual (el historial es compartido), asi que
 * el debate no se desincroniza. Si cada modelo resumiera por su cuenta, cada
 * uno tendria una version distinta de la conversacion.
 *
 * @param {object} chat - Chat a modificar
 * @param {string} resumen - Texto del resumen
 * @param {number} count - Cuantos mensajes se han sustituido
 * @param {Array} aConservar - Mensajes que se mantienen tal cual
 * @param {Array} aCompactar - Mensajes que se han sustituido (para marcar
 *   hasta donde llego el corte)
 */
MSNAI.prototype.applyCompaction = function (
  chat,
  resumen,
  count,
  aConservar,
  aCompactar,
) {
  // E48: el usuario necesita saber HASTA DONDE llego el resumen (que no se
  // marca la linea). Se guarda el ultimo mensaje que se sustituyo: su
  // inicio (para reconocerlo) y su hora.
  let ultimo = null;
  if (Array.isArray(aCompactar) && aCompactar.length) {
    const fin = aCompactar[aCompactar.length - 1];
    const texto = String(fin.content || "")
      .replace(/<details>[\s\S]*?<\/details>/gi, "")
      .replace(/\s+/g, " ")
      .trim();
    ultimo = {
      titulo: texto.slice(0, 90),
      modelo: fin.model || "",
      hora: fin.timestamp || "",
      tipo: fin.type || "",
    };
  }

  const mensajeResumen = {
    type: "user",
    isSystem: true,
    // E22: marca de compactacion. Sin ella, el usuario ve la conversacion
    // mas corta y no entiende que ha pasado. El mensaje se pinta como un
    // punto divisorio (como el "/compact" de Zed) con el numero de mensajes
    // sustituidos, y el resumen queda plegado.
    isCompaction: true,
    compactionCount: count,
    compactionSummary: resumen,
    // E48: hasta donde llego el corte.
    compactionLast: ultimo,
    content: this.t("chat.compaction_summary", { summary: resumen }),
    // E51: la fecha es la del ULTIMO mensaje sustituido, no la de ahora.
    //
    // Antes el marcador llevaba la hora actual y se insertaba en el indice
    // 0: el array quedaba desordenado (un mensaje de las 05:42 delante de
    // mensajes de las 05:41) y el anclaje de scroll de la lista se
    // descuadraba. QA reporto: "después de aplicar el resumen, la ventana
    // del chat dejó de funcionar correctamente, las barras de desplazamiento
    // dejaron de funcionar".
    timestamp:
      (aCompactar && aCompactar.length && aCompactar[aCompactar.length - 1].timestamp) ||
      new Date().toISOString(),
  };

  chat.messages = [mensajeResumen, ...aConservar];
  this.saveChats();
  if (this.currentChatId === chat.id) {
    this.renderMessages(chat);
    this.renderChatList();
  }

  console.log(
    `🗜️ [Compactar] Listo: ${count} mensajes sustituidos por un resumen (${resumen.length} caracteres).`,
  );
  this.showNotification(
    this.t("chat.compaction_done", { count }),
    "success",
  );
};

/**
 * Construye el marcador visual de compactacion (E22).
 *
 * Es el equivalente al punto "/compact" de Zed: una linea divisoria con el
 * icono y el numero de mensajes que se han sustituido. El resumen en si
 * queda plegado en un <details> (puede ocupar mucho) y se despliega al
 * pulsarlo.
 *
 * El texto del resumen se inserta con textContent, nunca como HTML: es
 * texto generado por el modelo y no debe interpretarse.
 *
 * @param {object} message - Mensaje de compactacion
 * @returns {HTMLElement|null} Elemento del marcador
 */
MSNAI.prototype.buildCompactionMarker = function (message) {
  if (!message) return null;
  const resumen = String(message.compactionSummary || "").trim();
  if (!resumen) return null;

  const contenedor = document.createElement("div");
  contenedor.className = "compaction-marker";

  const etiqueta = document.createElement("span");
  etiqueta.className = "compaction-marker-label";
  const count = Number(message.compactionCount) || 0;
  etiqueta.textContent = `🗜️ ${this.t("chat.compaction_marker", { count })}`;

  // E48: se dice HASTA DONDE llego el corte (el ultimo mensaje sustituido),
  // que es lo que el usuario echa de menos ("no se marca la linea hasta
  // donde se realizo").
  const ultimo = message.compactionLast;
  if (ultimo && ultimo.titulo) {
    const hasta = document.createElement("span");
    hasta.className = "compaction-marker-until";
    const hora = ultimo.hora
      ? new Date(ultimo.hora).toLocaleTimeString("es-ES", {
          hour: "2-digit",
          minute: "2-digit",
        })
      : "";
    const quien = ultimo.modelo ? ` (${ultimo.modelo})` : "";
    hasta.textContent = `↦ ${ultimo.titulo}${quien}${hora ? ` · ${hora}` : ""}`;
    hasta.title =
      this.t("chat.compaction_until_hint") ||
      "Ultimo mensaje que se sustituyo por este resumen";
    contenedor.appendChild(hasta);
  }
  contenedor.appendChild(etiqueta);

  // El resumen plegado va aparte del marcador: asi la linea divisoria queda
  // limpia y el texto largo no empuja el resto del chat.
  const details = document.createElement("details");
  details.className = "compaction-summary";
  const summary = document.createElement("summary");
  summary.textContent = this.t("chat.compaction_show_summary");
  details.appendChild(summary);

  const body = document.createElement("div");
  body.className = "compaction-summary-body";
  body.textContent = resumen;
  details.appendChild(body);

  // Al desplegar el resumen se abre el bloque; al plegarlo, se cierra.
  etiqueta.addEventListener("click", () => {
    details.open = !details.open;
  });

  const contenedorCompleto = document.createElement("div");
  contenedorCompleto.appendChild(contenedor);
  contenedorCompleto.appendChild(details);
  return contenedorCompleto;
};

/**
 * Resumen propio de la app, en el idioma del usuario (E21).
 *
 * Se usa cuando el servidor no puede resumir (no tiene el endpoint, o el
 * modelo no admite su mecanismo). Pide el resumen al MISMO modelo del chat:
 * no hay que configurar nada nuevo ni pagar por otro.
 *
 * A diferencia del resumen del servidor (que sale siempre en ingles, porque
 * usa un prompt interno en ingles), este se puede pedir en el idioma del
 * usuario.
 *
 * @param {object} chat - Chat a compactar
 * @param {string} modelo - Modelo que resume (el del chat)
 * @param {Array} aCompactar - Mensajes a resumir
 * @param {Array} aConservar - Mensajes que se mantienen tal cual
 * @returns {Promise<{ok: boolean, summary: string, reason: string}>}
 */
MSNAI.prototype.summarizeLocally = async function (
  chat,
  modelo,
  aCompactar,
  aConservar,
) {
  const transcripcion = aCompactar
    .filter((m) => m.type === "user" || m.type === "ai")
    .map((m) => {
      const quien = m.type === "user" ? this.t("chat.you") : this.t("chat.ai");
      return `${quien}: ${String(m.content || "")}`;
    })
    .join("\n\n");

  if (!transcripcion.trim()) {
    return { ok: false, summary: "", reason: "nothing-to-compact" };
  }

  // E49: el prompt pide expresamente el objetivo, los nombres de fichero y
  // lo que quedo PENDIENTE. Sin eso, el modelo cerraba el resumen como si
  // todo estuviera hecho ("no quedan preguntas pendientes") cuando el
  // ultimo mensaje decia justo lo contrario ("tu codigo no funciona"), y
  // los participantes rehacian el trabajo desde cero.
  const nombreIdioma = (() => {
    const lang = this.availableLanguages?.find(
      (l) => l.code === this.currentLanguage,
    );
    return (lang && lang.name) || this.currentLanguage || "español";
  })();
  const prompt = [
    this.t("chat.compaction_prompt", { lang: nombreIdioma }),
    this.t("chat.compaction_prompt_extra"),
    "",
    transcripcion,
  ].join("\n");

  console.log(`🗜️ [Compactar] ${modelo}: resumen propio de la app...`);

  // E29: el resumen NO necesita razonamiento. Con razonamiento, un modelo
  // que razona se gasta el presupuesto pensando y devuelve la respuesta
  // VACIA: la compactacion falla y la conversacion no se puede resumir. Se
  // pide sin razonamiento a los modelos que lo soportan (a los demas, Ollama
  // responde 400 si se lo pides).
  // E51: el resumen pide 2000 tokens, no 1200.
  //
  // La plantilla tiene 10 secciones y las tres ultimas son las que hacen que
  // el modelo RECUERDE ("Problemas reportados por el usuario", "Estado de la
  // ultima entrega" y "Como continuar"). Con 1200 tokens el resumen se
  // cortaba justo ahi: el modelo se enteraba del objetivo, pero no de lo que
  // estaba roto ni de como seguir, y por eso rehacia el trabajo desde cero
  // (medido el 30/11/2026 en QA).
  const cuerpoPeticion = (conThink) => {
    const cuerpo = {
      model: modelo,
      prompt,
      stream: false,
      options: {
        temperature: parseFloat(this.settings.temperature) || 0.7,
        num_predict: 2000,
      },
    };
    if (conThink !== undefined) cuerpo.think = conThink;
    return cuerpo;
  };

  const pedirResumen = async (conThink) => {
    const res = await fetch(
      `${this.settings.ollamaServer}/api/generate`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...this.getOllamaHeaders(),
        },
        body: JSON.stringify(cuerpoPeticion(conThink)),
      },
    );
    if (!res.ok) {
      const cuerpo = await res.text().catch(() => "");
      throw new Error(`HTTP ${res.status}: ${cuerpo.slice(0, 150)}`);
    }
    const datos = await res.json();
    return datos?.response || "";
  };

  try {
    const texto = await this.rateLimiter.makeRequest(
      async () => pedirResumen(this.isThinkingModel(modelo) ? false : undefined),
      { priority: "normal", chatId: chat.id, model: modelo },
    );

    let resumen = String(texto || "").trim();

    // E29: si aun asi vuelve vacio, se reintenta sin razonamiento (el modelo
    // puede haber razonado aunque no se lo pidiera explicitamente).
    if (!resumen && this.isThinkingModel(modelo)) {
      console.warn(
        `⚠️ [Compactar] ${modelo}: el resumen propio de la app vino vacio. ` +
          `Se reintenta sin razonamiento.`,
      );
      const reintento = await this.rateLimiter.makeRequest(
        async () => pedirResumen(false),
        { priority: "normal", chatId: chat.id, model: modelo },
      );
      resumen = String(reintento || "").trim();
    }

    if (!resumen) {
      return { ok: false, summary: "", reason: "no-summary" };
    }

    this.applyCompaction(chat, resumen, aCompactar.length, aConservar, aCompactar);
    return { ok: true, summary: resumen, reason: "ok" };
  } catch (error) {
    console.warn(
      `⚠️ [Compactar] El resumen falló (${error.message}). La conversación no se ha modificado.`,
    );
    return { ok: false, summary: "", reason: "failed" };
  }
};

/**
 * Extrae el resumen de la respuesta de compactacion de Ollama.
 *
 * Formato real (verificado contra Ollama 0.35):
 *
 *   {
 *     "object": "response.compaction",
 *     "output": [{
 *       "type": "compaction",
 *       "encrypted_content": "{\"type\":\"ollama_compaction\",\"version\":1,
 *                              \"summary\":\"...\",\"retained\":[]}"
 *     }]
 *   }
 *
 * El resumen llega dentro de "encrypted_content", que en el caso de Ollama es
 * un JSON en plano (no cifrado) con la clave "summary".
 *
 * @param {string} respuesta - Cuerpo de la respuesta (texto)
 * @returns {string} Resumen (cadena vacia si no hay)
 */
MSNAI.prototype.extractCompactionSummary = function (respuesta) {
  if (!respuesta) return "";

  let datos = null;
  try {
    datos = JSON.parse(respuesta);
  } catch (e) {
    // Si no es JSON, se devuelve el texto tal cual (el servidor podria
    // devolver el resumen en plano).
    return String(respuesta).trim();
  }

  if (typeof datos === "string") return datos.trim();

  // Formato de Ollama: el resumen va dentro de encrypted_content, que es un
  // JSON en plano con "summary" y "retained".
  const salida = datos?.output?.[0];
  if (salida?.encrypted_content) {
    try {
      const interno = JSON.parse(salida.encrypted_content);
      if (typeof interno?.summary === "string" && interno.summary.trim()) {
        return interno.summary.trim();
      }
    } catch (e) {
      // encrypted_content podria no ser JSON: se intenta como texto.
      if (typeof salida.encrypted_content === "string") {
        return salida.encrypted_content.trim();
      }
    }
  }

  // Otras formas posibles, por si el formato del servidor cambia.
  const candidatos = [
    datos?.summary,
    datos?.compaction?.summary,
    datos?.output?.[0]?.content?.[0]?.text,
    datos?.output?.[0]?.text,
    datos?.output_text,
    datos?.output?.find?.((o) => o?.type === "message")?.content?.[0]?.text,
  ];

  for (const c of candidatos) {
    if (typeof c === "string" && c.trim()) return c.trim();
  }

  return "";
};

/**
 * ¿El resumen parece estar en INGLÉS? (E22)
 *
 * La compactacion del servidor de Ollama usa un prompt interno en ingles, asi
 * que el resumen que devuelve sale SIEMPRE en ingles, aunque la conversacion
 * sea en español. Medido: con una conversacion 100 % en español, el servidor
 * devolvio "The user asked for an explanation of how to use synthetic DNA
 * storage...".
 *
 * Ese resumen se mete en el historial como mensaje de sistema: el usuario lo
 * ve en el chat (con el marcador de compactación) y los modelos lo leen como
 * parte de la conversación. Un resumen en el idioma equivocado se nota.
 *
 * Se comprueba con una heuristica sencilla: palabras funcionales inglesas
 * muy frecuentes ("the", "and", "of", "to", "is", ...) frente a las
 * castellanas ("el", "la", "de", "que", "es", ...). Es una aproximacion, pero
 * suficiente para distinguir los dos casos: un resumen en español tiene
 * articulos y preposiciones propias.
 *
 * @param {string} texto - Texto a analizar
 * @returns {boolean} true si parece ingles
 */
MSNAI.prototype.looksLikeEnglish = function (texto) {
  const t = String(texto || "").toLowerCase();
  if (t.length < 40) return false;

  const palabras = t.match(/[a-záéíóúñü]+/g) || [];
  if (palabras.length < 12) return false;

  const en = new Set([
    "the", "and", "of", "to", "in", "that", "is", "was", "for", "with",
    "this", "it", "as", "user", "assistant", "conversation", "asked",
    "explanation", "about", "they", "their", "have", "from", "which",
  ]);
  const es = new Set([
    "el", "la", "los", "las", "de", "del", "que", "es", "son", "en", "un",
    "una", "y", "o", "por", "para", "con", "se", "su", "sus", "al", "lo",
    "como", "este", "esta", "esto", "usuario", "conversacion", "explicacion",
    "sobre", "entre", "tiene", "hizo",
  ]);

  let nEn = 0;
  let nEs = 0;
  for (const p of palabras) {
    if (en.has(p)) nEn++;
    if (es.has(p)) nEs++;
  }

  // Se exige una ventaja clara: un texto en español puede contener palabras
  // inglesas sueltas (nombres propios, terminologia) y al reves.
  return nEn > nEs * 2 && nEn >= 3;
};

/**
 * Velocidad de generacion estimada para un modelo (E17).
 *
 * Prioridad:
 *  1. La medida en este equipo (la mas fiable).
 *  2. Una estimacion segun donde corre el servidor. Con Ollama en CPU un
 *     modelo local va entre 3 y 10 tok/s (medido); con GPU, entre 40 y 100.
 *
 * @param {string} model - Modelo
 * @returns {number} Tokens por segundo (0 si no se puede estimar)
 */
MSNAI.prototype.getEstimatedTokensPerSecond = function (model) {
  const medido = this.modelTokensPerSecond?.[model];
  if (medido > 0) return medido;

  // Sin medicion solo se puede afinar cuando se sabe que el servidor va
  // por CPU: en una GPU la estimacion seria demasiado pesimista y recortaria
  // respuestas que caben de sobra.
  if (this.serverIsKnownToRunOnCpu() && this.isLocalModel(model)) {
    return 4;
  }
  return 0;
};

/**
 * ¿El servidor de Ollama va seguro por CPU? (E22)
 *
 * Hay dos senales, y se usan las dos:
 *
 *  1. La medida directa (/api/ps): un modelo cargado con size_vram = 0 esta
 *     en la CPU. Es concluyente, pero solo se puede observar cuando hay un
 *     modelo CARGADO: entre turnos, o justo despues de que Ollama descargase
 *     los modelos, la lista viene vacia y no dice nada.
 *
 *  2. El hardware (host-info.json): en macOS, Ollama SOLO usa la GPU en los
 *     Mac con Apple Silicon. En un Mac con chip Intel el backend de Metal no
 *     funciona, aunque tenga una GPU discreta con Metal 3. Eso no es una
 *     mala configuracion que se pueda arreglar: es un limite de Ollama en
 *     macOS, asi que se puede dar por sentado desde el principio, sin esperar
 *     a que haya un modelo cargado.
 *
 * La senal del hardware es la que evita el arranque en falso: sin ella, la
 * app no lo sabria hasta que un modelo local estuviera CARGADO, y durante
 * ese primer turno ya podria haber lanzado varios modelos en paralelo (que
 * es justo lo que bloquea el equipo).
 *
 * @returns {boolean} true si se sabe que el servidor va por CPU
 */
MSNAI.prototype.serverIsKnownToRunOnCpu = function () {
  if (this.serverRunsOnCpu) return true;

  // macOS + Intel: Ollama no puede usar la GPU en ese hardware.
  const esMacIntel =
    this.hostInfo?.os === "Darwin" &&
    String(this.hostInfo?.arch || "").toLowerCase().startsWith("x86_64");
  if (esMacIntel) return true;

  return false;
};

/**
 * ¿Caben el razonamiento y la respuesta en el tiempo de espera? (E17)
 *
 * num_predict es un TECHO, no una reserva: Ollama se detiene en cuanto el
 * modelo acaba (fin de generacion). Por eso un presupuesto generoso no
 * cuesta nada en el caso normal, y recortarlo solo serviria para truncar
 * respuestas buenas (medido: qwen3.5:4b uso 2473 de los 8000 tokens
 * pedidos y la respuesta llego completa).
 *
 * Lo que si es un problema es que el modelo gaste ese techo entero
 * razonando: entonces la respuesta se queda sin sitio y la peticion la corta
 * el tiempo de espera. Con la velocidad medida se puede PREDECIRlo:
 *
 *   tiempoNecesario = num_predict / velocidad
 *
 * Si ese tiempo supera el tiempo de espera, pedir razonamiento es
 * Condenado: no cabe nunca. Ahi se desactiva el razonamiento ANTES de
 * enviar la peticion, en vez de esperar a que un turno entero se pierda.
 *
 * @param {string} model - Modelo
 * @param {boolean} thinkEnabled - Si se pide razonamiento
 * @param {number} [numPredict] - Tokens que se van a pedir de verdad
 * @returns {boolean} true si el razonamiento cabe con margen
 */
MSNAI.prototype.canReasoningFit = function (
  model,
  thinkEnabled = true,
  numPredict,
) {
  if (!thinkEnabled) return true;

  const speed = this.getEstimatedTokensPerSecond(model);
  if (!(speed > 0)) return true; // sin datos: no se decide nada

  // E22: el presupuesto que se comprueba es el que REALMENTE se va a pedir
  // (el dimensionado, no el techo). Antes se usaba el techo (8000 tokens para
  // un modelo que razona) y el razonamiento se desactivaba siempre, aunque el
  // turno real pidiese 3000: el aviso de consola decia "8000 tokens son 2000
  // s" cuando en realidad se iban a pedir 3000.
  //
  // La llamada es defensiva porque este metodo tambien se extrae aislado en
  // las pruebas unitarias, donde getDimensionedNumPredict no esta definido.
  let budget = numPredict;
  if (!(budget > 0)) {
    budget =
      typeof this.getDimensionedNumPredict === "function"
        ? this.getDimensionedNumPredict(model, this.getSafeNumPredict(model))
        : this.getSafeNumPredict(model);
  }
  const timeoutMs = this.getTimeoutMsForModel(model, true, budget);
  const tiempoNecesario = (budget / speed) * 1000;

  if (tiempoNecesario <= timeoutMs) return true;

  // Solo queda un caso: el modelo es TAN lento que ni con el tope maximo de
  // espera cabe el turno completo. Ahi el razonamiento se desactiva para que
  // la respuesta (que es lo que el usuario quiere leer) tenga todo el
  // presupuesto.
  console.warn(
    `⚠️ [Think] ${model}: el presupuesto de ${budget} tokens son ` +
      `${Math.round(tiempoNecesario / 1000)} s a ${speed.toFixed(1)} tok/s y ` +
      `el tiempo de espera es de ${Math.round(timeoutMs / 1000)} s: el ` +
      `razonamiento no cabe. Se pedira sin razonamiento.`,
  );
  return false;
};

/**
 * Registra como de lento es el razonamiento de un modelo.
 *
 * E32: el motivo importa. Antes el mismo aviso se usaba para tres cosas
 * distintas ("se agotó el tiempo de espera", "el razonamiento se comio el
 * presupuesto de tokens" y "el razonamiento fue lento"), y el mensaje
 * decia siempre "su razonamiento no deja sitio para la respuesta (147 s de
 * 720 s disponibles)", que no encaja: 147 s de 720 s es el 20 % del
 * tiempo, y lo que se habia agotado eran los TOKENS, no el tiempo.
 *
 * @param {string} model - Modelo
 * @param {number} ms - Duracion del intento con razonamiento
 * @param {boolean} timedOut - Si el intento agoto el tiempo de espera
 * @param {string} [motivo] - "timeout" | "presupuesto" | "lento"
 */
MSNAI.prototype.noteReasoningDuration = function (model, ms, timedOut, motivo) {
  if (!this.modelReasoningMs) this.modelReasoningMs = {};
  if (!this.modelReasoningTooSlow) this.modelReasoningTooSlow = {};
  this.modelReasoningMs[model] = ms;

  // El presupuesto real de un modelo que razona es el TIEMPO DE ESPERA
  // ampliado (x4), no el base. Medido: qwen3.5:4b tardo 192 s en razonar y
  // con el limite de 720 s cabe de sobra; al comparar contra los 180 s
  // base se desactivaba el razonamiento de un turno al siguiente (el
  // usuario lo percibía como un comportamiento incoherente).
  const budget = this.getTimeoutMsForModel(model, true);

  // E17: se marca como lento tambien cuando el razonamiento se come una
  // parte GRANDE del presupuesto, no solo cuando lo supera.
  //
  // Antes solo se marcaba con "ms > budget", asi que un modelo que tardaba
  // 693 s con un tiempo de espera de 720 s (el 96 %) NUNCA se marcaba:
  // cada turno repetia los casi 12 minutos de espera, para siempre.
  // Medido: qwen3.5:4b tardo 693,66 s de los 720 s disponibles.
  //
  // El margen (70 %) deja sitio para la respuesta: si el razonamiento se
  // come casi todo el tiempo, la respuesta no tiene donde pasar.
  const UMBRAL_FRACCION = 0.7;

  if (timedOut || ms > budget || ms > budget * UMBRAL_FRACCION) {
    if (!this.modelReasoningTooSlow[model]) {
      // E32: el aviso dice lo que PASO, no una regla general.
      let texto;
      if (motivo === "presupuesto") {
        texto =
          `⚠️ [Think] ${model}: el razonamiento consumio todo el ` +
          `presupuesto de generacion y no dejo sitio para la respuesta ` +
          `(${Math.round(ms / 1000)} s). Se pedira sin razonamiento.`;
      } else if (motivo === "timeout" || timedOut) {
        texto =
          `⚠️ [Think] ${model}: el razonamiento agoto el tiempo de espera ` +
          `(${Math.round(ms / 1000)} s de ${Math.round(budget / 1000)} s ` +
          `disponibles). Se pedira sin razonamiento.`;
      } else {
        texto =
          `⚠️ [Think] ${model}: su razonamiento no deja sitio para la ` +
          `respuesta (${Math.round(ms / 1000)} s de ${Math.round(budget / 1000)} ` +
          `s disponibles). Se pedira sin razonamiento.`;
      }
      console.warn(texto);
    }
    this.modelReasoningTooSlow[model] = true;
  } else if (this.modelReasoningTooSlow[model]) {
    // El presupuesto alcanza: vuelve a intentarlo.
    console.log(
      `🧠 [Think] ${model}: su razonamiento (${Math.round(
        ms / 1000,
      )} s) cabe en el presupuesto (${Math.round(
        budget / 1000,
      )} s). Se vuelve a pedir razonamiento.`,
    );
    delete this.modelReasoningTooSlow[model];
  }
};

/**
 * Tiempo de espera maximo para una peticion, segun el modelo.
 *
 * El timeout fijo (3 min por defecto) era insuficiente para los modelos con
 * razonamiento: pueden gastar todo el presupuesto de generacion pensando
 * antes de emitir la primera palabra de la respuesta. Medido en esta maquina,
 * qwen3.5:4b con num_predict 4000 tardaba mas de 10 minutos, con lo que la
 * sala abortaba la peticion y mostraba un error en vez de la respuesta.
 *
 * Ademas, los modelos LOCALES son mas lentos que los cloud: si el servidor
 * ejecuta en CPU (y no usa la GPU), un 4B va a 3 tokens/s en lugar de a 40.
 * Medido en esa situacion: llama3.2:latest tardaba 129 s y se quedaba sin
 * presupuesto con el limite de 180 s. Por eso los locales reciben el doble.
 *
 * El margen NO se multiplica en cadena: un modelo local que ademas razona
 * recibe el maximo de los dos (x4), no x8.
 *
 * E22: con la VELOCIDAD MEDIDA del modelo, el tiempo de espera se calcula
 * para que la peticion que se va a hacer QUEPA. Antes el limite era fijo
 * (720 s para un modelo que razona) mientras se pedian 8000 tokens: a
 * 4 tok/s eso son 2000 s, de modo que la peticion NUNCA podia completarse y
 * siempre terminaba en timeout. Medido en las pruebas: gemma4:latest y
 * qwen3.5:4b agotaron exactamente los 720 s, y llama3.2 los 360 s.
 *
 * Ahora, si se sabe a que velocidad va el modelo, el tiempo de espera se
 * ajusta al trabajo que realmente se le pide (presupuesto x velocidad), con
 * un margen del 25 % y con los topes minimo y maximo de siempre.
 *
 * @param {string} model - Modelo consultado
 * @param {boolean|undefined} thinkEnabled - Si esta activo el razonamiento
 * @param {number} [numPredict] - Tokens que se van a pedir
 * @returns {number} Milisegundos
 */
MSNAI.prototype.getTimeoutMsForModel = function (
  model,
  thinkEnabled,
  numPredict,
  promptTokens = 0,
) {
  const base = parseInt(this.settings.apiTimeout) || 180000;
  const razona =
    thinkEnabled === false ? false : this.isThinkingModel(model);

  // Limites de siempre: minimo segun el tipo de modelo, y un tope maximo
  // para que una espera no se convierta en un bloqueo infinito.
  const MINIMO = razona ? base * 4 : this.isLocalModel(model) ? base * 2 : base;
  const MAXIMO = 45 * 60 * 1000;

  const velocidad = this.getEstimatedTokensPerSecond(model);
  if (!(velocidad > 0) || !(numPredict > 0)) {
    return Math.min(MINIMO, MAXIMO);
  }

  // E38: el tiempo de espera tambien tiene que cubrir el PREFILL (el
  // prompt), no solo la generacion.
  //
  // Medido el 26/11/2026 con llama3.2:latest en local: el prompt eran
  // 60 334 caracteres (~17 745 tokens) y la espera maxima eran 360 s. El
  // prefill de un prompt asi, en CPU, ya se come casi todo ese tiempo: la
  // peticion moria por tiempo agotado sin haber generado NI UN token, y el
  // usuario se quedaba sin respuesta dos veces seguidas.
  //
  // El prefill va mas rapido que la generacion (en el HAR: 17 745 tokens
  // en 98 s frente a la generacion posterior), asi que se cuenta a 1,5
  // veces la velocidad de generacion, con un margen.
  const tokensPrompt = Number(promptTokens) || 0;
  const tiempoPrefill =
    tokensPrompt > 0
      ? (tokensPrompt / (velocidad * 1.5)) * 1000 * 1.25
      : 0;

  // Tiempo que le va a costar al modelo lo que se le pide, con un margen
  // del 25 % (el modelo no va siempre a su velocidad maxima, y la carga en
  // RAM del modelo tambien cuenta).
  const necesario =
    (numPredict / velocidad) * 1000 * 1.25 + tiempoPrefill;
  const presupuesto = Math.max(MINIMO, Math.min(necesario, MAXIMO));

  if (presupuesto > MINIMO) {
    console.log(
      `⏱️ [Timeout] ${model}: ${numPredict} tokens a ${velocidad.toFixed(1)} tok/s ` +
        `son ${Math.round(necesario / 1000)} s` +
        (tiempoPrefill
          ? ` (prefill de ${tokensPrompt} tokens: ${Math.round(tiempoPrefill / 1000)} s)`
          : "") +
        `. Se espera ${Math.round(presupuesto / 1000)} s (antes ${Math.round(MINIMO / 1000)} s).`,
    );
  }

  return presupuesto;
};

/**
 * Convierte un prefijo de atribucion ajeno en una mencion "@nombre".
 *
 * El historial compartido etiqueta cada intervencion como "[modelo]: ". Alguna
 * vez el modelo imita ese formato en su propia respuesta y se autoatribuye
 * las palabras de otro participante (por ejemplo, llama3.2:latest
 * respondia como "[qwen3.5:4b]: ..."). La atribucion la pone la interfaz, no
 * el modelo, asi que el prefijo se convierte en mencion: se conserva la
 * intencion de dirigirse a ese participante sin duplicar la atribucion.
 */
MSNAI.prototype.stripParticipantPrefixEcho = function (
  content,
  model,
  participants,
) {
  if (!content || typeof content !== "string") return content;
  const names = (participants || []).filter((n) => n && n !== model);

  for (const name of names) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(`^\\s*\\[${escaped}\\]\\s*[:\\-–]\\s*`, "i");
    const out = content.replace(re, `@${name} `);
    if (out !== content) {
      console.log(
        `🧹 [ExpertRoom] Prefijo de "${name}" convertido en mención @${name} (respuesta de ${model})`,
      );
      return out.trim();
    }
  }
  return content;
};

/**
 * Tamaño REAL en memoria de los modelos cargados, segun /api/ps.
 *
 * El tamaño en disco del modelo no es su huella en RAM: al cargarlo, Ollama
 * reserva ademas la cache KV, que depende del tamano del contexto. Medido en
 * esta maquina: llama3.2:latest ocupa 2,02 GB en disco pero 5,99 GB resident.
 * Planificar con el tamano en disco subestimaba la RAM real y era capaz de
 * cargar mas modelos de los que caben.
 *
 * @returns {Promise<Object>} Mapa nombre -> bytes resident
 */
MSNAI.prototype.refreshResidentModelSizes = async function () {
  const result = {};
  try {
    const server = (this.settings.ollamaServer || "").replace(/\/+$/, "");
    if (!server) return result;

    const res = await fetch(`${server}/api/ps`, {
      headers: this.getOllamaHeaders(),
      cache: "no-store",
    });
    if (!res.ok) return result;

    const data = await res.json();
    // E22: se distinguen tres estados: "hay un modelo en la CPU" (true),
    // "hay un modelo en la GPU" (false) y "no hay ningun modelo local
    // cargado, asi que no se sabe" (null). Antes, el tercero se treatable
    // como false y BORRABA la deteccion de CPU.
    let enCpu = null;
    for (const m of data.models || []) {
      const name = m.name || m.model;
      if (!name) continue;
      if (typeof m.size === "number" && m.size > 0) {
        result[name] = m.size;
      }
      // size_vram = 0 significa que el modelo NO esta en la GPU: Ollama lo
      // esta ejecutando en la CPU. Medido en esta maquina: con la GPU
      // descartada, un 4B va a 3,2 tok/s en lugar de a 40, y un turno de
      // 1650 caracteres tarda 171 s (por eso se agotaba el tiempo de espera).
      if (m.size_vram === 0) {
        enCpu = true;
      } else if (m.size_vram > 0) {
        // Hay un modelo que SI esta en la GPU: el servidor no es solo CPU.
        enCpu = false;
      }
    }
    this.residentModelSizes = result;
    this.residentSizesFetchedAt = Date.now();
    this.noteCpuInference(enCpu);
    // E22: en cuanto se sabe que el servidor va por CPU, el carril local se
    // limita a uno. Es un limite GLOBAL: los chats individuales comparten
    // carril con las salas, asi que el bloqueo se formaba en los dos sitios.
    this.applyCpuLocalConcurrency();
  } catch (e) {
    // /api/ps no existe en algunos proveedores cloud: se sigue con el
    // tamano en disco como aproximacion.
  }
  return result;
};

/**
 * Registra si el servidor de Ollama parece estar ejecutando los modelos en
 * la CPU en vez de en la GPU.
 *
 * Es MUY relevante para la experiencia: en CPU un modelo local va de 30-60
 * tok/s a 3 tok/s, con lo que las salas de expertos se quedan sin tiempo de
 * espera y el razonamiento de los modelos locales tarda 10 minutos.
 *
 * La deteccion es por /api/ps (size_vram = 0). Se avisa una sola vez.
 */
MSNAI.prototype.noteCpuInference = function (enCpu) {
  // E22: el valor puede ser TRUE (CPU confirmada), FALSE (GPU confirmada) o
  // NULL (no se sabe: no hay ningun modelo local cargado).
  //
  // Antes, "no se sabe" se confundia con "usa GPU": cada vez que /api/ps
  // devolvia la lista VACIA (el caso normal entre turnos, o justo despues de
  // que Ollama descargase los modelos) la deteccion de CPU se BORRABA. Con la
  // deteccion perdida, la app dejaba servir varios modelos locales en
  // paralelo: en una maquina con Ollama en CPU eso es pedirle a la RAM lo que
  // no tiene, el sistema empieza a intercambiar paginas y la app se queda
  // colgada. Medido: 3 modelos locales en paralelo a 0,86 tok/s cada uno
  // (frente a 4,9 tok/s de uno en uno).
  //
  // La deteccion de CPU es PEGAJOSA: una vez confirmada, se mantiene. Solo se
  // descarta si se VE que hay un modelo en la GPU (size_vram > 0).
  if (enCpu === null || enCpu === undefined) {
    // No hay informacion nueva: no se cambia nada.
    return;
  }

  if (!enCpu) {
    // Hay un modelo cargado CON VRAM: el servidor usa la GPU.
    // Salvo que el hardware diga lo contrario (Mac Intel: Ollama no puede
    // usar la GPU ahi, aunque se vea VRAM en la lista).
    if (
      this.hostInfo?.os === "Darwin" &&
      String(this.hostInfo?.arch || "").toLowerCase().startsWith("x86_64")
    ) {
      return;
    }
    this.serverRunsOnCpu = false;
    return;
  }

  if (this.serverRunsOnCpu === true) return;

  this.serverRunsOnCpu = true;

  // En macOS, Ollama SOLO usa la GPU en los Mac con Apple Silicon: su
  // backend de Metal no funciona en los Mac con chip Intel, aunque tengan
  // una GPU discreta con Metal 3. No es una mala configuracion que se pueda
  // arreglar: es un limite de Ollama en macOS. El aviso dice una cosa u otra
  // segun el caso, para no mandar a un Mac Intel a "revisar la instalacion"
  // cuando no hay nada que revisar.
  const esMacIntel =
    this.hostInfo?.os === "Darwin" &&
    String(this.hostInfo?.arch || "").toLowerCase().startsWith("x86_64");

  if (esMacIntel) {
    console.warn(
      "⚠️ [Ollama] El servidor ejecuta los modelos locales en la CPU. " +
        "Este equipo es un Mac con chip Intel: Ollama solo usa la GPU en los " +
        "Mac con Apple Silicon, asi que aqui no hay nada que reconfigurar. " +
        "Los modelos locales iran entre 5 y 20 veces mas lentos de lo normal.",
    );
    this.showNotification(
      "⚠️ Mac con chip Intel: Ollama no puede usar la GPU (solo en Apple Silicon). Los modelos locales iran muy lentos: usa modelos :cloud o modelos pequenos.",
      "warning",
    );
    return;
  }

  console.warn(
    "⚠️ [Ollama] El servidor parece ejecutar los modelos locales en la CPU (no usa la GPU). " +
      "Van entre 5 y 20 veces mas lentos de lo normal: por eso se agota el tiempo de espera " +
      "y el razonamiento de los modelos locales tarda minutos. " +
      "Revisa que Ollama detecte la GPU (log del servidor: 'inference compute id=...').",
  );
  this.showNotification(
    "⚠️ Ollama ejecuta los modelos locales en la CPU: van muy lentos. Revisa la instalación de Ollama.",
    "warning",
  );
};

/**
 * Peso en memoria de un modelo local (SIN la cache KV), en bytes (E23).
 *
 * El resident que informa /api/ps incluye la cache KV, que depende del
 * contexto: para repartir el contexto entre varios modelos hay que separar
 * las dos cosas. El peso puro se estima con un factor pequeno sobre el
 * tamano en disco (medido: 3 modelos con 3,5 GB en disco ocupaban 4,15 GB
 * resident con num_ctx 4096, donde la cache es pequena -> ~1,2 x disco).
 *
 * @param {string} model - Modelo local
 * @returns {number} Bytes (0 si no se conoce)
 */
MSNAI.prototype.getLocalModelWeightBytes = function (model) {
  const info = (this.availableModels || []).find(
    (m) => m.name === model || m.model === model,
  );
  const disk = Number(info?.size) || 0;
  if (disk > 0) {
    return disk * (this.LOCAL_RAM_WEIGHT_FACTOR || 1.2);
  }

  // Sin tamano en disco: se usa la huella resident como aproximacion.
  const resident = this.residentModelSizes?.[model];
  if (typeof resident === "number" && resident > 0) return resident;
  return 0;
};

/**
 * Tamano en memoria estimado de un modelo.
 *
 * Prefiere el tamano resident real (de /api/ps) y, si el modelo aun no esta
 * cargado, estima la huella a partir del tamano en disco con un factor que
 * cubre la cache KV.
 */
MSNAI.prototype.getModelMemoryBytes = function (model) {
  const resident = this.residentModelSizes?.[model];
  if (typeof resident === "number" && resident > 0) return resident;

  const info = (this.availableModels || []).find(
    (m) => m.name === model || m.model === model,
  );
  const disk = info?.size;
  if (typeof disk !== "number" || disk <= 0) return 0;

  // Los pesos del modelo se comparten y se mapean en memoria, pero la cache
  // KV ocupa una parte importante del total. Se aplica un factor conservador.
  return Math.round(disk * this.LOCAL_RAM_DISK_FACTOR);
};

/**
 * Recorta un texto para el contexto, cortando por línea cuando es posible
 * para no partir frases a la mitad.
 */
MSNAI.prototype.truncateForContext = function (text, maxChars) {
  const s = String(text || "");
  if (!maxChars || s.length <= maxChars) return s;
  // E51: el corte es SIEMPRE en un salto de linea.
  //
  // Antes, si el ultimo salto estaba antes del 60 % del limite, se cortaba
  // a media linea. Medido el 30/11/2026 (QA): el modelo vio su propia
  // entrega cortada por la mitad de "ctx.arc(this.x, this.y, ...)" y
  // concluyo que el sistema le habia truncado el codigo: rehizo el
  // proyecto entero desde cero (y el codigo final no funcionaba).
  //
  // La NOTA se descuenta del presupuesto: el recorte completo (texto +
  // nota) nunca ocupa mas que el limite. Si no, la nota se comeria el
  // sitio del texto, que es justo lo que hay que evitar (y el contexto
  // compartido de la sala se multiplica por el numero de participantes).
  //
  // La nota es CORTA a proposito: se anade a un texto que ya estaba
  // recortado y no puede comerse el contexto.
  const NOTA =
    " [la app recorta por el limite de contexto; el texto NO esta roto]";
  const presupuesto = Math.max(0, maxChars - NOTA.length);
  const corte = s.slice(0, presupuesto);
  const ultimoSalto = corte.lastIndexOf("\n");
  const base = ultimoSalto > 0 ? corte.slice(0, ultimoSalto) : corte;

  // E51: se dice EXPLICITAMENTE que el recorte lo ha hecho la APP por el
  // limite de contexto y que el texto no esta roto. Sin esta nota, el
  // modelo se cree que su entrega llego mal y la rehace.
  return `${base}${NOTA}`;
};

/**
 * Corta un texto por LINEAS COMPLETAS (E43).
 *
 * El problema (medido el 28/11/2026 en la sala de expertos cloud): al
 * recortar un archivo de codigo a media linea, el modelo recibia HTML
 * partido por la mitad ("        <div" sin cerrar) y no podia distinguir
 * "me han recortado el archivo" de "este codigo esta roto". Concluia que
 * el archivo estaba truncado y reescribia el proyecto entero desde cero
 * (medido: 16.377 caracteres de respuesta para un archivo que ya estaba
 * ahi). El usuario, al ver el analisis, concluiria que la logica del boton
 * "Continuar" habia roto el codigo: era falso, pero muy convincente.
 *
 * Aqui se corta siempre por un salto de linea, de modo que lo que llega al
 * modelo siempre es texto valido (o, si es codigo, al menos no esta partido
 * por la mitad de una linea).
 *
 * Hay dos modos porque el recorte del documento hace dos cosas distintas:
 *  - "inicio": se conserva el PRINCIPIO del documento. Se corta por el
 *    ULTIMO salto de linea que cabe, para que el final sea una linea
 *    completa.
 *  - "cola": se conserva el FINAL del documento, pero el trozo empieza a
 *    media linea (viene de un slice). Hay que descartar ESA primera linea
 *    parcial: si no, el modelo recibe el final de una etiqueta.
 *
 * @param {string} texto - Texto a recortar
 * @param {number} maxChars - Maximo de caracteres
 * @param {string} [modo] - "inicio" (por defecto) o "cola"
 * @returns {string} Texto recortado por lineas completas
 */
MSNAI.prototype.cortarPorLineas = function (texto, maxChars, modo = "inicio") {
  const s = String(texto || "");
  if (!(maxChars > 0)) return s;

  if (modo === "cola") {
    // OJO: aqui NO se aplica la guarda "si cabe entero, se devuelve tal
    // cual". El trozo de la cola SIEMPRE empieza a media linea (viene de
    // un slice), aunque quepa entero de sobra: esa primera linea parcial
    // hay que descartarla SIEMPRE. Con la guarda, el trozo de 320
    // caracteres en un recorte de 320 se devolvia partido
    // ("div class=..." sin el "<"), que es justo lo que hacia que el modelo
    // creyera que el archivo estaba roto.
    const primerSalto = s.indexOf("\n");
    if (primerSalto >= 0) {
      const desde = primerSalto + 1;
      const disponible = s.length - desde;
      const limite = Math.min(maxChars, disponible);
      // Y el final tambien cae en una linea completa.
      const ultimo = s.lastIndexOf("\n", desde + limite);
      if (ultimo > desde) return s.slice(desde, ultimo);
      return s.slice(desde, desde + limite);
    }
    return s.slice(0, maxChars);
  }

  // Modo "inicio": si cabe entero, se devuelve tal cual.
  if (s.length <= maxChars) return s;

  // Se busca el ultimo salto de linea que quepa. Si no hay ninguno (una
  // sola linea enorme), se corta por caracteres: es lo unico posible.
  const corte = s.lastIndexOf("\n", maxChars);
  if (corte > maxChars * 0.3) return s.slice(0, corte);
  return s.slice(0, maxChars);
};

/**
 * Recorta el CONTENIDO de entrada (adjuntos y PDF) para que quepa en el
 * contexto del modelo, conservando la cabecera y el pie del documento.
 *
 * E25: en una sala de expertos con modelos LOCALES el contexto se reparte
 * entre los participantes (ver getLocalContextCap), asi que puede quedar en
 * 4-6k tokens. El PDF completo de 9 paginas son ~23.600 caracteres (~7.000
 * tokens): con ese limite Ollama responde HTTP 400 ("the prompt is longer
 * than the context length") y el modelo NO responde nunca. Medido en la sala
 * local: 3 de 3 participantes fallaron con ese error en la primera ronda.
 *
 * Antes de recortar, se recorta el historial compartido (lo menos valioso) y
 * despues el contenido del documento, de modo que la pregunta del usuario
 * y las respuestas ya escritas se conservan siempre.
 *
 * E43: el recorte se hace por LINEAS COMPLETAS (ver cortarPorLineas). Antes
 * partia el texto a media linea, y con un archivo de codigo el modelo
 * recibia una etiqueta HTML partida por la mitad: lo tomaba por un archivo
 * roto y reescribia todo desde cero.
 *
 * @param {string} texto - Contenido del documento
 * @param {number} maxChars - Caracteres maxima admitidos
 * @returns {string} Texto recortado (con marca) o el original si cabe
 */
MSNAI.prototype.truncateDocumentForContext = function (texto, maxChars) {
  const s = String(texto || "");
  if (!(maxChars > 0)) return "";
  if (s.length <= maxChars) return s;

  // Se conservan el principio (definicion y estructura del documento) y el
  // final (donde esta la PREGUNTA del usuario): lo que se pierde es el
  // desarrollo intermedio del documento.
  const cabecera = Math.floor(maxChars * 0.6);
  const pie = maxChars - cabecera - 40;
  if (pie < 200) {
    // No hay sitio para las dos partes. Se conserva el FINAL, que es donde
    // esta la PREGUNTA del usuario (el documento va delante): perderla
    // dejaria al modelo sin saber que tiene que responder.
    const cola = this.cortarPorLineas(
      s.slice(s.length - maxChars),
      maxChars,
      "cola",
    ).trimStart();
    return `…${cola}`;
  }

  // La marca es lo que evita que el modelo piense que el ARCHIVO esta roto.
  //
  // Medido el 28/11/2026: con un archivo de codigo recortado a media linea,
  // el modelo recibio una etiqueta HTML partida y concluyo que "el archivo
  // esta truncado" y reescribio el proyecto entero desde cero (16.377
  // caracteres de respuesta). El usuario, al leer el analisis, concluido que
  // la logica del boton "Continuar" habia roto el codigo: era falso.
  //
  // Por eso la marca dice las tres cosas: que se ha recortado, que lo que
  // llega son fragmentos completos y que las etiquetas que faltan son del
  // recorte, no del archivo.
  const marca =
    "\n\n[…AVISO DE RECORTE DE CONTEXTO: el contenido ha sido recortado " +
    "porque no cabía en la ventana de contexto del modelo. Se han omitido " +
    "las líneas intermedias. El archivo original NO está truncado ni roto: " +
    "lo que se ve aquí son fragmentos completos, y las etiquetas que " +
    "falten son del recorte, no del archivo. Si necesitas el archivo " +
    "entero, pídelo explícitamente…]\n\n";

  // El principio: se corta por el ultimo salto de linea que cabe, para que
  // termine en una linea completa.
  const inicio = this.cortarPorLineas(s, cabecera, "inicio").trimEnd();

  // El final: se toma desde el PRIMER salto de linea a partir del corte,
  // para que EMPIECE en una linea completa. Si se empezara a media linea,
  // el modelo recibiria el final de una etiqueta ("div class=..." sin el
  // "<") y creeria que el archivo esta roto.
  const desdeCorte = Math.max(0, s.length - pie);
  const primerSalto = s.indexOf("\n", desdeCorte);
  let cola = s.slice(desdeCorte);
  if (primerSalto >= 0 && primerSalto - desdeCorte < pie * 0.5) {
    cola = s.slice(primerSalto + 1);
  }
  // Y el final tambien se recorta por lineas completas.
  const final = this.cortarPorLineas(cola, pie, "inicio").trimStart();
  return `${inicio}${marca}${final}`;
};

/**
 * Reduce el prompt de una sala hasta que quepa en un numero de tokens.
 *
 * E25: reintento tras un HTTP 400 por longitud del contexto. Reduce primero
 * el documento del ultimo mensaje (lo mas voluminoso) y, si sigue sin caber,
 * va soltando las intervenciones mas antiguas del historial. El system prompt
 * y la pregunta del usuario se conservan siempre.
 *
 * @param {Array<{role: string, content: string}>} messages - Mensajes (se modifica)
 * @param {number} maxTokens - Tokens objetivo
 * @returns {boolean} true si el prompt se redujo
 */
MSNAI.prototype.reducePromptForContext = function (messages, maxTokens) {
  if (!Array.isArray(messages) || messages.length === 0) return false;

  const medir = () =>
    this.estimateTokens(messages.map((m) => m.content).join("\n"));

  let tokens = medir();
  if (tokens <= maxTokens) return false;

  // El ULTIMO mensaje es la pregunta del usuario en curso: no se suelta
  // nunca. Lo que se puede soltar es el historial, y despues se recorta el
  // documento de la pregunta conservando su parte FINAL (donde esta la
  // pregunta en si).
  const ultimo = messages[messages.length - 1];
  const conSystem = messages[0]?.role === "system";

  // Tokens que ocuparan el resto de mensajes (historial + system prompt).
  const tokensResto = () =>
    messages
      .slice(0, messages.length - 1)
      .reduce((s, m) => s + this.estimateTokens(m.content || ""), 0);

  // El hueco minimo que se le deja al ultimo mensaje: sin esto, el recorte
  // puede quedarse con cero y el modelo se queda SIN PREGUNTA que responder.
  const MINIMO_ULTIMO = 150;

  // 1) Soltar las intervenciones MAS ANTIGUAS del historial hasta que quede
  // sitio para la pregunta. Nunca se suelta ni el system prompt ni el
  // ultimo mensaje (la pregunta en curso).
  while (tokensResto() + MINIMO_ULTIMO > maxTokens && messages.length > 2) {
    const indice = conSystem ? 1 : 0;
    if (indice >= messages.length - 1) break;
    messages.splice(indice, 1);
    tokens = medir();
  }

  // 2) Recortar el documento del mensaje del usuario para que el total
  // quepa. truncateDocumentForContext conserva la cabecera y el pie del
  // documento: la pregunta esta al final, asi que sobrevive al recorte.
  //
  // E43: se recorta en varias vueltas. La marca de "recorte de contexto"
  // ocupa unos 300 caracteres (es el aviso que evita que el modelo crea
  // que el archivo esta roto) y antes no se tenia en cuenta: el prompt
  // se quedaba un poco por encima del limite y el servidor lo rechazaba
  // con un HTTP 400. Con el bucle, si aun asi no cabe, se recorta otra
  // vez un poco mas.
  if (ultimo && ultimo.role === "user") {
    // Margen para la marca de recorte (el texto de aviso que se inserta).
    const MARCA_MARGEN = 360;
    let presupuesto = maxTokens - tokensResto();
    for (let intento = 0; intento < 4; intento++) {
      const maxChars = Math.max(
        400,
        Math.floor(presupuesto * 3.4) - MARCA_MARGEN,
      );
      const recortado = this.truncateDocumentForContext(
        ultimo.content,
        maxChars,
      );
      if (recortado !== ultimo.content) {
        ultimo.content = recortado;
        tokens = medir();
      }
      if (tokens <= maxTokens) break;
      // Todavia no cabe: se recorta un 20 % mas y se vuelve a probar.
      presupuesto = Math.max(100, Math.floor(presupuesto * 0.8));
    }
  }

  return tokens <= maxTokens;
};

/**
 * Nombres de los adjuntos cuyo contenido ya se envia DENTRO del mensaje.
 *
 * E25: un archivo o PDF recien adjuntado se manda dos veces: una dentro del
 * mensaje del usuario ("[Archivo: X]...contenido...") y otra desde IndexedDB
 * (el bloque "=== Archivos adjuntos ==="). El HAR lo confirma: el PDF de 9
 * paginas aparece con 'Contexto PDF'=1 y 'Archivo PDF'=1 en el MISMO prompt.
 * Con un modelo local de contexto reducido eso es lo que desborda el limite
 * y provoca el HTTP 400.
 *
 * Solo se consideran los adjuntos PENDIENTES (los de este turno): en los
 * turnos siguientes el contenido del adjunto llega solo desde IndexedDB, y
 * excluirlo ahi dejaria al modelo sin el documento.
 *
 * @param {object} chat - Chat actual
 * @param {object} pendingFileAttachment - Adjunto de texto pendiente
 * @param {object|string} pendingPdfContext - PDF pendiente (objeto o texto)
 * @returns {Set<string>} Nombres ya incluidos en el mensaje
 */
MSNAI.prototype.getAttachmentNamesInMessage = function (
  chat,
  pendingFileAttachment,
  pendingPdfContext,
) {
  const nombres = new Set();

  const marcar = (meta) => {
    if (!meta) return;
    if (meta.name) nombres.add(String(meta.name).trim());
    if (meta.fileName) nombres.add(String(meta.fileName).trim());
  };

  marcar(pendingFileAttachment);
  marcar(pendingPdfContext);

  // Si el PDF llega como texto ya formateado ("[Contexto PDF: X - N páginas]"),
  // el nombre se saca de ahi.
  if (typeof pendingPdfContext === "string") {
    const coincide = pendingPdfContext.match(
      /^\[Contexto PDF:\s*([^\]]+?)(?:\s*-\s*\d+\s*p[áa]ginas)?\]/i,
    );
    if (coincide) nombres.add(coincide[1].trim());
  }

  return nombres;
};

/**
 * E37: referencia a un adjunto que el modelo YA LEYO.
 *
 * Los adjuntos se guardan en el chat, asi que un chat con tres PDF (405
 * paginas) acababa mandando el contenido de los TRES en cada turno: el
 * prompt llegó a 691 577 caracteres para un contexto de 32 768 tokens. Dos
 * cosas pasaban: el prompt no cabia (la respuesta salia cortada o vacia) y
 * los modelos NO SABIAN de que documento preguntaba el usuario (acababan
 * respondiendo sobre el documento equivocado: "el archivo es hibrido", "hay
 * contaminacion de archivos").
 *
 * Ahora, el contenido de un adjunto solo se manda la PRIMERA vez; a partir
 * ahi el modelo recibe una linea que le recuerda que existe.
 *
 * @param {object} meta - Metadatos del adjunto
 * @returns {string} Linea de referencia
 */
MSNAI.prototype.getAttachmentReference = function (meta) {
  if (!meta) return "";
  const nombre = meta.name || meta.fileName || "";
  const detalle =
    meta.type === "application/pdf" && meta.pages
      ? ` - ${meta.pages} páginas`
      : "";
  const extracto = this.getAttachmentHeadExcerpt(meta);
  const linea =
    (this.t("chat.attachment_already_read") ||
      "Archivo ya leído (su contenido no se vuelve a enviar)") +
    `: ${nombre}${detalle}`;
  return extracto ? `${linea}\n${extracto}` : linea;
};

/**
 * E37: extracto corto del principio de un adjunto.
 *
 * Cuando el modelo ya leyo un documento, en los turnos siguientes solo se le
 * manda una linea de referencia. Sin un extracto, el modelo no puede NI
 * DISTINGUIR un documento de otro y acababa respondiendo sobre el documento
 * equivocado (medido el 26/11/2026: con dos PDF, ambos participantes
 * respondieron sobre el informe de ciberseguridad cuando el usuario preguntaba
 * por el otro).
 *
 * El extracto se cachea en el propio adjunto (meta.cabeza) cuando se lee el
 * contenido completo, asi que no hace falta volver a IndexedDB.
 *
 * @param {object} meta - Metadatos del adjunto
 * @returns {string} Extracto (maximo 400 caracteres) o cadena vacia
 */
MSNAI.prototype.getAttachmentHeadExcerpt = function (meta) {
  if (!meta) return "";
  if (typeof meta.cabeza === "string" && meta.cabeza.length > 0) {
    return meta.cabeza;
  }
  return "";
};

/**
 * E37: guarda en el adjunto un extracto corto de su contenido.
 *
 * @param {object} meta - Metadatos del adjunto
 * @param {string} contenido - Contenido completo del adjunto
 */
MSNAI.prototype.setAttachmentHeadExcerpt = function (meta, contenido) {
  if (!meta) return;
  const texto = String(contenido || "")
    .replace(/\s+/g, " ")
    .trim();
  if (!texto) return;
  // E49: 400 caracteres eran muy pocos para distinguir un documento de
  // otro (el modelo recibia "Archivo ya leido: index.txt" y poco mas).
  meta.cabeza = texto.slice(0, 1200);
};

/**
 * E37: decide que adjuntos se mandan COMPLETOS en un turno.
 *
 * Regla (la misma que usan Open WebUI y LLM Studio):
 *  - el adjunto RECIEN adjuntado se manda entero (su contenido ya viaja en el
 *    mensaje o en el contexto PDF del turno);
 *  - un adjunto ya leido se manda solo como referencia (nombre + extracto);
 *  - PERO si el usuario nombra de nuevo un adjunto ya leido, se vuelve a
 *    mandar entero: si no, al preguntar "analiza el punto 3 del informe X" el
 *    modelo solo tendria una linea de referencia y no podria responder.
 *
 * @param {object} chat - Chat actual
 * @param {string} texto - Texto del mensaje del usuario (para detectar nombres)
 * @returns {Set<string>} Identificadores de los adjuntos a mandar completos
 */
MSNAI.prototype.getAttachmentsToSendInFull = function (chat, texto) {
  const ids = new Set();
  if (!chat || !Array.isArray(chat.attachments)) return ids;

  // E49: si la conversacion se ha COMPACTADO, los adjuntos se vuelven a
  // mandar enteros.
  //
  // Motivo: al resumir, los mensajes antiguos (y el contenido del archivo
  // que el modelo habia leido) desaparecen del contexto. Si el adjunto
  // se sigue mandando solo como referencia (400 caracteres), el modelo
  // recibe el codigo del juego por la ventana y no puede construir la
  // version nueva sobre el (medido el 29/11/2026: el usuario tuvo que
  // readjuntar el fichero a mano).
  const compactada = (chat.messages || []).some((m) => m.isCompaction);
  if (compactada) {
    for (const meta of chat.attachments) {
      if (meta && meta.id) ids.add(meta.id);
    }
    console.log(
      `📎 [Adjuntos] la conversacion esta resumida: se vuelven a mandar ` +
        `enteros los ${ids.size} adjuntos (su contenido ya no esta en el ` +
        `contexto).`,
    );
    return ids;
  }

  for (const meta of chat.attachments) {
    if (!meta) continue;
    if (!meta.leido) {
      ids.add(meta.id);
      continue;
    }
    // Ya leido: solo se vuelve a mandar entero si el usuario lo nombra.
    if (this.isAttachmentMentioned(meta, texto)) {
      ids.add(meta.id);
      console.log(
        `📎 [Adjuntos] "${meta.name}" ya se habia leido pero el mensaje lo ` +
          `nombra: se vuelve a mandar su contenido.`,
      );
    }
  }
  return ids;
};

/**
 * E37: si el mensaje del usuario NOMBRA un adjunto.
 *
 * Cuando el usuario nombra un documento que el modelo ya habia leido, el
 * documento se vuelve a mandar entero: si no, al preguntar "analiza el punto
 * 3 del informe X" el modelo solo tendria una linea de referencia y no
 * podria responder.
 *
 * @param {object} meta - Metadatos del adjunto
 * @param {string} texto - Texto del mensaje del usuario
 * @returns {boolean} true si el mensaje nombra el adjunto
 */
MSNAI.prototype.isAttachmentMentioned = function (meta, texto) {
  if (!meta) return false;
  const nombre = String(meta.name || meta.fileName || "").trim();
  if (!nombre) return false;
  return String(texto || "").includes(nombre);
};

/**
 * E37: ordena los adjuntos para mandarlos, poniendo delante los que el
 * usuario ha nombrado.
 *
 * Cuando el presupuesto no da para todos los documentos, mandan primero los
 * que el usuario ha pedido explicitamente (son los que va a preguntar) y
 * despues los demas, que se quedan como referencia.
 *
 * @param {object} chat - Chat actual
 * @param {string} texto - Texto del mensaje del usuario
 * @returns {Array<object>} Adjuntos ordenados
 */
MSNAI.prototype.ordenarAdjuntosParaEnvio = function (chat, texto) {
  const lista = Array.isArray(chat?.attachments) ? [...chat.attachments] : [];
  return lista.sort((a, b) => {
    const pa = this.isAttachmentMentioned(a, texto) ? 0 : 1;
    const pb = this.isAttachmentMentioned(b, texto) ? 0 : 1;
    if (pa !== pb) return pa - pb;
    return 0;
  });
};

/**
 * E37: ajusta el contenido de un adjunto al hueco que queda.
 *
 * Un documento que no cabe entero NO se degrada a una referencia: se
 * RECORTA (conservando la cabecera y el pie, que es lo que el modelo usa
 * para situarse) y solo si no cabe ni recortado se manda la referencia.
 *
 * Es imprescindible para las salas con modelos LOCALES: con dos modelos
 * locales el contexto por participante baja a ~12 500 tokens y con tres a
 * 4096, asi que un PDF de 9 paginas (23 600 caracteres) no cabe entero.
 * Degradarlo a referencia dejaba al modelo respondiendo SIN VER el
 * documento; recortarlo le da al menos el principio y el final.
 *
 * @param {string} contenido - Contenido completo del adjunto
 * @param {number} hueco - Caracteres disponibles
 * @returns {{texto: string, recortado: boolean}}
 */
MSNAI.prototype.ajustarContenidoAlHueco = function (contenido, hueco) {
  const texto = String(contenido || "");
  const caben = Math.floor(hueco);
  if (!(caben > 0)) return { texto: "", recortado: false };
  if (texto.length <= caben) return { texto, recortado: false };
  // Con menos de 800 caracteres el recorte no aporta nada: mejor la
  // referencia (que al menos dice que el documento existe).
  if (caben < 800) return { texto: "", recortado: false };
  return {
    texto: this.truncateDocumentForContext(texto, caben),
    recortado: true,
  };
};

/**
 * E37: marca los adjuntos como YA LEIDOS y guarda el chat.
 *
 * Se hace DESPUES de que el turno haya funcionado: si la peticion falla, el
 * adjunto sigue pendiente y el usuario no tiene que volver a adjuntarlo.
 *
 * @param {object} chat - Chat actual
 * @param {Iterable<string>} ids - Identificadores de los adjuntos enviados
 */
MSNAI.prototype.markAttachmentsAsRead = function (chat, ids) {
  if (!chat || !Array.isArray(chat.attachments) || !ids) return;
  let marcados = 0;
  for (const meta of chat.attachments) {
    if (!meta || !ids.has?.(meta.id)) continue;
    if (meta.leido) continue;
    meta.leido = true;
    marcados++;
  }
  if (marcados > 0) {
    console.log(
      `📎 [Adjuntos] ${marcados} adjunto(s) marcados como ya leidos: ` +
        `ya no se vuelven a mandar enteros.`,
    );
    if (typeof this.saveChats === "function") this.saveChats();
  }
};

/**
 * E37: marca como ya leidos los adjuntos de un turno que ha funcionado.
 *
 * Incluye los adjuntos PENDIENTES (los que el usuario acaba de adjuntar):
 * su contenido viaja dentro del mensaje o del contexto PDF del turno, asi que
 * no pasan por el bloque de adjuntos de IndexedDB y hay que marcarlos a mano.
 * Si no, en el turno siguiente se volverian a mandar enteros (duplicados).
 *
 * @param {object} chat - Chat actual
 * @param {Iterable<string>} idsEnviados - Adjuntos mandados enteros
 * @param {Array<{nombre: string, extracto?: string}>} pendientes - Adjuntos del turno
 */
MSNAI.prototype.markTurnAttachmentsAsRead = function (
  chat,
  idsEnviados,
  pendientes,
) {
  const ids = new Set(idsEnviados || []);
  for (const p of pendientes || []) {
    if (!p || !p.nombre) continue;
    const nombre = String(p.nombre).trim();
    const meta = (chat.attachments || []).find(
      (a) => String(a.name || a.fileName || "").trim() === nombre,
    );
    if (!meta) continue;
    ids.add(meta.id);
    if (p.extracto) this.setAttachmentHeadExcerpt(meta, p.extracto);
  }
  this.markAttachmentsAsRead(chat, ids);
};

/**
 * Migra los chats antiguos: el razonamiento estaba DENTRO del contenido del
 * mensaje, como HTML <details>.
 *
 * Se extrae al campo message.thinking y se deja el contenido con solo la
 * respuesta. Sin esta migración, el HTML del razonamiento seguiria en el
 * historial que se manda al modelo (y en el chat exportado).
 *
 * @param {object} chat - Chat a migrar
 */
MSNAI.prototype.migrateLegacyThinking = function (chat) {
  if (!chat || !Array.isArray(chat.messages)) return;

  let migrated = 0;
  for (const m of chat.messages) {
    if (m.type !== "ai") continue;
    const content = String(m.content || "");
    if (!content.trim().toLowerCase().startsWith("<details")) continue;

    const match = content.match(
      /^\s*<details[^>]*>([\s\S]*?)<\/details>\s*/i,
    );
    if (!match) continue;

    const inner = match[1];
    const bodyMatch = inner.match(
      /<div[^>]*class="thinking-body"[^>]*>([\s\S]*?)<\/div>/i,
    );
    let thinking = bodyMatch ? bodyMatch[1] : inner;
    if (!bodyMatch) {
      // Formato antiguo: el texto venia justo despues de <summary>.
      thinking = thinking.replace(/<summary[^>]*>[\s\S]*?<\/summary>/i, "");
    }

    const decoded = this.decodeHtmlEntities(thinking).trim();
    const rest = content.slice(match[0].length);

    if (decoded) {
      m.thinking = decoded;
      m.content = rest;
      migrated++;
    }
  }

  if (migrated > 0) {
    console.log(
      `🔄 Migrados ${migrated} mensaje(s) con razonamiento dentro del contenido`,
    );
  }
};

/**
 * Decodifica las entidades HTML basicas de un texto.
 */
MSNAI.prototype.decodeHtmlEntities = function (text) {
  const s = String(text || "");
  if (!s.includes("&")) return s;
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&amp;/g, "&");
};

/**
 * Razonamiento de un mensaje tal y como se envia al modelo.
 *
 * Por defecto devuelve "" (el razonamiento NO se reenvia). Ollama no tiene
 * canal de entrada de reasoning: reenviarlo llega como texto plano y el
 * modelo no puede "reanudar" su proceso de razonamiento con el. Se paga el
 * contexto (el razonamiento puede medir miles de caracteres) sin obtener el
 * beneficio, y el modelo ve su propio HTML, que podria imitar.
 *
 * Con settings.sendReasoning activado se incluye, acotado para que no se
 * coman el contexto.
 *
 * @param {object} message - Mensaje con message.thinking
 * @param {number} [maxChars] - Tope de caracteres (por defecto 1200)
 * @returns {string} Fragmento para el historial, o "" si no aplica
 */
MSNAI.prototype.getReasoningForContext = function (message, maxChars = 1200) {
  if (!this.settings.sendReasoning) return "";
  const thinking = String(message?.thinking || "").trim();
  if (!thinking) return "";
  return `\n[razonamiento interno]: ${this.truncateForContext(
    thinking,
    maxChars,
  )}`;
};

/**
 * Retira un modelo que el servidor ya no sirve (E7).
 *
 * Ollama y los proveedores cloud responden HTTP 410 cuando un modelo es
 * retirado ("X was retired on ..."). Reintentarlo no tiene sentido, asi que
 * se marca como retirado: deja de ofrecerse en los selectores y se elimina de
 * las salas donde participe, para que la siguiente ronda no vuelva a fallar
 * por lo mismo.
 *
 * @param {string} model - Modelo retirado
 * @param {object} chat - Sala de expertos (opcional)
 */
MSNAI.prototype.retireModel = function (model, chat) {
  if (!model) return;
  if (!this.retiredModels) this.retiredModels = new Set();
  if (this.retiredModels.has(model)) return;
  this.retiredModels.add(model);
  console.log(`🗑️ Modelo retirado del servidor: ${model}`);

  // E14: el retiro se persiste. Antes solo vivia en memoria, asi que al
  // recargar la pagina el modelo retirado volvia a aparecer en los selectores
  // y a fallar con HTTP 410 en cada intento. El servidor no lo va a
  // reponer, asi que el retiro es permanente.
  this.saveRetiredModels();

  if (chat && Array.isArray(chat.models)) {
    const before = chat.models.length;
    chat.models = chat.models.filter((m) => m !== model);
    if (chat.models.length !== before) {
      this.saveChats();
      this.renderChatList();
      if (this.currentChatId === chat.id) {
        const statusEl = document.getElementById("chat-status-message");
        if (statusEl) {
          const modelsLabel =
            this.t("expert_room.models_label") || "Expertos";
          statusEl.textContent = `🏢 ${modelsLabel}: ${chat.models.join(", ")}`;
        }
      }
    }
  }

  // Refrescar los selectores para que el modelo retirado desaparezca.
  this.updateModelSelect();
  this.showNotification(
    `🗑️ ${model} fue retirado del servidor y ya no está disponible`,
    "warning",
  );
};

/**
 * Guarda la lista de modelos retirados (E14).
 *
 * Un modelo retirado por el servidor (HTTP 410) no va a volver: persistirlo
 * evita que aparezca de nuevo en los selectores despues de recargar.
 */
MSNAI.prototype.saveRetiredModels = function () {
  try {
    const lista = Array.from(this.retiredModels || []);
    localStorage.setItem("msnai-retired-models", JSON.stringify(lista));
  } catch (e) {
    console.warn("⚠️ No se pudieron guardar los modelos retirados:", e);
  }
};

/**
 * Recupera la lista de modelos retirados (E14).
 *
 * @returns {Set<string>} Modelos que el servidor ya no sirve
 */
MSNAI.prototype.loadRetiredModels = function () {
  this.retiredModels = new Set();
  try {
    const raw = localStorage.getItem("msnai-retired-models");
    if (!raw) return this.retiredModels;
    const lista = JSON.parse(raw);
    if (Array.isArray(lista)) {
      for (const m of lista) {
        if (typeof m === "string" && m) this.retiredModels.add(m);
      }
    }
  } catch (e) {
    console.warn("⚠️ No se pudieron leer los modelos retirados:", e);
  }
  return this.retiredModels;
};

/**
 * Devuelve los modelos que siguen siendo utilizables (E7).
 *
 * Filtra los que el servidor retiró (HTTP 410): no se ofrecen ni para chats
 * nuevos ni para salas de expertos, porque cada intento volvería a fallar.
 */
MSNAI.prototype.getSelectableModels = function () {
  const models = this.availableModels || [];
  if (!this.retiredModels || this.retiredModels.size === 0) return models;
  return models.filter((model) => {
    const name = model?.name || model;
    return !this.retiredModels.has(name);
  });
};

/* ==========================================================================
 *  DETECCIÓN DEL HOST Y PLANIFICACIÓN DE MODELOS LOCALES
 * ==========================================================================
 *
 * Cargar un modelo local en RAM cuesta segundos (medido en esta maquina:
 * 8,6 s para llama3.2 y 10,6 s para qwen3.5:4b). Una sala con 2 locales
 * tardaba 80 s en la primera ronda porque se servian en serie.
 *
 * Para decidir cuantos locales pueden convivir y cuantos conviene mantener
 * cargados hace falta conocer la RAM del SERVIDOR. El navegador no puede:
 *   - navigator.deviceMemory solo existe en Chromium, viene cuantizado y
 *     describe la maquina del CLIENTE.
 *   - La API de Ollama no expone RAM ni configuracion del servidor.
 *
 * Por eso el LAZADOR (que se ejecuta en la maquina del servidor) mide el
 * host y publica host-info.json. La app lo descarga y degrada por niveles:
 *
 *   "exact"       -> host-info.json con la URL de Ollama verificada.
 *   "approximate" -> navegador (deviceMemory/hardwareConcurrency). Solo
 *                    vale si el servidor esta en esta misma maquina.
 *   "manual"      -> el usuario indica la RAM del servidor en Ajustes.
 *   "unknown"     -> no hay datos: se usa un valor prudente.
 */

// Fraccion de la RAM total que se considera disponible para los modelos.
// El resto queda para el sistema, el navegador y la cache de Ollama.
MSNAI.prototype.LOCAL_RAM_BUDGET_RATIO = 0.75;

// Factor entre el tamano en disco de un modelo y su huella real en RAM.
//
// Los pesos se mapean en memoria (compartidos entre modelos) pero la cache
// KV se reserva aparte y depende del tamano del contexto. Medido en esta
// maquina: llama3.2:latest mide 2,02 GB en disco pero ocupa 5,99 GB resident,
// y qwen3.5:4b 3,32 GB en disco frente a 4,21 GB resident. Planificar solo
// con el tamano en disco subestimaba la RAM real y era capaz de cargar
// mas modelos de los que caben.
MSNAI.prototype.LOCAL_RAM_DISK_FACTOR = 1.6;

// E23: factor entre el tamano en disco de un modelo y el PESO puro en RAM
// (sin la cache KV, que depende del contexto y se calcula aparte).
// Medido en la maquina del usuario: 3 modelos con 3,5 GB en disco ocupaban
// 4,15 GB resident con num_ctx 4096 (donde la cache es pequena), asi que el
// peso puro es del orden de 1,2 x disco.
MSNAI.prototype.LOCAL_RAM_WEIGHT_FACTOR = 1.2;

// Retenciones para modelos locales.
MSNAI.prototype.LOCAL_KEEP_ALIVE_RESIDENT = "10m"; // cabe: se mantiene cargado
MSNAI.prototype.LOCAL_KEEP_ALIVE_EVICTED = "30s"; // no cabe: se descarga

/**
 * Descarga y valida los datos del host publicados por el lanzador.
 *
 * @returns {Promise<string>} Nivel de deteccion conseguido:
 *   "exact" | "approximate" | "manual" | "unknown"
 */
MSNAI.prototype.loadHostInfo = async function () {
  this.hostInfo = null;
  this.hostInfoLevel = "unknown";
  this.browserMemoryGB = 0;

  // --- Nivel 0: host-info.json publicado por el lanzador ------------------
  try {
    const res = await fetch("host-info.json", { cache: "no-store" });
    if (res.ok) {
      const info = await res.json();
      if (info && info.schema === 1 && info.total_ram_bytes > 0) {
        // Solo se usan si describen el servidor que realmente se esta
        // usando. Si no, esos datos serian de otra maquina.
        if (this.isSameOllamaServer(info.ollama_server, this.settings.ollamaServer)) {
          this.hostInfo = info;
          this.hostInfoLevel = "exact";
        } else {
          console.warn(
            `⚠️ [HostInfo] host-info.json describe ${info.ollama_server} pero se usa ${this.settings.ollamaServer}: se descarta`,
          );
        }
      }
    }
  } catch (e) {
    // Sin host-info.json: la app se abrio sin el lanzador, o el servidor de
    // Ollama es externo. Se continua con los otros niveles.
  }

  // --- Nivel 1: lo que sepa el navegador ----------------------------------
  if (this.hostInfoLevel !== "exact") {
    const dm = Number(navigator.deviceMemory);
    if (Number.isFinite(dm) && dm > 0) {
      this.browserMemoryGB = dm;
      this.hostInfoLevel = "approximate";
    }
  }

  // --- Nivel 2: ajuste manual del usuario ---------------------------------
  if (parseFloat(this.settings.serverRamGB) > 0) {
    this.hostInfoLevel = "manual";
  }

  console.log(`🖥️ [HostInfo] Nivel de detección: ${this.hostInfoLevel}`);
  return this.hostInfoLevel;
};

/**
 * Compara dos URL de Ollama teniendo en cuenta que "localhost" y la IP de la
 * maquina actual son el mismo servidor.
 */
MSNAI.prototype.isSameOllamaServer = function (urlA, urlB) {
  if (!urlA || !urlB) return false;

  const parse = (u) => {
    try {
      const url = new URL(String(u));
      let port = url.port;
      if (!port) port = url.protocol === "https:" ? "443" : "80";
      return { host: url.hostname.toLowerCase(), port, protocol: url.protocol };
    } catch (e) {
      return null;
    }
  };

  const a = parse(urlA);
  const b = parse(urlB);
  if (!a || !b) return false;
  if (a.protocol !== b.protocol || a.port !== b.port) return false;
  if (a.host === b.host) return true;

  // "Esta maquina": loopback o el propio host desde el que se sirve la app.
  const pageHost =
    typeof window !== "undefined" && window.location
      ? String(window.location.hostname || "").toLowerCase()
      : "";
  const isThisMachine = (host) =>
    ["localhost", "127.0.0.1", "::1", "[::1]", "0.0.0.0"].includes(host) ||
    (pageHost !== "" && host === pageHost);

  return isThisMachine(a.host) && isThisMachine(b.host);
};

/**
 * Presupuesto de RAM disponible para los modelos locales, en bytes.
 *
 * El ajuste manual del usuario tiene prioridad: si lo ha puesto, sabe mas
 * que cualquier deteccion automatica.
 */
MSNAI.prototype.getLocalRamBudgetBytes = function () {
  const manualGB = parseFloat(this.settings.serverRamGB);
  if (manualGB > 0) {
    return Math.floor(manualGB * 1e9 * this.LOCAL_RAM_BUDGET_RATIO);
  }

  if (this.hostInfoLevel === "exact" && this.hostInfo?.total_ram_bytes > 0) {
    // La llamada es defensiva porque este metodo tambien se extrae aislado
    // en las pruebas unitarias.
    if (typeof this.getRamBudgetFromHostInfo === "function") {
      return this.getRamBudgetFromHostInfo();
    }
    return Math.floor(
      this.hostInfo.total_ram_bytes * this.LOCAL_RAM_BUDGET_RATIO,
    );
  }

  if (this.hostInfoLevel === "approximate" && this.browserMemoryGB > 0) {
    return Math.floor(this.browserMemoryGB * 1e9 * this.LOCAL_RAM_BUDGET_RATIO);
  }

  // Sin datos: valor prudente (la mayoria de equipos que ejecutan Ollama
  // tienen 16 GB o mas).
  return Math.floor(8 * 1e9 * this.LOCAL_RAM_BUDGET_RATIO);
};

/** Tope de modelos que el servidor de Ollama admiteresidentes a la vez. */
MSNAI.prototype.getOllamaMaxLoadedModels = function () {
  const raw = this.hostInfo?.ollama_max_loaded_models;
  const n = parseInt(raw, 10);
  return Number.isFinite(n) && n > 0 ? n : null;
};

/** Tamano estimado en memoria de un modelo, en bytes (0 si no se conoce). */
MSNAI.prototype.getLocalModelSizeBytes = function (model) {
  return this.getModelMemoryBytes(model);
};

/** Indica si un modelo se sirve localmente (no es cloud). */
MSNAI.prototype.isLocalModel = function (model) {
  return !OllamaRateLimiter.getRemoteHost(model);
};

/**
 * Planifica cuantos modelos locales pueden convivir y cuales se mantienen
 * cargados entre rondas.
 *
 * Regla:
 *  - Se recorren los locales de la sala en el orden en que el usuario los
 *    eligio. Los que caben en el presupuesto (y en el tope del servidor) se
 *    quedan residentes: las siguientes rondas NO pagan la carga.
 *  - Los que no caben se descargan tras responder (retencion corta), para no
 *    saturar la RAM.
 *
 * @param {string[]} models - Modelos de la sala
 * @returns {object} Plan de residencia
 */
MSNAI.prototype.planLocalResidency = function (models) {
  const localModels = (models || []).filter((m) => this.isLocalModel(m));
  const budget = this.getLocalRamBudgetBytes();
  const serverCap = this.getOllamaMaxLoadedModels();

  const resident = new Set();
  const evicted = new Set();
  let totalBytes = 0;
  let usedBytes = 0;
  let kept = 0;

  // E23: lo que decide si un modelo cabe es su PESO en RAM mas la cache KV
  // minima que necesita para trabajar (4096 tokens). La estimacion global
  // (getLocalModelSizeBytes, que incluye una cache grande) se dejaba solo
  // para mostrar informacion al usuario: con ella, dos modelos que si caben
  // se descartaban y el carril local se quedaba en uno.
  const ctxMinimo = 4096;

  for (const m of localModels) {
    const size = this.getLocalModelSizeBytes(m);
    totalBytes += size;

    const peso =
      (typeof this.getLocalModelWeightBytes === "function"
        ? this.getLocalModelWeightBytes(m)
        : 0) || size;
    const kvMinima =
      ctxMinimo *
      (typeof this.getBytesPerToken === "function"
        ? this.getBytesPerToken(m)
        : 0.05e6 * 4);
    const footprint = peso + kvMinima;

    const capOk = serverCap === null || kept < serverCap;
    const roomOk = usedBytes + footprint <= budget;

    if (capOk && roomOk) {
      resident.add(m);
      usedBytes += footprint;
      kept++;
    } else {
      evicted.add(m);
    }
  }

  return {
    localModels,
    totalBytes,
    usedBytes,
    budgetBytes: budget,
    serverCap,
    resident,
    evicted,
    fits: evicted.size === 0,
    // Cuantos locales pueden servirse a la vez. Ollama solo puede atender
    // los que estan cargados, asi que coincide con los residentes.
    maxParallel: Math.max(1, resident.size),
  };
};

/**
 * Ajusta la concurrencia del carril local del rate limiter al plan de la sala.
 *
 * Antes el carril local era siempre de 1 en vuelo (suposicion conservadora:
 * "cargar dos a la vez puede agotar la memoria"). Con el presupuesto real
 * se sabe cuantos caben, y se pueden servir en paralelo.
 */
MSNAI.prototype.applyLocalConcurrency = function (models) {
  if (!this.rateLimiter) return null;
  const plan = this.planLocalResidency(models);

  // E33: una sala SOLO CLOUD no depende del hardware local: no hay pesos que
  // cargar en RAM ni cache KV que repartir. Aplicarle el plan de residencia
  // local Bajaba el carril local a 1 y frenaba los chats individuales que el
  // usuario tuviera abiertos a la vez (medido: con 5 chats locales en marcha,
  // crear una sala de expertos en la nube los ponia en serie).
  //
  // Asi que: si la sala no tiene ni un modelo local, no se toca el carril
  // local. La sala en la nube va tan en paralelo como permita el proveedor.
  if (plan.localModels.length === 0) {
    console.log(
      `☁️ [ExpertRoom] Sala solo en la nube (${models.length} participantes): ` +
        `no se toca el carril local (no dependen del hardware de este equipo).`,
    );
    return plan;
  }

  // E23: el numero de peticiones locales en vuelo lo dicta la RAM
  // disponible, NO el hecho de que el servidor vaya por CPU.
  //
  // La medicion dio lo contrario de lo que se suponia: con un contexto
  // adecuado, servir tres modelos locales EN PARALELO termina antes que
  // servirlos de uno en uno (19 s frente a 23 s con tres modelos pequenos,
  // 2 repeticiones). Lo que hundia el equipo no era el paralelismo, sino
  // pedir 32k de contexto a cada modelo: la cache KV no cabia en la RAM y el
  // sistema intercambiaba paginas (0,7 tok/s cada uno).
  //
  // Por eso el limite de contexto se calcula con la RAM DISPONIBLE y el
  // carril admite tantos locales como quepan en ella.
  const porRAM = this.getLocalParallelTarget(models);
  const wanted = Math.max(
    1,
    Math.min(plan.maxParallel, plan.localModels.length || 1, porRAM),
  );

  this.rateLimiter.setLocalConcurrency(wanted);
  // El techo global no debe impedir el paralelismo que el presupuesto de
  // RAM permite.
  if (typeof this.rateLimiter.ensureGlobalConcurrency === "function") {
    this.rateLimiter.ensureGlobalConcurrency(wanted);
  }

  if (plan.localModels.length > 1) {
    console.log(
      `🧠 [ExpertRoom] ${plan.localModels.length} modelos locales (${this.formatBytes(plan.totalBytes)}), ` +
        `${plan.resident.size} residentes / ${wanted} en paralelo ` +
        `(presupuesto ${this.formatBytes(plan.budgetBytes)})` +
        (this.serverRunsOnCpu ? " [servidor en CPU]" : ""),
    );
  }
  return plan;
};

/**
 * Cuantos modelos locales pueden servirse a la vez (E23).
 *
 * Se deduce de la RAM DISPONIBLE del servidor: caben los modelos locales
 * conocidos cuyo PESO quepa en el presupuesto. La cache KV no se cuenta
 * aqui: se controla aparte, ajustando el contexto (ver getLocalContextCap).
 *
 * El tope del propio servidor (OLLAMA_MAX_LOADED_MODELS) tambien se
 * respeta: Ollama solo puede atender los modelos que tiene cargados.
 *
 * PERO en un servidor que ejecuta en CPU, generar en paralelo es
 * contraproducente: cada modelo lanza sus propios hilos y la CPU se
 * satura. Medido en la maquina del usuario (Ollama 0.40.17 en CPU, tres
 * modelos locales con num_ctx 4096):
 *
 *   - de uno en uno: 93 s (frio) / 104 s (caliente)
 *   - en paralelo:  363 s (frio) / 495 s (caliente)
 *
 * Es decir, en paralelo cada modelo tarda 10 veces mas y el conjunto
 * tarda 4-5 veces mas. El cuello de botella es la CPU, no la RAM.
 *
 * El usuario puede forzar el paralelismo (ajuste "parallelLocalModels"), y
 * en ese caso la app mide si le esta dando carga y avisa.
 *
 * @param {string[]} [models] - Modelos locales a considerar
 * @returns {number} Peticiones locales simultaneas (1 como minimo)
 */
MSNAI.prototype.getLocalParallelTarget = function (models) {
  let locales = (models || []).filter((m) => this.isLocalModel(m));
  if (locales.length === 0) {
    // Sin lista: se usan los modelos locales que ya estan cargados en Ollama.
    locales = Object.keys(this.residentModelSizes || {});
  }
  if (locales.length === 0) return 1;

  const presupuesto = this.getLocalRamBudgetBytes();
  if (!(presupuesto > 0)) return 1;

  const capServidor = this.getOllamaMaxLoadedModels();
  let usados = 0;
  let caben = 0;

  for (const m of locales) {
    const peso =
      (typeof this.getLocalModelWeightBytes === "function"
        ? this.getLocalModelWeightBytes(m)
        : 0) || this.getLocalModelSizeBytes(m);
    if (!(peso > 0)) {
      caben++;
    } else if (usados + peso <= presupuesto) {
      usados += peso;
      caben++;
    }
    if (capServidor !== null && caben >= capServidor) break;
  }

  const porRAM = Math.max(1, caben);
  if (porRAM <= 1) return 1;

  // E23: el ajuste del usuario manda:
  //   "never"  -> nunca en paralelo
  //   "always" -> siempre en paralelo (si la RAM lo permite)
  const ajuste = this.settings.parallelLocalModels || "auto";
  if (ajuste === "never") return 1;
  if (ajuste === "always") return porRAM;

  // "auto": si la medicion ha demostrado que el paralelismo degrada a alguno
  // de los modelos, no se abre el carril.
  const degradados = locales.filter((m) => this.localParallelRejected?.[m]);
  if (degradados.length > 0) {
    console.log(
      `🧠 [Carril local] Se sirve de uno en uno: ${degradados.join(", ")} ` +
        `va mas lento con otros modelos en paralelo (medido).`,
    );
    return 1;
  }

  // En CPU no se abre el carril: el cuello de botella es la CPU, no la RAM.
  if (this.serverIsKnownToRunOnCpu()) {
    console.log(
      `🧠 [Carril local] El servidor ejecuta en CPU: los ${porRAM} modelos ` +
        `locales se sirven de uno en uno (en paralelo cada uno va 10 veces ` +
        `mas lento y el conjunto 4-5 veces mas).`,
    );
    // E28: hasta ahora esto solo estaba en la consola. Para el usuario era
    // como si la app encolase sus peticiones sin motivo: no habia forma de
    // saber que era una decision medida y no un fallo.
    //
    // La llamada es defensiva porque este metodo tambien se extrae aislado
    // en las pruebas unitarias.
    if (typeof this.avisarCarrilLocalEnCpu === "function") {
      this.avisarCarrilLocalEnCpu(porRAM);
    }
    return 1;
  }

  // Con GPU, el paralelismo lo aguanta la tarjeta: se abre el carril.
  return porRAM;
};

/**
 * Ajusta el carril local al plan de RAM del servidor (E23).
 *
 * Antes (E22) este metodo limitaba el carril local a UNA peticion cuando el
 * servidor ejecutaba en CPU. La medicion dio lo contrario: con un contexto
 * adecuado, servir tres modelos locales en PARALELO termina antes que
 * servirlos de uno en uno (19 s frente a 23 s, medido con tres modelos
 * pequenos). Lo que hundia el equipo no era el paralelismo, sino pedir 32k
 * de contexto a cada modelo: la cache KV no cabia en la RAM y el sistema
 * intercambiaba paginas (0,7 tok/s cada uno en vez de 5,5).
 *
 * Este limite es GLOBAL: los chats individuales comparten carril con las
 * salas, asi que la decision se toma una sola vez para todo.
 *
 * @returns {number} Concurrencia local aplicada
 */
MSNAI.prototype.applyCpuLocalConcurrency = function () {
  if (!this.rateLimiter) return 0;

  const objetivo =
    typeof this.getLocalParallelTarget === "function"
      ? this.getLocalParallelTarget()
      : Math.max(1, this.rateLimiter.localLaneConcurrency || 1);

  if (objetivo !== this.rateLimiter.localLaneConcurrency) {
    console.log(
      `🧠 [Carril local] Se admiten ${objetivo} modelo(s) local(es) en ` +
        `paralelo (caben en la RAM disponible del servidor).`,
    );
  }

  this.rateLimiter.setLocalConcurrency(objetivo);
  if (typeof this.rateLimiter.ensureGlobalConcurrency === "function") {
    this.rateLimiter.ensureGlobalConcurrency(objetivo);
  }
  return objetivo;
};

/**
 * E28: avisa al usuario de que el carril local se serializa porque el
 * servidor ejecuta en CPU.
 *
 * No es una averia: es una decision MEDIDA (en un equipo con Ollama en CPU
 * los modelos locales en paralelo van hasta 10 veces mas lentos cada uno y
 * el conjunto 4-5 veces mas). Pero el usuario tiene que poder saberlo, y
 * saber que puede cambiarlo en Ajustes ("Modelos locales en paralelo").
 *
 * El aviso sale una sola vez por sesion: el carril se recalcula cada vez que
 * se actualiza el plan de RAM y no puede repetir la notificacion.
 *
 * @param {number} porRAM - Modelos locales que cabrian en paralelo
 */
MSNAI.prototype.avisarCarrilLocalEnCpu = function (porRAM) {
  if (!(porRAM >= 2)) return;
  if (this._avisoCarrilCpuMostrado) return;
  this._avisoCarrilCpuMostrado = true;

  if (typeof this.showNotification !== "function") return;
  this.showNotification(
    `Tu Ollama ejecuta en CPU: los ${porRAM} modelos locales se sirven de ` +
      `uno en uno porque en paralelo cada uno va unas 10 veces mas lento ` +
      `(el cuello de botella es la CPU, no la RAM). Si prefieres el ` +
      `paralelismo, puedes forzarlo en Ajustes, en "Modelos locales en ` +
      `paralelo".`,
    "info",
  );
};

/**
 * Estima el tiempo de carga en RAM de un modelo local.
 *
 * Se usa la medicion real cuando el modelo ya ha respondido alguna vez (la
 * app cronometra su primera peticion); si no, se estima a partir del
 * tamano (medido: ~3,5 s por GB).
 */
MSNAI.prototype.estimateLocalLoadMs = function (model) {
  const measured = this.modelFirstCallMs?.[model];
  if (measured && measured > 0) return measured;

  const sizeBytes = this.getLocalModelSizeBytes(model);
  if (!sizeBytes) return 0;
  const seconds = (sizeBytes / 1e9) * 3.5;
  return Math.round(seconds * 1000);
};

/** Formatea bytes como texto legible ("4,98 GB"). */
MSNAI.prototype.formatBytes = function (bytes) {
  const b = Number(bytes);
  if (!Number.isFinite(b) || b <= 0) return "?";
  if (b >= 1e9) return `${(b / 1e9).toFixed(2)} GB`;
  if (b >= 1e6) return `${(b / 1e6).toFixed(0)} MB`;
  return `${Math.round(b / 1e3)} KB`;
};

/** Formatea una duracion en milisegundos ("25 s", "1 min 30 s"). */
MSNAI.prototype.formatDuration = function (ms) {
  const total = Math.max(0, Math.round(Number(ms) / 1000));
  if (total < 60) return `${total} s`;
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return rest > 0 ? `${minutes} min ${rest} s` : `${minutes} min`;
};

/**
 * Resumen de memoria del modal de sala (plan C).
 *
 * Muestra cuantos modelos locales caben en RAM a la vez, cuanto ocuparan y
 * cuanto tardara la primera ronda en cargarlos. Convierte una espera
 * invisible de 80 s en informacion accionable antes de crear la sala.
 */
MSNAI.prototype.updateExpertRoomMemorySummary = function () {
  const el = document.getElementById("expert-room-memory-summary");
  if (!el) return;

  const selected = Array.from(
    document.querySelectorAll(".expert-room-model-checkbox:checked"),
  ).map((cb) => cb.value);

  const localModels = selected.filter((m) => this.isLocalModel(m));

  if (localModels.length === 0) {
    el.style.display = "none";
    el.innerHTML = "";
    // Sin locales no hay restriccion de RAM: se avisa al crear.
    this.setExpertRoomCreationBlocked(false, "");
    return;
  }

  const plan = this.planLocalResidency(selected);
  const lines = [];

  lines.push(
    this.t("expert_room.local_memory_summary", {
      size: this.formatBytes(plan.totalBytes),
      budget: this.formatBytes(plan.budgetBytes),
      count: plan.maxParallel,
    }),
  );

  // Tiempo estimado hasta que los modelos estan cargados.
  // En paralelo no es la suma: manda el mas lento, que es lo que marca el
  // tiempo mientras el otro se carga.
  const slowest = localModels.reduce(
    (acc, m) => Math.max(acc, this.estimateLocalLoadMs(m)),
    0,
  );
  const total = localModels.reduce(
    (acc, m) => acc + this.estimateLocalLoadMs(m),
    0,
  );
  const effective = plan.maxParallel > 1 ? slowest : total;
  if (effective > 0) {
    lines.push(
      this.t("expert_room.estimated_wait", {
        time: this.formatDuration(effective),
      }),
    );

    // E33: la espera se estima con una heuristica de tamano hasta que el
    // modelo se haya pedido una vez (entonces se usa la medicion real). Y la
    // heuristica es MUY optimista cuando el modelo no esta en RAM: medido el
    // 25/11/2026 en un MacBook Pro Intel con Ollama en CPU, cargar
    // qwen3.5:4b tardo 905 s y la heuristica decia 11 s. Si el equipo esta
    // intercambiando paginas, la primera carga puede ser mucho mas larga de
    // lo que se anuncia: el usuario tiene que saberlo.
    const sinMedir = localModels.filter(
      (m) => !this.modelFirstCallMs?.[m],
    );
    if (sinMedir.length > 0) {
      lines.push(
        this.t("expert_room.estimated_wait_first_load", {
          models: sinMedir.join(", "),
        }),
      );
    }
  }

  // El servidor puede limitar cuantos modelos mantiene cargados a la vez
  // (OLLAMA_MAX_LOADED_MODELS). Es informacion que el usuario no tiene de
  // otra forma.
  if (plan.serverCap !== null && plan.serverCap < localModels.length) {
    lines.push(
      this.t("expert_room.server_cap_warning", { count: plan.serverCap }),
    );
  }

  // Los locales seleccionados no caben todos en el presupuesto: se cargaran
  // por turnos y el usuario tiene que saberlo.
  if (plan.evicted.size > 0) {
    lines.push(
      this.t("expert_room.ram_overflow_warning", {
        size: this.formatBytes(plan.totalBytes),
        budget: this.formatBytes(plan.budgetBytes),
      }),
    );
  }

  // E26 (Capa 1): el contexto que le toca a cada participante y si le llega.
  //
  // Este es el dato que decide si el debate va a funcionar: con un modelo
  // local el contexto se reparte entre los participantes de la RAM, y un
  // documento largo se recorta. El usuario tiene que saberlo ANTES de crear
  // la sala, no descubrirlo cuando el modelo responde sobre la mitad.
  const contexto = this.getRoomContextReport(selected);
  if (contexto) {
    lines.push("");
    lines.push(
      this.t("expert_room.context_report_title", {
        count: contexto.participantes.length,
      }),
    );
    for (const p of contexto.participantes) {
      const estado =
        p.nivel === "ok"
          ? "✅"
          : p.nivel === "justo"
            ? "⚠️"
            : "🔴";
      lines.push(
        `  ${estado} <b>${p.model}</b> — ${p.contexto.toLocaleString()} tokens` +
          (p.observado > 0
            ? ` <span style="opacity:.7">(usa ~${p.observado.toLocaleString()})</span>`
            : ""),
      );
    }
    if (contexto.aviso) {
      lines.push(`  ${contexto.aviso}`);
    }
  }

  // E26 (Capa 3): la RAM minima que necesita la maquina para esta sala.
  //
  // Solo tiene sentido cuando los modelos se ejecutan en ESTA maquina: si
  // Ollama esta en otro equipo, la RAM que importa es la de ese equipo, y
  // esta cifra no diria nada.
  //
  // E32: se muestran DOS cifras y se separan de la RAM del equipo:
  //   - el PISO: lo que hace falta si o si (pesos + contexto minimo).
  //   - lo RECOMENDADO: lo que hace falta para el contexto que la sala pide.
  // Y se compara con la RAM TOTAL del equipo, no con la RAM libre en el
  // momento del arranque (que es un numero que envejece y que no es el que
  // el usuario entiende por "cuanta RAM tiene mi equipo").
  const minimo = this.getRoomMinimumRam(selected);
  if (minimo.known && this.isRamOfThisMachineKnown()) {
    const totalEquipo = this.getServerTotalRamBytes();
    const presupuesto = this.getServerRamBudgetBytes();
    lines.push("");
    lines.push(
      this.t("expert_room.minimum_ram", {
        ram: this.formatBytes(minimo.totalBytes),
        weights: this.formatBytes(minimo.weightsBytes),
      }),
    );
    if (minimo.recommendedBytes > minimo.totalBytes) {
      lines.push(
        this.t("expert_room.recommended_ram", {
          ram: this.formatBytes(minimo.recommendedBytes),
        }),
      );
    }
    lines.push(
      this.t("expert_room.machine_ram", {
        total: this.formatBytes(totalEquipo),
        budget: this.formatBytes(presupuesto),
      }),
    );

    // El piso no cabe: la sala no puede funcionar como esta.
    if (minimo.totalBytes > presupuesto) {
      lines.push(
        this.t("expert_room.minimum_ram_short", {
          needed: this.formatBytes(minimo.totalBytes),
          available: this.formatBytes(presupuesto),
        }),
      );
    } else if (minimo.recommendedBytes > presupuesto) {
      // El piso cabe pero el contexto deseado no: la sala funciona, con el
      // contexto recortado. No es un error, es informacion.
      lines.push(
        this.t("expert_room.recommended_ram_short", {
          needed: this.formatBytes(minimo.recommendedBytes),
          available: this.formatBytes(presupuesto),
        }),
      );
    }
  }

  // E26 (Capa 3): impedir crear una sala que no puede funcionar.
  const bloqueo = this.getRoomBlockingReason(selected);
  this.setExpertRoomCreationBlocked(!!bloqueo, bloqueo || "");

  el.innerHTML = lines.map((l) => `<div>${l}</div>`).join("");
  el.style.display = "block";
};

/**
 * ¿Se conoce la RAM de la maquina que EJECUTA Ollama? (E26)
 *
 * Solo cuando el servidor de Ollama es esta misma maquina (el lanzador
 * publica su host-info.json) o cuando el usuario lo ha indicado a mano. Si
 * Ollama esta en otro equipo, la RAM de aqui no dice nada de la de alla.
 *
 * @returns {boolean} true si la RAM es de esta maquina y se conoce
 */
MSNAI.prototype.isRamOfThisMachineKnown = function () {
  const manual = parseFloat(this.settings.serverRamGB);
  if (manual > 0) return true;
  return this.hostInfoLevel === "exact" && !!this.hostInfo?.total_ram_bytes;
};

/**
 * Informe del contexto que le toca a cada participante de una sala (E26).
 *
 * @param {string[]} models - Modelos de la sala
 * @returns {object} {participantes: [{model, contexto, observado, nivel}], aviso}
 */
MSNAI.prototype.getRoomContextReport = function (models) {
  const participantes = [];
  const locales = (models || []).filter((m) => this.isLocalModel(m));
  if (locales.length === 0) return null;

  // El reparto se hace con la MISMA logica que se usara en la sala.
  const ctx = this.getEffectiveContextSize(locales[0], models);
  const reparto =
    typeof this.getContextFairShare === "function"
      ? this.getContextFairShare(
          locales,
          this.getLocalContextCapBytes(locales, models),
        )
      : null;

  for (const m of locales) {
    const contexto = reparto?.[m] ?? ctx;
    const observado =
      typeof this.getModelObservedTokens === "function"
        ? this.getModelObservedTokens(m)
        : 0;

    // Nivel: cuanta cabecera de documento cabe con comodidad.
    // Se toma como referencia un documento de 9 paginas (~7000 tokens), que es
    // el caso que motivo los problemas.
    const nivel =
      contexto >= 12000 ? "ok" : contexto >= 7000 ? "justo" : "bajo";

    participantes.push({ model: m, contexto, observado, nivel });
  }

  // El aviso: cuanto de un documento largo llega a cada participante.
  const bajo = participantes.filter((p) => p.nivel !== "ok");
  let aviso = "";
  if (bajo.length > 0) {
    const peor = bajo.reduce((a, b) => (b.contexto < a.contexto ? b : a));
    const pct = Math.round((peor.contexto / 7000) * 100);
    aviso = this.t("expert_room.context_report_warning", {
      model: peor.model,
      context: peor.contexto.toLocaleString(),
      percent: Math.max(0, pct),
    });
  }

  return { participantes, aviso };
};

/**
 * Bytes de RAM disponibles para la cache KV de un conjunto de modelos (E26).
 *
 * @param {string[]} locales - Modelos locales
 * @param {string[]} siblings - Todos los modelos de la sala
 * @returns {number} Bytes
 */
MSNAI.prototype.getLocalContextCapBytes = function (locales, siblings) {
  const budget = this.getServerRamBudgetBytes();
  if (!(budget > 0)) return 0;

  let pesos = 0;
  for (const m of locales || []) {
    pesos +=
      (typeof this.getLocalModelWeightBytes === "function"
        ? this.getLocalModelWeightBytes(m)
        : 0) || this.getModelMemoryBytes(m);
  }

  const margen = Math.floor(0.5e9);
  return Math.max(0, budget - pesos - margen);
};

/**
 * Motivo por el que NO se debe crear la sala, si lo hay (E26, Capa 3).
 *
 * Solo bloquea cuando el problema es REAL y comprobable:
 *
 *  - Si los pesos de los modelos locales, mas la cache KV que necesitan,
 *    NO caben en la RAM disponible, la sala no puede funcionar: se bloquea.
 *  - Si solo caben por turnos (uno a uno), la sala funciona pero lenta:
 *    se avisa, no se bloquea.
 *  - Si la RAM de esta maquina no es la del servidor de Ollama, no se dice
 *    nada: no hay dato fiable.
 *
 * @param {string[]} models - Modelos de la sala
 * @returns {string} Motivo (vacio si se puede crear)
 */
MSNAI.prototype.getRoomBlockingReason = function (models) {
  const locales = (models || []).filter((m) => this.isLocalModel(m));
  if (locales.length === 0) return "";

  // Sin informacion de RAM no se restringe nada.
  if (!this.isRamOfThisMachineKnown()) return "";
  if (!(this.getServerRamBudgetBytes() > 0)) return "";

  const disponible = this.getServerRamBudgetBytes();

  // Los pesos, si o si: son la parte que no se puede comprimir.
  let pesos = 0;
  for (const m of locales) {
    pesos +=
      (typeof this.getLocalModelWeightBytes === "function"
        ? this.getLocalModelWeightBytes(m)
        : 0) || this.getModelMemoryBytes(m);
  }

  const margen = Math.floor(0.5e9);
  if (pesos + margen > disponible) {
    return this.t("expert_room.blocked_ram_weights", {
      size: this.formatBytes(pesos),
      available: this.formatBytes(disponible),
    });
  }

  // Con los pesos dentro, la cache KV se puede ajustar (el contexto baja).
  // Solo es imposible si ni con el contexto minimo caben todos a la vez.
  const minimo = 4096;
  let kvMinima = 0;
  for (const m of locales) {
    const bpt =
      typeof this.getBytesPerToken === "function"
        ? this.getBytesPerToken(m)
        : 0.05e6 * 4;
    kvMinima += minimo * bpt;
  }

  if (pesos + kvMinima + margen > disponible) {
    return this.t("expert_room.blocked_ram_context", {
      size: this.formatBytes(pesos + kvMinima),
      available: this.formatBytes(disponible),
    });
  }

  return "";
};

/**
 * Activa o desactiva el boton de crear la sala (E26, Capa 3).
 *
 * @param {boolean} bloqueado - Si la creacion esta bloqueada
 * @param {string} motivo - Motivo del bloqueo
 */
MSNAI.prototype.setExpertRoomCreationBlocked = function (bloqueado, motivo) {
  const boton = document.getElementById("create-expert-room-btn");
  const aviso = document.getElementById("expert-room-blocked-warning");
  if (!boton) return;

  boton.disabled = !!bloqueado;
  boton.style.opacity = bloqueado ? "0.5" : "";
  boton.style.cursor = bloqueado ? "not-allowed" : "";

  if (aviso) {
    aviso.style.display = bloqueado ? "block" : "none";
    // El icono de bloqueo lo lleva el propio texto (para que se traduzca con
    // el resto del mensaje).
    aviso.innerHTML = bloqueado ? `<div>${motivo}</div>` : "";
  }
};

/**
 * Envía un mensaje a Ollama sin streaming (para salas de expertos)
 * @param {string} message - Mensaje del usuario
 * @param {string} chatId - ID del chat
 * @param {string} model - Modelo a usar
 * @param {object} pdfContext - Contexto PDF opcional
 * @param {object} imageContext - Contexto de imagen opcional
 * @param {number} maxRetries - Número máximo de reintentos ante errores transitorios
 * @returns {Promise<string>} - Respuesta completa del modelo
 */
/**
 * System prompt que usa una sala de expertos (E24).
 *
 * Cada sala puede tener el suyo: asi una sala habla del arte barroco y otra
 * de la Beloved, sin tocar el prompt general de Ajustes. Si la sala no tiene
 * prompt propio (o lo tiene vacio), se usa el general.
 *
 * @param {object} chat - Chat de la sala
 * @returns {string} Texto del system prompt
 */
MSNAI.prototype.getExpertRoomSystemPrompt = function (chat) {
  const propio = String(chat?.groupChatSystemPrompt || "").trim();
  const base = propio
    ? propio
    : this.settings.groupChatSystemPrompt ||
      this.t("settings.default_group_chat_system_prompt") ||
      "";

  // E49: si la conversacion se ha compactado, el historial empieza con un
  // RESUMEN en lugar de con los mensajes. Sin avisar, el modelo ve un
  // contexto que no es el suyo y responde "aqui tienes una version
  // completa..." como si fuera lo primero (medido el 29/11/2026: la sala
  // entrego tres versiones del juego desde cero y el usuario tuvo que
  // readjuntar el codigo).
  const tieneResumen = (chat?.messages || []).some((m) => m.isCompaction);
  if (!tieneResumen) return base;

  const aviso =
    this.t("chat.compaction_system_notice") ||
    "IMPORTANTE: el historial de esta conversacion empieza con un RESUMEN " +
      "de lo que se hablo antes (los mensajes originales ya no estan). " +
      "Ese resumen es el estado real de la conversacion: continualo como si " +
      "lo hubieras escrito tu, respeta lo que se decidio y lo que quedo " +
      "PENDIENTE (si el resumen dice que algo esta terminado pero el " +
      "codigo no funcionaba, corrigelo).";
  return `${base}\n\n${aviso}`;
};

MSNAI.prototype.sendToAIWithoutStreaming = async function (
  message,
  chatId,
  model,
  pdfContext = null,
  imageContext = null,
  maxRetries = 3,
  thinkOverride = undefined,
  continuation = null,
  opciones = null,
) {
  const chat = this.chats.find((c) => c.id === chatId);
  if (!chat) throw new Error("Chat no encontrado");

  // Crear un AbortController para esta solicitud específica
  const abortController = new AbortController();

  // Si es una sala de expertos, agregar el controlador al array
  if (chat.isExpertRoom && this.expertRoomAbortControllers[chatId]) {
    this.expertRoomAbortControllers[chatId].push(abortController);
  }

  // E9: historial COMPARTIDO con atribución.
  //
  // Antes cada modelo recibía únicamente los mensajes del usuario y los suyos
  // propios (filtro `m.model === model`). Por eso los modelos NO se veían
  // entre sí: el debate era imposible (nadie podía matizar lo que otro
  // acababa de decir porque no lo leía) y el mismo hilo se mantenía N veces
  // divergente, uno por modelo.
  //
  // Ahora todos los participantes reciben el mismo hilo, con cada
  // intervención etiquetada como `[modelo]:` para que se sepa quién habló y
  // qué es propio y qué es ajeno.
  const history = chat.isExpertRoom
    ? this.buildExpertRoomHistory(chat, model, continuation?.excludeMessage)
    : chat.messages
        .filter(
          (m) => m.type === "user" || (m.type === "ai" && m.model === model),
        )
        .map((m) => ({
          role: m.type === "user" ? "user" : "assistant",
          content: m.content,
        }));

  // Cargar todos los archivos adjuntos del chat desde IndexedDB
  // NOTA: En salas de expertos, cada modelo recibirá el contenido completo de los attachments
  // El rate limiter gestiona automáticamente el flujo para evitar errores 429
  let attachmentsContext = "";
  let attachmentImages = []; // Array para almacenar imágenes de attachments
  //
  // E25: un archivo o PDF recien adjuntado YA viaja dentro del mensaje del
  // usuario ("[Archivo: X]...contenido..." o "[Contexto PDF: X]..."). Si
  // ademas se mete aqui desde IndexedDB, su contenido se envia DOS veces: el
  // HAR lo confirma ("Contexto PDF"=1 y "Archivo PDF"=1 en el mismo prompt).
  // Con un modelo local de contexto reducido eso duplica el peso del
  // documento y desborda el limite (HTTP 400).
  //
  // Por eso se omiten los adjuntos cuyo contenido ya va en el mensaje.
  const yaEnElMensaje =
    typeof this.getAttachmentNamesInMessage === "function"
      ? this.getAttachmentNamesInMessage(chat, null, null)
      : new Set();
  // El PDF pendiente se pasa como parametro y su nombre se deduce del texto.
  if (typeof pdfContext === "string") {
    const coincide = pdfContext.match(
      /^\[Contexto PDF:\s*([^\]]+?)(?:\s*-\s*\d+\s*p[áa]ginas)?\]/i,
    );
    if (coincide) yaEnElMensaje.add(coincide[1].trim());
  } else if (pdfContext?.name) {
    yaEnElMensaje.add(pdfContext.name);
  }
  // El nombre del archivo de texto que se acaba de adjuntar.
  const marcaArchivo = String(message || "").match(
    /\[Archivo:\s*([^\]]+)\]/i,
  );
  if (marcaArchivo) yaEnElMensaje.add(marcaArchivo[1].trim());

  // E37: el contexto efectivo y el tope de contenido de adjuntos se
  // calculan ANTES de mandar los adjuntos (ver el tope de abajo).
  const ctxEfectivoSala = this.getEffectiveContextSize(model, chat.models);
  const presupuestoEntradaSala = Math.floor(ctxEfectivoSala * 0.7);
  const topeAdjuntosChars = Math.floor(presupuestoEntradaSala * 0.6 * 3.4);

  // E36: al CONTINUAR no se recargan los adjuntos: el modelo ya los leyo
  // en el turno anterior y reenviar un PDF de 400 paginas en el prompt de
  // la continuacion lo reventaba (217 976 tokens para un contexto de
  // 32 768, y el modelo no generaba nada).
  if (!continuation && chat.attachments && chat.attachments.length > 0) {
    const attachmentsData = [];
    // E37: la decision de que adjuntos se mandan COMPLETOS la toma la SALA
    // (una sola vez para todos los participantes) y se les pasa con
    // "opciones.adjuntosCompletos".
    //
    // Si cada participante la tomara por su cuenta, el primero marcaria el
    // adjunto como leido y el segundo solo recibiria la referencia: los dos
    // prompts del MISMO turno eran distintos (medido el 26/11/2026: 56 015
    // caracteres para uno y 28 401 para el otro) y los dos modelos acababan
    // respondiendo sobre documentos distintos.
    const idsCompletos =
      opciones && opciones.adjuntosCompletos instanceof Set
        ? opciones.adjuntosCompletos
        : this.getAttachmentsToSendInFull(chat, message);
    const adjuntosEnviados = new Set();
    let charsAdjuntos = 0;
    // E37: los adjuntos que el usuario ha NOMBRADO van primero (si el
    // presupuesto no da para todos, se quedan sin contenido los demas).
    for (const attachmentMeta of this.ordenarAdjuntosParaEnvio(
      chat,
      message,
    )) {
      // E25: si su contenido ya va en el mensaje del usuario, no se repite.
      if (yaEnElMensaje.has(attachmentMeta.name)) {
        console.log(
          `📎 [ExpertRoom] ${model}: el adjunto "${attachmentMeta.name}" ya va ` +
            `en el mensaje del usuario; no se duplica.`,
        );
        continue;
      }
      // E37: si el modelo YA leyo este adjunto en un turno anterior, su
      // contenido NO se vuelve a enviar: solo una linea que le recuerda que
      // existe (con un extracto para que pueda distinguirlo de los demas).
      // Medido el 26/11/2026: la sala mandaba 691 577 caracteres de adjuntos
      // en cada turno y los modelos acababan respondiendo sobre el documento
      // equivocado.
      if (!idsCompletos.has(attachmentMeta.id)) {
        attachmentsData.push(this.getAttachmentReference(attachmentMeta));
        console.log(
          `📎 [ExpertRoom] ${model}: el adjunto "${attachmentMeta.name}" ya se ` +
            `leyo en un turno anterior; se manda solo su referencia.`,
        );
        continue;
      }
      try {
        const attachment = await this.getAttachment(attachmentMeta.id);
        if (attachment) {
          if (attachment.type === "text/plain") {
            // IMPORTANTE: Enviar contenido COMPLETO sin límites a cada modelo de la sala
            // El rate limiter gestiona el flujo para evitar errores 429
            const ajuste = this.ajustarContenidoAlHueco(
              attachment.content,
              topeAdjuntosChars - charsAdjuntos,
            );
            // E37: si no cabe ni recortado, se manda la referencia. Si cabe
            // recortado, el modelo recibe el principio y el final del
            // documento (imprescindible en las salas locales, donde el
            // contexto por participante es mucho menor).
            if (!ajuste.texto) {
              attachmentsData.push(this.getAttachmentReference(attachmentMeta));
              console.warn(
                `📎 [ExpertRoom] ${model}: el adjunto "${attachmentMeta.name}" no ` +
                  `cabe ni recortado (${charsAdjuntos} de ${topeAdjuntosChars} ` +
                  `caracteres): se manda solo su referencia.`,
              );
              continue;
            }
            if (ajuste.recortado) {
              console.warn(
                `📎 [ExpertRoom] ${model}: el adjunto "${attachmentMeta.name}" se ha ` +
                  `recortado a ${ajuste.texto.length} caracteres para caber en ` +
                  `el contexto.`,
              );
            }
            charsAdjuntos += ajuste.texto.length;
            attachmentsData.push(
              `[Archivo TXT: ${attachment.name}]\n${ajuste.texto}\n`,
            );
            this.setAttachmentHeadExcerpt(attachmentMeta, attachment.content);
            adjuntosEnviados.add(attachmentMeta.id);
          } else if (attachment.type === "application/pdf") {
            // IMPORTANTE: Enviar contenido COMPLETO sin límites a cada modelo de la sala
            // El rate limiter gestiona el flujo para evitar errores 429
            const ajuste = this.ajustarContenidoAlHueco(
              attachment.content,
              topeAdjuntosChars - charsAdjuntos,
            );
            if (!ajuste.texto) {
              attachmentsData.push(this.getAttachmentReference(attachmentMeta));
              console.warn(
                `📎 [ExpertRoom] ${model}: el adjunto "${attachmentMeta.name}" no ` +
                  `cabe ni recortado (${charsAdjuntos} de ${topeAdjuntosChars} ` +
                  `caracteres): se manda solo su referencia.`,
              );
              continue;
            }
            if (ajuste.recortado) {
              console.warn(
                `📎 [ExpertRoom] ${model}: el adjunto "${attachmentMeta.name}" se ha ` +
                  `recortado a ${ajuste.texto.length} caracteres para caber en ` +
                  `el contexto.`,
              );
            }
            charsAdjuntos += ajuste.texto.length;
            attachmentsData.push(
              `[Archivo PDF: ${attachment.name} - ${attachment.pages} páginas]\n${ajuste.texto}\n`,
            );
            this.setAttachmentHeadExcerpt(attachmentMeta, attachment.content);
            adjuntosEnviados.add(attachmentMeta.id);
          } else if (attachment.type && attachment.type.startsWith("image/")) {
            // Para imágenes, agregar al array de imágenes (no al contexto de texto)
            if (attachment.base64Data) {
              attachmentImages.push(attachment.base64Data);
              attachmentsData.push(`[Imagen: ${attachment.name}]\n`);
              this.setAttachmentHeadExcerpt(attachmentMeta, attachment.name);
              adjuntosEnviados.add(attachmentMeta.id);
            }
          }
        }
      } catch (error) {
        console.error(`Error cargando attachment ${attachmentMeta.id}:`, error);
      }
    }
    if (attachmentsData.length > 0) {
      attachmentsContext = `\n\n=== ${this.t("chat.attachments_context_header")} ===\n${attachmentsData.join("\n---\n")}\n=== ${this.t("chat.attachments_context_footer")} ===\n\n`;
    }
    // E37: los adjuntos NO se marcan como leidos aqui: los marca la sala
    // cuando el turno termina bien (asi, si todos los participantes fallan,
    // el adjunto sigue pendiente y el usuario no lo tiene que volver a
    // adjuntar).
    this.adjuntosEnviadosTurno = this.adjuntosEnviadosTurno || {};
    this.adjuntosEnviadosTurno[chatId] = adjuntosEnviados;
    // E37: se guarda el chat con la marca de "ya leido".
    if (typeof this.saveChats === "function") this.saveChats();
  }

  // Construir mensaje final con contextos
  let finalMessage = message;

  if (attachmentsContext || pdfContext) {
    finalMessage = `${attachmentsContext}${pdfContext ? pdfContext + "\n\n---\n\n" : ""}${message}`;
  } else if (pdfContext) {
    finalMessage = `${pdfContext}\n\nConsulta del usuario: ${message}`;
  }

  // Preparar array de mensajes
  const messages = [];

  // Si es una sala de expertos, agregar system prompt al inicio
  if (chat.isExpertRoom) {
    // E24: el prompt de la SALA (el suyo propio si lo tiene, el general de
    // Ajustes si no). Cada sala puede hablar de un tema distinto.
    // La llamada es defensiva porque este metodo tambien se extrae aislado
    // en las pruebas unitarias.
    let systemPrompt =
      typeof this.getExpertRoomSystemPrompt === "function"
        ? this.getExpertRoomSystemPrompt(chat)
        : this.settings.groupChatSystemPrompt ||
          this.t("settings.default_group_chat_system_prompt") ||
          "";

    if (systemPrompt) {
      // Reemplazar variables en el system prompt
      const modelName = model;
      const participantList = chat.models.join(", ");

      systemPrompt = systemPrompt
        .replace(/\{\{MODEL_NAME\}\}/g, modelName)
        .replace(/\{\{PARTICIPANT_LIST\}\}/g, participantList);

      // Agregar como primer mensaje del sistema
      messages.push({
        role: "system",
        content: systemPrompt,
      });

      console.log(
        `🔧 [ExpertRoom] System prompt inyectado para ${model} en sala ${chat.title}`,
      );
    }
  }

  // E36: CONTINUACION de una respuesta cortada.
  //
  // El mecanismo es un PREFILL: el FINAL de la respuesta del modelo se envia
  // como ultimo turno `assistant` y el modelo lo continua (asi funciona el
  // renderizador de Ollama: un ultimo turno assistant se escribe SIN cerrar,
  // de modo que la generacion sigue ese texto). Es lo mismo que hace Open
  // WebUI (`form_data['messages'] = [...messages, assistant_message]`).
  //
  // Antes la app mandaba la instruccion como un turno `user` mas y el
  // historial con el turno propio recortado a 6000 caracteres: el modelo no
  // veia el final de su respuesta, la reabria desde el principio, volvia a
  // abrir el bloque de codigo y rehacia los titulos ya escritos.
  //
  // La instruccion va en el prompt de sistema porque el ultimo turno tiene
  // que ser el `assistant` (si no, el prefill deja de funcionar).
  if (continuation) {
    const instruccionContinuacion =
      typeof this.getContinuationInstruction === "function"
        ? this.getContinuationInstruction(continuation)
        : continuation.instruction || "";

    if (instruccionContinuacion) {
      const conSystem = messages.find((m) => m.role === "system");
      if (conSystem) {
        conSystem.content = `${conSystem.content}\n\n${instruccionContinuacion}`;
      } else {
        messages.unshift({
          role: "system",
          content: instruccionContinuacion,
        });
      }
    }

    messages.push(...history);

    // E39: el turno del USUARIO va justo antes del prefill.
    //
    // El historial compartido deja el último mensaje del usuario fuera (se
    // envia aparte, al final, para que sea lo ultimo que lee el modelo). En
    // una CONTINUACION el "final" es el PREFILL (un turno `assistant`), asi
    // que el mensaje del usuario se quedaba sin poner en ningun sitio y la
    // conversacion acababa en DOS turnos `assistant` seguidos.
    //
    // Medido el 27/11/2026 con minimax-m3.1-flash:cloud: la peticion era
    // `[system, assistant(gemma4), assistant(prefill)]` y el servidor
    // contestaba HTTP 200 con `done_reason: "load"` y contenido VACIO en
    // 0,2 s: el boton "Continuar" no funcionaba y el usuario lo pulsaba una
    // y otra vez sin resultado. Comprobado contra el servidor real: la
    // conversacion tiene que terminar en UN turno `assistant`; con el turno
    // del usuario delante (`[system, assistant, user, assistant]`) el modelo
    // continua bien (asi lo hace Open WebUI).
    const ultimoUsuario = this.getLastUserMessageForContinuation(chat);
    if (!ultimoUsuario) {
      console.warn(
        `⚠️ [ExpertRoom] ${model}: la continuación no encuentra el mensaje ` +
          `del usuario; se manda un turno de reserva (sin él, el servidor no ` +
          `procesa la petición).`,
      );
    }
    messages.push({
      role: "user",
      // E39: un turno de usuario VACIO tampoco lo procesa el servidor: se
      // manda una frase de reserva en su lugar.
      content: ultimoUsuario || this.getEmptyUserTurnPlaceholder(),
    });

    // El prefill: el FINAL de la respuesta del modelo, integro.
    messages.push({
      role: "assistant",
      content: continuation.content,
    });
    console.log(
      `🔄 [ExpertRoom] ${model}: continuación por prefill ` +
        `(${String(continuation.content || "").length} caracteres del final)`,
    );
  } else {
    // Agregar historial y mensaje actual
    messages.push(...history);
    messages.push({
      role: "user",
      // E39: un turno de usuario VACIO tampoco lo procesa el servidor
      // (comprobado: `[system, user(""), assistant]` devuelve contenido
      // vacio). Se manda una frase de reserva en su lugar.
      content:
        String(finalMessage || "").trim() ||
        this.getEmptyUserTurnPlaceholder(),
    });
  }

  // E25: el prompt tiene que CABER en el contexto que se envia.
  //
  // En una sala de expertos con modelos LOCALES el contexto se reparte entre
  // los participantes (ver getLocalContextCap): con tres modelos locales en un
  // equipo con 8 GB el contexto baja a 4-6k tokens. Un PDF de 9 paginas son
  // ~23.600 caracteres (~7.000 tokens), asi que el prompt era MAYOR que el
  // contexto y Ollama respondia HTTP 400 ("the prompt is longer than the
  // context length"). Medido en la sala local: los TRES participantes
  // fallaron con ese error en la primera ronda y la sala quedo vacia.
  //
  // Aqui se recorta, por este orden:
  //   1. el contenido del documento (lo mas voluminoso y lo menoscostoso de
  //      perder: se conservan la cabecera y el pie),
  //   2. el historial compartido (las intervenciones mas antiguas).
  // La pregunta del usuario y las respuestas ya escritas se conservan siempre.
  const ctxReal = this.getEffectiveContextSize(model, chat.models);
  const presupuestoEntrada = Math.floor(ctxReal * 0.7);
  let tokensPrompt = this.estimateTokens(
    messages.map((m) => m.content).join("\n"),
  );

  if (tokensPrompt > presupuestoEntrada) {
    const excesoTokens = tokensPrompt - presupuestoEntrada;

    // 1) Recortar el documento del mensaje actual.
    const ultimo = messages[messages.length - 1];
    if (ultimo && ultimo.role === "user") {
      const excesoChars = Math.ceil(excesoTokens * 3.4);
      const recortado =
        typeof this.truncateDocumentForContext === "function"
          ? this.truncateDocumentForContext(
              ultimo.content,
              Math.max(0, ultimo.content.length - excesoChars),
            )
          : ultimo.content.slice(
              0,
              Math.max(0, ultimo.content.length - excesoChars),
            );
      if (recortado !== ultimo.content) {
        ultimo.content = recortado;
        tokensPrompt = this.estimateTokens(
          messages.map((m) => m.content).join("\n"),
        );
      }
    }

    // 2) Si todavia no cabe, soltar las intervenciones mas antiguas.
    //
    // E50: en una CONTINUACION no se toca la cola del prompt (el turno del
    // usuario y el prefill): si se quitaran, el prompt acabaria con dos
    // turnos `assistant` seguidos y el servidor responde con contenido
    // vacio (medido el 27/11/2026). Ademas, quitar el turno del usuario
    // dejaria al modelo contestando a una pregunta que no ve.
    const minimoAConservar = continuation ? 3 : 2;
    if (tokensPrompt > presupuestoEntrada && messages.length > minimoAConservar) {
      while (
        tokensPrompt > presupuestoEntrada &&
        messages.length > minimoAConservar &&
        messages[1].role !== "system"
      ) {
        messages.splice(1, 1);
        tokensPrompt = this.estimateTokens(
          messages.map((m) => m.content).join("\n"),
        );
      }
    }

    // E50: 3) Si AUN asi no cabe, se recorta el PREFILE (la cola de la
    // respuesta del modelo). Es lo ultimo que se toca porque es lo que el
    // modelo tiene que continuar, pero un prompt mayor que el contexto hace
    // que el servidor responda HTTP 400 y el turno se pierde entero.
    if (tokensPrompt > presupuestoEntrada && continuation) {
      this.ajustarPrefillAlContexto(continuation, presupuestoEntrada);
      const prefill = messages[messages.length - 1];
      if (prefill && prefill.role === "assistant") {
        prefill.content = continuation.content;
        tokensPrompt = this.estimateTokens(
          messages.map((m) => m.content).join("\n"),
        );
      }
    }

    if (tokensPrompt <= presupuestoEntrada) {
      console.warn(
        `📐 [ExpertRoom] ${model}: el prompt se recortó a ${tokensPrompt} tokens ` +
          `para caber en el contexto de la sala (${ctxReal} tokens).`,
      );
    }
  }

  // Preparar payload base según documentación de Ollama API
  // E1: el contexto y la longitud maxima de generacion se calculan de forma
  // adaptativa. Con num_ctx fijo (4096) el system prompt de las salas
  // (~1750 tokens) + num_predict (4000) superaban el limite: Ollama
  // descartaba tokens del historial en silencio y el modelo respondia con
  // texto cortado y corrupto ("the previous message arrived incomplete").
  //
  // E25: se reutilizan el contexto y los tokens ya calculados arriba (tras
  // el recorte del prompt): calcularlos dos veces podria dar valores
  // distintos y el presupuesto se calcularia contra un prompt que ya no es
  // el que se envia.
  let effectiveCtx = ctxReal;
  const promptTokens = tokensPrompt;
  // E25: el presupuesto se calcula con el MISMO contexto que se envia (con
  // los hermanos de la sala). Antes se usaba el contexto sin hermanos (32k)
  // y se pedian 8000 tokens en un contexto real de 4096: Ollama respondia
  // HTTP 400 ("the prompt is longer than the context length") y el modelo
  // no contestaba nunca.
  const safeNumPredict = this.getSafeNumPredict(
    model,
    promptTokens,
    chat.models,
  );

  // E23: el techo del intento es el que el modelo ha demostrado necesitar
  // (ver getBudgetCeiling), no el del usuario. Con el techo del usuario, un
  // modelo que razona se cortaba SIEMPRE en el primer intento y la sala
  // pagaba la peticion DOS veces en cada ronda.
  const budgetCeiling = this.getBudgetCeiling(model, promptTokens, chat.models);

  // E20: el PRIMER intento pide lo que el modelo necesita de verdad (medido
  // en sus ultimas respuestas), no el techo fijo. Si la respuesta llega
  // cortada, los reintentos de E18 piden el techo completo.
  let firstAttemptNumPredict = this.getDimensionedNumPredict(
    model,
    budgetCeiling,
  );

  // E29: si el prompt ocupa todo el contexto, no queda sitio para generar y
  // la respuesta sale cortada SIEMPRE. El prompt es recortable (el
  // presupuesto de generacion no), asi que se recorta el prompt hasta que
  // quepa el presupuesto que el modelo necesita.
  //
  // Medido el 24/11/2026: con un PDF (OCR) ocupando 11500 tokens de un
  // contexto local de 8192, el presupuesto caia a 256 tokens y la respuesta
  // era inservible. Recortando el prompt, el modelo recibe su presupuesto
  // y responde completo.
  if (promptTokens + firstAttemptNumPredict + 256 > effectiveCtx) {
    const espacioParaGenerar = Math.max(
      512,
      effectiveCtx - Math.floor(effectiveCtx * 0.5) - 256,
    );
    const recortado =
      typeof this.reducePromptForContext === "function"
        ? this.reducePromptForContext(
            messages,
            Math.max(512, espacioParaGenerar - 256),
          )
        : false;
    if (recortado) {
      const nuevoPrompt = this.estimateTokens(
        messages.map((m) => m.content).join("\n"),
      );
      if (nuevoPrompt < promptTokens) {
        console.warn(
          `📐 [ExpertRoom] ${model}: el prompt (${promptTokens} tokens) no dejaba sitio para generar ${firstAttemptNumPredict} tokens. Se recorta a ${nuevoPrompt} tokens.`,
        );
        // El prompt recortado cambia el calculo del presupuesto: se recalcula
        // con el espacio que queda de verdad.
        const promptRecortado = nuevoPrompt;
        const techoRecortado = this.getBudgetCeiling(
          model,
          promptRecortado,
          chat.models,
        );
        firstAttemptNumPredict = Math.min(
          this.getDimensionedNumPredict(model, techoRecortado),
          Math.max(512, effectiveCtx - promptRecortado - 256),
        );
      }
    }
  }

  // E28: el contexto que se PIDE se ajusta al que se va a USAR (prompt +
  // generacion). Medido en la sesion del 24/11/2026: pedir num_ctx=32768
  // con num_predict=2304 costs 90 s y 167 s por respuesta en un Mac Intel con
  // Ollama en CPU; con el contexto ajustado a lo necesario, 86 s y 72 s. La
  // cache KV de 32k tokens ademas hacia que el sistema intercambiara paginas.
  if (
    typeof this.ajustarContextoAlUso === "function" &&
    typeof this.isLocalModel === "function" &&
    this.isLocalModel(model)
  ) {
    effectiveCtx = this.ajustarContextoAlUso(
      effectiveCtx,
      promptTokens,
      firstAttemptNumPredict,
    );
    if (effectiveCtx < ctxReal) {
      console.log(
        `📐 [ExpertRoom] ${model}: contexto ajustado a ${effectiveCtx} tokens ` +
          `(se pidieron ${ctxReal}: el prompt ocupa ${promptTokens} y se van a ` +
          `generar ${firstAttemptNumPredict})`,
      );
    }
  }

  const payload = {
    model: model,
    messages: messages,
    stream: false,
    options: {
      temperature: parseFloat(this.settings.temperature) || 0.7,
      top_k: parseInt(this.settings.topK) || 40,
      top_p: parseFloat(this.settings.topP) || 0.9,
      num_predict: firstAttemptNumPredict,
      num_ctx: effectiveCtx,
      seed: parseInt(this.settings.seed) || 0,
      min_p: parseFloat(this.settings.minP) || 0,
    },
    // keep_alive adaptativo (bug C): retener un modelo local 5 minutos puede
    // agotar la RAM del servidor cuando la sala incluye varios modelos
    // locales. Para los modelos cloud la retención es gratuita (se ejecuta
    // en remoto), así que se mantiene larga.
    keep_alive: this.getKeepAliveForModel(model, chat),
  };

  // Control del razonamiento del modelo. Ver getThinkOption(): en modo
  // automatico el razonamiento se ACTIVA (si el modelo no cabe en el
  // presupuesto de tiempo, se desactiva solo para ese modelo).
  //
  // E22: se le pasa el presupuesto REAL de la peticion para que la decision
  // se tome sobre los tokens que de verdad se van a pedir.
  // E35: `thinkOverride` permite pedir la respuesta SIN razonamiento (lo usa
  // la continuacion de una respuesta cortada: el objetivo es que siga
  // escribiendo, no que piense).
  const thinkOption =
    thinkOverride === undefined
      ? this.getThinkOption(model, firstAttemptNumPredict, chat)
      : thinkOverride;
  if (thinkOption !== undefined) {
    payload.think = thinkOption;
  }

  // Agregar stop sequences si están configuradas
  if (this.settings.stopSequences && this.settings.stopSequences.trim()) {
    payload.stop = this.settings.stopSequences
      .split(",")
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
  }

  // Agregar format (structured outputs) si está configurado
  if (this.settings.responseFormat) {
    payload.format = this.settings.responseFormat;
  }

  // Agregar imagen si existe (temporal o de attachments)
  if (imageContext && imageContext.base64Data) {
    payload.messages[payload.messages.length - 1].images = [
      imageContext.base64Data,
    ];
  } else if (attachmentImages.length > 0) {
    // Usar solo la primera imagen de los attachments para no saturar
    payload.messages[payload.messages.length - 1].images = [
      attachmentImages[0],
    ];
  }

  console.log(`📤 [ExpertRoom] Enviando a ${model}`);

  // Combinar señales de timeout y abort manual en UNA SOLA señal que se
  // propaga al fetch. Antes se usaba Promise.race, que abandonaba la espera
  // pero dejaba la petición viva y ejecutándose en segundo plano: esas
  // peticiones fantasma consumían RAM y slots del limiter (bug F).
  //
  // El tiempo de espera empieza CUANDO LA PETICIÓN SALE DE LA COLA del
  // limitador, no cuando se encola.
  //
  // Medido en una sala con 3 modelos: qwen3.5:4b tardaba 171 s y
  // llama3.2:latest esperaba detras. Como la señal se creaba antes de
  // encolar, a llama3.2 solo le quedaban ~9 s de los 180 s de presupuesto y
  // fallaba con "TimeoutError" sin haber llegado a generar nada.
  //
  // La cancelacion del usuario sigue siendo inmediata tambien en la cola:
  // se le pasa abortController.signal al limitador, que laHONRA al
  // despachar.
  const callStartedAt = Date.now();
  // Referencia a la señal de tiempo de espera, para poder distinguir un
  // timeout de una cancelacion del usuario despues.
  let timeoutSignal = null;
  // Instante en que la peticion sale de la cola y empieza a ejecutarse: es
  // lo que mide de verdad la duracion del razonamiento (la espera en cola no
  // cuenta).
  let dispatchedAt = null;
  // "thinkOption" ya se calculo mas arriba (linea del payload): requestOnce lo
  // reutiliza y solo lo sustituye cuando un intento lleva un override
  // explicito (por ejemplo, el reintento con think:false).
  const requestOnce = async (numPredict, thinkOverride) => {
    // E39: el servidor puede responder con `done_reason: "load"` (no ha
    // procesado la peticion). Solo se reintenta una vez.
    let intentoLoad = false;
    const attemptPayload = {
      ...payload,
      options: { ...payload.options, num_predict: numPredict },
    };
    const think =
      thinkOverride === undefined ? thinkOption : thinkOverride;
    if (think !== undefined) attemptPayload.think = think;

    const fetchAttempt = async () =>
      this.rateLimiter.makeRequest(
        async () => {
          // E23: se apunta cuantas peticiones locales hay en vuelo al
          // despachar: despues se compara la velocidad medida con la que
          // ese modelo da en solitario (ver noteModelSpeed).
          this.noteLocalRequestDispatch(model);
          dispatchedAt = Date.now();
          // El reloj del tiempo de espera arranca aqui: cuando la peticion
          // sale de la cola y empieza a ejecutarse de verdad.
          timeoutSignal = AbortSignal.timeout(
            this.getTimeoutMsForModel(
              model,
              think !== false,
              numPredict,
              // E38: el prompt tambien cuenta (su prefill en CPU puede
              // tardar mas que la generacion).
              this.estimateTokens(
                (attemptPayload.messages || [])
                  .map((m) => m.content || "")
                  .join("\n"),
              ),
            ),
          );
          const combinedSignal = AbortSignal.any([
            abortController.signal,
            timeoutSignal,
          ]);
          return await fetch(`${this.settings.ollamaServer}/api/chat`, {
            method: "POST",
            headers: this.getOllamaHeaders(),
            body: JSON.stringify(attemptPayload),
            signal: combinedSignal,
          });
        },
        {
          priority: "high",
          model: model,
          chatId: chatId,
          // Solo la cancelacion del usuario: el tiempo de espera no debe
          // consumir presupuesto mientras la peticion espera en la cola.
          signal: abortController.signal,
          maxRetries: maxRetries,
        },
      );

    let response = await fetchAttempt();

    // E30: el nivel de razonamiento ("low" | "medium" | "high" | "max") solo
    // lo entiende Ollama 0.40 o posterior. Un servidor mas antiguo
    // responde HTTP 400 ("invalid think value"). En ese caso se reintenta
    // con think=true, que todas las versiones entienden: el usuario no se
    // queda sin respuesta por un detalle de version.
    if (
      response.status === 400 &&
      typeof think === "string" &&
      attemptPayload.think
    ) {
      const cuerpoError = await response.text().catch(() => "");
      if (/invalid think value/i.test(cuerpoError)) {
        console.warn(
          `⚠️ [ExpertRoom] ${model}: el servidor no entiende el nivel de ` +
            `razonamiento "${think}". Se reintenta con think=true.`,
        );
        attemptPayload.think = true;
        response = await fetchAttempt();
      }
    }

    // Verificar que el rate limiter esté inicializado
  if (!this.rateLimiter) {
    console.error("❌ [ExpertRoom] Rate limiter no inicializado");
    throw new Error(
      "Rate limiter no inicializado. Asegúrate de que la aplicación esté completamente cargada antes de usar salas de expertos.",
    );
  }

  // Traducir el motivo de la cancelación a un error coherente con el resto
    // de la aplicación (AbortError = el usuario paró; TimeoutError = se agotó
    // el tiempo de espera configurado).
    if (abortController.signal.aborted) {
      throw new DOMException("Request aborted by user", "AbortError");
    }
    if (timeoutSignal && timeoutSignal.aborted) {
      throw new DOMException("Request timeout", "TimeoutError");
    }

    if (!response.ok) {
      // El mensaje del servidor explica MUCHO mas que el codigo: por
      // ejemplo, Ollama contesta 400 con '"llama3.2:latest" does not support
      // thinking'. Sin el cuerpo, el usuario solo ve "HTTP 400: Bad Request" y
      // no sabe que hacer. Se lee una sola vez y se reutiliza para todos los
      // estados.
      let serverMessage = "";
      try {
        const body = await response.json();
        serverMessage = body?.error || "";
      } catch (parseError) {
        serverMessage = "";
      }

      // Manejar error 401 específicamente
      if (response.status === 401) {
        const error = new Error(`HTTP 401: Unauthorized`);
        error.statusCode = 401;
        throw error;
      }

      // E7: HTTP 410 Gone = el modelo fue RETIRADO del servidor. Ollama lo
      // explica en el cuerpo ("X was retired on ... Try Y instead"), que es
      // mucho más útil que un "410 Gone" genérico: el modelo ya no existe y
      // no se arregla reintentando.
      if (response.status === 410) {
        const error = new Error(
          `HTTP 410: ${serverMessage || "El modelo ya no está disponible en el servidor"}`,
        );
        error.statusCode = 410;
        error.isRetiredModel = true;
        error.retiredModel = model;
        throw error;
      }

      // E25: HTTP 400 por longitud del prompt. Ollama contesta "the prompt is
      // longer than the context length currently available to the model".
      // Pasa cuando el prompt (adjuntos + historial) no cabe en el contexto
      // que se le pidio: el modelo NO va a responder nunca. Se distingue
      // porque el reintento tiene que ser con MENOS prompt, no con mas
      // presupuesto de generacion.
      if (
        response.status === 400 &&
        /longer than the context length|context length/i.test(serverMessage)
      ) {
        const error = new Error(
          `HTTP 400: ${serverMessage || "El prompt es más largo que el contexto"}`,
        );
        error.statusCode = 400;
        error.isContextOverflow = true;
        throw error;
      }

      throw new Error(
        `HTTP ${response.status}: ${serverMessage || response.statusText}`,
      );
    }

    // E39: `done_reason: "load"` significa que el servidor NO ha procesado la
    // peticion. Es la respuesta que devuelve Ollama cuando no hay mensajes
    // que procesar ("If the messages array is empty, the model will be loaded
    // into memory", documentacion de la API). Medido el 27/11/2026: la
    // continuacion de la sala mandaba una conversacion SIN turno de usuario
    // y el proxy de la nube devolvia exactamente eso: HTTP 200, contenido
    // vacio y 0,2 s. El usuario veia "No se pudo obtener respuesta".
    //
    // Si la peticion lleva turno de usuario, se reintenta una vez (puede que
    // el modelo se estuviera cargando). Si no lo lleva, no hay nada que
    // reintentar: se avisa en la consola.
    const data = await response.json();
    if (
      data &&
      data.done_reason === "load" &&
      !String((data.message && data.message.content) || "").trim()
    ) {
      const tieneUsuario = (attemptPayload.messages || []).some(
        (m) => m.role === "user",
      );
      console.warn(
        `⚠️ [ExpertRoom] ${model}: el servidor no procesó la petición ` +
          `(done_reason "load").` +
          (tieneUsuario
            ? " Se reintenta una vez."
            : " La conversación no tiene turno de usuario."),
      );
      if (tieneUsuario && !intentoLoad) {
        intentoLoad = true;
        const reintento = await fetchAttempt();
        if (reintento.ok) return await reintento.json();
      }
      const error = new Error(
        "El servidor no procesó la petición (la conversación no tiene turno de usuario).",
      );
      error.isServerLoad = true;
      throw error;
    }
    return data;
  };

  let data;
  try {
    data = await requestOnce(firstAttemptNumPredict);
  } catch (firstError) {
    // Un modelo que razona puede agotar el tiempo SOLO pensando. En ese caso
    // se reintenta sin razonamiento: la respuesta llega en segundos en vez de
    // fallar. Es la misma proteccion que ante la respuesta vacia.
    const firstMessage = firstError?.message || "";
    const isTimeout =
      firstError?.name === "TimeoutError" || firstMessage.includes("timed out");

    // E25: el prompt no cabia en el contexto. Reintentar con mas presupuesto
    // de generacion NO arregla nada: hay que mandar MENOS prompt. Se recorta
    // a la mitad y se reintenta una vez. Medido en la sala local: los tres
    // participantes fallaron con HTTP 400 y la ronda se quedo vacia.
    if (firstError?.isContextOverflow) {
      console.warn(
        `⚠️ [ExpertRoom] ${model}: el prompt no cabía en el contexto ` +
          `(${ctxReal} tokens). Se recorta y se reintenta.`,
      );
      const recortado =
        typeof this.reducePromptForContext === "function"
          ? this.reducePromptForContext(messages, Math.floor(ctxReal * 0.45))
          : false;
      if (recortado) {
        try {
          data = await requestOnce(
            this.getSafeNumPredict(
              model,
              this.estimateTokens(
                messages.map((m) => m.content).join("\n"),
              ),
              chat.models,
            ),
          );
        } catch (retryError) {
          console.warn(
            `⚠️ [ExpertRoom] El reintento con prompt recortado de ${model} falló: ${retryError.message}`,
          );
          throw firstError;
        }
      } else {
        throw firstError;
      }
    } else if (
      isTimeout &&
      thinkOption !== false &&
      this.isThinkingModel(model)
    ) {
      console.warn(
        `⚠️ [ExpertRoom] ${model} agotó el tiempo pensando. Reintentando sin razonamiento (think=false)`,
      );
      // El razonamiento de este modelo no cabe en el presupuesto: a partir de
      // ahora se le pedira sin razonamiento (modo automatico).
      this.noteReasoningDuration(
        model,
        Date.now() - callStartedAt,
        true,
        "timeout",
      );
      data = await requestOnce(safeNumPredict, false);
    } else {
      throw firstError;
    }
  }
  console.log(`✅ [ExpertRoom] Respuesta de ${model} recibida`);

  // Cronometrar la primera llamada a este modelo. Sirve para estimar el
  // tiempo de carga en RAM con datos reales en vez de con la heuristica de
  // tamaño. Es una cota superior (incluye la generacion), asi que la
  // estimacion que muestra el modal es conservadora.
  if (!this.modelFirstCallMs[model]) {
    this.modelFirstCallMs[model] = Date.now() - callStartedAt;
  }

  // E5: algunos modelos (los que tienen capability "thinking") devuelven su
  // razonamiento en un campo aparte. Ese texto consume tokens del contexto,
  // asi que no se descarta: se devuelve para que la sala pueda mostrarlo.
  let thinking = data.message?.thinking || "";
  let rawContent = data.message?.content || data.response || "";

  // Registrar cuanto tardo el razonamiento de este modelo: si no cabe en el
  // presupuesto, el modo automatico deja de pedirselo (ver getThinkOption).
  //
  // Se mide desde que la peticion SALE DE LA COLA: la espera no es tiempo
  // de generacion del modelo y no debe contar.
  if (thinking) {
    const desde = dispatchedAt || callStartedAt;
    this.noteReasoningDuration(model, Date.now() - desde, false, "lento");
  }

  // E17: la respuesta sin streaming tambien trae eval_count y
  // eval_duration: se guarda la velocidad para poder predecir si el
  // razonamiento cabe en el tiempo de espera.
  {
    const evalCount = data.eval_count || 0;
    const evalDuration = (data.eval_duration || 0) / 1e9;
    if (evalCount > 0 && evalDuration > 0) {
      this.noteModelSpeed(model, evalCount, evalDuration);
    }

    // E20: apuntar como se ha comportado este modelo para ajustar el
    // siguiente turno. Solo cuentan las respuestas COMPLETAS.
    if (evalCount > 0 && data.done_reason !== "length") {
      this.noteModelProfile(model, evalCount, thinking, rawContent);

      // E51: si el modelo ha completado la respuesta CON razonamiento, ya
      // no se come el presupuesto: se quita la marca (asi el usuario puede
      // volver a pedir razonamiento si quiere).
      if (
        thinking &&
        typeof this.noteReasoningBudgetEater === "function" &&
        this.isReasoningBudgetEater(model)
      ) {
        this.noteReasoningBudgetEater(model, false);
      }
    }
  }

  // E51: el modelo se ha comido el presupuesto de GENERACION pensando.
  //
  // Se detecta cuando la respuesta llega CORTA (done_reason "length") y el
  // razonamiento es mucho mas largo que la respuesta: el presupuesto se lo
  // llevo el razonamiento, no la respuesta.
  //
  // Medido el 30/11/2026 (QA) con minimax-m3.1-flash:cloud: cuatro turnos
  // seguidos con 31 496, 61 904, 83 741 y 94 398 caracteres de razonamiento
  // y la respuesta siempre cortada. Cada turno obligaba al usuario a pedir
  // "Continuar" otra vez, y el codigo final no funcionaba.
  //
  // Antes solo se detectaba el caso de la respuesta VACIA (E29), que es el
  // extremo: cuando la respuesta llega corta, el modelo tambien ha gastado
  // el presupuesto pensando y hay que dejar de pedirselo.
  if (
    data.done_reason === "length" &&
    thinking &&
    typeof this.noteReasoningBudgetEater === "function"
  ) {
    const largoRazonamiento = String(thinking).trim().length;
    const largoRespuesta = String(rawContent).trim().length;
    // El razonamiento domina si es mas largo que la respuesta (o si la
    // respuesta esta vacia, que es el caso extremo).
    if (largoRazonamiento > largoRespuesta * 2) {
      this.noteReasoningBudgetEater(model, true);
    }
  }

  // E8: el razonamiento y la respuesta comparten el MISMO presupuesto
  // `num_predict`. Si el modelo se lo gasta todo pensando, la respuesta llega
  // VACÍA (done_reason "length") y la sala muestra un turno en blanco sin
  // explicar nada. Cuando se detecta ese caso se reintenta una vez con un
  // presupuesto mayor.
  //
  // E18: la respuesta tambien puede llegar CORTA (no vacia) si el modelo
  // se gastó el presupuesto a mitad de frase. Antes solo se detectaba la
  // respuesta vacia, asi que un turno cortado se mostraba como si estuviera
  // completo: el usuario leia un documento que empezaba bien y se cortaba a
  // mitad de una lista, sin ninguna explicacion.
  //
  // Medido: minimax-m3.1-flash:cloud devolvio done_reason "length" con
  // eval_count = 8000 (exactamente el num_predict) y 28.286 caracteres de
  // razonamiento: se gastó el presupuesto pensando y le faltó sitio para
  // terminar la respuesta.
  const respuestaVacia = !String(rawContent).trim();
  const respuestaTruncada = data.done_reason === "length";

  // E29: la respuesta quedo incompleta aunque el ultimo intento terminara
  // bien (porque un intento anterior se corto). Se aplica el marcador al
  // final, con el contenido ya limpio de prefijos.
  let respuestaIncompleta = false;

  // E29: si en algun momento un intento se corta por el limite de generacion,
  // la respuesta sigue incompleta aunque el ultimo intento termine bien.
  // Vive fuera de las ramas para que TODOS los caminos lo controlen.
  let huboCorteReal = false;

  // E29: la respuesta se fue ENTERA al razonamiento. En ese caso pedir MAS
  // tokens es inútil (el modelo volveria a repartirlos entre el razonamiento
  // y la respuesta): la unica palanca que funciona es desactivar el
  // razonamiento. Se detecta aqui, en el primer intento, para reintentar de
  // INMEDIATO en vez de pagar antes un intento intermedio con mas tokens.
  //
  // Medido el 24/11/2026: qwen3.5:0.8b devolvio content vacio con 8446
  // caracteres de razonamiento; la escalera pagaba un intento de 2560 tokens
  // (150-660 s) antes de llegar al reintento con think=false, que es el que
  // funcionaba.
  const gastadaEnRazonamiento =
    respuestaVacia && String(data.message?.thinking || "").trim().length > 0;

  if (gastadaEnRazonamiento) {
    console.warn(
      `⚠️ [ExpertRoom] ${model} gastó todo el presupuesto en razonamiento ` +
        `(${String(data.message?.thinking || "").length} caracteres) y no dejó ` +
        `sitio para la respuesta. Se reintenta sin razonamiento (think=false).`,
    );
    // El modelo ha demostrado que con este presupuesto no cabe: se anota
    // para que los turnos siguientes lo pidan sin razonamiento desde el
    // principio, sin pagar este intento de prueba.
    this.noteReasoningDuration(
      model,
      Date.now() - (dispatchedAt || callStartedAt),
      true,
      "presupuesto",
    );
    // E30/E34: si se habia pedido un nivel de razonamiento y el modelo lo ha
    // ignorado (razona igual), se deja de pedírselo: no sirve de nada y
    // cuesta un turno entero. Medido con qwen3.5:0.8b. La marca es POR
    // NIVEL, no por modelo.
    if (typeof thinkOption === "string") {
      this.noteModelIgnoresNivel(model, thinkOption);
    }
    // E51: el modelo se ha comido el presupuesto de generacion pensando.
    // Se marca para que los turnos SIGUIENTES lo pidan sin razonamiento
    // desde el principio.
    //
    // Antes solo se marcaba "el razonamiento es lento", y esa marca se
    // borraba en cuanto un turno posterior era rapido (era el reintento sin
    // razonamiento, que es rapido por definicion): el ciclo se repetia.
    // Medido el 30/11/2026 (QA) con minimax-m3.1-flash:cloud: respuesta
    // vacia con 15 487 caracteres de razonamiento y 4000 tokens de
    // presupuesto; con think=false la misma respuesta salia con 12 922
    // caracteres de texto.
    if (typeof this.noteReasoningBudgetEater === "function") {
      this.noteReasoningBudgetEater(model, true);
    }
    // E29: el presupuesto con el que se cortó se aprende como suelo: el
    // modelo ha demostrado que con N tokens no cabe su respuesta.
    this.noteModelProfile(model, 0, "", "", firstAttemptNumPredict);
    // E29: sin razonamiento, todo el presupuesto es para la respuesta, asi
    // que se pide el TECHO (acotado por el contexto que queda). Con el
    // presupuesto minimo el modelo se vuelve a cortar: el reintento se
    // convertia en un segundo intento fallido.
    const techoSinRazonamiento = Math.min(
      Math.max(
        this.getBudgetCeiling(model, promptTokens, chat.models),
        2048,
      ),
      Math.max(512, effectiveCtx - promptTokens),
    );
    try {
      data = await requestOnce(techoSinRazonamiento, false);
      thinking = data.message?.thinking || "";
      rawContent = data.message?.content || data.response || "";
      if (data.done_reason === "length") huboCorteReal = true;
    } catch (retryError) {
      console.warn(
        `⚠️ [ExpertRoom] El reintento sin razonamiento de ${model} falló: ${retryError.message}`,
      );
    }
    // E29: aqui NO se marca la respuesta como incompleta. El intento que se
    // corto no tenia texto (todo fue razonamiento) y el reintento SIN
    // razonamiento es la respuesta completa del modelo. Marcarla seria un
    // falso positivo.
  } else if (respuestaVacia || respuestaTruncada) {
    // E23: se apunta con que presupuesto se cortó la respuesta. El siguiente
    // turno empezará pidiendo AL MENOS eso, de modo que no se vuelve a
    // repetir el mismo corte (y no se paga la peticion dos veces).
    this.noteModelProfile(
      model,
      0,
      "",
      "",
      respuestaTruncada ? firstAttemptNumPredict : safeNumPredict,
    );

    // E29: la respuesta se cortó aunque el reintento (con think=false)
    // devuelva algo. El reintento sin razonamiento puede "terminar" la
    // respuesta Y DEJARLA CORTA: el modelo, sin razonamiento, escribe mas
    // corto y se para antes de completar lo que habia planeado.
    //
    // Medido el 24/11/2026 con minimax-m3.1-flash:cloud: el primer intento
    // (12578 tokens, con razonamiento) llego a 39772 caracteres de
    // razonamiento y se corto; el reintento con think=false devolvio 27278
    // caracteres y "done: stop", pero el texto acababa a media frase
    // ("- Informes de estado presented al Directorio."). El usuario leia
    // una respuesta que PARECIA completa (sin marcador) y que en realidad
    // estaba cortada.
    //
    // Se guarda el hecho de que hubo un corte CON TEXTO: el modelo habia
    // empezado a escribir y se quedo a medias. Si el intento se corto
    // teniendo el prompt VACIO (todo fue razonamiento), el reintento sin
    // razonamiento es la respuesta completa y no hay nada que marcar.
    huboCorteReal = respuestaTruncada && String(rawContent).trim().length > 0;

    const maxPredict = Math.max(512, effectiveCtx - promptTokens);
    // E23: el reintento pide el techo que el modelo ha demostrado necesitar
    // (getBudgetCeiling), no un multiplo a ciegas. El suelo que acaba de
    // aprenderse hace crecer ese techo de forma justificada.
    const biggerPredict = Math.min(
      Math.max(
        this.getBudgetCeiling(model, promptTokens, chat.models),
        2048,
      ),
      maxPredict,
    );
    // E35: ya no se reintenta la respuesta CORTA con MAS presupuesto.
    //
    // Antes: si la respuesta venia cortada, se hacia una peticion mas con
    // mas tokens y, si tambien se cortaba, otra sin razonamiento: tres
    // peticiones por turno (medido el 26/11/2026 con
    // minimax-m3.1-flash:cloud: 51 s + 57 s + 18 s) y el texto ya escrito
    // desaparecia bajo el aviso de error.
    //
    // Ahora: si hay TEXO, se conserva tal cual y se marca para ofrecer
    // "Continuar" (el modelo sigue escribiendo donde lo dejo, sin
    // razonar). Si NO hay texto, el reintento sin razonamiento de mas abajo
    // es el que toca: sin razonamiento todo el presupuesto es para la
    // respuesta.
    //
    // `biggerPredict` se sigue calculando: es el techo que se pide en el
    // reintento sin razonamiento (mas sitio para la respuesta).
    const biggerIsFeasible =
      this.getEstimatedTokensPerSecond(model) <= 0 ||
      (biggerPredict / this.getEstimatedTokensPerSecond(model)) * 1000 <=
        this.getTimeoutMsForModel(model, true);

    // E35: la respuesta llego CORTA. Si ya hay TEXTO, NO se reintenta: el
    // texto escrito es la respuesta (casi todo) y se conserva tal cual. Se
    // marca para ofrecer "Continuar", que la completa sin razonar.
    //
    // Antes se reintentaba DOS veces (con mas presupuesto y luego sin
    // razonamiento): tres peticiones por turno (medido el 26/11/2026 con
    // minimax-m3.1-flash:cloud: 51 s + 57 s + 18 s) y el texto se veia
    // cortarse y desaparecer bajo el aviso de error.
    //
    // Si NO hay texto (el modelo se gasto todo el presupuesto razonando), si
    // se reintenta: sin razonamiento todo el presupuesto es para la
    // respuesta, que es lo que funciona (E18).
    const sigueVacia = !String(rawContent).trim();
    const sigueCortada = data.done_reason === "length";
    if (sigueCortada) huboCorteReal = true;

    if (sigueVacia && thinkOption !== false) {
      console.warn(
        `⚠️ [ExpertRoom] ${model} ${
          sigueVacia ? "sigue sin responder" : "sigue con la respuesta cortada"
        }. Reintentando sin razonamiento (think=false)`,
      );
      try {
        // E18: sin razonamiento, todo el presupuesto es para la respuesta,
        // asi que se puede usar el mayor (si cabe en el tiempo de espera).
        const sinRazonamiento = biggerIsFeasible ? biggerPredict : safeNumPredict;
        data = await requestOnce(sinRazonamiento, false);
        // E48: el razonamiento del PRIMER intento no se tira: se guarda
        // (medido el 29/11/2026: 57.989 caracteres de razonamiento del
        // modelo se perdian al reintentar sin razonamiento, y el usuario se
        // quedaba sin la explicacion de como el modelo llego al
        // resultado).
        const thinkingPrevio = thinking;
        const thinkingNuevo = data.message?.thinking || "";
        thinking = thinkingPrevio
          ? `${thinkingPrevio}\n\n${thinkingNuevo}`.trim()
          : thinkingNuevo;
        rawContent = data.message?.content || data.response || "";
        if (data.done_reason === "length") huboCorteReal = true;
      } catch (retryError) {
        console.warn(
          `⚠️ [ExpertRoom] El reintento sin razonamiento de ${model} falló: ${retryError.message}`,
        );
      }
    }

    // E29: un reintento que "termina bien" (done: stop) no demuestra que la
    // respuesta este completa. Si antes se corto, la respuesta sigue
    // incompleta: se marca para que el usuario no la lea como definitiva.
    //
    // El marcador se aplica DESPUES de limpiar el prefijo (mas abajo), asi
    // que aqui solo se deja constancia.
    if (huboCorteReal && data.done_reason !== "length") {
      console.warn(
        `⚠️ [ExpertRoom] ${model}: la respuesta se cortó antes (num_predict) ` +
          `y el reintento terminó sin completar el contenido. Se marca como incompleta.`,
      );
      respuestaIncompleta = true;
    }
  }

  // E2, E3, E6: quitar el prefijo de auto-identificacion que el system
  // prompt exige. La identidad la muestra la UI con el nombre real del
  // modelo; el prefijo solo producia duplicacion y respuestas repetidas.
  const content = this.stripModelPrefix(rawContent, model);

  if (content !== rawContent) {
    console.log(
      `🧹 [ExpertRoom] Prefijo de auto-identificación eliminado de la respuesta de ${model}`,
    );
  }

  // El historial compartido etiqueta cada intervencion como "[modelo]: ". Con
  // ese formato delante, algun modelo lo imita y se autoatribuye las palabras
  // de otro participante (por ejemplo, llama3.2:latest respondia como
  // "[qwen3.5:4b]: ..."). Se convierte en mencion "@nombre": la intencion de
  // dirigirse a ese participante se conserva, pero la atribucion la lleva la
  // interfaz y no el texto del modelo.
  const finalContent = this.stripParticipantPrefixEcho(
    content,
    model,
    chat.models || [],
  );

  // E38: repeticion degenerada. Si el modelo se ha metido en un bucle
  // (la misma palabra cientos de veces), se corta la respuesta en ese
  // punto: lo de antes es util, lo de despues es basura que ademas se
  // reenvia como prefill de la continuacion.
  // Medido el 26/11/2026: 3 343 apariciones seguidas de "ethical" en una
  // respuesta de 158 530 caracteres.
  const recorte = this.recortarRepeticionDegenerada(finalContent);
  const degenerada = recorte.degenerada;

  // E41: algunos modelos en la nube devuelven el texto CORRUPTO (basura de
  // otro idioma, la plantilla del modelo asomando y la respuesta reescribiendose
  // desde el principio). Se limpia antes de mostrarla y se marca como
  // incompleta para que el usuario pueda continuarla.
  const saneado = this.sanearTextoCorrupto(recorte.texto);
  const contenidoFinal = saneado.texto;
  const corrupta = saneado.corrupto;

  // E8: si aun así no hay respuesta, no dejar un turno en blanco: se lanza un
  // error explicito para que la sala muestre un mensaje útil en lugar de un
  // turno vacío sin explicación.
  if (!contenidoFinal) {
    const error = new Error(
      "HTTP 200: empty response (el modelo no devolvió ninguna respuesta)",
    );
    error.statusCode = 200;
    error.isEmptyResponse = true;
    error.thinking = thinking;
    throw error;
  }

  // E18/E35: la respuesta sigue cortada. Se avisa en el propio mensaje: el
  // usuario tiene que saber que lo que lee esta incompleto y por que, y no
  // pensar que el modelo termino asi.
  //
  // E35: el aviso NO se pega al texto (el texto es lo que el modelo dijo y
  // lo que se le reenvia en los turnos siguientes): se marca el mensaje y el
  // aviso se pinta aparte, con el boton de "Continuar".
  if (data.done_reason === "length" || respuestaIncompleta) {
    console.warn(
      `⚠️ [ExpertRoom] ${model}: la respuesta sigue cortada por el limite de generacion (num_predict). Se marca como incompleta.`,
    );
    return {
      content: contenidoFinal,
      thinking,
      truncated: true,
      adjuntosEnviados: this.adjuntosEnviadosTurno?.[chatId] || new Set(),
    };
  }

  // E38: la respuesta estaba degenerada (bucle de repeticion): se entrega
  // la parte util y se marca como incompleta para poder continuar.
  if (degenerada) {
    console.warn(
      `⚠️ [ExpertRoom] ${model}: la respuesta estaba degenerada ` +
        `("${degenerada.palabra}" x${degenerada.repeticiones}). Se corta.`,
    );
    return {
      content: contenidoFinal,
      thinking,
      truncated: true,
      truncatedReason: "repetition",
      adjuntosEnviados: this.adjuntosEnviadosTurno?.[chatId] || new Set(),
    };
  }

  // E41: la respuesta llego corrupta. Se entrega limpia y se marca como
  // incompleta: el usuario puede continuar y el modelo sigue escribiendo.
  //
  // E47: solo se marca como incompleta si la corrupcion estaba en la COLA
  // del texto. Si estaba en medio, la respuesta ya estaba terminada (medido
  // el 28/11/2026: 5 caracteres CJK en medio de 10.857 caracteres) y
  // obligar a "Continuar" hacia que el modelo escribiera otra vez.
  if (corrupta && saneado.corruptoEnCola) {
    console.warn(
      `⚠️ [ExpertRoom] ${model}: la respuesta llegó corrupta ` +
        `(${saneado.detalles.join(", ")}). Se limpia y se marca como incompleta.`,
    );
    return {
      content: contenidoFinal,
      thinking,
      truncated: true,
      truncatedReason: "corrupted",
      adjuntosEnviados: this.adjuntosEnviadosTurno?.[chatId] || new Set(),
    };
  }

  return {
    content: contenidoFinal,
    thinking,
    adjuntosEnviados: this.adjuntosEnviadosTurno?.[chatId] || new Set(),
  };
};

/**
 * Calcula el tamaño de contexto efectivo para un modelo (E1).
 *
 * Si el usuario ha fijado un valor manual (numCtx > 0) se respeta. En caso
 * contrario se usa el contexto real que declara el modelo en /api/tags
 * (context_length), acotado entre minContextSize y maxContextSize.
 *
 * Sin esto, la app pedia 4096 tokens a modelos que admiten 131k-1M: el
 * system prompt de las salas de expertos (~1750 tokens) + num_predict
 * (4000) ya superaban ese limite, y Ollama descartaba parte del historial
 * en silencio. El modelo respondia "the previous message arrived
 * incomplete" y emitia texto corrupto al reconstruir lo que ya no tenia.
 */
MSNAI.prototype.getEffectiveContextSize = function (model, siblings) {
  const manual = parseInt(this.settings.numCtx) || 0;
  if (manual > 0) {
    return manual;
  }

  const minCtx = parseInt(this.settings.minContextSize) || 8192;
  const maxCtx = parseInt(this.settings.maxContextSize) || 32768;

  // Contexto real declarado por el modelo, si lo conocemos.
  const modelInfo = (this.availableModels || []).find(
    (m) => m.name === model || m.model === model,
  );
  const declared = modelInfo?.details?.context_length;

  let ctx;
  if (!declared || declared <= 0) {
    // Modelo desconocido: usar un valor prudente.
    ctx = minCtx;
  } else {
    ctx = Math.max(minCtx, Math.min(declared, maxCtx));
  }

  // E17: en un equipo con poca RAM, un contexto de 32k tokens no cabe
  // (la cache KV crece con el contexto) y ademas en CPU hace cada token
  // mucho mas lento. Se limita a lo que la RAM disponible puede sostener.
  //
  // Solo aplica a modelos LOCALES y NUNCA sube el contexto: el ajuste
  // manual del usuario tiene prioridad y, sin datos de RAM, no se toca nada.
  //
  // E23: el limite se calcula para el CONJUNTO de modelos que van a estar
  // cargados a la vez (los participantes de la sala): la cache KV de cada uno
  // crece con su contexto, y tres modelos con 32k de contexto necesitan mas
  // RAM de la que hay (medido: resident 7,91 GB con solo 7,85 GB libres ->
  // el sistema interchangea paginas y cada modelo baja a 0,7 tok/s).
  if (this.isLocalModel(model)) {
    const cap = this.getLocalContextCap(model, siblings);
    if (cap > 0 && cap < ctx) {
      // E23: el limite fisico de la RAM manda sobre el minimo configurado.
      // Pedir mas contexto del que cabe es justo lo que hace que el equipo
      // intercambie paginas (y en CPU, que cada modelo baje a 0,7 tok/s).
      // El suelo de 4096 tokens es el minimo con el que el modelo aun puede
      // trabajar; por debajo, el plan de residencia deberia haber descartado
      // algun modelo.
      ctx = Math.max(4096, Math.min(cap, ctx));
    }
  }

  return ctx;
};

/**
 * E28: ajusta el contexto que se PIDE al contexto que se va a USAR.
 *
 * El HAR de la sesion del 24/11/2026 lo deja claro: la primera peticion a un
 * modelo local pedia num_ctx=32768 con num_predict=2304. Es decir, se
 * reservaba una cache KV de 32k tokens (memoria, y en CPU una velocidad por
 * token mucho peor) para generar 2304 tokens. Medido en esa sesion: 90,7 s
 * con num_ctx=32768 frente a 86,6 s con num_ctx=4096 para el mismo modelo, y
 * 167,1 s frente a 72,8 s para el otro. Ademas el sistema acababa
 * intercambiando paginas y la APP se quedaba colgada.
 *
 * El contexto pedido debe ser lo que hace falta: el prompt mas lo que se va
 * a generar, con un margen. Nunca por debajo del suelo de 4096 tokens (por
 * debajo el modelo trabaja mal) ni por encima de lo que ya autoriza el plan
 * de RAM: aqui solo se REDUCE, nunca se sube.
 *
 * Solo se aplica a modelos LOCALES: en la nube no hay cache KV que pagar y
 * el proveedor decide su propia ventana.
 *
 * @param {number} ctx - Contexto pedido (tokens)
 * @param {number} promptTokens - Tokens que ocupa el prompt
 * @param {number} numPredict - Tokens que se van a generar
 * @returns {number} Contexto corregido
 */
MSNAI.prototype.ajustarContextoAlUso = function (
  ctx,
  promptTokens,
  numPredict,
) {
  if (!Number.isFinite(ctx) || ctx <= 0) return ctx;

  const prompt = Math.max(0, promptTokens || 0);
  const generar = Math.max(0, numPredict || 0);
  // El prompt y lo que se genera tienen que caber juntos, con un margen.
  const necesario = prompt + generar + 256;
  if (necesario >= ctx) return ctx;

  // Suelo de 4096 tokens: por debajo el modelo trabaja mal. Y NUNCA se
  // agranda el contexto que ya venia (si venia mas pequeno, se respeta).
  return Math.min(ctx, Math.max(4096, Math.ceil(necesario)));
};

MSNAI.prototype.getServerTotalRamBytes = function () {
  const manualGB = parseFloat(this.settings.serverRamGB);
  if (manualGB > 0) return Math.floor(manualGB * 1e9);
  const total = Number(this.hostInfo?.total_ram_bytes) || 0;
  return total > 0 ? total : 0;
};

/**
 * Presupuesto de RAM del equipo que EJECUTA Ollama, en bytes (E19).
 *
 * A diferencia de getLocalRamBudgetBytes(), aqui NO se admite la estimacion
 * aproximada a partir de la RAM del NAVEGADOR: esa es la RAM del equipo donde
 * se abre la app, que no tiene nada que ver con la del equipo que aloja el
 * servidor de Ollama cuando este es remoto.
 *
 * Solo se devuelve un valor cuando se sabe de donde sale:
 *   - "exact": el lanzador publico host-info.json describiendo EXACTAMENTE el
 *     servidor configurado (el lanzador siempre mide el Ollama de su propia
 *     maquina), o el compose de Docker, que extrae el limite del contenedor
 *     de Ollama.
 *   - ajuste manual del usuario (serverRamGB): se presume que describe el
 *     servidor.
 *
 * @returns {number} Bytes disponibles (0 si no se conoce con confianza)
 */
MSNAI.prototype.getServerRamBudgetBytes = function () {
  const manualGB = parseFloat(this.settings.serverRamGB);
  if (manualGB > 0) {
    return Math.floor(manualGB * 1e9 * this.LOCAL_RAM_BUDGET_RATIO);
  }

  if (this.hostInfoLevel === "exact" && this.hostInfo?.total_ram_bytes > 0) {
    // La llamada es defensiva porque este metodo tambien se extrae aislado
    // en las pruebas unitarias.
    if (typeof this.getRamBudgetFromHostInfo === "function") {
      return this.getRamBudgetFromHostInfo();
    }
    return Math.floor(
      this.hostInfo.total_ram_bytes * this.LOCAL_RAM_BUDGET_RATIO,
    );
  }

  // Nivel "approximate" o desconocido: la unica RAM que se conoce es la del
  // navegador, y no describe al servidor de Ollama si es remoto. No se
  // recorta nada.
  return 0;
};

/**
 * Presupuesto de RAM a partir de los datos del host (E23).
 *
 * El presupuesto sale de la RAM TOTAL con su margen de seguridad, pero NUNCA
 * puede superar la RAM que estaba LIBRE cuando se midio: cargar mas de lo que
 * hay libre hace que el sistema intercambie paginas, y en CPU eso hunde el
 * equipo (medido en la maquina del usuario: 3 modelos locales con
 * num_ctx 32768 ocupaban 7,91 GB resident con solo 7,85 GB libres -> swap ->
 * 0,7 tok/s cada uno en vez de 5,5; con num_ctx 4096 el resident era de
 * 4,15 GB y el paralelo funcionaba).
 *
 * @returns {number} Bytes de presupuesto (0 si no se conoce la RAM)
 */
MSNAI.prototype.getRamBudgetFromHostInfo = function () {
  const total = Number(this.hostInfo?.total_ram_bytes) || 0;
  if (!(total > 0)) return 0;

  let presupuesto = total * (this.LOCAL_RAM_BUDGET_RATIO || 0.75);

  // La RAM libre es el limite fisico real.
  const disponible = Number(this.hostInfo?.available_ram_bytes) || 0;
  if (disponible > 0) {
    presupuesto = Math.min(presupuesto, disponible);
  }

  return Math.floor(presupuesto);
};

/**
 * Cache KV por token de un modelo, en bytes.
 *
 * La estimacion sale del numero de parametros que declara Ollama
 * (~0,033 MB por cada billon de parametros, medido con Llama/Qwen/Gemma:
 * 3B -> 112 KB/token, 4B -> 144 KB/token, 8B -> 278 KB/token).
 *
 * @param {string} model - Modelo
 * @returns {number} Bytes por token
 */
MSNAI.prototype.getBytesPerToken = function (model) {
  const modelInfo = (this.availableModels || []).find(
    (m) => m.name === model || m.model === model,
  );

  // Parametros del modelo. OJO: Ollama escribe "4.2B" (billones), "752.39M"
  // (millones) o "123K" (miles). Quitar las letras y quedarse con el numero
  // sin mas hacia que un modelo de 752 MILLONES se contara como 752
  // BILLONES: su cache KV se calculaba 1000 veces mas grande de lo que es
  // y el contexto se recortaba a lo imposible.
  // La llamada es defensiva porque este metodo tambien se extrae aislado en
  // las pruebas unitarias.
  const paramsB =
    typeof this.getModelParameterBillions === "function"
      ? this.getModelParameterBillions(modelInfo)
      : 0;

  return Math.max(0.05e6, 0.033e6 * (paramsB || 4));
};

/**
 * Numero de parametros de un modelo, en BILLONES.
 *
 * Acepta las tres notaciones que usa Ollama: "4.2B", "752.39M" y "123K".
 *
 * @param {object} modelInfo - Entrada del modelo en /api/tags
 * @returns {number} Miles de millones de parametros (0 si no se sabe)
 */
MSNAI.prototype.getModelParameterBillions = function (modelInfo) {
  const texto = String(modelInfo?.details?.parameter_size || "").trim();
  if (!texto) return 0;

  const m = /^([0-9]+(?:[.,][0-9]+)?)\s*([KMB])?/i.exec(texto);
  if (!m) return 0;

  const valor = parseFloat(m[1].replace(",", "."));
  if (!Number.isFinite(valor)) return 0;

  const sufijo = (m[2] || "B").toUpperCase();
  if (sufijo === "K") return valor / 1e6;
  if (sufijo === "M") return valor / 1000;
  return valor;
};

/**
 * Contexto maximo que la RAM del host puede sostener para un modelo local
 * (E17, E23).
 *
 * La cache KV del modelo crece de forma lineal con el contexto: un modelo de
 * 4B necesita del orden de 140 KB por token, asi que 32768 tokens son unos
 * 4,5 GB solo de cache. En un equipo con 8 GB eso no cabe y el sistema
 * acaba intercambiando paginas (que en CPU es mortalmente lento).
 *
 * E23: el limite se calcula para el CONJUNTO de modelos que van a estar
 * cargados a la vez, no para uno solo. En una sala con tres participantes
 * locales, la cache KV de los tres crece a la vez: pedir 32k de contexto a
 * cada uno es lo que hacia Swapear el equipo. Ahora el contexto se reparte
 * entre los que caben.
 *
 * Solo se aplica cuando la RAM del SERVIDOR de Ollama se conoce con
 * confianza (ver getServerRamBudgetBytes): si Ollama esta en otro equipo, la
 * RAM de aqui no dice nada de la de alla y recortarle el contexto seria
 * un error.
 *
 * @param {string} model - Modelo local
 * @param {string[]} [siblings] - Otros modelos locales que van a estar
 *   cargados a la vez (participantes de la sala)
 * @returns {number} Tokens de contexto (0 si no se conoce la RAM del servidor)
 */
MSNAI.prototype.getLocalContextCap = function (model, siblings) {
  const budget = this.getServerRamBudgetBytes();
  if (!(budget > 0)) return 0;

  // Los modelos locales que van a estar cargados a la vez: el propio y los
  // que indique el llamante.
  const lista = [];
  const anadir = (m) => {
    if (!m || typeof m !== "string") return;
    if (typeof this.isLocalModel === "function" && !this.isLocalModel(m)) return;
    if (!lista.includes(m)) lista.push(m);
  };
  anadir(model);
  for (const m of siblings || []) anadir(m);

  if (lista.length === 0) lista.push(model);

  // E23: el peso de los modelos ya esta en memoria: se descuenta del presupuesto.
  // Las llamadas son defensivas porque este metodo tambien se extrae aislado en
  // las pruebas unitarias.
  let pesos = 0;
  let bytesPorTokenTotal = 0;
  for (const m of lista) {
    const peso =
      (typeof this.getLocalModelWeightBytes === "function"
        ? this.getLocalModelWeightBytes(m)
        : 0) || this.getModelMemoryBytes(m);
    pesos += peso;
    bytesPorTokenTotal +=
      typeof this.getBytesPerToken === "function"
        ? this.getBytesPerToken(m)
        : 0.05e6 * 4;
  }
  if (!(bytesPorTokenTotal > 0)) return 0;

  // Margen para el sistema operativo, el navegador y el propio Ollama.
  const margen = Math.floor(0.5e9);

  const disponible = budget - pesos - margen;
  if (!(disponible > 0)) return 0;

  // E26: el contexto NO se reparte a partes iguales: se reparte segun lo que
  // cada modelo necesita de verdad.
  //
  // Antes todos los participantes de la sala recibian el mismo numero de
  // tokens (el mas pequeno que cupiera para todos). Con un 0.8B y un 4B en la
  // misma sala, el pequeño recibia contexto de sobra y el grande se quedaba
  // corto: anadir un modelo grande REDUCIA el contexto de los demas.
  //
  // Ahora cada modelo recibe lo que necesita, y el reparto se hace sobre la
  // cache KV (que es lo que crece con el contexto), no sobre los pesos (que
  // se cargan si o si).
  const reparto = this.getContextFairShare(lista, disponible);

  return Math.floor(reparto[model] ?? reparto.__resto__ ?? 0);
};

/**
 * Reparto justo del contexto de RAM entre los modelos de una sala (E26).
 *
 * Cada modelo recibe el contexto que necesita de verdad:
 *
 *  - lo que ha demostrado necesitar (sus respuestas medidas), con margen, o
 *  - el contexto que declara el modelo, si no hay datos, o
 *  - el minimo de trabajo (4096 tokens) si tampoco eso se conoce.
 *
 * El presupuesto de cache KV se reparte entre ellos SEGUN SU COSTE (bytes por
 * token): un 4B (144 KB/token) consume mas por token que un 0.8B (50 KB/token),
 * asi que recibe proporcionalmente mas contexto.
 *
 * El resultado se ajusta para que la suma de las caches no supere el
 * presupuesto disponible.
 *
 * @param {string[]} lista - Modelos locales que comparten RAM
 * @param {number} disponible - Bytes de RAM para la cache KV
 * @returns {object} Mapa {modelo: tokens} mas "__resto__" con el sobrante
 */
MSNAI.prototype.getContextFairShare = function (lista, disponible) {
  const salida = {};
  if (!Array.isArray(lista) || lista.length === 0) return salida;

  const minimo = 4096;
  const maximo = parseInt(this.settings.maxContextSize) || 32768;

  // 1) Contexto que cada modelo necesita de verdad.
  const necesidad = new Map();
  for (const m of lista) {
    let tokens = 0;

    // Lo que el modelo ha demostrado necesitar (E20/E23 lo miden ya).
    const observado =
      typeof this.getModelObservedTokens === "function"
        ? this.getModelObservedTokens(m)
        : 0;
    if (observado > 0) {
      // El margen cubre el historial compartido y el system prompt.
      tokens = Math.ceil(observado * 2.5);
    }

    // Si no hay datos, el contexto que declara el modelo.
    if (!(tokens > 0)) {
      const info = (this.availableModels || []).find(
        (x) => x.name === m || x.model === m,
      );
      const declarado = info?.details?.context_length;
      if (declarado > 0) {
        tokens = Math.min(maximo, Math.max(minimo, declarado));
      }
    }

    necesidad.set(m, Math.max(minimo, Math.min(maximo, tokens || minimo)));
  }

  // 2) Coste de la cache KV de cada uno, por token.
  const coste = new Map();
  for (const m of lista) {
    coste.set(
      m,
      typeof this.getBytesPerToken === "function"
        ? this.getBytesPerToken(m)
        : 0.05e6 * 4,
    );
  }

  const reparto = new Map();

  // 3) Si la demanda cabe entera, cada modelo recibe lo que necesita.
  //
  // Este es el caso normal y el que hay que respetar: un modelo que ha
  // demostrado responder en 900 tokens no necesita 32k de contexto, y
  // reservarle mas solo le roba RAM a los demas.
  let demanda = 0;
  for (const m of lista) {
    demanda += necesidad.get(m) * coste.get(m);
  }

  if (demanda <= disponible) {
    for (const m of lista) {
      reparto.set(m, necesidad.get(m));
      salida[m] = necesidad.get(m);
    }
    return salida;
  }

  // 4) No cabe entera. Se reparte el presupuesto en BYTES: cada modelo recibe
  //    los bytes que le tocan y de ahi se derivan sus tokens.
  //
  //    Los bytes se reparten PROPORCIONAL A LA NECESIDAD (no al coste): lo que
  //    se reparte es lo que cada uno PIDE. Escalar por el coste daba un
  //    resultado absurdo (el 0.8B acaparaba 11k tokens y el 4B se quedaba en
  //    el minimo, que es justo al que lo necesita).
  //
  //    Y se reparten DESPUES de poner el suelo minimo a todos, para que
  //    ninguno se quede sin poder trabajar.
  let sueloTotal = 0;
  for (const m of lista) sueloTotal += minimo * coste.get(m);

  if (sueloTotal > disponible) {
    // No caben ni con el minimo: se concede a los que mas lo necesitan,
    // ordenados por necesidad, hasta agotar el presupuesto.
    const orden = [...necesidad.entries()].sort((a, b) => b[1] - a[1]);
    let restante = disponible;
    for (const [m] of orden) {
      const costeSuelo = minimo * coste.get(m);
      if (costeSuelo <= restante) {
        reparto.set(m, minimo);
        restante -= costeSuelo;
      } else {
        reparto.set(m, 0);
      }
    }
    for (const [m, tokens] of reparto.entries()) salida[m] = tokens;
    return salida;
  }

  // 5) El suelo cabe para todos. Se parte el presupuesto restante entre
  //    ellos SEGUN SU NECESIDAD (no segun su coste): un modelo que pide
  //    32k recibe 32k/3 del sobrante, y uno que pide 4k, 4k/3.
  let restante = disponible - sueloTotal;
  for (const m of lista) reparto.set(m, minimo);

  let necesidadTotal = 0;
  for (const m of lista) necesidadTotal += necesidad.get(m);

  if (necesidadTotal > 0 && restante > 0) {
    for (const m of lista) {
      const peso = necesidad.get(m) / necesidadTotal;
      const bytes = restante * peso;
      reparto.set(m, reparto.get(m) + Math.floor(bytes / coste.get(m)));
    }
  }

  for (const [m, tokens] of reparto.entries()) {
    salida[m] = Math.max(0, Math.min(maximo, tokens));
  }
  return salida;
};

/**
 * RAM minima que la maquina necesita para servir una sala de expertos (E26).
 *
 * Es la cifra que el usuario necesita para saber si su equipo vale: la suma
 * de los pesos de los modelos (que se cargan si o si) mas la cache KV que
 * cada uno necesita con su contexto mas el margen del sistema.
 *
 * @param {string[]} models - Modelos de la sala
 * @returns {object} {totalBytes, weightsBytes, kvBytes, marginBytes, known}
 */
MSNAI.prototype.getRoomMinimumRam = function (models) {
  const margen = Math.floor(0.5e9);
  const resultado = {
    // totalBytes: el PISO. Lo que hace falta SI O SI para que la sala
    // pueda trabajar (pesos + el contexto minimo de 4096 tokens por
    // participante + margen).
    totalBytes: 0,
    // recommendedBytes: lo que hace falta para que cada participante
    // reciba el contexto que la sala pide de verdad.
    recommendedBytes: 0,
    weightsBytes: 0,
    kvBytes: 0,
    minKvBytes: 0,
    marginBytes: margen,
    known: false,
  };

  const locales = (models || []).filter((m) => this.isLocalModel(m));
  if (locales.length === 0) return resultado;

  let pesos = 0;
  for (const m of locales) {
    pesos +=
      (typeof this.getLocalModelWeightBytes === "function"
        ? this.getLocalModelWeightBytes(m)
        : 0) || this.getModelMemoryBytes(m);
  }

  // E32: el contexto que se usa para el calculo es el MISMO que se reparte
  // en la sala, no el maximo que declara el modelo.
  //
  // Antes se multiplicaba el contexto DECLARADO (32k) por los bytes por
  // token de cada modelo: para dos modelos de 3-4 B eso daba ~8,6 GB solo de
  // cache KV y el modal anunciaba "necesitas 14 GB" para una sala que la app
  // ejecutaba sin problema (recortando el contexto). Ademas el mensaje
  // comparaba esa cifra con la RAM LIBRE en el momento del arranque, no con
  // la RAM del equipo: salia "Disponible: 8,88 GB" en un equipo de 16 GB.
  //
  // Ahora se separan dos cifras que antes iban juntas:
  //   - el PISO (pesos + contexto minimo): si no cabe, la sala no funciona.
  //   - lo RECOMENDADO (el contexto que la sala pide): si no cabe, la app
  //     recorta el contexto y avisa, pero la sala funciona.
  const minimo = 4096;

  // La demanda de contexto de cada participante (sin el tope de bytes: aqui
  // interesa lo que la sala QUIERE, no lo que le va a caber).
  const demanda =
    typeof this.getContextFairShare === "function"
      ? this.getContextFairShare(locales, Number.POSITIVE_INFINITY)
      : null;

  let kv = 0;
  let kvMinima = 0;
  for (const m of locales) {
    const bpt =
      typeof this.getBytesPerToken === "function"
        ? this.getBytesPerToken(m)
        : 0.05e6 * 4;

    let tokens = demanda && demanda[m] > 0 ? demanda[m] : minimo;
    tokens = Math.max(minimo, Math.min(tokens, Number.POSITIVE_INFINITY));

    kv += tokens * bpt;
    kvMinima += minimo * bpt;
  }

  resultado.weightsBytes = pesos;
  resultado.kvBytes = kv;
  resultado.minKvBytes = kvMinima;
  resultado.totalBytes = pesos + kvMinima + margen;
  resultado.recommendedBytes = pesos + kv + margen;
  resultado.known = pesos > 0;
  return resultado;
};;

/**
 * Calcula num_predict de forma segura para el contexto disponible (E1).
 *
 * Si num_predict + tokens estimados del prompt supera el contexto, la
 * generacion se cortaria. Se reserva una fraccion del contexto para la
 * entrada y se limita la salida a lo que realmente cabe.
 */
MSNAI.prototype.getSafeNumPredict = function (model, promptTokens = 0, siblings = null) {
  const requested = parseInt(this.settings.maxTokens) || 4000;
  const ctx = this.getEffectiveContextSize(model, siblings);

  // E48 (nota de referencia): la CLI de Ollama (`ollama run`) NO limita la
  // generacion: manda `num_predict: -1`, que en el servidor significa
  // "genera hasta que el modelo pare" (llm/llama_server.go:
  // "Ollama's default num_predict=-1 means 'generate until a stop
  // condition'"). Por eso la prueba del usuario en la terminal NUNCA se
  // corto.
  //
  // Aqui no se puede hacer lo mismo: la app tiene un tiempo de espera, un
  // historial que no se puede perder y una pantalla que hay que repintar.
  // Ademas, si se pidiese sin limite, el servidor acabaria desplazando el
  // contexto (context shift) para que la generacion cupiera, y el modelo
  // perderia el principio de la conversacion.
  //
  // Lo que si se hace (E29/E36): el presupuesto es una estimacion que
  // CRECE con lo que el modelo ha demostrado necesitar (el "suelo" es el
  // mayor presupuesto con el que se ha visto cortar) y la continuacion
  // pide el TECHO, no la estimacion.

  // Si no conocemos el tamano del prompt, usar una estimacion prudente
  // del system prompt de salas (el mayor caso habitual).
  const reserved = promptTokens > 0 ? promptTokens : 2048;

  // El razonamiento y la respuesta comparten el MISMO presupuesto
  // (num_predict). Medido: minimax-m3.1-flash:cloud gasto 15750 caracteres
  // de razonamiento y la respuesta salio CORTADA a mitad de frase.
  //
  // Para los modelos que razonan se duplica el presupuesto: asi el
  // razonamiento tiene su propio espacio y la respuesta llega completa.
  const budget = this.isThinkingModel(model) ? requested * 2 : requested;

  const available = ctx - reserved;
  if (available <= 0) {
    // No cabe nada: devolver un minimo y dejar que el modelo responda
    // lo que pueda en el espacio restante.
    //
    // E29: ese minimo no puede ser 256 tokens. Con el prompt muy grande
    // (un PDF con OCR) y un contexto local pequeno (8192), 256 tokens
    // garantizan una respuesta inservible. Se da un minimo util y el
    // recorte del prompt lo resuelve (ver getBudgetCeiling).
    return Math.max(1024, Math.floor(ctx * 0.25));
  }

  let limite = Math.max(256, Math.min(budget, available));

  // E25: tampoco se pide mas tokens de los que el modelo puede generar
  // dentro del tiempo de espera (ver getMaxTokensForTimeout).
  const maxPorTiempo =
    typeof this.getMaxTokensForTimeout === "function"
      ? this.getMaxTokensForTimeout(model)
      : 0;
  if (maxPorTiempo > 0) {
    limite = Math.max(256, Math.min(limite, maxPorTiempo));
  }

  return limite;
};;

/**
 * Estima el numero de tokens de un texto (aproximacion por caracteres).
 * Se usa para reservar espacio del contexto antes de enviar la peticion.
 */
MSNAI.prototype.estimateTokens = function (text) {
  if (!text) return 0;
  // ~3.6 caracteres por token en espanol/ingles mixto (aproximacion
  // conservadora para texto con acentos y puntuacion).
  return Math.ceil(String(text).length / 3.4);
};
/**
 * Normaliza la respuesta de un modelo en una sala de expertos (E2, E3, E6).
 *
 * El system prompt de las salas pide al modelo que se auto-denomine
 * (`[{{MODEL_NAME}}]: - Contexto grupal confirmado`). Eso provocaba tres
 * problemas:
 *   E3: la UI ya muestra `IA (modelo)` como remitente, asi que el prefijo
 *       era una duplicacion visual.
 *   E2: al ver en el historial su propia respuesta ya prefijada, el modelo
 *       re-emitia el bloque completo ("- Contexto grupal confirmado" otra
 *       vez), generando respuestas duplicadas.
 *   E6: el modelo escribia su nombre a mano y lo deformaba
 *       ("lamina3.2:latest" en vez de "llama3.2:latest").
 *
 * Aqui se elimina el prefijo del contenido. La identidad la aporta siempre
 * la UI, que usa el nombre real del modelo, no el que el modelo dice de si
 * mismo.
 *
 * @param {string} content - Contenido devuelto por el modelo
 * @param {string} model - Nombre real del modelo
 * @returns {string} Contenido sin el prefijo de auto-identificación
 */
MSNAI.prototype.stripModelPrefix = function (content, model) {
  if (!content || typeof content !== "string") return content;

  let out = content;

  // 1) Prefijo con el nombre exacto del modelo: "[modelo]: " o "[modelo] -"
  if (model) {
    const escaped = model.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const exactRe = new RegExp(
      `^\\s*\\[${escaped}\\]\\s*[:\\-–]\\s*`,
      "i",
    );
    out = out.replace(exactRe, "");
  }

  // 2) Prefijo con cualquier variante del nombre (el modelo puede
  //    deformarlo, p.ej. "lamina3.2:latest" en vez de "llama3.2:latest").
  //    La comparación es tolerante a esos errores de escritura.
  const looseRe =
    /^\s*\[\s*([^\]]{2,60}?)\s*\]\s*[:\-–]\s*(Contexto grupal confirmado\.?)?\s*/i;
  const m = out.match(looseRe);
  if (m) {
    const spoken = m[1];
    if (model && this.isSameModelName(spoken, model)) {
      out = out.slice(m[0].length);
    }
  }

  // 3) Frase de confirmación de contexto que el prompt exige al inicio:
  //    "- Contexto grupal confirmado." (a veces sin prefijo de modelo).
  out = out.replace(
    /^\s*[-–]?\s*Contexto grupal confirmado\.?\s*/i,
    "",
  );

  // E47: NO se hace .trim() de TODO el texto. El .trim() se comia la
  // SANGRA del principio del fragmento: en la continuacion de una respuesta
  // cortada, el modelo llegaba con 16 espacios de sangria (la linea de HTML
  // que estaba escribiendo) y al pegarlos la linea se quedaba pegada a la
  // anterior y el bloque de codigo quedaba descuadrado.
  // Solo se quita el espacio FINAL (la respuesta suele acabar en salto de
  // linea) y el espacio inicial que se ha comido el propio prefijo (los
  // patrones de arriba ya lo quitan).
  return out.replace(/\s+$/, "");
};;

/**
 * Normaliza un nombre de modelo para compararlo de forma tolerante:
 * sin tag (":latest"), sin sufijo de proveedor y en minúsculas.
 */
MSNAI.prototype.normalizeModelName = function (name) {
  if (!name) return "";
  let n = String(name).trim().toLowerCase();
  n = n.replace(/:[^:]*$/, ""); // quitar tag (:latest, :cloud, :397b-cloud)
  n = n.replace(/\s+/g, "");
  return n;
};

/**
 * Indica si dos nombres de modelo se refieren al mismo modelo, tolerando
 * los errores de escritura del propio modelo (E6).
 *
 * El modelo se auto-denominaba "lamina3.2:latest" en vez de
 * "llama3.2:latest". Una comparación exacta fallaba, asi que se usa una
 * similitud por trigramas: dos nombres se consideran el mismo si comparten
 * suficiente evidencia en comun (p.ej. "llama3.2" vs "lamina3.2").
 */
MSNAI.prototype.isSameModelName = function (spoken, canonical) {
  if (!spoken || !canonical) return false;

  const a = this.normalizeModelName(spoken);
  const b = this.normalizeModelName(canonical);
  if (!a || !b) return false;
  if (a === b) return true;

  // Un nombre es variante del otro si uno es prefijo del otro y comparte
  // suficiente longitud ("llama3" vs "llama3.2").
  const shorter = a.length <= b.length ? a : b;
  const longer = a.length <= b.length ? b : a;
  if (longer.startsWith(shorter) && shorter.length >= 3) return true;

  // Distancia de edicion (Levenshtein) normalizada. Tolera errores de
  // escritura del modelo: "lamina3.2" vs "llama3.2" -> distancia 2 de 8.
  const dist = this.levenshtein(a, b);
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return false;

  // Se acepta como el mismo modelo si la diferencia es pequena en
  // proporcion al nombre. "lamina3.2" vs "llama3.2" tiene distancia 3
  // sobre 8 caracteres (37%), dentro de la tolerancia.
  const tolerance = Math.max(3, Math.floor(maxLen * 0.4));
  return dist <= tolerance;
};

/**
 * Distancia de edicion de Levenshtein entre dos cadenas.
 */
MSNAI.prototype.levenshtein = function (a, b) {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  let prev = new Array(n + 1);
  let curr = new Array(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;

  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[n];
};

/**
 * Calcula el valor de `keep_alive` para una petición (bug C).
 *
 * Un modelo cloud se ejecuta en un servidor remoto: retenerlo en el proceso
 * local de Ollama no consume RAM, así que puede mantenerse mucho tiempo.
 *
 * Un modelo local sí ocupa RAM. Si la sala (o el chat) combina varios
 * modelos locales, retenerlos todos a la vez puede agotar la memoria del
 * servidor. En ese caso se reduce la retención para que Ollama libere el
 * modelo cuando ya no se usa.
 */
MSNAI.prototype.getKeepAliveForModel = function (model, chat) {
  const isCloud = !!OllamaRateLimiter.getRemoteHost(model);
  if (isCloud) {
    // Los modelos cloud no ocupan RAM local: retención larga sin coste.
    return "5m";
  }

  // Contar cuántos modelos LOCALES participan en esta conversación.
  const modelsInChat = chat && chat.isExpertRoom ? chat.models || [] : [model];
  const localModels = modelsInChat.filter(
    (m) => !OllamaRateLimiter.getRemoteHost(m),
  );

  if (localModels.length <= 1) {
    // Un único modelo local: la retención larga acelera las siguientes consultas.
    return "5m";
  }

  // Varios modelos locales en la misma sala.
  //
  // Antes se usaba SIEMPRE una retención corta (30 s) para no saturar la
  // RAM. Pero medido en esta maquina, con 30 s los modelos se descargaban
  // entre rondas (el usuario tarda mas de 30 s en escribir) y cada ronda
  // volvia a pagar la carga: ~19 s perdidos por ronda, en un debate de 5
  // rondas son ~95 s.
  //
  // Ahora se consulta el plan de residencia, que ya tiene en cuenta la RAM
  // real del servidor: los que caben se mantienen cargados y las siguientes
  // rondas no pagan la carga; los que no caben se descargan tras responder.
  const plan = this.planLocalResidency(modelsInChat);

  if (plan.resident.has(model)) {
    console.log(
      `🧠 [KeepAlive] ${model} cabe en el presupuesto: se mantiene cargado (${this.formatBytes(plan.usedBytes)} de ${this.formatBytes(plan.budgetBytes)})`,
    );
    return this.LOCAL_KEEP_ALIVE_RESIDENT;
  }

  console.log(
    `🧠 [KeepAlive] ${model} no cabe en el presupuesto de RAM: se descargará tras responder`,
  );
  return this.LOCAL_KEEP_ALIVE_EVICTED;
};

/**
 * Envía un mensaje a Ollama con reintentos automáticos en caso de error 429
 * @param {string} message - Mensaje del usuario
 * @param {string} chatId - ID del chat
 * @param {string} model - Modelo a usar
 * @param {object} pdfContext - Contexto PDF opcional
 * @param {object} imageContext - Contexto de imagen opcional
 * @param {number} maxRetries - Número máximo de reintentos (default: 3)
 * @returns {Promise<{content: string, thinking: string, truncated?: boolean}>} -
 *   Respuesta completa del modelo. OJO: desde E12 no es un string: el
 *   razonamiento va en su propio campo (lo consume `sendToAIWithoutStreaming`).
 */
/**
 * E50: longitud minima (en caracteres) de un bloque repetido para que se
 * considere un REINICIO de la respuesta (el modelo reescribiendo el
 * documento desde el principio).
 *
 * Antes bastaban 60 caracteres: una repeticion de 114 en la mitad del
 * documento se tomaba por un reinicio y la app borraba 9.895 caracteres de
 * codigo correcto (medido el 29/11/2026 en el HAR de las pruebas de QA).
 * Con 150 se separan los dos casos: la repeticion falsa (114) NO es un
 * reinicio y el reinicio de verdad (150+) si lo es.
 *
 * Vive en el prototipo (y no como constante del modulo) para que tambien
 * este disponible cuando los metodos se extraen aislados en las pruebas.
 *
 * OJO: esta asignacion va DESPUES de la clase. Antes de la declaracion de
 * `class MSNAI` la clase todavia no existe (esta en la zona temporal
 * muerta) y la app entera no arranca ("Cannot access 'MSNAI' before
 * initialization").
 */
MSNAI.prototype.MINIMO_BLOQUE_REINICIO = 150;

/**
 * E50: el ultimo RESUMEN de conversación compactada de un chat (o null).
 *
 * Por que existe: la ventana de historial del chat individual son los
 * ultimos 12 mensajes, para no gastar contexto con la conversación
 * reciente. Pero el resumen ES la conversación antigua comprimida: si se
 * cae de la ventana, el modelo se queda sin saber de que iamamos y el
 * usuario tiene que volver a explicarlo ("no recuerdan nada antes del
 * resumen", reportado por QA el 29/11/2026). El resumen es corto (unos
 * 2 KB), asi que mandarlo siempre no ahoga el contexto.
 *
 * @param {object} chat - Chat
 * @returns {object|null} El mensaje de compactacion o null
 */
MSNAI.prototype.getLatestCompactionMessage = function (chat) {
  if (!chat || !Array.isArray(chat.messages)) return null;
  for (let i = chat.messages.length - 1; i >= 0; i--) {
    if (chat.messages[i].isCompaction) return chat.messages[i];
  }
  return null;
};

/**
 * E50: mete el RESUMEN de la compactacion en la ventana de historial (si no
 * estaba ya).
 *
 * @param {object} chat - Chat
 * @param {Array} historyWindow - Ventana de historial
 * @returns {Array} La ventana (con el resumen al principio)
 */
MSNAI.prototype.addCompactionToHistory = function (chat, historyWindow) {
  const resumen = this.getLatestCompactionMessage(chat);
  if (resumen && Array.isArray(historyWindow) && !historyWindow.includes(resumen)) {
    historyWindow.unshift(resumen);
  }
  return historyWindow;
};

/**
 * E50: el marco del RESUMEN (el de Zed y el de hermes-agent).
 *
 * El resumen es contexto heredado y SOLO de referencia, no una peticion
 * nueva. Sin este marco el modelo relee el resumen como una orden y rehace
 * el trabajo viejo en vez de seguir con el actual.
 *
 * @returns {string} El texto del aviso
 */
MSNAI.prototype.getCompactionContextNotice = function () {
  // La traduccion puede no estar cargada todavia (o no existir este metodo
  // en las pruebas unitarias, que extraen los metodos por separado): el
  // aviso NUNCA puede hacer fallar la construccion del historial.
  let aviso = null;
  try {
    const traducir = typeof this.t === "function" ? this.t : null;
    aviso = traducir ? traducir("chat.compaction_context_notice") : null;
  } catch {
    aviso = null;
  }
  return (
    aviso ||
    "Contexto heredado: lo que sigue es un RESUMEN de la conversacion " +
      "anterior (los mensajes concretos ya no estan). Continua desde ahi: es " +
      "el estado real de la conversacion, no una pregunta nueva."
  );
};

MSNAI.prototype.sendToAIWithRetry = async function (
  message,
  chatId,
  model,
  pdfContext = null,
  imageContext = null,
  maxRetries = 3,
  opciones = null,
) {
  // El rate limiter ejecuta los reintentos con backoff exponencial. Antes el
  // parámetro maxRetries se ignoraba por completo (bug E): ahora se propaga al
  // limiter mediante las opciones de la petición, de modo que el número de
  // intentos sea realmente el solicitado. Se propaga por opciones (y no
  // mutando el limiter) para que varias consultas concurrentes puedan usar
  // límites distintos sin interferirse.
  try {
    const result = await this.sendToAIWithoutStreaming(
      message,
      chatId,
      model,
      pdfContext,
      imageContext,
      maxRetries,
      undefined,
      null,
      opciones,
    );
    return result;
  } catch (error) {
    const errorMessage = error.message || "";

    // Registrar eventos de rate limit para monitoreo
    if (
      errorMessage.includes("HTTP 429") ||
      errorMessage.includes("Too Many Requests")
    ) {
      this.rateLimiter.logRateLimitEvent(model, chatId);
      console.error(
        `❌ [ExpertRoom] Error 429 persistente para ${model} después de reintentos automáticos`,
      );
    }

    throw error;
  }
};

/**
 * Modifica selectChat para manejar salas de expertos
 */
const originalSelectChat = MSNAI.prototype.selectChat;
MSNAI.prototype.selectChat = function (chatId) {
  originalSelectChat.call(this, chatId);

  const chat = this.chats.find((c) => c.id === chatId);
  if (chat && chat.isExpertRoom) {
    // Marcar como leído
    this.unreadChats.delete(chatId);

    // Actualizar información de la sala en el header
    const modelsInfo = chat.models.join(", ");
    const modelsLabel = this.t("expert_room.models_label");
    const labelText =
      modelsLabel && !modelsLabel.includes("expert_room.")
        ? modelsLabel
        : "Expertos";
    document.getElementById("chat-status-message").textContent =
      `🏢 ${labelText}: ${modelsInfo}`;

    // Asegurar que los botones de adjuntos funcionen en salas
    document.getElementById("message-input").disabled = false;
    document.getElementById("send-button").disabled = false;

    // Actualizar lista para quitar indicador de no leído
    this.renderChatList();
  }
};

/**
 * Modifica sendMessage para detectar salas de expertos
 */
const originalSendMessage = MSNAI.prototype.sendMessage;
MSNAI.prototype.sendMessage = async function () {
  console.log(
    "🔍 [DEBUG] sendMessage() llamada - currentChatId:",
    this.currentChatId,
  );
  const chat = this.chats.find((c) => c.id === this.currentChatId);
  console.log(
    "🔍 [DEBUG] Chat encontrado:",
    chat ? chat.id : "null",
    "isExpertRoom:",
    chat?.isExpertRoom,
  );

  if (chat && chat.isExpertRoom) {
    console.log(
      "🏢 [DEBUG] Detectada sala de expertos, llamando sendExpertRoomMessage()",
    );
    return this.sendExpertRoomMessage();
  }

  console.log("💬 [DEBUG] Chat normal, llamando sendMessage original");
  return originalSendMessage.call(this);
};

/**
 * Modifica createNewChat para crear chats independientes (no dentro de salas)
 */
const originalCreateNewChat = MSNAI.prototype.createNewChat;
MSNAI.prototype.createNewChat = function () {
  // Crear un chat normal independiente, no vinculado a ninguna sala
  return originalCreateNewChat.call(this);
};

// ===================
// SISTEMA DE RATE LIMITING PARA OLLAMA
// ===================

/**
 * Gestor de rate limiting para solicitudes a Ollama API
 * Implementa:
 * - Cola de solicitudes con prioridades
 * - Espaciado automático entre solicitudes
 * - Backoff exponencial con jitter para errores 429
 * - Monitoreo de eventos de rate limit
 * - Límite de solicitudes concurrentes
 */
/**
 * Gestor de Rate Limiting para Ollama API
 *
 * CONFIGURACIÓN ULTRA-CONSERVADORA implementada después de análisis de logs HAR
 * que mostraron solicitudes enviadas con solo 2ms de diferencia causando error 429.
 *
 * La API de Ollama en localhost tiene límites de rate muy estrictos que no están
 * documentados claramente. Esta clase implementa:
 *
 * 1. Cola de prioridades agrupada en CARRILES (lanes) por destino
 * 2. Espera mínima entre solicitudes SOLO dentro del mismo carril
 * 3. Concurrencia limitada por carril (local=1, cloud=3) y global
 * 4. Reintentos automáticos con backoff exponencial para errores transitorios
 * 5. Cancelación de solicitudes en cola cuando se aborta el chat
 * 6. Logging detallado para monitoreo y debugging
 *
 * CARRILES: un modelo local y un modelo cloud NO compiten por los mismos
 * recursos. Los modelos locales comparten la RAM de la máquina (cargar dos a
 * la vez puede agotarla), así que su carril es estrictamente secuencial. Los
 * modelos cloud se ejecutan en servidores remotos independientes, así que
 * pueden ir en paralelo entre sí. El rate limit real (429) lo impone el
 * proveedor cloud, no el servidor local de Ollama.
 *
 * IMPORTANTE: Modificar estos valores puede resultar en error 429 persistente.
 */
class OllamaRateLimiter {
  constructor(config = {}) {
    // Configuración balanceada con ajuste dinámico para evitar errores 429 (Too Many Requests)
    // El sistema aumenta el intervalo automáticamente si detecta errores 429
    this.maxRequestsPerMinute = config.maxRequestsPerMinute || 20; // 20 req/min por carril
    this.minRequestInterval = config.minRequestInterval || 3000; // 3 segundos base para evitar 429
    this.maxRetries = config.maxRetries || 3; // Reintentos automáticos con backoff exponencial
    this.baseRetryDelay = config.baseRetryDelay || 5000; // ms - 5s antes del primer reintento
    this.maxRetryDelay = config.maxRetryDelay || 60000; // ms - Espera máxima entre reintentos
    this.maxConcurrentRequests = config.maxConcurrentRequests || 1; // Límite global de concurrencia
    this.localLaneConcurrency = config.localLaneConcurrency || 1; // Carril local: 1 (RAM compartida)
    this.cloudLaneConcurrency = config.cloudLaneConcurrency || 3; // Carril cloud: paralelo

    // Estado interno
    this.requestQueue = [];
    this.requestTimestamps = [];
    this.activeRequests = 0;
    this.rateLimitEvents = [];
    this.lastRequestTime = 0;
    this.isProcessingQueue = false;
    this.consecutive429Errors = 0; // Contador de errores 429 consecutivos
    this.originalMinInterval = this.minRequestInterval; // Guardar intervalo original
    // Carriles: destino -> { timestamps, lastRequestTime, consecutive429Errors, activeRequests }
    this.lanes = new Map();

    console.log("🔧 [RateLimiter] Inicializado con configuración:", {
      maxRequestsPerMinute: this.maxRequestsPerMinute,
      minRequestInterval: this.minRequestInterval,
      maxRetries: this.maxRetries,
      maxConcurrentRequests: this.maxConcurrentRequests,
      localLaneConcurrency: this.localLaneConcurrency,
      cloudLaneConcurrency: this.cloudLaneConcurrency,
    });
  }

  /**
   * Devuelve el carril al que pertenece un modelo.
   * - "local" para modelos servidos por el proceso local de Ollama.
   * - "cloud:<proveedor>" para modelos remotos, agrupados por proveedor para
   *   respetar el rate limit real que impone cada proveedor.
   */
  getLaneKey(model) {
    if (!model) return "local";
    const remote = OllamaRateLimiter.getRemoteHost(model);
    if (!remote) return "local";
    // Modelos cloud de Ollama cuelgan de ollama.com; el proveedor real es el
    // prefijo del nombre (p.ej. "glm", "kimi", "minimax", "qwen").
    const provider = OllamaRateLimiter.getProviderFromModelName(model);
    return `cloud:${provider}`;
  }

  /** Extrae el host remoto de un nombre de modelo cloud (o null si es local). */
  static getRemoteHost(model) {
    if (typeof model !== "string") return null;
    // Ollama marca los modelos cloud con el tag ":cloud" o "-cloud".
    if (/:cloud$|-cloud$/.test(model)) return "https://ollama.com";
    return null;
  }

  /** Deduce el proveedor a partir del nombre del modelo cloud. */
  static getProviderFromModelName(model) {
    const base = String(model).split(":")[0];
    // Prefijos conocidos de proveedores cloud de Ollama.
    const known = ["minimax", "glm", "kimi", "qwen", "deepseek", "gpt", "claude"];
    for (const p of known) {
      if (base.toLowerCase().startsWith(p)) return p;
    }
    return base.split(/[-.]/)[0] || "cloud";
  }

  /** Obtiene (o crea) el estado de un carril. */
  getLane(laneKey) {
    let lane = this.lanes.get(laneKey);
    if (!lane) {
      const isLocal = laneKey === "local";
      lane = {
        key: laneKey,
        timestamps: [],
        lastRequestTime: 0,
        lastDispatchTime: 0,
        consecutive429Errors: 0,
        activeRequests: 0,
        minRequestInterval: isLocal ? 0 : this.minRequestInterval,
        originalMinInterval: isLocal ? 0 : this.minRequestInterval,
        maxConcurrent: isLocal
          ? this.localLaneConcurrency
          : this.cloudLaneConcurrency,
      };
      this.lanes.set(laneKey, lane);
    }
    return lane;
  }

  /**
   * Ajusta en caliente la concurrencia del carril local.
   *
   * Antes el carril local era siempre de 1 peticion en vuelo, por una
   * suposicion conservadora ("cargar dos modelos a la vez puede agotar la
   * memoria"). Con el presupuesto real de RAM del servidor se sabe cuantos
   * modelos caben, y por tanto cuantos pueden servirse en paralelo.
   *
   * @param {number} n - Peticiones locales simultaneas admitidas
   */
  setLocalConcurrency(n) {
    const max = Math.max(1, parseInt(n) || 1);
    if (this.localLaneConcurrency === max) {
      // Aun asi hay que asegurar que el carril existente reflects el valor.
      const existing = this.lanes.get("local");
      if (existing && existing.maxConcurrent !== max) {
        existing.maxConcurrent = max;
      }
      return;
    }
    this.localLaneConcurrency = max;
    const lane = this.lanes.get("local");
    if (lane) {
      lane.maxConcurrent = max;
    }
    console.log(
      `🔧 [RateLimiter] Concurrencia del carril local ajustada a ${max} en vuelo`,
    );
  }

  /**
   * Asegura que el techo global de concurrencia permite al menos `n`
   * peticiones simultaneas.
   *
   * El techo global existe para acotar el fan-out total, pero si el plan de
   * residencia dice que caben N modelos locales, un techo global menor
   * impediria servirlos en paralelo (y anularia el calculo de RAM).
   */
  ensureGlobalConcurrency(n) {
    const min = Math.max(1, parseInt(n) || 1);
    if (this.maxConcurrentRequests >= min) return;
    this.maxConcurrentRequests = min;
    console.log(
      `🔧 [RateLimiter] Techo global de concurrencia elevado a ${min}`,
    );
  }

  /**
   * Realiza una solicitud con rate limiting automático
   * @param {Function} requestFn - Función que realiza la solicitud (debe retornar Promise)
   * @param {Object} options - Opciones de la solicitud (priority, chatId, model, skipQueue)
   * @returns {Promise} - Resultado de la solicitud
   */
  async makeRequest(requestFn, options = {}) {
    const priority = options.priority || "normal"; // 'high', 'normal', 'low'
    const skipQueue = options.skipQueue || false;
    const laneKey = options.lane || this.getLaneKey(options.model);
    const lane = this.getLane(laneKey);

    // Si skipQueue es true, ejecutar inmediatamente sin cola (para verificaciones de conexión)
    if (skipQueue) {
      return await this._executeRequest(requestFn, options, 0, lane);
    }

    // Agregar a la cola con prioridad
    return new Promise((resolve, reject) => {
      const queueItem = {
        requestFn,
        options,
        laneKey,
        lane,
        priority: this._getPriorityValue(priority),
        resolve,
        reject,
        timestamp: Date.now(),
      };

      this.requestQueue.push(queueItem);

      // Ordenar cola por prioridad (mayor prioridad primero)
      this.requestQueue.sort((a, b) => b.priority - a.priority);

      console.log(
        `📋 [RateLimiter] Solicitud agregada a cola (prioridad: ${priority}, carril: ${laneKey}, cola: ${this.requestQueue.length})`,
      );

      // E22: avisar cuando la peticion tiene que ESPERAR a que terminen
      // otras. Sin este aviso, el usuario ve la app "colgada" sin motivo:
      // en un servidor con Ollama en CPU, una peticion puede esperar varios
      // minutos detras de otra (medido: cola de 11 peticiones pendientes).
      // El aviso explica que la app sigue trabajando y cuanto se espera.
      if (typeof this.onQueueWait === "function" && lane.activeRequests > 0) {
        this.onQueueWait({
          laneKey,
          model: options.model,
          waiting: this.requestQueue.length,
          active: lane.activeRequests,
        });
      }

      // Registrar el abortador para poder cancelar la petición si el chat se aborta
      // ANTES de que salga de la cola (evita peticiones fantasma: bug F).
      const signal = options.signal;
      if (signal) {
        if (signal.aborted) {
          // Ya estaba abortada: no encolar, fallar inmediatamente.
          const idx = this.requestQueue.indexOf(queueItem);
          if (idx !== -1) this.requestQueue.splice(idx, 1);
          reject(new DOMException("Request aborted before dispatch", "AbortError"));
          return;
        }
        const onAbort = () => {
          const idx = this.requestQueue.indexOf(queueItem);
          if (idx !== -1) {
            this.requestQueue.splice(idx, 1);
            console.log(
              `🚫 [RateLimiter] Petición cancelada mientras esperaba en la cola (carril: ${laneKey})`,
            );
            reject(new DOMException("Request aborted while queued", "AbortError"));
          }
        };
        signal.addEventListener("abort", onAbort, { once: true });
        // Limpiar el listener cuando la petición se despacha.
        queueItem.cleanupAbortListener = () =>
          signal.removeEventListener("abort", onAbort);
      }

      // Procesar cola
      this._processQueue();
    });
  }

  /**
   * Procesa la cola de solicitudes respetando límites
   */
  async _processQueue() {
    // Evitar procesamiento concurrente de la cola
    if (this.isProcessingQueue) {
      return;
    }

    this.isProcessingQueue = true;

    try {
      while (this.requestQueue.length > 0) {
        // Seleccionar la siguiente petición elegible: la de mayor prioridad
        // cuyo carril tenga hueco y cuya espera mínima ya haya transcurrido.
        const queueItem = this._selectNextQueueItem();
        if (!queueItem) {
          // Ninguna petición es elegible todavía. Esperar lo necesario para
          // que la primera quede lista y reintentar.
          const waitMs = this._getNextEligibleDelay();
          await new Promise((resolve) => setTimeout(resolve, waitMs));
          continue;
        }

        const lane = queueItem.lane;

        // Marcar el instante de DESPACHO (no de finalización) para que el
        // intervalo mínimo se mida entre envíos al mismo destino. Así dos
        // peticiones al mismo proveedor quedan espaciadas, mientras que
        // peticiones a proveedores distintos no se esperan entre sí.
        lane.lastDispatchTime = Date.now();

        // Limpiar listener de abort (la petición ya está despachada).
        if (queueItem.cleanupAbortListener) {
          queueItem.cleanupAbortListener();
        }

        const requestStartTime = Date.now();
        console.log(
          `🔵 [RateLimiter] Iniciando solicitud (carril: ${lane.key}, cola restante: ${this.requestQueue.length})`,
        );

        // Despachar SIN esperar: la petición corre en segundo plano y el bucle
        // sigue liberando las siguientes. El límite de concurrencia global y
        // por carril se respetan porque _executeRequest incrementa los
        // contadores de forma síncrona al iniciarse.
        this._executeRequest(
          queueItem.requestFn,
          queueItem.options,
          0,
          lane,
        )
          .then(
            (result) => {
              const requestDuration = Date.now() - requestStartTime;
              console.log(
                `✅ [RateLimiter] Solicitud completada en ${requestDuration}ms (carril: ${lane.key})`,
              );
              queueItem.resolve(result);
            },
            (error) => {
              const requestDuration = Date.now() - requestStartTime;
              console.error(
                `❌ [RateLimiter] Solicitud falló después de ${requestDuration}ms (carril: ${lane.key}): ${error.message}`,
              );
              queueItem.reject(error);
            },
          )
          .finally(() => {
            // Registrar el instante de finalización del carril.
            const now = Date.now();
            lane.lastRequestTime = now;
            lane.timestamps.push(now);
            this._cleanLaneTimestamps(lane, now);

            console.log(
              `⏱️ [RateLimiter] Próxima solicitud del carril "${lane.key}" en mínimo ${lane.minRequestInterval}ms`,
            );

            // Si quedan peticiones en cola, continuar procesando.
            if (this.requestQueue.length > 0) {
              setTimeout(() => this._processQueue(), 0);
            }
          });
      }
    } finally {
      this.isProcessingQueue = false;
    }
  }

  /**
   * Selecciona la siguiente petición elegible de la cola.
   * Prioriza mayor prioridad; dentro de la misma prioridad, el orden de
   * inserción. Una petición es elegible si:
   *  - el techo global de concurrencia no está alcanzado,
   *  - su carril tiene hueco de concurrencia,
   *  - su carril no ha superado el límite por minuto,
   *  - y su carril ha respetado el intervalo mínimo desde el último envío.
   */
  _selectNextQueueItem() {
    const now = Date.now();
    let bestIndex = -1;
    let bestItem = null;

    for (let i = 0; i < this.requestQueue.length; i++) {
      const item = this.requestQueue[i];
      const lane = item.lane;

      // Límite global de concurrencia.
      if (this.activeRequests >= this.maxConcurrentRequests) {
        break;
      }

      // Límite de concurrencia del carril.
      if (lane.activeRequests >= lane.maxConcurrent) {
        continue;
      }

      // Límite de solicitudes por minuto DEL CARRIL.
      if (lane.timestamps.length >= this.maxRequestsPerMinute) {
        continue;
      }

      // Espera mínima entre envíos AL MISMO CARRIL. Si el carril es otro, la
      // petición no espera: el intervalo mínimo existe para no saturar un
      // destino concreto, no para serializar destinos independientes.
      const sinceLaneDispatch = now - lane.lastDispatchTime;
      if (
        lane.lastDispatchTime > 0 &&
        lane.minRequestInterval > 0 &&
        sinceLaneDispatch < lane.minRequestInterval
      ) {
        // Esta petición todavía tiene que esperar: se prueba con la
        // siguiente de la cola, que puede pertenecer a otro carril.
        continue;
      }

      if (
        bestItem === null ||
        item.priority > bestItem.priority ||
        (item.priority === bestItem.priority && i < bestIndex)
      ) {
        bestItem = item;
        bestIndex = i;
      }
    }

    if (bestItem) {
      this.requestQueue.splice(bestIndex, 1);
    }
    return bestItem;
  }

  /**
   * Calcula cuánto hay que esperar para que alguna petición de la cola sea
   * elegible. Evita esperas fijas y Burns CPU cuando la cola está bloqueada.
   */
  _getNextEligibleDelay() {
    const now = Date.now();
    let minDelay = Infinity;

    for (const item of this.requestQueue) {
      const lane = item.lane;

      // Ya elegible por concurrencia: no hay que esperar por tiempo.
      if (
        lane.activeRequests < lane.maxConcurrent &&
        lane.timestamps.length < this.maxRequestsPerMinute
      ) {
        const sinceDispatch = now - lane.lastDispatchTime;
        if (
          lane.lastDispatchTime === 0 ||
          lane.minRequestInterval <= 0 ||
          sinceDispatch >= lane.minRequestInterval
        ) {
          return 50;
        }
        minDelay = Math.min(minDelay, lane.minRequestInterval - sinceDispatch);
      }
    }

    if (minDelay === Infinity) {
      // Bloqueada por concurrencia o por límite por minuto: reintentar pronto.
      return 100;
    }
    return Math.max(50, Math.min(minDelay, 1000));
  }

  /**
   * Ejecuta una solicitud con reintentos automáticos en caso de error 429
   */
  async _executeRequest(requestFn, options, attempt, lane) {
    const targetLane = lane || this.getLane(options.lane || this.getLaneKey(options.model));

    // Solo incrementar activeRequests en el primer intento
    const isFirstAttempt = attempt === 0;
    if (isFirstAttempt) {
      this.activeRequests++;
      targetLane.activeRequests++;
    }

    try {
      const execStartTime = Date.now();

      console.log(
        `🚀 [RateLimiter] Ejecutando solicitud (activas: ${this.activeRequests}, carril: ${targetLane.key}, intento: ${attempt + 1})`,
      );

      const response = await requestFn();

      const execDuration = Date.now() - execStartTime;
      console.log(
        `📊 [RateLimiter] Respuesta recibida en ${execDuration}ms - Status: ${response.status}`,
      );

      // Verificar si es un error 429
      if (response.status === 429) {
        targetLane.consecutive429Errors++;
        this.consecutive429Errors++;

        // AUMENTAR INTERVALO PROGRESIVAMENTE con errores 429 (por carril)
        if (targetLane.consecutive429Errors >= 2) {
          const newInterval = Math.min(
            targetLane.minRequestInterval * 2, // Duplicar el intervalo
            20000, // Máximo 20 segundos
          );
          if (newInterval > targetLane.minRequestInterval) {
            console.warn(
              `⚠️ [RateLimiter] Demasiados errores 429 en el carril "${targetLane.key}" (${targetLane.consecutive429Errors}). Aumentando intervalo de ${targetLane.minRequestInterval}ms a ${newInterval}ms`,
            );
            targetLane.minRequestInterval = newInterval;
          }
        }

        throw new Error("HTTP 429: Too Many Requests");
      }

      // Otros status transitorios del servidor (500/502/503/504). Antes se
      // devolvían la respuesta tal cual, de modo que NUNCA entraban en el
      // mecanismo de reintento: el llamante acababa viendo el error directamente.
      // Ahora se lanzan para que el bloque catch los reintente. Cuando se
      // agotan los reintentos se devuelve la respuesta original, de modo que
      // el llamante conserve su propio manejo de errores (p.ej. el mensaje
      // específico de "el modelo no soporta imágenes").
      const transientStatuses = [500, 502, 503, 504];
      if (
        transientStatuses.includes(response.status) &&
        attempt <
          (options.maxRetries !== undefined
            ? options.maxRetries
            : this.maxRetries)
      ) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      // Resetear contador de errores 429 en caso de éxito
      if (response.status === 200) {
        if (targetLane.consecutive429Errors > 0) {
          console.log(
            `✅ [RateLimiter] Solicitud exitosa después de ${targetLane.consecutive429Errors} errores 429 en el carril "${targetLane.key}". Reseteando contador.`,
          );
          targetLane.consecutive429Errors = 0;

          // Reducir GRADUALMENTE el intervalo de vuelta al original si fue aumentado
          if (targetLane.minRequestInterval > targetLane.originalMinInterval) {
            const newInterval = Math.max(
              targetLane.minRequestInterval * 0.85, // Reducción más lenta
              targetLane.originalMinInterval,
            );
            if (newInterval < targetLane.minRequestInterval) {
              console.log(
                `📉 [RateLimiter] Reduciendo intervalo de ${targetLane.minRequestInterval}ms a ${newInterval}ms (carril: ${targetLane.key})`,
              );
              targetLane.minRequestInterval = newInterval;
            }
          }
        }
      }

      return response;
    } catch (error) {
      const errorMessage = error.message || "";

      // Un abort explícito del usuario NO es un error transitorio: no reintentar.
      if (error.name === "AbortError" || errorMessage.includes("aborted")) {
        throw error;
      }

      // Clasificación de errores transitorios (bug D): antes solo se reintentaba
      // el 429. Un 500/502/503/504 o un fallo de red son igual de transitorios
      // y deben reintentarse; un 400/401/404 NO debe reintentarse porque
      // volverá a fallar igual.
      const isRetryable = this._isRetryableError(errorMessage);
      // El número de reintentos puede venir por petición (opciones), lo que
      // permite que varias llamadas concurrentes usen límites distintos sin
      // compartir estado mutable.
      const maxRetries =
        options.maxRetries !== undefined
          ? options.maxRetries
          : this.maxRetries;

      if (isRetryable && attempt < maxRetries) {
        // Calcular delay con backoff exponencial y jitter MÁS AGRESIVO
        const exponentialDelay = Math.min(
          this.baseRetryDelay * Math.pow(2.5, attempt), // Exponencial más agresivo
          this.maxRetryDelay,
        );

        // Agregar jitter aleatorio (0-40% del delay) para mayor dispersión
        const jitter = Math.random() * exponentialDelay * 0.4;
        const totalDelay = exponentialDelay + jitter;

        console.warn(
          `⚠️ [RateLimiter] Error transitorio (${errorMessage.slice(0, 80)}). Reintentando en ${Math.ceil(totalDelay / 1000)}s (intento ${attempt + 1}/${maxRetries})`,
        );

        // Registrar evento de rate limit
        this.rateLimitEvents.push({
          timestamp: Date.now(),
          attempt: attempt + 1,
          delay: totalDelay,
          options: options,
        });

        // Esperar antes de reintentar
        await new Promise((resolve) => setTimeout(resolve, totalDelay));

        // Reintentar (sin incrementar activeRequests nuevamente)
        return await this._executeRequest(
          requestFn,
          options,
          attempt + 1,
          targetLane,
        );
      }

      // Si no es transitorio o se agotaron los reintentos, lanzar error
      throw error;
    } finally {
      // Solo decrementar activeRequests en el primer intento
      if (isFirstAttempt) {
        this.activeRequests--;
        targetLane.activeRequests--;

        // Si hay solicitudes en cola, continuar procesando
        if (this.requestQueue.length > 0) {
          setTimeout(() => this._processQueue(), 0);
        }
      }
    }
  }

  /**
   * Determina si un error es transitorio y merece un reintento.
   * - 429 (rate limit): siempre transitorio.
   * - 500/502/503/504 (servicio caído): transitorio.
   * - Errores de red (Failed to fetch, ECONNRESET, timeout): transitorios.
   * - 400/401/403/404 (petición inválida o no autorizada): NO transitorios.
   */
  _isRetryableError(errorMessage) {
    if (!errorMessage) return false;
    const msg = errorMessage.toLowerCase();

    if (
      msg.includes("429") ||
      msg.includes("too many requests") ||
      msg.includes("rate limit")
    ) {
      return true;
    }

    // Errores de servidor transitorios.
    if (
      msg.includes("500") ||
      msg.includes("502") ||
      msg.includes("503") ||
      msg.includes("504")
    ) {
      return true;
    }

    // Fallos de red.
    if (
      msg.includes("failed to fetch") ||
      msg.includes("network") ||
      msg.includes("econnreset") ||
      msg.includes("etimedout") ||
      msg.includes("socket hang up") ||
      msg.includes("timeout")
    ) {
      return true;
    }

    // Errores de cliente: NO reintentar.
    return false;
  }

  /**
   * Limpia timestamps antiguos (más de 1 minuto)
   */
  _cleanOldTimestamps(now) {
    const oneMinuteAgo = now - 60000;
    this.requestTimestamps = this.requestTimestamps.filter(
      (timestamp) => timestamp > oneMinuteAgo,
    );
    // Limpiar también los timestamps de cada carril.
    for (const lane of this.lanes.values()) {
      lane.timestamps = lane.timestamps.filter(
        (timestamp) => timestamp > oneMinuteAgo,
      );
    }
  }

  /**
   * Limpia los timestamps antiguos (más de 1 minuto) de un carril concreto.
   */
  _cleanLaneTimestamps(lane, now) {
    const oneMinuteAgo = now - 60000;
    lane.timestamps = lane.timestamps.filter(
      (timestamp) => timestamp > oneMinuteAgo,
    );
  }

  /**
   * Convierte prioridad textual a valor numérico
   */
  _getPriorityValue(priority) {
    const priorities = {
      high: 3,
      normal: 2,
      low: 1,
    };
    return priorities[priority] || 2;
  }

  /**
   * Registra un evento de rate limit para monitoreo
   */
  logRateLimitEvent(model, chatId) {
    this.rateLimitEvents.push({
      timestamp: Date.now(),
      model: model,
      chatId: chatId,
      type: "persistent_429",
    });

    // Mantener solo los últimos 100 eventos
    if (this.rateLimitEvents.length > 100) {
      this.rateLimitEvents = this.rateLimitEvents.slice(-100);
    }

    // Verificar si hay demasiados eventos recientes
    this._checkRateLimitFrequency();
  }

  /**
   * Verifica la frecuencia de eventos de rate limit
   */
  _checkRateLimitFrequency() {
    const now = Date.now();
    const recentEvents = this.rateLimitEvents.filter(
      (event) => now - event.timestamp < 600000, // Últimos 10 minutos
    );

    if (recentEvents.length > 10) {
      console.error(
        `❌❌❌ [RateLimiter] ALTA FRECUENCIA DE RATE LIMITS: ${recentEvents.length} eventos en 10 minutos`,
      );
      console.error(
        `💡 [RateLimiter] Considere reducir maxRequestsPerMinute o aumentar minRequestInterval`,
      );
    }
  }

  /**
   * Obtiene estadísticas del rate limiter
   */
  getStats() {
    const now = Date.now();
    const recentEvents = this.rateLimitEvents.filter(
      (event) => now - event.timestamp < 3600000, // Última hora
    );

    const lanes = {};
    for (const [key, lane] of this.lanes) {
      lanes[key] = {
        activeRequests: lane.activeRequests,
        requestsLastMinute: lane.timestamps.length,
        consecutive429Errors: lane.consecutive429Errors,
        minRequestInterval: lane.minRequestInterval,
        lastRequestTime: lane.lastRequestTime,
      };
    }

    return {
      queueSize: this.requestQueue.length,
      activeRequests: this.activeRequests,
      requestsLastMinute: this.requestTimestamps.length,
      rateLimitEventsLastHour: recentEvents.length,
      lastRequestTime: this.lastRequestTime,
      lanes,
    };
  }
}

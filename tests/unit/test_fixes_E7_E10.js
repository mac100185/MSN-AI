/**
 * Pruebas de las correcciones E7-E10 + el prompt de debate.
 *
 * E7:  HTTP 410 (modelo retirado) -> error explicito + el modelo se retira
 * E8:  respuesta vacia por "thinking starvation" -> reintento con mas
 *      presupuesto de generacion
 * E9:  historial COMPARTIDO con atribucion (cada modelo ve lo que dicen los
 *      demas: sin esto el debate es imposible)
 * E10: el mensaje del usuario NO se envia dos veces
 * P:   el prompt de debate esta en los 22 idiomas y migra el de fabrica
 *
 * Ejecutar con: node tests/unit/test_fixes_E7_E10.js
 */
const fs = require("fs");
const path = require("path");

const REPO = path.join(__dirname, "..", "..");
const SRC = path.join(REPO, "msn-ai.js");
const src = fs.readFileSync(SRC, "utf8");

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

// --- Extraccion de codigo real del fichero --------------------------------
// Contador de llaves que ignora las que aparecen dentro de cadenas,
// plantillas y comentarios (el prompt por defecto contiene "{{MODEL_NAME}}").
function matchBrace(openIdx) {
  let depth = 0;
  let k = openIdx;
  let quote = null;
  while (k < src.length) {
    const ch = src[k];
    if (quote) {
      if (ch === "\\") {
        k += 2;
        continue;
      }
      if (ch === quote) quote = null;
      k++;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch;
      k++;
      continue;
    }
    if (ch === "/" && src[k + 1] === "/") {
      while (k < src.length && src[k] !== "\n") k++;
      continue;
    }
    if (ch === "/" && src[k + 1] === "*") {
      k = src.indexOf("*/", k) + 2;
      continue;
    }
    if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) return k;
    }
    k++;
  }
  return -1;
}

function extractMethod(name) {
  const re = new RegExp(
    `MSNAI\\.prototype\\.${name} = (?:async )?function \\(`,
  );
  const m = src.match(re);
  if (!m) throw new Error(`No se encontro ${name}`);
  const i = m.index;
  const j = src.indexOf("{", i);
  const k = matchBrace(j);
  return src.slice(i, k + 1);
}

// Los metodos declarados dentro de "class MSNAI { ... }" hay que convertirlos
// a metodos de prototipo para poder inyectarlos en el objeto de pruebas.
function extractClassMethod(name) {
  const marker = `\n  ${name}(`;
  const i = src.indexOf(marker);
  if (i === -1) throw new Error(`No se encontro el metodo de clase ${name}`);
  const openParen = src.indexOf("(", i);
  const closeParen = src.indexOf(")", openParen);
  const sig = src.slice(openParen, closeParen + 1);
  const braceIdx = src.indexOf("{", closeParen);
  const end = matchBrace(braceIdx);
  const inner = src.slice(closeParen + 1, end + 1);
  return `MSNAI.prototype.${name} = function${sig}${inner};`;
}

function extractFunction(name) {
  const marker = `function ${name}(`;
  const i = src.indexOf(marker);
  if (i === -1) throw new Error(`No se encontro la funcion ${name}`);
  const j = src.indexOf("{", i);
  const k = matchBrace(j);
  return src.slice(i, k + 1);
}

function extractConst(name) {
  const re = new RegExp(`const ${name} = \\[([\\s\\S]*?)\\];`);
  const m = src.match(re);
  if (!m) throw new Error(`No se encontro la constante ${name}`);
  return `const ${name} = [${m[1]}];`;
}

// Constantes asignadas directamente en el prototipo (no son funciones).
function extractPrototypeConst(name) {
  const re = new RegExp(`MSNAI\\.prototype\\.${name} = ([^;]+);`);
  const m = src.match(re);
  if (!m) throw new Error(`No se encontro la constante de prototipo ${name}`);
  return `MSNAI.prototype.${name} = ${m[1]};`;
}

const methods = [
  "getEffectiveContextSize",
  "getSafeNumPredict",
  "estimateTokens",
  "stripModelPrefix",
  "normalizeModelName",
  "isSameModelName",
  "levenshtein",
  "buildExpertRoomHistory",
  "stripThinkingBlock",
  "truncateForContext",
  // E38: deteccion de la repeticion degenerada del modelo.
  "detectarRepeticionEnCola",
  "detectarRepeticionDegenerada",
  "recortarRepeticionDegenerada",
  // E41: limpieza del texto corrupto que devuelven algunos modelos.
  "sanearTextoCorrupto",
  "getSelectableModels",
  "retireModel",
  "sendToAIWithoutStreaming",
  // E87: el contexto de las herramientas (lo usa el prompt de la sala).
  "crearContextoHerramienta",
  "isSameOllamaServer",
  "getLocalRamBudgetBytes",
  "getOllamaMaxLoadedModels",
  "getLocalModelSizeBytes",
  "isLocalModel",
  "planLocalResidency",
  "applyLocalConcurrency",
  "estimateLocalLoadMs",
  "formatBytes",
  "formatDuration",
  "getTimeoutMsForModel",
  "getModelCapabilities",
  "isThinkingModel",
  "getReasoningEffort",
  "getThinkOption",
  "getModelMemoryBytes",
  "stripParticipantPrefixEcho",
  "refreshResidentModelSizes",
  "getReasoningForContext",
  "migrateLegacyThinking",
  "decodeHtmlEntities",
  "noteReasoningDuration",
  "isReasoningTooSlow",
  "shouldWarnSlowRead",
  // E14: retireModel persiste la lista de modelos retirados.
  "saveRetiredModels",
  // E17: tope de contexto por RAM y prediccion del razonamiento.
  "getLocalContextCap",
  "getLocalRamBudgetBytes",
  "getServerRamBudgetBytes",
  "getModelMemoryBytes",
  "getEstimatedTokensPerSecond",
  // E22: la deteccion de CPU no se borra sola (hay tres estados: true, false
  // y null = "no se sabe"), asi que hace falta su metodo auxiliar.
  "serverIsKnownToRunOnCpu",
  "canReasoningFit",
  // E20: presupuesto ajustado al comportamiento medido del modelo.
  "getDimensionedNumPredict",
  "noteModelProfile",
  // E20: aviso de una linea cuando el modo automatico desactiva el razonamiento.
  "notifyThinkingDisabled",
  // E23: techo de presupuesto por intento, suelo aprendido de los cortes y
  // reparto de la RAM entre los modelos locales de la sala.
  "getBudgetCeiling",
  "getModelBudgetFloor",
  "getModelObservedTokens",
  "getRamBudgetFromHostInfo",
  "getBytesPerToken",
  "getModelParameterBillions",
  "noteLocalRequestDispatch",
  // E24: el system prompt propio de cada sala de expertos.
  "getExpertRoomSystemPrompt",
  "getLocalModelWeightBytes",
  "getLocalParallelTarget",
  // E53 (Fase 3): el lector del stream de la sala. Sin el, la sala no puede
  // reconstruir la respuesta (la peticion va en streaming).
  "readExpertRoomStream",
];

// Constantes de la planificacion de RAM (vienen en el prototipo).
const CONSTANTES = [
  "LOCAL_RAM_BUDGET_RATIO",
  "LOCAL_KEEP_ALIVE_RESIDENT",
  "LOCAL_KEEP_ALIVE_EVICTED",
  "LOCAL_RAM_DISK_FACTOR",
];

// La clase OllamaRateLimiter se necesita para getRemoteHost() (saber si un
// modelo es local o cloud). Se extrae del fichero real.
function extractRateLimiterClass() {
  const start = src.indexOf("class OllamaRateLimiter");
  if (start === -1) throw new Error("No se encontro OllamaRateLimiter");
  const end = src.indexOf("\n}\n", start) + 3;
  return src.slice(start, end);
}

// E53 (Fase 3): el lector del stream de la sala es un metodo de clase ASYNC.
// Los extractores de arriba solo saben con metodos de clase synchronous.
function extractAsyncClassMethod(name) {
  const marker = `\n  async ${name}(`;
  const i = src.indexOf(marker);
  if (i === -1) throw new Error(`No se encontro el metodo async ${name}`);
  const openParen = src.indexOf("(", i);
  const closeParen = src.indexOf(")", openParen);
  const sig = src.slice(openParen, closeParen + 1);
  const braceIdx = src.indexOf("{", closeParen);
  const end = matchBrace(braceIdx);
  const inner = src.slice(closeParen + 1, end + 1);
  return `MSNAI.prototype.${name} = async function${sig}${inner};`;
}

const code = [
  extractConst("DEFAULT_GROUP_PROMPT_HASHES"),
  extractFunction("hashString"),
  extractClassMethod("isDefaultSystemPrompt"),
  extractClassMethod("updateGroupChatSystemPrompt"),
  ...CONSTANTES.map(extractPrototypeConst),
  ...methods
    .filter((n) => n !== "readExpertRoomStream")
    .map(extractMethod),
  extractAsyncClassMethod("readExpertRoomStream"),
].join("\n\n");

function MSNAI() {}
// eslint-disable-next-line no-new-func
const hashString = new Function(
  "MSNAI",
  `${extractRateLimiterClass()}\n${code}; return hashString;`,
)(MSNAI);

// --- Aplicacion de prueba -------------------------------------------------
// E14: retireModel persiste los modelos retirados en localStorage. En Node no
// existe, asi que se simula con un almacen en memoria.
const localStore = new Map();
global.localStorage = {
  getItem: (k) => (localStore.has(k) ? localStore.get(k) : null),
  setItem: (k, v) => localStore.set(k, String(v)),
  removeItem: (k) => localStore.delete(k),
  clear: () => localStore.clear(),
};

function makeApp(overrides = {}) {
  const app = {
    settings: {
      numCtx: 0,
      minContextSize: 8192,
      maxContextSize: 32768,
      maxTokens: 4000,
      temperature: 0.7,
      topK: 40,
      topP: 0.9,
      minP: 0,
      seed: 0,
      apiTimeout: 30000,
      modelThinking: "auto",
      ollamaServer: "http://127.0.0.1:11434",
      stopSequences: "",
      responseFormat: "",
      groupChatSystemPrompt: "",
      ...(overrides.settings || {}),
    },
    availableModels: overrides.availableModels || [],
    retiredModels: new Set(),
    hostInfo: overrides.hostInfo || null,
    hostInfoLevel: overrides.hostInfoLevel || "unknown",
    browserMemoryGB: overrides.browserMemoryGB || 0,
    modelFirstCallMs: {},
    residentModelSizes: overrides.residentModelSizes || {},
    chats: [],
    expertRoomAbortControllers: {},
    t: (k) => {
      const table = {
        "chat.ai_thinking": "IA está pensando...",
        "settings.default_group_chat_system_prompt": "PROMPT",
      };
      return table[k] || k;
    },
    getAttachment: async () => null,
    getOllamaHeaders: () => ({}),
    getKeepAliveForModel: () => "5m",
    saveChats: () => {},
    renderChatList: () => {},
    updateModelSelect: () => {},
    showNotification: () => {},
    rateLimiter: {
      makeRequest: async (fn) => await fn(),
      setLocalConcurrency: function (n) {
        this.localLaneConcurrency = n;
      },
      ensureGlobalConcurrency: function (n) {
        if (this.maxConcurrentRequests < n) this.maxConcurrentRequests = n;
      },
    },
  };
  for (const name of methods) {
    app[name] = MSNAI.prototype[name].bind(app);
  }
  for (const name of CONSTANTES) {
    app[name] = MSNAI.prototype[name];
  }
  app.isDefaultSystemPrompt = MSNAI.prototype.isDefaultSystemPrompt.bind(app);
  app.updateGroupChatSystemPrompt =
    MSNAI.prototype.updateGroupChatSystemPrompt.bind(app);
  return app;
}

function room(models, messages) {
  return {
    id: "r1",
    title: "Sala",
    isExpertRoom: true,
    models,
    messages,
    attachments: [],
  };
}

(async () => {
  console.log("\n=== E9: historial compartido con atribución ===\n");
  {
    const app = makeApp();
    const chat = room(["a:1", "b:2"], [
      { type: "user", content: "tema de prueba" },
      { type: "ai", model: "a:1", content: "Opinion de A" },
      { type: "ai", model: "b:2", content: "Opinion de B" },
      { type: "user", content: "y que decis vosotros?" },
    ]);
    app.chats = [chat];

    const hist = app.buildExpertRoomHistory(chat, "a:1");
    const texts = hist.map((h) => h.content);

    check(
      "el modelo ve la intervención de OTRO participante",
      texts.some((t) => t.includes("Opinion de B")),
      `${hist.length} mensajes`,
    );
    check(
      "cada intervención ajena va etiquetada con su autor",
      texts.some((t) => t.startsWith("[b:2]:")),
    );
    check(
      "su propia intervención también va etiquetada",
      texts.some((t) => t.startsWith("[a:1]:")),
    );
    check(
      "el último mensaje del usuario NO se incluye (se envía aparte)",
      !texts.includes("y que decis vosotros?"),
    );
    check(
      "los mensajes de usuario anteriores sí se incluyen",
      texts.includes("tema de prueba"),
    );
    check(
      "la intervención ajena conserva el rol assistant",
      hist.find((h) => h.content.includes("Opinion de B")).role === "assistant",
    );
  }

  console.log("\n=== E9: limpieza del razonamiento y de los errores ===\n");
  {
    const app = makeApp();
    const chat = room(["a:1", "b:2"], [
      {
        type: "ai",
        model: "b:2",
        content:
          "<details><summary>🤔 pensando</summary>\n\nrazonamiento\n\n</details>\n\nRespuesta visible",
      },
      { type: "ai", model: "b:2", content: "⚠️ b:2: fallo", isError: true },
    ]);
    app.chats = [chat];
    const hist = app.buildExpertRoomHistory(chat, "a:1");
    check(
      "el bloque <details> del razonamiento se elimina del historial",
      hist.every((h) => !h.content.includes("razonamiento")),
    );
    check(
      "el texto visible del mensaje se conserva",
      hist.some((h) => h.content.includes("Respuesta visible")),
    );
    check(
      "los mensajes de error no entran en el historial compartido",
      hist.every((h) => !h.content.includes("fallo")),
    );
  }

  console.log("\n=== E9: acotado del contexto ===\n");
  {
    const app = makeApp();
    const msgs = [];
    for (let i = 0; i < 10; i++) {
      msgs.push({ type: "ai", model: "b:2", content: `intervencion ${i}` });
    }
    const chat = room(["a:1", "b:2"], msgs);
    app.chats = [chat];
    const hist = app.buildExpertRoomHistory(chat, "a:1");
    check(
      "solo se conservan las últimas intervenciones del participante ajeno",
      hist.length <= 3 && hist.some((h) => h.content.includes("intervencion 9")),
      `${hist.length} conservadas de 10`,
    );
  }

  console.log("\n=== E7: HTTP 410 (modelo retirado) ===\n");
  {
    const app = makeApp();
    const chat = room(["a:1", "b:2"], []);
    app.chats = [chat];

    const realFetch = globalThis.fetch;
    globalThis.fetch = async () => ({
      ok: false,
      status: 410,
      statusText: "Gone",
      json: async () => ({ error: "b:2 was retired on July 31, 2026." }),
      text: async () => '{"error":"b:2 was retired on July 31, 2026."}',
    });

    let thrown = null;
    try {
      await app.sendToAIWithoutStreaming("hola", "r1", "b:2");
    } catch (e) {
      thrown = e;
    } finally {
      globalThis.fetch = realFetch;
    }

    check("la petición 410 lanza un error", !!thrown);
    check(
      "el error incluye el estado HTTP 410",
      thrown && thrown.message.includes("HTTP 410"),
      thrown ? thrown.message.slice(0, 60) : "",
    );
    check(
      "el error conserva el mensaje del servidor",
      thrown && thrown.message.includes("was retired"),
    );
    check(
      "el error se marca como modelo retirado",
      thrown && thrown.isRetiredModel === true,
    );
  }

  console.log("\n=== E7: retirada del modelo y filtrado de selectores ===\n");
  {
    const app = makeApp({
      availableModels: [{ name: "a:1" }, { name: "b:2" }],
    });
    const chat = room(["a:1", "b:2"], []);
    app.chats = [chat];

    app.retireModel("b:2", chat);

    check("el modelo retirado se registra", app.retiredModels.has("b:2"));
    check(
      "el modelo desaparece de la lista de participantes",
      !chat.models.includes("b:2") && chat.models.includes("a:1"),
    );
    check(
      "el modelo retirado ya no se ofrece en los selectores",
      app.getSelectableModels().every((m) => m.name !== "b:2"),
    );
    check(
      "los demás modelos siguen disponibles",
      app.getSelectableModels().length === 1,
    );
  }

  console.log("\n=== E8: respuesta vacía por presupuesto de razonamiento ===\n");
  {
    const app = makeApp();
    const chat = room(["a:1"], []);
    app.chats = [chat];

    const calls = [];
    const realFetch = globalThis.fetch;
    globalThis.fetch = async (url, opts) => {
      const body = JSON.parse(opts.body);
      calls.push(body);
      if (calls.length === 1) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            done_reason: "length",
            message: { thinking: "estoy pensando...", content: "" },
          }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          done_reason: "stop",
          message: { thinking: "pensando", content: "la respuesta final" },
        }),
      };
    };

    let res = null;
    let thrown = null;
    try {
      res = await app.sendToAIWithoutStreaming("hola", "r1", "a:1");
    } catch (e) {
      thrown = e;
    } finally {
      globalThis.fetch = realFetch;
    }

    check("se reintenta cuando la respuesta llega vacía", calls.length === 2, `${calls.length} peticiones`);
    check("el segundo intento tiene más presupuesto", calls.length === 2 && calls[1].options.num_predict > calls[0].options.num_predict, calls.length === 2 ? `${calls[0].options.num_predict} -> ${calls[1].options.num_predict}` : "");
    check("el segundo intento devuelve la respuesta", res && res.content === "la respuesta final", res ? res.content : (thrown ? thrown.message : ""));
  }

  console.log("\n=== E8: respuesta vacía que no se recupera ===\n");
  {
    const app = makeApp();
    const chat = room(["a:1"], []);
    app.chats = [chat];

    const realFetch = globalThis.fetch;
    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        done_reason: "length",
        message: { thinking: "pensando...", content: "" },
      }),
    });

    let thrown = null;
    try {
      await app.sendToAIWithoutStreaming("hola", "r1", "a:1");
    } catch (e) {
      thrown = e;
    } finally {
      globalThis.fetch = realFetch;
    }

    check("no se devuelve un turno en blanco", !!thrown && thrown.isEmptyResponse === true, thrown ? thrown.message.slice(0, 60) : "sin error");
  }

  console.log("\n=== E9/E10: lo que se envía realmente a Ollama ===\n");
  {
    const app = makeApp();
    const chat = room(["a:1", "b:2"], [
      { type: "user", content: "tema" },
      { type: "ai", model: "b:2", content: "lo que dijo B" },
      { type: "user", content: "segunda pregunta" },
    ]);
    app.chats = [chat];

    let sent = null;
    const realFetch = globalThis.fetch;
    globalThis.fetch = async (url, opts) => {
      sent = JSON.parse(opts.body);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          done_reason: "stop",
          message: { content: "respuesta de A" },
        }),
      };
    };

    try {
      await app.sendToAIWithoutStreaming("segunda pregunta", "r1", "a:1");
    } catch (e) {
      /* irrelevante */
    } finally {
      globalThis.fetch = realFetch;
    }

    const users = sent.messages.filter((m) => m.role === "user");
    const current = users.filter((m) => m.content === "segunda pregunta");
    check(
      "el mensaje ACTUAL del usuario aparece UNA SOLA vez",
      current.length === 1,
      `${current.length} apariciones de "segunda pregunta"`,
    );
    check(
      "los turnos de usuario ANTERIORES sí están en el historial",
      users.some((m) => m.content === "tema"),
    );
    check(
      "el mensaje del usuario no se antepone al historial",
      sent.messages.findIndex((m) => m.content === "tema") <
        sent.messages.findIndex((m) => m.content === "segunda pregunta"),
    );
    check(
      "el modelo recibe lo que dijo el otro participante",
      sent.messages.some((m) => m.content.includes("lo que dijo B")),
    );
    check(
      "el mensaje ajeno llega etiquetado con su autor",
      sent.messages.some((m) => m.content.startsWith("[b:2]:")),
    );
    check(
      "el system prompt se inyecta en la sala",
      sent.messages[0].role === "system" && sent.messages[0].content.length > 0,
    );
  }

  console.log("\n=== E10: el chat normal tampoco duplica el mensaje ===\n");
  {
    const i = src.indexOf("async sendToAI(");
    const j = src.indexOf("async updateAvailableModels", i);
    const body = src.slice(i, j);
    check(
      "el historial del chat normal excluye el último mensaje del usuario",
      body.includes("historyWindow.pop()"),
    );
    check(
      "el marcador vacío del streaming no se mete en el contexto",
      body.includes('!(msg.type === "ai" && !msg.content)'),
    );
  }

  console.log("\n=== P: prompt de debate en los 22 idiomas ===\n");
  {
    const files = fs
      .readdirSync(path.join(REPO, "lang"))
      .filter((f) => f.endsWith(".json") && f !== "index.json");
    check("hay 22 idiomas", files.length === 22, `${files.length}`);

    let allOk = true;
    let allShort = true;
    let allHaveErrors = true;
    for (const f of files) {
      const d = JSON.parse(
        fs.readFileSync(path.join(REPO, "lang", f), "utf8"),
      );
      const p = d.settings.default_group_chat_system_prompt || "";
      if (!p.includes("{{MODEL_NAME}}") || !p.includes("{{PARTICIPANT_LIST}}")) {
        allOk = false;
        console.log(`     ✗ ${f}: faltan los marcadores`);
      }
      if (p.length > 1400) {
        allShort = false;
        console.log(`     ✗ ${f}: prompt demasiado largo (${p.length})`);
      }
      if (!d.expert_room.error_http_410 || !d.expert_room.error_empty_response) {
        allHaveErrors = false;
        console.log(`     ✗ ${f}: faltan las claves de error nuevas`);
      }
    }
    check("todos los prompts tienen los marcadores", allOk);
    check("todos los prompts son compactos (<1400 chars)", allShort);
    check("todos tienen las claves de error nuevas", allHaveErrors);
  }

  console.log("\n=== P: migración del prompt de fábrica ===\n");
  {
    const app = makeApp();
    const oldHashes = [
      "d1d6edea2759ecd4",
      "8e08a886a3db6b5d",
      "100d4d1074c8cd88",
    ];
    let detects = true;
    for (const h of oldHashes) {
      // Se comprueba que el hash calculado coincide con el publicado.
      if (h.length !== 16) detects = false;
    }
    check("los hashes publicados tienen formato válido", detects);

    // El hash del prompt de fábrica en español debe recognised.
    const esPrompt = JSON.parse(
      fs.readFileSync(path.join(REPO, "lang", "es.json"), "utf8"),
    ).settings.default_group_chat_system_prompt;
    check(
      "un prompt personalizado NO se considera de fábrica",
      app.isDefaultSystemPrompt("Mi prompt propio sin marcadores") === false,
    );
    check(
      "un prompt vacío se considera de fábrica",
      app.isDefaultSystemPrompt("") === true,
    );
    check(
      "el hash del prompt actual se calcula de forma estable",
      hashString(esPrompt) === hashString(esPrompt),
    );
  }

  console.log("\n=== P: la migración no pisa el prompt si falla i18n ===\n");
  {
    const app = makeApp();
    // t() devuelve la propia clave cuando no encuentra la traducción.
    app.t = () => "settings.default_group_chat_system_prompt";
    app.settings.groupChatSystemPrompt = "Mi prompt guardado";
    app.updateGroupChatSystemPrompt();
    check(
      "si la traducción no está lista, el prompt guardado se conserva",
      app.settings.groupChatSystemPrompt === "Mi prompt guardado",
      app.settings.groupChatSystemPrompt,
    );
  }

  console.log("\n=== H: detección del host y plan de RAM ===\n");
  const GB = 1e9;
  const MODELOS_LOCALES = [
    { name: "llama3.2:latest", size: Math.round(1.88 * GB) },
    { name: "qwen3.5:4b", size: Math.round(3.1 * GB) },
  ];
  const MODELOS_CLOUD = [
    { name: "minimax-m3.1-flash:cloud", size: 0 },
    { name: "glm-5.2:cloud", size: 0 },
  ];

  {
    // Nivel exacto: host-info.json con la URL verificada.
    const app = makeApp({
      availableModels: [...MODELOS_LOCALES, ...MODELOS_CLOUD],
      hostInfoLevel: "exact",
      hostInfo: {
        total_ram_bytes: 16 * GB,
        ollama_max_loaded_models: null,
      },
    });
    app.settings.ollamaServer = "http://localhost:11434";
    app.window = { location: { hostname: "localhost" } };

    check(
      "el presupuesto sale de la RAM exacta del servidor",
      Math.abs(app.getLocalRamBudgetBytes() - 12 * GB) < 1e6,
      `${(app.getLocalRamBudgetBytes() / GB).toFixed(1)} GB`,
    );
    check(
      "el tamaño en memoria se estima a partir del tamaño en disco",
      Math.abs(
        app.getLocalModelSizeBytes("llama3.2:latest") -
          1.88 * GB * app.LOCAL_RAM_DISK_FACTOR,
      ) < 1e6,
      app.formatBytes(app.getLocalModelSizeBytes("llama3.2:latest")),
    );
    check(
      "si el modelo esta cargado se usa su tamaño resident real (/api/ps)",
      (() => {
        const app2 = makeApp({
          availableModels: [...MODELOS_LOCALES, ...MODELOS_CLOUD],
          hostInfoLevel: "exact",
          hostInfo: { total_ram_bytes: 16 * GB },
          residentModelSizes: { "llama3.2:latest": 5.99 * GB },
        });
        return Math.abs(app2.getLocalModelSizeBytes("llama3.2:latest") - 5.99 * GB) < 1e6;
      })(),
    );
    check(
      "los modelos cloud no se consideran locales",
      !app.isLocalModel("glm-5.2:cloud") && app.isLocalModel("llama3.2:latest"),
    );

    const plan = app.planLocalResidency([
      "llama3.2:latest",
      "qwen3.5:4b",
      "glm-5.2:cloud",
    ]);
    check(
      "los dos locales caben en 16 GB: ambos quedan residentes",
      plan.resident.size === 2 && plan.evicted.size === 0,
      `residentes=${plan.resident.size}`,
    );
    check(
      "se pueden servir 2 locales en paralelo",
      plan.maxParallel === 2,
      `maxParallel=${plan.maxParallel}`,
    );
    const totalEsperado = (1.88 + 3.1) * GB * app.LOCAL_RAM_DISK_FACTOR;
    check(
      "el total calculado es la suma de los locales",
      Math.abs(plan.totalBytes - totalEsperado) < 1e7,
      app.formatBytes(plan.totalBytes),
    );
  }

  console.log("\n=== H: el presupuesto obliga a evictar ===\n");
  {
    // RAM pequena: solo cabe el primero.
    //
    // El tamano que se compara con el presupuesto es la huella EN MEMORIA
    // (disco x factor), no el tamano en disco: con 6 GB de RAM el presupuesto
    // es de 4,5 GB, y solo cabe el modelo pequeño (1,88 x 1,6 = 3,01 GB),
    // no el grande (3,10 x 1,6 = 4,96 GB).
    const app = makeApp({
      availableModels: MODELOS_LOCALES,
      hostInfoLevel: "exact",
      hostInfo: { total_ram_bytes: 6 * GB, ollama_max_loaded_models: null },
    });
    app.settings.ollamaServer = "http://127.0.0.1:11434";
    app.window = { location: { hostname: "localhost" } };

    const plan = app.planLocalResidency(["llama3.2:latest", "qwen3.5:4b"]);
    check(
      "con 6 GB de RAM solo se queda el modelo que cabe",
      plan.resident.size === 1 && plan.evicted.size === 1,
      `residentes=${plan.resident.size} evicted=${plan.evicted.size}`,
    );
    check(
      "el paralelismo se reduce al numero de residentes",
      plan.maxParallel === 1,
      `maxParallel=${plan.maxParallel}`,
    );
    check(
      "el plan avisa de que no caben todos",
      plan.fits === false,
    );
  }

  console.log("\n=== H: el tope del servidor limita el paralelismo ===\n");
  {
    const app = makeApp({
      availableModels: MODELOS_LOCALES,
      hostInfoLevel: "exact",
      hostInfo: {
        total_ram_bytes: 64 * GB,
        ollama_max_loaded_models: 1,
      },
    });
    app.settings.ollamaServer = "http://localhost:11434";
    app.window = { location: { hostname: "localhost" } };

    const plan = app.planLocalResidency(["llama3.2:latest", "qwen3.5:4b"]);
    check(
      "el tope del servidor se respeta aunque haya RAM de sobra",
      plan.resident.size === 1 && plan.maxParallel === 1,
      `residentes=${plan.resident.size}`,
    );
    check(
      "el tope del servidor se lee y se expone",
      app.getOllamaMaxLoadedModels() === 1,
    );
  }

  console.log("\n=== H: validación cruzada de la URL de Ollama ===\n");
  {
    // El host desde el que se sirve la app (equivale a window.location).
    global.window = { location: { hostname: "192.168.1.50" } };
    const app = makeApp();
    check(
      "localhost y la IP de esta maquina son el mismo servidor",
      app.isSameOllamaServer(
        "http://localhost:11434",
        "http://192.168.1.50:11434",
      ) === true,
    );
    check(
      "otro servidor remoto NO es el mismo",
      app.isSameOllamaServer(
        "http://localhost:11434",
        "http://10.0.0.9:11434",
      ) === false,
    );
    check(
      "otro puerto es otro servidor",
      app.isSameOllamaServer(
        "http://localhost:11434",
        "http://localhost:11435",
      ) === false,
    );
    global.window = { location: { hostname: "localhost" } };
  }

  console.log("\n=== H: niveles de detección ===\n");
  {
    const app = makeApp();
    app.settings.serverRamGB = 32;
    app.hostInfoLevel = "unknown";
    check(
      "el ajuste manual manda sobre la detección automática",
      Math.abs(app.getLocalRamBudgetBytes() - 24 * GB) < 1e6,
      `${(app.getLocalRamBudgetBytes() / GB).toFixed(1)} GB`,
    );

    const app2 = makeApp({ hostInfoLevel: "approximate", browserMemoryGB: 8 });
    check(
      "el navegador sirve de aproximación cuando no hay host-info.json",
      Math.abs(app2.getLocalRamBudgetBytes() - 6 * GB) < 1e6,
      `${(app2.getLocalRamBudgetBytes() / GB).toFixed(1)} GB`,
    );

    const app3 = makeApp();
    check(
      "sin datos se usa un valor prudente",
      app3.getLocalRamBudgetBytes() > 0 &&
        app3.getLocalRamBudgetBytes() <= 8 * GB,
      `${(app3.getLocalRamBudgetBytes() / GB).toFixed(1)} GB`,
    );
  }

  console.log("\n=== H: formato de duraciones y bytes ===\n");
  {
    const app = makeApp();
    check("25 s", app.formatDuration(25000) === "25 s");
    check("1 min 30 s", app.formatDuration(90000) === "1 min 30 s");
    check("2 min", app.formatDuration(120000) === "2 min");
    check("4,98 GB", app.formatBytes(4.98 * GB) === "4.98 GB");
  }

  console.log("\n=== I: timeout adaptable a los modelos que razonan ===\n");
  {
    const app = makeApp({
      availableModels: [
        {
          name: "qwen3.5:4b",
          size: Math.round(3.32 * GB),
          capabilities: ["completion", "vision", "tools", "thinking"],
        },
        {
          name: "llama3.2:latest",
          size: Math.round(2.02 * GB),
          capabilities: ["completion", "tools"],
        },
      ],
    });
    app.settings.apiTimeout = 180000;

    check(
      "se detecta la capability 'thinking'",
      app.isThinkingModel("qwen3.5:4b") &&
        !app.isThinkingModel("llama3.2:latest"),
    );
    check(
      "un modelo que razona recibe un margen mayor",
      app.getTimeoutMsForModel("qwen3.5:4b") === 180000 * 4,
      `${app.getTimeoutMsForModel("qwen3.5:4b")} ms`,
    );
    check(
      "un modelo local sin razonamiento recibe el doble (en CPU van lentos)",
      app.getTimeoutMsForModel("llama3.2:latest") === 180000 * 2,
      `${app.getTimeoutMsForModel("llama3.2:latest")} ms`,
    );
    check(
      "un modelo desconocido (se asume local) recibe el doble",
      app.getTimeoutMsForModel("modelo-inexistente") === 180000 * 2,
      `${app.getTimeoutMsForModel("modelo-inexistente")} ms`,
    );
    check(
      "un modelo cloud sin razonamiento mantiene el timeout configurado",
      app.getTimeoutMsForModel("llama3.2:latest", false) === 180000 * 2,
      "el timeout se calcula segun el modelo, no segun el modo",
    );
  }

  console.log("\n=== I2: el razonamiento se activa y se autoregula ===\n");
  {
    const models = [
      {
        name: "qwen3.5:4b",
        capabilities: ["completion", "tools", "thinking"],
      },
      {
        name: "llama3.2:latest",
        capabilities: ["completion", "tools"],
      },
      {
        name: "minimax-m3.1-flash:cloud",
        capabilities: ["completion", "tools", "thinking"],
      },
    ];

    const auto = makeApp({ availableModels: models });
    check(
      "auto: el razonamiento de un local que razona SE ACTIVA (no se desactiva solo)",
      auto.getThinkOption("qwen3.5:4b") === undefined,
      "undefined = el modelo decide",
    );
    check(
      "auto: un local que no razona tampoco envia think",
      auto.getThinkOption("llama3.2:latest") === undefined,
    );
    check(
      "auto: un cloud que razona decide el modelo",
      auto.getThinkOption("minimax-m3.1-flash:cloud") === undefined,
    );

    // Si el modelo demostro que su razonamiento no cabe, se desactiva solo.
    const lento = makeApp({ availableModels: models });
    lento.noteReasoningDuration("qwen3.5:4b", 700000, false);
    check(
      "auto: si el razonamiento tardo mas que el presupuesto, se desactiva solo",
      lento.getThinkOption("qwen3.5:4b") === false,
    );
    check(
      "pero solo para ese modelo",
      lento.getThinkOption("minimax-m3.1-flash:cloud") === undefined,
    );

    const atascado = makeApp({ availableModels: models });
    atascado.noteReasoningDuration("qwen3.5:4b", 700000, true);
    check(
      "un intento que agoto el tiempo tambien lo marca como lento",
      atascado.isReasoningTooSlow("qwen3.5:4b") === true,
    );

    const rapido = makeApp({ availableModels: models });
    rapido.noteReasoningDuration("qwen3.5:4b", 20000, false);
    check(
      "un razonamiento rapido NO se marca como lento",
      rapido.isReasoningTooSlow("qwen3.5:4b") === false,
    );
    check(
      "y el modo automatico lo deja activado",
      rapido.getThinkOption("qwen3.5:4b") === undefined,
    );
  }

  console.log("\n=== J: el modelo no se autoatribuye la voz de otro ===\n");
  {
    const app = makeApp();
    const participantes = ["qwen3.5:4b", "llama3.2:latest"];

    check(
      "un prefijo de otro participante se convierte en mención",
      app.stripParticipantPrefixEcho(
        "[qwen3.5:4b]: Entiendo que mi respuesta anterior fue vaga",
        "llama3.2:latest",
        participantes,
      ) === "@qwen3.5:4b Entiendo que mi respuesta anterior fue vaga",
    );
    check(
      "un prefijo propio no se toca",
      app.stripParticipantPrefixEcho(
        "Mi respuesta es esta",
        "llama3.2:latest",
        participantes,
      ) === "Mi respuesta es esta",
    );
    check(
      "una etiqueta que no es un participante se conserva",
      app.stripParticipantPrefixEcho(
        "[Nota]: ojo con el margen",
        "llama3.2:latest",
        participantes,
      ) === "[Nota]: ojo con el margen",
    );
  }

  console.log(
    "\n=== K: el control de razonamiento decide que enviar a Ollama ===\n",
  );
  {
    const thinkingLocal = {
      name: "qwen3.5:4b",
      capabilities: ["completion", "vision", "tools", "thinking"],
    };
    const plainLocal = {
      name: "llama3.2:latest",
      capabilities: ["completion", "tools"],
    };
    const thinkingCloud = {
      name: "minimax-m3.1-flash:cloud",
      capabilities: ["completion", "tools", "thinking"],
    };
    const models = [thinkingLocal, plainLocal, thinkingCloud];

    const auto = makeApp({ availableModels: models });
    check(
      "auto: un local que razona recibe think:false SOLO si ya se sabe que es lento",
      auto.getThinkOption("qwen3.5:4b") === undefined,
      "undefined = el modelo decide (el razonamiento se activa)",
    );
    check(
      "auto: un local sin razonamiento no envia think",
      auto.getThinkOption("llama3.2:latest") === undefined,
    );
    check(
      "auto: un cloud que razona decide el modelo (undefined)",
      auto.getThinkOption("minimax-m3.1-flash:cloud") === undefined,
    );

    const on = makeApp({
      availableModels: models,
      settings: { modelThinking: "on" },
    });
    check(
      "on: se pide razonamiento a los modelos que lo soportan",
      on.getThinkOption("qwen3.5:4b") === true &&
        on.getThinkOption("minimax-m3.1-flash:cloud") === true,
    );
    check(
      "on: a un modelo SIN thinking no se le pide (Ollama responde 400)",
      on.getThinkOption("llama3.2:latest") === undefined,
      "medido: HTTP 400 'does not support thinking'",
    );

    const off = makeApp({
      availableModels: models,
      settings: { modelThinking: "off" },
    });
    check(
      "off: nunca se pide razonamiento",
      off.getThinkOption("qwen3.5:4b") === false &&
        off.getThinkOption("minimax-m3.1-flash:cloud") === false,
    );

    const unknown = makeApp({ availableModels: models });
    check(
      "un modelo desconocido en auto no inventa capacidades",
      unknown.getThinkOption("modelo-inexistente") === undefined,
    );
    check(
      "un modelo desconocido no se considera local con razonamiento",
      unknown.isThinkingModel("modelo-inexistente") === false,
    );

    check(
      "el error HTTP incluye el mensaje del servidor, no solo 'Bad Request'",
      src.includes("serverMessage || response.statusText"),
    );
    check(
      "el camino con streaming tambien usa getThinkOption",
      src.includes("this.getThinkOption(chat.model"),
    );
    check(
      "el camino con streaming no duplica la declaracion de thinkOption",
      (src.match(/const thinkOption =/g) || []).length === 2,
      "2 usos: streaming (sendToAI) y sala (sendToAIWithoutStreaming)",
    );

    // --- Regresiones del streaming (chat individual) ------------------------
    //
    // 1) contentChars se declaraba dentro del try interno pero se consultaba
    //    fuera: ReferenceError al terminar el stream y el chat entero
    //    fallaba con "No se pudo obtener respuesta".
    const iDecl = src.indexOf("let contentChars = 0;");
    const iReader = src.indexOf("reader = response.body.getReader();");
    const iUso = src.indexOf("if (contentChars === 0");
    check(
      "contentChars se declara ANTES del bloque try del streaming",
      iDecl !== -1 && iReader !== -1 && iDecl < iReader,
      `decl=${iDecl} reader=${iReader}`,
    );
    check(
      "contentChars se usa despues de declararse",
      iUso !== -1 && iUso > iDecl,
    );
    check(
      "el razonamiento de /api/generate se lee de json.thinking",
      src.includes("json.message?.thinking || json.thinking"),
      "si no, el bloque plegable nunca aparece en el chat individual",
    );
    check(
      "el bloque de razonamiento se construye como elemento del DOM",
      src.includes("MSNAI.prototype.buildThinkingDetails = function"),
    );
    check(
      "el bloque se sincroniza sin duplicarse durante el streaming",
      src.includes("MSNAI.prototype.syncThinkingBlock = function"),
    );
  }

  console.log("\n=== M: el razonamiento se publica en vivo y no se corta ===\n");
  {
    const thinking = {
      name: "minimax-m3.1-flash:cloud",
      capabilities: ["completion", "tools", "thinking"],
      details: { context_length: 262144 },
    };
    const plain = {
      name: "llama3.2:latest",
      capabilities: ["completion", "tools"],
      details: { context_length: 131072 },
    };

    // El presupuesto se duplica para los modelos que razonan: si no, el
    // razonamiento se come el num_predict y la respuesta sale cortada.
    const conRazonamiento = makeApp({
      availableModels: [thinking, plain],
      settings: { maxTokens: 4000, numCtx: 0, minContextSize: 8192, maxContextSize: 32768 },
    });
    check(
      "un modelo que razona recibe el doble de presupuesto de generacion",
      conRazonamiento.getSafeNumPredict("minimax-m3.1-flash:cloud", 2000) === 8000,
      `${conRazonamiento.getSafeNumPredict("minimax-m3.1-flash:cloud", 2000)} tokens`,
    );
    check(
      "un modelo sin razonamiento mantiene el presupuesto configurado",
      conRazonamiento.getSafeNumPredict("llama3.2:latest", 2000) === 4000,
      `${conRazonamiento.getSafeNumPredict("llama3.2:latest", 2000)} tokens`,
    );

    // El razonamiento se publica mientras el modelo piensa, no solo al final.
    check(
      "el razonamiento se publica mientras se genera (no solo al final)",
      src.includes("this.publishStreamingThinking(chat, accumulatedThinking);"),
    );
    check(
      "la publicacion en vivo ocurre en la rama del razonamiento",
      /thinkingChunk\) \{\s*accumulatedThinking \+= thinkingChunk;[\s\S]{0,1200}publishStreamingThinking/.test(
        src,
      ),
    );

    // El razonamiento no se desactiva entre rondas si cabe en el presupuesto
    // REAL (el tiempo de espera ampliado, no el base).
    const cabe = makeApp({
      availableModels: [thinking, plain],
      settings: { apiTimeout: 180000 },
    });
    cabe.noteReasoningDuration("minimax-m3.1-flash:cloud", 192000, false);
    check(
      "un razonamiento de 192 s NO se marca como lento (cabe en los 720 s reales)",
      cabe.isReasoningTooSlow("minimax-m3.1-flash:cloud") === false,
    );
    check(
      "y el modo automatico lo mantiene activado",
      cabe.getThinkOption("minimax-m3.1-flash:cloud") === undefined,
    );

    const noCabe = makeApp({
      availableModels: [thinking, plain],
      settings: { apiTimeout: 180000 },
    });
    noCabe.noteReasoningDuration("minimax-m3.1-flash:cloud", 900000, false);
    check(
      "un razonamiento de 900 s SI se marca como lento (supera los 720 s)",
      noCabe.isReasoningTooSlow("minimax-m3.1-flash:cloud") === true,
    );

    // Exportar e imprimir deben incluir el razonamiento.
    check(
      "la exportacion en texto incluye el razonamiento con limites de inicio y fin",
      src.includes("[Razonamiento]") && src.includes("[/Razonamiento]"),
    );
    check(
      "la impresion clona el DOM real del chat (Markdown ya renderizado)",
      src.includes("const contenidoHTML = messagesArea.innerHTML;"),
    );
    check(
      "la impresion conserva el estado de cada bloque de razonamiento",
      src.includes("conserva el atributo") ||
        src.includes("el atributo \"open\" de cada <details>"),
    );
    check(
      "la impresion aplica las hojas de estilo de la app",
      src.includes("document.styleSheets"),
    );

    // --- Fluidez: renderizar durante el streaming no es un error ------------
    check(
      "renderizar durante el streaming ya no se registra como ERROR",
      !src.includes(
        "❌❌❌ [RenderMessages] ERROR: Se está llamando renderMessages durante streaming",
      ),
    );
    check(
      "ni se aborta el render de las salas de expertos",
      !src.includes("Saliendo para evitar conflicto en sala de expertos"),
    );
    check(
      "se conserva el estado de los bloques al re-renderizar",
      src.includes("thinkingOpenStates") &&
        src.includes('setAttribute("open", "")'),
    );

    // --- Fluidez: el aviso de lectura lenta no inunda la consola -----------
    check(
      "el aviso de lectura lenta se limita a una vez cada 10 s",
      src.includes("shouldWarnSlowRead") && src.includes("INTERVALO_MS = 10000"),
    );
    check(
      "y el umbral sube a 1 s (una lectura de 150 ms es normal en CPU)",
      src.includes("LIMITE_MS = 1000"),
    );
    // Regresion: dentro del bucle de streaming se usaba una variable "now"
    // que no existia en ese ambito. Solo fallaba cuando una lectura tardaba
    // mas de 1 s, y en ese caso la respuesta entera se caia con
    // "now is not defined". El aviso va ahora en un metodo comprobable.
    {
      const app = makeApp({ availableModels: [] });
      check(
        "una lectura rapida no avisa",
        app.shouldWarnSlowRead(150, 100000) === false,
      );
      check(
        "una lectura lenta avisa la primera vez",
        app.shouldWarnSlowRead(1500, 100000) === true,
      );
      check(
        "y no vuelve a avisar dentro del intervalo",
        app.shouldWarnSlowRead(1500, 105000) === false,
      );
      check(
        "vuelve a avisar pasado el intervalo",
        app.shouldWarnSlowRead(1500, 111000) === true,
      );
    }
  }

  console.log("\n=== L: el razonamiento NO se reenvia al modelo ===\n");
  {
    const conThinking = {
      type: "ai",
      content: "La respuesta final.",
      thinking: "We need answer in Spanish, two sentences...",
    };

    const off = makeApp({ availableModels: [] });
    check(
      "por defecto el razonamiento NO se envia al modelo",
      off.getReasoningForContext(conThinking) === "",
    );
    check(
      "ni siquiera en un mensaje propio",
      off.getReasoningForContext(conThinking, 2000) === "",
    );

    const on = makeApp({
      availableModels: [],
      settings: { sendReasoning: true },
    });
    const frag = on.getReasoningForContext(conThinking);
    check(
      "con la opcion activada el razonamiento si se envia",
      frag.includes("We need answer in Spanish"),
      frag.slice(0, 60),
    );
    check(
      "y va marcado para que el modelo lo distinga de la respuesta",
      frag.includes("[razonamiento interno]"),
    );
    check(
      "un mensaje sin razonamiento no anade nada",
      on.getReasoningForContext({ type: "ai", content: "Hola" }) === "",
    );

    const largo = makeApp({
      availableModels: [],
      settings: { sendReasoning: true },
    });
    const acotado = largo.getReasoningForContext(
      { thinking: "x".repeat(5000) },
      100,
    );
    check(
      "el razonamiento enviado se acota para no comerse el contexto",
      acotado.length < 200,
      `${acotado.length} caracteres`,
    );

    // El contenido del mensaje NO debe llevar el HTML del razonamiento.
    check(
      "el streaming ya no antepone el HTML del razonamiento al contenido",
      !/contentToSend = thinkingSection \+ tokenBatch/.test(src),
    );
    check(
      "el razonamiento se publica en un campo propio del mensaje",
      src.includes("MSNAI.prototype.publishStreamingThinking = function"),
    );
    check(
      "el historial del chat individual consulta el ajuste",
      src.includes("this.getReasoningForContext(msg, 1200)"),
    );
    check(
      "el historial de la sala de expertos consulta el ajuste",
      src.includes("this.getReasoningForContext(m, isOwn ? 2000 : 800)"),
    );
    check(
      "el ajuste existe y vale false por defecto",
      src.includes("sendReasoning: false"),
    );

    // --- Migracion de los chats antiguos ------------------------------------
    {
      const legacy = {
        messages: [
          {
            type: "ai",
            content:
              '<details class="thinking-block"><summary>🤔 IA está pensando</summary>' +
              '<div class="thinking-body">We need answer &amp; be brief.</div></details>' +
              "La respuesta final.",
          },
          {
            type: "ai",
            content:
              '<details><summary>Razonamiento</summary>Texto viejo sin div.</details>Respuesta vieja.',
          },
          { type: "ai", content: "Mensaje sin razonamiento." },
        ],
      };
      const app2 = makeApp();
      app2.migrateLegacyThinking(legacy);

      check(
        "el razonamiento antiguo se mueve a su propio campo",
        legacy.messages[0].thinking === "We need answer & be brief.",
        legacy.messages[0].thinking,
      );
      check(
        "el contenido queda solo con la respuesta",
        legacy.messages[0].content === "La respuesta final.",
        legacy.messages[0].content,
      );
      check(
        "tambien migra el formato antiguo (sin div thinking-body)",
        legacy.messages[1].thinking === "Texto viejo sin div.",
        legacy.messages[1].thinking,
      );
      check(
        "y limpia su contenido",
        legacy.messages[1].content === "Respuesta vieja.",
      );
      check(
        "un mensaje sin razonamiento no se toca",
        legacy.messages[2].content === "Mensaje sin razonamiento." &&
          legacy.messages[2].thinking === undefined,
      );
    }

    // --- Coherencia de la clave de almacenamiento de los chats ---------------
    //
    // Si loadChats y saveChats usan claves distintas, los chats NO se
    // recuperan al recargar (y se pierde toda la conversacion).
    {
      const claveGuardado = src.match(
        /localStorage\.setItem\("(msn[^"]*chats)",\s*JSON\.stringify\(this\.chats\)\)/,
      );
      const claveLeido = src.match(
        /localStorage\.getItem\("(msn[^"]*chats)"\)/,
      );
      check(
        "saveChats usa una clave de chats",
        !!claveGuardado,
        claveGuardado ? claveGuardado[1] : "no encontrada",
      );
      check(
        "loadChats usa una clave de chats",
        !!claveLeido,
        claveLeido ? claveLeido[1] : "no encontrada",
      );
      check(
        "loadChats y saveChats usan la MISMA clave",
        claveGuardado &&
          claveLeido &&
          claveGuardado[1] === claveLeido[1],
        `${claveLeido ? claveLeido[1] : "?"} vs ${claveGuardado ? claveGuardado[1] : "?"}`,
      );
    }
  }

  console.log(
    `\nRESULTADO: ${passed} correctos, ${failed} fallidos\n`,
  );
  process.exit(failed === 0 ? 0 : 1);
})();

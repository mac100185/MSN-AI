/**
 * E53.13: las fases 1 y 2 de la sala de expertos.
 *
 * FASE 1 (orden fijo): cada participante ocupa SU sitio en la sala. Antes,
 * la respuesta se anadia al final cuando llegaba, asi que el orden en
 * pantalla era el de llegada (si el segundo era mas rapido, salia
 * primero). Es lo que hace Open WebUI con "modelIdx": reserva la posicion
 * antes de que el modelo responda.
 *
 * FASE 2 (modo debate): cada participante ve las respuestas de los
 * anteriores, como en una reunion de expertos.
 *
 *   - En las salas SOLO NUBE va ACTIVADO POR DEFECTO: el contexto lo da
 *     el proveedor (medido: 100 000-1 000 000 tokens) y no hay cache KV
 *     que pagar: no hay limite fisico.
 *   - En las salas con modelos LOCALES es OPCIONAL: ahi el contexto lo
 *     acota la RAM y la CPU del equipo donde corre Ollama, y cada
 *     respuesta ajena se come contexto.
 *
 * Que el modo dependa de la NATURALEZA DE LA MAQUINA es lo que hace que la
 * app se adapte a cualquier equipo.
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

/**
 * Extrae un metodo con su firma.
 *
 * Hay dos formatos en el codigo:
 *   - "MSNAI.prototype.x = function (args) { ... }"
 *   - metodo de clase: "  x(args) { ... }"
 */
function extraerMetodo(nombre) {
  const i = src.indexOf(`MSNAI.prototype.${nombre} = function`);
  if (i >= 0) {
    const abre = src.indexOf("(", i);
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
          return { params, cuerpo: src.slice(desde, k + 1) };
        }
      }
    }
    return null;
  }

  // Metodo de clase: "  nombre(args) { ... }"
  const re = new RegExp(`\\n  ${nombre}\\(([^)]*)\\) \\{`);
  const m = re.exec(src);
  if (!m) return null;
  const desde = src.indexOf("{", m.index);
  let prof = 0;
  for (let k = desde; k < src.length; k++) {
    if (src[k] === "{") prof++;
    else if (src[k] === "}") {
      prof--;
      if (prof === 0) {
        return { params: m[1], cuerpo: src.slice(desde, k + 1) };
      }
    }
  }
  return null;
}

/** Construye una app minima con los metodos de la sala. */
function construirApp() {
  const app = {
    settings: { modelThinking: "auto", maxTokens: 4000, numCtx: 0 },
    availableModels: [
      { name: "nube-a", capabilities: ["completion", "thinking"] },
      { name: "nube-b", capabilities: ["completion", "thinking"] },
      { name: "local-c", capabilities: ["completion", "thinking"] },
    ],
    modelProfile: {},
    t: (k) => k,
    showNotification: () => {},
    saveChats: () => {},
  };
  const metodos = [
    "isDebateMode",
    "isCloudOnlyRoom",
    "getRoomDebateContextSize",
    "getEffectiveContextSize",
    // E54: la sala solo nube pide el contexto del PROVEEDOR (no el tope de
    // RAM), asi que este metodo forma parte del camino real.
    "getContextoNube",
    "getRoundSlotIndex",
    "getRoundStartIndex",
    "nuevoSlotId",
    "reserveRoundSlot",
    "placeRoundMessage",
    "buildExpertRoomHistory",
    "buildDebateHistory",
  ];
  for (const m of metodos) {
    const e = extraerMetodo(m);
    if (!e) continue;
    // eslint-disable-next-line no-new-func
    app[m] = new Function(e.params, e.cuerpo).bind(app);
  }
  // isCloudModel depende de OllamaRateLimiter (una clase externa): se
  // sustituye por su definicion real (un modelo es de nube si NO es local).
  app.isCloudModel = (model) => !app.isLocalModel(model);
  app.isLocalModel = (model) =>
    !!(app.availableModels || []).find(
      (m) => m.name === model && (m.local === true || m.isLocal === true),
    );
  // Los modelos de nube de la prueba se marcan con local=false.
  app.availableModels = [
    { name: "nube-a", capabilities: ["completion", "thinking"], local: false },
    { name: "nube-b", capabilities: ["completion", "thinking"], local: false },
    { name: "local-c", capabilities: ["completion", "thinking"], local: true },
  ];
  // Dependencia de buildExpertRoomHistory: quita el bloque de razonamiento.
  app.stripThinkingBlock = (texto) => String(texto || "");
  app.truncateForContext = (texto) => String(texto || "");
  app.getReasoningForContext = () => "";
  app.getLastUserMessageForContinuation = () => "";
  app.getEmptyUserTurnPlaceholder = () => "(reserva)";
  app.getCompactionContextNotice = () => "";
  app.getExpertRoomSystemPrompt = () => "";
  return app;
}

// ===================================================================
console.log("\n=== E53.13.1: la sala solo nube es la de DEBATE por defecto ===\n");
// ===================================================================
{
  const app = construirApp();
  const salaNube = {
    id: "nube",
    isExpertRoom: true,
    models: ["nube-a", "nube-b"],
    messages: [],
  };
  const salaMixta = {
    id: "mixta",
    isExpertRoom: true,
    models: ["nube-a", "local-c"],
    messages: [],
  };
  const salaLocal = {
    id: "local",
    isExpertRoom: true,
    models: ["local-c"],
    messages: [],
  };

  check(
    "una sala solo nube se detecta como tal",
    app.isCloudOnlyRoom(salaNube) === true,
  );
  check(
    "una sala mixta NO es solo nube",
    app.isCloudOnlyRoom(salaMixta) === false,
  );
  check(
    "una sala solo local NO es solo nube",
    app.isCloudOnlyRoom(salaLocal) === false,
  );

  check(
    "en la sala solo nube, el debate va ACTIVADO por defecto",
    app.isDebateMode(salaNube) === true,
  );
  check(
    "en la sala mixta, el debate va DESACTIVADO por defecto",
    app.isDebateMode(salaMixta) === false,
  );
  check(
    "en la sala solo local, el debate va DESACTIVADO por defecto",
    app.isDebateMode(salaLocal) === false,
  );

  // Y el usuario puede forzarlo en cualquier momento.
  salaMixta.debateMode = true;
  check(
    "el usuario puede ACTIVAR el debate en una sala con locales",
    app.isDebateMode(salaMixta) === true,
  );
  salaNube.debateMode = false;
  check(
    "y puede DESACTIVARLO en una sala solo nube",
    app.isDebateMode(salaNube) === false,
  );
}

// ===================================================================
console.log("\n=== E53.13.2: el contexto segun la naturaleza de la maquina ===\n");
// ===================================================================
{
  const app = construirApp();
  // El proveedor cloud declara 262144 tokens; la app los acota a 32768.
  app.availableModels[0].details = { context_length: 262144 };
  app.getEffectiveContextSize = () => 32768;

  const salaNube = {
    id: "nube",
    isExpertRoom: true,
    models: ["nube-a"],
    messages: [],
  };
  const salaLocal = {
    id: "local",
    isExpertRoom: true,
    models: ["local-c"],
    messages: [],
  };

  const ctxNube = app.getRoomDebateContextSize(salaNube, "nube-a");
  const ctxLocal = app.getRoomDebateContextSize(salaLocal, "local-c");

  check(
    "en la sala solo nube se puede usar el contexto del proveedor",
    ctxNube > 32768,
    `${ctxNube} tokens`,
  );
  check(
    "pero con un tope generoso (no 1 000 000 de una vez)",
    ctxNube <= 131072,
    `${ctxNube} tokens`,
  );
  check(
    "en la sala con locales, el contexto NO se amplía (lo manda la RAM)",
    ctxLocal === 32768,
    `${ctxLocal} tokens`,
  );
}

// ===================================================================
console.log("\n=== E53.13.3: el debate encadena las respuestas de la ronda ===\n");
// ===================================================================
{
  const app = construirApp();
  const sala = {
    id: "sala",
    isExpertRoom: true,
    models: ["nube-a", "nube-b"],
    messages: [
      { type: "user", content: "pregunta", timestamp: "2026-01-01T00:00:00Z" },
      {
        type: "ai",
        content: "lo que dijo el primero",
        model: "nube-a",
        timestamp: "2026-01-01T00:00:01Z",
      },
    ],
  };

  const historial = app.buildDebateHistory(sala, "nube-b", null);
  const ultimo = historial[historial.length - 1];
  check(
    "el segundo participante ve la respuesta del primero",
    !!ultimo && ultimo.role === "assistant",
    ultimo ? ultimo.role : "(vacio)",
  );
  check(
    "y sabe de quien es (para no confundirla con la suya)",
    typeof ultimo?.content === "string" &&
      ultimo.content.includes("nube-a") &&
      ultimo.content.includes("lo que dijo el primero"),
    typeof ultimo?.content === "string" ? ultimo.content.slice(0, 60) : "",
  );

  // El propio modelo SI ve su respuesta anterior (es su contexto: el
  // historial compartido se lo conserva para que no rehaga su trabajo).
  // Lo que NO debe pasar es que se DUPLIQUE.
  const historialPrimero = app.buildDebateHistory(sala, "nube-a", null);
  check(
    "el primero ve su propia respuesta UNA sola vez (no duplicada)",
    (() => {
      const veces = historialPrimero.filter(
        (h) =>
          h.content &&
          h.content.startsWith("[nube-a]:") &&
          h.content.includes("lo que dijo el primero"),
      ).length;
      return veces === 1;
    })(),
    historialPrimero
      .map((h) => (h.content || "").slice(0, 28))
      .join(" | "),
  );

  // Sin debate, el hilo compartido va entero (nadie filtra nada).
  sala.debateMode = false;
  const sinDebate = app.buildDebateHistory(sala, "nube-b", null);
  check(
    "sin debate, el hilo compartido va entero",
    sinDebate.some(
      (h) => h.content && h.content.includes("lo que dijo el primero"),
    ),
  );
  check(
    "y con debate, la respuesta ajena NO se duplica",
    (() => {
      sala.debateMode = true;
      const conDebate = app.buildDebateHistory(sala, "nube-b", null);
      const veces = conDebate.filter(
        (h) => h.content && h.content.includes("lo que dijo el primero"),
      ).length;
      return veces === 1;
    })(),
  );
}

// ===================================================================
console.log("\n=== E53.13.4: el hueco reservado (fase 1) ===\n");
// ===================================================================
{
  const app = construirApp();
  const sala = {
    id: "sala",
    isExpertRoom: true,
    models: ["nube-a", "nube-b"],
    messages: [
      { type: "user", content: "pregunta", timestamp: "2026-01-01T00:00:00Z" },
    ],
  };

  const h1 = app.reserveRoundSlot(sala, "nube-a", 0);
  const h2 = app.reserveRoundSlot(sala, "nube-b", 1);
  check(
    "se reservan un hueco por participante",
    h1 !== h2 && h1 === 1 && h2 === 2,
    `huecos ${h1} y ${h2}`,
  );
  check(
    "el hueco es un marcador, no una respuesta",
    sala.messages[h1].isPendingSlot === true,
  );

  // Llega el segundo primero: su respuesta va a SU hueco.
  const rapido = { type: "ai", content: "R", model: "nube-b" };
  const iRapido = app.placeRoundMessage(sala, rapido, h2);
  check(
    "el que llega primero va a SU hueco (no al final)",
    iRapido === h2,
    `indice ${iRapido}, hueco ${h2}`,
  );
  check(
    "y el hueco desaparece (no queda un marcador vacio)",
    sala.messages[h2].isPendingSlot === undefined,
  );

  // Llega el primero: tambien a su hueco.
  const lento = { type: "ai", content: "L", model: "nube-a" };
  const iLento = app.placeRoundMessage(sala, lento, h1);
  check(
    "el que llega despues tambien va a SU hueco",
    iLento === h1,
    `indice ${iLento}, hueco ${h1}`,
  );
  check(
    "el orden final es el de la SALA",
    sala.messages.map((m) => m.model || m.type).join(",") ===
      "user,nube-a,nube-b",
    sala.messages.map((m) => m.model || m.type).join(" -> "),
  );

  // Sin hueco (un reintento), la respuesta va al final.
  const sinHueco = { type: "ai", content: "X", model: "nube-c" };
  const iFinal = app.placeRoundMessage(sala, sinHueco, -1);
  check(
    "sin hueco reservado, la respuesta va al final (no se pierde)",
    iFinal === sala.messages.length - 1,
    `indice ${iFinal}`,
  );
}

// ===================================================================
console.log("\n=== E53.13.5: el despacho por turnos en modo debate ===\n");
// ===================================================================
{
  // El despacho tiene que ser POR TURNOS en debate (el segundo necesita
  // la respuesta del primero) y EN PARALELO si no.
  check(
    "el despacho distingue los dos modos",
    /if \(modoDebate\) \{[\s\S]{0,400}await consultarUno/.test(src),
  );
  check(
    "en paralelo, se despachan todas a la vez",
    /const tasks = chat\.models\.map\(\(model, index\) => consultarUno\(model, index\)\)/.test(
      src,
    ),
  );
  check(
    "el modo debate se avisa por consola",
    /Modo DEBATE/.test(src),
  );
}

// ===================================================================
console.log("\n=== E53.13.6: los marcadores no se exportan ni van al historial ===\n");
// ===================================================================
{
  check(
    "el historial compartido excluye los huecos reservados",
    /if \(m\.isPendingSlot\) continue;/.test(src),
  );
  check(
    "la exportacion los excluye tambien",
    /if \(m\.isPendingSlot\) return "";/.test(src),
  );
}

// ===================================================================
console.log(
  `\n${failed === 0 ? "✅" : "❌"} E53.13: ${passed} correctas, ${failed} fallidas\n`,
);
// ===================================================================
process.exit(failed === 0 ? 0 : 1);

/**
 * E53.14: FASE 3 de la sala de expertos — el texto aparece MIENTRAS se escribe.
 *
 * Antes la sala pedia la respuesta ENTERA de golpe (`stream: false`): el
 * usuario se comia 60 s de silencio mirando un hueco que decia "esta
 * pensando..." sin mas.
 *
 * Ahora la sala pide la respuesta en streaming y la pinta en el hueco del
 * participante mientras llega.
 *
 * Lo que se comprueba aqui:
 *   1. El lector del stream reconstruye la MISMA forma que la respuesta
 *      completa (message.content, message.thinking, done_reason, eval_*...).
 *      Si no, las cinco ramas de reintento de la sala dejan de funcionar.
 *   2. El texto parcial se pinta en el hueco del participante (y no en el
 *      de otro).
 *   3. Un re-render del chat NO pierde el texto parcial.
 *   4. El pintado se hace como maximo una vez por frame (si no, con 3
 *      participantes la app se congela).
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

// Todo el test va dentro de una funcion async: el top-level await haria que
// Node lo tratara como ESM (y este archivo usa require, como los demas).
(async () => {

/** Extrae un metodo con su firma (ambos formatos del codigo). */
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
        if (prof === 0) return { params, cuerpo: src.slice(desde, k + 1) };
      }
    }
    return null;
  }
  const re = new RegExp(`\\n  (async )?${nombre}\\(([^)]*)\\) \\{`);
  const m = re.exec(src);
  if (!m) return null;
  const desde = src.indexOf("{", m.index);
  let prof = 0;
  for (let k = desde; k < src.length; k++) {
    if (src[k] === "{") prof++;
    else if (src[k] === "}") {
      prof--;
      if (prof === 0) {
        return {
          params: m[2],
          cuerpo: src.slice(desde, k + 1),
          esAsync: !!m[1],
        };
      }
    }
  }
  return null;
}

/** Construye un cuerpo de respuesta NDJSON como el que manda Ollama. */
function respuestaNDJSON(lineas) {
  const cuerpo = lineas.map((l) => JSON.stringify(l)).join("\n") + "\n";
  const bytes = new TextEncoder().encode(cuerpo);
  let leido = false;
  return {
    ok: true,
    status: 200,
    body: {
      getReader() {
        return {
          read() {
            if (leido) return Promise.resolve({ done: true, value: undefined });
            leido = true;
            return Promise.resolve({ done: false, value: bytes });
          },
          releaseLock() {},
        };
      },
    },
  };
}

/** DOM minimo para probar el pintado. */
function domMinimo() {
  const area = {
    innerHTML: "",
    scrollTop: 0,
    scrollHeight: 1000,
    clientHeight: 500,
    hijos: [],
    querySelectorAll(sel) {
      if (sel === ".message") return area.hijos;
      return [];
    },
    querySelector(sel) {
      const m = /data-slot-id="([^"]+)"/.exec(sel);
      if (!m) return null;
      return area.hijos.find((h) => h.dataset.slotId === m[1]) || null;
    },
    appendChild(el) {
      area.hijos.push(el);
    },
  };
  return area;
}

/** Elemento de mensaje minimo. */
function elementoMensaje(slotId, pendientes = true) {
  const contenido = {
    className: pendientes ? "message-content message-pending-content" : "message-content",
    innerHTML: pendientes ? "esta pensando..." : "",
    classList: {
      clases: new Set(pendientes ? ["message-content", "message-pending-content"] : ["message-content"]),
      add(c) {
        this.clases.add(c);
      },
      remove(c) {
        this.clases.delete(c);
      },
      contains(c) {
        return this.clases.has(c);
      },
    },
    querySelector(sel) {
      if (sel === ".message-content") return contenido;
      return null;
    },
    querySelectorAll() {
      return [];
    },
  };
  return {
    dataset: { slotId },
    classList: {
      clases: new Set(pendientes ? ["message", "message-pending-slot"] : ["message"]),
      add(c) {
        this.clases.add(c);
      },
      remove(c) {
        this.clases.delete(c);
      },
      contains(c) {
        return this.clases.has(c);
      },
    },
    getAttribute: () => null,
    setAttribute: () => {},
    querySelector(sel) {
      if (sel === ".message-content") return contenido;
      return null;
    },
    querySelectorAll() {
      return [];
    },
  };
}

function construirApp(area) {
  // El pintado busca el area de mensajes por id: se sustituye el DOM real.
  global.document = {
    getElementById: (id) => (id === "messages-area" ? area : null),
  };
  const app = {
    currentChatId: "sala-1",
    userScrolledUp: false,
    roomStreamStates: new Map(),
    t: (k) => k,
    renderMarkdownSafe: (md) => `<p>${md}</p>`,
    setupCodeBlockButtonsForElement: () => {},
    syncThinkingBlock: () => {},
  };
  for (const m of [
    "readExpertRoomStream",
    "pintarHuecoSala",
    "pintarHuecoSalaAhora",
    "limpiarEstadoHuecoSala",
    "nuevoSlotId",
  ]) {
    const e = extraerMetodo(m);
    if (!e) continue;
    // eslint-disable-next-line no-new-func
    const Fn = e.esAsync
      ? Object.getPrototypeOf(async function () {}).constructor
      : Function;
    app[m] = new Fn(e.params, e.cuerpo).bind(app);
  }
  app.area = area;
  return app;
}

// ===================================================================
console.log("\n=== E53.14.1: el lector del stream reconstruye la respuesta ===\n");
// ===================================================================
{
  const app = construirApp(domMinimo());
  const respuesta = respuestaNDJSON([
    { model: "nube-a", message: { role: "assistant", content: "Hola" } },
    { model: "nube-a", message: { role: "assistant", content: " mundo" } },
    {
      model: "nube-a",
      message: { role: "assistant", content: "" },
      done: true,
      done_reason: "stop",
      eval_count: 42,
      eval_duration: 4200000000,
      total_duration: 5000000000,
      prompt_eval_count: 100,
    },
  ]);

  const data = await app.readExpertRoomStream(respuesta, null, "nube-a");

  check(
    "el contenido se acumula completo",
    data.message.content === "Hola mundo",
    data.message.content,
  );
  check("el modelo se conserva", data.model === "nube-a");
  check("el done_reason se lee", data.done_reason === "stop");
  check("las estadisticas se leen", data.eval_count === 42);
  check(
    "la duracion llega en nanosegundos (la divide el consumidor)",
    data.eval_duration === 4200000000,
    `${data.eval_duration} ns`,
  );
  check("los tokens del prompt se leen", data.prompt_eval_count === 100);
  check("la respuesta es la misma forma", data.response === "Hola mundo");
  check("done es true", data.done === true);
}

// El razonamiento llega en SU campo (no mezclado con el contenido).
{
  const app = construirApp(domMinimo());
  const respuesta = respuestaNDJSON([
    { message: { role: "assistant", thinking: "voy a pensar", content: "" } },
    { message: { role: "assistant", thinking: " mas", content: "Hola" } },
    { message: { role: "assistant", content: "" }, done: true, done_reason: "stop" },
  ]);
  const data = await app.readExpertRoomStream(respuesta, null, "nube-a");
  check(
    "el razonamiento va a su propio campo",
    data.message.thinking === "voy a pensar mas",
    data.message.thinking,
  );
  check(
    "el razonamiento NO se mezcla con la respuesta",
    data.message.content === "Hola",
    data.message.content,
  );
}

// Una linea corrupta no puede tirar la respuesta.
{
  const app = construirApp(domMinimo());
  const bytes = new TextEncoder().encode(
    JSON.stringify({ message: { content: "uno" } }) +
      "\n{esto no es json\n" +
      JSON.stringify({ message: { content: "dos" } }) +
      "\n" +
      JSON.stringify({ message: { content: "" }, done: true, done_reason: "stop" }) +
      "\n",
  );
  let leido = false;
  const respuesta = {
    ok: true,
    status: 200,
    body: {
      getReader() {
        return {
          read() {
            if (leido) return Promise.resolve({ done: true, value: undefined });
            leido = true;
            return Promise.resolve({ done: false, value: bytes });
          },
          releaseLock() {},
        };
      },
    },
  };
  const data = await app.readExpertRoomStream(respuesta, null, "nube-a");
  check(
    "una linea corrupta no tira la respuesta",
    data.message.content === "unodos",
    data.message.content,
  );
}

// El error del servidor dentro del stream se propaga como error.
{
  const app = construirApp(domMinimo());
  const respuesta = respuestaNDJSON([
    { error: "el modelo no existe" },
    { message: { content: "" }, done: true },
  ]);
  let fallo = null;
  try {
    await app.readExpertRoomStream(respuesta, null, "nube-a");
  } catch (e) {
    fallo = e;
  }
  check(
    "el error del servidor se propaga",
    fallo !== null && /no existe/.test(fallo.message),
    fallo ? fallo.message : "no hubo error",
  );
}

// ===================================================================
console.log("\n=== E53.14.2: el texto parcial se pinta en SU hueco ===\n");
// ===================================================================
{
  const area = domMinimo();
  const app = construirApp(area);
  const elA = elementoMensaje("slot-a");
  const elB = elementoMensaje("slot-b");
  area.hijos.push(elA, elB);

  // El navegador pinta el frame: se ejecuta el callback encolado.
  const pendientes = [];
  global.requestAnimationFrame = (cb) => {
    pendientes.push(cb);
    return pendientes.length;
  };

  app.pintarHuecoSala(
    { id: "sala-1", messages: [] },
    "slot-a",
    "escribiendo",
    "",
  );
  pendientes.forEach((cb) => cb());

  check(
    "el hueco del participante recibe el texto",
    elA.querySelector(".message-content").innerHTML.includes("escribiendo"),
    elA.querySelector(".message-content").innerHTML,
  );
  check(
    "el otro hueco NO se toca",
    elB.querySelector(".message-content").innerHTML === "esta pensando...",
    elB.querySelector(".message-content").innerHTML,
  );
  check(
    "el marcador 'esta pensando...' desaparece al llegar texto",
    !elA.classList.contains("message-pending-slot"),
  );
  delete global.requestAnimationFrame;
}

// El pintado se agenda como maximo una vez por frame.
{
  const area = domMinimo();
  const app = construirApp(area);
  const el = elementoMensaje("slot-c");
  area.hijos.push(el);

  // requestAnimationFrame se ENCOLA (como en el navegador): el callback se
  // ejecuta cuando el navegador pinta el frame.
  const pendientes = [];
  global.requestAnimationFrame = (cb) => {
    pendientes.push(cb);
    return pendientes.length;
  };

  app.pintarHuecoSala({ id: "sala-1", messages: [] }, "slot-c", "a", "");
  app.pintarHuecoSala({ id: "sala-1", messages: [] }, "slot-c", "ab", "");
  app.pintarHuecoSala({ id: "sala-1", messages: [] }, "slot-c", "abc", "");

  check(
    "varios fragmentos en el mismo frame pintan UNA vez",
    pendientes.length === 1,
    `${pendientes.length} frame(s) agendado(s)`,
  );

  // Al ejecutarse el frame, se pinta el ULTIMO contenido (no el primero).
  pendientes.forEach((cb) => cb());
  check(
    "el frame pinta el contenido mas reciente",
    el.querySelector(".message-content").innerHTML.includes("abc"),
    el.querySelector(".message-content").innerHTML,
  );
  delete global.requestAnimationFrame;
}

// ===================================================================
console.log("\n=== E53.14.3: un re-render no pierde el texto parcial ===\n");
// ===================================================================
{
  const area = domMinimo();
  const app = construirApp(area);
  const chat = {
    id: "sala-1",
    messages: [
      { type: "user", content: "hola", timestamp: new Date().toISOString() },
      {
        type: "ai",
        content: "",
        model: "nube-a",
        timestamp: new Date().toISOString(),
        isPendingSlot: true,
        slotId: "slot-x",
      },
    ],
  };

  app.pintarHuecoSala(chat, "slot-x", "texto a medias", "");

  const hueco = chat.messages[1];
  check(
    "el texto parcial se guarda en el mensaje",
    hueco.streamingContent === "texto a medias",
    hueco.streamingContent,
  );
  check(
    "asi sobrevive a un re-render del chat",
    String(hueco.streamingContent || "").length > 0,
  );
}

// ===================================================================
console.log("\n=== E53.14.4: la sala pide la respuesta EN STREAMING ===\n");
// ===================================================================
{
  check(
    "la sala pide la respuesta en streaming",
    /const payload = \{[\s\S]*?stream: true,/.test(src),
  );
  check(
    "la sala LEE el stream (y no hace json())",
    // E53: la lectura ocurre DENTRO del slot del limiter (para que la plaza
    // no se libere antes de que el modelo termine de generar).
    /cuerpoRespuesta = await this\.readExpertRoomStream\(/.test(src),
  );
  check(
    "el progreso se pinta en el hueco del participante",
    /pintarHuecoSala\(chat, slotId, contenido, razonamiento\)/.test(src),
  );
  check(
    "el texto parcial se guarda en el mensaje del hueco",
    /streamingContent = contenido/.test(src),
  );
  check(
    "el estado del hueco se suelta al terminar",
    /limpiarEstadoHuecoSala\(chat, slotId\)/.test(src),
  );
  check(
    "el hueco se localiza por id (no por indice)",
    /data-slot-id/.test(src) && /querySelector\(`\.message\[data-slot-id=/.test(src),
  );
  check(
    "el body se lee DENTRO del slot del limiter (la RAM no se desborda)",
    // Con stream:true, fetch() resuelve al PRIMER token (medido: 5,1 s) pero
    // el modelo sigue generando (24 s). Si la plaza se liberara al resolver
    // el fetch, el carril local dejaria entrar a otro modelo mientras este
    // sigue en RAM: en una sala de 3 locales, los 3 se cargarian a la vez.
    //
    // Se comprueba que la lectura del stream esta ANTES del cierre de la
    // funcion que el limiter ejecuta (es decir, dentro del slot).
    (() => {
      const i = src.indexOf("cuerpoRespuesta = await this.readExpertRoomStream(");
      if (i < 0) return false;
      // Se busca el "return respuesta" que cierra la funcion del limiter.
      const fin = src.indexOf("return respuesta;", i);
      return fin > i;
    })(),
  );
  check(
    "el pintado tiene throttle adaptativo (una respuesta larga no congela la app)",
    /costeRender/.test(src) && /throttle = Math\.max\(\s*50,/.test(src),
  );
}

// ===================================================================
console.log(`\n✅ E53.14: ${passed} correctas, ${failed} fallidas\n`);
// ===================================================================
if (failed > 0) process.exit(1);
})();

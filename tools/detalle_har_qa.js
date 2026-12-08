/**
 * El detalle de cada peticion al modelo del HAR de la QA.
 *
 * Para cada llamada: el modelo, si llevaba `think`, como termino
 * (done_reason), cuantos tokens genero, y COMO EMPEZO y COMO TERMINO el
 * prompt (eso delata las continuaciones: el prompt de una continuacion
 * termina en el prefill, no en la pregunta del usuario).
 *
 * Uso: node tools/detalle_har_qa.js [ruta.har]
 */
const fs = require("fs");
const path = require("node:path");

const REPO = path.join(__dirname, "..");
const HAR = process.argv[2] ||
  path.join(REPO, "tmp_msn", "logs_pruebas", "har.har");

const h = JSON.parse(fs.readFileSync(HAR, "utf8"));
const entradas = h.log.entries;

/** Decodifica el cuerpo de la respuesta (base64 o texto). */
function cuerpoRespuesta(e) {
  const c = e.response?.content;
  if (!c) return "";
  if (c.encoding === "base64") {
    try {
      return Buffer.from(c.text || "", "base64").toString("utf8");
    } catch {
      return "";
    }
  }
  return c.text || "";
}

/** Saca el NDJSON/JSON de la respuesta. */
function analizarRespuesta(texto) {
  const salida = {
    done_reason: null,
    eval_count: 0,
    prompt_eval_count: 0,
    total_duration: 0,
    thinking_chars: 0,
    content_chars: 0,
    lineas: 0,
    error: null,
    vacia: false,
  };
  if (!texto) return salida;
  // Si es un JSON entero.
  try {
    const j = JSON.parse(texto);
    if (j.error) salida.error = String(j.error).slice(0, 120);
    if (j.done_reason) salida.done_reason = j.done_reason;
    salida.eval_count = j.eval_count || 0;
    salida.prompt_eval_count = j.prompt_eval_count || 0;
    salida.total_duration = (j.total_duration || 0) / 1e9;
    const t = j.message?.thinking || j.thinking || "";
    const c = j.message?.content || j.response || "";
    salida.thinking_chars = String(t).length;
    salida.content_chars = String(c).length;
    if (j.done && !salida.thinking_chars && !salida.content_chars) salida.vacia = true;
    return salida;
  } catch {
    /* es NDJSON */
  }
  for (const linea of texto.split("\n")) {
    if (!linea.trim()) continue;
    try {
      const j = JSON.parse(linea);
      salida.lineas++;
      if (j.error) salida.error = String(j.error).slice(0, 120);
      if (j.done_reason) salida.done_reason = j.done_reason;
      if (typeof j.eval_count === "number") salida.eval_count = j.eval_count;
      if (typeof j.prompt_eval_count === "number") {
        salida.prompt_eval_count = j.prompt_eval_count;
      }
      if (typeof j.total_duration === "number") {
        salida.total_duration = j.total_duration / 1e9;
      }
      salida.thinking_chars += String(j.message?.thinking || j.thinking || "").length;
      salida.content_chars += String(j.message?.content || j.response || "").length;
      if (j.done && !salida.thinking_chars && !salida.content_chars) {
        salida.vacia = true;
      }
    } catch {
      /* linea parcial (el HAR parte el NDJSON) */
    }
  }
  return salida;
}

/**
 * El ultimo turno del prompt: dice si es una continuacion.
 *
 * `/api/chat` usa `messages` (una lista de turnos) y `/api/generate` usa
 * `prompt` (un texto plano). Los dos se analizan: el prompt plano tambien
 * puede ser una continuacion (acaba en el prefill del modelo).
 */
function ultimoTurno(messages, promptPlano) {
  if (Array.isArray(messages) && messages.length > 0) {
    const u = messages[messages.length - 1];
    if (u.role === "assistant") {
      return {
        rol: "assistant (PREFILL)",
        largo: String(u.content || "").length,
        cola: String(u.content || "").slice(-70).replace(/\n/g, "|"),
      };
    }
    return {
      rol: u.role,
      largo: String(u.content || "").length,
      cola: String(u.content || "").slice(-70).replace(/\n/g, "|"),
    };
  }
  // `/api/generate`: el prompt es texto plano.
  const p = String(promptPlano || "");
  if (!p) return { rol: "(vacio)", largo: 0, cola: "" };
  return {
    rol: p.includes("\nAsistente: ") ? "plano (PREFILL)" : "plano",
    largo: p.length,
    cola: p.slice(-70).replace(/\n/g, "|"),
  };
}

const filas = [];
for (const e of entradas) {
  const url = e.request?.url || "";
  if (!/\/api\/(chat|generate)/.test(url)) continue;

  let body = {};
  try {
    body = JSON.parse(e.request?.postData?.text || "{}");
  } catch {
    continue;
  }
  const r = analizarRespuesta(cuerpoRespuesta(e));
  const u = ultimoTurno(body.messages, body.prompt);
  filas.push({
    modelo: body.model || "?",
    endpoint: url.includes("/api/chat") ? "chat" : "generate",
    think: Object.prototype.hasOwnProperty.call(body, "think")
      ? String(body.think)
      : "(sin think)",
    num_predict: body.options?.num_predict ?? "(ausente)",
    num_ctx: body.options?.num_ctx ?? "(ausente)",
    turnos: Array.isArray(body.messages) ? body.messages.length : 0,
    ultimoRol: u.rol,
    ultimoLargo: u.largo,
    cola: u.cola,
    done: r.done_reason || "(sin done_reason)",
    eval: r.eval_count,
    promptTokens: r.prompt_eval_count,
    dur: r.total_duration,
    thinking: r.thinking_chars,
    contenido: r.content_chars,
    vacia: r.vacia,
    error: r.error,
    estado: e.response?.status,
    fecha: e.startedDateTime,
  });
}

console.log(`Peticiones al modelo: ${filas.length}\n`);
const cab = [
  "modelo",
  "think",
  "done",
  "eval",
  "dur",
  "thinking",
  "contenido",
  "turnos",
  "ultimoRol",
  "cola",
];
const anchos = [24, 8, 8, 7, 6, 9, 9, 6, 20, 40];
console.log(
  cab.map((c, i) => c.padEnd(anchos[i])).join(" "),
);
console.log("-".repeat(anchos.reduce((a, b) => a + b, 0)));

for (const f of filas) {
  const celdas = [
    f.modelo.slice(0, 23),
    f.think.slice(0, 7),
    f.done.slice(0, 7),
    String(f.eval).slice(0, 6),
    f.dur.toFixed(0).padStart(5),
    String(f.thinking).slice(0, 8),
    String(f.contenido).slice(0, 8),
    String(f.turnos).slice(0, 5),
    f.ultimoRol.slice(0, 19),
    f.cola.slice(0, 39),
  ];
  console.log(celdas.map((c, i) => c.padEnd(anchos[i])).join(" "));
}

// --- Resumen de las señales patrimonio de la QA ---------------------------
const conPrefill = filas.filter((f) => f.ultimoRol.startsWith("assistant"));
const conThink = filas.filter((f) => f.think !== "(sin think)");
const vacias = filas.filter((f) => f.vacia);
const conError = filas.filter((f) => f.error);
const sinDone = filas.filter((f) => f.done === "(sin done_reason)");

console.log("\n--- Señales ---");
console.log(`  peticiones con PREFILL (continuacion): ${conPrefill.length}`);
console.log(`  peticiones con think: ${conThink.length}`);
console.log(`  respuestas vacias: ${vacias.length}`);
console.log(`  respuestas con error: ${conError.length}`);
console.log(`  sin done_reason: ${sinDone.length}`);

console.log("\n--- Continuaciones (prefill) ---");
for (const f of conPrefill) {
  console.log(
    `  ${f.modelo}: ${f.contenido} chars de contenido, cola="${f.cola}"`,
  );
}

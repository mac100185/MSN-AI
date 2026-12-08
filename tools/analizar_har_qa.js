/**
 * Analiza el HAR de la ronda de QA: que se pidio, que se recibio y donde
 * se corta.
 *
 * NO ejecuta nada del HAR: solo lo lee. Es una herramienta de diagnostico.
 *
 * Uso: node tools/analizar_har_qa.js [ruta.har]
 */
const fs = require("fs");
const path = require("node:path");

const REPO = path.join(__dirname, "..");
const HAR = process.argv[2] ||
  path.join(REPO, "tmp_msn", "logs_pruebas", "har.har");

if (!fs.existsSync(HAR)) {
  console.error(`No existe: ${HAR}`);
  process.exit(1);
}

const h = JSON.parse(fs.readFileSync(HAR, "utf8"));
const entries = h.log.entries;

console.log(`HAR: ${HAR}`);
console.log(`Entradas: ${entries.length}\n`);

// --- 1. Que se pidio -----------------------------------------------------
const porModelo = new Map();
const porEndpoint = new Map();
const porEstado = new Map();
const porRazon = new Map();
const numPredicts = new Map();
const contextos = new Map();
let conThink = 0;
let sinThink = 0;
let conStream = 0;
let sinStream = 0;

for (const e of entries) {
  const url = e.request?.url || "";
  const endpoint = url.replace(/^https?:\/\/[^/]+/, "").split("?")[0];
  porEndpoint.set(endpoint, (porEndpoint.get(endpoint) || 0) + 1);

  let body = {};
  try {
    body = e.request?.postData?.text
      ? JSON.parse(e.request.postData.text)
      : {};
  } catch {
    /* el body puede no ser JSON */
  }

  const modelo = body.model || "(sin modelo)";
  porModelo.set(modelo, (porModelo.get(modelo) || 0) + 1);

  if (Object.prototype.hasOwnProperty.call(body, "think")) conThink++;
  else sinThink++;
  if (body.stream === true) conStream++;
  else if (body.stream === false) sinStream++;

  const np = body.options?.num_predict;
  numPredicts.set(
    np === undefined ? "(ausente)" : String(np),
    (numPredicts.get(np === undefined ? "(ausente)" : String(np)) || 0) + 1,
  );

  const ctx = body.options?.num_ctx;
  contextos.set(
    ctx === undefined ? "(ausente)" : String(ctx),
    (contextos.get(ctx === undefined ? "(ausente)" : String(ctx)) || 0) + 1,
  );

  const estado = e.response?.status ?? 0;
  porEstado.set(estado, (porEstado.get(estado) || 0) + 1);
  porRazon.set(
    e.response?.content?.text?.includes("done_reason") ? "con-done_reason" : "-",
    (porRazon.get("con-done_reason") || 0) + 1,
  );
}

// --- 2. Que se recibio ----------------------------------------------------
const razones = new Map();
const tokensPrompt = [];
const tokensEval = [];
const duraciones = [];
const conThinking = 0;
const vacias = 0;

for (const e of entries) {
  const texto = e.response?.content?.text || "";
  if (!texto) continue;
  // El HAR guarda el cuerpo en base64 o en texto.
  let cuerpo = texto;
  const mb = e.response?.content?.mimeType || "";
  if (mb.includes("json") || texto.trim().startsWith("{")) {
    try {
      const j = JSON.parse(texto);
      if (j.done_reason) razones.set(j.done_reason, (razones.get(j.done_reason) || 0) + 1);
      if (typeof j.prompt_eval_count === "number") tokensPrompt.push(j.prompt_eval_count);
      if (typeof j.eval_count === "number") tokensEval.push(j.eval_count);
      if (typeof j.total_duration === "number") duraciones.push(j.total_duration / 1e9);
      if (j.message?.thinking || j.thinking) conThinking++;
      if (!j.message?.content && !j.response && !j.thinking) vacias++;
    } catch {
      /* no es JSON: es el NDJSON del stream */
      for (const linea of texto.split("\n")) {
        if (!linea.trim()) continue;
        try {
          const j = JSON.parse(linea);
          if (j.done_reason) razones.set(j.done_reason, (razones.get(j.done_reason) || 0) + 1);
          if (typeof j.prompt_eval_count === "number") tokensPrompt.push(j.prompt_eval_count);
          if (typeof j.eval_count === "number") tokensEval.push(j.eval_count);
          if (typeof j.total_duration === "number") duraciones.push(j.total_duration / 1e9);
          if (j.message?.thinking || j.thinking) conThinking++;
          if (j.done && !j.message?.content && !j.response && !j.thinking) vacias++;
        } catch {
          /* linea parcial */
        }
      }
    }
  }
}

function tabla(titulo, m) {
  console.log(`\n--- ${titulo} ---`);
  if (m.size === 0) console.log("  (ninguno)");
  for (const [k, v] of [...m.entries()].sort((a, b) => b[1] - a[1])) {
    console.log(`  ${String(v).padStart(4)}  ${k}`);
  }
}

tabla("Endpoint", porEndpoint);
tabla("Modelo pedido", porModelo);
tabla("Estado HTTP", porEstado);
tabla("done_reason", razones);
tabla("num_predict enviado", numPredicts);
tabla("num_ctx enviado", contextos);

console.log(`\n--- Otros datos ---`);
console.log(`  think: enviado en ${conThink}, ausente en ${sinThink}`);
console.log(`  stream: true en ${conStream}, false en ${sinStream}`);
console.log(`  respuestas con razonamiento: ${conThinking}`);
console.log(`  respuestas vacias: ${vacias}`);
if (tokensPrompt.length) {
  const suma = tokensPrompt.reduce((a, b) => a + b, 0);
  console.log(
    `  tokens de prompt: total ${suma}, max ${Math.max(...tokensPrompt)}, media ${Math.round(suma / tokensPrompt.length)}`,
  );
}
if (tokensEval.length) {
  const suma = tokensEval.reduce((a, b) => a + b, 0);
  console.log(
    `  tokens generados: total ${suma}, max ${Math.max(...tokensEval)}, media ${Math.round(suma / tokensEval.length)}`,
  );
}
if (duraciones.length) {
  const suma = duraciones.reduce((a, b) => a + b, 0);
  console.log(
    `  duracion del servidor: total ${suma.toFixed(1)} s, max ${Math.max(...duraciones).toFixed(1)} s`,
  );
}

// --- 3. Las peticiones con el prompt mas largo ---------------------------
console.log("\n--- Las 5 peticiones con mas tokens de prompt ---");
const conTokens = [];
for (const e of entries) {
  const texto = e.response?.content?.text || "";
  let prompt = 0;
  let modelo = "";
  try {
    const body = JSON.parse(e.request?.postData?.text || "{}");
    modelo = body.model || "";
    const msgs = body.messages || [];
    prompt = msgs.reduce((a, m) => a + (m.content || "").length, 0);
  } catch {
    /* se ignora */
  }
  conTokens.push({ modelo, prompt, chars: (e.request?.postData?.text || "").length });
}
conTokens.sort((a, b) => b.prompt - a.prompt);
for (const c of conTokens.slice(0, 5)) {
  console.log(
    `  ${String(c.prompt).padStart(8)} chars de prompt  ${c.modelo}`,
  );
}

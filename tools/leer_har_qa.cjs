#!/usr/bin/env node
/**
 * Lee el HAR de la QA (tmp_msn/logs_pruebas/har.har) y dice que se pidio y
 * que se recibio en cada peticion al modelo.
 *
 * POR QUE ESTA HECHA COMO HERRAMIENTA (y no como un script suelto): el HAR
 * guarda las respuestas LARGUAS en BASE64 (`content.encoding: "base64"`), y
 * si se lee como texto plano aparecen como Cadenas vacias. Eso lleva a
 * conclusiones equivocadas (en la ronda del 10/12/2026 parecian 12
 * respuestas vacias y en realidad eran 14 respuestas completas).
 *
 * Uso:
 *   node tools/leer_har_qa.mjs [ruta/har.har]
 *   node tools/leer_har_qa.mjs --prompts   (el prompt de cada peticion)
 */
const fs = require("fs");
const path = require("path");

const REPO = path.join(__dirname, "..");
const HAR =
  process.argv.find((a) => a.endsWith(".har")) ||
  path.join(REPO, "tmp_msn", "logs_pruebas", "har.har");
const VER_PROMPTS = process.argv.includes("--prompts");

if (!fs.existsSync(HAR)) {
  console.log(`No hay HAR en ${HAR}`);
  process.exit(0);
}

/** El texto de una respuesta (decodificando el base64 si toca). */
function cuerpoDeRespuesta(e) {
  const c = e.response?.content || {};
  let t = c.text || "";
  if (c.encoding === "base64") {
    try {
      t = Buffer.from(t, "base64").toString("utf8");
    } catch {
      /* se deja como estaba */
    }
  }
  return t;
}

/** Acumula el contenido y el razonamiento de una respuesta NDJSON. */
function acumular(cuerpo) {
  let contenido = "";
  let thinking = "";
  let done = "";
  for (const linea of cuerpo.split("\n")) {
    const l = linea.trim();
    if (!l.startsWith("{")) continue;
    let d;
    try {
      d = JSON.parse(l);
    } catch {
      continue;
    }
    const r = d.message || d;
    // /api/chat usa "message.content" y /api/generate "response".
    const c = r.content !== undefined ? r.content : r.response;
    if (c) contenido += String(c);
    thinking += String(r.thinking || "");
    if (d.done_reason) done = d.done_reason;
  }
  return { contenido, thinking, done };
}

const har = JSON.parse(fs.readFileSync(HAR, "utf8"));
const entradas = har.log.entries || [];
let n = 0;
let cortes = 0;
let sinContenido = 0;
let errores = 0;

for (const e of entradas) {
  if (!/\/api\/(chat|generate)/.test(e.request.url || "")) continue;
  n++;
  let peticion = {};
  try {
    peticion = JSON.parse(e.request.postData?.text || "{}");
  } catch {
    /* la peticion puede no ser JSON */
  }
  const { contenido, thinking, done } = acumular(cuerpoDeRespuesta(e));
  if (done === "length") cortes++;
  if (!contenido.trim()) sinContenido++;
  if (e.response && e.response.status >= 400) errores++;

  console.log(
    `\n=== #${n} ${peticion.model || "?"} | ${Math.round((e.time || 0) / 1000)}s | ` +
      `done=${done || "?"} | ${contenido.length} chars | ${thinking.length} de razonamiento` +
      (e.response && e.response.status >= 400 ? ` | HTTP ${e.response.status}` : ""),
  );
  if (VER_PROMPTS) {
    const mensajes = Array.isArray(peticion.messages) ? peticion.messages : [];
    if (mensajes.length) {
      mensajes.forEach((m, i) => {
        const c = String(m.content || "");
        console.log(`   [${i}] ${m.role}: ${JSON.stringify(c.slice(0, 220))}`);
      });
    } else if (peticion.prompt) {
      console.log(`   prompt: ${JSON.stringify(String(peticion.prompt).slice(0, 300))}`);
    }
  }
}

console.log(
  `\n${n} peticiones al modelo | cortadas por longitud: ${cortes} | ` +
    `sin contenido: ${sinContenido} | errores HTTP: ${errores}`,
);

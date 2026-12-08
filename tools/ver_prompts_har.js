/**
 * Vuelca los PROMPTS completos de las peticiones al modelo del HAR.
 *
 * Sirve para ver QUE esta mandando la app de verdad: si el prompt lleva
 * prepoll, si el historial esta bien, si hay marcadores internos, si la
 * instruccion de idioma esta...
 *
 * Uso:
 *   node tools/ver_prompts_har.js            # todos (recortados)
 *   node tools/ver_prompts_har.js <indice>   # uno completo
 *   node tools/ver_prompts_har.js --buscar "texto"
 */
const fs = require("fs");
const path = require("node:path");

const REPO = path.join(__dirname, "..");
const HAR = process.argv[2] ||
  path.join(REPO, "tmp_msn", "logs_pruebas", "har.har");

const h = JSON.parse(fs.readFileSync(HAR, "utf8"));
const entradas = h.log.entries;

const peticiones = [];
for (const e of entradas) {
  const url = e.request?.url || "";
  if (!/\/api\/(chat|generate)/.test(url)) continue;
  let body = {};
  let errorBody = null;
  try {
    body = JSON.parse(e.request?.postData?.text || "{}");
  } catch (err) {
    errorBody = String(e.request?.postData?.text || "").slice(0, 200);
  }
  peticiones.push({
    i: peticiones.length,
    url,
    body,
    errorBody,
    estado: e.response?.status,
    fecha: e.startedDateTime,
  });
}

const arg = process.argv[3];

if (arg && arg !== "--buscar") {
  // Un prompt concreto, COMPLETO.
  const p = peticiones[parseInt(arg, 10)];
  if (!p) {
    console.error("indice fuera de rango");
    process.exit(1);
  }
  console.log(`# Peticion ${p.i} — ${p.body.model || "?"} — ${p.url}`);
  console.log(`# estado ${p.estado} — ${p.fecha}`);
  console.log(`# claves del cuerpo: ${Object.keys(p.body).join(", ")}`);
  if (p.errorBody) console.log(`# BODY NO PARSEABLE: ${p.errorBody}`);
  console.log("");
  if (Array.isArray(p.body.messages)) {
    p.body.messages.forEach((m, k) => {
      console.log(`\n===== turno ${k} [${m.role}] (${String(m.content || "").length} chars) =====`);
      console.log(String(m.content || ""));
    });
  } else if (p.body.prompt) {
    console.log(`\n===== prompt plano (${p.body.prompt.length} chars) =====`);
    console.log(p.body.prompt);
  } else {
    console.log("\n(sin mensajes ni prompt)");
    console.log(JSON.stringify(p.body, null, 2).slice(0, 3000));
  }
  process.exit(0);
}

if (arg === "--buscar") {
  const texto = process.argv[4] || "";
  for (const p of peticiones) {
    const todo = JSON.stringify(p.body);
    if (todo.includes(texto)) {
      console.log(`--- peticion ${p.i} (${p.body.model}) contiene "${texto}" ---`);
      if (Array.isArray(p.body.messages)) {
        p.body.messages.forEach((m, k) => {
          const c = String(m.content || "");
          if (c.includes(texto)) {
            const pos = c.indexOf(texto);
            console.log(
              `  turno ${k} [${m.role}] en la pos ${pos}:\n    ...${c.slice(Math.max(0, pos - 200), pos + 300).replace(/\n/g, "\n    ")}...`,
            );
          }
        });
      } else if (p.body.prompt && p.body.prompt.includes(texto)) {
        const c = p.body.prompt;
        const pos = c.indexOf(texto);
        console.log(
          `  prompt plano en la pos ${pos}:\n    ...${c.slice(Math.max(0, pos - 200), pos + 300).replace(/\n/g, "\n    ")}...`,
        );
      }
    }
  }
  process.exit(0);
}

// Por defecto: un resumen de cada prompt.
console.log(`Peticiones: ${peticiones.length}\n`);
for (const p of peticiones) {
  const msgs = Array.isArray(p.body.messages) ? p.body.messages : [];
  const roles = msgs.map((m) => m.role).join(">");
  const plano = p.body.prompt ? String(p.body.prompt.length) : "";
  const chars = msgs.reduce((a, m) => a + String(m.content || "").length, 0);
  console.log(
    `#${String(p.i).padStart(2)} ${String(p.body.model || "?").padEnd(24)} ` +
      `estado=${p.estado} turnos=${msgs.length}(${roles}) chars=${chars || plano}` +
      (p.errorBody ? ` BODY-NO-PARSEABLE` : "") +
      (p.body.think !== undefined ? ` think=${p.body.think}` : "") +
      (p.body.options?.num_predict !== undefined
        ? ` num_predict=${p.body.options.num_predict}`
        : " num_predict=(ausente)") +
      (p.body.options?.num_ctx !== undefined
        ? ` num_ctx=${p.body.options.num_ctx}`
        : ""),
  );
}

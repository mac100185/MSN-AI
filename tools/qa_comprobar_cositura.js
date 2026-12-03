/**
 * Comprobacion de QA: con la app corregida, el fichero que descargo la QA
 * (mario-2.html, con la costura rota) se une bien y su JavaScript compila.
 */
const fs = require("fs");
const path = require("path");

const REPO = path.join(__dirname, "..");
const src = fs.readFileSync(path.join(REPO, "msn-ai.js"), "utf8");

function extraer(n) {
  const re = new RegExp(
    "MSNAI\\.prototype\\." + n + "\\s*=\\s*(?:async\\s+)?function",
  );
  const m = re.exec(src);
  if (!m) return null;
  const i = src.indexOf("{", m.index);
  let d = 0,
    f = i;
  for (; f < src.length; f++) {
    if (src[f] === "{") d++;
    else if (src[f] === "}") {
      d--;
      if (d === 0) break;
    }
  }
  const c = src.slice(m.index, f + 1);
  return new Function(
    "return (" +
      c.replace(new RegExp("^MSNAI\\.prototype\\." + n + "\\s*=\\s*"), "") +
      ")",
  )();
}

const app = {};
for (const n of [
  "detectarSolapeContinuacion",
  "appendWithOverlap",
  "detectarReinicioRespuesta",
  "quitarReemisiones",
  "normalizarParaComparar",
]) {
  app[n] = extraer(n);
}

const dir = path.join(REPO, "tmp_msn", "logs_pruebas");
const html = fs.readFileSync(path.join(dir, "mario-2.html"), "utf8");

const m = html.match(
  /([ \t]*)ctx\.fillRect\(x \+ 11, y \+\.fillRect\(x \+ 11, y \+ 9, 4, 5\);/,
);
console.log("ANTES (lo que se descargaba):");
console.log("  " + m[0].trim());

const cola = "ctx.fillRect(x + 11, y +";
const donde = m[0].indexOf(cola);
const previo = html.slice(0, m.index) + m[0].slice(0, donde + cola.length);
const nuevo = m[0].slice(donde + cola.length);
const unido = app.appendWithOverlap(previo, nuevo);

console.log("\nDESPUES (con la app corregida):");
for (const l of unido.split("\n")) {
  if (l.includes("fillRect(x + 11")) console.log("  " + l.trim());
}

const js = [...unido.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)]
  .map((x) => x[1])
  .join("\n");
let compila = true;
let error = "";
try {
  new Function(js);
} catch (e) {
  compila = false;
  error = String(e && e.message ? e.message : e);
}
console.log(
  "\n" +
    (compila
      ? "✅ el JavaScript del fichero corregido COMPILA"
      : "❌ sigue sin compilar: " + error),
);
process.exit(compila ? 0 : 1);

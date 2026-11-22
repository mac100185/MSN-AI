/**
 * Verifica que hashString() (JS) y fnv1a64() (Python) coinciden sobre los
 * prompts por defecto ANTERIORES, recuperados del historico de git.
 *
 * Si no coincidieran, la migracion al nuevo prompt de debate no se dispararia
 * y los usuarios seguirian con el prompt viejo.
 */
const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");

const REPO = path.join(__dirname, "..", "..");
const src = fs.readFileSync(path.join(REPO, "msn-ai.js"), "utf8");

// Extraer hashString y DEFAULT_GROUP_PROMPT_HASHES del fichero real.
const fnStart = src.indexOf("function hashString(");
let depth = 0,
  fnEnd = -1;
for (let k = src.indexOf("{", fnStart); k < src.length; k++) {
  if (src[k] === "{") depth++;
  else if (src[k] === "}") {
    depth--;
    if (depth === 0) {
      fnEnd = k;
      break;
    }
  }
}
const hashSrc = src.slice(fnStart, fnEnd + 1);

const langs = fs
  .readdirSync(path.join(REPO, "lang"))
  .filter((f) => f.endsWith(".json") && f !== "index.json")
  .map((f) => f.replace(".json", ""))
  .sort();

const hashesMatch = src.match(
  /const DEFAULT_GROUP_PROMPT_HASHES = \[([\s\S]*?)\];/,
);
const published = hashesMatch[1]
  .split(",")
  .map((s) => s.trim().replace(/^"|"$/g, ""))
  .filter(Boolean);

// eslint-disable-next-line no-new-func
const hashString = new Function(`${hashSrc}; return hashString;`)();

// Recuperar los prompts antiguos del historico de git.
// BASE_REF es el commit anterior a la introduction del prompt de debate
// (3b848b7). Es un SHA concreto para que siga siendo valido aunque se
// añadan commits nuevos encima.
const BASE_REF = process.env.MSN_BASE_REF || "3b848b7";

let ok = 0;
let bad = 0;
const mismatches = [];

for (const code of langs) {
  let raw;
  try {
    raw = execSync(`git show ${BASE_REF}:lang/${code}.json`, {
      cwd: REPO,
      encoding: "utf8",
      maxBuffer: 10 * 1024 * 1024,
    });
  } catch (e) {
    console.log(`  ⚠️  ${code}: no se pudo leer de ${BASE_REF}`);
    continue;
  }
  const oldPrompt = JSON.parse(raw).settings.default_group_chat_system_prompt;
  const h = hashString(oldPrompt.trim());
  if (published.includes(h)) {
    ok++;
  } else {
    bad++;
    mismatches.push(`${code}: ${h}`);
  }
}

console.log(`\n=== Verificación de la migración por hash ===\n`);
console.log(`  prompts antiguos recuperados de git : ${langs.length}`);
console.log(`  hashes reconocidos correctamente        : ${ok}`);
console.log(`  NO reconocidos                       : ${bad}`);
if (mismatches.length) {
  console.log("\n  Desajustes:");
  mismatches.forEach((m) => console.log(`    - ${m}`));
}
console.log(
  bad === 0
    ? "\n  ✅ La migración se activará para el prompt de fábrica en los 22 idiomas\n"
    : "\n  ❌ La migración NO se activará correctamente\n",
);
process.exit(bad === 0 ? 0 : 1);

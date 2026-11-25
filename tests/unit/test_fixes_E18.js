/**
 * Pruebas de las correcciones E18 (respuestas cortadas).
 *
 * E18: un modelo que agota el presupuesto de generacion (`num_predict`)
 *      entrega la respuesta INCOMPLETA: Ollama devuelve `done_reason:
 *      "length"`. La app solo detectaba la respuesta VACIA, asi que un turno
 *      cortado a mitad de frase se mostraba como si estuviera completo.
 *
 *      Medido en el log: minimax-m3.1-flash:cloud devolvio done_reason
 *      "length" con eval_count = 8000 (exactamente el num_predict) y 28.286
 *      caracteres de razonamiento. Se gastó el presupuesto pensando y le
 *      faltó sitio para terminar: la respuesta se cortaba a mitad de una
 *      lista ("8. Lenguaje, tono y") y el usuario se quedaba sin saber por
 *      qué.
 *
 * Ejecutar con: node tests/unit/test_fixes_E18.js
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

console.log("\n=== E18: se detecta la respuesta cortada ===\n");
{
  // La sala de expertos: antes solo miraba si el contenido estaba vacio.
  check(
    "la sala de expertos comprueba done_reason === 'length'",
    src.includes('const respuestaTruncada = data.done_reason === "length";'),
  );
  check(
    "y entra en el reintento tanto si esta vacia como si esta cortada",
    src.includes("if (respuestaVacia || respuestaTruncada) {"),
  );
  check(
    "el segundo reintento (sin razonamiento) tambien cubre la cortada",
    src.includes("const sigueCortada = data.done_reason === \"length\";"),
  );
  check(
    "y se comprueba con sigueVacia || sigueCortada",
    src.includes("if ((sigueVacia || sigueCortada) && thinkOption !== false) {"),
  );

  // El chat individual con streaming.
  check(
    "el streaming tambien detecta la respuesta cortada",
    src.includes('respuestaTruncada = json.done_reason === "length";'),
  );
  check(
    "y lanza un error reidentificable",
    src.includes("truncatedError.isTruncatedResponse = true;"),
  );
  check(
    "que llega hasta el llamante sin convertirse en error generico",
    src.includes(
      "if (error && (error.isEmptyResponse || error.isTruncatedResponse)) {",
    ),
  );
  check(
    "el chat individual reintenta sin razonamiento si llega cortada",
    // E32: la condicion se extrajo a "falloDeContenido" para poder
    // distinguir el reintento del caso "no se puede reintentar" (que
    // entrega el razonamiento en vez de dejar el turno vacio).
    src.includes(
      "error && (error.isEmptyResponse || error.isTruncatedResponse);",
    ) && src.includes("falloDeContenido &&"),
  );
}

console.log("\n=== E18: el usuario sabe que la respuesta esta incompleta ===\n");
{
  check(
    "la sala marca la respuesta como incompleta en el propio mensaje",
    src.includes(
      'content: `${finalContent}\\n\\n[${this.t("chat.response_truncated")}]`,',
    ),
  );
  check(
    "y devuelve la marca para el llamante",
    src.includes("truncated: true,"),
  );
  check(
    "el chat individual usa el aviso localizado",
    src.includes('errorMsg = this.t("chat.response_truncated");'),
  );
  check(
    "la clave de traduccion existe en los 22 idiomas",
    (() => {
      const langDir = path.join(REPO, "lang");
      const files = fs
        .readdirSync(langDir)
        .filter((f) => f.endsWith(".json") && f !== "index.json");
      let ok = 0;
      for (const f of files) {
        const d = JSON.parse(fs.readFileSync(path.join(langDir, f), "utf8"));
        if (d.chat && d.chat.response_truncated) ok++;
      }
      return ok === files.length && files.length === 22;
    })(),
  );
}

console.log("\n=== E18: el reintento respeta el tiempo de espera ===\n");
{
  check(
    "el reintento con mas presupuesto solo se hace si cabe en el timeout",
    src.includes("const biggerIsFeasible ="),
  );
  check(
    "y el reintento sin razonamiento usa el presupuesto mayor cuando cabe",
    src.includes(
      "const sinRazonamiento = biggerIsFeasible ? biggerPredict : safeNumPredict;",
    ),
  );
  check(
    "el presupuesto nunca se recorta por debajo de lo pedido sin motivo",
    src.includes("num_predict: firstAttemptNumPredict,") &&
      src.includes("const safeNumPredict = this.getSafeNumPredict("),
    "E20: el primer intento se ajusta; los reintentos usan el techo",
  );
}

console.log("\n=== E18: no se confunde con el fin normal del modelo ===\n");
{
  // "stop" y "eos" son finales NORMALES: no deben marcarse como cortados.
  check(
    "solo 'length' se considera respuesta cortada",
    src.includes('respuestaTruncada = json.done_reason === "length";') &&
      !src.includes('respuestaTruncada = json.done_reason !== "stop"'),
  );
  check(
    "los finales normales ya se excluian del aviso previo",
    src.includes('json.done_reason !== "stop" &&'),
  );
}

console.log(`\nRESULTADO: ${passed} pruebas correctas, ${failed} fallidas\n`);
process.exit(failed > 0 ? 1 : 0);

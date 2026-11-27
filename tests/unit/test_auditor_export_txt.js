/**
 * Pruebas del auditor de exports .txt (tests/tools/auditar_export_txt.py).
 *
 * La ronda E41 encontro dos fallos PROPIOS del auditor. No eran fallos de la
 * app, pero eran peores: una herramienta de QA que se equivoca oculta bugs
 * reales de la app (falso negativo) y hace ruido que esconde los hallazgos
 * (falso positivo).
 *
 *  1. El nombre del modelo puede containner ":", como en "bonsai-2:4b" o
 *     "lfm3-vl:latest". El auditor partia el bloque por el PRIMER ":", asi
 *     que en vez del texto de la respuesta analizaba "4b):\n\n...". O sea:
 *     no miraba la respuesta real de ningun modelo con dos puntos.
 *
 *  2. Una respuesta que genera una pagina HTML completa termina en
 *     "</html>". El auditor la marcaba como CORTADA (falso positivo).
 *
 *  3. El aviso "[⚠️ Respuesta incompleta: ...]" va al final del mensaje. Si
 *     no se aparta antes de comprobar como termina la respuesta, el propio
 *     aviso tapa el final real y la respuesta cortada pasa por buena.
 *
 * Ademas se comprueba que el auditor SIGA detectingo lo que debe: una
 * respuesta cortada sin aviso tiene que salir marcada.
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");

const REPO = path.join(__dirname, "..", "..");
const TOOL = path.join(REPO, "tests", "tools", "auditar_export_txt.py");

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

const CABECERA = (modelo) =>
  `=== chat individual ===\nModelo: ${modelo}\nFecha: 27/11/2026, 10:00:00 a.m.\n` +
  "=".repeat(50) +
  "\n\nTú:hola\n\n";

/** Ejecuta el auditor sobre un export temporal y devuelve su salida. */
function auditar(nombreExport, contenido) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "auditor-"));
  try {
    fs.writeFileSync(path.join(dir, nombreExport), contenido, "utf8");
    return execFileSync("python3", [TOOL, dir], { encoding: "utf8" });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// ---------------------------------------------------------------- 1. ":"
{
  const respuesta = "Esta es la respuesta real del modelo.\nFin de la respuesta.";
  const exportTxt =
    CABECERA("bonsai-2:4b") + `IA (bonsai-2:4b):\n${respuesta}\n`;
  const salida = auditar("chat-chat_individual_local_1.txt", exportTxt);
  const esperado = respuesta.trim().length;
  check(
    "el nombre con ':' NO parte la respuesta por la mitad",
    new RegExp(
      `\\[bonsai-2:4b\\] termina bien \\(${esperado} chars\\)`,
    ).test(salida),
    salida.match(/\[bonsai-2:4b\][^\n]*/)?.[0] || "sin linea",
  );
  check(
    "no se confunde el nombre con el texto de la respuesta",
    !/4b\):/.test(salida),
  );
}

// ---------------------------------------------------------------- 2. HTML
{
  const html = [
    "<!DOCTYPE html>",
    "<html>",
    "<body>",
    "  <p>Contenido</p>",
    "</body>",
    "</html>",
  ].join("\n");
  const exportTxt = CABECERA("bonsai-2:4b") + `IA (bonsai-2:4b):\n${html}\n`;
  const salida = auditar("chat-chat_individual_local_2.txt", exportTxt);
  check(
    "una respuesta que termina en </html> NO se marca como cortada",
    !/CORTA Y SIN AVISO/.test(salida),
    salida.match(/⚠️[^\n]*/)?.[0] || "sin avisos",
  );
  check("y se da por terminada", /termina bien/.test(salida));
}

// ------------------------------------------- 3. el aviso tapa el final real
{
  const cortado = [
    "La respuesta se corta a mitad de un identificador:",
    '  data-copy-result="${escapeHtml(finding',
  ].join("\n");
  const exportTxt =
    CABECERA("minimax-m3.1-flash:cloud") +
    `IA (minimax-m3.1-flash:cloud):\n${cortado}\n` +
    "[⚠️ Respuesta incompleta: el modelo agotó el límite de generación]\n";
  const salida = auditar("chat-chat_individual_cloud_1.txt", exportTxt);
  check(
    "el aviso de incompleta NO tapa el final real de la respuesta",
    /corta pero CON aviso/.test(salida),
    salida.match(/⚠️[^\n]*|corta[^\n]*/)?.[0] || "sin linea",
  );
  check(
    "no se reporta como cortada SIN aviso (eso seria falso positivo)",
    !/CORTA Y SIN AVISO/.test(salida),
  );
}

// -------------------------------------------- 4. sigue detectando lo real
{
  const exportTxt =
    CABECERA("qwen3.5:4b") +
    "IA (qwen3.5:4b):\nEsta respuesta se corta aqui a medi" +
    "\n";
  const salida = auditar("chat-chat_individual_local_3.txt", exportTxt);
  check(
    "una respuesta cortada SIN aviso se sigue marcando",
    /CORTA Y SIN AVISO/.test(salida),
    salida.match(/⚠️[^\n]*/)?.[0] || "sin avisos",
  );
}

// ------------------------------------------- 5. el texto corto se ignora
{
  const exportTxt =
    CABECERA("qwen3.5:4b") + "IA (qwen3.5:4b):\nSí, aquí estoy.\n";
  const salida = auditar("chat-chat_individual_local_4.txt", exportTxt);
  check(
    "una respuesta corta pero terminada no se marca",
    !/CORTA Y SIN AVISO/.test(salida),
  );
}

console.log(`\nRESULTADO: ${passed} pruebas correctas, ${failed} fallidas`);
process.exit(failed === 0 ? 0 : 1);

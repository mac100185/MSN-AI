/**
 * Pruebas de la ronda E48: los chats no se pierden, la costura no rompe el
 * codigo, el buscador mantiene el resaltado y el resumen dice hasta donde
 * llego.
 *
 * Reportado por QA el 29/11/2026:
 *
 *  1. "Al cerrar la APP y volverla a iniciar, se pierden todos los chats, es
 *     como si se hubiera limpiado la caché del navegador."
 *  2. "El botón de buscar en el chat actual no funciona correctamente,
 *     resalta la palabra buscada, pero no la mantiene resaltada si se cierra
 *     el modal, la opción de limpiar no se puede verificar, el botón buscar del
 *     modal no funciona."
 *  3. "En la sala de expertos cloud se tuvo que solicitar a un llm que
 *     continúe entregando su respuesta en varias oportunidades seguidas, al
 *     final terminó de entregar su propuesta de código, pero este no
 *     funcionó."
 *  4. "La opción de resumen de chat no funciona correctamente, no se marca
 *     la línea hasta donde se realizó."
 */
const fs = require("fs");
const path = require("path");

const REPO = path.join(__dirname, "..", "..");
const read = (p) => fs.readFileSync(path.join(REPO, p), "utf8");
const src = read("msn-ai.js");
const html = read("msn-ai.html");
const css = read("styles.css");
const servidor = read("tools/server.mjs");
const api = read("tools/chats-api.mjs");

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

/** Extrae un metodo de MSNAI.prototype (con o sin async). */
function extraer(nombre) {
  let i = src.indexOf(`MSNAI.prototype.${nombre} = function`);
  const idxAsync = src.indexOf(`MSNAI.prototype.${nombre} = async function`);
  if (i === -1) i = idxAsync;
  if (i === -1) return null;
  const ini = src.indexOf("{", i);
  let depth = 0,
    fin = ini;
  for (; fin < src.length; fin++) {
    if (src[fin] === "{") depth++;
    else if (src[fin] === "}") {
      depth--;
      if (depth === 0) break;
    }
  }
  const s = src.slice(i, fin + 1);
  const crear = new Function(
    "MSNAI",
    "hljs",
    s.replace(
      /^MSNAI\.prototype\.([A-Za-z0-9_]+) = (async )?function/,
      "return $2function $1",
    ),
  );
  return crear(
    { LENGUAJES_HIGHLIGHT: [], ALIAS_LENGUAJE: {} },
    { getLanguage: () => undefined, listLanguages: () => [] },
  );
}

/** Objeto con los metodos de MSNAI que se usan entre si. */
function crearApp() {
  const app = {};
  for (const nombre of [
    "detectarReinicioRespuesta",
    "normalizarParaComparar",
    "stripModelPrefix",
    "sanearTextoCorrupto",
    "recortarRepeticionDegenerada",
    "appendWithOverlap",
    "normalizarLenguajeHljs",
    "nombreDescargaUnico",
  ]) {
    const m = extraer(nombre);
    if (m) app[nombre] = m;
  }
  return app;
}

// ===================================================================
console.log("\n=== E48.1: los chats NO se pierden al reiniciar ===\n");
// ===================================================================
{
  check(
    "el servidor tiene una API de los chats",
    /manejarApiChats/.test(servidor) && /chats-api\.mjs/.test(servidor),
  );
  check(
    "la API esta en un modulo propio (lo comparten el servidor y las pruebas)",
    /export function manejarApiChats/.test(api) &&
      /export function escribirChats/.test(api) &&
      /export function leerChats/.test(api),
  );
  check(
    "los chats se guardan en un fichero del disco del usuario",
    /\.msn-ai/.test(api) && /chats\.json/.test(api),
  );
  check(
    "la escritura es atomica (temporal + renombrado)",
    /renameSync\(temporal, fichero\)/.test(api),
  );
  check(
    "el guardado en el navegador no puede romper la app (tiene try/catch)",
    /saveChats\(\) \{[\s\S]{0,3000}?try \{[\s\S]{0,800}?localStorage\.setItem\("msnai-chats"/.test(
      src,
    ) &&
      /catch \(e\) \{[\s\S]{0,900}?errors\.chats_not_saved/.test(src),
  );
  check(
    "si el navegador no puede guardar, se avisa al usuario",
    /showNotification\(this\.t\("errors\.chats_not_saved"\)/.test(src),
  );
  check(
    "al cargar, se recupera la copia del disco",
    /restaurarChatsDelDisco/.test(src) &&
      /fetch\("\/api\/msn-chats"/.test(src),
  );
  check(
    "la ruta de la API no choca con los mocks que buscan /api/chat",
    /api\/msn-chats/.test(src) &&
      !/fetch\("\/api\/chats"/.test(src) &&
      /urlPath !== "\/api\/msn-chats"/.test(api),
  );
  // E62: en el PRIMER arranque no hay chats guardados. Antes el servidor
  // contestaba 404 y el navegador anotaba "Failed to load resource: 404" en
  // la consola (lo reporto la QA: "el simple echo de cargar por primera vez
  // el APP, en la consola se presentan errores 400, 404"). Ahora contesta 200
  // con la lista vacia.
  check(
    "el servidor de Node contesta 200 (no 404) cuando aun no hay chats",
    /responder\(\s*200,\s*JSON\.stringify\(\{ version: 1, savedAt: null, chats: \[\] \}\)/.test(
      api,
    ),
  );
  check(
    "y el de Python tambien (los dos sirven lo mismo)",
    /"chats": \[\]/.test(read("tools/server.py")) &&
      !/self\._json\(404, "\{\}", self\._cabeceras_cors\(\)\)/.test(
        read("tools/server.py"),
      ),
  );
  check(
    "solo se restaura si la copia del disco es MAS RECIENTE",
    /if \(!vacio && local && remoto && local >= remoto\) return;/.test(src),
  );
  check(
    "y el historial del navegador corrupto no rompe el arranque",
    /try \{\s*this\.chats = JSON\.parse\(saved\)/.test(src) &&
      /errors\.chats_corrupted/.test(src),
  );
  check(
    "los lanzadores usan el servidor con la API (Node.js)",
    /tools\/server\.mjs/.test(read("macos/start-msnai-mac.sh")) &&
      /node "\$PROJECT_ROOT\/tools\/server\.mjs"/.test(
        read("macos/start-msnai-mac.sh"),
      ) &&
      /nodeServer/.test(read("windows/start-msnai.ps1")),
  );
  // E48: la API no puede depender de Node (macOS no lo trae de serie y la
  // imagen de Docker es python:3.11-slim). El servidor de Python del
  // proyecto tambien la trae.
  check(
    "existe un servidor de Python con la misma API",
    /RUTA_API = "\/api\/msn-chats"/.test(read("tools/server.py")) &&
      /def escribir_chats/.test(read("tools/server.py")),
  );
  check(
    "macOS usa el servidor de Python del proyecto (con API) si no hay Node",
    /python3 "\$PROJECT_ROOT\/tools\/server\.py"/.test(
      read("macos/start-msnai-mac.sh"),
    ),
  );
  check(
    "Linux tambien",
    /python3 "\$PROJECT_ROOT\/tools\/server\.py"/.test(read("linux/start-msnai.sh")),
  );
  check(
    "Windows tambien (con las comillas para las carpetas con espacios)",
    /tools\\server\.py/.test(read("windows/start-msnai.ps1")) &&
      /pythonServer \+ '"'/.test(read("windows/start-msnai.ps1")),
  );
  check(
    "Docker tambien (la imagen es python:3.11-slim)",
    /python3 \/app\/tools\/server\.py/.test(read("docker/docker-entrypoint.sh")),
  );
  check(
    "y la limpieza al cerrar los mata tambien (si no, el servidor se queda)",
    /tools\/server\.py/.test(read("macos/start-msnai-mac.sh")) &&
      /tools\/server\.py/.test(read("linux/start-msnai.sh")),
  );
  check(
    "el servidor de pruebas usa la MISMA API (para poder probarla)",
    /manejarApiChats/.test(read("tests/e2e/helper_cdp.mjs")) &&
      /MSN_AI_DATA_DIR/.test(read("tests/e2e/helper_cdp.mjs")),
  );
}

// ===================================================================
console.log("\n=== E48.2: la costura NO rompe el codigo del modelo ===\n");
// ===================================================================
{
  const app = crearApp();
  const pegar = app.appendWithOverlap;
  check("existe appendWithOverlap", !!pegar);

  if (pegar) {
    // Caso real del HAR de QA (29/11/2026): el modelo se corto en mitad de
    // una propiedad y al continuar escribio la sangria de la linea nueva.
    const real = pegar.call(
      app,
      "        humanScore: 0,\n        ai",
      "        Score: 0,\n        balls: [],",
    );
    check(
      "la propiedad partida se pega entera (aiScore, no ai\\nScore)",
      real.includes("aiScore: 0,") && !real.includes("ai\nScore"),
      JSON.stringify(real.slice(0, 60)),
    );

    // El modelo REINICIO la respuesta (escribio el documento otra vez).
    const documento = "<!DOCTYPE html>\n<html><body>" + "x".repeat(120);
    const reinicio = pegar.call(
      app,
      "Aqui tienes el archivo:\n" + documento + "\n</body></html>",
      "Aqui tienes el archivo:\n" + documento + "\n</body></html>\nListo.",
    );
    check(
      "si el modelo reinicia la respuesta no se duplica el documento",
      (reinicio.match(/<!DOCTYPE html>/g) || []).length === 1,
      `${(reinicio.match(/<!DOCTYPE html>/g) || []).length} copias`,
    );
    check(
      "y se conserva la parte final (la mas reciente)",
      reinicio.includes("Listo."),
      JSON.stringify(reinicio.slice(-40)),
    );

    // Un caso normal NO debe detectable como reinicio.
    const normal = pegar.call(app, "uno\ndos\n", "tres\ncuatro\n");
    check(
      "una continuacion normal no se confunde con un reinicio",
      normal === "uno\ndos\ntres\ncuatro\n",
      JSON.stringify(normal),
    );
  }

  const reinicio = app.detectarReinicioRespuesta;
  check("existe detectarReinicioRespuesta", !!reinicio);
  if (reinicio) {
    const corto = reinicio.call(app, "corto", "corto");
    check(
      "un texto corto no se marca como reinicio (falsos positivos)",
      corto === -1,
      String(corto),
    );
  }

  check(
    "el texto fusionado se vuelve a limpiar (E48)",
    /const fusionado = this\.sanearTextoCorrupto\(mensaje\.content\)/.test(src) &&
      // E69: la repeticion degenerada se recorta sobre el texto PREVIO + el
      // NUEVO, pero el corte solo afecta a lo nuevo (lo que el usuario ya
      // tiene en pantalla no se borra a posteriori: principio de E64).
      /recortarRepeticionEnContinuacion\(\s*base,/.test(src),
  );
  check(
    "el razonamiento del reintento NO se tira (E48: se perdian 57.989 caracteres)",
    /const thinkingPrevio = thinking;/.test(src) &&
      /thinking = thinkingPrevio\s*\?\s*`\$\{thinkingPrevio\}/.test(src),
  );
  check(
    "el prefill corta SIEMPRE en un salto de linea (E48)",
    /if \(salto >= 0 && salto < 2000\)/.test(src),
  );
}

// ===================================================================
console.log("\n=== E48.3: el buscador mantiene el resaltado ===\n");
// ===================================================================
{
  check(
    "cerrar el modal NO quita el resaltado",
    /modal cerrado: el resaltado se mantiene/.test(src) &&
      !/querySelector\("#search-chat-modal \.modal-close"\)[\s\S]{0,400}?clearSearchResults\(\)/.test(
        src,
      ),
  );
  check(
    "el boton de limpiar sigue quitando el resaltado",
    /clear-search-highlight[\s\S]{0,300}?clearSearchResults\(\)/.test(src),
  );
  check(
    "el boton Buscar del modal sigue funcionando",
    /do-search-btn[\s\S]{0,300}?highlightSearchResults\(term\)/.test(src),
  );
}

// ===================================================================
console.log("\n=== E48.4: el resumen dice hasta donde llego ===\n");
// ===================================================================
{
  check(
    "el mensaje de compactacion guarda el ultimo mensaje sustituido",
    /compactionLast: ultimo/.test(src) &&
      /aCompactar\[aCompactar\.length - 1\]/.test(src),
  );
  check(
    "el marcador lo muestra en la linea divisoria",
    /compaction-marker-until/.test(src) && /className = "compaction-marker-until"/.test(
      src,
    ),
  );
  check(
    "y tiene su estilo",
    /\.compaction-marker-until\s*\{/.test(css),
  );
  check(
    "las tres claves nuevas estan en los 22 idiomas",
    (() => {
      const langs = fs
        .readdirSync(path.join(REPO, "lang"))
        .filter((f) => f.endsWith(".json") && f !== "index.json");
      const faltan = [];
      for (const f of langs) {
        const d = JSON.parse(read(path.join("lang", f)));
        if (!d.chat || !d.chat.compaction_until_hint) faltan.push(f);
        if (!d.chat || !d.chat.response_continued) faltan.push(f);
        if (!d.errors || !d.errors.chats_corrupted) faltan.push(f);
        if (!d.errors || !d.errors.chats_not_saved) faltan.push(f);
      }
      return faltan.length === 0;
    })(),
  );
  check(
    "y se exporta la constancia de las continuaciones",
    /response_continued/.test(src) && /m\.continuaciones/.test(src),
  );
}

console.log(`\nRESULTADO: ${passed} pruebas correctas, ${failed} fallidas`);
process.exit(failed === 0 ? 0 : 1);

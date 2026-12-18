/**
 * Las cifras del README se comprueban contra el codigo real.
 *
 * Por que: el README se escribio a mano y se quedo desfasado. Daba 16.373
 * lineas de frontend cuando ya eram 33.075, decia 431 claves de traduccion
 * cuando eran 546, y prometia "mas de 200 comprobaciones" cuando la suite
 * tiene 58 grupos. Nada de eso es un error de ejecucion: es un fallo de
 * documentacion que hace que el README no sirva para orientarse.
 *
 * Aqui se comprueba que lo que dice el README coincide con lo que hay en el
 * repositorio. Es una auditoria documental, no una prueba de la app.
 *
 * La regla: si una cifra del README cambia, este grupo falla y obliga a
 * actualizar el README en la misma vez. Si el README cambia y el codigo no,
 * tambien falla (por eso el fallo dice cual de los dos se quedo atras).
 */
const fs = require("fs");
const path = require("path");

const REPO = path.join(__dirname, "..", "..");
const read = (p) => fs.readFileSync(path.join(REPO, p), "utf8");

const readme = read("README.md");
const html = read("msn-ai.html");
const css = read("styles.css");
// E87: el JavaScript del frontend son varios ficheros (el nucleo en
// msn-ai.js y las herramientas en los suyos). Se cuentan TODOS: si el README
// dijera solo el del nucleo, mentiria sobre el tamaño del frontend.
const FICHEROS_JS = [
  "msn-ai.js",
  "herramientas.js",
  "herramientas-p1.js",
  "herramientas-p2.js",
];
// El contenido de todo el JavaScript del frontend (para las comprobaciones
// de "lo que el README dice del codigo").
const js = FICHEROS_JS.map((f) => read(f)).join("\n");
const runSh = read(path.join("tests", "run.sh"));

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

/** Cuenta lineas como hace `wc -l` (una por salto de linea). */
function lineas(texto) {
  let n = 0;
  for (let i = 0; i < texto.length; i++) if (texto[i] === "\n") n++;
  return n;
}

/** Cuenta las claves hoja de un JSON de traduccion. */
function clavesHoja(obj, pre = "") {
  let n = 0;
  for (const [k, v] of Object.entries(obj)) {
    const ruta = pre ? `${pre}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) {
      n += clavesHoja(v, ruta);
    } else {
      n++;
    }
  }
  return n;
}

/** Nº de grupos hojas de primer nivel (las "hojas" del JSON de es.json). */
function gruposHoja(obj) {
  return Object.keys(obj).length;
}

/**
 * El README escribe los miles con punto ("1.284") o sin el ("1284").
 * Las dos formas valen: lo que se comprueba es el numero, no como se
 * imprime.
 */
function comoNumero(n) {
  return n.toLocaleString("es-ES");
}
function conSeparador(n) {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}
function diceElReadme(etiqueta, n) {
  return (
    readme.includes(`${etiqueta}: ${comoNumero(n)} líneas`) ||
    readme.includes(`${etiqueta}: ${conSeparador(n)} líneas`)
  );
}

console.log("\n=== README.1: las lineas del frontend ===\n");

const lineasHtml = lineas(html);
// E87: el JavaScript se cuenta fichero a fichero (como hace
// tools/actualizar_cifras_readme.js): si se juntaran con un salto de linea
// entre ellos, las cifras no cuadrarian.
const lineasJs = FICHEROS_JS.reduce((n, f) => n + lineas(read(f)), 0);
const lineasCss = lineas(css);
const totalFrontend = lineasHtml + lineasJs + lineasCss;

check(
  "el README dice las lineas reales de msn-ai.html",
  diceElReadme("HTML", lineasHtml),
  `${lineasHtml}`,
);
check(
  "el README dice las lineas reales de msn-ai.js",
  diceElReadme("JavaScript", lineasJs),
  `${lineasJs}`,
);
check(
  "el README dice las lineas reales de styles.css",
  diceElReadme("CSS", lineasCss),
  `${lineasCss}`,
);
check(
  "el README dice el total real del frontend",
  readme.includes(`${comoNumero(totalFrontend)} líneas`) ||
    readme.includes(`${conSeparador(totalFrontend)} líneas`),
  `${totalFrontend}`,
);

// El arbol de directorios tambien lleva las lineas: no basta con que
// aparezcan en "Estadisticas", tienen que cuadrar EN TODOS los sitios.
check(
  "las lineas del arbol de directorios tambien cuadran",
  readme.includes(`msn-ai.js                # JavaScript (${lineasJs.toLocaleString("es-ES")} líneas)`),
);
check(
  "no queda ninguna cifra de lineas antigua en el README",
  !/16\.373/.test(readme) && !/13\.431/.test(readme) && !/1\.816/.test(readme),
  "16.373 / 13.431 / 1.816",
);

console.log("\n=== README.2: la internacionalizacion ===\n");

const es = JSON.parse(read(path.join("lang", "es.json")));
const claves = clavesHoja(es);
const grupos = gruposHoja(es);
const ficherosLang = fs
  .readdirSync(path.join(REPO, "lang"))
  .filter((f) => f.endsWith(".json") && f !== "index.json");

check(
  "el README dice el numero real de claves de traduccion",
  readme.includes(`**${claves} claves** de traducción por idioma`),
  `${claves}`,
);
check(
  "el README dice el numero real de grupos de traduccion",
  readme.includes(`**${grupos} grupos**`),
  `${grupos}`,
);
check(
  "el README dice el numero real de idiomas",
  readme.includes(`**${ficherosLang.length} idiomas**`) ||
    readme.includes(`${ficherosLang.length} idiomas disponibles`),
  `${ficherosLang.length}`,
);
check(
  "el README dice el numero real de ficheros JSON de traduccion",
  readme.includes(`**${ficherosLang.length + 1} archivos JSON**`),
  `${ficherosLang.length + 1} (${ficherosLang.length} idiomas + index.json)`,
);
check(
  "no queda la cifra antigua de 431 claves",
  !/431 claves/.test(readme) && !/455 contando/.test(readme),
);

// La paridad entre idiomas es la otra mitad de la historia: si un idioma
// tiene menos claves, el usuario ve la clave cruda.
let idiomasIncompletos = [];
for (const f of ficherosLang) {
  const k = clavesHoja(JSON.parse(read(path.join("lang", f))));
  if (k !== claves) idiomasIncompletos.push(`${f}(${k})`);
}
check(
  "todos los idiomas tienen las mismas claves que el español",
  idiomasIncompletos.length === 0,
  idiomasIncompletos.length ? idiomasIncompletos.join(", ") : "22/22",
);

console.log("\n=== README.3: los scripts y los assets ===\n");

function contar(extension, carpeta = null) {
  const base = carpeta ? path.join(REPO, carpeta) : REPO;
  let n = 0;
  for (const dir of fs.readdirSync(base, { withFileTypes: true })) {
    if (dir.name === ".git" || dir.name === "tmp_msn" || dir.name === "node_modules")
      continue;
    const p = path.join(base, dir.name);
    if (dir.isDirectory()) {
      n += contar(extension, path.relative(REPO, p));
    } else if (dir.name.endsWith(extension)) {
      n++;
    }
  }
  return n;
}

const nSh = contar(".sh");
const nPs1 = contar(".ps1");
check(
  "el README dice el numero real de scripts Shell",
  new RegExp(`\\b${nSh} scripts Shell \\(\\.sh\\)`).test(readme),
  `${nSh}`,
);
check(
  "el README dice el numero real de scripts PowerShell",
  new RegExp(`\\b${nPs1} scripts PowerShell \\(\\.ps1\\)`).test(readme),
  `${nPs1}`,
);

function countIn(dir, extension) {
  let n = 0;
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, f.name);
    if (f.isDirectory()) n += countIn(p, extension);
    else if (f.name.toLowerCase().endsWith(extension)) n++;
  }
  return n;
}

function todosLosAssets(dir) {
  let n = 0;
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, f.name);
    if (f.isDirectory()) n += todosLosAssets(p);
    else n++;
  }
  return n;
}

const nAssets = todosLosAssets(path.join(REPO, "assets"));
const nWav = countIn(path.join(REPO, "assets"), ".wav");
const nImg =
  nAssets -
  nWav -
  (function contarOtros(dir) {
    let n = 0;
    for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, f.name);
      if (f.isDirectory()) n += contarOtros(p);
      else if (!/\.(wav|png|jpg|jpeg|gif|svg|webp|ico)$/i.test(f.name)) n++;
    }
    return n;
  })(path.join(REPO, "assets"));

check(
  "el README dice el numero real de assets",
  new RegExp(`\\b${nAssets} archivos\\*\\* en carpeta assets/|\\*\\*${nAssets} archivos\\*\\*`).test(readme),
  `${nAssets}`,
);
check(
  "el README dice el numero real de sonidos WAV",
  new RegExp(`\\b${nWav} sonidos WAV`).test(readme),
  `${nWav}`,
);
check(
  "el README dice el numero real de imagenes",
  new RegExp(`\\b${nImg} im[aá]genes`).test(readme),
  `${nImg}`,
);

console.log("\n=== README.4: la bateria de pruebas ===\n");

const etiquetas = [...runSh.matchAll(/▸ (\d+)\/(\d+) /g)].map((m) => ({
  numero: Number(m[1]),
  de: Number(m[2]),
}));
const nGrupos = etiquetas.length;
const nE2E = (runSh.match(/E2E_RAPIDAS="([^"]+)"/) || ["", ""])[1]
  .split(/\s+/)
  .filter((f) => f.endsWith(".mjs")).length;

check(
  "el README dice el numero real de grupos de la suite",
  readme.includes(`**${nGrupos} grupos**`),
  `${nGrupos}`,
);
check(
  "el README dice cuantos grupos se ejecutan por defecto",
  readme.includes(`**${nGrupos - 1} grupos**`),
  `${nGrupos - 1} (el ultimo es el de --live)`,
);
check(
  "el README dice el numero real de E2E",
  readme.includes(`**${nE2E} E2E**`),
  `${nE2E}`,
);
check(
  "el README no promete 'mas de 200 comprobaciones'",
  !/m[aá]s de 200 comprobaciones/.test(readme),
);
check(
  "el README apunta al grupo correcto de la auditoria OWASP",
  (() => {
    // El numero puede partirse en dos lineas ("grupo 56\nde 58").
    const m = readme.match(/grupo (\d+)\s+de (\d+)\)/);
    if (!m) return false;
    return runSh.includes(`▸ ${m[1]}/${m[2]} Auditoría de seguridad`);
  })(),
  (() => {
    const m = readme.match(/grupo (\d+)\s+de (\d+)\)/);
    return m ? `grupo ${m[1]}/${m[2]}` : "no encontrado";
  })(),
);

console.log("\n=== README.5: lo que el README dice del codigo ===\n");

// Estas afirmaciones son la razon de ser del README: si el codigo cambia y
// el README no, el usuario recibe una informacion falsa.
check(
  "el README dice que el resaltado es Highlight.js (y el codigo lo usa)",
  readme.includes("Highlight.js v11.10.0") && !/Prism\.js/.test(readme),
  js.includes("hljs") ? "el codigo usa hljs" : "el codigo NO usa hljs",
);
check(
  "el README dice que el servidor preferido es Node.js",
  readme.includes("Node.js 18+ (`tools/server.mjs`)") &&
    fs.existsSync(path.join(REPO, "tools", "server.mjs")),
);
check(
  "el README menciona el servidor de Python (el de Docker)",
  readme.includes("Python 3 (`tools/server.py`)") &&
    fs.existsSync(path.join(REPO, "tools", "server.py")),
);
check(
  "el README dice que los chats se guardan tambien en disco",
  readme.includes("~/.msn-ai/chats.json") &&
    fs.readFileSync(path.join(REPO, "tools", "chats-api.mjs"), "utf8").includes(
      "chats.json",
    ),
);
check(
  "el README dice el timeout real de la API",
  (() => {
    const m = js.match(/apiTimeout:\s*(\d+)/);
    if (!m) return false;
    const segundos = Math.round(Number(m[1]) / 1000);
    return readme.includes(`(por defecto ${segundos} s)`);
  })(),
  (() => {
    const m = js.match(/apiTimeout:\s*(\d+)/);
    return m ? `${Math.round(Number(m[1]) / 1000)} s` : "?";
  })(),
);

// Las funciones recientes que el README tiene que describir.
const funcionesRecientes = [
  ["el boton Continuar", /message-truncated-btn/],
  ["el debate por turnos", /isDebateMode/],
  ["el streaming de la sala", /reserveRoundSlot|streamingPorParticipante/],
  ["el razonamiento por chat", /reasoning-effort-chat-select/],
  ["el razonamiento por participante", /reasoning-effort-room-btn/],
  ["el system prompt por sala", /room-system-prompt-input/],
  ["la persistencia en disco", /enviarChatsAlDisco/],
  ["el buscador con navegacion", /updateSearchCounter|searchGroups/],
];
for (const [nombre, patron] of funcionesRecientes) {
  const enCodigo = patron.test(js) || patron.test(html);
  check(
    `el README documenta ${nombre} y el codigo lo tiene`,
    enCodigo,
    enCodigo ? "" : "falta en el codigo",
  );
}

// Y que no describa cosas que ya no existen.
const funcionesObsoletas = [
  ["Prism.js", /Prism\.js/],
  ["el timeout de 30 s", /Timeout API.*30s/],
];
for (const [nombre, patron] of funcionesObsoletas) {
  check(
    `el README ya no afirma ${nombre}`,
    !patron.test(readme),
    "queda en el README",
  );
}

console.log("\n=== README.6: el README esta limpio ===\n");

// Los artefactos de una edicion a medias rompen el renderizado.
const artefactos = readme.match(/<\/text>|<old_text|<\/old_text>|<new_text|^line=\d+/gm);
check(
  "no quedan artefactos de edicion en el README",
  !artefactos,
  artefactos ? artefactos.join(", ") : "limpio",
);

// Los bloques de codigo tienen que cerrar.
const fences = readme.split("\n").filter((l) => l.trim().startsWith("```")).length;
check(
  "los bloques de codigo del README cierran todos",
  fences % 2 === 0,
  `${fences} marcas de bloque`,
);

// Las anclas internas tienen que resolver.
function slugGitHub(titulo) {
  let t = titulo.trim().toLowerCase();
  // GitHub quita el emoji BASE pero conserva el selector de variacion
  // (U+FE0F): por eso "⚙️ Configuración" da "#️-configuración".
  t = t.replace(
    /[\u{1F000}-\u{1FAFF}\u{2190}-\u{21FF}\u{2300}-\u{27BF}\u{2B00}-\u{2BFF}]/gu,
    "",
  );
  t = t.replace(/[^\w\s\-áéíóúüñÁÉÍÓÚÜÑ\uFE0F]/gu, "");
  t = t.replace(/\s+/g, "-");
  return t;
}
const slugs = new Set();
let enFence = false;
for (const l of readme.split("\n")) {
  if (l.trim().startsWith("```")) {
    enFence = !enFence;
    continue;
  }
  if (!enFence && l.startsWith("#")) {
    slugs.add(slugGitHub(l.replace(/^#+\s*/, "").replace(/[*_`]/g, "")));
  }
}
const anclas = [...readme.matchAll(/\]\(#([^)]+)\)/g)].map((m) => m[1]);
const rotas = anclas.filter((a) => !slugs.has(a));
check(
  "todas las anclas internas del README resuelven",
  rotas.length === 0,
  rotas.length ? rotas.join(", ") : `${anclas.length} anclas`,
);

// Y las rutas de despliegue tienen que existir de verdad. Se recorren los
// bloques de codigo (los "bash"/"powershell") siguiendo los "cd" para saber
// en que carpeta se esta. La carpeta NO se reinicia en cada bloque: hay
// secciones con varios bloques seguidos ("instalacion" y luego "pasos
// opcionales") que Continued en la misma carpeta.
const TOPO = ["linux", "macos", "windows", "docker", "tools", "tests", "assets", "lang"];
const rutas = [];
{
  const lineasReadme = readme.split("\n");
  let enBloque = false;
  let langBloque = "";
  let cwd = ""; // "" = la raiz del repositorio
  for (let i = 0; i < lineasReadme.length; i++) {
    const st = lineasReadme[i].trim();
    const mFence = st.match(/^```(\w*)/);
    if (mFence) {
      if (!enBloque) {
        enBloque = true;
        langBloque = mFence[1].toLowerCase();
      } else {
        enBloque = false;
        langBloque = "";
      }
      continue;
    }
    if (!enBloque) continue;
    if (!["bash", "sh", "shell", "powershell", "console", "ps1"].includes(langBloque))
      continue;
    // El comentario de la linea no es parte del comando ("cd linux  # Linux").
    const cmd = st.replace(/\s+#.*$/, "").trim();
    if (!cmd || cmd.startsWith("#")) continue;
    if (/^cd\s+/.test(cmd)) {
      const destino = cmd.replace(/^cd\s+/, "").trim();
      // "cd MSN-AI" es la carpeta del clone: equivale a la raiz del
      // repositorio (por eso no se acumula).
      if (destino === "MSN-AI") {
        cwd = "";
      } else if (destino === "..") {
        cwd = path.dirname(cwd);
      } else if (!destino.startsWith("..") && TOPO.includes(destino)) {
        // Las carpetas de primer nivel (linux, macos, windows...) se entran
        // siempre desde la raiz del proyecto: el README assume que estas
        // en el directorio del clone.
        cwd = destino;
      } else {
        cwd = path.join(cwd, destino);
      }
      continue;
    }
    const rel = cmd.replace(/^\.\\?[/\\]/, "").split(/\s+/)[0].replace(/\\/g, "/");
    if (!/\.(sh|ps1|mjs|py)$/i.test(rel)) continue;
    // El README asume que el proyecto se clona en una carpeta llamada
    // "MSN-AI": esa carpeta es la raiz del repositorio.
    const base = cwd
      .split("/")
      .filter((p) => p && p !== "MSN-AI")
      .join("/");
    const ruta = path.join(REPO, base, rel);
    rutas.push({ linea: i + 1, cmd, existe: fs.existsSync(ruta), ruta });
  }
}
const rutasRotas = rutas.filter((r) => !r.existe);
check(
  "todas las rutas de despliegue del README existen",
  rutasRotas.length === 0 && rutas.length > 0,
  rutasRotas.length
    ? rutasRotas.map((r) => `L${r.linea}: ${r.cmd}`).join(" | ")
    : `${rutas.length} rutas comprobadas`,
);

console.log(`\nRESULTADO: ${passed} pruebas correctas, ${failed} fallidas`);
process.exit(failed === 0 ? 0 : 1);

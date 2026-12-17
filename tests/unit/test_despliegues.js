/**
 * Auditoría de los despliegues (Docker, Linux, Windows, macOS).
 *
 * Comprueba las invariantes que se rompieron en la revisión de despliegues:
 *   - Una sola versión: el fichero VERSION es la fuente de verdad y ningún
 *     lanzador lleva su propia versión escrita a mano.
 *   - Docker: tmp_msn/ (77 MB de instaladores de Microsoft) no entra en la
 *     imagen, y /app es escribible por el usuario msnai (si no,
 *     host-info.json nunca se genera y la planificación de RAM se degrada en
 *     silencio).
 *   - Todo lanzador tiene alternativa a Python (Node.js) para servir la app.
 *   - host_info.sh no depende de Python para escribir su salida.
 *   - Los lanzadores resuelven su propia ruta (funcionan desde cualquier
 *     directorio).
 *
 * Ejecutar con: node tests/unit/test_despliegues.js
 */
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const REPO = path.join(__dirname, "..", "..");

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

function read(rel) {
  return fs.readFileSync(path.join(REPO, rel), "utf8");
}
function exists(rel) {
  return fs.existsSync(path.join(REPO, rel));
}

// Los lanzadores por sistema operativo y los universales.
const LANZADORES_SHELL = [
  "start.sh",
  "start-docker.sh",
  "linux/start-msnai.sh",
  "linux/start-msnai-docker.sh",
  "linux/configure-api-key.sh",
  "linux/docker-start-debug.sh",
  "linux/test-msnai.sh",
  "macos/start-msnai-mac.sh",
  "macos/start-msnai-docker-mac.sh",
  "macos/configure-api-key.sh",
  "macos/docker-start-debug-mac.sh",
  "docker/docker-entrypoint.sh",
];

const LANZADORES_PS = [
  "start.ps1",
  "start-docker.ps1",
  "windows/start-msnai.ps1",
  "windows/start-msnai-docker.ps1",
  "windows/configure-api-key.ps1",
  "windows/docker-start-debug.ps1",
];

console.log("\n=== A: una sola versión (fichero VERSION) ===\n");
{
  check("existe el fichero VERSION", exists("VERSION"));
  const v = read("VERSION").trim();
  check("VERSION no está vacío", v.length > 0, v);
  check(
    "VERSION sigue el formato semántico (X.Y.Z)",
    /^\d+\.\d+\.\d+$/.test(v),
    v,
  );

  // Ningún lanzador debe llevar su propia versión escrita a mano.
  const patrones = [
    /v\d+\.\d+\.\d+/g,
    /MSN_AI_VERSION=\d+\.\d+\.\d+/g,
    /version:\s*"\d+\.\d+\.\d+"/g,
    /VERSION=\d+\.\d+\.\d+/g,
    // E84: la version de RESERVA (la que se usa cuando no se puede leer el
    // fichero VERSION) tambien es una version escrita a mano. Las formas con
    // comillas se colaban: `MSN_AI_VERSION="3.1.1"` (sh) y
    // `$MSN_AI_VERSION = "3.1.1"` (PowerShell) no los cubria ningun patron.
    // Con 18 lanzadores, una version que se queda atrasada se ve durante
    // meses (la v3.1.1 seguia puesta con la v3.1.2 ya publicada).
    /MSN_AI_VERSION\s*=\s*"?\d+\.\d+\.\d+/g,
    /\$\s*MSN_AI_VERSION\s*=\s*"?\d+\.\d+\.\d+/g,
  ];
  const ofensores = [];
  for (const f of [...LANZADORES_SHELL, ...LANZADORES_PS]) {
    if (!exists(f)) continue;
    const src = read(f);
    for (const re of patrones) {
      const hits = src.match(re);
      if (hits) {
        // Se permite "3.1.1" SOLO como valor por defecto coherente con VERSION.
        const otros = hits.filter((h) => !h.includes(v));
        if (otros.length) ofensores.push(`${f}: ${otros.join(", ")}`);
      }
    }
  }
  check(
    "ningún lanzador lleva su propia versión escrita a mano",
    ofensores.length === 0,
    ofensores.join(" | "),
  );

  // E85: la comprobacion de salud del servidor pide la PAGINA DE LA APP, no
  // la raiz.
  //
  // Los dos servidores del proyecto responden 404 en "/" a proposito (por
  // seguridad no se sirve el proyecto entero; el de Node convierte "/" en
  // "/index.html", que no existe). Con la raiz, la comprobacion fallaba
  // SIEMPRE: el lanzador decia "El servidor puede no estar respondiendo
  // correctamente" y volcaba por pantalla el HTML de la pagina de error (con
  // su CSS), aunque el servidor estuviese perfecto.
  //
  // Medido el 16/12/2026 en el informe de la QA (Windows).
  const raizEnLosLanzadores = [];
  for (const f of [...LANZADORES_SHELL, ...LANZADORES_PS]) {
    if (!exists(f)) continue;
    const src = read(f);
    // La COMPROBACION DE SALUD pide la raiz (la variable que se usa para
    // la peticion). La URL base del servidor ("$script:ServerUrl = ...") si
    // es correcta: la app se sirve en "$ServerUrl/msn-ai.html".
    if (/\$testUrl\s*=\s*["'`]https?:\/\/localhost:[^"'`\/\s]*["'`]/i.test(src)) {
      raizEnLosLanzadores.push(f);
    }
    if (/curl[^\n]*\shttp:\/\/localhost:[0-9]+(["'`\s]|$)/i.test(src)) {
      raizEnLosLanzadores.push(f);
    }
  }
  check(
    "ningún lanzador comprueba la salud del servidor en la raiz (da 404)",
    raizEnLosLanzadores.length === 0,
    raizEnLosLanzadores.join(", "),
  );

  // Y todos deben LEER el fichero VERSION.
  const sinLeer = [];
  for (const f of [...LANZADORES_SHELL, ...LANZADORES_PS]) {
    if (!exists(f)) continue;
    const src = read(f);
    const lee =
      src.includes("VERSION") &&
      (src.includes('cat "$PROJECT_ROOT/VERSION"') ||
        src.includes('cat "$SCRIPT_DIR/VERSION"') ||
        src.includes('head -1 /app/VERSION') ||
        src.includes('Join-Path $ProjectRoot "VERSION"') ||
        src.includes('Join-Path $PSScriptRoot "VERSION"'));
    if (!lee) sinLeer.push(f);
  }
  check(
    "todos los lanzadores leen la versión del fichero VERSION",
    sinLeer.length === 0,
    sinLeer.join(", "),
  );
}

console.log("\n=== B: Docker ===\n");
{
  const dockerignore = read(".dockerignore");
  check(
    "tmp_msn/ está excluido de la imagen",
    /^tmp_msn\/$/m.test(dockerignore),
  );
  check(
    "el material de ingeniería inversa (_rea/) también",
    /^_rea\/$/m.test(dockerignore),
  );
  // E58: la carpeta vendor/ (las librerias del proyecto, para que la app
  // funcione sin internet) tiene que entrar en la imagen, INCLUDINGO los
  // datos .gz del OCR (el .dockerignore los excluia).
  check(
    "los datos .gz del OCR entran en la imagen",
    /!vendor\/\*\*\/\*\.gz/.test(dockerignore),
  );
  check(
    "y existe la herramienta que lo comprueba",
    exists("tests/tools/verificar_dockerignore.py"),
  );

  const dockerfile = read("docker/Dockerfile");
  check(
    "/app es escribible por el usuario de la app",
    /chown\s+msnai:msnai\s+\/app/.test(dockerfile),
  );
  check(
    "y se hace ANTES de cambiar de usuario",
    dockerfile.indexOf("chown msnai:msnai /app") <
      dockerfile.lastIndexOf("USER msnai"),
  );
  check(
    "la imagen ya no instala http-server de npm",
    !dockerfile.includes("npm install -g http-server"),
  );
  check(
    "ni descarga el instalador de Node de nodesource",
    !dockerfile.includes("deb.nodesource.com"),
  );

  const compose = read("docker/docker-compose.yml");
  check(
    "el límite de memoria de Ollama es configurable",
    compose.includes("OLLAMA_MEMORY_LIMIT"),
  );
  check(
    "el compose toma la versión del fichero VERSION",
    compose.includes("MSN_AI_VERSION:-3.1.1") ||
      compose.includes("MSN_AI_VERSION=${MSN_AI_VERSION"),
  );

  const entry = read("docker/docker-entrypoint.sh");
  check(
    "el entrypoint usa el servidor Node del proyecto como alternativa",
    entry.includes("tools/server.mjs"),
  );
  check(
    "y ya no depende del paquete http-server de npm",
    !entry.includes("http-server -p"),
  );
  // El detector de RAM lee el limite del compose: con una variable de
  // entorno en el valor, el patron tiene que quedarse con el grupo
  // numero+unidad, no con todas las letras sueltas.
  check(
    "el extractor del límite de memoria maneja las variables de entorno",
    entry.includes("[0-9]+[KMGTkmgt]?[bB]?"),
  );
}

console.log("\n=== C: los lanzadores no dependen de Python ===\n");
{
  // Los lanzadores que sirven la app necesitan una alternativa sin Python.
  const conServidor = [
    "macos/start-msnai-mac.sh",
    "linux/start-msnai.sh",
    "windows/start-msnai.ps1",
    "docker/docker-entrypoint.sh",
  ];
  for (const f of conServidor) {
    const src = read(f);
    check(
      `${f} tiene alternativa con Node.js`,
      src.includes("tools/server.mjs") || src.includes("tools\\server.mjs"),
    );
  }

  // Y ninguno debe "instalar" Python a la fuerza (descarga de red).
  // Solo se miran las lineas que EJECUTAN el comando: los comentarios que
  // explican lo que se elimino y los mensajes de ayuda son legitimos.
  function lineasQueEjecutan(src, patron) {
    return src
      .split("\n")
      .filter((l) => {
        const t = l.trim();
        if (t.startsWith("#")) return false;
        if (t.startsWith("echo ") || t.startsWith("Write-Host ")) return false;
        return patron.test(l);
      });
  }

  const macos = read("macos/start-msnai-mac.sh");
  check(
    "macOS no instala Python con Homebrew en tiempo de arranque",
    lineasQueEjecutan(macos, /brew install python3/).length === 0,
  );
  const linux = read("linux/start-msnai.sh");
  check(
    "Linux no usa npx http-server (descarga un paquete de npm)",
    lineasQueEjecutan(linux, /npx http-server/).length === 0,
  );

  // El servidor Node no debe tener dependencias externas.
  check("existe el servidor Node del proyecto", exists("tools/server.mjs"));
  const server = read("tools/server.mjs");
  check(
    "el servidor Node solo usa módulos nativos de Node",
    !server.includes("require('http-server'") &&
      !server.includes('from "http-server"') &&
      !server.includes("node_modules"),
  );
  check(
    "el servidor Node protege contra path traversal",
    server.includes("path traversal") || server.includes("target.startsWith"),
  );
}

console.log("\n=== D: host_info.sh ===\n");
{
  const h = read("host_info.sh");
  check(
    "no exige Python para escribir el fichero",
    h.includes('node -e "JSON.parse') &&
      h.includes("Sin Python ni Node no se puede VALIDAR"),
  );

  // E85: el informe de entorno tiene que decir si OLLAMA va a usar la GPU.
  //
  // Medido el 16/12/2026 en el informe de la QA (Windows): el equipo tenia
  // una Intel Arc 140T (4 GB de VRAM) y el informe no decia nada de como
  // se usaria. En Windows, Ollama SOLO acelera con NVIDIA (CUDA) o AMD
  // (ROCm): con Intel, todos los modelos locales van por CPU y tardan
  // muchisimo mas (la respuesta de qwen3.5:0.8b se corto a media linea
  // por el tiempo de espera).
  const informes = ["tools/informe_entorno.sh", "tools/informe_entorno.ps1"];
  const sinAceleracion = [];
  const sinIntel = [];
  const sinReintentos = [];
  for (const f of informes) {
    if (!exists(f)) continue;
    const src = read(f);
    if (!src.includes("Aceleracion de Ollama")) sinAceleracion.push(f);
    if (!/Intel/.test(src)) sinIntel.push(f);
    if (!/intento/i.test(src)) sinReintentos.push(f);
  }
  check(
    "el informe de entorno dice si Ollama va a usar la GPU",
    sinAceleracion.length === 0,
    sinAceleracion.join(", "),
  );
  check(
    "y avisa de que con una GPU INTEL los modelos van por CPU",
    sinIntel.length === 0,
    sinIntel.join(", "),
  );
  check(
    "el informe reintenta la comprobacion de Ollama (no basta un instante)",
    sinReintentos.length === 0,
    sinReintentos.join(", "),
  );
  check(
    "escapa los valores al serializar el JSON",
    h.includes("json_escape"),
  );
  check(
    "y lo usa en la URL de Ollama",
    h.includes('"ollama_server": "$(json_escape "$OLLAMA_URL_PUBLICADA")"'),
  );
  check(
    "la URL publicada por defecto es la URL real del servidor",
    h.includes('OLLAMA_URL_PUBLICADA="${3:-$OLLAMA_URL}"'),
  );
  check(
    "detecta el límite de memoria del cgroup (Docker)",
    h.includes("memory.max") && h.includes("memory.limit_in_bytes"),
  );
  check(
    "acepta un override explícito de RAM",
    h.includes("HOST_INFO_TOTAL_RAM"),
  );
}

console.log("\n=== E: los lanzadores funcionan desde cualquier directorio ===\n");
{
  // start.sh usaba rutas relativas: fallaba si se ejecutaba desde otro sitio.
  const start = read("start.sh");
  check(
    "start.sh resuelve su propia ruta",
    start.includes('SCRIPT_DIR="$(cd "$(dirname "$0")"'),
  );
  check(
    "y usa rutas absolutas al delegar",
    start.includes('"$SCRIPT_DIR/linux/start-msnai.sh"'),
  );
  check(
    "start-docker.sh también",
    read("start-docker.sh").includes('SCRIPT_DIR="$(cd "$(dirname "$0")"'),
  );
}

console.log("\n=== F: sintaxis de los scripts ===\n");
{
  let conError = [];
  for (const f of LANZADORES_SHELL) {
    if (!exists(f)) continue;
    try {
      execFileSync("bash", ["-n", path.join(REPO, f)], { stdio: "pipe" });
    } catch (e) {
      conError.push(f);
    }
  }
  check(
    "todos los scripts Shell parsean sin errores",
    conError.length === 0,
    conError.join(", "),
  );

  // El JSON de traducciones debe seguir siendo válido.
  const langDir = path.join(REPO, "lang");
  let jsonMal = [];
  for (const f of fs.readdirSync(langDir).filter((x) => x.endsWith(".json"))) {
    try {
      JSON.parse(fs.readFileSync(path.join(langDir, f), "utf8"));
    } catch {
      jsonMal.push(f);
    }
  }
  check(
    "los 22 ficheros de idioma son JSON válido",
    jsonMal.length === 0,
    jsonMal.join(", "),
  );
}

console.log("\n=== G: el YAML del compose es válido ===\n");
{
  const compose = read("docker/docker-compose.yml");
  // Validación básica: los servicios clave existen y están bien indentados.
  check("el compose define el servicio msn-ai", /^\s{2}msn-ai:/m.test(compose));
  check("el compose define el servicio ollama", /^\s{2}ollama:/m.test(compose));
  check(
    "el servicio ollama tiene su límite de memoria",
    /ollama:[\s\S]*?limits:\s*\n\s*memory:/m.test(compose),
  );
  // La sintaxis YAML se comprueba con Python si está disponible.
  try {
    execFileSync(
      "python3",
      [
        "-c",
        "import yaml,sys; yaml.safe_load(open(sys.argv[1]))",
        path.join(REPO, "docker/docker-compose.yml"),
      ],
      { stdio: "pipe" },
    );
    check("el compose es YAML válido", true);
  } catch (e) {
    // Si PyYAML no está instalado, no se puede validar: no se cuenta como fallo.
    const sinYaml =
      e.stderr && e.stderr.toString().includes("No module named 'yaml'");
    check(
      "el compose es YAML válido",
      sinYaml ? true : false,
      sinYaml ? "PyYAML no disponible: omitido" : "YAML inválido",
    );
  }
}

console.log("\n=== H: los scripts de Windows son seguros en consola ===\n");
{
  const psFiles = fs
    .readdirSync(path.join(REPO, "windows"))
    .filter((f) => f.endsWith(".ps1"))
    .map((f) => "windows/" + f)
    .concat(["start.ps1", "start-docker.ps1"]);

  // Caracteres que la consola de Windows heredada (CP437/CP850) no puede
  // representar: salen como caracteres rotos. Los emojis (U+2705, U+26A0...)
  // y los trazos de caja pesados (U+2501) estan entre ellos.
  const simbolosProhibidos = [
    ["\u2501", "trazo de caja pesado"],
    ["\u25B6", "triangulo negro"],
    ["\u2705", "emoji check"],
    ["\u26A0", "emoji aviso"],
    ["\uFE0F", "selector de variacion"],
    ["\u2014", "raya"],
    ["\u2192", "flecha"],
  ];

  const conSimbolos = [];
  for (const f of psFiles) {
    const src = read(f);
    for (const [ch, nombre] of simbolosProhibidos) {
      if (src.includes(ch)) conSimbolos.push(`${f}: ${nombre}`);
    }
  }
  check(
    "ningun script de Windows usa emojis ni simbolos que la consola legacy no dibuja",
    conSimbolos.length === 0,
    conSimbolos.join(", "),
  );

  // Encoding: Windows PowerShell 5.1 lee un .ps1 SIN BOM como ANSI (CP1252),
  // y los acentos y simbolos se convierten en caracteres rotos. El BOM es
  // lo que garantiza que se lean como UTF-8.
  const sinBOM = [];
  for (const f of psFiles) {
    const buf = fs.readFileSync(path.join(REPO, f));
    if (!(buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf)) {
      sinBOM.push(f);
    }
  }
  check(
    "todos los .ps1 tienen BOM (PowerShell 5.1 los leeria como ANSI sin el)",
    sinBOM.length === 0,
    sinBOM.join(", "),
  );

  // Estructura basica: llaves balanceadas y sin comillas sin cerrar.
  const malFormados = [];
  for (const f of psFiles) {
    const src = read(f);
    const abiertas = (src.match(/\{/g) || []).length;
    const cerradas = (src.match(/\}/g) || []).length;
    if (abiertas !== cerradas) {
      malFormados.push(`${f} (llaves: ${abiertas} vs ${cerradas})`);
    }
  }
  check(
    "las llaves de los .ps1 estan balanceadas",
    malFormados.length === 0,
    malFormados.join(", "),
  );
}

console.log("\n=== I: herramientas Python (tests/tools) ===\n");
{
  const toolsDir = path.join(REPO, "tests/tools");
  const pyFiles = fs.readdirSync(toolsDir).filter((f) => f.endsWith(".py"));

  check("hay scripts Python en tests/tools/", pyFiles.length > 0, `${pyFiles.length}`);

  // Orden de imports (regla I001 de ruff / isort): dentro del bloque de la
  // biblioteca estandar, "import X" va en orden alfabetico; los "from X
  // import" tambien, y en su propio grupo.
  const sinOrdenar = [];
  for (const f of pyFiles) {
    const src = fs.readFileSync(path.join(toolsDir, f), "utf8");
    const lineas = src.split("\n");
    const rectas = lineas
      .filter((l) => /^import \w/.test(l))
      .map((l) => l.replace(/^import /, "").trim());
    const desde = lineas
      .filter((l) => /^from \w/.test(l))
      .map((l) => l.replace(/^from /, "").replace(/ import .*/, "").trim());
    for (const [tipo, bloque] of [
      ["import", rectas],
      ["from", desde],
    ]) {
      const ordenado = [...bloque].sort();
      if (JSON.stringify(bloque) !== JSON.stringify(ordenado)) {
        sinOrdenar.push(`${f} (${tipo}): ${bloque.join(", ")}`);
      }
    }
  }
  check(
    "los imports estan ordenados (isort)",
    sinOrdenar.length === 0,
    sinOrdenar.join(" | "),
  );

  // Imports duplicados (regla F811 de ruff: "redefinition of unused ...").
  //
  // El 26/11/2026 `medir_razonamiento_off.py` tenia "import functools" DOS
  // veces: el editor (Zed) lo marcaba y ruff lo bloqueaba (F811 + I001).
  const duplicados = [];
  for (const f of pyFiles) {
    const src = fs.readFileSync(path.join(toolsDir, f), "utf8");
    const vistos = new Set();
    for (const linea of src.split("\n")) {
      const m = /^import\s+([\w.]+)/.exec(linea);
      if (!m) continue;
      if (vistos.has(m[1])) duplicados.push(`${f}: ${m[1]}`);
      vistos.add(m[1]);
    }
  }
  check(
    "no hay imports duplicados",
    duplicados.length === 0,
    duplicados.join(" | "),
  );

  // Con shebang debe ser ejecutable.
  //
  // OJO: el parentesis alrededor del AND es obligatorio. Sin el,
  // "!mode & 0o111" se evalua como "(!mode) & 0o111" (el ! binds mas que
  // el &), que siempre da 0: la comprobacion NUNCA detectaba un script sin
  // permiso de ejecucion (por eso EXE001 de ruff se colaba sin que la
  // bateria lo viera).
  const sinPermiso = [];
  for (const f of pyFiles) {
    const ruta = path.join(toolsDir, f);
    const src = fs.readFileSync(ruta, "utf8");
    if (src.startsWith("#!") && !(fs.statSync(ruta).mode & 0o111)) {
      sinPermiso.push(f);
    }
  }
  check(
    "los scripts con shebang son ejecutables",
    sinPermiso.length === 0,
    sinPermiso.join(", "),
  );

  // UP015 de ruff: "Unnecessary mode argument". El modo "r" es el de por
  // defecto, asi que sobra: `open(ruta, "r", ...)` -> `open(ruta, ...)`.
  //
  // El 27/11/2026 Zed avisaba de esto en dos de los scripts de analisis de
  // los registros del usuario.
  const modoInnecesario = [];
  for (const f of pyFiles) {
    const src = fs.readFileSync(path.join(toolsDir, f), "utf8");
    const lineas = src.split("\n");
    lineas.forEach((linea, i) => {
      if (/\bopen\s*\(/.test(linea) && /,\s*["']r["']\s*,/.test(linea)) {
        modoInnecesario.push(`${f}:${i + 1}`);
      }
    });
  }
  check(
    "el modo 'r' no se pasa a open() (UP015)",
    modoInnecesario.length === 0,
    modoInnecesario.join(", "),
  );

  // E741 de ruff: "Ambiguous variable name". Los nombres `l`, `O` e `I` se
  // confunden con el 1 y con la I mayuscula.
  const nombreAmbiguo = [];
  for (const f of pyFiles) {
    const src = fs.readFileSync(path.join(toolsDir, f), "utf8");
    src.split("\n").forEach((linea, i) => {
      const limpia = linea.replace(/#.*$/, "");
      if (/^\s*#/.test(linea)) return;
      // `l = ...`, `l := ...` y `for l in ...`
      const asignacion = /(?:^|[^\w.])([lOI])\s*(?::=|=(?!=))/.test(limpia);
      const forDe = /\bfor\s+([lOI])\s+in\s/.test(limpia);
      if (asignacion || forDe) {
        nombreAmbiguo.push(`${f}:${i + 1}`);
      }
    });
  }
  check(
    "no hay nombres de variable ambiguos (E741)",
    nombreAmbiguo.length === 0,
    nombreAmbiguo.join(", "),
  );

  // Configuracion de ruff: sin ella, cada editor aplica reglas distintas.
  check("existe pyproject.toml con la configuracion de ruff", exists("pyproject.toml"));
  if (exists("pyproject.toml")) {
    const cfg = read("pyproject.toml");
    check("la configuracion incluye la regla de orden de imports (I)", cfg.includes('"I"'));
    check("y es la de ruff", cfg.includes("[tool.ruff"));
  }

  // Los ficheros con JSON manipulado deben dejar JSON valido.
  let jsonMal = [];
  const langDir = path.join(REPO, "lang");
  for (const f of fs.readdirSync(langDir).filter((x) => x.endsWith(".json"))) {
    try {
      JSON.parse(fs.readFileSync(path.join(langDir, f), "utf8"));
    } catch {
      jsonMal.push(f);
    }
  }
  check("los ficheros de idioma son JSON valido", jsonMal.length === 0, jsonMal.join(", "));
}

console.log("\n=== J: deteccion de arquitectura del host ===\n");
{
  const h = read("host_info.sh");
  check(
    "host_info.sh publica la arquitectura del host",
    h.includes('"arch": "$(uname -m)"'),
  );
  const win = read("windows/host_info.ps1");
  check(
    "y el script de Windows tambien",
    win.includes("arch"),
  );
  const app = read("msn-ai.js");
  check(
    "la app distingue el Mac con chip Intel (Ollama no usa GPU ahi)",
    app.includes("esMacIntel") && app.includes("Apple Silicon"),
  );
}

console.log(`\nRESULTADO: ${passed} pruebas correctas, ${failed} fallidas\n`);
process.exit(failed > 0 ? 1 : 0);

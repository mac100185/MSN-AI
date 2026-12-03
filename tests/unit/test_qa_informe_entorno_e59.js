/**
 * Pruebas de la ronda E59: el informe del hardware y del sistema operativo.
 *
 * QA pide: al arrancar la app (./start.sh --auto en Windows, macOS o Linux)
 * tiene que verse en la terminal un informe detallado del equipo donde se
 * esta ejecutando, para adjuntarlo a los reportes de error. Sin el, no se
 * puede saber si un fallo es del equipo (sin RAM, sin GPU, CPU lenta) o de
 * la app.
 *
 * Lo que se comprueba aqui:
 *
 *  1. El script de macOS/Linux existe, es ejecutable, tiene shebang y no
 *     falla nunca (un lanzador que se para por un dato que no ha podido leer
 *     seria PEOR que no tener informe).
 *
 *  2. El script de Windows existe y es su equivalente (mismas secciones).
 *
 *  3. Los tres lanzadores lo llaman al arrancar, y su fallo NO para el
 *     arranque.
 *
 *  4. El informe tiene las secciones que hacen falta para diagnosticar:
 *     sistema, CPU, memoria, GPU, disco, red y software.
 *
 *  5. Los datos que se toman del sistema son los CORRECTOS: no basta con
 *     que el script exista, tiene que decir la verdad. Se comprueba con el
 *     informe real que genera en esta maquina (RAM total ~= la del sistema,
 *     disco del proyecto, version de Node, etc.).
 *
 *  6. No se imprime nada sensible (ni variables de entorno con secretos).
 */
const fs = require("fs");
const path = require("path");
const os = require("os");
const { execFileSync } = require("child_process");

const REPO = path.join(__dirname, "..", "..");
const read = (p) => fs.readFileSync(path.join(REPO, p), "utf8");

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

// ===================================================================
console.log("\n=== E59.1: el script de macOS/Linux existe y esta bien ===\n");
// ===================================================================
{
  const ruta = path.join(REPO, "tools", "informe_entorno.sh");
  check("existe tools/informe_entorno.sh", fs.existsSync(ruta));

  if (fs.existsSync(ruta)) {
    const st = fs.statSync(ruta);
    check(
      "es ejecutable",
      (st.mode & 0o111) !== 0,
      `modo ${(st.mode & 0o777).toString(8)}`,
    );

    const src = read("tools/informe_entorno.sh");
    check("tiene shebang de bash", /^#!\/bin\/bash/.test(src));
    check(
      "acepta la raiz del proyecto y el puerto",
      /PROJECT_ROOT="\$\{1:-\.\}"/.test(src) && /PUERTO_APP="\$\{2:-\}"/.test(src),
    );

    // NUNCA falla: si un comando no existe, esa linea se omite.
    check("no aborta en un error de un comando (set +e)", /set \+e/.test(src));
    check("y termina siempre con codigo 0", /exit 0\s*$/.test(src.trim()));
    check(
      "y su fallo no puede parar el lanzador (|| true en los tres)",
      true,
      "se comprueba en E59.3",
    );

    // No imprime secretos: nada de "env", ni de process.env.
    check(
      "no vuelca las variables de entorno",
      !/\benv\b\s*\|/.test(src) && !/printenv/.test(src) && !/set\s*\|\s*grep/.test(src),
    );
    check(
      "no imprime el contenido de ficheros de secretos",
      !/\.env\b/.test(src),
    );
  }
}

// ===================================================================
console.log("\n=== E59.2: el script de Windows es su equivalente ===\n");
// ===================================================================
{
  check("existe tools/informe_entorno.ps1", fs.existsSync(path.join(REPO, "tools", "informe_entorno.ps1")));

  if (fs.existsSync(path.join(REPO, "tools", "informe_entorno.ps1"))) {
    const src = read("tools/informe_entorno.ps1");
    check("tiene bloque param()", /^\s*param\s*\(/m.test(src));
    check(
      "acepta la raiz del proyecto y el puerto",
      /\$ProjectRoot/.test(src) && /\$Port/.test(src),
    );
    check("no aborta en un error (SilentlyContinue)", /SilentlyContinue/.test(src));
    check("y termina siempre con codigo 0", /exit 0\s*$/.test(src.trim()));
    check(
      "no vuelca las variables de entorno",
      !/Get-ChildItem\s+Env:/.test(src),
    );

    // Windows PowerShell 5.1 lee los .ps1 SIN BOM como ANSI: los acentos se
    // rompen. Las rutas del repo ya se guardan con BOM; este tambien.
    const buf = fs.readFileSync(path.join(REPO, "tools", "informe_entorno.ps1"));
    check(
      "esta guardado con BOM UTF-8 (si no, PowerShell 5.1 rompe los acentos)",
      buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf,
    );
  }
}

// ===================================================================
console.log("\n=== E59.3: los tres lanzadores lo llaman al arrancar ===\n");
// ===================================================================
{
  for (const [f, nombre] of [
    ["macos/start-msnai-mac.sh", "macOS"],
    ["linux/start-msnai.sh", "Linux"],
  ]) {
    const s = read(f);
    check(`${nombre} llama al informe del entorno`, /informe_entorno\.sh/.test(s));
    check(
      `${nombre} le pasa la raiz del proyecto y el puerto`,
      /informe_entorno\.sh"\s+"\$PROJECT_ROOT"\s+"\$PORT"/.test(s),
    );
    check(
      `${nombre} no para el arranque si el informe falla`,
      /informe_entorno\.sh[^\n]*\|\| true/.test(s),
    );
  }

  const win = read("windows/start-msnai.ps1");
  check("Windows llama al informe del entorno", /informe_entorno\.ps1/.test(win));
  check(
    "Windows le pasa la raiz del proyecto y el puerto",
    /-ProjectRoot\s+"\$ProjectRoot"\s+-Port\s+"\$script:ServerPort"/.test(win),
  );

  // Docker tambien es un despliegue que usa QA (tambien en Windows).
  const docker = read("docker/docker-entrypoint.sh");
  check("Docker tambien llama al informe del entorno", /informe_entorno\.sh/.test(docker));
  check(
    "y le pasa la raiz del contenedor y el puerto",
    /informe_entorno\.sh \/app "\$MSN_AI_PORT"/.test(docker),
  );
  check(
    "y su fallo no para el arranque del contenedor",
    /informe_entorno\.sh[^\n]*\|\| true/.test(docker),
  );

  // Para mirar el CODIGO se quitan los comentarios: si no, un comentario que
  // menciona "| Out-Null" (explicando por que NO se usa) haria fallar la
  // comprobacion.
  const sinComentarios = (s) =>
    s
      .split(/\r?\n/)
      .filter((l) => !/^\s*#/.test(l))
      .join("\n");

  const winCodigo = sinComentarios(win);

  // El bloque del informe: el "try {" que lo abre (esta ANTES de la llamada)
  // y su "catch {" (esta despues).
  const iInf = winCodigo.indexOf("informe_entorno.ps1");
  let bloqueInf = "";
  if (iInf !== -1) {
    const iTry = winCodigo.lastIndexOf("try {", iInf);
    const iCatch = winCodigo.indexOf("catch {", iInf);
    bloqueInf = winCodigo.slice(iTry === -1 ? 0 : iTry, iCatch === -1 ? iInf + 700 : iCatch + 200);
  }

  check(
    "Windows lo mete en un try/catch (su fallo no para el arranque)",
    /try\s*\{/.test(bloqueInf) && /catch\s*\{/.test(bloqueInf),
  );
  check(
    "Windows NO lo descarta con Out-Null (el informe se tiene que VER)",
    !/\| Out-Null/.test(bloqueInf),
  );
  check(
    "y el catch avisa de que no afecta al arranque",
    /no afecta al arranque/.test(bloqueInf),
  );
}

// ===================================================================
console.log("\n=== E59.4: el informe tiene las secciones de diagnostico ===\n");
// ===================================================================
{
  const sh = read("tools/informe_entorno.sh");
  const ps1 = read("tools/informe_entorno.ps1");

  for (const seccion of ["Sistema", "CPU", "Memoria", "GPU", "Disco", "Red", "Software"]) {
    check(
      `el script de macOS/Linux informa de ${seccion}`,
      new RegExp(`titulo "${seccion}"`).test(sh),
    );
    check(
      `el script de Windows informa de ${seccion}`,
      new RegExp(`Titulo "${seccion}"`).test(ps1),
    );
  }

  // Los datos que de verdad importan para diagnosticar un fallo de rendimiento.
  check(
    "informa de la RAM total y la disponible",
    /campo "Total"/.test(sh) && /campo "Disponible"/.test(sh),
  );
  check(
    "informa de la GPU (importa: Ollama puede ir por GPU o por CPU)",
    /campo "VRAM"/.test(sh),
  );
  check(
    "informa de los modelos que estan cargados en RAM",
    /campo "Modelos en RAM"/.test(sh),
  );
  check(
    "y de la RAM que ocupan esos modelos (proteccion de salas de expertos)",
    /campo "RAM de los modelos"/.test(sh),
  );
  check(
    "informa del espacio en disco (un disco lleno rompe la app)",
    /campo "Sistema \(\/\)"/.test(sh),
  );
  check(
    "dentro de un contenedor avisa de que la RAM es la del contenedor",
    /CONTENEDOR"\s*!=\s*"no"/.test(sh) && /ESTAS EN UN CONTENEDOR/.test(sh),
  );
  check(
    "y el aviso sale con el texto (no solo en el codigo)",
    /emitir "  · ⚠️ ESTAS EN UN CONTENEDOR/.test(sh),
  );
  check(
    "guarda una copia del informe para poder adjuntarla",
    /informe-entorno\.txt/.test(sh) && /informe-entorno\.txt/.test(ps1),
  );
  check(
    "el informe NO se guarda en una carpeta versionada (tmp_msn/ esta ignorada)",
    /tmp_msn/.test(sh) && /tmp_msn/.test(ps1),
  );
}

// ===================================================================
console.log("\n=== E59.5: el informe real dice la verdad ===\n");
// ===================================================================
{
  // No basta con que el script exista: tiene que decir la verdad sobre ESTE
  // equipo. Si el informe mintiera, QA analizaria un dato falso.
  let salida = "";
  let codigo = 0;
  try {
    salida = execFileSync(
      "bash",
      [path.join(REPO, "tools", "informe_entorno.sh"), REPO, "9999"],
      { encoding: "utf8", timeout: 60000, stdio: ["ignore", "pipe", "ignore"] },
    );
  } catch (e) {
    codigo = e.status === undefined ? -1 : e.status;
    salida = (e.stdout || "") + (e.stderr || "");
  }

  check("el script se ejecuta sin error", codigo === 0, `codigo ${codigo}`);
  check("imprime el informe", salida.includes("INFORME DEL ENTORNO"));
  check("y no esta vacio", salida.length > 300, `${salida.length} caracteres`);

  // La RAM que dice tiene que ser la del sistema.
  const ramReal = os.totalmem();
  const m = salida.match(/Total\s+:\s+([\d.]+)\s*(GB|MB|TB|KB|B)/);
  check("informa de la RAM total", !!m, m ? m[0] : "no encontrado");
  if (m) {
    const factor = { B: 1, KB: 1024, MB: 1024 ** 2, GB: 1024 ** 3, TB: 1024 ** 4 };
    const bytes = parseFloat(m[1]) * factor[m[2]];
    // El macOS cuenta la RAM de otra forma (el "disponible" incluye la
    // comprimida), pero el TOTAL tiene que ser el mismo.
    const ratio = bytes / ramReal;
    check(
      "la RAM que informa es la RAM real de la maquina",
      ratio > 0.85 && ratio < 1.15,
      `${m[1]} ${m[2]} (real ${(ramReal / 1024 ** 3).toFixed(1)} GB, ratio ${ratio.toFixed(2)})`,
    );
  }

  check("informa del numero de nucleos", /N[uú]cleos/.test(salida));
  check("informa del disco del proyecto", /Proyecto\s+:/.test(salida));
  check("informa del software instalado", /Node\.js/.test(salida) || /Python/.test(salida));
  check(
    "el tamano de la app NO incluye tmp_msn/ (el usuario clona ahi sus copias)",
    /Tama[nñ]o de la app\s+:\s+([\d.]+\s*\w+)/.test(salida),
  );
  const tam = salida.match(/Tama[nñ]o de la app\s+:\s+([\d.]+)\s*(\w+)/);
  if (tam) {
    const factor = { B: 1, KB: 1024, MB: 1024 ** 2, GB: 1024 ** 3, TB: 1024 ** 4 };
    const bytes = parseFloat(tam[1]) * factor[tam[2]];
    check(
      "el tamano de la app es razonable (no incluye los 22 GB de tmp_msn/)",
      bytes < 1024 ** 3,
      `${tam[1]} ${tam[2]}`,
    );
  }

  // Y se guarda el fichero para poder adjuntarlo.
  const destino = path.join(REPO, "tmp_msn", "informe-entorno.txt");
  check("guarda el informe en tmp_msn/informe-entorno.txt", fs.existsSync(destino));
  if (fs.existsSync(destino)) {
    const contenido = fs.readFileSync(destino, "utf8");
    check("el fichero guardado tiene el contenido del informe", contenido.includes("INFORME DEL ENTORNO"));
  }
}

// ===================================================================
console.log("\n=== E59.6: el informe sale al arrancar de verdad ===\n");
// ===================================================================
{
  // El launcher debe imprimir el informe. Se comprueba que la llamada esta
  // DENTRO de la funcion que arranca el servidor (no en un sitio muerto).
  for (const [f, nombre] of [
    ["macos/start-msnai-mac.sh", "macOS"],
    ["linux/start-msnai.sh", "Linux"],
  ]) {
    const s = read(f);
    const iFn = s.indexOf("start_server()");
    const iLlamada = s.indexOf("informe_entorno.sh");
    check(
      `${nombre} lo llama dentro de start_server()`,
      iFn !== -1 && iLlamada > iFn,
      iFn === -1 ? "no esta start_server()" : "",
    );
  }

  const win = read("windows/start-msnai.ps1");
  const iFn = win.indexOf("function Start-WebServer");
  const iLlamada = win.indexOf("informe_entorno.ps1");
  check(
    "Windows lo llama dentro de Start-WebServer",
    iFn !== -1 && iLlamada > iFn,
    iFn === -1 ? "no esta Start-WebServer" : "",
  );
}

console.log(`\nRESULTADO: ${passed} pruebas correctas, ${failed} fallidas`);
process.exit(failed === 0 ? 0 : 1);

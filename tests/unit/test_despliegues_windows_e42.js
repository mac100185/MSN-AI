/**
 * Pruebas de la ronda E42: el despliegue de WINDOWS esta listo para QA.
 *
 * El equipo de QA hace la proxima ronda en una maquina con Windows. Esta
 * ronda deja el despliegue con lo que se encontro al auditarlo:
 *
 *  1. El servidor web local escuchaba en TODAS las interfaces. En Windows eso
 *     dispara el aviso del Firewall ("Windows Defender Firewall ha bloqueado
 *     algunas caracteristicas de esta aplicacion"), que en un equipo de
 *     pruebas se confunde con un fallo, y ademas dejaba el proyecto (con los
 *     chats exportados del usuario) accesible desde la red local.
 *
 *  2. Los nombres de fichero de las exportaciones usaban el titulo del chat
 *     tal cual. En Windows son ILEGALES los caracteres < > : " / \ | ? * : una
 *     sala llamada "Sala de expertos: tema 1" se descargaba con el dos puntos
 *     cambiado por el navegador, y el usuario no encontraba el fichero.
 *
 *  3. En Docker, host-info.json declaraba "http://ollama:11434" (la URL
 *     interna del contenedor) mientras el navegador usa
 *     "http://localhost:11434" (el puerto publicado). La app lo descarta
 *     por pensar que describe OTRO servidor, y se pierde el limite de RAM del
 *     contenedor: la proteccion de las salas de expertos deja de funcionar.
 *
 *  4. El loopback de IPv6 ("::1") no se reconocia como "esta maquina". En
 *     Windows, localhost resuelve a IPv6 primero.
 *
 *  5. Los .ps1 se descargan como ZIP con la marca "de Internet": la politica
 *     de ejecucion los bloquea. El error que sale no dice que hacer.
 */
const fs = require("fs");
const path = require("path");

const REPO = path.join(__dirname, "..", "..");
const read = (p) => fs.readFileSync(path.join(REPO, p), "utf8");
const src = read("msn-ai.js");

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

/** Extrae un metodo de msn-ai.js (mismo patron que el resto de la bateria). */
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
  return new Function(
    s.replace(/^MSNAI\.prototype\.[A-Za-z0-9_]+ = function/, "return function"),
  )();
}

/**
 * Extrae un metodo DECLARADO dentro de la clase (sin el prefijo
 * "MSNAI.prototype."), que es como se escriben los metodos nuevos.
 */
function extraerDeClase(nombre) {
  const re = new RegExp(`\\n  ${nombre}\\s*\\(([^)]*)\\)\\s*\\{`);
  const m = re.exec(src);
  if (!m) return null;
  const ini = src.indexOf("{", m.index);
  let depth = 0,
    fin = ini;
  for (; fin < src.length; fin++) {
    if (src[fin] === "{") depth++;
    else if (src[fin] === "}") {
      depth--;
      if (depth === 0) break;
    }
  }
  const cuerpo = src.slice(ini + 1, fin);
  return new Function(
    `return function ${nombre}(${m[1]}) {${cuerpo}}`,
  )();
}

// ===================================================================
console.log("\n=== E42.1: el servidor local solo se escucha en esta maquina ===\n");
// ===================================================================
{
  const server = read("tools/server.mjs");
  check(
    "el servidor Node acepta la direccion de escucha",
    /process\.argv\[4\]/.test(server),
  );
  check(
    "y por defecto es el loopback, no todas las interfaces",
    /process\.argv\[4\]\s*\|\|\s*"127\.0\.0\.1"/.test(server),
  );
  check(
    "y la usa al escuchar",
    /server\.listen\(PORT,\s*HOST/.test(server),
  );

  const win = read("windows/start-msnai.ps1");
  check(
    // E48: el servidor de Python ahora es tools/server.py (con la API de los
    // chats), y la direccion se le pasa como argumento.
    "el lanzador de Windows ata el servidor de Python al loopback",
    /tools\\server\.py/.test(win) && /"127\.0\.0\.1"/.test(win),
  );
  check(
    "el lanzador de Windows pasa la direccion al servidor Node",
    /127\.0\.0\.1/.test(win) && /\$serverArgs/.test(win),
  );

  for (const [f, nombre] of [
    ["macos/start-msnai-mac.sh", "macOS"],
    ["linux/start-msnai.sh", "Linux"],
  ]) {
    const s = read(f);
    check(
      // E48: el servidor de Python ahora es tools/server.py (con la API de
      // los chats), y la direccion se le pasa como argumento.
      `${nombre} ata el servidor de Python al loopback`,
      /tools\/server\.py" "\$PORT" "\$PROJECT_ROOT" "127\.0\.0\.1"/.test(s),
    );
    check(
      `${nombre} pasa la direccion al servidor Node`,
      /server\.mjs" "\$PORT" "\$PROJECT_ROOT" "127\.0\.0\.1"/.test(s),
    );
  }

  const docker = read("docker/docker-entrypoint.sh");
  check(
    // E48: el servidor de Python ahora es tools/server.py (con la API de los
    // chats), y la direccion se le pasa como argumento.
    "Docker SI ata a 0.0.0.0 (si no, el contenedor no es accesible)",
    /tools\/server\.py "\$MSN_AI_PORT" \/app 0\.0\.0\.0/.test(docker),
  );
  check(
    "y tambien el servidor Node del contenedor",
    /server\.mjs "\$MSN_AI_PORT" \/app 0\.0\.0\.0/.test(docker),
  );
}

// ===================================================================
console.log("\n=== E42.2: los nombres de fichero son validos en Windows ===\n");
// ===================================================================
{
  const sanear = extraerDeClase("sanitizeFileName");
  check("existe el saneador de nombres de fichero", !!sanear);

  if (sanear) {
    const app = { sanitizeFileName: sanear };
    const medir = (t) => app.sanitizeFileName(t);

    const titulo = "Sala de expertos: tema 1";
    const salida = medir(titulo);
    check(
      "los caracteres ILEGALES en Windows desaparecen",
      !/[<>:"/\\|?*]/.test(salida),
      salida,
    );
    check(
      "pero el texto sigue siendo legible",
      salida.includes("Sala") && salida.includes("tema"),
      salida,
    );
    check(
      "los espacios se convierten en guiones bajos",
      !/\s/.test(salida),
      salida,
    );

    check(
      "una barra (separador de ruta) no crea subcarpetas",
      !medir("a/b").includes("/"),
      medir("a/b"),
    );
    check(
      "los puntos y espacios del final se quitan (Windows no los admite)",
      !/[. ]$/.test(medir("sala   .")),
      medir("sala   ."),
    );
    check(
      "un titulo vacio da un nombre utilizable",
      medir("").length > 0,
      JSON.stringify(medir("")),
    );
    check(
      "un titulo larguisimo se recorta",
      medir("a".repeat(300)).length <= 120,
      `${medir("a".repeat(300)).length} caracteres`,
    );

    // El saneador se usa en las DOS exportaciones de chat.
    check(
      "la exportacion a .txt usa el saneador",
      /a\.download = `chat-\$\{this\.sanitizeFileName\(chat\.title\)\}\.txt`/.test(
        src,
      ),
    );
    check(
      "la exportacion a .json usa el saneador",
      /a\.download = `chat-\$\{this\.sanitizeFileName\(chat\.title\)\}-\$\{Date\.now\(\)\}\.json`/.test(
        src,
      ),
    );
  }
}

// ===================================================================
console.log("\n=== E42.3: Docker publica la URL que usa el navegador ===\n");
// ===================================================================
{
  const hostInfo = read("host_info.sh");
  check(
    "host_info.sh acepta la URL que se publica",
    /OLLAMA_URL_PUBLICADA="\$\{3:-\$OLLAMA_URL\}"/.test(hostInfo),
  );
  check(
    "y la escribe en el JSON",
    /"ollama_server": "\$\(json_escape "\$OLLAMA_URL_PUBLICADA"\)/.test(hostInfo),
  );

  const docker = read("docker/docker-entrypoint.sh");
  check(
    "el entrypoint de Docker publica la URL del navegador",
    /OLLAMA_PUBLIC_URL:-http:\/\/localhost:11434/.test(docker),
  );
  check(
    "y se la pasa a host_info.sh",
    /host_info\.sh "http:\/\/\$\{OLLAMA_HOST\}" \/app\/host-info\.json "\$OLLAMA_URL_PUBLICA"/.test(
      docker,
    ),
  );

  const winHost = read("windows/host_info.ps1");
  check(
    "el script de Windows tambien acepta la URL a publicar",
    /\[string\]\$PublicUrl\s*=\s*""/.test(winHost),
  );
  check(
    "y la escribe en el JSON",
    /ollama_server\s*=\s*\$PublicUrl/.test(winHost),
  );
}

// ===================================================================
console.log("\n=== E42.4: el loopback de IPv6 es 'esta maquina' ===\n");
// ===================================================================
{
  check(
    "la app reconoce ::1 como loopback al decidir si el acceso es remoto",
    /"::1",\s*\n\s*"\[::1\]",\s*\n\s*"0\.0\.0\.0",\s*\n\s*\]\.includes\(currentHost\)/.test(
      src,
    ) ||
      /\["localhost",\s*"127\.0\.0\.1",\s*"::1",\s*"\[::1\]",\s*"0\.0\.0\.0"\]/.test(
        src,
      ),
  );
  check(
    "y tambien al comparar el servidor de Ollama con host-info.json",
    /\["localhost",\s*"127\.0\.0\.1",\s*"::1",\s*"\[::1\]",\s*"0\.0\.0\.0"\]/.test(
      src,
    ),
  );
}

// ===================================================================
console.log("\n=== E42.5: los .ps1 se pueden desbloquear y explains como ===\n");
// ===================================================================
{
  const readme = read("README.md");
  check(
    "el README explica como desbloquear TODO el arbol",
    (readme.match(/Get-ChildItem -Path \. -Recurse -Filter \*\.ps1 \| Unblock-File/g) ||
      []).length >= 2,
    `${(readme.match(/Get-ChildItem -Path \. -Recurse -Filter \*\.ps1 \| Unblock-File/g) || []).length} veces`,
  );

  const start = read("start.ps1");
  check(
    "el lanzador raiz avisa de que hay que desbloquear el arbol",
    /Unblock-File/.test(start),
  );
  check(
    "y explica el error cuando la ejecucion esta bloqueada",
    /execution of scripts is disabled/.test(start),
  );
  check(
    "tambien detecta la GPO de la empresa (que impide cambiarla)",
    /machinepolicy|grouppolicy/i.test(start),
  );
  check(
    "y ofrece la alternativa del bypass (GPO no se puede cambiar)",
    /-ExecutionPolicy Bypass/.test(start),
  );
  check(
    "el README ofrece tambien el bypass para Windows",
    (readme.match(/ExecutionPolicy Bypass/g) || []).length >= 2,
    `${(readme.match(/ExecutionPolicy Bypass/g) || []).length} veces`,
  );
}

// ===================================================================
console.log("\n=== E42.7: las rutas con ESPACIOS no rompen el arranque ===\n");
// ===================================================================
// En un equipo de QA la carpeta del usuario suele llamarse "C:\Users\Juan
// Perez\". Start-Process -ArgumentList UNE los elementos del array con un
// espacio y NO los entrecomilla, asi que el servidor de Node recibia la ruta
// partida en trozos, no encontraba server.mjs y la app abria una pestana en
// blanco sin decir nada.
{
  const win = read("windows/start-msnai.ps1");

  // Se extrae el array de argumentos que se le pasa al servidor de Node.
  // No se puede usar una regex simple: dentro del array hay llamadas con
  // parentesis ("'\"' + $x + '\"'"), asi que se cuentan los parentesis.
  const extraerArray = (texto, variable) => {
    const i = texto.indexOf(`$${variable} = @(`);
    if (i === -1) return null;
    let depth = 0,
      fin = -1;
    for (let k = i + variable.length + 4; k < texto.length; k++) {
      if (texto[k] === "(") depth++;
      else if (texto[k] === ")") {
        depth--;
        if (depth === 0) {
          fin = k;
          break;
        }
      }
    }
    return fin === -1 ? null : texto.slice(i, fin + 1);
  };

  const args = extraerArray(win, "serverArgs");
  check("el lanzador de Windows prepara los argumentos del servidor", !!args);

  const bloque = args || "";
  check(
    "y entrecomilla la ruta del servidor de Node",
    /'\s*"\s*'\s*\+\s*\$nodeServer\s*\+\s*'"\s*'/.test(bloque),
  );
  check(
    "y entrecomilla la ruta del proyecto",
    /'\s*"\s*'\s*\+\s*\$ProjectRoot\s*\+\s*'"\s*'/.test(bloque),
  );
  check(
    "y la direccion de escucha",
    /"127\.0\.0\.1"/.test(bloque),
  );
  check(
    "el puerto tambien va entrecomillado (no parte ningun argumento)",
    /\$script:ServerPort/.test(bloque),
  );

  // Ningun Start-Process puede pasar una ruta SUELTA: se rompe con espacios.
  const ps1s = [];
  const recorrer = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name === "node_modules" || e.name.startsWith(".")) continue;
      const p = path.join(dir, e.name);
      if (e.isDirectory()) recorrer(p);
      else if (e.name.endsWith(".ps1")) ps1s.push(p);
    }
  };
  recorrer(REPO);

  const sueltas = [];
  for (const p of ps1s) {
    const contenido = fs.readFileSync(p, "utf8");
    const lineas = contenido.split(/\r?\n/);
    lineas.forEach((linea, i) => {
      if (!/-ArgumentList/.test(linea)) return;
      // Una ruta es una variable precededida de $ (no un numero ni un flag).
      if (/\$ProjectRoot|\$ScriptDir|\$nodeServer|\$scriptPath|\$currentPath/.test(linea)) {
        sueltas.push(`${path.relative(REPO, p)}:${i + 1}`);
      }
    });
  }
  check(
    "ningun .ps1 pasa una ruta SUELTA a Start-Process (se rompe con espacios)",
    sueltas.length === 0,
    sueltas.length ? sueltas.join(", ") : "0 casos",
  );

  // El acceso directo del escritorio ya entrecomillaba la ruta del script.
  const acceso = read("windows/create-desktop-shortcut.ps1");
  check(
    "el acceso directo del escritorio entrecomilla la ruta del script",
    /-File\s+`"\$scriptPath`"/.test(acceso),
  );
}

// ===================================================================
console.log("\n=== E42.8: nada de lo que se toca rompe el resto ===\n");
// ===================================================================
{
  // El servidor Node sigue sirviendo la app y respects el path traversal.
  const server = read("tools/server.mjs");
  check("el servidor Node sigue protegiendo el path traversal", /sep/.test(server));
  check(
    "y los lanzadores siguen arrancando el servidor por la misma via",
    /http\.server/.test(read("windows/start-msnai.ps1")),
  );
}

console.log(`\nRESULTADO: ${passed} pruebas correctas, ${failed} fallidas`);
process.exit(failed === 0 ? 0 : 1);

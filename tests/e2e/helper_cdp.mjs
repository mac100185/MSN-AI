/**
 * Helper compartido de las pruebas end-to-end.
 *
 * Concentra lo que estaba duplicado en cada script:
 *   - el cliente del Chrome DevTools Protocol;
 *   - el descubrimiento del navegador (con ruta configurable);
 *   - un servidor estatico minimo, para no depender de Python;
 *   - la espera activa de condiciones.
 *
 * Variables de entorno:
 *   CHROME_PATH     Ruta al ejecutable de Chrome/Chromium. Si no se indica,
 *                   se busca en las rutas habituales (incluido el Chromium de
 *                   Playwright, si esta instalado).
 *   E2E_BASE_URL    URL base de la app servida (por defecto
 *                   http://127.0.0.1:8097).
 *   E2E_PORT        Puerto del servidor de pruebas (por defecto 8097).
 *   E2E_CDP_PORT    Puerto del Chrome DevTools Protocol (por defecto 9333).
 */
import { execFileSync, spawn } from "node:child_process";
import { createServer } from "node:http";
import {
  appendFileSync,
  createReadStream,
  existsSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { extname, join, normalize, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

// E48: la API de los chats (la misma del servidor del proyecto).
// Las pruebas la usan con su propia carpeta, para no tocar la del usuario.
export const CARPETA_CHATS_E2E =
  process.env.MSN_AI_DATA_DIR || join(tmpdir(), "msn-ai-e2e-chats");
process.env.MSN_AI_DATA_DIR = CARPETA_CHATS_E2E;
const { manejarApiChats, esRecursoPublico } = await import("../../tools/chats-api.mjs");

export const REPO_ROOT = resolve(new URL("../..", import.meta.url).pathname);

export const E2E_PORT = parseInt(process.env.E2E_PORT || "8097", 10);
export const BASE_URL =
  process.env.E2E_BASE_URL || `http://127.0.0.1:${E2E_PORT}`;
export const APP_URL = `${BASE_URL}/msn-ai.html`;
export const CDP_PORT = parseInt(process.env.E2E_CDP_PORT || "9333", 10);

/** Rutas habituales donde puede estar Chrome/Chromium. */
const CHROME_CANDIDATES = [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/snap/bin/chromium",
];

/**
 * Localiza el navegador. Devuelve null si no se encuentra (el script E2E
 * avisa y sale con codigo 0: no es un fallo del proyecto).
 */
export function findChrome() {
  if (process.env.CHROME_PATH) {
    return existsSync(process.env.CHROME_PATH) ? process.env.CHROME_PATH : null;
  }

  // Chromium de Playwright, si esta instalado (version habitual).
  const playwrightRoot =
    process.env.PLAYWRIGHT_BROWSERS_PATH ||
    join(process.env.HOME || "", "Library/Caches/ms-playwright");
  if (existsSync(playwrightRoot)) {
    try {
      for (const dir of readdirSync(playwrightRoot)) {
        if (!dir.startsWith("chromium")) continue;
        for (const candidate of [
          join(
            playwrightRoot,
            dir,
            "chrome-mac-x64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing",
          ),
          join(
            playwrightRoot,
            dir,
            "chrome-mac/Chromium.app/Contents/MacOS/Chromium",
          ),
          join(
            playwrightRoot,
            dir,
            "chrome-linux/chrome",
          ),
        ]) {
          if (existsSync(candidate)) return candidate;
        }
      }
    } catch {
      /* seguimos con las rutas del sistema */
    }
  }

  for (const candidate of CHROME_CANDIDATES) {
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

// ---------------------------------------------------------------- CDP client
export class CDP {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    this.consola = [];
    this.excepciones = [];
    // E47: respuestas HTTP con error (404, 400...). Sirve para comprobar
    // que la app no pide ficheros que no existen (el navegador los enseaba
    // en la consola como "error de carga").
    this.redes = [];
    // E58: TODAS las peticiones que hace la pagina. Sirve para comprobar
    // que la app no depende de internet: si todo lo que pide es a su
    // propio servidor (127.0.0.1), funciona sin conexion.
    this.peticiones = [];
    // E53: la consola se GUARDA en un fichero para poder revisarla
    // despues (es lo que hace QA con sus registros: sin esto, un fallo
    // transitorio de un proveedor se queda sin explicacion).
    // Se puede desactivar con E2E_CONSOLA_LOG="".
    this.ficheroConsola =
      process.env.E2E_CONSOLA_LOG || "/tmp/msn_console_e2e.log";
    if (this.ficheroConsola) {
      try {
        writeFileSync(this.ficheroConsola, "");
      } catch {
        this.ficheroConsola = "";
      }
    }
    ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(JSON.stringify(msg.error)));
        else resolve(msg.result);
      } else if (msg.method === "Runtime.consoleAPICalled") {
        const texto =
          `[${msg.params.type}] ` +
          msg.params.args
            .map((a) => a.value ?? a.description ?? a.type)
            .join(" ");
        this.consola.push(texto);
        this._anotarConsola(texto);
      } else if (msg.method === "Runtime.exceptionThrown") {
        const d = msg.params.exceptionDetails;
        const texto =
          d.exception?.description || d.text || JSON.stringify(d);
        this.excepciones.push(texto);
        this._anotarConsola(`[EXCEPCION] ${texto}`);
      } else if (msg.method === "Network.responseReceived") {
        const r = msg.params.response;
        if (r && r.status >= 400) {
          this.redes.push({ status: r.status, url: r.url });
        }
      } else if (msg.method === "Network.requestWillBeSent") {
        this.peticiones.push({
          url: msg.params.request?.url || "",
          type: msg.params.type || "",
        });
      } else if (msg.method === "Network.loadingFailed") {
        this.fallosRed = this.fallosRed || [];
        this.fallosRed.push({
          url: msg.params.request?.url || "",
          errorText: msg.params.errorText || "",
        });
      } else if (msg.method === "Page.javascriptDialogOpening") {
        // Un alert() nativo bloquea el renderer: se acepta de inmediato.
        this.send("Page.handleJavaScriptDialog", { accept: true });
      }
    });
  }

  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
      setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(`timeout CDP ${method}`));
        }
      }, 600000);
    });
  }

  /**
   * Evalua una expresion en la pagina.
   *
   * @param {string} expression - Codigo a evaluar
   * @param {...any} args - Valores para "__args[0]", "__args[1]"...
   *   (pasarlos aqui evita tener que escaparlos a mano dentro del codigo)
   */
  async evaluate(expression, ...args) {
    const expr = args.length
      ? `(() => { const __args = ${JSON.stringify(args)}; return (${expression}); })()`
      : expression;
    const r = await this.send("Runtime.evaluate", {
      expression: expr,
      returnByValue: true,
      awaitPromise: true,
    });
    if (r.exceptionDetails) {
      // Si el codigo tiene un error de SINTAXIS, se guarda en un fichero
      // para poder mirarlo (si no, el error no dice nada util: solo la
      // posicion, que puede estar lejos de la causa).
      const descripcion = String(
        r.exceptionDetails.exception?.description || "",
      );
      if (/SyntaxError/.test(descripcion)) {
        try {
          const { writeFileSync } = await import("node:fs");
          writeFileSync("/tmp/evaluate_con_error.js", expression);
          console.error(
            "💾 [helper] El codigo con error de sintaxis se guardo en " +
              "/tmp/evaluate_con_error.js",
          );
        } catch {
          /* si no se puede guardar, sigue */
        }
      }
      throw new Error(
        "JS error: " +
          JSON.stringify(
            r.exceptionDetails.exception?.description || r.exceptionDetails,
          ),
      );
    }
    return r.result.value;
  }

  /** Escribe una linea de la consola en el fichero de registro. */
  _anotarConsola(texto) {
    if (!this.ficheroConsola) return;
    try {
      appendFileSync(this.ficheroConsola, `${texto}\n`);
    } catch {
      /* si no se puede escribir, sigue */
    }
  }

  /** Cierra la conexion con el navegador. */
  close() {
    try {
      this.ws.close();
    } catch {
      /* ya estaba cerrada */
    }
  }
}

/** Lanza el navegador en modo headless y devuelve el proceso. */
/**
 * E75: mata el Chrome de una prueba ANTERIOR que siga vivo en el puerto del
 * CDP.
 *
 * Por que: todas las pruebas E2E comparten el puerto 9333. Si la prueba
 * anterior no ha soltado el puerto todavia (el proceso tarda en morir), el
 * Chrome nuevo NO puede abrir su puerto de depuracion y la prueba se
 * conecta al navegador que se esta muriendo: la app no carga y la prueba
 * falla con un error que no tiene nada que ver con lo que comprueba (se
 * vio el 09/12/2026: "las palabras clave se pintan - 0 palabras clave"
 * cuando en realidad la pagina no estaba cargada).
 *
 * Solo se matan los navegadores de LAS PRUEBAS: se comprueba que usan el
 * perfil propio (/tmp/cdp-profile-msnai-) y ese puerto. Un Chrome del
 * usuario no se toca nunca.
 *
 * @param {number} port - El puerto del CDP
 * @returns {number} Cuantos navegadores se han cerrado
 */
export function matarChromeDePruebas(port = CDP_PORT) {
  let pids = [];
  try {
    const salida = execFileSync("lsof", [
      "-nP",
      `-iTCP:${port}`,
      "-sTCP:LISTEN",
      "-t",
    ], { encoding: "utf8" });
    pids = salida.split("\n").map((s) => s.trim()).filter(Boolean);
  } catch {
    return 0; // No hay lsof o no hay nadie escuchando: nada que cerrar.
  }
  let cerrados = 0;
  for (const pid of pids) {
    try {
      const cmd = execFileSync("ps", ["-p", pid, "-o", "command="], {
        encoding: "utf8",
      });
      if (
        cmd.includes("/tmp/cdp-profile-msnai-") &&
        cmd.includes(`--remote-debugging-port=${port}`)
      ) {
        process.kill(Number(pid), "SIGKILL");
        cerrados++;
      }
    } catch {
      /* el proceso ya no existe */
    }
  }
  return cerrados;
}

export function launchChrome() {
  const chromePath = findChrome();
  if (!chromePath) return null;

  // E75: se cierra el navegador de la prueba anterior (si sigue vivo).
  const cerrados = matarChromeDePruebas(CDP_PORT);
  if (cerrados) {
    console.log(
      `  (se ha cerrado ${cerrados} navegador(es) de una prueba anterior)`,
    );
  }

  const userDataDir = `/tmp/cdp-profile-msnai-${process.pid}`;
  const child = spawn(
    chromePath,
    [
      "--headless=new",
      `--remote-debugging-port=${CDP_PORT}`,
      "--remote-allow-origins=*",
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-gpu",
      `--user-data-dir=${userDataDir}`,
      "--window-size=1280,900",
      "about:blank",
    ],
    { stdio: "ignore", detached: false },
  );
  process.on("exit", () => {
    child.kill("SIGKILL");
    // E38: el perfil del navegador headless se BORRA al terminar. Antes se
    // quedaba en /tmp: 307 perfiles de las pruebas anteriores ocupaban 1,1 GB
    // de disco, y el usuario los veia como ruido que crecia sin parar.
    try {
      rmSync(userDataDir, { recursive: true, force: true });
    } catch {
      /* si no se puede borrar, no es motivo para fallar la prueba */
    }
  });
  // Si la prueba se interrumpe (Ctrl+C) el perfil tambien se borra: si no,
  // se acumulan los perfiles de las ejecuciones a medias.
  for (const senal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
    process.on(senal, () => {
      child.kill("SIGKILL");
      try {
        rmSync(userDataDir, { recursive: true, force: true });
      } catch {
        /* idem */
      }
      process.exit(1);
    });
  }
  return child;
}

/** Espera a que el navegador exponga un target de pagina. */
export async function findTarget(port = CDP_PORT) {
  for (let i = 0; i < 100; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      const targets = await res.json();
      const page = targets.find((t) => t.type === "page");
      if (page?.webSocketDebuggerUrl) return page.webSocketDebuggerUrl;
    } catch {
      /* aun no levanta */
    }
    await sleep(250);
  }
  throw new Error("El navegador no expuso ningun target");
}

/** Conecta el cliente CDP al target y activa los dominios basicos. */
export async function connect(wsUrl) {
  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => {
    ws.addEventListener("open", res, { once: true });
    ws.addEventListener("error", rej, { once: true });
  });
  const cdp = new CDP(ws);
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Log.enable");

  // Las pruebas NO deben escribir nada en el disco del usuario.
  //
  // Sin esto, la prueba que exporta un chat dispara la descarga DE VERDAD:
  // el fichero aparece en la carpeta de Descargas del sistema. Como la
  // prueba se ha ejecutado muchas veces, se llegaron a acumular 30 ficheros
  // "chat-*.txt" en la carpeta de descargas del usuario.
  //
  // Con "deny", el navegador rechaza cualquier descarga. Las pruebas que
  // necesitan el CONTENIDO lo capturan por JavaScript (ver
  // verify_vivo_y_export.mjs), no por el fichero descargado.
  try {
    await cdp.send("Browser.setDownloadBehavior", {
      behavior: "deny",
      eventsEnabled: true,
    });
  } catch {
    // Si esta version del navegador no lo soporta, no es motivo para
    // fallar la prueba: las pruebas que exportan interceptan el click.
  }

  return cdp;
}

/** Espera activa a que la expresion devuelva un valor verdadero. */
export async function waitFor(cdp, expr, timeoutMs, label) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    let v = false;
    try {
      v = await cdp.evaluate(expr);
    } catch {
      v = false;
    }
    if (v) return Date.now() - t0;
    await sleep(400);
  }
  throw new Error(`timeout esperando: ${label}`);
}

/**
 * E39: espera a que la app haya terminado de arrancar.
 *
 * `init()` hace varias cosas asincronas (cargar los chats, montar los
 * eventos, conectar con el servidor para traer la lista de modelos) y al
 * final llama a `createNewChat()`, que crea un chat nuevo y selecciona ese.
 *
 * Una prueba que interactua antes de eso terminaba con el chat que habia
 * creado en otra parte de la pantalla: fallos intermitentes.
 */
export async function waitForAppReady(cdp, minimoModelos = 1, timeoutMs = 90000) {
  return waitFor(
    cdp,
    `!!(window.msnai && window.msnai.appReady && window.msnai.translationsReady &&
        window.msnai.availableModels && window.msnai.availableModels.length >= ${minimoModelos})`,
    timeoutMs,
    "la app lista",
  );
}

// ------------------------------------------------------- servidor estatico
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".wav": "audio/wav",
  ".mp3": "audio/mpeg",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".txt": "text/plain; charset=utf-8",
  // E58: los ficheros WebAssembly del parser de sintaxis (tree-sitter).
  ".wasm": "application/wasm",
  ".gz": "application/gzip",
};

/**
 * Servidor estatico minimo para servir el repo durante las pruebas E2E.
 * No depende de Python: solo Node.
 */
export function startServer(root = REPO_ROOT, port = E2E_PORT) {
  // E62: la carpeta de chats de las pruebas se VACIA al arrancar el
  // servidor. Sin esto, los chats que dejan las pruebas anteriores se
  // acumulan y algunas comprobaciones dependen de cuantos chats hay (la
  // E50 comprueba que la app abre con UNA conversacion, no veinte en
  // blanco): al ejecutar la suite dos veces seguidas, la comprobacion
  // fallaba sola.
  try {
    rmSync(CARPETA_CHATS_E2E, { recursive: true, force: true });
  } catch {
    /* si no se puede borrar, se sigue (la carpeta se crea al guardar) */
  }

  const server = createServer((req, res) => {
    let pathname;
    try {
      pathname = decodeURIComponent(new URL(req.url, "http://x").pathname);
    } catch {
      pathname = "/";
    }
    // E48: la API de los chats (la misma que usa el servidor del proyecto,
    // tools/chats-api.mjs). Las pruebas pueden comprobar que los chats se
    // guardan en el disco y se recuperan aunque el navegador los borre.
    // La carpeta es la de las pruebas: no se toca la del usuario.
    try {
      if (manejarApiChats(req, res, pathname)) return;
    } catch (e) {
      res.writeHead(500, { "Content-Type": "application/json" });
      res.end('{"error":"api"}');
      return;
    }
    if (pathname === "/") pathname = "/msn-ai.html";

    // E87: el filtro de recursos publicos es el MISMO que usa el servidor
    // de verdad (tools/chats-api.mjs). Antes las pruebas usaban un servidor
    // permisivo que servia cualquier fichero del repositorio, asi que un
    // fichero nuevo que el servidor de verdad NO Sirve (por ejemplo los
    // ficheros del registro de herramientas) no se detectaba: la app se
    // quedaba sin una parte y reventaba al arrancar (medido el 17/12/2026 en
    // el log de la QA: tres 404 y "attachReaccionesBlock is not a
    // function").
    if (!esRecursoPublico(pathname)) {
      res.writeHead(404, { "Content-Type": "text/plain" });
      res.end("404");
      return;
    }
    // Tampoco se sirven los ficheros ocultos (como hace el servidor real).
    const segmentos = pathname.split("/").filter(Boolean);
    if (segmentos.some((s) => s.startsWith(".") && s !== "." && s !== "..")) {
      res.writeHead(403, { "Content-Type": "text/plain" });
      res.end("403");
      return;
    }

    const filePath = join(root, normalize(pathname).replace(/^(\.\.[/\\])+/, ""));
    if (!filePath.startsWith(root) || !existsSync(filePath)) {
      res.writeHead(404, { "Content-Type": "text/plain" });
      res.end("404");
      return;
    }
    if (statSync(filePath).isDirectory()) {
      res.writeHead(404, { "Content-Type": "text/plain" });
      res.end("404");
      return;
    }
    res.writeHead(200, {
      "Content-Type": MIME[extname(filePath).toLowerCase()] || "application/octet-stream",
      "Cache-Control": "no-store",
    });
    createReadStream(filePath).pipe(res);
  });

  return new Promise((resolveServer) => {
    server.listen(port, "127.0.0.1", () => resolveServer(server));
  });
}

/** Comprueba que el servidor responde. */
export async function serverIsUp(url = BASE_URL) {
  try {
    const res = await fetch(url, { method: "GET" });
    return res.ok;
  } catch {
    return false;
  }
}

/** Espera a que el servidor este listo. */
export async function waitForServer(url = BASE_URL, timeoutMs = 10000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    if (await serverIsUp(url)) return true;
    await sleep(250);
  }
  return false;
}

// ------------------------------------------------------------------ utiles
export { sleep };

/** Resultado de una comprobacion, con recuento. */
export function createChecker() {
  let passed = 0;
  let failed = 0;
  return {
    check(nombre, cond, detalle = "") {
      if (cond) {
        passed++;
        console.log(`  ✅ ${nombre}${detalle ? ` — ${detalle}` : ""}`);
      } else {
        failed++;
        console.log(`  ❌ ${nombre}${detalle ? ` — ${detalle}` : ""}`);
      }
    },
    get passed() {
      return passed;
    },
    get failed() {
      return failed;
    },
    finish() {
      console.log(
        `\n=== ${failed === 0 ? "TODO EN VERDE" : failed + " FALLOS"} ===\n`,
      );
      return failed === 0 ? 0 : 1;
    },
  };
}

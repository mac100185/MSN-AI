#!/usr/bin/env node
/**
 * MSN-AI — Servidor web estatico minimo (alternativa a `python3 -m http.server`).
 *
 * ¿Por que existe?
 * Los lanzadores (macOS, Linux, Windows) necesitan servir la aplicacion en
 * http://localhost:PUERTO. Hasta ahora dependian de Python:
 *
 *   - Linux:   python3 -> python (2) -> npx http-server
 *   - macOS:   python3 -> python (2) -> brew install python3
 *   - Windows: python  -> python3 -> py
 *
 * Problemas que resuelve:
 *   - En macOS, sin Python el lanzador intentaba `brew install python3`
 *     (descarga de red, lento) y, si fallaba, caia al "modo directo"
 *     (file://), donde la app no funciona bien (sin IndexedDB, sin
 *     host-info.json, sin CORS).
 *   - El fallback de Linux (`npx http-server`) descarga un paquete de npm
 *     en cada uso: necesita red y puede fallar sin conexion.
 *
 * Este script no tiene dependencias: solo Node.js (que ya viene en macOS y
 * Windows de forma nativa, y es habitual en Linux). Se sirve con el y no se
 * instala nada.
 *
 * Uso:  node tools/server.mjs [PUERTO] [DIRECTORIO_RAIZ] [DIRECCION]
 * Ej.:  node tools/server.mjs 8000 .
 *
 * La DIRECCION es la direccion a la que se ata el servidor. Por defecto es
 * 127.0.0.1 (solo esta maquina): asi el proyecto no queda expuesto a la red
 * local y, en Windows, el servidor no dispara el aviso del Firewall
 * (Windows solo pregunta cuando el proceso escucha fuera del bucle local).
 *
 * Dentro de un contenedor hay que atarlo a 0.0.0.0 para que se pueda
 * alcanzar desde fuera: por eso docker-entrypoint.sh lo indica.
 */
import { createServer } from "node:http";
import { createReadStream, statSync } from "node:fs";
import { extname, join, normalize, resolve, sep } from "node:path";
import {
  esRecursoPublico,
  ficheroChats,
  manejarApiChats,
} from "./chats-api.mjs";

const PORT = Number.parseInt(process.argv[2] || "8000", 10) || 8000;
const ROOT = resolve(process.argv[3] || ".");
// Solo esta maquina por defecto: el proyecto (con los chats exportados del
// usuario y host-info.json) no debe quedar accesible desde la red local.
const HOST = process.argv[4] || "127.0.0.1";

// E48: donde se guardan los chats para que NO se pierdan.
//
// El problema: los chats vivian solo en el localStorage del navegador. Si el
// navegador borra los datos del sitio (Safari con "borrar el historial al
// cerrar la ventana", ventanas privadas, ITP, o simplemente el cuota de 5 MB
// lleno), al reiniciar la app no habia NADA. Medido el 29/11/2026: al
// arrancar, el IndexedDB se creaba de cero y el localStorage estaba vacio
// ("primer arranque") y todos los chats habian desaparecido.
//
// La logica esta en tools/chats-api.mjs (la comparten el servidor de
// pruebas y este).
const CHATS_FILE = ficheroChats();

// Tipos MIME minimos: solo los que usa la aplicacion.
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".wav": "audio/wav",
  ".mp3": "audio/mpeg",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".txt": "text/plain; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  // E58: los ficheros WebAssembly del parser de sintaxis (tree-sitter).
  // El tipo correcto hace que el navegador los pueda compilar con
  // WebAssembly.instantiateStreaming (y no solo con instantiate).
  ".wasm": "application/wasm",
  ".gz": "application/gzip",
};

function send(res, status, body, headers = {}) {
  res.writeHead(status, {
    "Content-Type": "text/plain; charset=utf-8",
    // OWASP A05: cabeceras de seguridad en TODAS las respuestas.
    //
    // - X-Content-Type-Options: el navegador no interpreta un fichero como
    //   HTML si el servidor dice que es otra cosa.
    // - X-Frame-Options: la app no se puede embeber en un iframe de otro
    //   sitio (clickjacking).
    // - Referrer-Policy: no se manda la direccion de la app a los servidores
    //   externos (la app carga marked, DOMPurify y highlight.js de un CDN).
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "SAMEORIGIN",
    "Referrer-Policy": "no-referrer",
    ...headers,
  });
  res.end(body);
}

// E48: API de los chats (ver la nota de CHATS_FILE).

const server = createServer((req, res) => {
  let urlPath;
  try {
    urlPath = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  } catch {
    send(res, 400, "Peticion invalida");
    return;
  }

  // --- E48: los chats se guardan tambien en el disco -------------------------
  if (manejarApiChats(req, res, urlPath, HOST)) return;

  if (urlPath.endsWith("/")) urlPath += "index.html";

  // E44: Chrome DevTools busca este fichero al abrir la pagina para poder
  // conectar sus herramientas. Si no existe, el navegador lo pide y recibe
  // un 404 que aparece en la consola del usuario como un error de la app
  // (no lo es). Se responde con un JSON vacio y ya esta.
  if (urlPath === "/.well-known/appspecific/com.chrome.devtools.json") {
    send(res, 200, "{}", { "Content-Type": "application/json; charset=utf-8" });
    return;
  }

  // OWASP A01: solo se sirven los recursos que la app necesita.
  //
  // Antes se servia el proyecto entero: eso exponia por el puerto los
  // chats exportados del usuario (tmp_msn/), los registros de las pruebas,
  // los repositorios clonados (tmp_msn/bases/) y el codigo fuente
  // (tests/, tools/, docker/). En Docker el servidor esta atado a 0.0.0.0
  // (para poder abrirlo desde otro equipo), asi que eso era legible desde
  // la red local.
  if (!esRecursoPublico(urlPath)) {
    send(res, 404, `No encontrado: ${urlPath}`);
    return;
  }

  // Impide salir del directorio servido (path traversal).
  const target = resolve(join(ROOT, normalize(urlPath)));
  if (target !== ROOT && !target.startsWith(ROOT + sep)) {
    send(res, 403, "Acceso denegado");
    return;
  }

  // OWASP A01: no se sirven los ficheros ocultos del proyecto.
  //
  // El servidor sirve el proyecto entero, y el proyecto tiene dentro el
  // repositorio git (.git/config con el remoto, .git/HEAD, los hooks...), el
  // .env con las claves del usuario y los ficheros de diagnostico. Todo eso
  // es informacion que no debe salir por el puerto del servidor.
  //
  // Se comprueba cada segmento de la ruta: si alguno es un directorio
  // oculto (.git, .env, .ssh...), se deniega el acceso entero.
  const segmentos = urlPath.split("/").filter(Boolean);
  const haySegmentoOculto = segmentos.some(
    (s) => s.startsWith(".") && s !== "." && s !== "..",
  );
  if (haySegmentoOculto) {
    send(res, 403, "Acceso denegado");
    return;
  }

  let stat;
  try {
    stat = statSync(target);
    if (stat.isDirectory()) {
      send(res, 403, "Acceso denegado");
      return;
    }
  } catch {
    send(res, 404, `No encontrado: ${urlPath}`);
    return;
  }

  const type = MIME[extname(target).toLowerCase()] || "application/octet-stream";
  res.writeHead(200, {
    "Content-Type": type,
    "Content-Length": stat.size,
    // Sin cache: el lanzador regenera host-info.json en cada arranque y la
    // app lo pide con cache:"no-store".
    "Cache-Control": "no-cache",
    // OWASP A05: cabeceras de seguridad (ver send()).
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "SAMEORIGIN",
    "Referrer-Policy": "no-referrer",
  });
  createReadStream(target).pipe(res);
});

server.listen(PORT, HOST, () => {
  console.log(`   📗 Servidor Node.js en http://localhost:${PORT}`);
  console.log(`   📂 Sirviendo: ${ROOT}`);
  console.log(`   🔒 Escuchando solo en: ${HOST}`);
  console.log(`   💾 Chats en disco: ${CHATS_FILE}`);
});

server.on("error", (err) => {
  console.error(
    `❌ No se pudo iniciar el servidor Node.js en el puerto ${PORT}:`,
    err.message,
  );
  process.exit(1);
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
  });
}

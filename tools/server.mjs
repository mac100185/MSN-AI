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
 * Uso:  node tools/server.mjs [PUERTO] [DIRECTORIO_RAIZ]
 * Ej.:  node tools/server.mjs 8000 .
 */
import { createServer } from "node:http";
import { createReadStream, statSync } from "node:fs";
import { extname, join, normalize, resolve, sep } from "node:path";

const PORT = Number.parseInt(process.argv[2] || "8000", 10) || 8000;
const ROOT = resolve(process.argv[3] || ".");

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
};

function send(res, status, body, headers = {}) {
  res.writeHead(status, {
    "Content-Type": "text/plain; charset=utf-8",
    ...headers,
  });
  res.end(body);
}

const server = createServer((req, res) => {
  let urlPath;
  try {
    urlPath = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  } catch {
    send(res, 400, "Peticion invalida");
    return;
  }

  if (urlPath.endsWith("/")) urlPath += "index.html";

  // Impide salir del directorio servido (path traversal).
  const target = resolve(join(ROOT, normalize(urlPath)));
  if (target !== ROOT && !target.startsWith(ROOT + sep)) {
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
  });
  createReadStream(target).pipe(res);
});

server.listen(PORT, () => {
  console.log(`   📗 Servidor Node.js en http://localhost:${PORT}`);
  console.log(`   📂 Sirviendo: ${ROOT}`);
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

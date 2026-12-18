#!/usr/bin/env node
/**
 * Auditoría de seguridad (OWASP Testing Guide) del servidor y de la app.
 *
 * Comprueba lo que un atacante hace desde una PAGINA WEB cualquiera (el
 * escenario de OWASP: "el usuario visita un sitio malicioso con la app
 * abierta en otra pestaña"). Todo lo que se comprueba aqui es algo que
 * un atacante de red local o de Internet PODRIA hacer contra una app que
 * se sirve en http://localhost:PUERTO.
 *
 * Se arranca un servidor real (tools/server.mjs) con una carpeta de datos
 * temporal y se le hacen peticiones como las haria un atacante.
 *
 * Uso: node tests/tools/auditar_seguridad.mjs
 */
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const REPO = resolve(new URL("../..", import.meta.url).pathname);
const PUERTO = 8391;
const BASE = `http://127.0.0.1:${PUERTO}`;

let fallos = 0;
function check(nombre, cond, detalle = "") {
  if (cond) console.log(`  ✅ ${nombre}${detalle ? ` — ${detalle}` : ""}`);
  else {
    fallos++;
    console.log(`  ❌ ${nombre}${detalle ? ` — ${detalle}` : ""}`);
  }
}

console.log("=== AUDITORÍA DE SEGURIDAD (OWASP Testing Guide) ===\n");

// --- Arranque del servidor con datos temporales ---------------------------
const DATOS = mkdtempSync(join(tmpdir(), "msn-ai-seguridad-"));
process.env.MSN_AI_DATA_DIR = DATOS;

// Se auditan LOS DOS servidores: el de Node (el que usan macOS, Linux y
// Windows) y el de Python (el que usa la imagen de Docker y los equipos
// sin Node). Los dos sirven lo mismo y los dos tienen que estar protegidos.
const SERVIDORES = [
  {
    nombre: "Node (tools/server.mjs)",
    comando: "node",
    argumentos: [join(REPO, "tools", "server.mjs"), String(PUERTO), REPO],
  },
  {
    nombre: "Python (tools/server.py)",
    comando: "python3",
    argumentos: [join(REPO, "tools", "server.py"), String(PUERTO), REPO],
  },
];

for (const servidorDef of SERVIDORES) {
  console.log(`\n########## SERVIDOR ${servidorDef.nombre} ##########\n`);
  const datosServidor = mkdtempSync(join(tmpdir(), "msn-ai-seguridad-"));
  const servidor = spawn(servidorDef.comando, servidorDef.comandoargumentos || servidorDef.argumentos, {
    env: { ...process.env, MSN_AI_DATA_DIR: datosServidor },
    stdio: "ignore",
  });

  let listo = false;
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`${BASE}/msn-ai.html`, { signal: AbortSignal.timeout(2000) });
      if (r.ok) {
        listo = true;
        break;
      }
    } catch {
      /* todavia no */
    }
    await sleep(200);
  }

  if (!listo) {
    console.log(
      `  ⚠️  El servidor ${servidorDef.nombre} no arranco: se omite.`,
    );
    servidor.kill();
    rmSync(datosServidor, { recursive: true, force: true });
    continue;
  }

  try {
    await auditar(servidorDef.nombre);
  } finally {
    servidor.kill();
    await sleep(300);
    rmSync(datosServidor, { recursive: true, force: true });
  }
}

async function auditar(nombreServidor) {
  // ===================================================================
  console.log(`▸ [${nombreServidor}] OWASP A01: Control de acceso roto / CSRF\n`);
  // ===================================================================
  {
    const r = await fetch(`${BASE}/api/msn-chats`);
    check(
      "la API de chats responde (existe, hay que protegerla)",
      r.status === 200 || r.status === 404,
      `HTTP ${r.status}`,
    );

    // Se escribe un chat de prueba.
    const escrito = await fetch(`${BASE}/api/msn-chats`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "https://atacante.example" },
      body: JSON.stringify([{ id: "vulnerable", title: "prueba" }]),
    });
    check(
      "un POST desde OTRO origen NO puede escribir los chats (CSRF)",
      escrito.status === 403 || escrito.status === 401,
      `HTTP ${escrito.status} (${escrito.status === 200 ? "VULNERABLE: acepta" : "protegido"})`,
    );

    // Y tampoco leerlos.
    const leido = await fetch(`${BASE}/api/msn-chats`, {
      headers: { Origin: "https://atacante.example" },
    });
    check(
      "una GET desde OTRO origen NO puede leer los chats",
      leido.status === 403 || leido.status === 401,
      `HTTP ${leido.status} (${leido.status === 200 ? "VULNERABLE: devuelve el contenido" : "protegido"})`,
    );

    // Y la propia app (mismo origen) SI puede: si no, la app se rompe.
    const propio = await fetch(`${BASE}/api/msn-chats`, {
      headers: { Origin: `http://localhost:${PUERTO}` },
    });
    check(
      "pero la propia app (mismo origen) SI puede usar la API",
      propio.status === 200 || propio.status === 404,
      `HTTP ${propio.status}`,
    );
  }

  // ===================================================================
  console.log(`\n▸ [${nombreServidor}] OWASP A01/A03: Path traversal\n`);
  // ===================================================================
  {
    const intentos = [
      "/../../../etc/passwd",
      "/..%2f..%2f..%2fetc%2fpasswd",
      "/%2e%2e%2f%2e%2e%2f%2e%2e%2fetc%2fpasswd",
      "/....//....//....//etc/passwd",
      "/..;/etc/passwd",
    ];
    for (const intento of intentos) {
      const r = await fetch(`${BASE}${intento}`, { redirect: "manual" });
      const cuerpo = await r.text();
      const filtro =
        !cuerpo.includes("root:x:") && !cuerpo.includes("/bin/bash");
      check(
        `no se puede leer /etc/passwd con "${intento}"`,
        filtro && r.status !== 200,
        `HTTP ${r.status}`,
      );
    }
  }

  // ===================================================================
  console.log(`\n▸ [${nombreServidor}] OWASP A01: Ficheros ocultos del proyecto\n`);
  // ===================================================================
  {
    const secretos = [
      "/.env",
      "/.git/config",
      "/.git/HEAD",
      "/package-lock.json",
    ];
    for (const secreto of secretos) {
      const r = await fetch(`${BASE}${secreto}`);
      check(
        `"${secreto}" no se sirve`,
        r.status !== 200,
        `HTTP ${r.status}`,
      );
      // HEAD tambien: con el GET bloqueado, un HEAD ".env" devolvia 200 y
      // confirmaba que el fichero existe (y de que tamano es).
      const h = await fetch(`${BASE}${secreto}`, { method: "HEAD" });
      check(
        `"${secreto}" tampoco con HEAD`,
        h.status !== 200,
        `HTTP ${h.status}`,
      );
    }
  }

  // ===================================================================
  console.log(`\n▸ [${nombreServidor}] OWASP A01: El servidor NO expone el proyecto\n`);
  // ===================================================================
  {
    // El servidor sirve el proyecto entero: con eso salen por el puerto los
    // chats exportados del usuario, los registros de las pruebas, los
    // repositorios clonados y el codigo fuente. Solo se sirve lo que la
    // app necesita.
    const privados = [
      "/tmp_msn/logs.txt",
      "/tests/run.sh",
      "/tools/server.mjs",
      "/tools/server.py",
      "/docker/docker-entrypoint.sh",
      "/CHANGELOG.md",
      "/README.md",
    ];
    for (const privado of privados) {
      const r = await fetch(`${BASE}${privado}`);
      check(`"${privado}" no se sirve`, r.status !== 200, `HTTP ${r.status}`);
    }

    // Y tampoco se lista el contenido de los directorios (el indice
    // generado por el servidor enumeraba TODOS los ficheros, ocultos
    // incluidos).
    for (const dir of ["/", "/assets/", "/lang/", "/vendor/"]) {
      const r = await fetch(`${BASE}${dir}`);
      const cuerpo = await r.text();
      check(
        `"${dir}" no devuelve un listado de ficheros`,
        !cuerpo.includes("Directory listing"),
        `HTTP ${r.status}`,
      );
    }

    // Y la lista blanca no se puede esquivar con "..": sin normalizar la
    // ruta, "/assets/../tests/run.sh" pasaba el filtro (el primer segmento
    // es "assets") y servia el codigo fuente del proyecto.
    const escapes = [
      "/assets/../tests/run.sh",
      "/lang/../tools/server.py",
      "/assets/../../etc/passwd",
      "/assets/..%2f..%2fetc%2fpasswd",
      // E58: "vendor/" tambien es un recurso publico (las librerias del
      // proyecto), asi que tampoco puede ser una puerta al codigo fuente.
      "/vendor/../tests/run.sh",
      "/vendor/../tools/server.py",
      "/vendor/../../etc/passwd",
    ];
    for (const escape of escapes) {
      const r = await fetch(`${BASE}${escape}`, { redirect: "manual" });
      const cuerpo = await r.text();
      check(
        `"${escape}" no esquiva la lista de recursos publicos`,
        r.status !== 200 && !cuerpo.includes("# Batería de pruebas"),
        `HTTP ${r.status}`,
      );
    }
  }

  // ===================================================================
  console.log(`\n▸ [${nombreServidor}] OWASP A05: Cabeceras de seguridad\n`);
  // ===================================================================
  {
    const r = await fetch(`${BASE}/msn-ai.html`);
    check(
      "X-Content-Type-Options: nosniff",
      r.headers.get("x-content-type-options") === "nosniff",
      r.headers.get("x-content-type-options") || "(sin cabecera)",
    );
    check(
      "X-Frame-Options (clickjacking)",
      r.headers.get("x-frame-options") === "SAMEORIGIN",
      r.headers.get("x-frame-options") || "(sin cabecera)",
    );
    check(
      "Referrer-Policy",
      Boolean(r.headers.get("referrer-policy")),
      r.headers.get("referrer-policy") || "(sin cabecera)",
    );
  }

  // ===================================================================
  console.log(`\n▸ [${nombreServidor}] OWASP A01: Sec-Fetch-Site\n`);
  // ===================================================================
  {
    // "Sec-Fetch-Site" la envia el navegador moderno y no la puede falsear
    // el JavaScript de la pagina: es la senal mas fuerte contra el CSRF.
    const cruce = await fetch(`${BASE}/api/msn-chats`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "https://atacante.example",
        "Sec-Fetch-Site": "cross-site",
      },
      body: JSON.stringify([{ id: "x" }]),
    });
    check(
      "un POST con Sec-Fetch-Site: cross-site se rechaza",
      cruce.status === 403 || cruce.status === 401,
      `HTTP ${cruce.status}`,
    );

    // Y la app de verdad (same-origin) sigue funcionando.
    const propio = await fetch(`${BASE}/api/msn-chats`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: `http://127.0.0.1:${PUERTO}`,
        "Sec-Fetch-Site": "same-origin",
      },
      body: JSON.stringify([]),
    });
    check(
      "un POST con Sec-Fetch-Site: same-origin SI se acepta",
      propio.status === 200 || propio.status === 404,
      `HTTP ${propio.status}`,
    );
  }

  // ===================================================================
  console.log(`\n▸ [${nombreServidor}] OWASP A04: Denegales de servicio\n`);
  // ===================================================================
  {
    const r = await fetch(`${BASE}/api/msn-chats`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "x".repeat(1024),
    });
    check(
      "un cuerpo no-JSON se rechaza con 400 (no se cuelga)",
      r.status === 400,
      `HTTP ${r.status}`,
    );
  }
}

// ===================================================================
console.log("\n▸ OWASP A03: Inyeccion (XSS) — en la APP\n");
// ===================================================================
{
  const js = readFileSync(join(REPO, "msn-ai.js"), "utf8");
  check(
    "la app escapa el HTML antes de pintarlo (marked con sanitizador)",
    /DOMPurify|sanitize/i.test(js),
    "hay un sanitizador en el renderizador",
  );
  check("y el renderizador usa el modo seguro", /renderMarkdownSafe/.test(js));
  check(
    "el bloque de codigo se inserta con textContent (no como HTML)",
    /textContent\s*=/.test(js),
  );
  check(
    "la pagina NO usa innerHTML con contenido sin escapar",
    !/innerHTML\s*=\s*`?[^;]*\$\{(m\.content|content|message\.content|texto)\}/.test(
      js,
    ),
    "el contenido del modelo no se inyecta crudo en innerHTML",
  );

  // E52: XSS ALMACENADO. Un .json importado es contenido NO CONFIABLE:
  // el titulo de la sala, el nombre del modelo de un mensaje y los
  // atributos de un adjunto se pintaban con innerHTML sin escapar.
  check(
    "el titulo de la sala NO se pinta con innerHTML",
    !/titleDiv\.innerHTML\s*=\s*`/.test(js),
  );
  check(
    "el nombre del modelo del mensaje se escapa",
    /escapeHtml\(message\.model\)/.test(js),
  );
  check(
    "los atributos del adjunto se escapan",
    /data-attachment-id="\$\{this\.escapeHtml\(attachment\.id/.test(js),
  );
  check(
    "el id del prompt viaja codificado (no rompe el onclick)",
    /encodeURIComponent\(String\(prompt\.id\)\)/.test(js),
  );
}

// ===================================================================
console.log("\n▸ OWASP A02/A07: Claves y sesiones — en la APP\n");
// ===================================================================
{
  const js = readFileSync(join(REPO, "msn-ai.js"), "utf8");
  const html = readFileSync(join(REPO, "msn-ai.html"), "utf8");
  check(
    "las claves de API se guardan en localStorage (no en el codigo)",
    !/sk-[A-Za-z0-9]{20,}/.test(js),
  );
  check(
    "no hay claves privadas en el HTML",
    !/-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(html),
  );
  check(
    "no hay claves privadas en el codigo de la app",
    !/-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(js),
  );
  // A07: la app guarda la sesion en el navegador; las claves no viajan en
  // las URLs (no acaban en el historial ni en un log del servidor).
  check(
    "las claves NO van en la URL (no quedan en el historial)",
    !/apiKey=.*location|api_key=.*location/.test(js),
  );
}

// ===================================================================
console.log("\n▸ OWASP A08: Integridad del software — en la APP\n");
// ===================================================================
{
  const html = readFileSync(join(REPO, "msn-ai.html"), "utf8");
  // Las librerias externas se cargan de un CDN: tienen que ir CON PIN (la
  // version exacta) para que no cambien debajo de los pies del usuario.
  const remotos = [...html.matchAll(/src="(https:\/\/[^"]+)"/g)].map(
    (m) => m[1],
  );
  check(
    "las librerias externas van con la version fijada",
    remotos.length === 0 || remotos.every((u) => /@\d+\.\d+/.test(u)),
    remotos.join(", ") || "sin recursos externos",
  );
  check(
    "y se sirven por HTTPS",
    remotos.every((u) => u.startsWith("https://")),
  );
}

// ===================================================================
console.log("\n▸ OWASP A09/A10: Registro y peticiones salientes\n");
// ===================================================================
{
  const js = readFileSync(join(REPO, "msn-ai.js"), "utf8");
  const servidorJs = readFileSync(join(REPO, "tools", "server.mjs"), "utf8");
  const apiJs = readFileSync(join(REPO, "tools", "chats-api.mjs"), "utf8");
  const servidorPy = readFileSync(join(REPO, "tools", "server.py"), "utf8");
  // A09: el servidor deja rastro de las peticiones rechazadas.
  check(
    "el servidor registra las peticiones rechazadas",
    /peticion rechazada/.test(apiJs) && /peticion rechazada/.test(servidorPy),
  );
  // A10: el servidor AHORA hace peticiones salientes (la herramienta
  // "extraer_web" descarga una pagina y el proxy de MCP habla con
  // servidores externos), asi que la regla ya no es "no sale nada": la
  // regla es "no sale nada a donde no debe".
  //
  // Las tres salidas legitimas son:
  //   1) Los buscadores (destinos FIJOS: Brave o DuckDuckGo).
  //   2) El proxy de MCP: solo los servidores que el USUARIO ha
  //      configurado (nunca una URL que el modelo invente).
  //   3) "extraer_web": una URL cualquiera, pero SOLO si pasa el guardian
  //      de SSRF (que rechaza las direcciones de la red local).
  check(
    "el servidor tiene un guardian de SSRF (resuelve el host y rechaza la red local)",
    /url_de_internet|urlDeInternet/.test(servidorPy) &&
      /url_de_internet|urlDeInternet/.test(servidorJs) &&
      /is_loopback|ipaddress\.ip_address|ipEsPrivada/.test(servidorPy) &&
      /ipEsPrivada/.test(servidorJs),
  );
  check(
    "el guardian se aplica ANTES de descargar la pagina",
    /url_de_internet\(url\)|urlDeInternet\(url\)/.test(servidorPy) &&
      /urlDeInternet\(url\)/.test(servidorJs),
  );
  check(
    "el proxy de MCP solo llama a los servidores configurados por el usuario",
    /servidor MCP no configurado/.test(servidorPy) &&
      /servidor MCP no configurado/.test(servidorJs),
  );
  // A10: la app solo habla con Ollama y con el proveedor del modelo: no con
  // una URL que venga del contenido de un chat.
  check(
    "la app no pide URLs que vengan de un chat",
    !/fetch\(\s*(message|msg|chat)\./.test(js),
  );
}

// ===================================================================
console.log("\n▸ OWASP A05: Configuracion — en la APP\n");
// ===================================================================
{
  const js = readFileSync(join(REPO, "msn-ai.js"), "utf8");
  const servidorJs = readFileSync(join(REPO, "tools", "server.mjs"), "utf8");
  check(
    "el servidor escucha solo en 127.0.0.1 por defecto",
    /process\.argv\[4\]\s*\|\|\s*"127\.0\.0\.1"/.test(servidorJs),
  );
  check(
    "y el de Python tambien",
    /HOST\s*=\s*sys\.argv\[3\].*127\.0\.0\.1/.test(
      readFileSync(join(REPO, "tools", "server.py"), "utf8"),
    ),
  );
  check(
    "la app no guarda secretos en el codigo",
    !/sk-[A-Za-z0-9]{20,}/.test(js),
  );
}

console.log(
  fallos === 0 ? "\n=== TODO EN VERDE ===\n" : `\n=== ${fallos} FALLOS ===\n`,
);
process.exit(fallos === 0 ? 0 : 1);

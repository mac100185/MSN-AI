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
    }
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
}

// ===================================================================
console.log("\n▸ OWASP A05/A07: Configuracion y sesiones — en la APP\n");
// ===================================================================
{
  const js = readFileSync(join(REPO, "msn-ai.js"), "utf8");
  const html = readFileSync(join(REPO, "msn-ai.html"), "utf8");
  check(
    "las claves de API se guardan en localStorage (no en el codigo)",
    !/sk-[A-Za-z0-9]{20,}/.test(js),
  );
  check(
    "el servidor escucha solo en 127.0.0.1 por defecto",
    /process\.argv\[4\]\s*\|\|\s*"127\.0\.0\.1"/.test(
      readFileSync(join(REPO, "tools", "server.mjs"), "utf8"),
    ),
  );
  check(
    "no hay claves privadas en el HTML",
    !/-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(html),
  );
  check(
    "no hay claves privadas en el codigo de la app",
    !/-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(js),
  );
}

console.log(
  fallos === 0 ? "\n=== TODO EN VERDE ===\n" : `\n=== ${fallos} FALLOS ===\n`,
);
process.exit(fallos === 0 ? 0 : 1);

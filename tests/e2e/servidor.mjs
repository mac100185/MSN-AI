/**
 * Servidor para las pruebas E2E.
 *
 * E87: esto ya NO es un servidor de pruebas, es el servidor DE VERDAD del
 * proyecto (tools/server.mjs). Antes las E2E usaban uno permisivo que
 * servia cualquier fichero del repositorio y no tenia las rutas de las
 * herramientas, y por eso se colaron fallos que solo aparecen al desplegar:
 * los ficheros nuevos del registro de herramientas daban 404 y la app no
 * arrancaba (medido el 17/12/2026 en el log de la QA).
 *
 * Con el servidor real, las E2E prueban lo que el usuario ejecuta: los
 * ficheros que se sirven (con su lista de recursos publicos), la API de los
 * chats y las rutas de las herramientas (ficheros, web, MCP).
 *
 * Se lanza en segundo plano desde tests/run.sh y se detiene al terminar.
 * Los chats van a una carpeta propia (MSN_AI_DATA_DIR): los de las pruebas
 * NO tocan los del usuario.
 */
import { spawn } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import {
  CARPETA_CHATS_E2E,
  E2E_PORT,
  REPO_ROOT,
  waitForServer,
} from "./helper_cdp.mjs";

// La carpeta de chats de las pruebas se vacia al arrancar: si no, los chats
// que dejan las pruebas anteriores se acumulan y algunas comprobaciones
// dependen de cuantos chats hay.
try {
  rmSync(CARPETA_CHATS_E2E, { recursive: true, force: true });
} catch {
  /* si no se puede borrar, se sigue (la carpeta se crea al guardar) */
}

// E89: el directorio de trabajo de las herramientas es la CARPETA DE
// TRABAJO ("workspace/"), igual que en la app real: los LLM escriben ahi y
// nunca en el codigo del proyecto (que es lo que pide el usuario).
//
// Las pruebas usan una carpeta propia (dentro de la de trabajo) para no
// ensuciar la del usuario. Se vacia al arrancar, como los chats.
const CARPETA_WORKSPACE_E2E = join(REPO_ROOT, "workspace", ".e2e");
try {
  rmSync(CARPETA_WORKSPACE_E2E, { recursive: true, force: true });
  mkdirSync(CARPETA_WORKSPACE_E2E, { recursive: true });
} catch {
  /* si no se puede preparar, el servidor la crea */
}
const entorno = {
  ...process.env,
  MSN_AI_DATA_DIR: CARPETA_CHATS_E2E,
  MSN_AI_WORKSPACE: CARPETA_WORKSPACE_E2E,
};

const proceso = spawn(
  process.execPath,
  [
    join(REPO_ROOT, "tools", "server.mjs"),
    String(E2E_PORT),
    REPO_ROOT,
    "127.0.0.1",
  ],
  { cwd: REPO_ROOT, env: entorno, stdio: ["ignore", "pipe", "pipe"] },
);

proceso.stdout.on("data", () => {});
proceso.stderr.on("data", () => {});

const listo = await waitForServer(
  `http://127.0.0.1:${E2E_PORT}/msn-ai.html`,
  15000,
);
if (!listo) {
  console.error(`el servidor de pruebas no arranco en el puerto ${E2E_PORT}`);
  process.exit(1);
}
console.log(`listo http://127.0.0.1:${E2E_PORT}`);

const cerrar = () => {
  try {
    proceso.kill("SIGTERM");
  } catch {
    /* ya estaba muerto */
  }
  setTimeout(() => process.exit(0), 300).unref();
};
process.on("SIGTERM", cerrar);
process.on("SIGINT", cerrar);

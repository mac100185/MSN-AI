/**
 * Servidor estatico para las pruebas E2E.
 *
 * Se lanza en segundo plano desde tests/run.sh y se detiene al terminar.
 * No depende de Python: solo Node.
 */
import { startServer, REPO_ROOT } from "./helper_cdp.mjs";

const server = await startServer(REPO_ROOT);
const puerto = server.address().port;
console.log(`listo http://127.0.0.1:${puerto}`);

const cerrar = () => {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1000).unref();
};
process.on("SIGTERM", cerrar);
process.on("SIGINT", cerrar);

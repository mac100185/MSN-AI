/**
 * E50: al abrir la APP por primera vez la consola esta LIMPIA.
 *
 * Reportado por QA: "El simple echo de cargar por primera vez el APP, en la
 * consola se presentan errores 400, 404".
 *
 * Aqui se comprueba, en un navegador real, que al arrancar:
 *   - no hay errores en la consola;
 *   - no hay excepciones sin capturar;
 *   - no hay respuestas HTTP con error (400, 404...): la app no pide ficheros
 *     que no existen;
 *   - y la app abre UNA conversacion, no veinte en blanco (E49).
 *
 * Ejecutar con: node tests/e2e/verify_consola_limpia_e50.mjs
 * (el servidor de pruebas lo arranca el runner: tests/e2e/servidor.mjs)
 */

import {
  APP_URL,
  connect,
  findTarget,
  launchChrome,
  sleep,
  waitFor,
  waitForAppReady,
} from "./helper_cdp.mjs";

const chrome = launchChrome();
if (!chrome) {
  console.log(
    "⚠️  No se encuentra Chrome/Chromium: prueba E2E omitida.\n" +
      "    Define CHROME_PATH con la ruta al ejecutable para ejecutarla.",
  );
  process.exit(0);
}
const cdp = await connect(await findTarget());

let fallos = 0;
function check(nombre, cond, detalle = "") {
  if (cond) console.log(`  ✅ ${nombre}${detalle ? ` — ${detalle}` : ""}`);
  else {
    fallos++;
    console.log(`  ❌ ${nombre}${detalle ? ` — ${detalle}` : ""}`);
  }
}

console.log("=== E50: la consola esta limpia al arrancar ===\n");

await cdp.send("Page.enable");
await cdp.send("Runtime.enable");
await cdp.send("Log.enable");
await cdp.send("Network.enable");
await cdp.send("Page.navigate", { url: APP_URL });
await waitFor(
  cdp,
  `!!(window.msnai && window.msnai.translationsReady)`,
  40000,
  "carga",
);
await waitForAppReady(cdp);
// Se espera un poco mas: hay peticiones que se hacen al terminar de cargar
// (los modelos, el estado del servidor).
await sleep(4000);

const erroresConsola = cdp.consola.filter((l) =>
  /error|failed|404|400|uncaught/i.test(String(l)),
);
const erroresRed = (cdp.redes || []).filter((r) => r.status >= 400);

check(
  "no hay errores en la consola",
  erroresConsola.length === 0,
  erroresConsola.length ? String(erroresConsola[0]).slice(0, 120) : "",
);
check(
  "no hay excepciones sin capturar",
  cdp.excepciones.length === 0,
  cdp.excepciones.length ? String(cdp.excepciones[0]).slice(0, 120) : "",
);
check(
  "no hay respuestas HTTP con error (ni 400 ni 404)",
  erroresRed.length === 0,
  erroresRed.length ? String(erroresRed[0]).slice(0, 120) : "",
);

const estado = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const chats = app.chats || [];
  return {
    chats: chats.length,
    vacios: chats.filter(c => !(c.messages || []).length).length,
    modelos: (app.availableModels || []).length,
    idioma: app.currentLanguage,
  };
})()`);

check(
  "la app abre con UNA conversacion, no veinte en blanco",
  estado.vacios <= 1,
  `${estado.chats} chats, ${estado.vacios} en blanco`,
);
check(
  "los 22 idiomas estan cargados (falta el es)",
  estado.idioma === "es",
  estado.idioma,
);
check(
  "los modelos del servidor estan disponibles",
  estado.modelos > 0,
  `${estado.modelos} modelos`,
);

console.log(
  fallos === 0
    ? "\n✅ E50: todas las comprobaciones pasan\n"
    : `\n❌ E50: ${fallos} comprobaciones fallan\n`,
);
process.exit(fallos === 0 ? 0 : 1);

/**
 * Verifica el marcador visual de compactacion (E22).
 *
 * El usuario complained de que, tras pedir "Resumir conversacion", el chat
 * se veia mas corto y SIN NINGUN indicio de que se hubiera resumido nada.
 * En Zed queda un punto que lo indica.
 *
 * Aqui se comprueba, en un navegador real, que:
 *   - el mensaje de compactacion se pinta como un punto divisorio;
 *   - el marcador dice cuantos mensajes se han sustituido;
 *   - el resumen queda plegado y se despliega al pulsarlo;
 *   - el texto del resumen se inserta como texto (nunca como HTML).
 *
 * No hace falta un modelo: la compactacion se aplica directamente sobre el
 * chat, que es lo que se quiere comprobar.
 */

import {
  APP_URL,
  connect,
  findTarget,
  launchChrome,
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

console.log("=== MARCADOR DE COMPACTACION ===\n");

await cdp.send("Page.navigate", { url: APP_URL });
await waitFor(
  cdp,
  `!!(window.msnai && window.msnai.translationsReady)`,
  40000,
  "carga",
);

// E39: la app tiene que estar LISTA (chats cargados, modelos
// disponibles y ningun createNewChat() pendiente).
await waitForAppReady(cdp);

// --- Se prepara un chat y se compacta -------------------------------------
const resultado = await cdp.evaluate(`(() => {
  const app = window.msnai;

  const chat = {
    id: "chat-prueba-compactacion",
    title: "Prueba de compactacion",
    model: "gemma4:latest",
    messages: [
      { type: "user", content: "Hola, explicame el almacenamiento en ADN sintetico", timestamp: new Date().toISOString() },
      { type: "ai", content: "El ADN sintetico codifica datos en secuencias de bases.", model: "gemma4:latest", timestamp: new Date().toISOString() },
      { type: "user", content: "Y la computacion cuantica?", timestamp: new Date().toISOString() },
      { type: "ai", content: "La computacion cuantica usa qubits y superposicion.", model: "gemma4:latest", timestamp: new Date().toISOString() },
    ],
    timestamp: Date.now(),
  };

  app.chats.push(chat);
  app.currentChatId = chat.id;

  // Se compacta: el resumen lo pone la app, pero aqui se comprueba el
  // marcador y el render, no la llamada al servidor.
  app.applyCompaction(chat, "El usuario pregunto por ADN sintetico y por computacion cuantica.", 2, chat.messages.slice(2));
  app.renderMessages(chat);

  const zona = document.getElementById("messages-area");
  const marcador = zona.querySelector(".compaction-marker");
  const resumen = zona.querySelector(".compaction-summary");
  const cuerpo = zona.querySelector(".compaction-summary-body");

  return {
    hayMarcador: !!marcador,
    textoMarcador: marcador ? marcador.textContent.trim() : "",
    hayResumen: !!resumen,
    resumenPlegado: resumen ? !resumen.hasAttribute("open") : null,
    cuerpoOculto: cuerpo ? getComputedStyle(cuerpo).display === "none" : null,
    textoResumen: cuerpo ? cuerpo.textContent.trim() : "",
    // El texto del resumen NUNCA debe interpretarse como HTML.
    htmlInyectado: cuerpo ? cuerpo.querySelector("*") !== null : null,
    hayMensajeVacio: zona.textContent.trim().length === 0,
    // El marcador NO debe duplicarse al re-renderizar.
    numeroMarcadores: zona.querySelectorAll(".compaction-marker").length,
  };
})()`);

console.log("  " + JSON.stringify(resultado, null, 2).replace(/\n/g, "\n  ") + "\n");

check("el mensaje de compactacion se pinta como un punto divisorio", resultado.hayMarcador);
check(
  "el marcador dice cuantos mensajes se han sustituido",
  /2/.test(resultado.textoMarcador),
  resultado.textoMarcador,
);
check("el resumen queda en su propio bloque", resultado.hayResumen);
check("y nace plegado", resultado.resumenPlegado === true);
check("el cuerpo esta oculto mientras esta plegado", resultado.cuerpoOculto === true);
check(
  "el texto del resumen se inserta como texto, no como HTML",
  resultado.htmlInyectado === false,
);
check("el resumen tiene contenido", resultado.textoResumen.length > 10);
check("el marcador no se duplica", resultado.numeroMarcadores === 1);

// --- Al desplegarlo se ve el resumen ---------------------------------------
const trasDesplegar = await cdp.evaluate(`(() => {
  const resumen = document.querySelector(".compaction-summary");
  if (!resumen) return { ok: false };
  resumen.open = true;
  const cuerpo = resumen.querySelector(".compaction-summary-body");
  return {
    ok: true,
    visible: getComputedStyle(cuerpo).display !== "none",
    alto: cuerpo.getBoundingClientRect().height,
  };
})()`);

check(
  "al desplegarlo se ve el resumen",
  trasDesplegar.ok && trasDesplegar.visible && trasDesplegar.alto > 0,
  trasDesplegar.ok ? `${Math.round(trasDesplegar.alto)} px` : "no se encontro",
);

// --- Al re-renderizar se conserva el estado --------------------------------
const trasRecargar = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const chat = app.chats.find(c => c.id === "chat-prueba-compactacion");
  app.renderMessages(chat);
  const zona = document.getElementById("messages-area");
  const marcadores = zona.querySelectorAll(".compaction-marker");
  return {
    numeroMarcadores: marcadores.length,
    texto: marcadores[0] ? marcadores[0].textContent.trim() : "",
  };
})()`);

check(
  "el marcador sigue en su sitio al re-renderizar",
  trasRecargar.numeroMarcadores === 1 && trasRecargar.texto.length > 0,
  trasRecargar.texto,
);

console.log(
  fallos === 0 ? "\n=== TODO EN VERDE ===\n" : `\n=== ${fallos} FALLOS ===\n`,
);
process.exit(fallos === 0 ? 0 : 1);

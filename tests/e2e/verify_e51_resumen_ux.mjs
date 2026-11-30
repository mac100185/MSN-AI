/**
 * E51 (30/11/2026, QA): la EXPERIENCIA DEL RESUMEN DE LA CONVERSACION.
 *
 * QA reporto tres cosas:
 *
 *  1. "Durante el tiempo de ejecucion del resumen de una sala o chat, el
 *      usuario no recibe ninguna indicacion visual o mensaje que se esta en
 *      proceso, la caja de entrada de texto sigue activa, el usuario no tiene
 *      forma de saber si el proceso a terminado."
 *  2. "Despues de aplicar el resumen, la ventana del chat dejo de funcionar
 *      correctamente, las barras de desplazamiento dejaron de funcionar."
 *  3. "En la sala de expertos cloud, en ningun momento aparecio el boton
 *      continuar" (el boton va al final de un mensaje de miles de lineas: no
 *      se ve). Por eso hay un aviso en la CABECERA.
 *
 * Aqui se comprueba, en un navegador real, que:
 *   - durante el resumen se ve el aviso y la entrada esta desactivada;
 *   - al terminar, la entrada vuelve a estar activa;
 *   - tras el resumen el array de mensajes queda en orden cronologico y el
 *     scroll de la zona de mensajes sigue FUNCIONANDO (hay contenido que
 *     desborda y el scrollTop se puede mover);
 *   - el aviso de la cabecera aparece con el numero de respuestas
 *     incompletas y lleva al mensaje que se puede continuar.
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

console.log("=== E51: EXPERIENCIA DEL RESUMEN ===\n");

await cdp.send("Page.navigate", { url: APP_URL });
await waitFor(
  cdp,
  `!!(window.msnai && window.msnai.translationsReady)`,
  40000,
  "carga",
);
await waitForAppReady(cdp);

// --- 1. Mientras se resume: aviso + entrada desactivada ----------------------
const durante = await cdp.evaluate(`(() => {
  const app = window.msnai;
  app.setCompactionInProgress(true);
  const entrada = document.getElementById("message-input");
  const boton = document.getElementById("send-button");
  const pensando = document.getElementById("ai-thinking");
  const texto = pensando ? pensando.querySelector(".thinking-dots") : null;
  return {
    entradaDesactivada: !!entrada && entrada.disabled === true,
    botonDesactivado: !!boton && boton.disabled === true,
    avisoVisible:
      !!pensando && getComputedStyle(pensando).display !== "none",
    textoAviso: texto ? texto.textContent.trim() : "",
  };
})()`);

check(
  "mientras se resume, la caja de entrada esta desactivada",
  durante.entradaDesactivada,
);
check(
  "y el boton de enviar tambien",
  durante.botonDesactivado,
);
check(
  "se ve el aviso de 'resumiendo'",
  durante.avisoVisible,
  durante.textoAviso.slice(0, 60),
);
check(
  "y el aviso dice que se esta resumiendo",
  /resumiendo/i.test(durante.textoAviso),
  durante.textoAviso.slice(0, 60),
);

// --- 2. Al terminar: la entrada vuelve a estar activa ------------------------
const despues = await cdp.evaluate(`(() => {
  const app = window.msnai;
  app.setCompactionInProgress(false);
  const entrada = document.getElementById("message-input");
  const boton = document.getElementById("send-button");
  const pensando = document.getElementById("ai-thinking");
  return {
    entradaActiva: !!entrada && entrada.disabled === false,
    botonActivo: !!boton && boton.disabled === false,
    avisoOculto: !!pensando && getComputedStyle(pensando).display === "none",
  };
})()`);

check("al terminar, la caja de entrada vuelve a estar activa", despues.entradaActiva);
check("y el boton de enviar tambien", despues.botonActivo);
check("y el aviso de 'resumiendo' desaparece", despues.avisoOculto);

// --- 3. Tras el resumen: orden cronologico y scroll operativo ---------------
const trasResumen = await cdp.evaluate(`(() => {
  const app = window.msnai;

  // Un chat con bastante contenido para que la zona de mensajes desborde.
  const ahora = Date.now();
  const iso = (ms) => new Date(ms).toISOString();
  const mensajes = [];
  for (let i = 0; i < 12; i++) {
    mensajes.push({
      type: "user",
      content: "Pregunta numero " + i + " con un texto suficientemente largo para que ocupe varias lineas en la zona de mensajes y haga desbordar la caja para poder medir el desplazamiento.",
      timestamp: iso(ahora - (12 - i) * 60000),
    });
    mensajes.push({
      type: "ai",
      model: "gemma4:latest",
      content: "Respuesta numero " + i + ". Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat.",
      timestamp: iso(ahora - (12 - i) * 60000 + 1000),
    });
  }

  const chat = {
    id: "chat-prueba-e51",
    title: "Prueba E51",
    model: "gemma4:latest",
    messages: mensajes,
    timestamp: Date.now(),
  };
  app.chats.push(chat);
  app.currentChatId = chat.id;
  app.renderMessages(chat);

  // Se compacta: el marcador lo pone la app, aqui no hace falta el modelo.
  // Se dejan MENOS mensajes de los que habia para que la zona siga
  // desbordando (el caso real de QA: el resumen se aplica a una conversacion
  // larga y el chat sigue teniendo contenido).
  const aCompactar = mensajes.slice(0, 12);
  const aConservar = mensajes.slice(12);
  app.applyCompaction(chat, "Resumen de prueba con las diez secciones.", 12, aConservar, aCompactar);

  const zona = document.getElementById("messages-area");
  const ts = chat.messages.map((m) => new Date(m.timestamp).getTime());
  let ordenado = true;
  for (let i = 1; i < ts.length; i++) {
    if (ts[i] < ts[i - 1]) ordenado = false;
  }

  // El scroll tiene que FUNCIONAR: hay contenido que desborda y se puede
  // desplazar. Antes el scroll se quedaba "clavado" y el usuario no podia
  // leer la conversacion.
  const desborda = zona.scrollHeight > zona.clientHeight + 5;
  zona.scrollTop = 0;
  const arriba = zona.scrollTop;
  zona.scrollTop = zona.scrollHeight;
  const abajo = zona.scrollTop;

  return {
    ordenado,
    numeroMensajes: chat.messages.length,
    hayMarcador: !!zona.querySelector(".compaction-marker"),
    desborda,
    arriba,
    abajo,
    scrollMax: zona.scrollHeight - zona.clientHeight,
    overflowY: getComputedStyle(zona).overflowY,
  };
})()`);

check(
  "tras el resumen, los mensajes quedan en orden cronologico",
  trasResumen.ordenado,
  `${trasResumen.numeroMensajes} mensajes`,
);
check("el marcador del resumen se pinta", trasResumen.hayMarcador);
check(
  "la zona de mensajes sigue teniendo scroll vertical",
  trasResumen.overflowY === "auto" || trasResumen.overflowY === "scroll",
  trasResumen.overflowY,
);
check(
  "y el contenido desborda (hay algo que desplazar)",
  trasResumen.desborda,
  `${Math.round(trasResumen.scrollMax)} px`,
);
check(
  "el scroll se puede mover (arriba y abajo)",
  trasResumen.abajo > trasResumen.arriba,
  `${trasResumen.arriba} -> ${trasResumen.abajo}`,
);

// --- 4. El aviso de la cabecera con las respuestas incompletas --------------
const cabecera = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const chat = app.chats.find((c) => c.id === "chat-prueba-e51");

  // E51: en la SALA DE EXPERTOS los mensajes se anaden con
  // appendMessageToDOM (no hay render completo). El aviso de la cabecera
  // tiene que actualizarse TAMBIEN en ese camino: si no, el boton
  // "Continuar" no aparece nunca (lo reporto QA el 30/11/2026).
  chat.isExpertRoom = true;
  chat.models = ["gemma4:latest"];

  // El chat se deja como estaba (sin el mensaje incompleto) y se anade UN
  // mensaje truncado por el camino de la sala, que es el que se quiere
  // comprobar.
  chat.messages.pop();

  // Primero se anade un mensaje NORMAL (para que el DOM este sincronizado).
  const normal = {
    type: "ai",
    model: "gemma4:latest",
    content: "Una respuesta completa.",
    timestamp: new Date().toISOString(),
  };
  chat.messages.push(normal);
  app.appendMessageToDOM(chat, normal, chat.messages.length - 1);

  // Y ahora el mensaje INCOMPLETO, por el mismo camino.
  const mensaje = {
    type: "ai",
    model: "gemma4:latest",
    content: "Esta respuesta se quedo a medias y se marco como incompleta.",
    truncated: true,
    timestamp: new Date().toISOString(),
  };
  chat.messages.push(mensaje);
  app.appendMessageToDOM(chat, mensaje, chat.messages.length - 1);

  const boton = document.getElementById("incomplete-responses-btn");
  const contador = document.getElementById("incomplete-responses-count");
  const visible = !!boton && getComputedStyle(boton).display !== "none";
  const numero = contador ? contador.textContent.trim() : "";

  // Al pulsarlo tiene que llevar al mensaje y pulsar su boton de Continuar.
  // Se sustituye continuarRespuesta para que la prueba no lance una
  // peticion real al modelo: lo que se comprueba es la NAVEGACION.
  let llamadoCon = null;
  const original = app.continuarRespuesta;
  app.continuarRespuesta = (chatId, indice) => {
    llamadoCon = { chatId, indice };
  };
  let llevoAlMensaje = false;
  if (boton && visible) {
    boton.click();
    llevoAlMensaje =
      !!llamadoCon &&
      chat.messages[llamadoCon.indice] &&
      chat.messages[llamadoCon.indice].truncated === true;
  }
  app.continuarRespuesta = original;

  return { visible, numero, llevoAlMensaje };
})()`);

check(
  "el aviso de la cabecera aparece cuando hay respuestas incompletas",
  cabecera.visible,
);
check(
  "y dice cuantas hay",
  cabecera.numero === "1",
  cabecera.numero,
);
check(
  "y lleva al mensaje que se puede continuar",
  cabecera.llevoAlMensaje,
);

console.log(
  fallos === 0 ? "\n=== TODO EN VERDE ===\n" : `\n=== ${fallos} FALLOS ===\n`,
);
process.exit(fallos === 0 ? 0 : 1);

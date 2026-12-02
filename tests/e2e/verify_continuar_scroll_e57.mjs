/**
 * E57: la CONTINUACION no puede congelar la app ni perder el scroll.
 *
 * Lo que reporto la QA el 02/12/2026:
 *
 *  1. "En las salas individuales, se tubo que solicitar a un llm que continue
 *     entregando su respuesta en varias oportunidades seguidas".
 *  2. "Durante el tiempo en que se pide continuar con la generacion de la
 *     respuesta del llm, las barras de desplazamiento de los objetos internos
 *     (por ejemplo donde se presenta el codigo generado por el llm) dejan de
 *     funcionar".
 *  3. El mensaje "Con este modelo esto puede tardar unos N minutos" se
 *     quedaba pegado de forma intermitente.
 *
 * Lo que se mide aqui:
 *
 *  A. El scroll INTERNO del bloque de codigo se conserva cuando la
 *     continuacion lo hace crecer (el bloque se ha re-creado, asi que su
 *     barra vuelve a 0 si no se guarda).
 *  B. La continuacion NO reconstruye el chat entero: repintar 15 mensajes
 *     cuesta 100-500 ms y deja el hilo principal bloqueado (en los logs de
 *     la QA hay 85 avisos de "hilo principal con retraso", de hasta 738 ms).
 *  C. El aviso de espera se quita al terminar la continuacion.
 *
 * Ejecutar con: node tests/e2e/verify_continuar_scroll_e57.mjs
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

let fallos = 0;
const fallosDetalle = [];
function check(nombre, cond, detalle = "") {
  if (cond) console.log(`  ✅ ${nombre}${detalle ? ` — ${detalle}` : ""}`);
  else {
    fallos++;
    fallosDetalle.push(nombre);
    console.log(`  ❌ ${nombre}${detalle ? ` — ${detalle}` : ""}`);
  }
}

console.log("=== E57: la continuacion no congela la app ni pierde el scroll ===\n");

const chrome = launchChrome();
if (!chrome) {
  console.log(
    "⚠️  No se encuentra Chrome/Chromium: prueba E2E omitida.\n" +
      "    Define CHROME_PATH con la ruta al ejecutable para ejecutarla.",
  );
  process.exit(0);
}
const cdp = await connect(await findTarget());
await cdp.send("Page.enable");
await cdp.send("Runtime.enable");
await cdp.send("Page.navigate", { url: APP_URL });
await waitFor(
  cdp,
  `!!(window.msnai && window.msnai.availableModels)`,
  40000,
  "carga",
);
await waitForAppReady(cdp).catch(() => {});

// ===================================================================
// 1. Un chat con un bloque de codigo largo
// ===================================================================
console.log("\n--- E57.1: el escenario (bloque de codigo de 400 lineas) ---\n");

const escenario = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const B = String.fromCharCode(96);
  const F = B + B + B;

  // Un bloque de codigo largo, como los que genera el modelo.
  const lineas = [];
  for (let i = 1; i <= 400; i++) {
    lineas.push("const linea" + i + " = " + i + ";");
  }
  const codigo = lineas.join("\\n");

  const id = "e57-continuar-" + Date.now();
  const modelo = app.availableModels[0].name;
  const chat = {
    id, type: "chat", isExpertRoom: false, title: "E57 continuacion",
    titleManuallySet: true, date: new Date().toISOString(),
    model: modelo, attachments: [], messages: [],
  };
  // Un chat REALISTA: la QA trabajaba con 14-36 mensajes (el que mas
  // bloqueaba el hilo principal tenia 36). El coste del repintado completo
  // depende de cuantos mensajes hay.
  for (let i = 0; i < 17; i++) {
    chat.messages.push({
      type: "user", content: "pregunta " + i, timestamp: new Date().toISOString(),
    });
    chat.messages.push({
      type: "ai", model: modelo, timestamp: new Date().toISOString(),
      content: "respuesta " + i + "\\n\\n" + F + "js\\n" +
        lineas.slice(0, 40).map((l, n) => "const v" + n + " = " + n + ";").join("\\n") +
        "\\n" + F,
    });
  }
  chat.messages.push({
    type: "user", content: "dame un fichero de ejemplo", timestamp: new Date().toISOString(),
  });
  chat.messages.push({
    type: "ai", model: modelo, timestamp: new Date().toISOString(),
    content: "Aqui tienes el fichero:\\n\\n" + F + "js\\n" + codigo + "\\n" + F,
  });
  app.chats.unshift(chat);
  app.selectChat(id);
  app.chats.find((c) => c.id === id).messages[chat.messages.length - 1].truncated = true;
  app.renderMessages(app.chats.find((c) => c.id === id));
  return { id, modelo, mensajes: chat.messages.length };
})()`);

check(
  "el chat de prueba se ha creado",
  !!escenario.id,
  `${escenario.id} (${escenario.mensajes} mensajes)`,
);

// ===================================================================
// 2. El scroll del bloque, antes y despues de la continuacion
// ===================================================================
console.log("\n--- E57.2: el scroll interno del bloque de codigo ---\n");

const antes = await cdp.evaluate(`(() => {
  const area = document.getElementById("messages-area");
  const pres = area.querySelectorAll("pre");
  if (!pres.length) return { hayBloques: false };
  const pre = pres[pres.length - 1];
  pre.scrollTop = 900;
  return {
    hayBloques: true,
    scrollTop: pre.scrollTop,
    alto: pre.scrollHeight,
    conScroll: pre.scrollHeight > pre.clientHeight,
  };
})()`);

check(
  "el bloque de codigo tiene barra de desplazamiento",
  antes.hayBloques && antes.conScroll,
  `alto=${antes.alto} scroll=${antes.scrollTop}`,
);
check(
  "el scroll se puede mover dentro del bloque",
  antes.scrollTop > 0,
  `scrollTop=${antes.scrollTop}`,
);

// Ahora la continuacion: el texto del mensaje crece (el bloque de codigo
// sigue ABIERTO y el modelo sigue escribiendo DENTRO del bloque).
const despues = await cdp.evaluate(`(async () => {
  const app = window.msnai;
  const chat = app.chats.find((c) => c.id === ${JSON.stringify(escenario.id)});
  const mensaje = chat.messages[chat.messages.length - 1];

  // El modelo sigue escribiendo en el MISMO bloque: se inserta ANTES de
  // la valla de cierre, para que el bloque CREZCA (es lo que pasa de
  // verdad al continuar una respuesta).
  const B = String.fromCharCode(96);
  const F = B + B + B;
  const cierre = "\\n" + F;
  const pos = mensaje.content.lastIndexOf(cierre);
  mensaje.content =
    mensaje.content.slice(0, pos) +
    "\\nconst masCosas = 42;\\nconst yEstas = 43;" +
    mensaje.content.slice(pos);

  // Se mide el tiempo que el hilo principal queda bloqueado de verdad:
  // un temporizador que deberia dispararse cada 16 ms. Si el repintado
  // bloquea, el retraso es el tiempo de bloqueo.
  let maxRetraso = 0;
  let ultimo = performance.now();
  const tick = () => {
    const ahora = performance.now();
    maxRetraso = Math.max(maxRetraso, ahora - ultimo - 16);
    ultimo = ahora;
  };
  const intervalo = setInterval(tick, 16);

  const t0 = performance.now();
  app.actualizarMensajeEnDOM(chat, mensaje);
  const ms = performance.now() - t0;
  clearInterval(intervalo);

  // El scroll del bloque, despues del repintado.
  const area = document.getElementById("messages-area");
  const pres = area.querySelectorAll("pre");
  const pre = pres[pres.length - 1];
  return { ms, maxRetraso, scrollTop: pre.scrollTop, bloques: pres.length };
})()`);

check(
  "el scroll del bloque se conserva al continuar (el bloque ha crecido)",
  despues.scrollTop > 0,
  `scrollTop=${despues.scrollTop} (antes ${antes.scrollTop})`,
);

// ===================================================================
// 3. El coste del repintado
// ===================================================================
console.log("\n--- E57.3: el coste de la continuacion ---\n");

check(
  "la continuacion no tarda mas de 150 ms (no congela la app)",
  despues.ms < 150,
  `${despues.ms.toFixed(1)} ms`,
);
check(
  "el hilo principal no se bloquea mas de 100 ms (la app responde)",
  despues.maxRetraso < 100,
  `retraso maximo=${despues.maxRetraso.toFixed(1)} ms`,
);

// ===================================================================
// 4. El aviso de espera se quita
// ===================================================================
console.log("\n--- E57.4: el aviso de espera ---\n");

const aviso = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const chat = app.chats.find((c) => c.id === ${JSON.stringify(escenario.id)});
  const mensaje = chat.messages[1];
  // Se simula el aviso que pone la app cuando el modelo va a tardar.
  app.setStatusNotice(chat, mensaje, "Con este modelo esto puede tardar unos 13 minutos.");
  const puesto = !!mensaje.statusNotice;
  // Y ahora la continuacion (que debe limpiarlo al terminar).
  app.actualizarMensajeEnDOM(chat, mensaje);
  return { puesto, queda: !!mensaje.statusNotice };
})()`);

check(
  "el aviso de espera se puede poner",
  aviso.puesto === true,
);
check(
  "el aviso de espera se quita al terminar la continuacion",
  aviso.queda === false,
  aviso.queda ? "el aviso sigue pegado" : "",
);

// ===================================================================
console.log(
  `\nRESULTADO: ${fallos === 0 ? "TODO EN VERDE" : fallos + " fallos"}` +
    (fallosDetalle.length ? `\nFALLOS: ${fallosDetalle.join(" | ")}` : ""),
);
process.exit(fallos === 0 ? 0 : 1);

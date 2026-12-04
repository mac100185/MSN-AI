/**
 * E43: al continuar la respuesta de una SALA, el resultado se ve y el
 * turno se cierra.
 *
 * Reproduce el fallo reportado el 28/11/2026 en la sala de expertos local:
 * "luego de solicitar que el llm continúe entregando su respuesta, el llm
 * completa su respuesta, aparecen las estadisticas, pero el modelo llm sigue
 * procesando y no termina".
 *
 * El caso que faltaba (y que el codigo viejo no cubria): si la CONTINUACION
 * tambien se queda sin presupuesto, el mensaje tiene que volver a markedarse
 * como incompleto y el boton de "Continuar" tiene que VOLVER a aparecer. Con
 * el codigo viejo, el mensaje se quedaba con "truncated: false" (sin boton)
 * aunque estuviera a medias: el usuario veia una respuesta cortada sin forma
 * de seguir y la app parecia seguir procesando.
 *
 * Se comprueba, con un servidor SIMULADO (rapido y determinista):
 *   1. La respuesta cortada muestra el boton de "Continuar".
 *   2. Al continuar, el texto nuevo APARECE en la pantalla.
 *   3. Si la continuacion se corta otra vez, el boton de "Continuar" VUELVE
 *      a aparecer y el mensaje queda marcado como incompleto.
 *   4. Al continuar por segunda vez, el texto se completa, el boton
 *      desaparece y el turno se cierra (el titulo no parpadea y el boton
 *      rojo de parar se oculta).
 *   5. El mensaje queda guardado.
 *
 * Ejecutar con: node tests/e2e/verify_continuar_sala_e43.mjs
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

console.log("=== E43: la continuacion en la sala se ve y cierra el turno ===\n");

await cdp.send("Page.navigate", { url: APP_URL });
await waitFor(
  cdp,
  `!!(window.msnai && window.msnai.availableModels && window.msnai.availableModels.length > 0)`,
  40000,
  "carga",
);
await waitForAppReady(cdp);

// --- 1. El servidor simulado -------------------------------------------------
// 1a llamada: respuesta CORTA con done_reason "length".
// 2a llamada (la 1a continuacion): ALSO se corta ("length").
// 3a llamada (la 2a continuacion): termina bien ("stop").
await cdp.evaluate(`(() => {
  window.__llamadasChat = 0;
  const original = window.fetch;
  window.fetch = async function (input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    if (url.includes('/api/chat')) {
      let body = {};
      try { body = init && init.body ? JSON.parse(init.body) : {}; } catch (e) {}
      window.__llamadasChat++;
      const n = window.__llamadasChat;
      const trozos = {
        1: 'PARTE UNO: el modelo empezo a escribir y se quedo sin presupuesto. ',
        2: 'PARTE DOS: sigue escribiendo pero tampoco le da. ',
        3: 'PARTE TRES: aqui termina de verdad.',
      };
      // La sala no tiene streaming: el texto llega de golpe. Se simula la
      // espera de un modelo LOCAL en CPU (20-30 s) para poder comprobar que
      // hay una senal de que el modelo esta escribiendo.
      await new Promise((r) => setTimeout(r, window.__espera || 0));
      const cuerpo = JSON.stringify({
        model: body.model || 'modelo',
        message: { content: trozos[n] || 'EXTRA', thinking: '' },
        done: true,
        done_reason: n < 3 ? 'length' : 'stop',
        eval_count: 100,
        eval_duration: 1000000000,
        prompt_eval_count: 10,
        total_duration: 2000000000,
      });
      return new Response(cuerpo, {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (url.includes('/api/show')) {
      return new Response(JSON.stringify({ thinking: null }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return original.apply(this, arguments);
  };
  return true;
})()`);

// --- 2. Se crea la sala y se manda un mensaje --------------------------------
//
// E65: el modelo se elige de forma DETERMINISTA y se busca uno LOCAL.
//
// Esta prueba comprueba el boton MANUAL de "Continuar". En los modelos de
// la nube la app continua sola (E65: la respuesta cortada se completa sin
// que el usuario pulse nada), asi que el boton no aparece y la prueba
// mediria otra cosa.
//
// Antes se usaba "availableModels[0]" (el primero de la lista): en una
// maquina con modelos cloud instalados, ese era un modelo de nube y la
// prueba fallaba por el motivo anterior. Ahora se busca un local y, si no
// hay ninguno, se usa un nombre local sintetico (la peticion esta
// interceptada: no se llama a ningun servidor de verdad).
const modelo = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const nombre = (app.availableModels.find((m) => !/[:\\-]cloud$/.test(m.name)) || {}).name
    || 'modelo-local-de-prueba';
  const id = 'room-e43-' + Date.now();
  app.chats.unshift({
    id, type: 'expert-room', isExpertRoom: true, title: 'Sala E43',
    models: [nombre], model: nombre,
    messages: [], attachments: [],
  });
  app.selectChat(id);
  return nombre;
})()`);

console.log(`  (modelo de la sala: ${modelo})\n`);

await cdp.evaluate(`(() => {
  const app = window.msnai;
  const chat = app.chats.find((c) => c.title === 'Sala E43');
  chat.messages.push({
    type: 'user', content: 'escribe algo largo', timestamp: new Date().toISOString(),
  });
  const input = document.getElementById('message-input');
  input.value = 'escribe algo largo';
  document.getElementById('send-button').click();
  return true;
})()`);

/** Lee el estado del chat y de la pantalla. */
const ESTADO = `(() => {
  const app = window.msnai;
  const chat = app.chats.find((c) => c.title === 'Sala E43');
  const m = chat.messages.find((x) => x.type === 'ai');
  // OJO: ".message-ai" es el SPAN de la cabecera (el nombre del modelo).
  // El texto de la respuesta vive en el DIV hermano ".message-content".
  const contenidos = document.querySelectorAll('.message .message-content');
  const el = contenidos.length ? contenidos[contenidos.length - 1] : null;
  return {
    contenido: m ? m.content : '',
    truncado: m ? !!m.truncated : null,
    motivo: m ? (m.truncatedReason || null) : null,
    textoEnPantalla: el ? el.textContent : '',
    hayBotonContinuar: !!document.querySelector('.message-truncated-btn'),
    tituloResponde: !!document.querySelector('.chat-title.ai-responding'),
    botonParar: (() => {
      const b = document.getElementById('detener-respuesta-ia-btn');
      return b ? b.style.display !== 'none' : false;
    })(),
    guardado: (() => {
      try {
        return (localStorage.getItem('msnai-chats') || '').includes('PARTE');
      } catch (e) { return false; }
    })(),
    llamadas: window.__llamadasChat,
  };
})()`;

// --- 3. Primera respuesta: cortada ------------------------------------------
const hayBoton = await waitFor(
  cdp,
  `!!document.querySelector('.message-truncated-btn')`,
  60000,
  "el boton de Continuar",
).then(
  () => true,
  () => false,
);
check("la respuesta cortada ofrece el boton de Continuar", hayBoton);

if (!hayBoton) {
  console.log("\n❌ No se pudo seguir: no aparece el boton de Continuar.");
  process.exit(1);
}

const estado1 = await cdp.evaluate(ESTADO);
check(
  "el turno ha terminado (el chat no esta respondiendo)",
  !estado1.tituloResponde && !estado1.botonParar,
  `titulo=${estado1.tituloResponde} parar=${estado1.botonParar}`,
);
check("el mensaje esta marcado como incompleto", estado1.truncado === true);

// --- 4. Primera continuacion: se corta OTRA VEZ -----------------------------
await cdp.evaluate(`(() => {
  window.__espera = 1500;
  const b = document.querySelector('.message-truncated-btn');
  if (b) b.click();
  return true;
})()`);

// Mientras la continuacion esta en marcha tiene que haber una senal de que
// el modelo esta escribiendo (en la sala no hay streaming).
await sleep(500);
const durante = await cdp.evaluate(`(() => {
  const el = document.querySelector('.message-continuation-progress');
  return {
    visible: !!el,
    texto: el ? el.textContent : '',
  };
})()`);
check(
  "durante la continuacion se avisa de que el modelo esta escribiendo",
  durante.visible,
  durante.texto,
);
check(
  "y el aviso tiene texto (no es un elemento vacio)",
  (durante.texto || "").trim().length > 0,
  JSON.stringify(durante.texto),
);

// Se espera a que la continuacion termine (y no solo a que empiece a
// llegar texto: si se midiera a medias, la prueba seria fragil).
await sleep(400);
await waitFor(
  cdp,
  `(() => {
     const app = window.msnai;
     const chat = app.chats.find((c) => c.title === 'Sala E43');
     if (!chat) return false;
     const m = chat.messages.find((x) => x.type === 'ai');
     if (!(m && m.content && m.content.includes('PARTE DOS'))) return false;
     return !app.isChatBusy(chat.id);
   })()`,
  30000,
  "la continuacion",
).catch(() => {});

const estado2 = await cdp.evaluate(ESTADO);
check(
  "la continuacion aparece en la pantalla",
  estado2.textoEnPantalla.includes("PARTE DOS"),
  estado2.textoEnPantalla.includes("PARTE DOS")
    ? ""
    : JSON.stringify(estado2.textoEnPantalla.slice(-70)),
);
check(
  "y si se vuelve a cortar, el boton de Continuar REAPARECE",
  estado2.hayBotonContinuar,
  `boton=${estado2.hayBotonContinuar}`,
);
check(
  "el mensaje vuelve a estar marcado como incompleto",
  estado2.truncado === true && estado2.motivo === "length",
  `truncated=${estado2.truncado} motivo=${estado2.motivo}`,
);

// --- 5. Segunda continuacion: termina bien ----------------------------------
await cdp.evaluate(`(() => {
  const b = document.querySelector('.message-truncated-btn');
  if (b) b.click();
  return true;
})()`);

await waitFor(
  cdp,
  `(() => {
     const app = window.msnai;
     const chat = app.chats.find((c) => c.title === 'Sala E43');
     const m = chat.messages.find((x) => x.type === 'ai');
     if (!(m && m.content && m.content.includes('PARTE TRES'))) return false;
     return !app.isChatBusy(chat.id);
   })()`,
  30000,
  "la segunda continuacion",
).catch(() => {});

const estado3 = await cdp.evaluate(ESTADO);
check(
  "el texto completo esta en la pantalla",
  estado3.textoEnPantalla.includes("PARTE TRES"),
  JSON.stringify(estado3.textoEnPantalla.slice(-70)),
);
check(
  "el boton de Continuar desaparece",
  !estado3.hayBotonContinuar,
);
check(
  "el mensaje ya no esta truncado",
  estado3.truncado === false,
  `truncated=${estado3.truncado}`,
);
check(
  "el titulo deja de parpadear (el turno se ha cerrado)",
  !estado3.tituloResponde,
);
check(
  "y el boton rojo de parar se oculta",
  !estado3.botonParar,
);
check(
  "el mensaje queda guardado",
  estado3.guardado,
);
check(
  "se hicieron las tres llamadas al servidor",
  estado3.llamadas === 3,
  `llamadas=${estado3.llamadas}`,
);

console.log(
  fallos === 0
    ? "\n=== TODO EN VERDE ===\n"
    : `\n=== ${fallos} COMPROBACIONES FALLIDAS ===\n`,
);
process.exit(fallos === 0 ? 0 : 1);

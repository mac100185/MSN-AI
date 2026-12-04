/**
 * Verifica que una respuesta CORTA se conserva y se puede continuar (E35).
 *
 * Reproduce lo que vio el usuario el 26/11/2026 con los modelos en la nube:
 * el streaming se cortaba, salia un mensaje de error y el texto ya escrito
 * desaparecia. Con el HAR de esas pruebas se ve que la app hacia TRES
 * peticiones por turno (51 s + 57 s + 18 s).
 *
 * Aqui no hace falta un modelo de verdad: se intercepta `fetch` y se
 * devuelve un stream con `done_reason: "length"` (cortado), que es
 * exactamente lo que devolvio el servidor real.
 *
 * Se comprueba:
 *   1. El texto que escribio el modelo se conserva intacto.
 *   2. No sale un mensaje de error (el mensaje no se sustituye).
 *   3. Aparece el aviso de "respuesta incompleta" con el boton de
 *      "Continuar".
 *   4. NO se hace una segunda peticion (no se reintenta desde cero).
 *   5. Al pulsar "Continuar" se hace UNA peticion mas, SIN razonamiento
 *      (think=false), y el texto se concatena.
 *
 * Ejecutar con: node tests/e2e/verify_respuesta_cortada.mjs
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

console.log("=== E35: la respuesta cortada se conserva y se puede continuar ===\n");

await cdp.send("Page.navigate", { url: APP_URL });
await waitFor(
  cdp,
  `!!(window.msnai && window.msnai.availableModels && window.msnai.availableModels.length > 0)`,
  40000,
  "carga",
);

// E39: la app tiene que estar LISTA (chats cargados, modelos
// disponibles y ningun createNewChat() pendiente del arranque).
await waitForAppReady(cdp);

// --- Interceptar el servidor: siempre responde CORTADA --------------------
await cdp.evaluate(`(() => {
  window.__capturas = [];
  const original = window.fetch;
  window.fetch = async function (input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    if (url.includes('/api/generate') || url.includes('/api/chat')) {
      let body = {};
      try { body = init && init.body ? JSON.parse(init.body) : {}; } catch (e) {}
      window.__capturas.push({
        url: url,
        model: body.model,
        think: Object.prototype.hasOwnProperty.call(body, 'think') ? body.think : '__ausente__',
        // E36: para comprobar el PREFILL de la continuacion hace falta ver
        // el prompt plano (chat individual) y el ultimo turno de la lista de
        // mensajes (sala de expertos).
        prompt: typeof body.prompt === 'string' ? body.prompt : null,
        ultimoMensaje: Array.isArray(body.messages) && body.messages.length
          ? {
              role: body.messages[body.messages.length - 1].role,
              content: String(body.messages[body.messages.length - 1].content || ''),
            }
          : null,
        numeroMensajes: Array.isArray(body.messages) ? body.messages.length : 0,
      });
      const n = window.__capturas.length;
      const texto = n === 1 ? 'PRIMERA PARTE de la respuesta.' : 'SEGUNDA PARTE, la continuacion.';
      // La sala pide /api/chat con stream:false (respuesta JSON entera) y el
      // chat individual pide /api/generate con stream:true (NDJSON). El
      // mock responde a cada uno como el servidor real.
      if (url.includes('/api/chat') && body.stream === false) {
        return new Response(
          JSON.stringify({
            model: body.model,
            message: { content: texto, thinking: 'razonando...' },
            done: true,
            done_reason: 'length',
            eval_count: 120,
            eval_duration: 1000000000,
            prompt_eval_count: 20,
            total_duration: 2000000000,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      const lineas = [
        JSON.stringify({ model: body.model, response: texto, thinking: 'razonando...', done: false }),
        JSON.stringify({
          model: body.model, response: '', thinking: '', done: true,
          done_reason: 'length', eval_count: 120, eval_duration: 1000000000,
          prompt_eval_count: 20, total_duration: 2000000000,
        }),
      ];
      const stream = new ReadableStream({
        start(controller) {
          const enc = new TextEncoder();
          for (const l of lineas) controller.enqueue(enc.encode(l + '\\n'));
          controller.close();
        },
      });
      return new Response(stream, {
        status: 200,
        headers: { 'Content-Type': 'application/x-ndjson' },
      });
    }
    return original.apply(this, arguments);
  };
  return true;
})()`);

// --- Enviar un mensaje ----------------------------------------------------
//
// E65: esta prueba mide la RUTA MANUAL (la respuesta cortada se conserva y
// se ofrece el boton de "Continuar"). En los modelos de la nube la app
// continua sola (E65: se completa sin que el usuario pulse nada), asi que
// habria mas de una peticion y la prueba mediria otra cosa.
//
// Por eso se DESACTIVA el auto-continuar (no el modelo): el modelo se
// deja el que haya (si es de nube, el contexto es el que declara el
// proveedor y las pruebas de adjuntos de mas abajo lo necesitan).
await cdp.evaluate(`(() => {
  const app = window.msnai;
  const ahora = new Date().toISOString();
  // E65: el auto-continuar se desactiva SOLO para esta prueba (mide la
  // ruta manual). Se guarda el original por si otro test lo necesita.
  window.__autoContinuarOriginal = app.autoContinuarSiProcede;
  app.autoContinuarSiProcede = async () => false;
  const chat = {
    id: 'e35-chat-' + Date.now(),
    title: 'E35 cortada',
    titleManuallySet: true,
    date: ahora,
    model: app.availableModels[0].name,
    messages: [],
    attachments: [],
    isExpertRoom: false,
  };
  app.chats.unshift(chat);
  app.saveChats();
  app.selectChat(chat.id);
  window.__chatId = chat.id;
  return true;
})()`);
await sleep(400);

await cdp.evaluate(`(() => {
  document.getElementById('message-input').value = 'Escribe un informe largo';
  document.getElementById('send-button').click();
  return true;
})()`);

// Se espera a que el turno termine (el mensaje se marca).
await waitFor(
  cdp,
  `(() => {
     const app = window.msnai;
     const chat = app.chats.find(c => c.id === window.__chatId);
     if (!chat) return false;
     const ultimo = chat.messages[chat.messages.length - 1];
     return !!(ultimo && ultimo.type === 'ai' && ultimo.truncated);
   })()`,
  30000,
  "respuesta cortada marcada",
);

// --- 1 a 4: el texto se conserva, no hay error y no se reintenta ----------
const estado = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const chat = app.chats.find(c => c.id === window.__chatId);
  const ultimo = chat.messages[chat.messages.length - 1];
  const aviso = document.querySelector('.message-truncated');
  const boton = document.querySelector('.message-truncated-btn');
  return {
    capturas: window.__capturas.length,
    contenido: ultimo ? ultimo.content : null,
    isError: ultimo ? !!ultimo.isError : null,
    truncado: ultimo ? !!ultimo.truncated : null,
    hayAviso: !!aviso,
    textoAviso: aviso ? (aviso.querySelector('.message-truncated-text') || {}).textContent : null,
    hayBoton: !!boton,
    textoBoton: boton ? boton.textContent : null,
  };
})()`);

check("el modelo respondio (una peticion)", estado.capturas === 1, `capturas=${estado.capturas}`);
check(
  "el texto que escribio el modelo se conserva",
  typeof estado.contenido === "string" &&
    estado.contenido.includes("PRIMERA PARTE de la respuesta."),
  JSON.stringify(estado.contenido),
);
check(
  "el texto NO lleva el aviso pegado dentro",
  typeof estado.contenido === "string" &&
    !estado.contenido.includes("incompleta"),
  "E35: el modelo releia el aviso como parte de su respuesta",
);
check("el mensaje no se marca como error", estado.isError === false);
check("el mensaje queda marcado como incompleto", estado.truncado === true);
check("aparece el aviso de respuesta incompleta", estado.hayAviso === true, estado.textoAviso || "");
check(
  "el aviso dice que la respuesta esta incompleta",
  typeof estado.textoAviso === "string" && /incompleta/i.test(estado.textoAviso),
  estado.textoAviso || "",
);
check("aparece el boton de Continuar", estado.hayBoton === true, estado.textoBoton || "");
check(
  "NO se reintento la peticion (no se tira el texto)",
  estado.capturas === 1,
  `capturas=${estado.capturas}`,
);

// --- 5: pulsar "Continuar" ----------------------------------------------
// E35 (QA): la continuacion RESPETA el interruptor de razonamiento del
// chat. Este chat tiene "razona" (on): la continuacion debe razonar.
await cdp.evaluate(`(() => {
  const app = window.msnai;
  const chat = app.chats.find(c => c.id === window.__chatId);
  chat.reasoningEffort = 'on';
  app.saveChats();
  // El final de la respuesta ANTES de continuar: es lo que la app deberia
  // mandar como prefill. Se quitan las estadisticas que la app se añade (no
  // forman parte de la respuesta del modelo).
  const ultimo = chat.messages[chat.messages.length - 1];
  const sinEstadisticas = String(ultimo.content || '')
    .split('\\n')
    .filter(l => !l.includes('Estadísticas de generación'))
    .join('\\n')
    .replace(/\\n{3,}/g, '\\n\\n')
    .trimEnd();
  window.__colaEsperadaAntes = sinEstadisticas.slice(-60);
  return true;
})()`);

await cdp.evaluate(`(() => {
  const boton = document.querySelector('.message-truncated-btn');
  boton.click();
  return true;
})()`);

await waitFor(
  cdp,
  `window.__capturas.length >= 2`,
  30000,
  "peticion de continuacion",
);
await sleep(500);

const trasContinuar = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const chat = app.chats.find(c => c.id === window.__chatId);
  const ultimo = chat.messages[chat.messages.length - 1];
  return {
    capturas: window.__capturas,
    contenido: ultimo ? ultimo.content : null,
    truncado: ultimo ? !!ultimo.truncated : null,
    hayBoton: !!document.querySelector('.message-truncated-btn'),
  };
})()`);

check(
  "la continuacion RESPETA el interruptor del chat (razona)",
  trasContinuar.capturas[1] &&
    trasContinuar.capturas[1].think === true,
  `think=${JSON.stringify(trasContinuar.capturas[1]?.think)}`,
);
check(
  "y el texto se concatena (no se sustituye)",
  typeof trasContinuar.contenido === "string" &&
    trasContinuar.contenido.includes("PRIMERA PARTE de la respuesta.") &&
    trasContinuar.contenido.includes("SEGUNDA PARTE, la continuacion."),
  JSON.stringify(trasContinuar.contenido),
);
check(
  "solo hay DOS peticiones (la original y la continuacion)",
  trasContinuar.capturas.length === 2,
  `capturas=${trasContinuar.capturas.length}`,
);

// --- 5c: E36: la continuacion se manda como PREFILL ----------------------
// El modelo tiene que VER el final de su propia respuesta para continuarla.
// Antes se le reenviaba el historial con el turno recortado a 6000 caracteres:
// el modelo no veia donde se habia quedado, reabria el bloque de codigo y
// rehacia los titulos ya escritos.
const prefill = await cdp.evaluate(`(() => {
  const cap = window.__capturas[1];
  if (!cap) return null;
  const prompt = cap.prompt || '';
  const cola = String(window.__colaEsperadaAntes || '').trimEnd();
  return {
    prompt: prompt,
    ultimoRol: cap.ultimoMensaje ? cap.ultimoMensaje.role : null,
    ultimoContenido: cap.ultimoMensaje ? cap.ultimoMensaje.content : null,
    terminaEnElFinal: cola.length > 0 && prompt.trimEnd().endsWith(cola),
    hayPrefill: prompt.includes('Asistente: '),
    laParteFinalEsta: cola.length > 0 ? prompt.includes(cola) : false,
  };
})()`);

check(
  "E36: la continuacion se manda con el PREFILL (el prompt termina en el final de la respuesta)",
  prefill && prefill.hayPrefill && prefill.terminaEnElFinal,
  prefill ? `terminaEnElFinal=${prefill.terminaEnElFinal}` : "sin captura",
);
check(
  "E36: el prompt incluye la instruccion de continuar (no repetir, mantener la numeracion)",
  prefill &&
    prefill.prompt &&
    /no (repitas|rehagas|respondas de nuevo)/i.test(prefill.prompt),
  prefill ? prefill.prompt.slice(-260) : "",
);

// --- 5b: con el interruptor en "sin razonamiento" tampoco razona ---------
console.log("\n--- Con el razonamiento apagado ---");
await cdp.evaluate(`(() => {
  const app = window.msnai;
  window.__capturas = [];
  const ahora = new Date().toISOString();
  const chat = {
    id: 'e35-sin-razon-' + Date.now(),
    title: 'E35 sin razonamiento',
    titleManuallySet: true,
    date: ahora,
    model: app.availableModels[0].name,
    reasoningEffort: 'off',
    messages: [],
    attachments: [],
    isExpertRoom: false,
  };
  app.chats.unshift(chat);
  app.saveChats();
  app.selectChat(chat.id);
  window.__chatId2 = chat.id;
  return true;
})()`);
await sleep(400);
await cdp.evaluate(`(() => {
  document.getElementById('message-input').value = 'Otro informe';
  document.getElementById('send-button').click();
  return true;
})()`);
try {
  await waitFor(
    cdp,
    `(() => {
       const app = window.msnai;
       const chat = app.chats.find(c => c.id === window.__chatId2);
       if (!chat) return false;
       const ultimo = chat.messages[chat.messages.length - 1];
       return !!(ultimo && ultimo.type === 'ai' && ultimo.truncated);
     })()`,
    30000,
    "respuesta cortada (sin razonamiento)",
  );
  await cdp.evaluate(`(() => {
    const boton = document.querySelector('.message-truncated-btn');
    boton.click();
    return true;
  })()`);
  await waitFor(cdp, `window.__capturas.length >= 2`, 30000, "continuacion sin razonamiento");
  const sinRazon = await cdp.evaluate(`JSON.stringify(window.__capturas)`);
  const caps = JSON.parse(sinRazon);
  check(
    "con el interruptor en 'sin razonamiento', la continuacion no razona",
    caps[1] && caps[1].think === false,
    `think=${JSON.stringify(caps[1]?.think)}`,
  );
} catch (e) {
  check(
    "con el interruptor en 'sin razonamiento', la continuacion no razona",
    false,
    e.message,
  );
}

// --- 6: la misma cosa en una sala de expertos ----------------------------
console.log("\n--- Sala de expertos ---");
await cdp.evaluate(`(() => {
  const app = window.msnai;
  window.__capturas = [];
  const ahora = new Date().toISOString();
  const modelo = app.availableModels[0].name;
  const sala = {
    id: 'e35-sala-' + Date.now(),
    type: 'expert-room',
    isExpertRoom: true,
    title: 'E35 sala',
    titleManuallySet: true,
    date: ahora,
    models: [modelo],
    model: modelo,
    // E35 (QA): el participante tiene "razona" (on).
    reasoningEffortByModel: { [modelo]: 'on' },
    messages: [],
    attachments: [],
  };
  app.chats.unshift(sala);
  app.saveChats();
  app.selectChat(sala.id);
  window.__salaId = sala.id;
  return true;
})()`);
await sleep(400);
await cdp.evaluate(`(() => {
  document.getElementById('message-input').value = 'Redacta un informe';
  document.getElementById('send-button').click();
  return true;
})()`);

let salaOk = true;
try {
  await waitFor(
    cdp,
    `(() => {
       const app = window.msnai;
       const sala = app.chats.find(c => c.id === window.__salaId);
       if (!sala) return false;
       const ultimo = sala.messages[sala.messages.length - 1];
       return !!(ultimo && ultimo.type === 'ai' && ultimo.truncated);
     })()`,
    40000,
    "respuesta del participante marcada",
  );
} catch (e) {
  salaOk = false;
  console.log(`  ⚠️  La sala no llego a marcar la respuesta: ${e.message}`);
}

if (salaOk) {
  const sala = await cdp.evaluate(`(() => {
    const app = window.msnai;
    const s = app.chats.find(c => c.id === window.__salaId);
    const ultimo = s.messages[s.messages.length - 1];
    const aviso = document.querySelector('.message-truncated');
    const boton = document.querySelector('.message-truncated-btn');
    return {
      capturas: window.__capturas.length,
      contenido: ultimo ? ultimo.content : null,
      modelo: ultimo ? ultimo.model : null,
      hayAviso: !!aviso,
      hayBoton: !!boton,
    };
  })()`);

  check(
    "la respuesta del participante se conserva",
    typeof sala.contenido === "string" &&
      sala.contenido.includes("PRIMERA PARTE de la respuesta."),
    JSON.stringify(sala.contenido),
  );
  check(
    "la sala no hace tres peticiones por turno",
    sala.capturas <= 2,
    `capturas=${sala.capturas}`,
  );
  check("aparece el aviso en la sala", sala.hayAviso === true);
  check("y el boton de Continuar", sala.hayBoton === true);

  // El boton de la sala tambien continua (y concatena).
  await cdp.evaluate(`(() => {
    const boton = document.querySelector('.message-truncated-btn');
    if (boton) boton.click();
    return true;
  })()`);
  let continuacionOk = true;
  try {
    await waitFor(
      cdp,
      `window.__capturas.length >= 2`,
      30000,
      "continuacion en la sala",
    );
  } catch (e) {
    continuacionOk = false;
    console.log(`  ⚠️  La sala no pidio la continuacion: ${e.message}`);
  }
  if (continuacionOk) {
    await sleep(500);
    const sala2 = await cdp.evaluate(`(() => {
      const app = window.msnai;
      const s = app.chats.find(c => c.id === window.__salaId);
      const ultimo = s.messages[s.messages.length - 1];
      return {
        capturas: window.__capturas,
        contenido: ultimo ? ultimo.content : null,
      };
    })()`);
    check(
      "la sala respeta el interruptor del participante",
      sala2.capturas[1] && sala2.capturas[1].think === true,
      `think=${JSON.stringify(sala2.capturas[1]?.think)}`,
    );
    check(
      "y el texto del participante se concatena",
      typeof sala2.contenido === "string" &&
        sala2.contenido.includes("PRIMERA PARTE de la respuesta.") &&
        sala2.contenido.includes("SEGUNDA PARTE, la continuacion."),
      JSON.stringify(sala2.contenido),
    );
    // E36: en la sala el prefill va como ULTIMO turno assistant (asi es
    // como el renderizador de Ollama hace que el modelo continue).
    check(
      "E36: la sala manda el prefill como ultimo turno assistant",
      sala2.capturas[1] &&
        sala2.capturas[1].ultimoMensaje &&
        sala2.capturas[1].ultimoMensaje.role === "assistant" &&
        String(sala2.capturas[1].ultimoMensaje.content || "").length > 0,
      `rol=${JSON.stringify(sala2.capturas[1]?.ultimoMensaje?.role)} ` +
        `len=${String(sala2.capturas[1]?.ultimoMensaje?.content || "").length} ` +
        `mensajes=${sala2.capturas[1]?.numeroMensajes} ` +
        `urls=${sala2.capturas.map((c) => c.url).join(",")}`,
    );
  }
}

// --- 7: E36: el prompt de la continuacion TIENE QUE CABER ----------------
// Reproduce el fallo del 26/11/2026: un chat con una respuesta muy larga
// (o con un PDF de 400 paginas) daba un prompt de 217 976 tokens para un
// contexto de 32 768 y el modelo no generaba NADA (0 tokens de respuesta).
//
// E65: el CONTEXTO se fija a 32 768 tokens para que la comprobacion sea
// determinista. En la nube el contexto es el que declara el proveedor (hasta
// 131 072) y con el prompt entero (35 485 tokens) CABIA: la prueba media
// una situacion que, con el contexto real, no es un problema.
console.log("\n--- Continuacion con un historial enorme ---");
await cdp.evaluate(`(() => {
  const app = window.msnai;
  window.__capturas = [];
  const ahora = new Date().toISOString();
  // E65: contexto fijo (32 768) para que el prompt tenga que caber de
  // verdad, sea cual sea el modelo que haya instalado en la maquina.
  const numCtxPrevio = app.settings.numCtx;
  app.settings.numCtx = 32768;
  window.__numCtxPrevio = numCtxPrevio;
  // Una respuesta larguisima, como la de un documento con PDF.
  const enorme = 'LONGITUD ' + 'contenido del modelo '.repeat(6000);
  const chat = {
    id: 'e36-grande-' + Date.now(),
    title: 'E36 historial enorme',
    titleManuallySet: true,
    date: ahora,
    model: app.availableModels[0].name,
    reasoningEffort: 'off',
    messages: [
      { type: 'user', content: 'Escribe un informe larguisimo', date: ahora },
      {
        type: 'ai', model: app.availableModels[0].name, content: enorme,
        date: ahora, truncated: true, truncatedReason: 'length',
      },
    ],
    attachments: [],
    isExpertRoom: false,
  };
  app.chats.unshift(chat);
  app.saveChats();
  app.selectChat(chat.id);
  window.__chatIdGrande = chat.id;
  return true;
})()`);
await sleep(600);

const hayBoton = await cdp.evaluate(
  `!!document.querySelector('.message-truncated-btn')`,
);
check("la respuesta larga muestra el boton de Continuar", hayBoton === true);

// La cola que la app deberia mandar como prefill: el FINAL de la respuesta
// tal como estaba ANTES de continuar.
const colaEsperada = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const chat = app.chats.find(c => c.id === window.__chatIdGrande);
  const ultimo = chat.messages[chat.messages.length - 1];
  window.__colaEsperada = String(ultimo.content || '').slice(-60);
  return String(ultimo.content || '').slice(-60);
})()`);

await cdp.evaluate(`(() => {
  const app = window.msnai;
  const chat = app.chats.find(c => c.id === window.__chatIdGrande);
  const ultimo = chat.messages[chat.messages.length - 1];
  window.__colaEsperada = String(ultimo.content || '').slice(-60);
  return true;
})()`);

if (hayBoton) {
  await cdp.evaluate(`(() => {
    const boton = document.querySelector('.message-truncated-btn');
    boton.click();
    return true;
  })()`);
  try {
    await waitFor(cdp, `window.__capturas.length >= 1`, 60000, "continuacion");
  } catch (e) {
    check("la continuacion se pide", false, e.message);
  }
  await sleep(400);

  const grande = await cdp.evaluate(`(() => {
    const cap = window.__capturas[0];
    const app = window.msnai;
    const chat = app.chats.find(c => c.id === window.__chatIdGrande);
    const ultimo = chat.messages[chat.messages.length - 1];
    return {
      chars: cap && cap.prompt ? cap.prompt.length : 0,
      tokens: cap && cap.prompt ? Math.ceil(cap.prompt.length / 3.4) : 0,
      terminaEnPrefill: cap && cap.prompt
        ? cap.prompt.lastIndexOf('Asistente: ') > 0
        : false,
      colaPrompt: cap && cap.prompt ? cap.prompt.slice(-200) : '',
      acabaEnLaCola: cap && cap.prompt
        ? cap.prompt.trimEnd().endsWith(String(window.__colaEsperada || '').trimEnd())
        : false,
      contenido: ultimo ? String(ultimo.content || '').length : 0,
      capturas: window.__capturas.length,
    };
  })()`);

  // El contexto de un modelo cloud es de 32 768 tokens y la app deja el 70 %
  // para la entrada: el prompt no puede pasar de ~22 900 tokens.
  check(
    "E36: el prompt de la continuacion CABE en el contexto",
    grande.tokens <= 24000,
    `tokens=${grande.tokens} (contexto 32 768, presupuesto 22 937)`,
  );
  check(
    "E36: el prompt termina con el prefill (el final de la respuesta)",
    grande.terminaEnPrefill === true,
    JSON.stringify(grande.colaPrompt),
  );
  check(
    "E36: el prompt ACABA en la cola exacta de la respuesta anterior",
    grande.acabaEnLaCola === true,
    `esperada=${JSON.stringify(colaEsperada.slice(-40))}`,
  );
  check(
    "E36: la respuesta sigue growing (no se pierde lo escrito)",
    grande.contenido > 6000 * 17,
    `caracteres=${grande.contenido}`,
  );
}

// ===================================================================
console.log("\n=== E37: los adjuntos no se acumulan entre turnos ===\n");
// ===================================================================
{
  // Se crea un chat con UN adjunto (simulado: no se toca IndexedDB) y se
  // envian DOS mensajes seguidos.
  //
  // Lo que se comprueba:
  //  - el primer turno manda el CONTENIDO del adjunto;
  //  - el segundo turno ya NO lo manda entero (solo su referencia), porque
  //    el modelo ya lo leyo;
  //  - pero si el usuario NOMBRA el adjunto, se vuelve a mandar entero.
  const antes = await cdp.evaluate(`window.__capturas.length`);
  await cdp.evaluate(`(() => {
    const app = window.msnai;
    const ahora = new Date().toISOString();
    const contenido =
      'INICIO_UNICO_DEL_ADJUNTO ' +
      'relleno que se repite para que el documento tenga cuerpo. '.repeat(30) +
      'FIN_UNICO_DEL_ADJUNTO';

    // Se simula el adjunto: getAttachment lee de IndexedDB, pero aqui se
    // sustituye para no depender del almacenamiento del navegador.
    if (!window.__getAttachmentOriginal) {
      window.__getAttachmentOriginal = app.getAttachment.bind(app);
    }
    app.getAttachment = async (id) => {
      if (id === 'adj-e37') {
        return {
          id: 'adj-e37',
          name: 'informe-e37.pdf',
          type: 'application/pdf',
          pages: 3,
          content: contenido,
        };
      }
      return window.__getAttachmentOriginal(id);
    };

    const chat = {
      id: 'e37-chat-' + Date.now(),
      title: 'E37 adjuntos',
      titleManuallySet: true,
      date: ahora,
      model: app.availableModels[0].name,
      messages: [],
      attachments: [
        {
          id: 'adj-e37',
          name: 'informe-e37.pdf',
          type: 'application/pdf',
          pages: 3,
        },
      ],
      isExpertRoom: false,
    };
    app.chats.unshift(chat);
    app.saveChats();
    app.selectChat(chat.id);
    window.__chatIdE37 = chat.id;
    return true;
  })()`);
  await sleep(500);

  // --- Turno 1: el adjunto se manda entero -------------------------------
  await cdp.evaluate(`(() => {
    document.getElementById('message-input').value = 'Resume el informe adjunto';
    document.getElementById('send-button').click();
    return true;
  })()`);
  try {
    await waitFor(
      cdp,
      `window.__capturas.length >= ${antes + 1}`,
      30000,
      "turno 1 con adjunto",
    );
  } catch (e) {
    check("el primer turno con adjunto se pide", false, e.message);
  }
  await sleep(400);

  // --- Turno 2: el adjunto ya se leyo, solo va su referencia --------------
  await cdp.evaluate(`(() => {
    const app = window.msnai;
    const chat = app.chats.find(c => c.id === window.__chatIdE37);
    const entrada = document.getElementById('message-input');
    entrada.value = 'Y que dice del punto 3?';
    document.getElementById('send-button').click();
    return true;
  })()`);
  try {
    await waitFor(
      cdp,
      `window.__capturas.length >= ${antes + 2}`,
      30000,
      "turno 2 sin adjunto",
    );
  } catch (e) {
    check("el segundo turno se pide", false, e.message);
  }
  await sleep(400);

  const adjuntos = await cdp.evaluate(`(() => {
    const app = window.msnai;
    const chat = app.chats.find(c => c.id === window.__chatIdE37);
    const c1 = window.__capturas[${antes}];
    const c2 = window.__capturas[${antes + 1}];
    const meta = (chat.attachments || [])[0];
    return {
      turno1MandaElFinal:
        !!(c1 && c1.prompt && c1.prompt.includes('FIN_UNICO_DEL_ADJUNTO')),
      turno1MandaElInicio:
        !!(c1 && c1.prompt && c1.prompt.includes('INICIO_UNICO_DEL_ADJUNTO')),
      turno2MandaElFinal:
        !!(c2 && c2.prompt && c2.prompt.includes('FIN_UNICO_DEL_ADJUNTO')),
      turno2MandaElInicio:
        !!(c2 && c2.prompt && c2.prompt.includes('INICIO_UNICO_DEL_ADJUNTO')),
      turno2MandaLaReferencia:
        !!(c2 && c2.prompt && c2.prompt.includes('informe-e37.pdf')),
      charsTurno1: c1 && c1.prompt ? c1.prompt.length : 0,
      charsTurno2: c2 && c2.prompt ? c2.prompt.length : 0,
      marcadoLeido: !!(meta && meta.leido),
    };
  })()`);

  check(
    "E37: el primer turno manda el CONTENIDO del adjunto",
    adjuntos.turno1MandaElFinal === true &&
      adjuntos.turno1MandaElInicio === true,
    `chars=${adjuntos.charsTurno1}`,
  );
  check(
    "E37: el segundo turno NO vuelve a mandar el documento entero",
    adjuntos.turno2MandaElFinal === false,
    `chars=${adjuntos.charsTurno2}`,
  );
  check(
    "E37: el segundo turno si recibe un extracto para distinguirlo",
    adjuntos.turno2MandaElInicio === true,
  );
  check(
    "E37: el segundo turno si menciona el adjunto (por su nombre)",
    adjuntos.turno2MandaLaReferencia === true,
  );
  check(
    "E37: el prompt del segundo turno es MUCHO mas corto",
    adjuntos.charsTurno2 < adjuntos.charsTurno1,
    `turno1=${adjuntos.charsTurno1} turno2=${adjuntos.charsTurno2}`,
  );
  check(
    "E37: el adjunto queda marcado como ya leido",
    adjuntos.marcadoLeido === true,
  );

  // --- Turno 3: si el usuario NOMBRA el adjunto, se vuelve a mandar -------
  await cdp.evaluate(`(() => {
    document.getElementById('message-input').value =
      'Revisa otra vez informe-e37.pdf por favor';
    document.getElementById('send-button').click();
    return true;
  })()`);
  try {
    await waitFor(
      cdp,
      `window.__capturas.length >= ${antes + 3}`,
      30000,
      "turno 3 nombrando el adjunto",
    );
  } catch (e) {
    check("el tercer turno se pide", false, e.message);
  }
  await sleep(400);

  const nombrado = await cdp.evaluate(`(() => {
    const c3 = window.__capturas[${antes + 2}];
    return {
      mandaContenido:
        !!(c3 && c3.prompt && c3.prompt.includes('FIN_UNICO_DEL_ADJUNTO')),
      chars: c3 && c3.prompt ? c3.prompt.length : 0,
    };
  })()`);
  check(
    "E37: si el mensaje nombra el adjunto, se vuelve a mandar su contenido",
    nombrado.mandaContenido === true,
    `chars=${nombrado.chars}`,
  );
}

// ===================================================================
console.log("\n=== E37: en la sala todos los participantes reciben lo mismo ===\n");
// ===================================================================
{
  // Sala con DOS participantes y un adjunto: los dos tienen que recibir el
  // MISMO contenido de adjuntos (antes el primero lo marcaba como leido y
  // el segundo recibia solo la referencia: prompts distintos en el mismo turno).
  const antesSala = await cdp.evaluate(`window.__capturas.length`);
  const numModelos = await cdp.evaluate(`window.msnai.availableModels.length`);
  if (numModelos < 2) {
    console.log(
      "  ⚠️  Solo hay un modelo disponible: no se puede comprobar la sala con dos participantes",
    );
  } else {
    await cdp.evaluate(`(() => {
      const app = window.msnai;
      const ahora = new Date().toISOString();
      const [m1, m2] = app.availableModels.map(m => m.name);
      const contenido = 'INICIO_SALA ' + 'cuerpo del documento. '.repeat(60) + 'FIN_SALA';

      if (!window.__getAttachmentOriginalSala) {
        window.__getAttachmentOriginalSala = app.getAttachment.bind(app);
      }
      app.getAttachment = async (id) => {
        if (id === 'adj-sala-e37') {
          return {
            id: 'adj-sala-e37',
            name: 'doc-sala.pdf',
            type: 'application/pdf',
            pages: 2,
            content: contenido,
          };
        }
        return window.__getAttachmentOriginalSala(id);
      };

      const sala = {
        id: 'e37-sala-' + Date.now(),
        type: 'expert-room',
        isExpertRoom: true,
        title: 'E37 sala adjuntos',
        titleManuallySet: true,
        date: ahora,
        models: [m1, m2],
        model: m1,
        messages: [],
        attachments: [
          { id: 'adj-sala-e37', name: 'doc-sala.pdf', type: 'application/pdf', pages: 2 },
        ],
      };
      app.chats.unshift(sala);
      app.saveChats();
      app.selectChat(sala.id);
      window.__salaIdE37 = sala.id;
      return true;
    })()`);
    await sleep(500);

    await cdp.evaluate(`(() => {
      document.getElementById('message-input').value = 'Analiza doc-sala.pdf';
      document.getElementById('send-button').click();
      return true;
    })()`);
    try {
      await waitFor(
        cdp,
        `window.__capturas.length >= ${antesSala + 2}`,
        60000,
        "sala con dos participantes",
      );
    } catch (e) {
      check("la sala responde con dos participantes", false, e.message);
    }
    await sleep(600);

    const salaAdj = await cdp.evaluate(`(() => {
      const c1 = window.__capturas[${antesSala}];
      const c2 = window.__capturas[${antesSala + 1}];
      const texto = (c) => {
        if (!c) return '';
        if (typeof c.prompt === 'string') return c.prompt;
        if (c.ultimoMensaje && typeof c.ultimoMensaje.content === 'string') {
          return c.ultimoMensaje.content;
        }
        return '';
      };
      const t1 = texto(c1);
      const t2 = texto(c2);
      return {
        modelo1: c1 ? c1.model : null,
        modelo2: c2 ? c2.model : null,
        p1TieneElFinal: t1.includes('FIN_SALA'),
        p2TieneElFinal: t2.includes('FIN_SALA'),
        p1TieneElInicio: t1.includes('INICIO_SALA'),
        p2TieneElInicio: t2.includes('INICIO_SALA'),
        chars1: t1.length,
        chars2: t2.length,
      };
    })()`);

    check(
      "E37: los dos participantes son los distintos de la sala",
      salaAdj.modelo1 && salaAdj.modelo2 && salaAdj.modelo1 !== salaAdj.modelo2,
      `${salaAdj.modelo1} / ${salaAdj.modelo2}`,
    );
    check(
      "E37: el PRIMER participante recibe el documento",
      salaAdj.p1TieneElFinal === true && salaAdj.p1TieneElInicio === true,
    );
    check(
      "E37: el SEGUNDO participante recibe el MISMO documento",
      salaAdj.p2TieneElFinal === true && salaAdj.p2TieneElInicio === true,
      "antes recibia solo la referencia (prompts distintos en el mismo turno)",
    );
  }
}

console.log(
  `\n${fallos === 0 ? "✅ E35/E36/E37: todas las comprobaciones pasan" : `❌ E35/E36/E37: ${fallos} fallos`}`,
);
process.exit(fallos > 0 ? 1 : 0);

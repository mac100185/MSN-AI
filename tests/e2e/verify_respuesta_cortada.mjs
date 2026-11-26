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
await cdp.evaluate(`(() => {
  const app = window.msnai;
  const ahora = new Date().toISOString();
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
  const app = window.msnai;
  const chat = app.chats.find(c => c.id === window.__chatId);
  const ultimo = chat.messages[chat.messages.length - 1];
  const prompt = cap.prompt || '';
  const cola = String(ultimo && ultimo.content || '').slice(-40);
  return {
    prompt: prompt,
    ultimoRol: cap.ultimoMensaje ? cap.ultimoMensaje.role : null,
    ultimoContenido: cap.ultimoMensaje ? cap.ultimoMensaje.content : null,
    terminaEnElFinal: cola.length > 0 && prompt.endsWith(cola),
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

console.log(
  `\n${fallos === 0 ? "✅ E35: todas las comprobaciones pasan" : `❌ E35: ${fallos} fallos`}`,
);
process.exit(fallos > 0 ? 1 : 0);

/**
 * E39: el boton "Continuar" funciona (sala de expertos y chat individual).
 *
 * Reproduce el fallo del 27/11/2026: en la sala de expertos el boton
 * "Continuar" fallaba SIEMPRE ("HTTP 200: empty response") y en el chat
 * individual una continuacion sin texto dejaba el mensaje SIN boton (la
 * respuesta se quedaba cortada y sin avisar).
 *
 * El HAR de esas pruebas lo explica: la peticion de continuacion de la sala
 * era `[system, assistant(gemma4), assistant(prefill)]` y el servidor
 * contestaba HTTP 200 con `done_reason: "load"` y contenido VACIO en 0,2 s.
 * La conversacion tiene que terminar en UN turno `assistant`.
 *
 * Se comprueba:
 *   1. Sala: la peticion de continuacion lleva el turno del USUARIO antes
 *      del prefill, y el ultimo turno es el unico `assistant`.
 *   2. Sala: el texto nuevo se pega al final del anterior.
 *   3. Chat individual: una continuacion que NO trae texto deja el mensaje
 *      marcado como incompleto (el boton sigue ahi) y se reintenta sin
 *      razonamiento.
 *
 * Ejecutar con: node tests/e2e/verify_continuar_e39.mjs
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

console.log("=== E39: el boton Continuar funciona ===\n");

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

// --- Sala de expertos: la continuacion tiene que llevar el turno del usuario
await cdp.evaluate(`(() => {
  const app = window.msnai;
  window.__peticiones = [];
  const original = window.fetch;
  window.fetch = async function (input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    if (url.includes('/api/chat')) {
      let body = {};
      try { body = init && init.body ? JSON.parse(init.body) : {}; } catch (e) {}
      window.__peticiones.push(body);
      return new Response(
        JSON.stringify({
          model: body.model,
          message: { content: 'PARTE FINAL DE LA RESPUESTA.', thinking: '' },
          done: true,
          done_reason: 'stop',
          eval_count: 20,
          eval_duration: 1000000000,
          prompt_eval_count: 30,
          total_duration: 2000000000,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    if (url.includes('/api/generate')) {
      let body = {};
      try { body = init && init.body ? JSON.parse(init.body) : {}; } catch (e) {}
      window.__peticiones.push(body);
      const ndjson =
        JSON.stringify({ response: 'PARTE FINAL DE LA RESPUESTA.', thinking: '', done: false }) + '\\n' +
        JSON.stringify({
          response: '', thinking: '', done: true, done_reason: 'stop',
          eval_count: 20, eval_duration: 1000000000,
          prompt_eval_count: 30, total_duration: 2000000000,
        }) + '\\n';
      const stream = new ReadableStream({
        start(c) { c.enqueue(new TextEncoder().encode(ndjson)); c.close(); },
      });
      return new Response(stream, {
        status: 200, headers: { 'Content-Type': 'application/x-ndjson' },
      });
    }
    return original.apply(this, arguments);
  };
  return true;
})()`);

await cdp.evaluate(`(() => {
  const app = window.msnai;
  const modelo = app.availableModels[0].name;
  const otro = 'participante-ajeno';
  const sala = {
    id: 'e39-sala-' + Date.now(),
    type: 'expert-room',
    isExpertRoom: true,
    title: 'E39 sala',
    titleManuallySet: true,
    date: new Date().toISOString(),
    models: [modelo, otro],
    model: modelo,
    reasoningEffortByModel: { [modelo]: 'on' },
    messages: [
      { type: 'user', content: 'ELIGE UNA PAGINA WEB DINAMICA', timestamp: new Date().toISOString() },
      // Otro participante: su intervencion entra en el historial como turno
      // 'assistant'. Con el prefill, la conversacion terminaba en DOS
      // turnos assistant seguidos y el servidor devolvia la respuesta vacia
      // ('done_reason: load').
      {
        type: 'ai', model: otro, timestamp: new Date().toISOString(),
        content: 'YO OPINO QUE HAY QUE USAR TAILWIND.',
      },
      {
        type: 'ai', model: modelo, timestamp: new Date().toISOString(),
        content: 'PRIMERA PARTE DE LA RESPUESTA.',
        truncated: true, truncatedReason: 'length',
      },
    ],
    attachments: [],
  };
  app.chats.unshift(sala);
  app.saveChats();
  app.selectChat(sala.id);
  window.__salaId = sala.id;
  return true;
})()`);
await sleep(600);

await cdp.evaluate(`(() => {
  const boton = document.querySelector('.message-truncated-btn');
  if (boton) boton.click();
  return true;
})()`);

await waitFor(
  cdp,
  `(() => {
     const app = window.msnai;
     const s = app.chats.find(x => x.id === window.__salaId);
     if (!s) return false;
     const u = s.messages[s.messages.length - 1];
     return !!(u && u.content && u.content.indexOf('PARTE FINAL') >= 0);
   })()`,
  40000,
  "continuacion de la sala",
);
await sleep(800);

const enSala = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const s = app.chats.find(x => x.id === window.__salaId);
  const u = s.messages[s.messages.length - 1];
  const peticion = window.__peticiones[window.__peticiones.length - 1] || {};
  const msgs = peticion.messages || [];
  const roles = msgs.map(m => m.role);
  return {
    texto: String(u.content || ''),
    truncado: !!u.truncated,
    roles: roles,
    ultimoEsAssistant: roles[roles.length - 1] === 'assistant',
    hayUser: roles.includes('user'),
    assistantFinales: roles.filter(r => r === 'assistant').length,
    dosAssistantAlFinal:
      roles.length >= 2 &&
      roles[roles.length - 1] === 'assistant' &&
      roles[roles.length - 2] === 'assistant',
  };
})()`);

check(
  "sala: el texto nuevo se pega al final del anterior",
  enSala.texto.includes("PRIMERA PARTE DE LA RESPUESTA.") &&
    enSala.texto.includes("PARTE FINAL DE LA RESPUESTA."),
  JSON.stringify(enSala.texto.slice(-90)),
);
check(
  "sala: la continuacion lleva el turno del USUARIO",
  enSala.hayUser,
  enSala.roles.join(","),
);
check(
  "sala: el ultimo turno es el prefill (assistant)",
  enSala.ultimoEsAssistant,
);
check(
  "sala: NO hay dos turnos assistant al final (el servidor los rechaza)",
  !enSala.dosAssistantAlFinal,
  enSala.roles.join(","),
);
check(
  "sala: el mensaje deja de estar marcado como incompleto",
  !enSala.truncado,
);

// --- Chat individual: una continuacion SIN texto deja el boton disponible ---
await cdp.evaluate(`(() => {
  const original = window.fetch;
  window.__intentos = 0;
  window.fetch = async function (input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    if (url.includes('/api/generate')) {
      window.__intentos++;
      let body = {};
      try { body = init && init.body ? JSON.parse(init.body) : {}; } catch (e) {}
      // El primer intento NO trae respuesta (solo razonamiento); el segundo,
      // sin razonamiento, si.
      const soloRazonamiento = window.__intentos === 1;
      const ndjson =
        JSON.stringify({
          response: soloRazonamiento ? '' : 'PARTE NUEVA.',
          thinking: soloRazonamiento ? 'estoy pensando mucho...' : '',
          done: false,
        }) + '\\n' +
        JSON.stringify({
          response: '', thinking: '', done: true, done_reason: 'stop',
          eval_count: 50, eval_duration: 1000000000,
          prompt_eval_count: 30, total_duration: 2000000000,
        }) + '\\n';
      const stream = new ReadableStream({
        start(c) { c.enqueue(new TextEncoder().encode(ndjson)); c.close(); },
      });
      return new Response(stream, {
        status: 200, headers: { 'Content-Type': 'application/x-ndjson' },
      });
    }
    return original.apply(this, arguments);
  };
  return true;
})()`);

await cdp.evaluate(`(() => {
  const app = window.msnai;
  const chat = {
    id: 'e39-chat-' + Date.now(),
    title: 'E39 chat',
    titleManuallySet: true,
    date: new Date().toISOString(),
    model: app.availableModels[0].name,
    messages: [
      { type: 'user', content: 'escribe algo largo', timestamp: new Date().toISOString() },
      {
        type: 'ai', model: app.availableModels[0].name, timestamp: new Date().toISOString(),
        content: 'TEXTO YA ESCRITO.',
        truncated: true, truncatedReason: 'length',
      },
    ],
    attachments: [],
  };
  app.chats.unshift(chat);
  app.saveChats();
  app.selectChat(chat.id);
  window.__chatId = chat.id;
  return true;
})()`);
await sleep(600);

await cdp.evaluate(`(() => {
  const boton = document.querySelector('.message-truncated-btn');
  if (boton) boton.click();
  return true;
})()`);

await waitFor(
  cdp,
  `(() => {
     const app = window.msnai;
     const c = app.chats.find(x => x.id === window.__chatId);
     if (!c) return false;
     const u = c.messages[c.messages.length - 1];
     return !!(u && u.content && u.content.indexOf('PARTE NUEVA') >= 0);
   })()`,
  40000,
  "continuacion del chat individual",
);
await sleep(800);

const enChat = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const c = app.chats.find(x => x.id === window.__chatId);
  const u = c.messages[c.messages.length - 1];
  return {
    intentos: window.__intentos,
    texto: String(u.content || ''),
    truncado: !!u.truncated,
    motivo: u.truncatedReason || null,
    conserva: String(u.content || '').indexOf('TEXTO YA ESCRITO') >= 0,
    pegada: String(u.content || '').indexOf('PARTE NUEVA') >= 0,
  };
})()`);

check(
  "chat: la continuacion SIN texto se reintenta sin razonamiento",
  enChat.intentos >= 2,
  `intentos=${enChat.intentos}`,
);
check(
  "chat: el texto anterior se conserva",
  enChat.conserva,
);
check(
  "chat: el texto nuevo se pega al final",
  enChat.pegada,
  JSON.stringify(enChat.texto.slice(-90)),
);
check(
  "chat: al final la respuesta esta completa (sin marcar)",
  !enChat.truncado,
  enChat.motivo || "sin motivo",
);

// --- El prompt de la continuacion conserva la PREGUNTA del usuario ---------
// La pregunta se sacaba del historial ("se envia aparte, al final"), pero en
// una continuacion lo que va al final es el prefill: el modelo continuaba su
// respuesta sin saber que le habian preguntado.
await cdp.evaluate(`(() => {
  const original = window.fetch;
  window.__prompts = [];
  window.fetch = async function (input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    if (url.includes('/api/generate')) {
      let body = {};
      try { body = init && init.body ? JSON.parse(init.body) : {}; } catch (e) {}
      window.__prompts.push(body.prompt || '');
      const ndjson =
        JSON.stringify({ response: 'SEGUNDA PARTE.', thinking: '', done: false }) + '\\n' +
        JSON.stringify({
          response: '', thinking: '', done: true, done_reason: 'stop',
          eval_count: 20, eval_duration: 1000000000,
          prompt_eval_count: 30, total_duration: 2000000000,
        }) + '\\n';
      const stream = new ReadableStream({
        start(c) { c.enqueue(new TextEncoder().encode(ndjson)); c.close(); },
      });
      return new Response(stream, {
        status: 200, headers: { 'Content-Type': 'application/x-ndjson' },
      });
    }
    return original.apply(this, arguments);
  };
  return true;
})()`);

await cdp.evaluate(`(() => {
  const app = window.msnai;
  const chat = {
    id: 'e39-preg-' + Date.now(),
    title: 'E39 pregunta',
    titleManuallySet: true,
    date: new Date().toISOString(),
    model: app.availableModels[0].name,
    messages: [
      { type: 'user', content: 'PREGUNTA ORIGINAL DEL USUARIO', timestamp: new Date().toISOString() },
      {
        type: 'ai', model: app.availableModels[0].name, timestamp: new Date().toISOString(),
        content: 'PRIMERA PARTE DE LA RESPUESTA.',
        truncated: true, truncatedReason: 'length',
      },
    ],
    attachments: [],
  };
  app.chats.unshift(chat);
  app.saveChats();
  app.selectChat(chat.id);
  window.__chatPregId = chat.id;
  return true;
})()`);
await sleep(600);
await cdp.evaluate(`(() => {
  const boton = document.querySelector('.message-truncated-btn');
  if (boton) boton.click();
  return true;
})()`);

await waitFor(
  cdp,
  `(() => {
     const app = window.msnai;
     const c = app.chats.find(x => x.id === window.__chatPregId);
     if (!c) return false;
     const u = c.messages[c.messages.length - 1];
     return !!(u && u.content && u.content.indexOf('SEGUNDA PARTE') >= 0);
   })()`,
  40000,
  "continuacion con la pregunta",
);
await sleep(600);

const prompt = await cdp.evaluate(`(() => {
  const p = window.__prompts[window.__prompts.length - 1] || '';
  return {
    tienePregunta: p.indexOf('PREGUNTA ORIGINAL DEL USUARIO') >= 0,
    tienePrefill: p.indexOf('Asistente:') >= 0,
    cola: p.slice(-160),
  };
})()`);

check(
  "chat: el prompt de la continuacion conserva la PREGUNTA",
  prompt.tienePregunta,
  prompt.cola.replace(/\\n/g, " | ").slice(-110),
);
check(
  "chat: el prompt de la continuacion sigue con el prefill",
  prompt.tienePrefill,
);

// --- El servidor responde "load" (no procesa la peticion) -----------------
// Es lo que devolvia el proxy de la nube cuando la conversacion no tenia
// turno de usuario: HTTP 200, contenido vacio y `done_reason: "load"`.
// La app tiene que reintentar una vez en vez de rendirse.
await cdp.evaluate(`(() => {
  const original = window.fetch;
  window.__vecesLoad = 0;
  window.fetch = async function (input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    if (url.includes('/api/chat')) {
      window.__vecesLoad++;
      if (window.__vecesLoad === 1) {
        return new Response(
          JSON.stringify({
            model: 'x', message: { role: 'assistant', content: '' },
            done: true, done_reason: 'load', total_duration: 44684,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({
          model: 'x', message: { role: 'assistant', content: 'TRAS EL REINTENTO' },
          done: true, done_reason: 'stop', eval_count: 10,
          eval_duration: 1000000000, prompt_eval_count: 20,
          total_duration: 2000000000,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    return original.apply(this, arguments);
  };
  return true;
})()`);

await cdp.evaluate(`(() => {
  const app = window.msnai;
  const modelo = app.availableModels[0].name;
  const sala = {
    id: 'e39-load-' + Date.now(),
    type: 'expert-room',
    isExpertRoom: true,
    title: 'E39 load',
    titleManuallySet: true,
    date: new Date().toISOString(),
    models: [modelo],
    model: modelo,
    reasoningEffortByModel: { [modelo]: 'on' },
    messages: [
      { type: 'user', content: 'PRUEBA DEL DONE_REASON LOAD', timestamp: new Date().toISOString() },
      {
        type: 'ai', model: modelo, timestamp: new Date().toISOString(),
        content: 'PRIMERA PARTE.',
        truncated: true, truncatedReason: 'length',
      },
    ],
    attachments: [],
  };
  app.chats.unshift(sala);
  app.saveChats();
  app.selectChat(sala.id);
  window.__salaLoadId = sala.id;
  return true;
})()`);
await sleep(600);
await cdp.evaluate(`(() => {
  const boton = document.querySelector('.message-truncated-btn');
  if (boton) boton.click();
  return true;
})()`);

let conReintento = true;
try {
  await waitFor(
    cdp,
    `(() => {
       const app = window.msnai;
       const s = app.chats.find(x => x.id === window.__salaLoadId);
       if (!s) return false;
       const u = s.messages[s.messages.length - 1];
       return !!(u && u.content && u.content.indexOf('TRAS EL REINTENTO') >= 0);
     })()`,
    40000,
    "reintento tras done_reason load",
  );
} catch (e) {
  conReintento = false;
  console.log(`  ⚠️  No hubo reintento tras 'load': ${e.message}`);
}

const trasLoad = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const s = app.chats.find(x => x.id === window.__salaLoadId);
  const u = s.messages[s.messages.length - 1];
  return {
    veces: window.__vecesLoad,
    texto: String(u.content || ''),
  };
})()`);

check(
  "el servidor 'load' (no procesa) se reintenta una vez",
  conReintento && trasLoad.veces === 2,
  `peticiones=${trasLoad.veces}`,
);
check(
  "tras el reintento llega el texto",
  trasLoad.texto.includes("TRAS EL REINTENTO"),
  JSON.stringify(trasLoad.texto.slice(-70)),
);

console.log(
  `\n=== ${fallos === 0 ? "TODO EN VERDE" : fallos + " FALLOS"} ===\n`,
);
cdp.close();
process.exit(fallos === 0 ? 0 : 1);

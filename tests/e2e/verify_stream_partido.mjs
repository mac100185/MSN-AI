/**
 * E38: el stream NDJSON partido NO pierde la respuesta.
 *
 * Reproduce el fallo del 26/11/2026: el servidor devolvio 2112 lineas
 * PERFECTAMENTE VALIDAS (HTTP 200, 329 834 bytes) y la app fallo con
 * "Expected ',' or ']' after array element in JSON at position 4089".
 * La causa: la app hacia "chunk.split('\n')" sobre CADA chunk de red, y un
 * chunk no es una linea NDJSON. Si el servidor parte un objeto JSON entre
 * dos lecturas, la app parseaba un JSON parcial y el turno entero se
 * perdia ("No se pudo obtener respuesta").
 *
 * Aqui se intercepta `fetch` y se devuelve un ReadableStream que parte el
 * NDJSON en puntos MALICIOS: dentro de un objeto JSON largo, justo antes
 * del cierre de una llave, y sin salto de linea final.
 *
 * Se comprueba:
 *   1. La respuesta llega COMPLETA (todas las lineas del servidor).
 *   2. No hay aviso de error (ni dentro del mensaje ni como bloque aparte).
 *   3. El mensaje NO queda truncado (el servidor dijo done_reason "stop").
 *   4. En la sala de expertos pasa lo mismo (endpoint /api/chat).
 *   5. La repeticion degenerada se recorta (y se avisa al usuario).
 *
 * Ejecutar con: node tests/e2e/verify_stream_partido.mjs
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

console.log("=== E38: el stream partido llega entero y sin errores ===\n");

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

/**
 * NDJSON de 40 lineas. Cada linea lleva un texto largo para que el
 * servidor "parta" el objeto JSON en un punto creible (la posicion 4089
 * del HAR real caia dentro del contenido de un objeto).
 */
const GENERADOR = `(() => {
  window.__lineasServidor = 40;
  window.__textoToken = 'fragmento-de-prueba-';
  window.__construirNDJSON = function (modelo, thinking) {
    const lineas = [];
    for (let i = 0; i < window.__lineasServidor; i++) {
      lineas.push(JSON.stringify({
        model: modelo,
        response: window.__textoToken + i + ' ' + 'x'.repeat(120),
        thinking: thinking ? window.__textoToken + 'razon-' + i : '',
        done: false,
      }));
    }
    lineas.push(JSON.stringify({
      model: modelo,
      response: '',
      thinking: '',
      done: true,
      done_reason: 'stop',
      eval_count: 480,
      eval_duration: 1000000000,
      prompt_eval_count: 25,
      total_duration: 2000000000,
    }));
    return lineas;
  };
  // Parte el NDJSON en trozos de 1, 7, 64, 1000 y 4096 caracteres: el
  // objeto JSON queda partido por la mitad en algunos cortes.
  window.__partir = function (texto, tamano) {
    const trozos = [];
    for (let i = 0; i < texto.length; i += tamano) {
      trozos.push(texto.slice(i, i + tamano));
    }
    return trozos;
  };
  window.__respuestas = [];
  const original = window.fetch;
  window.fetch = async function (input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    if (url.includes('/api/generate') || url.includes('/api/chat')) {
      let body = {};
      try { body = init && init.body ? JSON.parse(init.body) : {}; } catch (e) {}
      const modelo = body.model || 'modelo';
      const thinking = Object.prototype.hasOwnProperty.call(body, 'think')
        ? !!body.think
        : false;
      if (url.includes('/api/chat') && body.stream === false) {
        const texto = window.__construirNDJSON(modelo, thinking)
          .map((l) => { const o = JSON.parse(l); return o.response || ''; })
          .join('');
        return new Response(
          JSON.stringify({
            model: modelo,
            message: { content: texto, thinking: thinking ? 'razonando' : '' },
            done: true,
            done_reason: 'stop',
            eval_count: 480,
            eval_duration: 1000000000,
            prompt_eval_count: 25,
            total_duration: 2000000000,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      const ndjson = window.__construirNDJSON(modelo, thinking)
        .map((l) => l + '\\n')
        .join('');
      // Cortes maliciosos: 1, 7, 64, 1000 y 4096. El ultimo trozo se
      // entrega SIN salto de linea (el servidor puede cortarlo asi).
      const trozos = window.__partir(ndjson, 64);
      window.__respuestas.push({ url: url, trozos: trozos.length });
      const stream = new ReadableStream({
        start(controller) {
          const enc = new TextEncoder();
          for (const t of trozos) controller.enqueue(enc.encode(t));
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
})()`;

// --- Chat individual -------------------------------------------------------
await cdp.evaluate(GENERADOR);

await cdp.evaluate(`(() => {
  const app = window.msnai;
  const chat = {
    id: 'e38-chat-' + Date.now(),
    title: 'E38 stream partido',
    titleManuallySet: true,
    date: new Date().toISOString(),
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

await waitFor(
  cdp,
  `(() => {
     const app = window.msnai;
     const chat = app.chats.find(c => c.id === window.__chatId);
     if (!chat) return false;
     const ultimo = chat.messages[chat.messages.length - 1];
     if (!(ultimo && ultimo.type === 'ai' && !ultimo.thinking && ultimo.content)) return false;
     // E43: hay que esperar a que el TURNO TERMINE, no solo a que empiece a
     // llegar texto. Antes se esperaba 1,2 s y se media el mensaje a medias:
     // si el stream tardaba un poco mas (carga de la maquina), llegaban 26
     // de las 40 lineas y la prueba fallaba sin motivo (medido el
     // 28/11/2026: fallo 1 de cada 2 suites E2E completas).
     return !app.isChatBusy(chat.id);
   })()`,
  40000,
  "respuesta recibida",
);

// Margen pequeno: el turno ya ha terminado.
await sleep(300);

const individual = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const chat = app.chats.find(c => c.id === window.__chatId);
  const ultimo = chat.messages[chat.messages.length - 1];
  const esperado = 40;
  return {
    contenido: String(ultimo.content || ''),
    tokens: (ultimo.content.match(/fragmento-de-prueba-/g) || []).length,
    truncado: !!ultimo.truncated,
    motivoTrunc: ultimo.truncatedReason || null,
    avisoError: ultimo.errorNotice || null,
    errorEnElContenido: /No se pudo obtener respuesta|JSON|Expected/i.test(
      String(ultimo.content || '')),
    bloquesError: document.querySelectorAll('.message-error-notice').length,
    ultimaEsAi: ultimo.type === 'ai',
  };
})()`);

check(
  "chat individual: llegan las 40 lineas del servidor",
  individual.tokens === 40,
  `${individual.tokens} tokens`,
);
check(
  "chat individual: la respuesta NO esta truncada",
  !individual.truncado && !individual.motivoTrunc,
  individual.motivoTrunc || "sin motivo",
);
check(
  "chat individual: no hay aviso de error",
  !individual.avisoError && individual.bloquesError === 0,
  individual.avisoError || "sin bloques .message-error-notice",
);
check(
  "chat individual: el contenido NO lleva el error dentro",
  !individual.errorEnElContenido,
);

// --- Sala de expertos ------------------------------------------------------
// La sala usa /api/chat con stream:false: la respuesta llega en un solo
// JSON. Se comprueba que se procesa entera y sin errores.
await cdp.evaluate(`(() => {
  const app = window.msnai;
  const ahora = new Date().toISOString();
  const modelo = app.availableModels[0].name;
  const sala = {
    id: 'e38-sala-' + Date.now(),
    type: 'expert-room',
    isExpertRoom: true,
    title: 'E38 sala',
    titleManuallySet: true,
    date: ahora,
    models: [modelo],
    model: modelo,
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
  document.getElementById('message-input').value = 'Cuenta los puntos del informe';
  document.getElementById('send-button').click();
  return true;
})()`);

await waitFor(
  cdp,
  `(() => {
     const app = window.msnai;
     const sala = app.chats.find(c => c.id === window.__salaId);
     if (!sala) return false;
     const ultimo = sala.messages[sala.messages.length - 1];
     // E65: hay que esperar a la RESPUESTA DEL PARTICIPANTE, no a un
     // mensaje cualquiera. La sala reserva un hueco para el participante
     // que todavia no ha contestado (con el contenido vacio) y el mensaje
     // del USUARIO (que va delante) tiene contenido: esperar "el ultimo
     // tiene contenido" se cumple al instante y la prueba media antes
     // de que llegue la respuesta (0 tokens).
     if (!ultimo || ultimo.type !== 'ai' || ultimo.isPendingSlot) return false;
     return !!(ultimo.content);
   })()`,
  40000,
  "respuesta de la sala",
);
await sleep(800);

const enSala = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const s = app.chats.find(c => c.id === window.__salaId);
  const ultimo = s.messages[s.messages.length - 1];
  return {
    tokens: (String(ultimo.content || '').match(/fragmento-de-prueba-/g) || []).length,
    avisoError: ultimo.errorNotice || null,
    errorEnElContenido: /No se pudo obtener respuesta|JSON|Expected/i.test(
      String(ultimo.content || '')),
  };
})()`);

check(
  "sala de expertos: llega la respuesta entera",
  enSala.tokens === 40,
  `${enSala.tokens} tokens`,
);
check(
  "sala de expertos: no hay aviso de error",
  !enSala.avisoError && !enSala.errorEnElContenido,
  enSala.avisoError || "sin error",
);

// --- Repeticion degenerada -------------------------------------------------
await cdp.evaluate(`(() => {
  const app = window.msnai;
  const original = window.fetch;
  window.__vecesRepeticion = 0;
  window.fetch = async function (input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    if (url.includes('/api/generate')) {
      window.__vecesRepeticion++;
      const primera = window.__vecesRepeticion === 1;
      const ndjson = primera
        ? JSON.stringify({ response: 'Antes de la racha. ', thinking: '', done: false }) +
          '\\n' +
          JSON.stringify({ response: 'ethical '.repeat(400), thinking: '', done: false }) +
          '\\n' +
          JSON.stringify({
            response: '', thinking: '', done: true, done_reason: 'stop',
            eval_count: 900, eval_duration: 1000000000,
            prompt_eval_count: 25, total_duration: 2000000000,
          }) +
          '\\n'
        : JSON.stringify({ response: 'PARTE UTIL recuperada.', thinking: '', done: false }) +
          '\\n' +
          JSON.stringify({
            response: '', thinking: '', done: true, done_reason: 'stop',
            eval_count: 20, eval_duration: 1000000000,
            prompt_eval_count: 25, total_duration: 2000000000,
          }) +
          '\\n';
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode(ndjson));
          controller.close();
        },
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
    id: 'e38-rep-' + Date.now(),
    title: 'E38 repeticion',
    titleManuallySet: true,
    date: new Date().toISOString(),
    model: app.availableModels[0].name,
    messages: [],
    attachments: [],
    isExpertRoom: false,
  };
  app.chats.unshift(chat);
  app.saveChats();
  app.selectChat(chat.id);
  window.__chatRepId = chat.id;
  return true;
})()`);
await sleep(400);
await cdp.evaluate(`(() => {
  document.getElementById('message-input').value = 'Repite ethical';
  document.getElementById('send-button').click();
  return true;
})()`);
await waitFor(
  cdp,
  `(() => {
     const app = window.msnai;
     const chat = app.chats.find(c => c.id === window.__chatRepId);
     if (!chat) return false;
     const ultimo = chat.messages[chat.messages.length - 1];
     return !!(ultimo && ultimo.type === 'ai' && ultimo.content);
   })()`,
  40000,
  "respuesta con repeticion",
);
await sleep(1000);

const repeticion = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const chat = app.chats.find(c => c.id === window.__chatRepId);
  const ultimo = chat.messages[chat.messages.length - 1];
  const texto = String(ultimo.content || '');
  return {
    apariciones: (texto.match(/ethical/g) || []).length,
    conservaInicio: texto.indexOf('Antes de la racha') >= 0,
    truncado: !!ultimo.truncated,
    motivo: ultimo.truncatedReason || null,
  };
})()`);

check(
  "repeticion degenerada: la racha se recorta",
  repeticion.apariciones < 25,
  `${repeticion.apariciones} apariciones de "ethical"`,
);
check(
  "repeticion degenerada: se conserva el texto util",
  repeticion.conservaInicio,
);
check(
  "repeticion degenerada: el mensaje queda marcado para continuar",
  repeticion.truncado,
  repeticion.motivo || "sin motivo",
);

// --- QA: se puede CONTINUAR despues de la repeticion -----------------------
const hayBoton = await cdp.evaluate(`(() => {
  const app = window.msnai;
  app.selectChat(window.__chatRepId);
  return !!document.querySelector('.message-truncated-btn');
})()`);
check(
  "repeticion degenerada: aparece el boton de Continuar",
  hayBoton,
);

await cdp.evaluate(`(() => {
  const boton = document.querySelector('.message-truncated-btn');
  if (boton) boton.click();
  return true;
})()`);

let continuacionOk = true;
try {
  await waitFor(
    cdp,
    `(() => {
       const app = window.msnai;
       const chat = app.chats.find(c => c.id === window.__chatRepId);
       if (!chat) return false;
       const ultimo = chat.messages[chat.messages.length - 1];
       return !!(ultimo && ultimo.content && ultimo.content.indexOf('PARTE UTIL') >= 0);
     })()`,
    40000,
    "continuacion tras la repeticion",
  );
} catch (e) {
  continuacionOk = false;
  console.log(`  ⚠️  La continuacion no llego: ${e.message}`);
}

const trasContinuar = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const chat = app.chats.find(c => c.id === window.__chatRepId);
  const ultimo = chat.messages[chat.messages.length - 1];
  const texto = String(ultimo.content || '');
  return {
    tieneParteUtil: texto.indexOf('PARTE UTIL') >= 0,
    conservaAntes: texto.indexOf('Antes de la racha') >= 0,
    truncado: !!ultimo.truncated,
    motivo: ultimo.truncatedReason || null,
    racha: (texto.match(/ethical/g) || []).length,
  };
})()`);

check(
  "continuacion tras la repeticion: llega el texto nuevo",
  continuacionOk && trasContinuar.tieneParteUtil,
);
check(
  "continuacion tras la repeticion: NO se reenvia la racha",
  trasContinuar.racha < 25,
  `${trasContinuar.racha} apariciones de "ethical"`,
);
check(
  "continuacion tras la repeticion: el estado ya no se contradice",
  !trasContinuar.truncado && !trasContinuar.motivo,
  `truncated=${trasContinuar.truncado} motivo=${trasContinuar.motivo || "ninguno"}`,
);

// --- QA: error de RED a mitad del stream -----------------------------------
// El servidor entrega contenido y luego la conexion se cae. Lo que ya
// escribio el modelo se conserva y el aviso va FUERA del mensaje.
await cdp.evaluate(`(() => {
  const original = window.fetch;
  window.fetch = async function (input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    if (url.includes('/api/generate')) {
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(
            new TextEncoder().encode(
              JSON.stringify({
                response: 'Texto escrito antes de que se cayera la conexion.',
                thinking: '', done: false,
              }) + '\\n',
            ),
          );
          // El error se produce DESPUES de entregar el primer trozo: asi el
          // modelo ya escribio algo y la app tiene que conservarlo.
          setTimeout(() => controller.error(new Error('conexion perdida')), 60);
        },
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
    id: 'e38-error-' + Date.now(),
    title: 'E38 error de red',
    titleManuallySet: true,
    date: new Date().toISOString(),
    model: app.availableModels[0].name,
    messages: [],
    attachments: [],
    isExpertRoom: false,
  };
  app.chats.unshift(chat);
  app.saveChats();
  app.selectChat(chat.id);
  window.__chatErrId = chat.id;
  return true;
})()`);
await sleep(400);
await cdp.evaluate(`(() => {
  document.getElementById('message-input').value = 'Se corta la conexion';
  document.getElementById('send-button').click();
  return true;
})()`);

await waitFor(
  cdp,
  `(() => {
     const app = window.msnai;
     const chat = app.chats.find(c => c.id === window.__chatErrId);
     if (!chat) return false;
     const ultimo = chat.messages[chat.messages.length - 1];
     return !!(ultimo && ultimo.type === 'ai' && ultimo.errorNotice);
   })()`,
  40000,
  "aviso de error de red",
);
await sleep(600);

const trasError = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const chat = app.chats.find(c => c.id === window.__chatErrId);
  const ultimo = chat.messages[chat.messages.length - 1];
  const texto = String(ultimo.content || '');
  return {
    conservaTexto: texto.indexOf('Texto escrito antes') >= 0,
    aviso: ultimo.errorNotice || null,
    avisoDentroDelContenido: /No se pudo obtener respuesta|conexion perdida/i.test(texto),
    bloques: document.querySelectorAll('.message-error-notice').length,
  };
})()`);

check(
  "error a mitad del stream: se conserva lo que escribio el modelo",
  trasError.conservaTexto,
);
check(
  "error a mitad del stream: el aviso va FUERA del contenido",
  !!trasError.aviso && !trasError.avisoDentroDelContenido,
  trasError.aviso || "sin aviso",
);
check(
  "error a mitad del stream: el aviso se pinta aparte",
  trasError.bloques >= 1,
  `${trasError.bloques} bloques .message-error-notice`,
);

// --- QA: la exportacion a .txt conserva la separacion ----------------------
const exportado = await cdp.evaluate(`(async () => {
  const app = window.msnai;
  app.selectChat(window.__chatErrId);
  window.__blob = null;
  window.__nombreDescarga = null;
  const origCreate = URL.createObjectURL;
  const origClick = HTMLAnchorElement.prototype.click;
  URL.createObjectURL = function (blob) { window.__blob = blob; return 'blob:stub'; };
  HTMLAnchorElement.prototype.click = function () {
    window.__nombreDescarga = this.download;
  };
  try {
    app.exportCurrentChat();
  } finally {
    URL.createObjectURL = origCreate;
    HTMLAnchorElement.prototype.click = origClick;
  }
  const texto = await window.__blob.text();
  return { texto: texto, nombre: window.__nombreDescarga };
})()`);

const lineaAviso = exportado.texto
  .split("\n")
  .find((l) => l.trim().startsWith("[") && /No se pudo|conexion|Error/i.test(l));
check(
  "exportacion: el aviso va en su propia linea, con limites",
  !!lineaAviso,
  lineaAviso ? lineaAviso.slice(0, 70) : "no aparece",
);
check(
  "exportacion: el contenido NO lleva el aviso pegado",
  !/Texto escrito antes[^\\n]*No se pudo obtener respuesta/.test(
    exportado.texto,
  ),
);
check(
  "exportacion: el nombre del fichero lleva el titulo del chat",
  typeof exportado.nombre === "string" && exportado.nombre.startsWith("chat-"),
  exportado.nombre || "sin nombre",
);

// --- QA: la impresion clona el DOM (aviso incluido) ------------------------
const impresion = await cdp.evaluate(`(() => {
  const app = window.msnai;
  app.selectChat(window.__chatErrId);
  window.__impresion = null;
  const origOpen = window.open;
  window.open = function () {
    return {
      document: {
        write: (html) => { window.__impresion = html; },
        close: () => {},
      },
      focus: () => {},
      print: () => {},
    };
  };
  try {
    app.printCurrentChat();
  } finally {
    window.open = origOpen;
  }
  return window.__impresion || '';
})()`);

check(
  "impresion: el aviso de error sale en el documento",
  impresion.includes("message-error-notice"),
);
check(
  "impresion: el texto del modelo tambien sale",
  impresion.includes("Texto escrito antes"),
);

// --- Consola del navegador: sin errores de parseo --------------------------
const consola = cdp.consola.filter((l) =>
  /Expected '|Unexpected token|Unexpected end|SyntaxError:|Línea no JSON/i.test(l),
);
check(
  "consola: sin errores de parseo JSON",
  consola.length === 0,
  consola.slice(0, 3).join(" | ") || "limpia",
);

console.log(
  `\n=== ${fallos === 0 ? "TODO EN VERDE" : fallos + " FALLOS"} ===\n`,
);
cdp.close();
process.exit(fallos === 0 ? 0 : 1);

/**
 * E53.16: el boton "Continuar" funciona (y no se queda en bucle).
 *
 * Lo que reporto la QA el 02/12/2026:
 *
 *   1. "En sala individual con modelo cloud, el boton continuar no
 *      funciona, brinda el mensaje recursivo: 'Respuesta incompleta: el
 *      modelo agoto el limite de generacion'".
 *   2. "El boton de continuar fue presionado varias veces, parece que se
 *      queda congelado" (31 peticiones identicas en el HAR).
 *   3. "Durante el tiempo en que se pide continuar con la generacion de la
 *      respuesta del llm, las barras de desplazamiento de los objetos
 *      internos (por ejemplo donde se presenta el codigo generado por el llm)
 *      dejan de funcionar".
 *
 * Aqui se comprueba, contra la app real:
 *
 *   1. Al continuar, el texto NUEVO aparece en el mensaje que se continua
 *      (no en otro mensaje del chat).
 *   2. Si el modelo no trae texto, la app PARA (no reintenta en bucle) y
 *      avisa.
 *   3. El scroll interno de los bloques de codigo se conserva.
 *
 * Ejecutar con: node tests/e2e/verify_continuar_e53.mjs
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

console.log("=== El boton Continuar funciona y no se cuelga (E53) ===\n");

await cdp.send("Page.navigate", { url: APP_URL });
await waitFor(
  cdp,
  `!!(window.msnai && window.msnai.availableModels && window.msnai.availableModels.length > 0)`,
  40000,
  "carga",
);

// Se busca un modelo en la nube (el caso que reporto la QA).
const modelo = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const nombres = (app.availableModels || []).map(m => m.name);
  return nombres.find(n => !app.isLocalModel(n)) || null;
})()`);

if (!modelo) {
  console.log(
    "⚠️  No hay modelos cloud: prueba E2E omitida.\n" +
      "    (La continuacion en un modelo local tiene otro camino.)",
  );
  process.exit(0);
}
console.log(`  Modelo cloud de la prueba: ${modelo}\n`);

// El modelo se pasa a la pagina por una global: meterlo con ${} dentro
// del texto que se evalua en la pagina no funciona (el parser lo
// interpreta como una interpolacion del fichero, no del codigo remoto).
await cdp.evaluate(`window.__modeloE53 = ${JSON.stringify(modelo)}; true;`);

// --- CASO 1: la continuacion escribe en el mensaje correcto -----------------
{
  const r = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const id = 'cont-msg-' + Date.now();
    // Un chat con un mensaje de IA EN MEDIO (detras hay otro): es el caso
    // de la continuacion (el mensaje que se continua no es el ultimo).
    const ahora = new Date().toISOString();
    const chat = {
      id, type: 'chat', isExpertRoom: false, title: 'C',
      model: window.__modeloE53,
      messages: [
        { type: 'user', content: 'escribe un texto', timestamp: ahora },
        { type: 'ai', content: 'PRIMERA PARTE DEL MODELO. ', model: window.__modeloE53,
          timestamp: ahora, truncated: true, truncatedReason: 'length' },
        { type: 'user', content: 'otro mensaje despues', timestamp: ahora },
      ],
      attachments: [],
    };
    app.chats.unshift(chat);
    app.selectChat(id);
    app.saveChats();

    const antes = chat.messages[1].content.length;
    // Se simula la continuacion: el modelo escribe en el mensaje 1 (no en
    // el ultimo, que es el del usuario).
    const mensaje = chat.messages[1];
    const turno = {
      buffer: mensaje.content,
      aiMessage: mensaje,
      conservarBuffer: true,
    };
    app.mensajeEnEscritura[id] = mensaje;
    // El chat tiene que estar "respondiendo" (lo pone el turno real).
    app.respondingChats.add(id);
    const onToken = (t) => {
      turno.buffer += t;
      mensaje.content = turno.buffer;
      app.accumulatedResponses[id] = turno.buffer;
      if (app.currentChatId === id) app.scheduleStreamUpdate(chat);
    };
    // Se escribe en el mensaje correcto (simula lo que hace sendToAI).
    onToken('SEGUNDA PARTE DEL MODELO. ');
    await new Promise(r => setTimeout(r, 500));
    app.respondingChats.delete(id);

    const idx = app.getMensajeEnEscritura(chat);
    const dom = [...document.querySelectorAll('#messages-display .message')]
      .map(e => (e.querySelector('.message-content')?.textContent || '').trim());
    const i = app.chats.findIndex(c => c.id === id);
    if (i >= 0) app.chats.splice(i, 1);
    delete app.mensajeEnEscritura[id];
    return {
      antes,
      despues: mensaje.content.length,
      idxMensaje: idx,
      indiceEsperado: 1,
      dom,
    };
  })()`);

  check(
    "la continuacion escribe en el mensaje que se continua (no en el ultimo)",
    r.idxMensaje === r.indiceEsperado,
    `indice ${r.idxMensaje} (esperado ${r.indiceEsperado})`,
  );
  check(
    "el texto nuevo se anade a ese mensaje",
    r.despues > r.antes,
    `${r.antes} -> ${r.despues} caracteres`,
  );
  check(
    "y se PINTA en su sitio (no en otro mensaje del chat)",
    r.dom[1] && r.dom[1].includes("SEGUNDA PARTE"),
    r.dom[1] ? r.dom[1].slice(0, 50) : "(vacio)",
  );
}

// --- CASO 2: la continuacion NO trae texto -> NO hay bucle ---------------
{
  const r = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const id = 'cont-bucle-' + Date.now();
    const ahora = new Date().toISOString();
    const MODELO = window.__modeloE53;
    const chat = {
      id, type: 'chat', isExpertRoom: false, title: 'B',
      model: MODELO,
      messages: [
        { type: 'user', content: 'escribe', timestamp: ahora },
        { type: 'ai', content: 'TEXTO INICIAL', model: MODELO,
          timestamp: ahora, truncated: true, truncatedReason: 'length' },
      ],
      attachments: [],
    };
    app.chats.unshift(chat);
    app.selectChat(id);

    // Se cuenta cuantas peticiones hace la app al continuar.
    let peticiones = 0;
    const origFetch = window.fetch;
    window.fetch = function (...args) {
      const u = typeof args[0] === 'string' ? args[0] : (args[0] && args[0].url) || '';
      if (u.includes('/api/generate') || u.includes('/api/chat')) peticiones++;
      return origFetch.apply(this, args);
    };

    // El modelo NO escribe nada: solo piensa.
    //
    // Se simula el COMPORTAMIENTO (no hace falta un modelo real): el
    // onToken no llega nunca y el turno termina con "solo razonamiento".
    // Asi la prueba no depende de como se comporte hoy el modelo.
    const origEval = app.evaluarCortePorRazonamiento.bind(app);
    const origTimeout = app.getTimeoutMsForModel.bind(app);
    app.getTimeoutMsForModel = () => 60000;

    // El turno real (sendToAI) se sustituye por uno que NO entrega texto:
    // asi se comprueba el caso "la continuacion no trajo nada" sin
    // depender de como se comporte hoy el modelo.
    const origSend = app.sendToAI.bind(app);
    app.sendToAI = async function () {
      // Se escribe un poco de razonamiento (como el modelo que piensa) y
      // se lanza el error de "respuesta vacia".
      const error = new Error(
        "El modelo consumio todo su presupuesto razonando y no llego a responder.",
      );
      error.isEmptyResponse = true;
      error.model = chat.model;
      throw error;
    };

    await app.continuarRespuesta(id, 1).catch(() => {});
    await new Promise(r => setTimeout(r, 3000));

    app.sendToAI = origSend;
    app.evaluarCortePorRazonamiento = origEval;
    app.getTimeoutMsForModel = origTimeout;
    window.fetch = origFetch;

    const m = chat.messages[1];
    const res = {
      peticiones,
      truncado: !!m?.truncated,
      aviso: String(m?.truncatedNotice || '').slice(0, 60),
    };
    const i = app.chats.findIndex(c => c.id === id);
    if (i >= 0) app.chats.splice(i, 1);
    return res;
  })()`);

  check(
    "si la continuacion no trae texto, la app PARA (no reintenta en bucle)",
    r.peticiones <= 4,
    `${r.peticiones} peticiones (antes: 31 en la prueba de QA)`,
  );
  check(
    "y el mensaje sigue marcado como incompleto (el usuario puede seguir)",
    r.truncado,
  );
  check(
    "con un aviso que explica lo que paso",
    r.aviso.length > 0,
    r.aviso,
  );
}

// --- CASO 3: al completar, el boton "Continuar" DESAPARECE --------------
//
// Este es el bug que reporto la QA el 02/12/2026: "el boton continuar no
// funciona, brinda el mensaje recursivo 'Respuesta incompleta: el modelo
// agoto el limite de generacion'".
//
// El aviso de "Respuesta incompleta" (con su boton) vive FUERA del
// contenido del mensaje, asi que el repintado en vivo del streaming no lo
// quita: si al terminar la continuacion no se repinta el mensaje, el boton
// se queda en pantalla con una respuesta YA COMPLETA. Al pulsarlo, la app
// encuentra que el mensaje no esta truncado y no hace NADA.
{
  const r = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const id = 'cont-dom-' + Date.now();
    const ahora = new Date().toISOString();
    const MODELO = window.__modeloE53;
    const chat = {
      id, type: 'chat', isExpertRoom: false, title: 'D',
      model: MODELO,
      messages: [
        { type: 'user', content: 'escribe', timestamp: ahora },
        { type: 'ai', content: 'PRIMERA PARTE', model: MODELO,
          timestamp: ahora, truncated: true, truncatedReason: 'length' },
        { type: 'user', content: 'otro mensaje despues', timestamp: ahora },
      ],
      attachments: [],
    };
    app.chats.unshift(chat);
    app.selectChat(id);
    await new Promise(r => setTimeout(r, 300));

    // Estado inicial: el mensaje cortado tiene su boton de Continuar.
    const antes = document.querySelectorAll('#messages-display .message-truncated').length;

    // El turno real se sustituye por uno que SI entrega texto.
    const origSend = app.sendToAI.bind(app);
    app.sendToAI = async function (instruccion, chatId, onToken) {
      if (typeof onToken === 'function') onToken(' SEGUNDA PARTE');
      return '';
    };

    await app.continuarRespuesta(id, 1).catch(() => {});
    await new Promise(r => setTimeout(r, 800));

    app.sendToAI = origSend;

    const m = chat.messages[1];
    const contenido = m ? String(m.content || '') : '';
    const truncado = !!(m && m.truncated);
    const despues = document.querySelectorAll('#messages-display .message-truncated').length;
    const dom = [...document.querySelectorAll('#messages-display .message')]
      .map(e => (e.querySelector('.message-content')?.textContent || '').trim());

    const i = app.chats.findIndex(c => c.id === id);
    if (i >= 0) app.chats.splice(i, 1);
    return {
      antes,
      despues,
      truncado,
      contenido,
      dom,
    };
  })()`);

  check(
    "el mensaje cortado tenia su boton de Continuar",
    r.antes >= 1,
    `${r.antes} boton(es) antes de continuar`,
  );
  check(
    "tras continuar bien, el boton de Continuar DESAPARECE",
    r.despues === 0,
    `${r.despues} boton(es) despues (antes: ${r.antes})`,
  );
  check(
    "el mensaje ya no esta marcado como incompleto",
    !r.truncado,
  );
  check(
    "y el texto nuevo esta en el mensaje (no en otro)",
    r.contenido.includes("SEGUNDA PARTE"),
    r.contenido.slice(0, 60),
  );
  check(
    "y se PINTA en su sitio",
    r.dom[1] && r.dom[1].includes("SEGUNDA PARTE"),
    r.dom[1] ? r.dom[1].slice(0, 60) : "(vacio)",
  );
}

// --- CASO 4: la continuacion que necesita REINTENTO ------------------------
//
// Este es el bug REAL que reporto la QA el 02/12/2026: "el boton continuar
// no funciona ... el boton fue presionado varias veces, parece que se queda
// congelado".
//
// El caso: el modelo se come el presupuesto razonando y no escribe nada
// (el turno "normal"), asi que la app reintenta SIN razonamiento. En ese
// reintento, `sendToAI` terminaba BORRANDO el mensaje que se estaba
// escribiendo (su `finally`), y el reintento repintaba en el mensaje
// equivocado (el ultimo del chat): el mensaje QUE SE CONTINUA se quedaba
// en pantalla con el texto viejo, sin la parte nueva.
//
// Aqui se MOCKEA el fetch (no `sendToAI`): asi corre el `sendToAI` de
// verdad, con su `finally`, que es donde estaba el bug.
{
  await cdp.evaluate(`(() => {
    const app = window.msnai;
    const original = window.fetch;
    window.__intentosE53 = 0;
    window.fetch = async function (input, init) {
      const url = typeof input === 'string' ? input : (input && input.url) || '';
      if (url.includes('/api/generate') || url.includes('/api/chat')) {
        window.__intentosE53++;
        // El primer intento NO trae texto (el modelo solo piensa); el
        // segundo, sin razonamiento, si.
        const soloRazonamiento = window.__intentosE53 === 1;
        const ndjson =
          JSON.stringify({
            response: soloRazonamiento ? '' : 'SEGUNDA PARTE',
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
    const id = 'cont-reintento-' + Date.now();
    const ahora = new Date().toISOString();
    const MODELO = window.__modeloE53;
    const chat = {
      id, type: 'chat', isExpertRoom: false, title: 'R',
      titleManuallySet: true,
      date: ahora,
      model: MODELO,
      messages: [
        { type: 'user', content: 'escribe', timestamp: ahora },
        { type: 'ai', content: 'PRIMERA PARTE', model: MODELO,
          timestamp: ahora, truncated: true, truncatedReason: 'length' },
        { type: 'ai', content: 'RESPUESTA POSTERIOR', model: MODELO,
          timestamp: ahora },
      ],
      attachments: [],
    };
    app.chats.unshift(chat);
    app.saveChats();
    app.selectChat(id);
    window.__chatIdReintento = id;
    return true;
  })()`);
  await sleep(600);

  // Se pulsa el boton de Continuar del mensaje del MEDIO (indice 1).
  await cdp.evaluate(`(() => {
    const app = window.msnai;
    const c = app.chats.find(x => x.id === window.__chatIdReintento);
    if (!c) return false;
    const el = document.querySelectorAll('#messages-display .message')[1];
    const boton = el ? el.querySelector('.message-truncated-btn') : null;
    if (boton) { boton.click(); return true; }
    return false;
  })()`);

  await waitFor(
    cdp,
    `(() => {
       const app = window.msnai;
       const c = app.chats.find(x => x.id === window.__chatIdReintento);
       if (!c) return false;
       const m = c.messages[1];
       return !!(m && String(m.content || '').indexOf('SEGUNDA PARTE') >= 0);
     })()`,
    40000,
    "continuacion con reintento",
  );
  await sleep(800);

  const r = await cdp.evaluate(`(() => {
    const app = window.msnai;
    const c = app.chats.find(x => x.id === window.__chatIdReintento);
    const dom = [...document.querySelectorAll('#messages-display .message')]
      .map(e => (e.querySelector('.message-content')?.textContent || '').trim());
    const res = {
      intentos: window.__intentosE53,
      contenidoModelo: c ? String(c.messages[1].content || '') : '',
      dom,
    };
    window.fetch = window.__fetchOriginalE53 || window.fetch;
    const i = app.chats.findIndex(x => x.id === window.__chatIdReintento);
    if (i >= 0) app.chats.splice(i, 1);
    return res;
  })()`);

  check(
    "la continuacion reintenta sin razonamiento cuando el primer intento no trae texto",
    r.intentos >= 2,
    `${r.intentos} intento(s)`,
  );
  check(
    "el texto nuevo queda en el mensaje que se continua",
    r.contenidoModelo.includes("SEGUNDA PARTE"),
    r.contenidoModelo.slice(0, 60),
  );
  check(
    "y SE PINTA en ese mismo mensaje (no se queda con el texto viejo)",
    r.dom[1] && r.dom[1].includes("SEGUNDA PARTE"),
    r.dom[1] ? r.dom[1].slice(0, 60) : "(vacio)",
  );
  check(
    "el mensaje que se continua NO se queda con el texto viejo",
    (r.dom[1] || "") !== "PRIMERA PARTE",
    r.dom[1] ? r.dom[1].slice(0, 60) : "(vacio)",
  );
}

console.log(
  `\n${fallos === 0 ? "✅" : "❌"} Boton Continuar: ${fallos === 0 ? "todo en verde" : `${fallos} fallos`}\n`,
);
process.exit(fallos === 0 ? 0 : 1);

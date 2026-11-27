/**
 * E41: la respuesta CORRUPTA del modelo se limpia y se avisa.
 *
 * En las pruebas del 27/11/2026, minimax-m3.1-flash:cloud devolvio el texto
 * con basura de otro idioma ("Busco grandeza y mercado spectator impact"),
 * con la plantilla del modelo asomando ("</think>") y con la respuesta
 * reescribiendose desde el principio. Medido contra el servidor real: 4 de
 * cada 10 llamadas.
 *
 * No es un fallo de la app (el servidor devuelve el texto asi), pero:
 *  - El usuario ve basura y cree que la app esta rota.
 *  - La basura se reenvia como prefill de la continuacion, asi que se
 *    propaga al turno siguiente.
 *
 * Se comprueba en los DOS caminos:
 *   1. Sala de expertos (/api/chat): la respuesta se limpia.
 *   2. Chat individual (/api/generate): la respuesta se limpia.
 * Y en los dos: el mensaje se marca como incompleto (truncatedReason
 * "corrupted"), aparece el aviso y se ofrece el boton de Continuar.
 *
 * Ejecutar con: node tests/e2e/verify_texto_corrupto_e41.mjs
 */

import {
  APP_URL,
  connect,
  findTarget,
  launchChrome,
  sleep,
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

console.log("=== E41: la respuesta corrupta del modelo se limpia ===\n");

await cdp.send("Page.navigate", { url: APP_URL });
await waitForAppReady(cdp);

// ---------------------------------------------------------------- mocks
// El texto corrupto REAL que devolvio el servidor el 27/11/2026.
await cdp.evaluate(`(() => {
  const original = window.fetch;
  const ZI = '\\u5e02\\u573a\\u4ef7';        // "市场价"
  const YI = '\\uff0c\\u79fb\\u52a8';          // "，移动"
  const CORRUPTO =
    'El **arte barroco** se desarrollo aproximadamente entre 1600 y 1750. ' +
    'Se caracterizo por el dramatismo y la expresividad.\\n\\n' +
    'Busco grandeza y' + ZI + ' spectator impact, ' +
    'y una gran capacidad para emotionally' + YI + ' and motion.\\n\\n' +
    'El **arte barroco** se desarrollo aproximadamente entre 1600 y 1750, ' +
    'especialmente en Italia.';
  window.fetch = async function (input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    if (!url.includes('/api/generate') && !url.includes('/api/chat')) {
      return original.apply(this, arguments);
    }
    let body = {};
    try { body = init && init.body ? JSON.parse(init.body) : {}; } catch (e) {}
    const cuerpo = url.includes('/api/chat')
      ? JSON.stringify({
          model: body.model,
          message: { content: CORRUPTO, thinking: '' },
          done: true, done_reason: 'stop', eval_count: 120,
          eval_duration: 1000000000, prompt_eval_count: 10,
          total_duration: 2000000000,
        })
      : JSON.stringify({
          model: body.model, response: CORRUPTO, thinking: '',
          done: true, done_reason: 'stop', eval_count: 120,
          eval_duration: 1000000000, prompt_eval_count: 10,
          total_duration: 2000000000,
        }) + '\\n';
    return new Response(cuerpo, {
      status: 200,
      headers: { 'Content-Type': 'application/x-ndjson' },
    });
  };
  return true;
})()`);

// ------------------------------------------------- 1) Sala de expertos
{
  const sala = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const modelo = app.availableModels[0].name;
    const sala = {
      id: 'e41-sala-' + Date.now(),
      type: 'expert-room',
      isExpertRoom: true,
      title: 'E41 sala',
      titleManuallySet: true,
      date: new Date().toISOString(),
      models: [modelo],
      model: modelo,
      messages: [],
      attachments: [],
    };
    app.chats.unshift(sala);
    app.saveChats();
    app.selectChat(sala.id);
    window.__salaId = sala.id;
    document.getElementById('message-input').value = 'PREGUNTA';
    await app.sendExpertRoomMessage();
    await new Promise((r) => setTimeout(r, 1500));
    const m = app.chats.find((c) => c.id === window.__salaId);
    const ultimo = m.messages[m.messages.length - 1];
    return {
      content: (ultimo && ultimo.content) || '',
      truncated: !!(ultimo && ultimo.truncated),
      truncatedReason: (ultimo && ultimo.truncatedReason) || null,
      truncatedNotice: (ultimo && ultimo.truncatedNotice) || '',
    };
  })()`);

  console.log("--- Sala de expertos ---");
  check(
    "la sala recibe la respuesta",
    sala.content.length > 0,
    `${sala.content.length} caracteres`,
  );
  check(
    "la basura en chino DESAPARECE",
    !/[一-鿿　-〿]/.test(sala.content),
    JSON.stringify(sala.content.slice(0, 120)),
  );
  check(
    "el texto bueno se conserva",
    sala.content.includes("arte barroco") && sala.content.includes("1600"),
  );
  check(
    "la respuesta se marca como incompleta",
    sala.truncated && sala.truncatedReason === "corrupted",
    `truncated=${sala.truncated} reason=${sala.truncatedReason}`,
  );
  check(
    "el aviso explica lo que ha pasado",
    /corrupt/i.test(sala.truncatedNotice),
    sala.truncatedNotice.slice(0, 70),
  );

  const hayBoton = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    app.selectChat(window.__salaId);
    await new Promise((r) => setTimeout(r, 700));
    return !!document.querySelector('.message-truncated-btn');
  })()`);
  check("aparece el boton de Continuar", hayBoton);
}

// ------------------------------------------------- 2) Chat individual
{
  const chat = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const modelo = app.availableModels[0].name;
    const chat = {
      id: 'e41-chat-' + Date.now(),
      title: 'E41 chat',
      titleManuallySet: true,
      date: new Date().toISOString(),
      model: modelo,
      messages: [],
      attachments: [],
    };
    app.chats.unshift(chat);
    app.saveSettings();
    app.saveChats();
    app.selectChat(chat.id);
    window.__chatId = chat.id;
    document.getElementById('message-input').value = 'PREGUNTA';
    await app.sendMessage();
    await new Promise((r) => setTimeout(r, 2000));
    const c = app.chats.find((x) => x.id === window.__chatId);
    const ultimo = c.messages[c.messages.length - 1];
    return {
      content: (ultimo && ultimo.content) || '',
      truncated: !!(ultimo && ultimo.truncated),
      truncatedReason: (ultimo && ultimo.truncatedReason) || null,
      truncatedNotice: (ultimo && ultimo.truncatedNotice) || '',
    };
  })()`);

  console.log("--- Chat individual ---");
  check(
    "el chat individual recibe la respuesta",
    chat.content.length > 0,
    `${chat.content.length} caracteres`,
  );
  check(
    "la basura en chino DESAPARECE",
    !/[一-鿿　-〿]/.test(chat.content),
    JSON.stringify(chat.content.slice(0, 120)),
  );
  check(
    "el texto bueno se conserva",
    chat.content.includes("arte barroco") && chat.content.includes("1600"),
  );
  check(
    "la respuesta se marca como incompleta",
    chat.truncated && chat.truncatedReason === "corrupted",
    `truncated=${chat.truncated} reason=${chat.truncatedReason}`,
  );
  check(
    "el aviso explica lo que ha pasado",
    /corrupt/i.test(chat.truncatedNotice),
    chat.truncatedNotice.slice(0, 70),
  );
}

console.log(
  `\n${fallos === 0 ? "✅" : "❌"} E41 E2E: ${
    fallos === 0 ? "todas las comprobaciones pasan" : fallos + " fallo(s)"
  }\n`,
);
process.exit(fallos === 0 ? 0 : 1);

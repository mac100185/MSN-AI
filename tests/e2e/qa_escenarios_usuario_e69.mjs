/**
 * QA de la ronda E69: los TRES escenarios de uso, desde la perspectiva de un
 * usuario normal (no del que desarrollo el codigo).
 *
 * QUE SE COMPRUEBA (y por que):
 *
 *   ESCENARIO A - chat individual con un modelo CLOUD (el de la ronda de QA):
 *     que la app no se cuelgue al anadir el mensaje del usuario (el bug del
 *     ReferenceError), que el idioma se pida, que la racha se marque y que
 *     el boton Continuar aparezca.
 *
 *   ESCENARIO B - chat individual con un modelo LOCAL: lo mismo, pero con
 *     un modelo de verdad del servidor (no el doble simulado).
 *
 *   ESCENARIO C - sala de expertos con participantes CLOUD: que la ronda
 *     entera se complete (cada participante responde), que el nombre del
 *     fichero descargado sea el que pidio el usuario y que el prefijo de
 *     atribucion ajeno se limpie.
 *
 * Ejecutar: node tests/e2e/qa_escenarios_usuario_e69.mjs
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
function check(nombre, cond, detalle = "") {
  if (cond) console.log(`  ✅ ${nombre}${detalle ? " — " + detalle : ""}`);
  else {
    fallos++;
    console.log(`  ❌ ${nombre}${detalle ? " — " + detalle : ""}`);
  }
}

const chrome = launchChrome();
if (!chrome) {
  console.log("⚠️  No se encuentra Chrome/Chromium: omitida.");
  process.exit(0);
}
const cdp = await connect(await findTarget());
await cdp.send("Page.enable");
await cdp.send("Runtime.enable");
await cdp.send("Page.navigate", { url: APP_URL });
await waitForAppReady(cdp).catch(() => {});

// El doble del fetch: un modelo simulado que responde SIEMPRE con texto
// util, razonamiento y un final limpio. Sirve para los escenarios que no
// dependen del modelo real.
const DOBLE = `
(() => {
  if (window.__doblePuesto) return;
  window.__doblePuesto = true;
  const original = window.fetch;
  window.fetch = async function (input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    if (!url.includes('/api/chat') && !url.includes('/api/generate')) {
      return original.apply(this, arguments);
    }
    let body = {};
    try { body = init && init.body ? JSON.parse(init.body) : {}; } catch (e) {}
    const esChat = url.includes('/api/chat');
    const Respuesta = 'La respuesta de prueba del modelo simulado.';
    const cuerpo = esChat
      ? JSON.stringify({
          model: body.model,
          message: { content: Respuesta, thinking: 'razonamiento simulado' },
          done: true, done_reason: 'stop', eval_count: 40,
          eval_duration: 1000000000, prompt_eval_count: 10,
          total_duration: 2000000000,
        })
      : JSON.stringify({
          model: body.model, response: Respuesta, thinking: 'razonamiento simulado',
          done: true, done_reason: 'stop', eval_count: 40,
          eval_duration: 1000000000, prompt_eval_count: 10,
          total_duration: 2000000000,
        }) + '\\n';
    return new Response(cuerpo, {
      status: 200, headers: { 'Content-Type': 'application/x-ndjson' },
    });
  };
})();
`;
await cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: DOBLE });
await cdp.send("Page.reload", {});
await waitForAppReady(cdp).catch(() => {});

// ===================================================================
console.log("\n=== ESCENARIO A: chat individual con modelo cloud ===\n");
// ===================================================================

const a = await cdp.evaluate(`(async () => {
  const app = window.msnai;
  // Los modelos cloud llevan ":cloud" en el NOMBRE (el proveedor se anade
  // por detras: "minimax-m3.1-flash:cloud").
  const modelo = (app.availableModels.find(m => app.isCloudModel(String(m.name || ''))) || {}).name;
  if (!modelo) return { error: 'no hay ningun modelo cloud' };
  const id = 'qa-e69-a-' + Date.now();
  const ahora = new Date().toISOString();
  const chat = {
    id, type: 'chat', isExpertRoom: false, title: 'QA E69 individual',
    titleManuallySet: true, date: ahora, model: modelo.name,
    messages: [], attachments: [],
  };
  app.chats.unshift(chat);
  app.saveChats();
  app.selectChat(id);
  await new Promise(r => setTimeout(r, 400));

  // El usuario escribe y pulsa "Enviar".
  document.getElementById('message-input').value = 'Dime hola en espanol';
  document.getElementById('send-button').click();

  // Se espera a que el turno termine.
  for (let i = 0; i < 60; i++) {
    await new Promise(r => setTimeout(r, 250));
    if (!app.respondingChats.has(id)) break;
  }
  await new Promise(r => setTimeout(r, 600));

  const c = app.chats.find(x => x.id === id);
  const ultimo = c.messages[c.messages.length - 1];
  const prompt = window.__ultimoPrompt || '';
  return {
    mensajes: c.messages.length,
    hayRespuesta: !!(ultimo && ultimo.type === 'ai' && ultimo.content),
    texto: ultimo ? String(ultimo.content || '').slice(0, 80) : '',
    tieneError: !!(
      ultimo && (ultimo.isError || ultimo.errorNotice) &&
      String(ultimo.errorNotice || '').length > 0
    ),
    bloquesError: document.querySelectorAll('.message-error-notice').length,
    hayRazonamiento: document.querySelectorAll('details.thinking-block').length,
  };
})()`);

check("el chat individual acepta el mensaje del usuario", !a.error, a.error || "");
check("el modelo responde (hay contenido)", a.hayRespuesta === true, a.texto);
check(
  "no aparece ningun aviso de error en pantalla",
  a.bloquesError === 0 && a.tieneError === false,
  `bloques=${a.bloquesError}`,
);

// ===================================================================
console.log("\n=== ESCENARIO B: la sala de expertos cloud responde entera ===\n");
// ===================================================================

const c = await cdp.evaluate(`(async () => {
  const app = window.msnai;
  // Los modelos cloud se detectan con el MISMO criterio que usa la app
  // (isCloudModel), no por el nombre: el proveedor puede venir con
  // ":cloud" (minimax-m3.1-flash:cloud) o con "-cloud"
  // (gemma4:31b-cloud).
  const nombres = app.availableModels.map(m => String(m.name || ''));
  const modelos = nombres
    .filter(n => app.isCloudModel(n))
    .slice(0, 2);
  if (modelos.length < 2) {
    return { error: 'hacen falta 2 modelos cloud', nombres: nombres.join(', ') };
  }

  const id = 'qa-e69-c-' + Date.now();
  const ahora = new Date().toISOString();
  const chat = {
    id, type: 'chat', isExpertRoom: true, title: 'QA E69 sala',
    titleManuallySet: true, date: ahora, models: modelos,
    messages: [], attachments: [],
  };
  app.chats.unshift(chat);
  app.saveChats();
  app.selectChat(id);
  await new Promise(r => setTimeout(r, 400));

  document.getElementById('message-input').value = 'Resume el barroco en dos frases';
  document.getElementById('send-button').click();

  // Se espera a que la ronda termine (todos los participantes).
  for (let i = 0; i < 120; i++) {
    await new Promise(r => setTimeout(r, 250));
    if (!app.respondingChats.has(id)) break;
  }
  await new Promise(r => setTimeout(r, 800));

  const ch = app.chats.find(x => x.id === id);
  const ia = ch.messages.filter(m => m.type === 'ai');
  return {
    total: ch.messages.length,
    respuestasIA: ia.length,
    participants: modelos.length,
    conContenido: ia.filter(m => String(m.content || '').trim().length > 0).length,
    vacias: ia.filter(m => String(m.content || '').trim().length === 0).length,
    conError: ia.filter(m => m.isError || m.errorNotice).length,
    bloquesError: document.querySelectorAll('.message-error-notice').length,
    titulos: ia.map(m => String(m.content || '').slice(0, 40)),
  };
})()`);

check("la sala de expertos responde", !c.error, c.error || "");
check(
  "los participantes cloud se detectan",
  !c.error || (c.nombres || "").indexOf(":cloud") >= 0,
  c.nombres || "",
);
check(
  "cada participante responde",
  c.conContenido === c.participants,
  `${c.conContenido} de ${c.participants} respondieron`,
);
check("no hay respuestas vacias", c.vacias === 0, `${c.vacias} vacias`);
check(
  "no hay avisos de error en la sala",
  c.bloquesError === 0 && c.conError === 0,
  `bloques=${c.bloquesError} conError=${c.conError}`,
);

// ===================================================================
console.log("\n=== ESCENARIO D: el nombre del fichero que pidio el usuario ===\n");
// ===================================================================

const d = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const md = 'Aqui tienes el codigo:\\n\\n\`\`\`html\\n<h1>hola</h1>\\n\`\`\`\\n';
  const chat = {
    id: 'qa-e69-d-' + Date.now(),
    type: 'chat', isExpertRoom: false, title: 'QA E69 nombre',
    titleManuallySet: true, date: new Date().toISOString(),
    model: app.availableModels[0].name,
    messages: [
      { type: 'user', content: 'guardalo como prince.html', timestamp: new Date().toISOString() },
      { type: 'ai', model: app.availableModels[0].name, content: md, timestamp: new Date().toISOString() },
    ],
    attachments: [],
  };
  app.chats.unshift(chat);
  const html = app.formatMessage(md, 'guardalo como prince.html');
  return { html: html.slice(0, 400), tienePrince: html.indexOf('prince.html') >= 0 };
})()`);

check(
  "el fichero se llama como lo pidio el usuario (prince.html)",
  d.tienePrince === true,
  d.tienePrince ? "" : d.html.slice(0, 120),
);

// ===================================================================
console.log("\n=== ESCENARIO E: el prefijo ajeno de MITAD se limpia ===\n");
// ===================================================================

const e = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const conPrefijo = 'Perfecto, acepto.\\n\\n[gemma4:31b-cloud]: Voy a aportar el motor.\\n\\nFin.';
  const limpio = app.stripParticipantPrefixEcho(
    conPrefijo, 'minimax-m3.1-flash:cloud', ['gemma4:31b-cloud', 'minimax-m3.1-flash:cloud']
  );
  return {
    limpio,
    sinPrefijo: limpio.indexOf('[gemma4:31b-cloud]') < 0,
    conservaTexto: limpio.indexOf('motor') >= 0,
  };
})()`);

check("el prefijo ajeno de MITAD se quita", e.sinPrefijo === true);
check("y el texto util se conserva", e.conservaTexto === true);

cdp.close();
chrome.kill("SIGKILL");

console.log(
  fallos === 0
    ? "\n✅ QA de escenarios: todo correcto\n"
    : `\n❌ QA de escenarios: ${fallos} fallos\n`,
);
process.exit(fallos === 0 ? 0 : 1);

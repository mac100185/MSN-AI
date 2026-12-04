/**
 * E64: al continuar una respuesta que se degenera, lo ya escrito NO se pierde.
 *
 * QUE PROBLEMA RESUELVE (lo reporto la QA el 04/12/2026):
 *
 *   "porque respondes con tu codigo desordenado?" — el codigo que recibio
 *   estaba empezado a MITAD (sin la valla de apertura) y no compilaba.
 *
 * LA CAUSA (registro de la consola de la QA de ese dia):
 *
 *   "⚠️ [Stream] minimax-m3.1-flash:cloud repitió "ctx Aura: undefined;" 11
 *    veces seguidas: se corta la respuesta AHORA (1860 caracteres utiles de
 *    2149)."
 *
 *   Al detectar la racha, la app metio el recorte en el BUFFER del turno,
 *   que en una CONTINUACION es el MENSAJE ENTERO: el mensaje se quedo con
 *   los 1 860 caracteres NUEVOS y perdio los 25 102 que ya estaban
 *   escritos.
 *
 * QUE COMPRUEBA ESTE TEST (contra la app real en un navegador):
 *
 *   1. Que al continuar una respuesta que el modelo degenera, el mensaje
 *      conserve lo que ya estaba escrito.
 *   2. Que la racha (la basura) no se quede en el mensaje.
 *   3. Que el boton "Continuar" siga disponible (el mensaje esta incompleto:
 *      el modelo no pudo terminar).
 *
 * Ejecutar con: node tests/e2e/verify_continuar_degenera_e64.mjs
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
function check(nombre, cond, detalle = "") {
  if (cond) console.log(`  ✅ ${nombre}${detalle ? ` — ${detalle}` : ""}`);
  else {
    fallos++;
    console.log(`  ❌ ${nombre}${detalle ? ` — ${detalle}` : ""}`);
  }
}

console.log("=== E64: continuar una respuesta degenerada no pierde lo escrito ===\n");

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

// --- El modelo simulado: escribe un trozo util y luego se enrolla -----------
await cdp.evaluate(`(() => {
  const app = window.msnai;
  const original = window.fetch;
  window.__originalFetchE64 = original;
  window.fetch = async function (input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    if (url.includes('/api/generate') || url.includes('/api/chat')) {
      // Util y luego la racha (11 veces la misma linea, como en la QA).
      const util = '  ctx.stroke();\\n';
      const racha = 'ctx Aura: undefined;\\n'.repeat(11);
      const ndjson =
        JSON.stringify({ response: util + racha, thinking: '', done: false }) + '\\n' +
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

// --- El chat: un mensaje largo que se corta a mitad ------------------------
const r = await cdp.evaluate(`(async () => {
  const app = window.msnai;
  const modelo = app.availableModels[0].name;
  const id = 'e64-degenera-' + Date.now();
  const ahora = new Date().toISOString();
  // 25 000 caracteres de codigo (como los que habia escritos en la QA).
  const escrito = Array.from({ length: 1200 }, (_, i) =>
    '  ctx.lineTo(' + (i % 40) + ', ' + (i % 17) + ');').join('\\n');
  const chat = {
    id, type: 'chat', isExpertRoom: false, title: 'E64',
    titleManuallySet: true, date: ahora,
    model: modelo,
    messages: [
      { type: 'user', content: 'dame el juego', timestamp: ahora },
      { type: 'ai', model: modelo, timestamp: ahora,
        content: 'Aqui va el juego:\\n\\n\`\`\`html\\n' + escrito + '\\n\`\`\`',
        truncated: true, truncatedReason: 'length' },
    ],
    attachments: [],
  };
  app.chats.unshift(chat);
  app.selectChat(id);
  app.saveChats();
  const antes = chat.messages[1].content.length;
  const antesInicio = chat.messages[1].content.slice(0, 200);
  app.renderMessages(chat);
  await new Promise(r => setTimeout(r, 300));

  // Se pulsa "Continuar".
  const btn = document.querySelector('#messages-area .message-truncated-btn');
  if (!btn) return { error: 'no hay boton Continuar' };
  btn.click();
  // Se espera a que el turno termine (la respuesta llega en un instante).
  for (let i = 0; i < 40; i++) {
    await new Promise(r => setTimeout(r, 250));
    if (!app.respondingChats.has(id)) break;
  }
  await new Promise(r => setTimeout(r, 800));
  const m = chat.messages[1];
  const res = {
    antes,
    despues: m.content.length,
    inicio: m.content.slice(0, 200),
    antesInicio,
    conservaInicio: m.content.startsWith(antesInicio),
    conservaCodigo: m.content.includes('ctx.lineTo(3, 2);'),
    tieneRacha: m.content.includes('ctx Aura: undefined; ctx Aura: undefined;'),
    truncado: !!m.truncated,
  };
  window.fetch = window.__originalFetchE64;
  const i = app.chats.findIndex(c => c.id === id);
  if (i >= 0) app.chats.splice(i, 1);
  return res;
})()`);

check("se encuentra el boton de Continuar", !r.error, r.error || "");
check(
  "el mensaje CONSERVA lo que ya estaba escrito",
  r.conservaInicio && r.conservaCodigo,
  `${r.antes} -> ${r.despues} caracteres`,
);
check(
  "el mensaje NO se ha quedado solo con la parte nueva (el fallo de la QA)",
  r.despues > r.antes,
  `${r.despues} caracteres (los nuevos son ${r.despues - r.antes})`,
);
check("la racha (la basura) no se queda en el mensaje", !r.tieneRacha);
check(
  "el mensaje sigue marcado como incompleto (el modelo no pudo terminar)",
  r.truncado,
);

console.log(
  fallos === 0
    ? "\n✅ E64: todo correcto\n"
    : "\n❌ E64: " + fallos + " fallos\n",
);
process.exit(fallos === 0 ? 0 : 1);

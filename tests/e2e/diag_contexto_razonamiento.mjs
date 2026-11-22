/**
 * ¿Se envía el razonamiento a los modelos?
 *
 * Intercepta las peticiones a /api/generate (chat individual) y /api/chat
 * (salas de expertos) y comprueba si el HISTORIAL que se manda al modelo
 * contiene el bloque <details class="thinking-block"> con el razonamiento.
 */


import {
  CDP,
  APP_URL,
  connect,
  findTarget,
  launchChrome,
  sleep,
  waitFor,
} from "./helper_cdp.mjs";

// --- Arranque (navegador + conexion) -------------------------------------
const chrome = launchChrome();
if (!chrome) {
  console.log(
    "⚠️  No se encuentra Chrome/Chromium: prueba E2E omitida.\n" +
      "    Define CHROME_PATH con la ruta al ejecutable para ejecutarla.",
  );
  process.exit(0);
}
const cdp = await connect(await findTarget());

await cdp.send("Page.navigate", { url: APP_URL });
await waitFor(
  cdp,
  `!!(window.msnai && window.msnai.availableModels && window.msnai.availableModels.length > 0)`,
  40000,
  "carga",
);

// Modelo cloud que razona + razonamiento SIEMPRE.
await cdp.evaluate(`(() => {
  const s = JSON.parse(localStorage.getItem('msnai-settings') || '{}');
  s.maxTokens = 1200; s.numCtx = 16384; s.modelThinking = 'on';
  s.selectedModel = 'minimax-m3.1-flash:cloud';
  localStorage.setItem('msnai-settings', JSON.stringify(s));
  return true;
})()`);
await cdp.send("Page.reload", {});
await waitFor(
  cdp,
  `!!(window.msnai && window.msnai.availableModels && window.msnai.availableModels.length > 0)`,
  40000,
  "recarga",
);

// Interceptor: guarda el cuerpo de cada peticion a /api/generate y /api/chat.
const INTERCEPT = `(() => {
  window.__reqs = [];
  const original = window.fetch;
  window.fetch = async function (input, init) {
    try {
      const url = typeof input === 'string' ? input : (input && input.url) || '';
      if ((String(url).includes('/api/generate') || String(url).includes('/api/chat')) && init && init.body) {
        const body = JSON.parse(init.body);
        const texto = JSON.stringify(body);
        window.__reqs.push({
          endpoint: url.includes('/api/generate') ? '/api/generate' : '/api/chat',
          model: body.model,
          think: Object.prototype.hasOwnProperty.call(body, 'think') ? body.think : '__ausente__',
          lleva_details: texto.includes('thinking-block'),
          lleva_razonamiento_texto: /necesito|solo:|exactamente|Need answer|We need/i.test(texto),
          longitud: texto.length,
          extracto: (body.prompt || JSON.stringify(body.messages || [])).slice(0, 400),
        });
      }
    } catch {}
    return original.apply(this, arguments);
  };
  return true;
})()`;
await cdp.evaluate(INTERCEPT);

// ------------------------------------------------------- CHAT INDIVIDUAL
console.log("=== CHAT INDIVIDUAL ===\n");
await cdp.evaluate(`(() => {
  const a = window.msnai;
  a.createNewChat();
  const sel = document.getElementById('model-select');
  if (sel) { sel.value = 'minimax-m3.1-flash:cloud'; sel.dispatchEvent(new Event('change')); }
  return true;
})()`);
await sleep(800);

for (const texto of [
  "Explica en dos frases que es el arte barroco y por que surgio en ese momento.",
  "Ahora resume en una frase la idea principal de lo que has dicho antes.",
]) {
  await cdp.evaluate(`(() => {
    document.getElementById('message-input').value = ${JSON.stringify(texto)};
    document.getElementById('send-button').click();
    return true;
  })()`);
  // Esperar a que termine la respuesta (el bloque plegable aparece).
  await waitFor(
    cdp,
    `document.querySelectorAll('details.thinking-block').length > 0 && !window.msnai.respondingChats.has(window.msnai.currentChatId)`,
    180000,
    "respuesta",
  ).catch(() => {});
  await sleep(1500);

  // ¿Hubo razonamiento? ¿queda guardado DENTRO del contenido del mensaje?
  const estado = JSON.parse(
    await cdp.evaluate(`(() => {
      const a = window.msnai;
      const chat = a.chats.find(c => c.id === a.currentChatId);
      const ultimo = chat && chat.messages[chat.messages.length - 1];
      return JSON.stringify({
        bloques_en_dom: document.querySelectorAll('details.thinking-block').length,
        mensaje_tiene_campo_thinking: !!(ultimo && ultimo.thinking),
        longitud_thinking: ultimo && ultimo.thinking ? ultimo.thinking.length : 0,
        contenido_incluye_details: !!(ultimo && String(ultimo.content).includes('thinking-block')),
        contenido: ultimo ? String(ultimo.content).slice(0, 180) : null,
      });
    })()`),
  );
  console.log(`  tras "${texto.slice(0, 28)}...":`, JSON.stringify(estado));
}

const reqsChat = JSON.parse(await cdp.evaluate(`JSON.stringify(window.__reqs)`));
console.log("Peticiones enviadas:\n");
for (const r of reqsChat) {
  console.log(
    `  ${r.endpoint} model=${r.model} think=${JSON.stringify(r.think)} ` +
      `lleva_details=${r.lleva_details} longitud=${r.longitud}`,
  );
}
const segunda = reqsChat[reqsChat.length - 1];
console.log("\n--- Extracto de la SEGUNDA peticion (historial) ---");
console.log(segunda.extracto);
console.log("\nVEREDICTO chat individual:");
console.log(
  segunda.lleva_details
    ? "  ⚠️  el razonamiento SÍ se envía al modelo (HTML crudo dentro del historial)"
    : "  ✅ el razonamiento NO se envía al modelo",
);

// ------------------------------------------------------- SALA DE EXPERTOS
console.log("\n\n=== SALA DE EXPERTOS ===\n");
await cdp.evaluate(`(() => { window.__reqs = []; return true; })()`);
await cdp.evaluate(`document.getElementById('new-room-btn').click(); true`);
await waitFor(
  cdp,
  `document.querySelectorAll('.expert-room-model-checkbox').length > 0`,
  20000,
  "modal",
);
await cdp.evaluate(`(() => {
  const pick = (n) => {
    const cb = document.querySelector('input.expert-room-model-checkbox[value="' + n + '"]');
    if (!cb) throw new Error('falta ' + n);
    cb.click();
  };
  pick('minimax-m3.1-flash:cloud');
  pick('llama3.2:latest');
  document.getElementById('room-title-input').value = 'Sala Contexto';
  document.getElementById('create-expert-room-btn').click();
  return true;
})()`);
await sleep(2500);

for (const texto of [
  "Explica en dos frases que es el arte barroco y por que surgio en ese momento.",
  "Ahora resume en una frase la idea principal de lo que has dicho antes.",
]) {
  await cdp.evaluate(`(() => {
    document.getElementById('message-input').value = ${JSON.stringify(texto)};
    document.getElementById('send-button').click();
    return true;
  })()`);
  await sleep(12000);
}

const reqsSala = JSON.parse(await cdp.evaluate(`JSON.stringify(window.__reqs)`));
console.log("Peticiones enviadas:\n");
for (const r of reqsSala) {
  console.log(
    `  ${r.endpoint} model=${r.model} think=${JSON.stringify(r.think)} ` +
      `lleva_details=${r.lleva_details} longitud=${r.longitud}`,
  );
}
const conDetalles = reqsSala.filter((r) => r.lleva_details);
console.log("\nVEREDICTO sala de expertos:");
console.log(
  conDetalles.length
    ? `  ⚠️  ${conDetalles.length} petición(es) incluyen el razonamiento`
    : "  ✅ el razonamiento NO se envía a los modelos",
);

// ------------------------------------------- CON LA OPCION ACTIVADA
console.log("\n\n=== CON settings.sendReasoning = true ===\n");
await cdp.evaluate(`(() => {
  const s = JSON.parse(localStorage.getItem('msnai-settings') || '{}');
  s.sendReasoning = true;
  localStorage.setItem('msnai-settings', JSON.stringify(s));
  return true;
})()`);
await cdp.send("Page.reload", {});
await waitFor(
  cdp,
  `!!(window.msnai && window.msnai.availableModels && window.msnai.availableModels.length > 0)`,
  40000,
  "recarga",
);
await cdp.evaluate(`(() => {
  window.__reqs = [];
  const original = window.fetch;
  window.fetch = async function (input, init) {
    try {
      const url = typeof input === 'string' ? input : (input && input.url) || '';
      if ((String(url).includes('/api/generate') || String(url).includes('/api/chat')) && init && init.body) {
        const body = JSON.parse(init.body);
        const serializado = JSON.stringify(body);
        window.__reqs.push({
          endpoint: url.includes('/api/generate') ? '/api/generate' : '/api/chat',
          model: body.model,
          lleva_details: serializado.includes('thinking-block'),
          lleva_marcador: serializado.includes('[razonamiento interno]'),
          longitud: serializado.length,
        });
      }
    } catch {}
    return original.apply(this, arguments);
  };
  return true;
})()`);
await cdp.evaluate(`(() => {
  const a = window.msnai;
  a.createNewChat();
  const sel = document.getElementById('model-select');
  if (sel) { sel.value = 'minimax-m3.1-flash:cloud'; sel.dispatchEvent(new Event('change')); }
  return true;
})()`);
await sleep(800);
for (const texto of [
  "Explica en dos frases que es el arte barroco y por que surgio en ese momento.",
  "Ahora resume en una frase la idea principal de lo que has dicho antes.",
]) {
  await cdp.evaluate(`(() => {
    document.getElementById('message-input').value = ${JSON.stringify(texto)};
    document.getElementById('send-button').click();
    return true;
  })()`);
  await waitFor(
    cdp,
    `document.querySelectorAll('details.thinking-block').length > 0 && !window.msnai.respondingChats.has(window.msnai.currentChatId)`,
    180000,
    "respuesta",
  ).catch(() => {});
  await sleep(1500);
}
const reqsOn = JSON.parse(await cdp.evaluate(`JSON.stringify(window.__reqs)`));
console.log("Peticiones enviadas:\n");
for (const r of reqsOn) {
  console.log(
    `  ${r.endpoint} lleva_marcador=${r.lleva_marcador} longitud=${r.longitud}`,
  );
}
const segundaOn = reqsOn[reqsOn.length - 1];
console.log("\nVEREDICTO con la opción activada:");
console.log(
  segundaOn && segundaOn.lleva_marcador
    ? "  ✅ el razonamiento SÍ se envía (como pide el ajuste)"
    : "  ❌ el razonamiento NO se envía (el ajuste no se aplica)",
);

// Sala de expertos con la opción activada (otro camino de código).
await cdp.evaluate(`(() => { window.__reqs = []; return true; })()`);
await cdp.evaluate(`document.getElementById('new-room-btn').click(); true`);
await waitFor(
  cdp,
  `document.querySelectorAll('.expert-room-model-checkbox').length > 0`,
  20000,
  "modal",
);
await cdp.evaluate(`(() => {
  const pick = (n) => {
    const cb = document.querySelector('input.expert-room-model-checkbox[value="' + n + '"]');
    if (!cb) throw new Error('falta ' + n);
    cb.click();
  };
  pick('minimax-m3.1-flash:cloud');
  pick('llama3.2:latest');
  document.getElementById('room-title-input').value = 'Sala Con Razonamiento';
  document.getElementById('create-expert-room-btn').click();
  return true;
})()`);
await sleep(2500);
await cdp.evaluate(`(() => {
  document.getElementById('message-input').value = 'Explica en dos frases que es el arte barroco.';
  document.getElementById('send-button').click();
  return true;
})()`);
await sleep(14000);
await cdp.evaluate(`(() => {
  document.getElementById('message-input').value = 'Ahora resume la idea principal.';
  document.getElementById('send-button').click();
  return true;
})()`);
await sleep(14000);

const reqsSalaOn = JSON.parse(await cdp.evaluate(`JSON.stringify(window.__reqs)`));
console.log("\n--- Sala con la opción activada ---");
const conMarcador = reqsSalaOn.filter((r) => r.lleva_marcador);
console.log(
  `  peticiones con el marcador de razonamiento: ${conMarcador.length} de ${reqsSalaOn.length}`,
);
console.log(
  conMarcador.length
    ? "  ✅ la sala también envía el razonamiento cuando se pide"
    : "  ❌ la sala NO envía el razonamiento (el ajuste no se aplica)",
);

cdp.close();
chrome.kill("SIGKILL");
process.exit(0);

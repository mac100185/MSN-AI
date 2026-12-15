/**
 * E83 (QA del 13/12/2026): los prompts REALES de la ronda, replicados.
 *
 * QUE COMPRUEBA ESTA PRUEBA:
 *
 *   A. Los DOS chats individuales de la QA, con el prompt EXACTO que mando la
 *      QA (se saca del export de chats, no se reescribe): la respuesta llega,
 *      el bloque de codigo se pinta ENTERO y con palabras clave, y el
 *      mensaje del usuario llega intacto.
 *
 *   B. La SALA de expertos, con su prompt EXACTO: los dos participantes
 *      responden, y en el turno siguiente el historial del OTRO participante
 *      NO lleva el marcador "la app recorta por el limite de contexto" (el
 *      que hizo que minimax creyera que el `enciclopedia.html` habia llegado
 *      cortado a mitad del `<script>` y rehiciera el proyecto entero).
 *
 *   C. Los NOMBRES DE DESCARGA: dos bloques que se llaman igual, en mensajes
 *      distintos, se descargan con nombres DISTINTOS y sin el "(1)" que pone
 *      el sistema.
 *
 * La evidencia se DESCUBRE (E63): si la QA no ha dejado el export de chats,
 * la prueba se salta.
 */
import { createRequire } from "node:module";
import {
  APP_URL,
  connect,
  findTarget,
  launchChrome,
  sleep,
  waitForAppReady,
} from "./helper_cdp.mjs";

const require = createRequire(import.meta.url);
const { evidenciaQA } = require("../unit/evidencia_qa.js");

const REPO = new URL("../../", import.meta.url).pathname;
const ev = evidenciaQA(REPO);
const chats = ev.chats() || [];
if (!chats.length) {
  console.log(`  ℹ️  ${ev.aviso}: la prueba se salta.`);
  process.exit(0);
}

/** El primer mensaje de usuario de un chat (el prompt EXACTO de la QA). */
function primerPrompt(chat) {
  const m = (chat.messages || []).find((x) => x.type === "user");
  return m ? String(m.content || "") : "";
}

const individuales = chats.filter((c) => !c.isExpertRoom);
const sala = chats.find((c) => c.isExpertRoom);
if (!individuales.length || !sala) {
  console.log("  ℹ️  Esta ronda no tiene los 3 chats: la prueba se salta.");
  process.exit(0);
}

const PROMPT_CUENTO = primerPrompt(individuales[1]) || primerPrompt(individuales[0]);
const PROMPT_GRANDE = primerPrompt(individuales[0]);
const PROMPT_SALA = primerPrompt(sala);

console.log(
  `  (prompts exactos: cuento=${PROMPT_CUENTO.length} ch, ` +
    `grande=${PROMPT_GRANDE.length} ch, sala=${PROMPT_SALA.length} ch)`,
);

let fallos = 0;
const detalle = [];
function check(nombre, cond, info = "") {
  if (cond) {
    console.log(`  ✅ ${nombre}${info ? " — " + info : ""}`);
  } else {
    fallos++;
    detalle.push(`${nombre}${info ? " — " + info : ""}`);
    console.log(`  ❌ ${nombre}${info ? " — " + info : ""}`);
  }
}

// El entregable: un HTML con el nombre que uso la QA ("enciclopedia.html"),
// para reproducir la colision de nombres de descarga.
const ENTREGABLE = [
  "<!DOCTYPE html>",
  '<html lang="es">',
  "<head>",
  '  <meta charset="utf-8"/>',
  "  <title>Enciclopedia 3D</title>",
  "  <style>",
  "    body { margin: 0; background: #0b1020; color: #e8f0ff; font-family: sans-serif; }",
  "    #escena { width: 100vw; height: 100vh; display: block; }",
  "  </style>",
  "</head>",
  "<body>",
  '  <canvas id="escena"></canvas>',
  "  <script>",
  "    const estado = { listo: false, capas: [] };",
  "    function iniciar() {",
  "      const canvas = document.getElementById('escena');",
  "      const ctx = canvas.getContext('2d');",
  "      function dibujar() {",
  "        ctx.fillStyle = '#0b1020';",
  "        ctx.fillRect(0, 0, canvas.width, canvas.height);",
  "        estado.listo = true;",
  "        requestAnimationFrame(dibujar);",
  "      }",
  "      dibujar();",
  "    }",
  "    window.__ENC_READY__ = true;",
  "    iniciar();",
  "  </script>",
  "</body>",
  "</html>",
].join("\n");

// El mensaje de prosa larga que dio gemma en la primera ronda de la QA
// (2 312 caracteres, SOLO prosa: sin un solo bloque de codigo).
const PROSA_LARGA = Array.from(
  { length: 34 },
  (_, i) =>
    `### ${i + 1}. Parte de la arquitectura\n` +
    `El sistema nervioso se modela con tres estructuras: el cerebro, la ` +
    `medula espinal completa y la neurona completa. Cada una tiene su ` +
    `escena, su camara y su material. El archivo final se llama ` +
    `enciclopedia.html y lleva un unico script final que carga el motor.`,
).join("\n");

const chrome = launchChrome();
if (!chrome) {
  console.log("⚠️  No se encontro Chrome: la prueba se salta.");
  process.exit(0);
}

try {
  const cdp = await connect(await findTarget());
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");

  // El doble del fetch: guarda los prompts y responde con el entregable.
  // Cada peticion devuelve un bloque de codigo con un nombre distinto,
  // para que el usuario los descargue y se comprueben los nombres.
  const DOBLE = `
  (() => {
    if (window.__doblePuesto) return;
    window.__doblePuesto = true;
    const original = window.fetch;
    window.__peticiones = [];
    window.__nombres = [];
    // Se capturan los nombres de descarga REALES (los que se entregan al
    // sistema: si se repiten, el sistema pone "(1)").
    const clickOriginal = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      if (this.hasAttribute('download')) {
        window.__nombres.push(this.getAttribute('download') || '');
        return; // no se descarga de verdad (no hay nada que descargar)
      }
      return clickOriginal.apply(this, arguments);
    };
    window.fetch = async function (input, init) {
      const url = typeof input === 'string' ? input : (input && input.url) || '';
      if (!url.includes('/api/chat') && !url.includes('/api/generate')) {
        return original.apply(this, arguments);
      }
      let body = {};
      try { body = init && init.body ? JSON.parse(init.body) : {}; } catch (e) {}
      const esChat = url.includes('/api/chat');
      const prompt = esChat
        ? (body.messages || []).map(m => (m && m.content) || '').join('\\n')
        : (body.prompt || '');
      window.__peticiones.push({
        model: body.model || '',
        prompt: String(prompt),
        think: body.think,
      });
      // La sala (E83): el primer participante entrega SOLO prosa, como gemma
      // en la primera ronda de la QA. El segundo entrega el codigo.
      const esSala = /gemma4:31b-cloud/.test(body.model || '') ||
        /minimax/.test(body.model || '');
      const soloProsa = window.__soloProsa && esSala;
      const T = String.fromCharCode(96);
      const FENCE = T + T + T;
      const completo = soloProsa
        ? ${JSON.stringify(PROSA_LARGA)}
        : 'Aqui tienes el archivo ' + T + 'enciclopedia.html' + T + ':\\n\\n' +
          FENCE + 'html\\n' + ${JSON.stringify(ENTREGABLE)} + '\\n' + FENCE;
      const trozos = [];
      const partes = Math.ceil(completo.length / 24);
      for (let i = 0; i < completo.length; i += partes) trozos.push(completo.slice(i, i + partes));
      const stream = new ReadableStream({
        async start(controller) {
          const en = new TextEncoder();
          for (const t of trozos) {
            const trozo = esChat
              ? JSON.stringify({ model: body.model, message: { content: t }, done: false }) + '\\n'
              : JSON.stringify({ model: body.model, response: t, done: false }) + '\\n';
            controller.enqueue(en.encode(trozo));
            await new Promise(r => setTimeout(r, 1));
          }
          const fin = esChat
            ? JSON.stringify({ model: body.model, message: { content: '' }, done: true, done_reason: 'stop' }) + '\\n'
            : JSON.stringify({ model: body.model, response: '', done: true, done_reason: 'stop' }) + '\\n';
          controller.enqueue(en.encode(fin));
          controller.close();
        },
      });
      return new Response(stream, { status: 200, headers: { 'Content-Type': 'application/x-ndjson' } });
    };
  })();
  `;
  await cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: DOBLE });
  await cdp.send("Page.navigate", { url: APP_URL });
  await waitForAppReady(cdp);
  await sleep(900);

  // ---------------------------------------------------------------
  console.log("\n=== A) el chat individual con el prompt EXACTO de la QA ===");

  const ind = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const id = 'qa-e83-ind-' + Date.now();
    const chat = {
      id, type: 'chat', isExpertRoom: false, title: 'QA E83 individual',
      titleManuallySet: true, date: new Date().toISOString(),
      model: (app.availableModels.find(m => app.isCloudModel(String(m.name || ''))) || {}).name || '',
      messages: [], attachments: [],
    };
    app.chats.unshift(chat);
    app.saveChats();
    app.selectChat(id);
    await new Promise(r => setTimeout(r, 400));
    window.__peticiones = [];
    window.__nombres = [];
    const input = document.getElementById('message-input');
    input.value = ${JSON.stringify(PROMPT_GRANDE)};
    document.getElementById('send-button').click();
    for (let i = 0; i < 600; i++) {
      await new Promise(r => setTimeout(r, 250));
      if (!app.respondingChats.has(id)) break;
    }
    await new Promise(r => setTimeout(r, 2500));
    const area = document.getElementById('messages-area');
    const nodos = area ? [...area.querySelectorAll('.message')] : [];
    const deIA = nodos.filter(n => n.querySelector('.message-ai'));
    // Se descargan TODOS los bloques de todos los mensajes de IA.
    for (const n of deIA) {
      for (const b of n.querySelectorAll('button')) {
        if (/descargar/i.test(b.textContent)) b.click();
      }
    }
    await new Promise(r => setTimeout(r, 300));
    const peticiones = window.__peticiones.slice();
    const nombres = window.__nombres.slice();
    const c = app.chats.find(x => x.id === id);
    return {
      nPeticiones: peticiones.length,
      promptEntero: peticiones.some(p => p.prompt.includes(
        ${JSON.stringify(PROMPT_GRANDE.slice(0, 300))}
      )),
      lenPromptEnviado: peticiones.length ? peticiones[0].prompt.length : 0,
      nMensajesIA: deIA.length,
      bloques: deIA.map(n => n.querySelectorAll('pre > code').length),
      lenBloque: deIA[0]
        ? (deIA[0].querySelector('pre > code') || { textContent: '' }).textContent.length
        : 0,
      keywords: deIA[0] ? deIA[0].querySelectorAll('.hljs-keyword').length : 0,
      nombres,
      nombreEnElModelo: c && c.messages[1] ? String(c.messages[1].content || '').length : 0,
    };
  })()`);

  check(
    "el chat individual responde",
    ind.nPeticiones >= 1,
    `${ind.nPeticiones} peticion(es)`,
  );
  check(
    "el prompt EXACTO de la QA llega al modelo",
    ind.promptEntero === true,
    `${ind.lenPromptEnviado} chars enviados`,
  );
  check(
    "la respuesta se pinta",
    ind.nMensajesIA >= 1,
    `${ind.nMensajesIA} mensaje(s) de IA`,
  );
  check(
    "el bloque de codigo se pinta ENTERO",
    ind.bloques[0] === 1 && ind.lenBloque >= ENTREGABLE.length - 20,
    `${ind.lenBloque} chars (el entregable tiene ${ENTREGABLE.length})`,
  );
  check(
    "el bloque tiene palabras clave",
    ind.keywords > 0,
    `${ind.keywords} palabras clave`,
  );

  // ---------------------------------------------------------------
  console.log(
    "\n=== B) la sala con el prompt EXACTO de la QA: el historial no miente ===",
  );

  const salaRes = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const modelos = app.availableModels
      .filter(m => app.isCloudModel(String(m.name || '')))
      .map(m => m.name).slice(0, 2);
    if (modelos.length < 2) return { error: 'hacen falta dos modelos cloud' };
    const id = 'qa-e83-sala-' + Date.now();
    const chat = {
      id, type: 'expert-room', isExpertRoom: true, title: 'QA E83 sala',
      titleManuallySet: true, date: new Date().toISOString(),
      models: modelos, model: modelos[0], messages: [], attachments: [],
    };
    app.chats.unshift(chat);
    app.saveChats();
    app.selectChat(id);
    await new Promise(r => setTimeout(r, 400));

    // Ronda 1: el primer participante (gemma) entrega SOLO prosa.
    window.__soloProsa = true;
    window.__peticiones = [];
    const input = document.getElementById('message-input');
    input.value = ${JSON.stringify(PROMPT_SALA)};
    document.getElementById('send-button').click();
    for (let i = 0; i < 600; i++) {
      await new Promise(r => setTimeout(r, 250));
      if (!app.respondingChats.has(id)) break;
    }
    await new Promise(r => setTimeout(r, 2500));
    const ronda1 = window.__peticiones.slice();

    // Ronda 2: ahora los dos entregan codigo, y el historial ya lleva la
    // prosa del otro participante (que es la que se recortaba).
    window.__soloProsa = false;
    window.__peticiones = [];
    input.value = 'excelente, iniciemos la construccion.';
    document.getElementById('send-button').click();
    for (let i = 0; i < 600; i++) {
      await new Promise(r => setTimeout(r, 250));
      if (!app.respondingChats.has(id)) break;
    }
    await new Promise(r => setTimeout(r, 2500));
    const ronda2 = window.__peticiones.slice();

    return {
      error: '',
      ronda1: ronda1.length,
      ronda2: ronda2.length,
      ronda2ConMarcador: ronda2.filter(p =>
        p.prompt.includes('la app recorta por el limite de contexto')
      ).length,
      ronda2ConExtracto: ronda2.filter(p =>
        p.prompt.includes('extracto del mensaje')
      ).length,
      ronda2ConCodigoAjeno: ronda2.filter(p =>
        p.prompt.includes('[codigo html:')
      ).length,
      ronda2Promptes: ronda2.map(p => p.prompt.length),
    };
  })()`);

  if (salaRes.error) {
    check("la sala de expertos", false, salaRes.error);
  } else {
    check(
      "la sala responde en las DOS rondas",
      salaRes.ronda1 >= 2 && salaRes.ronda2 >= 2,
      `ronda 1: ${salaRes.ronda1}, ronda 2: ${salaRes.ronda2}`,
    );
    check(
      "el historial NO lleva el marcador 'la app recorta por el limite de contexto'",
      salaRes.ronda2ConMarcador === 0,
      `${salaRes.ronda2ConMarcador} de ${salaRes.ronda2} peticiones lo llevan`,
    );
    check(
      "el mensaje ajeno va como EXTRACTO (con su marca honesta)",
      salaRes.ronda2ConExtracto >= 1,
      `${salaRes.ronda2ConExtracto} de ${salaRes.ronda2}`,
    );
    check(
      "y el codigo del otro participante sigue resumido",
      salaRes.ronda2ConCodigoAjeno >= 1,
      `${salaRes.ronda2ConCodigoAjeno} de ${salaRes.ronda2}`,
    );
  }

  // ---------------------------------------------------------------
  console.log(
    "\n=== C) los nombres de descarga no se pisan (el '(1)' del sistema) ===",
  );

  const desc = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const id = 'qa-e83-desc-' + Date.now();
    const chat = {
      id, type: 'chat', isExpertRoom: false, title: 'QA E83 descargas',
      titleManuallySet: true, date: new Date().toISOString(),
      model: (app.availableModels.find(m => app.isCloudModel(String(m.name || ''))) || {}).name || '',
      messages: [], attachments: [],
    };
    app.chats.unshift(chat);
    app.saveChats();
    app.selectChat(id);
    await new Promise(r => setTimeout(r, 400));
    window.__nombres = [];
    // Dos mensajes con un bloque que se llama IGUAL, como en la QA
    // (enciclopedia.html y enciclopedia-2.html).
    const c = app.chats.find(x => x.id === id);
    const T = String.fromCharCode(96);
    const FENCE = T + T + T;
    for (const nombre of ['enciclopedia.html', 'enciclopedia.html', 'enciclopedia-2.html']) {
      c.messages.push({
        type: 'ai', model: chat.model, timestamp: String(Date.now()),
        content: 'Entrego el archivo ' + T + nombre + T + ':\\n\\n' +
          FENCE + 'html\\n' +
          '<!-- ' + nombre + ' -->\\n' +
          'const x = 1;\\n' +
          FENCE,
      });
    }
    app.saveChats();
    await app.renderMessages(c);
    await new Promise(r => setTimeout(r, 600));
    const area = document.getElementById('messages-area');
    const nodos = area ? [...area.querySelectorAll('.message')] : [];
    for (const n of nodos) {
      for (const b of n.querySelectorAll('button')) {
        if (/descargar/i.test(b.textContent)) b.click();
      }
    }
    await new Promise(r => setTimeout(r, 300));
    return { nombres: window.__nombres.slice() };
  })()`);

  const nombres = desc.nombres || [];
  check(
    "se descargaron los tres bloques",
    nombres.length >= 3,
    `${nombres.length} descarga(s): ${JSON.stringify(nombres)}`,
  );
  check(
    "los nombres son DISTINTOS",
    new Set(nombres).size === nombres.length,
    JSON.stringify(nombres),
  );
  check(
    "ninguno lleva el '(1)' del sistema",
    !nombres.some((n) => /\(\d+\)/.test(n)),
    JSON.stringify(nombres),
  );
  check(
    "y el que ya se llamaba 'enciclopedia-2' NO lo recibe otra vez",
    nombres.filter((n) => n === "enciclopedia-2.html").length <= 1,
    JSON.stringify(nombres),
  );

  console.log("");
  if (fallos) {
    console.log(`  ❌ ${fallos} fallo(s):`);
    for (const d of detalle) console.log(`     - ${d}`);
  } else {
    console.log("  ✅ todo correcto");
  }
  await cdp.send("Browser.close").catch(() => {});
  process.exit(fallos ? 1 : 0);
} catch (e) {
  console.log("error:", e && e.message ? e.message : e);
  process.exit(1);
} finally {
  try {
    chrome.kill("SIGKILL");
  } catch {
    /* ya estaba muerto */
  }
}

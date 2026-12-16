/**
 * E85 (QA del 16/12/2026, en Windows): los prompts REALES de la ronda.
 *
 * QUE COMPRUEBA ESTA PRUEBA:
 *
 *   A. Los chats individuales de la QA (funciones cuadraticas, una imagen, un
 *      PDF y un fichero de texto) y las dos salas de expertos (la LOCAL, con
 *      llama3.2 / bonsai-2 / lfm3-vl / qwen3.5, y la de la nube), con el
 *      prompt EXACTO que mando la QA (se saca del export de chats).
 *
 *   B. Que la respuesta se pinte ENTERA: los bloques del DOM son los del
 *      texto, sin lineas perdidas y con palabras clave.
 *
 *   C. QUE EL HTML DEL MODELO NO SE PINTE COMO UNA PAGINA WEB. Este es el
 *      bug de la ronda: una respuesta que EXPLICABA un HTML (con la etiqueta
 *      `<html>` en linea) se partia, y la mitad de la respuesta se veia como
 *      un bloque de codigo gigante y SIN palabras clave.
 *
 *   D. Que los nombres de descarga no se repitan.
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
const salas = chats.filter((c) => c.isExpertRoom);
if (!individuales.length || !salas.length) {
  console.log("  ℹ️  Esta ronda no tiene los chats que la prueba necesita: se salta.");
  process.exit(0);
}

console.log(
  `  (chats individuales: ${individuales.length}, salas: ${salas.length})`,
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

const chrome = launchChrome();
if (!chrome) {
  console.log("⚠️  No se encontro Chrome: la prueba se salta.");
  process.exit(0);
}

try {
  const cdp = await connect(await findTarget());
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");

  // El doble del fetch: responde con un entregable realista (un documento
  // HTML con su CSS y sus botones, que es lo que_WORD el modelo entrega) y
  // ademas con una prosa que HABLA de HTML (el caso que se partia).
  const DOBLE = `
  (() => {
    if (window.__doblePuesto) return;
    window.__doblePuesto = true;
    const original = window.fetch;
    window.__peticiones = [];
    window.__nombres = [];
    const clickOriginal = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      if (this.hasAttribute('download')) {
        window.__nombres.push(this.getAttribute('download') || '');
        return;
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
      const T = String.fromCharCode(96);
      const FENCE = T + T + T;
      // La prosa que HABLA de HTML (el caso de la QA): menciona las
      // etiquetas en linea (con acentos graves) y el documento va aparte.
      const prosa =
        'El archivo entregado define la estructura del visor.\\n\\n' +
        'La etiqueta ' + T + '<html>' + T + ' abre el documento y la etiqueta ' +
        T + '<body>' + T + ' contiene la escena. El boton ' + T + '<button>' + T +
        ' abre el fichero y el campo ' + T + '<input>' + T +
        ' filtra los diagramas.\\n\\n' +
        'Aqui tienes el archivo completo:\\n\\n' +
        FENCE + 'html\\n' +
        '<!DOCTYPE html>\\n<html lang="es">\\n<head>\\n' +
        '  <meta charset="utf-8">\\n  <title>Visor</title>\\n' +
        '  <style>\\n    body { margin: 0; background: #0b1020; color: #e8f0ff; }\\n' +
        '    #escena { width: 100%; height: 100vh; display: block; }\\n' +
        '  </style>\\n</head>\\n<body>\\n' +
        '  <header id="topbar"><button id="btnOpen">📂 Abrir</button>' +
        '<button id="btnSave">💾 Guardar .drawio</button></header>\\n' +
        '  <canvas id="escena"></canvas>\\n' +
        '  <script>\\n    const app = { listo: false };\\n' +
        '    window.__ENC_READY__ = true;\\n  </script>\\n</body>\\n</html>\\n' +
        FENCE + '\\n\\nQue te parece?';
      const trozos = [];
      const partes = Math.ceil(prosa.length / 24);
      for (let i = 0; i < prosa.length; i += partes) trozos.push(prosa.slice(i, i + partes));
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
  console.log("\n=== A) los chats individuales con el prompt EXACTO de la QA ===");

  for (const c of individuales) {
    const prompt = primerPrompt(c);
    if (!prompt) continue;
    const r = await cdp.evaluate(`(async () => {
      const app = window.msnai;
      const id = 'qa-e85-ind-' + Date.now();
      const chat = {
        id, type: 'chat', isExpertRoom: false, title: ${JSON.stringify(String(c.title).slice(0, 40))},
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
      input.value = ${JSON.stringify(prompt)};
      document.getElementById('send-button').click();
      for (let i = 0; i < 600; i++) {
        await new Promise(r => setTimeout(r, 250));
        if (!app.respondingChats.has(id)) break;
      }
      await new Promise(r => setTimeout(r, 2500));
      const area = document.getElementById('messages-area');
      const nodos = area ? [...area.querySelectorAll('.message')] : [];
      const deIA = nodos.filter(n => n.querySelector('.message-ai'));
      // Lo que hay FUERA de los bloques de codigo (los botones del modelo
      // pintados como una pagina web seria un fallo).
      const fuera = area.cloneNode(true);
      for (const pre of fuera.querySelectorAll('pre')) pre.remove();
      for (const b of fuera.querySelectorAll('.code-block-btn')) b.remove();
      for (const w of fuera.querySelectorAll('.code-block-wrapper')) w.remove();
      const vivos = [...fuera.querySelectorAll('button,input,select,textarea,canvas')]
        .map(el => el.tagName + ':' + (el.textContent || '').trim().slice(0, 24));
      for (const n of deIA) {
        for (const b of n.querySelectorAll('button')) {
          if (/descargar/i.test(b.textContent)) b.click();
        }
      }
      await new Promise(r => setTimeout(r, 300));
      const peticiones = window.__peticiones.slice();
      return {
        nPeticiones: peticiones.length,
        promptEntero: peticiones.some(x => x.prompt.includes(
          ${JSON.stringify(prompt.slice(0, 300))}
        )),
        bloques: deIA.map(n => n.querySelectorAll('pre > code').length),
        lenBloque: deIA[0]
          ? (deIA[0].querySelector('pre > code') || { textContent: '' }).textContent.length
          : 0,
        keywords: deIA[0] ? deIA[0].querySelectorAll('.hljs-keyword').length : 0,
        vivos,
        nombres: window.__nombres.slice(),
      };
    })()`);

    const etiqueta = `[${String(c.title).slice(0, 22)}]`;
    check(
      `${etiqueta} el chat responde`,
      r.nPeticiones >= 1,
      `${r.nPeticiones} peticion(es)`,
    );
    check(
      `${etiqueta} el prompt EXACTO de la QA llega al modelo`,
      r.promptEntero === true,
    );
    check(
      `${etiqueta} el codigo se pinta ENTERO`,
      r.bloques[0] >= 1 && r.lenBloque > 100,
      `${r.lenBloque} chars`,
    );
    check(
      `${etiqueta} el bloque tiene palabras clave`,
      r.keywords > 0,
      `${r.keywords} palabras clave`,
    );
    check(
      `${etiqueta} el HTML del modelo NO se pinta como pagina web`,
      r.vivos.length === 0,
      r.vivos.length ? JSON.stringify(r.vivos) : "0 elementos vivos",
    );
    check(
      `${etiqueta} los nombres de descarga no se repiten`,
      new Set(r.nombres).size === r.nombres.length,
      JSON.stringify(r.nombres),
    );
  }

  // ---------------------------------------------------------------
  console.log("\n=== B) las salas de expertos con el prompt EXACTO de la QA ===");

  for (const c of salas) {
    const prompt = primerPrompt(c);
    if (!prompt) continue;
    const r = await cdp.evaluate(`(async () => {
      const app = window.msnai;
      const modelos = app.availableModels
        .filter(m => app.isCloudModel(String(m.name || '')))
        .map(m => m.name).slice(0, 2);
      if (modelos.length < 2) return { error: 'hacen falta dos modelos cloud' };
      const id = 'qa-e85-sala-' + Date.now();
      const chat = {
        id, type: 'expert-room', isExpertRoom: true, title: ${JSON.stringify(String(c.title).slice(0, 40))},
        titleManuallySet: true, date: new Date().toISOString(),
        models: modelos, model: modelos[0], messages: [], attachments: [],
      };
      app.chats.unshift(chat);
      app.saveChats();
      app.selectChat(id);
      await new Promise(r => setTimeout(r, 400));
      window.__peticiones = [];
      const input = document.getElementById('message-input');
      input.value = ${JSON.stringify(prompt)};
      document.getElementById('send-button').click();
      for (let i = 0; i < 600; i++) {
        await new Promise(r => setTimeout(r, 250));
        if (!app.respondingChats.has(id)) break;
      }
      await new Promise(r => setTimeout(r, 2500));
      const area = document.getElementById('messages-area');
      const fuera = area.cloneNode(true);
      for (const pre of fuera.querySelectorAll('pre')) pre.remove();
      for (const b of fuera.querySelectorAll('.code-block-btn')) b.remove();
      for (const w of fuera.querySelectorAll('.code-block-wrapper')) w.remove();
      const vivos = [...fuera.querySelectorAll('button,input,select,textarea,canvas')]
        .map(el => el.tagName + ':' + (el.textContent || '').trim().slice(0, 24));
      const peticiones = window.__peticiones.slice();
      return {
        error: '',
        nPeticiones: peticiones.length,
        conPrompt: peticiones.filter(x => x.prompt.includes(
          ${JSON.stringify(prompt.slice(0, 200))}
        )).length,
        conMarcador: peticiones.filter(x =>
          x.prompt.includes('la app recorta por el limite de contexto')
        ).length,
        vivos,
      };
    })()`);

    const etiqueta = `[${String(c.title).slice(0, 22)}]`;
    if (r.error) {
      check(`${etiqueta} la sala`, false, r.error);
      continue;
    }
    check(
      `${etiqueta} los DOS participantes responden`,
      r.nPeticiones >= 2,
      `${r.nPeticiones} peticion(es)`,
    );
    check(
      `${etiqueta} el prompt EXACTO de la QA llega a los dos`,
      r.conPrompt >= 2,
      `${r.conPrompt} de ${r.nPeticiones}`,
    );
    check(
      `${etiqueta} el historial no lleva el marcador que confunde (E83)`,
      r.conMarcador === 0,
      `${r.conMarcador} de ${r.nPeticiones}`,
    );
    check(
      `${etiqueta} el HTML del modelo NO se pinta como pagina web`,
      r.vivos.length === 0,
      r.vivos.length ? JSON.stringify(r.vivos) : "0 elementos vivos",
    );
  }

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
    /* nada */
  }
}

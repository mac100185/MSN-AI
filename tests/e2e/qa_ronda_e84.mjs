/**
 * E84 (QA del 15/12/2026): los prompts REALES de la ronda, replicados.
 *
 * QUE COMPRUEBA ESTA PRUEBA:
 *
 *   A. Los DOS chats individuales de la QA (la novela y el visor .drawio) y la
 *      SALA de expertos (el reproductor de MP3), con el prompt EXACTO que
 *      mando la QA (se saca del export de chats, no se reescribe).
 *
 *   B. Que la respuesta se pinte ENTERA: el bloque de codigo con su codigo
 *      completo y con palabras clave.
 *
 *   C. QUE EL HTML DEL MODELO NO SE PINTE COMO UNA PAGINA WEB. Esto es el
 *      bug de la ronda (la captura de la QA): cuando el modelo entrega un
 *      bloque de codigo Y un documento de marcado fuera de ese bloque, el
 *      documento se pintaba vivo (DOMPurify deja `<button>`) y su codigo se
 *      perdia: no se podia copiar ni descargar.
 *
 *   D. Que el historial de la sala no lleva marcadores que confundan al
 *      modelo (E83) y que los nombres de descarga no se pisan (E83).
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

const PROMPTS = individuales.map((c) => ({
  titulo: String(c.title).slice(0, 40),
  prompt: primerPrompt(c),
}));
const PROMPT_SALA = primerPrompt(sala);

console.log(
  `  (prompts exactos: ${PROMPTS.map((p) => `${p.prompt.length}`).join(", ")} ch, sala ${PROMPT_SALA.length} ch)`,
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

// El entregable del modelo: un bloque de codigo Y, FUERA de el, el visor
// (que es JUSTO el caso que fallaba: el HTML crudo se pintaba vivo).
const CODIGO = [
  "const motor = { listo: false, capas: [] };",
  "function iniciar() {",
  "  motor.listo = true;",
  "  document.getElementById('escena').dataset.listo = '1';",
  "}",
  "window.__MOTOR__ = motor;",
].join("\n");

const VISOR = [
  '<header id="topbar">',
  '  <button id="btnOpen" title="Abrir">📂 Abrir</button>',
  '  <button id="btnSave">💾 Guardar .drawio</button>',
  "</header>",
  "<p>Cargando biblioteca...</p>",
].join("\n");

const chrome = launchChrome();
if (!chrome) {
  console.log("⚠️  No se encontro Chrome: la prueba se salta.");
  process.exit(0);
}

try {
  const cdp = await connect(await findTarget());
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");

  // El doble del fetch: responde con el entregable (codigo + visor fuera).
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
      const completo =
        'Aqui tienes el codigo del motor:' + '\\n\\n' +
        FENCE + 'js\\n' + ${JSON.stringify(CODIGO)} + '\\n' + FENCE + '\\n\\n' +
        'Y este es el visor que he hecho:' + '\\n\\n' +
        ${JSON.stringify(VISOR)} + '\\n\\n' +
        'Que te parece?';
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
  console.log("\n=== A) los DOS chats individuales con el prompt EXACTO de la QA ===");

  for (const p of PROMPTS) {
    const r = await cdp.evaluate(`(async () => {
      const app = window.msnai;
      const id = 'qa-e84-ind-' + Date.now();
      const chat = {
        id, type: 'chat', isExpertRoom: false, title: ${JSON.stringify(p.titulo)},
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
      input.value = ${JSON.stringify(p.prompt)};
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
      const botonesVivos = [...fuera.querySelectorAll('button')]
        .map(b => (b.textContent || '').trim());
      // Se descargan los bloques: los nombres tienen que ser distintos.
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
          ${JSON.stringify(p.prompt.slice(0, 300))}
        )),
        bloques: deIA.map(n => n.querySelectorAll('pre > code').length),
        lenBloque: deIA[0]
          ? (deIA[0].querySelector('pre > code') || { textContent: '' }).textContent.length
          : 0,
        keywords: deIA[0] ? deIA[0].querySelectorAll('.hljs-keyword').length : 0,
        botonesVivos,
        nombres: window.__nombres.slice(),
      };
    })()`);

    check(
      `[${p.titulo}] el chat responde`,
      r.nPeticiones >= 1,
      `${r.nPeticiones} peticion(es)`,
    );
    check(
      `[${p.titulo}] el prompt EXACTO de la QA llega al modelo`,
      r.promptEntero === true,
    );
    check(
      `[${p.titulo}] el codigo se pinta ENTERO`,
      r.bloques[0] >= 1 && r.lenBloque >= CODIGO.length - 20,
      `${r.lenBloque} chars (el codigo tiene ${CODIGO.length})`,
    );
    check(
      `[${p.titulo}] el bloque tiene palabras clave`,
      r.keywords > 0,
      `${r.keywords} palabras clave`,
    );
    check(
      `[${p.titulo}] el HTML del modelo NO se pinta como pagina web`,
      r.botonesVivos.length === 0,
      r.botonesVivos.length ? JSON.stringify(r.botonesVivos) : "0 botones vivos",
    );
    check(
      `[${p.titulo}] los nombres de descarga no se repiten`,
      new Set(r.nombres).size === r.nombres.length,
      JSON.stringify(r.nombres),
    );
  }

  // ---------------------------------------------------------------
  console.log("\n=== B) la sala de expertos con el prompt EXACTO de la QA ===");

  const salaRes = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const modelos = app.availableModels
      .filter(m => app.isCloudModel(String(m.name || '')))
      .map(m => m.name).slice(0, 2);
    if (modelos.length < 2) return { error: 'hacen falta dos modelos cloud' };
    const id = 'qa-e84-sala-' + Date.now();
    const chat = {
      id, type: 'expert-room', isExpertRoom: true, title: 'QA E84 sala',
      titleManuallySet: true, date: new Date().toISOString(),
      models: modelos, model: modelos[0], messages: [], attachments: [],
    };
    app.chats.unshift(chat);
    app.saveChats();
    app.selectChat(id);
    await new Promise(r => setTimeout(r, 400));
    window.__peticiones = [];
    const input = document.getElementById('message-input');
    input.value = ${JSON.stringify(PROMPT_SALA)};
    document.getElementById('send-button').click();
    for (let i = 0; i < 600; i++) {
      await new Promise(r => setTimeout(r, 250));
      if (!app.respondingChats.has(id)) break;
    }
    await new Promise(r => setTimeout(r, 2500));
    const peticiones = window.__peticiones.slice();
    const area = document.getElementById('messages-area');
    const fuera = area.cloneNode(true);
    for (const pre of fuera.querySelectorAll('pre')) pre.remove();
    for (const b of fuera.querySelectorAll('.code-block-btn')) b.remove();
    for (const w of fuera.querySelectorAll('.code-block-wrapper')) w.remove();
    return {
      error: '',
      nPeticiones: peticiones.length,
      conPrompt: peticiones.filter(x => x.prompt.includes(
        ${JSON.stringify(PROMPT_SALA.slice(0, 200))}
      )).length,
      conMarcador: peticiones.filter(x =>
        x.prompt.includes('la app recorta por el limite de contexto')
      ).length,
      botonesVivos: [...fuera.querySelectorAll('button')].map(b => (b.textContent || '').trim()),
    };
  })()`);

  if (salaRes.error) {
    check("la sala de expertos", false, salaRes.error);
  } else {
    check(
      "los DOS participantes responden",
      salaRes.nPeticiones >= 2,
      `${salaRes.nPeticiones} peticion(es)`,
    );
    check(
      "el prompt EXACTO de la QA llega a los dos",
      salaRes.conPrompt >= 2,
      `${salaRes.conPrompt} de ${salaRes.nPeticiones}`,
    );
    check(
      "el historial no lleva el marcador que confunde al modelo (E83)",
      salaRes.conMarcador === 0,
      `${salaRes.conMarcador} de ${salaRes.nPeticiones}`,
    );
    check(
      "el HTML del modelo NO se pinta como pagina web",
      salaRes.botonesVivos.length === 0,
      salaRes.botonesVivos.length
        ? JSON.stringify(salaRes.botonesVivos)
        : "0 botones vivos",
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
    /* ya estaba muerto */
  }
}

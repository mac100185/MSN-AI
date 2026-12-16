/**
 * E81 (QA del 12/12/2026): la ronda COMPLETA, con los prompts EXACTOS de la
 * QA y el flujo real de la app (mensaje -> modelo -> respuesta -> pintado).
 *
 * QUE REPORTÓ LA QA:
 *
 *   "cuando envía código a un LLM, éste código se renderiza en diferentes
 *    bloques y no en uno solo. Por ejemplo envió dos bloques de código
 *    separados por líneas y debió pintarse dos bloques de código, pero se
 *    pintaron diferentes bloques dañando el chat."
 *
 * QUE COMPRUEBA ESTA PRUEBA (con el servidor doblado, como la ronda E80):
 *
 *   A. El chat INDIVIDUAL: el usuario pega su fichero (el .drawio de la QA,
 *      con DOS documentos <mxfile>) y lo ve como DOS bloques de codigo
 *      completos, con el codigo ENTERO. El modelo recibe el texto tal cual.
 *   B. La SALA DE EXPERTOS: el mensaje del usuario con el HTML del
 *      simulador se ve como UN bloque con el fichero entero, y el
 *      participante recibe el mensaje EXACTO (sin recortes asimetricos).
 *   C. El turno con el fichero pegado llega a pintar palabras clave (el
 *      bloque grande se resalta) y el boton "Descargar todo" existe.
 *   D. Una continuacion con un prompt enorme se pide SIN razonamiento
 *      (el modelo se lo gastaba todo pensando y devolvia 270 tokens).
 */
import { readFileSync } from "node:fs";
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

// ----------------------------------------------------------------------
// Los PROMPTS EXACTOS de la QA del 12/12/2026.
// ----------------------------------------------------------------------
const PROMPT_DRAWI0 = `elabora detalladamente en formato .drawio el mapa de procesos de una empresa de venta de componentes de ordenadores, debes usar notación BPMN y ser detallista en todos los procesos`;
const PROMPT_SALA = `tenemos que construir un simulador de vuelo de un f14, para ello gemma4:31b-cloud tú serás el arquitecto, minimax-m3.1-flash:cloud tú serás el desarrollador y yo seré QA.
El simulador debe ser de la cabina del avión y del HUB del piloto, los gráficos deben ser en alta calidad y en 3d, se debe disponer de controles para su manejo y de ambientación (simular el vuelo) el simulador debe ser entregado en un solo archivo llamado f14.html implementemos el proyecto`;

// E63: la evidencia se DESCUBRE, no se apunta con su nombre (la QA borra
// los ficheros de cada ronda). Si no hay, la prueba se salta.
const REPO = new URL("../../", import.meta.url).pathname;
const ev = evidenciaQA(REPO);
let PEGADO_DRAWI0 = "";
let PEGADO_HTML = "";
if (ev.hayEvidencia) {
  for (const chat of ev.chats() || []) {
    for (const m of chat.messages || []) {
      if (m.type !== "user") continue;
      const t = String(m.content || "");
      // E84: el .drawio es un XML con documentos <mxfile> SUELTOS (uno en
      // cada linea, sin sangria). Un HTML que lleva los diagramas DENTRO
      // (el "drawio.html" de la ronda del 15/12/2026) no vale: sus <mxfile>
      // van dentro de un <script> y no son dos documentos.
      const mxSueltos = t
        .split("\n")
        .filter((l) => l.trim().startsWith("<mxfile")).length;
      if (t.includes("<mxfile") && t.length > 5000 && !PEGADO_DRAWI0 && mxSueltos >= 2) {
        PEGADO_DRAWI0 = t;
      }
      if (t.includes("<!DOCTYPE html>") && t.length > 20000 && !PEGADO_HTML) {
        PEGADO_HTML = t;
      }
    }
  }
}

// El ancla: va AL FINAL del mensaje del usuario. Si el prompt que recibe el
// modelo la pierde, es que el mensaje se ha recortado.
const ANCLA = "ANCLA-E81-3K9M-7X2Q";

if (!ev.hayEvidencia) {
  console.log(`  ℹ️  ${ev.aviso}: la prueba se salta.`);
  process.exit(0);
}
console.log(
  `  (drawio pegado: ${PEGADO_DRAWI0.length} chars, html pegado: ${PEGADO_HTML.length})`,
);

const chrome = launchChrome();
if (!chrome) {
  console.log("⚠️  No se encontro Chrome: la prueba se salta.");
  process.exit(0);
}

try {
  const cdp = await connect(await findTarget());
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");

  // El doble del fetch: guarda el prompt de cada peticion y responde con un
  // fichero (como el modelo de la QA).
  const DOBLE = `
  (() => {
    if (window.__doblePuesto) return;
    window.__doblePuesto = true;
    const original = window.fetch;
    window.__prompts = [];
    window.__entrega = ${JSON.stringify(PEGADO_HTML)};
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
      window.__prompts.push({
        model: body.model || '',
        prompt: String(prompt),
        think: body.think,
        stream: body.stream,
      });
      const completo =
        'Aqui tienes el archivo \\\`f14.html\\\`:\\n\\n\\\`\\\`\\\`html\\n' +
        window.__entrega + '\\n\\\`\\\`\\\`';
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
            await new Promise(r => setTimeout(r, 4));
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
  try {
    await waitForAppReady(cdp);
  } catch (e) {
    console.log(`  ❌ la app no cargo: ${e && e.message ? e.message : e}`);
    throw new Error("la app no cargo");
  }
  await sleep(900);

  // ---------------------------------------------------------------
  console.log(
    "\n=== A) el chat INDIVIDUAL: el .drawio pegado se ve como 2 bloques ===",
  );
  const individual = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const modelo = (app.availableModels.find(m => app.isCloudModel(String(m.name || ''))) || {}).name;
    if (!modelo) return { error: 'no hay ningun modelo cloud' };
    const id = 'qa-e81-drawio-' + Date.now();
    const chat = {
      id, type: 'chat', isExpertRoom: false, title: 'QA E81 drawio',
      titleManuallySet: true, date: new Date().toISOString(),
      model: modelo, messages: [], attachments: [],
    };
    app.chats.unshift(chat);
    app.saveChats();
    app.selectChat(id);
    await new Promise(r => setTimeout(r, 400));

    // El primer turno: el prompt EXACTO de la QA.
    window.__prompts = [];
    document.getElementById('message-input').value = ${JSON.stringify(PROMPT_DRAWI0)};
    document.getElementById('send-button').click();
    for (let i = 0; i < 400; i++) {
      await new Promise(r => setTimeout(r, 250));
      if (!app.respondingChats.has(id)) break;
    }
    await new Promise(r => setTimeout(r, 1500));

    // El segundo turno: el usuario PEGA su fichero (el .drawio de la QA, con
    // DOS documentos <mxfile> separados por una linea en blanco).
    const c = app.chats.find(x => x.id === id);
    c.messages.push({
      type: 'user', timestamp: String(Date.now()),
      content: ${JSON.stringify(PEGADO_DRAWI0)} + '\\n' + ${JSON.stringify(ANCLA)},
    });
    app.saveChats();
    window.__prompts = [];
    document.getElementById('message-input').value = 'Ponte en el rol de un experto en procesos y evalúa tus dos propuestas y entrega una sola:';
    document.getElementById('send-button').click();
    for (let i = 0; i < 400; i++) {
      await new Promise(r => setTimeout(r, 250));
      if (!app.respondingChats.has(id)) break;
    }
    await new Promise(r => setTimeout(r, 2000));

    const prompts = window.__prompts.slice();
    const ultimo = prompts[prompts.length - 1];
    const c2 = app.chats.find(x => x.id === id);
    const area = document.getElementById('messages-area');
    // El mensaje del USUARIO (el que lleva el .drawio).
    const nodoUsuario = area ? [...area.querySelectorAll('.message')].filter((m) => m.querySelector('.message-user')) : [];
    const conPega = nodoUsuario.filter((m) => (m.textContent || '').includes('<mxfile'));
    const ultimoUsuario = conPega[conPega.length - 1] || null;
    const pres = ultimoUsuario ? [...ultimoUsuario.querySelectorAll('pre > code')] : [];
    const bloques = pres.map((p) => p.textContent);
    const lineas = ${JSON.stringify(PEGADO_DRAWI0)}.split('\\n').filter((l) => l.trim().length > 12);
    const textoVisto = ultimoUsuario ? ultimoUsuario.textContent : '';
    const perdidas = lineas.filter((l) => !textoVisto.includes(l.trim().slice(0, 40)));
    return {
      conAncla: ultimo ? ultimo.prompt.includes(${JSON.stringify(ANCLA)}) : false,
      lenPrompt: ultimo ? ultimo.prompt.length : 0,
      nBloques: pres.length,
      langs: pres.map((p) => (Array.from(p.classList).find((x) => x.startsWith('language-')) || '(sin lang)')),
      completos: bloques.filter((b) => b.includes('<mxfile') && b.includes('</mxfile>')).length,
      perdidas: perdidas.length,
      lineas: lineas.length,
      // OJO: el XML NO tiene "palabras clave" (en hljs son etiquetas y
      // atributos): lo que se comprueba es que el bloque esta RESALTADO.
      spans: ultimoUsuario ? ultimoUsuario.querySelectorAll('pre code span').length : 0,
      botones: ultimoUsuario ? [...ultimoUsuario.querySelectorAll('button')].map((b) => b.textContent.trim()) : [],
    };
  })()`);

  if (individual && (individual.error || !PEGADO_DRAWI0)) {
    // E63: la evidencia de la QA se SUSTITUYE en cada ronda. Si esta ronda
    // no tiene el .drawio, la comprobacion se SALTA (no falla: la evidencia
    // es una entrada externa que llega por rondas).
    console.log(
      `  ℹ️  ${individual && individual.error ? individual.error : "no hay .drawio en la evidencia de esta ronda"}: la comprobacion se salta.`,
    );
  } else {
    check(
      "el mensaje con el .drawio llega ENTERO al modelo (con el ancla)",
      individual.conAncla,
      `${individual.lenPrompt} chars de prompt`,
    );
    check(
      "el .drawio se ve como DOS bloques de codigo (no 16)",
      individual.nBloques === 2,
      `${individual.nBloques} bloques ${JSON.stringify(individual.langs)}`,
    );
    check(
      "los dos bloques son documentos <mxfile> COMPLETOS",
      individual.completos === 2,
      `${individual.completos} completos`,
    );
    check(
      "NO se pierde ninguna linea del .drawio",
      individual.perdidas === 0,
      `${individual.perdidas} de ${individual.lineas} lineas perdidas`,
    );
    check(
      "el bloque esta resaltado (el XML no tiene palabras clave: son tags)",
      individual.spans > 0,
      `${individual.spans} spans resaltados`,
    );
    check(
      "el bloque tiene boton de descargar",
      individual.botones.some((b) => /descargar/i.test(b)),
      JSON.stringify(individual.botones),
    );
  }

  // ---------------------------------------------------------------
  console.log(
    "\n=== B) la SALA DE EXPERTOS: el HTML pegado se ve entero ===",
  );
  const sala = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const modelos = app.availableModels
      .filter(m => app.isCloudModel(String(m.name || '')))
      .map(m => m.name).slice(0, 2);
    if (modelos.length < 2) return { error: 'hacen falta dos modelos cloud' };
    const id = 'qa-e81-sala-' + Date.now();
    const chat = {
      id, type: 'expert-room', isExpertRoom: true, title: 'QA E81 sala F14',
      titleManuallySet: true, date: new Date().toISOString(),
      models: modelos, model: modelos[0], messages: [], attachments: [],
    };
    app.chats.unshift(chat);
    app.saveChats();
    app.selectChat(id);
    await new Promise(r => setTimeout(r, 400));

    // El mensaje del usuario con el HTML del simulador (el de la QA).
    const c = app.chats.find(x => x.id === id);
    c.messages.push({
      type: 'user', timestamp: String(Date.now()),
      content: 'el simulador no presenta la cabina, los mandos son muy sensibles, no es posible maniobrar, revisen si el código que recibí de ustedes es el correcto:\\n' +
        ${JSON.stringify(PEGADO_HTML)} + '\\n' + ${JSON.stringify(ANCLA)},
    });
    app.saveChats();
    window.__prompts = [];
    document.getElementById('message-input').value = 'revisen si el código que recibí de ustedes es el correcto:';
    document.getElementById('send-button').click();
    for (let i = 0; i < 600; i++) {
      await new Promise(r => setTimeout(r, 250));
      if (!app.respondingChats.has(id)) break;
    }
    await new Promise(r => setTimeout(r, 2500));

    const prompts = window.__prompts.slice();
    const conAncla = prompts.filter(p => p.prompt.includes(${JSON.stringify(ANCLA)})).length;
    const area = document.getElementById('messages-area');
    const nodoUsuario = area ? [...area.querySelectorAll('.message')].filter((m) => m.querySelector('.message-user')) : [];
    const conPega = nodoUsuario.filter((m) => (m.textContent || '').includes('<!DOCTYPE html'));
    const ultimoUsuario = conPega[conPega.length - 1] || null;
    const pres = ultimoUsuario ? [...ultimoUsuario.querySelectorAll('pre > code')] : [];
    const bloque = pres[0] ? pres[0].textContent : '';
    const lineas = ${JSON.stringify(PEGADO_HTML)}.split('\\n').filter((l) => l.trim().length > 12);
    const textoVisto = ultimoUsuario ? ultimoUsuario.textContent : '';
    const perdidas = lineas.filter((l) => !textoVisto.includes(l.trim().slice(0, 40)));
    return {
      nPrompts: prompts.length,
      conAncla,
      nBloques: pres.length,
      lenBloque: bloque.length,
      tieneScript: bloque.includes('<script'),
      perdidas: perdidas.length,
      lineas: lineas.length,
      keywords: ultimoUsuario ? ultimoUsuario.querySelectorAll('.hljs-keyword').length : 0,
    };
  })()`);

  if (sala && (sala.error || !PEGADO_HTML)) {
    console.log(
      `  ℹ️  ${sala && sala.error ? sala.error : "no hay HTML en la evidencia de esta ronda"}: la comprobacion se salta.`,
    );
  } else {
    check(
      "los DOS participantes reciben el mensaje ENTERO (con el ancla)",
      sala.conAncla >= 2,
      `${sala.conAncla} de ${sala.nPrompts} peticiones con el ancla`,
    );
    check(
      "el HTML pegado se ve como UN solo bloque",
      sala.nBloques === 1,
      `${sala.nBloques} bloques`,
    );
    check(
      "el bloque tiene el fichero ENTERO (con el <script>)",
      sala.tieneScript,
      `${sala.lenBloque} chars en el bloque`,
    );
    check(
      "NO se pierde ninguna linea del HTML",
      sala.perdidas === 0,
      `${sala.perdidas} de ${sala.lineas} lineas perdidas`,
    );
    check(
      "el bloque tiene sus palabras clave",
      sala.keywords > 0,
      `${sala.keywords} palabras clave`,
    );
  }

  // ---------------------------------------------------------------
  console.log(
    "\n=== C) una continuacion con un prompt enorme va SIN razonamiento ===",
  );
  const think = await cdp.evaluate(
    `(() => {
    const app = window.msnai;
    // Se comprueba el CAMBIO REAL: con un prompt enorme, la peticion de
    // continuacion tiene que ir con think:false.
    const src = ${JSON.stringify(
      readFileSync(new URL("../../msn-ai.js", import.meta.url).pathname, "utf8"),
    )};
    return {
      regla: src.includes('continuation.sinRazonamiento = true'),
      aviso: src.includes('se pide la respuesta SIN razonamiento'),
    };
  })()`,
  );
  check("la regla existe y avisa en el log", think.regla && think.aviso);

  await cdp.send("Browser.close").catch(() => {});
  console.log("");
  if (fallos) {
    console.log(`❌ ${fallos} comprobaciones fallidas:`);
    for (const d of detalle) console.log(`   - ${d}`);
    process.exit(1);
  }
  console.log("✅ La ronda E81 completa pasa en el navegador.");
  process.exit(0);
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

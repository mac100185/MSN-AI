/**
 * E74 (QA): se REPLICAN los prompts EXACTOS de la ronda del 09/12/2026 (la
 * tercera) y se comprueba, como lo haria un usuario, que la app presenta
 * bien las respuestas y avisa de los ficheros que NO funcionan.
 *
 * Los prompts son los de la QA (los del HAR y de los chats exportados):
 *
 *   - "equipo tenemos la tarea de realizar la version web del juego "prince
 *      of persia" de 1980, ..." (SALA DE EXPERTOS, dos participantes)
 *   - "gemma4:31b-cloud define con mayor detalle el juego / minimax-m3.1-
 *      flash:cloud contruye el archivo prince.html"
 *   - "elabora con html, css, javascript la simulacion de un tunel de viento
 *      que permita el estudio de un perfil alar. Entrega tu propuesta en un
 *      solo archivo" (chat individual)
 *   - "mejora esta propuesta de tunel de viento: [Archivo adjunto:
 *      propuesta.txt]" (chat individual CON ADJUNTO)
 *   - "tu codigo presenta errores corrigelo"
 *
 * Y se comprueba:
 *
 *   A. Un "<script>" SIN CERRAR (el caso REAL de la ronda: el fichero que
 *      entrega minimax se come el resto del documento) SE AVISA: el mensaje
 *      queda marcado como incompleto y aparece el boton "Continuar".
 *   B. Un HTML bien cerrado NO se acusa (no hay falsos positivos).
 *   C. Al pulsar "Continuar" se pide el BLOQUE CORREGIDO.
 *   D. Si la correccion falla, el boton "Continuar" NO desaparece (el
 *      usuario no se queda en un callejon sin salida: tuvo que escribir a
 *      mano "corrigelo" en la ronda de la QA).
 *   E. Las palabras clave se pintan.
 *
 * Los modelos se SIMULAN (no hay red ni credenciales): lo que se
 * comprueba es la APP, no el modelo. El codigo que devuelve el doble es el
 * REAL de la ronda (sale del export de chats de la QA).
 */
import { createRequire } from "node:module";
import fs from "node:fs";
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
const REPO = new URL("../..", import.meta.url).pathname;
const EV = evidenciaQA(REPO);

/** El HTML roto REAL de la ronda (el "<script>" sin cerrar). */
function codigoRealRoto() {
  const chats = EV.chats() || [];
  for (const chat of chats) {
    for (const m of chat.messages || []) {
      if (!m || m.type !== "ai") continue;
      const bloques = [
        ...String(m.content || "").matchAll(/```(\w*)\n([\s\S]*?)```/g),
      ];
      for (const b of bloques) {
        const codigo = b[2];
        const abre = (codigo.match(/<script\b/gi) || []).length;
        const cierra = (codigo.match(/<\/script\s*>/gi) || []).length;
        if (abre > cierra) return codigo;
      }
    }
  }
  return null;
}

const CODIGO_ROTO = codigoRealRoto();
if (!CODIGO_ROTO) {
  console.log(
    `  ℹ️  No hay el codigo roto real de la QA (${EV.aviso}): se usa uno local.`,
  );
}

const PROMPT_SALA =
  'equipo tenemos la tarea de realizar la versión web del juego "prince of persia" de 1980, ' +
  "para ello debemos investigar con detalle los gráficos, la física y los controles";
const PROMPT_SALA_2 =
  "gemma4:31b-cloud define con mayor detalle el juego\nminimax-m3.1-flash:cloud contruye el archivo prince.html";
const PROMPT_TUNEL =
  "elabora con html, css, javascript la simulación de un túnel de viento que permita " +
  "el estudio de un perfil alar. Entrega tu propuesta en un sólo archivo";
const PROMPT_MEJORAR =
  "mejora esta propuesta de túnel de viento: [Archivo adjunto: propuesta.txt]";
const PROMPT_CORREGIR = "tu código presenta errores corrígelo";

let fallos = 0;
const detalle = [];
function check(nombre, cond, info = "") {
  if (cond) {
    console.log(`  ✅ ${nombre}${info ? ` — ${info}` : ""}`);
  } else {
    fallos++;
    detalle.push(`${nombre}${info ? ` — ${info}` : ""}`);
    console.log(`  ❌ ${nombre}${info ? ` — ${info}` : ""}`);
  }
}

const chrome = launchChrome();
if (!chrome) {
  console.log("⚠️  No se encontro Chrome: la prueba se salta.");
  process.exit(0);
}

// El doble del fetch: devuelve el codigo REAL de la QA (con el "<script>"
// sin cerrar) y, segun el modo, lo repite (para simular una correccion que
// no llega) o devuelve el mismo bloque.
const DOBLE = `
(() => {
  if (window.__doblePuesto) return;
  window.__doblePuesto = true;
  const original = window.fetch;
  window.__prompts = [];
  window.__modo = 'roto';
  const CODIGO = ${JSON.stringify(
    CODIGO_ROTO ||
      [
        "<!DOCTYPE html>",
        '<html lang="es">',
        "<head>",
        '<meta charset="utf-8">',
        "<title>Simulador</title>",
        "<style>",
        "body { margin: 0; background: #000; color: #0f0; font-family: monospace; }",
        "canvas { display: block; }",
        "</style>",
        "</head>",
        "<body>",
        "<canvas id='lienzo'></canvas>",
        "<script>",
        "// El <script> se queda ABIERTO: el resto del documento se come.",
        "const lienzo = document.getElementById('lienzo');",
        "const ctx = lienzo.getContext('2d');",
        "function render(t) { ctx.fillRect(0, 0, 10, 10); requestAnimationFrame(render); }",
        "requestAnimationFrame(render);",
      ].join("\n"),
  )};
  window.fetch = async function (input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    if (!url.includes('/api/chat') && !url.includes('/api/generate')) {
      return original.apply(this, arguments);
    }
    let body = {};
    try { body = init && init.body ? JSON.parse(init.body) : {}; } catch (e) {}
    const esChat = url.includes('/api/chat');
    const prompts = Array.isArray(body.messages)
      ? body.messages.map((m) => ({ role: m.role, content: String(m.content || '') }))
      : [{ role: 'plano', content: String(body.prompt || '') }];
    window.__prompts.push({ url, prompts });

    // En modo "sin-correccion" el modelo devuelve SIEMPRE el mismo bloque
    // roto: es lo que paso en la ronda de la QA (se degenero y no devolvio
    // el bloque corregido).
    const contenido = 'Aqui tienes el archivo:\\n\\n\\\`\\\`\\\`html\\n' + CODIGO + '\\n\\\`\\\`\\\`';
    const thinking = 'razonamiento simulado';

    const cuerpo = esChat
      ? JSON.stringify({
          model: body.model, message: { content: contenido, thinking },
          done: true, done_reason: 'stop', eval_count: 400,
          eval_duration: 1000000000, prompt_eval_count: 100,
          total_duration: 2000000000,
        })
      : JSON.stringify({
          model: body.model, response: contenido, thinking,
          done: true, done_reason: 'stop', eval_count: 400,
          eval_duration: 1000000000, prompt_eval_count: 100,
          total_duration: 2000000000,
        }) + '\\n';
    return new Response(cuerpo, {
      status: 200, headers: { 'Content-Type': 'application/x-ndjson' },
    });
  };
})();
`;

try {
  const cdp = await connect(await findTarget());
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: DOBLE });
  await cdp.send("Page.navigate", { url: APP_URL });
  await waitForAppReady(cdp).catch(() => {});
  await sleep(800);

  console.log("\n=== A) un '<script>' sin cerrar SE AVISA ===");
  const rotos = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const modelo = (app.availableModels.find(m => app.isCloudModel(String(m.name || ''))) || {}).name;
    if (!modelo) return { error: 'no hay ningun modelo cloud' };
    const id = 'qa-e74-roto-' + Date.now();
    const chat = {
      id, type: 'chat', isExpertRoom: false, title: 'QA E74 roto',
      titleManuallySet: true, date: new Date().toISOString(), model: modelo,
      messages: [], attachments: [],
    };
    app.chats.unshift(chat);
    app.saveChats();
    app.selectChat(id);
    await new Promise(r => setTimeout(r, 400));

    document.getElementById('message-input').value = ${JSON.stringify(
      PROMPT_TUNEL,
    )};
    document.getElementById('send-button').click();
    for (let i = 0; i < 120; i++) {
      await new Promise(r => setTimeout(r, 250));
      if (!app.respondingChats.has(id)) break;
    }
    await new Promise(r => setTimeout(r, 2500));

    const c = app.chats.find(x => x.id === id);
    const ultimo = c.messages[c.messages.length - 1];
    const botones = [...document.querySelectorAll('button')].filter(b =>
      /continuar/i.test(b.textContent || ''),
    );
    return {
      id,
      modelo,
      largo: ultimo ? String(ultimo.content || '').length : 0,
      truncado: !!(ultimo && ultimo.truncated),
      motivo: ultimo ? String(ultimo.truncatedReason || '') : '',
      detalle: ultimo && ultimo.truncatedCodigo
        ? String(ultimo.truncatedCodigo.detalle || '')
        : '',
      botones: botones.length,
    };
  })()`);

  if (rotos && rotos.error) {
    check("el turno con el prompt real", false, rotos.error);
  } else {
    check(
      "la respuesta llega con contenido",
      !!(rotos && rotos.largo > 300),
      rotos ? `${rotos.largo} chars` : "",
    );
    check(
      "el '<script>' sin cerrar se acusa (el fichero no funcionaba)",
      !!(rotos && rotos.motivo === "codigo-incompleto"),
      rotos ? `motivo=${rotos.motivo || "(ninguno)"}` : "",
    );
    check(
      "y el aviso dice que falta el cierre",
      !!(rotos && /script/.test(rotos.detalle || "")),
      rotos ? `detalle="${rotos.detalle}"` : "",
    );
    check(
      "aparece el boton Continuar (el usuario puede pedirlo)",
      !!(rotos && rotos.botones > 0),
      rotos ? `${rotos.botones} botones` : "",
    );
  }

  console.log("\n=== B) un HTML bien cerrado NO se acusa ===");
  const buenos = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const codigo = '<!DOCTYPE html>\\n<html>\\n<head><title>x</title></head>\\n<body>\\n<script>\\nconst a = 1;\\n</script>\\n</body>\\n</html>';
    const id = 'qa-e74-bueno-' + Date.now();
    const modelo = (app.availableModels.find(m => app.isCloudModel(String(m.name || ''))) || {}).name;
    const chat = {
      id, type: 'chat', isExpertRoom: false, title: 'QA E74 bueno',
      titleManuallySet: true, date: new Date().toISOString(), model: modelo,
      messages: [], attachments: [],
    };
    app.chats.unshift(chat);
    app.saveChats();
    app.selectChat(id);
    await new Promise(r => setTimeout(r, 400));
    // Se mete el mensaje a mano (sin pasar por el modelo).
    chat.messages.push({ type: 'ai', model: modelo, content: 'Aqui:\\n\\n\\\`\\\`\\\`html\\n' + codigo + '\\n\\\`\\\`\\\`', timestamp: new Date().toISOString() });
    app.saveChats();
    app.renderMessages(chat);
    await new Promise(r => setTimeout(r, 2500));
    const c = app.chats.find(x => x.id === id);
    const ultimo = c.messages[c.messages.length - 1];
    const botones = [...document.querySelectorAll('button')].filter(b =>
      /continuar/i.test(b.textContent || ''),
    );
    return {
      id,
      truncado: !!(ultimo && ultimo.truncated),
      motivo: ultimo ? String(ultimo.truncatedReason || '') : '',
      botones: botones.length,
    };
  })()`);
  check(
    "un HTML bien cerrado no se marca como incompleto",
    !(buenos && buenos.truncado),
    buenos ? `motivo=${buenos.motivo || "(ninguno)"}` : "",
  );
  check(
    "y no aparece ningun boton Continuar",
    !(buenos && buenos.botones > 0),
    buenos ? `${buenos.botones} botones` : "",
  );

  console.log("\n=== C) al pedir la correccion se pide el BLOQUE CORREGIDO ===");
  const correccion = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const c = app.chats.find(x => x.id === ${JSON.stringify(
      rotos && rotos.id ? rotos.id : "",
    )});
    if (!c) return { error: 'no hay el chat' };
    app.selectChat(c.id);
    await new Promise(r => setTimeout(r, 500));
    const ultimo = c.messages[c.messages.length - 1];
    window.__prompts.length = 0;
    await app.continuarRespuesta(c.id, c.messages.indexOf(ultimo));
    await new Promise(r => setTimeout(r, 1500));
    const enviados = window.__prompts.map(p => p.prompts.map(x => x.content).join('\\n'));
    const ultimoPrompt = enviados.length ? enviados[enviados.length - 1] : '';
    const c2 = app.chats.find(x => x.id === app.currentChatId);
    const m = c2.messages[c2.messages.indexOf(ultimo)];
    const area = document.getElementById('messages-area');
    const elementos = area ? area.querySelectorAll('.message') : [];
    const propio = elementos[c2.messages.indexOf(m)] || null;
    const botones = propio
      ? [...propio.querySelectorAll('button')].filter(b => /continuar/i.test(b.textContent || ''))
      : [];
    return {
      numero: enviados.length,
      pideCorreccion: /CORREGIRLO/i.test(ultimoPrompt),
      pideContinuar: /CONTINUAR ese texto|CONTINUAR la respuesta anterior/i.test(ultimoPrompt),
      correcciones: Number(m.correccionesIntentadas || 0),
      truncado: !!m.truncated,
      botones: botones.length,
      aviso: String(m.truncatedNotice || '') + ' | ' + String(m.errorNotice || ''),
    };
  })()`);

  check(
    "al pulsar Continuar se manda UNA peticion",
    correccion.numero === 1,
    `${correccion.numero} peticiones`,
  );
  check(
    "el prompt pide CORREGIR el bloque",
    correccion.pideCorreccion,
  );
  check(
    "y NO pide seguir escribiendo",
    !correccion.pideContinuar,
  );
  check(
    "el intento fallido CUENTA",
    correccion.correcciones >= 1,
    `${correccion.correcciones} correcciones`,
  );
  check(
    "y el boton Continuar NO desaparece (no hay callejon sin salida)",
    correccion.botones > 0,
    `${correccion.botones} botones; aviso="${correccion.aviso.slice(0, 90)}"`,
  );

  console.log("\n=== D) la sala con los dos modelos ===");
  const sala = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const modelos = app.availableModels
      .filter(m => app.isCloudModel(String(m.name || '')))
      .map(m => m.name).slice(0, 2);
    if (modelos.length < 2) return { error: 'hacen falta dos modelos cloud' };
    const id = 'qa-e74-sala-' + Date.now();
    const chat = {
      id, type: 'expert-room', isExpertRoom: true, title: 'QA E74 sala',
      titleManuallySet: true, date: new Date().toISOString(),
      models: modelos, model: modelos[0], messages: [], attachments: [],
    };
    app.chats.unshift(chat);
    app.saveChats();
    app.selectChat(id);
    await new Promise(r => setTimeout(r, 400));
    document.getElementById('message-input').value = ${JSON.stringify(
      PROMPT_SALA,
    )};
    document.getElementById('send-button').click();
    for (let i = 0; i < 160; i++) {
      await new Promise(r => setTimeout(r, 250));
      if (!app.respondingChats.has(id)) break;
    }
    await new Promise(r => setTimeout(r, 2500));
    const c = app.chats.find(x => x.id === id);
    const deIa = c.messages.filter(m => m && m.type === 'ai');
    return {
      mensajes: deIa.length,
      motivos: deIa.map(m => String(m.truncatedReason || '')),
      continuaciones: deIa.map(m => Number(m.continuaciones || 0)),
    };
  })()`);
  if (sala && sala.error) {
    check("la sala con el prompt real", false, sala.error);
  } else {
    check(
      "los dos participantes responden",
      !!(sala && sala.mensajes >= 2),
      sala ? `${sala.mensajes} mensajes` : "",
    );
    check(
      "el fichero roto se avisa en la sala tambien",
      !!(sala && sala.motivos.includes("codigo-incompleto")),
      sala ? `motivos=${JSON.stringify(sala.motivos)}` : "",
    );
    check(
      "y no hay un bucle de continuaciones",
      !!(sala && sala.continuaciones.every((n) => n <= 1)),
      sala ? `continuaciones=${JSON.stringify(sala.continuaciones)}` : "",
    );
  }

  console.log("\n=== E) las palabras clave se pintan ===");
  const pintado = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    // Se mira el chat con el HTML BIEN CERRADO (en el roto el JavaScript se
    // come el resto del documento y no se puede resaltar).
    const c = app.chats.find(x => x.id === ${JSON.stringify(
      buenos && buenos.id ? buenos.id : "",
    )});
    if (c) { app.selectChat(c.id); await new Promise(r => setTimeout(r, 600)); }
    await app.cargarResaltadorTreesitter('html').catch(() => null);
    await app.cargarResaltadorTreesitter('javascript').catch(() => null);
    await app.cargarResaltadorTreesitter('css').catch(() => null);
    app.repintarPorResaltador('html');
    await new Promise(r => setTimeout(r, 1500));
    const area = document.getElementById('messages-area');
    const codigo = area ? area.querySelector('pre code') : null;
    const clases = codigo ? [...codigo.querySelectorAll('span[class]')].map(s => s.className) : [];
    return {
      keywords: clases.filter(c => c.indexOf('hljs-keyword') === 0).length,
      cadenas: clases.filter(c => c.indexOf('hljs-string') === 0).length,
      hayPre: !!codigo,
    };
  })()`);
  check(
    "el bloque de codigo se ve",
    !!(pintado && pintado.hayPre),
  );
  check(
    "las palabras clave se pintan",
    !!(pintado && pintado.keywords > 0),
    pintado ? `${pintado.keywords} palabras clave` : "",
  );

  await cdp.send("Browser.close").catch(() => {});
} catch (e) {
  fallos++;
  console.log(`  ❌ fallo de la prueba: ${e && e.message ? e.message : e}`);
} finally {
  try {
    chrome.kill("SIGKILL");
  } catch {
    /* ya estaba muerto */
  }
}

console.log("\n" + "=".repeat(60));
if (fallos) {
  console.log(`❌ ${fallos} comprobaciones fallidas:`);
  for (const d of detalle) console.log(`   - ${d}`);
  process.exit(1);
}
console.log("✅ los prompts reales de la ronda del 09/12/2026 funcionan");
process.exit(0);

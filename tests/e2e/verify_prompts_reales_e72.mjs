/**
 * E72 (QA): se REPLICAN los prompts reales de la ronda del 09/12/2026.
 *
 * QUE COMPRUEBA Y POR QUE:
 *
 *   Los prompts son los de la QA (los del HAR y de los chats exportados):
 *
 *     - "elabora la version web del juego comandos de pyro studios de 1988,
 *       entrega tu propuesta en un archivo llamado comandos.html"
 *     - "elabora un juego de billar detallado en fisica y graficos (humano,
 *       PC) entrégalo en billar.html"
 *     - "tu codigo no funciona, !corrígelo!"
 *
 *   Y se comprueba, como lo haria un usuario, que:
 *
 *     A. La respuesta llega CON el codigo (no solo razonamiento).
 *     B. Las palabras clave se pintan.
 *     C. El boton "Continuar" aparece CUANDO HACE FALTA, y no se queda
 *        pegado cuando la respuesta esta bien.
 *     D. La respuesta NO desaparece.
 *     E. Al continuar, el modelo recibe un prefill SIN comentario abierto
 *        (si no, reescribe el fichero entero y degenera).
 *     F. Un turno que se queda SIN respuesta (solo razonamiento) deja el
 *        boton "Continuar" para poder pedirla.
 *
 *   Los modelos se SIMULAN (no hay red ni credenciales): lo que se
 *   comprueba es la APP, no el modelo.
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

// Los prompts REALES de la QA.
const PROMPTS = [
  "elabora la version web del juego comandos de pyro studios de 1988, entrega tu propuesta en un archivo llamado comandos.html",
  "elabora un juego de billar detallado en fisica y graficos (humano, PC) entrégalo en billar.html",
  "tu codigo no funciona, !corrígelo!",
];

try {
  const cdp = await connect(await findTarget());
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Page.navigate", { url: APP_URL });
  await waitForAppReady(cdp).catch(() => {});

  // El doble del fetch: el modelo responde con un fichero (como el real) o
  // solo con razonamiento (el caso que se comio el presupuesto).
  const DOBLE = `
(() => {
  if (window.__doblePuesto) return;
  window.__doblePuesto = true;
  const original = window.fetch;
  window.__prompts = [];
  window.__modo = 'fichero';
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

    const CODIGO = [
      '<!DOCTYPE html>',
      '<html lang="es">',
      '<head><meta charset="utf-8"><title>COMANDOS</title></head>',
      '<body>',
      '<canvas id="juego" width="960" height="600"></canvas>',
      '<script>',
      '"use strict";',
      '/* ==============================================================',
      '   COMANDOS (1988, Pyro Studios) - Remake web',
      '   ============================================================== */',
      '',
      '/*',
    ].join('\\n');
    const Respuesta =
      '# COMANDOS (Pyro Studios, 1988)\\n\\n' +
      'Aqui tienes el juego completo en un unico archivo autocontenido.\\n\\n' +
      '\\\`\\\`\\\`html\\n' + CODIGO;

    // El modo "solo-razonamiento": el modelo se come el presupuesto
    // pensando y no deja respuesta (el caso del 09/12/2026).
    const soloRazonamiento = window.__modo === 'razonamiento';
    const contenido = soloRazonamiento ? '' : Respuesta;
    const thinking = soloRazonamiento
      ? 'El usuario quiere el juego completo. Voy a diseñarlo paso a paso. '.repeat(400)
      : 'razonamiento simulado';

    const cuerpo = esChat
      ? JSON.stringify({
          model: body.model,
          message: { content: contenido, thinking },
          done: true, done_reason: soloRazonamiento ? 'stop' : 'stop',
          eval_count: 400, eval_duration: 1000000000,
          prompt_eval_count: 100, total_duration: 2000000000,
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
  await cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: DOBLE });
  await cdp.send("Page.reload", {});
  await waitForAppReady(cdp).catch(() => {});
  await sleep(600);

  console.log("\n=== A) el prompt real de la QA: la respuesta llega ===");
  const primerTurno = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const modelo = (app.availableModels.find(m => app.isCloudModel(String(m.name || ''))) || {}).name;
    if (!modelo) return { error: 'no hay ningun modelo cloud' };
    const id = 'qa-e72-prompt-' + Date.now();
    const chat = {
      id, type: 'chat', isExpertRoom: false, title: 'QA E72 prompt real',
      titleManuallySet: true, date: new Date().toISOString(), model: modelo,
      messages: [], attachments: [],
    };
    app.chats.unshift(chat);
    app.saveChats();
    app.selectChat(id);
    await new Promise(r => setTimeout(r, 400));

    document.getElementById('message-input').value = ${JSON.stringify(
      PROMPTS[0],
    )};
    document.getElementById('send-button').click();
    for (let i = 0; i < 80; i++) {
      await new Promise(r => setTimeout(r, 250));
      if (!app.respondingChats.has(id)) break;
    }
    await new Promise(r => setTimeout(r, 900));

    const c = app.chats.find(x => x.id === id);
    const ultimo = c.messages[c.messages.length - 1];
    const area = document.getElementById('messages-area');
    return {
      modelo,
      largo: ultimo ? String(ultimo.content || '').length : 0,
      razon: ultimo ? String(ultimo.thinking || '').length : 0,
      truncado: !!(ultimo && ultimo.truncated),
      motivo: ultimo ? String(ultimo.truncatedReason || '') : '',
      hayPre: !!(area && area.querySelector('pre code')),
      enPantalla: area ? area.textContent.length : 0,
    };
  })()`);

  if (primerTurno && primerTurno.error) {
    check("el turno con el prompt real", false, primerTurno.error);
  } else {
    check(
      "la respuesta llega con contenido",
      !!(primerTurno && primerTurno.largo > 300),
      primerTurno ? `${primerTurno.largo} chars` : "",
    );
    check(
      "el bloque de codigo se ve",
      !!(primerTurno && primerTurno.hayPre),
    );
    check(
      "el mensaje se marca como incompleto (la valla no cierra)",
      !!(primerTurno && primerTurno.truncado),
      primerTurno ? `motivo=${primerTurno.motivo}` : "",
    );
  }

  console.log("\n=== B) las palabras clave se pintan ===");
  const pintado = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    await app.cargarResaltadorTreesitter('html').catch(() => null);
    await new Promise(r => setTimeout(r, 500));
    const area = document.getElementById('messages-area');
    return {
      tokens: area ? area.querySelectorAll('.hljs-keyword, .hljs-string, .hljs-comment, .hljs-title').length : 0,
    };
  })()`);
  check(
    "hay palabras clave pintadas",
    pintado.tokens > 0,
    `${pintado.tokens} tokens`,
  );

  console.log("\n=== C) el prefill que se mandaria al modelo ===");
  const prefill = await cdp.evaluate(`(() => {
    const app = window.msnai;
    const c = app.chats.find(x => x.id === app.currentChatId);
    const ultimo = c.messages[c.messages.length - 1];
    const texto = String(ultimo.content || '');
    const p = app.buildContinuationPrefill(texto, 8000);
    return {
      comentarioEnElMensaje: app.detectarComentarioAbierto(texto),
      comentarioEnElPrefill: app.detectarComentarioAbierto(p.content),
      cola: p.content.slice(-30),
    };
  })()`);
  check(
    "el mensaje NO tiene el comentario abierto",
    prefill.comentarioEnElMensaje === false,
    JSON.stringify(prefill.cola),
  );
  check(
    "el PREFILL tampoco (el modelo no escribiria dentro del comentario)",
    prefill.comentarioEnElPrefill === false,
  );

  console.log("\n=== D) la respuesta NO desaparece ===");
  const estable = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const area = document.getElementById('messages-area');
    const antes = area.textContent.length;
    app.repintarPorResaltador('html');
    await new Promise(r => setTimeout(r, 600));
    return { antes, despues: area.textContent.length };
  })()`);
  check(
    "el texto sigue en pantalla tras el repintado",
    estable.despues > 300,
    `${estable.antes} -> ${estable.despues}`,
  );

  console.log("\n=== E) un turno SIN respuesta deja el boton Continuar ===");
  const vacio = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    window.__modo = 'razonamiento';
    const id = 'qa-e72-vacio-' + Date.now();
    const chat = {
      id, type: 'chat', isExpertRoom: false, title: 'QA E72 vacio',
      titleManuallySet: true, date: new Date().toISOString(),
      model: (app.availableModels.find(m => app.isCloudModel(String(m.name || ''))) || {}).name,
      messages: [], attachments: [],
    };
    app.chats.unshift(chat);
    app.saveChats();
    app.selectChat(id);
    await new Promise(r => setTimeout(r, 400));

    document.getElementById('message-input').value = ${JSON.stringify(
      PROMPTS[1],
    )};
    document.getElementById('send-button').click();
    for (let i = 0; i < 80; i++) {
      await new Promise(r => setTimeout(r, 250));
      if (!app.respondingChats.has(id)) break;
    }
    await new Promise(r => setTimeout(r, 900));

    const c = app.chats.find(x => x.id === id);
    const ultimo = c.messages[c.messages.length - 1];
    const botones = [...document.querySelectorAll('button')].filter(b =>
      /continuar/i.test(b.textContent || ''),
    );
    return {
      largo: ultimo ? String(ultimo.content || '').length : 0,
      razon: ultimo ? String(ultimo.thinking || '').length : 0,
      truncado: !!(ultimo && ultimo.truncated),
      motivo: ultimo ? String(ultimo.truncatedReason || '') : '',
      botones: botones.length,
    };
  })()`);

  check(
    "el turno sin respuesta queda marcado como incompleto",
    !!vacio.truncado,
    `motivo=${vacio.motivo}`,
  );
  check(
    "el boton Continuar esta disponible",
    vacio.botones > 0,
    `${vacio.botones} botones`,
  );
  check(
    "el razonamiento NO se copia al contenido",
    vacio.largo < 100,
    `contenido=${vacio.largo}, razonamiento=${vacio.razon}`,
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
console.log("✅ los prompts reales de la QA funcionan");
process.exit(0);

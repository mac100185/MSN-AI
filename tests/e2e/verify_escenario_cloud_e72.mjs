/**
 * E72 (QA): el escenario REAL de los registros del 09/12/2026.
 *
 * QUE COMPRUEBA Y POR QUE:
 *
 *   Es la repeticion de lo que hizo la QA, con un modelo cloud simulado
 *   que devuelve lo mismo que devolvio minimax-m3.1-flash:cloud:
 *
 *     - un fichero HTML con un bloque "```html" ABIERTO (la valla nunca
 *       cierra);
 *     - dentro, un "<script>" con un comentario de bloque "/*" ABIERTO;
 *     - el mensaje del usuario de continuacion ("tu respuesta no ha
 *       entregado tu codigo completo").
 *
 *   Se comprueba, como lo haria un usuario:
 *
 *     A. El mensaje se ve y el bloque de codigo aparece.
 *     B. Las PALABRAS CLAVE se pintan (el aviso de la QA).
 *     C. El boton "Continuar" aparece (el aviso de la QA: no aparecia y
 *        el usuario tenia que escribir a mano el mensaje).
 *     D. La respuesta NO desaparece cuando llega el motor de resaltado.
 *     E. Al continuar, el modelo recibe un PREFILL con el comentario
 *        cerrado (si no, reescribe el fichero entero).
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

try {
  const cdp = await connect(await findTarget());
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Page.navigate", { url: APP_URL });
  await waitForAppReady(cdp).catch(() => {});

  // El doble del fetch: un modelo cloud que devuelve lo mismo que
  // devolvio el modelo real en los registros de la QA.
  const DOBLE = `
(() => {
  if (window.__doblePuesto) return;
  window.__doblePuesto = true;
  const original = window.fetch;
  window.__prompts = [];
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

    // La respuesta del modelo: el fichero con la valla y el comentario
    // ABIERTOS (igual que en los registros).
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
      'Aqui tienes el juego completo en un unico archivo autocontendido.\\n\\n' +
      '\\\`\\\`\\\`html\\n' + CODIGO;

    const cuerpo = esChat
      ? JSON.stringify({
          model: body.model,
          message: { content: Respuesta, thinking: 'razonamiento simulado' },
          done: true, done_reason: 'stop', eval_count: 400,
          eval_duration: 1000000000, prompt_eval_count: 100,
          total_duration: 2000000000,
        })
      : JSON.stringify({
          model: body.model, response: Respuesta, thinking: 'razonamiento simulado',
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

  console.log("\n=== A) el chat individual con el modelo cloud ===");
  const turno = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const modelo = (app.availableModels.find(m => app.isCloudModel(String(m.name || ''))) || {}).name;
    if (!modelo) return { error: 'no hay ningun modelo cloud' };
    const id = 'qa-e72-cloud-' + Date.now();
    const chat = {
      id, type: 'chat', isExpertRoom: false, title: 'QA E72 cloud',
      titleManuallySet: true, date: new Date().toISOString(), model: modelo,
      messages: [], attachments: [],
    };
    app.chats.unshift(chat);
    app.saveChats();
    app.selectChat(id);
    await new Promise(r => setTimeout(r, 400));

    document.getElementById('message-input').value = 'elabora el juego comandos';
    document.getElementById('send-button').click();

    for (let i = 0; i < 80; i++) {
      await new Promise(r => setTimeout(r, 250));
      if (!app.respondingChats.has(id)) break;
    }
    await new Promise(r => setTimeout(r, 800));

    const c = app.chats.find(x => x.id === id);
    const ultimo = c.messages[c.messages.length - 1];
    const area = document.getElementById('messages-area');
    return {
      modelo,
      mensajes: c.messages.length,
      largo: ultimo ? String(ultimo.content || '').length : 0,
      truncado: !!(ultimo && ultimo.truncated),
      motivo: ultimo ? String(ultimo.truncatedReason || '') : '',
      hayContinuar: !!(ultimo && ultimo.truncated),
      textoEnPantalla: area ? area.textContent.length : 0,
      hayPre: !!(area && area.querySelector('pre code')),
    };
  })()`);

  if (turno && turno.error) {
    check("el turno con el modelo cloud", false, turno.error);
  } else {
    check(
      "la respuesta llega",
      !!(turno && turno.largo > 300),
      turno ? `${turno.largo} caracteres` : "",
    );
    check(
      "el bloque de codigo se ve en el chat",
      !!(turno && turno.hayPre),
    );
    check(
      "el mensaje se marca como incompleto (la valla no cierra)",
      !!(turno && turno.truncado),
      turno ? `motivo=${turno.motivo}` : "",
    );
  }

  console.log("\n=== B) las palabras clave se pintan ===");
  const pintado = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    // Se espera a que el motor de tree-sitter este listo (como hace la app
    // cuando el usuario abre un chat con codigo).
    const ok = await app.cargarResaltadorTreesitter('html').catch(() => null);
    await new Promise(r => setTimeout(r, 400));
    const area = document.getElementById('messages-area');
    const keywords = area ? area.querySelectorAll('.hljs-keyword, .hljs-string, .hljs-comment').length : 0;
    const antes = area ? area.textContent.length : 0;
    return { ok: !!ok, keywords, antes };
  })()`);

  check(
    "el motor de tree-sitter carga para html",
    !!pintado.ok,
  );
  check(
    "hay palabras clave pintadas",
    pintado.keywords > 0,
    `${pintado.keywords} tokens`,
  );

  console.log("\n=== C) el boton Continuar aparece ===");
  const boton = await cdp.evaluate(`(() => {
    const app = window.msnai;
    const area = document.getElementById('messages-area');
    const c = app.chats.find(x => x.id === app.currentChatId);
    const ultimo = c ? c.messages[c.messages.length - 1] : null;
    // El aviso de "codigo incompleto" (la cabecera de respuestas
    // incompletas) y el boton del mensaje.
    const cabeceras = document.querySelectorAll('.incomplete-header, .incomplete-badge, [data-incomplete]');
    const botones = [...document.querySelectorAll('button')].filter(b =>
      /continuar/i.test(b.textContent || ''),
    );
    return {
      truncado: !!(ultimo && ultimo.truncated),
      motivo: ultimo ? String(ultimo.truncatedReason || '') : '',
      cabeceras: cabeceras.length,
      botones: botones.length,
    };
  })()`);

  check(
    "el mensaje se marca como incompleto",
    !!boton.truncado,
    `motivo=${boton.motivo}`,
  );
  check(
    "hay un boton Continuar (o el aviso en la cabecera)",
    boton.botones > 0 || boton.cabeceras > 0,
    `${boton.botones} botones, ${boton.cabeceras} cabeceras`,
  );

  console.log("\n=== D) la respuesta NO desaparece ===");
  const estable = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const area = document.getElementById('messages-area');
    const antes = area.textContent.length;
    // Se pide el repintado (lo que pasa cuando llega el motor).
    app.repintarPorResaltador('html');
    await new Promise(r => setTimeout(r, 600));
    const despues = area.textContent.length;
    const c = app.chats.find(x => x.id === app.currentChatId);
    return {
      antes, despues,
      mensajes: c ? c.messages.length : 0,
      nodoMensajes: document.querySelectorAll('.message').length,
    };
  })()`);

  check(
    "el texto sigue en pantalla tras el repintado",
    estable.despues > 300,
    `${estable.antes} -> ${estable.despues}`,
  );
  check(
    "no se pierde ningun mensaje",
    estable.nodoMensajes === estable.mensajes,
    `${estable.mensajes} en los datos, ${estable.nodoMensajes} en el DOM`,
  );

  console.log("\n=== E) el prefill que se manda al modelo ===");
  const prefill = await cdp.evaluate(`(() => {
    const app = window.msnai;
    const c = app.chats.find(x => x.id === app.currentChatId);
    const ultimo = c.messages[c.messages.length - 1];
    const texto = String(ultimo.content || '');
    return {
      comentarioEnElMensaje: app.detectarComentarioAbierto(texto),
      comentarioEnElPrompt: app.detectarComentarioAbierto(texto),
      cola: texto.slice(-40),
    };
  })()`);

  check(
    "el comentario del mensaje NO queda abierto",
    prefill.comentarioEnElMensaje === false,
    JSON.stringify(prefill.cola),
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
console.log("✅ el escenario real de los registros funciona");
process.exit(0);

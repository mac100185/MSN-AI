/**
 * E82 (QA del 12/12/2026): la sala de expertos pierde turnos.
 *
 * QUE REPORTÓ LA QA: nada (esta ronda no dio bugs). El problema lo vio la
 * revision de los chats: un participante de la sala ("minimax-
 * m3.1-flash:cloud") respondio con 644 caracteres tras 84 522 de
 * razonamiento, sin entregar el codigo que le habian pedido, y el usuario
 * tuvo que reclamarlo en la ronda siguiente ("no entregaste tu codigo...").
 *
 * QUE COMPRUEBA ESTA PRUEBA (con el servidor doblado, como la ronda E80):
 *
 *   A. La SALA DE EXPERTOS con los DOS modelos en la nube (los mismos que
 *      uso la QA): los dos participantes reciben el mensaje del usuario
 *      ENTERO y las respuestas se pintan con su bloque de codigo.
 *   B. Que un participante que piensa una barbaridad y entrega casi nada
 *      SE DETECTE (para que el turno siguiente se pida sin razonamiento):
 *      con un modelo que devuelve mucho razonamiento y poca respuesta.
 *   C. Que el turno SIGUIENTE de ese participante vaya SIN razonamiento
 *      (think: false), que es lo que evita que se repita el ciclo.
 *   D. Que el codigo se pinte ENTERO y que se pueda descargar.
 *   E. Que el render de la sala no se congele (el E69: tope de 700 ms).
 */
import {
  APP_URL,
  connect,
  findTarget,
  launchChrome,
  sleep,
  waitForAppReady,
} from "./helper_cdp.mjs";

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

// El prompt EXACTO de la QA (sala de expertos, 12/12/2026).
const PROMPT_SALA = `Tenemos la misión de crear un simulador de la cabina del f117, para ello investigarán en internet los detalles, gemma4:31b-cloud entrega el detalle de la arquitectura, minimax-m3.1-flash:cloud construye el simulador y entrégalo en un sólo archivo llamado f117.html`;

// El codigo que el usuario pega en la ronda 2 (el fichero del simulador).
function ficheroSimulador() {
  const partes = [];
  partes.push("<!DOCTYPE html>");
  partes.push('<html lang="es">');
  partes.push("<head>");
  partes.push('  <meta charset="utf-8"/>');
  partes.push("  <title>F-117A Nighthawk</title>");
  partes.push("  <style>");
  partes.push("    body { margin: 0; background: #05070a; color: #9fe8b0; }");
  partes.push("  </style>");
  partes.push("</head>");
  partes.push("<body>");
  partes.push('  <canvas id="gl"></canvas>');
  partes.push("  <script>");
  partes.push('    "use strict";');
  partes.push("    const gl = document.getElementById('gl').getContext('2d');");
  partes.push("    function loop() { requestAnimationFrame(loop); }");
  partes.push("    loop();");
  partes.push("  </script>");
  partes.push("</body>");
  partes.push("</html>");
  return partes.join("\n");
}

// El entregable del modelo: un fichero con codigo de verdad.
const ENTREGABLE = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8"/>
<title>f117.html</title>
<style>
  body { margin: 0; background: #05070a; color: #9fe8b0; }
</style>
</head>
<body>
<canvas id="gl"></canvas>
<script>
"use strict";
const gl = document.getElementById('gl').getContext('2d');
function loop() {
  gl.fillStyle = '#0a1a0a';
  gl.fillRect(0, 0, 800, 600);
  requestAnimationFrame(loop);
}
loop();
</script>
</body>
</html>`;

const ANCLA = "ANCLA-E82-5T3Q-8H2N";

console.log(
  `  (prompt de ${PROMPT_SALA.length} chars, fichero de ${ficheroSimulador().length})`,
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

  // El doble del fetch: guarda el prompt y el "think" de cada peticion y
  // responde con el entregable (como el modelo de la QA).
  const DOBLE = `
  (() => {
    if (window.__doblePuesto) return;
    window.__doblePuesto = true;
    const original = window.fetch;
    window.__peticiones = [];
    window.__razonamientoLargo = true;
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
      const completo =
        'Aqui tienes el archivo \\\`f117.html\\\`:\\n\\n\\\`\\\`\\\`html\\n' +
        ${JSON.stringify(ENTREGABLE)} + '\\n\\\`\\\`\\\`';
      // El razonamiento llega por separado (como el proveedor).
      const pensar =
        window.__razonamientoLargo
          ? 'Voy a pensar muy larga rato antes de responder. '.repeat(900)
          : '';
      const trozos = [];
      const partes = Math.ceil(completo.length / 24);
      for (let i = 0; i < completo.length; i += partes) trozos.push(completo.slice(i, i + partes));
      const stream = new ReadableStream({
        async start(controller) {
          const en = new TextEncoder();
          if (pensar) {
            const trozoPensar = esChat
              ? JSON.stringify({ model: body.model, message: { content: '', thinking: pensar }, done: false }) + '\\n'
              : JSON.stringify({ model: body.model, response: '', thinking: pensar, done: false }) + '\\n';
            controller.enqueue(en.encode(trozoPensar));
          }
          for (const t of trozos) {
            const trozo = esChat
              ? JSON.stringify({ model: body.model, message: { content: t }, done: false }) + '\\n'
              : JSON.stringify({ model: body.model, response: t, done: false }) + '\\n';
            controller.enqueue(en.encode(trozo));
            await new Promise(r => setTimeout(r, 2));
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
  console.log("\n=== A) la SALA con los dos modelos en la nube ===");
  const sala = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const modelos = app.availableModels
      .filter(m => app.isCloudModel(String(m.name || '')))
      .map(m => m.name).slice(0, 2);
    if (modelos.length < 2) return { error: 'hacen falta dos modelos cloud' };
    const id = 'qa-e82-sala-' + Date.now();
    const chat = {
      id, type: 'expert-room', isExpertRoom: true, title: 'QA E82 sala F117',
      titleManuallySet: true, date: new Date().toISOString(),
      models: modelos, model: modelos[0], messages: [], attachments: [],
    };
    app.chats.unshift(chat);
    app.saveChats();
    app.selectChat(id);
    await new Promise(r => setTimeout(r, 400));

    // El mensaje del usuario con el FICHERO pegado (el del prompt de la QA).
    const c = app.chats.find(x => x.id === id);
    c.messages.push({
      type: 'user', timestamp: String(Date.now()),
      content: 'el simulador no presenta la cabina, revisen si el codigo que recibi de ustedes es el correcto:\\n' +
        ${JSON.stringify(ficheroSimulador())} + '\\n' + ${JSON.stringify(ANCLA)},
    });
    app.saveChats();
    window.__peticiones = [];
    document.getElementById('message-input').value = 'revisen si el codigo que recibi de ustedes es el correcto:';
    document.getElementById('send-button').click();
    for (let i = 0; i < 600; i++) {
      await new Promise(r => setTimeout(r, 250));
      if (!app.respondingChats.has(id)) break;
    }
    await new Promise(r => setTimeout(r, 2500));

    const peticiones = window.__peticiones.slice();
    const area = document.getElementById('messages-area');
    const nodos = area ? [...area.querySelectorAll('.message')] : [];
    const deIA = nodos.filter(n => n.querySelector('.message-ai'));
    return {
      nPeticiones: peticiones.length,
      conAncla: peticiones.filter(p => p.prompt.includes(${JSON.stringify(ANCLA)})).length,
      thinks: peticiones.map(p => p.think),
      bloquesPorMensaje: deIA.map(n => n.querySelectorAll('pre > code').length),
      lenPrimerBloque: deIA[0]
        ? (deIA[0].querySelector('pre > code') || { textContent: '' }).textContent.length
        : 0,
      botones: deIA[0]
        ? [...deIA[0].querySelectorAll('button')].map(b => b.textContent.trim())
        : [],
      keywords: deIA[0] ? deIA[0].querySelectorAll('.hljs-keyword').length : 0,
      nMensajes: nodos.length,
    };
  })()`);

  if (sala && sala.error) {
    check("la sala de expertos", false, sala.error);
  } else {
    check(
      "los DOS participantes reciben el mensaje del usuario ENTERO",
      sala.conAncla === 2,
      `${sala.conAncla} de ${sala.nPeticiones} peticiones con el ancla`,
    );
    check(
      "cada participante entrega su bloque de codigo",
      sala.bloquesPorMensaje.length >= 2 && sala.bloquesPorMensaje.every((n) => n === 1),
      JSON.stringify(sala.bloquesPorMensaje),
    );
    check(
      "el bloque se ve ENTERO",
      sala.lenPrimerBloque >= ENTREGABLE.length - 10,
      `${sala.lenPrimerBloque} chars (el entregable tiene ${ENTREGABLE.length})`,
    );
    check(
      "el bloque tiene palabras clave",
      sala.keywords > 0,
      `${sala.keywords} palabras clave`,
    );
    check(
      "el bloque tiene boton de descargar",
      sala.botones.some((b) => /descargar/i.test(b)),
      JSON.stringify(sala.botones),
    );
  }

  // ---------------------------------------------------------------
  console.log(
    "\n=== B) el turno DESPERDICADO se detecta y el siguiente va SIN razonamiento ===",
  );
  const desperdicio = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    // Se reproduce el caso de la QA: el modelo piensa mucho y entrega poco.
    const razonamiento = 'Voy a pensar muy larga rato antes de responder. '.repeat(900);
    const respuesta = 'Revisando el codigo he confirmado que la logica esta bien.';
    const detectado = app.turnoDesperdiciadoPorRazonamiento(razonamiento, respuesta);
    // Y el efecto: el modelo queda marcado y el turno siguiente va sin razonamiento.
    app.modelReasoningBudgetEater = {};
    app.noteReasoningBudgetEater('minimax-m3.1-flash:cloud', true);
    const marcado = app.isReasoningBudgetEater('minimax-m3.1-flash:cloud');
    // El thinkOption con la marca puesta: tiene que salir SIN razonamiento.
    const think = app.getThinkOption('minimax-m3.1-flash:cloud', 4000, {
      isExpertRoom: true,
      reasoningEffortByModel: {},
    });
    return { detectado, marcado, think: think === undefined ? 'undefined' : think };
  })()`);

  check(
    "el turno desperdiciado de la QA se detecta",
    desperdicio.detectado === true,
  );
  check(
    "el modelo queda marcado para los turnos siguientes",
    desperdicio.marcado === true,
  );
  check(
    "y el turno siguiente va SIN razonamiento",
    desperdicio.think === false,
    `think=${desperdicio.think}`,
  );

  // ---------------------------------------------------------------
  console.log("\n=== C) el render de la sala no se congela ===");
  const render = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const chat = app.chats.find(c => c.title === 'QA E82 sala F117');
    if (!chat) return { error: 'no hay chat' };
    let huecoMax = 0;
    let ultimo = performance.now();
    let ticking = true;
    const tick = () => {
      const ahora = performance.now();
      if (ahora - ultimo > huecoMax) huecoMax = ahora - ultimo;
      ultimo = ahora;
      if (ticking) setTimeout(tick, 4);
    };
    setTimeout(tick, 4);
    app.selectChat(chat.id);
    await new Promise(r => setTimeout(r, 2500));
    ticking = false;
    const area = document.getElementById('messages-area');
    return {
      huecoMax: Math.round(huecoMax),
      mensajes: area ? area.querySelectorAll('.message').length : 0,
    };
  })()`);
  if (render.error) {
    check("el render de la sala", false, render.error);
  } else {
    check(
      "el hilo principal no se bloquea mas de 700 ms",
      render.huecoMax <= 700,
      `bloqueo maximo: ${render.huecoMax} ms`,
    );
    check(
      "los mensajes se pintan todos",
      render.mensajes > 0,
      `${render.mensajes} mensajes`,
    );
  }

  await cdp.send("Browser.close").catch(() => {});
  console.log("");
  if (fallos) {
    console.log(`❌ ${fallos} comprobaciones fallidas:`);
    for (const d of detalle) console.log(`   - ${d}`);
    process.exit(1);
  }
  console.log("✅ La ronda E82 pasa en el navegador.");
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

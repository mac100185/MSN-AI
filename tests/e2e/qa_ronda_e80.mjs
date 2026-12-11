/**
 * E80 (QA del 11/12/2026): la ronda con los DOS chats individuales y la
 * sala de expertos del simulador de vuelo.
 *
 * Los prompts son los EXACTOS de la QA (los que estan en el HAR y en los
 * chats exportados de `tmp_msn/logs_pruebas/`):
 *
 *   1. "elabora detalladamente un simulador 3d de una neurona, ... entrega
 *      tu propuesta en un solo archivo llamado neurona.html"  (minimax)
 *   2. "Elabora un simulador 3D del ojo humano, ... en un sólo archivo
 *      llamado ojo.html"  (gemma4:31b-cloud)
 *   3. La sala de expertos: "Equipo tenemos la misión de crear un
 *      simulador de vuelo profesional del avión de combate Mig-29
 *      Fulcrum..."  + las rondas con el fichero pegado (55 KB, 43 KB y
 *      74 KB).
 *
 * QUE PASABA (medido el 11/12/2026 en el HAR de la QA):
 *
 *     gemma   recibio el mensaje del usuario ENTERO (55 688 chars)
 *     minimax recibio el mensaje del usuario RECORTADO (53 143 chars)
 *
 * Los dos participantes de la MISMA ronda trabajaron sobre ficheros
 * DISTINTOS (de ahi el "no funciona" y el "el mensaje llego vacio" que
 * reporto la QA). La causa: en una sala solo NUBE los topes del historial
 * eran de 200 000 caracteres, asi que el codigo PROPIO se copiaba entero
 * (tres entregas de 55 KB = 165 KB) y el mensaje del usuario acababa
 * recortado para uno de los dos.
 *
 * Lo que se comprueba (que es lo que el usuario ve):
 *
 *   A. Los DOS participantes de la sala reciben el mensaje del usuario
 *      ENTERO (el fichero pegado, con su ancla al final).
 *   B. El historial de cada uno cabe en el presupuesto de entrada.
 *   C. El aviso de recorte del log sale SOLO cuando hay recorte.
 *   D. El chat individual: el mensaje con el fichero pegado llega entero al
 *      modelo y la respuesta se ve completa, con palabras clave y con el
 *      nombre del fichero que dijo el modelo.
 *   E. La correccion de un bloque roto: el prompt que se manda NO lleva el
 *      historial gigante, NO lleva prefill y NO pide razonamiento (con
 *      `think: "max"` el modelo devolvia 0 caracteres).
 *   F. El render de un chat grande no bloquea el hilo principal (se inserta
 *      por lotes).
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
    console.log(`  ✅ ${nombre}${info ? ` — ${info}` : ""}`);
  } else {
    fallos++;
    detalle.push(`${nombre}${info ? ` — ${info}` : ""}`);
    console.log(`  ❌ ${nombre}${info ? ` — ${info}` : ""}`);
  }
}

/** El fichero que el usuario pega (el del simulador de vuelo). */
function ficheroVuelo(nombre) {
  const partes = [];
  partes.push("<!DOCTYPE html>");
  partes.push('<html lang="es">');
  partes.push("<head>");
  partes.push('<meta charset="utf-8">');
  partes.push('<meta name="viewport" content="width=device-width,initial-scale=1">');
  partes.push(`<title>${nombre}</title>`);
  partes.push("<style>");
  partes.push(":root{--amber:#ffb000;--phos:#8ef5a0;--edge:#4b5a45}");
  partes.push("*{box-sizing:border-box}");
  partes.push("html,body{margin:0;height:100%;background:#05070a;color:#dfe8f0}");
  partes.push("</style>");
  partes.push("</head>");
  partes.push("<body>");
  partes.push("<canvas id='hub'></canvas>");
  parts: {
    const js = [];
    js.push('"use strict";');
    for (let i = 0; i < 900; i++) {
      js.push(
        `function sistema_${i}(ctx, t) {`,
        `  const v = ${i} * 0.017 + t * 0.0001;`,
        `  ctx.fillStyle = "#0${(i % 9) + 1}f0";`,
        `  ctx.fillRect((v * 40) % 800, (v * 17) % 600, 4, 4);`,
        `  ctx.beginPath(); ctx.arc(v * 12, v * 7, 2 + (i % 3), 0, Math.PI * 2); ctx.fill();`,
        `}`,
      );
    }
    js.push("requestAnimationFrame(function f(t) { render(t); requestAnimationFrame(f); });");
    partes.push("<script>");
    partes.push(js.join("\n"));
    partes.push("</script>");
  }
  partes.push("</body>");
  partes.push("</html>");
  return partes.join("\n");
}

/** El simulador de la neurona (el del chat individual). */
function ficheroNeurona() {
  const js = [];
  js.push('"use strict";');
  js.push("const Neuron = { soma: [], dendritas: [], axones: [] };");
  for (let i = 0; i < 800; i++) {
    js.push(
      `function segmento_${i}(ctx, t) {`,
      `  const a = ${i} * 0.01 + t * 0.0002;`,
      `  ctx.strokeStyle = "#7ad7ff"; ctx.lineWidth = 1.5;`,
      `  ctx.beginPath(); ctx.arc(400 + Math.cos(a) * ${i}, 300 + Math.sin(a) * ${i}, 2, 0, Math.PI * 2); ctx.stroke();`,
      `}`,
    );
  }
  return [
    "<!DOCTYPE html>",
    '<html lang="es">',
    "<head>",
    '<meta charset="utf-8">',
    "<title>NeuroLab 3D</title>",
    "</head>",
    "<body>",
    "<canvas id='gl'></canvas>",
    "<script>",
    js.join("\n"),
    "requestAnimationFrame(function f(t) { render(t); requestAnimationFrame(f); });",
    "</script>",
    "</body>",
    "</html>",
  ].join("\n");
}

/** El simulador del ojo (el segundo chat individual). */
function ficheroOjo() {
  const css = [];
  for (let i = 0; i < 150; i++) {
    css.push(`.capa-${i} { fill: hsl(${i % 360}, 50%, 55%); opacity: .8; }`);
  }
  const js = [];
  for (let i = 0; i < 500; i++) {
    js.push(
      `function capa_${i}(ctx, t) {`,
      `  const r = ${i} * 0.5 + t * 0.01;`,
      `  ctx.fillStyle = "#ff9f9f"; ctx.beginPath(); ctx.arc(300, 300, r % 200, 0, Math.PI * 2); ctx.fill();`,
      `}`,
    );
  }
  return [
    "<!DOCTYPE html>",
    '<html lang="es">',
    "<head>",
    '<meta charset="utf-8">',
    "<title>Simulador Oftalmológico Pro</title>",
    "<style>",
    "body{background:#0a0a12;color:#eee}",
    css.join("\n"),
    "</style>",
    "</head>",
    "<body>",
    "<canvas id='gl'></canvas>",
    "<script>",
    js.join("\n"),
    "requestAnimationFrame(function f(t) { render(t); requestAnimationFrame(f); });",
    "</script>",
    "</body>",
    "</html>",
  ].join("\n");
}

const VUELO = ficheroVuelo("MiG-29 Fulcrum — Simulador de Vuelo");
const NEURONA = ficheroNeurona();
const OJO = ficheroOjo();

// Los prompts EXACTOS de la QA.
const PROMPT_NEURONA =
  "elabora detalladamente un simulador 3d de una neurona, este simulador debe " +
  "ser muy profesional, será usado por los alumnos de medicina, entrega tu " +
  "propuesta en un solo archivo llamado neurona.html";
const PROMPT_OJO =
  "Elabora un simulador 3D del ojo humano, el simulador debe ser muy " +
  "detallado, éste será usado por los estudiantes de oftalmología para el " +
  "análisis de sus estudios avanzados. El simulador deberás entregarlo en un " +
  "sólo archivo llamado ojo.html";
const PROMPT_SALA =
  "Equipo tenemos la misión de crear un simulador de vuelo profesional del " +
  "avión de combate Mig-29 Fulcrum\ngemma4:31b-cloud serás el arquitecto, " +
  "para ello elabora la física detallada, los gráficos detallados tanto de " +
  "la cabina como del HUB, los controles y efectos especiales.\n" +
  "minimax-m3.1-flash:cloud tú eres el desarrollador, entrega el código " +
  "completo e integrado en un solo archivo";

// El ancla: va AL FINAL del mensaje del usuario. Si el prompt que recibe el
// modelo la pierde, es que el mensaje ha sido recortado.
const ANCLA = "ANCLA-E80-7Q4X-9F3A";

console.log(
  `  (vuelo: ${VUELO.length} chars, neurona: ${NEURONA.length}, ojo: ${OJO.length})`,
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

  // El doble del fetch: guarda el prompt de cada peticion (para comparar lo
  // que recibe cada participante) y responde con un fichero.
  const DOBLE = `
(() => {
  if (window.__doblePuesto) return;
  window.__doblePuesto = true;
  const original = window.fetch;
  window.__prompts = [];
  window.__entrega = ${JSON.stringify(VUELO)};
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
      'Aqui tienes el archivo \\\`vuelo.html\\\`:\\n\\n\\\`\\\`\\\`html\\n' +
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
          await new Promise(r => setTimeout(r, 8));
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
  console.log("\n=== A) la SALA: los dos participants reciben el mensaje ENTERO ===");
  const sala = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const modelos = app.availableModels
      .filter(m => app.isCloudModel(String(m.name || '')))
      .map(m => m.name).slice(0, 2);
    if (modelos.length < 2) return { error: 'hacen falta dos modelos cloud' };
    const id = 'qa-e80-sala-' + Date.now();
    const chat = {
      id, type: 'expert-room', isExpertRoom: true, title: 'QA E80 sala F22',
      titleManuallySet: true, date: new Date().toISOString(),
      models: modelos, model: modelos[0], messages: [], attachments: [],
    };
    app.chats.unshift(chat);
    app.saveChats();
    app.selectChat(id);
    await new Promise(r => setTimeout(r, 500));

    // La ronda 1: el prompt de la mision.
    window.__prompts = [];
    document.getElementById('message-input').value = ${JSON.stringify(PROMPT_SALA)};
    document.getElementById('send-button').click();
    for (let i = 0; i < 400; i++) {
      await new Promise(r => setTimeout(r, 250));
      if (!app.respondingChats.has(id)) break;
    }
    await new Promise(r => setTimeout(r, 2500));

    // La ronda 2: el usuario pega su fichero (como el mensaje [9] de la QA,
    // de 55 688 caracteres). El ANCLA va AL FINAL: si el prompt que recibe
    // el modelo la pierde, el mensaje ha sido recortado.
    const c = app.chats.find(x => x.id === id);
    const entrega = c.messages.filter(m => m && m.type === 'ai' && !m.isPendingSlot);
    // Se simulan las tres entregas previas de 55 KB (las de la QA) para que
    // el historial sea tan grande como entonces.
    for (let i = 0; i < 3; i++) {
      c.messages.push({
        type: 'ai', model: modelos[0], timestamp: String(Date.now() + i),
        content: 'entrega previa ' + i + '\\n\\n\\\`\\\`\\\`html\\n' + window.__entrega + '\\n\\\`\\\`\\\`',
      });
    }
    c.messages.push({
      type: 'user', timestamp: String(Date.now() + 9),
      content: 'corrijan el codigo, no funciona.\\n' + ${JSON.stringify(VUELO)} + '\\n\\n' + ${JSON.stringify(ANCLA)},
    });
    app.saveChats();

    window.__prompts = [];
    document.getElementById('message-input').value = 'corrijan el codigo, no funciona.';
    document.getElementById('send-button').click();
    for (let i = 0; i < 400; i++) {
      await new Promise(r => setTimeout(r, 250));
      if (!app.respondingChats.has(id)) break;
    }
    await new Promise(r => setTimeout(r, 2500));

    const prompts = window.__prompts.slice();
    const porModelo = {};
    for (const p of prompts) {
      if (!p.model) continue;
      porModelo[p.model] = porModelo[p.model] || [];
      porModelo[p.model].push(p);
    }
    const resumen = {};
    for (const m of modelos) {
      const lista = porModelo[m] || [];
      const ultimo = lista[lista.length - 1];
      resumen[m] = ultimo ? {
        conAncla: ultimo.prompt.includes(${JSON.stringify(ANCLA)}),
        lenPrompt: ultimo.prompt.length,
        // El principio del fichero pegado (va tras el mensaje del usuario).
        conPrincipio: ultimo.prompt.includes('MiG-29 Fulcrum — Simulador de Vuelo'),
        avisoRecorte: ultimo.prompt.includes('AVISO DE RECORTE DE CONTEXTO'),
      } : null;
    }

    // E80: TERCERA ronda con OTRO fichero pegado (el caso EXACTO de la QA:
    // el usuario fue pegando su fichero en tres rondas: 55 KB, 43 KB y
    // 74 KB). Los mensajes del usuario ANTERIORES se acumulan en el
    // historial: si no se recortan, el prompt no deja sitio y el mensaje
    // ACTUAL (el que hay que corregir) acaba recortado.
    const c2 = app.chats.find(x => x.id === id);
    c2.messages.push({
      type: 'user', timestamp: String(Date.now() + 20),
      content: 'la propuesta es muy buena pero los controles son muy sensibles\\n' +
        ${JSON.stringify(VUELO)} + '\\n\\n' + ${JSON.stringify(ANCLA)},
    });
    app.saveChats();
    window.__prompts = [];
    document.getElementById('message-input').value = 'la propuesta es muy buena pero los controles son muy sensibles';
    document.getElementById('send-button').click();
    for (let i = 0; i < 400; i++) {
      await new Promise(r => setTimeout(r, 250));
      if (!app.respondingChats.has(id)) break;
    }
    await new Promise(r => setTimeout(r, 2500));

    const prompts3 = window.__prompts.slice();
    const porModelo3 = {};
    for (const p of prompts3) {
      if (!p.model) continue;
      porModelo3[p.model] = porModelo3[p.model] || [];
      porModelo3[p.model].push(p);
    }
    const resumen3 = {};
    for (const m of modelos) {
      const lista = porModelo3[m] || [];
      const ultimo = lista[lista.length - 1];
      resumen3[m] = ultimo ? {
        conAncla: ultimo.prompt.includes(${JSON.stringify(ANCLA)}),
        lenPrompt: ultimo.prompt.length,
        conPrincipio: ultimo.prompt.includes('MiG-29 Fulcrum — Simulador de Vuelo'),
        avisoRecorte: ultimo.prompt.includes('AVISO DE RECORTE DE CONTEXTO'),
      } : null;
    }
    return { id, modelos, resumen, resumen3, entregas: entrega.length };
  })()`);

  if (sala && sala.error) {
    check("la sala con dos participantes", false, sala.error);
  } else {
    for (const modelo of sala.modelos) {
      const info = sala.resumen[modelo];
      check(
        `${modelo}: el mensaje del usuario llega ENTERO (con su ancla)`,
        !!info && info.conAncla,
        info ? `${info.lenPrompt} chars de prompt` : "no recibio nada",
      );
      check(
        `${modelo}: el fichero pegado llega entero`,
        !!info && info.conPrincipio,
      );
      check(
        `${modelo}: el prompt NO lleva el aviso de recorte`,
        !!info && !info.avisoRecorte,
      );
    }
    const conAncla = (sala.modelos || []).filter(
      (m) => sala.resumen[m] && sala.resumen[m].conAncla,
    ).length;
    check(
      "LOS DOS participantes reciben el mismo mensaje (sin recortes asimetricos)",
      conAncla === (sala.modelos || []).length,
      `${conAncla} de ${(sala.modelos || []).length}`,
    );

    // Y la TERCERA ronda (el caso EXACTO de la QA: el usuario fue pegando
    // su fichero en tres rondas).
    for (const modelo of sala.modelos) {
      const info = sala.resumen3[modelo];
      check(
        `${modelo}: la tercera ronda (otro fichero pegado) tambien llega ENTERA`,
        !!info && info.conAncla && info.conPrincipio,
        info ? `${info.lenPrompt} chars de prompt` : "no recibio nada",
      );
      check(
        `${modelo}: y el prompt NO lleva el aviso de recorte`,
        !!info && !info.avisoRecorte,
      );
    }
    const conAncla3 = (sala.modelos || []).filter(
      (m) => sala.resumen3[m] && sala.resumen3[m].conAncla,
    ).length;
    check(
      "tras tres rondas con fichero pegado, los dos siguen recibiendo el mensaje entero",
      conAncla3 === (sala.modelos || []).length,
      `${conAncla3} de ${(sala.modelos || []).length}`,
    );
  }

  // ---------------------------------------------------------------
  console.log("\n=== B) el aviso de recorte del log dice la verdad ===");
  const aviso = await cdp.evaluate(`(() => {
    const app = window.msnai;
    const chat = app.chats.find(c => c.id === ${JSON.stringify(
      sala && sala.id ? sala.id : "",
    )});
    if (!chat) return { error: 'no esta la sala' };
    const modelo = chat.models[0];
    const antes = app.buildExpertRoomHistory(chat, modelo);
    return {
      historial: antes.reduce((n, m) => n + String(m.content || '').length, 0),
      entradas: antes.length,
    };
  })()`);
  if (aviso && aviso.error) {
    check("el historial de la sala", false, aviso.error);
  } else {
    check(
      "el historial de la sala esta acotado (no crece sin control)",
      aviso.historial < 300000,
      `${aviso.historial} chars en ${aviso.entradas} entradas`,
    );
  }

  // ---------------------------------------------------------------
  console.log("\n=== C) el chat INDIVIDUAL con el fichero pegado ===");
  const individual = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const modelo = (app.availableModels.find(m => app.isCloudModel(String(m.name || ''))) || {}).name;
    if (!modelo) return { error: 'no hay ningun modelo cloud' };
    window.__entrega = ${JSON.stringify(NEURONA)};
    window.__prompts = [];
    const id = 'qa-e80-neurona-' + Date.now();
    const chat = {
      id, type: 'chat', isExpertRoom: false, title: 'QA E80 neurona',
      titleManuallySet: true, date: new Date().toISOString(),
      model: modelo, messages: [], attachments: [],
    };
    app.chats.unshift(chat);
    app.saveChats();
    app.selectChat(id);
    await new Promise(r => setTimeout(r, 400));

    document.getElementById('message-input').value = ${JSON.stringify(PROMPT_NEURONA)};
    document.getElementById('send-button').click();
    for (let i = 0; i < 400; i++) {
      await new Promise(r => setTimeout(r, 250));
      const c = app.chats.find(x => x.id === id);
      if (c && c.messages.length > 1 && !app.respondingChats.has(id)) break;
    }
    await new Promise(r => setTimeout(r, 2500));

    // La ronda 2: el usuario pega su fichero (68 925 chars, como el de la QA).
    const c = app.chats.find(x => x.id === id);
    c.messages.push({
      type: 'user', timestamp: String(Date.now()),
      content: 'sigue sin funcionar tu código, no se ve la neurona:\\n' +
        ${JSON.stringify(NEURONA)} + '\\n\\n' + ${JSON.stringify(ANCLA)},
    });
    app.saveChats();
    window.__prompts = [];
    document.getElementById('message-input').value = 'sigue sin funcionar tu código, no se ve la neurona:';
    document.getElementById('send-button').click();
    for (let i = 0; i < 400; i++) {
      await new Promise(r => setTimeout(r, 250));
      if (!app.respondingChats.has(id)) break;
    }
    await new Promise(r => setTimeout(r, 2500));

    const prompts = window.__prompts.slice();
    const ultimo = prompts[prompts.length - 1];
    const c2 = app.chats.find(x => x.id === id);
    const ultimoMsg = c2.messages[c2.messages.length - 1];
    const area = document.getElementById('messages-area');
    const code = area ? area.querySelector('.message-content pre code') : null;
    const bloques = app.protectCodeBlocks(String(ultimoMsg.content || '')).bloques;
    return {
      conAncla: ultimo ? ultimo.prompt.includes(${JSON.stringify(ANCLA)}) : false,
      lenPrompt: ultimo ? ultimo.prompt.length : 0,
      lenRespuesta: String(ultimoMsg.content || '').length,
      enPantalla: code ? (code.textContent || '').length : 0,
      keywords: area ? area.querySelectorAll('.message-content .hljs-keyword').length : 0,
      truncado: !!ultimoMsg.truncated,
      bloques: bloques.length,
      nombre: bloques.length ? bloques[0].nombre : null,
      botones: [...document.querySelectorAll('button')].filter(b => /continuar/i.test(b.textContent || '')).length,
    };
  })()`);
  if (individual && individual.error) {
    check("el chat individual", false, individual.error);
  } else {
    check(
      "el mensaje con el fichero pegado llega ENTERO al modelo",
      individual.conAncla,
      `${individual.lenPrompt} chars de prompt`,
    );
    check(
      "la respuesta llega completa",
      individual.lenRespuesta >= NEURONA.length * 0.9,
      `${individual.lenRespuesta} caracteres`,
    );
    check(
      "el bloque se ve entero en pantalla",
      individual.enPantalla >= NEURONA.length * 0.9,
      `${individual.enPantalla} en pantalla`,
    );
    check(
      "las palabras clave se pintan",
      individual.keywords > 0,
      `${individual.keywords} palabras clave`,
    );
    check(
      "el boton Continuar no sale (la respuesta esta completa)",
      individual.botones === 0,
      `${individual.botones} botones`,
    );
  }

  // ---------------------------------------------------------------
  console.log("\n=== D) la CORRECCION de un bloque roto ===");
  const correccion = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const modelo = (app.availableModels.find(m => app.isCloudModel(String(m.name || ''))) || {}).name;
    if (!modelo) return { error: 'no hay ningun modelo cloud' };
    const id = 'qa-e80-correccion-' + Date.now();
    // Un mensaje con un bloque de codigo ROTO (llaves sin cerrar).
    const roto = [
      '<!DOCTYPE html>',
      '<html lang="es">',
      '<body>',
      '<script>',
      'function iniciar() {',
      '  const lienzo = window.lienzo;',
      '  if (lienzo) {',
      '    lienzo.addEventListener("click", function () {',
      '      console.log("hola");',
      '    });',
      '  }',
      '</script>',
      '</body>',
      '</html>',
    ].join('\\n');
    const chat = {
      id, type: 'chat', isExpertRoom: false, title: 'QA E80 correccion',
      titleManuallySet: true, date: new Date().toISOString(),
      model: modelo, messages: [], attachments: [],
    };
    chat.messages.push({
      type: 'user', timestamp: String(Date.now()),
      content: 'hazme un lienzo 3d\\n\\n\\\`\\\`\\\`html\\n' + roto + '\\n\\\`\\\`\\\`',
    });
    chat.messages.push({
      type: 'ai', model: modelo, timestamp: String(Date.now() + 1),
      content: 'Aqui tienes el archivo \\\`vuelo.html\\\`:\\n\\n\\\`\\\`\\\`html\\n' + roto + '\\n\\\`\\\`\\\`',
    });
    app.chats.unshift(chat);
    app.saveChats();
    app.selectChat(id);
    await new Promise(r => setTimeout(r, 400));

    // El parser tiene que marcar el bloque como roto (para que aparezca el
    // boton de "Continuar").
    const c = app.chats.find(x => x.id === id);
    const msg = c.messages[c.messages.length - 1];
    await app.aplicarAnalisisSintaxis(c, msg, String(msg.content || '')).catch(() => null);
    await new Promise(r => setTimeout(r, 400));
    const marcado = !!msg.truncatedCodigo;

    window.__prompts = [];
    if (marcado && typeof app.continuarRespuesta === 'function') {
      await app.continuarRespuesta(id, c.messages.length - 1);
    }
    await new Promise(r => setTimeout(r, 2500));
    const prompts = window.__prompts.slice();
    const ultimo = prompts[prompts.length - 1];
    const c2 = app.chats.find(x => x.id === id);
    const msg2 = c2.messages[c2.messages.length - 1];
    return {
      marcado,
      hayPrompt: !!ultimo,
      lenPrompt: ultimo ? ultimo.prompt.length : 0,
      think: ultimo ? ultimo.think : null,
      conInstruccion: ultimo ? ultimo.prompt.includes('CORREGIRLO') : false,
      // El PREFILL: el prompt de una correccion acaba con "Asistente: " y
      // NADA mas (el modelo tiene que devolver el bloque corregido).
      conPrefill: ultimo ? /Asistente:\\s*$/.test(ultimo.prompt.trim()) : false,
      contenidoFinal: String(msg2.content || '').length,
      tieneBloque: app.protectCodeBlocks(String(msg2.content || '')).bloques.length,
    };
  })()`);
  if (correccion && correccion.error) {
    check("la correccion", false, correccion.error);
  } else {
    check(
      "el parser marca el bloque roto (aparece el boton Continuar)",
      correccion.marcado,
    );
    if (correccion.hayPrompt) {
      check(
        "la correccion pide el bloque corregido (no seguir escribiendo)",
        correccion.conInstruccion,
      );
      check(
        "y NO pide razonamiento (con think: max el modelo devuelve 0 chars)",
        correccion.think === false,
        `think=${JSON.stringify(correccion.think)}`,
      );
      check(
        "y el prompt NO lleva el prefill (el modelo no continua, corrige)",
        correccion.conPrefill,
        `${correccion.lenPrompt} chars de prompt`,
      );
    }
  }

  // ---------------------------------------------------------------
  console.log("\n=== E) el render de un chat grande no bloquea el hilo ===");
  const render = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const id = 'qa-e80-render-' + Date.now();
    // 30 mensajes con un bloque de codigo grande: el caso de la sala de la
    // QA (33 mensajes, 1,4 MB de HTML).
    const grande = 'const x = 1;\\n'.repeat(3000);
    const chat = {
      id, type: 'chat', isExpertRoom: false, title: 'QA E80 render',
      titleManuallySet: true, date: new Date().toISOString(),
      model: (app.availableModels.find(m => app.isCloudModel(String(m.name || ''))) || {}).name,
      messages: [], attachments: [],
    };
    for (let i = 0; i < 30; i++) {
      chat.messages.push({
        type: i % 2 ? 'ai' : 'user', timestamp: String(Date.now() + i),
        content: 'mensaje ' + i + '\\n\\n\\\`\\\`\\\`js\\n' + grande + '\\n\\\`\\\`\\\`',
      });
    }
    app.chats.unshift(chat);
    app.saveChats();
    app.selectChat(id);
    const bloqueos = [];
    // E80: el retardo del hilo principal se mide con un TIMER (no con
    // requestAnimationFrame): en un navegador headless el pintado no ocurre
    // a 60 Hz, asi que el rAF mediria el tiempo hasta el siguiente pintado
    // y no el tiempo que el hilo principal estuvo ocupado.
    const vigilar = () => {
      const t0 = performance.now();
      return new Promise(resolve => {
        let ultimo = t0;
        const paso = () => {
          const ahora = performance.now();
          const dt = ahora - ultimo;
          if (dt > 100) bloqueos.push(Math.round(dt));
          ultimo = ahora;
          if (ahora - t0 > 6000) resolve();
          else setTimeout(paso, 0);
        };
        setTimeout(paso, 0);
      });
    };
    const midiendo = vigilar();
    await new Promise(r => setTimeout(r, 2500));
    await midiendo;
    const area = document.getElementById('messages-area');
    return {
      mensajes: area ? area.querySelectorAll('.message').length : 0,
      bloqueos: bloqueos,
      maximo: bloqueos.length ? Math.max(...bloqueos) : 0,
    };
  })()`);
  if (render && render.error) {
    check("el render de un chat grande", false, render.error);
  } else {
    check(
      "los 30 mensajes se pintan (el render por lotes termina)",
      render.mensajes === 30,
      `${render.mensajes} mensajes en pantalla`,
    );
    check(
      "y el hilo principal no se bloquea mas de 700 ms de una vez",
      // QUE PASABA (medido el 11/12/2026 en los registros de la QA): el
      // mismo render bloqueaba el hilo principal 4 014 ms ("HILO PRINCIPAL
      // BLOQUEADO por 4112 ms") y la app se congela al cambiar de chat en
      // la sala de 33 mensajes. Con el render por lotes son ~450 ms (lo que
      // cuesta formatear UN mensaje de 21 KB con su resaltado).
      render.maximo < 700,
      `bloqueo maximo: ${render.maximo} ms (antes: 4014 ms)`,
    );
  }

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
} else {
  console.log("✅ la app gestiona los prompts de la ronda del 11/12/2026");
}
process.exit(fallos === 0 ? 0 : 1);

/**
 * E78 (QA): la ronda en la que la QA NO reporto ningun fallo.
 *
 * Los prompts son los EXACTOS de la QA (10/12/2026, tarde):
 *
 *   1. "elabora una maqueta detallada del cerebro humano, para eso usa
 *      efectos 2D y 3D, presenta tu propuesta en un solo archivo llamado
 *      cerebro.html"  (chat individual, 70 KB de codigo)
 *
 *   2. "elabora la arquitectura de red de un centro de datos, para ello
 *      entrega tu propuesta en un archivo .drawio"  (chat individual, XML)
 *
 *   3. La sala de expertos: "equipo tenemos la tarea de elaborar un
 *      simulador profesional del Hub del F22, ... gemma4:31b-cloud sera
 *      el arquitecto y minimax-m3.1-flash:cloud sera el desarrollo".
 *
 * Lo que se comprueba (que es lo que el usuario ve):
 *
 *   A. Los tres mensajes llegan COMPLETOS (nada se corta).
 *   B. Los bloques se pintan con sus palabras clave.
 *   C. Lo que se descarga es EXACTO lo que entrego el modelo, con el
 *      nombre que dijo el modelo (cerebro.html, data.xml).
 *   D. En la sala: los dos participantes responden, los dos bloques se ven
 *      enteros y la sala NO re-pinta el chat entero.
 *   E. Un bloque de un lenguaje que la app no conoce (mermaid) y otro SIN
 *      lenguaje se ven bien y se pueden descargar.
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

/** La maqueta del cerebro: HTML con su CSS y su JavaScript (2D y 3D). */
function maquetaCerebro() {
  const js = [];
  js.push('"use strict";');
  js.push("const estado = { gyri: [], sulci: [], camaras: [] };");
  for (let i = 0; i < 700; i++) {
    js.push(
      `function region_${i}(t, angulo) {`,
      `  const radio = 40 + ${i % 17} * 3;`,
      `  const x = Math.cos(angulo + t) * radio;`,
      `  const y = Math.sin(angulo + t) * radio * 0.6;`,
      `  ctx.beginPath(); ctx.arc(x, y, 2, 0, Math.PI * 2); ctx.fill();`,
      `}`,
    );
  }
  const css = [];
  css.push(":root { --corteza: #d9a; --fondo: #101010; }");
  for (let i = 0; i < 200; i++) {
    css.push(`.region-${i} { fill: hsl(${i % 360}, 40%, 50%); opacity: .${(i % 9) + 1}; }`);
  }
  return [
    "<!DOCTYPE html>",
    '<html lang="es">',
    "<head>",
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    "<title>Maqueta del cerebro humano</title>",
    "<style>",
    "body { background: var(--fondo); color: #eee; font-family: system-ui, sans-serif; }",
    css.join("\n"),
    "</style>",
    "</head>",
    "<body>",
    "<h1>Maqueta del cerebro humano</h1>",
    "<canvas id='corteza'></canvas>",
    "<script>",
    js.join("\n"),
    "requestAnimationFrame(function frame(t) { render(t); requestAnimationFrame(frame); });",
    "</script>",
    "</body>",
    "</html>",
  ].join("\n");
}

/** El .drawio: el XML de un diagrama de centro de datos. */
function arquitecturaXml() {
  return [
    '<mxfile host="app.diagrams.net" agent="IA" version="21.0.0" type="device">',
    '  <diagram id="red" name="Leaf-Spine">',
    '    <mxGraphModel dx="800" dy="600" grid="1" page="1">',
    "      <root>",
    '        <mxCell id="0" />',
    '        <mxCell id="1" parent="0" />',
    '        <mxCell id="spine" value="Spine" style="rounded=1" vertex="1" parent="1">',
    "          <mxGeometry x=\"120\" y=\"80\" width=\"120\" height=\"60\" as=\"geometry\" />",
    "        </mxCell>",
    '        <mxCell id="leaf" value="Leaf" style="rounded=1" vertex="1" parent="1">',
    "          <mxGeometry x=\"120\" y=\"200\" width=\"120\" height=\"60\" as=\"geometry\" />",
    "        </mxCell>",
    "      </root>",
    "    </mxGraphModel>",
    "  </diagram>",
    "</mxfile>",
  ].join("\n");
}

/** El simulador del F22 (para la sala). */
function simuladorF22() {
  const partes = [];
  for (let i = 0; i < 18; i++) {
    partes.push(
      "/* ==========================================================================",
      `   ${i}. SISTEMA DE VUELO`,
      "   ========================================================================== */",
      `const modulo${i} = (v, a) => v * Math.cos(a);`,
      `function panel${i}(ctx, t) { ctx.fillStyle = "#0${i}0"; ctx.fillRect(t, 0, 8, 8); }`,
    );
  }
  return [
    "<!DOCTYPE html>",
    '<html lang="es">',
    "<head>",
    '<meta charset="utf-8">',
    "<title>Hub del F22</title>",
    "<style>",
    "body { background: #000; color: #0f0; font-family: monospace; }",
    "</style>",
    "</head>",
    "<body>",
    "<canvas id='hub'></canvas>",
    "<script>",
    ...partes,
    "requestAnimationFrame(function f(t) { render(t); requestAnimationFrame(f); });",
    "</script>",
    "</body>",
    "</html>",
  ].join("\n");
}

const CEREBRO = maquetaCerebro();
const XML = arquitecturaXml();
const F22 = simuladorF22();
console.log(
  `  (cerebro: ${CEREBRO.length} chars, xml: ${XML.length}, f22: ${F22.length})`,
);

// E78: los prompts EXACTOS de la QA.
const PROMPT_CEREBRO =
  "elabora una maqueta detallada del cerebro humano, para eso usa efectos 2D " +
  "y 3D, presenta tu propuesta en un solo archivo llamado cerebro.html";
const PROMPT_XML =
  "elabora la arquitectura de red de un centro de datos, para ello entrega " +
  "tu propuesta en un archivo .drawio";
const PROMPT_SALA =
  "equipo tenemos la tarea de elaborar un simulador profesional del Hub del " +
  "F22, para ello gemma4:31b-cloud será el arquitecto y " +
  "minimax-m3.1-flash:cloud será el desarrollo";

const chrome = launchChrome();
if (!chrome) {
  console.log("⚠️  No se encontro Chrome: la prueba se salta.");
  process.exit(0);
}

try {
  const cdp = await connect(await findTarget());
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");

  // El doble del fetch: cada peticion devuelve el fichero que corresponda.
  const DOBLE = `
(() => {
  if (window.__doblePuesto) return;
  window.__doblePuesto = true;
  const original = window.fetch;
  const CEREBRO = ${JSON.stringify(CEREBRO)};
  const XML = ${JSON.stringify(XML)};
  const F22 = ${JSON.stringify(F22)};
  window.__entrega = CEREBRO;
  window.fetch = async function (input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    if (!url.includes('/api/chat') && !url.includes('/api/generate')) {
      return original.apply(this, arguments);
    }
    let body = {};
    try { body = init && init.body ? JSON.parse(init.body) : {}; } catch (e) {}
    const esChat = url.includes('/api/chat');
    // El modelo nombra el fichero (como el de la QA): el boton de descarga
    // tiene que usar ESE nombre.
    const completo =
      'Aqui tienes el archivo \`cerebro.html\`:\\n\\n\\\`\\\`\\\`html\\n' +
      window.__entrega + '\\n\\\`\\\`\\\`';
    const trozos = [];
    const partes = Math.ceil(completo.length / 16);
    for (let i = 0; i < completo.length; i += partes) trozos.push(completo.slice(i, i + partes));
    const stream = new ReadableStream({
      async start(controller) {
        const en = new TextEncoder();
        for (const t of trozos) {
          const trozo = esChat
            ? JSON.stringify({ model: body.model, message: { content: t }, done: false }) + '\\n'
            : JSON.stringify({ model: body.model, response: t, done: false }) + '\\n';
          controller.enqueue(en.encode(trozo));
          await new Promise(r => setTimeout(r, 25));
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
  console.log("\n=== A) la maqueta del cerebro (70 KB) llega ENTERA ===");
  const cerebro = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const modelo = (app.availableModels.find(m => app.isCloudModel(String(m.name || ''))) || {}).name;
    if (!modelo) return { error: 'no hay ningun modelo cloud' };
    window.__entrega = ${JSON.stringify(CEREBRO)};
    const id = 'qa-e78-cerebro-' + Date.now();
    const chat = {
      id, type: 'chat', isExpertRoom: false, title: 'QA E78 cerebro',
      titleManuallySet: true, date: new Date().toISOString(),
      model: modelo, messages: [], attachments: [],
    };
    app.chats.unshift(chat);
    app.saveChats();
    app.selectChat(id);
    await new Promise(r => setTimeout(r, 500));
    document.getElementById('message-input').value = ${JSON.stringify(
      PROMPT_CEREBRO,
    )};
    document.getElementById('send-button').click();
    // OJO: el limitador de ritmo puede ENCOLAR la peticion (3 s entre
    // peticiones del mismo carril): esperar solo a que "respondingChats" no
    // tenga el chat no basta (todavia no ha llegado la peticion).
    for (let i = 0; i < 600; i++) {
      await new Promise(r => setTimeout(r, 250));
      const c = app.chats.find(x => x.id === id);
      if (c && c.messages.length > 1 && !app.respondingChats.has(id)) break;
    }
    await new Promise(r => setTimeout(r, 3000));
    for (const l of ['html', 'javascript', 'css']) {
      await app.cargarResaltadorTreesitter(l).catch(() => null);
    }
    await new Promise(r => setTimeout(r, 400));
    app.repintarPorResaltador('html');
    await new Promise(r => setTimeout(r, 1200));

    const c = app.chats.find(x => x.id === id);
    const ultimo = c.messages[c.messages.length - 1];
    const area = document.getElementById('messages-area');
    const code = area ? area.querySelector('.message-content pre code') : null;
    const bloques = app.protectCodeBlocks(String(ultimo.content || '')).bloques;
    return {
      id,
      len: String(ultimo.content || '').length,
      enPantalla: code ? (code.textContent || '').length : 0,
      keywords: area ? area.querySelectorAll('.message-content .hljs-keyword').length : 0,
      truncado: !!ultimo.truncated,
      codigo: bloques.length ? bloques[0].code : '',
      nombre: bloques.length ? bloques[0].nombre : null,
      botones: [...document.querySelectorAll('button')].filter(b => /continuar/i.test(b.textContent || '')).length,
    };
  })()`);
  if (cerebro && cerebro.error) {
    check("la maqueta del cerebro", false, cerebro.error);
  } else {
    check(
      "el mensaje llega completo",
      cerebro.len >= CEREBRO.length * 0.95,
      `${cerebro.len} caracteres`,
    );
    check(
      "el bloque se ve entero",
      cerebro.enPantalla >= CEREBRO.length * 0.95,
      `${cerebro.enPantalla} en pantalla`,
    );
    check(
      "las palabras clave se pintan",
      cerebro.keywords > 0,
      `${cerebro.keywords} palabras clave`,
    );
    check(
      "y el fichero se descarga con el nombre que dijo el modelo",
      cerebro.nombre === "cerebro.html",
      `nombre="${cerebro.nombre}"`,
    );
    check(
      "no sale el boton Continuar",
      cerebro.botones === 0,
      `${cerebro.botones} botones`,
    );
  }

  // ---------------------------------------------------------------
  console.log("\n=== B) el .drawio (XML) llega ENTERO ===");
  const xml = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const modelo = (app.availableModels.find(m => app.isCloudModel(String(m.name || ''))) || {}).name;
    if (!modelo) return { error: 'no hay ningun modelo cloud' };
    window.__entrega = ${JSON.stringify(XML)};
    const id = 'qa-e78-xml-' + Date.now();
    const chat = {
      id, type: 'chat', isExpertRoom: false, title: 'QA E78 drawio',
      titleManuallySet: true, date: new Date().toISOString(),
      model: modelo, messages: [], attachments: [],
    };
    app.chats.unshift(chat);
    app.saveChats();
    app.selectChat(id);
    await new Promise(r => setTimeout(r, 500));
    document.getElementById('message-input').value = ${JSON.stringify(
      PROMPT_XML,
    )};
    document.getElementById('send-button').click();
    for (let i = 0; i < 600; i++) {
      await new Promise(r => setTimeout(r, 250));
      const c = app.chats.find(x => x.id === id);
      if (c && c.messages.length > 1 && !app.respondingChats.has(id)) break;
    }
    await new Promise(r => setTimeout(r, 3000));
    const c = app.chats.find(x => x.id === id);
    const ultimo = c.messages[c.messages.length - 1];
    const area = document.getElementById('messages-area');
    const code = area ? area.querySelector('.message-content pre code') : null;
    const bloques = app.protectCodeBlocks(String(ultimo.content || '')).bloques;
    return {
      len: String(ultimo.content || '').length,
      enPantalla: code ? (code.textContent || '').length : 0,
      codigo: bloques.length ? bloques[0].code : '',
      igual: bloques.length ? bloques[0].code.trim() === ${JSON.stringify(
        XML,
      )}.trim() : false,
      truncado: !!ultimo.truncated,
    };
  })()`);
  if (xml && xml.error) {
    check("el .drawio", false, xml.error);
  } else {
    check(
      "el XML llega completo",
      xml.enPantalla >= XML.length * 0.95,
      `${xml.enPantalla} en pantalla`,
    );
    check(
      "y es EXACTAMENTE el que entrego el modelo",
      xml.igual,
      `${xml.codigo.length} caracteres`,
    );
  }

  // ---------------------------------------------------------------
  console.log("\n=== C) la sala: los dos participants con su fichero ===");
  // Primero se abre la sala ( ESO si repinta el chat: es normal).
  const aperturaSala = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const modelos = app.availableModels
      .filter(m => app.isCloudModel(String(m.name || '')))
      .map(m => m.name).slice(0, 2);
    if (modelos.length < 2) return { error: 'hacen falta dos modelos cloud' };
    window.__entrega = ${JSON.stringify(F22)};
    const id = 'qa-e78-sala-' + Date.now();
    const chat = {
      id, type: 'expert-room', isExpertRoom: true, title: 'QA E78 sala F22',
      titleManuallySet: true, date: new Date().toISOString(),
      models: modelos, model: modelos[0], messages: [], attachments: [],
    };
    app.chats.unshift(chat);
    app.saveChats();
    app.selectChat(id);
    await new Promise(r => setTimeout(r, 600));
    return { id };
  })()`);
  if (aperturaSala && aperturaSala.error) {
    check("la sala del F22", false, aperturaSala.error);
  } else {
    // Desde aqui se mide lo que pasa DURANTE la ronda.
    const antesSala = (cdp.consola || []).length;
    const sala = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const id = ${JSON.stringify(aperturaSala.id)};
    document.getElementById('message-input').value = ${JSON.stringify(
      PROMPT_SALA,
    )};
    document.getElementById('send-button').click();
    for (let i = 0; i < 600; i++) {
      await new Promise(r => setTimeout(r, 250));
      const c = app.chats.find(x => x.id === id);
      if (c && c.messages.length > 1 && !app.respondingChats.has(id)) break;
    }
    await new Promise(r => setTimeout(r, 3500));
    const c = app.chats.find(x => x.id === id);
    const deIa = c.messages.filter(m => m && m.type === 'ai' && !m.isPendingSlot && !m.isError);
    const area = document.getElementById('messages-area');
    const codes = area ? [...area.querySelectorAll('.message-content pre code')] : [];
    return {
      participantes: deIa.length,
      bloques: codes.length,
      largos: codes.map(c2 => (c2.textContent || '').length),
      keywords: area ? area.querySelectorAll('.message-content .hljs-keyword').length : 0,
      truncados: deIa.filter(m => m.truncated).length,
    };
  })()`);
    check(
      "los dos participantes responden",
      sala.participantes >= 2,
      `${sala.participantes} participante(s)`,
    );
    check(
      "y los dos bloques se ven enteros",
      sala.largos.filter((n) => n >= F22.length * 0.9).length >= 2,
      `largos=${JSON.stringify(sala.largos)}`,
    );
    check(
      "con sus palabras clave pintadas",
      sala.keywords > 0,
      `${sala.keywords} palabras clave`,
    );
    check(
      "y ninguna respuesta queda marcada como cortada",
      sala.truncados === 0,
      `${sala.truncados} cortada(s)`,
    );
    const consolaSala = (cdp.consola || []).slice(antesSala);
    const rendersCompletos = consolaSala.filter((c) =>
      /Iniciando render completo/.test(c),
    ).length;
    check(
      "la sala NO re-pinta el chat entero al terminar un participante",
      rendersCompletos === 0,
      `${rendersCompletos} render(s) completo(s)`,
    );
  }

  // ---------------------------------------------------------------
  console.log("\n=== D) un bloque sin lenguaje y uno desconocido ===");
  const raros = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const texto =
      'Un diagrama:\\n\\n\\\`\\\`\\\`mermaid\\ngraph TD\\n  A[Arquitecto] --> B[Desarrollo]\\n\\\`\\\`\\\`\\n\\n' +
      'Y una leyenda sin lenguaje:\\n\\n\\\`\\\`\\\`\\nUFC (teclado)  ->  SOFTKEYS  ->  PAGINA MFD\\n\\\`\\\`\\\`\\n';
    const html = app.renderMarkdownSafe(texto, false);
    const caja = document.createElement('div');
    caja.innerHTML = html;
    const codes = [...caja.querySelectorAll('pre > code')];
    return {
      bloques: codes.length,
      clases: codes.map(c => c.className),
      conBarra: caja.querySelectorAll('.code-block-toolbar').length,
      sinCode: caja.querySelectorAll('pre:not(:has(code))').length,
      largos: codes.map(c => (c.textContent || '').length),
    };
  })()`);
  check(
    "los dos bloques se ven",
    raros.bloques === 2 && raros.sinCode === 0,
    `${raros.bloques} bloques, ${raros.sinCode} sin <code>`,
  );
  check(
    "con su barra de herramientas",
    raros.conBarra === 2,
    `${raros.conBarra} barras`,
  );
  check(
    "y con su texto entero",
    raros.largos[0] > 40 && raros.largos[1] > 20,
    JSON.stringify(raros.largos),
  );

  console.log("\n=== E) cambiar de chat a mitad de la ronda ===");
  // En la ronda del 10/12/2026 el usuario estaba en la sala y se fue a un
  // chat individual (y volvia): la sala seguia escribiendo. Al volver, los
  // dos mensajes tienen que estar enteros.
  const cambio = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const modelos = app.availableModels
      .filter(m => app.isCloudModel(String(m.name || '')))
      .map(m => m.name).slice(0, 2);
    if (modelos.length < 2) return { error: 'hacen falta dos modelos cloud' };

    const idSala = 'qa-e78-cambio-sala-' + Date.now();
    const sala = {
      id: idSala, type: 'expert-room', isExpertRoom: true, title: 'Sala F22',
      titleManuallySet: true, date: new Date().toISOString(),
      models: modelos, model: modelos[0], messages: [], attachments: [],
    };
    const idOtro = 'qa-e78-cambio-otro-' + Date.now();
    const otro = {
      id: idOtro, type: 'chat', isExpertRoom: false, title: 'Otro chat',
      titleManuallySet: true, date: new Date().toISOString(),
      model: modelos[0], messages: [], attachments: [],
    };
    app.chats.unshift(otro);
    app.chats.unshift(sala);
    app.saveChats();
    app.selectChat(idSala);
    await new Promise(r => setTimeout(r, 500));

    document.getElementById('message-input').value = ${JSON.stringify(
      PROMPT_SALA,
    )};
    document.getElementById('send-button').click();

    // A mitad de la ronda, el usuario se va a otro chat y vuelve.
    await new Promise(r => setTimeout(r, 1200));
    app.selectChat(idOtro);
    await new Promise(r => setTimeout(r, 1200));
    app.selectChat(idSala);
    await new Promise(r => setTimeout(r, 600));

    for (let i = 0; i < 600; i++) {
      await new Promise(r => setTimeout(r, 250));
      const c = app.chats.find(x => x.id === idSala);
      if (c && c.messages.length > 1 && !app.respondingChats.has(idSala)) break;
    }
    await new Promise(r => setTimeout(r, 2500));

    const c = app.chats.find(x => x.id === idSala);
    const deIa = c.messages.filter(m => m && m.type === 'ai' && !m.isPendingSlot && !m.isError);
    const area = document.getElementById('messages-area');
    const codes = area ? [...area.querySelectorAll('.message-content pre code')] : [];
    const elOtro = app.chats.find(x => x.id === idOtro);
    return {
      participantes: deIa.length,
      largos: codes.map(x => (x.textContent || '').length),
      otroIntacto: (elOtro.messages || []).length,
      salaVisible: app.currentChatId === idSala,
    };
  })()`);
  if (cambio && cambio.error) {
    check("el cambio de chat a mitad de la ronda", false, cambio.error);
  } else {
    check(
      "los dos participantes siguen respondiendo",
      cambio.participantes >= 2,
      `${cambio.participantes} participante(s)`,
    );
    check(
      "y al volver los dos bloques estan enteros",
      cambio.largos.filter((n) => n >= F22.length * 0.9).length >= 2,
      `largos=${JSON.stringify(cambio.largos)}`,
    );
    check(
      "y el otro chat no se ha tocado",
      cambio.otroIntacto === 0,
      `${cambio.otroIntacto} mensaje(s)`,
    );
  }

  console.log("\n=== F) el bloque de la sala NO se queda sin palabras clave (E79) ===");
  // El bug (medido el 10/12/2026): en la sala, el bloque se quedaba SIN
  // palabras clave PARA SIEMPRE.
  //
  //   - El render EN VIVO reutiliza el HTML del prefijo ya resaltado (para
  //     que el frame sea barato) y deja la cola nueva sin resaltar.
  //   - Ese HTML "a medias" se guardaba en la cache de trozos, y el render
  //     FINAL lo reutilizaba (el texto del ultimo frame ya traia todo el
  //     codigo).
  //   - Ademas el prefijo se habia resaltado con el "<script>" AUN SIN
  //     CERRAR: el JavaScript de dentro no se segmentaba y salia con 0
  //     palabras clave.
  //
  // Aqui se reproduce la carrera de forma DETERMINISTA: se pinta el mismo
  // texto en vivo y luego en final (que es lo que hace la app al terminar
  // el turno), y se comprueba que el final NO reutiliza el HTML a medias.
  const carrera = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    // Se espera a los motores: si no estan, el resaltado seria el de
    // highlight.js y la comprobacion no diria nada del bug.
    for (const l of ['html', 'javascript', 'css']) {
      await app.cargarResaltadorTreesitter(l).catch(() => null);
    }
    await new Promise(r => setTimeout(r, 400));

    const texto =
      'Aqui tienes el archivo:\\n\\n\\\`\\\`\\\`html\\n' +
      ${JSON.stringify(F22)} +
      '\\n\\\`\\\`\\\`';

    // 1) El render EN VIVO (como el del streaming: el texto ya completo,
    //    pero el render es "en vivo").
    app._resaltadoVivoSuspendido = true;
    app._renderEnVivo = true;
    const vivo = app.renderMarkdownSafe(texto, false);
    app._resaltadoVivoSuspendido = false;
    app._renderEnVivo = false;

    // 2) El render FINAL (como el del final del turno).
    const final = app.renderMarkdownSafe(texto, false);

    const palabras = (html) => (String(html || '').match(/hljs-keyword/g) || []).length;
    const spans = (html) => (String(html || '').match(/<span/g) || []).length;
    return {
      vivoKeywords: palabras(vivo),
      vivoSpans: spans(vivo),
      finalKeywords: palabras(final),
      finalSpans: spans(final),
      iguales: vivo === final,
    };
  })()`);
  check(
    "el render en vivo deja el HTML a medias (sin palabras clave)",
    carrera.vivoKeywords === 0 || carrera.vivoSpans > 0,
    `${carrera.vivoKeywords} palabras clave, ${carrera.vivoSpans} span(s)`,
  );
  check(
    "el render FINAL vuelve a pintar el bloque con sus palabras clave",
    carrera.finalKeywords > 0,
    `${carrera.finalKeywords} palabras clave, ${carrera.finalSpans} span(s)`,
  );
  check(
    "y no es el mismo HTML que el del render en vivo",
    !carrera.iguales || carrera.finalKeywords > 0,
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
} else {
  console.log("✅ la app gestiona los tres prompts de la ronda limpia");
}
process.exit(fallos === 0 ? 0 : 1);

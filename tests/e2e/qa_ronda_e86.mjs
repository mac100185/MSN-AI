/**
 * E86: el MULTIMEDIA y las HERRAMIENTAS en el navegador de verdad.
 *
 * QUE COMPRUEBA ESTA PRUEBA:
 *
 *   A. Que una IMAGEN que entrega el modelo se PINTE en el chat (no se
 *      pierda). Antes esto no era posible: la API de Ollama entrega las
 *      imagenes generadas en el campo "images" (base64 puro) y la app las
 *      ignoraba; ademas DOMPurify quitaba las etiquetas "img" del HTML.
 *
 *   B. Que una llamada a una HERRAMIENTA se vea (y no se pierda).
 *
 *   C. Que el CICLO DE HERRAMIENTAS funcione: el modelo pide una
 *      herramienta, la app la ejecuta y le devuelve el resultado con un
 *      turno "tool", y el modelo da la respuesta final.
 *
 *   D. Que en la SALA DE EXPERTOS pase lo mismo.
 *
 * El doble del fetch responde como un modelo de verdad: primero pide la
 * herramienta (con "tool_calls") y, en la segunda peticion (la que lleva el
 * resultado), responde con el texto final.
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

// Un PNG de 1x1 (el minimo valido).
const PNG_1x1 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PzWvWQAAAABJRU5ErkJggg==";

const chrome = launchChrome();
if (!chrome) {
  console.log("⚠️  No se encontro Chrome: la prueba se salta.");
  process.exit(0);
}

// El doble del fetch: el modelo primero PIDE una herramienta y luego
// responde. Ademas entrega una imagen.
const DOBLE = `
(() => {
  if (window.__dobleE86) return;
  window.__dobleE86 = true;
  const original = window.fetch;
  window.__peticionesE86 = [];
  window.fetch = async function (input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    if (!url.includes('/api/chat') && !url.includes('/api/generate')) {
      return original.apply(this, arguments);
    }
    let body = {};
    try { body = init && init.body ? JSON.parse(init.body) : {}; } catch (e) {}
    const esChat = url.includes('/api/chat');
    const mensajes = body.messages || [];
    window.__peticionesE86.push({
      url,
      modelo: body.model || '',
      herramientas: Array.isArray(body.tools) ? body.tools.length : 0,
      nombresHerramientas: Array.isArray(body.tools)
        ? body.tools.map((t) => t.function && t.function.name)
        : [],
      turnos: mensajes.map((m) => ({
        role: m.role,
        content: String(m.content || '').slice(0, 80),
        tool_name: m.tool_name || '',
        tool_call_id: m.tool_call_id || '',
        tool_calls: Array.isArray(m.tool_calls) ? m.tool_calls.length : 0,
      })),
    });
    // El modelo ya recibio el resultado de la herramienta?
    const hayResultado = mensajes.some(
      (m) => m.role === 'tool' && m.tool_name === 'hora_actual'
    );
    const texto = hayResultado
      ? 'La hora actual es las 10:30 de la manana. Ya lo he consultado.'
      : 'Voy a consultar la hora.';
    const trozos = [];
    const partes = Math.max(1, Math.ceil(texto.length / 12));
    for (let i = 0; i < texto.length; i += partes) trozos.push(texto.slice(i, i + partes));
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
        // La respuesta final: con la llamada a la herramienta y la imagen.
        const fin = esChat
          ? JSON.stringify({
              model: body.model,
              message: {
                content: '',
                tool_calls: hayResultado ? [] : [
                  { id: 'call_hora_1', function: { name: 'hora_actual', arguments: {} } },
                ],
                images: hayResultado ? [] : ['${PNG_1x1}'],
              },
              done: true,
              done_reason: 'stop',
            }) + '\\n'
          : JSON.stringify({
              model: body.model,
              response: '',
              images: hayResultado ? [] : ['${PNG_1x1}'],
              done: true,
              done_reason: 'stop',
            }) + '\\n';
        controller.enqueue(en.encode(fin));
        controller.close();
      },
    });
    return new Response(stream, { status: 200, headers: { 'Content-Type': 'application/x-ndjson' } });
  };
})();
`;

try {
  const cdp = await connect(await findTarget());
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: DOBLE });
  await cdp.send("Page.navigate", { url: APP_URL });
  await waitForAppReady(cdp);
  await sleep(900);

  // ---------------------------------------------------------------
  console.log("\n=== A) el chat individual: la imagen y la herramienta ===");

  const r = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    // El modelo declara que admite herramientas (lo publica /api/show).
    app.modelCapabilities = {};
    app.modelCapabilities['modelo-prueba-e86'] = ['completion', 'tools', 'vision'];
    app.settings.toolsEnabled = true;
    app.settings.customTools = '';
    const id = 'qa-e86-ind-' + Date.now();
    const chat = {
      id, type: 'chat', isExpertRoom: false, title: 'E86 individual',
      titleManuallySet: true, date: new Date().toISOString(),
      model: 'modelo-prueba-e86',
      messages: [], attachments: [],
    };
    app.chats.unshift(chat);
    app.saveChats();
    app.selectChat(id);
    await new Promise(r => setTimeout(r, 400));
    window.__peticionesE86 = [];
    const input = document.getElementById('message-input');
    input.value = 'Que hora es?';
    document.getElementById('send-button').click();
    for (let i = 0; i < 400; i++) {
      await new Promise(r => setTimeout(r, 250));
      if (!app.respondingChats.has(id)) break;
    }
    await new Promise(r => setTimeout(r, 2500));
    const area = document.getElementById('messages-area');
    const imgs = area ? [...area.querySelectorAll('.message-media img')] : [];
    const tools = area ? [...area.querySelectorAll('.message-toolcalls')] : [];
    return {
      peticiones: window.__peticionesE86,
      imagenes: imgs.length,
      srcImagen: imgs.length ? String(imgs[0].getAttribute('src') || '').slice(0, 30) : '',
      bloquesHerramientas: tools.length,
      textoHerramientas: tools.length ? String(tools[0].textContent || '').slice(0, 60) : '',
      textoChat: area ? String(area.textContent || '').slice(0, 400) : '',
      errorEnChat: area ? /error|no se pudo obtener/i.test(String(area.textContent || '')) : false,
    };
  })()`);

  const primera = r.peticiones[0] || {};
  check(
    "el turno con herramientas va por /api/chat (no /api/generate)",
    String(primera.url || "").includes("/api/chat"),
    String(primera.url || ""),
  );
  check(
    "se declaran las herramientas al modelo",
    (primera.herramientas || 0) > 0,
    `${primera.herramientas || 0} herramientas`,
  );
  check(
    "las herramientas declaradas son las de la app",
    (primera.nombresHerramientas || []).includes("hora_actual"),
    (primera.nombresHerramientas || []).join(","),
  );

  check(
    "la imagen que entrega el modelo SE PINTA",
    r.imagenes >= 1,
    `${r.imagenes} imagenes`,
  );
  check(
    "la imagen pintada es la que entrego el modelo",
    String(r.srcImagen || "").startsWith("data:image/png"),
    r.srcImagen,
  );

  check(
    "la llamada a la herramienta SE VE",
    r.bloquesHerramientas >= 1,
    `${r.bloquesHerramientas} bloques`,
  );
  check(
    "el bloque de herramientas explica que se pidio una",
    String(r.textoHerramientas || "").includes("herramienta"),
    r.textoHerramientas,
  );
  check(
    "el bloque de herramientas muestra el RESULTADO (lo que hizo la app)",
    String(r.textoHerramientas || "").includes("iso"),
    r.textoHerramientas,
  );

  check(
    "la respuesta final llega tras el resultado de la herramienta",
    String(r.textoChat || "").includes("10:30"),
    String(r.textoChat || "").slice(0, 120),
  );
  check(
    "el chat NO muestra un error",
    r.errorEnChat === false,
  );

  // El ciclo: la segunda peticion lleva el turno "tool" con el resultado.
  const conTool = (r.peticiones || []).find((p) =>
    (p.turnos || []).some((t) => t.role === "tool"),
  );
  check(
    "la app devuelve el resultado de la herramienta al modelo (role tool)",
    !!conTool,
    conTool ? "2a peticion" : "no hay 2a peticion",
  );
  if (conTool) {
    const turnoTool = conTool.turnos.find((t) => t.role === "tool");
    check(
      "el turno de la herramienta lleva su nombre",
      turnoTool.tool_name === "hora_actual",
      turnoTool.tool_name,
    );
    check(
      "el turno de la herramienta lleva el id de la llamada",
      String(turnoTool.tool_call_id || "").includes("call_hora_1"),
      turnoTool.tool_call_id,
    );
  }

  // ---------------------------------------------------------------
  console.log("\n=== B) la sala de expertos: la imagen y la herramienta ===");

  const r2 = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    app.modelCapabilities['modelo-sala-e86'] = ['completion', 'tools', 'vision'];
    const id = 'qa-e86-sala-' + Date.now();
    const chat = {
      id, type: 'chat', isExpertRoom: true, title: 'E86 sala',
      titleManuallySet: true, date: new Date().toISOString(),
      models: ['modelo-sala-e86'], model: 'modelo-sala-e86',
      messages: [], attachments: [],
    };
    app.chats.unshift(chat);
    app.saveChats();
    app.selectChat(id);
    await new Promise(r => setTimeout(r, 400));
    window.__peticionesE86 = [];
    const input = document.getElementById('message-input');
    input.value = 'Que hora es?';
    document.getElementById('send-button').click();
    for (let i = 0; i < 600; i++) {
      await new Promise(r => setTimeout(r, 250));
      if (!app.respondingChats.has(id)) break;
    }
    await new Promise(r => setTimeout(r, 3000));
    const area = document.getElementById('messages-area');
    const imgs = area ? [...area.querySelectorAll('.message-media img')] : [];
    const tools = area ? [...area.querySelectorAll('.message-toolcalls')] : [];
    return {
      peticiones: window.__peticionesE86,
      imagenes: imgs.length,
      bloquesHerramientas: tools.length,
      textoChat: area ? String(area.textContent || '').slice(0, 400) : '',
      errorEnChat: area ? /no se pudo obtener|error de servidor/i.test(String(area.textContent || '')) : false,
    };
  })()`);

  const pSala = r2.peticiones[0] || {};
  check(
    "la sala declara las herramientas al modelo",
    (pSala.herramientas || 0) > 0,
    `${pSala.herramientas || 0} herramientas`,
  );
  check(
    "la sala PIDE la herramienta y la ejecuta",
    (r2.peticiones || []).some((p) =>
      (p.turnos || []).some((t) => t.role === "tool"),
    ),
    `${(r2.peticiones || []).length} peticiones`,
  );
  check(
    "la imagen de la sala SE PINTA",
    r2.imagenes >= 1,
    `${r2.imagenes} imagenes`,
  );
  check(
    "la llamada a la herramienta de la sala SE VE",
    r2.bloquesHerramientas >= 1,
    `${r2.bloquesHerramientas} bloques`,
  );
  check(
    "la respuesta final de la sala llega",
    String(r2.textoChat || "").includes("10:30"),
    String(r2.textoChat || "").slice(0, 120),
  );
  check("la sala NO muestra un error", r2.errorEnChat === false);

  // ---------------------------------------------------------------
  console.log("\n=== C) sin herramientas, el chat NO se enterea ===");

  const r3 = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    app.settings.toolsEnabled = false;
    const id = 'qa-e86-sin-' + Date.now();
    const chat = {
      id, type: 'chat', isExpertRoom: false, title: 'E86 sin herramientas',
      titleManuallySet: true, date: new Date().toISOString(),
      model: 'modelo-prueba-e86',
      messages: [], attachments: [],
    };
    app.chats.unshift(chat);
    app.saveChats();
    app.selectChat(id);
    await new Promise(r => setTimeout(r, 400));
    window.__peticionesE86 = [];
    const input = document.getElementById('message-input');
    input.value = 'Hola';
    document.getElementById('send-button').click();
    for (let i = 0; i < 400; i++) {
      await new Promise(r => setTimeout(r, 250));
      if (!app.respondingChats.has(id)) break;
    }
    await new Promise(r => setTimeout(r, 1500));
    const area = document.getElementById('messages-area');
    return {
      peticiones: window.__peticionesE86,
      imagenes: area ? area.querySelectorAll('.message-media img').length : 0,
      textoChat: area ? String(area.textContent || '').slice(0, 200) : '',
    };
  })()`);

  check(
    "sin herramientas, el chat va por /api/generate (como siempre)",
    String((r3.peticiones[0] || {}).url || "").includes("/api/generate"),
    String((r3.peticiones[0] || {}).url || ""),
  );
  check(
    "sin herramientas, no se declara ninguna",
    ((r3.peticiones[0] || {}).herramientas || 0) === 0,
  );
  check(
    "sin herramientas, la respuesta llega igualmente",
    String(r3.textoChat || "").includes("hora"),
    String(r3.textoChat || "").slice(0, 80),
  );
} catch (e) {
  console.log(`  ❌ la prueba reventó: ${e && e.message ? e.message : e}`);
  fallos++;
  detalle.push("la prueba reventó");
}

console.log("");
if (fallos) {
  console.log(`FALLOS (${fallos}): ${detalle.join(" | ")}`);
  process.exit(1);
}
console.log("E86: todo correcto.");
process.exit(0);

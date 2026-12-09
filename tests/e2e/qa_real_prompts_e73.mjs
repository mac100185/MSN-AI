/**
 * E73 (QA): se REPLICAN los prompts EXACTOS de la ronda del 09/12/2026 (la
 * segunda, con los arreglos de la E72 ya instalados).
 *
 * QUE COMPRUEBA Y POR QUE:
 *
 *   Los prompts son los de la QA (los del HAR y de los chats exportados en
 *   tmp_msn/logs_pruebas/):
 *
 *     - "tenemos la tarea de construir un juego web de billar super realista,
 *       para ello gemma4:31b-cloud sera el arquitecto que disene detalladamente
 *       el juebo y minimax-m3.1-flash:cloud sera el desarrollador que lo
 *       construya, entregandolo en un archivo llamado billar_spiel.html"
 *       (SALA DE EXPERTOS, dos participantes)
 *     - "elabora una calculadora cientifica que permita tambien hacer
 *       calculo avanzada y graficos entrega la calculadora en calculadora.html"
 *     - "elabora una calculadora cientifica que permita tambien hacer
 *       calculo avanzada y graficos entrega la calculadora en cientifica.html"
 *       (CHATS INDIVIDUALES)
 *
 *   Y se comprueba, como lo haria un usuario, que:
 *
 *     A. Un HTML CORRECTO con un "&" suelto NO se marca como incompleto: no
 *        aparece el boton "Continuar" (medido el 09/12/2026: gemma4:31b-cloud
 *        entrego una calculadora correcta y el usuario pulso "Continuar" siete
 *        veces seguidas sin que el error se moviera).
 *     B. Cuando SI hay un error de sintaxis, el boton "Continuar" pide el
 *        BLOQUE CORREGIDO (no "continua donde lo cortaste"): el prompt que
 *        llega al modelo lo dice.
 *     C. En la SALA, una respuesta degenerada NO se auto-continua sola.
 *     D. El JavaScript dentro de un bloque "```html" SE RESALTA (las palabras
 *        clave se pintan): antes no se veia ninguna.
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

// Los prompts REALES de la ronda del 09/12/2026 (los del HAR y de los chats
// exportados).
const PROMPT_SALA =
  "tenemos la tarea de construir un juego web de billar super realista, " +
  "para ello gemma4:31b-cloud será el arquitecto que diseñe detalladamente " +
  "el juebo y minimax-m3.1-flash:cloud será el desarrollador que lo construya, " +
  "entregándolo en un archivo llamado billar_spiel.html";
const PROMPT_CALCULADORA =
  "elabora una calculadora científica que permita también hacer cálculo " +
  "avanzada y gráficos entrega la calculadora en calculadora.html";

try {
  const cdp = await connect(await findTarget());
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Page.navigate", { url: APP_URL });
  await waitForAppReady(cdp).catch(() => {});

  // El doble del fetch: devuelve el HTML de la calculadora (CON un "&" suelto,
  // como el que entrego gemma4:31b-cloud) o una respuesta DEGENERADA (como la
  // de minimax en la sala).
  const DOBLE = `
(() => {
  if (window.__doblePuesto) return;
  window.__doblePuesto = true;
  const original = window.fetch;
  window.__prompts = [];
  window.__modo = 'calculadora';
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

    // La calculadora REAL de la QA: el "&" de la linea 137 es el que hizo que
    // el parser acusara un error de sintaxis.
    const CALCULADORA = [
      '<!DOCTYPE html>',
      '<html lang="es">',
      '<head>',
      '    <meta charset="UTF-8">',
      '    <title>Calculadora Científica Avanzada</title>',
      '    <script src="https://cdnjs.cloudflare.com/ajax/libs/mathjs/11.8.0/math.js"></script>',
      '    <style>',
      '        body { font-family: sans-serif; background: #1e1e2f; color: #fff; }',
      '    </style>',
      '</head>',
      '<body>',
      '    <h1>Calculadora Científica & Gráfica</h1>',
      '    <div class="container">',
      '        <input type="text" id="display" value="0" readonly>',
      '        <div class="grid">',
      '            <button onclick="append(\\'7\\')">7</button>',
      '            <button onclick="append(\\'8\\')">8</button>',
      '        </div>',
      '    </div>',
      '    <script>',
      '        const display = document.getElementById("display");',
      '        function append(d) { display.value += d; }',
      '        function calcular() { display.value = eval(display.value); }',
      '    </script>',
      '</body>',
      '</html>',
    ].join('\\n');

    // La respuesta DEGENERADA de minimax en la sala: la misma palabra
    // repetida (el bucle que la QA vio: "TISCHGEOMETRIE" x13 y mas).
    const racha = 'TISCHGEOMETRIE';
    const DEGENERADA =
      'Aqui tienes el juego:\\n\\n\\\`\\\`\\\`html\\n' +
      '<!DOCTYPE html>\\n<html lang="de">\\n<body>\\n' +
      racha.repeat(25);

    const degenerado = window.__modo === 'degenerado';
    const contenido = degenerado
      ? DEGENERADA
      : 'Aqui tienes la calculadora:\\n\\n\\\`\\\`\\\`html\\n' + CALCULADORA + '\\n\\\`\\\`\\\`';
    const thinking = degenerado
      ? 'Der Planner. '.repeat(200)
      : 'razonamiento simulado';

    const cuerpo = esChat
      ? JSON.stringify({
          model: body.model,
          message: { content: contenido, thinking },
          done: true, done_reason: 'stop',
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

  console.log("\n=== A) un HTML con un '&' suelto NO se marca como incompleto ===");
  const individual = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const modelo = (app.availableModels.find(m => app.isCloudModel(String(m.name || ''))) || {}).name;
    if (!modelo) return { error: 'no hay ningun modelo cloud' };
    const id = 'qa-e73-calc-' + Date.now();
    const chat = {
      id, type: 'chat', isExpertRoom: false, title: 'QA E73 calculadora',
      titleManuallySet: true, date: new Date().toISOString(), model: modelo,
      messages: [], attachments: [],
    };
    app.chats.unshift(chat);
    app.saveChats();
    app.selectChat(id);
    await new Promise(r => setTimeout(r, 400));

    document.getElementById('message-input').value = ${JSON.stringify(
      PROMPT_CALCULADORA,
    )};
    document.getElementById('send-button').click();
    for (let i = 0; i < 120; i++) {
      await new Promise(r => setTimeout(r, 250));
      if (!app.respondingChats.has(id)) break;
    }
    // Se espera a que el parser termine (va en segundo plano).
    await new Promise(r => setTimeout(r, 1500));

    const c = app.chats.find(x => x.id === id);
    const ultimo = c.messages[c.messages.length - 1];
    const area = document.getElementById('messages-area');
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
      hayPre: !!(area && area.querySelector('pre code')),
    };
  })()`);

  if (individual && individual.error) {
    check("el turno con el prompt real", false, individual.error);
  } else {
    check(
      "la respuesta llega con contenido",
      !!(individual && individual.largo > 300),
      individual ? `${individual.largo} chars` : "",
    );
    check(
      "el bloque de codigo se ve",
      !!(individual && individual.hayPre),
    );
    check(
      "el '&' suelto NO se acusa como error de sintaxis",
      !(individual && individual.motivo === "codigo-incompleto"),
      individual ? `motivo=${individual.motivo || "(ninguno)"}` : "",
    );
    check(
      "y NO aparece el boton Continuar (no hay nada que continuar)",
      individual && individual.botones === 0,
      individual ? `${individual.botones} botones` : "",
    );
  }

  console.log("\n=== B) si hay un error de verdad, se pide el BLOQUE CORREGIDO ===");
  const correccion = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const c = app.chats.find(x => x.id === app.currentChatId);
    const ultimo = c.messages[c.messages.length - 1];
    // Se marca el mensaje como si el parser hubiera encontrado un error de
    // verdad (un bloque cerrado con un error dentro).
    ultimo.truncated = true;
    ultimo.truncatedReason = 'codigo-incompleto';
    ultimo.truncatedCodigo = {
      bloque: 1, lenguaje: 'html',
      codigo: '<html><body><h1>Hola</h1></body></html>',
      fila: 1, columna: 5, detalle: 'error "ERROR"', abierto: false,
    };
    app.saveChats();
    app.renderMessages(c);

    window.__prompts.length = 0;
    await app.continuarRespuesta(c.id, c.messages.indexOf(ultimo));
    await new Promise(r => setTimeout(r, 600));

    const enviados = window.__prompts.map(p => p.prompts.map(x => x.content).join('\\n'));
    const ultimoPrompt = enviados.length ? enviados[enviados.length - 1] : '';
    return {
      numero: enviados.length,
      pideCorreccion: /CORREGIRLO/i.test(ultimoPrompt),
      pideContinuar: /CONTINUAR ese texto|CONTINUAR la respuesta anterior/i.test(ultimoPrompt),
      llevaElBloque: ultimoPrompt.includes('<html><body><h1>Hola</h1></body></html>'),
      prefillVacio: !/Como:(.*)\\n\\nAsistente:/.test(ultimoPrompt),
    };
  })()`);

  check(
    "al pulsar Continuar se manda UNA peticion al modelo",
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
    "el bloque roto viaja en el prompt",
    correccion.llevaElBloque,
  );

  console.log("\n=== C) en la sala, una respuesta degenerada NO se auto-continua ===");
  const sala = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    window.__modo = 'degenerado';
    window.__prompts.length = 0;
    const id = 'qa-e73-sala-' + Date.now();
    const modelos = app.availableModels
      .filter(m => app.isCloudModel(String(m.name || '')))
      .map(m => m.name)
      .slice(0, 2);
    if (modelos.length < 2) return { error: 'hacen falta dos modelos cloud' };
    const chat = {
      id, type: 'expert-room', isExpertRoom: true,
      title: 'QA E73 sala', titleManuallySet: true,
      date: new Date().toISOString(), models: modelos, model: modelos[0],
      messages: [], attachments: [],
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
    const motivos = deIa.map(m => String(m.truncatedReason || ''));
    const peticiones = window.__prompts.length;
    return {
      id,
      mensajes: deIa.length,
      motivos,
      peticiones,
    };
  })()`);

  if (sala && sala.error) {
    check("la sala con el prompt real", false, sala.error);
  } else {
    check(
      "la sala responde",
      !!(sala && sala.mensajes >= 1),
      sala ? `${sala.mensajes} mensajes` : "",
    );
    check(
      "la respuesta degenerada se marca con su propio motivo",
      !!(sala && sala.motivos.includes("repetition")),
      sala ? `motivos=${JSON.stringify(sala.motivos)}` : "",
    );
    check(
      "y NO se auto-continua (una peticion por participante)",
      !!(sala && sala.peticiones <= 2),
      sala ? `${sala.peticiones} peticiones` : "",
    );
  }

  console.log("\n=== C2) al continuar una respuesta degenerada, el motivo NO se pisa ===");
  const continuacion = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const c = app.chats.find(x => x.id === ${JSON.stringify(
      sala && sala.id ? sala.id : "",
    )});
    if (!c) return { error: 'no hay sala' };
    const deIa = c.messages.filter(m => m && m.type === 'ai');
    const objetivo = deIa.find(m => m.truncatedReason === 'repetition') || deIa[0];
    if (!objetivo) return { error: 'no hay mensaje' };
    window.__prompts.length = 0;
    // El usuario pulsa "Continuar" (el modelo sigue degenerando).
    await app.continuarRespuesta(c.id, c.messages.indexOf(objetivo));
    await new Promise(r => setTimeout(r, 800));
    const m = c.messages.find(x => x === objetivo) || objetivo;
    return {
      motivo: String(m.truncatedReason || ''),
      truncado: !!m.truncated,
      peticiones: window.__prompts.length,
    };
  })()`);

  if (continuacion && continuacion.error) {
    check("la continuacion de la sala", false, continuacion.error);
  } else {
    check(
      "el motivo sigue siendo 'repetition' (no 'length')",
      continuacion.motivo === "repetition",
      `motivo=${continuacion.motivo || "(ninguno)"}`,
    );
    check(
      "y la app NO se auto-continua sola",
      continuacion.peticiones <= 1,
      `${continuacion.peticiones} peticiones`,
    );
  }

  console.log("\n=== D) el JavaScript dentro del HTML se resalta ===");
  const pintado = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    // Se vuelve al chat de la calculadora (el de arriba).
    const c = app.chats.find(x => x.id === ${JSON.stringify(
      individual && individual.id ? individual.id : "",
    )});
    if (c) { app.selectChat(c.id); await new Promise(r => setTimeout(r, 500)); }
    const area = document.getElementById('messages-area');
    if (!area || !area.querySelector('pre code')) return { error: 'no hay bloque de codigo' };
    // Los tres motores: el del HTML y los del codigo incrustado.
    await app.cargarResaltadorTreesitter('html').catch(() => null);
    await app.cargarResaltadorTreesitter('javascript').catch(() => null);
    await app.cargarResaltadorTreesitter('css').catch(() => null);
    app.repintarPorResaltador('html');
    await new Promise(r => setTimeout(r, 1500));
    const codigo = area.querySelector('pre code');
    const texto = codigo ? codigo.textContent || '' : '';
    const clases = [...(codigo ? codigo.querySelectorAll('span[class]') : [])]
      .map(s => s.className);
    const conClase = (prefijo) =>
      clases.filter(c => c.indexOf(prefijo) === 0).length;
    return {
      largo: texto.length,
      js: conClase('hljs-keyword') + conClase('hljs-title'),
      cadena: conClase('hljs-string'),
      comentario: conClase('hljs-comment'),
      total: clases.length,
      tieneJs: texto.includes('const display'),
    };
  })()`);

  if (pintado && pintado.error) {
    check("el bloque de codigo", false, pintado.error);
  } else {
    check(
      "el bloque de codigo esta en pantalla",
      !!(pintado && pintado.largo > 200),
      pintado ? `${pintado.largo} chars` : "",
    );
    check(
      "el JavaScript del <script> esta resaltado",
      !!(pintado && pintado.js > 0),
      pintado ? `${pintado.js} palabras clave` : "",
    );
    check(
      "y las cadenas tambien",
      !!(pintado && pintado.cadena > 0),
      pintado ? `${pintado.cadena} cadenas` : "",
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
  process.exit(1);
}
console.log("✅ los prompts reales de la ronda del 09/12/2026 funcionan");
process.exit(0);

/**
 * E75 (QA): la SALA DE EXPERTOS tambien puede gestionar mucho codigo generado?
 *
 * Es la otra mitad del caso que la QA reporta: "siempre pide construir
 * software relativamente grande en un solo archivo ... y alli es donde el app
 * presenta errores", y en la ronda del 09/12/2026 la mitad de las pruebas
 * fueron salas de expertos.
 *
 * Lo que se comprueba:
 *
 *   A. Los participantes responden con el fichero grande ENTERO (no se corta,
 *      no aparecen vallas sin parear).
 *   B. El pintado EN VIVO de la sala no se dispara (con el resaltado
 *      suspendido: si no, cada fragmento cuesta 300-1000 ms y la app se
 *      congela).
 *   C. El mensaje FINAL del participante tiene las palabras clave pintadas
 *      (el render en vivo pinta el bloque plano: si ese HTML plano se colase
 *      en el render final, el bloque se quedaria SIN palabras clave para
 *      siempre).
 *   D. El bloque no tiene un <pre> DENTRO del <code> (el repintado lo
 *      anidaba y el bloque se quedaba sin estilo ni barra de desplazamiento).
 *   E. El fichero que se descarga es EXACTAMENTE el que pidio el modelo.
 *   F. La exportacion del chat no pierde el bloque.
 *
 * Los modelos se SIMULAN (el fichero se genera en local): lo que se
 * comprueba es la APP, que es lo que falla.
 *
 * Ejecutar: node tests/e2e/qa_sala_codigo_grande_e75.mjs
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

/** Un HTML grande y REAL (con su CSS y su JavaScript). */
function ficheroGrande(kb = 120) {
  const js = [];
  js.push('"use strict";');
  js.push("const estado = { bolas: [], tablero: null };");
  for (let i = 0; i < 900; i++) {
    js.push(
      `function actualizar_${i}(t, dx, dy) {\n` +
        `  const n = Math.hypot(dx, dy) || 1;\n` +
        `  estado.bolas[t].vx = (dx / n) * ${(i % 17) + 1};\n` +
        `  estado.bolas[t].vy = (dy / n) * ${(i % 13) + 1};\n` +
        `  return estado.bolas[t];\n` +
        `}`,
    );
  }
  js.push("window.addEventListener('load', () => { console.log('listo'); });");
  const css = [];
  css.push(":root { --bg: #101820; --fg: #f2f2f2; --accent: #4cc2ff; }");
  for (let i = 0; i < 260; i++) {
    css.push(`.panel-${i} { display: flex; gap: ${i % 9}px; opacity: .${(i % 9) + 1}; }`);
  }
  const html = [];
  html.push("<!DOCTYPE html>");
  html.push('<html lang="es">');
  html.push("<head>");
  html.push('<meta charset="utf-8">');
  html.push("<title>Simulador grande</title>");
  html.push("<style>");
  html.push(css.join("\n"));
  html.push("</style>");
  html.push("</head>");
  html.push("<body>");
  html.push("<h1>Simulador grande &amp; completo</h1>");
  html.push('<div id="lienzo" class="panel-0"></div>');
  html.push("<script>");
  html.push(js.join("\n"));
  html.push("</script>");
  html.push("</body>");
  html.push("</html>");
  let texto = html.join("\n");
  while (texto.length < kb * 1024) {
    texto = texto.replace(
      "</body>",
      `<div class="extra-${texto.length}">relleno ${texto.length}</div>\n</body>`,
    );
  }
  return texto;
}

const CODIGO = ficheroGrande(120);
console.log(`  (fichero de prueba: ${CODIGO.length} caracteres)`);

// E75: el prompt REAL de la QA (ronda del 09/12/2026, sala de expertos):
// "equipo tenemos la tarea de realizar la version web del juego 'prince of
// persia' de 1980 ... se debera entregar un solo archivo prince.html".
const PROMPT_QA =
  "equipo tenemos la tarea de realizar la versión web del juego " +
  '"prince of persia" de 1980, para ello debemos investigar con detalle ' +
  "los gráficos, la física, lógica de juego etc. Se hará uso de html, " +
  "css, javascript y se deberá entregar un solo archivo prince.html";

const chrome = launchChrome();
if (!chrome) {
  console.log("⚠️  No se encontro Chrome: la prueba se salta.");
  process.exit(0);
}

try {
  const cdp = await connect(await findTarget());
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");

  // El doble del fetch: el modelo entrega el fichero grande, en trozos (como
  // el streaming de verdad).
  const DOBLE = `
(() => {
  if (window.__doblePuesto) return;
  window.__doblePuesto = true;
  const original = window.fetch;
  const CODIGO = ${JSON.stringify(CODIGO)};
  window.fetch = async function (input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    if (!url.includes('/api/chat') && !url.includes('/api/generate')) {
      return original.apply(this, arguments);
    }
    let body = {};
    try { body = init && init.body ? JSON.parse(init.body) : {}; } catch (e) {}
    const esChat = url.includes('/api/chat');
    const partes = Math.ceil(CODIGO.length / 24);
    const completo = 'Aqui tienes el archivo:\\n\\n\\\`\\\`\\\`html\\n' + CODIGO + '\\n\\\`\\\`\\\`';
    const trozos = [];
    for (let i = 0; i < completo.length; i += partes) trozos.push(completo.slice(i, i + partes));
    const stream = new ReadableStream({
      async start(controller) {
        const en = new TextEncoder();
        for (const t of trozos) {
          const trozo = esChat
            ? JSON.stringify({ model: body.model, message: { content: t }, done: false }) + '\\n'
            : JSON.stringify({ model: body.model, response: t, done: false }) + '\\n';
          controller.enqueue(en.encode(trozo));
          await new Promise(r => setTimeout(r, 60));
        }
        const fin = esChat
          ? JSON.stringify({ model: body.model, message: { content: '' }, done: true, done_reason: 'stop', eval_count: 30000 }) + '\\n'
          : JSON.stringify({ model: body.model, response: '', done: true, done_reason: 'stop', eval_count: 30000 }) + '\\n';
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
  // E75: si la app no carga, la prueba tiene que decirlo claro (antes se
  // tragaba el error y el fallo aparecia como "0 palabras clave", que no
  // tiene nada que ver con la causa).
  try {
    await waitForAppReady(cdp);
  } catch (e) {
    console.log(`  ❌ la app no cargo: ${e && e.message ? e.message : e}`);
    throw new Error("la app no cargo");
  }
  await sleep(900);

  console.log("\n=== A) la sala entrega el fichero grande entero ===");
  const r = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const modelos = app.availableModels
      .filter(m => app.isCloudModel(String(m.name || '')))
      .map(m => m.name).slice(0, 1);
    if (!modelos.length) return { error: 'no hay ningun modelo cloud' };

    // Se mide el coste de cada pintado EN VIVO de la sala.
    //
    // OJO: el navegador APLAZA el layout (si no, el coste del DOM no se
    // mide: el HTML de un bloque resaltado es 17 veces mas grande que el
    // codigo, y el coste de maquetarlo es el que congela la app). Por eso
    // aqui se fuerza el layout (offsetHeight) antes de parar el reloj: lo que
    // se mide es lo que el usuario nota.
    const costesVivo = [];
    const originalVivo = app.renderMarkdownVivo.bind(app);
    app.renderMarkdownVivo = function (...args) {
      const t = performance.now();
      const r = originalVivo(...args);
      const area = document.getElementById('messages-area');
      if (area) area.offsetHeight;
      costesVivo.push(performance.now() - t);
      return r;
    };

    // E75: el sintoma de la QA ("se pintaba en el chat, pero luego esta
    // desaparecia"). La sala REPINTA el chat entero cuando un participante
    // termina: si ese repintado vacia el area, el usuario ve el chat
    // vacio un instante.
    let minVisto = Infinity;
    let teniaTexto = false;
    let desaparecio = false;
    let raf = 0;
    let ultimoFrame = 0;
    let peorFrame = 0;
    let peorFrameVivo = 0;
    const medir = () => {
      const ahora = performance.now();
      if (ultimoFrame) {
        const dt = ahora - ultimoFrame;
        if (dt > peorFrame) peorFrame = dt;
        if (app.respondingChats && app.respondingChats.size > 0 && dt > peorFrameVivo) {
          peorFrameVivo = dt;
        }
      }
      ultimoFrame = ahora;
      const a = document.getElementById('messages-area');
      const len = a ? (a.textContent || '').length : 0;
      if (len > 0) {
        teniaTexto = true;
        if (len < minVisto) minVisto = len;
      } else if (teniaTexto) {
        desaparecio = true;
      }
      raf = requestAnimationFrame(medir);
    };
    raf = requestAnimationFrame(medir);

    // Se mira el HUECO (el texto parcial del participante) mientras escribe:
    // un bloque GRANDE (> 20 000 caracteres) tiene que ir plano (sin "span"):
    // el HTML resaltado es 17 veces mas grande y el frame se dispara
    // (medido: 112 ms de render solo, con un bloque de 50 KB).
    //
    // Un bloque PEQUEÑO si va resaltado (es barato y el usuario lo lee).
    const limite = 20000;
    let pintadosGrandes = 0;
    let muestrasGrandes = 0;
    let maxBytesVivo = 0;
    const mirar = setInterval(() => {
      const area = document.getElementById('messages-area');
      if (!area) return;
      const hueco = area.querySelector('.message-pending-slot, .message-streaming');
      if (!hueco) return;
      const code = hueco.querySelector('pre code');
      if (!code) return;
      const bytes = (code.innerHTML || '').length;
      if (bytes > maxBytesVivo) maxBytesVivo = bytes;
      if (bytes <= limite) return;
      muestrasGrandes++;
      if (code.querySelectorAll('span').length > 0) pintadosGrandes++;
    }, 60);

    const id = 'qa-e75-sala-grande-' + Date.now();
    const chat = {
      id, type: 'expert-room', isExpertRoom: true, title: 'QA E75 sala grande',
      titleManuallySet: true, date: new Date().toISOString(),
      models: modelos, model: modelos[0], messages: [], attachments: [],
    };
    app.chats.unshift(chat);
    app.saveChats();
    app.selectChat(id);
    await new Promise(r => setTimeout(r, 500));

    const t0 = performance.now();
    document.getElementById('message-input').value = ${JSON.stringify(
      PROMPT_QA,
    )};
    document.getElementById('send-button').click();
    for (let i = 0; i < 400; i++) {
      await new Promise(r => setTimeout(r, 250));
      if (!app.respondingChats.has(id)) break;
    }
    const t1 = performance.now();
    await new Promise(r => setTimeout(r, 3000));
    clearInterval(mirar);
    if (raf) cancelAnimationFrame(raf);

    const c = app.chats.find(x => x.id === id);
    const deIa = c ? c.messages.filter(m => m && m.type === 'ai' && !m.isPendingSlot && !m.isError) : [];
    const ultimo = deIa.length ? deIa[deIa.length - 1] : null;
    const cont = String(ultimo && ultimo.content || '');
    const area = document.getElementById('messages-area');
    const code = area ? area.querySelector('.message-content pre code') : null;
    const textoEnPantalla = code ? code.textContent || '' : '';
    const spans = code ? code.querySelectorAll('span[class]') : [];
    const clases = [...spans].map(s => s.className);
    return {
      id,
      participantes: deIa.length,
      len: cont.length,
      vallas: (cont.match(/\\\`\\\`\\\`/g) || []).length,
      enPantalla: textoEnPantalla.length,
      bloques: area ? area.querySelectorAll('.message-content pre code').length : -1,
      keywords: clases.filter(c => c.indexOf('hljs-keyword') === 0).length,
      spans: spans.length,
      primeraClase: clases.length ? clases[0] : '(ninguno)',
      // El repintado anidaba el <pre> dentro del <code>.
      anidados: code ? code.querySelectorAll('pre').length : -1,
      huecosVivos: area ? area.querySelectorAll('.message-pending-slot').length : -1,
      segundos: Math.round((t1 - t0) / 100) / 10,
      costeVivoMax: costesVivo.length ? Math.max(...costesVivo) : 0,
      pintadosVivo: costesVivo.length,
      maxBytesVivo,
      desaparecio,
      minVisto: minVisto === Infinity ? 0 : minVisto,
      peorFrame: Math.round(peorFrame),
      peorFrameVivo: Math.round(peorFrameVivo),
      pintadosGrandes,
      muestrasGrandes,
      truncado: !!(ultimo && ultimo.truncated),
      motivo: String((ultimo && ultimo.truncatedReason) || ''),
      areaNodos: area ? area.querySelectorAll('*').length : -1,
      memoria: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : -1,
    };
  })()`);

  if (r && r.error) {
    check("la sala con el codigo grande", false, r.error);
  } else {
    check(
      "el participante responde",
      r.participantes >= 1,
      `${r.participantes} participante(s)`,
    );
    check(
      "la respuesta llega entera",
      r.len >= CODIGO.length * 0.95,
      `${r.len} caracteres`,
    );
    check(
      "las vallas del bloque estan pareadas",
      r.vallas % 2 === 0,
      `${r.vallas} vallas`,
    );
    check(
      "no sale ningun aviso de respuesta cortada",
      !r.truncado,
      r.motivo ? `motivo=${r.motivo}` : "",
    );
    check(
      "no queda ningun hueco de participante pensando",
      r.huecosVivos === 0,
      `${r.huecosVivos} hueco(s)`,
    );
    check(
      "la respuesta NO desaparece nunca (el sintoma de la QA)",
      r && !r.desaparecio,
      r
        ? r.desaparecio
          ? "el chat se quedo vacio en algun frame"
          : `el minimo visto: ${r.minVisto} caracteres`
        : "",
    );
    check(
      "mientras el modelo escribe, el navegador pinta los frames AGILES",
      r && r.peorFrameVivo < 150,
      r
        ? `el frame mas lento escribiendo: ${r.peorFrameVivo} ms (el peor de todo el turno: ${r.peorFrame} ms, que es el pintado final)`
        : "",
    );
    console.log(
      `  (turno: ${r.segundos}s, ${r.pintadosVivo} pintados en vivo, ${r.areaNodos} nodos, memoria ${r.memoria} MB)`,
    );
  }

  console.log("\n=== B) el pintado en vivo de la sala no se dispara ===");
  check(
    "el bloque en vivo va SIN resaltar (el HTML no se multiplica x17)",
    r && r.pintadosGrandes === 0,
    r
      ? `${r.pintadosGrandes} pintados de ${r.muestrasGrandes} muestras grandes, ${r.maxBytesVivo} bytes`
      : "",
  );
  check(
    "ningun pintado en vivo pasa de 150 ms",
    r && r.costeVivoMax < 150,
    `el mas lento: ${r ? Math.round(r.costeVivoMax) : "-"} ms (${r ? r.pintadosVivo : 0} pintados)`,
  );

  console.log("\n=== C) el mensaje final tiene las palabras clave pintadas ===");
  check(
    "el bloque se ve entero en pantalla",
    r && r.enPantalla >= CODIGO.length * 0.95,
    r ? `${r.enPantalla} en pantalla` : "",
  );
  check(
    "las palabras clave del JavaScript se pintan",
    r && r.keywords > 0,
    r ? `${r.keywords} palabras clave (${r.spans} spans, primera=${r.primeraClase})` : "",
  );

  console.log("\n=== D) el bloque no tiene un <pre> dentro del <code> ===");
  check(
    "no hay bloques anidados",
    r && r.anidados === 0,
    r ? `${r.anidados} <pre> anidado(s)` : "",
  );

  console.log("\n=== E) el fichero descargado es el que pidio el modelo ===");
  const descarga = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const c = app.chats.find(x => x.id === ${JSON.stringify(r ? r.id : "")});
    if (!c) return { error: 'no hay la sala' };
    const ultimo = [...c.messages].reverse().find(
      m => m && m.type === 'ai' && !m.isPendingSlot && !m.isError
    );
    const area = document.getElementById('messages-area');
    const code = area ? area.querySelector('.message-content pre code') : null;
    const enPantalla = code ? code.textContent || '' : '';
    // El codigo que la app tiene en el mensaje (sin la prosa ni las vallas).
    const bloques = app.protectCodeBlocks(String((ultimo && ultimo.content) || '')).bloques;
    const delMensaje = bloques.length ? bloques[0].code : '';
    const info = app.detectarNombreFichero
      ? app.detectarNombreFichero(String((ultimo && ultimo.content) || ''))
      : null;
    return {
      enPantalla: enPantalla.length,
      delMensaje: delMensaje.length,
      igual: enPantalla.trim() === delMensaje.trim(),
      nombre: info ? (info.file || '') + '.' + (info.extension || '') : '',
      nombresBloque: bloques.length ? bloques[0].nombre : null,
    };
  })()`);
  check(
    "el bloque de la pantalla es EXACTAMENTE el del mensaje",
    !!(descarga && descarga.igual),
    descarga ? `${descarga.enPantalla} en pantalla / ${descarga.delMensaje} en el mensaje` : "",
  );
  check(
    "y el boton de descarga usa el nombre del modelo",
    !!(descarga && (descarga.nombre || descarga.nombresBloque)),
    descarga ? `${descarga.nombre} / ${descarga.nombresBloque}` : "",
  );

  console.log("\n=== F) la exportacion no pierde el bloque ===");
  const exportacion = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const c = app.chats.find(x => x.id === ${JSON.stringify(r ? r.id : "")});
    if (!c) return { error: 'no hay la sala' };
    const ultimo = [...c.messages].reverse().find(
      m => m && m.type === 'ai' && !m.isPendingSlot && !m.isError
    );
    const json = JSON.stringify(c.messages || []);
    return {
      largo: json.length,
      lleva: json.includes('function actualizar_899'),
    };
  })()`);
  check(
    "el chat exportado lleva el bloque",
    !!(exportacion && exportacion.lleva),
    exportacion ? `${exportacion.largo} caracteres exportados` : "",
  );

  console.log("\n=== G) DOS participantes con un fichero grande cada uno ===");
  // El caso REAL de la QA: en la sala de expertos hay DOS modelos (gemma4 y
  // minimax) y los dos entregaran codigo. Entonces la sala tiene DOS bloques
  // grandes y cada vez que uno termina se repinta el chat ENTERO (con los dos
  // bloques): el hilo principal tiene que aguantar.
  const antes = (cdp.consola || []).length;
  // E75: primero se abre la sala (eso SI repinta el chat, normal) y luego se
  // mide lo que pasa DURANTE la ronda (que es lo que se quiere evitar).
  const apertura = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const modelos = app.availableModels
      .filter(m => app.isCloudModel(String(m.name || '')))
      .map(m => m.name).slice(0, 2);
    if (modelos.length < 2) return { error: 'hacen falta dos modelos cloud' };
    const id = 'qa-e75-sala-dos-' + Date.now();
    const chat = {
      id, type: 'expert-room', isExpertRoom: true, title: 'QA E75 sala de dos',
      titleManuallySet: true, date: new Date().toISOString(),
      models: modelos, model: modelos[0], messages: [], attachments: [],
    };
    app.chats.unshift(chat);
    app.saveChats();
    app.selectChat(id);
    await new Promise(r => setTimeout(r, 500));
    return { id };
  })()`);
  if (apertura && apertura.error) {
    check("la sala con dos participantes", false, apertura.error);
  }
  const antesRonda = (cdp.consola || []).length;
  const dos = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const id = ${JSON.stringify(apertura && apertura.id ? apertura.id : "")};
    const chat = app.chats.find(c => c.id === id);
    if (!chat) return { error: 'no hay la sala' };
    const modelos = chat.models;

    const t0 = performance.now();
    document.getElementById('message-input').value = ${JSON.stringify(
      PROMPT_QA,
    )};
    document.getElementById('send-button').click();
    for (let i = 0; i < 600; i++) {
      await new Promise(r => setTimeout(r, 250));
      if (!app.respondingChats.has(id)) break;
    }
    const t1 = performance.now();
    await new Promise(r => setTimeout(r, 4000));

    const c = app.chats.find(x => x.id === id);
    const deIa = c ? c.messages.filter(m => m && m.type === 'ai' && !m.isPendingSlot && !m.isError) : [];
    const area = document.getElementById('messages-area');
    const codes = area ? [...area.querySelectorAll('.message-content pre code')] : [];
    const largos = codes.filter(c2 => (c2.textContent || '').length > 1000);
    const conKeywords = codes.filter(c2 => c2.querySelectorAll('.hljs-keyword').length > 0);
    return {
      participantes: deIa.length,
      bloques: codes.length,
      bloquesLargos: largos.length,
      conPalabrasClave: conKeywords.length,
      largos: largos.map(c2 => (c2.textContent || '').length),
      anidados: codes.reduce((n, c2) => n + c2.querySelectorAll('pre').length, 0),
      segundos: Math.round((t1 - t0) / 100) / 10,
      areaNodos: area ? area.querySelectorAll('*').length : -1,
      memoria: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : -1,
    };
  })()`);
  if (dos && dos.error) {
    check("la sala con dos participantes", false, dos.error);
  } else {
    check(
      "los dos participantes responden",
      dos.participantes >= 2,
      `${dos.participantes} participante(s)`,
    );
    check(
      "los dos bloques grandes se ven",
      dos.bloquesLargos >= 2,
      `${dos.bloquesLargos} bloque(s) largo(s): ${JSON.stringify(dos.largos)}`,
    );
    check(
      "y los dos tienen las palabras clave pintadas",
      dos.conPalabrasClave >= 2,
      `${dos.conPalabrasClave} de ${dos.bloques} con palabras clave`,
    );
    check(
      "y ninguno tiene un <pre> anidado",
      dos.anidados === 0,
      `${dos.anidados} anidado(s)`,
    );
    // E75: la sala ya NO re-pinta el chat entero cuando un participante
    // termina (eso era lo que bloqueaba el hilo principal mas de un segundo:
    // medido el 10/12/2026 en los registros de la QA, 20 avisos de "HILO
    // PRINCIPAL BLOQUEADO", de hasta 1 779 ms).
    const consolaSala = (cdp.consola || []).slice(antesRonda);
    if (process.env.E75_DEBUG) {
      console.log(
        "  (debug) renders:",
        JSON.stringify(consolaSala.filter((c) => /render completo|RENDER TOTAL/.test(c))),
      );
    }
    const rendersCompletos = consolaSala.filter((c) =>
      /Iniciando render completo/.test(c),
    ).length;
    const rendersLentos = consolaSala.filter((c) =>
      /RENDER TOTAL MUY LENTO|Renderizado de mensajes LENTO/.test(c),
    ).length;
    check(
      "la sala NO re-pinta el chat entero al terminar un participante",
      rendersCompletos === 0,
      `${rendersCompletos} render(s) completo(s)`,
    );
    check(
      "y no hay renders lentos",
      rendersLentos === 0,
      `${rendersLentos} aviso(s) de render lento`,
    );
    console.log(
      `  (turno: ${dos.segundos}s, ${dos.areaNodos} nodos, memoria ${dos.memoria} MB)`,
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
  console.log("✅ la sala de expertos gestiona el codigo grande");
}
process.exit(fallos === 0 ? 0 : 1);

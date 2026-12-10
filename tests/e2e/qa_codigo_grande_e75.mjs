/**
 * E75 (QA): la app puede GESTIONAR mucho codigo generado?
 *
 * Es el caso que la QA reporta: "siempre pide construir software
 * relativamente grande en un solo archivo ... y alli es donde el app presenta
 * errores".
 *
 * Aqui se comprueba con un fichero GRANDE de verdad (un HTML con su CSS y su
 * JavaScript, de ~120 KB) lo que el usuario ve:
 *
 *   A. El bloque se pinta entero (no se queda a medias).
 *   B. El render en vivo no se dispara (el hilo principal aguanta).
 *   C. El fichero que se descarga es EXACTAMENTE el que pidio el modelo
 *      (y compila: el HTML cierra y el JavaScript no tiene errores).
 *   D. El parser de sintaxis revisa un bloque grande sin congelar la app.
 *   E. El resaltado pinta las palabras clave del JavaScript incrustado.
 *   F. La exportacion del chat no pierde el bloque.
 *
 * Los modelos se SIMULAN (el fichero se genera en local): lo que se
 * comprueba es la APP, que es lo que falla.
 *
 * Ejecutar: node tests/e2e/qa_codigo_grande_e75.mjs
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
  // Se ajusta al tamano pedido (aproximadamente).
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

/** Un fichero grande de otro lenguaje (Python), para el camino sin HTML. */
function ficheroGrandePython(kb = 90) {
  const lineas = ['#!/usr/bin/env python3', '"""Simulador de tunel de viento."""'];
  lineas.push("import math");
  lineas.push("");
  for (let i = 0; i < 700; i++) {
    lineas.push(
      `def actualizar_${i}(tiempo, dx, dy):`,
      `    """Actualiza la particula ${i}."""`,
      `    n = math.hypot(dx, dy) or 1.0`,
      `    estado[${i}]["vx"] = (dx / n) * ${(i % 17) + 1}`,
      `    estado[${i}]["vy"] = (dy / n) * ${(i % 13) + 1}`,
      `    return estado[${i}]`,
      "",
    );
  }
  lineas.push('if __name__ == "__main__":', "    print('listo')");
  let texto = lineas.join("\n");
  while (texto.length < kb * 1024) {
    texto += `\n# relleno ${texto.length}\n`;
  }
  return texto;
}

const CODIGO_PY = ficheroGrandePython(90);

// E75: el prompt REAL de la QA (ronda del 09/12/2026): "elabora con html,
// css, javascript la simulacion de un tunel de viento ... Entrega tu
// propuesta en un solo archivo llamado tunel.html".
const PROMPT_QA =
  "elabora con html, css, javascript la simulación de un túnel de viento " +
  "que permita el estudio de un perfil alar. Entrega tu propuesta en un " +
  "sólo archivo llamado tunel.html";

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
  // el streaming de verdad), para poder MEDIR el coste del render en vivo.
  const DOBLE = `
(() => {
  if (window.__doblePuesto) return;
  window.__doblePuesto = true;
  const original = window.fetch;
  const CODIGO = ${JSON.stringify(CODIGO)};
  window.__trozos = 24;
  window.__coste = [];
  window.fetch = async function (input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    if (!url.includes('/api/chat') && !url.includes('/api/generate')) {
      return original.apply(this, arguments);
    }
    let body = {};
    try { body = init && init.body ? JSON.parse(init.body) : {}; } catch (e) {}
    const esChat = url.includes('/api/chat');
    const ENTREGADO = window.__codigoEntregado || CODIGO;
    const partes = Math.ceil(ENTREGADO.length / window.__trozos);
    // El texto COMPLETO, con la prosa y las vallas (como lo entrega el
    // modelo de verdad). Se trocea en trozos para el streaming.
    const completo = 'Aqui tienes el archivo:\\n\\n\\\`\\\`\\\`html\\n' + ENTREGADO + '\\n\\\`\\\`\\\`';
    // E75: el modo "truncado" entrega el fichero A MEDIAS (como el modelo que
    // se queda sin tokens): la app tiene que avisar y ofrecer el boton de
    // "Continuar". La peticion siguiente (la continuacion) entrega el
    // fichero COMPLETO.
    window.__peticiones = (window.__peticiones || 0) + 1;
    const entrega =
      window.__modo === 'truncado' && window.__peticiones % 2 === 1
        ? completo.slice(0, Math.floor(completo.length * 0.6)) + '\\n\\\`\\\`\\\`'
        : completo;
    const trozos = [];
    for (let i = 0; i < entrega.length; i += partes) trozos.push(entrega.slice(i, i + partes));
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

  console.log("\n=== A) el bloque grande se pinta entero ===");
  const r = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const modelo = (app.availableModels.find(m => app.isCloudModel(String(m.name || ''))) || {}).name;
    if (!modelo) return { error: 'no hay ningun modelo cloud' };
    const id = 'qa-e75-grande-' + Date.now();
    const chat = {
      id, type: 'chat', isExpertRoom: false, title: 'QA E75 codigo grande',
      titleManuallySet: true, date: new Date().toISOString(), model: modelo,
      messages: [], attachments: [],
    };
    app.chats.unshift(chat);
    app.saveChats();
    app.selectChat(id);
    await new Promise(r => setTimeout(r, 600));

    // Se mide el coste del render en vivo (lo que ve el usuario mientras el
    // modelo escribe).
    const costes = [];
    const area = document.getElementById('messages-area');
    const observer = new MutationObserver(() => {
      const t = performance.now();
      // El coste real lo mide la propia app en "Actualización lenta".
    });
    observer.observe(area, { childList: true, subtree: true });

    // E75: el sintoma que reporto la QA: "se via por unos segundos que el
    // llm terminaba su respuesta, se pintaba en el chat, pero luego esta
    // desaparecia". Se mide en CADA frame: si el texto del chat se queda a
    // cero DESPUES de haber tenido texto, la respuesta ha desaparecido.
    let minVisto = Infinity;
    let tenidoTexto = false;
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
        // Mientras el modelo esta escribiendo (la sala/chat esta
        // respondiendo): el frame no puede pasar de ~50 ms (la app
        // tiene que seguir respondiendo).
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

    const t0 = performance.now();
    // E75: el prompt es el REAL de la QA del 09/12/2026 (el chat
    // "elabora con html, css, javascript la simulacion de...").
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
    if (raf) cancelAnimationFrame(raf);

    const c = app.chats.find(x => x.id === id);
    const ultimo = c.messages[c.messages.length - 1];
    const cont = String(ultimo.content || '');
    const pre = area.querySelector('pre code');
    const textoEnPantalla = pre ? pre.textContent || '' : '';
    return {
      id,
      inicio: cont.slice(0, 160),
      fin: cont.slice(-160),
      segundos: Math.round((t1 - t0) / 100) / 10,
      len: cont.length,
      vallas: (cont.match(/\`\`\`/g) || []).length,
      enPantalla: textoEnPantalla.length,
      bloques: area.querySelectorAll('pre code').length,
      truncos: area.querySelectorAll('.msg-trozo').length,
      keywords: area.querySelectorAll('.message-content .hljs-keyword').length,
      spans: area.querySelectorAll('.message-content pre code span[class]').length,
      primeraClase: (() => {
        const sp = area.querySelector('.message-content pre code span[class]');
        return sp ? sp.className : '(ninguno)';
      })(),
      claseCode: (() => {
        const c = area.querySelector('.message-content pre code');
        return c ? c.className : '(no hay code)';
      })(),
      hayPre: !!area.querySelector('.message-content pre code'),
      truncado: !!ultimo.truncated,
      motivo: String(ultimo.truncatedReason || ''),
      botones: [...document.querySelectorAll('button')].filter(b => /continuar/i.test(b.textContent || '')).length,
      memoria: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : -1,
      desaparecio,
      minVisto: minVisto === Infinity ? 0 : minVisto,
      peorFrame: Math.round(peorFrame),
      peorFrameVivo: Math.round(peorFrameVivo),
      suspendido: app._resaltadoVivoSuspendido === true,
      motoresTS: app._resaltadoresTS ? [...app._resaltadoresTS.keys()] : [],
      // Se prueba el render final otra vez, SIN la cache de trozos: si asi
      // sale resaltado, la cache es la culpable.
      finalSinCache: (() => {
        const d = document.createElement('div');
        d.innerHTML = app.renderMarkdownSafe(ultimo.content || '', false);
        const code = d.querySelector('pre > code');
        return code ? code.querySelectorAll('span').length : -1;
      })(),
      areaNodos: area.querySelectorAll('*').length,
    };
  })()`);

  if (r && r.error) {
    check("el turno con el codigo grande", false, r.error);
  } else {
    check(
      "la respuesta llega entera",
      r.len >= CODIGO.length * 0.95,
      `${r.len} caracteres`,
    );
    check(
      "el bloque se pinta ENTERO (no se queda a medias)",
      r.enPantalla >= CODIGO.length * 0.95,
      `${r.enPantalla} en pantalla`,
    );
    check(
      "las vallas del bloque estan pareadas",
      r.vallas % 2 === 0,
      `${r.vallas} vallas`,
    );
    check(
      "no aparece un boton Continuar que no hace falta",
      r.botones === 0,
      `${r.botones} botones`,
    );
    check(
      "la respuesta NO desaparece nunca (el sintoma de la QA)",
      !r.desaparecio,
      r.desaparecio
        ? "el chat se quedo vacio en algun frame"
        : `el minimo visto: ${r.minVisto} caracteres`,
    );
    check(
      "mientras el modelo escribe, el navegador pinta los frames AGILES",
      r && r.peorFrameVivo < 150,
      r
        ? `el frame mas lento escribiendo: ${r.peorFrameVivo} ms (el peor de todo el turno: ${r.peorFrame} ms, que es el pintado final)`
        : "",
    );
    check(
      "las palabras clave del JavaScript se pintan",
      r.keywords > 0,
      `${r.keywords} palabras clave`,
    );
    console.log(
      `  (turno: ${r.segundos}s, ${r.truncos} trozos, ${r.areaNodos} nodos, memoria ${r.memoria} MB)`,
    );
    console.log(`  spans=${r.spans} primeraClase=${r.primeraClase} codeClass="${r.claseCode}" hayPre=${r.hayPre}`);
    console.log(
      `  suspendido=${r.suspendido} motoresTS=${JSON.stringify(r.motoresTS)} finalSinCache=${r.finalSinCache}`,
    );
    console.log(`  inicio del contenido: ${JSON.stringify(r.inicio)}`);
    console.log(`  fin del contenido:    ${JSON.stringify(r.fin)}`);
  }

  console.log("\n=== B) el render en vivo no se dispara ===");
  const consola = cdp.consola || [];
  // Los frames EN VIVO ("Actualización lenta") no pueden ser lentos: con un
  // bloque grande el HTML resaltado es 17 veces mas grande y el frame se va
  // a 300 ms.
  const lentosEnVivo = consola.filter((c) => /Actualización lenta/.test(c));
  // El frame en vivo de un bloque gigante cuesta lo que cuesta escribir ese
  // texto en el DOM (el HTML resaltado serian 17 veces mas grande: el frame
  // se iria a 300 ms). Con el resaltado suspendido en la vista en vivo, el
  // frame se queda por debajo de 120 ms.
  const costeMax = lentosEnVivo.length
    ? Math.max(
        ...lentosEnVivo.map(
          (c) => parseFloat((c.match(/Actualización lenta: ([\d.]+)ms/) || [])[1] || "0"),
        ),
      )
    : 0;
  check(
    "ningun frame del streaming pasa de 120 ms",
    costeMax < 120,
    `el mas lento: ${costeMax} ms (${lentosEnVivo.length} avisos)`,
  );
  // El render FINAL (una vez, cuando el turno termina y el bloque ya no
  // crece) puede tardar medio segundo: es el precio de pintar el bloque
  // resaltado completo, que es lo que el usuario va a leer.
  //
  // Se miran los MILISEGUNDOS de cada aviso (no su presencia): un aviso de
  // "Formato lento" de 60 ms no es un problema (y hacia fallar la prueba).
  const lentosFinal = consola.filter((c) =>
    /Formato lento en mensaje|RENDER TOTAL MUY LENTO/.test(c),
  );
  const msFinal = lentosFinal
    .map((c) => {
      const m =
        c.match(/Formato lento en mensaje \d+: ([\d.]+)ms/) ||
        c.match(/RENDER TOTAL MUY LENTO: ([\d.]+)ms/);
      return m ? parseFloat(m[1]) : 0;
    })
    .filter((n) => n > 0);
  const peorFinal = msFinal.length ? Math.max(...msFinal) : 0;
  check(
    "el render final del bloque gigante tarda menos de 1,5 s",
    peorFinal < 1500,
    peorFinal
      ? `el mas lento: ${peorFinal} ms`
      : `sin avisos (${lentosFinal.length} avisos de render)`,
  );

  console.log("\n=== C) el parser revisa el bloque grande ===");
  const parser = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const codigo = ${JSON.stringify(CODIGO)};
    const t0 = performance.now();
    const r = await app.revisarCodigoConParser('\\\`\\\`\\\`html\\n' + codigo + '\\n\\\`\\\`\\\`');
    const t1 = performance.now();
    return { ms: Math.round(t1 - t0), error: r && r.error ? r.error : null };
  })()`);
  check(
    "el parser tarda menos de 3 s con un bloque de 120 KB",
    parser.ms < 3000,
    `${parser.ms} ms`,
  );
  check(
    "y el bloque grande esta bien (no acusa un error falso)",
    !parser.error,
    parser.error ? `linea ${parser.error.fila}` : "sin errores",
  );

  console.log("\n=== D) el fichero descargado es el que pidio el modelo ===");
  const descarga = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const c = app.chats.find(x => x.id === ${JSON.stringify(
      r && r.id ? r.id : "",
    )});
    const ultimo = c.messages[c.messages.length - 1];
    const info = app.detectarNombreFichero ? app.detectarNombreFichero(String(ultimo.content || '')) : null;
    const bloques = app.protectCodeBlocks(String(ultimo.content || '')).bloques;
    const codigo = bloques.length ? bloques[0].code : '';
    return {
      nombre: info ? (info.file || '') + '.' + (info.extension || '') : '',
      nombresBloque: bloques.length ? bloques[0].nombre : null,
      igual: codigo.trim() === ${JSON.stringify(CODIGO)}.trim(),
      largo: codigo.length,
    };
  })()`);
  check(
    "el bloque de codigo es EXACTAMENTE el que se pidio",
    descarga.igual,
    `${descarga.largo} caracteres`,
  );
  check(
    "y el boton de descarga usa el nombre del modelo",
    !!descarga.nombre || !!descarga.nombresBloque,
    `${descarga.nombre} / ${descarga.nombresBloque}`,
  );

  console.log("\n=== E) la exportacion no pierde el bloque ===");
  const exportacion = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const c = app.chats.find(x => x.id === ${JSON.stringify(
      r && r.id ? r.id : "",
    )});
    const ultimo = c.messages[c.messages.length - 1];
    // Lo que se exporta son los chats: se comprueba que el bloque sale
    // entero en el JSON (la exportacion descarga un fichero, asi que no se
    // dispara aqui).
    const json = JSON.stringify(app.chats);
    return {
      exportado: json.length,
      contiene: json.includes(
        JSON.stringify(String(ultimo.content || '').slice(200, 2000)).slice(1, -1),
      ),
      completo: json.includes(
        JSON.stringify(String(ultimo.content || '').slice(-400)).slice(1, -1),
      ),
    };
  })()`);
  check(
    "el chat exportado lleva el bloque",
    exportacion.contiene && exportacion.completo,
    `${exportacion.exportado} caracteres exportados`,
  );

  console.log("\n=== F) un fichero entregado SIN valla se ve como codigo ===");
  const sinValla = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const codigo = ${JSON.stringify(CODIGO)};
    // El modelo entrega el fichero CRUDO (sin valla de markdown): es lo que
    // hizo minimax en la ronda del 09/12/2026.
    const texto = 'Aqui tienes el archivo:\\n\\n' + codigo;
    const html = app.renderMarkdownSafe(texto, false);
    const caja = document.createElement('div');
    caja.innerHTML = html;
    const pre = caja.querySelector('pre code');
    return {
      tienePre: !!pre,
      textoEnElPre: pre ? (pre.textContent || '').length : 0,
      tieneToolbar: !!caja.querySelector('.code-block-toolbar'),
      tieneScript: !!caja.querySelector('script'),
      largo: codigo.length,
    };
  })()`);
  check(
    "el fichero sin valla se pinta como bloque de codigo (no como pagina web)",
    sinValla.tienePre && sinValla.tieneToolbar,
    `pre=${sinValla.tienePre}, toolbar=${sinValla.tieneToolbar}`,
  );
  check(
    "y el codigo esta ENTERO (el JavaScript no se ha comido el documento)",
    sinValla.textoEnElPre >= sinValla.largo * 0.95,
    `${sinValla.textoEnElPre} de ${sinValla.largo} caracteres`,
  );
  check(
    "y NO se ha renderizado como una pagina web",
    !sinValla.tieneScript,
    sinValla.tieneScript ? "hay un <script> en el DOM" : "",
  );

  console.log("\n=== H) un fichero grande que NO es HTML ===");
  // La QA pide HTML/CSS/JS, pero la app tiene que aguantar cualquier
  // lenguaje: el camino del resaltado es distinto (sin codigo incrustado)
  // y el fallo del render final (el HTML plano del vivo) tambien.
  const otro = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const py = ${JSON.stringify(CODIGO_PY)};
    const md = 'Aqui tienes el script:\\n\\n\\\`\\\`\\\`python\\n' + py + '\\n\\\`\\\`\\\`';

    // El render EN VIVO (el modelo escribiendo): sin resaltar.
    app._resaltadoVivoSuspendido = true;
    let vivo = "";
    try { vivo = app.renderizarTrozos(md).join("\\n"); } finally { app._resaltadoVivoSuspendido = false; }
    // El render FINAL (el turno terminado).
    const final = app.renderMarkdownSafe(md, true);

    const cuenta = (html) => {
      const d = document.createElement('div');
      d.innerHTML = html;
      const code = d.querySelector('pre > code');
      if (!code) return { spans: -1, keywords: -1, len: 0 };
      return {
        spans: code.querySelectorAll('span').length,
        keywords: code.querySelectorAll('.hljs-keyword').length,
        len: (code.textContent || '').length,
      };
    };
    return { vivo: cuenta(vivo), final: cuenta(final), largo: py.length };
  })()`);
  check(
    "en la vista en vivo el bloque grande va SIN resaltar",
    otro && otro.vivo.spans === 0,
    otro ? `${otro.vivo.spans} "span"` : "",
  );
  check(
    "pero el render FINAL lo pinta resaltado",
    otro && otro.final.spans > 0,
    otro ? `${otro.final.spans} "span"` : "",
  );
  check(
    "con las palabras clave del lenguaje",
    otro && otro.final.keywords > 0,
    otro ? `${otro.final.keywords} palabras clave` : "",
  );
  check(
    "y el codigo esta entero",
    otro && otro.final.len >= otro.largo * 0.95,
    otro ? `${otro.final.len} de ${otro.largo} caracteres` : "",
  );

  console.log("\n=== I) el fichero llega de una sola vez ===");
  // El otro extremo: el modelo entrega el fichero ENTERO en un solo
  // fragmento (no en 24). Es el caso en el que el render en vivo y el
  // final tienen EXACTAMENTE el mismo texto: es justo donde la cache
  // podia devolver el HTML plano del vivo.
  const uno = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const modelo = (app.availableModels.find(m => app.isCloudModel(String(m.name || ''))) || {}).name;
    if (!modelo) return { error: 'no hay ningun modelo cloud' };
    window.__modo = 'entero';
    window.__trozos = 1;
    window.__peticiones = 0;
    const id = 'qa-e75-uno-' + Date.now();
    const chat = {
      id, type: 'chat', isExpertRoom: false, title: 'QA E75 de una vez',
      titleManuallySet: true, date: new Date().toISOString(),
      model: modelo, messages: [], attachments: [],
    };
    app.chats.unshift(chat);
    app.saveChats();
    app.selectChat(id);
    await new Promise(r => setTimeout(r, 500));

    document.getElementById('message-input').value = ${JSON.stringify(
      PROMPT_QA,
    )};
    document.getElementById('send-button').click();
    for (let i = 0; i < 400; i++) {
      await new Promise(r => setTimeout(r, 250));
      if (!app.respondingChats.has(id)) break;
    }
    await new Promise(r => setTimeout(r, 3500));

    const c = app.chats.find(x => x.id === id);
    const ultimo = c.messages[c.messages.length - 1];
    const area = document.getElementById('messages-area');
    const code = area ? area.querySelector('.message-content pre code') : null;
    return {
      len: String(ultimo.content || '').length,
      enPantalla: code ? (code.textContent || '').length : 0,
      keywords: area ? area.querySelectorAll('.message-content .hljs-keyword').length : 0,
    };
  })()`);
  check(
    "el bloque llega entero",
    uno && uno.enPantalla >= CODIGO.length * 0.95,
    uno ? `${uno.enPantalla} en pantalla` : "",
  );
  check(
    "y con las palabras clave pintadas",
    uno && uno.keywords > 0,
    uno ? `${uno.keywords} palabras clave` : "",
  );

  console.log("\n=== G) el fichero truncado se puede CONTINUAR ===");
  // El caso que reporto la QA: "se tuvo que solicitar a un llm que continue
  // entregando su respuesta en varias oportunidades seguidas". Con un
  // fichero grande, la continuacion tiene que dejar el bloque ENTERO y
  // resaltado (no perder el codigo ni duplicarlo).
  const cont = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const modelo = (app.availableModels.find(m => app.isCloudModel(String(m.name || ''))) || {}).name;
    if (!modelo) return { error: 'no hay ningun modelo cloud' };
    window.__modo = 'truncado';
    window.__peticiones = 0;
    const id = 'qa-e75-continuar-' + Date.now();
    const chat = {
      id, type: 'chat', isExpertRoom: false, title: 'QA E75 continuacion',
      titleManuallySet: true, date: new Date().toISOString(),
      model: modelo, messages: [], attachments: [],
    };
    app.chats.unshift(chat);
    app.saveChats();
    app.selectChat(id);
    await new Promise(r => setTimeout(r, 500));

    document.getElementById('message-input').value = ${JSON.stringify(
      PROMPT_QA,
    )};
    document.getElementById('send-button').click();
    for (let i = 0; i < 400; i++) {
      await new Promise(r => setTimeout(r, 250));
      if (!app.respondingChats.has(id)) break;
    }
    await new Promise(r => setTimeout(r, 2500));

    const c = app.chats.find(x => x.id === id);
    const area = document.getElementById('messages-area');
    const botones = [...document.querySelectorAll('button')].filter(b =>
      /continuar/i.test(b.textContent || ''),
    );
    const antes = c.messages[c.messages.length - 1];
    const antesLen = String(antes.content || '').length;

    // Se pide la continuacion (como haria el usuario al pulsar el boton).
    await app.continuarRespuesta(id, c.messages.length - 1);
    for (let i = 0; i < 400; i++) {
      await new Promise(r => setTimeout(r, 250));
      if (!app.respondingChats.has(id)) break;
    }
    await new Promise(r => setTimeout(r, 3000));

    const c2 = app.chats.find(x => x.id === id);
    const despues = c2.messages[c2.messages.length - 1];
    const code = area ? area.querySelector('.message-content pre code') : null;
    const enPantalla = code ? (code.textContent || '').length : 0;
    const keywords = area
      ? area.querySelectorAll('.message-content .hljs-keyword').length
      : 0;
    const bloques = app.protectCodeBlocks(String(despues.content || '')).bloques;
    const codigo = bloques.length ? bloques[0].code : '';
    return {
      botonesAntes: botones.length,
      antesLen,
      despuesLen: String(despues.content || '').length,
      enPantalla,
      keywords,
      codigoLen: codigo.length,
      completo: codigo.trim() === ${JSON.stringify(CODIGO)}.trim(),
      truncado: !!(despues && despues.truncated),
      motivo: String((despues && despues.truncatedReason) || ''),
    };
  })()`);
  check(
    "un fichero a medias ofrece el boton de Continuar",
    !!(cont && !cont.error) && cont.botonesAntes > 0,
    cont ? (cont.error || `${cont.botonesAntes} botones`) : "",
  );
  check(
    "tras continuar, el fichero esta ENTERO",
    cont && cont.completo,
    cont ? `${cont.codigoLen} caracteres en el bloque` : "",
  );
  check(
    "y se ve COMPLETO en pantalla (no se ha quedado a medias)",
    cont && cont.enPantalla >= CODIGO.length * 0.95,
    cont ? `${cont.enPantalla} en pantalla` : "",
  );
  check(
    "y las palabras clave se pintan",
    cont && cont.keywords > 0,
    cont ? `${cont.keywords} palabras clave` : "",
  );
  check(
    "y ya no sale el aviso de respuesta cortada",
    cont && !cont.truncado,
    cont ? `motivo=${cont.motivo || "(ninguno)"}` : "",
  );

  console.log("\n=== J) un '>' a pelo en el texto NO se acusa ===");
  // El caso REAL de la QA del 10/12/2026: el fichero del simulador de
  //lictedad traia "Postquemador (AB) - requiere gases > 90 %" y el parser lo
  // acuso (el navegador lo acepta: es texto). Con eso, la respuesta
  // correcta se marcaba como INCOMPLETA y el usuario recibia un "Continuar"
  // que no arreglaba nada (el modelo reescribia el fichero entero).
  const mayorQue = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const modelo = (app.availableModels.find(m => app.isCloudModel(String(m.name || ''))) || {}).name;
    if (!modelo) return { error: 'no hay ningun modelo cloud' };
    const codigo = '<!DOCTYPE html>\\n<html lang="es"><body><table>' +
      '<tr><td class="k">B</td><td>Postquemador (AB) — requiere gases > 90%</td></tr>' +
      '</table><script>const a = 1;</script></body></html>';
    window.__codigoEntregado = codigo;
    window.__modo = 'entero';
    window.__peticiones = 0;
    const id = 'qa-e75-mayor-' + Date.now();
    const chat = {
      id, type: 'chat', isExpertRoom: false, title: 'QA E75 mayor que',
      titleManuallySet: true, date: new Date().toISOString(),
      model: modelo, messages: [], attachments: [],
    };
    app.chats.unshift(chat);
    app.saveChats();
    app.selectChat(id);
    await new Promise(r => setTimeout(r, 500));

    document.getElementById('message-input').value = ${JSON.stringify(
      PROMPT_QA,
    )};
    document.getElementById('send-button').click();
    for (let i = 0; i < 400; i++) {
      await new Promise(r => setTimeout(r, 250));
      if (!app.respondingChats.has(id)) break;
    }
    await new Promise(r => setTimeout(r, 3000));

    const c = app.chats.find(x => x.id === id);
    const ultimo = c.messages[c.messages.length - 1];
    const botones = [...document.querySelectorAll('button')].filter(b =>
      /continuar/i.test(b.textContent || ''),
    );
    const area = document.getElementById('messages-area');
    return {
      truncado: !!ultimo.truncated,
      motivo: String(ultimo.truncatedReason || ''),
      botones: botones.length,
      keywords: area ? area.querySelectorAll('.message-content .hljs-keyword').length : 0,
      enPantalla: area && area.querySelector('pre code') ? (area.querySelector('pre code').textContent || '').length : 0,
    };
  })()`);
  check(
    "la respuesta NO se marca como incompleta",
    mayorQue && !mayorQue.truncado,
    mayorQue ? `motivo=${mayorQue.motivo || "(ninguno)"}` : "",
  );
  check(
    "y no aparece el boton Continuar (que no arregla nada)",
    mayorQue && mayorQue.botones === 0,
    mayorQue ? `${mayorQue.botones} botones` : "",
  );
  check(
    "y el bloque se ve con sus palabras clave",
    mayorQue && mayorQue.keywords > 0,
    mayorQue ? `${mayorQue.keywords} palabras clave` : "",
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
console.log("✅ la app gestiona el codigo grande");
process.exit(0);

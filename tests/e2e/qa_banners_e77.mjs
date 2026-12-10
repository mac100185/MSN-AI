/**
 * E77 (QA): el fichero con BANNERS DE SECCION no se debe cortar.
 *
 * El caso REAL de la QA del 10/12/2026 (el simulador de vuelo del f22): el
 * detector de repeticiones vio una racha donde no la habia (el banner de
 * comentario que separa las secciones del fichero) y corto la respuesta en
 * 9 306 de 73 355 caracteres. El usuario se quedaba con un fichero a
 * medias, que ademas no funcionaba y salia sin palabras clave pintadas.
 *
 * Aqui se replica ese caso con el prompt REAL de la QA y se comprueba que:
 *
 *   A. La respuesta llega ENTERA (el detector no la corta).
 *   B. El fichero descargado es EXACTO (con sus 24 banners).
 *   C. Las palabras clave se pintan (el fichero entero, no el trozo cortado).
 *   D. El usuario no ve el aviso de "respuesta cortada" (el boton de
 *      "Continuar" no aparece: no hay nada que continuar).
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

/** El fichero del f22: un banner de comentario en cada seccion. */
function simuladorConBanners(n = 24) {
  const partes = [];
  for (let i = 0; i < n; i++) {
    // El banner es EXACTAMENTE el del fichero de la QA (el "=" y el titulo
    // importan: es lo que el detector de rachas tokeniza).
    partes.push(
      "/* ==========================================================================",
      `   ${i}. SECCION DEL SIMULADOR`,
      "   ========================================================================== */",
      `const seccion${i} = (x) => x * ${i + 1};`,
      `function dibujar${i}(ctx, t) { ctx.fillStyle = "#${i}${i}${i}"; ctx.fillRect(t, 0, 10, 10); }`,
    );
  }
  return [
    "<!DOCTYPE html>",
    '<html lang="es">',
    "<head>",
    '<meta charset="utf-8">',
    "<title>Simulador de vuelo</title>",
    "<style>",
    "body { background: #000; color: #eee; font-family: monospace; }",
    "</style>",
    "</head>",
    "<body>",
    "<canvas id='lienzo'></canvas>",
    "<script>",
    ...partes,
    "requestAnimationFrame(function frame(t) { render(t); requestAnimationFrame(frame); });",
    "</script>",
    "</body>",
    "</html>",
  ].join("\n");
}

const CODIGO = simuladorConBanners(24);
console.log(`  (fichero de prueba: ${CODIGO.length} caracteres)`);

// E77: el prompt REAL de la QA del 10/12/2026.
const PROMPT_QA =
  "elabora un simulador de vuelo detallado (hub) del f22, tus gráficos " +
  "deben ser muy realistas, presenta tu propuesta en f22.html";

const chrome = launchChrome();
if (!chrome) {
  console.log("⚠️  No se encontro Chrome: la prueba se salta.");
  process.exit(0);
}

try {
  const cdp = await connect(await findTarget());
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");

  // El doble del fetch: el modelo entrega el fichero en trozos (como el
  // streaming de verdad).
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
    const completo = 'Aqui tienes el archivo:\\n\\n\\\`\\\`\\\`html\\n' + CODIGO + '\\n\\\`\\\`\\\`';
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
          await new Promise(r => setTimeout(r, 30));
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

  console.log("\n=== A) la respuesta llega ENTERA (el detector no la corta) ===");
  const r = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const modelo = (app.availableModels.find(m => app.isCloudModel(String(m.name || ''))) || {}).name;
    if (!modelo) return { error: 'no hay ningun modelo cloud' };
    const id = 'qa-e77-banners-' + Date.now();
    const chat = {
      id, type: 'chat', isExpertRoom: false, title: 'QA E77 banners',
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

    // Los motores de resaltado (tree-sitter) se cargan en segundo plano: sin
    // ellos, el JavaScript dentro del HTML no se puede resaltar (el caso de
    // la E73). Se espera a que esten.
    await app.cargarResaltadorTreesitter('html').catch(() => null);
    await app.cargarResaltadorTreesitter('javascript').catch(() => null);
    await app.cargarResaltadorTreesitter('css').catch(() => null);
    await new Promise(r => setTimeout(r, 500));
    app.repintarPorResaltador('html');
    await new Promise(r => setTimeout(r, 1200));

    const c = app.chats.find(x => x.id === id);
    const ultimo = c.messages[c.messages.length - 1];
    const area = document.getElementById('messages-area');
    const code = area ? area.querySelector('.message-content pre code') : null;
    const enPantalla = code ? (code.textContent || '').length : 0;
    const botones = [...document.querySelectorAll('button')].filter(b =>
      /continuar/i.test(b.textContent || ''),
    );
    return {
      id,
      len: String(ultimo.content || '').length,
      enPantalla,
      keywords: area ? area.querySelectorAll('.message-content .hljs-keyword').length : 0,
      truncado: !!ultimo.truncated,
      motivo: String(ultimo.truncatedReason || ''),
      botones: botones.length,
      bloques: area ? area.querySelectorAll('.message-content pre code').length : -1,
    };
  })()`);

  if (r && r.error) {
    check("la sala con el fichero de banners", false, r.error);
  } else {
    check(
      "la respuesta llega COMPLETA (no la corta el detector)",
      r.len >= CODIGO.length * 0.95,
      `${r.len} caracteres`,
    );
    check(
      "el bloque se ve entero en pantalla",
      r.enPantalla >= CODIGO.length * 0.95,
      `${r.enPantalla} en pantalla`,
    );
    check(
      "y no aparece el boton Continuar (no hay nada que continuar)",
      r.botones === 0,
      `${r.botones} botones`,
    );
    check(
      "las palabras clave se pintan",
      r.keywords > 0,
      `${r.keywords} palabras clave`,
    );
    check(
      "y la respuesta NO se marca como cortada",
      !r.truncado,
      r.motivo ? `motivo=${r.motivo}` : "",
    );
  }

  console.log("\n=== B) el fichero descargado es EXACTO ===");
  const descarga = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const c = app.chats.find(x => x.id === ${JSON.stringify(r ? r.id : "")});
    if (!c) return { error: 'no hay el chat' };
    const ultimo = c.messages[c.messages.length - 1];
    const bloques = app.protectCodeBlocks(String(ultimo.content || '')).bloques;
    const codigo = bloques.length ? bloques[0].code : '';
    return {
      largo: codigo.length,
      igual: codigo.trim() === ${JSON.stringify(CODIGO)}.trim(),
      banners: (codigo.match(/=====/g) || []).length,
    };
  })()`);
  check(
    "el bloque es EXACTAMENTE el que entrego el modelo",
    descarga && descarga.igual,
    descarga ? `${descarga.largo} caracteres, ${descarga.banners} separadores` : "",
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
}
console.log(
  fallos === 0
    ? "✅ el fichero con banners no se corta"
    : "",
);
process.exit(fallos === 0 ? 0 : 1);

/**
 * E73 (QA visual): una captura de la app con la respuesta REAL de la QA
 * (la calculadora cientifica), para comprobar de un vistazo lo que la QA
 * reporto: que las palabras clave se pintan y que no hay un "Continuar"
 * fantasma debajo del codigo.
 *
 * Ejecutar: node tests/live/qa_captura_e73.mjs [ruta_de_la_captura.png]
 */
import { writeFileSync } from "node:fs";
import {
  APP_URL,
  connect,
  findTarget,
  launchChrome,
  sleep,
  waitForAppReady,
} from "../e2e/helper_cdp.mjs";

const PROMPT_CALCULADORA =
  "elabora una calculadora científica que permita también hacer cálculo " +
  "avanzada y gráficos entrega la calculadora en calculadora.html";

const salida = process.argv[2] || "/tmp/msn-ai-qa-e73.png";

const chrome = launchChrome();
if (!chrome) {
  console.log("⚠️  No se encontro Chrome: la prueba se salta.");
  process.exit(0);
}

try {
  const cdp = await connect(await findTarget());
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width: 1400,
    height: 1000,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await cdp.send("Page.navigate", { url: APP_URL });
  await waitForAppReady(cdp).catch(() => {});
  await sleep(1500);

  const estado = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const modelo = 'gemma4:31b-cloud';
    const id = 'qa-e73-captura-' + Date.now();
    const chat = {
      id, type: 'chat', isExpertRoom: false, title: 'QA E73 captura',
      titleManuallySet: true, date: new Date().toISOString(), model: modelo,
      messages: [], attachments: [],
    };
    app.chats.unshift(chat);
    app.saveChats();
    app.selectChat(id);
    await new Promise(r => setTimeout(r, 600));

    document.getElementById('message-input').value = ${JSON.stringify(
      PROMPT_CALCULADORA,
    )};
    document.getElementById('send-button').click();
    for (let i = 0; i < 600; i++) {
      await new Promise(r => setTimeout(r, 500));
      if (!app.respondingChats.has(id)) break;
    }
    await new Promise(r => setTimeout(r, 3000));

    // Se resaltan los bloques (el motor llega en segundo plano).
    await app.cargarResaltadorTreesitter('html').catch(() => null);
    await app.cargarResaltadorTreesitter('javascript').catch(() => null);
    await app.cargarResaltadorTreesitter('css').catch(() => null);
    app.repintarPorResaltador('html');
    await new Promise(r => setTimeout(r, 2500));

    const c = app.chats.find(x => x.id === id);
    const ultimo = c.messages[c.messages.length - 1];
    const area = document.getElementById('messages-area');
    const codigo = area.querySelector('pre code');
    const clases = codigo
      ? [...codigo.querySelectorAll('span[class]')].map(s => s.className)
      : [];
    // Se deja el chat en la parte del codigo.
    if (codigo) codigo.scrollIntoView({ block: 'center' });
    await new Promise(r => setTimeout(r, 400));
    return {
      largo: String(ultimo.content || '').length,
      truncado: !!ultimo.truncated,
      motivo: String(ultimo.truncatedReason || ''),
      botones: [...document.querySelectorAll('button')].filter(b =>
        /continuar/i.test(b.textContent || '')).length,
      keywords: clases.filter(c => c.indexOf('hljs-keyword') === 0).length,
      cadenas: clases.filter(c => c.indexOf('hljs-string') === 0).length,
      comentarios: clases.filter(c => c.indexOf('hljs-comment') === 0).length,
    };
  })()`);

  const captura = await cdp.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(salida, Buffer.from(captura.data, "base64"));

  console.log("=== La respuesta real en la app ===");
  console.log(`  contenido: ${estado.largo} caracteres`);
  console.log(`  motivo del corte: ${estado.motivo || "(ninguno)"}`);
  console.log(`  botones "Continuar": ${estado.botones}`);
  console.log(
    `  resaltado: ${estado.keywords} palabras clave, ${estado.cadenas} cadenas, ` +
      `${estado.comentarios} comentarios`,
  );
  console.log(`  captura: ${salida}`);

  await cdp.send("Browser.close").catch(() => {});
} catch (e) {
  console.log(`  ❌ fallo de la prueba: ${e && e.message ? e.message : e}`);
  process.exitCode = 1;
} finally {
  try {
    chrome.kill("SIGKILL");
  } catch {
    /* ya estaba muerto */
  }
}

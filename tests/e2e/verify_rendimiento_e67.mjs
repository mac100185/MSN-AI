/**
 * E2E: la app NO puede volver a CONGELARSE con una respuesta larga.
 *
 * La ronda de QA del 04/12/2026 (todo con modelos LLM EN LA NUBE):
 *
 *   - "La APP se congelo en 2 oportunidades, se tubo que detener el servidor,
 *      y aun asi no se recupero el APP. El APP se colgo cuando el llm
 *      gpt-oss:120b-cloud se encontraba respondiendo."
 *
 * La CAUSA (medida en el navegador real, fase por fase): la busqueda de
 * nombres de fichero usaba una regex O(n^2) con una linea larga:
 *
 *   /([A-Za-z0-9_][A-Za-z0-9_.\-]*\.[A-Za-z0-9]{1,6})\b/g
 *
 * El "[A-Za-z0-9_.\-]*" greedy se come la linea entera y luego retrocede
 * POSICION a POSICION buscando el punto que no esta. Con una linea de
 * 280 000 chars (un audio en base64) tardaba 105 SEGUNDOS; con el nombre
 * limitado a 64 caracteres, 94 ms.
 *
 * Y el render entero de ese mensaje tardaba 218451 ms (el log de la QA:
 * "Formato lento en mensaje 5: 218451.20ms para 336310 caracteres").
 *
 * Esta prueba comprueba que:
 *   1) el render del mensaje gigante es rapido,
 *   2) la busqueda de nombres es rapida,
 *   3) las estadisticas NO se cuelan en el texto del mensaje,
 *   4) un bloque de codigo SIN CERRAR se detecta (antes se escapaba),
 *   5) el chat individual y la sala de expertos pintan una respuesta larga
 *      sin atascarse.
 *
 * Ejecutar: E2E_PORT=8097 E2E_BASE_URL=http://127.0.0.1:8097 \
 *            node tests/e2e/verify_rendimiento_e67.mjs
 */
import {
  APP_URL,
  connect,
  findTarget,
  launchChrome,
  sleep,
  waitFor,
} from "./helper_cdp.mjs";

let fallos = 0;
function check(nombre, cond, detalle = "") {
  if (cond) console.log(`  ✅ ${nombre}${detalle ? ` — ${detalle}` : ""}`);
  else {
    fallos++;
    console.log(`  ❌ ${nombre}${detalle ? ` — ${detalle}` : ""}`);
  }
}

const chrome = await launchChrome();
if (!chrome) {
  console.log(
    "⚠️  No se encuentra Chrome/Chromium: prueba E2E omitida.\n" +
      "    Define CHROME_PATH con la ruta al ejecutable para ejecutarla.",
  );
  process.exit(0);
}
const cdp = await connect(await findTarget());

await cdp.send("Page.navigate", { url: APP_URL });
await waitFor(
  cdp,
  `!!(window.msnai && window.msnai.availableModels && window.msnai.availableModels.length)`,
  40000,
  "carga",
);
await sleep(1500);

const cloud = await cdp.evaluate(
  `window.msnai.availableModels.filter(m => /cloud$/.test(m.name)).map(m => m.name)`,
);

console.log(
  "=== La app no puede volver a congelarse con una respuesta larga (E67) ===\n",
);
console.log(`  modelos cloud: ${cloud.join(", ") || "ninguno"}\n`);

// --- 1) El render del mensaje gigante ------------------------------------
console.log("--- 1) El mensaje que congelaba la app ---\n");
const r1 = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const base64 = "A".repeat(280000);
  const texto = "## Titulo\\n\\nAqui va la introduccion.\\n\\n\`\`\`html\\n" + base64 + "\\n\`\`\`\\n\\nY aqui el final.";

  const t0 = performance.now();
  const html = app.renderMarkdownSafe(texto);
  const ms = performance.now() - t0;

  const div = document.createElement('div');
  div.innerHTML = html;
  document.body.appendChild(div);
  const t1 = performance.now();
  div.getBoundingClientRect();
  const layout = performance.now() - t1;
  div.remove();

  return { ms: Math.round(ms), layout: Math.round(layout), html: html.length };
})()`);
check(
  "el render del mensaje de 336 310 chars tarda menos de 5 s",
  r1.ms < 5000,
  `${r1.ms} ms (antes: 218 451 ms)`,
);
check("el layout tambien", r1.layout < 5000, `${r1.layout} ms`);
check("y el HTML sale completo", r1.html > 100000, `${r1.html} chars`);

// --- 2) La busqueda de nombres (el O(n^2)) -------------------------------
console.log("\n--- 2) La busqueda de nombres de fichero ---\n");
const r2 = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const base64 = "A".repeat(280000);
  const texto = "## Titulo\\n\\n\`\`\`html\\n" + base64 + "\\n\`\`\`";
  const t0 = performance.now();
  app.protectCodeBlocks(texto);
  return Math.round(performance.now() - t0);
})()`);
check(
  "buscar los nombres del mensaje gigante tarda menos de 2 s",
  r2 < 2000,
  `${r2} ms (antes: 105 000 ms)`,
);

// --- 3) Las estadisticas fuera del texto --------------------------------
console.log("\n--- 3) Las estadisticas de generacion ---\n");
const r3 = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const conStats = "Hola\\n\\n\`\`\`js\\nconst a = 1;\\n\`\`\`\\n\\n\\u{1F4CA} Estad\\u{00ED}sticas de generaci\\u{00F3}n: Tiempo total: 1.00s, Tokens de salida: 10";
  const limpio = app.textoDelModelo(conStats);
  return { conStats: limpio.includes('Estad'), conservaCodigo: limpio.includes('const a = 1;') };
})()`);
check(
  "el texto que se guarda NO lleva las estadisticas",
  r3.conStats === false,
);
check("y el codigo del modelo se conserva", r3.conservaCodigo === true);

// --- 4) La valla sin cerrar se detecta ----------------------------------
console.log("\n--- 4) El bloque de codigo sin cerrar ---\n");
const r4 = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const abierto = "\`\`\`html\\n<html><body>Hola</body></html>\\n\\nLas clases estan definidas.";
  const r = app.detectarCodigoIncompleto(abierto);
  const bien = app.detectarCodigoIncompleto("\`\`\`html\\n<html></html>\\n\`\`\`\\n\\nListo.");
  return { detecta: r.incompleto, detalle: r.detalle, falsoPositivo: bien.incompleto };
})()`);
check("un bloque abierto se marca como incompleto", r4.detecta === true, r4.detalle);
check("y uno cerrado bien NO se acusa", r4.falsoPositivo === false);

// --- 5) El chat individual y la sala -------------------------------------
if (cloud.length) {
  console.log("\n--- 5) El chat individual con un LLM cloud ---\n");
  const r5 = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const modelo = ${JSON.stringify(cloud[0])};
    const id = 'qa-e67-' + Date.now();
    const ahora = new Date().toISOString();
    const chat = {
      id, type: 'chat', isExpertRoom: false, title: 'QA E67',
      titleManuallySet: true, date: ahora, model: modelo,
      messages: [{ type: 'user', content: 'hola', timestamp: ahora }],
      attachments: [],
    };
    app.chats.unshift(chat);
    app.selectChat(id);
    await new Promise(r => setTimeout(r, 300));

    const t0 = performance.now();
    const largo = 'Explicacion.\\n\\n\\\`\\\`\\\`html\\n' + ('<p>linea de codigo</p>\\n'.repeat(1500)) + '\\\`\\\`\\\`';
    chat.messages.push({ type: 'ai', content: largo, model: modelo, timestamp: ahora });
    app.renderMessages(chat);
    const ms = performance.now() - t0;

    const el = document.querySelector('#messages-container');
    const enPantalla = el ? el.textContent.includes('linea de codigo') : false;
    const i = app.chats.findIndex(c => c.id === id);
    if (i >= 0) app.chats.splice(i, 1);
    return { ms: Math.round(ms), enPantalla };
  })()`);
  check(
    "pintar una respuesta de 59 000 chars tarda menos de 5 s",
    r5.ms < 5000,
    `${r5.ms} ms`,
  );
  check("y aparece en la pantalla", r5.enPantalla === true);

  console.log("\n--- 6) La sala de expertos cloud ---\n");
  const r6 = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const modelos = ${JSON.stringify(cloud.slice(0, 3))};
    if (modelos.length < 1) return { error: true };
    const id = 'qa-e67s-' + Date.now();
    const ahora = new Date().toISOString();
    const chat = {
      id, type: 'chat', isExpertRoom: true, title: 'QA E67 sala',
      titleManuallySet: true, date: ahora, models: modelos, model: modelos[0],
      messages: [{ type: 'user', content: 'Crea un juego.', timestamp: ahora }],
      attachments: [],
    };
    app.chats.unshift(chat);
    app.selectChat(id);
    await new Promise(r => setTimeout(r, 400));

    const t0 = performance.now();
    for (const m of modelos) {
      chat.messages.push({ type: 'ai', content: 'Explicacion.\\n\\n\\\`\\\`\\\`html\\n' + ('<p>codigo</p>\\n'.repeat(900)) + '\\\`\\\`\\\`', model: m, timestamp: ahora });
      app.renderMessages(chat);
      await new Promise(r => setTimeout(r, 60));
    }
    const ms = performance.now() - t0;
    const i = app.chats.findIndex(c => c.id === id);
    if (i >= 0) app.chats.splice(i, 1);
    return { ms: Math.round(ms), n: modelos.length };
  })()`);
  if (!r6.error) {
    check(
      "los participantes de la sala se pintan sin atascarse",
      r6.ms < 8000,
      `${r6.ms} ms para ${r6.n} respuestas largas`,
    );
  }
}

console.log(
  `\n${fallos === 0 ? "=== E67: todo en verde ===" : `=== E67: ${fallos} fallos ===`}`,
);
process.exit(fallos === 0 ? 0 : 1);

/**
 * E56: EVALUACION DEL COSTE DE RENDER.
 *
 * El render en vivo del mensaje es lo que congelaba la app: con un mensaje
 * de 60 000 chars (el caso de la QA del 02/12/2026) cada frame costaba
 * 153 ms (88 de resaltado, 44 de saneado y 13 de botones), y el hilo
 * principal acababa bloqueado 111 s en una sesion.
 *
 * Con E56 (el resaltado cacheado por contenido y el render troceado) el
 * frame cuesta ~4 ms. Esta prueba lo COMPRUEBA: si alguien vuelve a
 * meter el trabajo dentro del bucle, la prueba falla.
 *
 * Comprueba tres cosas:
 *
 *  1. El render en vivo de un mensaje largo (con un bloque de codigo
 *     enorme) no pasa de un umbral (40 ms: el ancho de banda del frame).
 *  2. El render troceado da EXACTAMENTE lo mismo que el render del texto
 *     entero (si no, el usuario veria algo distinto durante el streaming).
 *  3. El nombre del fichero que dice el modelo se conserva (el boton de
 *     descargar usa ese nombre, no "index.html").
 *
 * Ejecutar con: node tests/e2e/verify_coste_render_e56.mjs
 */
import fs from "node:fs";
import {
  APP_URL,
  connect,
  findTarget,
  launchChrome,
  sleep,
  waitFor,
} from "./helper_cdp.mjs";

// Si existen los chats exportados de la QA, se usan como texto real.
const CHATS =
  "/Users/quanium/Proyectos/MSN-AI/tmp_msn/logs_pruebas/msn-ai-chats-2026-12-02.json";
let textoReal = null;
try {
  const datos = JSON.parse(fs.readFileSync(CHATS, "utf8"));
  const chats = Array.isArray(datos) ? datos : datos.chats;
  for (const c of chats) {
    for (const m of c.messages || []) {
      const t = String(m.content || "");
      if (t.length > 40000 && t.includes("```")) {
        textoReal = t;
        break;
      }
    }
    if (textoReal) break;
  }
} catch (e) {
  textoReal = null;
}

const chrome = launchChrome();
if (!chrome) {
  console.log(
    "⚠️  No se encuentra Chrome/Chromium: prueba E2E omitida.\n" +
      "    Define CHROME_PATH con la ruta al ejecutable para ejecutarla.",
  );
  process.exit(0);
}
const cdp = await connect(await findTarget());

let fallos = 0;
function check(nombre, cond, detalle = "") {
  if (cond) console.log(`  ✅ ${nombre}${detalle ? ` — ${detalle}` : ""}`);
  else {
    fallos++;
    console.log(`  ❌ ${nombre}${detalle ? ` — ${detalle}` : ""}`);
  }
}

console.log("=== El render en vivo no puede volver a congelar la app (E56) ===\n");

await cdp.send("Page.navigate", { url: APP_URL });
await waitFor(
  cdp,
  `!!(window.msnai && window.msnai.availableModels && window.msnai.availableModels.length > 0)`,
  40000,
  "carga",
);
await sleep(1500);

// --- El texto de prueba ---------------------------------------------------
const r = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const prosa = 'Aqui va un parrafo de explicacion bastante largo del modelo, con texto que se parece al que escribe de verdad cuando explica cosas. '.repeat(120);
  const codigo = 'function ejemplo() {\\n' + Array.from({length: 400}, (_, i) => '  const valor' + i + ' = "dato ' + i + '";').join('\\n') + '\\n}';
  const sintetico = prosa + '\\n\\n' + '\`\`\`html\\n' + codigo + '\\n\`\`\`\\n\\n' + prosa;
  return { sintetico: sintetico.length };
})()`);

const texto = textoReal
  ? await cdp.evaluate(`window.__textoReal`)
  : null;

// Si hay un chat real de la QA, se usa; si no, el sintetico.
if (textoReal) {
  await cdp.evaluate(`window.__textoReal = ${JSON.stringify(textoReal)}; true;`);
}

// --- 1) El coste del render en vivo ----------------------------------------
const coste = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const texto = window.__textoReal || (function () {
    const prosa = 'Aqui va un parrafo de explicacion bastante largo del modelo, con texto que se parece al que escribe de verdad cuando explica cosas. '.repeat(120);
    const codigo = 'function ejemplo() {\\n' + Array.from({length: 400}, (_, i) => '  const valor' + i + ' = "dato ' + i + '";').join('\\n') + '\\n}';
    return prosa + '\\n\\n' + '\`\`\`html\\n' + codigo + '\\n\`\`\`\\n\\n' + prosa;
  })();

  // La primera vez (sin cache) y la segunda (con cache).
  const t0 = performance.now();
  app.renderMarkdownSafe(texto, false);
  const primera = performance.now() - t0;

  const t1 = performance.now();
  app.renderMarkdownSafe(texto, false);
  const segunda = performance.now() - t1;

  // Y el caso real: el modelo sigue escribiendo (el ultimo trozo cambia).
  const t2 = performance.now();
  app.renderMarkdownSafe(texto + String.fromCharCode(10, 10) + 'una linea mas', false);
  const escribiendo = performance.now() - t2;

  return { chars: texto.length, primera, segunda, escribiendo, trozos: app.dividirTextoEnTrozos(texto).map(t => t.length) };
})()`);

console.log(
  `  (mensaje de ${coste.chars} chars en ${coste.trozos.length} trozos ` +
    `[${coste.trozos.join(", ")}]: 1ª vez ${coste.primera.toFixed(0)} ms, ` +
    `con cache ${coste.segunda.toFixed(0)} ms, ` +
    `escribiendo ${coste.escribiendo.toFixed(0)} ms)\n`,
);

check(
  "el render en vivo (con la cache) no pasa de 40 ms",
  coste.segunda < 40,
  `${coste.segunda.toFixed(1)} ms`,
);
check(
  "y tampoco cuando el modelo sigue escribiendo",
  coste.escribiendo < 40,
  `${coste.escribiendo.toFixed(1)} ms`,
);
check(
  "el primer render (sin cache) tampoco se dispara",
  coste.primera < 400,
  `${coste.primera.toFixed(1)} ms`,
);

// --- 2) El render troceado es IGUAL al render entero ----------------------
const equivalencia = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const texto = window.__textoReal || (function () {
    const prosa = 'Aqui va un parrafo de explicacion bastante largo del modelo, con texto que se parece al que escribe de verdad cuando explica cosas. '.repeat(120);
    const codigo = 'function ejemplo() {\\n' + Array.from({length: 400}, (_, i) => '  const valor' + i + ' = "dato ' + i + '";').join('\\n') + '\\n}';
    return prosa + '\\n\\n' + '\`\`\`html\\n' + codigo + '\\n\`\`\`\\n\\n' + prosa;
  })();
  const entero = app.renderMarkdownNucleo(texto);
  const troceado = app.renderMarkdownSafe(texto, false);
  return {
    iguales: entero === troceado,
    lenEntero: entero.length,
    lenTroceado: troceado.length,
    pos: (function () {
      let i = 0;
      while (i < entero.length && entero[i] === troceado[i]) i++;
      return i;
    })(),
  };
})()`);

check(
  "el render troceado da EXACTAMENTE lo mismo que el entero",
  equivalencia.iguales,
  equivalencia.iguales
    ? `${equivalencia.lenTroceado} caracteres`
    : `difieren en la posicion ${equivalencia.pos} (${equivalencia.lenEntero} vs ${equivalencia.lenTroceado})`,
);

// --- 3) El nombre del fichero que dice el modelo se conserva --------------
const nombre = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const texto = 'Guardalo como simulador.html\\n\\n' + '\`\`\`html\\n<p>hola</p>\\n\`\`\`\\n\\n' +
    'Y despues algo mas de prosa para que el texto sea largo y se trocee en varios trozos, ' +
    'porque si no el troceado no se probaria de verdad. ' +
    'Repito un poco mas para que pase del minimo. '.repeat(30);
  const html = app.renderMarkdownSafe(texto, false);
  const d = document.createElement('div');
  d.innerHTML = html;
  const b = d.querySelector('.code-block-btn[data-name]');
  return {
    nombre: b ? b.getAttribute('data-name') : null,
    ext: b ? b.getAttribute('data-ext') : null,
    trozos: app.dividirTextoEnTrozos(texto).length,
  };
})()`);

check(
  "el boton de descarga usa el nombre que dice el modelo",
  nombre.nombre === "simulador" && nombre.ext === "html",
  `${nombre.nombre}.${nombre.ext} (${nombre.trozos} trozos)`,
);

console.log(
  `\n${fallos === 0 ? "✅" : "❌"} Coste de render: ${fallos === 0 ? "todo en verde" : `${fallos} fallos`}\n`,
);
process.exit(fallos === 0 ? 0 : 1);

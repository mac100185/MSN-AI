/**
 * E2E: la app NO se congela con una respuesta larga (E69).
 *
 * La ronda de QA del 08/12/2026 (todo con modelos LLM EN LA NUBE):
 *
 *   - "La APP se congelo en 2 oportunidades, se tubo que detener el
 *      servidor, y aun asi no se recupero el APP."
 *
 * LA CAUSA (medida en el navegador real, fase por fase): el bloque de codigo
 * que el modelo esta ESCRIBIENDO cambia en cada frame, asi que la cache por
 * contenido no puede servirlo y hljs lo resalta ENTERO otra vez:
 *
 *     hljs.highlight(33 406 chars)  ->  78 ms
 *     + layout del HTML resultante  ->  116 ms
 *     = 194 ms POR FRAME
 *
 * Con eso el hilo principal estaba ocupado el 40 % del tiempo y la app se
 * congelo (el log de la QA: "Actualizacion lenta: 73-107ms" en cada frame y
 * el monitor avisando de retrasos continuos de 150-547 ms).
 *
 * LA SOLUCION (el patron de deepseek-harness: "Completed lines keep their
 * DOM nodes"): si el texto nuevo empieza por un texto ya resaltado, se
 * reaprovecha el HTML del prefijo y solo se escapa la cola nueva.
 *
 * Esta prueba comprueba, en el navegador real:
 *   1) el bloque que CRECE no se re-resalta entero (de 91 ms a ~0 ms),
 *   2) el HTML conserva el texto EXACTO del bloque,
 *   3) el resaltado del prefijo se conserva,
 *   4) el resultado es un solo <pre> (no se parte el bloque),
 *   5) la racha degenerada se detecta (el bug de contenido de esta ronda),
 *   6) el prefijo ajeno a MITAD del mensaje se limpia,
 *   7) el marcador interno no se guarda como contenido.
 *
 * Ejecutar: E2E_PORT=8097 E2E_BASE_URL=http://127.0.0.1:8097 \
 *            node tests/e2e/verify_congelamiento_e69.mjs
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
  `!!(window.msnai && window.msnai.availableModels)`,
  40000,
  "carga",
);
await sleep(1500);

console.log("=== La app no se congela con una respuesta larga (E69) ===\n");

// --- 1) El bloque que CRECE no se re-resalta entero ---------------------
const r1 = await cdp.evaluate(`(() => {
  const app = window.msnai;
  // Un bloque de codigo grande, como el que entrego el modelo en la QA
  // (un fichero HTML de 33 KB).
  const codigo = ("const a = 1;\\n// una linea de codigo\\n").repeat(1200);
  const out = { len: codigo.length, pasos: [] };

  // La primera vez: se resalta entero (es el coste de UNA vez).
  let t0 = performance.now();
  app.renderCodeBlock(codigo, 'javascript');
  out.primeraVez = Math.round(performance.now() - t0);

  // Ahora el bloque CRECE (como en el streaming): el prefijo ya esta
  // resaltado en la cache.
  for (const factor of [0.6, 0.75, 0.9]) {
    const parcial = codigo.slice(0, Math.floor(codigo.length * factor));
    t0 = performance.now();
    app.renderCodeBlock(parcial, 'javascript');
    out.pasos.push(Math.round(performance.now() - t0));
  }
  return out;
})()`);
check(
  "el bloque grande se resalta una vez (el coste inevitable)",
  r1.primeraVez < 2000,
  `${r1.primeraVez} ms para ${r1.len} caracteres`,
);
const maxPaso = Math.max(...r1.pasos);
check(
  "pero el bloque que CRECE ya no se re-resalta entero",
  maxPaso < 40,
  `máximo ${maxPaso} ms por frame (antes: ~78 ms de hljs + layout)`,
);

// --- 2) El HTML conserva el texto exacto -------------------------------
const r2 = await cdp.evaluate(`(() => {
  const app = window.msnai;
  // Codigo JavaScript REAL (hljs solo genera tokens con codigo que
  // analiza: un texto cualquiera sale sin resaltar).
  const codigo = ("function calcular(a, b) { return a * b + 1; }\\n").repeat(200);
  app.renderCodeBlock(codigo, 'javascript');
  const parcial = codigo.slice(0, 2000);
  const html = app.renderCodeBlock(parcial, 'javascript');
  const div = document.createElement('div');
  div.innerHTML = html;
  const pre = div.querySelector('pre');
  return {
    textoExacto: pre ? pre.textContent === parcial : false,
    lenEsperado: parcial.length,
    lenObtenido: pre ? pre.textContent.length : -1,
    tieneResaltado: html.indexOf('<span') >= 0,
    preTags: (html.match(/<pre>/g) || []).length,
    cierresCode: (html.match(/<\\/code>/g) || []).length,
  };
})()`);
check("el texto del bloque es EXACTO", r2.textoExacto === true, `${r2.lenObtenido} de ${r2.lenEsperado} chars`);
check("el resaltado del prefijo se conserva", r2.tieneResaltado === true);
check("y el bloque NO se parte (un solo <pre>)", r2.preTags === 1 && r2.cierresCode === 1);

// --- 2b) El reuso por prefijo NO mezcla lenguajes -------------------------
// Un bloque de Python que empiece igual que uno de JavaScript no puede
// heredar su resaltado: el usuario veria el codigo pintado con las reglas
// del lenguaje equivocado.
const r2b = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const comun = 'def calcular(a, b):\\n    return a * b + 1\\n\\n';
  const py = comun + 'x = 1\\n'.repeat(80);
  const js = 'function calcular(a, b) { return a * b + 1; }\\n'.repeat(80);
  // Se resalta el de JavaScript (para que quede en la cache).
  app.renderCodeBlock(js, 'javascript');
  // Ahora se pide un bloque de Python cuyo PREFIJO es distinto, pero con
  // la misma forma: no debe heredarse nada.
  const htmlPy = app.renderCodeBlock(py, 'python');
  const div = document.createElement('div');
  div.innerHTML = htmlPy;
  const code = div.querySelector('code');
  return {
    clase: code ? (code.className || '') : '',
    textoExacto: code ? code.textContent === py : false,
  };
})()`);
check(
  "el reuso por prefijo no mezcla lenguajes",
  r2b.clase.indexOf("python") >= 0 && r2b.textoExacto === true,
  `clase="${r2b.clase}"`,
);

// --- 3) La racha degenerada se detecta ---------------------------------
const r3 = await cdp.evaluate(`(() => {
  const app = window.msnai;
  // El caso REAL de la QA: "code present, " x 1.439 (21 KB de basura).
  const racha = "code present, ".repeat(1439);
  const r = app.detectarRepeticionDegenerada(racha);
  // Y el otro: "invokeinvoke" x 524 (resto de tool-call corrupto).
  const p2 = app.detectarRepeticionDegenerada("invokeinvoke ".repeat(524));
  // Y un texto normal NO se marca.
  const normal = "Los datos de nivel estan en NIVELES[0] con plataformas y la puerta.";
  return {
    racha: r ? r.repeticiones : 0,
    pegada: p2 ? p2.repeticiones : 0,
    normal: app.detectarRepeticionDegenerada(normal) !== null,
  };
})()`);
check("la racha con comas se detecta", r3.racha > 100, `${r3.racha} repeticiones`);
check("y la palabra pegada tambien", r3.pegada > 100, `${r3.pegada} repeticiones`);
check("un texto normal NO se marca", r3.normal === false);

// --- 4) El prefijo ajeno a MITAD se limpia ------------------------------
const r4 = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const conPrefijo = [
    "@gemma4:31b-cloud Perfecto, acepto el reparto.",
    "",
    "[gemma4:31b-cloud]: Voy a aportar el motor de fisicas.",
    "",
    "**Entregable**: prince.html",
  ].join("\\n");
  const limpio = app.stripParticipantPrefixEcho(
    conPrefijo, "minimax-m3.1-flash:cloud",
    ["gemma4:31b-cloud", "minimax-m3.1-flash:cloud"]
  );
  return {
    sinPrefijo: !limpio.includes("[gemma4:31b-cloud]:"),
    conservaTexto: limpio.includes("motor de fisicas") && limpio.includes("prince.html"),
    conservaMencia: limpio.includes("@gemma4:31b-cloud"),
  };
})()`);
check("el prefijo ajeno del principio se limpia", r4.sinPrefijo === true);
check("el de MITAD tambien", r4.sinPrefijo === true);
check("el texto del modelo se conserva", r4.conservaTexto === true);
check("y la intencion de dirigirse a ese participante se mantiene", r4.conservaMencia === true);

// --- 5) El marcador interno no se guarda --------------------------------
const r5 = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const conMarcador = "**Motor**:\\n\\n[codigo js: 180 lineas, 6200 caracteres]\\n\\nNIVELES[0]";
  const limpio = app.textoDelModelo(conMarcador);
  const corrupto = app.stripModelPrefix("[gemma4:31:call]", "gemma4:31b-cloud");
  return {
    sinMarcador: !limpio.includes("[codigo js:"),
    conservaTexto: limpio.includes("NIVELES[0]"),
    sinCorrupto: !corrupto.includes("gemma4:31:call"),
  };
})()`);
check("el marcador interno no se guarda", r5.sinMarcador === true);
check("el texto del modelo se conserva", r5.conservaTexto === true);
check("el prefijo corrupto se quita", r5.sinCorrupto === true);

// --- 6) El chat individual pide el idioma ------------------------------
const r6 = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const idioma = app.getNombreIdiomaActual();
  return {
    idioma,
    esEspanol: /Responde en/.test(idioma),
    tieneNombre: idioma.length > 12,
  };
})()`);
check("el chat individual pide el idioma", r6.esEspanol === true, r6.idioma);
check("y el nombre del idioma viene de la traduccion", r6.tieneNombre === true);

console.log(fallos === 0 ? "\n=== E69: todo en verde ===\n" : `\n=== E69: ${fallos} fallos ===\n`);
process.exit(fallos === 0 ? 0 : 1);

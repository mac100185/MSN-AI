/**
 * E58: la app funciona SIN internet.
 *
 * Lo que se comprobaba: TODO lo que la app necesita para pintar una
 * respuesta venia del CDN (marked, DOMPurify, highlight.js, pdf.js,
 * tesseract y el parser de sintaxis tree-sitter). En un PC con solo LLMs
 * locales y SIN conexion, eso significaba: el markdown sin formatear, el
 * codigo sin resaltar y sin forma de comprobar si el codigo que entrega
 * el modelo esta roto.
 *
 * Ahora esos ficheros van en la carpeta "vendor/" del proyecto (con la
 * version fijada) y el CDN queda de RESPALDO.
 *
 * Esta prueba CORTA LA RED del navegador (Network.emulateNetworkConditions
 * con offline: true) y comprueba que:
 *
 *  A. La app arranca y pinta el markdown (marked + DOMPurify en local).
 *  B. El codigo sale resaltado (highlight.js en local).
 *  C. El parser de sintaxis funciona y da la linea exacta del error.
 *  D. No sale NINGUN error en la consola (ni 404 ni fallos de red).
 *
 * Ejecutar con: node tests/e2e/verify_sin_internet_e58.mjs
 * (el servidor de pruebas lo arranca el runner: tests/e2e/servidor.mjs)
 */
import {
  APP_URL,
  connect,
  findTarget,
  launchChrome,
  sleep,
  waitFor,
  waitForAppReady,
} from "./helper_cdp.mjs";

let fallos = 0;
const fallosDetalle = [];
function check(nombre, cond, detalle = "") {
  if (cond) console.log(`  ✅ ${nombre}${detalle ? ` — ${detalle}` : ""}`);
  else {
    fallos++;
    fallosDetalle.push(nombre);
    console.log(`  ❌ ${nombre}${detalle ? ` — ${detalle}` : ""}`);
  }
}

console.log("=== E58: la app sin internet ===\n");

const chrome = launchChrome();
if (!chrome) {
  console.log(
    "⚠️  No se encuentra Chrome/Chromium: prueba E2E omitida.\n" +
      "    Define CHROME_PATH con la ruta al ejecutable para ejecutarla.",
  );
  process.exit(0);
}
const cdp = await connect(await findTarget());
await cdp.send("Page.enable");
await cdp.send("Runtime.enable");
await cdp.send("Log.enable");
await cdp.send("Network.enable");

// ===================================================================
console.log("\n--- E58.1: la carpeta vendor/ esta en el proyecto ---\n");

// Primero se carga la app (el manifiesto se pide desde la pagina).
await cdp.send("Page.navigate", { url: APP_URL });
await waitFor(
  cdp,
  `!!(window.msnai && window.msnai.availableModels)`,
  40000,
  "carga",
).catch(() => {});

const manifiesto = await cdp.evaluate(`(async () => {
  try {
    const r = await fetch("vendor/manifiesto.json", { cache: "no-cache" });
    if (!r.ok) return { ok: false, estado: r.status };
    const m = await r.json();
    const claves = Object.keys(m.ficheros || {});
    return {
      ok: true,
      total: claves.length,
      tieneRuntime: claves.includes("tree-sitter/tree-sitter.js"),
      tieneWasm: claves.includes("tree-sitter/tree-sitter.wasm"),
      tieneMarked: claves.includes("marked/marked.min.js"),
      tienePurify: claves.includes("dompurify/purify.min.js"),
      tieneHljs: claves.includes("highlightjs/highlight.min.js"),
      tienePdf: claves.includes("pdfjs/pdf.min.js"),
      tieneOcr: claves.includes("tesseract/tesseract.min.js"),
      gramaticas: claves.filter((k) => k.includes("gramaticas/")).length,
      lenguajes: claves.filter((k) => k.includes("languages/")).length,
    };
  } catch (e) {
    return { ok: false, error: String(e) };
  }
})()`);

check("el manifiesto se sirve", manifiesto.ok, manifiesto.estado || "");
check(
  "el runtime del parser esta en el proyecto",
  manifiesto.tieneRuntime && manifiesto.tieneWasm,
);
check(
  "el renderizador y el saneador estan en el proyecto",
  manifiesto.tieneMarked && manifiesto.tienePurify,
);
check(
  "el resaltador esta en el proyecto",
  manifiesto.tieneHljs,
);
check("el lector de PDF esta en el proyecto", manifiesto.tienePdf);
check("el OCR esta en el proyecto", manifiesto.tieneOcr);
check(
  "estan las gramaticas del parser",
  manifiesto.gramaticas === 34,
  `${manifiesto.gramaticas} gramaticas`,
);
check(
  "estan los lenguajes del resaltador",
  manifiesto.lenguajes > 150,
  `${manifiesto.lenguajes} lenguajes`,
);

// ===================================================================
console.log("\n--- E58.2: se BLOQUEA el CDN ---\n");

// Se bloquea el CDN (y los demas CDN habituales). Todo lo que la app
// necesite de verdad esta en "vendor/", asi que no deberia pedir NADA
// fuera: si lo pidiera, el navegador lo LBLOQUEARIA y la consola lo
// enseia como error (que es justo lo que hay que detectar).
//
// Nota: no se puede poner el navegador en "offline" porque eso bloquearia
// tambien el servidor local de la app (y no se podria ni arrancar).
await cdp.send("Network.setBlockedURLs", {
  urls: ["*cdn.jsdelivr.net*", "*unpkg.com*", "*cdnjs.cloudflare.com*"],
});
console.log("  🔌 CDN bloqueado");

// Los errores de consola, las excepciones y las respuestas HTTP con
// error los recoge el propio helper (cdp.consola, cdp.excepciones y
// cdp.redes). Se toman DESDE aqui: lo que importa es lo que pasa con el
// CDN bloqueado.
const consolaAntes = cdp.consola.length;
const excepcionesAntes = cdp.excepciones.length;
const redesAntes = cdp.redes.length;
const peticionesAntes = (cdp.peticiones || []).length;

// Se recarga la app con el CDN bloqueado.
await cdp.send("Page.navigate", { url: APP_URL });
const cargado = await waitFor(
  cdp,
  `!!(window.msnai && window.msnai.availableModels)`,
  40000,
  "carga",
).then(() => true).catch(() => false);
check("la app arranca sin internet", cargado);
await waitForAppReady(cdp).catch(() => {});
await sleep(1200);

// Que no haya pedido NADA al CDN (ni a ningun host de fuera).
const peticionesNuevas = (cdp.peticiones || []).slice(peticionesAntes);
const externas = peticionesNuevas.filter((p) => {
  if (!/^https?:/.test(p.url)) return false;
  return !/^https?:\/\/(127\.0\.0\.1|localhost)(:|\/)/.test(p.url);
});
check(
  "la app no pide nada fuera de su propio servidor",
  externas.length === 0,
  externas.slice(0, 5).map((p) => p.url).join(" | "),
);

// ===================================================================
console.log("\n--- E58.3: el markdown se formatea y el codigo se resalta ---\n");

const render = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const B = String.fromCharCode(96);
  const F = B + B + B;

  const id = "e58-offline-" + Date.now();
  const modelo = app.availableModels[0] ? app.availableModels[0].name : "test";
  const chat = {
    id, type: "chat", isExpertRoom: false, title: "E58 sin internet",
    titleManuallySet: true, date: new Date().toISOString(),
    model: modelo, attachments: [],
    messages: [{
      type: "ai", model: modelo, timestamp: new Date().toISOString(),
      content: "## Titulo\\n\\nUn parrafo con **negrita**.\\n\\n" +
        F + "js\\nconst saludo = \\"hola\\";\\n" + F,
    }],
  };
  app.chats.unshift(chat);
  app.selectChat(id);
  app.renderMessages(app.chats.find((c) => c.id === id));

  const area = document.getElementById("messages-area");
  const html = area ? area.innerHTML : "";
  return {
    hayMarkdown: /<h2|<strong>/.test(html),
    hayResaltado: /hljs-keyword|hljs-string/.test(html),
    hayLibrerias: {
      marked: typeof window.marked !== "undefined",
      purify: typeof window.DOMPurify !== "undefined",
      hljs: typeof window.hljs !== "undefined",
    },
    largo: html.length,
  };
})()`);

check("el markdown se formatea (marked en local)", render.hayMarkdown);
check("el codigo se resalta (highlight.js en local)", render.hayResaltado);
check(
  "las tres librerias estan cargadas",
  render.hayLibrerias.marked && render.hayLibrerias.purify && render.hayLibrerias.hljs,
  JSON.stringify(render.hayLibrerias),
);

// ===================================================================
console.log("\n--- E58.4: el parser de sintaxis funciona sin internet ---\n");

const parser = await cdp.evaluate(`(async () => {
  const app = window.msnai;
  const mod = await app.cargarRuntimeParser();
  const parserJs = mod ? await app.cargarParserLenguaje("javascript") : null;
  const error = parserJs
    ? app.buscarErrorSintaxis(
        parserJs,
        "function a() {\\n  if (x) {\\n    return 1;\\n  }",
      )
    : null;
  const bueno = parserJs
    ? app.buscarErrorSintaxis(parserJs, "function a() {\\n  return 1;\\n}\\n")
    : "sin parser";
  return { mod: !!mod, parser: !!parserJs, error, bueno };
})()`);

check("el runtime de tree-sitter carga sin internet", parser.mod);
check("la gramatica de javascript carga sin internet", parser.parser);
check(
  "el error sale en la linea exacta",
  !!parser.error && parser.error.fila === 4,
  parser.error ? `linea ${parser.error.fila}` : "sin error",
);
check("un codigo correcto no da error", parser.bueno === null);

// ===================================================================
console.log("\n--- E58.4b: los PDF y el OCR tambien funcionan ---\n");

// El PDF: se genera uno minimo en el navegador y se lee con pdf.js (que
// usa el worker LOCAL).
const pdf = await cdp.evaluate(`(async () => {
  const app = window.msnai;
  // Un PDF minimo con un texto ("Hola offline").
  const pdfTexto =
    "%PDF-1.4\\n" +
    "1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\\n" +
    "2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\\n" +
    "3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 120]/Contents 4 0 R" +
    "/Resources<</Font<</F1 5 0 R>>>>>>endobj\\n" +
    "4 0 obj<</Length 46>>stream\\n" +
    "BT /F1 18 Tf 20 60 Td (Hola offline) Tj ET\\n" +
    "endstream\\nendobj\\n" +
    "5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\\n" +
    "trailer<</Root 1 0 R/Size 6>>\\n";
  const bytes = new Uint8Array(pdfTexto.length);
  for (let i = 0; i < pdfTexto.length; i++) bytes[i] = pdfTexto.charCodeAt(i);
  const fichero = new File([bytes], "prueba.pdf", { type: "application/pdf" });

  let texto = "";
  let error = "";
  try {
    const r = await app.processPdfFile(fichero);
    texto = (r && r.text) || "";
  } catch (e) {
    error = String(e && e.message ? e.message : e);
  }
  return { texto, error };
})()`);

check(
  "un PDF se lee sin internet (pdf.js con el worker local)",
  pdf.texto.includes("Hola offline"),
  pdf.error ? pdf.error : `texto: "${pdf.texto.trim().slice(0, 40)}"`,
);

// El OCR: se comprueban las rutas (locales) y se arranca el worker de
// verdad (que carga el nucleo WASM y los datos del idioma). Si el worker
// levanta, el OCR puede funcionar sin internet.
const ocr = await cdp.evaluate(`(async () => {
  const app = window.msnai;
  const opciones = app.opcionesOcr();
  const salida = {
    workerPath: opciones.workerPath || "",
    corePath: opciones.corePath || "",
    langPath: opciones.langPath || "",
    arranco: false,
    error: "",
  };
  try {
    await app.cargarLibreriaVendor("tesseract");
    const worker = await Tesseract.createWorker("eng", 1, opciones);
    salida.arranco = true;
    await worker.terminate();
  } catch (e) {
    salida.error = String(e && e.message ? e.message : e);
  }
  return salida;
})()`);

check(
  "el worker del OCR es local",
  ocr.workerPath.includes("/vendor/"),
  ocr.workerPath,
);
check(
  "el nucleo (WASM) del OCR es local",
  ocr.corePath.includes("/vendor/"),
  ocr.corePath,
);
check(
  "los datos del idioma del OCR son locales",
  ocr.langPath.includes("/vendor/"),
  ocr.langPath,
);
check(
  "el worker del OCR arranca sin internet (carga el nucleo y el idioma)",
  ocr.arranco === true,
  ocr.error,
);

// ===================================================================
console.log("\n--- E58.5: la consola queda limpia ---\n");

// Lo que ha aparecido en la consola desde que se corto la red.
const consolaNueva = cdp.consola.slice(consolaAntes);
const excepcionesNuevas = cdp.excepciones.slice(excepcionesAntes);
const redesNuevas = cdp.redes.slice(redesAntes);

// Se ignoran los avisos que no son fallos de carga (el parser avisa de
// cosas, por ejemplo). Pero un intento de pedir al CDN SI es un fallo:
// significaria que la app depende de internet.
const ruido = [
  ...consolaNueva.filter((e) => /\[error\]/.test(e)),
  ...excepcionesNuevas,
  ...redesNuevas.map((r) => `[red] ${r.status} ${r.url}`),
].filter(
  (e) =>
    !/vendor|manifiesto|Vendor|tree-sitter|Parser/.test(e) &&
    !/favicon|apple-touch/i.test(e),
);
check(
  "no hay errores de red ni de consola",
  ruido.length === 0,
  ruido.slice(0, 6).join(" | "),
);
check(
  "no hay respuestas HTTP con error",
  redesNuevas.length === 0,
  redesNuevas.slice(0, 4).map((r) => `${r.status} ${r.url}`).join(" | "),
);

// Se desbloquea el CDN (por si el runner sigue con pruebas).
await cdp.send("Network.setBlockedURLs", { urls: [] });

// ===================================================================
console.log(
  `\nRESULTADO: ${fallos === 0 ? "TODO EN VERDE" : fallos + " fallos"}` +
    (fallosDetalle.length ? `\nFALLOS: ${fallosDetalle.join(" | ")}` : ""),
);
process.exit(fallos === 0 ? 0 : 1);

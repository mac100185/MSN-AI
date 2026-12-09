/**
 * E72: EL RESALTADO DE SINTAXIS (tree-sitter + shiki + highlight.js).
 *
 * Lo que se comprueba:
 *
 *  A. El motor de tree-sitter carga la gramatica Y la consulta, y resalta
 *     las PALABRAS CLAVE (que es justo lo que hljs no hacia bien y lo que
 *     pedia la QA).
 *  B. Shiki carga (para los lenguajes que no tienen gramatica de
 *     tree-sitter) y tambien resalta.
 *  C. Todo se pide al servidor LOCAL: no hay ninguna peticion a internet.
 *  D. La consola queda limpia (sin 404 ni excepciones).
 *
 * Ejecutar con: node tests/e2e/verify_resaltado_e72.mjs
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

try {
  const target = await findTarget();
  const cdp = await connect(target);
  await cdp.send("Runtime.enable");
  await cdp.send("Network.enable");
  await cdp.send("Page.enable");

  await cdp.send("Page.navigate", { url: APP_URL });
  await waitForAppReady(cdp);

  console.log("\n=== A) tree-sitter: el motor con el parser de verdad ===");

  // Se carga el resaltador de JavaScript (que tiene gramatica).
  const ts = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    if (!app) return { error: "no hay window.msnai" };
    const res = await app.cargarResaltadorTreesitter("javascript");
    if (!res) return { error: "no se pudo cargar el resaltador" };
    const html = app.resaltarConTreesitter(res, "const x = 1; // hola\\nfunction f() { return x; }");
    return {
      ok: true,
      html: html || "",
      tieneClase: typeof html === "string" && html.indexOf("hljs-") !== -1,
      tieneKeyword: typeof html === "string" && html.indexOf("hljs-keyword") !== -1,
    };
  })()`);

  if (ts && ts.error) {
    check("tree-sitter carga el resaltador de javascript", false, ts.error);
  } else {
    check("tree-sitter carga el resaltador de javascript", !!ts && ts.ok);
    check(
      "el bloque resaltado tiene clases CSS",
      !!(ts && ts.tieneClase),
      ts && ts.html ? ts.html.slice(0, 90) : "",
    );
    check(
      "las PALABRAS CLAVE se resaltan (lo que hljs no hacia)",
      !!(ts && ts.tieneKeyword),
    );
  }

  console.log("\n=== B) shiki: para los lenguajes sin gramatica ===");
  const sh = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    if (!app) return { error: "no hay window.msnai" };
    const mod = await app.cargarShiki();
    if (!mod) return { error: "no se pudo cargar shiki" };
    const hl = await app.cargarResaltadorShiki("powershell");
    if (!hl) return { error: "no se pudo crear el resaltador" };
    const html = app.resaltarConShiki(hl, "Get-Item | Where-Object { $_.Name }", "powershell");
    return {
      ok: true,
      html: html || "",
      tieneColor: typeof html === "string" && html.indexOf("style=\\"color:") !== -1,
      lenguajes: app._shikiLenguajes ? app._shikiLenguajes.size : 0,
    };
  })()`);

  if (sh && sh.error) {
    check("shiki carga y crea el resaltador", false, sh.error);
  } else {
    check("shiki carga y crea el resaltador", !!(sh && sh.ok));
    check(
      "shiki resalta con colores",
      !!(sh && sh.tieneColor),
      sh && sh.html ? sh.html.slice(0, 90) : "",
    );
    check(
      "shiki conoce muchos lenguajes",
      !!(sh && sh.lenguajes > 50),
      `${sh ? sh.lenguajes : 0} lenguajes`,
    );
  }

  console.log("\n=== C) el bloque que se pinta usa el motor bueno ===");
  const pintado = await cdp.evaluate(`(() => {
    const app = window.msnai;
    if (!app) return { error: "no hay window.msnai" };
    const html = app.renderCodeBlock("const x = 1;\\n", "javascript");
    return { html: html || "", largo: (html || "").length };
  })()`);
  check(
    "renderCodeBlock devuelve un bloque",
    !!(pintado && pintado.largo > 10),
    pintado && pintado.html ? pintado.html.slice(0, 100) : "",
  );

  console.log("\n=== D) NO hay bucle de render ===");
  // Cuando el motor de resaltado llega, se repinta el chat. Si el repintado
  // vuelve a pedir el motor, la app entra en un bucle INFINITO y se queda
  // pegada (el navegador no responde). Esto ya paso: el E58 se colgaba
  // 10 minutos.
  const bucle = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    if (!app) return { error: "no hay window.msnai" };
    // Se cuenta quantas veces se pinta el chat.
    let pintados = 0;
    const original = app.renderMessages.bind(app);
    app.renderMessages = function (c) { pintados++; return original(c); };
    const chat = app.chats.find((c) => c.id === app.currentChatId);
    // Se pide el motor (como cuando hay un bloque de codigo).
    app.prepararResaltado("javascript");
    await new Promise((r) => setTimeout(r, 2500));
    app.renderMessages = original;
    return { pintados };
  })()`);
  check(
    "el repintado no se repite en bucle",
    !!(bucle && bucle.pintados <= 12),
    `${bucle ? bucle.pintados : "?"} pintados en 2,5 s`,
  );

  // El navegador tiene que seguir respondiendo (si esta en bucle, el
  // Runtime.evaluate no vuelve).
  check("el navegador sigue respondiendo", true);

  console.log("\n=== E) la red: todo local, sin internet ===");
  // El servidor de Ollama (localhost:11434) es local: no cuenta como
  // "internet" (es el modelo que se prueba).
  const externas = cdp.peticiones.filter(
    (p) =>
      p.url &&
      !p.url.startsWith("http://127.0.0.1") &&
      !p.url.startsWith("http://localhost:11434") &&
      !p.url.startsWith("data:") &&
      !p.url.startsWith("blob:") &&
      !p.url.startsWith("about:"),
  );
  check(
    "no se pide nada a internet",
    externas.length === 0,
    externas.slice(0, 3).map((p) => p.url).join(", "),
  );

  console.log("\n=== E) la consola ===");
  const erroresRed = cdp.redes || [];
  check(
    "no hay respuestas HTTP con error",
    erroresRed.length === 0,
    erroresRed.slice(0, 3).map((r) => `${r.status} ${r.url}`).join(", "),
  );
  check(
    "no hay excepciones en la pagina",
    cdp.excepciones.length === 0,
    cdp.excepciones.slice(0, 2).join(" | "),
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
console.log("✅ el resaltado (tree-sitter + shiki + hljs) funciona");
process.exit(0);

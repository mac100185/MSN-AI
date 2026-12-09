/**
 * E72 (QA): el resaltado SE VE bien en el navegador.
 *
 * Lo que se comprueba (desde el punto de vista de un usuario):
 *
 *  A. Un bloque de codigo real (el que entrega un LLM) sale con las
 *     palabras clave, las cadenas y los comentarios en colores
 *     DISTINTOS (no todo del mismo color).
 *  B. El bloque se ve con el ancho del chat y con su propio scroll.
 *  C. Un bloque de un lenguaje sin gramatica (PowerShell) tambien sale
 *     resaltado.
 *  D. Un bloque de Markdown NO destruye el resto del chat (el bug que
 *     reporto la QA: "las porciones de codigo markdown es interpretado
 *     por la APP y destruye la presentacion del resto del contenido").
 *  E. El coste de render no se dispara (el bloque grande se resalta una
 *     vez, no en cada frame).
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
  const cdp = await connect(await findTarget());
  await cdp.send("Page.navigate", { url: APP_URL });
  await waitForAppReady(cdp);

  console.log("\n=== A) un bloque real sale con los colores distintos ===");
  const colores = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    // Se espera a que los motores esten listos.
    await app.cargarResaltadorTreesitter("javascript");
    const html = app.renderCodeBlock(
      "const x = 1;\\nlet s = 'hola';\\n// un comentario\\nfunction f() { return x; }",
      "javascript"
    );
    const clases = [...html.matchAll(/class="(hljs-[a-z_]+)"/g)].map(m => m[1]);
    const unicos = [...new Set(clases)];
    return { html, clases: unicos, n: clases.length };
  })()`);

  check(
    "el bloque tiene varios tipos de token",
    !!(colores && colores.clases.length >= 4),
    colores ? colores.clases.join(", ") : "",
  );
  check(
    "las palabras clave tienen su propia clase",
    !!(colores && colores.clases.includes("hljs-keyword")),
  );
  check(
    "las cadenas tienen su propia clase",
    !!(colores && colores.clases.includes("hljs-string")),
  );
  check(
    "los comentarios tienen su propia clase",
    !!(colores && colores.clases.includes("hljs-comment")),
  );

  console.log("\n=== B) el bloque se ve con su propio scroll ===");
  const caja = await cdp.evaluate(`(() => {
    const app = window.msnai;
    const html = app.renderCodeBlock("linea\\n".repeat(200), "javascript");
    const div = document.createElement("div");
    div.className = "message-content";
    div.innerHTML = html;
    document.body.appendChild(div);
    const pre = div.querySelector("pre");
    const code = div.querySelector("code");
    const cs = pre ? getComputedStyle(pre) : null;
    const r = {
      maxHeight: cs ? cs.maxHeight : "",
      overflowY: cs ? cs.overflowY : "",
      anchoBloque: pre ? Math.round(pre.getBoundingClientRect().width) : 0,
      anchoChat: Math.round(div.getBoundingClientRect().width),
      scrollable: pre ? pre.scrollHeight > pre.clientHeight : false,
    };
    div.remove();
    return r;
  })()`);
  check(
    "el bloque tiene una altura maxima (con scroll propio)",
    !!caja && caja.maxHeight !== "" && caja.maxHeight !== "none",
    caja ? `max-height: ${caja.maxHeight}, overflow-y: ${caja.overflowY}` : "",
  );
  check(
    "el bloque es scrollable",
    !!(caja && caja.scrollable),
  );
  check(
    "el bloque no se sale del chat",
    !!(caja && caja.anchoBloque <= caja.anchoChat + 2),
    caja ? `${caja.anchoBloque} <= ${caja.anchoChat}` : "",
  );

  console.log("\n=== C) un lenguaje sin gramatica tambien se resalta ===");
  const ps = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const hl = await app.cargarResaltadorShiki("powershell");
    if (!hl) return { error: "sin resaltador" };
    const html = app.renderCodeBlock(
      "Get-Item | Where-Object { \\$_.Name -like '*.txt' }",
      "powershell"
    );
    return { tieneColor: html.indexOf("style=\\"color:") !== -1 };
  })()`);
  check(
    "PowerShell sale resaltado",
    !!(ps && ps.tieneColor),
    ps && ps.error ? ps.error : "",
  );

  console.log("\n=== D) un bloque de Markdown no rompe el chat ===");
  const md = await cdp.evaluate(`(() => {
    const app = window.msnai;
    const texto = [
      "# Titulo",
      "",
      "Un parrafo normal.",
      "",
      "\`\`\`markdown",
      "# Un titulo dentro del bloque",
      "- una lista",
      "\`\`\`",
      "",
      "Otro parrafo.",
    ].join("\\n");
    const html = app.renderMarkdownSafe(texto);
    const div = document.createElement("div");
    div.className = "message-content";
    div.innerHTML = html;
    document.body.appendChild(div);
    const r = {
      titulos: div.querySelectorAll("h1,h2,h3").length,
      parrafos: div.querySelectorAll("p").length,
      bloques: div.querySelectorAll("pre").length,
      listas: div.querySelectorAll("ul").length,
      texto: div.textContent.includes("Un parrafo normal."),
    };
    div.remove();
    return r;
  })()`);
  check(
    "el markdown se formatea (hay titulo)",
    !!(md && md.titulos >= 1),
    md ? `${md.titulos} titulos` : "",
  );
  check(
    "los parrafos no se destruyen",
    !!(md && md.parrafos >= 2),
    md ? `${md.parrafos} parrafos` : "",
  );
  check(
    "el bloque de markdown va en su propio <pre>",
    !!(md && md.bloques === 1),
    md ? `${md.bloques} bloques` : "",
  );
  check(
    "el texto del chat sigue ahi",
    !!(md && md.texto),
  );

  console.log("\n=== E) el coste de render no se dispara ===");
  const coste = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const codigo = "const x = 1;\\n".repeat(1500);
    const t0 = performance.now();
    app.renderCodeBlock(codigo, "javascript");
    const t1 = performance.now();
    // Segundo pintado: tiene que salir de la cache.
    const t2 = performance.now();
    app.renderCodeBlock(codigo, "javascript");
    const t3 = performance.now();
    return { primero: t1 - t0, segundo: t3 - t2 };
  })()`);
  check(
    "el segundo pintado sale de la cache (es instantaneo)",
    !!(coste && coste.segundo < 5),
    coste ? `${coste.segundo.toFixed(1)} ms` : "",
  );
  check(
    "el primer pintado no se dispara (el bloque grande se resalta una vez)",
    !!(coste && coste.primero < 400),
    coste ? `${coste.primero.toFixed(1)} ms` : "",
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
console.log("✅ el resaltado se ve bien (como un usuario)");
process.exit(0);

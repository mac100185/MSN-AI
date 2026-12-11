/**
 * E79 (E2E): el bloque de codigo con un "<script>" NO se queda sin palabras
 * clave, ni en la sala ni en el chat individual.
 *
 * Es la carrera del bug: el render EN VIVO reutiliza el HTML del prefijo
 * (para que el frame sea barato) y deja la cola nueva sin resaltar; ese
 * HTML "a medias" se guardaba en la cache de trozos y el render FINAL lo
 * reutilizaba.
 */
import {
  APP_URL,
  connect,
  findTarget,
  launchChrome,
  sleep,
  waitForAppReady,
} from "./helper_cdp.mjs";

function simulador() {
  const partes = [];
  for (let i = 0; i < 12; i++) {
    partes.push(
      `const modulo${i} = (v, a) => v * Math.cos(a);`,
      `function panel${i}(ctx, t) { ctx.fillRect(t, 0, 8, 8); }`,
    );
  }
  return [
    "<!DOCTYPE html>",
    '<html lang="es">',
    "<head>",
    "<title>Hub</title>",
    "<style>",
    "body { background: #000; }",
    "</style>",
    "</head>",
    "<body>",
    "<canvas id='hub'></canvas>",
    "<script>",
    ...partes,
    "</script>",
    "</body>",
    "</html>",
  ].join("\n");
}

const CODIGO = simulador();
const TEXTO = "Aqui tienes el archivo:\n\n```html\n" + CODIGO + "\n```";

const chrome = launchChrome();
if (!chrome) {
  console.log("⚠️  No se encontro Chrome: la prueba se salta.");
  process.exit(0);
}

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

try {
  const cdp = await connect(await findTarget());
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Page.navigate", { url: APP_URL });
  await waitForAppReady(cdp);
  await sleep(900);

  const salida = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    for (const l of ['html', 'javascript', 'css']) {
      await app.cargarResaltadorTreesitter(l).catch(() => null);
    }
    await new Promise(r => setTimeout(r, 400));

    const codigo = ${JSON.stringify(CODIGO)};
    const palabras = (h) => (String(h || '').match(/hljs-keyword/g) || []).length;
    const spans = (h) => (String(h || '').match(/<span/g) || []).length;

    // ---- LA CARRERA REAL DEL BUG ----
    // 1) El modelo escribe el bloque: el "<script>" todavia NO esta cerrado.
    //    El render en vivo lo parsea como HTML entero (el JavaScript de
    //    dentro no se segmenta: la segmentacion necesita el cierre) y lo
    //    guarda en la cache de bloques.
    const parcial =
      'Aqui tienes el archivo:\\n\\n\\\`\\\`\\\`html\\n' +
      codigo.slice(0, codigo.indexOf('</script>')) + '\\n\\\`\\\`\\\`';
    app._resaltadoVivoSuspendido = true;
    app._renderEnVivo = true;
    const vivoParcial = app.renderMarkdownSafe(parcial, false);

    // 2) El modelo termina el bloque: el "<script>" ya esta cerrado. El
    //    render en vivo REUTILIZA el HTML del prefijo (para que el frame sea
    //    barato) y deja la cola nueva SIN resaltar: el HTML "a medias".
    const completo =
      'Aqui tienes el archivo:\\n\\n\\\`\\\`\\\`html\\n' + codigo + '\\n\\\`\\\`\\\`';
    const vivo = app.renderMarkdownSafe(completo, false);

    // 3) El turno termina: el render FINAL. Con el bug, encontraba en la
    //    cache de trozos el HTML "a medias" del vivo y lo devolvia tal cual
    //    (el bloque se quedaba SIN palabras clave PARA SIEMPRE).
    app._resaltadoVivoSuspendido = false;
    app._renderEnVivo = false;
    const final = app.renderMarkdownSafe(completo, false);

    return {
      vivoParcialKeywords: palabras(vivoParcial),
      vivoKeywords: palabras(vivo),
      vivoSpans: spans(vivo),
      finalKeywords: palabras(final),
      finalSpans: spans(final),
    };
  })()`);

  console.log("=== E79: el bloque con <script> se pinta con sus palabras clave ===");
  check(
    "el render en vivo reutiliza el prefijo (el HTML queda a medias)",
    salida.vivoSpans > 0,
    `${salida.vivoKeywords} palabras clave, ${salida.vivoSpans} span(s)`,
  );
  check(
    "el render FINAL tiene palabras clave",
    salida.finalKeywords > 0,
    `${salida.finalKeywords} palabras clave, ${salida.finalSpans} span(s)`,
  );
  check(
    "y el bloque se ve ENTERO",
    salida.finalSpans >= salida.vivoSpans,
    `${salida.finalSpans} span(s) (el vivo: ${salida.vivoSpans})`,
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
} else {
  console.log("✅ el bloque de codigo se pinta siempre con sus palabras clave");
}
process.exit(fallos === 0 ? 0 : 1);

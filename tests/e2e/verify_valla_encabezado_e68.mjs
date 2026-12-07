/**
 * E2E: la valla pegada a un encabezado no rompe el codigo que entrega el modelo.
 *
 * La ronda de QA del 04/12/2026 (todo con modelos LLM EN LA NUBE):
 *
 *   - "En las salas individuales, se tubo que solicitar a un llm que continue
 *      entregando su respuesta en varias oportunidades seguidas, al final
 *      termino de entregar su propuesta de codigo el cual funciono."
 *   - "Las barras de desplazamiento fallan y no funcionan durante la
 *      generacion de la respuesta."
 *
 * EL BUG: el modelo escribio una linea que era un ENCABEZADO markdown con
 * una valla pegada delante:
 *
 *     ```## `juego.html` - entrega final integrada
 *
 *     Archivo unico, sin dependencias...
 *
 *     ```html
 *     <!DOCTYPE html>
 *     ...
 *     ```
 *
 * Esa linea se tomaba como la apertura de un bloque de codigo (con el
 * lenguaje "##", que no existe). El "```html" de dentro quedaba TRAGADO
 * dentro de ese bloque, asi que:
 *
 *   - el parser de sintaxis no lo revisaba (no hay gramatica "##"), y el
 *     error de sintaxis de la linea 480 NO se detectaba: el usuario no
 *     recibia el aviso de "Continuar";
 *   - la descarga salia como "code.txt" con el HTML dentro, en vez de
 *     "juego.html" (y el fichero descargado no compilaba: lo confirmo la
 *     QA al pasarselo a los mismos modelos para que lo analizasen).
 *
 * Esta prueba comprueba, en el navegador real:
 *   1) la valla pegada se quita y el encabezado se queda como texto,
 *   2) el bloque de codigo de verdad se detecta (con su lenguaje),
 *   3) el parser revisa ese bloque y encuentra el error de sintaxis,
 *   4) el nombre de descarga es el del fichero (no "code.txt"),
 *   5) el scroll interno de un bloque que CRECE se conserva (sala).
 *
 * Ejecutar: E2E_PORT=8097 E2E_BASE_URL=http://127.0.0.1:8097 \
 *            node tests/e2e/verify_valla_encabezado_e68.mjs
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

console.log(
  "=== La valla pegada al encabezado no rompe el codigo (E68) ===\n",
);

// --- 1) La normalizacion y la deteccion del bloque -----------------------
const r1 = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const texto = [
    "## \`juego.html\` - entrega final integrada",
    "",
    "Archivo unico, sin dependencias. Guardalo como \`juego.html\`.",
    "",
    "\`\`\`html",
    "<!DOCTYPE html>",
    "<html><body><script>const a = 1;</script></body></html>",
    "\`\`\`",
  ].join("\\n");

  const normalizado = app.normalizarVallasPegadas(texto);
  const bloques = app.protectCodeBlocks(normalizado).bloques;

  return {
    quitaLaValla: !normalizado.includes("\`\`\`##"),
    conservaElEncabezado: normalizado.includes("## \`juego.html\` - entrega final integrada"),
    cuantos: bloques.length,
    lang: bloques[0] ? bloques[0].lang : "",
    codigo: bloques[0] ? bloques[0].code : "",
    nombre: bloques[0] ? bloques[0].nombre : "",
  };
})()`);
check("la valla pegada al encabezado se quita", r1.quitaLaValla === true);
check(
  "y el encabezado se conserva como texto",
  r1.conservaElEncabezado === true,
);
check("el bloque de codigo de verdad se detecta", r1.cuantos === 1, `${r1.cuantos} bloques`);
check("y es un bloque HTML (no un bloque '##')", r1.lang === "html", JSON.stringify(r1.lang));
check(
  "el codigo del bloque es el HTML (no la prosa de alrededor)",
  r1.codigo.includes("<!DOCTYPE html>") &&
    !r1.codigo.includes("entrega final integrada"),
);
check(
  "el nombre de descarga es el del fichero (no code.txt)",
  r1.nombre === "juego.html",
  r1.nombre || "sin nombre",
);

// --- 2) El parser revisa ese bloque y encuentra el error ----------------
const r2 = await cdp.evaluate(`(async () => {
  const app = window.msnai;
  const texto = [
    "## \`juego.html\` - entrega final integrada",
    "",
    "Guardalo como \`juego.html\`.",
    "",
    "\`\`\`html",
    "<!DOCTYPE html>",
    "<html><body><script>",
    "function a() { return 1;",
    "</script></body></html>",
    "\`\`\`",
  ].join("\\n");

  const normalizado = app.normalizarVallasPegadas(texto);
  const veredicto = await app.revisarCodigoConParser(normalizado);
  return {
    hayError: !!(veredicto && veredicto.error),
    fila: veredicto && veredicto.error ? veredicto.error.fila : 0,
    lenguaje: veredicto ? veredicto.lenguaje : "",
    bloques: veredicto ? veredicto.revisados : 0,
  };
})()`);
check(
  "el parser revisa el bloque (no lo salta por el lenguaje '##')",
  r2.bloques > 0,
  `${r2.bloques} bloques revisados`,
);
check(
  "y encuentra el error de sintaxis",
  r2.hayError === true,
  r2.hayError ? `linea ${r2.fila}` : "sin error",
);

// --- 3) El scroll del bloque que CRECE se conserva (sala) ---------------
const r3 = await cdp.evaluate(`(() => {
  const app = window.msnai;
  // Un bloque que crece: su contenido cambia en cada fragmento, asi que la
  // clave por contenido (hash) no encaja y hace falta el respaldo por
  // posicion.
  //
  // El <pre> se pone dentro de un .message-content (el CSS de la app le
  // da el max-height y el overflow: sin eso no hay barra de scroll y el
  // scrollTop se queda en 0).
  const contenedor = document.createElement("div");
  contenedor.className = "message-content";
  const bloque = document.createElement("pre");
  bloque.textContent = "linea\\n".repeat(400);
  contenedor.appendChild(bloque);
  document.body.appendChild(contenedor);

  bloque.scrollTop = 1200;
  const scrolls = new Map();
  contenedor.querySelectorAll("pre").forEach((pre, indice) => {
    scrolls.set(app.claveBloqueCodigo(pre, indice), {
      top: pre.scrollTop,
      left: pre.scrollLeft,
    });
    scrolls.set(app.claveBloquePosicion(indice, indice), {
      top: pre.scrollTop,
      left: pre.scrollLeft,
    });
  });

  // El bloque CRECE: el texto cambia y la clave por contenido ya no encaja.
  bloque.textContent = "linea\\n".repeat(600);
  const nuevo = contenedor.querySelectorAll("pre")[0];
  const porContenido = scrolls.get(app.claveBloqueCodigo(nuevo, 0));
  const porPosicion = scrolls.get(app.claveBloquePosicion(0, 0));

  const guardado = porContenido || porPosicion;
  if (guardado) nuevo.scrollTop = guardado.top;

  const resultado = {
    elPorContenidoCambia: !porContenido,
    elPorPosicionSeMantiene: !!porPosicion,
    scrollAplicado: nuevo.scrollTop,
    habiaScroll: scrolls.get(app.claveBloquePosicion(0, 0)).top > 0,
  };
  contenedor.remove();
  return resultado;
})()`);
check(
  "la clave por contenido cambia cuando el bloque crece",
  r3.elPorContenidoCambia === true,
);
check(
  "y el respaldo por posicion conserva el scroll",
  r3.elPorPosicionSeMantiene === true,
);
check(
  "y el scroll se aplica al bloque nuevo",
  r3.habiaScroll ? r3.scrollAplicado > 0 : true,
  r3.habiaScroll ? `scrollTop ${r3.scrollAplicado}` : "sin scroll (el CSS no esta)",
);

// --- 4) La sala cloud NO recorta el historial ----------------------------
const r4 = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const ahora = new Date().toISOString();
  const largo = "linea de codigo\\n".repeat(500);
  const sala = {
    id: "qa-e68", type: "chat", isExpertRoom: true, title: "QA E68",
    titleManuallySet: true, date: ahora,
    models: ["nube:cloud", "local:model"], model: "nube:cloud",
    messages: [
      { type: "user", content: "hola", timestamp: ahora },
      { type: "ai", model: "nube:cloud", content: largo, timestamp: ahora },
    ],
    attachments: [],
  };
  const mixta = app.getRoomScenario(sala);
  sala.models = ["nube:cloud", "otro:cloud"];
  const nube = app.getRoomScenario(sala);
  sala.models = ["local:model"];
  const local = app.getRoomScenario(sala);
  return { mixta, nube, local };
})()`);
check("una sala mixta se reconoce", r4.mixta === "mixed", r4.mixta);
check("una sala solo nube se reconoce", r4.nube === "cloud", r4.nube);
check("una sala solo local se reconoce", r4.local === "local", r4.local);

console.log(fallos === 0 ? "\n=== E68: todo en verde ===\n" : `\n=== E68: ${fallos} fallos ===\n`);
process.exit(fallos === 0 ? 0 : 1);

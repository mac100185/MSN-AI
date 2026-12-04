/**
 * E64: la app NO acusa de "codigo roto" un HTML cuyo JavaScript compila.
 *
 * QUE PROBLEMA RESUELVE (lo reporto la QA el 04/12/2026):
 *
 *   En las salas individuales y en la sala de expertos, la app ofrecio el
 *   boton "Continuar" en respuestas cuyo JavaScript COMPILABA. El usuario
 *   pulso "Continuar" y la respuesta se rompia.
 *
 *   En los registros de la consola de la QA:
 *
 *     "⚠️ [Stream] minimax-m3.1-flash:cloud entrego codigo incompleto
 *      (2 llave(s) de mas, 1 parentesis de mas). Se ofrece continuar."
 *
 *   Y el export de los chats de esa ronda tiene OCHO mensajes con ese
 *   aviso: sus ficheros .html descargados compilan perfectamente (comprobado
 *   con el motor de JavaScript de Node).
 *
 * LA CAUSA: el detector de llaves contaba el bloque ENTERO (el HTML con su
 * JavaScript dentro). Los "</div>" del HTML parecian el inicio de una
 * expresion regular y el detector se metia en modo "regex" y contaba mal
 * las llaves del JavaScript.
 *
 * QUE COMPRUEBA ESTE TEST:
 *
 *   1. Que un HTML con su JavaScript dentro NO muestre el boton "Continuar".
 *   2. Que un JavaScript realmente roto SI lo muestre (el detector sigue
 *      sirviendo para algo).
 *   3. Que un HTML con su JavaScript ROTO dentro tambine lo muestre.
 *
 * Ejecutar con: node tests/e2e/verify_codigo_html_e64.mjs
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
function check(nombre, cond, detalle = "") {
  if (cond) console.log(`  ✅ ${nombre}${detalle ? ` — ${detalle}` : ""}`);
  else {
    fallos++;
    console.log(`  ❌ ${nombre}${detalle ? ` — ${detalle}` : ""}`);
  }
}

console.log("=== E64: el codigo HTML valido no se acusa de roto (E64) ===\n");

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
await cdp.send("Page.navigate", { url: APP_URL });
await waitFor(
  cdp,
  `!!(window.msnai && window.msnai.availableModels)`,
  40000,
  "carga",
);
await waitForAppReady(cdp).catch(() => {});

/**
 * Pone un mensaje en la app con el contenido dado y devuelve lo que el
 * DETECTOR de la app dice de el (y si el boton de "Continuar" aparece).
 *
 * El boton sale cuando el mensaje llega MARCADO como incompleto durante el
 * streaming (que es lo que hace el detector). Aqui se marca igual que lo
 * haria el streaming, para comprobar el camino completo.
 */
async function botónContinuar(nombre, contenido) {
  const r = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const modelo = app.availableModels[0].name;
    const contenido = ${JSON.stringify(contenido)};
    // Lo que hace el detector durante el streaming.
    const veredicto = app.detectarCodigoIncompleto(contenido);
    const id = 'e64-' + ${JSON.stringify(nombre)} + '-' + Date.now();
    app.chats.unshift({
      id, type: 'chat', isExpertRoom: false, title: 'E64',
      titleManuallySet: true, date: new Date().toISOString(),
      model: modelo, messages: [], attachments: [],
    });
    app.selectChat(id);
    app.chats.find(c => c.id === id).messages.push(
      { type: 'user', content: 'dame el juego', timestamp: new Date().toISOString() },
      { type: 'ai', model: modelo, timestamp: new Date().toISOString(),
        content: contenido,
        truncated: !!veredicto.incompleto,
        truncatedReason: veredicto.incompleto ? 'codigo-incompleto' : undefined },
    );
    app.renderMessages(app.chats.find(c => c.id === id));
    const i = app.chats.findIndex(c => c.id === id);
    if (i >= 0) app.chats.splice(i, 1);
    return {
      incompleto: !!veredicto.incompleto,
      detalle: veredicto.detalle || '',
    };
  })()`);
  await sleep(500);
  const dom = await cdp.evaluate(`(() => {
    const btn = document.querySelector('#messages-area .message-truncated-btn');
    const avisos = [...document.querySelectorAll('#messages-area .message-truncated-btn')]
      .map(e => (e.textContent || '').trim());
    return { hayBoton: !!btn, avisos };
  })()`);
  return { ...r, ...dom };
}

// El HTML real de la ronda de la QA (el juego que el usuario recibio): su
// JavaScript compila (comprobado con el motor de Node).
const HTML_VALIDO = [
  "<!DOCTYPE html>",
  "<html>",
  "<head>",
  '<style>.c { color: red; }</style>',
  "</head>",
  "<body>",
  '<div class="c">hola</div>',
  "<script>",
  "function f(a) {",
  "  if (a > 0) {",
  "    return 1;",
  "  }",
  "  const r = a / 2;",
  "  return r;",
  "}",
  "</script>",
  "</body>",
  "</html>",
].join("\n");

// ===================================================================
console.log("\n--- E64.1: un HTML con su JavaScript dentro ---\n");
// ===================================================================
{
  const r = await botónContinuar("html-ok", "```html\n" + HTML_VALIDO + "\n```");
  check(
    "el detector NO acusa un HTML que compila",
    !r.incompleto,
    r.detalle || "sin aviso",
  );
  check(
    "y la app NO muestra el boton Continuar",
    !r.hayBoton,
    r.hayBoton ? r.avisos.join(" | ") : "sin boton",
  );
}

// ===================================================================
console.log("\n--- E64.2: un JavaScript realmente roto ---\n");
// ===================================================================
{
  const r = await botónContinuar(
    "js-roto",
    "```javascript\nfunction f(a) {\n  if (a > 0) {\n    return 1;\n}\n```",
  );
  check(
    "el detector SI acusa un JavaScript con una llave sin cerrar",
    r.incompleto,
    r.detalle,
  );
  check("y la app muestra el boton Continuar", r.hayBoton, r.avisos.join(" | "));
}

// ===================================================================
console.log("\n--- E64.3: un HTML con su JavaScript roto dentro ---\n");
// ===================================================================
{
  const r = await botónContinuar(
    "html-roto",
    "```html\n" +
      [
        "<html>",
        "<body>",
        "<script>",
        "function f(a) {",
        "  if (a > 0) {",
        "    return 1;",
        "}",
        "</script>",
        "</body>",
        "</html>",
      ].join("\n") +
      "\n```",
  );
  check(
    "el detector SI acusa un HTML con el JavaScript roto dentro",
    r.incompleto,
    r.detalle,
  );
  check("y la app muestra el boton Continuar", r.hayBoton, r.avisos.join(" | "));
}

// ===================================================================
console.log("\n--- E64.4: la consola queda limpia ---\n");
// ===================================================================
{
  const consola = cdp.consola.filter((c) => /\[error\]|EXCEPCION/.test(c));
  check(
    "no hay errores en la consola",
    consola.length === 0,
    consola.slice(0, 4).join(" | "),
  );
}

console.log(
  fallos === 0
    ? "\n✅ E64: todo correcto\n"
    : "\n❌ E64: " + fallos + " fallos\n",
);
process.exit(fallos === 0 ? 0 : 1);

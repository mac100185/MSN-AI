/**
 * Prueba end-to-end del renderizado de matematicas (E23).
 *
 * El problema que se comprobo: en las salas de expertos las formulas se veian
 * en crudo ("$\rightarrow$") porque marked v12 no entiende LaTeX y el
 * proyecto no usa KaTeX ni MathJax.
 *
 * Esta prueba comprueba, en un navegador de verdad:
 *   - que la formula se ve符号izada en el chat,
 *   - que el codigo y los precios NO se tocan,
 *   - que la impresion (que clona el DOM) sale bien,
 *   - y que el chat no se rompe con texto raro.
 *
 * Ejecutar con: node tests/e2e/verify_matematicas.mjs
 */
import {
  APP_URL,
  connect,
  findTarget,
  launchChrome,
  waitFor,
  waitForAppReady,
} from "./helper_cdp.mjs";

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

console.log("=== MATEMATICAS EN EL CHAT (E23) ===\n");

await cdp.send("Page.navigate", { url: APP_URL });
await waitFor(
  cdp,
  `!!(window.msnai && window.msnai.translationsReady)`,
  40000,
  "carga",
);

// E39: la app tiene que estar LISTA (chats cargados, modelos
// disponibles y ningun createNewChat() pendiente del arranque).
await waitForAppReady(cdp);

const resultado = await cdp.evaluate(`(() => {
  const app = window.msnai;

  // El acento grave se construye con su codigo para no romper la cadena.
  const grave = String.fromCharCode(96);
  // E44: la barra invertida tambien, con su codigo: escribirla con barras
  // dentro de este texto es una invitacion a que el navegador reciba un
  // caracter de RETORNO (CR) en vez de una barra, y el markdown se rompe
  // (medido el 28/11/2026: el codigo del bloque no se cerraba).
  const barra = String.fromCharCode(92);
  // E44: el bloque lleva SALTOS DE LINEA reales (como los escribe un
  // modelo). Antes este test usaba "\\n" (barra+n literal) y el markdown
  // quedaba en una sola linea: marked lo toleraba por casualidad, pero no
  // es markdown valido.
  const bloqueCodigo = grave + grave + grave + "js\\nconst a = " +
    String.fromCharCode(34) + "$" + barra + "rightarrow$" +
    String.fromCharCode(34) + ";" + grave + grave + grave;

  const chat = {
    id: "chat-prueba-matematicas",
    title: "Prueba de matematicas",
    model: "gemma4:latest",
    messages: [
      {
        type: "ai",
        model: "gemma4:latest",
        content:
          "La direccion es $" + barra + "rightarrow$ y la fraccion es $" +
          barra + "frac{1}{2}$.\\n\\n" +
          "En bloque:\\n\\n$$" + barra + "alpha + " + barra +
          "beta = " + barra + "gamma$$\\n\\n" +
          "Codigo:\\n\\n" + bloqueCodigo + "\\n\\n" +
          "Y un precio de $100 y $200.",
        timestamp: new Date().toISOString(),
      },
    ],
    timestamp: Date.now(),
  };
  app.chats.push(chat);
  app.currentChatId = chat.id;
  app.renderMessages(chat);

  const zona = document.getElementById("messages-area");
  const texto = zona.textContent;
  const html = zona.innerHTML;

  // El LaTeX crudo solo puede quedar dentro del bloque de codigo (donde no
  // se interpreta). Los botones de copiar/descargar guardan el codigo
  // original en un atributo, asi que se quita el bloque entero.
  const clon = zona.cloneNode(true);
  clon.querySelectorAll(".code-block-wrapper").forEach((n) => n.remove());
  const textoSinCodigo = clon.textContent;

  return {
    flechaVisible: texto.includes("\\u2192"),
    quedaLaTeXCrudo: textoSinCodigo.includes("\\\\rightarrow"),
    fraccion: !!zona.querySelector(".math-frac"),
    bloque: !!zona.querySelector(".math-display"),
    griega: texto.includes("\\u03b1"),
    codigoIntacto: html.includes("const a ="),
    // E44: el codigo dentro del bloque se comprueba por su TEXTO, no por el
    // HTML: con el resaltado de sintaxis activo, el HTML lleva <span> de
    // hljs entre medias y el LaTeX queda partido en varios trozos (el texto
    // sigue siendo el mismo).
    codigoSinRender: (() => {
      const bloque = zona.querySelector(".message-content pre code");
      return !!bloque && bloque.textContent.includes("$\\\\rightarrow$");
    })(),
    textoDelCodigo: (() => {
      const bloque = zona.querySelector(".message-content pre code");
      return bloque ? bloque.textContent : "(no hay bloque)";
    })(),
    htmlDelCodigo: (() => {
      const bloque = zona.querySelector(".message-content pre");
      return bloque ? bloque.innerHTML.slice(0, 200) : "(no hay bloque)";
    })(),
    // Y el boton de copiar guarda el codigo ORIGINAL (con el LaTeX intacto).
    botonConCodigoOriginal: (() => {
      const btn = zona.querySelector(".code-block-btn[data-code]");
      return !!btn && btn.getAttribute("data-code").includes("$\\\\rightarrow$");
    })(),
    precioIntacto: texto.includes("$100 y $200"),
    numeroMatematicas: zona.querySelectorAll(".math-inline").length,
  };
})()`);

console.log("  " + JSON.stringify(resultado, null, 2).replace(/\n/g, "\n  ") + "\n");

check("la flecha se ve como simbolo", resultado.flechaVisible);
check(
  "y no queda el LaTeX crudo fuera del codigo",
  !resultado.quedaLaTeXCrudo,
);
check("el codigo conserva su texto tal cual", resultado.codigoSinRender);
check(
  "y el boton de copiar guarda el codigo original",
  resultado.botonConCodigoOriginal,
);
check("la fraccion se construye", resultado.fraccion);
check("la formula de bloque se construye", resultado.bloque);
check("las griegas se ven", resultado.griega);
check("el bloque de codigo no se toca", resultado.codigoIntacto);
check("los precios en dolares no se tocan", resultado.precioIntacto);
check(
  "las formulas en linea se markean",
  resultado.numeroMatematicas >= 2,
  `${resultado.numeroMatematicas} en linea`,
);

// --- La impresion clona el DOM: sale bien -----------------------------------
const impresion = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const chat = app.chats.find((c) => c.id === "chat-prueba-matematicas");
  const original = window.print;
  let capturado = null;
  window.print = () => {};
  // Se intercepta la ventana de impresion para leer su HTML.
  const abierto = window.open;
  let html = null;
  window.open = () => {
    return {
      document: {
        write: (contenido) => { html = contenido; },
        close: () => {},
      },
      focus: () => {},
      print: () => {},
      closed: false,
    };
  };
  try {
    app.printCurrentChat();
  } finally {
    window.open = abierto;
    window.print = original;
  }
  return {
    hayHtml: !!html,
    flecha: !!html && html.includes("\\u2192"),
    // Se ignoran el bloque de codigo (que guarda el texto tal cual, que es
    // justo lo que tiene que guardar) y los atributos data-code.
    crudo:
      !!html &&
      html
        .replace(/data-code="[^"]*"/g, "")
        .replace(/<pre[\\s\\S]*?<\\/pre>/g, "")
        .includes("\\\\rightarrow"),
  };
})()`);

check("la impresion se genera", impresion.hayHtml);
check("y sale con la formula ya simbolizada", impresion.flecha);
check("sin LaTeX crudo", !impresion.crudo);

// --- El chat no se rompe con texto raro -------------------------------------
const raro = await cdp.evaluate(`(() => {
  const app = window.msnai;
  try {
    const salida = app.renderMarkdownSafe("$\\\\frac{1}{2}$ y $\\\\unknowncmd{x}$ y $");
    return { ok: true, largo: salida.length, vacio: salida.trim() === "" };
  } catch (e) {
    return { ok: false, error: String(e) };
  }
})()`);

check("el render aguanta texto raro", raro.ok && !raro.vacio, raro.error || "");

console.log(
  fallos === 0 ? "\n=== TODO EN VERDE ===\n" : `\n=== ${fallos} FALLOS ===\n`,
);
process.exit(fallos === 0 ? 0 : 1);

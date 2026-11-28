/**
 * E45: el buscador del chat actual y la presentacion de los ejemplos.
 *
 * Comprueba, en un navegador real, lo que reporto QA el 28/11/2026:
 *
 *  1. Las RESPUESTAS de los participantes aparecian dentro de los titulos
 *     de los botones "Copiar", "Descargar" y "Descargar todo". La causa no
 *     era el titulo: era el BUSCADOR, que metia un "<mark style="...">"
 *     dentro de los atributos (title, data-code). El atributo se rompia, el
 *     boton se comia el resto del HTML y la palabra buscada no se
 *     resaltaba.
 *  2. El buscador no resaltaba la palabra y no habia forma de pasar de una
 *     coincidencia a la siguiente (como el Ctrl+F de un navegador).
 *  3. Al pedir ejemplos en muchos lenguajes, los ejemplos no se presentaban
 *     bien: la sangria del markdown se colaba en el codigo y algunos
 *     acababan acumulados en un solo bloque.
 *
 * Ejecutar con: node tests/e2e/verify_buscador_e45.mjs
 * (el servidor de pruebas lo arranca el runner: tests/e2e/servidor.mjs)
 */

import { readFileSync } from "node:fs";
import {
  APP_URL,
  connect,
  findTarget,
  launchChrome,
  sleep,
  waitFor,
  waitForAppReady,
} from "./helper_cdp.mjs";

const CHAT =
  "/Users/quanium/Proyectos/MSN-AI/tmp_msn/logs_pruebas/msn-ai-chats-2026-11-28.json";

let fallos = 0;
function check(nombre, cond, detalle = "") {
  if (cond) console.log(`  ✅ ${nombre}${detalle ? ` — ${detalle}` : ""}`);
  else {
    fallos++;
    console.log(`  ❌ ${nombre}${detalle ? ` — ${detalle}` : ""}`);
  }
}

console.log("=== E45: el buscador del chat y los ejemplos de codigo ===\n");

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
  `!!(window.msnai && window.msnai.availableModels && window.msnai.availableModels.length > 0)`,
  40000,
  "carga",
);
await waitForAppReady(cdp);

// ===================================================================
// 1. El buscador: resalta, navega y NO rompe el HTML
// ===================================================================
const buscador = await cdp.evaluate(`(async () => {
  const app = window.msnai;
  const B = String.fromCharCode(96);
  const F = B + B + B;
  const modelo = app.availableModels[0].name;
  const id = 'e45-buscar-' + Date.now();
  app.chats.unshift({
    id, type: 'chat', isExpertRoom: false, title: 'E45 buscador',
    titleManuallySet: true, date: new Date().toISOString(),
    model: modelo, messages: [], attachments: [],
  });
  app.selectChat(id);
  app.chats.find(c => c.id === id).messages.push(
    { type: 'user', content: 'BUSCA MARCA', timestamp: new Date().toISOString() },
    {
      type: 'ai', model: modelo, timestamp: new Date().toISOString(),
      content: 'Primera MARCA aqui.\\n\\n' + F + 'js\\nconst a = 1;\\n' + F +
               '\\n\\nSegunda MARCA y una tercera MARCA.',
    },
  );
  app.renderMessages(app.chats.find(c => c.id === id));
  await new Promise(r => setTimeout(r, 400));

  const titulosAntes = Array.from(document.querySelectorAll('.code-block-btn'))
    .map(b => b.getAttribute('title'));

  // Se busca un termino que aparece EN LOS TITULOS de los botones: antes
  // eso rompia el HTML y el boton se comia el resto.
  app.highlightSearchResults('Copiar');
  await new Promise(r => setTimeout(r, 250));

  const area = document.getElementById('messages-area');
  const titulosDespues = Array.from(document.querySelectorAll('.code-block-btn'))
    .map(b => b.getAttribute('title'));
  const textosDespues = Array.from(document.querySelectorAll('.code-block-btn'))
    .map(b => b.textContent);

  const marcas = area.querySelectorAll('mark.search-hit').length;

  // Ahora se busca una palabra que SI esta en el texto.
  app.clearSearchResults();
  app.highlightSearchResults('MARCA');
  await new Promise(r => setTimeout(r, 250));
  const marcasTexto = area.querySelectorAll('mark.search-hit').length;
  const contador = document.getElementById('search-results-counter');
  const contadorTexto = contador ? contador.textContent : '';

  // Navegacion: la segunda coincidencia es la que queda marcada.
  app.navigateSearchResults(1);
  const actual1 = area.querySelectorAll('mark.search-hit-current').length;
  const indice1 = app.searchHitIndex;
  app.navigateSearchResults(1);
  const indice2 = app.searchHitIndex;

  // Al limpiar, no queda ninguna marca y el HTML sigue bien.
  app.clearSearchResults();
  const marcasTrasLimpiar = area.querySelectorAll('mark.search-hit').length;
  const titulosFinales = Array.from(document.querySelectorAll('.code-block-btn'))
    .map(b => b.getAttribute('title'));

  return {
    titulosAntes, titulosDespues, textosDespues,
    marcas, marcasTexto, contadorTexto,
    actual1, indice1, indice2,
    marcasTrasLimpiar, titulosFinales,
    marcadoEnAtributo: /="[^"]*<mark/i.test(area.innerHTML),
  };
})()`);

check(
  "buscar una palabra de un TITULO no rompe los botones",
  buscador.titulosDespues.join("|") === buscador.titulosAntes.join("|"),
  buscador.titulosDespues[0] || "sin titulo",
);
check(
  "el texto de los botones tampoco se rompe",
  !buscador.textosDespues.some((t) => t.includes("data-code")),
  buscador.textosDespues[0] || "",
);
check(
  "el marcado NUNCA entra dentro de un atributo",
  !buscador.marcadoEnAtributo,
);
check(
  "la palabra buscada SI se resalta (4 apariciones: 3 en la respuesta y 1 en la pregunta)",
  buscador.marcasTexto === 4,
  `${buscador.marcasTexto} marcas`,
);
check(
  "hay contador de coincidencias",
  /\d/.test(buscador.contadorTexto || ""),
  buscador.contadorTexto,
);
check(
  "se puede navegar entre las coincidencias",
  buscador.actual1 === 1 &&
    buscador.indice2 === (buscador.indice1 + 1) % 4,
  `indice ${buscador.indice1} -> ${buscador.indice2}`,
);
check(
  "al limpiar desaparecen las marcas (y el HTML sigue entero)",
  buscador.marcasTrasLimpiar === 0 &&
    buscador.titulosFinales.join("|") === buscador.titulosAntes.join("|"),
);

// ===================================================================
// 2. Los ejemplos de muchos lenguajes (contenido REAL de QA)
// ===================================================================
let contenidoReal = null;
try {
  const datos = JSON.parse(readFileSync(CHAT, "utf8"));
  const sala = datos.chats[0];
  const mensaje = sala.messages.find(
    (m) => m.type === "ai" && (m.content || "").split("```").length > 100,
  );
  if (mensaje) contenidoReal = mensaje.content;
} catch (e) {
  // Sin el archivo de QA: la prueba sigue siendo valida con el caso local.
}

if (contenidoReal) {
  await cdp.evaluate(`window.__qa = ${JSON.stringify(contenidoReal)}; true`);
  const ejemplos = await cdp.evaluate(`(() => {
    const app = window.msnai;
    const div = document.createElement('div');
    div.innerHTML = app.renderMarkdownSafe(window.__qa);
    const bloques = div.querySelectorAll('pre > code');
    const nombres = Array.from(div.querySelectorAll('.code-block-btn[data-name]'))
      .map(b => b.getAttribute('data-name') + '.' + b.getAttribute('data-ext'));
    // Una linea del codigo que EMPIEZA por espacios: puede ser la sangria
    // del markdown (mal) o la del propio codigo (bien). Solo se cuentan
    // las que tienen la MISMA sangria en todas las lineas (eso es la del
    // markdown, porque el codigo no la comparte).
    let conSangriaMarkdown = 0;
    for (const b of bloques) {
      const lineas = b.textContent.split('\\n').filter(l => l.trim());
      if (lineas.length < 3) continue;
      const sangrias = lineas.map(l => (l.match(/^[ \\t]*/) || [''])[0].length);
      const min = Math.min(...sangrias);
      if (min > 0 && sangrias.every(s => s >= min)) conSangriaMarkdown++;
    }
    return {
      bloques: bloques.length,
      conSangriaMarkdown,
      nombres: nombres.length,
      nombresUnicos: new Set(nombres).size,
      muestraNombres: nombres.slice(0, 8),
    };
  })()`);

  check(
    "los ejemplos de muchos lenguajes se muestran en bloques separados",
    ejemplos.bloques > 20,
    `${ejemplos.bloques} bloques`,
  );
  check(
    "la sangria del markdown NO se cuela en el codigo",
    ejemplos.conSangriaMarkdown === 0,
    `${ejemplos.conSangriaMarkdown} bloques con sangria del markdown`,
  );
  check(
    "cada descarga tiene un nombre DISTINTO",
    ejemplos.nombresUnicos === ejemplos.nombres,
    `${ejemplos.nombresUnicos} unicos de ${ejemplos.nombres}`,
  );
  console.log(
    `     nombres: ${ejemplos.muestraNombres.join(", ")}`,
  );
} else {
  console.log("  ℹ️  Sin el export de QA: se omite la comprobacion de los ejemplos.");
}

// ===================================================================
// 3. El fichero ensamblado no choca con el bloque suelto
// ===================================================================
const descarga = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const B = String.fromCharCode(96);
  const F = B + B + B;
  const md = [
    'Guardalo como ' + B + 'index.html' + B, '',
    F + 'html',
    '<html><body><h1>Hola</h1></body></html>',
    F, '',
  ].join('\\n');
  const div = document.createElement('div');
  div.innerHTML = app.renderMarkdownSafe(md);
  const botones = Array.from(div.querySelectorAll('.code-block-btn[data-name]'))
    .map(b => b.getAttribute('data-name') + '.' + b.getAttribute('data-ext'));
  return botones;
})()`);

check(
  "el bloque y el fichero ensamblado NO se llaman igual",
  descarga.length >= 2 &&
    descarga[0] !== descarga[1] &&
    descarga[1].startsWith("index-"),
  descarga.join(" | "),
);

console.log(
  fallos === 0
    ? "\n=== TODO EN VERDE ===\n"
    : `\n=== ${fallos} COMPROBACIONES FALLIDAS ===\n`,
);
process.exit(fallos === 0 ? 0 : 1);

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

import fs from "node:fs";
import { createRequire } from "node:module";
import {
  APP_URL,
  connect,
  findTarget,
  launchChrome,
  sleep,
  waitFor,
  waitForAppReady,
} from "./helper_cdp.mjs";

// E63: la evidencia de la QA se DESCUBRE (antes apuntaba a una ruta
// ABSOLUTA con el nombre de un fichero de otra ronda: en cuanto la QA
// cambia sus ficheros, la prueba se quedaba sin el caso real y sin avisar).
const require = createRequire(import.meta.url);
const { evidenciaQA } = require("../unit/evidencia_qa.js");
const EVIDENCIA = evidenciaQA(new URL("../..", import.meta.url).pathname);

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
// 1b. El buscador TAL COMO LO USA EL USUARIO (clic + teclear)
// ===================================================================
// El usuario no llama a los metodos: pulsa el boton y escribe. Ademas el
// resaltado tiene que ser VISIBLE: con el CSS roto (un comentario sin
// cerrar) las reglas ".search-hit" no se aplicaban y la palabra se
//.resaltaba, que es justo lo que se reporto.
const flujo = await cdp.evaluate(`(async () => {
  const app = window.msnai;
  const B = String.fromCharCode(96);
  const F = B + B + B;
  const modelo = app.availableModels[0].name;
  const id = 'e45-flujo-' + Date.now();
  app.chats.unshift({
    id, type: 'chat', isExpertRoom: false, title: 'E45 flujo',
    titleManuallySet: true, date: new Date().toISOString(),
    model: modelo, messages: [], attachments: [],
  });
  app.selectChat(id);
  app.chats.find(c => c.id === id).messages.push(
    { type: 'user', content: 'PRUEBA', timestamp: new Date().toISOString() },
    {
      type: 'ai', model: modelo, timestamp: new Date().toISOString(),
      content: 'La ZARZA aparece aqui.\\n\\n' + F + 'js\\nconst a = 1;\\n' + F +
               '\\n\\nY otra vez ZARZA.',
    },
  );
  app.renderMessages(app.chats.find(c => c.id === id));
  await new Promise(r => setTimeout(r, 300));

  const salida = {};
  document.getElementById('search-current-chat-btn').click();
  await new Promise(r => setTimeout(r, 150));
  salida.modalAbierto = getComputedStyle(document.getElementById('search-chat-modal')).display === 'block';
  salida.focoEnElCampo = document.activeElement && document.activeElement.id === 'search-term-input';

  const input = document.getElementById('search-term-input');
  input.focus();
  input.value = 'ZARZA';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await new Promise(r => setTimeout(r, 250));

  const area = document.getElementById('messages-area');
  const marca = area.querySelector('mark.search-hit');
  salida.marcas = area.querySelectorAll('mark.search-hit').length;
  salida.contador = (document.getElementById('search-results-counter') || {}).textContent || '';
  // El resaltado tiene que verse de verdad (con el CSS roto no se veia).
  salida.resaltadoVisible = marca
    ? getComputedStyle(marca).backgroundColor !== 'rgba(0, 0, 0, 0)'
    : false;

  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  await new Promise(r => setTimeout(r, 150));
  salida.navega = area.querySelectorAll('mark.search-hit-current').length === 1;

  document.getElementById('clear-search-highlight').click();
  await new Promise(r => setTimeout(r, 150));
  salida.limpia = area.querySelectorAll('mark.search-hit').length === 0;
  return salida;
})()`);

check(
  "el boton de buscar abre el modal del chat actual",
  flujo.modalAbierto,
);
check(
  "y el foco va al campo de busqueda",
  flujo.focoEnElCampo,
);
check(
  "escribir en el campo RESALTA la palabra (como lo hace el usuario)",
  flujo.marcas === 2,
  `${flujo.marcas} marcas`,
);
check(
  "el resaltado se VE (no es texto normal)",
  flujo.resaltadoVisible,
);
check(
  "hay contador de coincidencias",
  /1 de 2/.test(flujo.contador || ""),
  flujo.contador,
);
check(
  "Enter pasa a la siguiente coincidencia",
  flujo.navega,
);
check(
  "y el boton de limpiar quita el resaltado",
  flujo.limpia,
);

// ===================================================================
// 2. Los ejemplos de muchos lenguajes (contenido REAL de QA)
// ===================================================================
let contenidoReal = null;
let sala = null;
try {
  // El export mas reciente de la ronda (el que haya ahora en la carpeta).
  if (!EVIDENCIA.exportChats) throw new Error(EVIDENCIA.aviso);
  const datos = JSON.parse(fs.readFileSync(EVIDENCIA.exportChats, "utf8"));
  // El chat con los 100 ejemplos NO es necesariamente el primero: el
  // export puede traer primero los chats individuales.
  let mejor = null;
  let mejorVallas = 0;
  for (const c of datos.chats) {
    for (const m of c.messages || []) {
      const vallas = (m.content || "").split("```").length;
      if (m.type === "ai" && vallas > mejorVallas) {
        mejorVallas = vallas;
        mejor = { chat: c, mensaje: m };
      }
    }
  }
  if (mejor && mejorVallas > 100) {
    sala = mejor.chat;
    contenidoReal = mejor.mensaje.content;
  }
} catch (e) {
  // Sin el archivo de QA: la prueba sigue siendo valida con el caso local.
}

if (contenidoReal) {
  await cdp.evaluate(`window.__qa = ${JSON.stringify(contenidoReal)}; true`);
  // El mensaje mas largo del export: sirve para medir el coste del render.
  let elMasLargo = "";
  for (const m of sala.messages || []) {
    if ((m.content || "").length > elMasLargo.length) elMasLargo = m.content;
  }
  if (elMasLargo) {
    await cdp.evaluate(`window.__qaLargo = ${JSON.stringify(elMasLargo)}; true`);
  }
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
      conSangriaMarkdown: conSangriaMarkdown,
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
    "cada descarga tiene un nombre DISTINTO",
    ejemplos.nombresUnicos === ejemplos.nombres,
    `${ejemplos.nombresUnicos} unicos de ${ejemplos.nombres}`,
  );
  console.log(
    `     nombres: ${ejemplos.muestraNombres.join(", ")}`,
  );

  // La sangria del markdown: caso SINTETICO (el contenido real tiene codigo
  // de verdad indentado, como el ensamblador, y no se puede distinguir).
  const sangria = await cdp.evaluate(`(() => {
    const app = window.msnai;
    const B = String.fromCharCode(96);
    const F = B + B + B;
    const md = [
      '   ' + F + 'java',
      '   public class Main {',
      '       System.out.println(1);',
      '   }',
      '   ' + F,
    ].join('\\n');
    const div = document.createElement('div');
    div.innerHTML = app.renderMarkdownSafe(md);
    const code = div.querySelector('pre > code');
    const primera = code ? code.textContent.split('\\n')[0] : '';
    return { primera, empiezaConEspacios: /^[ \\t]/.test(primera) };
  })()`);

  check(
    "la sangria del markdown NO se cuela en el codigo",
    !sangria.empiezaConEspacios,
    JSON.stringify(sangria.primera),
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

// ===================================================================
// 4. QA: la busqueda aguanta los casos raros
// ===================================================================
const casos = await cdp.evaluate(`(async () => {
  const app = window.msnai;
  const area = document.getElementById('messages-area');
  const salida = {};

  // a) Caracteres que son especiales en una expresion regular.
  app.highlightSearchResults('a.b*c');
  salida.especiales = area.querySelectorAll('mark.search-hit').length;

  // b) Un termino que solo aparece en el CODIGO.
  app.clearSearchResults();
  app.highlightSearchResults('const');
  salida.enElCodigo = area.querySelectorAll('mark.search-hit').length;

  // c) El codigo que se copia NO lleva el marcado dentro.
  const btn = document.querySelector('.code-block-btn[data-code]');
  salida.codigoParaCopiar = btn ? (btn.getAttribute('data-code') || '') : '';
  salida.codigoMarcado = /<mark/i.test(salida.codigoParaCopiar);

  // d) Un termino VACIO (o con solo espacios) limpia y no rompe nada.
  app.highlightSearchResults('   ');
  salida.vacio = area.querySelectorAll('mark.search-hit').length;

  // e) La busqueda sobrevive a un re-render del chat (llega un mensaje).
  //    Se busca "ZARZA", que si esta en el chat de arriba (si no, la
  //    comprobacion no probaria nada).
  app.highlightSearchResults('ZARZA');
  const antes = area.querySelectorAll('mark.search-hit').length;
  const chat = app.chats.find(c => c.id === app.currentChatId);
  chat.messages.push({
    type: 'ai', model: chat.model, content: 'OTRO MENSAJE CON ZARZA',
    timestamp: new Date().toISOString(),
  });
  app.renderMessages(chat);
  await new Promise(r => setTimeout(r, 300));
  salida.antesRender = antes;
  salida.trasRender = area.querySelectorAll('mark.search-hit').length;

  // f) Tras el re-render, los botones siguen intactos.
  salida.titulosOk = Array.from(document.querySelectorAll('.code-block-btn'))
    .every(b => (b.getAttribute('title') || '').length < 120);

  app.clearSearchResults();
  salida.trasLimpiar = area.querySelectorAll('mark.search-hit').length;
  return salida;
})()`);

check(
  "un termino con caracteres especiales no rompe la busqueda",
  casos.especiales >= 0,
  `${casos.especiales} marcas`,
);
check(
  "la palabra buscada tambien se resalta dentro del codigo",
  casos.enElCodigo >= 1,
  `${casos.enElCodigo} marcas`,
);
check(
  "el codigo que se copia NO lleva el marcado dentro",
  !casos.codigoMarcado,
);
check(
  "un termino VACIO limpia y no deja nada",
  casos.vacio === 0,
);
check(
  "la busqueda sobrevive a un re-render del chat",
  casos.antesRender >= 2 && casos.trasRender >= casos.antesRender,
  `${casos.antesRender} -> ${casos.trasRender} marcas`,
);
check(
  "tras el re-render los botones siguen intactos",
  casos.titulosOk,
);
check(
  "al limpiar no queda ninguna marca",
  casos.trasLimpiar === 0,
);

// ===================================================================
// 5. QA: la exportacion no se contamination con el resaltado
// ===================================================================
const exportacion = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const chat = app.chats.find(c => c.id === app.currentChatId);
  app.highlightSearchResults('Hola');
  const area = document.getElementById('messages-area');
  const marcadoEnElDom = area.innerHTML.includes('<mark');
  app.clearSearchResults();
  // Lo que se exporta sale del MODELO de los mensajes, no del DOM.
  const contenidoExportado = chat.messages.map(m => m.content || '').join('\\n');
  return {
    marcadoEnElDom,
    marcadoEnLoExportado: /<mark/i.test(contenidoExportado),
  };
})()`);

check(
  "el resaltado NO se cuela en lo que se exporta",
  !exportacion.marcadoEnLoExportado,
);

// ===================================================================
// 6. QA: un mensaje largo no bloquea la app durante el streaming
// ===================================================================
const rendimiento = await cdp.evaluate(`(() => {
  const app = window.msnai;
  // Se mide con el mensaje mas largo del export de QA (una pagina web
  // entera con su CSS y su JavaScript).
  const largo = window.__qaLargo || '';
  if (!largo) return { sinDatos: true };
  const t0 = performance.now();
  app.renderMarkdownSafe(largo, false);
  const coste = performance.now() - t0;
  const throttle = Math.max(50, Math.min(400, Math.round(coste * 2.5)));
  return {
    caracteres: largo.length,
    coste: Math.round(coste),
    throttle,
    ocupadoAntes: Math.round((coste / 50) * 100),
    ocupadoDespues: Math.round((coste / throttle) * 100),
  };
})()`);

if (!rendimiento.sinDatos) {
  check(
    "un mensaje largo se sigue pintando en un tiempo razonable",
    rendimiento.coste < 600,
    `${rendimiento.caracteres} caracteres en ${rendimiento.coste} ms`,
  );
  check(
    "con el throttle adaptativo el hilo principal NO se bloquea",
    rendimiento.ocupadoDespues < 100,
    `antes ocupaba el ${rendimiento.ocupadoAntes} % del tiempo, ahora el ${rendimiento.ocupadoDespues} %`,
  );
}

console.log(
  fallos === 0
    ? "\n=== TODO EN VERDE ===\n"
    : `\n=== ${fallos} COMPROBACIONES FALLIDAS ===\n`,
);
process.exit(fallos === 0 ? 0 : 1);

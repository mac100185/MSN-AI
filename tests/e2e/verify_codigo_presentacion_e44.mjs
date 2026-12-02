/**
 * E44: la presentacion del codigo en el chat.
 *
 * Comprueba, en un navegador real, los problemas que reporto QA el
 * 28/11/2026:
 *
 *  1. Un bloque "```markdown" con un ejemplo dentro (con vallas) partia el
 *     bloque y DESTRUIA la presentacion del resto del chat: el texto
 *     posterior se renderizaba como parrafo suelto y el bloque se
 *     cerraba en la valla interna.
 *  2. El resaltado de sintaxis no funcionaba (marked v12 ignora
 *     setOptions({highlight})).
 *  3. El <code> no ocupaba el ancho del bloque: el contenido se quedaba
 *     pegado a la izquierda con un hueco vacio a la derecha.
 *  4. Un bloque con muchas lineas crecia sin limite y empujaba el resto
 *     del chat: ahora tiene una altura maxima y desplazamiento.
 *  5. El nombre del fichero descargado es el que dice el modelo
 *     ("Guardalo como index.html"), no un numero.
 *  6. Con el contenido REAL de la prueba de QA (la respuesta de
 *     minimax-m3.1-flash:cloud), que envuelve un manual en markdown con
 *     vallas de CUATRO backticks y un manual por dentro.
 *
 * Ejecutar con: node tests/e2e/verify_codigo_presentacion_e44.mjs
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

console.log("=== E44: la presentacion del codigo ===\n");

await cdp.send("Page.navigate", { url: APP_URL });
await waitFor(
  cdp,
  `!!(window.msnai && window.msnai.availableModels)`,
  40000,
  "carga",
);
await waitForAppReady(cdp);

// --- 1. Se renderiza un mensaje con los casos problemas ---------------------
const render = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const md = [
    'Guardalo como \`index.html\`.',
    '',
    '\`\`\`markdown',
    '# Titulo de ejemplo',
    '',
    'Un bloque de ejemplo:',
    '',
    '\`\`\`js',
    'console.log(1);',
    '\`\`\`',
    '',
    'Fin del ejemplo.',
    '\`\`\`',
    '',
    'TEXTO FINAL QUE TIENE QUE SEGUIR SIENDO UN PARRAFO.',
    '',
    '\`\`\`sql',
    'SELECT * FROM usuarios WHERE activo = 1;',
    '\`\`\`',
    '',
    'Y OTRO PARRAFO AL FINAL.',
  ].join('\\n');
  const html = app.renderMarkdownSafe(md);
  const div = document.createElement('div');
  div.innerHTML = html;
  const bloques = div.querySelectorAll('pre > code');
  const primero = bloques[0];
  const segundo = bloques[1];
  return {
    html: html.slice(0, 4000),
    numeroBloques: bloques.length,
    // El contenido del primer bloque (el de markdown con ejemplo dentro).
    primero: primero ? primero.textContent : '',
    primeroClass: primero ? primero.className : '',
    segundo: segundo ? segundo.textContent : '',
    segundoClass: segundo ? segundo.className : '',
    hayResaltado: !!div.querySelector('.hljs-keyword, .hljs-string, .hljs-title, .hljs-built_in'),
    parrafoFinal: Array.from(div.querySelectorAll('p')).map(p => p.textContent).join(' | '),
    // Los botones: el nombre del fichero (uno por bloque).
    botones: Array.from(div.querySelectorAll('.code-block-btn[data-name]')).map(b => ({
      texto: b.textContent,
      nombre: b.getAttribute('data-name'),
      ext: b.getAttribute('data-ext'),
      lang: (b.closest('.code-block-wrapper')?.querySelector('code')?.className || ''),
    })),
    // E54: el boton flotante que se anadia encima del codigo.
    flotantes: Array.from(div.querySelectorAll('.code-actions .code-btn')).map(b => ({
      texto: b.textContent,
      fondo: b.style.background || '',
    })),
  };
})()`);

check(
  "el markdown con un ejemplo dentro NO parte el chat",
  render.numeroBloques === 2,
  `${render.numeroBloques} bloques (esperados 2)`,
);
check(
  "el ejemplo con vallas internas se conserva entero",
  render.primero.includes("```js") &&
    render.primero.includes("console.log(1);") &&
    render.primero.includes("Fin del ejemplo."),
  JSON.stringify(render.primero.slice(-50)),
);
check(
  "y conserva los saltos de linea (marked los aplana)",
  render.primero.includes("# Titulo de ejemplo\n"),
  JSON.stringify(render.primero.slice(0, 30)),
);
check(
  "el texto final sigue siendo un parrafo",
  /TEXTO FINAL QUE TIENE QUE SEGUIR SIENDO UN PARRAFO/.test(
    render.parrafoFinal,
  ),
);
check(
  "y el ultimo tambien",
  /Y OTRO PARRAFO AL FINAL/.test(render.parrafoFinal),
);
check(
  "el segundo bloque es el de SQL",
  render.segundoClass.includes("language-sql"),
  render.segundoClass,
);
check(
  "el resaltado de sintaxis funciona (hljs)",
  render.hayResaltado,
  render.hayResaltado ? "" : "no hay clases hljs-*",
);
check(
  "E54: NO hay un boton flotante encima del codigo (era el azul 'Copiar al Chat')",
  render.flotantes.length === 0,
  render.flotantes.map((b) => `"${b.texto}" (${b.fondo})`).join(", ") ||
    "ninguno",
);
check(
  "y el boton de copiar de la barra dice 'Copiar', no 'Copiar al Chat'",
  !render.botones.some((b) => b.texto.includes("Copiar al Chat")),
  render.botones.map((b) => b.texto).join(" | "),
);

const botonDescargar = render.botones.find(
  (b) => b.texto.includes("Descargar") && !b.texto.includes("todo"),
);
check(
  "un bloque NO roba el nombre de un fichero de otra extension",
  botonDescargar && botonDescargar.nombre !== "index",
  botonDescargar ? `${botonDescargar.nombre}.${botonDescargar.ext}` : "no hay boton",
);
const botonSql = render.botones.find((b) => (b.lang || "").includes("language-sql"));
check(
  "el bloque de SQL se llama como su lenguaje",
  botonSql && botonSql.ext === "sql",
  botonSql ? `${botonSql.nombre}.${botonSql.ext}` : "no hay boton",
);

// --- 1b. El nombre que dice el modelo SI se respeta -------------------------
const nombres = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const md = [
    '**Archivo:** \`culebrita.cpp\`',
    '',
    '\`\`\`cpp',
    'int main() { return 0; }',
    '\`\`\`',
  ].join('\\n');
  const div = document.createElement('div');
  div.innerHTML = app.renderMarkdownSafe(md);
  const b = div.querySelector('.code-block-btn[data-name]');
  return b ? { nombre: b.getAttribute('data-name'), ext: b.getAttribute('data-ext') } : null;
})()`);
check(
  "el nombre que dice el modelo se usa en la descarga",
  nombres && nombres.nombre === "culebrita" && nombres.ext === "cpp",
  nombres ? `${nombres.nombre}.${nombres.ext}` : "no hay boton",
);

// --- 1c. Los nombres repetidos se distinguen --------------------------------
const repetidos = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const md = [
    '### 2.1 MySQL', '',
    '\`\`\`sql', 'CREATE DATABASE a;', '\`\`\`', '',
    '### 2.2 Microsoft SQL Server', '',
    '\`\`\`sql', 'CREATE DATABASE b;', '\`\`\`',
  ].join('\\n');
  const div = document.createElement('div');
  div.innerHTML = app.renderMarkdownSafe(md);
  return Array.from(div.querySelectorAll('.code-block-btn[data-name]'))
    .filter(b => !b.textContent.includes('todo'))
    .map(b => b.getAttribute('data-name') + '.' + b.getAttribute('data-ext'));
})()`);
check(
  "dos bloques iguales se descargan con nombres distintos",
  repetidos.length === 2 && repetidos[0] !== repetidos[1],
  repetidos.join(" | "),
);

// --- 1d. El caso REAL de QA: un manual en markdown con vallas de 4 ---------
// Respuesta real de minimax-m3.1-flash:cloud (28/11/2026). El manual va
// envuelto en vallas de CUATRO backticks y lleva un bloque de arbol de
// ficheros de TRES backticks dentro.
const real = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const md = [
    '# 3. Manual de instrucciones en Markdown', '',
    '**Archivo:** \`MANUAL.md\`', '',
    '\`\`\`\`markdown',
    '# Manual de instrucciones', '',
    '## 2. Estructura de archivos', '',
    '\`\`\`text',
    'proyecto/',
    '|-- culebrita.cpp',
    '\`\`\`', '',
    '## 3. Requisitos',
    '\`\`\`\`', '',
    '---', '',
    'Fin del documento.',
  ].join('\\n');
  const div = document.createElement('div');
  div.innerHTML = app.renderMarkdownSafe(md);
  const bloques = div.querySelectorAll('pre > code');
  const primero = bloques[0];
  const botones = Array.from(div.querySelectorAll('.code-block-btn[data-name]'))
    .filter(b => !b.textContent.includes('todo'))
    .map(b => b.getAttribute('data-name') + '.' + b.getAttribute('data-ext'));
  return {
    numeroBloques: bloques.length,
    primero: primero ? primero.textContent : '',
    primeroClass: primero ? primero.className : '',
    parrafos: Array.from(div.querySelectorAll('p')).map(p => p.textContent),
    titulos: Array.from(div.querySelectorAll('h1,h2,h3')).map(h => h.textContent),
    botones,
  };
})()`);
check(
  "el manual con vallas de 4 backticks es UN solo bloque",
  real.numeroBloques === 1,
  `${real.numeroBloques} bloques`,
);
check(
  "y el arbol de ficheros (vallas de 3) queda DENTRO del bloque",
  real.primero.includes("```text") && real.primero.includes("culebrita.cpp"),
  JSON.stringify(real.primero.slice(-40)),
);
check(
  "el titulo del manual sigue siendo un titulo (no se lo come el bloque)",
  real.titulos.some((t) => /Manual de instrucciones en Markdown/.test(t)),
  real.titulos.join(" | "),
);
check(
  "y el texto de despues sigue siendo un parrafo",
  real.parrafos.some((p) => /Fin del documento/.test(p)),
  real.parrafos.join(" | "),
);
check(
  "el manual se descarga con el nombre que dice el modelo",
  real.botones.length === 1 && real.botones[0] === "MANUAL.md",
  real.botones.join(" | "),
);

// --- 2. La medida en el navegador -------------------------------------------
// Se mete un mensaje real en un chat y se mide el bloque.
const medidas = await cdp.evaluate(`(async () => {
  const app = window.msnai;
  const chat = {
    id: 'e44-' + Date.now(),
    title: 'E44', titleManuallySet: true,
    date: new Date().toISOString(),
    model: app.availableModels[0].name,
    messages: [], attachments: [], isExpertRoom: false,
  };
  app.chats.unshift(chat);
  app.selectChat(chat.id);
  const lineas = [];
  for (let i = 0; i < 120; i++) lineas.push('SELECT ' + i + ' FROM t;');
  chat.messages.push({
    type: 'ai', model: chat.model,
    content: '\`\`\`sql\\n' + lineas.join('\\n') + '\\n\`\`\`',
    timestamp: new Date().toISOString(),
  });
  app.renderMessages(chat);
  await new Promise(r => setTimeout(r, 300));
  const wrapper = document.querySelector('.code-block-wrapper');
  const code = document.querySelector('.message-content pre code');
  const pre = document.querySelector('.message-content pre');
  if (!wrapper || !code || !pre) return { error: 'no hay bloque' };
  const cs = getComputedStyle(code);
  const ps = getComputedStyle(pre);
  return {
    wrapperAncho: Math.round(wrapper.getBoundingClientRect().width),
    codeAncho: Math.round(code.getBoundingClientRect().width),
    preAncho: Math.round(pre.getBoundingClientRect().width),
    // El area de contenido del <pre> (sin padding ni barra de scroll): es
    // contra lo que hay que comparar el ancho del <code>.
    preContenido: pre.clientWidth,
    prePadding:
      parseFloat(getComputedStyle(pre).paddingLeft) +
      parseFloat(getComputedStyle(pre).paddingRight),
    display: cs.display,
    altoPre: Math.round(pre.getBoundingClientRect().height),
    altoCode: Math.round(code.getBoundingClientRect().height),
    maxHeight: ps.maxHeight,
    overflowY: ps.overflowY,
    overflowX: ps.overflowX,
  };
})()`);

check(
  "el <code> ocupa todo el ancho del bloque (no queda hueco a la derecha)",
  medidas.codeAncho + medidas.prePadding >= medidas.preContenido - 2,
  medidas.error
    ? medidas.error
    : `code=${medidas.codeAncho}px +padding=${medidas.prePadding}px area=${medidas.preContenido}px`,
);
check(
  "y es un bloque (display:block)",
  medidas.display === "block",
  medidas.display,
);
check(
  "el bloque tiene una altura maxima",
  medidas.maxHeight && medidas.maxHeight !== "none",
  medidas.maxHeight,
);
check(
  "y se puede desplazar en vertical",
  medidas.overflowY === "auto" || medidas.overflowY === "scroll",
  medidas.overflowY,
);
check(
  "el contenido no se sale del bloque (120 lineas caben en la altura maxima)",
  medidas.altoPre <= 460,
  `${medidas.altoPre}px (alto del bloque)`,
);
check(
  "pero el codigo completo sigue dentro (no se recorta)",
  medidas.altoCode > medidas.altoPre,
  `codigo=${medidas.altoCode}px bloque=${medidas.altoPre}px`,
);

console.log(
  fallos === 0
    ? "\n=== TODO EN VERDE ===\n"
    : `\n=== ${fallos} COMPROBACIONES FALLIDAS ===\n`,
);
process.exit(fallos === 0 ? 0 : 1);

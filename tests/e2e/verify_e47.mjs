/**
 * E47: la consola sin errores de carga, el buscador que encuentra la palabra
 * y la continuacion que no rompe el codigo del modelo.
 *
 * Comprueba, en un navegador real, los problemas que reporto QA el 28/11/2026:
 *
 *  1. "En los mensajes de la consola del browser se presentan mensajes de
 *     carga fallida de archivos .js o similares." (los 404 del CDN al pedir
 *     un lenguaje que highlight.js no tiene, y la ruta CSS que no existe)
 *  2. "El boton de buscar en el chat actual no funciona correctamente,
 *     resalta la primer letra de la palabra buscada pero luego elimina el
 *     resaltado y no se localiza la palabra buscada."
 *  3. Al continuar una respuesta, la costura partia el codigo del modelo.
 *  4. Las descargas se llamaban todas igual ("index (1).html"...).
 *
 * Ejecutar con: node tests/e2e/verify_e47.mjs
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

console.log("=== E47: la consola limpia, el buscador y la continuacion ===\n");

await cdp.send("Page.enable");
await cdp.send("Runtime.enable");
await cdp.send("Network.enable");
await cdp.send("Page.navigate", { url: APP_URL });
await waitFor(
  cdp,
  `!!(window.msnai && window.msnai.availableModels && window.msnai.availableModels.length > 0)`,
  40000,
  "carga",
);
await waitForAppReady(cdp);

// ===================================================================
// 1. Ningun 404 al pintar bloques de codigo en muchos lenguajes
// ===================================================================
const r1 = await cdp.evaluate(`(async () => {
  const app = window.msnai;
  const B = String.fromCharCode(96);
  const F = B + B + B;
  const modelo = app.availableModels[0].name;
  const id = 'e47-langs-' + Date.now();
  app.chats.unshift({
    id, type: 'chat', isExpertRoom: false, title: 'E47 lenguajes',
    titleManuallySet: true, date: new Date().toISOString(),
    model: modelo, messages: [], attachments: [],
  });
  app.selectChat(id);
  // Lenguajes que highlight.js NO tiene (o que el modelo escribe con otro
  // nombre): antes cada uno era un 404 en la consola.
  const lenguaje = ['ps1', 'dockerfile', 'cobol', 'mermaid', 'vue', 'asm',
                    'objective-c', 'pascal', 'abap', 'rpg', 'yml', 'sh',
                    'js', 'python', 'cpp', 'golang', 'rs'];
  const bloques = lenguaje.map(l => F + l + '\\ncontenido de ejemplo\\n' + F).join('\\n\\n');
  app.chats.find(c => c.id === id).messages.push(
    { type: 'user', content: 'ejemplos', timestamp: new Date().toISOString() },
    { type: 'ai', model: modelo, timestamp: new Date().toISOString(),
      content: 'Antes de empezar MARCA, estos son los ejemplos:\\n\\n' + bloques +
               '\\n\\nDespues MARCA viene la conclusion.' },
  );
  app.renderMessages(app.chats.find(c => c.id === id));
  await new Promise(r => setTimeout(r, 1500));
  const area = document.getElementById('messages-area');
  const resaltados = area.querySelectorAll('span[class^="hljs-"]').length;
  const bloquesPintados = area.querySelectorAll('.code-block-wrapper').length;
  return { resaltados, bloquesPintados, total: lenguaje.length };
})()`);

const erroresRed = cdp.redes.filter((r) => r.status >= 400);
check(
  "no hay ninguna peticion fallida al CDN (la consola queda limpia)",
  erroresRed.length === 0,
  erroresRed.map((e) => `${e.status} ${e.url}`).join(" | ") || "0 errores",
);
check(
  "se pintan todos los bloques de codigo",
  r1.bloquesPintados >= r1.total,
  `${r1.bloquesPintados} de ${r1.total}`,
);
check(
  "y hay palabras reservadas resaltadas",
  r1.resaltados > 0,
  `${r1.resaltados} spans de hljs`,
);

// ===================================================================
// 2. El buscador: la palabra se encuentra mientras se escribe
// ===================================================================
await cdp.evaluate(`(() => {
  document.getElementById('search-current-chat-btn').click();
  const i = document.getElementById('search-term-input');
  i.focus();
  i.value = '';
  return true;
})()`);

const traza = [];
for (const letra of ["M", "A", "R", "C", "A"]) {
  await cdp.send("Input.insertText", { text: letra });
  await sleep(160);
  const s = await cdp.evaluate(`(() => {
    const area = document.getElementById('messages-area');
    return {
      marcas: area.querySelectorAll('mark.search-hit').length,
      grupos: (window.msnai.searchGroups || []).length,
      valor: document.getElementById('search-term-input').value,
      contador: (document.getElementById('search-results-counter')||{}).textContent,
    };
  })()`);
  traza.push({ letra, ...s });
}

const ultimo = traza[traza.length - 1];
check(
  "la palabra buscada se encuentra al terminar de escribirla",
  ultimo.marcas > 0 && ultimo.valor === "MARCA",
  `valor="${ultimo.valor}" marcas=${ultimo.marcas} contador="${ultimo.contador}"`,
);
check(
  "el resaltado NO desaparece al seguir escribiendo (E47)",
  traza.every((t) => t.marcas > 0),
  traza.map((t) => `${t.valor}:${t.marcas}`).join(" "),
);
check(
  "el contador dice cuantas hay",
  /\d+ de \d+/.test(ultimo.contador || ""),
  ultimo.contador,
);

// La navegacion entre coincidencias existe (como el Ctrl+F del navegador).
const nav = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const antes = app.searchHitIndex;
  app.navigateSearchResults(1);
  const despues = app.searchHitIndex;
  const actual = document.querySelectorAll('mark.search-hit-current').length;
  return { antes, despues, actual };
})()`);
check(
  "se puede pasar a la coincidencia siguiente",
  nav.despues !== nav.antes && nav.actual > 0,
  `indice ${nav.antes} -> ${nav.despues}, ${nav.actual} marcas activas`,
);

// Una palabra partida por el resaltado de codigo tambien se encuentra.
const partida = await cdp.evaluate(`(() => {
  const app = window.msnai;
  app.clearSearchResults();
  // "contenido" solo aparece DENTRO de los bloques de codigo.
  const n = app.highlightSearchResults('contenido');
  const marcas = document.querySelectorAll('#messages-area mark.search-hit').length;
  return { n, marcas };
})()`);
check(
  "una palabra dentro del codigo tambien se encuentra",
  partida.n > 0 && partida.marcas >= partida.n,
  `${partida.n} coincidencias, ${partida.marcas} marcas`,
);

// ===================================================================
// 3. La continuacion no rompe el codigo del modelo
// ===================================================================
const costura = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const asm = app.appendWithOverlap(
    "    syscall\\n\\n    mov $",
    "60, %rax\\n    xor %rdi, %rdi\\n",
  );
  const html = app.appendWithOverlap(
    '          <div class',
    '                class="bar"\\n                style="--width: 100%;"\\n',
  );
  return { asm, html };
})()`);
check(
  "un token cortado a mitad no se parte con un salto de linea",
  costura.asm.includes("mov $60, %rax") && !costura.asm.includes("mov $\n60"),
  JSON.stringify(costura.asm.slice(-30)),
);
check(
  "la palabra repetida se quita y la sangria se conserva",
  costura.html.includes('class="bar"') && /\n {16}style=/.test(costura.html),
  JSON.stringify(costura.html.slice(0, 80)),
);

// ===================================================================
// 4. Las descargas no se llaman igual
// ===================================================================
const nombres = await cdp.evaluate(`(() => {
  const app = window.msnai;
  app.nombresDescargados = {};
  return [app.nombreDescargaUnico('index', 'html'),
          app.nombreDescargaUnico('index', 'html'),
          app.nombreDescargaUnico('index', 'html'),
          app.nombreDescargaUnico('styles', 'css')];
})()`);
check(
  "las descargas del mismo nombre llevan sufijo (no hay 'index (1).html')",
  nombres[0] === "index.html" &&
    nombres[1] === "index-2.html" &&
    nombres[2] === "index-3.html" &&
    nombres[3] === "styles.css",
  nombres.join(", "),
);

// ===================================================================
console.log(
  `\n${fallos === 0 ? "✅ E47: todas las comprobaciones pasan" : `❌ E47: ${fallos} fallos`}\n`,
);
process.exit(fallos === 0 ? 0 : 1);

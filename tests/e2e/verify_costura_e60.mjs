/**
 * E60: la costura de la continuacion y el codigo roto dentro de un HTML.
 *
 * Lo que reporto la QA el 03/12/2026 (registros en tmp_msn/logs_pruebas/):
 *
 *  1. En las salas individuales hubo que pedir "Continuar" varias veces
 *     seguidas y el codigo final seguia sin funcionar. La causa: al
 *     continuar, el modelo REPETE el final de lo que ya habia escrito y la
 *     app lo concatenaba a pelo. De los once ficheros que descargo la QA,
 *     dos no compilaban, con la costura en medio de una linea:
 *        ctx.fillRect(x + 11, y +.fillRect(x + 11, y + 9, 4, 5);
 *     La sala lo hacia bien (appendWithOverlap); el chat individual NO.
 *
 *  2. La primera respuesta de gemma4 en la sala de expertos tenia una
 *     llave de cierre sin cerrar DENTRO de un <script> y la app no aviso:
 *     el parser de HTML ve un error que cubre todo el bloque (el codigo del
 *     <script> no es HTML) y lo descartaba como "desajuste de lenguaje".
 *
 * Aqui se comprueba, contra la app real en un Chrome de verdad:
 *
 *   A. Que la app tiene la funcion de quitar el solape.
 *   B. Que al unir la parte nueva con la ya escrita, la linea queda ENTERA
 *      (y el JavaScript resultante compila).
 *   C. Que el chat individual ya no concatena el fragmento a pelo.
 *   D. Que el parser ve el JavaScript roto DENTRO de un bloque HTML.
 *   E. Que un HTML con el JavaScript bien no da ninguna alarma.
 *
 * Ejecutar con: node tests/e2e/verify_costura_e60.mjs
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

console.log("=== E60: la costura de la continuacion (E60) ===\n");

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

// ===================================================================
console.log("\n--- E60.1: la app sabe quitar el solape ---\n");
// ===================================================================
{
  const r = await cdp.evaluate(`(() => {
    const app = window.msnai;
    return {
      existe: typeof app.detectarSolapeContinuacion === 'function',
      sala: /appendWithOverlap/.test(
        app.continuarEnSala ? app.continuarEnSala.toString() : ''
      ),
    };
  })()`);
  check("la app tiene detectarSolapeContinuacion", r.existe);
  check("y la sala sigue usando appendWithOverlap", r.sala);
}

// ===================================================================
console.log("\n--- E60.2: la costura real queda bien ---\n");
// ===================================================================
{
  // El caso REAL de la QA: la costura en medio de una linea de codigo.
  const r = await cdp.evaluate(`(() => {
    const app = window.msnai;
    const previo = '      ctx.fillStyle = "#171717";\\n      ctx.fillRect(x + 11, y +';
    const nuevo = '.fillRect(x + 11, y + 9, 4, 5);\\n      ctx.fillRect(x + e.w - 15, y + 9, 4, 5);';
    const saltar = app.detectarSolapeContinuacion(previo, nuevo);
    const unido = previo + nuevo.slice(saltar);

    // El JavaScript resultante tiene que COMPILAR.
    let compila = true;
    let error = '';
    try {
      new Function(unido.split('\\n').map(l => l.trim()).join('\\n'));
    } catch (e) {
      compila = false;
      error = String(e && e.message ? e.message : e);
    }
    return {
      saltar,
      unido,
      compila,
      error,
      sinSolape: unido.indexOf('y +.fillRect') === -1,
      entero: unido.indexOf('ctx.fillRect(x + 11, y + 9, 4, 5);') !== -1,
    };
  })()`);

  check("detecta el solape de la costura real", r.saltar === 21, `quita ${r.saltar} caracteres`);
  check("la linea queda entera", r.entero);
  check("y no queda texto repetido", r.sinSolape);
  check("el JavaScript resultante compila", r.compila, r.error);
}

// ===================================================================
console.log("\n--- E60.3: el chat individual no concatena a pelo ---\n");
// ===================================================================
{
  const r = await cdp.evaluate(`(() => {
    const app = window.msnai;
    const codigo = app.continuarEnChat ? app.continuarEnChat.toString() : '';
    return {
      usaSolape: /detectarSolapeContinuacion/.test(codigo),
      concatenaAPelo: /turno\\.buffer \\+= token/.test(codigo),
      decideAlFinal: /decidirSolape\\(\\);/.test(codigo),
    };
  })()`);
  check("el chat individual quita el solape", r.usaSolape);
  check("y ya no concatena el fragmento a pelo", !r.concatenaAPelo);
  check("y decide al terminar el stream", r.decideAlFinal);
}

// ===================================================================
console.log("\n--- E60.4: el parser ve el JavaScript de dentro del HTML ---\n");
// ===================================================================
{
  // Se comprueba con la app real (tree-sitter de verdad, no un simulacro).
  //
  // El codigo es el REAL de la primera respuesta de gemma4 en la sala de
  // expertos (el fichero que la QA descargo como "index.html"): le falta
  // una llave de cierre en la entrada 'home' (71 llaves abiertas, 70
  // cerradas). Es el caso que la app NO avisaba.
  const r = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const js = [
      '',
      '    // --- SISTEMA DE ARCHIVOS VIRTUAL ---',
      '    const vfs = {',
      '        \\'/\\': { type: \\'dir\\', children: {',
      '            \\'bin\\': { type: \\'dir\\', children: { \\'ls\\': { type: \\'file\\', content: \\'binary\\' }, \\'mkdir\\': { type: \\'file\\', content: \\'binary\\' } } },',
      '            \\'etc\\': { type: \\'dir\\', children: { \\'passwd\\': { type: \\'file\\', content: \\'root:x:0:0:root:/root:/bin/bash\\' } } },',
      '            \\'home\\': { type: \\'dir\\', children: {',
      '                \\'user\\': { type: \\'dir\\', children: { \\'docs\\': { type: \\'dir\\', children: {} }, \\'hello.txt\\': { type: \\'file\\', content: \\'Hola desde el simulador!\\' } }',
      '            } },',
      '            \\'root\\': { type: \\'dir\\', children: {} },',
      '            \\'var\\': { type: \\'dir\\', children: { \\'log\\': { type: \\'dir\\', children: {} } } },',
      '            \\'tmp\\': { type: \\'dir\\', children: {} }',
      '        } },',
      '        \\'currentPath\\': \\'/\\'',
      '    };',
    ].join('\\n');
    const html = '<html><body><script>' + js + '</script></body></html>';

    // Antes de nada: el JavaScript de dentro esta roto de verdad.
    let compila = true;
    try { new Function(js); } catch (e) { compila = false; }

    const error = await app.revisarBloqueConParser(html, 'html');
    return {
      compila,
      hayError: !!error,
      fila: error ? error.fila : 0,
      tipo: error ? error.tipo : '',
      falta: error ? !!error.falta : false,
    };
  })()`);

  check(
    "el JavaScript del ejemplo esta roto de verdad",
    !r.compila,
    "asi se sabe que la prueba mide algo",
  );
  check(
    "encuentra el error que hay DENTRO del <script>",
    r.hayError,
    r.hayError ? `linea ${r.fila}, "${r.tipo}"` : "no lo encuentra",
  );
  check("y dice que FALTA el simbolo", r.falta);

  // Y si el JavaScript de dentro esta bien, no hay ninguna alarma.
  const r2 = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const html = '<html><body><script>\\nconst a = { b: 1 };\\nfunction f(){ return a.b; }\\n</script></body></html>';
    const error = await app.revisarBloqueConParser(html, 'html');
    return { hayError: !!error };
  })()`);
  check(
    "un HTML con el JavaScript bien NO da ninguna alarma",
    !r2.hayError,
  );
}

// ===================================================================
console.log("\n--- E60.5: el codigo se ve bien en el chat ---\n");
// ===================================================================
{
  // Se mete en el chat el texto YA UNIDO (como lo haria la app) y se
  // comprueba que lo que se ve es lo correcto (no hay costura rota).
  const r = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const id = 'e60-costura-' + Date.now();
    const ahora = new Date().toISOString();
    const chat = {
      id, type: 'chat', isExpertRoom: false, title: 'E60',
      model: (app.availableModels && app.availableModels[0]) ? app.availableModels[0].name : 'x',
      messages: [
        { type: 'user', content: 'dame codigo', timestamp: ahora },
        { type: 'ai', content: 'x', timestamp: ahora },
      ],
      attachments: [],
    };
    app.chats.unshift(chat);
    app.selectChat(id);

    const previo = '      ctx.fillRect(x + 11, y +';
    const nuevo = '.fillRect(x + 11, y + 9, 4, 5);';
    const saltar = app.detectarSolapeContinuacion(previo, nuevo);
    chat.messages[1].content = previo + nuevo.slice(saltar);
    app.renderMessages(chat);
    await new Promise(r => setTimeout(r, 400));

    const textos = [...document.querySelectorAll('#messages-display .message .message-content')]
      .map(e => e.textContent || '');
    const unido = chat.messages[1].content;

    const i = app.chats.findIndex(c => c.id === id);
    if (i >= 0) app.chats.splice(i, 1);
    return {
      unido,
      enPantalla: textos.join('\\n'),
    };
  })()`);

  check(
    "el texto unido no tiene la costura rota",
    r.unido.indexOf("y +.fillRect") === -1 &&
      r.unido.indexOf("ctx.fillRect(x + 11, y + 9, 4, 5);") !== -1,
  );
  check(
    "y lo que se ve en pantalla es lo mismo",
    r.enPantalla.indexOf("ctx.fillRect(x + 11, y + 9, 4, 5);") !== -1,
  );
}

// ===================================================================
console.log("\n--- E60.6: la consola queda limpia ---\n");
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
    ? "\n✅ E60: todo correcto\n"
    : "\n❌ E60: " + fallos + " fallos\n",
);
process.exit(fallos === 0 ? 0 : 1);

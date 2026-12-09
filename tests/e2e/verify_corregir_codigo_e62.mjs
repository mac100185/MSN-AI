/**
 * E62: el boton "Continuar" que pide una CORRECCION de codigo.
 *
 * Lo que reporto la QA el 03/12/2026 (registros en tmp_msn/logs_pruebas/):
 *
 *   "En las salas individuales se tuvo que solicitar a un llm que continue
 *    entregando su respuesta en varias oportunidades seguidas, al final
 *    termino de entregar su propuesta de codigo el cual SI funciono. Lo que
 *    llama la atencion es que el boton continuar se queda PEGADO en el chat,
 *    indicando que falta completar el mensaje: 'El codigo entregado tiene un
 *    error de sintaxis (linea 331, columna 5): no puede funcionar asi'."
 *
 * En los registros se ve que el usuario pulso "Continuar" OCHO VECES seguidas
 * (el mensaje fue de 28 310 a 85 562 caracteres).
 *
 * LA CAUSA: el boton "Continuar" siempre pedia "continua tu respuesta donde se
 * corto". Pero cuando lo que falta no es TEXTO sino un ARREGLO (el codigo
 * tiene un error de sintaxis en un bloque CERRADO), continuar no lo arregla:
 * el modelo seguia escribiendo prosa y el bloque roto se quedaba roto. Y como
 * el aviso se vuelve a poner, el boton se quedaba pegado.
 *
 * Aqui se comprueba, contra la app real en un Chrome de verdad:
 *
 *   A. Que la continuacion manda los datos del bloque ROTO (para poder
 *      pedir la correccion).
 *   B. Que la instruccion que sale de esos datos pide la CORRECCION (y no
 *      "continua donde lo cortaste"), con el bloque roto dentro.
 *   C. Que el bloque corregido SUSTITUYE al roto en el mensaje.
 *   D. Que el boton "Continuar" DESAPARECE (no se queda pegado).
 *   E. Que si el modelo no devuelve el bloque, tampoco se ofrece otra vez
 *      (no hay bucle de pulsaciones).
 *
 * Ejecutar con: node tests/e2e/verify_corregir_codigo_e62.mjs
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

console.log("=== E62: el boton Continuar que pide una correccion de codigo ===\n");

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
 * Monta un chat con un mensaje de IA que tiene un bloque de codigo ROTO
 * (cerrado, con una llave sin cerrar) y devuelve el id del chat.
 */
const PREPARAR = `
  window.__e62_preparar = function () {
    const app = window.msnai;
    const id = 'e62-' + Date.now();
    const ahora = new Date().toISOString();
    const roto = [
      'Aqui va la respuesta:',
      '',
      '\`\`\`html',
      '<html><body>',
      '  <script>',
      '    function f() { return 1;',
      '  </script>',
      '</body></html>',
      '\`\`\`',
      '',
      'Y despues, mas texto.',
    ].join('\\n');
    const chat = {
      id, type: 'chat', isExpertRoom: false, title: 'E62',
      model: (app.availableModels && app.availableModels[0])
        ? app.availableModels[0].name : 'x',
      messages: [
        { type: 'user', content: 'dame una pagina', timestamp: ahora },
        { type: 'ai', content: roto, timestamp: ahora },
      ],
      attachments: [],
    };
    chat.messages[1].truncated = true;
    chat.messages[1].truncatedReason = 'codigo-incompleto';
    chat.messages[1].truncatedCodigo = {
      bloque: 1,
      detalle: 'falta la llave de cierre',
      fila: 5,
      columna: 27,
      codigo: '<html><body>\\n  <script>\\n    function f() { return 1;\\n  </script>\\n</body></html>',
      lenguaje: 'html',
      abierto: false,
    };
    chat.messages[1].truncatedNotice =
      'El codigo entregado tiene un error de sintaxis (linea 5, columna 27).';
    app.chats.unshift(chat);
    app.selectChat(id);
    app.saveChats();
    return id;
  };
  window.__e62_limpiar = function (id) {
    const app = window.msnai;
    const i = app.chats.findIndex(c => c.id === id);
    if (i >= 0) app.chats.splice(i, 1);
    app.saveChats();
  };
  true;
`;

await cdp.evaluate(PREPARAR);

// ===================================================================
console.log("\n--- E62.1: la continuacion pide la CORRECCION ---\n");
// ===================================================================
{
  const r = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const id = window.__e62_preparar();
    const chat = app.chats.find(c => c.id === id);
    const mensaje = chat.messages[1];

    // Se sustituye el envio al modelo por un doble: se guarda lo que se
    // pide (los datos de la continuacion) y se devuelve el bloque corregido.
    let datos = null;
    const original = app.sendToAI;
    app.sendToAI = async function (instruccion, chatId, onToken, a, b, c, turno, cont) {
      datos = cont || null;
      const corregido = [
        '\`\`\`html',
        '<html><body>',
        '  <script>',
        '    function f() { return 1; }',
        '  </script>',
        '</body></html>',
        '\`\`\`',
      ].join('\\n');
      if (typeof onToken === 'function') onToken(corregido);
      return { content: corregido };
    };

    await app.continuarEnChat(chat, mensaje, chat.model, 'INSTRUCCION DE PRUEBA');
    app.sendToAI = original;
    window.__e62_limpiar(id);

    // La instruccion REAL que sale al modelo se construye con esos datos.
    const enviada = datos ? app.getContinuationInstruction(datos) : '';
    return {
      hayDatos: !!datos,
      hayErrorCodigo: !!(datos && datos.errorCodigo),
      prefillVacio: !!(datos && datos.content === '' && datos.openFence === null),
      enviada,
      contenido: mensaje.content,
      truncated: !!mensaje.truncated,
      reason: mensaje.truncatedReason || '',
      tieneRoto: mensaje.content.indexOf('function f() { return 1;\\n') !== -1,
      tieneArreglado: mensaje.content.indexOf('function f() { return 1; }') !== -1,
      errorNotice: mensaje.errorNotice || '',
    };
  })()`);

  check("se han enviado los datos de la continuacion", r.hayDatos);
  check(
    "con los datos del bloque ROTO (para poder pedir la correccion)",
    r.hayErrorCodigo,
  );
  check("y con el prefill VACIO (el modelo no continua: devuelve el bloque)", r.prefillVacio);
  check(
    "la instruccion pide CORREGIR el codigo (no continuar escribiendo)",
    /CORREGIRLO/.test(r.enviada),
    r.enviada.slice(0, 70).replace(/\\n/g, " "),
  );
  check(
    "y dice que no es una pregunta nueva",
    /NO est[aá]s respondiendo a una pregunta nueva/.test(r.enviada),
  );
  check(
    "y lleva el bloque roto dentro (el modelo sabe que corregir)",
    r.enviada.indexOf("function f() { return 1;") !== -1,
  );
  check(
    "y dice donde esta el error",
    /linea 5/.test(r.enviada) && /columna 27/.test(r.enviada),
  );
  check(
    "el bloque roto se ha SUSTITUIDO por el corregido",
    !r.tieneRoto && r.tieneArreglado,
  );
  check(
    "y el resto del mensaje se conserva",
    r.contenido.indexOf("Aqui va la respuesta:") !== -1 &&
      r.contenido.indexOf("Y despues, mas texto.") !== -1,
  );
  check(
    "el mensaje ya NO esta marcado como incompleto (el boton desaparece)",
    !r.truncated && !r.reason,
    `truncated=${r.truncated} reason=${r.reason || "(ninguno)"}`,
  );
  check("y no hay aviso de error (todo fue bien)", !r.errorNotice, r.errorNotice);
}

// ===================================================================
console.log("\n--- E62.2: si el modelo no corrige, no hay bucle ---\n");
// ===================================================================
{
  const r = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const id = window.__e62_preparar();
    const chat = app.chats.find(c => c.id === id);
    const mensaje = chat.messages[1];

    // El modelo NO devuelve el bloque corregido (devuelve prosa).
    const original = app.sendToAI;
    app.sendToAI = async function (instruccion, chatId, onToken) {
      if (typeof onToken === 'function') onToken('Lo siento, no puedo.');
      return { content: 'Lo siento, no puedo.' };
    };

    await app.continuarEnChat(chat, mensaje, chat.model, 'INSTRUCCION DE PRUEBA');
    app.sendToAI = original;
    window.__e62_limpiar(id);

    return {
      truncated: !!mensaje.truncated,
      reason: mensaje.truncatedReason || '',
      errorNotice: mensaje.errorNotice || '',
      truncatedNotice: mensaje.truncatedNotice || '',
      correcciones: Number(mensaje.correccionesIntentadas || 0),
    };
  })()`);

  // E74: cuando el modelo NO devuelve el bloque corregido, la app NO
  // deja al usuario en un callejon sin salida: el boton "Continuar" se
  // queda (el codigo sigue roto y el usuario tiene que poder volver a
  // pedirlo) y el intento fallido CUENTA (el tope son dos).
  //
  // Antes (E62) el boton desaparecia y solo quedaba un aviso que
  // obligaba a corregir el codigo a mano (medido el 09/12/2026 en los
  // registros de la QA: el usuario tuvo que escribir "tu codigo presenta
  // errores corrigelo" a mano).
  check(
    "el mensaje SIGUE marcado como incompleto (el boton se queda)",
    r.truncated && r.reason === "codigo-incompleto",
    `truncated=${r.truncated} reason=${r.reason || "(ninguno)"}`,
  );
  check(
    "y el intento fallido CUENTA",
    r.correcciones === 1,
    `${r.correcciones} correcciones`,
  );
  check(
    "y se avisa de que se puede volver a intentarlo",
    r.truncatedNotice.length > 0,
    r.truncatedNotice.slice(0, 70),
  );
}

// ===================================================================
console.log("\n--- E62.3: la consola queda limpia ---\n");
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
    ? "\n✅ E62: todo correcto\n"
    : "\n❌ E62: " + fallos + " fallos\n",
);
process.exit(fallos === 0 ? 0 : 1);

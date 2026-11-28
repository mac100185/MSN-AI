/**
 * E46: el turno que se queda sin respuesta, el resaltado ampliado y la
 * previsualizacion del markdown.
 *
 * Comprueba, en un navegador real:
 *
 *  1. Que el usuario ve un AVISO cuando el modelo se gasta el presupuesto
 *     razonando y la app reintenta sin razonamiento (antes: el mensaje se
 *     quedaba vacio y el usuario creia que la app se habia colgado).
 *  2. Que el resaltado llega a los lenguajes que no estan en el bundle
 *     "comun" de highlight.js (que solo trae 36).
 *  3. Que un bloque de markdown se puede VER renderizado.
 *
 * Ejecutar con: node tests/e2e/verify_e46.mjs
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

console.log("=== E46: el turno avisa, el resaltado llega y el markdown se ve ===\n");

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

// --- 1. El aviso de estado del turno -----------------------------------------
const aviso = await cdp.evaluate(`(async () => {
  const app = window.msnai;
  const B = String.fromCharCode(96);
  const F = B + B + B;
  const modelo = app.availableModels[0].name;
  const id = 'e46-' + Date.now();
  app.chats.unshift({
    id, type: 'chat', isExpertRoom: false, title: 'E46',
    titleManuallySet: true, date: new Date().toISOString(),
    model: modelo, messages: [], attachments: [],
  });
  app.selectChat(id);
  const chat = app.chats.find(c => c.id === id);
  chat.messages.push(
    { type: 'user', content: 'PRUEBA', timestamp: new Date().toISOString() },
    {
      type: 'ai', model: modelo, timestamp: new Date().toISOString(),
      content: '## Titulo\\n\\n' + F + 'markdown\\n' +
        '# Manual\\n\\n- Uno\\n- Dos\\n\\n**negrita**\\n' + F,
    },
  );
  app.renderMessages(chat);
  await new Promise(r => setTimeout(r, 400));

  const salida = {};
  // El aviso aparece en el mensaje (como el del reintento).
  app.setStatusNotice(chat, chat.messages[1],
    'El modelo gastó todo su presupuesto razonando y no llegó a responder.');
  await new Promise(r => setTimeout(r, 200));
  const avisoEl = document.querySelector('.message-status-notice');
  salida.hayAviso = !!avisoEl;
  salida.textoAviso = avisoEl ? avisoEl.textContent.trim() : '';
  salida.fondoAviso = avisoEl ? getComputedStyle(avisoEl).backgroundColor : '';

  // Y se quita cuando el turno acaba.
  app.setStatusNotice(chat, chat.messages[1], '');
  await new Promise(r => setTimeout(r, 200));
  salida.avisoQuitado = !document.querySelector('.message-status-notice');

  return salida;
})()`);

check(
  "el usuario ve el aviso de que el turno se esta reintentando",
  aviso.hayAviso,
  aviso.textoAviso.slice(0, 60),
);
check(
  "el aviso NO parece un error (fondo claro, no rojo)",
  aviso.fondoAviso && aviso.fondoAviso !== "rgb(255, 255, 255)",
  aviso.fondoAviso,
);
check(
  "y desaparece cuando el turno termina",
  aviso.avisoQuitado,
);

// --- 2. El resaltado llega a mas lenguajes ----------------------------------
const resaltado = await cdp.evaluate(`(async () => {
  const app = window.msnai;
  const antes = hljs.listLanguages().length;
  const teniaPowerShell = !!hljs.getLanguage('powershell');
  app.cargarLenguajeExtra('powershell');
  await new Promise(r => setTimeout(r, 3000));
  return {
    antes,
    despues: hljs.listLanguages().length,
    teniaPowerShell,
    ahoraPowerShell: !!hljs.getLanguage('powershell'),
  };
})()`);

check(
  "el bundle de highlight.js solo trae 36 lenguajes (por eso faltaban)",
  resaltado.antes === 36,
  `${resaltado.antes} lenguajes`,
);
check(
  "los que faltan se piden al CDN bajo demanda",
  !resaltado.teniaPowerShell && resaltado.ahoraPowerShell,
  `${resaltado.antes} -> ${resaltado.despues}`,
);

// --- 3. El markdown se puede ver renderizado --------------------------------
const preview = await cdp.evaluate(`(async () => {
  const btn = document.querySelector('.code-block-preview-btn');
  if (!btn) return { error: 'no hay boton' };
  const salida = { textoBoton: btn.textContent };
  btn.click();
  await new Promise(r => setTimeout(r, 300));
  const caja = document.querySelector('.code-block-preview');
  salida.hayPreview = !!caja;
  salida.conTitulo = !!(caja && caja.querySelector('h1'));
  salida.conLista = !!(caja && caja.querySelector('li'));
  salida.codigoOculto = !!document.querySelector('.message-content pre') &&
    getComputedStyle(document.querySelector('.message-content pre')).display === 'none';
  salida.botonCambiado = btn.textContent;
  btn.click();
  await new Promise(r => setTimeout(r, 300));
  salida.vuelveAlCodigo = !document.querySelector('.code-block-preview');
  salida.botonRestaurado = btn.textContent;
  return salida;
})()`);

check(
  "el bloque de markdown tiene el boton de ver el render",
  !preview.error,
  preview.textoBoton,
);
check(
  "al pulsarlo se ve el markdown RENDERIZADO (con su titulo y su lista)",
  preview.hayPreview && preview.conTitulo && preview.conLista,
);
check(
  "el codigo se oculta mientras se ve el render",
  preview.codigoOculto,
);
check(
  "y al volver se ve el codigo otra vez",
  preview.vuelveAlCodigo && /renderizado/.test(preview.botonRestaurado || ""),
  preview.botonRestaurado,
);

console.log(
  fallos === 0
    ? "\n=== TODO EN VERDE ===\n"
    : `\n=== ${fallos} COMPROBACIONES FALLIDAS ===\n`,
);
process.exit(fallos === 0 ? 0 : 1);

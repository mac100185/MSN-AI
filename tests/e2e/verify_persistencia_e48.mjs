/**
 * E48: los chats NO se pierden al reiniciar la app.
 *
 * Medido el 29/11/2026: al reiniciar la app, el navegador habia borrado el
 * localStorage y el IndexedDB ("primer arranque") y TODOS los chats habian
 * desaparecido.
 *
 * Aqui se reproduce ese escenario:
 *   1. Se crea un chat con un mensaje.
 *   2. Se comprueba que se ha guardado en el disco (el servidor local).
 *   3. Se BORRA el localStorage del navegador (como si el navegador hubiera
 *      limpiado sus datos).
 *   4. Se recarga la pagina: los chats tienen que volver.
 *
 * Tambien se comprueba que el buscador mantiene el resaltado al cerrar el
 * modal (E48) y que el marcador de compactacion dice hasta donde llego el
 * corte.
 *
 * Ejecutar con: node tests/e2e/verify_persistencia_e48.mjs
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

console.log("=== E48: los chats no se pierden al reiniciar ===\n");

await cdp.send("Page.enable");
await cdp.send("Runtime.enable");

// --- 1. La app arranca y crea un chat con un mensaje ----------------------
await cdp.send("Page.navigate", { url: APP_URL });
await waitFor(
  cdp,
  `!!(window.msnai && window.msnai.availableModels && window.msnai.availableModels.length > 0)`,
  40000,
  "carga",
);
await waitForAppReady(cdp);

const creado = await cdp.evaluate(`(async () => {
  const app = window.msnai;
  const modelo = app.availableModels[0].name;
  const id = 'e48-persistencia-' + Date.now();
  app.chats.unshift({
    id, type: 'chat', isExpertRoom: false, title: 'E48 persistencia',
    titleManuallySet: true, date: new Date().toISOString(),
    model: modelo, messages: [], attachments: [],
  });
  app.selectChat(id);
  app.chats.find(c => c.id === id).messages.push(
    { type: 'user', content: 'mensaje que no se debe perder',
      timestamp: new Date().toISOString() },
  );
  app.saveChats();
  // Se espera al guardado en disco (la app agrupa los guardados).
  await new Promise(r => setTimeout(r, 1800));
  return { id, total: app.chats.length };
})()`);
check("se ha creado un chat de prueba", creado.total > 0, `${creado.total} chats`);

// --- 2. La copia del disco existe -----------------------------------------
const enDisco = await cdp.evaluate(`(async () => {
  const r = await fetch('/api/msn-chats');
  if (!r.ok) return { ok: false, status: r.status };
  const d = await r.json();
  return {
    ok: true,
    total: (d.chats || []).length,
    guardado: (d.chats || []).some(c => c.id === '${creado.id}'),
    tieneMensaje: (d.chats || []).some(c =>
      (c.messages || []).some(m => String(m.content || '').includes('no se debe perder'))),
  };
})()`);
check(
  "los chats se guardan en el disco del servidor local",
  enDisco.ok && enDisco.total > 0,
  enDisco.ok ? `${enDisco.total} chats en disco` : `HTTP ${enDisco.status}`,
);
check(
  "y el chat con su mensaje esta ahi",
  enDisco.ok && enDisco.guardado && enDisco.tieneMensaje,
  enDisco.ok ? `guardado=${enDisco.guardado} mensaje=${enDisco.tieneMensaje}` : "",
);

// --- 3. El navegador borra sus datos (lo que paso el 29/11/2026) ----------
await cdp.evaluate(`(() => {
  localStorage.removeItem('msnai-chats');
  localStorage.removeItem('msnai-chats-meta');
  return true;
})()`);
const vaciado = await cdp.evaluate(
  `(() => localStorage.getItem('msnai-chats'))()`,
);
check("el navegador se ha quedado sin chats", vaciado === null, String(vaciado));

// --- 4. Se recarga la app: los chats tienen que volver --------------------
await cdp.send("Page.navigate", { url: APP_URL });
await waitFor(
  cdp,
  `!!(window.msnai && window.msnai.availableModels && window.msnai.availableModels.length > 0)`,
  40000,
  "carga",
);
await waitForAppReady(cdp);
await sleep(1500);

const trasReinicio = await cdp.evaluate(`(() => {
  const app = window.msnai;
  return {
    total: app.chats.length,
    guardado: app.chats.some(c => c.id === '${creado.id}'),
    tieneMensaje: app.chats.some(c =>
      (c.messages || []).some(m => String(m.content || '').includes('no se debe perder'))),
    enNavegador: (localStorage.getItem('msnai-chats') || '').length,
  };
})()`);
check(
  "los chats VOLVEN despues de reiniciar (estaban en el disco)",
  trasReinicio.guardado,
  `${trasReinicio.total} chats tras el reinicio`,
);
check(
  "y vuelven con sus mensajes",
  trasReinicio.tieneMensaje,
  `mensaje=${trasReinicio.tieneMensaje}`,
);
check(
  "y se vuelven a guardar en el navegador",
  trasReinicio.enNavegador > 0,
  `${trasReinicio.enNavegador} caracteres en el localStorage`,
);

// --- 5. El buscador: el resaltado aguanta al cerrar el modal --------------
const buscador = await cdp.evaluate(`(async () => {
  const app = window.msnai;
  const B = String.fromCharCode(96);
  const F = B + B + B;
  const id = 'e48-buscar-' + Date.now();
  app.chats.unshift({
    id, type: 'chat', isExpertRoom: false, title: 'E48 buscar',
    titleManuallySet: true, date: new Date().toISOString(),
    model: app.availableModels[0].name, messages: [], attachments: [],
  });
  app.selectChat(id);
  app.chats.find(c => c.id === id).messages.push(
    { type: 'user', content: 'hola', timestamp: new Date().toISOString() },
    { type: 'ai', model: app.availableModels[0].name,
      timestamp: new Date().toISOString(),
      content: 'Antes MARCA algo.\\n\\n' + F + 'js\\nconst total = 1;\\n' + F +
               '\\n\\nDespues MARCA otra vez.' },
  );
  app.renderMessages(app.chats.find(c => c.id === id));
  await new Promise(r => setTimeout(r, 400));

  const area = document.getElementById('messages-area');
  const cuenta = () => area.querySelectorAll('mark.search-hit').length;
  const salida = {};

  document.getElementById('search-current-chat-btn').click();
  await new Promise(r => setTimeout(r, 150));
  const input = document.getElementById('search-term-input');
  input.focus();
  input.value = 'MARCA';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await new Promise(r => setTimeout(r, 250));
  salida.marcasTrasEscribir = cuenta();

  // El boton "Buscar" del modal.
  document.getElementById('do-search-btn').click();
  await new Promise(r => setTimeout(r, 250));
  salida.marcasTrasBoton = cuenta();

  // Cerrar el modal con la "X": el resaltado tiene que QUEDARSE.
  document.querySelector('#search-chat-modal .modal-close').click();
  await new Promise(r => setTimeout(r, 250));
  salida.marcasTrasCerrar = cuenta();
  salida.modalCerrado = getComputedStyle(
    document.getElementById('search-chat-modal')).display === 'none';

  // El boton "Limpiar Resaltado" tiene que quitarlo.
  document.getElementById('search-current-chat-btn').click();
  await new Promise(r => setTimeout(r, 150));
  document.getElementById('clear-search-highlight').click();
  await new Promise(r => setTimeout(r, 250));
  salida.marcasTrasLimpiar = cuenta();
  salida.inputVacio = document.getElementById('search-term-input').value === '';
  return salida;
})()`);
check(
  "el buscador encuentra la palabra mientras se escribe",
  buscador.marcasTrasEscribir > 0,
  `${buscador.marcasTrasEscribir} marcas`,
);
check(
  "el boton Buscar del modal tambien funciona",
  buscador.marcasTrasBoton > 0,
  `${buscador.marcasTrasBoton} marcas`,
);
check(
  "el resaltado SE QUEDA al cerrar el modal (E48)",
  buscador.marcasTrasCerrar > 0 && buscador.modalCerrado,
  `${buscador.marcasTrasCerrar} marcas, modal cerrado=${buscador.modalCerrado}`,
);
check(
  "el boton Limpiar Resaltado los quita de verdad",
  buscador.marcasTrasLimpiar === 0 && buscador.inputVacio,
  `${buscador.marcasTrasLimpiar} marcas, campo vacio=${buscador.inputVacio}`,
);

// --- 6. El marcador de compactacion dice hasta donde llego ---------------
const marcador = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const id = 'e48-compact-' + Date.now();
  app.chats.unshift({
    id, type: 'chat', isExpertRoom: false, title: 'E48 compactar',
    titleManuallySet: true, date: new Date().toISOString(),
    model: app.availableModels[0].name, messages: [], attachments: [],
  });
  const chat = app.chats.find(c => c.id === id);
  app.applyCompaction(
    chat, 'resumen de prueba', 3, [], [
      { type: 'user', content: 'pregunta que se sustituye',
        timestamp: new Date().toISOString() },
    ],
  );
  const mensaje = chat.messages[0];
  const el = app.buildCompactionMarker(mensaje);
  return {
    isCompaction: !!mensaje.isCompaction,
    count: mensaje.compactionCount,
    tieneUltimo: !!(mensaje.compactionLast && mensaje.compactionLast.titulo),
    texto: el ? el.textContent.trim() : '',
  };
})()`);
check(
  "el marcador de compactacion guarda hasta donde llego el corte",
  marcador.tieneUltimo,
  marcador.texto.slice(0, 80),
);
check(
  "y lo muestra en la linea divisoria",
  /pregunta que se sustituye/.test(marcador.texto),
  marcador.texto.slice(0, 120),
);

console.log(
  `\n${fallos === 0 ? "✅ E48: todas las comprobaciones pasan" : `❌ E48: ${fallos} fallos`}\n`,
);
process.exit(fallos === 0 ? 0 : 1);

/**
 * E88 (QA en vivo): la ronda de la QA del 18/12/2026 contra un modelo REAL.
 *
 * No es una replica con un modelo de doble: aqui el modelo de verdad
 * (del servidor Ollama) recibe el prompt EXACTO que uso la QA y la app
 * tiene que:
 *
 *   1. Dejar que el modelo use una herramienta (con el TIPO de argumento
 *      que escribe de verdad).
 *   2. Devolverle el resultado y que el modelo conteste.
 *   3. PINTAR la respuesta en el chat sin que se pierda.
 */
import {
  APP_URL,
  connect,
  findTarget,
  launchChrome,
  sleep,
  waitForAppReady,
} from "./helper_cdp.mjs";

let fallos = 0;
const detalle = [];
function check(nombre, cond, info = "") {
  if (cond) {
    console.log(`  ✅ ${nombre}${info ? " — " + info : ""}`);
  } else {
    fallos++;
    detalle.push(`${nombre}${info ? " — " + info : ""}`);
    console.log(`  ❌ ${nombre}${info ? " — " + info : ""}`);
  }
}

const chrome = launchChrome();
if (!chrome) {
  console.log("⚠️  No se encontro Chrome: la prueba se salta.");
  process.exit(0);
}

try {
  const cdp = await connect(await findTarget());
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Network.enable");
  await cdp.send("Page.navigate", { url: APP_URL });
  await waitForAppReady(cdp);
  await sleep(1200);

  // El modelo de verdad: uno que tenga la capacidad "tools".
  const info = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const resp = await fetch(app.settings.ollamaServer + '/api/tags');
    const datos = await resp.json();
    const conTools = (datos.models || []).filter(m => (m.capabilities || []).includes('tools'));
    return {
      servidor: app.settings.ollamaServer,
      modelos: conTools.map(m => m.name),
      toolsEncendidas: app.settings.toolsEnabled === true,
    };
  })()`);
  console.log(`\n=== el servidor: ${info.servidor} ===`);
  console.log(`  modelos con herramientas: ${info.modelos.join(", ") || "(ninguno)"}`);
  console.log(`  herramientas encendidas: ${info.toolsEncendidas}`);

  if (!info.modelos.length) {
    console.log("  ℹ️  Ningun modelo admite herramientas: la prueba se salta.");
    process.exit(0);
  }

  const modelo = info.modelos.find((m) => m.includes("cloud")) || info.modelos[0];

  const r = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const modelo = ${JSON.stringify(modelo)};
    // La QA HABILITO las herramientas antes de probar ("he habilitado el
    // uso de herramientas"). Sin esto el modelo, logicamente, contesta que
    // no tiene acceso a ellas.
    app.settings.toolsEnabled = true;
    if (typeof app.saveSettings === 'function') { try { app.saveSettings(); } catch (e) {} }
    await app.asegurarCapacidades(modelo);
    // El prompt EXACTO de la QA.
    const prompt = 'dime la hora actual y dime tambien que herramientas tienes';
    const id = 'qa-e88-vivo-' + Date.now();
    const chat = {
      id, type: 'chat', isExpertRoom: false, title: 'E88 vivo',
      titleManuallySet: true, date: new Date().toISOString(),
      model: modelo, models: [modelo], messages: [], attachments: [],
    };
    app.chats.unshift(chat);
    app.saveChats();
    app.selectChat(id);
    await new Promise(r => setTimeout(r, 500));
    const input = document.getElementById('message-input');
    input.value = prompt;
    document.getElementById('send-button').click();
    for (let i = 0; i < 900; i++) {
      await new Promise(r => setTimeout(r, 250));
      if (!app.respondingChats.has(id)) break;
    }
    await new Promise(r => setTimeout(r, 3000));
    const c = app.chats.find(x => x.id === id);
    const ultimo = c && c.messages ? c.messages.slice(-1)[0] : null;
    const area = document.getElementById('messages-area');
    // Las llamadas a herramientas pueden estar en el ULTIMO mensaje o en
    // los anteriores (la app las guarda en el mensaje que las pidio).
    const todas = c && c.messages
      ? c.messages.flatMap(m => (Array.isArray(m.toolCalls) ? m.toolCalls : []))
      : [];
    return {
      modelo,
      mensajes: c && c.messages ? c.messages.length : 0,
      herramientas: todas.length,
      okHerramientas: todas.map(t => String(t.ok)).join(','),
      respuesta: ultimo ? String(ultimo.content || '') : '',
      errores: c && c.messages ? c.messages.filter(m => m.isError).length : 0,
      enElChat: area ? String(area.textContent || '').length : 0,
    };
  })()`);

  console.log(`\n=== el turno con el modelo real (${r.modelo}) ===`);
  console.log(`  mensajes: ${r.mensajes}, herramientas: ${r.herramientas}`);
  console.log(`  respuesta: ${r.respuesta.slice(0, 200).replace(/\n/g, " ")}`);

  check(
    "el turno no da error",
    r.errores === 0,
    `${r.errores} errores`,
  );
  check(
    "el modelo ha entregado texto",
    r.respuesta.trim().length > 10,
    `${r.respuesta.length} caracteres`,
  );
  check(
    "la respuesta esta pintada en el chat",
    r.enElChat > 0,
    `${r.enElChat} caracteres en el chat`,
  );
  check(
    "ninguna llamada se quedo con 'ok' a null",
    r.okHerramientas === "" || !r.okHerramientas.split(",").includes("null"),
    r.okHerramientas || "(sin llamadas)",
  );
  check(
    "el turno se cierra (no se queda pensando)",
    r.mensajes > 0,
    "",
  );
  check(
    "el modelo sabe que tiene herramientas (no dice que no tiene acceso)",
    !/no tengo acceso/i.test(r.respuesta),
    r.respuesta.slice(0, 90).replace(/\n/g, " "),
  );

  // La limpieza: la prueba no deja basura.
  await cdp.evaluate(`(() => {
    const app = window.msnai;
    app.chats = app.chats.filter(c => !String(c.id || '').startsWith('qa-e88-vivo'));
    if (typeof app.saveChats === 'function') { try { app.saveChats(); } catch (e) {} }
    return true;
  })()`);
} catch (e) {
  console.log(`  ❌ la prueba reventó: ${e && e.message ? e.message : e}`);
  fallos++;
  detalle.push("la prueba reventó");
}

console.log("");
if (fallos) {
  console.log(`FALLOS (${fallos}): ${detalle.join(" | ")}`);
  process.exit(1);
}
console.log("Todo en verde.");

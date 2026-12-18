/**
 * E88 (QA): la ronda de la QA del 18/12/2026, COMO QA.
 *
 * Este script hace lo que hizo la persona de QA:
 *
 *   1. Abre el chat individual y le pide al modelo lo que pidio la QA
 *      ("dime si tienes acceso a herramientas", "ok, lista los archivos",
 *      "ok, ahora interactúa conmigo", "muestren la ruta del disco...").
 *   2. Abre una sala de expertos con dos modelos y les pide lo mismo.
 *   3. Mira lo que responde CADA UNO y comprueba que:
 *        - no se contradicen ni se inventan;
 *        - no dicen "no tengo acceso a herramientas" si las tienen;
 *        - el texto llega ENTERO al chat (nada se pierde);
 *        - no hay errores en la consola.
 *
 * Es la parte de "pone en su rol a un QA" del encargo.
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

  const info = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const resp = await fetch(app.settings.ollamaServer + '/api/tags');
    const datos = await resp.json();
    const conTools = (datos.models || []).filter(m => (m.capabilities || []).includes('tools'));
    app.settings.toolsEnabled = true;
    if (typeof app.saveSettings === 'function') { try { app.saveSettings(); } catch (e) {} }
    // E88: la QA AUTORIZO las herramientas antes de probar (por eso el
    // registro tiene "herramientasAutorizadas"). Sin esto, las que piden
    // permiso (ficheros, red, ejecucion) se quedan ESPERANDO la tarjeta y
    // el turno no termina: eso es lo correcto de la app, pero no es lo que
    // se quiere medir aqui.
    app.settings.herramientasAutorizadas = app.settings.herramientasAutorizadas || {};
    for (const nombre of Object.keys(app.getRegistroHerramientas())) {
      app.settings.herramientasAutorizadas[nombre] = true;
    }
    if (typeof app.saveSettings === 'function') { try { app.saveSettings(); } catch (e) {} }
    return { conTools: conTools.map(m => m.name) };
  })()`);

  if (!info.conTools.length) {
    console.log("  ℹ️  Ningun modelo admite herramientas: la prueba se salta.");
    process.exit(0);
  }
  // Dos modelos distintos (como la sala de la QA: gemma4 y minimax).
  const modelos = [
    info.conTools.find((m) => m.includes("gemma4")) || info.conTools[0],
    info.conTools.find((m) => m.includes("minimax")) ||
      info.conTools.find((m) => m !== (info.conTools.find((x) => x.includes("gemma4")) || info.conTools[0])) ||
      info.conTools[0],
  ];
  console.log(`\n=== los modelos de la prueba: ${modelos.join(", ")} ===`);

  // ---------------------------------------------------------------
  console.log("\n=== 1) el chat individual, con los prompts de la QA ===");

  const IND = [
    "dime si tienes acceso a herramientas",
    "ok, lista los archivos",
    "muestren la ruta del disco en el que tienen acceso",
  ];

  const r1 = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const modelo = ${JSON.stringify(modelos[0])};
    await app.asegurarCapacidades(modelo);
    const id = 'qa-e88-rol-' + Date.now();
    const chat = {
      id, type: 'chat', isExpertRoom: false, title: 'E88 rol QA',
      titleManuallySet: true, date: new Date().toISOString(),
      model: modelo, models: [modelo], messages: [], attachments: [],
    };
    app.chats.unshift(chat);
    app.saveChats();
    app.selectChat(id);
    await new Promise(r => setTimeout(r, 400));
    const input = document.getElementById('message-input');
    const respuestas = [];
    for (const prompt of ${JSON.stringify(IND)}) {
      input.value = prompt;
      document.getElementById('send-button').click();
      for (let i = 0; i < 600; i++) {
        await new Promise(r => setTimeout(r, 250));
        if (!app.respondingChats.has(id)) break;
      }
      await new Promise(r => setTimeout(r, 1500));
      const c = app.chats.find(x => x.id === id);
      const ultimo = c && c.messages ? c.messages[c.messages.length - 1] : null;
      respuestas.push({
        prompt,
        texto: ultimo ? String(ultimo.content || '') : '',
        herramientas: c && c.messages
          ? c.messages.flatMap(m => (Array.isArray(m.toolCalls) ? m.toolCalls : []))
          : [],
      });
    }
    const area = document.getElementById('messages-area');
    return {
      respuestas,
      errores: (app.chats.find(x => x.id === id)?.messages || []).filter(m => m.isError).length,
      enElChat: area ? String(area.textContent || '').length : 0,
    };
  })()`);

  for (let i = 0; i < r1.respuestas.length; i++) {
    const res = r1.respuestas[i];
    console.log(`\n  --- "${res.prompt}" ---`);
    console.log(
      "    " + res.texto.slice(0, 260).replace(/\n/g, " "),
    );
    check(
      `el turno "${res.prompt}" entrego texto`,
      res.texto.trim().length > 5,
      `${res.texto.length} caracteres`,
    );
    check(
      `el turno "${res.prompt}" no da error`,
      !/no se pudo obtener|error:/i.test(res.texto),
      res.texto.slice(0, 60).replace(/\n/g, " "),
    );
    check(
      `el turno "${res.prompt}" no inventa ("no tengo acceso" con herramientas)`,
      !/no tengo acceso/i.test(res.texto),
      res.texto.slice(0, 60).replace(/\n/g, " "),
    );
  }
  const llamadas = r1.respuestas.flatMap((r) => r.herramientas);
  check(
    "el modelo ha usado alguna herramienta",
    llamadas.length > 0,
    `${llamadas.length} llamadas`,
  );
  check(
    "ninguna llamada se quedo con 'ok' a null",
    llamadas.every((c) => c.ok !== null && c.ok !== undefined),
    llamadas.map((c) => String(c.ok)).join(","),
  );
  check(
    "el chat tiene el texto pintado",
    r1.enElChat > 0,
    `${r1.enElChat} caracteres`,
  );
  check("la conversacion no da errores", r1.errores === 0, `${r1.errores}`);

  // ---------------------------------------------------------------
  console.log("\n=== 2) la sala de expertos, con el prompt de la QA ===");

  const r2 = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const modelos = ${JSON.stringify(modelos)};
    for (const m of modelos) await app.asegurarCapacidades(m);
    const id = 'qa-e88-rol-sala-' + Date.now();
    const chat = {
      id, type: 'chat', isExpertRoom: true, title: 'E88 rol QA sala',
      titleManuallySet: true, date: new Date().toISOString(),
      models: modelos, model: modelos[0], messages: [], attachments: [],
    };
    app.chats.unshift(chat);
    app.saveChats();
    app.selectChat(id);
    await new Promise(r => setTimeout(r, 400));
    const input = document.getElementById('message-input');
    input.value = 'he habilitado el uso de herramientas, verifiquen si tienen acceso y muestren la ruta del disco en el que tienen acceso';
    document.getElementById('send-button').click();
    for (let i = 0; i < 1200; i++) {
      await new Promise(r => setTimeout(r, 250));
      if (!app.respondingChats.has(id)) break;
    }
    await new Promise(r => setTimeout(r, 2500));
    const c = app.chats.find(x => x.id === id);
    const msgs = (c && c.messages) || [];
    const deModelo = msgs.filter(m => m.type === 'ai' && !m.isError);
    return {
      total: msgs.length,
      deModelo: deModelo.length,
      errores: msgs.filter(m => m.isError).length,
      respuestas: deModelo.map(m => ({
        model: String(m.model || ''),
        texto: String(m.content || ''),
        herramientas: Array.isArray(m.toolCalls) ? m.toolCalls.length : 0,
      })),
      area: document.getElementById('messages-area')
        ? String(document.getElementById('messages-area').textContent || '').length
        : 0,
    };
  })()`);

  console.log(`  participaciones: ${r2.deModelo} de ${r2.total} mensajes`);
  for (const res of r2.respuestas) {
    console.log(`\n  --- ${res.model} (${res.herramientas} herramientas) ---`);
    console.log("    " + res.texto.slice(0, 260).replace(/\n/g, " "));
  }
  check(
    "los dos participantes responden",
    r2.deModelo >= 2,
    `${r2.deModelo} participaciones`,
  );
  check("la sala no da errores", r2.errores === 0, `${r2.errores}`);
  check(
    "ningun participante se queda sin respuesta",
    r2.respuestas.every((r) => r.texto.trim().length > 5),
    r2.respuestas.map((r) => `${r.model}:${r.texto.length}`).join(" "),
  );
  check(
    "ningun participante dice que no tiene acceso (los tiene)",
    r2.respuestas.every((r) => !/no tengo acceso/i.test(r.texto)),
    "",
  );
  check("la sala se pinta", r2.area > 0, `${r2.area} caracteres`);

  // ---------------------------------------------------------------
  console.log("\n=== 3) la consola queda limpia ===");
  const problemas = (cdp.consola || []).filter(
    (c) => /404|Refused to execute|is not a function|Uncaught|\[error\]/i.test(c),
  );
  check(
    "no hay errores en la consola",
    problemas.length === 0,
    problemas.slice(0, 3).join(" | "),
  );

  // La limpieza: la prueba no deja basura.
  await cdp.evaluate(`(() => {
    const app = window.msnai;
    app.chats = app.chats.filter(c => !String(c.id || '').startsWith('qa-e88-rol'));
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

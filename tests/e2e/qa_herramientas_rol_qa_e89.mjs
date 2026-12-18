/**
 * E89 (QA): la ronda de la QA del 18/12/2026 COMO QA, con los prompts
 * EXACTOS que mando, en el chat individual y en la sala de expertos.
 *
 * Ademas comprueba el requerimiento nuevo: la carpeta de trabajo de los
 * LLM es "workspace/" (no el proyecto), asi que no pueden tocar el codigo
 * de la app.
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
    app.settings.herramientasAutorizadas = app.settings.herramientasAutorizadas || {};
    for (const n of Object.keys(app.getRegistroHerramientas())) app.settings.herramientasAutorizadas[n] = true;
    // E89: el valor que guarda el dialogo de Ajustes (4096) es el que
    // provoco el fallo de la QA.
    app.settings.numCtx = 4096;
    return { conTools: conTools.map(m => m.name) };
  })()`);

  if (!info.conTools.length) {
    console.log("  ℹ️  Ningun modelo admite herramientas: la prueba se salta.");
    process.exit(0);
  }
  const gemma = (info.conTools.find((m) => m.includes("gemma4")) || info.conTools[0]);
  const minimax =
    info.conTools.find((m) => m.includes("minimax")) ||
    info.conTools.find((m) => m !== gemma) ||
    info.conTools[0];
  console.log(`\n=== modelos: ${gemma} | ${minimax} ===`);

  // ---------------------------------------------------------------
  console.log("\n=== 1) el chat individual, con los prompts de la QA ===");

  const IND = [
    "dime si tienes acceso a herramientas",
    "ok, lista los archivos",
    "muestren la ruta del disco en el que tienen acceso",
  ];

  const r1 = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const modelo = ${JSON.stringify(gemma)};
    await app.asegurarCapacidades(modelo);
    const id = 'qa-e89-rol-' + Date.now();
    const chat = {
      id, type: 'chat', isExpertRoom: false, title: 'E89 rol QA',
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
      for (let i = 0; i < 900; i++) {
        await new Promise(r => setTimeout(r, 250));
        if (!app.respondingChats.has(id)) break;
      }
      await new Promise(r => setTimeout(r, 2000));
      const c = app.chats.find(x => x.id === id);
      const ultimo = c && c.messages ? c.messages[c.messages.length - 1] : null;
      const llamadas = c && c.messages
        ? c.messages.flatMap(m => (Array.isArray(m.toolCalls) ? m.toolCalls : []))
        : [];
      respuestas.push({
        prompt,
        texto: ultimo ? String(ultimo.content || '') : '',
        llamadas: llamadas.map(t => ({ n: t.nombre, ok: String(t.ok), res: String(t.resultado||'').slice(0,150) })),
      });
    }
    return { respuestas };
  })()`);

  for (const res of r1.respuestas) {
    console.log(`\n  --- "${res.prompt}" ---`);
    console.log("    " + res.texto.slice(0, 240).replace(/\n/g, " "));
    check(
      `el turno "${res.prompt}" entrego texto`,
      res.texto.trim().length > 5,
      `${res.texto.length} caracteres`,
    );
    check(
      `el turno "${res.prompt}" no dice que no tiene acceso`,
      !/no tengo acceso/i.test(res.texto),
      res.texto.slice(0, 60).replace(/\n/g, " "),
    );
    check(
      `el turno "${res.prompt}" no da error`,
      !/no se pudo obtener|error:/i.test(res.texto),
      res.texto.slice(0, 60).replace(/\n/g, " "),
    );
    for (const c of res.llamadas) {
      console.log(`      herramienta ${c.n} (ok=${c.ok}): ${c.res.replace(/\n/g," ").slice(0,110)}`);
    }
  }
  const todasLlamadas = r1.respuestas.flatMap((r) => r.llamadas);
  check(
    "ninguna llamada se quedo con 'ok' a null",
    todasLlamadas.every((c) => c.ok !== "null"),
    todasLlamadas.map((c) => `${c.n}:${c.ok}`).join(" "),
  );

  // ---------------------------------------------------------------
  console.log("\n=== 2) la sala de expertos, con el prompt de la QA ===");

  const r2 = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const modelos = [${JSON.stringify(gemma)}, ${JSON.stringify(minimax)}];
    for (const m of modelos) await app.asegurarCapacidades(m);
    const id = 'qa-e89-rol-sala-' + Date.now();
    const chat = {
      id, type: 'chat', isExpertRoom: true, title: 'E89 rol QA sala',
      titleManuallySet: true, date: new Date().toISOString(),
      models: modelos, model: modelos[0], messages: [], attachments: [],
      debateMode: true,
    };
    app.chats.unshift(chat);
    app.saveChats();
    app.selectChat(id);
    await new Promise(r => setTimeout(r, 400));
    const input = document.getElementById('message-input');
    input.value = 'busquen la carpeta workspace y diganme que hay dentro';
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
      deModelo: deModelo.length,
      errores: msgs.filter(m => m.isError).length,
      respuestas: deModelo.map(m => ({
        model: String(m.model || ''),
        texto: String(m.content || ''),
      })),
    };
  })()`);

  console.log(`  participaciones: ${r2.deModelo}`);
  for (const res of r2.respuestas) {
    console.log(`\n  --- ${res.model} ---`);
    console.log("    " + res.texto.slice(0, 260).replace(/\n/g, " "));
  }
  check("los dos participantes responden", r2.deModelo >= 2, `${r2.deModelo}`);
  check("la sala no da errores", r2.errores === 0, `${r2.errores}`);
  check(
    "ningun participante dice que no tiene acceso",
    r2.respuestas.every((r) => !/no tengo acceso/i.test(r.texto)),
    "",
  );
  check(
    "ningun participante dice que no ha recibido la pregunta",
    r2.respuestas.every(
      (r) =>
        !/no has escrito ninguna instruccion|no has-plantillado|listo para participar/i.test(
          r.texto,
        ),
    ),
    "",
  );
  check(
    "alguno menciona la carpeta de trabajo (workspace)",
    r2.respuestas.some((r) => /workspace/i.test(r.texto)),
    r2.respuestas.map((r) => r.texto.slice(0, 80)).join(" | ").replace(/\n/g, " "),
  );

  // ---------------------------------------------------------------
  console.log("\n=== 3) el sandbox es la carpeta de trabajo ===");

  const sandbox = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const r = await app.llamarServidorHerramientas('/api/archivos', { accion: 'raiz' });
    const fuera = await app.llamarServidorHerramientas('/api/archivos', { accion: 'leer', ruta: '../msn-ai.js' });
    return { raiz: String(r.raiz || ''), fuera: String(fuera.error || '') };
  })()`);
  console.log(`  raiz: ${sandbox.raiz}`);
  check(
    "la raiz es la carpeta de trabajo (workspace)",
    /workspace/.test(sandbox.raiz),
    sandbox.raiz,
  );
  check(
    "y NO se puede leer el codigo de la app desde ahi",
    /fuera del sandbox|relativas/i.test(sandbox.fuera),
    sandbox.fuera.slice(0, 90),
  );

  // ---------------------------------------------------------------
  console.log("\n=== 4) la consola queda limpia ===");
  const problemas = (cdp.consola || []).filter(
    (c) => /404|Refused to execute|is not a function|Uncaught|\[error\]/i.test(c),
  );
  check(
    "no hay errores en la consola",
    problemas.length === 0,
    problemas.slice(0, 3).join(" | "),
  );

  await cdp.evaluate(`(() => {
    const app = window.msnai;
    app.chats = app.chats.filter(c => !String(c.id || '').startsWith('qa-e89-rol'));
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

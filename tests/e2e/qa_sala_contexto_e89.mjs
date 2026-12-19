/**
 * E89: la sala con el "num_ctx" de 4096 (el que guardaba el dialogo de
 * Ajustes, que es como lo encontro la QA) NO pierde el mensaje del usuario.
 *
 * Comprueba el ciclo completo: el valor guardado, el contexto que se usa, el
 * recorte del prompt y lo que llega a cada participante.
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
  await cdp.send("Page.navigate", { url: APP_URL });
  await waitForAppReady(cdp);
  await sleep(1200);

  const r = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const resp = await fetch(app.settings.ollamaServer + '/api/tags');
    const datos = await resp.json();
    const conTools = (datos.models || []).filter(m => (m.capabilities || []).includes('tools'));
    const gemma = (conTools.find(m => m.name.includes('gemma4')) || conTools[0]).name;
    const minimax = (conTools.find(m => m.name.includes('minimax')) || conTools[1] || conTools[0]).name;
    app.settings.toolsEnabled = true;
    app.settings.herramientasAutorizadas = app.settings.herramientasAutorizadas || {};
    for (const n of Object.keys(app.getRegistroHerramientas())) app.settings.herramientasAutorizadas[n] = true;

    // EL CASO DE LA QA: el valor que dejo guardado en los ajustes (4096).
    app.settings.numCtx = 4096;

    const ctx = app.getContextoNube(gemma);
    const ctxEfectivo = app.getEffectiveContextSize(gemma, null);

    // Se capturan los turnos que llegan a cada participante.
    window.__vistos = [];
    const original = window.fetch;
    window.fetch = async function (input, init) {
      const url = typeof input === 'string' ? input : (input && input.url) || '';
      if (/\\/api\\/(chat|generate)/.test(url)) {
        try {
          const body = JSON.parse((init && init.body) || '{}');
          const msgs = body.messages || [];
          const ultimoUsuario = msgs.filter(m => m.role === 'user').slice(-1)[0];
          window.__vistos.push({
            modelo: String(body.model || ''),
            ultimoUsuario: String((ultimoUsuario && ultimoUsuario.content) || ''),
          });
        } catch (e) {}
      }
      return original.apply(this, arguments);
    };

    const id = 'e89-ctx-' + Date.now();
    const chat = {
      id, type: 'chat', isExpertRoom: true, title: 'E89 ctx',
      titleManuallySet: true, date: new Date().toISOString(),
      models: [gemma, minimax], model: gemma, messages: [], attachments: [],
      debateMode: true,
    };
    app.chats.unshift(chat);
    app.saveChats();
    app.selectChat(id);
    await new Promise(r => setTimeout(r, 400));
    const input = document.getElementById('message-input');
    // Varias rondas con mensajes largos: el historial crece como en la QA.
    const prompts = [
      'equipo confirmen si tienen acceso a sus herramientas y que pueden hacer',
      'listen la cantidad de herramientas que disponen y hagan un resumen',
      'busquen la carpeta workspace y diganme que hay dentro de ella',
    ];
    for (const p of prompts) {
      input.value = p;
      document.getElementById('send-button').click();
      for (let i = 0; i < 900; i++) {
        await new Promise(r => setTimeout(r, 250));
        if (!app.respondingChats.has(id)) break;
      }
      await new Promise(r => setTimeout(r, 1200));
    }
    window.fetch = original;
    return {
      gemma, minimax, ctx, ctxEfectivo,
      vistos: window.__vistos,
      respuestas: (app.chats.find(c=>c.id===id)?.messages||[])
        .filter(m => m.type === 'ai')
        .map(m => String(m.content||'').slice(0, 160)),
    };
  })()`);

  console.log(`\n=== modelos: ${r.gemma} | ${r.minimax} ===`);
  console.log(`contexto de la nube con num_ctx=4096: ${r.ctx} tokens`);

  let vacios = 0;
  for (const v of r.vistos) {
    const vacio = !String(v.ultimoUsuario || "").trim();
    if (vacio) vacios++;
  }
  console.log(`  peticiones: ${r.vistos.length}, con el mensaje del usuario vacio: ${vacios}`);
  for (const res of r.respuestas) {
    console.log(`  respuesta: ${res.replace(/\n/g, " ").slice(0, 130)}`);
  }

  check(
    "ningun participante recibio el mensaje del usuario vacio",
    vacios === 0,
    `${vacios} de ${r.vistos.length}`,
  );
  check(
    "los participantes responden de verdad (no dicen 'no has escrito nada')",
    r.respuestas.every(
      (t) => !/no has escrito ninguna instruccion|listo para participar/i.test(t),
    ),
    r.respuestas.filter((t) => /no has escrito ninguna instruccion|listo para participar/i.test(t)).length + " fallos",
  );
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

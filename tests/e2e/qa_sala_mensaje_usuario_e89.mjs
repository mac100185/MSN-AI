/**
 * E89: la sala de expertos con el contexto PEQUEÑO (el que guardaba el
 * dialogo de Ajustes) y el historial largo de la QA: el mensaje del
 * usuario tiene que llegar a LOS DOS participantes.
 *
 * Es la replica del fallo de la QA: con num_ctx=4096, el prompt se pasaba
 * del presupuesto y el mensaje del usuario llegaba vacio a los
 * participantes.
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

    // E89: el valor que guarda el dialogo de Ajustes (4096) es el que
    // provoking el fallo. Se pone a proposito para comprobar que ya no
    // acota la nube.
    app.settings.numCtx = 4096;
    const contexto = app.getContextoNube(gemma);

    const id = 'e89-sala-' + Date.now();
    const chat = {
      id, type: 'chat', isExpertRoom: true, title: 'E89 sala',
      titleManuallySet: true, date: new Date().toISOString(),
      models: [gemma, minimax], model: gemma, messages: [], attachments: [],
      debateMode: true,
    };
    app.chats.unshift(chat);
    app.saveChats();
    app.selectChat(id);
    await new Promise(r => setTimeout(r, 400));

    // Se capturan los turnos que llegan a cada participante.
    window.__vistosE89 = [];
    const original = window.fetch;
    window.fetch = async function (input, init) {
      const url = typeof input === 'string' ? input : (input && input.url) || '';
      if (/\\/api\\/(chat|generate)/.test(url)) {
        try {
          const body = JSON.parse((init && init.body) || '{}');
          const msgs = body.messages || [];
          const ultimoUsuario = msgs.filter(m => m.role === 'user').slice(-1)[0];
          window.__vistosE89.push({
            modelo: String(body.model || ''),
            usuarios: msgs.filter(m => m.role === 'user').length,
            ultimoUsuario: String((ultimoUsuario && ultimoUsuario.content) || ''),
            turnos: msgs.length,
          });
        } catch (e) {}
      }
      return original.apply(this, arguments);
    };

    const input = document.getElementById('message-input');
    const prompts = [
      'equipo confirmen si tienen acceso a sus herramientas',
      'listen la cantidad de herramientas que disponen',
      'busquen la carpeta workspace y diganme que hay dentro',
    ];
    const respuestas = [];
    for (const p of prompts) {
      const antes = window.__vistosE89.length;
      input.value = p;
      document.getElementById('send-button').click();
      for (let i = 0; i < 900; i++) {
        await new Promise(r => setTimeout(r, 250));
        if (!app.respondingChats.has(id)) break;
      }
      await new Promise(r => setTimeout(r, 1500));
      const vistos = window.__vistosE89.slice(antes);
      respuestas.push({
        prompt: p,
        vistos: vistos.map(v => ({
          modelo: v.modelo,
          ultimoUsuario: v.ultimoUsuario,
          usuarios: v.usuarios,
        })),
        finales: (app.chats.find(c=>c.id===id)?.messages||[])
          .filter(m => m.type === 'ai')
          .slice(-2)
          .map(m => String(m.content||'').slice(0, 120)),
      });
    }
    window.fetch = original;
    return { gemma, minimax, contexto, respuestas };
  })()`);

  console.log(`\n=== modelos: ${r.gemma} | ${r.minimax} ===`);
  console.log(`contexto de la nube con num_ctx=4096: ${r.contexto} tokens`);

  check(
    "el 4096 de fabrica ya no acota la nube",
    r.contexto > 4096,
    `${r.contexto} tokens`,
  );

  let vacios = 0;
  let total = 0;
  for (const res of r.respuestas) {
    console.log(`\n  --- "${res.prompt.slice(0, 50)}" ---`);
    for (const v of res.vistos) {
      total++;
      const vacio = !String(v.ultimoUsuario || "").trim();
      if (vacio) vacios++;
      console.log(
        `    ${v.modelo}: ultimo user = ${JSON.stringify(
          String(v.ultimoUsuario || "").slice(0, 60),
        )}${vacio ? "  <-- VACIO" : ""}`,
      );
    }
    for (const f of res.finales) console.log(`    respuesta: ${f.replace(/\n/g, " ")}`);
  }
  check(
    "NINGUN participante recibio el mensaje del usuario vacio",
    vacios === 0,
    `${vacios} de ${total} vacios`,
  );
  check(
    "todos los participantes recibieron AL MENOS un turno de usuario",
    total > 0 && r.respuestas.every((x) => x.vistos.length >= 1),
    `${total} peticiones`,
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

/**
 * E86 (real): las HERRAMIENTAS contra el servidor Ollama DE VERDAD.
 *
 * QUE COMPRUEBA ESTA PRUEBA:
 *
 *   Que el ciclo completo de herramientas funciona con un modelo real:
 *
 *     1. La app le declara las herramientas al modelo (que el servidor
 *        publica en "capabilities").
 *     2. El modelo PIDE una herramienta ("tool_calls" en la respuesta).
 *     3. La app la EJECUTA y le devuelve el resultado con un turno
 *        "tool".
 *     4. El modelo contesta con la respuesta final, que llega al chat.
 *
 *   Y que la imagen que el modelo entrega (si la entrega) SE PINTA.
 *
 * POR QUE ESTA PRUEBA ES LENTA: usa un modelo LOCAL de verdad (no un
 * doble): en CPU tardan minutos. Por eso va en el grupo de las "lentas"
 * (`--e2e-all`).
 *
 * Si el servidor de Ollama no esta en marcha, la prueba se salta.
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

// El modelo tiene que admitir herramientas (lo publica /api/tags).
let modelo = "";
let capacidades = [];
try {
  const res = await fetch("http://127.0.0.1:11434/api/tags", {
    signal: AbortSignal.timeout(4000),
  });
  const data = await res.json();
  const candidatos = (data.models || []).filter((m) =>
    (m.capabilities || []).includes("tools"),
  );
  // Se prefiere el mas pequeno (en CPU es el que menos tarda).
  candidatos.sort(
    (a, b) => (a.size || 0) - (b.size || 0) || 0,
  );
  if (candidatos.length) {
    modelo = candidatos[0].name;
    capacidades = candidatos[0].capabilities || [];
  }
} catch (e) {
  /* sin servidor: la prueba se salta */
}

if (!modelo) {
  console.log(
    "  ℹ️  No hay ningun modelo que admita herramientas (o Ollama no responde): la prueba se salta.",
  );
  process.exit(0);
}
console.log(`  (modelo: ${modelo} — ${capacidades.join(", ")})`);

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
  await sleep(800);

  console.log("\n=== A) el chat individual pide una herramienta de verdad ===");

  const r = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    app.settings.toolsEnabled = true;
    app.settings.customTools = '';
    const id = 'qa-e86-real-' + Date.now();
    const chat = {
      id, type: 'chat', isExpertRoom: false, title: 'E86 real',
      titleManuallySet: true, date: new Date().toISOString(),
      model: ${JSON.stringify(modelo)},
      messages: [], attachments: [],
    };
    app.chats.unshift(chat);
    app.saveChats();
    app.selectChat(id);
    await new Promise(r => setTimeout(r, 400));
    const input = document.getElementById('message-input');
    input.value = 'Que hora es ahora? Usa la herramienta hora_actual para saberlo.';
    document.getElementById('send-button').click();
    // En CPU el modelo puede tardar minutos.
    for (let i = 0; i < 1200; i++) {
      await new Promise(r => setTimeout(r, 500));
      if (!app.respondingChats.has(id)) break;
    }
    await new Promise(r => setTimeout(r, 2500));
    const area = document.getElementById('messages-area');
    const ultimo = app.chats.find(c => c.id === id)?.messages?.slice(-1)[0];
    return {
      respondiendo: app.respondingChats.has(id),
      bloquesHerramientas: area ? area.querySelectorAll('.message-toolcalls').length : 0,
      textoHerramientas: area
        ? String(area.querySelector('.message-toolcalls')?.textContent || '').slice(0, 120)
        : '',
      texto: ultimo ? String(ultimo.content || '').slice(0, 400) : '',
      toolCalls: ultimo && Array.isArray(ultimo.toolCalls) ? ultimo.toolCalls.length : 0,
      error: area ? /no se pudo obtener|error de servidor/i.test(String(area.textContent || '')) : false,
    };
  })()`);

  check(
    "el turno termina (no se queda colgado)",
    r.respondiendo === false,
    `respondiendo=${r.respondiendo}`,
  );
  check(
    "el modelo PIDIÓ una herramienta y se ve en el chat",
    r.bloquesHerramientas >= 1 && r.toolCalls >= 1,
    `${r.bloquesHerramientas} bloque(s), ${r.toolCalls} llamada(s)`,
  );
  check(
    "el bloque de herramientas nombra la herramienta",
    String(r.textoHerramientas || "").includes("hora_actual"),
    r.textoHerramientas,
  );
  check(
    "la respuesta FINAL llega (el modelo ya tiene el resultado)",
    String(r.texto || "").length > 10,
    String(r.texto || "").slice(0, 120),
  );
  check("el chat NO muestra un error", r.error === false);

  console.log("\n=== B) la sala de expertos pide la herramienta de verdad ===");

  const r2 = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const id = 'qa-e86-real-sala-' + Date.now();
    const chat = {
      id, type: 'chat', isExpertRoom: true, title: 'E86 real sala',
      titleManuallySet: true, date: new Date().toISOString(),
      models: [${JSON.stringify(modelo)}], model: ${JSON.stringify(modelo)},
      messages: [], attachments: [],
    };
    app.chats.unshift(chat);
    app.saveChats();
    app.selectChat(id);
    await new Promise(r => setTimeout(r, 400));
    const input = document.getElementById('message-input');
    input.value = 'Que hora es ahora? Usa la herramienta hora_actual para saberlo.';
    document.getElementById('send-button').click();
    for (let i = 0; i < 1200; i++) {
      await new Promise(r => setTimeout(r, 500));
      if (!app.respondingChats.has(id)) break;
    }
    await new Promise(r => setTimeout(r, 3000));
    const area = document.getElementById('messages-area');
    const ultimo = app.chats.find(c => c.id === id)?.messages?.slice(-1)[0];
    return {
      respondiendo: app.respondingChats.has(id),
      bloquesHerramientas: area ? area.querySelectorAll('.message-toolcalls').length : 0,
      texto: ultimo ? String(ultimo.content || '').slice(0, 400) : '',
      toolCalls: ultimo && Array.isArray(ultimo.toolCalls) ? ultimo.toolCalls.length : 0,
      error: area ? /no se pudo obtener|error de servidor/i.test(String(area.textContent || '')) : false,
    };
  })()`);

  check(
    "el turno de la sala termina",
    r2.respondiendo === false,
    `respondiendo=${r2.respondiendo}`,
  );
  check(
    "la sala PIDIÓ la herramienta y se ve",
    r2.bloquesHerramientas >= 1 && r2.toolCalls >= 1,
    `${r2.bloquesHerramientas} bloque(s), ${r2.toolCalls} llamada(s)`,
  );
  check(
    "la respuesta final de la sala llega",
    String(r2.texto || "").length > 10,
    String(r2.texto || "").slice(0, 120),
  );
  check("la sala NO muestra un error", r2.error === false);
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
console.log("E86 (real): todo correcto.");
process.exit(0);

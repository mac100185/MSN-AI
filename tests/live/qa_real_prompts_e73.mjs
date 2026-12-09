/**
 * E73 (QA real): se replican los prompts EXACTOS de la ronda del 09/12/2026
 * contra los modelos REALES (en la nube, como los usaba la QA) y se
 * comprueba, como lo haria un usuario, que la respuesta es correcta y que se
 * presenta bien.
 *
 *   - "elabora una calculadora cientifica que permita tambien hacer calculo
 *      avanzada y graficos entrega la calculadora en calculadora.html"
 *     (chat individual, minimax-m3.1-flash:cloud)
 *   - el MISMO prompt (chat individual, gemma4:31b-cloud: el que entrego el
 *     "&" suelto de la linea 137)
 *   - "tenemos la tarea de construir un juego web de billar super realista,
 *     para ello gemma4:31b-cloud sera el arquitecto que disene detalladamente
 *     el juebo y minimax-m3.1-flash:cloud sera el desarrollador que lo
 *     construya, entregandolo en un archivo llamado billar_spiel.html"
 *     (sala de expertos, los dos participantes)
 *
 * QUE COMPRUEBA:
 *   A. La respuesta llega CON el codigo (no solo razonamiento).
 *   B. El bloque de codigo se CIERRA (el fichero descargado assembla).
 *   C. NO aparece un "Continuar" fantasma (el "&" suelto no se acusa).
 *   D. Las palabras clave se pintan (las del JavaScript, dentro del HTML).
 *   E. La respuesta NO desaparece al repintarse.
 *   F. En la sala, la respuesta no se degenera en un bucle de "Continuar".
 *
 * Ejecutar:  node tests/live/qa_real_prompts_e73.mjs
 * (necesita Ollama en 127.0.0.1:11434 con los modelos cloud y las
 * credenciales de la nube ya configuradas).
 */
import {
  APP_URL,
  connect,
  findTarget,
  launchChrome,
  sleep,
  waitForAppReady,
} from "../e2e/helper_cdp.mjs";

let fallos = 0;
const detalle = [];
function check(nombre, cond, info = "") {
  if (cond) {
    console.log(`  ✅ ${nombre}${info ? ` — ${info}` : ""}`);
  } else {
    fallos++;
    detalle.push(`${nombre}${info ? ` — ${info}` : ""}`);
    console.log(`  ❌ ${nombre}${info ? ` — ${info}` : ""}`);
  }
}

const PROMPT_CALCULADORA =
  "elabora una calculadora científica que permita también hacer cálculo " +
  "avanzada y gráficos entrega la calculadora en calculadora.html";
const PROMPT_SALA =
  "tenemos la tarea de construir un juego web de billar super realista, " +
  "para ello gemma4:31b-cloud será el arquitecto que diseñe detalladamente " +
  "el juebo y minimax-m3.1-flash:cloud será el desarrollador que lo construya, " +
  "entregándolo en un archivo llamado billar_spiel.html";

const chrome = launchChrome();
if (!chrome) {
  console.log("⚠️  No se encontro Chrome: la prueba se salta.");
  process.exit(0);
}

/** Crea un chat, manda un prompt y espera a que termine. */
const enviar = (cdp, opciones) => cdp.evaluate(`(async () => {
  const app = window.msnai;
  const id = ${JSON.stringify(opciones.id)};
  const modelo = ${JSON.stringify(opciones.modelo)};
  const esSala = ${opciones.esSala ? "true" : "false"};
  const modelos = esSala ? ${JSON.stringify(opciones.modelos || [])} : [modelo];
  const chat = {
    id, type: esSala ? 'expert-room' : 'chat', isExpertRoom: esSala,
    title: ${JSON.stringify(opciones.titulo)}, titleManuallySet: true,
    date: new Date().toISOString(),
    model: modelos[0], models: modelos, messages: [], attachments: [],
  };
  app.chats.unshift(chat);
  app.saveChats();
  app.selectChat(id);
  await new Promise(r => setTimeout(r, 500));

  document.getElementById('message-input').value = ${JSON.stringify(
    opciones.prompt,
  )};
  document.getElementById('send-button').click();
  const limite = ${opciones.limite || 240};
  for (let i = 0; i < limite; i++) {
    await new Promise(r => setTimeout(r, 500));
    if (!app.respondingChats.has(id)) break;
  }
  await new Promise(r => setTimeout(r, 3000));

  const c = app.chats.find(x => x.id === id);
  const deIa = c.messages.filter(m => m && m.type === 'ai');
  const ultimo = deIa[deIa.length - 1];
  const area = document.getElementById('messages-area');
  const botones = [...document.querySelectorAll('button')].filter(b =>
    /continuar/i.test(b.textContent || ''),
  );
  return {
    id,
    mensajes: deIa.length,
    largo: ultimo ? String(ultimo.content || '').length : 0,
    razon: ultimo ? String(ultimo.thinking || '').length : 0,
    truncado: !!(ultimo && ultimo.truncated),
    motivo: ultimo ? String(ultimo.truncatedReason || '') : '',
    continuaciones: ultimo ? Number(ultimo.continuaciones || 0) : 0,
    botones: botones.length,
    hayPre: !!(area && area.querySelector('pre code')),
    contenido: ultimo ? String(ultimo.content || '') : '',
  };
})()`);

try {
  const cdp = await connect(await findTarget());
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Page.navigate", { url: APP_URL });
  await waitForAppReady(cdp).catch(() => {});
  await sleep(1200);

  // ------------------------------------------------------------------
  console.log(
    "\n=== A) chat individual con gemma4:31b-cloud (el del '&' suelto) ===",
  );
  const gemma = await enviar(cdp, {
    id: "qa-e73-real-gemma-" + Date.now(),
    modelo: "gemma4:31b-cloud",
    titulo: "QA E73 real gemma4",
    prompt: PROMPT_CALCULADORA,
  });

  check(
    "la respuesta llega con contenido",
    gemma.largo > 300,
    `${gemma.largo} caracteres`,
  );
  check(
    "el bloque de codigo se ve",
    gemma.hayPre,
  );
  check(
    "no se acusa un error de sintaxis falso (el '&' suelto)",
    gemma.motivo !== "codigo-incompleto",
    `motivo=${gemma.motivo || "(ninguno)"}`,
  );
  check(
    "y NO hay un boton Continuar fantasma",
    gemma.botones === 0,
    `${gemma.botones} botones`,
  );
  check(
    "el codigo esta cerrado (el fichero ensambla)",
    /```/.test(gemma.contenido) &&
      (gemma.contenido.match(/```/g) || []).length % 2 === 0,
    `${(gemma.contenido.match(/```/g) || []).length} vallas`,
  );
  check(
    "y el HTML se cierra",
    /<\/html>/i.test(gemma.contenido),
  );

  // ------------------------------------------------------------------
  console.log(
    "\n=== B) chat individual con minimax-m3.1-flash:cloud (el mismo prompt) ===",
  );
  const minimax = await enviar(cdp, {
    id: "qa-e73-real-minimax-" + Date.now(),
    modelo: "minimax-m3.1-flash:cloud",
    titulo: "QA E73 real minimax",
    prompt: PROMPT_CALCULADORA,
    limite: 600,
  });

  check(
    "la respuesta llega con contenido",
    minimax.largo > 300,
    `${minimax.largo} caracteres`,
  );
  if (minimax.largo <= 300) {
    // Si el modelo se comio el presupuesto PENSANDO, la respuesta llega
    // vacia: lo que tiene que pasar es que el mensaje quede marcado como
    // incompleto y con el boton "Continuar" para pedirla (la E72).
    check(
      "si el modelo solo penso, el mensaje queda con 'Continuar'",
      minimax.truncado && minimax.botones > 0,
      `motivo=${minimax.motivo || "(ninguno)"}, ${minimax.botones} botones`,
    );
  }
  check(
    "no hace falta pulsar Continuar mil veces",
    minimax.continuaciones <= 1,
    `${minimax.continuaciones} continuaciones`,
  );

  // ------------------------------------------------------------------
  console.log("\n=== C) sala de expertos con los dos modelos ===");
  const sala = await enviar(cdp, {
    id: "qa-e73-real-sala-" + Date.now(),
    esSala: true,
    modelos: ["gemma4:31b-cloud", "minimax-m3.1-flash:cloud"],
    titulo: "QA E73 real sala",
    prompt: PROMPT_SALA,
    limite: 600,
  });

  check(
    "los dos participantes responden",
    sala.mensajes >= 2,
    `${sala.mensajes} mensajes`,
  );
  check(
    "la sala NO se queda en un bucle de continuaciones",
    sala.continuaciones <= 2,
    `${sala.continuaciones} continuaciones`,
  );

  // ------------------------------------------------------------------
  console.log(
    "\n=== E) si el codigo esta roto de verdad, se pide la CORRECCION ===",
  );
  const correccion = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const c = app.chats.find(x => x.id === ${JSON.stringify(gemma.id)});
    if (!c) return { error: 'no hay el chat' };
    app.selectChat(c.id);
    await new Promise(r => setTimeout(r, 600));
    const deIa = c.messages.filter(m => m && m.type === 'ai');
    const ultimo = deIa[deIa.length - 1];
    if (!ultimo) return { error: 'no hay mensaje' };

    // Se rompe el codigo a proposito (se quita una llave de cierre) y se
    // marca el mensaje como incompleto, como haria el parser.
    const bloques = app.protectCodeBlocks(String(ultimo.content || '')).bloques || [];
    const bloque = bloques[0];
    if (!bloque || !bloque.code) return { error: 'no hay bloque de codigo' };
    const roto = bloque.code.replace(/\\n\\s*}\\s*\\n/, '\\n');
    ultimo.truncated = true;
    ultimo.truncatedReason = 'codigo-incompleto';
    ultimo.truncatedCodigo = {
      bloque: 1, lenguaje: bloque.lang || 'html', codigo: roto,
      fila: 3, columna: 5, detalle: 'error de verdad', abierto: false,
    };
    app.saveChats();
    app.renderMessages(c);

    const antes = String(ultimo.content || '').length;
    await app.continuarRespuesta(c.id, c.messages.indexOf(ultimo));
    await new Promise(r => setTimeout(r, 4000));
    await new Promise(r => setTimeout(r, 4000));
    const m = c.messages.find(x => x === ultimo) || ultimo;
    // Los botones del MENSAJE (no los de toda la pagina: puede haber otra
    // sala con respuestas a medias).
    const area = document.getElementById('messages-area');
    const elementos = area ? area.querySelectorAll('.message') : [];
    const propio = elementos[c.messages.indexOf(m)] || null;
    const botones = propio
      ? [...propio.querySelectorAll('button')].filter(b =>
          /continuar/i.test(b.textContent || ''),
        )
      : [];
    return {
      antes,
      despues: String(m.content || '').length,
      correcciones: Number(m.correccionesIntentadas || 0),
      truncado: !!m.truncated,
      motivo: String(m.truncatedReason || ''),
      aviso: String(m.errorNotice || ''),
      botones: botones.length,
      textoBotones: botones.map(b => String(b.textContent || '')).join(' | '),
    };
  })()`);

  if (correccion && correccion.error) {
    check("la correccion del bloque", false, correccion.error);
  } else {
    check(
      "la app PIDE la correccion (se cuenta un intento de correccion)",
      correccion.correcciones >= 1,
      `${correccion.correcciones} correcciones`,
    );
    check(
      "y el boton Continuar no se queda pegado",
      correccion.botones === 0,
      `${correccion.botones} botones (${correccion.textoBotones}), ` +
        `truncado=${correccion.truncado}, motivo=${correccion.motivo || "-"}`,
    );
  }

  // ------------------------------------------------------------------
  console.log("\n=== D) el resaltado y la permanencia de la respuesta ===");
  const pintado = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    // Se vuelve al chat de gemma4 (el de la calculadora: lleva un <script>).
    const c = app.chats.find(x => x.id === ${JSON.stringify(gemma.id)});
    if (c) { app.selectChat(c.id); await new Promise(r => setTimeout(r, 600)); }
    const area = document.getElementById('messages-area');
    const bloque = area ? area.querySelector('pre code') : null;
    if (!bloque) return { error: 'no hay bloque de codigo' };
    await app.cargarResaltadorTreesitter('html').catch(() => null);
    await app.cargarResaltadorTreesitter('javascript').catch(() => null);
    await app.cargarResaltadorTreesitter('css').catch(() => null);
    app.repintarPorResaltador('html');
    await new Promise(r => setTimeout(r, 2500));
    const codigo = area.querySelector('pre code');
    const texto = codigo ? codigo.textContent || '' : '';
    const clases = [...(codigo ? codigo.querySelectorAll('span[class]') : [])]
      .map(s => s.className);
    const antes = area.textContent.length;
    return {
      largo: texto.length,
      keywords: clases.filter(c => c.indexOf('hljs-keyword') === 0).length,
      cadenas: clases.filter(c => c.indexOf('hljs-string') === 0).length,
      tieneScript: texto.includes('<script'),
      antes,
    };
  })()`);

  if (pintado && pintado.error) {
    check("el bloque de codigo", false, pintado.error);
  } else {
    check(
      "las palabras clave se pintan",
      pintado.keywords > 0,
      `${pintado.keywords} palabras clave, ${pintado.cadenas} cadenas`,
    );
    check(
      "el texto sigue en pantalla",
      pintado.antes > 300,
      `${pintado.antes} caracteres`,
    );
  }

  await cdp.send("Browser.close").catch(() => {});
} catch (e) {
  fallos++;
  console.log(`  ❌ fallo de la prueba: ${e && e.message ? e.message : e}`);
} finally {
  try {
    chrome.kill("SIGKILL");
  } catch {
    /* ya estaba muerto */
  }
}

console.log("\n" + "=".repeat(60));
if (fallos) {
  console.log(`❌ ${fallos} comprobaciones fallidas:`);
  for (const d of detalle) console.log(`   - ${d}`);
  process.exit(1);
}
console.log("✅ los prompts reales de la QA funcionan con los modelos reales");
process.exit(0);

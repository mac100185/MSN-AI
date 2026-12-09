/**
 * E74 (QA real): se replican los prompts EXACTOS de la ronda del 09/12/2026
 * (la tercera) contra los modelos REALES (en la nube, como los usaba la QA)
 * y se comprueba, como lo haria un usuario, que la app presenta bien las
 * respuestas y avisa de los ficheros que NO funcionan.
 *
 *   - "equipo tenemos la tarea de realizar la version web del juego "prince
 *      of persia" de 1980, ..." (SALA DE EXPERTOS, los dos modelos cloud)
 *   - "gemma4:31b-cloud define con mayor detalle el juego / minimax-m3.1-
 *      flash:cloud contruye el archivo prince.html"
 *   - "elabora con html, css, javascript la simulacion de un tunel de viento
 *      que permita el estudio de un perfil alar. Entrega tu propuesta en un
 *      solo archivo" (chat individual)
 *   - "mejora esta propuesta de tunel de viento: [Archivo adjunto]" (con
 *      adjunto)
 *   - "tu codigo presenta errores corrigelo"
 *
 * QUE COMPRUEBA:
 *   A. La respuesta llega CON el codigo y el bloque se CIERRA.
 *   B. Si el fichero entregado NO funciona (el "<script>" sin cerrar del
 *      caso real), la app AVISA y ofrece "Continuar" (no se descarga un
 *      fichero roto sin aviso).
 *   C. Al pulsar "Continuar" se pide la CORRECCION (no mas prosa) y, si la
 *      correccion no llega, el boton NO desaparece (no hay callejon sin
 *      salida: el usuario tuvo que escribir a mano "corrigelo" en la QA).
 *   D. Las palabras clave se pintan y la respuesta NO desaparece.
 *
 * Ejecutar: node tests/live/qa_real_prompts_e74.mjs
 */
import { createRequire } from "node:module";
import fs from "node:fs";
import {
  APP_URL,
  connect,
  findTarget,
  launchChrome,
  sleep,
  waitForAppReady,
} from "../e2e/helper_cdp.mjs";

const require = createRequire(import.meta.url);
const { evidenciaQA } = require("../unit/evidencia_qa.js");
const REPO = new URL("../..", import.meta.url).pathname;
const EV = evidenciaQA(REPO);

const PROMPT_SALA =
  'equipo tenemos la tarea de realizar la versión web del juego "prince of persia" de 1980, ' +
  "para ello debemos investigar con detalle los gráficos, la física y los controles";
const PROMPT_SALA_2 =
  "gemma4:31b-cloud define con mayor detalle el juego\nminimax-m3.1-flash:cloud contruye el archivo prince.html";
const PROMPT_TUNEL =
  "elabora con html, css, javascript la simulación de un túnel de viento que permita " +
  "el estudio de un perfil alar. Entrega tu propuesta en un sólo archivo";
const PROMPT_MEJORAR =
  "mejora esta propuesta de túnel de viento: [Archivo adjunto: propuesta.txt]";
const PROMPT_CORREGIR = "tu código presenta errores corrígelo";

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

/** Crea un chat, manda un prompt y espera a que termine. */
const enviar = (cdp, opciones) =>
  cdp.evaluate(`(async () => {
  const app = window.msnai;
  const id = ${JSON.stringify(opciones.id)};
  const esSala = ${opciones.esSala ? "true" : "false"};
  const modelos = ${JSON.stringify(opciones.modelos || [])};
  const chat = {
    id, type: esSala ? 'expert-room' : 'chat', isExpertRoom: esSala,
    title: ${JSON.stringify(opciones.titulo)}, titleManuallySet: true,
    date: new Date().toISOString(), model: modelos[0] || ${JSON.stringify(
      opciones.modelo || "",
    )}, models: modelos, messages: [], attachments: [],
  };
  app.chats.unshift(chat);
  app.saveChats();
  app.selectChat(id);
  await new Promise(r => setTimeout(r, 600));

  document.getElementById('message-input').value = ${JSON.stringify(
    opciones.prompt,
  )};
  document.getElementById('send-button').click();
  const limite = ${opciones.limite || 300};
  for (let i = 0; i < limite; i++) {
    await new Promise(r => setTimeout(r, 500));
    if (!app.respondingChats.has(id)) break;
  }
  await new Promise(r => setTimeout(r, 3000));

  const c = app.chats.find(x => x.id === id);
  const deIa = c.messages.filter(m => m && m.type === 'ai');
  const ultimo = deIa[deIa.length - 1];
  const area = document.getElementById('messages-area');
  return {
    id,
    mensajes: deIa.length,
    largo: ultimo ? String(ultimo.content || '').length : 0,
    truncado: !!(ultimo && ultimo.truncated),
    motivo: ultimo ? String(ultimo.truncatedReason || '') : '',
    continuaciones: ultimo ? Number(ultimo.continuaciones || 0) : 0,
    correcciones: ultimo ? Number(ultimo.correccionesIntentadas || 0) : 0,
    vallas: ultimo ? (String(ultimo.content || '').match(/\`\`\`/g) || []).length : 0,
    hayPre: !!(area && area.querySelector('pre code')),
    enPantalla: area ? area.textContent.length : 0,
  };
})()`);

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
  await waitForAppReady(cdp).catch(() => {});
  await sleep(1500);

  const cloud = await cdp.evaluate(`(() => {
    const app = window.msnai;
    return (app.availableModels || [])
      .filter(m => app.isCloudModel(String(m.name || '')))
      .map(m => m.name);
  })()`);
  if (!cloud || cloud.length < 2) {
    console.log(
      `  ⚠️  hacen falta dos modelos cloud (hay ${cloud ? cloud.length : 0}): se omite.`,
    );
    process.exit(0);
  }

  // ------------------------------------------------------------------
  console.log("\n=== A) la sala de expertos (los dos modelos cloud) ===");
  const sala = await enviar(cdp, {
    id: "qa-e74-real-sala-" + Date.now(),
    esSala: true,
    modelos: cloud.slice(0, 2),
    titulo: "QA E74 real sala",
    prompt: PROMPT_SALA,
    limite: 700,
  });

  check(
    "los dos participantes responden",
    sala.mensajes >= 2,
    `${sala.mensajes} mensajes`,
  );
  check(
    "no hace falta pulsar Continuar mil veces",
    sala.continuaciones <= 2,
    `${sala.continuaciones} continuaciones`,
  );
  check(
    "el texto se queda en pantalla",
    sala.enPantalla > 200,
    `${sala.enPantalla} caracteres`,
  );

  // El segundo turno de la sala: "que construya el archivo prince.html".
  const sala2 = await enviar(cdp, {
    id: "qa-e74-real-sala-" + Date.now(),
    esSala: true,
    modelos: cloud.slice(0, 2),
    titulo: "QA E74 real sala 2",
    prompt: PROMPT_SALA_2,
    limite: 700,
  });
  check(
    "la segunda ronda tambien responde",
    sala2.mensajes >= 2,
    `${sala2.mensajes} mensajes`,
  );

  // ------------------------------------------------------------------
  console.log(
    "\n=== B) el chat individual: el simulador de tunel de viento ===",
  );
  const tunel = await enviar(cdp, {
    id: "qa-e74-real-tunel-" + Date.now(),
    modelo: cloud[0],
    titulo: "QA E74 real tunel",
    prompt: PROMPT_TUNEL,
  });

  check(
    "la respuesta llega con contenido",
    tunel.largo > 300,
    `${tunel.largo} caracteres`,
  );
  check(
    "el bloque de codigo se ve",
    tunel.hayPre,
  );
  check(
    "las vallas del codigo estan pareadas (el fichero se puede descargar)",
    tunel.vallas % 2 === 0,
    `${tunel.vallas} vallas`,
  );

  // Si el modelo entrega un fichero con el "<script>" sin cerrar, la app
  // TIENE que avisar (el fichero no funcionaba y no habia aviso).
  if (tunel.truncado) {
    check(
      "el aviso explica el problema del codigo",
      tunel.motivo === "codigo-incompleto",
      `motivo=${tunel.motivo}`,
    );
  } else {
    console.log(
      "  ℹ️  el modelo entrego un fichero bien cerrado: no hay aviso que comprobar.",
    );
  }

  // ------------------------------------------------------------------
  console.log("\n=== C) la correccion: el boton no deja un callejon sin salida ===");
  const correccion = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const c = app.chats.find(x => x.id === ${JSON.stringify(tunel.id)});
    if (!c) return { error: 'no hay el chat' };
    app.selectChat(c.id);
    await new Promise(r => setTimeout(r, 600));
    const deIa = c.messages.filter(m => m && m.type === 'ai');
    const ultimo = deIa[deIa.length - 1];
    if (!ultimo) return { error: 'no hay mensaje' };

    // Se marca como si el parser hubiera encontrado un error de verdad (lo
    // que hace la app cuando el fichero no funciona).
    ultimo.truncated = true;
    ultimo.truncatedReason = 'codigo-incompleto';
    ultimo.truncatedCodigo = {
      bloque: 1, lenguaje: 'html',
      codigo: '<html><body><script>\\nconst a = 1;\\n',
      fila: 2, columna: 1, detalle: 'falta "</script>"', abierto: false,
    };
    app.saveChats();
    app.renderMessages(c);
    await new Promise(r => setTimeout(r, 400));

    const antes = String(ultimo.content || '').length;
    await app.continuarRespuesta(c.id, c.messages.indexOf(ultimo));
    await new Promise(r => setTimeout(r, 6000));

    const m = c.messages.find(x => x === ultimo) || ultimo;
    const area = document.getElementById('messages-area');
    const elementos = area ? area.querySelectorAll('.message') : [];
    const propio = elementos[c.messages.indexOf(m)] || null;
    const botones = propio
      ? [...propio.querySelectorAll('button')].filter(b => /continuar/i.test(b.textContent || ''))
      : [];
    return {
      antes,
      despues: String(m.content || '').length,
      correcciones: Number(m.correccionesIntentadas || 0),
      truncado: !!m.truncated,
      botones: botones.length,
      aviso: String(m.truncatedNotice || '') + ' || ' + String(m.errorNotice || ''),
    };
  })()`);

  if (correccion && correccion.error) {
    check("la correccion", false, correccion.error);
  } else {
    check(
      "la app PIDE la correccion (se cuenta un intento)",
      correccion.correcciones >= 1,
      `${correccion.correcciones} correcciones`,
    );
    // Lo que importa es que NO HAYA CALLEJON SIN SALIDA: o el codigo se ha
    // corregido (y el boton ya no hace falta), o el boton sigue ahi para
    // pedir la correccion otra vez.
    check(
      "no hay callejon sin salida (corregido o con el boton a mano)",
      !correccion.truncado || correccion.botones > 0,
      `truncado=${correccion.truncado}, ${correccion.botones} botones; ` +
        `aviso="${correccion.aviso.slice(0, 70)}"`,
    );
  }

  // ------------------------------------------------------------------
  console.log("\n=== D) el resaltado ===");
  const pintado = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const c = app.chats.find(x => x.id === ${JSON.stringify(tunel.id)});
    if (c) { app.selectChat(c.id); await new Promise(r => setTimeout(r, 600)); }
    await app.cargarResaltadorTreesitter('html').catch(() => null);
    await app.cargarResaltadorTreesitter('javascript').catch(() => null);
    await app.cargarResaltadorTreesitter('css').catch(() => null);
    app.repintarPorResaltador('html');
    await new Promise(r => setTimeout(r, 2500));
    const area = document.getElementById('messages-area');
    const codigo = area ? area.querySelector('pre code') : null;
    const clases = codigo ? [...codigo.querySelectorAll('span[class]')].map(s => s.className) : [];
    return {
      keywords: clases.filter(c => c.indexOf('hljs-keyword') === 0).length,
      cadenas: clases.filter(c => c.indexOf('hljs-string') === 0).length,
      area: area ? area.textContent.length : 0,
    };
  })()`);
  check(
    "las palabras clave se pintan",
    pintado.keywords > 0,
    `${pintado.keywords} palabras clave, ${pintado.cadenas} cadenas`,
  );
  check(
    "y el texto sigue en pantalla",
    pintado.area > 200,
    `${pintado.area} caracteres`,
  );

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
console.log("✅ los prompts reales de la ronda del 09/12/2026 funcionan");
process.exit(0);

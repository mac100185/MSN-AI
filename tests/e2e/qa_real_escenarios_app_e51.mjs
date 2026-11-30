/**
 * QA de E51: los CINCO escenarios del producto, probados SOBRE LA APP REAL
 * (como un usuario normal), no sobre la API.
 *
 * Los cinco escenarios:
 *   1. Chat individual con un modelo LOCAL.
 *   2. Chat individual con un modelo en la NUBE.
 *   3. Sala de expertos con SOLO modelos en la nube.
 *   4. Sala de experts con SOLO modelos locales.
 *   5. Sala de expertos MIXTA (locales + nube).
 *
 * Lo que se mira (lo que el usuario nota):
 *
 *   A. Que el turno TERMINA (la app no se queda colgada).
 *   B. Que la respuesta LLEGA (no se queda en blanco).
 *   C. Que, si la respuesta queda incompleta, hay boton de "Continuar" (en
 *      el mensaje y en la cabecera) y el aviso dice por que.
 *   D. Que el codigo entregado es utilizable: HTML con doctype, canvas,
 *      script, html cerrado y llaves balanceadas. Es el sintoma que reporto
 *      QA ("el codigo final no funcionaba").
 *   E. Que el modelo que se come el presupuesto de GENERACION pensando
 *      deja de razonar en los turnos siguientes (el bucle de iteraciones).
 *
 * A diferencia de las pruebas que llaman a la API, aqui se usa la APP
 * completa: la cola, el rate limiter, el reintento sin razonamiento, el
 * marcado de la respuesta incompleta y la interfaz.
 */

import {
  APP_URL,
  connect,
  findTarget,
  launchChrome,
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
function nota(texto) {
  console.log(`  ℹ️  ${texto}`);
}

const PETICION =
  "Necesito una pagina web de un juego de billar en UN solo archivo " +
  "`billar.html` con HTML, CSS y JavaScript: mesa, bolas, taco, modo 1 " +
  "jugador contra la IA y modo 2 jugadores. Entrega el archivo COMPLETO.";

// El modelo local que se usa es el MAS PEQUEÑO: en CPU un modelo grande
// tarda minutos y el turno se sale del tiempo de espera. El objetivo de la
// prueba es el COMPORTAMIENTO de la app, no la velocidad del modelo.
//
// Se descartan los modelos de VISION (qwen*-vl): en CPU tardan mas de 30 s
// solo en la primera carga y se salen del tiempo de espera (medido el
// 30/11/2026: qwen3-vl:2b tardo mas de 400 s con la peticion del test).
const MODELO_LOCAL = process.env.QA_MODELO_LOCAL || "qwen3.5:0.8b";
const MODELO_NUBE = process.env.QA_MODELO_NUBE || "gemma4:31b-cloud";
const esDeVision = (m) => /-vl\b|vl:/i.test(m);

console.log("=== QA E51: los cinco escenarios, sobre la APP real ===\n");

await cdp.send("Page.navigate", { url: APP_URL });
await waitFor(
  cdp,
  `!!(window.msnai && window.msnai.translationsReady)`,
  40000,
  "carga",
);
await waitForAppReady(cdp);

// --- Que modelos hay disponibles -------------------------------------------
const modelos = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const lista = (app.availableModels || []).map(m => m.name || m);
  return {
    todos: lista,
    locales: lista.filter(m => !/cloud/i.test(m)),
    nubes: lista.filter(m => /cloud/i.test(m)),
  };
})()`);

console.log(
  `  Modelos: ${modelos.todos.length} (${modelos.locales.length} locales, ` +
    `${modelos.nubes.length} en la nube)\n`,
);

// Se eligen los modelos concretos de la prueba (los mas rapidos).
const localesUtiles = modelos.locales.filter((m) => !esDeVision(m));
const localElegido = localesUtiles.includes(MODELO_LOCAL)
  ? MODELO_LOCAL
  : localesUtiles[0];
const nubeElegido = modelos.nubes.includes(MODELO_NUBE)
  ? MODELO_NUBE
  : modelos.nubes[0];

if (!modelos.todos.length) {
  console.log("  ⚠️  No hay modelos disponibles: prueba omitida.");
  process.exit(0);
}

// --- Utilidades de comprobacion (se evaluan dentro de la pagina) ----------
const HELPERS = `
  window.__qa = {
    // El codigo que entrega el modelo: tiene que servir de algo.
    codigoUtilizable(texto) {
      if (!texto) return { ok: false, motivo: "no hay respuesta" };
      const m = texto.match(/\`\`\`html\\s*\\n([\\s\\S]*?)\`\`\`/i);
      if (!m) {
        const abierto = texto.match(/\`\`\`html\\s*\\n([\\s\\S]+)$/i);
        return abierto
          ? { ok: false, motivo: "el bloque de codigo se quedo abierto" }
          : { ok: false, motivo: "no hay bloque de codigo" };
      }
      const codigo = m[1];
      const falta = [];
      if (!/<!DOCTYPE html>/i.test(codigo)) falta.push("doctype");
      if (!/<canvas/i.test(codigo)) falta.push("canvas");
      if (!/<script/i.test(codigo)) falta.push("script");
      if (!/<\\/html>/i.test(codigo)) falta.push("cierre de html");
      const llaves = (codigo.match(/\\{/g) || []).length;
      const cierres = (codigo.match(/\\}/g) || []).length;
      if (llaves !== cierres) falta.push("llaves (" + llaves + " vs " + cierres + ")");
      if (falta.length) return { ok: false, motivo: "falta: " + falta.join(", ") };
      return { ok: true, lineas: codigo.split("\\n").length };
    },
  };
`;
await cdp.evaluate(`(() => { ${HELPERS} return true; })()`);

/**
 * Escribe un mensaje en un chat individual y espera a que termine el turno.
 *
 * El turno NO se espera con un "await" dentro del evaluate: se LANZA y se
 * sondea con waitFor. Asi un turno lento (dos modelos locales en CPU pueden
 * tardar diez minutos) no mata la prueba por el timeout del CDP, y un
 * cuelgue real de la app se sigue detectando (waitFor tiene su propio
 * limite).
 */
async function turnoIndividual(modelo, etiqueta) {
  await cdp.evaluate(`(() => {
    const app = window.msnai;
    const id = "qa-individual-" + ${JSON.stringify(etiqueta)};
    const chat = {
      id, type: "chat", isExpertRoom: false, title: ${JSON.stringify(etiqueta)},
      model: ${JSON.stringify(modelo)}, messages: [], attachments: [],
    };
    app.chats.unshift(chat);
    app.selectChat(id);
    const c = app.chats.find(x => x.id === id);
    const entrada = document.getElementById("message-input");
    entrada.value = ${JSON.stringify(PETICION)};
    window.__qa = window.__qa || {};
    window.__qa.t0 = Date.now();
    window.__qa.id = id;
    window.__qa.terminado = false;
    window.__qa.error = null;
    // El turno se lanza sin esperar: se sondea desde fuera.
    app.sendMessage().then(() => { window.__qa.terminado = true; })
      .catch((e) => { window.__qa.error = String(e); window.__qa.terminado = true; });
    return true;
  })()`);
  await waitFor(
    cdp,
    "!!(window.__qa && window.__qa.terminado)",
    900000,
    "turno del chat individual",
  );
  const r = await cdp.evaluate(`(() => {
    const app = window.msnai;
    const c = app.chats.find(x => x.id === window.__qa.id);
    const ultimo = c.messages[c.messages.length - 1] || {};
    return {
      ms: Date.now() - window.__qa.t0,
      errorTurno: window.__qa.error,
      contenido: ultimo.content || "",
      esError: !!ultimo.isError,
      truncado: !!ultimo.truncated,
      razonamiento: ultimo.thinking || "",
      hayBotonMensaje: !!document.querySelector(".message-truncated-btn"),
      avisoCabecera: (() => {
        const b = document.getElementById("incomplete-responses-btn");
        return !!b && getComputedStyle(b).display !== "none";
      })(),
      util: window.__qa.codigoUtilizable(ultimo.content || ""),
      thinkPedido: app.getThinkOption(c.model, 4000, c),
      marked: !!app.isReasoningBudgetEater && app.isReasoningBudgetEater(c.model),
    };
  })()`);
  return r;
}

/**
 * Crea una sala de expertos con los participantes dados y envia un turno.
 *
 * Igual que arriba: el turno se lanza y se sondea (una sala con dos modelos
 * locales en CPU puede tardar mas que el limite del CDP).
 */
async function turnoSala(modelosSala, etiqueta) {
  await cdp.evaluate(`(() => {
    const app = window.msnai;
    const id = "qa-sala-" + ${JSON.stringify(etiqueta)};
    const sala = {
      id, type: "expert-room", isExpertRoom: true, title: ${JSON.stringify(etiqueta)},
      models: ${JSON.stringify(modelosSala)},
      messages: [], attachments: [], groupChatSystemPrompt: "",
    };
    app.chats.unshift(sala);
    app.selectChat(id);
    const c = app.chats.find(x => x.id === id);
    const entrada = document.getElementById("message-input");
    entrada.value = ${JSON.stringify(PETICION)};
    window.__qa = window.__qa || {};
    window.__qa.t0 = Date.now();
    window.__qa.id = id;
    window.__qa.terminado = false;
    window.__qa.error = null;
    app.sendExpertRoomMessage().then(() => { window.__qa.terminado = true; })
      .catch((e) => { window.__qa.error = String(e); window.__qa.terminado = true; });
    return true;
  })()`);
  await waitFor(
    cdp,
    "!!(window.__qa && window.__qa.terminado)",
    900000,
    "turno de la sala de expertos",
  );
  const r = await cdp.evaluate(`(() => {
    const app = window.msnai;
    const c = app.chats.find(x => x.id === window.__qa.id);
    const respuestas = c.messages
      .filter(m => m.type === "ai")
      .map(m => ({
        modelo: m.model || "",
        contenido: m.content || "",
        truncado: !!m.truncated,
        razonamiento: m.thinking || "",
        util: window.__qa.codigoUtilizable(m.content || ""),
      }));
    return {
      ms: Date.now() - window.__qa.t0,
      errorTurno: window.__qa.error,
      respuestas,
      hayBotonMensaje: !!document.querySelector(".message-truncated-btn"),
      avisoCabecera: (() => {
        const b = document.getElementById("incomplete-responses-btn");
        return !!b && getComputedStyle(b).display !== "none";
      })(),
    };
  })()`);
  return r;
}

// ===================================================================
console.log("▸ 1. Chat individual con modelo LOCAL\n");
// ===================================================================
if (localesUtiles.length) {
  const m = localElegido;
  const r = await turnoIndividual(m, "local");
  console.log(
    `    (${m}: ${Math.round(r.ms / 1000)} s, ${r.contenido.length} caracteres, ` +
      `${r.razonamiento.length} de razonamiento)`,
  );
  check("el turno termina", r.ms > 0, `${Math.round(r.ms / 1000)} s`);
  check("la respuesta llega", r.contenido.length > 100, `${r.contenido.length} caracteres`);
  check("no es un error", !r.esError, r.contenido.slice(0, 90).replace(/\n/g, " "));
  // El codigo util NO es exigible aqui: un modelo local pequeno se corta
  // por su propio limite de generacion (medido con qwen3.5:0.8b:
  // done_reason "length" con 4000 tokens). Lo que SI es exigible es que la
  // app lo detecte, lo marque y ofrezca "Continuar".
  if (r.truncado) {
    check(
      "si el modelo se corta, el codigo esta a medias (es el modelo, no la app)",
      !r.util.ok,
      r.util.motivo,
    );
    check("y hay boton de Continuar en el mensaje", r.hayBotonMensaje);
    check("y el aviso de la cabecera lo dice", r.avisoCabecera);
  } else {
    check(
      "y el codigo entregado es utilizable",
      r.util.ok,
      r.util.ok ? `${r.util.lineas} lineas` : r.util.motivo,
    );
  }
} else {
  nota("no hay modelos locales: escenario omitido");
}

// ===================================================================
console.log("\n▸ 2. Chat individual con modelo en la NUBE\n");
// ===================================================================
if (modelos.nubes.length) {
  const m = nubeElegido;
  const r = await turnoIndividual(m, "nube");
  console.log(
    `    (${m}: ${Math.round(r.ms / 1000)} s, ${r.contenido.length} caracteres, ` +
      `${r.razonamiento.length} de razonamiento, marked=${r.marked})`,
  );
  check("el turno termina", r.ms > 0, `${Math.round(r.ms / 1000)} s`);
  check("la respuesta llega", r.contenido.length > 100, `${r.contenido.length} caracteres`);
  check("no es un error", !r.esError, r.contenido.slice(0, 90).replace(/\n/g, " "));
  check(
    "el codigo entregado es utilizable",
    r.util.ok,
    r.util.ok ? `${r.util.lineas} lineas` : r.util.motivo,
  );
  if (r.truncado) {
    check("y si se corto, hay boton de Continuar en el mensaje", r.hayBotonMensaje);
    check("y el aviso de la cabecera lo dice", r.avisoCabecera);
  }
  // E51: si el modelo se comio el presupuesto pensando, ya esta marcado y
  // la app le pedira sin razonamiento.
  check(
    "el modelo marcado como 'se come el presupuesto' se pide SIN razonamiento",
    !r.marked || r.thinkPedido === false,
    r.marked ? `think=${JSON.stringify(r.thinkPedido)}` : "no estaba marcado",
  );
} else {
  nota("no hay modelos en la nube: escenario omitido");
}

// ===================================================================
console.log("\n▸ 3. Sala de expertos con SOLO modelos en la NUBE\n");
// ===================================================================
if (modelos.nubes.length >= 2) {
  const r = await turnoSala(
    modelos.nubes.includes(nubeElegido)
      ? [nubeElegido, modelos.nubes.find((x) => x !== nubeElegido)]
      : modelos.nubes.slice(0, 2),
    "cloud",
  );
  console.log(`    (${Math.round(r.ms / 1000)} s)`);
  for (const x of r.respuestas) {
    console.log(
      `    (${x.modelo}: ${x.contenido.length} caracteres, ` +
        `${x.razonamiento.length} de razonamiento, truncado=${x.truncado})`,
    );
  }
  check(
    "los dos participantes responden",
    r.respuestas.length === 2 && r.respuestas.every((x) => x.contenido.length > 100),
    r.respuestas.map((x) => `${x.modelo}: ${x.contenido.length}`).join(", "),
  );
  check(
    "el codigo de cada uno es utilizable",
    r.respuestas.every((x) => x.util.ok),
    r.respuestas.map((x) => `${x.modelo}: ${x.util.ok ? "ok" : x.util.motivo}`).join(", "),
  );
  if (r.respuestas.some((x) => x.truncado)) {
    check("si alguno se corto, hay boton de Continuar", r.hayBotonMensaje);
    check("y el aviso de la cabecera lo dice", r.avisoCabecera);
  }
} else {
  nota("hacen falta dos modelos en la nube: escenario omitido");
}

// ===================================================================
console.log("\n▸ 4. Sala de expertos con SOLO modelos LOCALES\n");
// ===================================================================
if (localesUtiles.length >= 2) {
  // Dos modelos locales en CPU: el turno puede tardar MINUTOS. El primero
  // que se pide es el mas pequeño (el mas rapido en CPU).
  const dosLocales = localesUtiles
    .filter((m) => m !== localElegido)
    .slice(0, 1)
    .concat([localElegido]);
  nota(
    `se usan ${dosLocales.join(" y ")}: en CPU un turno puede tardar minutos`,
  );
  const r = await turnoSala(dosLocales, "local");
  console.log(`    (${Math.round(r.ms / 1000)} s)`);
  for (const x of r.respuestas) {
    console.log(
      `    (${x.modelo}: ${x.contenido.length} caracteres, truncado=${x.truncado})`,
    );
  }
  check(
    "los dos participantes responden",
    r.respuestas.length === 2 && r.respuestas.every((x) => x.contenido.length > 100),
    r.respuestas.map((x) => `${x.modelo}: ${x.contenido.length}`).join(", "),
  );
} else {
  nota("hacen falta dos modelos locales: escenario omitido");
}

// ===================================================================
console.log("\n▸ 5. Sala de expertos MIXTA (local + nube)\n");
// ===================================================================
if (localesUtiles.length >= 1 && modelos.nubes.length >= 1) {
  const r = await turnoSala([localElegido, nubeElegido], "mixta");
  console.log(`    (${Math.round(r.ms / 1000)} s)`);
  for (const x of r.respuestas) {
    console.log(
      `    (${x.modelo}: ${x.contenido.length} caracteres, truncado=${x.truncado})`,
    );
  }
  check(
    "responden el local y el de la nube",
    r.respuestas.length === 2 && r.respuestas.every((x) => x.contenido.length > 100),
    r.respuestas.map((x) => `${x.modelo}: ${x.contenido.length}`).join(", "),
  );
} else {
  nota("hacen falta un modelo local y uno en la nube: escenario omitido");
}

console.log(
  fallos === 0 ? "\n=== TODO EN VERDE ===\n" : `\n=== ${fallos} FALLOS ===\n`,
);
process.exit(fallos === 0 ? 0 : 1);

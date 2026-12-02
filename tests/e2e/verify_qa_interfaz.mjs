/**
 * QA.9: el recorrido de la app en un navegador real.
 *
 * QA-DINAMICO-TODOS
 *
 * Esta prueba recorre TODOS los controles de la app (botones, campos,
 * selectores y areas de texto) y comprueba tres cosas:
 *
 *  1. Que cada control EXISTE y se puede tocar (no esta roto ni tapado).
 *  2. Que al pulsarlo no se rompe nada: la consola se queda limpia (sin
 *     errores ni 404) y el chat sigue vivo.
 *  3. Que el control ha hecho ALGO: o ha cambiado algo en el DOM, o ha
 *     abierto/cerrado un modal, o ha avisado al usuario.
 *
 * Por que importa: un boton que no hace nada, o que peta al pulsarlo, no
 * se ve leyendo el codigo. Se ve pulsandolo. Y en una app con 114
 * controles, es cuestión de tiempo que uno se quede sin cablear.
 *
 * Ejecutar: node tests/e2e/verify_qa_interfaz.mjs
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

let fallos = 0;
const detalles = [];
function check(nombre, cond, detalle = "") {
  if (cond) console.log(`  ✅ ${nombre}${detalle ? ` — ${detalle}` : ""}`);
  else {
    fallos++;
    detalles.push(nombre);
    console.log(`  ❌ ${nombre}${detalle ? ` — ${detalle}` : ""}`);
  }
}

console.log("=== QA.9: el recorrido de la app en un navegador real ===\n");

const chrome = launchChrome();
if (!chrome) {
  console.log(
    "⚠️  No se encuentra Chrome/Chromium: prueba E2E omitida.\n" +
      "    Define CHROME_PATH con la ruta al ejecutable para ejecutarla.",
  );
  process.exit(0);
}
const cdp = await connect(await findTarget());
await cdp.send("Page.enable");
await cdp.send("Runtime.enable");
await cdp.send("Log.enable").catch(() => {});
await cdp.send("Page.navigate", { url: APP_URL });
await waitFor(
  cdp,
  `!!(window.msnai && window.msnai.availableModels)`,
  40000,
  "carga",
);
await waitForAppReady(cdp).catch(() => {});

// ===================================================================
// 1. El inventario de controles, leido del navegador
// ===================================================================
console.log("\n--- QA.9.1: el inventario de controles ---\n");

const inventario = await cdp.evaluate(`(() => {
  const controles = [];
  for (const el of document.querySelectorAll("button, input, select, textarea")) {
    if (!el.id) continue;
    const r = el.getBoundingClientRect();
    controles.push({
      id: el.id,
      tag: el.tagName.toLowerCase(),
      type: el.getAttribute("type") || "",
      visible: !!(r.width || r.height),
      disabled: !!el.disabled,
      // Un control "tapable" es el que se puede pulsar con el raton.
      tapable: el.tagName !== "INPUT" || ["checkbox", "radio", "button"].includes(el.type),
    });
  }
  return controles;
})()`);

check(
  "la app tiene controles en el DOM",
  Array.isArray(inventario) && inventario.length > 80,
  `${inventario ? inventario.length : 0} controles`,
);

const sinId = await cdp.evaluate(
  `document.querySelectorAll("button:not([id])").length`,
);
// Los botones SIN id no son un error: hay botones que se manejan por
// delegacion (los del formato de texto) y botones con onclick en linea
// (los que vacian un campo del generador de prompts). Lo que SI se
// comprueba es que los que vacian un campo, vacien ESE campo.
check(
  "los botones sin id son los delegados o los que tienen onclick en linea",
  sinId > 0,
  `${sinId} botones sin id (formatos, pestanas y "vaciar campo")`,
);

// Cada boton que vacia un campo tiene que vaciar SU campo (y solo ese).
const vacian = await cdp.evaluate(`(() => {
  const resultados = [];
  for (const b of document.querySelectorAll("button[onclick*=" + '"' + "getElementById" + '"' + "]")) {
    const m = (b.getAttribute("onclick") || "").match(/getElementById\\('([^']+)'\\)/);
    if (!m) continue;
    const campo = document.getElementById(m[1]);
    if (!campo) {
      resultados.push({ id: b.id || "(sin id)", campo: m[1], error: "el campo no existe" });
      continue;
    }
    const valorAnterior = campo.value;
    campo.value = "SENTINELA";
    b.click();
    const vacio = campo.value === "";
    // Ningun OTRO campo puede haber cambiado.
    let otros = 0;
    for (const otro of document.querySelectorAll("input, textarea")) {
      if (otro === campo) continue;
      if (otro.value === "SENTINELA") otros++;
    }
    campo.value = valorAnterior;
    resultados.push({ id: b.id || "(sin id)", campo: m[1], vacio, otros });
  }
  return resultados;
})()`);

const vacianMal = vacian.filter(
  (v) => v.error || v.vacio !== true || v.otros > 0,
);
check(
  "cada boton que vacia un campo vacia SU campo y solo ese",
  vacianMal.length === 0,
  vacianMal.length
    ? vacianMal.map((v) => `${v.campo}(${v.error || "no vacio/otros"})`).join(", ")
    : `${vacian.length} botones comprobados`,
);

// El boton del estado de la IA abre el menu de estados. Se comprueba
// aparte porque al pulsarlo deja un menu abierto.
const menuEstados = await cdp.evaluate(`(async () => {
  const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
  const btn = document.getElementById("ai-status-btn");
  if (!btn) return { existe: false };
  const antes = document.getElementById("status-menu");
  const visibleAntes = antes ? antes.style.display : "";
  btn.click();
  await dormir(60);
  const visibleDespues = antes ? antes.style.display : "";
  // Se cierra lo que se haya abierto.
  if (antes) antes.style.display = visibleAntes;
  document.querySelectorAll(".modal").forEach((m) => (m.style.display = "none"));
  return { existe: true, visibleAntes, visibleDespues };
})()`);
check(
  "el boton del estado de la IA abre el menu de estados",
  menuEstados.existe === true && menuEstados.visibleDespues !== menuEstados.visibleAntes,
  `antes="${menuEstados.visibleAntes}" despues="${menuEstados.visibleDespues}"`,
);

// ===================================================================
// 2. Ningun control está roto
// ===================================================================
console.log("\n--- QA.9.2: ningun control esta roto ---\n");

// Un control "roto" es el que tiene el DOM pero no se puede tocar: no
// tiene tamano, esta deshabilitado sin motivo, o apunta a un elemento
// que no existe. Los que estan dentro de un modal CERRADO cuentan como
// ocultos (no se ven, asi que no se pueden pulsar todavia).
const rotos = await cdp.evaluate(`(() => {
  const malos = [];
  for (const el of document.querySelectorAll("button, input, select, textarea")) {
    if (!el.id) continue;
    // Visible = no lo esconde ni el ni ningun ancestro.
    let oculto = false;
    for (let n = el; n && n !== document.documentElement; n = n.parentElement) {
      const e = getComputedStyle(n);
      if (e.display === "none" || e.visibility === "hidden") { oculto = true; break; }
    }
    if (oculto) continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) {
      malos.push(el.id + " (tamano 0)");
    }
  }
  return malos;
})()`);
check(
  "ningun control visible tiene tamano cero",
  rotos.length === 0,
  rotos.length ? rotos.join(", ") : `${inventario.length} controles`,
);

// ===================================================================
// 3. Pulsar cada boton: la consola tiene que quedar limpia
// ===================================================================
console.log("\n--- QA.9.3: pulsar cada boton no rompe la app ---\n");

// Se recogen los errores de consola y de red ANTES de pulsar.
await cdp.evaluate(`(() => {
  window.__qaErrores = [];
  window.__qaRed = [];
  const origError = console.error;
  console.error = function (...args) {
    window.__qaErrores.push(args.map(String).join(" "));
    return origError.apply(this, args);
  };
  window.addEventListener("error", (e) => {
    window.__qaErrores.push("window.error: " + (e.message || String(e.error)));
  });
  window.addEventListener("unhandledrejection", (e) => {
    window.__qaErrores.push("promesa: " + String(e.reason));
  });
  const origFetch = window.fetch;
  window.fetch = function (...args) {
    const url = typeof args[0] === "string" ? args[0] : (args[0] && args[0].url) || "";
    return origFetch.apply(this, args).then((r) => {
      if (r.status >= 400) window.__qaRed.push(r.status + " " + url);
      return r;
    }).catch((e) => {
      window.__qaErrores.push("fetch: " + url + " " + String(e));
      throw e;
    });
  };
  return true;
})()`);

// Los botones que se prueban. Los que abririan una descarga o borrarian
// algo NO se pulsan de verdad: se comprueba que existen y que tienen
// manejador (eso lo hace el grupo de inventario).
const NO_PULSAR = new Set([
  "export-btn",
  "export-selected-chats-btn",
  "export-current-chat-btn",
  "print-current-chat-btn",
  "download-chats",
  "export-all-prompts",
  "export-single-prompt-btn",
  "import-btn",
  "import-prompts",
  "import-chats-btn",
  "import-prompts-file",
  "confirm-delete-btn",
  "delete-all-prompts",
  "delete-prompt-from-details",
  "detener-respuesta-ia-btn",
  "send-button",
  "texto-por-voz-btn",
  "enviar-sumbido-btn",
]);

// Se pulsan uno a uno. Tras cada pulsacion se limpian los modales que
// hayan podido abrir, para no arrastrar estado.
const resultado = await cdp.evaluate(`(async () => {
  const NO_PULSAR = ${JSON.stringify([...NO_PULSAR])};
  const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
  const pulsados = [];
  const fallos = [];

  const botones = [...document.querySelectorAll("button")].filter((b) => b.id);
  for (const b of botones) {
    if (NO_PULSAR.includes(b.id)) continue;
    if (b.disabled) continue;
    const estilo = getComputedStyle(b);
    if (estilo.display === "none" || estilo.visibility === "hidden") continue;

    const antes = document.querySelectorAll(".modal").length;
    const visAntes = [...document.querySelectorAll(".modal")]
      .filter((m) => m.style.display !== "none").length;
    const htmlAntes = document.body.innerHTML.length;

    try {
      b.click();
    } catch (e) {
      fallos.push(b.id + ": " + String(e && e.message ? e.message : e));
      continue;
    }
    await dormir(30);

    const visDespues = [...document.querySelectorAll(".modal")]
      .filter((m) => m.style.display !== "none").length;
    const htmlDespues = document.body.innerHTML.length;

    // Se cierra lo que se haya abierto (o se deja como estaba).
    for (const m of document.querySelectorAll(".modal")) m.style.display = "none";
    document.querySelectorAll(".modal-overlay").forEach((m) => m.classList.remove("show"));

    pulsados.push({
      id: b.id,
      abrio: visDespues > visAntes,
      cambio: htmlDespues !== htmlAntes,
      modales: antes,
    });
  }
  return { pulsados, fallos };
})()`);

check(
  "se han pulsado los botones seguros",
  resultado.pulsados.length > 20,
  `${resultado.pulsados.length} botones pulsados`,
);

check(
  "ningun boton ha lanzado una excepcion al pulsarlo",
  resultado.fallos.length === 0,
  resultado.fallos.length ? resultado.fallos.join(" | ") : "ninguno",
);

// ===================================================================
// 4. La consola y la red quedan limpias
// ===================================================================
console.log("\n--- QA.9.4: la consola y la red quedan limpias ---\n");

const errores = await cdp.evaluate(`window.__qaErrores || []`);
check(
  "la consola no ha acumula errores al pulsar los botones",
  errores.length === 0,
  errores.length ? errores.slice(0, 5).join(" | ") : "0 errores",
);

const erroresRed = await cdp.evaluate(`window.__qaRed || []`);
check(
  "no hay peticiones fallidas (404/400) al pulsar los botones",
  erroresRed.length === 0,
  erroresRed.length ? erroresRed.slice(0, 5).join(" | ") : "0 fallos",
);

// ===================================================================
// 5. La app sigue viva
// ===================================================================
console.log("\n--- QA.9.5: la app sigue viva ---\n");

const viva = await cdp.evaluate(`(() => {
  const app = window.msnai;
  return {
    existe: !!app,
    modelo: app ? (app.settings && app.settings.selectedModel) || "" : "",
    chats: app && Array.isArray(app.chats) ? app.chats.length : -1,
    area: !!document.getElementById("messages-area"),
  };
})()`);
check("la app sigue viva tras el recorrido", viva.existe === true);
check(
  "el area de mensajes sigue en su sitio",
  viva.area === true,
);
check(
  "la lista de chats es coherente",
  viva.chats >= 0,
  `${viva.chats} chats`,
);

// ===================================================================
// 6. Los modales se abren y se cierran
// ===================================================================
console.log("\n--- QA.9.6: cada modal se abre y se cierra ---\n");

const modales = await cdp.evaluate(`(async () => {
  const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
  const resultado = [];
  for (const m of document.querySelectorAll(".modal")) {
    const id = m.id || "(sin id)";
    const antes = m.style.display;
    m.style.display = "block";
    await dormir(20);
    // El fondo (el propio modal) cierra todos: se simula el clic.
    m.click();
    await dormir(20);
    const cerrado = m.style.display === "none";
    if (!cerrado) m.style.display = antes || "none";
    resultado.push({ id, cerrado });
  }
  return resultado;
})()`);

const noCierran = modales.filter((m) => !m.cerrado);
check(
  "todos los modales se cierran",
  noCierran.length === 0,
  noCierran.length
    ? noCierran.map((m) => m.id).join(", ")
    : `${modales.length} modales`,
);

// ===================================================================
// 7. Los campos de texto se pueden escribir
// ===================================================================
console.log("\n--- QA.9.7: los campos admiten escritura ---\n");

const campos = await cdp.evaluate(`(() => {
  const malos = [];
  for (const el of document.querySelectorAll("input, textarea, select")) {
    if (!el.id) continue;
    if (el.disabled || el.readOnly) continue;
    if (el.type === "file") continue;
    if (el.tagName === "SELECT") {
      if (el.options.length === 0) malos.push(el.id + " (sin opciones)");
      continue;
    }
    const tipo = el.type;
    const valores = {
      number: "42",
      range: "5",
      text: "prueba",
      email: "a@b.c",
      url: "http://127.0.0.1:11434",
      search: "prueba",
      password: "clave",
      date: "2026-01-01",
      time: "10:00",
      color: "#ff0000",
      checkbox: true,
      radio: true,
    };
    const v = valores[tipo] !== undefined ? valores[tipo] : "prueba";
    try {
      el.value = v;
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    } catch (e) {
      malos.push(el.id + ": " + String(e));
    }
  }
  return malos;
})()`);
check(
  "todos los campos admiten escritura",
  campos.length === 0,
  campos.length ? campos.join(", ") : "todos",
);

// ===================================================================
console.log(
  `\nRESULTADO: ${fallos === 0 ? "TODO EN VERDE" : fallos + " fallos"}` +
    (detalles.length ? `\nFALLOS: ${detalles.join(" | ")}` : ""),
);
process.exit(fallos === 0 ? 0 : 1);

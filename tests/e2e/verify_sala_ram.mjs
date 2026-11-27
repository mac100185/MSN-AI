/**
 * Prueba end-to-end del panel de RAM y contexto de las salas de expertos
 * (E26, las 4 capas).
 *
 * Comprueba, en un navegador de verdad:
 *   1. el modal muestra el informe de contexto por participante;
 *   2. una sala solo de cloud no muestra nada de RAM;
 *   3. el boton de crear se desactiva cuando la sala no cabe en la RAM;
 *   4. el aviso de bloqueo explica por que;
 *   5. una sala que si cabe deja el boton activo;
 *   6. se muestra la RAM minima que necesita la maquina.
 *
 * Ejecutar con: node tests/e2e/verify_sala_ram.mjs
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

console.log("=== RAM Y CONTEXTO DE LAS SALAS (E26) ===\n");

await cdp.send("Page.navigate", { url: APP_URL });
await waitFor(
  cdp,
  `!!(window.msnai && window.msnai.translationsReady)`,
  40000,
  "carga",
);

// E39: la app tiene que estar LISTA (chats cargados, modelos
// disponibles y ningun createNewChat() pendiente).
await waitForAppReady(cdp);

// --- 1) El modal muestra el informe de contexto ---------------------------
const informe = await cdp.evaluate(`(() => {
  const app = window.msnai;

  // Se simula un equipo con RAM conocida y dos modelos locales, para que el
  // informe se pueda comprobar sin depender de los modelos de la maquina.
  app.hostInfoLevel = "exact";
  app.hostInfo = {
    total_ram_bytes: 16 * 1e9,
    available_ram_bytes: 7.87 * 1e9,
  };
  app.availableModels = [
    { name: "local-a:2b", size: 2 * 1e9, details: { context_length: 32768, parameter_size: "2B" } },
    { name: "local-b:4b", size: 3 * 1e9, details: { context_length: 32768, parameter_size: "4B" } },
    { name: "nube-x:cloud", size: 0, details: { context_length: 32768 } },
  ];

  app.showExpertRoomModal();
  const casillas = Array.from(
    document.querySelectorAll(".expert-room-model-checkbox"),
  );
  const marcar = (nombre) => {
    const c = casillas.find((x) => x.value === nombre);
    if (!c) return false;
    c.checked = true;
    c.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  };

  const okA = marcar("local-a:2b");
  const okB = marcar("local-b:4b");

  const resumen = document.getElementById("expert-room-memory-summary");
  const aviso = document.getElementById("expert-room-blocked-warning");
  const boton = document.getElementById("create-expert-room-btn");

  return {
    okA, okB,
    resumenVisible: resumen ? resumen.style.display !== "none" : false,
    texto: resumen ? resumen.innerText : "",
    avisoVisible: aviso ? aviso.style.display !== "none" : false,
    textoAviso: aviso ? aviso.innerText : "",
    botonDesactivado: boton ? boton.disabled : null,
  };
})()`);

check("se pudieron marcar dos modelos locales", informe.okA && informe.okB);
check(
  "el modal muestra el resumen de memoria",
  informe.resumenVisible,
  informe.texto.slice(0, 80).replace(/\n/g, " | "),
);
check(
  "el informe nombra a cada participante",
  informe.texto.includes("local-a:2b") && informe.texto.includes("local-b:4b"),
);
check(
  "el informe muestra los tokens de contexto",
  /tokens/.test(informe.texto),
);
check(
  "el informe indica la RAM minima",
  /RAM m[ií]nima|RAM mínima/i.test(informe.texto),
  informe.texto.replace(/\n/g, " | ").slice(0, 160),
);

// --- 2) Una sala que NO cabe bloquea el boton ----------------------------
const bloqueo = await cdp.evaluate(`(() => {
  const app = window.msnai;
  app.availableModels = [
    { name: "gigante:8b", size: 7 * 1e9, details: { context_length: 32768, parameter_size: "8B" } },
    { name: "grande:4b", size: 4 * 1e9, details: { context_length: 32768, parameter_size: "4B" } },
  ];
  app.showExpertRoomModal();
  const casillas = Array.from(
    document.querySelectorAll(".expert-room-model-checkbox"),
  );
  for (const c of casillas) {
    c.checked = true;
    c.dispatchEvent(new Event("change", { bubbles: true }));
  }
  const boton = document.getElementById("create-expert-room-btn");
  const aviso = document.getElementById("expert-room-blocked-warning");
  return {
    desactivado: boton ? boton.disabled : null,
    avisoVisible: aviso ? aviso.style.display !== "none" : false,
    textoAviso: aviso ? aviso.innerText : "",
  };
})()`);

check(
  "una sala que no cabe desactiva el boton de crear",
  bloqueo.desactivado === true,
);
check(
  "el aviso de bloqueo se muestra",
  bloqueo.avisoVisible,
  bloqueo.textoAviso.slice(0, 110).replace(/\n/g, " | "),
);
check(
  "el aviso explica la causa",
  bloqueo.textoAviso.includes("RAM") || bloqueo.textoAviso.includes("memoria"),
  bloqueo.textoAviso.slice(0, 110).replace(/\n/g, " | "),
);

// --- 3) Una sala solo de cloud no muestra nada de RAM ----------------------
const cloud = await cdp.evaluate(`(() => {
  const app = window.msnai;
  app.availableModels = [
    { name: "nube-a:cloud", size: 0, details: { context_length: 32768 } },
    { name: "nube-b:cloud", size: 0, details: { context_length: 32768 } },
  ];
  app.showExpertRoomModal();
  const casillas = Array.from(
    document.querySelectorAll(".expert-room-model-checkbox"),
  );
  for (const c of casillas) {
    c.checked = true;
    c.dispatchEvent(new Event("change", { bubbles: true }));
  }
  const resumen = document.getElementById("expert-room-memory-summary");
  const boton = document.getElementById("create-expert-room-btn");
  const aviso = document.getElementById("expert-room-blocked-warning");
  return {
    resumenVisible: resumen ? resumen.style.display !== "none" : false,
    botonDesactivado: boton ? boton.disabled : null,
    avisoVisible: aviso ? aviso.style.display !== "none" : false,
  };
})()`);

check(
  "una sala solo cloud no muestra el panel de RAM",
  cloud.resumenVisible === false,
);
check(
  "una sala solo cloud no bloquea la creacion",
  cloud.botonDesactivado === false && cloud.avisoVisible === false,
);

console.log(
  `\n${fallos === 0 ? "✅" : "❌"} E2E de RAM y contexto: ${
    fallos === 0 ? "todas correctas" : fallos + " fallidas"
  }\n`,
);
process.exit(fallos === 0 ? 0 : 1);

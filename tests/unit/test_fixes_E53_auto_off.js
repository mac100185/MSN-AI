/**
 * E53.12: el estado "apagado automaticamente" es VISIBLE y REVERSIBLE.
 *
 * El usuario observo que "tanto salas individuales como grupales, el primer
 * turno siempre inicia con el razonamiento apagado" y no tenia forma de
 * saber por que. La causa real es la MARCA de "este modelo se come el
 * presupuesto de generacion pensando": es por modelo, se guarda en
 * localStorage y sobrevive a la recarga.
 *
 * Los tres cambios:
 *
 *   1. El aviso dice QUE modelo es y QUE puede hacer el usuario, y dura lo
 *      suficiente para leerlo (estaba en 3 s, que no dan tiempo a leerlo).
 *   2. El selector MUESTRA el estado ("General (apagado automaticamente)").
 *      Antes el estado era invisible: el usuario veia "General" y ahi se
 *      acababa.
 *   3. Cuando el usuario FUERZA el razonamiento, la marca se retira: antes
 *      la marca seguia ahi y la app se lo volvia a apagar sin avisar.
 */
const fs = require("fs");
const path = require("path");

const REPO = path.join(__dirname, "..", "..");
const src = fs.readFileSync(path.join(REPO, "msn-ai.js"), "utf8");

let passed = 0;
let failed = 0;
function check(nombre, cond, detalle = "") {
  if (cond) {
    passed++;
    console.log(`  ✅ ${nombre}${detalle ? ` — ${detalle}` : ""}`);
  } else {
    failed++;
    console.log(`  ❌ ${nombre}${detalle ? ` — ${detalle}` : ""}`);
  }
}

// ===================================================================
console.log("\n=== E53.12.1: el aviso dura lo suficiente y es accionable ===\n");
// ===================================================================
{
  // 1) La duracion: 3 s no dan tiempo a leer un aviso con dos opciones.
  const iNotify = src.indexOf("notifyThinkingDisabled = function");
  const bloque = src.slice(iNotify, iNotify + 1400);
  check(
    "el aviso dura 9 s (no 3)",
    /showNotification\(texto, "warning", 9000\)/.test(bloque),
  );
  check(
    "y avisa de que el razonamiento se ha apagado AUTOMATICAMENTE",
    /model_thinking_disabled_budget/.test(bloque),
  );

  // 2) Al ABRIR un chat con un modelo marcado, se avisa (el aviso general
  //    solo sale una vez por sesion, y si el modelo ya venia marcado de
  //    antes no sale en absoluto).
  const iSelect = src.indexOf("  selectChat(chatId) {");
  const bloqueSelect = src.slice(iSelect, iSelect + 2200);
  check(
    "al abrir un chat con un modelo marcado se avisa",
    /isReasoningBudgetEater\(chat\.model\)/.test(bloqueSelect),
  );
  check(
    "y el aviso explica como volver a activarlo",
    /reasoning_effort_auto_off_budget/.test(bloqueSelect),
  );
  check(
    "el aviso al abrir el chat tambien dura 9 s",
    /showNotification\([\s\S]{0,300}"warning",\s*\n?\s*9000,/.test(
      bloqueSelect,
    ),
  );
}

// ===================================================================
console.log("\n=== E53.12.2: el selector MUESTRA el estado ===\n");
// ===================================================================
{
  // 2a) El chat individual: la opcion "hereda" lo dice.
  const iConstruir = src.indexOf("construirOpcionesNivel(select, model, valorActual)");
  const bloque = src.slice(iConstruir, iConstruir + 4200);
  check(
    "el selector del chat individual avisa cuando el modelo esta marcado",
    /reasoning_effort_inherit_auto_off_budget/.test(bloque),
  );
  check(
    "y el texto se aplica a la opcion que el usuario LEE",
    /opHeredar\.textContent = this\.t\(/.test(bloque),
  );
  check(
    "el title del selector tambien lo explica",
    /reasoning_effort_auto_off_budget/.test(bloque),
  );

  // 2b) La sala: el panel por participante tambien.
  const iSala = src.indexOf("openReasoningEffortRoomPanel()");
  const bloqueSala = src.slice(iSala, iSala + 6000);
  check(
    "el panel de la sala avisa cuando el participante esta marcado",
    /reasoning_effort_inherit_auto_off_budget/.test(bloqueSala),
  );
  check(
    "y su title tambien",
    /reasoning_effort_auto_off_budget/.test(bloqueSala),
  );
}

// ===================================================================
console.log("\n=== E53.12.3: forzar el razonamiento retira la marca ===\n");
// ===================================================================
{
  // 3a) El chat individual.
  const iHandler = src.indexOf('razonamientoChatEl.addEventListener("change"');
  const bloque = src.slice(iHandler, iHandler + 3000);
  check(
    "el chat individual retira la marca cuando el usuario FUERZA el razonamiento",
    /noteReasoningBudgetEater\(chat\.model, false\)/.test(bloque),
  );
  check(
    "y solo cuando lo fuerza (no si lo apaga o lo deja heredado)",
    /valor !== "inherit" &&\s*\n\s*valor !== "none" &&\s*\n\s*valor !== "off"/.test(
      bloque,
    ),
  );

  // 3b) La sala, por participante.
  const iSala = src.indexOf('sel.addEventListener("change"');
  const bloqueSala = src.slice(iSala, iSala + 2500);
  check(
    "la sala tambien retira la marca cuando el usuario fuerza el razonamiento",
    /noteReasoningBudgetEater\(modelo, false\)/.test(bloqueSala),
  );
  check(
    "y solo cuando lo fuerza",
    /v !== "inherit" &&\s*\n\s*v !== "none" &&\s*\n\s*v !== "off"/.test(
      bloqueSala,
    ),
  );
}

// ===================================================================
console.log("\n=== E53.12.4: los 22 idiomas tienen las claves ===\n");
// ===================================================================
{
  const langDir = path.join(REPO, "lang");
  const ficheros = fs
    .readdirSync(langDir)
    .filter((f) => f.endsWith(".json") && f !== "index.json");
  check("hay 22 idiomas", ficheros.length === 22, String(ficheros.length));

  const faltantes = [];
  const sinModelo = [];
  for (const f of ficheros) {
    const datos = JSON.parse(
      fs.readFileSync(path.join(langDir, f), "utf8"),
    );
    const chat = datos.chat || {};
    const corto = chat["reasoning_effort_inherit_auto_off_budget"];
    const largo = chat["reasoning_effort_auto_off_budget"];
    if (!corto || !largo) {
      faltantes.push(f);
      continue;
    }
    // El texto largo tiene que llevar {model}: si no, el aviso no dice de
    // que modelo habla (que era el punto 1).
    if (!largo.includes("{model}")) sinModelo.push(f);
  }
  check(
    "todos los idiomas tienen las dos claves",
    faltantes.length === 0,
    faltantes.join(", "),
  );
  check(
    "el texto largo incluye {model} en todos (dice de que modelo habla)",
    sinModelo.length === 0,
    sinModelo.join(", "),
  );

  // Y en español, el texto debe ser el que se espera.
  const es = JSON.parse(fs.readFileSync(path.join(langDir, "es.json"), "utf8"));
  check(
    "el texto corto en espanol avisa de que esta apagado automaticamente",
    /apagado automáticamente/i.test(
      es.chat["reasoning_effort_inherit_auto_off_budget"],
    ),
    es.chat["reasoning_effort_inherit_auto_off_budget"],
  );
  check(
    "el texto largo en espanol dice como volver a activarlo",
    /Siempre/.test(es.chat["reasoning_effort_auto_off_budget"]),
  );
}

// ===================================================================
console.log(
  `\n${failed === 0 ? "✅" : "❌"} E53.12: ${passed} correctas, ${failed} fallidas\n`,
);
// ===================================================================
process.exit(failed === 0 ? 0 : 1);

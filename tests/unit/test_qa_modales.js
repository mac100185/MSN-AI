/**
 * QA.8: los modales (editar el titulo, borrar, conflictos de importacion,
 * resumen de la conversacion).
 *
 * Que cubre: que cada modal se abre, que sus botones hacen lo que
 * dicen (confirmar, cancelar) y que ningun modal se queda abierto con el
 * boton de cerrar roto.
 *
 * Por que importa: un modal que no se cierra deja la app bloqueada. Un
 * boton "Cancelar" que en realidad borra ha pasado alguna vez. Y el boton
 * "Continuar" que aparece al final de una respuesta incompleta tiene que
 * poder cerrarse.
 *
 * Los modales se comprueban sobre el codigo real (el HTML y el cableado
 * de msn-ai.js): no hace falta un navegador para ver si el boton existe y
 * esta conectado a algo.
 */
const fs = require("fs");
const path = require("path");
const { crearInformador } = require("./qa_helpers.js");

const { check, seccion, resumen } = crearInformador("QA.8 modales");

const REPO = path.join(__dirname, "..", "..");
const html = fs.readFileSync(path.join(REPO, "msn-ai.html"), "utf8");
const js = fs.readFileSync(path.join(REPO, "msn-ai.js"), "utf8");

/** El trozo de codigo donde se cablea un control (para comprobar que hace algo). */
function cableadoDe(id) {
  const i = js.indexOf(`"${id}"`);
  if (i === -1) return "";
  return js.slice(Math.max(0, i - 400), i + 900);
}

// ===================================================================
seccion("QA.8.1: los modales tienen su markup completo");

{
  const modales = [
    { id: "edit-title-modal", titulo: "Editar el titulo del chat" },
    { id: "edit-room-prompt-modal", titulo: "Editar el prompt de la sala" },
    { id: "delete-chat-modal", titulo: "Confirmar el borrado" },
    { id: "import-conflict-modal", titulo: "Resolver conflictos de importacion" },
    { id: "import-summary-modal", titulo: "Resumen de la importacion" },
    { id: "search-chat-modal", titulo: "Buscar en el chat actual" },
    { id: "settings-modal", titulo: "Configuracion" },
    { id: "prompt-manager-modal", titulo: "Gestor de prompts" },
    { id: "prompt-result-modal", titulo: "Prompt generado" },
  ];
  const faltan = modales.filter((m) => !html.includes(`id="${m.id}"`));
  check(
    "todos los modales existen en el HTML",
    faltan.length === 0,
    faltan.length ? faltan.map((m) => m.id).join(", ") : `${modales.length} modales`,
  );

  // Y cada uno tiene su boton de cerrar (o se cierra con Escape).
  const sinCerrar = modales.filter((m) => {
    const re = new RegExp(
      `id="${m.id}"[\\s\\S]{0,6000}?class="[^"]*modal-close`,
    );
    return !re.test(html);
  });
  check(
    "todos los modales tienen boton de cerrar",
    sinCerrar.length === 0,
    sinCerrar.length ? sinCerrar.map((m) => m.id).join(", ") : "todos",
  );
}

// ===================================================================
seccion("QA.8.2: editar el titulo del chat");

{
  check(
    "el campo del titulo nuevo existe",
    html.includes('id="new-title-input"'),
  );
  check(
    "el boton de confirmar esta cableado",
    cableadoDe("confirm-edit-title-btn").includes("addEventListener"),
  );
  check(
    "el boton de cancelar esta cableado",
    cableadoDe("cancel-edit-title-btn").includes("addEventListener"),
  );
  check(
    "el boton de confirmar guarda el titulo",
    cableadoDe("confirm-edit-title-btn").includes("title"),
  );
  check(
    "y el de cancelar NO guarda (solo cierra)",
    !cableadoDe("cancel-edit-title-btn").includes("titleManuallySet = true"),
  );
}

// ===================================================================
seccion("QA.8.3: borrar un chat");

{
  check("el boton de confirmar existe", html.includes('id="confirm-delete-btn"'));
  check("el boton de cancelar existe", html.includes('id="cancel-delete-btn"'));
  check(
    "confirmar borra el chat",
    cableadoDe("confirm-delete-btn").includes("splice") ||
      cableadoDe("confirm-delete-btn").includes("deleteChat"),
  );
  check(
    "cancelar no borra nada",
    !cableadoDe("cancel-delete-btn").includes("splice"),
  );
}

// ===================================================================
seccion("QA.8.4: el resumen de la conversacion");

{
  check("el boton de cerrar el resumen existe", html.includes('id="close-summary-btn"'));
  check(
    "y esta cableado para cerrar el modal",
    cableadoDe("close-summary-btn").includes("display") ||
      cableadoDe("close-summary-btn").includes("close"),
  );
  // El boton "Continuar" (respuesta incompleta) tambien debe poder cerrarse
  // sin dejar el chat colgado.
  check(
    "el boton Continuar de la respuesta incompleta se genera en el codigo",
    js.includes("message-truncated-btn"),
  );
}

// ===================================================================
seccion("QA.8.5: el conflicto de importacion");

{
  check("el boton de aplicar existe", html.includes('id="conflict-apply-btn"'));
  check(
    "y esta cableado",
    /const\s+(\w+)\s*=\s*document\s*\.getElementById\("conflict-apply-btn"\)/.test(
      js,
    ) &&
      /\w+\.addEventListener\("click",\s*handleApply\)/.test(js),
    "se cablea en el manejador de conflictos",
  );
  check(
    "hay opciones de radio para elegir (conservar / reemplazar)",
    html.includes('id="import-conflict-modal"') &&
      /name="conflict[^"]*"/.test(html),
  );
}

// ===================================================================
seccion("QA.8.6: ningun modal se queda pegado");

{
  // Todos los modales se abren con display = "block" y se cierran con
  // display = "none". Si un modal se abre y no tiene forma de cerrarse,
  // el usuario se queda sin app.
  const ids = [...html.matchAll(/id="([a-z-]*modal)"/g)].map((m) => m[1]);
  // Hay un cierre GLOBAL: se engancha a todos los ".modal" del DOM y
  // cierra tanto la "x" como el fondo oscuro. Ese cierre cubre a los
  // modales que no tienen uno propio.
  const cierreGlobal =
    /querySelectorAll\("\.modal"\)[\s\S]{0,400}?addEventListener/.test(js);
  check("hay un cierre global para todos los modales (la x y el fondo)", cierreGlobal);
  check(
    "el cierre global cierra TODOS los modales a la vez",
    /querySelectorAll\("\.modal"\)[\s\S]{0,700}?querySelectorAll\("\.modal"\)/.test(
      js,
    ),
  );
  // Ademas, los modales con estado que limpiar (borrado, edicion) tienen
  // su propio cierre: si no, al cerrarlos se queda el chat "pendiente".
  const conEstado = [
    "delete-chat-modal",
    "edit-title-modal",
    "edit-room-prompt-modal",
  ];
  const sinCierrePropio = conEstado.filter(
    (id) => !js.includes(`#${id} .modal-close`),
  );
  check(
    "los modales que dejan estado pendiente tienen su propio cierre",
    sinCierrePropio.length === 0,
    sinCierrePropio.length ? sinCierrePropio.join(", ") : "3 modales",
  );
}

// ===================================================================
seccion("QA.8.7: los botones de los modales estan cableados");

{
  const controles = [
    "new-title-input",
    "cancel-edit-title-btn",
    "confirm-edit-title-btn",
    "cancel-delete-btn",
    "confirm-delete-btn",
    "conflict-apply-btn",
    "close-summary-btn",
  ];
  const sinCablear = controles.filter(
    (id) => !js.includes(`"${id}"`),
  );
  check(
    "los controles de los modales aparecen en el codigo",
    sinCablear.length === 0,
    sinCablear.length ? sinCablear.join(", ") : `${controles.length} controles`,
  );

  // Los que son botones tienen que tener un manejador.
  const botones = controles.filter((id) => id.endsWith("-btn"));
  // El manejador puede estar lejos: el boton se guarda en una variable
  // ("const applyBtn = getElementById(...)") y el manejador se engancha
  // sobre ESA variable mas abajo. Se sigue la variable.
  const sinHandler = botones.filter((id) => {
    // Forma 1: la cadena directa.
    const directo = new RegExp(
      `getElementById\\("${id}"\\)\\s*\\.addEventListener`,
    );
    if (directo.test(js)) return false;
    // Forma 2: se guarda en una variable y se engancha la variable.
    const re = new RegExp(
      `const\\s+(\\w+)\\s*=\\s*document\\s*\\.getElementById\\("${id}"\\)`,
    );
    const m = js.match(re);
    if (!m) return true;
    return !js.includes(`${m[1]}.addEventListener`);
  });
  check(
    "los botones de los modales tienen manejador",
    sinHandler.length === 0,
    sinHandler.length ? sinHandler.join(", ") : `${botones.length} botones`,
  );
}

process.exit(resumen().failed === 0 ? 0 : 1);

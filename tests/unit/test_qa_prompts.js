/**
 * QA.5: el generador de prompts y la biblioteca de prompts guardados.
 *
 * Que cubre: los 11 campos del formulario, la generacion del prompt, el
 * guardado con sus metadatos, la edicion, el borrado, la busqueda, el
 * filtro por categoria y la importacion/exportacion de la biblioteca.
 *
 * Por que importa: la biblioteca de prompts es de lo que mas usa la app
 * (se escriben a mano y se reutilizan). Si al guardar se pierde un campo,
 * o al importar se pisa lo que ya habia, el usuario pierde su trabajo.
 *
 * Los metodos se extraen REALES de msn-ai.js (ver qa_helpers.js).
 */
const fs = require("fs");
const path = require("path");
const {
  crearInformador,
  crearApp,
  crearDom,
  crearLocalStorage,
  crearTraductor,
  montar,
  ElementoDoble,
} = require("./qa_helpers.js");

const { check, seccion, resumen } = crearInformador("QA.5 prompts");

const CAMPOS = [
  "role",
  "context",
  "audience",
  "tasks",
  "instructions",
  "empathy",
  "clarification",
  "refinement",
  "boundaries",
  "consequences",
  "example",
];

/** App con los metodos de prompts montados y la biblioteca vacia. */
function appPrompts(extra = {}) {
  const dom = crearDom();
  global.localStorage = crearLocalStorage();
  const app = crearApp({
    dom,
    stubs: {
      settings: {},
      chats: [],
      currentChatId: null,
      currentGeneratedPrompt: null,
      isEditMode: false,
      currentPromptId: null,
      savedPrompts: [],
      showNotification: () => {},
      t: crearTraductor(),
      renderMarkdownSafe: (m) => `<p>${m}</p>`,
      updatePromptCards: () => {},
      updateCategoryFilter: () => {},
      closeModal: () => {},
      openModal: () => {},
      ...extra,
    },
  });
  for (const m of [
    "escapeHtml",
    "markClippedDescriptions",
    "generatePrompt",
    "saveCurrentPrompt",
    "loadSavedPrompts",
    "createPromptCard",
    "showPromptDetails",
    "loadPromptToForm",
    "editPromptFromDetails",
    "deletePromptFromDetails",
    "deletePrompt",
    "deleteAllPrompts",
    "exportAllPrompts",
    "importPrompts",
    "usePrompt",
    "generateMarkdownFromPrompt",
    "searchPrompts",
  ]) {
    montar(app, m);
  }
  return { app, dom };
}

// ===================================================================
seccion("QA.5.1: el formulario tiene los 11 campos y los lee todos");

{
  const html = fs.readFileSync(
    path.join(__dirname, "..", "..", "msn-ai.html"),
    "utf8",
  );
  const faltan = CAMPOS.filter((c) => !html.includes(`id="${c}"`));
  check(
    "los 11 campos del formulario existen en el HTML",
    faltan.length === 0,
    faltan.length ? `faltan: ${faltan.join(", ")}` : "11 campos",
  );

  // Y el generador los LEE (no los ignora).
  const src = fs.readFileSync(
    path.join(__dirname, "..", "..", "msn-ai.js"),
    "utf8",
  );
  const i = src.indexOf("MSNAI.prototype.generatePrompt");
  const cuerpo = src.slice(i, i + 4000);
  const noLeidos = CAMPOS.filter((c) => !cuerpo.includes(`"${c}"`));
  check(
    "el generador lee los 11 campos",
    noLeidos.length === 0,
    noLeidos.length ? `no lee: ${noLeidos.join(", ")}` : "11 campos",
  );
}

// ===================================================================
seccion("QA.5.2: generar un prompt a partir del formulario");

{
  const { app, dom } = appPrompts();
  const d = dom.document;
  d.getElementById("role").value = "Un profesor";
  d.getElementById("context").value = "Un curso de programacion";
  d.getElementById("audience").value = "Principiantes";
  d.getElementById("tasks").value = "Explicar las funciones";
  d.getElementById("instructions").value = "Usa ejemplos";
  d.getElementById("empathy").value = "Tono amable";
  d.getElementById("clarification").value = "Pregunta si dudas";
  d.getElementById("refinement").value = "Revisa la respuesta";
  d.getElementById("boundaries").value = "Maximo 500 palabras";
  d.getElementById("consequences").value = "Si no, no lo entienden";
  d.getElementById("example").value = "Ejemplo de respuesta";

  app.generatePrompt();

  const generado = app.currentGeneratedPrompt;
  check(
    "generar un prompt deja el resultado en currentGeneratedPrompt",
    !!generado,
    typeof generado,
  );

  const texto = JSON.stringify(generado || {});
  check(
    "el prompt generado incluye el rol",
    texto.includes("Un profesor"),
  );
  check(
    "incluye el contexto",
    texto.includes("Un curso de programacion"),
  );
  check(
    "incluye las tareas",
    texto.includes("Explicar las funciones"),
  );
  check(
    "incluye los limites",
    texto.includes("Maximo 500 palabras"),
  );
  check(
    "incluye el ejemplo",
    texto.includes("Ejemplo de respuesta"),
  );
}

{
  // Con el formulario vacio no se debe generar un prompt "de mentira".
  const { app, dom } = appPrompts();
  for (const c of CAMPOS) dom.document.getElementById(c).value = "";
  app.generatePrompt();
  check(
    "con el formulario vacio NO se genera un prompt",
    !app.currentGeneratedPrompt,
    JSON.stringify(app.currentGeneratedPrompt || null).slice(0, 80),
  );
}

// ===================================================================
seccion("QA.5.3: guardar un prompt con sus metadatos");

{
  const { app, dom } = appPrompts();
  const d = dom.document;

  app.currentGeneratedPrompt = { role: "Un profesor", tasks: "Explicar" };
  d.getElementById("prompt-name").value = "  Mi prompt  ";
  d.getElementById("prompt-description").value = "Para el curso";
  d.getElementById("prompt-category").value = "Docencia";
  d.getElementById("prompt-tags").value = "curso, clase";

  app.saveCurrentPrompt();

  const guardados = JSON.parse(
    global.localStorage.getItem("msnai-saved-prompts") || "[]",
  );
  check("el prompt se guarda en la biblioteca", guardados.length === 1);
  check(
    "guarda el nombre (sin espacios de mas)",
    guardados[0] && guardados[0].name === "Mi prompt",
    guardados[0] && guardados[0].name,
  );
  check(
    "guarda la descripcion",
    guardados[0] && guardados[0].description === "Para el curso",
  );
  check(
    "guarda la categoria",
    guardados[0] && guardados[0].category === "Docencia",
    guardados[0] && guardados[0].category,
  );
  check(
    "guarda las etiquetas",
    guardados[0] &&
      Array.isArray(guardados[0].tags) &&
      guardados[0].tags.includes("curso"),
    JSON.stringify(guardados[0] && guardados[0].tags),
  );
}

{
  // Sin nombre no se guarda nada (y se avisa al usuario).
  const { app, dom } = appPrompts();
  app.currentGeneratedPrompt = { role: "X" };
  dom.document.getElementById("prompt-name").value = "   ";
  app.saveCurrentPrompt();
  const guardados = JSON.parse(
    global.localStorage.getItem("msnai-saved-prompts") || "[]",
  );
  check(
    "un prompt SIN nombre no se guarda",
    guardados.length === 0,
    `guardados=${guardados.length}`,
  );
}

// ===================================================================
seccion("QA.5.4: editar, borrar y filtrar la biblioteca");

{
  const { app, dom } = appPrompts();
  const d = dom.document;

  // Se guardan dos prompts.
  app.currentGeneratedPrompt = { role: "A" };
  d.getElementById("prompt-name").value = "Prompt A";
  d.getElementById("prompt-category").value = "Trabajo";
  app.saveCurrentPrompt();

  app.currentGeneratedPrompt = { role: "B" };
  d.getElementById("prompt-name").value = "Prompt B";
  d.getElementById("prompt-category").value = "Ocio";
  app.saveCurrentPrompt();

  let guardados = JSON.parse(
    global.localStorage.getItem("msnai-saved-prompts") || "[]",
  );
  check("se pueden guardar varios prompts", guardados.length === 2);

  // Editar: el modo edicion actualiza en vez de duplicar.
  const id = guardados[0].id;
  app.isEditMode = true;
  app.currentPromptId = id;
  app.currentGeneratedPrompt = { role: "A editado" };
  d.getElementById("prompt-name").value = "Prompt A editado";
  app.saveCurrentPrompt();

  guardados = JSON.parse(
    global.localStorage.getItem("msnai-saved-prompts") || "[]",
  );
  check(
    "editar NO duplica el prompt (lo actualiza)",
    guardados.length === 2,
    `guardados=${guardados.length}`,
  );
  check(
    "y guarda el nombre nuevo",
    guardados.some((p) => p.name === "Prompt A editado"),
    guardados.map((p) => p.name).join(", "),
  );

  // Borrar uno.
  app.deletePrompt(guardados[0].id);
  guardados = JSON.parse(
    global.localStorage.getItem("msnai-saved-prompts") || "[]",
  );
  check("borrar un prompt lo quita de la biblioteca", guardados.length === 1);

  // Borrarlo todo.
  app.deleteAllPrompts();
  guardados = JSON.parse(
    global.localStorage.getItem("msnai-saved-prompts") || "[]",
  );
  check("borrar todos vacia la biblioteca", guardados.length === 0);
}

{
  // La busqueda filtra por nombre, descripcion y categoria, y pinta el
  // resultado en la lista (no devuelve nada).
  const { app, dom } = appPrompts();
  global.localStorage.setItem(
    "msnai-saved-prompts",
    JSON.stringify([
      {
        id: "1",
        name: "Clase de Java",
        description: "POO",
        tags: ["java"],
        category: "Docencia",
      },
      {
        id: "2",
        name: "Cocina",
        description: "Recetas",
        tags: ["comida"],
        category: "Ocio",
      },
    ]),
  );
  const contador = dom.document.getElementById("prompts-count");

  app.searchPrompts("Java");
  check(
    "buscar encuentra por nombre",
    contador.textContent.includes("1"),
    `contador="${contador.textContent}"`,
  );

  app.searchPrompts("Recetas");
  check(
    "buscar encuentra por descripcion",
    contador.textContent.includes("1"),
    `contador="${contador.textContent}"`,
  );

  app.searchPrompts("Docencia");
  check(
    "buscar encuentra por categoria",
    contador.textContent.includes("1"),
    `contador="${contador.textContent}"`,
  );

  app.searchPrompts("zzz-no-existe");
  check(
    "una busqueda sin resultados cuenta 0",
    contador.textContent.includes("0"),
    `contador="${contador.textContent}"`,
  );

  app.searchPrompts("");
  check(
    "una busqueda vacia devuelve todos",
    contador.textContent.includes("2"),
    `contador="${contador.textContent}"`,
  );
}

// ===================================================================
seccion("QA.5.5: exportar e importar la biblioteca");

{
  const { app } = appPrompts();
  // La exportacion lee de la biblioteca (localStorage), no de una propiedad.
  global.localStorage.setItem(
    "msnai-saved-prompts",
    JSON.stringify([
      {
        id: "1",
        name: "Prompt A",
        description: "d",
        tags: ["x"],
        category: "C",
      },
    ]),
  );
  // La exportacion crea un blob y dispara una descarga: se comprueba que
  // el JSON que genera es el de la biblioteca.
  let jsonExportado = null;
  global.Blob = class {
    constructor(partes) {
      jsonExportado = partes.join("");
    }
  };
  global.URL.createObjectURL = () => "blob:fake";
  global.URL.revokeObjectURL = () => {};
  global.document.createElement = (tag) => {
    const el = new ElementoDoble("", tag);
    el.click = () => {};
    return el;
  };
  app.exportAllPrompts();
  check(
    "exportar la biblioteca produce un JSON con los prompts",
    typeof jsonExportado === "string" && jsonExportado.includes("Prompt A"),
    String(jsonExportado).slice(0, 60),
  );
  check(
    "el JSON exportado es una lista (se puede reimportar)",
    typeof jsonExportado === "string" &&
      JSON.parse(jsonExportado).length === 1 &&
      Array.isArray(JSON.parse(jsonExportado)),
  );
}

// ===================================================================
seccion("QA.5.6: los controles del gestor de prompts estan cableados");

{
  const src = fs.readFileSync(
    path.join(__dirname, "..", "..", "msn-ai.js"),
    "utf8",
  );
  const i = src.indexOf("setupEventListeners()");
  const cuerpo = src.slice(i, i + 120000);

  const controles = [
    "generador-promt-btn",
    "gestor-prompts-btn",
    "generate-prompt-btn",
    "save-prompt-btn",
    "copyMarkdownButton",
    "prompt-name",
    "prompt-description",
    "prompt-category",
    "prompt-tags",
    "cancel-save-prompt",
    "confirm-save-prompt",
    "prompt-search",
    "category-filter",
    "refresh-prompts",
    "export-all-prompts",
    "import-prompts",
    "delete-all-prompts",
    "import-prompts-file",
    "load-prompt-to-form",
    "edit-prompt-details",
    "delete-prompt-from-details",
    "confirm-save-edit",
    "cancel-edit",
  ];
  // Los que se pulsan se cablean en setupEventListeners; los que solo se
  // LEEN (los metadatos) se buscan desde el codigo que los guarda.
  const deLectura = new Set([
    "prompt-name",
    "prompt-description",
    "prompt-category",
    "prompt-tags",
  ]);
  const sinHandler = controles.filter(
    (id) =>
      !cuerpo.includes(`"${id}"`) &&
      !cuerpo.includes(`'${id}'`) &&
      !cuerpo.includes(`#${id}`) &&
      !(deLectura.has(id) && src.includes(`"${id}"`)),
  );
  check(
    "todos los controles del gestor de prompts estan cableados",
    sinHandler.length === 0,
    sinHandler.length ? sinHandler.join(", ") : `${controles.length} controles`,
  );
}

process.exit(resumen().failed === 0 ? 0 : 1);

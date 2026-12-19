/**
 * E89: la ronda de QA del 18/12/2026 (macOS) — los mensajes del usuario que
 * NO llegaban a los participantes de la sala.
 *
 * QUE PASABA (medido en el HAR que dejo la QA)
 * ------------------------------------------------
 *
 * En la sala de expertos, el mensaje del usuario le llegaba VACIO a
 * algunos participantes. El gemma4 contestaba:
 *
 *   "Parece que no has escrito ninguna instruccion en tu ultimo mensaje."
 *
 * y en otra ronda:
 *
 *   "Hola. Estoy listo para participar en la discusion. Por favor, plantea
 *    el tema o la pregunta para que podamos empezar a analizarlo."
 *
 * (eso ultimo es el SALUDO de inicio: el modelo no vio ninguna pregunta).
 *
 * La QUEJA de la QA fue exacta: "no todos los llm reciben las
 * instrucciones del usuario, es como si se perdieran los mensajes del
 * usuario y solo algunos llm (participantes) lo recibieran".
 *
 * POR QUE PASABA (dos bugs que se;|&)
 * -------------------------------------
 *
 * 1) El valor MANUAL de "num_ctx" (4096, el que muestra el dialogo de
 *    Ajustes y se guarda al pulsar "Guardar") acoraba el contexto de la
 *    sala en la NUBE a 4096 tokens, cuando el proveedor da 131 072.
 *
 * 2) Cuando el prompt no cabia, la app recortaba el historial en este
 *    orden: primero el MENSAJE DEL USUARIO y despues el historial. Con la
 *    sala llena, el mensaje del usuario se recortaba a CERO caracteres y el
 *    participante recibia un turno de usuario vacio.
 *
 * QUE SE COMPRUEBA AQUI
 * ---------------------
 *
 *   A. Que el contexto de la nube no lo acote el 4096 de fabrica.
 *   B. Que el recorte del prompt NO vacie el mensaje del usuario.
 *   C. Que la carpeta de TRABAJO (workspace) sea el sandbox de ficheros.
 *   D. Que el contenido de workspace/ no se versione en git.
 */
"use strict";

const fs = require("fs");
const path = require("path");
const {
  crearInformador,
  crearApp,
  crearDom,
  crearTraductor,
  montarConDependencias,
} = require("./qa_helpers.js");

(async function main() {
  const { check, seccion, resumen } = crearInformador("E89");
  const REPO = path.join(__dirname, "..", "..");
  const SRC = fs.readFileSync(path.join(REPO, "msn-ai.js"), "utf8");
  const servidorJs = fs.readFileSync(path.join(REPO, "tools", "server.mjs"), "utf8");
  const servidorPy = fs.readFileSync(path.join(REPO, "tools", "server.py"), "utf8");
  const gitignore = fs.readFileSync(path.join(REPO, ".gitignore"), "utf8");

  const app = crearApp({
    dom: crearDom(),
    stubs: { settings: {}, chats: [], t: crearTraductor() },
  });
  app.settings = { numCtx: 0, toolsEnabled: true, mcpServers: [] };
  app.availableModels = [
    { name: "modelo-nube:cloud", details: { context_length: 262144 } },
  ];
  montarConDependencias(app, [
    "getEffectiveContextSize",
    "getContextoNube",
    "getNumCtxManual",
    "isCloudModel",
    "isLocalModel",
  ]);

  // ---------------------------------------------------------------
  seccion("A) el 4096 de fabrica no se cuela en el contexto");

  // QUE PASABA: el dialogo de Ajustes muestra 4096 (es el valor que el
  // usuario ve al abrirlo) y lo guarda al pulsar "Guardar". Ese valor
  // acoraba la SALA DE EXPERTOS en la nube a 4096 tokens (el proveedor da
  // 131 072), asi que el presupuesto de la sala se quedaba en 2 867 y el
  // mensaje del usuario llegaba vacio a los participantes.
  //
  // El diseño (E1/E55) es: el valor MANUAL manda, tal cual ("si el usuario
  // fija el contexto a mano, manda, tambien en la nube"). Lo que no puede
  // pasar es que el 4096 de fabrica se cuele sin que el usuario lo elija.
  //
  // Hay tres defences:
  //   1. la migracion de la carga de ajustes (4096 -> automatico),
  //   2. el dialogo de Ajustes, que ahora muestra el valor real,
  //   3. el recorte del prompt, que ya no puede vaciar el mensaje.
  app.settings.numCtx = 4096;
  check(
    "el valor manual sigue mandando (E1/E55: si el usuario lo fija, se respeta)",
    app.getEffectiveContextSize("modelo-nube:cloud", null) === 4096 &&
      app.getContextoNube("modelo-nube:cloud") === 4096,
    `${app.getEffectiveContextSize("modelo-nube:cloud", null)} tokens`,
  );

  app.settings.numCtx = 0;
  const contextoAuto = app.getContextoNube("modelo-nube:cloud");
  check(
    "con 0 (automatico) manda el contexto del proveedor",
    contextoAuto >= 131072,
    `${contextoAuto} tokens`,
  );
  check(
    "y no hay recorte por el 4096 de fabrica",
    contextoAuto > 4096,
    `${contextoAuto} tokens`,
  );

  // Y el dialogo de Ajustes tiene que mostrar el valor REAL (0 = automatico),
  // no un 4096 que el usuario guarda sin querer.
  check(
    "los Ajustes muestran el valor real (0 = automatico)",
    /numCtxEl\.value = this\.settings\.numCtx \|\| 0/.test(SRC),
  );
  check(
    "y no el 4096 de fabrica",
    !/numCtxEl\.value = this\.settings\.numCtx \|\| 4096/.test(SRC),
  );
  check(
    "la migracion de la carga de ajustes sigue estando (4096 -> 0)",
    /savedSettings\.numCtx === 4096/.test(SRC),
  );

  // ---------------------------------------------------------------
  seccion("B) el recorte del prompt NO vacia el mensaje del usuario");

  // QUE PASABA: con el prompt lleno, la app recortaba el mensaje del
  // usuario a CERO caracteres (el exceso era mayor que su longitud) y el
  // participante recibia un turno de usuario VACIO.
  check(
    "el historial viejo se suelta ANTES que el mensaje del usuario",
    // El bucle de "soltar las intervenciones mas antiguas" va antes del
    // recorte del mensaje del usuario.
    SRC.indexOf("messages.splice(1, 1)") <
      SRC.indexOf("const MINIMO_USUARIO = 400"),
  );
  check(
    "el mensaje del usuario NUNCA se recorta a cero",
    /MINIMO_USUARIO = 400/.test(SRC) &&
      /const objetivo = Math\.max\(\s*MINIMO_USUARIO/.test(SRC),
  );
  check(
    "y si el recorte no deja nada, se conserva el principio",
    /se recortaba a cero\. Se conserva su principio/.test(SRC),
  );
  check(
    "no se recorta a max(0, ...) (eso lo dejaba en blanco)",
    !/Math\.max\(0, ultimo\.content\.length - excesoChars\)/.test(SRC),
  );

  // ---------------------------------------------------------------
  seccion("C) el sandbox de ficheros es la carpeta de TRABAJO");

  // REQUISITIMIENTO DEL USUERO (18/12/2026): "la ruta de trabajo de los
  // llm debe ser una carpeta de trabajo dentro del proyecto llamada
  // workspace ... es importante para evitar que los llm dañen los archivos
  // de la APP (aplicar el sandbox)".
  check(
    "el servidor de Node usa workspace/ como raiz",
    /CARPETA_WORKSPACE = "workspace"/.test(servidorJs) &&
      /join\(ROOT, CARPETA_WORKSPACE\)/.test(servidorJs),
  );
  check(
    "y el de Python tambien",
    /CARPETA_WORKSPACE = "workspace"/.test(servidorPy) &&
      /os\.path\.join\(ROOT, CARPETA_WORKSPACE\)/.test(servidorPy),
  );
  check(
    "la carpeta se crea si no existe (el usuario no tiene que hacerlo)",
    /mkdirSync\(RAIZ_HERRAMIENTAS, \{ recursive: true \}\)/.test(servidorJs) &&
      /os\.makedirs\(RAIZ_HERRAMIENTAS, exist_ok=True\)/.test(servidorPy),
  );
  check(
    "la variable de entorno sigue mandando (el usuario puede elegir)",
    /process\.env\.MSN_AI_WORKSPACE/.test(servidorJs) &&
      /os\.environ\.get\("MSN_AI_WORKSPACE"\)/.test(servidorPy),
  );

  // Y la carpeta existe en el proyecto (con su .gitkeep, para que se
  // versione la CARPETA pero no su contenido).
  check(
    "la carpeta workspace/ existe en el proyecto",
    fs.existsSync(path.join(REPO, "workspace")),
  );
  check(
    "y lleva un .gitkeep (para que la carpeta se versione vacia)",
    fs.existsSync(path.join(REPO, "workspace", ".gitkeep")),
  );

  // ---------------------------------------------------------------
  seccion("D) el contenido de workspace/ NO se versiona");

  check(
    "el .gitignore ignora el contenido de workspace/",
    /workspace\/\*/.test(gitignore),
  );
  check(
    "pero el .gitkeep se versiona (la carpeta vacia si)",
    /!workspace\/\.gitkeep/.test(gitignore),
  );

  // ---------------------------------------------------------------
  seccion("E) la busqueda funciona con la FRASE del usuario");

  // QUE PASABA (medido el 18/12/2026 en la ronda de la QA, en el HAR)
  //
  // ------------------------------------------------------
  // La busqueda del modelo ("teoria funcionamiento Large Language Models
  // LLM arquitectura transform") devolvia "no hay ningun motor de busqueda
  // disponible": la busqueda de Wikipedia es de TEXTO COMPLETO y con una
  // frase larga no encuentra NADA (0 resultados). Con las palabras sueltas
  // ("Large Language Models") encuentra la ficha.
  check(
    "Wikipedia prueba con las palabras significativas",
    /function consultasAWikipedia/.test(servidorJs) &&
      /def consultas_a_wikipedia/.test(servidorPy),
  );
  check(
    "y la consulta entera es el primer intento",
    /const intentos = \[consulta\]/.test(servidorJs) &&
      /intentos = \[consulta\]/.test(servidorPy),
  );
  check(
    "GitHub tambien lo hacia (E88)",
    /function consultasAGitHub/.test(servidorJs) &&
      /def consultas_a_github/.test(servidorPy),
  );

  // ---------------------------------------------------------------
  seccion("F) los ADJUNTOS de la sala usan el contexto del prompt");

  // QUE PASABA: el tope de contenido de adjuntos de la sala se calculaba
  // con getEffectiveContextSize (el "restringido") en vez del contexto del
  // prompt de la sala (getRoomDebateContextSize). En una sala solo-nube con
  // el 4096 colado, los adjuntos del usuario se recortaban a 5 850
  // caracteres aunque el prompt tuviera el contexto del proveedor.
  check(
    "el tope de adjuntos usa el contexto del debate",
    /getRoomDebateContextSize\(chat, model\)/.test(SRC),
  );
  check(
    "y no el contexto restringido a secas",
    !/const ctxEfectivoSala = this\.getEffectiveContextSize\(model, chat\.models\)/.test(
      SRC,
    ),
  );

  console.log("");
  const r = resumen();
  process.exit(r.failed ? 1 : 0);
})();

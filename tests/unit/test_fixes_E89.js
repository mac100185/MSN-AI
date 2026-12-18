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
  ]);

  // ---------------------------------------------------------------
  seccion("A) el 4096 de fabrica NO acota el contexto de la nube");

  // QUE PASABA: el dialogo de Ajustes muestra 4096 y lo guarda al pulsar
  // "Guardar". Ese valor acoraba la SALA DE EXPERTOS en la nube a 4096
  // tokens (el proveedor da 131 072). Con la sala llena, el prompt se
  // pasaba del presupuesto y la app recortaba el historial.
  app.settings.numCtx = 4096;
  const contextoCon4096 = app.getContextoNube("modelo-nube:cloud");
  check(
    "un num_ctx de 4096 (el de fabrica) NO acota la nube",
    contextoCon4096 > 4096,
    `${contextoCon4096} tokens`,
  );

  app.settings.numCtx = 0;
  const contextoAuto = app.getContextoNube("modelo-nube:cloud");
  check(
    "con 0 (automatico) manda el contexto del proveedor",
    contextoAuto >= 131072,
    `${contextoAuto} tokens`,
  );

  // Un valor MANUAL de verdad (distinto del de fabrica) si se respeta: el
  // usuario que lo pone a mano quiere eso.
  app.settings.numCtx = 8192;
  check(
    "un num_ctx puesto a mano (8192) si se respeta",
    app.getContextoNube("modelo-nube:cloud") === 8192,
    `${app.getContextoNube("modelo-nube:cloud")}`,
  );
  app.settings.numCtx = 0;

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

  console.log("");
  const r = resumen();
  process.exit(r.failed ? 1 : 0);
})();

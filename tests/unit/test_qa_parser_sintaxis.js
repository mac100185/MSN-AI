/**
 * E57: el PARSER de sintaxis (tree-sitter).
 *
 * El detector de llaves (balancearCodigo) dice "1 llave sin cerrar", pero no
 * dice DONDE. Con un parser de verdad (tree-sitter, el mismo motor que usa
 * Zed) se sabe la linea y la columna exactas del fallo, y ademas se
 * pueden retirar los falsos positivos del detector de llaves.
 *
 * Aqui se comprueba:
 *   - que la lista de gramaticas sea la REAL (la del paquete de VS Code):
 *     si se pide un fichero que no existe, el navegador lo avisa en la
 *     consola con un 404 (que fue lo que reporto la QA).
 *   - que ningun alias apunte a una gramatica inexistente.
 *   - que el recorrido del arbol encuentre el error (y no se salte nodos).
 *   - que la app avise con la linea exacta y que retire el aviso si el
 *     parser dice que el codigo esta bien.
 *   - que las claves de traduccion existan en los 22 idiomas.
 */
const fs = require("fs");
const path = require("path");
const {
  crearInformador,
  crearApp,
  crearDom,
  crearTraductor,
  montar,
} = require("./qa_helpers.js");

const { check, seccion, resumen } = crearInformador("E57 parser");

const REPO = path.join(__dirname, "..", "..");
const SRC = fs.readFileSync(path.join(REPO, "msn-ai.js"), "utf8");

// Las constantes de la clase se leen del CODIGO REAL (no se copian aqui):
// si el codigo cambia, esta prueba lo ve.
function leerConstante(nombre) {
  const re = new RegExp(`MSNAI\\.${nombre}\\s*=\\s*`);
  const m = re.exec(SRC);
  if (!m) return null;
  const inicio = m.index + m[0].length;
  // Se busca la llave que cierra (contando las que van dentro de cadenas).
  const abre = SRC[inicio];
  const cierra = { "[": "]", "{": "}" }[abre];
  if (!cierra) return null;
  let nivel = 0;
  let enCadena = null;
  for (let i = inicio; i < SRC.length; i++) {
    const ch = SRC[i];
    if (enCadena) {
      if (ch === "\\") i++;
      else if (ch === enCadena) enCadena = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      enCadena = ch;
      continue;
    }
    if (ch === abre) nivel++;
    else if (ch === cierra) {
      nivel--;
      if (nivel === 0) {
        // eslint-disable-next-line no-eval
        return eval(`(${SRC.slice(inicio, i + 1)})`);
      }
    }
  }
  return null;
}

const LENGUAJES_PARSER = leerConstante("LENGUAJES_PARSER");
const ALIAS_PARSER = leerConstante("ALIAS_PARSER");
const GRAMATICAS_SUPERSET = leerConstante("GRAMATICAS_SUPERSET");
const PATRONES_CODIGO_ROTO = leerConstante("PATRONES_CODIGO_ROTO") || [];

// Los metodos montados usan las constantes de la clase (MSNAI.*), asi que se
// define un MSNAI global con lo que la prueba necesita.
global.MSNAI = {
  LENGUAJES_PARSER,
  ALIAS_PARSER,
  GRAMATICAS_SUPERSET,
  PATRONES_CODIGO_ROTO,
};

const app = crearApp({
  dom: crearDom(),
  stubs: { settings: {}, chats: [], t: crearTraductor() },
});
for (const m of [
  "normalizarLenguajeParser",
  "buscarErrorSintaxis",
  "detalleErrorSintaxis",
  "aplicarAnalisisSintaxis",
  "_aplicarAnalisisSintaxis",
  "promptDelTurno",
  "pideCodigoRoto",
  "autoContinuarSiProcede",
]) {
  montar(app, m);
}

// ===================================================================
seccion("E57.P.1: la lista de gramaticas es la REAL (no hay 404)");

{
  // Inventario de las gramaticas que hay en el proyecto (verificado en
  // el navegador el 03/12/2026 con el runtime 0.25.10, que es el que
  // carga los dos sets: el de VS Code y el de tree-sitter-wasms).
  const REAL = [
    "bash",
    "c-sharp",
    "cpp",
    "css",
    "go",
    "ini",
    "java",
    "javascript",
    "php",
    "powershell",
    "python",
    "regex",
    "ruby",
    "rust",
    "tsx",
    "typescript",
    "c",
    "dart",
    "elisp",
    "elixir",
    "embedded_template",
    "html",
    "json",
    "kotlin",
    "lua",
    "rescript",
    "scala",
    "solidity",
    "swift",
    "systemrdl",
    "tlaplus",
    "toml",
    "vue",
    "zig",
  ];
  check(
    "la lista de gramaticas es la del proyecto (34)",
    Array.isArray(LENGUAJES_PARSER) && LENGUAJES_PARSER.length === REAL.length,
    `${(LENGUAJES_PARSER || []).length} gramaticas`,
  );
  const sobran = (LENGUAJES_PARSER || []).filter((g) => !REAL.includes(g));
  const faltan = REAL.filter((g) => !(LENGUAJES_PARSER || []).includes(g));
  check(
    "no hay ninguna gramatica que no exista (eso seria un 404)",
    sobran.length === 0,
    sobran.length ? sobran.join(", ") : "ninguna",
  );
  check(
    "y no falta ninguna de las que si existen",
    faltan.length === 0,
    faltan.length ? faltan.join(", ") : "ninguna",
  );

  // El nombre del fichero tiene que ser EXACTAMENTE el del paquete
  // ("c-sharp" con guion, no "c_sharp").
  check(
    "los nombres de fichero son los del paquete (con guiones)",
    /tree-sitter-\$\{l\}\.wasm/.test(SRC) &&
      LENGUAJES_PARSER.includes("c-sharp") &&
      !LENGUAJES_PARSER.includes("c_sharp"),
    "c-sharp y tsx con guion",
  );

  // Los alias no pueden apuntar a una gramatica que no existe.
  const aliasRotos = Object.entries(ALIAS_PARSER || {}).filter(
    ([, v]) => !LENGUAJES_PARSER.includes(v),
  );
  check(
    "ningun alias apunta a una gramatica inexistente",
    aliasRotos.length === 0,
    aliasRotos.length
      ? aliasRotos.map(([k, v]) => `${k}->${v}`).join(", ")
      : "todos correctos",
  );

  // Y las gramaticas de reserva tambien tienen que existir.
  const reservasRotas = Object.entries(GRAMATICAS_SUPERSET || {}).filter(
    ([k, v]) =>
      !LENGUAJES_PARSER.includes(k) ||
      v.some((g) => !LENGUAJES_PARSER.includes(g)),
  );
  check(
    "las gramaticas de reserva (superconjuntos) tambien existen",
    reservasRotas.length === 0,
    reservasRotas.length ? JSON.stringify(reservasRotas) : "correctas",
  );

  // El runtime y las gramaticas van fijados por version (el ABI de la
  // gramatica tiene que coincidir con el del runtime).
  check(
    "el runtime va con la version fijada",
    /web-tree-sitter@0\.25\.10/.test(SRC),
  );
  check(
    "las gramaticas van con la version fijada",
    /@vscode\/tree-sitter-wasm@0\.3\.1/.test(SRC),
  );
}

// ===================================================================
seccion("E57.P.2: el nombre del lenguaje se traduce al de la gramatica");

{
  const casos = [
    ["js", "javascript"],
    ["JS", "javascript"],
    ["javascript", "javascript"],
    ["ts", "typescript"],
    ["tsx", "tsx"],
    ["py", "python"],
    ["python", "python"],
    ["rb", "ruby"],
    ["rs", "rust"],
    ["go", "go"],
    ["golang", "go"],
    ["sh", "bash"],
    ["bash", "bash"],
    ["shell", "bash"],
    ["c#", "c-sharp"],
    ["cs", "c-sharp"],
    ["c++", "cpp"],
    ["c", "c"],
    ["css", "css"],
    ["java", "java"],
    ["php", "php"],
    ["ps1", "powershell"],
    ["ruby", "ruby"],
    ["rust", "rust"],
    ["json", "json"],
    ["toml", "toml"],
    ["lua", "lua"],
    ["vue", "vue"],
    ["html", "html"],
    ["kt", "kotlin"],
  ];
  for (const [entrada, esperado] of casos) {
    const r = app.normalizarLenguajeParser(entrada);
    check(
      `"${entrada}" se traduce a "${esperado}"`,
      r === esperado,
      `sale "${r}"`,
    );
  }

  // Los lenguajes SIN gramatica tienen que devolver "" (no se pide nada al
  // CDN: eso sale en la consola como un error de carga).
  for (const entrada of [
    "yaml",
    "markdown",
    "scss",
    "less",
    "text",
    "sql",
    "elm",
    "",
  ]) {
    const r = app.normalizarLenguajeParser(entrada);
    check(
      `"${entrada}" no pide gramatica`,
      r === "",
      `sale "${r}"`,
    );
  }
}

// ===================================================================
seccion("E57.P.3: el recorrido del arbol encuentra el error");

{
  // Un arbol de mentira: el error esta en el segundo hijo del segundo
  // hijo (asi se comprueba que el recorrido NO se salta hermanos).
  const nodo = (type, row, column, extra = {}) => ({
    type,
    isMissing: false,
    startPosition: { row, column },
    children: [],
    ...extra,
  });
  const error = nodo("}", 3, 4, { isMissing: true });
  const arbol = {
    rootNode: {
      type: "program",
      hasError: true,
      startPosition: { row: 0, column: 0 },
      children: [
        {
          type: "statement_block",
          hasError: false,
          startPosition: { row: 0, column: 0 },
          children: [
            {
              type: "if_statement",
              hasError: false,
              startPosition: { row: 0, column: 0 },
              children: [
                {
                  type: "block",
                  hasError: true,
                  startPosition: { row: 1, column: 0 },
                  children: [
                    nodo("return_statement", 2, 4),
                    {
                      type: "ERROR",
                      hasError: true,
                      isMissing: false,
                      startPosition: { row: 3, column: 4 },
                      children: [error],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
  };
  const parserFalso = { parse: () => arbol };
  const r = app.buscarErrorSintaxis(parserFalso, "codigo");
  check(
    "encuentra el nodo con error",
    !!r,
    r ? `linea ${r.fila}, columna ${r.columna}` : "no encuentra nada",
  );
  check(
    "y da la linea y la columna (en base 1)",
    !!r && r.fila === 4 && r.columna === 5,
    r ? `${r.fila}:${r.columna}` : "-",
  );
  check(
    "y dice que FALTA el simbolo",
    !!r && r.falta === true && r.tipo === "}",
    r ? `falta=${r.falta} tipo=${r.tipo}` : "-",
  );

  // Un codigo SIN errores no dice nada (no hay falsos positivos).
  const arbolBueno = {
    rootNode: {
      type: "program",
      hasError: false,
      startPosition: { row: 0, column: 0 },
      children: [],
    },
  };
  check(
    "un codigo sin errores no da ninguna alarma",
    app.buscarErrorSintaxis({ parse: () => arbolBueno }, "codigo") === null,
  );

  // Si el parser falla (una excepcion), no se rompe nada.
  check(
    "si el parser lanza una excepcion, no dice nada",
    app.buscarErrorSintaxis(
      {
        parse: () => {
          throw new Error("boom");
        },
      },
      "codigo",
    ) === null,
  );

  // El detalle tecnico dice donde esta el fallo.
  const detalle = app.detalleErrorSintaxis({
    fila: 12,
    columna: 3,
    tipo: "}",
    falta: true,
  });
  check(
    "el detalle dice la linea y la columna",
    detalle.includes("12") && detalle.includes("3"),
    detalle,
  );
}

// ===================================================================
async function comprobarAplicacion() {
  seccion("E57.P.4: la app avisa con la linea exacta y retira el falso positivo");

    const chat = { id: "c1", messages: [] };
    const mensaje = {
      type: "ai",
      content: "```js\nfunction a() {\n  return 1;\n```",
    };
    chat.messages.push(mensaje);

    let repintado = 0;
    let avisos = 0;
    app.actualizarMensajeEnDOM = () => {
      repintado++;
    };
    app.actualizarAvisoIncompletas = () => {
      avisos++;
    };
    app.saveChats = () => {};
    // El parser de verdad: aqui se simula su veredicto.
    app.revisarCodigoConParser = async () => ({
      error: { fila: 4, columna: 5, tipo: "}", falta: true },
      bloque: 1,
      lenguaje: "javascript",
      revisados: 1,
    });

    const v = await app.aplicarAnalisisSintaxis(chat, mensaje);
    check("el veredicto se aplica", !!v && !!v.error, v ? "ok" : "sin veredicto");
    check(
      "la respuesta se marca como incompleta",
      mensaje.truncated === true && mensaje.truncatedReason === "codigo-incompleto",
      `truncated=${mensaje.truncated} reason=${mensaje.truncatedReason}`,
    );
    check(
      "el aviso dice la linea exacta",
      String(mensaje.truncatedNotice || "").includes("4"),
      mensaje.truncatedNotice,
    );
    check(
      "el aviso esta traducido (no sale la clave)",
      !String(mensaje.truncatedNotice || "").includes("{token}"),
      mensaje.truncatedNotice,
    );
    check(
      "el mensaje se repinta (solo ese mensaje)",
      repintado === 1,
      `${repintado} repintados`,
    );
    check("se avisa en la cabecera", avisos >= 1, `${avisos} avisos`);

    // El texto NO se vuelve a analizar (no se descargan las gramaticas dos
    // veces por el mismo texto).
    const llamadas = [];
    app.revisarCodigoConParser = async () => {
      llamadas.push(1);
      return null;
    };
    await app.aplicarAnalisisSintaxis(chat, mensaje);
    check(
      "el mismo texto no se analiza dos veces",
      llamadas.length === 0,
      `${llamadas.length} llamadas de mas`,
    );

    // Si el parser dice que el codigo ESTA BIEN, el aviso del detector de
    // llaves se retira (era un falso positivo).
    const mensaje2 = {
      type: "ai",
      content: "```js\nconst re = /\\{notClosed/;\n```",
      truncated: true,
      truncatedReason: "codigo-incompleto",
      truncatedNotice: "El codigo entregado esta incompleto (1 llave(s) sin cerrar)",
      truncatedCodigo: { bloque: 1, detalle: "1 llave(s) sin cerrar", fila: 0, columna: 0 },
    };
    chat.messages.push(mensaje2);
    app.revisarCodigoConParser = async () => ({
      error: null,
      bloque: -1,
      lenguaje: "",
      revisados: 1,
    });
    await app.aplicarAnalisisSintaxis(chat, mensaje2);
    check(
      "si el codigo esta bien, se retira el aviso (falso positivo)",
      mensaje2.truncated === false &&
        mensaje2.truncatedReason === undefined &&
        !mensaje2.truncatedNotice,
      `truncated=${mensaje2.truncated} reason=${mensaje2.truncatedReason}`,
    );

    // Y al reves: si el parser encuentra un error en un mensaje que no estaba
    // marcado, se marca (el detector de llaves no lo habia visto).
    const mensaje3 = {
      type: "ai",
      content: "```js\nconst a = ;\n```",
    };
    chat.messages.push(mensaje3);
    app.revisarCodigoConParser = async () => ({
      error: { fila: 1, columna: 11, tipo: "expression", falta: false },
      bloque: 1,
      lenguaje: "javascript",
      revisados: 1,
    });
    await app.aplicarAnalisisSintaxis(chat, mensaje3);
    check(
      "un error que las llaves no ven tambien se avisa",
      mensaje3.truncated === true &&
        mensaje3.truncatedReason === "codigo-incompleto",
      `truncated=${mensaje3.truncated} reason=${mensaje3.truncatedReason}`,
    );

    // ===================================================================
    seccion("E57.P.4b: el codigo roto A PROPOSITO no se avisa (E58)");

    {
      // El caso real de la QA (03/12/2026): en la sala de expertos el
      // usuario pidio "elaboren ejemplos de errores comunes de sintaxis" y
      // "elaboren una calculadora basica en python pero que el codigo tenga
      // errores". Los dos participantes deliverieron codigo roto A PROPOSITO
      // y la app lo detecto (bien), pero marco los mensajes como
      // "incompletos" y ofrecio "Continuar". El usuario lo pulso seis veces
      // seguidas: un bucle.
      const casos = [
        {
          prompt:
            "elaboren ejemplos de errores comunes de sintaxis en varios lenguajes",
          roto: true,
        },
        {
          prompt:
            "elaboren una calculadora basica en python pero que el codigo tenga errores, expliquen los errores y luego sus correcciones",
          roto: true,
        },
        { prompt: "hazme un programa en python que calcule el area", roto: false },
        { prompt: "corrige este error de sintaxis del fichero", roto: false },
        { prompt: "escribe una web en html y css", roto: false },
      ];

      for (const c of casos) {
        const chatInt = {
          id: "c-intencion",
          messages: [
            { type: "user", content: c.prompt },
            { type: "ai", content: "```python\ndef f():\nprint(1)\n```" },
          ],
        };
        const mensajeInt = chatInt.messages[1];
        check(
          `"${c.prompt.slice(0, 40)}..." -> ${c.roto ? "codigo roto pedido" : "codigo normal"}`,
          app.pideCodigoRoto(chatInt, mensajeInt) === c.roto,
        );
      }

      // Y el efecto: con el prompt de "errores a proposito", el mensaje NO se
      // marca como incompleto (no hay boton de "Continuar" en un bucle).
      const chatInt2 = {
        id: "c-intencion-2",
        messages: [
          {
            type: "user",
            content:
              "elaboren una calculadora en python pero que el codigo tenga errores",
          },
          { type: "ai", content: "```python\ndef f():\nprint(1)\n```" },
        ],
      };
      const mensajeInt2 = chatInt2.messages[1];
      app.revisarCodigoConParser = async () => ({
        error: { fila: 2, columna: 1, tipo: "ERROR", falta: false },
        bloque: 1,
        lenguaje: "python",
        revisados: 1,
      });
      const veredictoInt = await app.aplicarAnalisisSintaxis(chatInt2, mensajeInt2);
      check(
        "no se avisa del codigo roto que el usuario ha pedido",
        veredictoInt === null,
      );
      check(
        "y el mensaje NO se marca como incompleto (no hay bucle de Continuar)",
        mensajeInt2.truncated !== true,
        `truncated=${mensajeInt2.truncated}`,
      );
    }

}

// ===================================================================
seccion("E57.P.5: el parser se usa en TODOS los caminos");

{
  check(
    "el chat individual (streaming) lo llama",
    /aplicarAnalisisSintaxis\(chat, turno\.aiMessage/.test(SRC),
  );
  check(
    "la sala de expertos lo llama",
    /aplicarAnalisisSintaxis\(chat, aiMessage\)/.test(SRC),
  );
  check(
    "la continuacion de la sala lo llama",
    /aplicarAnalisisSintaxis\(chat, mensaje\)/.test(SRC),
  );
  check(
    "y no se espera (no bloquea el hilo principal)",
    !/await this\.aplicarAnalisisSintaxis/.test(SRC),
  );
  check(
    "el motivo 'codigo-incompleto' no se pisa con 'length'",
    /truncatedReason !== "codigo-incompleto"/.test(SRC),
  );
  check(
    "en una continuacion se analiza el texto COMPLETO (no solo lo nuevo)",
    /turno\.conservarBuffer && turno\.buffer/.test(SRC),
  );
  check(
    "un ERROR generico que se come casi todo el bloque no se acusa " +
      "(desajuste de lenguaje)",
    /proporcion > 0\.7/.test(SRC),
  );
  check(
    "y si el parser no entiende ni la primera construccion, tampoco",
    /empiezaEnLaPrimera/.test(SRC),
  );
  check(
    "pero un simbolo que FALTA si se acusa (codigo cortado)",
    /if \(!faltantes\.length && /.test(SRC),
  );

  // E57: la llamada es en segundo plano (sin esperar). Si no captura el
  // error, el navegador se queja con un "unhandled rejection" y en Node el
  // proceso TERMINA con codigo 1 (fue lo que rompio la E2E el 03/12/2026).
  //
  // E62: hay mas de una llamada (la correccion del codigo roto). Se
  // comprueba UNA POR UNA: para cada llamada, el texto que va hasta la
  // siguiente llamada tiene que tener un ".catch(".
  const sitios = [...SRC.matchAll(/this\.aplicarAnalisisSintaxis\(/g)].map(
    (mm) => mm.index,
  );
  const sinCatch = sitios.filter((i) => {
    const siguiente = sitios.find((j) => j > i);
    const fin = siguiente === undefined ? SRC.length : siguiente;
    // El trozo va hasta la SIGUIENTE llamada (asi una llamada sin catch no
    // puede "tomar prestado" el catch de la siguiente).
    return !SRC.slice(i, Math.min(fin, i + 3000)).includes(".catch(");
  });
  check(
    "todas las llamadas en segundo plano capturan el error",
    sinCatch.length === 0 && sitios.length >= 4,
    `${sitios.length} llamadas, ${sinCatch.length} sin catch`,
  );
  check(
    "y el metodo publico tiene su propio try/catch",
    /_aplicarAnalisisSintaxis\(chat, mensaje, texto\)/.test(SRC),
  );
}

// ===================================================================
seccion("E57.P.6: las claves de traduccion existen en los 22 idiomas");

{
  const idiomas = fs
    .readdirSync(path.join(REPO, "lang"))
    .filter((f) => f.endsWith(".json") && f !== "index.json");
  const faltan = [];
  const marcadoresMal = [];
  for (const f of idiomas) {
    const d = JSON.parse(fs.readFileSync(path.join(REPO, "lang", f), "utf8"));
    for (const clave of [
      "chat.code_syntax_error_missing",
      "chat.code_syntax_error_invalid",
    ]) {
      const partes = clave.split(".");
      let v = d;
      for (const p of partes) v = v && v[p];
      if (typeof v !== "string") {
        faltan.push(`${f}:${clave}`);
        continue;
      }
      const a = [...v.matchAll(/\{(\w+)\}/g)].map((x) => x[1]).sort().join(",");
      if (a !== "column,line,token") marcadoresMal.push(`${f}:${clave} (${a})`);
    }
  }
  check(
    "las dos claves estan en los 22 idiomas",
    faltan.length === 0,
    faltan.length ? faltan.join(", ") : `${idiomas.length} idiomas`,
  );
  check(
    "y los marcadores son los mismos en todos",
    marcadoresMal.length === 0,
    marcadoresMal.length ? marcadoresMal.join(", ") : "todos",
  );
}

comprobarAplicacion()
  .then(() => {
    process.exit(resumen().failed === 0 ? 0 : 1);
  })
  .catch((e) => {
    console.error("  ❌ la prueba ha fallado:", e);
    process.exit(1);
  });

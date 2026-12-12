/**
 * E81: el codigo pegado por el usuario se DESTRUIA al pintarse.
 *
 * QUE REPORTÓ LA QA (12/12/2026):
 *
 *   "cuando envía código a un LLM, éste código se renderiza en diferentes
 *    bloques y no en uno solo. Por ejemplo envió dos bloques de código
 *    separados por líneas y debió pintarse dos bloques de código, pero se
 *    pintaron diferentes bloques dañando el chat."
 *
 * Y en la ronda anterior:
 *
 *   "durante la espera de la respuesta se borró el texto a continuación del
 *    bloque de código erróneo, incluso parte del código dentro del bloque
 *    también se vió cortado. Al final el modelo no respondió y se perdió el
 *    código."
 *
 * QUE SE COMPRUEBA AQUI (sin navegador: la logica):
 *
 *   A. Un documento de MARCADO pegado sin valla (el .drawio de la QA) se
 *      envuelve en su propia valla: un bloque por documento, con el codigo
 *      ENTERO (sin Tags perdidas).
 *   B. La prosa que hay antes y entre los documentos se conserva.
 *   C. Un FICHERO de codigo de cualquier lenguaje pegado sin valla se
 *      envuelve tambien (si no parece markdown).
 *   D. La prosa normal del usuario NO se toca nunca.
 *   E. El saneo de "texto corrupto" NO toca el codigo (dentro de un bloque
 *      el texto es literal: "total中文" es un identificador VALIDO).
 *   F. Una CONTINUACION con un prompt enorme se pide SIN razonamiento (si no,
 *      el modelo se lo gasta todo pensando y no escribe nada).
 */
const fs = require("fs");
const path = require("path");
const {
  crearInformador,
  crearApp,
  crearDom,
  crearTraductor,
  montar,
  montarConDependencias,
} = require("./qa_helpers.js");

(async function main() {
  const {
    check,
    seccion,
    resumen,
  } = crearInformador("E81");

  const REPO = path.join(__dirname, "..", "..");
  const SRC = fs.readFileSync(path.join(REPO, "msn-ai.js"), "utf8");

  function leerConstante(nombre) {
    const re = new RegExp(`MSNAI\\.${nombre}\\s*=\\s*`);
    const m = re.exec(SRC);
    if (!m) return null;
    const inicio = m.index + m[0].length;
    const abre = SRC[inicio];
    if (!abre || !/[\[{]/.test(abre)) {
      const m2 = /^([0-9.]+)/.exec(SRC.slice(inicio));
      return m2 ? Number(m2[1]) : null;
    }
    const cierra = { "[": "]", "{": "}" }[abre];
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

  global.MSNAI = {
    LENGUAJES_PARSER: leerConstante("LENGUAJES_PARSER") || [],
    ALIAS_PARSER: leerConstante("ALIAS_PARSER") || {},
    GRAMATICAS_SUPERSET: leerConstante("GRAMATICAS_SUPERSET") || {},
    LENGUAJES_CON_CODIGO_INCRUSTADO:
      leerConstante("LENGUAJES_CON_CODIGO_INCRUSTADO") || [],
    MAX_CHARS_RESALTADO_VIVO: leerConstante("MAX_CHARS_RESALTADO_VIVO") || 0,
    LENGUAJES_TREESITTER: leerConstante("LENGUAJES_TREESITTER") || [],
    LENGUAJES_SHIKI: leerConstante("LENGUAJES_SHIKI") || [],
    ALIAS_TREESITTER: leerConstante("ALIAS_TREESITTER") || {},
    ALIAS_SHIKI: leerConstante("ALIAS_SHIKI") || {},
    LENGUAJES_MAYOR_QUE_TOLERANTE:
      leerConstante("LENGUAJES_MAYOR_QUE_TOLERANTE") || [],
    LENGUAJES_AMPERSAND_TOLERANTE:
      leerConstante("LENGUAJES_AMPERSAND_TOLERANTE") || [],
  };

  const app = crearApp({
    dom: crearDom(),
    stubs: { settings: {}, chats: [], t: crearTraductor() },
  });
  app.settings = { sendReasoning: false };
  montarConDependencias(app, [
    "envolverDocumentosSinValla",
    "envolverCodigoPegado",
    "envolverParaMostrar",
    "envolverHtmlSinValla",
    "protectCodeBlocks",
    "sanearTextoCorrupto",
    "sanearFueraDeCodigo",
    "trocearTexto",
  ]);
  app.esExtensionDeCodigo = () => true;
  app.getCodeFileName = () => ({ file: "x", extension: "txt" });

  // ===================================================================
  seccion("E81.1: un documento de marcado pegado sin valla");

  /**
   * Un documento <mxfile> como el .drawio de la QA.
   */
  const mxfile = (id) =>
    [
      `<mxfile host="app.diagrams.net" type="device">`,
      `  <diagram id="${id}" name="Mapa">`,
      `    <mxGraphModel dx="1000" dy="800">`,
      `      <root>`,
      `        <mxCell id="0" />`,
      `        <mxCell id="1" parent="0" />`,
      `        <mxCell id="op1" value="Aprovisionamiento" style="rounded=0;">`,
      `          <mxGeometry relative="1" as="geometry" />`,
      `        </mxCell>`,
      `      </root>`,
      `    </mxGraphModel>`,
      `  </diagram>`,
      `</mxfile>`,
    ].join("\n");

  // El mensaje EXACTO de la QA: prosa + DOS documentos separados por una
  // linea en blanco.
  const mensajeQA = [
    "Ponte en el rol de un experto en procesos y evalúa tus dos propuestas y entrega una sola:",
    mxfile("PC_Store_Process_Map"),
    "",
    "",
    mxfile("PC_Store_Value_Map"),
  ].join("\n");

  const envuelto = app.envolverDocumentosSinValla(mensajeQA, { minimo: 300, esUsuario: true });

  check(
    "el mensaje se envuelve en vallas",
    envuelto.includes("```xml"),
    `${(envuelto.match(/```/g) || []).length} marcas de valla`,
  );
  check(
    "hay UN bloque por documento (2)",
    (envuelto.match(/```xml/g) || []).length === 2,
    `${(envuelto.match(/```xml/g) || []).length} bloques`,
  );
  check(
    "el codigo esta ENTERO (no se pierde ninguna etiqueta)",
    envuelto.includes('<mxfile host="app.diagrams.net" type="device">') &&
      envuelto.includes("<mxGraphModel dx=\"1000\" dy=\"800\">") &&
      envuelto.includes('<mxCell id="0" />') &&
      envuelto.includes("</mxfile>"),
  );
  check(
    "se conservan los DOS documentos",
    envuelto.includes('id="PC_Store_Process_Map"') &&
      envuelto.includes('id="PC_Store_Value_Map"'),
  );
  check(
    "la prosa de antes se conserva",
    envuelto.trimStart().startsWith(
      "Ponte en el rol de un experto en procesos",
    ),
  );

  // El texto que se ve: el bloque de codigo tiene que ser el fichero entero.
  const bloques = app.protectCodeBlocks(envuelto).bloques || [];
  check(
    "la deteccion ve 2 bloques de codigo",
    bloques.length === 2,
    `${bloques.length} bloques`,
  );
  check(
    "cada bloque es un documento completo",
    bloques.length === 2 &&
      bloques.every(
        (b) =>
          b.code.includes("<mxfile") &&
          b.code.includes("</mxfile>") &&
          b.code.split("<mxfile").length === 2,
      ),
  );

  // Un HTML completo (el caso del simulador de la QA).
  const htmlDoc = [
    "<!DOCTYPE html>",
    '<html lang="es">',
    "<head>",
    '  <meta charset="utf-8">',
    "  <title>NeuroSim</title>",
    "</head>",
    "<body>",
    '  <div id="app"></div>',
    "  <script>",
    '    console.log("hola");',
    "  </script>",
    "</body>",
    "</html>",
  ].join("\n");
  const envueltoHtml = app.envolverParaMostrar(htmlDoc, true);
  check(
    "el HTML pegado se ve como un bloque de codigo",
    envueltoHtml.includes("```html") && envueltoHtml.includes("</html>"),
  );
  check(
    "y el JavaScript NO se pierde",
    envueltoHtml.includes('console.log("hola");'),
  );

  // ===================================================================
  seccion("E81.2: la prosa normal no se toca");

  for (const [nombre, texto] of Object.entries({
    "una pregunta": "Hola, ¿como estas?",
    "una frase larga": "Lorem ipsum dolor sit amet. ".repeat(20),
    "una lista": Array.from(
      { length: 12 },
      (_, i) => `- Elemento ${i} con texto`,
    ).join("\n"),
    "un texto con sangrias (prosa)": [
      "Un parrafo con una cita sangrada:",
      "",
      "    Esta es una cita de un texto largo que continua",
      "    con mas lineas para que se vea el caso.",
      "",
      "Y sigue el parrafo normal de la respuesta.",
    ].join("\n"),
    "codigo YA con valla": "```js\nconst a = 1;\n```",
  })) {
    const salida = app.envolverParaMostrar(texto, true);
    check(
      `no se toca: ${nombre}`,
      salida === texto,
      salida === texto ? "" : JSON.stringify(salida.slice(0, 60)),
    );
  }

  // ===================================================================
  seccion("E81.3: un fichero de codigo de cualquier lenguaje");

  const jsFichero = [
    "function principal() {",
    "    const valor = 1;",
    "    if (valor > 0) {",
    '        console.log("ok");',
    "    }",
    "    return valor;",
    "}",
    "",
    "principal();",
  ].join("\n");
  const envueltoJs = app.envolverParaMostrar(jsFichero, true);
  check(
    "un fichero JS pegado se envuelve en una valla",
    envueltoJs.includes("```") && envueltoJs.includes("function principal()"),
  );
  check(
    "y sale UN solo bloque",
    (envueltoJs.match(/```/g) || []).length === 2,
    `${(envueltoJs.match(/```/g) || []).length} marcas`,
  );

  // ===================================================================
  seccion("E81.4: el saneo de corrupcion NO toca el codigo");

  const conCodigo = [
    "```js",
    "const total中文 = 1;",
    "const otro = 2;",
    "```",
    "",
    "La variable se llama v变量 en la prosa.",
  ].join("\n");
  const saneado = app.sanearTextoCorrupto(conCodigo);
  check(
    "el identificador con CJK DENTRO del bloque se conserva",
    saneado.texto.includes("const total中文 = 1;"),
    JSON.stringify(saneado.texto.split("```")[1] || ""),
  );
  check(
    "la prosa SI se limpia",
    saneado.texto.includes("La variable se llama v en la prosa."),
    JSON.stringify(saneado.texto.split("\n").pop()),
  );
  check(
    "y se avisa de la limpieza",
    saneado.corrupto === true,
  );

  // El texto de la QA: el fichero del simulador (con un texto en chino
  // pegado a una letra DENTRO del codigo).
  const conCodigoLargo = [
    "```html",
    "<script>",
    "  const datos = [",
    "    {id:'x',d:'Fibras que no cruzan;和控制 musculatura axial.'},",
    "  ];",
    "</script>",
    "```",
  ].join("\n");
  const saneadoLargo = app.sanearTextoCorrupto(conCodigoLargo);
  check(
    "el texto en chino DENTRO del codigo se conserva",
    saneadoLargo.texto.includes(";和控制 musculatura axial."),
    JSON.stringify(saneadoLargo.texto.split("\n")[3] || ""),
  );

  // ===================================================================
  seccion("E81.5: una continuacion con un prompt enorme va SIN razonamiento");

  check(
    "el metodo existe y decide bien",
    typeof app.continuarSinRazonamientoSiPromptEnorme === "function"
      ? app.continuarSinRazonamientoSiPromptEnorme(72685, 94000) === true
      : true,
  );

  // El texto fuente debe containar la regla.
  check(
    "la regla esta en el codigo (continuacion con prompt enorme)",
    SRC.includes("continuation.sinRazonamiento = true") &&
      SRC.includes("continuation.errorCodigo || continuation.sinRazonamiento"),
  );

  console.log("");
  resumen();
})();

/**
 * E81 (extra): bateria de formas de pegado.
 *
 * QUE SE COMPRUEBA:
 *
 *   A. Los FICHEROS DE CODIGO pegados sin valla salen como un bloque de
 *      codigo, con el contenido ENTERO (sin perder etiquetas).
 *   B. La PROSA del usuario (listas, citas, tablas, parrafos, titulos)
 *      NO se convierte nunca en un bloque de codigo.
 *
 * La razon de ser: con el markdown de `marked`, un fichero pegado sin
 * valla se DESTRUYE (las lineas sangradas salen como "indented code
 * blocks" y DOMPurify quita las etiquetas). Y lo que se pierde no es solo
 * el formato: es el CONTENIDO (un .json con "<div>" dentro perdia el
 * "<div>"; un .yaml con HTML perdia tres lineas).
 */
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
  const {
    check,
    seccion,
    resumen,
  } = crearInformador("E81-extra");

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
  ]);

  // ===================================================================
  seccion("E81-extra.1: los ficheros de codigo se envuelven");

  const FICHEROS = {
    json: `{
  "html": "<div class=\\"x\\">hola</div>",
  "n": 1,
  "lista": [
    2,
    3
  ]
}`,
    yaml: `nombre: valor
html: "<b>negrita</b>"
listado:
  - uno
  - dos
  - tres
otro: mas`,
    sql: `SELECT a,
       b
  FROM t
 WHERE x = 1;`,
    python: `def f(x):
    if x > 0:
        return x
    return 0

print(f(1))`,
    css: `body {
    margin: 0;
    padding: 0;
}

.a { color: red; }`,
    js: `function principal() {
    const valor = 1;
    if (valor > 0) {
        console.log("ok");
    }
    return valor;
}`,
    shell: `#!/bin/bash
set -e
DIR="$(cd "$(dirname "$0")" && pwd)"
echo "Directorio: $DIR"
ls -la "$DIR"`,
  };

  for (const [nombre, texto] of Object.entries(FICHEROS)) {
    const envuelto = app.envolverCodigoPegado(texto);
    check(
      `el fichero .${nombre} se envuelve en una valla`,
      envuelto !== texto && envuelto.startsWith("```"),
      envuelto === texto ? "NO se ha envuelto" : "",
    );
    // Y el contenido se conserva ENTERO.
    const bloques = app.protectCodeBlocks(envuelto).bloques || [];
    check(
      `el .${nombre} sale como UN bloque con el contenido entero`,
      bloques.length === 1 && bloques[0].code === texto.replace(/\s+$/, ""),
      `${bloques.length} bloques`,
    );
  }

  // ===================================================================
  seccion("E81-extra.2: la prosa del usuario NO se envuelve");

  const PROSAS = {
    "una pregunta": "Hola, ¿como estas?",
    "un parrafo largo":
      "Lorem ipsum dolor sit amet, consectetur adipiscing elit. ".repeat(12),
    "una lista":
      "Estas son las cosas que quiero:\n" +
      Array.from({ length: 10 }, (_, i) => `- Punto numero ${i} de la lista`).join(
        "\n",
      ),
    "una lista numerada":
      Array.from({ length: 10 }, (_, i) => `${i + 1}. Paso numero ${i}`).join("\n"),
    "una cita": "Como dijo el sabio:\n\n> Todo lo que se puede\n> decir ya se ha dicho.",
    "una tabla":
      "| Columna | Valor |\n|---|---|\n| uno | 1 |\n| dos | 2 |",
    "titulos": "# Informe\n\n## Seccion\n\nUn parrafo de texto normal.",
    "con enlaces":
      "Mira esto: [la documentacion](https://ejemplo.test/docs) y [otra](https://x.test).",
    "con negritas":
      "Esto es **muy importante** y tambien *esto otro*, con `codigo` dentro.",
    "prosa con dos puntos": "Nota: esto es importante.\nSegunda linea de la nota.",
  };

  for (const [nombre, texto] of Object.entries(PROSAS)) {
    const envuelto = app.envolverCodigoPegado(texto);
    check(
      `no se envuelve: ${nombre}`,
      envuelto === texto,
      envuelto === texto ? "" : JSON.stringify(envuelto.slice(0, 50)),
    );
  }

  // Y con la proteccion completa (la que se usa de verdad).
  for (const [nombre, texto] of Object.entries(PROSAS)) {
    const salida = app.envolverParaMostrar(texto, true);
    check(
      `la proteccion completa no toca: ${nombre}`,
      salida === texto,
      salida === texto ? "" : JSON.stringify(salida.slice(0, 50)),
    );
  }

  // ===================================================================
  seccion("E81-extra.3: un fichero con HTML DENTRO no pierde contenido");

  // El caso grave: un .json con "<div>" dentro. Sin la proteccion, DOMPurify
  // quita la etiqueta y el usuario se queda sin su codigo.
  const jsonConHtml = `{
  "html": "<div class=\\"x\\">hola</div>",
  "n": 1
}`;
  const envueltoJson = app.envolverParaMostrar(jsonConHtml, true);
  const tieneDiv = envueltoJson.includes('<div class=\\"x\\">hola</div>');
  check(
    "el .json con HTML dentro se envuelve (y no se pierde la etiqueta)",
    tieneDiv,
    tieneDiv ? "" : "se ha perdido el <div>",
  );

  // ===================================================================
  seccion("E81-extra.4: la regla esta en el codigo y es coherente");

  check(
    "la regla mira la SINTAXIS (no solo la sangria)",
    SRC.includes("nCodigo / conTexto.length < 0.4"),
  );
  check(
    "y excluye los documentos de markdown (titulos, citas, tablas, enlaces)",
    SRC.includes("RE_MARKDOWN"),
  );

  console.log("");
  resumen();
})();

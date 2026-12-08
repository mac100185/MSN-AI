/**
 * El analizador de ambito (tools/ambito_js.js) con tree-sitter.
 *
 * QUE COMPRUEBA Y POR QUE:
 *
 *   El revisor de codigo (tools/revisar_codigo.js) comprueba que toda
 *   variable usada dentro de un metodo este declarada. Es la comprobacion
 *   que atrapa el bug de la ronda E69 (`index` en vez de `messageIndex`:
 *   un ReferenceError que abortaba la ronda entera).
 *
 *   La primera version de esa comprobacion usaba expresiones regulares
 *   para limpiar las cadenas y los comentarios. Daba dos falsos positivos
 *   (la `n` de una expresion regular y el `err` de un `.catch((err) => {`),
 *   y un falso positivo en un revisor es lo peor que le puede pasar: deja
 *   de ser creible y nadie lo lee.
 *
 *   Aqui se comprueba que el analizador:
 *     1. NO da falsos positivos en los dos casos que fallaban;
 *     2. SI detecta el bug real (el de la ronda E69);
 *     3. encuentra CERO identificadores sin declarar en el msn-ai.js real
 *        (si aparece alguno, o es un bug de la app o es que el analizador
 *        se ha quedado corto);
 *     4. el codigo que revisa sigue compilando.
 */
"use strict";

const fs = require("fs");
const path = require("path");

const REPO = path.join(__dirname, "..", "..");

let pasadas = 0;
let fallidas = 0;

function check(nombre, cond, detalle = "") {
  if (cond) {
    pasadas++;
    console.log(`  ✅ ${nombre}${detalle ? " — " + detalle : ""}`);
  } else {
    fallidas++;
    console.log(`  ❌ ${nombre}${detalle ? " — " + detalle : ""}`);
  }
}

(async () => {
  console.log("\n=== El analizador de ámbito con tree-sitter (E71) ===\n");

  const {
    crearAnalizador,
    variablesSinDeclarar,
  } = require(path.join(REPO, "tools", "ambito_js.js"));

  const ana = await crearAnalizador();
  check(
    "tree-sitter se carga (runtime + gramática de JavaScript)",
    !!ana,
    ana ? "runtime OK" : "no se pudo cargar",
  );
  if (!ana) {
    console.log("\n❌ Sin tree-sitter no se puede comprobar nada.");
    process.exit(1);
  }

  const sinDeclararEn = (codigo) =>
    variablesSinDeclarar(ana, codigo)
      .map((r) => r.nombre)
      .sort();

  // --- 1. LOS FALSOS POSITIVOS QUE FALLABAN -----------------------------
  check(
    "la 'n' de una expresión regular no parece una variable",
    sinDeclararEn(`class X {
  renderMarkdownSafe(markdown) {
    if (typeof markdown === "string") {
      markdown = markdown.replace(/\\r\\n?/g, "\\n");
    }
    return markdown;
  }
}`).length === 0,
  );

  check(
    "el 'err' de un .catch((err) => {...}) está declarado",
    sinDeclararEn(`class X {
  setupCodeBlockButtons() {
    this.h = (e) => {
      navigator.clipboard.writeText("x").catch((err) => {
        console.error("Error:", err);
      });
    };
  }
}`).length === 0,
  );

  // --- 2. EL BUG REAL DE LA RONDA E69 -----------------------------------
  const e69 = sinDeclararEn(`class X {
  createAndAppendMessageElement(message, messageIndex) {
    const div = document.createElement("div");
    div.dataset.i = index;
    return div;
  }
}`);
  check(
    "el bug de la E69 ('index' por 'messageIndex') SE detecta",
    e69.includes("index"),
    e69.length ? e69.join(", ") : "no se detectó",
  );

  // --- 3. LOS CASOS NORMALES --------------------------------------------
  check(
    "una variable sin declarar de verdad SE detecta",
    sinDeclararEn(`class X {
  f() {
    return noExiste;
  }
}`).includes("noExiste"),
  );

  check(
    "una constante del módulo (fuera de la clase) SÍ está declarada",
    sinDeclararEn(`const MSNAI = {};
class X {
  f() {
    return MSNAI.algo;
  }
}`).length === 0,
  );

  check(
    "una propiedad (m.index) no es una variable",
    sinDeclararEn(`class X {
  f(m) {
    return m.index;
  }
}`).length === 0,
  );

  check(
    "un global del navegador no es un error",
    sinDeclararEn(`class X {
  f() {
    console.log("hola");
  }
}`).length === 0,
  );

  check(
    "una desestructuración declara sus nombres (for...of)",
    sinDeclararEn(`class X {
  f() {
    const porNodo = [[1, 2]];
    for (const [nodo, partes] of porNodo) {
      console.log(nodo, partes);
    }
  }
}`).length === 0,
  );

  check(
    "una desestructuración con llaves declara sus nombres",
    sinDeclararEn(`class X {
  f() {
    const patrones = [{ tam: 1, min: 2 }];
    const { tam, min } = patrones[0];
    console.log(tam, min);
  }
}`).length === 0,
  );

  check(
    "el parámetro de un for (let i) está declarado",
    sinDeclararEn(`class X {
  f() {
    for (let i = 0; i < 10; i++) {
      console.log(i);
    }
  }
}`).length === 0,
  );

  // --- 4. EL FICHERO REAL ------------------------------------------------
  const src = fs.readFileSync(path.join(REPO, "msn-ai.js"), "utf8");
  const reales = variablesSinDeclarar(ana, src);
  check(
    "el msn-ai.js real no tiene identificadores sin declarar",
    reales.length === 0,
    reales.length
      ? reales
          .slice(0, 5)
          .map((r) => `${r.nombre} (línea ${r.linea}, en ${r.metodo || "ambito superior"})`)
          .join(" | ")
      : "0 en 34 000+ líneas",
  );

  // --- 5. EL CODIGO SIGUE COMPILANDO ------------------------------------
  const { execFileSync } = require("child_process");
  let compila = true;
  try {
    execFileSync("node", ["--check", path.join(REPO, "msn-ai.js")], {
      stdio: "ignore",
    });
  } catch {
    compila = false;
  }
  check("el msn-ai.js compila", compila);

  console.log(
    `\nRESULTADO: ${pasadas} pruebas correctas, ${fallidas} fallidas`,
  );
  process.exit(fallidas === 0 ? 0 : 1);
})();

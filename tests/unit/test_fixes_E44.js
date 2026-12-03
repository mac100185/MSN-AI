/**
 * Pruebas de la ronda E44: la presentacion del codigo en el chat.
 *
 * Reportado por QA el 28/11/2026:
 *
 *  1. Un bloque "```markdown" con un ejemplo dentro (que tiene vallas
 *     ```) hacia que marked cerrara el bloque en la valla INTERNA y el
 *     resto de la respuesta se renderizara como parrafo: **la
 *     presentacion del resto del chat se destruia**.
 *  2. El resaltado de sintaxis no funcionaba: marked v12 IGNORA
 *     setOptions({ highlight }), asi que nunca se aplicaba.
 *  3. El <code> no ocupaba el ancho del bloque (se quedaba pegado a la
 *     izquierda con un hueco vacio a la derecha).
 *  4. Un bloque con muchas lineas crecia sin limite y empujaba el resto
 *     del chat.
 *  5. El nombre del fichero descargado era un numero ("code_1735.html"),
 *     no el que dice el modelo ("Guardalo como index.html").
 *  6. Al continuar una respuesta cortada POR DENTRO de un bloque de codigo,
 *     el markdown salia mal formado: el modelo no cerraba la valla y todo lo
 *     que venia despues se quedaba dentro del bloque.
 */
const fs = require("fs");
const path = require("path");

const REPO = path.join(__dirname, "..", "..");
const read = (p) => fs.readFileSync(path.join(REPO, p), "utf8");
const src = read("msn-ai.js");
const css = read("styles.css");

let passed = 0,
  failed = 0;
function check(name, cond, detail = "") {
  if (cond) {
    passed++;
    console.log(`  ✅ ${name}${detail ? ` — ${detail}` : ""}`);
  } else {
    failed++;
    console.log(`  ❌ ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

/** Extrae un metodo de MSNAI.prototype (con o sin async). */
function extraer(nombre) {
  let i = src.indexOf(`MSNAI.prototype.${nombre} = function`);
  const idxAsync = src.indexOf(`MSNAI.prototype.${nombre} = async function`);
  if (i === -1) i = idxAsync;
  if (i === -1) return null;
  const ini = src.indexOf("{", i);
  let depth = 0,
    fin = ini;
  for (; fin < src.length; fin++) {
    if (src[fin] === "{") depth++;
    else if (src[fin] === "}") {
      depth--;
      if (depth === 0) break;
    }
  }
  const s = src.slice(i, fin + 1);
  return new Function(
    s.replace(
      /^MSNAI\.prototype\.([A-Za-z0-9_]+) = (async )?function/,
      "return $2function $1",
    ),
  )();
}

/** Extrae un metodo DECLARADO dentro de la clase. */
function extraerDeClase(nombre) {
  const re = new RegExp(`\\n  ${nombre}\\s*\\(([^)]*)\\)\\s*\\{`);
  const m = re.exec(src);
  if (!m) return null;
  const ini = src.indexOf("{", m.index);
  let depth = 0,
    fin = ini;
  for (; fin < src.length; fin++) {
    if (src[fin] === "{") depth++;
    else if (src[fin] === "}") {
      depth--;
      if (depth === 0) break;
    }
  }
  const cuerpo = src.slice(ini + 1, fin);
  return new Function(`return function ${nombre}(${m[1]}) {${cuerpo}}`)();
}

// ===================================================================
console.log("\n=== E44.1: los bloques de codigo se protegen antes de marked ===\n");
// ===================================================================
{
  const proteger = extraer("protectCodeBlocks");
  check("existe protectCodeBlocks", !!proteger);

  if (proteger) {
    const lang = extraer("getBlockLanguage");
    const nombreFichero = extraerDeClase("getCodeFileName");
    const app = {
      protectCodeBlocks: proteger,
      getBlockLanguage: lang,
      getCodeFileName: nombreFichero,
      asignarNombresFichero: extraer("asignarNombresFichero"),
      asignarNombresPorDefecto: extraer("asignarNombresPorDefecto"),
      getCodeExtensions: extraer("getCodeExtensions"),
      esExtensionDeCodigo: extraer("esExtensionDeCodigo"),
      getCalificadorSeccion: extraer("getCalificadorSeccion"),
      insertarCalificador: extraer("insertarCalificador"),
      sufijarNombre: extraer("sufijarNombre"),
      unirNombreFichero: extraer("unirNombreFichero"),
      getLineaEn: extraer("getLineaEn"),
      quitarSangria: extraer("quitarSangria"),
    };

    // 1) El caso del usuario: un bloque "```markdown" con un ejemplo
    // dentro (que tiene vallas).
    const md = [
      "Guardalo como `index.html`.",
      "",
      "```markdown",
      "# Titulo de ejemplo",
      "",
      "Un bloque de ejemplo:",
      "",
      "```js",
      "console.log(1);",
      "```",
      "",
      "Fin del ejemplo.",
      "```",
      "",
      "TEXTO FINAL.",
      "",
      "```sql",
      "SELECT 1;",
      "```",
      "",
      "Y OTRO PARRAFO.",
    ].join("\n");

    const r = app.protectCodeBlocks(md);
    check(
      "el markdown con un ejemplo dentro se extrae como UN bloque",
      r.bloques.length === 2,
      `${r.bloques.length} bloques`,
    );
    check(
      "el ejemplo con vallas internas se conserva entero",
      r.bloques[0].code.includes("```js") &&
        r.bloques[0].code.includes("console.log(1);") &&
        r.bloques[0].code.includes("Fin del ejemplo."),
    );
    check(
      "y el segundo bloque es el de SQL",
      r.bloques[1].lang === "sql" && r.bloques[1].code.includes("SELECT 1;"),
    );
    check(
      "el texto final sigue en el markdown (no se lo come el bloque)",
      r.markdown.includes("TEXTO FINAL.") && r.markdown.includes("Y OTRO PARRAFO."),
    );
    check(
      "las vallas de apertura NO quedan en el markdown protegido",
      !/^```/m.test(r.markdown),
      JSON.stringify(r.markdown.slice(0, 80)),
    );

    // 2) Varios bloques normales: no se fusionan.
    const dos = app.protectCodeBlocks("```js\na\n```\n\n```py\nb\n```");
    check(
      "dos bloques de codigo normales se extraen aparte",
      dos.bloques.length === 2 &&
        dos.bloques[0].lang === "js" &&
        dos.bloques[1].lang === "py",
      dos.bloques.map((b) => b.lang).join(","),
    );

    // 3) El nombre que dice el modelo.
    const conNombre = app.protectCodeBlocks(
      [
        "Guardalo como `app.js`.",
        "",
        "```js",
        "console.log(1);",
        "```",
      ].join("\n"),
    );
    check(
      "el nombre del fichero lo decide el modelo",
      conNombre.bloques[0].nombre === "app.js",
      String(conNombre.bloques[0].nombre),
    );

    const sinNombres = app.protectCodeBlocks("```js\nconsole.log(1)\n```");
    check(
      "si el modelo no dice ningun nombre, se usa el del lenguaje",
      sinNombres.bloques[0].nombre === "script.js",
      String(sinNombres.bloques[0].nombre),
    );

    // 3b) E44: NO se roba un nombre de otra extension.
    const r2 = app.protectCodeBlocks(
      [
        "Guardalo como `index.html`.",
        "",
        "```markdown",
        "# Titulo",
        "```",
      ].join("\n"),
    );
    check(
      "un bloque NO toma el nombre de un fichero de otra extension",
      r2.bloques[0].nombre !== "index.html",
      String(r2.bloques[0].nombre),
    );

    // 3c) E44: los nombres repetidos se distinguen con la seccion.
    const r3 = app.protectCodeBlocks(
      [
        "### 2.1 MySQL",
        "",
        "```sql",
        "CREATE DATABASE a;",
        "```",
        "",
        "### 2.2 Microsoft SQL Server",
        "",
        "```sql",
        "CREATE DATABASE b;",
        "```",
      ].join("\n"),
    );
    check(
      "dos bloques con el mismo nombre se distinguen por la seccion",
      r3.bloques[0].nombre !== r3.bloques[1].nombre &&
        r3.bloques[0].nombre.includes("mysql") &&
        r3.bloques[1].nombre.includes("sql-server"),
      `${r3.bloques[0].nombre} / ${r3.bloques[1].nombre}`,
    );

    // 3d) E44: el nombre que menciona el modelo tiene prioridad.
    const r4 = app.protectCodeBlocks(
      [
        "**Archivo:** `culebrita.cpp`",
        "",
        "```cpp",
        "int main(){}",
        "```",
      ].join("\n"),
    );
    check(
      "el nombre que dice el modelo tiene prioridad sobre el de por defecto",
      r4.bloques[0].nombre === "culebrita.cpp",
      String(r4.bloques[0].nombre),
    );

    // 3e) E44: un nombre dentro del bloque no es un fichero del documento.
    const r5 = app.protectCodeBlocks(
      [
        "```cpp",
        "#include <unistd.h>",
        "```",
      ].join("\n"),
    );
    check(
      "un '#include <unistd.h>' NO es el nombre del fichero",
      r5.bloques[0].nombre !== "unistd.h",
      String(r5.bloques[0].nombre),
    );
  }

  check(
    "el pipeline protege los bloques ANTES de marked",
    /protectCodeBlocks/.test(src) && /marked\.parse\(/.test(src),
  );
  check(
    "y los restaura despues (sustituyendo el parrafo entero)",
    /restoreCodeBlocks/.test(src) &&
      /<p>\\\\s\*\$\{bloque\.token/.test(src),
  );
  // E56: el ORDEN del saneado cambio (ahora se sanea la prosa y los bloques
  // se insertan despues, porque su contenido ya va escapado y recorrerlos
  // enteros costaba 44 ms por frame). Lo que importa es que los bloques
  // NO se pierdan: se comprueba el resultado, no el como.
  check(
    "los bloques se restauran DESPUES del saneado (el codigo ya va escapado)",
    /DOMPurify\.sanitize\(rawHtml/.test(src) &&
      /restoreCodeBlocks\(\s*htmlConMatematicas/.test(src),
  );
  check(
    "y el contenido del bloque se escapa antes de insertarlo",
    /escapeHtml/.test(src),
  );
}

// ===================================================================
console.log("\n=== E44.2: el resaltado de sintaxis ===\n");
// ===================================================================
{
  const render = extraer("renderCodeBlock");
  check("existe renderCodeBlock", !!render);

  if (render) {
    check(
      "usa hljs (marked v12 ignora setOptions({highlight}))",
      /hljs\.highlight\(/.test(src),
    );
    check(
      "y con ignoreIllegals (como Open WebUI)",
      /ignoreIllegals:\s*true/.test(src),
    );
    check(
      "si hljs no conoce el lenguaje, el codigo se queda plano",
      /hljs\.getLanguage\(lang\)/.test(src),
    );
  }

  check(
    "el tema de hljs se carga (E58: lo pone la app, desde vendor/)",
    // E47: la ruta que funciona es "build/styles/github.min.css". La que
    // habia ("build/highlight.min.css") no existe en el CDN y devolvia 404
    // (el navegador lo enseaba en la consola).
    // E58: el tema ya no lo carga el HTML con un <link> al CDN: lo pone la
    // app al arrancar, desde la carpeta "vendor/" del proyecto (o del CDN si
    // no esta), para que el resaltado tambien funcione sin internet.
    /styles\/github\.min\.css/.test(read("msn-ai.js")) &&
      !/build\/highlight\.min\.css/.test(read("msn-ai.js")),
  );
  check(
    "y no se pide la variante que no existe",
    !/build\/highlight\.min\.css/.test(read("msn-ai.html")) &&
      !/build\/highlight\.min\.css/.test(read("msn-ai.js")),
  );
  check(
    "y hay un CSS de respaldo por si el CDN no esta",
    /\.hljs-keyword/.test(css) && /\.hljs-string/.test(css),
  );
}

// ===================================================================
console.log("\n=== E44.3: el bloque ocupa el ancho y tiene altura maxima ===\n");
// ===================================================================
{
  check(
    "el <code> es un bloque (no en linea: dejaba un hueco a la derecha)",
    /\.message-content pre code \{[^}]*display:\s*block/s.test(css),
  );
  check(
    "y ocupa como minimo todo el ancho del bloque",
    /\.message-content pre code \{[^}]*min-width:\s*100%/s.test(css),
  );
  check(
    "el bloque tiene una altura maxima (no empuja el resto del chat)",
    /\.message-content pre \{[^}]*max-height:\s*\d+px/s.test(css),
  );
  check(
    "y se puede desplazar en vertical",
    /\.message-content pre \{[^}]*overflow-y:\s*auto/s.test(css),
  );
  check(
    "y en horizontal (las lineas largas no se cortan)",
    /\.message-content pre \{[^}]*overflow-x:\s*auto/s.test(css),
  );
}

// ===================================================================
console.log("\n=== E44.4: el nombre del fichero descargado ===\n");
// ===================================================================
{
  check(
    "el boton de descarga usa el nombre que dice el modelo",
    /const delModelo = bloques\[index\] && bloques\[index\]\.nombre/.test(src),
  );
  check(
    "y no un numero (code_<timestamp>)",
    !/a\.download = `code_\$\{Date\.now\(\)\}/.test(src),
  );
  check(
    "el boton 'Descargar todo' tambien lo respeta",
    /construirArchivoCodigo/.test(src) &&
      /nombreHtml\s*\?\s*nombreHtml\.slice/.test(src),
  );
}

console.log("\n=== E44.5: al continuar, el modelo sabe que el bloque sigue abierto ===\n");
// ===================================================================
{
  const prefill = extraer("buildContinuationPrefill");
  const analizar = extraer("analizarVallas");
  const normalizar = extraer("normalizarVallasCodigo");
  const idioma = extraer("getBlockLanguage");
  check("existe buildContinuationPrefill", !!prefill);
  check("existe analizarVallas", !!analizar);

  if (prefill && analizar) {
    const app = {
      buildContinuationPrefill: prefill,
      analizarVallas: analizar,
      normalizarVallasCodigo: normalizar,
      getBlockLanguage: idioma,
    };

    // El caso de QA: respuesta CORTA (cabe entera en el prefill) cortada
    // por dentro de un bloque de codigo. Antes openFence salia SIEMPRE a
    // null en este camino, asi que la app nunca le decia al modelo que el
    // bloque seguia abierto: el modelo no cerraba la valla y todo lo que
    // venia despues se quedaba dentro del bloque de codigo.
    const corta = app.buildContinuationPrefill.call(
      app,
      "## 7\n\n```css\n.badge {\n  color: #335;",
      14000,
    );
    check(
      "una respuesta corta cortada dentro de un bloque AVISA del bloque abierto",
      corta.openFence === "css",
      `openFence=${JSON.stringify(corta.openFence)}`,
    );

    const cerrada = app.buildContinuationPrefill.call(
      app,
      "## 7\n\n```css\n.badge{}\n```\n\nTexto.",
      14000,
    );
    check(
      "una respuesta con el bloque CERRADO no avisa de nada",
      cerrada.openFence === null,
      `openFence=${JSON.stringify(cerrada.openFence)}`,
    );

    const sinBloque = app.buildContinuationPrefill.call(
      app,
      "## 7\n\nTexto normal.",
      14000,
    );
    check(
      "una respuesta sin bloques no avisa de nada",
      sinBloque.openFence === null,
      `openFence=${JSON.stringify(sinBloque.openFence)}`,
    );

    // Una valla de CUATRO backticks (el modelo envuelve un documento de
    // markdown) es un caso aparte: con un conteo ingenuo de "```" se
    // cuenta como una valla, no como dos.
    const cuatro = app.buildContinuationPrefill.call(
      app,
      "````markdown\n# Manual\n\n```text\nproyecto/\n```\n",
      14000,
    );
    check(
      "una valla de 4 backticks se detecta como bloque abierto",
      cuatro.openFence === "markdown" && cuatro.fenceLength === 4,
      `openFence=${JSON.stringify(cuatro.openFence)} largo=${cuatro.fenceLength}`,
    );

    const cuatroCerrada = app.analizarVallas.call(
      app,
      "````markdown\n# Manual\n````\n\nTexto.",
    );
    check(
      "y una valla de 4 backticks cerrada NO esta abierta",
      cuatroCerrada.abierta === false,
      JSON.stringify(cuatroCerrada),
    );

    // El estado se lleva como lo hace CommonMark: una valla de 3 no cierra
    // un bloque abierto con 4.
    const mezcladas = app.analizarVallas.call(
      app,
      "````markdown\n```text\nx\n```\n",
    );
    check(
      "una valla de 3 no cierra un bloque abierto con 4",
      mezcladas.abierta === true && mezcladas.largo === 4,
      JSON.stringify(mezcladas),
    );
  }

  check(
    "la instruccion de continuacion avisa del bloque abierto",
    /continue_instruction_open_fence/.test(src),
  );
}

// ===================================================================
console.log("\n=== E44.6: las vallas se cuentan por su longitud ===\n");
// ===================================================================
{
  const normalizar = extraerDeClase("normalizarVallasCodigo");
  const etiqueta = extraerDeClase("getLanguageLabel");
  check("existe normalizarVallasCodigo", !!normalizar);

  if (normalizar) {
    // Una valla de CUATRO backticks (el modelo envuelve un documento de
    // markdown con ellas) es un caso aparte: antes se partia en "```" +
    // "`markdown" y el bloque entero se rompia.
    const cuatro = normalizar.call(
      null,
      "````markdown\n# Manual\n```text\nx\n```\n````\n",
    );
    check(
      "una valla de 4 backticks NO se parte",
      cuatro.includes("````markdown") && cuatro.includes("````"),
      JSON.stringify(cuatro.split("\n")[0]),
    );

    const tres = normalizar.call(null, "```js\nconst a = 1;\n```\n");
    check(
      "una valla normal no se toca",
      tres === "```js\nconst a = 1;\n```\n",
      JSON.stringify(tres),
    );
  }

  check("existe getLanguageLabel", !!etiqueta);
  if (etiqueta) {
    check(
      "el lenguaje se muestra con su nombre (como Zed), no con su abreviatura",
      etiqueta.call(null, "js") === "JavaScript" &&
        etiqueta.call(null, "csharp") === "C#" &&
        etiqueta.call(null, "py") === "Python",
      `${etiqueta.call(null, "js")} / ${etiqueta.call(null, "csharp")}`,
    );
  }

  check(
    "los lenguajes que faltaban tienen ya su extension de fichero",
    /powershell:\s*\{\s*file:\s*"script",\s*extension:\s*"ps1"/.test(src) &&
      /swift:\s*\{\s*file:\s*"main",\s*extension:\s*"swift"/.test(src),
  );
}

console.log(`\nRESULTADO: ${passed} pruebas correctas, ${failed} fallidas`);
process.exit(failed === 0 ? 0 : 1);

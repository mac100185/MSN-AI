/**
 * Pruebas de la ronda E47: la consola sin errores de carga, el buscador que
 * encuentra la palabra, la costura de la continuacion que no rompe el codigo
 * y el nombre de descarga que no se repite.
 *
 * Reportado por QA el 28/11/2026:
 *
 *  1. "En los mensajes de la consola del browser se presentan mensajes de
 *     carga fallida de archivos .js o similares." (los 404 del CDN al pedir
 *     un lenguaje que highlight.js no tiene, y la ruta CSS que no existe)
 *  2. "El boton de buscar en el chat actual no funciona correctamente,
 *     resalta la primer letra de la palabra buscada pero luego elimina el
 *     resaltado y no se localiza la palabra buscada."
 *  3. Al revisar las conversaciones de la sala de expertos: la continuacion
 *     parte el codigo que genera el modelo ("mov $" + "60, %rax" quedaba
 *     "mov $\n60, %rax") y se come la sangria de las lineas siguientes.
 *  4. Las descargas se llamaban todas igual y el sistema ponia
 *     "index (1).html", "index (2).html"...
 */
const fs = require("fs");
const path = require("path");

const REPO = path.join(__dirname, "..", "..");
const read = (p) => fs.readFileSync(path.join(REPO, p), "utf8");
const src = read("msn-ai.js");
const html = read("msn-ai.html");
const js = read("msn-ai.js");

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
  // OJO: en new Function el CUERPO es el ULTIMO argumento: los anteriores
  // son los nombres de los parametros.
  //
  // Los metodos usan las constantes de MSNAI y el objeto hljs global: se les
  // dan los de mentira para poder probarlos fuera del navegador.
  const MSNAI_FAKE = {
    LENGUAJES_HIGHLIGHT: extraerConstante("LENGUAJES_HIGHLIGHT") || [],
    ALIAS_LENGUAJE: extraerConstante("ALIAS_LENGUAJE") || {},
  };
  const HLJS_FAKE = {
    getLanguage: () => undefined,
    listLanguages: () => [],
    highlight: (code) => ({ value: code }),
  };
  const crear = new Function(
    "MSNAI",
    "hljs",
    s.replace(
      /^MSNAI\.prototype\.([A-Za-z0-9_]+) = (async )?function/,
      "return $2function $1",
    ),
  );
  const fn = crear(MSNAI_FAKE, HLJS_FAKE);
  return function (...args) {
    return fn.call(this, ...args);
  };
}

/**
 * Objeto con los metodos de MSNAI que se usan entre si (la costura llama
 * al detector de reinicio, por ejemplo).
 */
function crearApp() {
  const app = {};
  for (const nombre of [
    "detectarReinicioRespuesta",
    "normalizarParaComparar",
    "stripModelPrefix",
    "sanearTextoCorrupto",
    "recortarRepeticionDegenerada",
    "appendWithOverlap",
    "normalizarLenguajeHljs",
  ]) {
    const m = extraer(nombre);
    if (m) app[nombre] = m;
  }
  return app;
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

/** Lee una constante estatica de MSNAI (array u objeto). */
function extraerConstante(nombre) {
  const i = src.indexOf(`MSNAI.${nombre} =`);
  if (i === -1) return null;
  const abre = src.indexOf("[", i);
  const abreObj = src.indexOf("{", i);
  let ini = -1;
  let cierre = "]";
  if (abre !== -1 && (abreObj === -1 || abre < abreObj)) {
    ini = abre;
  } else if (abreObj !== -1) {
    ini = abreObj;
    cierre = "}";
  }
  if (ini === -1) return null;
  let depth = 0,
    fin = ini;
  for (; fin < src.length; fin++) {
    if (src[fin] === "[" || src[fin] === "{") depth++;
    else if (src[fin] === "]" || src[fin] === "}") {
      depth--;
      if (depth === 0) break;
    }
  }
  // eslint-disable-next-line no-new-func
  return new Function(`return ${src.slice(ini, fin + 1)}`)();
}

// ===================================================================
console.log("\n=== E47.1: la consola del navegador no muestra errores de carga ===\n");
// ===================================================================
{
  const urls = [...html.matchAll(/https:\/\/cdn\.jsdelivr\.net[^"']+/g)].map(
    (m) => m[0],
  );
  check(
    "no hay ninguna URL del CDN repetida",
    new Set(urls).size === urls.length,
    `${urls.length} URLs, ${new Set(urls).size} distintas`,
  );
  check(
    'la ruta rota ("build/highlight.min.css") ya no esta',
    !/build\/highlight\.min\.css/.test(html),
  );
  // E58: el tema ya no lo carga el HTML con un <link>: lo pone la app
  // (desde la carpeta "vendor/" del proyecto, o del CDN si no esta), para
  // que el resaltado tambien funcione sin internet.
  check(
    "el tema de highlight.js se carga con la ruta que existe",
    /styles\/github\.min\.css/.test(js) &&
      !/build\/styles\/github\.min\.css/.test(js),
  );
  check(
    "el tema se carga UNA sola vez (tiene id y se comprueba antes)",
    /getElementById\("vendor-tema-hljs"\)/.test(js),
  );
  check(
    "y el HTML ya no lo carga (no hay ningun <link> al CDN)",
    !/<link[^>]+href="https:\/\/cdn\.jsdelivr\.net[^"]*highlight[^"]*"/.test(
      html,
    ),
  );

  const lista = extraerConstante("LENGUAJES_HIGHLIGHT");
  check("existe la lista de lenguajes de highlight.js", !!lista);
  check(
    "la lista tiene los lenguajes habituales",
    !!lista &&
      ["javascript", "typescript", "python", "powershell", "dockerfile"].every(
        (l) => lista.includes(l),
      ),
    lista ? `${lista.length} lenguajes` : "",
  );
  check(
    "la lista NO tiene los lenguajes que no existen (no habra 404)",
    !!lista &&
      !["cobol", "rpg", "abap", "pascal", "asm", "objective-c", "mermaid"].some(
        (l) => lista.includes(l),
      ),
  );

  const alias = extraerConstante("ALIAS_LENGUAJE");
  check("existe la tabla de alias", !!alias);
  check(
    'los alias del modelo se traducen ("ps1" -> "powershell")',
    !!alias && alias.ps1 === "powershell" && alias.sh === "bash",
  );

  const appL = crearApp();
  const normalizar = appL.normalizarLenguajeHljs;
  check("existe normalizarLenguajeHljs", !!normalizar);
  if (normalizar) {
    check(
      '"js" se traduce a "javascript"',
      normalizar.call(appL, "js") === "javascript",
      normalizar.call(appL, "js"),
    );
    check(
      '"yml" se traduce a "yaml"',
      normalizar.call(appL, "yml") === "yaml",
      normalizar.call(appL, "yml"),
    );
    check(
      "un lenguaje que no existe NO se pide al CDN (devuelve algo de la lista o vacio)",
      (() => {
        const r = normalizar.call(appL, "cobol");
        return r === "" || lista.includes(r);
      })(),
      JSON.stringify(normalizar.call(appL, "cobol")),
    );
    check(
      "el nombre del modelo se quita antes de comparar",
      normalizar.call(appL, "language-cs") === "csharp",
      normalizar.call(appL, "language-cs"),
    );
  }

  check(
    "el resaltado usa el lenguaje normalizado (no el que escribio el modelo)",
    /const langHljs = this\.normalizarLenguajeHljs\(lang\)/.test(src) &&
      /language: langHljs/.test(src),
  );
  check(
    "la carga bajo demanda usa el lenguaje normalizado",
    /cargarLenguajeExtra = function \(lang\) \{\s*const l = this\.normalizarLenguajeHljs\(lang\)/.test(
      src,
    ),
  );
}

// ===================================================================
console.log("\n=== E47.2: el buscador encuentra la palabra ===\n");
// ===================================================================
{
  check(
    "al limpiar el resaltado se fusionan los nodos de texto (el texto no se parte)",
    /\.normalize\(\)/.test(src) &&
      /E47: se fusionan los nodos de texto contiguos/.test(src),
  );
  check(
    "la busqueda se hace sobre el texto CONTINUO (no nodo por nodo)",
    /E47: se construye el TEXTO CONTINUO del chat/.test(src) &&
      /posiciones\.push\(\{/.test(src),
  );
  check(
    "una coincidencia repartida en varios nodos conserva el grupo",
    /data-search-group/.test(src) && /this\.searchGroups = grupos/.test(src),
  );
  check(
    "la navegacion usa los grupos (no las marcas sueltas)",
    /const grupos = this\.searchGroups \|\| \[\]/.test(src) &&
      /markCurrentSearchGroup/.test(src),
  );
  check(
    "el contador cuenta grupos, no marcas",
    /this\.updateSearchCounter\(this\.searchGroups\.length, 1\)/.test(src),
  );
  const bloqueBuscador = src.slice(
    src.indexOf("highlightSearchResults(term) {"),
    src.indexOf("clearSearchResults() {"),
  );
  check(
    "el texto de los BOTONES no se resalta (era el bug del E45)",
    /\.code-block-btn/.test(bloqueBuscador) && bloqueBuscador.length > 500,
    `${bloqueBuscador.length} caracteres`,
  );
  check(
    "pero el codigo de los bloques SI se busca (el usuario busca ahi tambien)",
    !/closest\("script, style, pre, code"\)/.test(bloqueBuscador),
  );
}

// ===================================================================
console.log("\n=== E47.3: la continuacion NO rompe el codigo del modelo ===\n");
// ===================================================================
{
  const app = crearApp();
  const pegar = app.appendWithOverlap;
  check("existe appendWithOverlap", !!pegar);
  if (pegar) {

    // Caso real medido el 28/11/2026: el modelo se corta EN MEDIO de un
    // token y la app metia un salto de linea que lo partia en dos.
    const asm = pegar.call(
      app,
      "    syscall\n\n    mov $",
      "60, %rax\n    xor %rdi, %rdi\n",
    );
    check(
      "un token cortado a mitad NO se parte con un salto de linea",
      asm.includes("mov $60, %rax") && !asm.includes("mov $\n60"),
      JSON.stringify(asm.slice(-40)),
    );

    // Caso real: el modelo repite el atributo y la app se come la sangria.
    const htmlCaso = pegar.call(
      app,
      '          <div class',
      '                class="bar"\n                style="--width: 100%;"\n',
    );
    check(
      'la palabra repetida se quita y el atributo queda entero ("<div class=\\"bar\\"")',
      htmlCaso.includes('<div class="bar"') &&
        !htmlCaso.includes("class                class") &&
        !/class\s*\n\s*class=/.test(htmlCaso),
      JSON.stringify(htmlCaso.slice(0, 90)),
    );
    check(
      "la sangria de la linea siguiente se conserva",
      /\n {16}style=/.test(htmlCaso),
      JSON.stringify(htmlCaso.slice(0, 120)),
    );

    const repetido = pegar.call(app, "linea uno\nlinea dos\n", "linea dos\nlinea tres\n");
    check(
      "la linea repetida no se duplica",
      (repetido.match(/linea dos/g) || []).length === 1,
      JSON.stringify(repetido),
    );
  }

  check(
    "el prefijo del modelo NO se limpia con .trim() (la sangria se conserva)",
    !/MSNAI\.prototype\.stripModelPrefix = function \(content, model\) \{[\s\S]{0,3000}?return out\.trim\(\);/.test(
      src,
    ) &&
      /E47: NO se hace \.trim\(\) de TODO el texto/.test(src),
  );
  check(
    "el saneado de corrupcion tampoco se come la sangria inicial",
    !/out = out\.trim\(\);/.test(src) && /E47: el \.trim\(\) completo se comia la SANGRA/.test(src),
  );
}

// ===================================================================
console.log("\n=== E47.4: la corrupcion en medio NO marca la respuesta como incompleta ===\n");
// ===================================================================
{
  const appC = crearApp();
  const sanear = appC.sanearTextoCorrupto;
  check("existe sanearTextoCorrupto", !!sanear);
  if (sanear) {

    // Caso real: 5 caracteres CJK pegados a una palabra, en medio de una
    // respuesta TERMINADA.
    const medio = sanear.call(
      appC,
      "Las citas anidadas se crean con m\u00e1s s\u00edmbolos\u66f4\u591a `>`: " +
        "x".repeat(400),
    );
    check(
      "la corrupcion en medio se limpia",
      medio.corrupto === true && !medio.texto.includes("\u66f4\u591a"),
      medio.detalles.join(", "),
    );
    check(
      "pero NO se marca como respuesta cortada (estaba terminada)",
      medio.corruptoEnCola === false,
      `corruptoEnCola=${medio.corruptoEnCola}`,
    );

    const cola = sanear.call(
      appC,
      "una respuesta que se corta con basura al final\u66f4\u591a",
    );
    check(
      "la corrupcion en la COLA si se marca (la respuesta se corto ahi)",
      cola.corrupto === true && cola.corruptoEnCola === true,
      `corrupto=${cola.corrupto} corruptoEnCola=${cola.corruptoEnCola}`,
    );

    // Caso E41: el modelo REESCRIBE la respuesta desde el principio (la
    // respuesta se repite). Ahi si esta incompleta, aunque la basura este
    // en medio.
    const repetida = sanear.call(
      appC,
      "El arte barroco se desarrollo aproximadamente entre 1600 y 1750. " +
        "Se caracterizo por el dramatismo y la expresividad.\n\n" +
        "Busco grandeza y\u5e02\u573a\u4ef7 spectator impact, y una gran " +
        "capacidad para emotionally\uff0c\u79fb\u52a8 and motion.\n\n" +
        "El arte barroco se desarrollo aproximadamente entre 1600 y 1750, " +
        "especialmente en Italia.",
    );
    check(
      "una respuesta que se REESCRIBE (se repite) si se marca como incompleta",
      repetida.corrupto === true &&
        repetida.corruptoEnCola === true &&
        repetida.detalles.indexOf("respuesta repetida") !== -1,
      repetida.detalles.join(", "),
    );
  }

  check(
    "la sala solo marca la respuesta incompleta si la corrupcion estaba en la cola",
    /if \(corrupta && saneado\.corruptoEnCola\)/.test(src),
  );
  check(
    "el streaming tambien",
    /if \(destino && saneado\.corruptoEnCola\)/.test(src),
  );
}

// ===================================================================
console.log("\n=== E47.5: las descargas no se llaman igual ===\n");
// ===================================================================
{
  const unico = extraer("nombreDescargaUnico");
  check("existe nombreDescargaUnico", !!unico);
  if (unico) {
    const app = { nombresDescargados: {} };
    const a = unico.call(app, "index", "html");
    const b = unico.call(app, "index", "html");
    const c = unico.call(app, "index", "html");
    const d = unico.call(app, "styles", "css");
    check("el primero conserva el nombre", a === "index.html", a);
    check("el segundo lleva un sufijo (no hay 'index (1).html')", b === "index-2.html", b);
    check("el tercero tambien", c === "index-3.html", c);
    check("un nombre distinto no se toca", d === "styles.css", d);
  }
  check(
    "la descarga usa el nombre unico",
    /a\.download = this\.nombreDescargaUnico\(nombre, ext\)/.test(src),
  );
}

// ===================================================================
console.log("\n=== E47.6: las vallas de codigo no se parten ===\n");
// ===================================================================
{
  const normalizar = extraerDeClase("normalizarVallasCodigo");
  check("existe normalizarVallasCodigo", !!normalizar);
  if (normalizar) {
    const conInfo = normalizar.call(
      null,
      '```python title="Ejemplo.py"\nprint("Hola")\n```\n',
    );
    check(
      'el info string de la apertura NO se parte ("```python title=...")',
      conInfo.includes('```python title="Ejemplo.py"'),
      JSON.stringify(conInfo.split("\n")[0]),
    );
    check(
      "y no aparece una linea suelta con el texto",
      !conInfo.split("\n")[1].startsWith('python title='),
      JSON.stringify(conInfo.split("\n").slice(0, 2)),
    );
  }
}

console.log(`\nRESULTADO: ${passed} pruebas correctas, ${failed} fallidas`);
process.exit(failed === 0 ? 0 : 1);

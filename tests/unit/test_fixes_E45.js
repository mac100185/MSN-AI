/**
 * Pruebas de la ronda E45: el buscador del chat actual y la presentacion de
 * los ejemplos de codigo.
 *
 * Reportado por QA el 28/11/2026:
 *
 *  1. En la sala de expertos cloud, las RESPUESTAS de los participantes
 *     aparecian dentro de los titulos de los botones "Copiar", "Descargar" y
 *     "Descargar todo".
 *  2. El boton de buscar en el chat actual no resaltaba la palabra buscada
 *     (aunque existia en el chat) y no habia forma de pasar de una
 *     coincidencia a la siguiente (como el Ctrl+F de un navegador).
 *  3. Al pedir ejemplos en muchos lenguajes de programacion, los ejemplos no
 *     se presentaban bien en markdown y algunos acababan acumulados en un
 *     solo bloque (con el resaltado del primer lenguaje).
 */
const fs = require("fs");
const path = require("path");

const REPO = path.join(__dirname, "..", "..");
const read = (p) => fs.readFileSync(path.join(REPO, p), "utf8");
const src = read("msn-ai.js");
const css = read("styles.css");
const html = read("msn-ai.html");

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
console.log("\n=== E45.1: el buscador NO rompe el HTML ===\n");
// ===================================================================
{
  // El fallo original: `messagesArea.innerHTML.replace(...)` metia el
  // "<mark style="...">" dentro de los ATRIBUTOS (title, data-code). Las
  // comillas del estilo cerraban el atributo y el boton se comia el resto
  // del HTML (la respuesta del modelo).
  check(
    "el buscador ya NO sustituye sobre el innerHTML",
    !/messagesArea\.innerHTML = originalHTML\.replace\(/.test(src),
  );
  check(
    "el buscador usa un TreeWalker (solo nodos de texto)",
    /createTreeWalker\(/.test(src) &&
      /NodeFilter\.SHOW_TEXT/.test(src),
  );
  check(
    "las marcas se guardan para poder navegar entre ellas",
    /this\.searchHits = marcas/.test(src),
  );
  check(
    "al limpiar se desenvuelve el <mark> (no se restaura el HTML)",
    // E47: el <mark> se desarrolla con el padre del nodo ("padre" o
    // "marca.parentNode"): lo importante es que se devuelve el texto al
    // nodo original.
    /replaceChild\(\s*document\.createTextNode/.test(src),
  );
  check(
    "y se fusionan los nodos de texto (E47: si no, la palabra se parte)",
    /\.normalize\(\)/.test(src),
  );
  check(
    "no se resaltan los textos de los botones ni de los bloques de codigo",
    /\.code-block-btn/.test(src),
  );
}

// ===================================================================
console.log("\n=== E45.2: el buscador navega como el Ctrl+F del navegador ===\n");
// ===================================================================
{
  check(
    "existe navigateSearchResults",
    !!extraerDeClase("navigateSearchResults"),
  );
  check("existe clearSearchResults", !!extraerDeClase("clearSearchResults"));
  check("existe updateSearchCounter", !!extraerDeClase("updateSearchCounter"));

  check(
    "Enter va a la siguiente coincidencia y Shift+Enter a la anterior",
    /navigateSearchResults\(e\.shiftKey \? -1 : 1\)/.test(src),
  );
  check(
    "Escape limpia y cierra (como el navegador)",
    /e\.key === "Escape"/.test(src),
  );
  check(
    "Ctrl+F abre el buscador del chat actual",
    /ctrlOrCmd && e\.key\.toLowerCase\(\) === "f"/.test(src),
  );
  check(
    "F3 pasa a la siguiente coincidencia",
    /e\.key === "F3"/.test(src),
  );
  check(
    "se busca mientras se escribe",
    /searchTermInput\.addEventListener\("input"/.test(src),
  );
  check(
    "hay un contador de coincidencias en el modal",
    /id="search-results-counter"/.test(html),
  );
  check(
    "el contador tiene su estilo",
    /\.search-results-counter/.test(css),
  );
  check(
    "la coincidencia actual se distingue de las demas",
    /\.search-hit-current/.test(css),
  );
  check(
    "el resaltado tiene estilo (no se ve plano)",
    /\.search-hit \{/.test(css),
  );

  // La clave de traduccion tiene que estar en los 22 idiomas.
  const idiomas = fs
    .readdirSync(path.join(REPO, "lang"))
    .filter((f) => f.endsWith(".json") && f !== "index.json");
  const sinClave = idiomas.filter((f) => {
    const d = JSON.parse(read(path.join("lang", f)));
    return !(
      d.search_chat &&
      typeof d.search_chat.counter === "string" &&
      d.search_chat.counter.includes("{actual}")
    );
  });
  check(
    "el contador tiene traduccion en los 22 idiomas",
    sinClave.length === 0,
    sinClave.length ? `sin clave: ${sinClave.join(", ")}` : `${idiomas.length} idiomas`,
  );
}

// ===================================================================
console.log("\n=== E45.3: los ejemplos de codigo se presentan bien ===\n");
// ===================================================================
{
  const quitarSangria = extraer("quitarSangria");
  const calificador = extraer("getCalificadorSeccion");

  check("existe quitarSangria", !!quitarSangria);
  check("existe getCalificadorSeccion", !!calificador);

  if (quitarSangria) {
    const app = { quitarSangria };
    // El modelo escribe las vallas indentadas ("   ```java"): la sangria
    // del markdown no puede aparecer en el codigo.
    const r = app.quitarSangria.call(
      app,
      ["   public class Main {", "       System.out.println(1);", "   }"],
      3,
    );
    check(
      "se quita la sangria de la valla a las lineas del bloque",
      r[0] === "public class Main {" && r[2] === "}",
      JSON.stringify(r),
    );
    check(
      "la sangria PROPIA del codigo se conserva",
      r[1] === "    System.out.println(1);",
      JSON.stringify(r[1]),
    );
    const sinCambio = app.quitarSangria.call(app, ["sin sangria"], 3);
    check(
      "una linea sin sangria no se toca",
      sinCambio[0] === "sin sangria",
      JSON.stringify(sinCambio[0]),
    );
  }

  if (calificador) {
    const app = { getCalificadorSeccion: calificador };
    // Los participantes nombran los ejemplos con una LISTA, no con un
    // titulo ("6. **Prolog**").
    check(
      "el calificador sale de la linea que precede al bloque",
      app.getCalificadorSeccion.call(
        app,
        "6. **Prolog**\n```prolog\nmain.\n```",
        "6. **Prolog**\n".length,
      ) === "prolog",
      JSON.stringify(
        app.getCalificadorSeccion.call(
          app,
          "6. **Prolog**\n```prolog\nmain.\n```",
          "6. **Prolog**\n".length,
        ),
      ),
    );
    check(
      "tambien vale un titulo de seccion",
      app.getCalificadorSeccion.call(
        app,
        "### 2.1 MySQL\n```sql\nSELECT 1;\n```",
        "### 2.1 MySQL\n".length,
      ) === "mysql",
    );
    check(
      "un nombre de fichero NO sirve como calificador",
      app.getCalificadorSeccion.call(
        app,
        "index.html\n```html\n<p>\n```",
        "index.html\n".length,
      ) === null,
    );
    check(
      "un parrafo largo NO sirve como calificador",
      app.getCalificadorSeccion.call(
        app,
        "Este es un parrafo bastante largo que no dice nada util\n```js\nx\n```",
        "Este es un parrafo bastante largo que no dice nada util\n".length,
      ) === null,
    );
  }

  // La regla de cierre: la valla de cierre es la PRIMERA valida, salvo en
  // los bloques de DOCUMENTACION (un ejemplo de markdown con vallas dentro).
  check(
    "la valla de cierre es la primera valida (CommonMark)",
    /let cierre = candidatas\[0\]/.test(src),
  );
  check(
    "la excepcion se limita a los bloques de documentacion",
    /esDocumentacion = \/\^\(markdown\|md\|mdx\|rst\|asciidoc\|adoc\)\$\/i\.test/.test(
      src,
    ),
  );

  // El fichero ENSAMBLADO no puede llamarse igual que un bloque suelto:
  // si no, el sistema pone "index (1).html".
  check(
    "el fichero ensamblado se distingue del bloque con el mismo nombre",
    /nombresBloques\.has\(/.test(src) &&
      /file = `\$\{file\}-completo`/.test(src),
  );
  check(
    "el fichero ensamblado NO se llama igual que un bloque",
    /nombresBloques\.has\("code\.txt"\)/.test(src),
  );
}

// ===================================================================
console.log("\n=== E45.4: el titulo de los botones nunca lleva la respuesta ===\n");
// ===================================================================
{
  check(
    "el titulo del boton de descargar es un nombre de fichero, no el codigo",
    /downloadBtn\.title = `Descargar como \$\{nombreFichero\.file\}/.test(src),
  );
  check(
    "el boton de copiar tiene un titulo fijo",
    /copyBtn\.title = "Copiar código"/.test(src),
  );
  check(
    "el nombre del fichero viene del modelo o del lenguaje (nunca del texto)",
    /const delModelo = bloques\[index\] && bloques\[index\]\.nombre/.test(src),
  );
  // El nombre que se usa tiene que ser un nombre de FICHERO: si el modelo
  // escribe un trozo de frase, no vale.
  check(
    "los nombres de fichero se filtran (solo extensiones de codigo)",
    /esExtensionDeCodigo/.test(src),
  );
}

// ===================================================================
console.log("\n=== E45.5: el streaming no bloquea el hilo principal ===\n");
// ===================================================================
{
  check(
    "el throttle del streaming se adapta al coste del render",
    /lastStreamRenderCost/.test(src) &&
      /Math\.min\(400, Math\.round\(costePrevio \* 2\.5\)\)/.test(src),
  );
  check(
    "el coste del ultimo render se guarda",
    /this\.lastStreamRenderCost\[chatId\] = totalTime/.test(src),
  );
  check(
    "el throttle NUNCA baja de 50 ms (el texto tiene que crecer)",
    /Math\.max\(\s*50,/.test(src),
  );
  check(
    "ni sube de 400 ms (el texto no se congela tampoco)",
    /Math\.min\(400,/.test(src),
  );
}

// ===================================================================
console.log("\n=== E45.6: exportar no congela la app ===\n");
// ===================================================================
{
  check(
    "el JSON se serializa UNA vez (antes se hacia dos)",
    /const json = JSON\.stringify\(data, null, 2\)/.test(src) &&
      !/JSON\.stringify\(data\)\.length/.test(src),
  );
  check(
    "el base64 se hace por trozos (27 MB de golpe bloqueaban 2,2 s)",
    /String\.fromCharCode\.apply\(\s*null,\s*bytes\.subarray/.test(src),
  );
  check(
    "el export cede el hilo antes de la parte pesada",
    /await new Promise\(\(r\) => setTimeout\(r, 0\)\)/.test(src),
  );
  check(
    "el usuario avisado si la exportacion es enorme",
    /export\.large_file/.test(src) &&
      /json\.length > 5 \* 1024 \* 1024/.test(src),
  );

  // La clave de traduccion tiene que estar en los 22 idiomas.
  const idiomas = fs
    .readdirSync(path.join(REPO, "lang"))
    .filter((f) => f.endsWith(".json") && f !== "index.json");
  const sinClave = idiomas.filter((f) => {
    const d = JSON.parse(read(path.join("lang", f)));
    return !(d.export && typeof d.export.large_file === "string");
  });
  check(
    "el aviso de exportacion grande tiene traduccion en los 22 idiomas",
    sinClave.length === 0,
    sinClave.length ? `sin clave: ${sinClave.join(", ")}` : `${idiomas.length} idiomas`,
  );
}

// ===================================================================
console.log("\n=== E45.7: el CSS esta bien formado ===\n");
// ===================================================================
{
  // E45: al anadir el bloque del buscador se rompio el comentario de la
  // seccion siguiente ("NIVEL DE RAZONAMIENTO"): el texto que colgaba se
  // parseaba como un SELECTOR invalido, y el parser se comia las reglas
  // siguientes (el selector de nivel de razonamiento se veia como un
  // select pelado: sin fondo, sin borde redondeado y sin cursor).
  //
  // Zed lo avisaba ("17 error(s) en styles.css") y se tomo por un falso
  // positivo del LSP. No lo era. Esta prueba lo detecta antes de que
  // llegue a produccion.
  const sinComentarios = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const abiertos = (css.match(/\/\*/g) || []).length;
  const cerrados = (css.match(/\*\//g) || []).length;
  check(
    "no hay comentarios sin cerrar",
    abiertos === cerrados,
    `${abiertos} abiertos, ${cerrados} cerrados`,
  );

  // Llaves balanceadas.
  let profundidad = 0;
  let minima = 0;
  for (const ch of sinComentarios) {
    if (ch === "{") profundidad++;
    else if (ch === "}") {
      profundidad--;
      minima = Math.min(minima, profundidad);
    }
  }
  check(
    "las llaves estan balanceadas",
    profundidad === 0 && minima === 0,
    `profundidad final ${profundidad}, minima ${minima}`,
  );

  // Ningun selector empieza por texto suelto.
  const selectoresRaros = [];
  let prof = 0;
  let inicio = 0;
  for (let i = 0; i < sinComentarios.length; i++) {
    const c = sinComentarios[i];
    if (c === "{") prof++;
    else if (c === "}") {
      prof--;
      if (prof === 0) {
        const sel = sinComentarios.slice(inicio, i).trim();
        if (sel && !/^@/.test(sel)) {
          // Un selector valido empieza por ., #, una letra, *, [ o : (los
          // pseudo-elementos como "::-webkit-scrollbar").
          if (!/^[.#a-zA-Z*[:]/.test(sel)) {
            selectoresRaros.push(sel.replace(/\s+/g, " ").slice(0, 60));
          }
        }
        inicio = i + 1;
      }
    }
  }
  check(
    "ningun selector es texto suelto",
    selectoresRaros.length === 0,
    selectoresRaros.length ? selectoresRaros.join(" | ") : `${sinComentarios.length} caracteres`,
  );

  check(
    "el bloque del buscador esta en su sitio",
    /\.search-hit \{/.test(css) && /\.search-results-counter \{/.test(css),
  );
  check(
    "y el comentario de la seccion de razonamiento sigue entero",
    /NIVEL DE RAZONAMIENTO \(E31\)[\s\S]{0,200}zona de texto\) y por participante/.test(
      css,
    ),
  );
}

console.log(`\nRESULTADO: ${passed} pruebas correctas, ${failed} fallidas`);
process.exit(failed === 0 ? 0 : 1);

/**
 * E58: la carpeta "vendor/" (las librerias dentro del proyecto).
 *
 * Lo que se comprueba:
 *
 *  - Que los ficheros que la app necesita ESTEN en el proyecto (si no,
 *    sin internet el markdown no se formatea, el codigo no se resalta y
 *    el parser de sintaxis no funciona).
 *  - Que el manifiesto cuadre con lo que hay en disco (el manifiesto es
 *    lo que le dice a la app que puede pedirlos en local).
 *  - Que la app pida lo LOCAL primero y el CDN de respaldo.
 *  - Que las licencias esten (todo lo que se copia en un proyecto GPL
 *    tiene que decir de donde viene).
 *  - Que el servidor sirva la carpeta (y que no se convierta en una puerta
 *    al codigo fuente).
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

const { check, seccion, resumen } = crearInformador("E58 vendor");

const REPO = path.join(__dirname, "..", "..");
const VENDOR = path.join(REPO, "vendor");

const SRC = fs.readFileSync(path.join(REPO, "msn-ai.js"), "utf8");

// Las constantes de la clase se leen del CODIGO REAL.
function leerConstante(nombre) {
  const re = new RegExp(`MSNAI\\.${nombre}\\s*=\\s*`);
  const m = re.exec(SRC);
  if (!m) return null;
  const inicio = m.index + m[0].length;
  const abre = SRC[inicio];
  // Un valor de texto ("vendor/") se lee hasta la comilla de cierre.
  if (abre === '"' || abre === "'" || abre === "`") {
    const fin = SRC.indexOf(abre, inicio + 1);
    // eslint-disable-next-line no-eval
    return eval(SRC.slice(inicio, fin + 1));
  }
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

const LIBRERIAS = leerConstante("LIBRERIAS_VENDOR");
const VENDOR_BASE = leerConstante("VENDOR_BASE");
global.MSNAI = { LIBRERIAS_VENDOR: LIBRERIAS, VENDOR_BASE };

const dom = crearDom();
// El navegador real siempre tiene baseURI; el doble no.
dom.document.baseURI = "http://127.0.0.1:8097/";
const app = crearApp({
  dom,
  stubs: { settings: {}, chats: [], t: crearTraductor() },
});
for (const m of ["rutaVendor", "cargarManifiestoVendor", "cargarTemaResaltado"]) {
  montar(app, m);
}

// ===================================================================
seccion("E58.1: la carpeta vendor/ esta en el proyecto");

{
  check("la carpeta vendor/ existe", fs.existsSync(VENDOR));

  const manifiestoRuta = path.join(VENDOR, "manifiesto.json");
  check("el manifiesto existe", fs.existsSync(manifiestoRuta));

  let manifiesto = null;
  if (fs.existsSync(manifiestoRuta)) {
    manifiesto = JSON.parse(fs.readFileSync(manifiestoRuta, "utf8"));
  }

  // Los ficheros imprescindibles (sin ellos la app no pinta una respuesta).
  const imprescindibles = [
    "marked/marked.min.js",
    "dompurify/purify.min.js",
    "highlightjs/highlight.min.js",
    "highlightjs/github.min.css",
    "tree-sitter/tree-sitter.js",
    "tree-sitter/tree-sitter.wasm",
  ];
  const faltan = imprescindibles.filter(
    (f) => !fs.existsSync(path.join(VENDOR, f)),
  );
  check(
    "estan las librerias imprescindibles (markdown, saneado, resaltado, parser)",
    faltan.length === 0,
    faltan.length ? faltan.join(", ") : `${imprescindibles.length} ficheros`,
  );

  // Y el manifiesto tiene que concordar con el disco.
  if (manifiesto) {
    const delManifiesto = Object.keys(manifiesto.ficheros || {});
    const enDisco = [];
    const recorrer = (dir, pre) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const rel = pre ? `${pre}/${e.name}` : e.name;
        // La documentacion de la carpeta (.md) no es una libreria: no va
        // en el manifiesto.
        if (e.name.endsWith(".md")) continue;
        // E79: el ".DS_Store" es la metadata del Finder de macOS, no una
        // libreria. macOS lo crea solo al abrir la carpeta en el Finder, asi
        // que se IGNORA (como los ".md"): si no, el test falla sin motivo
        // segun quien abriera la carpeta.
        if (e.name === ".DS_Store") continue;
        if (e.isDirectory()) recorrer(path.join(dir, e.name), rel);
        else if (e.name !== "manifiesto.json") enDisco.push(rel);
      }
    };
    if (fs.existsSync(VENDOR)) recorrer(VENDOR, "");
    const sinManifiesto = enDisco.filter((f) => !delManifiesto.includes(f));
    const fantasma = delManifiesto.filter((f) => !enDisco.includes(f));
    check(
      "el manifiesto lista exactamente los ficheros que hay",
      sinManifiesto.length === 0 && fantasma.length === 0,
      sinManifiesto.length
        ? `sin listar: ${sinManifiesto.slice(0, 3).join(", ")}`
        : fantasma.length
          ? `inexistentes: ${fantasma.slice(0, 3).join(", ")}`
          : `${delManifiesto.length} ficheros`,
    );
  }
}

// ===================================================================
seccion("E58.2: el parser de sintaxis va completo (16 gramaticas)");

{
  const dirGramatica = path.join(VENDOR, "tree-sitter", "gramaticas");
  const hay = fs.existsSync(dirGramatica)
    ? fs.readdirSync(dirGramatica).filter((f) => f.endsWith(".wasm"))
    : [];
  // E58: 16 del set de VS Code + 18 del de tree-sitter-wasms (json,
  // toml, lua, c, vue...).
  check("estan las 34 gramaticas", hay.length === 34, `${hay.length} gramaticas`);

  // La lista de la app tiene que ser la misma que la de los ficheros.
  const lista = leerConstante("LENGUAJES_PARSER") || [];
  const nombresFichero = hay
    .map((f) => f.replace(/^tree-sitter-/, "").replace(/\.wasm$/, ""))
    .sort();
  const listaApp = [...lista].sort();
  check(
    "la lista de la app coincide con los ficheros",
    JSON.stringify(listaApp) === JSON.stringify(nombresFichero),
    listaApp.join(", "),
  );

  // Ningun fichero vacio (el CDN devuelve un texto de 50 bytes cuando no
  // existe: un .wasm de 50 bytes es un 404 disfrazado).
  const vacios = hay.filter((f) => fs.statSync(path.join(dirGramatica, f)).size < 2000);
  check("ninguna gramatica esta vacia", vacios.length === 0, vacios.join(", "));
}

// ===================================================================
seccion("E58.3: la app pide lo local primero y el CDN de respaldo");

{
  check(
    "las librerias estan declaradas con su ruta local y la del CDN",
    LIBRERIAS &&
      LIBRERIAS.marked &&
      LIBRERIAS.marked.fichero === "marked/marked.min.js" &&
      LIBRERIAS.marked.cdn.includes("cdn.jsdelivr.net"),
  );
  check(
    "la carpeta local es 'vendor/'",
    VENDOR_BASE === "vendor/",
    String(VENDOR_BASE),
  );
  check(
    "el runtime del parser tiene su copia local y la del CDN",
    LIBRERIAS &&
      LIBRERIAS.hljs &&
      LIBRERIAS.hljs.fichero.startsWith("highlightjs/"),
  );
  check(
    "el PDF y el OCR tambien tienen copia local",
    LIBRERIAS &&
      LIBRERIAS.pdfjs &&
      LIBRERIAS.pdfjs.worker.fichero.startsWith("pdfjs/") &&
      LIBRERIAS.tesseract &&
      LIBRERIAS.tesseract.core.fichero.startsWith("tesseract/"),
  );

  // El comportamiento de rutaVendor: con el manifiesto, local; sin él, CDN.
  app._vendorManifiesto = {
    "marked/marked.min.js": "abc",
    "tree-sitter/gramaticas/tree-sitter-javascript.wasm": "def",
  };
  const local = app.rutaVendor("marked/marked.min.js", "https://cdn/ejemplo.js");
  check(
    "si el fichero esta en el manifiesto, se pide en local",
    local.includes("vendor/marked/marked.min.js"),
    local,
  );
  check(
    "y la URL es ABSOLUTA (un import() relativo no se resuelve)",
    /^https?:\/\//.test(local),
    local,
  );
  const cdn = app.rutaVendor("no/existe.js", "https://cdn/ejemplo.js");
  check(
    "si NO esta en el manifiesto, se pide al CDN",
    cdn === "https://cdn/ejemplo.js",
    cdn,
  );

  // Y el HTML ya no carga librerias del CDN (las carga la app).
  const html = fs.readFileSync(path.join(REPO, "msn-ai.html"), "utf8");
  const scriptsCdn = [...html.matchAll(/<script[^>]+src="([^"]+)"/g)]
    .map((m) => m[1])
    .filter((u) => u.startsWith("http"));
  check(
    "el HTML no carga ninguna libreria del CDN",
    scriptsCdn.length === 0,
    scriptsCdn.join(", "),
  );
  const linksCdn = [...html.matchAll(/<link[^>]+href="([^"]+)"/g)]
    .map((m) => m[1])
    .filter((u) => u.startsWith("http"));
  check(
    "ni el tema por <link>",
    linksCdn.length === 0,
    linksCdn.join(", "),
  );
}

// ===================================================================
seccion("E58.4: los servidores sirven la carpeta (y no el codigo fuente)");

{
  const node = fs.readFileSync(path.join(REPO, "tools", "chats-api.mjs"), "utf8");
  check(
    "el servidor de Node sirve la carpeta vendor/",
    /"vendor"/.test(node),
  );
  const python = fs.readFileSync(path.join(REPO, "tools", "server.py"), "utf8");
  check('el servidor de Python sirve la carpeta "vendor"', /"vendor"/.test(python));

  // El servidor de Node tiene que servir los .wasm con su tipo (si no, el
  // navegador no los puede compilar con instantiateStreaming).
  const mjs = fs.readFileSync(path.join(REPO, "tools", "server.mjs"), "utf8");
  check(
    'el servidor de Node sirve los .wasm como "application/wasm"',
    /"\.wasm":\s*"application\/wasm"/.test(mjs),
  );

  // Y el Docker no puede dejar fuera los datos del OCR (los .gz).
  const dockerignore = fs.readFileSync(path.join(REPO, ".dockerignore"), "utf8");
  check(
    "la imagen de Docker incluye los .gz del OCR",
    /!vendor\/\*\*\/\*\.gz/.test(dockerignore),
  );
}

// ===================================================================
seccion("E58.5: las licencias estan");

{
  const licencias = [
    "vendor/README.md",
    "vendor/LICENSES.md",
  ];
  const faltan = licencias.filter((f) => !fs.existsSync(path.join(REPO, f)));
  check(
    "la carpeta vendor/ explica que hay y de donde viene",
    faltan.length === 0,
    faltan.join(", "),
  );

  if (fs.existsSync(path.join(REPO, "vendor", "LICENSES.md"))) {
    const texto = fs.readFileSync(path.join(REPO, "vendor", "LICENSES.md"), "utf8");
    const obligatorios = [
      "highlight.js",
      "marked",
      "DOMPurify",
      "tree-sitter",
      "pdf.js",
    ];
    const faltanNombres = obligatorios.filter((n) => !texto.includes(n));
    check(
      "las licencias nombran cada libreria",
      faltanNombres.length === 0,
      faltanNombres.join(", "),
    );
  }
}

process.exit(resumen().failed === 0 ? 0 : 1);

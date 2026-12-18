#!/usr/bin/env node
/**
 * MSN-AI — Servidor web estatico minimo (alternativa a `python3 -m http.server`).
 *
 * ¿Por que existe?
 * Los lanzadores (macOS, Linux, Windows) necesitan servir la aplicacion en
 * http://localhost:PUERTO. Hasta ahora dependian de Python:
 *
 *   - Linux:   python3 -> python (2) -> npx http-server
 *   - macOS:   python3 -> python (2) -> brew install python3
 *   - Windows: python  -> python3 -> py
 *
 * Problemas que resuelve:
 *   - En macOS, sin Python el lanzador intentaba `brew install python3`
 *     (descarga de red, lento) y, si fallaba, caia al "modo directo"
 *     (file://), donde la app no funciona bien (sin IndexedDB, sin
 *     host-info.json, sin CORS).
 *   - El fallback de Linux (`npx http-server`) descarga un paquete de npm
 *     en cada uso: necesita red y puede fallar sin conexion.
 *
 * Este script no tiene dependencias: solo Node.js (que ya viene en macOS y
 * Windows de forma nativa, y es habitual en Linux). Se sirve con el y no se
 * instala nada.
 *
 * Uso:  node tools/server.mjs [PUERTO] [DIRECTORIO_RAIZ] [DIRECCION]
 * Ej.:  node tools/server.mjs 8000 .
 *
 * La DIRECCION es la direccion a la que se ata el servidor. Por defecto es
 * 127.0.0.1 (solo esta maquina): asi el proyecto no queda expuesto a la red
 * local y, en Windows, el servidor no dispara el aviso del Firewall
 * (Windows solo pregunta cuando el proceso escucha fuera del bucle local).
 *
 * Dentro de un contenedor hay que atarlo a 0.0.0.0 para que se pueda
 * alcanzar desde fuera: por eso docker-entrypoint.sh lo indica.
 */
import { createServer } from "node:http";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import {
  closeSync,
  createReadStream,
  existsSync,
  fstatSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  readdirSync,
  realpathSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import {
  basename,
  dirname,
  extname,
  isAbsolute,
  join,
  normalize,
  relative,
  resolve,
  sep,
} from "node:path";
import {
  esRecursoPublico,
  ficheroChats,
  leerChats,
  manejarApiChats,
  origenPermitido,
} from "./chats-api.mjs";

const PORT = Number.parseInt(process.argv[2] || "8000", 10) || 8000;
const ROOT = resolve(process.argv[3] || ".");
// Solo esta maquina por defecto: el proyecto (con los chats exportados del
// usuario y host-info.json) no debe quedar accesible desde la red local.
const HOST = process.argv[4] || "127.0.0.1";

// E48: donde se guardan los chats para que NO se pierdan.
//
// El problema: los chats vivian solo en el localStorage del navegador. Si el
// navegador borra los datos del sitio (Safari con "borrar el historial al
// cerrar la ventana", ventanas privadas, ITP, o simplemente el cuota de 5 MB
// lleno), al reiniciar la app no habia NADA. Medido el 29/11/2026: al
// arrancar, el IndexedDB se creaba de cero y el localStorage estaba vacio
// ("primer arranque") y todos los chats habian desaparecido.
//
// La logica esta en tools/chats-api.mjs (la comparten el servidor de
// pruebas y este).
const CHATS_FILE = ficheroChats();

// Tipos MIME minimos: solo los que usa la aplicacion.
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".wav": "audio/wav",
  ".mp3": "audio/mpeg",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".txt": "text/plain; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  // E58: los ficheros WebAssembly del parser de sintaxis (tree-sitter).
  // El tipo correcto hace que el navegador los pueda compilar con
  // WebAssembly.instantiateStreaming (y no solo con instantiate).
  ".wasm": "application/wasm",
  ".gz": "application/gzip",
};

// ==================================================================
// E87: LAS HERRAMIENTAS DEL SERVIDOR (ficheros, web y MCP)
// ==================================================================
//
// ¿Que se añade aqui?
//
//   - POST /api/archivos  : el LLM trabaja con los ficheros del usuario
//     (listar, leer, escribir, borrar y buscar), SIEMPRE dentro de un
//     SANDBOX (una RAIZ).
//   - POST /api/web       : el LLM busca en internet y extrae paginas.
//   - POST /api/mcp       : NUESTRO servidor MCP (JSON-RPC 2.0), para que
//     OTRAS aplicaciones consuman las mismas herramientas.
//   - POST /api/mcp-proxy : el CLIENTE MCP, para que la app consuma MCP de
//     OTRAS aplicaciones (sin abrir un SSRF: solo se llama a las URL que el
//     usuario ha configurado en los ajustes).
//
// ¿Por que el LLM actua desde el servidor y no desde el navegador?
//
// Porque el navegador no puede leer un fichero del disco del usuario, ni
// hacer una peticion a una pagina y devolver su texto. El servidor es el
// unico que puede, asi que es el que hace de puente.
//
// ¿Por que las tres primeras rutas pasan la MISMA comprobacion CSRF que
// la de los chats?
//
// Porque dan acceso a los ficheros y a los chats del usuario. El servidor
// escucha en el bucle local, asi que CUALQUIER pagina abierta en el
// navegador del usuario puede mandarle una peticion "cross-site" (el
// navegador no protege la escritura: un formulario o un fetch en modo
// "no-cors" bastan). Sin la comprobacion, visitar una pagina cualquiera
// con la app abierta en otra pestana permitiria LEER los ficheros del
// usuario y BORRARLOS.
//
// Este bloque es el MISMO que el de tools/server.py, linea por linea: los
// dos servidores tienen que responder EXACTAMENTE lo mismo (la app no
// puede depender de que este arranque Python y de que aquel arranque
// Node).

// La RAIZ del sandbox de ficheros: primero la variable de entorno (para que
// el usuario elija donde) y si no la CARPETA DE TRABAJO del proyecto.
//
// E89: la raiz por defecto es "workspace/" DENTRO del proyecto, NO el
// proyecto entero. Lo pidio el usuario el 18/12/2026: con la raiz en el
// proyecto, un LLM con la herramienta "escribir_archivo" podia BORRAR el
// codigo de la propia app (msn-ai.js, CHANGELOG.md...). El sandbox
// confina las escrituras a "workspace/", que es una carpeta de trabajo
// descartable.
//
// La carpeta se crea si no existe: el usuario no tiene que crear nada para
// que las herramientas funcionen.
const CARPETA_WORKSPACE = "workspace";
const RAIZ_HERRAMIENTAS = resolve(
  process.env.MSN_AI_WORKSPACE || join(ROOT, CARPETA_WORKSPACE),
);
// E89: la carpeta de trabajo se crea si no existe (el usuario no tiene que
// hacer nada para que las herramientas de ficheros funcionen). Se hace ANTES
// del realpathSync, que falla si la ruta no existe.
try {
  mkdirSync(RAIZ_HERRAMIENTAS, { recursive: true });
} catch (e) {
  console.warn(
    `⚠️ [E89] No se ha podido crear la carpeta de trabajo ` +
      `"${RAIZ_HERRAMIENTAS}": ${e.message}. Las herramientas de ficheros ` +
      "no podran escribir.",
  );
}
// La version REAL (con los enlaces simbolicos resueltos): es contra esta
// contra la que se comprueba que ninguna ruta se sale del sandbox.
const RAIZ_HERRAMIENTAS_REAL = realpathSync(RAIZ_HERRAMIENTAS);

const RUTA_ARCHIVOS = "/api/archivos";
const RUTA_WEB = "/api/web";
const RUTA_MCP = "/api/mcp";
const RUTA_MCP_PROXY = "/api/mcp-proxy";
const RUTAS_HERRAMIENTAS = [RUTA_ARCHIVOS, RUTA_WEB, RUTA_MCP, RUTA_MCP_PROXY];

// El cuerpo maximo de cada ruta. Los chats necesitan 200 MB (son la copia
// de las conversaciones); las herramientas, 2 MB de sobra.
const LIMITE_CUERPO_HERRAMIENTAS = 2 * 1024 * 1024;
// /api/archivos escribe ficheros: 2 MB se quedarian cortos para un codigo
// fuente, asi que tiene mas margen. Aun asi es un tope: el cuerpo se lee
// entero en memoria.
const LIMITE_CUERPO_ARCHIVOS = 16 * 1024 * 1024;

const TIEMPO_LIMITE_WEB = 15; // segundos
const TIEMPO_LIMITE_MCP = 20; // segundos (el proxy)
const TIEMPO_LIMITE_OLLAMA = 5; // segundos

const MAXIMO_BYTES_WEB = 2 * 1024 * 1024;
const MAXIMO_BYTES_PROXY = 4 * 1024 * 1024;
const MAXIMO_BYTES_FICHERO = 2 * 1024 * 1024;
const MAXIMO_BYTES_BUSQUEDA = 2 * 1024 * 1024;
const MAXIMO_PROFUNDIDAD_BUSQUEDA = 6;
const MAXIMO_ENTRADAS = 1000;
const MAXIMO_RESULTADOS = 500;
const URL_OLLAMA = process.env.MSN_AI_OLLAMA_URL || "http://127.0.0.1:11434";

const VERSION_PROTOCOLO_MCP = "2024-11-05";
const NOMBRE_SERVIDOR_MCP = "msn-ai";

// ------------------------------------------------------------------
// Utilidades pequenas (las mismas en los dos servidores)
// ------------------------------------------------------------------

/**
 * Lee un entero del cuerpo de la peticion (con limites).
 *
 * @param {*} valor - El valor recibido
 * @param {number} porDefecto - Si no es un numero
 * @param {number} minimo - Valor minimo
 * @param {number} maximo - Valor maximo
 * @returns {number} El entero dentro de los limites
 */
function entero(valor, porDefecto, minimo, maximo) {
  // Un numero se trunca hacia cero ("12.7" -> 12); un texto se lee el
  // numero que haya AL PRINCIPIO ("12abc" -> 12) y si no hay ninguno, se
  // usa el valor por defecto. Python hace lo mismo en "entero()": los dos
  // servidores tienen que poner el mismo limite con la misma entrada.
  let numero = Number.NaN;
  if (typeof valor === "number") {
    numero = Math.trunc(valor);
  } else if (typeof valor === "string") {
    const encontrado = /^[+-]?\d+/.exec(valor.trim());
    if (encontrado) numero = Number.parseInt(encontrado[0], 10);
  }
  if (!Number.isFinite(numero)) return porDefecto;
  return Math.max(minimo, Math.min(maximo, numero));
}

/**
 * Convierte HTML en texto plano, sin dependencias.
 *
 * Se quitan los "script" y los "style" (su contenido NO es texto de la
 * pagina: es codigo), los comentarios, y despues las etiquetas. Los
 * espacios se colapsan para que el texto no salga partido en trozos.
 *
 * @param {string} markup - El HTML
 * @returns {string} El texto plano
 */
function textoPlano(markup) {
  const limpio = String(markup || "")
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]*>/g, " ");
  return desescaparHtml(limpio).replace(/\s+/g, " ").trim();
}

/**
 * Las entidades HTML mas comunes.
 *
 * JavaScript no trae un desescapador (el del DOM es del navegador), asi
 * que se hace aqui. El "&amp;" se cambia AL FINAL: si se cambiara antes,
 * un "&amp;lt;" se convertiria en "<" y el texto seria distinto al que
 * da Python.
 *
 * @param {string} texto - El texto con entidades
 * @returns {string} El texto sin entidades
 */
function desescaparHtml(texto) {
  return String(texto || "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0*39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (todo, numero) => caracterNumerico(todo, Number(numero)))
    .replace(/&#x([0-9a-f]+);/gi, (todo, numero) =>
      caracterNumerico(todo, Number.parseInt(numero, 16)),
    )
    .replace(/&amp;/g, "&");
}

/**
 * El caracter de una entidad numerica ("&#65;" -> "A").
 *
 * Si el numero no es un punto de codigo valido, la entidad se queda como
 * estaba: una pagina con "&#999999999;" no debe tumbar el servidor (el
 * "String.fromCodePoint" de JavaScript lanza una excepcion).
 *
 * @param {string} original - La entidad tal cual
 * @param {number} numero - El numero del punto de codigo
 * @returns {string} El caracter o la entidad original
 */
function caracterNumerico(original, numero) {
  if (!Number.isFinite(numero) || numero < 0 || numero > 0x10ffff) return original;
  try {
    return String.fromCodePoint(numero);
  } catch {
    return original;
  }
}

// ------------------------------------------------------------------
// El SANDBOX de ficheros
// ------------------------------------------------------------------

/**
 * ¿La ruta apunta a algo oculto (.git, .env, .ssh...)?
 *
 * Mismo criterio que el del servidor web: si un segmento empieza por ".",
 * se rechaza la ruta ENTERA. Aqui importa mas todavia, porque el LLM
 * podria leer el ".env" del usuario con las llaves de sus cuentas.
 *
 * @param {string} ruta - La ruta pedida
 * @returns {boolean} true si hay algo oculto
 */
function rutaTieneOculto(ruta) {
  for (const segmento of String(ruta || "").split(/[\\/]+/)) {
    if (!segmento || segmento === "." || segmento === "..") continue;
    if (segmento.startsWith(".")) return true;
  }
  return false;
}

/**
 * El "realpath" de un camino que todavia puede no existir.
 *
 * Se resuelve el padre mas cercano que exista y se vuelve a colgar el
 * resto: asi se detectan los enlaces simbolicos que salen del sandbox
 * (un "enlace" que apunta a "/etc" no puede servir para escribir en
 * "/etc").
 *
 * @param {string} camino - El camino
 * @returns {string} El camino real
 */
function rutaReal(camino) {
  const pendientes = [];
  let actual = resolve(camino);
  while (!existsSync(actual)) {
    const padre = dirname(actual);
    if (padre === actual) break;
    pendientes.push(basename(actual));
    actual = padre;
  }
  let real = realpathSync(actual);
  for (const parte of pendientes.reverse()) real = join(real, parte);
  return real;
}

/**
 * Resuelve una ruta de la peticion dentro del sandbox.
 *
 * E88: los errores DICEN cual es la raiz valida. Antes el modelo recibia
 * un "ruta invalida" a secas y no tenia forma de acertar: en la ronda de
 * la QA del 18/12/2026 probo "/" y ".." (los dos rechazados) y solo
 * acertó con "." (medido en el HAR de la QA).
 *
 * @param {*} ruta - La ruta pedida
 * @returns {[string|null, string|null]} [ruta absoluta, error]
 */
function resolverRuta(ruta) {
  if (ruta === undefined || ruta === null) ruta = "";
  if (typeof ruta !== "string") {
    return [null, `ruta invalida (tiene que ser un texto). La raiz es "${RAIZ_HERRAMIENTAS}".`];
  }
  if (ruta.includes("\u0000")) {
    return [null, `ruta invalida. La raiz es "${RAIZ_HERRAMIENTAS}".`];
  }
  if (rutaTieneOculto(ruta)) return [null, "fichero oculto no permitido"];
  if (isAbsolute(ruta) || /^[A-Za-z]:[\\/]/.test(ruta)) {
    return [
      null,
      `ruta invalida: las rutas son RELATIVAS a la raiz del directorio de ` +
        `trabajo ("${RAIZ_HERRAMIENTAS}"). Usa "." para la raiz, o el ` +
        `nombre de un fichero o carpeta (por ejemplo "README.md" o "tools").`,
    ];
  }
  const destino = rutaReal(join(RAIZ_HERRAMIENTAS, ruta));
  const base = RAIZ_HERRAMIENTAS_REAL;
  if (destino !== base && !destino.startsWith(base + sep)) {
    return [
      null,
      `ruta fuera del sandbox: no se puede subir por encima de la raiz ` +
        `("${RAIZ_HERRAMIENTAS}"). Usa una ruta relativa dentro de ella.`,
    ];
  }
  return [destino, null];
}

/**
 * La ruta dentro del sandbox, con "/" como separador.
 *
 * @param {string} caminoAbsoluto - El camino
 * @returns {string} La ruta relativa
 */
function rutaRelativa(caminoAbsoluto) {
  return relative(RAIZ_HERRAMIENTAS_REAL, caminoAbsoluto).split(sep).join("/");
}

/**
 * Las entradas de un directorio (sin las ocultas, ordenadas por nombre).
 *
 * @param {string} rutaAbsoluta - El directorio
 * @param {number} maximo - Cuantas entradas
 * @returns {Array} Las entradas
 */
function listarDirectorio(rutaAbsoluta, maximo) {
  const entradas = [];
  let nombres = [];
  try {
    nombres = readdirSync(rutaAbsoluta);
  } catch {
    return entradas;
  }
  for (const nombre of nombres) {
    if (nombre.startsWith(".")) continue;
    const completo = join(rutaAbsoluta, nombre);
    let info;
    try {
      info = lstatSync(completo);
    } catch {
      continue;
    }
    const esCarpeta = info.isDirectory() && !info.isSymbolicLink();
    entradas.push({
      nombre,
      tipo: esCarpeta ? "carpeta" : "fichero",
      tamano: esCarpeta ? 0 : info.size,
      modificado: Math.floor(info.mtimeMs / 1000),
    });
  }
  // Se ordena con la comparacion de siempre (no con "localeCompare": esa
  // depende del idioma y Python ordenaria distinto).
  entradas.sort((a, b) => (a.nombre < b.nombre ? -1 : a.nombre > b.nombre ? 1 : 0));
  return entradas.slice(0, maximo);
}

/**
 * Lee un fichero como texto UTF-8.
 *
 * @param {string} caminoAbsoluto - El fichero
 * @param {number} desde - Desde que byte
 * @param {number} maximo - Cuantos bytes
 * @returns {[object|null, string|null]} [lo leido, error]
 */
function leerTexto(caminoAbsoluto, desde, maximo) {
  let descriptor;
  try {
    descriptor = openSync(caminoAbsoluto, "r");
  } catch {
    return [null, "no existe"];
  }
  let datos;
  let total;
  try {
    total = fstatSync(descriptor).size;
    const longitud = Math.max(0, Math.min(maximo, total - desde));
    const buffer = Buffer.alloc(longitud);
    readSync(descriptor, buffer, 0, longitud, desde);
    datos = buffer;
  } catch {
    return [null, "no existe"];
  } finally {
    try {
      closeSync(descriptor);
    } catch {
      /* nada que hacer */
    }
  }
  if (datos.includes(0)) {
    // Un byte NUL no aparece en un texto: es un fichero binario.
    return [null, "no es texto"];
  }
  const contenido = datos.toString("utf8");
  if (Buffer.from(contenido, "utf8").compare(datos) !== 0) {
    // Se ha perdido informacion al decodificar: no era UTF-8.
    return [null, "no es texto"];
  }
  return [
    { contenido, total_bytes: total, truncado: desde + datos.length < total },
    null,
  ];
}

/**
 * Escribe un fichero (creando las carpetas padre que falten).
 *
 * @param {string} caminoAbsoluto - El fichero
 * @param {string} contenido - El texto
 * @returns {boolean} true si se ha escrito
 */
function escribirTexto(caminoAbsoluto, contenido) {
  try {
    const padre = dirname(caminoAbsoluto);
    if (padre && !existsSync(padre)) mkdirSync(padre, { recursive: true });
    writeFileSync(caminoAbsoluto, contenido, "utf8");
  } catch {
    return false;
  }
  return true;
}

/**
 * Busca una cadena en los ficheros de texto de una carpeta.
 *
 * Solo se miran los ficheros de texto de menos de 2 MB, se ignoran los
 * binarios y no se baja mas de 6 niveles (un repositorio enorme puede
 * tener decenas de miles de ficheros: la herramienta tiene que
 * responder rapido).
 *
 * @param {string} rutaAbsoluta - La carpeta
 * @param {string} consulta - La busqueda (en minusculas)
 * @param {number} maximo - Cuantas coincidencias
 * @param {number} profundidad - El nivel actual
 * @param {Array} resultados - Donde se acumulan
 */
function buscarEnFicheros(rutaAbsoluta, consulta, maximo, profundidad, resultados) {
  if (resultados.length >= maximo || profundidad > MAXIMO_PROFUNDIDAD_BUSQUEDA) {
    return;
  }
  let nombres = [];
  try {
    nombres = readdirSync(rutaAbsoluta).sort();
  } catch {
    return;
  }
  // Los enlaces simbolicos NO se siguen al buscar: un "enlace" dentro del
  // sandbox puede apuntar a "/etc" y se leeria fuera de el. El sandbox se
  // comprueba en la ruta pedida, pero al recorrer un arbol hay que ir al
  // caso por caso.
  for (const nombre of nombres) {
    if (resultados.length >= maximo) return;
    if (nombre.startsWith(".")) continue;
    const completo = join(rutaAbsoluta, nombre);
    let info;
    try {
      info = lstatSync(completo);
    } catch {
      continue;
    }
    if (info.isSymbolicLink()) continue;
    if (info.isDirectory()) {
      buscarEnFicheros(completo, consulta, maximo, profundidad + 1, resultados);
      continue;
    }
    if (info.size > MAXIMO_BYTES_BUSQUEDA) continue;
    let datos;
    try {
      datos = readFileSync(completo);
    } catch {
      continue;
    }
    if (datos.length > MAXIMO_BYTES_BUSQUEDA || datos.includes(0)) continue;
    const texto = datos.toString("utf8");
    if (Buffer.from(texto, "utf8").compare(datos) !== 0) continue;
    const lineas = texto.split("\n");
    for (let indice = 0; indice < lineas.length; indice++) {
      if (!lineas[indice].toLowerCase().includes(consulta)) continue;
      let limpia = lineas[indice].trim();
      if (limpia.length > 400) limpia = limpia.slice(0, 400);
      resultados.push({
        fichero: rutaRelativa(completo),
        linea: indice + 1,
        texto: limpia,
      });
      if (resultados.length >= maximo) return;
    }
  }
}

// ------------------------------------------------------------------
// Las acciones de /api/archivos
// ------------------------------------------------------------------

/**
 * La ruta ABSOLUTA del directorio de trabajo (la raiz del sandbox).
 *
 * Que la sepa el usuario: en la ronda de QA del 18/12/2026 pidio
 * "muestren la ruta del disco en el que tienen acceso" y ninguna
 * herramienta la Teaching (las de ficheros devolvian rutas relativas).
 */
function accionRaiz() {
  return { ok: true, raiz: RAIZ_HERRAMIENTAS, raiz_absoluta: RAIZ_HERRAMIENTAS_REAL };
}

function accionListar(cuerpo) {
  const [ruta, error] = resolverRuta(cuerpo.ruta);
  if (error) return { ok: false, error };
  if (!existsSync(ruta) || !statSync(ruta).isDirectory()) {
    return { ok: false, error: "no existe" };
  }
  const maximo = entero(cuerpo.max_entradas, 200, 1, MAXIMO_ENTRADAS);
  return { ok: true, entradas: listarDirectorio(ruta, maximo) };
}

function accionLeer(cuerpo) {
  const [ruta, error] = resolverRuta(cuerpo.ruta);
  if (error) return { ok: false, error };
  if (!existsSync(ruta) || !statSync(ruta).isFile()) {
    return { ok: false, error: "no existe" };
  }
  const desde = entero(cuerpo.desde, 0, 0, 1 << 30);
  const maximo = entero(cuerpo.max_bytes, 200000, 1, MAXIMO_BYTES_FICHERO);
  const [leido, fallo] = leerTexto(ruta, desde, maximo);
  if (fallo) return { ok: false, error: fallo };
  return { ok: true, ...leido, ruta: String(cuerpo.ruta || "") };
}

function accionEscribir(cuerpo) {
  // El permiso se comprueba PRIMERO: sin "permitido":true no se hace
  // nada (ni se crea el fichero ni las carpetas).
  if (cuerpo.permitido !== true) return { ok: false, error: "requiere_permiso" };
  const [ruta, error] = resolverRuta(cuerpo.ruta);
  if (error) return { ok: false, error };
  if (!ruta || ruta === RAIZ_HERRAMIENTAS_REAL) {
    return { ok: false, error: "ruta invalida" };
  }
  let contenido = cuerpo.contenido;
  if (contenido === undefined || contenido === null) contenido = "";
  if (typeof contenido !== "string") return { ok: false, error: "contenido invalido" };
  if (!escribirTexto(ruta, contenido)) {
    return { ok: false, error: "no se pudo escribir" };
  }
  return {
    ok: true,
    bytes: Buffer.byteLength(contenido, "utf8"),
    ruta: String(cuerpo.ruta || ""),
  };
}

function accionBuscar(cuerpo) {
  const consulta = String(cuerpo.consulta || "").trim();
  if (!consulta) return { ok: false, error: "consulta vacia" };
  const [ruta, error] = resolverRuta(cuerpo.ruta);
  if (error) return { ok: false, error };
  if (!existsSync(ruta) || !statSync(ruta).isDirectory()) {
    return { ok: false, error: "no existe" };
  }
  const maximo = entero(cuerpo.max_resultados, 50, 1, MAXIMO_RESULTADOS);
  const resultados = [];
  buscarEnFicheros(ruta, consulta.toLowerCase(), maximo, 1, resultados);
  return { ok: true, resultados };
}

function accionBorrar(cuerpo) {
  // Igual que "escribir": borrar tambien necesita permiso.
  if (cuerpo.permitido !== true) return { ok: false, error: "requiere_permiso" };
  const [ruta, error] = resolverRuta(cuerpo.ruta);
  if (error) return { ok: false, error };
  if (!existsSync(ruta) || !statSync(ruta).isFile()) {
    return { ok: false, error: "no existe" };
  }
  try {
    unlinkSync(ruta);
  } catch {
    return { ok: false, error: "no se pudo borrar" };
  }
  return { ok: true, ruta: String(cuerpo.ruta || "") };
}

/** El despachador de /api/archivos. */
function accionArchivos(cuerpo) {
  const accion = String(cuerpo.accion || "");
  if (accion === "raiz") return accionRaiz();
  if (accion === "listar") return accionListar(cuerpo);
  if (accion === "leer") return accionLeer(cuerpo);
  if (accion === "escribir") return accionEscribir(cuerpo);
  if (accion === "borrar") return accionBorrar(cuerpo);
  if (accion === "buscar") return accionBuscar(cuerpo);
  return { ok: false, error: "accion desconocida" };
}

// ------------------------------------------------------------------
// Los chats del usuario (los mismos que usa /api/msn-chats)
// ------------------------------------------------------------------

/** Los chats guardados en disco (lista vacia si no hay o estan danados). */
function chatsDelUsuario() {
  const datos = leerChats();
  if (!datos || typeof datos !== "object" || !Array.isArray(datos.chats)) return [];
  return datos.chats.filter((chat) => chat && typeof chat === "object");
}

/** La lista corta de los chats (id, titulo, modelo y numero de mensajes). */
function resumenDeChats() {
  return chatsDelUsuario().map((chat) => ({
    id: String(chat.id || ""),
    titulo: String(chat.title || ""),
    modelo: String(chat.model || ""),
    mensajes: Array.isArray(chat.messages) ? chat.messages.length : 0,
  }));
}

/** Un chat con sus mensajes (null si no existe). */
function chatCompleto(chatId) {
  for (const chat of chatsDelUsuario()) {
    if (String(chat.id || "") !== String(chatId || "")) continue;
    const mensajes = [];
    if (Array.isArray(chat.messages)) {
      for (const mensaje of chat.messages) {
        if (!mensaje || typeof mensaje !== "object") continue;
        const tipo = String(mensaje.type || "");
        mensajes.push({
          role: tipo === "ai" ? "assistant" : "user",
          type: tipo,
          content: String(mensaje.content || ""),
        });
      }
    }
    return {
      id: String(chat.id || ""),
      titulo: String(chat.title || ""),
      modelo: String(chat.model || ""),
      mensajes,
    };
  }
  return null;
}

/** Busca una cadena en los chats del usuario (un resultado por chat). */
function buscarEnChats(consulta, maximo) {
  const texto = consulta.toLowerCase();
  const resultados = [];
  for (const chat of chatsDelUsuario()) {
    if (!Array.isArray(chat.messages)) continue;
    for (const mensaje of chat.messages) {
      if (!mensaje || typeof mensaje !== "object") continue;
      const contenido = String(mensaje.content || "");
      if (!contenido || !contenido.toLowerCase().includes(texto)) continue;
      const posicion = contenido.toLowerCase().indexOf(texto);
      let fragmento = contenido
        .slice(Math.max(0, posicion - 60), posicion + 140)
        .trim();
      if (fragmento.length > 400) fragmento = fragmento.slice(0, 400);
      resultados.push({
        chat_id: String(chat.id || ""),
        titulo: String(chat.title || ""),
        fragmento,
      });
      break;
    }
    if (resultados.length >= maximo) break;
  }
  return resultados;
}

// ------------------------------------------------------------------
// La web (buscar y extraer)
// ------------------------------------------------------------------

const RE_ANCLA = /<a\b[^>]*?href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi;
const RE_SNIPPET = /class="[^"]*result-snippet[^"]*"[^>]*>([\s\S]*?)<\/(?:td|div)>/i;
const RE_TITULO = /<title[^>]*>([\s\S]*?)<\/title>/i;
const RE_META = /<meta\b[^>]*>/gi;

/**
 * Descarga una URL.
 *
 * @param {string} url - La direccion
 * @param {object} cabeceras - Las cabeceras
 * @param {number} limite - Cuantos bytes como maximo
 * @param {number} tiempo - Cuantos segundos
 * @param {boolean} permitirRedirecciones - Si se siguen
 * @param {string} metodo - GET o POST
 * @param {string|null} cuerpo - El cuerpo (POST)
 * @param {string} errorDescarga - El mensaje si falla
 * @returns {Promise<[string|null, string|null]>} [texto, error]
 */
// ------------------------------------------------------------------
// El guardian de SSRF (OWASP A10)
// ------------------------------------------------------------------
//
// QUE PASABA
// ----------
// Con la herramienta "extraer_web" el modelo puede pedir que se descargue
// una URL cualquiera. Sin mas, eso es una puerta abierta: el modelo
// podria pedir "http://127.0.0.1:11434/..." y leer la API del servidor
// local de Ollama, o el panel de administracion del router, o un servicio
// interno de la empresa.
//
// QUE SE HACE
// ------------
// Antes de descargar, se resuelve el nombre del host y se comprueba que
// todas sus direcciones IP sean de INTERNET. Las direcciones de la red
// local (loopback, privadas, link-local, reservadas) se rechazan.
//
// El proxy de MCP (/api/mcp-proxy) NO pasa por aqui: sus servidores los
// ha configurado el usuario a mano (un servidor MCP local es legitimo).
//
// Si el usuario quiere que el modelo pueda leer servicios de su propia
// maquina, lo activa con MSN_AI_PERMITIR_URL_LOCAL=1 (y lo decide
// conscientemente).

const REDES_ESPECIALES = new Set([
  "0.0.0.0",
  "::",
  "::1",
  "fc00::",
  "fe80::",
]);

/** ¿Esta direccion IP es de la red local (o reservada)? */
function ipEsPrivada(ip) {
  const direccion = String(ip || "").toLowerCase();
  if (!direccion) return true;
  if (REDES_ESPECIALES.has(direccion)) return true;
  const partes = direccion.split(".");
  if (partes.length === 4) {
    const n = partes.map((p) => Number.parseInt(p, 10));
    if (n.some((x) => !Number.isFinite(x) || x < 0 || x > 255)) return true;
    if (n[0] === 10) return true;
    if (n[0] === 127) return true;
    if (n[0] === 0) return true;
    if (n[0] === 169 && n[1] === 254) return true;
    if (n[0] === 172 && n[1] >= 16 && n[1] <= 31) return true;
    if (n[0] === 192 && n[1] === 168) return true;
    if (n[0] >= 224) return true;
    return false;
  }
  if (direccion.includes(":")) {
    // IPv6: fc00::/7 (unicas locales), fe80::/10 (link-local) y las
    // multicast (ff00::/8).
    if (direccion.startsWith("fc") || direccion.startsWith("fd")) return true;
    if (direccion.startsWith("fe8")) return true;
    if (
      direccion.startsWith("fe9") ||
      direccion.startsWith("fea") ||
      direccion.startsWith("feb")
    )
      return true;
    if (direccion.startsWith("ff")) return true;
    return false;
  }
  // No es una IP: no se puede comprobar (se resuelve con DNS).
  return false;
}

/**
 * Comprueba que el URL apunte a internet (no a la red local).
 * @param {string} url - El URL
 * @returns {Promise<{permitido: boolean, motivo: string}>}
 */
async function urlDeInternet(url) {
  if (process.env.MSN_AI_PERMITIR_URL_LOCAL === "1") {
    return { permitido: true, motivo: "" };
  }
  let partes;
  try {
    partes = new URL(url);
  } catch (e) {
    return { permitido: false, motivo: "url invalida" };
  }
  if (partes.protocol !== "http:" && partes.protocol !== "https:") {
    return { permitido: false, motivo: "solo se permiten http y https" };
  }
  const host = partes.hostname || "";
  if (!host) return { permitido: false, motivo: "el url no tiene host" };
  let direcciones = [];
  try {
    if (isIP(host)) {
      direcciones = [{ address: host }];
    } else {
      direcciones = await lookup(host, { all: true });
    }
  } catch (e) {
    return { permitido: false, motivo: "no se ha podido resolver el host" };
  }
  for (const info of direcciones || []) {
    const ip = info.address || "";
    if (!ip) continue;
    if (ipEsPrivada(ip)) {
      return {
        permitido: false,
        motivo: "no se permiten direcciones de la red local",
      };
    }
  }
  return { permitido: true, motivo: "" };
}

async function descargar(
  url,
  cabeceras = {},
  limite = MAXIMO_BYTES_WEB,
  tiempo = TIEMPO_LIMITE_WEB,
  permitirRedirecciones = true,
  metodo = "GET",
  cuerpo = null,
  errorDescarga = "no se pudo descargar la pagina",
) {
  let respuesta;
  try {
    respuesta = await fetch(url, {
      method: metodo,
      headers: cabeceras,
      body: cuerpo,
      redirect: permitirRedirecciones ? "follow" : "manual",
      signal: AbortSignal.timeout(tiempo * 1000),
    });
  } catch {
    return [null, errorDescarga];
  }
  if (!permitirRedirecciones && respuesta.status >= 300 && respuesta.status < 400) {
    return [null, "redireccion no permitida"];
  }
  if (respuesta.status >= 400) return [null, errorDescarga];
  const trozos = [];
  let total = 0;
  try {
    for await (const trozo of respuesta.body) {
      total += trozo.length;
      if (total > limite) return [null, "respuesta demasiado grande"];
      trozos.push(trozo);
    }
  } catch {
    return [null, errorDescarga];
  }
  return [Buffer.concat(trozos).toString("utf8"), null];
}

/** El titulo de una pagina ("<title>" o, si no, "og:title"). */
function extraerTitulo(markup) {
  const encontrado = RE_TITULO.exec(markup);
  if (encontrado) {
    const titulo = textoPlano(encontrado[1]);
    if (titulo) return titulo;
  }
  for (const etiqueta of String(markup || "").match(RE_META) || []) {
    if (!etiqueta.toLowerCase().includes("og:title")) continue;
    const contenido = /content="([^"]*)"/i.exec(etiqueta);
    if (contenido) {
      const titulo = textoPlano(contenido[1]);
      if (titulo) return titulo;
    }
  }
  return "";
}

/** La API de Brave (si el usuario ha puesto la clave). */
async function buscarBrave(consulta, maximo) {
  const clave = process.env.MSN_AI_WEB_SEARCH_KEY;
  if (!clave) return [];
  const url =
    "https://api.search.brave.com/res/v1/web/search?q=" +
    encodeURIComponent(consulta) +
    "&count=" +
    String(maximo);
  const cabeceras = {
    "X-Subscription-Token": clave,
    Accept: "application/json",
  };
  const [texto] = await descargar(url, cabeceras, MAXIMO_BYTES_WEB, TIEMPO_LIMITE_WEB);
  if (texto === null) return [];
  let datos;
  try {
    datos = JSON.parse(texto);
  } catch {
    return [];
  }
  const resultados = [];
  const web = datos && typeof datos === "object" ? datos.web : null;
  for (const item of (web && web.results) || []) {
    if (!item || typeof item !== "object") continue;
    resultados.push({
      titulo: String(item.title || ""),
      url: String(item.url || ""),
      snippet: String(item.description || ""),
    });
    if (resultados.length >= maximo) break;
  }
  return resultados;
}

/**
 * Los proveedores de busqueda que NO necesitan clave.
 *
 * QUE PASABA (medido el 18/12/2026 en la ronda de la QA): sin la clave de
 * Brave, el servidor usaba DuckDuckGo lite, que ahora responde con una
 * PAGINA DE RETO (anti-bot): el patron no encuentra nada y el modelo se
 * llevaba un "1. here https://duckduckgo.com/" (que no es un resultado).
 *
 * Asi que hay tres proveedores de reserva que SI funcionan sin clave:
 * GitHub (su API no necesita clave: 10 peticiones por minuto), Wikipedia y
 * la respuesta instantanea de DuckDuckGo.
 */
async function buscarGithub(consulta, maximo) {
  // E88: la API de GitHub busca REPOSITORIOS con PALABRAS, no frases: la
  // pregunta de la QA ("proyectos de github que permitan hacer busquedas de
  // personas") devuelve 0 resultados tal cual, pero "people search osint"
  // devuelve 48. Asi que se prueban varias formas: la consulta entera y,
  // si no hay nada, solo las palabras "significativas" (las que no son
  // conectores ni preguntas).
  const intentos = [consulta];
  const palabras = consultasAGitHub(consulta);
  if (palabras.length && palabras !== consulta) intentos.push(palabras);
  for (const intento of intentos) {
    const url =
      "https://api.github.com/search/repositories?q=" +
      encodeURIComponent(intento) +
      "&per_page=" +
      String(maximo);
    const cabeceras = {
      Accept: "application/vnd.github+json",
      "User-Agent": "MSN-AI",
    };
    const [texto] = await descargar(
      url,
      cabeceras,
      MAXIMO_BYTES_WEB,
      TIEMPO_LIMITE_WEB,
    );
    if (texto === null) continue;
    let datos;
    try {
      datos = JSON.parse(texto);
    } catch {
      continue;
    }
    const items = (datos && datos.items) || [];
    if (!items.length) continue;
    const resultados = [];
    for (const item of items) {
      if (!item || typeof item !== "object") continue;
      resultados.push({
        titulo: String(item.full_name || item.name || ""),
        url: String(item.html_url || ""),
        snippet: String(item.description || "").slice(0, 400),
      });
      if (resultados.length >= maximo) break;
    }
    if (resultados.length) return resultados;
  }
  return [];
}

/**
 * E88: las palabras "significativas" de una consulta, para la API de GitHub.
 *
 * Se quitan los conectores y las palabras de la pregunta ("que", "para",
 * "permitan", "de", "las"...): lo que queda es lo que el usuario quiere
 * buscar.
 *
 * @param {string} consulta - La consulta
 * @returns {string} La consulta con las palabras útiles
 */
function consultasAGitHub(consulta) {
  const relleno = new Set([
    "que", "para", "permitan", "permitiendo", "hagan", "hacer", "con", "los",
    "las", "del", "por", "unos", "unas", "en", "y", "o", "de", "la", "el",
    "al", "un", "una", "se", "me", "mi", "buscar", "busqueda", "búsquedas",
    "personas", "person", "people", "proyecto", "proyectos", "project",
    "projects", "github", "que", "the", "and", "for", "with", "of", "to",
    "can", "how", "best",
  ]);
  const palabras = String(consulta || "")
    .split(/[\s,.;:!?¡¿()"'`]+/)
    .map((p) => p.trim().toLowerCase())
    .filter((p) => p.length >= 3 && !relleno.has(p));
  return palabras.slice(0, 6).join(" ");
}

/**
 * E89: las palabras "significativas" de una consulta, para Wikipedia.
 *
 * La busqueda de Wikipedia es de TEXTO COMPLETO: con una frase larga
 * ("teoria funcionamiento Large Language Models LLM arquitectura transform")
 * no encuentra NADA (0 resultados), pero con las palabras sueltas ("Large
 * Language Models") encuentra la ficha. Medido el 18/12/2026 en la ronda de
 * la QA: la busqueda del modelo fallaba y acababa en "no hay ningun motor de
 * busqueda disponible".
 *
 * @param {string} consulta - La consulta
 * @returns {string} La consulta con las palabras útiles
 */
function consultasAWikipedia(consulta) {
  const relleno = new Set([
    "que", "para", "permitan", "permitiendo", "hagan", "hacer", "con", "los",
    "las", "del", "por", "unos", "unas", "en", "y", "o", "de", "la", "el",
    "al", "un", "una", "se", "me", "mi", "buscar", "busqueda", "búsquedas",
    "cual", "cuál", "son", "the", "and", "for", "with", "of", "to", "can",
    "how", "best", "sobre", "explica", "explicar", "funcionamiento",
    "arquitectura", "teoria", "teoría",
  ]);
  const palabras = String(consulta || "")
    .split(/[\s,.;:!?¡¿()"'`]+/)
    .map((p) => p.trim().toLowerCase())
    .filter((p) => p.length >= 3 && !relleno.has(p));
  return palabras.slice(0, 4).join(" ");
}

/** La API de busqueda de Wikipedia (sin clave). */
async function buscarWikipedia(consulta, maximo) {
  // E89: se prueban varias formas: la consulta entera y, si no hay nada,
  // solo las palabras significativas (la busqueda de Wikipedia es de texto
  // completo y no encuentra nada con una frase larga).
  const intentos = [consulta];
  const palabras = consultasAWikipedia(consulta);
  if (palabras && palabras !== consulta) intentos.push(palabras);
  for (const intento of intentos) {
    const url =
      "https://es.wikipedia.org/w/api.php?action=query&list=search&format=json" +
      "&srlimit=" +
      String(maximo) +
      "&srsearch=" +
      encodeURIComponent(intento);
    const cabeceras = { Accept: "application/json", "User-Agent": "MSN-AI" };
    const [texto] = await descargar(
      url,
      cabeceras,
      MAXIMO_BYTES_WEB,
      TIEMPO_LIMITE_WEB,
    );
    if (texto === null) continue;
    let datos;
    try {
      datos = JSON.parse(texto);
    } catch {
      continue;
    }
    const resultados = [];
    for (const item of ((datos && datos.query) || {}).search || []) {
      if (!item || typeof item !== "object") continue;
      const titulo = String(item.title || "");
      if (!titulo) continue;
      resultados.push({
        titulo,
        url:
          "https://es.wikipedia.org/wiki/" +
          encodeURIComponent(titulo.replace(/ /g, "_")),
        snippet: textoPlano(String(item.snippet || "")).slice(0, 400),
      });
      if (resultados.length >= maximo) break;
    }
    if (resultados.length) return resultados;
  }
  return [];
}

/**
 * El HTML de DuckDuckGo lite, parseado con expresiones regulares.
 *
 * El HTML de "lite.duckduckgo.com" es una tabla con un "<a>" por
 * resultado y un "div" con el resumen. No se instala nada: se leen las
 * etiquetas con una regex.
 *
 * E88: la pagina de RETO (anti-bot) tambien tiene enlaces, asi que el
 * patron los encontra y los devuelve como si fueran resultados: el modelo
 * se llevaba un "1. here https://duckduckgo.com/" (medido el 18/12/2026
 * en el HAR de la QA, y en la ronda en vivo con minimax). Se descartan:
 * un resultado cuyo titulo es "here" y cuya URL es la del propio buscador
 * no es un resultado de la busqueda.
 *
 * @param {string} markup - El HTML
 * @param {number} maximo - Cuantos resultados
 * @returns {Array} Los resultados
 */
function parsearDuckduckgo(markup, maximo) {
  const resultados = [];
  for (const encontrado of String(markup || "").matchAll(RE_ANCLA)) {
    let url = desescaparHtml(encontrado[1]).replace(/\\\//g, "/").trim();
    if (url.startsWith("//")) url = "https:" + url;
    if (url.includes("duckduckgo.com/l/")) {
      // El enlace va envuelto: el sitio real va en el parametro "uddg"
      // (codificado).
      try {
        const url2 = new URL(url);
        const destino = url2.searchParams.get("uddg");
        if (destino) url = decodeURIComponent(destino);
      } catch {
        /* se deja la URL como estaba */
      }
    }
    if (!url.startsWith("http://") && !url.startsWith("https://")) continue;
    const titulo = textoPlano(encontrado[2]);
    if (!titulo) continue;
    // E88: el pagina de reto (o el propio buscador) NO es un resultado.
    if (esRetoDeBuscador(titulo, url)) continue;
    const trozo = markup.slice(
      encontrado.index + encontrado[0].length,
      encontrado.index + encontrado[0].length + 600,
    );
    const resumen = RE_SNIPPET.exec(trozo);
    resultados.push({
      titulo,
      url,
      snippet: resumen ? textoPlano(resumen[1]) : "",
    });
    if (resultados.length >= maximo) break;
  }
  return resultados;
}

/**
 * E88: ¿este "resultado" es en realidad la pagina de reto del buscador?
 *
 * DuckDuckGo responde con una pagina de verificacion ("Unusual traffic",
 * "challenge", un titulo de un solo boton) cuyos enlaces apuntan al propio
 * buscador. Si se pasan como resultados, el modelo se lleva un
 * "here https://duckduckgo.com/" y cree que ha buscado.
 *
 * @param {string} titulo - El titulo del enlace
 * @param {string} url - La URL del enlace
 * @returns {boolean} true si es la pagina de reto
 */
function esRetoDeBuscador(titulo, url) {
  const t = String(titulo || "").trim().toLowerCase();
  const u = String(url || "").toLowerCase();
  // El propio buscador como resultado ("here" hacia duckduckgo.com).
  if (u.includes("duckduckgo.com") && t.length <= 12) return true;
  // Los titulos de los retos ("unusual traffic", "are you a robot"...).
  if (
    /unusual traffic|challenge|captcha|verify you are|robot|are you a human|blocked|access denied/i.test(
      t,
    )
  ) {
    return true;
  }
  return false;
}

/** La busqueda en DuckDuckGo lite. */
async function buscarDuckduckgo(consulta, maximo) {
  const url = "https://lite.duckduckgo.com/lite/?q=" + encodeURIComponent(consulta);
  const [texto] = await descargar(url, {}, MAXIMO_BYTES_WEB, TIEMPO_LIMITE_WEB);
  if (texto === null) return [];
  return parsearDuckduckgo(texto, maximo);
}

/**
 * E88: la API de "respuesta instantanea" de DuckDuckGo (sin clave).
 *
 * Es elUltimo recurso: no es un buscador general (solo tiene ficha de
 * entidades conocidas), pero SI funciona sin clave y sin reto anti-bot, y
 * da un resultado de verdad donde el resto no da nada.
 *
 * @param {string} consulta - La consulta
 * @param {number} maximo - Cuantos resultados
 * @returns {Array} Los resultados
 */
async function buscarDuckduckgoInstantanea(consulta, maximo) {
  const url =
    "https://api.duckduckgo.com/?q=" +
    encodeURIComponent(consulta) +
    "&format=json&no_html=1&no_redirect=1&skip_disambig=1";
  const [texto] = await descargar(
    url,
    { Accept: "application/json" },
    MAXIMO_BYTES_WEB,
    TIEMPO_LIMITE_WEB,
  );
  if (texto === null) return [];
  let datos;
  try {
    datos = JSON.parse(texto);
  } catch {
    return [];
  }
  if (!datos || typeof datos !== "object") return [];
  const resultados = [];
  const anadir = (titulo, url, resumen) => {
    const t = String(titulo || "").trim();
    const u = String(url || "").trim();
    if (!t || !u) return;
    if (!u.startsWith("http://") && !u.startsWith("https://")) return;
    if (esRetoDeBuscador(t, u)) return;
    resultados.push({ titulo: t, url: u, snippet: String(resumen || "").slice(0, 400) });
  };
  anadir(datos.Heading, datos.AbstractURL, datos.AbstractText);
  for (const t of datos.RelatedTopics || []) {
    if (resultados.length >= maximo) break;
    if (t && t.FirstURL) anadir(t.Text, t.FirstURL, t.Text);
    // Los "topicos" vienen anidados.
    for (const sub of (t && t.Topics) || []) {
      if (resultados.length >= maximo) break;
      if (sub && sub.FirstURL) anadir(sub.Text, sub.FirstURL, sub.Text);
    }
  }
  return resultados.slice(0, maximo);
}

async function accionWebBuscar(cuerpo) {
  const consulta = String(cuerpo.consulta || "").trim();
  if (!consulta) return { ok: false, error: "consulta vacia" };
  const maximo = entero(cuerpo.max_resultados, 5, 1, 20);
  // El orden es el del enunciado: si hay clave de Brave, Brave manda; si no,
  // se prueban los proveedores SIN clave:
  //   1. GitHub, cuando la consulta habla de github o de PROYECTOS (la
  //      pregunta de la QA era justo esa: "proyectos de github que
  //      permitan hacer busquedas de personas").
  //   2. Wikipedia (su API no necesita clave).
  //   3. La respuesta instantanea de DuckDuckGo (tampoco necesita clave).
  //   4. DuckDuckGo lite al final: su pagina responde con un reto
  //      anti-bot y normalmente no sirve para nada.
  const minusculas = consulta.toLowerCase();
  const pareceDeProyectos =
    minusculas.includes("github") ||
    minusculas.includes("proyecto") ||
    minusculas.includes("project") ||
    minusculas.includes("repositorio") ||
    minusculas.includes("repository") ||
    minusculas.includes("herramienta") ||
    minusculas.includes("tool") ||
    minusculas.includes("libreria") ||
    minusculas.includes("library");
  let resultados = await buscarBrave(consulta, maximo);
  if (!resultados.length && pareceDeProyectos) {
    resultados = resultados.concat(await buscarGithub(consulta, maximo));
  }
  if (!resultados.length) {
    resultados = resultados.concat(await buscarWikipedia(consulta, maximo));
  }
  if (!resultados.length) {
    resultados = resultados.concat(
      await buscarDuckduckgoInstantanea(consulta, maximo),
    );
  }
  if (!resultados.length) {
    resultados = resultados.concat(await buscarDuckduckgo(consulta, maximo));
  }
  if (!resultados.length) {
    return {
      ok: false,
      error:
        "no hay ningun motor de busqueda disponible. Configura la variable " +
        "MSN_AI_WEB_SEARCH_KEY (Brave) para buscar en internet, o dile al " +
        "usuario que no hay busqueda configurada.",
    };
  }
  return { ok: true, resultados };
}

async function accionWebExtraer(cuerpo) {
  const url = String(cuerpo.url || "").trim();
  if (!url.startsWith("http://") && !url.startsWith("https://")) {
    return { ok: false, error: "url invalida" };
  }
  // OWASP A10: no se descarga nada que este en la red local.
  const permiso = await urlDeInternet(url);
  if (!permiso.permitido) {
    return { ok: false, error: permiso.motivo };
  }
  const [texto, error] = await descargar(url, {}, MAXIMO_BYTES_WEB, TIEMPO_LIMITE_WEB);
  if (texto === null) return { ok: false, error };
  return {
    ok: true,
    url,
    titulo: extraerTitulo(texto),
    contenido: textoPlano(texto),
  };
}

/** El despachador de /api/web. */
async function accionWeb(cuerpo) {
  const accion = String(cuerpo.accion || "");
  if (accion === "buscar") return accionWebBuscar(cuerpo);
  if (accion === "extraer") return accionWebExtraer(cuerpo);
  return { ok: false, error: "accion desconocida" };
}

// ------------------------------------------------------------------
// La calculadora (las mismas reglas que en el navegador)
// ------------------------------------------------------------------

const CONSTANTES_CALCULO = { PI: Math.PI, E: Math.E };

/** Las funciones de la calculadora (las mismas que en el navegador). */
function funcionesCalculo() {
  return {
    sqrt: Math.sqrt,
    abs: Math.abs,
    round: (x) => Math.floor(x + 0.5),
    floor: Math.floor,
    ceil: Math.ceil,
    min: (...args) => Math.min(...args),
    max: (...args) => Math.max(...args),
    pow: (base, exponente) => base ** exponente,
    log: Math.log,
    log10: Math.log10,
    ln: Math.log,
    exp: Math.exp,
    sin: Math.sin,
    cos: Math.cos,
    tan: Math.tan,
  };
}

/**
 * Evalua una expresion matematica (la misma sintaxis que el cliente).
 *
 * @param {string} expresion - La expresion
 * @returns {number} El resultado
 */
function calcular(expresion) {
  const fuente = String(expresion || "")
    .replace(/\s+/g, "")
    .replace(/×/g, "*")
    .replace(/÷/g, "/")
    .replace(/[−–]/g, "-")
    // La "x" como signo de multiplicar SOLO se cambia cuando separa
    // numeros ("3x4"): si no, "max(3,9)" se volveria "ma*(3,9)".
    .replace(/(\d|\))\s*[xX]\s*(\d|\()/g, "$1*$2");
  if (!fuente) throw new Error("La expresion esta vacia");
  if (fuente.length > 400) throw new Error("La expresion es demasiado larga");
  if (!/^[0-9A-Za-z_+\-*/%^().,]*$/.test(fuente)) {
    throw new Error("La expresion solo admite numeros y operadores");
  }

  const funciones = funcionesCalculo();
  let indice = 0;
  const mirar = () => fuente[indice];
  const comer = (caracter) => {
    if (fuente[indice] === caracter) {
      indice++;
      return true;
    }
    return false;
  };
  const numero = () => {
    const encontrado = /^[0-9]*\.?[0-9]+(?:e[+-]?[0-9]+)?/i.exec(fuente.slice(indice));
    if (!encontrado) throw new Error(`No se esperaba "${mirar() || "fin"}"`);
    indice += encontrado[0].length;
    return parseFloat(encontrado[0]);
  };
  const identificador = () => {
    const encontrado = /^[A-Za-z_][A-Za-z0-9_]*/.exec(fuente.slice(indice));
    if (!encontrado) return "";
    indice += encontrado[0].length;
    return encontrado[0];
  };

  // expresion := termino (('+'|'-') termino)*
  function parseExpresion() {
    let v = parseTermino();
    for (;;) {
      if (comer("+")) v += parseTermino();
      else if (comer("-")) v -= parseTermino();
      else return v;
    }
  }
  // termino := factor (('*'|'/'|'%') factor)*
  function parseTermino() {
    let v = parseFactor();
    for (;;) {
      if (comer("*")) v *= parseFactor();
      else if (comer("/")) v /= parseFactor();
      else if (comer("%")) v %= parseFactor();
      else return v;
    }
  }
  // factor := unario ('^' factor)?     (asociatividad a la derecha)
  function parseFactor() {
    const base = parseUnario();
    if (comer("^")) return base ** parseFactor();
    return base;
  }
  // unario := ('+'|'-') unario | primario
  function parseUnario() {
    if (comer("+")) return parseUnario();
    if (comer("-")) return -parseUnario();
    return parsePrimario();
  }
  // primario := numero | '(' expresion ')' | nombre '(' args ')' | nombre
  function parsePrimario() {
    if (comer("(")) {
      const v = parseExpresion();
      if (!comer(")")) throw new Error("Falta un parentesis de cierre");
      return v;
    }
    if (/[0-9.]/.test(mirar() || "")) return numero();
    const nombre = identificador();
    if (!nombre) throw new Error(`No se esperaba "${mirar() || "fin"}"`);
    const clave = nombre.toUpperCase();
    if (Object.prototype.hasOwnProperty.call(CONSTANTES_CALCULO, clave)) {
      return CONSTANTES_CALCULO[clave];
    }
    if (funciones[nombre]) {
      if (!comer("(")) {
        throw new Error(`La funcion ${nombre} necesita parentesis`);
      }
      const args = [];
      if (!comer(")")) {
        for (;;) {
          args.push(parseExpresion());
          if (comer(",")) continue;
          if (comer(")")) break;
          throw new Error("Falta un parentesis de cierre");
        }
      }
      return funciones[nombre](...args);
    }
    throw new Error(`No se conoce "${nombre}"`);
  }

  const resultado = parseExpresion();
  if (indice < fuente.length) {
    throw new Error(`Sobra texto: "${fuente.slice(indice)}"`);
  }
  if (!Number.isFinite(resultado)) {
    throw new Error("El resultado no es un numero finito");
  }
  // Redondeo para que 0.1+0.2 no salga como 0.30000000000000004.
  return Math.round(resultado * 1e10) / 1e10;
}

/** La fecha y la hora de ahora (en ISO, en local y la zona). */
function horaActual() {
  const ahora = new Date();
  const dias = [
    "lunes",
    "martes",
    "miercoles",
    "jueves",
    "viernes",
    "sabado",
    "domingo",
  ];
  const dos = (n) => String(n).padStart(2, "0");
  const minutos = -ahora.getTimezoneOffset();
  const zona = `UTC${minutos >= 0 ? "+" : "-"}${dos(
    Math.floor(Math.abs(minutos) / 60),
  )}:${dos(Math.abs(minutos) % 60)}`;
  return {
    iso: ahora.toISOString(),
    local:
      `${dos(ahora.getDate())}/${dos(ahora.getMonth() + 1)}/${ahora.getFullYear()} ` +
      `${dos(ahora.getHours())}:${dos(ahora.getMinutes())}:${dos(ahora.getSeconds())}`,
    zona,
    dia_semana: dias[(ahora.getDay() + 6) % 7],
  };
}

/** Los modelos de Ollama (lista vacia si no responde: no es un error). */
async function listarModelosOllama() {
  const [texto] = await descargar(
    URL_OLLAMA.replace(/\/+$/, "") + "/api/tags",
    {},
    MAXIMO_BYTES_WEB,
    TIEMPO_LIMITE_OLLAMA,
  );
  if (texto === null) return [];
  let datos;
  try {
    datos = JSON.parse(texto);
  } catch {
    return [];
  }
  const modelos = [];
  for (const modelo of (datos && datos.models) || []) {
    if (!modelo || typeof modelo !== "object") continue;
    const capacidades = Array.isArray(modelo.capabilities) ? modelo.capabilities : [];
    modelos.push({
      nombre: String(modelo.name || modelo.model || ""),
      tamano: Number.isInteger(modelo.size) ? modelo.size : null,
      capacidades: capacidades.map((capacidad) => String(capacidad)),
    });
  }
  return modelos;
}

// ------------------------------------------------------------------
// NUESTRO servidor MCP (JSON-RPC 2.0)
// ------------------------------------------------------------------
//
// Las herramientas que el servidor SI puede hacer sin el navegador.
// Los argumentos van en "snake_case" y los esquemas son JSON Schema
// ("type"/"properties"/"required"), como espera cualquier cliente MCP.

const HERRAMIENTAS_MCP = [
  {
    name: "hora_actual",
    description:
      "Devuelve la fecha y la hora de ahora: en ISO 8601 (UTC) y en hora " +
      "local, con la zona horaria. Usa esta herramienta cuando la " +
      "pregunta dependa del momento actual (hoy, ahora, esta semana). " +
      "NO calcules la fecha de memoria: no sabes la de hoy.",
    inputSchema: { type: "object", properties: {}, required: [] },
  },
  {
    name: "calcular",
    description:
      "Calcula una expresion matematica y devuelve el resultado. Admite " +
      "+ - * / % ^ y parentesis, y las funciones sqrt, abs, round, floor, " +
      "ceil, min, max, pow, log, log10, ln, exp, sin, cos y tan.",
    inputSchema: {
      type: "object",
      properties: {
        expresion: {
          type: "string",
          description:
            "La expresion a calcular (numeros, operadores y parentesis).",
        },
      },
      required: ["expresion"],
    },
  },
  {
    name: "listar_modelos",
    description:
      "Devuelve la lista de modelos disponibles en el servidor de Ollama, " +
      "con su tamano y sus capacidades declaradas.",
    inputSchema: { type: "object", properties: {}, required: [] },
  },
  {
    name: "listar_archivos",
    description:
      "Lista los ficheros y las carpetas de una carpeta del espacio de " +
      "trabajo del usuario. Usa esta herramienta antes de leer o buscar: " +
      "te dice como se llaman los ficheros y cuanto miden.",
    inputSchema: {
      type: "object",
      properties: {
        ruta: {
          type: "string",
          description: "La carpeta que hay que listar (vacia = la raiz).",
        },
        max_entradas: {
          type: "number",
          description:
            "Cuantas entradas devolver como maximo (por defecto 200).",
        },
      },
      required: [],
    },
  },
  {
    name: "leer_archivo",
    description:
      "Lee un fichero de texto del espacio de trabajo del usuario y " +
      "devuelve su contenido. Si el fichero es binario, no se puede leer.",
    inputSchema: {
      type: "object",
      properties: {
        ruta: {
          type: "string",
          description: "El fichero que hay que leer.",
        },
        desde: {
          type: "number",
          description: "Desde que byte empezar (por defecto 0).",
        },
        max_bytes: {
          type: "number",
          description: "Cuantos bytes leer como maximo (por defecto 200000).",
        },
      },
      required: ["ruta"],
    },
  },
  {
    name: "escribir_archivo",
    description:
      "Escribe un fichero de texto en el espacio de trabajo del usuario " +
      "(crea las carpetas que falten). Sirve para guardar resultados, " +
      "notas o codigo que el usuario le ha pedido.",
    inputSchema: {
      type: "object",
      properties: {
        ruta: {
          type: "string",
          description: "El fichero que hay que escribir.",
        },
        contenido: {
          type: "string",
          description: "El texto que hay que escribir.",
        },
      },
      required: ["ruta", "contenido"],
    },
  },
  {
    name: "buscar_en_archivos",
    description:
      "Busca un texto en los ficheros del espacio de trabajo del usuario " +
      "y devuelve las coincidencias con su fichero y su numero de linea.",
    inputSchema: {
      type: "object",
      properties: {
        consulta: {
          type: "string",
          description: "El texto que hay que buscar.",
        },
        ruta: {
          type: "string",
          description: "Donde buscar (vacia = la raiz).",
        },
        max_resultados: {
          type: "number",
          description:
            "Cuantas coincidencias devolver como maximo (por defecto 50).",
        },
      },
      required: ["consulta"],
    },
  },
  {
    name: "buscar_en_chats",
    description:
      "Busca un texto en los chats guardados del usuario y devuelve los " +
      "chats donde aparece (con un fragmento de la coincidencia).",
    inputSchema: {
      type: "object",
      properties: {
        consulta: {
          type: "string",
          description: "El texto que hay que buscar.",
        },
        max_resultados: {
          type: "number",
          description:
            "Cuantos chats devolver como maximo (por defecto 50).",
        },
      },
      required: ["consulta"],
    },
  },
  {
    name: "leer_chat",
    description:
      "Devuelve un chat guardado del usuario con su titulo, su modelo y " +
      "sus mensajes (con su papel: user o assistant).",
    inputSchema: {
      type: "object",
      properties: {
        chat_id: {
          type: "string",
          description: "El identificador del chat (lo da listar_chats).",
        },
      },
      required: ["chat_id"],
    },
  },
  {
    name: "listar_chats",
    description:
      "Devuelve la lista de los chats guardados del usuario " +
      "(identificador, titulo, modelo y numero de mensajes).",
    inputSchema: { type: "object", properties: {}, required: [] },
  },
  {
    name: "buscar_web",
    description:
      "Busca en internet y devuelve los resultados (titulo, direccion y un " +
      "resumen). Usa esta herramienta para informacion que no esta en el " +
      "conocimiento del modelo.",
    inputSchema: {
      type: "object",
      properties: {
        consulta: {
          type: "string",
          description: "Lo que hay que buscar.",
        },
        max_resultados: {
          type: "number",
          description:
            "Cuantos resultados devolver como maximo (por defecto 5).",
        },
      },
      required: ["consulta"],
    },
  },
  {
    name: "extraer_web",
    description:
      "Descarga una pagina y devuelve su texto plano (sin etiquetas ni " +
      "codigo). Usa esta herramienta despues de buscar_web para leer la " +
      "pagina entera.",
    inputSchema: {
      type: "object",
      properties: {
        url: {
          type: "string",
          description: "La direccion de la pagina (http o https).",
        },
      },
      required: ["url"],
    },
  },
];

/** La version del repositorio (el fichero VERSION). */
function versionDelRepo() {
  const candidatos = [
    new URL("../VERSION", import.meta.url),
    join(ROOT, "VERSION"),
    join(process.cwd(), "VERSION"),
  ];
  for (const candidato of candidatos) {
    try {
      const texto = readFileSync(candidato, "utf8").trim();
      if (texto) return texto;
    } catch {
      /* siguiente candidato */
    }
  }
  return "0.0.0";
}

/** La respuesta sin la envoltura "ok" (para el texto de MCP). */
function sinOk(respuesta) {
  const copia = {};
  for (const clave of Object.keys(respuesta)) {
    if (clave === "ok") continue;
    copia[clave] = respuesta[clave];
  }
  return copia;
}

/**
 * Ejecuta UNA herramienta.
 *
 * El texto es SIEMPRE una cadena (nunca un objeto): es lo que espera un
 * cliente MCP.
 *
 * @param {string} nombre - El nombre de la herramienta
 * @param {object} argumentos - Los argumentos
 * @returns {Promise<[string|null, string|null]>} [texto, error]
 */
async function ejecutarHerramientaMcp(nombre, argumentos) {
  if (nombre === "hora_actual") {
    return [JSON.stringify(horaActual()), null];
  }
  if (nombre === "calcular") {
    try {
      return [formatoNumero(calcular(argumentos.expresion)), null];
    } catch (exc) {
      return [null, exc && exc.message ? exc.message : "expresion invalida"];
    }
  }
  if (nombre === "listar_modelos") {
    return [JSON.stringify(await listarModelosOllama()), null];
  }
  if (nombre === "listar_archivos") {
    const respuesta = accionListar(argumentos);
    if (!respuesta.ok) return [null, respuesta.error || "error"];
    return [JSON.stringify(sinOk(respuesta)), null];
  }
  if (nombre === "leer_archivo") {
    const respuesta = accionLeer(argumentos);
    if (!respuesta.ok) return [null, respuesta.error || "error"];
    return [JSON.stringify(sinOk(respuesta)), null];
  }
  if (nombre === "escribir_archivo") {
    // Por MCP NO hace falta el permiso: el usuario ha pedido al servidor
    // MCP esta herramienta explicitamente (es su maquina).
    const respuesta = accionEscribir({ ...argumentos, permitido: true });
    if (!respuesta.ok) return [null, respuesta.error || "error"];
    return [JSON.stringify(sinOk(respuesta)), null];
  }
  if (nombre === "buscar_en_archivos") {
    const respuesta = accionBuscar(argumentos);
    if (!respuesta.ok) return [null, respuesta.error || "error"];
    return [JSON.stringify(sinOk(respuesta)), null];
  }
  if (nombre === "buscar_en_chats") {
    const consulta = String(argumentos.consulta || "").trim();
    if (!consulta) return [null, "consulta vacia"];
    const maximo = entero(argumentos.max_resultados, 50, 1, MAXIMO_RESULTADOS);
    return [JSON.stringify(buscarEnChats(consulta, maximo)), null];
  }
  if (nombre === "leer_chat") {
    const chat = chatCompleto(argumentos.chat_id);
    if (!chat) return [null, "chat no encontrado"];
    return [JSON.stringify(chat), null];
  }
  if (nombre === "listar_chats") {
    return [JSON.stringify(resumenDeChats()), null];
  }
  if (nombre === "buscar_web") {
    const respuesta = await accionWebBuscar(argumentos);
    if (!respuesta.ok) return [null, respuesta.error || "error"];
    return [JSON.stringify(sinOk(respuesta)), null];
  }
  if (nombre === "extraer_web") {
    const respuesta = await accionWebExtraer(argumentos);
    if (!respuesta.ok) return [null, respuesta.error || "error"];
    return [JSON.stringify(sinOk(respuesta)), null];
  }
  return [null, `herramienta no encontrada: ${nombre}`];
}

/**
 * Atiende una llamada JSON-RPC 2.0.
 *
 * Devuelve null si es una notificacion: las notificaciones no se
 * contestan (asi lo dice el JSON-RPC 2.0).
 *
 * @param {object} cuerpo - La peticion
 * @returns {object|null} La respuesta
 */
function responderMcp(cuerpo) {
  // El "id" se normaliza a null si no hay: una peticion con "id":null y
  // otra sin "id" son distintas en JSON-RPC, pero la respuesta tiene que
  // llevar SIEMPRE un "id" (Python pone null).
  const identificador = "id" in cuerpo ? cuerpo.id : null;
  const metodo = String(cuerpo.method || "");
  const error = (codigo, mensaje) => ({
    jsonrpc: "2.0",
    id: identificador,
    error: { code: codigo, message: mensaje },
  });

  // Sin "id" es una NOTIFICACION: el JSON-RPC 2.0 dice que no se contesta
  // nada. Se comprueba antes de todo para que los dos servidores hagan lo
  // mismo con "notifications/initialized" y con cualquier otra.
  if (!("id" in cuerpo)) return null;

  if (metodo === "initialize") {
    return {
      jsonrpc: "2.0",
      id: identificador,
      result: {
        protocolVersion: VERSION_PROTOCOLO_MCP,
        capabilities: { tools: {} },
        serverInfo: { name: NOMBRE_SERVIDOR_MCP, version: versionDelRepo() },
      },
    };
  }
  if (metodo === "tools/list") {
    return { jsonrpc: "2.0", id: identificador, result: { tools: HERRAMIENTAS_MCP } };
  }
  if (metodo === "tools/call") {
    const parametros =
      cuerpo.params && typeof cuerpo.params === "object" ? cuerpo.params : {};
    const nombre = String(parametros.name || "");
    const argumentos =
      parametros.arguments && typeof parametros.arguments === "object"
        ? parametros.arguments
        : {};
    return Promise.resolve(ejecutarHerramientaMcp(nombre, argumentos)).then(
      ([texto, fallo]) => {
        if (fallo !== null) return error(-32601, fallo);
        return {
          jsonrpc: "2.0",
          id: identificador,
          result: { content: [{ type: "text", text: texto }], isError: false },
        };
      },
    );
  }
  if (metodo === "ping") {
    return { jsonrpc: "2.0", id: identificador, result: {} };
  }
  return error(-32601, `metodo no soportado: ${metodo}`);
}

/**
 * Un numero como texto, igual que en Python.
 *
 * @param {number} valor - El numero
 * @returns {string} El numero
 */
function formatoNumero(valor) {
  if (typeof valor !== "number" || !Number.isFinite(valor)) return String(valor);
  return String(valor);
}

// ------------------------------------------------------------------
// El CLIENTE MCP (el proxy hacia los servidores MCP de otras apps)
// ------------------------------------------------------------------

/**
 * Reenvia una llamada JSON-RPC a un servidor MCP configurado.
 *
 * ¿Por que la lista de servidores viene en el cuerpo?
 * Porque el navegador es quien tiene la lista (el usuario la configuro
 * en los ajustes). El servidor NO busca la URL por su cuenta: si la URL
 * no esta en la lista, no se llama. Si se buscara, cualquier pagina
 * "cross-site" podria usar este servidor para mirar paginas internas
 * de la red del usuario (SSRF).
 *
 * @param {object} cuerpo - La peticion
 * @returns {Promise<object>} La respuesta
 */
async function accionMcpProxy(cuerpo) {
  const servidores = Array.isArray(cuerpo.servidores) ? cuerpo.servidores : [];
  const pedido = String(cuerpo.servidor || "");
  let elegido = null;
  for (const servidor of servidores) {
    if (!servidor || typeof servidor !== "object") continue;
    if (
      pedido &&
      (pedido === String(servidor.nombre || "") ||
        pedido === String(servidor.url || ""))
    ) {
      elegido = servidor;
      break;
    }
  }
  if (!elegido) return { ok: false, error: "servidor MCP no configurado" };
  const url = String(elegido.url || "").trim();
  if (!url.startsWith("http://") && !url.startsWith("https://")) {
    return { ok: false, error: "url invalida" };
  }

  const cabeceras = {
    "Content-Type": "application/json",
    Accept: "application/json",
  };
  const extra = elegido.cabeceras;
  if (extra && typeof extra === "object") {
    for (const clave of Object.keys(extra)) {
      const valor = extra[clave];
      if (typeof valor === "string" || typeof valor === "number") {
        cabeceras[clave] = String(valor);
      }
    }
  }

  const peticion = {
    jsonrpc: "2.0",
    id: cuerpo.id === undefined || cuerpo.id === null ? 1 : cuerpo.id,
    method: String(cuerpo.method || ""),
  };
  if (cuerpo.params && typeof cuerpo.params === "object") {
    peticion.params = cuerpo.params;
  }

  const [texto, error] = await descargar(
    url,
    cabeceras,
    MAXIMO_BYTES_PROXY,
    TIEMPO_LIMITE_MCP,
    false,
    "POST",
    JSON.stringify(peticion),
    "no se pudo contactar con el servidor MCP",
  );
  if (texto === null) return { ok: false, error };
  let respuesta;
  try {
    respuesta = JSON.parse(texto);
  } catch {
    return { ok: false, error: "respuesta invalida del servidor MCP" };
  }
  // La respuesta se devuelve TAL CUAL (es la respuesta JSON-RPC del otro
  // servidor), como con "/api/mcp". Solo los fallos LOCALES (el servidor no
  // esta configurado, la URL no vale, no se pudo contactar) usan la
  // envoltura {"ok":false,"error":"..."}.
  return respuesta;
}

/**
 * Atiende las cuatro rutas de las herramientas.
 *
 * @param {object} req - Peticion de Node
 * @param {object} res - Respuesta de Node
 * @param {string} urlPath - Ruta de la peticion
 * @param {string} [hostServidor] - A donde esta atado el servidor
 * @returns {boolean} True si la peticion era de las herramientas
 */
function manejarApiHerramientas(req, res, urlPath, hostServidor = "127.0.0.1") {
  if (!RUTAS_HERRAMIENTAS.includes(urlPath)) return false;
  // Solo el POST usa las herramientas (igual que en Python): el GET y el
  // HEAD caen en el servidor de ficheros y responden como cualquier otra
  // ruta que no es publica.
  if (req.method !== "POST") return false;

  const responder = (status, cuerpo, cabeceras = {}) => {
    res.writeHead(status, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      // OWASP A05: cabeceras de seguridad en TODAS las respuestas.
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "SAMEORIGIN",
      "Referrer-Policy": "no-referrer",
      ...cabeceras,
    });
    res.end(cuerpo);
  };

  // OWASP A01 (CSRF): las herramientas dan acceso a los ficheros y a los
  // chats del usuario, asi que tienen la MISMA proteccion que la API de
  // los chats (misma funcion, mismo mensaje de error).
  if (!origenPermitido(req, hostServidor)) {
    console.warn(
      `⚠️ [Herramientas] peticion rechazada desde el origen ${req.headers.origin}`,
    );
    responder(403, '{"error":"origen no permitido"}');
    return true;
  }

  const cabecerasCORS = {
    "Access-Control-Allow-Origin": req.headers.origin || "http://localhost",
    Vary: "Origin",
  };
  const limite =
    urlPath === RUTA_ARCHIVOS ? LIMITE_CUERPO_ARCHIVOS : LIMITE_CUERPO_HERRAMIENTAS;

  let cuerpo = "";
  let tamano = 0;
  let demasiadoGrande = false;
  req.on("data", (trozo) => {
    tamano += trozo.length;
    if (tamano > limite) {
      demasiadoGrande = true;
      return; // se sigue leyendo, pero ya no se guarda nada
    }
    cuerpo += trozo;
  });
  req.on("end", async () => {
    if (demasiadoGrande) {
      responder(413, '{"error":"demasiado grande"}', cabecerasCORS);
      return;
    }
    let datos;
    try {
      datos = JSON.parse(cuerpo);
    } catch {
      responder(400, '{"error":"json invalido"}', cabecerasCORS);
      return;
    }
    if (!datos || typeof datos !== "object" || Array.isArray(datos)) {
      responder(400, '{"error":"json invalido"}', cabecerasCORS);
      return;
    }

    let respuesta = null;
    if (urlPath === RUTA_ARCHIVOS) respuesta = accionArchivos(datos);
    else if (urlPath === RUTA_WEB) respuesta = await accionWeb(datos);
    else if (urlPath === RUTA_MCP) respuesta = await responderMcp(datos);
    else respuesta = await accionMcpProxy(datos);

    if (respuesta === null || respuesta === undefined) {
      // Es una notificacion del JSON-RPC: no se contesta nada.
      res.writeHead(202, { "Content-Length": 0, ...cabecerasCORS });
      res.end();
      return;
    }
    responder(200, JSON.stringify(respuesta), cabecerasCORS);
  });
  return true;
}

function send(res, status, body, headers = {}) {
  res.writeHead(status, {
    "Content-Type": "text/plain; charset=utf-8",
    // OWASP A05: cabeceras de seguridad en TODAS las respuestas.
    //
    // - X-Content-Type-Options: el navegador no interpreta un fichero como
    //   HTML si el servidor dice que es otra cosa.
    // - X-Frame-Options: la app no se puede embeber en un iframe de otro
    //   sitio (clickjacking).
    // - Referrer-Policy: no se manda la direccion de la app a los servidores
    //   externos (la app carga marked, DOMPurify y highlight.js de un CDN).
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "SAMEORIGIN",
    "Referrer-Policy": "no-referrer",
    ...headers,
  });
  res.end(body);
}

// E48: API de los chats (ver la nota de CHATS_FILE).

const server = createServer((req, res) => {
  let urlPath;
  try {
    urlPath = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  } catch {
    send(res, 400, "Peticion invalida");
    return;
  }

  // --- E48: los chats se guardan tambien en el disco -------------------------
  if (manejarApiChats(req, res, urlPath, HOST)) return;

  // --- E87: las herramientas (ficheros, web y MCP) --------------------------
  if (manejarApiHerramientas(req, res, urlPath, HOST)) return;

  if (urlPath.endsWith("/")) urlPath += "index.html";

  // E44: Chrome DevTools busca este fichero al abrir la pagina para poder
  // conectar sus herramientas. Si no existe, el navegador lo pide y recibe
  // un 404 que aparece en la consola del usuario como un error de la app
  // (no lo es). Se responde con un JSON vacio y ya esta.
  if (urlPath === "/.well-known/appspecific/com.chrome.devtools.json") {
    send(res, 200, "{}", { "Content-Type": "application/json; charset=utf-8" });
    return;
  }

  // OWASP A01: solo se sirven los recursos que la app necesita.
  //
  // Antes se servia el proyecto entero: eso exponia por el puerto los
  // chats exportados del usuario (tmp_msn/), los registros de las pruebas,
  // los repositorios clonados (tmp_msn/bases/) y el codigo fuente
  // (tests/, tools/, docker/). En Docker el servidor esta atado a 0.0.0.0
  // (para poder abrirlo desde otro equipo), asi que eso era legible desde
  // la red local.
  if (!esRecursoPublico(urlPath)) {
    send(res, 404, `No encontrado: ${urlPath}`);
    return;
  }

  // Impide salir del directorio servido (path traversal).
  const target = resolve(join(ROOT, normalize(urlPath)));
  if (target !== ROOT && !target.startsWith(ROOT + sep)) {
    send(res, 403, "Acceso denegado");
    return;
  }

  // OWASP A01: no se sirven los ficheros ocultos del proyecto.
  //
  // El servidor sirve el proyecto entero, y el proyecto tiene dentro el
  // repositorio git (.git/config con el remoto, .git/HEAD, los hooks...), el
  // .env con las claves del usuario y los ficheros de diagnostico. Todo eso
  // es informacion que no debe salir por el puerto del servidor.
  //
  // Se comprueba cada segmento de la ruta: si alguno es un directorio
  // oculto (.git, .env, .ssh...), se deniega el acceso entero.
  const segmentos = urlPath.split("/").filter(Boolean);
  const haySegmentoOculto = segmentos.some(
    (s) => s.startsWith(".") && s !== "." && s !== "..",
  );
  if (haySegmentoOculto) {
    send(res, 403, "Acceso denegado");
    return;
  }

  let stat;
  try {
    stat = statSync(target);
    if (stat.isDirectory()) {
      send(res, 403, "Acceso denegado");
      return;
    }
  } catch {
    send(res, 404, `No encontrado: ${urlPath}`);
    return;
  }

  const type = MIME[extname(target).toLowerCase()] || "application/octet-stream";
  res.writeHead(200, {
    "Content-Type": type,
    "Content-Length": stat.size,
    // Sin cache: el lanzador regenera host-info.json en cada arranque y la
    // app lo pide con cache:"no-store".
    "Cache-Control": "no-cache",
    // OWASP A05: cabeceras de seguridad (ver send()).
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "SAMEORIGIN",
    "Referrer-Policy": "no-referrer",
  });
  createReadStream(target).pipe(res);
});

server.listen(PORT, HOST, () => {
  console.log(`   📗 Servidor Node.js en http://localhost:${PORT}`);
  console.log(`   📂 Sirviendo: ${ROOT}`);
  console.log(`   🔒 Escuchando solo en: ${HOST}`);
  console.log(`   💾 Chats en disco: ${CHATS_FILE}`);
});

server.on("error", (err) => {
  console.error(
    `❌ No se pudo iniciar el servidor Node.js en el puerto ${PORT}:`,
    err.message,
  );
  process.exit(1);
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
  });
}

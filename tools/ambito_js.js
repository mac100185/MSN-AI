/**
 * Analizador de ambito en JavaScript, basado en tree-sitter.
 *
 * POR QUE EXISTE (y por que no se hace con expresiones regulares):
 *
 *   El revisor de codigo (tools/revisar_codigo.js) comprueba que toda
 *   variable usada dentro de un metodo este declarada en ese metodo. Es la
 *   comprobacion que atrapa el bug de la ronda E69 (`index` en vez de
 *   `messageIndex`: un ReferenceError que abortaba la ronda entera).
 *
 *   La primera version de esa comprobacion limpiaba las cadenas, las
 *   plantillas y los comentarios con EXPRESIONES REGULARES. Eso funciona
 *   casi siempre, pero falla en dos casos que aparecieron en la misma ronda:
 *
 *     - una EXPRESION REGULAR (`/\\r\\n?/g`) no se limpiaba, y la `n` de
 *       "\\n" parecia una variable sin declarar;
 *     - los parametros de una flecha con parentesis anidados
 *       (`.catch((err) => { ... })`) no se detectaban, y `err` parecia
 *       una variable sin declarar.
 *
 *   Los dos eran FALSOS POSITIVOS: el revisor avisaba de errores que no
 *   existian, que es la forma mas dana de perder la confianza en una
 *   herramienta de revision (si avisa de todo, no avisa de nada).
 *
 *   Aqui NO se adivina: se PARSEA. tree-sitter (el mismo motor que usa el
 *   editor Zed) da el arbol sintactico real, asi que se sabe exactamente
 *   que es una cadena, que es un comentario, que es una expresion regular
 *   y que es un identificador. Y el ambito (que variable esta declarada
 *   donde) tambien sale del arbol, no de contar llaves.
 *
 * DOS DETALLES IMPORTANTES (los dos se pagaron con un falso positivo):
 *
 *   1. tree-sitter crea un objeto NUEVO cada vez que se navega por
 *      `parent` o `childForFieldName`. Comparar con `===` NO funciona:
 *      hay que comparar el `id` del nodo.
 *
 *   2. Se analiza el FICHERO ENTERO, no un metodo recortado. Un metodo
 *      suelto (`renderMarkdownSafe(markdown) { ... }`) NO es JavaScript
 *      valido fuera de una clase, y tree-sitter lo parsea con errores:
 *      los ambitos salen mal y todo parece sin declarar. Ademas, un
 *      metodo puede usar una constante del ambito exterior (por ejemplo
 *      `MSNAI`), y eso solo se ve analizando el fichero completo.
 *
 * REQUISITOS:
 *   - Node 18+ (import dinamico).
 *   - El runtime de tree-sitter en vendor/tree-sitter/ y la gramatica de
 *     JavaScript. Son los mismos ficheros que usa la app: no se descarga
 *     nada nuevo.
 *
 * USO:
 *   const { crearAnalizador } = require("./ambito_js.js");
 *   const ana = await crearAnalizador();
 *   const fallos = ana.variablesSinDeclarar(codigo, ["nombreDeMetodo"]);
 */
"use strict";

const path = require("path");
const { pathToFileURL } = require("url");

const REPO = path.join(__dirname, "..");
const VENDOR = path.join(REPO, "vendor", "tree-sitter");

let promesaRuntime = null;

/**
 * Los nombres que JS resuelve por su cuenta (globales del navegador y del
 * lenguaje). Un uso de uno de estos NO es un ReferenceError.
 *
 * La lista no tiene que ser exhaustiva: un global que no este sale como
 * "sin declarar", que es un AVISO, no un error.
 */
const GLOBALES = new Set([
  "window", "document", "console", "navigator", "location", "history",
  "localStorage", "sessionStorage", "indexedDB", "fetch", "setTimeout",
  "setInterval", "clearTimeout", "clearInterval", "requestAnimationFrame",
  "cancelAnimationFrame", "requestIdleCallback", "queueMicrotask",
  "structuredClone", "performance", "crypto", "alert", "confirm", "prompt",
  "self", "globalThis", "top", "parent", "frames", "screen",
  "devicePixelRatio", "innerWidth", "innerHeight", "outerWidth", "outerHeight",
  "scrollTo", "scrollBy", "getComputedStyle", "matchMedia", "CustomEvent",
  "Event", "EventTarget", "MessageChannel", "MessagePort", "Worker",
  "Notification", "caches", "Blob", "File", "FileReader", "FormData",
  "Headers", "Request", "Response", "URL", "URLSearchParams", "TextEncoder",
  "TextDecoder", "AbortController", "AbortSignal", "DOMParser", "XMLHttpRequest",
  "Image", "Audio", "MutationObserver", "IntersectionObserver",
  "ResizeObserver", "Promise", "Symbol", "Proxy", "Reflect", "WeakRef",
  "FinalizationRegistry", "BigInt", "Intl", "Math", "JSON", "Object", "Array",
  "String", "Number", "Boolean", "Date", "RegExp", "Error", "TypeError",
  "RangeError", "SyntaxError", "Map", "Set", "WeakMap", "WeakSet", "ArrayBuffer",
  "Uint8Array", "Int8Array", "Uint16Array", "Int16Array", "Uint32Array",
  "Int32Array", "Float32Array", "Float64Array", "DataView", "parseInt",
  "parseFloat", "isNaN", "isFinite", "encodeURIComponent",
  "decodeURIComponent", "encodeURI", "decodeURI", "eval", "undefined", "NaN",
  "Infinity", "arguments", "super",
  // Librerias que la app carga con su propio <script> (o por import).
  "marked", "DOMPurify", "hljs", "pdfjsLib", "Tesseract",
  // Globales del navegador que no estan en la lista de arriba.
  "IDBKeyRange", "NodeFilter", "Range", "Selection", "Text", "Node",
  "Element", "HTMLElement", "HTMLInputElement", "HTMLTextAreaElement",
  "HTMLSelectElement", "HTMLAnchorElement", "HTMLButtonElement",
  "HTMLFormElement", "HTMLCanvasElement", "HTMLImageElement", "SVGElement",
  "DocumentFragment", "ShadowRoot", "CSSStyleSheet", "StyleSheet",
  "MediaQueryList", "StorageEvent", "PopStateEvent", "HashChangeEvent",
  "InputEvent", "KeyboardEvent", "MouseEvent", "PointerEvent", "WheelEvent",
  "FocusEvent", "DragEvent", "ClipboardEvent", "SubmitEvent", "UIEvent",
  "WorkerGlobalScope", "OffscreenCanvas", "Path2D", "ImageData",
  "ImageBitmap", "IntersectionObserverEntry", "ResizeObserverEntry",
  "DOMRect", "DOMRectReadOnly", "AbortController", "BroadcastChannel",
  "WebSocket", "XMLHttpRequestUpload", "FileSystemHandle", "WritableStream",
  "ReadableStream", "TransformStream", "CompressionStream",
  "DecompressionStream", "CountQueuingStrategy", "ByteLengthQueuingStrategy",
  "TextEncoderStream", "TextDecoderStream", "cryptoKey",
  // Globales estandar del lenguaje y de la plataforma.
  "btoa", "atob", "DOMException", "AggregateError", "Intl", "WebAssembly",
  "SharedArrayBuffer", "Atomics", "FinalizationRegistry", "WeakRef",
  "queueMicrotask", "reportError", "structuredClone", "navigator",
  "Intl", "Temporal",
]);

/** Nodos que son un nombre de PROPIEDAD: no son variables. */
const ES_PROPIEDAD = new Set([
  "property_identifier",
  "shorthand_property_identifier",
  "shorthand_property_identifier_pattern",
  "statement_identifier",
  "property_identifier_pattern",
]);

/**
 * Los nombres que DECLARA un PATRON de desestructuracion.
 *
 * En `const [a, b] = x` el patron es un `array_pattern` y sus hijos son
 * `identifier`. En `const { a, b } = x` el patron es un `object_pattern` y
 * sus hijos son `shorthand_property_identifier_pattern` (que NO son nodos
 * `identifier`: por eso hace falta tratarlos aparte).
 *
 * @param {object} patron - Nodo del patron
 * @returns {string[]} Los nombres declarados
 */
function nombresDePatron(patron) {
  const nombres = [];
  if (!patron) return nombres;
  const recorrer = (nodo) => {
    if (nodo.type === "identifier") {
      nombres.push(nodo.text);
      return;
    }
    if (
      nodo.type === "shorthand_property_identifier_pattern" ||
      nodo.type === "shorthand_property_identifier"
    ) {
      nombres.push(nodo.text);
      return;
    }
    for (const h of nodo.namedChildren) recorrer(h);
  };
  recorrer(patron);
  return nombres;
}

/** Nodos que introducen un ambito nuevo. */
const ES_FUNCION = new Set([
  "function_declaration",
  "function_expression",
  "generator_function",
  "arrow_function",
  "method_definition",
]);

/** Nodos cuyo cuerpo es un bloque con su propio ambito. */
const ES_BLOQUE = new Set([
  "statement_block",
  "for_statement",
  "for_in_statement",
  "catch_clause",
  "class_body",
]);

/**
 * Carga el runtime de tree-sitter y la gramatica de JavaScript.
 *
 * @returns {Promise<object|null>} El analizador, o null si no se pudo cargar
 */
async function crearAnalizador() {
  if (promesaRuntime) return promesaRuntime;
  promesaRuntime = (async () => {
    try {
      const mod = await import(
        pathToFileURL(path.join(VENDOR, "tree-sitter.js")).href
      );
      await mod.Parser.init();
      const lang = await mod.Language.load(
        path.join(VENDOR, "gramaticas", "tree-sitter-javascript.wasm")
      );
      const parser = new mod.Parser();
      parser.setLanguage(lang);
      return { mod, lang, parser };
    } catch (e) {
      console.warn(
        `⚠️  No se pudo cargar tree-sitter para el analisis de ambito: ${
          e && e.message ? e.message : e
        }`,
      );
      return null;
    }
  })();
  return promesaRuntime;
}

/** ¿Es el nodo `hijo` el que ocupa el campo `campo` de `padre`? */
const esCampo = (padre, campo, hijo) => {
  if (!padre || !padre.childForFieldName) return false;
  const v = padre.childForFieldName(campo);
  return !!v && v.id === hijo.id;
};

/**
 * Los nombres que un nodo DECLARA en su propio ambito.
 *
 * @param {object} nodo - Nodo del ambito
 * @returns {Set<string>} Los nombres
 */
function nombresPropios(nodo) {
  const nombres = new Set();

  // Parametros (de funcion, de metodo o de flecha).
  const params = nodo.childForFieldName("parameters");
  if (params) {
    for (const p of params.namedChildren) {
      if (p.type === "identifier") {
        nombres.add(p.text);
      } else if (p.type === "rest_pattern" || p.type === "array_pattern") {
        for (const id of p.descendantsOfType(["identifier"])) {
          nombres.add(id.text);
        }
      } else if (p.type === "assignment_pattern") {
        const izq = p.childForFieldName("left");
        if (izq && izq.type === "identifier") nombres.add(izq.text);
      }
    }
  }

  // El parametro de un `catch (e)`.
  if (nodo.type === "catch_clause") {
    const param = nodo.childForFieldName("parameter");
    if (param && param.type === "identifier") nombres.add(param.text);
  }

  // El `for (const x of ...)` declara `x` en el ambito del for.
  if (nodo.type === "for_statement" || nodo.type === "for_in_statement") {
    const izq = nodo.childForFieldName("left");
    if (izq) {
      if (izq.type === "identifier") {
        nombres.add(izq.text);
      } else if (
        izq.type === "lexical_declaration" ||
        izq.type === "variable_declaration"
      ) {
        for (const d of izq.namedChildren) {
          if (d.type === "variable_declarator") {
            const nombre = d.childForFieldName("name");
            if (!nombre) continue;
            if (nombre.type === "identifier") nombres.add(nombre.text);
            else {
              for (const id of nombresDePatron(nombre)) nombres.add(id);
            }
          }
        }
      } else {
        // El patron va DIRECTO (sin `const`): `for ([a, b] of x)`.
        for (const id of nombresDePatron(izq)) nombres.add(id);
      }
    }
  }

  // `let`/`const`/`var` y declaraciones de funcion o clase.
  for (const n of nodo.namedChildren) {
    if (n.type === "lexical_declaration" || n.type === "variable_declaration") {
      for (const d of n.namedChildren) {
        if (d.type === "variable_declarator") {
          const nombre = d.childForFieldName("name");
          if (!nombre) continue;
          if (nombre.type === "identifier") {
            nombres.add(nombre.text);
          } else {
            // Desestructuracion: `const { a, b } = x` declara a y b.
            for (const id of nombresDePatron(nombre)) nombres.add(id);
          }
        }
      }
    } else if (n.type === "function_declaration" || n.type === "class_declaration") {
      const nombre = n.childForFieldName("name");
      if (nombre && nombre.type === "identifier") nombres.add(nombre.text);
    } else if (n.type === "method_definition") {
      const nombre = n.childForFieldName("name");
      if (nombre && nombre.type === "identifier") nombres.add(nombre.text);
    }
  }

  return nombres;
}

/**
 * Recorre el arbol y construye los ambitos.
 *
 * Las claves son el `id` del nodo: tree-sitter crea un objeto nuevo en
 * cada navegacion, asi que un `Map` con el nodo como clave no serviria.
 *
 * @param {object} raiz - Nodo raiz
 * @returns {object} { ambitos: Map<id, ambito>, usos: [] }
 */
function analizarArbol(raiz) {
  const ambitos = new Map();
  const usos = [];

  const ambitoDe = (id, padre) => {
    if (!ambitos.has(id)) {
      ambitos.set(id, { padre, nombres: new Set() });
    }
    return ambitos.get(id);
  };

  const recorrer = (nodo, ambitoActual) => {
    // --- IDENTIFICADORES USADOS -------------------------------------
    if (nodo.type === "identifier" && !ES_PROPIEDAD.has(nodo.type)) {
      const padre = nodo.parent;
      const esUso = !(
        padre &&
        (esCampo(padre, "property", nodo) ||
          (padre.type === "pair" && esCampo(padre, "key", nodo)) ||
          (padre.type === "variable_declarator" && esCampo(padre, "name", nodo)) ||
          (padre.type === "assignment_pattern" && esCampo(padre, "left", nodo)) ||
          (padre.type === "catch_clause" && esCampo(padre, "parameter", nodo)) ||
          padre.type === "formal_parameters" ||
          padre.type === "import_statement" ||
          padre.type === "labeled_statement" ||
          padre.type === "break_statement" ||
          padre.type === "continue_statement" ||
          ((padre.type === "function_declaration" ||
            padre.type === "class_declaration" ||
            padre.type === "method_definition") &&
            esCampo(padre, "name", nodo)))
      );
      if (esUso) usos.push({ nodo, ambito: ambitoActual });
    }

    // --- AMBITOS ------------------------------------------------------
    if (ES_FUNCION.has(nodo.type)) {
      // El nombre de una funcion o metodo se declara en el ambito EXTERIOR
      // (es visible antes de su declaracion); los parametros, en el suyo.
      const ambitoNuevo = ambitoDe(nodo.id, ambitoActual);
      for (const n of nombresPropios(nodo)) ambitoNuevo.nombres.add(n);
      if (nodo.type === "method_definition") {
        const nombre = nodo.childForFieldName("name");
        if (nombre && ambitoActual) ambitoActual.nombres.add(nombre.text);
      } else {
        const nombre = nodo.childForFieldName("name");
        if (nombre && nombre.type === "identifier" && ambitoActual) {
          ambitoActual.nombres.add(nombre.text);
        }
      }
      for (const c of nodo.namedChildren) recorrer(c, ambitoNuevo);
      return;
    }

    if (ES_BLOQUE.has(nodo.type)) {
      const ambitoNuevo = ambitoDe(nodo.id, ambitoActual);
      for (const n of nombresPropios(nodo)) ambitoNuevo.nombres.add(n);
      for (const c of nodo.namedChildren) recorrer(c, ambitoNuevo);
      return;
    }

    for (const c of nodo.namedChildren) recorrer(c, ambitoActual);
  };

  // El ambito RAIZ (el programa) declara las constantes del modulo.
  const ambitoRaiz = ambitoDe(raiz.id, null);
  for (const n of nombresPropios(raiz)) ambitoRaiz.nombres.add(n);
  for (const n of raiz.namedChildren) recorrer(n, ambitoRaiz);
  return { ambitos, usos };
}

/**
 * ¿Esta este nombre declarado en algun ambito que contiene al uso?
 *
 * @param {object} ambitos - Mapa de ambitos (por id de nodo)
 * @param {object} ambito - Ambito en el que se uso el identificador
 * @param {string} nombre - Nombre buscado
 * @returns {boolean} true si esta declarado
 */
function declaradoEn(ambitos, ambito, nombre) {
  let actual = ambito;
  while (actual) {
    if (actual.nombres.has(nombre)) return true;
    actual = actual.padre;
  }
  return false;
}

/**
 * Los identificadores usados sin declarar, en el codigo dado.
 *
 * @param {object} analizador - El analizador (con `parser`)
 * @param {string} codigo - El codigo FUENTE COMPLETO (no un recorte)
 * @returns {Array<object>} [{ nombre, linea }]
 */
function variablesSinDeclarar(analizador, codigo) {
  const arbol = analizador.parser.parse(codigo);
  const { ambitos, usos } = analizarArbol(arbol.rootNode);
  const encontrados = new Map();
  for (const uso of usos) {
    const nombre = uso.nodo.text;
    if (GLOBALES.has(nombre)) continue;
    if (declaradoEn(ambitos, uso.ambito, nombre)) continue;
    if (!encontrados.has(nombre)) {
      encontrados.set(nombre, {
        nombre,
        linea: uso.nodo.startPosition.row + 1,
        metodo: nombreMetodoDe(uso.nodo),
      });
    }
  }
  return [...encontrados.values()];
}

/**
 * El nombre del metodo (o funcion) que contiene al nodo.
 *
 * @param {object} nodo - Nodo
 * @returns {string} El nombre, o "" si no esta en ninguno
 */
function nombreMetodoDe(nodo) {
  let actual = nodo;
  let ultimo = null;
  while (actual) {
    if (
      actual.type === "method_definition" ||
      actual.type === "function_declaration" ||
      actual.type === "arrow_function" ||
      actual.type === "function_expression"
    ) {
      const nombre = actual.childForFieldName("name");
      if (nombre && nombre.type === "identifier") return nombre.text;
      ultimo = actual.type;
    }
    actual = actual.parent;
  }
  return ultimo ? `<${ultimo}>` : "";
}

module.exports = {
  crearAnalizador,
  analizarArbol,
  declaradoEn,
  variablesSinDeclarar,
  nombreMetodoDe,
  GLOBALES,
};

/**
 * Limpia (y, solo si hace falta, poda) las consultas de resaltado de
 * tree-sitter.
 *
 * POR QUE EXISTE:
 *
 *   Las consultas se descargan de nvim-treesitter (que usa el mismo motor,
 *   pero con gramaticas MAS NUEVAS que las que tiene la app) y se guardan
 *   YA RESUELTAS (con la herencia `; inherits:` aplicada) en
 *   `vendor/tree-sitter/queries/<lenguaje>.scm`.
 *
 *   El runtime del NAVEGADOR (web-tree-sitter) es mas-limited que el de
 *   Neovim, asi que hay tres diferencias que hay que arreglar:
 *
 *   1. `#lua-match?` NO EXISTE en el runtime: se compila, pero NO se
 *      EVALUA. Si se deja tal cual, el patron captura DE MAS (por ejemplo
 *      `((identifier) @type (#lua-match? @type "^[A-Z]"))` marcaria como
 *      "tipo" CUALQUIER identificador). Se traduce a `#match?` (que si se
 *      evalua) convirtiendo el patron de Lua a regex.
 *
 *   2. `#is?` y `#is-not?` con argumentos que no son texto: el runtime los
 *      RECHAZA ("Arguments to `#is?` predicate must be strings").
 *
 *   3. `#set!` con 3 argumentos (la forma de Neovim: `#set! @cap
 *      bo.commentstring "texto"`): el runtime solo acepta 1 o 2.
 *
 *   OJO: quitar la LINEA entera de una directiva rompe el balance de
 *   parentesis: esas lineas suelen cerrar el patron que las precede, y la
 *   consulta se queda sin cerrar ("Bad syntax at offset ..."). Por eso se
 *   quita el GRUPO `( ... )` de la directiva, no la linea.
 *
 * QUE HACE:
 *   1. Traduce `#lua-match?` a `#match?` (Lua -> regex).
 *   2. Quita las directivas que el runtime no entiende (por grupo).
 *   3. Intenta compilar la consulta ENTERA. Si compila: se queda tal cual
 *      (0 patrones perdidos, que es lo ideal).
 *   4. Si NO compila: recorta la consulta en patrones de primer nivel,
 *      compila cada uno por separado y se queda con los que compilan
 *      (descarta los que no). Se informa de cuantos se han descartado.
 *
 * USO:
 *   node tests/tools/limpiar_consultas.mjs <lenguaje> <entrada> [salida]
 *   node tests/tools/limpiar_consultas.mjs --verificar
 */
import { Parser, Language, Query } from "../../vendor/tree-sitter/tree-sitter.js";
import { readFileSync, writeFileSync, readdirSync, existsSync } from "fs";
import path from "path";
import { fileURLToPath } from "url";

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(here, "..", "..");
const BASE = path.join(REPO, "vendor", "tree-sitter");
const QDIR = path.join(BASE, "queries");

/**
 * Las clases de caracteres del patron de Lua y su equivalente en regex.
 *
 * En Lua: `%a` = letras, `%c` = control, `%d` = digitos, `%l` = minusculas,
 * `%p` = puntuacion, `%s` = espacios, `%u` = mayusculas, `%w` = alfanumerico
 * (con `_`), `%x` = hexadecimal, `%g` = imprimible. Las MAYUSCULAS son la
 * version negada (`%D` = "no es un digito").
 */
const CLASES_LUA = {
  a: "[A-Za-z]",
  c: "[\\x00-\\x1f\\x7f]",
  d: "[0-9]",
  l: "[a-z]",
  p: "[!-/:-@\\[-`{-~]",
  s: "[ \\t\\r\\n\\f\\v]",
  u: "[A-Z]",
  w: "[A-Za-z0-9_]",
  x: "[0-9A-Fa-f]",
  g: "[\\x21-\\x7e]",
};

/**
 * Convierte un PATRON DE LUA en una regex de JavaScript.
 *
 * Se cubren las clases de caracteres (`%d`, `%u`, ...) y el escape literal
 * (`%%`). Lo demas (`.`, `*`, `+`, `?`, `^`, `$`, `[...]`) coincide entre
 * Lua y las regex, con una excepcion: en Lua `[]` es un conjunto de
 * caracteres y `%` dentro de un conjunto tambien es una clase.
 *
 * OJO: DENTRO de un conjunto (`[A-Z%d_]`) la clase se expande SIN
 * corchetes (`[A-Z0-9_]`): si se metieran corchetes, el conjunto quedaria
 * roto (`[A-Z[0-9]_]`), que en JavaScript es un conjunto VALIDO pero
 * distinto (incluye los corchetes) y en otros motores es un error.
 *
 * @param {string} patron - El patron de Lua
 * @returns {string} La regex equivalente
 */
export function luaMatchARegex(patron) {
  let salida = "";
  let enConjunto = false;
  for (let i = 0; i < patron.length; i++) {
    const c = patron[i];
    if (c === "[") {
      enConjunto = true;
      salida += c;
      continue;
    }
    if (c === "]") {
      enConjunto = false;
      salida += c;
      continue;
    }
    if (c !== "%") {
      salida += c;
      continue;
    }
    const siguiente = patron[i + 1];
    if (siguiente === undefined) {
      // `%` al final: se escapa literal.
      salida += "%";
      continue;
    }
    i++;
    if (siguiente === "%") {
      salida += "%";
      continue;
    }
    const clase = CLASES_LUA[siguiente.toLowerCase()];
    if (!clase) {
      // `%` seguido de un caracter normal: en Lua es el caracter literal.
      salida += siguiente;
      continue;
    }
    // Las mayusculas son la version NEGADA.
    const negada = siguiente !== siguiente.toLowerCase();
    if (enConjunto) {
      // Dentro de un conjunto: sin corchetes.
      const interior = clase.slice(1, -1);
      salida += negada ? `^${interior}` : interior;
      continue;
    }
    salida += negada ? `[^${clase.slice(1, -1)}]` : clase;
  }
  return salida;
}

/**
 * Traduce `#lua-match?` a `#match?` en toda la consulta.
 *
 * El runtime del navegador no evalua `#lua-match?`: la compila y la ignora,
 * lo que hace que el patron capture de mas. `#match?` si se evalua, asi que
 * se traduce el patron de Lua a regex.
 *
 * @param {string} texto - La consulta
 * @returns {string} La consulta traducida
 */
export function traduceLuaMatch(texto) {
  return texto.replace(
    /#lua-match\?\s+(@[\w.]+)\s+"((?:[^"\\]|\\.)*)"/g,
    (todo, captura, patron) => {
      // El patron puede traer escapes de Lua (\\" etc): se pasan tal cual
      // al interior de la cadena de la consulta.
      const regex = luaMatchARegex(patron);
      return `#match? ${captura} "${regex.replace(/"/g, '\\"')}"`;
    },
  );
}

/**
 * Divide una consulta en sus patrones de primer nivel.
 *
 * Un patron de primer nivel empieza en `(`, `[` o `"` (a nivel de
 * parenthesis 0) y se lleva detras sus capturas (`@nombre`) y sus
 * predicados (`(#...)`).
 *
 * OJO: hay que seguir tambien los corchetes y las comillas: el patron de
 * nvim para las palabras clave es justamente una ALTERNANCIA de primer
 * nivel:
 *
 *     [
 *       "break"
 *       "const"
 *     ] @keyword
 *
 * y si solo se siguen los parentesis, ese patron no se ve (se pierde el
 * `@keyword` entero, que es justo lo que mas se nota).
 *
 * @param {string} texto - La consulta
 * @returns {string[]} Los patrones
 */
export function patronesDePrimerNivel(texto) {
  const patrones = [];
  let i = 0;
  const n = texto.length;

  const saltarEspaciosYComentarios = () => {
    while (i < n) {
      const c = texto[i];
      if (c === ";") {
        while (i < n && texto[i] !== "\n") i++;
        continue;
      }
      if (/\s/.test(c)) {
        i++;
        continue;
      }
      break;
    }
  };

  /** Devuelve el indice DESPUES del grupo balanceado que empieza en `ini`. */
  const finDeGrupo = (ini, abre, cierra) => {
    let prof = 0;
    for (let j = ini; j < n; j++) {
      const c = texto[j];
      if (c === '"') {
        // Se salta la cadena (puede contener el cierre del grupo).
        j++;
        while (j < n) {
          if (texto[j] === "\\") {
            j += 2;
            continue;
          }
          if (texto[j] === '"') break;
          j++;
        }
        continue;
      }
      if (c === abre) prof++;
      else if (c === cierra) {
        prof--;
        if (prof === 0) return j + 1;
      }
    }
    return n;
  };

  while (i < n) {
    saltarEspaciosYComentarios();
    if (i >= n) break;

    const inicio = i;
    const c = texto[i];

    // Cuerpo del patron: grupo, alternancia o literal.
    if (c === "(") i = finDeGrupo(i, "(", ")");
    else if (c === "[") i = finDeGrupo(i, "[", "]");
    else if (c === '"') {
      i++;
      while (i < n) {
        if (texto[i] === "\\") {
          i += 2;
          continue;
        }
        if (texto[i] === '"') {
          i++;
          break;
        }
        i++;
      }
    } else {
      // Caracter inesperado (por ejemplo un `:` de campo suelto): se toma
      // hasta el siguiente blanco y se sigue.
      while (i < n && !/\s/.test(texto[i])) i++;
    }

    // Detras del cuerpo vienen las capturas (`@nombre`) y los predicados
    // (`(#...)`). Son parte del MISMO patron.
    for (;;) {
      const guarda = i;
      saltarEspaciosYComentarios();
      if (i < n && texto[i] === "@") {
        i++;
        while (i < n && /[\w.]/.test(texto[i])) i++;
        continue;
      }
      if (i < n && texto[i] === "(") {
        // Un `(#...)` es un predicado del patron. Un `(...)` normal seria
        // el patron SIGUIENTE: se distingue por el `#`.
        const cierre = finDeGrupo(i, "(", ")");
        if (texto.slice(i + 1, i + 2).trim() === "#") {
          i = cierre;
          continue;
        }
        i = guarda;
        break;
      }
      i = guarda;
      break;
    }

    const patron = texto.slice(inicio, i);
    if (patron.trim()) patrones.push(patron);
  }
  return patrones;
}

/**
 * El grupo de parentesis que contiene una posicion.
 *
 * @param {string} texto - El texto
 * @param {number} pos - La posicion dentro del grupo
 * @returns {object|null} { inicio, fin, texto }
 */
function grupoDe(texto, pos) {
  let profundidad = 0;
  let inicio = -1;
  for (let i = 0; i < texto.length; i++) {
    if (i > pos && profundidad === 0) break;
    if (texto[i] === "(") {
      if (profundidad === 0) inicio = i;
      profundidad++;
    } else if (texto[i] === ")") {
      profundidad--;
      if (profundidad === 0 && inicio >= 0 && i >= pos) {
        return { inicio, fin: i + 1, texto: texto.slice(inicio, i + 1) };
      }
    }
  }
  return null;
}

/**
 * Quita de un patron las directivas que el runtime no entiende.
 *
 * No se borra la LINEA: se borra el GRUPO `( ... )` de la directiva, para
 * que los parentesis del patron sigan balanceados.
 *
 * @param {string} patron - Un patron de la consulta
 * @returns {string} El patron limpio
 */
export function quitaDirectivas(patron) {
  let salida = patron;
  let cambiado = true;

  while (cambiado) {
    cambiado = false;
    // `#set!` con 3 o mas argumentos (la forma de Neovim).
    const mSet = /#set!/.exec(salida);
    if (mSet) {
      const grupo = grupoDe(salida, mSet.index);
      if (grupo) {
        const args = grupo.texto.slice(1, -1).split("#set!")[1].trim().split(/\s+/);
        if (args.length > 2) {
          salida = salida.slice(0, grupo.inicio) + salida.slice(grupo.fin);
          cambiado = true;
          continue;
        }
      }
    }
    // `#is?` / `#is-not?` con argumentos que no son texto: el runtime los
    // rechaza ("Arguments to `#is?` predicate must be strings").
    const mIs = /#is(-not)?\?/.exec(salida);
    if (mIs) {
      const grupo = grupoDe(salida, mIs.index);
      if (grupo) {
        const argumentos = grupo.texto
          .slice(1, -1)
          .replace(/#is(-not)?\?/, "")
          .trim()
          .split(/\s+/)
          .filter(Boolean);
        if (argumentos.length && argumentos.some((a) => !a.startsWith('"') && !a.startsWith("@"))) {
          salida = salida.slice(0, grupo.inicio) + salida.slice(grupo.fin);
          cambiado = true;
          continue;
        }
      }
    }
  }
  return salida;
}

/**
 * Limpia una consulta (traduce `#lua-match?` y quita directivas).
 *
 * @param {string} texto - La consulta
 * @returns {string} La consulta limpia
 */
export function limpiarConsulta(texto) {
  return quitaDirectivas(traduceLuaMatch(texto));
}

/**
 * Limpia y, solo si hace falta, poda una consulta contra una gramatica real.
 *
 * @param {object} lang - La gramatica (Language)
 * @param {string} texto - La consulta
 * @returns {object} { texto, descartados, motivo }
 */
export function podarConsulta(lang, texto) {
  const limpio = limpiarConsulta(texto);

  // Camino feliz: la consulta entera compila. No se pierde ni un patron.
  try {
    new Query(lang, limpio);
    return { texto: limpio, descartados: [] };
  } catch {
    /* sigue el camino de poda */
  }

  const patrones = patronesDePrimerNivel(limpio);
  const buenos = [];
  const descartados = [];

  for (const patron of patrones) {
    try {
      new Query(lang, patron);
      buenos.push(patron);
    } catch (e) {
      descartados.push({
        patron: patron.slice(0, 90).replace(/\s+/g, " "),
        motivo: String(e && e.message ? e.message : e).slice(0, 90),
      });
    }
  }

  return {
    texto: buenos.join("\n\n") + "\n",
    descartados,
  };
}

async function main() {
  await Parser.init();

  const args = process.argv.slice(2);
  if (args[0] === "--verificar") {
    // Comprueba que TODAS las consultas compilan contra su gramatica.
    let ok = 0;
    const fallos = [];
    for (const f of readdirSync(QDIR).filter((x) => x.endsWith(".scm"))) {
      const leng = f.replace(/\.scm$/, "");
      const wasm = path.join(BASE, "gramaticas", `tree-sitter-${leng}.wasm`);
      if (!existsSync(wasm)) continue;
      const lang = await Language.load(wasm);
      try {
        new Query(lang, readFileSync(path.join(QDIR, f), "utf8"));
        ok++;
      } catch (e) {
        fallos.push(`${leng}: ${String(e.message).slice(0, 70)}`);
      }
    }
    console.log(`${ok} consultas compilan, ${fallos.length} no`);
    for (const f of fallos) console.log(`  ❌ ${f}`);
    process.exit(fallos.length ? 1 : 0);
  }

  const [leng, entrada, salida] = args;
  if (!leng || !entrada) {
    console.error("uso: node tests/tools/limpiar_consultas.mjs <lenguaje> <entrada> [salida]");
    process.exit(1);
  }
  const lang = await Language.load(
    path.join(BASE, "gramaticas", `tree-sitter-${leng}.wasm`),
  );
  const resultado = podarConsulta(lang, readFileSync(entrada, "utf8"));
  if (salida) writeFileSync(salida, resultado.texto, "utf8");
  else process.stdout.write(resultado.texto);
  console.error(
    `${leng}: ${resultado.descartados.length} patrones descartados`,
  );
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => {
    console.error("fallo:", e);
    process.exit(1);
  });
}

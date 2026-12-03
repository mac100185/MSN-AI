/**
 * Extractor de metodos de msn-ai.js para las pruebas.
 *
 * POR QUE EXISTE (y por que no se debe copiar el codigo a mano):
 *
 * La suite (50 de sus ficheros) saca el texto de un metodo de msn-ai.js
 * contando llaves a pelo:
 *
 *     for (let i = inicio; i < texto.length; i++) {
 *       if (texto[i] === "{") depth++;
 *       else if (texto[i] === "}") { depth--; if (depth === 0) return ...; }
 *     }
 *
 * Ese contador ve las llaves de los COMENTARIOS, de las CADENAS y de las
 * EXPRESIONES REGULARES, y se equivoca. Consecuencia: el metodo extraido
 * se corta en el sitio equivocado y las pruebas comprueban otro codigo
 * (fallan sin que nadie haya tocado nada, o peor: pasan sin comprobar lo
 * que deben).
 *
 * Pasos por los que ha pasado (03/12/2026):
 *
 *   - Un comentario con "}" (al explicar un error de sintaxis) hacia que
 *     sendToAI terminara antes de tiempo: FOUR grupos de pruebas
 *     (E33, E35, E40, E53) fallaron a la vez, sin que nada de lo que
 *     habian comprobado hubiera cambiado.
 *   - Un acento grave dentro de una expresion regular
 *     (/[{};=<>[\]()`|\x60]/) es el INICIO de una plantilla: el contador se
 *     comia el resto del fichero.
 *
 * Aqui el codigo se recorre de verdad: se saltan los comentarios, las
 * cadenas, las plantillas (con sus ${} anidados) y las expresiones
 * regulares (con la heuristica de "division" frente a "regex").
 *
 * Uso:
 *   const { textoDe, textoDeClase, extraer } = require("./extraer_metodo");
 *   const bloque = textoDe("continuarEnChat");
 */
const fs = require("fs");
const path = require("path");

const REPO = path.join(__dirname, "..", "..");

/** Lee el fuente que hay que analizar. */
function leerFuente(fichero = "msn-ai.js") {
  return fs.readFileSync(path.join(REPO, fichero), "utf8");
}

/**
 * Dice si un "/" empieza una EXPRESION REGULAR (y no una division).
 *
 * Heuristica estandar: despues de un identificador, un numero, un ")" o
 * un "]", un "/" es una division; en cualquier otro caso, es una regex.
 *
 * @param {string} anterior - Ultimo caracter con significado
 * @returns {boolean} true si es una expresion regular
 */
function esExpresionRegular(anterior) {
  if (!anterior) return true;
  if (/[)\]}\w$]/.test(anterior)) {
    // "return /re/" y "typeof /re/" si tienen algo delante: se mira la
    // palabra clave que precede.
    return false;
  }
  return true;
}

/**
 * Recorre el codigo y devuelve los tramos que NO son codigo: comentarios,
 * cadenas, plantillas y expresiones regulares.
 *
 * @param {string} src - Codigo fuente
 * @returns {Array<{tipo: string, ini: number, fin: number}>} Los tramos
 */
function tramosNoCodigo(src) {
  const tramos = [];
  let i = 0;
  let anterior = "";
  const pilaPlantillas = [];

  while (i < src.length) {
    const c = src[i];

    // Comentario de linea
    if (c === "/" && src[i + 1] === "/") {
      const ini = i;
      while (i < src.length && src[i] !== "\n") i++;
      tramos.push({ tipo: "comentario", ini, fin: i });
      continue;
    }

    // Comentario de bloque
    if (c === "/" && src[i + 1] === "*") {
      const ini = i;
      i += 2;
      while (i < src.length && !(src[i] === "*" && src[i + 1] === "/")) i++;
      i = Math.min(i + 2, src.length);
      tramos.push({ tipo: "comentario", ini, fin: i });
      continue;
    }

    // Cadena con comillas simples o dobles
    if (c === '"' || c === "'") {
      const ini = i;
      i++;
      while (i < src.length) {
        if (src[i] === "\\") {
          i += 2;
          continue;
        }
        if (src[i] === c) {
          i++;
          break;
        }
        i++;
      }
      tramos.push({ tipo: "cadena", ini, fin: i });
      continue;
    }

    // Plantilla (con ${} anidados: la pila lleva la cuenta)
    if (c === "`") {
      const ini = i;
      i++;
      while (i < src.length) {
        if (src[i] === "\\") {
          i += 2;
          continue;
        }
        if (src[i] === "`") {
          i++;
          break;
        }
        if (src[i] === "$" && src[i + 1] === "{") {
          // La expresion dentro de ${} es codigo: se salta su cierre
          // contando llaves.
          i += 2;
          let nivel = 1;
          while (i < src.length && nivel > 0) {
            if (src[i] === "{") nivel++;
            else if (src[i] === "}") nivel--;
            else if (src[i] === '"' || src[i] === "'" || src[i] === "`") {
              const q = src[i];
              i++;
              while (i < src.length) {
                if (src[i] === "\\") {
                  i += 2;
                  continue;
                }
                if (src[i] === q) break;
                i++;
              }
            }
            i++;
          }
          continue;
        }
        i++;
      }
      tramos.push({ tipo: "plantilla", ini, fin: i });
      anterior = "`";
      continue;
    }

    // Expresion regular
    if (c === "/" && esExpresionRegular(anterior)) {
      const ini = i;
      i++;
      let enClase = false;
      while (i < src.length) {
        const ch = src[i];
        if (ch === "\\") {
          i += 2;
          continue;
        }
        if (ch === "\n") break; // no puede seguir en la linea
        if (ch === "[") enClase = true;
        else if (ch === "]") enClase = false;
        else if (ch === "/" && !enClase) {
          i++;
          break;
        }
        i++;
      }
      while (i < src.length && /[a-z]/.test(src[i])) i++; // flags
      tramos.push({ tipo: "regex", ini, fin: i });
      anterior = "/";
      continue;
    }

    if (!/\s/.test(c)) anterior = c;
    i++;
  }

  return tramos;
}

/**
 * Devuelve el texto del codigo con los comentarios, cadenas, plantillas y
 * regex SUSTITUIDOS por espacios (para poder contar llaves sin que estorben).
 *
 * @param {string} src - Codigo fuente
 * @returns {string} El codigo "limpio"
 */
function sinLiterales(src) {
  const tramos = tramosNoCodigo(src);
  const chars = src.split("");
  for (const t of tramos) {
    for (let i = t.ini; i < t.fin && i < chars.length; i++) {
      if (chars[i] !== "\n") chars[i] = " ";
    }
  }
  return chars.join("");
}

/**
 * El balance de llaves del CODIGO (sin contar comentarios ni literales).
 *
 * @param {string} src - Codigo fuente
 * @returns {number} El balance (positivo = sobran "{")
 */
function balanceLlaves(src) {
  let b = 0;
  for (const ch of sinLiterales(src)) {
    if (ch === "{") b++;
    else if (ch === "}") b--;
  }
  return b;
}

/**
 * La posicion del cierre del bloque que empieza en "inicio".
 *
 * @param {string} src - Codigo fuente (completo)
 * @param {number} inicio - Posicion de la llave de apertura
 * @returns {number} Posicion de la llave de cierre
 */
function cierreDelBloque(src, inicio) {
  let nivel = 0;
  for (let i = inicio; i < src.length; i++) {
    const ch = src[i];
    if (ch === "{") nivel++;
    else if (ch === "}") {
      nivel--;
      if (nivel === 0) return i;
    }
  }
  return src.length - 1;
}

/**
 * Devuelve el texto de un metodo "MSNAI.prototype.x = function (...) {...}".
 *
 * @param {string} src - Codigo fuente
 * @param {string} nombre - Nombre del metodo
 * @returns {string} El texto del metodo (o "" si no existe)
 */
function textoDe(src, nombre) {
  const re = new RegExp(
    "MSNAI\\.prototype\\." + nombre + "\\s*=\\s*(?:async\\s+)?function",
  );
  const m = re.exec(src);
  if (!m) return "";
  const limpio = sinLiterales(src);
  const inicio = limpio.indexOf("{", m.index);
  if (inicio === -1) return "";
  const fin = cierreDelBloque(limpio, inicio);
  return src.slice(m.index, fin + 1);
}

/**
 * Devuelve el texto de un metodo DECLARADO dentro de la clase
 * ("  async nombre(args) { ... }").
 *
 * @param {string} src - Codigo fuente
 * @param {string} nombre - Nombre del metodo
 * @returns {string} El texto del metodo (o "" si no existe)
 */
function textoDeClase(src, nombre) {
  const re = new RegExp(
    "\\n  (?:async\\s+)?" + nombre + "\\s*\\(([^)]*)\\)\\s*\\{",
  );
  // Se busca en el codigo SIN comentarios ni cadenas: si no, el patron
  // encontraria "while (...) {" dentro de un comentario y creeria que es
  // un metodo de la clase.
  const limpio = sinLiterales(src);
  const m = re.exec(limpio);
  if (!m) return "";
  const inicio = limpio.indexOf("{", m.index);
  if (inicio === -1) return "";
  const fin = cierreDelBloque(limpio, inicio);
  return src.slice(m.index, fin + 1);
}

/**
 * Devuelve un metodo como FUNCION (para poder llamarlo en la prueba).
 *
 * @param {string} src - Codigo fuente
 * @param {string} nombre - Nombre del metodo
 * @returns {Function|null} La funcion (o null si no existe)
 */
function extraer(src, nombre) {
  const cuerpo = textoDe(src, nombre);
  if (!cuerpo) return null;
  return new Function(
    "return (" +
      cuerpo.replace(
        new RegExp("^MSNAI\\.prototype\\." + nombre + "\\s*=\\s*"),
        "",
      ) +
      ")",
  )();
}

/**
 * Cuenta las llaves de un texto SIN interpretarlo (para un comentario, que
 * no es codigo).
 *
 * @param {string} texto - Texto cualquiera
 * @returns {number} El balance (positivo = sobran "{")
 */
function balanceBrutas(texto) {
  let b = 0;
  for (const ch of String(texto || "")) {
    if (ch === "{") b++;
    else if (ch === "}") b--;
  }
  return b;
}

/**
 * Los METODOS que el extractor ingenuo NO puede sacar bien, porque tienen
 * una llave desequilibrada en un comentario o en una cadena.
 *
 * Son los metodos "peligrosos": un test que los extraiga contando llaves a
 * pelo comprobara otro codigo (y passara sin comprobar lo que debe).
 *
 * @param {string} src - Codigo fuente
 * @returns {Array<{nombre: string, tipo: string, linea: number, detalle: string}>}
 */
function metodosPeligrosos(src) {
  // 1) El rango de cada metodo (con el extractor fiable).
  const limpio = sinLiterales(src);
  const rangos = [];
  for (const m of src.matchAll(
    /MSNAI\.prototype\.([A-Za-z0-9_$]+)\s*=\s*(?:async\s+)?function/g,
  )) {
    const inicio = limpio.indexOf("{", m.index);
    if (inicio === -1) continue;
    rangos.push({
      nombre: m[1],
      ini: m.index,
      fin: cierreDelBloque(limpio, inicio),
    });
  }

  // 2) Cada literal con llaves desequilibradas, al metodo que lo contiene.
  const porMetodo = new Map();
  for (const t of tramosNoCodigo(src)) {
    const b = balanceBrutas(src.slice(t.ini, t.fin));
    if (b === 0) continue;
    const dueno = rangos.find((r) => t.ini >= r.ini && t.fin <= r.fin);
    if (!dueno) continue;
    if (!porMetodo.has(dueno.nombre)) porMetodo.set(dueno.nombre, []);
    porMetodo.get(dueno.nombre).push({
      tipo: t.tipo,
      linea: src.slice(0, t.ini).split("\n").length,
      detalle: src
        .slice(t.ini, t.fin)
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 60),
    });
  }

  const salida = [];
  for (const [nombre, lista] of porMetodo) {
    salida.push({ nombre, ...lista[0], cuantos: lista.length });
  }
  return salida;
}

/**
 * Monta un objeto con los metodos indicados (para las pruebas).
 *
 * @param {string[]} nombres - Nombres de los metodos
 * @param {string} [fichero] - Fichero fuente
 * @returns {object} El objeto con los metodos
 */
function montar(nombres, fichero) {
  const src = leerFuente(fichero);
  const app = {};
  for (const n of nombres) {
    const f = extraer(src, n);
    if (f) app[n] = f;
  }
  return app;
}

module.exports = {
  REPO,
  leerFuente,
  tramosNoCodigo,
  sinLiterales,
  balanceLlaves,
  balanceBrutas,
  cierreDelBloque,
  textoDe,
  textoDeClase,
  extraer,
  montar,
  metodosPeligrosos,
};

if (require.main === module) {
  // Comprobacion rapida: el extractor tiene que encontrar el final REAL
  // de un metodo que tiene llaves en un comentario.
  const src = leerFuente();
  const t = textoDe(src, "sendToAI");
  console.log("sendToAI:", t.length, "caracteres");
  console.log("¿contiene 'return fullResponse;'?", t.includes("return fullResponse;"));
  console.log("¿balance de llaves correcto?", balanceLlaves(t) === 0);
}

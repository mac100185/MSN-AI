/**
 * E61: el control de los EXTRACTORES de codigo de las pruebas.
 *
 * QUE PROBLEMA RESUELVE (pasó dos veces el 03/12/2026):
 *
 * La suite saca el texto de un metodo de msn-ai.js contando llaves. Ese
 * contador ve las llaves de los COMENTARIOS, de las CADENAS y de las
 * EXPRESIONES REGULARES, y se equivoca. Cuando se equivoca, el test
 * comprueba OTRO codigo: falla sin que nadie haya tocado nada, o peor,
 * pasa sin comprobar lo que debe.
 *
 * Lo que paso:
 *
 *   - Un comentario con una llave de cierre suelta (al explicar un error de
 *     sintaxis) hacia que sendToAI terminara antes de tiempo: CUATRO
 *     grupos de pruebas (E33, E35, E40, E53) fallaron a la vez, sin que
 *     nada de lo que comprobaban hubiera cambiado.
 *   - Un acento grave dentro de una expresion regular
 *     (/[{};=<>[\]()`|\x60]/) es el INICIO de una plantilla: el contador se
 *     comia el resto del fichero.
 *
 * QUE COMPRUEBA ESTE TEST:
 *
 *   1. Que NINGUN comentario de msn-ai.js tiene llaves desequilibradas.
 *      Esto es lo que se puede arreglar siempre (reescribiendo el texto) y
 *      es la causa raiz del fallo. Si aparece uno, el mensaje dice la linea
 *      exacta y como arreglarlo.
 *
 *   2. Que el extractor COMPARTIDO (tests/unit/extraer_metodo.js) saca
 *      bien TODOS los metodos del fichero: si el extractor compartido se
 *      rompiera, las pruebas nuevas que lo usen no comprobarian nada.
 *
 *   3. Que ningun test con un extractor DEBIL extraiga un metodo que tenga
 *      literales desequilibrados (los de LaTeX, por ejemplo): esos
 *      metodos solo se pueden extraer con el extractor compartido.
 *
 * QUE HAY QUE HACER CUANDO FALLA:
 *
 *   - Si es un comentario: reescribelo sin llaves sueltas ("la llave de
 *     cierre" en vez de la llave).
 *   - Si es un test: que use el extractor compartido
 *     (tests/unit/extraer_metodo.js) en vez de contar llaves a pelo.
 */
const fs = require("fs");
const path = require("path");

const {
  balanceBrutas,
  leerFuente,
  metodosPeligrosos,
  sinLiterales,
  textoDe,
  textoDeClase,
  tramosNoCodigo,
  cierreDelBloque,
} = require("./extraer_metodo");

const REPO = path.join(__dirname, "..", "..");
const UNIT = path.join(REPO, "tests", "unit");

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

// ===================================================================
console.log("\n=== E61.1: ningun comentario tiene llaves desequilibradas ===\n");
// ===================================================================
{
  const src = leerFuente();
  const malos = [];
  for (const t of tramosNoCodigo(src)) {
    if (t.tipo !== "comentario") continue;
    const b = balanceBrutas(src.slice(t.ini, t.fin));
    if (b === 0) continue;
    malos.push({
      linea: src.slice(0, t.ini).split("\n").length,
      b,
      texto: src.slice(t.ini, t.fin).replace(/\s+/g, " ").trim().slice(0, 70),
    });
  }
  check(
    "ningun comentario de msn-ai.js tiene llaves desequilibradas",
    malos.length === 0,
    malos.length
      ? `${malos.length}Comments con llaves sueltas: ` +
          malos.map((m) => `linea ${m.linea}`).join(", ")
      : "0 comentarios con llaves sueltas",
  );
  if (malos.length) {
    console.log("\n  COMO SE ARREGLA:");
    for (const m of malos) {
      console.log(`    - linea ${m.linea}: ${m.texto}`);
      console.log(
        `      escribe "la llave de cierre" en vez de la llave (asi el texto` +
          ` no engaña al contador de llaves de los tests).`,
      );
    }
  }
}

// ===================================================================
console.log("\n=== E61.2: el extractor compartido saca bien todos los metodos ===\n");
// ===================================================================
{
  const src = leerFuente();
  const limpio = sinLiterales(src);

  const protos = [
    ...src.matchAll(
      /MSNAI\.prototype\.([A-Za-z0-9_$]+)\s*=\s*(?:async\s+)?function/g,
    ),
  ];
  const clases = [
    ...src.matchAll(/\n  (?:async\s+)?([A-Za-z0-9_$]+)\s*\([^)]*\)\s*\{/g),
  ];

  const malos = [];
  for (const m of protos) {
    const t = textoDe(src, m[1]);
    if (!t) {
      malos.push(`${m[1]} (no se encuentra)`);
      continue;
    }
    if (!t.trim().endsWith("}")) malos.push(`${m[1]} (no termina en llave)`);
    const b = balanceBrutas(sinLiterales(t));
    if (b !== 0) malos.push(`${m[1]} (balance ${b})`);
  }
  for (const m of clases) {
    const t = textoDeClase(src, m[1]);
    if (!t) continue; // puede no ser un metodo de verdad
    if (!t.trim().endsWith("}")) malos.push(`${m[1]} (no termina en llave)`);
  }

  check(
    "el extractor compartido extrae bien todos los metodos",
    malos.length === 0,
    malos.length ? malos.slice(0, 6).join(", ") : `${protos.length} metodos`,
  );

  // Y que encuentre el final REAL de un metodo con llaves en un comentario
  // (el caso que fallo el 03/12/2026).
  const t = textoDeClase(src, "sendToAI");
  check(
    "encuentra el final real de sendToAI (que tiene llaves en un comentario)",
    t.includes("return fullResponse;") && t.includes("return sanearYRepintar("),
    `${t.length} caracteres`,
  );
}

// ===================================================================
console.log("\n=== E61.3: ningun test debil extrae un metodo fragil ===\n");
// ===================================================================
{
  const src = leerFuente();
  const fragiles = new Map(
    metodosPeligrosos(src).map((m) => [m.nombre, m]),
  );
  check(
    "se han detectado los metodos con literales desequilibrados",
    fragiles.size > 0,
    `${fragiles.size} metodos: ${[...fragiles.keys()].join(", ")}`,
  );

  // Un test es DEBIL si cuenta llaves sin saltarse los comentarios.
  const esDebil = (t) => {
    const cuenta = /depth\+\+|prof\+\+|nivel\+\+/.test(t);
    if (!cuenta) return false;
    // Si tiene un modo para comentarios (o usa el helper compartido), no.
    if (/require\(["\x27].*qa_helpers/.test(t)) return false;
    if (/require\(["\x27].*extraer_metodo/.test(t)) return false;
    if (/modo\s*=\s*["\x27]bloque["\x27]|caso\s+["\x27]bloque["\x27]/.test(t))
      return false;
    return true;
  };

  // Los metodos que cada test intenta extraer.
  const metodosDe = (t) => {
    const s = new Set();
    for (const m of t.matchAll(
      /(?:extraer|extractFn|extractMethod|textoDe|extraerMetodo|extraerDeClase|montar)\s*\(\s*["\x27]([A-Za-z0-9_$]+)["\x27]/g,
    )) {
      s.add(m[1]);
    }
    for (const m of t.matchAll(
      /["\x27]([A-Za-z0-9_$]+)["\x27]\s*(?:,|\])/g,
    )) {
      s.add(m[1]);
    }
    return s;
  };

  const problemas = [];
  const ficheros = fs.readdirSync(UNIT).filter((f) => f.endsWith(".js"));
  for (const f of ficheros) {
    const t = fs.readFileSync(path.join(UNIT, f), "utf8");
    if (!esDebil(t)) continue;
    for (const nombre of metodosDe(t)) {
      if (!fragiles.has(nombre)) continue;
      problemas.push(
        `${f} extrae "${nombre}" y su extractor no salta los comentarios`,
      );
    }
  }
  check(
    "ningun test con extractor debil extrae un metodo fragil",
    problemas.length === 0,
    problemas.length
      ? problemas.join(" | ")
      : `${ficheros.length} ficheros revisados`,
  );
  if (problemas.length) {
    console.log(
      "\n  COMO SE ARREGLA: que ese test use el extractor compartido\n" +
        "  (require('./extraer_metodo')) en vez de contar llaves a pelo.",
    );
  }
}

console.log(`\nRESULTADO: ${passed} pruebas correctas, ${failed} fallidas`);
process.exit(failed === 0 ? 0 : 1);

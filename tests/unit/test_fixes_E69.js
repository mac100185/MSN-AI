/**
 * Detector de repeticiones degeneradas (E69).
 *
 * QUE COMPRUEBA:
 *
 *   1. La racha REAL de la ronda de QA del 08/12/2026 ("code present," x1439)
 *      se detecta: sin esto, el usuario leia 21 KB de basura como si fuera
 *      una respuesta.
 *   2. La palabra PEGADA ("invokeinvoke" x524) se detecta.
 *   3. Una frase repetida con puntuacion se detecta.
 *   4. El codigo LEGITIMO de un juego ("ctx.lineTo(N, M);" x1200) NO se
 *      marca: es el falso positivo que rompia la continuacion (el mensaje
 *      pasaba de 25 420 a 273 caracteres: la E2E E64 lo detectaba).
 *   5. Una respuesta normal NO se marca.
 *   6. Una tabla de markdown con filas repetidas NO se marca.
 *   7. El analisis es rapido (el detector se llama en CADA frame del stream:
 *      si tarda, la app se congela).
 *   8. Al continuar, lo ya escrito NO se borra (E36/E64): la racha se recorta
 *      solo sobre el texto que el modelo escribe AHORA.
 */
const { montar } = require("./extraer_metodo");

const app = montar([
  "detectarRepeticionDeFrase",
  "detectarRepeticionDeBloque",
  "detectarRepeticionDegenerada",
  "recortarRepeticionDegenerada",
  "recortarRepeticionEnContinuacion",
]);

let fallos = 0;
function check(nombre, cond, detalle = "") {
  if (cond) console.log(`  ✅ ${nombre}${detalle ? " — " + detalle : ""}`);
  else {
    fallos++;
    console.log(`  ❌ ${nombre}${detalle ? " — " + detalle : ""}`);
  }
}

// --- 1. La racha real de la QA --------------------------------------------
const rachaQA = "code present, ".repeat(1439);
const d1 = app.detectarRepeticionDegenerada(rachaQA);
check(
  "la racha 'code present,' x1439 se detecta",
  !!d1,
  d1 ? `${d1.tipo} "${d1.palabra}" x${d1.repeticiones}` : "NO detectada",
);

// --- 2. La palabra pegada --------------------------------------------------
const pegada = "invoke".repeat(524);
const d2 = app.detectarRepeticionDegenerada(pegada);
check(
  "la palabra pegada 'invoke' x524 se detecta",
  !!d2,
  d2 ? `${d2.tipo} "${d2.palabra}" x${d2.repeticiones}` : "NO detectada",
);

// --- 2b. El RELLENO de una respuesta normal NO es una racha -----------------
// El caso real de la QA: el modelo se pego a "invokeinvoke" (5 136
// caracteres). El relleno de una respuesta normal ("xxxx", 120 caracteres)
// NO es lo mismo: con solo el umbral de repeticiones, la app recortaba la
// respuesta y se quedaba con 1 token (medido en la E2E E38).
const relleno = Array.from({ length: 40 }, (_, i) =>
  "fragmento-de-prueba-" + i + " " + "x".repeat(120),
).join("\n");
const d2b = app.detectarRepeticionDegenerada(relleno);
check(
  "el relleno de una respuesta normal NO se marca como racha",
  !d2b,
  d2b ? `FALSO POSITIVO: ${d2b.tipo} "${d2b.palabra}"` : "correcto",
);

// --- 3. Una frase repetida con puntuacion ---------------------------------
const rachaFrase = "El resultado es incorrecto. ".repeat(20);
const d3 = app.detectarRepeticionDegenerada(rachaFrase);
check(
  "una frase repetida 20 veces con punto se detecta",
  !!d3,
  d3 ? `${d3.tipo} "${d3.palabra}" x${d3.repeticiones}` : "NO detectada",
);

// --- 4. EL CODIGO LEGITIMO (el falso positivo) -----------------------------
const escrito = Array.from({ length: 1200 }, (_, i) =>
  "  ctx.lineTo(" + (i % 40) + ", " + (i % 17) + ");",
).join("\n");
const codigo = "Aqui va el juego:\n\n```html\n" + escrito + "\n```";
const t0 = Date.now();
const d4 = app.detectarRepeticionDegenerada(codigo);
const ms = Date.now() - t0;
check(
  "el codigo legitimo de 1200 lineas NO se marca como racha",
  !d4,
  d4 ? `FALSO POSITIVO: ${d4.tipo} "${d4.palabra}"` : "correcto",
);
check("el analisis es rapido (< 500 ms)", ms < 500, `${ms} ms`);

// --- 5. Una respuesta normal ------------------------------------------------
const normal =
  "El arte barroco se desarrollo entre 1600 y 1750, en Italia, Francia y " +
  "Espana. Sus rasgos principales son el dramatismo, el contraste de luces " +
  "y sombras, y la ornamentacion exuberante de losOriginallyes y el marble. " +
  "Los grandes maestros fueron Caravaggio, Bernini, Rubens y Rembrandt.";
const d5 = app.detectarRepeticionDegenerada(normal);
check("una respuesta normal NO se marca", !d5, d5 ? "FALSO POSITIVO" : "correcto");

// --- 6. Una tabla de markdown legitima (filas distintas) --------------------
const filas = Array.from({ length: 30 }, (_, i) => `| fila ${i} | ${i * 3} |`);
const tabla = "| columna | valor |\n|---|---|\n" + filas.join("\n") + "\n";
const d6 = app.detectarRepeticionDegenerada(tabla);
check(
  "una tabla de markdown legitima NO se marca",
  !d6,
  d6 ? `FALSO POSITIVO: ${d6.tipo}` : "correcto",
);

// --- 7. Una tabla con la MISMA fila repetida (eso SI es degeneracion) ------
const tablaIgual = "| columna | valor |\n|---|---|\n" + "| a | 1 |\n".repeat(30);
const d7 = app.detectarRepeticionDegenerada(tablaIgual);
check(
  "una tabla con la misma fila repetida 30 veces SI se marca",
  !!d7,
  d7 ? `${d7.tipo} "${d7.palabra}" x${d7.repeticiones}` : "NO detectada",
);

// --- 8. Al continuar, lo ya escrito NO se borra (E36/E64) -------------------
//
// El caso real del 08/12/2026: al continuar una respuesta larguisima (126 000
// caracteres), el detector encontraba la racha en el texto PREVIO y el
// mensaje se quedaba con 40 caracteres: el usuario perdia todo lo que ya
// habia leido.
const largo = "LONGITUD " + "contenido del modelo ".repeat(6000);
const r1 = app.recortarRepeticionEnContinuacion(largo, "la continuacion");
check(
  "una racha en el texto PREVIO no hace perder lo escrito",
  r1.texto.startsWith("LONGITUD ") && r1.texto.length >= largo.length,
  `${largo.length} -> ${r1.texto.length} caracteres`,
);

// Y al reves: si la racha empieza en lo NUEVO, se recorta lo nuevo.
//
// El texto previo tiene que estar LIMPIO (si no, la racha se encontraria ahi
// y el corte seria distinto: es justo el caso anterior).
const previoLimpio =
  "Aqui va el juego:\n\n" +
  Array.from({ length: 50 }, (_, i) => `  ctx.moveTo(${i}, ${i * 2});`).join("\n") +
  "\n";
const nuevoConRacha = "util\n" + "ctx Aura: undefined;\n".repeat(20);
const r2 = app.recortarRepeticionEnContinuacion(previoLimpio, nuevoConRacha);
check(
  "una racha en el texto NUEVO se recorta",
  !r2.texto.includes("ctx Aura: undefined;") &&
    r2.texto.startsWith(previoLimpio),
  r2.racha
    ? `recortada (${r2.racha.tipo} x${r2.racha.repeticiones})`
    : "NO detectada",
);
check(
  "y lo ya escrito se conserva entero",
  r2.texto.includes(previoLimpio),
  `${previoLimpio.length} -> ${r2.texto.length}`,
);

console.log(
  fallos === 0 ? "\n✅ detector de rachas correcto\n" : `\n❌ ${fallos} fallos\n`,
);
process.exit(fallos === 0 ? 0 : 1);

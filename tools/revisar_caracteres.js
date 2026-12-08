/**
 * Comprueba que un fichero Markdown solo tiene caracteres imprimibles
 * (permite acentos y simbolos de puntuacion, pero no caracteres de otros
 * alfabetos, que se colaron por error al escribir).
 *
 * Uso: node tools/revisar_caracteres.js <fichero>
 */
const fs = require("fs");

const fichero = process.argv[2];
if (!fichero) {
  console.error("uso: node tools/revisar_caracteres.js <fichero>");
  process.exit(1);
}

const PERMITIDOS =
  /[áéíóúñÁÉÍÓÚÑüÜàèìòùâêîôûäëïöüçÀÈÌÒÙÂÊÎÔÛÄËÏÖÜÇ¿¡—–…·•→≤≥×«»“”‘’€§¶©®™°±÷²³ℹ️]/;

const lineas = fs.readFileSync(fichero, "utf8").split("\n");
let malos = 0;

lineas.forEach((linea, i) => {
  for (const ch of linea) {
    const code = ch.codePointAt(0);
    if (code < 32) continue; // control
    if (code < 127) continue; // ASCII
    if (PERMITIDOS.test(ch)) continue;
    console.log(
      `  línea ${i + 1}: '${ch}' (U+${code.toString(16).toUpperCase()})  <<  ${linea.slice(0, 70)}`,
    );
    malos++;
  }
});

console.log(
  malos === 0
    ? `OK: ${fichero} solo tiene caracteres permitidos`
    : `${fichero}: ${malos} caracteres fuera del español`,
);
process.exit(malos === 0 ? 0 : 1);

#!/usr/bin/env node
/**
 * Actualiza las cifras de lineas del README (y de tests/README.md).
 *
 * El grupo de pruebas `test_readme_cifras.js` falla cuando el codigo crece y
 * el README no se actualiza. Actualizar las cifras a mano es fragil (el
 * separador de miles cambia: "34115" vs "34.115"), asi que aqui se hace
 * siempre igual.
 *
 * Uso: node tools/actualizar_cifras_readme.js
 */
const fs = require("fs");
const path = require("path");

const REPO = path.join(__dirname, "..");

/** Cuenta lineas como hace `wc -l` (una por salto de linea). */
function lineas(texto) {
  let n = 0;
  for (let i = 0; i < texto.length; i++) if (texto[i] === "\n") n++;
  return n;
}

/** El formato que usa el README: "34.115" (con punto). */
function conSeparador(n) {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

const js = lineas(fs.readFileSync(path.join(REPO, "msn-ai.js"), "utf8"));
const html = lineas(fs.readFileSync(path.join(REPO, "msn-ai.html"), "utf8"));
const css = lineas(fs.readFileSync(path.join(REPO, "styles.css"), "utf8"));
const total = js + html + css;

const ficheros = ["README.md", path.join("tests", "README.md")];
for (const f of ficheros) {
  const p = path.join(REPO, f);
  if (!fs.existsSync(p)) continue;
  let t = fs.readFileSync(p, "utf8");
  const antes = t;
  t = t.replace(/JavaScript: [\d.]+ líneas/g, `JavaScript: ${conSeparador(js)} líneas`);
  t = t.replace(/HTML: [\d.]+ líneas/g, `HTML: ${conSeparador(html)} líneas`);
  t = t.replace(/CSS: [\d.]+ líneas/g, `CSS: ${conSeparador(css)} líneas`);
  t = t.replace(/[\d.]+ líneas totales/g, `${conSeparador(total)} líneas totales`);
  t = t.replace(
    /msn-ai\.js(\s+)# JavaScript \([\d.]+ líneas\)/,
    `msn-ai.js                # JavaScript (${conSeparador(js)} líneas)`,
  );
  t = t.replace(
    /msn-ai\.html(\s+)# HTML \([\d.]+ líneas\)/,
    `msn-ai.html              # HTML (${conSeparador(html)} líneas)`,
  );
  t = t.replace(
    /styles\.css(\s+)# CSS \([\d.]+ líneas\)/,
    `styles.css               # CSS (${conSeparador(css)} líneas)`,
  );
  if (t !== antes) {
    fs.writeFileSync(p, t);
    console.log(`actualizado: ${f}`);
  } else {
    console.log(`sin cambios: ${f}`);
  }
}

console.log(
  `lineas: js=${js} html=${html} css=${css} total=${total}`,
);

/**
 * Pruebas de la ronda E41: la respuesta CORRUPTA del modelo se limpia.
 *
 * E41 responde a lo que aparecio en las pruebas del 27/11/2026 con
 * minimax-m3.1-flash:cloud: el modelo devolvia el texto con BASURA de otro
 * idioma ("Buscó grandeza y市场价 spectator impact"), con la plantilla del
 * modelo asomando ("</think>") y con la respuesta reescribiendose desde
 * el principio. Medido contra el servidor real: 4 de cada 10 llamadas.
 *
 * No es un fallo de la app (el servidor devuelve el texto asi), pero el
 * usuario ve basura y cree que la app esta rota. Ademas la basura se
 * reenvia como prefill de la continuacion, asi que se propaga.
 *
 * Lo que se comprueba aqui:
 *  - La limpieza quita lo que se ha podido quitar.
 *  - NO toca una respuesta limpia, ni una respuesta legitima en otro
 *    idioma (aqui los trozos van separados por espacios).
 *  - Los dos caminos (chat individual y sala de expertos) la usan.
 *  - La respuesta corrupta se marca como incompleta, con su aviso.
 */
const fs = require("fs");
const path = require("path");

const REPO = path.join(__dirname, "..", "..");
const src = fs.readFileSync(path.join(REPO, "msn-ai.js"), "utf8");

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

/** Extrae un metodo de msn-ai.js y lo evalua sobre un objeto de pruebas. */
function extraer(nombre) {
  let i = src.indexOf(`MSNAI.prototype.${nombre} = function`);
  const idxAsync = src.indexOf(`MSNAI.prototype.${nombre} = async function`);
  if (i === -1) i = idxAsync;
  if (i === -1) return null;
  const ini = src.indexOf("{", i);
  let depth = 0;
  let fin = ini;
  for (; fin < src.length; fin++) {
    if (src[fin] === "{") depth++;
    else if (src[fin] === "}") {
      depth--;
      if (depth === 0) break;
    }
  }
  const cuerpo = src.slice(i, fin + 1);
  return new Function(
    cuerpo.replace(/^MSNAI\.prototype\.[A-Za-z0-9_]+ = function/, "return function"),
  )();
}

const sanear = extraer("sanearTextoCorrupto");
const t = (clave) => {
  try {
    const d = JSON.parse(
      fs.readFileSync(path.join(REPO, "lang", "es.json"), "utf8"),
    );
    return d.chat[clave];
  } catch (e) {
    return undefined;
  }
};

// ------------------------------------------------------------------ el metodo
check("existe el saneador de texto corrupto", !!sanear);

if (sanear) {
  const app = { t: (k) => t(k) };
  app.sanearTextoCorrupto = (...args) => sanear.apply(app, args);
  // El saneador avisa por consola: aqui solo interesa el resultado.
  const warnOriginal = console.warn;
  console.warn = () => {};

  // --- La basura de otro idioma pegada dentro de la frase -------------------
  const pegada = app.sanearTextoCorrupto(
    "Buscó grandeza y市场价 spectator impact, en especial la arquitectura.",
  );
  check(
    "la basura pegada a una palabra se quita",
    pegada.corrupto && !pegada.texto.includes("市场价"),
    pegada.texto,
  );
  check(
    "y el resto de la frase se conserva",
    pegada.texto.includes("Buscó grandeza y spectator impact"),
  );

  // --- La basura con puntuacion de otro idioma -----------------------------
  const conComa = app.sanearTextoCorrupto(
    "una gran capacidad para emotionally，移动 and motion.  \n\nApareció en Italia.",
  );
  check(
    "la basura con coma de otro idioma se quita",
    conComa.corrupto && !conComa.texto.includes("移动"),
    conComa.texto,
  );

  // --- La plantilla del modelo asomando -------------------------------------
  const conTag = app.sanearTextoCorrupto(
    "El arte barroco floreció. </think>El **arte barroco** floreció entre 1600 y 1750.",
  );
  check(
    "la etiqueta de razonamiento residual se quita",
    conTag.corrupto && !conTag.texto.includes("think"),
    conTag.texto,
  );

  // --- Los caracteres de ancho cero ------------------------------------------
  const conCero = app.sanearTextoCorrupto(
    "El arte barroco floreció. </think>El **arte barroco** floreció.",
  );
  check(
    "los caracteres de ancho cero se quitan",
    conCero.corrupto && !/[\u200B-\u200D\uFEFF]/.test(conCero.texto),
  );

  // --- La respuesta que se reescribe desde el principio ---------------------
  const reescrita = app.sanearTextoCorrupto(
    "El **arte barroco** se desarrolló aproximadamente entre 1600 y 1750. " +
      "Se caracterizó por el dramatismo. </think>" +
      "El **arte barroco** se desarrolló aproximadamente entre 1600 y 1750, " +
      "especialmente en Italia. Fin.",
  );
  check(
    "la respuesta reescrita no se lee dos veces",
    reescrita.corrupto &&
      (reescrita.texto.match(/El \*\*arte barroco\*\*/g) || []).length === 1,
    `${(reescrita.texto.match(/El \*\*arte barroco\*\*/g) || []).length} veces`,
  );

  // --- Lo que NO se debe tocar ----------------------------------------------
  const limpio = app.sanearTextoCorrupto(
    "El arte barroco se desarrolló en Europa entre 1600 y 1750, con dramatismo " +
      "y contraste de luces. Es el estilo queuled de Bernini y Rubens.",
  );
  check("una respuesta limpia no se toca", !limpio.corrupto, limpio.detalles.join(", "));

  const japones = app.sanearTextoCorrupto(
    "El arte barroco es un estilo artístico. 日本語のテキストです。 Esto es normal.",
  );
  check(
    "una respuesta legitima en otro idioma no se toca",
    !japones.corrupto && japones.texto.includes("日本語のテキストです"),
    japones.detalles.join(", "),
  );

  const palabraCjk = app.sanearTextoCorrupto(
    "El arte barroco 风格 se desarrolló en Europa por todo el continente.",
  );
  check(
    "una palabra de otro idioma bien separada no se toca",
    !palabraCjk.corrupto && palabraCjk.texto.includes("风格"),
  );

  // --- Un bloque de codigo NO se puede deformar ----------------------------
  const conCodigo = app.sanearTextoCorrupto(
    "Ejemplo:\n\n```js\nfunction h() {\n    if (a) {\n        return 1;\n    }\n}\n```\n" +
      "Fin y市场价 algo más.",
  );
  check(
    "la sangria del bloque de codigo se conserva",
    conCodigo.texto.includes("    if (a) {") &&
      conCodigo.texto.includes("        return 1;"),
    JSON.stringify(conCodigo.texto.slice(0, 80)),
  );
  check(
    "y la basura se quita igualmente",
    !conCodigo.texto.includes("市场价"),
  );

  console.warn = warnOriginal;
}

// ------------------------------------------------------------- donde se usa
check(
  "la sala de expertos sanea la respuesta",
  /sendToAIWithoutStreaming[\s\S]{0,90000}?sanearTextoCorrupto\(/.test(src),
);
check(
  "el chat individual sanea la respuesta",
  /sanearYRepintar[\s\S]{0,4000}?sanearTextoCorrupto\(/.test(src),
);
check(
  "la sala marca la respuesta corrupta como incompleta",
  /truncatedReason:\s*"corrupted"/.test(src),
);
check(
  "el chat individual marca la respuesta corrupta como incompleta",
  /truncatedNotice[\s\S]{0,400}?chat\.response_corrupted/.test(src),
);
check(
  "la sala avisa con el texto de la respuesta corrupta",
  /truncatedReason === "corrupted"[\s\S]{0,600}?chat\.response_corrupted/.test(src),
);

// ------------------------------------------------------------------ i18n
check(
  "existe el aviso de respuesta corrupta en español",
  !!t("response_corrupted"),
  (t("response_corrupted") || "").slice(0, 60),
);
{
  const ficheros = fs
    .readdirSync(path.join(REPO, "lang"))
    .filter((f) => f.endsWith(".json") && f !== "index.json");
  let conClave = 0;
  const faltan = [];
  for (const f of ficheros) {
    try {
      const d = JSON.parse(
        fs.readFileSync(path.join(REPO, "lang", f), "utf8"),
      );
      if (d.chat && d.chat.response_corrupted) conClave++;
      else faltan.push(f);
    } catch (e) {
      faltan.push(f);
    }
  }
  check(
    "el aviso existe en los 22 idiomas",
    conClave === 22 && faltan.length === 0,
    `${conClave}/${ficheros.length}${faltan.length ? " faltan: " + faltan.join(", ") : ""}`,
  );
}

console.log(`\nRESULTADO: ${passed} pruebas correctas, ${failed} fallidas`);
process.exit(failed === 0 ? 0 : 1);

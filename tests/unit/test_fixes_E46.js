/**
 * Pruebas de la ronda E46: el turno que se queda sin respuesta, el
 * detector de respuestas degradadas, el resaltado ampliado y la
 * previsualizacion del markdown.
 *
 * Reportado por QA el 28/11/2026:
 *
 *  1. En un chat individual LOCAL se veia el razonamiento y las
 *     estadisticas, pero NO la respuesta, y Ollama seguia trabajando: el
 *     usuario tuvo que detener la consulta a mano (tras 577 s).
 *  2. El detector de respuestas degradadas "funcionaba a veces y en otras
 *     no": la corrupcion al FINAL del texto no se limpiaba nunca.
 *  3. El resaltado de palabras reservadas era muy-poor: el bundle de
 *     highlight.js que se carga solo trae 36 lenguajes.
 *  4. En un bloque de markdown no habia forma de VER el markdown ya
 *     renderizado.
 */
const fs = require("fs");
const path = require("path");

const REPO = path.join(__dirname, "..", "..");
const read = (p) => fs.readFileSync(path.join(REPO, p), "utf8");
const src = read("msn-ai.js");
const css = read("styles.css");
const html = read("msn-ai.html");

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

/** Extrae un metodo de MSNAI.prototype (con o sin async). */
function extraer(nombre) {
  let i = src.indexOf(`MSNAI.prototype.${nombre} = function`);
  const idxAsync = src.indexOf(`MSNAI.prototype.${nombre} = async function`);
  if (i === -1) i = idxAsync;
  if (i === -1) return null;
  const ini = src.indexOf("{", i);
  let depth = 0,
    fin = ini;
  for (; fin < src.length; fin++) {
    if (src[fin] === "{") depth++;
    else if (src[fin] === "}") {
      depth--;
      if (depth === 0) break;
    }
  }
  const s = src.slice(i, fin + 1);
  return new Function(
    s.replace(
      /^MSNAI\.prototype\.([A-Za-z0-9_]+) = (async )?function/,
      "return $2function $1",
    ),
  )();
}

/** Extrae un metodo DECLARADO dentro de la clase. */
function extraerDeClase(nombre) {
  const re = new RegExp(`\\n  ${nombre}\\s*\\(([^)]*)\\)\\s*\\{`);
  const m = re.exec(src);
  if (!m) return null;
  const ini = src.indexOf("{", m.index);
  let depth = 0,
    fin = ini;
  for (; fin < src.length; fin++) {
    if (src[fin] === "{") depth++;
    else if (src[fin] === "}") {
      depth--;
      if (depth === 0) break;
    }
  }
  const cuerpo = src.slice(ini + 1, fin);
  return new Function(`return function ${nombre}(${m[1]}) {${cuerpo}}`)();
}

// ===================================================================
console.log("\n=== E46.1: el turno dice lo que esta pasando ===\n");
// ===================================================================
{
  check(
    "existe el aviso de estado (no es un error)",
    !!extraer("attachStatusNotice") && !!extraer("setStatusNotice"),
  );
  check(
    "el aviso de estado se pinta en los tres sitios",
    (src.match(/attachStatusNotice\(/g) || []).length >= 4,
    `${(src.match(/attachStatusNotice\(/g) || []).length} llamadas`,
  );
  check(
    "al reintentar sin razonamiento se AVISA al usuario",
    /chat\.retrying_without_reasoning/.test(src) &&
      /setStatusNotice\(\s*chat,\s*aiMessage/.test(src),
  );
  check(
    "el aviso se quita cuando el turno termina",
    /setStatusNotice\(chat, aiMessage, ""\)/.test(src),
  );
  check(
    "y cuando la espera es larga se dice cuanto va a tardar",
    /chat\.long_wait/.test(src) && /esperaMs > 90000/.test(src),
  );
  check(
    "el aviso tiene su estilo (no parece un error)",
    /\.message-status-notice \{/.test(css),
  );

  // La clave de traduccion tiene que estar en los 22 idiomas.
  const idiomas = fs
    .readdirSync(path.join(REPO, "lang"))
    .filter((f) => f.endsWith(".json") && f !== "index.json");
  const sinClave = idiomas.filter((f) => {
    const d = JSON.parse(read(path.join("lang", f)));
    return !(
      d.chat &&
      typeof d.chat.retrying_without_reasoning === "string" &&
      typeof d.chat.long_wait === "string"
    );
  });
  check(
    "los dos avisos tienen traduccion en los 22 idiomas",
    sinClave.length === 0,
    sinClave.length ? `sin clave: ${sinClave.join(", ")}` : `${idiomas.length} idiomas`,
  );
}

// ===================================================================
console.log("\n=== E46.2: el detector de respuestas degradadas ===\n");
// ===================================================================
{
  const sanear = extraer("sanearTextoCorrupto");
  check("existe sanearTextoCorrupto", !!sanear);

  if (sanear) {
    const app = { sanearTextoCorrupto: sanear };

    // Las muestras REALES del HAR de las pruebas del 28/11/2026.
    //
    // E47: la corrupcion se quita pero el espacio INICIAL se conserva (antes
    // lo quitaba un .trim()): ese espacio es la sangria del bloque de codigo
    // cuando el fragmento es la continuacion de una respuesta cortada.
    const reales = [
      ["se显示a un mensaje de error.", "se a un mensaje de error."],
      ["La simplicidad es una特征villeza.", "La simplicidad es una villeza."],
      ["se相对于", "se"],
      [" datos来自", " datos"],
      [" sistema常用", " sistema"],
      ["¿Se初始", "¿Se"],
      ["una所谓", "una"],
    ];
    let fallos = 0;
    for (const [entra, sale] of reales) {
      const r = app.sanearTextoCorrupto.call(app, entra);
      if (r.texto !== sale || !r.corrupto) {
        fallos++;
        console.log(
          `       ${JSON.stringify(entra)} -> ${JSON.stringify(r.texto)} (se esperaba ${JSON.stringify(sale)})`,
        );
      }
    }
    check(
      "la corrupcion REAL del HAR se limpia (los 7 casos)",
      fallos === 0,
      `${reales.length - fallos}/${reales.length}`,
    );

    // Y lo que NO se debe tocar.
    const intactos = [
      "Hola, esto es español normal.",
      "这是完整的中文句子，不应该被删除。",
      "usó 中文 y luego",
      "const a = 1; // 中文注释",
    ];
    const tocados = intactos.filter(
      (t) => app.sanearTextoCorrupto.call(app, t).texto !== t,
    );
    check(
      "un texto limpio no se toca (ni en chino)",
      tocados.length === 0,
      tocados.join(" | "),
    );

    check(
      "la corrupcion al FINAL del texto si se detecta (era el fallo)",
      !/\[A-Za-z0-9_\]\[[^\]]+\]\+\(\?=\\s\*\[A-Za-z0-9\]\)/.test(src),
    );
  }
}

// ===================================================================
console.log("\n=== E46.3: el resaltado llega a mas lenguajes ===\n");
// ===================================================================
{
  check(
    "existe cargarLenguajeExtra",
    !!extraer("cargarLenguajeExtra"),
  );
  check(
    "los lenguajes que faltan se piden al CDN",
    /cdn-assets@11\.10\.0\/languages/.test(src),
  );
  check(
    "y solo se pide el que aparece (no todos)",
    /hljsCargados/.test(src),
  );
  check(
    "al cargar el lenguaje se repinta el chat",
    /markdownCache\.clear\(\)/.test(src),
  );
  check(
    "el paquete de CDN es el del NAVEGADOR (no el CommonJS)",
    !/highlight\.js@.*lib\/languages/.test(src),
  );
}

// ===================================================================
console.log("\n=== E46.4: el markdown se puede ver renderizado ===\n");
// ===================================================================
{
  check(
    "existe el boton de previsualizacion",
    /code-block-preview-btn/.test(src),
  );
  check(
    "solo aparece en los bloques de markdown",
    /\^\(markdown\|md\|mdx\)\$/.test(src),
  );
  check(
    "y esta al lado del de copiar",
    /code-block-preview-btn[\s\S]{0,400}toolbar\.appendChild\(previewBtn\)/.test(
      src,
    ),
  );
  check(
    "el boton alterna entre el codigo y el render",
    /code-block-preview/.test(src),
  );
  check(
    "la previsualizacion tiene su estilo",
    /\.code-block-preview \{/.test(css),
  );
}

// ===================================================================
console.log("\n=== E46.5: el detector de respuestas degradadas ===\n");
// ===================================================================
{
  const detectar = extraer("detectarRepeticionDegenerada");
  const enCola = extraer("detectarRepeticionEnCola");
  const bloque = extraer("detectarRepeticionDeBloque");
  const frase = extraer("detectarRepeticionDeFrase");
  check("existe detectarRepeticionDegenerada", !!detectar);
  check("existe detectarRepeticionDeBloque", !!bloque);
  check("existe detectarRepeticionDeFrase (E69)", !!frase);

  if (detectar && bloque) {
    const app = {
      detectarRepeticionDegenerada: detectar,
      detectarRepeticionDeBloque: bloque,
      detectarRepeticionDeFrase: frase,
    };

    // El caso REAL del 28/11/2026: minimax repitio "## 33. Many" 79 veces,
    // cada una con una linea vacia por medio. El detector de palabra (el
    // unico que habia) NO lo pillaba y la app guardaba 40.422 caracteres de
    // basura.
    const real =
      "## 26. Soluciones de los ejercicios practicos\n\n" +
      "Contenido util que se conserva antes de la racha.\n\n" +
      "## 33. Many\n\n".repeat(20) +
      "## 33\n\n📊 Estadísticas";
    const r = app.detectarRepeticionDegenerada.call(app, real);
    check(
      "una LINEA repetida (con lineas vacias entre medias) se detecta",
      r && r.tipo === "bloque" && r.repeticiones >= 20,
      r ? `${r.tipo}, ${r.repeticiones}x "${r.palabra}"` : "no detectada",
    );
    check(
      "y el corte cae donde empieza la racha (no antes)",
      r && real.slice(r.inicio, r.inicio + 11) === "## 33. Many",
      r ? JSON.stringify(real.slice(r.inicio, r.inicio + 20)) : "",
    );

    // Un bloque de DOS lineas repetido (el caso "## 33. English : strings" +
    // "Unicode no puede representarse...").
    const dosLineas =
      "## 33. English\n\nUnicode no puede representarse\n\n".repeat(10) +
      "final";
    const r2 = app.detectarRepeticionDegenerada.call(app, dosLineas);
    check(
      "un bloque de DOS lineas repetido tambien se detecta",
      !!r2 && r2.tipo === "bloque",
      r2 ? `${r2.repeticiones}x` : "no detectada",
    );

    // Y lo que NO se debe marcar.
    const limpios = [
      "# Titulo\n\nUn parrafo normal.\n\n- uno\n- dos\n".repeat(5),
      "Hola, esto es una respuesta corriente y un poco larga pero normal.",
      "| a | b |\n|---|---|\n| 1 | 2 |\n",
    ];
    const falsos = limpios.filter(
      (t) => app.detectarRepeticionDegenerada.call(app, t) !== null,
    );
    check(
      "un texto normal NO se marca como degradado",
      falsos.length === 0,
      falsos.length ? `${falsos.length} falsos positivos` : "sin falsos positivos",
    );

    // El caso viejo (la misma palabra) sigue funcionando.
    const palabra = app.detectarRepeticionDegenerada.call(
      app,
      "texto ".repeat(5) + "ethical ".repeat(30),
    );
    check(
      "el detector de PALABRA repetida sigue funcionando",
      palabra && palabra.tipo === "palabra",
      palabra ? palabra.tipo : "no detectada",
    );
  }

  if (enCola && bloque) {
    const app = { detectarRepeticionEnCola: enCola, detectarRepeticionDeBloque: bloque };
    const racha = "## 33. Many\n\n".repeat(25);
    const r = app.detectarRepeticionEnCola.call(
      app,
      "Una introduccion larga para que la cola tenga contexto. ".repeat(6) + racha,
    );
    check(
      "la racha se detecta EN VIVO (en la cola, no solo al final)",
      !!r && r.tipo === "bloque",
      r ? `${r.tipo}, ${r.repeticiones}x` : "no detectada",
    );
  }
}

console.log(`\nRESULTADO: ${passed} pruebas correctas, ${failed} fallidas`);
process.exit(failed === 0 ? 0 : 1);

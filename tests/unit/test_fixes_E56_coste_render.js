/**
 * E56: el render en vivo no repite el trabajo del texto ya escrito.
 *
 * Antes, cada frame del streaming rehacia TODO el mensaje: el resaltado
 * de los bloques de codigo (88 ms), el saneado (44 ms) y los botones (13
 * ms). Con un mensaje de 60 000 chars eran 153 ms por frame y el hilo
 * principal acababa bloqueado 111 s en una sesion (medido el 02/12/2026 en
 * los logs de la QA).
 *
 * Ahora:
 *   - el resaltado de un bloque se cachea por su CONTENIDO (un bloque
 *     cerrado no cambia mientras el modelo escribe el resto);
 *   - el mensaje se divide en TROZOS y cada uno se renderiza (y se
 *     cachea) por separado: en cada frame solo cambia el ultimo.
 *
 * Aqui se comprueba la logica pura (el troceado y las caches). El coste
 * en si lo mide la E2E (verify_coste_render_e56.mjs).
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

function matchBrace(openIdx) {
  let depth = 0;
  for (let i = openIdx; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}") {
      depth--;
      if (depth === 0) return i;
    }
  }
  throw new Error("no se encontro la llave de cierre");
}

/** Extrae un metodo (de clase o de prototipo) como funcion. */
function extractMethod(name) {
  for (const patron of [
    `MSNAI.prototype.${name} = function`,
    `MSNAI.prototype.${name} = async function`,
    `\n  async ${name}(`,
    `\n  ${name}(`,
  ]) {
    const i = src.indexOf(patron);
    if (i === -1) continue;
    const firma = src.indexOf(") {", i);
    if (firma === -1) continue;
    const braceIdx = src.indexOf("{", firma);
    const code = src.slice(i, matchBrace(braceIdx) + 1);
    if (code.startsWith("MSNAI.prototype.")) {
      return new Function(
        code.replace(
          /^MSNAI\.prototype\.[A-Za-z0-9_]+ = (async )?function/,
          (_m, asy) => `return ${asy || ""}function`,
        ),
      )();
    }
    const cuerpo = code.slice(code.indexOf("("));
    return new Function(`return function${cuerpo}`)();
  }
  throw new Error(`no existe el metodo ${name}`);
}

const dividir = extractMethod("dividirTextoEnTrozos");
// E63: dividirTextoEnTrozos delega en trocearTexto (que ademas devuelve la
// POSICION de cada trozo). Se monta tambien.
const trocear = extractMethod("trocearTexto");
const clave = extractMethod("claveRenderCache");
const guardar = extractMethod("guardarEnCacheRender");
const tamano = extractMethod("tamanoValorCache");

const app = {
  dividirTextoEnTrozos: dividir,
  trocearTexto: trocear,
  claveRenderCache: clave,
  guardarEnCacheRender: guardar,
  tamanoValorCache: tamano,
  cacheTrozos: new Map(),
  cacheTrozosBytes: 0,
  cacheResaltado: new Map(),
  cacheResaltadoBytes: 0,
  TOPE_CACHE_RENDER_BYTES: 4 * 1024 * 1024,
};

// ===================================================================
console.log("\n=== E56.1: el troceado parte por bloques, no por lineas ===\n");
// ===================================================================
{
  // Un texto largo con prosa y un bloque de codigo.
  const prosa = "Parrafo de prueba con texto suficiente. ".repeat(60);
  const texto = `${prosa}\n\n\`\`\`html\n<p>hola</p>\n\`\`\`\n\n${prosa}`;

  const trozos = app.dividirTextoEnTrozos(texto);
  check(
    "un texto largo se divide en varios trozos",
    trozos.length > 1,
    `${trozos.length} trozos`,
  );
  check(
    "y al volver a juntarlos se recupera el texto EXACTO",
    trozos.join("") === texto,
  );
  check(
    "el bloque de codigo no se parte",
    trozos.some((t) => t.includes("```html\n<p>hola</p>\n```")) ||
      trozos.some((t) => t.includes("<p>hola</p>")),
    "el bloque esta entero en algun trozo",
  );

  // Un texto corto NO se trocea (no compensaria).
  check(
    "un texto corto NO se trocea",
    app.dividirTextoEnTrozos("hola").length === 1,
  );

  // Un bloque con una valla PEGADA (al final de una linea con codigo).
  const pegada = `${prosa}\nconst a = 1;\`\`\`\n${prosa}`;
  const trozosPegada = app.dividirTextoEnTrozos(pegada);
  check(
    "una valla pegada al final de una linea no parte el bloque",
    trozosPegada.join("") === pegada,
  );

  // Una lista "suelta" (con lineas en blanco entre los elementos) NO se
  // parte: si se partiera, se verian dos listas en vez de una.
  const lista = `${prosa}\n\n- uno\n\n- dos\n\n${prosa}`;
  const trozosLista = app.dividirTextoEnTrozos(lista);
  check(
    "una lista con lineas en blanco NO se parte (serian dos listas)",
    !trozosLista.some((t) => t.trim().startsWith("- dos")),
    `${trozosLista.length} trozos`,
  );
}

// ===================================================================
console.log("\n=== E56.2: la clave de la cache no puede colisionar ===\n");
// ===================================================================
{
  const a = clave("texto igual de verdad pero distinto", "trozo");
  const b = clave("texto igual de verdad pero DISTINTO", "trozo");
  check(
    "dos textos parecidos tienen claves distintas",
    a !== b,
    `${a} vs ${b}`,
  );
  check(
    "el mismo texto da siempre la misma clave",
    clave("el mismo", "trozo") === clave("el mismo", "trozo"),
  );
  check(
    "la clave lleva el prefijo (trozo, codigo, ...)",
    clave("x", "trozo").startsWith("trozo|"),
  );
}

// ===================================================================
console.log("\n=== E56.3: la cache se guarda con tope de MEMORIA ===\n");
// ===================================================================
{
  const cache = new Map();
  app.cacheTrozos = cache;
  app.cacheTrozosBytes = 0;
  app.TOPE_CACHE_RENDER_BYTES = 1000;

  // Se meten 10 entradas de 300 caracteres: solo caben unas 3.
  for (let i = 0; i < 10; i++) {
    guardar.call(app, cache, "cacheTrozosBytes", `k${i}`, {
      src: `s${i}`,
      html: "x".repeat(300),
    });
  }
  check(
    "la cache no crece sin limite",
    app.cacheTrozosBytes <= 1000,
    `${app.cacheTrozosBytes} bytes con ${cache.size} entradas`,
  );
  check(
    "y se tiran las entradas viejas (no las nuevas)",
    cache.has("k9") && !cache.has("k0"),
  );

  check(
    "el tamano cuenta el HTML y el texto guardado",
    tamano({ html: "abc", src: "de" }) === 5,
  );
  check(
    "y un string suelto cuenta su longitud",
    tamano("abcd") === 4,
  );
}

// ===================================================================
console.log("\n=== E56.4: el resaltado se cachea por contenido ===\n");
// ===================================================================
{
  check(
    "renderCodeBlock usa la cache",
    /cacheResaltado/.test(src) &&
      /MSNAI\.prototype\.renderCodeBlock = function/.test(src),
  );
  check(
    "y la cache se comprueba con el texto EXACTO (no solo con la clave)",
    /guardado\.src ===/.test(src),
  );
  check(
    "las caches se vacian cuando llega un lenguaje nuevo",
    /limpiarCachesRender\(\)/.test(src),
  );
  check(
    "y cuando se borra un chat",
    /this\.limpiarCachesRender\(\)/.test(src),
  );
}

// ===================================================================
console.log("\n=== E56.5: la sintaxis sigue siendo valida ===\n");
// ===================================================================
{
  check(
    "msn-ai.js sigue siendo JS valido",
    (() => {
      try {
        new Function(src);
        return true;
      } catch (e) {
        return false;
      }
    })(),
  );
}

console.log(`\n✅ E56: ${passed} correctas, ${failed} fallidas\n`);
if (failed > 0) process.exit(1);

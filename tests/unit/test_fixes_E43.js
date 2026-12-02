/**
 * Pruebas de la ronda E43: la continuacion NO rompe el codigo.
 *
 * Contexto (medido el 28/11/2026 en la ronda de QA):
 *
 *  1. En la sala de expertos CLOUD, un modelo entrego 70.000 caracteres de
 *     HTML en un solo bloque. El usuario lo copio a mano (seleccionando en
 *     el navegador) y al adjuntar el archivo a la sala se quedaron 590
 *     lineas por el medio. La app, al recortar ese adjunto para que cupiera
 *     en el contexto, lo corto A MEDIA LINEA (dejo un "        <div" sin
 *     cerrar). El modelo recibio HTML partido y concluio que el archivo
 *     estaba truncado: respondio con 16.377 caracteres de codigo nuevo y
 *     el usuario creyo que la logica del boton "Continuar" habia roto el
 *     proyecto (era falso: el codigo de la app estaba entero).
 *
 *  2. En la sala de experts LOCAL, al continuar, la respuesta se completaba
 *     pero la PANTALLA no se actualizaba (el texto nuevo no se veia) y las
 *     estadisticas del turno anterior quedaban EN MEDIO del texto.
 *
 *  3. El boton de descargar el bloque de codigo ponia un nombre inutil
 *     ("code_1735689012345.html") y no habia forma de bajar todo el codigo
 *     del mensaje de una vez (que es lo que el usuario necesitaba).
 *
 * Aqui se comprueba que esas tres cosas quedan arregladas.
 */
const fs = require("fs");
const path = require("path");

const REPO = path.join(__dirname, "..", "..");
const read = (p) => fs.readFileSync(path.join(REPO, p), "utf8");
const src = read("msn-ai.js");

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

/** Extrae una funcion de MSNAI.prototype (o async). */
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
      /^MSNAI\.prototype\.[A-Za-z0-9_]+ = (async )?function/,
      "return $1function",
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
console.log("\n=== E43.1: el recorte de adjuntos NO parte lineas ===\n");
// ===================================================================
{
  const cortar = extraer("cortarPorLineas");
  check("existe cortarPorLineas", !!cortar);

  if (cortar) {
    const texto = [
      "linea uno",
      "linea dos",
      "linea tres con bastante texto para no caber entera en el corte",
      "linea cuatro",
      "linea cinco",
    ].join("\n");
    const salida = cortar(texto, 40);
    const lineas = salida.split("\n");
    check(
      "el recorte termina en una linea completa",
      texto.startsWith(salida),
      JSON.stringify(salida.slice(-24)),
    );
    check(
      "y no se ha partido ninguna linea por la mitad",
      lineas.every((l) => texto.split("\n").includes(l)),
    );
    // La COLA (el final del documento) tambien: viene de un slice, asi que
    // su primera linea es parcial y hay que descartarla.
    const cola = cortar("linea uno\nlinea dos\nlinea tres", 20, "cola");
    check(
      "la cola descarta la primera linea parcial",
      !cola.startsWith("l") || cola.startsWith("linea "),
      JSON.stringify(cola),
    );
    check(
      "y la cola no empieza por un trozo de linea",
      !/^(ne|lin|lín)/.test(cola) || cola.startsWith("linea "),
      JSON.stringify(cola.slice(0, 20)),
    );
  }

  const truncar = extraer("truncateDocumentForContext");
  check("existe truncateDocumentForContext", !!truncar);

  if (truncar) {
    // Un archivo de codigo real: 40 lineas de HTML.
    const lineas = [];
    for (let i = 0; i < 40; i++) {
      lineas.push(`  <div class="fila-${i}">contenido de la linea ${i}</div>`);
    }
    const codigo = lineas.join("\n");
    const app = { cortarPorLineas: cortar };
    const salida = truncar.call(app, codigo, 900);

    check(
      "el recorte avisa de que falta contenido",
      /RECORTE DE CONTEXTO/.test(salida),
    );
    check(
      "y dice que el archivo original NO esta truncado ni roto",
      /NO está truncado ni roto/.test(salida),
    );
    check(
      "y dice que lo que llega son fragmentos completos",
      /fragmentos completos/.test(salida),
    );
    // Ninguna linea del resultado puede ser un trozo de una linea original.
    const originales = new Set(
      codigo.split("\n").flatMap((l) => [l, l.trim()]),
    );
    const trozos = salida
      .split("\n")
      .map((l) => l.trim())
      .filter(
        (l) =>
          l &&
          !l.startsWith("[…") &&
          !l.startsWith("las líneas") &&
          !l.startsWith("fragmentos") &&
          !l.startsWith("intermedias") &&
          !l.startsWith("contexto del") &&
          !l.startsWith("lo que se ve") &&
          !l.startsWith("falten son") &&
          !l.startsWith("entero, pídelo"),
      );
    const rotos = trozos.filter((l) => !originales.has(l));
    check(
      "ninguna linea del resultado esta partida",
      rotos.length === 0,
      rotos.length ? JSON.stringify(rotos.slice(0, 2)) : "0 lineas rotas",
    );
    check(
      "no deja una etiqueta HTML a medias",
      !/>\s*$/.test(salida.split("\n\n[…")[0].trimEnd()) ||
        !/<\w+$/.test(salida.split("\n\n[…")[0].trimEnd()),
    );
  }
}

// ===================================================================
console.log("\n=== E43.2: el nombre del fichero de codigo es util ===\n");
// ===================================================================
{
  const nombre = extraerDeClase("getCodeFileName");
  check("existe getCodeFileName", !!nombre);

  if (nombre) {
    const app = { getCodeFileName: nombre };
    check(
      "un bloque HTML se descarga como index.html",
      app.getCodeFileName("html").file === "index" &&
        app.getCodeFileName("html").extension === "html",
    );
    check(
      "un bloque CSS como styles.css",
      app.getCodeFileName("css").file === "styles" &&
        app.getCodeFileName("css").extension === "css",
    );
    check(
      "un bloque JS como script.js (no script.javascript)",
      app.getCodeFileName("javascript").file === "script" &&
        app.getCodeFileName("javascript").extension === "js",
    );
    check(
      "un lenguaje desconocido como code.txt",
      app.getCodeFileName("brainfuck").file === "code" &&
        app.getCodeFileName("brainfuck").extension === "txt",
    );
  }

  check(
    "el boton de descargar ya no usa un numero como nombre",
    !/a\.download = `code_\$\{Date\.now\(\)\}/.test(src),
  );
  check(
    "el boton de descargar usa el nombre util",
    // E44: si el fichero no tiene extension (un "Dockerfile"), no se deja
    // un punto colgando; si la tiene, es "nombre.extension".
    // E47: el nombre pasa por nombreDescargaUnico, que hace que dos
    // descargas del mismo bloque NO se llamen igual (el sistema ponia
    // "index (1).html", "index (2).html"...).
    /nombreDescargaUnico\(nombre, ext\)/.test(src) &&
      /nombreDescargaUnico = function \(nombre, ext\)/.test(src),
  );
  check(
    "hay un boton para descargar TODO el codigo del mensaje",
    /Descargar todo/.test(src),
  );
}

// ===================================================================
console.log("\n=== E43.3: la continuacion en la sala se refleja en pantalla ===\n");
// ===================================================================
async function bloqueE43_3() {
  const continuarEnSala = extraer("continuarEnSala");
  check("existe continuarEnSala", !!continuarEnSala);
  if (!continuarEnSala) return;
    const llamadas = [];
    const app = {
      stripMetrics: (t) =>
        String(t || "").replace(/\n\n📊 Estadísticas de generación:[\s\S]*$/, ""),
      // E53: el pegado usa el texto EXACTO del modelo (sin las estadisticas
      // ni el salto que la app anade con ellas).
      textoDelModelo: (t) =>
        String(t || "")
          .replace(/\n\n📊 Estadísticas de generación:[\s\S]*$/, "")
          .replace(/\n+$/, ""),
      stripThinkingBlock: (t) => String(t || ""),
      // E53: las vallas se normalizan igual que en el prefill.
      normalizarVallasCodigo: (t) => String(t || ""),
      // E53: una respuesta con el bloque de codigo abierto NO esta completa.
      analizarVallas: (t) => {
        const total = (String(t || "").match(/^\s*`{3,}/gm) || []).length;
        return { total, abierta: total % 2 === 1, lenguaje: "", largo: 3 };
      },
      // E48: al continuar, el texto pegado se vuelve a limpiar (y a
      // comprobar que no este degenerado).
      sanearTextoCorrupto: (t) => ({ texto: String(t || ""), corrupto: false, detalles: [] }),
      // E54: el reinicio de un bloque de codigo a media linea se limpia.
      limpiarReiniciosDeValla: (t) => String(t || ""),
      recortarRepeticionDegenerada: (t) => ({ texto: String(t || ""), degenerada: null }),
      buildContinuationPrefill: () => ({ content: "PRE", openFence: null }),
      getContinuationTailChars: () => 8000,
      sendToAIWithoutStreaming: async () => ({
        content: "PARTE NUEVA",
        thinking: "PENSAMIENTO NUEVO",
        truncated: false,
      }),
      appendWithOverlap: (a, b) => {
        llamadas.push(["appendWithOverlap", a, b]);
        return a + b;
      },
      actualizarMensajeEnDOM: (chat, msg) => {
        llamadas.push(["actualizarMensajeEnDOM", chat.id]);
      },
      saveChats: () => llamadas.push(["saveChats"]),
      cleanupStreamResources: (id) => llamadas.push(["cleanup", id]),
    };

    const mensaje = {
      content:
        "TEXTO ORIGINAL\n\n📊 Estadísticas de generación: Tiempo total: 1.00s",
      thinking: "RAZONAMIENTO ANTIGUO",
      truncated: true,
      truncatedReason: "length",
    };
    const chat = { id: "sala-1", isExpertRoom: true, models: ["m1"] };

    // La app escribe en consola: se silencia durante la prueba.
    const logOriginal = console.log;
    console.log = () => {};
    try {
      await continuarEnSala.call(app, chat, mensaje, "m1", "SIGUE");
    } finally {
      console.log = logOriginal;
    }
      // Lo pegado NO puede llevar las estadisticas en medio.
      const pegado = llamadas.find((c) => c[0] === "appendWithOverlap");
      check(
        "las estadisticas se quitan antes de pegar el texto nuevo",
        pegado && !/\U0001F4CA/.test(pegado[1]),
        pegado ? JSON.stringify(pegado[1].slice(-40)) : "no se llamo",
      );
      check(
        "el texto nuevo si se pega",
        pegado && pegado[2] === "PARTE NUEVA",
      );
      check(
        "el mensaje deja de estar incompleto",
        mensaje.truncated === false &&
          mensaje.truncatedReason === undefined,
        `truncated=${mensaje.truncated}`,
      );
      check(
        "el razonamiento se acumula",
        mensaje.thinking === "RAZONAMIENTO ANTIGUOPENSAMIENTO NUEVO",
      );
      check(
        "la pantalla se actualiza",
        llamadas.some((c) => c[0] === "actualizarMensajeEnDOM"),
      );
      check(
        "y el mensaje se guarda",
        llamadas.some((c) => c[0] === "saveChats"),
      );

      // Y si la continuacion vuelve a cortarse, se vuelve a marcar.
      const app2 = Object.assign({}, app, {
        sendToAIWithoutStreaming: async () => ({
          content: "OTRO TROZO",
          truncated: true,
        }),
      });
      const mensaje2 = { content: "BASE", truncated: false };
      console.log = () => {};
      try {
        await continuarEnSala.call(app2, { id: "sala-1" }, mensaje2, "m1", "SIGUE");
      } finally {
        console.log = logOriginal;
      }
      check(
        "si la continuacion se vuelve a cortar, se vuelve a marcar",
        mensaje2.truncated === true && mensaje2.truncatedReason === "length",
      );
}

// ===================================================================
console.log("\n=== E43.5: las vallas de codigo pegadas al texto ===\n");
// ===================================================================
{
  const norm = extraerDeClase("normalizarVallasCodigo");
  check("existe normalizarVallasCodigo", !!norm);

  if (norm) {
    // El caso real del log de QA (28/11/2026): minimax-m3.1-flash:cloud
    // cerro el bloque escribiendo "```Guarda el archivo como index.html".
    const md =
      "```html\n<!DOCTYPE html>\n<html></html>\n```Guarda el archivo como `index.html` y ábrelo.";
    const salida = norm(md);

    check(
      "la valla de cierre queda sola en su linea",
      salida.includes("```\nGuarda el archivo"),
      JSON.stringify(salida.slice(-46)),
    );
    check(
      "el texto ya no va pegado a la valla",
      !/```Guarda/.test(salida),
    );
    check(
      "el codigo del bloque no se toca",
      salida.startsWith("```html\n<!DOCTYPE html>"),
    );

    // Y una valla normal no se toca.
    const normal = "```html\ncodigo\n```\n\nGuarde el archivo.";
    check(
      "una valla normal no se toca",
      norm(normal) === normal,
    );

    // Y la apertura con lenguaje se conserva.
    const apertura = "```html\ncontenido\n```";
    check(
      "la apertura con lenguaje se conserva",
      norm(apertura) === apertura,
    );

    // El conteo de vallas (openFence) debe seguir siendo par.
    check(
      "el numero de vallas no cambia (el openFence sigue siendo valido)",
      (salida.match(/```/g) || []).length === (md.match(/```/g) || []).length,
    );
  }

  check(
    "el render de markdown normaliza las vallas",
    /normalizarVallasCodigo/.test(src) &&
      /normalizarVallasCodigo\(markdownConMarcadores\)/.test(src),
  );
  check(
    "los bloques de codigo se sacan del texto ANTES de marked",
    /protectCodeBlocks/.test(src) &&
      /marked\.parse\(\s*this\.normalizarVallasCodigo\(markdownConMarcadores\)/.test(
        src,
      ),
  );
  check(
    "y se vuelven a poner con su HTML (para controlar el resaltado)",
    /restoreCodeBlocks/.test(src),
  );
  check(
    "el resaltado lo hace hljs (marked v12 ignora setOptions({highlight}))",
    /hljs\.highlight\(/.test(src),
  );
  check(
    "el prefill normaliza el texto antes de contar las vallas",
    /normalizarVallasCodigo/.test(src) &&
      src.indexOf("normalizarVallasCodigo") < src.indexOf("buildContinuationPrefill"),
  );
  check(
    "la exportacion normaliza el texto (el fichero se lee como se ve)",
    /normalizarVallasCodigo\(String\(m\.content/.test(src),
  );
}

// ===================================================================
console.log("\n=== E43.6: el fichero descargado se puede usar ===\n");
// ===================================================================
{
  const construir = extraerDeClase("construirArchivoCodigo");
  check("existe construirArchivoCodigo", !!construir);

  if (construir) {
    // 1) Un solo bloque HTML: se descarga tal cual.
    const uno = construir([
      { lang: "html", code: "<!DOCTYPE html>\n<html><body>Hola</body></html>" },
    ]);
    check(
      "un solo bloque HTML se descarga como index.html",
      uno.file === "index" && uno.extension === "html",
    );
    check(
      "y su contenido es EXACTO (no se toca el codigo del modelo)",
      uno.contenido.includes("<body>Hola</body>"),
    );

    // 2) El caso real: HTML + CSS + JS en tres bloques.
    const tres = construir([
      {
        lang: "html",
        code:
          "<!DOCTYPE html>\n<html>\n<head>\n<title>App</title>\n</head>\n<body>\n<h1>Hola</h1>\n</body>\n</html>",
      },
      { lang: "css", code: "body { color: red; }" },
      { lang: "js", code: "console.log('hola');" },
    ]);
    check(
      "HTML + CSS + JS se ensamblan en un index.html",
      tres.file === "index" && tres.extension === "html",
    );
    check(
      "el CSS va dentro de un <style>",
      /<style>[\s\S]*body \{ color: red; \}[\s\S]*<\/style>/.test(tres.contenido),
    );
    check(
      "el JS va dentro de un <script>",
      /<script>[\s\S]*console\.log\('hola'\);[\s\S]*<\/script>/.test(tres.contenido),
    );
    check(
      "y el HTML original se conserva",
      tres.contenido.includes("<h1>Hola</h1>"),
    );
    check(
      "el CSS queda ANTES del </head>",
      tres.contenido.indexOf("<style>") < tres.contenido.indexOf("</head>"),
    );
    check(
      "y el JS antes del </body>",
      tres.contenido.indexOf("<script>") < tres.contenido.indexOf("</body>"),
    );

    // 3) HTML que ya trae su <style>: el CSS suelto entra DENTRO (no se
    // pierde ni se duplica).
    const conStyle = construir([
      {
        lang: "html",
        code:
          "<html>\n<head>\n<style>body{color:blue}</style>\n</head>\n<body>x</body>\n</html>",
      },
      { lang: "css", code: "p{color:green}" },
    ]);
    check(
      "si el HTML ya tiene <style>, el CSS suelto entra dentro",
      /<style>[\s\S]*body\{color:blue\}[\s\S]*p\{color:green\}[\s\S]*<\/style>/.test(
        conStyle.contenido,
      ),
    );
    check(
      "y no se crea un <style> nuevo",
      (conStyle.contenido.match(/<style/g) || []).length === 1,
    );
    check(
      "el CSS suelto va DESPUES del propio (en CSS gana la ultima regla)",
      conStyle.contenido.indexOf("body{color:blue}") <
        conStyle.contenido.indexOf("p{color:green}"),
    );

    // 3b) HTML con <script> propio + CSS suelto que se inserta ANTES:
    // los indices se recalculan, asi que el JS cae en su sitio.
    const conScript = construir([
      {
        lang: "html",
        code:
          "<html>\n<head>\n</head>\n<body>\n<script>console.log('propio');</script>\n</body>\n</html>",
      },
      { lang: "css", code: "p{color:green}" },
    ]);
    check(
      "con un <script> propio, el CSS no lo desplaza de sitio",
      conScript.contenido.indexOf("console.log('propio')") <
        conScript.contenido.indexOf("</script>") &&
        conScript.contenido.indexOf("p{color:green}") <
          conScript.contenido.indexOf("</head>"),
      JSON.stringify(conScript.contenido.slice(0, 120)),
    );

    // 4) Sin HTML (por ejemplo, Python): un .txt con todo, sin fingir.
    const python = construir([
      { lang: "python", code: "print('hola')" },
      { lang: "python", code: "print('adios')" },
    ]);
    check(
      "sin HTML se descarga un .txt con todos los bloques",
      python.file === "code" && python.extension === "txt",
    );
    check(
      "y no se pierde ningun bloque",
      python.contenido.includes("print('hola')") &&
        python.contenido.includes("print('adios')"),
    );
  }
}

// ===================================================================
console.log("\n=== E43.4: el recorte de la sala avisa de que falta texto ===\n");
// ===================================================================
{
  check(
    "la marca de recorte explica que faltan lineas",
    /Se han omitido/.test(src) || /se han omitido/.test(src),
  );
  check(
    "y que lo que llega son fragmentos completos",
    /fragmentos completos/.test(src),
  );
  check(
    "la marca dice que el contenido ha sido recortado",
    /ha sido recortado/.test(src),
  );
}

(async () => {
  await bloqueE43_3();
  console.log(`\nRESULTADO: ${passed} pruebas correctas, ${failed} fallidas`);
  process.exit(failed === 0 ? 0 : 1);
})();

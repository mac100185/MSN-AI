/**
 * E79: el bloque de codigo de la SALA DE EXPERTOS se quedaba SIN palabras
 * clave (y el HTML a medias se quedaba en la cache).
 *
 * QUE PASABA (medido el 10/12/2026 en el navegador real, con el simulador
 * del Hub del F22 que pide la QA en la sala de expertos):
 *
 *     render en vivo  ->  0 "hljs-keyword" por bloque
 *     render final    ->  0 "hljs-keyword" por bloque   <-- MAL
 *     render final (sin cache) -> 38 "hljs-keyword"      <-- BIEN
 *
 * La causa: el render EN VIVO reutiliza el HTML del PREFIXO ya resaltado
 * (el E69, que es lo que hace que el frame sea barato) y deja la cola
 * nueva SIN resaltar. Ese HTML "a medias" se guardaba en la cache de
 * TROZOS con la identidad del texto.
 *
 * Y el texto del ULTIMO frame del streaming ya traia todo el codigo, asi
 * que el render FINAL encontraba esa entrada y devolvia el HTML a medias:
 * el bloque se quedaba SIN palabras clave PARA SIEMPRE.
 *
 * Ademas era peor de lo que parece: el prefijo se habia resaltado cuando
 * el "<script>" AUN NO ESTABA CERRADO, asi que el JavaScript de dentro no
 * se segmentaba (la segmentacion por "<script>...</script>" necesita el
 * cierre) y salia con 0 palabras clave.
 *
 * Lo que se comprueba aqui (sin navegador: la logica):
 *
 *   A. Un trozo con CODIGO se marca en el render en vivo: el render final
 *      NO puede reutilizar su HTML.
 *   B. Un trozo SIN codigo se sigue compartiendo (no se re-renderiza por
 *      gusto: el coste del final no puede crecer).
 *   C. Un trozo CON codigo que cae en otro trozo NO se marca (la marca es
 *      por trozo, no por mensaje).
 *   D. La regla esta en el codigo (para que no se rompa sin que salte la
 *      prueba).
 */
const fs = require("fs");
const path = require("path");
const {
  crearInformador,
  crearApp,
  crearDom,
  crearTraductor,
  montar,
  montarConDependencias,
} = require("./qa_helpers.js");

(async function main() {
  const {
    check,
    seccion,
    resumen,
  } = crearInformador("E79");

  const REPO = path.join(__dirname, "..", "..");
  const SRC = fs.readFileSync(path.join(REPO, "msn-ai.js"), "utf8");

  function leerConstante(nombre) {
    const re = new RegExp(`MSNAI\\.${nombre}\\s*=\\s*`);
    const m = re.exec(SRC);
    if (!m) return null;
    const inicio = m.index + m[0].length;
    const abre = SRC[inicio];
    if (!abre || !/[\[{]/.test(abre)) {
      const m2 = /^([0-9.]+)/.exec(SRC.slice(inicio));
      return m2 ? Number(m2[1]) : null;
    }
    const cierra = { "[": "]", "{": "}" }[abre];
    let nivel = 0;
    let enCadena = null;
    for (let i = inicio; i < SRC.length; i++) {
      const ch = SRC[i];
      if (enCadena) {
        if (ch === "\\") i++;
        else if (ch === enCadena) enCadena = null;
        continue;
      }
      if (ch === '"' || ch === "'" || ch === "`") {
        enCadena = ch;
        continue;
      }
      if (ch === abre) nivel++;
      else if (ch === cierra) {
        nivel--;
        if (nivel === 0) {
          // eslint-disable-next-line no-eval
          return eval(`(${SRC.slice(inicio, i + 1)})`);
        }
      }
    }
    return null;
  }

  global.MSNAI = {
    LENGUAJES_PARSER: leerConstante("LENGUAJES_PARSER") || [],
    ALIAS_PARSER: leerConstante("ALIAS_PARSER") || {},
    GRAMATICAS_SUPERSET: leerConstante("GRAMATICAS_SUPERSET") || {},
    LENGUAJES_CON_CODIGO_INCRUSTADO:
      leerConstante("LENGUAJES_CON_CODIGO_INCRUSTADO") || [],
    MAX_CHARS_RESALTADO_VIVO: leerConstante("MAX_CHARS_RESALTADO_VIVO") || 0,
    LENGUAJES_TREESITTER: leerConstante("LENGUAJES_TREESITTER") || [],
    LENGUAJES_SHIKI: leerConstante("LENGUAJES_SHIKI") || [],
    ALIAS_TREESITTER: leerConstante("ALIAS_TREESITTER") || {},
    ALIAS_SHIKI: leerConstante("ALIAS_SHIKI") || {},
    LENGUAJES_MAYOR_QUE_TOLERANTE:
      leerConstante("LENGUAJES_MAYOR_QUE_TOLERANTE") || [],
    LENGUAJES_AMPERSAND_TOLERANTE:
      leerConstante("LENGUAJES_AMPERSAND_TOLERANTE") || [],
  };

  const app = crearApp({
    dom: crearDom(),
    stubs: { settings: {}, chats: [], t: crearTraductor() },
  });
  app.cacheResaltado = new Map();
  app.cacheResaltadoBytes = 0;
  app.cacheTrozos = new Map();
  app.cacheTrozosBytes = 0;
  for (const m of [
    "envolverHtmlSinValla",
    "renderCodeBlock",
    "claveRenderCache",
    "escapeHtml",
    "normalizarLenguajeHljs",
    "resaltarBloque",
    "resaltarConMotor",
    "segmentosDeResaltado",
    "guardarEnCacheRender",
    "tamanoValorCache",
    "reaprovecharResaltadoPorPrefijo",
  ]) {
    montar(app, m);
  }

  // ===================================================================
  seccion("E79.1: un trozo con CODIGO no se comparte entre el vivo y el final");

  {
    montar(app, "renderizarTrozoSeguro");
    montar(app, "contenidoDeBloque");
    montar(app, "limiteResaltadoVivo");
    montar(app, "guardarEnCacheRender");
    montar(app, "tamanoValorCache");

    // El nucleo del render se sustituye por uno que marca de donde sale el
    // HTML: lo que se comprueba es la CACHE (que es lo que se rompe).
    app.renderMarkdownNucleo = (texto) =>
      `<pre><code>${
        app._resaltadoVivoSuspendido === true ? "A-MEDIAS" : "COMPLETO"
      }</code></pre>`;

    // Un bloque de codigo (su posicion dentro del mensaje es 100).
    const bloques = [{ posInicio: 100, posFin: 200, lang: "html" }];

    app.cacheTrozos.clear();
    app.cacheTrozosBytes = 0;

    app._resaltadoVivoSuspendido = true;
    const vivo = app.renderizarTrozoSeguro("texto", null, bloques, 100, "");
    app._resaltadoVivoSuspendido = false;
    const final = app.renderizarTrozoSeguro("texto", null, bloques, 100, "");

    check(
      "el render en vivo guarda el HTML a medias",
      vivo.includes("A-MEDIAS"),
    );
    check(
      "el render final NO reutiliza el HTML a medias",
      final.includes("COMPLETO"),
      final.includes("COMPLETO") ? "vuelve a renderizar" : "",
    );
  }

  // ===================================================================
  seccion("E79.2: un trozo SIN codigo se sigue compartiendo");

  {
    montar(app, "renderizarTrozoSeguro");
    montar(app, "contenidoDeBloque");
    montar(app, "limiteResaltadoVivo");
    montar(app, "guardarEnCacheRender");
    montar(app, "tamanoValorCache");

    app.renderMarkdownNucleo = (texto) =>
      `<pre><code>${
        app._resaltadoVivoSuspendido === true ? "A-MEDIAS" : "COMPLETO"
      }</code></pre>`;

    app.cacheTrozos.clear();
    app.cacheTrozosBytes = 0;

    // Sin bloques de codigo: la prosa.
    app._resaltadoVivoSuspendido = true;
    const vivo = app.renderizarTrozoSeguro("prosa", null, [], 0, "");
    app._resaltadoVivoSuspendido = false;
    const final = app.renderizarTrozoSeguro("prosa", null, [], 0, "");

    check(
      "la prosa se sigue compartiendo (no se re-renderiza por gusto)",
      vivo === final,
    );
  }

  // ===================================================================
  seccion("E79.3: la marca es POR TROZO, no por mensaje");

  {
    montar(app, "renderizarTrozoSeguro");
    montar(app, "contenidoDeBloque");
    montar(app, "limiteResaltadoVivo");
    montar(app, "guardarEnCacheRender");
    montar(app, "tamanoValorCache");

    app.renderMarkdownNucleo = (texto) =>
      `<pre><code>${
        app._resaltadoVivoSuspendido === true ? "A-MEDIAS" : "COMPLETO"
      }</code></pre>`;

    app.cacheTrozos.clear();
    app.cacheTrozosBytes = 0;

    // El bloque de codigo esta en otro trozo del mensaje (posicion 500) y
    // este trozo es el de la prosa (posicion 0).
    const bloques = [{ posInicio: 500, posFin: 600, lang: "html" }];

    app._resaltadoVivoSuspendido = true;
    const vivo = app.renderizarTrozoSeguro("prosa", null, bloques, 0, "");
    app._resaltadoVivoSuspendido = false;
    const final = app.renderizarTrozoSeguro("prosa", null, bloques, 0, "");

    check(
      "un trozo SIN codigo (aunque el mensaje tenga codigo) se comparte",
      vivo === final,
    );
  }

  // ===================================================================
  seccion("E79.4: la regla esta en el codigo");

  {
    check(
      "el render en vivo marca los trozos con codigo",
      /llevaCodigo/.test(SRC) &&
        /esRenderVivo && \(String\(texto\)\.length > limiteVivo \|\| llevaCodigo\)/.test(
          SRC,
        ),
    );
    check(
      "y la marca se busca por la POSICION del bloque dentro del trozo",
      /g\.posInicio >= offsetTrozo && g\.posInicio < finTrozo/.test(SRC),
    );
  }

  await resumen();
})();

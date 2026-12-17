/**
 * Pruebas de la ronda E53 (01/12/2026): el codigo que entrega el modelo tiene
 * que ENSEMBLAR, el scroll interno tiene que funcionar y los avisos no se
 * pueden quedar pegados.
 *
 * Lo que reporto QA en esta ronda:
 *
 *  1. "En las salas individuales, se tubo que solicitar a un llm que continue
 *      entregando su respuesta en varias oportunidades seguidas, al final
 *      termino de entregar su propuesta de codigo el cual no funciono, ademas
 *      la cantidad de iteraciones ha llamado la atencion de QA".
 *  2. "El mensaje: 'Con este modelo esto puede tardar unos 13 minutos.
 *      Puedes detenerlo con el boton rojo.' queda pegado en los diferentes
 *      chats".
 *  3. "Durante el tiempo en que se pide continuar con la generacion de la
 *      respuesta del llm, las barras de desplazamiento de los objetos internos
 *      (por ejemplo donde se presenta el codigo generado por el llm) dejan de
 *      funcionar".
 *
 * El fallo de fondo (1) lo Chrysalis de medir en los ficheros que QA
 * descargo: tres de los HTML estaban ROTOS, y los tres por la misma causa:
 * un salto de linea que la APP anade al final (para separar las
 * estadisticas) se colaba en el prefill de la continuacion. El modelo
 * creia que la linea habia terminado, asi que continuaba en la linea
 * siguiente ("setInterval(move" + "Ghosts, 300);") o reiniciaba el bloque
 * de codigo ("document.getElementById('" + "```javascript").
 */
const fs = require("fs");
const path = require("path");

const REPO = path.join(__dirname, "..", "..");
const read = (p) => fs.readFileSync(path.join(REPO, p), "utf8");
const src = read("msn-ai.js");

// Los backticks se escriben asi para no romper el troceado del propio test.
const TICK = "\x60";

let passed = 0;
let failed = 0;
function check(nombre, cond, detalle = "") {
  if (cond) {
    passed++;
    console.log(`  ✅ ${nombre}${detalle ? ` — ${detalle}` : ""}`);
  } else {
    failed++;
    console.log(`  ❌ ${nombre}${detalle ? ` — ${detalle}` : ""}`);
  }
}

/**
 * Extrae un metodo suelto de msn-ai.js para poder probarlo.
 *
 * Devuelve el cuerpo del metodo (sus llaves), tanto si esta escrito como
 * "MSNAI.prototype.x = function (...) {...}" como si es un metodo de clase
 * ("  x(...) {...}").
 */
function extraerCuerpo(nombre) {
  // 1) MSNAI.prototype.x = function
  const i = src.indexOf(`MSNAI.prototype.${nombre} = function`);
  if (i >= 0) {
    const desde = src.indexOf("{", i);
    let prof = 0;
    for (let k = desde; k < src.length; k++) {
      if (src[k] === "{") prof++;
      else if (src[k] === "}") {
        prof--;
        if (prof === 0) return src.slice(desde, k + 1);
      }
    }
    return null;
  }
  // 2) Metodo de clase: "  nombre(args) { ... }"
  const re = new RegExp(`\\n  ${nombre}\\([^)]*\\) \\{`);
  const m = re.exec(src);
  if (!m) return null;
  const desde = src.indexOf("{", m.index);
  let prof = 0;
  for (let k = desde; k < src.length; k++) {
    if (src[k] === "{") prof++;
    else if (src[k] === "}") {
      prof--;
      if (prof === 0) return src.slice(desde, k + 1);
    }
  }
  return null;
}

/**
 * E61: el extractor COMPARTIDO (tests/unit/extraer_metodo.js) salta los
 * comentarios, las cadenas, las plantillas y las expresiones regulares al
 * contar las llaves. Antes se usaba una ventana de 9000 caracteres: el
 * metodo ha seguido creciendo (la costura de la continuacion, E60) y la
 * ventana dejaba de encontrar lo que se busca.
 */
const { textoDe: textoDeCompartido } = require("./extraer_metodo");

// El helper compartido recibe el fuente; aqui se le pasa el de msn-ai.js.
const extraerMetodo = (nombre) => textoDeCompartido(src, nombre);

// ===================================================================
console.log("\n=== E53.1: el prefill es el texto EXACTO del modelo ===\n");
// ===================================================================
{
  const metodo = extraerCuerpo("textoDelModelo");
  check("existe el metodo textoDelModelo", !!metodo);

  const app = {};
  if (metodo) {
    // eslint-disable-next-line no-new-func
    app.textoDelModelo = new Function("texto", metodo);

    // El caso REAL de QA: el modelo se corto a media linea y la app anadio
    // las estadisticas al final.
    const conEstadisticas =
      "        setInterval(move\n\n" +
      "📊 Estadísticas de generación: Tiempo total: 31.70s, Tokens de salida: 900";
    const exacto = app.textoDelModelo(conEstadisticas);

    check(
      "las estadisticas se quitan",
      !exacto.includes("Estadísticas de generación"),
      JSON.stringify(exacto.slice(-30)),
    );
    check(
      "y NO queda el salto artificial que puso la app",
      !exacto.endsWith("\n"),
      JSON.stringify(exacto.slice(-25)),
    );
    check(
      "el texto acaba EXACTAMENTE donde lo dejo el modelo",
      exacto === "        setInterval(move",
      JSON.stringify(exacto.slice(-25)),
    );

    // Sin estadisticas: el texto no se toca NADA (ni los saltos del modelo).
    const sinEstadisticas = "linea 1\nlinea 2\n";
    check(
      "sin estadisticas, el texto no se toca",
      app.textoDelModelo(sinEstadisticas) === sinEstadisticas,
    );
  }

  // Y los DOS caminos de continuacion tienen que usarlo.
  //
  // E61: se usa el extractor COMPARTIDO en vez de una ventana de 4000
  // caracteres: el metodo ha seguido creciendo (la correccion del codigo, E62)
  // y la ventana dejaba de encontrar lo que se busca.
  const continuarChat = extraerMetodo("continuarEnChat");
  const continuarSala = extraerMetodo("continuarEnSala");
  check(
    "el chat individual usa textoDelModelo para el prefill",
    /const fuente = this\.normalizarVallasCodigo\(\s*this\.textoDelModelo\(/.test(
      continuarChat,
    ),
  );
  check(
    "y tambien para el buffer del turno",
    /buffer: this\.normalizarVallasCodigo\(\s*this\.textoDelModelo\(/.test(
      continuarChat,
    ),
  );
  check(
    "la sala usa textoDelModelo para el prefill",
    /const fuente = this\.normalizarVallasCodigo\(\s*this\.textoDelModelo\(/.test(
      continuarSala,
    ),
  );
  check(
    "y para el pegado de la respuesta nueva",
    /const base = this\.normalizarVallasCodigo\(\s*this\.textoDelModelo\(/.test(
      continuarSala,
    ),
  );
  check(
    "el prefill NO usa stripMetrics (que deja el salto artificial)",
    !/const fuente = this\.stripMetrics\(/.test(continuarChat + continuarSala),
  );
  check(
    "y el texto que se pega se NORMALIZA igual que el prefill",
    /normalizarVallasCodigo/.test(continuarChat) &&
      /normalizarVallasCodigo/.test(continuarSala),
  );
}

// ===================================================================
console.log("\n=== E53.2: una respuesta con el bloque abierto NO esta completa ===\n");
// ===================================================================
{
  // E60: se mira el METODO entero, no una ventana de caracteres: el metodo
  // sigue creciendo (la costura de la continuacion, E60) y una ventana fija
  // deja de encontrar lo que busca.
  const chat = extraerMetodo("continuarEnChat");
  const sala = extraerMetodo("continuarEnSala");
  check(
    "el chat individual comprueba si el bloque de codigo ha quedado abierto",
    /analisis\.abierta/.test(chat),
  );
  check(
    "y en ese caso el mensaje sigue incompleto",
    /analisis\.abierta[\s\S]{0,400}truncated = true/.test(chat),
  );
  check(
    "la sala tambien lo comprueba",
    /analisis\.abierta/.test(sala),
  );
  check(
    "y deja el mensaje incompleto",
    /analisis\.abierta[\s\S]{0,400}truncated = true/.test(sala),
  );
}

// ===================================================================
console.log("\n=== E53.3: una valla con texto NO cierra un bloque (CommonMark) ===\n");
// ===================================================================
{
  const metodo = extraerCuerpo("normalizarVallasCodigo");
  check("existe normalizarVallasCodigo", !!metodo);

  if (metodo) {
    // eslint-disable-next-line no-new-func
    const fn = new Function("texto", metodo);
    const app = { normalizarVallasCodigo: fn };

    // El caso REAL: el modelo metio un "```javascript" dentro de su bloque
    // "```html". Antes la app lo tomaba por un cierre y partia el bloque.
    const texto =
      "```html\n<!DOCTYPE html>\n<script>\n```javascript\nconst a = 1;\n```\n";
    const normalizado = app.normalizarVallasCodigo(texto);
    check(
      "la valla con texto DENTRO de un bloque no parte el bloque",
      normalizado.includes("```javascript\nconst a = 1;"),
      JSON.stringify(normalizado.slice(0, 60)),
    );
    check(
      "y no se convierte en un cierre + una linea suelta",
      !/\n```\njavascript\n/.test(normalizado),
    );

    // El caso normal (valla de cierre desnuda) sigue funcionando.
    const normal = app.normalizarVallasCodigo("```html\n<x>\n```\n");
    check(
      "la valla de cierre desnuda se deja como estaba",
      normal.includes("```html\n<x>\n```"),
      JSON.stringify(normal),
    );
  }
}

// ===================================================================
console.log("\n=== E53.4: el aviso de espera larga no se queda pegado ===\n");
// ===================================================================
{
  // El aviso ("Con este modelo esto puede tardar unos 13 minutos...") se
  // escribia en el mensaje y SOLO se quitaba en el camino de exito: si el
  // turno terminaba con error o lo cancelaba el usuario, el aviso se
  // quedaba en el mensaje para siempre.
  check(
    "el aviso se limpia en el finally del turno",
    /E53: el aviso de estado[\s\S]{0,400}setStatusNotice\(chat, aiMessage, ""\)/.test(
      src,
    ),
  );
  check(
    "y sigue habiendolo en el camino de exito",
    /turno ha terminado: el aviso de estado ya no hace falta[\s\S]{0,200}setStatusNotice\(chat, aiMessage, ""\)/.test(
      src,
    ),
  );
  check(
    "el aviso se escribe con el texto de espera larga",
    /chat\.long_wait/.test(src),
  );
}

// ===================================================================
console.log("\n=== E53.5: el scroll interno de los bloques de codigo ===\n");
// ===================================================================
{
  const stream = src.slice(
    src.indexOf("updateLastMessageStream(chat) {"),
    // E56: la ventana crece (el repintado por trozos anadio codigo antes
    // de la restauracion del scroll).
    src.indexOf("updateLastMessageStream(chat) {") + 9000,
  );
  check(
    "se guardan las posiciones de scroll de los bloques",
    /scrollsBloques/.test(stream) && /scrollTop/.test(stream),
  );
  check(
    "y se restauran despues de repintar el contenido",
    // E53 (Fase 3): el scroll se guarda POR CONTENIDO del bloque (no por
    // indice): al añadir el modelo un bloque nuevo, los indices se
    // desplazaban y el scroll del bloque que el usuario estaba leyendo se
    // aplicaba a otro.
    /scrollsBloques\.get\(clave\)/.test(stream) &&
      /claveBloqueCodigo/.test(stream),
  );
}

// ===================================================================
console.log("\n=== E53.6: el presupuesto de la continuacion ===\n");
// ===================================================================
{
  // E53: el techo de tokens se recortaba por el tiempo de espera MINIMO
  // (getMaxTokensForTimeout). En los modelos CLOUD eso hacia que la
  // respuesta se cortara siempre en el mismo sitio y el usuario tuviera
  // que pulsar "Continuar" varias veces seguidas (lo reporto QA el
  // 01/12/2026). El tiempo de espera se AJUSTA al presupuesto (hasta 45
  // minutos) y el usuario esta avisado, asi que en la nube el recorte no
  // tiene sentido. En los LOCALES se mantiene (la CPU es el cuello de
  // botella).
  const maxPorTiempo = src.slice(
    src.indexOf("getMaxTokensForTimeout = function"),
    src.indexOf("getMaxTokensForTimeout = function") + 2000,
  );
  check(
    "en los modelos cloud el techo NO se recorta por el tiempo de espera",
    /if \(cloud\) return 0;/.test(maxPorTiempo),
  );
  check(
    "en los locales el recorte se mantiene",
    /isLocalModel\(model\)/.test(maxPorTiempo),
  );

  // Y el suelo (con que se corto) crece mas en la nube, para que una
  // sola continuacion baste.
  //
  // E53 (Fase 2): la funcion ha crecido (el contexto efectivo es un
  // parametro mas), asi que la ventana se amplia.
  //
  // E66: la funcion ha crecido otra vez (el tope cloud holgado), asi que la
  // ventana se amplia otra vez. La ventana es una proteccion, no un fin:
  // lo que se comprueba es que la REGLA este en la funcion.
  const techo = src.slice(
    src.indexOf("getBudgetCeiling = function"),
    src.indexOf("getBudgetCeiling = function") + 6000,
  );
  check(
    "el margen del suelo es mayor en la nube",
    /factorSuelo = cloud \? 3 : 1\.5/.test(techo),
  );
  check(
    "el techo sigue limitado por el contexto disponible",
    /Math\.min\(disponible/.test(techo),
  );
  check(
    "E66: en la nube el techo NO se recorta por el ajuste global del usuario",
    /recortadoPorLaSala \? disponible : base/.test(techo) &&
      /baseEfectivo = recortadoPorLaSala \? disponible : base/.test(techo),
  );
}

// ===================================================================
console.log("\n=== E53.7: el modelo ve su propia entrega para poder corregirla ===\n");
// ===================================================================
{
  // QA (01/12/2026): el usuario pidio "revisa tu codigo, pacman no puede
  // avanzar" y el modelo contesto "No dispongo del archivo completo actual,
  // solo de los fragmentos mostrados".
  //
  // La causa: el codigo del modelo se sustituia SIEMPRE por una marca ("[codigo
  // html: 400 lineas...]"), asi que el modelo no veia lo que habia
  // entregado y no podia corregirlo.
  const historial = src.slice(
    src.indexOf("const entradasHistorial = historyWindow"),
    src.indexOf("const entradasHistorial = historyWindow") + 3000,
  );
  check(
    "el ultimo mensaje del modelo se localiza",
    /ultimoDelModelo/.test(historial),
  );
  // E86: la regla ("el ultimo mensaje del modelo conserva su codigo") vive
  // ahora en un metodo propio (getContenidoParaHistorial), al que el
  // historial llama. Se miran los dos sitios.
  const metodoHistorial = src.slice(
    src.indexOf("MSNAI.prototype.getContenidoParaHistorial"),
    src.indexOf("MSNAI.prototype.getContenidoParaHistorial") + 2000,
  );
  check(
    "y su codigo NO se sustituye por una marca",
    /msg !== ultimoDelModelo/.test(historial + metodoHistorial),
  );

  // Y el recorte del historial suelta INTERVENCIONES completas, no lineas
  // sueltas (partian el mensaje y el modelo recibia fragmentos).
  const recorte = src.slice(
    src.indexOf("let historialParaPrompt = context"),
    src.indexOf("let historialParaPrompt = context") + 2500,
  );
  check(
    "el recorte suelta entradas completas del historial",
    /entradas\.shift\(\)/.test(recorte),
  );
  check(
    "y NO quita lineas sueltas (que partian los mensajes)",
    !/lineas\.shift\(\)/.test(recorte),
  );
}

// ===================================================================
console.log("\n=== E53.8: el recorte conserva el principio y el final ===\n");
// ===================================================================
{
  const metodo = extraerCuerpo("recorteConPrincipioYFinal");
  check("existe recorteConPrincipioYFinal", !!metodo);

  if (metodo) {
    // eslint-disable-next-line no-new-func
    const fn = new Function("texto", "maxChars", metodo);
    const cuerpo = Array.from(
      { length: 200 },
      (_, i) => "  linea " + i + " del codigo;",
    ).join("\n");
    const texto = `Aqui tienes el juego:\n\n${TICK}html\n${cuerpo}\n${TICK}\n`;

    const recortado = fn(texto, 1000);
    check(
      "conserva el principio del codigo",
      recortado.includes("linea 0 del codigo;"),
    );
    check(
      "y el FINAL (donde suele estar la logica que hay que corregir)",
      recortado.includes("linea 199 del codigo;"),
    );
    check(
      "pero no el medio (no cabe)",
      !recortado.includes("linea 100 del codigo;"),
    );
    check(
      "y dice que el recorte lo ha hecho la app",
      recortado.includes("la app recorta por el limite de contexto"),
    );
    check(
      "un texto que cabe no se toca",
      fn("corto", 1000) === "corto",
    );
  }
}

// ===================================================================
console.log("\n=== E53.9: un participante que falla SIEMPRE deja aviso ===\n");
// ===================================================================
{
  // QA (01/12/2026): en una sala con dos participantes en la nube, uno
  // respondio y el otro no, SIN mensaje de error en el chat: el usuario se
  // encontraba la sala a medias sin saber por que.
  //
  // La causa: el catch de la sala salia en silencio cuando el chat ya no
  // estaba en "respondingChats" (cosa que puede pasar sin que sea el
  // usuario quien cancelo).
  // E53 (Fase 2): el bloque de la consulta se extrajo a una funcion
  // ("consultarUno") para poder ejecutarla en paralelo o por turnos (modo
  // debate). El anclaje apunta a ESA funcion.
  const anclaSala = "const consultarUno = async (model, index) => {";
  const sala = src.slice(
    src.indexOf(anclaSala),
    src.indexOf(anclaSala) + 30000,
  );
  check(
    "el bloque de la consulta de la sala se localiza",
    sala.length > 1000,
    `${sala.length} caracteres`,
  );
  check(
    "la cancelacion explicita del usuario es el UNICO caso silencioso",
    /error\.name === "AbortError"/.test(sala) &&
      !/error\.name === "AbortError" \|\| !this\.respondingChats\.has\(chat\.id\)/.test(
        sala,
      ),
  );
  check(
    "y si el estado ya no es 'respondiendo', se avisa igualmente",
    /la sala ya no está respondiendo/.test(sala),
  );
  check(
    "un participante que se salta sin consultar tampoco se queda mudo",
    /no se entera de/.test(sala) && /isError: true/.test(sala),
  );
}

console.log(
  `\nRESULTADO: ${passed} pruebas correctas, ${failed} fallidas\n`,
);
process.exit(failed > 0 ? 1 : 0);

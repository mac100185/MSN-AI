/**
 * E53 (parte 2): el turno que se come el presupuesto en razonamiento.
 *
 * CONTEXTO (medido el 01/12/2026, tools/medir_presupuesto_real.py):
 *
 *   En Ollama, el razonamiento y la respuesta COMPARTEN el mismo presupuesto
 *   (`num_predict`). No hay dos presupuestos: hay UNO.
 *
 *     - El CLI de Ollama NO lo pone: usa `num_predict = -1`, que significa
 *       "genera hasta el final" (api/types.go, DefaultOptions). Por eso en la
 *       terminal se ven el razonamiento y la respuesta completos: no hay nada
 *       que los separe y nada que se agote.
 *     - Nuestra app SI lo pone (settings.maxTokens, duplicado para los modelos
 *       que razonan). Y hay modelos que se lo comen TODO: con presupuesto
 *       1500, qwen3-vl:2b genero 6723 caracteres de razonamiento (1977
 *       tokens) y CERO de respuesta.
 *
 *   MEDIDO: el razonamiento CUENTA contra el presupuesto. Con presupuesto 300,
 *   el servidor informa `eval_count = 300` exactos (razonamiento + respuesta).
 *
 * CONSECUENCIA: un turno fallido se gasta ENTERO. El usuario espera minutos
 * (80 s solo con 1500 tokens) para no recibir nada. La app ya lo detectaba al
 * FINAL del turno y reintentaba sin razonamiento, pero para entonces el
 * turno fallido ya se habia pagado.
 *
 * LO QUE SE COMPRUEBA AQUI:
 *   1. Que la decision de cortar existe y es una FUNCION AISLADA (testeable).
 *   2. Que corta cuando toca (razonamiento sin respuesta).
 *   3. Que NO corta cuando la respuesta ya va dejando (seria un fallo grave:
 *      tiraria una respuesta que estaba llegando bien).
 *   4. Que el corte esta conectado al bucle de streaming Y propaga un error
 *      reidentificable (isEmptyResponse) para que el llamante reintente SIN
 *      razonamiento (que es la unica palanca que funciona).
 *   5. Que el corte NO se confunde con la cancelacion del usuario (el boton
 *      rojo): el corte reintenta solo; el boton rojo para en seco.
 *   6. Que el umbral protege a los presupuestos PEQUEÑOS (con 300 tokens, un
 *      60 % son 180 tokens y un modelo puede razonar eso sin peligro).
 */
const fs = require("fs");
const path = require("path");

const REPO = path.join(__dirname, "..", "..");
const src = fs.readFileSync(path.join(REPO, "msn-ai.js"), "utf8");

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

/** Extrae el cuerpo de un metodo "MSNAI.prototype.x = function". */
function extraerCuerpo(nombre) {
  const i = src.indexOf(`MSNAI.prototype.${nombre} = function`);
  if (i < 0) return null;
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

// ===================================================================
console.log("\n=== E53.3: la decision de cortar es una funcion aislada ===\n");
// ===================================================================
{
  const metodo = extraerCuerpo("evaluarCortePorRazonamiento");
  check("existe el metodo evaluarCortePorRazonamiento", !!metodo);

  if (metodo) {
    // eslint-disable-next-line no-new-func
    const evaluar = new Function("estado", metodo);

    // --- CASO 1: razonamiento que se come el presupuesto, sin respuesta ---
    // Medido: qwen3-vl:2b con presupuesto 1500 -> 1500 tokens reales de
    // razonamiento (6425 chars) y CERO de respuesta. Con presupuesto 8000
    // el caso es aun mas claro.
    const casoFallo = evaluar({
      tokensRazonamiento: 6000,
      tokensRespuesta: 0,
      presupuesto: 8000,
    });
    check("corta cuando el razonamiento come el presupuesto y no hay respuesta", casoFallo.cortar === true);
    check(
      "y explica el motivo",
      typeof casoFallo.motivo === "string" && casoFallo.motivo.length > 0,
      casoFallo.motivo,
    );
    check(
      "e informa de cuanto razonamiento lleva",
      casoFallo.razonTokens === 6000,
      String(casoFallo.razonTokens),
    );

    // --- CASO 2: HAY respuesta -> NO se corta (seria un fallo grave) ---
    const conRespuesta = evaluar({
      tokensRazonamiento: 6000,
      tokensRespuesta: 120,
      presupuesto: 8000,
    });
    check(
      "NO corta si ya hay respuesta (se tiraria una respuesta en camino)",
      conRespuesta.cortar === false,
      conRespuesta.motivo,
    );

    // --- CASO 3: sin razonamiento no hay nada que cortar ---
    const sinRazon = evaluar({
      tokensRazonamiento: 0,
      tokensRespuesta: 0,
      presupuesto: 8000,
    });
    check("NO corta sin razonamiento", sinRazon.cortar === false, sinRazon.motivo);

    // --- CASO 4: presupuesto pequeno -> el minimo absoluto protege ---
    // Medido: con presupuesto 300, qwen3.5:0.8b uso 172 tokens de
    // razonamiento (57 % del presupuesto) Y DEJO respuesta. Un umbral
    // puramente porcentual (70 % = 210 tokens) lo habria cortado.
    const presupuestoPequeno = evaluar({
      tokensRazonamiento: 172,
      tokensRespuesta: 0,
      presupuesto: 300,
    });
    check(
      "NO corta con presupuesto pequeno (172 de 300 tokens no es peligro)",
      presupuestoPequeno.cortar === false,
      presupuestoPequeno.motivo,
    );

    // Pero con presupuesto pequeno y razonamiento DESCOMUNAL si corta.
    const pequenoExtremo = evaluar({
      tokensRazonamiento: 2500,
      tokensRespuesta: 0,
      presupuesto: 300,
    });
    check(
      "pero con presupuesto pequeno y 2500 tokens de razonamiento SI corta",
      pequenoExtremo.cortar === true,
      pequenoExtremo.motivo,
    );

    // --- CASO 4b: el caso REAL que calibro el umbral (E53, 01/12/2026) ---
    // qwen3-vl:2b con presupuesto 4000: razono 9439 chars (~2204 tokens
    // REALES, con 4.28 chars/token) y LUEGO respondio 1971 chars. Con el
    // umbral mal calibrado (factor 3.4 en vez de 4.3, y 60 % en vez de 70 %)
    // se le habria cortado a los ~1900 tokens de razonamiento: justo antes
    // de que empezara a responder. Se pierde la respuesta ENTERA.
    const casoJusto = evaluar({
      tokensRazonamiento: 2204,
      tokensRespuesta: 0,
      presupuesto: 4000,
    });
    check(
      "NO corta un turno que razono 2204 tokens de un presupuesto de 4000 " +
        "(iba a responder)",
      casoJusto.cortar === false,
      `motivo: ${casoJusto.motivo}, umbral ${casoJusto.umbral}`,
    );

    // --- CASO 5: sin presupuesto conocido no se corta ---
    const sinPresupuesto = evaluar({
      tokensRazonamiento: 5000,
      tokensRespuesta: 0,
      presupuesto: 0,
    });
    check(
      "NO corta si no se sabe el presupuesto",
      sinPresupuesto.cortar === false,
      sinPresupuesto.motivo,
    );

    // --- CASO 5b: la NORMA del modelo (razonamientoMedido) ---
    // Cada modelo razona distinto (medido con 8 modelos). Si se sabe que
    // este modelo razono 2000 tokens y respondio, no se le corta a los
    // 2400: se le da margen (x1.3).
    //
    // OJO: el umbral es el MAYOR entre el porcentaje y la norma. Aqui hace
    // falta un presupuesto donde la norma sea el factor que manda: con
    // presupuesto 8000 el 70 % son 5600 y la norma (2600) no llega.
    const normaAlta = evaluar({
      tokensRazonamiento: 2400,
      tokensRespuesta: 0,
      presupuesto: 3000,
      razonamientoMedido: 2000,
    });
    check(
      "con la norma medida, el umbral sube (no se corta a los 2400)",
      normaAlta.cortar === false,
      `umbral ${normaAlta.umbral} (norma 2000 x 1.3 = 2600, 70 % de 3000 = 2100)`,
    );
    check(
      "el umbral es el mayor entre el porcentaje y la norma",
      normaAlta.umbral === 2600,
      String(normaAlta.umbral),
    );

    // Y si se pasa de la norma (x1.3), se corta.
    const normaExcedida = evaluar({
      tokensRazonamiento: 2800,
      tokensRespuesta: 0,
      presupuesto: 3000,
      razonamientoMedido: 2000,
    });
    check(
      "pero si se pasa de la norma x1.3, se corta",
      normaExcedida.cortar === true,
      `umbral ${normaExcedida.umbral}`,
    );

    // Sin norma (modelo nuevo), manda el porcentaje.
    const sinNorma = evaluar({
      tokensRazonamiento: 2400,
      tokensRespuesta: 0,
      presupuesto: 3000,
    });
    check(
      "sin norma, manda el porcentaje del presupuesto",
      sinNorma.cortar === true,
      `umbral ${sinNorma.umbral}`,
    );

    // --- CASO 6: el minimo absoluto (600 tokens) ---
    // Con presupuesto 1500, el 70 % son 1050 tokens: manda el porcentaje.
    const justoEnElMinimo = evaluar({
      tokensRazonamiento: 1050,
      tokensRespuesta: 0,
      presupuesto: 1500,
    });
    check(
      "corta al llegar al 70 % del presupuesto",
      justoEnElMinimo.cortar === true,
      `umbral ${justoEnElMinimo.umbral}`,
    );
    // Y por debajo del minimo, con presupuesto grande, no se corta aun.
    const porDebajo = evaluar({
      tokensRazonamiento: 500,
      tokensRespuesta: 0,
      presupuesto: 8000,
    });
    check(
      "NO corta por debajo de 600 tokens aunque el presupuesto sea enorme",
      porDebajo.cortar === false,
      porDebajo.motivo,
    );
  }
}

// ===================================================================
console.log("\n=== E53.4: el corte esta conectado al streaming ===\n");
// ===================================================================
{
  // 1) Se llama al evaluador DENTRO del bucle de streaming, al acumular el
  //    razonamiento (no solo al final del turno).
  const iStream = src.indexOf("const reader = response.body.getReader();");
  const iFinStream = src.indexOf("const textoEnElTurno =", iStream);
  check("el bloque de streaming existe", iStream > 0 && iFinStream > iStream);

  const bloque = src.slice(iStream, iFinStream);
  check(
    "el evaluador se llama durante el streaming",
    /evaluarCortePorRazonamiento\(/.test(bloque),
  );
  check(
    "y se llama al acumular el razonamiento (no al final)",
    bloque.indexOf("evaluarCortePorRazonamiento(") <
      bloque.indexOf("if (json.done)"),
  );
  check(
    "el corte aborta la peticion (el modelo deja de quemar tokens)",
    /abortControllers\[chatId\]\.abort\(\)/.test(bloque),
  );
  check(
    "y solo corta si NO hay respuesta todavia",
    /contentChars === 0/.test(bloque),
  );

  // 2) El bucle de lectura entero se para (no solo el de lineas): si no, el
  //    navegador puede tener el stream en su buffer y seguir sirviendo.
  check(
    "el bucle de lectura entero se detiene",
    /if \(degeneracionDetectada \|\| cortePorRazonamiento\) \{\s*\n\s*break;/.test(
      src,
    ),
  );

  // 3) El corte propaga un error REIDENTIFICABLE (isEmptyResponse) para que
  //    el llamante reintente SIN razonamiento.
  //
  //    Ojo: el fichero tiene varios "AbortError" (el de la sala, el de la
  //    peticion, etc.). El que importa es el de sendToAI: se busca DESPUES
  //    del bloque de streaming, que es donde esta.
  const iCatch = src.indexOf(
    'if (error.name === "AbortError") {',
    iFinStream,
  );
  check(
    "el bloque de AbortError de sendToAI esta despues del streaming",
    iCatch > iFinStream,
    `catch en ${iCatch}`,
  );
  const bloqueCatch = src.slice(iCatch, iCatch + 2500);
  check(
    "el corte NO se confunde con la cancelacion del usuario",
    /cortePorRazonamiento/.test(bloqueCatch),
  );
  check(
    "el corte propaga isEmptyResponse (se reintenta sin razonamiento)",
    /emptyError\.isEmptyResponse = true/.test(bloqueCatch),
  );
  check(
    "y el mensaje explica que el modelo razono de mas",
    /consumió todo su presupuesto razonando/.test(bloqueCatch),
  );

  // 4) La cancelacion del usuario sigue siendo la suya (el boton rojo).
  check(
    "la cancelacion del usuario se sigue tratando aparte",
    /console\.log\("⏹️ Respuesta de IA detenida por el usuario"\)/.test(bloqueCatch),
  );
  // En una CONTINUACION no se propaga el error: la continuacion ya tiene
  // su propio reintento sin razonamiento (comparando el largo antes y
  // despues). Si se propagara aqui, se romperia ese mecanismo.
  check(
    "en una continuacion el corte NO propaga el error (su reintento es propio)",
    /cortePorRazonamiento && !esContinuacion/.test(bloqueCatch),
  );
  check(
    "y se detecta la continuacion por su flag",
    /esContinuacion = !+\(turno && turno\.conservarBuffer\)/.test(bloqueCatch),
  );
}

// ===================================================================
console.log("\n=== E53.5: el reintento sin razonamiento ya existe ===\n");
// ===================================================================
{
  // El corte no inventa un mecanismo nuevo: usa el reintento que ya habia
  // (E8/E29/E32). Si este bloque desapareciera, el corte dejaria al usuario
  // sin respuesta.
  check(
    "el llamante reintenta cuando la respuesta es vacia",
    /falloDeContenu = error && \(error\.isEmptyResponse/.test(src) ||
      /error\.isEmptyResponse \|\| error\.isTruncatedResponse/.test(src),
  );
  check(
    "y el reintento es SIN razonamiento",
    /Reintentando sin razonamiento/.test(src),
  );
  check(
    "el reintento marca el modelo como comedor de presupuesto",
    /noteReasoningBudgetEater\(chat\.model, true\)/.test(src),
  );
}

// ===================================================================
console.log("\n=== E53.6: lo medido, para que no se pierda ===\n");
// ===================================================================
{
  // La medicion es la que justifica el corte: si alguien cambia el umbral,
  // tiene que saber con que datos se calibro.
  const herramienta = fs.readFileSync(
    path.join(REPO, "tests/tools/medir_presupuesto_real.py"),
    "utf8",
  );
  check(
    "existe la herramienta que midio si el razonamiento cuenta contra el presupuesto",
    herramienta.includes("num_predict"),
  );
  check(
    "mide eval_count (lo que el servidor dice que se genero)",
    herramienta.includes("eval_count"),
  );

  // La app NO debexes pedir dos presupuestos distintos (razonamiento y
  // respuesta): en Ollama solo hay uno.
  //
  // E66: la ventana se amplia (el bloque del payload tiene el comentario
  // de por que en la nube no se recorta) y se cuentan solo las ASIGNACIONES
  // (el nombre de la opcion aparece tambien en el comentario).
  const iPayload = src.indexOf("const requestBody = {");
  const payload = src.slice(iPayload, iPayload + 2200);
  const numPredicts = (payload.match(/num_predict\s*:/g) || []).length;
  check(
    "la peticion del chat individual pide UN solo num_predict",
    numPredicts === 1,
    `apariciones: ${numPredicts}`,
  );
}

// ===================================================================
console.log("\n=== E53.7: la calibracion de chars/token del razonamiento ===\n");
// ===================================================================
{
  // El factor por defecto (3.4) es para TEXTO normal. El razonamiento
  // empaqueta mas caracteres por token: medido, 6425 chars de razonamiento
  // = 1500 tokens reales (4.28 chars/token). Medirlo con 3.4 hace que el
  // corte salte ANTES de tiempo (y se pierda una respuesta que iba a
  // llegar).
  const metodo = extraerCuerpo("estimateTokens");
  check("existe el metodo estimateTokens", !!metodo);

  if (metodo) {
    // El cuerpo extraido conserva los nombres de los parametros originales
    // ("text", "opciones"), asi que se usan esos.
    // eslint-disable-next-line no-new-func
    const estimar = new Function("text", "opciones", metodo);

    const texto = "x".repeat(4300);
    const normal = estimar(texto);
    const razonamiento = estimar(texto, { charsPorToken: 4.3 });

    check(
      "el factor por defecto sigue siendo 3.4 (texto normal)",
      normal === Math.ceil(4300 / 3.4),
      String(normal),
    );
    check(
      "el razonamiento se mide con 4.3 chars/token",
      razonamiento === Math.ceil(4300 / 4.3),
      String(razonamiento),
    );
    check(
      "y con el factor del razonamiento salen menos tokens",
      razonamiento < normal,
      `${razonamiento} < ${normal}`,
    );

    // El caso real: 6425 chars de razonamiento son 1500 tokens (medido).
    const real = estimar("x".repeat(6425), { charsPorToken: 4.3 });
    check(
      "6425 chars de razonamiento se miden como ~1494 tokens (los 1500 reales)",
      Math.abs(real - 1494) <= 20,
      String(real),
    );
  }

  // Y el streaming USA ese factor para el razonamiento.
  const iStream = src.indexOf("const reader = response.body.getReader();");
  const iFinStream = src.indexOf("const textoEnElTurno =", iStream);
  const bloque = src.slice(iStream, iFinStream);
  check(
    "el corte mide el razonamiento con el factor del razonamiento",
    /charsPorToken: 4\.3/.test(bloque),
  );

  // El presupuesto contra el que se mide tiene que ser el REALMENTE pedido.
  // Sin razonamiento la app pide el techo completo (que es MAYOR), y hay
  // modelos que ignoran think=false y razonan igual: medir contra el
  // presupuesto pequeno los cortaria antes de tiempo.
  //
  // E70: en la NUBE el `num_predict` NO se manda (lo pone el API de Ollama y
  // el limite real es del proveedor: 131 072 tokens). Medir el razonamiento
  // contra el numero local (33 552 tokens con el `maxTokens` por defecto)
  // cortaba respuestas que SI cabian en la ventana del proveedor: medido el
  // 08/12/2026, minimax llevo 23 487 tokens de razonamiento y ninguna
  // respuesta, y se corto al 70 % de 33 552 (el proveedor habria dado
  // 131 072). En la nube se mide contra el CONTEXTO del proveedor.
  check(
    "el corte mide contra el presupuesto REALMENTE pedido",
    /presupuesto:\s*presupuestoCloud \|\|\s*requestBody\.options\?\.num_predict \|\|\s*firstAttemptNumPredict/.test(
      bloque,
    ) &&
      /presupuestoCloud = esNube/.test(bloque) &&
      /\(ctxEfectivo \|\| 0\) - Math\.max\(0, promptTokens \|\| 0\)/.test(bloque),
  );
}

// ===================================================================
console.log("\n=== E53.8: el presupuesto NO se infla cuando se come el razonamiento ===\n");
// ===================================================================
{
  // BUG (encontrado en la consola de la E2E de la sala cloud, 01/12/2026):
  //
  //   [ExpertRoom] minimax-m3.1-flash:cloud gastó todo el presupuesto en
  //   razonamiento (95381 caracteres) y no dejó sitio para la respuesta.
  //   Se reintenta sin razonamiento (think=false).
  //   [Presupuesto] minimax-m3.1-flash:cloud: se cortó con 24000 tokens.
  //   Los siguientes turnos pedirán al menos 33600.
  //
  // El "suelo" (el presupuesto minimo que se le pide al modelo) se guardaba
  // con el presupuesto que se comio el RAZONAMIENTO. Pero el modelo no
  // necesita MAS tokens: necesita MENOS razonamiento. Y como el techo del
  // cloud multiplica el suelo por 3, el turno siguiente pedia 72 000 tokens
  // (24000 x 3) para un modelo querespondia de sobra con 8 000.
  const iSala = src.indexOf("const gastadaEnRazonamiento =");
  check("la sala tiene la deteccion del presupuesto comido por razonamiento", iSala > 0);

  const bloque = src.slice(iSala, iSala + 3200);
  check(
    "el suelo SOLO se guarda si la respuesta iba en camino",
    /contenidoEnElCorte > 0/.test(bloque),
  );
  check(
    "y se comprueba el contenido que hadia escrito",
    /contenidoEnElCorte = String\(rawContent \|\| ""\)\.trim\(\)\.length/.test(
      bloque,
    ),
  );
  check(
    "el suelo NO se guarda suelt cuando no habia respuesta",
    /if \(contenidoEnElCorte > 0\) \{\s*\n\s*this\.noteModelProfile\(model, 0, "", "", firstAttemptNumPredict\);/.test(
      bloque,
    ),
  );

  // Y el techo del cloud multiplica el suelo: por eso el efecto era tan
  // grande (x3).
  //
  // E66: la funcion ha crecido (el tope holgado de la nube), asi que la
  // ventana se amplia: lo que se comprueba es la REGLA, no su posicion.
  const iTecho = src.indexOf("getBudgetCeiling = function");
  const bloqueTecho = src.slice(iTecho, iTecho + 6000);
  check(
    "el techo multiplica el suelo (por eso el efecto era x3 en cloud)",
    /factorSuelo = cloud \? 3 : 1\.5/.test(bloqueTecho),
  );
  check(
    "y el suelo se usa en el calculo del techo",
    /suelo \* factorSuelo/.test(bloqueTecho),
  );
}

// ===================================================================
console.log("\n=== E53.9: el suelo del presupuesto NO se infla por el razonamiento ===\n");
// ===================================================================
{
  // BUG (encontrado en la consola de la E2E de la sala cloud, 01/12/2026):
  //
  //   [ExpertRoom] minimax-m3.1-flash:cloud gastó todo el presupuesto en
  //   razonamiento (95381 caracteres) y no dejó sitio para la respuesta.
  //   [Presupuesto] minimax-m3.1-flash:cloud: se cortó con 24000 tokens.
  //   Los siguientes turnos pedirán al menos 33600.
  //
  // El "suelo" (el presupuesto minimo) se guardaba con el presupuesto que se
  // comio el RAZONAMIENTO. Pero el modelo no necesita MAS tokens: necesita
  // MENOS razonamiento. Y como el techo del cloud multiplica el suelo por 3,
  // el turno siguiente pedia 72 000 tokens para un modelo que respondia de
  // sobra con 8 000.

  // 1) noteModelProfile distingue los DOS motivos de corte.
  const metodo = extraerCuerpo("noteModelProfile");
  check("existe el metodo noteModelProfile", !!metodo);
  // La firma (con el valor por defecto) esta FUERA del cuerpo extraido:
  // se comprueba sobre el codigo fuente.
  check(
    "acepta el motivo del corte (por defecto: respuesta)",
    /motivoCorte = "respuesta"/.test(src),
  );
  if (metodo) {
    check(
      "el motivo 'razonamiento' va a un sitio APARTE",
      /perfilR\.sueloRazonamiento = corte/.test(metodo),
    );
    check(
      "y no toca el suelo del presupuesto",
      /if \(motivoCorte === "razonamiento"\)/.test(metodo) &&
        /return;/.test(metodo.slice(0, metodo.indexOf("const perfil ="))),
    );
  }

  // 2) El chat individual pasa el motivo correcto.
  const iStream = src.indexOf("const reader = response.body.getReader();");
  const iFin = src.indexOf("const textoEnElTurno =", iStream);
  const bloque = src.slice(iStream, iFin);
  check(
    "el chat individual dice si el corte fue por respuesta o por razonamiento",
    /contentChars > 0 \? "respuesta" : "razonamiento"/.test(bloque),
  );

  // 3) La sala hace lo mismo.
  const iSala = src.indexOf("const gastadaEnRazonamiento =");
  const bloqueSala = src.slice(iSala, iSala + 3400);
  check(
    "la sala separa el suelo del presupuesto del dato de razonamiento",
    /noteModelProfile\(\s*model,\s*0,\s*"",\s*"",\s*firstAttemptNumPredict,\s*"razonamiento",\s*\)/.test(
      bloqueSala,
    ),
  );

  // 4) La MIGRACION: los usuarios que ya tienen el suelo inflado guardado
  //    en el navegador (localStorage) lo tienen que perder.
  check(
    "hay una migracion que retira el suelo inflado",
    /MIGRACION/.test(src) && /delete p\.floor/.test(src),
  );
  check(
    "y pasa el dato a su sitio nuevo",
    /p\.sueloRazonamiento = Math\.max/.test(src),
  );
  check(
    "solo para los modelos que ya son comedores de presupuesto",
    /const comedores = datos\.reasoningBudgetEater \|\| \{\}/.test(src),
  );
  check(
    "los suelos de verdad (respuesta cortada) se conservan",
    /if \(suelo > 0\)/.test(src),
  );

  // 5) El reintento SIN razonamiento recibe un margen (SOLO ese reintento:
  //    el modelo se gasto todo el presupuesto razonando y no sabemos cuanta
  //    respuesta queria; con el mismo presupuesto podria volver a cortarse).
  const iSala2 = src.indexOf("const gastadaEnRazonamiento =");
  const bloqueSala2 = src.slice(iSala2, iSala2 + 4600);
  check(
    "el reintento sin razonamiento pide mas presupuesto (con margen)",
    /margenDelReintento = Math\.ceil\(firstAttemptNumPredict \* 1\.5\)/.test(
      bloqueSala2,
    ),
  );
  check(
    "y ese margen se usa al pedir el presupuesto del reintento",
    // E53 (Fase 2): la llamada lleva ahora el contexto efectivo como
    // cuarto argumento (en la nube puede ser 131 072, no 32 768).
    /getBudgetCeiling\(\s*model,\s*promptTokens,\s*chat\.models,?\s*effectiveCtx,?\s*\)[\s\S]{0,120}margenDelReintento/s.test(
      bloqueSala2,
    ),
  );
  check(
    "pero el margen NO se guarda como suelo (no se propaga a otros turnos)",
    !/noteModelProfile\(\s*model,\s*0,\s*"",\s*"",\s*margenDelReintento/.test(
      bloqueSala2,
    ),
  );

  // 6) La migracion FUNCIONA: se simula el localStorage de un usuario que
  //    ya tiene el suelo inflado guardado.
  const metodoCarga = extraerCuerpo("loadModelMeasurements");
  check("existe el metodo loadModelMeasurements", !!metodoCarga);
  if (metodoCarga) {
    // Un almacen falso con lo que dejaria la version anterior.
    const guardado = {
      tokensPerSecond: {},
      profile: {
        // Este modelo se comio el presupuesto razonando: su suelo esta
        // inflado (y el techo del cloud lo multiplica por 3).
        "minimax-m3.1-flash:cloud": {
          samples: [],
          floor: 24000,
        },
        // Este modelo se corto CON respuesta: su suelo es legitimo.
        "otro-modelo:cloud": { samples: [], floor: 6000 },
      },
      reasoningTooSlow: {},
      reasoningBudgetEater: { "minimax-m3.1-flash:cloud": true },
      firstCallMs: {},
      speedSolo: {},
      parallelRejected: {},
    };
    const almacen = {
      _d: { "msnai-model-measurements": JSON.stringify(guardado) },
      getItem(k) {
        return this._d[k] ?? null;
      },
      setItem(k, v) {
        this._d[k] = v;
      },
    };
    // eslint-disable-next-line no-new-func
    const cargar = new Function(
      "localStorage",
      "console",
      metodoCarga,
    );
    const silencio = { log() {}, warn() {}, error() {} };
    const salida = cargar(almacen, silencio);

    const perfil = salida.profile || {};
    check(
      "la migracion retira el suelo inflado del comedor de presupuesto",
      perfil["minimax-m3.1-flash:cloud"] &&
        perfil["minimax-m3.1-flash:cloud"].floor === undefined,
      `floor = ${perfil["minimax-m3.1-flash:cloud"]?.floor}`,
    );
    check(
      "y guarda el dato en su sitio nuevo",
      perfil["minimax-m3.1-flash:cloud"]?.sueloRazonamiento === 24000,
      `sueloRazonamiento = ${perfil["minimax-m3.1-flash:cloud"]?.sueloRazonamiento}`,
    );
    check(
      "el suelo de verdad (respuesta cortada) NO se toca",
      perfil["otro-modelo:cloud"]?.floor === 6000,
      `floor = ${perfil["otro-modelo:cloud"]?.floor}`,
    );
  }
}

// ===================================================================
console.log(`\n${failed === 0 ? "✅" : "❌"} E53.3-E53.9: ${passed} correctas, ${failed} fallidas\n`);
// ===================================================================
process.exit(failed === 0 ? 0 : 1);

/**
 * E80: la sala de expertos recortaba el mensaje del usuario para UN
 * participante y no para el otro.
 *
 * QUE PASABA (medido el 11/12/2026 en los registros de la QA, con el
 * simulador del Hub del F22):
 *
 *     gemma   recibio un historial de  17 022 chars (el codigo ajeno, con su
 *             marcador) y el mensaje del usuario ENTERO (55 688 chars).
 *     minimax recibio un historial de 167 851 chars (sus tres entregas
 *             anteriores, con su codigo entero) y el mensaje del usuario
 *             RECORTADO a la mitad (53 143 chars).
 *
 * Los dos participantes de la MISMA ronda trabajaron sobre ficheros
 * DISTINTOS. El usuario pegaba su fichero para que lo corrigieran y uno de
 * los dos recibia un fragmento: de ahi el "no funciona" y el "el mensaje
 * llego vacio" que reporto la QA.
 *
 * La causa: en una sala SOLO NUBE el tope del codigo ajeno era de 200 000
 * caracteres. Con un fichero de 55 KB, ese tope no se alcanzaba, asi que el
 * codigo AJENO si se marcaba... pero el PROPIO (que usa otro recorte, el de
 * principio y final) se copiaba ENTERO: tres entregas de 55 KB eran 165 KB
 * de historial. Con eso el prompt no dejaba sitio y el mensaje del usuario
 * (lo que hay que corregir) acababa recortado.
 *
 * Lo que se comprueba aqui (sin navegador: la logica):
 *
 *   A. El codigo AJENO se marca SIEMPRE (no se copia entero), en la nube y
 *      en local.
 *   B. La entrega PROPIA anterior se recorta (no se copian tres ficheros
 *      enteros al historial).
 *   C. La ULTIMA entrega propia tiene mas margen que las anteriores.
 *   D. Los mensajes ANTERIORES del usuario se recortan (el ultimo va
 *      aparte y entero: es el codigo que hay que corregir).
 *   E. Los dos participantes reciben el MISMO mensaje del usuario.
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
  } = crearInformador("E80");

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
  app.settings = { sendReasoning: false };
  for (const m of [
    "marcarCodigoParaContexto",
    "recorteConPrincipioYFinal",
    "truncateForContext",
    "stripThinkingBlock",
    "getReasoningForContext",
    "buildExpertRoomHistory",
    "getRoomScenario",
    "escapeHtml",
    "cortarPorLineas",
  ]) {
    montar(app, m);
  }

  // Una entrega tipica: un fichero HTML de 55 KB (el caso de la QA).
  function entrega(rotulo) {
    const relleno = "const x = 1; // relleno del fichero para que pese lo suyo\n";
    let cuerpo = `<!DOCTYPE html>\n<html><head><title>${rotulo}</title></head><body>\n<script>\n`;
    while (cuerpo.length < 55000) cuerpo += relleno;
    cuerpo += "</script></body></html>";
    return `Aqui esta el fichero:\n\n\`\`\`html\n${cuerpo}\n\`\`\``;
  }

  function salaCon(nombre, mensajes) {
    return {
      id: `sala-${nombre}`,
      title: "Sala de prueba",
      isExpertRoom: true,
      type: "expert-room",
      models: ["gemma4:31b-cloud", "minimax-m3.1-flash:cloud"],
      model: "gemma4:31b-cloud",
      messages: mensajes || [],
    };
  }

  // ===================================================================
  seccion("E80.1: el codigo AJENO se marca siempre (no se copia entero)");

  {
    montarConDependencias(app, ["buildExpertRoomHistory"]);
    app.getRoomScenario = () => "cloud";

    const entregaGemma = entrega("gemma");
    const chat = salaCon("a", [
      { type: "user", content: "la primera pregunta", timestamp: "1" },
      { type: "ai", model: "gemma4:31b-cloud", content: entregaGemma, timestamp: "2" },
      { type: "ai", model: "minimax-m3.1-flash:cloud", content: entrega("minimax"), timestamp: "3" },
      { type: "user", content: "corrijan el codigo", timestamp: "4" },
    ]);

    const paraGemma = app.buildExpertRoomHistory(chat, "gemma4:31b-cloud");
    const paraMinimax = app.buildExpertRoomHistory(chat, "minimax-m3.1-flash:cloud");

    const entregaEnGemma = paraGemma.find((m) =>
      String(m.content).includes("minimax-m3.1-flash:cloud]"),
    );
    const entregaEnMinimax = paraMinimax.find((m) =>
      String(m.content).includes("gemma4:31b-cloud]"),
    );

    check(
      "el codigo ajeno NO se copia entero (lleva su marcador)",
      !!entregaEnGemma &&
        String(entregaEnGemma.content).includes("[codigo html:") &&
        String(entregaEnGemma.content).length < 55000,
      entregaEnGemma ? `${String(entregaEnGemma.content).length} chars` : "no esta",
    );
    check(
      "y lo mismo para el otro participante",
      !!entregaEnMinimax &&
        String(entregaEnMinimax.content).includes("[codigo html:") &&
        String(entregaEnMinimax.content).length < 55000,
      entregaEnMinimax
        ? `${String(entregaEnMinimax.content).length} chars`
        : "no esta",
    );
  }

  // ===================================================================
  seccion("E80.2: las entregas PROPIAS anteriores se recortan");

  {
    montarConDependencias(app, ["buildExpertRoomHistory"]);
    app.getRoomScenario = () => "cloud";

    // Tres entregas propias de 55 KB: si se copiaran enteras serian 165 KB.
    const mensajes = [{ type: "user", content: "primera", timestamp: "1" }];
    for (let i = 0; i < 3; i++) {
      mensajes.push({
        type: "ai",
        model: "minimax-m3.1-flash:cloud",
        content: entrega(`propia${i}`),
        timestamp: `2${i}`,
      });
    }
    mensajes.push({ type: "user", content: "corrijan el codigo", timestamp: "9" });

    const chat = salaCon("b", mensajes);
    const historial = app.buildExpertRoomHistory(chat, "minimax-m3.1-flash:cloud");
    const total = historial.reduce((n, m) => n + String(m.content).length, 0);

    check(
      "tres entregas propias de 55 KB NO ocupan 165 KB de historial",
      total < 90000,
      `${total} chars de historial`,
    );
    check(
      "pero la ultima entrega propia conserva mas margen que las anteriores",
      (() => {
        const propias = historial.filter((m) =>
          String(m.content).includes("minimax-m3.1-flash:cloud]"),
        );
        if (propias.length < 2) return false;
        const ultimo = String(propias[propias.length - 1].content).length;
        const anterior = String(propias[propias.length - 2].content).length;
        return ultimo >= anterior;
      })(),
    );
  }

  // ===================================================================
  seccion("E80.3: el mensaje del usuario llega ENTERO a los dos");

  {
    montarConDependencias(app, ["buildExpertRoomHistory"]);
    app.getRoomScenario = () => "cloud";

    // El caso EXACTO de la QA: el usuario pega su fichero (55 KB) para que lo
    // corrijan, y la sala ya tiene tres entregas de 55 KB.
    const codigoUsuario = entrega("usuario");
    const mensajes = [{ type: "user", content: "primera", timestamp: "1" }];
    for (let i = 0; i < 3; i++) {
      mensajes.push({
        type: "ai",
        model: "minimax-m3.1-flash:cloud",
        content: entrega(`m${i}`),
        timestamp: `2${i}`,
      });
    }
    mensajes.push({
      type: "user",
      content: `corrijan el codigo\n${codigoUsuario}`,
      timestamp: "9",
    });

    const chat = salaCon("c", mensajes);
    const PRESUPUESTO = Math.floor(131072 * 0.7);

    for (const modelo of ["gemma4:31b-cloud", "minimax-m3.1-flash:cloud"]) {
      const historial = app.buildExpertRoomHistory(chat, modelo);
      const totalHistorial = historial.reduce(
        (n, m) => n + String(m.content).length,
        0,
      );
      // El mensaje del usuario NO va en el historial (va aparte, al final):
      // lo que se comprueba es que, con su historial, al prompt le queda
      // sitio de sobra para el mensaje del usuario ENTERO.
      const promptTotal = totalHistorial + codigoUsuario.length;
      const tokens = Math.round(promptTotal / 3.4);
      check(
        `el mensaje del usuario cabe ENTERO para ${modelo}`,
        tokens < PRESUPUESTO,
        `${tokens} tokens de ${PRESUPUESTO} (historial ${totalHistorial} chars)`,
      );
    }

    // Y el historico de los dos no es tan distinto que uno se quede sin
    // sitio y el otro de sobra.
    const hGemma = app.buildExpertRoomHistory(chat, "gemma4:31b-cloud");
    const hMinimax = app.buildExpertRoomHistory(
      chat,
      "minimax-m3.1-flash:cloud",
    );
    const totalGemma = hGemma.reduce((n, m) => n + String(m.content).length, 0);
    const totalMinimax = hMinimax.reduce(
      (n, m) => n + String(m.content).length,
      0,
    );
    check(
      "los dos historiales se quedan dentro del presupuesto de entrada",
      totalGemma / 3.4 < PRESUPUESTO &&
        totalMinimax / 3.4 < PRESUPUESTO,
      `gemma=${Math.round(totalGemma / 3.4)} tokens, minimax=${Math.round(totalMinimax / 3.4)} tokens`,
    );

    // E80: el caso EXACTO de la QA. El usuario pegaba su fichero en
    // VARIAS rondas (55 KB + 43 KB + 74 KB) y cada mensaje se acumulaba en
    // el historial. Con eso el historial se comia el presupuesto de
    // entrada y el mensaje ACTUAL (el que habia que corregir) acababa
    // recortado a la mitad para uno de los dos participantes.
    const conPegados = [{ type: "user", content: "mision", timestamp: "1" }];
    for (let i = 0; i < 3; i++) {
      conPegados.push({
        type: "ai",
        model: "minimax-m3.1-flash:cloud",
        content: entrega(`m${i}`),
        timestamp: `2${i}`,
      });
    }
    conPegados.push({
      type: "user",
      content: `corrijan el codigo\n${entrega("pegado1", 55000)}`,
      timestamp: "3",
    });
    conPegados.push({
      type: "user",
      content: `sigue mal\n${entrega("pegado2", 43000)}`,
      timestamp: "4",
    });
    conPegados.push({
      type: "user",
      content: `no funciona\n${entrega("pegado3", 74000)}`,
      timestamp: "5",
    });

    const chatPegados = salaCon("d", conPegados);
    const PRESUPUESTO_REAL = Math.floor(131072 * 0.7);
    const ultimaPega = conPegados[conPegados.length - 1].content.length;

    for (const modelo of ["gemma4:31b-cloud", "minimax-m3.1-flash:cloud"]) {
      const hist = app.buildExpertRoomHistory(chatPegados, modelo);
      const total = hist.reduce((n, m) => n + String(m.content).length, 0);
      // El ultimo mensaje del usuario va APARTE (no esta en el historial):
      // lo que se mide es si al prompt le queda sitio para el entero.
      const tokensConElUltimo = Math.round((total + ultimaPega) / 3.4);
      check(
        `el ultimo fichero del usuario NO se recorta para ${modelo}`,
        tokensConElUltimo < PRESUPUESTO_REAL,
        `${tokensConElUltimo} tokens de ${PRESUPUESTO_REAL} (historial ${total} chars)`,
      );
    }
  }

  // ===================================================================
  seccion("E80.4: el aviso de recorte de la sala dice la verdad");
  // ===================================================================

  {
    // La condicion estaba invertida: avisaba de "se recortó" cuando el
    // prompt CABIA (y callaba cuando se recortaba de verdad). Con el log
    // alreves no se podia saber quien habia recibido el codigo recortado.
    check(
      "el aviso se saca cuando el prompt NO cabe",
      /if \(tokensPrompt > presupuestoEntrada\) \{\s*\n\s*console\.warn\(\s*\n?\s*`📐 \[ExpertRoom\] \$\{model\}: el prompt se recortó/.test(
        SRC,
      ),
    );
    check(
      "y no cuando el prompt cabe",
      !/if \(tokensPrompt <= presupuestoEntrada\) \{\s*\n\s*console\.warn\(\s*\n?\s*`📐 \[ExpertRoom\]/.test(
        SRC,
      ),
    );
  }

  // ===================================================================
  seccion("E80.5: la correccion del codigo no se queda sin respuesta");
  // ===================================================================

  {
    // QUE PASABA (medido el 11/12/2026 en el HAR de la QA, chat individual
    // "simulador 3D de una neurona"):
    //
    //     prompt de la correccion: 158 901 caracteres (46 700 tokens)
    //     respuesta del modelo:     0 caracteres (DOS veces)
    //
    // El prompt llevaba el bloque ROTO (68 000 chars) y ademas los ficheros
    // que el usuario habia pegado (68 925 chars, en el historial). Con
    // `think: "max"` el modelo se gastaba TODO el presupuesto razonando
    // sobre esos 46 700 tokens y no escribia NI UNA PALABRA: el usuario
    // pulsaba "Continuar" y no pasaba nada.
    check(
      "en una correccion NO se pide razonamiento (es mecanico)",
      // E81: la condicion se ampliaria a las continuaciones con un prompt
      // enorme (`continuation.sinRazonamiento`), asi que el patron ya no es
      // "continuation && continuation.errorCodigo ? false" sino la union de
      // los dos casos.
      /continuation\s*&&\s*\(\s*continuation\.errorCodigo\s*\|\|\s*continuation\.sinRazonamiento\s*\)/.test(
        SRC,
      ),
    );
    check(
      "y el historial se reduce (no hace falta para copiar y corregir)",
      /es una CORRECCION: el historial se reduce/.test(SRC) &&
        /recortado\(ultimoUsuario, 2000\)/.test(SRC),
    );
    check(
      "el prefill se queda VACIO en una correccion",
      /partes\.prefill = ""/.test(SRC),
    );
    check(
      "y el recorte del prompt NO mete el prefill en una correccion",
      /tokensPrompt > presupuestoEntrada && !esCorreccion/.test(SRC),
    );
    check(
      "tambien en la sala (sendToAIWithoutStreaming)",
      /continuation &&\s*\n\s*!continuation\.errorCodigo/.test(SRC) &&
        /es una CORRECCION; el historial se reduce/.test(SRC),
    );
  }

  // ===================================================================
  seccion("E80.6: si la correccion falla, el mensaje vuelve a como estaba");
  // ===================================================================

  {
    // QUE PASABA (medido el 11/12/2026 en los registros de la QA): lo que
    // el modelo devolvio al intentar corregir (una racha degenerada) se
    // quedaba PEGADO al final del mensaje y acababa DENTRO del bloque de
    // codigo: el fichero que el usuario descargaba no compilaba.
    check(
      "el chat individual restaura el contenido original",
      /turno\.buffer = contenidoOriginal;\s*\n\s*mensaje\.content = contenidoOriginal;/.test(
        SRC,
      ),
    );
    check(
      "y la sala tambien",
      /mensaje\.content = base;\s*\n\s*if \(intentosCorregidos < 2\)/.test(
        SRC,
      ),
    );
  }

  // ===================================================================
  seccion("E80.7: dos lineas que empiezan igual NO se fusionan");
  // ===================================================================

  {
    // QUE PASABA: al corregir un bloque, la app "arreglaba" un reinicio del
    // modelo fusionando dos lineas que empezaban igual. Con dos
    // declaraciones que empiezan igual (una coincidencia casual) se
    // comia la primera linea: el codigo se partia y el fichero no
    // compilaba.
    montar(app, "limpiarReiniciosDeValla");
    const casual = [
      "```js",
      "      const material = new THREE.MeshStandardMaterial();",
      "      const material = new THREE.MeshStandardMaterial({ color: 0xfff });",
      "```",
    ].join("\n");
    const limpio = app.limpiarReiniciosDeValla(casual);
    check(
      "dos declaraciones que empiezan igual NO se fusionan",
      limpio.split("\n").length === casual.split("\n").length,
      `${limpio.split("\n").length} lineas (antes ${casual.split("\n").length})`,
    );

    // El caso REAL del reinicio (el del E54) sigue arreglado: la linea se
    // corta a media sentencia y la siguiente repite el principio.
    const reinicio = [
      "```js",
      "  ctx.arcTo(x + height, x```javascript",
      "  ctx.arcTo(x + height, x, y, r);",
      "```",
    ].join("\n");
    const arreglado = app.limpiarReiniciosDeValla(reinicio);
    check(
      "el reinicio real del modelo SI se junta",
      arreglado.includes("ctx.arcTo(x + height, x, y, r);") &&
        !arreglado.includes("```javascript"),
      arreglado.replace(/\n/g, " | ").slice(0, 120),
    );
  }

  // ===================================================================
  seccion("E80.8: el saneo no corta el final de un bloque de codigo");
  // ===================================================================

  {
    // QUE PASABA: al continuar una respuesta, el modelo se cortaba dentro
    // del bloque y la app le quitaba la cola por ser "un fragmento en
    // ingles": el usuario perdia el final del CODIGO.
    montar(app, "detectarFragmentoEnOtroIdioma");
    montarConDependencias(app, ["analizarVallas"]);
    const conCodigoAbierto = [
      "Aqui esta el fichero:",
      "",
      "```html",
      "<html><body><script>",
      "const a = 1;",
      "```",
      "",
      " hopefully the simulator will fulfill the requested functionality.",
    ].join("\n");
    check(
      "un texto con el bloque ABIERTO no pierde la cola",
      app.detectarFragmentoEnOtroIdioma(conCodigoAbierto) === null,
    );
  }

  // ===================================================================
  seccion("E80.9: el render de un chat grande no bloquea el hilo principal");
  // ===================================================================

  {
    // QUE PASABA (medido el 11/12/2026 en los registros de la QA): al
    // cambiar de chat en la sala (33 mensajes, 1,4 MB de HTML), el
    // navegador maquetaba todo de golpe y el hilo principal se quedaba
    // bloqueado mas de 2 s ("HILO PRINCIPAL BLOQUEADO por 4112 ms").
    check(
      "el render se inserta por lotes (un frame por lote)",
      /programarSiguienteLote\(procesarLote\)/.test(SRC) &&
        /requestAnimationFrame/.test(SRC),
    );
    check(
      "y un render posterior cancela al que va a medias",
      /_tokenRenderMensajes/.test(SRC) &&
        /if \(token !== this\._tokenRenderMensajes\) return;/.test(SRC),
    );
    check(
      "el lote se decide por el tamano del contenido",
      /const LOTE_CHARS = 15000/.test(SRC),
    );
    check(
      "y el lote tiene un RESPALDO (requestAnimationFrame no se dispara en headless)",
      /const respaldo = setTimeout\(/.test(SRC) &&
        /clearTimeout\(respaldo\)/.test(SRC),
    );
    check(
      "el FORMATO va en el lote (si no, el bloqueo sigue siendo de segundos)",
      /const construirNodoMensaje = \(message, index\) =>/.test(SRC) &&
        /const nodo = construirNodoMensaje\(message, index\);/.test(SRC),
    );
  }

  await resumen();
})();

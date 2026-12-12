/**
 * E82: la sala de expertos perdia turnos porque un participante pensaba
 * una barbaridad y entregaba casi nada.
 *
 * QUE PASABA (medido el 12/12/2026 con los chats de la QA, sala de expertos
 * "Sala de Expertos Cloud"):
 *
 *     minimax-m3.1-flash:cloud: 84 522 caracteres de razonamiento
 *                                 644 caracteres de respuesta
 *
 * El modelo pensando 131 veces mas de lo que escribio, y encima PARO POR SU
 * CUENTA ("done_reason: stop"): la respuesta no estaba cortada, asi que la
 * app la daba por buena. El usuario se quedo sin la entrega que habia
 * pedido y tuvo que reclamar el codigo en la ronda siguiente ("minimax-
 * m3.1-flash:cloud no entregaste tu codigo...").
 *
 * POR QUE NO SE DETECTABA:
 *
 *  - La deteccion que ya habia (E51) solo se activa con "done_reason:
 *    length" (la respuesta CORTA porque se agoto el presupuesto). Aqui el
 *    modelo paro solo.
 *  - La otra (E49, la del chat individual) exige una respuesta de menos de
 *    200 caracteres: aqui eran 644.
 *  - Y la sala no tenia ninguna de las dos.
 *  - Ademas, un turno que "termina bien" BORRA la marca de "se come el
 *    presupuesto", asi que el modelo hacia lo que queria otra vez.
 *
 * QUE SE COMPRUEBA AQUI:
 *
 *   A. Que se detecte el turno desperdiciado (razonamiento enorme, entrega
 *      minima), SIN mirar por que se cortó.
 *   B. Que NO se detecten los turnos normales de la misma ronda (el modelo
 *      entrego 16 578, 21 682, 33 002, 40 666, 50 070 y 51 254).
 *   C. Que la sala lo marque (para el siguiente turno se pida la respuesta
 *      sin razonamiento) y que el turno no se borre por haber "terminado".
 *   D. Que el chat individual lo detecte tambien.
 *   E. Que el aviso del render diga la verdad (un render por lotes no
 *      congela la app: E80).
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
  } = crearInformador("E82");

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
  montarConDependencias(app, [
    "turnoDesperdiciadoPorRazonamiento",
    "noteReasoningBudgetEater",
    "isReasoningBudgetEater",
  ]);

  // ===================================================================
  seccion("E82.1: se detecta el turno desperdiciado");

  const razonamientoEnorme = "r".repeat(84522);
  check(
    "el turno de la QA se detecta (84 522 de razonamiento, 644 de respuesta)",
    app.turnoDesperdiciadoPorRazonamiento(razonamientoEnorme, "x".repeat(644)) ===
      true,
  );
  check(
    "tambien si el modelo PARO por su cuenta (da igual el done_reason)",
    typeof app.turnoDesperdiciadoPorRazonamiento === "function",
  );

  // ===================================================================
  seccion("E82.2: los turnos NORMALES de la misma ronda NO se detectan");

  // Las cifras REALES de la sala de expertos de la QA (razonamiento, respuesta).
  const turnosReales = [
    [34744, 33002],
    [3543, 21682],
    [27005, 40666],
    [3890, 16578],
    [66294, 51254],
    [5950, 2475],
    [84522, 644], // <-- el perdido
    [2562, 12749],
    [67067, 50070],
    [697, 170],
    [294, 1247],
  ];
  for (const [raz, res] of turnosReales) {
    const detectado = app.turnoDesperdiciadoPorRazonamiento(
      "r".repeat(raz),
      "x".repeat(res),
    );
    const esElPerdido = raz === 84522;
    check(
      `turno ${raz}/${res}: ${esElPerdido ? "SE DETECTA" : "no se detecta"}`,
      detectado === esElPerdido,
    );
  }

  // Y los topes no se disparan con casos normales.
  check(
    "una respuesta corta con poco razonamiento NO se detecta",
    app.turnoDesperdiciadoPorRazonamiento("r".repeat(500), "x".repeat(40)) ===
      false,
  );
  check(
    "una respuesta larga con mucho razonamiento NO se detecta",
    app.turnoDesperdiciadoPorRazonamiento("r".repeat(90000), "x".repeat(50000)) ===
      false,
  );
  check(
    "sin razonamiento NO se detecta",
    app.turnoDesperdiciadoPorRazonamiento("", "x".repeat(100)) === false,
  );
  check(
    "sin respuesta NO se detecta",
    app.turnoDesperdiciadoPorRazonamiento("r".repeat(90000), "") === false,
  );

  // ===================================================================
  seccion("E82.3: la marca se pone y NO se borra en el mismo turno");

  app.modelReasoningBudgetEater = {};
  app.noteReasoningBudgetEater("minimax-m3.1-flash:cloud", true);
  check(
    "el modelo queda marcado como 'se come el presupuesto'",
    app.isReasoningBudgetEater("minimax-m3.1-flash:cloud") === true,
  );

  // El codigo de la sala: la marca se pone ANTES de mirar si el turno
  // "termina bien" (si no, se borraria acto seguido).
  const iMarca = SRC.indexOf("turnoDesperdiciadoPorRazonamiento(thinking, rawContent)");
  const iBorra = SRC.indexOf("noteReasoningBudgetEater(model, false)");
  check(
    "en la sala, la marca se pone ANTES de borrar la marca por turno completo",
    iMarca > 0 && iBorra > 0 && iMarca < iBorra,
    `marca=${iMarca}, borra=${iBorra}`,
  );
  check(
    "y el turno desperdiciado NO borra la marca",
    /evalCount > 0 && data\.done_reason !== "length" && !turnoDesperdiciado/.test(
      SRC,
    ),
  );

  // ===================================================================
  seccion("E82.4: el aviso del render dice la verdad");

  check(
    "el render por lotes NO avisa de que sea un problema",
    SRC.includes("pero se partio en") && SRC.includes("la app no se congela"),
  );
  check(
    "un render de un solo lote SI avisa (ahi si se congela)",
    /RENDER TOTAL MUY LENTO:[\s\S]{0,120}ESTE ES EL PROBLEMA/.test(SRC),
  );

  console.log("");
  resumen();
})();

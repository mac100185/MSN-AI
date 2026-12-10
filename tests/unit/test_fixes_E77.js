/**
 * E77: la ronda de QA del 10/12/2026 (el simulador de vuelo del f22).
 *
 * Que fallo (medido en los registros de la QA: `tmp_msn/logs_pruebas/`):
 *
 * El detector de repeticiones (el que corta la cola degenerada de una
 * respuesta en la que el modelo se enrolla) vio una racha donde no la
 * habia. El fichero que pidio la QA es un simulador de vuelo CON BANNERS
 * DE COMENTARIO en cada seccion:
 *
 *     /* ============ 0. UTILIDADES MATEMÁTICAS ============ *\/
 *
 * El detector tokeniza el texto (palabras y signos; los espacios son
 * separadores) y busca un bloque de 2-12 tokens repetido 12+ veces. El
 * PRIMER bloque de la racha era "== 0. UTILIDADES MATEMÁTICAS" (el final
 * del banner + el titulo) y los SIGUIENTES eran puros "=" (el banner
 * entero, repetido en cada seccion del fichero). Como solo se exigia una
 * PALABRA en el primer bloque, la racha se daba por buena.
 *
 * Consecuencia: la respuesta se cortaba en 9 306 de 73 355 caracteres
 * (el 87 % del codigo bueno, tirado) y en la correccion se tiraron otros
 * 54 792. El usuario se quedaba con un fichero a medias, que ademas no
 * funcionaba (el "<script>" sin cerrar) y sin palabras clave pintadas, y
 * tenia que pedir la correccion otra vez.
 *
 * Lo que se comprueba aqui:
 *
 *   A. Un fichero grande con banners de seccion NO se corta (es codigo
 *      legitimo, no una degeneracion).
 *   B. Las degeneraciones REALES se siguen detectando y cortando.
 */
const fs = require("fs");
const path = require("path");
const {
  crearInformador,
  crearApp,
  crearDom,
  crearTraductor,
  montarConDependencias,
} = require("./qa_helpers.js");

(async function main() {
  const { check, seccion, resumen } = crearInformador("E77");

  const REPO = path.join(__dirname, "..", "..");
  const SRC = fs.readFileSync(path.join(REPO, "msn-ai.js"), "utf8");

  global.MSNAI = {
    LENGUAJES_AMPERSAND_TOLERANTE: ["html"],
    LENGUAJES_MAYOR_QUE_TOLERANTE: ["html"],
  };

  const app = crearApp({
    dom: crearDom(),
    stubs: { settings: {}, chats: [], t: crearTraductor() },
  });
  montarConDependencias(app, [
    "detectarRepeticionDegenerada",
    "detectarRepeticionDeFrase",
    "detectarRepeticionDeBloque",
    "recortarRepeticionDegenerada",
  ]);

  // ===================================================================
  seccion("E77.1: un fichero con banners de seccion NO se corta");
  // ===================================================================
  {
    // El caso REAL de la QA: el simulador de vuelo del f22, con su banner de
    // comentario en cada seccion.
    const banner = (titulo) =>
      [
        "/* ==========================================================================",
        `   ${titulo}`,
        "   ========================================================================== */",
      ].join("\n");
    const secciones = [];
    for (let i = 0; i < 24; i++) {
      secciones.push(banner(`${i}. SECCION DEL SIMULADOR`));
      secciones.push(`const seccion${i} = ${i};`);
    }
    const codigo = [
      "<!DOCTYPE html>",
      '<html lang="es"><head><meta charset="utf-8"><title>F22</title></head>',
      "<body>",
      "<script>",
      ...secciones,
      "</script>",
      "</body></html>",
    ].join("\n");

    const r = app.detectarRepeticionDegenerada(codigo);
    check(
      "el fichero con 24 banners de seccion NO se acusa de degenerado",
      !r,
      r
        ? `racha "${String(r.palabra).replace(/\n/g, " ").slice(0, 40)}" x${r.repeticiones} en ${r.inicio}`
        : `${codigo.length} caracteres, sin racha`,
    );
    const recortado = app.recortarRepeticionDegenerada(codigo);
    check(
      "y al recortarlo no se pierde ni un caracter",
      recortado.texto.length === codigo.length,
      `${recortado.texto.length} de ${codigo.length}`,
    );

    // El mismo caso con el separador de guiones del f22 corregido.
    const guiones = [];
    for (let i = 0; i < 20; i++) {
      guiones.push(
        `/* ------------------------------ SECCION ${i} ------------------------------ */`,
      );
      guiones.push(`const otra${i} = ${i};`);
    }
    const conGuiones = guiones.join("\n");
    const r2 = app.detectarRepeticionDegenerada(conGuiones);
    check(
      "tampoco con los separadores de guiones",
      !r2,
      r2
        ? `racha "${String(r2.palabra).replace(/\n/g, " ").slice(0, 40)}" x${r2.repeticiones}`
        : "sin racha",
    );
  }

  // ===================================================================
  seccion("E77.2: las degeneraciones REALES se siguen cortando");
  // ===================================================================
  {
    const REALES = [
      {
        nombre: "la racha de la QA del 08/12 ('code present,' x1439)",
        texto: "Aqui va el codigo. " + "code present, ".repeat(1439),
      },
      {
        nombre: "el resto de un tool-call ('invoke' pegado x524)",
        texto: "El modelo dijo: " + "invoke".repeat(524),
      },
      {
        nombre: "la linea repetida de minimax ('## 33. Many' x79)",
        texto:
          "Explicacion del modelo.\n\n" +
          "## 33. Many\n\ncontenido\n\n".repeat(79),
      },
      {
        nombre: "una frase con comas repetida",
        texto: "Analisis: " + "el modelo se equivoco, ".repeat(40),
      },
    ];
    for (const c of REALES) {
      const r = app.detectarRepeticionDegenerada(c.texto);
      check(c.nombre, !!r, r ? `x${r.repeticiones} (${r.tipo})` : "NO detectada");
    }
  }

  // ===================================================================
  seccion("E77.3: la regla nueva esta en el codigo");
  // ===================================================================
  {
    check(
      "la comprobacion de palabras esta en el detector de frases",
      /todasConPalabra/.test(SRC),
    );
    check(
      "y se aplica a los bloques que se anaden a la racha",
      /if \(!conPalabra\) break;/.test(SRC),
    );
  }

  const estado = resumen();
  process.exit(estado.fallidos ? 1 : 0);
})();

/**
 * E57: el codigo incompleto se detecta y se avisa.
 *
 * Lo que reporto la QA el 02/12/2026: el codigo que entregaba el modelo
 * "no funcionaba" y el usuario no tenia forma de saber por que.
 *
 * Revisando los ficheros descargados por la propia QA (en
 * tmp_msn/logs_pruebas/): 14 de 16 compilaban y 2 NO (les faltaba una
 * llave). Los dos los entrego el modelo (el fichero descargado era
 * IDENTICO byte a byte a lo que escribio), pero la app puede avisar y
 * ofrecer "Continuar".
 *
 * Aqui se comprueba el detector con los ficheros REALES de la QA (si
 * estan) y con casos de laboratorio.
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

const { check, seccion, resumen } = crearInformador("E57 codigo");

const REPO = path.join(__dirname, "..", "..");
// E63: la evidencia de la QA se DESCUBRE (los ficheros de tmp_msn/ se
// sustituyen en cada ronda de pruebas).
const { evidenciaQA } = require("./evidencia_qa.js");
const ev = evidenciaQA(REPO);
const LOGS = ev.carpeta;

const app = crearApp({
  dom: crearDom(),
  stubs: { settings: {}, chats: [], t: crearTraductor() },
});
// E63/E64: se montan los metodos CON SUS DEPENDENCIAS (el detector llama a
// balancearCodigoEnBloque, que a su vez llama a balancearCodigo).
montarConDependencias(
  app,
  ["balancearCodigo", "detectarCodigoIncompleto", "esInicioDeRegex"],
  require("fs").readFileSync(path.join(REPO, "msn-ai.js"), "utf8"),
);

// ===================================================================
seccion("E57.1: el detector con los ficheros REALES de la QA");

{
  const hayLogs = ev.hayEvidencia;
  if (!hayLogs) {
    check(
      "hay logs de la QA para comprobar (se omite si no estan)",
      true,
      ev.aviso,
    );
  } else {
    // Se leen los HTML descargados por la QA y se extrae su JS.
    //
    // E60: la premisa anterior ("ninguno tiene que estar roto, porque al
    // final FUNCIONABA") era incompleta: lo que funcionaba era la ULTIMA
    // version (mario-10.html). Los intermedios estaban ROTOS, y por eso el
    // usuario tuvo que seguir pulsando "Continuar" (medido el 03/12/2026):
    //
    //   - index.html   : la primera respuesta de gemma4 en la sala de expertos
    //                    (le falta una llave de cierre DENTRO del <script>).
    //   - mario-2.html : la costura de la continuacion ("y +.fillRect(...)").
    //   - mario-8.html : otra costura de la continuacion.
    //
    // Comprobado con el motor de JavaScript de Node (node --check): SOLO
    // esos tres no compilan. Los demas compilan.
    //
    // Lo que se comprueba ahora es lo que de verdad importa: el detector
    // tiene que marcar los ROTOS (para ofrecer "Continuar") y NO marcar
    // ninguno de los que funcionan (falsos positivos).
    // E63: los ficheros se DESCUBREN (tests/unit/evidencia_qa.js): tmp_msn/
    // es una carpeta temporal y sus ficheros se sustituyen en cada ronda de
    // QA. Ademas se mira CUALQUIER fichero de codigo que se haya descargado
    // (no solo los .html: la QA tambien puede descargar un .js suelto).
    const ficheros = ev.descargados.filter((f) =>
      /\.(html?|js|mjs|cjs|ts)$/i.test(f),
    );
    let conJs = 0;
    const falsosPositivos = [];
    const rotosNoDetectados = [];
    let rotos = 0;
    for (const f of ficheros) {
      const contenido = fs.readFileSync(path.join(LOGS, f), "utf8");
      const esHtml = /\.html?$/i.test(f);
      const js = esHtml
        ? [...contenido.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)]
            .map((m) => m[1])
            .join("\n")
        : contenido;
      if (!js.trim()) continue;
      conJs++;

      // ¿Compila? (el motor de Node dice la verdad)
      let compila = true;
      try {
        new Function(js);
      } catch {
        compila = false;
      }

      const r = app.detectarCodigoIncompleto("```js\n" + js + "\n```");
      if (compila && r.incompleto) {
        falsosPositivos.push(`${f} (${r.detalle})`);
      }
      if (!compila) {
        rotos++;
        // E62: el detector de llaves SOLO ve llaves, parentesis y corchetes.
        // Un JavaScript roto con las llaves bien (medido el 03/12/2026 con
        // gokumario.html: el modelo metio prosa dentro del <script>, 73 llaves
        // abiertas y 73 cerradas) NO lo ve el detector: lo ve el PARSER
        // (tree-sitter), que es el que dice la linea exacta. Aqui solo se
        // comprueba que el detector avise de lo que es SU caso.
        //
        // E84: el criterio de "descuadrado" es el de la APP
        // (`balancearCodigoEnBloque`), no un conteo a pelo. Un conteo ingenuo
        // se confunde con los corchetes de una REGEX (medido el 15/12/2026 con
        // el "winamp-2.html" de la QA: "/\[Text\]([\s\S]*?)/i" tiene un "[" de
        // mas, pero el codigo esta bien). La app cuenta bien; el test, con el
        // conteo ingenuo, exigia un aviso que no toca.
        const balance = app.balancearCodigoEnBloque
          ? app.balancearCodigoEnBloque(js, "js")
          : null;
        const llavesDesbalanceadas = balance
          ? balance.llaves !== 0 ||
            balance.parentesis !== 0 ||
            balance.corchetes !== 0
          : (js.match(/{/g) || []).length !== (js.match(/}/g) || []).length ||
            (js.match(/\(/g) || []).length !== (js.match(/\)/g) || []).length;
        if (llavesDesbalanceadas && !r.incompleto) {
          rotosNoDetectados.push(f);
        }
      }
    }
    check(
      "el detector NO marca los ficheros que funcionan (sin falsos positivos)",
      falsosPositivos.length === 0,
      falsosPositivos.length
        ? `marcados: ${falsosPositivos.join(", ")}`
        : `${conJs - rotos} ficheros correctos sin marcar`,
    );
    check(
      "y SÍ marca los que estan rotos de verdad (para poder continuar)",
      rotosNoDetectados.length === 0,
      rotosNoDetectados.length
        ? `sin avisar: ${rotosNoDetectados.join(", ")}`
        : `${rotos} ficheros rotos detectados`,
    );
  }
}

// ===================================================================
seccion("E57.2: casos de laboratorio");

{
  const casos = [
    {
      nombre: "un bloque con una llave sin cerrar",
      codigo: "function a() {\n  if (x) {\n    return 1;\n  }\n",
      incompleto: true,
    },
    {
      nombre: "un bloque equilibrado",
      codigo: "function a() {\n  return 1;\n}\n",
      incompleto: false,
    },
    {
      nombre: "llaves dentro de una cadena (no cuentan)",
      codigo: 'const a = "}{";\nfunction b() { return 1; }\n',
      incompleto: false,
    },
    {
      nombre: "llaves dentro de un comentario (no cuentan)",
      codigo: "// } no cuenta\n/* { tampoco */\nfunction c() { return 1; }\n",
      incompleto: false,
    },
    {
      nombre: "llaves dentro de una plantilla (no cuentan)",
      codigo: "const s = `texto con } y {`;\nfunction d() { return 1; }\n",
      incompleto: false,
    },
    {
      nombre: "un parentesis sin cerrar",
      codigo: "foo(a, b;\n",
      incompleto: true,
    },
    {
      nombre: "un corchete sin cerrar",
      codigo: "const a = [1, 2;\n",
      incompleto: true,
    },
    {
      nombre: "una regex con una llave escapada (NO es codigo roto)",
      codigo: "const re = /\\{notClosed/;\nconst x = 1;\n",
      incompleto: false,
    },
    {
      nombre: "una regex con una clase de caracteres",
      codigo: "const re = /[{}]/;\nconst x = 1;\n",
      incompleto: false,
    },
    {
      nombre: "una division (no es una regex)",
      codigo: "const x = total / 2;\nconst y = a / b;\n",
      incompleto: false,
    },
    // E64: una plantilla dentro de la interpolacion de otra (el caso real
    // de "juego-2.html" de la QA del 04/12/2026: el detector decia "2
    // llaves sin cerrar" de un fichero que COMPILA).
    {
      nombre: "una plantilla dentro de la interpolacion de otra",
      codigo:
        "labels.map((l) => `\n" +
        "  ${ROSTER.map((c) => `\n" +
        "    <b>${c.name}</b>\n" +
        "  `).join(\"\")}\n" +
        "`)\n",
      incompleto: false,
    },
    {
      nombre: "una interpolacion con un objeto dentro",
      codigo:
        "const t = `hola ${{ a: 1, b: 2 }.a} mundo`;\n" +
        "function e() { return 1; }\n",
      incompleto: false,
    },
    {
      nombre: "una interpolacion con una funcion dentro",
      codigo:
        "const t = `hola ${(() => { return 1; })()} mundo`;\n" +
        "function f() { return 1; }\n",
      incompleto: false,
    },
    // E64: el caso REAL de la QA del 04/12/2026. Un documento HTML con su
    // JavaScript dentro: los "</div>" del HTML parecian el inicio de una
    // expresion regular y el detector contaba mal las llaves del JavaScript
    // (acusaba de "2 llaves de mas" un juego que COMPILABA).
    {
      nombre: "un HTML con su JavaScript dentro (las llaves cuadran)",
      codigo:
        '<!DOCTYPE html>\n<html>\n<body>\n<div class="x">hola</div>\n' +
        "<script>\n" +
        "function f() { if (a) { return 1; } return 2; }\n" +
        "</script>\n</body>\n</html>\n",
      incompleto: false,
    },
    {
      nombre: "un HTML con su JavaScript ROTO dentro (se acusa)",
      codigo:
        "<html>\n<body>\n<script>\n" +
        "function f() { if (a) { return 1; }\n" +
        "</script>\n</body>\n</html>\n",
      incompleto: true,
    },
    {
      nombre: "un HTML con CSS (llaves de estilo, no de codigo)",
      codigo:
        "<html>\n<head>\n<style>\n" +
        ".c { color: red; }\n@media (max-width: 600px) { .c { color: blue; } }\n" +
        "</style>\n</head>\n<body>hola</body>\n</html>\n",
      incompleto: false,
    },
  ];

  for (const c of casos) {
    const r = app.detectarCodigoIncompleto("```js\n" + c.codigo + "\n```");
    check(
      c.nombre,
      r.incompleto === c.incompleto,
      r.incompleto ? r.detalle : "completo",
    );
  }
}

// ===================================================================
seccion("E57.3: el texto normal NO se marca como codigo roto");

{
  const texto = "Hola, esto es una respuesta normal sin codigo.";
  const r = app.detectarCodigoIncompleto(texto);
  check(
    "un texto sin bloques de codigo no se marca",
    r.incompleto === false,
  );

  const prosa = "Aqui tienes el codigo:\n\n```js\nconst a = 1;\n```\n\nListo.";
  check(
    "un texto con un bloque equilibrado no se marca",
    app.detectarCodigoIncompleto(prosa).incompleto === false,
  );
}

// ===================================================================
seccion("E57.4: la app avisa y ofrece continuar");

{
  const src = fs.readFileSync(path.join(REPO, "msn-ai.js"), "utf8");
  check(
    "el streaming comprueba el codigo entregado",
    /detectarCodigoIncompleto\(fullResponse\)/.test(src),
  );
  check(
    "y marca la respuesta como incompleta (aparece el boton de Continuar)",
    /truncatedReason = "codigo-incompleto"/.test(src),
  );
  check(
    "con un aviso que explica por que",
    src.includes("chat.code_incomplete"),
  );
  check(
    "la clave de traduccion existe en los 22 idiomas",
    (() => {
      const es = JSON.parse(
        fs.readFileSync(path.join(REPO, "lang", "es.json"), "utf8"),
      );
      if (!es.chat || !es.chat.code_incomplete) return false;
      const idiomas = fs
        .readdirSync(path.join(REPO, "lang"))
        .filter((f) => f.endsWith(".json") && f !== "index.json");
      return idiomas.every((f) => {
        const d = JSON.parse(
          fs.readFileSync(path.join(REPO, "lang", f), "utf8"),
        );
        return !!(d.chat && d.chat.code_incomplete);
      });
    })(),
  );
}

process.exit(resumen().failed === 0 ? 0 : 1);

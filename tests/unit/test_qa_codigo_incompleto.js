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
  montar,
} = require("./qa_helpers.js");

const { check, seccion, resumen } = crearInformador("E57 codigo");

const REPO = path.join(__dirname, "..", "..");
const LOGS = path.join(REPO, "tmp_msn", "logs_pruebas");

const app = crearApp({
  dom: crearDom(),
  stubs: { settings: {}, chats: [], t: crearTraductor() },
});
for (const m of ["balancearCodigo", "detectarCodigoIncompleto", "esInicioDeRegex"]) {
  montar(app, m);
}

// ===================================================================
seccion("E57.1: el detector con los ficheros REALES de la QA");

{
  const hayLogs = fs.existsSync(LOGS);
  if (!hayLogs) {
    check(
      "hay logs de la QA para comprobar (se omite si no estan)",
      true,
      "no hay carpeta de logs: se comprueba con casos de laboratorio",
    );
  } else {
    // Se leen los HTML descargados por la QA y se extrae su JS.
    //
    // E58: los ficheros de la ronda del 03/12/2026 son el juego que la QA
    // descargó: al final FUNCIONABA (el usuario lo dijo), asi que
    // ninguno tiene que estar roto. El detector no puede marcar ninguno
    // (serian falsos positivos).
    const ficheros = fs
      .readdirSync(LOGS)
      .filter((f) => f.endsWith(".html"));
    let conJs = 0;
    let detectado = 0;
    const marcados = [];
    for (const f of ficheros) {
      const html = fs.readFileSync(path.join(LOGS, f), "utf8");
      const js = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)]
        .map((m) => m[1])
        .join("\n");
      if (!js.trim()) continue;
      conJs++;
      const r = app.detectarCodigoIncompleto("```js\n" + js + "\n```");
      if (r.incompleto) {
        detectado++;
        marcados.push(`${f} (${r.detalle})`);
      }
    }
    check(
      "el detector NO marca los ficheros que funcionan (sin falsos positivos)",
      detectado === 0,
      marcados.length
        ? `marcados: ${marcados.join(", ")}`
        : `${conJs} ficheros correctos sin marcar`,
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

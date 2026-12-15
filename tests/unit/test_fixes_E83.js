/**
 * E83: dos bugs de la ronda de QA del 13/12/2026.
 *
 * BUG 1 — Los nombres de descarga se pisaban entre mensajes del MISMO chat y
 * el sistema ponia su propio "(1)".
 *
 * QUE PASABA (medido con los 9 ficheros que descargo la QA):
 *
 *     enciclopedia.html        <- descarga 1 de un bloque "enciclopedia"
 *     enciclopedia-2.html      <- descarga 2 de un bloque "enciclopedia"
 *     enciclopedia-3.html      <- descarga 3 de un bloque "enciclopedia"
 *     enciclopedia-2 (1).html  <- OTRO bloque, que ya se llamaba "enciclopedia-2"
 *
 * El cuarto fichero es un bloque DISTINTO (2 253 chars, no los 65 336 del
 * segundo) pero se llamaba igual, y el sistema le puso el "(1)".
 *
 * La causa: `nombreDescargaUnico` llevaba la cuenta por nombre BASE, pero el
 * nombre que ENTREGABA ("enciclopedia-2.html") no se apuntaba. Asi que otro
 * bloque que ya se llamaba "enciclopedia-2" lo recibia tal cual y se chocaba
 * con el que ya se habia entregado.
 *
 * El codigo de la app (paso 5 de `asignarNombresFichero`) dice que los
 * nombres se numeran "para que el sistema no invente el '(1)' al descargar",
 * pero esa unicidad solo existia DENTRO de un mensaje.
 *
 * BUG 2 — El mensaje de OTRO participante se recortaba a media frase con el
 * marcador "la app recorta por el limite de contexto", y el modelo lo leia
 * como "el codigo que me han dado esta cortado".
 *
 * QUE PASABA (medido el 13/12/2026 en la sala de expertos cloud de la QA):
 *
 *   El mensaje de gemma4:31b-cloud (2 312 caracteres, SOLO prosa) llego al
 *   historial de minimax asi:
 *
 *     [gemma4:31b-cloud]: 3.  **`<script>`**:  [la app recorta por el limite
 *     de contexto; el texto NO esta roto]
 *
 *   Consecuencia (en el turno de las 23:15 de minimax):
 *
 *     "En mis entregas anteriores aparece el aviso del sistema: *«»*. Eso
 *      significa que el `enciclopedia.html` que recibiste quedo cortado a
 *      mitad del `<script>`"
 *
 *   y minimax REHIZO el proyecto entero (42 093 caracteres de respuesta) para
 *   "arreglar" un fichero que NUNCA estuvo roto.
 *
 * QUE SE COMPRUEBA AQUI:
 *
 *   A. Que los nombres entregados sean UNICOS entre mensajes, y que el caso
 *      real de la QA ("enciclopedia", "enciclopedia", "enciclopedia-2") no
 *      choque.
 *   B. Que no se rompa lo que ya funcionaba (E47: "index.html",
 *      "index-2.html", "index-3.html" y "styles.css" intacto).
 *   C. Que el recorte del mensaje ajeno caiga en un salto de linea (nunca a
 *      media frase) y con una marca HONESTA (un extracto, no "la app te ha
 *      roto el codigo").
 *   D. Que el historial compartido de la sala NO lleve el marcador que
 *      confunde al modelo, y que la entrega PROPIA lo conserve (E51).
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
  const { check, seccion, resumen } = crearInformador("E83");

  const REPO = path.join(__dirname, "..", "..");
  const SRC = fs.readFileSync(path.join(REPO, "msn-ai.js"), "utf8");

  const app = crearApp({
    dom: crearDom(),
    stubs: { settings: {}, chats: [], t: crearTraductor() },
  });
  app.settings = { sendReasoning: false };
  montarConDependencias(app, [
    "nombreDescargaUnico",
    "vecesDescargado",
    "dividirNombreFichero",
    "recorteParaMensajeAjeno",
    "truncateForContext",
    "recorteConPrincipioYFinal",
    "marcarCodigoParaContexto",
    "buildExpertRoomHistory",
    "getRoomScenario",
    "isCloudModel",
    "stripThinkingBlock",
    "getReasoningForContext",
  ]);

  // ===================================================================
  seccion("E83.1: los nombres de descarga no se pisan entre mensajes");

  check(
    "existe nombreDescargaUnico",
    typeof app.nombreDescargaUnico === "function",
  );

  // El caso REAL de la QA: dos bloques "enciclopedia" y otro "enciclopedia-2".
  const app1 = Object.create(app);
  app1.nombresDescargados = {};
  app1.nombresEntregados = new Set();
  const n1 = app1.nombreDescargaUnico("enciclopedia", "html");
  const n2 = app1.nombreDescargaUnico("enciclopedia", "html");
  const n3 = app1.nombreDescargaUnico("enciclopedia-2", "html");

  check("el primero conserva el nombre", n1 === "enciclopedia.html", n1);
  check("el segundo lleva un sufijo numerico", n2 === "enciclopedia-2.html", n2);
  check(
    "y el que ya se llamaba 'enciclopedia-2' NO lo recibe otra vez",
    n3 !== "enciclopedia-2.html",
    n3,
  );
  check(
    "los tres nombres son distintos",
    new Set([n1, n2, n3]).size === 3,
    `${n1}, ${n2}, ${n3}`,
  );
  check(
    "ninguno lleva el '(1)' del sistema",
    ![n1, n2, n3].some((n) => /\(\d+\)/.test(n)),
  );
  check(
    "el tercero es de la FAMILIA (enciclopedia-3, no enciclopedia-2-2)",
    n3 === "enciclopedia-3.html",
    n3,
  );

  // ===================================================================
  seccion("E83.2: no se rompe lo que ya funcionaba (E47)");

  const app2 = Object.create(app);
  app2.nombresDescargados = {};
  app2.nombresEntregados = new Set();
  const i1 = app2.nombreDescargaUnico("index", "html");
  const i2 = app2.nombreDescargaUnico("index", "html");
  const i3 = app2.nombreDescargaUnico("index", "html");
  const estilos = app2.nombreDescargaUnico("styles", "css");

  check("el primero conserva el nombre", i1 === "index.html", i1);
  check("el segundo lleva un sufijo", i2 === "index-2.html", i2);
  check("el tercero tambien", i3 === "index-3.html", i3);
  check("un nombre distinto no se toca", estilos === "styles.css", estilos);

  // El contador de E47 sigue contando por nombre base.
  check(
    "vecesDescargado cuenta las descargas de 'index'",
    app2.vecesDescargado("index", "html") === 3,
    String(app2.vecesDescargado("index", "html")),
  );
  check(
    "vecesDescargado cuenta las de 'styles'",
    app2.vecesDescargado("styles", "css") === 1,
  );

  // Descargar DOS VECES el mismo bloque da dos nombres (no el mismo).
  const app3 = Object.create(app);
  app3.nombresDescargados = {};
  app3.nombresEntregados = new Set();
  const a = app3.nombreDescargaUnico("index", "html");
  const b = app3.nombreDescargaUnico("index", "html");
  check("el mismo bloque dos veces da dos nombres", a !== b, `${a}, ${b}`);

  // ===================================================================
  seccion("E83.3: el mensaje ajeno se recorta por lineas y sin mentir");

  check(
    "existe recorteParaMensajeAjeno",
    typeof app.recorteParaMensajeAjeno === "function",
  );

  // El mensaje real de la QA (2 312 caracteres de prosa).
  const prosa = Array.from(
    { length: 40 },
    (_, i) =>
      `Punto ${i + 1}: el archivo enciclopedia.html lleva tres secciones ` +
      `y el script final define el motor.`,
  ).join("\n");

  const recortado = app.recorteParaMensajeAjeno(prosa, 1200);
  check(
    "el recorte es mas corto que el original",
    recortado.length < prosa.length,
    `${recortado.length} de ${prosa.length}`,
  );
  check(
    "NO dice que la app haya roto el codigo",
    !/la app recorta por el limite de contexto/i.test(recortado),
  );
  check(
    "no dice 'el texto NO esta roto' (eso es para la entrega PROPIA)",
    !/NO esta roto/i.test(recortado),
  );
  check(
    "la marca dice que es un extracto",
    /extracto/i.test(recortado),
  );
  check(
    "la marca dice CUANTOS caracteres se han quitado (como open-webui)",
    /\d+ de \d+ caracteres/.test(recortado),
    recortado.split("\n").find((l) => /extracto/i.test(l)) || "",
  );
  check(
    "se conservan el PRINCIPIO y el FINAL del mensaje (como open-webui)",
    recortado.includes("Punto 1:") && recortado.includes("Punto 40:"),
  );
  check(
    "el corte cae en un salto de linea (no a media frase)",
    recortado.split("\n").every((l) => prosa.includes(l) || l.includes("extracto")),
  );
  check(
    "la frase del corte esta COMPLETA (no le falta el final)",
    !/Punto \d+: el archivo enciclopedia\.html lleva tres seccion$/.test(
      recortado,
    ),
  );

  // Si cabe entero, se devuelve tal cual.
  const corto = "Un mensaje corto.";
  check(
    "un mensaje que cabe se devuelve tal cual",
    app.recorteParaMensajeAjeno(corto, 1200) === corto,
  );

  // ===================================================================
  seccion("E83.4: el historial de la sala no lleva el marcador que confunde");

  // La sala real de la QA: dos modelos de nube.
  const sala = {
    id: "sala-e83",
    isExpertRoom: true,
    models: ["gemma4:31b-cloud", "minimax-m3.1-flash:cloud"],
    messages: [
      { type: "user", content: "Construye una enciclopedia visual del cerebro." },
      { type: "ai", model: "gemma4:31b-cloud", content: prosa },
      { type: "ai", model: "minimax-m3.1-flash:cloud", content: "Yo propongo otra cosa." },
    ],
  };

  check(
    "la sala es de nube (asi no hay recorte fisico)",
    app.getRoomScenario(sala) === "cloud",
    app.getRoomScenario(sala),
  );

  const historial = app.buildExpertRoomHistory(sala, "minimax-m3.1-flash:cloud");
  const ajeno = historial.find((h) =>
    String(h.content || "").includes("gemma4:31b-cloud"),
  );

  check("el mensaje ajeno esta en el historial", !!ajeno);
  if (ajeno) {
    check(
      "el historial NO lleva el marcador 'la app recorta por el limite de contexto'",
      !/la app recorta por el limite de contexto/i.test(ajeno.content),
    );
    check(
      "el mensaje ajeno va recortado (no entero)",
      ajeno.content.length < prosa.length + 40,
      `${ajeno.content.length} ch`,
    );
    check(
      "y lleva la marca de extracto",
      /extracto/i.test(ajeno.content),
    );
    check(
      "el corte no parte una linea por la mitad",
      !/seccion$/.test(ajeno.content.split("\n")[1] || ""),
    );
  }

  // La entrega PROPIA conserva su nota (E51): el modelo tiene que saber que
  // SU entrega esta recortada (si no, cree que la escribio rota).
  //
  // Para que se recorte tiene que PASAR del presupuesto de la nube
  // (MAX_ULTIMA_PROPIA = 24 000 caracteres).
  const prosaLarga = new Array(9).join(prosa);
  const sala2 = {
    ...sala,
    messages: [
      { type: "user", content: "Sigue." },
      { type: "ai", model: "minimax-m3.1-flash:cloud", content: prosaLarga },
    ],
  };
  const propio = app.buildExpertRoomHistory(
    sala2,
    "minimax-m3.1-flash:cloud",
  );
  const mio = propio.find((h) => String(h.content || "").includes("minimax"));
  check("la entrega propia esta en el historial", !!mio);
  if (mio) {
    check(
      "la entrega PROPIA se recorta (es mas larga que el presupuesto)",
      mio.content.length < prosaLarga.length,
      `${mio.content.length} de ${prosaLarga.length}`,
    );
    check(
      "y si avisa de que la app la recorta (E51)",
      /la app recorta por el limite de contexto/i.test(mio.content),
    );
    check(
      "pero la entrega PROPIA conserva el principio y el final",
      mio.content.includes("Punto 1:") && mio.content.includes("Punto 40:"),
    );
  }

  // ===================================================================
  seccion("E83.5: el codigo del otro participante sigue resumido");

  const sala3 = {
    ...sala,
    messages: [
      { type: "user", content: "Sigue." },
      {
        type: "ai",
        model: "gemma4:31b-cloud",
        content: "```html\n" + "x".repeat(4000) + "\n```",
      },
    ],
  };
  const hist3 = app.buildExpertRoomHistory(sala3, "minimax-m3.1-flash:cloud");
  const conCodigo = hist3.find((h) =>
    String(h.content || "").includes("gemma4:31b-cloud"),
  );
  check("el mensaje con codigo esta en el historial", !!conCodigo);
  if (conCodigo) {
    check(
      "el codigo ajeno NO se copia entero",
      !conCodigo.content.includes("x".repeat(4000)),
    );
    check(
      "y se dice cuantas lineas tiene",
      /codigo html: \d+ lineas/i.test(conCodigo.content),
    );
  }

  console.log("");
  resumen();
})();

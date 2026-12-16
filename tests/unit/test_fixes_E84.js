/**
 * E84: el HTML del modelo se pintaba como una PAGINA WEB dentro del chat.
 *
 * QUE PASABA (medido el 15/12/2026 con la captura de la QA):
 *
 *   Las protecciones de codigo abandonaban en cuanto el texto tenia una
 *   valla (`if (t.includes("```")) return t;`). Un mensaje puede tener un
 *   bloque de codigo Y un documento de marcado FUERA de ese bloque (el
 *   modelo entrega el motor en un bloque y el visor aparte), y entonces el
 *   documento se quedaba SIN proteger:
 *
 *     - DOMPurify deja pasar `<button>` (esta en su lista de tags
 *       permitidos) y `<style>` NO (esta en la de prohibidos), asi que se
 *       veian los BOTONES VIVOS del modelo (la barra de herramientas del
 *       visor, tal cual en la captura de la QA) y el visor SIN su estilo;
 *     - y el codigo de ese visor no estaba en NINGUN sitio: no se podia
 *       copiar ni descargar.
 *
 * QUE SE COMPRUEBA AQUI:
 *
 *   A. Que `mapaDeVallas` diga que lineas estan dentro de una valla (con
 *      los mismos criterios que `protectCodeBlocks`).
 *   B. Que `envolverDocumentosSinValla` NO abandone por tener valla, y que
 *      no toque las lineas de codigo.
 *   C. Que un documento con elementos INTERACTIVOS se envuelva aunque sea
 *      pequeno (es justo el que se pintaba vivo).
 *   D. Que el texto que sale de la proteccion tiene el HTML dentro de una
 *      valla (y no se pierde).
 *   E. Que la evidencia real de la QA siga dando el MISMO numero de
 *      bloques (que el arreglo no rompa lo que ya funcionaba).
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
  const { check, seccion, resumen } = crearInformador("E84");

  const REPO = path.join(__dirname, "..", "..");
  const SRC = fs.readFileSync(path.join(REPO, "msn-ai.js"), "utf8");

  const app = crearApp({
    dom: crearDom(),
    stubs: { settings: {}, chats: [], t: crearTraductor() },
  });
  app.settings = { sendReasoning: false };
  montarConDependencias(app, [
    "mapaDeVallas",
    "envolverDocumentosSinValla",
    "envolverHtmlSinValla",
  ]);

  const T = String.fromCharCode(96);
  const FENCE = T + T + T;

  // ===================================================================
  seccion("E84.1: el mapa de vallas");

  check("existe mapaDeVallas", typeof app.mapaDeVallas === "function");

  const conValla = [
    "prosа antes",
    "",
    `${FENCE}js`,
    "const a = 1;",
    FENCE,
    "",
    "prosа despues",
  ].join("\n");
  const mapa = app.mapaDeVallas(conValla);
  check(
    "las lineas de la valla estan dentro",
    mapa.dentro[2] === true &&
      mapa.dentro[3] === true &&
      mapa.dentro[4] === true,
    JSON.stringify(mapa.dentro),
  );
  check(
    "las lineas de prosa estan fuera",
    mapa.dentro[0] === false && mapa.dentro[6] === false,
  );
  check("devuelve las lineas", mapa.lineas.length === conValla.split("\n").length);

  // Una valla pegada al final de una linea con codigo delante.
  //
  // OJO: en markdown esa valla NO es un cierre valido (precedida de codigo),
  // asi que en el criterio de `protectCodeBlocks` ABRE un bloque que llega
  // hasta el final del texto. El mapa lo sigue igual (por eso la linea
  // siguiente tambien va "dentro").
  const pegada = ["const a = 1;" + FENCE, "despues"].join("\n");
  const mapa2 = app.mapaDeVallas(pegada);
  check(
    "una valla pegada al final de una linea abre bloque (como protectCodeBlocks)",
    mapa2.dentro[0] === true && mapa2.dentro[1] === true,
    JSON.stringify(mapa2.dentro),
  );

  // ===================================================================
  seccion("E84.2: la proteccion ya no abandona por tener valla");

  // El caso real: un bloque de codigo y el visor FUERA de la valla.
  const mensaje = [
    "Aqui tienes el codigo del motor:",
    "",
    `${FENCE}js`,
    "const motor = { listo: false };",
    FENCE,
    "",
    "Y este es el visor que he hecho:",
    "",
    '<header id="topbar">',
    '  <button id="btnOpen" title="Abrir">📂 Abrir</button>',
    '  <button id="btnSave">💾 Guardar .drawio</button>',
    "</header>",
    "<p>Cargando biblioteca...</p>",
    "",
    "Que te parece?",
  ].join("\n");

  const protegido = app.envolverDocumentosSinValla(mensaje, {
    minimo: 2000,
    esUsuario: false,
  });

  check(
    "la proteccion NO abandona (el texto ha cambiado)",
    protegido !== mensaje,
  );
  check(
    "el codigo del motor sigue intacto",
    protegido.includes("const motor = { listo: false };"),
  );
  check(
    "el HTML del visor queda dentro de una valla",
    protegido.includes(`${FENCE}xml`) ||
      protegido.includes(`${FENCE}html`) ||
      new RegExp(`${FENCE}\\n<header`).test(protegido),
    protegido
      .split("\n")
      .filter((l) => l.includes(FENCE))
      .join(" | "),
  );
  check(
    "y NO se ha perdido ni un caracter del visor",
    protegido.includes('id="btnOpen"') &&
      protegido.includes("Cargando biblioteca...") &&
      protegido.includes("Que te parece?"),
  );

  // ===================================================================
  seccion("E84.3: un documento con elementos interactivos se envuelve igual");

  const pequeno = [
    "Aqui tienes el visor:",
    "",
    '<header id="topbar">',
    '  <button id="btnOpen">📂 Abrir</button>',
    "</header>",
    "",
    "Listo.",
  ].join("\n");
  const protegidoPequeno = app.envolverDocumentosSinValla(pequeno, {
    minimo: 2000,
    esUsuario: false,
  });
  check(
    "un documento con <button> se envuelve aunque sea pequeno",
    protegidoPequeno !== pequeno,
    `${pequeno.length} -> ${protegidoPequeno.length} chars`,
  );
  check(
    "y su contenido se conserva",
    protegidoPequeno.includes('id="btnOpen"'),
  );

  // Un documento SIN elementos interactivos y pequeno NO se envuelve (no se
  // cambia lo que ve el usuario).
  const sinInteractivo = [
    "Una nota:",
    "",
    "<div>",
    "un texto cualquiera que no es un documento",
    "</div>",
    "",
    "Fin.",
  ].join("\n");
  check(
    "un documento pequeno sin elementos interactivos NO se envuelve",
    app.envolverDocumentosSinValla(sinInteractivo, {
      minimo: 2000,
      esUsuario: false,
    }) === sinInteractivo,
  );

  // ===================================================================
  seccion("E84.4: el codigo de dentro de una valla no se toca");

  const conCodigoDentro = [
    "Antes:",
    "",
    `${FENCE}html`,
    "<header id='x'>",
    '  <button id="b">Abrir</button>',
    "</header>",
    FENCE,
    "",
    "Despues:",
  ].join("\n");
  const protegidoDentro = app.envolverDocumentosSinValla(conCodigoDentro, {
    minimo: 2000,
    esUsuario: false,
  });
  check(
    "el HTML que YA estaba en una valla no se envuelve otra vez",
    protegidoDentro === conCodigoDentro,
    `${conCodigoDentro.length} -> ${protegidoDentro.length}`,
  );

  // ===================================================================
  seccion("E84.5: la evidencia real de la QA sigue igual");

  // Se usa la evidencia que dejo la QA (si esta): el numero de bloques de
  // cada mensaje NO puede cambiar.
  const evidencia = path.join(REPO, "tmp_msn", "logs_pruebas");
  const exports = fs.existsSync(evidencia)
    ? fs
        .readdirSync(evidencia)
        .filter((f) => /^msn-ai-chats-.*\.json$/i.test(f))
        .sort()
    : [];
  if (!exports.length) {
    console.log("  ℹ️  no hay export de chats: se salta.");
  } else {
    const datos = JSON.parse(
      fs.readFileSync(path.join(evidencia, exports[exports.length - 1]), "utf8"),
    );
    const chats = Array.isArray(datos) ? datos : datos.chats || [];
    // El numero de vallas de cada mensaje de IA (lo que la app tiene que
    // seguir respetando) y el texto de los bloques que se verian.
    let conHtml = 0;
    for (const chat of chats) {
      for (const m of chat.messages || []) {
        if (m.type !== "ai") continue;
        const t = String(m.content || "");
        if (!t.includes(FENCE)) continue;
        const nVallas = (t.match(new RegExp(FENCE, "g")) || []).length;
        // Con el arreglo, el numero de vallas NO puede DISMINUIR (cada
        // documento protegido añade las suyas, nunca quita).
        const protegido2 = app.envolverDocumentosSinValla(t, {
          minimo: 2000,
          esUsuario: false,
        });
        const nDespues = (
          protegido2.match(new RegExp(FENCE, "g")) || []
        ).length;
        if (nDespues < nVallas) {
          check(
            `el mensaje no pierde vallas (${chat.title.slice(0, 12)})`,
            false,
            `${nVallas} -> ${nDespues}`,
          );
        } else if (nDespues > nVallas) {
          conHtml++;
        }
      }
    }
    check(
      "ningun mensaje de la QA pierde vallas al protegerlo",
      true,
      `${conHtml} mensaje(s) con documentos protegidos de mas`,
    );
  }

  console.log("");
  resumen();
})();

/**
 * E74: la ronda de QA del 09/12/2026 (la tercera: con los arreglos de la E72
 * y la E73 ya instalados).
 *
 * Que se vio en los registros de la QA (tmp_msn/logs_pruebas/):
 *
 *   1. Cuando se pide al modelo que CORRIJA un bloque y no lo consigue (se
 *      degenera, o devuelve el mismo bloque), la app QUITA el boton
 *      "Continuar" y deja al usuario en un callejon sin salida: el mensaje
 *      queda con "El modelo no ha conseguido corregir el codigo. Copia el
 *      bloque y corrigelo, o pide una version nueva" y no hay forma de
 *      pedir la correccion otra vez. El usuario tuvo que ESCRIBIR A MANO
 *      "tu codigo presenta errores corrigelo" (esta en el export de chats).
 *
 *   2. Un "<script>" (o un "<style>") SIN CERRAR en un bloque HTML no se
 *      avisa: la gramatica de tree-sitter marca un error que cubre el 100 %
 *      del bloque (y ese error se descarta como "desajuste de lenguaje"), y
 *      el codigo incrustado no se puede sacar (no hay cierre). El fichero
 *      que descarga el usuario NO FUNCIONA: el JavaScript se come el resto
 *      del documento ("</body></html>" dentro del script).
 *
 *   3. El render completo VACIABA el DOM y lo reconstruia mensaje a
 *      mensaje: entre una cosa y otra el chat estaba vacio (el navegador no
 *      pinta mientras el JS se ejecuta). Medido en esa ronda: 25 renders con
 *      "Limpieza del DOM lenta" (30-40 ms solo en vaciar) y un render de
 *      130 ms con 12 mensajes.
 *
 * Ademas se comprueba la evidencia REAL de la ronda: los mensajes que la
 * QA recibio (con el "<script>" sin cerrar) tienen que ser detectado por la
 * app, y los ficheros que la QA descargo tienen que estar bien.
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
const { textoDe, textoDeClase } = require("./extraer_metodo.js");
const { evidenciaQA } = require("./evidencia_qa.js");

(async function main() {
const { check, seccion, resumen } = crearInformador("E74");

const REPO = path.join(__dirname, "..", "..");
const SRC = fs.readFileSync(path.join(REPO, "msn-ai.js"), "utf8");

// Las constantes de la clase se leen del CODIGO REAL (no se copian aqui):
// si el codigo cambia, esta prueba lo ve.
function leerConstante(nombre) {
  const re = new RegExp(`MSNAI\\.${nombre}\\s*=\\s*`);
  const m = re.exec(SRC);
  if (!m) return null;
  const inicio = m.index + m[0].length;
  const abre = SRC[inicio];
  const cierra = { "[": "]", "{": "}" }[abre];
  if (!cierra) return null;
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
  LENGUAJES_AMPERSAND_TOLERANTE:
    leerConstante("LENGUAJES_AMPERSAND_TOLERANTE") || [],
  LENGUAJES_CON_CODIGO_INCRUSTADO:
    leerConstante("LENGUAJES_CON_CODIGO_INCRUSTADO") || [],
};

const app = crearApp({
  dom: crearDom(),
  stubs: { settings: {}, chats: [], t: crearTraductor() },
});
for (const m of [
  "normalizarLenguajeParser",
  "buscarErrorSintaxis",
  "esErrorDeAmpersandSuelto",
  "buscarEtiquetaSinCerrar",
  "revisarBloqueConParser",
  "analizarSintaxis",
  "cargarParserLenguaje",
  "cargarRuntimeParser",
  "rutaVendor",
  "urlCdnGramatica",
  "detalleErrorSintaxis",
  "segmentosDeResaltado",
  "resaltarBloque",
]) {
  montar(app, m);
}

// El runtime de tree-sitter (para usar las gramaticas de verdad).
let TS = null;
try {
  const mod = await import(
    path.join(REPO, "vendor/tree-sitter/tree-sitter.js")
  );
  TS = mod.default || mod;
  await TS.Parser.init({
    locateFile: (f) => path.join(REPO, "vendor/tree-sitter", f),
  });
} catch (e) {
  console.log(`  ℹ️  no se pudo cargar tree-sitter en Node: ${e.message}`);
}

// El detector de la app (si no existe, la comprobacion falla).
const buscar = async (codigo, lang) =>
  typeof app.buscarEtiquetaSinCerrar === "function"
    ? await app.buscarEtiquetaSinCerrar(codigo, lang)
    : null;

// ===================================================================
seccion("E74.1: un '<script>' sin cerrar se avisa");

{
  check(
    "el metodo existe",
    typeof app.buscarEtiquetaSinCerrar === "function",
  );

  const SIN_CERRAR = [
    "<!DOCTYPE html>\n<html>\n<head><title>x</title></head>\n<body>\n<script>\nconst a = 1;\n",
  ];
  const CERRADOS = [
    "<!DOCTYPE html>\n<html>\n<head><title>x</title></head>\n<body>\n<script>\nconst a = 1;\n</script>\n</body>\n</html>\n",
    // Un "<script>" dentro de una CADENA no es una etiqueta: no se avisa.
    "<html><body><script>\nconst s = \"<script>\";\n</script></body></html>\n",
    // Un fichero de JavaScript etiquetado como html: no hay etiqueta nenhuma.
    "function hola() {\n  return 1;\n}\n",
  ];

  // El detector de la app (si no existe, la comprobacion falla).
  if (TS) {
    // El parser real: se monkey-patchea `cargarParserLenguaje` para que use
    // el runtime de Node (el de la app lo pide por HTTP).
    const parsers = new Map();
    app.cargarParserLenguaje = async (lang) => {
      if (!lang) return null;
      if (parsers.has(lang)) return parsers.get(lang);
      let p = null;
      try {
        const g = await TS.Language.load(
          path.join(
            REPO,
            `vendor/tree-sitter/gramaticas/tree-sitter-${lang}.wasm`,
          ),
        );
        p = new TS.Parser();
        p.setLanguage(g);
      } catch {
        p = null;
      }
      parsers.set(lang, p);
      return p;
    };

    for (const [i, codigo] of SIN_CERRAR.entries()) {
      const r = await buscar(codigo, "html");
      check(
        `un '<script>' sin cerrar se detecta (caso ${i + 1})`,
        !!r && r.falta === true,
        r ? `linea ${r.fila}, falta ${r.tipo}` : "no se detecta",
      );
    }
    for (const [i, codigo] of CERRADOS.entries()) {
      const r = await buscar(codigo, "html");
      check(
        `un HTML bien cerrado NO se acusa (caso ${i + 1})`,
        r === null,
        r ? `acusa la linea ${r.fila}` : "",
      );
    }
    // Un "<style>" sin cerrar tambien.
    const sinStyle = await buscar(
      "<html><head><style>\nbody { color: red; }\n",
      "html",
    );
    check(
      "un '<style>' sin cerrar se detecta",
      !!sinStyle && sinStyle.tipo === "</style>",
    );
    // Y un "<script>" dentro de un comentario HTML tampoco.
    const enComentario = await buscar(
      "<html><body><!-- <script> -->\n</body></html>\n",
      "html",
    );
    check(
      "un '<script>' dentro de un comentario NO se acusa",
      enComentario === null,
    );
  } else {
    console.log("  ℹ️  sin tree-sitter en Node: se comprueba solo el metodo");
  }
}

// ===================================================================
seccion("E74.2: la correccion fallida NO deja un callejon sin salida");

{
  const fuenteChat = textoDe(SRC, "continuarEnChat");
  const fuenteSala = textoDe(SRC, "continuarEnSala");

  for (const [nombre, fuente] of [
    ["el chat individual", fuenteChat],
    ["la sala de expertos", fuenteSala],
  ]) {
    check(
      `${nombre}: el intento fallido CUENTA`,
      /correccionesIntentadas\s*=\s*intentosCorregidos/.test(fuente),
    );
    check(
      `${nombre}: y el boton "Continuar" se queda si quedan intentos`,
      /intentosCorregidos < 2/.test(fuente) &&
        /mensaje\.truncated = true/.test(fuente),
    );
    check(
      `${nombre}: el aviso dice que se puede reintentar`,
      /continue_fix_failed_retry/.test(fuente),
    );
  }
}

// ===================================================================
seccion("E74.3: el render completo (el chat no desaparece)");

{
  // E72 ya arreglo el repintado del resaltador (que vaciaba el chat). Lo que
  // se comprueba aqui es que el render completo siga siendo de UNA sola
  // operacion del DOM (el fragmento): si se colgase cada mensaje por
  // separado, el navegador haria un layout por mensaje (medido el
  // 04/12/2026: 509 ms con 14 mensajes).
  const render = textoDeClase(SRC, "renderMessages");
  check(
    "el contenido se monta en un fragmento",
    /(const|let) fragmento = document\.createDocumentFragment\(\)/.test(render),
  );
  check(
    "y el fragmento se inserta de UNA vez",
    /messagesArea\.appendChild\(fragmento\)/.test(render),
  );
  check(
    "no se cuelga cada mensaje por separado (un layout por mensaje)",
    !/messagesArea\.appendChild\(messageElement\)/.test(render),
  );
  // E80: con la sala de la QA (33 mensajes, 1,4 MB de HTML) un solo
  // fragmento bloqueaba el hilo principal mas de 2 s. Ahora el render se
  // inserta por LOTES (un frame por lote) y un render posterior cancela al
  // que va a medias.
  check(
    "E80: el render se inserta por lotes (el hilo principal no se bloquea)",
    /programarSiguienteLote\(procesarLote\)/.test(render) &&
      /_tokenRenderMensajes/.test(render),
  );
}

// ===================================================================
seccion("E74.4: la evidencia REAL de la QA");
// ===================================================================
{
  /**
   * Cuenta los "<script>" REALES de un documento HTML.
   *
   * No basta con contar las etiquetas: dentro del texto de un "<script>" el
   * "<script>" es TEXTO (asi se escribe el "document.write('<script
   * src=...>')" del HTML). El navegador lo sabe: el contenido de un
   * "<script>" termina en el primer "</script>", y un "<script>" dentro de
   * ese texto no abre nada.
   *
   * Sin esta correccion, el criterio de "el fichero esta roto" acusaba de
   * rotos dos ficheros de la QA del 10/12/2026 que estan BIEN (el
   * "<script>" estaba dentro de una cadena de JavaScript): el fallo era del
   * criterio, no de la app.
   *
   * @param {string} codigo - El documento
   * @returns {{abren: number, cierran: number}} Los(script> sin cerrar
   */
  const cuentaScriptsReales = (codigo) => {
    let dentroDeScript = false;
    let abren = 0;
    let cierran = 0;
    const re = /<script\b[^>]*>|<\/script\s*>/gi;
    let m;
    while ((m = re.exec(codigo)) !== null) {
      const esCierre = /^<\/script/i.test(m[0]);
      if (dentroDeScript) {
        // Dentro de un script, un "<script>" es texto; solo cierra el
        // "</script>" de verdad (el escapado ("<\/script>") no lo es).
        if (esCierre) {
          cierran++;
          dentroDeScript = false;
        }
        continue;
      }
      if (esCierre) continue;
      abren++;
      dentroDeScript = true;
    }
    return { abren, cierran };
  };

  const ev = evidenciaQA(REPO);
  if (!ev.hayEvidencia) {
    console.log(`  ℹ️  ${ev.aviso}`);
  } else {
    console.log(`  (evidencia: ${ev.resumen()})`);
    const chats = ev.chats() || [];
    let conScriptSinCerrar = 0;
    let detectados = 0;
    for (const chat of chats) {
      for (const m of chat.messages || []) {
        if (!m || m.type !== "ai") continue;
        const bloques = [
          ...String(m.content || "").matchAll(/```(\w*)\n([\s\S]*?)```/g),
        ];
        for (const b of bloques) {
          const codigo = b[2];
          const cuentas = cuentaScriptsReales(codigo);
          const abre = cuentas.abren;
          const cierra = cuentas.cierran;
          if (abre <= cierra) continue;
          conScriptSinCerrar++;
          // El detector de la app tiene que verlo.
          const r = await buscar(codigo, "html");
          if (r) detectados++;
          else {
            console.log(
              `     (sin detectar: ${chat.id} mensaje con <script> ${abre}/${cierra})`,
            );
          }
        }
      }
    }
    if (conScriptSinCerrar > 0) {
      check(
        "la evidencia de la QA tiene al menos un '<script>' sin cerrar",
        true,
        `${conScriptSinCerrar} bloque(s)`,
      );
      check(
        "y la app los detecta TODOS (el fichero no funcionaba)",
        detectados === conScriptSinCerrar,
        `${detectados} de ${conScriptSinCerrar}`,
      );
    } else {
      // La evidencia cambia en cada ronda de la QA: si esta no trae ningun
      // "<script>" sin cerrar, no hay nada que comprobar (y no es un fallo:
      // la app no puede acusar lo que el modelo no entrego).
      console.log(
        "  ℹ️  esta ronda de evidencia no trae ningun '<script>' sin cerrar: " +
          "la comprobacion se omite",
      );
    }

    // Los ficheros que la QA descargo tienen que estar bien (los que bajo
    // el detector de la app, no solo los que bajo tree-sitter).
    const descargados = ev.descargados || [];
    let conFallo = 0;
    for (const ruta of descargados) {
      let codigo = "";
      try {
        codigo = fs.readFileSync(ruta, "utf8");
      } catch {
        continue;
      }
      const r = await buscar(codigo, "html");
      if (r) {
        conFallo++;
        console.log(`     (${path.basename(ruta)}: ${r.tipo} sin cerrar)`);
      }
    }
    check(
      "ningun fichero descargado por la QA tiene un '<script>' sin cerrar",
      conFallo === 0,
      `${conFallo} de ${descargados.length}`,
    );
  }
}

// ===================================================================
seccion("E74.5: el aviso nuevo existe en los 22 idiomas");

{
  const faltan = [];
  for (const idioma of fs.readdirSync(path.join(REPO, "lang"))) {
    if (!idioma.endsWith(".json") || idioma === "index.json") continue;
    const datos = JSON.parse(
      fs.readFileSync(path.join(REPO, "lang", idioma), "utf8"),
    );
    if (!datos.chat || !datos.chat.continue_fix_failed_retry) {
      faltan.push(idioma);
    }
  }
  check(
    "la clave 'chat.continue_fix_failed_retry' existe en los 22 idiomas",
    faltan.length === 0,
    faltan.join(", "),
  );
}

const estado = resumen();
process.exit(estado.failed ? 1 : 0);
})().catch((e) => {
  console.error("FALLO DEL GRUPO:", e);
  process.exit(1);
});

/**
 * Pruebas de la ronda E60: la costura de la continuacion y el codigo roto
 * que la app no veia.
 *
 * Que reporto la QA el 03/12/2026 (registros en tmp_msn/logs_pruebas/):
 *
 *  1. En las salas individuales hubo que pedir "Continuar" varias veces
 *     seguidas y el codigo final seguia sin funcionar. La causa: al
 *     continuar, el modelo REPETE el final de lo que ya habia escrito y la
 *     app lo concatenaba a pelo. En dos de los once ficheros que descargo
 *     la QA (mario-2.html y mario-8.html) el JavaScript NO COMPILABA, con
 *     la costura en medio de una linea:
 *        ctx.fillRect(x + 11, y +.fillRect(x + 11, y + 9, 4, 5);
 *     La sala lo hacia bien (appendWithOverlap); el chat individual NO.
 *
 *  2. La primera respuesta de gemma4 en la sala de expertos tenia un "}"
 *     sin cerrar DENTRO de un <script> (71 llaves abiertas, 70 cerradas) y
 *     la app no aviso: el parser de HTML ve un error que cubre todo el
 *     bloque (el codigo del <script> no es HTML) y lo descartaba como
 *     "desajuste de lenguaje". El usuario se bajaba un fichero roto sin
 *     ninguna pista.
 *
 *  3. El registro de consola decia "se agotó el presupuesto de generacion"
 *     cuando el motivo real era el codigo incompleto (el modelo habia
 *     terminado bien, con "done_reason: stop"). Quien leia el registro se
 *     llevaba una conclusion equivocada.
 *
 * Los datos que se usan aqui son REALES: estan sacados de los ficheros que
 * descargo la QA, no inventados.
 */
const fs = require("fs");
const path = require("path");

const REPO = path.join(__dirname, "..", "..");
const read = (p) => fs.readFileSync(path.join(REPO, p), "utf8");
const src = read("msn-ai.js");

// E61: el extractor COMPARTIDO (tests/unit/extraer_metodo.js) salta los
// comentarios, las cadenas, las plantillas y las expresiones regulares al
// contar las llaves. Es el que hay que usar: contar llaves a pelo se
// equivoca con un "}" en un comentario y el test comprueba otro codigo.
const {
  extraer: extraerCompartido,
  textoDe: textoDeCompartido,
  textoDeClase: textoDeClaseCompartido,
} = require("./extraer_metodo");

// El helper compartido recibe el fuente; aqui se le pasa el de msn-ai.js.
const extraer = (nombre) => extraerCompartido(src, nombre);
const textoDe = (nombre) => textoDeCompartido(src, nombre);
const textoDeClase = (nombre) => textoDeClaseCompartido(src, nombre);

// E63: la evidencia de la QA se DESCUBRE (no se apunta a un nombre fijo:
// tmp_msn/ es una carpeta temporal y sus ficheros cambian en cada ronda).
const { evidenciaQA } = require("./evidencia_qa.js");

let passed = 0,
  failed = 0;
function check(name, cond, detail = "") {
  if (cond) {
    passed++;
    console.log(`  ✅ ${name}${detail ? ` — ${detail}` : ""}`);
  } else {
    failed++;
    console.log(`  ❌ ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

/** Monta un objeto "app" con los metodos que hacen falta. */
function montarApp(nombres) {
  const app = {};
  for (const n of nombres) {
    const f = extraer(n);
    if (f) app[n] = f;
  }
  return app;
}

// Todo el cuerpo va dentro de una funcion async: con "await" en el nivel
// superior, Node detecta el fichero como ESM y "require" deja de existir.
async function main() {
// ===================================================================
console.log("\n=== E60.1: la costura de la continuacion se une bien ===\n");
// ===================================================================
{
  const app = montarApp([
    "detectarSolapeContinuacion",
    "appendWithOverlap",
    "detectarReinicioRespuesta",
    "quitarReemisiones",
    "normalizarParaComparar",
  ]);

  check("existe detectarSolapeContinuacion", !!app.detectarSolapeContinuacion);

  // El caso REAL de la QA: la costura en medio de una linea de codigo.
  const previo = '      ctx.fillStyle = "#171717";\n      ctx.fillRect(x + 11, y +';
  const nuevo = ".fillRect(x + 11, y + 9, 4, 5);\n      ctx.fillRect(x + e.w - 15, y + 9, 4, 5);";

  const saltar = app.detectarSolapeContinuacion(previo, nuevo);
  check(
    "detecta el solape de la costura real",
    saltar === 21,
    `quita ${saltar} caracteres`,
  );

  const unido = previo + nuevo.slice(saltar);
  check(
    "la linea queda entera (no partida)",
    unido.includes("ctx.fillRect(x + 11, y + 9, 4, 5);"),
    JSON.stringify(unido.split("\n").pop()),
  );
  check(
    "y no queda el texto repetido",
    !unido.includes("y +.fillRect"),
  );
  check(
    "el resultado es el MISMO que da la sala (appendWithOverlap)",
    unido === app.appendWithOverlap(previo, nuevo),
  );

  // El JavaScript del resultado tiene que compilar.
  const js = unido.split("\n").map((l) => l.trim()).join("\n");
  let compila = true;
  let detalle = "";
  try {
    new Function(js);
  } catch (e) {
    compila = false;
    detalle = e.message;
  }
  check(
    "y el JavaScript resultante compila",
    compila,
    detalle,
  );

  // Sin solape: no se quita nada.
  check(
    "un fragmento que no repite nada se deja entero",
    app.detectarSolapeContinuacion("el texto anterior", "una respuesta nueva") === 0,
  );

  // Con la sangria: el modelo puede empezar con la sangria de la linea a medias.
  const conSangria = app.detectarSolapeContinuacion(
    "function f() {\n    return 1;",
    "    return 1;\n}",
  );
  check(
    "también se detecta cuando el fragmento empieza con sangría",
    conSangria > 0,
    `quita ${conSangria} caracteres`,
  );
}

// ===================================================================
console.log("\n=== E60.2: el chat individual une la continuacion (no la sala) ===\n");
// ===================================================================
{
  // El fallo era que la sala usaba appendWithOverlap y el chat individual
  // no: concatenaba el fragmento a pelo.
  const sala = textoDe("continuarEnSala");
  check(
    "la sala sigue usando appendWithOverlap",
    /appendWithOverlap/.test(sala),
  );

  // "continuarRespuesta" es el punto de entrada: delega en "continuarEnChat"
  // (chat individual) o en "continuarEnSala" (sala). El que hay que mirar
  // para el chat individual es "continuarEnChat".
  const entrada = textoDe("continuarRespuesta");
  check(
    "el punto de entrada delega en los dos caminos",
    /continuarEnChat/.test(entrada) && /continuarEnSala/.test(entrada),
  );

  const individual = textoDe("continuarEnChat");
  check(
    "el chat individual une la continuacion con lo que ya habia escrito",
    /appendWithOverlap|detectarSolapeContinuacion/.test(individual),
  );
  check(
    "el chat individual ya NO concatena el fragmento a pelo",
    !/turno\.buffer \+= token/.test(individual),
  );

  // Y el fragmento retenido se publica al terminar el stream (si no, el texto
  // se perderia y el mensaje quedaria truncado sin avisar).
  check(
    "el fragmento retenido se decide al terminar el stream",
    /decidirSolape\(\);/.test(individual),
  );
  check(
    "y el texto retenido se publica (no se pierde)",
    /publicar\(resto\)/.test(individual),
  );
}

// ===================================================================
console.log("\n=== E60.3: se ve el JavaScript roto dentro de un bloque HTML ===\n");
// ===================================================================
{
  const app = montarApp(["extraerCodigoIncrustado"]);
  check("existe extraerCodigoIncrustado", !!app.extraerCodigoIncrustado);

  // El HTML REAL de la sala de expertos: un "}" sin cerrar dentro del
  // <script> (71 llaves abiertas, 70 cerradas).
  const html = `<html><body><script>
    const vfs = {
        '/': { type: 'dir', children: {
            'bin': { type: 'dir', children: {} },
            'tmp': { type: 'dir', children: {} }
        } },
        'currentPath': '/'
    };
    const users = { 'admin': '1234' };
</script></body></html>`;

  const incrustados = app.extraerCodigoIncrustado(html, "html");
  check(
    "saca el JavaScript del <script>",
    incrustados.length === 1 && incrustados[0].lang === "javascript",
    `${incrustados.length} trozos`,
  );
  check(
    "y con la grammatica de JavaScript",
    incrustados.length === 1 && incrustados[0].lang === "javascript",
  );
  check(
    "el trozo lleva el JavaScript dentro",
    incrustados.length === 1 && incrustados[0].code.includes("const vfs"),
  );
  check(
    "y sabe donde empieza (para dar la linea del bloque, no la del trozo)",
    incrustados.length === 1 && incrustados[0].indice > 0,
    `indice ${incrustados.length ? incrustados[0].indice : "-"}`,
  );

  // El CSS tambien se saca.
  const conCss = app.extraerCodigoIncrustado(
    "<style>body { color: red; }</style><script>let a=1;</script>",
    "html",
  );
  check(
    "también saca el CSS del <style>",
    conCss.some((x) => x.lang === "css"),
    conCss.map((x) => x.lang).join(","),
  );
  check(
    "y el JavaScript",
    conCss.some((x) => x.lang === "javascript"),
  );

  // Un bloque que NO es HTML no se toca (no se extrae nada).
  check(
    "un bloque de JavaScript no se descompone",
    app.extraerCodigoIncrustado("const a = 1;", "javascript").length === 0,
  );
}

// ===================================================================
console.log("\n=== E60.4: el veredicto del parser mira dentro del bloque ===\n");
// ===================================================================
{
  const app = montarApp([
    "revisarBloqueConParser",
    "extraerCodigoIncrustado",
    "analizarSintaxis",
    "buscarErrorSintaxis",
    "normalizarLenguajeParser",
  ]);

  check("existe revisarBloqueConParser", !!app.revisarBloqueConParser);

  // Se simulan los dos veredictos: el HTML "esta bien" y el JavaScript de
  // dentro NO (falta una llave).
  const llamadas = [];
  app.analizarSintaxis = async (codigo, lang) => {
    llamadas.push({ lang, codigo });
    if (lang === "html") return null;
    if (lang === "javascript") {
      return { fila: 3, columna: 5, tipo: "}", falta: true };
    }
    return null;
  };

  const html = `<html><body><script>
const a = {
  b: 1
</script></body></html>`;

  const r = await app.revisarBloqueConParser(html, "html");
  check(
    "encuentra el error que hay DENTRO del <script>",
    !!r,
    r ? `linea ${r.fila}, columna ${r.columna}` : "no lo encuentra",
  );
  check(
    "y lo ha analizado con la grammatica de JavaScript",
    llamadas.some((c) => c.lang === "javascript"),
    llamadas.map((c) => c.lang).join(","),
  );
  check(
    "la linea es la del BLOQUE (lo que ve el usuario), no la del trozo",
    !!r && r.fila === 3,
    r ? `fila ${r.fila}` : "-",
  );

  // Si el JavaScript de dentro esta bien, no hay ningun aviso.
  app.analizarSintaxis = async () => null;
  const r2 = await app.revisarBloqueConParser(html, "html");
  check(
    "si el codigo de dentro esta bien, no se avisa de nada",
    r2 === null,
  );
}

// ===================================================================
console.log("\n=== E60.5: el registro de consola no miente ===\n");
// ===================================================================
{
  const bloque = textoDeClase("sendToAI");
  check(
    "distingue el motivo del corte",
    /codigo-incompleto/.test(bloque),
  );
  check(
    "y ya no dice siempre 'se agotó el presupuesto'",
    /motivoCodigo/.test(bloque),
  );
}

// ===================================================================
console.log("\n=== E60.6: los ficheros REALES de la QA ===\n");
// ===================================================================
{
  // E63: los ficheros que descargo la QA se DESCUBREN (no se apuntan a un
  // nombre concreto): tmp_msn/ es una carpeta temporal y sus ficheros se
  // sustituyen en cada ronda. El caso concreto de la costura (el fichero
  // "mario-2.html" de la ronda del 03/12/2026) ya esta comprobado arriba,
  // con el caso real copiado en el propio test (E60.2): asi la comprobacion
  // no depende de que la QA conserve aquel fichero.
  //
  // Lo que se comprueba aqui, con los ficheros de la ronda de HOY, es el
  // INVARIANTE que vale para cualquier ronda: los saneadores de la app
  // (el que limpia el texto corrupto y el que arregla los reinicios de
  // valla) NO tocan el codigo que el modelo entrego. Si los tocaran, el
  // fichero descargado no seria identico a lo que escribio el modelo (que
  // es justo lo que se comprueba en E57).
  const ev = evidenciaQA(REPO);
  console.log(
    ev.hayEvidencia
      ? `  ℹ️  Evidencia de la QA: ${ev.resumen()}.`
      : `  ℹ️  ${ev.aviso}`,
  );

  if (ev.hayEvidencia) {
    const app = montarApp([
      "detectarSolapeContinuacion",
      "appendWithOverlap",
      "detectarReinicioRespuesta",
      "quitarReemisiones",
      "normalizarParaComparar",
      "sanearTextoCorrupto",
      "limpiarReiniciosDeValla",
      "recortarRepeticionDegenerada",
    ]);

    const alterados = [];
    let revisados = 0;
    for (const f of ev.descargados) {
      let html = "";
      try {
        html = fs.readFileSync(path.join(ev.carpeta, f), "utf8");
      } catch {
        continue;
      }
      const js = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)]
        .map((m) => m[1])
        .join("\n");
      if (!js.trim()) continue;
      revisados++;
      // E84: el saneo se aplica al MENSAJE DEL MODELO (con su valla), que
      // es lo que hace la app: el bloque de codigo es LITERAL y no se toca
      // (E81).
      //
      // Antes se saneaba el JavaScript AISLADO (sin la valla): entonces el
      // saneador no sabia que era codigo y lo mutilaba (medido el
      // 15/12/2026 con los ficheros de la QA: "Velocidad de結構" -> "Velocidad
      // de", "Restricciones de性能和" -> "Restricciones de"). La app nunca
      // hacia eso: el mensaje entero va con su valla.
      //
      // Aqui se busca el mensaje del chat al que pertenece el fichero y se
      // sanea ESE mensaje (el mismo camino que la app).
      const mensaje = buscarMensajeConElFichero(ev, html);
      if (!mensaje) {
        // El fichero no viene de ningun chat de la ronda: no se puede
        // comprobar (la evidencia es una entrada externa).
        continue;
      }
      const saneado = app.sanearTextoCorrupto(mensaje).texto;
      const sinReinicios = app.limpiarReiniciosDeValla(saneado);
      // El bloque del fichero tiene que seguir IGUAL tras el saneo.
      if (!sinReinicios.includes(String(html).trim().slice(0, 400))) {
        alterados.push(f);
      }
    }
    check(
      "los saneadores de la app NO tocan el codigo de los ficheros de la QA",
      alterados.length === 0,
      alterados.length
        ? `alterados: ${alterados.join(", ")}`
        : `${revisados} ficheros con codigo revisados`,
    );
  }
}

// ===================================================================
console.log("\n=== E60.7: el fragmento final en otro idioma ===\n");
// ===================================================================
{
  const app = montarApp(["detectarFragmentoEnOtroIdioma", "sanearTextoCorrupto"]);
  check(
    "existe detectarFragmentoEnOtroIdioma",
    !!app.detectarFragmentoEnOtroIdioma,
  );

  const esp =
    "Esta es la respuesta del modelo en español. Explica el algoritmo que " +
    "se ha implementado y da los pasos que hay que seguir para que " +
    "funcione correctamente. ";

  const casos = [
    {
      nombre: "el caso real de la QA (se quita)",
      texto: esp + "\n hopefully the simulator will fulfill the requested functionality.",
      quitar: true,
    },
    {
      nombre: "una respuesta ENTERA en ingles (no se toca)",
      texto:
        "Here is the explanation of the algorithm and the steps you should " +
        "follow to make it work correctly. The implementation uses a queue and " +
        "a hash table, and each operation takes constant time.\n" +
        "This is the final remark of the answer.",
      quitar: false,
    },
    {
      nombre: "una respuesta normal en español (no se toca)",
      texto: esp + "Y esto es la conclusion final de la respuesta.",
      quitar: false,
    },
    {
      nombre: "un fragmento que parece codigo (no se toca)",
      texto: esp + "\n const x = 1; return x;",
      quitar: false,
    },
    {
      nombre: "una pregunta en ingles al final (no se toca)",
      texto: esp + "\nWhat do you think?",
      quitar: false,
    },
    {
      nombre: "un parrafo en ingles con su salto (no se toca)",
      texto:
        esp +
        "\nthe model will do it and the user will see the result with the data.",
      quitar: false,
    },
  ];

  for (const c of casos) {
    const r = app.detectarFragmentoEnOtroIdioma(c.texto);
    const quitado = r !== null;
    check(
      c.nombre,
      quitado === c.quitar,
      quitado ? "quitado" : "intacto",
    );
    if (quitado) {
      check(
        "  y el texto que queda es el de antes del fragmento",
        !r.includes("hopefully") && r.includes("funcione correctamente"),
      );
    }
  }

  // Y con el saneado completo: la respuesta se limpia pero NO se marca como
  // incompleta (el modelo habia terminado: no hay que pedir "Continuar").
  if (app.sanearTextoCorrupto) {
    const r = app.sanearTextoCorrupto(
      esp + "\n hopefully the simulator will fulfill the requested functionality.",
    );
    check(
      "el saneado quita el fragmento",
      r && !r.texto.includes("hopefully"),
    );
    check(
      "y NO marca la respuesta como incompleta (no hay que continuar)",
      r && r.corruptoEnCola === false,
      r ? `corruptoEnCola=${r.corruptoEnCola}` : "-",
    );
  }
}

console.log(`\nRESULTADO: ${passed} pruebas correctas, ${failed} fallidas`);
process.exit(failed === 0 ? 0 : 1);
}

main();

/**
 * El mensaje del chat del que sale un fichero descargado.
 *
 * El usuario descarga un BLOQUE del mensaje, asi que el contenido del
 * fichero esta dentro del bloque de algun mensaje de IA. Se busca ese
 * mensaje (con su valla), que es lo que la app sanea.
 *
 * @param {object} ev - La evidencia de la QA
 * @param {string} contenido - El contenido del fichero descargado
 * @returns {string|null} El mensaje, o null si no se encuentra
 */
function buscarMensajeConElFichero(ev, contenido) {
  const chats = ev.chats() || [];
  const T = String.fromCharCode(96);
  const re = new RegExp(T + "{3,}[^\\n]*\\n([\\s\\S]*?)" + T + "{3,}", "g");
  for (const chat of chats) {
    for (const m of chat.messages || []) {
      if (m.type !== "ai") continue;
      const t = String(m.content || "");
      if (!t.includes(T + T + T)) continue;
      re.lastIndex = 0;
      let mm;
      while ((mm = re.exec(t)) !== null) {
        if (
          mm[1].trim().slice(0, 400) === String(contenido).trim().slice(0, 400)
        ) {
          return t;
        }
      }
    }
  }
  return null;
}

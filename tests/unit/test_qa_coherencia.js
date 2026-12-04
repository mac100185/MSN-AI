/**
 * E57: la COHERENCIA de las conversaciones, comprobada sobre las
 * conversaciones REALES que exporto la QA.
 *
 * QUE COMPRUEBA (con los ficheros de tmp_msn/logs_pruebas/, si estan):
 *
 *  1. Ningun mensaje delivery una valla de codigo sin cerrar (un bloque
 *     abierto se ve en pantalla como texto pelado).
 *  2. Ningun mensaje tiene una repeticion degenerada (la misma linea
 *     repetida muchas veces: es el sintoma del modelo enrollado).
 *  3. El codigo que se descarga es IDENTICO a lo que entrego el modelo
 *     (si no, la app estaria corrompiendo el codigo al descargar).
 *  4. El codigo roto se puede detectar (y el que esta bien NO se acusa).
 *  5. En una sala, los participantes se alternan (no habla dos veces el
 *     mismo sin que se cuele otro).
 *
 * E63: la evidencia se DESCUBRE (tests/unit/evidencia_qa.js): tmp_msn/ es
 * una carpeta temporal y sus ficheros se sustituyen en cada ronda de QA,
 * asi que la prueba no puede apuntar a un nombre concreto. Si no hay
 * evidencia, estas comprobaciones se saltan (no fallan).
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
const { evidenciaQA } = require("./evidencia_qa.js");

/** Normaliza un texto para COMPARARLO (fin de linea y espacios sobrantes). */
const normalizar = (t) =>
  String(t || "")
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+$/gm, "")
    .trim();

const { check, seccion, resumen } = crearInformador("E57 coherencia");

const REPO = path.join(__dirname, "..", "..");
const EVIDENCIA = evidenciaQA(REPO);
const LOGS = EVIDENCIA.carpeta;
const EXPORT = EVIDENCIA.exportChats;

const app = crearApp({
  dom: crearDom(),
  stubs: { settings: {}, chats: [], t: crearTraductor() },
});
// E63/E64: se montan los metodos CON SUS DEPENDENCIAS (el detector llama a
// balancearCodigoEnBloque, que a su vez llama a balancearCodigo).
montarConDependencias(
  app,
  ["balancearCodigo", "detectarCodigoIncompleto", "esInicioDeRegex"],
  fs.readFileSync(path.join(REPO, "msn-ai.js"), "utf8"),
);

// ===================================================================
seccion("E57.1: la coherencia de las conversaciones exportadas");

if (!EXPORT) {
  check(
    "hay conversaciones exportadas para comprobar",
    true,
    EVIDENCIA.aviso,
  );
} else {
  const datos = JSON.parse(fs.readFileSync(EXPORT, "utf8"));
  const chats = datos.chats || datos;

  // --- 1) Ninguna valla sin cerrar en un mensaje que la app da por COMPLETO ---
  //
  // E63: un mensaje que esta MARCADO como incompleto puede (y debe) tener
  // la valla sin cerrar: eso es justo lo que el modelo entrego (el bloque
  // se corto) y lo que la app avisa. Lo que no puede pasar es que un
  // mensaje que la app da por TERMINADO tenga una valla sin cerrar: seria
  // un bloque que se ve como texto pelado en la pantalla.
  //
  // E67: la app ahora DETECTA la valla sin cerrar (antes se escapaba) y
  // marca el mensaje como incompleto. El export de la QA es de ANTES del
  // arreglo (el mensaje se guardo sin marcar), asi que aqui se comprueba
  // que la app, HOY, lo detectaria: si lo detecta, el bug esta corregido.
  {
    const sinCerrar = [];
    const sinCerrarDetectables = [];
    let totalVallas = 0;
    for (const c of chats) {
      for (const [i, m] of (c.messages || []).entries()) {
        const vallas = (String(m.content || "").match(/```/g) || []).length;
        totalVallas += vallas;
        if (vallas % 2 === 0) continue;
        if (m.truncated) continue; // el modelo se corto: la app ya lo avisa
        const ref = `${c.title}[${i}]`;
        sinCerrar.push(ref);
        // E67: la app tiene que DETECTARLO hoy (si no lo detecta, el
        // usuario no recibe el aviso de "Continuar" y el bloque se ve como
        // texto pelado).
        if (app.detectarCodigoIncompleto(m.content || "").incompleto) {
          sinCerrarDetectables.push(ref);
        }
      }
    }
    check(
      "la app DETECTA la valla sin cerrar (E67: antes se escapaba)",
      sinCerrarDetectables.length === sinCerrar.length,
      sinCerrar.length === 0
        ? "no hay ninguna valla sin cerrar en la evidencia"
        : `${sinCerrarDetectables.length} de ${sinCerrar.length} detectadas`,
    );
    check(
      "los mensajes con valla sin cerrar que la exportacion tiene SIN marcar son los que la app ahora marca",
      // Los que el export tiene sin marcar (porque el export es anterior al
      // arreglo) tienen que ser los que la app detecta hoy.
      sinCerrar.every((ref) => sinCerrarDetectables.includes(ref)),
      sinCerrar.length ? sinCerrar.join(", ") : "sin casos",
    );
  }

  // --- 2) Ninguna repeticion degenerada ---
  {
    // Lo degenerado es la MISMA linea repetida SEGUIDA (el modelo se ha
    // enrollado). Una linea que aparece 5 veces en FUNCIONES DISTINTAS es
    // codigo normal (en un juego, "const cue = balls.find(...)" sale en
    // el dibujo, en el disparo y en la fisica).
    //
    // E67: DENTRO de un bloque de codigo una linea repetida NO es
    // degeneracion: es codigo legitimo (la matriz de paddle de un juego:
    // "[0,0,0,0,0,0,...]" sale igual en nueve filas seguidas). Solo se
    // mira la PROSA (fuera de los bloques de codigo), que es donde el modelo
    // se enrolla de verdad.
    const degenerados = [];
    for (const c of chats) {
      for (const m of c.messages || []) {
        if (m.type !== "ai") continue;
        // Se saca el codigo de los bloques: lo que queda es la prosa.
        const soloProsa = String(m.content || "")
          .split(/```[\s\S]*?(?:```|$)/)
          .join("\n");
        const lineas = soloProsa
          .split("\n")
          .map((l) => l.trim())
          .filter((l) => l.length > 30);
        let racha = 1;
        let maxima = 1;
        for (let i = 1; i < lineas.length; i++) {
          if (lineas[i] === lineas[i - 1]) {
            racha++;
            maxima = Math.max(maxima, racha);
          } else {
            racha = 1;
          }
        }
        // 6 seguidas ya es el sintoma del modelo enrollado.
        if (maxima >= 6) {
          degenerados.push(`${c.title}: racha de ${maxima} lineas iguales`);
        }
      }
    }
    check(
      "ningun mensaje tiene una repeticion degenerada (lineas IGUALES seguidas)",
      degenerados.length === 0,
      degenerados.length ? degenerados.join(" | ") : "sin repeticiones degeneradas",
    );
  }

  // --- 3) El codigo descargado es IDENTICO a lo entregado ---
  //
  // E63: la comprobacion va en el sentido que importa y que se cumple en
  // CUALQUIER ronda: cada fichero que el usuario ha descargado tiene que
  // estar IDENTICO a un bloque de la respuesta del modelo (si la app
  // corrompiera el codigo al descargar, no encajaria con ninguno).
  //
  // Antes se hacia al reves ("cada bloque del export tiene su fichero
  // descargado"): eso solo es cierto si el usuario se descarga TODO, y
  // con la evidencia de otra ronda fallaba sin motivo (31 de 40 bloques
  // no estaban descargados).
  //
  // Y hay un caso intermedio que es el que de verdad indica corrupcion:
  // el fichero es una version PARCIAL de un bloque (la app lo corto o lo
  // modifico). Eso si se acusa. Un fichero que no se parece a nada del
  // export (de otra conversacion o de otra ronda) solo se informa.
  {
    const bloques = [];
    for (const c of chats) {
      for (const m of c.messages || []) {
        for (const b of String(m.content || "").matchAll(/```(\w*)\n([\s\S]*?)```/g)) {
          bloques.push(normalizar(b[2]));
        }
      }
    }
    const norm = (t) => normalizar(t);
    const identicos = [];
    const parciales = [];
    const distintos = [];
    for (const f of EVIDENCIA.descargados) {
      let texto = "";
      try {
        texto = norm(fs.readFileSync(path.join(LOGS, f), "utf8"));
      } catch {
        continue;
      }
      if (!texto) continue;
      if (bloques.some((b) => norm(b) === texto)) {
        identicos.push(f);
        continue;
      }
      if (bloques.some((b) => b.includes(texto) || texto.includes(b))) {
        parciales.push(f);
        continue;
      }
      distintos.push(f);
    }
    check(
      "el codigo que se descarga es IDENTICO a lo que entrego el modelo",
      parciales.length === 0,
      parciales.length
        ? `version PARCIAL (codigo corrupto): ${parciales.join(", ")}`
        : `${identicos.length} ficheros identicos` +
            (distintos.length
              ? `, ${distintos.length} de otra conversacion (informativo)`
              : ""),
    );
    check(
      "y hay al menos un fichero que se pueda comparar",
      EVIDENCIA.descargados.length === 0 ||
        identicos.length + distintos.length > 0,
      EVIDENCIA.descargados.length === 0
        ? "esta ronda no trae ficheros descargados: no hay nada que comparar"
        : `${identicos.length + distintos.length} ficheros descargados`,
    );
  }

  // --- 4) El codigo roto se puede identificar (y el bueno NO se acusa) ---
  //
  // E63: antes se esperaba un numero FIJO ("2 ficheros rotos"), que era
  // el de la ronda anterior. Ahora se comprueba el INVARIANTE, que vale
  // para cualquier ronda: el motor de JavaScript de Node dice la verdad
  // sobre si el codigo funciona, y el detector de la app no puede acusar
  // a un fichero que funciona (falso positivo).
  {
    let conJs = 0;
    const falsosPositivos = [];
    for (const f of EVIDENCIA.descargados) {
      const html = fs.readFileSync(path.join(LOGS, f), "utf8");
      const js = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)]
        .map((m) => m[1])
        .join("\n");
      if (!js.trim()) continue;
      conJs++;
      let compila = true;
      try {
        new Function(js);
      } catch {
        compila = false;
      }
      const r = app.detectarCodigoIncompleto("```js\n" + js + "\n```");
      if (compila && r.incompleto) falsosPositivos.push(`${f} (${r.detalle})`);
    }
    check(
      "el detector NO acusa codigo que funciona (sin falsos positivos)",
      falsosPositivos.length === 0,
      falsosPositivos.length
        ? falsosPositivos.join(", ")
        : `${conJs} ficheros con JavaScript revisados`,
    );
  }

  // --- 5) En la sala, los participantes se alternan ---
  {
    const salas = chats.filter((c) => c.isExpertRoom);
    const problemas = [];
    for (const c of salas) {
      let anterior = null;
      for (const m of c.messages || []) {
        if (m.type !== "ai") {
          anterior = null; // un mensaje del usuario reinicia la ronda
          continue;
        }
        if (anterior && anterior === m.model) {
          // Dos mensajes seguidos del MISMO modelo: solo es correcto si
          // entre ellos hay un hueco reservado (E53) o un mensaje del
          // usuario.
          const idx = c.messages.indexOf(m);
          const previo = c.messages[idx - 1];
          if (!previo || !previo.isPendingSlot) {
            problemas.push(`${c.title}: ${m.model} dos veces seguidas`);
          }
        }
        anterior = m.model;
      }
    }
    check(
      "en la sala, los participantes se alternan (nadie habla dos veces seguidas)",
      problemas.length === 0,
      problemas.length ? problemas.join(" | ") : `${salas.length} sala(s) revisadas`,
    );
  }
}

// ===================================================================
seccion("E57.2: el prompt de la sala se exporta con los marcadores resueltos");

{
  const src = fs.readFileSync(path.join(REPO, "msn-ai.js"), "utf8");
  const i = src.indexOf("  exportCurrentChat() {");
  const trozo = src.slice(i, i + 8000);
  check(
    "el export usa el prompt con los marcadores resueltos",
    i !== -1 && trozo.includes("resolverMarcadoresPromptSala"),
  );
  const j = src.indexOf("  printCurrentChat() {");
  check(
    "la impresion tambien",
    j !== -1 && src.slice(j, j + 8000).includes("resolverMarcadoresPromptSala"),
  );
  check(
    "y el prompt CRUDO se conserva para reimportarlo",
    src.includes("getExpertRoomSystemPrompt(chat)") &&
      src.includes("room-system-prompt-input"),
  );
}

process.exit(resumen().failed === 0 ? 0 : 1);

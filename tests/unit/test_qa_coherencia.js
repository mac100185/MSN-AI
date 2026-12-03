/**
 * E57: la COHERENCIA de las conversaciones, comprobada sobre las
 * conversaciones REALES que.exporto la QA.
 *
 * Que comprueba (con los ficheros de tmp_msn/logs_pruebas/, si estan):
 *
 *  1. Ningun mensaje delivery una valla de codigo sin cerrar (un bloque
 *     abierto se ve en pantalla como texto pelado).
 *  2. Ningun mensaje tiene una repeticion degenerada (la misma linea
 *     repetida muchas veces: es el sintoma del modelo enrollado).
 *  3. El codigo que se descarga es IDENTICO a lo que entrego el modelo
 *     (si no, la app estaria corrompiendo el codigo al descargar).
 *  4. El codigo entregado que "no funciona" se puede detectar (llaves
 *     descuadradas): el problema es del modelo, no de la app.
 *  5. En una sala, los participantes se alternan (no habla dos veces el
 *     mismo sin que se cuele otro).
 *
 * Sin los ficheros de la QA, estas comprobaciones se saltan (no fallan).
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

const { check, seccion, resumen } = crearInformador("E57 coherencia");

const REPO = path.join(__dirname, "..", "..");
const LOGS = path.join(REPO, "tmp_msn", "logs_pruebas");
const EXPORT = path.join(LOGS, "msn-ai-chats-2026-12-02.json");

const app = crearApp({
  dom: crearDom(),
  stubs: { settings: {}, chats: [], t: crearTraductor() },
});
for (const m of ["balancearCodigo", "detectarCodigoIncompleto", "esInicioDeRegex"]) {
  montar(app, m);
}

// ===================================================================
seccion("E57.1: la coherencia de las conversaciones exportadas");

if (!fs.existsSync(EXPORT)) {
  check(
    "hay conversaciones exportadas para comprobar",
    true,
    "no hay export de la QA: se omite (no falla)",
  );
} else {
  const datos = JSON.parse(fs.readFileSync(EXPORT, "utf8"));
  const chats = datos.chats || datos;

  // --- 1) Ninguna valla sin cerrar ---
  {
    const sinCerrar = [];
    let totalVallas = 0;
    for (const c of chats) {
      for (const m of c.messages || []) {
        const vallas = (String(m.content || "").match(/```/g) || []).length;
        totalVallas += vallas;
        if (vallas % 2 === 1) {
          sinCerrar.push(`${c.title}[${(c.messages || []).indexOf(m)}]`);
        }
      }
    }
    check(
      "ningun mensaje entrega una valla de codigo sin cerrar",
      sinCerrar.length === 0,
      sinCerrar.length
        ? sinCerrar.join(", ")
        : `${totalVallas / 2} bloques de codigo revisados`,
    );
  }

  // --- 2) Ninguna repeticion degenerada ---
  {
    // Lo degenerado es la MISMA linea repetida SEGUIDA (el modelo se ha
    // enrollado). Una linea que aparece 5 veces en FUNCIONES DISTINTAS es
    // codigo normal (en un juego, "const cue = balls.find(...)" sale en
    // el dibujo, en el disparo y en la fisica).
    const degenerados = [];
    for (const c of chats) {
      for (const m of c.messages || []) {
        if (m.type !== "ai") continue;
        const lineas = String(m.content || "")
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
  {
    const descargados = fs
      .readdirSync(LOGS)
      .filter((f) => f.endsWith(".html"));
    let comparados = 0;
    const distintos = [];
    for (const c of chats) {
      for (const m of c.messages || []) {
        if (m.type !== "ai") continue;
        const bloques = [
          ...String(m.content || "").matchAll(/```(\w*)\n([\s\S]*?)```/g),
        ];
        for (const b of bloques) {
          const codigo = b[2].replace(/\r\n/g, "\n").trim();
          if (codigo.length < 200) continue;
          // Se busca un fichero descargado que sea IDENTICO.
          const igual = descargados.some((f) => {
            const t = fs
              .readFileSync(path.join(LOGS, f), "utf8")
              .replace(/\r\n/g, "\n")
              .trim();
            return t === codigo;
          });
          comparados++;
          if (!igual) distintos.push(`${c.title} (${codigo.length} chars)`);
        }
      }
    }
    check(
      "el codigo que se descarga es IDENTICO a lo que entrego el modelo",
      distintos.length === 0,
      distintos.length
        ? `${distintos.length} bloques sin fichero que coincida: ${distintos.join(", ")}`
        : `${comparados} bloques comparados`,
    );
  }

  // --- 4) El codigo roto se puede identificar ---
  {
    const descargados = fs
      .readdirSync(LOGS)
      .filter((f) => f.endsWith(".html"));
    let rotos = 0;
    let conJs = 0;
    for (const f of descargados) {
      const html = fs.readFileSync(path.join(LOGS, f), "utf8");
      const js = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)]
        .map((m) => m[1])
        .join("\n");
      if (!js.trim()) continue;
      conJs++;
      if (app.detectarCodigoIncompleto("```js\n" + js + "\n```").incompleto) {
        rotos++;
      }
    }
    check(
      "el codigo roto de los ficheros de la QA se puede identificar",
      rotos === 2,
      `${rotos} de ${conJs} ficheros con el codigo roto (detectados)`,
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

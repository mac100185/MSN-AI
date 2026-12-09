/**
 * E72: el COMENTARIO DE BLOQUE que el modelo deja abierto.
 *
 * QUE COMPRUEBA Y POR QUE:
 *
 *   El 09/12/2026 la QA reporto (con modelos SOLO en la nube):
 *
 *     - "En las salas individuales, se tuvo que solicitar a un LLM que
 *       continuara entregando su respuesta en varias oportunidades seguidas,
 *       al final terminó de entregar su propuesta de código el cual NO
 *       funciono".
 *
 *   La causa (reconstruida con los registros): el modelo entrega un
 *   fichero JavaScript cuyo comentario de bloque queda ABIERTO:
 *
 *       <script>
 *       "use strict";
 *       /* =====...
 *          COMANDOS (1988, Pyro Studios) - Remake web
 *          ======== *
 *
 *       (y aqui abrio otro comentario)
 *
 *   Eso hace tres cosas malas:
 *
 *     1. El HISTORIAL queda mal formado: el mensaje del usuario (el que
 *        la app escribe al pulsar "Continuar") queda DENTRO del comentario
 *        del modelo.
 *     2. El modelo REESCRIBE el fichero entero en vez de continuarlo, y
 *        vuelve a terminar con el comentario abierto: el boton "Continuar"
 *        reaparece y el usuario lo pulsa N veces.
 *     3. El fichero que descarga el usuario no compila.
 *
 *   Aqui se comprueba el detector y el cierre automatico.
 */
"use strict";

const fs = require("fs");
const path = require("path");

const {
  crearApp,
  crearDom,
  crearTraductor,
  extraerMetodo,
  montarConDependencias,
} = require("./qa_helpers.js");

const REPO = path.join(__dirname, "..", "..");

let pasadas = 0;
let fallidas = 0;
const detalle = [];

function check(nombre, cond, info = "") {
  if (cond) {
    pasadas++;
    console.log(`  ✅ ${nombre}${info ? " — " + info : ""}`);
  } else {
    fallidas++;
    detalle.push(`${nombre}${info ? " — " + info : ""}`);
    console.log(`  ❌ ${nombre}${info ? " — " + info : ""}`);
  }
}

console.log("=== E72: el comentario de bloque abierto ===\n");

// Se montan los metodos REALES de la app (nunca se copia el codigo a
// mano: ver tests/unit/extraer_metodo.js).
const app = crearApp({
  dom: crearDom(),
  stubs: { settings: {}, chats: [], t: crearTraductor() },
});
const montados = montarConDependencias(app, [
  "detectarComentarioAbierto",
  "cerrarComentarioAbiertoEnTexto",
]);
check(
  "los metodos se han montado",
  montados.length >= 2,
  montados.join(", "),
);

console.log("--- 1) el detector ---");

check(
  "un comentario de bloque abierto se detecta",
  app.detectarComentarioAbierto("const a = 1;\n/* un comentario\n") === true,
);
check(
  "un comentario de bloque cerrado NO se detecta",
  app.detectarComentarioAbierto("const a = 1;\n/* cerrado */\n") === false,
);
check(
  "sin comentarios no hay nada abierto",
  app.detectarComentarioAbierto("const a = 1;\n") === false,
);
check(
  "un comentario de UNA LINEA se cierra solo (no cuenta)",
  app.detectarComentarioAbierto("// una linea\nconst a = 1;\n") === false,
);
check(
  "una apertura dentro de una CADENA no cuenta",
  app.detectarComentarioAbierto('const s = "/* no es un comentario";\n') ===
    false,
);
check(
  "una apertura dentro de una cadena con escapes no cuenta",
  app.detectarComentarioAbierto('const s = "a\\"/* no";\n') === false,
);
check(
  "una cadena con una barra invertida antes del cierre no lo cierra",
  app.detectarComentarioAbierto('const s = "a\\\\"; /* abierto\n') === true,
);
check(
  "el comentario abierto en medio y cerrado despues NO se detecta",
  app.detectarComentarioAbierto("/* a */\nconst b = 2;\n") === false,
);
check(
  "texto vacio no falla",
  app.detectarComentarioAbierto("") === false,
);
check(
  "una VALLA DE MARKDOWN abierta (3 backticks) no rompe el analisis",
  app.detectarComentarioAbierto(
    "Aqui va el codigo:\n\n```html\nconst a = 1;\n/* abierto\n",
  ) === true,
  "el caso real de la QA",
);
check(
  "una valla de markdown ABIERTA y sin comentario NO hay nada abierto",
  app.detectarComentarioAbierto("Aqui va el codigo:\n\n```html\nconst a = 1;\n") ===
    false,
);

console.log("\n--- 2) el cierre automatico ---");

const SIN_CERRAR = [
  "<script>",
  '"use strict";',
  "/* ==============================================================",
  "   COMANDOS (1988, Pyro Studios) - Remake web",
  "   ============================================================== */",
  "",
  "/*",
].join("\n");

const cerrado = app.cerrarComentarioAbiertoEnTexto(SIN_CERRAR);

check(
  "el comentario abierto se cierra",
  app.detectarComentarioAbierto(cerrado) === false,
  JSON.stringify(cerrado.slice(-14)),
);
check(
  "el cierre se anade al final",
  cerrado.trimEnd().endsWith("*/"),
  JSON.stringify(cerrado.slice(-14)),
);
check(
  "el texto original se conserva",
  cerrado.startsWith("<script>") && cerrado.includes("COMANDOS"),
);
check(
  "un texto SIN comentario abierto no se toca",
  app.cerrarComentarioAbiertoEnTexto("const a = 1;\n") === "const a = 1;\n",
);
check(
  "el cierre es idempotente",
  app.cerrarComentarioAbiertoEnTexto(cerrado) === cerrado,
);

console.log("\n--- 3) el caso REAL de la QA ---");
check(
  "el mensaje real de la QA se detecta como comentario abierto",
  app.detectarComentarioAbierto(SIN_CERRAR) === true,
);

console.log("\n--- 4) la app lo usa ---");
const fuente = fs.readFileSync(path.join(REPO, "msn-ai.js"), "utf8");
check(
  "el cierre se aplica al texto que se guarda",
  fuente.includes("cerrarComentarioAbiertoEnTexto(sinReinicios)"),
);
check(
  "el prefill avisa de que habia un comentario abierto",
  fuente.includes("comentarioAbierto"),
);
check(
  "la instruccion al modelo lo dice",
  fuente.includes("chat.continue_instruction_open_comment"),
);
check(
  "la clave de traduccion existe en los 22 idiomas",
  fs
    .readdirSync(path.join(REPO, "lang"))
    .filter((f) => f.endsWith(".json") && f !== "index.json")
    .every((f) => {
      const datos = JSON.parse(
        fs.readFileSync(path.join(REPO, "lang", f), "utf8"),
      );
      return (
        datos.chat &&
        typeof datos.chat.continue_instruction_open_comment === "string" &&
        datos.chat.continue_instruction_open_comment.length > 10
      );
    }),
);

console.log("\n--- 5) el chat Y la sala (los dos caminos) ---");
// E72: el criterio "el bloque abierto solo significa 'el modelo se corto
// dentro' si el corte fue por el presupuesto" tiene que estar en LOS
// DOS caminos (el chat individual y la sala de expertos): si solo
// estuviera en uno, la sala seguiria dando las iteraciones que reporto
// la QA.
const caminos = ["continuarEnChat", "continuarEnSala"];
for (const camino of caminos) {
  const m = extraerMetodo(camino, fuente);
  check(
    `el metodo ${camino} existe`,
    !!m,
  );
  if (!m) continue;
  check(
    `${camino}: pide la correccion cuando el corte NO fue por el presupuesto`,
    /\(!info\.abierto \|\| !porPresupuesto\)/.test(m.cuerpo),
  );
  check(
    `${camino}: el limite de dos intentos sigue puesto`,
    /intentos < 2/.test(m.cuerpo),
  );
}

// El parser no puede retirar el aviso de "la valla no cierra".
check(
  "el parser no retira el aviso de la valla sin cerrar",
  /vallaSinCerrar/.test(fuente) &&
    /!mensaje\.truncatedCodigo\?\.vallaSinCerrar/.test(fuente),
);

console.log("\n" + "=".repeat(60));
if (fallidas) {
  console.log(`❌ ${fallidas} comprobaciones fallidas:`);
  for (const d of detalle) console.log(`   - ${d}`);
  process.exit(1);
}
console.log(`✅ ${pasadas} comprobaciones OK`);
process.exit(0);

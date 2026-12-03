/**
 * E58: la continuacion automatica de la respuesta cortada.
 *
 * Lo que reporto la QA el 03/12/2026: "En las salas individuales, se tuvo
 * que solicitar a un llm que continue entregando su respuesta en varias
 * oportunidades seguidas".
 *
 * El motivo, en los registros (el HAR de esa ronda):
 *
 *   - El modelo entrega un fichero de 37 000 caracteres y se queda sin
 *     presupuesto a mitad (done_reason "length").
 *   - La app aprende (el techo se triplica en la nube: 8 000 -> 24 000 ->
 *     72 000 tokens) pero cada corte costaba una pulsacion de "Continuar".
 *
 * Con la continuacion automatica, el usuario no pulsa nada: la app sigue
 * sola mientras el modelo siga avanzando.
 *
 * Ejecutar con: node tests/unit/test_qa_auto_continuar_e58.js
 */
const {
  crearInformador,
  crearApp,
  crearDom,
  crearTraductor,
  montar,
} = require("./qa_helpers.js");

const { check, seccion, resumen } = crearInformador("E58 auto-continuar");

const app = crearApp({
  dom: crearDom(),
  stubs: { settings: {}, chats: [], t: crearTraductor() },
});
montar(app, "autoContinuarSiProcede");
// El reparto nube/local lo hace el limitador (una clase que no existe en
// el doble de pruebas): aqui se decide con el mismo criterio (el sufijo
// ":cloud" / "-cloud").
app.isCloudModel = (m) => /:cloud$|-cloud$/.test(String(m || ""));

// ===================================================================
async function comprobar() {
  seccion("E58.AC.1: solo continua cuando toca");

  {
    const chat = { id: "c1", model: "gemma4:31b-cloud", messages: [] };
    const mensaje = { type: "ai", content: "texto", truncated: true, truncatedReason: "length" };
    chat.messages.push(mensaje);
    let llamadas = 0;
    app.continuarRespuesta = async () => {
      llamadas++;
    };

    const r = await app.autoContinuarSiProcede(chat, mensaje);
    check("una respuesta cortada por el presupuesto se continua sola", r === true);
    check("y se llama a la continuacion", llamadas === 1);
}

{
  // Si el corte NO fue por el presupuesto, continuar no arregla nada.
  const chat = { id: "c2", model: "gemma4:31b-cloud", messages: [] };
  const mensaje = {
    type: "ai",
    content: "texto",
    truncated: true,
    truncatedReason: "codigo-incompleto",
  };
  chat.messages.push(mensaje);
  let llamadas = 0;
  app.continuarRespuesta = async () => {
    llamadas++;
  };
  const r = await app.autoContinuarSiProcede(chat, mensaje);
  check(
    "una respuesta con el codigo roto NO se continua sola (no arregla nada)",
    r === false && llamadas === 0,
  );
}

{
  // En un modelo LOCAL la continuacion puede tardar minutos: decide el
  // usuario (el boton sigue ahi).
  const chat = { id: "c3", model: "qwen3.5:4b", messages: [] };
  const mensaje = { type: "ai", content: "texto", truncated: true, truncatedReason: "length" };
  chat.messages.push(mensaje);
  let llamadas = 0;
  app.continuarRespuesta = async () => {
    llamadas++;
  };
  const r = await app.autoContinuarSiProcede(chat, mensaje);
  check(
    "un modelo LOCAL no se continua solo (decide el usuario)",
    r === false && llamadas === 0,
  );
}

// ===================================================================
seccion("E58.AC.2: como mucho 3 veces, y solo si el modelo avanza");

{
  const chat = { id: "c4", model: "gemma4:31b-cloud", messages: [] };
  const mensaje = { type: "ai", content: "texto", truncated: true, truncatedReason: "length" };
  chat.messages.push(mensaje);
  let llamadas = 0;
  app.continuarRespuesta = async () => {
    llamadas++;
    // Cada continuacion anade 2000 caracteres (el modelo avanza).
    mensaje.content = mensaje.content + "x".repeat(2000);
  };

  const r1 = await app.autoContinuarSiProcede(chat, mensaje);
  const r2 = await app.autoContinuarSiProcede(chat, mensaje);
  const r3 = await app.autoContinuarSiProcede(chat, mensaje);
  const r4 = await app.autoContinuarSiProcede(chat, mensaje);
  check("se continues hasta 3 veces", r1 && r2 && r3);
  check("y a la cuarta no", r4 === false);
  check("en total, 3 continuaciones automaticas", llamadas === 3, `${llamadas}`);
}

{
  // Si el modelo NO avanza (la continuacion no trae texto), se para: el
  // boton "Continuar" queda para que decida el usuario.
  const chat = { id: "c5", model: "gemma4:31b-cloud", messages: [] };
  const mensaje = { type: "ai", content: "texto", truncated: true, truncatedReason: "length" };
  chat.messages.push(mensaje);
  let llamadas = 0;
  app.continuarRespuesta = async () => {
    llamadas++;
    // No anade nada: el modelo no esta escribiendo.
  };

  await app.autoContinuarSiProcede(chat, mensaje);
  const r2 = await app.autoContinuarSiProcede(chat, mensaje);
  check(
    "si el modelo no avanza, no se sigue automaticamente",
    r2 === false,
  );
  check("y el boton queda disponible para el usuario", llamadas === 1, `${llamadas}`);
}

// ===================================================================
seccion("E58.AC.3: el codigo lo tiene que llamar el chat individual");

{
  const fs = require("fs");
  const path = require("path");
  const src = fs.readFileSync(
    path.join(__dirname, "..", "..", "msn-ai.js"),
    "utf8",
  );
  check(
    "el chat individual la llama al terminar el turno",
    /await this\.autoContinuarSiProcede\(chat, aiMessage\)/.test(src),
  );
  check(
    "y la continuacion tambien (para que encadene)",
    /await this\.autoContinuarSiProcede\(chat, mensaje\)/.test(src),
  );
  check(
    "el tope de 3 continuaciones automaticas",
    /veces >= 3/.test(src),
  );
}

}

comprobar()
  .then(() => {
    process.exit(resumen().failed === 0 ? 0 : 1);
  })
  .catch((e) => {
    console.error("  ❌ la prueba ha fallado:", e);
    process.exit(1);
  });

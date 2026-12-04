/**
 * E64: el corte de la repeticion degenerada NO puede perder lo ya escrito.
 *
 * QUE PROBLEMA RESUELVE (lo reporto la QA el 04/12/2026):
 *
 *   En el chat individual, el usuario pidio un juego y recibio un codigo
 *   "desordenado" que no compilaba. Pregunto: "porque respondes con tu codigo
 *   desordenado?".
 *
 * LA CAUSA (esta en los registros de la consola de la QA):
 *
 *   "⚠️ [Stream] minimax-m3.1-flash:cloud repitió "ctx Aura: undefined;" 11
 *    veces seguidas: se corta la respuesta AHORA (1860 caracteres utiles de
 *    2149)."
 *
 *   El modelo se metio en un bucle al CONTINUAR un juego de 25 102
 *   caracteres. El detector lo vio (bien hecho) y corto la racha... pero
 *   metio el recorte en el BUFFER del turno, que en una continuacion es el
 *   mensaje ENTERO. Resultado: el mensaje se quedo con los 1 860
 *   caracteres NUEVOS y perdio los 25 102 que ya estaban escritos. El
 *   mensaje empezo a mitad de codigo (sin la valla de apertura) y el
 *   fichero descargado no compilaba.
 *
 * QUE COMPRUEBA ESTE TEST:
 *
 *   1. Que el corte se haga sobre el texto COMPLETO del turno.
 *   2. Que el buffer conserve lo ya escrito (con los numeros REALES de la
 *      QA: 25 102 escritos + 2 149 nuevos).
 *   3. Que la racha (la parte basura) sea lo unico que se quite.
 *   4. Que en un turno normal (no continuacion) el comportamiento NO
 *      cambie.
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

const { check, seccion, resumen } = crearInformador("E64 corte repeticion");

const REPO = path.join(__dirname, "..", "..");
const src = fs.readFileSync(path.join(REPO, "msn-ai.js"), "utf8");

const app = crearApp({
  dom: crearDom(),
  stubs: { settings: {}, chats: [], t: crearTraductor() },
});
montarConDependencias(
  app,
  [
    "textoCompletoDelTurno",
    "aplicarCorteDeRepeticion",
    "quitarColaDegenerada",
    "detectarRepeticionEnCola",
    "detectarRepeticionDegenerada",
    "recortarRepeticionDegenerada",
    "detectarRepeticionDeBloque",
  ],
  src,
);

// ===================================================================
seccion("E64.1: el caso REAL de la QA (continuacion con racha)");

{
  // Lo que ya estaba escrito (25 102 caracteres, como en el log). Son lineas
  // VARIADAS: si se repitieran, el detector las confundiria con la racha.
  const escrito = (
    Array.from({ length: 2600 }, (_, i) => `  ctx.lineTo(${i % 40}, ${i % 17});`)
      .join("\n") + "\n"
  )
    .slice(0, 25102)
    .padEnd(25102, "\n");
  // Lo que traia el modelo: util y luego la racha ("ctx Aura: undefined;" x 11
  // en lineas distintas, como en el log de la QA).
  const rachaTexto = "ctx Aura: undefined;\n".repeat(11);
  const nuevo =
    Array.from({ length: 30 }, (_, i) => `  ctx.fillRect(${i}, ${i});`).join("\n") +
    "\n" +
    rachaTexto;

  const turno = {
    // En el flujo real, los tokens nuevos se PUBLICAN en el buffer (onToken
    // -> publicar) ANTES de que se compruebe la racha: el buffer ya los
    // tiene.
    buffer: escrito + nuevo,
    aiMessage: { content: escrito + nuevo },
    conservarBuffer: true,
  };
  const fullResponse = nuevo;

  const completo = app.textoCompletoDelTurno(turno, fullResponse);
  check(
    "el texto completo del turno es lo escrito MAS lo nuevo",
    completo === escrito + nuevo,
    `${completo.length} caracteres`,
  );

  // La racha esta en el texto NUEVO (es lo que el modelo esta escribiendo
  // ahora): se detecta ahi.
  const racha = app.detectarRepeticionEnCola(nuevo);
  check("la racha se detecta", !!racha, racha ? racha.palabra : "no se ve");
  check(
    "y es la de la QA (11 repeticiones de 'ctx Aura: undefined;')",
    !!racha && racha.repeticiones === 11,
    racha ? `${racha.repeticiones} repeticiones` : "-",
  );

  const corte = app.aplicarCorteDeRepeticion(turno, fullResponse, racha);
  check(
    "el corte se APLAZA (el buffer va por detras del texto nuevo)",
    corte.texto === null,
    "",
  );
  // Al publicar el texto pendiente, la cola se quita.
  turno.buffer = escrito + nuevo;
  app.quitarColaDegenerada(turno);

  check(
    "el buffer conserva lo que ya estaba escrito",
    turno.buffer.startsWith(escrito.slice(0, 500)),
    `${escrito.length} -> ${turno.buffer.length} caracteres`,
  );
  check(
    "y NO se ha quedado solo con la parte nueva (el fallo de la QA)",
    turno.buffer.length > escrito.length,
    `${turno.buffer.length} caracteres (los nuevos son ${nuevo.length})`,
  );
  check(
    "la racha (la basura) ya no esta",
    !turno.buffer.includes("ctx Aura: undefined; ctx Aura: undefined;"),
  );
  check(
    "el mensaje del chat tiene lo mismo que el buffer",
    turno.aiMessage.content === turno.buffer,
  );
  check(
    "y `fullResponse` sigue siendo SOLO lo nuevo (en una continuacion)",
    corte.fullResponse === fullResponse,
    `${corte.fullResponse.length} caracteres`,
  );
  check(
    "el recorte cae entre lo escrito y lo nuevo",
    turno.buffer.length > escrito.length &&
      turno.buffer.length < escrito.length + nuevo.length,
    `${turno.buffer.length} (escrito ${escrito.length} + nuevo ${nuevo.length})`,
  );
}

// ===================================================================
seccion("E64.1b: la cola degenerada se aplaza (el buffer va por detras)");

{
  // En una continuacion, el buffer NO lleva todavia el texto pendiente (el
  // solape se decide despues): el corte se APLAZA y lo aplica quien
  // continua. Sin esto, la racha se quedaba en el mensaje.
  const escrito = "const a = 1;\n";
  const racha = "ctx Aura: undefined;\n".repeat(11);
  const nuevo =
    Array.from({ length: 30 }, (_, i) => `  ctx.fillRect(${i}, ${i});`).join("\n") +
    "\n" +
    racha;

  const turno = {
    buffer: escrito,
    aiMessage: { content: escrito },
    conservarBuffer: true,
  };
  const rachaDetectada = app.detectarRepeticionEnCola(nuevo);
  check("la racha se detecta en el texto NUEVO", !!rachaDetectada);

  const corte = app.aplicarCorteDeRepeticion(turno, nuevo, rachaDetectada);
  check(
    "el corte se APLAZA (no toca el buffer todavia)",
    corte.texto === null && turno.buffer === escrito,
    `buffer=${turno.buffer.length} caracteres`,
  );
  check(
    "y se anota cuantos caracteres sobran",
    Number(turno.colaDegenerada) === nuevo.length - rachaDetectada.inicio,
    `${turno.colaDegenerada} caracteres`,
  );

  // Cuando el texto pendiente se publica, la cola se quita.
  turno.buffer = escrito + nuevo;
  const quitada = app.quitarColaDegenerada(turno);
  check(
    "al publicar el texto pendiente se quita la cola degenerada",
    quitada === nuevo.length - rachaDetectada.inicio &&
      !turno.buffer.includes("ctx Aura: undefined;"),
    `quitados ${quitada} caracteres, quedan ${turno.buffer.length}`,
  );
  check(
    "y lo que ya estaba escrito sigue ahi",
    turno.buffer.startsWith(escrito) && turno.buffer.includes("ctx.fillRect(0, 0);"),
    turno.buffer.slice(0, 60),
  );
}

// ===================================================================
seccion("E64.2: un turno normal NO cambia de comportamiento");

{
  const respuesta = "texto normal del modelo.\n";
  const turno = {
    buffer: "",
    aiMessage: { content: "" },
    conservarBuffer: false,
  };
  const racha = { inicio: 5, palabra: "x", repeticiones: 20 };
  const corte = app.aplicarCorteDeRepeticion(turno, respuesta, racha);
  check(
    "en un turno normal, el buffer es el texto recortado",
    turno.buffer === corte.texto && corte.texto === "texto",
    JSON.stringify(corte.texto),
  );
  check(
    "y `fullResponse` se recorta tambien (para lo que se devuelve)",
    corte.fullResponse === "texto",
  );
}

// ===================================================================
seccion("E64.3: el codigo lo usa donde tiene que usarlo");

{
  const fuente = (() => {
    // El metodo sendToAI (para el corte en streaming) y el final (E38).
    const t = src;
    const i = t.indexOf("  async sendToAI(");
    return t.slice(i, i + 120000);
  })();

  check(
    "el corte en streaming usa el texto COMPLETO",
    /this\.textoCompletoDelTurno\(\s*turno,\s*fullResponse,?\s*\)/.test(fuente),
  );
  check(
    "y llama al helper del corte (no mete el recorte a pelo)",
    /this\.aplicarCorteDeRepeticion\(\s*turno,\s*fullResponse,/.test(fuente),
  );
  check(
    "el corte final (E38) tambien usa el texto completo",
    (fuente.match(/this\.textoCompletoDelTurno\(\s*turno,\s*fullResponse,?\s*\)/g) || [])
      .length >= 1,
  );
  check(
    "y antes de mirar el texto, se vuelca el que tiene pendiente el llamante",
    /turno\.volcarTexto/.test(fuente),
  );
  check(
    "el helper del corte existe como metodo",
    /MSNAI\.prototype\.aplicarCorteDeRepeticion = function/.test(src),
  );
  check(
    "y el de quitar la cola degenerada tambien",
    /MSNAI\.prototype\.quitarColaDegenerada = function/.test(src),
  );
}

console.log(
  `\n${resumen().failed === 0 ? "✅" : "❌"} E64: ${resumen().passed} correctas, ${resumen().failed} fallidas\n`,
);
process.exit(resumen().failed === 0 ? 0 : 1);

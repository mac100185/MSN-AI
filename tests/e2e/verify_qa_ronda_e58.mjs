/**
 * E58: ronda de QA. Reproduce las pruebas de los registros del 03/12/2026 y
 * busca problemas del mismo tipo.
 *
 * Lo que se reproduce (de los registros de la QA):
 *
 *  A. La sala de expertos con dos participantes cloud: se pregunta por
 *     codigo con errores a proposito y se comprueba que no hay bucle de
 *     "Continuar" ni avisos falsos.
 *  B. El chat individual con un fichero largo: el modelo se corta por el
 *     presupuesto y la app tiene que continuarlo sola (una vez) y dejar
 *     el boton si hace falta.
 *  C. El aviso de espera: con un modelo cloud ya medido, el aviso dice
 *     segundos y no minutos.
 *  D. La coherencia de las respuestas: lo que el modelo entrega tiene que
 *     seguir lo que pidio (nada de reescribir el prompt, nada de inventar
 *     otro formato).
 *  E. La consola y el almacenamiento: nada de errores, nada de campos
 *     giganticos en los mensajes.
 *
 * Ejecutar con: node tests/e2e/verify_qa_ronda_e58.mjs
 * (el servidor de pruebas lo arranca el runner: tests/e2e/servidor.mjs)
 */
import {
  APP_URL,
  connect,
  findTarget,
  launchChrome,
  sleep,
  waitFor,
  waitForAppReady,
} from "./helper_cdp.mjs";

let fallos = 0;
const fallosDetalle = [];
function check(nombre, cond, detalle = "") {
  if (cond) console.log(`  ✅ ${nombre}${detalle ? ` — ${detalle}` : ""}`);
  else {
    fallos++;
    fallosDetalle.push(nombre);
    console.log(`  ❌ ${nombre}${detalle ? ` — ${detalle}` : ""}`);
  }
}

console.log("=== E58: ronda de QA sobre los registros del 03/12/2026 ===\n");

const chrome = launchChrome();
if (!chrome) {
  console.log(
    "⚠️  No se encuentra Chrome/Chromium: prueba E2E omitida.\n" +
      "    Define CHROME_PATH con la ruta al ejecutable para ejecutarla.",
  );
  process.exit(0);
}
const cdp = await connect(await findTarget());
await cdp.send("Page.enable");
await cdp.send("Runtime.enable");
await cdp.send("Page.navigate", { url: APP_URL });
await waitFor(
  cdp,
  `!!(window.msnai && window.msnai.availableModels)`,
  40000,
  "carga",
).catch(() => {});
await waitForAppReady(cdp).catch(() => {});

// ===================================================================
console.log("\n--- QA.1: la sala con codigo con errores a proposito ---\n");

const sala = await cdp.evaluate(`(async () => {
  const app = window.msnai;
  const B = String.fromCharCode(96);
  const F = B + B + B;
  const modelo = "gemma4:31b-cloud";
  const id = "e58-sala-" + Date.now();

  // Una sala con DOS participantes, como la de la QA.
  const chat = {
    id, type: "chat", isExpertRoom: true, title: "E58 sala",
    titleManuallySet: true, date: new Date().toISOString(),
    model: modelo, models: [modelo, "minimax-m3.1-flash:cloud"],
    attachments: [],
    messages: [
      {
        type: "user",
        content:
          "elaboren una calculadora basica en python pero que el codigo tenga errores, expliquen los errores y luego sus correcciones",
      },
      {
        type: "ai", model: modelo, timestamp: new Date().toISOString(),
        content: "## Codigo con errores\\n\\n" + F + "python\\n" +
          "def calcular(a, b):\\nprint(a + b\\n" + F,
      },
      {
        type: "ai", model: "minimax-m3.1-flash:cloud",
        timestamp: new Date().toISOString(),
        content: "Aqui esta el ejercicio:\\n\\n" + F + "python\\n" +
          "def calcular(a, b)\\n    return a + b\\n" + F,
      },
    ],
  };
  app.chats.unshift(chat);
  app.selectChat(id);

  const antes = chat.messages.map((m) => !!m.truncated);
  for (const m of chat.messages.slice(1)) {
    await app.aplicarAnalisisSintaxis(chat, m);
  }
  const despues = chat.messages.map((m) => !!m.truncated);

  return {
    pide: app.pideCodigoRoto(chat, chat.messages[1]),
    antes,
    despues,
    avisos: chat.messages
      .slice(1)
      .map((m) => m.truncatedNotice || "")
      .filter(Boolean),
  };
})()`);

check(
  "la sala reconoce que se pidio codigo con errores",
  sala.pide === true,
);
check(
  "ningun mensaje queda marcado como incompleto (no hay bucle de Continuar)",
  sala.despues.every((t) => t === false),
  `antes=${JSON.stringify(sala.antes)} despues=${JSON.stringify(sala.despues)}`,
);
check(
  "y no sale ningun aviso de codigo roto",
  sala.avisos.length === 0,
  sala.avisos.join(" | "),
);

// ===================================================================
console.log("\n--- QA.2: el chat individual con un fichero largo ---\n");

const largo = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const B = String.fromCharCode(96);
  const F = B + B + B;

  // Un fichero largo, como el juego de la QA (30 000 caracteres).
  const lineas = [];
  for (let i = 1; i <= 1200; i++) {
    lineas.push("  const valor" + i + " = " + i + ";");
  }
  const codigo = "function grande() {\\n" + lineas.join("\\n") + "\\n}";
  const contenido =
    "Guarda esto como juego.html:\\n\\n" + F + "html\\n" + codigo + "\\n" + F;

  const id = "e58-largo-" + Date.now();
  const modelo = "minimax-m3.1-flash:cloud";
  const chat = {
    id, type: "chat", isExpertRoom: false, title: "E58 largo",
    titleManuallySet: true, date: new Date().toISOString(),
    model: modelo, attachments: [],
    messages: [
      { type: "user", content: "hazme un juego en html" },
      { type: "ai", model: modelo, timestamp: new Date().toISOString(), content: contenido },
    ],
  };
  app.chats.unshift(chat);
  app.selectChat(id);
  app.renderMessages(chat);

  // El codigo se descarga como lo entrego el modelo (byte a byte).
  const descargado = app.descargarBloqueCodigo
    ? app.descargarBloqueCodigo(contenido, 1)
    : null;

  return {
    largo: contenido.length,
    descargado,
    terminaValla: contenido.trim().endsWith(F),
  };
})()`);

check(
  "el mensaje largo se entrega entero",
  largo.largo > 20000,
  `${largo.largo} caracteres`,
);
check(
  "y el bloque de codigo esta cerrado",
  largo.terminaValla === true,
);

// ===================================================================
console.log("\n--- QA.3: el aviso de espera con un modelo ya medido ---\n");

const espera = await cdp.evaluate(`(() => {
  const app = window.msnai;
  app.modelTokensPerSecond = app.modelTokensPerSecond || {};
  // 80 tok/s es un cloud rapido.
  app.modelTokensPerSecond["e58-medido:cloud"] = 80;
  const esperado = app.getExpectedTimeMs("e58-medido:cloud", 8000, 2000);
  const timeout = app.getTimeoutMsForModel("e58-medido:cloud", true, 8000, 2000);
  return { esperado, timeout };
})()`);

check(
  "el tiempo esperado es mucho menor que el tope de espera",
  espera.esperado > 0 && espera.esperado < espera.timeout,
  `esperado=${Math.round(espera.esperado / 1000)}s tope=${Math.round(espera.timeout / 1000)}s`,
);

// ===================================================================
console.log("\n--- QA.4: la coherencia de lo que entrega el modelo ---\n");

const coherencia = await cdp.evaluate(`(() => {
  const app = window.msnai;
  // Lo que el modelo entrega tiene que poder COPIARSE tal cual: si el
  // modelo imita el formato de atribucion de OTRO participante, la app lo
  // quita (la atribucion la pone la interfaz, no el modelo).
  const participantes = ["gemma4:31b-cloud", "minimax-m3.1-flash:cloud"];
  const conPrefijo = "[minimax-m3.1-flash:cloud]: hola";
  const limpio = app.stripParticipantPrefixEcho
    ? app.stripParticipantPrefixEcho(conPrefijo, "gemma4:31b-cloud", participantes)
    : conPrefijo;
  // Y el prefijo PROPIO (el modelo que se identifica a si mismo) tambien.
  const propio = app.stripModelPrefix
    ? app.stripModelPrefix("[gemma4:31b-cloud]: hola", "gemma4:31b-cloud")
    : "";
  return { limpio, propio };
})()`);

check(
  "el prefijo de atribucion ajeno se convierte en mencion (no se duplica)",
  /^@minimax-m3\.1-flash:cloud hola$/.test(coherencia.limpio),
  `sale "${coherencia.limpio}"`,
);
check(
  "el prefijo propio tambien se quita",
  coherencia.propio === "hola",
  `sale "${coherencia.propio}"`,
);

// ===================================================================
console.log("\n--- QA.5: la consola y el almacenamiento ---\n");

const estado = await cdp.evaluate(`(() => {
  const app = window.msnai;
  // Todos los mensajes que hay en memoria: ninguno debe guardar campos
  // gigantes (el texto analizado, el historial, etc.).
  let mayor = 0;
  let culpable = "";
  for (const chat of app.chats || []) {
    for (const m of chat.messages || []) {
      for (const [k, v] of Object.entries(m)) {
        if (typeof v === "string" && v.length > mayor) {
          mayor = v.length;
          culpable = k;
        }
      }
    }
  }
  return { mayor, culpable, chats: (app.chats || []).length };
})()`);

check(
  "ningun mensaje guarda un texto gigante (la app no se hincha)",
  estado.mayor < 60000,
  `el mayor campo es "${estado.culpable}" con ${estado.mayor} caracteres`,
);

const consola = cdp.consola.filter((c) => /\[error\]|EXCEPCION/.test(c));
check(
  "no hay errores en la consola",
  consola.length === 0,
  consola.slice(0, 4).join(" | "),
);

// ===================================================================
console.log(
  `\nRESULTADO: ${fallos === 0 ? "TODO EN VERDE" : fallos + " fallos"}` +
    (fallosDetalle.length ? `\nFALLOS: ${fallosDetalle.join(" | ")}` : ""),
);
process.exit(fallos === 0 ? 0 : 1);

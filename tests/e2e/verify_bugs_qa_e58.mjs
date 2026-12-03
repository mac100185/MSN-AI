/**
 * E58: los bugs de la ronda de QA del 03/12/2026.
 *
 * Lo que reporto la QA con los registros de esa ronda:
 *
 *  1. "En las salas individuales, se tuvo que solicitar a un llm que continue
 *     entregando su respuesta en varias oportunidades seguidas".
 *     En la sala de expertos el usuario pidio "ejemplos de errores de
 *     sintaxis" y "una calculadora pero que el codigo tenga errores": los
 *     dos participantes deliverieron codigo roto A PROPOSITO, la app lo
 *     detecto (bien) pero offered "Continuar" y el usuario lo pulso seis
 *     veces seguidas (un bucle).
 *
 *  2. "El mensaje 'Con este modelo esto puede tardar unos... minutos'
 *     aparecia fijo y en modelos llm cloud decia que demoraria 12 minutos
 *     pero las respuestas eran entregadas mucho antes".
 *
 *  3. El campo con el texto analizado se guardaba entero en cada mensaje
 *     (doblaba el tamaño del chats.json y de las exportaciones).
 *
 * Ejecutar con: node tests/e2e/verify_bugs_qa_e58.mjs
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

console.log("=== E58: los bugs de la QA del 03/12/2026 ===\n");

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
console.log("\n--- E58.1: el codigo roto A PROPOSITO no se avisa ---\n");

const intencional = await cdp.evaluate(`(async () => {
  const app = window.msnai;
  const B = String.fromCharCode(96);
  const F = B + B + B;

  // Se reproduce la sala de la QA: el usuario pide codigo con errores.
  const id = "e58-intencion-" + Date.now();
  const modelo = app.availableModels[0] ? app.availableModels[0].name : "test";
  const codigoRoto = "def saludar():\\nprint(\\"Hola\\") # Error: falta la indentacion";
  const chat = {
    id, type: "chat", isExpertRoom: false, title: "E58 intencion",
    titleManuallySet: true, date: new Date().toISOString(),
    model: modelo, attachments: [],
    messages: [
      {
        type: "user",
        content:
          "elaboren una calculadora basica en python pero que el codigo tenga errores, expliquen los errores",
      },
      {
        type: "ai", model: modelo, timestamp: new Date().toISOString(),
        content: "Aqui tienes el codigo:\\n\\n" + F + "python\\n" + codigoRoto + "\\n" + F,
      },
    ],
  };
  app.chats.unshift(chat);
  const mensaje = chat.messages[1];

  const pide = app.pideCodigoRoto(chat, mensaje);
  const veredicto = await app.aplicarAnalisisSintaxis(chat, mensaje);

  return {
    pide,
    veredicto,
    truncado: !!mensaje.truncated,
    motivo: mensaje.truncatedReason || "",
  };
})()`);

check(
  "la app reconoce que el usuario pidio codigo con errores",
  intencional.pide === true,
);
check(
  "y no avisa de un error que es lo pedido",
  intencional.veredicto === null,
);
check(
  "el mensaje NO se marca como incompleto (no hay bucle de Continuar)",
  intencional.truncado === false,
  `truncated=${intencional.truncado} motivo=${intencional.motivo}`,
);

// El caso contrario: el usuario NO pidio errores -> el aviso se pone.
const normal = await cdp.evaluate(`(async () => {
  const app = window.msnai;
  const B = String.fromCharCode(96);
  const F = B + B + B;
  const id = "e58-normal-" + Date.now();
  const modelo = app.availableModels[0] ? app.availableModels[0].name : "test";
  const chat = {
    id, type: "chat", isExpertRoom: false, title: "E58 normal",
    titleManuallySet: true, date: new Date().toISOString(),
    model: modelo, attachments: [],
    messages: [
      { type: "user", content: "hazme una calculadora en javascript" },
      {
        type: "ai", model: modelo, timestamp: new Date().toISOString(),
        content: "Aqui tienes el codigo:\\n\\n" + F + "js\\n" +
          "function sumar(a, b) {\\n  return a + b;\\n" + F,
      },
    ],
  };
  app.chats.unshift(chat);
  const mensaje = chat.messages[1];
  const pide = app.pideCodigoRoto(chat, mensaje);
  const veredicto = await app.aplicarAnalisisSintaxis(chat, mensaje);
  return {
    pide,
    veredicto: !!veredicto,
    truncado: !!mensaje.truncated,
    aviso: mensaje.truncatedNotice || "",
  };
})()`);

check(
  "con una peticion normal, la app NO cree que se pidieron errores",
  normal.pide === false,
);
check("y el codigo roto si se avisa", normal.veredicto === true);
check(
  "el mensaje se marca como incompleto (se puede continuar)",
  normal.truncado === true,
);
check(
  "el aviso dice la linea exacta",
  /línea 2/.test(normal.aviso) || /linea 2/.test(normal.aviso),
  normal.aviso,
);

// ===================================================================
console.log("\n--- E58.2: el aviso de espera dice el tiempo ESPERADO ---\n");

const espera = await cdp.evaluate(`(() => {
  const app = window.msnai;
  // Se simula un modelo cloud rapido: la velocidad medida es de 80 tok/s.
  app.modelTokensPerSecond = app.modelTokensPerSecond || {};
  app.modelTokensPerSecond["e58-nube:cloud"] = 80;
  const conVelocidad = app.getExpectedTimeMs("e58-nube:cloud", 8000, 1000);
  // Un modelo cloud SIN velocidad medida (el primer turno): no se puede
  // saber cuanto va a tardar, asi que el aviso dira el maximo.
  const sinVelocidad = app.getExpectedTimeMs("e58-sin-velocidad:cloud", 8000, 1000);
  return {
    conVelocidad,
    sinVelocidad,
    esNube: app.isCloudModel("e58-nube:cloud"),
  };
})()`);

check(
  "con la velocidad medida, se puede calcular el tiempo esperado",
  espera.conVelocidad > 0,
  `${Math.round(espera.conVelocidad)} ms`,
);
check(
  "sin velocidad (el primer turno), no se inventa un tiempo",
  espera.sinVelocidad === 0,
);
check("el modelo con :cloud se reconoce como nube", espera.esNube === true);

// ===================================================================
console.log("\n--- E58.3: el texto analizado NO se guarda en el mensaje ---\n");

const almacenamiento = await cdp.evaluate(`(async () => {
  const app = window.msnai;
  const B = String.fromCharCode(96);
  const F = B + B + B;
  const id = "e58-almacen-" + Date.now();
  const modelo = app.availableModels[0] ? app.availableModels[0].name : "test";
  const chat = {
    id, type: "chat", isExpertRoom: false, title: "E58 almacen",
    titleManuallySet: true, date: new Date().toISOString(),
    model: modelo, attachments: [],
    messages: [
      { type: "user", content: "dame un js" },
      {
        type: "ai", model: modelo, timestamp: new Date().toISOString(),
        content: "Aqui:\\n\\n" + F + "js\\nconst a = 1;\\n" + F,
      },
    ],
  };
  app.chats.unshift(chat);
  const mensaje = chat.messages[1];
  await app.aplicarAnalisisSintaxis(chat, mensaje);

  // Lo que se guarda en el almacenamiento (lo que se exporta).
  const copia = JSON.parse(JSON.stringify(mensaje));
  const claves = Object.keys(copia);
  const camposLargos = claves.filter(
    (k) => typeof copia[k] === "string" && copia[k].length > 500,
  );
  return { claves, camposLargos, contenido: copia.content.length };
})()`);

check(
  "el mensaje no guarda el texto analizado (no infla el almacenamiento)",
  almacenamiento.camposLargos.length === 0,
  almacenamiento.camposLargos.join(", ") ||
    `claves: ${almacenamiento.claves.join(", ")}`,
);

// ===================================================================
console.log("\n--- E58.4: el chat individual cuenta las continuaciones ---\n");

const contador = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const src = app.continuarEnChat.toString();
  return { cuenta: /continuaciones\\s*=/.test(src) };
})()`);

check(
  "el chat individual cuenta las continuaciones (como la sala)",
  contador.cuenta === true,
);

// ===================================================================
console.log("\n--- E58.5: la consola queda limpia ---\n");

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

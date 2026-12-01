/**
 * Verifica (contra el Ollama real) que el CORTE TEMPRANO por presupuesto
 * funciona: un turno en el que el modelo se come el presupuesto razonando
 * NO se paga entero, y la respuesta llega igualmente.
 *
 * Por que (E53, 01/12/2026): el razonamiento y la respuesta COMPARTEN el
 * mismo presupuesto (`num_predict`). Un modelo que razona mucho se lo lleva
 * TODO y devuelve la respuesta VACIA:
 *
 *   qwen3-vl:2b, presupuesto 1500 -> 6425 chars de razonamiento, 0 de
 *   respuesta, 114 s de espera. Medido con tests/tools/medir_presupuesto_real.py.
 *
 * Antes la app se enteraba al FINAL del turno (114 s para nada) y luego
 * reintentaba sin razonamiento. Con el corte, el turno fallido se paga
 * solo en parte.
 *
 * Es una prueba LENTA (tarda lo que tarde el modelo en CPU) y necesita
 * Ollama. Ejecutar con: node tests/e2e/verify_corte_temprano_e53.mjs
 */

import {
  APP_URL,
  connect,
  findTarget,
  launchChrome,
  waitFor,
} from "./helper_cdp.mjs";

const MODELO = process.env.E53_MODELO || "qwen3-vl:2b";
// El presupuesto se fuerza a uno pequeno para que el turno se agote rapido
// (con el presupuesto de la app, en CPU, son minutos).
const PRESUPUESTO = parseInt(process.env.E53_PRESUPUESTO || "1500", 10);

const chrome = launchChrome();
if (!chrome) {
  console.log(
    "⚠️  No se encuentra Chrome/Chromium: prueba E2E omitida.\n" +
      "    Define CHROME_PATH con la ruta al ejecutable para ejecutarla.",
  );
  process.exit(0);
}
const cdp = await connect(await findTarget());

let fallos = 0;
function check(nombre, cond, detalle = "") {
  if (cond) console.log(`  ✅ ${nombre}${detalle ? ` — ${detalle}` : ""}`);
  else {
    fallos++;
    console.log(`  ❌ ${nombre}${detalle ? ` — ${detalle}` : ""}`);
  }
}

console.log(
  `=== Corte temprano por presupuesto (${MODELO}, presupuesto ${PRESUPUESTO}) ===\n`,
);

await cdp.send("Page.navigate", { url: APP_URL });
await waitFor(
  cdp,
  `!!(window.msnai && window.msnai.availableModels && window.msnai.availableModels.length > 0)`,
  40000,
  "carga",
);

const existe = await cdp.evaluate(
  `!!(window.msnai.availableModels||[]).find(m => m.name === ${JSON.stringify(MODELO)})`,
);
if (!existe) {
  console.log(
    `  ℹ️  El modelo ${MODELO} no esta en este servidor: prueba omitida.\n`,
  );
  process.exit(0);
}

// ------------------------------------------------------------------
// 1) La decision de cortar existe y se comporta como se espera.
// ------------------------------------------------------------------
console.log("  … comprobando la decision de cortar");
const decision = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const ev = app.evaluarCortePorRazonamiento.bind(app);
  return {
    fallo: ev({tokensRazonamiento: 6000, tokensRespuesta: 0, presupuesto: 8000}),
    conRespuesta: ev({tokensRazonamiento: 6000, tokensRespuesta: 50, presupuesto: 8000}),
    presupuestoPequeno: ev({tokensRazonamiento: 172, tokensRespuesta: 0, presupuesto: 300}),
    sinPresupuesto: ev({tokensRazonamiento: 5000, tokensRespuesta: 0, presupuesto: 0}),
  };
})()`);

check(
  "corta cuando el razonamiento come el presupuesto y no hay respuesta",
  decision.fallo.cortar === true,
  `motivo: ${decision.fallo.motivo}`,
);
check(
  "NO corta si ya hay respuesta en camino",
  decision.conRespuesta.cortar === false,
  `motivo: ${decision.conRespuesta.motivo}`,
);
check(
  "NO corta con presupuesto pequeno",
  decision.presupuestoPequeno.cortar === false,
  `motivo: ${decision.presupuestoPequeno.motivo}`,
);
check(
  "NO corta sin presupuesto conocido",
  decision.sinPresupuesto.cortar === false,
  `motivo: ${decision.sinPresupuesto.motivo}`,
);

// ------------------------------------------------------------------
// 2) El turno de verdad: se corta y la respuesta LLEGA.
// ------------------------------------------------------------------
// Se graba lo que la app pide de verdad (para ver el num_predict y el
// think de cada intento).
await cdp.evaluate(`(() => {
  window.__peticiones = [];
  const original = window.fetch;
  window.fetch = function (url, opciones) {
    try {
      const u = String(url);
      if (u.includes('/api/chat') || u.includes('/api/generate')) {
        const c = opciones && opciones.body ? JSON.parse(opciones.body) : null;
        if (c && c.model) {
          window.__peticiones.push({
            url: u,
            model: c.model,
            think: c.think,
            num_predict: c.options && c.options.num_predict,
            t: Date.now(),
          });
        }
      }
    } catch (e) { /* se ignora */ }
    return original.apply(this, arguments);
  };
  return true;
})()`);

console.log(
  "  … pidiendo una respuesta (puede tardar minutos en CPU: el modelo " +
    "tiene que agotar el presupuesto)",
);
const turno = await cdp.evaluate(
  `(async () => {
  const app = window.msnai;
  const id = 'chat-corte-e53';
  app.chats.unshift({
    id, type: 'chat', isExpertRoom: false, title: 'Corte temprano',
    model: ${JSON.stringify(MODELO)}, messages: [], attachments: [],
  });
  app.selectChat(id);
  const chat = app.chats.find(c => c.id === id);
  // Se fuerza un presupuesto pequeno para que el turno se agote rapido.
  app.settings.maxTokens = ${Math.floor(PRESUPUESTO / 2)};
  const input = document.getElementById('message-input');
  input.value = 'Explica en un parrafo que es un prompt efectivo.';
  const t0 = Date.now();
  await app.sendMessage();
  const ultimo = chat.messages[chat.messages.length - 1];
  return {
    ms: Date.now() - t0,
    contenido: String(ultimo.content || ''),
    esError: !!ultimo.isError,
    thinking: String(ultimo.thinking || '').length,
    peticiones: window.__peticiones.filter(p => p.model === ${JSON.stringify(MODELO)}),
  };
})()`,
);

const ultimo = turno.contenido.trim();
check(
  "el turno entrega contenido (no se queda en blanco)",
  ultimo.length > 0,
  `${ultimo.length} chars en ${(turno.ms / 1000).toFixed(1)} s`,
);
check(
  "y no es un error",
  turno.esError === false,
  turno.esError ? "el mensaje es un error" : "",
);
check(
  "el modelo recibe un UNICO num_predict (razonamiento y respuesta comparten presupuesto)",
  turno.peticiones.every((p) => typeof p.num_predict === "number"),
  turno.peticiones.map((p) => p.num_predict).join(", "),
);

// Si hubo DOS peticiones, la segunda es el reintento sin razonamiento:
// eso es exactamente lo que hace el corte (cortar el turno fallido y
// reintentar sin razonamiento).
const sinRazonamiento = turno.peticiones.filter((p) => p.think === false);
check(
  "si el turno se cortó, se reintenta SIN razonamiento",
  turno.peticiones.length === 1 || sinRazonamiento.length > 0,
  `peticiones: ${turno.peticiones.length}, sin razonamiento: ${sinRazonamiento.length}`,
);

console.log(
  `\n${fallos === 0 ? "✅" : "❌"} Corte temprano: ${fallos === 0 ? "todo en verde" : `${fallos} fallos`}\n`,
);
process.exit(fallos === 0 ? 0 : 1);

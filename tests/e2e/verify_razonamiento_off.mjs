/**
 * Verifica (contra el Ollama real) que apagar el razonamiento por modelo
 * funciona de verdad: la app envia "think": false y la respuesta LLEGA
 * completa.
 *
 * Por que: en los modelos locales, el razonamiento se come el presupuesto
 * de generacion y la respuesta sale cortada o vacia. Medido el 25/11/2026
 * con qwen3.5:0.8b en CPU:
 *
 *   - razonamiento ON : 310,8 s, 11 389 chars de razonamiento, 0 de
 *                        respuesta, CORTADA ("length").
 *   - razonamiento OFF:  66,3 s, 4 918 chars de respuesta, completa.
 *
 * Es decir: apagar el razonamiento no es una comodidad, es la diferencia
 * entre no recibir nada y recibir la respuesta.
 *
 * Es una prueba LENTA (tarda lo que tarde el modelo en CPU) y necesita
 * Ollama. Ejecutar con: node tests/e2e/verify_razonamiento_off.mjs
 */

import {
  APP_URL,
  connect,
  findTarget,
  launchChrome,
  sleep,
  waitFor,
} from "./helper_cdp.mjs";

const MODELO = process.env.E33_MODELO || "qwen3.5:0.8b";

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
  `=== Razonamiento apagado por modelo (${MODELO}) contra el Ollama real ===\n`,
);

await cdp.send("Page.navigate", { url: APP_URL });
await waitFor(
  cdp,
  `!!(window.msnai && window.msnai.availableModels && window.msnai.availableModels.length > 0)`,
  40000,
  "carga",
);

// El modelo tiene que existir en el servidor.
const existe = await cdp.evaluate(
  `!!(window.msnai.availableModels||[]).find(m => m.name === ${JSON.stringify(MODELO)})`,
);
if (!existe) {
  console.log(
    `  ℹ️  El modelo ${MODELO} no esta en este servidor: prueba omitida.\n`,
  );
  process.exit(0);
}

// Se graba lo que la app manda de verdad al servidor.
//
// OJO: el chat individual usa /api/generate (y las salas, /api/chat): hay que
// escuchar a los dos o la prueba no ve la peticion.
await cdp.evaluate(`(() => {
  window.__cuerpos = [];
  const original = window.fetch;
  window.fetch = function (url, opciones) {
    try {
      const u = String(url);
      if (u.includes('/api/chat') || u.includes('/api/generate')) {
        const c = opciones && opciones.body ? JSON.parse(opciones.body) : null;
        if (c && c.model) {
          window.__cuerpos.push({
            url: u,
            model: c.model,
            think: c.think,
            num_predict: c.options && c.options.num_predict,
          });
        }
      }
    } catch (e) { /* se ignora */ }
    return original.apply(this, arguments);
  };
  return true;
})()`);

// Se abre un chat con ese modelo y se apaga el razonamiento.
const preparacion = await cdp.evaluate(`(async () => {
  const app = window.msnai;
  const id = 'chat-off-e33';
  app.chats.unshift({
    id, type: 'chat', isExpertRoom: false, title: 'Razonamiento OFF',
    model: ${JSON.stringify(MODELO)}, messages: [], attachments: [],
  });
  app.selectChat(id);
  await app.asegurarContratoRazonamiento(${JSON.stringify(MODELO)});
  app.updateReasoningEffortUI();
  const sel = document.getElementById('reasoning-effort-chat-select');
  const valores = Array.from(sel.options).map(o => o.value);
  // Elige "Sin razonamiento" si esta; si no, el control mas cercano.
  if (valores.includes('off')) {
    sel.value = 'off';
    sel.dispatchEvent(new Event('change'));
  }
  const chat = app.chats.find(c => c.id === id);
  return {
    valores,
    elegido: chat.reasoningEffort,
    think: app.getThinkOption(chat.model, 4000, chat),
  };
})()`);

check(
  "el selector ofrece apagar el razonamiento",
  preparacion.valores.includes("off"),
  preparacion.valores.join(", "),
);
check(
  "y el chat guarda ese ajuste",
  preparacion.elegido === "off",
  `reasoningEffort=${preparacion.elegido}`,
);
check(
  "la app pide think=false",
  preparacion.think === false,
  `think=${JSON.stringify(preparacion.think)}`,
);

// Y ahora el turno de verdad: la respuesta tiene que LLEGAR.
console.log(
  "  … pidiendo una respuesta al modelo (puede tardar minutos en CPU)",
);
const t0 = Date.now();
const turno = await cdp.evaluate(`(async () => {
  const app = window.msnai;
  const chat = app.chats.find(c => c.id === 'chat-off-e33');
  const input = document.getElementById('message-input');
  input.value = 'En una frase: que es un prompt efectivo?';
  const t0 = Date.now();
  await app.sendMessage();
  const ultimo = chat.messages[chat.messages.length - 1];
  return {
    ms: Date.now() - t0,
    contenido: ultimo.content || '',
    esError: !!ultimo.isError,
    cuerpos: window.__cuerpos,
  };
})()`);

const enviado = turno.cuerpos.find((c) => c.model === MODELO);
check(
  "la peticion al servidor lleva think=false",
  enviado && enviado.think === false,
  enviado ? `think=${JSON.stringify(enviado.think)}` : "no se registro la peticion",
);
check(
  "la respuesta NO es un error",
  !turno.esError,
  turno.contenido.slice(0, 120).replace(/\n/g, " "),
);
check(
  "la respuesta tiene contenido",
  (turno.contenido || "").trim().length > 0,
  `${(turno.contenido || "").length} chars en ${Math.round(turno.ms / 1000)} s`,
);
check(
  "y no se quedo sin presupuesto (no se corto)",
  !/agotó su presupuesto|no dejó espacio|límite de generación/.test(
    turno.contenido || "",
  ),
);

console.log(
  `\n${fallos === 0 ? "✅" : "❌"} razonamiento OFF: ${fallos === 0 ? "todo correcto" : fallos + " fallo(s)"} (${Math.round((Date.now() - t0) / 1000)} s)\n`,
);
process.exit(fallos === 0 ? 0 : 1);

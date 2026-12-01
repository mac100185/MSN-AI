/**
 * Verifica (contra la app real en el navegador) que el estado "apagado
 * automaticamente" es VISIBLE y REVERSIBLE.
 *
 * Por que (E53): el usuario observo que "tanto salas individuales como
 * grupales, el primer turno siempre inicia con el razonamiento apagado" y
 * no tenia forma de saber por que. La causa real es la MARCA de "este
 * modelo se come el presupuesto de generacion pensando": es por modelo,
 * se guarda en localStorage y sobrevive a la recarga.
 *
 * Lo que se comprueba aqui, en la app de verdad:
 *   1. Con un modelo marcado, el selector del chat NO dice "General" a
 *      secas: dice que esta apagado automaticamente.
 *   2. Al abrir ese chat, sale un aviso que explica el motivo y como
 *      volver a activarlo.
 *   3. Si el usuario elige "Razona", la marca se RETIRA y el siguiente
 *      turno vuelve a pedir razonamiento.
 *
 * Es una prueba rapida (no llama a ningun modelo: solo toca la interfaz).
 * Ejecutar con: node tests/e2e/verify_auto_off_e53.mjs
 */

import {
  APP_URL,
  connect,
  findTarget,
  launchChrome,
  waitFor,
} from "./helper_cdp.mjs";

const MODELO = process.env.E53_MODELO || "qwen3.5:0.8b";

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
  `=== El estado "apagado automaticamente" es visible (${MODELO}) ===\n`,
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
// Se marca el modelo (como si se hubiera comido el presupuesto) y se
// comprueba que la interfaz lo dice.
// ------------------------------------------------------------------
const antes = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const modelo = ${JSON.stringify(MODELO)};
  // Se marca el modelo: es lo que hace la app cuando se come el
  // presupuesto de generacion pensando.
  app.noteReasoningBudgetEater(modelo, true);

  const id = 'chat-auto-off-e53';
  app.chats.unshift({
    id, type: 'chat', isExpertRoom: false, title: 'Auto off',
    model: modelo, messages: [], attachments: [],
  });
  app.selectChat(id);
  app.updateReasoningEffortUI();

  const sel = document.getElementById('reasoning-effort-chat-select');
  const opHeredar = sel ? sel.querySelector('option[value="inherit"]') : null;
  return {
    marcado: app.isReasoningBudgetEater(modelo),
    textoHeredar: opHeredar ? opHeredar.textContent : '(sin selector)',
    title: sel ? sel.title : '(sin selector)',
    thinkAntes: app.getThinkOption(modelo, 8000, app.chats.find(c => c.id === id)),
  };
})()`);

check(
  "el modelo queda marcado",
  antes.marcado === true,
);
check(
  "el selector NO dice solo 'General': dice que esta apagado automaticamente",
  /apagado automáticamente|auto-off/i.test(antes.textoHeredar),
  antes.textoHeredar,
);
check(
  "y el title del selector explica el motivo",
  /presupuesto|budget/i.test(antes.title),
  antes.title.slice(0, 90),
);
check(
  "mientras este marcado, el razonamiento no se pide",
  antes.thinkAntes === false,
  `think=${JSON.stringify(antes.thinkAntes)}`,
);

// ------------------------------------------------------------------
// El aviso: al abrir el chat sale uno que lo explica.
// ------------------------------------------------------------------
const aviso = await cdp.evaluate(`(() => {
  // Se limpian los avisos anteriores y se mira si aparece uno nuevo.
  const cont = document.getElementById('notification-container');
  if (cont) cont.innerHTML = '';
  const app = window.msnai;
  app.selectChat('chat-auto-off-e53');
  const textos = [...document.querySelectorAll('.notification-text')].map(e => e.textContent || '');
  return { total: textos.length, textos };
})()`);

check(
  "al abrir el chat con el modelo marcado sale un aviso",
  aviso.total > 0,
  `${aviso.total} aviso(s)`,
);
check(
  "el aviso nombra al modelo",
  aviso.textos.some((t) => t.includes(MODELO)),
  (aviso.textos[0] || "").slice(0, 110),
);
check(
  "y dice como volver a activarlo",
  aviso.textos.some((t) => /Siempre|Always/i.test(t)),
);

// ------------------------------------------------------------------
// Y ahora lo importante: si el usuario FUERZA el razonamiento, la marca
// se retira y el turno siguiente vuelve a razonar.
// ------------------------------------------------------------------
const despues = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const modelo = ${JSON.stringify(MODELO)};
  const chat = app.chats.find(c => c.id === 'chat-auto-off-e53');
  const sel = document.getElementById('reasoning-effort-chat-select');
  // El usuario elige "Razona" (si el modelo solo admite on/off, es "on").
  const valores = Array.from(sel.options).map(o => o.value);
  const valor = valores.includes('on') ? 'on' : 'low';
  sel.value = valor;
  sel.dispatchEvent(new Event('change'));
  app.updateReasoningEffortUI();
  const opHeredar2 = sel.querySelector('option[value="inherit"]');
  return {
    valor,
    marcado: app.isReasoningBudgetEater(modelo),
    thinkDespues: app.getThinkOption(modelo, 8000, chat),
    textoHeredar: opHeredar2 ? opHeredar2.textContent : '',
    nivelGuardado: chat.reasoningEffort,
  };
})()`);

check(
  "el valor elegido se guarda en el chat",
  despues.nivelGuardado === despues.valor,
  `reasoningEffort=${despues.nivelGuardado}`,
);
check(
  "forzar el razonamiento RETIRA la marca",
  despues.marcado === false,
  `marcado=${despues.marcado}`,
);
check(
  "y el siguiente turno vuelve a pedir razonamiento",
  despues.thinkDespues === true || despues.thinkDespues === despues.valor,
  `think=${JSON.stringify(despues.thinkDespues)}`,
);
check(
  "el selector vuelve a su texto normal (ya no avisa de auto-off)",
  !/apagado automáticamente|auto-off/i.test(despues.textoHeredar),
  despues.textoHeredar,
);

// Se deja el estado como estaba.
await cdp.evaluate(`(() => {
  const app = window.msnai;
  const i = app.chats.findIndex(c => c.id === 'chat-auto-off-e53');
  if (i >= 0) app.chats.splice(i, 1);
  app.noteReasoningBudgetEater(${JSON.stringify(MODELO)}, false);
  return true;
})()`);

console.log(
  `\n${fallos === 0 ? "✅" : "❌"} Auto-off visible: ${fallos === 0 ? "todo en verde" : `${fallos} fallos`}\n`,
);
process.exit(fallos === 0 ? 0 : 1);

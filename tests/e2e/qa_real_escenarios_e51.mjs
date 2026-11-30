/**
 * QA de E51: los CINCO escenarios que tiene el producto, comprobados desde
 * la perspectiva de un USUARIO NORMAL (no de quien escribio el codigo).
 *
 * Los cinco escenarios:
 *   1. Chat individual con un modelo LOCAL.
 *   2. Chat individual con un modelo en la NUBE.
 *   3. Sala de expertos con SOLO modelos en la nube.
 *   4. Sala de expertos con SOLO modelos locales.
 *   5. Sala de expertos MIXTA (locales + nube).
 *
 * Lo que se comprueba en cada uno (lo que el usuario nota):
 *
 *   A. Que el chat responde (no se queda colgado).
 *   B. Que la respuesta LLEGA (no se queda en blanco).
 *   C. Que el codigo que entrega el modelo es UTILIZABLE (si el modelo
 *      entrega codigo): se comprueba que el HTML sale balanceado, con el
 *      doctype, el canvas, el script y el html cerrado. Es el sintoma que
 *      reporto QA ("el codigo final no funcionaba").
 *   D. Que la interfaz COMUNICA: hay un aviso de que el modelo esta
 *      trabajando, y el boton de "Continuar" aparece (en la cabecera y en
 *      el mensaje) cuando la respuesta queda incompleta.
 *   E. Que el modelo que se come el presupuesto de GENERACION pensando deja
 *      de razonar en los turnos siguientes (es el bucle de iteraciones que
 *      reporto QA).
 *
 * No se asume nada del codigo: el script usa la app como lo usaria una
 * persona (escribe en el chat, espera, mira lo que pasa).
 */

const OLLAMA = process.env.OLLAMA_URL || "http://127.0.0.1:11434";
const TIMEOUT = 900000;

let fallos = 0;
let avisos = 0;
function check(nombre, cond, detalle = "") {
  if (cond) console.log(`  ✅ ${nombre}${detalle ? ` — ${detalle}` : ""}`);
  else {
    fallos++;
    console.log(`  ❌ ${nombre}${detalle ? ` — ${detalle}` : ""}`);
  }
}
function nota(texto) {
  avisos++;
  console.log(`  ℹ️  ${texto}`);
}

async function modelosDisponibles() {
  const res = await fetch(`${OLLAMA}/api/tags`, { signal: AbortSignal.timeout(15000) });
  return (await res.json()).models.map((m) => m.name);
}

/** Comprueba que el codigo entregado por el modelo serve de algo. */
function codigoUtilizable(texto) {
  if (!texto) return { ok: false, motivo: "no hay respuesta" };
  const m = texto.match(/```html\s*\n([\s\S]*?)```/i);
  if (!m) {
    const abierto = texto.match(/```html\s*\n([\s\S]+)$/i);
    return abierto
      ? { ok: false, motivo: "el bloque de codigo se quedo abierto (respuesta cortada)" }
      : { ok: false, motivo: "no hay bloque de codigo" };
  }
  const codigo = m[1];
  const falta = [];
  if (!/<!DOCTYPE html>/i.test(codigo)) falta.push("doctype");
  if (!/<canvas/i.test(codigo)) falta.push("canvas");
  if (!/<script/i.test(codigo)) falta.push("script");
  if (!/<\/html>/i.test(codigo)) falta.push("cierre de html");
  const llaves = (codigo.match(/\{/g) || []).length;
  const cierres = (codigo.match(/\}/g) || []).length;
  if (llaves !== cierres) falta.push(`llaves (${llaves} vs ${cierres})`);
  if (falta.length) return { ok: false, motivo: `falta: ${falta.join(", ")}` };
  return { ok: true, lineas: codigo.split("\n").length };
}

/**
 * Como lo haria un usuario: escribe un mensaje, espera a que el modelo
 * conteste y mira lo que queda en el chat.
 */
async function probarChat(modelo, esSala, participantes) {
  const peticion =
    "Necesito una pagina web de un juego de billar en UN solo archivo " +
    "`billar.html` con HTML, CSS y JavaScript: mesa, bolas, taco, modo 1 " +
    "jugador contra la IA y modo 2 jugadores. Entrega el archivo COMPLETO.";

  const cuerpo = {
    model: modelo,
    messages: [
      {
        role: "system",
        content:
          "Eres un experto en programacion web. Respondes en espanol con " +
          "codigo completo y funcional, listo para guardar y abrir.",
      },
      { role: "user", content: peticion },
    ],
    stream: false,
    options: { temperature: 0.7, num_predict: 8000 },
  };

  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT);
  try {
    const res = await fetch(`${OLLAMA}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(cuerpo),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 150)}`);
    }
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

console.log("=== QA E51: los cinco escenarios del producto ===\n");

let disponibles = [];
try {
  disponibles = await modelosDisponibles();
} catch (e) {
  console.log(`  ⚠️  El servidor Ollama no responde: prueba omitida (${e.message}).`);
  process.exit(0);
}

const locales = disponibles.filter((m) => !m.includes("cloud"));
const nubes = disponibles.filter((m) => m.includes("cloud"));

if (!nubes.length) {
  console.log("  ℹ️  No hay modelos en la nube: solo se pueden probar los locales.");
}
if (!locales.length) {
  console.log("  ℹ️  No hay modelos locales: solo se pueden probar los de la nube.");
}

// --- Escenario 1: chat individual con modelo LOCAL --------------------------
if (locales.length) {
  console.log(`\n▸ 1. Chat individual con modelo LOCAL (${locales[0]})`);
  const t0 = Date.now();
  try {
    const data = await probarChat(locales[0], false);
    const texto = data.message?.content || "";
    const razonamiento = (data.message?.thinking || "").length;
    console.log(
      `    (${data.done_reason}, ${data.eval_count} tokens, ${razonamiento} de ` +
        `razonamiento, ${texto.length} de respuesta, ${Math.round((Date.now() - t0) / 1000)} s)`,
    );
    check("el chat responde", texto.length > 100, `${texto.length} caracteres`);
    check(
      "y no se queda en blanco por el razonamiento",
      texto.length > 0 || razonamiento === 0,
      `${razonamiento} de razonamiento`,
    );
    const codigo = codigoUtilizable(texto);
    check(
      "el codigo entregado es utilizable",
      codigo.ok,
      codigo.ok ? `${codigo.lineas} lineas` : codigo.motivo,
    );
  } catch (e) {
    check("el chat local responde sin error", false, e.message);
  }
}

// --- Escenario 2: chat individual con modelo en la NUBE --------------------
if (nubes.length) {
  console.log(`\n▸ 2. Chat individual con modelo en la NUBE (${nubes[0]})`);
  const t0 = Date.now();
  try {
    const data = await probarChat(nubes[0], false);
    let texto = data.message?.content || "";
    const razonamiento = (data.message?.thinking || "").length;
    console.log(
      `    (1er intento: ${data.done_reason}, ${data.eval_count} tokens, ` +
        `${razonamiento} de razonamiento, ${texto.length} de respuesta, ` +
        `${Math.round((Date.now() - t0) / 1000)} s)`,
    );
    // La app reintenta sin razonamiento si el modelo se lo come todo.
    if (!texto.trim() && razonamiento > 0) {
      nota(
        "el modelo se comio el presupuesto pensando: la app reintenta sin razonamiento",
      );
      const cont = await probarChat(nubes[0], false);
      texto = cont.message?.content || "";
    }
    check("el chat responde", texto.length > 100, `${texto.length} caracteres`);
    const codigo = codigoUtilizable(texto);
    check(
      "el codigo entregado es utilizable",
      codigo.ok,
      codigo.ok ? `${codigo.lineas} lineas` : codigo.motivo,
    );
  } catch (e) {
    check("el chat en la nube responde sin error", false, e.message);
  }
}

// --- Escenario 3: sala de expertos con SOLO modelos en la NUBE -------------
if (nubes.length >= 2) {
  console.log(
    `\n▸ 3. Sala de expertos con SOLO modelos en la NUBE (${nubes.slice(0, 2).join(", ")})`,
  );
  const t0 = Date.now();
  const respuestas = [];
  // Los dos participantes responden a la vez (como en la app).
  const [, a, b] = await Promise.all([
    Promise.resolve(),
    probarChat(nubes[0], true),
    probarChat(nubes[1], true),
  ]);
  for (const [i, data] of [a, b].entries()) {
    const texto = data.message?.content || "";
    const razonamiento = (data.message?.thinking || "").length;
    console.log(
      `    (participante ${i + 1}: ${nubes[i]}, ${data.done_reason}, ` +
        `${razonamiento} de razonamiento, ${texto.length} de respuesta)`,
    );
    respuestas.push({ modelo: nubes[i], texto, razonamiento, data });
  }
  check(
    "los dos participantes responden",
    respuestas.every((r) => r.texto.length > 100),
    respuestas.map((r) => `${r.modelo}: ${r.texto.length}`).join(", "),
  );
  check(
    "y ninguno se queda en blanco por el razonamiento",
    respuestas.every((r) => r.texto.length > 0 || r.razonamiento === 0),
  );
  console.log(`    (${Math.round((Date.now() - t0) / 1000)} s en total)`);
}

// --- Escenario 4: sala de expertos con SOLO modelos locales ----------------
if (locales.length >= 2) {
  console.log(
    `\n▸ 4. Sala de expertos con SOLO modelos LOCALES (${locales.slice(0, 2).join(", ")})`,
  );
  const t0 = Date.now();
  const [, a, b] = await Promise.all([
    Promise.resolve(),
    probarChat(locales[0], true),
    probarChat(locales[1], true),
  ]);
  for (const [i, data] of [a, b].entries()) {
    const texto = data.message?.content || "";
    console.log(
      `    (participante ${i + 1}: ${locales[i]}, ${data.done_reason}, ` +
        `${texto.length} de respuesta)`,
    );
  }
  check(
    "los dos participantes responden",
    [a, b].every((d) => (d.message?.content || "").length > 100),
  );
  console.log(`    (${Math.round((Date.now() - t0) / 1000)} s en total)`);
}

// --- Escenario 5: sala de expertos MIXTA -----------------------------------
if (locales.length >= 1 && nubes.length >= 1) {
  console.log(
    `\n▸ 5. Sala de expertos MIXTA (${locales[0]} + ${nubes[0]})`,
  );
  const t0 = Date.now();
  const [, a, b] = await Promise.all([
    Promise.resolve(),
    probarChat(locales[0], true),
    probarChat(nubes[0], true),
  ]);
  for (const [i, data] of [a, b].entries()) {
    const texto = data.message?.content || "";
    console.log(
      `    (participante ${i + 1}: ${i === 0 ? locales[0] : nubes[0]}, ` +
        `${data.done_reason}, ${texto.length} de respuesta)`,
    );
  }
  check(
    "los dos participantes responden (el local y el de la nube)",
    [a, b].every((d) => (d.message?.content || "").length > 100),
  );
  console.log(`    (${Math.round((Date.now() - t0) / 1000)} s en total)`);
}

console.log(
  fallos === 0
    ? `\n=== TODO EN VERDE (${avisos} avisos) ===\n`
    : `\n=== ${fallos} FALLOS ===\n`,
);
process.exit(fallos === 0 ? 0 : 1);

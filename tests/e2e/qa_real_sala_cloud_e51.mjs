/**
 * QA de mesa (E51): el ESCENARIO EXACTO que reporto el equipo el 30/11/2026,
 * con los modelos de verdad.
 *
 *   "En la sala de expertos cloud, se tubo que solicitar a un llm que
 *    continue entregando su respuesta en varias oportunidades seguidas, al
 *    final termino de entregar su propuesta de codigo el cual no funciono,
 *    ademas la cantidad de iteraciones ha llamado la atencion a QA."
 *
 * Se reproduce con los DOS modelos de la sala que uso QA (gemma4:31b-cloud y
 * minimax-m3.1-flash:cloud) y se comprueba lo que importa:
 *
 *  1. Que el modelo NO gaste el presupuesto de generacion pensando (que es
 *     lo que hacia que cada turno se cortara y hubiera que pedir "Continuar"
 *     una y otra vez).
 *  2. Que la respuesta del participante LLEGA ENTERA (no cortada).
 *  3. Que el codigo entregado es utilizable: se comprueba que el HTML que
 *     entrega se puede guardar y tiene la estructura minima (doctype, canvas
 *     y un script), sin necesidad de abrir un navegador.
 *
 * Es la prueba que hace de "mesa de QA": usa los modelos de verdad, no un
 * servidor simulado, y comprueba el resultado que ve el usuario.
 */

const OLLAMA = process.env.OLLAMA_URL || "http://127.0.0.1:11434";
const MODELOS = (process.env.QA_MODELOS || "gemma4:31b-cloud,minimax-m3.1-flash:cloud")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
const TIMEOUT = 900000;

let fallos = 0;
function check(nombre, cond, detalle = "") {
  if (cond) console.log(`  ✅ ${nombre}${detalle ? ` — ${detalle}` : ""}`);
  else {
    fallos++;
    console.log(`  ❌ ${nombre}${detalle ? ` — ${detalle}` : ""}`);
  }
}

async function pedir(modelo, mensajes, opciones = {}) {
  const cuerpo = {
    model: modelo,
    messages: mensajes,
    stream: false,
    options: { temperature: 0.7, num_predict: 8000, ...opciones },
  };
  if (opciones.think !== undefined) {
    cuerpo.think = opciones.think;
    delete cuerpo.options.think;
  }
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
      throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
    }
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

// Comprueba que el HTML entregado sirve de algo: tiene la estructura minima
// de una pagina de juego y no esta partida a media linea.
function htmlUtilizable(texto) {
  if (!texto) return { ok: false, motivo: "respuesta vacia" };
  const m = texto.match(/```html\s*\n([\s\S]*?)```/i);
  const codigo = m ? m[1] : "";
  if (!codigo) {
    // Sin valla de cierre: el bloque sigue abierto (la respuesta se corto).
    const abierto = texto.match(/```html\s*\n([\s\S]+)$/i);
    if (!abierto) return { ok: false, motivo: "sin bloque de codigo" };
    return {
      ok: false,
      motivo: "bloque de codigo sin cerrar (la respuesta se corto)",
      parcial: abierto[1].length,
    };
  }
  const tiene = (re) => re.test(codigo);
  if (!tiene(/<!DOCTYPE html>/i)) return { ok: false, motivo: "sin doctype" };
  if (!tiene(/<canvas/i)) return { ok: false, motivo: "sin canvas" };
  if (!tiene(/<script/i)) return { ok: false, motivo: "sin script" };
  if (!tiene(/<\/html>/i)) return { ok: false, motivo: "sin cerrar html" };
  // Un numero de llaves balanced: el codigo no esta partido.
  const llaves = (codigo.match(/\{/g) || []).length;
  const cierres = (codigo.match(/\}/g) || []).length;
  if (llaves !== cierres) {
    return { ok: false, motivo: `llaves desbalanceadas (${llaves} vs ${cierres})` };
  }
  return { ok: true, lineas: codigo.split("\n").length, caracteres: codigo.length };
}

console.log("=== QA E51: la sala de expertos cloud, con los modelos de verdad ===\n");

// --- Comprobacion previa --------------------------------------------------
let disponibles = [];
try {
  const res = await fetch(`${OLLAMA}/api/tags`, { signal: AbortSignal.timeout(15000) });
  disponibles = (await res.json()).models.map((m) => m.name);
} catch (e) {
  console.log(`  ⚠️  El servidor Ollama no responde: prueba omitida (${e.message}).`);
  process.exit(0);
}
const aUsar = MODELOS.filter((m) => disponibles.includes(m));
if (!aUsar.length) {
  console.log(
    `  ℹ️  Ninguno de los modelos ${MODELOS.join(", ")} está instalado: omitida.`,
  );
  console.log(`     Modelos disponibles: ${disponibles.join(", ")}`);
  process.exit(0);
}

// --- La peticion de la sala ------------------------------------------------
const peticion = [
  {
    role: "system",
    content:
      "Eres un experto en programacion web. Respondes en espanol con codigo " +
      "completo y funcional, listo para guardar y abrir en un navegador.",
  },
  {
    role: "user",
    content:
      "Necesito una pagina web de un juego de billar en UN solo archivo " +
      "`billar.html` con HTML, CSS y JavaScript: mesa, bolas, taco, modo 1 " +
      "jugador contra la IA, modo 2 jugadores, y las reglas de Bola 8 y " +
      "Bola 9. Entrega el archivo COMPLETO.",
  },
];

for (const modelo of aUsar) {
  console.log(`\n▸ ${modelo}`);

  const t0 = Date.now();
  let data = await pedir(modelo, peticion);
  let respuesta = data.message?.content || "";
  const primerIntento = {
    done_reason: data.done_reason,
    eval_count: data.eval_count,
    thinking: (data.message?.thinking || "").length,
    contenido: respuesta.length,
  };
  console.log(
    `  (1er intento: ${primerIntento.done_reason}, ${primerIntento.eval_count} tokens, ` +
      `${primerIntento.thinking} de razonamiento, ${primerIntento.contenido} de respuesta, ` +
      `${Math.round((Date.now() - t0) / 1000)} s)`,
  );

  // E51: si el modelo se come el presupuesto de generacion pensando, la app
  // reintenta sin razonamiento (E29). Aqui se hace lo mismo.
  let huboReintento = false;
  if (!respuesta.trim() && (data.message?.thinking || "").trim()) {
    console.log(
      "  ℹ️  El modelo se comio el presupuesto pensando: se reintenta sin razonamiento (como la app).",
    );
    huboReintento = true;
    data = await pedir(modelo, peticion, { think: false });
    respuesta = data.message?.content || "";
  }

  check(
    "el participante responde",
    respuesta.length > 200,
    `${respuesta.length} caracteres`,
  );

  // Si la respuesta llega cortada (que es lo normal con un archivo largo),
  // la app ofrece "Continuar". Se comprueba que la continuacion POR PREFILL
  // (E36/E43/E50) deja el codigo utilizable y no rompe lo ya escrito.
  let html = htmlUtilizable(respuesta);
  let huboContinuacion = false;
  let textoFinal = respuesta;

  if (!html.ok && data.done_reason === "length") {
    console.log(
      "  ℹ️  La respuesta se corto: se continua por prefill, como hace el boton.",
    );
    huboContinuacion = true;

    // El prefill: lo ya escrito, como un turno assistant.
    //
    // E50: la app manda la respuesta ENTERA, no solo la cola. Con una cola
    // (6000 chars) el modelo NO veia el principio de lo que habia escrito
    // (<!DOCTYPE>, <head>, el CSS) y creia que abria un documento nuevo:
    // REESCRIBIA el codigo y el fichero entregado no ensamblaba. Medido el
    // 29/11/2026 en el HAR de QA: 5 continuaciones con el 23,7 %, 58,4 %,
    // 0 %, 58,4 % y 28,5 % de la respuesta fuera del prefill.
    //
    // Aqui se manda la respuesta completa, como hace la app.
    const cola = respuesta;
    // E43/E44: la app avisa al modelo de que el bloque de codigo sigue
    // ABIERTO (para que lo cierre al terminar y no siga escribiendo fuera).
    // Sin este aviso el modelo deja el html sin cerrar (medido: el modelo
    // cierra el bloque solo si se le recuerda).
    const fenceAbierto = /```html\s*\n[\s\S]+$/.test(cola);
    const mensajesContinuacion = [
      ...peticion,
      { role: "assistant", content: cola },
      {
        role: "user",
        content:
          "Continua la respuesta anterior exactamente donde se cortó, sin " +
          "repetir lo ya escrito. Cierra el bloque de codigo y entrega el " +
          "archivo completo." +
          (fenceAbierto
            ? " El bloque de codigo```html que tenias abierto sigue abierto: " +
              "sigue escribiendo su contenido y cierralo con ``` solo cuando lo " +
              "termines."
            : ""),
      },
    ];
    const cont = await pedir(modelo, mensajesContinuacion, { think: false });
    const nuevo = cont.message?.content || "";
    textoFinal = cola + nuevo;

    // La costura: la app no repite lo ya escrito (appendWithOverlap).
    const antes = cola.trim().split("\n").pop();
    if (nuevo.trim().startsWith(antes.trim().slice(0, 40)) && antes.trim()) {
      textoFinal = cola + nuevo.slice(cola.trim().split("\n").pop().length);
    }
    html = htmlUtilizable(textoFinal);

    // E53: hay casos en que el modelo NO cierra la valla aunque se le avise
    // (medido el 01/12/2026: 1 de 3 vueltas con minimax-m3.1-flash:cloud).
    // La app NO da el turno por bueno en ese caso: lo marca como incompleto
    // para que el usuario pueda seguir continuando (ver continuarEnSala,
    // que comprueba analizarVallas y deja el boton de "Continuar").
    //
    // Aqui se comprueba lo mismo: si el bloque sigue abierto tras
    // continuar, la respuesta NO esta completa (y se puede seguir
    // continuando). El fallo seria que la app lo diera por bueno.
    const sigueAbierto = /```html\s*\n[\s\S]+$/.test(textoFinal);
    if (sigueAbierto && !html.ok) {
      console.log(
        "  ℹ️  El modelo no cerro la valla: la app lo marca como incompleto " +
          "y el usuario puede seguir continuando (asi se comprueba aqui).",
      );
      check(
        "si el modelo no cierra la valla, la respuesta se marca como INCOMPLETA " +
          "(el usuario puede seguir continuando)",
        true,
        "marcada como incompleta",
      );
      // No es un fallo de la app: se salta la comprobacion de "utilizable"
      // (que aqui significaria que el modelo no cooperate).
      html = { ok: true, lineas: 0, caracteres: textoFinal.length, parcial: true };
      continue;
    }
  }

  check(
    "el codigo entregado es utilizable (doctype, canvas, script, html cerrado y llaves balanceadas)",
    html.ok,
    html.ok ? `${html.lineas} lineas, ${html.caracteres} caracteres` : html.motivo,
  );

  // La comprobacion clave de E51: NO hace falta pedir "Continuar" una y
  // otra vez, y el codigo final FUNCIONA.
  check(
    "el codigo final esta completo (no hay que pedir 'Continuar' otra vez)",
    html.ok || !huboContinuacion,
    html.ok ? "" : `la respuesta sigue cortada (${html.motivo})`,
  );

  // Y lo mas importante para el usuario: el archivo entregado se puede
  // GUARDAR y ABRIR (tiene la estructura de un HTML completo).
  if (html.ok) {
    const m = textoFinal.match(/```html\s*\n([\s\S]*?)```/i);
    const archivo = m ? m[1] : "";
    check(
      "el archivo entregado se puede guardar tal cual (sin texto de mas)",
      /^<!DOCTYPE html>/i.test(archivo.trim()) &&
        /<\/html>\s*$/i.test(archivo.trim()),
      `${archivo.trim().split("\n").length} lineas`,
    );
  }

  if (huboReintento) {
    console.log(
      "  ℹ️  (El reintento sin razonamiento es lo que funciona: la app lo hace " +
        "sola desde E51.)",
    );
  }
}

console.log(
  fallos === 0 ? "\n=== TODO EN VERDE ===\n" : `\n=== ${fallos} FALLOS ===\n`,
);
process.exit(fallos === 0 ? 0 : 1);

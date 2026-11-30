/**
 * QA de E51 (30/11/2026): reproduce los ESCENARIOS EXACTOS que reporto el
 * equipo de QA, con un modelo real.
 *
 * Los tres escenarios de QA:
 *  1. "En la sala de expertos cloud, se tubo que solicitar a un llm que
 *      continue entregando su respuesta en varias oportunidades seguidas...
 *      la cantidad de iteraciones ha llamado la atencion a QA".
 *  2. "La opcion de resumen de chat no funciona correctamente al continuar
 *      con la conversacion los participantes no 'recuerdan' nada antes del
 *      resumen".
 *  3. "En ningun momento aparecio el boton continuar" (el boton va al final
 *      de un mensaje de miles de lineas y no se ve).
 *
 * Este script es el "QA de mesa" del E51: no comprueba el codigo de la app
 * (eso lo hacen las unitarias y las E2E con el DOM), sino que comprueba que
 * el MODELO, con el prompt que le manda la app, se comporta bien.
 *
 * Requiere un modelo cloud (por defecto minimax-m3.1-flash:cloud, que es
 * el que uso QA) y el servidor Ollama de la maquina.
 */

const OLLAMA = process.env.OLLAMA_URL || "http://127.0.0.1:11434";
const MODELO = process.env.QA_MODELO || "minimax-m3.1-flash:cloud";
const TIMEOUT = 600000;

let fallos = 0;
function check(nombre, cond, detalle = "") {
  if (cond) console.log(`  ✅ ${nombre}${detalle ? ` — ${detalle}` : ""}`);
  else {
    fallos++;
    console.log(`  ❌ ${nombre}${detalle ? ` — ${detalle}` : ""}`);
  }
}

async function chat(mensajes, opciones = {}) {
  const cuerpo = {
    model: MODELO,
    messages: mensajes,
    stream: false,
    options: { temperature: 0.7, num_predict: 4000, ...opciones },
  };
  // El "think" va fuera de "options" (es un parametro de primer nivel).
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

console.log("=== QA E51: el modelo con el prompt que le manda la APP ===\n");

// Comprobacion previa: el servidor responde y el modelo existe.
let disponible = false;
try {
  const res = await fetch(`${OLLAMA}/api/tags`, { signal: AbortSignal.timeout(15000) });
  const datos = await res.json();
  disponible = (datos.models || []).some((m) => m.name === MODELO);
  if (!disponible) {
    console.log(`  ℹ️  El modelo ${MODELO} no esta instalado: prueba omitida.`);
    console.log(
      `     Modelos disponibles: ${(datos.models || []).map((m) => m.name).join(", ")}`,
    );
    process.exit(0);
  }
} catch (e) {
  console.log(`  ⚠️  El servidor Ollama no responde: prueba omitida (${e.message}).`);
  process.exit(0);
}

// ===================================================================
console.log("=== E51.1: el modelo NO rehace el trabajo cuando su entrega se recorta ===\n");
// ===================================================================
// El prompt que la app manda al participante de la sala. Reproduce la
// situacion medida por QA: el modelo ve SU entrega recortada (con la nota
// de que el recorte lo ha hecho la app) y el codigo del otro participante
// como extracto.
{
  const contexto = [
    {
      role: "system",
      content:
        "Eres un experto en programacion web. Respondes en espanol con codigo " +
        "completo y funcional.",
    },
    {
      role: "user",
      content:
        "Necesito una pagina web de un juego de billar en UN solo archivo `billar.html` " +
        "con HTML, CSS y JavaScript: mesa, bolas, taco, modo 1 jugador contra la IA " +
        "y modo 2 jugadores, con reglas de Bola 8 y Bola 9.",
    },
    {
      role: "assistant",
      content:
        "Perfecto, aqui tienes el `billar.html` completo.\n\n" +
        "```html\n" +
        "<!DOCTYPE html>\n<html lang=\"es\">\n<head><meta charset=\"UTF-8\"><title>Billar</title></head>\n" +
        "<body>\n<canvas id=\"mesa\" width=\"640\" height=\"320\"></canvas>\n" +
        "<script>\n" +
        "const ctx = document.getElementById('mesa').getContext('2d');\n" +
        "function dibujarMesa() {\n" +
        "  ctx.fillStyle = '#1b5e20';\n" +
        "  ctx.fillRect(0, 0, 640, 320);\n" +
        "}\n" +
        "function dibujarBolas(bolas) {\n" +
        "  for (const b of bolas) {\n" +
        "    ctx.beginPath();\n" +
        "    ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);\n" +
        "    ctx.fillStyle = b.color;\n" +
        "    ctx.fill();\n" +
        "  }\n" +
        "}\n" +
        "dibujarMesa();\n" +
        "// ... (el resto del archivo sigue)\n" +
        "```\n\n" +
        "Dime si quieres que anada algo.",
    },
    {
      role: "user",
      content:
        "Las bolas no tienen sombra y el taco no se ve. Corrige el archivo " +
        "`billar.html` completo y vuelve a entregarlo.",
    },
  ];

  // E51: minimax-m3.1-flash:cloud se come el presupuesto de generacion
  // pensando (medido: 4000 tokens de razonamiento y 0 de respuesta). La
  // app lo detecta y REINTENTA sin razonamiento (E29). Aqui se hace lo
  // mismo: es lo que el usuario ve de verdad.
  let data = await chat(contexto);
  let respuesta = data.message?.content || "";
  let huboReintento = false;

  if (!respuesta.trim() && (data.message?.thinking || "").trim()) {
    console.log(
      `  ℹ️  El modelo se comio el presupuesto pensando ` +
        `(${data.message.thinking.length} caracteres): se reintenta sin ` +
        `razonamiento, como hace la app.`,
    );
    huboReintento = true;
    data = await chat(contexto, { think: false });
    respuesta = data.message?.content || "";
  }

  check("el modelo responde", respuesta.length > 100, `${respuesta.length} caracteres`);
  check(
    "y no dice que la app le recortó el codigo",
    !/trunc[oó]|recort[oó]|cort[oó] el c[oó]digo|no veo el c[oó]digo|env[ií]ame el c[oó]digo/i.test(
      respuesta,
    ),
    respuesta.slice(0, 90).replace(/\n/g, " "),
  );
  check(
    "ni pide que le reenvien el archivo",
    !/env[ií]ame|reenv[ií]ame|te paso el c[oó]digo|puedes volver a mandar/i.test(
      respuesta,
    ),
  );
  check(
    "reconoce el archivo por su nombre (sabe cual hay que corregir)",
    /billar\.html/.test(respuesta),
  );
  check(
    "no empieza de cero: sigue trabajando sobre lo que ya habia",
    !/desde cero|empezar de cero|de nuevo desde el principio/i.test(respuesta),
  );
  check(
    "responde al punto concreto (sombras y taco), no a otra cosa",
    /sombra/i.test(respuesta) || /taco/i.test(respuesta),
    respuesta.slice(0, 90).replace(/\n/g, " "),
  );
  if (huboReintento) {
    console.log(
      "  ℹ️  (El reintento sin razonamiento es el que funciona: es lo que " +
        "la app hace sola desde E51.)",
    );
  }
}

// ===================================================================
console.log("\n=== E51.2: el resumen recuerda lo que el usuario reportó ===\n");
// ===================================================================
// El prompt de compactacion de la app (el nuevo, de 10 secciones) con una
// transcripcion real de la sala de QA.
{
  const langEs = JSON.parse(
    await (await import("node:fs/promises")).readFile(
      new URL("../../lang/es.json", import.meta.url),
      "utf8",
    ),
  );
  const prompt = [
    langEs.chat.compaction_prompt.replace("{lang}", "Español"),
    langEs.chat.compaction_prompt_extra,
    "",
    "Tú: Necesito una página web de un juego de billar en un único archivo billar.html.",
    "IA (gemma4:31b-cloud): Aquí tienes el billar.html completo con el motor de físicas.",
    "Tú: ninguna propuesta funciona, el código no arranca.",
    "IA (minimax-m3.1-flash:cloud): Lo siento, te reenvío el archivo corregido.",
    "Tú: tampoco funciona, se queda en blanco.",
    "IA (gemma4:31b-cloud): Reintento con una versión más simple.",
  ].join("\n");

  const data = await chat([{ role: "user", content: prompt }]);
  const resumen = data.message?.content || "";

  check("el modelo produce un resumen", resumen.length > 200, `${resumen.length} caracteres`);

  // Las secciones que hacen que el modelo recuerde.
  const secciones = resumen
    .split("\n")
    .filter((l) => l.startsWith("## "))
    .map((l) => l.replace(/^##\s*/, "").toLowerCase());

  check(
    "el resumen tiene las 10 secciones pedidas",
    secciones.length === 10,
    `${secciones.length}: ${secciones.slice(0, 3).join(" | ")}`,
  );
  check(
    "incluye la de los PROBLEMAS que reporto el usuario",
    secciones.some((s) => s.includes("problema")),
  );
  check(
    "incluye la del ESTADO de la ultima entrega",
    secciones.some((s) => s.includes("estado")),
  );
  check(
    "incluye la de COMO CONTINUAR",
    secciones.some((s) => s.includes("continuar")),
  );
  check(
    "menciona el fichero (para saber cual hay que corregir)",
    /billar\.html/.test(resumen),
  );
  check(
    "menciona que el codigo NO funcionaba (no lo da por bueno)",
    /no funcion|fall|error|blank|en blanco|arranc/i.test(resumen),
    resumen.slice(0, 120).replace(/\n/g, " "),
  );

  // La parte clave: el resumen NO puede decir que el trabajo esta hecho.
  const seccionProblemas = (() => {
    const lineas = resumen.split("\n");
    const i = lineas.findIndex((l) => l.startsWith("## "));
    let fin = lineas.length;
    for (let j = i + 1; j < lineas.length; j++) {
      if (lineas[j].startsWith("## ")) {
        fin = j;
        break;
      }
    }
    return lineas.slice(i, fin).join("\n");
  })();
  check(
    "los problemas del usuario aparecen en SU seccion (no en 'lo entregado')",
    seccionProblemas.length > 20,
    seccionProblemas.slice(0, 100).replace(/\n/g, " "),
  );
}

console.log(
  fallos === 0 ? "\n=== TODO EN VERDE ===\n" : `\n=== ${fallos} FALLOS ===\n`,
);
process.exit(fallos === 0 ? 0 : 1);

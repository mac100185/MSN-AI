/**
 * E72 (QA): el mensaje NO puede desaparecer cuando llega el resaltador.
 *
 * QUE COMPRUEBA Y POR QUE:
 *
 *   Cuando el motor de resaltado (tree-sitter o shiki) termina de cargar,
 *   la app repinta el chat entero para que el bloque salga con el resaltado
 *   bueno. Ese repintado pasa por el mismo camino que el render final del
 *   streaming.
 *
 *   La QA reporto: "sevia por unos segundos que el llm terminaba su
 *   respuesta, se pintaba en el chat, pero luego esta desaparecia".
 *
 *   Este test hace el ciclo COMPLETO (streaming -> render final ->
 *   repintado por el resaltador) y comprueba que el mensaje sigue ahi
 *   con su contenido, sus palabras clave pintadas y su bloque de codigo.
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
const detalle = [];
function check(nombre, cond, info = "") {
  if (cond) {
    console.log(`  ✅ ${nombre}${info ? ` — ${info}` : ""}`);
  } else {
    fallos++;
    detalle.push(`${nombre}${info ? ` — ${info}` : ""}`);
    console.log(`  ❌ ${nombre}${info ? ` — ${info}` : ""}`);
  }
}

const chrome = launchChrome();
if (!chrome) {
  console.log("⚠️  No se encontro Chrome: la prueba se salta.");
  process.exit(0);
}

try {
  const cdp = await connect(await findTarget());
  await cdp.send("Page.navigate", { url: APP_URL });
  await waitForAppReady(cdp);

  console.log("\n=== A) el ciclo completo: streaming -> final -> repintado ===");
  const ciclo = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const id = "qa-e72-ciclo-" + Date.now();
    const CODIGO = [
      "const total = 0;",
      "function sumar(a, b) {",
      "  // suma dos numeros",
      "  return a + b;",
      "}",
      "class Caja { constructor() { this.valor = 1; } }",
      "console.log(sumar(total, 2));",
    ].join("\\n");
    const RESPUESTA = "Aqui esta el codigo:\\n\\n\\\`\\\`\\\`javascript\\n" + CODIGO + "\\n\\\`\\\`\\\`\\n\\nListo.";

    const chat = {
      id, type: "chat", isExpertRoom: false, title: "QA E72 ciclo",
      titleManuallySet: true, date: new Date().toISOString(),
      model: (app.availableModels[0] || {}).name,
      messages: [], attachments: [],
    };
    app.chats.unshift(chat);
    app.saveChats();
    app.selectChat(id);
    await new Promise(r => setTimeout(r, 300));

    // 1) El mensaje del usuario.
    chat.messages.push({
      type: "user", content: "dame el codigo", timestamp: new Date().toISOString(),
    });

    // 2) El mensaje de la IA, con el texto CRECIENDO (como en el
    // streaming). Se va a por partes para que el troceo entre en juego.
    const ai = {
      type: "ai", content: "", timestamp: new Date().toISOString(),
      model: chat.model,
    };
    chat.messages.push(ai);
    app.respondingChats.add(id);

    const partes = RESPUESTA.split(/(?<=\\n)/);
    for (const parte of partes) {
      ai.content += parte;
      app.accumulatedResponses[id] = ai.content;
      app.scheduleStreamUpdate(chat);
      await new Promise(r => setTimeout(r, 40));
    }
    await new Promise(r => setTimeout(r, 400));

    const durante = document.querySelectorAll(".message").length;
    const contenidoDurante = document.querySelectorAll(".message-content");
    const textoDurante = contenidoDurante.length ?
      contenidoDurante[contenidoDurante.length - 1].textContent : "";

    // 3) El turno termina: el render final.
    app.respondingChats.delete(id);
    app.updateFinalMessage(chat);
    await new Promise(r => setTimeout(r, 300));

    const trasFinal = document.querySelectorAll(".message").length;
    const contenidoFinal = document.querySelectorAll(".message-content");
    const textoTrasFinal = contenidoFinal.length ?
      contenidoFinal[contenidoFinal.length - 1].textContent : "";

    // 4) Llega el motor de resaltado: se repintan los bloques.
    await app.cargarResaltadorTreesitter("javascript");
    // Se cuenta quantos renders COMPLETOS se hacen: el arreglo es que no
    // se haga ninguno (el chat no se vacia).
    let rendersCompletos = 0;
    const renderOriginal = app.renderMessages.bind(app);
    app.renderMessages = function (c) { rendersCompletos++; return renderOriginal(c); };
    app.repintarPorResaltador("javascript");
    await new Promise(r => setTimeout(r, 600));
    app.renderMessages = renderOriginal;

    const trasRepintado = document.querySelectorAll(".message").length;
    const contenido = document.querySelectorAll(".message-content");
    const textoTrasRepintado = contenido.length ?
      contenido[contenido.length - 1].textContent : "";
    const clases = [...document.querySelectorAll(".message-content .hljs-keyword")].length;

    return {
      durante, trasFinal, trasRepintado,
      largoDurante: textoDurante.length,
      largoTrasFinal: textoTrasFinal.length,
      largoTrasRepintado: textoTrasRepintado.length,
      largoEnDatos: String(ai.content || "").length,
      palabrasClave: clases,
      hayPre: !!document.querySelector(".message-content pre code"),
      rendersCompletos,
    };
  })()`);

  console.log(
    `  (mensajes: ${ciclo.durante} -> ${ciclo.trasFinal} -> ${ciclo.trasRepintado})`,
  );
  console.log(
    `  (texto en pantalla: ${ciclo.largoDurante} -> ${ciclo.largoTrasFinal} -> ${ciclo.largoTrasRepintado}; en los datos: ${ciclo.largoEnDatos})`,
  );

  check(
    "el mensaje se ve mientras se escribe",
    ciclo.largoDurante > 50,
    `${ciclo.largoDurante} chars`,
  );
  check(
    "el mensaje sigue ahi tras el render final",
    ciclo.largoTrasFinal > 50,
    `${ciclo.largoTrasFinal} chars`,
  );
  check(
    "EL MENSAJE NO DESAPARECE tras el repintado del resaltador",
    ciclo.largoTrasRepintado > 50,
    `${ciclo.largoTrasRepintado} chars (en los datos: ${ciclo.largoEnDatos})`,
  );
  check(
    "no se pierde ningun mensaje al repintar",
    ciclo.trasRepintado === ciclo.trasFinal,
    `${ciclo.trasFinal} -> ${ciclo.trasRepintado}`,
  );
  check(
    "las palabras clave quedan pintadas",
    ciclo.palabrasClave > 0,
    `${ciclo.palabrasClave} palabras clave`,
  );
  check(
    "el bloque de codigo sigue ahi",
    ciclo.hayPre,
  );
  check(
    "el repintado NO rehace el chat entero (si no, el chat se vacia)",
    ciclo.rendersCompletos === 0,
    `${ciclo.rendersCompletos} renders completos`,
  );

  console.log("\n=== B) con un bloque de codigo SIN CERRAR ===");
  const abierto = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const id = "qa-e72-abierto-" + Date.now();
    const CODIGO = [
      "const total = 0;",
      "function sumar(a, b) {",
      "  return a + b;",
      "}",
      "<script>",
      '"use strict";',
      "/* un comentario que no se cierra",
    ].join("\\n");
    const chat = {
      id, type: "chat", isExpertRoom: false, title: "QA E72 abierto",
      titleManuallySet: true, date: new Date().toISOString(),
      model: (app.availableModels[0] || {}).name,
      messages: [], attachments: [],
    };
    app.chats.unshift(chat);
    app.saveChats();
    app.selectChat(id);
    await new Promise(r => setTimeout(r, 300));

    chat.messages.push({
      type: "user", content: "dame el codigo", timestamp: new Date().toISOString(),
    });
    const ai = {
      type: "ai", content: "Aqui:\\n\\n\\\`\\\`\\\`javascript\\n" + CODIGO,
      timestamp: new Date().toISOString(), model: chat.model,
    };
    chat.messages.push(ai);
    app.renderMessages(chat);
    await new Promise(r => setTimeout(r, 300));

    const c1 = document.querySelectorAll(".message-content");
    const antes = c1.length ? c1[c1.length - 1].textContent.length : 0;

    await app.cargarResaltadorTreesitter("javascript");
    app.repintarPorResaltador("javascript");
    await new Promise(r => setTimeout(r, 500));

    const c2 = document.querySelectorAll(".message-content");
    const despues = c2.length ? c2[c2.length - 1].textContent.length : 0;
    return { antes, despues, enDatos: ai.content.length };
  })()`);

  check(
    "un bloque sin cerrar NO hace desaparecer el mensaje",
    abierto.despues > 50 && abierto.despues === abierto.antes,
    `${abierto.antes} -> ${abierto.despues} (datos: ${abierto.enDatos})`,
  );

  await cdp.send("Browser.close").catch(() => {});
} catch (e) {
  fallos++;
  console.log(`  ❌ fallo de la prueba: ${e && e.message ? e.message : e}`);
} finally {
  try {
    chrome.kill("SIGKILL");
  } catch {
    /* ya estaba muerto */
  }
}

console.log("\n" + "=".repeat(60));
if (fallos) {
  console.log(`❌ ${fallos} comprobaciones fallidas:`);
  for (const d of detalle) console.log(`   - ${d}`);
  process.exit(1);
}
console.log("✅ el mensaje no desaparece");
process.exit(0);

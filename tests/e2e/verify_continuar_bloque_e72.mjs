/**
 * E72 (QA): el ciclo de "Continuar" con un bloque de codigo mal terminado.
 *
 * QUE COMPRUEBA Y POR QUE:
 *
 *   El 09/12/2026 la QA reporto (todo con modelos SOLO en la nube):
 *
 *     - "En las salas individuales, se tuvo que solicitar a un LLM que
 *       continuara entregando su respuesta en varias oportunidades seguidas,
 *       al final termino de entregar su propuesta de codigo el cual NO
 *       funciono".
 *
 *   Los registros taught la causa exacta:
 *
 *     1. El modelo entrego un fichero cuyo COMENTARIO DE BLOQUE quedaba
 *        abierto ("/*" sin su cierre) y cuya VALLA de markdown tampoco
 *        cerraba.
 *     2. La app lo aviso ("el bloque de codigo no se cierra") y ofrecio
 *        "Continuar".
 *     3. Pero el PARSER de sintaxis (que revisa el CONTENIDO del bloque,
 *        no si la valla que lo envuelve esta cerrada) dijo "el codigo esta
 *        bien" y RETIRO el aviso: el usuario se quedaba con un fichero
 *        roto y sin ninguna pista.
 *     4. Al pulsar "Continuar", el prefill que recibia el modelo terminaba
 *        DENTRO del comentario abierto, y el mensaje del usuario quedaba
 *        tragado en el historial: el modelo reescribia el fichero entero
 *        desde el principio y volvia a terminar con el comentario abierto.
 *
 *   Aqui se comprueba el ciclo entero: que el aviso NO se retire, que el
 *   comentario se cierre solo y que el prefill que se manda al modelo no
 *   tenga el comentario abierto.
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

  console.log("\n=== A) el comentario abierto se cierra al guardar ===");
  const cierra = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const CODIGO = [
      "<script>",
      '"use strict";',
      "/* ==============================================================",
      "   COMANDOS (1988, Pyro Studios) - Remake web",
      "   ============================================================== */",
      "",
      "/*",
    ].join("\\n");
    // El caso REAL: la valla de markdown tambien esta abierta (3
    // backticks), asi que el texto tiene una "cadena" sin cerrar.
    const SIN_CERRAR = "Aqui esta el codigo:\\n\\n\\\`\\\`\\\`html\\n" + CODIGO;
    const CERRADO = app.cerrarComentarioAbiertoEnTexto(SIN_CERRAR);
    return {
      detectado: app.detectarComentarioAbierto(SIN_CERRAR),
      detectadoSinValla: app.detectarComentarioAbierto(CODIGO),
      cerrado: CERRADO,
      sigueAbierto: app.detectarComentarioAbierto(CERRADO),
      longitud: SIN_CERRAR.length,
    };
  })()`);

  check(
    "el comentario abierto se detecta (con la valla abierta)",
    cierra.detectado === true,
  );
  check(
    "el comentario abierto se detecta (sin valla)",
    cierra.detectadoSinValla === true,
  );
  check(
    "el comentario se cierra",
    cierra.sigueAbierto === false,
    JSON.stringify(cierra.cerrado.slice(-16)),
  );

  console.log("\n=== B) el aviso NO lo retira el parser ===");
  const aviso = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const id = "qa-e72-aviso-" + Date.now();
    const chat = {
      id, type: "chat", isExpertRoom: false, title: "QA E72 aviso",
      titleManuallySet: true, date: new Date().toISOString(),
      model: (app.availableModels[0] || {}).name,
      messages: [], attachments: [],
    };
    app.chats.unshift(chat);
    app.saveChats();
    app.selectChat(id);
    await new Promise(r => setTimeout(r, 300));

    // El texto tal cual lo entrego la QA: la valla ABIERTA y el comentario
    // de bloque abierto.
    const CONTENIDO = [
      "# COMANDOS",
      "",
      "Aqui tienes el juego:",
      "",
      "\\\`\\\`\\\`html",
      "<!DOCTYPE html>",
      "<html><head><script>",
      '"use strict";',
      "/* ==========================================",
      "   COMANDOS (1988, Pyro Studios)",
      "   ========================================== */",
      "",
      "/*",
    ].join("\\n");

    chat.messages.push({
      type: "user", content: "elabora el juego", timestamp: new Date().toISOString(),
    });
    const ai = {
      type: "ai", content: CONTENIDO, timestamp: new Date().toISOString(),
      model: chat.model,
    };
    chat.messages.push(ai);

    // Lo que hace la app cuando el stream termina.
    const analisis = app.detectarCodigoIncompleto(CONTENIDO);

    // El mensaje queda marcado como la app lo marca.
    ai.truncated = true;
    ai.truncatedReason = "codigo-incompleto";
    ai.truncatedCodigo = {
      bloque: analisis.bloque,
      detalle: analisis.detalle,
      fila: 0, columna: 0,
      vallaSinCerrar: !!analisis.vallaSinCerrar,
      codigo: analisis.codigo || "",
      lenguaje: analisis.lenguaje || "",
      abierto: false,
    };
    ai.truncatedNotice = "El codigo entregado esta incompleto";

    // El parser: con el bloque HTML el contenido esta "bien", asi que su
    // veredicto no tiene error. Lo que se comprueba es que el aviso de
    // "la valla no cierra" NO se retire.
    const veredicto = await app.revisarCodigoConParser(CONTENIDO);
    await app._aplicarAnalisisSintaxis(chat, ai, CONTENIDO);
    const despues = {
      truncado: ai.truncated,
      motivo: ai.truncatedReason || "",
      vallaSinCerrar: !!(ai.truncatedCodigo && ai.truncatedCodigo.vallaSinCerrar),
    };
    return { analisis, veredicto, despues };
  })()`);

  check(
    "la app detecta que el bloque no cierra",
    aviso.analisis && aviso.analisis.incompleto === true,
    aviso.analisis ? aviso.analisis.detalle : "",
  );
  check(
    "se marca que lo que falta es el CIERRE de la valla",
    !!(aviso.analisis && aviso.analisis.vallaSinCerrar),
  );
  check(
    "el parser NO retira el aviso (el bloque esta bien escrito)",
    aviso.despues.truncado === true,
    `truncated=${aviso.despues.truncado} motivo=${aviso.despues.motivo}`,
  );
  check(
    "el aviso sigue siendo el de la valla",
    aviso.despues.vallaSinCerrar === true,
  );

  console.log("\n=== C) el prefill que se manda al modelo ===");
  const prefill = await cdp.evaluate(`(() => {
    const app = window.msnai;
    // El texto ya guardado (con el comentario cerrado por la app).
    const TEXTO = [
      "<script>",
      '"use strict";',
      "/* =====",
      "   COMANDOS",
      "   ===== */",
      "",
      "/*",
    ].join("\\n");
    const guardado = app.cerrarComentarioAbiertoEnTexto(TEXTO);
    const p = app.buildContinuationPrefill(guardado, 4000);
    return {
      comentarioEnGuardado: app.detectarComentarioAbierto(guardado),
      comentarioEnPrefill: app.detectarComentarioAbierto(p.content),
      avisa: !!p.comentarioAbierto,
      cola: p.content.slice(-30),
    };
  })()`);

  check(
    "el texto guardado no tiene el comentario abierto",
    prefill.comentarioEnGuardado === false,
  );
  check(
    "el PREFILL tampoco (el modelo no escribe dentro del comentario)",
    prefill.comentarioEnPrefill === false,
    JSON.stringify(prefill.cola),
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
console.log("✅ el ciclo de continuar con el bloque mal terminado funciona");
process.exit(0);

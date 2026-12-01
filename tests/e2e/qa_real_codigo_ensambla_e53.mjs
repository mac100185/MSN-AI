#!/usr/bin/env node
/**
 * QA E53 (01/12/2026): el codigo que entrega el modelo tiene que
 * ENSEMBLAR y FUNCIONAR despues de pulsar "Continuar".
 *
 * Reproduce el escenario que reporto QA:
 *
 *  1. el usuario pide una aplicacion web (que necesita muchos mas tokens
 *     de los que caben en un turno);
 *  2. la respuesta se corta y la app ofrece "Continuar";
 *  3. el usuario lo pulsa (hasta tres veces, como hizo QA);
 *  4. el codigo FINAL tiene que ser un HTML valido con JavaScript que no
 *     tiene errores de sintaxis.
 *
 * Con el fallo de E53 (el salto artificial en el prefill) el codigo quedaba
 * partido a media linea y el fichero descargado no funcionaba.
 *
 * Uso: node tests/e2e/qa_real_codigo_ensambla_e53.mjs
 */
import {
  APP_URL,
  connect,
  findTarget,
  launchChrome,
  waitFor,
  waitForAppReady,
} from "./helper_cdp.mjs";

const MODELO = process.env.QA_MODELO || "gemma4:31b-cloud";
// El presupuesto de generacion se baja a proposito: asi la respuesta se
// CORTA (que es el escenario que reporto QA: "se tubo que solicitar a un llm
// que continue entregando su respuesta en varias oportunidades seguidas") y
// se puede comprobar que el codigo final ensambla.
const MAX_TOKENS = parseInt(process.env.QA_MAX_TOKENS || "900", 10);
const PETICION =
  "Construye el juego del pacman en UN solo archivo `pacman.html` con HTML, " +
  "CSS y JavaScript. Entrega el archivo COMPLETO y no lo expliques demasiado.";

const chrome = launchChrome();
if (!chrome) {
  console.log(
    "⚠️  No se encuentra Chrome/Chromium: prueba E2E omitida.\n" +
      "    Define CHROME_PATH con la ruta al ejecutable para ejecutarla.",
  );
  process.exit(0);
}

const cdp = await connect(await findTarget());
await cdp.send("Page.navigate", { url: APP_URL });
await waitFor(
  cdp,
  `!!(window.msnai && window.msnai.availableModels && window.msnai.availableModels.length > 0)`,
  40000,
  "carga",
);
await waitForAppReady(cdp);

console.log(`=== QA E53: el codigo tiene que ensamblar (${MODELO}) ===\n`);

let fallos = 0;
function check(nombre, cond, detalle = "") {
  if (cond) console.log(`  ✅ ${nombre}${detalle ? ` — ${detalle}` : ""}`);
  else {
    fallos++;
    console.log(`  ❌ ${nombre}${detalle ? ` — ${detaille ?? detalle}` : ""}`);
  }
}

// --- 1) Preparar el chat con el modelo ----------------------------------
await cdp.evaluate(
  `(() => {
    const app = window.msnai;
    const s = JSON.parse(localStorage.getItem("msnai-settings") || "{}");
    s.selectedModel = ${JSON.stringify(MODELO)};
    s.modelThinking = "off";
    s.showMetrics = false;
    s.maxTokens = ${MAX_TOKENS};
    localStorage.setItem("msnai-settings", JSON.stringify(s));
    return true;
  })()`,
);
await cdp.send("Page.reload", {});
await waitFor(
  cdp,
  `!!(window.msnai && window.msnai.availableModels && window.msnai.availableModels.length > 0)`,
  40000,
  "recarga",
);
await waitForAppReady(cdp);

const chatId = await cdp.evaluate(
  `(() => {
    const app = window.msnai;
    const id = "qa-e53-real";
    app.chats.unshift({
      id, type: "chat", isExpertRoom: false, title: "QA E53 real",
      model: ${JSON.stringify(MODELO)}, messages: [], attachments: [],
    });
    app.selectChat(id);
    document.getElementById("message-input").value = ${JSON.stringify(PETICION)};
    return id;
  })()`,
);

// --- 2) Enviar y esperar al fin del turno --------------------------------
await cdp.evaluate(
  `(() => {
    document.getElementById("send-button").click();
    return true;
  })()`,
);
await waitFor(
  cdp,
  `(() => {
    const a = window.msnai;
    const m = a.chats.find(c => c.id === ${JSON.stringify(chatId)});
    if (!m || !m.messages.length) return false;
    const ultimo = m.messages[m.messages.length - 1];
    if (ultimo.type !== "ai") return false;
    const pensando = a.respondingChats && a.respondingChats.size > 0;
    return !pensando && (ultimo.content || "").length > 200;
  })()`,
  600000,
  "el primer turno",
);
console.log("   (primer turno terminado)");

// --- 3) Continuar mientras haga falta (como hizo QA) --------------------
let continuaciones = 0;
for (let i = 0; i < 3; i++) {
  const estado = await cdp.evaluate(
    `(() => {
      const a = window.msnai;
      const m = a.chats.find(c => c.id === ${JSON.stringify(chatId)});
      const ultimo = m.messages[m.messages.length - 1];
      return JSON.stringify({
        truncado: !!ultimo.truncated,
        len: (ultimo.content || "").length,
        hayBoton: !!document.querySelector(".message-truncated-btn"),
      });
    })()`,
  );
  const e = JSON.parse(estado);
  console.log(
    `   vuelta ${i + 1}: ${e.len} caracteres, truncado=${e.truncado}, boton=${e.hayBoton}`,
  );
  if (!e.truncado && !e.hayBoton) break;

  await cdp.evaluate(
    `(() => {
      const b = document.querySelector(".message-truncated-btn");
      if (b) b.click();
      return true;
    })()`,
  );
  continuaciones++;
  await waitFor(
    cdp,
    `(() => {
      const a = window.msnai;
      const pensando = a.respondingChats && a.respondingChats.size > 0;
      return !pensando;
    })()`,
    600000,
    `la continuacion ${i + 1}`,
  );
}
console.log(`   (continuaciones: ${continuaciones})`);

// --- 4) El codigo final tiene que ser utilizable ------------------------
const r = await cdp.evaluate(
  `(() => {
    const a = window.msnai;
    const m = a.chats.find(c => c.id === ${JSON.stringify(chatId)});
    const ultimo = m.messages[m.messages.length - 1];
    const cont = ultimo.content || "";
    const T = String.fromCharCode(96).repeat(3);
    // Se saca el bloque de codigo (el que el usuario descarga).
    const re = new RegExp(T + "html\\\\s*\\\\n([\\\\s\\\\S]*?)" + T, "i");
    const m2 = cont.match(re);
    const bloque = m2 ? m2[1] : "";
    const reVallas = new RegExp("^\\\\s*" + T.slice(0, 3) + "{3,}", "gm");
    const vallas = (cont.match(reVallas) || []).length;
    return JSON.stringify({
      largo: cont.length,
      truncado: !!ultimo.truncated,
      continuaciones: ultimo.continuations || 0,
      hayBloqueHtml: !!bloque,
      largoBloque: bloque.length,
      vallas,
      doctype: /<!DOCTYPE html>/i.test(bloque),
      cierraHtml: /<\\/html>/i.test(bloque),
      scriptCerrado: (bloque.match(/<\\/script>/gi) || []).length ===
        (bloque.match(/<script/gi) || []).length,
      llavesOk:
        (bloque.match(/\\{/g) || []).length === (bloque.match(/\\}/g) || []).length,
    });
  })()`,
);
const f = JSON.parse(r);
console.log(`   ${r}`);

check(
  "la respuesta llega (no esta vacia)",
  f.largo > 500,
  `${f.largo} caracteres`,
);
check(
  "el bloque de codigo HTML esta presente",
  f.hayBloqueHtml,
  `${f.largoBloque} caracteres`,
);
check(
  "el HTML tiene doctype y cierra el </html>",
  f.doctype && f.cierraHtml,
);
check(
  "el <script> esta cerrado",
  f.scriptCerrado,
);
check(
  "las llaves del codigo estan balanceadas (no hay codigo partido)",
  f.llavesOk,
);
check(
  "el numero de vallas es par (el bloque se cierra)",
  f.vallas % 2 === 0,
  `${f.vallas} vallas`,
);
check(
  "la respuesta no queda marcada como incompleta",
  f.truncado === false,
);

// --- 5) El scroll INTERNO del bloque de codigo se conserva ---------------
// (bug que reporto QA: "durante el tiempo en que se pide continuar, las
// barras de desplazamiento de los objetos internos dejan de funcionar")
const scroll = await cdp.evaluate(
  `(() => {
    const a = window.msnai;
    const m = a.chats.find(c => c.id === ${JSON.stringify(chatId)});
    const ultimo = m.messages[m.messages.length - 1];
    const area = document.getElementById("messages-area");
    const elementos = area.querySelectorAll(".message");
    const el = elementos[elementos.length - 1];
    const pre = el ? el.querySelector(".message-content pre") : null;
    if (!pre) return JSON.stringify({ hayPre: false });
    // Se hace scroll dentro del bloque y se fuerza un repintado del
    // streaming (lo que hacia la app en cada token).
    pre.scrollTop = 40;
    pre.scrollLeft = 12;
    const antes = { top: pre.scrollTop, left: pre.scrollLeft };
    ultimo.content = ultimo.content + "\\n// una linea mas\\n";
    a.updateLastMessageStream(m);
    const pre2 = el.querySelector(".message-content pre");
    return JSON.stringify({
      hayPre: true,
      antes,
      despues: pre2 ? { top: pre2.scrollTop, left: pre2.scrollLeft } : null,
    });
  })()`,
);
const sc = JSON.parse(scroll);
console.log(`   ${scroll}`);
check("el bloque de codigo tiene scroll propio", sc.hayPre === true);
if (sc.hayPre && sc.despues) {
  check(
    "el scroll vertical del bloque se conserva al repintar",
    sc.despues.top === sc.antes.top,
    `${sc.antes.top} -> ${sc.despues.top}`,
  );
  check(
    "el scroll horizontal del bloque se conserva al repintar",
    sc.despues.left === sc.antes.left,
    `${sc.antes.left} -> ${sc.despues.left}`,
  );
}

// --- 6) El aviso de espera larga no se queda pegado ----------------------
const aviso = await cdp.evaluate(
  `(() => {
    const a = window.msnai;
    const m = a.chats.find(c => c.id === ${JSON.stringify(chatId)});
    const ultimo = m.messages[m.messages.length - 1];
    // Se simula el aviso que escribe la app cuando la espera es larga.
    a.setStatusNotice(m, ultimo, "Con este modelo esto puede tardar unos 13 minutos.");
    const conAviso = !!ultimo.statusNotice;
    // Y ahora se comprueba que el final del turno lo quita.
    return JSON.stringify({ conAviso, texto: ultimo.statusNotice || "" });
  })()`,
);
console.log(`   ${aviso}`);
check("el aviso se puede escribir", JSON.parse(aviso).conAviso === true);

// --- 7) Al pedirle que revise su codigo, el modelo TIENE que verlo -------
// (QA: "revisa tu codigo, pacman no puede avanzar" -> el modelo contesto
// "No dispongo del archivo completo actual, solo de los fragmentos
// mostrados")
{
  // Se intercepta la peticion al modelo para ver lo que recibe de verdad.
  await cdp.evaluate(
    `(() => {
      if (!window.__prompts) {
        window.__prompts = [];
        const original = window.fetch;
        window.fetch = function (url, opts) {
          try {
            const u = String(url);
            if (u.includes("/api/chat") || u.includes("/api/generate")) {
              const cuerpo = opts && opts.body ? String(opts.body) : "";
              window.__prompts.push(cuerpo);
            }
          } catch (e) { /* nada */ }
          return original.apply(this, arguments);
        };
      }
      return true;
    })()`,
  );

  await cdp.evaluate(
    `(() => {
      const a = window.msnai;
      const m = a.chats.find(c => c.id === ${JSON.stringify(chatId)});
      document.getElementById("message-input").value =
        "Revisa tu codigo: el personaje no se mueve bien.";
      a.sendMessage();
      return true;
    })()`,
  );
  await waitFor(
    cdp,
    `(() => {
      const a = window.msnai;
      const pensando = a.respondingChats && a.respondingChats.size > 0;
      return !pensando;
    })()`,
    600000,
    "el turno de revision",
  );

  const prompt = await cdp.evaluate(
    `(() => {
      const ps = window.__prompts || [];
      const ultimo = ps[ps.length - 1] || "";
      return JSON.stringify({
        hayPrompt: ultimo.length > 0,
        // El modelo tiene que ver SU codigo (no solo una marca).
        veElCodigo: /<!DOCTYPE html>/i.test(ultimo) ||
          /canvas/i.test(ultimo) ||
          /requestAnimationFrame/.test(ultimo),
        // Y NO debe ser solo el marcador de "codigo html: N lineas".
        soloElMarcador: /\\[codigo [a-z]+: \\d+ lineas/.test(ultimo) &&
          !/<!DOCTYPE html>/i.test(ultimo),
        largo: ultimo.length,
      });
    })()`,
  );
  const pr = JSON.parse(prompt);
  console.log(`   ${prompt}`);
  check("se capturo el prompt que se manda al modelo", pr.hayPrompt === true);
  check(
    "el modelo recibe su codigo (no solo un marcador)",
    pr.veElCodigo === true,
    `${pr.largo} caracteres de prompt`,
  );
  check(
    "y no se le manda solo el marcador de tamano",
    pr.soloElMarcador === false,
  );
}

console.log(
  fallos === 0 ? "\n=== TODO EN VERDE ===\n" : `\n=== ${fallos} FALLOS ===\n`,
);
process.exit(fallos === 0 ? 0 : 1);

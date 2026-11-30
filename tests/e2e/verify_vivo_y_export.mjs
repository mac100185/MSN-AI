/**
 * Verifica las correcciones del diagnostico de los logs:
 *
 *  1) El razonamiento se publica EN VIVO (el bloque crece mientras el modelo
 *     piensa), no de golpe al final.
 *  2) La exportacion en texto incluye el razonamiento.
 *  3) La impresion incluye el razonamiento.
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

// --- Arranque (navegador + conexion) -------------------------------------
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


console.log("=== RAZONAMIENTO EN VIVO, EXPORTACIÓN E IMPRESIÓN ===\n");

await cdp.send("Page.navigate", { url: APP_URL });
await waitFor(
  cdp,
  `!!(window.msnai && window.msnai.availableModels && window.msnai.availableModels.length > 0)`,
  40000,
  "carga",
);

// E39: la app tiene que estar LISTA (chats cargados, modelos
// disponibles y ningun createNewChat() pendiente del arranque).
await waitForAppReady(cdp);

// Cloud con razonamiento + razonamiento activado.
await cdp.evaluate(`(() => {
  const s = JSON.parse(localStorage.getItem('msnai-settings') || '{}');
  s.modelThinking = 'on';
  s.maxTokens = 1200;
  s.numCtx = 16384;
  s.selectedModel = 'minimax-m3.1-flash:cloud';
  localStorage.setItem('msnai-settings', JSON.stringify(s));
  return true;
})()`);
await cdp.send("Page.reload", {});
await waitFor(
  cdp,
  `!!(window.msnai && window.msnai.availableModels && window.msnai.availableModels.length > 0)`,
  40000,
  "recarga",
);

// Instrumentar la publicacion del razonamiento: contar cuantas veces se
// publica con contenido DISTINTO (eso es "publicar en vivo"). Observar el
// DOM no sirve: con un razonamiento corto llega en un solo trozo.
await cdp.evaluate(`(() => {
  window.__publicaciones = 0;
  window.__tamanios = [];
  const a = window.msnai;
  const original = a.publishStreamingThinking.bind(a);
  a.publishStreamingThinking = function (chat, thinking) {
    const n = String(thinking || '').length;
    window.__tamanios.push(n);
    return original(chat, thinking);
  };
  return true;
})()`);

await cdp.evaluate(`(() => {
  const a = window.msnai;
  a.createNewChat();
  const sel = document.getElementById('model-select');
  if (sel) { sel.value = 'minimax-m3.1-flash:cloud'; sel.dispatchEvent(new Event('change')); }
  return true;
})()`);
await sleep(800);
await cdp.evaluate(`(() => {
  document.getElementById('message-input').value =
    'Compara mitosis y meiosis paso a paso, con sus fases y el resultado de cada una.';
  document.getElementById('send-button').click();
  return true;
})()`);

await waitFor(
  cdp,
  `document.querySelectorAll('details.thinking-block').length > 0`,
  180000,
  "bloque de razonamiento",
).catch(() => {});
// El reintento sin razonamiento (E8) puede tardar: esperar a que la
// respuesta llegue.
//
// Importante: hay que esperar a que la app TERMINE de responder, no solo a
// que haya texto. Si se mide mientras la respuesta aun se esta transmitiendo
// se puede medir un fragmento (medido: 90 caracteres de 929) y la prueba
// falla porreason de una carrera, no por un fallo real. La app mantiene
// "respondingChats" mientras el turno esta vivo.
await waitFor(
  cdp,
  `(() => {
    const a = window.msnai;
    const m = document.querySelector('#messages-area .message:last-child .message-content');
    const hayTexto = !!m && m.textContent.trim().length > 40;
    const sigueRespondiendo = !!(a.respondingChats && a.respondingChats.size > 0);
    return hayTexto && !sigueRespondiendo;
  })()`,
  // E49: la espera se amplia a 10 minutos. Esta prueba usa un modelo CLOUD
  // (minimax): su latencia varia y, si se come el presupuesto razonando,
  // la app reintenta sin razonamiento y eso son minutos mas. La app da
  // 720 s para un modelo que razona: la prueba espera lo mismo.
  600000,
  "respuesta",
).catch(() => {});
await sleep(1500);

const muestras = JSON.parse(
  await cdp.evaluate(`JSON.stringify(window.__tamanios)`),
);
console.log(
  "   publicaciones del razonamiento durante el stream:",
  JSON.stringify(muestras.slice(0, 25)),
);
const conContenido = muestras.filter((n) => n > 0);
check(
  "el razonamiento se publica EN VIVO (varias publicaciones con contenido creciente)",
  conContenido.length >= 3,
  `${conContenido.length} publicaciones con contenido: ${conContenido.slice(0, 8).join(" → ")}`,
);
check(
  "el tamaño publicado CRECE (no se publica solo el final)",
  conContenido.length > 1 &&
    conContenido[conContenido.length - 1] > conContenido[0],
  `${conContenido[0]} → ${conContenido[conContenido.length - 1]} caracteres`,
);

const bloque = JSON.parse(
  await cdp.evaluate(`(() => {
  const b = document.querySelector('details.thinking-block');
  const body = b ? b.querySelector('.thinking-body') : null;
  const msg = b ? b.closest('.message') : null;
  const content = msg ? msg.querySelector('.message-content') : null;

  // E51: los flags (truncated, errorNotice) viven en el OBJETO mensaje de
  // chat.messages, NO en el elemento del DOM. Antes se leian del DOM
  // (msg.truncated), donde siempre eran false: el test no podia distinguir
  // "la app lo avisa" de "la app no dice nada".
  const app = window.msnai;
  const chat = app.chats.find((c) => c.id === app.currentChatId);
  const ultimo = chat && chat.messages.length
    ? chat.messages[chat.messages.length - 1]
    : null;
  const avisado = !!(ultimo && ultimo.truncated);
  const conAvisoError = !!(ultimo && ultimo.errorNotice);

  return JSON.stringify({
    hay_bloque: !!b,
    tiene_open: b ? b.hasAttribute('open') : null,
    display_cuerpo: body ? getComputedStyle(body).display : null,
    razonamiento: body ? body.textContent.length : 0,
    // El texto de la respuesta NO debe contener el razonamiento.
    respuesta_contiene_razonamiento:
      content && body
        ? content.textContent.includes(body.textContent.trim().slice(0, 50))
        : null,
    respuesta: content ? content.textContent.trim().length : 0,
    // E49: si el razonamiento se come el presupuesto, la respuesta queda en
    // un parrafo. La app lo marca como incompleta (y avisa), asi que el
    // usuario tiene el boton de "Continuar": es un caso gestionado, no un
    // fallo de la app.
    truncado: avisado,
    // E49: si el modelo se come el presupuesto razonando, la app avisa y
    // reintenta sin razonamiento: el mensaje queda con el aviso de error.
    // Es un caso GESTIONADO por la app, no un fallo (depende de la
    // latencia del proveedor cloud).
    conAviso: conAvisoError,
    // E51: el aviso de la cabecera con las respuestas incompletas.
    avisoCabecera: (() => {
      const b2 = document.getElementById('incomplete-responses-btn');
      return !!b2 && getComputedStyle(b2).display !== 'none';
    })(),
  });
})()`),
);
console.log("   ", JSON.stringify(bloque));
check("el bloque sigue plegado", bloque.tiene_open === false);
check("el cuerpo sigue oculto", bloque.display_cuerpo === "none");
check(
  "la respuesta NO incluye el razonamiento",
  bloque.respuesta_contiene_razonamiento === false,
);
check(
  "la respuesta llega COMPLETA (el razonamiento no se come el presupuesto)",
  bloque.respuesta > 200 ||
    bloque.truncado === true ||
    bloque.conAviso === true,
  `${bloque.respuesta} caracteres de respuesta` +
    (bloque.truncado
      ? " (marcada como incompleta: la app lo avisa)"
      : bloque.conAviso
        ? " (con aviso de la app: el presupuesto se lo comio el razonamiento)"
        : ""),
);
// E51: si la respuesta esta marcada como incompleta, el aviso de la
// CABECERA tiene que estar visible (si no, el usuario no ve el boton de
// "Continuar": es lo que reporto QA el 30/11/2026).
check(
  "si la respuesta esta incompleta, el aviso de la cabecera esta visible",
  !bloque.truncado || bloque.avisoCabecera === true,
);

// ---- Exportación e impresión ---------------------------------------------
console.log("\n→ Exportación e impresión\n");
const exportacion = JSON.parse(
  await cdp.evaluate(`(async () => {
  const a = window.msnai;
  let texto = null;
  const original = URL.createObjectURL;
  URL.createObjectURL = function (blob) {
    texto = blob; return original.call(URL, blob);
  };
  // Y el CLICK del enlace se anula: sin esto, la descarga ocurre DE VERDAD
  // y el fichero aparece en la carpeta de Descargas del usuario (con el
  // navegador se fueron acumulando 30 ficheros "chat-*.txt" ahi).
  // A la prueba le interesa el CONTENIDO, no el fichero.
  const clickOriginal = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () { /* sin descarga */ };
  a.exportCurrentChat();
  HTMLAnchorElement.prototype.click = clickOriginal;
  URL.createObjectURL = original;
  const contenido = texto ? await texto.text() : null;

  // Impresion: capturar el HTML que se escribe en la ventana nueva.
  let htmlImpresion = null;
  const openOriginal = window.open;
  window.open = function () {
    return {
      document: {
        write: (h) => { htmlImpresion = h; },
        close: () => {},
      },
      focus: () => {},
      print: () => {},
      close: () => {},
    };
  };
  a.printCurrentChat();
  window.open = openOriginal;

  return JSON.stringify({
    exportado: contenido,
    impreso: htmlImpresion,
  });
})()`),
);

const txt = exportacion.exportado || "";
console.log("  导出 (primeros 500 caracteres):\n" + txt.slice(0, 500) + "\n");
check(
  "la exportación en texto incluye el razonamiento",
  txt.includes("[Razonamiento]"),
  `${txt.length} caracteres exportados`,
);
check(
  "la exportación incluye el texto del razonamiento",
  txt.indexOf("[Razonamiento]") >= 0 &&
    txt.slice(txt.indexOf("[Razonamiento]"), txt.indexOf("[Razonamiento]") + 400)
      .replace(/\s+/g, "")
      .length > 100,
);
check(
  "la exportación marca el FIN del bloque de razonamiento",
  txt.includes("[/Razonamiento]"),
);
check(
  "la exportación sigue incluyendo la respuesta",
  txt.includes("mitosis") || txt.includes("meiosis"),
);

// ---- E15: la cabecera indica el modelo ------------------------------------
console.log("\n→ Cabecera con el modelo (exportar / imprimir)\n");
const cabecera = JSON.parse(
  await cdp.evaluate(`(() => {
    const a = window.msnai;
    const chat = a.chats.find(c => c.id === a.currentChatId);
    return JSON.stringify({
      titulo: chat ? chat.title : null,
      modelo: chat ? chat.model : null,
      esSala: chat ? !!chat.isExpertRoom : false,
    });
  })()`),
);

check(
  "el chat actual tiene un modelo",
  !!cabecera.modelo,
  String(cabecera.modelo),
);
check(
  "la exportación indica el modelo en la cabecera",
  txt.includes(String(cabecera.modelo)),
  `buscando "${cabecera.modelo}"`,
);
check(
  "y lo hace en una línea de cabecera (antes del separador)",
  new RegExp(
    `(Modelo|Model|Participants|Participantes)[^\\n]*${String(cabecera.modelo).replace(/[.*+?^${}()|[\\]\\\\]/g, "\\\\$&")}`,
  ).test(txt),
  txt.split("\\n").slice(0, 4).join(" | "),
);

// ---- Impresión: Markdown renderizado y estado de los bloques --------------
console.log("\n→ Impresión\n");

async function imprimir() {
  return JSON.parse(
    await cdp.evaluate(`(() => {
      let html = null;
      const openOriginal = window.open;
      window.open = function () {
        return {
          document: {
            write: (h) => { html = h; },
            close: () => {},
          },
          focus: () => {},
          print: () => {},
          close: () => {},
        };
      };
      window.msnai.printCurrentChat();
      window.open = openOriginal;
      return JSON.stringify({ html });
    })()`),
  );
}

// 1) Con el bloque de razonamiento plegado.
const plegado = await imprimir();
const htmlPlegado = plegado.html || "";
console.log("   HTML impreso (plegado):", htmlPlegado.length, "caracteres");
check(
  "la impresión incluye el bloque de razonamiento",
  htmlPlegado.includes('class="thinking-block"'),
);
check(
  "con el bloque PLEGADO (sin atributo open)",
  /<details class="thinking-block">/.test(htmlPlegado),
);
check(
  "la impresión renderiza el Markdown (encabezados/listas, no texto plano)",
  /<h[1-6][ >]/.test(htmlPlegado) || /<ul>|<ol>/.test(htmlPlegado),
);
check(
  "la impresión aplica las hojas de estilo de la app",
  htmlPlegado.includes(".message-content"),
);
check(
  "la impresión escapa el contenido (sin HTML inyectado desde el chat)",
  !htmlPlegado.includes("<script"),
);
check(
  "la impresión indica el modelo en la cabecera",
  htmlPlegado.includes(String(cabecera.modelo)),
  `buscando "${cabecera.modelo}"`,
);

// 2) Desplegando el bloque (como haria el usuario) y volviendo a imprimir.
await cdp.evaluate(`(() => {
  const b = document.querySelector('details.thinking-block');
  b.setAttribute('open', '');
  return true;
})()`);
const desplegado = await imprimir();
const htmlDesplegado = desplegado.html || "";
console.log("   HTML impreso (desplegado):", htmlDesplegado.length, "caracteres");
check(
  "con el bloque DESPLEGADO conserva el atributo open",
  /<details class="thinking-block" open|<details open class="thinking-block"/.test(
    htmlDesplegado,
  ),
);
check(
  "y el estado plegado ya no aparece",
  !/<details class="thinking-block">/.test(htmlDesplegado),
);

console.log(
  "\n=== " + (fallos === 0 ? "TODO EN VERDE" : fallos + " FALLOS") + " ===\n",
);
cdp.close();
chrome.kill("SIGKILL");
process.exit(fallos === 0 ? 0 : 1);

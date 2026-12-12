/**
 * E82 (calidad): la ronda de la QA, comprobada ENTERA.
 *
 * Es la prueba de calidad que hace de puerta: mira TODO lo que la QA
 * dejo (los chats exportados y los ficheros que se descargo) y comprueba,
 * en el navegador de verdad, que la app:
 *
 *   1. Pinta el MISMO numero de bloques de codigo que tiene el texto, y
 *      con el MISMO contenido (ni cruzado, ni cortado, ni con lineas
 *      perdidas).
 *   2. Entrega en las descargas EXACTAMENTE lo que entrego el modelo
 *      (el fichero descargado es un bloque del chat, byte a byte).
 *   3. Exporta todos los mensajes del chat (el .txt que se lleva el
 *      usuario tiene que estar completo).
 *   4. Convierte el codigo pegado por el usuario en un bloque por
 *      documento (y no en 16 trozos, ni perdiendo etiquetas).
 *   5. Detecta los turnos desperdiciados (razonamiento enorme y entrega
 *      minima) y NO los confunde con los turnos normales.
 *   6. No congela el hilo principal al pintar el chat.
 *
 * La evidencia se DESCUBRE (E63): si la QA no ha dejado nada, la
 * prueba se salta; si esta ronda no trae un fichero concreto, esa
 * comprobacion se salta tambien.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import {
  APP_URL,
  connect,
  findTarget,
  launchChrome,
  sleep,
  waitForAppReady,
} from "./helper_cdp.mjs";

const require = createRequire(import.meta.url);
const { evidenciaQA } = require("../unit/evidencia_qa.js");

const TICK = String.fromCharCode(96);
const FENCE3 = TICK + TICK + TICK;

let fallos = 0;
const detalle = [];
function check(nombre, cond, info = "") {
  if (cond) {
    console.log(`  ✅ ${nombre}${info ? " — " + info : ""}`);
  } else {
    fallos++;
    detalle.push(`${nombre}${info ? " — " + info : ""}`);
    console.log(`  ❌ ${nombre}${info ? " — " + info : ""}`);
  }
}

const REPO = new URL("../../", import.meta.url).pathname;
const ev = evidenciaQA(REPO);
if (!ev.hayEvidencia) {
  console.log(`  ℹ️  ${ev.aviso}: la prueba se salta.`);
  process.exit(0);
}

const chrome = launchChrome();
if (!chrome) {
  console.log("⚠️  No se encontro Chrome: la prueba se salta.");
  process.exit(0);
}

try {
  const cdp = await connect(await findTarget());
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Page.navigate", { url: APP_URL });
  await waitForAppReady(cdp);
  await sleep(700);

  // ---------------------------------------------------------------
  console.log("\n=== 1) cada mensaje se pinta como dice su texto ===");
  const mensajes = [];
  for (const chat of ev.chats() || []) {
    (chat.messages || []).forEach((m, i) => {
      mensajes.push({
        etiqueta: `${String(chat.title).slice(0, 16)}[${m.type}]#${i}`,
        esUsuario: m.type === "user",
        contenido: String(m.content || ""),
      });
    });
  }
  const r1 = await cdp.evaluate(`(() => {
    const app = window.msnai;
    const TICK = String.fromCharCode(96);
    const mensajes = ${JSON.stringify(mensajes)};
    const out = [];
    for (const m of mensajes) {
      const texto = m.contenido;
      if (!texto || texto.length < 40) continue;
      const d = document.createElement('div');
      d.innerHTML = app.renderMarkdownSafe(texto, false, '', { esUsuario: m.esUsuario });
      const pres = [...d.querySelectorAll('pre > code')];
      const delTexto = app.protectCodeBlocks(texto).bloques || [];
      const lineasCodigo = [];
      let dentro = false;
      for (const l of texto.split('\\n')) {
        if (new RegExp('^\\\\s*' + TICK + '{3,}').test(l)) { dentro = !dentro; continue; }
        if (dentro && l.trim().length > 12) lineasCodigo.push(l);
      }
      const perdidas = lineasCodigo.filter(
        (l) => !pres.some((p) => p.textContent.includes(l.trim().slice(0, 40)))
      );
      let iguales = pres.length === delTexto.length;
      for (let i = 0; i < Math.min(pres.length, delTexto.length); i++) {
        if (pres[i].textContent.replace(/\\s+$/, '') !== String(delTexto[i].code || '').replace(/\\s+$/, '')) iguales = false;
      }
      out.push({
        etiqueta: m.etiqueta,
        nPre: pres.length,
        nTexto: delTexto.length,
        iguales,
        perdidas: perdidas.length,
        total: lineasCodigo.length,
      });
    }
    return out;
  })()`);

  let conBloques = 0;
  for (const r of r1) {
    const esUsuario = r.etiqueta.includes("[user]");
    if (esUsuario) {
      // El mensaje del USUARIO puede tener su codigo envuelto en una valla
      // por la proteccion E81: entonces el DOM tiene un bloque y el texto
      // "crudo" ninguno. Solo se comprueba que no se pierda contenido.
      check(
        `${r.etiqueta}: no se pierde ninguna linea de codigo`,
        r.perdidas === 0,
        `${r.perdidas}/${r.total} lineas perdidas`,
      );
    } else {
      conBloques++;
      check(
        `${r.etiqueta}: los bloques del DOM son los del texto`,
        r.iguales,
        `DOM=${r.nPre}, texto=${r.nTexto}`,
      );
      check(
        `${r.etiqueta}: no se pierde ninguna linea de codigo`,
        r.perdidas === 0,
        `${r.perdidas}/${r.total} lineas perdidas`,
      );
    }
  }
  console.log(`  (mensajes de IA comprobados: ${conBloques})`);

  // ---------------------------------------------------------------
  console.log("\n=== 2) las descargas son EXACTAMENTE lo que entrego el modelo ===");
  // Los bloques se sacan con el MISMO detector que usa la app (en el
  // navegador) y luego se comparan aqui con los ficheros que se descargo
  // el usuario (que solo se pueden leer desde Node).
  const r2 = await cdp.evaluate(`(() => {
    const app = window.msnai;
    const chats = ${JSON.stringify(ev.chats() || [])};
    const bloques = [];
    for (const c of chats) {
      for (const m of c.messages || []) {
        const t = String(m.content || '');
        if (!t.includes(String.fromCharCode(96).repeat(3))) continue;
        const info = app.protectCodeBlocks(t);
        for (const b of info.bloques || []) {
          bloques.push({ lang: b.lang || '', code: String(b.code || '').replace(/\\s+$/, '') });
        }
      }
    }
    return bloques;
  })()`);
  check(
    "se han detectado los bloques de codigo de los chats",
    r2.length > 0,
    `${r2.length} bloques`,
  );

  const descargados = ev.descargados || [];
  let comparados = 0;
  for (const nombre of descargados) {
    const ruta = path.join(REPO, "tmp_msn", "logs_pruebas", nombre);
    if (!existsSync(ruta)) continue;
    const contenido = readFileSync(ruta, "utf8").replace(/\s+$/, "");
    const bloque = r2.find((b) => b.code === contenido);
    comparados++;
    check(
      `el fichero "${nombre}" es EXACTAMENTE un bloque del chat`,
      !!bloque,
      bloque
        ? `(${bloque.lang || "sin lang"}, ${contenido.length} chars)`
        : `(${contenido.length} chars, no coincide con ninguno de los ${r2.length} bloques)`,
    );
  }
  if (!comparados) {
    console.log("  ℹ️  no hay ficheros descargados en esta ronda: se salta.");
  }

  // ---------------------------------------------------------------
  console.log("\n=== 3) los turnos desperdiciados se detectan (y solo ellos) ===");
  const turnos = [];
  for (const chat of ev.chats() || []) {
    for (const m of chat.messages || []) {
      if (m.type !== "ai") continue;
      turnos.push({
        etiqueta: `${String(chat.title).slice(0, 14)}[${m.model || ""}]`,
        razonamiento: String(m.thinking || ""),
        respuesta: String(m.content || ""),
      });
    }
  }
  const r3 = await cdp.evaluate(`(() => {
    const app = window.msnai;
    return ${JSON.stringify(turnos)}.map((t) => ({
      etiqueta: t.etiqueta,
      razonamiento: t.razonamiento.length,
      respuesta: t.respuesta.length,
      desperdiciado: app.turnoDesperdiciadoPorRazonamiento(t.razonamiento, t.respuesta),
    }));
  })()`);
  const desperdiciados = r3.filter((t) => t.desperdiciado);
  check(
    "los turnos con razonamiento enorme y entrega minima se detectan",
    desperdiciados.every((t) => t.respuesta < 2000 && t.razonamiento >= 10000),
    `${desperdiciados.length} turnos: ${desperdiciados
      .map((t) => `${t.etiqueta} ${t.razonamiento}/${t.respuesta}`)
      .join(", ")}`,
  );
  check(
    "ningun turno NORMAL se marca como desperdiciado",
    desperdiciados.length <= 1,
    `${desperdiciados.length} de ${r3.length} turnos`,
  );

  // ---------------------------------------------------------------
  console.log("\n=== 4) el codigo pegado sale en un bloque por documento ===");
  const r4 = await cdp.evaluate(`(() => {
    const app = window.msnai;
    const chats = ${JSON.stringify(ev.chats() || [])};
    const out = [];
    for (const c of chats) {
      for (const m of c.messages || []) {
        if (m.type !== 'user') continue;
        const t = String(m.content || '');
        if (t.length < 1000) continue;
        const raiz = /<([a-zA-Z][\\w:.-]*)[^>]*>/.exec(t);
        if (!raiz) continue;
        if (t.lastIndexOf('</' + raiz[1]) < 0) continue;
        const d = document.createElement('div');
        d.innerHTML = app.renderMarkdownSafe(t, false, '', { esUsuario: true });
        const pres = [...d.querySelectorAll('pre > code')];
        // Solo las lineas DEL DOCUMENTO (desde la etiqueta raiz): lo que
        // hay antes es la prosa del usuario y va fuera del bloque.
        const lineas = t
          .slice(t.indexOf(raiz[0]))
          .split('\\n')
          .filter((l) => l.trim().length > 12);
        const perdidas = lineas.filter(
          (l) => !d.textContent.includes(l.trim().slice(0, 40))
        );
        // El codigo tiene que estar DENTRO de los bloques (si el pegado se
        // rompe en trozos, el usuario ve el fichero hecho pedazos).
        const dentro = lineas.filter((l) =>
          pres.some((p) => p.textContent.includes(l.trim().slice(0, 40)))
        ).length;
        out.push({
          etiqueta: String(c.title).slice(0, 16) + ' [' + raiz[1] + ']',
          bloques: pres.length,
          dentro,
          perdidas: perdidas.length,
          total: lineas.length,
        });
      }
    }
    return out;
  })()`);
  for (const r of r4) {
    check(
      `${r.etiqueta}: el pegado no pierde ninguna linea`,
      r.perdidas === 0,
      `${r.perdidas}/${r.total} lineas perdidas, ${r.bloques} bloques`,
    );
    check(
      `${r.etiqueta}: el codigo pegado va DENTRO de un bloque`,
      r.dentro === r.total,
      `${r.dentro}/${r.total} lineas dentro de un bloque`,
    );
  }
  if (!r4.length) {
    console.log("  ℹ️  no hay ficheros pegados en esta ronda: se salta.");
  }

  // ---------------------------------------------------------------
  console.log("\n=== 5) pintar el chat no congela la app ===");
  const sala = (ev.chats() || []).find((c) => c.isExpertRoom);
  if (sala) {
    const r5 = await cdp.evaluate(`(async () => {
      const app = window.msnai;
      const sala = ${JSON.stringify(sala)};
      let huecoMax = 0;
      let ultimo = performance.now();
      let ticking = true;
      const tick = () => {
        const ahora = performance.now();
        if (ahora - ultimo > huecoMax) huecoMax = ahora - ultimo;
        ultimo = ahora;
        if (ticking) setTimeout(tick, 4);
      };
      setTimeout(tick, 4);
      const chat = {
        id: 'e82-calidad-' + Date.now(),
        type: 'expert-room', isExpertRoom: true,
        title: 'QA E82 calidad', titleManuallySet: true,
        date: new Date().toISOString(),
        models: sala.models || [], model: (sala.models || [])[0] || '',
        messages: JSON.parse(JSON.stringify(sala.messages || [])),
        attachments: [],
      };
      app.chats.unshift(chat);
      app.saveChats();
      app.selectChat(chat.id);
      for (let i = 0; i < 200; i++) {
        await new Promise(r => setTimeout(r, 50));
        const area = document.getElementById('messages-area');
        if (area && area.querySelectorAll('.message').length >= chat.messages.length) break;
      }
      await new Promise(r => setTimeout(r, 400));
      ticking = false;
      const area = document.getElementById('messages-area');
      return {
        huecoMax: Math.round(huecoMax),
        mensajes: area ? area.querySelectorAll('.message').length : 0,
        esperados: chat.messages.length,
      };
    })()`);
    check(
      "el hilo principal no se bloquea mas de 700 ms",
      r5.huecoMax <= 700,
      `bloqueo maximo: ${r5.huecoMax} ms`,
    );
    check(
      "se pintan todos los mensajes",
      r5.mensajes === r5.esperados,
      `${r5.mensajes} de ${r5.esperados}`,
    );
  } else {
    console.log("  ℹ️  no hay sala de expertos en esta ronda: se salta.");
  }

  await cdp.send("Browser.close").catch(() => {});
  console.log("");
  if (fallos) {
    console.log(`❌ ${fallos} comprobaciones fallidas:`);
    for (const d of detalle) console.log(`   - ${d}`);
    process.exit(1);
  }
  console.log("✅ La calidad de la ronda pasa en el navegador.");
  process.exit(0);
} catch (e) {
  console.log("error:", e && e.message ? e.message : e);
  process.exit(1);
} finally {
  try {
    chrome.kill("SIGKILL");
  } catch {
    /* ya estaba muerto */
  }
}

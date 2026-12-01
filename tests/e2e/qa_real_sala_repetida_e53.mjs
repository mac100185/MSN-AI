#!/usr/bin/env node
/**
 * QA E53 (diagnóstico): repite el turno de una SALA DE EXPERTOS con dos
 * modelos en la nube y vigila que los DOS respondan.
 *
 * Motivo: en una ronda de QA un participante (minimax-m3.1-flash:cloud) no
 * respondió, no dejó mensaje de error y la app dejó de marcar la sala como
 * "respondiendo". Sin la consola guardada no habia forma de saber por que
 * (este script es el que la guarda).
 *
 * Uso: node tests/e2e/qa_real_sala_repetida_e53.mjs [vueltas]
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

const VUELTAS = parseInt(process.argv[2] || "3", 10);
const MODELOS = ["gemma4:31b-cloud", "minimax-m3.1-flash:cloud"];
const PETICION =
  "Escribe una pagina web de un juego de billar en UN solo archivo " +
  "`billar.html` con HTML, CSS y JavaScript. Entrega el archivo COMPLETO.";

const chrome = launchChrome();
if (!chrome) {
  console.log("⚠️  No se encuentra Chrome/Chromium: prueba omitida.");
  process.exit(0);
}

const cdp = await connect(await findTarget());
await cdp.send("Page.navigate", { url: APP_URL });
await waitFor(
  cdp,
  `!!(window.msnai && window.msnai.availableModels)`,
  40000,
  "carga",
);
await waitForAppReady(cdp);

let fallos = 0;
console.log(`=== QA E53: la sala responde las ${VUELTAS} veces ===\n`);

for (let vuelta = 1; vuelta <= VUELTAS; vuelta++) {
  const id = "qa-sala-rep-" + vuelta;
  await cdp.evaluate(
    `(() => {
      const app = window.msnai;
      const id = ${JSON.stringify(id)};
      app.chats.unshift({
        id, type: "expert-room", isExpertRoom: true, title: "QA sala " + ${vuelta},
        models: ${JSON.stringify(MODELOS)},
        messages: [], attachments: [], groupChatSystemPrompt: "",
      });
      app.selectChat(id);
      document.getElementById("message-input").value = ${JSON.stringify(PETICION)};
      window.__qa = { terminado: false, error: null, t0: Date.now() };
      app.sendExpertRoomMessage()
        .then(() => { window.__qa.terminado = true; })
        .catch((e) => { window.__qa.error = String(e); window.__qa.terminado = true; });
      return true;
    })()`,
  );

  const t0 = Date.now();
  let termino = false;
  while (Date.now() - t0 < 240000) {
    const estado = await cdp.evaluate(
      `(() => {
        const a = window.msnai;
        const sala = a.chats.find(c => c.id === ${JSON.stringify(id)});
        const respuestas = (sala.messages || []).filter(m => m.type === "ai");
        return JSON.stringify({
          terminado: !!(window.__qa && window.__qa.terminado),
          error: (window.__qa && window.__qa.error) || null,
          respondiendo: [...(a.respondingChats || [])],
          respuestas: respuestas.map(m => ({
            model: m.model, len: (m.content || "").length,
            isError: !!m.isError, errorNotice: m.errorNotice || null,
          })),
        });
      })()`,
    );
    const e = JSON.parse(estado);
    if (e.terminado) {
      const ok = e.respuestas.length === MODELOS.length;
      if (!ok) fallos++;
      console.log(
        `  ${ok ? "✅" : "❌"} vuelta ${vuelta}: ${
          e.respuestas.length
        }/${MODELOS.length} respuestas en ${Math.round((Date.now() - t0) / 1000)} s` +
          (e.error ? ` — error: ${e.error.slice(0, 120)}` : "") +
          (e.respondiendo.length ? ` — respondiendo: ${e.respondiendo}` : ""),
      );
      for (const r of e.respuestas) {
        console.log(
          `       ${r.model}: ${r.len} caracteres${r.isError ? " (ERROR)" : ""}${
            r.errorNotice ? " — " + String(r.errorNotice).slice(0, 90) : ""
          }`,
        );
      }
      termino = true;
      break;
    }
    await sleep(2000);
  }

  if (!termino) {
    fallos++;
    const estado = await cdp.evaluate(
      `(() => {
        const a = window.msnai;
        const sala = a.chats.find(c => c.id === ${JSON.stringify(id)});
        return JSON.stringify({
          respondiendo: [...(a.respondingChats || [])],
          respuestas: (sala.messages || [])
            .filter(m => m.type === "ai")
            .map(m => ({ model: m.model, len: (m.content || "").length, isError: !!m.isError })),
        });
      })()`,
    );
    console.log(
      `  ❌ vuelta ${vuelta}: el turno NO TERMINO en 240 s — ${estado}`,
    );
  }
}

console.log(
  fallos === 0 ? "\n=== TODO EN VERDE ===\n" : `\n=== ${fallos} FALLOS ===\n`,
);
process.exit(fallos === 0 ? 0 : 1);

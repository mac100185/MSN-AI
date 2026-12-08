/**
 * Saca el contenido de un mensaje del export de chats de la QA.
 *
 * Uso:
 *   node tools/ver_mensaje_qa.js <indice_chat> <indice_mensaje>
 *   node tools/ver_mensaje_qa.js --todos        # resumen de todos
 */
const fs = require("fs");
const path = require("node:path");

const REPO = path.join(__dirname, "..");
const EXPORT = path.join(
  REPO,
  "tmp_msn",
  "logs_pruebas",
  "msn-ai-chats-2026-12-08.json",
);

if (!fs.existsSync(EXPORT)) {
  console.error(`No existe: ${EXPORT}`);
  process.exit(1);
}

const d = JSON.parse(fs.readFileSync(EXPORT, "utf8"));
const chats = Array.isArray(d) ? d : d.chats || [];

const args = process.argv.slice(2);

if (args[0] === "--todos") {
  for (let ci = 0; ci < chats.length; ci++) {
    const c = chats[ci];
    console.log(`\n${"=".repeat(70)}`);
    console.log(`CHAT ${ci}: ${c.title}`);
    console.log(
      `  sala=${!!c.isExpertRoom} modelos=${(c.models || [c.model]).join(", ")}`,
    );
    for (let mi = 0; mi < (c.messages || []).length; mi++) {
      const m = c.messages[mi];
      const cont = String(m.content || "");
      const vallas = (cont.match(/```/g) || []).length;
      console.log(
        `\n  [${mi}] ${m.type}${m.model ? " (" + m.model + ")" : ""} — ${cont.length} chars` +
          (vallas ? `, ${vallas} vallas ${vallas % 2 === 0 ? "(OK)" : "(IMPARES!)"}` : "") +
          (m.truncated ? ` TRUNCADO(${m.truncatedReason})` : "") +
          (m.errorNotice ? ` AVISO: ${String(m.errorNotice).slice(0, 80)}` : "") +
          (m.isError ? " ERROR" : ""),
      );
      const primera = cont.split("\n").find((l) => l.trim());
      const ultima = cont.split("\n").filter((l) => l.trim()).pop();
      if (primera) console.log(`       1a: ${primera.slice(0, 110)}`);
      if (ultima) console.log(`       ult: ${ultima.slice(0, 110)}`);
    }
  }
  process.exit(0);
}

const ci = parseInt(args[0], 10);
const mi = parseInt(args[1], 10);
const chat = chats[ci];
if (!chat) {
  console.error("chat fuera de rango");
  process.exit(1);
}
if (mi === undefined) {
  console.log(`Chat ${ci}: ${chat.title}`);
  (chat.messages || []).forEach((m, k) => {
    console.log(`  [${k}] ${m.type} ${String(m.content || "").length}ch`);
  });
  process.exit(0);
}
const m = chat.messages[mi];
console.log(`# Chat ${ci} "${chat.title}" — mensaje ${mi} [${m.type}] ${m.model || ""}`);
if (m.truncated) console.log(`# TRUNCADO (${m.truncatedReason})`);
if (m.errorNotice) console.log(`# AVISO: ${m.errorNotice}`);
console.log("");
console.log(String(m.content || ""));

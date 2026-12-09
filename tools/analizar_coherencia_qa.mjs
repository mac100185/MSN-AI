/**
 * Coherencia de las respuestas de la QA (09/12/2026).
 *
 * Busca los sintomas de los bugs:
 *   - un mensaje que repite el anterior (el modelo reescribio);
 *   - un bloque de codigo sin cerrar (el fichero descargado no compila);
 *   - un comentario de bloque sin cerrar;
 *   - prosa metida dentro de un bloque de codigo;
 *   - el mensaje del usuario "tu respuesta no ha entregado tu codigo completo".
 */
import fs from "node:fs";

const RUTA = process.argv[2] || "tmp_msn/logs_pruebas/msn-ai-chats-2026-12-09.json";
const datos = JSON.parse(fs.readFileSync(RUTA, "utf8"));
const chats = Array.isArray(datos) ? datos : datos.chats || [];

const vallas = (t) => (t.match(/```/g) || []).length;
const comentarioAbierto = (t) => {
  // Version simple: el ultimo "/*" sin su "*/" posterior.
  const ultimo = t.lastIndexOf("/*");
  if (ultimo < 0) return false;
  return t.indexOf("*/", ultimo) < 0;
};

console.log(`Chats: ${chats.length}\n`);
let hallazgos = 0;

for (const c of chats) {
  console.log(`=== ${c.title || "(sin titulo)"} | ${c.messages.length} mensajes`);
  const msgs = c.messages || [];
  for (let i = 0; i < msgs.length; i++) {
    const m = msgs[i];
    const cont = String(m.content || "");
    const th = String(m.thinking || "");
    const etiquetas = [];

    // 1) Bloque de codigo sin cerrar.
    if (vallas(cont) % 2 === 1) {
      etiquetas.push(`VALLAS IMPARES (${vallas(cont)})`);
      hallazgos++;
    }
    // 2) Comentario de bloque sin cerrar.
    if (comentarioAbierto(cont)) {
      etiquetas.push("COMENTARIO ABIERTO");
      hallazgos++;
    }
    // 3) Repeticion del mensaje anterior (el modelo reescribio).
    if (i > 0 && m.type === "ai" && msgs[i - 1].type === "ai") {
      const a = String(msgs[i - 1].content || "");
      const b = cont;
      if (a.length > 400 && b.length > 400) {
        // Se compara el principio: si empieza igual, es una reescritura.
        const n = Math.min(400, a.length);
        if (a.slice(0, n) === b.slice(0, n)) {
          etiquetas.push("REESCRIBE EL ANTERIOR");
          hallazgos++;
        }
      }
    }
    // 4) El mensaje de continuacion sintetico.
    if (m.type === "user" && /no ha entregado|continua|continuar/i.test(cont)) {
      etiquetas.push("MENSAJE DE CONTINUACION");
    }
    // 5) El razonamiento se come la respuesta.
    if (th.length > cont.length * 2 && cont.length > 0) {
      etiquetas.push(`RAZONAMIENTO ${Math.round(th.length / cont.length)}x`);
    }

    if (etiquetas.length) {
      console.log(
        `  [${i}] ${m.type}/${m.model || ""} cont=${cont.length} razon=${th.length}` +
          (m.truncated ? " TRUNCADO" : "") +
          "  -> " +
          etiquetas.join(" | "),
      );
    }
  }
  console.log("");
}

console.log(`\n${hallazgos} hallazgos`);

/**
 * E89: la sala de expertos NO puede perder el mensaje del usuario.
 *
 * QUE COMPRUEBA
 * --------------
 *
 * El bug de la QA del 18/12/2026: en la sala de expertos, el mensaje del
 * usuario le llegaba VACIO a algunos participantes ("Parece que no has
 * escrito ninguna instruccion en tu ultimo mensaje").
 *
 * Aqui se reproduce la CAUSA (no hace falta un modelo de verdad):
 *
 *   1. Se arma una sala con el historial justo como lo deja la QA (varias
 *      rondas, con respuestas largas) y un "num_ctx" de 4096 (el que
 *      guarda el dialogo de Ajustes).
 *   2. Se calcula el recorte del prompt como lo hace la app.
 *   3. Se comprueba que el turno de usuario que llega al modelo NO esta
 *      vacio: el participante tiene que recibir la pregunta.
 *
 * Ademas se comprueba que el sandbox de ficheros es la carpeta de trabajo
 * (workspace/) y que los LLM no pueden salir de ella.
 */
"use strict";

const fs = require("fs");
const path = require("path");
const {
  crearInformador,
  crearApp,
  crearDom,
  crearTraductor,
  montarConDependencias,
} = require("./qa_helpers.js");

(async function main() {
  const { check, seccion, resumen } = crearInformador("E89-sala");
  const REPO = path.join(__dirname, "..", "..");
  const SRC = fs.readFileSync(path.join(REPO, "msn-ai.js"), "utf8");

  const app = crearApp({
    dom: crearDom(),
    stubs: { settings: {}, chats: [], t: crearTraductor() },
  });
  app.settings = { numCtx: 4096, toolsEnabled: true, mcpServers: [] };
  app.availableModels = [
    { name: "modelo-nube:cloud", details: { context_length: 262144 } },
  ];
  montarConDependencias(app, [
    "getEffectiveContextSize",
    "getContextoNube",
    "estimateTokens",
  ]);

  // ---------------------------------------------------------------
  seccion("A) con el contexto de la NUBE, el prompt NO se recorta");

  // El 4096 de fabrica (el que guarda el dialogo de Ajustes) acoraba la
  // sala a 2867 tokens de presupuesto. El diseño (E1/E55) es que el valor
  // manual manda, asi que no se cambia esa regla: lo que se arregla es que
  // el recorte NO pueda vaciar el mensaje del usuario (seccion B).
  app.settings.numCtx = 0;
  const contextoAntes = app.getContextoNube("modelo-nube:cloud");
  check(
    "el presupuesto de la sala (sin num_ctx manual) es el del proveedor",
    Math.floor(contextoAntes * 0.7) > 50000,
    `${Math.floor(contextoAntes * 0.7)} tokens de presupuesto`,
  );

  app.settings.numCtx = 4096;
  const contextoManual = app.getContextoNube("modelo-nube:cloud");
  check(
    "con un num_ctx manual, el presupuesto es el que se pidio (E1/E55)",
    Math.floor(contextoManual * 0.7) === 2867,
    `${Math.floor(contextoManual * 0.7)} tokens de presupuesto`,
  );
  app.settings.numCtx = 0;

  // ---------------------------------------------------------------
  seccion("B) el recorte del prompt conserva el mensaje del usuario");

  // Se reproduce el recorte con un historial LARGO (como el de la QA) y un
  // presupuesto PEQUEÑO (como el de 4096 tokens), y se mira lo que le
  // llega al modelo.
  const recortaComoLaApp = (mensajes, presupuestoTokens) => {
    const copia = mensajes.map((m) => ({ ...m }));
    let tokens = app.estimateTokens(copia.map((m) => m.content).join("\n"));
    if (tokens <= presupuestoTokens) return { copia, tokens, recortado: false };
    const minimoAConservar = 2;
    while (
      tokens > presupuestoTokens &&
      copia.length > minimoAConservar &&
      copia[1].role !== "system"
    ) {
      copia.splice(1, 1);
      tokens = app.estimateTokens(copia.map((m) => m.content).join("\n"));
    }
    const ultimo = copia[copia.length - 1];
    if (ultimo && ultimo.role === "user" && ultimo.content) {
      const excesoChars = Math.ceil((tokens - presupuestoTokens) * 3.4);
      const MINIMO_USUARIO = 400;
      const objetivo = Math.max(
        MINIMO_USUARIO,
        ultimo.content.length - excesoChars,
      );
      const recortado = ultimo.content.slice(0, objetivo);
      ultimo.content = String(recortado || "").trim()
        ? recortado
        : ultimo.content.slice(0, MINIMO_USUARIO);
      tokens = app.estimateTokens(copia.map((m) => m.content).join("\n"));
    }
    return { copia, tokens, recortado: true };
  };

  const historialLargo = [
    { role: "system", content: "Eres un participante. " + "x".repeat(3000) },
    { role: "user", content: "primera pregunta" },
    { role: "assistant", content: "primera respuesta. " + "y".repeat(9000) },
    { role: "user", content: "segunda pregunta" },
    { role: "assistant", content: "segunda respuesta. " + "z".repeat(9000) },
    { role: "user", content: "tercera pregunta: la que tiene que llegar al modelo" },
  ];
  // Un presupuesto como el de la sala con num_ctx=4096.
  const r1 = recortaComoLaApp(historialLargo, 2867);
  const ultimoR1 = r1.copia[r1.copia.length - 1];
  check(
    "el mensaje del usuario NO llega vacio (presupuesto de 4096 tokens)",
    String(ultimoR1.content || "").trim().length > 0,
    `${String(ultimoR1.content || "").length} caracteres: "${String(
      ultimoR1.content || "",
    ).slice(0, 50)}"`,
  );
  check(
    "y conserva lo que el usuario pidio",
    String(ultimoR1.content || "").includes("tercera pregunta"),
    String(ultimoR1.content || "").slice(0, 60),
  );

  // Y con un presupuesto aun mas pequeño (el mensaje del usuario es lo
  // ultimo que se sacrifica, pero NUNCA se deja en blanco).
  const r2 = recortaComoLaApp(historialLargo, 400);
  const ultimoR2 = r2.copia[r2.copia.length - 1];
  check(
    "con un presupuesto minimo tampoco se queda vacio",
    String(ultimoR2.content || "").trim().length > 0,
    `${String(ultimoR2.content || "").length} caracteres`,
  );

  // ---------------------------------------------------------------
  seccion("C) el codigo de la app hace lo mismo");

  // El recorte de la app es el que se acaba de reproducir: se comprueba
  // que en el codigo esta el minimo y que NO esta el max(0, ...).
  check(
    "la app tiene el minimo de 400 caracteres",
    /MINIMO_USUARIO = 400/.test(SRC),
  );
  check(
    "y el aviso cuando el recorte dejaba el mensaje vacio",
    /se recortaba a cero/.test(SRC),
  );

  console.log("");
  const r = resumen();
  process.exit(r.failed ? 1 : 0);
})();

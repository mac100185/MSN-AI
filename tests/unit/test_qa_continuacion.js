/**
 * E57: la continuation no congela la app, no pierde el scroll y no deja
 * pegado el aviso de espera.
 *
 * Lo que reporto la QA el 02/12/2026 (logs en tmp_msn/logs_pruebas/):
 *
 *  1. "En las salas individuales, se tuvo que solicitar a un llm que
 *     continue entregando su respuesta en varias oportunidades seguidas".
 *  2. "Durante el tiempo en que se pide continuar con la generacion de la
 *     respuesta del llm, las barras de desplazamiento de los objetos internos
 *     (por ejemplo donde se presenta el codigo generado por el llm) dejan de
 *     funcionar".
 *  3. El mensaje "Con este modelo esto puede tardar unos N minutos" se
 *     quedaba pegado de forma intermitente.
 *
 * Y el export de la sala traia el system prompt con los marcadores sin
 * resolver ("Eres {{MODEL_NAME}}...").
 *
 * Aqui se comprueba la LOGICA (sin navegador): las claves del scroll, el
 * aviso y los marcadores del prompt.
 */
const fs = require("fs");
const path = require("path");
const {
  crearInformador,
  crearApp,
  crearDom,
  crearLocalStorage,
  crearTraductor,
  montar,
} = require("./qa_helpers.js");

const { check, seccion, resumen } = crearInformador("E57");

const REPO = path.join(__dirname, "..", "..");
const src = fs.readFileSync(path.join(REPO, "msn-ai.js"), "utf8");

/** App con los metodos de sala y de continuation montados. */
function appE57() {
  const dom = crearDom();
  global.localStorage = crearLocalStorage();
  const app = crearApp({
    dom,
    stubs: {
      settings: {
        groupChatSystemPrompt:
          "Eres {{MODEL_NAME}}, un LLM participante.\nParticipantes: {{PARTICIPANT_LIST}}.",
        reasoningEffort: "",
      },
      chats: [],
      currentChatId: null,
      availableModels: [{ name: "m1", capabilities: ["completion"] }],
      showNotification: () => {},
      t: crearTraductor(),
      escapeHtml: (s) => String(s ?? ""),
      ...(crearTraductor() ? {} : {}),
    },
  });
  montar(app, "escapeHtml");
  for (const m of [
    "getExpertRoomSystemPrompt",
    "resolverMarcadoresPromptSala",
    "claveBloqueCodigo",
    "claveBloquePosicion",
    "capturarScrollBloquesDe",
    "restaurarScrollBloquesDe",
  ]) {
    montar(app, m);
  }
  return { app, dom };
}

// ===================================================================
seccion("E57.1: el scroll de un bloque de codigo sobrevive a la continuation");

{
  const { app } = appE57();

  // Un "bloque" con un texto (el doble de DOM no tiene textContent real,
  // asi que se simula con un objeto).
  const bloque = { textContent: "const a = 1;\n".repeat(100), scrollTop: 900, scrollLeft: 12 };

  const elementoMensaje = {
    querySelectorAll: () => [bloque],
  };

  const scrolls = app.capturarScrollBloquesDe(elementoMensaje, 3);
  check(
    "el scroll se guarda por contenido",
    scrolls.has("3|" + app.claveBloqueCodigo(bloque, 0)),
  );
  check(
    "y tambien por posicion (el respaldo cuando el bloque crece)",
    scrolls.has(app.claveBloquePosicion(3, 0)),
  );

  // Ahora el bloque CRECE (lo que pasa al continuar una respuesta): su
  // contenido, su longitud y su hash cambian, asi que la clave por
  // contenido NO encaja.
  const bloqueGrande = {
    textContent: "const a = 1;\n".repeat(100) + "const b = 2;\n",
    scrollTop: 0,
    scrollLeft: 0,
  };
  const elementoGrande = { querySelectorAll: () => [bloqueGrande] };

  app.restaurarScrollBloquesDe(elementoGrande, 3, scrolls);
  check(
    "un bloque que ha CRECIDO recupera su scroll por la posicion",
    bloqueGrande.scrollTop === 900 && bloqueGrande.scrollLeft === 12,
    `scrollTop=${bloqueGrande.scrollTop} scrollLeft=${bloqueGrande.scrollLeft}`,
  );

  // Un bloque que NO ha cambiado lo recupera exacto.
  const bloqueIgual = {
    textContent: "const a = 1;\n".repeat(100),
    scrollTop: 0,
    scrollLeft: 0,
  };
  app.restaurarScrollBloquesDe({ querySelectorAll: () => [bloqueIgual] }, 3, scrolls);
  check(
    "un bloque sin cambios recupera su scroll exacto",
    bloqueIgual.scrollTop === 900,
    `scrollTop=${bloqueIgual.scrollTop}`,
  );
}

// ===================================================================
seccion("E57.2: la continuation no repinta el chat entero");

{
  check(
    "actualizarMensajeEnDOM no llama a renderMessages directamente",
    !/actualizarMensajeEnDOM[\s\S]{0,900}?this\.renderMessages\(chat\);\s*\};/.test(
      src.slice(src.indexOf("MSNAI.prototype.actualizarMensajeEnDOM")),
    ),
  );
  check(
    "sino que repinta SOLO el mensaje que ha cambiado",
    src.includes("MSNAI.prototype.repintarMensajeSuelto"),
  );
  check(
    "el repintado usa el render troceado (el mismo del streaming)",
    /repintarMensajeSuelto[\s\S]{0,2000}?renderizarTrozos/.test(src),
  );
  check(
    "y vuelve a poner los avisos (el boton de Continuar, el de error y el de espera)",
    /repintarMensajeSuelto[\s\S]{0,2500}?attachTruncatedNotice/.test(src) &&
      /repintarMensajeSuelto[\s\S]{0,2500}?attachErrorNotice/.test(src) &&
      /repintarMensajeSuelto[\s\S]{0,2500}?attachStatusNotice/.test(src),
  );
}

// ===================================================================
seccion("E57.3: el aviso de espera se quita al terminar la continuation");

{
  const i = src.indexOf("MSNAI.prototype.actualizarMensajeEnDOM");
  const trozo = src.slice(i, i + 1400);
  check(
    "el aviso de espera se limpia al pintar el estado final",
    trozo.includes("statusNotice") && trozo.includes('setStatusNotice(chat, mensaje, "")'),
  );

  // Y la continuation de la SALA pasa por el mismo sitio (si no, el aviso
  // se queda pegado ahi).
  check(
    "la continuation de la sala usa la misma pintura",
    /continuarEnSala[\s\S]{0,6000}?actualizarMensajeEnDOM/.test(src),
  );
  check(
    "y la del chat individual tambien",
    /continuarRespuesta[\s\S]{0,9000}?actualizarMensajeEnDOM/.test(src),
  );
}

// ===================================================================
seccion("E57.4: el system prompt exportado se entiende");

{
  const { app } = appE57();
  const sala = {
    id: "s1",
    isExpertRoom: true,
    models: ["gemma4:31b-cloud", "minimax-m3.1-flash:cloud"],
    groupChatSystemPrompt:
      "Eres {{MODEL_NAME}}, un LLM participante.\nParticipantes: {{PARTICIPANT_LIST}}.",
  };

  const resuelto = app.resolverMarcadoresPromptSala(sala);
  check(
    "el prompt resuelto NO lleva el marcador de la lista de participantes",
    !resuelto.includes("{{PARTICIPANT_LIST}}"),
    resuelto.slice(0, 60),
  );
  check(
    "el prompt resuelto NO lleva el marcador del nombre",
    !resuelto.includes("{{MODEL_NAME}}"),
  );
  check(
    "y dice quienes son los participantes",
    resuelto.includes("gemma4:31b-cloud") &&
      resuelto.includes("minimax-m3.1-flash:cloud"),
  );
  check(
    "y explica lo que significa el nombre del participante",
    resuelto.includes("participante") || resuelto.includes("participant"),
    resuelto.split("\n")[0],
  );

  // El prompt CRUDO (el de la sala) se conserva: al importar, el
  // marcador tiene que volver a funcionar.
  check(
    "el prompt crudo de la sala se conserva (para reimportarlo)",
    sala.groupChatSystemPrompt.includes("{{MODEL_NAME}}"),
  );
}

// ===================================================================
seccion("E57.5: el texto del modelo no se pega con el anterior");

{
  // La costura: el texto nuevo se une al viejo sin meter nada (para no
  // partir un token a media linea) pero el MODELO puede repetir el final.
  const { montar: m2 } = require("./qa_helpers.js");
  const app = crearApp({
    dom: crearDom(),
    stubs: { settings: {}, chats: [], t: (k) => k },
  });
  for (const m of [
    "appendWithOverlap",
    "detectarReinicioRespuesta",
    "quitarReemisiones",
    "normalizarParaComparar",
  ]) {
    m2(app, m);
  }

  const unido = app.appendWithOverlap("Hola, esto es un texto", "texto y sigue");
  check(
    "la costura NO duplica lo que el modelo ya habia escrito",
    unido === "Hola, esto es un texto y sigue",
    JSON.stringify(unido),
  );

  const unido2 = app.appendWithOverlap(
    "El codigo es:\nfunction a() {\n  return 1;\n}",
    "function a() {\n  return 1;\n}\nfunction b() {}",
  );
  check(
    "y no rompe el codigo (no mete saltos de linea en medio)",
    unido2.includes("return 1;\n}") && unido2.split("function a()").length === 2,
    JSON.stringify(unido2.slice(-60)),
  );
}

// ===================================================================
seccion("E57.6: la continuation no mezcla la pregunta nueva con la instruccion");

{
  const { montar: m2 } = require("./qa_helpers.js");
  const app = crearApp({
    dom: crearDom(),
    stubs: {
      settings: { groupChatSystemPrompt: "" },
      chats: [],
      t: (k) => k,
      escapeHtml: (s) => String(s ?? ""),
      isCloudOnlyRoom: () => false,
      isDebateMode: () => false,
    },
  });
  for (const m of [
    "buildExpertRoomHistory",
    "getRoundStartIndex",
    "getCompactionContextNotice",
    "escapeHtml",
    "truncateForContext",
    "marcarCodigoParaContexto",
    "recorteConPrincipioYFinal",
    "stripThinkingBlock",
    "normalizarVallasCodigo",
    "textoDelModelo",
    "getExpertRoomSystemPrompt",
    "getReasoningForContext",
  ]) {
    m2(app, m);
  }

  // Una sala con esta secuencia:
  //   0 usuario: pregunta
  //   1 ai (modelo): respuesta CORTADA (la que se va a continuar)
  //   2 usuario: pregunta NUEVA
  //   3 ai (otro): respuesta a la nueva
  const sala = {
    id: "s1",
    isExpertRoom: true,
    models: ["m1", "m2"],
    messages: [
      { type: "user", content: "pregunta original" },
      { type: "ai", model: "m1", content: "respuesta cortada" },
      { type: "user", content: "pregunta NUEVA" },
      { type: "ai", model: "m2", content: "otra respuesta" },
    ],
  };
  const aContinuar = sala.messages[1];

  const historial = app.buildExpertRoomHistory(sala, "m1", aContinuar);
  const textos = historial.map((h) => String(h.content || ""));

  check(
    "el historial NO lleva la pregunta nueva del usuario",
    !textos.some((t) => t.includes("pregunta NUEVA")),
    JSON.stringify(textos),
  );
  check(
    "ni la respuesta que vino despues",
    !textos.some((t) => t.includes("otra respuesta")),
  );
  check(
    "pero SI lleva el contexto de la pregunta original",
    textos.some((t) => t.includes("pregunta original")),
  );

  // Sin continuation, el historial va COMPLETO (una ronda normal).
  const historialNormal = app.buildExpertRoomHistory(sala, "m1", null);
  const textosNormal = historialNormal.map((h) => String(h.content || ""));
  check(
    "una ronda normal NO recorta el historial",
    textosNormal.some((t) => t.includes("otra respuesta")),
    "la ultima pregunta del usuario va aparte (como mensaje final)",
  );
}

// ===================================================================
seccion("E57.7: el caso REAL de la QA (el del HAR del 02/12/2026)");

{
  // El HAR de la QA (tmp_msn/logs_pruebas/har.har) tiene la peticion que
  // lo demuestra: el system prompt terminaba con la instruccion de
  // continuacion ("...Escribe SOLO la parte que falta") Y el historial
  // tenia la pregunta NUEVA del usuario ("ambas propuestas son
  // aceptadas, gracias por su apoyo"). Las dos cosas a la vez: el modelo
  // no sabia si contestar o continuar, y se lo gastaba en el
  // razonamiento.
  //
  // Aqui se reproduce ESA sala y se comprueba que la peticion que
  // construiria la app ya no lleva las dos cosas.
  const { montar: m3 } = require("./qa_helpers.js");
  const app = crearApp({
    dom: crearDom(),
    stubs: {
      settings: { groupChatSystemPrompt: "" },
      chats: [],
      t: crearTraductor(),
      escapeHtml: (s) => String(s ?? ""),
      isCloudOnlyRoom: () => true,
      isDebateMode: () => true,
    },
  });
  for (const m of [
    "buildExpertRoomHistory",
    "buildDebateHistory",
    "getRoundStartIndex",
    "getCompactionContextNotice",
    "getExpertRoomSystemPrompt",
    "getReasoningForContext",
    "escapeHtml",
    "truncateForContext",
    "marcarCodigoParaContexto",
    "recorteConPrincipioYFinal",
    "stripThinkingBlock",
    "normalizarVallasCodigo",
    "textoDelModelo",
    "getContinuationInstruction",
  ]) {
    m3(app, m);
  }

  // La sala tal y como quedo en la QA:
  const salaReal = {
    id: "sala-qa",
    isExpertRoom: true,
    models: ["gemma4:31b-cloud", "minimax-m3.1-flash:cloud"],
    messages: [
      { type: "user", content: "elaboren la propuesta para un juego de carreras" },
      { type: "ai", model: "gemma4:31b-cloud", content: "Propuesta de gemma" },
      {
        type: "ai",
        model: "minimax-m3.1-flash:cloud",
        content: "Propuesta de minimax (CORTADA, sin cerrar)",
      },
      {
        type: "user",
        content: "ambas propuestas son aceptadas, gracias por su apoyo",
      },
      { type: "ai", model: "gemma4:31b-cloud", content: "De nada, fue un placer" },
    ],
  };
  const aContinuar = salaReal.messages[2];

  const historial = app.buildDebateHistory(salaReal, "minimax-m3.1-flash:cloud", {
    excludeMessage: aContinuar,
  });
  const textos = historial.map((h) => String(h.content || ""));

  check(
    "la peticion NO lleva la pregunta nueva del usuario",
    !textos.some((t) => t.includes("ambas propuestas son aceptadas")),
    "el modelo ya no recibe las dos cosas a la vez",
  );
  check(
    "ni la respuesta que vino despues",
    !textos.some((t) => t.includes("De nada, fue un placer")),
  );
  check(
    "pero SI el contexto de la pregunta original",
    textos.some((t) => t.includes("elaboren la propuesta")),
  );
  check(
    "y la respuesta del OTRO participante (que es de la misma ronda)",
    textos.some((t) => t.includes("Propuesta de gemma")),
  );
}

// ===================================================================
seccion("E57.8: la instruccion de continuacion es coherente con el historial");

{
  const { montar: m2 } = require("./qa_helpers.js");
  const app = crearApp({
    dom: crearDom(),
    stubs: { settings: {}, chats: [], t: crearTraductor() },
  });
  m2(app, "getContinuationInstruction");
  const instruccion = app.getContinuationInstruction({
    content: "cola",
    openFence: null,
  });
  check(
    "la instruccion dice que hay que continuar (no responder de nuevo)",
    /CONTINUAR/i.test(instruccion) && /no respondas de nuevo/i.test(instruccion),
  );
  check(
    "y avisa de que el bloque de codigo puede seguir abierto",
    /```/.test(app.getContinuationInstruction({ content: "x", openFence: "js" })),
    "menciona la valla de cierre",
  );
}

process.exit(resumen().failed === 0 ? 0 : 1);

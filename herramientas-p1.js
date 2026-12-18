/**
 * MSN-AI — E87: las herramientas de PRIORIDAD 1 (solo cliente).
 *
 * QUE ES ESTO
 * ------------
 * El nucleo (herramientas.js) ya trae el REGISTRO, los permisos y los puentes
 * de descubrimiento. Aqui van las herramientas de PRIORIDAD 1: las que solo
 * necesitan al NAVEGADOR (la memoria, las notas, la busqueda en los chats, el
 * checklist, los avisos, el temporizador, la voz, las reacciones) mas la
 * unica que necesita al USUARIO (preguntar_usuario).
 *
 * PRIORIDAD 1 y no 2 porque no tocaron el servidor: todo lo de este fichero
 * funciona sin la API de por medio, asi que la app sigue siendo utilizable
 * aunque el servidor local este apagado (que es como se usa de verdad, en un
 * portatil sin internet).
 *
 * POR QUE ESTAS HERRAMIENTAS NO PIDEN PERMISO
 * --------------------------------------------
 * Ninguna de ellas hace algo que el usuario no pueda hacer el mismo con el
 * raton: leer su propia memoria, buscar en sus chats, poner un emoji o
 * mandarle un aviso. Pedir permiso para eso cansa (el nucleo de permisos ya
 * se encarga de las que si de verdad tocan el disco o la red). El permiso es
 * para lo que actua EN NOMBRE del usuario por fuera de la app.
 *
 * LO QUE NO HACE ESTE FICHERO
 * ---------------------------
 *  - No toca el nucleo: todo lo que necesita del core se comprueba con
 *    `typeof` antes de usarse y, si no esta, se degrada con elegancia (por
 *    ejemplo, los ajustes se guardan en localStorage si no hay saveSettings).
 *  - No inventa datos: lo que llega del modelo puede ser cualquier cosa, asi
 *    que TODO se comprueba (tipo, rango, forma) antes de usarlo.
 *  - No pinta HTML con datos del modelo: todo el texto va con textContent y
 *    createElement (el modelo controla lo que dice, no lo que se inyecta).
 *
 * @file
 */

/* global MSNAI */

// ---------------------------------------------------------------
// 1) AYUDANTES
// ---------------------------------------------------------------
//
// Son metodos de la clase (y no funciones sueltas) por una razon concreta: las
// pruebas del repo montan los metodos de un fichero sobre un objeto minimo
// (tests/unit/qa_helpers.js). Si un metodo llamara a una funcion de este
// fichero que no estuviera montada, el fallo seria "is not a function" y no
// diria que metodo esta roto.

/**
 * E87: recorta un texto a un maximo de caracteres.
 *
 * Por que recorta y no falla: el texto puede venir del modelo (un adjunto, un
 * resultado enorme) y lo que se le devuelve va al contexto, que es el recurso
 * mas escaso de la app.
 *
 * @param {*} valor - Lo que sea
 * @param {number} maximo - El tope de caracteres
 * @returns {string} El texto (recortado)
 */
MSNAI.prototype.recortarTextoHerramienta = function (valor, maximo) {
  const texto =
    typeof valor === "string"
      ? valor
      : valor === null || valor === undefined
        ? ""
        : String(valor);
  const tope = Number.isFinite(maximo) && maximo > 0 ? Math.floor(maximo) : 0;
  if (!tope || texto.length <= tope) return texto;
  return `${texto.slice(0, tope)}…`;
};

/**
 * E87: convierte a numero un valor del modelo, con un tope y un valor por
 * defecto.
 *
 * Por que no basta con Number(): el modelo puede mandar "10", null, "" o
 * "mucho". Con Number() esos casos se convertirian en 0 (un valor SILENCIOSO
 * que significa "cero segundos" o "cero resultados"), y el modelo creeria
 * que la app lo ha entendido.
 *
 * @param {*} valor - Lo que sea
 * @param {number} porDefecto - Si el valor no sirve
 * @param {number} minimo - Tope inferior
 * @param {number} maximo - Tope superior
 * @returns {number} El numero
 */
MSNAI.prototype.numeroHerramienta = function (
  valor,
  porDefecto,
  minimo,
  maximo,
) {
  let n = porDefecto;
  if (typeof valor === "number") {
    n = valor;
  } else if (typeof valor === "string" && valor.trim() !== "") {
    n = Number(valor);
  }
  if (!Number.isFinite(n)) n = porDefecto;
  if (Number.isFinite(minimo) && n < minimo) n = minimo;
  if (Number.isFinite(maximo) && n > maximo) n = maximo;
  return n;
};

/**
 * E87: lee una lista de los ajustes (memoria, notas, tareas).
 *
 * Por que devuelve [] y no undefined: los ajustes pueden venir corruptos del
 * disco (o de una version anterior de la app) y la lista vacia es un estado
 * VALIDO ("no hay nada guardado todavia"), no un error.
 *
 * @param {string} clave - La clave de los ajustes
 * @returns {Array} La lista (nunca null)
 */
MSNAI.prototype.leerListaHerramientas = function (clave) {
  const ajustes = this.settings;
  if (!ajustes || typeof ajustes !== "object") return [];
  const lista = ajustes[clave];
  return Array.isArray(lista) ? lista : [];
};

/**
 * E87: guarda una lista de los ajustes y la PERSISTE.
 *
 * Por que el respaldo en localStorage: el nucleo tiene saveSettings(), pero si
 * este fichero se usa solo (las pruebas lo montan asi) no lo tiene. Se guarda
 * con la MISMA clave que usa la app para los ajustes ("msnai-settings"), con
 * lo que la app lo encuentra al arrancar.
 *
 * @param {string} clave - La clave de los ajustes
 * @param {Array} lista - La lista
 * @returns {boolean} true si se ha podido guardar en disco
 */
MSNAI.prototype.guardarListaHerramientas = function (clave, lista) {
  if (!this.settings || typeof this.settings !== "object") this.settings = {};
  this.settings[clave] = Array.isArray(lista) ? lista : [];
  if (typeof this.saveSettings === "function") {
    try {
      this.saveSettings();
      return true;
    } catch (e) {
      console.warn("⚠️ [E87] No se pudieron guardar los ajustes:", e);
    }
  }
  try {
    if (typeof localStorage !== "undefined" && localStorage) {
      localStorage.setItem("msnai-settings", JSON.stringify(this.settings));
      return true;
    }
  } catch (e) {
    console.warn("⚠️ [E87] No se pudo guardar en localStorage:", e);
  }
  return false;
};

// ---------------------------------------------------------------
// 2) LA TARJETA DE PREGUNTAS (preguntar_usuario)
// ---------------------------------------------------------------
//
// La app todavia no tiene el widget de preguntas, asi que se pinta una tarjeta
// en el area de mensajes con el mismo estilo que el nucleo usa para las
// solicitudes de permiso: una tarjeta que se retira cuando se resuelve.
//
// EL PROBLEMA DE LOS RENDERS (y por que se vigila la tarjeta)
// -----------------------------------------------------------
// `renderMessages()` VACIA el area de mensajes (`innerHTML = ""`) y lo vuelve a
// pintar. Si la tarjeta viviera solo en el DOM, desapareceria en el primer
// render posterior (y el usuario se quedaria esperando una pregunta que no ve
// y el modelo esperando una respuesta que no llega).
//
// Por eso la tarjeta se guarda como NODO y se vigila con un MutationObserver:
// cuando el area se vacia, la tarjeta se vuelve a colar al final. Asi sobrevive
// a cualquier render (streaming, cambio de chat, mensaje nuevo) sin tocar el
// nucleo.

/**
 * E87: pinta la tarjeta de la pregunta en el area de mensajes.
 *
 * @param {object} solicitud - La solicitud (id, preguntas, titulo, chatId)
 * @param {object} ctx - El contexto de la llamada
 * @returns {boolean} true si la tarjeta se ha pintado
 */
MSNAI.prototype.pintarPreguntaUsuario = function (solicitud, ctx) {
  if (!solicitud) return false;
  if (
    typeof document === "undefined" ||
    !document ||
    typeof document.createElement !== "function"
  ) {
    return false;
  }
  const area =
    typeof document.getElementById === "function"
      ? document.getElementById("messages-area")
      : null;
  const destino = area || document.body;
  if (!destino || typeof destino.appendChild !== "function") return false;

  const tarjeta = document.createElement("div");
  tarjeta.className = "tool-question-card";

  if (solicitud.titulo) {
    const titulo = document.createElement("div");
    titulo.className = "tool-question-card-title";
    titulo.textContent = solicitud.titulo;
    tarjeta.appendChild(titulo);
  }

  // Los campos de cada pregunta se guardan para poder leerlos al responder.
  const campos = [];
  for (const pregunta of solicitud.preguntas || []) {
    if (!pregunta) continue;
    const bloque = document.createElement("div");
    bloque.className = "tool-question-item";

    const enunciado = document.createElement("p");
    enunciado.className = "tool-question-text";
    enunciado.textContent = pregunta.texto;
    bloque.appendChild(enunciado);

    // Con opciones: un desplegable (la opcion recomendada va marcada). Sin
    // opciones: un campo de texto (con la respuesta recomendada escrita, para
    // que el usuario solo tenga que confirmar).
    let campo = null;
    const opciones = Array.isArray(pregunta.opciones) ? pregunta.opciones : [];
    if (opciones.length) {
      campo = document.createElement("select");
      campo.className = "tool-question-input";
      const vacia = document.createElement("option");
      vacia.value = "";
      vacia.textContent = "—";
      campo.appendChild(vacia);
      for (const opcion of opciones) {
        const nodo = document.createElement("option");
        nodo.value = opcion;
        nodo.textContent = opcion;
        if (opcion === pregunta.recomendada) nodo.selected = true;
        campo.appendChild(nodo);
      }
    } else {
      campo = document.createElement("input");
      campo.className = "tool-question-input";
      campo.type = "text";
      if (pregunta.recomendada) campo.value = pregunta.recomendada;
    }
    bloque.appendChild(campo);
    tarjeta.appendChild(bloque);
    campos.push({ texto: pregunta.texto, campo });
  }

  const boton = document.createElement("button");
  boton.className = "tool-question-submit";
  boton.type = "button";
  // E87: el texto va traducido (la app tiene 22 idiomas).
  const etiqueta = ctx?.app?.t ? ctx.app.t("chat.tool_question_submit") : "";
  boton.textContent =
    etiqueta && !etiqueta.includes("chat.tool_question_submit")
      ? etiqueta
      : "Responder";
  boton.addEventListener("click", () => {
    const respuestas = [];
    for (const item of campos) {
      const bruto =
        item.campo && typeof item.campo.value === "string" ? item.campo.value : "";
      respuestas.push({
        texto: item.texto,
        // Se recorta la respuesta: lo que el usuario escriba vuelve al modelo
        // en el turno siguiente y ahi cada caracter cuenta.
        respuesta: this.recortarTextoHerramienta(bruto.trim(), 2000),
      });
    }
    this.responderPreguntaUsuario(solicitud.id, respuestas, ctx);
  });
  tarjeta.appendChild(boton);

  destino.appendChild(tarjeta);
  solicitud._tarjeta = tarjeta;
  solicitud._campos = campos;
  this._preguntaViva = solicitud;
  this.vigilarTarjetaPregunta(solicitud, destino);
  return true;
};

/**
 * E87: vigila el area de mensajes para que la tarjeta sobreviva a los renders.
 *
 * Por que un MutationObserver y no envolver `renderMessages`: envolver el
 * metodo del nucleo desde otro fichero es fragil (si el nucleo lo renombra o
 * lo cambia, el envoltorio se queda colgado). El observer solo mira el DOM.
 *
 * @param {object} solicitud - La solicitud
 * @param {object} area - El area de mensajes
 * @returns {void}
 */
MSNAI.prototype.vigilarTarjetaPregunta = function (solicitud, area) {
  if (typeof MutationObserver === "undefined") return;
  try {
    const observador = new MutationObserver(() => {
      this.recolocarTarjetaPregunta(solicitud);
    });
    observador.observe(area, { childList: true });
    solicitud._observador = observador;
  } catch (e) {
    console.warn("⚠️ [E87] No se pudo vigilar la tarjeta de pregunta:", e);
  }
};

/**
 * E87: vuelve a colar la tarjeta en el area de mensajes si un render se la ha
 * llevado.
 *
 * Por que no se cuela en otro chat: la tarjeta es del chat en el que se hizo
 * la pregunta. Si el usuario esta mirando otra conversacion, la tarjeta no
 * aparece; cuando vuelva, el render del chat original la devuelve.
 *
 * @param {object} solicitud - La solicitud
 * @returns {void}
 */
MSNAI.prototype.recolocarTarjetaPregunta = function (solicitud) {
  if (!solicitud || solicitud.resuelta) return;
  const tarjeta = solicitud._tarjeta;
  if (!tarjeta) return;
  if (
    solicitud.chatId &&
    this.currentChatId &&
    solicitud.chatId !== this.currentChatId
  ) {
    return;
  }
  if (typeof document === "undefined" || !document) return;
  const area =
    typeof document.getElementById === "function"
      ? document.getElementById("messages-area")
      : null;
  if (!area || typeof area.appendChild !== "function") return;
  // "¿La tarjeta sigue DENTRO del area?" se mira con contains() y, si el DOM
  // no lo tiene, con la lista de hijos: no con parentNode, porque hay DOM
  // (y hay dobles de prueba) donde quitar un nodo no limpia su parentNode y la
  // tarjeta se creeria pegada al area cuando en realidad se la han llevado.
  // parentNode es el ULTIMO recurso, para cuando no hay ninguna de las dos.
  let dentro = null;
  try {
    if (typeof area.contains === "function") dentro = !!area.contains(tarjeta);
    else if (Array.isArray(area.children)) {
      dentro = area.children.includes(tarjeta);
    }
  } catch (e) {
    dentro = null;
  }
  if (dentro === null) dentro = tarjeta.parentNode === area;
  if (dentro) return;
  try {
    area.appendChild(tarjeta);
    if (typeof tarjeta.scrollIntoView === "function") {
      tarjeta.scrollIntoView({ block: "nearest" });
    }
  } catch (e) {
    console.warn("⚠️ [E87] No se pudo recolocar la tarjeta de pregunta:", e);
  }
};

/**
 * E87: busca una pregunta viva (sin responder) en los chats.
 *
 * @param {string} id - El id de la solicitud
 * @param {object} [ctx] - El contexto (acota al chat)
 * @returns {object|null} La solicitud
 */
MSNAI.prototype.buscarPreguntaUsuario = function (id, ctx = null) {
  const chats = ctx?.chat
    ? [ctx.chat]
    : Array.isArray(this.chats)
      ? this.chats
      : [];
  for (const chat of chats) {
    const solicitudes = Array.isArray(chat?.preguntasUsuario)
      ? chat.preguntasUsuario
      : [];
    for (const solicitud of solicitudes) {
      if (solicitud && solicitud.id === id && !solicitud.resuelta) {
        return solicitud;
      }
    }
  }
  return null;
};

/**
 * E87: el usuario ha contestado la pregunta.
 *
 * @param {string} id - El id de la solicitud
 * @param {Array} respuestas - [{texto, respuesta}]
 * @param {object} [ctx] - El contexto
 * @returns {boolean} true si se ha resuelto
 */
MSNAI.prototype.responderPreguntaUsuario = function (id, respuestas, ctx = null) {
  const solicitud = this.buscarPreguntaUsuario(id, ctx);
  if (!solicitud || solicitud.resuelta) return false;
  solicitud.resuelta = {
    respuestas: Array.isArray(respuestas) ? respuestas : [],
    contestada: Date.now(),
  };
  if (solicitud._resolver) solicitud._resolver(solicitud.resuelta);
  this.retirarPreguntaUsuario(solicitud, ctx);
  return true;
};

/**
 * E87: retira la tarjeta de la pantalla (la pregunta ya esta resuelta).
 *
 * @param {object} solicitud - La solicitud
 * @param {object} [ctx] - El contexto
 * @returns {void}
 */
MSNAI.prototype.retirarPreguntaUsuario = function (solicitud, ctx = null) {
  if (!solicitud) return;
  if (solicitud._observador) {
    try {
      solicitud._observador.disconnect();
    } catch (e) {
      /* el observer ya estaba desconectado: no pasa nada */
    }
    solicitud._observador = null;
  }
  const tarjeta = solicitud._tarjeta;
  if (tarjeta) {
    try {
      if (typeof tarjeta.remove === "function") {
        tarjeta.remove();
      } else if (
        tarjeta.parentNode &&
        typeof tarjeta.parentNode.removeChild === "function"
      ) {
        tarjeta.parentNode.removeChild(tarjeta);
      }
    } catch (e) {
      /* la tarjeta ya no estaba: no pasa nada */
    }
  }
  solicitud._tarjeta = null;
  if (this._preguntaViva === solicitud) this._preguntaViva = null;
  // La solicitud se queda en el chat (con su respuesta) para que se vea que se
  // pregunto: es el mismo criterio que usa el nucleo con los permisos. Es el
  // MISMO objeto que hay en chat.preguntasUsuario, asi que su `resuelta` ya
  // esta puesta y no hay que hacer nada mas.
};

// ---------------------------------------------------------------
// 3) EL ALMACEN DE RESULTADOS GRANDES (leer_resultado)
// ---------------------------------------------------------------
//
// Cuando el nucleo recorta un resultado enorme, lo guarda entero y le pasa al
// modelo su id. El modelo puede PEDIR trozos con leer_resultado, en vez de que
// el resultado se quede para siempre truncado.
//
// Vive en memoria (y no en los ajustes) a proposito: es una cache de un turno,
// no un dato del usuario. Si la app se recarga, la cache se pierde (los ids
// dejan de existir) y la herramienta lo dice con un error claro.

/**
 * E87: guarda un resultado grande y devuelve su id.
 *
 * Por que 20 entradas y 2 MB cada una: un almacen sin limite acaba comiendose
 * la memoria de la pestana, y un resultado de mas de 2 MB no cabe de todos
 * modos en el contexto del modelo (se guardaria recortado y no serviria para
 * nada).
 *
 * @param {string} texto - El texto a guardar
 * @returns {string} El id con el que se puede leer
 */
MSNAI.prototype.almacenarResultadoGrande = function (texto) {
  if (
    !this._resultadosGrandes ||
    typeof this._resultadosGrandes !== "object" ||
    Array.isArray(this._resultadosGrandes)
  ) {
    this._resultadosGrandes = {};
  }
  const contenido = typeof texto === "string" ? texto : String(texto ?? "");
  const tope = 2 * 1024 * 1024;
  const id = `res-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  this._resultadosGrandes[id] =
    contenido.length > tope ? contenido.slice(0, tope) : contenido;
  const ids = Object.keys(this._resultadosGrandes);
  while (ids.length > 20) {
    delete this._resultadosGrandes[ids.shift()];
  }
  return id;
};

/**
 * E87: lee una parte de un resultado grande guardado antes.
 *
 * @param {string} id - El id del resultado
 * @param {number} [desde] - Desde que caracter (por defecto 0)
 * @param {number} [maximo] - Cuantos caracteres (por defecto 4000)
 * @returns {string|null} El trozo, o null si no existe ese id
 */
MSNAI.prototype.leerResultadoGrande = function (id, desde, maximo) {
  if (
    !this._resultadosGrandes ||
    typeof this._resultadosGrandes !== "object" ||
    Array.isArray(this._resultadosGrandes)
  ) {
    return null;
  }
  const clave = String(id || "");
  if (!Object.prototype.hasOwnProperty.call(this._resultadosGrandes, clave)) {
    return null;
  }
  const contenido = String(this._resultadosGrandes[clave] ?? "");
  const inicio = Number.isFinite(desde) && desde > 0 ? Math.floor(desde) : 0;
  const tope = Number.isFinite(maximo) && maximo > 0 ? Math.floor(maximo) : 4000;
  return contenido.slice(inicio, inicio + tope);
};

// ---------------------------------------------------------------
// 4) EL REGISTRO DE LAS HERRAMIENTAS DE PRIORIDAD 1
// ---------------------------------------------------------------

/**
 * E87: registra las herramientas de prioridad 1.
 *
 * Se llama desde el nucleo (herramientas.js) cuando se construye el registro.
 * Todas son "de cliente": no necesitan el servidor, y por eso no piden permiso
 * (el usuario estaAutorizando una busqueda en sus propios chats se cansaria).
 *
 * @returns {void}
 */
MSNAI.prototype.registrarHerramientasP1 = function () {
  const registrar = (def) => {
    // El nucleo (herramientas.js) es quien sabe registrar de verdad. Si no esta
    // cargado (este fichero usado solo), se avisa en vez de reventar.
    if (typeof this.registrarHerramienta !== "function") {
      console.warn(
        "⚠️ [E87] El núcleo de herramientas no está cargado: no se registran las de prioridad 1.",
      );
      return null;
    }
    return this.registrarHerramienta(def);
  };

  // -------------------------------------------------------------
  // 1) preguntar_usuario
  // -------------------------------------------------------------
  registrar({
    nombre: "preguntar_usuario",
    categoria: "interaccion",
    resumen: "Le hace una pregunta al usuario y espera su respuesta.",
    descripcion:
      "Le hace al usuario una pregunta (de una a tres) y ESPERA a que " +
      "conteste: el turno se queda abierto hasta que responda o hasta que " +
      "pasan diez minutos. Usa esta herramienta cuando necesites un dato que " +
      "no puedes deducir (una preferencia, un nombre, una decision) en vez de " +
      "inventarlo o de adivinar.",
    parametros: {
      type: "object",
      properties: {
        preguntas: {
          type: "array",
          description:
            "De 1 a 3 preguntas. Cada una: {texto, opciones?, recomendada?}.",
          items: {
            type: "object",
            properties: {
              texto: { type: "string", description: "La pregunta que se le hace." },
              opciones: {
                type: "array",
                items: { type: "string" },
                description:
                  "Opciones que puede elegir (se muestran en un desplegable).",
              },
              recomendada: {
                type: "string",
                description: "La opcion que se le sugiere (va marcada).",
              },
            },
            required: ["texto"],
          },
        },
        titulo: {
          type: "string",
          description: "Titulo de la tarjeta (opcional).",
        },
      },
      required: ["preguntas"],
    },
    permiso: null,
    ejecutar: async (args, ctx) => {
      // Las preguntas se NORMALIZAN antes de pintar nada: el modelo puede
      // mandar cualquier cosa y una pregunta vacia no se puede hacer.
      const crudas = Array.isArray(args?.preguntas) ? args.preguntas : [];
      const preguntas = [];
      for (const cruda of crudas) {
        if (!cruda || typeof cruda !== "object") continue;
        const texto =
          typeof cruda.texto === "string" ? cruda.texto.trim() : "";
        if (!texto) continue;
        const opciones = [];
        if (Array.isArray(cruda.opciones)) {
          for (const opcion of cruda.opciones) {
            if (typeof opcion !== "string") continue;
            const limpia = opcion.trim();
            if (limpia && !opciones.includes(limpia)) opciones.push(limpia);
          }
        }
        const recomendada =
          typeof cruda.recomendada === "string" ? cruda.recomendada.trim() : "";
        preguntas.push({ texto, opciones, recomendada });
        // Tres es el tope que se le pide al modelo: mas preguntas y el
        // usuario deja de responder (y el turno se queda parado).
        if (preguntas.length >= 3) break;
      }
      if (!preguntas.length) {
        return {
          ok: false,
          resultado: "No hay ninguna pregunta que hacer al usuario.",
        };
      }

      const solicitud = {
        id: `preg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        preguntas,
        titulo:
          typeof args?.titulo === "string" ? args.titulo.trim() : "",
        chatId: ctx?.chatId || ctx?.chat?.id || "",
        creada: Date.now(),
        resuelta: null,
      };
      if (ctx?.chat) {
        if (!Array.isArray(ctx.chat.preguntasUsuario)) {
          ctx.chat.preguntasUsuario = [];
        }
        ctx.chat.preguntasUsuario.push(solicitud);
      }

      const pintada = this.pintarPreguntaUsuario(solicitud, ctx);
      if (!pintada) {
        return {
          ok: false,
          resultado: "No se ha podido mostrar la pregunta al usuario.",
        };
      }

      // El plazo son diez minutos (el mismo que el de los permisos). Se puede
      // cambiar con `herramientaPreguntaMinutos` en los ajustes, que es lo que
      // permite probar la espera sin tener que esperar diez minutos.
      const minutos = this.numeroHerramienta(
        this.settings?.herramientaPreguntaMinutos,
        10,
        0.01,
        120,
      );

      const espera = new Promise((resolve) => {
        const temporizador = setTimeout(() => {
          if (!solicitud.resuelta) {
            solicitud.resuelta = { timeout: true };
            resolve(solicitud.resuelta);
          }
        }, minutos * 60 * 1000);
        solicitud._resolver = (r) => {
          clearTimeout(temporizador);
          resolve(r);
        };
      });

      const respuesta = await espera;
      this.retirarPreguntaUsuario(solicitud, ctx);

      const contestas =
        respuesta && Array.isArray(respuesta.respuestas)
          ? respuesta.respuestas
          : [];
      if (!contestas.length) {
        return { ok: false, resultado: "el usuario no ha contestado" };
      }
      return {
        ok: true,
        resultado: JSON.stringify({ respuestas: contestas }),
      };
    },
  });

  // -------------------------------------------------------------
  // 2) memoria
  // -------------------------------------------------------------
  registrar({
    nombre: "memoria",
    categoria: "datos",
    resumen: "Memorias del usuario que sobreviven a las sesiones.",
    descripcion:
      "Guarda, lista y borra datos que el usuario quiere que recuerdes entre " +
      "sesiones (su nombre, su servidor, sus preferencias). Usa esta " +
      "herramienta cuando el usuario te diga algo que debe durar mas que esta " +
      "conversacion, y antes de preguntar algo que podrias tener guardado.",
    parametros: {
      type: "object",
      properties: {
        accion: {
          type: "string",
          enum: ["listar", "guardar", "borrar"],
          description: "Que hacer con las memorias.",
        },
        contenido: {
          type: "string",
          description: "Lo que se guarda (accion guardar).",
        },
        id: {
          type: "string",
          description: "El id de la memoria que hay que borrar (accion borrar).",
        },
      },
      required: ["accion"],
    },
    permiso: null,
    ejecutar: async (args) => {
      const accion = String(args?.accion || "").trim().toLowerCase();
      const lista = this.leerListaHerramientas("herramientasMemoria");

      if (accion === "listar") {
        // Se listan las 50 ultimas (las mas recientes son las que se usan) y
        // cada una recortada: una memoria de 50 000 caracteres no cabe en el
        // contexto y lo que el modelo necesita es el dato, no el historico.
        const vista = lista.slice(-50).map((memoria) => ({
          id: memoria?.id || "",
          contenido: this.recortarTextoHerramienta(memoria?.contenido, 500),
          creado: memoria?.creado || "",
        }));
        return { ok: true, resultado: JSON.stringify(vista) };
      }

      if (accion === "guardar") {
        const contenido =
          typeof args?.contenido === "string" ? args.contenido.trim() : "";
        if (!contenido) {
          return { ok: false, resultado: "Falta el contenido de la memoria." };
        }
        const nueva = {
          id: `mem-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          contenido: this.recortarTextoHerramienta(contenido, 5000),
          creado: new Date().toISOString(),
        };
        lista.push(nueva);
        // Tope de 200 memorias: son datos del usuario, no un archivo, y una
        // lista sin fin acaba empujando a los chats del almacenamiento.
        while (lista.length > 200) lista.shift();
        this.guardarListaHerramientas("herramientasMemoria", lista);
        return { ok: true, resultado: JSON.stringify(nueva) };
      }

      if (accion === "borrar") {
        const id = String(args?.id || "").trim();
        if (!id) {
          return {
            ok: false,
            resultado: "Falta el id de la memoria que hay que borrar.",
          };
        }
        const quedan = lista.filter((memoria) => memoria?.id !== id);
        if (quedan.length === lista.length) {
          return {
            ok: false,
            resultado: `No hay ninguna memoria con el id "${id}".`,
          };
        }
        this.guardarListaHerramientas("herramientasMemoria", quedan);
        return {
          ok: true,
          resultado: JSON.stringify({ id, borrada: true, quedan: quedan.length }),
        };
      }

      return {
        ok: false,
        resultado: `Acción desconocida: "${accion}". Usa listar, guardar o borrar.`,
      };
    },
  });

  // -------------------------------------------------------------
  // 3) buscar_chats
  // -------------------------------------------------------------
  registrar({
    nombre: "buscar_chats",
    categoria: "contexto",
    resumen: "Busca una cosa en los chats del usuario.",
    descripcion:
      "Busca una cadena en los chats del usuario (en el titulo y en el " +
      "contenido) y devuelve los chats donde aparece, con los fragmentos que " +
      "la contienen. Usa esta herramienta cuando el usuario pregunte por " +
      "algo que dijo en OTRA conversacion.",
    parametros: {
      type: "object",
      properties: {
        consulta: { type: "string", description: "Lo que se busca." },
        max_resultados: {
          type: "number",
          description:
            "Cuantos chats devolver como maximo (por defecto 10, tope 20).",
        },
      },
      required: ["consulta"],
    },
    permiso: null,
    ejecutar: async (args) => {
      const consulta = String(args?.consulta || "").trim().toLowerCase();
      if (!consulta) {
        return { ok: false, resultado: "Falta la consulta." };
      }
      const maximo = this.numeroHerramienta(args?.max_resultados, 10, 1, 20);
      const chats = Array.isArray(this.chats) ? this.chats : [];
      const encontrados = [];

      for (const chat of chats) {
        if (!chat || typeof chat !== "object") continue;
        if (encontrados.length >= maximo) break;
        const titulo = String(chat.title || "");
        const fragmentos = [];
        const mensajes = Array.isArray(chat.messages) ? chat.messages : [];
        for (const mensaje of mensajes) {
          if (!mensaje) continue;
          const contenido =
            typeof mensaje.content === "string" ? mensaje.content : "";
          if (!contenido) continue;
          const pos = contenido.toLowerCase().indexOf(consulta);
          if (pos < 0) continue;
          // El fragmento se recorta ALREDEDOR de la coincidencia: un mensaje
          // entero puede ocupar mas contexto que la propia respuesta.
          const inicio = Math.max(0, pos - 80);
          fragmentos.push(
            this.recortarTextoHerramienta(
              contenido.slice(inicio, pos + 120),
              200,
            ),
          );
          if (fragmentos.length >= 5) break;
        }
        const enTitulo = titulo.toLowerCase().includes(consulta);
        if (!enTitulo && !fragmentos.length) continue;
        encontrados.push({
          chat_id: String(chat.id || ""),
          titulo,
          modelo: String(chat.model || ""),
          fragmentos,
        });
      }

      return { ok: true, resultado: JSON.stringify(encontrados) };
    },
  });

  // -------------------------------------------------------------
  // 4) ver_chat
  // -------------------------------------------------------------
  registrar({
    nombre: "ver_chat",
    categoria: "contexto",
    resumen: "Devuelve el contenido de un chat concreto.",
    descripcion:
      "Devuelve el contenido de un chat concreto (titulo, modelo y mensajes). " +
      "Usa esta herramienta DESPUES de buscar_chats, que es quien te da el " +
      "chat_id, cuando el fragmento que te devolvio no te basta.",
    parametros: {
      type: "object",
      properties: {
        chat_id: {
          type: "string",
          description: "El id del chat (buscar_chats lo devuelve).",
        },
        max_mensajes: {
          type: "number",
          description:
            "Cuantos mensajes devolver como maximo (por defecto 50, tope 50).",
        },
      },
      required: ["chat_id"],
    },
    permiso: null,
    ejecutar: async (args) => {
      const id = String(args?.chat_id || "").trim();
      if (!id) {
        return { ok: false, resultado: "Falta el chat_id." };
      }
      const chats = Array.isArray(this.chats) ? this.chats : [];
      const chat = chats.find((c) => c && String(c.id || "") === id);
      if (!chat) {
        return {
          ok: false,
          resultado: `No hay ningún chat con el id "${id}".`,
        };
      }
      const maximo = this.numeroHerramienta(args?.max_mensajes, 50, 1, 50);
      const mensajes = Array.isArray(chat.messages) ? chat.messages : [];
      const vista = [];
      // Los ULTIMOS mensajes: de un chat largo, lo que importa es el final
      // (y es lo que el usuario acaba de decir).
      for (const mensaje of mensajes.slice(-maximo)) {
        if (!mensaje) continue;
        vista.push({
          tipo: String(mensaje.type || ""),
          contenido: this.recortarTextoHerramienta(mensaje.content, 2000),
        });
      }
      return {
        ok: true,
        resultado: JSON.stringify({
          titulo: String(chat.title || ""),
          modelo: String(chat.model || ""),
          mensajes: vista,
        }),
      };
    },
  });

  // -------------------------------------------------------------
  // 5) reaccionar_a_mensaje
  // -------------------------------------------------------------
  registrar({
    nombre: "reaccionar_a_mensaje",
    categoria: "interaccion",
    resumen: "Pone un emoji (un tapback) en un mensaje del chat actual.",
    descripcion:
      "Reacciona con un emoji a un mensaje del chat actual (un 'tapback' de " +
      "iMessage). El indice es la posicion del mensaje en el historial, " +
      "empezando por 0 (el primer mensaje del chat es el 0). Usa esta " +
      "herramienta para responder con un emoji sin escribir texto.",
    parametros: {
      type: "object",
      properties: {
        indice_mensaje: {
          type: "number",
          description:
            "Posicion del mensaje en el historial del chat actual (0 = el primero).",
        },
        emoji: { type: "string", description: "El emoji de la reaccion." },
      },
      required: ["indice_mensaje", "emoji"],
    },
    permiso: null,
    ejecutar: async (args, ctx) => {
      const chat = ctx?.chat;
      if (!chat || !Array.isArray(chat.messages)) {
        return {
          ok: false,
          resultado: "Esta herramienta solo funciona dentro de un chat.",
        };
      }
      // El indice NO se recorta: si el modelo se equivoca al contar, hay que
      // decirle que se ha equivocado (un indice recortado reaccionaria al
      // mensaje equivocado y el usuario no lo sabria).
      const indice = Number(args?.indice_mensaje);
      if (!Number.isInteger(indice) || indice < 0 || indice >= chat.messages.length) {
        return {
          ok: false,
          resultado: `El índice ${args?.indice_mensaje} no está en el historial (hay ${chat.messages.length} mensajes).`,
        };
      }
      const emoji = typeof args?.emoji === "string" ? args.emoji.trim() : "";
      if (!emoji) {
        return { ok: false, resultado: "Falta el emoji de la reacción." };
      }
      const mensaje = chat.messages[indice];
      if (!mensaje || typeof mensaje !== "object") {
        return { ok: false, resultado: "Ese mensaje no existe." };
      }
      if (!Array.isArray(mensaje.reacciones)) mensaje.reacciones = [];
      if (!mensaje.reacciones.includes(emoji)) {
        mensaje.reacciones.push(emoji);
      }

      if (typeof this.saveChats === "function") {
        try {
          this.saveChats();
        } catch (e) {
          console.warn("⚠️ [E87] No se pudieron guardar los chats:", e);
        }
      }
      // Solo se repinta el chat que se esta viendo (revisar otro chat
      // taparia lo que el usuario esta leyendo).
      if (
        chat.id === this.currentChatId &&
        typeof this.renderMessages === "function"
      ) {
        try {
          this.renderMessages(chat);
        } catch (e) {
          console.warn("⚠️ [E87] No se pudo repintar el chat:", e);
        }
      }
      return { ok: true, resultado: "reaccion anadida" };
    },
  });

  // -------------------------------------------------------------
  // 6) notas
  // -------------------------------------------------------------
  registrar({
    nombre: "notas",
    categoria: "datos",
    resumen: "Notas del usuario (con titulo y texto).",
    descripcion:
      "Gestiona notas del usuario: bloques con titulo y texto que se guardan " +
      "entre sesiones. Usa esta herramienta cuando el usuario te pida que " +
      "apunte algo, o cuando te pida lo que habia apuntado antes.",
    parametros: {
      type: "object",
      properties: {
        accion: {
          type: "string",
          enum: ["listar", "leer", "guardar", "borrar"],
          description: "Que hacer con las notas.",
        },
        id: {
          type: "string",
          description: "El id de la nota (leer y borrar).",
        },
        titulo: { type: "string", description: "El titulo (guardar)." },
        contenido: { type: "string", description: "El texto (guardar)." },
      },
      required: ["accion"],
    },
    permiso: null,
    ejecutar: async (args) => {
      const accion = String(args?.accion || "").trim().toLowerCase();
      const lista = this.leerListaHerramientas("herramientasNotas");

      if (accion === "listar") {
        const vista = lista.slice(-50).map((nota) => ({
          id: nota?.id || "",
          titulo: this.recortarTextoHerramienta(nota?.titulo, 120),
          // Solo el principio: listar es para saber QUE hay, no para leerlo
          // entero (para eso esta "leer").
          contenido: this.recortarTextoHerramienta(nota?.contenido, 300),
          creado: nota?.creado || "",
        }));
        return { ok: true, resultado: JSON.stringify(vista) };
      }

      if (accion === "leer") {
        const id = String(args?.id || "").trim();
        if (!id) {
          return { ok: false, resultado: "Falta el id de la nota." };
        }
        const nota = lista.find((n) => n && n.id === id);
        if (!nota) {
          return {
            ok: false,
            resultado: `No hay ninguna nota con el id "${id}".`,
          };
        }
        return {
          ok: true,
          resultado: JSON.stringify({
            id: nota.id,
            titulo: nota.titulo || "",
            contenido: this.recortarTextoHerramienta(nota.contenido, 8000),
            creado: nota.creado || "",
          }),
        };
      }

      if (accion === "guardar") {
        const contenido =
          typeof args?.contenido === "string" ? args.contenido.trim() : "";
        if (!contenido) {
          return { ok: false, resultado: "Falta el contenido de la nota." };
        }
        const nota = {
          id: `nota-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          titulo:
            typeof args?.titulo === "string"
              ? this.recortarTextoHerramienta(args.titulo.trim(), 120)
              : "",
          contenido: this.recortarTextoHerramienta(contenido, 8000),
          creado: new Date().toISOString(),
        };
        lista.push(nota);
        while (lista.length > 200) lista.shift();
        this.guardarListaHerramientas("herramientasNotas", lista);
        return { ok: true, resultado: JSON.stringify(nota) };
      }

      if (accion === "borrar") {
        const id = String(args?.id || "").trim();
        if (!id) {
          return { ok: false, resultado: "Falta el id de la nota que hay que borrar." };
        }
        const quedan = lista.filter((nota) => nota?.id !== id);
        if (quedan.length === lista.length) {
          return {
            ok: false,
            resultado: `No hay ninguna nota con el id "${id}".`,
          };
        }
        this.guardarListaHerramientas("herramientasNotas", quedan);
        return {
          ok: true,
          resultado: JSON.stringify({ id, borrada: true, quedan: quedan.length }),
        };
      }

      return {
        ok: false,
        resultado: `Acción desconocida: "${accion}". Usa listar, leer, guardar o borrar.`,
      };
    },
  });

  // -------------------------------------------------------------
  // 7) tareas
  // -------------------------------------------------------------
  registrar({
    nombre: "tareas",
    categoria: "productividad",
    resumen: "Checklist de los pasos de un trabajo.",
    descripcion:
      "Gestiona una lista de tareas (un checklist) para un trabajo de varios " +
      "pasos. 'crear' reemplaza la lista completa, 'actualizar' cambia el " +
      "estado de una tarea y 'borrar' la quita. Devuelve SIEMPRE la lista " +
      "completa, para que sepas como va el trabajo sin tener que preguntar.",
    parametros: {
      type: "object",
      properties: {
        accion: {
          type: "string",
          enum: ["listar", "crear", "actualizar", "borrar"],
          description: "Que hacer con la lista de tareas.",
        },
        tareas: {
          type: "array",
          description: "La lista COMPLETA de tareas (accion crear).",
          items: {
            type: "object",
            properties: {
              texto: { type: "string", description: "Lo que hay que hacer." },
              estado: {
                type: "string",
                enum: ["pendiente", "en_curso", "hecha", "cancelada"],
                description: "El estado (por defecto, pendiente).",
              },
            },
            required: ["texto"],
          },
        },
        indice: {
          type: "number",
          description:
            "La posicion de la tarea a cambiar o borrar (base 0).",
        },
        estado: {
          type: "string",
          enum: ["pendiente", "en_curso", "hecha", "cancelada"],
          description: "El estado nuevo (accion actualizar).",
        },
      },
      required: ["accion"],
    },
    permiso: null,
    ejecutar: async (args) => {
      const accion = String(args?.accion || "").trim().toLowerCase();
      const lista = this.leerListaHerramientas("herramientasTareas");
      const estados = ["pendiente", "en_curso", "hecha", "cancelada"];

      if (accion === "listar") {
        return { ok: true, resultado: JSON.stringify(lista) };
      }

      if (accion === "crear") {
        // 'crear' REEMPLAZA la lista (el patron de todo_write): el modelo
        // manda el plan completo y asi no se acumulan planes viejos.
        const crudas = Array.isArray(args?.tareas) ? args.tareas : [];
        const nuevas = [];
        for (const cruda of crudas) {
          if (!cruda || typeof cruda !== "object") continue;
          const texto =
            typeof cruda.texto === "string" ? cruda.texto.trim() : "";
          if (!texto) continue;
          const estado = estados.includes(String(cruda.estado || ""))
            ? String(cruda.estado)
            : "pendiente";
          nuevas.push({ texto, estado, creado: new Date().toISOString() });
          if (nuevas.length >= 50) break;
        }
        this.guardarListaHerramientas("herramientasTareas", nuevas);
        return { ok: true, resultado: JSON.stringify(nuevas) };
      }

      if (accion === "actualizar") {
        const indice = Number(args?.indice);
        if (!Number.isInteger(indice) || indice < 0 || indice >= lista.length) {
          return {
            ok: false,
            resultado: `El índice ${args?.indice} no está en la lista (hay ${lista.length} tareas).`,
          };
        }
        if (!lista[indice] || typeof lista[indice] !== "object") {
          return {
            ok: false,
            resultado: `La tarea ${indice} no está bien formada.`,
          };
        }
        const estado = String(args?.estado || "").trim();
        if (!estados.includes(estado)) {
          return {
            ok: false,
            resultado: `Estado no válido: "${estado}". Usa ${estados.join(", ")}.`,
          };
        }
        lista[indice].estado = estado;
        this.guardarListaHerramientas("herramientasTareas", lista);
        return { ok: true, resultado: JSON.stringify(lista) };
      }

      if (accion === "borrar") {
        // Sin indice se borra la lista entera; con indice, solo esa tarea.
        const vacio =
          args?.indice === undefined ||
          args?.indice === null ||
          args?.indice === "";
        if (vacio) {
          this.guardarListaHerramientas("herramientasTareas", []);
          return { ok: true, resultado: JSON.stringify([]) };
        }
        const indice = Number(args.indice);
        if (!Number.isInteger(indice) || indice < 0 || indice >= lista.length) {
          return {
            ok: false,
            resultado: `El índice ${args.indice} no está en la lista (hay ${lista.length} tareas).`,
          };
        }
        lista.splice(indice, 1);
        this.guardarListaHerramientas("herramientasTareas", lista);
        return { ok: true, resultado: JSON.stringify(lista) };
      }

      return {
        ok: false,
        resultado: `Acción desconocida: "${accion}". Usa listar, crear, actualizar o borrar.`,
      };
    },
  });

  // -------------------------------------------------------------
  // 8) notificar
  // -------------------------------------------------------------
  registrar({
    nombre: "notificar",
    categoria: "interaccion",
    resumen: "Manda un aviso al usuario.",
    descripcion:
      "Manda un aviso al usuario (una notificacion en la esquina de la app). " +
      "Usa esta herramienta para avisar de algo que ha pasado sin escribir un " +
      "mensaje en el chat (un trabajo largo que ha terminado, un error).",
    parametros: {
      type: "object",
      properties: {
        mensaje: { type: "string", description: "El texto del aviso." },
        titulo: {
          type: "string",
          description: "Un titulo para el aviso (opcional).",
        },
      },
      required: ["mensaje"],
    },
    permiso: null,
    ejecutar: async (args) => {
      const mensaje =
        typeof args?.mensaje === "string" ? args.mensaje.trim() : "";
      if (!mensaje) {
        return { ok: false, resultado: "Falta el mensaje del aviso." };
      }
      // showNotification() solo admite un texto: el titulo se antepone al
      // mensaje (es lo mas parecido a un titulo que se puede hacer).
      const titulo =
        typeof args?.titulo === "string" ? args.titulo.trim() : "";
      const texto = titulo ? `${titulo}: ${mensaje}` : mensaje;
      if (typeof this.showNotification !== "function") {
        return {
          ok: false,
          resultado: "Esta app no puede mostrar notificaciones.",
        };
      }
      try {
        this.showNotification(texto, "info");
      } catch (e) {
        return {
          ok: false,
          resultado: `No se pudo mostrar el aviso: ${e?.message || e}`,
        };
      }
      return { ok: true, resultado: "aviso enviado" };
    },
  });

  // -------------------------------------------------------------
  // 9) temporizador
  // -------------------------------------------------------------
  registrar({
    nombre: "temporizador",
    categoria: "utilidad",
    resumen: "Programa un aviso para dentro de X segundos.",
    descripcion:
      "Programa un aviso para dentro de X segundos (el maximo es un dia). NO " +
      "bloquea: devuelve enseguida y el aviso sale solo. Usa esta herramienta " +
      "cuando el usuario pida que le avises en un rato.",
    parametros: {
      type: "object",
      properties: {
        segundos: {
          type: "number",
          description: "Cuantos segundos esperar (maximo 86400, un dia).",
        },
        mensaje: {
          type: "string",
          description: "El texto del aviso (opcional).",
        },
      },
      required: ["segundos"],
    },
    permiso: null,
    ejecutar: async (args) => {
      const segundos = Number(args?.segundos);
      if (!Number.isFinite(segundos)) {
        return {
          ok: false,
          resultado: "El número de segundos no es válido.",
        };
      }
      if (segundos <= 0) {
        return {
          ok: false,
          resultado:
            "El temporizador necesita un número de segundos mayor que cero.",
        };
      }
      // Un dia es el tope: mas que eso no es un temporizador, es una alarma
      // que el usuario no va a notar.
      if (segundos > 86400) {
        return {
          ok: false,
          resultado:
            "El temporizador no puede durar más de 86400 segundos (un día).",
        };
      }
      const mensaje =
        typeof args?.mensaje === "string" && args.mensaje.trim()
          ? args.mensaje.trim()
          : "El temporizador ha terminado.";
      const app = this;
      try {
        setTimeout(() => {
          try {
            if (typeof app.showNotification === "function") {
              app.showNotification(mensaje, "info");
            } else {
              console.log(`⏰ [E87] ${mensaje}`);
            }
          } catch (e) {
            console.warn("⚠️ [E87] No se pudo mostrar el aviso del temporizador:", e);
          }
        }, segundos * 1000);
      } catch (e) {
        return {
          ok: false,
          resultado: `No se pudo programar el temporizador: ${e?.message || e}`,
        };
      }
      return {
        ok: true,
        resultado: `temporizador programado para ${segundos} segundos`,
      };
    },
  });

  // -------------------------------------------------------------
  // 10) voz
  // -------------------------------------------------------------
  registrar({
    nombre: "voz",
    categoria: "utilidad",
    resumen: "Lee un texto en voz alta.",
    descripcion:
      "Lee un texto en voz alta con la sintesis de voz del navegador. Usa esta " +
      "herramienta cuando el usuario pida que le leas algo en voz alta.",
    parametros: {
      type: "object",
      properties: {
        texto: { type: "string", description: "El texto que se lee." },
        idioma: {
          type: "string",
          description:
            "El idioma de la lectura (por ejemplo, 'es-ES'). Opcional.",
        },
      },
      required: ["texto"],
    },
    permiso: null,
    ejecutar: async (args) => {
      const texto = typeof args?.texto === "string" ? args.texto.trim() : "";
      if (!texto) {
        return { ok: false, resultado: "Falta el texto que hay que leer." };
      }
      const ventana = typeof window !== "undefined" ? window : null;
      if (
        !ventana ||
        !ventana.speechSynthesis ||
        typeof ventana.speechSynthesis.speak !== "function" ||
        typeof ventana.SpeechSynthesisUtterance !== "function"
      ) {
        return {
          ok: false,
          resultado: "este navegador no tiene sintesis de voz",
        };
      }
      try {
        const locucion = new ventana.SpeechSynthesisUtterance(texto);
        const idioma =
          typeof args?.idioma === "string" ? args.idioma.trim() : "";
        if (idioma) locucion.lang = idioma;
        ventana.speechSynthesis.speak(locucion);
      } catch (e) {
        return {
          ok: false,
          resultado: `No se pudo leer en voz alta: ${e?.message || e}`,
        };
      }
      return {
        ok: true,
        resultado: `leyendo en voz alta (${texto.length} caracteres)`,
      };
    },
  });

  // -------------------------------------------------------------
  // 11) leer_resultado
  // -------------------------------------------------------------
  registrar({
    nombre: "leer_resultado",
    categoria: "contexto",
    resumen: "Lee una parte de un resultado largo que se guardo antes.",
    descripcion:
      "Lee una parte de un resultado largo que se guardo antes (la app te " +
      "dara su id). Usa esta herramienta cuando un resultado se haya recortado " +
      "y necesites el resto: no vuelvas a pedirlo entero.",
    parametros: {
      type: "object",
      properties: {
        id: { type: "string", description: "El id del resultado guardado." },
        desde: {
          type: "number",
          description: "Desde que caracter se lee (por defecto, 0).",
        },
        max_caracteres: {
          type: "number",
          description:
            "Cuantos caracteres leer (por defecto 4000, tope 100000).",
        },
      },
      required: ["id"],
    },
    permiso: null,
    ejecutar: async (args) => {
      const id = String(args?.id || "").trim();
      if (!id) {
        return { ok: false, resultado: "Falta el id del resultado." };
      }
      const desde = this.numeroHerramienta(args?.desde, 0, 0, 1000000000);
      const maximo = this.numeroHerramienta(args?.max_caracteres, 4000, 1, 100000);
      const texto = this.leerResultadoGrande(id, desde, maximo);
      if (texto === null) {
        return {
          ok: false,
          resultado: `No hay ningun resultado guardado con el id "${id}".`,
        };
      }
      return { ok: true, resultado: texto };
    },
  });
};

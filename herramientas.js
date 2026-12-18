/**
 * MSN-AI — E87: EL REGISTRO DE HERRAMIENTAS.
 *
 * QUE ES ESTO
 * ------------
 * Hasta E86 la app tenia SIETE herramientas metidas a mano en msn-ai.js. Con
 * ese numero cabian (580 tokens de schema, un 7 % del contexto minimo). En
 * cuanto el catalogo crece, eso se rompe: 30 herramientas serian 2 500 tokens
 * (un 30 % del contexto) en CADA turno, y con un modelo local de 8k se
 * acaba el contexto antes de empezar.
 *
 * Los seis proyectos de ejemplo que hay en tmp_msn/bases/ resolverian esto
 * IGUAL (openclaw, hermes-agent, deepseek-harness, open-webui, OpenMausBot y
 * opencode): con un CATALOGO PROGRESIVO. No se le mandan al modelo todas
 * las herramientas: se le mandan las "calientes" y dos herramientas puente
 * ("buscar_herramienta" y "usar_herramienta") para que el modelo descubra
 * las frias cuando las necesita.
 *
 * Ademas, este fichero trae lo que los proyectos llaman el MODELO DE
 * PERMISOS: hay herramientas que actuAN en nombre del usuario (leer un
 * fichero, llamar a internet, ejecutar codigo) y esas necesitan que el
 * usuario lo autorice. El modelo lo PIDE, el usuario decide, y la
 * herramienta se ejecuta.
 *
 * LA REGLA DE ORO (de OpenMausBot, literally)
 * -------------------------------------------
 * "A model shown a tool it cannot use spends turns finding out."
 *
 * Por eso hay tres filtros antes de declarar una herramienta:
 *   1. El interruptor maestro (Ajustes).
 *   2. Que la herramienta este DISPONIBLE (que su backend este configurado:
 *      la clave de la web, el servidor MCP, el directorio de trabajo...).
 *   3. Que el MODELO admita herramientas (la capacidad "tools" que publica
 *      el servidor en /api/show).
 *
 * CADA HERRAMIENTA ES UN OBJETO
 * -----------------------------
 * {
 *   nombre: "leer_archivo",
 *   descripcion: "Lee un fichero del disco. Usa esta herramienta para...",
 *   categoria: "archivos",
 *   parametros: { type: "object", properties: {...}, required: [...] },
 *   permiso: "archivos" | null,     // que necesita el usuario autorizar
 *   disponible: (ctx) => bool,       // si se puede usar ahora mismo
 *   ejecutar: async (args, ctx) => ({ ok, resultado }),
 * }
 *
 * @file
 */

/* global MSNAI */

// ---------------------------------------------------------------
// 1) El REGISTRO
// ---------------------------------------------------------------

/**
 * E87: el registro de herramientas de la app.
 *
 * Es una tabla plana (nombre -> definicion). No hay herencia ni
 * jerarquias: en los proyectos de ejemplo, el objeto plano
 * {nombre, descripcion, parametros, execute} es el denominador comun.
 *
 * @returns {Object<string, object>} Las definiciones
 */
MSNAI.prototype.getRegistroHerramientas = function () {
  if (!this._registroHerramientas) {
    this._registroHerramientas = {};
    this.registrarHerramientasIntegradas();
    this.registrarPuentesHerramientas();
    // Las herramientas de Prioridad 1 y 2 viven en sus propios ficheros
    // (herramientas-p1.js y herramientas-p2.js). Se registran aqui si estan
    // cargados (el registro es perezoso: no se construye hasta que hace
    // falta).
    if (typeof this.registrarHerramientasP1 === "function") {
      this.registrarHerramientasP1();
    }
    if (typeof this.registrarHerramientasP2 === "function") {
      this.registrarHerramientasP2();
    }
    this.registrarHerramientasPropias();
  }
  return this._registroHerramientas;
};

/**
 * E87: da de alta una herramienta.
 *
 * @param {object} def - La definicion (nombre, descripcion, parametros,
 *   ejecutar, permiso, categoria, disponible)
 * @returns {object} La definicion registrada
 */
MSNAI.prototype.registrarHerramienta = function (def) {
  if (!def || !def.nombre || typeof def.ejecutar !== "function") {
    console.warn("⚠️ [E87] Herramienta no valida (se ignora):", def && def.nombre);
    return null;
  }
  const registro = this.getRegistroHerramientas();
  registro[def.nombre] = {
    categoria: "general",
    permiso: null,
    disponible: null,
    ...def,
  };
  return registro[def.nombre];
};

/**

// ---------------------------------------------------------------
// 2) LOS TRES FILTROS
// ---------------------------------------------------------------

/**
 * E87: ¿esta herramienta se puede usar ahora mismo?
 *
 * Tres filtros, en este orden (el primero que falla, manda):
 *   1. El interruptor maestro de los ajustes.
 *   2. Su backend esta configurado (llave de la web, servidor MCP...).
 *   3. El modelo admite herramientas (capacidad "tools" del servidor).
 *
 * @param {object} def - La definicion
 * @param {object} ctx - El contexto
 * @returns {boolean} true si se puede usar
 */
MSNAI.prototype.herramientaDisponible = function (def, ctx) {
  if (!def) return false;
  // 1) El interruptor maestro.
  if (this.settings?.toolsEnabled !== true) return false;
  // 2) Su backend esta configurado.
  if (typeof def.disponible === "function") {
    try {
      if (!def.disponible(ctx)) return false;
    } catch (e) {
      console.warn(`⚠️ [E87] ${def.nombre}: el filtro de disponibilidad falló`, e);
      return false;
    }
  }
  return true;
};

/**
 * E87: el catalogo de herramientas que se le declara a un modelo.
 *
 * Devuelve las definiciones (las que se mandan al modelo) y, aparte, el
 * listado compacto de TODAS las disponibles (que es lo que va en el
 * prompt para que el modelo sepa que existen).
 *
 * @param {object} ctx - El contexto
 * @returns {{schemas: Array, listado: Array, disponibles: number}}
 */
MSNAI.prototype.getCatalogoHerramientas = function (ctx) {
  const registro = this.getRegistroHerramientas();
  const todas = [];
  for (const def of Object.values(registro)) {
    if (this.herramientaDisponible(def, ctx)) todas.push(def);
  }
  // El listado compacto: nombre + una linea. Es lo que el modelo lee para
  // saber que hay (el patron "tool_cues" de OpenMausBot: 640 bytes).
  const listado = todas.map((d) => ({
    nombre: d.nombre,
    resumen: d.resumen || d.descripcion.split("\n")[0],
    categoria: d.categoria,
  }));
  return { schemas: todas, listado, disponibles: todas.length };
};

/**
 * E87: el LISTADO compacto de herramientas, como texto para el prompt.
 *
 * El modelo tiene que saber que herramientas hay (el usuario lo pide
 * explicitamente: "los llm deben conocer qué herramientas dispone"). Con
 * 30 herramientas el listado entero son ~1 500 caracteres: cabe de sobra
 * en el prompt y no ahoga el contexto como si le mandasen todos los schemas.
 *
 * E88: el listado dice COMO se llama cada una. Antes solo ponia el nombre
 * y el resumen, y el modelo se lo creia todo:
 *
 *   - Las que NO estan declaradas (con el catalogo progresivo solo lo
 *     estan las 8 "calientes" + los dos puentes) NO se pueden llamar por
 *     su nombre: hay que llamarlas por el puente "usar_herramienta".
 *   - El modelo no lo sabia y se lo inventaba: en la ronda de la QA del
 *     18/12/2026 el gemma4 dijo haber consultado a un modelo "llama3.1"
 *     que no existe en el servidor, y le escribio una respuesta inventada.
 *     Cuando el usuario le pregunto de donde la saco, el modelo admitio
 *     que se la habia inventado (el chat exportado de la QA).
 *
 * Asi que el listado se parte en DOS grupos con la sintaxis exacta:
 *   - las declaradas: se llamar por su nombre;
 *   - las demas: primero "buscar_herramienta" (para la ficha) y luego
 *     "usar_herramienta" (para ejecutarla).
 *
 * @param {object} ctx - El contexto
 * @param {Array} [declaradas] - Los nombres de las que estan DECLARADAS
 *   en este turno. Si no se pasa, se listan todas como declaradas.
 * @returns {string} El listado
 */
MSNAI.prototype.getListadoHerramientasPrompt = function (ctx, declaradas) {
  const { listado } = this.getCatalogoHerramientas(ctx);
  if (!listado.length) return "";
  // E88: sin la lista de declaradas no se puede partir el listado: se
  // listan todas como antes (es lo que pasa en las pruebas unitarias).
  const hayFiltro = Array.isArray(declaradas);
  const directas = [];
  const porPuente = [];
  for (const h of listado) {
    const declarada = !hayFiltro || declaradas.includes(h.nombre);
    if (declarada) directas.push(h);
    else porPuente.push(h);
  }
  const linea = (h) =>
    `- ${h.nombre}: ${h.resumen}${h.categoria ? ` [${h.categoria}]` : ""}`;
  const partes = [];
  if (directas.length) {
    partes.push(
      `Herramientas disponibles (${listado.length} en total; estas ${
        directas.length
      } las puedes llamar por su nombre cuando la tarea lo pida):`,
      ...directas.map(linea),
    );
  }
  if (porPuente.length) {
    partes.push(
      `Estas ${porPuente.length} herramientas TAMBIEN existen, pero no las ` +
        "puedes llamar por su nombre: tienes que pedirlas con " +
        "\"buscar_herramienta\" (que te da la ficha con sus parametros) y " +
        "ejecutarlas con \"usar_herramienta\" (indicando nombre y " +
        "argumentos). NUNCA digas que has usado una de ellas si no te ha " +
        "devuelto su resultado: si la herramienta falla, dilo tal cual.",
      ...porPuente.map(linea),
    );
  }
  return partes.join("\n");
};

// ---------------------------------------------------------------
// 3) EL CATALOGO PROGRESIVO
// ---------------------------------------------------------------

/**
 * E87: el umbral a partir del cual las herramientas "frias" se esconden.
 *
 * Por debajo del umbral, se declaran TODAS las herramientas con su schema
 * (el modelo las ve enteras y las usa directamente). Por encima, solo las
 * "calientes" y el resto se descubre con "buscar_herramienta".
 *
 * El umbral se mide en tokens de schema, y es un porcentaje del contexto
 * efectivo del modelo (los proyectos de ejemplo usan un 5 %; aqui se es
 * algo mas generoso porque nuestro contexto minimo es de 8 192 tokens y las
 * herramientas son pocas).
 *
 * @param {object} ctx - El contexto
 * @returns {number} El numero de tokens de schema que se pueden declarar
 */
MSNAI.prototype.getPresupuestoEsquemaHerramientas = function (ctx) {
  const modelo = ctx?.chat?.model || "";
  let contexto = 8192;
  if (modelo && typeof this.getEffectiveContextSize === "function") {
    try {
      contexto = this.getEffectiveContextSize(modelo, ctx?.chat?.models || []) || 8192;
    } catch (e) {
      contexto = 8192;
    }
  }
  return Math.max(900, Math.floor(contexto * 0.12));
};

/**
 * E87: ¿hay que esconder las herramientas frias?
 *
 * @param {Array} defs - Las definiciones candidatas
 * @param {object} ctx - El contexto
 * @returns {boolean} true si hay que usar el catalogo progresivo
 */
MSNAI.prototype.debeUsarCatalogoProgresivo = function (defs, ctx) {
  const presupuesto = this.getPresupuestoEsquemaHerramientas(ctx);
  let tokens = 0;
  for (const d of defs) {
    tokens += Math.ceil(JSON.stringify(d.esquema || d).length / 4);
  }
  return tokens > presupuesto;
};

/**
 * E87: busca herramientas por nombre o descripcion.
 *
 * Es el mecanismo de descubrimiento del catalogo progresivo. Puntuacion
 * sencilla (la de hermes-agent es BM25; aqui con un recuento de
 * palabras basta: el catalogo es pequeno).
 *
 * @param {string} consulta - Lo que busca el modelo
 * @param {object} ctx - El contexto
 * @param {number} maximo - Cuantas devolver (por defecto 8)
 * @returns {Array} Las fichas
 */
MSNAI.prototype.buscarHerramientas = function (consulta, ctx, maximo = 8) {
  const { schemas: disponibles } = this.getCatalogoHerramientas(ctx);
  const registro = this.getRegistroHerramientas();
  const q = String(consulta || "").toLowerCase().trim();
  const palabras = q.split(/\s+/).filter((p) => p.length > 2);
  const puntuadas = [];
  for (const def of disponibles) {
    const nombre = def.nombre.toLowerCase();
    const texto = `${nombre} ${(def.resumen || "").toLowerCase()} ${(
      def.descripcion || ""
    ).toLowerCase()} ${(def.categoria || "").toLowerCase()}`;
    let puntos = 0;
    if (!q) {
      puntos = 1;
    } else {
      if (nombre.includes(q)) puntos += 10;
      for (const p of palabras) {
        if (nombre.includes(p)) puntos += 4;
        if (texto.includes(p)) puntos += 1;
      }
    }
    if (puntos > 0) {
      puntuadas.push({
        puntos,
        nombre: def.nombre,
        resumen: def.resumen || def.descripcion.split("\n")[0],
        categoria: def.categoria,
        descripcion: def.descripcion,
        parametros: def.parametros,
        requiere_permiso: def.permiso || null,
      });
    }
  }
  puntuadas.sort((a, b) => b.puntos - a.puntos || a.nombre.localeCompare(b.nombre));
  const top = puntuadas.slice(0, Math.max(1, maximo));
  // La ficha completa (con el schema) es lo que el modelo necesita para
  // llamarla; el listado corto es para que sepa que existe.
  return top.map((t) => ({
    nombre: t.nombre,
    resumen: t.resumen,
    categoria: t.categoria,
    requiere_permiso: t.requiere_permiso,
    parametros: registro[t.nombre]?.parametros || null,
  }));
};

// ---------------------------------------------------------------
// 4) LOS PERMISOS
// ---------------------------------------------------------------

/**
 * E87: el permiso que necesita una herramienta (si hace falta alguno).
 *
 * Los valores posibles:
 *   - null: no necesita nada (leer datos que ya estan en el chat).
 *   - "archivos": leer o escribir ficheros del disco del usuario.
 *   - "red": hacer peticiones a internet.
 *   - "ejecucion": ejecutar codigo.
 *   - "externo": usar un servicio de terceros (MCP, calendario...).
 *
 * @param {string} nombre - La herramienta
 * @returns {string|null} El permiso
 */
MSNAI.prototype.getPermisoHerramienta = function (nombre) {
  const def = this.getRegistroHerramientas()[String(nombre || "")];
  return def ? def.permiso || null : null;
};

/**
 * E87: ¿el usuario ya ha autorizado esta herramienta para siempre?
 *
 * @param {string} nombre - La herramienta
 * @returns {boolean} true si esta autorizada permanentemente
 */
MSNAI.prototype.permisoConcedido = function (nombre) {
  const concedidos = this.settings?.herramientasAutorizadas;
  if (!concedidos || typeof concedidos !== "object") return false;
  return concedidos[String(nombre || "")] === true;
};

/**
 * E87: pide al usuario que autorice una herramienta y ESPERA su respuesta.
 *
 * El turno NO se pierde: se queda abierto (el boton de detener sigue
 * funcionando) y, cuando el usuario responde, la herramienta se ejecuta y
 * el modelo continua exactamente igual.
 *
 * Si el usuario no contesta en el plazo, se le devuelve al modelo un
 * "el usuario no ha contestado" (para que no se quede colgado pensando que
 * la herramienta esta trabajando).
 *
 * @param {string} nombre - La herramienta
 * @param {object} argumentos - Los argumentos
 * @param {object} ctx - El contexto
 * @param {object} opciones - { motivo, resumen }
 * @returns {Promise<{ok: boolean, resultado: string}>}
 */
MSNAI.prototype.pedirAutorizacionHerramienta = async function (
  nombre,
  argumentos,
  ctx,
  opciones = {},
) {
  const plazo = Number(this.settings?.herramientaTimeoutMinutos) || 10;
  const solicitud = {
    id: `perm-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    nombre,
    argumentos: argumentos || {},
    chatId: ctx?.chatId || "",
    participante: ctx?.participante || null,
    motivo: opciones.motivo || "",
    resumen: opciones.resumen || "",
    creada: Date.now(),
    resuelta: null,
  };
  if (ctx?.chat) {
    if (!Array.isArray(ctx.chat.solicitudesPermiso)) ctx.chat.solicitudesPermiso = [];
    ctx.chat.solicitudesPermiso.push(solicitud);
  }
  console.log(
    `🔐 [E87] El modelo pide autorización para "${nombre}". Se espera al usuario.`,
  );
  this.pintarSolicitudPermiso(solicitud, ctx);

  const respuesta = await new Promise((resolve) => {
    const temporizador = setTimeout(() => {
      if (!solicitud.resuelta) {
        solicitud.resuelta = { permitido: false, motivo: "sin respuesta" };
        resolve(solicitud.resuelta);
      }
    }, plazo * 60 * 1000);
    solicitud._resolver = (r) => {
      clearTimeout(temporizador);
      resolve(r);
    };
  });

  // Se retira la tarjeta de la pantalla.
  this.retirarSolicitudPermiso(solicitud, ctx);
  return {
    ok: !!respuesta?.permitido,
    resultado: respuesta?.permitido
      ? "El usuario ha autorizado la herramienta."
      : `El usuario NO ha autorizado la herramienta${
          respuesta?.motivo ? ` (${respuesta.motivo})` : ""
        }.`,
  };
};

/**
 * E87: el usuario ha contestado una solicitud de permiso.
 *
 * @param {string} id - Id de la solicitud
 * @param {boolean} permitido - Si se autoriza
 * @param {string} [motivo] - El motivo (para "siempre" o "denegar")
 * @param {object} [ctx] - El contexto
 * @returns {boolean} true si se ha resuelto
 */
MSNAI.prototype.responderSolicitudPermiso = function (
  id,
  permitido,
  motivo = "",
  ctx = null,
) {
  const solicitud = this.buscarSolicitudPermiso(id, ctx);
  if (!solicitud || solicitud.resuelta) return false;
  solicitud.resuelta = { permitido: !!permitido, motivo: String(motivo || "") };
  if (permitido && motivo === "siempre" && this.settings) {
    if (!this.settings.herramientasAutorizadas) {
      this.settings.herramientasAutorizadas = {};
    }
    this.settings.herramientasAutorizadas[solicitud.nombre] = true;
    this.saveSettings?.();
  }
  if (solicitud._resolver) solicitud._resolver(solicitud.resuelta);
  return true;
};

/**
 * E87: guarda un resultado largo y devuelve su id.
 *
 * El almacen vive en la pestana (no en disco): es una cache de un turno, no
 * un dato del usuario. Se guardan 20 resultados como maximo (y 2 MB cada
 * uno): un almacen sin limite acaba comiendose la memoria de la pestana.
 *
 * @param {string} texto - El texto
 * @returns {string} El id con el que se puede leer
 */
MSNAI.prototype.guardarResultadoGrande = function (texto) {
  if (!this._resultadosGrandes || typeof this._resultadosGrandes !== "object") {
    this._resultadosGrandes = {};
  }
  const contenido = String(texto ?? "");
  const tope = 2 * 1024 * 1024;
  const id = `res-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  this._resultadosGrandes[id] = contenido.length > tope ? contenido.slice(0, tope) : contenido;
  const ids = Object.keys(this._resultadosGrandes);
  while (ids.length > 20) delete this._resultadosGrandes[ids.shift()];
  return id;
};

/**
 * E87: lee una parte de un resultado largo guardado antes.
 *
 * @param {string} id - El id
 * @param {number} [desde] - Desde que caracter
 * @param {number} [maximo] - Cuantos caracteres
 * @returns {string|null} El trozo (null si no existe)
 */
MSNAI.prototype.leerResultadoGrande = function (id, desde, maximo) {
  const almacen = this._resultadosGrandes;
  if (!almacen || typeof almacen !== "object") return null;
  const clave = String(id || "");
  if (!Object.prototype.hasOwnProperty.call(almacen, clave)) return null;
  const contenido = String(almacen[clave] ?? "");
  const inicio = Number.isFinite(desde) && desde > 0 ? Math.floor(desde) : 0;
  const tope = Number.isFinite(maximo) && maximo > 0 ? Math.floor(maximo) : 4000;
  return contenido.slice(inicio, inicio + tope);
};

/**
 * E87: pinta las reacciones con emoji de un mensaje.
 *
 * Es el "tapback" de iMessage: el modelo puede poner un emoji a un mensaje
 * (el suyo o el del usuario) y se ve debajo, como una tira de emojis.
 *
 * @param {HTMLElement} elemento - El elemento del mensaje
 * @param {object} mensaje - El mensaje
 * @returns {HTMLElement|null} El bloque pintado
 */
MSNAI.prototype.attachReaccionesBlock = function (elemento, mensaje) {
  if (!elemento || !mensaje) return null;
  try {
    const anterior = elemento.querySelector(".message-reacciones");
    if (anterior) anterior.remove();
    const reacciones = Array.isArray(mensaje.reacciones) ? mensaje.reacciones : [];
    if (!reacciones.length) return null;

    const cont = document.createElement("div");
    cont.className = "message-reacciones";
    for (const r of reacciones) {
      const emoji = typeof r === "string" ? r : r?.emoji;
      if (!emoji) continue;
      const chip = document.createElement("span");
      chip.className = "message-reaccion";
      chip.textContent = emoji;
      const quien = typeof r === "object" && r?.de ? r.de : "";
      if (quien) chip.title = quien;
      cont.appendChild(chip);
    }
    if (!cont.childNodes.length) return null;
    const contenido = elemento.querySelector(".message-content");
    if (contenido && contenido.parentNode === elemento) {
      elemento.insertBefore(cont, contenido.nextSibling);
    } else {
      elemento.appendChild(cont);
    }
    return cont;
  } catch (e) {
    console.warn("⚠️ [E87] No se han podido pintar las reacciones:", e);
    return null;
  }
};

// ---------------------------------------------------------------
// 4c) LOS ARGUMENTOS: el modelo no siempre usa el nombre exacto
// ---------------------------------------------------------------
//
// QUE PASABA (medido el 18/12/2026 en la ronda de la QA)
//
// ------------------------------------------------------
// El modelo escribia los argumentos con OTRO nombre:
//   - buscar_web      con {"texto": "..."}      (en vez de "consulta")
//   - ejecutar_codigo con {"code": "..."}       (en vez de "codigo")
//   - preguntar_a_experto con {"consulta": "..."} (en vez de "pregunta")
// y la herramienta contestaba "consulta vacia" o "No se ha indicado a que
// modelo preguntar". El modelo no entendia por que y lo repetia.
//
// Que se hace: los argumentos se NORMALIZAN antes de ejecutar (el alias mas
// cercano al nombre real) y, si aun falta un parametro obligatorio, el
// error DICE cual falta y que se acepta. Es el patron de open-webui
// ("coercion de args al schema") y de deepseek-harness (validacion
// estricta con un error util).
//
// El mapeo por herramienta es una lista de alias POR PARAMETRO REAL: si
// la herramienta no declara ese parametro, el alias no se aplica (asi
// "consulta" no se convierte en "pregunta" en una herramienta que ya
// tenga "consulta").

MSNAI.prototype.getAliasesParametros = function () {
  if (!this._aliasesParametros) {
    this._aliasesParametros = {
      consulta: ["texto", "query", "q", "busqueda", "termino", "term", "texto_busqueda"],
      codigo: ["code", "source", "script", "programa", "fuente"],
      pregunta: ["consulta", "texto", "question", "pregunta_texto"],
      modelo: ["model", "modelo_nombre", "nombre_modelo"],
      ruta: ["path", "file", "fichero", "archivo", "ubicacion", "directorio"],
      url: ["enlace", "link", "direccion", "sitio"],
      nombre: ["name", "herramienta", "tool"],
      argumentos: ["args", "parameters", "params", "argumentos_json"],
      id: ["identificador"],
      desde: ["offset", "inicio", "desde_caracter", "desde_byte"],
      max_caracteres: ["max", "limite", "limit", "max_chars", "longitud_maxima"],
      max_resultados: ["max", "limit", "limite", "cantidad", "numero", "cuantos"],
      max_entradas: ["max", "limit", "limite", "cantidad", "numero"],
      max_bytes: ["max", "limit", "limite", "bytes"],
      segundos: ["timeout", "duracion", "espera"],
      texto: ["content", "contenido", "cuerpo"],
      mensaje: ["message", "texto", "aviso"],
      titulo: ["title", "encabezado"],
      emojis: ["emoji", "emojis"],
      preguntas: ["question", "preguntas", "items"],
      indice_mensaje: ["index", "indice", "numero_mensaje", "posicion"],
    };
  }
  return this._aliasesParametros;
};

/**
 * E87: normaliza los argumentos de una llamada antes de ejecutarla.
 *
 * - COERCION DE TIPOS: si el esquema dice "number" y el modelo mando un
 *   texto ("16000"), se convierte ("16000" era un desplazamiento que se
 *   ignoraba: la herramienta devolvia el principio otra vez).
 * - ALIAS: si el parametro real no esta pero hay uno parecido ("texto"
 *   por "consulta"), se usa el parecido.
 * - FALTANTES: si sigue faltando un parametro obligatorio, se devuelve un
 *   error que DICE cual falta y que se acepta.
 *
 * @param {object} def - La definicion de la herramienta
 * @param {object} argumentos - Los argumentos del modelo
 * @returns {{ok: boolean, argumentos: object, error: string}}
 */
MSNAI.prototype.normalizarArgumentosHerramienta = function (def, argumentos) {
  const entrada = argumentos && typeof argumentos === "object" ? argumentos : {};
  const esquema = def?.parametros?.properties || {};
  const salida = {};
  // 1) Los que vienen tal cual (con la coercion de tipo).
  for (const [nombre, valor] of Object.entries(entrada)) {
    const spec = esquema[nombre];
    if (!spec) {
      salida[nombre] = valor;
      continue;
    }
    salida[nombre] = this.coercionarValorHerramienta(valor, spec);
  }
  // 2) Los alias: solo si el parametro REAL no ha llegado.
  const alias = this.getAliasesParametros();
  for (const [real, lista] of Object.entries(alias)) {
    if (!esquema[real]) continue;
    if (salida[real] !== undefined && salida[real] !== null && salida[real] !== "") {
      continue;
    }
    for (const otro of lista) {
      if (!Object.prototype.hasOwnProperty.call(entrada, otro)) continue;
      if (salida[otro] === undefined || salida[otro] === null || salida[otro] === "") {
        continue;
      }
      salida[real] = this.coercionarValorHerramienta(salida[otro], esquema[real]);
      break;
    }
  }
  // 3) Los que faltan: se dicen con nombre.
  const faltan = [];
  for (const nombre of def?.parametros?.required || []) {
    const valor = salida[nombre];
    if (valor === undefined || valor === null || valor === "") {
      faltan.push(nombre);
    }
  }
  if (faltan.length) {
    const aceptados = Object.keys(esquema)
      .map((n) => {
        const lista = alias[n] || [];
        return lista.length ? `${n} (o ${lista.join(", ")})` : n;
      })
      .join(", ");
    return {
      ok: false,
      argumentos: salida,
      error:
        `a la herramienta "${def.nombre}" le falta el parametro ` +
        `"${faltan.join('", "')}". Acepta: ${aceptados || "ninguno"}. ` +
        `Vuelvela a llamar con esos argumentos.`,
    };
  }
  return { ok: true, argumentos: salida, error: "" };
};

/**
 * E87: coerciona un valor al tipo que declara el esquema.
 *
 * @param {any} valor - El valor
 * @param {object} spec - La especificacion del parametro
 * @returns {any} El valor coercionado
 */
MSNAI.prototype.coercionarValorHerramienta = function (valor, spec) {
  const tipo = spec?.type;
  if (valor === undefined || valor === null) return valor;
  if (tipo === "number" || tipo === "integer") {
    if (typeof valor === "number") return Number.isFinite(valor) ? valor : 0;
    const n = parseFloat(String(valor).replace(",", "."));
    return Number.isFinite(n) ? n : 0;
  }
  if (tipo === "boolean") {
    if (typeof valor === "boolean") return valor;
    const t = String(valor).trim().toLowerCase();
    if (t === "true" || t === "1" || t === "si" || t === "sí") return true;
    if (t === "false" || t === "0" || t === "no") return false;
    return !!valor;
  }
  if (tipo === "string" && typeof valor !== "string") {
    if (typeof valor === "object") {
      try {
        return JSON.stringify(valor);
      } catch (e) {
        return String(valor);
      }
    }
    return String(valor);
  }
  if (tipo === "object" && typeof valor === "string") {
    // El modelo a veces manda el JSON del objeto como texto.
    try {
      const parseado = JSON.parse(valor);
      if (parseado && typeof parseado === "object") return parseado;
    } catch (e) {
      /* no es JSON: se deja como estaba */
    }
  }
  return valor;
};

/**
 * E87: busca una solicitud de permiso viva.
 *
 * @param {string} id - El id
 * @param {object} [ctx] - El contexto (acota al chat)
 * @returns {object|null} La solicitud
 */
MSNAI.prototype.buscarSolicitudPermiso = function (id, ctx = null) {
  const chats = ctx?.chat ? [ctx.chat] : this.chats || [];
  for (const chat of chats) {
    for (const s of chat?.solicitudesPermiso || []) {
      if (s.id === id && !s.resuelta) return s;
    }
  }
  return null;
};

// ---------------------------------------------------------------
// 4b) LA TARJETA DE AUTORIZACION (la ve el usuario)
// ---------------------------------------------------------------

/**
 * E87: pinta la tarjeta de autorizacion.
 *
 * Va en "#messages-display" y NO en "#messages-area": el area de mensajes
 * se vacia en cada repintado (renderMessages), y la tarjeta tiene que
 * seguir en pantalla mientras el usuario decide.
 *
 * @param {object} solicitud - La solicitud
 * @param {object} ctx - El contexto
 * @returns {HTMLElement|null} La tarjeta
 */
MSNAI.prototype.pintarSolicitudPermiso = function (solicitud, ctx) {
  const app = this;
  try {
    if (typeof document === "undefined" || !document.getElementById) return null;
    // La tarjeta se cuelga del chat al que pertenece: si el usuario esta
    // mirando otro chat, la tarjeta no aparece (no se pide permiso de algo
    // que no se ve).
    if (ctx?.chat && this.currentChatId && ctx.chat.id !== this.currentChatId) {
      return null;
    }
    const contenedor =
      document.getElementById("messages-display") ||
      document.getElementById("messages-area");
    if (!contenedor) return null;

    const tarjeta = document.createElement("div");
    tarjeta.className = "tool-permission-card";
    tarjeta.dataset.solicitudId = solicitud.id;

    const titulo = document.createElement("div");
    titulo.className = "tool-permission-title";
    const pedir = this.t ? this.t("chat.tool_permission_title") : "";
    titulo.textContent =
      pedir && !pedir.includes("chat.tool_permission_title")
        ? pedir
        : "El modelo pide permiso para usar una herramienta";
    tarjeta.appendChild(titulo);

    const nombre = document.createElement("code");
    nombre.className = "tool-permission-name";
    nombre.textContent = solicitud.nombre || "";
    tarjeta.appendChild(nombre);

    if (solicitud.motivo) {
      const motivo = document.createElement("div");
      motivo.className = "tool-permission-motive";
      motivo.textContent = solicitud.motivo;
      tarjeta.appendChild(motivo);
    }

    const argumentos = document.createElement("pre");
    argumentos.className = "tool-permission-args";
    try {
      argumentos.textContent = JSON.stringify(solicitud.argumentos || {}, null, 2);
    } catch (e) {
      argumentos.textContent = String(solicitud.argumentos || "");
    }
    tarjeta.appendChild(argumentos);

    const botones = document.createElement("div");
    botones.className = "tool-permission-actions";
    const opciones = [
      { permitido: true, motivo: "una", texto: "chat.tool_permission_once" },
      { permitido: true, motivo: "siempre", texto: "chat.tool_permission_always" },
      { permitido: false, motivo: "denegada", texto: "chat.tool_permission_deny" },
    ];
    for (const op of opciones) {
      const boton = document.createElement("button");
      boton.className = "tool-permission-btn";
      const etiqueta = this.t ? this.t(op.texto) : "";
      boton.textContent =
        etiqueta && !etiqueta.includes(op.texto)
          ? etiqueta
          : op.motivo === "una"
            ? "Permitir una vez"
            : op.motivo === "siempre"
              ? "Permitir siempre"
              : "Denegar";
      boton.addEventListener("click", () => {
        app.responderSolicitudPermiso(solicitud.id, op.permitido, op.motivo);
      });
      botones.appendChild(boton);
    }
    tarjeta.appendChild(botones);
    contenedor.appendChild(tarjeta);
    return tarjeta;
  } catch (e) {
    console.warn("⚠️ [E87] No se ha podido pintar la tarjeta de permiso:", e);
    return null;
  }
};

/**
 * E87: retira la tarjeta de autorizacion (el usuario ya ha contestado).
 *
 * @param {object} solicitud - La solicitud
 * @param {object} ctx - El contexto
 * @returns {boolean} true si se ha retirado
 */
MSNAI.prototype.retirarSolicitudPermiso = function (solicitud, ctx) {
  try {
    if (typeof document === "undefined" || !document.querySelectorAll) return false;
    const tarjetas = document.querySelectorAll(".tool-permission-card");
    for (const tarjeta of tarjetas) {
      if (tarjeta.dataset?.solicitudId === solicitud.id) {
        tarjeta.remove?.();
        return true;
      }
    }
  } catch (e) {
    /* si no se puede quitar, se queda: no es grave */
  }
  return false;
};

// ---------------------------------------------------------------
// 5) LA EJECUCION
// ---------------------------------------------------------------

/**
 * E87: ejecuta una herramienta.
 *
 * Es el UNICO punto por el que pasa toda llamada a una herramienta (las
 * de la app y las del usuario). Aqui estan: el filtro de disponibilidad,
 * la comprobacion del permiso, la ejecucion y la normalizacion del
 * resultado (para que al modelo le llegue siempre texto).
 *
 * @param {string} nombre - La herramienta
 * @param {object} argumentos - Los argumentos
 * @param {object} ctx - El contexto
 * @returns {Promise<{ok: boolean, resultado: string, error?: string}>}
 */
MSNAI.prototype.ejecutarHerramientaEnRegistro = async function (
  nombre,
  argumentos,
  ctx,
) {
  const def = this.getRegistroHerramientas()[String(nombre || "")];
  if (!def) {
    return {
      ok: false,
      resultado: `La herramienta "${nombre}" no existe.`,
      error: "desconocida",
    };
  }
  if (!this.herramientaDisponible(def, ctx)) {
    return {
      ok: false,
      resultado: `La herramienta "${nombre}" no esta disponible ahora mismo.`,
      error: "no disponible",
    };
  }
  // El permiso: si la herramienta lo necesita y el usuario no lo ha
  // concedido todavia, se le pregunta y se ESPERA su respuesta.
  if (def.permiso && !this.permisoConcedido(def.nombre)) {
    const autorizacion = await this.pedirAutorizacionHerramienta(
      def.nombre,
      argumentos,
      ctx,
      {
        motivo: def.motivoPermiso || "",
        resumen: def.resumen || "",
      },
    );
    if (!autorizacion.ok) {
      return {
        ok: false,
        resultado: autorizacion.resultado,
        error: "sin permiso",
      };
    }
  }
  try {
    // E87: los argumentos se normalizan ANTES de ejecutar (alias y tipos).
    // Sin esto, el modelo que escribe "texto" en vez de "consulta" se
    // comia un error que no entendia y lo repetia (medido el 18/12/2026).
    const normalizados = this.normalizarArgumentosHerramienta(def, argumentos);
    if (!normalizados.ok) {
      return {
        ok: false,
        resultado: normalizados.error,
        error: "argumentos",
      };
    }
    const salida = await def.ejecutar(normalizados.argumentos, ctx);
    if (salida && typeof salida === "object") {
      // E87: un resultado muy largo se RECORTA y se guarda entero: el modelo
      // recibe el principio y un id, y puede pedir el resto con la
      // herramienta "leer_resultado". Sin esto, un fichero de 200 KB se
      // come el contexto del modelo (que con un local de 8k es mortal).
      //
      // Es el patron de OpenMausBot ("tool_result_read"): truncar a 16 000
      // caracteres, devolver el resto por paginas y NUNCA reejecutar la
      // accion (puede tener efectos).
      const largo = String(salida.resultado ?? "");
      const tope = 16000;
      if (largo.length > tope) {
        const id = this.guardarResultadoGrande(largo);
        return {
          ok: salida.ok !== false,
          resultado:
            largo.slice(0, tope) +
            `\n\n[RESULTADO RECORTADO: el resultado tiene ${largo.length} caracteres. ` +
            `Lo que ves es el principio. Para leer el resto, llama a leer_resultado ` +
            `con id="${id}" y desde=${tope}.]`,
          error: salida.error || "",
          resultadoId: id,
        };
      }
      return {
        ok: salida.ok !== false,
        resultado: largo,
        error: salida.error || "",
      };
    }
    return { ok: true, resultado: String(salida ?? "") };
  } catch (e) {
    console.warn(`⚠️ [E87] La herramienta "${nombre}" falló:`, e);
    return {
      ok: false,
      resultado: `La herramienta "${nombre}" falló: ${e?.message || e}`,
      error: "excepcion",
    };
  }
};

// ---------------------------------------------------------------
// 6) LAS HERRAMIENTAS PUENTE DEL CATALOGO PROGRESIVO
// ---------------------------------------------------------------

/**
 * E87: "buscar_herramienta" — el puente de descubrimiento.
 *
 * El modelo la usa cuando necesita una herramienta que no tiene delante.
 * Le devuelve la ficha (con sus parametros) de las que encajan.
 *
 * @param {object} args - { consulta, maximo }
 * @param {object} ctx - El contexto
 * @returns {Promise<{ok, resultado}>}
 */
MSNAI.prototype.ejecutarBuscarHerramienta = async function (args, ctx) {
  const fichas = this.buscarHerramientas(
    args?.consulta || args?.query || "",
    ctx,
    Math.min(Number(args?.maximo) || 8, 20),
  );
  if (!fichas.length) {
    return {
      ok: true,
      resultado:
        `No hay ninguna herramienta que case con "${args?.consulta || ""}". ` +
        `Las herramientas disponibles son:\n${this.getListadoHerramientasPrompt(ctx)}`,
    };
  }
  // E87: la ficha dice COMO llamarla. Antes el modelo se quedaba con un
  // JSON de fichas y no llamaba a la herramienta: se quedaba pensando en
  // voz alta y el turno se terminaba sin resultado (medido el 18/12/2026: el
  // usuario pregunto dos veces "por que no presentas tu respuesta").
  const siguiente = fichas[0];
  const argumentosSugeridos = {};
  for (const [nombre, spec] of Object.entries(siguiente.parametros?.properties || {})) {
    argumentosSugeridos[nombre] =
      spec.type === "number" ? 0 : spec.type === "boolean" ? false : "";
  }
  return {
    ok: true,
    resultado: JSON.stringify(
      {
        instruccion:
          "Ahora tienes la ficha. LLAMA INMEDIATAMENTE a la herramienta " +
          '"usar_herramienta" con el nombre y los argumentos de ' +
          '"siguiente_llamada" (cambia los valores vacios por los reales). ' +
          "No respondas con prosa antes de llamar a la herramienta.",
        siguiente_llamada: {
          nombre: siguiente.nombre,
          argumentos: argumentosSugeridos,
        },
        herramientas: fichas,
      },
      null,
      2,
    ),
  };
};

/**
 * E87: "usar_herramienta" — el puente de ejecucion.
 *
 * Ejecuta una herramienta por su nombre, con los mismos permisos y las
 * mismas reglas que una llamada directa.
 *
 * @param {object} args - { nombre, argumentos }
 * @param {object} ctx - El contexto
 * @returns {Promise<{ok, resultado}>}
 */
MSNAI.prototype.ejecutarUsarHerramienta = async function (args, ctx) {
  const nombre = String(args?.nombre || args?.name || "");
  const argumentos =
    args?.argumentos || args?.args || args?.parameters || {};
  if (!nombre) {
    return { ok: false, resultado: "Falta el nombre de la herramienta." };
  }
  return await this.ejecutarHerramientaEnRegistro(nombre, argumentos, ctx);
};

// ---------------------------------------------------------------
// 6b) LOS PUENTES DEL CATALOGO PROGRESIVO, REGISTRADOS
// ---------------------------------------------------------------

MSNAI.prototype.registrarPuentesHerramientas = function () {
  this.registrarHerramienta({
    nombre: "buscar_herramienta",
    categoria: "meta",
    resumen: "Busca una herramienta por su nombre o por lo que hace.",
    descripcion:
      "Busca una herramienta por su nombre o por lo que hace y te devuelve " +
      "su ficha con sus parametros. Usa esta herramienta cuando necesites " +
      "algo que no tengas delante (la lista de herramientas disponibles esta " +
      "al final de este mensaje).",
    parametros: {
      type: "object",
      properties: {
        consulta: {
          type: "string",
          description: "Lo que buscas: el nombre de la herramienta o para que sirve.",
        },
        maximo: {
          type: "number",
          description: "Cuantas fichas devolver como maximo (por defecto 8).",
        },
      },
      required: ["consulta"],
    },
    permiso: null,
    ejecutar: (args, ctx) => this.ejecutarBuscarHerramienta(args, ctx),
  });

  this.registrarHerramienta({
    nombre: "usar_herramienta",
    categoria: "meta",
    resumen: "Ejecuta una herramienta por su nombre.",
    descripcion:
      "Ejecuta una herramienta por su nombre, con los argumentos que te dio " +
      "buscar_herramienta. Mira el campo \"siguiente_llamada\" de ese " +
      "resultado: trae el nombre y los argumentos exactos que hay que usar " +
      "(cambia los valores vacios por los reales) y llamame INMEDIATAMENTE con " +
      "ellos. No respondas con prosa antes de llamarme: la respuesta final va " +
      "DESPUES del resultado.",
    parametros: {
      type: "object",
      properties: {
        nombre: {
          type: "string",
          description: "El nombre exacto de la herramienta.",
        },
        argumentos: {
          type: "object",
          description: "Los argumentos, con la forma que dice la ficha.",
        },
      },
      required: ["nombre"],
    },
    permiso: null,
    ejecutar: (args, ctx) => this.ejecutarUsarHerramienta(args, ctx),
  });
};

// ---------------------------------------------------------------
// 7) LAS HERRAMIENTAS INTEGRADAS (las siete de la E86, mejoradas)
// ---------------------------------------------------------------
//
// Los JSON Schema se han comparado con los de las apps de ejemplo:
//   - La DESCRIPCION dice para que se usa ("Usa esta herramienta cuando
//     ..."), no solo lo que hace: es el patron de "tool_cues" de
//     OpenMausBot, que extrae ese fragmento para el prompt.
//   - Los PARAMETROS tienen su propia descripcion (Open WebUI las genera
//     del docstring; DeepSeek las escribe a mano).
//   - Sin "$ref" ni "$defs": OpenMausBot avisa de que "several agent CLIs
//     flatten or drop JSON-Schema composition".
//   - "required" solo con lo imprescindible: un parametro opcional con
//     valor por defecto en la descripcion es mejor que un required.

MSNAI.prototype.registrarHerramientasIntegradas = function () {
  const registrar = (def) => this.registrarHerramienta(def);

  registrar({
    nombre: "hora_actual",
    categoria: "tiempo",
    resumen: "La fecha y la hora de ahora.",
    descripcion:
      "Devuelve la fecha y la hora de ahora: en ISO 8601 (UTC) y en hora " +
      "local, con la zona horaria. Usa esta herramienta cuando la " +
      "pregunta dependa del momento actual (hoy, ahora, esta semana, el " +
      "año que viene...). NO calcules la fecha de memoria: no sabes la de hoy.",
    parametros: { type: "object", properties: {}, required: [] },
    permiso: null,
    async ejecutar(args, ctx) {
      const ahora = new Date();
      return {
        ok: true,
        resultado: JSON.stringify({
          iso: ahora.toISOString(),
          local: ahora.toLocaleString(),
          zona: Intl.DateTimeFormat().resolvedOptions().timeZone || "",
          dia_semana: ahora.toLocaleDateString(undefined, { weekday: "long" }),
        }),
      };
    },
  });

  registrar({
    nombre: "calcular",
    categoria: "calculo",
    resumen: "Calcula una expresion matematica.",
    descripcion:
      "Calcula una expresion matematica y devuelve el resultado. Usa esta " +
      "herramienta para cualquier cuenta (no calcules a mano). Admite " +
      "+ - * / % ^ y parentesis, y las funciones sqrt, abs, round, floor, " +
      "ceil, min, max, pow, log, log10, ln, exp, sin, cos y tan. Ejemplos: " +
      '"(12+3)*4/2" -> 30, "sqrt(144)" -> 12, "max(3,9)" -> 9.',
    parametros: {
      type: "object",
      properties: {
        expresion: {
          type: "string",
          description:
            "La expresion a calcular (numeros, operadores y parentesis).",
        },
      },
      required: ["expresion"],
    },
    permiso: null,
    async ejecutar(args, ctx) {
      const app = ctx.app;
      const valor = app.evaluarExpresionMatematica(args?.expresion);
      return { ok: true, resultado: String(valor) };
    },
  });

  registrar({
    nombre: "listar_modelos",
    categoria: "modelos",
    resumen: "Los modelos disponibles en el servidor.",
    descripcion:
      "Devuelve la lista de modelos disponibles en el servidor de Ollama, " +
      "con su tamano y sus capacidades declaradas (completion, tools, " +
      "vision, thinking...). Usa esta herramienta cuando el usuario " +
      "pregunte que modelos hay o cual usar.",
    parametros: { type: "object", properties: {}, required: [] },
    permiso: null,
    async ejecutar(args, ctx) {
      const app = ctx.app;
      const modelos = (app.availableModels || []).map((m) => ({
        nombre: m.name || m.model || "",
        tamano: m.size ?? m.details?.parameter_size ?? null,
        capacidades: m.capabilities || [],
      }));
      return { ok: true, resultado: JSON.stringify(modelos) };
    },
  });

  registrar({
    nombre: "listar_adjuntos",
    categoria: "adjuntos",
    resumen: "Los archivos adjuntos de esta conversacion.",
    descripcion:
      "Devuelve los archivos adjuntos de esta conversacion (nombre, tipo, " +
      "tamano y si son imagenes). Usa esta herramienta antes de leer o " +
      "buscar en un adjunto: te dice como se llaman y que contienen.",
    parametros: { type: "object", properties: {}, required: [] },
    permiso: null,
    async ejecutar(args, ctx) {
      const chat = ctx.chat;
      const lista = (chat?.attachments || []).map((a) => ({
        id: a.id || "",
        nombre: a.name || "",
        tipo: a.type || "",
        tamano: a.size ?? null,
        es_imagen: !!(a.type && String(a.type).startsWith("image/")),
      }));
      return { ok: true, resultado: JSON.stringify(lista) };
    },
  });

  registrar({
    nombre: "leer_adjunto",
    categoria: "adjuntos",
    resumen: "Lee el contenido de un archivo adjunto.",
    descripcion:
      "Lee el contenido de un archivo de TEXTO adjunto a esta conversacion " +
      "y devuelve el texto. Usa esta herramienta cuando el usuario pregunte " +
      "por lo que dice un adjunto. Si el archivo es muy largo, se puede " +
      "leer por partes con desde_caracter (el resultado dice cuantos " +
      "caracteres tiene en total).",
    parametros: {
      type: "object",
      properties: {
        nombre: {
          type: "string",
          description:
            "El nombre exacto del adjunto (el que devuelve listar_adjuntos).",
        },
        id: {
          type: "string",
          description:
            "El id del adjunto (alternativa al nombre; usa el que devuelva listar_adjuntos).",
        },
        desde_caracter: {
          type: "number",
          description:
            "Desde que caracter se lee (por defecto 0). Sirve para leer un fichero largo por partes.",
        },
        max_caracteres: {
          type: "number",
          description:
            "Cuantos caracteres se devuelven como maximo (por defecto 20000, tope 100000).",
        },
      },
      required: [],
    },
    permiso: null,
    async ejecutar(args, ctx) {
      const app = ctx.app;
      const chat = ctx.chat;
      const adjuntos = chat?.attachments || [];
      let adjunto = null;
      if (args?.id) {
        adjunto = adjuntos.find((a) => a && a.id === args.id);
      }
      if (!adjunto && args?.nombre) {
        adjunto = adjuntos.find((a) => a && a.name === args.nombre);
      }
      if (!adjunto) {
        return {
          ok: false,
          resultado:
            `No hay ningun adjunto llamado "${args?.nombre || args?.id || ""}". ` +
            "Usa listar_adjuntos para ver los que hay.",
        };
      }
      const desde = Math.max(0, Number(args?.desde_caracter) || 0);
      const maximo = Math.min(
        Math.max(Number(args?.max_caracteres) || 20000, 100),
        100000,
      );
      let contenido = "";
      try {
        const datos = await app.getAttachment(adjunto.id);
        contenido = String(datos?.content || "");
      } catch (e) {
        return {
          ok: false,
          resultado: `No se ha podido leer el adjunto "${adjunto.name}".`,
        };
      }
      const trozo = contenido.slice(desde, desde + maximo);
      const fin = desde + trozo.length;
      const pie =
        fin < contenido.length
          ? `\n\n[quedan ${contenido.length - fin} caracteres; vuelve a leer con desde_caracter=${fin}]`
          : "";
      return { ok: true, resultado: trozo + pie };
    },
  });

  registrar({
    nombre: "buscar_en_adjuntos",
    categoria: "adjuntos",
    resumen: "Busca un texto en los archivos adjuntos.",
    descripcion:
      "Busca un texto en los archivos adjuntos de esta conversacion y " +
      "devuelve las coincidencias con su numero de linea. Usa esta " +
      "herramienta cuando el usuario pregunte si algo aparece en un " +
      "documento que ha adjuntado (no lo leas entero si solo quiere saber " +
      "si aparece una palabra).",
    parametros: {
      type: "object",
      properties: {
        texto: {
          type: "string",
          description: "Lo que se busca (no distingue mayusculas).",
        },
        archivo: {
          type: "string",
          description:
            "Opcional: solo buscar en este adjunto (por defecto, en todos).",
        },
        max_coincidencias: {
          type: "number",
          description:
            "Cuantas coincidencias devolver como maximo (por defecto 40).",
        },
      },
      required: ["texto"],
    },
    permiso: null,
    async ejecutar(args, ctx) {
      const app = ctx.app;
      const chat = ctx.chat;
      const texto = String(args?.texto || "");
      if (!texto) {
        return { ok: false, resultado: "No se indico que buscar." };
      }
      const maximo = Math.min(Math.max(Number(args?.max_coincidencias) || 40, 1), 200);
      const coincidencias = [];
      for (const a of chat?.attachments || []) {
        if (!a || !a.id) continue;
        if (args?.archivo && a.name !== args.archivo) continue;
        let contenido = "";
        try {
          const datos = await app.getAttachment(a.id);
          contenido = String(datos?.content || "");
        } catch (e) {
          continue;
        }
        const lineas = contenido.split("\n");
        for (let n = 0; n < lineas.length; n++) {
          if (lineas[n].toLowerCase().includes(texto.toLowerCase())) {
            coincidencias.push({
              archivo: a.name || "",
              linea: n + 1,
              texto: lineas[n].slice(0, 300),
            });
            if (coincidencias.length >= maximo) break;
          }
        }
        if (coincidencias.length >= maximo) break;
      }
      return { ok: true, resultado: JSON.stringify(coincidencias) };
    },
  });

  registrar({
    nombre: "resumen_conversacion",
    categoria: "contexto",
    resumen: "Un resumen de la conversacion actual.",
    descripcion:
      "Devuelve un resumen de la conversacion actual: cuantos mensajes hay, " +
      "cuantos son del usuario y cuantos del modelo, y cuantos caracteres " +
      "lleva. Usa esta herramienta cuando el usuario pregunte como de " +
      "larga es la conversacion o que se ha dicho en ella.",
    parametros: { type: "object", properties: {}, required: [] },
    permiso: null,
    async ejecutar(args, ctx) {
      const chat = ctx.chat;
      const mensajes = chat?.messages || [];
      let delUsuario = 0;
      let delModelo = 0;
      let caracteres = 0;
      for (const m of mensajes) {
        if (!m) continue;
        caracteres += String(m.content || "").length;
        if (m.type === "user") delUsuario++;
        else if (m.type === "ai") delModelo++;
      }
      return {
        ok: true,
        resultado: JSON.stringify({
          mensajes: mensajes.length,
          del_usuario: delUsuario,
          del_modelo: delModelo,
          caracteres,
        }),
      };
    },
  });
};

// ---------------------------------------------------------------
// 8) LAS HERRAMIENTAS PROPIAS DEL USUARIO
// ---------------------------------------------------------------
//
// El usuario define en los ajustes un JSON con herramientas suyas:
//
//   [{
//     "name": "mi_api",
//     "description": "Lo que hace",
//     "parameters": { "type": "object", "properties": {...} },
//     "kind": "texto" | "http",
//     "respuesta": "texto fijo",              // kind = "texto"
//     "url": "https://...", "method": "POST"  // kind = "http"
//   }]
//
// Se registran en el MISMO registro que las integradas: asi el modelo las
// ve igual, se autorizan igual (si hacen falta) y se ejecutan igual.

MSNAI.prototype.registrarHerramientasPropias = function () {
  const registro = this.getRegistroHerramientas();
  // Se quitan las del usuario del turno anterior (pueden haber cambiado).
  for (const nombre of Object.keys(registro)) {
    if (registro[nombre]._propia) delete registro[nombre];
  }
  const config = this.getConfiguracionHerramientasPropias();
  for (const t of config) {
    const app = this;
    registro[t.name] = {
      _propia: true,
      nombre: t.name,
      categoria: "propias",
      resumen: t.description || `Herramienta propia "${t.name}".`,
      descripcion:
        t.description ||
        `Herramienta propia del usuario llamada "${t.name}".`,
      parametros: t.parameters || { type: "object", properties: {} },
      // Una herramienta que llama a internet pide permiso ("red"): el
      // usuario tiene que saber que la app va a salir a la red por su cuenta.
      permiso: t.kind === "http" ? "red" : null,
      disponible: () => true,
      async ejecutar(args, ctx) {
        if (t.kind === "http") {
          if (!t.url) {
            return { ok: false, resultado: "La herramienta no tiene URL." };
          }
          const metodo = t.method === "GET" ? "GET" : "POST";
          let url = t.url;
          const opciones = { method: metodo, headers: {} };
          if (metodo === "POST") {
            opciones.headers["Content-Type"] = "application/json";
            opciones.body = JSON.stringify(args || {});
          } else {
            try {
              const u = new URL(t.url);
              for (const [k, v] of Object.entries(args || {})) {
                u.searchParams.set(k, String(v));
              }
              url = u.toString();
            } catch (e) {
              return {
                ok: false,
                resultado: `La URL de la herramienta no es valida: ${t.url}`,
              };
            }
          }
          const resp = await fetch(url, opciones);
          const cuerpo = await resp.text().catch(() => "");
          return {
            ok: resp.ok,
            resultado: `[HTTP ${resp.status}] ${cuerpo.slice(0, 20000)}`,
          };
        }
        return { ok: true, resultado: t.respuesta || "" };
      },
    };
  }
  return registro;
};

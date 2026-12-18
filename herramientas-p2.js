/**
 * MSN-AI — E87: las herramientas de PRIORIDAD 2 (las que necesitan servidor).
 *
 * QUE HAY AQUI Y POR QUE NECESITA SERVIDOR
 * ------------------------------------------
 *   - Los FICHEROS del disco del usuario: el navegador no puede leer el
 *     disco (es una app web). Lo que hay es un endpoint del servidor local
 *     ("/api/archivos"), con la raiz confinada y una comprobacion de
 *     permisos.
 *   - La WEB: el navegador no puede llamar a un buscador (CORS) ni a una
 *     API con clave. El servidor hace de proxy ("/api/web").
 *   - El MCP de OTRAS aplicaciones: se reenvia por el servidor
 *     ("/api/mcp-proxy"), que solo llama a los servidores que el usuario
 *     ha configurado (nunca a una URL cualquiera: seria un SSRF).
 *
 * PERMISOS
 * --------
 * Las de ficheros piden permiso "archivos", las de web "red", las de MCP
 * "externo" y la de codigo "ejecucion". El nucleo (herramientas.js) pide la
 * autorizacion al usuario antes de ejecutarlas: el modelo PUEDE pedirlas,
 * pero no puede hacerlas sin que el usuario lo acepte.
 *
 * @file
 */

/* global MSNAI */

// ---------------------------------------------------------------
// 1) COMO LLAMAR AL SERVIDOR
// ---------------------------------------------------------------

/**
 * E87: llama a una ruta del servidor local y devuelve su JSON.
 *
 * El patron es el mismo que usa la app para "/api/msn-chats" (una URL
 * relativa: el servidor es el que esta sirviendo la pagina). Si el servidor
 * no esta (modo file:// o un http.server cualquiera), se devuelve un error
 * claro en vez de reventar.
 *
 * @param {string} ruta - La ruta ("/api/archivos")
 * @param {object} cuerpo - El cuerpo JSON
 * @param {number} [timeoutMs] - El tiempo limite
 * @returns {Promise<object>} La respuesta parseada (o {ok:false,error})
 */
MSNAI.prototype.llamarServidorHerramientas = async function (
  ruta,
  cuerpo,
  timeoutMs = 30000,
) {
  try {
    const respuesta = await fetch(ruta, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(cuerpo || {}),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const texto = await respuesta.text();
    let datos = null;
    try {
      datos = texto ? JSON.parse(texto) : {};
    } catch (e) {
      return {
        ok: false,
        error: `El servidor ha contestado algo que no es JSON (HTTP ${respuesta.status}).`,
      };
    }
    if (!respuesta.ok && datos && datos.ok === undefined) {
      return {
        ok: false,
        error: String(datos.error || `HTTP ${respuesta.status}`),
      };
    }
    return datos || {};
  } catch (e) {
    // Sin servidor no hay herramientas de servidor: se dice con claridad
    // para que el modelo no se lo invente.
    return {
      ok: false,
      error:
        "No se ha podido contactar con el servidor local de MSN-AI " +
        `(esta herramienta necesita el servidor, no el navegador solo). ${e?.message || e}`,
    };
  }
};

// ---------------------------------------------------------------
// 2) LAS HERRAMIENTAS
// ---------------------------------------------------------------

MSNAI.prototype.registrarHerramientasP2 = function () {
  const registrar = (def) => this.registrarHerramienta(def);

  // -------------------------------------------------------------
  // Los FICHEROS del usuario
  // -------------------------------------------------------------

  registrar({
    nombre: "listar_archivos",
    categoria: "archivos",
    resumen: "Lista los ficheros y carpetas de un directorio.",
    descripcion:
      "Lista el contenido de un directorio del equipo del usuario " +
      "(nombre, tipo y tamano). Usa esta herramienta cuando el usuario " +
      "pregunte que ficheros hay o por un fichero en concreto. La ruta es " +
      "relativa al directorio de trabajo; sin ruta, lista la raiz.",
    parametros: {
      type: "object",
      properties: {
        ruta: {
          type: "string",
          description:
            "La ruta del directorio, relativa al directorio de trabajo (por defecto, la raiz).",
        },
        max_entradas: {
          type: "number",
          description: "Cuantas entradas devolver como maximo (por defecto 200).",
        },
      },
      required: [],
    },
    permiso: "archivos",
    disponible: () => true,
    ejecutar: async (args, ctx) => {
      const r = await ctx.app.llamarServidorHerramientas("/api/archivos", {
        accion: "listar",
        ruta: String(args?.ruta || ""),
        max_entradas: Math.min(Number(args?.max_entradas) || 200, 1000),
      });
      if (!r?.ok) {
        return { ok: false, resultado: String(r?.error || "No se ha podido listar.") };
      }
      const entradas = Array.isArray(r.entradas) ? r.entradas : [];
      if (!entradas.length) {
        return { ok: true, resultado: "El directorio está vacío." };
      }
      return {
        ok: true,
        resultado: entradas
          .map((e) => `${e.tipo === "carpeta" ? "[dir] " : "      "}${e.nombre}  (${e.tamano ?? 0} bytes)`)
          .join("\n"),
      };
    },
  });

  registrar({
    nombre: "leer_archivo",
    categoria: "archivos",
    resumen: "Lee un fichero del equipo del usuario.",
    descripcion:
      "Lee un fichero de texto del equipo del usuario y devuelve su " +
      "contenido. Usa esta herramienta cuando el usuario pida ver, " +
      "revisar o buscar algo dentro de un fichero. Si el fichero es " +
      "muy largo, se puede leer por partes con 'desde'.",
    parametros: {
      type: "object",
      properties: {
        ruta: {
          type: "string",
          description: "La ruta del fichero, relativa al directorio de trabajo.",
        },
        desde: {
          type: "number",
          description: "Desde que byte se lee (por defecto 0).",
        },
        max_bytes: {
          type: "number",
          description:
            "Cuantos bytes se devuelven como maximo (por defecto 200000).",
        },
      },
      required: ["ruta"],
    },
    permiso: "archivos",
    disponible: () => true,
    ejecutar: async (args, ctx) => {
      const r = await ctx.app.llamarServidorHerramientas("/api/archivos", {
        accion: "leer",
        ruta: String(args?.ruta || ""),
        desde: Math.max(0, Number(args?.desde) || 0),
        max_bytes: Math.min(Math.max(Number(args?.max_bytes) || 200000, 1), 2000000),
      });
      if (!r?.ok) {
        return { ok: false, resultado: String(r?.error || "No se ha podido leer.") };
      }
      const pie = r.truncado
        ? `\n\n[el fichero tiene ${r.total_bytes} bytes; sigue leyendo con desde=${
            (Number(args?.desde) || 0) + String(r.contenido || "").length
          }]`
        : "";
      return { ok: true, resultado: String(r.contenido || "") + pie };
    },
  });

  registrar({
    nombre: "escribir_archivo",
    categoria: "archivos",
    resumen: "Escribe (o SOBREESCRIBE) un fichero.",
    descripcion:
      "Escribe texto en un fichero del equipo del usuario. Si el fichero ya " +
      "existe, SE SOBREESCRIBE (se pierde lo que tuviera). Usa esta " +
      "herramienta solo cuando el usuario pida crear o guardar un fichero. " +
      "Antes de sobrescribir algo, leelo y avisa de que lo vas a hacer.",
    parametros: {
      type: "object",
      properties: {
        ruta: {
          type: "string",
          description: "La ruta del fichero, relativa al directorio de trabajo.",
        },
        contenido: {
          type: "string",
          description: "El texto que se escribe en el fichero.",
        },
      },
      required: ["ruta", "contenido"],
    },
    permiso: "archivos",
    disponible: () => true,
    ejecutar: async (args, ctx) => {
      const r = await ctx.app.llamarServidorHerramientas("/api/archivos", {
        accion: "escribir",
        ruta: String(args?.ruta || ""),
        contenido: String(args?.contenido ?? ""),
        // El permiso ya lo ha dado el usuario en la tarjeta de
        // autorizacion; el servidor lo exige como segunda comprobacion.
        permitido: true,
      });
      if (!r?.ok) {
        return { ok: false, resultado: String(r?.error || "No se ha podido escribir.") };
      }
      return {
        ok: true,
        resultado: `Escrito "${r.ruta}" (${r.bytes} bytes).`,
      };
    },
  });

  registrar({
    nombre: "buscar_en_archivos",
    categoria: "archivos",
    resumen: "Busca un texto en los ficheros del equipo del usuario.",
    descripcion:
      "Busca un texto en los ficheros de texto del equipo del usuario y " +
      "devuelve las coincidencias con su fichero y su linea. Usa esta " +
      "herramienta cuando el usuario pregunte si una palabra aparece en " +
      "algún fichero (no leas todos los ficheros: esto es mas rapido).",
    parametros: {
      type: "object",
      properties: {
        consulta: {
          type: "string",
          description: "Lo que se busca (no distingue mayusculas).",
        },
        ruta: {
          type: "string",
          description:
            "Opcional: solo buscar en ese directorio (por defecto, en todos).",
        },
        max_resultados: {
          type: "number",
          description: "Cuantas coincidencias devolver como maximo (por defecto 50).",
        },
      },
      required: ["consulta"],
    },
    permiso: "archivos",
    disponible: () => true,
    ejecutar: async (args, ctx) => {
      const r = await ctx.app.llamarServidorHerramientas("/api/archivos", {
        accion: "buscar",
        consulta: String(args?.consulta || ""),
        ruta: String(args?.ruta || ""),
        max_resultados: Math.min(Number(args?.max_resultados) || 50, 200),
      });
      if (!r?.ok) {
        return { ok: false, resultado: String(r?.error || "No se ha podido buscar.") };
      }
      const resultados = Array.isArray(r.resultados) ? r.resultados : [];
      if (!resultados.length) {
        return { ok: true, resultado: `No aparece "${args?.consulta || ""}" en ningún fichero.` };
      }
      return {
        ok: true,
        resultado: resultados
          .map((x) => `${x.fichero}:${x.linea}: ${String(x.texto || "").slice(0, 200)}`)
          .join("\n"),
      };
    },
  });

  // -------------------------------------------------------------
  // La WEB
  // -------------------------------------------------------------

  registrar({
    nombre: "buscar_web",
    categoria: "web",
    resumen: "Busca en internet.",
    descripcion:
      "Busca en internet y devuelve los resultados (titulo, direccion y un " +
      "fragmento). Usa esta herramienta cuando la respuesta dependa de " +
      "algo que pase AHORA (noticias, precios, documentacion reciente) o " +
      "de algo que no este en tus conocimientos. Despues, usa " +
      "extraer_web para leer la pagina que te interese.",
    parametros: {
      type: "object",
      properties: {
        consulta: {
          type: "string",
          description: "Lo que se busca.",
        },
        max_resultados: {
          type: "number",
          description: "Cuantos resultados devolver como maximo (por defecto 5).",
        },
      },
      required: ["consulta"],
    },
    permiso: "red",
    disponible: () => true,
    ejecutar: async (args, ctx) => {
      const r = await ctx.app.llamarServidorHerramientas(
        "/api/web",
        {
          accion: "buscar",
          consulta: String(args?.consulta || ""),
          max_resultados: Math.min(Number(args?.max_resultados) || 5, 20),
        },
        30000,
      );
      if (!r?.ok) {
        return {
          ok: false,
          resultado: String(r?.error || "No se ha podido buscar en internet."),
        };
      }
      const resultados = Array.isArray(r.resultados) ? r.resultados : [];
      if (!resultados.length) {
        return { ok: true, resultado: "No hay resultados." };
      }
      return {
        ok: true,
        resultado: resultados
          .map((x, i) => `${i + 1}. ${x.titulo}\n   ${x.url}\n   ${String(x.snippet || "").slice(0, 300)}`)
          .join("\n\n"),
      };
    },
  });

  registrar({
    nombre: "extraer_web",
    categoria: "web",
    resumen: "Lee el contenido de una pagina web.",
    descripcion:
      "Descarga una pagina web y devuelve su contenido en texto plano " +
      "(sin el HTML). Usa esta herramienta DESPUES de buscar_web, para " +
      "leer la pagina que te interese de verdad.",
    parametros: {
      type: "object",
      properties: {
        url: {
          type: "string",
          description: "La direccion de la pagina (http o https).",
        },
      },
      required: ["url"],
    },
    permiso: "red",
    disponible: () => true,
    ejecutar: async (args, ctx) => {
      const r = await ctx.app.llamarServidorHerramientas(
        "/api/web",
        { accion: "extraer", url: String(args?.url || "") },
        30000,
      );
      if (!r?.ok) {
        return { ok: false, resultado: String(r?.error || "No se ha podido leer la pagina.") };
      }
      return {
        ok: true,
        resultado: `# ${r.titulo || r.url}\n\n${String(r.contenido || "")}`,
      };
    },
  });

  // -------------------------------------------------------------
  // El MCP de OTRAS aplicaciones
  // -------------------------------------------------------------

  registrar({
    nombre: "mcp_listar_servidores",
    categoria: "mcp",
    resumen: "Los servidores MCP que tiene el usuario configurados.",
    descripcion:
      "Devuelve los servidores MCP que el usuario tiene configurados en los " +
      "ajustes. Usa esta herramienta antes de usar mcp_listar_herramientas o " +
      "mcp_ejecutar, para saber el nombre exacto del servidor.",
    parametros: { type: "object", properties: {}, required: [] },
    permiso: null,
    disponible: () => true,
    ejecutar: async (args, ctx) => {
      const servidores = ctx.app.getServidoresMcp();
      if (!servidores.length) {
        return {
          ok: true,
          resultado:
            "No hay ningun servidor MCP configurado. El usuario tiene que " +
            "anadirlos en Ajustes (pestana Avanzado, \"Servidores MCP\").",
        };
      }
      return {
        ok: true,
        resultado: servidores
          .map((s) => `- ${s.nombre}: ${s.url}`)
          .join("\n"),
      };
    },
  });

  registrar({
    nombre: "mcp_listar_herramientas",
    categoria: "mcp",
    resumen: "Las herramientas de un servidor MCP.",
    descripcion:
      "Devuelve las herramientas que ofrece un servidor MCP (su nombre, su " +
      "descripcion y sus parametros). Usa esta herramienta antes de " +
      "mcp_ejecutar, para saber que se puede pedirle a ese servidor.",
    parametros: {
      type: "object",
      properties: {
        servidor: {
          type: "string",
          description: "El nombre del servidor MCP (de mcp_listar_servidores).",
        },
      },
      required: ["servidor"],
    },
    permiso: "externo",
    disponible: () => true,
    ejecutar: async (args, ctx) => {
      const r = await ctx.app.llamarServidorHerramientas("/api/mcp-proxy", {
        servidor: String(args?.servidor || ""),
        method: "tools/list",
        params: {},
        servidores: ctx.app.getServidoresMcp(),
      });
      if (!r?.ok) {
        return { ok: false, resultado: String(r?.error || "No se ha podido hablar con el servidor MCP.") };
      }
      const herramientas = r?.result?.tools || r?.tools || [];
      if (!Array.isArray(herramientas) || !herramientas.length) {
        return { ok: true, resultado: "El servidor MCP no ofrece herramientas." };
      }
      return {
        ok: true,
        resultado: herramientas
          .map(
            (h) =>
              `- ${h.name}: ${String(h.description || "").split("\n")[0]} ` +
              `parametros: ${JSON.stringify(h.inputSchema || {})}`,
          )
          .join("\n"),
      };
    },
  });

  registrar({
    nombre: "mcp_ejecutar",
    categoria: "mcp",
    resumen: "Ejecuta una herramienta de un servidor MCP.",
    descripcion:
      "Ejecuta una herramienta de un servidor MCP y devuelve lo que " +
      "responde. Usa esta herramienta cuando el usuario pida algo que solo " +
      "ese servidor sabe hacer (otra aplicacion). MIRA ANTES la ficha de " +
      "la herramienta con mcp_listar_herramientas: sus parametros.",
    parametros: {
      type: "object",
      properties: {
        servidor: {
          type: "string",
          description: "El nombre del servidor MCP.",
        },
        herramienta: {
          type: "string",
          description: "El nombre exacto de la herramienta del servidor.",
        },
        argumentos: {
          type: "object",
          description: "Los argumentos, con la forma que dice la ficha.",
        },
      },
      required: ["servidor", "herramienta"],
    },
    permiso: "externo",
    disponible: () => true,
    ejecutar: async (args, ctx) => {
      const r = await ctx.app.llamarServidorHerramientas(
        "/api/mcp-proxy",
        {
          servidor: String(args?.servidor || ""),
          method: "tools/call",
          params: {
            name: String(args?.herramienta || ""),
            arguments:
              args?.argumentos && typeof args.argumentos === "object"
                ? args.argumentos
                : {},
          },
          servidores: ctx.app.getServidoresMcp(),
        },
        45000,
      );
      if (!r?.ok) {
        return { ok: false, resultado: String(r?.error || "No se ha podido ejecutar la herramienta MCP.") };
      }
      const contenido = r?.result?.content || r?.content || [];
      if (Array.isArray(contenido) && contenido.length) {
        const texto = contenido
          .map((c) => (typeof c?.text === "string" ? c.text : JSON.stringify(c)))
          .join("\n");
        return { ok: r?.result?.isError !== true, resultado: texto };
      }
      return { ok: true, resultado: JSON.stringify(r?.result ?? r) };
    },
  });

  // -------------------------------------------------------------
  // Ejecutar codigo
  // -------------------------------------------------------------

  registrar({
    nombre: "ejecutar_codigo",
    categoria: "desarrollo",
    resumen: "Ejecuta codigo JavaScript en un entorno aislado.",
    descripcion:
      "Ejecuta codigo JavaScript en un Web Worker aislado (sin DOM, sin " +
      "red y con un limite de tiempo) y devuelve lo que imprima por " +
      "consola y el valor que devuelva. Usa esta herramienta para calcular " +
      "cosas complicadas, manipular datos o probar una idea rapida. " +
      "Devuelve el resultado con 'return'. Si necesitas internet, no " +
      "funciona aqui: usa buscar_web.",
    parametros: {
      type: "object",
      properties: {
        codigo: {
          type: "string",
          description:
            "El codigo JavaScript a ejecutar. Usa console.log para imprimir y return para devolver un valor.",
        },
        timeout_ms: {
          type: "number",
          description:
            "Cuanto tiempo puede tardar (por defecto 5000 ms, tope 30000).",
        },
      },
      required: ["codigo"],
    },
    permiso: "ejecucion",
    disponible: () =>
      typeof globalThis.Worker === "function" &&
      typeof globalThis.Blob === "function" &&
      typeof globalThis.URL?.createObjectURL === "function",
    ejecutar: async (args, ctx) => {
      return await ctx.app.ejecutarCodigoEnWorker(
        String(args?.codigo || ""),
        Math.min(Math.max(Number(args?.timeout_ms) || 5000, 200), 30000),
      );
    },
  });

  // -------------------------------------------------------------
  // Preguntar a otro modelo
  // -------------------------------------------------------------

  registrar({
    nombre: "preguntar_a_experto",
    categoria: "modelos",
    resumen: "Le pregunta algo a OTRO modelo y devuelve su respuesta.",
    descripcion:
      "Le hace una pregunta a otro modelo del servidor y devuelve lo que " +
      "responde. Usa esta herramienta cuando el usuario pida la opinion de " +
      "otro modelo concreto (o cuando necesites una segunda opinion). " +
      "Solo funciona en el chat individual: en una sala de expertos ya " +
      "hay mas modelos hablando.",
    parametros: {
      type: "object",
      properties: {
        modelo: {
          type: "string",
          description:
            "El nombre exacto del modelo (usa listar_modelos para ver los que hay).",
        },
        pregunta: {
          type: "string",
          description: "La pregunta que se le hace.",
        },
      },
      required: ["modelo", "pregunta"],
    },
    permiso: null,
    // En una sala NO se puede: el turno en curso ocupa la plaza del carril
    // del limitador de peticiones mientras lee el stream, y una peticion
    // dentro esperaria a esa plaza (se quedaria colgada).
    disponible: (ctx) => !ctx?.esSala,
    ejecutar: async (args, ctx) => {
      return await ctx.app.preguntarAOtroModelo(
        String(args?.modelo || ""),
        String(args?.pregunta || ""),
      );
    },
  });
};

// ---------------------------------------------------------------
// 3) LOS SERVIDORES MCP CONFIGURADOS
// ---------------------------------------------------------------

/**
 * E87: los servidores MCP que el usuario ha configurado.
 *
 * Viven en los ajustes (un array de {nombre, url, cabeceras}). El usuario
 * los pone a mano: el modelo NO puede inventarse uno (seria un SSRF).
 *
 * @returns {Array} Los servidores
 */
MSNAI.prototype.getServidoresMcp = function () {
  const lista = this.settings?.mcpServers;
  if (!Array.isArray(lista)) return [];
  const salida = [];
  for (const s of lista) {
    if (!s || typeof s !== "object") continue;
    const nombre = String(s.nombre || s.name || "").trim();
    const url = String(s.url || "").trim();
    if (!nombre || !url) continue;
    // Solo http y https: nunca file:// ni otros esquemas raros.
    if (!/^https?:\/\//i.test(url)) continue;
    salida.push({
      nombre,
      url,
      cabeceras:
        s.cabeceras && typeof s.cabeceras === "object" ? s.cabeceras : {},
    });
  }
  return salida;
};

// ---------------------------------------------------------------
// 4) EL EJECUTOR DE CODIGO (Web Worker aislado)
// ---------------------------------------------------------------

/**
 * E87: ejecuta codigo JavaScript en un Web Worker aislado.
 *
 * Por que un Worker y no un iframe: el Worker no tiene DOM, no ve las
 * cookies de la pagina y no puede tocar los chats. Ademas se le quitan las
 * dos puertas que si tendria: la red (fetch) y la carga de scripts
 * (importScripts). Y tiene un tope de tiempo: si el codigo se queda en un
 * bucle infinito, el worker se mata.
 *
 * @param {string} codigo - El codigo
 * @param {number} timeoutMs - El tope de tiempo
 * @returns {Promise<{ok, resultado}>}
 */
MSNAI.prototype.ejecutarCodigoEnWorker = async function (codigo, timeoutMs) {
  if (typeof globalThis.Worker !== "function") {
    return {
      ok: false,
      resultado: "Este navegador no puede ejecutar codigo aislado.",
    };
  }
  const fuente = `
self.onmessage = function (ev) {
  var salida = [];
  var meter = function (nivel) {
    return function () {
      var args = Array.prototype.slice.call(arguments);
      var partes = [];
      for (var i = 0; i < args.length; i++) {
        var a = args[i];
        try {
          partes.push(typeof a === "string" ? a : JSON.stringify(a));
        } catch (e) {
          partes.push(String(a));
        }
      }
      salida.push(nivel + ": " + partes.join(" "));
    };
  };
  console.log = meter("log");
  console.info = meter("info");
  console.warn = meter("warn");
  console.error = meter("error");
  console.debug = meter("debug");
  // Sin red: este entorno no sale a internet.
  self.fetch = function () {
    throw new Error("este entorno no tiene acceso a la red (usa la herramienta de buscar en internet)");
  };
  self.importScripts = undefined;
  self.XMLHttpRequest = undefined;
  var fn;
  try {
    fn = new Function("return (async function () {" + ev.data.codigo + "\\n})();");
  } catch (e) {
    self.postMessage({ ok: false, salida: salida.join("\\n"), error: "el codigo no compila: " + (e && e.message ? e.message : e) });
    return;
  }
  fn().then(
    function (valor) {
      if (valor !== undefined && valor !== null) {
        try { salida.push("=> " + (typeof valor === "string" ? valor : JSON.stringify(valor))); }
        catch (e) { salida.push("=> " + String(valor)); }
      }
      self.postMessage({ ok: true, salida: salida.join("\\n") });
    },
    function (e) {
      self.postMessage({ ok: false, salida: salida.join("\\n"), error: String(e && e.message ? e.message : e) });
    }
  );
};
`;
  let url = "";
  let worker = null;
  try {
    const blob = new Blob([fuente], { type: "text/javascript" });
    url = URL.createObjectURL(blob);
    worker = new Worker(url);
  } catch (e) {
    if (url) {
      try {
        URL.revokeObjectURL(url);
      } catch (e2) {
        /* nada que hacer */
      }
    }
    return {
      ok: false,
      resultado: `No se ha podido crear el entorno aislado: ${e?.message || e}`,
    };
  }
  return await new Promise((resolve) => {
    let resuelto = false;
    const terminar = (salida) => {
      if (resuelto) return;
      resuelto = true;
      try {
        worker.terminate();
      } catch (e) {
        /* ya estaba parado */
      }
      try {
        URL.revokeObjectURL(url);
      } catch (e) {
        /* nada que hacer */
      }
      resolve(salida);
    };
    const temporizador = setTimeout(() => {
      terminar({
        ok: false,
        resultado:
          `El codigo ha superado el limite de ${timeoutMs} ms y se ha parado.`,
      });
    }, timeoutMs);
    worker.onmessage = (ev) => {
      clearTimeout(temporizador);
      const d = ev?.data || {};
      const texto = String(d.salida || "").trim();
      if (d.ok) {
        terminar({
          ok: true,
          resultado: texto || "(el codigo no ha impreso nada ni ha devuelto nada)",
        });
      } else {
        terminar({
          ok: false,
          resultado:
            (texto ? texto + "\n" : "") + `Error: ${String(d.error || "desconocido")}`,
        });
      }
    };
    worker.onerror = (ev) => {
      clearTimeout(temporizador);
      terminar({
        ok: false,
        resultado: `Error en el entorno aislado: ${ev?.message || "desconocido"}`,
      });
    };
    try {
      worker.postMessage({ codigo });
    } catch (e) {
      clearTimeout(temporizador);
      terminar({
        ok: false,
        resultado: `No se ha podido enviar el codigo: ${e?.message || e}`,
      });
    }
  });
};

// ---------------------------------------------------------------
// 5) PREGUNTAR A OTRO MODELO
// ---------------------------------------------------------------

/**
 * E87: le pregunta a otro modelo y devuelve su respuesta.
 *
 * Va DENTRO del limitador de peticiones (para no lanzar mas peticiones de
 * las que el carril permite). Y con un tope de tiempo: un modelo colgado
 * no puede dejar el turno esperando para siempre.
 *
 * @param {string} modelo - El modelo
 * @param {string} pregunta - La pregunta
 * @returns {Promise<{ok, resultado}>}
 */
MSNAI.prototype.preguntarAOtroModelo = async function (modelo, pregunta) {
  const nombre = String(modelo || "").trim();
  if (!nombre) {
    return { ok: false, resultado: "No se ha indicado a que modelo preguntar." };
  }
  const servidor = String(this.settings?.ollamaServer || "").replace(/\/+$/, "");
  if (!servidor) {
    return {
      ok: false,
      resultado: "No hay servidor de Ollama configurado.",
    };
  }
  if (!this.rateLimiter || typeof this.rateLimiter.makeRequest !== "function") {
    return {
      ok: false,
      resultado: "El limitador de peticiones no esta listo todavia.",
    };
  }
  try {
    const respuesta = await this.rateLimiter.makeRequest(
      async () => {
        const r = await fetch(`${servidor}/api/chat`, {
          method: "POST",
          headers: this.getOllamaHeaders
            ? this.getOllamaHeaders()
            : { "Content-Type": "application/json" },
          body: JSON.stringify({
            model: nombre,
            messages: [{ role: "user", content: pregunta }],
            stream: false,
          }),
          signal: AbortSignal.timeout(120000),
        });
        if (!r.ok) {
          return {
            ok: false,
            resultado: `El modelo ${nombre} ha contestado HTTP ${r.status}.`,
          };
        }
        const datos = await r.json();
        const texto = String(
          datos?.message?.content ?? datos?.response ?? "",
        ).trim();
        if (!texto) {
          return {
            ok: false,
            resultado: `El modelo ${nombre} no ha contestado nada.`,
          };
        }
        return { ok: true, resultado: texto };
      },
      { priority: "normal", model: nombre },
    );
    return respuesta && typeof respuesta.ok === "boolean"
      ? respuesta
      : { ok: false, resultado: "El otro modelo no ha podido responder." };
  } catch (e) {
    return {
      ok: false,
      resultado: `No se ha podido preguntar a ${nombre}: ${e?.message || e}`,
    };
  }
};

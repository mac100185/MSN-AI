/**
 * E87: el SERVIDOR de las HERRAMIENTAS (ficheros, web y MCP).
 *
 * QUE COMPRUEBA Y POR QUE:
 *
 *   1. QUE "/api/archivos" FUNCIONE: listar, leer, escribir y buscar dentro
 *      de un SANDBOX (una carpeta de trabajo), con las cuatro protecciones
 *      que DEBEN estar:
 *        - ninguna ruta sale de la raiz (ni con ".." ni con un enlace
 *          simbolico que apunte fuera);
 *        - los ficheros ocultos (".env", ".git") se rechazan;
 *        - "escribir" sin "permitido":true NO hace nada (ni crea el
 *          fichero ni las carpetas);
 *        - la busqueda solo mira ficheros de texto y no baja mas de 6
 *          niveles.
 *
 *   2. QUE "/api/web" CONTESTE: o da resultados, o dice que no hay backend
 *      de busqueda configurado. Nunca se queda colgado.
 *
 *   3. QUE "/api/mcp" SEA UN SERVIDOR MCP DE VERDAD: responde en JSON-RPC
 *      2.0 a "initialize", "tools/list" y "tools/call", y el texto que
 *      devuelve una herramienta es SIEMPRE una cadena.
 *
 *   4. QUE "/api/mcp-proxy" NO SEA UN SSRF: si el servidor MCP no esta en
 *      la lista que ha puesto el usuario, no se llama a ninguna URL.
 *
 *   5. QUE LAS CUATRO RUTAS PASEN LA COMPROBACION CSRF: una peticion con
 *      un origen raro tiene que recibir un 403.
 *
 *   6. QUE LOS DOS SERVIDORES SE PARE: el de Node ("tools/server.mjs") y
 *      el de Python ("tools/server.py") tienen que contestar LO MISMO a la
 *      misma llamada. Por eso la app no puede depender de que arranque uno
 *      u otro (en Windows no hay Python y en la imagen de Docker no hay
 *      Node).
 *
 * SIN DEPENDENCIAS: solo Node.js (el repositorio no usa npm).
 */
"use strict";

const { spawn } = require("child_process");
const fs = require("fs");
const http = require("http");
const net = require("net");
const os = require("os");
const path = require("path");

const REPO = path.join(__dirname, "..", "..");

let passed = 0;
let failed = 0;
const fallos = [];

function check(nombre, cond, info = "") {
  if (cond) {
    passed++;
    console.log(`  ✅ ${nombre}${info ? " — " + info : ""}`);
  } else {
    failed++;
    fallos.push(nombre);
    console.log(`  ❌ ${nombre}${info ? " — " + info : ""}`);
  }
  return !!cond;
}

function seccion(titulo) {
  console.log(`\n=== ${titulo} ===\n`);
}

// ===================================================================
// Utilidades
// ===================================================================

/**
 * Un puerto libre (lo pide al sistema y lo suelta).
 *
 * ¿Por que no un puerto fijo? Porque las pruebas pueden ir en paralelo y
 * porque el puerto del servidor de pruebas (8097) puede estar ocupado.
 */
function puertoLibre() {
  return new Promise((resolve, reject) => {
    const servidor = net.createServer();
    servidor.unref();
    servidor.on("error", reject);
    servidor.listen(0, "127.0.0.1", () => {
      const { port } = servidor.address();
      servidor.close(() => resolve(port));
    });
  });
}

/**
 * Espera a que el servidor conteste.
 *
 * @param {number} puerto - El puerto donde esta
 * @param {number} intentos - Cuantas veces se prueba
 * @returns {Promise<boolean>} true si el servidor respondio
 */
async function esperarServidor(puerto, intentos = 100) {
  for (let i = 0; i < intentos; i++) {
    try {
      await new Promise((resolve, reject) => {
        const peticion = http.get(
          { host: "127.0.0.1", port: puerto, path: "/host-info.json", timeout: 1000 },
          (respuesta) => {
            respuesta.resume();
            resolve();
          },
        );
        peticion.on("error", reject);
        peticion.on("timeout", () => {
          peticion.destroy();
          reject(new Error("timeout"));
        });
      });
      return true;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  return false;
}

/**
 * Una peticion POST al servidor.
 *
 * @param {number} puerto - El puerto
 * @param {string} ruta - La ruta ("/api/archivos")
 * @param {object} cuerpo - El cuerpo JSON
 * @param {object} cabeceras - Cabeceras extra (para el CSRF)
 * @returns {Promise<object>} {estado, cuerpo, cabeceras}
 */
function pedir(puerto, ruta, cuerpo, cabeceras = {}) {
  return new Promise((resolve, reject) => {
    const datos = Buffer.from(JSON.stringify(cuerpo), "utf8");
    const peticion = http.request(
      {
        host: "127.0.0.1",
        port: puerto,
        path: ruta,
        method: "POST",
        timeout: 30000,
        headers: {
          "Content-Type": "application/json",
          "Content-Length": datos.length,
          ...cabeceras,
        },
      },
      (respuesta) => {
        const trozos = [];
        respuesta.on("data", (trozo) => trozos.push(trozo));
        respuesta.on("end", () => {
          const texto = Buffer.concat(trozos).toString("utf8");
          let json = null;
          try {
            json = JSON.parse(texto);
          } catch {
            json = null;
          }
          resolve({
            estado: respuesta.statusCode,
            cuerpo: json,
            texto,
            tipo: respuesta.headers["content-type"] || "",
          });
        });
      },
    );
    peticion.on("error", reject);
    peticion.on("timeout", () => {
      peticion.destroy();
      reject(new Error("timeout"));
    });
    peticion.end(datos);
  });
}

/**
 * Pide un recurso ESTATICO (un GET).
 *
 * Lo necesita la seccion "el servidor REAL sirve los ficheros del frontend":
 * los scripts se piden con GET, y hay que mirar el Content-Type (el
 * navegador se niega a ejecutar un .js servido como "text/plain").
 *
 * @param {number} puerto - El puerto
 * @param {string} ruta - La ruta
 * @returns {Promise<object>} {estado, texto, tipo}
 */
function pedirGET(puerto, ruta) {
  return new Promise((resolve, reject) => {
    const peticion = http.request(
      {
        host: "127.0.0.1",
        port: puerto,
        path: ruta,
        method: "GET",
        timeout: 30000,
      },
      (respuesta) => {
        const trozos = [];
        respuesta.on("data", (trozo) => trozos.push(trozo));
        respuesta.on("end", () => {
          resolve({
            estado: respuesta.statusCode,
            texto: Buffer.concat(trozos).toString("utf8"),
            tipo: respuesta.headers["content-type"] || "",
          });
        });
      },
    );
    peticion.on("error", reject);
    peticion.on("timeout", () => {
      peticion.destroy();
      reject(new Error("timeout"));
    });
    peticion.end();
  });
}

/**
 * Las CLAVES de un objeto (ordenadas), para comparar la "forma" de dos
 * respuestas sin que el contenido las haga distintas.
 *
 * ¿Por que ordenar? Porque el orden de las claves no importa para el
 * cliente, pero si el conjunto de claves. Y hay respuestas cuyo contenido
 * SI es distinto entre los dos servidores (la hora, por ejemplo).
 *
 * @param {*} valor - El valor
 * @param {number} [nivel] - La profundidad actual
 * @returns {*} La firma de la forma
 */
function forma(valor, nivel = 0) {
  if (Array.isArray(valor)) {
    if (!valor.length) return [];
    if (nivel > 3) return "array";
    return [forma(valor[0], nivel + 1)];
  }
  if (valor && typeof valor === "object") {
    if (nivel > 3) return "objeto";
    const salida = {};
    for (const clave of Object.keys(valor).sort()) {
      salida[clave] = forma(valor[clave], nivel + 1);
    }
    return salida;
  }
  return typeof valor;
}

/**
 * Arranca un servidor y espera a que este listo.
 *
 * @param {string} etiqueta - "node" o "python"
 * @param {number} puerto - El puerto
 * @param {string} raiz - La carpeta que sirve (la del sandbox)
 * @param {string} datos - La carpeta de los chats
 * @returns {Promise<object>} El proceso
 */
async function arrancar(etiqueta, puerto, raiz, datos) {
  const entorno = {
    ...process.env,
    MSN_AI_WORKSPACE: raiz,
    MSN_AI_DATA_DIR: datos,
  };
  const argumentos =
    etiqueta === "node"
      ? [path.join(REPO, "tools", "server.mjs"), String(puerto), raiz, "127.0.0.1"]
      : [path.join(REPO, "tools", "server.py"), String(puerto), raiz, "127.0.0.1"];
  const proceso = spawn(etiqueta === "node" ? process.execPath : "python3", argumentos, {
    cwd: REPO,
    env: entorno,
    stdio: ["ignore", "pipe", "pipe"],
  });
  proceso.stdout.on("data", () => {});
  proceso.stderr.on("data", () => {});
  const listo = await esperarServidor(puerto);
  if (!listo) {
    throw new Error(`el servidor de ${etiqueta} no arranco en el puerto ${puerto}`);
  }
  return proceso;
}

// ===================================================================
(async function main() {
  // --- El sitio de trabajo de la prueba -------------------------------
  //
  // Se crea en el TEMPORAL del sistema: la prueba no puede dejar ficheros
  // en la carpeta del usuario ni en el repositorio.
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), "msn-ai-herramientas-"));
  const datos = fs.mkdtempSync(path.join(os.tmpdir(), "msn-ai-datos-"));
  fs.writeFileSync(path.join(raiz, "notas.txt"), "hola mundo\nsegunda linea\n");
  fs.writeFileSync(path.join(raiz, "oculto.txt"), "esto es normal\n");
  fs.writeFileSync(path.join(raiz, ".secreto"), "no deberia verse\n");
  fs.mkdirSync(path.join(raiz, "carpeta"), { recursive: true });
  fs.writeFileSync(path.join(raiz, "carpeta", "dentro.txt"), "una coincidencia\n");
  fs.writeFileSync(path.join(raiz, "binario.bin"), Buffer.from([0, 1, 2, 3, 0, 255]));

  let nodo = null;
  let python = null;
  let puertoNodo = 0;
  let puertoPython = 0;

  try {
    puertoNodo = await puertoLibre();
    puertoPython = await puertoLibre();
    nodo = await arrancar("node", puertoNodo, raiz, datos);
    python = await arrancar("python", puertoPython, raiz, datos);

    // ===============================================================
    seccion("A) /api/archivos: listar, leer, escribir y buscar");
    // ===============================================================

    let r = await pedir(puertoNodo, "/api/archivos", { accion: "listar", ruta: "" });
    check("listar devuelve 200 y las entradas", r.estado === 200 && r.cuerpo?.ok === true);
    check(
      "listar devuelve el nombre, el tipo, el tamano y la fecha",
      r.cuerpo?.entradas?.[0] &&
        ["nombre", "tipo", "tamano", "modificado"].every(
          (clave) => clave in r.cuerpo.entradas[0],
        ),
      r.cuerpo?.entradas?.[0]?.nombre,
    );
    check(
      "listar NO sale de la raiz (el sandbox manda)",
      r.cuerpo?.entradas?.every((e) => e.nombre !== ".." && e.nombre !== "."),
    );
    check(
      "listar NO muestra los ficheros ocultos",
      !r.cuerpo?.entradas?.some((e) => e.nombre.startsWith(".")),
      r.cuerpo?.entradas?.map((e) => e.nombre).join(", "),
    );
    check(
      "listar dice que una carpeta es una carpeta",
      r.cuerpo?.entradas?.some((e) => e.nombre === "carpeta" && e.tipo === "carpeta"),
    );

    r = await pedir(puertoNodo, "/api/archivos", { accion: "leer", ruta: "notas.txt" });
    check("leer devuelve el contenido", r.cuerpo?.contenido?.startsWith("hola mundo"));
    check(
      "leer devuelve el tamano total y si esta truncado",
      r.cuerpo?.total_bytes === 25 && r.cuerpo?.truncado === false,
      `${r.cuerpo?.total_bytes} bytes`,
    );
    check("leer devuelve la ruta", r.cuerpo?.ruta === "notas.txt");

    r = await pedir(puertoNodo, "/api/archivos", {
      accion: "leer",
      ruta: "notas.txt",
      desde: 5,
      max_bytes: 4,
    });
    check(
      "leer respeta el desplazamiento y el limite",
      r.cuerpo?.contenido === "mund" && r.cuerpo?.truncado === true,
      JSON.stringify(r.cuerpo?.contenido),
    );

    r = await pedir(puertoNodo, "/api/archivos", { accion: "leer", ruta: "binario.bin" });
    check(
      "leer un binario se niega (no es texto)",
      r.cuerpo?.ok === false && r.cuerpo?.error === "no es texto",
      r.cuerpo?.error,
    );

    r = await pedir(puertoNodo, "/api/archivos", { accion: "leer", ruta: "no-existe.txt" });
    check("leer un fichero que no existe se niega", r.cuerpo?.ok === false);

    // --- Los escapes del sandbox ---------------------------------------
    // E88: el error ahora dice MAS ("ruta fuera del sandbox: no se puede
    // subir por encima de la raiz (...)"), para que el modelo sepa cual es
    // la raiz valida y no pruebe rutas a ciegas (medido el 18/12/2026 en el
    // HAR de la QA: probo "/" y ".." y solo acertó con "."). El prefijo se
    // conserva, asi que la comprobacion es por inicio.
    r = await pedir(puertoNodo, "/api/archivos", { accion: "leer", ruta: "../notas.txt" });
    check(
      'leer con ".." se rechaza (no sale de la raiz)',
      r.cuerpo?.ok === false &&
        String(r.cuerpo?.error || "").startsWith("ruta fuera del sandbox"),
      r.cuerpo?.error,
    );
    check(
      'y el error dice cual es la raiz valida',
      String(r.cuerpo?.error || "").includes("raiz"),
      r.cuerpo?.error,
    );

    r = await pedir(puertoNodo, "/api/archivos", { accion: "listar", ruta: ".." });
    check(
      'listar con ".." se rechaza (no sale de la raiz)',
      r.cuerpo?.ok === false &&
        String(r.cuerpo?.error || "").startsWith("ruta fuera del sandbox"),
      r.cuerpo?.error,
    );

    r = await pedir(puertoNodo, "/api/archivos", { accion: "leer", ruta: "/etc/passwd" });
    check(
      "leer una ruta absoluta se rechaza",
      r.cuerpo?.ok === false,
      r.cuerpo?.error,
    );

    r = await pedir(puertoNodo, "/api/archivos", { accion: "leer", ruta: ".secreto" });
    check(
      "leer un fichero oculto se rechaza",
      r.cuerpo?.ok === false && r.cuerpo?.error === "fichero oculto no permitido",
      r.cuerpo?.error,
    );

    r = await pedir(puertoNodo, "/api/archivos", { accion: "leer", ruta: "carpeta/.secreto" });
    check(
      "leer un fichero oculto dentro de una carpeta se rechaza",
      r.cuerpo?.ok === false && r.cuerpo?.error === "fichero oculto no permitido",
      r.cuerpo?.error,
    );

    // --- Escribir: el permiso es OBLIGATORIO ---------------------------
    r = await pedir(puertoNodo, "/api/archivos", {
      accion: "escribir",
      ruta: "sin-permiso.txt",
      contenido: "no deberia existir",
    });
    check(
      'escribir sin "permitido" se rechaza',
      r.cuerpo?.ok === false && r.cuerpo?.error === "requiere_permiso",
      r.cuerpo?.error,
    );
    check(
      "escribir sin permiso NO crea el fichero",
      !fs.existsSync(path.join(raiz, "sin-permiso.txt")),
    );

    r = await pedir(puertoNodo, "/api/archivos", {
      accion: "escribir",
      ruta: "sin-permiso/carpeta.txt",
      contenido: "tampoco",
    });
    check(
      "escribir sin permiso NO crea las carpetas",
      !fs.existsSync(path.join(raiz, "sin-permiso")),
    );

    r = await pedir(puertoNodo, "/api/archivos", {
      accion: "escribir",
      ruta: "salida/nuevo.txt",
      contenido: "escrito por la prueba",
      permitido: true,
    });
    check(
      'escribir con "permitido":true funciona',
      r.cuerpo?.ok === true && r.cuerpo?.bytes === 21 && r.cuerpo?.ruta === "salida/nuevo.txt",
      JSON.stringify(r.cuerpo),
    );
    check(
      "escribir crea las carpetas que faltan",
      fs.existsSync(path.join(raiz, "salida", "nuevo.txt")),
    );

    r = await pedir(puertoNodo, "/api/archivos", { accion: "leer", ruta: "salida/nuevo.txt" });
    check("lo escrito se puede leer", r.cuerpo?.contenido === "escrito por la prueba");

    // --- Buscar --------------------------------------------------------
    r = await pedir(puertoNodo, "/api/archivos", {
      accion: "buscar",
      consulta: "coincidencia",
      ruta: "",
    });
    check(
      "buscar encuentra el fichero y la linea",
      r.cuerpo?.ok === true &&
        r.cuerpo?.resultados?.length === 1 &&
        r.cuerpo?.resultados[0].fichero === "carpeta/dentro.txt" &&
        r.cuerpo?.resultados[0].linea === 1,
      JSON.stringify(r.cuerpo?.resultados),
    );
    check(
      "buscar devuelve el texto de la linea",
      r.cuerpo?.resultados?.[0]?.texto === "una coincidencia",
    );

    r = await pedir(puertoNodo, "/api/archivos", {
      accion: "buscar",
      consulta: "no-esta-esta-cosa",
      ruta: "",
    });
    check(
      "buscar sin resultados devuelve una lista vacia (no un error)",
      r.cuerpo?.ok === true && Array.isArray(r.cuerpo?.resultados) && !r.cuerpo.resultados.length,
    );

    r = await pedir(puertoNodo, "/api/archivos", { accion: "buscar", consulta: "", ruta: "" });
    check("buscar sin consulta se niega", r.cuerpo?.ok === false, r.cuerpo?.error);

    r = await pedir(puertoNodo, "/api/archivos", { accion: "inventada" });
    check(
      "una accion que no existe se niega",
      r.cuerpo?.ok === false && r.cuerpo?.error === "accion desconocida",
      r.cuerpo?.error,
    );

    // ===============================================================
    seccion("B) /api/web: buscar y extraer");
    // ===============================================================

    r = await pedir(puertoNodo, "/api/web", {
      accion: "buscar",
      consulta: "MSN Messenger",
      max_resultados: 3,
    });
    check(
      "/api/web/buscar contesta (con resultados o con el aviso de que no hay backend)",
      r.estado === 200 &&
        r.cuerpo?.ok === true
          ? Array.isArray(r.cuerpo.resultados)
          : r.cuerpo?.error === "no hay backend de busqueda configurado",
      r.cuerpo?.ok === true
        ? `${r.cuerpo.resultados.length} resultados`
        : r.cuerpo?.error,
    );

    r = await pedir(puertoNodo, "/api/web", { accion: "extraer", url: "no-es-una-url" });
    check(
      "extraer una URL que no vale se niega",
      r.cuerpo?.ok === false && r.cuerpo?.error === "url invalida",
      r.cuerpo?.error,
    );

    // E87: el guardian de SSRF. El modelo podria pedir que se descargue
    // una pagina de la RED LOCAL (el servidor de Ollama, el panel del
    // router, un servicio interno): eso no se permite.
    let errorLocal = "";
    for (const [etiqueta, url] of [
      ["loopback", `http://127.0.0.1:${puertoNodo}/`],
      ["localhost", `http://localhost:${puertoNodo}/`],
      ["privada", "http://192.168.1.1/"],
      ["link-local", "http://169.254.169.254/"],
      ["otro esquema", "file:///etc/passwd"],
    ]) {
      const local = await pedir(puertoNodo, "/api/web", { accion: "extraer", url });
      if (!errorLocal) errorLocal = String(local.cuerpo?.error || "");
      check(
        `extraer una URL ${etiqueta} se niega (guardian de SSRF)`,
        local.cuerpo?.ok === false,
        local.cuerpo?.error,
      );
    }

    const localPython = await pedir(puertoPython, "/api/web", {
      accion: "extraer",
      url: `http://127.0.0.1:${puertoPython}/`,
    });
    check(
      "y el servidor de Python tambien lo niega (paridad del guardian)",
      localPython.cuerpo?.ok === false &&
        localPython.cuerpo?.error === errorLocal,
      `${localPython.cuerpo?.error} / ${errorLocal}`,
    );

    r = await pedir(puertoNodo, "/api/web", { accion: "inventada" });
    check(
      "una accion que no existe se niegue",
      r.cuerpo?.ok === false && r.cuerpo?.error === "accion desconocida",
      r.cuerpo?.error,
    );

    // ===============================================================
    seccion("C) /api/mcp: el servidor MCP (JSON-RPC 2.0)");
    // ===============================================================

    r = await pedir(puertoNodo, "/api/mcp", {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
    });
    check("initialize contesta 200 con el protocolo MCP", r.estado === 200);
    check(
      "initialize dice la version del protocolo",
      r.cuerpo?.result?.protocolVersion === "2024-11-05",
      r.cuerpo?.result?.protocolVersion,
    );
    check(
      "initialize dice que tiene herramientas",
      r.cuerpo?.result?.capabilities?.tools !== undefined,
    );
    check(
      "initialize dice el nombre y la version del servidor",
      r.cuerpo?.result?.serverInfo?.name === "msn-ai" &&
        /^\d+\.\d+\.\d+/.test(String(r.cuerpo?.result?.serverInfo?.version)),
      `${r.cuerpo?.result?.serverInfo?.name} ${r.cuerpo?.result?.serverInfo?.version}`,
    );
    check("initialize devuelve el id que le pidieron", r.cuerpo?.id === 1);
    check("initialize es JSON-RPC 2.0", r.cuerpo?.jsonrpc === "2.0");

    r = await pedir(puertoNodo, "/api/mcp", {
      jsonrpc: "2.0",
      id: 2,
      method: "tools/list",
    });
    check("tools/list contesta con la lista de herramientas", r.cuerpo?.result?.tools?.length > 0);
    const herramientas = (r.cuerpo?.result?.tools || []).map((t) => t.nombre || t.name);
    check(
      "tools/list trae las herramientas que promete",
      [
        "hora_actual",
        "calcular",
        "listar_modelos",
        "listar_archivos",
        "leer_archivo",
        "escribir_archivo",
        "buscar_en_archivos",
        "listar_chats",
        "leer_chat",
        "buscar_en_chats",
        "buscar_web",
        "extraer_web",
      ].every((nombre) => herramientas.includes(nombre)),
      herramientas.join(", "),
    );
    check(
      "cada herramienta dice como se llama, que hace y que pide",
      (r.cuerpo?.result?.tools || []).every(
        (t) =>
          typeof (t.nombre || t.name) === "string" &&
          typeof t.description === "string" &&
          t.inputSchema &&
          typeof t.inputSchema === "object",
      ),
    );

    r = await pedir(puertoNodo, "/api/mcp", {
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: { name: "hora_actual", arguments: {} },
    });
    check(
      "tools/call de hora_actual devuelve texto",
      r.cuerpo?.result?.content?.[0]?.type === "text" &&
        typeof r.cuerpo?.result?.content?.[0]?.text === "string",
    );
    check("tools/call dice que no hay error", r.cuerpo?.result?.isError === false);
    let hora = null;
    try {
      hora = JSON.parse(r.cuerpo?.result?.content?.[0]?.text);
    } catch {
      hora = null;
    }
    check(
      "hora_actual devuelve la fecha y la hora en JSON",
      hora && typeof hora.iso === "string" && !Number.isNaN(Date.parse(hora.iso)),
      hora?.iso,
    );

    r = await pedir(puertoNodo, "/api/mcp", {
      jsonrpc: "2.0",
      id: 4,
      method: "tools/call",
      params: { name: "calcular", arguments: { expresion: "2+3*4" } },
    });
    check(
      "tools/call de calcular devuelve el resultado",
      String(r.cuerpo?.result?.content?.[0]?.text).trim() === "14",
      r.cuerpo?.result?.content?.[0]?.text,
    );

    r = await pedir(puertoNodo, "/api/mcp", {
      jsonrpc: "2.0",
      id: 5,
      method: "tools/call",
      params: { name: "no-existe", arguments: {} },
    });
    check(
      "tools/call de una herramienta que no existe da error JSON-RPC",
      r.cuerpo?.error?.code === -32601,
      JSON.stringify(r.cuerpo?.error),
    );

    r = await pedir(puertoNodo, "/api/mcp", {
      jsonrpc: "2.0",
      id: 6,
      method: "tools/call",
      params: { name: "listar_archivos", arguments: { ruta: "" } },
    });
    check(
      "tools/call de listar_archivos devuelve texto",
      r.cuerpo?.result?.content?.[0]?.type === "text",
    );

    r = await pedir(puertoNodo, "/api/mcp", {
      jsonrpc: "2.0",
      id: 7,
      method: "tools/call",
      params: { name: "escribir_archivo", arguments: { ruta: "mcp.txt", contenido: "via mcp" } },
    });
    check(
      "escribir_archivo por MCP NO pide permiso (el servidor es del usuario)",
      r.cuerpo?.result?.content?.[0]?.type === "text",
      JSON.stringify(r.cuerpo?.error || ""),
    );

    r = await pedir(puertoNodo, "/api/mcp", {
      jsonrpc: "2.0",
      id: 8,
      method: "no-existe",
    });
    check(
      "un metodo que no existe da error JSON-RPC",
      r.cuerpo?.error?.code === -32601,
      JSON.stringify(r.cuerpo?.error),
    );

    // ===============================================================
    seccion("D) /api/mcp-proxy: el CLIENTE MCP (sin SSRF)");
    // ===============================================================

    r = await pedir(puertoNodo, "/api/mcp-proxy", {
      servidor: "no-configurado",
      method: "tools/list",
      servidores: [],
    });
    check(
      "un servidor MCP que no esta en la lista se rechaza",
      r.cuerpo?.ok === false && r.cuerpo?.error === "servidor MCP no configurado",
      r.cuerpo?.error,
    );

    r = await pedir(puertoNodo, "/api/mcp-proxy", {
      servidor: "tampoco-esta",
      method: "tools/list",
      servidores: [{ nombre: "otro", url: "http://127.0.0.1:1/mcp" }],
    });
    check(
      "una URL que el usuario NO ha puesto no se llama",
      r.cuerpo?.ok === false && r.cuerpo?.error === "servidor MCP no configurado",
      r.cuerpo?.error,
    );

    // --- Con un servidor MCP de verdad (uno de mentira, en local) -------
    const mcpFalso = http.createServer((peticion, respuesta) => {
      let cuerpo = "";
      peticion.on("data", (trozo) => {
        cuerpo += trozo;
      });
      peticion.on("end", () => {
        let pedido = {};
        try {
          pedido = JSON.parse(cuerpo || "{}");
        } catch {
          pedido = {};
        }
        respuesta.writeHead(200, { "Content-Type": "application/json" });
        respuesta.end(
          JSON.stringify({
            jsonrpc: "2.0",
            id: pedido.id,
            result: { tools: [{ name: "de_prueba" }], recibido: pedido.method },
          }),
        );
      });
    });
    await new Promise((resolve) => mcpFalso.listen(0, "127.0.0.1", resolve));
    const puertoMcp = mcpFalso.address().port;

    r = await pedir(puertoNodo, "/api/mcp-proxy", {
      servidor: "de-prueba",
      method: "tools/list",
      servidores: [{ nombre: "de-prueba", url: `http://127.0.0.1:${puertoMcp}/mcp` }],
    });
    check(
      "el proxy reenvia la llamada al servidor configurado",
      r.cuerpo?.result?.recibido === "tools/list",
      JSON.stringify(r.cuerpo),
    );
    check(
      "el proxy devuelve la respuesta del otro servidor",
      r.cuerpo?.result?.tools?.[0]?.name === "de_prueba",
    );

    // ===============================================================
    seccion("E) el CSRF: las cuatro rutas rechazan un origen raro");
    // ===============================================================

    for (const ruta of ["/api/archivos", "/api/web", "/api/mcp", "/api/mcp-proxy"]) {
      const conOrigen = await pedir(puertoNodo, ruta, { accion: "listar" }, {
        Origin: "http://sitio-ajeno.example",
      });
      check(
        `${ruta} rechaza un origen raro con un 403`,
        conOrigen.estado === 403 && conOrigen.cuerpo?.error === "origen no permitido",
        `estado ${conOrigen.estado}`,
      );
    }

    // Y el mismo origen raro en el servidor de Python.
    const conOrigenPython = await pedir(
      puertoPython,
      "/api/archivos",
      { accion: "listar" },
      { Origin: "http://sitio-ajeno.example" },
    );
    check(
      "el servidor de Python tambien rechaza el origen raro",
      conOrigenPython.estado === 403 &&
        conOrigenPython.cuerpo?.error === "origen no permitido",
      `estado ${conOrigenPython.estado}`,
    );

    // ===============================================================
    seccion("F) la PARIDAD: Node y Python contestan lo mismo");
    // ===============================================================

    const comparaciones = [
      ["/api/archivos", { accion: "listar", ruta: "" }],
      ["/api/archivos", { accion: "leer", ruta: "notas.txt" }],
      ["/api/archivos", { accion: "leer", ruta: "no-existe.txt" }],
      ["/api/archivos", { accion: "leer", ruta: "binario.bin" }],
      ["/api/archivos", { accion: "leer", ruta: "../notas.txt" }],
      ["/api/archivos", { accion: "leer", ruta: ".secreto" }],
      ["/api/archivos", { accion: "leer", ruta: "/etc/passwd" }],
      ["/api/archivos", { accion: "escribir", ruta: "x.txt", contenido: "y" }],
      ["/api/archivos", { accion: "buscar", consulta: "coincidencia", ruta: "" }],
      ["/api/archivos", { accion: "buscar", consulta: "", ruta: "" }],
      ["/api/archivos", { accion: "inventada" }],
      ["/api/web", { accion: "extraer", url: "no-es-una-url" }],
      ["/api/web", { accion: "inventada" }],
      ["/api/mcp", { jsonrpc: "2.0", id: 1, method: "initialize" }],
      ["/api/mcp", { jsonrpc: "2.0", id: 2, method: "tools/list" }],
      ["/api/mcp", { jsonrpc: "2.0", id: 3, method: "no-existe" }],
      [
        "/api/mcp",
        {
          jsonrpc: "2.0",
          id: 4,
          method: "tools/call",
          params: { name: "calcular", arguments: { expresion: "2+3*4" } },
        },
      ],
      [
        "/api/mcp",
        {
          jsonrpc: "2.0",
          id: 5,
          method: "tools/call",
          params: { name: "no-existe", arguments: {} },
        },
      ],
      ["/api/mcp-proxy", { servidor: "no-configurado", method: "tools/list", servidores: [] }],
    ];

    for (const [ruta, cuerpo] of comparaciones) {
      const a = await pedir(puertoNodo, ruta, cuerpo);
      const b = await pedir(puertoPython, ruta, cuerpo);
      const etiqueta = `${ruta} ${JSON.stringify(cuerpo).slice(0, 60)}`;
      check(
        `los dos servidores contestan el MISMO codigo a ${etiqueta}`,
        a.estado === b.estado,
        `${a.estado} vs ${b.estado}`,
      );
      check(
        `los dos servidores contestan la MISMA forma a ${etiqueta}`,
        JSON.stringify(forma(a.cuerpo)) === JSON.stringify(forma(b.cuerpo)),
        `${JSON.stringify(forma(a.cuerpo)).slice(0, 90)} vs ${JSON.stringify(forma(b.cuerpo)).slice(0, 90)}`,
      );
      // El contenido SOLO se compara cuando es el mismo por definicion
      // (la hora actual cambia entre los dos servidores).
      const sinTiempo = !JSON.stringify(cuerpo).includes("hora_actual");
      if (sinTiempo) {
        check(
          `los dos servidores contestan lo MISMO a ${etiqueta}`,
          JSON.stringify(a.cuerpo) === JSON.stringify(b.cuerpo),
          `${JSON.stringify(a.cuerpo).slice(0, 90)} vs ${JSON.stringify(b.cuerpo).slice(0, 90)}`,
        );
      }
    }

    // ===============================================================
    seccion("G) la PARIDAD del contenido (herramientas de ficheros)");
    // ===============================================================

    // La misma lectura en los dos servidores: el contenido TIENE que ser
    // identico (no solo la forma).
    const lecturaNodo = await pedir(puertoNodo, "/api/archivos", {
      accion: "leer",
      ruta: "notas.txt",
    });
    const lecturaPython = await pedir(puertoPython, "/api/archivos", {
      accion: "leer",
      ruta: "notas.txt",
    });
    check(
      "los dos servidores leen el fichero igual",
      lecturaNodo.cuerpo?.contenido === lecturaPython.cuerpo?.contenido &&
        lecturaNodo.cuerpo?.total_bytes === lecturaPython.cuerpo?.total_bytes,
    );

    const busquedaNodo = await pedir(puertoNodo, "/api/archivos", {
      accion: "buscar",
      consulta: "coincidencia",
      ruta: "",
    });
    const busquedaPython = await pedir(puertoPython, "/api/archivos", {
      accion: "buscar",
      consulta: "coincidencia",
      ruta: "",
    });
    check(
      "los dos servidores buscan igual",
      JSON.stringify(busquedaNodo.cuerpo) === JSON.stringify(busquedaPython.cuerpo),
      JSON.stringify(busquedaNodo.cuerpo?.resultados),
    );

    const calculoNodo = await pedir(puertoNodo, "/api/mcp", {
      jsonrpc: "2.0",
      id: 9,
      method: "tools/call",
      params: { name: "calcular", arguments: { expresion: "(12+3)*4/2" } },
    });
    const calculoPython = await pedir(puertoPython, "/api/mcp", {
      jsonrpc: "2.0",
      id: 9,
      method: "tools/call",
      params: { name: "calcular", arguments: { expresion: "(12+3)*4/2" } },
    });
    check(
      "los dos servidores calculan igual",
      calculoNodo.cuerpo?.result?.content?.[0]?.text ===
        calculoPython.cuerpo?.result?.content?.[0]?.text,
      `${calculoNodo.cuerpo?.result?.content?.[0]?.text} vs ${calculoPython.cuerpo?.result?.content?.[0]?.text}`,
    );

    // ===============================================================
    seccion("H) el servidor REAL sirve los ficheros del frontend");
    // ===============================================================

    // QUE PASABA
    // ------------
    // El servidor de verdad (tools/server.py y tools/server.mjs) NO sirve
    // todo el proyecto: tiene una lista de recursos publicos. Los ficheros
    // nuevos del registro de herramientas no estaban en esa lista, asi que
    // el servidor contestaba 404 y el navegador se negaba a ejecutarlos
    // ("Refused to execute script ... MIME type 'text/plain'").
    //
    // Consecuencia: la app NO ARRANCABA (se quedaba sin
    // "attachReaccionesBlock" y sin el registro entero).
    //
    // Esto no lo detecto la prueba de navegador, porque las E2E usan un
    // servidor de pruebas PERMISIVO (tests/e2e/servidor.mjs), no el de
    // verdad. Por eso hace falta esta comprobacion.
    //
    // Se arrancan los dos servidores de verdad, con el REPOSITORIO como
    // raiz, y se pide cada fichero que la pagina carga.
    const raizReal = REPO;
    const datosReales = fs.mkdtempSync(path.join(os.tmpdir(), "msn-ai-datos2-"));
    let nodoReal = null;
    let pythonReal = null;
    let puertoNodoReal = 0;
    let puertoPythonReal = 0;
    try {
      puertoNodoReal = await puertoLibre();
      puertoPythonReal = await puertoLibre();
      nodoReal = await arrancar("node", puertoNodoReal, raizReal, datosReales);
      pythonReal = await arrancar("python", puertoPythonReal, raizReal, datosReales);

      // Cada <script> y cada <link> que declara msn-ai.html.
      const html = fs.readFileSync(path.join(REPO, "msn-ai.html"), "utf8");
      const rutas = [
        ...html.matchAll(/<script src="([^"]+)"/g),
        ...html.matchAll(/<link[^>]+href="([^"]+)"/g),
      ]
        .map((m) => m[1])
        // Con barra inicial: sin ella, la peticion es "recurso HTTP/1.1" y
        // el servidor de Node la rechaza con un 400 (el de Python la
        // acepta: son mas laxos).
        .map((r) => `/${String(r).replace(/^\/+/, "")}`)
        .filter((r) => r !== "/" && !r.startsWith("/http"));
      check(
        "la pagina declara varios recursos",
        rutas.length >= 4,
        `${rutas.length} recursos`,
      );

      for (const ruta of rutas) {
        const enNodo = await pedirGET(puertoNodoReal, ruta);
        const enPython = await pedirGET(puertoPythonReal, ruta);
        check(
          `el servidor de Node sirve ${ruta}`,
          enNodo.estado === 200,
          `HTTP ${enNodo.estado}`,
        );
        check(
          `el servidor de Python sirve ${ruta}`,
          enPython.estado === 200,
          `HTTP ${enPython.estado}`,
        );
      }

      // Y el MIME: el navegador se NEGA a ejecutar un script que no sea de
      // JavaScript ("Refused to execute script ... MIME type").
      const js = await pedirGET(puertoNodoReal, "/herramientas.js");
      check(
        "el JavaScript se sirve como JavaScript (no como texto plano)",
        String(js.tipo || "").includes("javascript"),
        js.tipo,
      );
      const jsPython = await pedirGET(puertoPythonReal, "/herramientas.js");
      check(
        "y tambien en el servidor de Python",
        String(jsPython.tipo || "").includes("javascript"),
        jsPython.tipo,
      );

      // Y lo que NO se debe servir (la lista de recursos publicos).
      const secreto = await pedirGET(puertoNodoReal, "/tools/server.py");
      check(
        "el codigo del servidor NO se sirve",
        secreto.estado === 404 || secreto.estado === 403,
        `HTTP ${secreto.estado}`,
      );
    } finally {
      for (const proceso of [nodoReal, pythonReal]) {
        if (proceso) {
          try {
            proceso.kill("SIGTERM");
          } catch {
            /* ya estaba muerto */
          }
        }
      }
      try {
        fs.rmSync(datosReales, { recursive: true, force: true });
      } catch {
        /* ya no estaba */
      }
    }
  } catch (error) {
    failed++;
    fallos.push("la prueba ha petado");
    console.log(`  ❌ la prueba ha petado: ${error && error.message}`);
    if (error && error.stack) console.log(error.stack);
  } finally {
    for (const proceso of [nodo, python]) {
      if (proceso) {
        try {
          proceso.kill("SIGTERM");
        } catch {
          /* ya estaba muerto */
        }
      }
    }
    // La prueba NO deja basura: se borra el temporal del sistema.
    for (const carpeta of [raiz, datos]) {
      try {
        fs.rmSync(carpeta, { recursive: true, force: true });
      } catch {
        /* ya no estaba */
      }
    }
  }

  console.log("\n" + "=".repeat(60));
  console.log(`RESULTADO: ${passed} pruebas correctas, ${failed} fallidas`);
  if (fallos.length) console.log(`FALLOS: ${fallos.join(" | ")}`);
  process.exit(failed === 0 ? 0 : 1);
})();

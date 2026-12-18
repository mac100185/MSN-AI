#!/usr/bin/env node
/**
 * MSN-AI — API de los chats (E48).
 *
 * ¿Por que existe?
 *
 * Los chats vivian SOLO en el localStorage del navegador. Medido el
 * 29/11/2026: al reiniciar la app, el navegador habia borrado el
 * localStorage y el IndexedDB (el log de arranque decia "primer arranque" y
 * el object store se creaba de cero) y TODOS los chats habian
 * desaparecido. El motivo puede ser cualquiera de los que hace el
 * navegador: "borrar el historial y los datos del sitio al cerrar la
 * ventana" de Safari, una ventana privada, el ITP, o simplemente el cuota
 * de 5 MB lleno (con una respuesta larga y su razonamiento, 5 MB se
 * llenan enseguida).
 *
 * Aqui los chats se guardan tambien en un FICHERO del disco del usuario
 * (~/.msn-ai/chats.json), asi que sobreviven a que el navegador borre sus
 * datos. El navegador sigue siendo la copia rapida; la del disco es la
 * que manda (la mas reciente de las dos).
 *
 * El servidor de pruebas (tests/e2e) usa la MISMA API, con su propia
 * carpeta (MSN_AI_DATA_DIR), para poder comprobar que funciona.
 *
 * La carpeta se puede cambiar con la variable de entorno
 * MSN_AI_DATA_DIR.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

/** Carpeta donde se guardan los chats. */
export function directorioChats() {
  return process.env.MSN_AI_DATA_DIR
    ? resolve(process.env.MSN_AI_DATA_DIR)
    : join(homedir(), ".msn-ai");
}

/** Fichero donde se guardan los chats. */
export function ficheroChats() {
  return join(directorioChats(), "chats.json");
}

/** Lee los chats guardados (null si no hay o estan danados). */
export function leerChats() {
  try {
    const fichero = ficheroChats();
    if (!existsSync(fichero)) return null;
    return JSON.parse(readFileSync(fichero, "utf8"));
  } catch (e) {
    console.warn(`⚠️ [Chats] no se pudo leer el fichero de chats: ${e.message}`);
    return null;
  }
}

/** Guarda los chats (escritura atomica: temporal + renombrado). */
export function escribirChats(datos) {
  try {
    const carpeta = directorioChats();
    if (!existsSync(carpeta)) mkdirSync(carpeta, { recursive: true });
    const fichero = ficheroChats();
    const temporal = `${fichero}.tmp`;
    writeFileSync(temporal, JSON.stringify(datos), "utf8");
    renameSync(temporal, fichero);
    return true;
  } catch (e) {
    console.warn(`⚠️ [Chats] no se pudo guardar el fichero de chats: ${e.message}`);
    return false;
  }
}

/**
 * Los hosts que son "esta misma maquina" (OWASP A01: CSRF).
 *
 * "localhost" y "127.0.0.1" son el mismo equipo aunque se escriban
 * distinto: el navegador puede usar uno en la pagina y otro en la
 * peticion, y los dos siguen siendo la maquina del usuario.
 */
const HOSTS_LOOPBACK = new Set(["localhost", "127.0.0.1", "::1", "[::1]", "::ffff:127.0.0.1"]);

/**
 * ¿Es este host el de esta misma maquina?
 *
 * @param {string} host - Nombre de host (sin puerto)
 * @returns {boolean} true si es loopback
 */
export function esLoopback(host) {
  if (!host) return false;
  const limpio = String(host).toLowerCase().replace(/^\[|\]$/g, "");
  return (
    HOSTS_LOOPBACK.has(limpio) ||
    HOSTS_LOOPBACK.has(`[${limpio}]`) ||
    limpio === "::1" ||
    limpio.startsWith("127.")
  );
}

/**
 * Separa "host:puerto" en sus dos partes (el puerto por defecto es "").
 *
 * @param {string} valor - "localhost:8000", "127.0.0.1", "[::1]:8000"...
 * @returns {{host: string, puerto: string}|null} null si no se puede leer
 */
function partirHostPuerto(valor) {
  if (!valor) return null;
  let url;
  try {
    // Se pasa el valor como host: se le añade el esquema para que el
    // parser de URL lo reparta bien (including los IPv6 con corchetes).
    url = new URL(`http://${valor}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  if (!host) return null;
  return { host, puerto: url.port || "" };
}

/**
 * ¿La peticion viene de la propia app (OWASP A01: CSRF)?
 *
 * El servidor escucha en 127.0.0.1, asi que CUALQUIER sitio web abierto en
 * el navegador del usuario puede mandarle peticiones (el navegador no
 * respeta el "mismo origen" para las peticiones que el hace: solo protege
 * la LECTURA de la respuesta, pero la ESCRITURA se puede hacer con un
 * formulario o con fetch en modo "no-cors").
 *
 * Sin esta comprobacion, visitar una pagina cualquiera con la app abierta
 * en otra pestana permite:
 *   - BORRAR los chats del usuario (un POST con {"[]": ...});
 *   - LEER los chats del usuario (una GET con CORS abierto: el atacante
 *     puede leer la respuesta desde JavaScript).
 *
 * SeAccepted tres pruebas, de la mas fuerte a la mas debil:
 *
 *  1. `Sec-Fetch-Site`: la envia el navegador moderno y NO la puede
 *     falsear el JavaScript de la pagina. "same-origin" es la app;
 *     "cross-site" es un sitio cualquiera (se rechaza).
 *  2. `Origin` frente al `Host` de la peticion: si el origen y el host
 *     coinciden, la peticion viene de esta misma pagina. Ademas
 *     "localhost:8000" y "127.0.0.1:8000" se consideran la misma
 *     maquina (el navegador cambia uno por otro).
 *  3. Sin `Origin` y sin `Sec-Fetch-Site`: no es una peticion de navegador
 *     (curl, el script del propio usuario) y se permite.
 *
 * En un servidor atado al bucle local (el caso normal) se exige ademas que
 * el `Host` de la peticion sea de esta maquina: asi ni un "DNS rebinding"
 * (un dominio del atacante que apunta a 127.0.0.1) puede usar la API.
 *
 * @param {object} req - Peticion de Node
 * @param {string} [hostServidor] - A donde esta atado el servidor
 *   ("127.0.0.1" por defecto; "0.0.0.0" cuando se usa desde la red)
 * @returns {boolean} true si la peticion es de un origen permitido
 */
export function origenPermitido(req, hostServidor = "127.0.0.1") {
  const headers = req.headers || {};
  const servidorEsLocal = esLoopback(hostServidor);
  const hostPeticion = partirHostPuerto(headers.host);
  const origen = headers.origin;

  // --- 1) Sec-Fetch-Site: la senal mas fuerte ---------------------------
  const sitio = headers["sec-fetch-site"];
  if (sitio) {
    if (sitio === "same-origin" || sitio === "none") return true;
    if (sitio === "cross-site") return false;
    // "same-site": otro origen del mismo dominio. Solo se acepta si el
    // Host de la peticion es de esta maquina (localhost/127.0.0.1).
    if (servidorEsLocal) return hostPeticion ? esLoopback(hostPeticion.host) : false;
    return mismoEquipo(origen, hostPeticion);
  }

  // --- 2) Origin frente a Host ------------------------------------------
  if (!origen) return true; // curl, scripts, el propio arranque
  if (!mismoEquipo(origen, hostPeticion)) return false;

  // --- 3) Servidor local: el Host tiene que ser de esta maquina ---------
  if (servidorEsLocal) {
    return hostPeticion ? esLoopback(hostPeticion.host) : false;
  }
  return true;
}

/**
 * ¿El origen de la peticion y el host al que se pidio son el mismo equipo?
 *
 * @param {string} origen - Cabecera Origin
 * @param {{host: string, puerto: string}|null} hostPeticion - Host de la peticion
 * @returns {boolean} true si coinciden
 */
function mismoEquipo(origen, hostPeticion) {
  if (!origen) return true;
  let origenParseado;
  try {
    origenParseado = new URL(origen);
  } catch {
    return false;
  }
  const hostOrigen = {
    host: origenParseado.hostname.toLowerCase(),
    puerto: origenParseado.port || "",
  };
  if (!hostPeticion) return false;
  if (hostOrigen.host === hostPeticion.host && hostOrigen.puerto === hostPeticion.puerto) {
    return true;
  }
  // "http://localhost:8000" y "http://127.0.0.1:8000" son la misma maquina.
  return (
    esLoopback(hostOrigen.host) &&
    esLoopback(hostPeticion.host) &&
    hostOrigen.puerto === hostPeticion.puerto
  );
}

/**
 * Los UNICOS recursos que el servidor deja ver (OWASP A01: control de
 * acceso roto).
 *
 * Antes el servidor servia el proyecto ENTERO. Eso exposia por el puerto
 * cosas que no deben salir de la maquina del usuario:
 *   - tmp_msn/ con los chats exportados, los registros de las pruebas y
 *     los repositorios clonados (bases/);
 *   - tests/, docker/, tools/ (el codigo fuente del proyecto);
 *   - .git/ y .env (el remoto del repositorio y las claves del usuario).
 *
 * La app solo necesita esta lista: la pagina, su codigo, sus estilos, las
 * imagenes y los ficheros de idioma.
 *
 * Los ficheros OCULTOS ya se bloquean aparte (esta lista no los incluye,
 * pero un ".git/config" con un nombre que emplace a uno de estos pasaria
 * el filtro de la lista, asi que los dos filtros se necesitan).
 */
export const RECURSOS_PUBLICOS = [
  "msn-ai.html",
  "msn-ai.js",
  // E87: el REGISTRO de herramientas va en ficheros aparte (para que el
  // nucleo no crezca sin limite). Si no estan aqui, el servidor responde
  // 404 y la app NO ARRANCA: se queda sin "attachReaccionesBlock" y sin
  // el registro entero (medido el 17/12/2026 en el log de la QA).
  "herramientas.js",
  "herramientas-p1.js",
  "herramientas-p2.js",
  "styles.css",
  "host-info.json",
  "favicon.ico",
  "apple-touch-icon.png",
  "apple-touch-icon-precomposed.png",
  "assets",
  "lang",
  "types",
  // E58: las librerias del proyecto (marked, DOMPurify, highlight.js,
  // pdf.js, tesseract y el parser de sintaxis tree-sitter). Van dentro
  // del proyecto para que la app funcione SIN internet.
  "vendor",
];

/**
 * ¿Esta ruta es uno de los recursos que la app puede cargar?
 *
 * OJO: la ruta se NORMALIZA antes (se resuelven los ".." y los "."). Si no,
 * "/assets/../tests/run.sh" pasaria el filtro (el primer segmento es
 * "assets") y serviria el codigo fuente del proyecto: el servidor de Python
 * lo hacia (medido el 30/11/2026: devolvia 200 con el contenido de
 * tests/run.sh).
 *
 * @param {string} urlPath - Ruta de la peticion (ya decodificada)
 * @returns {boolean} true si se puede servir
 */
export function esRecursoPublico(urlPath) {
  // Se resuelven los "." y los ".." (un ".." sube un nivel y el filtro tiene
  // que verlo, no solo el primer segmento).
  const segmentos = [];
  for (const parte of String(urlPath || "").split("/")) {
    if (!parte || parte === ".") continue;
    if (parte === "..") {
      segmentos.pop();
      continue;
    }
    segmentos.push(parte);
  }
  if (segmentos.length === 0) return false;
  // El primer segmento decide: "assets/general/logo.png" es publico porque
  // "assets" lo es, pero "assets/../tools/x.js" no (el ".." ya se resolvio).
  return RECURSOS_PUBLICOS.includes(segmentos[0]);
}

/**
 * Atiende la API de los chats.
 *
 * @param {object} req - Peticion de Node
 * @param {object} res - Respuesta de Node
 * @param {string} urlPath - Ruta de la peticion
 * @param {string} [hostServidor] - A donde esta atado el servidor
 *   ("127.0.0.1" por defecto; "0.0.0.0" cuando se usa desde la red)
 * @returns {boolean} True si la peticion era de la API (y ya se ha
 *   respondido)
 */
export function manejarApiChats(req, res, urlPath, hostServidor = "127.0.0.1") {
  // E48: la ruta NO es "/api/chats": los mocks de las pruebas (y algunos
  // scripts del usuario) buscan "/api/chat" con "includes", y "/api/chats"
  // la contiene: sus peticiones al servidor de chats se contarian como
  // llamadas al modelo. Con "/api/msn-chats" no hay confusion.
  if (urlPath !== "/api/msn-chats") return false;

  const responder = (status, cuerpo, cabeceras = {}) => {
    res.writeHead(status, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...cabeceras,
    });
    res.end(cuerpo);
  };

  // OWASP A01 (CSRF): solo el propio origen puede usar la API.
  if (!origenPermitido(req, hostServidor)) {
    console.warn(
      `⚠️ [Chats] peticion rechazada desde el origen ${req.headers.origin}`,
    );
    responder(403, '{"error":"origen no permitido"}');
    return true;
  }

  // La respuesta lleva la cabecera que permite al navegador leerla solo
  // desde el propio origen (con CORS abierto, cualquier sitio podria leer
  // los chats del usuario).
  const cabecerasCORS = {
    "Access-Control-Allow-Origin": req.headers.origin || "http://localhost",
    Vary: "Origin",
  };

  if (req.method === "GET") {
    const datos = leerChats();
    if (!datos) {
      // E62: todavia NO hay chats guardados: eso no es un error. Antes se
      // contestaba 404 y el navegador anotaba "Failed to load resource: 404"
      // en la consola en el PRIMER arranque (lo reporto la QA el 03/12/2026:
      // "el simple echo de cargar por primera vez el APP, en la consola se
      // presentan errores 400, 404"). Ahora se contesta 200 con la lista
      // vacia, que es lo que la app espera.
      responder(
        200,
        JSON.stringify({ version: 1, savedAt: null, chats: [] }),
        cabecerasCORS,
      );
      return true;
    }
    responder(200, JSON.stringify(datos), cabecerasCORS);
    return true;
  }

  if (req.method === "POST") {
    let cuerpo = "";
    let tamano = 0;
    req.on("data", (trozo) => {
      tamano += trozo.length;
      // Un tope de 200 MB: es mas que de sobra para los chats y evita que
      // una peticion enorme agote la memoria del servidor.
      if (tamano > 200 * 1024 * 1024) {
        req.destroy();
        return;
      }
      cuerpo += trozo;
    });
    req.on("end", () => {
      let datos = null;
      try {
        datos = JSON.parse(cuerpo);
      } catch {
        responder(400, '{"error":"json invalido"}', cabecerasCORS);
        return;
      }
      const ok = escribirChats(datos);
      responder(
        ok ? 200 : 500,
        ok ? '{"ok":true}' : '{"ok":false}',
        cabecerasCORS,
      );
    });
    return true;
  }

  responder(405, '{"error":"metodo no permitido"}', cabecerasCORS);
  return true;
}

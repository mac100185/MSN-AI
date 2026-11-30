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
 * Comprueba si la peticion viene de la propia app (OWASP A01: CSRF).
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
 * Solo se aceptan peticiones del propio origen (http://localhost:PUERTO o
 * http://127.0.0.1:PUERTO) o sin cabecera Origin (navegador, curl o el
 * propio script de la app).
 *
 * @param {object} req - Peticion de Node
 * @returns {boolean} true si la peticion es de un origen permitido
 */
export function origenPermitido(req) {
  const origen = req.headers.origin;
  // Sin Origin: no es una peticion de un navegador (curl, la app, otro
  // proceso). Se permite.
  if (!origen) return true;

  let host;
  try {
    host = new URL(origen).hostname;
  } catch {
    return false;
  }
  // Solo el equipo del propio usuario: el servidor esta atado al
  // bucle local, asi que cualquier otro host es un sitio web cualquiera.
  return ["localhost", "127.0.0.1", "::1", "[::1]"].includes(host);
}

/**
 * Atiende la API de los chats.
 *
 * @param {object} req - Peticion de Node
 * @param {object} res - Respuesta de Node
 * @param {string} urlPath - Ruta de la peticion
 * @returns {boolean} True si la peticion era de la API (y ya se ha
 *   respondido)
 */
export function manejarApiChats(req, res, urlPath) {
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
  if (!origenPermitido(req)) {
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
      responder(404, "{}", cabecerasCORS);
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

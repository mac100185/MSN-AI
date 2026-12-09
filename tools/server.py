#!/usr/bin/env python3
"""MSN-AI — Servidor web estatico CON la API de los chats (E48).

¿Que hace?
  - Sirve los ficheros del proyecto (como "python3 -m http.server").
  - Atiende la API "/api/msn-chats", que guarda los chats del usuario en un
    fichero de disco (~/.msn-ai/chats.json) para que NO se pierdan cuando el
    navegador borre sus datos (Safari con "borrar el historial al cerrar",
    ventanas privadas, ITP o el cuota de 5 MB lleno).

¿Por que existe en Python Y en Node (tools/server.mjs)?
  Porque no todas las maquinas tienen Node: Node viene en Windows 10/11, pero
  macOS no lo trae de serie y la imagen de Docker es "python:3.11-slim". Si
  solo uno de los dos servidores tuviera la API, la mitad de los despliegues
  se quedarian sin la copia en disco. Los dos sirven exactamente lo mismo.

Uso:  python3 tools/server.py [PUERTO] [DIRECTORIO_RAIZ] [DIRECCION]
Ej.:  python3 tools/server.py 8000 . 127.0.0.1

Solo usa la biblioteca estandar: no hay nada que instalar.
"""

import contextlib
import json
import os
import sys
import urllib.parse
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.abspath(sys.argv[2] if len(sys.argv) > 2 else ".")
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
HOST = sys.argv[3] if len(sys.argv) > 3 else "127.0.0.1"

# Donde se guardan los chats (la misma ruta que usa tools/chats-api.mjs).
DATA_DIR = os.path.abspath(
    os.environ.get("MSN_AI_DATA_DIR") or os.path.join(os.path.expanduser("~"), ".msn-ai")
)
CHATS_FILE = os.path.join(DATA_DIR, "chats.json")

RUTA_API = "/api/msn-chats"
LIMITE_CUERPO = 200 * 1024 * 1024  # 200 MB: es mas que de sobra para los chats

# Los hosts que son "esta misma maquina" (OWASP A01: CSRF).
#
# El servidor escucha en 127.0.0.1, asi que CUALQUIER sitio web abierto en
# el navegador del usuario puede mandarle peticiones. Sin esta comprobacion,
# visitar una pagina cualquiera con la app abierta en otra pestana permite
# BORRAR los chats del usuario o LEERLOS (CORS abierto).
#
# "localhost" y "127.0.0.1" son la misma maquina aunque se escriban distinto.
HOSTS_LOOPBACK = {"localhost", "127.0.0.1", "::1", "::ffff:127.0.0.1"}


def es_loopback(host) -> bool:
    """¿Es este host el de esta misma maquina?"""
    if not host:
        return False
    limpio = str(host).lower().strip("[]")
    if limpio in HOSTS_LOOPBACK:
        return True
    return limpio.startswith("127.")


def _host_y_puerto(valor):
    """Separa "host:puerto" en sus dos partes (puerto vacio si no lo hay)."""
    if not valor:
        return None
    if "://" in valor:
        try:
            parseado = urllib.parse.urlparse(valor)
        except ValueError:
            return None
        host = (parseado.hostname or "").lower()
        puerto = str(parseado.port or "")
    else:
        bruto = valor.strip()
        if bruto.startswith("["):
            fin = bruto.find("]")
            if fin < 0:
                return None
            host = bruto[: fin + 1].lower()
            resto = bruto[fin + 1 :]
            puerto = resto[1:] if resto.startswith(":") else ""
        else:
            if ":" in bruto:
                trozo_host, _, trozo_puerto = bruto.rpartition(":")
                host, puerto = trozo_host.lower(), trozo_puerto
            else:
                host, puerto = bruto.lower(), ""
    if not host:
        return None
    return host, puerto


# Los UNICOS recursos que el servidor deja ver (OWASP A01: control de acceso
# roto).
#
# Antes el servidor servia el proyecto ENTERO. Eso exposia por el puerto
# cosas que no deben salir de la maquina del usuario:
#   - tmp_msn/ con los chats exportados, los registros de las pruebas y los
#     repositorios clonados (bases/);
#   - tests/, docker/, tools/ (el codigo fuente del proyecto);
#   - .git/ y .env (el remoto del repositorio y las claves del usuario).
#
# La app solo necesita esta lista: la pagina, su codigo, sus estilos, las
# imagenes y los ficheros de idioma.
RECURSOS_PUBLICOS = {
    "msn-ai.html",
    "msn-ai.js",
    "styles.css",
    "host-info.json",
    "favicon.ico",
    "apple-touch-icon.png",
    "apple-touch-icon-precomposed.png",
    "assets",
    "lang",
    "types",
    # E58: las librerias del proyecto (marked, DOMPurify, highlight.js,
    # pdf.js, tesseract y el parser de sintaxis tree-sitter). Van dentro
    # del proyecto para que la app funcione SIN internet.
    "vendor",
}


def es_recurso_publico(ruta: str) -> bool:
    """¿Esta ruta es uno de los recursos que la app puede cargar?

    OJO: la ruta se NORMALIZA antes (se resuelven los ".." y los "."). Si no,
    "/assets/../tests/run.sh" pasaria el filtro (el primer segmento es
    "assets") y serviria el codigo fuente del proyecto: este servidor lo
    hacia (medido el 30/11/2026: devolvia 200 con el contenido de
    tests/run.sh).
    """
    segmentos: list[str] = []
    for parte in ruta.split("/"):
        if not parte or parte == ".":
            continue
        if parte == "..":
            # Un ".." sube un nivel: el filtro tiene que verlo, no solo el
            # primer segmento de la ruta.
            if segmentos:
                segmentos.pop()
            continue
        segmentos.append(parte)
    if not segmentos:
        return False
    # El primer segmento decide: "assets/general/logo.png" es publico porque
    # "assets" lo es, pero "assets/../tools/x.js" no (el ".." ya se resolvio).
    return segmentos[0] in RECURSOS_PUBLICOS


def origen_permitido(headers, host_servidor: str = "127.0.0.1") -> bool:
    """¿La peticion viene de la propia app?

    SeAccepted tres pruebas, de la mas fuerte a la mas debil:

      1. ``Sec-Fetch-Site``: la envia el navegador moderno y NO la puede
         falsear el JavaScript de la pagina. "same-origin" es la app;
         "cross-site" es un sitio cualquiera (se rechaza).
      2. ``Origin`` frente al ``Host`` de la peticion: si coinciden, la
         peticion viene de esta misma pagina. "localhost:8000" y
         "127.0.0.1:8000" son la misma maquina.
      3. Sin ``Origin`` y sin ``Sec-Fetch-Site``: no es una peticion de
         navegador (curl, el script del propio usuario) y se permite.

    En un servidor atado al bucle local (el caso normal) se exige ademas que
    el ``Host`` sea de esta maquina: asi ni un "DNS rebinding" (un dominio
    del atacante que apunta a 127.0.0.1) puede usar la API.
    """
    servidor_es_local = es_loopback(host_servidor)
    host_peticion = _host_y_puerto(headers.get("Host"))
    origen = headers.get("Origin")

    # --- 1) Sec-Fetch-Site: la senal mas fuerte ---------------------------
    sitio = headers.get("Sec-Fetch-Site")
    if sitio:
        if sitio in ("same-origin", "none"):
            return True
        if sitio == "cross-site":
            return False
        # "same-site": otro origen del mismo dominio. Solo se acepta si el
        # Host de la peticion es de esta maquina (localhost/127.0.0.1).
        if servidor_es_local:
            return bool(host_peticion) and es_loopback(host_peticion[0])
        return _mismo_equipo(origen, host_peticion)

    # --- 2) Origin frente a Host ------------------------------------------
    if not origen:
        return True
    if not _mismo_equipo(origen, host_peticion):
        return False

    # --- 3) Servidor local: el Host tiene que ser de esta maquina ---------
    if servidor_es_local:
        return bool(host_peticion) and es_loopback(host_peticion[0])
    return True


def _mismo_equipo(origen, host_peticion) -> bool:
    """¿El origen de la peticion y el host al que se pidio son el mismo?"""
    if not origen:
        return True
    parsed = urllib.parse.urlparse(origen)
    host_origen = (parsed.hostname or "").lower()
    puerto_origen = str(parsed.port or "")
    if not host_origen or not host_peticion:
        return False
    if host_origen == host_peticion[0] and puerto_origen == host_peticion[1]:
        return True
    # "http://localhost:8000" y "http://127.0.0.1:8000" son la misma maquina.
    return (
        es_loopback(host_origen)
        and es_loopback(host_peticion[0])
        and puerto_origen == host_peticion[1]
    )


def ruta_con_fichero_oculto(ruta: str) -> bool:
    """¿La ruta apunta a algo oculto (.git, .env, .ssh...)?

    El servidor sirve el proyecto entero, y el proyecto tiene dentro el
    repositorio git (.git/config con el remoto, .git/HEAD), el .env con las
    claves del usuario y los ficheros de diagnostico. Nada de eso debe salir
    por el puerto del servidor.
    """
    for segmento in ruta.split("/"):
        if not segmento or segmento in (".", ".."):
            continue
        if segmento.startswith("."):
            return True
    return False


def leer_chats():
    """Lee los chats guardados (None si no hay o estan danados)."""
    try:
        if not os.path.exists(CHATS_FILE):
            return None
        with open(CHATS_FILE, encoding="utf-8") as fh:
            return json.load(fh)
    except (OSError, ValueError) as e:
        print(f"[Chats] no se pudo leer el fichero de chats: {e}", file=sys.stderr)
        return None


def escribir_chats(datos):
    """Guarda los chats (escritura atomica: temporal + renombrado)."""
    try:
        os.makedirs(DATA_DIR, exist_ok=True)
        temporal = CHATS_FILE + ".tmp"
        with open(temporal, "w", encoding="utf-8") as fh:
            json.dump(datos, fh, ensure_ascii=False)
        os.replace(temporal, CHATS_FILE)
        return True
    except OSError as e:
        print(f"[Chats] no se pudo guardar el fichero de chats: {e}", file=sys.stderr)
        return False


class Manejador(SimpleHTTPRequestHandler):
    """Sirve el proyecto y ademas la API de los chats."""

    # E72: los modulos de ES (los de shiki) son ficheros ".mjs". El navegador
    # NO los ejecuta si el servidor no dice que son JavaScript ("Failed to
    # load module script: Expected a JavaScript module script but the server
    # responded with a MIME type of application/octet-stream").
    #
    # Y la tabla de "mimetypes" de Python NO tiene ".mjs" hasta la version
    # 3.12: la imagen de Docker usa Python 3.11 y Windows suele traer una
    # version mas antigua. Ademas, en Linux el tipo sale de "/etc/mime.types"
    # (que no existe en Windows) y en Windows no existe ningun fichero de
    # ese tipo.
    #
    # Por eso se declara aqui EXPLICITAMENTE: asi el tipo es el mismo en
    # todos los sistemas operativos y en todas las versiones de Python.
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".mjs": "text/javascript",
        ".js": "text/javascript",
        ".wasm": "application/wasm",
        ".json": "application/json",
        ".css": "text/css",
        ".html": "text/html",
    }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    # No se anula log_message: la clase base ya escribe el acceso en el
    # formato estandar de http.server (y el nombre de sus parametros es el
    # que espera el comprobador de tipos).

    def end_headers(self):
        # OWASP A05: cabeceras de seguridad en TODAS las respuestas.
        #
        # - X-Content-Type-Options: el navegador no interpreta un fichero
        #   como HTML si el servidor dice que es otra cosa (evita que un
        #   .txt subido se convierta en una pagina con codigo).
        # - X-Frame-Options: la app no se puede embeber en un iframe de
        #   otro sitio (clickjacking).
        # - Referrer-Policy: no se manda la direccion de la app a los
        #   servidores externos (la app carga marked, DOMPurify y
        #   highlight.js de un CDN).
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "SAMEORIGIN")
        self.send_header("Referrer-Policy", "no-referrer")
        super().end_headers()

    def _json(self, codigo, cuerpo, cabeceras=None):
        datos = cuerpo.encode("utf-8")
        self.send_response(codigo)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(datos)))
        self.send_header("Cache-Control", "no-store")
        for nombre, valor in (cabeceras or {}).items():
            self.send_header(nombre, valor)
        self.end_headers()
        self.wfile.write(datos)

    def _cabeceras_cors(self):
        """Permite leer la respuesta solo desde el propio origen."""
        origen = self.headers.get("Origin") or "http://localhost"
        return {
            "Access-Control-Allow-Origin": origen,
            "Vary": "Origin",
        }

    def do_GET(self):
        ruta = urllib.parse.urlparse(self.path).path
        if ruta == RUTA_API:
            # OWASP A01 (CSRF): solo el propio origen puede usar la API.
            if not origen_permitido(self.headers, HOST):
                print(
                    f"[Chats] peticion rechazada desde el origen {self.headers.get('Origin')}",
                    file=sys.stderr,
                )
                self._json(403, '{"error":"origen no permitido"}')
                return
            datos = leer_chats()
            if datos is None:
                # E62: todavia NO hay chats guardados: eso no es un error.
                # Antes se contestaba 404 y el navegador anotaba "Failed to
                # load resource: 404" en la consola en el PRIMER arranque
                # (lo reporto la QA el 03/12/2026). Ahora se contesta 200 con
                # la lista vacia, que es lo que la app espera.
                self._json(
                    200,
                    json.dumps({"version": 1, "savedAt": None, "chats": []}),
                    self._cabeceras_cors(),
                )
            else:
                self._json(200, json.dumps(datos, ensure_ascii=False), self._cabeceras_cors())
            return
        # OWASP A01: no se sirven los ficheros ocultos del proyecto.
        if ruta_con_fichero_oculto(urllib.parse.unquote(ruta)):
            self.send_error(403, "Acceso denegado")
            return
        # OWASP A01: solo se sirven los recursos que la app necesita (antes
        # se servia el proyecto entero, con los chats del usuario dentro).
        if not es_recurso_publico(urllib.parse.unquote(ruta)):
            self.send_error(404, "No encontrado")
            return
        # OWASP A01: tampoco se lista el contenido de los directorios (la
        # clase base genera un indice con TODOS los ficheros, incluidos los
        # ocultos: eso ya revelaba que hay un .env o un .git).
        if self._es_directorio(ruta):
            self.send_error(403, "Acceso denegado")
            return
        super().do_GET()

    def do_HEAD(self):
        # OWASP A01: la comprobacion de ficheros ocultos tambien tiene que
        # aplicarse a HEAD (con GET bloqueado, un HEAD ".env" devolvia 200 y
        # confirmaba que el fichero existe y de que tamano es).
        ruta = urllib.parse.urlparse(self.path).path
        if ruta_con_fichero_oculto(urllib.parse.unquote(ruta)):
            self.send_error(403, "Acceso denegado")
            return
        if not es_recurso_publico(urllib.parse.unquote(ruta)):
            self.send_error(404, "No encontrado")
            return
        if self._es_directorio(ruta):
            self.send_error(403, "Acceso denegado")
            return
        super().do_HEAD()

    def _es_directorio(self, ruta) -> bool:
        """¿La ruta apunta a un directorio del proyecto?"""
        try:
            camino = self.translate_path(urllib.parse.unquote(ruta))
        except Exception:  # noqa: BLE001 - una ruta rara no debe tumbar el servidor
            return True
        return os.path.isdir(camino)

    def do_POST(self):
        ruta = urllib.parse.urlparse(self.path).path
        if ruta != RUTA_API:
            self._json(405, '{"error":"metodo no permitido"}')
            return
        # OWASP A01 (CSRF): solo el propio origen puede escribir los chats.
        if not origen_permitido(self.headers, HOST):
            print(
                f"[Chats] peticion rechazada desde el origen {self.headers.get('Origin')}",
                file=sys.stderr,
            )
            self._json(403, '{"error":"origen no permitido"}')
            return
        try:
            largo = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            largo = 0
        if largo > LIMITE_CUERPO:
            self._json(413, '{"error":"demasiado grande"}')
            return
        crudo = self.rfile.read(largo) if largo > 0 else b""
        try:
            datos = json.loads(crudo.decode("utf-8"))
        except (ValueError, UnicodeDecodeError):
            self._json(400, '{"error":"json invalido"}')
            return
        if escribir_chats(datos):
            self._json(200, '{"ok":true}', self._cabeceras_cors())
        else:
            self._json(500, '{"ok":false}', self._cabeceras_cors())


def main():
    # La carpeta de chats se crea al guardar, pero se anuncia desde el
    # principio (el usuario tiene que saber donde estan sus conversaciones).
    with contextlib.suppress(OSError):
        os.makedirs(DATA_DIR, exist_ok=True)
    servidor = ThreadingHTTPServer((HOST, PORT), Manejador)
    servidor.daemon_threads = True
    print(f"   🐍 Servidor Python en http://{HOST}:{PORT}")
    print(f"   📂 Sirviendo: {ROOT}")
    print(f"   💾 Chats en disco: {CHATS_FILE}")
    try:
        servidor.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        servidor.server_close()


if __name__ == "__main__":
    main()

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

# Los hosts que se consideran "el propio equipo" (OWASP A01: CSRF).
#
# El servidor escucha en 127.0.0.1, asi que CUALQUIER sitio web abierto en
# el navegador del usuario puede mandarle peticiones. Sin esta comprobacion,
# visitar una pagina cualquiera con la app abierta en otra pestana permite
# BORRAR los chats del usuario o LEERLOS (CORS abierto).
HOSTS_PROPIOS = {"localhost", "127.0.0.1", "::1", "[::1]"}


def origen_permitido(headers) -> bool:
    """¿La peticion viene de la propia app?

    Sin cabecera Origin no es una peticion de un navegador (curl, otro
    proceso): se permite.
    """
    origen = headers.get("Origin")
    if not origen:
        return True
    try:
        host = urllib.parse.urlparse(origen).hostname
    except ValueError:
        return False
    return host in HOSTS_PROPIOS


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

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    # No se anula log_message: la clase base ya escribe el acceso en el
    # formato estandar de http.server (y el nombre de sus parametros es el
    # que espera el comprobador de tipos).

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
            if not origen_permitido(self.headers):
                print(
                    f"[Chats] peticion rechazada desde el origen {self.headers.get('Origin')}",
                    file=sys.stderr,
                )
                self._json(403, '{"error":"origen no permitido"}')
                return
            datos = leer_chats()
            if datos is None:
                self._json(404, "{}", self._cabeceras_cors())
            else:
                self._json(200, json.dumps(datos, ensure_ascii=False), self._cabeceras_cors())
            return
        # OWASP A01: no se sirven los ficheros ocultos del proyecto.
        if ruta_con_fichero_oculto(urllib.parse.unquote(ruta)):
            self.send_error(403, "Acceso denegado")
            return
        super().do_GET()

    def do_POST(self):
        ruta = urllib.parse.urlparse(self.path).path
        if ruta != RUTA_API:
            self._json(405, '{"error":"metodo no permitido"}')
            return
        # OWASP A01 (CSRF): solo el propio origen puede escribir los chats.
        if not origen_permitido(self.headers):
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

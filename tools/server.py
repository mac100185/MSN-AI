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
import json
import os
import posixpath
import socketserver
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

    def log_message(self, formato, *args):
        # El acceso del servidor de pruebas lo lee; aqui se mantiene el
        # formato estandar de http.server.
        super().log_message(formato, *args)

    def _json(self, codigo, cuerpo):
        datos = cuerpo.encode("utf-8")
        self.send_response(codigo)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(datos)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(datos)

    def do_GET(self):
        ruta = urllib.parse.urlparse(self.path).path
        if ruta == RUTA_API:
            datos = leer_chats()
            if datos is None:
                self._json(404, "{}")
            else:
                self._json(200, json.dumps(datos, ensure_ascii=False))
            return
        super().do_GET()

    def do_POST(self):
        ruta = urllib.parse.urlparse(self.path).path
        if ruta != RUTA_API:
            self._json(405, '{"error":"metodo no permitido"}')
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
            self._json(200, '{"ok":true}')
        else:
            self._json(500, '{"ok":false}')


def main():
    # La carpeta de chats se crea al guardar, pero se anuncia desde el
    # principio (el usuario tiene que saber donde estan sus conversaciones).
    try:
        os.makedirs(DATA_DIR, exist_ok=True)
    except OSError:
        pass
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

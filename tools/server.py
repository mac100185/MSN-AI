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
import datetime
import ipaddress
import json
import math
import os
import re
import socket
import sys
import urllib.error
import urllib.parse
import urllib.request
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
    # E87: el REGISTRO de herramientas va en ficheros aparte (para que el
    # nucleo no crezca sin limite). Si no estan aqui, el servidor responde
    # 404 y la app NO ARRANCA: se queda sin "attachReaccionesBlock" y sin
    # el registro entero (medido el 17/12/2026 en el log de la QA).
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


# ==================================================================
# E87: LAS HERRAMIENTAS DEL SERVIDOR (ficheros, web y MCP)
# ==================================================================
#
# ¿Que se añade aqui?
#
#   - POST /api/archivos  : el LLM trabaja con los ficheros del usuario
#     (listar, leer, escribir, borrar y buscar), SIEMPRE dentro de un
#     SANDBOX (una RAIZ).
#   - POST /api/web       : el LLM busca en internet y extrae paginas.
#   - POST /api/mcp       : NUESTRO servidor MCP (JSON-RPC 2.0), para que
#     OTRAS aplicaciones consuman las mismas herramientas.
#   - POST /api/mcp-proxy : el CLIENTE MCP, para que la app consuma MCP de
#     OTRAS aplicaciones (sin abrir un SSRF: solo se llama a las URL que el
#     usuario ha configurado en los ajustes).
#
# ¿Por que el LLM actua desde el servidor y no desde el navegador?
#
# Porque el navegador no puede leer un fichero del disco del usuario, ni
# hacer una peticion a una pagina y devolver su texto. El servidor es el
# unico que puede, asi que es el que hace de puente.
#
# ¿Por que las tres primeras rutas pasan la MISMA comprobacion CSRF que
# la de los chats?
#
# Porque dan acceso a los ficheros y a los chats del usuario. El servidor
# escucha en el bucle local, asi que CUALQUIER pagina abierta en el
# navegador del usuario puede mandarle una peticion "cross-site" (el
# navegador no protege la escritura: un formulario o un fetch en modo
# "no-cors" bastan). Sin la comprobacion, visitar una pagina cualquiera
# con la app abierta en otra pestana permitiria LEER los ficheros del
# usuario y BORRARLOS.

# La RAIZ del sandbox de ficheros: primero la variable de entorno (para que
# el usuario elija donde) y si no la CARPETA DE TRABAJO del proyecto.
#
# E89: la raiz por defecto es "workspace/" DENTRO del proyecto, NO el
# proyecto entero. Lo pidio el usuario el 18/12/2026: con la raiz en el
# proyecto, un LLM con la herramienta "escribir_archivo" podia BORRAR el
# codigo de la propia app (msn-ai.js, CHANGELOG.md...). El sandbox confina
# las escrituras a "workspace/", que es una carpeta de trabajo descartable.
#
# La carpeta se crea si no existe: el usuario no tiene que crear nada para
# que las herramientas funcionen.
CARPETA_WORKSPACE = "workspace"
RAIZ_HERRAMIENTAS = os.path.abspath(
    os.environ.get("MSN_AI_WORKSPACE") or os.path.join(ROOT, CARPETA_WORKSPACE)
)
try:
    os.makedirs(RAIZ_HERRAMIENTAS, exist_ok=True)
except OSError as exc:  # pragma: no cover - solo si el disco falla
    print(
        f"⚠️ [E89] No se ha podido crear la carpeta de trabajo "
        f'"{RAIZ_HERRAMIENTAS}": {exc}. Las herramientas de ficheros no '
        "podran escribir.",
        file=sys.stderr,
    )
# La version REAL (con los enlaces simbolicos resueltos): es contra esta
# contra la que se comprueba que ninguna ruta se sale del sandbox.
RAIZ_HERRAMIENTAS_REAL = os.path.realpath(RAIZ_HERRAMIENTAS)

RUTA_ARCHIVOS = "/api/archivos"
RUTA_WEB = "/api/web"
RUTA_MCP = "/api/mcp"
RUTA_MCP_PROXY = "/api/mcp-proxy"
RUTAS_HERRAMIENTAS = (RUTA_ARCHIVOS, RUTA_WEB, RUTA_MCP, RUTA_MCP_PROXY)

# El cuerpo maximo de cada ruta. Los chats necesitan 200 MB (son la copia
# de las conversaciones); las herramientas, 2 MB de sobra.
LIMITE_CUERPO_HERRAMIENTAS = 2 * 1024 * 1024
# /api/archivos escribe ficheros: 2 MB se quedarian cortos para un codigo
# fuente, asi que tiene mas margen. Aun asi es un tope: el cuerpo se lee
# entero en memoria.
LIMITE_CUERPO_ARCHIVOS = 16 * 1024 * 1024

TIEMPO_LIMITE_WEB = 15  # segundos
TIEMPO_LIMITE_MCP = 20  # segundos (el proxy)
TIEMPO_LIMITE_OLLAMA = 5  # segundos

MAXIMO_BYTES_WEB = 2 * 1024 * 1024
MAXIMO_BYTES_PROXY = 4 * 1024 * 1024
MAXIMO_BYTES_FICHERO = 2 * 1024 * 1024
MAXIMO_BYTES_BUSQUEDA = 2 * 1024 * 1024
MAXIMO_PROFUNDIDAD_BUSQUEDA = 6
MAXIMO_ENTRADAS = 1000
MAXIMO_RESULTADOS = 500
URL_OLLAMA = os.environ.get("MSN_AI_OLLAMA_URL") or "http://127.0.0.1:11434"

VERSION_PROTOCOLO_MCP = "2024-11-05"
NOMBRE_SERVIDOR_MCP = "msn-ai"


# ------------------------------------------------------------------
# Utilidades pequenas (las mismas en los dos servidores)
# ------------------------------------------------------------------


def entero(valor, por_defecto, minimo, maximo) -> int:
    """Lee un entero del cuerpo de la peticion (con limites).

    Un numero se trunca hacia cero ("12.7" -> 12); un texto se lee el numero
    que haya AL PRINCIPIO ("12abc" -> 12) y si no hay ninguno, se usa el
    valor por defecto. Es lo mismo que hace "entero()" en Node: los dos
    servidores tienen que poner el mismo limite con la misma entrada.
    """
    if isinstance(valor, bool):
        return por_defecto
    if isinstance(valor, int):
        numero = valor
    elif isinstance(valor, float):
        numero = int(valor)  # trunca hacia cero (como "Math.trunc")
    elif isinstance(valor, str):
        encontrado = re.match(r"^[+-]?\d+", valor.strip())
        numero = int(encontrado.group(0)) if encontrado else None
    else:
        numero = None
    if numero is None:
        return por_defecto
    return max(minimo, min(maximo, numero))


def texto_plano(markup: str) -> str:
    """Convierte HTML en texto plano, sin dependencias.

    Se quitan los "script" y los "style" (su contenido NO es texto de la
    pagina: es codigo), los comentarios, y despues las etiquetas. Los
    espacios se colapsan para que el texto no salga partido en trozos.
    """
    limpio = re.sub(r"(?is)<script\b.*?</script>", " ", markup)
    limpio = re.sub(r"(?is)<style\b.*?</style>", " ", limpio)
    limpio = re.sub(r"(?is)<!--.*?-->", " ", limpio)
    limpio = re.sub(r"(?s)<[^>]*>", " ", limpio)
    limpio = desescapar_html(limpio)
    return re.sub(r"\s+", " ", limpio).strip()


def desescapar_html(texto: str) -> str:
    """Las entidades HTML mas comunes.

    Python tiene "html.unescape" para TODO el HTML5, pero JavaScript no trae
    un desescapador: para que los dos servidores den el MISMO texto, los dos
    usan la misma lista corta de entidades. El "&amp;" se cambia AL FINAL: si
    se cambiara antes, un "&amp;lt;" se convertiria en "<" y el texto seria
    distinto al que da Node.
    """
    limpio = str(texto or "")
    limpio = limpio.replace("&lt;", "<")
    limpio = limpio.replace("&gt;", ">")
    limpio = limpio.replace("&quot;", '"')
    limpio = re.sub(r"&#0*39;", "'", limpio)
    limpio = limpio.replace("&apos;", "'")
    limpio = limpio.replace("&nbsp;", " ")
    limpio = re.sub(r"&#(\d+);", lambda m: _caracter(m.group(0), m.group(1), 10), limpio)
    limpio = re.sub(
        r"&#x([0-9a-f]+);", lambda m: _caracter(m.group(0), m.group(1), 16), limpio, flags=re.I
    )
    return limpio.replace("&amp;", "&")


def _caracter(original: str, digitos: str, base: int) -> str:
    """El caracter de una entidad numerica ("&#65;" -> "A").

    Si el numero no es un punto de codigo valido, la entidad se queda como
    estaba: una pagina con "&#999999999;" no debe tumbar el servidor.
    """
    try:
        numero = int(digitos, base)
    except ValueError:
        return original
    if numero < 0 or numero > 0x10FFFF:
        return original
    try:
        return chr(numero)
    except ValueError:
        return original


def json_texto(datos) -> str:
    """El JSON como texto, IGUAL que lo devuelve JavaScript.

    "json.dumps" pone un espacio despues de cada ":" y de cada ","; el
    "JSON.stringify" de JavaScript no pone ninguno. Como el texto de las
    herramientas MCP se compara entre los dos servidores, se quitan esos
    espacios.
    """
    return json.dumps(datos, ensure_ascii=False, separators=(",", ":"))


# ------------------------------------------------------------------
# El SANDBOX de ficheros
# ------------------------------------------------------------------


def ruta_tiene_oculto(ruta: str) -> bool:
    """¿La ruta apunta a algo oculto (.git, .env, .ssh...)?

    Mismo criterio que el del servidor web (ruta_con_fichero_oculto): si
    un segmento empieza por ".", se rechaza la ruta ENTERA. Aqui importa
    mas todavia, porque el LLM podria leer el ".env" del usuario con las
    llaves de sus cuentas.
    """
    for segmento in re.split(r"[\\/]+", str(ruta or "")):
        if not segmento or segmento in (".", ".."):
            continue
        if segmento.startswith("."):
            return True
    return False


def ruta_real(camino: str) -> str:
    """El "realpath" de un camino que todavia puede no existir.

    Se resuelve el padre mas cercano que exista y se vuelve a colgar el
    resto: asi se detectan los enlaces simbolicos que salen del sandbox
    (un "enlace" que apunta a "/etc" no puede servir para escribir en
    "/etc").
    """
    pendientes = []
    actual = os.path.abspath(camino)
    while not os.path.exists(actual):
        padre = os.path.dirname(actual)
        if padre == actual:
            break
        pendientes.append(os.path.basename(actual))
        actual = padre
    real = os.path.realpath(actual)
    for parte in reversed(pendientes):
        real = os.path.join(real, parte)
    return real


def resolver_ruta(ruta) -> tuple:
    """Resuelve una ruta de la peticion dentro del sandbox.

    Devuelve (ruta_absoluta, error). El error es None si la ruta vale.

    Las reglas son las del sandbox:
      - ninguna ruta sale de la RAIZ (ni con ".." ni con enlaces
        simbolicos: se compara contra el "realpath" de la raiz);
      - los ficheros ocultos se rechazan;
      - las rutas absolutas se rechazan (todo es relativo a la RAIZ).
    """
    if ruta is None:
        ruta = ""
    if not isinstance(ruta, str):
        return None, (
            f'ruta invalida (tiene que ser un texto). La raiz es "{RAIZ_HERRAMIENTAS}".'
        )
    if "\x00" in ruta:
        return None, f'ruta invalida. La raiz es "{RAIZ_HERRAMIENTAS}".'
    if ruta_tiene_oculto(ruta):
        return None, "fichero oculto no permitido"
    if os.path.isabs(ruta) or re.match(r"^[A-Za-z]:[\\/]", ruta):
        return None, (
            f'ruta invalida: las rutas son RELATIVAS a la raiz del directorio de '
            f'trabajo ("{RAIZ_HERRAMIENTAS}"). Usa "." para la raiz, o el '
            f'nombre de un fichero o carpeta (por ejemplo "README.md" o "tools").'
        )
    destino = ruta_real(os.path.join(RAIZ_HERRAMIENTAS, ruta))
    base = RAIZ_HERRAMIENTAS_REAL
    if destino != base and not destino.startswith(base + os.sep):
        return None, (
            f'ruta fuera del sandbox: no se puede subir por encima de la raiz '
            f'("{RAIZ_HERRAMIENTAS}"). Usa una ruta relativa dentro de ella.'
        )
    return destino, None


def ruta_relativa(camino_absoluto: str) -> str:
    """La ruta dentro del sandbox, con "/" como separador."""
    try:
        relativa = os.path.relpath(camino_absoluto, RAIZ_HERRAMIENTAS_REAL)
    except ValueError:
        return os.path.basename(camino_absoluto)
    return relativa.replace(os.sep, "/")


def listar_directorio(ruta_absoluta: str, maximo: int) -> list:
    """Las entradas de un directorio (sin las ocultas, ordenadas por nombre)."""
    entradas = []
    try:
        nombres = os.listdir(ruta_absoluta)
    except OSError:
        return entradas
    for nombre in nombres:
        if nombre.startswith("."):
            continue
        completo = os.path.join(ruta_absoluta, nombre)
        try:
            info = os.lstat(completo)
        except OSError:
            continue
        if os.path.isdir(completo) and not os.path.islink(completo):
            tipo, tamano = "carpeta", 0
        else:
            tipo, tamano = "fichero", info.st_size
        entradas.append(
            {
                "nombre": nombre,
                "tipo": tipo,
                "tamano": tamano,
                "modificado": int(info.st_mtime),
            }
        )
    entradas.sort(key=lambda entrada: entrada["nombre"])
    return entradas[:maximo]


def leer_texto(camino_absoluto: str, desde: int, maximo: int) -> tuple:
    """Lee un fichero como texto UTF-8. Devuelve (respuesta, error)."""
    try:
        with open(camino_absoluto, "rb") as fh:
            fh.seek(desde)
            datos = fh.read(maximo)
        total = os.path.getsize(camino_absoluto)
    except OSError:
        return None, "no existe"
    if b"\x00" in datos:
        # Un byte NUL no aparece en un texto: es un fichero binario.
        return None, "no es texto"
    try:
        contenido = datos.decode("utf-8")
    except UnicodeDecodeError:
        return None, "no es texto"
    return {
        "contenido": contenido,
        "total_bytes": total,
        "truncado": (desde + len(datos)) < total,
    }, None


def escribir_texto(camino_absoluto: str, contenido: str) -> bool:
    """Escribe un fichero (creando las carpetas padre que falten)."""
    try:
        padre = os.path.dirname(camino_absoluto)
        if padre and not os.path.isdir(padre):
            os.makedirs(padre, exist_ok=True)
        with open(camino_absoluto, "w", encoding="utf-8") as fh:
            fh.write(contenido)
    except OSError:
        return False
    return True


def buscar_en_ficheros(
    ruta_absoluta: str, consulta: str, maximo: int, profundidad: int, resultados: list
) -> None:
    """Busca una cadena en los ficheros de texto de una carpeta.

    Solo se miran los ficheros de texto de menos de 2 MB, se ignoran los
    binarios y no se baja mas de 6 niveles (un repositorio enorme puede
    tener decenas de miles de ficheros: la herramienta tiene que
    responder rapido).
    """
    if len(resultados) >= maximo or profundidad > MAXIMO_PROFUNDIDAD_BUSQUEDA:
        return
    try:
        nombres = sorted(os.listdir(ruta_absoluta))
    except OSError:
        return
    for nombre in nombres:
        if len(resultados) >= maximo:
            return
        if nombre.startswith("."):
            continue
        completo = os.path.join(ruta_absoluta, nombre)
        # Los enlaces simbolicos NO se siguen al buscar: un "enlace" dentro
        # del sandbox puede apuntar a "/etc" y se leeria fuera de el. El
        # sandbox se comprueba en la ruta pedida, pero al recorrer un arbol
        # hay que ir al caso por caso.
        if os.path.islink(completo):
            continue
        if os.path.isdir(completo):
            buscar_en_ficheros(completo, consulta, maximo, profundidad + 1, resultados)
            continue
        try:
            info = os.lstat(completo)
        except OSError:
            continue
        if info.st_size > MAXIMO_BYTES_BUSQUEDA:
            continue
        try:
            with open(completo, "rb") as fh:
                datos = fh.read(MAXIMO_BYTES_BUSQUEDA + 1)
        except OSError:
            continue
        if len(datos) > MAXIMO_BYTES_BUSQUEDA or b"\x00" in datos:
            continue
        try:
            texto = datos.decode("utf-8")
        except UnicodeDecodeError:
            continue
        for numero, linea in enumerate(texto.split("\n"), start=1):
            if consulta not in linea.lower():
                continue
            limpia = linea.strip()
            if len(limpia) > 400:
                limpia = limpia[:400]
            resultados.append(
                {
                    "fichero": ruta_relativa(completo),
                    "linea": numero,
                    "texto": limpia,
                }
            )
            if len(resultados) >= maximo:
                return


# ------------------------------------------------------------------
# Las acciones de /api/archivos
# ------------------------------------------------------------------


def accion_raiz(cuerpo: dict) -> dict:
    """La ruta ABSOLUTA del directorio de trabajo (la raiz del sandbox).

    Que la sepa el usuario: en la ronda de QA del 18/12/2026 pidio
    "muestren la ruta del disco en el que tienen acceso" y ninguna
    herramienta la Teaching (las de ficheros devolvian rutas relativas).
    """
    return {"ok": True, "raiz": RAIZ_HERRAMIENTAS, "raiz_absoluta": RAIZ_HERRAMIENTAS_REAL}


def accion_listar(cuerpo: dict) -> dict:
    ruta, error = resolver_ruta(cuerpo.get("ruta"))
    if error:
        return {"ok": False, "error": error}
    if not os.path.isdir(ruta):
        return {"ok": False, "error": "no existe"}
    maximo = entero(cuerpo.get("max_entradas"), 200, 1, MAXIMO_ENTRADAS)
    return {"ok": True, "entradas": listar_directorio(ruta, maximo)}


def accion_leer(cuerpo: dict) -> dict:
    ruta, error = resolver_ruta(cuerpo.get("ruta"))
    if error:
        return {"ok": False, "error": error}
    if not os.path.isfile(ruta):
        return {"ok": False, "error": "no existe"}
    desde = entero(cuerpo.get("desde"), 0, 0, 1 << 62)
    maximo = entero(cuerpo.get("max_bytes"), 200000, 1, MAXIMO_BYTES_FICHERO)
    leido, error = leer_texto(ruta, desde, maximo)
    if error:
        return {"ok": False, "error": error}
    leido["ruta"] = str(cuerpo.get("ruta") or "")
    return {"ok": True, **leido}


def accion_escribir(cuerpo: dict) -> dict:
    # El permiso se comprueba PRIMERO: sin "permitido":true no se hace
    # nada (ni se crea el fichero ni las carpetas).
    if cuerpo.get("permitido") is not True:
        return {"ok": False, "error": "requiere_permiso"}
    ruta, error = resolver_ruta(cuerpo.get("ruta"))
    if error:
        return {"ok": False, "error": error}
    if not ruta or ruta == RAIZ_HERRAMIENTAS_REAL:
        return {"ok": False, "error": "ruta invalida"}
    contenido = cuerpo.get("contenido")
    if contenido is None:
        contenido = ""
    if not isinstance(contenido, str):
        return {"ok": False, "error": "contenido invalido"}
    if not escribir_texto(ruta, contenido):
        return {"ok": False, "error": "no se pudo escribir"}
    return {
        "ok": True,
        "bytes": len(contenido.encode("utf-8")),
        "ruta": str(cuerpo.get("ruta") or ""),
    }


def accion_borrar(cuerpo: dict) -> dict:
    # Igual que "escribir": borrar tambien necesita permiso.
    if cuerpo.get("permitido") is not True:
        return {"ok": False, "error": "requiere_permiso"}
    ruta, error = resolver_ruta(cuerpo.get("ruta"))
    if error:
        return {"ok": False, "error": error}
    if not os.path.isfile(ruta):
        return {"ok": False, "error": "no existe"}
    try:
        os.remove(ruta)
    except OSError:
        return {"ok": False, "error": "no se pudo borrar"}
    return {"ok": True, "ruta": str(cuerpo.get("ruta") or "")}


def accion_buscar(cuerpo: dict) -> dict:
    consulta = str(cuerpo.get("consulta") or "").strip()
    if not consulta:
        return {"ok": False, "error": "consulta vacia"}
    ruta, error = resolver_ruta(cuerpo.get("ruta"))
    if error:
        return {"ok": False, "error": error}
    if not os.path.isdir(ruta):
        return {"ok": False, "error": "no existe"}
    maximo = entero(cuerpo.get("max_resultados"), 50, 1, MAXIMO_RESULTADOS)
    resultados = []
    buscar_en_ficheros(ruta, consulta.lower(), maximo, 1, resultados)
    return {"ok": True, "resultados": resultados}


def accion_archivos(cuerpo: dict) -> dict:
    """El despachador de /api/archivos."""
    accion = str(cuerpo.get("accion") or "")
    if accion == "raiz":
        return accion_raiz(cuerpo)
    if accion == "listar":
        return accion_listar(cuerpo)
    if accion == "leer":
        return accion_leer(cuerpo)
    if accion == "escribir":
        return accion_escribir(cuerpo)
    if accion == "borrar":
        return accion_borrar(cuerpo)
    if accion == "buscar":
        return accion_buscar(cuerpo)
    return {"ok": False, "error": "accion desconocida"}


# ------------------------------------------------------------------
# Los chats del usuario (los mismos que usa /api/msn-chats)
# ------------------------------------------------------------------


def chats_del_usuario() -> list:
    """Los chats guardados en disco (lista vacia si no hay o estan danados)."""
    datos = leer_chats()
    if not isinstance(datos, dict):
        return []
    chats = datos.get("chats")
    if not isinstance(chats, list):
        return []
    return [chat for chat in chats if isinstance(chat, dict)]


def resumen_de_chats() -> list:
    """La lista corta de los chats (id, titulo, modelo y numero de mensajes)."""
    resumen = []
    for chat in chats_del_usuario():
        mensajes = chat.get("messages")
        resumen.append(
            {
                "id": str(chat.get("id") or ""),
                "titulo": str(chat.get("title") or ""),
                "modelo": str(chat.get("model") or ""),
                "mensajes": len(mensajes) if isinstance(mensajes, list) else 0,
            }
        )
    return resumen


def chat_completo(chat_id) -> dict | None:
    """Un chat con sus mensajes (None si no existe)."""
    for chat in chats_del_usuario():
        if str(chat.get("id") or "") != str(chat_id or ""):
            continue
        mensajes = []
        lista = chat.get("messages")
        if isinstance(lista, list):
            for mensaje in lista:
                if not isinstance(mensaje, dict):
                    continue
                tipo = str(mensaje.get("type") or "")
                mensajes.append(
                    {
                        "role": "assistant" if tipo == "ai" else "user",
                        "type": tipo,
                        "content": str(mensaje.get("content") or ""),
                    }
                )
        return {
            "id": str(chat.get("id") or ""),
            "titulo": str(chat.get("title") or ""),
            "modelo": str(chat.get("model") or ""),
            "mensajes": mensajes,
        }
    return None


def buscar_en_chats(consulta: str, maximo: int) -> list:
    """Busca una cadena en los chats del usuario (un resultado por chat)."""
    texto = consulta.lower()
    resultados = []
    for chat in chats_del_usuario():
        lista = chat.get("messages")
        if not isinstance(lista, list):
            continue
        for mensaje in lista:
            if not isinstance(mensaje, dict):
                continue
            contenido = str(mensaje.get("content") or "")
            if not contenido or texto not in contenido.lower():
                continue
            posicion = contenido.lower().find(texto)
            fragmento = contenido[max(0, posicion - 60) : posicion + 140].strip()
            if len(fragmento) > 400:
                fragmento = fragmento[:400]
            resultados.append(
                {
                    "chat_id": str(chat.get("id") or ""),
                    "titulo": str(chat.get("title") or ""),
                    "fragmento": fragmento,
                }
            )
            break
        if len(resultados) >= maximo:
            break
    return resultados


# ------------------------------------------------------------------
# La web (buscar y extraer)
# ------------------------------------------------------------------


class SinRedirecciones(urllib.request.HTTPRedirectHandler):
    """No sigue las redirecciones (para el proxy MCP: seria un SSRF)."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


# ------------------------------------------------------------------
# El guardian de SSRF (OWASP A10)
# ------------------------------------------------------------------
#
# QUE PASABA
# ----------
# Con la herramienta "extraer_web" el modelo puede pedir que se descargue
# una URL cualquiera. Sin mas, eso es una puerta abierta: el modelo
# podria pedir "http://127.0.0.1:11434/..." y leer la API del servidor
# local de Ollama, o el panel de administracion del router, o un servicio
# interno de la empresa.
#
# QUE SE HACE
# ------------
# Antes de descargar, se resuelve el nombre del host y se comprueba que
# todas sus direcciones IP sean de INTERNET. Las direcciones de la red
# local (loopback, privadas, link-local, reservadas) se rechazan.
#
# El proxy de MCP (/api/mcp-proxy) NO pasa por aqui: sus servidores los
# ha configurado el usuario a mano (un servidor MCP local es legitimo).
#
# Si el usuario quiere que el modelo pueda leer servicios de su propia
# maquina, lo activa con MSN_AI_PERMITIR_URL_LOCAL=1 (y lo decide
# conscientemente).


def _ip_es_privada(ip: str) -> bool:
    """¿Esta direccion IP es de la red local (o reservada)?"""
    try:
        obj = ipaddress.ip_address(ip)
    except ValueError:
        return True
    return (
        obj.is_private
        or obj.is_loopback
        or obj.is_link_local
        or obj.is_reserved
        or obj.is_multicast
        or obj.is_unspecified
    )


def url_de_internet(url: str):
    """Comprueba que el URL apunte a internet (no a la red local).

    Devuelve (permitido, motivo).
    """
    if os.environ.get("MSN_AI_PERMITIR_URL_LOCAL") == "1":
        return True, ""
    try:
        partes = urllib.parse.urlparse(url)
    except ValueError:
        return False, "url invalida"
    if partes.scheme not in ("http", "https"):
        return False, "solo se permiten http y https"
    host = partes.hostname or ""
    if not host:
        return False, "el url no tiene host"
    try:
        direcciones = socket.getaddrinfo(host, None)
    except (socket.gaierror, UnicodeError, OSError):
        return False, "no se ha podido resolver el host"
    for info in direcciones:
        # El quinto campo es (familia, tipo, proto, canonname, sockaddr) y
        # en una IPv6 con ambito el ultimo elemento puede ser un numero.
        ip = str(info[4][0])
        if _ip_es_privada(ip):
            return False, "no se permiten direcciones de la red local"
    return True, ""


def descargar(url, cabeceras=None, limite=MAXIMO_BYTES_WEB, tiempo=TIEMPO_LIMITE_WEB,
              permitir_redirecciones=True, metodo="GET", cuerpo=None,
              error_descarga="no se pudo descargar la pagina"):
    """Descarga una URL. Devuelve (texto, error).

    El mensaje de error es SIEMPRE el mismo: si se metiera el texto de la
    excepcion, los dos servidores (Python y Node) darian mensajes
    distintos y la paridad se romperia.
    """
    peticion = urllib.request.Request(
        url, headers=cabeceras or {}, data=cuerpo, method=metodo
    )
    try:
        if permitir_redirecciones:
            respuesta = urllib.request.urlopen(peticion, timeout=tiempo)
        else:
            respuesta = urllib.request.build_opener(SinRedirecciones()).open(
                peticion, timeout=tiempo
            )
        with respuesta:
            datos = respuesta.read(limite + 1)
    except urllib.error.HTTPError as exc:
        if 300 <= exc.code < 400:
            return None, "redireccion no permitida"
        return None, error_descarga
    except Exception:  # noqa: BLE001 - un fallo de red no debe tumbar el servidor
        return None, error_descarga
    if len(datos) > limite:
        return None, "respuesta demasiado grande"
    return datos.decode("utf-8", "replace"), None


RE_ANCLA = re.compile(r'<a\b[^>]*?href="([^"]*)"[^>]*>(.*?)</a>', re.I | re.S)
RE_SNIPPET = re.compile(
    r'class="[^"]*result-snippet[^"]*"[^>]*>(.*?)</(?:td|div)>', re.I | re.S
)
RE_TITULO = re.compile(r"<title[^>]*>(.*?)</title>", re.I | re.S)
RE_META = re.compile(r"<meta\b[^>]*>", re.I | re.S)


def extraer_titulo(markup: str) -> str:
    """El titulo de una pagina ("<title>" o, si no, "og:title")."""
    encontrado = RE_TITULO.search(markup)
    if encontrado:
        titulo = texto_plano(encontrado.group(1))
        if titulo:
            return titulo
    for etiqueta in RE_META.findall(markup):
        if "og:title" not in etiqueta.lower():
            continue
        contenido = re.search(r'content="([^"]*)"', etiqueta, re.I)
        if contenido:
            titulo = texto_plano(contenido.group(1))
            if titulo:
                return titulo
    return ""


def buscar_brave(consulta: str, maximo: int) -> list:
    """La API de Brave (si el usuario ha puesto la clave)."""
    clave = os.environ.get("MSN_AI_WEB_SEARCH_KEY")
    if not clave:
        return []
    url = (
        "https://api.search.brave.com/res/v1/web/search?q="
        + urllib.parse.quote(consulta)
        + "&count="
        + str(maximo)
    )
    cabeceras = {"X-Subscription-Token": clave, "Accept": "application/json"}
    texto, error = descargar(url, cabeceras, MAXIMO_BYTES_WEB, TIEMPO_LIMITE_WEB)
    if texto is None:
        return []
    try:
        datos = json.loads(texto)
    except ValueError:
        return []
    resultados = []
    web = datos.get("web") if isinstance(datos, dict) else None
    for item in (web or {}).get("results") or []:
        if not isinstance(item, dict):
            continue
        resultados.append(
            {
                "titulo": str(item.get("title") or ""),
                "url": str(item.get("url") or ""),
                "snippet": str(item.get("description") or ""),
            }
        )
        if len(resultados) >= maximo:
            break
    return resultados


# Los proveedores de busqueda que NO necesitan clave.
#
# QUE PASABA (medido el 18/12/2026 en la ronda de la QA): sin la clave de
# Brave, el servidor usaba DuckDuckGo lite, que ahora responde con una PAGINA
# DE RETO (anti-bot): el patron no encuentra nada y el modelo se llevaba un
# "1. here https://duckduckgo.com/" (que no es un resultado de busqueda).
#
# Asi que hay dos proveedores de reserva que SI funcionan sin clave:
#
#   - GitHub: su API publica no necesita clave (10 peticiones por minuto sin
#     autenticar). Es justo lo que se pide cuando se buscan "proyectos de
#     github".
#   - Wikipedia: su API tampoco necesita clave y es de fiar. Cubre las
#     consultas deenciclopedia (quien es tal persona, que es tal cosa).
#
# Si no hay ninguno de los tres, se dice con claridad para que el modelo
# deje de reintentar y se lo explique al usuario.


def consultas_a_github(consulta: str) -> str:
    """E88: las palabras "significativas" de una consulta, para la API de GitHub.

    Se quitan los conectores y las palabras de la pregunta ("que", "para",
    "permitan", "de", "las"...): lo que queda es lo que el usuario quiere
    buscar.
    """
    relleno = {
        "que",
        "para",
        "permitan",
        "permitiendo",
        "hagan",
        "hacer",
        "con",
        "los",
        "las",
        "del",
        "por",
        "unos",
        "unas",
        "en",
        "y",
        "o",
        "de",
        "la",
        "el",
        "al",
        "un",
        "una",
        "se",
        "me",
        "mi",
        "buscar",
        "busqueda",
        "búsquedas",
        "personas",
        "person",
        "people",
        "proyecto",
        "proyectos",
        "project",
        "projects",
        "github",
        "the",
        "and",
        "for",
        "with",
        "of",
        "to",
        "can",
        "how",
        "best",
    }
    palabras = [
        p.strip().lower()
        for p in re.split(r"[\s,.;:!?¡¿()\"'`]+", str(consulta or ""))
    ]
    utiles = [p for p in palabras if len(p) >= 3 and p not in relleno]
    return " ".join(utiles[:6])


def buscar_github(consulta: str, maximo: int) -> list:
    """La API de busqueda de repositorios de GitHub (sin clave).

    E88: la API busca REPOSITORIOS con PALABRAS, no frases: la pregunta de
    la QA ("proyectos de github que permitan hacer busquedas de personas")
    devuelve 0 resultados tal cual, pero "people search osint" devuelve
    48. Asi que se prueban varias formas: la consulta entera y, si no hay
    nada, solo las palabras "significativas".
    """
    intentos = [consulta]
    palabras = consultas_a_github(consulta)
    if palabras and palabras != consulta:
        intentos.append(palabras)
    for intento in intentos:
        url = (
            "https://api.github.com/search/repositories?q="
            + urllib.parse.quote(intento)
            + "&per_page="
            + str(maximo)
        )
        cabeceras = {
            "Accept": "application/vnd.github+json",
            "User-Agent": "MSN-AI",
        }
        texto, error = descargar(url, cabeceras, MAXIMO_BYTES_WEB, TIEMPO_LIMITE_WEB)
        if texto is None:
            continue
        try:
            datos = json.loads(texto)
        except ValueError:
            continue
        items = (datos.get("items") or []) if isinstance(datos, dict) else []
        if not items:
            continue
        resultados = []
        for item in items:
            if not isinstance(item, dict):
                continue
            resultados.append(
                {
                    "titulo": str(item.get("full_name") or item.get("name") or ""),
                    "url": str(item.get("html_url") or ""),
                    "snippet": str(item.get("description") or "")[:400],
                }
            )
            if len(resultados) >= maximo:
                break
        if resultados:
            return resultados
    return []


def consultas_a_wikipedia(consulta: str) -> str:
    """E89: las palabras "significativas" de una consulta, para Wikipedia.

    La busqueda de Wikipedia es de TEXTO COMPLETO: con una frase larga
    ("teoria funcionamiento Large Language Models LLM arquitectura transform")
    no encuentra NADA (0 resultados), pero con las palabras sueltas ("Large
    Language Models") encuentra la ficha. Medido el 18/12/2026 en la ronda de
    la QA: la busqueda del modelo fallaba y acababa en "no hay ningun motor
    de busqueda disponible".
    """
    relleno = {
        "que",
        "para",
        "permitan",
        "permitiendo",
        "hagan",
        "hacer",
        "con",
        "los",
        "las",
        "del",
        "por",
        "unos",
        "unas",
        "en",
        "y",
        "o",
        "de",
        "la",
        "el",
        "al",
        "un",
        "una",
        "se",
        "me",
        "mi",
        "buscar",
        "busqueda",
        "búsquedas",
        "cual",
        "cuál",
        "son",
        "the",
        "and",
        "for",
        "with",
        "of",
        "to",
        "can",
        "how",
        "best",
        "sobre",
        "explica",
        "explicar",
        "funcionamiento",
        "arquitectura",
        "teoria",
        "teoría",
    }
    palabras = [
        p.strip().lower()
        for p in re.split(r"[\s,.;:!?¡¿()\"'`]+", str(consulta or ""))
    ]
    utiles = [p for p in palabras if len(p) >= 3 and p not in relleno]
    return " ".join(utiles[:4])


def buscar_wikipedia(consulta: str, maximo: int) -> list:
    """La API de busqueda de Wikipedia (sin clave).

    E89: se prueban varias formas: la consulta entera y, si no hay nada,
    solo las palabras significativas (la busqueda de Wikipedia es de texto
    completo y no encuentra nada con una frase larga).
    """
    intentos = [consulta]
    palabras = consultas_a_wikipedia(consulta)
    if palabras and palabras != consulta:
        intentos.append(palabras)
    for intento in intentos:
        url = (
            "https://es.wikipedia.org/w/api.php?action=query&list=search&format=json"
            "&srlimit="
            + str(maximo)
            + "&srsearch="
            + urllib.parse.quote(intento)
        )
        cabeceras = {"Accept": "application/json", "User-Agent": "MSN-AI"}
        texto, error = descargar(url, cabeceras, MAXIMO_BYTES_WEB, TIEMPO_LIMITE_WEB)
        if texto is None:
            continue
        try:
            datos = json.loads(texto)
        except ValueError:
            continue
        consulta_datos = (datos.get("query") or {}) if isinstance(datos, dict) else {}
        resultados = []
        for item in consulta_datos.get("search") or []:
            if not isinstance(item, dict):
                continue
            titulo = str(item.get("title") or "")
            if not titulo:
                continue
            resultados.append(
                {
                    "titulo": titulo,
                    "url": "https://es.wikipedia.org/wiki/"
                    + urllib.parse.quote(titulo.replace(" ", "_")),
                    "snippet": texto_plano(str(item.get("snippet") or ""))[:400],
                }
            )
            if len(resultados) >= maximo:
                break
        if resultados:
            return resultados
    return []


def parsear_duckduckgo(markup: str, maximo: int) -> list:
    """El HTML de DuckDuckGo lite, parseado con expresiones regulares.

    El HTML de "lite.duckduckgo.com" es una tabla con un "<a>" por
    resultado y un "div" con el resumen. No se instala nada: se leen las
    etiquetas con una regex.

    E88: la pagina de RETO (anti-bot) tambien tiene enlaces, asi que el
    patron los encuentra y los devuelve como si fueran resultados: el
    modelo se llevaba un "1. here https://duckduckgo.com/" (medido el
    18/12/2026 en el HAR de la QA, y en la ronda en vivo con minimax). Se
    descartan (ver `es_reto_de_buscador`).
    """
    resultados = []
    for encontrado in RE_ANCLA.finditer(markup):
        url = desescapar_html(encontrado.group(1)).replace("\\/", "/").strip()
        if url.startswith("//"):
            url = "https:" + url
        if "duckduckgo.com/l/" in url:
            # El enlace va envuelto: el sitio real va en el parametro
            # "uddg" (codificado).
            consulta = urllib.parse.parse_qs(urllib.parse.urlparse(url).query)
            if consulta.get("uddg"):
                url = urllib.parse.unquote(consulta["uddg"][0])
        if not url.startswith(("http://", "https://")):
            continue
        titulo = texto_plano(encontrado.group(2))
        if not titulo:
            continue
        # E88: el pagina de reto (o el propio buscador) NO es un resultado.
        if es_reto_de_buscador(titulo, url):
            continue
        trozo = markup[encontrado.end() : encontrado.end() + 600]
        resumen = RE_SNIPPET.search(trozo)
        resultados.append(
            {
                "titulo": titulo,
                "url": url,
                "snippet": texto_plano(resumen.group(1)) if resumen else "",
            }
        )
        if len(resultados) >= maximo:
            break
    return resultados


def es_reto_de_buscador(titulo: str, url: str) -> bool:
    """E88: ¿este "resultado" es en realidad la pagina de reto del buscador?

    DuckDuckGo responde con una pagina de verificacion ("Unusual traffic",
    "challenge", un titulo de un solo boton) cuyos enlaces apuntan al propio
    buscador. Si se pasan como resultados, el modelo se lleva un
    "here https://duckduckgo.com/" y cree que ha buscado.
    """
    t = str(titulo or "").strip().lower()
    u = str(url or "").lower()
    # El propio buscador como resultado ("here" hacia duckduckgo.com).
    if "duckduckgo.com" in u and len(t) <= 12:
        return True
    # Los titulos de los retos ("unusual traffic", "are you a robot"...).
    return bool(
        re.search(
            r"unusual traffic|challenge|captcha|verify you are|robot|"
            r"are you a human|blocked|access denied",
            t,
        )
    )


def buscar_duckduckgo(consulta: str, maximo: int) -> list:
    url = "https://lite.duckduckgo.com/lite/?q=" + urllib.parse.quote(consulta)
    texto, error = descargar(url, {}, MAXIMO_BYTES_WEB, TIEMPO_LIMITE_WEB)
    if texto is None:
        return []
    return parsear_duckduckgo(texto, maximo)


def buscar_duckduckgo_instantanea(consulta: str, maximo: int) -> list:
    """E88: la API de "respuesta instantanea" de DuckDuckGo (sin clave).

    Es el ultimo recurso: no es un buscador general (solo tiene ficha de
    entidades conocidas), pero SI funciona sin clave y sin reto anti-bot, y
    da un resultado de verdad donde el resto no da nada.
    """
    url = (
        "https://api.duckduckgo.com/?q="
        + urllib.parse.quote(consulta)
        + "&format=json&no_html=1&no_redirect=1&skip_disambig=1"
    )
    texto, error = descargar(
        url, {"Accept": "application/json"}, MAXIMO_BYTES_WEB, TIEMPO_LIMITE_WEB
    )
    if texto is None:
        return []
    try:
        datos = json.loads(texto)
    except (ValueError, TypeError):
        return []
    if not isinstance(datos, dict):
        return []
    resultados: list = []

    def anadir(titulo: object, url_destino: object, resumen: object) -> None:
        t = str(titulo or "").strip()
        u = str(url_destino or "").strip()
        if not t or not u:
            return
        if not u.startswith(("http://", "https://")):
            return
        if es_reto_de_buscador(t, u):
            return
        resultados.append(
            {"titulo": t, "url": u, "snippet": str(resumen or "")[:400]}
        )

    anadir(
        datos.get("Heading"),
        datos.get("AbstractURL"),
        datos.get("AbstractText"),
    )
    for topico in datos.get("RelatedTopics") or []:
        if len(resultados) >= maximo:
            break
        if not isinstance(topico, dict):
            continue
        if topico.get("FirstURL"):
            anadir(topico.get("Text"), topico.get("FirstURL"), topico.get("Text"))
        # Los "topicos" vienen anidados.
        for sub in topico.get("Topics") or []:
            if len(resultados) >= maximo:
                break
            if isinstance(sub, dict) and sub.get("FirstURL"):
                anadir(sub.get("Text"), sub.get("FirstURL"), sub.get("Text"))
    return resultados[:maximo]


def accion_web_buscar(cuerpo: dict) -> dict:
    consulta = str(cuerpo.get("consulta") or "").strip()
    if not consulta:
        return {"ok": False, "error": "consulta vacia"}
    maximo = entero(cuerpo.get("max_resultados"), 5, 1, 20)
    # El orden es el del enunciado: si hay clave de Brave, Brave manda; si
    # no, se prueban los proveedores SIN clave:
    #   1. GitHub, cuando la consulta habla de github o de PROYECTOS (la
    #      pregunta de la QA era justo esa: "proyectos de github que
    #      permitan hacer busquedas de personas").
    #   2. Wikipedia (su API no necesita clave).
    #   3. La respuesta instantanea de DuckDuckGo (tampoco necesita clave).
    #   4. DuckDuckGo lite al final: su pagina responde con un reto
    #      anti-bot y normalmente no sirve para nada.
    minusculas = consulta.lower()
    parece_de_proyectos = any(
        palabra in minusculas
        for palabra in (
            "github",
            "proyecto",
            "project",
            "repositorio",
            "repository",
            "herramienta",
            "tool",
            "libreria",
            "library",
        )
    )
    resultados = buscar_brave(consulta, maximo)
    if not resultados and parece_de_proyectos:
        resultados = buscar_github(consulta, maximo)
    if not resultados:
        resultados = buscar_wikipedia(consulta, maximo)
    if not resultados:
        resultados = buscar_duckduckgo_instantanea(consulta, maximo)
    if not resultados:
        resultados = buscar_duckduckgo(consulta, maximo)
    if not resultados:
        return {
            "ok": False,
            "error": (
                "no hay ningun motor de busqueda disponible. Configura la "
                "variable MSN_AI_WEB_SEARCH_KEY (Brave) para buscar en internet, "
                "o dile al usuario que no hay busqueda configurada."
            ),
        }
    return {"ok": True, "resultados": resultados}


def accion_web_extraer(cuerpo: dict) -> dict:
    url = str(cuerpo.get("url") or "").strip()
    if not url.startswith(("http://", "https://")):
        return {"ok": False, "error": "url invalida"}
    # OWASP A10: no se descarga nada que este en la red local.
    permitido, motivo = url_de_internet(url)
    if not permitido:
        return {"ok": False, "error": motivo}
    texto, error = descargar(url, {}, MAXIMO_BYTES_WEB, TIEMPO_LIMITE_WEB)
    if texto is None:
        return {"ok": False, "error": error}
    return {
        "ok": True,
        "url": url,
        "titulo": extraer_titulo(texto),
        "contenido": texto_plano(texto),
    }


def accion_web(cuerpo: dict) -> dict:
    """El despachador de /api/web."""
    accion = str(cuerpo.get("accion") or "")
    if accion == "buscar":
        return accion_web_buscar(cuerpo)
    if accion == "extraer":
        return accion_web_extraer(cuerpo)
    return {"ok": False, "error": "accion desconocida"}


# ------------------------------------------------------------------
# La calculadora (las mismas reglas que en el navegador)
# ------------------------------------------------------------------

CONSTANTES_CALCULO = {"PI": math.pi, "E": math.e}


def funciones_calculo():
    return {
        "sqrt": math.sqrt,
        "abs": abs,
        # Math.round (JS) redondea la mitad hacia +infinito; el "round" de
        # Python va a pares. Se usa el de JS para que los dos servidores
        # den el mismo numero.
        "round": lambda x: math.floor(x + 0.5),
        "floor": math.floor,
        "ceil": math.ceil,
        "min": min,
        "max": max,
        "pow": lambda base, exponente: base**exponente,
        "log": math.log,
        "log10": math.log10,
        "ln": math.log,
        "exp": math.exp,
        "sin": math.sin,
        "cos": math.cos,
        "tan": math.tan,
    }


def formato_numero(valor) -> str:
    """Un numero como texto, EXACTAMENTE igual que en JavaScript.

    JavaScript escribe los numeros con su propia regla ("1e+21", "0.000001",
    "3"), que no es la de "repr" de Python ("1e+21", "1e-06", "3.0"). Como el
    texto de la herramienta "calcular" se compara entre los dos servidores,
    aqui se aplica la misma regla de JavaScript (la del "String(numero)").
    """
    if isinstance(valor, bool):
        return "true" if valor else "false"
    if isinstance(valor, int):
        return str(valor)
    if valor != valor:
        return "NaN"
    if valor == float("inf"):
        return "Infinity"
    if valor == float("-inf"):
        return "-Infinity"
    if valor == 0:
        return "0"  # en JavaScript, "String(-0)" tambien es "0"
    signo = "-" if valor < 0 else ""
    numero = abs(float(valor))
    # El "repr" de Python da los digitos MAS CORTOS que vuelven al mismo
    # numero: es la misma base que usa JavaScript.
    texto = repr(numero)
    if "e" in texto:
        mantisa, _, exponente = texto.partition("e")
        exponente = int(exponente)
    else:
        mantisa, exponente = texto, 0
    entera, _, decimales = mantisa.partition(".")
    # Los ceros de la derecha no son significativos ("2.0" es "2").
    decimales = decimales.rstrip("0")
    digitos = (entera + decimales).lstrip("0") or "0"
    largo = len(digitos)
    # El valor es "digitos * 10 ** (exponente - len(decimales))".
    posicion = largo + exponente - len(decimales)
    if largo <= posicion <= 21:
        return signo + digitos + "0" * (posicion - largo)
    if 0 < posicion <= 21:
        return signo + digitos[:posicion] + "." + digitos[posicion:]
    if -6 < posicion <= 0:
        return signo + "0." + "0" * (-posicion) + digitos
    exponente_final = posicion - 1
    marca = "+" if exponente_final >= 0 else "-"
    cuerpo = digitos[0] + ("." + digitos[1:] if largo > 1 else "")
    return signo + cuerpo + "e" + marca + str(abs(exponente_final))


def calcular(expresion) -> float:
    """Evalua una expresion matematica (la misma sintaxis que el cliente)."""
    fuente = re.sub(r"\s+", "", str(expresion or ""))
    fuente = fuente.replace("×", "*").replace("÷", "/").replace("−", "-").replace("–", "-")
    fuente = re.sub(r"(\d|\))\s*[xX]\s*(\d|\()", r"\1*\2", fuente)
    if not fuente:
        raise ValueError("La expresion esta vacia")
    if len(fuente) > 400:
        raise ValueError("La expresion es demasiado larga")
    if not re.match(r"^[0-9A-Za-z_+\-*/%^().,]*$", fuente):
        raise ValueError("La expresion solo admite numeros y operadores")

    funciones = funciones_calculo()
    indice = 0

    def Mirar():
        return fuente[indice] if indice < len(fuente) else ""

    def Comer(caracter):
        nonlocal indice
        if indice < len(fuente) and fuente[indice] == caracter:
            indice += 1
            return True
        return False

    def Numero():
        nonlocal indice
        encontrado = re.match(r"[0-9]*\.?[0-9]+(?:[eE][+-]?[0-9]+)?", fuente[indice:])
        if not encontrado:
            raise ValueError(f'No se esperaba "{Mirar() or "fin"}"')
        indice += len(encontrado.group(0))
        return float(encontrado.group(0))

    def Identificador():
        nonlocal indice
        encontrado = re.match(r"[A-Za-z_][A-Za-z0-9_]*", fuente[indice:])
        if not encontrado:
            return ""
        indice += len(encontrado.group(0))
        return encontrado.group(0)

    def Expresion():
        valor = Termino()
        while True:
            if Comer("+"):
                valor += Termino()
            elif Comer("-"):
                valor -= Termino()
            else:
                return valor

    def Termino():
        valor = Factor()
        while True:
            if Comer("*"):
                valor *= Factor()
            elif Comer("/"):
                valor = dividir(valor, Factor())
            elif Comer("%"):
                valor = modulo(valor, Factor())
            else:
                return valor

    def Factor():
        base = Unario()
        if Comer("^"):
            exponente = Factor()
            try:
                # En JavaScript la potencia es siempre en coma flotante:
                # "2 ** 1000" da un numero enorme, no un entero exacto. Con
                # "float()" los dos servidores calculan lo mismo.
                return float(base) ** float(exponente)
            except (OverflowError, ValueError, ZeroDivisionError):
                # En JavaScript sale "Infinity" y el final lo detecta como
                # "El resultado no es un numero finito".
                raise ValueError("El resultado no es un numero finito") from None
        return base

    def Unario():
        if Comer("+"):
            return Unario()
        if Comer("-"):
            return -Unario()
        return Primario()

    def Primario():
        nonlocal indice
        if Comer("("):
            valor = Expresion()
            if not Comer(")"):
                raise ValueError("Falta un parentesis de cierre")
            return valor
        if re.match(r"[0-9.]", Mirar() or ""):
            return Numero()
        nombre = Identificador()
        if not nombre:
            raise ValueError(f'No se esperaba "{Mirar() or "fin"}"')
        clave = nombre.upper()
        if clave in CONSTANTES_CALCULO:
            return CONSTANTES_CALCULO[clave]
        if nombre in funciones:
            if not Comer("("):
                raise ValueError(f"La funcion {nombre} necesita parentesis")
            argumentos = []
            if not Comer(")"):
                while True:
                    argumentos.append(Expresion())
                    if Comer(","):
                        continue
                    if Comer(")"):
                        break
                    raise ValueError("Falta un parentesis de cierre")
            try:
                return funciones[nombre](*argumentos)
            except (ValueError, OverflowError, ZeroDivisionError):
                # "log(0)" y "sqrt(-1)": en JavaScript dan -Infinity y NaN,
                # y el resultado no finitO se comprueba al final. En Python
                # son excepciones: se convierten para que los dos
                # servidores digan lo mismo.
                raise ValueError("El resultado no es un numero finito") from None
        raise ValueError(f'No se conoce "{nombre}"')

    def dividir(a, b):
        # En JavaScript, dividir por cero da "Infinity" (y el resultado
        # finitO se comprueba al final). En Python es una excepcion: se
        # convierte para que los dos servidores digan lo mismo.
        if b == 0:
            raise ValueError("El resultado no es un numero finito")
        return a / b

    def modulo(a, b):
        # El "%" de JavaScript es una division TRUNCADA: el signo es el del
        # dividendo ("-5 % 3" da -2). El "%" de Python es una division
        # redondeada hacia abajo: "-5 % 3" da 1. Con "math.fmod" los dos
        # servidores dan lo mismo.
        if b == 0:
            raise ValueError("El resultado no es un numero finito")
        return math.fmod(a, b)

    resultado = Expresion()
    if indice < len(fuente):
        raise ValueError(f'Sobra texto: "{fuente[indice:]}"')
    # Una potencia con base negativa y exponente decimal sale COMPLEJA en
    # Python (en JavaScript sale "NaN"): se comprueba antes del "isfinite".
    if isinstance(resultado, complex) or not math.isfinite(resultado):
        raise ValueError("El resultado no es un numero finito")
    # El mismo redondeo que el cliente (0.1+0.2 no sale como 0.30000000000000004).
    return math.floor(resultado * 1e10 + 0.5) / 1e10


def hora_actual() -> dict:
    """La fecha y la hora de ahora (en ISO, en local y la zona)."""
    ahora = datetime.datetime.now(datetime.timezone.utc)
    local = datetime.datetime.now().astimezone()
    dias = ["lunes", "martes", "miercoles", "jueves", "viernes", "sabado", "domingo"]
    desfase = local.utcoffset() or datetime.timedelta(0)
    minutos = int(desfase.total_seconds() // 60)
    signo = "+" if minutos >= 0 else "-"
    zona = f"UTC{signo}{abs(minutos) // 60:02d}:{abs(minutos) % 60:02d}"
    return {
        "iso": ahora.strftime("%Y-%m-%dT%H:%M:%S.") + f"{ahora.microsecond // 1000:03d}Z",
        "local": local.strftime("%d/%m/%Y %H:%M:%S"),
        "zona": zona,
        "dia_semana": dias[local.weekday()],
    }


def listar_modelos_ollama() -> list:
    """Los modelos de Ollama (lista vacia si no responde: no es un error)."""
    texto, error = descargar(
        URL_OLLAMA.rstrip("/") + "/api/tags", {}, MAXIMO_BYTES_WEB, TIEMPO_LIMITE_OLLAMA
    )
    if texto is None:
        return []
    try:
        datos = json.loads(texto)
    except ValueError:
        return []
    modelos = []
    for modelo in (datos.get("models") if isinstance(datos, dict) else None) or []:
        if not isinstance(modelo, dict):
            continue
        capacidades = modelo.get("capabilities")
        if not isinstance(capacidades, list):
            capacidades = []
        modelos.append(
            {
                "nombre": str(modelo.get("name") or modelo.get("model") or ""),
                "tamano": modelo.get("size") if isinstance(modelo.get("size"), int) else None,
                "capacidades": [str(capacidad) for capacidad in capacidades],
            }
        )
    return modelos


# ------------------------------------------------------------------
# NUESTRO servidor MCP (JSON-RPC 2.0)
# ------------------------------------------------------------------
#
# Las herramientas que el servidor SÍ puede hacer sin el navegador.
# Los argumentos van en "snake_case" y los esquemas son JSON Schema
# ("type"/"properties"/"required"), como espera cualquier cliente MCP.

HERRAMIENTAS_MCP = [
    {
        "name": "hora_actual",
        "description": (
            "Devuelve la fecha y la hora de ahora: en ISO 8601 (UTC) y en hora "
            "local, con la zona horaria. Usa esta herramienta cuando la "
            "pregunta dependa del momento actual (hoy, ahora, esta semana). "
            "NO calcules la fecha de memoria: no sabes la de hoy."
        ),
        "inputSchema": {"type": "object", "properties": {}, "required": []},
    },
    {
        "name": "calcular",
        "description": (
            "Calcula una expresion matematica y devuelve el resultado. Admite "
            "+ - * / % ^ y parentesis, y las funciones sqrt, abs, round, floor, "
            "ceil, min, max, pow, log, log10, ln, exp, sin, cos y tan."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "expresion": {
                    "type": "string",
                    "description": "La expresion a calcular (numeros, operadores y parentesis).",
                }
            },
            "required": ["expresion"],
        },
    },
    {
        "name": "listar_modelos",
        "description": (
            "Devuelve la lista de modelos disponibles en el servidor de Ollama, "
            "con su tamano y sus capacidades declaradas."
        ),
        "inputSchema": {"type": "object", "properties": {}, "required": []},
    },
    {
        "name": "listar_archivos",
        "description": (
            "Lista los ficheros y las carpetas de una carpeta del espacio de "
            "trabajo del usuario. Usa esta herramienta antes de leer o buscar: "
            "te dice como se llaman los ficheros y cuanto miden."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "ruta": {
                    "type": "string",
                    "description": "La carpeta que hay que listar (vacia = la raiz).",
                },
                "max_entradas": {
                    "type": "number",
                    "description": "Cuantas entradas devolver como maximo (por defecto 200).",
                },
            },
            "required": [],
        },
    },
    {
        "name": "leer_archivo",
        "description": (
            "Lee un fichero de texto del espacio de trabajo del usuario y "
            "devuelve su contenido. Si el fichero es binario, no se puede leer."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "ruta": {
                    "type": "string",
                    "description": "El fichero que hay que leer.",
                },
                "desde": {
                    "type": "number",
                    "description": "Desde que byte empezar (por defecto 0).",
                },
                "max_bytes": {
                    "type": "number",
                    "description": "Cuantos bytes leer como maximo (por defecto 200000).",
                },
            },
            "required": ["ruta"],
        },
    },
    {
        "name": "escribir_archivo",
        "description": (
            "Escribe un fichero de texto en el espacio de trabajo del usuario "
            "(crea las carpetas que falten). Sirve para guardar resultados, "
            "notas o codigo que el usuario le ha pedido."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "ruta": {
                    "type": "string",
                    "description": "El fichero que hay que escribir.",
                },
                "contenido": {
                    "type": "string",
                    "description": "El texto que hay que escribir.",
                },
            },
            "required": ["ruta", "contenido"],
        },
    },
    {
        "name": "buscar_en_archivos",
        "description": (
            "Busca un texto en los ficheros del espacio de trabajo del usuario "
            "y devuelve las coincidencias con su fichero y su numero de linea."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "consulta": {
                    "type": "string",
                    "description": "El texto que hay que buscar.",
                },
                "ruta": {
                    "type": "string",
                    "description": "Donde buscar (vacia = la raiz).",
                },
                "max_resultados": {
                    "type": "number",
                    "description": "Cuantas coincidencias devolver como maximo (por defecto 50).",
                },
            },
            "required": ["consulta"],
        },
    },
    {
        "name": "buscar_en_chats",
        "description": (
            "Busca un texto en los chats guardados del usuario y devuelve los "
            "chats donde aparece (con un fragmento de la coincidencia)."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "consulta": {
                    "type": "string",
                    "description": "El texto que hay que buscar.",
                },
                "max_resultados": {
                    "type": "number",
                    "description": "Cuantos chats devolver como maximo (por defecto 50).",
                },
            },
            "required": ["consulta"],
        },
    },
    {
        "name": "leer_chat",
        "description": (
            "Devuelve un chat guardado del usuario con su titulo, su modelo y "
            "sus mensajes (con su papel: user o assistant)."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "chat_id": {
                    "type": "string",
                    "description": "El identificador del chat (lo da listar_chats).",
                }
            },
            "required": ["chat_id"],
        },
    },
    {
        "name": "listar_chats",
        "description": (
            "Devuelve la lista de los chats guardados del usuario (identificador, "
            "titulo, modelo y numero de mensajes)."
        ),
        "inputSchema": {"type": "object", "properties": {}, "required": []},
    },
    {
        "name": "buscar_web",
        "description": (
            "Busca en internet y devuelve los resultados (titulo, direccion y un "
            "resumen). Usa esta herramienta para informacion que no esta en el "
            "conocimiento del modelo."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "consulta": {
                    "type": "string",
                    "description": "Lo que hay que buscar.",
                },
                "max_resultados": {
                    "type": "number",
                    "description": "Cuantos resultados devolver como maximo (por defecto 5).",
                },
            },
            "required": ["consulta"],
        },
    },
    {
        "name": "extraer_web",
        "description": (
            "Descarga una pagina y devuelve su texto plano (sin etiquetas ni "
            "codigo). Usa esta herramienta despues de buscar_web para leer la "
            "pagina entera."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "url": {
                    "type": "string",
                    "description": "La direccion de la pagina (http o https).",
                }
            },
            "required": ["url"],
        },
    },
]


def version_del_repo() -> str:
    """La version del repositorio (el fichero VERSION)."""
    candidatos = [
        os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "VERSION"),
        os.path.join(ROOT, "VERSION"),
        os.path.join(os.getcwd(), "VERSION"),
    ]
    for candidato in candidatos:
        try:
            with open(candidato, encoding="utf-8") as fh:
                texto = fh.read().strip()
        except OSError:
            continue
        if texto:
            return texto
    return "0.0.0"


def sin_ok(respuesta: dict) -> dict:
    """La respuesta sin la envoltura "ok" (para el texto de MCP)."""
    return {clave: valor for clave, valor in respuesta.items() if clave != "ok"}


def ejecutar_herramienta_mcp(nombre: str, argumentos: dict) -> tuple:
    """Ejecuta UNA herramienta. Devuelve (texto, error).

    El texto es SIEMPRE una cadena (nunca un objeto): es lo que espera
    un cliente MCP.
    """
    if nombre == "hora_actual":
        return json_texto(hora_actual()), None
    if nombre == "calcular":
        try:
            valor = calcular(argumentos.get("expresion"))
        except ValueError as exc:
            return None, str(exc)
        except Exception:  # noqa: BLE001 - un error raro no puede tumbar el MCP
            return None, "expresion invalida"
        return formato_numero(valor), None
    if nombre == "listar_modelos":
        return json_texto(listar_modelos_ollama()), None
    if nombre == "listar_archivos":
        respuesta = accion_listar(argumentos)
        if not respuesta.get("ok"):
            return None, respuesta.get("error", "error")
        return json_texto(sin_ok(respuesta)), None
    if nombre == "leer_archivo":
        respuesta = accion_leer(argumentos)
        if not respuesta.get("ok"):
            return None, respuesta.get("error", "error")
        return json_texto(sin_ok(respuesta)), None
    if nombre == "escribir_archivo":
        # Por MCP NO hace falta el permiso: el usuario ha pedido al
        # servidor MCP esta herramienta explicitamente (es su maquina).
        respuesta = accion_escribir({**argumentos, "permitido": True})
        if not respuesta.get("ok"):
            return None, respuesta.get("error", "error")
        return json_texto(sin_ok(respuesta)), None
    if nombre == "buscar_en_archivos":
        respuesta = accion_buscar(argumentos)
        if not respuesta.get("ok"):
            return None, respuesta.get("error", "error")
        return json_texto(sin_ok(respuesta)), None
    if nombre == "buscar_en_chats":
        consulta = str(argumentos.get("consulta") or "").strip()
        if not consulta:
            return None, "consulta vacia"
        maximo = entero(argumentos.get("max_resultados"), 50, 1, MAXIMO_RESULTADOS)
        return json_texto(buscar_en_chats(consulta, maximo)), None
    if nombre == "leer_chat":
        chat = chat_completo(argumentos.get("chat_id"))
        if chat is None:
            return None, "chat no encontrado"
        return json_texto(chat), None
    if nombre == "listar_chats":
        return json_texto(resumen_de_chats()), None
    if nombre == "buscar_web":
        respuesta = accion_web_buscar(argumentos)
        if not respuesta.get("ok"):
            return None, respuesta.get("error", "error")
        return json_texto(sin_ok(respuesta)), None
    if nombre == "extraer_web":
        respuesta = accion_web_extraer(argumentos)
        if not respuesta.get("ok"):
            return None, respuesta.get("error", "error")
        return json_texto(sin_ok(respuesta)), None
    return None, f"herramienta no encontrada: {nombre}"


def responder_mcp(cuerpo: dict):
    """Atiende una llamada JSON-RPC 2.0. Devuelve la respuesta (o None).

    None significa "es una notificacion": las notificaciones no se
    contestan (asi lo dice el JSON-RPC 2.0).
    """
    identificador = cuerpo.get("id")
    metodo = str(cuerpo.get("method") or "")

    def error(codigo, mensaje):
        return {"jsonrpc": "2.0", "id": identificador, "error": {"code": codigo, "message": mensaje}}

    # Sin "id" es una NOTIFICACION: el JSON-RPC 2.0 dice que no se contesta
    # nada. Se comprueba antes de todo para que los dos servidores hagan lo
    # mismo con "notifications/initialized" y con cualquier otra.
    if "id" not in cuerpo:
        return None

    if metodo == "initialize":
        return {
            "jsonrpc": "2.0",
            "id": identificador,
            "result": {
                "protocolVersion": VERSION_PROTOCOLO_MCP,
                "capabilities": {"tools": {}},
                "serverInfo": {"name": NOMBRE_SERVIDOR_MCP, "version": version_del_repo()},
            },
        }
    if metodo == "tools/list":
        return {"jsonrpc": "2.0", "id": identificador, "result": {"tools": HERRAMIENTAS_MCP}}
    if metodo == "tools/call":
        parametros = cuerpo.get("params")
        if not isinstance(parametros, dict):
            parametros = {}
        nombre = str(parametros.get("name") or "")
        argumentos = parametros.get("arguments")
        if not isinstance(argumentos, dict):
            argumentos = {}
        texto, fallo = ejecutar_herramienta_mcp(nombre, argumentos)
        if fallo is not None:
            return error(-32601, fallo)
        return {
            "jsonrpc": "2.0",
            "id": identificador,
            "result": {"content": [{"type": "text", "text": texto}], "isError": False},
        }
    if metodo == "ping":
        return {"jsonrpc": "2.0", "id": identificador, "result": {}}
    return error(-32601, f"metodo no soportado: {metodo}")


# ------------------------------------------------------------------
# El CLIENTE MCP (el proxy hacia los servidores MCP de otras apps)
# ------------------------------------------------------------------


def accion_mcp_proxy(cuerpo: dict) -> dict:
    """Reenvia una llamada JSON-RPC a un servidor MCP configurado.

    ¿Por que la lista de servidores viene en el cuerpo?
    # Porque el navegador es quien tiene la lista (el usuario la configuro
    # en los ajustes). El servidor NO busca la URL por su cuenta: si la URL
    # no esta en la lista, no se llama. Si se buscara, cualquier pagina
    # "cross-site" podria usar este servidor para mirar paginas internas
    # de la red del usuario (SSRF).
    """
    servidores = cuerpo.get("servidores")
    if not isinstance(servidores, list):
        servidores = []
    pedido = str(cuerpo.get("servidor") or "")
    elegido = None
    for servidor in servidores:
        if not isinstance(servidor, dict):
            continue
        if pedido and (pedido == str(servidor.get("nombre") or "") or pedido == str(servidor.get("url") or "")):
            elegido = servidor
            break
    if elegido is None:
        return {"ok": False, "error": "servidor MCP no configurado"}
    url = str(elegido.get("url") or "").strip()
    if not url.startswith(("http://", "https://")):
        return {"ok": False, "error": "url invalida"}

    cabeceras = {"Content-Type": "application/json", "Accept": "application/json"}
    extra = elegido.get("cabeceras")
    if isinstance(extra, dict):
        for clave, valor in extra.items():
            if isinstance(clave, str) and isinstance(valor, (str, int, float)):
                cabeceras[clave] = str(valor)

    peticion = {
        "jsonrpc": "2.0",
        "id": cuerpo.get("id") if cuerpo.get("id") is not None else 1,
        "method": str(cuerpo.get("method") or ""),
    }
    if isinstance(cuerpo.get("params"), dict):
        peticion["params"] = cuerpo["params"]

    cuerpo_json = json.dumps(peticion, ensure_ascii=False).encode("utf-8")
    texto, error = descargar(
        url,
        cabeceras,
        MAXIMO_BYTES_PROXY,
        TIEMPO_LIMITE_MCP,
        permitir_redirecciones=False,
        metodo="POST",
        cuerpo=cuerpo_json,
        error_descarga="no se pudo contactar con el servidor MCP",
    )
    if texto is None:
        return {"ok": False, "error": error}
    try:
        respuesta = json.loads(texto)
    except ValueError:
        return {"ok": False, "error": "respuesta invalida del servidor MCP"}
    # La respuesta se devuelve TAL CUAL (es la respuesta JSON-RPC del otro
    # servidor), como con "/api/mcp". Solo los fallos LOCALES (el servidor no
    # esta configurado, la URL no vale, no se pudo contactar) usan la
    # envoltura {"ok":false,"error":"..."}.
    return respuesta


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
        if ruta == RUTA_API:
            self._post_chats()
            return
        if ruta in RUTAS_HERRAMIENTAS:
            self._post_herramientas(ruta)
            return
        self._json(405, '{"error":"metodo no permitido"}')

    def _post_chats(self):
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

    def _post_herramientas(self, ruta):
        # OWASP A01 (CSRF): las herramientas dan acceso a los ficheros y a
        # los chats del usuario, asi que tienen la MISMA proteccion que la
        # API de los chats (misma funcion, mismo mensaje de error).
        if not origen_permitido(self.headers, HOST):
            print(
                f"[Herramientas] peticion rechazada desde el origen {self.headers.get('Origin')}",
                file=sys.stderr,
            )
            self._json(403, '{"error":"origen no permitido"}')
            return
        limite = (
            LIMITE_CUERPO_ARCHIVOS
            if ruta == RUTA_ARCHIVOS
            else LIMITE_CUERPO_HERRAMIENTAS
        )
        try:
            largo = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            largo = 0
        if largo > limite:
            self._json(413, '{"error":"demasiado grande"}')
            return
        crudo = self.rfile.read(largo) if largo > 0 else b""
        try:
            datos = json.loads(crudo.decode("utf-8"))
        except (ValueError, UnicodeDecodeError):
            self._json(400, '{"error":"json invalido"}')
            return
        if not isinstance(datos, dict):
            self._json(400, '{"error":"json invalido"}')
            return

        if ruta == RUTA_ARCHIVOS:
            respuesta = accion_archivos(datos)
        elif ruta == RUTA_WEB:
            respuesta = accion_web(datos)
        elif ruta == RUTA_MCP:
            respuesta = responder_mcp(datos)
        else:
            respuesta = accion_mcp_proxy(datos)

        if respuesta is None:
            # Es una notificacion del JSON-RPC: no se contesta nada.
            self.send_response(202)
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        self._json(200, json_texto(respuesta), self._cabeceras_cors())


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

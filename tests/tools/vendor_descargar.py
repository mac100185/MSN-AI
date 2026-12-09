#!/usr/bin/env python3
"""
Descarga (o actualiza) los ficheros de la carpeta "vendor/" del proyecto.

Por que (E58): la appdependsia del CDN para TODO lo que hace falta para
pintar una respuesta: el resaltado (highlight.js), el renderizador de
markdown (marked), el saneador (DOMPurify), la lectura de PDF (pdf.js), el
OCR (tesseract) y el parser de sintaxis (tree-sitter). Sin internet, la
app se queda a medias: el markdown no se formatea, el codigo no se
resalta y no se puede comprobar si el codigo que entrega el modelo esta
roto.

Estos ficheros van DENTRO del proyecto, con la version fijada, para que
la app funcione en un PC sin conexion (el caso de uso del usuario: solo
LLMs locales en una maquina sin internet).

El CDN se queda como RESPALDO: si falta un fichero en "vendor/", la app lo
pide al CDN (asi una instalacion vieja, o una carpeta vendor/ incompleta,
sigue funcionando con internet).

Uso:
    python3 tests/tools/vendor_descargar.py            # descarga lo que falte
    python3 tests/tools/vendor_descargar.py --verificar # solo comprueba
    python3 tests/tools/vendor_descargar.py --forzar    # lo vuelve a bajar todo

Los ficheros se comprueban por tamano (el servidor responde 404 con un
texto de 50 bytes, no con el fichero: asi se detecta).
"""

import hashlib
import json
import os
import sys
import urllib.error
import urllib.request

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
VENDOR = os.path.join(ROOT, "vendor")

# El CDN. Todas las versiones van fijadas: un "latest" cambiaria el
# comportamiento de la app sin que nadie se entere.
CDN = "https://cdn.jsdelivr.net/npm"

# --- Lo que se descarga -------------------------------------------------
# (ruta dentro de vendor/, URL, tamano minimo en bytes)
FICHEROS = [
    # Markdown y saneado (sin esto, la respuesta del modelo no se formatea).
    ("marked/marked.min.js", f"{CDN}/marked@12.0.2/marked.min.js", 20000),
    ("dompurify/purify.min.js", f"{CDN}/dompurify@3.0.5/dist/purify.min.js", 10000),
    # Resaltado de codigo.
    (
        "highlightjs/highlight.min.js",
        f"{CDN}/@highlightjs/cdn-assets@11.10.0/highlight.min.js",
        100000,
    ),
    (
        "highlightjs/github.min.css",
        f"{CDN}/@highlightjs/cdn-assets@11.10.0/styles/github.min.css",
        800,
    ),
    # Lectura de PDF (el worker va aparte: es el que hace el trabajo).
    ("pdfjs/pdf.min.js", f"{CDN}/pdfjs-dist@3.11.174/build/pdf.min.js", 250000),
    ("pdfjs/pdf.worker.min.js", f"{CDN}/pdfjs-dist@3.11.174/build/pdf.worker.min.js", 900000),
    # OCR: el nucleo (4,7 MB) y el idioma (inglés).
    ("tesseract/tesseract.min.js", f"{CDN}/tesseract.js@5.0.4/dist/tesseract.min.js", 50000),
    ("tesseract/worker.min.js", f"{CDN}/tesseract.js@5.0.4/dist/worker.min.js", 100000),
    (
        "tesseract/tesseract-core.wasm.js",
        f"{CDN}/tesseract.js-core@5.0.0/tesseract-core.wasm.js",
        4000000,
    ),
    (
        "tesseract/lang/eng.traineddata.gz",
        f"{CDN}/@tesseract.js-data/eng@1.0.0/4.0.0_best_int/eng.traineddata.gz",
        2000000,
    ),
    (
        "tesseract/lang/spa.traineddata.gz",
        f"{CDN}/@tesseract.js-data/spa@1.0.0/4.0.0_best_int/spa.traineddata.gz",
        2000000,
    ),
    # Parser de sintaxis (tree-sitter, el motor de Zed).
    #
    # E58: el runtime 0.25.10 es el que carga LOS DOS sets de gramaticas
    # (el de VS Code, con "dylink.0", y el de tree-sitter-wasms, con el
    # "dylink" antiguo). Verificado en el navegador el 03/12/2026.
    ("tree-sitter/tree-sitter.js", f"{CDN}/web-tree-sitter@0.25.10/tree-sitter.js", 100000),
    ("tree-sitter/tree-sitter.wasm", f"{CDN}/web-tree-sitter@0.25.10/tree-sitter.wasm", 150000),
]

# Las gramaticas de tree-sitter (set de VS Code: formato "dylink.0").
GRAMATICAS = [
    "bash",
    "c-sharp",
    "cpp",
    "css",
    "go",
    "ini",
    "java",
    "javascript",
    "php",
    "powershell",
    "python",
    "regex",
    "ruby",
    "rust",
    "tsx",
    "typescript",
]
URL_GRAMATICAS = f"{CDN}/@vscode/tree-sitter-wasm@0.3.1/wasm"

# Las que solo estan en el set de tree-sitter-wasms (formato "dylink"
# antiguo). Anaden json, toml, lua, c, vue y los demas.
GRAMATICAS_WASMS = [
    "c",
    "dart",
    "elisp",
    "elixir",
    "embedded_template",
    "html",
    "json",
    "kotlin",
    "lua",
    "rescript",
    "scala",
    "solidity",
    "swift",
    "systemrdl",
    "tlaplus",
    "toml",
    "vue",
    "zig",
]
URL_GRAMATICAS_WASMS = f"{CDN}/tree-sitter-wasms@0.1.13/out"

# Los lenguajes de highlight.js. La lista es la del paquete de CDN (todos
# los que existen): el resaltado tiene que funcionar sin internet para
# cualquier lenguaje que escriba el modelo.
URL_LENGUAJES_HLJS = f"{CDN}/@highlightjs/cdn-assets@11.10.0/languages"


def descarga(url: str, destino: str, minimo: int = 0) -> bool:
    """Descarga una URL a un fichero. True si ha ido bien."""
    req = urllib.request.Request(url, headers={"User-Agent": "msn-ai-vendor"})
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            datos = r.read()
    except urllib.error.URLError as e:
        print(f"  ❌ {url}: {e}")
        return False
    if len(datos) < minimo:
        print(f"  ❌ {url}: solo {len(datos)} bytes (se esperaban {minimo}+)")
        return False
    os.makedirs(os.path.dirname(destino), exist_ok=True)
    with open(destino, "wb") as f:
        f.write(datos)
    return True


def sha256(ruta: str) -> str:
    h = hashlib.sha256()
    with open(ruta, "rb") as f:
        for bloque in iter(lambda: f.read(1 << 20), b""):
            h.update(bloque)
    return h.hexdigest()


def lista_lenguajes_hljs() -> list:
    """Los lenguajes que hay en el paquete de CDN de highlight.js."""
    url = "https://data.jsdelivr.com/v1/packages/npm/@highlightjs/cdn-assets@11.10.0?structure=flat"
    req = urllib.request.Request(url, headers={"User-Agent": "msn-ai-vendor"})
    with urllib.request.urlopen(req, timeout=60) as r:
        datos = json.load(r)
    salida = []
    for f in datos.get("files", []):
        nombre = f.get("name", "")
        if nombre.startswith("/languages/") and nombre.endswith(".min.js"):
            salida.append(os.path.basename(nombre))
    return sorted(salida)


def main() -> int:
    forzar = "--forzar" in sys.argv
    solo_verificar = "--verificar" in sys.argv

    print("=" * 72)
    print("VENDOR: los ficheros que hacen funcionar la app SIN internet")
    print("=" * 72)

    tareas = list(FICHEROS)
    for g in GRAMATICAS:
        tareas.append(
            (
                f"tree-sitter/gramaticas/tree-sitter-{g}.wasm",
                f"{URL_GRAMATICAS}/tree-sitter-{g}.wasm",
                2000,
            )
        )
    for g in GRAMATICAS_WASMS:
        tareas.append(
            (
                f"tree-sitter/gramaticas/tree-sitter-{g}.wasm",
                f"{URL_GRAMATICAS_WASMS}/tree-sitter-{g}.wasm",
                2000,
            )
        )

    # Los lenguajes de highlight.js se listan en el paquete (190 ficheros).
    try:
        lenguajes = lista_lenguajes_hljs()
    except Exception as e:  # noqa: BLE001 - sin red no se puede listar
        print(f"  ⚠️  No se pudo listar los lenguajes de highlight.js: {e}")
        lenguajes = []
    for nombre in lenguajes:
        tareas.append(
            (
                f"highlightjs/languages/{nombre}",
                f"{URL_LENGUAJES_HLJS}/{nombre}",
                150,
            )
        )

    descargados = 0
    ya_estan = 0
    fallidos = []
    for relativa, url, minimo in tareas:
        destino = os.path.join(VENDOR, relativa)
        existe = os.path.exists(destino)
        if existe and not forzar:
            tam = os.path.getsize(destino)
            if tam >= minimo:
                ya_estan += 1
                continue
        if solo_verificar:
            fallidos.append(f"{relativa} (falta o esta incompleto)")
            print(f"  ❌ {relativa}")
            continue
        if descarga(url, destino, minimo):
            descargados += 1
            tam = os.path.getsize(destino)
            print(f"  ✅ {relativa} ({tam // 1024} KB)")
        else:
            fallidos.append(relativa)
            print(f"  ❌ {relativa}")

    # El manifiesto: que ficheros hay y con que hash. Sirve para detectar
    # que alguien ha cambiado un fichero (y para re-descargar solo lo que
    # falta tras una actualizacion).
    #
    # E72: ademas de lo que se descarga de aqui, se apuntan los ficheros
    # que traen OTRAS herramientas del proyecto (las consultas de tree-sitter
    # y el modulo de shiki): tambien son "vendor/" y la app los pide con
    # `rutaVendor`, que usa este manifiesto para saber si estan en local.
    manifiesto = {
        "ficheros": {},
        "lenguajes_highlightjs": len(lenguajes),
        "gramaticas_tree_sitter": GRAMATICAS + GRAMATICAS_WASMS,
    }
    for relativa, _url, _minimo in tareas:
        destino = os.path.join(VENDOR, relativa)
        if os.path.exists(destino):
            manifiesto["ficheros"][relativa] = sha256(destino)

    # Las consultas de resaltado de tree-sitter (las baja vendor_queries.py).
    carpeta_queries = os.path.join(VENDOR, "tree-sitter", "queries")
    if os.path.isdir(carpeta_queries):
        for nombre in sorted(os.listdir(carpeta_queries)):
            if not nombre.endswith(".scm"):
                continue
            relativa = f"tree-sitter/queries/{nombre}"
            manifiesto["ficheros"][relativa] = sha256(
                os.path.join(carpeta_queries, nombre)
            )
        manifiesto["consultas_tree_sitter"] = sum(
            1 for k in manifiesto["ficheros"] if k.startswith("tree-sitter/queries/")
        )

    # Shiki (el resaltador de TextMate; lo baja vendor_shiki.py).
    carpeta_shiki = os.path.join(VENDOR, "shiki")
    if os.path.isdir(carpeta_shiki):
        for raiz, _dirs, ficheros in os.walk(carpeta_shiki):
            for nombre in sorted(ficheros):
                if not (
                    nombre.endswith(".mjs")
                    or nombre.endswith(".js")
                    or nombre.endswith(".json")
                ):
                    continue
                completa = os.path.join(raiz, nombre)
                relativa = os.path.relpath(completa, VENDOR).replace(os.sep, "/")
                manifiesto["ficheros"][relativa] = sha256(completa)

    if not solo_verificar:
        ruta = os.path.join(VENDOR, "manifiesto.json")
        with open(ruta, "w", encoding="utf-8") as f:
            json.dump(manifiesto, f, ensure_ascii=False, indent=2, sort_keys=True)
            f.write("\n")
        print(f"\n  📋 Manifiesto escrito: {len(manifiesto['ficheros'])} ficheros")

    total = sum(
        os.path.getsize(os.path.join(VENDOR, r))
        for r in manifiesto["ficheros"]
        if os.path.exists(os.path.join(VENDOR, r))
    )
    print(f"\n  {descargados} descargados, {ya_estan} ya estaban, {len(fallidos)} fallidos")
    print(f"  Tamaño total de vendor/: {total // (1024 * 1024)} MB")
    if fallidos:
        print("  ⚠️  Ficheros que faltan (la app los pediria al CDN):")
        for f in fallidos[:20]:
            print(f"      {f}")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())

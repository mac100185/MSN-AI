#!/usr/bin/env python3
"""
Simula el emparejamiento de patrones del .dockerignore (moby/patternmatcher).

Para que sirve: el daemon de Docker no esta corriendo en esta maquina, asi
que no se puede hacer un `docker build` de prueba. Esta simulacion
implementa las reglas de Docker (mismo criterio que el de git: el ultimo
patron que coincide gana; un patron sin "/" casa con el nombre del
fichero en cualquier carpeta; "**" casa con varios segmentos) y comprueba
que los ficheros CRITICOS del proyecto (los de la carpeta vendor/, que son
los que hacen que la app funcione sin internet) NO se quedan fuera de la
imagen.

Uso: python3 tests/tools/verificar_dockerignore.py
"""

import os
import re
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))


def compiles(patron: str, ruta: str) -> bool:
    """¿El patron casa con la ruta? (mismo criterio que Docker)"""
    if "/" not in patron:
        # Sin barra: casa con el nombre del fichero en cualquier carpeta.
        return re.fullmatch(patron.replace("*", "[^/]*"), ruta.split("/")[-1]) is not None
    # Con barras: "**" = varios segmentos, "*" = uno.
    p = patron.replace("**/", "\x00")
    p = p.replace("**", ".*")
    p = p.replace("*", "[^/]*")
    p = p.replace("\x00", "(?:.*/)?")
    return re.fullmatch(p, ruta) is not None


def ignorado(ruta: str, patrones) -> bool:
    """El ultimo patron que coincide decide (como en Docker y en git)."""
    excluido = False
    for patron in patrones:
        if not patron or patron.startswith("#"):
            continue
        negado = patron.startswith("!")
        if negado:
            patron = patron[1:]
        if patron.endswith("/"):
            # Patron de DIRECTORIO: excluye todo lo que hay dentro.
            partes = ruta.split("/")
            for i in range(1, len(partes)):
                if compiles(patron[:-1], "/".join(partes[:i])):
                    excluido = not negado
                    break
            continue
        if compiles(patron, ruta):
            excluido = not negado
    return excluido


def main() -> int:
    ruta_dockerignore = os.path.join(ROOT, ".dockerignore")
    with open(ruta_dockerignore, encoding="utf-8") as f:
        patrones = [line.strip() for line in f]

    # Los ficheros que TIENEN que estar en la imagen.
    criticos = [
        "vendor/manifiesto.json",
        "vendor/marked/marked.min.js",
        "vendor/dompurify/purify.min.js",
        "vendor/highlightjs/highlight.min.js",
        "vendor/highlightjs/github.min.css",
        "vendor/highlightjs/languages/python.min.js",
        "vendor/tree-sitter/tree-sitter.js",
        "vendor/tree-sitter/tree-sitter.wasm",
        "vendor/tree-sitter/gramaticas/tree-sitter-javascript.wasm",
        "vendor/pdfjs/pdf.min.js",
        "vendor/pdfjs/pdf.worker.min.js",
        "vendor/tesseract/tesseract.min.js",
        "vendor/tesseract/worker.min.js",
        "vendor/tesseract/tesseract-core.wasm.js",
        # Los datos del idioma del OCR: son .gz (el .dockerignore los
        # excluia y el OCR se rompia en la imagen).
        "vendor/tesseract/lang/eng.traineddata.gz",
        "vendor/tesseract/lang/spa.traineddata.gz",
        # Y la app en si.
        "msn-ai.html",
        "msn-ai.js",
        "styles.css",
        "lang/es.json",
        "assets/general/logo.png",
        "tools/server.mjs",
        "tools/server.py",
    ]

    # Y los que NO tienen que estar.
    excluidos = [
        "node_modules/lo-que-sea/index.js",
        "tmp_msn/logs.txt",
        "tmp_msn/bases/ollama/app/ui/app/x.jsx",
        ".git/config",
        ".env",
        "diagnostics_2026/x.log",
    ]

    fallos = 0
    print("=== Lo que TIENE que estar en la imagen ===")
    for ruta in criticos:
        fuera = ignorado(ruta, patrones)
        estado = "❌ SE QUEDA FUERA" if fuera else "✅ dentro"
        if fuera:
            fallos += 1
        print(f"  {estado}  {ruta}")

    print("\n=== Lo que NO tiene que estar ===")
    for ruta in excluidos:
        fuera = ignorado(ruta, patrones)
        estado = "❌ ENTRA" if not fuera else "✅ fuera"
        if not fuera:
            fallos += 1
        print(f"  {estado}  {ruta}")

    # Ademas: los ficheros tienen que existir de verdad en el proyecto.
    print("\n=== Los ficheros criticos existen en el proyecto ===")
    for ruta in criticos:
        completo = os.path.join(ROOT, ruta)
        if not os.path.exists(completo):
            print(f"  ❌ NO EXISTE  {ruta}")
            fallos += 1
    if not fallos:
        print("  ✅ todos existen")

    # Y un aviso: la carpeta "tests/" entra en la imagen (el .dockerignore
    # acaba con "!*.sh", que re-include los scripts de prueba). No es un
    # problema (el servidor no los sirve: estan fuera de la lista blanca),
    # pero conviene saberlo.
    if ignorado("tests/run.sh", patrones):
        print(
            "\nℹ️  La carpeta tests/ entra en la imagen (3 MB): el .dockerignore "
            'acaba con\n    "!*.sh". No afecta a la app (el servidor no la '
            "sirve), pero se puede\n    excluir si se quiere una imagen mas "
            "ligera.",
        )

    print(f"\nRESULTADO: {'TODO EN VERDE' if not fallos else str(fallos) + ' fallos'}")
    return 1 if fallos else 0


if __name__ == "__main__":
    sys.exit(main())

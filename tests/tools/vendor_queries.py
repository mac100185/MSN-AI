#!/usr/bin/env python3
"""
Descarga las CONSULTAS de resaltado (queries .scm) de tree-sitter.

Por que (E71): el motor de tree-sitter (el mismo que usa el editor Zed) ya
esta versionado en vendor/tree-sitter/, con 34 gramaticas de PARSER. Pero
para RESALTAR el codigo (poner las palabras clave y los literales en
colores) hace falta ademas el fichero de consultas (`highlights.scm`), que
NO viene en los paquetes de npm: cada gramatica lo tiene en su propio
repositorio.

De donde salen:
  - Las consultas de nvim-treesitter: es el unico sitio con las 300+
    consultas de forma HOMOGENEA (las del editor Neovim, que usa el mismo
    motor). Se descargan de `queries/<lenguaje>/highlights.scm`.
  - Las gramaticas de tree-sitter del propio proyecto (las de VS Code): su
    `queries/highlights.scm` original. Se usan para los lenguajes que
    nvim-treesitter no tiene.

El resultado se guarda ya RESUELTO (con la herencia aplicada) en
`vendor/tree-sitter/queries/<lenguaje>.scm`, para que la app no tenga que
resolverla en el navegador.

La herencia (`; inherits: ecma,jsx`) es una directiva de Neovim que el
runtime del navegador NO entiende: se resuelve aqui, descargando tambien
las consultas de las que hereda y concatenandolas ANTES (una captura mas
especifica gana si se pone despues).

Uso:
    python3 tests/tools/vendor_queries.py            # descarga lo que falte
    python3 tests/tools/vendor_queries.py --verificar
    python3 tests/tools/vendor_queries.py --forzar
"""
import os
import re
import subprocess
import sys
import urllib.error
import urllib.request

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
DESTINO = os.path.join(ROOT, "vendor", "tree-sitter", "queries")

NVIM_RAW = "https://raw.githubusercontent.com/nvim-treesitter/nvim-treesitter/master/queries"
TS_RAW = "https://raw.githubusercontent.com/tree-sitter"

# Los lenguajes con gramatica de PARSER en vendor/tree-sitter/gramaticas/.
# El valor es el nombre de la consulta en nvim-treesitter (NO siempre coincide
# con el de la gramatica: `c-sharp` -> `c_sharp`, `elisp` -> `commonlisp`).
LENGUAJES = {
    "bash": "bash",
    "c": "c",
    "c-sharp": "c_sharp",
    "cpp": "cpp",
    "css": "css",
    "dart": "dart",
    "elixir": "elixir",
    "embedded_template": "embedded_template",
    "go": "go",
    "html": "html",
    "ini": "ini",
    "java": "java",
    "javascript": "javascript",
    "json": "json",
    "kotlin": "kotlin",
    "lua": "lua",
    "php": "php",
    "powershell": "powershell",
    "python": "python",
    "regex": "regex",
    "rescript": "rescript",
    "ruby": "ruby",
    "rust": "rust",
    "scala": "scala",
    "solidity": "solidity",
    "swift": "swift",
    "toml": "toml",
    "tsx": "tsx",
    "typescript": "typescript",
    "vue": "vue",
    "zig": "zig",
}

# Los que NO estan en nvim-treesitter se piden a su propio repositorio.
# El valor es (repo, rama, ruta dentro del repo).
ORIGEN_PROPIO = {
    "elisp": ("Wilfred/tree-sitter-elisp", "main", "queries/highlights.scm"),
}

# Los que NO tienen consulta en ninguna parte: se deja que la app los
# resalte con highlight.js (que tiene todos los lenguajes).
SIN_CONSULTA = ["systemrdl"]


def descarga(url: str) -> str | None:
    """Descarga una URL y devuelve el texto (None si falla)."""
    req = urllib.request.Request(url, headers={"User-Agent": "msn-ai-vendor"})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return r.read().decode("utf-8", "replace")
    except (urllib.error.URLError, OSError):
        return None


def consulta_nvim(nombre: str) -> str | None:
    """La consulta de nvim-treesitter de un lenguaje (con la herencia dada)."""
    return descarga(f"{NVIM_RAW}/{nombre}/highlights.scm")


def herederos_de(texto: str) -> list:
    """Los lenguajes de los que hereda una consulta (`; inherits: a,b`)."""
    m = re.search(r"^;\s*inherits:\s*(.+)$", texto, re.M)
    if not m:
        return []
    return [h.strip() for h in m.group(1).split(",") if h.strip()]


def resuelve_herencia(nombre: str, cache: dict, visitados=None) -> str:
    """
    Devuelve la consulta COMPLETA (con la herencia resuelta).

    El orden importa: las capturas mas especificas van DESPUES, para que
    ganen a las mas genericas (que es como lo hace Neovim).
    """
    if visitados is None:
        visitados = set()
    if nombre in cache:
        return cache[nombre]
    if nombre in visitados:
        # Herencia circular: se corta (no deberia pasar).
        return ""
    visitados.add(nombre)

    texto = consulta_nvim(nombre)
    if texto is None:
        cache[nombre] = ""
        return ""

    partes = []
    for h in herederos_de(texto):
        # La herencia se busca en nvim-treesitter; si no esta, se deja.
        heredero = resuelve_herencia(h, cache, visitados)
        if heredero:
            partes.append(heredero)
    # El propio fichero va al final (sus capturas son mas especificas).
    partes.append(re.sub(r"^;\s*inherits:.*$", "", texto, flags=re.M))

    cache[nombre] = "\n".join(partes)
    return cache[nombre]


def limpia(texto: str) -> str:
    """
    Quita las lineas sueltas que el runtime del navegador no entiende.

    - `; inherits:` ya esta resuelto (se quita la linea).
    - El resto lo quita `tests/tools/limpiar_consultas.mjs`, que traduce
      `#lua-match?` a `#match?` y quita las directivas no soportadas.

    Aqui solo se quitan las lineas sueltas (que no rompen el balance de
    parentesis); las directivas dentro de un patron las quita el podador.
    """
    out = []
    for linea in texto.split("\n"):
        s = linea.strip()
        if s.startswith("; inherits:"):
            continue
        out.append(linea)
    return "\n".join(out)


def main() -> int:
    forzar = "--forzar" in sys.argv
    solo_verificar = "--verificar" in sys.argv

    print("=" * 72)
    print("VENDOR: las consultas de resaltado de tree-sitter (E71)")
    print("=" * 72)

    os.makedirs(DESTINO, exist_ok=True)
    cache = {}
    descargados = 0
    ya_estaban = 0
    fallidos = []
    vacios = []

    for leng in sorted(LENGUAJES):
        destino = os.path.join(DESTINO, f"{leng}.scm")
        if os.path.exists(destino) and not forzar:
            ya_estaban += 1
            continue
        if leng in SIN_CONSULTA:
            # Sin consulta: no se descarga nada. La app usara highlight.js
            # para ese lenguaje (que es lo correcto: hay mas de 190).
            print(f"  ℹ️  {leng}: sin consulta de tree-sitter (usará highlight.js)")
            continue
        if leng in ORIGEN_PROPIO:
            repo, rama, ruta = ORIGEN_PROPIO[leng]
            texto = descarga(f"{TS_RAW}/{repo}/{rama}/{ruta}")
            if texto is None:
                texto = descarga(f"{TS_RAW}/{repo}/master/{ruta}")
        else:
            texto = resuelve_herencia(LENGUAJES[leng], cache)
        if not texto or not texto.strip():
            fallidos.append(f"{leng}.scm")
            print(f"  ❌ {leng}.scm (sin consulta)")
            continue
        texto = limpia(texto)
        # Se poda contra la gramatica REAL: se descartan los patrones que
        # no compilan (los nombres de nodo cambian entre versiones).
        destino_tmp = destino + ".tmp"
        with open(destino_tmp, "w", encoding="utf-8") as f:
            f.write(texto)
        podado = subprocess.run(
            [
                "node",
                os.path.join(ROOT, "tests", "tools", "limpiar_consultas.mjs"),
                leng,
                destino_tmp,
                destino,
            ],
            capture_output=True,
            text=True,
        )
        os.remove(destino_tmp)
        if podado.returncode != 0:
            fallidos.append(f"{leng}.scm")
            print(f"  ❌ {leng}.scm (no se pudo podar: {podado.stderr.strip()[:70]})")
            continue
        if podado.stderr.strip():
            print(f"     {podado.stderr.strip()}")
        descargados += 1
        tam = os.path.getsize(destino)
        print(f"  ✅ {leng}.scm ({tam // 1024} KB)")

    if solo_verificar:
        faltan = [
            f"{nombre}.scm"
            for nombre in sorted(LENGUAJES)
            if nombre not in SIN_CONSULTA
            and not os.path.exists(os.path.join(DESTINO, f"{nombre}.scm"))
        ]
        if faltan:
            print(f"  ❌ faltan {len(faltan)}: {', '.join(faltan[:10])}")
            return 1
        print(f"  ✅ las {len(LENGUAJES)} consultas estan")
        return 0

    # El manifiesto de las consultas: lo escribe tambien el generador
    # general ("vendor_descargar.py"), que es el que la app lee (para saber
    # que ficheros hay en "vendor/"). Aqui solo se deja constancia de los
    # hashes de las consultas, en el fichero general.
    print(f"\n  {descargados} descargados, {ya_estaban} ya estaban, {len(fallidos)} fallidos")
    print("  📋 Las consultas estan en vendor/tree-sitter/queries/")
    if fallidos:
        print("  ⚠️  Las que faltan (la app usara highlight.js para esos):")
        for f in fallidos:
            print(f"      {f}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

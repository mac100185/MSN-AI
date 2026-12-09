#!/usr/bin/env python3
"""
Vendoriza SHIKI (el resaltador de TextMate) para que la app funcione SIN
internet.

Por que (E72): tree-sitter da un resaltado EXACTO pero solo para 31
lenguajes (los que tienen gramatica). Shiki da un resaltado muy bueno para
~200 lenguajes (las gramaticas de TextMate, las mismas que usa VS Code). La
combinacion cubre todo: tree-sitter donde hay gramatica, shiki donde no la
hay, y highlight.js como ultimo recurso.

COMO SE HACE (sin npm y sin build):

  - Se descarga el PAQUETE COMPLETO de npm (el .tgz) y se extrae su carpeta
    "dist/". Asi no hay que resolver a mano los ficheros sueltos: el paquete
    ya viene con sus chunks internos ("shared/...").
  - Las VERSIONES se resuelven solas: se lee el "dependencies" del
    "package.json" de cada paquete y se baja la version que ese paquete
    pide. Asi no hay una lista de versiones que se quede vieja (y por tanto
    que deje de existir en el registro).
  - Se REESCRIBEN los especificadores "pelados" (`@shikijs/core`,
    `hast-util-to-html`...) a rutas RELATIVAS locales. Sin esto el navegador
    no podria resolverlos (no hay "import map" en la app, y anadirlo
    obligaria a cambiar el HTML).
  - Se repite para cada dependencia, en cascada.

  El motor de regex es el de JAVASCRIPT (`@shikijs/engine-javascript`), no
  el de Oniguruma: asi no hace falta el WASM de 456 KB ni descargarlo.

Uso:
    python3 tests/tools/vendor_shiki.py            # descarga lo que falte
    python3 tests/tools/vendor_shiki.py --verificar
    python3 tests/tools/vendor_shiki.py --forzar
"""
import hashlib
import io
import json
import os
import re
import sys
import tarfile
import urllib.error
import urllib.request

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
DESTINO = os.path.join(ROOT, "vendor", "shiki")
SUBCARPETA = "nodo"

# La cache de los paquetes descargados. NO va en "vendor/": esa carpeta la
# versiona la app (y el manifiesto tiene que listar EXACTAMENTE lo que hay
# dentro). La cache es temporal: va en "tmp_msn/" (que no se versiona).
CACHE = os.path.join(ROOT, "tmp_msn", "cache_shiki")

# La version de shiki (la raiz). Fijada, como las demas librerias.
VERSION_RAIZ = "1.29.2"

# Los paquetes de los que se extrae "dist/" (todo lo que llega por
# dependencias se trae tambien, pero sin su carpeta "dist/" de las
# gramaticas, que es enorme).
PAQUETES_RAIZ = ["shiki", "@shikijs/core", "@shikijs/vscode-textmate"]

# Paquetes que solo hacen falta para los TIPOS. Se vendorizan igualmente:
# el runtime los importa (el `import type` de TypeScript no se borra al
# compilar), asi que si no estan, el import falla en el navegador.
SOLO_TIPOS = {"@shikijs/types"}

# Los lenguajes que se vendorizan. Son los que de verdad escribe la gente.
#
# OJO: el identificador es el de shiki, que no siempre coincide con el
# habitual ("cs" y no "csharp", "ps1" y no "powershell", "py" y no
# "python"...). La app traduce con su propio diccionario de alias.
#
# Se incluyen tambien los "sub-lenguajes" que son dependencias de otros
# ("cpp-macro", "regexp", "angular-expression"...): el vendorizador los
# trae solo, pero asi se listan para que esten claros.
LENGUAJES = {
    # Los que mas se usan.
    "javascript", "typescript", "tsx", "jsx", "python", "rust", "go", "cpp",
    "c", "csharp", "java", "kotlin", "swift", "php", "ruby", "bash",
    "shellscript", "lua", "html", "css", "scss", "sass", "less", "json",
    "json5", "jsonc", "yaml", "toml", "xml", "sql", "markdown", "docker",
    "dockerfile", "vue", "svelte", "astro", "graphql", "diff",
    "makefile", "cmake", "ini", "powershell", "latex", "tex", "objective-c",
    "objc", "nim", "nix", "ocaml", "scheme", "tcl", "wgsl", "glsl", "vim",
    "vimscript", "asm", "dart", "elixir", "erlang", "haskell", "perl", "r",
    "julia", "clojure", "zig", "solidity", "fsharp", "elm", "gdscript",
    "crystal", "haxe", "groovy", "fortran-free-form", "fortran-fixed-form",
    "pascal", "prolog", "lisp", "common-lisp", "racket", "raku", "matlab",
    "ada", "cobol", "vhdl", "verilog", "system-verilog", "terraform", "hcl",
    "nginx", "apache", "proto", "protobuf", "http", "rest",
    "handlebars", "mustache", "pug", "jinja", "twig", "liquid", "erb",
    "haml", "slim", "stylus", "postcss", "angular-html", "vue-html",
    "regex", "regexp", "cpp-macro", "ada-grammar", "abap",
    "apex", "arduino", "awk", "sed", "batch", "bat", "ps1", "cmd", "zsh",
    "fish", "nu", "nushell", "jq", "starlark", "hare", "typst",
    "bibtex", "org", "adoc", "asciidoc", "text", "plaintext", "csv", "tsv",
    "log", "properties", "env", "dotenv", "git-commit", "git-rebase",
    "editorconfig", "rst", "sbt",
    "scala", "janet", "hy", "idris", "agda", "gleam",
}

# Se ignoran: son de Node, no del navegador.
IGNORAR = re.compile(
    r"^(node:|fs|path|os|crypto|url|util|events|stream|buffer|assert|"
    r"module|worker_threads|http|https|zlib|tty|readline|child_process)$"
)

RE_IMPORT = re.compile(
    r"""(?P<pre>(?:^|[\s;}])(?:import|export)\s*(?:[\w*{}\s,$]*?\s*from\s*)?)"""
    r"""(?P<q>['"])(?P<spec>[^'"]+)(?P=q)""",
    re.M,
)
RE_IMPORT_DINAMICO = re.compile(r"""import\(\s*(?P<q>['"])(?P<spec>[^'"]+)(?P=q)\s*\)""")


def descarga(url: str) -> bytes | None:
    req = urllib.request.Request(url, headers={"User-Agent": "msn-ai-vendor"})
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            return r.read()
    except (urllib.error.URLError, OSError):
        return None


def descarga_paquete(nombre: str, version: str) -> tuple[dict, dict] | None:
    """
    Descarga el .tgz de un paquete de npm.

    @returns { (archivos: {ruta: bytes}, package_json: dict) } o None
    """
    url = f"https://registry.npmjs.org/{nombre}/-/{nombre.split('/')[-1]}-{version}.tgz"
    datos = descarga(url)
    if datos is None:
        return None
    try:
        with tarfile.open(fileobj=io.BytesIO(datos), mode="r:gz") as tf:
            archivos = {}
            pkg_json = {}
            for m in tf.getmembers():
                if not m.isfile():
                    continue
                rel = m.name
                if rel.startswith("package/"):
                    rel = rel[len("package/"):]
                f = tf.extractfile(m)
                if f is None:
                    continue
                contenido = f.read()
                if rel == "package.json":
                    try:
                        pkg_json = json.loads(contenido.decode("utf-8"))
                    except (UnicodeDecodeError, json.JSONDecodeError):
                        pkg_json = {}
                    continue
                archivos[rel] = contenido
            return archivos, pkg_json
    except (tarfile.TarError, OSError):
        return None


def nombre_local(paquete: str, ruta: str) -> str:
    """El nombre del fichero en el arbol local (plano)."""
    return f"{paquete.replace('/', '__')}__" + ruta.replace("/", "__")


def reescribe(texto: str, resolver) -> str:
    """
    Reescribe los especificadores de import a rutas locales.

    @param {function} resolver - (spec) -> ruta local o None
    """

    def sustituye(m):
        pre, q, spec = m.group("pre"), m.group("q"), m.group("spec")
        if IGNORAR.match(spec):
            return f"{pre}{q}data:text/javascript,export default {{}}{q}"
        destino = resolver(spec)
        if destino is None:
            return f"{pre}{q}{spec}{q}"
        return f"{pre}{q}{destino}{q}"

    def sustituye_dinamico(m):
        q, spec = m.group("q"), m.group("spec")
        if IGNORAR.match(spec):
            return f"import({q}data:text/javascript,export default {{}}{q})"
        destino = resolver(spec)
        if destino is None:
            return f"import({q}{spec}{q})"
        return f"import({q}{destino}{q})"

    texto = RE_IMPORT.sub(sustituye, texto)
    texto = RE_IMPORT_DINAMICO.sub(sustituye_dinamico, texto)
    return texto


def main() -> int:
    forzar = "--forzar" in sys.argv
    solo_verificar = "--verificar" in sys.argv

    print("=" * 72)
    print("VENDOR: shiki (el resaltador de TextMate) para trabajar SIN internet")
    print("=" * 72)

    if solo_verificar:
        entrada = os.path.join(DESTINO, "shiki.mjs")
        if not os.path.exists(entrada):
            print("  ❌ shiki no esta vendorizado (ejecuta el script sin --verificar)")
            return 1
        print("  ✅ shiki esta vendorizado")
        return 0

    os.makedirs(os.path.join(DESTINO, SUBCARPETA), exist_ok=True)
    os.makedirs(CACHE, exist_ok=True)

    # --- 1) Se baja el arbol de dependencias, resolviendo versiones -------
    # La cola de trabajo son los pares (paquete, version).
    archivos_por_paquete = {}
    pkg_json_por_paquete = {}

    def baja(paquete: str, version: str) -> bool:
        if (paquete, version) in archivos_por_paquete:
            return True
        ruta_cache = os.path.join(
            CACHE, f"{paquete.replace('/', '__')}@{version}.tgz"
        )
        if os.path.exists(ruta_cache) and not forzar:
            with open(ruta_cache, "rb") as f:
                datos = f.read()
        else:
            url = (
                f"https://registry.npmjs.org/{paquete}/-/"
                f"{paquete.split('/')[-1]}-{version}.tgz"
            )
            datos = descarga(url)
            if datos is None:
                print(f"  ❌ {paquete}@{version}: no se pudo descargar")
                return False
            with open(ruta_cache, "wb") as f:
                f.write(datos)
        resultado = descarga_paquete_desde_bytes(datos)
        if resultado is None:
            return False
        archivos, pkg_json = resultado
        archivos_por_paquete[(paquete, version)] = archivos
        pkg_json_por_paquete[(paquete, version)] = pkg_json
        return True

    def descarga_paquete_desde_bytes(datos):
        try:
            with tarfile.open(fileobj=io.BytesIO(datos), mode="r:gz") as tf:
                archivos = {}
                pkg_json = {}
                for m in tf.getmembers():
                    if not m.isfile():
                        continue
                    rel = m.name
                    if rel.startswith("package/"):
                        rel = rel[len("package/"):]
                    f = tf.extractfile(m)
                    if f is None:
                        continue
                    contenido = f.read()
                    if rel == "package.json":
                        try:
                            pkg_json = json.loads(contenido.decode("utf-8"))
                        except (UnicodeDecodeError, json.JSONDecodeError):
                            pkg_json = {}
                        continue
                    archivos[rel] = contenido
                return archivos, pkg_json
        except (tarfile.TarError, OSError):
            return None

    def version_de(paquete: str, rango: str) -> str | None:
        """Resuelve un rango de version de npm a una version concreta."""
        if not rango or rango.startswith(("file:", "link:", "workspace:")):
            return None
        # Se mira primero en lo ya descargado (una dependencia que ya se
        # bajo con esa version).
        for (p, v) in archivos_por_paquete:
            if p == paquete:
                return v
        # Se consulta el registro: se coge la version que mas se ajusta.
        datos = descarga(f"https://registry.npmjs.org/{paquete}")
        if datos is None:
            return None
        try:
            d = json.loads(datos.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            return None
        versiones = list((d.get("versions") or {}).keys())
        if not versiones:
            return None
        # Se coge la mas nueva que encaje con el rango. Para los rangos
        # habituales ("^1.2.3", "~1.2.3", "1.2.3", ">=1.0.0") la ultima
        # version publicada que cumple el prefijo principal es la correcta.
        base = re.sub(r"^[\^~>=<\s]*", "", rango).split(" ")[0].strip()
        if not base:
            return d["dist-tags"]["latest"]
        if rango.startswith("^"):
            mayor = ".".join(base.split(".")[:1])
            candidatas = [
                v for v in versiones if v.startswith(mayor + ".") and _mayor(v) >= _mayor(base)
            ]
        elif rango.startswith("~"):
            mayor = ".".join(base.split(".")[:2])
            candidatas = [v for v in versiones if v.startswith(mayor + ".")]
        else:
            candidatas = [v for v in versiones if v == base]
        if not candidatas:
            candidatas = versiones
        return _ordena(candidatas)[-1]

    def _mayor(v):
        partes = re.findall(r"\d+", v)
        return tuple(int(x) for x in partes[:3]) or (0,)

    def _ordena(vs):
        return sorted(vs, key=_mayor)

    cola = [(p, VERSION_RAIZ) for p in PAQUETES_RAIZ]
    cola.append(("shiki", VERSION_RAIZ))
    vistos = set()
    while cola:
        paquete, version = cola.pop(0)
        clave = (paquete, version)
        if clave in vistos:
            continue
        vistos.add(clave)
        if not baja(paquete, version):
            continue
        pkg_json = pkg_json_por_paquete.get(clave, {})
        deps = pkg_json.get("dependencies") or {}
        for dep, rango in deps.items():
            v = version_de(dep, rango)
            if v is None:
                print(f"  ⚠️  {paquete}@{version} necesita {dep}@{rango} (no se pudo resolver)")
                continue
            if (dep, v) not in vistos:
                cola.append((dep, v))
        print(f"  ✅ {paquete}@{version}")

    # --- 2) Se eligen los ficheros de cada paquete ------------------------
    # Las gramaticas de "@shikijs/langs" dependen de OTRAS gramaticas del
    # mismo paquete ("cpp" usa "cpp-macro", "regexp", "glsl" y "sql";
    # "html" usa "css" y "javascript"). Si no se traen, el import falla al
    # cargar el modulo. Se calculan las dependencias leyendo los propios
    # ficheros, asi que no hay que mantener una lista a mano.
    def _imports_de(texto):
        specs = set()
        for re_ in (RE_IMPORT, RE_IMPORT_DINAMICO):
            for m in re_.finditer(texto):
                specs.add(m.group("spec"))
        return specs

    langs_dependientes = set()
    for (paquete, _version), archivos in archivos_por_paquete.items():
        if paquete != "@shikijs/langs":
            continue
        for ruta, contenido in archivos.items():
            if not ruta.startswith("dist/"):
                continue
            try:
                texto = contenido.decode("utf-8")
            except UnicodeDecodeError:
                continue
            for spec in _imports_de(texto):
                if not spec.startswith("."):
                    continue
                base = os.path.normpath(
                    os.path.join(os.path.dirname(ruta), spec)
                ).replace(os.sep, "/")
                for ext in ("", ".mjs", ".js"):
                    clave = (paquete, base + ext)
                    # OJO: `archivos` esta indexado por RUTA (no por
                    # tupla), asi que la comprobacion es sobre la ruta.
                    if base + ext in archivos:
                        langs_dependientes.add(clave)
                        break

    elegidos = {}
    for (paquete, _version), archivos in archivos_por_paquete.items():
        es_langs = paquete == "@shikijs/langs"
        es_themes = paquete == "@shikijs/themes"
        es_tipos = paquete in SOLO_TIPOS
        for ruta, contenido in archivos.items():
            if es_tipos:
                # "@shikijs/types" solo tiene tipos (.d.ts) y un "index.js"
                # vacio. El runtime lo importa (por el `import type` que
                # TypeScript no borra al compilar), asi que se trae el
                # "index.js" (que no exporta nada) para que el import no
                # falle.
                if ruta not in ("index.js", "dist/index.js", "dist/index.mjs"):
                    continue
                elegidos[(paquete, ruta)] = contenido
                continue
            if es_langs:
                # Una gramatica se trae si esta en la lista de lenguajes
                # O si es una dependencia de otra que si lo esta.
                base = ruta.split("/")[-1]
                nombre = base[:-4] if base.endswith(".mjs") else base[:-3]
                en_lista = nombre in LENGUAJES
                es_dep = (paquete, ruta) in langs_dependientes
                if not (en_lista or es_dep):
                    continue
            if es_themes:
                # Solo el tema que se usa (github-dark, el mismo que hljs).
                base = ruta.split("/")[-1]
                nombre = base[:-4] if base.endswith(".mjs") else base[:-3]
                if nombre not in ("github-dark", "github-light", "nord", "vitesse-dark"):
                    continue
            if not ruta.startswith("dist/"):
                # No todos los paquetes usan "dist/": algunos (como
                # "hast-util-to-html") usan "lib/" o el "index.js" en la
                # raiz, otros (como "regex") usan "dist/esm/", y otros
                # (como "regex") exportan "src/" para alguna sub-ruta. Se
                # toman todos esos, pero solo los .js/.mjs.
                partes = ruta.split("/")
                if not (
                    len(partes) > 1
                    and partes[0] in ("dist", "lib", "esm", "src")
                    or ruta in ("index.js", "index.mjs")
                ):
                    continue
            if not ruta.endswith((".mjs", ".js")):
                continue
            if ruta.endswith((".d.ts", ".d.mts")):
                continue
            elegidos[(paquete, ruta)] = contenido

    disponibles = set(elegidos.keys())

    # --- 3) El mapa "especificador -> ruta local" ------------------------
    # Los especificadores "pelados" (un paquete sin sub-ruta, o con una)
    # se resuelven con el "exports" del package.json (que es como hace Node).
    # Sin esto, `@shikijs/core` no se encuentra: el fichero real es
    # "dist/index.mjs", no "dist/core.mjs".
    def _entradas_de_exports(exp, subruta):
        """Devuelve la lista de ficheros que exporta un "exports"."""
        if isinstance(exp, str):
            return [exp]
        if isinstance(exp, list):
            salida = []
            for e in exp:
                salida.extend(_entradas_de_exports(e, subruta))
            return salida
        if not isinstance(exp, dict):
            return []
        # Con la forma de objeto: {".": ..., "./x": ...} o con condiciones.
        if subruta in exp:
            return _entradas_de_exports(exp[subruta], subruta)
        if "." in exp:
            return _entradas_de_exports(exp["."], subruta)
        # Las CONDICIONES: se prefiere "import" (es lo que usa el
        # navegador), luego "browser", luego "default". "types" se ignora
        # (es un fichero .d.ts, que no se ejecuta).
        #
        # OJO: dentro de "import" puede haber {"types": ..., "default": ...}.
        # Se recorren las claves EN ORDEN y se coge la primera que sea un
        # fichero de verdad (no un "types").
        for clave in ("import", "browser", "default", "require", "node"):
            if clave not in exp:
                continue
            if isinstance(exp[clave], dict) and "types" in exp[clave]:
                # Hay un "types" dentro: se busca el siguiente.
                for clave2 in ("default", "import", "browser"):
                    if clave2 in exp[clave]:
                        return _entradas_de_exports(exp[clave][clave2], subruta)
                continue
            return _entradas_de_exports(exp[clave], subruta)
        return []

    export_map = {}  # (paquete, subruta) -> ruta dentro del paquete

    def registra_exports(paquete, pkg_json):
        exp = pkg_json.get("exports")
        if isinstance(exp, str):
            # "exports": "./index.js" (un unico fichero).
            if exp.startswith("./"):
                export_map[(paquete, "")] = exp[2:]
        elif isinstance(exp, dict):
            for clave, valor in exp.items():
                sub = clave[2:] if clave.startswith("./") else clave
                if sub == ".":
                    sub = ""
                for ruta in _entradas_de_exports(valor, sub):
                    if ruta.startswith("./"):
                        export_map[(paquete, sub)] = ruta[2:]
        for campo in ("module", "main"):
            valor = pkg_json.get(campo)
            if isinstance(valor, str):
                export_map.setdefault((paquete, ""), valor)
                break

    for (paquete, _version), pkg_json in pkg_json_por_paquete.items():
        registra_exports(paquete, pkg_json)

    def resolver(spec: str, desde_paquete: str, desde_ruta: str) -> str | None:
        """
        Traduce un especificador de import a la ruta local del fichero.

        @param {string} spec - El especificador ("@shikijs/core", "./x.mjs")
        @param {string} desde_paquete - El paquete del fichero que importa
        @param {string} desde_ruta - La ruta del fichero que importa
        @returns {string|null} La ruta local ("./fichero.mjs") o None
        """
        if spec.startswith("."):
            base = os.path.dirname(desde_ruta or "")
            rel = os.path.normpath(os.path.join(base, spec)).replace(os.sep, "/")
            for ext in ("", ".mjs", ".js"):
                clave = (desde_paquete, rel + ext)
                if clave in disponibles:
                    return f"./{nombre_local(*clave)}"
            for ext in ("/index.mjs", "/index.js"):
                clave = (desde_paquete, rel + ext)
                if clave in disponibles:
                    return f"./{nombre_local(*clave)}"
            return None
        m = re.match(r"^(@[^/]+/[^/]+|[^/]+)(/.*)?$", spec)
        if not m:
            return None
        paquete: str = m.group(1)
        resto = (m.group(2) or "").lstrip("/")
        # La sub-ruta "" es la entrada del paquete (la da "exports").
        candidatas = []
        if (paquete, resto) in export_map:
            candidatas.append(export_map[(paquete, resto)])
        if (paquete, "") in export_map and not resto:
            candidatas.append(export_map[(paquete, "")])
        for ruta in candidatas:
            for ext in ("", ".mjs", ".js"):
                clave = (paquete, ruta + ext)
                if clave in disponibles:
                    return f"./{nombre_local(*clave)}"
        # "@shikijs/langs/javascript" -> "dist/javascript.mjs".
        if paquete in ("@shikijs/langs", "@shikijs/themes"):
            for nombre in {resto, f"{resto}.mjs", f"{resto}.js"}:
                clave = (paquete, f"dist/{nombre}")
                if clave in disponibles:
                    return f"./{nombre_local(*clave)}"
            return None
        for ext in ("", ".mjs", ".js"):
            clave = (paquete, resto + ext)
            if clave in disponibles:
                return f"./{nombre_local(*clave)}"
        for ext in ("/index.mjs", "/index.js"):
            clave = (paquete, resto + ext)
            if clave in disponibles:
                return f"./{nombre_local(*clave)}"
        return None

    # --- 4) Se escriben los ficheros con los imports reescritos ----------
    escritos = 0
    for (paquete, ruta), contenido in sorted(elegidos.items()):
        try:
            texto = contenido.decode("utf-8")
        except UnicodeDecodeError:
            texto = None
        if texto is not None and ("import" in texto or "export" in texto):
            def res(spec: str, p: str = paquete, r: str = ruta) -> str | None:
                return resolver(spec, p, r)
            texto = reescribe(texto, res)
            contenido = texto.encode("utf-8")
        destino = os.path.join(DESTINO, SUBCARPETA, nombre_local(paquete, ruta))
        with open(destino, "wb") as f:
            f.write(contenido)
        escritos += 1

    # --- 5) El punto de entrada -----------------------------------------
    entrada_destino = os.path.join(DESTINO, "shiki.mjs")
    nombre_entrada = nombre_local("shiki", "dist/bundle-web.mjs")
    with open(entrada_destino, "w", encoding="utf-8") as f:
        f.write(
            "/*\n"
            " * Punto de entrada de shiki para la app.\n"
            " *\n"
            " * El bundle de shiki (`bundle-web.mjs`) trae los ~200 lenguajes\n"
            " * con `import()` DINAMICO a rutas como\n"
            " * `@shikijs/langs/javascript`. Esos especificadores \"pelados\"\n"
            " * no los resuelve el navegador, asi que el vendorizador los ha\n"
            " * reescrito a rutas locales.\n"
            " *\n"
            " * Este modulo solo reexporta el bundle ya reescrito.\n"
            " */\n"
            f"export * from \"./{SUBCARPETA}/{nombre_entrada}\";\n"
        )

    # --- 6) La lista de lenguajes y el manifiesto --------------------------
    # La lista de los lenguajes DISPONIBLES la usa la app para saber si un
    # bloque se puede resaltar con shiki. OJO: no es la del bundle de shiki
    # (que solo trae 52), sino la de los que se han vendorizado: son los
    # que de verdad se pueden cargar.
    disponibles_langs = sorted(
        {
            ruta.split("/")[-1][: -len(".mjs")] if ruta.endswith(".mjs")
            else ruta.split("/")[-1][: -len(".js")]
            for (paquete, ruta) in elegidos
            if paquete == "@shikijs/langs"
        }
    )
    with open(os.path.join(DESTINO, "lenguajes.json"), "w", encoding="utf-8") as f:
        json.dump(disponibles_langs, f, ensure_ascii=False, indent=2, sort_keys=True)
        f.write("\n")

    manifiesto = {}
    for f in sorted(os.listdir(os.path.join(DESTINO, SUBCARPETA))):
        ruta = os.path.join(DESTINO, SUBCARPETA, f)
        h = hashlib.sha256()
        with open(ruta, "rb") as fh:
            for bloque in iter(lambda: fh.read(1 << 20), b""):
                h.update(bloque)
        manifiesto[f"{SUBCARPETA}/{f}"] = h.hexdigest()
    ruta_manifiesto = os.path.join(DESTINO, "manifiesto_shiki.json")
    with open(ruta_manifiesto, "w", encoding="utf-8") as f:
        json.dump(manifiesto, f, ensure_ascii=False, indent=2, sort_keys=True)
        f.write("\n")

    total = sum(
        os.path.getsize(os.path.join(DESTINO, SUBCARPETA, f))
        for f in os.listdir(os.path.join(DESTINO, SUBCARPETA))
    )
    print(f"\n  {escritos} ficheros escritos ({total // 1024} KB)")
    print(f"  📋 {len(disponibles_langs)} lenguajes de shiki disponibles")
    print(f"  📋 Manifiesto: {len(manifiesto)} ficheros")
    return 0


if __name__ == "__main__":
    sys.exit(main())

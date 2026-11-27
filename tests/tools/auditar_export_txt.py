#!/usr/bin/env python3
"""Audita los exports .txt de los chats: respuestas cortadas sin aviso.

Una respuesta esta CORTADA si el ultimo mensaje de IA termina a mitad de
frase (sin punto, sin cierre de bloque de codigo, sin Fin) y NO lleva el
aviso de "respuesta incompleta".

Es el complementario de auditar_export.py (que trabaja sobre el export JSON):
este mira el .txt que el usuario recibe y comparte.

Uso: python3 tests/tools/auditar_export_txt.py [carpeta]
"""
import glob
import os
import re
import sys

CARPETA = sys.argv[1] if len(sys.argv) > 1 else "tmp_msn/logs_pruebas"

AVISO = re.compile(r"^\[⚠️ Respuesta incompleta", re.M)
# Una respuesta terminada con puntuacion, con el cierre de un bloque de
# codigo o con el final de una fila de tabla.
TERMINA_LIMPIO = re.compile(
    r"[.:!?»\)]\s*$|```\s*$|\|\s*$|\]\s*$|:\s*$", re.M
)
# Un documento HTML/XML/XHTML cierra con una etiqueta de cierre. Una respuesta
# que genera una pagina completa termina en "</html>" y NO esta cutada: sin
# esta regla el auditor la marca como cortada (falso positivo).
TERMINA_ETIQUETA = re.compile(r"</[A-Za-z][A-Za-z0-9:._-]*(\s[^<>]*)?>\s*$")


def bloques(texto):
    """Divide el export en mensajes (IA (modelo): ...)."""
    partes = re.split(r"\n\n(?=Tú:|IA \()", texto)
    return partes


def cuerpo_de_bloque(bloque):
    """Texto del modelo tras el encabezado "IA (modelo):".

    El nombre del modelo puede contener ":", como en "bonsai-2:4b" o
    "lfm3-vl:latest". Partir el bloque por el PRIMER ":" cortaba el nombre y
    devolvia "4b):\\n\\n..." en vez del texto real: el auditor analizaba otra
    cosa. Se parte por el ":" que sigue al cierre del parentesis.
    """
    if not bloque.startswith("IA ("):
        return bloque
    fin_cabecera = bloque.find(")", 3)
    if fin_cabecera == -1:
        return bloque
    resto = bloque[fin_cabecera + 1:]
    if resto.startswith(":"):
        return resto[1:]
    return resto


for ruta in sorted(glob.glob(os.path.join(CARPETA, "chat-*.txt"))):
    with open(ruta, encoding="utf-8", errors="replace") as f:
        texto = f.read()
    cuerpo = texto.split("=" * 50, 1)[-1]
    avisos = len(AVISO.findall(cuerpo))
    print(f"\n=== {os.path.basename(ruta)}")
    print(f"    mensajes: {cuerpo.count('IA (')}   avisos de incompleta: {avisos}")
    for b in bloques(cuerpo):
        if not b.startswith("IA ("):
            continue
        modelo = b.split(")", 1)[0].replace("IA (", "").strip()
        # el texto del modelo va tras el encabezado (cuidado: el nombre
        # del modelo puede contener ":")
        texto_ia = cuerpo_de_bloque(b)
        # se quitan los bloques de razonamiento y las estadisticas
        texto_ia = re.sub(r"\[/?Razonamiento\].*?\[/?Razonamiento\]", "", texto_ia, flags=re.S)
        texto_ia = re.sub(r"📊 Estadísticas.*$", "", texto_ia, flags=re.S)
        # el aviso de "incompleta" va al final del bloque: se aparta para que
        # no tape el final real de la respuesta al comprobar si esta cortada
        texto_ia = re.sub(r"\n*\[⚠️ Respuesta incompleta[^\]]*\]\s*$", "", texto_ia)
        texto_ia = texto_ia.strip()
        if not texto_ia:
            continue
        tiene_aviso = "⚠️ Respuesta incompleta" in b
        lineas = [linea for linea in texto_ia.split("\n") if linea.strip()]
        ultima = lineas[-1].strip() if lineas else ""
        # Se quitan los marcadores de negrita/italica del final (**, *, _).
        # Los acentos graves NO: son el cierre de un bloque de codigo.
        ultima = re.sub(r"[*_]+$", "", ultima).strip()
        cortado = not (
            TERMINA_LIMPIO.search(ultima) or TERMINA_ETIQUETA.search(ultima)
        )
        if cortado and not tiene_aviso:
            print(f"    ⚠️  [{modelo}] CORTA Y SIN AVISO: ...{texto_ia[-110:]!r}")
        elif cortado:
            print(f"    ✅ [{modelo}] corta pero CON aviso")
        else:
            print(f"    ✅ [{modelo}] termina bien ({len(texto_ia)} chars)")

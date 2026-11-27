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
TERMINA_LIMPIDO = re.compile(
    r"[.:!?»\)]\s*$|```\s*$|\|\s*$|\]\s*$|:\s*$", re.M
)


def bloques(texto):
    """Divide el export en mensajes (IA (modelo): ...)."""
    partes = re.split(r"\n\n(?=Tú:|IA \()", texto)
    return partes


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
        # el texto del modelo va tras el primer ":" del encabezado
        texto_ia = b.split(":", 1)[1] if ":" in b else b
        # se quitan los bloques de razonamiento y las estadisticas
        texto_ia = re.sub(r"\[/?Razonamiento\].*?\[/?Razonamiento\]", "", texto_ia, flags=re.S)
        texto_ia = re.sub(r"📊 Estadísticas.*$", "", texto_ia, flags=re.S)
        texto_ia = texto_ia.strip()
        if not texto_ia:
            continue
        tiene_aviso = "⚠️ Respuesta incompleta" in b
        lineas = [linea for linea in texto_ia.split("\n") if linea.strip()]
        ultima = lineas[-1].strip() if lineas else ""
        # Se quitan los marcadores de negrita/italica del final (**, *, _).
        # Los acentos graves NO: son el cierre de un bloque de codigo.
        ultima = re.sub(r"[*_]+$", "", ultima).strip()
        cortado = not TERMINA_LIMPIDO.search(ultima)
        if cortado and not tiene_aviso:
            print(f"    ⚠️  [{modelo}] CORTA Y SIN AVISO: ...{texto_ia[-110:]!r}")
        elif cortado:
            print(f"    ✅ [{modelo}] corta pero CON aviso")
        else:
            print(f"    ✅ [{modelo}] termina bien ({len(texto_ia)} chars)")

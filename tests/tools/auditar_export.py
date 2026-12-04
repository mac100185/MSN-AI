#!/usr/bin/env python3
"""Audita el export JSON de chats (E38): busca anomalias en el contenido.

Comprueba, para cada mensaje de IA:
  - el aviso de error metido DENTRO del contenido (no debe pasar);
  - el texto de razonamiento metido dentro del contenido;
  - repeticiones degeneradas;
  - estado truncado incoherente (truncated + truncatedReason);
  - contenido que parece de OTRO modelo (contaminacion entre turnos);
  - metricas metidas en medio del texto;
  - mensajes vacios o solo con razonamiento.
"""
import glob
import json
import os
import re
import sys
from collections import Counter

CARPETA = "tmp_msn/logs_pruebas"


def export_mas_reciente(carpeta):
    """El export de chats MAS RECIENTE de la carpeta.

    E63: tmp_msn/ es una carpeta TEMPORAL: en cada ronda de pruebas de la
    QA sus ficheros se BORRAN y se sustituyen por los nuevos. Apuntar a un
    nombre concreto ("msn-ai-chats-2026-11-27.json") hacia que la
    herramienta dejara de funcionar en cuanto la QA enviara su ronda
    siguiente. Ahora se busca el que haya.
    """
    candidatos = sorted(
        glob.glob(os.path.join(carpeta, "msn-ai-chats-*.json")),
        key=lambda p: os.path.getmtime(p),
        reverse=True,
    )
    return candidatos[0] if candidatos else None


if len(sys.argv) > 1:
    RUTA = sys.argv[1]
else:
    RUTA = export_mas_reciente(CARPETA)

if not RUTA or not os.path.exists(RUTA):
    print(f"❌ No se encuentra el export JSON en {CARPETA}")
    print(
        "   (la carpeta es temporal: la QA envia sus ficheros en cada ronda; "
        "si no hay ninguno, espera a la ronda siguiente)"
    )
    print(
        "   Uso: python3 tests/tools/auditar_export.py ruta/al/msn-ai-chats-AAAA-MM-DD.json"
    )
    sys.exit(1)

with open(RUTA, encoding="utf-8", errors="replace") as f:
    datos = json.load(f)

chats = datos if isinstance(datos, list) else datos.get("chats", [])
print(f"Chats en el export: {len(chats)}\n")

RE_ERROR_DENTRO = re.compile(
    r"(No se pudo obtener respuesta en este momento|"
    r"Error enviando mensaje:|⚠️ .*: No se pudo)", re.I)
RE_METRICAS = re.compile(r"📊 Estadísticas de generación:")
RE_RACHA = re.compile(r"\b([A-Za-zÁÉÍÓÚÜÑáéíóúüñ]{2,24})(?:\s+\1){19,}")
RE_PENSAMIENTO = re.compile(r"^\s*\[Razonamiento\]", re.I)

resumen = Counter()
detalles = []

for chat in chats:
    nombre = chat.get("title") or chat.get("name") or "(sin titulo)"
    es_sala = bool(chat.get("isExpertRoom"))
    msgs = chat.get("messages") or []
    for i, m in enumerate(msgs):
        if m.get("type") != "ai":
            continue
        contenido = str(m.get("content") or "")
        modelo = m.get("model") or "?"
        prefijo = f"[{nombre}#{i} {modelo}]"

        # 1. error dentro del contenido
        if RE_ERROR_DENTRO.search(contenido):
            resumen["error_dentro_contenido"] += 1
            detalles.append((prefijo, "ERROR DENTRO DEL CONTENIDO", contenido[:160]))

        # 2. razonamiento dentro del contenido
        if RE_PENSAMIENTO.match(contenido):
            resumen["razonamiento_dentro"] += 1
            detalles.append((prefijo, "RAZONAMIENTO DENTRO DEL CONTENIDO", contenido[:120]))

        # 3. repeticion degenerada
        m_racha = RE_RACHA.search(contenido)
        if m_racha:
            resumen["repeticion_degenerada"] += 1
            detalles.append(
                (prefijo, f"RACHA: {m_racha.group(1)!r} x{len(m_racha.group(0).split())}",
                 f"long={len(contenido)}"))

        # 4. truncado incoherente
        trunc = bool(m.get("truncated"))
        motivo = m.get("truncatedReason")
        if trunc and not motivo:
            resumen["truncado_sin_motivo"] += 1
            detalles.append((prefijo, "TRUNCADO SIN MOTIVO", ""))
        if not trunc and motivo:
            resumen["motivo_sin_truncado"] += 1
            detalles.append((prefijo, f"MOTIVO SIN TRUNCAR: {motivo}", ""))

        # 5. metricas en medio del texto (no al final)
        if RE_METRICAS.search(contenido):
            pos = contenido.find("📊 Estadísticas")
            fin_linea = contenido.find("\n", pos)
            cola = contenido[fin_linea + 1:] if fin_linea >= 0 else ""
            if len(cola.strip()) > 40:
                resumen["metricas_en_medio"] += 1
                detalles.append((prefijo, "METRICAS EN MEDIO DEL TEXTO", cola[:120]))

        # 6. mensaje de IA vacio
        if not contenido.strip():
            resumen["vacio"] += 1
            detalles.append((prefijo, "MENSAJE VACIO", ""))

        # 7. contamination: el contenido menciona a otro modelo como si fuera suyo
        if es_sala and modelo:
            otros = [x for x in (chat.get("models") or []) if x != modelo]
            for otro in otros:
                if re.search(rf"^\s*\[{re.escape(otro)}\]", contenido):
                    resumen["prefijo_de_otro"] += 1
                    detalles.append((prefijo, f"PREFIJO DE OTRO: {otro}", contenido[:120]))
                    break

print("=== Resumen ===")
if not resumen:
    print("  (sin anomalias)")
for k, v in resumen.most_common():
    print(f"  {k}: {v}")

print("\n=== Detalle (primeros 60) ===")
for prefijo, tipo, det in detalles[:60]:
    print(f"  {tipo}\n    {prefijo}\n    {det!r}")

# Tamaño de los mensajes de IA (para ver los giganticamente repetidos)
print("\n=== Mensajes de IA mas largos ===")
largos = []
for chat in chats:
    nombre = chat.get("title") or "(sin titulo)"
    for i, m in enumerate(chat.get("messages") or []):
        if m.get("type") == "ai":
            largos.append((len(str(m.get("content") or "")), f"[{nombre}#{i} {m.get('model')}]"))
largos.sort(reverse=True)
for ln, etq in largos[:8]:
    print(f"  {ln:>8} chars  {etq}")

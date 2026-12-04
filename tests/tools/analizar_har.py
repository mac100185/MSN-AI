#!/usr/bin/env python3
"""Analiza el HAR de las pruebas E38: endpoints, estado y respuestas.

Preguntas que responde:
  - Que peticiones hizo la app (endpoint, modelo, stream) y con que estado.
  - Alguna devolvio status 0 / error de red / cuerpo no JSON?
  - Alguna respuesta NDJSON tiene lineas que NO son JSON validas?
  - Cuantas veces salio el mensaje "No se pudo obtener respuesta"?
"""
import glob
import json
import os
import sys
from collections import Counter

CARPETA = "tmp_msn/logs_pruebas"


def har_mas_reciente(carpeta):
    """El HAR MAS RECIENTE de la carpeta.

    E63: tmp_msn/ es una carpeta TEMPORAL: en cada ronda de pruebas de la
    QA sus ficheros se BORRAN y se sustituyen por los nuevos. Apuntar a un
    nombre concreto ("har.har") hacia que la herramienta dejara de
    funcionar en cuanto la QA enviara su ronda siguiente. Ahora se busca el
    que haya.
    """
    candidatos = sorted(
        glob.glob(os.path.join(carpeta, "*.har")),
        key=lambda p: os.path.getmtime(p),
        reverse=True,
    )
    return candidatos[0] if candidatos else None


HAR = (
    sys.argv[1]
    if len(sys.argv) > 1
    else har_mas_reciente(CARPETA)
)

if not HAR or not os.path.exists(HAR):
    print(f"❌ No se encuentra ningun HAR en {CARPETA}")
    print(
        "   (la carpeta es temporal: la QA envia sus ficheros en cada ronda; "
        "si no hay ninguno, espera a la ronda siguiente)"
    )
    print("   Uso: python3 tests/tools/analizar_har.py ruta/al/har.har")
    sys.exit(1)

with open(HAR, encoding="utf-8", errors="replace") as f:
    har = json.load(f)

entradas = har["log"]["entries"]
print(f"Entradas totales: {len(entradas)}\n")

resumen = Counter()
detalle = []
for i, e in enumerate(entradas):
    req = e.get("request", {})
    url = req.get("url", "")
    if "/api/" not in url:
        continue
    resp = e.get("response", {})
    status = resp.get("status")
    texto = ""
    cont = resp.get("content", {})
    if isinstance(cont, dict):
        texto = cont.get("text") or ""
    # stream? se mira en el cuerpo de la peticion
    stream = "?"
    try:
        pd = req.get("postData", {})
        cuerpo = json.loads(pd.get("text") or "{}")
        stream = str(cuerpo.get("stream"))
        modelo = cuerpo.get("model")
    except Exception:
        modelo = "?"

    resumen[(url.split("/api/")[1].split("?")[0], status, stream)] += 1
    detalle.append((i, url.split("/api/")[1].split("?")[0], status, stream, modelo, len(texto)))

print("=== Peticiones a /api/ (endpoint, status, stream) ===")
for (ep, st, stm), n in sorted(resumen.items()):
    print(f"  {n:>3}x  {ep:<12} status={st} stream={stm}")

print("\n=== Respuestas no 200 o vacias ===")
for i, ep, st, stm, modelo, ln in detalle:
    if st != 200 or ln == 0:
        print(f"  #{i:<4} {ep:<12} status={st} stream={stm} modelo={modelo} bytes={ln}")

print("\n=== NDJSON: lineas no parseables por respuesta ===")
malas = 0
for i, e in enumerate(entradas):
    req = e.get("request", {})
    if "/api/" not in req.get("url", ""):
        continue
    cont = e.get("response", {}).get("content", {})
    texto = (cont.get("text") or "") if isinstance(cont, dict) else ""
    if not texto.lstrip().startswith("{"):
        continue
    # respuesta NDJSON: varias lineas
    lineas = [linea for linea in texto.split("\n") if linea.strip()]
    if len(lineas) < 2:
        continue
    total = len(lineas)
    ok = 0
    for linea in lineas:
        try:
            json.loads(linea)
            ok += 1
        except Exception:
            pass
    if ok != total:
        malas += 1
        print(f"  #{i}: {ok}/{total} lineas JSON validas  <-- LINEAS ROTAS")
    else:
        print(f"  #{i}: {total}/{total} lineas JSON validas  (ok)")
print(f"  Respuestas con lineas rotas: {malas}")

print("\n=== Errores declarados en el cuerpo ===")
for i, e in enumerate(entradas):
    req = e.get("request", {})
    if "/api/" not in req.get("url", ""):
        continue
    cont = e.get("response", {}).get("content", {})
    texto = (cont.get("text") or "") if isinstance(cont, dict) else ""
    if '"error"' in texto:
        print(f"  #{i}: {texto[:200]}")

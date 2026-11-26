#!/usr/bin/env python3
"""Mide si apagar el razonamiento (think=false) compensa en los modelos LOCALES.

Por que: la app ahora deja apagar el razonamiento por modelo (el boton de
nivel de la sala y el selector del chat). Antes esa opcion no existia para
los modelos que solo admiten encendido/apagado, y el razonamiento se comia
el presupuesto de generacion: la respuesta salia cortada o vacia.

Que mide, por cada modelo local y para las dos opciones (razonamiento ON y
OFF), con un contexto realista (documento + pregunta):

  - tiempo hasta el primer token (cuanto se ve que "piensa")
  - tiempo total
  - tokens generados y su desglose (razonamiento / respuesta)
  - si la respuesta LLEGO (no vacia) y si se CORTÓ (done_reason "length")
  - la velocidad real (tokens/s), que es la que usa la app para calcular el
    presupuesto del turno

Uso: python3 tests/tools/medir_razonamiento_off.py [modelo ...]
"""

from __future__ import annotations

import functools
import json
import sys
import time
import urllib.error
import urllib.request
from typing import Any

# La salida se vacia al momento: la medicion puede tardar media hora y
# se lee en vivo mientras corre.
#
# E34: se reasigna `print` (el builtin) para que cada linea salga ya. El
# analizador lo marca como "print queda tapado por otra declaracion del
# mismo nombre": es deliberado (y no cambia el comportamiento).
print = functools.partial(print, flush=True)  # noqa: A001

OLLAMA = "http://127.0.0.1:11434"

# Contexto realista: el usuario resumia un PDF de 9 paginas. Se usa un texto
# de tamano parecido para que el prompt pese lo mismo que en las pruebas.
CONTEXTO = "Contexto PDF: AlgoritmoModeloPrompt.pdf - 9 paginas\n\n" + (
    "El documento explica un algoritmo para construir prompts efectivos "
    "que permitan comunicarse con una IA. Define los pasos: analizar el "
    "objetivo, identificar la audiencia, definir el rol, establecer el "
    "contexto, indicar el formato de salida, poner ejemplos, iterar sobre "
    "el resultado, medirlo y refinarlo. Clasifica los prompts en "
    "instructivos, creativos, exploratorios, modulares, estructurados y "
    "colaborativos. Explica ademas cuando conviene usar un rol, como "
    "evitar la ambiguedad, como dar constraints, y como validar la "
    "respuesta. " * 12
)

PREGUNTA = (
    "Analiza este documento y haz un resumen de 4 paginas en formato word, "
    "luego una presentacion de 10 diapositivas."
)

# El presupuesto que la app pide por defecto (settings.maxTokens es 4000 y
# para los modelos que razonan se duplica).
NUM_PREDICT = 3000

MODELOS_POR_DEFECTO = [
    "qwen3.5:0.8b",
    "qwen3.5:4b",
    "qwen3-vl:2b",
    "bonsai-2:4b",
    "lfm3-vl:latest",
    "gemma4:latest",
    "llama3.2:latest",
]


def modelos_disponibles():
    with urllib.request.urlopen(f"{OLLAMA}/api/tags", timeout=20) as r:
        data = json.load(r)
    return {m["name"]: m for m in data.get("models", [])}


def contrato(modelo):
    """Lo que el servidor dice que admite (/api/show)."""
    cuerpo = json.dumps({"model": modelo}).encode()
    req = urllib.request.Request(
        f"{OLLAMA}/api/show", data=cuerpo, headers={"Content-Type": "application/json"}
    )
    with urllib.request.urlopen(req, timeout=60) as r:
        data = json.load(r)
    return data.get("thinking")


def pedir(modelo, think, timeout=1800) -> dict[str, Any]:
    """Una peticion a /api/chat en streaming. Devuelve las medidas."""
    cuerpo = {
        "model": modelo,
        "messages": [{"role": "user", "content": CONTEXTO + "\n\n" + PREGUNTA}],
        "stream": True,
        "options": {"num_predict": NUM_PREDICT, "num_ctx": 4096},
    }
    if think is not None:
        cuerpo["think"] = think
    req = urllib.request.Request(
        f"{OLLAMA}/api/chat",
        data=json.dumps(cuerpo).encode(),
        headers={"Content-Type": "application/json"},
    )

    t0 = time.monotonic()
    t_primer = None
    razonamiento = []
    respuesta = []
    done_reason = None
    eval_count = 0
    eval_duration = 0.0
    total_duration = 0.0
    prompt_tokens = 0

    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            for linea in r:
                if not linea.strip():
                    continue
                try:
                    d = json.loads(linea)
                except json.JSONDecodeError:
                    continue
                if d.get("error"):
                    return {"error": d["error"]}
                msg = d.get("message") or {}
                if msg.get("thinking"):
                    if t_primer is None:
                        t_primer = time.monotonic()
                    razonamiento.append(msg["thinking"])
                if msg.get("content"):
                    if t_primer is None:
                        t_primer = time.monotonic()
                    respuesta.append(msg["content"])
                if d.get("done"):
                    done_reason = d.get("done_reason")
                    eval_count = d.get("eval_count") or 0
                    eval_duration = (d.get("eval_duration") or 0) / 1e9
                    total_duration = (d.get("total_duration") or 0) / 1e9
                    prompt_tokens = d.get("prompt_eval_count") or 0
                    break
    except urllib.error.URLError as e:
        return {"error": f"red: {e}"}
    except TimeoutError:
        return {"error": f"timeout a los {timeout} s"}

    fin = time.monotonic()
    r_txt = "".join(razonamiento)
    p_txt = "".join(respuesta)
    vel = (eval_count / eval_duration) if eval_duration > 0 else 0.0
    return {
        "t_primer": (t_primer - t0) if t_primer else None,
        "t_total": fin - t0,
        "razonamiento_chars": len(r_txt),
        "respuesta_chars": len(p_txt),
        "tokens": eval_count,
        "prompt_tokens": prompt_tokens,
        "velocidad": vel,
        "done_reason": done_reason,
        "llego": bool(p_txt.strip()),
        "cortada": done_reason == "length",
        "total_duration_servidor": total_duration,
        "muestra": p_txt[:160].replace("\n", " "),
    }


def linea(m, etiqueta):
    if "error" in m:
        return f"  {etiqueta:<26} ERROR: {m['error']}"
    tp = f"{m['t_primer']:.1f}s" if m["t_primer"] else "-"
    return (
        f"  {etiqueta:<26} {m['t_total']:>7.1f}s total | {tp:>7} primer token | "
        f"{m['razonamiento_chars']:>6} chars razonamiento | {m['respuesta_chars']:>6} chars respuesta | "
        f"{m['tokens']:>5} tok | {m['velocidad']:>5.1f} tok/s | "
        f"{'CORTADA' if m['cortada'] else ('ok' if m['llego'] else 'VACIA')}"
        f" ({m['done_reason']})"
    )


def main():
    args = sys.argv[1:]
    disponibles = modelos_disponibles()
    modelos = args or [m for m in MODELOS_POR_DEFECTO if m in disponibles]

    print("=" * 100)
    print("MEDICION: apagar el razonamiento en los modelos LOCALES (Ollama en CPU)")
    print("=" * 100)
    for m in modelos:
        if m not in disponibles:
            print(f"\n### {m}: no esta instalado")
            continue
        c = contrato(m)
        print(f"\n### {m}")
        print(f"  thinking: {json.dumps(c)}")

        # Calentamiento: la primera peticion carga el modelo en RAM.
        t0 = time.monotonic()
        w = pedir(m, False, timeout=900)
        carga = time.monotonic() - t0
        if "error" in w:
            print(f"  calentamiento ERROR: {w['error']}")
            continue
        print(f"  (carga en RAM: {carga:.1f}s)")

        on = pedir(m, True)
        off = pedir(m, False)
        print(linea(on, "razonamiento ON"))
        print(linea(off, "razonamiento OFF"))

        if "error" not in on and "error" not in off:
            d_t = off["t_total"] - on["t_total"]
            print(
                f"  -> OFF tarda {abs(d_t):.1f}s {'menos' if d_t < 0 else 'mas'} "
                f"y entrega {off['respuesta_chars']} chars "
                f"({'respuesta completa' if off['llego'] and not off['cortada'] else 'INCOMPLETA'})"
            )
        print()

    print("=" * 100)
    print("Conclusion: con OFF la respuesta llega? Cuanto se gana? (ver arriba)")
    print("=" * 100)


if __name__ == "__main__":
    main()

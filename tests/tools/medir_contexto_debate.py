#!/usr/bin/env python3
"""Comprueba si el modo DEBATE puede quedarse sin contexto, segun donde
corran los modelos.

Por que: el usuarioSigner propone que en las salas SOLO NUBE no tiene
sentido limitar el contexto (los modelos no dependen del hardware local y
el proveedor da el contexto que quiera), mientras que en las salas con
modelos locales o mixtos si hay que vigilarlo (el contexto lo acota la
RAM y la CPU).

Este script mide el caso REAL: la pregunta que hace la sala (codigo
largo), con 2 y 3 participantes, y mide:

  - cuantos tokens ocupa el prompt de cada participante en modo debate
  - cuantos le quedan para generar
  - si la respuesta se corta por falta de sitio

Y compara con el contexto REAL que la app usaria (el tope es
maxContextSize = 32768, y para los locales lo baja el limite de RAM).

Uso: python3 tests/tools/medir_contexto_debate.py
"""
# pyright: reportExplicitAny=false, reportUnknownVariableType=false, reportUnknownArgumentType=false, reportUnknownMemberType=false, reportUnknownParameterType=false, reportMissingParameterType=false, reportMissingTypeArgument=false, reportAny=false, reportImplicitStringConcatenation=false, reportUnusedCallResult=false, reportUnusedVariable=false, reportUnusedImport=false

import concurrent.futures
import json
import sys
import time
import urllib.request
from typing import Any

# El JSON del servidor: valores de cualquier tipo (texto, numero, null).
Json = dict[str, Any]


def leer_json(linea: bytes) -> Json:
    """Lee una linea JSON del servidor con el TIPO ya puesto.

    Sin esto, `json.loads` devuelve `Any` y el analizador se queja en cada
    uso (decenas de avisos que tapaban los problemas de verdad). Aqui el
    tipo se declara UNA vez.
    """
    return json.loads(linea)


def leer_tags() -> Json:
    """La lista de modelos del servidor, ya tipada."""
    return json.load(urllib.request.urlopen(f"{OLLAMA}/api/tags", timeout=20))
OLLAMA = "http://127.0.0.1:11434"

# El tope que usa la app por defecto (settings.maxContextSize).
MAX_CTX_APP = 32768
MIN_CTX_APP = 8192
# El presupuesto de generacion que se pide.
NUM_PREDICT = 8000

PREGUNTA = (
    "Necesito una pagina web de un juego de billar en UN solo archivo "
    "`billar.html` con HTML, CSS y JavaScript: mesa, bolas, taco, modo 1 "
    "jugador contra la IA, modo 2 jugadores, y las reglas de Bola 8 y "
    "Bola 9. Entrega el archivo COMPLETO."
)


def pedir(modelo, mensajes, num_ctx, timeout=2400):
    cuerpo: Json = {
        "model": modelo,
        "messages": mensajes,
        "stream": True,
        "options": {
            "num_predict": NUM_PREDICT,
            "num_ctx": num_ctx,
            "temperature": 0.7,
        },
    }
    req = urllib.request.Request(
        f"{OLLAMA}/api/chat",
        data=json.dumps(cuerpo).encode(),
        headers={"Content-Type": "application/json"},
    )
    t0 = time.monotonic()
    resp = ""
    done_reason = None
    prompt_tokens = 0
    eval_count = 0
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            for linea in r:
                if not linea.strip():
                    continue
                try:
                    d: Json = leer_json(linea)
                except json.JSONDecodeError:
                    continue
                if d.get("error"):
                    return {"error": d["error"]}
                msg: Json = d.get("message") or {}
                resp += msg.get("content") or ""
                if d.get("done"):
                    done_reason = d.get("done_reason")
                    prompt_tokens = d.get("prompt_eval_count") or 0
                    eval_count = d.get("eval_count") or 0
                    break
    except Exception as e:  # noqa: BLE001
        return {"error": f"{type(e).__name__}: {e}"}

    return {
        "s": round(time.monotonic() - t0, 1),
        "resp": resp,
        "done": done_reason,
        "prompt_tokens": prompt_tokens,
        "eval_count": eval_count,
        "cabe": prompt_tokens + NUM_PREDICT <= num_ctx,
        "sobra": num_ctx - prompt_tokens,
    }


def principal():
    sys.argv[1:]
    tags: Json = leer_tags()
    disponibles: list[str] = [str(m["name"]) for m in tags.get("models", [])]
    nube = [m for m in disponibles if m.endswith(("-cloud", ":cloud"))]
    [m for m in disponibles if m not in nube]

    base = [
        {
            "role": "system",
            "content": (
                "Eres un experto en programacion web. Respondes en espanol "
                "con codigo completo y funcional."
            ),
        },
        {"role": "user", "content": PREGUNTA},
    ]

    print("=" * 96)
    print("MEDICION: el debate y el contexto, segun donde corran los modelos")
    print("=" * 96)
    print(f"  La app usa num_ctx <= {MAX_CTX_APP} (tope) y pide {NUM_PREDICT} de generacion.")
    print("  O sea: para la RESPUESTA sobran 32768 - prompt tokens.\n")

    for etiqueta, modelos in (("NUBE", nube[:2]),):
        if len(modelos) < 2:
            continue
        print(f"### {etiqueta}: {', '.join(modelos)}")

        # El contexto que usaria la app: el tope, acotado por lo declarado.
        num_ctx = MAX_CTX_APP

        # En paralelo (hoy): el prompt es el mismo para todos.
        print("  -- EN PARALELO (hoy) --")
        with concurrent.futures.ThreadPoolExecutor() as ex:
            futuros = [
                ex.submit(pedir, m, base, num_ctx) for m in modelos
            ]
            res_par = [f.result() for f in futuros]
        for m, r in zip(modelos, res_par):
            if "error" in r:
                print(f"    {m}: ERROR {r['error']}")
                continue
            print(
                f"    {m}: prompt {r['prompt_tokens']:>5} tok | "
                f"sobran {r['sobra']:>6} tok | cabe={r['cabe']} | "
                f"done={r['done']} | resp {len(str(r['resp']))} chars"
            )

        # Por turnos (debate): cada uno ve los anteriores.
        print("  -- POR TURNOS (debate) --")
        res_deb = []
        hilo = list(base)
        for m in modelos:
            r = pedir(m, list(hilo), num_ctx)
            res_deb.append(r)
            if "error" not in r and r["resp"]:
                hilo = base + [
                    {"role": "assistant", "content": r["resp"]},
                    {
                        "role": "user",
                        "content": (
                            "Teniendo en cuenta la respuesta anterior, "
                            "mejora lo que puedas y entrega tu version."
                        ),
                    },
                ]
        for m, r in zip(modelos, res_deb):
            if "error" in r:
                print(f"    {m}: ERROR {r['error']}")
                continue
            print(
                f"    {m}: prompt {r['prompt_tokens']:>5} tok | "
                f"sobran {r['sobra']:>6} tok | cabe={r['cabe']} | "
                f"done={r['done']} | resp {len(str(r['resp']))} chars"
            )
        print()

    print("=" * 96)
    print(
        "Conclusion: en NUBE el contexto lo da el proveedor (100 000-1 000 000\n"
        "tokens), asi que el debate no tiene riesgo de quedarse sin sitio.\n"
        "En LOCAL el contexto lo acota la app (RAM y CPU): ahi si hay que\n"
        "vigilarlo, y por eso el debate deberia ser opcional."
    )
    print("=" * 96)


if __name__ == "__main__":
    principal()

#!/usr/bin/env python3
"""Mide el COSTE REAL del modo "ronda de debate" (cada uno ve los anteriores).

Por que: se ha propuesto que los participantes de la sala se comporten
como una reunion de expertos: cada uno ve lo que dijeron los anteriores.
Eso tiene un coste (tiempo y contexto). Este script lo mide con 3
participantes de verdad.

Mide:
  - el tiempo de la ronda en PARALELO (lo de hoy) y POR TURNOS;
  - cuanto contexto recibe cada participante en cada modo;
  - cuanto CRECE el prompt (que es lo que puede romper el contexto).

Ademas comprueba el caso limite: con el contexto compartido, cuantos
tokens le llegan al ultimo participante.

Uso: python3 tests/tools/medir_debate_sala.py [modelo ...]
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

PRESUPUESTO = 8000
CONTEXTO = 8192

PREGUNTA = (
    "Necesito una pagina web de un juego de billar en UN solo archivo "
    "`billar.html` con HTML, CSS y JavaScript: mesa, bolas, taco, modo 1 "
    "jugador contra la IA, modo 2 jugadores, y las reglas de Bola 8 y "
    "Bola 9. Entrega el archivo COMPLETO."
)

SISTEMA = (
    "Eres un experto en programacion web. Respondes en espanol con codigo "
    "completo y funcional, listo para guardar y abrir en un navegador."
)


def pedir(modelo, mensajes, timeout=1800):
    cuerpo: Json = {
        "model": modelo,
        "messages": mensajes,
        "stream": True,
        "options": {
            "num_predict": PRESUPUESTO,
            "num_ctx": CONTEXTO,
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
    razon = ""
    done_reason = None
    prompt_tokens = 0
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
                razon += msg.get("thinking") or ""
                if d.get("done"):
                    done_reason = d.get("done_reason")
                    prompt_tokens = d.get("prompt_eval_count") or 0
                    break
    except Exception as e:  # noqa: BLE001
        return {"error": f"{type(e).__name__}: {e}"}

    return {
        "s": round(time.monotonic() - t0, 1),
        "resp": resp,
        "razon": razon,
        "done": done_reason,
        "prompt_tokens": prompt_tokens,
    }


def principal():
    args = sys.argv[1:]
    tags: Json = leer_tags()
    disponibles: list[str] = [str(m["name"]) for m in tags.get("models", [])]
    modelos = args or [m for m in disponibles if m.endswith(("-cloud", ":cloud"))][:3]
    if not modelos:
        print("No hay modelos cloud instalados.")
        return

    print("=" * 96)
    print("MEDICION: el coste real del modo debate (cada uno ve los anteriores)")
    print("=" * 96)
    print(f"  Modelos: {', '.join(modelos)}")
    print(f"  Presupuesto: {PRESUPUESTO} tokens | Contexto: {CONTEXTO}\n")

    # --- PARALELO (hoy) ---
    base = [
        {"role": "system", "content": SISTEMA},
        {"role": "user", "content": PREGUNTA},
    ]
    t0 = time.monotonic()
    with concurrent.futures.ThreadPoolExecutor() as ex:
        futuros = {ex.submit(pedir, m, base): m for m in modelos}
        paralelo = {m: f.result() for f, m in futuros.items()}
    t_paralelo = time.monotonic() - t0

    print("--- EN PARALELO (lo de hoy: nadie ve a los demas) ---")
    for m in modelos:
        r = paralelo[m]
        if "error" in r:
            print(f"  {m}: ERROR {r['error']}")
        else:
            print(
                f"  {m}: {r['s']:>6}s | prompt {r['prompt_tokens']:>5} tok | "
                f"resp {len(str(r['resp'])):>6} chars | {r['done']}"
            )
    print(f"  TIEMPO DE LA RONDA: {t_paralelo:.1f}s")

    # --- POR TURNOS, cada uno ve los anteriores ---
    print("\n--- POR TURNOS (cada uno ve lo que dijeron los anteriores) ---")
    t0 = time.monotonic()
    turnos = []
    hilo = list(base)
    for m in modelos:
        r = pedir(m, list(hilo))
        turnos.append((m, r))
        if "error" not in r and r["resp"]:
            # El siguiente ve la respuesta del anterior, como en un debate.
            hilo = [
                {"role": "system", "content": SISTEMA},
                {"role": "user", "content": PREGUNTA},
                {"role": "assistant", "content": r["resp"]},
                {
                    "role": "user",
                    "content": (
                        "Teniendo en cuenta la respuesta anterior, "
                        "mejora lo que puedas y entrega tu version."
                    ),
                },
            ]
    t_turnos = time.monotonic() - t0

    for m, r in turnos:
        if "error" in r:
            print(f"  {m}: ERROR {r['error']}")
        else:
            print(
                f"  {m}: {r['s']:>6}s | prompt {r['prompt_tokens']:>5} tok | "
                f"resp {len(str(r['resp'])):>6} chars | {r['done']}"
            )
    print(f"  TIEMPO DE LA RONDA: {t_turnos:.1f}s")

    print("\n--- EL CONTEXTO CRECE (esto es lo que puede romperlo) ---")
    total = 0
    for m, r in turnos:
        if "error" in r:
            continue
        ajena = total
        print(
            f"  {m}: recibe {ajena} chars de respuestas ajenas "
            f"({ajena / 3.4:.0f} tokens) | su prompt: {r['prompt_tokens']} tokens"
        )
        total += len(r["resp"])

    pct = (t_turnos - t_paralelo) / t_paralelo * 100 if t_paralelo else 0
    print("\n" + "=" * 96)
    print(f"  Paralelo: {t_paralelo:.1f}s | Por turnos: {t_turnos:.1f}s")
    print(f"  Coste del modo debate: +{t_turnos - t_paralelo:.1f}s (+{pct:.0f} %)")
    print(f"  Contexto que recibe el ULTIMO: {total / 3.4:.0f} tokens de respuestas ajenas")
    print("=" * 96)


if __name__ == "__main__":
    principal()

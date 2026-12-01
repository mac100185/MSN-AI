#!/usr/bin/env python3
"""Mide el TIEMPO DE UNA RONDA de la sala, en paralelo y por turnos.

Por que: se ha propuesto que los participantes de la sala seilicen por
turnos (como una reunion de expertos): procesan en paralelo, pero la
RESPUESTA se muestra siempre por el mismo orden (el de la sala).

Este script mide las dos formas, con los mismos modelos y la misma
pregunta, para saber cuanto costaria:

  - EN PARALELO (lo que hace la app hoy): todos a la vez, el tiempo
    total es el del MAS LENTO.
  - POR TURNOS: uno detras de otro, el tiempo total es la SUMA.

Y mide el beneficio secundario: si cada participante ve la respuesta de
los anteriores (que es lo que pasaria en una ronda de verdad), el
contexto que recibe cada uno.

Uso: python3 tests/tools/medir_ronda_sala.py [modelo ...]
"""
import json
import sys
import time
import urllib.request

OLLAMA = "http://127.0.0.1:11434"

PRESUPUESTO = 8000

PREGUNTA = (
    "Necesito una pagina web de un juego de billar en UN solo archivo "
    "`billar.html` con HTML, CSS y JavaScript: mesa, bolas, taco, modo 1 "
    "jugador contra la IA, modo 2 jugadores, y las reglas de Bola 8 y "
    "Bola 9. Entrega el archivo COMPLETO."
)


def pedir(modelo, mensajes, think=True, timeout=1800):
    cuerpo = {
        "model": modelo,
        "messages": mensajes,
        "stream": True,
        "options": {
            "num_predict": PRESUPUESTO,
            "num_ctx": 8192,
            "temperature": 0.7,
        },
    }
    if think is not None:
        cuerpo["think"] = think

    req = urllib.request.Request(
        f"{OLLAMA}/api/chat",
        data=json.dumps(cuerpo).encode(),
        headers={"Content-Type": "application/json"},
    )

    t0 = time.monotonic()
    razon = resp = 0
    done_reason = None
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
                razon += len(msg.get("thinking") or "")
                resp += len(msg.get("content") or "")
                if d.get("done"):
                    done_reason = d.get("done_reason")
                    break
    except Exception as e:  # noqa: BLE001
        return {"error": f"{type(e).__name__}: {e}"}

    return {
        "s": round(time.monotonic() - t0, 1),
        "razon": razon,
        "resp": resp,
        "done": done_reason,
    }


def main():
    args = sys.argv[1:]
    disponibles = [
        m["name"]
        for m in json.load(
            urllib.request.urlopen(f"{OLLAMA}/api/tags", timeout=20)
        ).get("models", [])
    ]
    modelos = args or [m for m in disponibles if m.endswith("-cloud") or m.endswith(":cloud")]
    if not modelos:
        print("No hay modelos cloud instalados.")
        return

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

    print("=" * 92)
    print("MEDICION: una ronda de la sala, en paralelo y por turnos")
    print("=" * 92)

    # --- EN PARALELO (lo de hoy) ---
    t0 = time.monotonic()
    import concurrent.futures

    with concurrent.futures.ThreadPoolExecutor() as ex:
        futuros = {ex.submit(pedir, m, base): m for m in modelos}
        paralelo = {m: f.result() for f, m in futuros.items()}
    t_paralelo = time.monotonic() - t0

    print("\n--- EN PARALELO (hoy) ---")
    for m, r in paralelo.items():
        if "error" in r:
            print(f"  {m}: ERROR {r['error']}")
        else:
            print(
                f"  {m}: {r['s']:>6}s | razon {r['razon']:>6} | "
                f"resp {r['resp']:>6} | {r['done']}"
            )
    print(f"  TIEMPO TOTAL DE LA RONDA: {t_paralelo:.1f}s")

    # --- POR TURNOS ---
    t0 = time.monotonic()
    turnos = []
    for m in modelos:
        r = pedir(m, base)
        turnos.append((m, r))
    t_turnos = time.monotonic() - t0

    print("\n--- POR TURNOS ---")
    for m, r in turnos:
        if "error" in r:
            print(f"  {m}: ERROR {r['error']}")
        else:
            print(
                f"  {m}: {r['s']:>6}s | razon {r['razon']:>6} | "
                f"resp {r['resp']:>6} | {r['done']}"
            )
    print(f"  TIEMPO TOTAL DE LA RONDA: {t_turnos:.1f}s")

    print("\n--- QUE PASA SI CADA UNO VE LA RESPUESTA DE LOS ANTERIORES ---")
    print("  El 2º participante recibe el mensaje del 1º, el 3º los dos.")
    print("  Contexto que recibe cada uno (caracteres):")
    for i, (m, r) in enumerate(turnos):
        if "error" in r:
            continue
        contexto = sum(x[1].get("resp", 0) for x in turnos[:i])
        print(
            f"    {m}: ve {contexto} chars de respuestas ajenas"
            f" ({contexto / 3.4:.0f} tokens)"
        )
    total_hilo = sum(r.get("resp", 0) for _, r in turnos if "error" not in r)
    print(f"  En total, el hilo compartido crece: {total_hilo} chars")

    print("\n" + "=" * 92)
    print(
        f"Conclusion: en paralelo la ronda tarda {t_paralelo:.1f}s; por turnos,\n"
        f"{t_turnos:.1f}s. La diferencia ES el tiempo de espera del usuario."
    )
    print("=" * 92)


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Comprueba AHORRA el corte temprano (el mismo umbral que usa la app).

Por que: el corte temprano de la app (E53) corta el turno cuando el
razonamiento se come el presupuesto y no hay respuesta. Para saber si vale la
pena hace falta medirlo CON EL UMBRAL REAL de la app, no en teoria.

Reproduce la decision de la app sobre una medicion real:
  - el umbral es max(600, 70 % del presupuesto) tokens de razonamiento
  - los tokens se miden con 4.3 chars/token (el factor del razonamiento)

Y compara el tiempo que se tardaria en el caso real (el turno entero) con
el tiempo que se tardaria en el caso con corte.

Uso: python3 tests/tools/medir_corte_temprano.py [modelo ...]
"""
import json
import sys
import time
import urllib.request

OLLAMA = "http://127.0.0.1:11434"

# El factor y el umbral tienen que ser los mismos que en msn-ai.js
# (evaluarCortePorRazonamiento).
CHARS_POR_TOKEN_RAZONAMIENTO = 4.3
PORCENTAJE = 0.7
MINIMO_ABSOLUTO = 600

PREGUNTA = (
    "Escribe una funcion de Python que sume dos numeros y explica el "
    "razonamiento paso a paso antes de darla."
)


def medir(modelo, num_predict, think=True, timeout=1800) -> dict:
    """Una peticion en streaming. NO se corta: se mide el turno COMPLETO.

    OJO: el bucle NO se interrumpe en el punto de corte. Si se cortara, no
    habria forma de comparar "con corte" y "sin corte" en la misma
    ejecucion (el tiempo total seria el del corte). Aqui se registra el
    INSTANTE en el que la app habria cortado y se sigue hasta el final: de
    ahi sale el ahorro real.

    Devuelve SIEMPRE las mismas claves (mas "error" si algo falla), para que
    el que llama no tenga que comprobar tipos distintos.
    """
    cuerpo = {
        "model": modelo,
        "prompt": PREGUNTA,
        "stream": True,
        "options": {"num_predict": num_predict, "num_ctx": 4096, "temperature": 0.7},
    }
    if think is not None:
        cuerpo["think"] = think

    req = urllib.request.Request(
        f"{OLLAMA}/api/generate",
        data=json.dumps(cuerpo).encode(),
        headers={"Content-Type": "application/json"},
    )

    t0 = time.monotonic()
    razon = resp = 0
    done_reason = None
    eval_count = 0
    # Momento en el que la app habria hecho el corte (si lo hace).
    momento_corte = None
    umbral = max(MINIMO_ABSOLUTO, num_predict * PORCENTAJE)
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
                for clave in ("thinking", "reasoning", "reasoning_content"):
                    v = d.get(clave)
                    if isinstance(v, str) and v:
                        razon += len(v)
                v = d.get("response")
                if isinstance(v, str) and v:
                    resp += len(v)
                # La decision de la app, en el mismo punto del stream.
                if momento_corte is None and resp == 0:
                    tokens = razon / CHARS_POR_TOKEN_RAZONAMIENTO
                    if tokens >= umbral:
                        momento_corte = time.monotonic() - t0
                if d.get("done"):
                    done_reason = d.get("done_reason")
                    eval_count = d.get("eval_count") or 0
                    break
    except Exception as e:
        return {
            "error": f"{type(e).__name__}: {e}",
            "s_total": 0.0,
            "s_corte": None,
            "razon": 0,
            "resp": 0,
            "done": None,
            "eval_count": 0,
            "umbral": umbral,
        }

    fin = time.monotonic() - t0
    return {
        "s_total": round(fin, 1),
        "s_corte": round(momento_corte, 1) if momento_corte is not None else None,
        "razon": razon,
        "resp": resp,
        "done": done_reason,
        "eval_count": eval_count,
        "umbral": umbral,
    }


def main():
    args = sys.argv[1:]
    if args:
        modelos = args
    else:
        modelos = [
            m["name"]
            for m in json.load(
                urllib.request.urlopen(f"{OLLAMA}/api/tags", timeout=20)
            ).get("models", [])
            if ":cloud" not in m["name"]
        ]

    print("=" * 96)
    print("MEDICION: cuanto AHORRA el corte temprano (umbral real de la app)")
    print("=" * 96)
    for m in modelos:
        for np_ in (1500, 4000):
            r = medir(m, np_)
            if "error" in r:
                print(f"\n### {m} (presupuesto {np_}): ERROR {r['error']}")
                continue
            print(f"\n### {m} (presupuesto {np_})")
            print(
                f"  umbral de corte: {r['umbral']:.0f} tokens de razonamiento"
            )
            print(
                f"  SIN corte: {r['s_total']}s | razonamiento {r['razon']} chars | "
                f"respuesta {r['resp']} chars | {r['done']} | eval_count {r['eval_count']}"
            )
            if r["s_corte"] is not None:
                ahorro = r["s_total"] - r["s_corte"]
                print(
                    f"  CON corte: {r['s_corte']}s -> se ahorran {ahorro:.1f}s "
                    f"({ahorro / r['s_total'] * 100:.0f} % del turno)"
                )
                print(
                    "  => el turno fallido se paga PARCIAL: se reintenta sin "
                    "razonamiento y la respuesta llega antes."
                )
            else:
                print(
                    "  CON corte: NO se corta (el modelo no se come el "
                    "presupuesto: su respuesta llega)"
                )
    print("\n" + "=" * 96)
    print(
        "Conclusion: el corte solo debe activarse en los modelos que de verdad\n"
        "se comen el presupuesto. En los demas, NO se toca nada."
    )
    print("=" * 96)


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Comprueba si cada linea del stream NDJSON de Ollama equivale a un token.

Por que: para CORTAR un turno fallido a mitad (el modelo se gasta el
presupuesto en razonamiento y no deja sitio para la respuesta) hace falta
saber CUANTO presupuesto se ha consumido mientras se genera. La unica
informacion disponible en ese momento son las lineas del stream: si cada
linea es un token, el conteo de lineas ES el presupuesto consumido.

Mide, para cada modelo local:
  - numero de lineas recibidas (con contenido y/o con razonamiento)
  - eval_count que informa el servidor al final
  - caracteres de razonamiento y de respuesta

Si lineas == eval_count, el conteo de lineas sirve como reloj de presupuesto.

Uso: python3 tests/tools/medir_lineas_por_token.py [modelo ...]
"""
import json
import sys
import time
import urllib.request

OLLAMA = "http://127.0.0.1:11434"

PREGUNTA = (
    "Escribe una funcion de Python que sume dos numeros y explica el "
    "razonamiento paso a paso antes de darla."
)


def medir(modelo, num_predict=1500, think=True, timeout=900):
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
    lineas = 0
    lineas_con_razon = 0
    lineas_con_respuesta = 0
    razon = 0
    resp = 0
    done_reason = None
    eval_count = 0
    prompt_eval = 0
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
                lineas += 1
                hay_razon = False
                hay_resp = False
                for clave in ("thinking", "reasoning", "reasoning_content"):
                    v = d.get(clave)
                    if isinstance(v, str) and v:
                        razon += len(v)
                        hay_razon = True
                v = d.get("response")
                if isinstance(v, str) and v:
                    resp += len(v)
                    hay_resp = True
                if hay_razon:
                    lineas_con_razon += 1
                if hay_resp:
                    lineas_con_respuesta += 1
                if d.get("done"):
                    done_reason = d.get("done_reason")
                    eval_count = d.get("eval_count") or 0
                    prompt_eval = d.get("prompt_eval_count") or 0
                    break
    except Exception as e:  # noqa: BLE001
        return {"error": f"{type(e).__name__}: {e}"}

    return {
        "s": round(time.monotonic() - t0, 1),
        "lineas": lineas,
        "lineas_razon": lineas_con_razon,
        "lineas_resp": lineas_con_respuesta,
        "razon": razon,
        "resp": resp,
        "done": done_reason,
        "eval_count": eval_count,
        "prompt_eval": prompt_eval,
        "chars_por_token": (
            round((razon + resp) / eval_count, 2) if eval_count else None
        ),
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
    print("MEDICION: una linea del stream = un token generado?")
    print("=" * 96)
    for m in modelos:
        r = medir(m)
        if "error" in r:
            print(f"\n### {m}: ERROR {r['error']}")
            continue
        coincide = "SI" if r["lineas"] == r["eval_count"] else "NO"
        print(f"\n### {m}")
        print(
            f"  lineas={r['lineas']} (razon {r['lineas_razon']} + resp "
            f"{r['lineas_resp']}) | eval_count={r['eval_count']} | "
            f"COINCIDE={coincide}"
        )
        print(
            f"  {r['s']}s | done={r['done']} | chars/token={r['chars_por_token']} "
            f"| razon {r['razon']} chars | resp {r['resp']} chars"
        )
    print("\n" + "=" * 96)
    print(
        "Conclusion: si COINCIDE=SI en todos, el conteo de lineas del stream es\n"
        "el reloj de presupuesto y se puede CORTAR el turno a mitad."
    )
    print("=" * 96)


if __name__ == "__main__":
    main()

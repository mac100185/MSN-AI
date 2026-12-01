#!/usr/bin/env python3
"""Comprueba si el RAZONAMIENTO cuenta contra num_predict.

Pregunta que decide la estrategia del corte temprano: si el razonamiento
consume el presupuesto num_predict (como la respuesta), entonces un turno
fallido se puede cortar midiendo el % de presupuesto consumido. Si NO
cuenta (el servidor solo lo aplica a la respuesta), el corte tiene que
basarse en otra cosa (tiempo / caracteres) y el num_predict no sirve como
reloj de presupuesto.

Mide para cada modelo, con think=true y varios presupuestos:
  - eval_count (tokens generados segun el servidor)
  - caracteres de razonamiento y de respuesta
  - done_reason

Uso: python3 tests/tools/medir_presupuesto_real.py [modelo ...]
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


def medir(modelo, num_predict, think=True, timeout=900):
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
                if d.get("done"):
                    done_reason = d.get("done_reason")
                    eval_count = d.get("eval_count") or 0
                    break
    except Exception as e:  # noqa: BLE001
        return {"error": f"{type(e).__name__}: {e}"}

    return {
        "s": round(time.monotonic() - t0, 1),
        "razon": razon,
        "resp": resp,
        "done": done_reason,
        "eval_count": eval_count,
        "tok_razon": round(razon / 3.4) if razon else 0,
        "tok_resp": round(resp / 3.4) if resp else 0,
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

    print("=" * 100)
    print("MEDICION: el razonamiento cuenta contra num_predict?")
    print("=" * 100)
    for m in modelos:
        print(f"\n### {m}")
        for np_ in (300, 1500, 4000):
            r = medir(m, np_)
            if "error" in r:
                print(f"  num_predict={np_:>5}: ERROR {r['error']}")
                continue
            total = r["tok_razon"] + r["tok_resp"]
            print(
                f"  num_predict={np_:>5}: eval_count={r['eval_count']:>5} | "
                f"razon ~{r['tok_razon']:>5} tok ({r['razon']:>6} chars) | "
                f"resp ~{r['tok_resp']:>4} tok ({r['resp']:>5} chars) | "
                f"suma~{total:>5} tok | {r['s']:>6}s | {r['done']}"
            )
    print("\n" + "=" * 100)
    print(
        "Conclusion: si suma~tokens ~= num_predict, el razonamiento CUENTA\n"
        "contra el presupuesto (y se puede cortar por % de presupuesto). Si\n"
        "suma >> num_predict, el razonamiento NO cuenta (y hay que medir otra cosa)."
    )
    print("=" * 100)


if __name__ == "__main__":
    main()

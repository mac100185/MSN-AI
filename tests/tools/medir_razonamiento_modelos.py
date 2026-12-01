#!/usr/bin/env python3
"""Mide COMO entrega cada modelo local su razonamiento y su respuesta.

Por que: la app reparte un unico presupuesto (num_predict) entre el
razonamiento y la respuesta, porque en Ollama es el MISMO presupuesto
(razonamiento + respuesta = num_predict). Pero cada modelo gasta el
presupuesto de forma distinta: algunos lo gastan casi todo en razonamiento
y no dejan nada para la respuesta, otros escriben codigo largo sin
razonar.

Con un num_predict pequeno se ve el problema: el modelo que razona se
queda SIN respuesta (y es lo que hacia que la app reintentara sin
razonamiento).

Mide, por cada modelo local:
  - que declara el servidor (/api/show): razona, niveles admitidos;
  - con think=true y presupuesto COMODO: razonamiento, respuesta, campo por
    el que llega, done_reason;
  - con presupuesto ESTRECHO (300 tokens): que se queda.

Uso: python3 tests/tools/medir_razonamiento_modelos.py [modelo ...]
"""
import json
import sys
import time
import urllib.request

OLLAMA = "http://127.0.0.1:11434"

PREGUNTA = (
    "Escribe una funcion de Python que sume dos numeros y explica "
    "el razonamiento paso a paso antes de darla."
)


def get(url, cuerpo=None, timeout=60):
    data = None if cuerpo is None else json.dumps(cuerpo).encode()
    req = urllib.request.Request(
        url,
        data=data,
        headers={"Content-Type": "application/json"},
        method="GET" if cuerpo is None else "POST",
    )
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.load(r)


def medir(modelo, num_predict, think, timeout=900):
    """Una peticion en streaming. Devuelve las medidas."""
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
    # POR QUE SE GUARDAN LOS CAMPOS: cada modelo puede traer el
    # razonamiento en un campo distinto ("thinking" es el estandar de
    # Ollama, pero algunos lo meten en "reasoning" o dentro de "response").
    campos = {}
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
                        campos[clave] = campos.get(clave, 0) + len(v)
                        razon += len(v)
                v = d.get("response")
                if isinstance(v, str) and v:
                    campos["response"] = campos.get("response", 0) + len(v)
                    resp += len(v)
                if d.get("done"):
                    done_reason = d.get("done_reason")
                    eval_count = d.get("eval_count") or 0
                    break
    except Exception as e:
        # Se devuelven SIEMPRE las mismas claves (mas "error" si algo falla),
        # para que el que llama no tenga que comprobar tipos distintos.
        return {
            "error": f"{type(e).__name__}: {e}",
            "s": 0.0,
            "razon": 0,
            "resp": 0,
            "campos": {},
            "done": None,
            "tokens": 0,
        }

    return {
        "s": round(time.monotonic() - t0, 1),
        "razon": razon,
        "resp": resp,
        "campos": campos,
        "done": done_reason,
        "tokens": eval_count,
    }


def contrato(modelo):
    try:
        d = get(f"{OLLAMA}/api/show", {"model": modelo})
    except Exception as e:
        return {"error": str(e)}
    t = d.get("thinking")
    niveles = []
    if isinstance(t, dict):
        niveles = t.get("levels") or []
    return {
        "thinking": bool(t) if not isinstance(t, dict) else True,
        "niveles": niveles,
        "ctx": (d.get("model_info") or {}).get("context_length"),
    }


def main():
    args = sys.argv[1:]
    if args:
        modelos = args
    else:
        modelos = [
            m["name"]
            for m in get(f"{OLLAMA}/api/tags").get("models", [])
            if ":cloud" not in m["name"]
        ]

    print("=" * 100)
    print("MEDICION: como entrega cada modelo LOCAL su razonamiento y su respuesta")
    print("=" * 100)

    for m in modelos:
        c = contrato(m)
        print(f"\n### {m}")
        if "error" in c:
            print(f"  /api/show: {c['error']}")
            continue
        print(
            f"  declara: thinking={c['thinking']} niveles={c['niveles'] or '(ninguno)'} "
            f"contexto={c['ctx']}"
        )

        # 1) Con presupuesto COMODO: como se reparte.
        holgado = medir(m, 1500, True)
        if "error" in holgado:
            print(f"  presupuesto 1500: ERROR {holgado['error']}")
            continue
        print(
            f"  presupuesto 1500: {holgado['s']}s | razonamiento {holgado['razon']} "
            f"chars | respuesta {holgado['resp']} chars | {holgado['done']} "
            f"| tokens {holgado['tokens']} | campos {holgado['campos']}"
        )

        # 2) Con presupuesto ESTRECHO: que se queda.
        if c["thinking"]:
            estrecho = medir(m, 300, True)
            if "error" in estrecho:
                print(f"  presupuesto  300: ERROR {estrecho['error']}")
            else:
                print(
                    f"  presupuesto  300: {estrecho['s']}s | razonamiento "
                    f"{estrecho['razon']} chars | respuesta {estrecho['resp']} "
                    f"chars | {estrecho['done']} | campos {estrecho['campos']}"
                )
                if estrecho["razon"] > 0 and estrecho["resp"] == 0:
                    print(
                        "    >>> SE COME EL PRESUPUESTO: razona y no deja "
                        "respuesta (la app tiene que reintentar sin razonamiento)"
                    )

    print("\n" + "=" * 100)
    print(
        "Conclusion: con num_predict el razonamiento y la respuesta COMPARTEN "
        "presupuesto.\nEl CLI de Ollama no lo pone (num_predict = -1 = hasta el "
        "final), por eso\nalla no hay cortes."
    )
    print("=" * 100)


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Reproduce el fallo de la QA E51 de la sala cloud, con SUS opciones.

Por que: la QA (qa_real_sala_cloud_e51.mjs) pide el modelo con
`options: {temperature: 0.7, num_predict: 8000}` y SIN num_ctx (toma el
del servidor), y en el segundo modelo (gemma4:31b-cloud) el reintento SIN
razonamiento devuelve la respuesta VACIA.

Aqui se reproduce exactamente esa peticion (mismas opciones, sin
num_ctx) para saber si el problema es del servidor/proveedor o de la app.

Uso: python3 tests/tools/medir_reintento_sala_cloud.py [modelo ...]
"""
import json
import sys
import time
import urllib.error
import urllib.request

OLLAMA = "http://127.0.0.1:11434"

PETICION = [
    {
        "role": "system",
        "content": (
            "Eres un experto en programacion web. Respondes en espanol con codigo "
            "completo y funcional, listo para guardar y abrir en un navegador."
        ),
    },
    {
        "role": "user",
        "content": (
            "Necesito una pagina web de un juego de billar en UN solo archivo "
            "`billar.html` con HTML, CSS y JavaScript: mesa, bolas, taco, modo 1 "
            "jugador contra la IA, modo 2 jugadores, y las reglas de Bola 8 y "
            "Bola 9. Entrega el archivo COMPLETO."
        ),
    },
]

MODELOS_POR_DEFECTO = ["minimax-m3.1-flash:cloud", "gemma4:31b-cloud"]

# Las MISMAS opciones que usa la QA (sin num_ctx: lo pone el servidor).
OPCIONES_QA = {"temperature": 0.7, "num_predict": 8000}


def pedir(modelo, think, opciones=None, timeout=900):
    cuerpo = {
        "model": modelo,
        "messages": PETICION,
        "stream": False,
        "options": dict(opciones if opciones is not None else OPCIONES_QA),
    }
    if think is not None:
        cuerpo["think"] = think

    req = urllib.request.Request(
        f"{OLLAMA}/api/chat",
        data=json.dumps(cuerpo).encode(),
        headers={"Content-Type": "application/json"},
    )
    t0 = time.monotonic()
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            data = json.load(r)
    except urllib.error.HTTPError as e:
        cuerpo_error = e.read().decode("utf-8", "replace")[:400]
        return {"error": f"HTTP {e.code}: {cuerpo_error}"}
    except Exception as e:  # noqa: BLE001
        return {"error": f"{type(e).__name__}: {e}"}

    msg = data.get("message") or {}
    return {
        "s": round(time.monotonic() - t0, 1),
        "done": data.get("done_reason"),
        "eval_count": data.get("eval_count") or 0,
        "thinking": len(msg.get("thinking") or ""),
        "content": len(msg.get("content") or ""),
        # El servidor puede mandar "error": null en una respuesta correcta.
        "error": data.get("error") or None,
        "prompt_tokens": data.get("prompt_eval_count") or 0,
    }


def main():
    args = sys.argv[1:]
    disponibles = [
        m["name"]
        for m in json.load(
            urllib.request.urlopen(f"{OLLAMA}/api/tags", timeout=20)
        ).get("models", [])
    ]
    modelos = args or [m for m in MODELOS_POR_DEFECTO if m in disponibles]

    print("=" * 96)
    print("MEDICION: el reintento SIN razonamiento de la sala cloud (opciones de la QA)")
    print("=" * 96)
    for m in modelos:
        print(f"\n### {m}")
        for think in (True, False, True, False):
            r = pedir(m, think)
            if r.get("error"):
                print(f"  think={str(think):<5}: ERROR {r['error']}")
                continue
            print(
                f"  think={str(think):<5}: {r['s']:>6}s | done={r['done']} | "
                f"prompt {r['prompt_tokens']:>5} | eval_count {r['eval_count']:>5} | "
                f"thinking {r['thinking']:>6} chars | content {r['content']:>6} chars"
            )
    print("\n" + "=" * 96)
    print(
        "Conclusion: si think=false devuelve 0 de contenido, el servidor NO esta\n"
        "aplicando el think=false para ese modelo: no es un fallo de la app,\n"
        "es del modelo/proveedor."
    )
    print("=" * 96)


if __name__ == "__main__":
    main()

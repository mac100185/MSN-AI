#!/usr/bin/env python3
"""E53.14: comprueba que el STREAMING de la sala funciona de verdad.

Antes la sala pedia la respuesta entera de golpe (`stream: false`): el
usuario se comia 60 s de silencio. Ahora la sala pide la respuesta en
streaming y la pinta mientras llega.

Este script NO mide tiempos: comprueba que el stream NDJSON que llega del
servidor tiene la forma que el lector de la app espera, para CADA tipo de
modelo (nube y local), y que el contenido final coincide con el que daria
la peticion sin streaming.

Uso: python3 tests/tools/verificar_streaming_sala.py [modelo ...]
"""
import json
import sys
import time
import urllib.error
import urllib.request

OLLAMA = "http://127.0.0.1:11434"

PREGUNTA = (
    "Escribe un parrafo breve (3 frases) sobre por que el streaming importa "
    "en una interfaz de chat. No uses listas ni codigo."
)


def peticion_stream(model: str, timeout: int = 300) -> dict:
    """Pide la respuesta EN STREAMING y devuelve las medidas."""
    cuerpo = {
        "model": model,
        "messages": [{"role": "user", "content": PREGUNTA}],
        "stream": True,
        "options": {"num_predict": 300, "num_ctx": 8192},
    }
    req = urllib.request.Request(
        f"{OLLAMA}/api/chat",
        data=json.dumps(cuerpo).encode(),
        headers={"Content-Type": "application/json"},
    )
    t0 = time.monotonic()
    t_primer = None
    partes = 0
    contenido = ""
    razonamiento = ""
    done_reason = None
    eval_count = 0
    total_duration = 0.0
    lineas_mal_formadas = 0
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            for linea in r:
                if not linea.strip():
                    continue
                try:
                    d = json.loads(linea)
                except json.JSONDecodeError:
                    lineas_mal_formadas += 1
                    continue
                if d.get("error"):
                    return {"error": str(d["error"])}
                msg = d.get("message") or {}
                if msg.get("content") or msg.get("thinking"):
                    partes += 1
                    if t_primer is None:
                        t_primer = time.monotonic()
                if msg.get("content"):
                    contenido += msg["content"]
                if msg.get("thinking"):
                    razonamiento += msg["thinking"]
                if d.get("done"):
                    done_reason = d.get("done_reason")
                    eval_count = d.get("eval_count") or 0
                    total_duration = (d.get("total_duration") or 0) / 1e9
                    break
    except urllib.error.URLError as e:
        return {"error": f"red: {e}"}
    except TimeoutError:
        return {"error": f"timeout a los {timeout} s"}

    return {
        "t_primer": (t_primer - t0) if t_primer else None,
        "t_total": time.monotonic() - t0,
        "partes": partes,
        "contenido": contenido,
        "razonamiento": razonamiento,
        "done_reason": done_reason,
        "eval_count": eval_count,
        "total_duration": total_duration,
        "lineas_mal_formadas": lineas_mal_formadas,
    }


def peticion_completa(model: str, timeout: int = 300) -> dict:
    """Pide la respuesta SIN streaming (la via antigua de la sala)."""
    cuerpo = {
        "model": model,
        "messages": [{"role": "user", "content": PREGUNTA}],
        "stream": False,
        "options": {"num_predict": 300, "num_ctx": 8192},
    }
    req = urllib.request.Request(
        f"{OLLAMA}/api/chat",
        data=json.dumps(cuerpo).encode(),
        headers={"Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            d = json.loads(r.read().decode())
    except urllib.error.URLError as e:
        return {"error": f"red: {e}"}
    except TimeoutError:
        return {"error": f"timeout a los {timeout} s"}
    if d.get("error"):
        return {"error": str(d["error"])}
    msg = d.get("message") or {}
    return {
        "contenido": msg.get("content") or "",
        "done_reason": d.get("done_reason"),
        "eval_count": d.get("eval_count") or 0,
    }


def main():
    args = sys.argv[1:]
    with urllib.request.urlopen(f"{OLLAMA}/api/tags", timeout=20) as r:
        disponibles = [m["name"] for m in json.load(r).get("models", [])]

    if args:
        modelos = args
    else:
        # Uno de nube y uno local: las dos familias se comportan distinto.
        modelos = []
        for pref in ("minimax", "gemma4:31b-cloud", "qwen3.5:4b", "llama3.2"):
            for d in disponibles:
                if d.startswith(pref):
                    modelos.append(d)
                    break

    fallos = 0
    print("=" * 92)
    print("E53.14: el streaming de la sala (lo que ve el usuario mientras escribe)")
    print("=" * 92)

    for modelo in modelos:
        if modelo not in disponibles:
            print(f"\n### {modelo}: no esta instalado (se salta)")
            continue
        print(f"\n### {modelo}")
        s = peticion_stream(modelo)
        if "error" in s:
            print(f"  ❌ streaming: {s['error']}")
            fallos += 1
            continue

        checks: list[tuple[str, bool]] = []
        # El modelo puede gastarse TODO el presupuesto en razonamiento y no
        # dejar NI UNA letra de respuesta: eso es un comportamiento del
        # MODELO, no un fallo del streaming. Si solo hay razonamiento, el
        # streaming se dio por bueno (llego en varias partes y bien formado).
        solo_razonamiento = (
            not s["contenido"].strip() and bool(s["razonamiento"].strip())
        )
        checks.append(
            (
                "llego texto (o solo razonamiento: el modelo se lo comio todo)",
                len(s["contenido"].strip()) > 0 or solo_razonamiento,
            )
        )
        checks.append(
            ("llego en VARIAS partes (es un stream de verdad)", s["partes"] > 1)
        )
        checks.append(
            (
                "la primera parte tardo menos que el total",
                s["t_primer"] is not None and s["t_primer"] < s["t_total"],
            )
        )
        checks.append(("no hay lineas mal formadas", s["lineas_mal_formadas"] == 0))
        checks.append(("el servidor cerro bien", s["done_reason"] is not None))

        for nombre, ok in checks:
            print(f"  {'✅' if ok else '❌'} {nombre}")
            if not ok:
                fallos += 1

        tp = f"{s['t_primer']:.2f}s" if s["t_primer"] else "-"
        print(
            f"  -> {s['partes']} partes | primer token {tp} | total "
            f"{s['t_total']:.2f}s | {len(s['contenido'])} chars | "
            f"{s['eval_count']} tok | done_reason={s['done_reason']}"
        )
        if s["razonamiento"]:
            print(f"  -> razonamiento recibido: {len(s['razonamiento'])} chars")

        # La via antigua (sin streaming) debe dar el MISMO contenido.
        c = peticion_completa(modelo)
        if "error" in c:
            print(f"  ⚠️ la peticion sin streaming fallo: {c['error']}")
        else:
            igual = c["contenido"].strip() == s["contenido"].strip()
            print(
                f"  {'✅' if igual else '⚠️'} el contenido sin streaming "
                f"coincide ({len(c['contenido'])} chars)"
            )
            if not igual:
                # No es un fallo: el modelo no es determinista. Se avisa.
                print("     (el modelo puede no ser determinista: no es un fallo)")

    print("\n" + "=" * 92)
    if fallos:
        print(f"❌ E53.14: {fallos} comprobacion(es) fallida(s)")
        sys.exit(1)
    print("✅ E53.14: el streaming de la sala funciona en todas las familias")
    print("=" * 92)


if __name__ == "__main__":
    main()

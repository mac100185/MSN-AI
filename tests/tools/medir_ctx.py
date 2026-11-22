#!/usr/bin/env python3
"""¿Por que qwen3.5:4b va a 3,1 tok/s? Sospecha: num_ctx = 32768 (la cache KV
enorme) y la concurrencia de dos modelos locales en paralelo.
"""
import json
import time
import urllib.request

OLLAMA = "http://127.0.0.1:11434"

SYSTEM = (
    "Eres qwen3.5:4b, un LLM participante en una discusion grupal sobre un tema con un usuario.\n"
    "Participantes: qwen3.5:4b, minimax-m3.1-flash:cloud, llama3.2:latest.\n\n"
    "TU PAPEL EN LA DISCUSION:\n"
    "- El usuario ha lanzado una pregunta o tema.\n"
    "- Fase 1 (sin aportes previos): da tu respuesta completa y mejor.\n"
    "- Se breve: tu intervencion se lee junto a las de los demas.\n\n"
    "Responde en espanol."
)
HIST = [
    {"role": "user", "content": "equipo necesito comprender los pasos para escribir un programa de forma eficiente"},
    {"role": "assistant", "content": "[minimax-m3.1-flash:cloud]: 1) requisitos, 2) diseno modular, 3) pruebas, 4) revision."},
]
USER = "equipo necesito comprender los pasos para escribir un programa de forma eficiente y rapida"


def chat(model, think, num_predict, num_ctx, timeout=900, keep="10m"):
    body = {
        "model": model,
        "messages": [{"role": "system", "content": SYSTEM}] + HIST
        + [{"role": "user", "content": USER}],
        "stream": False,
        "options": {"num_predict": num_predict, "num_ctx": num_ctx, "temperature": 0.7},
        "keep_alive": keep,
    }
    if think is not None:
        body["think"] = think
    req = urllib.request.Request(
        OLLAMA + "/api/chat",
        data=json.dumps(body).encode(),
        headers={"Content-Type": "application/json"},
    )
    t0 = time.time()
    with urllib.request.urlopen(req, timeout=timeout) as r:
        data = json.loads(r.read().decode())
    dt = time.time() - t0
    msg = data.get("message", {})
    ev = (data.get("eval_count") or 0)
    dur = (data.get("eval_duration") or 1) / 1e9
    load = (data.get("load_duration") or 0) / 1e9
    return {
        "s": round(dt, 1),
        "load": round(load, 1),
        "c": len(msg.get("content") or ""),
        "t": len(msg.get("thinking") or ""),
        "done": data.get("done_reason"),
        "tok_s": round(ev / max(0.001, dur), 1),
        "prompt_tokens": data.get("prompt_eval_count"),
    }


def unload():
    """Descarga los modelos locales para medir en solitario."""
    for m in ("qwen3.5:4b", "llama3.2:latest"):
        try:
            body = json.dumps({"model": m, "keep_alive": 0}).encode()
            req = urllib.request.Request(
                OLLAMA + "/api/generate", data=body,
                headers={"Content-Type": "application/json"},
            )
            urllib.request.urlopen(req, timeout=30).read()
        except Exception:
            pass


CASOS = [
    ("solo, ctx=8192, think=true", "qwen3.5:4b", True, 2000, 8192, False),
    ("solo, ctx=8192, think=false", "qwen3.5:4b", False, 2000, 8192, False),
    ("solo, ctx=32768, think=true", "qwen3.5:4b", True, 2000, 32768, False),
    ("solo, ctx=4096, think=true", "qwen3.5:4b", True, 2000, 4096, False),
]

if __name__ == "__main__":
    unload()
    time.sleep(3)
    for etiqueta, model, think, npred, ctx, _ in CASOS:
        try:
            r = chat(model, think, npred, ctx)
            print(
                f"{etiqueta:32} -> total={r['s']:>7.1f}s carga={r['load']:>6.1f}s "
                f"{r['tok_s']:>6} tok/s  content={r['c']:>5} thinking={r['t']:>5} done={r['done']}",
                flush=True,
            )
        except Exception as e:
            print(f"{etiqueta:32} -> ERROR {e}", flush=True)

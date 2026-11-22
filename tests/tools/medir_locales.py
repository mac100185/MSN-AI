#!/usr/bin/env python3
"""Mide el comportamiento real de los modelos locales con el tipo de prompt
que usa la sala de expertos (system prompt largo + historial + num_predict
alto), para decidir la politica de razonamiento y de tiempo de espera.
"""
import json
import sys
import time
import urllib.request

OLLAMA = "http://127.0.0.1:11434"

SYSTEM = (
    "Eres qwen3.5:4b, un LLM participante en una discusion grupal sobre un tema con un usuario.\n"
    "Participantes: qwen3.5:4b, minimax-m3.1-flash:cloud, llama3.2:latest.\n\n"
    "TU PAPEL EN LA DISCUSION:\n"
    "- El usuario ha lanzado una pregunta o tema. Tu trabajo es ayudar al grupo a encontrar la mejor respuesta posible entre todos.\n"
    "- Lee el historial completo: distingue los mensajes del usuario de los de los demas participantes.\n"
    "- Fase 1 (sin aportes previos): da tu respuesta completa y mejor.\n"
    "- Fase 2 (ya hay aportes): no repitas lo ya dicho. Confirma lo acertado, corrige lo erroneo o impreciso y anade lo que falte. Se concreto.\n"
    "- Si discrepas, explica por que con un ejemplo concreto.\n"
    "- Puedes usar @<nombre> para dirigirte a un participante concreto.\n"
    "- Se breve: tu intervencion se lee junto a las de los demas, no en lugar de ellas.\n\n"
    "Cada respuesta se entrega de forma independiente a los demas, que pueden responderte en la siguiente ronda. Cierra tu intervencion: no esperes ni generes turnos adicionales.\n\n"
    "Responde en espanol."
)

HIST = [
    {"role": "user", "content": "equipo necesito comprender los pasos para escribir un programa de forma eficiente"},
    {"role": "assistant", "content": "[minimax-m3.1-flash:cloud]: Para escribir un programa eficiente conviene seguir estos pasos: 1) definir requisitos, 2) diseno modular, 3) pruebas automatizadas, 4) revision de codigo."},
    {"role": "assistant", "content": "[llama3.2:latest]: Agree, ademas conviene 版本 control y CI. Un ejemplo simple seria un proyecto Python con pytest."},
]

USER = "equipo necesito comprender los pasos para escribir un programa de forma eficiente y rapida"


def chat(model, think, num_predict, timeout=900):
    body = {
        "model": model,
        "messages": [{"role": "system", "content": SYSTEM}] + HIST
        + [{"role": "user", "content": USER}],
        "stream": False,
        "options": {"num_predict": num_predict, "num_ctx": 32768, "temperature": 0.7},
        "keep_alive": "10m",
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
    return {
        "model": model,
        "think": think,
        "num_predict": num_predict,
        "segundos": round(dt, 1),
        "len_content": len(msg.get("content") or ""),
        "len_thinking": len(msg.get("thinking") or ""),
        "done_reason": data.get("done_reason"),
        "eval_count": data.get("eval_count"),
        "eval_tok_s": round(
            (data.get("eval_count") or 0)
            / max(0.001, (data.get("eval_duration") or 1) / 1e9),
            1,
        ),
    }


CASOS = [
    ("qwen3.5:4b", False, 4000),
    ("qwen3.5:4b", True, 1500),
    ("qwen3.5:4b", True, 4000),
    ("llama3.2:latest", None, 4000),
    ("llama3.2:latest", None, 4000),
]

if __name__ == "__main__":
    for model, think, npred in CASOS:
        etiqueta = f"{model} think={think} num_predict={npred}"
        try:
            r = chat(model, think, npred)
            print(
                f"{etiqueta:52} -> {r['segundos']:>7} s  "
                f"content={r['len_content']:>5}  thinking={r['len_thinking']:>5}  "
                f"done={r['done_reason']}  {r['eval_tok_s']} tok/s",
                flush=True,
            )
        except Exception as e:
            print(f"{etiqueta:52} -> ERROR {e}", flush=True)

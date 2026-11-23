#!/usr/bin/env python3
"""¿Se puede acortar el razonamiento de qwen3.5:4b con una instruccion en el
system prompt, para poder MOSTRAR el razonamiento sin esperar 700 s?
"""
import json
import time
import urllib.request

OLLAMA = "http://127.0.0.1:11434"

BASE = (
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

BREVE = (
    "\n\nIMPORTANTE SOBRE TU RAZONAMIENTO: razona de forma MUY breve, como maximo "
    "40 palabras, y responde de inmediato. No elongues el razonamiento: es un "
    "debate rapido y tu respuesta es lo que importa."
)

HIST = [
    {"role": "user", "content": "equipo necesito comprender los pasos para escribir un programa de forma eficiente"},
    {"role": "assistant", "content": "[minimax-m3.1-flash:cloud]: Para escribir un programa eficiente conviene seguir estos pasos: 1) definir requisitos, 2) diseno modular, 3) pruebas automatizadas, 4) revision de codigo."},
    {"role": "assistant", "content": "[llama3.2:latest]: Ademas conviene control de versiones y CI. Un ejemplo simple seria un proyecto Python con pytest."},
]
USER = "equipo necesito comprender los pasos para escribir un programa de forma eficiente y rapida"


def chat(model, system, think, num_predict, timeout=900):
    body = {
        "model": model,
        "messages": [{"role": "system", "content": system}] + HIST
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
    return dt, len(msg.get("content") or ""), len(msg.get("thinking") or ""), data.get("done_reason")


CASOS = [
    ("con instruccion BREVE", BASE + BREVE, True, 1500),
    ("con instruccion BREVE", BASE + BREVE, True, 2500),
    ("sin instruccion", BASE, True, 1500),
]

if __name__ == "__main__":
    for etiqueta, system, think, npred in CASOS:
        try:
            dt, c, t, done = chat("qwen3.5:4b", system, think, npred)
            print(
                f"{etiqueta:24} num_predict={npred:<5} -> {dt:>7.1f} s  "
                f"content={c:>5}  thinking={t:>5}  done={done}",
                flush=True,
            )
        except Exception as e:
            print(f"{etiqueta:24} num_predict={npred:<5} -> ERROR {e}", flush=True)

#!/usr/bin/env python3
"""Mide CUANTO se espera hoy en la sala de expertos (sin streaming).

Por que: antes de decidir si merece la pena convertir la sala a
streaming, hace falta saber CUANTO se espera de verdad y en que
proporción de los turnos se paga de más (el turno que se come el
presupuesto razonando).

Este script mide, por modelo de la nube y por presupuesto:

  - el tiempo hasta el PRIMER token (cuanto se ve que "piensa")
  - el tiempo TOTAL del turno
  - los tokens generados y su desglose (razonamiento / respuesta)
  - si la respuesta LLEGO y si se CORTÓ

Y separa los turnos en dos familias:
  - los que RESPONDEN (el caso normal): ahi el streaming no ahorra
    tiempo, solo cambia como se ve.
  - los que se COMEN el presupuesto (el caso patologico): ahi el corte
    temprano (que necesita streaming) ahorra una parte.

Uso: python3 tests/tools/medir_espera_sala.py [modelo ...]
"""
# pyright: reportExplicitAny=false, reportUnknownVariableType=false, reportUnknownArgumentType=false, reportUnknownMemberType=false, reportUnknownParameterType=false, reportMissingParameterType=false, reportMissingTypeArgument=false, reportAny=false, reportImplicitStringConcatenation=false, reportUnusedCallResult=false, reportUnusedVariable=false, reportUnusedImport=false

import json
import sys
import time
import urllib.error
import urllib.request
from typing import Any

# El JSON del servidor: valores de cualquier tipo (texto, numero, null).
Json = dict[str, Any]


def leer_json(linea: bytes) -> Json:
    """Lee una linea JSON del servidor con el TIPO ya puesto.

    Sin esto, `json.loads` devuelve `Any` y el analizador se queja en cada
    uso (decenas de avisos que tapaban los problemas de verdad). Aqui el
    tipo se declara UNA vez.
    """
    return json.loads(linea)


def leer_tags() -> Json:
    """La lista de modelos del servidor, ya tipada."""
    return json.load(urllib.request.urlopen(f"{OLLAMA}/api/tags", timeout=20))
OLLAMA = "http://127.0.0.1:11434"

# Lo que la app usa por defecto: maxTokens (4000) duplicado para los
# modelos que razonan.
PRESUPUESTO_DEFAULT = 8000

# Las preguntas de la sala: un tema que hace razonar (codigo) y otro
# corto (para ver el caso normal).
PREGUNTAS = {
    "codigo": (
        "Necesito una pagina web de un juego de billar en UN solo archivo "
        "`billar.html` con HTML, CSS y JavaScript: mesa, bolas, taco, modo 1 "
        "jugador contra la IA, modo 2 jugadores, y las reglas de Bola 8 y "
        "Bola 9. Entrega el archivo COMPLETO."
    ),
    "corto": "En una frase: que es un prompt efectivo?",
}


def pedir(
    modelo: str,
    pregunta: str,
    num_predict: int,
    think: bool | None = True,
    timeout: int = 1800,
) -> Json:
    cuerpo: Json = {
        "model": modelo,
        "messages": [
            {
                "role": "system",
                "content": (
                    "Eres un experto en programacion web. Respondes en espanol "
                    "con codigo completo y funcional."
                ),
            },
            {"role": "user", "content": pregunta},
        ],
        "stream": True,
        "options": {
            "num_predict": num_predict,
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
    t_primer: float | None = None
    razon = resp = 0
    done_reason: str | None = None
    eval_count = 0
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            for linea in r:
                if not linea.strip():
                    continue
                try:
                    d: Json = leer_json(linea)
                except json.JSONDecodeError:
                    continue
                if d.get("error"):
                    return {"error": str(d["error"])}
                msg: Json = d.get("message") or {}
                if msg.get("thinking"):
                    if t_primer is None:
                        t_primer = time.monotonic() - t0
                    razon += len(str(msg["thinking"]))
                if msg.get("content"):
                    if t_primer is None:
                        t_primer = time.monotonic() - t0
                    resp += len(str(msg["content"]))
                if d.get("done"):
                    done_reason = str(d.get("done_reason") or "") or None
                    eval_count = d.get("eval_count") or 0
                    break
    except urllib.error.URLError as e:
        return {"error": f"red: {e}"}
    except TimeoutError:
        return {"error": "timeout"}

    total = time.monotonic() - t0
    # El umbral del corte temprano de la app: 70 % del presupuesto.
    UMBRAL = 0.7 * num_predict
    tok_razon = round(razon / 4.3)  # el factor del razonamiento
    # Donde habria cortado el stream (si el modelo sigue razonando).
    t_corte: float | None = None
    if resp == 0 and tok_razon >= UMBRAL:
        # Proporcional: el corte ocurre al llegar al 70 % de los tokens.
        t_corte = total * 0.7

    return {
        "s_total": round(total, 1),
        "t_primer": round(t_primer, 1) if t_primer else None,
        "razon": razon,
        "resp": resp,
        "tok_razon": tok_razon,
        "done": done_reason,
        "eval_count": eval_count,
        "llego": bool(resp),
        "cortada": done_reason == "length",
        "t_corte": round(t_corte, 1) if t_corte else None,
    }


def main():
    args = sys.argv[1:]
    tags: Json = leer_tags()
    disponibles: list[str] = [str(m["name"]) for m in tags.get("models", [])]
    modelos = args or [m for m in disponibles if m.endswith(("-cloud", ":cloud"))]

    print("=" * 100)
    print("MEDICION: cuanto se espera hoy en la sala (sin streaming)")
    print("=" * 100)
    print(
        "  El corte temprano (que NECESITA streaming) solo puede ayudar en los\n"
        "  turnos que se comen el presupuesto. Los demas no ahorran tiempo:\n"
        "  solo cambian como se ven.\n"
    )

    for m in modelos:
        print(f"\n### {m}")
        for etiqueta, pregunta in PREGUNTAS.items():
            r = pedir(m, pregunta, PRESUPUESTO_DEFAULT)
            if "error" in r:
                print(f"  [{etiqueta}] ERROR {r['error']}")
                continue
            tp = f"{r['t_primer']:.1f}s" if r["t_primer"] else "-"
            print(
                f"  [{etiqueta}] total {r['s_total']:>6}s | primer token {tp:>7} | "
                f"razon {r['tok_razon']:>5} tok | resp {r['resp']:>6} chars | "
                f"{r['done']}"
            )
            if r["t_corte"]:
                print(
                    f"     -> con corte temprano: {r['t_corte']}s "
                    f"(se ahorran {r['s_total'] - r['t_corte']:.1f}s, "
                    f"{(r['s_total'] - r['t_corte']) / r['s_total'] * 100:.0f} %)"
                )
            elif r["llego"]:
                print(
                    "     -> el turno respondo: el streaming NO ahorra tiempo, "
                    "solo lo hace ver en vivo"
                )


if __name__ == "__main__":
    main()

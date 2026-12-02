#!/usr/bin/env python3
"""Aisla el coste del modo debate de la CONTENCION de CPU.

Por que: la primera medicion dio un resultado Contra-intuitivo (por
turnos fue MAS rapido). La causa probable: en paralelo, los modelos
LOCALES compiten por la CPU y cada uno va mas lento; en serie, cada uno
tiene la CPU para si.

Aqui se separan las dos cosas:

  - NUBE sola (sin competencia de CPU): mide el coste PURO del debate.
  - LOCAL solo: mide el efecto de la contencion de CPU.

Ademas se comprueba si el modo debate ROMPE el contexto (el ultimo
participante recibe las respuestas ajenas y puede no caber).

Uso: python3 tests/tools/medir_debate_aislado.py
"""
# pyright: reportExplicitAny=false, reportUnknownVariableType=false, reportUnknownArgumentType=false, reportUnknownMemberType=false, reportUnknownParameterType=false, reportMissingParameterType=false, reportMissingTypeArgument=false, reportAny=false, reportImplicitStringConcatenation=false, reportUnusedCallResult=false, reportUnusedVariable=false, reportUnusedImport=false

import concurrent.futures
import json
import time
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

PREGUNTA_CORTA = "En dos frases: que es un prompt efectivo?"
PREGUNTA_CODIGO = (
    "Escribe una funcion de Python que sume dos numeros y explica el "
    "razonamiento paso a paso."
)


def pedir(
    modelo: str,
    mensajes: list[Json],
    num_predict: int = 4000,
    num_ctx: int = 8192,
    timeout: int = 2400,
) -> Json:
    cuerpo: Json = {
        "model": modelo,
        "messages": mensajes,
        "stream": True,
        "options": {
            "num_predict": num_predict,
            "num_ctx": num_ctx,
            "temperature": 0.7,
        },
    }
    req = urllib.request.Request(
        f"{OLLAMA}/api/chat",
        data=json.dumps(cuerpo).encode(),
        headers={"Content-Type": "application/json"},
    )
    t0 = time.monotonic()
    resp = ""
    done_reason = None
    prompt_tokens = 0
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
                    return {"error": d["error"]}
                msg: Json = d.get("message") or {}
                resp += msg.get("content") or ""
                if d.get("done"):
                    done_reason = d.get("done_reason")
                    prompt_tokens = d.get("prompt_eval_count") or 0
                    eval_count = d.get("eval_count") or 0
                    break
    except Exception as e:  # noqa: BLE001
        return {"error": f"{type(e).__name__}: {e}"}

    return {
        "s": round(time.monotonic() - t0, 1),
        "resp": resp,
        "done": done_reason,
        "prompt_tokens": prompt_tokens,
        "eval_count": eval_count,
    }


def medir(modelos, debate, num_predict=4000, num_ctx=8192, pregunta=PREGUNTA_CORTA):
    """Una ronda. debate=True: cada uno ve las respuestas anteriores."""
    base = [{"role": "user", "content": pregunta}]

    if not debate:
        t0 = time.monotonic()
        with concurrent.futures.ThreadPoolExecutor() as ex:
            futuros = [ex.submit(pedir, m, base, num_predict, num_ctx) for m in modelos]
            res = [f.result() for f in futuros]
        return round(time.monotonic() - t0, 1), res

    t0 = time.monotonic()
    res = []
    hilo = list(base)
    for m in modelos:
        r = pedir(m, list(hilo), num_predict, num_ctx)
        res.append(r)
        if "error" not in r and r["resp"]:
            hilo = base + [
                {"role": "assistant", "content": r["resp"]},
                {
                    "role": "user",
                    "content": "Mejora lo que puedas having en cuenta lo anterior.",
                },
            ]
    return round(time.monotonic() - t0, 1), res


def main():
    tags: Json = leer_tags()
    disponibles: list[str] = [str(m["name"]) for m in tags.get("models", [])]
    nube = [m for m in disponibles if m.endswith(("-cloud", ":cloud"))]
    local = [m for m in disponibles if ":cloud" not in m]

    print("=" * 96)
    print("AISLAMIENTO: coste del debate frente a contencion de CPU")
    print("=" * 96)

    # --- 1) NUBE: el coste PURO del debate (sin competencia de CPU) ---
    if len(nube) >= 2:
        print("\n### NUBE (2 modelos): el coste real del modo debate")
        print("  (sin locales, no hay contencion de CPU)")
        t_par, r_par = medir(nube[:2], debate=False)
        t_deb, r_deb = medir(nube[:2], debate=True)
        for m, r in zip(nube[:2], r_par):
            print(f"    paralelo {m}: {r.get('s')}s resp {len(r.get('resp', ''))}")
        for m, r in zip(nube[:2], r_deb):
            print(
                f"    debate   {m}: {r.get('s')}s resp {len(r.get('resp', ''))} "
                f"prompt {r.get('prompt_tokens')} tok"
            )
        print(f"  PARALELO: {t_par}s | DEBATE: {t_deb}s | diferencia {t_deb - t_par:+.1f}s")

        # El contexto del ultimo en modo debate.
        ultimo = r_deb[-1]
        if "error" not in ultimo:
            print(
                f"  El ultimo participante recibio un prompt de "
                f"{ultimo['prompt_tokens']} tokens (done={ultimo['done']})."
            )

    # --- 2) LOCAL: el efecto de la contencion de CPU ---
    if len(local) >= 2:
        print("\n### LOCAL (2 modelos): contencion de CPU")
        print("  (los dos compiten por la CPU cuando van en paralelo)")
        modelos = local[:2]
        t_par, r_par = medir(modelos, debate=False, num_predict=1000)
        t_deb, r_deb = medir(modelos, debate=True, num_predict=1000)
        for m, r in zip(modelos, r_par):
            print(f"    paralelo {m}: {r.get('s')}s resp {len(r.get('resp', ''))}")
        for m, r in zip(modelos, r_deb):
            print(f"    debate   {m}: {r.get('s')}s resp {len(r.get('resp', ''))}")
        print(f"  PARALELO: {t_par}s | DEBATE: {t_deb}s | diferencia {t_deb - t_par:+.1f}s")

    # --- 3) El debate rompe el contexto? ---
    if nube:
        print("\n### EL DEBATE ROMPE EL CONTEXTO?")
        print("  (3 modelos cloud, cada uno ve a los anteriores, contexto 8192)")
        t_par, r_par = medir(nube[:3], debate=False, num_predict=8000)
        t_deb, r_deb = medir(nube[:3], debate=True, num_predict=8000)
        print(f"  PARALELO: {t_par}s | DEBATE: {t_deb}s")
        for m, r in zip(nube[:3], r_deb):
            if "error" in r:
                print(f"    {m}: ERROR {r['error']}")
            else:
                print(
                    f"    {m}: prompt {r['prompt_tokens']:>5} tok | "
                    f"eval {r['eval_count']:>5} tok | done {r['done']} | "
                    f"resp {len(str(r['resp'])):>6} chars"
                )

    print("\n" + "=" * 96)


if __name__ == "__main__":
    main()

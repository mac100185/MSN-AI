#!/usr/bin/env python3
"""Añade la clave chat.ai_reasoning a los 22 idiomas.

El bloque de razonamiento plegado usa dos etiquetas distintas:
  - "IA está pensando"  -> mientras el modelo genera (camino con streaming)
  - "Razonamiento"       -> cuando el mensaje ya está completo (sin streaming)
"""
import collections
import json
import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))

T = {
    "ar": {"chat.ai_reasoning": "الاستدلال"},
    "ay": {"chat.ai_reasoning": "Yachay"},
    "bn": {"chat.ai_reasoning": "যুক্তিবিদ্যা"},
    "de": {"chat.ai_reasoning": "Schlussfolgern"},
    "en": {"chat.ai_reasoning": "Reasoning"},
    "es": {"chat.ai_reasoning": "Razonamiento"},
    "fr": {"chat.ai_reasoning": "Raisonnement"},
    "hi": {"chat.ai_reasoning": "तर्क"},
    "id": {"chat.ai_reasoning": "Penalaran"},
    "ja": {"chat.ai_reasoning": "推論"},
    "ko": {"chat.ai_reasoning": "추론"},
    "mr": {"chat.ai_reasoning": "तर्कशक्ती"},
    "pa": {"chat.ai_reasoning": "ਤਰਕ"},
    "pt": {"chat.ai_reasoning": "Raciocínio"},
    "qu": {"chat.ai_reasoning": "Yuyay"},
    "ru": {"chat.ai_reasoning": "Рассуждение"},
    "ta": {"chat.ai_reasoning": "சிந்தனை"},
    "te": {"chat.ai_reasoning": "మననం"},
    "tr": {"chat.ai_reasoning": "Akıl yürütme"},
    "ur": {"chat.ai_reasoning": "استدلال"},
    "vi": {"chat.ai_reasoning": "Suy luận"},
    "zh": {"chat.ai_reasoning": "推理"},
}


def set_nested(d, path, value):
    parts = path.split(".")
    cur = d
    for p in parts[:-1]:
        cur = cur.setdefault(p, {})
    cur[parts[-1]] = value


def main():
    lang_dir = os.path.join(ROOT, "lang")
    for fname in sorted(os.listdir(lang_dir)):
        if not fname.endswith(".json") or fname == "index.json":
            continue
        code = fname[:-5]
        if code not in T:
            print(f"  AVISO: sin traduccion para {code}")
            continue
        path = os.path.join(lang_dir, fname)
        with open(path, encoding="utf-8") as f:
            data = json.load(f, object_pairs_hook=collections.OrderedDict)
        for key, value in T[code].items():
            set_nested(data, key, value)
        with open(path, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
            f.write("\n")
        print(f"  OK {fname}")


if __name__ == "__main__":
    main()

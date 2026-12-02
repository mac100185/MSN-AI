#!/usr/bin/env python3
"""
Anade la clave "chat_header.prompt_model_name" a los 22 idiomas.

Por que (E57): al exportar o imprimir una sala de expertos, el system
prompt salia con los marcadores SIN resolver ("Eres {{MODEL_NAME}}..."),
que no le dicen nada a quien lee el archivo. Ahora {{MODEL_NAME}} se
sustituye por una nota que explica lo que significa.

Uso: python3 tests/tools/update_prompt_model_name_i18n.py
"""
import collections
import json
import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
LANG = os.path.join(ROOT, "lang")

# El texto explica que el nombre cambia segun el participante que contesta.
TEXTO = {
    "es": "el nombre del participante que responde",
    "en": "the name of the participant who is answering",
    "ar": "اسم المشارك الذي يجيب",
    "ay": "ichuq participanti llapan",
    "bn": "উত্তর দেওয়া অংশগ্রহণকারীর নাম",
    "de": "der Name des antwortenden Teilnehmers",
    "fr": "le nom du participant qui répond",
    "hi": "उत्तर देने वाले प्रतिभागी का नाम",
    "id": "nama peserta yang menjawab",
    "ja": "回答する参加者の名前",
    "ko": "응답하는 참가자의 이름",
    "mr": "उत्तर देणाऱ्या सहभागीचे नाव",
    "pa": "ਨਾਮ ਦੇਣ ਵਾਲੇ ਭਾਗੀਦਾਰ ਦਾ ਨਾਮ",
    "pt": "o nome do participante que está respondendo",
    "qu": "llapanmanta paqarisqa participanti",
    "ru": "имя участника, который отвечает",
    "ta": "பதிலளிக்கும் பங்கேற்பாளரின் பெயர்",
    "te": "సమాధానం ఇస్తున్న పాల్గొనేవారి పేరు",
    "tr": "yanıt veren katılımcının adı",
    "ur": "جواب دینے والے شرکاء کا نام",
    "vi": "tên của người tham gia đang trả lời",
    "zh": "正在回答的参与者名称",
}


def main():
    cambios = 0
    for nombre in sorted(os.listdir(LANG)):
        if not nombre.endswith(".json") or nombre == "index.json":
            continue
        codigo = nombre[:2]
        if codigo not in TEXTO:
            print(f"  ⚠️  {nombre}: sin traduccion, se salta")
            continue
        ruta = os.path.join(LANG, nombre)
        with open(ruta, encoding="utf-8") as f:
            datos = json.load(f, object_pairs_hook=collections.OrderedDict)

        cabecera = datos.setdefault("chat_header", collections.OrderedDict())
        anterior = cabecera.get("prompt_model_name")
        cabecera["prompt_model_name"] = TEXTO[codigo]

        with open(ruta, "w", encoding="utf-8") as f:
            json.dump(datos, f, ensure_ascii=False, indent=2)
            f.write("\n")

        if anterior != TEXTO[codigo]:
            cambios += 1
            estado = "actualizado"
        else:
            estado = "sin cambios"
        print(f"  ✅ {nombre}: {estado}")

    print(f"\n  {cambios} ficheros actualizados.")


if __name__ == "__main__":
    main()

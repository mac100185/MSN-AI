#!/usr/bin/env python3
"""
Anade las claves de la cabecera de chat (exportar / imprimir) a los 22 idiomas:

  chat_header.model
  chat_header.participants
  chat_header.date

Con esto la cabecera del chat individual indica el modelo con el que se
converso (antes salia vacio y habia que anotarlo a mano en el archivo
exportado) y la de la sala indica los participantes.
"""
import json
import collections
import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))

T = {
    "es": {
        "model": "Modelo",
        "participants": "Participantes",
        "date": "Fecha",
    },
    "en": {
        "model": "Model",
        "participants": "Participants",
        "date": "Date",
    },
    "ar": {
        "model": "النموذج",
        "participants": "المشاركون",
        "date": "التاريخ",
    },
    "ay": {
        "model": "Modelo",
        "participants": "Participantes",
        "date": "Fecha",
    },
    "bn": {
        "model": "মডেল",
        "participants": "অংশগ্রহণকারী",
        "date": "তারিখ",
    },
    "de": {
        "model": "Modell",
        "participants": "Teilnehmer",
        "date": "Datum",
    },
    "fr": {
        "model": "Modèle",
        "participants": "Participants",
        "date": "Date",
    },
    "hi": {
        "model": "मॉडल",
        "participants": "प्रतिभागी",
        "date": "तिथि",
    },
    "id": {
        "model": "Model",
        "participants": "Peserta",
        "date": "Tanggal",
    },
    "ja": {
        "model": "モデル",
        "participants": "参加者",
        "date": "日付",
    },
    "ko": {
        "model": "모델",
        "participants": "참석자",
        "date": "날짜",
    },
    "mr": {
        "model": "मॉडेल",
        "participants": "सहभागी",
        "date": "तारीख",
    },
    "pa": {
        "model": "ਮਾਡਲ",
        "participants": "ਭਾਗੀਦਾਰ",
        "date": "ਮਿਤੀ",
    },
    "pt": {
        "model": "Modelo",
        "participants": "Participantes",
        "date": "Data",
    },
    "qu": {
        "model": "Modelo",
        "participants": "Participantes",
        "date": "Pachakuy",
    },
    "ru": {
        "model": "Модель",
        "participants": "Участники",
        "date": "Дата",
    },
    "ta": {
        "model": "மாதிரி",
        "participants": "பங்கேற்பாளர்கள்",
        "date": "தேதி",
    },
    "te": {
        "model": "మోడల్",
        "participants": "పాల్గొள్ళేవారు",
        "date": "తేదీ",
    },
    "tr": {
        "model": "Model",
        "participants": "Katılımcılar",
        "date": "Tarih",
    },
    "ur": {
        "model": "ماڈل",
        "participants": "شرکاء",
        "date": "تاریخ",
    },
    "vi": {
        "model": "Mô hình",
        "participants": "Thành viên",
        "date": "Ngày",
    },
    "zh": {
        "model": "模型",
        "participants": "参与者",
        "date": "日期",
    },
}


def main():
    files = sorted(
        f
        for f in os.listdir(os.path.join(ROOT, "lang"))
        if f.endswith(".json") and f != "index.json"
    )
    changed = 0
    for f in files:
        code = f[:-5]
        if code not in T:
            raise SystemExit(f"Falta traduccion para {code}")
        path = os.path.join(ROOT, "lang", f)
        with open(path, encoding="utf-8") as fh:
            data = json.load(fh, object_pairs_hook=collections.OrderedDict)

        header = data.setdefault("chat_header", collections.OrderedDict())
        for k in ("model", "participants", "date"):
            header[k] = T[code][k]

        with open(path, "w", encoding="utf-8") as fh:
            json.dump(data, fh, ensure_ascii=False, indent=2)
            fh.write("\n")
        changed += 1

    print(f"Idiomas actualizados: {changed}")
    print("Claves anadidas: chat_header.model, chat_header.participants, chat_header.date")


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""
Anade la clave de la ronda E38 en los 22 idiomas.

Nueva (dentro de la seccion "chat"):
  response_repetition  (el modelo se metio en un bucle de repeticion y la
                       respuesta se corto en ese punto)

Las claves se escriben DENTRO del objeto "chat": la funcion t() de la app
resuelve "chat.response_repetition" como
translations["chat"]["response_repetition"].
"""
import json
import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))

T = {
    "es": {
        "response_repetition": "El modelo repitió la misma palabra muchas veces seguidas: la respuesta se cortó en ese punto.",
    },
    "en": {
        "response_repetition": "The model repeated the same word many times in a row: the answer was cut at that point.",
    },
    "ar": {
        "response_repetition": "كرر النموذج الكلمة نفسها مرات عديدة متتالية: قُطعت الإجابة عند تلك النقطة.",
    },
    "ay": {
        "response_repetition": "El modelo kullaq lluqsimuyk'arqa achka kutikipas ruraykaspas: chayllapi chaypunchaw qillqa t'urak.",
    },
    "bn": {
        "response_repetition": "মডেলটি একই শব্দ বারবার বলেছে: উত্তরটি সেই জায়গায় কেটে দেওয়া হয়েছে।",
    },
    "de": {
        "response_repetition": "Das Modell hat dasselbe Wort viele Male hintereinander wiederholt: die Antwort wurde an dieser Stelle abgeschnitten.",
    },
    "fr": {
        "response_repetition": "Le modèle a répété le même mot de nombreuses fois d'affilée : la réponse a été coupée à cet endroit.",
    },
    "hi": {
        "response_repetition": "मॉडल ने एक ही शब्द कई बार लगातार दोहराया: उत्तर उसी जगह पर काट दिया गया।",
    },
    "id": {
        "response_repetition": "Model mengulang kata yang sama berkali-kali berturut-turut: jawaban dipotong di titik itu.",
    },
    "ja": {
        "response_repetition": "モデルが同じ言葉を何度も繰り返しました。その点で回答を打ち切っています。",
    },
    "ko": {
        "response_repetition": "모델이 같은 말을 여러 번 연속으로 반복했습니다. 그 지점에서 응답을 잘랐습니다.",
    },
    "mr": {
        "response_repetition": "मॉडेलने तेच शब्द सतत वार-वार पुन्हा म्हणाला: उत्तर त्या ठिकाणी कापून टाकले गेले आहे.",
    },
    "pa": {
        "response_repetition": "ਮਾਡਲ ਨੇ ਇੱਕੋ ਸ਼ਬਦ ਕਈ ਵਾਰ ਲਗਾਤਾਰ ਦੁਹਰਾਇਆ: ਜਵਾਬ ਉੱਥੇ ਕੱਟ ਦਿੱਤਾ ਗਿਆ।",
    },
    "pt": {
        "response_repetition": "O modelo repetiu a mesma palavra muitas vezes seguidas: a resposta foi cortada nesse ponto.",
    },
    "qu": {
        "response_repetition": "El modelo kullaqmanta llamk'achkan achka kutikipas ruraykaspas: chayllapi chaypunchaw qillqa t'urak.",
    },
    "ru": {
        "response_repetition": "Модель много раз подряд повторила одно и то же слово: ответ обрезан в этом месте.",
    },
    "ta": {
        "response_repetition": "மாதிரி தொடர்ந்து பல முறை ஒரே சொல்லை மீண்டும் மீண்டும் சொன்னது: அப்போதே பதில் வெட்டப்பட்டது.",
    },
    "te": {
        "response_repetition": "మోడల్ అదే పదాన్ని వరుసగా పలుమార్లు పునరావైంది: సమాధానం అక్కడే కత్తిరేయబడింది.",
    },
    "tr": {
        "response_repetition": "Model aynı kelimeyi art arda defalarca tekrarladı: yanıt o noktada kesildi.",
    },
    "ur": {
        "response_repetition": "ماڈل نے ایک ہی لفظ بار بار دہرایا: جواب اسی نقطے پر کاٹ دیا گیا۔",
    },
    "vi": {
        "response_repetition": "Mô hình lặp lại cùng một từ rất nhiều lần liên tiếp: câu trả lời bị cắt tại đó.",
    },
    "zh": {
        "response_repetition": "模型连续多次重复同一个词：回答在该处被截断。",
    },
}


def aplicar(idioma, claves):
    """Escribe las claves dentro del objeto 'chat' de cada idioma."""
    ruta = os.path.join(ROOT, "lang", idioma + ".json")
    with open(ruta, encoding="utf-8") as f:
        datos = json.load(f)
    chat = datos.setdefault("chat", {})
    cambiados = []
    for clave in claves:
        nuevo = claves[clave]
        if chat.get(clave) != nuevo:
            chat[clave] = nuevo
            cambiados.append(clave)
    with open(ruta, "w", encoding="utf-8") as f:
        json.dump(datos, f, ensure_ascii=False, indent=2)
        f.write("\n")
    return cambiados


def main():
    for idioma, claves in T.items():
        cambiados = aplicar(idioma, claves)
        estado = "sin cambios" if not cambiados else ", ".join(sorted(cambiados))
        print(f"{idioma}: {estado}")


if __name__ == "__main__":
    main()

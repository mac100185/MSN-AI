#!/usr/bin/env python3
"""
Anade las claves del aviso de espera larga a los 22 idiomas.

Por que (E58): el aviso decia el TIEMPO MAXIMO de espera (que en los
modelos cloud que razonan son 12 minutos) y la respuesta llegaba en 20
segundos. Ahora hay tres claves:

  - long_wait_minutes : se sabe la velocidad del modelo (esperado > 90 s)
  - long_wait_seconds : se sabe la velocidad y la espera es corta
  - long_wait_max     : no se sabe la velocidad todavia (el primer turno):
                         se dice el MAXIMO, que es la verdad

Los marcadores tienen que coincidir en los 22 idiomas (lo comprueba
test_qa_inventario.js).

Uso: python3 tests/tools/update_long_wait_i18n.py
"""
import collections
import json
import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
LANG = os.path.join(ROOT, "lang")

MINUTOS = {
    "es": "Con este modelo esto puede tardar unos {minutes} minutos. Puedes detenerlo con el botón rojo.",
    "en": "With this model this can take about {minutes} minutes. You can stop it with the red button.",
    "ar": "مع هذا النموذج قد يستغرق الأمر نحو {minutes} دقيقة. يمكنك إيقافه بالزر الأحمر.",
    "ay": "Con este modelo esto puede tardar unos {minutes} minutos. Puedes detenerlo con el botón rojo.",
    "bn": "এই মডেলে প্রায় {minutes} মিনিট সময় লাগতে পারে। লাল বোতামে থামাতে পারেন।",
    "de": "Mit diesem Modell kann es etwa {minutes} Minuten dauern. Du kannst es mit dem roten Knopf stoppen.",
    "fr": "Avec ce modèle, cela peut prendre environ {minutes} minutes. Tu peux l'arrêter avec le bouton rouge.",
    "hi": "इस मॉडल में लगभग {minutes} मिनट लग सकते हैं। आप इसे लाल बटन से रोक सकते हैं।",
    "id": "Dengan model ini mungkin memerlukan sekitar {minutes} menit. Anda bisa menghentikannya dengan tombol merah.",
    "ja": "このモデルでは約 {minutes} 分かかることがあります。赤いボタンで停止できます。",
    "ko": "이 모델은 약 {minutes}분이 걸릴 수 있습니다. 빨간 버튼으로 중단할 수 있습니다.",
    "mr": "या मॉडेलसाठी अंदाजे {minutes} मिनिटे लागू शकते. लाल बटणाने थांबवता येते.",
    "pa": "ਇਸ ਮਾਡਲ ਲਈ ਲਗਭਗ {minutes} ਮਿੰਟ ਲੱਗ ਸਕਦੇ ਹਨ। ਤੁਸੀਂ ਲਾਲ ਬਟਨ ਨਾਲ ਰੋਕ ਸਕਦੇ ਹੋ।",
    "pt": "Com este modelo, pode levar cerca de {minutes} minutos. Pode parar com o botão vermelho.",
    "qu": "Kay modelo chayqa, achka qamk'araman wikchay {minutes} minuta raykunki. Puka q'illapiwanak raqchaspaq atikunki.",
    "ru": "С этой моделью это может занять около {minutes} минут. Остановить можно красной кнопкой.",
    "ta": "இந்த மாதிரியில் சுமார் {minutes} நிமிடங்கள் ஆகலாம். சிவப்பு பொத்தானைத் தொட்டு நிறுத்தலாம்.",
    "te": "ఈ మోడల్‌కు సుమారు {minutes} నిమిషాలు పడవచ్చు. ఎరుపు బటన్‌తో ఆపవచ్చు.",
    "tr": "Bu model yaklaşık {minutes} dakika sürebilir. Kırmızı düğmeyle durdurabilirsiniz.",
    "ur": "اس ماڈل میں تقریباً {minutes} منٹ لگ سکتے ہیں۔ آپ سرخ بٹن سے روک سکتے ہیں۔",
    "vi": "Với mô hình này có thể mất khoảng {minutes} phút. Bạn có thể dừng bằng nút đỏ.",
    "zh": "这个模型大约需要 {minutes} 分钟。你可以按红色按钮停止。",
}

SEGUNDOS = {
    "es": "Con este modelo esto puede tardar unos {seconds} segundos. Puedes detenerlo con el botón rojo.",
    "en": "With this model this can take about {seconds} seconds. You can stop it with the red button.",
    "ar": "مع هذا النموذج قد يستغرق الأمر نحو {seconds} ثانية. يمكنك إيقافه بالزر الأحمر.",
    "ay": "Con este modelo esto puede tardar unos {seconds} segundos. Puedes detenerlo con el botón rojo.",
    "bn": "এই মডেলে প্রায় {seconds} সেকেন্ড সময় লাগতে পারে। লাল বোতামে থামাতে পারেন।",
    "de": "Mit diesem Modell kann es etwa {seconds} Sekunden dauern. Du kannst es mit dem roten Knopf stoppen.",
    "fr": "Avec ce modèle, cela peut prendre environ {seconds} secondes. Tu peux l'arrêter avec le bouton rouge.",
    "hi": "इस मॉडल में लगभग {seconds} सेकंड लग सकते हैं। आप इसे लाल बटन से रोक सकते हैं।",
    "id": "Dengan model ini mungkin memerlukan sekitar {seconds} detik. Anda bisa menghentikannya dengan tombol merah.",
    "ja": "このモデルでは約 {seconds} 秒かかることがあります。赤いボタンで停止できます。",
    "ko": "이 모델은 약 {seconds}초가 걸릴 수 있습니다. 빨간 버튼으로 중단할 수 있습니다.",
    "mr": "या मॉडेलसाठी अंदाजे {seconds} सेकंद लागू शकते. लाल बटणाने थांबवता येते.",
    "pa": "ਇਸ ਮਾਡਲ ਲਈ ਲਗਭਗ {seconds} ਸਕਿੰਟ ਲੱਗ ਸਕਦੇ ਹਨ। ਲਾਲ ਬਟਨ ਨਾਲ ਰੋਕ ਸਕਦੇ ਹੋ।",
    "pt": "Com este modelo, pode levar cerca de {seconds} segundos. Pode parar com o botão vermelho.",
    "qu": "Kay modelo chayqa, achka qamk'araman wikchay {seconds} segundu raykunki. Puka q'illapiwanak raqchaspaq atikunki.",
    "ru": "С этой моделью это может занять около {seconds} секунд. Остановить можно красной кнопкой.",
    "ta": "இந்த மாதிரியில் சுமார் {seconds} விநாடிகள் ஆகலாம். சிவப்பு பொத்தானைத் தொட்டு நிறுத்தலாம்.",
    "te": "ఈ మోడల్‌కు సుమారు {seconds} సెకన్లు పడవచ్చు. ఎరుపు బటన్‌తో ఆపవచ్చు.",
    "tr": "Bu model yaklaşık {seconds} saniye sürebilir. Kırmızı düğmeyle durdurabilirsiniz.",
    "ur": "اس ماڈل میں تقریباً {seconds} سیکنڈ لگ سکتے ہیں۔ آپ سرخ بٹن سے روک سکتے ہیں۔",
    "vi": "Với mô hình này có thể mất khoảng {seconds} giây. Bạn có thể dừng bằng nút đỏ.",
    "zh": "这个模型大约需要 {seconds} 秒。你可以按红色按钮停止。",
}

MAXIMO = {
    "es": "Con este modelo esto puede tardar HASTA {minutes} minutos. Puedes detenerlo con el botón rojo.",
    "en": "With this model this can take UP TO {minutes} minutes. You can stop it with the red button.",
    "ar": "مع هذا النموذج قد يستغرق الأمر حتى {minutes} دقيقة كحد أقصى. يمكنك إيقافه بالزر الأحمر.",
    "ay": "Con este modelo esto puede tardar HASTA {minutes} minutos. Puedes detenerlo con el botón rojo.",
    "bn": "এই মডেলে সর্বোচ্চ {minutes} মিনিট সময় লাগতে পারে। লাল বোতামে থামাতে পারেন।",
    "de": "Mit diesem Modell kann es BIS ZU {minutes} Minuten dauern. Du kannst es mit dem roten Knopf stoppen.",
    "fr": "Avec ce modèle, cela peut prendre JUSQU'À {minutes} minutes. Tu peux l'arrêter avec le bouton rouge.",
    "hi": "इस मॉडल में अधिकतम {minutes} मिनट लग सकते हैं। आप इसे लाल बटन से रोक सकते हैं।",
    "id": "Dengan model ini mungkin memerlukan paling lama {minutes} menit. Anda bisa menghentikannya dengan tombol merah.",
    "ja": "このモデルでは最大 {minutes} 分かかることがあります。赤いボタンで停止できます。",
    "ko": "이 모델은 최대 {minutes}분이 걸릴 수 있습니다. 빨간 버튼으로 중단할 수 있습니다.",
    "mr": "या मॉडेलसाठी जास्त {minutes} मिनिटे लागू शकते. लाल बटणाने थांबवता येते.",
    "pa": "ਇਸ ਮਾਡਲ ਲਈ ਵੱਧ ਤੋਂ {minutes} ਮਿੰਟ ਲੱਗ ਸਕਦੇ ਹਨ। ਲਾਲ ਬਟਨ ਨਾਲ ਰੋਕ ਸਕਦੇ ਹੋ।",
    "pt": "Com este modelo, pode levar até {minutes} minutos. Pode parar com o botão vermelho.",
    "qu": "Kay modelo chayqa, hatun llapanchanakamu {minutes} minuta raykullam. Puka q'illapiwanak raqchaspaq atikunki.",
    "ru": "С этой моделью это может занять до {minutes} минут. Остановить можно красной кнопкой.",
    "ta": "இந்த மாதிரியில் அதிகபட்சம் {minutes} நிமிடங்கள் ஆகலாம். சிவப்பு பொத்தானைத் தொட்டு நிறுத்தலாம்.",
    "te": "ఈ మోడల్‌కు గరిష్టంగా {minutes} నిమిషాలు పడవచ్చు. ఎరుపు బటన్‌తో ఆపవచ్చు.",
    "tr": "Bu model en fazla {minutes} dakika sürebilir. Kırmızı düğmeyle durdurabilirsiniz.",
    "ur": "اس ماڈل میں زیادہ سے زیادہ {minutes} منٹ لگ سکتے ہیں۔ آپ سرخ بٹن سے روک سکتے ہیں۔",
    "vi": "Với mô hình này có thể mất tối đa {minutes} phút. Bạn có thể dừng bằng nút đỏ.",
    "zh": "这个模型最多需要 {minutes} 分钟。你可以按红色按钮停止。",
}


def main():
    cambios = 0
    for nombre in sorted(os.listdir(LANG)):
        if not nombre.endswith(".json") or nombre == "index.json":
            continue
        codigo = nombre[:2]
        if codigo not in MINUTOS:
            print(f"  ⚠️  {nombre}: sin traduccion, se salta")
            continue
        ruta = os.path.join(LANG, nombre)
        with open(ruta, encoding="utf-8") as f:
            datos = json.load(f, object_pairs_hook=collections.OrderedDict)

        chat = datos.setdefault("chat", collections.OrderedDict())
        antes = (
            chat.get("long_wait_minutes"),
            chat.get("long_wait_seconds"),
            chat.get("long_wait_max"),
        )
        chat["long_wait_minutes"] = MINUTOS[codigo]
        chat["long_wait_seconds"] = SEGUNDOS[codigo]
        chat["long_wait_max"] = MAXIMO[codigo]

        with open(ruta, "w", encoding="utf-8") as f:
            json.dump(datos, f, ensure_ascii=False, indent=2)
            f.write("\n")

        if antes != (MINUTOS[codigo], SEGUNDOS[codigo], MAXIMO[codigo]):
            cambios += 1
            estado = "actualizado"
        else:
            estado = "sin cambios"
        print(f"  ✅ {nombre}: {estado}")

    print(f"\n  {cambios} ficheros actualizados.")


if __name__ == "__main__":
    main()

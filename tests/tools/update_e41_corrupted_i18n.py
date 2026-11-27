#!/usr/bin/env python3
"""Añade la clave `chat.response_corrupted` a los 22 idiomas de MSN-AI.

E41: algunos modelos en la nube devuelven el texto corrupto (basura de otro
idioma, la plantilla del modelo asomando y la respuesta reescribiendose desde
el principio). La app lo limpia y avisa al usuario con este texto.

Uso: python3 tests/tools/update_e41_corrupted_i18n.py
"""
import json
import os

RAIZ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
LANG = os.path.join(RAIZ, "lang")

TEXTOS = {
    "es": "La respuesta llegó con texto corrupto del modelo: se ha limpiado lo que se ha podido. Puedes continuar para que siga escribiendo.",
    "en": "The response arrived with corrupted text from the model: what could be cleaned was cleaned. You can continue so it keeps writing.",
    "ar": "وصلت الرد مع نص تالف من النموذج: تم تنظيف ما أمكن. يمكنك المتابعة ليواصل الكتابة.",
    "ay": "Uta arr residualsari apachapawa, chayara uta chullachu. Canastapas k'ayara apachayatañk'ay.",
    "bn": "উত্তরটি মডেলের ত্রুটিপূর্ণ লেখা সহ এসেছে: যা পরিষ্কার করা সম্ভব হয়েছে তা পরিষ্কার করা হয়েছে। আপনি চালিয়ে যেতে পারেন।",
    "de": "Die Antwort kam mit fehlerhaftem Text vom Modell: Das Bereinigbare wurde bereinigt. Du kannst fortsetzen, damit es weiter schreibt.",
    "fr": "La réponse est arrivée avec du texte corrompu du modèle : ce qui pouvait être nettoyé l'a été. Vous pouvez continuer pour qu'il poursuive.",
    "hi": "उत्तर मॉडल के त्रुटिपूर्ण टेक्स्ट के साथ आया: जो साफ़ किया जा सकता था, वह साफ़ कर दिया गया। आप जारी रख सकते हैं।",
    "id": "Jawaban datang dengan teks yang rusak dari model: bagian yang bisa dibersihkan sudah dibersihkan. Kamu bisa melanjutkan agar model terus menulis.",
    "ja": "回答がモデルの壊れたテキストとともに返りました。清掃できた部分は清掃しました。「続行」を押すと書き続けます。",
    "ko": "응답이 모델의 손상된 텍스트와 함께 도착했습니다. 정리할 수 있는 부분은 정리했습니다. 계속해서 쓰게 할 수 있습니다.",
    "mr": "उत्तर मॉडेलच्या खराब मजकूरपणे आले: जे साफ करता येण्यासारखे होते ते साफ करण्यात आले. तुम्ही पुढे सुरू करू शकता.",
    "pa": "ਜਵਾਬ ਮਾਡਲ ਦੇ ਖਰਾਬ ਟੈਕਸਟ ਨਾਲ ਆਇਆ: ਜੋ ਸਾਫ਼ ਕੀਤਾ ਜਾ ਸਕਦਾ ਸੀ, ਉਹ ਸਾਫ਼ ਕਰ ਦਿੱਤਾ ਗਿਆ। ਤੁਸੀਂ ਅੱਗੇ ਜਾਰੀ ਰੱਖ ਸਕਦੇ ਹੋ.",
    "pt": "A resposta chegou com texto corrompido do modelo: o que dava para limpar foi limpo. Você pode continuar para que ele siga escrevendo.",
    "qu": "Ripaymantaqa manaqsimuykiyuqmi llapanapas uywasqa... chaynata allin churaykachkan.",
    "ru": "Ответ пришёл с повреждённым текстом модели: то, что можно было очистить, очищено. Можно продолжить, чтобы модель дописала.",
    "ta": "பதில் மாதிரியின் சிதைந்த உரையுடன் வந்தது: சுத்தம் செய்யக்கூடியது சுத்தம் செய்யப்பட்டது. அது எழுதத் தொடர நீங்கள் தொடரலாம்.",
    "te": "సమాధానం మోడల్ పునరావృతమైన వచనంతో వచ్చింది: శుద్ధి చేయగలదాన్ని శుద్ధి చేశారు. అది రాయడం కోసం కొనసాగించవచ్చు.",
    "tr": "Yanıt, modelden gelen bozuk metinle geldi: temizlenebilen kısım temizlendi. Yazmaya devam etmesi için devam edebilirsiniz.",
    "ur": "جواب ماڈل کے خراب متن کے ساتھ آیا: جو صاف کیا جا سکتا تھا صاف کر دیا گیا۔ آپ جاری رکھ سکتے ہیں۔",
    "vi": "Câu trả lời đến với văn bản bị hỏng từ mô hình: phần nào có thể làm sạch đã được làm sạch. Bạn có thể tiếp tục để nó viết tiếp.",
    "zh": "回复中包含了模型产生的乱码文本：能清理的部分已经清理。你可以继续，让它接着写。",
}


def main():
    faltan = []
    for nombre, texto in sorted(TEXTOS.items()):
        ruta = os.path.join(LANG, f"{nombre}.json")
        if not os.path.exists(ruta):
            faltan.append(nombre)
            continue
        with open(ruta, encoding="utf-8") as f:
            datos = json.load(f)
        datos.setdefault("chat", {})["response_corrupted"] = texto
        with open(ruta, "w", encoding="utf-8") as f:
            json.dump(datos, f, ensure_ascii=False, indent=2)
            f.write("\n")
        print(f"  ✅ {nombre}.json: chat.response_corrupted")
    if faltan:
        print(f"  ⚠️  Ficheros que no existen: {', '.join(faltan)}")


if __name__ == "__main__":
    main()

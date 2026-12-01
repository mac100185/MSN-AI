#!/usr/bin/env python3
"""
Anade las claves del estado "apagado automaticamente" a los 22 idiomas.

Por que (E53): el usuario observo que "tanto salas individuales como
grupales, el primer turno siempre inicia con el razonamiento apagado" y
no tenia forma de saber por que. La causa real es la MARCA de "este modelo
se come el presupuesto de generacion pensando": es por modelo, se guarda
en localStorage y sobrevive a la recarga, asi que el primer turno de cada
sesion ya empieza sin razonamiento.

El estado era INVISIBLE: el selector ponia "General" y ahi se acababa.
Ahora:

  - reasoning_effort_inherit_auto_off_budget: el texto de la
    opcion "hereda" cuando el modelo esta marcado (va sin {model} porque
    es el texto corto de un <option>).
  - reasoning_effort_auto_off_budget: el texto largo (tooltip y
    aviso), con {model}.

Uso: python3 tests/tools/update_e53_auto_off_i18n.py
"""
import collections
import json
import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
LANG = os.path.join(ROOT, "lang")

# El texto CORTO de la opcion "hereda" (sin el nombre del modelo: es un
# <option> y no cabe).
CORTO = {
    "es": "General (apagado automáticamente)",
    "en": "General (auto-off)",
    "ar": "عام (مُطفأ تلقائيًا)",
    "ay": "General (apagau automáticamenti)",
    "bn": "সাধারণ (স্বয়ংক্রিয়ভাবে বন্ধ)",
    "de": "Allgemein (automatisch aus)",
    "fr": "Général (désactivé auto)",
    "hi": "सामान्य (स्वतः बंद)",
    "id": "Umum (mati otomatis)",
    "ja": "標準 (自動オフ)",
    "ko": "일반 (자동으로 꺼짐)",
    "mr": "सामान्य (आपोआप बंद)",
    "pa": "ਆਮ (ਆਪੇਆਪ ਬੰਦ)",
    "pt": "Geral (desligado automaticamente)",
    "qu": "Hatun (llamk'aykullay)",
    "ru": "Общий (отключено автоматически)",
    "ta": "பொதுவான (தானியங்கையாக அணைக்கப்பட்டது)",
    "te": "సాధారణం (స్వయంచాలకంగా ఆఫ్)",
    "tr": "Genel (otomatik kapalı)",
    "ur": "عمومی (خودکار بند)",
    "vi": "Chung (tự động tắt)",
    "zh": "常规（自动关闭）",
}

# El texto LARGO (tooltip y aviso), con {model}.
LARGO = {
    "es": (
        "{model}: el razonamiento se ha apagado automáticamente porque este "
        "modelo se come el presupuesto de generación pensando y la respuesta "
        "salía cortada. Puedes volver a activarlo con «Siempre» o con un nivel "
        "concreto; el próximo turno ya contará con razonamiento."
    ),
    "en": (
        "{model}: reasoning was turned off automatically because this model "
        "uses up the generation budget thinking and the answer was getting "
        "cut off. You can turn it back on with \"Always\" or with a specific "
        "level; the next turn will include reasoning."
    ),
    "ar": (
        "{model}: تم إيقاف التفكير تلقائيًا لأن هذا النموذج يستهلك ميزانية "
        "التوليد أثناء التفكير وكان الرد يُقتطع. يمكنك تفعيله مجددًا بخيار «دائمًا» "
        "أو بمستوى محدد؛届时 سيتضمن الدور التالي التفكير."
    ),
    "ay": (
        "{model}: yachayta apaqapchi, imayna paypa kikinchiyta puriyta mikhuytañkama, "
        "chaymanta mayk'aqa may llapanaman qillqa. Kitiyta mikhuytañkama "
        "«Siempre» utaq llapanawan utaq imayna sutin musuypaq qillqa. "
        "Kaypa chimpillaman rinasqa puriyta kikinchiyta kan."
    ),
    "bn": (
        "{model}: যুক্তি স্বয়ংক্রিয়ভাবে বন্ধ করা হয়েছে, কারণ এই মডেলটি "
        "ভাবতে ভাবতে উৎপাদনের বাজেট ব্যবহার করে ফেলে এবং উত্তর অসম্পূর্ণ থাকছিল। "
        "আপনি «সবসময়» বেছে নিয়ে বা একটি নির্দিষ্ট স্তর বেছে নিয়ে এটি আবার চালু "
        "করতে পারেন; পরবর্তী টার্নে যুক্তি অন্তর্ভুক্ত থাকবে।"
    ),
    "de": (
        "{model}: Das Reasoning wurde automatisch deaktiviert, weil dieses Modell "
        "das Generierungsbudget mit dem Denken verbraucht und die Antwort "
        "abgeschnitten wurde. Du kannst es mit „Immer“ oder einem konkreten "
        "Level wieder einschalten; die nächste Runde enthält dann wieder Reasoning."
    ),
    "fr": (
        "{model}: la réflexion a été désactivée automatiquement parce que ce "
        "modèle consomme le budget de génération en réfléchissant et que la "
        "réponse était coupée. Vous pouvez la réactiver avec « Toujours » ou "
        "un niveau précis ; le prochain tour incluera alors la réflexion."
    ),
    "hi": (
        "{model}: यह मॉडल जनरेशन बजट को सोचते-सोचते खा जाता है और उत्तर कट जाता था, "
        "इसलिए तर्क अपने आप बंद कर दिया गया। आप «सदैव» या किसी विशेष स्तर से इसे "
        "फिर से चालू कर सकते हैं; अगली बारी में तर्क शामिल होगा।"
    ),
    "id": (
        "{model}: penal Penalan dimatikan otomatis karena model ini "
        "menghabiskan anggaran generasi saat berpikir dan jawabannya terpotong. "
        "Kamu bisa menyalakannya kembali dengan \"Selalu\" atau level tertentu; "
        "putaran berikutnya akan menyertakan penalan."
    ),
    "ja": (
        "{model}: このモデルは推論に生成予算を使い切り、回答が途中で切れていたため、"
        "推論が自動的にオフになりました。「常に」または特定のレベルを選ぶと再びオンに"
        "できます。次のターンでは推論が含まれます。"
    ),
    "ko": (
        "{model}: 이 모델이 추론에 생성 예산을 다 써서 답이 잘렸기 때문에 추론이 "
        "자동으로 꺼졌습니다. \"항상\" 또는 특정 수준을 선택해 다시 켤 수 있으며, "
        "다음 턴에는 추론이 포함됩니다."
    ),
    "mr": (
        "{model}: हा मॉडेल विचार करताना जनरेशन बजट संपर्क करतो आणि उत्तर तुटले, "
        "म्हणून विचार आपोआप बंद करण्यात आले. तुम्ही «नेहमी» किंवा ठराविक "
        "स्तराद्वारे ते पुन्हा सुरू करू शकता; पुढील फेरीत विचार असेल."
    ),
    "pa": (
        "{model}: ਸੋਚ ਆਪੇਆਪ ਬੰਦ ਕਰ ਦਿੱਤਾ ਗਿਆ ਕਿਉਂਕਿ ਇਹ ਮਾਡਲ ਜਨਰੇਸ਼ਨ ਬਜਟ "
        "ਸੋਚਦੇ ਹੋਏ ਵਰਤ ਲੈਂਦਾ ਹੈ ਅਤੇ ਜਵਾਬ ਕੱਟ ਗਿਆ ਸੀ। ਤੁਸੀਂ «ਹਮੇਸ਼ਾ» "
        "ਜਾਂ ਕਿਸੇ ਖਾਸ ਪੱਧਰ ਨਾਲ ਇਸ ਨੂੰ ਦੁਬਾਰਾ ਚਾਲੂ ਕਰ ਸਕਦੇ ਹੋ; "
        "ਅਗਲੀ ਵਾਰ ਵਿੱਚ ਸੋਚ ਸ਼ਾਮਲ ਹੋਵੇਗੀ।"
    ),
    "pt": (
        "{model}: o raciocínio foi desligado automaticamente porque este modelo "
        "gasta o orçamento de geração pensando e a resposta saía cortada. Pode "
        "voltar a ligá-lo com «Sempre» ou com um nível concreto; o próximo "
        "turno já terá raciocínio."
    ),
    "qu": (
        "{model}: yuyaychapas willaymanta lluqsichisqa, imayna paypa kikinchiyta "
        "puriyta mikhuytañkama, chaymanta mayk'aqa may llapanaman qillqa. "
        "Kayta «Siempre» utaq llapanawan utaq imayna sutin musuypaq qillqa. "
        "Kaypa chimpillaman rinasqa puriyta kikinchiyta kan."
    ),
    "ru": (
        "{model}: рассуждение отключено автоматически, потому что эта модель "
        "тратит бюджет генерации на размышление и ответ обрывался. Вы можете "
        "включить его снова через «Всегда» или конкретный уровень; в следующем "
        "ходе рассуждение будет включено."
    ),
    "ta": (
        "{model}: இந்த மாதிரி சிந்திக்கும்போது உற்பத்தி பட்ஜெட்டைச் செலவழித்து "
        "பதில் விடுபட்டதால் சிந்திப்பு தானியங்கையாக அணைக்கப்பட்டது. «எப்போதும்» "
        "அல்லது ஒரு குறிப்பிட்ட நிலையைத் தேர்வு செய்து அதை மீண்டும் இயக்கலாம்; "
        "அடுத்த சுற்றில் சிந்திப்பு இருக்கும்."
    ),
    "te": (
        "{model}: ఈ మోడల్ ఆలోచించేటప్పుడు జనరేషన్ బడ్జెట్ అన్నిటినీ వినియోగించి, "
        "సమాధానం కత్తిరించబడింది, కాబట్టి ఆలోచనా స్వయంచాలకంగా ఆఫ్ చేయబడింది. "
        "«ఎప్పుడూ» లేదా ఒక నిర్దిష్ట స్థాయి ద్వారా దీన్ని మళ్లీ ఆన్ చేయవచ్చు; "
        "తదుపరి వార్తలో ఆలోచనా ఉంటుంది."
    ),
    "tr": (
        "{model}: bu model düşünürken üretim bütçesini tükettiği ve yanıt "
        "kesildiği için akıl yürütme otomatik olarak kapatıldı. «Her zaman» veya "
        "belirli bir düzey seçerek yeniden açabilirsiniz; sonraki turda akıl "
        "yürütme yer alır."
    ),
    "ur": (
        "{model}: یہ ماڈل سوچتے ہوئے جنریشن بجٹ استعمال کر دیتا ہے اور جواب کٹ جاتا تھا، "
        "اس لیے سوچ خودکار طور پر بند کر دی گیا۔ آپ «ہمیشہ» یا کسی مخصوص درجے سے اسے "
        "دوبارہ آن کر سکتے ہیں؛ اگلی بار میں سوچ شامل ہوگی۔"
    ),
    "vi": (
        "{model}: suy luận đã bị tắt tự động vì mô hình này dùng hết ngân sách "
        "sinh khi suy luận và câu trả lời bị cắt. Bạn có thể bật lại bằng «Luôn» "
        "hoặc một mức cụ thể; lượt tiếp theo sẽ có suy luận."
    ),
    "zh": (
        "{model}：由于该模型在思考时会耗尽生成预算、导致回答被截断，推理已自动关闭。"
        "你可以选择「始终」或某个具体级别来重新开启；下一轮将包含推理。"
    ),
}


def main():
    cambios = 0
    for nombre in sorted(os.listdir(LANG)):
        if not nombre.endswith(".json") or nombre == "index.json":
            continue
        codigo = nombre[:2]
        if codigo not in CORTO or codigo not in LARGO:
            print(f"  ⚠️  {nombre}: sin traduccion, se salta")
            continue
        ruta = os.path.join(LANG, nombre)
        with open(ruta, encoding="utf-8") as f:
            datos = json.load(f, object_pairs_hook=collections.OrderedDict)

        chat = datos.setdefault("chat", collections.OrderedDict())
        anteriorCorto = chat.get("reasoning_effort_inherit_auto_off_budget")
        chat["reasoning_effort_inherit_auto_off_budget"] = CORTO[codigo]
        anteriorLargo = chat.get("reasoning_effort_auto_off_budget")
        chat["reasoning_effort_auto_off_budget"] = LARGO[codigo]

        with open(ruta, "w", encoding="utf-8") as f:
            json.dump(datos, f, ensure_ascii=False, indent=2)
            f.write("\n")

        if anteriorCorto != CORTO[codigo] or anteriorLargo != LARGO[codigo]:
            cambios += 1
        print(
            f"  ✅ {nombre}: "
            + ("actualizado" if (anteriorCorto != CORTO[codigo] or anteriorLargo != LARGO[codigo]) else "sin cambios")
        )
    print(f"\n  {cambios} ficheros actualizados.")


if __name__ == "__main__":
    main()

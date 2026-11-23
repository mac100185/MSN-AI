#!/usr/bin/env python3
"""
Anade la clave de respuesta cortada a los 22 idiomas:

  chat.response_truncated

Se usa cuando el modelo se agota el presupuesto de generacion (num_predict)
y entrega la respuesta a medias. El usuario tiene que saber que lo que lee
esta incompleto.
"""
import collections
import json
import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))

T = {
    "es": "⚠️ Respuesta incompleta: el modelo agotó el límite de generación",
    "en": "⚠️ Incomplete response: the model ran out of the generation limit",
    "ar": "⚠️ رد غير مكتمل: استنفد النموذج حد التوليد",
    "ay": "⚠️ Respuesta incompleta: el modelo agotó el límite de generación",
    "bn": "⚠️ অসম্পূর্ণ উত্তর: মডেলটি জেনারেশন সীমা শেষ করে ফেলেছে",
    "de": "⚠️ Unvollständige Antwort: Das Modell hat das Generierungslimit erreicht",
    "fr": "⚠️ Réponse incomplète : le modèle a atteint la limite de génération",
    "hi": "⚠️ अपूर्ण उत्तर: मॉडल ने जनरेशन सीमा पूरी कर ली",
    "id": "⚠️ Jawaban tidak lengkap: model kehabisan batas generasi",
    "ja": "⚠️ 応答が不完全です：モデルが生成上限に達しました",
    "ko": "⚠️ 불완전한 응답: 모델이 생성 한도를 초과했습니다",
    "mr": "⚠️ अपूर्ण उत्तर: मॉडेलने जनरेशन मर्यादा संपवली",
    "pa": "⚠️ ਅਧੂਰਾ ਜਵਾਬ: ਮਾਡਲ ਨੇ ਜਨਰੇਸ਼ਨ ਹੱਦ ਪੂਰੀ ਕਰ ਲਈ",
    "pt": "⚠️ Resposta incompleta: o modelo esgotou o limite de geração",
    "qu": "⚠️ Chasqa mana hunt'asqa: modelo llapanman riniytaq hayñ",
    "ru": "⚠️ Неполный ответ: модель исчерпала лимит генерации",
    "ta": "⚠️ முழுமையற்ற பதில்: மாதிரி உருவாக்க வரம்பைத் தாண்டிவிட்டது",
    "te": "⚠️ అసంపూర్ణ సమాధానం: మోడల్ జనరేషన్ పరిమితిని చేరుకుంది",
    "tr": "⚠️ Eksik yanıt: model üretim sınırına ulaştı",
    "ur": "⚠️ مکمل جواب: ماڈل نے تیاری کی حد سےجاوز کرلی",
    "vi": "⚠️ Câu trả lời không đầy đủ: mô hình đã hết giới hạn sinh",
    "zh": "⚠️ 回答不完整：模型已用尽生成上限",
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

        data.setdefault("chat", collections.OrderedDict())["response_truncated"] = T[code]

        with open(path, "w", encoding="utf-8") as fh:
            json.dump(data, fh, ensure_ascii=False, indent=2)
            fh.write("\n")
        changed += 1

    print(f"Idiomas actualizados: {changed}")
    print("Clave anadida: chat.response_truncated")


if __name__ == "__main__":
    main()

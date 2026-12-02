#!/usr/bin/env python3
"""Anade la clave `chat.continue_no_text` a los 22 idiomas.

E53 (Fase 3): cuando la continuacion no trae texto ni con razonamiento ni
sin el, la app para (antes reintentaba en bucle: 31 peticiones identicas en
la prueba de QA del 02/12/2026) y hay que explicarle al usuario que paso.

Uso: python3 tests/tools/update_e53_continue_i18n.py
"""
import json
import pathlib

REPO = pathlib.Path(__file__).resolve().parents[2]
LANG = REPO / "lang"

TEXTOS = {
    "es": "El modelo no ha seguido escribiendo. Puedes volver a intentarlo o usar otro modelo.",
    "en": "The model did not continue writing. You can try again or use a different model.",
    "ay": "El modelo no siga writing. Puedes volver a intentarlo o usar otro modelo.",
    "qu": "El modelo no siguió escribiendo. Puedes volver a intentarlo o usar otro modelo.",
    "ar": "لمتابعة النموذج الكتابة. يمكنك المحاولة مرة أخرى أو استخدام نموذج آخر.",
    "bn": "মডেলটি লেখা চালিয়ে যায়নি। আপনি আবার চেষ্টা করতে পারেন বা অন্য মডেল ব্যবহার করতে পারেন।",
    "de": "Das Modell hat nicht weitergeschrieben. Du kannst es erneut versuchen oder ein anderes Modell verwenden.",
    "fr": "Le modèle n'a pas continué à écrire. Vous pouvez réessayer ou utiliser un autre modèle.",
    "hi": "मॉडल ने लिखना जारी नहीं रखा। आप फिर से प्रयास कर सकते हैं या कोई अलग मॉडल इस्तेमाल कर सकते हैं।",
    "id": "Model tidak melanjutkan menulis. Anda dapat mencoba lagi atau menggunakan model lain.",
    "ja": "モデルは書き込みを続けませんでした。もう一度試すか、別のモデルを使用できます。",
    "ko": "모델이 계속 작성하지 않았습니다. 다시 시도하거나 다른 모델을 사용할 수 있습니다.",
    "mr": "मॉडेलने लिहिणे सुरू ठेवले नाही. तुम्ही पुन्हा प्रयत्न करू शकता किंवा दुसरे मॉडेल वापरू शकता किंवा.",
    "pa": "ਮਾਡਲ ਨੇ ਲਿਖਣਾ ਜਾਰੀ ਨਹੀਂ ਰੱਖਿਆ। ਤੁਸੀਂ ਦੁਬਾਰਾ ਕੋਸ਼ਿਸ਼ ਕਰ ਸਕਦੇ ਹੋ ਜਾਂ ਹੋਰ ਮਾਡਲ ਵਰਤ ਸਕਦੇ ਹੋ।",
    "pt": "O modelo não continuou escrevendo. Você pode tentar novamente ou usar outro modelo.",
    "ru": "Модель не продолжила писать. Вы можете попробовать снова или использовать другую модель.",
    "ta": "மாடல் எழுதுவதைத் தொடர்ந்தது இல்லை. நீங்கள் மீண்டும் முயற்சி செய்யலாம் அல்லது வேறு மாடலைப் பயன்படுத்தலாம்.",
    "te": "మోడల్ రాయడం కొనసాగించలేదు. మీరు మళ్ళీ ప్రయత్నించవచ్చు లేదా వేరే మోడల్‌ను ఉపయోగించవచ్చు.",
    "tr": "Model yazmaya devam etmedi. Tekrar deneyebilir veya farklı bir model kullanabilirsiniz.",
    "ur": "ماڈل نے لکھنا جاری نہیں رکھا۔ آپ دوبارہ کوشش کر سکتے ہیں یا کوئی دوسرا ماڈل استعمال کر سکتے ہیں۔",
    "vi": "Mô hình không tiếp tục viết. Bạn có thể thử lại hoặc dùng mô hình khác.",
    "zh": "模型没有继续写作。您可以重试或使用其他模型。",
}


def main() -> None:
    fallos = []
    for code, texto in TEXTOS.items():
        ruta = LANG / f"{code}.json"
        if not ruta.exists():
            fallos.append(f"{code}: no existe")
            continue
        try:
            datos = json.loads(ruta.read_text(encoding="utf-8"))
        except json.JSONDecodeError as e:
            fallos.append(f"{code}: JSON invalido ({e})")
            continue
        chat = datos.get("chat")
        if not isinstance(chat, dict):
            fallos.append(f"{code}: no tiene el objeto 'chat'")
            continue
        chat["continue_no_text"] = texto
        ruta.write_text(
            json.dumps(datos, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
        )
        print(f"  ✅ {code}")

    if fallos:
        print("\n❌ Fallos:")
        for f in fallos:
            print(f"   - {f}")
        raise SystemExit(1)
    print(f"\n✅ {len(TEXTOS)} idiomas actualizados")


if __name__ == "__main__":
    main()

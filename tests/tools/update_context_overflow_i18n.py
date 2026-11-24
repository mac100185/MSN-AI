#!/usr/bin/env python3
"""
Anade el mensaje de error por desbordamiento de contexto (E25) a los 22
idiomas:

  expert_room.error_context_overflow

E25: en una sala de expertos con modelos LOCALES el contexto se reparte
entre los participantes y puede quedar en 4-6k tokens. Si el prompt (el
documento adjunto + el historial compartido) no cabe, Ollama responde HTTP
400 ("the prompt is longer than the context length") y el modelo no contesta
nunca. La app recorta el prompt y reintenta, pero si tampoco cabe hay que
decírselo al usuario con claridad: no es un fallo del modelo, es que el
contexto no le llega.
"""
import collections
import json
import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
LANG = os.path.join(ROOT, "lang")

T = {
    "es": "📄 {model}: el contenido enviado es más largo que su contexto. Prueba con menos archivos o un modelo con más contexto.",
    "en": "📄 {model}: the content sent is longer than its context. Try with fewer files or a model with more context.",
    "ay": "📄 {model}: ima kullaññata apu mayapacha, kullakiraykipas mayata chinkasqa. Qillata yana llapanakama hinawan hina llapanakama hina utaq llamk'achasqa m'aqina qhaway.",
    "bn": "📄 {model}: পাঠানো বিষয়বস্তু তার প্রসঙ্গের চেয়ে দীর্ঘ। কম ফাইল বা বেশি প্রসঙ্গের মডেল দিয়ে চেষ্টা করুন।",
    "de": "📄 {model}: Der gesendete Inhalt ist länger als sein Kontext. Versuche es mit weniger Dateien oder einem Modell mit mehr Kontext.",
    "fr": "📄 {model} : le contenu envoyé dépasse son contexte. Essayez avec moins de fichiers ou un modèle avec plus de contexte.",
    "hi": "📄 {model}: भेजा गया सामग्री उसके संदर्भ से लंबी है। कम फ़ाइलों के साथ या अधिक संदर्भ वाले मॉडल के साथ प्रयास करें।",
    "id": "📄 {model}: konten yang dikirim lebih panjang dari konteksnya. Coba dengan lebih sedikit file atau model dengan konteks lebih besar.",
    "ja": "📄 {model}：送信された内容がコンテキストを超えています。ファイル数を減らすか、より大きなコンテキストを持つモデルをお試しください。",
    "ko": "📄 {model}: 전송된 내용이 컨텍스트보다 깁니다. 파일을 줄이거나 컨텍스트가 더 큰 모델을 사용해 보세요.",
    "mr": "📄 {model}: पाठवलेलेली मजकूर त्याच्या संदर्भापेक्षा मोठी आहे. कमी फाइल्स किंवा अधिक संदर्भ असलेल्या मॉडेलसह प्रयत्न करा.",
    "pa": "📄 {model}: ਭੇਜਿਆ ਗਿਆ ਸਮੱਗਰੀ ਇਸ ਦੇ ਸੰਦਰਭ ਤੋਂ ਲੰਬੀ ਹੈ। ਘੱਟ ਫ਼ਾਈਲਾਂ ਜਾਂ ਵੱਧ ਸੰਦਰਭ ਵਾਲੇ ਮਾਡਲ ਨਾਲ ਕੋਸ਼ਿਸ਼ ਕਰੋ।",
    "pt": "📄 {model}: o conteúdo enviado é maior que o seu contexto. Tente com menos arquivos ou um modelo com mais contexto.",
    "qu": "📄 {model}: imayna kichaskapas rinkin llapanakama hap'imuyka. Llapanakama pisillaqmi llamk'achasqapas hatun llapanankapas hinawan hina churayku.",
    "ru": "📄 {model}: отправленное содержимое длиннее его контекста. Попробуйте с меньшим числом файлов или с моделью с большим контекстом.",
    "ta": "📄 {model}: அனுப்பப்பட்ட உள்ளடக்கம் அதன் சூழலை விட நீளமானது. குறைந்த கோப்புகள் அல்லது அதிக சூழல் கொண்ட மாதிரியை முயற்சி செய்யவும்.",
    "te": "📄 {model}: పంపబడిన విషయం దాని సందర్భం కంటే పెద్దది. తక్కువ ఫైళ్లతో లేదా పెద్ద సందర్భం ఉన్న మోడెల్‌తో ప్రయత్నించండి.",
    "tr": "📄 {model}: gönderilen içerik bağlamından uzun. Daha az dosyayla veya daha geniş bağlama sahip bir modelle dene.",
    "ur": "📄 {model}: بھیجا گیا مواد اس کے سیاق سے زیادہ ہے۔ کم فائلوں یا زیادہ سیاق والے ماڈل کے ساتھ کوشش کریں۔",
    "vi": "📄 {model}: nội dung được gửi dài hơn ngữ cảnh của nó. Hãy thử với ít tệp hơn hoặc một mô hình có ngữ cảnh lớn hơn.",
    "zh": "📄 {model}：发送的内容超出其上下文。请尝试减少文件数量或使用上下文更大的模型。",
}


def main() -> int:
    cambios = 0
    for codigo, texto in sorted(T.items()):
        ruta = os.path.join(LANG, f"{codigo}.json")
        if not os.path.exists(ruta):
            print(f"  ⚠️  Falta {codigo}.json")
            continue

        with open(ruta, encoding="utf-8") as f:
            datos = json.load(f, object_pairs_hook=collections.OrderedDict)

        sala = datos.setdefault("expert_room", collections.OrderedDict())
        if sala.get("error_context_overflow") == texto:
            continue

        sala["error_context_overflow"] = texto
        with open(ruta, "w", encoding="utf-8") as f:
            json.dump(datos, f, ensure_ascii=False, indent=2)
            f.write("\n")
        cambios += 1
        print(f"  ✅ {codigo}.json")

    print(f"\n  {cambios} idiomas actualizados")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

#!/usr/bin/env python3
"""
Anade las claves del ajuste de modelos locales en paralelo (E23) a los 22
idiomas:

  settings.parallel_local_models
  settings.parallel_local_models_auto
  settings.parallel_local_models_always
  settings.parallel_local_models_never
  settings.parallel_local_models_description

El ajuste decide cuantos modelos locales se sirven a la vez. En un servidor
con GPU, todos a la vez es mas rapido; si Ollama va por CPU, en paralelo cada
modelo va mucho mas lento (medido: 10 veces mas lento y el conjunto 4-5
veces mas lento), asi que por defecto se sirven de uno en uno. El usuario
puede forzar el paralelismo.
"""
import collections
import json
import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))

T = {
    "es": {
        "label": "Modelos locales en paralelo",
        "auto": "Automático (recomendado)",
        "always": "Siempre (si caben en la RAM)",
        "never": "Nunca (de uno en uno)",
        "desc": (
            "Con Ollama en GPU, servir varios modelos locales a la vez es más rápido. "
            "Si va por CPU, en paralelo cada modelo va mucho más lento: la app lo "
            "mide y avisa."
        ),
    },
    "en": {
        "label": "Local models in parallel",
        "auto": "Automatic (recommended)",
        "always": "Always (if they fit in RAM)",
        "never": "Never (one at a time)",
        "desc": (
            "With Ollama on a GPU, serving several local models at once is faster. "
            "On CPU, running them in parallel makes each model much slower: the "
            "app measures it and warns."
        ),
    },
    "ar": {
        "label": "النماذج المحلية بالتوازي",
        "auto": "تلقائي (موصى به)",
        "always": "دائمًا (إذا كان يناسب في الذاكرة)",
        "never": "أبدًا (واحد تلو الآخر)",
        "desc": (
            "مع Ollama على وحدة معالجة الرسوميات، يكون تقديم عدة نماذج محلية "
            "في وقت واحد أسرع. وعلى المعالج، يجعل التوازي كل نموذج أبطأ بكثير: "
            "يقيس التطبيق ذلك وينبّه."
        ),
    },
    "ay": {
        "label": "Modelos locales en paralelo",
        "auto": "Automático (recomendado)",
        "always": "Siempre (si caben en la RAM)",
        "never": "Nunca (de uno en uno)",
        "desc": (
            "Con Ollama en GPU, servir varios modelos locales a la vez es más rápido. "
            "Si va por CPU, en paralelo cada modelo va mucho más lento: la app lo "
            "mide y avisa."
        ),
    },
    "bn": {
        "label": "স্থানীয় মডেল সমান্তরালে",
        "auto": "স্বয়ংক্রিয় (প্রস্তাবিত)",
        "always": "সবসময় (RAM-এ যদি ধরে)",
        "never": "কখনও নয় (একটির পর একটি)",
        "desc": (
            "Ollama GPU-তে চললে একসঙ্গে কয়েকটি স্থানীয় মডেল পরিবেশন করা দ্রুত। "
            "CPU-তে হলে সমান্তরালে প্রতিটি মডেল অনেক ধীর হয়: অ্যাপ সেটি মেপে জানায়।"
        ),
    },
    "de": {
        "label": "Lokale Modelle parallel",
        "auto": "Automatisch (empfohlen)",
        "always": "Immer (wenn sie in den RAM passen)",
        "never": "Nie (nacheinander)",
        "desc": (
            "Mit Ollama auf einer GPU ist es schneller, mehrere lokale Modelle "
            "gleichzeitig zu bedienen. Auf der CPU wird jedes Modell im Parallel "
            "deutlich langsamer: die App misst das und warnt."
        ),
    },
    "fr": {
        "label": "Modèles locaux en parallèle",
        "auto": "Automatique (recommandé)",
        "always": "Toujours (si la RAM le permet)",
        "never": "Jamais (un par un)",
        "desc": (
            "Avec Ollama sur un GPU, servir plusieurs modèles locaux à la fois est "
            "plus rapide. Sur CPU, en parallèle chaque modèle est bien plus lent : "
            "l'application le mesure et vous avertit."
        ),
    },
    "hi": {
        "label": "स्थानीय मॉडल समानांतर",
        "auto": "स्वचालित (अनुशंसित)",
        "always": "हमेशा (RAM में आ जाएं)",
        "never": "कभी नहीं (एक-एक करके)",
        "desc": (
            "Ollama के GPU पर कई स्थानीय मॉडल एक साथ देना तेज़ होता है। CPU पर "
            "समानांतर में हर मॉडल बहुत धीमा हो जाता है: ऐप इसे मापकर बताता है।"
        ),
    },
    "id": {
        "label": "Model lokal secara paralel",
        "auto": "Otomatis (disarankan)",
        "always": "Selalu (kalau muat di RAM)",
        "never": "Tidak pernah (satu per satu)",
        "desc": (
            "Dengan Ollama di GPU, melayani beberapa model lokal sekaligus lebih "
            "cepat. Di CPU, secara paralel setiap model jauh lebih lambat: aplikasi "
            "mengukurnya dan memberi tahu."
        ),
    },
    "ja": {
        "label": "ローカルモデルの並列実行",
        "auto": "自動（推奨）",
        "always": "常に（RAM に収まる場合）",
        "never": "しない（1 つずつ）",
        "desc": (
            "Ollama が GPU を使う場合、複数のローカルモデルを同時に処理する方が速く"
            "なります。CPU の場合は並行にすると各モデルが大幅に遅くなるため、アプリ"
            "が測定して通知します。"
        ),
    },
    "ko": {
        "label": "로컬 모델 병렬 처리",
        "auto": "자동 (권장)",
        "always": "항상 (RAM에 들어갈 만큼)",
        "never": "안 함 (하나씩)",
        "desc": (
            "Ollama가 GPU를 사용할 때 여러 로컬 모델을 동시에 처리하는 편이 빠릅니다. "
            "CPU에서는 병렬로 처리할 때 각 모델이 훨씬 느려지므로 앱이 측정하여 알려줍니다."
        ),
    },
    "mr": {
        "label": "स्थानिक मॉडेल समानांतर",
        "auto": "स्वयंचलित (शिफारस केल्याप्रमाणे)",
        "always": "नेहमी (RAM मध्ये बसल्यास)",
        "never": "कधीही नाही (एक एक करून)",
        "desc": (
            "Ollama GPU वर चालू असल्यास एकाच वेळी अनेक स्थानिक मॉडेल सेवा करणे "
            "अधिक वेगवान असते. CPU वर समानांतर केल्यास प्रत्येक मॉडेल खूप हळू होते: "
            "अ‍ॅप हे मोजते आणि कळवते."
        ),
    },
    "pa": {
        "label": "ਸਥਾਨਕ ਮਾਡਲ ਸਮਾਨਾਲਤਰੇ",
        "auto": "ਸਵੈਚਾਲਿ (ਸਿਫ਼ਾਰਸ਼ ਕੀਤਾ)",
        "always": "ਹਮੇਸ਼ਾ (RAM ਵਿੱਚ ਸਮਾਏ ਤਾਂ)",
        "never": "ਕਦੇ ਨਹੀਂ (ਇੱਕ-ਇੱਕ ਕਰਕੇ)",
        "desc": (
            "Ollama GPU ਉੱਤੇ ਚੱਲੇ ਤਾਂ ਕਈ ਸਥਾਨਕ ਮਾਡਲ ਇਕੱਠੇ ਦੇਣਾ ਤੇਜ਼ ਹੁੰਦਾ ਹੈ। "
            "CPU ਉੱਤੇ ਸਮਾਨਾਲਤਰ ਵਿੱਚ ਹਰ ਮਾਡਲ ਬਹੁਤ ਹੌਲੀ ਹੁੰਦਾ ਹੈ: ਐਪ ਇਹ ਮਾਪਦਾ ਹੈ ਅਤੇ ਦੱਸਦਾ ਹੈ।"
        ),
    },
    "pt": {
        "label": "Modelos locais em paralelo",
        "auto": "Automático (recomendado)",
        "always": "Sempre (se couberem na RAM)",
        "never": "Nunca (um de cada vez)",
        "desc": (
            "Com o Ollama na GPU, servir vários modelos locais ao mesmo tempo é mais "
            "rápido. Na CPU, em paralelo cada modelo fica muito mais lento: o "
            "aplicativo mede e avisa."
        ),
    },
    "qu": {
        "label": "Yuyaynin yachay localmi kikinray",
        "auto": "Kikinray (munaspa)",
        "always": "Chaymanta (RAM nispiyman piyasqa)",
        "never": "Pisapas (huk huk)",
        "desc": (
            "Ollama GPU nispiyman rimachkan, achka yachay local kutin served "
            "aswanmi. CPU nispiyman kikinray rimoqllan, sapa yachay unay mas "
            "tardanchisqa: apu midisqa kanmi."
        ),
    },
    "ru": {
        "label": "Локальные модели параллельно",
        "auto": "Автоматически (рекомендуется)",
        "always": "Всегда (если помещаются в ОЗУ)",
        "never": "Никогда (по одной)",
        "desc": (
            "С Ollama на видеокарте обслуживать несколько локальных моделей "
            "одновременно быстрее. На процессоре при параллельной работе каждая "
            "модель становится намного медленнее: приложение это измеряет и "
            "предупреждает."
        ),
    },
    "ta": {
        "label": "உள்ளூரக் மாதிரிகள் இணைவகையில்",
        "auto": "தானியாக (பரிந்துரைக்கப்படுகிறது)",
        "always": "எப்போதும் (RAM-இல் பொருந்தினால்)",
        "never": "ஒருபோதும் (ஒன்று வாரி)",
        "desc": (
            "Ollama GPU-வில் இருந்தால், பல உள்ளூரக் மாதிரிகளை ஒரே நேரத்தில் "
            "வழங்குவது வேகமாக இருக்கும். CPU-வில் இணைவகையில் ஒவ்வொரு மாதிரியும் "
            "மிகவும் மெதுவாக இருக்கும்: செயலி அளந்து அறிவிக்கும்."
        ),
    },
    "te": {
        "label": "స్థానిక మోడల్సు సమాంతరంగా",
        "auto": "స్వయంచాలకంగా (సిఫారసు)",
        "always": "ఎప్పుడూ (RAMలోకి సరిపోతే)",
        "never": "ఎప్పుడూ కాదు (ఒకటి వరుసగా)",
        "desc": (
            "Ollama GPUపై ఉంటే, అనేక స్థానిక మోడల్సను ఒకే సమయంలో సేవించడం "
            "వేగంగా ఉంటుంది. CPUపై సమాంతరంగా ప్రతి మోడల్ చాలా పొడవుగా "
            "ఉంటుంది: యాప్ దానిని కొలిచి తెలియజేస్తుంది."
        ),
    },
    "tr": {
        "label": "Yerel modelleri paralel",
        "auto": "Otomatik (önerilir)",
        "always": "Her zaman (RAM'e sığıyorsa)",
        "never": "Hiçbir zaman (tek tek)",
        "desc": (
            "Ollama GPU'daysa birden fazla yerel modeli aynı anda sunmak daha "
            "hızlıdır. CPU'da paralel çalıştırıldığında her model çok yavaşlar: "
            "uygulama bunu ölçer ve uyarır."
        ),
    },
    "ur": {
        "label": "مقامی ماڈلز متوازی",
        "auto": "خودکار (تجویز کردہ)",
        "always": "ہمیشہ (اگر RAM میں ٹ جائے)",
        "never": "کبھی نہیں (ایک ایک کر کے)",
        "desc": (
            "GPU پر Ollama کے ساتھ کئی مقامی ماڈلز ایک ساتھ فراہم کرنا تیز ہوتا ہے۔ "
            "CPU پر متوازی طریقے سے ہر ماڈل بہت سست ہو جاتا ہے: ایپ اسے ناپ کر "
            "بتاتی ہے۔"
        ),
    },
    "vi": {
        "label": "Mô hình cục bộ chạy song song",
        "auto": "Tự động (khuyến nghị)",
        "always": "Luôn luôn (nếu vừa RAM)",
        "never": "Không bao giờ (từng cái một)",
        "desc": (
            "Khi Ollama chạy trên GPU, phục vụ nhiều mô hình cục bộ cùng lúc sẽ "
            "nhanh hơn. Trên CPU, chạy song song khiến mỗi mô hình chậm hơn nhiều: "
            "ứng dụng sẽ đo và báo cho bạn biết."
        ),
    },
    "zh": {
        "label": "本地模型并行",
        "auto": "自动（推荐）",
        "always": "总是（内存足够时）",
        "never": "从不（一次一个）",
        "desc": (
            "当 Ollama 使用 GPU 时，同时服务多个本地模型会更快。"
            "在 CPU 上并行运行时，每个模型都会慢很多：应用会测量并提醒你。"
        ),
    },
}

UBICACION = {
    "label": ("settings", "parallel_local_models"),
    "auto": ("settings", "parallel_local_models_auto"),
    "always": ("settings", "parallel_local_models_always"),
    "never": ("settings", "parallel_local_models_never"),
    "desc": ("settings", "parallel_local_models_description"),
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

        for key, (seccion, nombre) in UBICACION.items():
            data.setdefault(seccion, collections.OrderedDict())[nombre] = T[code][key]

        with open(path, "w", encoding="utf-8") as fh:
            json.dump(data, fh, ensure_ascii=False, indent=2)
            fh.write("\n")
        changed += 1

    print(f"Idiomas actualizados: {changed}")
    print(
        "Claves anadidas: settings.parallel_local_models, "
        "settings.parallel_local_models_auto, "
        "settings.parallel_local_models_always, "
        "settings.parallel_local_models_never, "
        "settings.parallel_local_models_description"
    )


if __name__ == "__main__":
    main()

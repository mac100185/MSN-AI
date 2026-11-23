#!/usr/bin/env python3
"""
Actualiza las claves de la seccion "settings" relacionadas con el
razonamiento (E20) en los 22 idiomas:

  settings.model_thinking_auto / _on / _off   (nombres mas claros)
  settings.model_thinking_description          (descripcion actualizada)
  settings.model_thinking_disabled_slow        (aviso de una linea)
  settings.model_thinking_disabled_no_fit      (aviso de una linea)
"""
import collections
import json
import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))

# Textos en español (base) y traducciones por idioma.
T = {
    "es": {
        "auto": "Automático (recomendado)",
        "on": "Siempre (se ve el razonamiento, más lento)",
        "off": "Nunca (respuestas más rápidas)",
        "description": (
            "El razonamiento se muestra plegado. En modo «Automático» se pide solo si "
            "cabe en el tiempo de espera: si no cabe, se desactiva y te avisa. "
            "El presupuesto de tokens se ajusta a lo que cada modelo necesita de "
            "verdad (medido sobre la marcha), así que los turnos van más rápido. "
            "Fuerza «Siempre» para leer el razonamiento, o «Nunca» para respuestas "
            "inmediatas."
        ),
        "disabled_slow": "{model}: se desactivó el razonamiento porque tarda demasiado. Usa «Siempre» si lo quieres leer.",
        "disabled_no_fit": "{model}: se desactivó el razonamiento porque no cabe en el tiempo de espera. Usa «Siempre» si lo quieres igualmente.",
    },
    "en": {
        "auto": "Automatic (recommended)",
        "on": "Always (reasoning is shown, slower)",
        "off": "Never (faster answers)",
        "description": (
            "Reasoning is shown collapsed. In «Automatic» mode it is only requested if it "
            "fits in the time budget: if it does not, it is turned off and you are told. "
            "The token budget is adjusted to what each model actually needs (measured as "
            "it goes), so turns are faster. Force «Always» to read the reasoning, or "
            "«Never» for immediate answers."
        ),
        "disabled_slow": "{model}: reasoning was turned off because it takes too long. Use «Always» if you want to read it.",
        "disabled_no_fit": "{model}: reasoning was turned off because it does not fit in the time budget. Use «Always» if you want it anyway.",
    },
    "ar": {
        "auto": "تلقائي (موصى به)",
        "on": "دائمًا (يُعرض التفكير، أبطأ)",
        "off": "أبدًا (إجابات أسرع)",
        "description": "يُعرض التفكير مطويًا. في وضع «تلقائي» يُطلب فقط إذا كان يناسب وقت الانتظار، وإذا لم يناسب فسيُعطَّل وسيُخبرك التطبيق. El presupuesto de tokens se ajusta a lo que cada modelo necesita de verdad.",
        "disabled_slow": "{model}: se desactivó el razonamiento porque tarda demasiado. Usa «دائمًا» si lo quieres leer.",
        "disabled_no_fit": "{model}: se desactivó el razonamiento porque no cabe en el tiempo de espera. Usa «دائمًا» si lo quieres igualmente.",
    },
    "ay": {
        "auto": "Automático (recomendado)",
        "on": "Siempre (se ve el razonamiento, más lento)",
        "off": "Nunca (respuestas más rápidas)",
        "description": "El razonamiento se muestra plegado. En modo «Automático» se pide solo si cabe en el tiempo de espera: si no cabe, se desactiva y te avisa. El presupuesto de tokens se ajusta a lo que cada modelo necesita de verdad.",
        "disabled_slow": "{model}: se desactivó el razonamiento porque tarda demasiado. Usa «Siempre» si lo quieres leer.",
        "disabled_no_fit": "{model}: se desactivó el razonamiento porque no cabe en el tiempo de espera. Usa «Siempre» si lo quieres igualmente.",
    },
    "bn": {
        "auto": "স্বয়ংক্রিয় (প্রস্তাবিত)",
        "on": "সর্বদা (রিজনিং দেখা যায়, ধীর)",
        "off": "কখনও নয় (দ্রুত উত্তর)",
        "description": "রিজনিং ভাঁজ করে দেখানো হয়। «স্বয়ংক্রিয়» মোডে এটি অপেক্ষার সময়ে ঢুকলে শুধু চাওয়া হয়, না ঢুকলে বন্ধ করে জানানো হয়। টোকেন বাজেট প্রতিটি মডেলের প্রকৃত চাহিদা অনুযায়ী মাপা হয়।",
        "disabled_slow": "{model}: রিজনিং বন্ধ করা হয়েছে কারণ এতে অনেক সময় লাগে। পড়তে চাইলে «সর্বদা» ব্যবহার করুন।",
        "disabled_no_fit": "{model}: রিজনিং বন্ধ করা হয়েছে কারণ এটি অপেক্ষার সময়ে ঢোকে না। তবুও চাইলে «সর্বদা» ব্যবহার করুন।",
    },
    "de": {
        "auto": "Automatisch (empfohlen)",
        "on": "Immer (Denkprozess wird sichtbar, langsamer)",
        "off": "Nie (schnellere Antworten)",
        "description": "Der Denkprozess wird eingeklappt angezeigt. Im Modus «Automatisch» wird er nur angefordert, wenn er in die Wartezeit passt; passt er nicht, wird er abgeschaltet und du informiert. Das Token-Budget wird an das tatsächliche Bedürfnis des Modells angepasst.",
        "disabled_slow": "{model}: Der Denkprozess wurde abgeschaltet, weil er zu lange dauert. Nutze «Immer», wenn du ihn lesen willst.",
        "disabled_no_fit": "{model}: Der Denkprozess wurde abgeschaltet, weil er nicht in die Wartezeit passt. Nutze «Immer», wenn du ihn trotzdem willst.",
    },
    "fr": {
        "auto": "Automatique (recommandé)",
        "on": "Toujours (le raisonnement est visible, plus lent)",
        "off": "Jamais (réponses plus rapides)",
        "description": "Le raisonnement est affiché replié. En mode «Automatique», il n'est demandé que s'il tient dans le temps d'attente ; sinon il est désactivé et vous êtes prévenu. Le budget de tokens s'ajuste au besoin réel de chaque modèle.",
        "disabled_slow": "{model} : le raisonnement a été désactivé car il prend trop de temps. Utilisez «Toujours» pour le lire.",
        "disabled_no_fit": "{model} : le raisonnement a été désactivé car il ne tient pas dans le temps d'attente. Utilisez «Toujours» si vous le voulez quand même.",
    },
    "hi": {
        "auto": "स्वचालित (अनुशंसित)",
        "on": "हमेशा (तर्कण दिखता है, धीमा)",
        "off": "कभी नहीं (तेज़ उत्तर)",
        "description": "तर्कण को मोड़कर दिखाया जाता है। «स्वचालित» मोड में इसे केवल तभी माँगा जाता है जब यह प्रतीक्षा समय में फिट हो; नहीं होने पर इसे बंद कर दिया जाता है और आपको बताया जाता है। टोकन बजट हर मॉडल की असली ज़रूरत के अनुसार तय होता है।",
        "disabled_slow": "{model}: तर्कण बंद कर दिया गया क्योंकि इसमें बहुत समय लगता है। पढ़ना हो तो «हमेशा» चुनें।",
        "disabled_no_fit": "{model}: तर्कण बंद कर दिया गया क्योंकि यह प्रतीक्षा समय में फिट नहीं होता। फिर भी चाहिए तो «हमेशा» चुनें।",
    },
    "id": {
        "auto": "Otomatis (disarankan)",
        "on": "Selalu (penalaran terlihat, lebih lambat)",
        "off": "Tidak pernah (jawaban lebih cepat)",
        "description": " Penalaran ditampilkan terlipat. Pada mode «Otomatis», penalaran hanya diminta jika muat dalam waktu tunggu; jika tidak, dinonaktifkan dan Anda diberi tahu. Anggaran token disesuaikan dengan kebutuhan nyata setiap model.",
        "disabled_slow": "{model}: penalaran dinonaktifkan karena terlalu lama. Gunakan «Selalu» jika ingin membacanya.",
        "disabled_no_fit": "{model}: penalaran dinonaktifkan karena tidak muat dalam waktu tunggu. Gunakan «Selalu» jika tetap inginnya.",
    },
    "ja": {
        "auto": "自動（推奨）",
        "on": "常に表示（推論が見えます。遅くなります）",
        "off": "なし（すぐに回答します）",
        "description": "推論は折りたたんで表示されます。「自動」モードでは待機時間に収まる場合のみ推論を依頼し、収まらない場合は自動的に無効にして通知します。トークン予算は各モデルが実際に必要とする量に合わせて調整されます。",
        "disabled_slow": "{model}：推論に時間がかかりすぎるため無効にしました。読むには「常に表示」を選んでください。",
        "disabled_no_fit": "{model}：推論が待機時間に収まらないため無効にしました。それでも使うには「常に表示」を選んでください。",
    },
    "ko": {
        "auto": "자동 (권장)",
        "on": "항상 (추론이 보이지만 느려짐)",
        "off": "사용 안 함 (더 빠른 답변)",
        "description": "추론은 접어서 표시됩니다. 「자동」 모드에서는 대기 시간에 들어갈 때만 추론을 요청하고, 들어가지 않으면 자동으로 끄고 알려줍니다. 토큰 예산은 각 모델이 실제로 필요로 하는 양에 맞춰 조정됩니다.",
        "disabled_slow": "{model}: 추론이 너무 오래 걸려 꺼졌습니다. 읽으려면 「항상」을 선택하세요.",
        "disabled_no_fit": "{model}: 추론이 대기 시간에 들어가지 않아 꺼졌습니다. 그래도 쓰려면 「항상」을 선택하세요.",
    },
    "mr": {
        "auto": "स्वयंचलित (शिफारस केल्याप्रमाणे)",
        "on": "नेहमी (विचार दिसतो, हळू)",
        "off": "कधीही नाही (झटपट उत्तरे)",
        "description": "विचार मोडून दाखवला जातो. «स्वयंचलित» मोडमे तो प्रतीक्षा वेळेत बसत असेल तेवहाच विचार मागितला जातो; बसत नसेल तर तो बंद केला जातो आणि सांगितले जाते.",
        "disabled_slow": "{model}: विचार खूप वेळ खातो त्यामुळे बंद केला. वाचायचे असल्यास «नेहमी» निवडा.",
        "disabled_no_fit": "{model}: विचार प्रतीक्षा वेळेत बसत नाही त्यामुळे बंद केला. तरी वाचायचे असल्यास «नेहमी» निवडा.",
    },
    "pa": {
        "auto": "ਸਵੈਚਾਲਿ (ਸਿਫ਼ਾਰਸ਼ ਕੀਤਾ)",
        "on": "ਹਮੇਸ਼ਾ (ਸੋਚ ਦਿਸਦੀ ਹੈ, ਹੌਲੀ)",
        "off": "ਕਦੇ ਨਹੀਂ (ਤੇਜ਼ ਜਵਾਬ)",
        "description": "ਸੋਚ ਨੂੱਰ ਮੁੜਾਇਆ ਹੁਆਂ ਦਿਸਦਾ ਹੈ। «ਸਵੈਚਾਲਿ» ਮੋਡ ਵਿੱਚ ਇਹ ਸਿਰਫ਼ ਤਦੋਂ ਮੰਗਿਆ ਜਾਂਦਾ ਹੈ ਜਦੋਂ ਇਹ ਇਂਤਜ਼ਾਰ ਦੇ ਸਮੇਂ ਵਿੱਚ ਸਮਾਉਂ; ਨਹੀਂ ਤਾਂ ਬੰਦ ਕਰ ਦਿੱਤਾ ਹੈ ਅਤੇ ਦੱਸਿਆ ਜਾਂਦਾ ਹੈ।",
        "disabled_slow": "{model}: ਸੋਚ ਬੰਦ ਕਰ ਦਿੱਤੀ ਗਈ ਕਿਉਂਕਿ ਇਹ ਬਹੁਤ ਸਮਾਂ ਲੈਂਦਾ ਹੈ। ਪੜ੍ਹਨਾ ਚਾਹੁੰ ਤਾਂ «ਹਮੇਸ਼ਾ» ਚੁਣੋ।",
        "disabled_no_fit": "{model}: ਸੋਚ ਬੰਦ ਕਰ ਦਿੱਤੀ ਗਈ ਕਿਉਂਕਿ ਇਹ ਇੰਤਜ਼ਾਰ ਦੇ ਸਮੇਂ ਵਿੱਚ ਨਹੀਂ ਸਮਾਉਂਦਾ। ਫਿਰ ਵੀ ਪੜ੍ਹਣਾ ਚਾਹੁੰ ਤਾਂ «ਹਮੇਸ਼ਾ» ਚੁਣੋ।",
    },
    "pt": {
        "auto": "Automático (recomendado)",
        "on": "Sempre (o raciocínio aparece, mais lento)",
        "off": "Nunca (respostas mais rápidas)",
        "description": "O raciocínio aparece recolhido. No modo «Automático» só é pedido se couber no tempo de espera; se não couber, é desligado e é avisado. O orçamento de tokens ajusta-se ao que cada modelo realmente precisa.",
        "disabled_slow": "{model}: o raciocínio foi desligado porque demora muito. Use «Sempre» se o quiser ler.",
        "disabled_no_fit": "{model}: o raciocínio foi desligado porque não cabe no tempo de espera. Use «Sempre» se o quiser na mesma.",
    },
    "qu": {
        "auto": "Kikinray (munaspa)",
        "on": "Sapa (yuyaynin kaqtaq, ñawqaq)",
        "off": "Mana rayku (kutawpaq chaskichaq)",
        "description": "Yuyaynin hunt'asqa rikuchisqa. «Kikinray» ñiqinpi chaskichasqaqaqmi rikuchisqa, chawpi tinkichisqa mana piwasqanchikta chinkachin; mana piwaspas chinkasqa, chaymanta willaykusqan.",
        "disabled_slow": "{model}: yuyaynin takkaykusqa rantinkipas chinkasqa. Yuyayta yuyachunpaq «Sapa» llallawa.",
        "disabled_no_fit": "{model}: yuyaynin tinkichisqa mana piwasqanchikta chinkasqa. Payllata yuyachunpaq «Sapa» llallawa.",
    },
    "ru": {
        "auto": "Автоматически (рекомендуется)",
        "on": "Всегда (размышления видны, медленнее)",
        "off": "Никогда (быстрые ответы)",
        "description": "Размышления показываются свёрнутыми. В режиме «Автоматически» их запрашивают, только если они помещаются в ожидание; если нет — отключают и сообщают об этом. Бюджет токенов подстраивается под реальную потребность каждой модели.",
        "disabled_slow": "{model}: размышления отключены, они занимают слишком много времени. Выберите «Всегда», если хотите их читать.",
        "disabled_no_fit": "{model}: размышления отключены, они не помещаются в ожидание. Выберите «Всегда», если всё равно хотите их.",
    },
    "ta": {
        "auto": "தானியாக (பரிந்துரைக்கப்படுகிறது)",
        "on": "எப்பவும் (சிந்தனை தெரியும், மெதுவாக)",
        "off": "ஒருபோதும் இல்லை (விரைவான பதில்கள்)",
        "description": "சிந்தனை மூடப்பட்டு காட்டப்படுகிறது. «தானியாக» பயன்முறையில் காத்திருக்கும் நேரத்தில் மட்டுமே கேட்கப்படுகிறது; பொருந்தாவிட்டால் அது அணைக்கப்பட்டு தெரிவிக்கப்படும்.",
        "disabled_slow": "{model}: சிந்தனை அதிக நேரம் எடுத்ததால் அணைக்கப்பட்டது. படிக்க «எப்பவும்» தேர்ந்தெடுக்கவும்.",
        "disabled_no_fit": "{model}: சிந்தனை காத்திருக்கும் நேரத்தில் பொருந்தாததால் அணைக்கப்பட்டது. என்றும் வேண்டுமென்றால் «எப்பவும்» தேர்ந்தெடுக்கவும்.",
    },
    "te": {
        "auto": "స్వయంచాలకంగా (సిఫారసు)",
        "on": "ఎప్పుడూ (ఆలోచన కనిపిస్తుంది, నెమ్మది)",
        "off": "ఎప్పుడూ కాదు (వేగవంతమైన సమాధానాలు)",
        "description": "ఆలోచన ముడిచి కనిపిస్తుంది. «స్వయంచాలకంగా» మోడ్‌లో అపేక్ష సమయంలో సరిపోతే మాత్రమే అడుగుతుంది; సరిపోకపోతే ఆపి తెలియజేస్తుంది.",
        "disabled_slow": "{model}: ఆలోచన చాలా సమయం తీసుకోవడంతో ఆపేశారు. చదవాలంటే «ఎప్పుడూ» ఎంచుకోండి.",
        "disabled_no_fit": "{model}: ఆలోచన అపేక్ష సమయంలో సరిపోకకపోవడంతో ఆపేశారు. ఇప్పటికీ కావాలంటే «ఎప్పుడూ» ఎంచుకోండి.",
    },
    "tr": {
        "auto": "Otomatik (önerilir)",
        "on": "Her zaman (düşünme görünür, daha yavaş)",
        "off": "Hiçbir zaman (daha hızlı yanıtlar)",
        "description": "Düşünme katlanmış olarak gösterilir. «Otomatik» modda yalnızca bekleme süresine sığdığında istenir; sığmazsa kapatılır ve bildirilir. Token bütçesi her modelin gerçekten ihtiyacına göre ayarlanır.",
        "disabled_slow": "{model}: düşünme çok uzun sürdüğü için kapatıldı. Okumak için «Her zaman» seçin.",
        "disabled_no_fit": "{model}: düşünme bekleme süresine sığmadığı için kapatıldı. Yine de istiyorsanız «Her zaman» seçin.",
    },
    "ur": {
        "auto": "خودکار (تجویز کردہ)",
        "on": "ہمیشہ (سوچ کھلتا ہے، سست)",
        "off": "کبھی نہیں (تیز جوابات)",
        "description": "سوچ کو تاش کر کے دکھایا جاتا ہے۔ «خودکار» موڈ میں صرف اُس وقت مانگا جاتا ہے جب انتظار کے وقت میں ٹھب جائے؛ ورنہ بند کر دیا جاتا ہے اور بتا دیا جاتا ہے۔",
        "disabled_slow": "{model}: سوچ بہت وقت لے کر ہے اس لیے بند کر دیا گیا۔ پڑھنے کے لیے «ہمیشہ» منتخب کریں۔",
        "disabled_no_fit": "{model}: سوچ انتظار کے وقت میں نہیں ٹھبتا اس لیے بند کر دیا گیا۔ پھر بھی چاہیں تو «ہمیشہ» منتخب کریں۔",
    },
    "vi": {
        "auto": "Tự động (khuyến nghị)",
        "on": "Luôn luôn (thấy phần suy luận, chậm hơn)",
        "off": "Không bao giờ (trả lời nhanh hơn)",
        "description": "Phần suy luận hiển thị ở dạng thu gọn. Ở chế độ «Tự động», nó chỉ được yêu cầu nếu vừa với thời gian chờ; nếu không vừa thì tắt đi và thông báo cho bạn. Ngân sách token được điều chỉnh theo đúng nhu cầu thực tế của từng mô hình.",
        "disabled_slow": "{model}: đã tắt phần suy luận vì mất quá nhiều thời gian. Dùng «Luôn luôn» nếu bạn muốn đọc.",
        "disabled_no_fit": "{model}: đã tắt phần suy luận vì không vừa thời gian chờ. Dùng «Luôn luôn» nếu vẫn muốn dùng.",
    },
    "zh": {
        "auto": "自动（推荐）",
        "on": "始终（会显示思考过程，更慢）",
        "off": "从不（回答更快）",
        "description": "思考过程以折叠形式显示。在「自动」模式下，只有当它能放进等待时间时才会请求；放不下时会自动关闭并通知你。令牌预算会按每个模型的实际需要调整。",
        "disabled_slow": "{model}：思考过程耗时太长，已自动关闭。想阅读请选择「始终」。",
        "disabled_no_fit": "{model}：思考过程放不进等待时间，已自动关闭。仍想使用请选择「始终」。",
    },
}

KEYS = {
    "auto": "model_thinking_auto",
    "on": "model_thinking_on",
    "off": "model_thinking_off",
    "description": "model_thinking_description",
    "disabled_slow": "model_thinking_disabled_slow",
    "disabled_no_fit": "model_thinking_disabled_no_fit",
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

        settings = data.setdefault("settings", collections.OrderedDict())
        for key, name in KEYS.items():
            settings[name] = T[code][key]

        with open(path, "w", encoding="utf-8") as fh:
            json.dump(data, fh, ensure_ascii=False, indent=2)
            fh.write("\n")
        changed += 1

    print(f"Idiomas actualizados: {changed}")
    print("Claves actualizadas/anadidas en settings:")
    for name in KEYS.values():
        print(f"  settings.{name}")


if __name__ == "__main__":
    main()

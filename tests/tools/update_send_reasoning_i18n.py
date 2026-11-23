#!/usr/bin/env python3
"""Añade las claves del interruptor "enviar el razonamiento al modelo".

  settings.send_reasoning            -> etiqueta
  settings.send_reasoning_off        -> opción "No (recomendado)"
  settings.send_reasoning_on         -> opción "Sí"
  settings.send_reasoning_description -> explicación
"""
import collections
import json
import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))

T = {
    "ar": {
        "settings.send_reasoning": "إرسال الاستدلال إلى النموذج",
        "settings.send_reasoning_off": "لا (موصى به)",
        "settings.send_reasoning_on": "نعم",
        "settings.send_reasoning_description": "يُعرض الاستدلال على المستخدم دائمًا، لكنه لا يُعاد إرساله إلى النموذج في الأدوار التالية. لا يدعم Ollama الاستدلال كمدخل: إعادة إرساله تصل كنص عادي ولا يستطيع النموذج متابعة استدلاله، لذا يُستهلك السياق دون فائدة. فعّله إذا أردت أن يرى النموذج استدلالاته السابقة.",
    },
    "ay": {
        "settings.send_reasoning": "Kachayta kullawman apachiy",
        "settings.send_reasoning_off": "Mana (misk'arichisqa)",
        "settings.send_reasoning_on": "Ari",
        "settings.send_reasoning_description": "Kachay q'umptas rikuchisqa icha, kanchata mana kullawman apachisqa. Ollama mana kachayta chaskin suyta kullaw chaskichisqa: apachiy chiqap k'umpta hina llamk'uchisqa, chaymanta kullaw mana puritiyta chayllamk'usuñchiti. Chayta yachayta chink'ata sapaqk'ullayta churayk'ina.",
    },
    "bn": {
        "settings.send_reasoning": "মডেলকে যুক্তিবিদ্যা পাঠান",
        "settings.send_reasoning_off": "না (প্রস্তাবিত)",
        "settings.send_reasoning_on": "হ্যাঁ",
        "settings.send_reasoning_description": "যুক্তিবিদ্যা ব্যবহারকারীকে সবসময় দেখানো হয়, কিন্তু পরবর্তী টার্নে তা মডেলকে পাঠানো হয় না। Ollama যুক্তিবিদ্যা ইনপুট হিসেবে গ্রহণ করে না: সেটি সাধারণ লেখা হিসেবে পৌঁছে এবং মডেল তার যুক্তিবিদ্যা চালিয়ে যেতে পারে না, তাই শুধু প্রসঙ্গ নষ্ট হয়। আপনি চাইলে মডেলকে তার নিজস্ব যুক্তিবিদ্যা দেখাতে সক্রিয় করুন।",
    },
    "de": {
        "settings.send_reasoning": "Denkprozess an das Modell senden",
        "settings.send_reasoning_off": "Nein (empfohlen)",
        "settings.send_reasoning_on": "Ja",
        "settings.send_reasoning_description": "Der Denkprozess wird dem Nutzer immer angezeigt, aber in den folgenden Turns nicht an das Modell zurückgesendet. Ollama akzeptiert Denken nicht als Eingabe: Es kommt als normaler Text an und das Modell kann seinen Denkprozess nicht fortsetzen, sodass nur Kontext verbraucht wird. Aktiviere dies, wenn das Modell auch seine eigenen Denkprozesse sehen soll.",
    },
    "en": {
        "settings.send_reasoning": "Send the reasoning to the model",
        "settings.send_reasoning_off": "No (recommended)",
        "settings.send_reasoning_on": "Yes",
        "settings.send_reasoning_description": "The reasoning is always shown to you, but it is not sent back to the model in later turns. Ollama does not accept reasoning as input: it arrives as plain text and the model cannot continue its reasoning, so only context is wasted. Turn it on if you want the model to see its own reasoning as well.",
    },
    "es": {
        "settings.send_reasoning": "Enviar el razonamiento al modelo",
        "settings.send_reasoning_off": "No (recomendado)",
        "settings.send_reasoning_on": "Sí",
        "settings.send_reasoning_description": "El razonamiento se te muestra siempre, pero no se le reenvía al modelo en los turnos siguientes. Ollama no admite el razonamiento como entrada: llega como texto plano y el modelo no puede continuar su razonamiento, así que solo se gasta contexto. Actívalo si quieres que el modelo vea también sus propios razonamientos.",
    },
    "fr": {
        "settings.send_reasoning": "Envoyer le raisonnement au modèle",
        "settings.send_reasoning_off": "Non (recommandé)",
        "settings.send_reasoning_on": "Oui",
        "settings.send_reasoning_description": "Le raisonnement vous est toujours affiché, mais il n'est pas renvoyé au modèle lors des tours suivants. Ollama n'accepte pas le raisonnement en entrée : il arrive comme du texte ordinaire et le modèle ne peut pas poursuivre son raisonnement, seul le contexte est gaspillé. Activez-le si vous voulez que le modèle voie aussi ses propres raisonnements.",
    },
    "hi": {
        "settings.send_reasoning": "तर्क को मॉडल को भेजें",
        "settings.send_reasoning_off": "नहीं (अनुशंसित)",
        "settings.send_reasoning_on": "हाँ",
        "settings.send_reasoning_description": "तर्क आपको हमेशा दिखाया जाता है, लेकिन अगले टर्न में इसे मॉडल को वापस नहीं भेजा जाता। Ollama तर्क को इनपुट के रूप में स्वीकार नहीं करता: यह सादा टेक्स्ट के रूप में पहुँचता है और मॉडल अपना तर्क जारी नहीं रख सकता, इसलिए केवल संदर्भ खर्च होता है। इसे चालू करें यदि आप चाहते हैं कि मॉडल अपना तर्क भी देखे।",
    },
    "id": {
        "settings.send_reasoning": "Kirim penalaran ke model",
        "settings.send_reasoning_off": "Tidak (disarankan)",
        "settings.send_reasoning_on": "Ya",
        "settings.send_reasoning_description": "Penalaran selalu ditampilkan kepada Anda, tetapi tidak dikirim kembali ke model pada giliran berikutnya. Ollama tidak menerima penalaran sebagai input: penalaran itu tiba sebagai teks biasa dan model tidak dapat melanjutkan penalarannya, sehingga hanya konteks yang terbuang. Aktifkan jika Anda ingin model melihat penalarannya sendiri juga.",
    },
    "ja": {
        "settings.send_reasoning": "推論をモデルに送信する",
        "settings.send_reasoning_off": "いいえ（推奨）",
        "settings.send_reasoning_on": "はい",
        "settings.send_reasoning_description": "推論は常にあなたに表示されますが、次のターンでモデルに送り返されることはありません。Ollama は推論を入力として受け付けません。通常のテキストとして届くため、モデルは推論を継続できず、コンテキストだけが無駄になります。モデルにも自分の推論を見せてほしい場合は有効にしてください。",
    },
    "ko": {
        "settings.send_reasoning": "추론을 모델에 보내기",
        "settings.send_reasoning_off": "아니오 (권장)",
        "settings.send_reasoning_on": "예",
        "settings.send_reasoning_description": "추론은 항상 사용자에게 표시되지만, 다음 턴에서 모델로 다시 전달되지는 않습니다. Ollama는 추론을 입력으로 받지 않으므로 일반 텍스트로 전달되어 모델이 추론을 이어갈 수 없고, 컨텍스트만 낭비됩니다. 모델이 자신의 추론도 보게 하려면 켜세요.",
    },
    "mr": {
        "settings.send_reasoning": "तर्क मॉडेलला पाठवा",
        "settings.send_reasoning_off": "नाही (शिफारस केली)",
        "settings.send_reasoning_on": "होय",
        "settings.send_reasoning_description": "तर्क तुम्हाला नेहमी दाखवला जातो, पण पुढील फेरीत मॉडेलला तो पाठवला जात नाही. Ollama ला तर्क इनपुट म्हणून स्वीकारत नाही: तो साध्या मजकूर स्वरूपात पोहोचतो आणि मॉडेल त्याचा तर्क पुढे चालू ठेवू शकत नाही, त्यामुळे फक्त कॉन्टेक्स्ट वाया जातो. मॉडेलला त्याचा स्वतःचा तर्कही दिसावा असेल तर चालू करा.",
    },
    "pa": {
        "settings.send_reasoning": "ਮਾਡਲ ਨੂੰ ਤਰਕ ਭੇਜੋ",
        "settings.send_reasoning_off": "ਨਹੀਂ (ਸਿਫ਼ਾਰਸ਼ ਕੀਤਾ)",
        "settings.send_reasoning_on": "ਹਾਂ",
        "settings.send_reasoning_description": "ਤਰਕ ਤੁਹਾਨੂੰ ਹਮੇਸ਼ਾ ਦਿਖਾਇਆ ਜਾਂਦਾ ਹੈ, ਪਰ ਅਗਲੇ ਟਰਨਾਂ ਵਿੱਚ ਇਹ ਮਾਡਲ ਨੂੰ ਵਾਪਸ ਨਹੀਂ ਭੇਜਿਆ ਜਾਂਦਾ। Ollama ਤਰਕ ਨੂੰ ਇਨਪੁਟ ਵਜੋਂ ਨਹੀਂ ਲੈਂਦਾ: ਇਹ ਸਧਾਰਨ ਲਿਖਤ ਵਜੋਂ ਪਹੁੰਚਦਾ ਹੈ ਅਤੇ ਮਾਡਲ ਆਪਣਾ ਤਰਕ ਜਾਰੀ ਨਹੀਂ ਰੱਖ ਸਕਦਾ, ਸੋ ਸਿਰਫ਼ ਸੰਦਰਭ ਬਰਬਾਦ ਹੁੰਦਾ ਹੈ। ਜੇ ਤੁਸੀਂ ਚਾਹੁੰਦੇ ਹੋ ਕਿ ਮਾਡਲ ਆਪਣਾ ਤਰਕ ਵੀ ਵੇਖੇ, ਤਾਂ ਇਹ ਚਾਲੂ ਕਰੋ।",
    },
    "pt": {
        "settings.send_reasoning": "Enviar o raciocínio ao modelo",
        "settings.send_reasoning_off": "Não (recomendado)",
        "settings.send_reasoning_on": "Sim",
        "settings.send_reasoning_description": "O raciocínio é sempre mostrado a você, mas não é reenviado ao modelo nas rodadas seguintes. O Ollama não aceita raciocínio como entrada: ele chega como texto simples e o modelo não consegue continuar o próprio raciocínio, gastando apenas contexto. Ative se quiser que o modelo veja também os seus raciocínios.",
    },
    "qu": {
        "settings.send_reasoning": "Kullawman yuyayta apachiy",
        "settings.send_reasoning_off": "Mana (misk'arichisqa)",
        "settings.send_reasoning_on": "Ari",
        "settings.send_reasoning_description": "Yuyay q'umpta rikuchisqa icha, kanchata mana kullawman apachisqa mana. Ollama mana yuyayta chaskin suyta kullaw chaskichisqa: chayqaq k'umpta hina llamk'uchisqa, chaymanta kullaw mana yuyayninta rurayk'uñchiti, chaypi hina wasa yachayta usanchisqa. Kullawpaq yuyaytapas rikunaykipas chayta churayk'ina.",
    },
    "ru": {
        "settings.send_reasoning": "Отправлять рассуждение модели",
        "settings.send_reasoning_off": "Нет (рекомендуется)",
        "settings.send_reasoning_on": "Да",
        "settings.send_reasoning_description": "Рассуждение всегда показывается вам, но не отправляется обратно модели в следующих ходах. Ollama не принимает рассуждение на входе: оно приходит обычным текстом, и модель не может продолжить свои рассуждения, поэтому расходуется только контекст. Включите, если хотите, чтобы модель видела и свои рассуждения.",
    },
    "ta": {
        "settings.send_reasoning": "சிந்தனையை மாடலுக்கு அனுப்பு",
        "settings.send_reasoning_off": "இல்லை (பரிந்துரைக்கப்படுகிறது)",
        "settings.send_reasoning_on": "ஆம்",
        "settings.send_reasoning_description": "சிந்தனை உங்களுக்கு எப்போதும் காட்டப்படும், ஆனால் அடுத்த சுற்றுகளில் அது மாடலுக்கு மீண்டும் அனுப்பப்படாது. Ollama சிந்தனையை உள்ளீடாக ஏற்காது: அது சாதாரண உரையாக வந்து, மாடல் தன் சிந்தனையைத் தொடர முடியாது, எனவே சூழல் மட்டுமே விரயமாகும். மாடல் தன் சிந்தனையையும் காண வேண்டுமென்றால் இயக்கவும்.",
    },
    "te": {
        "settings.send_reasoning": "మననాన్ని మోడల్‌కు పంపండి",
        "settings.send_reasoning_off": "కాదు (సిఫార్సు చేయబడినది)",
        "settings.send_reasoning_on": "అవును",
        "settings.send_reasoning_description": "మననం మీకు ఎప్పుడూ కనిపిస్తుంది, కానీ తదుపరి వార్తల్లో అది మోడల్‌కు మళ్లీ పంపబడదు. Ollama మననాన్ని ఇన్‌పుట్‌గా అంగీకరించదు: అది సాధారణ పాఠ్యంగా చేరుతుంది, మోడల్ తన మననాన్ని కొనసాగించలేదు, అందువల్ల కాంటెక్స్ట్ మాత్రమే వృధం. మోడల్ తన మననాన్ని కూడా చూడాలనుకుంటే ప్రారంభించండి.",
    },
    "tr": {
        "settings.send_reasoning": "Akıl yürütmeyi modele gönder",
        "settings.send_reasoning_off": "Hayır (önerilir)",
        "settings.send_reasoning_on": "Evet",
        "settings.send_reasoning_description": "Akıl yürütme size her zaman gösterilir, ancak sonraki turlarda modele geri gönderilmez. Ollama akıl yürütmeyi girdi olarak kabul etmez: düz metin olarak ulaşır ve model kendi akıl yürütmesine devam edemez, böylece yalnızca bağlam harcanır. Modelin kendi akıl yürütmesini de görmesini istiyorsanız açın.",
    },
    "ur": {
        "settings.send_reasoning": "استدلال ماڈل کو بھیجیں",
        "settings.send_reasoning_off": "نہیں (تجویز کردہ)",
        "settings.send_reasoning_on": "ہاں",
        "settings.send_reasoning_description": "استدلال آپ کو ہمیشہ دکھایا جاتا ہے، لیکن اگلے موڈل میں ماڈل کو واپس نہیں بھیجا جاتا۔ Ollama استدلال کو ان پٹ کے طور پر قبول نہیں کرتا: یہ سادہ متن کے طور پر پہنچتا ہے اور ماڈل اپنا استدلال جاری نہیں رکھ سکتا، اس لیے صرف سیاق ضائع ہوتا ہے۔ اگر آپ چاہتے ہیں کہ ماڈل اپنا استدلال بھی دیکھے تو اسے آن کریں۔",
    },
    "vi": {
        "settings.send_reasoning": "Gửi suy luận cho mô hình",
        "settings.send_reasoning_off": "Không (khuyến nghị)",
        "settings.send_reasoning_on": "Có",
        "settings.send_reasoning_description": "Suy luận luôn được hiển thị với bạn, nhưng không được gửi lại cho mô hình ở các lượt sau. Ollama không chấp nhận suy luận làm đầu vào: nó đến dưới dạng văn bản thuần và mô hình không thể tiếp tục suy luận của mình, nên chỉ lãng phí ngữ cảnh. Bật nếu bạn muốn mô hình cũng thấy suy luận của chính nó.",
    },
    "zh": {
        "settings.send_reasoning": "将推理过程发送给模型",
        "settings.send_reasoning_off": "否（推荐）",
        "settings.send_reasoning_on": "是",
        "settings.send_reasoning_description": "推理过程始终会显示给你，但不会在后续轮次中回传给模型。Ollama 不接受推理作为输入：它会以纯文本形式送达，模型无法在此基础上继续推理，只会白白消耗上下文。如果希望模型也能看到自己的推理过程，请开启。",
    },
}


def set_nested(d, path, value):
    parts = path.split(".")
    cur = d
    for p in parts[:-1]:
        cur = cur.setdefault(p, {})
    cur[parts[-1]] = value


def main():
    lang_dir = os.path.join(ROOT, "lang")
    for fname in sorted(os.listdir(lang_dir)):
        if not fname.endswith(".json") or fname == "index.json":
            continue
        code = fname[:-5]
        if code not in T:
            print(f"  AVISO: sin traduccion para {code}")
            continue
        path = os.path.join(lang_dir, fname)
        with open(path, encoding="utf-8") as f:
            data = json.load(f, object_pairs_hook=collections.OrderedDict)
        for key, value in T[code].items():
            set_nested(data, key, value)
        with open(path, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
            f.write("\n")
        print(f"  OK {fname}")


if __name__ == "__main__":
    main()

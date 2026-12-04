#!/usr/bin/env python3
"""Anade (o actualiza) claves de traduccion en los 22 idiomas.

Se usa cuando la app necesita una clave nueva: el English es la base y el
resto de idiomas llevan su propia traduccion.

Uso:
    python3 tests/tools/anadir_claves_i18n.py

NOTAS (E62):
  - La lista de idiomas es la REAL (los 22 ficheros de lang/). Antes habia
    dos listas y la segunda pisaba a la primera: la primera ya era correcta.
  - Cada clave tiene su propia traduccion en cada idioma. Antes, varias
    traducciones de "continue_fix_failed" eran el texto de la INSTRUCCION
    (un bloque largo que el usuario no deberia ver en un aviso de error).
"""
import json
import pathlib

RAIZ = pathlib.Path(__file__).resolve().parents[2]
LANGS = RAIZ / "lang"

# Los 22 idiomas de la app (los ficheros que hay en lang/).
CODIGOS = [
    "ar", "ay", "bn", "de", "en", "es", "fr", "hi", "id", "ja", "ko",
    "mr", "pa", "pt", "qu", "ru", "ta", "te", "tr", "ur", "vi", "zh",
]

# clave -> { idioma: texto }
CLAVES = {
    # E65: los niveles de razonamiento que el servidor puede informar y que la
    # app no conocia (medido el 04/12/2026: "xhigh"). Ollama admite none,
    # minimal, low, medium, high, xhigh, max y ultra.
    "settings.reasoning_effort_minimal": {
        "ar": "الأدنى (لا يكاد يفكر، سريع جدًا)",
        "ay": "Qhatilla (uris mana yuyaschiyita, muy rapidu)",
        "bn": "সর্বনিম্ন (প্রায় ভাবেই না, খুব দ্রুত)",
        "de": "Minimal (denkt fast gar nicht nach, sehr schnell)",
        "en": "Minimal (barely thinks, very fast)",
        "es": "Mínimo (casi no razona, muy rápido)",
        "fr": "Minimal (ne pense presque pas, très rapide)",
        "hi": "न्यूनतम (लगभग सोचता ही नहीं, बहुत तेज़)",
        "id": "Minimal (hampir tidak berpikir, sangat cepat)",
        "ja": "最小 (ほとんど考えず、超高速)",
        "ko": "최소 (거의 생각하지 않음, 매우 빠름)",
        "mr": "किमान (जवळ याचाही विचार करत नाही, अतिशय वेगवान)",
        "pa": "ਨਿਊਨਤਮ (ਲਗਭਗ ਸੋਚਦਾ ਹੀ ਨਹੀਂ, ਬਹੁਤ ਤੇਜ਼)",
        "pt": "Mínimo (quase não pensa, muito rápido)",
        "qu": "Qhatilla (uris mana yuyaschiyita, muy rapidu)",
        "ru": "Минимум (почти не размышляет, очень быстро)",
        "ta": "மிகக் குறைவு (சொற்றதில்லை, மிக வேகம்)",
        "te": "కనిష్టం (దాదాపు ఆలోచించదు, చాలా వేగంగా)",
        "tr": "En az (neredeyse hi düşünmez, çok hızlı)",
        "ur": "کم ترین (تقریباً سوچتا ہی نہیں، بہت تیز)",
        "vi": "Tối thiểu (gần như không suy nghĩ, rất nhanh)",
        "zh": "最小（几乎不思考，非常快）",
    },
    "settings.reasoning_effort_minimal_short": {
        "ar": "الأدنى",
        "ay": "Qhatilla",
        "bn": "সর্বনিম্ন",
        "de": "Minimal",
        "en": "Minimal",
        "es": "Mínimo",
        "fr": "Minimal",
        "hi": "न्यूनतम",
        "id": "Minimal",
        "ja": "最小",
        "ko": "최소",
        "mr": "किमान",
        "pa": "ਨਿਊਨਤਮ",
        "pt": "Mínimo",
        "qu": "Qhatilla",
        "ru": "Минимум",
        "ta": "மிகக் குறைவு",
        "te": "కనిష్టం",
        "tr": "En az",
        "ur": "کم ترین",
        "vi": "Tối thiểu",
        "zh": "最小",
    },
    "settings.reasoning_effort_xhigh": {
        "ar": "أعلى بكثير (razona más de lo normal, más lento)",
        "ay": "Jachʼu hatta yachqa (achka yuyaschi, más lento)",
        "bn": "খুব উচ্চ (স্বাভাবিকের চেয়ে বেশি ভাবে, ধীর)",
        "de": "Sehr hoch (denkt mehr als üblich, langsamer)",
        "en": "Very high (thinks more than usual, slower)",
        "es": "Muy alto (razona más de lo normal, más lento)",
        "fr": "Très élevé (pense plus que d'habitude, plus lent)",
        "hi": "बहुत उच्च (सामान्य से ज़्यादा सोचता है, धीमा)",
        "id": "Sangat tinggi (berpikir lebih dari biasa, lebih lambat)",
        "ja": "非常に高い (通常より多く考え、遅くなる)",
        "ko": "매우 높음 (보통보다 많이 생각함, 더 느림)",
        "mr": "अत्यंत उच्च (नेहमीपेक्षा जास्त विचार करतो, हळू)",
        "pa": "ਬਹੁਤ ਉੱਚਾ (ਆਮ ਨਾਲੋਂ ਵੱਧ ਸੋਚਦਾ, ਹੌਲੀਆ)",
        "pt": "Muito alto (pensa mais que o normal, mais lento)",
        "qu": "Jachʼu hatta yachqa (achka yuyaschi, más lento)",
        "ru": "Очень высокий (думает больше обычного, медленнее)",
        "ta": "மிக உயர்ந்த (வழக்கத்தை விட அதிகம் சிந்திக்கும், மெதுவானது)",
        "te": "చాలా ఎక్కువ (సాధారణంగా కంటే ఎక్కువగా ఆలోచిస్తుంది, నెమ్మైనది)",
        "tr": "Çok yüksek (normalden fazla düşünür, daha yavaş)",
        "ur": "بہت زیادہ (عام سے زیادہ سوچتا ہے، سست)",
        "vi": "Rất cao (suy nghĩ nhiều hơn bình thường, chậm hơn)",
        "zh": "极高（比平常思考更多，更慢）",
    },
    "settings.reasoning_effort_xhigh_short": {
        "ar": "أعلى بكثير",
        "ay": "Jachʼu hatta",
        "bn": "খুব উচ্চ",
        "de": "Sehr hoch",
        "en": "Very high",
        "es": "Muy alto",
        "fr": "Très élevé",
        "hi": "बहुत उच्च",
        "id": "Sangat tinggi",
        "ja": "非常に高い",
        "ko": "매우 높음",
        "mr": "अत्यंत उच्च",
        "pa": "ਬਹੁਤ ਉੱਚਾ",
        "pt": "Muito alto",
        "qu": "Jachʼu hatta",
        "ru": "Очень высокий",
        "ta": "மிக உயர்ந்த",
        "te": "చాలా ఎక్కువ",
        "tr": "Çok yüksek",
        "ur": "بہت زیادہ",
        "vi": "Rất cao",
        "zh": "极高",
    },
    "settings.reasoning_effort_ultra": {
        "ar": "فائق (أقصى ما يستطيع)",
        "ay": "Ulta (maypi ati)",
        "bn": "চরম (যতটা সম্ভব)",
        "de": "Ultra (so viel wie möglich)",
        "en": "Ultra (as much as possible)",
        "es": "Extremo (todo lo que pueda)",
        "fr": "Ultra (autant que possible)",
        "hi": "अति उच्च (जितना संभव हो)",
        "id": "Ultra (sebanyak mungkin)",
        "ja": "ウルトラ (可能な限り)",
        "ko": "울트라 (가능한 한)",
        "mr": "अति उच्च (जितक��� शक्य)",
        "pa": "ਅਤਿ ਉੱਚਾ (ਜਿੰਦਾ ਹੋ ਸਕੇ)",
        "pt": "Extremo (o máximo que puder)",
        "qu": "Ulta (maypi ati)",
        "ru": "Ультра (как можно больше)",
        "ta": "அல்ட்ரா (முடியும்படி)",
        "te": "అల్ట్రా (వీలైనంతా)",
        "tr": "Ultra ( mümkün olan en fazla)",
        "ur": "ایکسٹرم (جتنی ممکن ہو)",
        "vi": "Cực đại (nhiều nhất có thể)",
        "zh": "超强（尽可能多）",
    },
    "settings.reasoning_effort_ultra_short": {
        "ar": "فائق",
        "ay": "Ulta",
        "bn": "চরম",
        "de": "Ultra",
        "en": "Ultra",
        "es": "Extremo",
        "fr": "Ultra",
        "hi": "अति उच्च",
        "id": "Ultra",
        "ja": "ウルトラ",
        "ko": "울트라",
        "mr": "अति उच्च",
        "pa": "ਅਤਿ ਉੱਚਾ",
        "pt": "Extremo",
        "qu": "Ulta",
        "ru": "Ультра",
        "ta": "அல்ட்ரா",
        "te": "అల్ట్రా",
        "tr": "Ultra",
        "ur": "ایکسٹرم",
        "vi": "Cực đại",
        "zh": "超强",
    },
    "chat.continue_instruction_fix_code": {
        "ar": "مهم: في هذا الدور لا تجيب عن سؤال جديد. الشيفرة التي سلّمتها بها خطأ نحوي، لذا لا يمكن أن تعمل. مهمتك هي إصلاحها، لا أن تستمر في الكتابة. سلّم كتلة الشيفرة المصححة كاملة فقط، بدءًا من علامات اللغة وانتهاءً بعلامات الإغلاق. بلا نثر وبلا شرح ولا تكرار للكتلة السابقة: الكتلة المصححة فقط.",
        "ay": "Wipa: man’a sutinchiyita, kay sumaq ruw qillata. Jaquñ ukham qillta. Bloke q’illta, ama kullkitaykit, uta musuq versiona utqay.",
        "bn": "গুরুত্বপূর্ণ: এই টার্নে আপনি নতুন প্রশ্নের উত্তর দিচ্ছেন না। আপনার দেওয়া কোডে সিনট্যাক্স ত্রুটি আছে, তাই সেটি কাজ করবে না। আপনার কাজ হলো সেটি ঠিক করা, লেখা চালিয়ে যাওয়া নয়। শুধু সংশোধিত ও সম্পূর্ণ কোড ব্লক দিন: ভাষার চিহ্ন দিয়ে শুরু করে সমাপ্তি চিহ্নে শেষ করুন। কোনো বর্ণনা নয়, ব্যাখ্যা নয়, আগের ব্লক পুনরাবৃত্তি নয়: শুধু সংশোধিত ব্লক।",
        "de": "WICHTIG: In diesem Zug beantwortest du KEINE neue Frage. Der Code, den du geliefert hast, hat einen Syntaxfehler und kann deshalb nicht funktionieren. Deine Aufgabe ist es, ihn zu KORRIGIEREN, nicht weiterzuschreiben. Liefere NUR den korrigierten, vollständigen Codeblock, beginnend mit den Sprach-Markierungen und endend mit den schließenden Markierungen. Kein Prosa, keine Erklärung, wiederhole nicht den vorherigen Block: nur den korrigierten Block.",
        "en": "IMPORTANT: in this turn you are NOT answering a new question. The code you delivered has a syntax error, so it cannot work. Your job is to FIX IT, not to keep writing. Deliver ONLY the corrected and complete code block, starting with the language fences and ending with the closing fences. Do not write prose, do not explain, do not repeat the previous block: just the corrected block.",
        "es": "IMPORTANTE: en este turno NO estás respondiendo a una pregunta nueva. El código que entregaste tiene un error de sintaxis, así que no puede funcionar. Tu trabajo es CORREGIRLO, no seguir escribiendo. Vuelve a entregar ÚNICAMENTE el bloque de código corregido y completo, empezando por las vallas del lenguaje y terminando en las vallas de cierre. No escribas prosa, no expliques, no repitas el bloque anterior: solo el bloque ya corregido.",
        "fr": "IMPORTANT : dans ce tour, tu ne réponds PAS à une nouvelle question. Le code que tu as livré contient une erreur de syntaxe, il ne peut donc pas fonctionner. Ton travail est de le CORRIGER, pas de continuer à écrire. Livre UNIQUEMENT le bloc de code corrigé et complet, en commençant par les marqueurs du langage et en les terminant par les marqueurs de fermeture. Pas de prose, pas d'explication, ne répète pas le bloc précédent : seulement le bloc corrigé.",
        "hi": "महत्वपूर्ण: इस टर्न में आप नए प्रश्न का उत्तर नहीं दे रहे हैं। आपके दिए गए कोड में सिंटैक्स त्रुटि है, इसलिए वह काम नहीं करेगा। आपका काम उसे ठीक करना है, लिखना जारी रखना नहीं। केवल सुधारा हुआ और पूरा कोड ब्लॉक दें: भाषा के चिह्नों से शुरू करें और समापन चिह्नों पर खत्म करें। न प्रोज़ लिखें, न व्याख्या दें, पिछला ब्लॉक दोहराएँ नहीं: सिर्फ सुधारा हुआ ब्लॉक।",
        "id": "PENTING: pada giliran ini kamu TIDAK menjawab pertanyaan baru. Kode yang kamu berikan punya galat sintaks, jadi tidak bisa jalan. Tugasmu adalah MEMPERBAIKINYA, bukan terus menulis. Kirim HANYA blok kode yang sudah diperbaiki dan lengkap, dimulai dari penanda bahasa dan diakhiri penanda penutup. Tanpa prosa, tanpa penjelasan, jangan ulangi blok sebelumnya: hanya blok yang sudah diperbaiki.",
        "ja": "重要：このターンでは新しい質問には答えないでください。あなたが渡したコードには構文エラーがあり、そのままでは動きません。あなたの仕事は書き続けることではなく、このコードを直すことです。言語のフェンスで始まり閉じフェンスで終わる、修正済みのコードブロックだけを返してください。説明文は不要です。前のブロックを繰り返さないでください。直したブロックだけです。",
        "ko": "중요: 이번 턴에서는 새로운 질문에 답하지 않습니다. 넘긴 코드에 구문 오류가 있어 그대로는 동작하지 않습니다. 계속 쓰는 게 아니라 이 코드를 고치는 것이 당신의 일입니다. 언어 표식으로 시작하고 닫는 표식으로 끝나는, 고쳐진 코드 블록 하나만 보내세요. 설명은 쓰지 말고, 앞의 블록을 반복하지 마세요. 고쳐진 블록만.",
        "mr": "महत्त्वाचे: या टर्नमध्ये तुम्ही नवीन प्रश्नाचे उत्तर देत नाही. तुम्ही दिलेल्या कोडमध्ये सिंटॅक्स त्रुटी आहे, म्हणून तो काम करणार नाही. तुमचे काम ते दुरुस्त करणे आहे — लिहिणे चालू ठेवणे नाही. फक्त दुरुस्त केलेला आणि पूर्ण कोड ब्लॉक द्या: भाषेच्या चिन्हांपासून सुरुवात करून समापन चिन्हांपर्यंत पूर्ण करा. साहित्य नको, स्पष्टीकरण नको, आधीचा ब्लॉक पुन्हा सांगू नका: फक्त दुरुस्त केलेला ब्लॉक.",
        "pa": "ਜ਼ਰੂਰੀ: ਇਸ ਟਰਨ ਵਿੱਚ ਤੁਸੀਂ ਨਵਾਂ ਸਵਾਲ ਦਾ ਜਵਾਬ ਨਹੀਂ ਦਿੰਦੇ। ਤੁਹਾਂ ਦੱਤਾ ਕੋਡ ਵਿੱਚ ਸਿੰਟੈਕਸ ਗਲਤੀ ਹੈ, ਇਸ ਲਈ ਉਹ ਕੰਮ ਨਹੀਂ ਕਰੇਗਾ। ਤੁਹਾਂ ਦਾ ਕੰਮ ਉਸਨੂੰ ਠੀਕ ਕਰਨਾ ਹੈ, ਲਿਖਦਾ ਰਹਿਣਾ ਨਹੀਂ। ਸਿਰਫ਼ ਠੀਕ ਕੀਤਾ ਅਤੇ ਪੂਰਾ ਕੋਡ ਬਲਾਕ ਭੇਜੋ: ਭਾਸ਼ਾ ਦੇ ਚਿੰਨ੍ਹਾਂ ਨਾਲ ਸ਼ੁਰੂ ਕਰੋ ਅਤੇ ਬੰਦ ਕਰਨ ਵਾਲੇ ਚਿੰਨ੍ਹਾਂ ਨਾਲ ਖਤਮ ਕਰੋ। ਕੋਈ ਵਿਆਖਿਆਨਾ ਨਹੀਂ, ਕੋਈ ਸਪਸ਼ਟੀਕਰਨ ਨਹੀਂ, ਪਿਛਲਾ ਬਲਾਕ ਦੁਹਰਾਓ ਨਹੀਂ: ਸਿਰਫ਼ ਠੀਕ ਕੀਤਾ ਬਲਾਕ।",
        "pt": "IMPORTANTE: neste turno NÃO estás a responder a uma pergunta nova. O código que entregaste tem um erro de sintaxe, por isso não pode funcionar. O teu trabalho é CORRIGI-LO, não continuar a escrever. Devolve APENAS o bloco de código corrigido e completo, começando pelas marcas da linguagem e terminando nas marcas de fecho. Não escrevas prosa, não expliques, não repitas o bloco anterior: só o bloco já corrigido.",
        "qu": "YUYANI: kayta mana sutinchiyita, mana achka rikuchkanakuyta. Chaskasqa kodenpi hatun qillqasqapas, mana rurichkanakuyta. Rurichina qayna pay, mana qillaypaq. Llapanmi rikuchisqan qillay: chaylla kanchisqapas rikuchisqapas, wataq qillaymanta qallarin.",
        "ru": "ВАЖНО: в этом ходе ты НЕ отвечаешь на новый вопрос. В отправленном тобой коде синтаксическая ошибка, поэтому он не работает. Твоя задача — ИСПРАВИТЬ его, а не продолжать писать. Отправь ТОЛЬКО исправленный и полный блок кода, начиная с обозначений языка и заканчивая закрывающими обозначениями. Без пояснений, не повторяй предыдущий блок: только исправленный блок.",
        "ta": "முக்கியம்: இந்த வட்டத்தில் நீங்கள் புதிய கேள்விக்கு பதிலளிப்பதில்லை. நீர் வழங்கிய கோடில் தட்டச்சு பிழை உள்ளது, எனவே அது செயல்படாது. உன் பணி அதைத் திருத்துவதாகும், தொடர்ந்து எழுதுவதாக அல்ல. திருத்தப்பட்ட மற்றும் முழுமையான கோட் தொகுதியை மட்டும் வழங்கு: மொழி அடையாளங்களால் தொடங்கி மூடும் அடையாளங்களில் முடி. சொற்களை எழுதாதே, விளக்காதே, முந்தைய தொகுதியைத் திரவுப்பதில்லை: திருத்தப்பட்ட தொகுதி மட்டும்.",
        "te": "ముఖ్యమైనది: ఈ టర్న్‌లో మీరు కొత్త ప్రశ్నకు సమాధానం ఇవ్వడం లేదు. మీరు ఇచ్చిన కోడ్‌లో సింటాక్స్ లోపం ఉంది, కాబట్టి అది పనిచేయదు. మీ పని దాన్ని సరిచేయడం — ఇంకా రాయడం కాదు. సరిచేసిన, పూర్తి కోడ్ బ్లాక్‌ను మాత్రమే ఇవ్వండి: భాషా చిహ్నాలతో ప్రారంభించి ముగింపు చిహ్నాలతో ముగించండి. వచనం వద్దు, వివరణ వద్దు, మునుపటి బ్లాక్‌ను పునరావృతం వద్దు: సరిచేసిన బ్లాక్ మాత్రమే.",
        "tr": "ÖNEMLİ: bu turda yeni bir soruya yanıt vermiyorsun. Teslim ettiğin kodda sözdizimi hatası var, bu yüzden çalışmayacak. İşin onu DÜZELTMEK, yazmaya devam etmek değil. Yalnızca düzeltilmiş ve eksiksiz kod bloğunu, dil işaretleriyle başlayıp kapanış işaretleriyle bitirerek teslim et. Açıklama yazma, tekrar etme, önceki bloğu tekrarlama: sadece düzeltilmiş blok.",
        "ur": "اہم: اس ٹرن میں آپ کسی نئے سوال کا جواب نہیں دے رہے۔ آپ کی دی گئی کوڈ میں نحوی غلطی ہے، اس لیے یہ کام نہیں کرے گی۔ آپ کا کام اسے درست کرنا ہے، لکھتے رہنا نہیں۔ صرف درست شدہ مکمل کوڈ بلاک بھیجیں: زبان کے نشانات سے شروع کریں اور بند کرنے کے نشانات پر ختم کریں۔ نہ لکھیں، نہ وضاحت کریں، پچھلا بلاک دہرائیں نہیں: صرف درست شدہ بلاک۔",
        "vi": "QUAN TRỌNG: ở lượt này bạn KHÔNG trả lời một câu hỏi mới. Đoạn mã bạn đưa có lỗi cú pháp nên không chạy được. Việc của bạn là SỬA NÓ, không phải viết tiếp. Hãy gửi DUY NHẤT khối mã đã sửa, đầy đủ, bắt đầu bằng dấu ngôn ngữ và kết thúc bằng dấu đóng. Không viết văn xuôi, không giải thích, không lặp lại khối trước: chỉ khối đã sửa.",
        "zh": "重要：这一轮你不是在回答新问题。你给出的代码有语法错误，所以无法运行。你的任务是修正它，而不是继续往下写。请只交付修正后的完整代码块：用语言的围栏开头，用闭合的围栏结尾。不要写说明，不要解释，不要重复之前的代码块：只给修正后的那一块。",
    },
    "chat.continue_fix_failed": {
        "ar": "لم يتمكن النموذج من إصلاح الشيفرة. انسخ الكتلة وأصلحها بنفسك، أو اطلب نسخة جديدة.",
        "ay": "Wapas modelu man’a hunt’uchata. Bloke q’illta, kullkitaykit, uta musuq versiona utqay.",
        "bn": "মডেল কোডটি সংশোধন করতে পারেনি। ব্লকটি কপি করে নিজে ঠিক করুন, অথবা নতুন সংস্করণ চান।",
        "de": "Das Modell hat den Code nicht korrigieren können. Kopiere den Block und korrigiere ihn selbst, oder bitte um eine neue Version.",
        "en": "The model could not fix the code. Copy the block and fix it yourself, or ask for a new version.",
        "es": "El modelo no ha conseguido corregir el código. Copia el bloque y corrígelo, o pide una versión nueva.",
        "fr": "Le modèle n'a pas réussi à corriger le code. Copie le bloc et corrige-le toi-même, ou demande une nouvelle version.",
        "hi": "मॉडल कोड ठीक नहीं कर पाया। ब्लॉक कॉपी करके खुद ठीक करें, या नया संस्करण माँगें।",
        "id": "Model tidak bisa memperbaiki kodenya. Salin bloknya dan perbaiki sendiri, atau minta versi yang baru.",
        "ja": "モデルはコードを直せませんでした。ブロックをコピーして自分で直すか、新しいバージョンを依頼してください。",
        "ko": "모델이 코드를 고치지 못했습니다. 블록을 복사해서 직접 고치거나 새 버전을 요청하세요.",
        "mr": "मॉडेलने कोड दुरुस्त करता आले नाही. ब्लॉक कॉपी करून स्वतः दुरुस्त करा, किंवा नवीन आवृत्ती मागवा.",
        "pa": "ਮਾਡਲ ਨੇ ਕੋਡ ਠੀਕ ਨਹੀਂ ਕੀਤਾ. ਬਲਾਕ ਕਾਪੀ ਕਰਕੇ ਆਪ ਠੀਕ ਕਰੋ, ਜਾਂ ਨਵਾਂ ਵਰਜਨ ਮੰਗਵਾਓ.",
        "pt": "O modelo não conseguiu corrigir o código. Copia o bloco e corrige-o tu, ou pede uma versão nova.",
        "qu": "Mana modelu mana kunanchan. Bloke q'illta, kullkitaykit, utaichaspa versiona utqay.",
        "ru": "Модель не смогла исправить код. Скопируй блок и исправь сам или попроси новую версию.",
        "ta": "மாடல் கோடைத் திருத்த முடியவில்லை. தொகுதியை நகலெடுத்து நீங்களே திருத்துங்கள், அல்லது புதிய பதிப்பைக் கேளுங்கள்.",
        "te": "మోడల్ కోడ్‌ను సరిచేయలేకపోయింది. బ్లాక్‌ను కాపీ చేసి మీరే సరిచేయండి, లేదా కొత్త వెర్షన్‌ను అడగండి.",
        "tr": "Model kod düzeltemedi. Bloğu kopyalayıp kendin düzelt veya yeni bir sürüm iste.",
        "ur": "ماڈل کوڈ درست نہیں کر سکا. بلاک کاپی کر کے خود درست کریں، یا نیا ورژن منگوائیں.",
        "vi": "Mô hình không thể sửa mã. Hãy sao chép khối mã và tự sửa, hoặc yêu cầu một phiên bản mới.",
        "zh": "模型没能修正这段代码。请复制该代码块自行修正，或索取一个新版本。",
    },
    "chat.continue_fix_still_broken": {
        "ar": "الشيفرة ما زالت بها خطأ نحوي بعد التصحيح. انسخ الكتلة وأصلحها بنفسك، أو اطلب نسخة جديدة.",
        "ay": "Kullkityusqaraqpas, man’a hunt’u wichu’kullqasqapas. Bloke q’illta, kullkitaykit, uta musuq versiona utqay.",
        "bn": "সংশোধনের পরেও কোডে সিনট্যাক্স ত্রুটি রয়ে গেছে। ব্লকটি কপি করে নিজে ঠিক করুন, অথবা নতুন সংস্করণ চান।",
        "de": "Der Code hat auch nach der Korrektur noch einen Syntaxfehler. Kopiere den Block und korrigiere ihn selbst, oder bitte um eine neue Version.",
        "en": "The code still has a syntax error after the correction. Copy the block and fix it yourself, or ask for a new version.",
        "es": "El código sigue teniendo un error de sintaxis después de la corrección. Copia el bloque y corrígelo, o pide una versión nueva.",
        "fr": "Le code a toujours une erreur de syntaxe après la correction. Copie le bloc et corrige-le toi-même, ou demande une nouvelle version.",
        "hi": "सुधार के बाद भी कोड में सिंटैक्स त्रुटि है। ब्लॉक कॉपी करके खुद ठीक करें, या नया संस्करण माँगें।",
        "id": "Kodenya masih punya galat sintaks setelah diperbaiki. Salin bloknya dan perbaiki sendiri, atau minta versi yang baru.",
        "ja": "修正した後もコードには構文エラーが残っています。ブロックをコピーして自分で直すか、新しいバージョンを依頼してください。",
        "ko": "고친 뒤에도 코드에 구문 오류가 남아 있습니다. 블록을 복사해서 직접 고치거나 새 버전을 요청하세요.",
        "mr": "दुरुस्त केल्यानंतरही कोडमध्ये सिंटॅक्स त्रुटी आहे. ब्लॉक कॉपी करून स्वतः दुरुस्त करा, किंवा नवीन आवृत्ती मागवा.",
        "pa": "ਸੁਧਾਰ ਤੋਂ ਬਾਅਦ ਵੀ ਕੋਡ ਵਿੱਚ ਸਿੰਟੈਕਸ ਗਲਤੀ ਹੈ. ਬਲਾਕ ਕਾਪੀ ਕਰਕੇ ਆਪ ਠੀਕ ਕਰੋ, ਜਾਂ ਨਵਾਂ ਵਰਜਨ ਮੰਗਵਾਓ.",
        "pt": "O código continua com um erro de sintaxe depois da correção. Copia o bloco e corrige-o tu, ou pede uma versão nova.",
        "qu": "Rurichiyusqaraqpas, man'a hatun qillqasqapas. Bloke q'illta, kullkitaykit, utaichaspa versiona utqay.",
        "ru": "После исправления в коде всё ещё синтаксическая ошибка. Скопируй блок и исправь сам или попроси новую версию.",
        "ta": "திருத்திய பிறகும் கோட்டில் தட்டச்சு பிழை உள்ளது. தொகுதியை நகலெடுத்து நீங்களே திருத்துங்கள், அல்லது புதிய பதிப்பைக் கேளுங்கள்.",
        "te": "సరిచేసిన తర్వాత కూడా కోడ్‌లో సింటాక్స్ లోపం ఉంది. బ్లాక్‌ను కాపీ చేసి మీరే సరిచేయండి, లేదా కొత్త వెర్షన్‌ను అడగండి.",
        "tr": "Düzeltmeden sonra da kodda sözdizimi hatası var. Bloğu kopyalayıp kendin düzelt veya yeni bir sürüm iste.",
        "ur": "تصحیح کے بعد بھی کوڈ میں نحوی غلطی ہے. بلاک کاپی کر کے خود درست کریں، یا نیا ورژن منگوائیں.",
        "vi": "Mã vẫn còn lỗi cú pháp trong mã sau khi sửa. Hãy sao chép khối mã và tự sửa, hoặc yêu cầu một phiên bản mới.",
        "zh": "修正之后代码仍然有语法错误。请复制该代码块自行修正，或索取一个新版本。",
    },
    # E65: "Limpiar chat" vacia la conversacion SIN preguntar. Es un clic
    # destructivo: el usuario lo pulso en tres chats de la ronda del
    # 04/12/2026 y perdio el contenido. Ahora se pide confirmacion.
    "chat.clear_confirm": {
        "ar": "هل تريد مسح كل الرسائل في هذه المحادثة؟ لا يمكن التراجع عن ذلك.",
        "ay": "¿Qallarin q'illta chata? Mana q'ayllayku ati.",
        "bn": "আপনি কি এই চ্যাটের সব বার্তা মুছে ফেলতে চান? এটি ফেরানো যাবে না।",
        "de": "Möchtest du alle Nachrichten in diesem Chat löschen? Das lässt sich nicht rückgängig machen.",
        "en": "Do you want to clear all the messages in this chat? This cannot be undone.",
        "es": "¿Quieres borrar todos los mensajes de este chat? No se puede deshacer.",
        "fr": "Voulez-vous effacer tous les messages de cette discussion ? C'est irréversible.",
        "hi": "क्या आप इस चैट के सभी संदेश मिटाना चाहते हैं? इसे पूर्ववत नहीं किया जा सकता।",
        "id": "Apakah Anda ingin menghapus semua pesan di obrolan ini? Tindakan ini tidak dapat dibatalkan.",
        "ja": "このチャットのすべてのメッセージを消去しますか？元に戻せません。",
        "ko": "이 채팅의 모든 메시지를 지울까요? 되돌릴 수 없습니다.",
        "mr": "या आपण हा चॅटचे सर्व संदेश पुसायचे आहात का? हे पूर्ववत करता येणार नाही.",
        "pa": "ਕੀ ਚੈਟ ਦੇ ਸਾਰੇ ਸੁਨੇਹੇ ਮਿਟਾਉਣੇ ਚਾਹੁੰਦੇ ਹੋ? ਇਹ ਵਾਪਸ ਨਹੀਂ ਲਿਆ ਜਾ ਸਕਦਾ.",
        "pt": "Queres limpar todas as mensagens desta conversa? Não é possível desfazer.",
        "qu": "¿Qallarin q'illta chataqpas? Mana q'ayllayku ati.",
        "ru": "Очистить все сообщения в этом чате? Отменить это нельзя.",
        "ta": "இந்த அரைவாதலின் அனைத்து செய்திகளையும் அழிக்க விரும்புகிறீர்களா? இதைச் செயலாக மாட்ட முடியாது.",
        "te": "ఈ చాట్‌లోని అన్ని సందేశాలను తొలగించాలనుకుంటున్నారా? దీన్ని తిరిగి చేయలేం.",
        "tr": "Bu sohbetteki tüm mesajları temizlemek istiyor musun? Bu geri alınamaz.",
        "ur": "کیا آپ اس چیٹ کے تمام پیغامات صاف کرنا چاہتے ہیں؟ اسے واپس نہیں کیا جا سکتا۔",
        "vi": "Bạn có muốn xóa tất cả tin nhắn trong cuộc trò chuyện này không? Không thể hoàn tác.",
        "zh": "要清除此聊天中的所有消息吗？此操作无法撤销。",
    },
    # E66: el ESCENARIO de la sala de expertos. Le dice al usuario en que
    # situacion esta (y por que la app recorta lo que recorta).
    "expert_room.scenario_title": {
        "ar": "سيناريو هذه الغرفة:",
        "ay": "Kay ima ukyana scenario:",
        "bn": "এই ঘরের পরিস্থিতি:",
        "de": "Szenario dieses Raums:",
        "en": "This room's scenario:",
        "es": "Escenario de esta sala:",
        "fr": "Scénario de cette salle :",
        "hi": "इस कमरे की स्थिति:",
        "id": "Skenario ruangan ini:",
        "ja": "このルームのシナリオ:",
        "ko": "이 방의 시나리오:",
        "mr": "या खोलीची परिस्थिती:",
        "pa": "ਇਸ ਕੈਮਰੇ ਦਾ ਸਥਿਤੀ:",
        "pt": "Cenário desta sala:",
        "qu": "Kay ima ukyana scenario:",
        "ru": "Сценарий этой комнаты:",
        "ta": "இந்த அறைக்கான நிலை:",
        "te": "ఈ గదికి స్థితి:",
        "tr": "Bu odanın senaryosu:",
        "ur": "اس کمرے کا منظرنامہ:",
        "vi": "Kịch bản của phòng này:",
        "zh": "此房间的场景：",
    },
    "expert_room.scenario_cloud": {
        "ar": "جميع المشاركين في السحابة. لا يوجد حد مادي: لا يُقتطع الميزانية ولا السياق.",
        "ay": "Llapan paraticipuna kama pi. Mana kan chiqap utaq kay limaychu: uyariy mana limitapas.",
        "bn": "সব অংশগ্রহণকারী ক্লাউডে। কোনো শারীরিক সীমা নেই: বাজেট বা প্রসঙ্গ বাগিয়ে দেওয়া হয় না।",
        "de": "Alle Teilnehmer in der Cloud. Keine physische Grenze: Budget und Kontext werden nicht gekürzt.",
        "en": "All participants are in the cloud. No physical limit: neither the budget nor the context is cut.",
        "es": "Todos los participantes están en la nube. No hay límite físico: no se recorta ni el presupuesto ni el contexto.",
        "fr": "Tous les participants sont dans le cloud. Aucune limite physique : ni le budget ni le contexte ne sont tronqués.",
        "hi": "सभी प्रतिभागी क्लाउड में हैं। कोई भौतिक सीमा नहीं: न बजट कटती है न संदर्भ।",
        "id": "Semua peserta berada di cloud. Tidak ada batas fisik: anggaran maupun konteks tidak dipotong.",
        "ja": "すべての参加者がクラウドです。物理的な制限はありません。予算もコンテキストも切り詰められません。",
        "ko": "모든 참가자가 클라우드입니다. 물리적 제한이 없으므로 예산도 컨텍스트도 잘리지 않습니다.",
        "mr": "सर्व सहभागी क्लाउडमध्ये आहेत. कोणतीही भौतिक मर्यादा नाही: बजट किंवा संदर्भ कापला जात नाही.",
        "pa": "ਸਾਰੇ ਭਾਗੀਦਾਰ ਕਲਾਉਡ ਵਿੱਚ ਹਨ। ਕੋਈ ਭੌਤਿਕ ਹੱਦ ਨਹੀਂ: ਨਾ ਬਜਟ ਕੱਟਦਾ ਹੈ ਨਾ ਹੁਕਰਾ.",
        "pt": "Todos os participantes estão na nuvem. Não há limite físico: nem o orçamento nem o contexto são cortados.",
        "qu": "Llapan paraticipuna kama pi. Mana kan chiqap utaq kay limaychu.",
        "ru": "Все участники в облаке. Физического ограничения нет: ни бюджет, ни контекст не обрезаются.",
        "ta": "அனைத்துப் பங்கேற்பாளர்களும் கிளவுடில் உள்ளனர். உphysical வரம்பு இல்லை: பட்ஜெட் அல்லது சூழல் துண்டிக்கப்படுவதில்லை.",
        "te": "ప్రతి భాగస్వాములు క్లౌడ్‌లో ఉన్నారు. భౌతిక పరిమితి లేదు: బడ్జెట్ లేదా సందర్భం కత్తిరించబడదు.",
        "tr": "Tüm katılımcılar bulutta. Fiziksel bir sınır yok: bütçe de bağlam da kırpılmaz.",
        "ur": "تمام شرکاء کلاؤڈ میں ہیں۔ کوئی جسمانی حد نہیں: نہ بجٹ کٹا جاتا ہے نہ سیاق۔",
        "vi": "Tất cả người tham gia đều ở trên đám mây. Không có giới hạn vật lý: ngân sách và ngữ cảnh đều không bị cắt.",
        "zh": "所有参与者都在云端。没有物理限制：预算和上下文都不会被裁剪。",
    },
    "expert_room.scenario_mixed": {
        "ar": "مزيج بين السحابة والنماذج المحلية. النماذج المحلية في هذه الآلة تحدّ السياق والميزانية (حسب ذاكرة RAM).",
        "ay": "Kama pi, kama local. Local kay kaqta limitan jachʼu q'illta: uyariy mana RAM mana.",
        "bn": "ক্লাউড এবং স্থানীয় মডেলের মিশ্রণ। এই মেশিনের স্থানীয় মডেলগুলো প্রসঙ্গ ও বাজেট সীমিত করে (RAM অনুযায়ী)।",
        "de": "Eine Mischung aus Cloud und lokalen Modellen. Die lokalen Modelle auf diesem Rechner begrenzen Kontext und Budget (nach RAM).",
        "en": "A mix of cloud and local models. The local models on this machine limit the context and the budget (according to RAM).",
        "es": "Una mezcla de nube y modelos locales. Los modelos locales de esta máquina limitan el contexto y el presupuesto (según la RAM).",
        "fr": "Un mélange de cloud et de modèles locaux. Les modèles locaux de cette machine limitent le contexte et le budget (selon la RAM).",
        "hi": "क्लाउड और स्थानीय मॉडल का मिश्रण। इस मशीन के स्थानीय मॉडल संदर्भ और बजट को सीमित करते हैं (RAM के अनुसार)।",
        "id": "Campuran model cloud dan lokal. Model lokal di mesin ini membatasi konteks dan anggaran (sesuai RAM).",
        "ja": "クラウドとローカルモデルの混合です。このマシンのローカルモデルがコンテキストと予算を制限します（RAM に応じて）。",
        "ko": "클라우드와 로컬 모델이 섞여 있습니다. 이 컴퓨터의 로컬 모델이 컨텍스트와 예산을 제한합니다(RAM 기준).",
        "mr": "क्लाउड आणि स्थानिक मॉडेल्सचे मिश्रण. या मशीनवाले स्थानिक मॉडेल्स संदर्भ आणि बजट मर्यादित करतात (RAM प्रमाणे).",
        "pa": "ਕਲਾਉਡ ਅਤੇ ਸਥਿਤਕ ਮਾਡਲਾਂ ਦਾ ਮਿਸ਼ਰਣ। ਇਸ ਮਸ਼ੀਨ ਦੇ ਸਥਿਤਕ ਮਾਡਲ ਹੁਕਰਾ ਅਤੇ ਬਜਟ ਨੂੰ ਸੀਮਿਤ ਕਰਦੇ ਹਨ (RAM ਅਨੁਸਾਰ)।",
        "pt": "Uma mistura de nuvem e modelos locais. Os modelos locais desta máquina limitam o contexto e o orçamento (conforme a RAM).",
        "qu": "Kama pi, kama local. Local kay kaqta limitan jachʼu q'illta: uyariy mana RAM mana.",
        "ru": "Смесь облака и локальных моделей. Локальные модели на этой машине ограничивают контекст и бюджет (по объёму ОЗУ).",
        "ta": "கிளவுட் மற்றும் உள்ளூர் மாடல்களின் கலப்பு. இந்த இயந்திரத்தின் உள்ளூர் மாடல்கள் சூழலையும் பட்ஜெட்டையும் RAM அளவுக்கேற்ப கட்டுப்படுத்தும்.",
        "te": "క్లౌడ్ మరియు స్థానిక మోడల్ల మిశ్రమం. ఈ యంత్రంలోని స్థానిక మోడల్లు సందర్భాన్ని, బడ్జెట్‌ను RAM ప్రకారం పరిమితి చేస్తాయి.",
        "tr": "Bulut ve yerel modellerin karışımı. Bu makinedeki yerel modeller bağlamı ve bütçeyi sınırlar (RAM'e göre).",
        "ur": "کلاؤڈ اور مقامی ماڈلز کا مخلوط۔ اس مشین کے مقامی ماڈلز سیاق اور بجٹ کو محدود کرتے ہیں (RAM کے مطابق)۔",
        "vi": "Hỗn hợp mô hình đám mây và cục bộ. Các mô hình cục bộ trên máy này giới hạn ngữ cảnh và ngân sách (theo RAM).",
        "zh": "云端与本地模型的混合。本机的本地模型会限制上下文和预算（依据内存）。",
    },
    "expert_room.scenario_local": {
        "ar": "جميع المشاركين محليون. كل شيء تحدّه ذاكرة RAM ووحدة المعالجة في هذه الآلة.",
        "ay": "Llapan paraticipuna local. Llapan liman RAM y CPU kay pi.",
        "bn": "সব অংশগ্রহণকারী স্থানীয়। সবকিছু এই মেশিনের RAM ও প্রসেসর দ্বারা সীমাবদ্ধ।",
        "de": "Alle Teilnehmer sind lokal. Alles wird durch RAM und CPU dieses Rechners begrenzt.",
        "en": "All participants are local. Everything is limited by this machine's RAM and CPU.",
        "es": "Todos los participantes son locales. Todo lo limita la RAM y la CPU de esta máquina.",
        "fr": "Tous les participants sont locaux. Tout est limité par la RAM et le processeur de cette machine.",
        "hi": "सभी प्रतिभागी स्थानीय हैं। सब कुछ इस मशीन की RAM और CPU द्वारा सीमित है।",
        "id": "Semua peserta lokal. Semuanya dibatasi oleh RAM dan CPU mesin ini.",
        "ja": "すべての参加者がローカルです。すべてがこのマシンの RAM と CPU に制限されます。",
        "ko": "모든 참가자가 로컬입니다. 모든 것이 이 컴퓨터의 RAM과 CPU에 의해 제한됩니다.",
        "mr": "सर्व सहभागी स्थानिक आहेत. सर्व काही या मशीनच्या RAM आणि CPU द्वारे मर्यादित आहे.",
        "pa": "ਸਾਰੇ ਭਾਗੀਦਾਰ ਸਥਿਤਕ ਹਨ। ਸਭ ਕੁਝ ਇਸ ਮਸ਼ੀਨ ਦੀ RAM ਅਤੇ CPU ਦੁਆਰਾ ਸੀਮਿਤ ਹੈ।",
        "pt": "Todos os participantes são locais. Tudo é limitado pela RAM e pela CPU desta máquina.",
        "qu": "Llapan paraticipuna local. Llapan liman RAM y CPU kay pi.",
        "ru": "Все участники локальные. Всё ограничено RAM и процессором этой машины.",
        "ta": "அனைத்துப் பங்கேற்பாளர்களும் உள்ளூர். அனைத்தும் இந்த இயந்திரத்தின் RAM மற்றும் CPU ஆல் கட்டுப்படுத்தப்படுகின்றன.",
        "te": "ప్రతి భాగస్వాములు స్థానికులు. అన్నీ ఈ యంత్రంలోని RAM మరియు CPU ద్వారా పరిమితి చేయబడతాయి.",
        "tr": "Tüm katılımcılar yerel. Her şey bu makinenin RAM'i ve CPU'su ile sınırlıdır.",
        "ur": "تمام شرکاء مقامی ہیں۔ ہر چیز اس مشین کی RAM اور CPU کے ذریعے محدود ہے۔",
        "vi": "Tất cả người tham gia đều cục bộ. Mọi thứ đều bị giới hạn bởi RAM và CPU của máy này.",
        "zh": "所有参与者均为本地模型。所有一切都受本机的内存和 CPU 限制。",
    },
    "expert_room.scenario_limit_local": {
        "ar": "El contexto y el presupuesto los limitan los modelos locales de esta máquina (según la RAM disponible).",
        "ay": "K'ay liman local kay kaqta jaych'a: uyariy mana RAM mana.",
        "bn": "ক্লাউডের অংশগ্রহণকারীদের জন্যও প্রসঙ্গ ও বাজেট এই মেশিনের স্থানীয় মডেলগুলোর দ্বারা সীমাবদ্ধ (উপলভ্য RAM অনুযায়ী)।",
        "de": "Auch für die Teilnehmer in der Cloud begrenzen Kontext und Budget die lokalen Modelle dieses Rechners (nach verfügbarem RAM).",
        "en": "Even for the cloud participants, the context and the budget are limited by this machine's local models (according to available RAM).",
        "es": "También para los participantes en la nube, el contexto y el presupuesto los limitan los modelos locales de esta máquina (según la RAM disponible).",
        "fr": "Même pour les participants dans le cloud, le contexte et le budget sont limités par les modèles locaux de cette machine (selon la RAM disponible).",
        "hi": "क्लाउड प्रतिभागियों के लिए भी, संदर्भ और बजट इस मशीन के स्थानीय मॉडल द्वारा सीमित होते हैं (उपलब्ध RAM के अनुसार)।",
        "id": "Ancient participant cloud pun, konteks dan anggaran dibatasi oleh model lokal mesin ini (sesuai RAM yang tersedia).",
        "ja": "クラウドの参加者でも、コンテキストと予算はこのマシンのローカルモデル（利用可能 RAM に応じて）によって制限されます。",
        "ko": "클라우드 참가자라도 컨텍스트와 예산은 이 컴퓨터의 로컬 모델(사용 가능한 RAM 기준)에 의해 제한됩니다.",
        "mr": "क्लाउड प्रतिभागींसाठीही संदर्भ आणि बजट या मशीनवाल्या स्थानिक मॉडेल्सनी मर्यादित करतात (उपलब्ध RAM प्रमाणे).",
        "pa": "ਕਲਾਉਡ ਭਾਗੀਦਾਰਾਂ ਲਈ ਵੀ, ਹੁਕਰਾ ਅਤੇ ਬਜਟ ਨੂੰ ਇਸ ਮਸ਼ੀਨ ਦੇ ਸਥਿਤਕ ਮਾਡਲ ਸੀਮਿਤ ਕਰਦੇ ਹਨ (ਉਪਲਬਧ RAM ਅਨੁਸਾਰ)।",
        "pt": "Mesmo para os participantes na nuvem, o contexto e o orçamento são limitados pelos modelos locais desta máquina (conforme a RAM disponível).",
        "qu": "Kama pi paraticipunapas, k'ay liman local kay kaqta jaych'a: uyariy mana RAM mana.",
        "ru": "Даже для облачных участников контекст и бюджет ограничены локальными моделями этой машины (по объёму доступной ОЗУ).",
        "ta": "கிளவுட் பங்கேற்பாளர்களுக்கும், சூழலையும் பட்ஜெட்டையும் இந்த இயந்திரத்தின் உள்ளூர் மாடல்கள் கட்டுப்படுத்துகின்றன (கிடைக்கும் RAM அளவுக்கேற்ப).",
        "te": "క్లౌడ్ భాగస్వాములకు కూడా, సందర్భం మరియు బడ్జెట్ ఈ యంత్రంలోని స్థానిక మోడల్ల ద్వారా పరిమితి చేయబడతాయి (లభ్యమైన RAM ప్రకారం).",
        "tr": "Bulut katılımcıları için bile bağlam ve bütçe bu makinenin yerel modelleriyle sınırlıdır (kullanılabilir RAM'e göre).",
        "ur": "کلاؤڈ شرکاء کے لیے بھی، سیاق اور بجٹ اس مشین کے مقامی ماڈلز کے ذریعے محدود ہیں (دستیاب RAM کے مطابق)۔",
        "vi": "Ngay cả với người tham gia trên đám mây, ngữ cảnh và ngân sách vẫn bị giới hạn bởi các mô hình cục bộ của máy này (theo RAM khả dụng).",
        "zh": "即使是云端参与者，上下文和预算也受本机的本地模型限制（依据可用内存）。",
    },
}


def escribir(clave, textos):
    """Escribe la clave en los ficheros de idioma que la tengan definida."""
    encontrados = 0
    for codigo in sorted(set(CODIGOS)):
        ruta = LANGS / f"{codigo}.json"
        if not ruta.exists():
            continue
        if codigo not in textos:
            continue
        datos = json.loads(ruta.read_text(encoding="utf-8"))
        partes = clave.split(".")
        destino = datos
        for p in partes[:-1]:
            destino = destino.setdefault(p, {})
        destino[partes[-1]] = textos[codigo]
        encontrados += 1
        ruta.write_text(
            json.dumps(datos, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
        )
    return encontrados


def main():
    total = 0
    for clave, textos in CLAVES.items():
        n = escribir(clave, textos)
        print(f"{clave}: escrita en {n} idiomas")
        total += n
    print(f"total: {total} escrituras")


if __name__ == "__main__":
    main()

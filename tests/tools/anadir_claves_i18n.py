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

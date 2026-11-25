#!/usr/bin/env python3
"""
Anade las claves del nivel de razonamiento (E30) a los 22 idiomas:

  settings.reasoning_effort
  settings.reasoning_effort_default
  settings.reasoning_effort_low
  settings.reasoning_effort_medium
  settings.reasoning_effort_high
  settings.reasoning_effort_max
  settings.reasoning_effort_description
  settings.reasoning_effort_disabled
"""
import collections
import json
import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))

T = {
"es": {
 "settings.reasoning_effort": "Nivel de razonamiento",
 "settings.reasoning_effort_default": "Sin nivel (decide el modelo)",
 "settings.reasoning_effort_low": "Bajo (casi no razona, muy rápido)",
 "settings.reasoning_effort_medium": "Medio (razona lo justo)",
 "settings.reasoning_effort_high": "Alto (razona a fondo, más lento)",
 "settings.reasoning_effort_max": "Máximo (todo lo que pueda)",
 "settings.reasoning_effort_description": "Cuánto razona el modelo antes de responder. No es un presupuesto de tokens: es «piensa más o menos». «Bajo» es la opción rápida para los modelos que se gastan el presupuesto pensando. Necesita Ollama 0.40 o posterior; con versiones anteriores la app reintenta sin nivel. Depende del modelo: algunos lo ignoran (la app lo detecta y deja de pedirlo).",
 "settings.reasoning_effort_ignored": "{model}: este modelo acepta el nivel de razonamiento pero no lo hace caso. Se usará el ajuste habitual.",
 "settings.reasoning_effort_disabled": "El razonamiento está apagado",
},
"en": {
 "settings.reasoning_effort": "Reasoning effort",
 "settings.reasoning_effort_default": "No level (the model decides)",
 "settings.reasoning_effort_low": "Low (barely reasons, very fast)",
 "settings.reasoning_effort_medium": "Medium (reasons just enough)",
 "settings.reasoning_effort_high": "High (reasons deeply, slower)",
 "settings.reasoning_effort_max": "Maximum (as much as it can)",
 "settings.reasoning_effort_description": "How much the model reasons before answering. It is not a token budget: it is «think more or less». «Low» is the fast option for models that spend the budget thinking. It needs Ollama 0.40 or later; with older versions the app retries without a level. It depends on the model: some ignore it (the app detects that and stops asking for it).",
 "settings.reasoning_effort_ignored": "{model}: this model accepts the reasoning level but ignores it. The usual setting will be used.",
 "settings.reasoning_effort_disabled": "Reasoning is off",
},
"de": {
 "settings.reasoning_effort": "Denkaufwand",
 "settings.reasoning_effort_default": "Ohne Stufe (das Modell entscheidet)",
 "settings.reasoning_effort_low": "Niedrig (denkt kaum, sehr schnell)",
 "settings.reasoning_effort_medium": "Mittel (denkt so viel wie nötig)",
 "settings.reasoning_effort_high": "Hoch (denkt gründlich, langsamer)",
 "settings.reasoning_effort_max": "Maximum (so viel wie möglich)",
 "settings.reasoning_effort_description": "Wie viel das Modell vor der Antwort denkt. Das ist kein Token-Budget, sondern «mehr oder weniger denken». «Niedrig» ist die schnelle Option für Modelle, die das Budget mit Denken verbrauchen. Benötigt Ollama 0.40 oder neuer; bei älteren Versionen wiederholt die App ohne Stufe. Hängt vom Modell ab: manche ignorieren es (die App merkt das und fragt nicht mehr danach).",
 "settings.reasoning_effort_ignored": "{model}: Dieses Modell akzeptiert die Denkstufe, hält sich aber nicht daran. Es wird die übliche Einstellung verwendet.",
 "settings.reasoning_effort_disabled": "Denken ist aus",
},
"fr": {
 "settings.reasoning_effort": "Effort de raisonnement",
 "settings.reasoning_effort_default": "Sans niveau (le modèle décide)",
 "settings.reasoning_effort_low": "Faible (raisonne très peu, très rapide)",
 "settings.reasoning_effort_medium": "Moyen (raisonne juste ce qu'il faut)",
 "settings.reasoning_effort_high": "Élevé (raisonne à fond, plus lent)",
 "settings.reasoning_effort_max": "Maximum (tout ce qu'il peut)",
 "settings.reasoning_effort_description": "Combien le modèle raisonne avant de répondre. Ce n'est pas un budget de jetons : c'est « raisonner plus ou moins ». « Faible » est l'option rapide pour les modèles qui dépensent leur budget en raisonnant. Nécessite Ollama 0.40 ou plus récent ; avec les versions antérieures, l'application réessaie sans niveau. Cela dépend du modèle : certains l'ignorent (l'application le détecte et cesse de le demander).",
 "settings.reasoning_effort_ignored": "{model} : ce modèle accepte le niveau de raisonnement mais ne le suit pas. Le réglage habituel sera utilisé.",
 "settings.reasoning_effort_disabled": "Le raisonnement est désactivé",
},
"pt": {
 "settings.reasoning_effort": "Esforço de raciocínio",
 "settings.reasoning_effort_default": "Sem nível (o modelo decide)",
 "settings.reasoning_effort_low": "Baixo (raciocina pouco, muito rápido)",
 "settings.reasoning_effort_medium": "Médio (raciocina o suficiente)",
 "settings.reasoning_effort_high": "Alto (raciocina a fundo, mais lento)",
 "settings.reasoning_effort_max": "Máximo (tudo o que puder)",
 "settings.reasoning_effort_description": "Quanto o modelo raciocina antes de responder. Não é um orçamento de tokens: é «pense mais ou menos». «Baixo» é a opção rápida para os modelos que gastam o orçamento raciocinando. Precisa do Ollama 0.40 ou posterior; em versões anteriores a app repete sem nível. Depende do modelo: alguns ignoram (a app deteta e deixa de pedir).",
 "settings.reasoning_effort_ignored": "{model}: este modelo aceita o nível de raciocínio mas não o cumpre. Será usado o ajuste habitual.",
 "settings.reasoning_effort_disabled": "O raciocínio está desligado",
},
"ru": {
 "settings.reasoning_effort": "Глубина рассуждений",
 "settings.reasoning_effort_default": "Без уровня (решает модель)",
 "settings.reasoning_effort_low": "Низкая (почти не рассуждает, очень быстро)",
 "settings.reasoning_effort_medium": "Средняя (рассуждает в меру)",
 "settings.reasoning_effort_high": "Высокая (рассуждает глубоко, медленнее)",
 "settings.reasoning_effort_max": "Максимальная (сколько сможет)",
 "settings.reasoning_effort_description": "Насколько модель рассуждает перед ответом. Это не бюджет токенов, а «думать больше или меньше». «Низкая» — быстрый вариант для моделей, которые тратят бюджет на рассуждения. Нужен Ollama 0.40 или новее; на старых версиях приложение повторяет запрос без уровня. Зависит от модели: некоторые его игнорируют (приложение это замечает и перестаёт спрашивать).",
 "settings.reasoning_effort_ignored": "{model}: эта модель принимает уровень рассуждений, но не следует ему. Будет использована обычная настройка.",
 "settings.reasoning_effort_disabled": "Рассуждения отключены",
},
"tr": {
 "settings.reasoning_effort": "Düşünme yoğunluğu",
 "settings.reasoning_effort_default": "Seviye yok (model karar verir)",
 "settings.reasoning_effort_low": "Düşük (neredeyse düşünmez, çok hızlı)",
 "settings.reasoning_effort_medium": "Orta (gerektiği kadar düşünür)",
 "settings.reasoning_effort_high": "Yüksek (derinlemesine düşünür, daha yavaş)",
 "settings.reasoning_effort_max": "En fazla (ne kadar yapabilirse)",
 "settings.reasoning_effort_description": "Modelin yanıt vermeden önce ne kadar düşündüğü. Bu bir token bütçesi değil, «daha çok ya da daha az düşün» demektir. «Düşük», bütçesini düşünerek harcayan modeller için hızlı seçenektir. Ollama 0.40 veya sonrası gerekir; eski sürümlerde uygulama seviyesiz yeniden dener. Modele göre değişir: bazıları yok sayar (uygulama bunu fark edip sormayı bırakır).",
 "settings.reasoning_effort_ignored": "{model}: bu model düşünme seviyesini kabul ediyor ama uymuyor. Standart ayar kullanılacak.",
 "settings.reasoning_effort_disabled": "Düşünme kapalı",
},
"ja": {
 "settings.reasoning_effort": "推論の深さ",
 "settings.reasoning_effort_default": "レベル指定なし（モデルに任せる）",
 "settings.reasoning_effort_low": "低い（ほとんど推論せず、最速）",
 "settings.reasoning_effort_medium": "標準（必要な分だけ推論）",
 "settings.reasoning_effort_high": "高い（丁寧に推論、少し遅い）",
 "settings.reasoning_effort_max": "最大（可能なだけ推論）",
 "settings.reasoning_effort_description": "回答の前にモデルがどれだけ推論するかを指定します。トークン予算ではなく「推論の深さ」です。「低い」は推論で予算を使い切るモデル向けの高速設定です。Ollama 0.40 以降が必要です。古いバージョンではレベルなしで再試行します。 モデルによって異なります。無視するモデルもあります（アプリが検知して、以降は求めません）。",
 "settings.reasoning_effort_ignored": "{model}: このモデルは推論の深さを受け付けますが、守っていません。通常の設定が使われます。",
 "settings.reasoning_effort_disabled": "推論は無効です",
},
"ko": {
 "settings.reasoning_effort": "추론 강도",
 "settings.reasoning_effort_default": "레벨 없음(모델이 결정)",
 "settings.reasoning_effort_low": "낮음(거의 추론하지 않음, 매우 빠름)",
 "settings.reasoning_effort_medium": "보통(필요한 만큼만 추론)",
 "settings.reasoning_effort_high": "높음(깊이 추론, 더 느림)",
 "settings.reasoning_effort_max": "최대(할 수 있는 만큼)",
 "settings.reasoning_effort_description": "응답하기 전에 모델이 얼마나 추론할지 정합니다. 토큰 예산이 아니라 '얼마나 생각할지'입니다. '낮음'은 추론에 예산을 모두 쓰는 모델을 위한 빠른 설정입니다. Ollama 0.40 이상이 필요하며, 이전 버전에서는 레벨 없이 다시 시도합니다. 모델에 따라 다릅니다. 무시하는 모델도 있습니다(앱이 감지한 뒤로는 요청하지 않습니다).",
 "settings.reasoning_effort_ignored": "{model}: 이 모델은 추론 수준을 받지만 따르지 않습니다. 기본 설정이 사용됩니다.",
 "settings.reasoning_effort_disabled": "추론이 꺼져 있습니다",
},
"zh": {
 "settings.reasoning_effort": "推理强度",
 "settings.reasoning_effort_default": "不指定（由模型自行决定）",
 "settings.reasoning_effort_low": "低（几乎不推理，非常快）",
 "settings.reasoning_effort_medium": "中（适度推理）",
 "settings.reasoning_effort_high": "高（深入推理，较慢）",
 "settings.reasoning_effort_max": "最大（尽可能推理）",
 "settings.reasoning_effort_description": "模型回答前思考多少。这不是 token 预算，而是“想多还是想少”。对于把预算都用在思考上的模型，“低”是最快的选择。需要 Ollama 0.40 或更高版本；更旧的版本会自动不带级别重试。 取决于模型：有些模型会忽略它（应用会检测到并不再要求）。",
 "settings.reasoning_effort_ignored": "{model}：该模型接受推理级别，但并不遵守。将使用常规设置。",
 "settings.reasoning_effort_disabled": "推理已关闭",
},
"ar": {
 "settings.reasoning_effort": "مستوى الاستدلال",
 "settings.reasoning_effort_default": "بدون مستوى (القرار للنموذج)",
 "settings.reasoning_effort_low": "منخفض (لا يستدلال تقريبًا، سريع جدًا)",
 "settings.reasoning_effort_medium": "متوسط (يستدلال بقدر الحاجة)",
 "settings.reasoning_effort_high": "مرتفع (يستدلال بعمق، أبطأ)",
 "settings.reasoning_effort_max": "الأقصى (بكل ما يستطيع)",
 "settings.reasoning_effort_description": "كم يستدلال النموذج قبل الإجابة. ليس هذا ميزانية رموز، بل «يفكّر أكثر أو أقل». «منخفض» هو الخيار السريع للنماذج التي تستهلك ميزانيتها في الاستدلال. يتطلب Ollama 0.40 أو أحدث؛ مع الإصدارات القديمة تعيد المحاولة بلا مستوى. يعتمد على النموذج: بعضها يتجاهله (يكتشف التطبيق ذلك ويتوقف عن طلبه).",
 "settings.reasoning_effort_ignored": "{model}: يقبل هذا النموذج مستوى الاستدلال لكنه لا يلتزم به. سيُستخدم الإعداد المعتاد.",
 "settings.reasoning_effort_disabled": "الاستدلال معطّل",
},
"hi": {
 "settings.reasoning_effort": "सोच की तीव्रता",
 "settings.reasoning_effort_default": "स्तर नहीं (मॉडल तय करे)",
 "settings.reasoning_effort_low": "कम (लगभग सोचता ही नहीं, बहुत तेज़)",
 "settings.reasoning_effort_medium": "मध्यम (जितना ज़रूरी उतना सोचता है)",
 "settings.reasoning_effort_high": "अधिक (गहराई से सोचता है, धीमा)",
 "settings.reasoning_effort_max": "अधिकतम (जितना हो सके)",
 "settings.reasoning_effort_description": "उत्तर देने से पहले मॉडल कितना सोचता है। यह टोकन बजट नहीं, बल्कि «कम या ज़्यादा सोचना» है। जो मॉडल सोच-सोच में पूरा बजट खा जाते हैं, उनके लिए «कम» सबसे तेज़ विकल्प है। इसके लिए Ollama 0.40 या उससे नया चाहिए। मॉडल पर निर्भर है: कुछ इसे अनदेखा करते हैं (ऐप इसे पहचानकर आगे नहीं भेजेगी)।",
 "settings.reasoning_effort_ignored": "{model}: यह मॉडल सोच का स्तर स्वीकार करता है पर उसका पालन नहीं करता। सामान्य सेटिंग उपयोग की जाएगी।",
 "settings.reasoning_effort_disabled": "सोच बंद है",
},
"id": {
 "settings.reasoning_effort": "Level penalasan",
 "settings.reasoning_effort_default": "Tanpa level (model yang memutuskan)",
 "settings.reasoning_effort_low": "Rendah (hampir tidak berpikir, sangat cepat)",
 "settings.reasoning_effort_medium": "Sedang (berpikir secukupnya)",
 "settings.reasoning_effort_high": "Tinggi (berpikir mendalam, lebih lambat)",
 "settings.reasoning_effort_max": "Maksimum (sebanyak mungkin)",
 "settings.reasoning_effort_description": "Seberapa banyak model berpikir sebelum menjawab. Ini bukan anggaran token, melainkan «berpikir lebih atau kurang». «Rendah» adalah pilihan cepat untuk model yang menghabiskan anggaran untuk berpikir. Membutuhkan Ollama 0.40 atau lebih baru; pada versi lama aplikasi mencoba lagi tanpa level. Tergantung model: sebagian mengabaikannya (aplikasi mendeteksi itu dan berhenti menanyakannya).",
 "settings.reasoning_effort_ignored": "{model}: model ini menerima level penalasan tetapi tidak mengikutinya. Pengaturan biasa akan digunakan.",
 "settings.reasoning_effort_disabled": "Penreasonan dimatikan",
},
"bn": {
 "settings.reasoning_effort": "চিন্তার মাত্রা",
 "settings.reasoning_effort_default": "স্তর নেই (মডেল নিজে ঠিক করবে)",
 "settings.reasoning_effort_low": "কম (প্রায় ভাবেই না, খুব দ্রুত)",
 "settings.reasoning_effort_medium": "মাঝারি (যতটা দরকার ততটাই ভাবে)",
 "settings.reasoning_effort_high": "বেশি (গভীরভাবে ভাবে, একটু ধীর)",
 "settings.reasoning_effort_max": "সর্বোচ্চ (যতটা পারে)",
 "settings.reasoning_effort_description": "উত্তর দেওয়ার আগে মডেল কতটা ভাবে। এটি টোকেন বাজেট নয়, বরং «কম না বেশি ভাবা»। যে মডেলগুলো ভাবতে ভাবতে পুরো বাজেট খেয়ে ফেলে, তাদের জন্য «কম» সবচেয়ে দ্রুত। এর জন্য Ollama 0.40 বা নতুন লাগবে। মডেলের উপর নির্ভর করে: কিছু মডেল এটি উপেক্ষা করে (অ্যাপ সেটি শনাক্ত করে আর জিজ্ঞাসা করে না)।",
 "settings.reasoning_effort_ignored": "{model}: এই মডেলটি চিন্তার স্তর গ্রহণ করে কিন্তু তা মেনে চলে না। সাধারণ সেটিং ব্যবহার করা হবে।",
 "settings.reasoning_effort_disabled": "চিন্তা বন্ধ আছে",
},
"ta": {
 "settings.reasoning_effort": "சிந்தனை அளவு",
 "settings.reasoning_effort_default": "நிலை இல்லை (மாடல் தீர்மானிக்கும்)",
 "settings.reasoning_effort_low": "குறைவு (சிந்திக்காமலே, மிக வேகம்)",
 "settings.reasoning_effort_medium": "நடுத்தரம் (தேவைப்படியளவு சிந்திக்கும்)",
 "settings.reasoning_effort_high": "அதிகம் (ஆழமாக சிந்திக்கும், சற்று மெதுவானது)",
 "settings.reasoning_effort_max": "அதிகப்படி (முடியவரை)",
 "settings.reasoning_effort_description": "பதிலளிப்பதற்கு முன் மாடல் எவ்வளவு சிந்திக்கிறது. இது டோகன் பட்ஜெட் அல்ல, «அதிக சிந்திக்க அல்லது குறைந்து சிந்திக்க» என்பதே. சிந்தித்துச் செலவிடும் மாடல்களுக்கு «குறைவு» என்பது மிக வேகமான தேர்வு. இதற்கு Ollama 0.40 அல்லது புதியது தேவை. மாடலைப் பொறுத்தது: சில அதைப் புறக்கணிக்கின்றன (பயன்பாடி அதைக் கண்டு இனி கேட்பதில்லை).",
 "settings.reasoning_effort_ignored": "{model}: இந்த மாடல் சிந்தனை அளவை ஏற்கிறது ஆனால் அதைப் பின்ப்படுவதில்லை. வழக்கமான அமைப்பு பயன்படுத்தப்படும்.",
 "settings.reasoning_effort_disabled": "சிந்தனை அணைக்கப்பட்டுள்ளது",
},
"te": {
 "settings.reasoning_effort": "ఆలోచనా తీవ్రత",
 "settings.reasoning_effort_default": "స్థాయి లేదు (మోడల్ నిర్ణయిస్తుంది)",
 "settings.reasoning_effort_low": "తక్కువ (ఆలోచన చాలా తక్కువ, చాలా వేగంగా)",
 "settings.reasoning_effort_medium": "మధ్యస్థం (తగినంత మాత్రమే ఆలోచిస్తుంది)",
 "settings.reasoning_effort_high": "ఎక్కువ (లోతుగా ఆలోచిస్తుంది, కొంచెం నెమ్మైనది)",
 "settings.reasoning_effort_max": "గరిష్టం (వీలైనంతవరకు)",
 "settings.reasoning_effort_description": "సమాధానం ఇవ్వడానికి ముందు మోడల్ ఎంత ఆలోచిస్తుంది. ఇది టోకెన్ బడ్జెట్ కాదు, «ఎక్కువ లేదా తక్కువ ఆలోచించు» అనేది. ఆలోచనతో బడ్జెట్ అయ్యే మోడల్‌లకు «తక్కువ» అనేది అత్యంత వేగమైన ఎంపిక. ఇందుకు Ollama 0.40 లేదా కొత్తది అవసరం. మోడల్‌పై ఆధారపడుతుంది: కొన్ని దానిని విస్మరిస్తాయి (ఆప్ దాన్ని గుర్తించి ఇకపై అడగదు).",
 "settings.reasoning_effort_ignored": "{model}: ఈ మోడల్ ఆలోచనా స్థాయిని అంగీకరిస్తుంది కానీ దానిని అనుసరించదు. సాధారణ సెట్టింగ్ ఉపయోగించబడుతుంది.",
 "settings.reasoning_effort_disabled": "ఆలోచన ఆపివేయబడింది",
},
"ur": {
 "settings.reasoning_effort": "سوچ کی شدت",
 "settings.reasoning_effort_default": "درجہ نہیں (ماڈل فیصلہ کرے)",
 "settings.reasoning_effort_low": "کم (تقریباً سوچتا ہی نہیں، بہت تیز)",
 "settings.reasoning_effort_medium": "درمیانہ (جتنا ضروری اتنا ہی سوچتا ہے)",
 "settings.reasoning_effort_high": "زیادہ (گہرائی سے سوچتا ہے، ذرا سست)",
 "settings.reasoning_effort_max": "زیادہ سے زیادہ (جتنا ممکن ہو)",
 "settings.reasoning_effort_description": "جواب دینے سے پہلے ماڈل کتنا سوچتا ہے۔ یہ ٹوکن بجٹ نہیں، بلکہ «زیادہ یا کم سوچنا» ہے۔ جو ماڈل سوچتے سوچتے پورا بجٹ کھا جاتے ہیں، ان کے لیے «کم» تیز ترین انتخاب ہے۔ اس کے لیے Ollama 0.40 یا اس سے نیا درکار ہے۔ ماڈل پر منحصر ہے: کچھ اسے نظرانداز کرتے ہیں (ایپ اسے پہچان کر کے اب پوچھ نہیں کرے گی)۔",
 "settings.reasoning_effort_ignored": "{model}: یہ ماڈل سوچ کا درجہ قبول کرتا ہے لیکن اس پر عمل نہیں کرتا۔ عام سیٹنگ استعمال کی جائے گی۔",
 "settings.reasoning_effort_disabled": "سوچ بند ہے",
},
"mr": {
 "settings.reasoning_effort": "विचाराची तीव्रता",
 "settings.reasoning_effort_default": "स्तर नाही (मॉडेल ठरवते)",
 "settings.reasoning_effort_low": "कमी (फार कमी विचार करत नाही, खूप वेग)",
 "settings.reasoning_effort_medium": "मध्यम (पुरेसे विचार करतो)",
 "settings.reasoning_effort_high": "जास्त (सखोल विचार करतो, थोडे हळू)",
 "settings.reasoning_effort_max": "कमाल (जेवढे शक्य तेवढे)",
 "settings.reasoning_effort_description": "उत्तर देण्यापूर्वी मॉडेल किती विचार करते. हे टोकन बजेट नाही, तर «किंवा अधिक विचार करा» हे आहे. ज्या मॉडेल विचार करत-करत संपूर्ण बजेट खातात, त्यांसाठी «कमी» हे सर्वात वेगवान पर्याय आहे. यासाठी Ollama 0.40 किंवा नवीन आवश्यक आहे. मॉडेलवर अवलंबून आहे: काही ते दुर्लक्ष करतात (अ‍ॅप हे ओळखते आणि आता विचारत नाही).",
 "settings.reasoning_effort_ignored": "{model}: हे मॉडेल विचाराचा स्तर स्वीकारते पण त्याचे पालन करत नाही. नेहमीची सेटिंग वापरली जाईल.",
 "settings.reasoning_effort_disabled": "विचार बंद आहे",
},
"pa": {
 "settings.reasoning_effort": "ਸੋਚ ਦੀ ਤੀਵਰਤਾ",
 "settings.reasoning_effort_default": "ਪੱਧਰ ਨਹੀਂ (ਮਾਡਲ ਫੈਸਲਾ ਕਰੇ)",
 "settings.reasoning_effort_low": "ਘੱਟ (ਲਗਭਗ ਸੋਚਦਾ ਹੀ ਨਹੀਂ, ਬਹੁਤ ਤੇਜ਼)",
 "settings.reasoning_effort_medium": "ਮੱਧਮ (ਜਿੰਨਾ ਲੋੜ ਹੈ ਉੰਨਾ ਹੀ ਸੋਚਦਾ)",
 "settings.reasoning_effort_high": "ਵੱਧ (ਡੂੰਘਾਈ ਨਾਲ ਸੋਚਦਾ, ਥੋੜਾ ਹੌਲੀ)",
 "settings.reasoning_effort_max": "ਵੱਧ ਤੋਂ ਵੱਧ (ਜਿੰਨਾ ਹੋ ਸਕੇ)",
 "settings.reasoning_effort_description": "ਜਵਾਬ ਦੇਣ ਤੋਂ ਪਹਿਲਾਂ ਮਾਡਲ ਕਿੰਨਾ ਸੋਚਦਾ ਹੈ। ਇਹ ਟੋਕਨ ਬਜਟ ਨਹੀਂ, ਬਲਕਿ «ਵੱਧ ਜਾਂ ਘੱਟ ਸੋਚਣ» ਹੈ। ਜਿਨ੍ਹਾਂ ਮਾਡਲ ਸੋਚਦੇ-ਸੋਚਦੇ ਪੂਰਾ ਬਜਟ ਖਾ ਜਾਂਦੇ ਹਨ, ਉੱਥੇ «ਘੱਟ» ਸਭ ਤੋਂ ਤੇਜ਼ ਚੋਣ ਹੈ। ਇਸ ਲਈ Ollama 0.40 ਜਾਂ ਨਵਾਂ ਚਾਹੀਦਾ ਹੈ। ਮਾਡਲ ਉੱਤੇ ਨਿਰਭਰ ਹੈ: ਕੁਝ ਇਸ ਨੂੰ ਅਣਗੱਹਿਆ ਕਰਦੇ ਹਨ (ਐਪ ਇਸ ਨੂੰ ਪਛਾਣ ਲਈ ਹੈ ਤੇ ਹੁਣ ਨਹੀਂ ਪੁੱਛੇਗਾ)।",
 "settings.reasoning_effort_ignored": "{model}: ਇਹ ਮਾਡਲ ਸੋਚ ਦਾ ਪੱਧਰ ਸਵੀਕਾਰ ਕਰਦਾ ਹੈ ਪਰ ਇਸਦੀ ਪਾਲਣਾ ਨਹੀਂ ਕਰਦਾ। ਆਮ ਸੈਟਿੰਗ ਵਰਤੀ ਜਾਵੇਗੀ।",
 "settings.reasoning_effort_disabled": "ਸੋਚ ਬੰਦ ਹੈ",
},
"qu": {
 "settings.reasoning_effort": "Rikuchiq ch'askasqa",
 "settings.reasoning_effort_default": "Mana kay (modelo decides)",
 "settings.reasoning_effort_low": "Pisi (raman mana, ch'ariylla)",
 "settings.reasoning_effort_medium": "Chawpi (rikuchiy ch'aqtasqapas)",
 "settings.reasoning_effort_high": "Yachay (rikuchiq yachaytaq, unay rikuchimanta)",
 "settings.reasoning_effort_max": "Yachaymanta (rikuchiytaq llamk'achkan)",
 "settings.reasoning_effort_description": "Rikuchiq kanmi rayku rantinakuytaq, chaymanta mana rikuchisqachu. Mana tokenizer-limit hina, «rikuchiy hukmanta» hina. Rikuchiy rantinkamaq rikuchisqakunaq «Pisi» sayk'i hatak rikuchiqmi. Ollama 0.40 chaymanta hatun nisqan. Modelo pi mana (kunan mana qichaytaqmi): achka chaymanta mana rikuchisqachu (chaytaq rantinakuyka qichaytaqmi, chaymanta mana kikichaykunchu).",
 "settings.reasoning_effort_ignored": "{model}: kay model chayta rantinkamaq, chaymanta mana rikuchisqachu. Usual tinkisqa chaskisqa llamk'achkan.",
 "settings.reasoning_effort_disabled": "Rikuchiy apagadasqa",
},
"vi": {
 "settings.reasoning_effort": "Mức độ suy luận",
 "settings.reasoning_effort_default": "Không mức độ (mô hình tự quyết)",
 "settings.reasoning_effort_low": "Thấp (hầu như không suy luận, rất nhanh)",
 "settings.reasoning_effort_medium": "Vừa (suy luận vừa đủ)",
 "settings.reasoning_effort_high": "Cao (suy luận kỹ, chậm hơn)",
 "settings.reasoning_effort_max": "Tối đa (nhiều nhất có thể)",
 "settings.reasoning_effort_description": "Mô hình suy luận bao nhiêu trước khi trả lời. Đây không phải ngân sách token, mà là «suy luận nhiều hay ít». «Thấp» là lựa chọn nhanh cho các mô hình dùng hết ngân sách để suy luận. Cần Ollama 0.40 trở lên; với bản cũ hơn, ứng dụng thử lại không kèm mức độ. Tùy thuộc về mô hình: một số bỏ qua nó (ứng dụng nhận ra và không hỏi nữa).",
 "settings.reasoning_effort_ignored": "{model}: mô hình này chấp nhận mức độ suy luận nhưng không tuân theo. Sẽ dùng thiết lập thông thường.",
 "settings.reasoning_effort_disabled": "Đã tắt suy luận",
},
"ay": {
 "settings.reasoning_effort": "Rikuchiq ch'askasqa",
 "settings.reasoning_effort_default": "Mana kay (modelo piyasaq)",
 "settings.reasoning_effort_low": "Pisi (rikuchiy mana, ch'ariylla)",
 "settings.reasoning_effort_medium": "Chawpi (rikuchiy ch'aqtasqapas)",
 "settings.reasoning_effort_high": "Yachay (rikuchiq yachaytaq, unay rikuchimanta)",
 "settings.reasoning_effort_max": "Yachaymanta (rikuchiytaq llamk'achkan)",
 "settings.reasoning_effort_description": "Rikuchiq kanmi rayku rantinakuytaq, chaymanta mana rikuchisqachu. Mana tokenizer-limit hina, «rikuchiy hukmanta» hina. Rikuchiy rantinkamaq rikuchisqakunaq «Pisi» sayk'i hatak rikuchiqmi. Ollama 0.40 chaymanta hatun nisqan. Modelo pi mana (kunan mana qichaytaqmi): achka chaymanta mana rikuchisqachu (chaytaq rantinakuyka qichaytaqmi, chaymanta mana kikichaykunchu).",
 "settings.reasoning_effort_ignored": "{model}: kay model chayta rantinkamaq, chaymanta mana rikuchisqachu. Usual tinkisqa chaskisqa llamk'achkan.",
 "settings.reasoning_effort_disabled": "Rikuchiy apagadasqa",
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

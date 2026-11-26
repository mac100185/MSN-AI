#!/usr/bin/env python3
"""
Anade y actualiza las claves de la ronda E33 en los 22 idiomas.

Nuevas:
  chat.reasoning_effort_on
  chat.reasoning_effort_off
  chat.reasoning_effort_only_on_off
  chat.reasoning_effort_no_levels

Modificadas:
  chat.reasoning_effort_none        (ya no se usa: "Sin nivel" era ambiguo)
  settings.reasoning_effort_description
  settings.reasoning_effort          (la etiqueta del ajuste global)
"""
import collections
import json
import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))

T = {
"es": {
 "chat.reasoning_effort_on": "Razona",
 "chat.reasoning_effort_off": "Sin razonamiento",
 "chat.reasoning_effort_only_on_off": "{model} solo admite razonamiento activado o desactivado.",
 "chat.reasoning_effort_no_levels": "{model} no admite niveles de razonamiento: solo se puede activar o desactivar.",
 "chat.reasoning_effort_none": "Sin nivel (decide el modelo)",
 "settings.reasoning_effort": "Nivel de razonamiento",
 "settings.reasoning_effort_description": "Cuánto razona el modelo antes de responder. No es un presupuesto de tokens: es «piensa más o menos». El nivel solo se aplica a los modelos que lo admiten: Ollama declara qué controles acepta cada modelo y, si no acepta el nivel, lo descarta en silencio. Para los que solo admiten encendido y apagado, la app ofrece esa opción. Necesita Ollama 0.40 o posterior.",
 "expert_room.estimated_wait_first_load": 'ℹ️ Primera carga en RAM: {models}. Si el modelo no está cargado, el equipo puede tardar bastante más de lo estimado (y más si está intercambiando páginas).',
},
"en": {
 "chat.reasoning_effort_on": "Thinks",
 "chat.reasoning_effort_off": "No reasoning",
 "chat.reasoning_effort_only_on_off": "{model} only supports reasoning turned on or off.",
 "chat.reasoning_effort_no_levels": "{model} does not support reasoning levels: it can only be turned on or off.",
 "chat.reasoning_effort_none": "No level (the model decides)",
 "settings.reasoning_effort": "Reasoning level",
 "settings.reasoning_effort_description": "How much the model thinks before answering. It is not a token budget: it means “think more or less”. A level only applies to the models that accept it: Ollama declares which controls each model accepts and silently discards a level it does not accept. For models that only accept on and off, the app offers that instead. Requires Ollama 0.40 or later.",
 "expert_room.estimated_wait_first_load": 'ℹ️ First load into RAM: {models}. If the model is not loaded, the machine can take much longer than estimated (longer still if it is swapping pages).',
},
"de": {
 "chat.reasoning_effort_on": "Denkt",
 "chat.reasoning_effort_off": "Kein Denken",
 "chat.reasoning_effort_only_on_off": "{model} unterstützt nur eingeschaltetes oder ausgeschaltetes Denken.",
 "chat.reasoning_effort_no_levels": "{model} unterstützt keine Denkstufen: nur Ein- und Ausschalten sind möglich.",
 "chat.reasoning_effort_none": "Keine Stufe (das Modell entscheidet)",
 "settings.reasoning_effort": "Denkstufe",
 "settings.reasoning_effort_description": "Wie lange das Modell vor der Antwort denkt. Das ist kein Token-Budget, sondern bedeutet „mehr oder weniger denken“. Eine Stufe gilt nur für Modelle, die sie akzeptieren: Ollama meldet je Modell, welche Steuerungen es annimmt, und verwirft eine nicht akzeptierte Stufe stillschweigend. Für Modelle, die nur Ein und Aus akzeptieren, bietet die App diese Wahl an. Benötigt Ollama 0.40 oder neuer.",
 "expert_room.estimated_wait_first_load": 'ℹ️ Erster Ladevorgang in den RAM: {models}. Ist das Modell nicht geladen, kann der Rechner deutlich länger brauchen als geschätzt (länger noch, wenn er Seiten tauscht).',
},
"fr": {
 "chat.reasoning_effort_on": "Raisonne",
 "chat.reasoning_effort_off": "Sans raisonnement",
 "chat.reasoning_effort_only_on_off": "{model} n'accepte que le raisonnement activé ou désactivé.",
 "chat.reasoning_effort_no_levels": "{model} n'accepte pas de niveaux de raisonnement : seule l'activation est possible.",
 "chat.reasoning_effort_none": "Sans niveau (le modèle décide)",
 "settings.reasoning_effort": "Niveau de raisonnement",
 "settings.reasoning_effort_description": "Combien le modèle réfléchit avant de répondre. Ce n'est pas un budget de jetons : cela signifie « penser plus ou moins ». Un niveau ne s'applique qu'aux modèles qui l'acceptent : Ollama déclare les commandes acceptées par chaque modèle et ignore silencieusement un niveau non accepté. Pour les modèles qui n'acceptent que marche/arrêt, l'app propose ce choix. Nécessite Ollama 0.40 ou plus récent.",
 "expert_room.estimated_wait_first_load": "ℹ️ Premier chargement en RAM : {models}. Si le modèle n'est pas chargé, la machine peut prendre bien plus de temps que prévu (encore plus si elle échange des pages).",
},
# "it" no existe en este proyecto: se omite.

"pt": {
 "chat.reasoning_effort_on": "Raciocina",
 "chat.reasoning_effort_off": "Sem raciocínio",
 "chat.reasoning_effort_only_on_off": "{model} só aceita raciocínio ligado ou desligado.",
 "chat.reasoning_effort_no_levels": "{model} não aceita níveis de raciocínio: só pode ligá-lo ou desligá-lo.",
 "chat.reasoning_effort_none": "Sem nível (decide o modelo)",
 "settings.reasoning_effort": "Nível de raciocínio",
 "settings.reasoning_effort_description": "Quanto o modelo pensa antes de responder. Não é um orçamento de tokens: significa «pensa mais ou menos». Um nível só se aplica aos modelos que o aceitam: o Ollama declara que controlos cada modelo aceita e descarta em silêncio um nível não aceite. Para os modelos que só aceitam ligado e desligado, a app oferece essa opção. Requer Ollama 0.40 ou posterior.",
 "expert_room.estimated_wait_first_load": 'ℹ️ Primeira carga em RAM: {models}. Se o modelo não estiver carregado, a máquina pode demorar muito mais do que o estimado (e mais ainda se estiver a trocar páginas).',
},
# "nl" no existe en este proyecto: se omite.

"ru": {
 "chat.reasoning_effort_on": "Размышляет",
 "chat.reasoning_effort_off": "Без размышления",
 "chat.reasoning_effort_only_on_off": "{model} поддерживает только включённое или выключенное размышление.",
 "chat.reasoning_effort_no_levels": "{model} не поддерживает уровни размышления: его можно только включить или выключить.",
 "chat.reasoning_effort_none": "Без уровня (решает модель)",
 "settings.reasoning_effort": "Уровень размышления",
 "settings.reasoning_effort_description": "Сколько модель размышляет перед ответом. Это не бюджет токенов, а значит «думать больше или меньше». Уровень применяется только к моделям, которые его принимают: Ollama сообщает, какие элементы управления принимает каждая модель, и молча отбрасывает непринятый уровень. Для моделей, принимающих только включение и выключение, приложение предлагает этот выбор. Требуется Ollama 0.40 или новее.",
 "expert_room.estimated_wait_first_load": 'ℹ️ Первая загрузка в ОЗУ: {models}. Если модель не загружена, компьютер может работать намного дольше ожидаемого (ещё дольше, если идёт подкачка страниц).',
},
"zh": {
 "chat.reasoning_effort_on": "进行推理",
 "chat.reasoning_effort_off": "不推理",
 "chat.reasoning_effort_only_on_off": "{model} 只支持开启或关闭推理。",
 "chat.reasoning_effort_no_levels": "{model} 不支持推理级别：只能开启或关闭。",
 "chat.reasoning_effort_none": "无级别（由模型决定）",
 "settings.reasoning_effort": "推理级别",
 "settings.reasoning_effort_description": "模型在回答前思考多少。这不是令牌预算，而是“想得更多或更少”。级别只适用于接受它的模型：Ollama 会声明每个模型支持哪些控制项，并默默丢弃不被接受的级别。对于只接受开/关的模型，应用改为提供该选项。需要 Ollama 0.40 或更高版本。",
 "expert_room.estimated_wait_first_load": 'ℹ️ 首次加载到内存：{models}。如果模型尚未加载，机器耗时会远高于预估（若正在换页则更久）。',
},
"ja": {
 "chat.reasoning_effort_on": "推論する",
 "chat.reasoning_effort_off": "推論しない",
 "chat.reasoning_effort_only_on_off": "{model} は推論の有効/無効のみ対応しています。",
 "chat.reasoning_effort_no_levels": "{model} は推論レベルに対応していません。有効/無効のみ切り替えられます。",
 "chat.reasoning_effort_none": "レベルなし（モデルに任せる）",
 "settings.reasoning_effort": "推論レベル",
 "settings.reasoning_effort_description": "回答の前にモデルがどれだけ推論するか。これはトークン予算ではなく「もっと推論する／少なく推論する」の意味です。レベルは対応するモデルにのみ適用されます。Ollama は各モデルが受け付ける制御を宣言し、受け付けないレベルは黙って破棄します。有効/無効のみCull 対応するモデルには、その選択肢を表示します。Ollama 0.40 以降が必要です。",
 "expert_room.estimated_wait_first_load": 'ℹ️ 初めてRAMに読み込む:{models}。モデルがまだ読み込まれていない場合、予想よりはるかに時間がかかることがあります（ページ交換中はさらに長くなります）。',
},
"ko": {
 "chat.reasoning_effort_on": "추론함",
 "chat.reasoning_effort_off": "추론 안 함",
 "chat.reasoning_effort_only_on_off": "{model}은(는) 추론 켜기/끄기만 지원합니다.",
 "chat.reasoning_effort_no_levels": "{model}은(는) 추론 수준을 지원하지 않습니다: 켜기/끄기만 가능합니다.",
 "chat.reasoning_effort_none": "수준 없음 (모델이 결정)",
 "settings.reasoning_effort": "추론 수준",
 "settings.reasoning_effort_description": "답하기 전에 모델이 얼마나 추론하는지 정합니다. 토큰 예산이 아니라 \"더 또는 덜 생각하기\"라는 뜻입니다. 수준은 받아들이는 모델에만 적용됩니다: Ollama는 각 모델이 받는 제어를 알리고, 받지 않는 수준은 조용히 버립니다. 켜기/끄기만 받는 모델에는 그 선택지를 제공합니다. Ollama 0.40 이상이 필요합니다.",
 "expert_room.estimated_wait_first_load": 'ℹ️ RAM에 처음 불러오는 중:{models}. 모델이 로드되지 않았다면 예상보다 훨씬 오래 걸릴 수 있습니다(페이지 스왑 중에는 더 오래 걸립니다).',
},
"zh_TW": {
 "chat.reasoning_effort_on": "進行推理",
 "chat.reasoning_effort_off": "不推理",
 "chat.reasoning_effort_only_on_off": "{model} 只支援開啟或關閉推理。",
 "chat.reasoning_effort_no_levels": "{model} 不支援推理層級：只能開啟或關閉。",
 "chat.reasoning_effort_none": "無層級（由模型決定）",
 "settings.reasoning_effort": "推理層級",
 "settings.reasoning_effort_description": "模型在回答前思考多少。這不是權杖預算，而是「想得更多或更少」。層級只適用於接受它的模型：Ollama 會宣告每個模型支援哪些控制項，並默默丟棄不被接受的層級。對於只接受開/關的模型，應用程式改為提供該選項。需要 Ollama 0.40 或更新版本。",
},
"ar": {
 "chat.reasoning_effort_on": "يفكّر",
 "chat.reasoning_effort_off": "بلا تفكير",
 "chat.reasoning_effort_only_on_off": "{model} يدعم فقط تشغيل التفكير أو إيقافه.",
 "chat.reasoning_effort_no_levels": "{model} لا يدعم مستويات التفكير: يمكن فقط تشغيله أو إيقافه.",
 "chat.reasoning_effort_none": "بلا مستوى (يقرّر النموذج)",
 "settings.reasoning_effort": "مستوى التفكير",
 "settings.reasoning_effort_description": "كم يفكّر النموذج قبل أن يجيب. ليس هذا ميزانية رموز، بل يعني «يفكّر أكثر أو أقل». يُطبَّق المستوى فقط على النماذج التي تقبله: يعلن Ollama أي عناصر تحكم يقبل كل نموذج ويتجاهل بصمت أي مستوى غير مقبول. أما النماذج التي تقبل التشغيل والإيقاف فقط فتعرض التطبيق تلك الخيار. يتطلب Ollama 0.40 أو أحدث.",
 "expert_room.estimated_wait_first_load": 'ℹ️ أول تحميل في الذاكرة: {models}. إن لم يكن النموذج محمّلاً، قد يستغرق الجهاز وقتاً أطول بكثير من المتوقع (وأطول إذا كان يبدّل الصفحات).',
},
"hi": {
 "chat.reasoning_effort_on": "सोचता है",
 "chat.reasoning_effort_off": "बिना सोचे",
 "chat.reasoning_effort_only_on_off": "{model} केवल तर्क चालू या बंद स्वीकारता है।",
 "chat.reasoning_effort_no_levels": "{model} तर्क स्तर स्वीकार नहीं करता: उसे केवल चालू या बंद किया जा सकता है।",
 "chat.reasoning_effort_none": "कोई स्तर नहीं (मॉडल तय करे)",
 "settings.reasoning_effort": "तर्क स्तर",
 "settings.reasoning_effort_description": "उत्तर देने से पहले मॉडल कितना सोचता है। यह टोकन बजट नहीं है, इसका अर्थ है «कम या ज़्यादा सोचें»। स्तर केवल उन मॉडलों पर लागू होता है जो उसे स्वीकार करते हैं: Ollama बताता है कि हर मॉडल कौन-से नियंत्रण स्वीकार करता है और अस्वीकृत स्तर को चुपचाप छोड़ देता है। जो मॉडल केवल चालू/बंद स्वीकार करते हैं, उनके लिए ऐप वही विकल्प देता है। Ollama 0.40 या उससे नया चाहिए।",
 "expert_room.estimated_wait_first_load": 'ℹ️ RAM में पहली बार लोड: {models}। यदि मॉडल लोड नहीं है, तो मशीन अनुमान से कहीं अधिक समय ले सकती है (पेज स्वैप हो रहे हों तो और भी अधिक)।',
},
"id": {
 "chat.reasoning_effort_on": "Berpikir",
 "chat.reasoning_effort_off": "Tanpa berpikir",
 "chat.reasoning_effort_only_on_off": "{model} hanya mendukung penalaran nyala atau mati.",
 "chat.reasoning_effort_no_levels": "{model} tidak mendukung tingkat penalaran: hanya bisa dinyalakan atau dimatikan.",
 "chat.reasoning_effort_none": "Tanpa tingkat (model yang memutuskan)",
 "settings.reasoning_effort": "Tingkat penalaran",
 "settings.reasoning_effort_description": "Seberapa lama model berpikir sebelum menjawab. Ini bukan anggaran token: artinya «berpikir lebih atau kurang». Tingkat hanya berlaku untuk model yang menerimanya: Ollama menyatakan kendali apa yang diterima tiap model dan membuang tingkat yang tidak diterima secara diam-diam. Untuk model yang hanya menerima nyala dan mati, aplikasi menawarkan pilihan itu. Memerlukan Ollama 0.40 atau lebih baru.",
 "expert_room.estimated_wait_first_load": 'ℹ️ Muat pertama ke RAM: {models}. Jika model belum dimuat, mesin bisa jauh lebih lama dari perkiraan (lebih lama lagi jika sedang menukar halaman).',
},
"tr": {
 "chat.reasoning_effort_on": "Düşünür",
 "chat.reasoning_effort_off": "Düşünme yok",
 "chat.reasoning_effort_only_on_off": "{model} yalnızca akıl yürütmenin açık veya kapalı olmasını destekler.",
 "chat.reasoning_effort_no_levels": "{model} akıl yürütme düzeylerini desteklemez: yalnızca açılıp kapatılabilir.",
 "chat.reasoning_effort_none": "Düzey yok (model karar verir)",
 "settings.reasoning_effort": "Akıl yürütme düzeyi",
 "settings.reasoning_effort_description": "Model yanıtlamadan önce ne kadar düşünür. Bu bir jeton bütçesi değildir; «daha çok ya da daha az düşün» demektir. Düzey yalnızca kabul eden modellerde geçerlidir: Ollama her modelin hangi denetimleri kabul ettiğini bildirir ve kabul edilmeyen düzeyi sessizce atar. Yalnızca açık/kapalı kabul eden modellerde uygulama bu seçeneği sunar. Ollama 0.40 veya sonrası gerekir.",
 "expert_room.estimated_wait_first_load": "ℹ️ RAM'e ilk yükleme: {models}. Model yüklü değilse makine tahmin edilenden çok daha uzun sürebilir (sayfa değiştiriyorsa daha da uzun).",
},
"vi": {
 "chat.reasoning_effort_on": "Có suy nghĩ",
 "chat.reasoning_effort_off": "Không suy nghĩ",
 "chat.reasoning_effort_only_on_off": "{model} chỉ hỗ trợ bật hoặc tắt suy nghĩ.",
 "chat.reasoning_effort_no_levels": "{model} không hỗ trợ mức suy nghĩ: chỉ có thể bật hoặc tắt.",
 "chat.reasoning_effort_none": "Không mức (do mô hình quyết định)",
 "settings.reasoning_effort": "Mức suy nghĩ",
 "settings.reasoning_effort_description": "Mô hình suy nghĩ bao nhiêu trước khi trả lời. Đây không phải ngân sách token mà là «suy nghĩ nhiều hay ít hơn». Mức chỉ áp dụng cho các mô hình chấp nhận nó: Ollama công bố các điều khiển mà mỗi mô hình chấp nhận và lặng lẽ bỏ qua mức không được chấp nhận. Với mô hình chỉ nhận bật/tắt, ứng dụng đưa ra lựa chọn đó. Cần Ollama 0.40 trở lên.",
 "expert_room.estimated_wait_first_load": 'ℹ️ Tải vào RAM lần đầu: {models}. Nếu mô hình chưa được tải, máy có thể mất nhiều lâu hơn dự kiến (lâu hơn nữa nếu đang hoán đổi trang).',
},
# "pl" no existe en este proyecto: se omite.

# "uk" no existe en este proyecto: se omite.

# "th" no existe en este proyecto: se omite.

"qu": {
 "chat.reasoning_effort_on": "Yuyay",
 "chat.reasoning_effort_off": "Mana yuyay",
 "chat.reasoning_effort_only_on_off": "{model} chỉ接受点的开或关。",
 "chat.reasoning_effort_no_levels": "{model} mana接受点的等级：只能开或关。",
 "chat.reasoning_effort_none": "Mana 级（模型决定）",
 "settings.reasoning_effort": "Yuyaypa 级",
 "settings.reasoning_effort_description": "模型在回答前想多少。这不是 token 预算，而是「多想或少想」。等级只应用于接受它的模型：Ollama 声明每个模型接受哪些控制，并默默丢弃不接受的等级。对只接受开/关的模型，应用改为提供该选项。需要 Ollama 0.40 或更新版本。",
 "expert_room.estimated_wait_first_load": 'ℹ️ Qayna qichaytam RAM-man: {models}. Modelo mana kichaykusqanman, mashiqan takyaskhaq rimaytaq atiñam (rimaytaq qichayqan), yachaytaq.',
},
"mr": {
 "chat.reasoning_effort_on": "विचार करते",
 "chat.reasoning_effort_off": "विचार नाही",
 "chat.reasoning_effort_only_on_off": "{model} फक्त विचार चालू किंवा बंद स्वीकारते.",
 "chat.reasoning_effort_no_levels": "{model} विचार पातळी स्वीकारत नाही: फक्त चालू किंवा बंद करता येते.",
 "chat.reasoning_effort_none": "पातळी नाही (मॉडेल ठरवते)",
 "settings.reasoning_effort": "विचाराची पातळी",
 "settings.reasoning_effort_description": "उत्तर देण्यापूर्वी मॉडेल किती विचार करते. हे टोकन बजेट नाही; त्याचा अर्थ «जास्त किंवा कमी विचार करा». पातळी फक्त स्वीकारणाऱ्या मॉडलवर लागू होते: Ollama प्रत्येक मॉडेल कोणते नियंत्रणे स्वीकारते ते जाहीर करते आणि न स्वीकारलेली पातळी नकळत टाकते. फक्त चालू/बंद स्वीकारणाऱ्या मॉडलसाठी अ‍ॅप तोच पर्याय देतो. Ollama 0.40 किंवा त्याहून अधिक आवश्यक.",
 "expert_room.estimated_wait_first_load": 'पहिल्यांदा RAM मध्ये लोड: {models}. जर मॉडेल लोड नसल्यास, मशीन अंदाजापेक्षा खूप जास्त वेळ घेऊ शकते (पेज स्वॅप होत असल्यास आणखी जास्त).',
},
"ta": {
 "chat.reasoning_effort_on": "சிந்திக்கிறது",
 "chat.reasoning_effort_off": "சிந்திக்காது",
 "chat.reasoning_effort_only_on_off": "{model} சிந்திப்பை இயக்கு அல்லது அணை மட்டுமே ஏற்கிறது.",
 "chat.reasoning_effort_no_levels": "{model} சிந்திப்பு நிலைகளை ஏற்காது: இயக்கவோ அணையவோ மட்டுமே செய்யலாம்.",
 "chat.reasoning_effort_none": "நிலை இல்லை (மாதிரி தீர்மானிக்கிறது)",
 "settings.reasoning_effort": "சிந்திப்பு நிலை",
 "settings.reasoning_effort_description": "பதிலளப்பதற்கு முன் மாதிரி எவ்வளவு சிந்திக்கிறது. இது டோக்கன் பட்ஜெட் அல்ல; «அதிகமாகவோ குறைவாகவோ சிந்திக்க» என்பதே பொருள். ஒரு நிலை ஏற்றுக்கொள்ளும் மாதிரிகளுக்கு மட்டுமே பொருந்தும்: Ollama ஒவ்வொரு மாதிரி எந்தக் கட்டுப்பாடுகளை ஏற்கிறது என்பதை அறிவிக்கிறது, ஏற்காத நிலையை அமைதியாக விட்டுவிடுகிறது. இயக்கு/அணை மட்டும் ஏற்கும் மாதிரிகளுக்கு செயல் அந்ததே தெரிவை வழங்குகிறது. Ollama 0.40 அல்லது புதியது தேவை.",
 "expert_room.estimated_wait_first_load": 'முதன்முதலாக RAM-இல் ஏற்றுதல்: {models}. மாடல் ஏற்றப்படவில்லை என்றால், கணினி மதிப்பிட்டதைவிட நீண்ட நேரம் ஆகும் (பக்கங்கள் மாற்றப்பட்டால் இன்னும் நீண்டம்).',
},
"te": {
 "chat.reasoning_effort_on": "ఆలోచిస్తుంది",
 "chat.reasoning_effort_off": "ఆలోచించదు",
 "chat.reasoning_effort_only_on_off": "{model} ఆలోచను ఆన్ లేదా ఆఫ్ మాత్రమే అందుకుంటుంది.",
 "chat.reasoning_effort_no_levels": "{model} ఆలోచన స్థాయులను అందుకుంటుంది: ఆన్ లేదా ఆఫ్ మాత్రమే.",
 "chat.reasoning_effort_none": "స్థాయి లేదు (మోడల్ నిర్ణయిస్తుంది)",
 "settings.reasoning_effort": "ఆలోచన స్థాయి",
 "settings.reasoning_effort_description": "సమాధానం ఇవ్వడానికి ముందు మోడల్ ఎంత ఆలోచిస్తుంది. ఇది టోకెన్ బడ్జెట్ కాదు; 'ఎక్కువ లేదా తక్కువ ఆలోచు' అనే అర్థం. స్థాయి దాన్ని అందుకునే మోడల్‌కు మాత్రమే వర్తిస్తుంది: Ollama ప్రతి మోడల్ ఏ నియంత్రణలను అందుకుంటుందో ప్రకటిస్తుంది, అందుకోని స్థాయిని నిశ్శబ్దంగా విస్మరిస్తుంది. ఆన్/ఆఫ్ మాత్రమే అందుకునే మోడల్‌కు ఆప్షన్‌ను యాప్ అందిస్తుంది. Ollama 0.40 లేదా అత్యాధికం అవసరం.",
 "expert_room.estimated_wait_first_load": 'మొదటిసారి RAM లో లోడ్: {models}. మోడల్ లోడ్ కాలేదంటే, యంత్రం అంచనా కంటే చాలా ఎక్కువ సమయం పడుతుంది (పేజీలు మారుస్తుంటే మరిన్ని).',
},
"ur": {
 "chat.reasoning_effort_on": "سوچتا ہے",
 "chat.reasoning_effort_off": "بغیر سوچے",
 "chat.reasoning_effort_only_on_off": "{model} صرف سوچ کو آن یا آف قبول کرتا ہے۔",
 "chat.reasoning_effort_no_levels": "{model} سوچ کی درجے قبول نہیں کرتا: اسے صرف آن یا آف کیا جا سکتا ہے۔",
 "chat.reasoning_effort_none": "کوئی درجہ نہیں (ماڈل فیصلہ کرے)",
 "settings.reasoning_effort": "سوچ کا درجہ",
 "settings.reasoning_effort_description": "جواب دینے سے پہلے ماڈل کتنا سوچتا ہے۔ یہ ٹوکن بجٹ نہیں، اس کا مطلب ہے «زیادہ یا کم سوچیں»۔ درجہ صرف اُن ماڈلز پر لاگو ہوتا ہے جو اسے قبول کرتے ہیں: Ollama بتاتا ہے کہ ہر ماڈل کون سے کنٹرول قبول کرتا ہے اور نہ قبول کیا گیا درجہ خاموشی سے چھوڑ دیتا ہے۔ جو ماڈل صرف آن/آف قبول کرتے ہیں ان کے لیے ایپ یہی انتخاب دیتی ہے۔ Ollama 0.40 یا اس سے نیا درکار ہے۔",
 "expert_room.estimated_wait_first_load": 'پہلی بار RAM میں لوڈ: {models}۔ اگر ماڈل لوڈ نہیں ہوا تو مشین اندازے سے کہیں زیادہ وقت لے سکتی ہے (صفحات بدلتے ہوئے تو مزید بھی)۔',
},
"ay": {
 "chat.reasoning_effort_on": "Yuyachisq",
 "chat.reasoning_effort_off": "Mana yuyachisq",
 "chat.reasoning_effort_only_on_off": "{model} llapanmanta yachayta qichayta, wichayta utaq tinkichqata llamk'achisq.",
 "chat.reasoning_effort_no_levels": "{model} mana yachaypa rankinata chaskin: llapanmanta wichayta utaq tinkichqata llamk'achisq.",
 "chat.reasoning_effort_none": "Mana ranki (modelo llamk'achisq)",
 "settings.reasoning_effort": "Yachaypa ranki",
 "settings.reasoning_effort_description": "Imayna qamk'aspapas, imayna yuyachisqata modelota. Mana token kamachiychu, chaypaqam 'wakin yuyay utaq pisi yuyay' nispa. Kay ranki chaskisq llamk'achisqllam kichan; manaraq Ollama sapanka, imayna modelopa imayna controlkuna chaskin nispa, chaymanta manaraq chaskisq rankita chinkaqta. Chaskisqllam 'wichay utaq tinkichqa' llamk'achisqllampi, app icha'aqta. Ollama 0.40 nispa musuq.",
 "expert_room.estimated_wait_first_load": 'Qayna qichaytam RAM-man: {models}. Modelo mana kichaykusqanman, mashiqan takyaskhaq rimaytaq atiñam (rimaytaq qichayqan), yachaytaq.',
},
"pa": {
 "chat.reasoning_effort_on": "ਸੋਚਦਾ ਹੈ",
 "chat.reasoning_effort_off": "ਬਿਨਾਂ ਸੋਚੇ",
 "chat.reasoning_effort_only_on_off": "{model} ਸਿਰਫ ਸੋਚ ਚਾਲੂ ਜਾਂ ਬੰਦ ਨੂੰ ਮੰਜ਼ੂਰ ਕਰਦਾ ਹੈ।",
 "chat.reasoning_effort_no_levels": "{model} ਸੋਚ ਪੱਧਰ ਨਹੀਂ ਮੰਜ਼ੂਰ ਕਰਦਾ: ਸਿਰਫ ਚਾਲੂ ਜਾਂ ਬੰਦ ਕੀਤਾ ਜਾ ਸਕਦਾ ਹੈ।",
 "chat.reasoning_effort_none": "ਕੋਈ ਪੱਧਰ ਨਹੀਂ (ਮਾਡਲ ਫੈਸਲਾ ਕਰੇ)",
 "settings.reasoning_effort": "ਸੋਚ ਦਾ ਪੱਧਰ",
 "settings.reasoning_effort_description": "ਜਵਾਬ ਦੇਣ ਤੋਂ ਪਹਿਲਾਂ ਮਾਡਲ ਕਿੰਨੀ ਸੋਚਦਾ ਹੈ। ਇਹ ਟੋਕਨ ਬਜਟ ਨਹੀਂ ਹੈ, ਇਸ ਦਾ ਮਤਲਬ ਹੈ «ਵੱਧ ਜਾਂ ਘੱਟ ਸੋਚੋ»। ਪੱਧਰ ਸਿਰਫ ਉਨ੍ਹਾਂ ਮਾਡਲਾਂ ਲਈ ਲਾਗੂ ਹੈ ਜੋ ਇਸ ਨੂੰ ਸਵੀਕਾਰ ਕਰਦੇ ਹਨ: Ollama ਦੱਸਦਾ ਹੈ ਕਿ ਹਰ ਮਾਡਲ ਕੀਨੇ ਕੰਟਰੋਲ ਸਵੀਕਾਰ ਕਰਦਾ ਹੈ ਅਤੇ ਨਾ-ਸਵੀਕਾਰ ਕੀਤਾ ਪੱਧਰ ਚੁੱਪ-ਚਾਪ ਛੱਡ ਦਿੰਦਾ ਹੈ। ਜਿਨ੍ਹਾਂ ਮਾਡਲ ਸਿਰਫ ਚਾਲੂ/ਬੰਦ ਸਵੀਕਾਰ ਕਰਦੇ ਹਨ, ਉੱਥੇ ਐਪ ਉਹੀ ਚੋਣ ਦਿੰਦਾ ਹੈ। Ollama 0.40 ਜਾਂ ਇਸ ਤੋਂ ਨਵਾਂ ਲੋੜੀਂ ਹੈ।",
 "expert_room.estimated_wait_first_load": 'ਪਹਿਲੀ ਵਾਰ ਰੈਮ ਵਿੱਚ ਲੋਡ: {models}. ਜੇ ਮਾਡਲ ਲੋਡ ਨਹੀਂ ਹੋਇਆ, ਤਾਂ ਮਸ਼ੀਨ ਅੰਦਾਜ਼ਾ ਨਾਲੋਂ ਕਿਤੇ ਵੱਧ ਦੇਰ ਲੱਗ ਸਕਦੀ ਹੈ (ਪੇਜ ਬਦਲਣ ਵੇਲੇ ਹੋਰ ਵੀ ਦੇਰ)।',
},
"bn": {
 "chat.reasoning_effort_on": "ভাবে",
 "chat.reasoning_effort_off": "ভাবে না",
 "chat.reasoning_effort_only_on_off": "{model} শুধু চালু বা বন্ধ চিন্তা গ্রহণ করে।",
 "chat.reasoning_effort_no_levels": "{model} চিন্তার স্তর গ্রহণ করে না: শুধু চালু বা বন্ধ করা যায়।",
 "chat.reasoning_effort_none": "কোনো স্তর নয় (মডেল ঠিক করবে)",
 "settings.reasoning_effort": "চিন্তার স্তর",
 "settings.reasoning_effort_description": "উত্তর দেওয়ার আগে মডেল কতটা ভাবে। এটি টোকেন বাজেট নয়, এর মানে «বেশি বা কম ভাবুন»। স্তর কেবল সেই মডেলেই প্রযোজ্য যেগুলো তা গ্রহণ করে: Ollama জানায় প্রতিটি মডেল কোন নিয়ন্ত্রণ গ্রহণ করে এবং অগ্রহণযোগ্য স্তর নিঃশব্দে বাদ দেয়। যেসব মডেল শুধু চালু/বন্ধ গ্রহণ করে, তাদের জন্য অ্যাপ সেই বিকল্প দেয়। Ollama 0.40 বা তার পরের প্রয়োজন।",
 "expert_room.estimated_wait_first_load": 'প্রথমবার RAM-এ লোড: {models}। মডেলটি লোড না থাকলে, মেশিন অনুমানের চেয়ে অনেক বেশি সময় নিতে পারে (পেজ swap করলে আরও বেশি)।',
},
# "bho" no existe en este proyecto: se omite.

# "af" no existe en este proyecto: se omite.

# "sq" no existe en este proyecto: se omite.

# "si" no existe en este proyecto: se omite.

# "mn" no existe en este proyecto: se omite.

# "my" no existe en este proyecto: se omite.

# "ne" no existe en este proyecto: se omite.

# "ps" no existe en este proyecto: se omite.

# "km" no existe en este proyecto: se omite.

# "lo" no existe en este proyecto: se omite.

}


def set_key(data, dotted, value):
    parts = dotted.split(".")
    node = data
    for p in parts[:-1]:
        if p not in node or not isinstance(node[p], dict):
            node[p] = {}
        node = node[p]
    node[parts[-1]] = value


def main():
    lang_dir = os.path.join(ROOT, "lang")
    cambios = 0
    for code, claves in T.items():
        path = os.path.join(lang_dir, f"{code}.json")
        if not os.path.exists(path):
            print(f"  ! falta {code}.json")
            continue
        with open(path, encoding="utf-8") as f:
            data = json.load(f, object_pairs_hook=collections.OrderedDict)
        for dotted, valor in claves.items():
            actual = data
            partes = dotted.split(".")
            existe = True
            for p in partes[:-1]:
                if p not in actual or not isinstance(actual[p], dict):
                    existe = False
                    break
                actual = actual[p]
            if not existe or partes[-1] not in actual:
                cambios += 1
            set_key(data, dotted, valor)
        with open(path, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
            f.write("\n")
        print(f"  ✓ {code}.json ({len(claves)} claves)")
    print(f"\nListo. {cambios} claves nuevas.")


if __name__ == "__main__":
    main()

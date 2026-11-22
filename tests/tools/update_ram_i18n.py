#!/usr/bin/env python3
"""
Anade las claves nuevas de la deteccion de host / planificacion de RAM a los
22 idiomas:

  settings.server_ram
  settings.server_ram_description
  expert_room.local_memory_summary
  expert_room.estimated_wait
  expert_room.server_cap_warning
  expert_room.ram_overflow_warning
"""
import json
import collections
import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))

T = {
"es": {
 "settings.server_ram": "RAM del servidor Ollama (GB)",
 "settings.server_ram_description": "Memoria del equipo que ejecuta Ollama. 0 = deteccion automatica (la app mide el servidor al arrancar). Indicalo solo si Ollama esta en otro equipo: determina cuantos modelos locales pueden cargarse a la vez en una sala de expertos.",
 "expert_room.local_memory_summary": "Locales: {size} de {budget} → {count} en paralelo",
 "expert_room.estimated_wait": "≈{time} de espera en la primera ronda (carga de los modelos)",
 "expert_room.server_cap_warning": "⚠️ El servidor limita a {count} modelo(s) cargado(s) a la vez: la sala respondera en serie.",
 "expert_room.ram_overflow_warning": "⚠️ Los modelos locales seleccionados ocupan {size} y el presupuesto es {budget}: se cargaran por turnos.",
},
"en": {
 "settings.server_ram": "Ollama server RAM (GB)",
 "settings.server_ram_description": "Memory of the machine running Ollama. 0 = automatic detection (the app measures the server at startup). Only set it if Ollama runs on another machine: it determines how many local models can be loaded at once in an expert room.",
 "expert_room.local_memory_summary": "Local: {size} of {budget} → {count} in parallel",
 "expert_room.estimated_wait": "≈{time} wait on the first round (loading the models)",
 "expert_room.server_cap_warning": "⚠️ The server limits it to {count} model(s) loaded at once: the room will answer in series.",
 "expert_room.ram_overflow_warning": "⚠️ The selected local models take up {size} and the budget is {budget}: they will be loaded in turns.",
},
"de": {
 "settings.server_ram": "RAM des Ollama-Servers (GB)",
 "settings.server_ram_description": "Speicher des Rechners, auf dem Ollama lauft. 0 = automatische Erkennung (die App misst den Server beim Start). Nur angeben, wenn Ollama auf einem anderen Rechner lauft: es bestimmt, wie viele lokale Modelle in einem Expertenraum gleichzeitig geladen werden koennen.",
 "expert_room.local_memory_summary": "Lokal: {size} von {budget} → {count} parallel",
 "expert_room.estimated_wait": "≈{time} Wartezeit in der ersten Runde (Modelle werden geladen)",
 "expert_room.server_cap_warning": "⚠️ Der Server erlaubt nur {count} gleichzeitig geladene(s) Modell(e): der Raum antwortet nacheinander.",
 "expert_room.ram_overflow_warning": "⚠️ Die gewahlten lokalen Modelle belegen {size}, das Budget ist {budget}: Sie werden nacheinander geladen.",
},
"fr": {
 "settings.server_ram": "RAM du serveur Ollama (Go)",
 "settings.server_ram_description": "Memoire de la machine qui execute Ollama. 0 = detection automatique (l'app mesure le serveur au demarrage). A renseigner seulement si Ollama tourne sur une autre machine : cela determine combien de modeles locaux peuvent etre charges a la fois dans une salle d'experts.",
 "expert_room.local_memory_summary": "Locaux : {size} sur {budget} → {count} en parallele",
 "expert_room.estimated_wait": "≈{time} d'attente au premier tour (chargement des modeles)",
 "expert_room.server_cap_warning": "⚠️ Le serveur limite a {count} modele(s) charge(s) a la fois : la salle repondra en serie.",
 "expert_room.ram_overflow_warning": "⚠️ Les modeles locaux selectionnes occupent {size} et le budget est de {budget} : ils seront charges par tours.",
},
"pt": {
 "settings.server_ram": "RAM do servidor Ollama (GB)",
 "settings.server_ram_description": "Memoria da maquina que executa o Ollama. 0 = deteccao automatica (a app mede o servidor ao arrancar). Indique apenas se o Ollama estiver noutra maquina: determina quantos modelos locais podem ser carregados em simultaneo numa sala de especialistas.",
 "expert_room.local_memory_summary": "Locais: {size} de {budget} → {count} em paralelo",
 "expert_room.estimated_wait": "≈{time} de espera na primeira ronda (carregamento dos modelos)",
 "expert_room.server_cap_warning": "⚠️ O servidor limita a {count} modelo(s) carregado(s) em simultaneo: a sala respondera em serie.",
 "expert_room.ram_overflow_warning": "⚠️ Os modelos locais selecionados ocupam {size} e o orcamento e {budget}: serao carregados por turnos.",
},
"ru": {
 "settings.server_ram": "ОЗУ сервера Ollama (ГБ)",
 "settings.server_ram_description": "Память машины, на которой работает Ollama. 0 = автоматическое определение (приложение измеряет сервер при запуске). Указывайте только если Ollama работает на другой машине: это определяет, сколько локальных моделей можно загрузить одновременно в комнате экспертов.",
 "expert_room.local_memory_summary": "Локальные: {size} из {budget} → {count} параллельно",
 "expert_room.estimated_wait": "≈{time} ожидания в первом раунде (загрузка моделей)",
 "expert_room.server_cap_warning": "⚠️ Сервер допускает только {count} одновременно загруженных моделей: комната отвечает последовательно.",
 "expert_room.ram_overflow_warning": "⚠️ Выбранные локальные модели занимают {size}, а бюджет — {budget}: они будут загружаться по очереди.",
},
"ja": {
 "settings.server_ram": "Ollama サーバーの RAM (GB)",
 "settings.server_ram_description": "Ollama が動作しているマシンのメモリ。0 = 自動検出（起動時にアプリがサーバーを測定します）。Ollama が別のマシンにある場合のみ指定してください。エキスパートルームで同時に読み込めるローカルモデルの数を決めます。",
 "expert_room.local_memory_summary": "ローカル: {budget} 中 {size} → {count} 件並列",
 "expert_room.estimated_wait": "1 ラウンド目 ≈{time} の待ち時間（モデルの読み込み）",
 "expert_room.server_cap_warning": "⚠️ サーバーは同時に読み込めるモデルを {count} 件に制限しています。ルームは直列で応答します。",
 "expert_room.ram_overflow_warning": "⚠️ 選択したローカルモデルは {size} 必要ですが、予算は {budget} です。順次読み込まれます。",
},
"ko": {
 "settings.server_ram": "Ollama 서버 RAM(GB)",
 "settings.server_ram_description": "Ollama가 실행되는 컴퓨터의 메모리입니다. 0 = 자동 감지(앱이 시작할 때 서버를 측정합니다). Ollama가 다른 컴퓨터에 있을 때만 입력하세요. 전문가 방에서 동시에 로드할 수 있는 로컬 모델 수가 결정됩니다.",
 "expert_room.local_memory_summary": "로컬: {budget} 중 {size} → {count}개 병렬",
 "expert_room.estimated_wait": "첫 라운드 약 {time} 대기(모델 로드)",
 "expert_room.server_cap_warning": "⚠️ 서버가 동시에 로드할 수 있는 모델을 {count}개로 제한합니다. 방은 순차적으로 응답합니다.",
 "expert_room.ram_overflow_warning": "⚠️ 선택한 로컬 모델은 {size}가 필요하지만 예산은 {budget}입니다. 순차적으로 로드됩니다.",
},
"zh": {
 "settings.server_ram": "Ollama 服务器内存 (GB)",
 "settings.server_ram_description": "运行 Ollama 的机器的内存。0 = 自动检测（应用在启动时测量服务器）。仅当 Ollama 在另一台机器上时才需填写：它决定专家房间中可同时加载多少个本地模型。",
 "expert_room.local_memory_summary": "本地模型：{budget} 中 {size} → 可并行 {count} 个",
 "expert_room.estimated_wait": "第一轮约需等待 {time}（加载模型）",
 "expert_room.server_cap_warning": "⚠️ 服务器限制同时只能加载 {count} 个模型：房间将串行回复。",
 "expert_room.ram_overflow_warning": "⚠️ 所选本地模型占用 {size}，而预算为 {budget}：它们将分批加载。",
},
"ar": {
 "settings.server_ram": "ذاكرة خادم Ollama (GB)",
 "settings.server_ram_description": "ذاكرة الجهاز الذي يشغل Ollama. 0 = اكتشاف تلقائي (يقيس التطبيق الخادم عند بدء التشغيل). حدده فقط إذا كان Ollama على جهاز آخر: وهو يحدد عدد النماذج المحلية التي يمكن تحميلها في آن واحد في غرفة الخبراء.",
 "expert_room.local_memory_summary": "محلي: {size} من {budget} → {count} بالتوازي",
 "expert_room.estimated_wait": "≈{time} انتظار في الجولة الأولى (تحميل النماذج)",
 "expert_room.server_cap_warning": "⚠️ الخادم يحد من تحميل {count} نموذج في آن واحد: ستجاب الغرفة بالتسلسل.",
 "expert_room.ram_overflow_warning": "⚠️ النماذج المحلية المختارة تشغل {size} والميزانية {budget}: ستحمّل على دفعات.",
},
"hi": {
 "settings.server_ram": "Ollama सर्वर RAM (GB)",
 "settings.server_ram_description": "उस मशीन की मेमोरी जो Ollama चलाती है। 0 = स्वचालित पहचान (ऐप शुरू होते समय सर्वर को मापता है)। इसे केवल तब भरें जब Ollama किसी दूसरे कंप्यूटर पर हो: यह तय करता है कि विशेषज्ञ कक्ष में एक साथ कितने लोकल मॉडल लोड हो सकते हैं।",
 "expert_room.local_memory_summary": "लोकल: {budget} में से {size} → {count} समानांतर",
 "expert_room.estimated_wait": "पहले राउंड में ≈{time} प्रतीक्षा (मॉडल लोड होना)",
 "expert_room.server_cap_warning": "⚠️ सर्वर एक बार में अधिकतम {count} मॉडल ही लोड रहता है: कक्ष क्रम से जवाब देगा।",
 "expert_room.ram_overflow_warning": "⚠️ चुने गए लोकल मॉडल {size} लेते हैं और बजट {budget} है: वे बारी-बारी लोड होंगे।",
},
"bn": {
 "settings.server_ram": "Ollama সার্ভার RAM (GB)",
 "settings.server_ram_description": "যে মেশিনে Ollama চলে তার মেমোরি। 0 = স্বয়ংক্রিয় শনাক্তকরণ (অ্যাপ চালু হওয়ার সময় সার্ভার মাপে)। শুধু তখনই দিন যখন Ollama অন্য মেশিনে থাকে: এটি নির্ধারণ করে বিশেষজ্ঞ ঘরে একসাথে কতগুলো লোকাল মডেল লোড করা যাবে।",
 "expert_room.local_memory_summary": "লোকাল: {budget}-এর মধ্যে {size} → {count} সমান্তরাল",
 "expert_room.estimated_wait": "প্রথম রাউন্ডে ≈{time} অপেক্ষা (মডেল লোড হওয়া)",
 "expert_room.server_cap_warning": "⚠️ সার্ভার একসাথে সর্বোচ্চ {count}টি মডেল লোড রাখতে পারে: ঘরটি পর্যায়ক্রমে উত্তর দেবে।",
 "expert_room.ram_overflow_warning": "⚠️ নির্বাচিত লোকাল মডেলগুলো {size} নেয় এবং বাজেট {budget}: সেগুলো একে একে লোড হবে।",
},
"id": {
 "settings.server_ram": "RAM server Ollama (GB)",
 "settings.server_ram_description": "Memori mesin yang menjalankan Ollama. 0 = deteksi otomatis (aplikasi mengukur server saat mulai). Isi hanya jika Ollama berjalan di mesin lain: menentukan berapa model lokal yang bisa dimuat bersamaan di ruang ahli.",
 "expert_room.local_memory_summary": "Lokal: {size} dari {budget} → {count} paralel",
 "expert_room.estimated_wait": "≈{time} tunggu di ronde pertama (memuat model)",
 "expert_room.server_cap_warning": "⚠️ Server membatasi {count} model yang dimuat sekaligus: ruang akan menjawab berurutan.",
 "expert_room.ram_overflow_warning": "⚠️ Model lokal yang dipilih memakai {size} dan anggaran {budget}: mereka akan dimuat bergantian.",
},
"tr": {
 "settings.server_ram": "Ollama sunucu RAM'ı (GB)",
 "settings.server_ram_description": "Ollama'nın çalıştığı makinenin belleği. 0 = otomatik algılama (uygulama başlangıçta sunucuyu ölçer). Yalnızca Ollama başka bir makinedeyse girin: uzman odasında aynı anda kaç yerel modelin yüklenebileceğini belirler.",
 "expert_room.local_memory_summary": "Yerel: {budget} içinden {size} → {count} paralel",
 "expert_room.estimated_wait": "İlk turda ≈{time} bekleme (modellerin yüklenmesi)",
 "expert_room.server_cap_warning": "⚠️ Sunucu aynı anda yüklenecek model sayısını {count} ile sınırlıyor: oda sırayla yanıt verecek.",
 "expert_room.ram_overflow_warning": "⚠️ Seçilen yerel modeller {size} yer kaplıyor, bütçe {budget}: sırayla yüklenecekler.",
},
"ur": {
 "settings.server_ram": "Ollama سرور RAM (GB)",
 "settings.server_ram_description": "وہ کمپیوٹر کی میموری جس پر Ollama چلتا ہے۔ 0 = خودکار پہچان (ایپ شروع ہوتے ہی سرور کو ناپتا ہے)۔ صرف اس وقت بھریں جب Ollama کسی دوسرے کمپیوٹر پر ہو: یہ طے کرتا ہے کہ ماہر کمرے میں ایک ساتھ کتنے مقامی ماڈلز لوڈ ہو سکتے ہیں۔",
 "expert_room.local_memory_summary": "مقامی: {budget} میں سے {size} → {count} متوازی",
 "expert_room.estimated_wait": "پہلے راؤنڈ میں ≈{time} انتظار (ماڈلز لوڈ ہونا)",
 "expert_room.server_cap_warning": "⚠️ سرور ایک وقت میں زیادہ سے زیادہ {count} ماڈل ہی لوڈ رکھتا ہے: کمرہ ترتیب سے جواب دے گا۔",
 "expert_room.ram_overflow_warning": "⚠️ منتخب مقامی ماڈلز {size} لیتے ہیں اور بجٹ {budget} ہے: یہ باری باری لوڈ ہوں گے۔",
},
"ta": {
 "settings.server_ram": "Ollama சர்வர் RAM (GB)",
 "settings.server_ram_description": "Ollama இயங்கும் கணினியின் நினைவு. 0 = தானியங்கு கண்டறிதல் (தொடங்கும்போது பயன்காட்டி சர்வரை அளக்கிறது). Ollama வேறு கணினியில் இருந்தால் மட்டும் குறிப்பிடுங்கள்: நிபுணர்கள் அறையில் ஒரே நேரத்தில் எத்தனை உள்ளூர் மாதிரிகள் ஏற்றலாம் என்பதைத் தீர்மானிக்கும்.",
 "expert_room.local_memory_summary": "உள்ளூர்: {budget} இல் {size} → {count} இணையாக",
 "expert_room.estimated_wait": "முதல் சுற்றில் ≈{time} காத்திரம் (மாதிரிகள் ஏற்றுதல்)",
 "expert_room.server_cap_warning": "⚠️ சர்வர் ஒரே நேரத்தில் ஏற்ற முடியும் மாதிரிகளை {count} என வரம்பிடுகிறது: அறை தொடர்ச்சியாகப் பதிலளிக்கும்.",
 "expert_room.ram_overflow_warning": "⚠️ தேர்ந்தெடுத்த உள்ளூர் மாதிரிகள் {size} ஆகும், பட்ஜெட் {budget}: அவை வரிசையாக ஏற்றப்படும்.",
},
"te": {
 "settings.server_ram": "Ollama సర్వర్ RAM (GB)",
 "settings.server_ram_description": "Ollama నడపే యంత్రం యొక్క మెమోరీ. 0 = స్వయంచాలక గుర్తింపు (యాప్ ప్రారంభంలో సర్వర్‌ను కొలుస్తుంది). Ollama వేరే యంత్రంలో ఉంటే మాత్రమే నమోదు చేయండి: ఇది నిపుణుల గదిలో ఒకేసారి ఎన్ని లోకల్ మోడల్స్ లోడ్ అవ్వాలో నిర్ణయిస్తుంది.",
 "expert_room.local_memory_summary": "లోకల్: {budget} లో {size} → {count} సమానాంతరం",
 "expert_room.estimated_wait": "మొదటి రౌండ్‌లో ≈{time} వేచి ఉండటం (మోడల్స్ లోడ్ అవ్వడం)",
 "expert_room.server_cap_warning": "⚠️ సర్వర్ ఒకేసారి లోడ్ అవ్వగల మోడల్‌ సంఖ్యను {count} కు పరిమితి చేస్తుంది: గది క్రమంలో స్పందిస్తుంది.",
 "expert_room.ram_overflow_warning": "⚠️ ఎంచుకున్న లోకల్ మోడల్స్ {size} తీసుకుంటాయి, బడ్జెట్ {budget}: అవి వరుసగా లోడ్ అవుతాయి.",
},
"pa": {
 "settings.server_ram": "Ollama ਸਰਵਰ RAM (GB)",
 "settings.server_ram_description": "ਉਹ ਮਸ਼ੀਨ ਦੀ ਮੈਮਰੀ ਜਿਸ 'ਤੇ Ollama ਚੱਲਦਾ ਹੈ। 0 = ਆਪਣੇ ਆਪ ਪਛਾਣ (ਐਪ ਸ਼ੁਰੂ ਹੁਦੇ ਹੀ ਸਰਵਰ ਨੂੰ ਮਾਪਦਾ ਹੈ)। ਸਿਰਫ਼ ਹੀ ਤਾਂ ਭਰੋ, ਜਦੋਂ Ollama ਕਿਸੇ ਹੋਰ ਕੰਪਿਊਟਰ 'ਤੇ ਹੋਵੇ: ਇਹ ਨਿਰਧਾਰਤ ਕਰਦਾ ਹੈ ਕਿ ਮਾਹਰ ਕਮਰੇ ਵਿੱਚ ਇੱਕੋ ਵਾਰ ਕਿੰਨੇ ਲੋਕਲ ਮਾਡਲ ਲੋਡ ਹੋ ਸਕਦੇ ਹਨ।",
 "expert_room.local_memory_summary": "ਲੋਕਲ: {budget} ਵਿੱਚੋਂ {size} → {count} ਸਮਾਨਾਂਤਰ",
 "expert_room.estimated_wait": "ਪਹਿਲੀ ਰਾਊਂਡ ਵਿੱਚ ≈{time} ਇੰਤਜ਼ਾਰ (ਮਾਡਲ ਲੋਡ ਹੋਣਾ)",
 "expert_room.server_cap_warning": "⚠️ ਸਰਵਰ ਇੱਕੋ ਵਾਰ ਲੋਡ ਹੋਣ ਵਾਲੇ ਮਾਡਲਾਂ ਦੀ ਗਿਣਤੀ {count} ਤੱਕ ਸੀਮਿਤ ਕਰਦਾ ਹੈ: ਕਮਰਾ ਕ੍ਰਮ ਵਿੱਚ ਜਵਾਬ ਦੇਵੇਗਾ।",
 "expert_room.ram_overflow_warning": "⚠️ ਚੁਣੀ ਗਈਆਂ ਲੋਕਲ ਮਾਡਲਾਂ {size} ਲੈਂਦੀਆਂ ਹਨ ਅਤੇ ਬਜਟ {budget} ਹੈ: ਇਹ ਇੱਕ-ਇੱਕ ਕਰਕੇ ਲੋਡ ਹੋਣਗੀਆਂ।",
},
"mr": {
 "settings.server_ram": "Ollama सर्व्हर RAM (GB)",
 "settings.server_ram_description": "Ollama जे चालवते त्या मशीनची मेमोरी. 0 = आपोआप ओळख (अॅप सुरू होताना सर्व्हर मोजते). Ollama दुसऱ्या संगणकावर असेल तेव्हाच हे भरा: ते ठरवते की तज्ञ कक्षात एकाच वेळी किती लोकल मॉडेल लोड करता येतील.",
 "expert_room.local_memory_summary": "लोकल: {budget} मधून {size} → {count} समानांतर",
 "expert_room.estimated_wait": "पहिल्या फेरीत ≈{time} प्रतीक्षा (मॉडेल लोड होणे)",
 "expert_room.server_cap_warning": "⚠️ सर्व्हर एकदा {count} मॉडेलपर्यंतच लोड करू शकतो: कक्ष क्रमाने उत्तर देईल.",
 "expert_room.ram_overflow_warning": "⚠️ निवडलेल्या लोकल मॉडेल्स {size} घेतात आणि बजेट {budget} आहे: ते क्रमाने लोड होतील.",
},
"vi": {
 "settings.server_ram": "RAM máy chủ Ollama (GB)",
 "settings.server_ram_description": "Bộ nhớ của máy đang chạy Ollama. 0 = tự động phát hiện (ứng dụng đo máy chủ khi khởi động). Chỉ điền khi Ollama nằm ở máy khác: nó quyết định có bao nhiêu mô hình cục bộ có thể nạp cùng lúc trong phòng chuyên gia.",
 "expert_room.local_memory_summary": "Cục bộ: {size} trên {budget} → {count} song song",
 "expert_room.estimated_wait": "≈{time} chờ ở vòng đầu (nạp mô hình)",
 "expert_room.server_cap_warning": "⚠️ Máy chủ chỉ cho nạp {count} mô hình cùng lúc: phòng sẽ trả lời tuần tự.",
 "expert_room.ram_overflow_warning": "⚠️ Các mô hình cục bộ đã chọn chiếm {size} trong khi hạn mức là {budget}: chúng sẽ được nạp theo lượt.",
},
"ay": {
 "settings.server_ram": "Ollama servidor RAM (GB)",
 "settings.server_ram_description": "May imayna Ollama ruwirana. 0 = kikinmanta detectaq (aplikachiw uta servidorstu qhaway). Ollama maypi samañchat qhawas tinki katu; maypi aru manta qillata. Chaymanta aru inti may jaqk'a qhawaychata qillan.",
 "expert_room.local_memory_summary": "Lokal: {budget} manta {size} → {count} kikin llaqta",
 "expert_room.estimated_wait": "Qullara muyurq mitaq ≈{time} suyas (modelo load)",
 "expert_room.server_cap_warning": "⚠️ Servidor may qhawayta as qhaway modelokana {count} ukhama limits: tantan willaykusqan riniq riniqta.",
 "expert_room.ram_overflow_warning": "⚠️ Ak'haway modelo {size} llallqata, presupuesto {budget}: kikillara qhawayqankuna.",
},
"qu": {
 "settings.server_ram": "Ollama servidor RAM (GB)",
 "settings.server_ram_description": "Maypi Ollama purichiq machinepa RAM n. 0 = kikinmanta detectaq (aplikativumanta chaymanta llamk'achisqa serverpata churayta qhawa). Ollama maypi kaqllamanta chayllamanta qillay; maypi wataq llapanmanta. Kaymi chayta riniqta riniqta llamk'achisqa modelokta huk iskaylla qhawanata churayta.",
 "expert_room.local_memory_summary": "Lokal: {budget} chawpiqta {size} → {count} huh huh",
 "expert_room.estimated_wait": "Qayna muyurq mitaq ≈{time} suyay (modelo nisqaynin)",
 "expert_room.server_cap_warning": "⚠️ Servidor chiqan modelo huk iskaylla qhawanata nisqan: tantan willaykusqan riniq riniqta.",
 "expert_room.ram_overflow_warning": "⚠️ Akllay modelo {size} hap'isqa, presupuesto {budget}: kikillara qhawasqankuna.",
},
}


def main():
    files = sorted(
        f for f in os.listdir(os.path.join(ROOT, "lang"))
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

        data["settings"]["server_ram"] = T[code]["settings.server_ram"]
        data["settings"]["server_ram_description"] = T[code][
            "settings.server_ram_description"
        ]

        er = data.setdefault("expert_room", collections.OrderedDict())
        for k in (
            "local_memory_summary",
            "estimated_wait",
            "server_cap_warning",
            "ram_overflow_warning",
        ):
            er[k] = T[code]["expert_room." + k]

        with open(path, "w", encoding="utf-8") as fh:
            json.dump(data, fh, ensure_ascii=False, indent=2)
            fh.write("\n")
        changed += 1

    print(f"Idiomas actualizados: {changed}")
    print("Claves anadidas por idioma:")
    print("  settings.server_ram, settings.server_ram_description")
    print("  expert_room.local_memory_summary, estimated_wait,")
    print("  expert_room.server_cap_warning, ram_overflow_warning")


if __name__ == "__main__":
    main()

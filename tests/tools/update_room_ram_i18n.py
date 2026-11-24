#!/usr/bin/env python3
"""
Anade las claves de la informacion de RAM y contexto de las salas de
expertos (E26) a los 22 idiomas:

  expert_room.context_report_title
  expert_room.context_report_warning
  expert_room.minimum_ram
  expert_room.minimum_ram_short
  expert_room.blocked_ram_weights
  expert_room.blocked_ram_context

E26 (4 capas):

  Capa 1  Avisar ANTES de crear la sala de cuanto contexto le toca a cada
          participante y si le llega un documento largo.
  Capa 2  Repartir el contexto de forma justa: cada modelo recibe lo que
          necesita de verdad, no la mitad.
  Capa 3  Impedir crear una sala que no cabe en la RAM de la maquina.
  Capa 4  Usar como contexto lo que cada modelo ha demostrado necesitar.
"""
import collections
import json
import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
LANG = os.path.join(ROOT, "lang")

T = {
    "es": {
        "title": "Contexto disponible por participante:",
        "warning": (
            "🔴 {model} solo recibe {context} tokens: un documento largo se le "
            "recortará al {percent} %. Añade un participante más ligero o usa "
            "un modelo con más contexto."
        ),
        "minimum": (
            "RAM mínima para esta sala: <b>{ram}</b> (modelos {weights} + "
            "memoria de contexto). Disponible: {available}."
        ),
        "minimum_short": (
            "⚠️ Esta sala necesita <b>{needed}</b> de RAM y solo hay "
            "{available} disponibles."
        ),
        "blocked_weights": (
            "⛔ Los modelos locales de esta sala ocupan {size} de RAM y solo hay "
            "{available} disponibles. No caben: quita algún participante o "
            "usa modelos más pequeños."),
        "blocked_context": (
            "⛔ Los modelos locales de esta sala necesitan {size} de RAM (modelos "
            "y memoria de contexto) y solo hay {available} disponibles. No caben: "
            "quita algún participante o usa modelos más pequeños."),
    },
    "en": {
        "title": "Context available per participant:",
        "warning": (
            "🔴 {model} only gets {context} tokens: a long document will be "
            "trimmed to {percent}%. Add a lighter participant or use a model "
            "with more context."
        ),
        "minimum": (
            "Minimum RAM for this room: <b>{ram}</b> (models {weights} + "
            "context memory). Available: {available}."
        ),
        "minimum_short": (
            "⚠️ This room needs <b>{needed}</b> of RAM and only {available} "
            "are available."
        ),
        "blocked_weights": (
            "⛔ The local models of this room take up {size} of RAM and only {available} "
            "are available. They do not fit: remove a participant or use "
            "smaller models."),
        "blocked_context": (
            "⛔ The local models of this room need {size} of RAM (models and context "
            "memory) and only {available} are available. They do not fit: "
            "remove a participant or use smaller models."),
    },
    "ar": {
        "title": "السياق المتاح لكل مشارك:",
        "warning": (
            "🔴 {model} يحصل على {context} رمز فقط: ستُقتطع المستندات الطويلة "
            "إلى {percent} %. أضف مشاركًا أخف وزنًا أو استخدم نموذجًا بسياق أكبر."
        ),
        "minimum": (
            "الحد الأدنى للذاكرة لهذه الغرفة: <b>{ram}</b> (النماذج {weights} + "
            "ذاكرة السياق). المتاح: {available}."
        ),
        "minimum_short": (
            "⚠️ تحتاج هذه الغرفة إلى <b>{needed}</b> من الذاكرة، والمتاح "
            "{available} فقط."
        ),
        "blocked_weights": (
            "النماذج المحلية في هذه الغرفة تشغل {size} RAM، والمتاح {available} فقط. "
            "لن تتسع: أزل مشاركًا واحدًا أو استخدم نماذج أصغر."),
        "blocked_context": (
            "تحتاج النماذج المحلية في هذه الغرفة إلى {size} RAM (النماذج وذاكرة "
            "السياق)، والمتاح {available} فقط. لن تتسع: أزل مشاركًا واحدًا أو استخدم "
            "نماذج أصغر."),
    },
    "ay": {
        "title": "K'usu irqam sutinaka:",
        "warning": (
            "🔴 {model} awki {context} tokens-taq sutink anchorsa: un "
            "documento largo q'ara {percent} %-ta rikuchasqa. Maski "
            "participante llami'yuta yachanchu q'ama modela q'ama utqunkapa "
            "usar-markanchu."
        ),
        "minimum": (
            "K'ana sala RAM mínima: <b>{ram}</b> (modelo {weights} + k'usu "
            "suti memory). Qama: {available}."
        ),
        "minimum_short": (
            "⚠️ K'ana sara <b>{needed}</b> RAM-ta nisqan, chayllapaq "
            "{available} llam qam qan."
        ),
        "blocked_weights": (
            "K'ana sara modelo local {size} RAM-ta rantinkawa, qam qan "
            "{available}. Mana tinkichu: participants mana hukmanta "
            "uchuy-ta utqunkapa mana qamanchu."),
        "blocked_context": (
            "K'ana sara modelo local {size} RAM-ta (modelo y k'usu suti memory) "
            "nisqan, qam qan {available}. Mana tinkichu: participants mana "
            "hukmanta uchuy-ta utqunkapa mana qamanchu."),
    },
    "bn": {
        "title": "প্রতিটি অংশগ্রহণকারীর জন্য উপলব্ধ কনটেক্স্ট:",
        "warning": (
            "🔴 {model} কেবল {context} টোকেন পাবে: একটি দীর্ঘ নথি এটিকে "
            "{percent} %-এ ছেঁড়ে নেওয়া হবে। একটি হালকা অংশগ্রহণকারী যোগ করুন "
            "অথবা বেশি কনটেক্স্টের মডেল ব্যবহার করুন।"
        ),
        "minimum": (
            "এই রুমের জন্য সর্বনিম্ন RAM: <b>{ram}</b> (মডেল {weights} + "
            "কনটেক্স্ট মেমরি)। উপলব্ধ: {available}।"
        ),
        "minimum_short": (
            "⚠️ এই রুমের <b>{needed}</b> RAM দরকার কিন্তু শুধু {available} "
            "উপলব্ধ।"
        ),
        "blocked_weights": (
            "এই রুমের স্থানীয় মডেলগুলো {size} RAM জুড়েছে কিন্তু শুধু {available} "
            "উপলব্ধ। এগুলো ফিট হবে না: একজন অংশগ্রহণকারী সরান বা ছোট মডেল "
            "ব্যবহার করুন।"),
        "blocked_context": (
            "এই রুমের স্থানীয় মডেলগুলোর {size} RAM (মডেল ও কনটেক্স্ট মেমরি) দরকার "
            "কিন্তু শুধু {available} উপলব্ধ। এগুলো ফিট হবে না: একজন "
            "অংশগ্রহণকারী সরান বা ছোট মডেল ব্যবহার করুন।"),
    },
    "de": {
        "title": "Verfügbarer Kontext pro Teilnehmer:",
        "warning": (
            "🔴 {model} bekommt nur {context} Tokens: ein langes Dokument wird "
            "auf {percent} % gekürzt. Füge einen leichteren Teilnehmer hinzu "
            "oder nutze ein Modell mit mehr Kontext."
        ),
        "minimum": (
            "Mindest-RAM für diesen Raum: <b>{ram}</b> (Modelle {weights} + "
            "Kontextspeicher). Verfügbar: {available}."
        ),
        "minimum_short": (
            "⚠️ Dieser Raum braucht <b>{needed}</b> RAM, verfügbar sind nur "
            "{available}."
        ),
        "blocked_weights": (
            "Die lokalen Modelle dieses Raums belegen {size} RAM, verfügbar sind "
            "nur {available}. Sie passen nicht: entferne einen Teilnehmer oder "
            "nimm kleinere Modelle."),
        "blocked_context": (
            "Die lokalen Modelle dieses Raums brauchen {size} RAM (Modelle und "
            "Kontextspeicher), verfügbar sind nur {available}. Sie passen "
            "nicht: entferne einen Teilnehmer oder nimm kleinere Modelle."),
    },
    "fr": {
        "title": "Contexte disponible par participant :",
        "warning": (
            "🔴 {model} ne reçoit que {context} tokens : un long document sera "
            "réduit à {percent} %. Ajoute un participant plus léger ou utilise "
            "un modèle avec plus de contexte."
        ),
        "minimum": (
            "RAM minimale pour cette salle : <b>{ram}</b> (modèles {weights} + "
            "mémoire de contexte). Disponible : {available}."
        ),
        "minimum_short": (
            "⚠️ Cette salle a besoin de <b>{needed}</b> de RAM et il n'y a que "
            "{available} de disponibles."
        ),
        "blocked_weights": (
            "Les modèles locaux de cette salle occupent {size} RAM et il n'y a que "
            "{available} de disponibles. Ils ne tiennent pas : retire un "
            "participant ou utilise des modèles plus petits."),
        "blocked_context": (
            "Les modèles locaux de cette salle ont besoin de {size} RAM (modèles "
            "et mémoire de contexte) et il n'y a que {available} de "
            "disponibles. Ils ne tiennent pas : retire un participant ou "
            "utilise des modèles plus petits."),
    },
    "hi": {
        "title": "प्रत्येक प्रतिभागी के लिए उपलब्ध संदर्भ:",
        "warning": (
            "🔴 {model} को केवल {context} टोकन मिलेंगे: एक लंबा दस्तावेज़ "
            "{percent} % तक छोटा कर दिया जाएगा। एक हल्का प्रतिभागी जोड़ें या "
            "अधिक संदर्भ वाला मॉडल इस्तेमाल करें।"
        ),
        "minimum": (
            "इस कमरे के लिए न्यूनतम RAM: <b>{ram}</b> (मॉडल {weights} + संदर्भ "
            "मेमोरी)। उपलब्ध: {available}।"
        ),
        "minimum_short": (
            "⚠️ इस कमरे को <b>{needed}</b> RAM चाहिए लेकिन केवल {available} "
            "उपलब्ध है।"
        ),
        "blocked_weights": (
            "इस कमरे के स्थानीय मॉडल {size} RAM लेते हैं लेकिन केवल {available} "
            "उपलब्ध है। ये फिट नहीं होंगे: कोई प्रतिभागी हटाएँ या छोटे मॉडल "
            "चुनें।"),
        "blocked_context": (
            "इस कमरे के स्थानीय मॉडल को {size} RAM (मॉडल और संदर्भ मेमोरी) चाहिए "
            "लेकिन केवल {available} उपलब्ध है। ये फिट नहीं होंगे: कोई प्रतिभागी "
            "हटाएँ या छोटे मॉडल चुनें।"),
    },
    "id": {
        "title": "Konteks yang tersedia per peserta:",
        "warning": (
            "🔴 {model} hanya mendapat {context} token: dokumen panjang akan "
            "dipotong menjadi {percent} %. Tambahkan peserta yang lebih ringan "
            "atau gunakan model dengan konteks lebih besar."
        ),
        "minimum": (
            "RAM minimum untuk ruang ini: <b>{ram}</b> (model {weights} + "
            "memori konteks). Tersedia: {available}."
        ),
        "minimum_short": (
            "⚠️ Ruang ini membutuhkan <b>{needed}</b> RAM dan hanya {available} "
            "yang tersedia."
        ),
        "blocked_weights": (
            "Model lokal di ruang ini menempati {size} RAM dan hanya {available} "
            "yang tersedia. Tidak muat: hapus satu peserta atau gunakan model "
            "yang lebih kecil."),
        "blocked_context": (
            "Model lokal di ruang ini membutuhkan {size} RAM (model dan memori "
            "konteks) dan hanya {available} yang tersedia. Tidak muat: hapus "
            "satu peserta atau gunakan model yang lebih kecil."),
    },
    "ja": {
        "title": "参加者ごとの利用可能なコンテキスト:",
        "warning": (
            "🔴 {model} は {context} トークンしか受け取れません: 長い文書は "
            "{percent} % まで切り詰められます。軽い参加者を追加するか、"
            "コンテキストの多いモデルを使ってください。"
        ),
        "minimum": (
            "このルームに必要な最小RAM: <b>{ram}</b>（モデル {weights} + "
            "コンテキストメモリ）。利用可能: {available}。"
        ),
        "minimum_short": (
            "⚠️ このルームには <b>{needed}</b> のRAMが必要ですが、利用できるのは "
            "{available} だけです。"
        ),
        "blocked_weights": (
            "このルームのローカルモデルは {size} RAM を占めますが、利用できるのは "
            "{available} だけです。収まりません: 参加者を外すか、より小さなモデルを"
            "使ってください。"),
        "blocked_context": (
            "このルームのローカルモデルには {size} RAM（モデルとコンテキストメモリ）"
            "が必要ですが、利用できるのは {available} だけです。収まりません: "
            "参加者を外すか、より小さなモデルを使ってください。"),
    },
    "ko": {
        "title": "참가자별 사용 가능한 컨텍스트:",
        "warning": (
            "🔴 {model}은(는) {context} 토큰만 받을 수 있습니다: 긴 문서는 "
            "{percent} %로 잘립니다. 더 가벼운 참가자를 추가하거나 컨텍스트가 "
            "더 큰 모델을 사용하세요."
        ),
        "minimum": (
            "이 방에 필요한 최소 RAM: <b>{ram}</b> (모델 {weights} + 컨텍스트 "
            "메모리). 사용 가능: {available}."
        ),
        "minimum_short": (
            "⚠️ 이 방에는 <b>{needed}</b>의 RAM이 필요하지만 {available}만 "
            "사용할 수 있습니다."
        ),
        "blocked_weights": (
            "이 방의 로컬 모델은 {size} RAM을(를) 차지하지만 {available}만 "
            "사용할 수 있습니다. 들어가지 않습니다: 참가자를 줄이거나 더 작은 "
            "모델을 사용하세요."),
        "blocked_context": (
            "이 방의 로컬 모델에는 {size} RAM(모델과 컨텍스트 메모리)이 필요하지만 "
            "{available}만 사용할 수 있습니다. 들어가지 않습니다: 참가자를 줄이거나 "
            "더 작은 모델을 사용하세요."),
    },
    "mr": {
        "title": "प्रत्येक सहभागीसाठी उपलब्ध संदर्भ:",
        "warning": (
            "🔴 {model} ला फक्त {context} टोकन मिळेल: मोठे दस्तावेज़ाला "
            "{percent} % पर्यंत कापले जातेल. हलके सहभागी जोडा किंवा अधिक "
            "संदर्भ असलेला मॉडेल वापरा."
        ),
        "minimum": (
            "या कक्षासाठी किमान RAM: <b>{ram}</b> (मॉडेल {weights} + संदर्भ "
            "मेमरी). उपलब्ध: {available}."
        ),
        "minimum_short": (
            "⚠️ या कक्षाला <b>{needed}</b> RAM लागते पण फक्त {available} "
            "उपलब्ध आहेत."
        ),
        "blocked_weights": (
            "या कक्षाचे स्थानिक मॉडेल {size} RAM घेतात पण फक्त {available} "
            "उपलब्ध आहेत. ते बसत नाहीत: एक सहभागी काढा किंवा लहान मॉडेल "
            "वापरा."),
        "blocked_context": (
            "या कक्षाच्या स्थानिक मॉडेलला {size} RAM (मॉडेल आणि संदर्भ मेमरी) "
            "लागते पण फक्त {available} उपलब्ध आहेत. ते बसत नाहीत: एक सहभागी "
            "काढा किंवा लहान मॉडेल वापरा."),
    },
    "pa": {
        "title": "ਉਪਲਬਧ ਸੰਦਰਭ ਹਰ ਹਿੱਸਣ ਲਈ:",
        "warning": (
            "🔴 {model} ਨੂੰ ਸਿਰਫ਼ {context} ਟੋਕਨ ਮਿਲਣਗੇ: ਲੰਬਾ ਦਸਤਾਵੇਜ਼ "
            "{percent} % ਤੱਕ ਕੱਟਣਾ ਜਾਵੇਗਾ। ਹਲਕਾ ਹਿੱਸਣ ਸ਼ਾਮਲ ਕਰੋ ਜਾਂ ਵੱਧ "
            "ਸੰਦਰਭ ਵਾਲਾ ਮਾਡਲ ਵਰਤੋ।"
        ),
        "minimum": (
            "ਇਸ ਕਮਰੇ ਲਈ ਘੱਟੋ-ਘੱਟ RAM: <b>{ram}</b> (ਮਾਡਲ {weights} + ਸੰਦਰਭ "
            "ਮੈਮੋਰੀ)। ਉਪਲਬਧ: {available}।"
        ),
        "minimum_short": (
            "⚠️ ਇਸ ਕਮਰੇ ਨੂੰ <b>{needed}</b> RAM ਚਾਹੀਦਾ ਹੈ ਪਰ ਸਿਰਫ਼ {available} "
            "ਉਪਲਬਧ ਹੈ।"
        ),
        "blocked_weights": (
            "ਇਸ ਕਮਰੇ ਦੇ ਸਥਾਨਕ ਮਾਡਲ {size} RAM ਲੈਂਦੇ ਹਨ ਪਰ ਸਿਰਫ਼ {available} "
            "ਉਪਲਬਧ ਹੈ। ਇਹ ਨਹੀਂ ਫਿਟ ਹੁੰਦੇ: ਇੱਕ ਹਿੱਸਣ ਹਟਾਓ ਜਾਂ ਛੋਟੇ ਮਾਡਲ "
            "ਵਰਤੋ।"),
        "blocked_context": (
            "ਇਸ ਕਮਰੇ ਦੇ ਸਥਾਨਕ ਮਾਡਲਨੂੰ {size} RAM (ਮਾਡਲ ਅਤੇ ਸੰਦਰਭ ਮੈਮੋਰੀ) ਚਾਹੀਦਾ "
            "ਹੈ ਪਰ ਸਿਰਫ਼ {available} ਉਪਲਬਧ ਹੈ। ਇਹ ਨਹੀਂ ਫਿਟ ਹੁੰਦੇ: ਇੱਕ ਹਿੱਸਣ ਹਟਾਓ ਜਾਂ "
            "ਛੋਟੇ ਮਾਡਲ ਵਰਤੋ।"),
    },
    "pt": {
        "title": "Contexto disponível por participante:",
        "warning": (
            "🔴 {model} recebe apenas {context} tokens: um documento longo "
            "será reduzido a {percent} %. Adicione um participante mais leve "
            "ou use um modelo com mais contexto."
        ),
        "minimum": (
            "RAM mínima para esta sala: <b>{ram}</b> (modelos {weights} + "
            "memória de contexto). Disponível: {available}."
        ),
        "minimum_short": (
            "⚠️ Esta sala precisa de <b>{needed}</b> de RAM e só há {available} "
            "disponíveis."
        ),
        "blocked_weights": (
            "Os modelos locais desta sala ocupam {size} RAM e só há {available} "
            "disponíveis. Não cabem: remova um participante ou use modelos "
            "menores."),
        "blocked_context": (
            "Os modelos locais desta sala precisam de {size} RAM (modelos e "
            "memória de contexto) e só há {available} disponíveis. Não cabem: "
            "remova um participante ou use modelos menores."),
    },
    "qu": {
        "title": "Kikin ñawpaqchkan willaynin willayninmi:",
        "warning": (
            "🔴 {model} manaraq {context} tokens-taqmi chaskin: hatun qillqa "
            "{percent} %-manama qillupasqkunam. Pisiyachun llapanakapas "
            "yachachunapas qillunkapas hinawan hina llamk'achasqa m'aqina qhaway."
        ),
        "minimum": (
            "Kay kamara RAM pisi minimum: <b>{ram}</b> (modelo {weights} + "
            "kikin willaynin wiñaynin). Qama: {available}."
        ),
        "minimum_short": (
            "⚠️ Kay kamara <b>{needed}</b> RAM nisqan, chayllapaq {available} "
            "llam qam qan."
        ),
        "blocked_weights": (
            "Kay kamara llaqtanchiq modelo {size} RAM-ta rantinkawa, qam qan "
            "{available}. Mana tinkichu: llapanakapas mana hukmanta "
            "uchuy-ta utqunkapa mana qamanchu."),
        "blocked_context": (
            "Kay kamara llaqtanchiq modelo {size} RAM-ta (modelo y kikin willaynin "
            "wiñaynin) nisqan, qam qan {available}. Mana tinkichu: llapanakapas "
            "mana hukmanta uchuy-ta utqunkapa mana qamanchu."),
    },
    "ru": {
        "title": "Доступный контекст для каждого участника:",
        "warning": (
            "🔴 {model} получает всего {context} токенов: длинный документ "
            "будет обрезан до {percent} %. Добавьте более лёгкого участника или "
            "используйте модель с большим контекстом."
        ),
        "minimum": (
            "Минимум RAM для этой комнаты: <b>{ram}</b> (модели {weights} + "
            "память контекста). Доступно: {available}."
        ),
        "minimum_short": (
            "⚠️ Для этой комнаты нужно <b>{needed}</b> RAM, а доступно только "
            "{available}."
        ),
        "blocked_weights": (
            "Локальные модели этой комнаты занимают {size} RAM, а доступно только "
            "{available}. Они не помещаются: уберите участника или возьмите "
            "модели меньше."),
        "blocked_context": (
            "Локальным моделям этой комнаты нужно {size} RAM (модели и память "
            "контекста), а доступно только {available}. Они не помещаются: "
            "уберите участника или возьмите модели меньше."),
    },
    "ta": {
        "title": "ஒவ்வொரு பங்கேற்பாளருக்கும் கிடைக்கும் சூழல்:",
        "warning": (
            "🔴 {model} கு {context} டோக்கன்கள் மட்டுமே கிடைக்கும்: நீளமான "
            "ஆவணம் {percent} % ஆக வெட்டப்படும். இலேசான பங்கேற்பாளரைச் சேர்க்கவும் "
            "அல்லது அதிக சூழல் கொண்ட மாதிரியைப் பயன்படுத்தவும்."
        ),
        "minimum": (
            "இந்த அறைக்கான குறைந்தபட்ச RAM: <b>{ram}</b> (மாதிரிகள் {weights} + "
            "சூழல் நினைவு). கிடைக்கும்து: {available}."
        ),
        "minimum_short": (
            "⚠️ இந்த அறைக்கு <b>{needed}</b> RAM தேவை, ஆனால் {available} மட்டுமே "
            "கிடைக்கிறது."
        ),
        "blocked_weights": (
            "இந்த அறையின் உள்ளூர் மாதிரிகள் {size} RAM ஆக இடம்பெறுகின்றன, ஆனால் "
            "{available} மட்டுமே கிடைக்கிறது. அவை பொருந்தாது: ஒரு பங்கேற்பாளரை நீக்கவும் "
            "அல்லது சிறிய மாதிரிகளைப் பயன்படுத்தவும்."),
        "blocked_context": (
            "இந்த அறையின் உள்ளூர் மாதிரிகளுக்கு {size} RAM (மாதிரிகள் மற்றும் சூழல் "
            "நினைவு) தேவை, ஆனால் {available} மட்டுமே கிடைக்கிறது. அவை பொருந்தாது: "
            "ஒரு பங்கேற்பாளரை நீக்கவும் அல்லது சிறிய மாதிரிகளைப் பயன்படுத்தவும்."),
    },
    "te": {
        "title": "ప్రతి పాల్గొండికికి అందుబాటులోని సందర్భం:",
        "warning": (
            "🔴 {model} కు {context} టోకెన్లు మాత్రమే అందుతాయి: పెద్ద పత్రం "
            "{percent} % వరకు కత్తిరించబడుతుంది. తేలికైన పాల్గొండిని జోడించండి లేదా "
            "పెద్ద సందర్భం ఉన్న మోడెల్‌ను ఉపయోగించండి."
        ),
        "minimum": (
            "ఈ గదికి కనీసం RAM: <b>{ram}</b> (మోడెల్స్ {weights} + సందర్భ "
            "మెమరీ). అందుబాటులో: {available}."
        ),
        "minimum_short": (
            "⚠️ ఈ గదికి <b>{needed}</b> RAM అవసరం, కానీ {available} మాత్రమే "
            "అందుబాటులో ఉంది."
        ),
        "blocked_weights": (
            "ఈ గది యొక్క స్థానిక మోడెల్స్ {size} RAM నిలువుకుంటాయి, కానీ {available} "
            "మాత్రమే అందుబాటులో ఉంది. సరిపోలడు: ఒక పాల్గొండిని తీసివేయండి లేదా చిన్న "
            "మోడెల్స్ ఎంచుకోండి."),
        "blocked_context": (
            "ఈ గది యొక్క స్థానిక మోడెల్స్‌కు {size} RAM (మోడెల్స్ మరియు సందర్భ మెమరీ) "
            "అవసరం, కానీ {available} మాత్రమే అందుబాటులో ఉంది. సరిపోలడు: ఒక "
            "పాల్గొండిని తీసివేయండి లేదా చిన్న మోడెల్స్ ఎంచుకోండి."),
    },
    "tr": {
        "title": "Katılımcı başına kullanılabilir bağlam:",
        "warning": (
            "🔴 {model} yalnızca {context} jeton alabilir: uzun bir belge "
            "{percent} %'e kırpılır. Daha hafif bir katılımcı ekle veya daha "
            "geniş bağlama sahip bir model kullan."
        ),
        "minimum": (
            "Bu oda için en az RAM: <b>{ram}</b> (modeller {weights} + bağlam "
            "belleği). Mevcut: {available}."
        ),
        "minimum_short": (
            "⚠️ Bu oda <b>{needed}</b> RAM gerektiriyor, ancak yalnızca "
            "{available} mevcut."
        ),
        "blocked_weights": (
            "Bu odadaki yerel modeller {size} RAM yer kaplıyor, ancak yalnızca "
            "{available} mevcut. Sığmıyor: bir katılımcıyı kaldır veya daha "
            "küçük modeller kullan."),
        "blocked_context": (
            "Bu odadaki yerel modeller {size} RAM (modeller ve bağlam belleği) "
            "gerektiriyor, ancak yalnızca {available} mevcut. Sığmıyor: bir "
            "katılımcıyı kaldır veya daha küçük modeller kullan."),
    },
    "ur": {
        "title": "ہر شرکت کنندے کے لیے دستیاب سیاق:",
        "warning": (
            "🔴 {model} کو صرف {context} ٹوکن ملیں گے: لمبا دستاویز {percent} "
            "% تک کاٹ دیا جائے گا۔ ہلکا شرکت کنندہ شامل کریں یا زیادہ سیاق "
            "والا ماڈل استعمال کریں۔"
        ),
        "minimum": (
            "اس کمرے کے لیے کم از کم RAM: <b>{ram}</b> (ماڈلز {weights} + سیاق "
            "میموری)۔ دستیاب: {available}۔"
        ),
        "minimum_short": (
            "⚠️ اس کمرے کو <b>{needed}</b> RAM درکار ہے لیکن صرف {available} "
            "دستیاب ہے۔"
        ),
        "blocked_weights": (
            "اس کمرے کے مقامی ماڈلز {size} RAM 占 گئے ہیں لیکن صرف {available} دستیاب "
            "ہے۔ یہ جگہ نہیں بنتے: ایک شرکت کنندہ ہٹائیں یا چھوٹے ماڈل استعمال کریں۔"),
        "blocked_context": (
            "اس کمرے کے مقامی ماڈلز کو {size} RAM (ماڈلز اور سیاق میموری) درکار ہے لیکن "
            "صرف {available} دستیاب ہے۔ یہ جگہ نہیں بنتے: ایک شرکت کنندہ ہٹائیں یا "
            "چھوٹے ماڈل استعمال کریں۔"),
    },
    "vi": {
        "title": "Ngữ cảnh sẵn có cho từng người tham gia:",
        "warning": (
            "🔴 {model} chỉ nhận được {context} token: tài liệu dài sẽ bị cắt "
            "còn {percent} %. Hãy thêm một người tham gia nhẹ hơn hoặc dùng mô "
            "hình có ngữ cảnh lớn hơn."
        ),
        "minimum": (
            "RAM tối thiểu cho phòng này: <b>{ram}</b> (mô hình {weights} + bộ "
            "nhớ ngữ cảnh). Có sẵn: {available}."
        ),
        "minimum_short": (
            "⚠️ Phòng này cần <b>{needed}</b> RAM nhưng chỉ có {available} khả "
            "dụng."
        ),
        "blocked_weights": (
            "Các mô hình cục bộ của phòng này chiếm {size} RAM mà chỉ có {available} "
            "khả dụng. Không vừa: bỏ bớt một người tham gia hoặc dùng mô hình "
            "nhỏ hơn."),
        "blocked_context": (
            "Các mô hình cục bộ của phòng này cần {size} RAM (mô hình và bộ nhớ ngữ "
            "cảnh) mà chỉ có {available} khả dụng. Không vừa: bỏ bớt một người tham "
            "gia hoặc dùng mô hình nhỏ hơn."),
    },
    "zh": {
        "title": "每位参与者可用的上下文:",
        "warning": (
            "🔴 {model} 只能得到 {context} 个 token：长文档会被截取到 "
            "{percent} %。请添加一个更轻量的参与者，或使用上下文更大的模型。"
        ),
        "minimum": (
            "本房间所需最小内存：<b>{ram}</b>（模型 {weights} + 上下文内存）。"
            "可用：{available}。"
        ),
        "minimum_short": (
            "⚠️ 本房间需要 <b>{needed}</b> 内存，但只有 {available} 可用。"
        ),
        "blocked_weights": (
            "本房间的本地模型占用 {size} RAM，而只有 {available} 可用。无法容纳："
            "请移除一位参与者，或使用更小的模型。"),
        "blocked_context": (
            "本房间的本地模型需要 {size} RAM（模型加上下文内存），而只有 {available} "
            "可用。无法容纳：请移除一位参与者，或使用更小的模型。"),
    },
}


def main() -> int:
    # Las claves internas del diccionario se traducen a las claves reales
    # que usa la app (expert_room.<nombre>).
    MAPA = {
        "title": "context_report_title",
        "warning": "context_report_warning",
        "minimum": "minimum_ram",
        "minimum_short": "minimum_ram_short",
        "blocked_weights": "blocked_ram_weights",
        "blocked_context": "blocked_ram_context",
    }

    cambios = 0
    for codigo, textos in sorted(T.items()):
        ruta = os.path.join(LANG, f"{codigo}.json")
        if not os.path.exists(ruta):
            print(f"  ⚠️  Falta {codigo}.json")
            continue

        with open(ruta, encoding="utf-8") as f:
            datos = json.load(f, object_pairs_hook=collections.OrderedDict)

        sala = datos.setdefault("expert_room", collections.OrderedDict())
        cambios_hay = False
        for interna, texto in textos.items():
            clave = MAPA[interna]
            if sala.get(clave) != texto:
                sala[clave] = texto
                cambios_hay = True
        if not cambios_hay:
            continue

        with open(ruta, "w", encoding="utf-8") as f:
            json.dump(datos, f, ensure_ascii=False, indent=2)
            f.write("\n")
        cambios += 1
        print(f"  ✅ {codigo}.json")

    print(f"\n  {cambios} idiomas actualizados")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

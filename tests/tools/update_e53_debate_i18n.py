#!/usr/bin/env python3
"""
Anade las claves del modo DEBATE y del HUECO RESERVADO a los 22 idiomas.

Por que (E53, fases 1 y 2):

  - Fase 1 (orden fijo): cada participante de la sala ocupa su sitio y
    mientras espera se ve un marcador ("gemma4 esta pensando...").
  - Fase 2 (modo debate): cada participante ve las respuestas de los
    anteriores. En las salas SOLO NUBE va activo por defecto (el contexto
    lo da el proveedor: 100 000-1 000 000 tokens); en las salas con
    modelos LOCALES es un conmutador, porque ahi el contexto lo acota la
    RAM y la CPU.

Claves:
  - chat.participant_thinking: el texto del hueco reservado.
  - chat.debate_mode_label / _short: la etiqueta del conmutador.
  - chat.debate_mode_hint: la explicacion de cuando conviene activarlo.
  - chat.debate_mode_on / _off: los estados.
  - chat.debate_context_warning: el aviso cuando el debate va a吃掉 el
    contexto en una sala con modelos locales.

Uso: python3 tests/tools/update_e53_debate_i18n.py
"""
import collections
import json
import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
LANG = os.path.join(ROOT, "lang")

T = {
    "es": {
        "participant_thinking": "{model} está pensando…",
        "debate_mode_label": "Ronda de debate",
        "debate_mode_short": "Debate",
        "debate_mode_hint": "Cada participante ve las respuestas de los anteriores y puede corregir o mejorar lo que dijeron. En las salas solo en la nube viene activado por defecto: el contexto lo da el proveedor. En las salas con modelos locales se puede activar, pero cada respuesta ajena ocupa contexto.",
        "debate_mode_on": "Cada participante ve las respuestas anteriores",
        "debate_mode_off": "Cada participante responde por su cuenta",
        "debate_context_warning": "Con {count} participantes, el último recibirá unas {tokens} tokens de respuestas ajenas. Con modelos locales el contexto es limited por la RAM: si la respuesta se corta, prueba con menos participantes.",
    },
    "en": {
        "participant_thinking": "{model} is thinking…",
        "debate_mode_label": "Debate round",
        "debate_mode_short": "Debate",
        "debate_mode_hint": "Each participant sees the previous answers and can correct or improve them. In cloud-only rooms it is on by default: the provider sets the context size. In rooms with local models you can turn it on, but every other answer takes up context.",
        "debate_mode_on": "Each participant sees the previous answers",
        "debate_mode_off": "Each participant answers on its own",
        "debate_context_warning": "With {count} participants, the last one receives about {tokens} tokens of other answers. With local models the context is limited by RAM: if the answer gets cut, try with fewer participants.",
    },
    "ar": {
        "participant_thinking": "{model} يفكر…",
        "debate_mode_label": "جولة نقاش",
        "debate_mode_short": "نقاش",
        "debate_mode_hint": "يرى كل مشارك إجابات من سبقوه ويمكنه تصحيحها أو تحسينها. في الغرف السحابية فقط يكون مفعّلًا افتراضيًا: المزوّد يحدّد حجم السياق. En las salas con modelos locales se puede activar, pero cada respuesta ajena ocupa contexto.",
        "debate_mode_on": "كل مشارك يرى الإجابات السابقة",
        "debate_mode_off": "كل مشارك يجيب بمفرده",
        "debate_context_warning": "مع {count} مشاركين، سيتلقى الأخير نحو {tokens} رمزًا من إجابات الآخرين. مع النماذج المحلية يحدّده حجم الذاكرة: إذا قُطعت الإجابة، جرّب بأقل مشاركين.",
    },
    "ay": {
        "participant_thinking": "{model} yachayta yuyaytañkama…",
        "debate_mode_label": "Ronda de debate",
        "debate_mode_short": "Debate",
        "debate_mode_hint": "Sapaq qillqaq sapa参与者 vee las respuestas de los anteriores y puede corregirlas o mejorarlas. En las salas solo en la nube viene activado por defecto: el proveedor pone el tamaño del contexto. En las salas con modelos locales se puede activar, pero cada respuesta ajena ocupa contexto.",
        "debate_mode_on": "Sapaq participante vee las respuestas anteriores",
        "debate_mode_off": "Sapaq participante responde por su cuenta",
        "debate_context_warning": "Con {count} participantes, el último recibirá unas {tokens} tokens de respuestas ajenas. Con modelos locales el contexto está limitado por la RAM: si la respuesta se corta, prueba con menos participantes.",
    },
    "bn": {
        "participant_thinking": "{model} ভাবছে…",
        "debate_mode_label": "বিতর্ক রাউন্ড",
        "debate_mode_short": "বিতর্ক",
        "debate_mode_hint": "প্রতিটি অংশগ্রহণকারী আগের উত্তর দেখেন এবং সেগুলো শুধরতে বা উন্নত করতে পারেন। শুধু ক্লাউড ঘরগুলোতে এটি ডিফল্টভাবে চালু: প্রদানকারীই প্রসঙ্গের আকার ঠিক করে। স্থানীয় মডেলের ঘরগুলোতে এটি চালু করা যায়, তবে অন্যের উত্তর প্রতিটিই প্রসঙ্গ নেয়।",
        "debate_mode_on": "প্রতিটি অংশগ্রহণকারী আগের উত্তর দেখেন",
        "debate_mode_off": "প্রতিটি অংশগ্রহণকারী নিজে উত্তর দেন",
        "debate_context_warning": "{count} জন অংশগ্রহণকারী থাকলে, শেষজন প্রায় {tokens} টোকেন অন্যের উত্তর পাবেন। স্থানীয় মডেলের ক্ষেত্রে প্রসঙ্গ RAM দ্বারা সীমিত: উত্তর কাটা গেলে কম অংশগ্রহণকারী দিয়ে চেষ্টা করুন।",
    },
    "de": {
        "participant_thinking": "{model} denkt nach…",
        "debate_mode_label": "Debattenrunde",
        "debate_mode_short": "Debatte",
        "debate_mode_hint": "Jeder Teilnehmer sieht die vorherigen Antworten und kann sie korrigieren oder verbessern. In reinen Cloud-Räumen ist das standardmäßig aktiv: der Anbieter legt die Kontextgröße fest. In Räumen mit lokalen Modellen kannst du es einschalten, aber jede fremde Antwort kostet Kontext.",
        "debate_mode_on": "Jeder Teilnehmer sieht die vorherigen Antworten",
        "debate_mode_off": "Jeder Teilnehmer antwortet für sich",
        "debate_context_warning": "Bei {count} Teilnehmern bekommt der letzte etwa {tokens} Tokens fremder Antworten. Bei lokalen Modellen begrenzt der RAM den Kontext: Wenn die Antwort abgeschnitten wird, versuche es mit weniger Teilnehmern.",
    },
    "fr": {
        "participant_thinking": "{model} réfléchit…",
        "debate_mode_label": "Tour de débat",
        "debate_mode_short": "Débat",
        "debate_mode_hint": "Chaque participant voit les réponses précédentes et peut les corriger ou les améliorer. Dans les salles uniquement cloud, c'est activé par défaut : le fournisseur définit la taille du contexte. Dans les salles avec des modèles locaux, tu peux l'activer, mais chaque réponse étrangère occupe du contexte.",
        "debate_mode_on": "Chaque participant voit les réponses précédentes",
        "debate_mode_off": "Chaque participant répond de son côté",
        "debate_context_warning": "Avec {count} participants, le dernier reçoit environ {tokens} tokens de réponses étrangères. Avec des modèles locaux, la RAM limite le contexte : si la réponse est coupée, essaie avec moins de participants.",
    },
    "hi": {
        "participant_thinking": "{model} सोच रहा है…",
        "debate_mode_label": "बहस का चक्कर",
        "debate_mode_short": "बहस",
        "debate_mode_hint": "हर प्रतिभागी पिछले उत्तर देखता है और उन्हें सुधार या ठीक कर सकता है। केवल क्लाउड कमरों में यह डिफ़ॉल्ट रूप से चालू है: संदर्भ का आकार प्रदाता तय करता है। स्थानीय मॉडल वाले कमरों में इसे चालू किया जा सकता है, पर हर दूसरे का उत्तर संदर्भ लेता है।",
        "debate_mode_on": "हर प्रतिभागी पिछले उत्तर देखता है",
        "debate_mode_off": "हर प्रतिभागी अपने आप उत्तर देता है",
        "debate_context_warning": "{count} प्रतिभागियों के साथ, अंतिम को लगभग {tokens} टोकन दूसरों के उत्तर मिलेंगे। स्थानीय मॉडल में संदर्भ RAM द्वारा सीमित है: उत्तर कटे तो कम प्रतिभागियों के साथ आज़माएँ।",
    },
    "id": {
        "participant_thinking": "{model} sedang berpikir…",
        "debate_mode_label": "Ronde debat",
        "debate_mode_short": "Debat",
        "debate_mode_hint": "Setiap peserta melihat jawaban sebelumnya dan dapat mengoreksi atau memperbaikinya. Di ruangan yang hanya cloud, ini aktif secara bawaan: penyedia menentukan ukuran konteks. Di ruangan dengan model lokal, bisa diaktifkan, tetapi setiap jawaban orang lain memakan konteks.",
        "debate_mode_on": "Setiap peserta melihat jawaban sebelumnya",
        "debate_mode_off": "Setiap peserta menjawab sendiri",
        "debate_context_warning": "Dengan {count} peserta, yang terakhir menerima sekitar {tokens} token jawaban orang lain. Dengan model lokal, konteks dibatasi RAM: kalau jawabannya terpotong, coba dengan lebih sedikit peserta.",
    },
    "ja": {
        "participant_thinking": "{model} が考えています…",
        "debate_mode_label": "討論ラウンド",
        "debate_mode_short": "討論",
        "debate_mode_hint": "各参加者は前の回答を見て、修正したり改良したりできます。クラウドのみのルームでは既定で有効です（コンテキストサイズは提供者が決めます）。ローカルモデルを使うルームでも有効にできますが、他の参加者の回答がコンテキストを消費します。",
        "debate_mode_on": "各参加者が前の回答を見る",
        "debate_mode_off": "各参加者が自分で回答する",
        "debate_context_warning": "{count} 人の参加では、最後の参加者が他の回答を約 {tokens} トークン受け取ります。ローカルモデルではコンテキストは RAM に制限されます。回答が切れたら、参加者を減らしてみてください。",
    },
    "ko": {
        "participant_thinking": "{model}이(가) 생각 중…",
        "debate_mode_label": "토론 라운드",
        "debate_mode_short": "토론",
        "debate_mode_hint": "각 참여자가 이전 답변을 보고 이를 수정하거나 개선할 수 있습니다. 클라우드 전용 방에서는 기본으로 켜져 있습니다(컨텍스트 크기는 제공자가 정합니다). 로컬 모델을 쓰는 방에서도 켤 수 있지만, 다른 참여자의 답변이 컨텍스트를 차지합니다.",
        "debate_mode_on": "각 참여자가 이전 답변을 본다",
        "debate_mode_off": "각 참여자가 따로 답한다",
        "debate_context_warning": "참여자가 {count}명이면 마지막 참여자는 다른 답변을 약 {tokens} 토큰 받습니다. 로컬 모델에서는 컨텍스트가 RAM에 제한됩니다. 답변이 잘리면 참여자를 줄여 보세요.",
    },
    "mr": {
        "participant_thinking": "{model} विचार करत आहे…",
        "debate_mode_label": "चर्चेची फेरी",
        "debate_mode_short": "चर्चा",
        "debate_mode_hint": "प्रत्येक सहभागी आधीची उत्तरे पाहतो आणि त्यांची दुरुस्ती किंवा सुधारणा करू शकतो. फक्त क्लाउड रुममध्ये हे डीफॉल्टने चालू असते: कंटेक्स्ट आकार पुरवठादार ठरवतो. स्थानीय मॉडेल असलेल्या रुममध्येही चालू करता येते, पण इतरांची उत्तरे कंटेक्स्ट घेतात.",
        "debate_mode_on": "प्रत्येक सहभागी आधीची उत्तरे पाहतो",
        "debate_mode_off": "प्रत्येक सहभागी स्वतःच्या हातून उत्तर देतो",
        "debate_context_warning": "{count} सहभागी असताना शेवटच्या सहभागाला इतरांच्या उत्तरांचे अंदाजे {tokens} टोकन मिळतील. स्थानीय मॉडेलमध्ये कंटेक्स्ट RAM ने मर्यादित आहे: उत्तर तुटले तर कमी सहभागी वापरून पहा.",
    },
    "pa": {
        "participant_thinking": "{model} ਸੋਚ ਰਿਹਾ ਹੈ…",
        "debate_mode_label": "ਬਹਿਸ ਰਾਊਂਡ",
        "debate_mode_short": "ਬਹਿਸ",
        "debate_mode_hint": "ਹਰ ਭਾਗੀਦਾਰ ਪਿਛਲੇ ਜਵਾਬ ਦੇਖਦਾ ਹੈ ਅਤੇ ਉਹਨੀਂ ਠੀਕ ਜਾਂ ਸੁਧਾਰ ਸਕਦਾ ਹੈ. ਸਿਰਫ਼ ਕਲਾਊਡ ਕਮਰਿਆਂ ਵਿੱਚ ਇਹ ਮੂਲ ਰੂਪ ਵਿੱਚ ਚਾਲੂ ਰਹਿੰਦਾ ਹੈ: ਸੰਦਰਭਾ ਦਾ ਸੰਦਰਭ ਦਾ ਆਕਾਰ ਤੈਅ ਕਰਦਾ ਹੈ. ਸਥਾਨਕ ਮਾਡਲਾਂ ਵਾਲੀਆਂ ਕਮਰਿਆਂ ਵਿੱਚ ਵੀ ਚਾਲੂ ਕਰਨਾ ਸਗਾ, ਪਰ ਹਰ ਹੋਰ ਦਾ ਜਵਾਬ ਸੰਦਰਭ ਲੈਂਦਾ ਹੈ.",
        "debate_mode_on": "ਹਰ ਭਾਗੀਦਾਰ ਪਿਛਲੇ ਜਵਾਬ ਦੇਖਦਾ ਹੈ",
        "debate_mode_off": "ਹਰ ਭਾਗੀਦਾਰ ਆਪਣੇ ਜਵਾਬ ਦਿੰਦਾ ਹੈ",
        "debate_context_warning": "{count} ਭਾਗੀਦਿਆਂ ਨਾਲ, ਆਖਰੀ ਭਾਗੀਦਾਰ ਨੂੰ ਹੋਰਾਂ ਦੇ ਜਵਾਬਾਂ ਦੇ ਲਗਭਗ {tokens} ਟੋਕਨ ਮਿਲਣਗੇ. ਸਥਾਨਕ ਮਾਡਲਾਂ ਵਿੱਚ ਸੰਦਰਭ RAM ਦੀ ਸੀਮਾ ਹੈ: ਜੇ ਜਵਾਬ ਕੱਟ ਜਾਵੇ ਤਾਂ ਘੱਟ ਭਾਗੀਦਿਆਂ ਨਾਲ ਅਜ਼ਮਾ ਕਰੋ.",
    },
    "pt": {
        "participant_thinking": "{model} está a pensar…",
        "debate_mode_label": "Ronda de debate",
        "debate_mode_short": "Debate",
        "debate_mode_hint": "Cada participante vê as respostas anteriores e pode corrigi-las ou melhorá-las. Nas salas só na nuvem vem ativado por omissão: o fornecedor define o tamanho do contexto. Nas salas com modelos locais pode ativá-lo, mas cada resposta alheia ocupa contexto.",
        "debate_mode_on": "Cada participante vê as respostas anteriores",
        "debate_mode_off": "Cada participante responde por si",
        "debate_context_warning": "Com {count} participantes, o último recebe cerca de {tokens} tokens de respostas alheias. Com modelos locais o contexto é limitado pela RAM: se a resposta for cortada, experimente com menos participantes.",
    },
    "qu": {
        "participant_thinking": "{model} yuyaychak…",
        "debate_mode_label": "Muyuray qillqa",
        "debate_mode_short": "Muyuray",
        "debate_mode_hint": "Sapaq参与者 rechaka las respuestas anteriores yachakta may ruwashka. Llapanan nunaq kllawta rumanak mikhuytañkama kikinchiyta, chaymanta mana imapas kaqllaytañkama kachkan. Llapanawan nunaq wasiypi llamk'achisqa qillqa, chaymanta mana imayapas mana kikinchiyta.",
        "debate_mode_on": "Sapaq participante rechaka las respuestas anteriores",
        "debate_mode_off": "Sapaq participante kikinchan",
        "debate_context_warning": "{count} participanteswan, ukhuypi ~{tokens} tokens llamk'achisqa willakuyta chaskin. Llapanan makiy modelowan, kikinchiykuyki RAMpi llapan; willakuy t'akchasqa chaymanta pisi participantemanta ruraychay.",
    },
    "ru": {
        "participant_thinking": "{model} думает…",
        "debate_mode_label": "Раунд дебатов",
        "debate_mode_short": "Дебаты",
        "debate_mode_hint": "Каждый участник видит предыдущие ответы и может их исправить или улучшить. В комнатах только с облачными моделями это включено по умолчанию: размер контекста задаёт провайдер. В комнатах с локальными моделями это можно включить, но каждый чужой ответ занимает контекст.",
        "debate_mode_on": "Каждый участник видит предыдущие ответы",
        "debate_mode_off": "Каждый участник отвечает сам по себе",
        "debate_context_warning": "При {count} участниках последний получит около {tokens} токенов чужих ответов. С локальными моделями контекст ограничен оперативной памятью: если ответ обрезается, попробуйте с меньшим числом участников.",
    },
    "ta": {
        "participant_thinking": "{model} சிந்திக்கிறது…",
        "debate_mode_label": "விவாத் சுற்று",
        "debate_mode_short": "விவாதம்",
        "debate_mode_hint": "ஒவ்வொரு பங்கேற்பாளரும் முந்தைய பதில்களைப் பார்த்து அவற்றைத் திருத்தவோ மேம்படுத்தவோ முடியும். கிளவ்ட் மட்டுமே உள்ள அறைகளில் இது இயல்பாக இயக்கப்படுகிறது: சூழல் அளவை வழங்குபவர் தீர்மானிக்கின்றனர். உள்ளூர் மாடல்கள் உள்ள அறைகளிலும் இயக்கலாம், ஆனால் மற்றவர்களின் பதில்கள் சூழலை நிறைக்கும்.",
        "debate_mode_on": "ஒவ்வொரு பங்கேற்பாளரும் முந்தைய பதில்களைப் பார்க்கின்றனர்",
        "debate_mode_off": "ஒவ்வொரு பங்கேற்பாளரும் சொல்லாமல் பதிலளிக்கின்றனர்",
        "debate_context_warning": "{count} பங்கேற்பாளர்கள் இருந்தால், கடைசியாளி மற்ற பதில்களைச் சுமார் {tokens} டோக்கன்கள் பெறும். உள்ளூர் மாடல்களில் சூழல் RAM ஆல் வரையறுக்கப்படுகிறது: பதில் வெட்டப்பட்டால் குறைந்த பங்கேற்பாளர்களை முயற்சிக்கவும்.",
    },
    "te": {
        "participant_thinking": "{model} ఆలోచిస్తోంది…",
        "debate_mode_label": "వర్గాయిత గోలం",
        "debate_mode_short": "వర్గాయితం",
        "debate_mode_hint": "ప్రతి పాల్గొనేవారు మునుపటి సమాధానాలను చూసి, వాటిని సరిచేయగానో మెరుగుపరచగానో వచ్చారు. క్లౌడ్ మాత్రమే ఉన్న గదులలో ఇది డిఫాల్ట్‌గా ఆన్‌ అవుతుంది: సందర్భ పరిమాణాన్ని ప్రదాతా నిర్ణయిస్తాడు. లోకల్ మోడల్‌ల గదులలో కూడా ఆన్ చేయవచ్చు, కానీ మరొకరి సమాధానం సందర్భాన్ని తీసుకుంటుంది.",
        "debate_mode_on": "ప్రతి పాల్గొనేవారు మునుపటి సమాధానాలను చూస్తారు",
        "debate_mode_off": "ప్రతి పాల్గొనేవారు తమంతటిదీ సమాధానమిస్తారు",
        "debate_context_warning": "{count} పాల్గొనేవార్లు ఉంటే, చివరి వారికి మిగిలిన వారి సమాధానాల నుండి సుమారు {tokens} టోకెన్లు వస్తాయి. లోకల్ మోడల్‌లలో సందర్భం RAM ద్వారా పరిమితమవుతుంది: సమాధానం కత్తిరిస్తే, తక్కువ పాల్గొనేవారితో ప్రయత్నించండి.",
    },
    "tr": {
        "participant_thinking": "{model} düşünüyor…",
        "debate_mode_label": "Tartışma turu",
        "debate_mode_short": "Tartışma",
        "debate_mode_hint": "Her katılımcı önceki yanıtları görür ve onları düzeltip iyileştirebilir. Yalnızca bulut içeren odalarda varsayılan olarak açıktır: bağlam boyutunu sağlayıcı belirler. Yerel model içeren odalarda da açılabilir, ancak her başka yanıt bağlam yer kaplar.",
        "debate_mode_on": "Her katılımcı önceki yanıtları görür",
        "debate_mode_off": "Her katılımcı kendi başına yanıtlar",
        "debate_context_warning": "{count} katılımcıyla, sonuncusu diğer yanıtlardan yaklaşık {tokens} jeton alır. Yerel modellerde bağlam RAM ile sınırlıdır: yanıt kesilirse daha az katılımcıyla deneyin.",
    },
    "ur": {
        "participant_thinking": "{model} سوچ رہا ہے…",
        "debate_mode_label": "بحث کا راؤنڈ",
        "debate_mode_short": "بحث",
        "debate_mode_hint": "ہر شریک پچھلے جوابات دیکھتا ہے اور انہیں درست یا بہتر کر سکتا ہے۔ صرف کلاؤڈ رومز میں یہ طے شدہ طور پر آن ہوتا ہے: کانٹیکسٹ کا حجم فراہم کنندہ طے کرتا ہے۔ مقامی ماڈلز والے رومز میں بھی آن کیا جا سکتا ہے، مگر ہر دوسرے کا جواب کانٹیکسٹ لیتا ہے۔",
        "debate_mode_on": "ہر شریک پچھلے جوابات دیکھتا ہے",
        "debate_mode_off": "ہر شریک اپنے ذریعے جواب دیتا ہے",
        "debate_context_warning": "{count} شرکاء کے ساتھ آخری شریک کو دوسروں کے جوابات کے تقریباً {tokens} ٹوکن ملیں گے۔ مقامی ماڈلز میں کانٹیکسٹ RAM کے ذریعے محدود ہے: اگر جواب کٹ جائے تو کم شرکاء کے ساتھ آزمائیں۔",
    },
    "vi": {
        "participant_thinking": "{model} đang suy nghĩ…",
        "debate_mode_label": "Vòng tranh luận",
        "debate_mode_short": "Tranh luận",
        "debate_mode_hint": "Mỗi người tham gia nhìn thấy các câu trả lời trước đó và có thể sửa hoặc cải thiện chúng. Trong phòng chỉ dùng cloud, tính năng này bật sẵn: nhà cung cấp quyết định kích thước ngữ cảnh. Trong phòng có mô hình cục bộ, bạn vẫn có thể bật, nhưng mỗi câu trả lời của người khác đều chiếm ngữ cảnh.",
        "debate_mode_on": "Mỗi người tham gia nhìn thấy các câu trả lời trước đó",
        "debate_mode_off": "Mỗi người tham gia tự trả lời riêng",
        "debate_context_warning": "Với {count} người tham gia, người cuối sẽ nhận khoảng {tokens} token từ các câu trả lời của người khác. Với mô hình cục bộ, ngữ cảnh bị giới hạn bởi RAM: nếu câu trả lời bị cắt, hãy thử với ít người hơn.",
    },
    "zh": {
        "participant_thinking": "{model} 正在思考…",
        "debate_mode_label": "辩论轮次",
        "debate_mode_short": "辩论",
        "debate_mode_hint": "每位参与者都能看到前面的回答，可以纠正或改进它们。在纯云端的会议室中默认开启：上下文长度由服务商决定。在使用本地模型的会议室中也可以开启，但其他参与者的回答会占用上下文。",
        "debate_mode_on": "每位参与者都能看到前面的回答",
        "debate_mode_off": "每位参与者各自作答",
        "debate_context_warning": "有 {count} 位参与者时，最后一位会收到约 {tokens} 个 token 的他人回答。使用本地模型时，上下文受内存限制：如果回答被截断，请减少参与者数量。",
    },
}


def main():
    cambios = 0
    for nombre in sorted(os.listdir(LANG)):
        if not nombre.endswith(".json") or nombre == "index.json":
            continue
        codigo = nombre[:2]
        if codigo not in T:
            print(f"  ⚠️  {nombre}: sin traduccion, se salta")
            continue
        ruta = os.path.join(LANG, nombre)
        with open(ruta, encoding="utf-8") as f:
            datos = json.load(f, object_pairs_hook=collections.OrderedDict)

        chat = datos.setdefault("chat", collections.OrderedDict())
        cambio = False
        for clave, valor in T[codigo].items():
            if chat.get(clave) != valor:
                chat[clave] = valor
                cambio = True

        with open(ruta, "w", encoding="utf-8") as f:
            json.dump(datos, f, ensure_ascii=False, indent=2)
            f.write("\n")
        if cambio:
            cambios += 1
        print(f"  ✅ {nombre}: {'actualizado' if cambio else 'sin cambios'}")
    print(f"\n  {cambios} ficheros actualizados.")


if __name__ == "__main__":
    main()

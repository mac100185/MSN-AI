#!/usr/bin/env python3
"""
Anade las claves del system prompt por sala de expertos (E24) a los 22
idiomas:

  expert_room.system_prompt
  expert_room.system_prompt_placeholder
  expert_room.system_prompt_description
  expert_room.use_general_prompt
  context_menu.edit_prompt
  edit_room_prompt.title
  edit_room_prompt.label
  edit_room_prompt.description
  edit_room_prompt.saved
  chat_header.system_prompt

Hasta ahora el system prompt de las salas era uno solo, central, en Ajustes.
Ahora cada sala puede tener el suyo (una habla de un tema y otra de otro), y
ese prompt travels con la sala al exportarla, importarla, imprimirla o
guardarla en .txt.
"""
import collections
import json
import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))

T = {
    "es": {
        "label": "System prompt de la sala:",
        "placeholder": "Instrucciones para los participantes de esta sala...",
        "desc": (
            "Instrucciones que se envían a cada modelo de esta sala. Si lo dejas vacío "
            "se usa el prompt general de Ajustes. Variables: {{MODEL_NAME}} (nombre del "
            "participante) y {{PARTICIPANT_LIST}} (participantes)."
        ),
        "use_general": "Usar el prompt general",
        "menu": "Editar el system prompt de la sala",
        "edit_title": "Editar el system prompt de la sala",
        "edit_label": "Instrucciones para los participantes de esta sala:",
        "edit_desc": (
            "Si lo dejas vacío, la sala usará el prompt general de Ajustes. Variables: "
            "{{MODEL_NAME}} (nombre del participante) y {{PARTICIPANT_LIST}} "
            "(participantes)."
        ),
        "saved": "System prompt de la sala actualizado",
        "header": "System prompt de la sala",
    },
    "en": {
        "label": "Room system prompt:",
        "placeholder": "Instructions for this room's participants...",
        "desc": (
            "Instructions sent to every model in this room. Leave it empty to use the "
            "general prompt from Settings. Variables: {{MODEL_NAME}} (participant name) "
            "and {{PARTICIPANT_LIST}} (participants)."
        ),
        "use_general": "Use the general prompt",
        "menu": "Edit the room system prompt",
        "edit_title": "Edit the room system prompt",
        "edit_label": "Instructions for this room's participants:",
        "edit_desc": (
            "Leave it empty and the room will use the general prompt from Settings. "
            "Variables: {{MODEL_NAME}} (participant name) and {{PARTICIPANT_LIST}} "
            "(participants)."
        ),
        "saved": "Room system prompt updated",
        "header": "Room system prompt",
    },
    "ar": {
        "label": "موجّه النظام للغرفة:",
        "placeholder": "تعليمات لمشاركي هذه الغرفة...",
        "desc": (
            "تعليمات تُرسل إلى كل نموذج في هذه الغرفة. اتركه فارغًا لاستخدام موجّه "
            "الإعدادات العام. المتغيرات: {{MODEL_NAME}} (اسم المشارك) و "
            "{{PARTICIPANT_LIST}} (المشاركون)."
        ),
        "use_general": "استخدام الموجّه العام",
        "menu": "تعديل موجّه النظام الخاص بالغرفة",
        "edit_title": "تعديل موجّه النظام الخاص بالغرفة",
        "edit_label": "تعليمات لمشاركي هذه الغرفة:",
        "edit_desc": (
            "اتركه فارغًا وستستخدم الغرفة موجّه الإعدادات العام. المتغيرات: "
            "{{MODEL_NAME}} (اسم المشارك) و {{PARTICIPANT_LIST}} (المشاركون)."
        ),
        "saved": "تم تحديث موجّه النظام الخاص بالغرفة",
        "header": "موجّه النظام الخاص بالغرفة",
    },
    "ay": {
        "label": "System prompt de la sala:",
        "placeholder": "Instrucciones para los participantes de esta sala...",
        "desc": (
            "Instrucciones que se envían a cada modelo de esta sala. Si lo dejas vacío "
            "se usa el prompt general de Ajustes. Variables: {{MODEL_NAME}} (nombre del "
            "participante) y {{PARTICIPANT_LIST}} (participantes)."
        ),
        "use_general": "Usa el prompt general",
        "menu": "Editar el system prompt de la sala",
        "edit_title": "Editar el system prompt de la sala",
        "edit_label": "Instrucciones para los participantes de esta sala:",
        "edit_desc": (
            "Si lo dejas vacío, la sala usará el prompt general de Ajustes. Variables: "
            "{{MODEL_NAME}} (nombre del participante) y {{PARTICIPANT_LIST}} "
            "(participantes)."
        ),
        "saved": "System prompt de la sala actualizado",
        "header": "System prompt de la sala",
    },
    "bn": {
        "label": "রুমের সিস্টেম প্রম্পট:",
        "placeholder": "এই রুমের অংশগ্রহণকারীদের জন্য নির্দেশনা...",
        "desc": (
            "এই রুমের প্রতিটি মডেলে পাঠানো নির্দেশনা। খালি রাখলে সেটিংসের সাধারণ প্রম্পট "
            "ব্যবহার হবে। ভেরিয়েবল: {{MODEL_NAME}} (অংশগ্রহণকারীর নাম) এবং "
            "{{PARTICIPANT_LIST}} (অংশগ্রহণকারীরা)।"
        ),
        "use_general": "সাধারণ প্রম্পট ব্যবহার করুন",
        "menu": "রুমের সিস্টেম প্রম্পট সম্পাদনা করুন",
        "edit_title": "রুমের সিস্টেম প্রম্পট সম্পাদনা করুন",
        "edit_label": "এই রুমের অংশগ্রহণকারীদের জন্য নির্দেশনা:",
        "edit_desc": (
            "খালি রাখলে রুমটি সেটিংসের সাধারণ প্রম্পট ব্যবহার করবে। ভেরিয়েবল: "
            "{{MODEL_NAME}} (অংশগ্রহণকারীর নাম) এবং {{PARTICIPANT_LIST}} "
            "(অংশগ্রহণকারীরা)।"
        ),
        "saved": "রুমের সিস্টেম প্রম্পট হালনাগাদ হয়েছে",
        "header": "রুমের সিস্টেম প্রম্পট",
    },
    "de": {
        "label": "System-Prompt des Raums:",
        "placeholder": "Anweisungen für die Teilnehmer dieses Raums...",
        "desc": (
            "Anweisungen, die an jedes Modell in diesem Raum gesendet werden. Leer "
            "lassen, um den allgemeinen Prompt aus den Einstellungen zu verwenden. "
            "Variablen: {{MODEL_NAME}} (Name des Teilnehmers) und {{PARTICIPANT_LIST}} "
            "(Teilnehmer)."
        ),
        "use_general": "Allgemeinen Prompt verwenden",
        "menu": "System-Prompt des Raums bearbeiten",
        "edit_title": "System-Prompt des Raums bearbeiten",
        "edit_label": "Anweisungen für die Teilnehmer dieses Raums:",
        "edit_desc": (
            "Leer lassen und der Raum verwendet den allgemeinen Prompt aus den "
            "Einstellungen. Variablen: {{MODEL_NAME}} (Name des Teilnehmers) und "
            "{{PARTICIPANT_LIST}} (Teilnehmer)."
        ),
        "saved": "System-Prompt des Raums aktualisiert",
        "header": "System-Prompt des Raums",
    },
    "fr": {
        "label": "Prompt système de la salle :",
        "placeholder": "Instructions pour les participants de cette salle...",
        "desc": (
            "Instructions envoyées à chaque modèle de cette salle. Laissez vide pour "
            "utiliser le prompt général des Paramètres. Variables : {{MODEL_NAME}} (nom "
            "du participant) et {{PARTICIPANT_LIST}} (participants)."
        ),
        "use_general": "Utiliser le prompt général",
        "menu": "Modifier le prompt système de la salle",
        "edit_title": "Modifier le prompt système de la salle",
        "edit_label": "Instructions pour les participants de cette salle :",
        "edit_desc": (
            "Laissez vide et la salle utilisera le prompt général des Paramètres. "
            "Variables : {{MODEL_NAME}} (nom du participant) et {{PARTICIPANT_LIST}} "
            "(participants)."
        ),
        "saved": "Prompt système de la salle mis à jour",
        "header": "Prompt système de la salle",
    },
    "hi": {
        "label": "रूम का सिस्टम प्रॉम्प्ट:",
        "placeholder": "इस रूम के प्रतिभागियों के लिए निर्देश...",
        "desc": (
            "इस रूम के हर मॉडल को भेजे जाने वाले निर्देश। इसे खाली छोड़ें तो सेटिंग्स का "
            "सामान्य प्रॉम्प्ट उपयोग होगा। चर: {{MODEL_NAME}} (प्रतिभागी का नाम) और "
            "{{PARTICIPANT_LIST}} (प्रतिभागी)।"
        ),
        "use_general": "सामान्य प्रॉम्प्ट उपयोग करें",
        "menu": "रूम का सिस्टम प्रॉम्प्ट संपादित करें",
        "edit_title": "रूम का सिस्टम प्रॉम्प्ट संपादित करें",
        "edit_label": "इस रूम के प्रतिभागियों के लिए निर्देश:",
        "edit_desc": (
            "इसे खाली छोड़ें तो रूम सेटिंग्स का सामान्य प्रॉम्प्ट उपयोग करेगा। चर: "
            "{{MODEL_NAME}} (प्रतिभागी का नाम) और {{PARTICIPANT_LIST}} (प्रतिभागी)।"
        ),
        "saved": "रूम का सिस्टम प्रॉम्प्ट अपडेट हो गया",
        "header": "रूम का सिस्टम प्रॉम्प्ट",
    },
    "id": {
        "label": "Prompt sistem ruangan:",
        "placeholder": "Instruksi untuk peserta ruangan ini...",
        "desc": (
            "Instruksi yang dikirim ke setiap model di ruangan ini. Biarkan kosong "
            "untuk memakai prompt umum dari Pengaturan. Variabel: {{MODEL_NAME}} (nama "
            "peserta) dan {{PARTICIPANT_LIST}} (peserta)."
        ),
        "use_general": "Gunakan prompt umum",
        "menu": "Ubah prompt sistem ruangan",
        "edit_title": "Ubah prompt sistem ruangan",
        "edit_label": "Instruksi untuk peserta ruangan ini:",
        "edit_desc": (
            "Biarkan kosong dan ruangan akan memakai prompt umum dari Pengaturan. "
            "Variabel: {{MODEL_NAME}} (nama peserta) dan {{PARTICIPANT_LIST}} (peserta)."
        ),
        "saved": "Prompt sistem ruangan diperbarui",
        "header": "Prompt sistem ruangan",
    },
    "ja": {
        "label": "ルームのシステムプロンプト：",
        "placeholder": "このルームの参加者への指示...",
        "desc": (
            "このルームのすべてのモデルに送信される指示です。空欄にすると設定の一般的な"
            "プロンプトが使われます。変数：{{MODEL_NAME}}（参加者名）、"
            "{{PARTICIPANT_LIST}}（参加者一覧）。"
        ),
        "use_general": "一般的なプロンプトを使う",
        "menu": "ルームのシステムプロンプトを編集",
        "edit_title": "ルームのシステムプロンプトを編集",
        "edit_label": "このルームの参加者への指示：",
        "edit_desc": (
            "空欄にすると、設定の一般的なプロンプトが使われます。変数：{{MODEL_NAME}}"
            "（参加者名）、{{PARTICIPANT_LIST}}（参加者一覧）。"
        ),
        "saved": "ルームのシステムプロンプトを更新しました",
        "header": "ルームのシステムプロンプト",
    },
    "ko": {
        "label": "룸 시스템 프롬프트:",
        "placeholder": "이 방의 참가자에게 보낼 지시...",
        "desc": (
            "이 방의 모든 모델에게 전송되는 지시입니다. 비워 두면 설정의 일반 프롬프트를 "
            "사용합니다. 변수: {{MODEL_NAME}}(참가자 이름), {{PARTICIPANT_LIST}}(참가자 목록)."
        ),
        "use_general": "일반 프롬프트 사용",
        "menu": "룸 시스템 프롬프트 편집",
        "edit_title": "룸 시스템 프롬프트 편집",
        "edit_label": "이 방의 참가자에게 보낼 지시:",
        "edit_desc": (
            "비워 두면 룸은 설정의 일반 프롬프트를 사용합니다. 변수: {{MODEL_NAME}}"
            "(참가자 이름), {{PARTICIPANT_LIST}}(참가자 목록)."
        ),
        "saved": "룸 시스템 프롬프트가 업데이트되었습니다",
        "header": "룸 시스템 프롬프트",
    },
    "mr": {
        "label": "रुमचा सिस्टम प्रॉम्प्ट:",
        "placeholder": "या रुमच्या सहभाग्यांसाठी सूचना...",
        "desc": (
            "या रुममधील प्रत्येक मॉडेलला पाठवले जाणारे सूचना. हे रिकामे ठेवल्यास सेटिंग्जमधील "
            "सामान्य प्रॉम्प्ट वापरला जाईल. चर: {{MODEL_NAME}} (सहभाग्याचे नाव) आणि "
            "{{PARTICIPANT_LIST}} (सहभागी)."
        ),
        "use_general": "सामान्य प्रॉम्प्ट वापरा",
        "menu": "रुमचा सिस्टम प्रॉम्प्ट संपादित करा",
        "edit_title": "रुमचा सिस्टम प्रॉम्प्ट संपादित करा",
        "edit_label": "या रुमच्या सहभाग्यांसाठी सूचना:",
        "edit_desc": (
            "हे रिकामे ठेवल्यास रुम सेटिंग्जमधील सामान्य प्रॉम्प्ट वापरेल. चर: "
            "{{MODEL_NAME}} (सहभाग्याचे नाव) आणि {{PARTICIPANT_LIST}} (सहभागी)."
        ),
        "saved": "रुमचा सिस्टम प्रॉम्प्ट अद्ययावत झाला",
        "header": "रुमचा सिस्टम प्रॉम्प्ट",
    },
    "pa": {
        "label": "ਸਿਸਟਮ ਪ੍ਰੋਂਪਟ ਆਫ਼ ਕੋਰ:",
        "placeholder": "ਇਸ ਕੋਰ ਦੇ ਭਾਗੀਦਾਰਾਂ ਲਈ ਹਦਾਇਤਾਂ...",
        "desc": (
            "ਇਸ ਕੋਰ ਦੇ ਹਰ ਮਾਡਲ ਨੂੰ ਭੇਜੀਆਂ ਜਾਣ ਵਾਲੀਆਂ ਹਦਾਇਤਾਂ। ਇਹ ਖਾਲੀ ਛੱਡ੍ਡੇ ਤਾਂ "
            "ਸੈਟਿੰਗਾਂ ਦਾ ਆਮ ਪ੍ਰੋਂਪਟ ਵਰਤਿਆ ਜਾਵੇਗਾ। ਵੇਰੀਏਬਲ: {{MODEL_NAME}} (ਭਾਗੀਦਾਰ ਦਾ "
            "ਨਾਮ) ਅਤੇ {{PARTICIPANT_LIST}} (ਭਾਗੀਦਾਰ)।"
        ),
        "use_general": "ਆਮ ਪ੍ਰੋਂਪਟ ਵਰਤੋ",
        "menu": "ਕੋਰ ਦਾ ਸਿਸਟਮ ਪ੍ਰੋਂਪਟ ਸੋਧੋ",
        "edit_title": "ਕੋਰ ਦਾ ਸਿਸਟਮ ਪ੍ਰੋਂਪਟ ਸੋਧੋ",
        "edit_label": "ਇਸ ਕੋਰ ਦੇ ਭਾਗੀਦਾਰਾਂ ਲਈ ਹਦਾਇਤਾਂ:",
        "edit_desc": (
            "ਇਹ ਖਾਲੀ ਛੱਡ੍ਡੇ ਤਾਂ ਕੋਰ ਸੈਟਿੰਗਾਂ ਦਾ ਆਮ ਪ੍ਰੋਂਪਟ ਵਰਤੇਗਾ। ਵੇਰੀਏਬਲ: {{MODEL_NAME}} "
            "(ਭਾਗੀਦਾਰ ਦਾ ਨਾਮ) ਅਤੇ {{PARTICIPANT_LIST}} (ਭਾਗੀਦਾਰ)।"
        ),
        "saved": "ਕੋਰ ਦਾ ਸਿਸਟਮ ਪ੍ਰੋਂਪਟ ਅੱਪਡੇਟ ਹੋਇਆ",
        "header": "ਕੋਰ ਦਾ ਸਿਸਟਮ ਪ੍ਰੋਂਪਟ",
    },
    "pt": {
        "label": "Prompt de sistema da sala:",
        "placeholder": "Instruções para os participantes desta sala...",
        "desc": (
            "Instruções enviadas a cada modelo desta sala. Deixe vazio para usar o prompt "
            "geral das Definições. Variáveis: {{MODEL_NAME}} (nome do participante) e "
            "{{PARTICIPANT_LIST}} (participantes)."
        ),
        "use_general": "Usar o prompt geral",
        "menu": "Editar o prompt de sistema da sala",
        "edit_title": "Editar o prompt de sistema da sala",
        "edit_label": "Instruções para os participantes desta sala:",
        "edit_desc": (
            "Deixe vazio e a sala usará o prompt geral das Definições. Variáveis: "
            "{{MODEL_NAME}} (nome do participante) e {{PARTICIPANT_LIST}} (participantes)."
        ),
        "saved": "Prompt de sistema da sala atualizado",
        "header": "Prompt de sistema da sala",
    },
    "qu": {
        "label": "Kaymanta prompt de sistema:",
        "placeholder": "Kamachiykunapa uyariyninpa... hinaspa",
        "desc": (
            "Kaymanta yachaymanta apamusqa willaykuna. Ch'ullasqa churanchataqa "
            "Ajustespi kikinray promptnata apanki. Chinkuna: {{MODEL_NAME}} "
            "(ruwakunapa sutin) chhay {{PARTICIPANT_LIST}} (ruwakuna)."
        ),
        "use_general": "Kikinray promptta apanki",
        "menu": "Kaymanta prompt de sistemata llamk'ay",
        "edit_title": "Kaymanta prompt de sistemata llamk'ay",
        "edit_label": "Kaymanta ruwakunapa uyariyninpa:",
        "edit_desc": (
            "Ch'ullasqa churanki, kaymanta Ajustespi kikinray promptta apanki. Chinkuna: "
            "{{MODEL_NAME}} (ruwakunapa sutin) chhay {{PARTICIPANT_LIST}} (ruwakuna)."
        ),
        "saved": "Kaymanta prompt de sistemata更新",
        "header": "Kaymanta prompt de sistema",
    },
    "ru": {
        "label": "Системный промпт комнаты:",
        "placeholder": "Инструкции для участников этой комнаты...",
        "desc": (
            "Инструкции, отправляемые каждой модели в этой комнате. Оставьте поле пустым, "
            "чтобы использовать общий промпт из настроек. Переменные: {{MODEL_NAME}} "
            "(имя участника) и {{PARTICIPANT_LIST}} (участники)."
        ),
        "use_general": "Использовать общий промпт",
        "menu": "Изменить системный промпт комнаты",
        "edit_title": "Изменить системный промпт комнаты",
        "edit_label": "Инструкции для участников этой комнаты:",
        "edit_desc": (
            "Оставьте поле пустым, и комната будет использовать общий промпт из настроек. "
            "Переменные: {{MODEL_NAME}} (имя участника) и {{PARTICIPANT_LIST}} (участники)."
        ),
        "saved": "Системный промпт комнаты обновлён",
        "header": "Системный промпт комнаты",
    },
    "ta": {
        "label": "அறையின் system prompt:",
        "placeholder": "இந்த அறையின் பங்கேற்பாளர்களுக்கான வழிகாட்டுதல்...",
        "desc": (
            "இந்த அறையில் உள்ள ஒவ்வொரு மாதிரிக்கும் அனுப்பப்படும் வழிகாட்டுதல். இதைக் "
            "வெறுமையாக விட்டால், அமைப்புகளின் பொதுப் prompt பயன்படும். மாற்றுகள்: "
            "{{MODEL_NAME}} (பங்கேற்பாளரின் பெயர்) மற்றும் {{PARTICIPANT_LIST}} "
            "(பங்கேற்பாளர்கள்)."
        ),
        "use_general": "பொதுப் prompt ஐப் பயன்படுத்து",
        "menu": "அறையின் system prompt ஐத் திருத்து",
        "edit_title": "அறையின் system prompt ஐத் திருத்து",
        "edit_label": "இந்த அறையின் பங்கேற்பாளர்களுக்கான வழிகாட்டுதல்:",
        "edit_desc": (
            "இதைக் வெறுமையாக விட்டால், அறை அமைப்புகளின் பொதுப் prompt ஐப் பயன்படுத்தும். "
            "மாற்றுகள்: {{MODEL_NAME}} (பங்கேற்பாளரின் பெயர்) மற்றும் "
            "{{PARTICIPANT_LIST}} (பங்கேற்பாளர்கள்)."
        ),
        "saved": "அறையின் system prompt புதுப்பிக்கப்பட்டது",
        "header": "அறையின் system prompt",
    },
    "te": {
        "label": "గది system prompt:",
        "placeholder": "ఈ గది పాల్గొనేవారికి సూచనలు...",
        "desc": (
            "ఈ గదిలోని ప్రతి మోడల్‌కు పంపబడే సూచనలు. దీన్ని ఖాళీగా ఉంచితే సెట్టింగ్‌లలోని "
            "సాధారణ prompt ఉపయోగిస్తారు. వేరియబులు: {{MODEL_NAME}} (పాల్గొనేవారి పేరు) మరియు "
            "{{PARTICIPANT_LIST}} (పాల్గొనేవారు)."
        ),
        "use_general": "సాధారణ prompt ఉపయోగించు",
        "menu": "గది system prompt సవరించు",
        "edit_title": "గది system prompt సవరించు",
        "edit_label": "ఈ గది పాల్గొనేవారికి సూచనలు:",
        "edit_desc": (
            "దీన్ని ఖాళీగా ఉంచితే గది సెట్టింగ్‌లలోని సాధారణ prompt ను ఉపయోగిస్తుంది. "
            "వేరియబులు: {{MODEL_NAME}} (పాల్గొనేవారి పేరు) మరియు {{PARTICIPANT_LIST}} "
            "(పాల్గొనేవారు)."
        ),
        "saved": "గది system prompt నవీకరించబడింది",
        "header": "గది system prompt",
    },
    "tr": {
        "label": "Odanın sistem istemi:",
        "placeholder": "Bu odadaki katılımcılara yönerge...",
        "desc": (
            "Bu odadaki her modele gönderilen yönergeler. Boş bırakırsanız Ayarlar'daki "
            "genel istem kullanılır. Değişkenler: {{MODEL_NAME}} (katılımcı adı) ve "
            "{{PARTICIPANT_LIST}} (katılımcılar)."
        ),
        "use_general": "Genel istemi kullan",
        "menu": "Odanın sistem istemini düzenle",
        "edit_title": "Odanın sistem istemini düzenle",
        "edit_label": "Bu odadaki katılımcılara yönerge:",
        "edit_desc": (
            "Boş bırakırsanız oda Ayarlar'daki genel istemi kullanır. Değişkenler: "
            "{{MODEL_NAME}} (katılımcı adı) ve {{PARTICIPANT_LIST}} (katılımcılar)."
        ),
        "saved": "Odanın sistem istemi güncellendi",
        "header": "Odanın sistem istemi",
    },
    "ur": {
        "label": "کمرے کا سسٹم پرامپٹ:",
        "placeholder": "اس کمرے کے شرکاء کے لیے ہدایات...",
        "desc": (
            "اس کمرے کے ہر ماڈل کو بھیجی جانے والی ہدایات۔ اسے خالی چھوڑیں تو سیٹنگز "
            "کا عمومی پرامپٹ استعمال ہوگا۔ متغیرات: {{MODEL_NAME}} (شرکاء کا نام) اور "
            "{{PARTICIPANT_LIST}} (شرکاء)۔"
        ),
        "use_general": "عمومی پرامپٹ استعمال کریں",
        "menu": "کمرے کا سسٹم پرامپٹ تبدیل کریں",
        "edit_title": "کمرے کا سسٹم پرامپٹ تبدیل کریں",
        "edit_label": "اس کمرے کے شرکاء کے لیے ہدایات:",
        "edit_desc": (
            "اسے خالی چھوڑیں تو کمرہ سیٹنگز کا عمومی پرامپٹ استعمال کرے گا۔ متغیرات: "
            "{{MODEL_NAME}} (شرکاء کا نام) اور {{PARTICIPANT_LIST}} (شرکاء)۔"
        ),
        "saved": "کمرے کا سسٹم پرامپٹ تازہ ہو گیا",
        "header": "کمرے کا سسٹم پرامپٹ",
    },
    "vi": {
        "label": "Prompt hệ thống của phòng:",
        "placeholder": "Hướng dẫn cho các thành viên của phòng này...",
        "desc": (
            "Hướng dẫn được gửi tới mọi mô hình trong phòng này. Để trống để dùng prompt "
            "chung trong Cài đặt. Biến: {{MODEL_NAME}} (tên thành viên) và "
            "{{PARTICIPANT_LIST}} (các thành viên)."
        ),
        "use_general": "Dùng prompt chung",
        "menu": "Sửa prompt hệ thống của phòng",
        "edit_title": "Sửa prompt hệ thống của phòng",
        "edit_label": "Hướng dẫn cho các thành viên của phòng này:",
        "edit_desc": (
            "Để trống và phòng sẽ dùng prompt chung trong Cài đặt. Biến: {{MODEL_NAME}} "
            "(tên thành viên) và {{PARTICIPANT_LIST}} (các thành viên)."
        ),
        "saved": "Đã cập nhật prompt hệ thống của phòng",
        "header": "Prompt hệ thống của phòng",
    },
    "zh": {
        "label": "房间的系统提示词：",
        "placeholder": "给本房间参与者的指令……",
        "desc": (
            "发送给本房间每个模型的指令。留空则使用设置中的通用提示词。变量："
            "{{MODEL_NAME}}（参与者名称）和 {{PARTICIPANT_LIST}}（参与者列表）。"
        ),
        "use_general": "使用通用提示词",
        "menu": "编辑房间的系统提示词",
        "edit_title": "编辑房间的系统提示词",
        "edit_label": "给本房间参与者的指令：",
        "edit_desc": (
            "留空则本房间会使用设置中的通用提示词。变量：{{MODEL_NAME}}（参与者名称）和 "
            "{{PARTICIPANT_LIST}}（参与者列表）。"
        ),
        "saved": "房间的系统提示词已更新",
        "header": "房间的系统提示词",
    },
}

UBICACION = {
    "label": ("expert_room", "system_prompt"),
    "placeholder": ("expert_room", "system_prompt_placeholder"),
    "desc": ("expert_room", "system_prompt_description"),
    "use_general": ("expert_room", "use_general_prompt"),
    "menu": ("context_menu", "edit_prompt"),
    "edit_title": ("edit_room_prompt", "title"),
    "edit_label": ("edit_room_prompt", "label"),
    "edit_desc": ("edit_room_prompt", "description"),
    "saved": ("edit_room_prompt", "saved"),
    "header": ("chat_header", "system_prompt"),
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
    print("Claves anadidas: system prompt por sala de expertos (E24)")


if __name__ == "__main__":
    main()

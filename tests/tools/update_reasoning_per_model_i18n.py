#!/usr/bin/env python3
"""
Anade las claves del nivel de razonamiento POR CHAT y POR PARTICIPANTE
(E31) a los 22 idiomas:

  chat.reasoning_effort_inherit
  chat.reasoning_effort_none
  chat.reasoning_effort_not_supported
  chat.reasoning_effort_ignored_model
  chat.reasoning_effort_room_title
  chat.reasoning_effort_room_hint
  tooltips.reasoning_effort
  tooltips.reasoning_effort_room
"""
import collections
import json
import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))

T = {
"es": {
 "chat.reasoning_effort_inherit": "General ({value})",
 "chat.reasoning_effort_none": "Sin nivel",
 "chat.reasoning_effort_not_supported": "Este modelo no razona",
 "chat.reasoning_effort_ignored_model": "{model}: no hace caso del nivel",
 "chat.reasoning_effort_room_title": "Razonamiento por participante",
 "chat.reasoning_effort_room_hint": "Elige cuánto razona cada participante antes de responder.",
 "tooltips.reasoning_effort": "Nivel de razonamiento",
 "tooltips.reasoning_effort_room": "Razonamiento por participante",
},
"en": {
 "chat.reasoning_effort_inherit": "General ({value})",
 "chat.reasoning_effort_none": "No level",
 "chat.reasoning_effort_not_supported": "This model does not reason",
 "chat.reasoning_effort_ignored_model": "{model}: ignores the reasoning level",
 "chat.reasoning_effort_room_title": "Reasoning per participant",
 "chat.reasoning_effort_room_hint": "Choose how much each participant reasons before answering.",
 "tooltips.reasoning_effort": "Reasoning level",
 "tooltips.reasoning_effort_room": "Reasoning per participant",
},
"de": {
 "chat.reasoning_effort_inherit": "Allgemein ({value})",
 "chat.reasoning_effort_none": "Keine Stufe",
 "chat.reasoning_effort_not_supported": "Dieses Modell denkt nicht",
 "chat.reasoning_effort_ignored_model": "{model}: beachtet die Denkstufe nicht",
 "chat.reasoning_effort_room_title": "Denken pro Teilnehmer",
 "chat.reasoning_effort_room_hint": "Wähle, wie viel jeder Teilnehmer vor der Antwort denkt.",
 "tooltips.reasoning_effort": "Denkstufe",
 "tooltips.reasoning_effort_room": "Denken pro Teilnehmer",
},
"fr": {
 "chat.reasoning_effort_inherit": "Général ({value})",
 "chat.reasoning_effort_none": "Sans niveau",
 "chat.reasoning_effort_not_supported": "Ce modèle ne raisonne pas",
 "chat.reasoning_effort_ignored_model": "{model} : ignore le niveau de raisonnement",
 "chat.reasoning_effort_room_title": "Raisonnement par participant",
 "chat.reasoning_effort_room_hint": "Choisissez combien chaque participant raisonne avant de répondre.",
 "tooltips.reasoning_effort": "Niveau de raisonnement",
 "tooltips.reasoning_effort_room": "Raisonnement par participant",
},
"pt": {
 "chat.reasoning_effort_inherit": "Geral ({value})",
 "chat.reasoning_effort_none": "Sem nível",
 "chat.reasoning_effort_not_supported": "Este modelo não raciocina",
 "chat.reasoning_effort_ignored_model": "{model}: ignora o nível de raciocínio",
 "chat.reasoning_effort_room_title": "Raciocínio por participante",
 "chat.reasoning_effort_room_hint": "Escolha quanto cada participante raciocina antes de responder.",
 "tooltips.reasoning_effort": "Nível de raciocínio",
 "tooltips.reasoning_effort_room": "Raciocínio por participante",
},
"ru": {
 "chat.reasoning_effort_inherit": "Общий ({value})",
 "chat.reasoning_effort_none": "Без уровня",
 "chat.reasoning_effort_not_supported": "Эта модель не рассуждает",
 "chat.reasoning_effort_ignored_model": "{model}: игнорирует уровень рассуждений",
 "chat.reasoning_effort_room_title": "Рассуждения по участникам",
 "chat.reasoning_effort_room_hint": "Выберите, сколько рассуждает каждый участник перед ответом.",
 "tooltips.reasoning_effort": "Уровень рассуждений",
 "tooltips.reasoning_effort_room": "Рассуждения по участникам",
},
"tr": {
 "chat.reasoning_effort_inherit": "Genel ({value})",
 "chat.reasoning_effort_none": "Seviye yok",
 "chat.reasoning_effort_not_supported": "Bu model düşünmez",
 "chat.reasoning_effort_ignored_model": "{model}: düşünme seviyesini yok sayıyor",
 "chat.reasoning_effort_room_title": "Katılımcı başına düşünme",
 "chat.reasoning_effort_room_hint": "Her katılımcının yanıtlamadan önce ne kadar düşüneceğini seçin.",
 "tooltips.reasoning_effort": "Düşünme seviyesi",
 "tooltips.reasoning_effort_room": "Katılımcı başına düşünme",
},
"ja": {
 "chat.reasoning_effort_inherit": "全体（{value}）",
 "chat.reasoning_effort_none": "レベル指定なし",
 "chat.reasoning_effort_not_supported": "このモデルは推論しません",
 "chat.reasoning_effort_ignored_model": "{model}: 推論の深さを無視します",
 "chat.reasoning_effort_room_title": "参加者ごとの推論",
 "chat.reasoning_effort_room_hint": "各参加者が回答の前にどれだけ推論するかを選びます。",
 "tooltips.reasoning_effort": "推論の深さ",
 "tooltips.reasoning_effort_room": "参加者ごとの推論",
},
"ko": {
 "chat.reasoning_effort_inherit": "일반({value})",
 "chat.reasoning_effort_none": "레벨 없음",
 "chat.reasoning_effort_not_supported": "이 모델은 추론하지 않습니다",
 "chat.reasoning_effort_ignored_model": "{model}: 추론 수준을 무시합니다",
 "chat.reasoning_effort_room_title": "참가자별 추론",
 "chat.reasoning_effort_room_hint": "각 참가자가 답변 전에 얼마나 추론할지 선택하세요.",
 "tooltips.reasoning_effort": "추론 수준",
 "tooltips.reasoning_effort_room": "참가자별 추론",
},
"zh": {
 "chat.reasoning_effort_inherit": "常规（{value}）",
 "chat.reasoning_effort_none": "不指定",
 "chat.reasoning_effort_not_supported": "该模型不推理",
 "chat.reasoning_effort_ignored_model": "{model}：忽略推理级别",
 "chat.reasoning_effort_room_title": "按参与者设置推理",
 "chat.reasoning_effort_room_hint": "选择每个参与者在回答前思考多少。",
 "tooltips.reasoning_effort": "推理强度",
 "tooltips.reasoning_effort_room": "按参与者设置推理",
},
"ar": {
 "chat.reasoning_effort_inherit": "عام ({value})",
 "chat.reasoning_effort_none": "بدون مستوى",
 "chat.reasoning_effort_not_supported": "هذا النموذج لا يستدلال",
 "chat.reasoning_effort_ignored_model": "{model}: يتجاهل مستوى الاستدلال",
 "chat.reasoning_effort_room_title": "الاستدلال لكل مشارك",
 "chat.reasoning_effort_room_hint": "اختر كم يستدلال كل مشارك قبل الإجابة.",
 "tooltips.reasoning_effort": "مستوى الاستدلال",
 "tooltips.reasoning_effort_room": "الاستدلال لكل مشارك",
},
"hi": {
 "chat.reasoning_effort_inherit": "सामान्य ({value})",
 "chat.reasoning_effort_none": "स्तर नहीं",
 "chat.reasoning_effort_not_supported": "यह मॉडल विचार नहीं करता",
 "chat.reasoning_effort_ignored_model": "{model}: सोच का स्तर अनदेखा करता है",
 "chat.reasoning_effort_room_title": "प्रतिभागी-वार सोच",
 "chat.reasoning_effort_room_hint": "चुनें कि प्रत्येक प्रतिभागी उत्तर से पहले कितना सोचे।",
 "tooltips.reasoning_effort": "सोच का स्तर",
 "tooltips.reasoning_effort_room": "प्रतिभागी-वार सोच",
},
"id": {
 "chat.reasoning_effort_inherit": "Umum ({value})",
 "chat.reasoning_effort_none": "Tanpa level",
 "chat.reasoning_effort_not_supported": "Model ini tidak berpikir",
 "chat.reasoning_effort_ignored_model": "{model}: mengabaikan level penalasan",
 "chat.reasoning_effort_room_title": "Penalasan per peserta",
 "chat.reasoning_effort_room_hint": "Pilih seberapa banyak setiap peserta berpikir sebelum menjawab.",
 "tooltips.reasoning_effort": "Level penalasan",
 "tooltips.reasoning_effort_room": "Penalasan per peserta",
},
"bn": {
 "chat.reasoning_effort_inherit": "সাধারণ ({value})",
 "chat.reasoning_effort_none": "স্তর নেই",
 "chat.reasoning_effort_not_supported": "এই মডেলটি ভাবে না",
 "chat.reasoning_effort_ignored_model": "{model}: চিন্তার স্তর উপেক্ষা করে",
 "chat.reasoning_effort_room_title": "অংশগ্রহণকারীভিত্তিক চিন্তা",
 "chat.reasoning_effort_room_hint": "প্রতিটি অংশগ্রহণকারী উত্তর দেওয়ার আগে কতটা ভাববে তা বেছে নিন।",
 "tooltips.reasoning_effort": "চিন্তার মাত্রা",
 "tooltips.reasoning_effort_room": "অংশগ্রহণকারীভিত্তিক চিন্তা",
},
"ta": {
 "chat.reasoning_effort_inherit": "பொதுவான ({value})",
 "chat.reasoning_effort_none": "நிலை இல்லை",
 "chat.reasoning_effort_not_supported": "இந்த மாடல் சிந்திக்காது",
 "chat.reasoning_effort_ignored_model": "{model}: சிந்தனை அளவைப் புறக்கணிக்கிறது",
 "chat.reasoning_effort_room_title": "பங்கேற்பாளர் அளவில் சிந்தனை",
 "chat.reasoning_effort_room_hint": "ஒவ்வொரு பங்கேற்பாளர் பதிலளிப்பதற்கு முன் எவ்வளவு சிந்திக்க வேண்டும் என்பதைத் தேர்வு செய்.",
 "tooltips.reasoning_effort": "சிந்தனை அளவு",
 "tooltips.reasoning_effort_room": "பங்கேற்பாளர் அளவில் சிந்தனை",
},
"te": {
 "chat.reasoning_effort_inherit": "సాధారణం ({value})",
 "chat.reasoning_effort_none": "స్థాయి లేదు",
 "chat.reasoning_effort_not_supported": "ఈ మోడల్ ఆలోచించదు",
 "chat.reasoning_effort_ignored_model": "{model}: ఆలోచనా స్థాయిని విస్మరిస్తుంది",
 "chat.reasoning_effort_room_title": "పాల్గొనేవారి ప్రకారం ఆలోచన",
 "chat.reasoning_effort_room_hint": "ప్రతి పాల్గొనేవారు సమాధానం ఇవ్వే ముందు ఎంత ఆలోచించాలో ఎంచుకోండి.",
 "tooltips.reasoning_effort": "ఆలోచనా స్థాయి",
 "tooltips.reasoning_effort_room": "పాల్గొనేవారి ప్రకారం ఆలోచన",
},
"ur": {
 "chat.reasoning_effort_inherit": "عمومی ({value})",
 "chat.reasoning_effort_none": "درجہ نہیں",
 "chat.reasoning_effort_not_supported": "یہ ماڈل سوچتا نہیں",
 "chat.reasoning_effort_ignored_model": "{model}: سوچ کا درجہ نظرانداز کرتا ہے",
 "chat.reasoning_effort_room_title": "شرکاء کے لحاظ سے سوچ",
 "chat.reasoning_effort_room_hint": "چنیں کہ ہر شرکاء جواب سے پہلے کتنا سوچے۔",
 "tooltips.reasoning_effort": "سوچ کا درجہ",
 "tooltips.reasoning_effort_room": "شرکاء کے لحاظ سے سوچ",
},
"mr": {
 "chat.reasoning_effort_inherit": "सामान्य ({value})",
 "chat.reasoning_effort_none": "स्तर नाही",
 "chat.reasoning_effort_not_supported": "हे मॉडेल विचार करत नाही",
 "chat.reasoning_effort_ignored_model": "{model}: विचाराचा स्तर दुर्लक्ष करतो",
 "chat.reasoning_effort_room_title": "सहभागींनुसार विचार",
 "chat.reasoning_effort_room_hint": "प्रत्येक सहभागी उत्तर देण्यापूर्वी किती विचार करे ते निवडा.",
 "tooltips.reasoning_effort": "विचाराचा स्तर",
 "tooltips.reasoning_effort_room": "सहभागींनुसार विचार",
},
"pa": {
 "chat.reasoning_effort_inherit": "ਆਮ ({value})",
 "chat.reasoning_effort_none": "ਪੱਧਰ ਨਹੀਂ",
 "chat.reasoning_effort_not_supported": "ਇਹ ਮਾਡਲ ਸੋਚਦਾ ਨਹੀਂ",
 "chat.reasoning_effort_ignored_model": "{model}: ਸੋਚ ਦਾ ਪੱਧਰ ਅਣਗੱਹਿਆ ਕਰਦਾ ਹੈ",
 "chat.reasoning_effort_room_title": "ਭਾਗੀਦਾਰਾਂ ਅਨੁਸਾਰ ਸੋਚ",
 "chat.reasoning_effort_room_hint": "ਚੁਣੋ ਕਿ ਹਰ ਭਾਗੀਦਾਰ ਜਵਾਬ ਦੇਣ ਤੋਂ ਪਹਿਲਾਂ ਕਿੰਨਾ ਸੋਚੇ।",
 "tooltips.reasoning_effort": "ਸੋਚ ਦਾ ਪੱਧਰ",
 "tooltips.reasoning_effort_room": "ਭਾਗੀਦਾਰਾਂ ਅਨੁਸਾਰ ਸੋਚ",
},
"qu": {
 "chat.reasoning_effort_inherit": "Sapsi ({value})",
 "chat.reasoning_effort_none": "Mana kay",
 "chat.reasoning_effort_not_supported": "Kay mana rikuchiq mikhuy",
 "chat.reasoning_effort_ignored_model": "{model}: rikuchiq ch'askata mana qichaytaqmi",
 "chat.reasoning_effort_room_title": "Llank'achaq rikuchiy",
 "chat.reasoning_effort_room_hint": "Llank'aqta rikuchisqanataq imayna rikuchinanki akllay.",
 "tooltips.reasoning_effort": "Rikuchiq ch'askasqa",
 "tooltips.reasoning_effort_room": "Llank'achaq rikuchiy",
},
"vi": {
 "chat.reasoning_effort_inherit": "Chung ({value})",
 "chat.reasoning_effort_none": "Không mức độ",
 "chat.reasoning_effort_not_supported": "Mô hình này không suy luận",
 "chat.reasoning_effort_ignored_model": "{model}: bỏ qua mức độ suy luận",
 "chat.reasoning_effort_room_title": "Suy luận theo từng người tham gia",
 "chat.reasoning_effort_room_hint": "Chọn mỗi người tham gia suy luận bao nhiêu trước khi trả lời.",
 "tooltips.reasoning_effort": "Mức độ suy luận",
 "tooltips.reasoning_effort_room": "Suy luận theo từng người tham gia",
},
"ay": {
 "chat.reasoning_effort_inherit": "Sapsi ({value})",
 "chat.reasoning_effort_none": "Mana kay",
 "chat.reasoning_effort_not_supported": "Kay mana rikuchiq mikhuy",
 "chat.reasoning_effort_ignored_model": "{model}: rikuchiq ch'askata mana qichaytaqmi",
 "chat.reasoning_effort_room_title": "Llank'achaq rikuchiy",
 "chat.reasoning_effort_room_hint": "Llank'aqta rikuchisqanataq imayna rikuchinanki akllay.",
 "tooltips.reasoning_effort": "Rikuchiq ch'askasqa",
 "tooltips.reasoning_effort_room": "Llank'achaq rikuchiy",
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

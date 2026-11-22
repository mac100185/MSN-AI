#!/usr/bin/env python3
"""
Anade las claves nuevas del razonamiento plegable y del timeout adaptable a
los 22 idiomas:

  expert_room.error_timeout_thinking
  settings.api_timeout
  settings.api_timeout_description
"""
import json
import collections
import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))

T = {
"es": {
 "expert_room.error_timeout_thinking": "⏱️ {model}: el modelo agotó el tiempo pensando antes de responder. Reduce el tamaño del contexto o usa un modelo más rápido.",
 "settings.api_timeout": "Tiempo de espera por respuesta (segundos)",
 "settings.api_timeout_description": "Máximo de espera para una respuesta. Los modelos que razonan (qwen3, glm, kimi...) tardan mucho más: por eso reciben automáticamente un margen 4 veces mayor. Aumenta este valor si un modelo lento se corta.",
},
"en": {
 "expert_room.error_timeout_thinking": "⏱️ {model}: the model ran out of time thinking before answering. Reduce the context size or use a faster model.",
 "settings.api_timeout": "Response timeout (seconds)",
 "settings.api_timeout_description": "Maximum wait for a response. Reasoning models (qwen3, glm, kimi...) take much longer, so they automatically get a 4x bigger allowance. Raise it if a slow model gets cut off.",
},
"de": {
 "expert_room.error_timeout_thinking": "⏱️ {model}: Dem Modell ist beim Nachdenken in die Zeit gelaufen, bevor es antworten konnte. Verringere die Kontextgröße oder verwende ein schnelleres Modell.",
 "settings.api_timeout": "Antwort-Zeitlimit (Sekunden)",
 "settings.api_timeout_description": "Maximale Wartezeit auf eine Antwort. Denkende Modelle (qwen3, glm, kimi...) brauchen viel länger und erhalten automatisch das 4-Fache. Erhöhe den Wert, wenn ein langsames Modell abgeschnitten wird.",
},
"fr": {
 "expert_room.error_timeout_thinking": "⏱️ {model} : le modèle a épuisé le temps en réfléchissant avant de répondre. Réduisez la taille du contexte ou utilisez un modèle plus rapide.",
 "settings.api_timeout": "Délai d'attente de réponse (secondes)",
 "settings.api_timeout_description": "Attente maximale pour une réponse. Les modèles qui raisonnent (qwen3, glm, kimi...) prennent beaucoup plus de temps et reçoivent automatiquement 4 fois plus de marge. Augmentez cette valeur si un modèle lent est interrompu.",
},
"pt": {
 "expert_room.error_timeout_thinking": "⏱️ {model}: o modelo esgotou o tempo pensando antes de responder. Reduza o tamanho do contexto ou use um modelo mais rápido.",
 "settings.api_timeout": "Tempo limite de resposta (segundos)",
 "settings.api_timeout_description": "Espera máxima por uma resposta. Modelos que raciocinam (qwen3, glm, kimi...) demoram muito mais e recebem automaticamente uma margem 4 vezes maior. Aumente se um modelo lento for cortado.",
},
"ru": {
 "expert_room.error_timeout_thinking": "⏱️ {model}: модель не успела ответить, израсходовав время на размышления. Уменьшите размер контекста или используйте более быструю модель.",
 "settings.api_timeout": "Тайм-аут ответа (секунды)",
 "settings.api_timeout_description": "Максимальное ожидание ответа. Модели с рассуждением (qwen3, glm, kimi...) отвечают гораздо дольше и автоматически получают запас в 4 раза больше. Увеличьте значение, если медленная модель обрывается.",
},
"tr": {
 "expert_room.error_timeout_thinking": "⏱️ {model}: model, yanıtlamadan önce düşünmekle zaman aşımına uğradı. Bağlam boyutunu küçültün veya daha hızlı bir model kullanın.",
 "settings.api_timeout": "Yanıt zaman aşımı (saniye)",
 "settings.api_timeout_description": "Yanıt için maksimum bekleme süresi. Düşünen modeller (qwen3, glm, kimi...) çok daha uzun sürer ve otomatik olarak 4 katı süre alırlar. Yavaş bir model kesiliyorsa bu değeri artırın.",
},
"ja": {
 "expert_room.error_timeout_thinking": "⏱️ {model}: 回答する前に思考でタイムアウトしました。コンテキストを小さくするか、より高速なモデルを使用してください。",
 "settings.api_timeout": "応答タイムアウト（秒）",
 "settings.api_timeout_description": "応答を待つ最大時間。推論モデル（qwen3、glm、kimi など）は時間のかかるため、自動的に 4 倍の余裕が与えられます。遅いモデルが切断されるときはこの値を上げてください。",
},
"ko": {
 "expert_room.error_timeout_thinking": "⏱️ {model}: 답변하기 전에 사고하는 과정에서 시간이 초과되었습니다. 컨텍스트 크기를 줄이거나 더 빠른 모델을 사용하세요.",
 "settings.api_timeout": "응답 시간 초과(초)",
 "settings.api_timeout_description": "응답 대기 최대 시간. 추론 모델(qwen3, glm, kimi 등)은 훨씬 오래 걸려 자동으로 4배의 여유를 받습니다. 느린 모델이 잘리면 이 값을 늘리세요.",
},
"zh": {
 "expert_room.error_timeout_thinking": "⏱️ {model}：模型在回答前思考时超时。请减小上下文大小或使用更快的模型。",
 "settings.api_timeout": "响应超时（秒）",
 "settings.api_timeout_description": "等待响应的最长时间。推理模型（qwen3、glm、kimi 等）耗时更长：会自动获得 4 倍的时间余量。如果慢模型被截断，请调高此值。",
},
"ar": {
 "expert_room.error_timeout_thinking": "⏱️ {model}: استنفد النموذج الوقت في التفكير قبل الإجابة. قلّل حجم السياق أو استخدم نموذجًا أسرع.",
 "settings.api_timeout": "مهلة الاستجابة (بالثواني)",
 "settings.api_timeout_description": "أقصى انتظار للرد. نماذج التفكير (qwen3، glm، kimi...) تستغرق وقتًا أطول بكثير وتحصل تلقائيًا على 4 أضعاف المهلة. ارفع القيمة إذا قُطع نموذج بطيء.",
},
"hi": {
 "expert_room.error_timeout_thinking": "⏱️ {model}: जवाब देने से पहले मॉडल ने सोचते-सोचते समय खत्म कर दिया। संदर्भ आकार छोटा करें या तेज़ मॉडल इस्तेमाल करें।",
 "settings.api_timeout": "उत्तर समय-सीमा (सेकंड)",
 "settings.api_timeout_description": "उत्तर के लिए अधिकतम प्रतीक्षा समय। तर्क करने वाले मॉडल (qwen3, glm, kimi...) कहीं अधिक समय लेते हैं और उन्हें अपने आप 4 गुना अधिक समय मिलता है। धीमा मॉडल कट रहा हो तो यह मान बढ़ाएँ।",
},
"id": {
 "expert_room.error_timeout_thinking": "⏱️ {model}: model kehabisan waktu saat berpikir sebelum menjawab. Kurangi ukuran konteks atau gunakan model yang lebih cepat.",
 "settings.api_timeout": "Batas waktu respons (detik)",
 "settings.api_timeout_description": "Waktu tunggu maksimum untuk respons. Model yang berpikir (qwen3, glm, kimi...) jauh lebih lama dan otomatis mendapat kelonggaran 4 kali lipat. Naikkan nilainya jika model lambat terpotong.",
},
"bn": {
 "expert_room.error_timeout_thinking": "⏱️ {model}: উত্তর দেওয়ার আগে ভাবতে গিয়ে মডেলের সময় শেষ হয়ে গেছে। কনটেক্সটের আকার কমান বা দ্রুততর মডেল ব্যবহার করুন।",
 "settings.api_timeout": "উত্তরের সময়সীমা (সেকেন্ড)",
 "settings.api_timeout_description": "উত্তরের জন্য সর্বোচ্চ অপেক্ষা সময়। যুক্তিবাসক মডেল (qwen3, glm, kimi...) অনেক বেশি সময় নেয় এবং স্বয়ংক্রিয়ভাবে ৪ গুণ বেশি সময় পায়। ধীর মডেল বিচ্ছিন্ন হলে এই মান বাড়ান।",
},
"ta": {
 "expert_room.error_timeout_thinking": "⏱️ {model}: பதிலளிப்பதற்கு முன் சிந்திக்கும்போது நேரம் முடிந்தது. தொடர்பு அளவைக் குறைக்கவும் அல்லது வேகமான மாதிரியைப் பயன்படுத்தவும்.",
 "settings.api_timeout": "பதில் நேர வரம்பு (வினாடிகள்)",
 "settings.api_timeout_description": "பதிலுக்கான அதிகபட்ச நேரம். சிந்திக்கும் மாதிரிகள் (qwen3, glm, kimi...) மிக நீண்ட நேரம் ஆகும்; அவற்றுக்கு தானாக 4 மடங்கு அதிக நேரம் கிடைக்கும். மெதுவான மாதிரி வெட்டப்பட்டால் இந்த மதிப்பை அதிகரி.",
},
"te": {
 "expert_room.error_timeout_thinking": "⏱️ {model}: సమాధానం ఇవ్వడానికి ముందు ఆలోచిస్తూ సమయం ముగిసింది. సందర్భ పరిమాణం తగ్గించండి లేదా వేగంగా ఉన్న మోడల్‌ను ఉపయోగించండి.",
 "settings.api_timeout": "సమాధానం సమయ వర్గం (సెకన్లు)",
 "settings.api_timeout_description": "సమాధానానికి గరిష్ట వేళ. ఆలోచించే మోడల్స్ (qwen3, glm, kimi...) చాలా సమయం తీసుకుంటాయి; వాటికి ఆటోమేటిక్‌గా 4 రెట్లు ఎక్కువ సమయం లభిస్తుంది. నెమ్మైన మోడల్ కత్తిరియితే ఈ విలువను పెంచండి.",
},
"ur": {
 "expert_room.error_timeout_thinking": "⏱️ {model}: جواب دینے سے پہلے سوچتے ہوئے وقت ختم ہو گیا۔ سیاق کا حجم کم کریں یا تیز ماڈل استعمال کریں۔",
 "settings.api_timeout": "جواب کا وقت کی حد (سیکنڈ)",
 "settings.api_timeout_description": "جواب کے لیے زیادہ سے زیادہ انتظار۔ سوچنے والے ماڈلز (qwen3, glm, kimi...) کہیں زیادہ وقت لیتے ہیں اور انہیں خودکار طور پر 4 گنا زیادہ وقت ملتا ہے۔ اگر کوئی سست ماڈل منقطع ہو تو یہ قدر بڑھائیں۔",
},
"mr": {
 "expert_room.error_timeout_thinking": "⏱️ {model}: उत्तर देण्यापूर्वी विचार करताना वेळ संपला. संदर्भ आकार कमी करा किंवा अधिक जलद मॉडेल वापरा.",
 "settings.api_timeout": "प्रतिसादाची वेळ मर्यादा (सेकंद)",
 "settings.api_timeout_description": "प्रतिसादासाठी कमाल वेळ. विचार करणारे मॉडेल (qwen3, glm, kimi...) खूप वेळ घेतातात आणि त्यांना आपोआप 4 पट वेळ मिळतो. हळू मॉडल तुटत असेल तर हा मूल्य वाढवा.",
},
"pa": {
 "expert_room.error_timeout_thinking": "⏱️ {model}: ਜਵਾਬ ਦੇਣ ਤੋਂ ਪਹਿਲਾਂ ਸੋਚਦੇ-ਸੋਚਦੇ ਸਮਾਂ ਪੁੱਗਿਆ। ਸੰਦਰਭ ਆਕਾਰ ਘਟਾਓ ਜਾਂ ਤੇਜ਼ ਮਾਡਲ ਵਰਤੋ।",
 "settings.api_timeout": "ਜਵਾਬ ਦਾ ਟਾਈਮਆਊਟ (ਸਕਿੰਟ)",
 "settings.api_timeout_description": "ਜਵਾਬ ਲਈ ਵੱਧ ਤੱਗ ਸਮਾਂ। ਸੋਚਣ ਵਾਲੇ ਮਾਡਲ (qwen3, glm, kimi...) ਬਹੁਤ ਲੱਗੇ ਲੱਗਦੇ ਹਨ ਅਤੇ ਨੂੰ ਆਪੇਆਪ 4 ਗੁਣਾ ਵੱਧ ਸਮਾਂ ਮਿਲਦਾ ਹੈ। ਜੇ ਹੌਲੀ ਮਾਡਲ ਕੱਟ ਜਾਵੇ ਤਾਂ ਇਹ ਮੁੱਲ ਵਧਾਓ।",
},
"qu": {
 "expert_room.error_timeout_thinking": "⏱️ {model}: ary mikhuy hinaqsimantaq arí may, utaq qichayman kanchis. Kitiy chinkaytaqta ruraytaqta pisillaytaqta kay.",
 "settings.api_timeout": "Rutuyariy chullaymanta pachak (tukuy)",
 "settings.api_timeout_description": "Rutuyariy chullaymanta pachak. Uchuytaq rikuchiqtaq rikuchiq marka (qwen3, glm, kimi...) unay ati allin pachan; paykuna mana tinkisqa 4 chinkaykama chaspin. Chinkayllaq marka mana llapanan chaytaq kaytaq chaytaq chay.",
},
"vi": {
 "expert_room.error_timeout_thinking": "⏱️ {model}: mô hình đã hết thời gian suy nghĩ trước khi trả lời. Hãy giảm kích thước ngữ cảnh hoặc dùng mô hình nhanh hơn.",
 "settings.api_timeout": "Thời gian chờ phản hồi (giây)",
 "settings.api_timeout_description": "Thời gian chờ tối đa cho một phản hồi. Các mô hình có khả năng suy luận (qwen3, glm, kimi...) mất nhiều thời gian hơn nên tự động nhận thêm gấp 4 lần thời gian chờ. Hãy tăng giá trị này nếu một mô hình chậm bị cắt.",
},
"ay": {
 "expert_room.error_timeout_thinking": "⏱️ {model}: yachayta arirwchata, sumaqtañ qhawaytañ uta cutkata. Qillqa yatayataqta qichaytaq chaytañ uta llamk'ata.",
 "settings.api_timeout": "Chimpay paskaspika pachak (sunksi)",
 "settings.api_timeout_description": "Chimpay paskaspika pachak. Yachaytaq markaq (qwen3, glm, kimi...) unay pachan; kaykunaqa kikin chinkayta wichq'ata. Chinkayllaq marka mana allichiychu chaytaq kaytaq chaytaq chay.",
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

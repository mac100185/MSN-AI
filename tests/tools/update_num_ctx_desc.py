#!/usr/bin/env python3
"""Actualiza la descripcion de num_ctx en los 22 idiomas para explicar
el modo automatico (0 = contexto real del modelo)."""
import collections
import json
import os

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
LANG = os.path.join(REPO, "lang")

# Traducciones de la nueva descripcion.
TEXT = {
    "es": "Tokens de contexto (entrada) que el modelo puede procesar. 0 = automático: usa el contexto real del modelo, evitando respuestas recortadas en salas de expertos.",
    "en": "Context tokens (input) the model can process. 0 = automatic: uses the model's real context, avoiding truncated answers in expert rooms.",
    "de": "Kontext-Token (Eingabe), die das Modell verarbeiten kann. 0 = automatisch: verwendet den tatsächlichen Kontext des Modells und vermeidet abgeschnittene Antworten in Expertenräumen.",
    "fr": "Jetons de contexte (entrée) que le modèle peut traiter. 0 = automatique : utilise le contexte réel du modèle, évitant les réponses tronquées dans les salons d'experts.",
    "pt": "Tokens de contexto (entrada) que o modelo pode processar. 0 = automático: usa o contexto real do modelo, evitando respostas truncadas em salas de especialistas.",
    "it": "Token di contesto (input) che il modello può elaborare. 0 = automatico: usa il contesto reale del modello, evitando risposte troncate nelle sale esperti.",
    "ca": "Tokens de context (entrada) que el model pot processar. 0 = automàtic: utilitza el context real del model, evitant respostes retallades en sales d'experts.",
    "qu": "Kawsay yachay (chullay) llamk'aqta rurunki. 0 = automatico: musuqta llamk'aqpa churin llapanata llamk'achi, manaq Llasaq kamachiyuq rimasqita qichurachu.",
    "ay": "Modelo llama uyari uskuni yachay (yachayta qhaway). 0 = automatico: modelo utji llapan yachayta llamk'achi, k'ayllata uyariwankuna mana truncachiyachu.",
    "id": "Token konteks (input) yang dapat diproses model. 0 = otomatis: menggunakan konteks asli model, menghindari jawaban terpotong di ruang ahli.",
    "tr": "Modelin işleyebileceği bağlam belirteçleri (giriş). 0 = otomatik: modelin gerçek bağlamını kullanır, uzman odalarında kesilen yanıtları önler.",
    "vi": "Số token ngữ cảnh (đầu vào) mà mô hình có thể xử lý. 0 = tự động: dùng ngữ cảnh thực của mô hình, tránh câu trả lời bị cắt trong phòng chuyên gia.",
    "ja": "モデルが処理できるコンテキストトークン数（入力）。0 = 自動：モデルの実際のコンテキストを使用し、エキスパートルームで回答が切れることを防ぎます。",
    "ko": "모델이 처리할 수 있는 컨텍스트 토큰 수(입력). 0 = 자동: 모델의 실제 컨텍스트를 사용하여 전문가 방에서 답변이 잘리는 것을 방지합니다.",
    "zh": "模型可处理的上下文令牌数量（输入）。0 = 自动：使用模型的实际上下文，避免专家房间中的回答被截断。",
    "ru": "Количество токенов контекста (ввод), которые может обработать модель. 0 = автоматически: используется реальный контекст модели, ответы в комнатах экспертов не обрезаются.",
    "ar": "عدد رموز السياق (الإدخال) التي يمكن للنموذج معالجتها. 0 = تلقائي: يستخدم النموذج سياقه الفعلي، مما يتجنب اقتطاع الردود في غرف الخبراء.",
    "hi": "मॉडल द्वारा प्रोसेस किए जा सकने वाले संदर्भ टोकन (इनपुट) की संख्या। 0 = स्वचालित: मॉडल का वास्तविक संदर्भ उपयोग करता है, जिससे विशेषज्ञ कक्षों में उत्तर कटते नहीं।",
    "bn": "মডেল দ্বারা প্রক্রিয়াকরণযোগ্য প্রসঙ্গ টোকেনের (ইনপুট) সংখ্যা। 0 = স্বয়ংক্রিয়: মডেলের প্রকৃত প্রসঙ্গ ব্যবহার করে, বিশেষজ্ঞ ঘরে উত্তর ছোট হওয়া রোধ করে।",
    "mr": "मॉडलवर प्रक्रिया करण्यायोग्य संदर्भ टोकन (इनपुट)ची संख्या. 0 = स्वयंचलित: मॉडलचा वास्तविक संदर्भ वापरून, तज्ज्ञ खोलींतील उत्तरं पूर्ण ठेवली जातात.",
    "pa": "ਮਾਡਲ ਵੱਲੋਂ ਪ੍ਰੋਸੈਸ ਕਰਨ ਯੋਗ ਸੰਦਰਭ ਟੋਕਨਾਂ (ਇਨਪੁਟ) ਦੀ ਗਿਣਤੀ। 0 = ਆਪਣੇ ਆਪ: ਮਾਡਲ ਦਾ ਅਸਲੀ ਸੰਦਰਭ ਵਰਤਦਾ ਹੈ, ਨਿਸ਼ਾਣਕਾਰ ਕਮਰਿਆਂ ਵਿੱਚ ਜਵਾਬ ਕੱਟੇ ਨਹੀਂ ਹੁੰਦੇ।",
    "ta": "மாடல் செயலாகக்கூடிய சூழல் டோக்கன்களின் எண்ணிக்கை (உள்ளீடு). 0 = தானியங்கி: மாடலின் உண்மையான சூழலைப் பயன்படுத்தும், வல்லுநர் அறைகளில் பதில்கள் வெட்டப்படுவதைத் தவிர்க்கும்.",
    "te": "మోడల్ ప్రాసెస్ చేయగల సందర్భ టోకెన్ల సంఖ్య (ఇన్‌పుట్). 0 = ఆటోమాటిక్: మోడల్ వాస్తవ సందర్భాన్ని ఉపయోగిస్తుంది, నిపుణుల గదుల్లో సమాధానాలు కత్తిరిపోకుండా చేస్తుంది.",
    "ur": "ماڈل کی پراسیس کر سکنے والے سیاق ٹوکنز (ان پُٹ) کی تعداد۔ 0 = خودکار: ماڈل کا اصل سیاق استعمال کرتا ہے، ماہر کمروں میں جوابات کاٹنے سے بچاتا ہے۔",
}

langs = sorted(f for f in os.listdir(LANG) if f.endswith(".json") and f != "index.json")
changed = 0
missing = []

for f in langs:
    code = f[:-5]
    path = os.path.join(LANG, f)
    with open(path, encoding="utf-8") as fh:
        data = json.load(fh, object_pairs_hook=collections.OrderedDict)

    settings = data.get("settings")
    if settings is None or "num_ctx_description" not in settings:
        missing.append(code)
        continue

    new_text = TEXT.get(code)
    if new_text is None:
        missing.append(code)
        continue

    if settings["num_ctx_description"] == new_text:
        continue

    settings["num_ctx_description"] = new_text
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(data, fh, ensure_ascii=False, indent=2)
        fh.write("\n")
    changed += 1
    print(f"  ✅ {f}")

print(f"\n  {changed} idiomas actualizados")
if missing:
    print(f"  ⚠️  sin traduccion propia: {', '.join(missing)}")

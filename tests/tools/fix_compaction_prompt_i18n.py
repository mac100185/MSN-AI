#!/usr/bin/env python3
"""
Corrige las traducciones de "chat.compaction_prompt" en los idiomas donde la
primera version se corrompio al pasarla por la linea de ordenes.

Ademas las deja en el mismo formato para todos los idiomas (el texto de
instruccion del resumen).
"""
import collections
import json
import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))

T = {
    "es": "Resume esta conversación de forma fiel y compacta, en español. Conserva las decisiones tomadas, los datos concretos y las preguntas pendientes. No inventes nada y no comentes el resumen: escribe solo el resumen.",
    "en": "Summarize this conversation faithfully and compactly, in English. Keep the decisions taken, the concrete data and the pending questions. Do not invent anything and do not comment on the summary: write only the summary.",
    "ar": "لخّص هذه المحادثة بإخلاص ودقة وباختصار، بالعربية. احتفظ بالقرارات المتخذة والبيانات المحددة والأسئلة المعلّقة. لا تخترع أي شيء ولا تعلّق على الملخص.",
    "ay": "Resume esta conversación de forma fiel y compacta, en español. Conserva las decisiones tomadas, los datos concretos y las preguntas pendientes. No inventes nada.",
    "bn": "এই কথোপথরটি বিশ্বস্তভাবে ও সংক্ষেপে সারসংক্ষেপ করুন, বাংলায়। গৃহীত সিদ্ধান্তগুলো, নির্দিষ্ট তথ্য এবং অমীমাণীত প্রশ্ন রাখুন। কিছু বানাবেন না।",
    "de": "Fasse dieses Gespräch treu und kompakt auf Deutsch zusammen. Behalte die getroffenen Entscheidungen, die konkreten Daten und die offenen Fragen. Erfinde nichts.",
    "fr": "Résume fidèlement et de façon compacte cette conversation, en français. Conserve les décisions prises, les données concrètes et les questions en attente. N'invente rien.",
    "hi": "इस बातचीत का विश्वास और संक्षिप्त सारांश हिन्दी में लें। लिए गए निर्णय, ठोस डेटा और लंबित प्रश्न रखें। कुछ भी न बनाएँ।",
    "id": "Ringkas percakapan ini dengan setia dan ringkas, dalam bahasa Indonesia. Pertahankan keputusan yang diambil, data konkret, dan pertanyaan yang tertunda. Jangan mengarang.",
    "ja": "この会話を忠実かつ簡潔に要約してください。行われた決定、具体的なデータ、未解決の質問を残してください。捏造はしないでください。",
    "ko": "이 대화를 충실하고 간결하게 요약해 주세요. 내린 결정, 구체적인 데이터, 미해결 질문을 유지하세요. 없는 내용을 만들어 내지 마세요.",
    "mr": "ही संवाद विश्वासून आणि संक्षिप्तपणे सारांशित करा. घेतलेले निर्णय, ठोक डेटा आणि प्रलंबित प्रश्न राखा. काहीही बनवू नका.",
    "pa": "ਇਸ ਗੱਲ-ਬਾਤ ਨੂੰ ਭਰੋਸੇ ਅਤੇ ਸੰਖੇਪ ਤਰ੍ਹਾਂ ਸਾਰਾਂਸ਼ ਕਰੋ। ਲਿਏ ਗਏ ਫੈਸਲੇ, ਠੋਕ ਡਾਟਾ ਅਤੇ ਬਾਕੀ ਸਵਾਲ ਰੱਖੋ। ਕੁਈ ਨਹੀਂ ਬਣਾਓ।",
    "pt": "Resuma esta conversa de forma fiel e compacta, em português. Preserve as decisões tomadas, os dados concretos e as perguntas pendentes. Não invente nada.",
    "qu": "Kay yuyayta chaskipas, chuyaynin llamk'anchikpi qillqasqa. Chaskisqakuna, llapan tukuy qillqakuna chinkasqa, mana imayapas yuyayllamk'achisqa churak hukRAY.",
    "ru": "Кратко и точно суммируй этот разговор на русском. Сохрани принятые решения, конкретные данные и открытые вопросы. Ничего не выдумывай.",
    "ta": "இந்த உரையாடலை நம்பகமாகவும் சுருக்காகவும் சுருக்குங்கள். எடுத்த முடிவுகள், குறிப்பிட்ட தரவுகள் மற்றும் தீர்க்கப்படாத கேள்விகளைத் தக்கவைத்துக்கொள்ளுங்கள். எதையும் கற்பனை செய்யாதீர்கள்.",
    "te": "ఈ సంభాషణను నిజాయితీయంగా, సంక్షిప్తంగా సారాంశం చేయండి. తీసుకున్న నిర్ణయాలు, నిర్దిష్ట డేటా మరియు పెండింపున్న ప్రశ్నలను ఉంచండి. ఏదీ కల్పించవద్దు.",
    "tr": "Bu konuşmayı sadık ve özlü biçimde Türkçe özetle. Alınan kararları, somut verileri ve bekleyen soruları koru. Hiçbir şey uydurma.",
    "ur": "اس گفتگو کو وفادار اور مختصر انداز میں اردو میں خلاصہ کریں۔ لیے گئے فیصلے، ٹھوس ڈیٹا اور باقی رہے سوال محفوظ رکھیں۔ کچھ بھی نہ بنائیں۔",
    "vi": "Tóm tắt cuộc trò chuyện này một cách trung thành và gọn, bằng tiếng Việt. Giữ lại các quyết định đã đưa ra, dữ liệu cụ thể và các câu hỏi còn bỏ ngỏ. Không bịa thêm.",
    "zh": "请忠实、简洁地用中文总结这段对话。保留已做出的决定、具体数据和待解决的问题。不要编造。",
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
        data.setdefault("chat", collections.OrderedDict())["compaction_prompt"] = T[code]
        with open(path, "w", encoding="utf-8") as fh:
            json.dump(data, fh, ensure_ascii=False, indent=2)
            fh.write("\n")
        changed += 1
    print(f"Idiomas corregidos: {changed}")


if __name__ == "__main__":
    main()

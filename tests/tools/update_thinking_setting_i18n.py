#!/usr/bin/env python3
"""
Anade las claves del control del razonamiento del modelo a los 22 idiomas:

  settings.model_thinking
  settings.model_thinking_auto
  settings.model_thinking_on
  settings.model_thinking_off
  settings.model_thinking_description
"""
import json
import collections
import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))

T = {
"es": {
 "settings.model_thinking": "Razonamiento del modelo",
 "settings.model_thinking_auto": "Automático (recomendado)",
 "settings.model_thinking_on": "Siempre (se ve el razonamiento, más lento)",
 "settings.model_thinking_off": "Nunca (respuestas más rápidas)",
 "settings.model_thinking_description": "El razonamiento se muestra plegado. En los modelos locales que razonan (qwen3.5:4b) el razonamiento consume todo el presupuesto y deja la respuesta vacía: ahí se desactiva solo. Fuerza \"Siempre\" para leerlo, o \"Nunca\" para respuestas inmediatas.",
},
"en": {
 "settings.model_thinking": "Model reasoning",
 "settings.model_thinking_auto": "Automatic (recommended)",
 "settings.model_thinking_on": "Always (reasoning is shown, slower)",
 "settings.model_thinking_off": "Never (faster answers)",
 "settings.model_thinking_description": "Reasoning is shown collapsed. On local models that reason (qwen3.5:4b) the reasoning consumes the whole budget and leaves the answer empty: there it is turned off automatically. Force \"Always\" to read it, or \"Never\" for immediate answers.",
},
"de": {
 "settings.model_thinking": "Denken des Modells",
 "settings.model_thinking_auto": "Automatisch (empfohlen)",
 "settings.model_thinking_on": "Immer (Denken wird angezeigt, langsamer)",
 "settings.model_thinking_off": "Nie (schnellere Antworten)",
 "settings.model_thinking_description": "Das Denken wird eingeklappt angezeigt. Bei lokalen Modellen, die denken (qwen3.5:4b), verbraucht das Denken das gesamte Budget und laesst die Antwort leer: dort wird es automatisch abgeschaltet. \"Immer\" erzwingen, um es zu lesen, oder \"Nie\" fuer sofortige Antworten.",
},
"fr": {
 "settings.model_thinking": "Raisonnement du modèle",
 "settings.model_thinking_auto": "Automatique (recommandé)",
 "settings.model_thinking_on": "Toujours (le raisonnement est affiché, plus lent)",
 "settings.model_thinking_off": "Jamais (réponses plus rapides)",
 "settings.model_thinking_description": "Le raisonnement est affiché replié. Sur les modèles locaux qui raisonnent (qwen3.5:4b), le raisonnement consomme tout le budget et laisse la réponse vide : il y est désactivé automatiquement. Forcez « Toujours » pour le lire, ou « Jamais » pour des réponses immédiates.",
},
"pt": {
 "settings.model_thinking": "Raciocínio do modelo",
 "settings.model_thinking_auto": "Automático (recomendado)",
 "settings.model_thinking_on": "Sempre (o raciocínio é mostrado, mais lento)",
 "settings.model_thinking_off": "Nunca (respostas mais rápidas)",
 "settings.model_thinking_description": "O raciocínio é mostrado recolhido. Em modelos locais que raciocinam (qwen3.5:4b) o raciocínio consome todo o orçamento e deixa a resposta vazia: ali é desligado automaticamente. Force \"Sempre\" para o ler, ou \"Nunca\" para respostas imediatas.",
},
"ru": {
 "settings.model_thinking": "Рассуждения модели",
 "settings.model_thinking_auto": "Автоматически (рекомендуется)",
 "settings.model_thinking_on": "Всегда (рассуждения показываются, медленнее)",
 "settings.model_thinking_off": "Никогда (быстрые ответы)",
 "settings.model_thinking_description": "Рассуждения показываются свёрнутыми. У локальных моделей с рассуждениями (qwen3.5:4b) рассуждения расходуют весь бюджет и оставляют ответ пустым: там они отключаются автоматически. Выберите «Всегда», чтобы читать их, или «Никогда» для быстрых ответов.",
},
"tr": {
 "settings.model_thinking": "Modelin düşünmesi",
 "settings.model_thinking_auto": "Otomatik (önerilir)",
 "settings.model_thinking_on": "Her zaman (düşünme görünür, daha yavaş)",
 "settings.model_thinking_off": "Hiçbir zaman (daha hızlı yanıtlar)",
 "settings.model_thinking_description": "Düşünme katlanmış olarak gösterilir. Düşünen yerel modellerde (qwen3.5:4b) düşünme tüm bütçeyi tüketir ve yanıtı boş bırakır: orada otomatik olarak kapatılır. Okumak için \"Her zaman\", hızlı yanıtlar için \"Hiçbir zaman\" seçin.",
},
"ja": {
 "settings.model_thinking": "モデルの推論",
 "settings.model_thinking_auto": "自動（推奨）",
 "settings.model_thinking_on": "常に（推論を表示、遅くなります）",
 "settings.model_thinking_off": "なし（応答が速くなります）",
 "settings.model_thinking_description": "推論は折りたたんで表示されます。推論するローカルモデル（qwen3.5:4b）では推論が予算を使い切って応答が空になるため、そこでは自動的に無効になります。推論を読みたい場合は「常に」、即答したい場合は「なし」を選んでください。",
},
"ko": {
 "settings.model_thinking": "모델 사고",
 "settings.model_thinking_auto": "자동 (권장)",
 "settings.model_thinking_on": "항상 (사고가 표시되어 느려집니다)",
 "settings.model_thinking_off": "안 함 (더 빠른 응답)",
 "settings.model_thinking_description": "사고는 접힌 상태로 표시됩니다. 사고하는 로컬 모델(qwen3.5:4b)에서는 사고가 예산을 모두 사용해 응답이 비어 있어 자동으로 꺼집니다. 사고를 읽으려면 \"항상\", 즉시 답을 원하면 \"안 함\"을 선택하세요.",
},
"zh": {
 "settings.model_thinking": "模型推理",
 "settings.model_thinking_auto": "自动（推荐）",
 "settings.model_thinking_on": "始终（显示推理，较慢）",
 "settings.model_thinking_off": "从不（响应更快）",
 "settings.model_thinking_description": "推理内容以折叠形式显示。会推理的本地模型（qwen3.5:4b）的推理会耗尽整个预算，导致回答为空，因此会自动关闭。想阅读推理请选“始终”，想要立即回答请选“从不”。",
},
"ar": {
 "settings.model_thinking": "استدلال النموذج",
 "settings.model_thinking_auto": "تلقائي (موصى به)",
 "settings.model_thinking_on": "دائمًا (يظهر الاستدلال وأبطأ)",
 "settings.model_thinking_off": "أبدًا (ردود أسرع)",
 "settings.model_thinking_description": "يُعرض الاستدلال مطويًا. في النماذج المحلية التي تستدل (qwen3.5:4b) يستهلك الاستدلال كامل الحصة ويترك الرد فارغًا: هناك يُعطَّل تلقائيًا. اختر «دائمًا» لقراءته أو «أبدًا» للردود الفورية.",
},
"hi": {
 "settings.model_thinking": "मॉडल की सोच",
 "settings.model_thinking_auto": "स्वचालित (अनुशंसित)",
 "settings.model_thinking_on": "हमेशा (सोच दिखती है, धीमा)",
 "settings.model_thinking_off": "कभी नहीं (तेज़ उत्तर)",
 "settings.model_thinking_description": "सोच को मोड़कर दिखाया जाता है। सोचने वाले स्थानीय मॉडल (qwen3.5:4b) में सोच पूरा बजट खा जाती है और उत्तर खाली रह जाता है: वहाँ यह अपने आप बंद हो जाती है। सोच पढ़ने के लिए \"हमेशा\", तुरंत उत्तर के लिए \"कभी नहीं\" चुनें।",
},
"id": {
 "settings.model_thinking": "Pemikiran model",
 "settings.model_thinking_auto": "Otomatis (disarankan)",
 "settings.model_thinking_on": "Selalu (pemikiran ditampilkan, lebih lambat)",
 "settings.model_thinking_off": "Tidak pernah (jawaban lebih cepat)",
 "settings.model_thinking_description": "Pemikiran ditampilkan terlipat. Pada model lokal yang berpikir (qwen3.5:4b), pemikiran menghabiskan seluruh anggaran dan menyisakan jawaban kosong: di sana dimatikan otomatis. Pilih \"Selalu\" untuk membacanya, atau \"Tidak pernah\" untuk jawaban instan.",
},
"bn": {
 "settings.model_thinking": "মডেলের চিন্তা",
 "settings.model_thinking_auto": "স্বয়ংক্রিয় (প্রস্তুত)",
 "settings.model_thinking_on": "সবসময় (চিন্তা দেখা যায়, ধীর)",
 "settings.model_thinking_off": "কখনও নয় (দ্রুত উত্তর)",
 "settings.model_thinking_description": "চিন্তা ভাঁজ করে দেখানো হয়। যেসব স্থানীয় মডেল ভাবে (qwen3.5:4b), তাদের চিন্তা পুরো বাজেট খেয়ে ফেলে উত্তর ফাঁকা রেখে দেয়: সেখানে এটি নিজে থেকেই বন্ধ থাকে। পড়তে \"সবসময়\", সঙ্গে সঙ্গে উত্তরের জন্য \"কখনও নয়\" বেছে নিন।",
},
"ta": {
 "settings.model_thinking": "மாதிரியின் சிந்தனை",
 "settings.model_thinking_auto": "தானியங்கு (பரிந்துரைக்கப்படுகிறது)",
 "settings.model_thinking_on": "எப்போதும் (சிந்தனை காட்டப்படும், மெதுவானது)",
 "settings.model_thinking_off": "எப்போதும் இல்லை (வேகமான பதில்கள்)",
 "settings.model_thinking_description": "சிந்தனை மடிந்து காட்டப்படும். சிந்திக்கும் உள்ளூர் மாதிரிகளில் (qwen3.5:4b) சிந்தனை முழு பட்ஜெட்டையும் செலவழித்து விடைகளை காலியாக விட்டுவிடுகிறது: அங்கே இது தானியங்கியாக அணைக்கப்படும். சிந்தனையைப் படிக்க \"எப்போதும்\", உடனடி விடைக்க \"எப்போதும் இல்லை\" என்பதைத் தேர்வு செய்.",
},
"te": {
 "settings.model_thinking": "మోడల్ ఆలోచన",
 "settings.model_thinking_auto": "స్వయంచాలకంగా (సిఫార్సు చేసినట్లు)",
 "settings.model_thinking_on": "ఎప్పుడూ (ఆలోచన కనిపిస్తుంది, నెమ్మైనది)",
 "settings.model_thinking_off": "ఎప్పుడూ కాదు (వేగవంతమైన సమాధానాలు)",
 "settings.model_thinking_description": "ఆలోచన ముడిచి చూపబడుతుంది. ఆలోచించే స్థానిక మోడల్స్‌లో (qwen3.5:4b) ఆలోచన మొత్తం బడ్జెట్‌ను వినియోగించి సమాధానాన్ని ఖాళీగా వదిలేస్తుంది: అక్కడ అది స్వయంగా ఆఫ్ అవుతుంది. చదవడానికి \"ఎప్పుడూ\", వెంటనే సమాధానాల కోసం \"ఎప్పుడూ కాదు\" ఎంచుకోండి.",
},
"ur": {
 "settings.model_thinking": "ماڈل کی سوچ",
 "settings.model_thinking_auto": "خودکار (تجویز کردہ گیا)",
 "settings.model_thinking_on": "ہمیشہ (سوچ دکھائی جاتی ہے، سست)",
 "settings.model_thinking_off": "کبھی نہیں (تیز جواب)",
 "settings.model_thinking_description": "سوچ کو موڑ کر دکھایا جاتا ہے۔ سوچنے والے مقامی ماڈلز (qwen3.5:4b) میں سوچ پورے بجٹ کو کھا جاتی ہے اور جواب خالی رہ جاتا ہے: وہاں یہ خودکار طور پر بند ہو جاتا ہے۔ پڑھنے کے لیے \"ہمیشہ\"، فوری جواب کے لیے \"کبھی نہیں\" منتخب کریں۔",
},
"mr": {
 "settings.model_thinking": "मॉडेलचा विचार",
 "settings.model_thinking_auto": "स्वयं (शिफारस केलेले)",
 "settings.model_thinking_on": "नेहमी (विचार दिसतो, हळू)",
 "settings.model_thinking_off": "कधीही नाही (जलद उत्तरे)",
 "settings.model_thinking_description": "विचार折叠 केलेल्या पद्धतीने दाखवला जातो. विचार करणार्या स्थानिक मॉडेलमध्ये (qwen3.5:4b) विचार संपूर्ण बजेट खाऊन उत्तर रिकामे ठेवते: तिथे ते आपोआप बंद होते. वाचण्यासाठी \"नेहमी\", लवकर उत्तरासाठी \"कधीही नाही\" निवडा.",
},
"pa": {
 "settings.model_thinking": "ਮਾਡਲ ਦਾ ਸੋਚ",
 "settings.model_thinking_auto": "ਆਪੇ ਆਪ (ਸਿਫ਼ਾਰਸ਼ ਕੀਤੀ)",
 "settings.model_thinking_on": "ਹਮੇਸ਼ਾ (ਸੋਚ ਦਿਸਦੀ ਹੈ, ਹੌਲੀ)",
 "settings.model_thinking_off": "ਕਦੇ ਨਹੀਂ (ਤੇਜ਼ ਜਵਾਬ)",
 "settings.model_thinking_description": "ਸੋਚ ਮੁੜੇਂ ਬਾਂਧ ਕੇ ਦਿਸਾਈ ਜਾਂਦੀ ਹੈ। ਸੋਚਣ ਵਾਲੇ ਸਥਾਨਕ ਮਾਡਲਾਂ (qwen3.5:4b) ਵਿੱਚ ਸੋਚ ਪੂਰਾ ਬਜਟ ਵਰਤ ਲੈ ਜਾਂਦੀ ਹੈ ਅਤੇ ਜਵਾਬ ਖਾਲੀ ਰਹਿ ਜਾਂਦਾ ਹੈ: ਉੱਥੇ ਇਹ ਆਪੇ ਆਪ ਬੰਦ ਹੁੰਦੀ ਹੈ। ਪੜ੍ਹਨ ਲਈ \"ਹਮੇਸ਼ਾ\", ਤੁਰੰਤ ਜਵਾਬ ਲਈ \"ਕਦੇ ਨਹੀਂ\" ਚੁਣੋ।",
},
"qu": {
 "settings.model_thinking": "Rikuchiq yuyaynin",
 "settings.model_thinking_auto": "Kikinmanta (munasqa)",
 "settings.model_thinking_on": "Sapanamanta (rikuchiy rikuchisqa, unay rikuchimanta)",
 "settings.model_thinking_off": "Mana rayku (kuyuy rikuchimanta)",
 "settings.model_thinking_description": "Rikuchiy nisqchasqa rikuchimanta rikuchisqa. Rikuchiq markakuna (qwen3.5:4b) pi rikuchiy llapan pachata rantinkamaqa, chaymanta rikuchisqa ch'ullak rikuchimanta: chaypi may kikinmanta apagadasqa. Rikuchiyta yachaykunapaq \"Sapanamanta\", utaq kuyuy rikuchimanta rikuchikunapaq \"Mana rayku\" akllay.",
},
"vi": {
 "settings.model_thinking": "Suy luận của mô hình",
 "settings.model_thinking_auto": "Tự động (khuyến nghị)",
 "settings.model_thinking_on": "Luôn luôn (hiển thị suy luận, chậm hơn)",
 "settings.model_thinking_off": "Không bao giờ (trả lời nhanh hơn)",
 "settings.model_thinking_description": "Suy luận được hiển thị ở dạng thu gọn. Với các mô hình cục bộ có suy luận (qwen3.5:4b), suy luận dùng hết ngân sách và để lại câu trả lời trống: ở đó nó được tắt tự động. Hãy chọn \"Luôn luôn\" để đọc suy luận, hoặc \"Không bao giờ\" để có câu trả lời ngay lập tức.",
},
"ay": {
 "settings.model_thinking": "Markan s nukha",
 "settings.model_thinking_auto": "Qullaw rimaykama (misk'arichisqa)",
 "settings.model_thinking_on": "Wiñapiki (nukha rikuchisqa, unay rikuchisqa)",
 "settings.model_thinking_off": "Mana raykullchu (kullaw achakusqa rikuchiy)",
 "settings.model_thinking_description": "Nukha q'umpta rikuchisqa. Ullanpina markakunapi (qwen3.5:4b) nukha llapan yachayta apichisqa, chaymanta rikuchiy ch'ullak rikuchisqa: chaypi kikinmanta apagadasqa. Nukhat ari yachaytaq \"Wiñapiki\", utaq kullaw rikuchiytaq \"Mana raykullchu\" akllay.",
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

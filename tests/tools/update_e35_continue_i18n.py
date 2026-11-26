#!/usr/bin/env python3
"""
Anade las claves de la ronda E35 en los 22 idiomas.

Nuevas:
  chat.continue_response   (boton del aviso de respuesta incompleta)
  chat.continue_prompt     (lo que se le pide al modelo para que continue)
  chat.continue_busy       (ya hay un turno en marcha)
  chat.continue_failed     (no se pudo continuar)
  chat.continue_response_hint (ayuda del boton: respeta el interruptor)
"""
import collections
import json
import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))

T = {
"es": {
 "chat.continue_response": "Continuar",
 "chat.continue_prompt": "Continúa tu respuesta anterior exactamente donde se cortó, sin repetir lo ya escrito.",
 "chat.continue_busy": "Ya hay una respuesta en marcha: espera a que termine.",
 "chat.continue_failed": "No se pudo continuar la respuesta.",
 "chat.continue_response_hint": "Continúa la respuesta donde se cortó. Se respeta el nivel de razonamiento que tengas elegido en este chat.",
},
"en": {
 "chat.continue_response": "Continue",
 "chat.continue_prompt": "Continue your previous answer exactly where it was cut off, without repeating what you already wrote.",
 "chat.continue_busy": "A response is already in progress: wait for it to finish.",
 "chat.continue_failed": "The response could not be continued.",
 "chat.continue_response_hint": "Continues the answer where it was cut off. It follows the reasoning level you have chosen for this chat.",
},
"ar": {
 "chat.continue_response": "متابعة",
 "chat.continue_prompt": "أكمل إجابتك السابقة من النقطة التي توقفت عندها بالضبط، دون إعادة ما كتبته.",
 "chat.continue_busy": "هناك رد قيد التقدم: انتظر حتى ينتهي.",
 "chat.continue_failed": "تعذّرت متابعة الرد.",
 "chat.continue_response_hint": "يكمل الإجابة من حيث توقفت، ويحترم مستوى التفكير المختار في هذه المحادثة.",
},
"ay": {
 "chat.continue_response": "Kachamañ chayta",
 "chat.continue_prompt": "Chaymanta qichaykipas, may chaymanta qichaykita qichayta, mana chaymanta ruraykipas.",
 "chat.continue_busy": "Kachamañ icha kaqlla rikuchisqa: suyuchiy manaraq tukuy.",
 "chat.continue_failed": "Mana kachamañ qichayta atiñ.",
 "chat.continue_response_hint": "Chayta chaymanta kachamañ qichayta, may chaypi akllasqa yachayta rikuchin.",
},
"bn": {
 "chat.continue_response": "চালিয়ে যান",
 "chat.continue_prompt": "আগের উত্তর যেখানে থেমে গিয়েছিল ঠিক সেখান থেকেই চালিয়ে যান, আগে যা লিখেছেন তা পুনরায় লিখবেন না।",
 "chat.continue_busy": "একটি উত্তর চলছে: শেষ হওয়া পর্যন্ত অপেক্ষা করুন।",
 "chat.continue_failed": "উত্তর চালিয়ে যাওয়া যায়নি।",
 "chat.continue_response_hint": "যেখানে থেমে গিয়েছিল সেখান থেকেই উত্তর চালিয়ে যায় এবং এই চ্যাটে বেছে নেওয়া যুক্তির স্তর মেনে চলে।",
},
"de": {
 "chat.continue_response": "Fortsetzen",
 "chat.continue_prompt": "Setze deine vorherige Antwort genau dort fort, wo sie abgeschnitten wurde, ohne das bereits Geschriebene zu wiederholen.",
 "chat.continue_busy": "Es läuft bereits eine Antwort: warte, bis sie fertig ist.",
 "chat.continue_failed": "Die Antwort konnte nicht fortgesetzt werden.",
 "chat.continue_response_hint": "Setzt die Antwort dort fort, wo sie abgeschnitten wurde. Es gilt die für diesen Chat gewählte Denkstufe.",
},
"fr": {
 "chat.continue_response": "Continuer",
 "chat.continue_prompt": "Poursuis ta réponse précédente exactement là où elle a été coupée, sans répéter ce que tu as déjà écrit.",
 "chat.continue_busy": "Une réponse est déjà en cours : attends qu'elle se termine.",
 "chat.continue_failed": "La réponse n'a pas pu être poursuivie.",
 "chat.continue_response_hint": "Poursuit la réponse là où elle a été coupée. Il respecte le niveau de raisonnement choisi pour cette conversation.",
},
"hi": {
 "chat.continue_response": "जारी रखें",
 "chat.continue_prompt": "अपने पिछले उत्तर को ठीक वहीं से जारी रखें जहाँ वह कटा था, जो लिख चुके हैं उसे दोहराए बिना।",
 "chat.continue_busy": "एक उत्तर पहले से चल रहा है: समाप्त होने तक प्रतीक्षा करें।",
 "chat.continue_failed": "उत्तर जारी रखा नहीं जा सका।",
 "chat.continue_response_hint": "उत्तर वहीं से जारी रखता है जहाँ वह कटा था, और इस चैट में चुना गया तर्क स्तर मानता है।",
},
"id": {
 "chat.continue_response": "Lanjutkan",
 "chat.continue_prompt": "Lanjutkan jawaban sebelumnya tepat dari tempat yang terpotong, tanpa mengulang apa yang sudah ditulis.",
 "chat.continue_busy": "Ada jawaban yang sedang berjalan: tunggu sampai selesai.",
 "chat.continue_failed": "Jawaban tidak dapat dilanjutkan.",
 "chat.continue_response_hint": "Melanjutkan jawaban dari tempat yang terpotong, dan mengikuti level penalaran yang dipilih untuk obrolan ini.",
},
"ja": {
 "chat.continue_response": "続きを書く",
 "chat.continue_prompt": "先ほどの回答が切れた地点から、書いた部分を繰り返さずに続けてください。",
 "chat.continue_busy": "回答が進行中です。完了までお待ちください。",
 "chat.continue_failed": "回答を続けられませんでした。",
 "chat.continue_response_hint": "切れた地点から回答を続けます。このチャットで選んだ推論のレベルに従います。",
},
"ko": {
 "chat.continue_response": "이어서 쓰기",
 "chat.continue_prompt": "이전 답변이 끊긴 지점부터 이미 쓴 내용을 반복하지 않고 이어서 작성하세요.",
 "chat.continue_busy": "답변이 진행 중입니다: 끝날 때까지 기다려 주세요.",
 "chat.continue_failed": "답변을 이어 쓸 수 없습니다.",
 "chat.continue_response_hint": "답변이 끊긴 지점부터 이어 쓰며, 이 채팅에서 선택한 추론 수준을 따릅니다.",
},
"mr": {
 "chat.continue_response": "पुढे चालू",
 "chat.continue_prompt": "तुमच्या आधीच्या उत्तराच्या ठिकाणेपासून, आधीच लिहिलेले न दोहरावता पुढे लिहा.",
 "chat.continue_busy": "एक उत्तर सुरू आहे: ते पूर्ण होईपर्यंत थांबा.",
 "chat.continue_failed": "उत्तर पुढे चालू करता आले नाही.",
 "chat.continue_response_hint": "उत्तर जेथे थांबले तेथून पुढे चालू करते आणि या चॅटमधील निवडलेला विचार स्तर पाळते.",
},
"pa": {
 "chat.continue_response": "ਅੱਗੇ ਲਿਖੋ",
 "chat.continue_prompt": "ਆਪਣੇ ਪਿਛਲੇ ਜਵਾਬ ਨੂੰ ਉੱਥੇ ਹੀ ਤੋੜੋ ਜਿੱਥੇ ਉਹ ਕੱਟਿਆ ਗਿਆ ਸੀ, ਪਹਿਲਾਂ ਲਿਖੀ ਗਈ ਗੱਲ ਦੁਹਰਾਉਣ ਬਿਨਾਂ।",
 "chat.continue_busy": "ਇੱਕ ਜਵਾਬ ਚੱਲ ਰਿਹਾ ਹੈ: ਮੁੱਕ ਹੋਣ ਤੱਕ ਰੁਕੋ।",
 "chat.continue_failed": "ਜਵਾਬ ਅੱਗੇ ਨਹੀਂ ਲਿਖਿਆ ਜਾ ਸਕਿਆ।",
 "chat.continue_response_hint": "ਜਵਾਬ ਉੱਥੇ ਹੀ ਅੱਗੇ ਲਿਖਦਾ ਹੈ ਜਿੱਥੇ ਉਹ ਕੱਟਿਆ ਗਿਆ ਸੀ, ਅਤੇ ਇਸ ਚੈਟ ਵਿੱਚ ਚੁਣੀ ਗਈ ਸੋਚ ਪੱਧਰ ਮੰਨਦਾ ਹੈ।",
},
"pt": {
 "chat.continue_response": "Continuar",
 "chat.continue_prompt": "Continue a sua resposta anterior exatamente onde ela foi cortada, sem repetir o que já escreveu.",
 "chat.continue_busy": "Já há uma resposta em curso: aguarde que termine.",
 "chat.continue_failed": "Não foi possível continuar a resposta.",
 "chat.continue_response_hint": "Continua a resposta onde ela foi cortada e respeita o nível de raciocínio escolhido para esta conversa.",
},
"qu": {
 "chat.continue_response": "Kachamañ chayta",
 "chat.continue_prompt": "Chaymanta qichaykipas, may chaymanta qichaykita qichayta, mana chaymanta ruraykipas.",
 "chat.continue_busy": "Kachamañ icha kaqlla rikuchisqa: suyuchiy manaraq tukuy.",
 "chat.continue_failed": "Mana kachamañ qichayta atiñ.",
 "chat.continue_response_hint": "Chayta chaymanta kachamañ qichayta, may chaypi akllasqa yachayta rikuchin.",
},
"ru": {
 "chat.continue_response": "Продолжить",
 "chat.continue_prompt": "Продолжи предыдущий ответ ровно с того места, где он оборвался, не повторяя уже написанное.",
 "chat.continue_busy": "Ответ уже выполняется: дождитесь его окончания.",
 "chat.continue_failed": "Не удалось продолжить ответ.",
 "chat.continue_response_hint": "Продолжает ответ с того места, где он оборвался, и учитывает выбранный для этого чата уровень размышления.",
},
"ta": {
 "chat.continue_response": "தொடரவும்",
 "chat.continue_prompt": "உங்கள் முந்தைய பதிலை அது வெட்டப்பட்ட இடத்திலிருந்தே, எழுதியதைத் திரளாமல் தொடரவும்.",
 "chat.continue_busy": "ஒரு பதில் நடக்கிறது: முடியும் வரை காத்திருங்கள்.",
 "chat.continue_failed": "பதிலைத் தொடர முடியவில்லை.",
 "chat.continue_response_hint": "வெட்டப்பட்ட இடத்திலிருந்து பதிலைத் தொடர்கிறது; இந்த அறைவுக்குத் தேர்ந்தெடுத்த சிந்தனை நிலையைப் பின்பற்றுகிறது.",
},
"te": {
 "chat.continue_response": "కొనసాగించు",
 "chat.continue_prompt": "మీ మునుపటి సమాధానాన్ని అది కత్తిరబడిన స్థానం నుండే, ఇప్పటికే రాసినదాన్ని పునరావృతం చేయకుండా కొనసాగించండి.",
 "chat.continue_busy": "ఒక సమాధానం కొనసాగుతోంది: పూర్తయ్యే వరకు వేచి ఉండండి.",
 "chat.continue_failed": "సమాధానాన్ని కొనసాగించలేకపోయాము.",
 "chat.continue_response_hint": "సమాధానం కత్తిరబడిన స్థానం నుండే కొనసాగిస్తుంది; ఈ చాట్‌లో ఎంచుకున్న ఆలోచనా స్థాయిని అనుసరిస్తుంది.",
},
"tr": {
 "chat.continue_response": "Devam et",
 "chat.continue_prompt": "Önceki yanıtını, kesildiği yerden ve daha önce yazdıklarını tekrarlamadan devam ettir.",
 "chat.continue_busy": "Zaten bir yanıt sürüyor: bitmesini bekleyin.",
 "chat.continue_failed": "Yanıt sürdürülemedi.",
 "chat.continue_response_hint": "Yanıtı kesildiği yerden sürdürür ve bu sohbet için seçtiğiniz akıl yürütme düzeyine uyar.",
},
"ur": {
 "chat.continue_response": "جاری رکھیں",
 "chat.continue_prompt": "اپنے پچھلے جواب کو اُسی جگہ سے جاری رکھیں جہاں سے کٹا گیا تھا، بغیر پہلے لکھی گئی بات دہرائے۔",
 "chat.continue_busy": "ایک جواب جاری ہے: ختم ہونے تک انتظار کریں۔",
 "chat.continue_failed": "جواب جاری نہیں کیا جا سکا۔",
 "chat.continue_response_hint": "جواب اُسی جگہ سے جاری رکھتا ہے اور اس چیٹ میں منتخب کردہ سوچ کا درجہ مانتا ہے۔",
},
"vi": {
 "chat.continue_response": "Tiếp tục",
 "chat.continue_prompt": "Tiếp tục câu trả lời trước của bạn đúng từ chỗ bị cắt, mà không lặp lại phần đã viết.",
 "chat.continue_busy": "Đang có một câu trả lời chạy: hãy đợi nó xong.",
 "chat.continue_failed": "Không thể tiếp tục câu trả lời.",
 "chat.continue_response_hint": "Tiếp tục câu trả lời từ chỗ bị cắt và tuân theo mức suy luận bạn đã chọn cho cuộc trò chuyện này.",
},
"zh": {
 "chat.continue_response": "继续",
 "chat.continue_prompt": "从上次被截断的地方继续写完你的回答，不要重复已经写过的内容。",
 "chat.continue_busy": "已有回答正在进行中：请等待它结束。",
 "chat.continue_failed": "无法继续该回答。",
 "chat.continue_response_hint": "从被截断处继续回答，并遵循你在此聊天中选择的推理级别。",
},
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

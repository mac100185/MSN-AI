#!/usr/bin/env python3
"""
Anade y actualiza las claves de la ronda E34 en los 22 idiomas.

Nuevas:
  settings.reasoning_effort_scope_all     (nota: los niveles solo se aplican
                                           a los modelos que los admiten)
  settings.reasoning_effort_scope_some    (nota: niveles que si se admiten)
  settings.reasoning_effort_scope_none    (nota: ningun modelo admite niveles)
  settings.reasoning_effort_reset         (aviso: el nivel general se limpio)
  chat.reasoning_effort_level_ignored_short  (marca en el selector: no lo
                                           respeta)
  chat.reasoning_effort_general_not_admitted (titulo: el nivel general no le
                                           sirve a este modelo)

Corregidas:
  chat.reasoning_effort_no_levels    (qu tenia texto en chino)
  chat.reasoning_effort_only_on_off  (qu tenia texto en chino)
"""
import collections
import json
import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))

T = {
"es": {
 "settings.reasoning_effort_scope_all": "Los niveles solo se aplican a los modelos que los admiten.",
 "settings.reasoning_effort_scope_some": "Niveles que admiten tus modelos: {levels}",
 "settings.reasoning_effort_scope_none": "Ninguno de tus modelos admite niveles: el razonamiento solo se enciende o se apaga.",
 "settings.reasoning_effort_reset": "El nivel «{level}» ya no lo admite ningún modelo: se ha vuelto a «sin nivel».",
 "chat.reasoning_effort_level_ignored_short": "no lo respeta",
 "chat.reasoning_effort_general_not_admitted": "{model} no admite el nivel general «{level}»: aquí se usa «sin nivel».",
},
"en": {
 "settings.reasoning_effort_scope_all": "Levels only apply to the models that support them.",
 "settings.reasoning_effort_scope_some": "Levels supported by your models: {levels}",
 "settings.reasoning_effort_scope_none": "None of your models support levels: reasoning can only be switched on or off.",
 "settings.reasoning_effort_reset": "The «{level}» level is no longer supported by any model: it has been reset to «no level».",
 "chat.reasoning_effort_level_ignored_short": "ignored",
 "chat.reasoning_effort_general_not_admitted": "{model} does not support the general level «{level}»: «no level» is used here.",
},
"ar": {
 "settings.reasoning_effort_scope_all": "لا تُطبَّق المستويات إلا على النماذج التي تدعمها.",
 "settings.reasoning_effort_scope_some": "المستويات التي تدعمها نماذجك: {levels}",
 "settings.reasoning_effort_scope_none": "لا يدعم أي من نماذجك المستويات: يمكن تشغيل التفكير أو إيقافه فقط.",
 "settings.reasoning_effort_reset": "لم يعد أي نموذج يدعم المستوى «{level}»: أُعيد إلى «بلا مستوى».",
 "chat.reasoning_effort_level_ignored_short": "يتجاهله",
 "chat.reasoning_effort_general_not_admitted": "{model} لا يدعم المستوى العام «{level}»: يُستخدم «بلا مستوى» هنا.",
},
"ay": {
 "settings.reasoning_effort_scope_all": "Kullakaypi llamk'achisqa kullaka yachaykullata qichay qichanta rikuchisqa llapanmantaw mana apachisqachu.",
 "settings.reasoning_effort_scope_some": "Kullakayniklla yachaykullata qichan: {levels}",
 "settings.reasoning_effort_scope_none": "Kullakayniklla mana yachaykullata qichan: llamk'achisqa llamk'achiyata utaq tinkichiyata llamk'achisqallatipas.",
 "settings.reasoning_effort_reset": "Kullaka «{level}» mana achka llapanmantaw mana qichan chayta: mana kullakaspa ruwarpas.",
 "chat.reasoning_effort_level_ignored_short": "mana qichan",
 "chat.reasoning_effort_general_not_admitted": "{model} mana qichan llapan kullakata «{level}»: kaypi mana kullaka llamk'achisqa.",
},
"bn": {
 "settings.reasoning_effort_scope_all": "স্তরগুলো কেবল সেই মডেলেই প্রযোজ্য যেগুলো সেগুলোকে সমর্থন করে।",
 "settings.reasoning_effort_scope_some": "আপনার মডেল সমর্থিত স্তর: {levels}",
 "settings.reasoning_effort_scope_none": "আপনার কোনো মডেল স্তর সমর্থন করে না: যুক্তি শুধু চালু বা বন্ধ করা যায়।",
 "settings.reasoning_effort_reset": "«{level}» স্তরটি আর কোনো মডেল সমর্থন করে না: এটি «স্তরহীন»-এ ফিরিয়ে আনা হয়েছে।",
 "chat.reasoning_effort_level_ignored_short": "উপেক্ষা করে",
 "chat.reasoning_effort_general_not_admitted": "{model} সাধারণ স্তর «{level}» সমর্থন করে না: এখানে «স্তরহীন» ব্যবহার হয়।",
},
"de": {
 "settings.reasoning_effort_scope_all": "Stufen werden nur bei den Modellen angewendet, die sie unterstützen.",
 "settings.reasoning_effort_scope_some": "Von deinen Modellen unterstützte Stufen: {levels}",
 "settings.reasoning_effort_scope_none": "Keines deiner Modelle unterstützt Stufen: Das Reasoning kann nur ein- oder ausgeschaltet werden.",
 "settings.reasoning_effort_reset": "Die Stufe «{level}» wird von keinem Modell mehr unterstützt: zurückgesetzt auf «keine Stufe».",
 "chat.reasoning_effort_level_ignored_short": "ignoriert",
 "chat.reasoning_effort_general_not_admitted": "{model} unterstützt die allgemeine Stufe «{level}» nicht: hier gilt «keine Stufe».",
},
"fr": {
 "settings.reasoning_effort_scope_all": "Les niveaux ne s'appliquent qu'aux modèles qui les prennent en charge.",
 "settings.reasoning_effort_scope_some": "Niveaux pris en charge par vos modèles : {levels}",
 "settings.reasoning_effort_scope_none": "Aucun de vos modèles ne prend en charge les niveaux : le raisonnement ne peut être qu'activé ou désactivé.",
 "settings.reasoning_effort_reset": "Le niveau « {level} » n'est plus pris en charge par aucun modèle : retour à « aucun niveau ».",
 "chat.reasoning_effort_level_ignored_short": "ignoré",
 "chat.reasoning_effort_general_not_admitted": "{model} ne prend pas en charge le niveau général « {level} » : « aucun niveau » est utilisé ici.",
},
"hi": {
 "settings.reasoning_effort_scope_all": "स्तर केवल उन मॉडल पर लागू होते हैं जो उन्हें समर्थित करते हैं।",
 "settings.reasoning_effort_scope_some": "आपके मॉडल द्वारा समर्थित स्तर: {levels}",
 "settings.reasoning_effort_scope_none": "आपका कोई भी मॉडल स्तर समर्थित नहीं करता: तर्क केवल चालू या बंद किया जा सकता है।",
 "settings.reasoning_effort_reset": "«{level}» स्तर अब किसी मॉडल द्वारा समर्थित नहीं है: इसे «स्तर रहित» पर रीसेट कर दिया गया।",
 "chat.reasoning_effort_level_ignored_short": "अनदेखा करता है",
 "chat.reasoning_effort_general_not_admitted": "{model} सामान्य स्तर «{level}» स्वीकार नहीं करता: यहाँ «स्तर रहित» उपयोग होता है।",
},
"id": {
 "settings.reasoning_effort_scope_all": "Level hanya berlaku pada model yang mendukungnya.",
 "settings.reasoning_effort_scope_some": "Level yang didukung model Anda: {levels}",
 "settings.reasoning_effort_scope_none": "Tidak ada model Anda yang mendukung level: penalaran hanya bisa dinyalakan atau dimatikan.",
 "settings.reasoning_effort_reset": "Level «{level}» tidak lagi didukung model mana pun: sudah disetel ulang ke «tanpa level».",
 "chat.reasoning_effort_level_ignored_short": "diabaikan",
 "chat.reasoning_effort_general_not_admitted": "{model} tidak mendukung level umum «{level}»: di sini dipakai «tanpa level».",
},
"ja": {
 "settings.reasoning_effort_scope_all": "レベルは対応しているモデルにのみ適用されます。",
 "settings.reasoning_effort_scope_some": "モデルが対応しているレベル: {levels}",
 "settings.reasoning_effort_scope_none": "どのモデルもレベルに対応していません: 推論は有効／無効のみ切り替えられます。",
 "settings.reasoning_effort_reset": "レベル「{level}」はどのモデルも対応しなくなりました: 「レベルなし」に戻しました。",
 "chat.reasoning_effort_level_ignored_short": "無視される",
 "chat.reasoning_effort_general_not_admitted": "{model} は一般レベル「{level}」に対応していません: ここでは「レベルなし」を使います。",
},
"ko": {
 "settings.reasoning_effort_scope_all": "레벨은 이를 지원하는 모델에만 적용됩니다.",
 "settings.reasoning_effort_scope_some": "모델이 지원하는 레벨: {levels}",
 "settings.reasoning_effort_scope_none": "어떤 모델도 레벨을 지원하지 않습니다: 추론은 켜거나 끌 수만 있습니다.",
 "settings.reasoning_effort_reset": "«{level}» 레벨을 지원하는 모델이 없습니다: «레벨 없음»으로 되돌렸습니다.",
 "chat.reasoning_effort_level_ignored_short": "무시됨",
 "chat.reasoning_effort_general_not_admitted": "{model}은(는) 일반 레벨 «{level}»을 지원하지 않습니다: 여기서는 «레벨 없음»을 사용합니다.",
},
"mr": {
 "settings.reasoning_effort_scope_all": "पातळी फक्त त्या मॉडेलवर लागू होते जे ती समर्थित करतात.",
 "settings.reasoning_effort_scope_some": "तुमच्या मॉडेलांनी समर्थित पातळी: {levels}",
 "settings.reasoning_effort_scope_none": "तुमच्या कोणत्याही मॉडेलमध्ये पातळी समर्थित नाहीत: विचार करणे फक्त चालू किंवा बंद करता येते.",
 "settings.reasoning_effort_reset": "«{level}» पातळी आता कोणत्याही मॉडेलकडून समर्थित नाही: ती «पातळीशिवाय» केले आहे.",
 "chat.reasoning_effort_level_ignored_short": "दुर्लक्ष करते",
 "chat.reasoning_effort_general_not_admitted": "{model} सामान्य पातळी «{level}» स्वीकारत नाही: येथे «पातळीशिवाय» वापरले जाते.",
},
"pa": {
 "settings.reasoning_effort_scope_all": "ਪੱਧਰ ਸਿਰਫ਼ ਉਨ੍ਹਾਂ ਮਾਡਲਾਂ ਵਿੱਚ ਲਾਗੂ ਹੁੰਦੇ ਹਨ ਜੋ ਉਹਨ੍ਹਾਂ ਨੂੰ ਸਹਿਰਦ ਕਰਦੇ ਹਨ।",
 "settings.reasoning_effort_scope_some": "ਤੁਹਾਡੇ ਮਾਡਲ ਸਹਿਰਦ ਕਰਦੇ ਪੱਧਰ: {levels}",
 "settings.reasoning_effort_scope_none": "ਤੁਹਾਡੇ ਕੋਈ ਵੀ ਮਾਡਲ ਪੱਧਰ ਸਹਿਰਦ ਨਹੀਂ ਕਰਦਾ: ਸੋਚ ਸਿਰਫ਼ ਚਾਲੂ ਜਾਂ ਬੰਦ ਕੀਤਾ ਜਾ ਸਕਦਾ ਹੈ।",
 "settings.reasoning_effort_reset": "«{level}» ਪੱਧਰ ਹੁਣ ਕਿਸੇ ਮਾਡਲ ਦੁਆਰਾ ਸਹਿਰਦ ਨਹੀਂ: ਇਹ «ਬਿਨਾਂ ਪੱਧਰ» ਵੱਲ ਮੋੜ ਸੈਟ ਕਰ ਦਿੱਤਾ ਗਿਆ ਹੈ।",
 "chat.reasoning_effort_level_ignored_short": "ਨਜਿਰਤਾ ਹੈ",
 "chat.reasoning_effort_general_not_admitted": "{model} ਆਮ ਪੱਧਰ «{level}» ਸਹਿਰਦ ਨਹੀਂ ਕਰਦਾ: ਇੱਥੇ «ਬਿਨਾਂ ਪੱਧਰ» ਵਰਤਿਆ ਜਾਂਦਾ ਹੈ।",
},
"pt": {
 "settings.reasoning_effort_scope_all": "Os níveis só se aplicam aos modelos que os suportam.",
 "settings.reasoning_effort_scope_some": "Níveis suportados pelos seus modelos: {levels}",
 "settings.reasoning_effort_scope_none": "Nenhum dos seus modelos suporta níveis: o raciocínio só pode ser ligado ou desligado.",
 "settings.reasoning_effort_reset": "O nível «{level}» já não é suportado por nenhum modelo: voltou a «sem nível».",
 "chat.reasoning_effort_level_ignored_short": "ignorado",
 "chat.reasoning_effort_general_not_admitted": "{model} não suporta o nível geral «{level}»: aqui usa-se «sem nível».",
},
"qu": {
 "settings.reasoning_effort_scope_all": "Kay niy hina rikuchiqkunaqa llapanmanta apachisqachu.",
 "settings.reasoning_effort_scope_some": "Kay rikuchiqkuna llapanmanta apachisqakuna: {levels}",
 "settings.reasoning_effort_scope_none": "Llapanmi mana rikuchiqkunaqa mana apachisqachu: yuyayninata llamk'achiyata utaq tinkichiyatanam llamk'achisqallatipas.",
 "settings.reasoning_effort_reset": "«{level}» rikuchiqkuna mana apachisqachu chaymanta: «mana rikuchiq» nisqaman kutikipas.",
 "chat.reasoning_effort_level_ignored_short": "mana qichan",
 "chat.reasoning_effort_general_not_admitted": "{model} mana apachisqachu «{level}» nisqanta: kaypi «mana rikuchiq» nisqawan apachisqa.",
 "chat.reasoning_effort_no_levels": "{model} mana rikuchiqta apachiyta: llamk'achiyata utaq tinkichiyatam llamk'achisqallatipas.",
 "chat.reasoning_effort_only_on_off": "{model} llamk'achiyata utaq tinkichiyatam llamk'achisqallatipas.",
},
"ru": {
 "settings.reasoning_effort_scope_all": "Уровни применяются только к моделям, которые их поддерживают.",
 "settings.reasoning_effort_scope_some": "Уровни, поддерживаемые вашими моделями: {levels}",
 "settings.reasoning_effort_scope_none": "Ни одна из ваших моделей не поддерживает уровни: рассуждение можно только включить или выключить.",
 "settings.reasoning_effort_reset": "Уровень «{level}» больше не поддерживается ни одной моделью: сброшено в «без уровня».",
 "chat.reasoning_effort_level_ignored_short": "не учитывает",
 "chat.reasoning_effort_general_not_admitted": "{model} не поддерживает общий уровень «{level}»: здесь используется «без уровня».",
},
"ta": {
 "settings.reasoning_effort_scope_all": "நிலைகள் அதை ஆதரிக்கும் மாதிரிகளில் மட்டுமே பயன்படும்.",
 "settings.reasoning_effort_scope_some": "உங்கள் மாதிரிகள் ஆதரிக்கும் நிலைகள்: {levels}",
 "settings.reasoning_effort_scope_none": "உங்கள் எந்த மாதிரியும் நிலைகளை ஏற்காது: சிந்திப்பை இயக்கவோ அணையவோ மட்டுமே செய்யலாம்.",
 "settings.reasoning_effort_reset": "«{level}» நிலையை இனி எந்த மாதிரியும் ஏற்காது: «நிலை இல்லை» என மீட்டமைக்கப்பட்டது.",
 "chat.reasoning_effort_level_ignored_short": "புறக்கணிக்கிறது",
 "chat.reasoning_effort_general_not_admitted": "{model} பொதுவான «{level}» நிலையை ஏற்காது: இங்கே «நிலை இல்லை» பயன்படுத்தப்படுகிறது.",
},
"te": {
 "settings.reasoning_effort_scope_all": "స్థాయులు దానిని అందుకునే మోడల్లో మాత్రమే వర్తిస్తాయి.",
 "settings.reasoning_effort_scope_some": "మీ మోడలు అందుకునే స్థాయులు: {levels}",
 "settings.reasoning_effort_scope_none": "మీ ఏ మోడల్ స్థాయులను అందుకుంటుంది: ఆలోచన ఆన్ లేదా ఆఫ్ మాత్రమే.",
 "settings.reasoning_effort_reset": "«{level}» స్థాయిని ఇకపై ఏ మోడల్ అందుకుంటుంది: «స్థాయి లేకుండా»కు రీసెట్ చేయబడింది.",
 "chat.reasoning_effort_level_ignored_short": "విస్మరిస్తుంది",
 "chat.reasoning_effort_general_not_admitted": "{model} సాధారణ «{level}» స్థాయిని అందుకుంటుంది: ఇక్కడ «స్థాయి లేకుండా» ఉపయోగిస్తారు.",
},
"tr": {
 "settings.reasoning_effort_scope_all": "Seviyeler yalnızca destekleyen modellerde uygulanır.",
 "settings.reasoning_effort_scope_some": "Modellerinizin desteklediği seviyeler: {levels}",
 "settings.reasoning_effort_scope_none": "Modellerinizin hiçbiri seviyeleri desteklemiyor: akıl yürütme yalnızca açılıp kapatılabilir.",
 "settings.reasoning_effort_reset": "«{level}» seviyesini artık hiçbir model desteklemiyor: «seviyesiz» durumuna sıfırlandı.",
 "chat.reasoning_effort_level_ignored_short": "yok sayılır",
 "chat.reasoning_effort_general_not_admitted": "{model} genel «{level}» seviyesini desteklemiyor: burada «seviyesiz» kullanılır.",
},
"ur": {
 "settings.reasoning_effort_scope_all": "درجے صرف اُنہی ماڈلز پر لاگو ہوتے ہیں جو اِنہیں سپورٹ کرتے ہیں۔",
 "settings.reasoning_effort_scope_some": "آپ کے ماڈلز کے سپورٹ کردہ درجے: {levels}",
 "settings.reasoning_effort_scope_none": "آپ کا کوئی بھی ماڈل درجے سپورٹ نہیں کرتا: سوچ صرف آن یا آف کی جا سکتی ہے۔",
 "settings.reasoning_effort_reset": "«{level}» درجہ اب کسی ماڈل کے ذریعے سپورٹ نہیں ہوتا: اسے «درجہ کے بغیر» پر ری سیٹ کر دیا گیا۔",
 "chat.reasoning_effort_level_ignored_short": "نظرانداز کرتا ہے",
 "chat.reasoning_effort_general_not_admitted": "{model} عمومی درجہ «{level}» سپورٹ نہیں کرتا: یہاں «درجہ کے بغیر» استعمال ہوتا ہے۔",
},
"vi": {
 "settings.reasoning_effort_scope_all": "Các mức chỉ áp dụng cho những mô hình hỗ trợ chúng.",
 "settings.reasoning_effort_scope_some": "Các mức được mô hình của bạn hỗ trợ: {levels}",
 "settings.reasoning_effort_scope_none": "Không mô hình nào của bạn hỗ trợ mức: suy luận chỉ có thể bật hoặc tắt.",
 "settings.reasoning_effort_reset": "Mức «{level}» không còn mô hình nào hỗ trợ: đã đặt lại thành «không mức».",
 "chat.reasoning_effort_level_ignored_short": "bỏ qua",
 "chat.reasoning_effort_general_not_admitted": "{model} không hỗ trợ mức chung «{level}»: ở đây dùng «không mức».",
},
"zh": {
 "settings.reasoning_effort_scope_all": "级别仅适用于支持该级别的模型。",
 "settings.reasoning_effort_scope_some": "你的模型支持的级别：{levels}",
 "settings.reasoning_effort_scope_none": "你的模型都不支持级别：只能开启或关闭推理。",
 "settings.reasoning_effort_reset": "已没有模型支持「{level}」级别：已重置为「无级别」。",
 "chat.reasoning_effort_level_ignored_short": "不支持",
 "chat.reasoning_effort_general_not_admitted": "{model} 不支持通用级别「{level}」：此处使用「无级别」。",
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

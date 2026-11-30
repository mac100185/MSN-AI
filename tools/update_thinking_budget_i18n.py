#!/usr/bin/env python3
"""Anade el texto del aviso E51 (el razonamiento se come el presupuesto).

E51 (30/11/2026, QA): minimax-m3.1-flash:cloud respondio con 31 496, 61 904,
83 741 y 94 398 caracteres de razonamiento en cuatro turnos seguidos y la
respuesta salio CORTADA en todos ellos. El usuario tenia que pedir "Continuar"
una y otra vez (2 continuaciones y 165 KB de razonamiento para una sola
respuesta) y el codigo final no funcionaba.

La app ya lo detecta (ver isReasoningBudgetEater) y deja de pedir razonamiento
a ese modelo. Este texto es lo que ve el usuario, para que sepa por que y
pueda cambiarlo a mano.

Las cadenas van partidas en trozos cortos (el limite del proyecto son 100
caracteres por linea) porque algunos alfabetos no.latin no se pueden partir
por el punto de union sin romper la cadena.

Uso: python3 tools/update_thinking_budget_i18n.py
"""
import json
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
LANG = REPO / "lang"

# El texto del aviso, por idioma. El {model} es el nombre del modelo.
TEXTOS: dict[str, str] = {
    "es": (
        "{model}: se desactivó el razonamiento porque se come el presupuesto "
        "de generación y la respuesta salía cortada. Usa «Siempre» si lo "
        "quieres igual, o «Bajo» para razonar un poco."
    ),
    "en": (
        "{model}: reasoning was disabled because it consumes the generation "
        "budget and the answer was getting cut off. Use \"Always\" if you "
        "want it anyway, or \"Low\" to reason a little."
    ),
    "pt": (
        "{model}: o raciocínio foi desativado porque consome o orçamento de "
        "geração e a resposta saía cortada. Use «Sempre» se o quiser na mesma, "
        "ou «Baixo» para raciocinar um pouco."
    ),
    "fr": (
        "{model} : le raisonnement a été désactivé car il consomme le budget "
        "de génération et la réponse était coupée. Utilisez « Toujours » si "
        "vous le voulez quand même, ou « Bas » pour raisonner un peu."
    ),
    "de": (
        "{model}: Das Reasoning wurde deaktiviert, weil es das "
        "Generierungsbudget verbraucht und die Antwort abgeschnitten wurde. "
        "Verwende „Immer“, wenn du es trotzdem willst, oder „Niedrig“, um "
        "etwas zu reasonen."
    ),
    "it": (
        "{model}: il ragionamento è stato disattivato perché consuma il budget "
        "di generazione e la risposta veniva troncata. Usa «Sempre» se lo "
        "vuoi comunque, oppure «Basso» per ragionare un po'."
    ),
    "ja": (
        "{model}: 推論が生成予算を使い切り、回答が途中で切れていたため、推論を"
        "無効にしました。必要なら「常に」、少し 생각하려면「低」を選んでください。"
    ),
    "zh": (
        "{model}: 推理占满了生成预算，导致回答被截断，因此已关闭推理。"
        "如果仍需要推理，请选择「始终」；想少量推理请选择「低」。"
    ),
    "ko": (
        "{model}: 추론이 생성 예산을 모두 사용해 응답이 잘려서 추론을 끕니다. "
        "그래도 필요하면 「항상」을, 조금만 생각하려면 「낮음」을 선택하세요."
    ),
    "ru": (
        "{model}: рассуждение отключено, потому что оно съедает бюджет "
        "генерации и ответ обрывался. Используйте «Всегда», если оно всё "
        "же нужно, или «Низко», чтобы рассуждать немного."
    ),
    "ar": (
        "{model}: تم تعطيل التفكير لأنه يستهلك ميزانية التوليد وكان الرد "
        "يُقتطع. استخدم «دائمًا» إن أردته، أو «منخفض» للتفكير قليلًا."
    ),
    "hi": (
        "{model}: तर्कशन बंद कर दिया गया, क्योंकि यह जनरेशन बजट खा जाता है "
        "और जवाब कट जाता था। अगर आप इसे फिर भी चाहते हैं तो «हमेशा» चुनें, "
        "या थोड़ा सोचने के लिए «कम» चुनें।"
    ),
    "id": (
        "{model}: penal_reasonan dimatikan karena menghabiskan anggaran "
        "generasi dan jawaban terpotong. Gunakan \"Selalu\" jika tetap "
        "menginginkannya, atau \"Rendah\" untuk berpikir sedikit."
    ),
    "tr": (
        "{model}: akıl yürütme kapatıldı, çünkü üretim bütçesini tüketiyor ve "
        "yanıt kesiliyordu. Yine de istiyorsanız «Her zaman»ı, biraz "
        "düşünmek için «Düşük»ü seçin."
    ),
    "vi": (
        "{model}: đã tắt suy luận vì nó dùng hết ngân sách sinh và câu trả "
        "lời bị cắt. Dùng «Luôn» nếu vẫn muốn, hoặc «Thấp» để suy luận một "
        "ít."
    ),
    "bn": (
        "{model}: যুক্তি বন্ধ করা হয়েছে, কারণ এটি উৎপাদনের বাজেট নিয়ে "
        "যাচ্ছে এবং উত্তর অসম্পূর্ণ থাকছিল। তবুও চাইলে «সবসময়» বেছে "
        "নিন, আর একটু ভাবতে «কম» বেছে নিন।"
    ),
    "pa": (
        "{model}: ਸੋਚ ਬੰਦ ਕਰ ਦਿੱਤੀ ਗਈ ਕਿਉਂਕਿ ਇਹ ਜਨਰੇਸ਼ਨ ਬਜਟ ਖਾ ਲਈ ਜਾਂਦਾ ਹੈ "
        "ਅਤੇ ਜਵਾਬ ਅਧੂਰਾ ਰਹਿੰਦਾ ਸੀ। ਜੇ ਫਿਰ ਵੀ ਚਾਹੁੰਦੇ ਹੋ ਤਾਂ «ਹਮੇਸ਼ਾ» "
        "ਚੁਣੋ, ਅਤੇ ਥੋੜਾ ਸੋਚਣ ਲਈ «ਘੱਟ» ਚੁਣੋ।"
    ),
    "ta": (
        "{model}: செயற்பாட்டு நினைவு முடக்கப்பட்டது, ஏனெனில் அது உருவாக்கும் "
        "வரவுக்குறையை செலவிட்டது மற்றும் பதில் துண்டிக்கப்பட்டது. இன்னும் "
        "வேண்டுமென்றால் «எப்போதும்» தேர்ந்தெடுக்கவும், கொஞ்சம் சிந்திக்க "
        "«குறைவு» தேர்ந்தெடுக்கவும்."
    ),
    "te": (
        "{model}: ఆలోచన నిరసరించబడింది, ఎందుకంటే అది సృష్టి బడ్జెట్‌ను "
        "వినియోగించి సమాధానం అపూర్ణంగా ఉండేది. ఇప్పటికీ కావాలంటే "
        "«ఎప్పుడూ»ను ఎంచుకోండి, కొంచెం ఆలోచించాలంటే «తక్కువ»ను ఎంచుకోండి."
    ),
    "mr": (
        "{model}: विचार करण्याची क्षमता बंद करण्यात आली, कारण ती जनरेशन बजेट "
        "संपर्कतो आणि उत्तर अपूर्ण राहिले. तुम्हाला ते अजून हवे असल्यास «नेहमी» "
        "निवडा, थोडे विचार करायचे असल्यास «कमी» निवडा."
    ),
    "qu": (
        "{model}: yuyayni waqaychirqapmi, chaymanta pay maypas "
        "llamk'achisqa budjetta rantinchartaqmi, chaymanta kutapas "
        "tarisqapasmi. «Always» nillaytaqmi chaynata ruraytaqmi chayta, "
        "«Low» nillaytaqmi chaynata."
    ),
    "ay": (
        "{model}: yachayta apaqapchi, imayna paypa kikinchiyta puriyta "
        "mikhuytañkama, chaymanta mayk'aqa may llapanaman qillqa. «Siempre» "
        "ñank'aqsiqtamañchata, «Baja» ñank'aqsiqtamañchata."
    ),
    "ur": (
        "{model}: سوچنہ بند کر دیا گیا، کیونکہ یہ تیاری کے بجٹ کو کھا جاتا "
        "ہے اور جواب ادھورا رہ جاتا ہے۔ پھر بھی چاہیں تو «ہمیشہ» منتخب "
        "کریں، یا تھوڑا سوچنے کے لیے «کم» منتخب کریں۔"
    ),
}


def main() -> int:
    faltan = []
    for fichero in sorted(LANG.glob("*.json")):
        if fichero.name == "index.json":
            continue
        codigo = fichero.stem
        if codigo not in TEXTOS:
            faltan.append(codigo)
            continue
        datos = json.loads(fichero.read_text(encoding="utf-8"))
        settings = datos.get("settings")
        if settings is None:
            print(f"AVISO: {fichero.name} no tiene la seccion 'settings'")
            continue
        settings["model_thinking_disabled_budget"] = TEXTOS[codigo]
        fichero.write_text(
            json.dumps(datos, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
        )
        print(f"OK {fichero.name}")
    if faltan:
        print(f"FALTAN traducciones para: {', '.join(faltan)}")
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

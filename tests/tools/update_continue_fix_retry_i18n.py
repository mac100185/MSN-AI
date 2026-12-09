#!/usr/bin/env python3
"""
Anade la clave "chat.continue_fix_failed_retry" a los 22 idiomas.

Por que (E74): cuando se pide al modelo que CORRIJA un bloque y no lo
consigue (se degenera, o devuelve el mismo bloque), la app quito el boton
"Continuar" y dejo al usuario en un callejon sin salida: tenia que
ESCRIBIR A MANO el mensaje "corrigelo" para volver a intentarlo (medido el
09/12/2026 en los registros de la QA).

Ahora el boton se queda mientras queden intentos, asi que hace falta un
aviso que lo diga: "el modelo no ha corregido el codigo esta vez; puedes
pulsar Continuar para pedirselo otra vez".

Uso: python3 tests/tools/update_continue_fix_retry_i18n.py
"""
import json
import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
LANG = os.path.join(ROOT, "lang")

RETRY = {
    "es": "El modelo no ha corregido el código esta vez. Puedes pulsar Continuar para pedírselo otra vez.",
    "en": "The model did not fix the code this time. You can press Continue to ask it again.",
    "ar": "لم يصحّح النموذج الشيفرة هذه المرة. يمكنك الضغط على «متابعة» لطلب ذلك منه مرة أخرى.",
    "ay": "Kay manu modelu huntʼuchata chaymanta. Walpa «Continuar» nisqta chayta manta utaq aski.",
    "bn": "এবার মডেল কোডটি সংশোধন করতে পারেনি। আবার অনুরোধ করতে «চালিয়ে যান» চাপতে পারেন।",
    "de": "Das Modell hat den Code diesmal nicht korrigiert. Du kannst «Weiter» drücken, um es noch einmal zu fragen.",
    "fr": "Le modèle n'a pas corrigé le code cette fois. Tu peux appuyer sur Continuer pour le lui redemander.",
    "hi": "इस बार मॉडल ने कोड ठीक नहीं किया। आप इसे दोबारा माँगने के लिए «जारी रखें» दबा सकते हैं।",
    "id": "Model kali ini tidak memperbaiki kodenya. Anda bisa menekan Lanjutkan untuk memintanya lagi.",
    "ja": "今回はモデルがコードを直しませんでした。もう一度 요청するには「続ける」を押してください。",
    "ko": "이번에는 모델이 코드를 고치지 못했습니다. 다시 요청하려면 «계속»을 누르세요.",
    "mr": "या वेळी मॉडेलने कोड दुरुस्त केला नाही. पुन्हा विनंती करण्यासाठी «पुढे» दाबा.",
    "pa": "ਇਸ ਵਾਰ ਮਾਡਲ ਨੇ ਕੋਡ ਠੀਕ ਨਹੀਂ ਕੀਤਾ. ਤੁਸੀਂ ਦੁਬਾਰਾ ਮੰਗਣ ਲਈ «ਜਾਰੀ ਰੱਖੋ» ਦਬਾ ਸਕਦੇ ਹੋ.",
    "pt": "O modelo não corrigiu o código desta vez. Podes carregar Continuar para lha pedir outra vez.",
    "qu": "Kaypi manam modelu mana kunanchan. «Continuar» nisqta chayta manta utaq aski.",
    "ru": "В этот раз модель не исправила код. Нажми «Продолжить», чтобы попросить её снова.",
    "ta": "இந்த முறை மாடல் கோடைத் திருத்தவில்லை. மீண்டும் கேட்க «தொடர்க» என்பதை அழுத்தலாம்.",
    "te": "ఈసారి మోడల్ కోడ్‌ను సరిచేయలేదు. మళ్లీ అడగడానికి «కొనసాగించు» నొక్కండి.",
    "tr": "Model bu kez kodu düzeltmedi. Tekrar istemek için «Devam et»e basabilirsin.",
    "ur": "اس بار ماڈل کوڈ درست نہیں کر سکا. دوبارہ منگوانے کے لیے «جاری رکھیں» دبائیں.",
    "vi": "Lần này mô hình không sửa được mã. Bạn có thể nhấn «Tiếp tục» để yêu cầu lại.",
    "zh": "这次模型没有修正代码。你可以点击「继续」再让它修一次。",
}


def main():
    for nombre in sorted(os.listdir(LANG)):
        if not nombre.endswith(".json") or nombre == "index.json":
            continue
        idioma = nombre[:-5]
        if idioma not in RETRY:
            print(f"  ⚠️  sin traduccion para {idioma}: se deja el texto en ingles")
            continue
        ruta = os.path.join(LANG, nombre)
        with open(ruta, encoding="utf-8") as f:
            datos = json.load(f, object_pairs_hook=dict)
        if "chat" not in datos or not isinstance(datos["chat"], dict):
            print(f"  ⚠️  {nombre}: no tiene la seccion 'chat'")
            continue
        if datos["chat"].get("continue_fix_failed_retry") == RETRY[idioma]:
            continue
        datos["chat"]["continue_fix_failed_retry"] = RETRY[idioma]
        with open(ruta, "w", encoding="utf-8") as f:
            json.dump(datos, f, ensure_ascii=False, indent=2)
            f.write("\n")
        print(f"  ✅ {nombre}: anadida chat.continue_fix_failed_retry")


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""
Anade la clave "chat.code_incomplete" a los 22 idiomas.

Por que (E57): el modelo puede entregar un bloque de codigo con una llave
sin cerrar y decir que ha terminado. Ese fichero NO PUEDE funcionar y el
usuario no tiene forma de saberlo: lo descarga, lo abre y no pasa nada.

Ahora la app lo detecta (el codigo esta desequilibrado), marca la
respuesta como incompleta (aparece el boton de "Continuar") y explica por
que.

Uso: python3 tests/tools/update_code_incomplete_i18n.py
"""
import collections
import json
import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
LANG = os.path.join(ROOT, "lang")

# {detail} es el detalle tecnico ("1 llave sin cerrar").
TEXTO = {
    "es": "El código entregado está incompleto ({detail}): no puede funcionar así. Pulsa Continuar para pedir el resto.",
    "en": "The delivered code is incomplete ({detail}): it cannot work like this. Press Continue to ask for the rest.",
    "ar": "الكود المُسلَّم غير مكتمل ({detail}): لا يمكن أن يعمل بهذه الطريقة. اضغط «متابعة» لطلب الباقي.",
    "ay": "El kódigo entregau está incompleto ({detail}): no puede funcionar así. Pulsar Continuar pa pedi l resto.",
    "bn": "প্রদত্ত কোড অসম্পূর্ণ ({detail}): এভাবে কাজ করতে পারবে না। বাকিটা চাইতে «চালিয়ে যান» চাপুন।",
    "de": "Der gelieferte Code ist unvollständig ({detail}): so kann er nicht funktionieren. Drücke Weiter, um den Rest zu holen.",
    "fr": "Le code fourni est incomplet ({detail}) : il ne peut pas fonctionner ainsi. Appuie sur Continuer pour demander la suite.",
    "hi": "दिया गया कोड अधूरा है ({detail}): इस तरह से यह काम नहीं कर सकता। बाकी को माँगने के लिए «जारी रखें» दबाएँ।",
    "id": "Kode yang diberikan tidak lengkap ({detail}): tidak akan bisa berjalan seperti ini. Tekan Lanjutkan untuk meminta sisanya.",
    "ja": "渡されたコードが不完全です（{detail}）：このままでは動作しません。続けるを押すと残りを求められます。",
    "ko": "전달된 코드가 불완전합니다({detail}): 이 상태로는 동작하지 않습니다. 계속을 눌러 나머지를 요청하세요.",
    "mr": "दिलेलेला कोड अपूर्ण आहे ({detail}): असे चालणार नाही. उर्वीर मागण्यासाठी «पुढे» दाबा.",
    "pa": "ਦਿੱਤਾ ਕੋਡ ਅਧੂਰਾ ਹੈ ({detail}): ਇਸ ਤਰ੍ਹਾਂ ਕੰਮ ਨਹੀਂ ਕਰ ਸਕਦਾ। ਬਾਕੀ ਮੰਗਣ ਲਈ «ਜਾਰੀ ਰੱਖੋ» ਦਬਾਓ।",
    "pt": "O código entregue está incompleto ({detail}): não pode funcionar assim. Clique em Continuar para pedir o resto.",
    "qu": "El código entregau mana tukuyqmi ({detail}): mana llapanchanatakmi. Pulsar Continuar chayta riniqta.",
    "ru": "Переданный код неполон ({detail}): в таком виде он не будет работать. Нажмите «Продолжить», чтобы попросить остальное.",
    "ta": "வழங்கப்பட்ட கோடு முழுமையற்றது ({detail}): இவ்வாறு செயல்படாது. மீதத்தைக் கேட்க «தொடர்க» என்பதை அழுத்தவும்.",
    "te": "పంపిన కోడ్ అసంపూర్ణం ({detail}): ఇలా పనిచేయదు. మిగిలినదు అడగడానికి «కొనసాగించు» నొక్కండి.",
    "tr": "Teslim edilen kod eksik ({detail}): bu şekilde çalışamaz. Kalanını istemek için «Devam et»e basın.",
    "ur": "دیا گیا کوڈ مکمل نہیں ({detail}): اس طرح سے کام نہیں کر سکتا۔ باقی مانگنے کے لیے «جاری رکھیں» دبائیں۔",
    "vi": "Mã do được không đầy đủ ({detail}): không thể hoạt động như vậy. Bấm «Tiếp tục» để yêu cầu phần còn lại.",
    "zh": "给出的代码不完整（{detail}）：这样无法运行。点击「继续」以索要剩余部分。",
}


def main():
    cambios = 0
    for nombre in sorted(os.listdir(LANG)):
        if not nombre.endswith(".json") or nombre == "index.json":
            continue
        codigo = nombre[:2]
        if codigo not in TEXTO:
            print(f"  ⚠️  {nombre}: sin traduccion, se salta")
            continue
        ruta = os.path.join(LANG, nombre)
        with open(ruta, encoding="utf-8") as f:
            datos = json.load(f, object_pairs_hook=collections.OrderedDict)

        chat = datos.setdefault("chat", collections.OrderedDict())
        anterior = chat.get("code_incomplete")
        chat["code_incomplete"] = TEXTO[codigo]

        with open(ruta, "w", encoding="utf-8") as f:
            json.dump(datos, f, ensure_ascii=False, indent=2)
            f.write("\n")

        if anterior != TEXTO[codigo]:
            cambios += 1
            estado = "actualizado"
        else:
            estado = "sin cambios"
        print(f"  ✅ {nombre}: {estado}")

    print(f"\n  {cambios} ficheros actualizados.")


if __name__ == "__main__":
    main()

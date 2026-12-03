#!/usr/bin/env python3
"""
Anade las claves del error de SINTAXIS a los 22 idiomas.

Por que (E57): el detector de llaves dice "1 llave sin cerrar", pero no
dice DONDE. Con un parser de verdad (tree-sitter, el mismo motor que usa
Zed) se sabe la linea y la columna exactas del fallo, asi que el aviso
puede decir "falta } (linea 42, columna 4)".

El aviso se monta con DOS claves, porque hay dos problemas distintos:

  - code_syntax_error_missing : al parser le falta un simbolo ("falta }")
  - code_syntax_error_invalid : el simbolo esta ahi pero no vale ("} sobra")

Los marcadores {token}, {line} y {column} tienen que ser LOS MISMOS en
los 22 idiomas (lo comprueba test_qa_inventario.js).

Uso: python3 tests/tools/update_code_syntax_error_i18n.py
"""
import collections
import json
import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
LANG = os.path.join(ROOT, "lang")

FALTA = {
    "es": "El código entregado tiene un error de sintaxis: falta {token} (línea {line}, columna {column}). No puede funcionar así. Pulsa Continuar para pedir el resto.",
    "en": "The delivered code has a syntax error: {token} is missing (line {line}, column {column}). It cannot work like this. Press Continue to ask for the rest.",
    "ar": "الكود المُسلَّم يحتوي على خطأ في الصياغة: {token} مفقود (السطر {line}، العمود {column}). لا يمكن أن يعمل بهذه الطريقة. اضغط «متابعة» لطلب الباقي.",
    "ay": "El kódigo entregau tiene un error de sintaxis: falta {token} (linia {line}, columna {column}). No puede funcionar así. Pulsar Continuar pa pedi l resto.",
    "bn": "প্রদত্ত কোডে একটি সিনট্যাক্স ত্রুটি আছে: {token} অনুপস্থিত (লাইন {line}, কলাম {column})। এভাবে কাজ করতে পারবে না। বাকিটা চাইতে «চালিয়ে যান» চাপুন।",
    "de": "Der gelieferte Code hat einen Syntaxfehler: {token} fehlt (Zeile {line}, Spalte {column}). So kann er nicht funktionieren. Drücke Weiter, um den Rest zu holen.",
    "fr": "Le code fourni contient une erreur de syntaxe : {token} est manquant (ligne {line}, colonne {column}). Il ne peut pas fonctionner ainsi. Appuie sur Continuer pour demander la suite.",
    "hi": "दिए गए कोड में सिंटैक्स त्रुटि है: {token} गुम है (पंक्ति {line}, कॉलम {column})। इस तरह से यह काम नहीं कर सकता। बाकी को माँगने के लिए «जारी रखें» दबाएँ।",
    "id": "Kode yang diberikan memiliki kesalahan sintaks: {token} tidak ada (baris {line}, kolom {column}). Tidak akan bisa berjalan seperti ini. Tekan Lanjutkan untuk meminta sisanya.",
    "ja": "渡されたコードには構文エラーがあります：{token} がありません（{line} 行、{column} 列）。このままでは動作しません。続けるを押すと残りを求められます。",
    "ko": "전달된 코드에 구문 오류가 있습니다: {token} 이(가) 없습니다(행 {line}, 열 {column}). 이 상태로는 동작하지 않습니다. 계속을 눌러 나머지를 요청하세요.",
    "mr": "दिलेलेला कोडमध्ये सिंटॅक्स चुकी आहे: {token} नाही (ओळ {line}, स्तंभ {column}). असे चालणार नाही. उर्वीर मागण्यासाठी «पुढे» दाबा.",
    "pa": "ਦਿੱਤਾ ਕੋਡ ਵਿੱਚ ਸਿੰਟੈਕਸ ਗਲਤੀ ਹੈ: {token} ਗਾਇਬ ਹੈ (ਲਾਈਨ {line}, ਕਾਲਮ {column}). ਇਸ ਤਰ੍ਹਾਂ ਕੰਮ ਨਹੀਂ ਕਰ ਸਕਦਾ। ਬਾਕੀ ਮੰਗਣ ਲਈ «ਜਾਰੀ ਰੱਖੋ» ਦਬਾਓ।",
    "pt": "O código entregue tem um erro de sintaxe: falta {token} (linha {line}, coluna {column}). Não pode funcionar assim. Clique em Continuar para pedir o resto.",
    "qu": "El kódigo entregau manaraq sisintaksispaynin: nispa {token} (ñiqi {line}, ñawpaq {column}). Mana llapanchanatakmi. Pulsar Continuar chayta riniqta.",
    "ru": "В переданном коде синтаксическая ошибка: отсутствует {token} (строка {line}, столбец {column}). В таком виде он не будет работать. Нажмите «Продолжить», чтобы попросить остальное.",
    "ta": "வழங்கப்பட்ட கோடில் இலக்கணப் பிழை உள்ளது: {token} இல்லை (வரி {line}, நிரல் {column}). இவ்வாறு செயல்படாது. மீதத்தைக் கேட்க «தொடர்க» என்பதை அழுத்தவும்.",
    "te": "పంపిన కోడ్‌లో సింటాక్స్ లోపం ఉంది: {token} లేదు (పంక్తి {line}, కాలమ్ {column}). ఇలా పనిచేయదు. మిగిలినదు అడగడానికి «కొనసాగించు» నొక్కండి.",
    "tr": "Teslim edilen kodda sözdizimi hatası var: {token} eksik (satır {line}, sütun {column}). Bu şekilde çalışamaz. Kalanını istemek için «Devam et»e basın.",
    "ur": "دیا گیا کوڈ میں نحوی خرابی ہے: {token} موجود نہیں (سطر {line}, کالم {column}). اس طرح سے کام نہیں کر سکتا. باقی مانگنے کے لیے «جاری رکھیں» دبائیں۔",
    "vi": "Mã do được có lỗi cú pháp: thiếu {token} (dòng {line}, cột {column}). Không thể hoạt động như vậy. Bấm «Tiếp tục» để yêu cầu phần còn lại.",
    "zh": "给出的代码有语法错误：缺少 {token}（第 {line} 行，第 {column} 列）。这样无法运行。点击「继续」以索要剩余部分。",
}

INVALIDO = {
    "es": "El código entregado tiene un error de sintaxis: {token} no es válido (línea {line}, columna {column}). No puede funcionar así. Pulsa Continuar para pedir el resto.",
    "en": "The delivered code has a syntax error: {token} is not valid (line {line}, column {column}). It cannot work like this. Press Continue to ask for the rest.",
    "ar": "الكود المُسلَّم يحتوي على خطأ في الصياغة: {token} غير صالح (السطر {line}، العمود {column}). لا يمكن أن يعمل بهذه الطريقة. اضغط «متابعة» لطلب الباقي.",
    "ay": "El kódigo entregau tiene un error de sintaxis: {token} no es válido (linia {line}, columna {column}). No puede funcionar así. Pulsar Continuar pa pedi l resto.",
    "bn": "প্রদত্ত কোডে একটি সিনট্যাক্স ত্রুটি আছে: {token} বৈধ নয় (লাইন {line}, কলাম {column})। এভাবে কাজ করতে পারবে না। বাকিটা চাইতে «চালিয়ে যান» চাপুন।",
    "de": "Der gelieferte Code hat einen Syntaxfehler: {token} ist ungültig (Zeile {line}, Spalte {column}). So kann er nicht funktionieren. Drücke Weiter, um den Rest zu holen.",
    "fr": "Le code fourni contient une erreur de syntaxe : {token} n'est pas valide (ligne {line}, colonne {column}). Il ne peut pas fonctionner ainsi. Appuie sur Continuer pour demander la suite.",
    "hi": "दिए गए कोड में सिंटैक्स त्रुटि है: {token} मान्य नहीं है (पंक्ति {line}, कॉलम {column})। इस तरह से यह काम नहीं कर सकता। बाकी को माँगने के लिए «जारी रखें» दबाएँ।",
    "id": "Kode yang diberikan memiliki kesalahan sintaks: {token} tidak valid (baris {line}, kolom {column}). Tidak akan bisa berjalan seperti ini. Tekan Lanjutkan untuk meminta sisanya.",
    "ja": "渡されたコードには構文エラーがあります：{token} が正しくありません（{line} 行、{column} 列）。このままでは動作しません。続けるを押すと残りを求められます。",
    "ko": "전달된 코드에 구문 오류가 있습니다: {token} 이(가) 올바르지 않습니다(행 {line}, 열 {column}). 이 상태로는 동작하지 않습니다. 계속을 눌러 나머지를 요청하세요.",
    "mr": "दिलेलेला कोडमध्ये सिंटॅक्स चुकी आहे: {token} वैध नाही (ओळ {line}, स्तंभ {column}). असे चालणार नाही. उर्वीर मागण्यासाठी «पुढे» दाबा.",
    "pa": "ਦਿੱਤਾ ਕੋਡ ਵਿੱਚ ਸਿੰਟੈਕਸ ਗਲਤੀ ਹੈ: {token} ਜਾਇਜ਼ ਨਹੀਂ ਹੈ (ਲਾਈਨ {line}, ਕਾਲਮ {column}). ਇਸ ਤਰ੍ਹਾਂ ਕੰਮ ਨਹੀਂ ਕਰ ਸਕਦਾ। ਬਾਕੀ ਮੰਗਣ ਲਈ «ਜਾਰੀ ਰੱਖੋ» ਦਬਾਓ।",
    "pt": "O código entregue tem um erro de sintaxe: {token} não é válido (linha {line}, coluna {column}). Não pode funcionar assim. Clique em Continuar para pedir o resto.",
    "qu": "El kódigo entregau manaraq sisintaksispaynin: {token} mana chiqapchuqmi (ñiqi {line}, ñawpaq {column}). Mana llapanchanatakmi. Pulsar Continuar chayta riniqta.",
    "ru": "В переданном коде синтаксическая ошибка: {token} недопустим (строка {line}, столбец {column}). В таком виде он не будет работать. Нажмите «Продолжить», чтобы попросить остальное.",
    "ta": "வழங்கப்பட்ட கோடில் இலக்கணப் பிழை உள்ளது: {token} சரியானதல்ல (வரி {line}, நிரல் {column}). இவ்வாறு செயல்படாது. மீதத்தைக் கேட்க «தொடர்க» என்பதை அழுத்தவும்.",
    "te": "పంపిన కోడ్‌లో సింటాక్స్ లోపం ఉంది: {token} సరైనది కాదు (పంక్తి {line}, కాలమ్ {column}). ఇలా పనిచేయదు. మిగిలినదు అడగడానికి «కొనసాగించు» నొక్కండి.",
    "tr": "Teslim edilen kodda sözdizimi hatası var: {token} geçerli değil (satır {line}, sütun {column}). Bu şekilde çalışamaz. Kalanını istemek için «Devam et»e basın.",
    "ur": "دیا گیا کوڈ میں نحوی خرابی ہے: {token} درست نہیں (سطر {line}, کالم {column}). اس طرح سے کام نہیں کر سکتا. باقی مانگنے کے لیے «جاری رکھیں» دبائیں۔",
    "vi": "Mã do được có lỗi cú pháp: {token} không hợp lệ (dòng {line}, cột {column}). Không thể hoạt động như vậy. Bấm «Tiếp tục» để yêu cầu phần còn lại.",
    "zh": "给出的代码有语法错误：{token} 无效（第 {line} 行，第 {column} 列）。这样无法运行。点击「继续」以索要剩余部分。",
}


def main():
    cambios = 0
    for nombre in sorted(os.listdir(LANG)):
        if not nombre.endswith(".json") or nombre == "index.json":
            continue
        codigo = nombre[:2]
        if codigo not in FALTA:
            print(f"  ⚠️  {nombre}: sin traduccion, se salta")
            continue
        ruta = os.path.join(LANG, nombre)
        with open(ruta, encoding="utf-8") as f:
            datos = json.load(f, object_pairs_hook=collections.OrderedDict)

        chat = datos.setdefault("chat", collections.OrderedDict())
        antes = (chat.get("code_syntax_error_missing"), chat.get("code_syntax_error_invalid"))
        chat["code_syntax_error_missing"] = FALTA[codigo]
        chat["code_syntax_error_invalid"] = INVALIDO[codigo]

        with open(ruta, "w", encoding="utf-8") as f:
            json.dump(datos, f, ensure_ascii=False, indent=2)
            f.write("\n")

        if antes != (FALTA[codigo], INVALIDO[codigo]):
            cambios += 1
            estado = "actualizado"
        else:
            estado = "sin cambios"
        print(f"  ✅ {nombre}: {estado}")

    print(f"\n  {cambios} ficheros actualizados.")


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""
Anade la clave "chat.code_syntax_error_generic" a los 22 idiomas.

Por que (E58): cuando el parser (tree-sitter) solo sabe decir "ERROR" (el
nodo generico, que no dice QUE esta mal), el aviso "ERROR no es valido" no
le dice nada al usuario. Con esta clave el aviso dice solo la POSICION
del fallo, que es lo accionable.

Los marcadores {line} y {column} tienen que ser los mismos en los 22
idiomas (lo comprueba test_qa_inventario.js).

Uso: python3 tests/tools/update_code_syntax_error_generic_i18n.py
"""
import collections
import json
import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
LANG = os.path.join(ROOT, "lang")

TEXTO = {
    "es": "El código entregado tiene un error de sintaxis (línea {line}, columna {column}): no puede funcionar así.",
    "en": "The delivered code has a syntax error (line {line}, column {column}): it cannot work like this.",
    "ar": "الكود المُسلَّم يحتوي على خطأ في الصياغة (السطر {line}، العمود {column}): لا يمكن أن يعمل بهذه الطريقة.",
    "ay": "El kódigo entregau tiene un error de sintaxis (linia {line}, columna {column}): no puede funcionar así.",
    "bn": "প্রদত্ত কোডে একটি সিনট্যাক্স ত্রুটি আছে (লাইন {line}, কলাম {column}): এভাবে কাজ করতে পারবে না।",
    "de": "Der gelieferte Code hat einen Syntaxfehler (Zeile {line}, Spalte {column}): so kann er nicht funktionieren.",
    "fr": "Le code fourni contient une erreur de syntaxe (ligne {line}, colonne {column}) : il ne peut pas fonctionner ainsi.",
    "hi": "दिए गए कोड में सिंटैक्स त्रुटि है (पंक्ति {line}, कॉलम {column}): इस तरह से यह काम नहीं कर सकता।",
    "id": "Kode yang diberikan memiliki kesalahan sintaks (baris {line}, kolom {column}): tidak akan bisa berjalan seperti ini.",
    "ja": "渡されたコードには構文エラーがあります（{line} 行、{column} 列）：このままでは動作しません。",
    "ko": "전달된 코드에 구문 오류가 있습니다(행 {line}, 열 {column}): 이 상태로는 동작하지 않습니다.",
    "mr": "दिलेलेला कोडमध्ये सिंटॅक्स चुकी आहे (ओळ {line}, स्तंभ {column}): असे चालणार नाही.",
    "pa": "ਦਿੱਤਾ ਕੋਡ ਵਿੱਚ ਸਿੰਟੈਕਸ ਗਲਤੀ ਹੈ (ਲਾਈਨ {line}, ਕਾਲਮ {column}): ਇਸ ਤਰ੍ਹਾਂ ਕੰਮ ਨਹੀਂ ਕਰ ਸਕਦਾ।",
    "pt": "O código entregue tem um erro de sintaxe (linha {line}, coluna {column}): não pode funcionar assim.",
    "qu": "El kódigo entregau manaraq sisintaksispaynin (ñiqi {line}, ñawpaq {column}): mana llapanchanatakmi.",
    "ru": "В переданном коде синтаксическая ошибка (строка {line}, столбец {column}): в таком виде он не будет работать.",
    "ta": "வழங்கப்பட்ட கோடில் இலக்கணப் பிழை உள்ளது (வரி {line}, நிரல் {column}): இவ்வாறு செயல்படாது.",
    "te": "పంపిన కోడ్‌లో సింటాక్స్ లోపం ఉంది (పంక్తి {line}, కాలమ్ {column}): ఇలా పనిచేయదు.",
    "tr": "Teslim edilen kodda sözdizimi hatası var (satır {line}, sütun {column}): bu şekilde çalışamaz.",
    "ur": "دیا گیا کوڈ میں نحوی خرابی ہے (سطر {line}, کالم {column}): اس طرح سے کام نہیں کر سکتا۔",
    "vi": "Mã do được có lỗi cú pháp (dòng {line}, cột {column}): không thể hoạt động như vậy.",
    "zh": "给出的代码有语法错误（第 {line} 行，第 {column} 列）：这样无法运行。",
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
        anterior = chat.get("code_syntax_error_generic")
        chat["code_syntax_error_generic"] = TEXTO[codigo]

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

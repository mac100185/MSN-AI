#!/usr/bin/env python3
"""
Anade la clave de la ronda E37 en los 22 idiomas.

Nueva (dentro de la seccion "chat"):
  attachment_already_read  (el adjunto ya se leyo: se manda solo su referencia,
                           no el documento entero otra vez)

Las claves se escriben DENTRO del objeto "chat": la funcion t() de la app
resuelve "chat.attachment_already_read" como
translations["chat"]["attachment_already_read"].
"""
import json
import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))

T = {
    "es": {
        "attachment_already_read": "Archivo ya leído (su contenido no se vuelve a enviar)",
    },
    "en": {
        "attachment_already_read": "Already read file (its content is not sent again)",
    },
    "ar": {
        "attachment_already_read": "ملف تمت قراءته (لا يُرسل محتواه مرة أخرى)",
    },
    "ay": {
        "attachment_already_read": "Qillqa tit hina wichq'atan (chaypa yachaynin mana kachmanta qillqaspa)",
    },
    "bn": {
        "attachment_already_read": "ইতিমধ্যে পঠিত ফাইল (এর বিষয়বস্তু আবার পাঠানো হয় না)",
    },
    "de": {
        "attachment_already_read": "Bereits gelesene Datei (ihr Inhalt wird nicht erneut gesendet)",
    },
    "fr": {
        "attachment_already_read": "Fichier déjà lu (son contenu n'est pas renvoyé)",
    },
    "hi": {
        "attachment_already_read": "पहले पढ़ी गई फ़ाइल (इसकी सामग्री दोबारा नहीं भेजी जाती)",
    },
    "id": {
        "attachment_already_read": "Berkas yang sudah dibaca (isinya tidak dikirim ulang)",
    },
    "ja": {
        "attachment_already_read": "すでに読み込んだファイル（内容は再送されません）",
    },
    "ko": {
        "attachment_already_read": "이미 읽은 파일 (내용은 다시 전송되지 않습니다)",
    },
    "mr": {
        "attachment_already_read": "आधी वाचलेली फाइल (त्याची सामग्री पुन्हा पाठवली जात नाही)",
    },
    "pa": {
        "attachment_already_read": "ਪਹਿਲਾਂ ਪੜ੍ਹੀ ਗਈ ਫ਼ਾਈਲ (ਇਸ ਦੀ ਸਾਮਗਰੀ ਦੁਬਾਰਾ ਨਹੀਂ ਭੇਜੀ ਜਾਂਦੀ)",
    },
    "pt": {
        "attachment_already_read": "Ficheiro já lido (o seu conteúdo não é enviado novamente)",
    },
    "qu": {
        "attachment_already_read": "Qillqa tit hina wichq'atan (chaypa yachaynin mana kachmanta qillqaspa)",
    },
    "ru": {
        "attachment_already_read": "Уже прочитанный файл (его содержимое не отправляется снова)",
    },
    "ta": {
        "attachment_already_read": "ஏற்கனவே படித்த கோப்பு (அதன் உள்ளடக்கம் மீண்டும் அனுப்பப்படாது)",
    },
    "te": {
        "attachment_already_read": "ఇప్పటికే చదివిన ఫైల్ (దాని విషయం మళ్లీ పంపబడదు)",
    },
    "tr": {
        "attachment_already_read": "Zaten okunmuş dosya (içeriği tekrar gönderilmez)",
    },
    "ur": {
        "attachment_already_read": "پہلے پڑھی گئی فائل (اس کا مواد دوبارہ نہیں بھیجا جاتا)",
    },
    "vi": {
        "attachment_already_read": "Tệp đã đọc (nội dung của tệp không được gửi lại)",
    },
    "zh": {
        "attachment_already_read": "已读文件（其内容不会再次发送）",
    },
}


def aplicar(idioma, claves):
    """Escribe las claves dentro del objeto 'chat' de cada idioma."""
    ruta = os.path.join(ROOT, "lang", idioma + ".json")
    with open(ruta, encoding="utf-8") as f:
        datos = json.load(f)
    chat = datos.setdefault("chat", {})
    cambiados = []
    for clave in claves:
        nuevo = claves[clave]
        if chat.get(clave) != nuevo:
            chat[clave] = nuevo
            cambiados.append(clave)
    with open(ruta, "w", encoding="utf-8") as f:
        json.dump(datos, f, ensure_ascii=False, indent=2)
        f.write("\n")
    return cambiados


def main():
    for idioma, claves in T.items():
        cambiados = aplicar(idioma, claves)
        estado = "sin cambios" if not cambiados else ", ".join(sorted(cambiados))
        print(f"{idioma}: {estado}")


if __name__ == "__main__":
    main()

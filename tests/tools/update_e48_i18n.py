#!/usr/bin/env python3
"""
Anade las claves de la ronda E48 a los 22 idiomas:

  chat.compaction_until_hint   (hasta donde llego el corte del resumen)
  chat.response_continued     (cuantas veces se continuo la respuesta)
  errors.chats_corrupted       (el historial del navegador estaba danado)
  errors.chats_not_saved       (el navegador no tiene sitio para guardar)

Motivo:
  - El marcador de compactacion decia CUANTOS mensajes se habian
    sustituido, pero no HASTA DONDE (el usuario no lo encontraba).
  - Los chats se guardan ahora tambien en el disco (fichero del servidor
    local): si el navegador no puede guardarlos (cuota llena) el usuario
    tiene que saberlo, o creera que estan guardados y los perdera.
"""
import collections
import json
import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))

T = {
    "es": {
        "until": "Último mensaje que se sustituyó por este resumen",
        "continued": "Esta respuesta se continuó {count} vez/veces: es la unión de varias respuestas del modelo",
        "corrupted": "El historial guardado en el navegador estaba dañado. Se ha restaurado la copia del disco.",
        "notsaved": "No se pudo guardar el chat en el navegador (el almacenamiento está lleno). Se guarda en el disco, pero exporta el chat antes de cerrar la app.",
    },
    "en": {
        "until": "Last message replaced by this summary",
        "continued": "This answer was continued {count} time(s): it is the join of several model answers",
        "corrupted": "The history stored in the browser was corrupted. The copy on disk has been restored.",
        "notsaved": "The chat could not be saved in the browser (storage is full). It is saved on disk, but export the chat before closing the app.",
    },
    "ar": {
        "until": "آخر رسالة تم استبدالها بهذا الملخص",
        "continued": "تم استكمال هذا الرد {count} مرة/مرات: هو اتحاد عدة ردود من النموذج",
        "corrupted": "كان السجل المحفوظ في المتصفح تالفًا. تمت استعادة النسخة من القرص.",
        "notsaved": "لم يتم حفظ الدردشة في المتصفح (مساحة التخزين ممتلئة). يتم حفظها على القرص، لكن صدّر الدردشة قبل إغلاق التطبيق.",
    },
    "ay": {
        "until": "Ukachama ukaruyi chaymanta qhipchaykusqa",
        "continued": "Kay ansa {count} utaq cuta kuti llamt'atqa: modelun achka qhawaytapa apamusqa",
        "corrupted": "El historial guardado en el navegador estaba dañado. Se ha restaurado la copia del disco.",
        "notsaved": "No se pudo guardar el chat en el navegador (el almacenamiento está lleno). Se guarda en el disco, pero exporta el chat antes de cerrar la app.",
    },
    "bn": {
        "until": "এই সারসংক্ষেপ দিয়ে প্রতিস্থাপিত শেষ বার্তা",
        "continued": "এই উত্তর {count} বার চালিয়ে সম্পূর্ণ করা হয়েছে: এটি মডেলের একাধিক উত্তরের সংযুক্তি",
        "corrupted": "ব্রাউজারে সংরক্ষিত ইতিহাসটি ক্ষতিগ্রস্ত ছিল। ডিস্কের অনুলিপি পুনরুদ্ধার করা হয়েছে।",
        "notsaved": "ব্রাউজারে চ্যাট সংরক্ষণ করা যায়নি (স্টোরেজ পূর্ণ)। এটি ডিস্কে সংরক্ষিত হয়েছে, তবে অ্যাপ বন্ধ করার আগে চ্যাট এক্সপোর্ট করুন।",
    },
    "de": {
        "until": "Letzte Nachricht, die durch diese Zusammenfassung ersetzt wurde",
        "continued": "Diese Antwort wurde {count}-mal fortgesetzt: sie ist die Verbindung mehrerer Antworten des Modells",
        "corrupted": "Der im Browser gespeicherte Verlauf war beschädigt. Die Kopie auf der Festplatte wurde wiederhergestellt.",
        "notsaved": "Der Chat konnte nicht im Browser gespeichert werden (Speicher voll). Er wird auf der Festplatte gespeichert, exportiere den Chat aber vor dem Schließen der App.",
    },
    "fr": {
        "until": "Dernier message remplacé par ce résumé",
        "continued": "Cette réponse a été poursuivie {count} fois : c'est la réunion de plusieurs réponses du modèle",
        "corrupted": "L'historique enregistré dans le navigateur était corrompu. La copie sur le disque a été restaurée.",
        "notsaved": "La conversation n'a pas pu être enregistrée dans le navigateur (stockage plein). Elle est enregistrée sur le disque, mais exportez-la avant de fermer l'application.",
    },
    "hi": {
        "until": "इस सारांश से बदला गया अंतिम संदेश",
        "continued": "यह उत्तर {count} बार जारी रखा गया: यह मॉडल के कई उत्तरों का संयोजन है",
        "corrupted": "ब्राउज़र में सहेजा गया इतिहास क्षतिग्रस्त था। डिस्क की प्रति बहाल कर दी गई।",
        "notsaved": "ब्राउज़र में चैट सहेजा नहीं जा सका (स्टोरेज भरा हुआ है)। यह डिस्क पर सहेजा जा रहा है, लेकिन ऐप बंद करने से पहले चैट निर्यात करें।",
    },
    "id": {
        "until": "Pesan terakhir yang diganti oleh ringkasan ini",
        "continued": "Jawaban ini dilanjutkan {count} kali: ini adalah gabungan dari beberapa jawaban model",
        "corrupted": "Riwayat yang tersimpan di peramban rusak. Salinan dari disk telah dipulihkan.",
        "notsaved": "Obrolan tidak dapat disimpan di peramban (penyimpanan penuh). Ini disimpan di disk, tetapi ekspor obrolan sebelum menutup aplikasi.",
    },
    "ja": {
        "until": "この要約に置き換えられた最後のメッセージ",
        "continued": "この回答は {count} 回続けて完成されました: モデルの複数の回答をまとめたものです",
        "corrupted": "ブラウザーに保存された履歴が破損していました。ディスクのコピーを復元しました。",
        "notsaved": "ブラウザーにチャットを保存できませんでした（保存領域が一杯です）。ディスクには保存されますが、アプリを閉じる前にチャットをエクスポートしてください。",
    },
    "ko": {
        "until": "이 요약으로 대체된 마지막 메시지",
        "continued": "이 답변은 {count}번 이어서 완성되었습니다: 모델의 여러 답변을 합친 것입니다",
        "corrupted": "브라우저에 저장된 기록이 손상되었습니다. 디스크의 사본을 복원했습니다.",
        "notsaved": "브라우저에 대화를 저장할 수 없습니다(저장 공간이 가득 찼습니다). 디스크에는 저장되지만, 앱을 닫기 전에 대화를 내보내세요.",
    },
    "mr": {
        "until": "या सारांशाने बदललेले शेवटचे संदेश",
        "continued": "हे उत्तर {count} वेळा पुढे चालवले गेले आहे: हे मॉडेलच्या अनेक उत्तरांचा एकत्रीकरण आहे",
        "corrupted": "ब्राउझरमध्ये साठवलेला इतिहास खराब होता. डिस्कवरील प्रत पुन्हा बहाल करण्यात आली.",
        "notsaved": "ब्राउझरमध्ये चॅट सेव्हता आली नाही (स्टोरेज पूर्ण आहे). ते डिस्कवर सेव्हते, पण अ‍ॅप बंद करण्यापूर्वी चॅट एक्सपोर्ट करा.",
    },
    "pa": {
        "until": "ਇਸ ਸਾਰਾਂਸ਼ ਨਾਲ ਬਦਲਿਆ ਗਿਆ ਆਖਰੀ ਸੁਨੇਹਾ",
        "continued": "ਇਹ ਜਵਾਬ {count} ਵਾਰ ਅੱਗੇ ਬਦਲਿਆ ਗਿਆ: ਇਹ ਮਾਡਲ ਦੇ ਕਈ ਜਵਾਬਾਂ ਦਾ ਜੋੜ ਹੈ",
        "corrupted": "ਬ੍ਰਾਊਜ਼ਰ ਵਿੱਚ ਸੰਭਾਲਿਆ ਇਤਿਹਾਸ ਖਰਾਬ ਸੀ। ਡਿਸਕ ਦੀ ਕਾਪੀ ਮੁੜ ਬਹਾਲ ਦਿੱਤੀ ਗਈ।",
        "notsaved": "ਬ੍ਰਾਊਜ਼ਰ ਵਿੱਚ ਚੈਟ ਸੇਵ ਨਹੀਂ ਹੋ ਸਕੀ (ਸਟੋਰੇਜ ਭਰਿਆ ਹੋਇਆ ਹੈ)। ਇਹ ਡਿਸਕ 'ਤੇ ਸੇਵ ਹੁੰਦੀ ਹੈ, ਪਰ ਐਪ ਬੰਦ ਕਰਨ ਤੋਂ ਪਹਿਲਾਂ ਚੈਟ ਐਕਸਪੋਰਟ ਕਰੋ।",
    },
    "pt": {
        "until": "Última mensagem substituída por este resumo",
        "continued": "Esta resposta foi continuada {count} vez(es): é a junção de várias respostas do modelo",
        "corrupted": "O histórico guardado no navegador estava corrompido. A cópia do disco foi restaurada.",
        "notsaved": "Não foi possível guardar a conversa no navegador (armazenamento cheio). Fica guardada no disco, mas exporte a conversa antes de fechar a app.",
    },
    "qu": {
        "until": "Qhaway m hurin manaqmi kanchisqa",
        "continued": "Kay ansa {count} kuti kutichisqa: manaqmi achka ansaykunapa tinkisqan",
        "corrupted": "El historial guardado en el navegador estaba dañado. Se ha restaurado la copia del disco.",
        "notsaved": "No se pudo guardar el chat en el navegador (el almacenamiento está lleno). Se guarda en el disco, pero exporta el chat antes de cerrar la app.",
    },
    "ru": {
        "until": "Последнее сообщение, заменённое этим резюме",
        "continued": "Этот ответ продолжался {count} раз(а): это объединение нескольких ответов модели",
        "corrupted": "История, сохранённая в браузере, была повреждена. Копия с диска восстановлена.",
        "notsaved": "Не удалось сохранить чат в браузере (нет свободного места). Он сохраняется на диск, но экспортируйте чат перед закрытием приложения.",
    },
    "ta": {
        "until": "இந்த சுருக்கத்தால் மாற்றப்பட்ட கடைசி செய்தி",
        "continued": "இந்த பதில் {count} முறை தொடர்ந்து முடிக்கப்பட்டது: இது மாடலின் பல பதில்களின் இணைப்பு",
        "corrupted": "உலவாயில் சேமிக்கப்பட்ட பதிவு சிதைந்திருந்தது. டிஸ்கின் நகல் மீட்டெடுக்கப்பட்டது.",
        "notsaved": "உலவாயில் அறைவைச் சேமிக்க முடியவில்லை (சேமிப்பு இடம் நிறைந்துள்ளது). இது டிஸ்கில் சேமிக்கப்படுகிறது, ஆனால் செயலை மூடும் முன் அறைவை ஏற்றுமதி செய்யுங்கள்.",
    },
    "te": {
        "until": "ఈ సారాంశం ద్వారా మార్చబడిన చివరి సందేశం",
        "continued": "ఈ సమాధానం {count} సార్లు కొనసాగించబడింది: ఇది మోడల్ అనేక సమాధానాల కలిసినది",
        "corrupted": "బ్రౌజర్‌లో సేవ్ చేసిన చరిత్ర పొడవదిరిగింది. డిస్క్ నుండి కాపీ పునరుద్ధరించబడింది.",
        "notsaved": "బ్రౌజర్‌లో చాట్‌ను సేవ్ చేయలేకపోయాము (స్టోరేజ్ నిండిపోయింది). ఇది డిస్క్‌లో సేవ్ అవుతుంది, కానీ యాప్ మూసే ముందు చాట్ ఎగుమతి చేయండి.",
    },
    "tr": {
        "until": "Bu özetle değiştirilen son mesaj",
        "continued": "Bu yanıt {count} kez sürdürüldü: modelin birkaç yanıtının birleşimidir",
        "corrupted": "Tarayıcıda kaydedilen geçmiş bozuktu. Diskteki kopya geri yüklendi.",
        "notsaved": "Sohbet tarayıcıya kaydedilemedi (depolama alanı dolu). Diskte kaydediliyor, ancak uygulamayı kapatmadan önce sohbeti dışa aktarın.",
    },
    "ur": {
        "until": "اس خلاصے سے تبدیل ہونے والا آخری پیغام",
        "continued": "اس جواب کو {count} بار جاری رکھا گیا: یہ ماڈل کے کئی جوابات کا مجموعہ ہے",
        "corrupted": "براؤزر میں محفوظ ہسٹوری خراب تھی۔ ڈسک کی نقل بحال کر دی گئی۔",
        "notsaved": "براؤزر میں چیٹ محفوظ نہیں ہو سکی (اسٹوریج مکمل ہے)۔ یہ ڈسک پر محفوظ ہوتا ہے، لیکن ایپ بند کرنے سے پہلے چیٹ ایکسپورٹ کریں۔",
    },
    "vi": {
        "until": "Tin nhắn cuối cùng đã được thay bằng bản tóm tắt này",
        "continued": "Câu trả lời này đã được tiếp tục {count} lần: đó là sự ghép của nhiều câu trả lời của mô hình",
        "corrupted": "Lịch sử lưu trong trình duyệt bị hỏng. Bản sao trên đĩa đã được khôi phục.",
        "notsaved": "Không thể lưu cuộc trò chuyện trong trình duyệt (bộ nhớ đã đầy). Nó được lưu trên đĩa, nhưng hãy xuất cuộc trò chuyện trước khi đóng ứng dụng.",
    },
    "zh": {
        "until": "被此摘要替换的最后一条消息",
        "continued": "此回答已续写 {count} 次：它是模型多个回答的合并",
        "corrupted": "浏览器中保存的历史记录已损坏。已从磁盘副本恢复。",
        "notsaved": "无法在浏览器中保存聊天（存储空间已满）。聊天保存在磁盘上，但请在关闭应用前导出聊天。",
    },
}

# Donde va cada clave.
UBICACION = {
    "until": ("chat", "compaction_until_hint"),
    "continued": ("chat", "response_continued"),
    "corrupted": ("errors", "chats_corrupted"),
    "notsaved": ("errors", "chats_not_saved"),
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

        for key, (seccion, nombre) in UBICACION.items():
            data.setdefault(seccion, collections.OrderedDict())[nombre] = T[code][key]

        with open(path, "w", encoding="utf-8") as fh:
            json.dump(data, fh, ensure_ascii=False, indent=2)
            fh.write("\n")
        changed += 1

    print(f"Idiomas actualizados: {changed}")
    print(
        "Claves anadidas: chat.compaction_until_hint, "
        "errors.chats_corrupted, errors.chats_not_saved"
    )


if __name__ == "__main__":
    main()

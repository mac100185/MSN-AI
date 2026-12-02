#!/usr/bin/env python3
"""
Rellena las claves que faltaban en los 22 idiomas de lang/*.json.

Por que: al comparar cada idioma con es.json (la referencia, 546 claves)
aparecieron 85 CLAVES AUSENTES. No son cosméticas: cuando el usuario esta
en ese idioma la app pinta la clave cruda ("errors.image_paste_failed") en
lugar de un mensaje, porque la busqueda de traduccion falla y cae al
valor por defecto (la propia clave).

Las claves y el motivo de cada una:

  - errors.expert_room_modal_error   -> la sala de expertos no abria (modal
    mal montado) y el usuario no entendia por que no aparecia nada.
  - errors.image_paste_failed        -> fallar al pegar una imagen desde el
    portapapeles noavia aviso, solo un fallo en consola.
  - errors.no_models_for_room       -> al crear una sala sin modelos
    disponibles el boton no hacia nada (ni error ni explicacion).
  - expert_room.error_http_410_chat -> el servidor retiro un modelo (HTTP 410).
    En la sala se decia "se ha eliminado de la sala", pero en el chat
    individual la sala no existe: el texto de la sala mentia. Esta clave es
    la variante correcta para el chat y es la que usa el codigo.
  - messages.image_pasted            -> confirmacion de que la imagen se
    pego bien (antes solo se notifica el error).
  - errors.voice_network_connection  -> error de conexion al usar el
    reconocimiento de voz (faltaba en de y fr).
  - errors.voice_requires_internet   -> el reconocimiento de voz necesita
    internet: hay que decirlo antes de grabarle al usuario.
  - errors.voice_service_not_allowed -> el navegador no da permiso al
    servicio de voz (faltaba en de y fr).
  - errors.voice_start_timeout       -> el servicio de voz no arranco a
    tiempo: el usuario creia que el microfono estaba roto.
  - tooltips.chats_export            -> el boton de exportar los chats no
    tenia texto propio (faltaba en id).

Reglas de este script:

  - SOLO rellena claves ausentes. Si un idioma ya tiene la clave (porque se
    tradujo antes a mano) su texto NO se toca: esas traducciones ya estan
    revisadas.
  - La clave nueva se anade al final de su seccion, igual que hacen el
    resto de scripts de update_*_i18n.py.
  - Idempotente: al reejecutarlo no cambia nada (0 ficheros actualizados).

Uso: python3 tests/tools/update_i18n_completitud.py
"""
import collections
import json
import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
LANG = os.path.join(ROOT, "lang")

# Textos de referencia (los mismos que ya usa es.json / en.json).
ESP = "Error al abrir el modal de sala de expertos"
ESP_PASTE = "Error al pegar la imagen"
ESP_NOMODELOS = "No hay modelos disponibles para crear una sala"
ESP_410 = (
    "🗑️ {model}: Este modelo fue retirado del servidor y ya no está "
    "disponible. Se ha eliminado de la lista de modelos."
)
ESP_PASTED = "Imagen pegada correctamente"
ESP_VNET = (
    "⚠️ Error de conexión. El reconocimiento de voz requiere internet. "
    "Verifica tu conexión y vuelve a intentarlo."
)
ESP_VINTERNET = (
    "⚠️ El reconocimiento de voz requiere conexión a internet. Por favor, "
    "conéctate y vuelve a intentarlo."
)
ESP_VNOTALLOWED = "Servicio de reconocimiento de voz no disponible."
ESP_VTIMEOUT = (
    "⚠️ No se pudo conectar al servicio de reconocimiento de voz. "
    "Verifica tu conexión a internet."
)
ESP_EXPORT = "Exportar chats"

# Traduccion por codigo de idioma. Para las claves que ya existen en
# algunos idiomas se copia aqui su texto actual (para poder restaurarlo si
# un dia se pierde) y para las que faltan se escribe la traduccion nueva.
T = {
    "es": {
        "modal": ESP,
        "paste": ESP_PASTE,
        "nomodelos": ESP_NOMODELOS,
        "e410chat": ESP_410,
        "pasted": ESP_PASTED,
        "vnet": ESP_VNET,
        "vinternet": ESP_VINTERNET,
        "vnotallowed": ESP_VNOTALLOWED,
        "vtimeout": ESP_VTIMEOUT,
        "export": ESP_EXPORT,
    },
    "en": {
        "modal": "Error opening expert room modal",
        "paste": "Error pasting image",
        "nomodelos": "No models available to create a room",
        "e410chat": (
            "🗑️ {model}: This model was retired by the server and is no "
            "longer available. It has been removed from the model list."
        ),
        "pasted": "Image pasted successfully",
        "vnet": (
            "⚠️ Connection error. Voice recognition requires internet. "
            "Check your connection and try again."
        ),
        "vinternet": (
            "⚠️ Voice recognition requires an internet connection. "
            "Please connect and try again."
        ),
        "vnotallowed": "Voice recognition service not available.",
        "vtimeout": (
            "⚠️ Could not connect to the voice recognition service. "
            "Check your internet connection."
        ),
        "export": "Export chats",
    },
    "ar": {
        "modal": "خطأ أثناء فتح نافذة غرفة الخبراء",
        "paste": "خطأ أثناء لصق الصورة",
        "nomodelos": "لا توجد نماذج متاحة لإنشاء غرفة",
        "e410chat": (
            "🗑️ {model}: أزال الخادم هذا النموذج ولم يعد متاحاً. "
            "تمت إزالته من قائمة النماذج."
        ),
        "pasted": "تم لصق الصورة بنجاح",
        "vnet": (
            "⚠️ خطأ في الاتصال. يتطلب التعرف على الصوت اتصالاً بالإنترنت. "
            "تحقق من اتصالك وحاول مرة أخرى."
        ),
        "vinternet": (
            "⚠️ يتطلب التعرف على الصوت اتصالاً بالإنترنت. "
            "يرجى الاتصال وحاول مرة أخرى."
        ),
        "vnotallowed": "خدمة التعرف على الصوت غير متاحة.",
        "vtimeout": (
            "⚠️ لم نتمكن من الاتصال بخدمة التعرف على الصوت. "
            "تحقق من اتصالك بالإنترنت."
        ),
        "export": "تصدير المحادثات",
    },
    "ay": {
        "modal": "Yatiqirinaka uta modalxa jichh'arinxa pantjata",
        "paste": "Uñacht'awi apthapitañanxa pantjata",
        "nomodelos": "Uta lurañataki modelo mana utjkiti",
        "e410chat": (
            "🗑️ {model}: Kayta apu tinkingichka, manaraq kay. "
            "Modelo listamanta apusqa."
        ),
        "pasted": "Uñacht'awi walikilla apthapita",
        "vnet": (
            "⚠️ Mayacht'awi pantjata. Aru yatiñanaxa interneti wakisiwa. "
            "Mayacht'awi uñjaña ukata mayampi yant'aña."
        ),
        "vinternet": (
            "⚠️ Aru yatiñanaxa internet mayacht'awi wakisiwa. "
            "Mayacht'añamawa ukata mayampi yant'aña."
        ),
        "vnotallowed": "Aru yatiñana yanapt'awi janiwa utjkiti.",
        "vtimeout": (
            "⚠️ Aru yatiñana yanapt'awiru janiwa mayacht'añjamäkiti. "
            "Internet mayacht'awi uñjaña."
        ),
        "export": "Aruskipawinaka mistsuña",
    },
    "bn": {
        "modal": "বিশেষজ্ঞ ঘর মডাল খোলার ত্রুটি",
        "paste": "ছবি পেস্ট করার সময় ত্রুটি",
        "nomodelos": "রুম তৈরি করার জন্য কোনো মডেল নেই",
        "e410chat": (
            "🗑️ {model}: সার্ভার এই মডেলটি অবসরণ করেছে, তাই এটি আর উপলব্ধ নয়। "
            "এটি মডেলের তালিকা থেকে সরানো হয়েছে।"
        ),
        "pasted": "ছবি সফলভাবে পেস্ট করা হয়েছে",
        "vnet": (
            "⚠️ সংযোগে ত্রুটি। ভয়েস রিকগনিশনের জন্য ইন্টারনেট প্রয়োজন। "
            "আপনার সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।"
        ),
        "vinternet": (
            "⚠️ ভয়েস রিকগনিশনের জন্য ইন্টারনেট সংযোগ প্রয়োজন। "
            "অনুগ্রহ করে সংযোগ করে আবার চেষ্টা করুন।"
        ),
        "vnotallowed": "ভয়েস রিকগনিশন সেবা উপলব্ধ নয়।",
        "vtimeout": (
            "⚠️ ভয়েস রিকগনিশন সেবার সাথে সংযোগ করা যায়নি। "
            "আপনার ইন্টারনেট সংযোগ পরীক্ষা করুন।"
        ),
        "export": "চ্যাট রপ্তানি করুন",
    },
    "de": {
        "modal": "Fehler beim Öffnen des Expertenraum-Modals",
        "paste": "Fehler beim Einfügen des Bildes",
        "nomodelos": "Keine Modelle verfügbar, um einen Raum zu erstellen",
        "e410chat": (
            "🗑️ {model}: Dieses Modell wurde vom Server stillgelegt und ist "
            "nicht mehr verfügbar. Es wurde aus der Modellliste entfernt."
        ),
        "pasted": "Bild erfolgreich eingefügt",
        "vnet": (
            "⚠️ Verbindungsfehler. Die Spracherkennung benötigt eine "
            "Internetverbindung. Überprüfen Sie Ihre Verbindung und "
            "versuchen Sie es erneut."
        ),
        "vinternet": (
            "⚠️ Die Spracherkennung benötigt eine Internetverbindung. "
            "Bitte verbinden Sie sich und versuchen Sie es erneut."
        ),
        "vnotallowed": "Spracherkennungsdienst nicht verfügbar.",
        "vtimeout": (
            "⚠️ Verbindung zum Spracherkennungsdienst nicht möglich. "
            "Überprüfen Sie Ihre Internetverbindung."
        ),
        "export": "Chats exportieren",
    },
    "fr": {
        "modal": "Erreur lors de l'ouverture du modal de salle d'experts",
        "paste": "Erreur lors du collage de l'image",
        "nomodelos": "Aucun modèle disponible pour créer une salle",
        "e410chat": (
            "🗑️ {model} : Ce modèle a été retiré par le serveur et n'est "
            "plus disponible. Il a été retiré de la liste des modèles."
        ),
        "pasted": "Image collée avec succès",
        "vnet": (
            "⚠️ Erreur de connexion. La reconnaissance vocale nécessite une "
            "connexion Internet. Vérifiez votre connexion et réessayez."
        ),
        "vinternet": (
            "⚠️ La reconnaissance vocale nécessite une connexion Internet. "
            "Veuillez vous connecter et réessayez."
        ),
        "vnotallowed": "Service de reconnaissance vocale non disponible.",
        "vtimeout": (
            "⚠️ Impossible de se connecter au service de reconnaissance "
            "vocale. Vérifiez votre connexion Internet."
        ),
        "export": "Exporter les chats",
    },
    "hi": {
        "modal": "विशेषज्ञ कक्ष मोडल खोलने में त्रुटि",
        "paste": "छवि पेस्ट करने में त्रुटि",
        "nomodelos": "कमरा बनाने के लिए कोई मॉडल उपलब्ध नहीं है",
        "e410chat": (
            "🗑️ {model}: सर्वर ने इस मॉडल को सेवा से हटा दिया है, यह अब "
            "उपलब्ध नहीं है। इसे मॉडल सूची से हटा दिया गया है।"
        ),
        "pasted": "छवि सफलतापूर्वक पेस्ट कर दी गई",
        "vnet": (
            "⚠️ कनेक्शन में त्रुटि। वॉयस रिकग्निशन के लिए इंटरनेट आवश्यक है। "
            "अपना कनेक्शन जाँचें और फिर से कोशिश करें।"
        ),
        "vinternet": (
            "⚠️ वॉयस रिकग्निशन के लिए इंटरनेट कनेक्शन आवश्यक है। "
            "कृपया कनेक्ट करें और फिर से कोशिश करें।"
        ),
        "vnotallowed": "वॉयस रिकग्निशन सेवा उपलब्ध नहीं है।",
        "vtimeout": (
            "⚠️ वॉयस रिकग्निशन सेवा से कनेक्ट नहीं हो सका। "
            "अपना इंटरनेट कनेक्शन जाँचें।"
        ),
        "export": "चैट निर्यात करें",
    },
    "id": {
        "modal": "Kesalahan saat membuka modal ruang ahli",
        "paste": "Kesalahan saat menempel gambar",
        "nomodelos": "Tidak ada model yang tersedia untuk membuat ruang",
        "e410chat": (
            "🗑️ {model}: Model ini telah dihentikan oleh server dan tidak "
            "lagi tersedia. Model ini telah dihapus dari daftar model."
        ),
        "pasted": "Gambar berhasil ditempel",
        "vnet": (
            "⚠️ Kesalahan koneksi. Pengenalan suara memerlukan internet. "
            "Periksa koneksi Anda dan coba lagi."
        ),
        "vinternet": (
            "⚠️ Pengenalan suara memerlukan koneksi internet. "
            "Silakan terhubung dan coba lagi."
        ),
        "vnotallowed": "Layanan pengenalan suara tidak tersedia.",
        "vtimeout": (
            "⚠️ Tidak dapat terhubung ke layanan pengenalan suara. "
            "Periksa koneksi internet Anda."
        ),
        "export": "Ekspor obrolan",
    },
    "ja": {
        "modal": "エキスパートルームモーダルを開くエラー",
        "paste": "画像の貼り付けエラー",
        "nomodelos": "ルームを作成するために利用可能なモデルがありません",
        "e410chat": (
            "🗑️ {model}: このモデルはサーバーから提供終了しており、"
            "利用できません。モデル一覧から削除しました。"
        ),
        "pasted": "画像が正常に貼り付けられました",
        "vnet": (
            "⚠️ 接続エラーです。音声認識にはインターネット接続が必要です。"
            "接続を確認して、もう一度お試しください。"
        ),
        "vinternet": (
            "⚠️ 音声認識にはインターネット接続が必要です。"
            "接続してから、もう一度お試しください。"
        ),
        "vnotallowed": "音声認識サービスを利用できません。",
        "vtimeout": (
            "⚠️ 音声認識サービスに接続できませんでした。"
            "インターネット接続を確認してください。"
        ),
        "export": "チャットをエクスポート",
    },
    "ko": {
        "modal": "전문가 방 모달 열기 오류",
        "paste": "이미지 붙여넣기 오류",
        "nomodelos": "방을 만들 수 있는 모델이 없습니다",
        "e410chat": (
            "🗑️ {model}: 이 모델은 서버에서 지원이 종료되어 더 이상 사용할 "
            "수 없습니다. 모델 목록에서 제거했습니다."
        ),
        "pasted": "이미지가 성공적으로 붙여넣기되었습니다",
        "vnet": (
            "⚠️ 연결 오류입니다. 음성 인식에는 인터넷 연결이 필요합니다. "
            "연결을 확인한 뒤 다시 시도하세요."
        ),
        "vinternet": (
            "⚠️ 음성 인식에는 인터넷 연결이 필요합니다. "
            "연결한 뒤 다시 시도하세요."
        ),
        "vnotallowed": "음성 인식 서비스를 사용할 수 없습니다.",
        "vtimeout": (
            "⚠️ 음성 인식 서비스에 연결하지 못했습니다. "
            "인터넷 연결을 확인하세요."
        ),
        "export": "채팅 내보내기",
    },
    "mr": {
        "modal": "तज्ञ खोली मोडल उघडण्यात त्रुटी",
        "paste": "प्रतिमा पेस्ट करण्यात त्रुटी",
        "nomodelos": "खोली तयार करण्यासाठी कोणतेही मॉडेल उपलब्ध नाहीत",
        "e410chat": (
            "🗑️ {model}: सर्व्हरने हे मॉडेल सेवांमधून काढून टाकले आहे, "
            "हे आता उपलब्ध नाही. ते मॉडेल यादीतून काढून टाकले गेले आहे."
        ),
        "pasted": "प्रतिमा यशस्वीरित्या पेस्ट केली गेली",
        "vnet": (
            "⚠️ कनेक्शन त्रुटी. व्हॉइस रिकग्निशनसाठी इंटरनेट आवश्यक आहे. "
            "तुमचे कनेक्शन तपासा आणि पुन्हा प्रयत्न करा."
        ),
        "vinternet": (
            "⚠️ व्हॉइस रिकग्निशनसाठी इंटरनेट कनेक्शन आवश्यक आहे. "
            "कृपया कनेक्ट करा आणि पुन्हा प्रयत्न करा."
        ),
        "vnotallowed": "व्हॉइस रिकग्निशन सेवा उपलब्ध नाही.",
        "vtimeout": (
            "⚠️ व्हॉइस रिकग्निशन सेवेला कनेक्ट करता आले नाही. "
            "तुमचे इंटरनेट कनेक्शन तपासा."
        ),
        "export": "चैट निर्यात करा",
    },
    "pa": {
        "modal": "ਮਾਹਰ ਕਮਰਾ ਮੋਡਲ ਖੋਲਣ ਵਿੱਚ ਗ਼ਲਤੀ",
        "paste": "ਤਸਵੀਰ ਪੇਸਟ ਕਰਨ ਵਿੱਚ ਗ਼ਲਤੀ",
        "nomodelos": "ਕਮਰਾ ਬਣਾਉਣ ਲਈ ਕੋਈ ਮਾਡਲ ਉਪਲਬਧ ਨਹੀਂ ਹੈ",
        "e410chat": (
            "🗑️ {model}: ਸਰਵਰ ਨੇ ਇਹ ਮਾਡਲ ਸੇਵਾ ਤੋਂ ਹਟਾ ਦਿੱਤਾ ਹੈ, "
            "ਹੁਣ ਉਪਲਬਧ ਨਹੀਂ ਹੈ। ਇਸ ਨੂੰ ਮਾਡਲ ਸੂਚੀ ਤੋਂ ਹਟਾ ਦਿੱਤਾ ਗਿਆ ਹੈ।"
        ),
        "pasted": "ਤਸਵੀਰ ਸਫਲਤਾ ਨਾਲ ਪੇਸਟ ਕੀਤੀ ਗਈ",
        "vnet": (
            "⚠️ ਕਨੈਕਸ਼ਨ ਗ਼ਲਤੀ। ਆਵਾਜ਼ ਪਛਾਣ ਲਈ ਇੰਟਰਨੈੱਟ ਲੋੜੀਂਦਾ ਹੈ। "
            "ਆਪਣਾ ਕਨੈਕਸ਼ਨ ਜਾਂਚੋ ਅਤੇ ਦੁਬਾਰਾ ਕੋਸ਼ਿਸ਼ ਕਰੋ।"
        ),
        "vinternet": (
            "⚠️ ਆਵਾਜ਼ ਪਛਾਣ ਲਈ ਇੰਟਰਨੈੱਟ ਕਨੈਕਸ਼ਨ ਲੋੜੀਂਦਾ ਹੈ। "
            "ਕਿਰਪਾ ਕਰਕੇ ਕਨੈਕਟ ਕਰੋ ਅਤੇ ਦੁਬਾਰਾ ਕੋਸ਼ਿਸ਼ ਕਰੋ।"
        ),
        "vnotallowed": "ਆਵਾਜ਼ ਪਛਾਣ ਸੇਵਾ ਉਪਲਬਧ ਨਹੀਂ ਹੈ।",
        "vtimeout": (
            "⚠️ ਆਵਾਜ਼ ਪਛਾਣ ਸੇਵਾ ਨਾਲ ਕਨੈਕਟ ਨਹੀਂ ਹੋ ਸਕਿਆ। "
            "ਆਪਣਾ ਇੰਟਰਨੈੱਟ ਕਨੈਕਸ਼ਨ ਜਾਂਚੋ।"
        ),
        "export": "ਚੈਟ ਐਕਸਪੋਰਟ ਕਰੋ",
    },
    "pt": {
        "modal": "Erro ao abrir modal de sala de especialistas",
        "paste": "Erro ao colar imagem",
        "nomodelos": "Nenhum modelo disponível para criar uma sala",
        "e410chat": (
            "🗑️ {model}: Este modelo foi retirado pelo servidor e já não "
            "está disponível. Foi removido da lista de modelos."
        ),
        "pasted": "Imagem colada com sucesso",
        "vnet": (
            "⚠️ Erro de ligação. O reconhecimento de voz requer internet. "
            "Verifique a sua ligação e tente novamente."
        ),
        "vinternet": (
            "⚠️ O reconhecimento de voz requer uma ligação à internet. "
            "Por favor, ligue-se e tente novamente."
        ),
        "vnotallowed": "Serviço de reconhecimento de voz indisponível.",
        "vtimeout": (
            "⚠️ Não foi possível ligar ao serviço de reconhecimento de voz. "
            "Verifique a sua ligação à internet."
        ),
        "export": "Exportar chats",
    },
    "qu": {
        "modal": "Yachaqkuna wasi modal-ta akllaypi pantay",
        "paste": "Siq'i ruwayta yapasqan pantay",
        "nomodelos": "Mana modelo kanmi wasi-ta ruwaykupaq",
        "e410chat": (
            "🗑️ {model}: Kayta mana kachkan, manaraq kay. "
            "Modelo listamanta lluqsichisqa."
        ),
        "pasted": "Siq'i ruway allinllamanta yapasqa",
        "vnet": (
            "⚠️ Tinkiypi pantay. Kunka riqsiy Internet tinkiyta "
            "munanchis. Tinkiyta qhaway, chaymanta hukmanta ruray."
        ),
        "vinternet": (
            "⚠️ Kunka riqsiy Internet tinkiyta munanchis. "
            "Tinkiy, chaymanta hukmanta ruray."
        ),
        "vnotallowed": "Kunka riqsiy servisqa mana kanchisqachu.",
        "vtimeout": (
            "⚠️ Kunka riqsiy serviceman tinkiyta mana atisqachu. "
            "Internet tinkiyta qhaway."
        ),
        "export": "Rimanakuykunata lluqsichiy",
    },
    "ru": {
        "modal": "Ошибка открытия модального окна комнаты экспертов",
        "paste": "Ошибка при вставке изображения",
        "nomodelos": "Нет доступных моделей для создания комнаты",
        "e410chat": (
            "🗑️ {model}: Эта модель выведена из эксплуатации сервером и "
            "больше недоступна. Она удалена из списка моделей."
        ),
        "pasted": "Изображение успешно вставлено",
        "vnet": (
            "⚠️ Ошибка соединения. Для распознавания голоса нужен интернет. "
            "Проверьте соединение и попробуйте снова."
        ),
        "vinternet": (
            "⚠️ Для распознавания голоса нужно подключение к интернету. "
            "Пожалуйста, подключитесь и попробуйте снова."
        ),
        "vnotallowed": "Служба распознавания голоса недоступна.",
        "vtimeout": (
            "⚠️ Не удалось подключиться к службе распознавания голоса. "
            "Проверьте подключение к интернету."
        ),
        "export": "Экспортировать чаты",
    },
    "ta": {
        "modal": "நிபுணர் அறை மோடலைத் திறப்பதில் பிழை",
        "paste": "படத்தை ஒட்டுவதில் பிழை",
        "nomodelos": "அறையை உருவாக்க மாட்டிய மாதிரிகள் இல்லை",
        "e410chat": (
            "🗑️ {model}: இந்த மாதிரி சேர்வரால் இழக்கப்பட்டது, இது இனி "
            "கிடைக்காது. மாதிரி பட்டியலிலிருந்து அகற்றப்பட்டது."
        ),
        "pasted": "படம் வெற்றிகரமாக ஒட்டப்பட்டது",
        "vnet": (
            "⚠️ இணைப்பு பிழை. குரல் அங்கீகாரத்திற்கு இண்டர்நெட் தேவை. "
            "உங்கள் இணைப்பைச் சரிபார்த்து மீண்டும் முயற்சிக்கவும்."
        ),
        "vinternet": (
            "⚠️ குரல் அங்கீகாரத்திற்கு இண்டர்நெட் இணைப்பு தேவை. "
            "இணைந்து மீண்டும் முயற்சிக்கவும்."
        ),
        "vnotallowed": "குரல் அங்கீகார சேவை கிடைக்கவில்லை.",
        "vtimeout": (
            "⚠️ குரல் அங்கீகார சேவையுடன் இணைக்க முடியவில்லை. "
            "உங்கள் இண்டர்நெட் இணைப்பைச் சரிபார்க்கவும்."
        ),
        "export": "அரட்டைகளை ஏற்றுமதி செய்யவும்",
    },
    "te": {
        "modal": "నిపుణుల గది మోడల్ తెరవడంలో లోపం",
        "paste": "చిత్రాన్ని పేస్ట్ చేయడంలో లోపం",
        "nomodelos": "గది సృష్టించడానికి ఏ మోడల్‌లు అందుబాటులో లేవు",
        "e410chat": (
            "🗑️ {model}: సర్వర్ ఈ మోడల్‌ను తొలగించింది, ఇకపై అందుబాటులో "
            "లేదు. ఇది మోడల్ జాబితా నుంచి తీసివేయబడింది."
        ),
        "pasted": "చిత్రం విజయవంతంగా పేస్ట్ చేయబడింది",
        "vnet": (
            "⚠️ కనెక్షన్ లోపం. వాయిస్ రికగ్నిషన్ కోసం ఇంటర్నెట్ "
            "అవసరం. మీ కనెక్షన్‌ను తనిఖీ చేసి మళ్లీ ప్రయత్నించండి."
        ),
        "vinternet": (
            "⚠️ వాయిస్ రికగ్నిషన్ కోసం ఇంటర్నెట్ కనెక్షన్ అవసరం. "
            "దయచేసి కనెక్ట్ అయి మళ్లీ ప్రయత్నించండి."
        ),
        "vnotallowed": "వాయిస్ రికగ్నిషన్ సేవ అందుబాటులో లేదు.",
        "vtimeout": (
            "⚠️ వాయిస్ రికగ్నిషన్ సేవతో కనెక్ట్ కాలేదు. "
            "మీ ఇంటర్నెట్ కనెక్షన్‌ను తనిఖీ చేయండి."
        ),
        "export": "చాట్‌లను ఎగుమతి చేయండి",
    },
    "tr": {
        "modal": "Uzman odası penceresini açma hatası",
        "paste": "Görseli yapıştırma hatası",
        "nomodelos": "Oda oluşturmak için kullanılabilir model yok",
        "e410chat": (
            "🗑️ {model}: Bu model sunucu tarafından kaldırıldı ve artık "
            "mevcut değil. Model listesinden çıkarıldı."
        ),
        "pasted": "Görsel başarıyla yapıştırıldı",
        "vnet": (
            "⚠️ Bağlantı hatası. Ses tanıma için internet gerekiyor. "
            "Bağlantınızı kontrol edip tekrar deneyin."
        ),
        "vinternet": (
            "⚠️ Ses tanıma için internet bağlantısı gerekiyor. "
            "Lütfen bağlanıp tekrar deneyin."
        ),
        "vnotallowed": "Ses tanıma servisi kullanılamıyor.",
        "vtimeout": (
            "⚠️ Ses tanıma servisine bağlanılamadı. "
            "İnternet bağlantınızı kontrol edin."
        ),
        "export": "Sohbetleri dışa aktar",
    },
    "ur": {
        "modal": "ماہران کے کمرے کا ماڈل کھولنے میں خرابی",
        "paste": "تصویر پیسٹ کرنے میں خرابی",
        "nomodelos": "کمرہ بنانے کے لیے کوئی ماڈل دستیاب نہیں",
        "e410chat": (
            "🗑️ {model}: سرور نے یہ ماڈل ریٹائر کر دیا ہے، یہ اب دستیاب "
            "نہیں۔ اسے ماڈل فہرست سے ہٹا دیا گیا ہے۔"
        ),
        "pasted": "تصویر کامیابی سے پیسٹ ہو گئی",
        "vnet": (
            "⚠️ کنکشن میں خرابی۔ آواز کی شناخت کے لیے انٹرنیٹ درکار ہے۔ "
            "اپنا کنکشن چیک کر کے دوبارہ کوشش کریں۔"
        ),
        "vinternet": (
            "⚠️ آواز کی شناخت کے لیے انٹرنیٹ کنکشن درکار ہے۔ "
            "براہِ کرم کنکٹ ہو کر دوبارہ کوشش کریں۔"
        ),
        "vnotallowed": "آواز کی شناخت کی سروس دستیاب نہیں۔",
        "vtimeout": (
            "⚠️ آواز کی شناخت کی سروس سے کنکٹ نہیں ہو سکے۔ "
            "اپنا انٹرنیٹ کنکشن چیک کریں۔"
        ),
        "export": "چیٹس برآمد کریں",
    },
    "vi": {
        "modal": "Lỗi mở hộp thoại phòng chuyên gia",
        "paste": "Lỗi dán hình ảnh",
        "nomodelos": "Không có mô hình nào để tạo phòng",
        "e410chat": (
            "🗑️ {model}: Mô hình này đã bị máy chủ ngừng cung cấp và không "
            "còn khả dụng. Nó đã được gỡ khỏi danh sách mô hình."
        ),
        "pasted": "Đã dán hình ảnh thành công",
        "vnet": (
            "⚠️ Lỗi kết nối. Nhận dạng giọng nói cần có internet. "
            "Hãy kiểm tra kết nối rồi thử lại."
        ),
        "vinternet": (
            "⚠️ Nhận dạng giọng nói cần có kết nối internet. "
            "Vui lòng kết nối rồi thử lại."
        ),
        "vnotallowed": "Dịch vụ nhận dạng giọng nói không khả dụng.",
        "vtimeout": (
            "⚠️ Không thể kết nối với dịch vụ nhận dạng giọng nói. "
            "Hãy kiểm tra kết nối internet của bạn."
        ),
        "export": "Xuất trò chuyện",
    },
    "zh": {
        "modal": "打开专家室模态框时出错",
        "paste": "粘贴图片时出错",
        "nomodelos": "没有可用的模型来创建房间",
        "e410chat": (
            "🗑️ {model}：该模型已被服务器下线，不再可用，已从模型列表中移除。"
        ),
        "pasted": "图片粘贴成功",
        "vnet": (
            "⚠️ 连接错误。语音识别需要互联网连接。"
            "请检查你的网络连接后重试。"
        ),
        "vinternet": (
            "⚠️ 语音识别需要互联网连接。"
            "请先连接网络后重试。"
        ),
        "vnotallowed": "语音识别服务不可用。",
        "vtimeout": (
            "⚠️ 无法连接到语音识别服务。"
            "请检查你的互联网连接。"
        ),
        "export": "导出聊天",
    },
}

# Donde va cada clave.
UBICACION = {
    "modal": ("errors", "expert_room_modal_error"),
    "paste": ("errors", "image_paste_failed"),
    "nomodelos": ("errors", "no_models_for_room"),
    "e410chat": ("expert_room", "error_http_410_chat"),
    "pasted": ("messages", "image_pasted"),
    "vnet": ("errors", "voice_network_connection"),
    "vinternet": ("errors", "voice_requires_internet"),
    "vnotallowed": ("errors", "voice_service_not_allowed"),
    "vtimeout": ("errors", "voice_start_timeout"),
    "export": ("tooltips", "chats_export"),
}

# La clave del chat 410 lleva {model}: si se pierde, el texto sale con la
# marca literal en pantalla.
CON_MARCADOR = {"e410chat"}


def main():
    files = sorted(
        f
        for f in os.listdir(LANG)
        if f.endswith(".json") and f != "index.json"
    )
    actualizados = 0
    anadidas_total = 0

    for nombre in files:
        codigo = nombre[:-5]
        if codigo not in T:
            raise SystemExit(f"Falta traduccion para {codigo}")
        ruta = os.path.join(LANG, nombre)
        with open(ruta, encoding="utf-8") as f:
            datos = json.load(f, object_pairs_hook=collections.OrderedDict)

        anadidas = []
        for clave, (seccion, nombre_clave) in UBICACION.items():
            texto = T[codigo][clave]
            if clave in CON_MARCADOR and "{model}" not in texto:
                raise SystemExit(f"{nombre}: {clave} ha perdido el marcador {{model}}")
            bloque = datos.setdefault(seccion, collections.OrderedDict())
            if nombre_clave in bloque:
                # Ya traducida a mano: no se toca.
                continue
            bloque[nombre_clave] = texto
            anadidas.append(f"{seccion}.{nombre_clave}")

        with open(ruta, "w", encoding="utf-8") as f:
            json.dump(datos, f, ensure_ascii=False, indent=2)
            f.write("\n")

        if anadidas:
            actualizados += 1
            anadidas_total += len(anadidas)
            print(f"  ✅ {nombre}: {len(anadidas)} claves añadidas")
            for clave in anadidas:
                print(f"       + {clave}")
        else:
            print(f"  ✅ {nombre}: sin cambios")

    print(f"\n  {actualizados} ficheros actualizados, {anadidas_total} claves añadidas.")


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""
Anade las claves de la ronda E36 para explicar el motivo de la compactacion
en los 22 idiomas.

Nuevas (dentro de la seccion "chat"):
  compaction_reason_server_too_old    el servidor es anterior a la version
                                       que introdujo la compactacion
  compaction_reason_endpoint_missing  al servidor le falta la ruta
  compaction_reason_network           no se pudo contactar con el servidor
  compaction_reason_no_server         no hay servidor configurado
"""
import json
import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))

T = {
"es": {
 "compaction_reason_server_too_old": "el servidor es demasiado antiguo: hace falta Ollama 0.34.0 o superior",
 "compaction_reason_endpoint_missing": "al servidor le falta la ruta de compactación",
 "compaction_reason_network": "no se pudo contactar con el servidor",
 "compaction_reason_no_server": "no hay ningún servidor configurado",
},
"en": {
 "compaction_reason_server_too_old": "the server is too old: Ollama 0.34.0 or newer is required",
 "compaction_reason_endpoint_missing": "the server is missing the compaction route",
 "compaction_reason_network": "the server could not be reached",
 "compaction_reason_no_server": "no server is configured",
},
"ar": {
 "compaction_reason_server_too_old": "الخادم قديم جدًا: يلزم Ollama 0.34.0 أو أحدث",
 "compaction_reason_endpoint_missing": "مسار الضغط غير موجود في الخادم",
 "compaction_reason_network": "تعذّر الوصول إلى الخادم",
 "compaction_reason_no_server": "لا يوجد خادم مُهيّأ",
},
"ay": {
 "compaction_reason_server_too_old": "servidor too old: Ollama 0.34.0 o mas qhawaytañ",
 "compaction_reason_endpoint_missing": "servisorpi mana compaction ñank'a riyana",
 "compaction_reason_network": "servisora mana tinkichisqa",
 "compaction_reason_no_server": "mana servidor imayna",
},
"bn": {
 "compaction_reason_server_too_old": "সার্ভারটি খুব পুরোনো: Ollama 0.34.0 বা নতুন সংস্করণ প্রয়োজন",
 "compaction_reason_endpoint_missing": "সার্ভারে কম্প্যাকশন রুট নেই",
 "compaction_reason_network": "সার্ভারের সাথে যোগাযোগ করা গেল না",
 "compaction_reason_no_server": "কোনো সার্ভার কনফিগার করা নেই",
},
"de": {
 "compaction_reason_server_too_old": "der Server ist zu alt: Ollama 0.34.0 oder neuer wird benötigt",
 "compaction_reason_endpoint_missing": "dem Server fehlt die Kompaktierungs-Route",
 "compaction_reason_network": "der Server war nicht erreichbar",
 "compaction_reason_no_server": "es ist kein Server konfiguriert",
},
"fr": {
 "compaction_reason_server_too_old": "le serveur est trop ancien : Ollama 0.34.0 ou plus récent est nécessaire",
 "compaction_reason_endpoint_missing": "il manque au serveur la route de compactation",
 "compaction_reason_network": "le serveur n'a pas pu être joint",
 "compaction_reason_no_server": "aucun serveur n'est configuré",
},
"hi": {
 "compaction_reason_server_too_old": "सर्वर बहुत पुराना है: Ollama 0.34.0 या उससे नया चाहिए",
 "compaction_reason_endpoint_missing": "सर्वर में कंपैक्शन मार्ग नहीं है",
 "compaction_reason_network": "सर्वर तक नहीं पहुँच सके",
 "compaction_reason_no_server": "कोई सर्वर कॉन्फ़िगर नहीं है",
},
"id": {
 "compaction_reason_server_too_old": "server terlalu lama: perlu Ollama 0.34.0 atau yang lebih baru",
 "compaction_reason_endpoint_missing": "rute kompresi tidak ada di server",
 "compaction_reason_network": "server tidak dapat dihubungi",
 "compaction_reason_no_server": "tidak ada server yang dikonfigurasi",
},
"ja": {
 "compaction_reason_server_too_old": "サーバーが古すぎます: Ollama 0.34.0 以降が必要です",
 "compaction_reason_endpoint_missing": "サーバーに圧縮用のルートがありません",
 "compaction_reason_network": "サーバーに接続できませんでした",
 "compaction_reason_no_server": "サーバーが設定されていません",
},
"ko": {
 "compaction_reason_server_too_old": "서버가 너무 오래되었습니다: Ollama 0.34.0 이상이 필요합니다",
 "compaction_reason_endpoint_missing": "서버에 압축 경로가 없습니다",
 "compaction_reason_network": "서버에 연결할 수 없습니다",
 "compaction_reason_no_server": "설정된 서버가 없습니다",
},
"mr": {
 "compaction_reason_server_too_old": "सर्व्हर खूप जुनी आहे: Ollama 0.34.0 किंवा त्याहून नवीन आवश्यक आहे",
 "compaction_reason_endpoint_missing": "सर्व्हरवर compaction मार्ग नाही",
 "compaction_reason_network": "सर्व्हरशी संपर्क साधता आला नाही",
 "compaction_reason_no_server": "कोणताही सर्व्हर कॉन्फिगर केलेला नाही",
},
"pa": {
 "compaction_reason_server_too_old": "ਸਰਵਰ ਬਹੁਤ ਪੁਰਾਣਾ ਹੈ: Ollama 0.34.0 ਜਾਂ ਨਵਾਂ ਚਾਹੀਦਾ ਹੈ",
 "compaction_reason_endpoint_missing": "ਸਰਵਰ ਵਿੱਚ compaction ਰੂਟ ਨਹੀਂ ਹੈ",
 "compaction_reason_network": "ਸਰਵਰ ਨਾਲ ਸੰਪਰਕ ਨਹੀਂ ਹੋ ਸਕਿਆ",
 "compaction_reason_no_server": "ਕੋਈ ਸਰਵਰ ਕੌਂਫਿਗਰ ਨਹੀਂ ਹੈ",
},
"pt": {
 "compaction_reason_server_too_old": "o servidor é demasiado antigo: é preciso Ollama 0.34.0 ou mais recente",
 "compaction_reason_endpoint_missing": "ao servidor falta a rota de compactação",
 "compaction_reason_network": "não foi possível contactar o servidor",
 "compaction_reason_no_server": "não há nenhum servidor configurado",
},
"qu": {
 "compaction_reason_server_too_old": "servidormanta unaymana: Ollama 0.34.0 o mas hinaq",
 "compaction_reason_endpoint_missing": "servisormanpi mana compaction ñank'a riyana",
 "compaction_reason_network": "servisormanta manarañ tinkisqachu",
 "compaction_reason_no_server": "mana servidor imayna",
},
"ru": {
 "compaction_reason_server_too_old": "сервер слишком старый: нужен Ollama 0.34.0 или новее",
 "compaction_reason_endpoint_missing": "на сервере нет маршрута компактификации",
 "compaction_reason_network": "не удалось связаться с сервером",
 "compaction_reason_no_server": "сервер не настроен",
},
"ta": {
 "compaction_reason_server_too_old": "சேவிகர் மிகவும் பழையது: Ollama 0.34.0 அல்லது புதியது தேவை",
 "compaction_reason_endpoint_missing": "சேவிகரில் சுருக்கும் பாதை இல்லை",
 "compaction_reason_network": "சேவிகரை அணுக முடியவில்லை",
 "compaction_reason_no_server": "எந்த சேவிகரும் அமைக்கப்படவில்லை",
},
"te": {
 "compaction_reason_server_too_old": "సర్వర్ చాలా పాతదైంది: Ollama 0.34.0 లేదా కొత్తది అవసరం",
 "compaction_reason_endpoint_missing": "సర్వర్‌లో కంప్రెషన్ మార్గం లేదు",
 "compaction_reason_network": "సర్వర్‌ను చేరుకోలేకపోయాము",
 "compaction_reason_no_server": "సర్వర్ కన్ఫిగర్ చేయలేదు",
},
"tr": {
 "compaction_reason_server_too_old": "sunucu çok eski: Ollama 0.34.0 veya üzeri gerekiyor",
 "compaction_reason_endpoint_missing": "sunucuda sıkıştırma rotası yok",
 "compaction_reason_network": "sunucuya ulaşılamadı",
 "compaction_reason_no_server": "yapılandırılmış sunucu yok",
},
"ur": {
 "compaction_reason_server_too_old": "سرور بہت پرانا ہے: Ollama 0.34.0 یا اس سے نیا درکار ہے",
 "compaction_reason_endpoint_missing": "سرور میں کمپریشن کا راستہ نہیں ہے",
 "compaction_reason_network": "سرور تک رسائی نہیں ہو سکی",
 "compaction_reason_no_server": "کوئی سرور ترتیب دیا نہیں گیا",
},
"vi": {
 "compaction_reason_server_too_old": "máy chủ quá cũ: cần Ollama 0.34.0 trở lên",
 "compaction_reason_endpoint_missing": "máy chủ thiếu tuyến nén",
 "compaction_reason_network": "không liên lạc được với máy chủ",
 "compaction_reason_no_server": "chưa cấu hình máy chủ nào",
},
"zh": {
 "compaction_reason_server_too_old": "服务器太旧，需要 Ollama 0.34.0 或更高版本",
 "compaction_reason_endpoint_missing": "服务器缺少压缩路由",
 "compaction_reason_network": "无法连接到服务器",
 "compaction_reason_no_server": "没有配置任何服务器",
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


for idioma, claves in T.items():
    cambiados = aplicar(idioma, claves)
    estado = "sin cambios" if not cambiados else ", ".join(sorted(cambiados))
    print(f"{idioma}: {estado}")

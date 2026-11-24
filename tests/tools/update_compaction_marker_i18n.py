#!/usr/bin/env python3
"""
Anade las claves del marcador de compactacion (E22) a los 22 idiomas:

  chat.compaction_marker
  chat.compaction_show_summary
  chat.queue_wait

El marcador es el punto divisorio que aparece en el chat cuando el usuario
resume la conversacion (el equivalente al "/compact" de Zed). Sin el, el
usuario ve la conversacion mas corta y no entiende que ha pasado.

Ademas, chat.queue_wait avisa cuando una peticion tiene que esperar a que
terminen otras: en un servidor con Ollama en CPU la espera puede ser de
varios minutos y, sin aviso, el usuario creia que la app se habia colgado.
"""
import collections
import json
import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))

T = {
    "es": {
        "marker": "Conversación resumida ({count} mensajes)",
        "show": "Ver el resumen",
        "queue": "Hay {count} petición(es) en cola: esperando a que termine la anterior.",
    },
    "en": {
        "marker": "Conversation summarized ({count} messages)",
        "show": "Show the summary",
        "queue": "{count} request(s) queued: waiting for the previous one to finish.",
    },
    "ar": {
        "marker": "تم تلخيص المحادثة ({count} رسالة)",
        "show": "عرض الملخص",
        "queue": "هناك {count} طلب(ات) في قائمة الانتظار: في انتظار انتهاء الطلب السابق.",
    },
    "ay": {
        "marker": "Conversación resumida ({count} mensajes)",
        "show": "Ver el resumen",
        "queue": "{count} solicitu(das) en cola: esperando a que termine la anterior.",
    },
    "bn": {
        "marker": "কথোপথর সারসংক্ষেপ করা হয়েছে ({count}টি বার্তা)",
        "show": "সারাংশ দেখুন",
        "queue": "{count}টি অনুরোধ সারিবদ্ধ: আগেরটি শেষ হওয়ার জন্য অপেক্ষা করছে।",
    },
    "de": {
        "marker": "Unterhaltung zusammengefasst ({count} Nachrichten)",
        "show": "Zusammenfassung anzeigen",
        "queue": "{count} Anfrage(n) in der Warteschlange: es wird auf die vorherige gewartet.",
    },
    "fr": {
        "marker": "Conversation résumée ({count} messages)",
        "show": "Afficher le résumé",
        "queue": "{count} requête(s) en attente : la précédente doit se terminer.",
    },
    "hi": {
        "marker": "बातचीत का सारांश बन गया ({count} संदेश)",
        "show": "सारांश देखें",
        "queue": "{count} अनुरोध कतार में हैं: पिछले के पूरा होने की प्रतीक्षा हो रही है।",
    },
    "id": {
        "marker": "Percakapan diringkas ({count} pesan)",
        "show": "Lihat ringkasan",
        "queue": "{count} permintaan dalam antrean: menunggu permintaan sebelumnya selesai.",
    },
    "ja": {
        "marker": "会話を要約しました（{count} 件のメッセージ）",
        "show": "要約を表示",
        "queue": "{count} 件が待機中です。前のリクエストの完了を待っています。",
    },
    "ko": {
        "marker": "대화를 요약했습니다 (메시지 {count}개)",
        "show": "요약 보기",
        "queue": "{count}개의 요청이 대기 중입니다. 이전 요청이 끝날 때까지 기다립니다.",
    },
    "mr": {
        "marker": "संवाद सारांशित ({count} संदेश)",
        "show": "सारांश पहा",
        "queue": "{count} विनंत्या रांगेत आहेत: आधीची विनंती पूर्ण होण्याची वाट बघत आहे.",
    },
    "pa": {
        "marker": "ਗੱਲ-ਬਾਤ ਸਾਰਾਂਸ਼ ਕੀਤੀ ਗਈ ({count} ਸੁਨੇਸ਼)",
        "show": "ਸਾਰਾਂਸ਼ ਵੇਖੋ",
        "queue": "{count} ਬੇਨਤੀਆਂ ਕਤਾਰ ਵਿੱਚ ਹਨ: ਪਿਛਲੀ ਬੇਨਤੀ ਪੂਰੀ ਹੋਣ ਦੀ ਉਡੀਕ ਰਹੇ ਹਨ।",
    },
    "pt": {
        "marker": "Conversa resumida ({count} mensagens)",
        "show": "Ver o resumo",
        "queue": "{count} requisição(ões) na fila: aguardando a anterior terminar.",
    },
    "qu": {
        "marker": "Yuyay qsapasqa ({count} kllay)",
        "show": "Yuyayta rikuy",
        "queue": "{count} suyariyachisqa ñaqarin: qayna suyariyachisqa tukuykamaq rikuchkanki.",
    },
    "ru": {
        "marker": "Разговор суммирован ({count} сообщений)",
        "show": "Показать краткое содержание",
        "queue": "{count} запрос(ов) в очереди: ожидание окончания предыдущего.",
    },
    "ta": {
        "marker": "உரையாடல் சுருக்கப்பட்டது ({count} செய்திகள்)",
        "show": "சுருக்கத்தைக் காட்டு",
        "queue": "{count} கோரிக்கைகள் வரிசையில் உள்ளன: முந்தையது முடியும் வரை காத்திருக்கிறோம்.",
    },
    "te": {
        "marker": "సంభాషణ సంక్షిప్తించబడింది ({count} సందేశాలు)",
        "show": "సారాంశం చూడండి",
        "queue": "{count} అభ్యర్థనలు క్యూలోలో ఉన్నాయి: ముందువాటి పూర్తయ్యే వరకు వేచుకుంటున్నాము.",
    },
    "tr": {
        "marker": "Sohbet özetlendi ({count} mesaj)",
        "show": "Özeti göster",
        "queue": "{count} istek kuyrukta: öncekinin bitmesi bekleniyor.",
    },
    "ur": {
        "marker": "گفتگو کا خلاصہ بن گیا ({count} پیغامات)",
        "show": "خلاصہ دیکھیں",
        "queue": "{count} درخواستیں قطار میں ہیں: پچھلی کی مکملی کا انتظار ہے۔",
    },
    "vi": {
        "marker": "Đã tóm tắt cuộc trò chuyện ({count} tin nhắn)",
        "show": "Xem bản tóm tắt",
        "queue": "{count} yêu cầu đang xếp hàng: chờ yêu cầu trước hoàn tất.",
    },
    "zh": {
        "marker": "对话已总结（{count} 条消息）",
        "show": "查看摘要",
        "queue": "{count} 个请求正在排队：等待前一个完成。",
    },
}

# Donde va cada clave.
UBICACION = {
    "marker": ("chat", "compaction_marker"),
    "show": ("chat", "compaction_show_summary"),
    "queue": ("chat", "queue_wait"),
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
        "Claves anadidas: chat.compaction_marker, "
        "chat.compaction_show_summary, chat.queue_wait"
    )


if __name__ == "__main__":
    main()

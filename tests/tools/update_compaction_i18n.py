#!/usr/bin/env python3
"""
Anade las claves de compactacion de conversacion (E21) a los 22 idiomas:

  context_menu.compact_chat
  chat.compaction_summary
  chat.compaction_done
  chat.compaction_running
  chat.compaction_failed
  chat.compaction_unsupported
"""
import collections
import json
import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))

T = {
    "es": {
        "menu": "Resumir conversación",
        "summary": "[Resumen de la conversación anterior]\n{summary}",
        "done": "Conversación resumida: {count} mensajes antiguos sustituidos por un resumen.",
        "running": "Resumiendo la conversación...",
        "failed": "No se pudo resumir la conversación ({reason}). No se ha modificado nada.",
        "unsupported": "Este servidor de Ollama no admite resumir la conversación ({reason}).",
    },
    "en": {
        "menu": "Summarize conversation",
        "summary": "[Summary of the earlier conversation]\n{summary}",
        "done": "Conversation summarized: {count} earlier messages replaced by a summary.",
        "running": "Summarizing the conversation...",
        "failed": "The conversation could not be summarized ({reason}). Nothing was changed.",
        "unsupported": "This Ollama server cannot summarize conversations ({reason}).",
    },
    "ar": {
        "menu": "تلخيص المحادثة",
        "summary": "[ملخص المحادثة السابقة]\n{summary}",
        "done": "تم تلخيص المحادثة: استُبدل {count} من الرسائل السابقة بملخص.",
        "running": "جارٍ تلخيص المحادثة...",
        "failed": "تعذّر تلخيص المحادثة ({reason}). لم يتغيّر شيء.",
        "unsupported": "خادم Ollama هذا لا يدعم تلخيص المحادثات ({reason}).",
    },
    "ay": {
        "menu": "Resumir la conversación",
        "summary": "[Resumen de la conversación anterior]\n{summary}",
        "done": "Conversación resumida: {count} mensajes antiguos sustituidos por un resumen.",
        "running": "Resumiendo la conversación...",
        "failed": "No se pudo resumir la conversación ({reason}). No se modificó nada.",
        "unsupported": "Este servidor de Ollama no admite resumir conversaciones ({reason}).",
    },
    "bn": {
        "menu": "কথোপথর সারসংক্ষেপ করুন",
        "summary": "[পূর্ববর্তী কথোপথরের সারাংশ]\n{summary}",
        "done": "কথোপথর সারসংক্ষেপ করা হয়েছে: {count}টি পুরোনো বার্তা একটি সারাংশ দিয়ে প্রতিস্থাপিত হয়েছে।",
        "running": "কথোপথর সারসংক্ষেপ করা হচ্ছে...",
        "failed": "কথোপথর সারসংক্ষেপ করা যায়নি ({reason})। কিছুই পরিবর্তিত হয়নি।",
        "unsupported": "এই Ollama সার্ভার কথোপথর সারসংক্ষেপ সমর্থন করে না ({reason})।",
    },
    "de": {
        "menu": "Unterhaltung zusammenfassen",
        "summary": "[Zusammenfassung des früheren Gesprächs]\n{summary}",
        "done": "Unterhaltung zusammengefasst: {count} ältere Nachrichten durch eine Zusammenfassung ersetzt.",
        "running": "Unterhaltung wird zusammengefasst...",
        "failed": "Die Unterhaltung konnte nicht zusammengefasst werden ({reason}). Es wurde nichts geändert.",
        "unsupported": "Dieser Ollama-Server kann Unterhaltungen nicht zusammenfassen ({reason}).",
    },
    "fr": {
        "menu": "Résumer la conversation",
        "summary": "[Résumé de la conversation précédente]\n{summary}",
        "done": "Conversation résumée : {count} anciens messages remplacés par un résumé.",
        "running": "Résumé de la conversation...",
        "failed": "Impossible de résumer la conversation ({reason}). Rien n'a été modifié.",
        "unsupported": "Ce serveur Ollama ne sait pas résumer les conversations ({reason}).",
    },
    "hi": {
        "menu": "बातचीत का सारांश लें",
        "summary": "[पिछली बातचीत का सारांश]\n{summary}",
        "done": "बातचीत का सारांश बन गया: {count} पुराने संदेश एक सारांश से बदल दिए गए।",
        "running": "बातचीत का सारांश बनाया जा रहा है...",
        "failed": "बातचीत का सारांश नहीं बन सका ({reason})। कुछ भी नहीं बदला गया।",
        "unsupported": "यह Ollama सर्वर बातचीत का सारांश नहीं बना सकता ({reason})।",
    },
    "id": {
        "menu": "Ringkas percakapan",
        "summary": "[Ringkasan percakapan sebelumnya]\n{summary}",
        "done": "Percakapan diringkas: {count} pesan lama diganti dengan ringkasan.",
        "running": "Meringkas percakapan...",
        "failed": "Percakapan tidak dapat diringkas ({reason}). Tidak ada yang diubah.",
        "unsupported": "Server Ollama ini tidak dapat meringkas percakapan ({reason}).",
    },
    "ja": {
        "menu": "会話を要約する",
        "summary": "[これまでの会話の要約]\n{summary}",
        "done": "会話を要約しました: 古い {count} 件のメッセージを要約に置き換えました。",
        "running": "会話を要約しています...",
        "failed": "会話を要約できませんでした ({reason})。何も変更していません。",
        "unsupported": "この Ollama サーバーは会話の要約に対応していません ({reason})。",
    },
    "ko": {
        "menu": "대화 요약하기",
        "summary": "[이전 대화 요약]\n{summary}",
        "done": "대화를 요약했습니다: 이전 메시지 {count}개를 요약으로 대체했습니다.",
        "running": "대화를 요약하는 중...",
        "failed": "대화를 요약할 수 없습니다 ({reason}). 변경된 것은 없습니다.",
        "unsupported": "이 Ollama 서버는 대화 요약을 지원하지 않습니다 ({reason}).",
    },
    "mr": {
        "menu": "संवाद सारांशित करा",
        "summary": "[मागील्या संवादाचा सारांश]\n{summary}",
        "done": "संवाद सारांशित: जुने {count} संदेश एका सारांशाने बदलले गेले.",
        "running": "संवाद सारांशित केला जा रहा आहे...",
        "failed": "संवाद सारांशित करता आला नाही ({reason}). काहीही बदललं गेलं नाही.",
        "unsupported": "हा Ollama सर्व्हर संवाद सारांशित करू शकत नाही ({reason}).",
    },
    "pa": {
        "menu": "ਗੱਲ-ਬਾਤ ਸਾਰਾਂਸ਼ ਕਰੋ",
        "summary": "[ਪਿਛਲੀ ਗੱਲ-ਬਾਤ ਦਾ ਸਾਰਾਂਸ਼]\n{summary}",
        "done": "ਗੱਲ-ਬਾਤ ਸਾਰਾਂਸ਼ ਕੀਤੀ ਗਈ: {count} ਪੁਰਾਣੇ ਸੁਨੇਸ਼ ਇੱਕ ਸਾਰਾਂਸ਼ ਨਾਲ ਬਦਲ ਦਿੱਤੇ ਗਏ।",
        "running": "ਗੱਲ-ਬਾਤ ਸਾਰਾਂਸ਼ ਕੀਤੀ ਜਾ ਰਹੀ ਹੈ...",
        "failed": "ਗੱਲ-ਬਾਤ ਸਾਰਾਂਸ਼ ਨਹੀਂ ਕੀਤਾ ਜਾ ਸਕਿਆ ({reason}). ਕੁਈ ਨਹੀਂ ਬਦਲਿਆ ਗਿਆ।",
        "unsupported": "ਇਹ Ollama ਸਰਵਰ ਗੱਲ-ਬਾਤ ਸਾਰਾਂਸ਼ ਨਹੀਂ ਕਰ ਸਕਦਾ ({reason}).",
    },
    "pt": {
        "menu": "Resumir conversa",
        "summary": "[Resumo da conversa anterior]\n{summary}",
        "done": "Conversa resumida: {count} mensagens antigas substituídas por um resumo.",
        "running": "Resumindo a conversa...",
        "failed": "Não foi possível resumir a conversa ({reason}). Nada foi alterado.",
        "unsupported": "Este servidor do Ollama não admite resumir conversas ({reason}).",
    },
    "qu": {
        "menu": "Yuyaykunata qsapuy",
        "summary": "[Yuyaynin ñawpaq qillqa yuyaynin chawpiyman]\n{summary}",
        "done": "Yuyay qsapasqa: {count} ñawpaq qillqakuna huk iskaywan rantisqa.",
        "running": "Yuyayta qsaqpaykan...",
        "failed": "Yuyayta mana qsaqpaykuchu ({reason}). Mana ima pasqanchik.",
        "unsupported": "Kay Ollama mana yuyayta qsaqpaykun ({reason}).",
    },
    "ru": {
        "menu": "Суммировать разговор",
        "summary": "[Краткое содержание предыдущего разговора]\n{summary}",
        "done": "Разговор суммирован: {count} старых сообщений заменены кратким содержанием.",
        "running": "Суммируем разговор...",
        "failed": "Не удалось суммировать разговор ({reason}). Ничего не изменено.",
        "unsupported": "Этот сервер Ollama не умеет суммировать разговоры ({reason}).",
    },
    "ta": {
        "menu": "உரையாடலைச் சுருக்கு",
        "summary": "[முந்தைய உரையாடலின் சுருக்கம்]\n{summary}",
        "done": "உரையாடல் சுருக்கப்பட்டது: பழைய செய்திகள் {count} சுருக்கத்தால் மாற்றப்பட்டன.",
        "running": "உரையாடல் சுருக்கப்படுகிறது...",
        "failed": "உரையாடலைச் சுருக்க முடியவில்லை ({reason}). எதுவும் மாற்றப்படவில்லை.",
        "unsupported": "இந்த Ollama சர்வர் உரையாடலைச் சுருக்க முடியாது ({reason}).",
    },
    "te": {
        "menu": "సంభాషణను సంక్షిప్తించు",
        "summary": "[మునుపటి సంభాషణ సారాంశం]\n{summary}",
        "done": "సంభాషణ సంక్షిప్తించబడింది: పాత సందేశాలు {count} సారాంశంతో మార్చబడ్డాయి.",
        "running": "సంభాషణను సంక్షిప్తిస్తోంది...",
        "failed": "సంభాషణను సంక్షిప్తించలేకపోయాము ({reason}). ఏమీ మారలేదు.",
        "unsupported": "ఈ Ollama సర్వర్ సంభాషణలను సంక్షిప్తించలేదు ({reason}).",
    },
    "tr": {
        "menu": "Sohbeti özetle",
        "summary": "[Önceki sohbetin özeti]\n{summary}",
        "done": "Sohbet özetlendi: {count} eski mesaj özetle değiştirildi.",
        "running": "Sohbet özetleniyor...",
        "failed": "Sohbet özetlenemedi ({reason}). Hiçbir şey değiştirilmedi.",
        "unsupported": "Bu Ollama sunucusu sohbetleri özetleyemiyor ({reason}).",
    },
    "ur": {
        "menu": "گفتگو کا خلاصہ بنائیں",
        "summary": "[پچھلی گفتگو کا خلاصہ]\n{summary}",
        "done": "گفتگو کا خلاصہ بن گیا: {count} پرانے پیغامات کو خلاصے سے بدل دیا گیا۔",
        "running": "گفتگو کا خلاصہ بنایا جا رہا ہے...",
        "failed": "گفتگو کا خلاصہ نہیں بنایا جا سکا ({reason})۔ کچھ بھی تبدیل نہیں ہوا۔",
        "unsupported": "یہ Ollama سرور گفتگو کا خلاصہ نہیں بنا سکتا ({reason})۔",
    },
    "vi": {
        "menu": "Tóm tắt cuộc trò chuyện",
        "summary": "[Tóm tắt cuộc trò chuyện trước]\n{summary}",
        "done": "Đã tóm tắt cuộc trò chuyện: {count} tin nhắn cũ được thay bằng một bản tóm tắt.",
        "running": "Đang tóm tắt cuộc trò chuyện...",
        "failed": "Không thể tóm tắt cuộc trò chuyện ({reason}). Không có gì thay đổi.",
        "unsupported": "Máy chủ Ollama này không hỗ trợ tóm tắt cuộc trò chuyện ({reason}).",
    },
    "zh": {
        "menu": "总结对话",
        "summary": "[之前对话的摘要]\n{summary}",
        "done": "对话已总结：{count} 条较早的消息被一条摘要替换。",
        "running": "正在总结对话...",
        "failed": "无法总结对话（{reason}）。未做任何更改。",
        "unsupported": "此 Ollama 服务器不支持总结对话（{reason}）。",
    },
}

# Donde va cada clave.
UBICACION = {
    "menu": ("context_menu", "compact_chat"),
    "summary": ("chat", "compaction_summary"),
    "done": ("chat", "compaction_done"),
    "running": ("chat", "compaction_running"),
    "failed": ("chat", "compaction_failed"),
    "unsupported": ("chat", "compaction_unsupported"),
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
    print("Claves anadidas: context_menu.compact_chat, chat.compaction_*")


if __name__ == "__main__":
    main()

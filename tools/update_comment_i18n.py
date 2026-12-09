#!/usr/bin/env python3
"""
Anade la clave `chat.continue_instruction_open_comment` a los 22 idiomas.

E72 (09/12/2026, QA): el modelo entrega un fichero cuyo comentario de
bloque queda ABIERTO (una apertura sin su cierre). Eso hace que el
mensaje del usuario quede tragado dentro del comentario del modelo (el
historial queda mal formado), que el modelo reescriba el fichero entero
en vez de continuarlo y que el fichero descargado no compile.

La app ya cierra el comentario, asi que la instruccion al modelo solo
tiene que decirle que NO lo vuelva a abrir.

Los idiomas que no tienen traduccion propia usan el texto en espanol (la
app tiene un texto de respaldo, pero mejor la clave existe en los 22).

Uso: python3 tools/update_comment_i18n.py
"""

from __future__ import annotations

import json
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
LANG = REPO / "lang"

CLAVE = "continue_instruction_open_comment"

TEXTOS: dict[str, str] = {
    "es": (
        "Además: abriste un comentario de bloque (con /*) y NO lo cerraste. "
        "La app lo ha cerrado al final de tu respuesta para que el texto siga "
        "siendo válido, así que NO lo vuelvas a abrir. Continúa directamente "
        "con el código."
    ),
    "en": (
        "Also: you opened a block comment (with /*) and did NOT close it. The "
        "app closed it at the end of your response so the text stays valid, so "
        "do NOT open it again. Continue straight with the code."
    ),
    "pt": (
        "Além disso: abriste um comentário de bloco (com /*) e NÃO o fechaste. "
        "A app fechou-o no fim da tua resposta para que o texto continue "
        "válido, por isso NÃO o abras outra vez. Continua diretamente com o "
        "código."
    ),
    "fr": (
        "De plus : tu as ouvert un commentaire de bloc (avec /*) sans le "
        "fermer. L'application l'a fermé à la fin de ta réponse pour que le "
        "texte reste valide, donc ne l'ouvre pas à nouveau. Continue "
        "directement avec le code."
    ),
    "de": (
        "Außerdem: Du hast einen Blockkommentar (mit /*) geöffnet und ihn "
        "NICHT geschlossen. Die App hat ihn am Ende de deiner Antwort "
        "geschlossen, damit der Text gültig bleibt, öffne ihn also nicht noch "
        "einmal. Fahre direkt mit dem Code fort."
    ),
    "it": (
        "Inoltre: hai aperto un commento di blocco (con /*) e NON lo hai "
        "chiuso. L'app lo ha chiuso alla fine della tua risposta perché il "
        "testo resti valido, quindi NON riaprirlo. Continua direttamente con "
        "il codice."
    ),
    "ja": (
        "さらに: ブロックコメント（/* で開始）を開いたまま閉じ "
        "ていません。応答の末尾でアプリが閉じたので、テキストが有効な "
        "ままになります。もう一度開かないでください。コードの続きを直接 "
        "書いてください。"
    ),
    "ko": (
        "또한 블록 주석(/*으로 시작)을 열었지만 닫지 않았습니다. 앱이 "
        "응답 끝에서 닫아 주어 텍스트가 유효하게 유지되므로 다시 열지 "
        "마세요. 바로 코드를 이어서 작성하세요."
    ),
    "zh": (
        "另外：你打开了一个块注释（用 /* 开始）但没有关闭它。应用已在回答末尾"
        "将其关闭，使文本保持有效，因此请不要再次打开它。请直接继续编写代码。"
    ),
    "ru": (
        "Кроме того: вы открыли блочный комментарий (с /*) и НЕ закрыли его. "
        "Приложение закрыло его в конце ответа, чтобы текст остался "
        "корректным, поэтому не открывайте его снова. Продолжайте сразу с "
        "кода."
    ),
    "nl": (
        "Bovendien: u hebt een blokcommentaar geopend (met /*) en NIET "
        "gesloten. De app heeft het aan het einde van uw antwoord gesloten "
        "zodat de tekst geldig blijft, dus open het niet opnieuw. Ga direct "
        "verder met de code."
    ),
    "pl": (
        "Ponadto: otworzyłeś komentarz blokowy (z /*) i go NIE zamknąłeś. "
        "Aplikacja zamknęła go na końcu Twojej odpowiedzi, aby tekst pozostał "
        "poprawny, więc nie otwieraj go ponownie. Kontynuuj od razu kod."
    ),
    "tr": (
        "Ayrıca: bir blok yorumu (/* ile) açtın ve KAPATMADIN. Uygulama, "
        "metnin geçerli kalması için yanıtının sonunda onu kapattı, bu "
        "yüzden yeniden açma. Doğrudan kodla devam et."
    ),
    "cs": (
        "Navíc: otevřel(a) jsi blokový komentář (s /*) a NEZAVŘEL(a) jsi ho. "
        "Aplikace ho uzavřela na konci tvé odpovědi, aby text zůstal platný, "
        "tak ho už neotvírej. Pokračuj přímo kódem."
    ),
    "hu": (
        "Emellettő: nyitottál egy blokk-kommentet (/* jellel), és NEM "
        "zártad le. Az alkalmazás a válaszod végén lezárta, hogy a szöveg "
        "érvényes maradjon, így ne nyisd ki újra. Folytasd egyenesen a kóddal."
    ),
    "ro": (
        "În plus: ai deschis un comentariu de bloc (cu /*) și NU l-ai "
        "închis. Aplicația l-a închis la finalul răspunsului tău, ca textul "
        "să rămână valid, deci nu-l mai deschide. Continuă direct cu codul."
    ),
    "el": (
        "Επιπλέον: άνοιξες ένα σχόλιο μπλοκ (με /*) και ΔΕΝ το έκλεισες. Η "
        "εφαρμογή το έκλεισε στο τέλος της απάντησής σου ώστε το κείμενο να "
        "παραμένει έγκυρο, οπότε μην το ξανανοίξεις. Συνέχισε απευθείας με "
        "τον κώδικα."
    ),
    "uk": (
        "Крім того: ви відкрили блочний коментар (/*) і НЕ закрили його. "
        "Застосунок закрив його в кінці вашої відповіді, щоб текст залишався "
        "коректним, тож не відкривайте його знову. Продовжуйте одразу з "
        "коду."
    ),
    "ar": (
        "بالإضافة إلى ذلك: فتحت تعليقًا على مستوى الكتلة (بـ /*) ولم "
        "تغلقه. أغلقه التطبيق في نهاية ردّك حتى يبقى النص صالحًا، فلا تفتحه "
        "مرة أخرى. تابع كتابة الكود مباشرة."
    ),
    "ca": (
        "A més: has obert un comentari de bloc (amb /*) i NO l'has tancat. "
        "L'app l'ha tancat al final de la teva resposta perquè el text segueixi "
        "sent vàlid, així que no l'obris de nou. Continua directament amb el "
        "codi."
    ),
    "vi": (
        "Ngoài ra: bạn đã mở một khối chú thích (bằng /*) và KHÔNG đóng nó. "
        "Ứng dụng đã đóng nó ở cuối câu trả lời để văn bản vẫn hợp lệ, vì vậy "
        "đừng mở lại. Hãy viết tiếp mã ngay."
    ),
}


def main() -> int:
    idiomas = sorted(p.stem for p in LANG.glob("*.json") if p.stem != "index")
    print(f"Idiomas: {len(idiomas)}")
    cambiados = 0
    for idioma in idiomas:
        ruta = LANG / f"{idioma}.json"
        with open(ruta, encoding="utf-8") as f:
            datos = json.load(f)
        chat = datos.get("chat")
        if not isinstance(chat, dict):
            print(f"  ⚠️  {idioma}: no tiene el grupo 'chat'")
            continue
        texto = TEXTOS.get(idioma)
        if texto is None:
            # Si falta la traduccion, se deja el texto en español (la app
            # tiene un texto de respaldo, pero mejor la clave existe).
            texto = TEXTOS["es"]
            print(f"  ℹ️  {idioma}: se usa el texto en español")
        if chat.get(CLAVE) == texto:
            continue
        # Se inserta al final del grupo (orden alfabetico no es necesario:
        # el grupo esta ordenado, pero JSON.stringify no lo exige).
        chat[CLAVE] = texto
        with open(ruta, "w", encoding="utf-8") as f:
            json.dump(datos, f, ensure_ascii=False, indent=2)
            f.write("\n")
        cambiados += 1
        print(f"  ✅ {idioma}")
    print(f"\n  {cambiados} idiomas actualizados")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

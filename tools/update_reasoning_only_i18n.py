#!/usr/bin/env python3
"""
Actualiza el texto de `chat.reasoning_only_answer` en los 22 idiomas.

E72 (09/12/2026, QA): el modelo se gastó todo el presupuesto razonando y
no dejó respuesta (68 652 caracteres de razonamiento y 0 de respuesta).

El texto que habia ("Esto es lo que generó:") era del caso en el que el
razonamiento se copiaba al CONTENIDO del mensaje. Ahora el razonamiento se
queda en su bloque plegable (donde el usuario lo vio crecer) y el mensaje
se marca como incompleto, para que aparezca el boton "Continuar" y el
usuario pueda pedir la respuesta de verdad.

Uso: python3 tools/update_reasoning_only_i18n.py
"""

from __future__ import annotations

import json
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
LANG = REPO / "lang"

CLAVE = "reasoning_only_answer"

TEXTOS: dict[str, str] = {
    "es": (
        "{model} no dejó espacio para la respuesta: solo produjo razonamiento. "
        "Pulsa Continuar para pedirle la respuesta."
    ),
    "en": (
        "{model} did not leave room for an answer: it only produced reasoning. "
        "Press Continue to ask it for the answer."
    ),
    "pt": (
        "{model} não deixou espaço para a resposta: só produziu raciocínio. "
        "Carrega em Continuar para lhe pedires a resposta."
    ),
    "fr": (
        "{model} n'a pas laissé de place pour une réponse : il n'a produit que "
        "du raisonnement. Appuie sur Continuer pour lui demander la réponse."
    ),
    "de": (
        "{model} hat keinen Platz für eine Antwort gelassen: nur Denken. "
        "Drücke auf Weiter, um die Antwort zu erbitten."
    ),
    "it": (
        "{model} non ha lasciato spazio per una risposta: ha prodotto solo "
        "ragionamento. Premi Continua per chiedergli la risposta."
    ),
    "ja": (
        "{model} は回答のための余地を残さず、推論だけを生成しました。"
        "続行を押すと回答を要求できます。"
    ),
    "ko": (
        "{model}은(는) 답변할 공간을 남기지 않고 추론만 생성했습니다. "
        "계속을 누르면 답변을 요청할 수 있습니다."
    ),
    "zh": (
        "{model} 没有留下回答的空间，只生成了推理内容。"
        "点击“继续”可以要求它给出回答。"
    ),
    "ru": (
        "{model} не оставил места для ответа: только рассуждения. "
        "Нажмите «Продолжить», чтобы попросить ответ."
    ),
    "nl": (
        "{model} liet geen ruimte voor een antwoord: alleen redenering. "
        "Druk op Doorgaan om het antwoord te vragen."
    ),
    "pl": (
        "{model} nie zostawił miejsca na odpowiedź: wygenerował tylko "
        "rozumowanie. Naciśnij Kontynuuj, aby poprosić o odpowiedź."
    ),
    "tr": (
        "{model} yanıt için yer bırakmadı: yalnızca düşünme üretti. "
        "Yanıtı istemek için Devam'a bas."
    ),
    "cs": (
        "{model} nenechal místo pro odpověď: vygeneroval jen uvažování. "
        "Stiskni Pokračovat a požádej o odpověď."
    ),
    "hu": (
        "{model} nem hagyott helyet a válasznak: csak gondolkodást produkált. "
        "A Folytatás gombbal kérheted el a választ."
    ),
    "ro": (
        "{model} nu a lăsat loc pentru un răspuns: a produs doar raționament. "
        "Apasă Continuă pentru a-i cere răspunsul."
    ),
    "el": (
        "{model} δεν άφησε χώρο για απάντηση: παρήγαγε μόνο σκέψη. "
        "Πάτα «Συνέχεια» για να ζητήσεις την απάντηση."
    ),
    "uk": (
        "{model} не залишив місця для відповіді: лише міркував. "
        "Натисніть «Продовжити», щоб попросити відповідь."
    ),
    "ar": (
        "لم يترك {model} مساحة للرد: أنتج تفكيرًا فقط. اضغط «متابعة» "
        "لطلب الرد منه."
    ),
    "ca": (
        "{model} no ha deixat espai per a una resposta: només ha produït "
        "raonament. Prem «Continuar» per demanar-li la resposta."
    ),
    "vi": (
        "{model} không còn chỗ cho câu trả lời: nó chỉ tạo ra lý luận. "
        "Nhấn «Tiếp tục» để yêu cầu câu trả lời."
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
        texto = TEXTOS.get(idioma, TEXTOS["es"])
        if idioma not in TEXTOS:
            print(f"  ℹ️  {idioma}: se usa el texto en español")
        if chat.get(CLAVE) == texto:
            continue
        chat[CLAVE] = texto
        with open(ruta, "w", encoding="utf-8") as f:
            json.dump(datos, f, ensure_ascii=False, indent=2)
            f.write("\n")
        cambiados += 1
    print(f"\n  {cambiados} idiomas actualizados")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

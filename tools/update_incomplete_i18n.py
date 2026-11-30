#!/usr/bin/env python3
"""Anade las claves de la E51 (aviso de respuestas incompletas) a los 22
idiomas.

E51 (30/11/2026, QA): "en ningún momento apareció el botón continuar" en la
sala de expertos. El boton de "Continuar" va al final del mensaje y en una
sala las respuestas son larguisimas: no se ve. El aviso nuevo vive en la
cabecera, siempre a la vista.

Uso: python3 tools/update_incomplete_i18n.py
"""

from __future__ import annotations

import json
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
LANG = REPO / "lang"

# idioma -> (chat.incomplete_responses, tooltips.incomplete_responses)
TEXTOS: dict[str, tuple[str, str]] = {
    "es": (
        "{count} respuesta(s) incompleta(s): pulsa para continuarlas",
        "Respuestas incompletas",
    ),
    "en": (
        "{count} incomplete response(s): click to continue them",
        "Incomplete responses",
    ),
    "pt": (
        "{count} resposta(s) incompleta(s): clica para as continuar",
        "Respostas incompletas",
    ),
    "fr": (
        "{count} réponse(s) incomplète(s) : cliquez pour les continuer",
        "Réponses incomplètes",
    ),
    "de": (
        "{count} unvollständige Antwort(en): zum Fortsetzen klicken",
        "Unvollständige Antworten",
    ),
    "it": (
        "{count} risposta/e incompleta/e: clicca per continuarle",
        "Risposte incomplete",
    ),
    "ja": (
        "未完了の応答が{count}件あります。押すと続きを書きます",
        "未完了の応答",
    ),
    "zh": (
        "有 {count} 条回复未完成，点击继续",
        "未完成的回复",
    ),
    "ko": (
        "완료되지 않은 응답 {count}개: 누르면 이어서 씁니다",
        "완료되지 않은 응답",
    ),
    "ru": (
        "Незавершённых ответов: {count}. Нажмите, чтобы продолжить",
        "Незавершённые ответы",
    ),
    "ar": (
        "{count} رد غير مكتمل: اضغط لمتابعة الرد",
        "ردود غير مكتملة",
    ),
    "hi": (
        "{count} अधूरा उत्तर: जारी रखने के लिए दबाएँ",
        "अधूरे उत्तर",
    ),
    "id": (
        "{count} jawaban tidak lengkap: klik untuk melanjutkan",
        "Jawaban tidak lengkap",
    ),
    "tr": (
        "{count} tamamlanmamış yanıt: devam etmek için tıklayın",
        "Tamamlanmamış yanıtlar",
    ),
    "vi": (
        "Có {count} câu trả lời chưa hoàn tất: bấm để tiếp tục",
        "Câu trả lời chưa hoàn tất",
    ),
    "bn": (
        "{count}টি অসম্পূর্ণ উত্তর: চালিয়ে যেতে ক্লিক করুন",
        "অসম্পূর্ণ উত্তর",
    ),
    "pa": (
        "{count} ਅਧੂਰੇ ਜਵਾਬ: ਅੱਗੇ ਲਈ ਕਲਿੱਕ ਕਰੋ",
        "ਅਧੂਰੇ ਜਵਾਬ",
    ),
    "ta": (
        "முடியாத {count} பதில்கள்: தொடர உள்ள கிளிக் செய்யவும்",
        "முடியாத பதில்கள்",
    ),
    "te": (
        "పూర్తి కాని సమాధానాలు {count}: కొనసాగించడానికి క్లిక్ చేయండి",
        "పూర్తి కాని సమాధానాలు",
    ),
    "mr": (
        "{count} अपूर्ण उत्तरे: पुढे साठी क्लिक करा",
        "अपूर्ण उत्तरे",
    ),
    "qu": (
        "{count} respuesta mana hunt'aq: chaskichayta rurarinpaq click",
        "Respuestas mana hunt'aq",
    ),
    "ay": (
        "{count} mana hunt'ata apu: chaskichayta rurarinpaq click",
        "Mana hunt'ata apu",
    ),
    "ur": (
        "{count} مکمل جوابات: آگے بڑھنے کے لیے کلک کریں",
        "مکمل جوابات",
    ),
}


def main() -> int:
    faltan = []
    for fichero in sorted(LANG.glob("*.json")):
        if fichero.name == "index.json":
            continue
        codigo = fichero.stem
        textos = TEXTOS.get(codigo)
        if textos is None:
            faltan.append(codigo)
            continue
        datos = json.loads(fichero.read_text(encoding="utf-8"))
        chat = datos.setdefault("chat", {})
        tooltips = datos.setdefault("tooltips", {})
        chat["incomplete_responses"] = textos[0]
        tooltips["incomplete_responses"] = textos[1]
        fichero.write_text(json.dumps(datos, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"OK {fichero.name}")
    if faltan:
        print(f"FALTAN traducciones para: {', '.join(faltan)}")
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

#!/usr/bin/env python3
"""Actualiza las claves de compactacion con la plantilla por secciones.

El "/compact" de Zed y las apps de referencia (openclaw, opencode,
hermes-agent) no dejan que el modelo resuma en prosa libre: le exigen una
PLANTILLA de secciones fijas. Asi el resumen conserva el objetivo, lo que
queda pendiente y los nombres de fichero, que es lo que el modelo necesita
para seguir con la tarea.

Uso: python3 tools/update_compaction_i18n.py
"""
from __future__ import annotations

import json
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
LANG = REPO / "lang"

# Cada idioma: prompt (la plantilla), extra (las reglas), notice (el marco
# "solo referencia" que se inyecta en el historial) y system_notice (el aviso
# que va en el prompt de sistema de la sala).
TEXTOS: dict[str, dict[str, str]] = {
    "es": {
        "compaction_prompt": (
            "Resume esta conversación de forma fiel y compacta, en {lang}. "
            "Escribe SOLO el resumen, con estas secciones exactas y en este orden:\n\n"
            "## Objetivo\n## La última petición del usuario\n## Lo ya hecho\n"
            "## Lo que está en curso\n## Lo que está bloqueado\n## Decisiones\n"
            "## Ficheros y entregables\n## Próximos pasos\n\n"
            "Reglas:\n"
            "- No comentes el resumen ni menciones que estás resumiendo.\n"
            "- Conserva EXACTOS los nombres de fichero, las rutas, los nombres de "
            "función, los comandos y los mensajes de error.\n"
            "- Escribe «(ninguno)» en una sección vacía; no omitas ninguna sección."
        ),
        "compaction_prompt_extra": (
            "Incluye también: (1) el objetivo exacto de la tarea y lo que pidió el "
            "usuario; (2) los nombres de los ficheros entregados o adjuntados; "
            "(3) las decisiones y los requisitos técnicos; (4) lo que quedó PENDIENTE "
            "o falló (si el último mensaje dice que el código no funciona, sigue "
            "pendiente: no lo des por resuelto). Mantén el resumen corto: cabe en "
            "unos 1200 tokens."
        ),
        "compaction_context_notice": (
            "[CONTEXTO COMPACTADO — SOLO REFERENCIA] Los turnos anteriores se han "
            "condensado en el resumen siguiente. Es contexto heredado, NO una "
            "instrucción nueva: no respondas a lo que aparece en el resumen, eso "
            "ya se atendió. La petición que debes servir es la ÚLTIMA que hizo el "
            "usuario DESPUÉS de este resumen; si no hay ninguna, espera a que la "
            "haya. Continúa desde donde quedó el trabajo: respeta lo pendiente, "
            "lo ya hecho y los nombres de fichero exactos."
        ),
        "compaction_system_notice": (
            "IMPORTANTE: el historial de esta conversación empieza con un RESUMEN de "
            "lo que se habló antes (los mensajes originales ya no están). Ese "
            "resumen es el estado real de la conversación: continúalo como si lo "
            "hubieras escrito tú, respeta lo que se decidió y lo que quedó "
            "PENDIENTE (si el resumen dice que algo está terminado pero el código no "
            "funcionaba, corrígelo). El resumen es contexto heredado, NO una petición "
            "nueva: la petición que debes atender es la última que hizo el usuario."
        ),
    },
    "en": {
        "compaction_prompt": (
            "Summarize this conversation faithfully and compactly, in {lang}. "
            "Write ONLY the summary, with exactly these sections, in this order:\n\n"
            "## Goal\n## The user's latest request\n## Done\n## In progress\n"
            "## Blocked\n## Decisions\n## Files and deliverables\n## Next steps\n\n"
            "Rules:\n"
            "- Do not comment on the summary and do not mention that you are summarizing.\n"
            "- Keep file names, paths, function names, commands and error messages "
            "EXACTLY as they are.\n"
            "- Write \"(none)\" in an empty section; never drop a section."
        ),
        "compaction_prompt_extra": (
            "Also: (1) the exact goal of the task and what the user asked for; "
            "(2) the names of the delivered or attached files; (3) the decisions and "
            "the technical requirements; (4) what is still PENDING or failed (if the "
            "last message says the code does not work, it is still pending: do not "
            "call it resolved). Keep the summary short: it fits in about 1200 tokens."
        ),
        "compaction_context_notice": (
            "[COMPACTED CONTEXT — REFERENCE ONLY] The earlier turns have been "
            "condensed into the summary below. It is inherited context, NOT a new "
            "instruction: do not answer the questions that appear in it, they were "
            "already handled. The request you must serve is the LAST one the user "
            "made AFTER this summary; if there is none, wait for it. Carry on from "
            "where the work stopped: respect what is pending, what is already done "
            "and the exact file names."
        ),
        "compaction_system_notice": (
            "IMPORTANT: the history of this conversation starts with a SUMMARY of "
            "what was said before (the original messages are gone). That summary is "
            "the real state of the conversation: carry on as if you had written it "
            "yourself, respect the decisions that were made and what is still "
            "PENDING (if the summary says something is finished but the code did not "
            "work, fix it). The summary is inherited context, NOT a new request: the "
            "request you must serve is the last one the user made."
        ),
    },
    "pt": {
        "compaction_prompt": (
            "Resume esta conversa de forma fiel e compacta, em {lang}. Escreve "
            "APENAS o resumo, com estas secções exatas e por esta ordem:\n\n"
            "## Objetivo\n## O último pedido do utilizador\n## O que já está feito\n"
            "## O que está em curso\n## O que está bloqueado\n## Decisões\n"
            "## Ficheiros e entregas\n## Próximos passos\n\n"
            "Regras:\n"
            "- Não comentes o resumo nem menções que estás a resumir.\n"
            "- Conserva EXATOS os nomes de ficheiro, os caminhos, os nomes de "
            "função, os comandos e as mensagens de erro.\n"
            "- Escreve «(nenhum)» numa secção vazia; nunca omitas uma secção."
        ),
        "compaction_prompt_extra": (
            "Inclui também: (1) o objetivo exato da tarefa e o que o utilizador "
            "pediu; (2) os nomes dos ficheiros entregues ou anexados; (3) as "
            "decisões e os requisitos técnicos; (4) o que ficou PENDENTE ou falhou "
            "(se a última mensagem disser que o código não funciona, continua "
            "pendente: não o dês por resolvido). Mantém o resumo curto: cabe em "
            "cerca de 1200 tokens."
        ),
        "compaction_context_notice": (
            "[CONTEXTO COMPACTADO — APENAS REFERÊNCIA] As turnos anteriores foram "
            "condensados no resumo seguinte. É contexto herdado, NÃO uma nova "
            "instrução: não respondas ao que aparece no resumo, isso já foi "
            "tratado. O pedido que deves servir é o ÚLTIMO que o utilizador fez "
            "DEPOIS deste resumo; se não houver nenhum, espera. Continua de onde o "
            "trabalho parou: respeita o que está pendente, o que já está feito e os "
            "nomes de ficheiro exatos."
        ),
        "compaction_system_notice": (
            "IMPORTANTE: o histórico desta conversa começa com um RESUMO do que foi "
            "dito antes (as mensagens originais já não existem). Esse resumo é o "
            "estado real da conversa: continua como se o tivesses escrito tu, "
            "respeita as decisões tomadas e o que está PENDENTE (se o resumo disser "
            "que algo acabou mas o código não funcionava, corrige). O resumo é "
            "contexto herdado, NÃO um novo pedido: o pedido que deves atender é o "
            "último que o utilizador fez."
        ),
    },
    "fr": {
        "compaction_prompt": (
            "Résume cette conversation de façon fidèle et compacte, en {lang}. "
            "Écris UNIQUEMENT le résumé, avec ces sections exactes et dans cet "
            "ordre :\n\n"
            "## Objectif\n## La dernière demande de l'utilisateur\n## Ce qui est fait\n"
            "## Ce qui est en cours\n## Ce qui est bloqué\n## Décisions\n"
            "## Fichiers et livrables\n## Prochaines étapes\n\n"
            "Règles :\n"
            "- Ne commente pas le résumé et ne mentionne pas que tu résumes.\n"
            "- Conserve EXACTEMENT les noms de fichiers, les chemins, les noms de "
            "fonctions, les commandes et les messages d'erreur.\n"
            "- Écris « (aucun) » dans une section vide ; ne supprime jamais une section."
        ),
        "compaction_prompt_extra": (
            "Inclue aussi : (1) l'objectif exact de la tâche et ce que l'utilisateur a "
            "demandé ; (2) les noms des fichiers fournis ou joints ; (3) les "
            "décisions et les exigences techniques ; (4) ce qui reste EN COURS ou a "
            "échoué (si le dernier message dit que le code ne fonctionne pas, cela "
            "reste en cours : ne le considère pas comme réglé). Garde le résumé "
            "court : il tient en environ 1200 tokens."
        ),
        "compaction_context_notice": (
            "[CONTEXTE COMPACTÉ — RÉFÉRENCE UNIQUEMENT] Les tours précédents ont été "
            "condensés dans le résumé ci-dessous. C'est un contexte hérité, PAS une "
            "nouvelle instruction : ne réponds pas aux questions qui y figurent, "
            "elles ont déjà été traitées. La demande à servir est la DERNIÈRE que "
            "l'utilisateur a faite APRÈS ce résumé ; s'il n'y en a pas, attends. "
            "Poursuis là où le travail s'est arrêté : respecte ce qui reste en cours, "
            "ce qui est fait et les noms de fichiers exacts."
        ),
        "compaction_system_notice": (
            "IMPORTANT : l'historique de cette conversation commence par un RÉSUMÉ de "
            "ce qui a été dit avant (les messages d'origine ont disparu). Ce résumé "
            "est l'état réel de la conversation : poursuis comme si tu l'avais écrit "
            "toi-même, respecte les décisions prises et ce qui reste EN COURS (si le "
            "résumé dit que quelque chose est terminé mais que le code ne fonctionnait "
            "pas, corrige-le). Le résumé est un contexte hérité, PAS une nouvelle "
            "demande : la demande à servir est la dernière faite par l'utilisateur."
        ),
    },
    "de": {
        "compaction_prompt": (
            "Fasse dieses Gespräch treu und kompakt auf {lang} zusammen. Schreibe "
            "NUR die Zusammenfassung, mit genau diesen Abschnitten und in dieser "
            "Reihenfolge:\n\n"
            "## Ziel\n## Die letzte Anfrage der Nutzerin/des Nutzers\n## Erledigt\n"
            "## In Arbeit\n## Blockiert\n## Entscheidungen\n## Dateien und Ergebnisse\n"
            "## Nächste Schritte\n\n"
            "Regeln:\n"
            "- Kommentiere die Zusammenfassung nicht und erwähne nicht, dass du "
            "zusammenfassst.\n"
            "- Bewahre Dateinamen, Pfade, Funktionsnamen, Befehle und Fehlermeldungen "
            "EXAKT.\n"
            "- Schreibe in einen leeren Abschnitt «(keine)»; lasse nie einen Abschnitt "
            "weg."
        ),
        "compaction_prompt_extra": (
            "Nimm außerdem auf: (1) das genaue Ziel der Aufgabe und was verlangt "
            "wurde; (2) die Namen der gelieferten oder angehängten Dateien; (3) die "
            "Entscheidungen und die technischen Anforderungen; (4) was noch OFFEN "
            "oder fehlgeschlagen ist (steht in der letzten Nachricht, dass der Code "
            "nicht funktioniert, ist es weiterhin offen: nicht als erledigt "
            "behandeln). Halte die Zusammenfassung kurz: sie passt in etwa 1200 "
            "Tokens."
        ),
        "compaction_context_notice": (
            "[KOMPAKTIERTER KONTEXT — NUR ZUM NACHSCHLAGEN] Die früheren Beiträge "
            "wurden in der folgenden Zusammenfassung verdichtet. Das ist "
            "übernommener Kontext, KEINE neue Anweisung: beantworte die darin "
            "stehenden Fragen nicht, sie sind bereits erledigt. Die Anfrage, die du "
            "bedienen sollst, ist die LETZTE der Nutzerin/des Nutzers NACH dieser "
            "Zusammenfassung; gibt es keine, warte darauf. Mach dort weiter, wo die "
            "Arbeit stehen blieb: beachte, was offen ist, was erledigt ist und die "
            "genauen Dateinamen."
        ),
        "compaction_system_notice": (
            "WICHTIG: Der Verlauf dieses Gesprächs beginnt mit einer ZUSAMMENFASSUNG "
            "dessen, was vorher besprochen wurde (die ursprünglichen Nachrichten "
            "sind nicht mehr da). Diese Zusammenfassung ist der tatsächliche Stand: "
            "arbeite weiter, als hättest du sie selbst geschrieben, beachte die "
            "getroffenen Entscheidungen und was noch OFFEN ist (steht im Protokoll, "
            "dass etwas fertig sei, der Code aber nicht lief, dann korrigiere es). "
            "Die Zusammenfassung ist übernommener Kontext, KEINE neue Anfrage: die "
            "Anfrage, die du bedienen sollst, ist die letzte der Nutzerin/des Nutzers."
        ),
    },
    "ja": {
        "compaction_prompt": (
            "この会話を忠実かつ簡潔に{lang}で要約してください。要約だけ書いて、"
            "説明はしないでください。次の見出しをこの順で、同じ形式で書いてください:\n\n"
            "## 目的\n## ユーザーの最新の依頼\n## 完了した内容\n## 進行中の内容\n"
            "## 阻塞している内容\n## 決定事項\n## ファイルと成果物\n## 次のステップ\n\n"
            "ルール:\n"
            "- 要約についてのコメントや、要約中可以という旨は書かないでください。\n"
            "- ファイル名、パス、関数名、コマンド、エラーメッセージはそのまま正確に"
            "残してください。\n"
            "- 該当のない節は「(なし)」と書き、節を省略しないでください。"
        ),
        "compaction_prompt_extra": (
            "併せて、次も残してください: (1) タスクの正確な目的とユーザーが求めたこと; "
            "(2) 納品または添付されたファイル名; (3) 決定事項と技術要件; (4) まだ"
            "未完了または失敗している点 (最後のメッセージでコードが動かないと"
            "書かれているなら、それは未完了です: 解決済みとしないこと)。要約は"
            "短くまとめてください (約1200トークンに収まる量)。"
        ),
        "compaction_context_notice": (
            "[圧縮された文脈 — 参照のみ] これまでのやり取りは、以下の要約にまとめ"
            "られています。これは引き継がれた文脈であり、新しい指示ではありませ"
            "ん: 要約に書かれた質問に答え直さないでください (すでに扱った内容"
            "です)。あなたが応えるべき依頼は、この要約の後にユーザーが最後に行った"
            "ものです。それが無い場合は、依頼を待ってください。"
            "作業が中断した場所から続けてください: 未完了の部分、完了済みの部分、"
            "正確なファイル名を尊重してください。"
        ),
        "compaction_system_notice": (
            "重要: この会話の履歴は、前に話した内容の要約 (元のメッセージは残り"
            "ません) から始まります。その要約が会話の実際の状態です: 自分で書いた"
            "ように続けて、決まったことと未完了のことに従ってください (要約が"
            "完了と書かれていても、コードが動かなかったなら直して"
            "ください)。要約は引き継がれた文脈であり、新しい依頼ではありません: "
            "応えるべき依頼はユーザーが最後に行ったものです。"
        ),
    },
    "zh": {
        "compaction_prompt": (
            "请用{lang}忠实而简洁地总结这段对话。只写总结，不要评论总结本身。"
            "请严格按以下顺序使用这些小节：\n\n"
            "## 目标\n## 用户的最新请求\n## 已完成\n## 进行中\n## 受阻\n## 决定\n"
            "## 文件与交付物\n## 下一步\n\n"
            "规则：\n"
            "- 不要评论这份总结，也不要提到你正在总结。\n"
            "- 文件名、路径、函数名、命令和错误信息要一字不差地保留。\n"
            "- 某节没有内容时写「（无）」，但不要省略任何一节。"
        ),
        "compaction_prompt_extra": (
            "还要包含：(1) 任务的准确目标以及用户提出的要求；(2) 已交付或附件的"
            "文件名；(3) 已作出的决定和技术要求；(4) 仍然待办或失败的内容 (如果最后"
            "一条消息说代码不能运行，那仍然是待办：不要当成已解决)。总结要简短，"
            "大约 1200 个 token 即可。"
        ),
        "compaction_context_notice": (
            "[已压缩的上下文 — 仅供参考] 之前的对话已压缩为下面的总结。这是继承来的"
            "上下文，不是新的指令：不要去回答总结里出现的问题，那些都已经处理过。"
            "你应当回应的请求是用户在这份总结之后最后提出的那一个；如果没有，"
            "就等待。继续之前中断的工作：尊重待办事项、已完成的部分以及准确的文件名。"
        ),
        "compaction_system_notice": (
            "重要：本对话的历史以一份总结开头（原始消息已不存在）。这份总结就是"
            "对话的真实状态：像自己写的一样继续下去，遵守已经作出的决定和仍然"
            "待办的部分 (如果总结说某件事已完成但代码其实跑不通，就去修正)。总结是"
            "继承来的上下文，不是新的请求：你应当回应的是用户最后提出的那个请求。"
        ),
    },
    "ko": {
        "compaction_prompt": (
            "이 대화를 충실하고 간결하게 {lang}로 요약하세요. 요약만 쓰고 요약에 "
            "대한 설명은 하지 마세요. 다음 항목을 이 순서대로, 같은 형식으로 "
            "작성하세요:\n\n"
            "## 목표\n## 사용자의 가장 최근 요청\n## 완료된 일\n## 진행 중인 일\n"
            "## 막힌 일\n## 결정 사항\n## 파일과 산출물\n## 다음 단계\n\n"
            "규칙:\n"
            "- 요약을 평가하거나 요약 중이라고 말하지 마세요.\n"
            "- 파일 이름, 경로, 함수 이름, 명령어, 오류 메시지는 그대로 정확히 "
            "보존하세요.\n"
            "- 비어 있는 항목은 「(없음)」 이라고 쓰고, 항목을 빼지 마세요."
        ),
        "compaction_prompt_extra": (
            "추가로 다음을 담으세요: (1) 작업의 정확한 목표와 사용자가 요구한 "
            "것; (2) 전달되었거나 첨부된 파일 이름; (3) 결정 사항과 기술 요구 "
            "사항; (4) 아직 남았거나 실패한 것 (마지막 메시지가 코드가 동작하지 "
            "않는다고 하면 아직 남은 것입니다: 해결된 것으로 처리하지 마세요). "
            "요약은 짧게, 약 1200 토큰 분량으로 작성하세요."
        ),
        "compaction_context_notice": (
            "[압축된 맥락 — 참고용] 앞선 대화는 아래 요약으로 압축되었습니다. 이것은 "
            "이어받은 맥락이지 새 지시가 아닙니다: 요약에 나오는 질문에 다시 답하지 "
            "마세요. 이미 다뤄진 내용입니다. 당신이 처리해야 할 요청은 이 요약 "
            "이후 사용자가 마지막으로 한 요청입니다. 그것이 없으면 기다리세요. "
            "작업이 멈춘 곳에서 이어가세요: 남은 일, 이미 끝난 일, 정확한 파일 "
            "이름을 지키세요."
        ),
        "compaction_system_notice": (
            "중요: 이 대화의 기록은 앞서 나눈 대화의 요약으로 시작합니다 (원래 "
            "메시지는 남아 있지 않습니다). 그 요약이 대화의 실제 상태입니다. 직접 "
            "쓴 것처럼 이어가고, 내린 결정과 아직 남은 일을 지키세요 (요약에 "
            "완료라고 되어 있어도 코드가 동작하지 않았다면 고치세요). 요약은 "
            "이어받은 맥락이지 새 요청이 아닙니다: 처리해야 할 요청은 사용자가 "
            "마지막으로 한 요청입니다."
        ),
    },
    "ru": {
        "compaction_prompt": (
            "Изложи этот разговор верно и кратко на языке {lang}. Напиши только "
            "итог, не комментируя его, и соблюди именно эти разделы в этом "
            "порядке:\n\n"
            "## Цель\n## Последний запрос пользователя\n## Сделано\n## В работе\n"
            "## Заблокировано\n## Решения\n## Файлы и результаты\n## Следующие шаги\n\n"
            "Правила:\n"
            "- Не комментируй итог и не упоминай, что ты его делаешь.\n"
            "- Имена файлов, пути, имена функций, команды и тексты ошибок сохраняй "
            "ДОСЛОВНО.\n"
            "- В пустом разделе напиши «(нет)»; раздел не пропускай."
        ),
        "compaction_prompt_extra": (
            "Также укажи: (1) точную цель задачи и то, что просил пользователь; "
            "(2) имена переданных или прикреплённых файлов; (3) принятые решения и "
            "технические требования; (4) что ещё НЕ ГОТОВО или сломалось (если в "
            "последнем сообщении сказано, что код не работает, это ещё не готово: "
            "не считай это решённым). Итог держи коротким: он помещается примерно в "
            "1200 токенов."
        ),
        "compaction_context_notice": (
            "[СЖАТЫЙ КОНТЕКСТ — ТОЛЬКО ДЛЯ СПРАВКИ] Предыдущие реплики сведены в "
            "итог ниже. Это унаследованный контекст, а НЕ новая инструкция: не "
            "отвечай на вопросы из него, они уже решены. Запрос, который надо "
            "выполнить, — ПОСЛЕДНИЙ запрос пользователя ПОСЛЕ этого итога; если его "
            "нет, подожди. Продолжай с того места, где работа остановилась: "
            "уважай невыполненное, выполненное и точные имена файлов."
        ),
        "compaction_system_notice": (
            "ВАЖНО: история этого разговора начинается с ИТОГА того, что говорили "
            "раньше (исходных сообщений больше нет). Этот итог — реальное "
            "состояние разговора: продолжай так, будто написал его сам, соблюдай "
            "принятые решения и то, что ещё НЕ ГОТОВО (если в итоге сказано, что "
            "что-то закончено, но код не работал — исправь). Итог — унаследованный "
            "контекст, а НЕ новый запрос: выполнять надо последний запрос "
            "пользователя."
        ),
    },
    "ar": {
        "compaction_prompt": (
            "لخّص هذه المحادثة بإخلاص وإيجاز بلغة {lang}. اكتب الملخّص فقط، "
            "دون التعليق عليه، وبهذه الأقسام بالضبط وبهذا الترتيب:\n\n"
            "## الهدف\n## آخر طلب من المستخدم\n## ما تم إنجازه\n## ما هو قيد التنفيذ\n"
            "## ما هو معطّل\n## القرارات\n## الملفات والمخرجات\n## الخطوات التالية\n\n"
            "القواعد:\n"
            "- لا تعلّق على الملخّص ولا تذكر أنك تلخّص.\n"
            "- احتفظ بأسماء الملفات والمسارات وأسماء الدوال والأوامر ورسائل الخطأ "
            "كما هي بالضبط.\n"
            "- اكتب «(لا شيء)» في القسم الفارغ؛ ولا تحذف أي قسم."
        ),
        "compaction_prompt_extra": (
            "أضف أيضًا: (1) الهدف الدقيق للمهمة وما طلبه المستخدم؛ (2) أسماء الملفات "
            "المسلَّمة أو المرفقة؛ (3) القرارات والمتطلبات التقنية؛ (4) ما يزال "
            "قيد الانتظار أو قد فشل (إذا قال آخر إن الشيفرة لا تعمل ف，仍然 ذلك "
            "قيد الانتظار: لا تعتبره محلولًا). اجعل الملخّص قصيرًا: نحو 1200 رمز."
        ),
        "compaction_context_notice": (
            "[سياق مضغوط — للاطلاع فقط] جُمعت الأدوار السابقة في الملخّص أدناه. هذا "
            "سياق موروث وليس تعليمة جديدة: لا تجيب عن الأسئلة الواردة فيه، فقد "
            "عولجت بالفعل. الطلب الذي عليك تنفيذه هو آخر ما طلبه المستخدم بعد هذا "
            "الملخّص؛ فإن لم يوجد، فانتظر. تابع من حيث توقّف العمل: احترم ما هو "
            "قيد الانتظار وما أُنجز وأسماء الملفات الدقيقة."
        ),
        "compaction_system_notice": (
            "مهم: يبدأ سجل هذه المحادثة بملخّص لما قيل سابقًا (لم تبق الرسائل "
            "الأصلية). ذلك الملخّص هو الحالة الحقيقية للمحادثة: تابع كما لو كنت "
            "أنت من كتبه، والتزم بالقرارات وما زال قيد الانتظار (إذا قال الملخّص "
            "إن شيئًا انتهى لكن الشيفرة لم تعمل، فصحّحه). الملخّص سياق موروث وليس "
            "طلبًا جديدًا: الطلب الذي عليك تنفيذه هو آخر ما طلبه المستخدم."
        ),
    },
    "hi": {
        "compaction_prompt": (
            "इस बातचीत का {lang} में सटीक और संक्षिप्त सार लिखें। केवल सार लिखें, "
            "उसकी टिप्पणी न करें, और ठीक इन्हीं अनुभागों को इसी क्रम में लिखें:\n\n"
            "## उद्देश्य\n## उपयोगकर्ता का नवीनतम अनुरोध\n## पूरा हुआ\n## चल रहा है\n"
            "## अवरुद्ध\n## निर्णय\n## फ़ाइलें और परिणाम\n## अगले कदम\n\n"
            "नियम:\n"
            "- सार की टिप्पणी न करें और यह न लिखें कि आप सार ले रहे हैं।\n"
            "- फ़ाइल के नाम, पथ, फ़ंक्शन के नाम, कमांड और त्रुटि संदेश बिल्कुल "
            "ज्यों के त्यों रखें।\n"
            "- खाली अनुभाग में \"(कोई नहीं)\" लिखें; कोई अनुभाग हटाएँ नहीं।"
        ),
        "compaction_prompt_extra": (
            "यह भी शामिल करें: (1) कार्य का सटीक उद्देश्य और उपयोगकर्ता ने क्या "
            "माँगा; (2) दिए गए या संलग्न फ़ाइलों के नाम; (3) निर्णय और तकनीकी "
            "आवश्यकताएँ; (4) क्या अभी लंबित या विफल है (यदि अंतिम संदेश कहता है कि "
            "कोड काम नहीं करता, तो वह अभी लंबित है: उसे हल हुआ मत समझें)। सार को "
            "संक्षिप्त रखें: यह लगभग 1200 टोकन में आ जाए।"
        ),
        "compaction_context_notice": (
            "[संपीड़ित संदर्भ — केवल संदर्भ के लिए] पिछले संवाद को नीचे दिए सार में "
            "इकट्ठा किया गया है। यह विरासत में मिला संदर्भ है, नया निर्देश नहीं: सार "
            "में दिए प्रश्नों का दोबारा उत्तर न दें, वे पहले ही निपट चुके हैं। आपको "
            "जो अनुरोध पूरा करना है वह इस सार के बाद उपयोगकर्ता का अंतिम अनुरोध है; "
            "यदि वह नहीं है, तो प्रतीक्षा करें। काम जहाँ रुका था वहीं से जारी रखें: "
            "लंबित काम, पूरा हुआ काम और सटीक फ़ाइल नामों का सम्मान करें।"
        ),
        "compaction_system_notice": (
            "महत्वपूर्ण: इस बातचीत का इतिहास पहले कही गई बातों के सार (मूल संदेश अब "
            "नहीं हैं) से शुरू होता है। वह सार बातचीत की वास्तविक स्थिति है: ऐसे "
            "जारी रखें जैसे आपने स्वयं लिखा हो, लिए गए निर्णयों और जो अभी लंबित है "
            "उसका पालन करें (यदि सार में कुछ पूरा बताया गया है पर कोड नहीं चला, तो "
            "उसे ठीक करें)। सार विरासत में मिला संदर्भ है, नया अनुरोध नहीं: पूरा करने "
            "वाला अनुरोध उपयोगकर्ता का अंतिम अनुरोध है।"
        ),
    },
    "id": {
        "compaction_prompt": (
            "Ringkas percakapan ini dengan setia dan ringkas, dalam {lang}. "
            "Tulis HANYA ringkasan, dengan bagian-bagian berikut tepat dan dalam "
            "urutan ini:\n\n"
            "## Tujuan\n## Permintaan terakhir pengguna\n## Yang sudah selesai\n"
            "## Sedang berjalan\n## Terhambat\n## Keputusan\n## Berkas dan hasil\n"
            "## Langkah berikutnya\n\n"
            "Aturan:\n"
            "- Jangan mengomentari ringkasan dan jangan menyebut bahwa kamu "
            "meringkas.\n"
            "- Pertahankan nama berkas, jalur, nama fungsi, perintah, dan pesan "
            "kesalahan SECARA PERSIS.\n"
            "- Tulis \"(tidak ada)\" pada bagian yang kosong; jangan pernah "
            "menghapus bagian."
        ),
        "compaction_prompt_extra": (
            "Sertakan juga: (1) tujuan persis dari tugas dan apa yang diminta "
            "pengguna; (2) nama berkas yang diserahkan atau dilampirkan; (3) "
            "keputusan dan persyaratan teknis; (4) apa yang masih TERTUNDA atau "
            "gagal (jika pesan terakhir mengatakan kodenya tidak berfungsi, itu "
            "masih tertunda: jangan dianggap selesai). Jaga ringkasan tetap ringkas: "
            "cukup sekitar 1200 token."
        ),
        "compaction_context_notice": (
            "[KONTEKS YANG DIPADATKAN — HANYA UNTUK REFERENSI] Putaran sebelumnya "
            "telah diringkas ke ringkasan di bawah ini. Ini konteks warisan, BUKAN "
            "instruksi baru: jangan menjawab ulang pertanyaan yang muncul di "
            " dalamnya, itu sudah ditangani. Permintaan yang harus kamu layani "
            "adalah permintaan TERAKHIR pengguna SETELAH ringkasan ini; jika tidak "
            "ada, tunggu. Lanjutkan dari tempat pekerjaan berhenti: hormati yang "
            "masih tertunda, yang sudah selesai, dan nama berkas yang tepat."
        ),
        "compaction_system_notice": (
            "PENTING: riwayat percakapan ini dimulai dengan RINGKASAN dari apa yang "
            "dikatakan sebelumnya (pesan aslinya sudah tidak ada). Ringkasan itu "
            "adalah keadaan sebenarnya: lanjutkan seolah-olah kamu yang menulisnya, "
            "hormati keputusan yang diambil dan apa yang masih TERTUNDA (jika "
            "ringkasan bilang sesuatu selesai padahal kodenya tidak jalan, perbaiki). "
            "Ringkasan adalah konteks warisan, BUKAN permintaan baru: permintaan "
            "yang harus kamu layani adalah permintaan terakhir pengguna."
        ),
    },
    "tr": {
        "compaction_prompt": (
            "Bu sohbeti sadık ve öz biçimde {lang} dilinde özetle. Yalnızca özeti "
            "yaz, özet üzerine yorum yapma ve özetlediğini belirtme; şu başlıkları "
            "tam olarak ve bu sırayla kullan:\n\n"
            "## Amaç\n## Kullanıcının son isteği\n## Yapılanlar\n## Devam edenler\n"
            "## Engellenenler\n## Kararlar\n## Dosyalar ve çıktılar\n## Sonraki adımlar\n\n"
            "Kurallar:\n"
            "- Özeti yorumlama ve özetlediğini söyleme.\n"
            "- Dosya adlarını, yolları, fonksiyon adlarını, komutları ve hata "
            "mesajlarını AYNEN koru.\n"
            "- Boş bölümde \"(yok)\" yaz; hiçbir bölümü atlama."
        ),
        "compaction_prompt_extra": (
            "Ayrıca şunları ekle: (1) görevin tam amacı ve kullanıcının ne istediği; "
            "(2) teslim edilen veya eklenen dosyaların adları; (3) kararlar ve "
            "teknik gereksinimler; (4) hâlâ BEKLEMEDE olan ya da başarısız olan "
            "kısımlar (son mesajda kodun çalışmadığı söyleniyorsa hâlâ beklemededir: "
            "çözülmüş sayma). Özeti kısa tut: yaklaşık 1200 jetona sığar."
        ),
        "compaction_context_notice": (
            "[SIKIŞTIRILMIŞ BAĞLAM — YALNIZCA REFERANS] Önceki konuşmalar aşağıdaki "
            "özette birleştirildi. Bu devralınmış bağlamdır, yeni bir talimat "
            "değildir: özette geçen soruları tekrar yanıtlama, onlar zaten "
            "görüşüldü. Senin görevin, bu özetten SONRA kullanıcının yaptığı son "
            "istektir; yoksa bekleme. İşi kaldığın yerden sürdür: bekleyen kısımları, "
            "tamamlananları ve dosya adlarını birebir koru."
        ),
        "compaction_system_notice": (
            "ÖNEMLİ: Bu sohbetin geçmişi, daha önce konuşulanların ÖZETİ ile "
            "başlar (özgün mesajlar artık yok). Bu özet sohbetin gerçek durumudur: "
            "kendin yazmış gibi devam et, alınan kararlara ve hâlâ BEKLEMEKTE olan "
            "kısımlara uy (özet bir şeyin bittiğini söylese de kod çalışmıyorsa, "
            "düzelt). Özet devralınmış bağlamdır, yeni bir istek değildir: "
            "sunulacak istek, kullanıcının yaptığı son istektir."
        ),
    },
    "vi": {
        "compaction_prompt": (
            "Tóm tắt cuộc trò chuyện này một cách trung thành và gọn gàng, bằng "
            "{lang}. Chỉ viết phần tóm tắt, không bình luận về nó, và dùng đúng "
            "các mục sau theo đúng thứ tự này:\n\n"
            "## Mục tiêu\n## Yêu cầu mới nhất của người dùng\n## Đã hoàn thành\n"
            "## Đang thực hiện\n## Bị vướng mắc\n## Quyết định\n## Tệp và sản phẩm\n"
            "## Bước tiếp theo\n\n"
            "Quy tắc:\n"
            "- Đừng bình luận về phần tóm tắt và đừng nói rằng bạn đang tóm tắt.\n"
            "- Giữ nguyên tên tệp, đường dẫn, tên hàm, lệnh và thông báo lỗi.\n"
            "- Mục nào trống thì ghi \"(không có)\"; không được bỏ mục nào."
        ),
        "compaction_prompt_extra": (
            "Cũng hãy bao gồm: (1) mục tiêu chính xác của nhiệm vụ và điều người "
            "dùng yêu cầu; (2) tên các tệp đã bàn giao hoặc đính kèm; (3) các quyết "
            "định và yêu cầu kỹ thuật; (4) những gì còn TỐI CHƯA XỬ LÝ hoặc đã "
            "thất bại (nếu tin nhắn cuối nói mã không chạy thì nó vẫn còn tồn "
            "đọng: đừng coi là đã giải quyết). Giữ phần tóm tắt ngắn gọn: khoảng "
            "1200 token là đủ."
        ),
        "compaction_context_notice": (
            "[NGỮ CẢNH ĐÃ NÉN — CHỈ ĐỂ THAM KHẢO] Các lượt trước đã được gộp lại "
            "thành phần tóm tắt dưới đây. Đây là ngữ cảnh được thừa kế, KHÔNG phải "
            "chỉ dẫn mới: đừng trả lời lại những câu hỏi có trong đó, chúng đã được "
            "xử lý rồi. Yêu cầu mà bạn phải phục vụ là yêu cầu CUỐI CÙNG của người "
            "dùng SAU phần tóm tắt này; nếu không có thì hãy chờ. Tiếp tục từ chỗ "
            "công việc bị dừng: tôn trọng việc còn tồn đọng, việc đã xong và tên tệp "
            "chính xác."
        ),
        "compaction_system_notice": (
            "QUAN TRỌNG: lịch sử cuộc trò chuyện này bắt đầu bằng một BẢN TÓM "
            "TẮT về những gì đã nói trước đó (các tin nhắn gốc không còn). Bản tóm tắt "
            "đó là trạng thái thật của cuộc trò chuyện: tiếp tục như thể chính bạn đã "
            "viết, tôn trọng các quyết định đã đưa ra và những gì còn TỒN ĐỌNG (nếu "
            "bản tóm tắt nói đã xong mà mã vẫn không chạy thì hãy sửa). Bản tóm tắt là "
            "ngữ cảnh được thừa kế, KHÔNG phải yêu cầu mới: yêu cầu cần phục vụ là "
            "yêu cầu cuối cùng của người dùng."
        ),
    },
    "bn": {
        "compaction_prompt": (
            "এই কথোপকথনটি {lang} ভাষায় অনুগ্রহ ও সংক্ষেপে সারসংক্ষেপ করুন। শুধু "
            "সারসংক্ষেপটি লিখুন, এর ব্যাখ্যা দেবেন না, এবং ঠিক নিচের অংশগুলি এই "
            "ক্রমেই ব্যবহার করুন:\n\n"
            "## লক্ষ্য\n## ব্যবহারকারীর সাম্প্রতিক অনুরোধ\n## যা সম্পন্ন হয়েছে\n"
            "## যা চলছে\n## যা আটকে আছে\n## সিদ্ধান্ত\n## ফাইল ও ফলাফল\n## পরবর্তী পদক্ষেপ\n\n"
            "নিয়ম:\n"
            "- সারসংক্ষেপের ব্যাখ্যা দেবেন না এবং সারসংক্ষেপ করছেন তা উল্লেখ করবেন না।\n"
            "- ফাইলের নাম, পথ, ফাংশনের নাম, কমান্ড ও ত্রুটির বার্তা হুবহু রাখুন।\n"
            "- খালি অংশে \"(কিছু নেই)\" লিখুন; কোনো অংশ বাদ দেবেন না।"
        ),
        "compaction_prompt_extra": (
            "এছাড়াও যোগ করুন: (1) কাজের সঠিক লক্ষ্য এবং ব্যবহারকারী কী চেয়েছিলেন; "
            "(2) হস্তান্তর বা সংযুক্ত ফাইলের নাম; (3) সিদ্ধান্ত ও প্রযুক্তিগত "
            "শর্তাবলি; (4) কী এখনও বাকি বা ব্যর্থ (শেষ বার্তায় কোড কাজ না করলে তা "
            "এখনও বাকি: সমাধান হয়ে গেছে বলবেন না)। সারসংক্ষেপ সংক্ষিপ্ত রাখুন: "
            "প্রায় ১২০০ টোকেনের মধ্যে ধরে।"
        ),
        "compaction_context_notice": (
            "[সংকোচিত প্রসঙ্গ — শুধু রেফারেন্সের জন্য] আগের বাক্যগুলি নিচের সারসংক্ষেপে "
            "সংক্ষিপ্ত করা হয়েছে। এটি উত্তরাধিকারসূত্র পাওয়া প্রসঙ্গ, নতুন নির্দেশনা "
            "নয়: সারসংক্ষেপে থাকা প্রশ্নের পুনরায় উত্তর দেবেন না, সেগুলো আগেই "
            "নিষ্পত্তি হয়েছে। আপনার সেবা করতে হবে সারসংক্ষেপের পরে ব্যবহারকারীর সর্বশেষ "
            "অনুরোধটি; তা না থাকলে অপেক্ষা করুন। কাজ যেখানে থেমে গিয়েছিল সেখান থেকেই "
            "চালিয়ে যান: বাকি কাজ, সম্পন্ন কাজ এবং সঠিক ফাইলের নাম মেনে চলুন।"
        ),
        "compaction_system_notice": (
            "গুরুত্বপূর্ণ: এই কথোপকথনের ইতিহাস আগের কথোপকথনের একটি সারসংক্ষেপ দিয়ে "
            "শুরু হয় (মূল বার্তাগুলি আর নেই)। সেই সারসংক্ষেপই কথোপকথনের প্রকৃত অবস্থা: "
            "নিজে লিখেছি বলে মনে করে এগিয়ে যান, নেওয়া সিদ্ধান্ত ও যা এখনও বাকি তা "
            "মেনে চলুন (সারসংক্ষেপে কিছু শেষ বলে থাকলেও কোড কাজ না করলে তা ঠিক করুন)। "
            "সারসংক্ষেপ একটি উত্তরাধিকারসূত্র পাওয়া প্রসঙ্গ, নতুন অনুরোধ নয়: সেবা করতে "
            "হবে ব্যবহারকারীর সর্বশেষ অনুরোধটি।"
        ),
    },
    "pa": {
        "compaction_prompt": (
            "ਇਸ ਗੱਲਬਾਤ ਦਾ {lang} ਵਿੱਚ ਸੁਧੀ ਅਤੇ ਸੰਖੇਪ ਸਾਰ ਲਿਖੋ। ਸਿਰਫ਼ ਸਾਰ ਲਿਖੋ, "
            "ਇਸ ਦੀ ਵਿਖਿਆਂ ਨਾ ਕਰੋ, ਅਤੇ ਠੀਕ ਇਹ ਵਿਭਾਗ ਇਸ ਕ੍ਰਮ ਵਿੱਚ ਵਰਤੋ:\n\n"
            "## ਉਦੇਸ਼\n## ਵਰਤੋਂਕਾਰ ਦੀ ਸਭ ਤਾਜ਼ਾ ਬੇਨਤੀ\n## ਪੂਰਾ ਹੋਇਆ\n"
            "## ਚੱਲ ਰਿਹਾ\n## ਰੁਕਿਆ ਹੋਇਆ\n## ਫੈਸਲੇ\n## ਫਾਈਲਾਂ ਅਤੇ ਨਤੀਜ\n"
            "## ਅਗਲੇ ਕਦਮ\n\n"
            "ਨਿਯਮ:\n"
            "- ਸਾਰ ਦੀ ਵਿਖਿਆਂ ਨਾ ਕਰੋ ਅਤੇ ਇਹ ਨਾ ਲਿਖੋ ਕਿ ਤੁਸੀਂ ਸਾਰ ਲੈ ਰਹੇ ਹੋ।\n"
            "- ਫਾਈਲ ਦੇ ਨਾਮ, ਪਾਥ, ਫੰਕਸ਼ਨ ਦੇ ਨਾਮ, ਕਮਾਂਡ ਅਤੇ ਗਲਤੀ ਸੁਨੇਹਾ "
            "ਬਿਲਕੁਲ ਜਿਵੇਂ ਦੇ ਰੱਖੋ।\n"
            "- ਖਾਲੀ ਵਿਭਾਗ ਵਿੱਚ \"(ਕੁਝ ਨਹੀਂ)\" ਲਿਖੋ; ਕੋਈ ਵਿਭਾਗ ਛੱਡੋ ਨਾ ਕਰੋ।"
        ),
        "compaction_prompt_extra": (
            "ਇਹ ਵੀ ਸ਼ਾਮਲ ਕਰੋ: (1) ਕੰਮ ਦਾ ਸਹੀ ਉਦੇਸ਼ ਅਤੇ ਵਰਤੋਂਕਾਰ ਨੇ ਕੀ ਮੰਗਿਆ; "
            "(2) ਸੌਂਪੇ ਜਾ ਜੁੜੇ ਗਏ ਫਾਈਲਾਂ ਦੇ ਨਾਮ; (3) ਫੈਸਲੇ ਅਤੇ ਤਕਨੀਕੀ ਲੋੜਾਂ; "
            "(4) ਜੋ ਅਜੇ ਵੀ ਬਾਕੀ ਜਾਂ ਅਸਫਲ ਹੈ (ਜੇ ਆਖ਼ਰੀ ਸੁਨੇਹਾ ਕਹਿੰਦੀ ਹੈ ਕਿ ਕੋਡ ਕੰਮ ਨਹੀਂ "
            "ਕਰਦਾ, ਤਾਂ ਉਹ ਅਜੇ ਬਾਕੀ ਹੈ: ਹੱਲ ਹੋਇਆ ਨਾ ਮੰਨੋ)। ਸਾਰ ਛੋਟਾ ਰੱਖੋ: ਲਗਭਗ 1200 "
            "ਟੋਕਨ ਵਿੱਚ ਸਮਾਇਣਾ।"
        ),
        "compaction_context_notice": (
            "[ਸੰਕੁਚਿਤ ਸੰਦਰਭ — ਸਿਰਫ਼ ਹਵਾਲੇ ਲਈ] ਪਿਛਲੀਆਂ ਗੱਲਾਂ ਹੇਠ ਦਿੱਤੇ ਸਾਰ ਵਿੱਚ ਸੰਖੇਪ ਦਿੱਤੀਆਂ "
            "ਗਈਆਂ ਹਨ। ਇਹ ਵਿਰਾਸਤ ਵਿੱਚ ਮਿਲਿਆ ਸੰਦਰਭ ਹੈ, ਨਵੀਂ ਹੁਦਾਵਾਂ ਨਹੀਂ: ਸਾਰ ਵਿੱਚ ਲਿਖੇ "
            "ਸਵਾਲਾਂ ਦਾ ਦੁਬਾਰਾ ਜਵਾਬ ਨਾ ਦਿਓ, ਉਹ ਪਹਿਲਾਂ ਹੀ ਨਿਪਟ ਗਏ ਹਨ। ਜਿਸ ਬੇਨਤੀ ਤੁਸੀਂ ਪੂਰੀ "
            "ਕਰਨੀ ਹੈ ਉਹ ਇਸ ਸਾਰ ਤੋਂ ਬਾਅਦ ਵਰਤੋਂਕਾਰ ਦੀ ਆਖ਼ਰੀ ਬੇਨਤੀ ਹੈ; ਜੇ ਨਹੀਂ ਤਾਂ ਇੰਤਜ਼ਾਰ ਕਰੋ। "
            "ਕੰਮ ਜਿੱਥੇ ਰੁਕਿਆ ਸੀ, ਉੱਥੇ ਤੋਂ ਹੀ ਚੁਰਾ ਕਰੋ: ਬਾਕੀ ਕੰਮ, ਪੂਰਾ ਹੋਇਆ ਕੰਮ ਅਤੇ ਸਹੀ ਫਾਈਲ ਨਾਮ "
            "ਮੰਨੋ।"
        ),
        "compaction_system_notice": (
            "ਜ਼ਰੂਰੀ: ਇਸ ਗੱਲਬਾਤ ਦਾ ਇਤਿਹਾਸ ਪਿਛਲੀ ਗੱਲਬਾਤ ਦੇ ਸਾਰ ਨਾਲ ਸ਼ੁਰੂ ਹੁੰਦਾ ਹੈ (ਮੂਲ ਸੁਨੇਹੇ ਹੁਣ ਨਹੀਂ "
            "ਹਨ)। ਉਹ ਸਾਰ ਹੀ ਗੱਲਬਾਤ ਦਾ ਅਸਲੀ ਹਾਲਤ ਹੈ: ਜਿਵੇਂ ਤੁਸੀਂ ਆਪਣੇ ਹੱਥ ਲਿਖਿਆ ਹੋ, ਅਗੇ ਵਧੋ, ਲਏ ਗਏ "
            "ਫੈਸਲਿਆਂ ਅਤੇ ਜੋ ਅਜੇ ਬਾਕੀ ਹੈ ਉਸਨੂੰ ਮੰਨੋ (ਜੇ ਸਾਰ ਵਿੱਚ ਕਿਸੇ ਚੀਜ਼ ਪੂਰੀ ਹੋਈ ਕਿਤੇ ਕਿ ਪਰ ਕੋਡ ਨਹੀਂ "
            "ਚੱਲਿਆ, ਤਾਂ ਸੁਧਾਰੋ)। ਸਾਰ ਵਿਰਾਸਤ ਵਿੱਚ ਮਿਲਿਆ ਸੰਦਰਭ ਹੈ, ਨਵੀਂ ਬੇਨਤੀ ਨਹੀਂ: ਪੂਰੀ ਕਰਨੀ ਬੇਨਤੀ ਵਰਤੋਂਕਾਰ ਦੀ "
            "ਆਖ਼ਰੀ ਬੇਨਤੀ ਹੈ।"
        ),
    },
    "ta": {
        "compaction_prompt": (
            "இந்த உரையாடலை {lang} மொழியில் நம்பகமாகவும் சுருக்கமாகவும் சுருக்குங்கள். "
            "சுருக்கத்தை மட்டும் எழுதுங்கள், அதை விமர்சிக்க வேண்டாம், மேலும் கீழே உள்ள "
            "பகுதிகளை இந்த வரிசையில் பயன்படுத்துங்கள்:\n\n"
            "## நோக்கம்\n## பயனரின் சமீபத்திய கோரிக்கை\n## முடிந்தது\n## "
            "நடக்கிறது\n## தடைப்பட்டுள்ளது\n## முடிவுகள்\n## கோப்புகள் மற்றும் "
            "விளைபொருட்கள்\n## அடுத்த படிகள்\n\n"
            "விதிகள்:\n"
            "- சுருக்கத்தை விமர்சிக்காதீர்கள், சுருக்குவதைக் குறிப்பிடாதீர்கள்.\n"
            "- கோப்பு பெயர்கள், பாதைகள், செயல்பாடு பெயர்கள், கட்டளைகள் மற்றும் பிழை "
            "செய்திகளை சரியாகவே வைத்திருக்கவும்.\n"
            "- காலிய பகுதியில் \"(எதுவும் இல்லை)\" என எழுதுங்கள்; எந்தப் பகுதியையும் "
            "விடுப்படாதீர்கள்."
        ),
        "compaction_prompt_extra": (
            "மேலும் சேர்க்கவும்: (1) பணியின் சரியான நோக்கம் மற்றும் பயனர் என்ன "
            "கேட்டார்; (2) வழங்கப்பட்ட அல்லது இணைக்கப்பட்ட கோப்புகளின் பெயர்கள்; "
            "(3) முடிவுகள் மற்றும் தொழில்நுட்பத் தேவைகள்; (4) இன்னும் நடக்கவேண்டியது "
            "அல்லது தோல்வியடைந்தது (கடைசி செய்தி குறியீடு வேலை செய்யவில்லை என்றால் "
            "அது இன்னும் நடக்கவேண்டியது: முடிந்ததாகக் கொள்ளாதீர்கள்). சுருக்கத்தை "
            "சுருக்கமாக வைத்திருக்கவும்: சுமார் 1200 டோக்கன் போதுமானது."
        ),
        "compaction_context_notice": (
            "[சுருக்கப்பட்ட சூழல் — குறிப்பு மட்டும்] முந்தைய சுற்றாடல்கள் கீழுள்ள "
            "சுருக்கத்தில் சேர்க்கப்பட்டுள்ளன. இது பரம்பரையாகக் கிடைத்த சூழல், புதிய "
            "கட்டளை அல்ல: சுருக்கத்தில் உள்ள கேள்விகளுக்கு மீண்டும் பதிலளிக்காதீர்கள், "
            "அவை ஏற்கனவே கையாளப்பட்டவை. நீங்கள் நிறைவேற்ற வேண்டிய கோரிக்கை என்பது "
            "இந்தச் சுருக்கத்திற்குப் பிறகு பயனர் கடைசியாகக் கொடுத்த கோரிக்கையாகும்; "
            "அது இல்லை என்றால் காத்திருங்கள். வேலை நிறுத்திய இடத்திலிருந்தே "
            "தொடருங்கள்: நடக்கவேண்டியது, முடிந்ததை, சரியான கோப்பு பெயர்களை "
            "மதிப்பிடுங்கள்."
        ),
        "compaction_system_notice": (
            "முக்கியம்: இந்த உரையாடலின் வரலாறு முந்தைய பேச்சுகளின் சுருக்கத்தால் "
            "தொடங்குகிறது (அசல் செய்திகள் இல்லை). அந்த சுருக்கமே உரையாடலின் உண்மையான "
            "நிலை: நீங்களே எழுதியதைபோல் தொடருங்கள், எடுத்த முடிவுகளையும் இன்னும் "
            "நடக்கவேண்டியதையும் மதிப்பிடுங்கள் (சுருக்கத்தில் ஏதாவது முடிந்ததாக இருந்தாலும் "
            "குறியீடு வேலை செய்யவில்லை என்றால் சரிசெய்யுங்கள்). சுருக்கம் பரம்பரையாகக் "
            "கிடைத்த சூழல், புதிய கோரிக்கை அல்ல: நிறைவேற்ற வேண்டியது பயனரின் கடைசி "
            "கோரிக்கை."
        ),
    },
    "te": {
        "compaction_prompt": (
            "ఈ సంభాషణను {lang} భాషలో నిజాయితీయంగా, సంక్షిప్తంగా సారాంశం చేయండి. "
            "సారాంశాన్ని మాత్రమే రాయండి, దానిపై విమర్శించవద్దు, మరియు ఈ క్రింది "
            "విభాగాలను ఈ క్రమంలో ఉపయోగించండి:\n\n"
            "## లక్ష్యం\n## వినియోగదారుని తాజా అభ్యర్థన\n## పూర్తయినవి\n## "
            "కొనసాగుతున్నవి\n## అడ్వండిసినవి\n## నిర్ణయాలు\n## ఫైళ్లు మరియు "
            "వితరణలు\n## తదుపరి దsteps\n\n"
            "నియమాలు:\n"
            "- సారాంశాన్ని విమర్శించవద్దు, సారాంశం చేస్తున్నట్లు చెప్పవద్దు.\n"
            "- ఫైల్ పేర్లు, మార్గాలు, ఫంక్షన్ పేర్లు, కమాండ్లు మరియు లోపం "
            "సందేశాలను ఖచ్చితంగా ఉంచండి.\n"
            "- ఖాళీ విభాగంలో \"(ఏమీ లేదు)\" అని రాయండి; ఏ విభాగాన్నీ వదిలేరు."
        ),
        "compaction_prompt_extra": (
            "ఇతర కూడా జోడించండి: (1) పని యొక్క ఖచ్చితమైన లక్ష్యం మరియు వినియోగదారు "
            "ఏమి అడిగారు; (2) అందించబడిన లేదా అటాచ్ చేయబడిన ఫైల్ పేర్లు; (3) నిర్ణయాలు "
            "మరియు సాంకేతిక అవసరాలు; (4) ఇంకా మిగిలినది లేదా వ failures ఏమిటైనా "
            "(చివరి సందేశంలో కోడ్ పనిచేయడం లేదని ఉంటే అది ఇంకా మిగిలిందే: పరిష్కరించినట్టు "
            "భావించవద్దు). సారాంశాన్ని సంక్షిప్తంగా ఉంచండి: సుమారు 1200 టోకెన్‌లో "
            "సరిపోతుంది."
        ),
        "compaction_context_notice": (
            "[సంకుచిత సందర్భం — కేవలం సూచన కోసం] మునుపటి చర్చలు కింది సారాంశంలో "
            "సంకలించబడ్డాయి. ఇది వారసత్వంగా వచ్చిన సందర్భం, కొత్త సూచన కాదు: "
            "సారాంశంలోని ప్రశ్నలకు మళ్లీ సమాధానం ఇవ్వవద్దు, అవి అప్పటికే పరిష్కరించబడ్డాయి. "
            "మీరు నిర్వర్తించాల్సిన అభ్యర్థన ఈ సారాంశం తర్వాత వినియోగదారు చేసిన చివరి "
            "అభ్యర్థన; అది లేకపోతే వేచి ఉండండి. పని ఎక్కడ ఆగిందో అక్కడి నుంచే "
            "కొనసాగించండి: మిగిలిన పని, పూర్తైన పని మరియు ఖచ్చితమైన ఫైల్ పేర్లను గౌరవించండి."
        ),
        "compaction_system_notice": (
            "ముఖ్యం: ఈ సంభాషణ చరిత్ర మునుపటి సంభాషణ సారాంశంతో మొదలవుతుంది (మూల "
            "సందేశాలు ఇప్పటి లేవు). ఆ సారాంశమే సంభాషణ యొక్క నిజమైన స్థితి: మీరే రాసినట్లు "
            "కొనసాగించండి, తీసుకున్న నిర్ణయాలను మరియు ఇంకా మిగిలిన వాటిని గౌరవించండి "
            "(సారాంశంలో ఏదైనా పూర్తైనట్లు ఉన్నా కోడ్ పనిచేయకపోతే దాన్ని సరిచేయండి). "
            "సారాంశం వారసత్వంగా వచ్చిన సందర్భం, కొత్త అభ్యర్థన కాదు: నిర్వర్తించాల్సినది "
            "వినియోగదారు చేసిన చివరి అభ్యర్థన."
        ),
    },
    "mr": {
        "compaction_prompt": (
            "हे संवाद {lang} मध्ये प्रामाणिक आणि संक्षिप्त सारांश करा. फक्त सारांश "
            "लिहा; त्यावर टीका करू नका; आणि खालील विभाग अचूक या क्रमाने वापरा:\n\n"
            "## उद्देश्य\n## वापरकर्त्याची अलीकडची विनंती\n## पूर्ण झालेले\n## "
            "सुरू असलेले\n## अडथळलेले\n## निर्णय\n## फाइल्स आणि निकाल\n## पुढील "
            "पायऱ्या\n\n"
            "नियम:\n"
            "- सारांशावर टीका करू नका आणि सारांश करत असल्याचे सांगू नका.\n"
            "- फाइलची नावे, मार्ग, फंक्शनची नावे, कमांड्स आणि त्रुटी संदेश जसेच्या "
            "तसेच ठेवा.\n"
            "- रिकाम्या विभागात \"(काहीही नाही)\" लिहा; कोणताही विभाग काळू नका."
        ),
        "compaction_prompt_extra": (
            "हेही समाविष्ट करा: (1) कामाचे अचूक उद्देश्य आणि वापरकर्त्याने काय मागितले; "
            "(2) पुरवलेल्या किंवा जोडलेल्या फाइल्सची नावे; (3) निर्णय आणि तांत्रिक "
            "आवश्यकता; (4) अजून बाकी किंवा अयशस्वी झालेले (शेवटच्या संदेशात कोड काम "
            "करत नाही असे म्हटले असल्यास ते अजून बाकी आहे: पूर्ण झाले असे मानू नका). सारांश "
            "लहान ठेवा: सुमारे 1200 टोकनांत बसतो."
        ),
        "compaction_context_notice": (
            "[संकुचित संदर्भ — फक्त संदर्भासाठी] आधीच्या संवादांचा खालील सारांशात "
            "संक्षिप्तीकरण करण्यात आले आहे. हा वारसा मिळालेला संदर्भ आहे, नवीन सूचना "
            "नाही: सारांशातील प्रश्नांची पुन्हा उत्तरे देवू नका, ते आधीच निवारले आहेत. "
            "तुम्ही पुरवायची विनंती ही सारांशानंतर वापरकर्त्याने केलेली शेवटची विनंती आहे; "
            "नसल्यास थांबा. काम जिथे थांबले होते तिथूनच पुढे चाला: बाकी असलेले, पूर्ण "
            "झालेले आणि अचूक फाइलची नावे पाळा."
        ),
        "compaction_system_notice": (
            "महत्त्वाचे: या संवादाचा इतिहास आधीच्या बोलणीच्या सारांशाने सुरू होतो "
            "(मूळ संदेश आता नाहीत). तोच सारांश संवादाची खरी स्थिती आहे: तुम्हीच लिहिल्यास "
            "सुरुवात करा, घेतलेले निर्णय आणि अजून बाकी असलेले भाग पाळा (सारांशात काही पूर्ण "
            "झाल्याचे म्हटले असले तरी कोड काम करत नसेल तर दुरुस्त करा). सारांश हा वारसा "
            "मिळालेला संदर्भ आहे, नवीन विनंती नाही: पुरवायची विनंती वापरकर्त्याने केलेली "
            "शेवटची विनंती आहे."
        ),
    },
    "qu": {
        "compaction_prompt": (
            "Kaymanta kayta tinkraykaqta, {lang} riksimiypas, chanta yachayta "
            "sumariyachis. Chayllatapas rillaychu; manaraq kayta rikuchiniyta "
            "llamk'achischu; chaymanta kayta llamk'achusqakuna kay pi qullaq "
            "ruranamanta llamk'achis:\n\n"
            "## Paqarisqa\n## Riqsiminlla mink'a mawaychaynin\n## Rurarisqa\n## "
            "Purichk'aq rikuchiq\n## Sasachisqa\n## decisions\n## Archivos y "
            "chaskin\n## Qayqa purichinakuna\n\n"
            "Kamachiymanta:\n"
            "- Kayta rikuchinipta ama chayta rikuchiniqta ama willaychu.\n"
            "- Archivo sut'in, ñan, function sut'in, kamachiymanta ruwak'a "
            "wach'akuqmi, ima pasakhawach'akuqmi chaskchasqa raykuspa.\n"
            "- Ch'usk'i kaqk'aq \"(ima mana rayku)\" nispa rillay; kaqk'ata mana "
            "huch'uychu."
        ),
        "compaction_prompt_extra": (
            "Kayta-pas qillara: (1) ruranaqpa ch'inchasqa munasqa, imayna ch'inchasqa "
            "llamk'achistaq; (2) qatiqchasqa mana churillchasqa archivo sut'in; "
            "(3) decisions y teknikura allinchasqakuna; (4) ima kamaqllataq "
            "rurarisqaraq manaraq mana allichisqaraq (chinkayqaq willaynin "
            "rimachkan manaraq llamk'achinchu chayrayku manaraq allichisqa "
            "huch'uychu). Kayta ch'uspillaylla ruray: 1200 token kaqllapi "
            "chaskinman."
        ),
        "compaction_context_notice": (
            "[CHAKRAYTA CONTEXT — LLAPANTAQ URAYLLARAYPAQ] Qayna rimaqkuna kaypi "
            "sumarisqa. Kaykaq会更 kawsayman rinasqa contextmi, mana musuq "
            "kamachiychu: kaypi qillarisqa sutas mana kutipaychu (kaykuna llamk'arisqa "
            "ñaw). Qam ruranaqpaqmi kaykaq yachaychu: kayta sumarisqamanta "
            "rimaykunamanta kan qayna rimasqanpi munasqa, mana karqanchu chayrayku "
            "waitay. Rurana kaypi sasachisqa chaypi qallarin chayta sinrinta "
            "ruray: mana rurarisqata, rurarisqata, willaynin sut'inkunata "
            "chaskchaspa."
        ),
        "compaction_system_notice": (
            "YUYAY: Kay qatipaypa yachaynin qayna rimasqakunamanta sumarisqawan "
            "qallarin. Kay sumariyapas qatipaypa ch'inchasqa kawsaymi: qam rill "
            "sipas ruray, allinasqakunata y mana rurarisqata chaskchaspa (sumariyapi "
            "ima rurarisqa nisqapas icha manaraq llamk'achinchu karqanchu chayrayku "
            "allichiy). Kay sumariyapas kawsayman rinasqa contextmi, mana musuq "
            "munaqmi: qam ruranaqpaqmi kay qayna rimasqanpi munasqa."
        ),
    },
    "ay": {
        "compaction_prompt": (
            "Kay yuyayni {lang} kama, yachayta hunt'atas, k'ayk'atay "
            "llamk'aykuspa ukhañu. Chayllata llamk'ayku; manam chayta "
            "yachaychu; chaymanta ukha wak'isqa rikuch'aykuna kay llapanamanta "
            "llamk'ayku:\n\n"
            "## Ñawpaq\n## Runaq mink'a aski\n## Rurarisqa\n## Rurachk'aq\n"
            "## Sasachisqa\n## decisions\n## Archivos y kuynay\n## Qayna "
            "llamk'aykunakuna\n\n"
            "Kama:\n"
            "- Chayta yachaychu, manam chayta llamk'aykuchuqta willaychu.\n"
            "- Archivo sut'in, ñan, function sut'in, kamachiy, jach'ak'uy "
            "willaykunata chaskchaspa.\n"
            "- Ch'usk'i kaqk'aq \"(ima mana rayku)\" nispa rillay; manam kaqk'ata "
            "huch'uychu."
        ),
        "compaction_prompt_extra": (
            "Kayta-pas qillara: (1) ruranaqpa ñawpaq ch'inchasqa, imayna "
            "ch'inchasqa llank'aychantaq; (2) qatiqchasqa archivo sut'in; "
            "(3) decisions y mawk'a ñisqakuna; (4) ima kamaqllataq rurarisqaraq "
            "manaraq mana allichisqaraq (qayna willaynin rimachkan manaraq "
            "llamk'achinchu chayrayku manam allichisqa huch'uychu). Chayta "
            "ch'uspillaylla ruray: 1200 token kaqllapi chaskinman."
        ),
        "compaction_context_notice": (
            "[Comprimido contexto — llapanamanta uyariypaq] Qayna rimasqakuna "
            "chaypi sumarisqa. Kaykaq kawsayman rinasqa contexto, mana musuq "
            "kamachiychu: chaypi qillarisqa sutas mana kutipaychu (kaykuna "
            "ruracrisqa ñaw). Runaqpaq ruranaqpa kaypi kaqllarisqa mink'a "
            "qhipa mink'a; mana karqanchu chayrayku suyay. Rurana sasachisqa "
            "chaypi qallarin chayta sinrinta ruray: mana rurarisqata, rurarisqata "
            "y archivo sut'in chaskchaspa."
        ),
        "compaction_system_notice": (
            "YUYAY: Kay qatipaypa yachaynin qayna rimasqakunamanta sumarisqawan "
            "qallarin. Kay sumariyapas qatipaypa kawsaymi: qam rill sipas ruray, "
            "allinasqakunata y mana rurarisqata chaskchaspa (sumariyapi ima "
            "rurarisqa nisqapas icha manaraq llamk'achinchu karqanchu chayrayku "
            "allichiy). Kay sumariyapas kawsayman rinasqa contexto, mana musuq "
            "mink'a: runaqpaq ruranaqpa kaypi kaqllarisqa mink'a."
        ),
    },
    "ur": {
        "compaction_prompt": (
            "اس گفتگو کو {lang} میں سچی اور مختصر خلاصے میں لکھیں۔ صرف خلاصہ "
            "لکھیں، اس پر تبصرہ نہ کریں، اور درج ذیل حصوں کو اسی ترتیب سے استعمال "
            "کریں:\n\n"
            "## مقصد\n## صارف کا تازہ ترین 请求\n## جو ہو چکا ہے\n## جو جاری ہے\n"
            "## جو پھانسا ہوا ہے\n## فیصلے\n## فائلیں اور نتائج\n## اگلے اقدامات\n\n"
            "قواعد:\n"
            "- خلاصے پر تبصرہ نہ کریں اور یہ نہ کہیں کہ آپ خلاصہ کر رہے ہیں۔\n"
            "- فائل کے نام، راستے، فنکشن کے نام، کمانڈز اور غلطی کے پیغامات بالکل "
            "جیسے ہیں رکھیں۔\n"
            "- خالی حصے میں \"(کوئی نہیں)\" لکھیں؛ کوئی حصہ ہٹائیں نہیں۔"
        ),
        "compaction_prompt_extra": (
            "یہ بھی شامل کریں: (1) کام کا درست مقصد اور صارف نے کیا مانگا; (2) "
            "حوالہ کی گئی یا منسلک فائلوں کے نام; (3) فیصلے اور تکنیکی تقاضے; (4) جو "
            "ابھی باقی یا ناکام ہے (اگر آخری پیغام کہتا ہے کہ کوڈ کام نہیں کر رہا تو وہ "
            "ابھی باقی ہے: مکمل تصور نہ کریں)۔ خلاصہ مختصر رکھیں: تقریباً 1200 ٹوکن میں "
            "کھل جاتا ہے۔"
        ),
        "compaction_context_notice": (
            "[کمپریس شدہ سیاق — صرف حوالہ کے لیے] پچھلے مکالمے نیچے کے خلاصے میں "
            "جمع کر دیے گئے ہیں۔ یہ میراثی سیاق ہے، نئی ہدایت نہیں: خلاصے میں "
            "درج سوالوں کا دوبارہ جواب نہ دیں، وہ پہلے ہی نمٹا دیے گئے ہیں۔ آپ کو "
            "جو درخواست پوری کرنی ہے وہ اس خلاصے کے بعد صارف کی آخری درخواست ہے؛ اگر "
            "نہ ہو تو انتظار کریں۔ کام جہاں رکا تھا وہیں سے آگے بڑھیں: باقی کام، مکمل "
            "کام اور درست فائل کے نام کا احترام کریں۔"
        ),
        "compaction_system_notice": (
            "اہم: اس گفتگو کی تاریخ پچھلی گفتگو کے خلاصے سے شروع ہوتی ہے (اصل "
            "پیغامات اب نہیں)۔ یہی خلاصہ گفتگو کی اصل حالت ہے: اپنے لکھا ہو "
            "جیسے آگے بڑھیں، کیے گئے فیصلوں اور باقی کام کا خیال رکھیں (اگر خلاصے میں "
            "کچھ مکمل بتایا گیا ہے لیکن کوڈ چلتا نہیں تو اسے درست کریں)۔ خلاصہ میراثی "
            "سیاق ہے، نئی درخواست نہیں: پوری کرنے والی درخواست صارف کی آخری درخواست ہے۔"
        ),
    },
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
        chat = datos.get("chat")
        if chat is None:
            print(f"AVISO: {fichero.name} no tiene la seccion 'chat'")
            continue
        for clave, valor in textos.items():
            if clave not in chat:
                print(f"AVISO: {fichero.name} no tiene la clave '{clave}'")
                continue
            chat[clave] = valor
        fichero.write_text(
            json.dumps(datos, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
        )
        print(f"OK {fichero.name}")
    if faltan:
        print(f"FALTAN traducciones para: {', '.join(faltan)}")
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

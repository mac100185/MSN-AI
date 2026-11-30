#!/usr/bin/env python3
"""Actualiza las claves de compactacion con la plantilla por secciones.

El "/compact" de Zed y las apps de referencia (openclaw, opencode,
hermes-agent) no dejan que el modelo resuma en prosa libre: le exigen una
PLANTILLA de secciones fijas. Asi el resumen conserva el objetivo, lo que
queda pendiente y los nombres de fichero, que es lo que el modelo necesita
para seguir con la tarea.

E51 (30/11/2026, QA): la plantilla anterior perdia justo lo que hacia que
el modelo "no recordara" nada:
  - las QUEJAS del usuario (3 de las 10 peticiones se perdieron enteras);
  - el estado real: decia "bloqueado: (ninguno)" cuando el trabajo estaba
    bloqueado de parte a parte;
  - decia "hecho" cosas que el usuario ya habia rechazado;
  - la "ultima peticion" era la 7 de 10 (estaba dos turnos desfasada);
  - y no decia como continuar, asi que cada correccion era un "rehacer desde
    cero" (2 continuaciones y 165 KB de razonamiento para una respuesta).

Uso: python3 tools/update_compaction_i18n.py
"""

from __future__ import annotations

import json
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
LANG = REPO / "lang"

# Por idioma: las secciones de la plantilla y las reglas.
# El orden es el mismo en todos los idiomas (son secciones, no texto).
# La primera frase va en el idioma del usuario (es la que lee el modelo).
INTRO: dict[str, str] = {
    "es": "Resume esta conversación de forma fiel y compacta, en {lang}. Escribe SOLO el resumen, con estas secciones exactas y en este orden:",
    "en": "Summarize this conversation faithfully and compactly, in {lang}. Write ONLY the summary, with exactly these sections, in this order:",
    "pt": "Resume esta conversa de forma fiel e compacta, em {lang}. Escreve APENAS o resumo, com estas secções exatas e por esta ordem:",
    "fr": "Résume cette conversation de façon fidèle et compacte, en {lang}. Écris UNIQUEMENT le résumé, avec ces sections exactes et dans cet ordre :",
    "de": "Fasse dieses Gespräch treu und kompakt auf {lang} zusammen. Schreibe NUR die Zusammenfassung, mit genau diesen Abschnitten und in dieser Reihenfolge:",
    "it": "Riassumi questa conversazione in modo fedele e compatto, in {lang}. Scrivi SOLO il riassunto, con queste sezioni esatte e in quest'ordine:",
    "ja": "この会話を忠実かつ簡潔に{lang}で要約してください。要約だけ書いて、説明はしないでください。次の見出しをこの順で、同じ形式で書いてください:",
    "zh": "请用{lang}忠实而简洁地总结这段对话。只写总结，不要评论总结本身。请严格按以下顺序使用这些小节：\n\n规则： 规则：",
    "ko": "이 대화를 충실하고 간결하게 {lang}로 요약하세요. 요약만 쓰고 요약에 대한 설명은 하지 마세요. 다음 항목을 이 순서대로, 같은 형식으로 작성하세요:",
    "ru": "Изложи этот разговор верно и кратко на языке {lang}. Напиши только итог, не комментируя его, и соблюди именно эти разделы в этом порядке:",
    "ar": "لخّص هذه المحادثة بإخلاص وإيجاز بلغة {lang}. اكتب الملخّص فقط، دون التعليق عليه، وبهذه الأقسام بالضبط وبهذا الترتيب:",
    "hi": "इस बातचीत का {lang} में सटीक और संक्षिप्त सार लिखें। केवल सार लिखें, उसकी टिप्पणी न करें, और ठीक इन्हीं अनुभागों को इसी क्रम में लिखें:",
    "id": "Ringkas percakapan ini dengan setia dan ringkas, dalam {lang}. Tulis HANYA ringkasan, dengan bagian-bagian berikut tepat dan dalam urutan ini:",
    "tr": "Bu sohbeti sadık ve öz biçimde {lang} dilinde özetle. Yalnızca özeti yaz, özet üzerine yorum yapma ve şu başlıkları tam olarak ve bu sırayla kullan:",
    "vi": "Tóm tắt cuộc trò chuyện này một cách trung thành và gọn gàng, bằng {lang}. Chỉ viết phần tóm tắt, không bình luận về nó, và dùng đúng các mục sau theo đúng thứ tự này:",
    "bn": "এই কথোপকথনটি {lang} ভাষায় অনুগ্রহ ও সংক্ষেপে সারসংক্ষেপ করুন। শুধু সারসংক্ষেপটি লিখুন, এর ব্যাখ্যা দেবেন না, এবং ঠিক নিচের অংশগুলি এই ক্রমেই ব্যবহার করুন:",
    "pa": "ਇਸ ਗੱਲਬਾਤ ਦਾ {lang} ਵਿੱਚ ਸੁਧੀ ਅਤੇ ਸੰਖੇਪ ਸਾਰ ਲਿਖੋ। ਸਿਰਫ਼ ਸਾਰ ਲਿਖੋ, ਉਸ ਦੀ ਟਿੱਪਣੀ ਨਾ ਕਰੋ, ਅਤੇ ਠੀਕ ਇਹ ਵਿਭਾਗ ਇਸ ਕ੍ਰਮ ਵਿੱਚ ਵਰਤੋ:",
    "ta": "இந்த உரையாடலை {lang} மொழியில் நம்பகமாகவும் சுருக்கமாகவும் சுருக்குங்கள். சுருக்கத்தை மட்டும் எழுதுங்கள், அதை விமர்சிக்க வேண்டாம், மேலும் கீழே உள்ள பகுதிகளை இந்த வரிசையில் பயன்படுத்துங்கள்:",
    "te": "ఈ సంభాషణను {lang} భాషలో నిజాయితీయంగా, సంక్షిప్తంగా సారాంశం చేయండి. సారాంశాన్ని మాత్రమే రాయండి, దాని విమర్శించవద్దు, మరియు ఈ క్రింది విభాగాలను ఈ క్రమంలో ఉపయోగించండి:",
    "mr": "हे संवाद {lang} मध्ये प्रामाणिक आणि संक्षिप्त सारांश करा. फक्त सारांश लिहा; त्यावर टीका करू नका; आणि खालील विभाग या क्रमाने वापरा:",
    "qu": "Kaymanta kayta tinkraykaqta, {lang} riksimiypas, chanta yachayta sumariyachis. Kayllatapas rillaychu; manaraq kaypi qullan ruraymi llapanamanta llamk'achis:",
    "ay": "Kay yuyayni {lang} kama, yachayta hunt'atas, k'ayk'atay llamk'aykuspa ukhañu. Chayllatapas rillaychu; manam chayta yachaychu; chaymanta ukha wak'isqa rikuch'aykuna kay llapanamanta llamk'ayku:",
    "ur": "اس گفتگو کو {lang} میں سچی اور مختصر خلاصے میں لکھیں۔ صرف خلاصہ لکھیں، اس پر تبصرہ نہ کریں، اور درج ذیل حصوں کو اسی ترتیب سے استعمال کریں:",
}

TITULOS: dict[str, str] = {
    "es": "Reglas:",
    "en": "Rules:",
    "pt": "Regras:",
    "fr": "Règles :",
    "de": "Regeln:",
    "it": "Regole:",
    "ja": "ルール:",
    "zh": "规则：",
    "ko": "규칙:",
    "ru": "Правила:",
    "ar": "القواعد:",
    "hi": "नियम:",
    "id": "Aturan:",
    "tr": "Kurallar:",
    "vi": "Quy tắc:",
    "bn": "নিয়ম:",
    "pa": "ਨਿਯਮ:",
    "ta": "விதிகள்:",
    "te": "నియమాలు:",
    "mr": "नियम:",
    "qu": "Kama:",
    "ay": "Kama:",
    "ur": "قواعد:",
}

SECCIONES: dict[str, list[str]] = {
    "es": [
        "## Objetivo",
        "## La última petición del usuario",
        "## Problemas reportados por el usuario (sin resolver)",
        "## Lo entregado (y lo que el usuario aceptó)",
        "## Lo que está en curso",
        "## Lo que está bloqueado",
        "## Decisiones",
        "## Ficheros y entregables",
        "## Estado de la última entrega",
        "## Cómo continuar (1 o 2 acciones concretas)",
    ],
    "en": [
        "## Goal",
        "## The user's latest request",
        "## Problems reported by the user (unresolved)",
        "## Delivered (and what the user accepted)",
        "## In progress",
        "## Blocked",
        "## Decisions",
        "## Files and deliverables",
        "## State of the last delivery",
        "## How to continue (1 or 2 concrete actions)",
    ],
    "pt": [
        "## Objetivo",
        "## O último pedido do utilizador",
        "## Problemas relatados pelo utilizador (por resolver)",
        "## O que foi entregue (e o que o utilizador aceitou)",
        "## O que está em curso",
        "## O que está bloqueado",
        "## Decisões",
        "## Ficheiros e entregas",
        "## Estado da última entrega",
        "## Como continuar (1 ou 2 ações concretas)",
    ],
    "fr": [
        "## Objectif",
        "## La dernière demande de l'utilisateur",
        "## Problèmes signalés par l'utilisateur (non résolus)",
        "## Ce qui a été livré (et ce que l'utilisateur a accepté)",
        "## Ce qui est en cours",
        "## Ce qui est bloqué",
        "## Décisions",
        "## Fichiers et livrables",
        "## État de la dernière livraison",
        "## Comment continuer (1 ou 2 actions concrètes)",
    ],
    "de": [
        "## Ziel",
        "## Die letzte Anfrage der Nutzerin/des Nutzers",
        "## Von der Nutzerin/vom Nutzer gemeldete Probleme (offen)",
        "## Geliefert (und was akzeptiert wurde)",
        "## In Arbeit",
        "## Blockiert",
        "## Entscheidungen",
        "## Dateien und Ergebnisse",
        "## Stand der letzten Lieferung",
        "## Wie es weitergeht (1 oder 2 konkrete Schritte)",
    ],
    "it": [
        "## Obiettivo",
        "## L'ultima richiesta dell'utente",
        "## Problemi segnalati dall'utente (da risolvere)",
        "## Consegnato (e cosa l'utente ha accettato)",
        "## In corso",
        "## Bloccato",
        "## Decisioni",
        "## File e risultati",
        "## Stato dell'ultima consegna",
        "## Come continuare (1 o 2 azioni concrete)",
    ],
    "ja": [
        "## 目的",
        "## ユーザーの最新の依頼",
        "## ユーザーから報告された問題（未解決）",
        "## 納品済み（ユーザーが受け入れたもの）",
        "## 進行中",
        "## 阻塞",
        "## 決定事項",
        "## ファイルと成果物",
        "## 最後の納品の状況",
        "## 続き方（具体的な 1〜2 アクション）",
    ],
    "zh": [
        "## 目标",
        "## 用户的最新请求",
        "## 用户报告的问题（尚未解决）",
        "## 已交付（以及用户已接受的部分）",
        "## 进行中",
        "## 受阻",
        "## 决定",
        "## 文件与交付物",
        "## 最近一次交付的状态",
        "## 如何继续（1 到 2 个具体动作）",
    ],
    "ko": [
        "## 목표",
        "## 사용자의 가장 최근 요청",
        "## 사용자가 보고한 문제(미해결)",
        "## 전달된 것(사용자가 받아들인 것)",
        "## 진행 중인 것",
        "## 막힌 것",
        "## 결정 사항",
        "## 파일과 산출물",
        "## 마지막 전달의 상태",
        "## 계속하는 방법(구체적인 1~2가지 동작)",
    ],
    "ru": [
        "## Цель",
        "## Последний запрос пользователя",
        "## Проблемы, о которых сообщил пользователь (не решены)",
        "## Что сделано (и что пользователь принял)",
        "## В работе",
        "## Заблокировано",
        "## Решения",
        "## Файлы и результаты",
        "## Состояние последней сдачи",
        "## Как продолжать (1-2 конкретных шага)",
    ],
    "ar": [
        "## الهدف",
        "## آخر طلب من المستخدم",
        "## المشاكل التي أبلغ عنها المستخدم (لم تُحل)",
        "## ما تم تسليمه (وما قبله المستخدم)",
        "## ما هو قيد التنفيذ",
        "## ما هو معطّل",
        "## القرارات",
        "## الملفات والمخرجات",
        "## حالة آخر تسليم",
        "## كيف ت��تم (إجراء أو إجراءان محددان)",
    ],
    "hi": [
        "## उद्देश्य",
        "## उपयोगकर्ता का नवीनतम अनुरोध",
        "## उपयोगकर्ता द्वारा बताई गई समस्याएँ (अनसुलझी)",
        "## जो सुपुर्द किया गया (और उपयोगकर्ता ने स्वीकार किया)",
        "## जो चल रहा है",
        "## जो अवरुद्ध है",
        "## निर्णय",
        "## फ़ाइलें और परिणाम",
        "## अंतिम सुपुर्दगी की स्थिति",
        "## आगे कैसे बढ़ना है (1 या 2 ठोस कदम)",
    ],
    "id": [
        "## Tujuan",
        "## Permintaan terakhir pengguna",
        "## Masalah yang dilaporkan pengguna (belum terselesaikan)",
        "## Yang telah diserahkan (dan yang diterima pengguna)",
        "## Sedang berjalan",
        "## Terhambat",
        "## Keputusan",
        "## Berkas dan hasil",
        "## Keadaan pengiriman terakhir",
        "## Cara melanjutkan (1 atau 2 tindakan konkret)",
    ],
    "tr": [
        "## Amaç",
        "## Kullanıcının son isteği",
        "## Kullanıcının bildirdiği sorunlar (çözülmemiş)",
        "## Teslim edilenler (ve kullanıcının kabul ettiği)",
        "## Devam edenler",
        "## Engellenenler",
        "## Kararlar",
        "## Dosyalar ve çıktılar",
        "## Son teslimatın durumu",
        "## Nasıl devam edilecek (1 veya 2 somut adım)",
    ],
    "vi": [
        "## Mục tiêu",
        "## Yêu cầu mới nhất của người dùng",
        "## Các vấn đề người dùng đã báo (chưa giải quyết)",
        "## Đã bàn giao (và những gì người dùng đã chấp nhận)",
        "## Đang thực hiện",
        "## Đang bị vướng mắc",
        "## Quyết định",
        "## Tệp và sản phẩm",
        "## Trạng thái lần bàn giao cuối",
        "## Cách tiếp tục (1 hoặc 2 hành động cụ thể)",
    ],
    "bn": [
        "## লক্ষ্য",
        "## ব্যবহারকারীর সাম্প্রতিক অনুরোধ",
        "## ব্যবহারকারীর জানানো সমস্যা (অসমাধানিত)",
        "## যা বাৎরাহৃত হয়েছে (এবং ব্যবহারকারী যা গ্রহণ করেছেন)",
        "## যা চলছে",
        "## যা আটকে আছে",
        "## সিদ্ধান্ত",
        "## ফাইল ও ফলাফল",
        "## শেষ বাৎরাহৃতির অবস্থা",
        "## কীভাবে এগোবেন (1 বা 2টি নির্দিষ্ট পদক্ষেপ)",
    ],
    "pa": [
        "## ਉਦੇਸ਼",
        "## ਵਰਤੋਂਕਾਰ ਦੀ ਨਵੀਨਤਮ ਬੇਨਤੀ",
        "## ਵਰਤੋਂਕਾਰ ਦੁਆਰਾ ਦੱਸੇ ਸਮੱਸਿਆਵਾਂ (ਹੱਲ ਅਣਹੱਲਿਆਂ)",
        "## ਜੋ ਸੌਂਪਿਆ ਗਿਆ (ਅਤੇ ਵਰਤੋਂਕਾਰ ਨੇ ਕਿਉਂ ਕੀਤਾ)",
        "## ਜੋ ਚੱਲ ਰਿਹਾ",
        "## ਜੋ ਅਵਰੁੱਧ ਹੈ",
        "## ਫੈਸਲੇ",
        "## ਫਾਈਲਾਂ ਅਤੇ ਨਤੀਜ",
        "## ਅੰਤਿਮ ਸੌਂਪਣ ਦੀ ਸਥਿਤੀ",
        "## ਅੱਗੇ ਕਿਵੇਂ ਵਧੀਏ (1 ਜਾਂ 2 ਠੋਸ ਕਦਮ)",
    ],
    "ta": [
        "## நோக்கம்",
        "## பயனரின் சமீபத்திய கோரிக்கை",
        "## பயனர் தெரிவித்த சிக்கல்கள் (தீர்க்கப்படவில்லை)",
        "## வழங்கப்பட்டவை (பயனர் ஏற்றுக்கொண்டவையும்)",
        "## நடக்கிறது",
        "## தடைப்பட்டுள்ளது",
        "## முடிவுகள்",
        "## கோப்புகள் மற்றும் விளைபொருட்கள்",
        "## கடைசி வழங்கலின் நிலை",
        "## எப்படி தொடர (1 அல்லது 2 தெளிவான செயல்)",
    ],
    "te": [
        "## లక్ష్యం",
        "## వినియోగదారుని తాజా అభ్యర్థన",
        "## వినియోగదారు తెలియజేసిన సమస్యలు (పరిష్కరించని)",
        "## అందించబడినవి (వినియోగదారు ఆమోదించినవీ)",
        "## జరుగుతున్నవి",
        "## అడ్వండిసినవి",
        "## నిర్ణయాలు",
        "## ఫైలులు మరియు వితరణలు",
        "## చివరి అందించే స్థితి",
        "## ఎలా కొనసాగించాలి (1 లేదా 2 నిర్దిష్ట చర్య)",
    ],
    "mr": [
        "## उद्देश्य",
        "## वापरकर्त्याची अलीकडची विनंती",
        "## वापरकर्त्याने कळवलेल्या समस्या (अनसुलझलेल्या)",
        "## जे सुपुर्द केले (आणि वापरकर्त्याने स्वीकारलेले)",
        "## जे सुरू आहे",
        "## जे अडथळले आहे",
        "## निर्णय",
        "## फाइल्स आणि निकाल",
        "## शेवटच्या सुपुर्दगीची स्थिती",
        "## पुढे कसे जायचे (1 किंवा 2 ठोस पावलं)",
    ],
    "qu": [
        "## Paqarisqa",
        "## Riqsiminlla mink'a mawaychaynin",
        "## Riqsiminlla willarin mana allichisqa samas (mana huch'uychasqa)",
        "## Qatiqchasqa (rimpura riksiminlla allin chaskchasqan)",
        "## Rurachk'aq rikuchiq",
        "## Sasachisqa",
        "## decisions",
        "## Archivos y chaskin",
        "## Qayna qatiqchasqanpaq kawsaynin",
        "## Qayna purichinaqpa imayna (1 utaq 2 ruray)",
    ],
    "ay": [
        "## Ñawpaq",
        "## Runaq mink'a aski",
        "## Runaq willarin mana allichisqa samas (mana huch'uychasqa)",
        "## Qatiqchasqa (rimpura riksimillna allin chaskchasqan)",
        "## Rurachk'aq",
        "## Sasachisqa",
        "## decisions",
        "## Archivos y kuynay",
        "## Qayna qatiqchasqanpaq kawsaynin",
        "## Qayna purichinaqpa imayna (1 utaq 2 ruray)",
    ],
    "ur": [
        "## مقصد",
        "## صارف کا تازہ ترین درخواست",
        "## صارف کی بتائی ہوئی مسائل (حل طلب)",
        "## جو پیش کیا گیا (اور صارف نے قبول کیا)",
        "## جو جاری ہے",
        "## جو پھانسا ہوا ہے",
        "## فیصلے",
        "## فائلیں اور نتائج",
        "## آخری پیش کردہ کی حالت",
        "## آگے کیسے بڑھیں (1 یا 2 واضح قدم)",
    ],
}

REGLAS: dict[str, list[str]] = {
    "es": [
        "No comentes el resumen ni menciones que estás resumiendo.",
        "Conserva EXACTOS los nombres de fichero, las rutas, los nombres de función, "
        "los comandos y los mensajes de error.",
        "Distingue lo que pidió el USUARIO de lo que propuso un participante: no "
        "atribuyas al usuario lo que dijo un modelo.",
        "No des por bueno nada que el usuario haya rechazado: si lo rechazó, va en "
        '"Problemas reportados por el usuario", no en "Lo entregado".',
        "Si el usuario dijo que no funcionaba, sigue pendiente: no lo des por resuelto.",
        'En "Cómo continuar" da 1 o 2 acciones concretas e inmediatas, no una '
        "descripción del estado.",
        "Escribe «(ninguno)» en una sección vacía; no omitas ninguna sección.",
    ],
    "en": [
        "Do not comment on the summary and do not mention that you are summarizing.",
        "Keep file names, paths, function names, commands and error messages EXACTLY as they are.",
        "Tell apart what the USER asked for from what a participant proposed: never "
        "attribute to the user something a model said.",
        "Do not pass off as accepted anything the user rejected: if the user "
        'rejected it, it goes in "Problems reported by the user", not in '
        '"Delivered".',
        "If the user said it did not work, it is still pending: do not call it resolved.",
        'In "How to continue" give 1 or 2 concrete, immediate actions, not a '
        "description of the state.",
        'Write "(none)" in an empty section; never drop a section.',
    ],
    "pt": [
        "Não comentes o resumo nem menciones que estás a resumir.",
        "Conserva EXATOS os nomes de ficheiro, os caminhos, os nomes de função, "
        "os comandos e as mensagens de erro.",
        "Distingue o que o UTILIZADOR pediu do que um participante propôs: não "
        "atribuas ao utilizador o que disse um modelo.",
        "Não dês por bom nada que o utilizador tenha rejeitado: se o rejeitou, vai "
        'em "Problemas relatados pelo utilizador", não em "O que foi entregue".',
        "Se o utilizador disse que não funcionava, continua pendente: não o dês por resolvido.",
        'Em "Como continuar" dá 1 ou 2 ações concretas e imediatas, não uma descrição do estado.',
        "Escreve «(nenhum)» numa secção vazia; nunca omitas uma secção.",
    ],
    "fr": [
        "Ne commente pas le résumé et ne mentionne pas que tu résumes.",
        "Conserve EXACTEMENT les noms de fichiers, les chemins, les noms de "
        "fonctions, les commandes et les messages d'erreur.",
        "Distingue ce que l'UTILISATEUR a demandé de ce qu'un participant a "
        "proposé : n'attribue jamais à l'utilisateur ce qu'un modèle a dit.",
        "Ne présente pas comme validé ce que l'utilisateur a rejeté : s'il l'a "
        "rejeté, cela va dans « Problèmes signalés par l'utilisateur », pas dans "
        "« Ce qui a été livré ».",
        "Si l'utilisateur a dit que cela ne fonctionnait pas, c'est encore en "
        "cours : ne le considère pas comme réglé.",
        "Dans « Comment continuer », donne 1 ou 2 actions concrètes et immédiates, "
        "pas une description de l'état.",
        "Écris « (aucun) » dans une section vide ; ne supprime jamais une section.",
    ],
    "de": [
        "Kommentiere die Zusammenfassung nicht und erwähne nicht, dass du zusammenfassst.",
        "Bewahre Dateinamen, Pfade, Funktionsnamen, Befehle und Fehlermeldungen EXAKT.",
        "Unterscheide, was die Nutzerin/der Nutzer verlangt hat, von dem, was ein "
        "Teilnehmer vorgeschlagen hat: schreibe der Nutzerin/dem Nutzer nie zu, "
        "was ein Modell gesagt hat.",
        "Nenne nichts als angenommen, was die Nutzerin/der Nutzer abgelehnt hat: "
        'Abgelehntes gehört unter "Von der Nutzerin/vom Nutzer gemeldete Probleme", '
        'nicht unter "Geliefert".',
        "Wenn die Nutzerin/der Nutzer gesagt hat, dass es nicht funktioniert, ist "
        "es weiterhin offen: nicht als erledigt behandeln.",
        'Unter "Wie es weitergeht" nenne 1 oder 2 konkrete, sofortige Schritte, '
        "keine Beschreibung des Zustands.",
        "Schreibe in einen leeren Abschnitt «(keine)»; lasse nie einen Abschnitt weg.",
    ],
    "it": [
        "Non commentare il riassunto e non dire che stai riassumendo.",
        "Conserva ESATTAMENTE nomi di file, percorsi, nomi di funzione, comandi e "
        "messaggi di errore.",
        "Distingui ciò che ha chiesto l'UTENTE da ciò che ha proposto un "
        "partecipante: non attribuire mai all'utente ciò che ha detto un modello.",
        "Non dare per accettato nulla che l'utente abbia rifiutato: se l'ha "
        'rifiutato, va in "Problemi segnalati dall\'utente", non in "Consegnato".',
        "Se l'utente ha detto che non funzionava, è ancora in sospeso: non considerarlo risolto.",
        'In "Come continuare" indica 1 o 2 azioni concrete e immediate, non una '
        "descrizione dello stato.",
        "Scrivi «(nessuno)» in una sezione vuota; non omettere mai una sezione.",
    ],
    "ja": [
        "要約についてのコメントや、要約中で 있다는旨は書かないでください。",
        "ファイル名、パス、関数名、コマンド、エラーメッセージはそのまま正確に残してください。",
        "ユーザーが求めたことと、参加者を提案したことは区別してください。モデルが"
        "言ったことをユーザーの発言として書かないこと。",
        "ユーザーが却下したものを「納品済み」にしないでください。却下されたものは"
        "「ユーザーから報告された問題（未解決）」に入れてください。",
        "ユーザーが「動かなかった」と言ったものは未完了です。解決済みとしないこと。",
        "「続き方」には、状態の説明ではなく具体的な1〜2のアクションを書いてください。",
        "該当のない節は「(なし)」と書き、節を省略しないでください。",
    ],
    "zh": [
        "不要评论这份总结，也不要提到你正在总结。",
        "文件名、路径、函数名、命令和错误信息要一字不差地保留。",
        "要区分“用户要求的”和“参与者提出的”：绝不要把模型说的话算作用户说的。",
        "用户已经否定的内容不能算作“已交付”：被否定的要放进“用户报告的问题”。",
        "如果用户说不能用，那仍然待办：不要当成已解决。",
        "“如何继续”里写 1 到 2 个具体、马上能做的动作，不要写状态描述。",
        "某节没有内容时写「（无）」，但不要省略任何一节。",
    ],
    "ko": [
        "요약에 대한 설명을 하지 말고, 요약 중이라고 말하지 마세요.",
        "파일 이름, 경로, 함수 이름, 명령어와 오류 메시지는 그대로 정확히 보존하세요.",
        "사용자가 요청한 것과 참가자가 제안한 것을 구분하세요. 모델이 한 말을 "
        "사용자의 말처럼 쓰지 마세요.",
        '사용자가 거절한 것을 "전달된 것"으로 두지 마세요. 거절된 것은 '
        '"사용자가 보고한 문제(미해결)"에 넣으세요.',
        "사용자가 동작하지 않는다고 하면 아직 남은 것입니다. 해결된 것으로 처리하지 마세요.",
        '"계속하는 방법"에는 상태 설명이 아니라 구체적인 1~2가지 동작을 적으세요.',
        "비어 있는 항목은 「(없음)」 이라고 쓰고, 항목을 빼지 마세요.",
    ],
    "ru": [
        "Не комментируй итог и не упоминай, что ты его делаешь.",
        "Имена файлов, пути, имена функций, команды и тексты ошибок сохраняй ДОСЛОВНО.",
        "Различай, что просил ПОЛЬЗОВАТЕЛЬ, а что предлагал участник: не "
        "приписывай пользователю то, что сказал модель.",
        "Не выдавай за принятое то, что пользователь отклонил: отклонённое "
        "идёт в «Проблемы, о которых сообщил пользователь», а не в «Что сделано».",
        "Если пользователь сказал, что это не работает, оно ещё не готово: не считай это решённым.",
        "В «Как продолжать» укажи 1-2 конкретных немедленных действия, а не описание состояния.",
        "В пустом разделе напиши «(нет)»; раздел не пропускай.",
    ],
    "ar": [
        "لا تعلّق على الملخّص ولا تذكر أنك تلخّص.",
        "احتفظ بأسماء الملفات والمسارات وأسماء الدوال والأوامر ورسائل الخطأ كما هي بالضبط.",
        "ميّز بين ما طلبه المستخدم وما اقترحه مشارك: لا تنسب إلى المستخدم ما قاله نموذج.",
        'لا تعتبر مقبولاً ما رفضه المستخدم: إذا رفضه فاذكره في "المشاكل التي '
        'أبلغ عنها المستخدم" لا في "ما تم تسليمه".',
        "إذا قال المستخدم إن شيئاً لا يعمل فانه لا يزال قيد الانتظار: لا تعتبره محلولاً.",
        'في "كيف تتم" اذكر إجراء أو إجراءين محددين وفوريين، لا وصفاً للحالة.',
        "اكتب «(لا شيء)» في قسم فارغ؛ ولا تحذف أي قسم.",
    ],
    "hi": [
        "सारांश पर टिप्पणी न करें और यह न लिखें कि आप सारांश ले रहे हैं।",
        "फ़ाइल के नाम, पथ, फ़ंक्शन के नाम, कमांड और त्रुटि संदेश बिल्कुल ज्यों के त्यों रखें।",
        "उपयोगकर्ता ने क्या माँगा और प्रतिभागी ने क्या प्रस्तावित किया, इन "
        "दोनों में अंतर करें। मॉडल ने जो कहा उसे उपयोगकर्ता का कथन न लिखें।",
        "उपयोगकर्ता द्वारा अस्वीकार की गई चीज़ को स्वीकृत मत बताएँ: अस्वीकृत "
        'चीज़ "उपयोगकर्ता द्वारा बताई गई समस्याएँ" में जाए, "जो सुपुर्द '
        'किया गया" में नहीं।',
        "यदि उपयोगकर्ता ने कहा कि यह काम नहीं करता, तो यह अब भी लंबित है: हल हुआ मत मानें।",
        '"आगे कैसे बढ़ना है" में राज्य का वर्णन नहीं, 1 या 2 ठोस कदम लिखें।',
        'खाली अनुभाग में "(कोई नहीं)" लिखें; कोई अनुभाग हटाएँ नहीं।',
    ],
    "id": [
        "Jangan mengomentari ringkasan dan jangan menyebut bahwa kamu meringkas.",
        "Pertahankan nama berkas, jalur, nama fungsi, perintah, dan pesan kesalahan SECARA PERSIS.",
        "Bedakan yang diminta PENGGUNA dengan yang proposes oleh peserta: jangan "
        "ever menaruh kalimat model sebagai kalimat pengguna.",
        "Jangan menganggap diterima sesuatu yang ditolak pengguna: kalau ditolak, "
        'itu masuk "Masalah yang dilaporkan pengguna", bukan "Yang telah '
        'diserahkan".',
        "Kalau pengguna bilang tidak berfungsi, itu masih tertunda: jangan anggap sudah beres.",
        'Di "Cara melanjutkan" berikan 1 atau 2 tindakan konkret dan segera, '
        "bukan deskripsi keadaan.",
        'Tulis "(tidak ada)" pada bagian yang kosong; jangan pernah menghapus bagian.',
    ],
    "tr": [
        "Özeti yorumlama ve özetlediğini söyleme.",
        "Dosya adlarını, yolları, fonksiyon adlarını, komutları ve hata mesajlarını AYNEN koru.",
        "KULLANICININ istediği ile bir katılımcının önerisini ayır: modelin "
        "söylediğini asla kullanıcının sözü gibi yazma.",
        "Kullanıcının reddettiği hiçbir şeyi kabul edilmiş sayma: reddedildiyse "
        '"Kullanıcının bildirdiği sorunlar" bölümüne girer, "Teslim '
        'edilenler"e değil.',
        "Kullanıcı çalışmadı dediyse hâlâ bekliyor demektir: çözülmüş sayma.",
        '"Nasıl devam edilecek" bölümünde durumun açıklaması değil, 1 veya 2 somut eylem ver.',
        'Boş bölümde "(yok)" yaz; hiçbir bölümü silme.',
    ],
    "vi": [
        "Đừng bình luận về phần tóm tắt và đừng nói rằng bạn đang tóm tắt.",
        "Giữ nguyên tên tệp, đường dẫn, tên hàm, lệnh và thông báo lỗi.",
        "Phân biệt điều NGƯỜI DÙNG yêu cầu với điều một thành viên đề xuất: "
        "không bao giờ ghi lời của mô hình thành lời của người dùng.",
        "Đừng coi là đã được chấp nhận thứ mà người dùng đã bác bỏ: nếu bị "
        'bác bỏ thì đưa vào "Các vấn đề người dùng đã báo", không phải "Đã '
        'bàn giao".',
        "Nếu người dùng nói là không chạy thì vẫn còn tồn đọng: đừng coi là đã giải quyết.",
        'Trong "Cách tiếp tục" hãy đưa 1 hoặc 2 hành động cụ thể, tức thì, '
        "không phải mô tả trạng thái.",
        'Mục nào trống thì ghi "(không có)"; không được bỏ mục nào.',
    ],
    "bn": [
        "সারসংক্ষেপের ব্যাখ্যা দেবেন না এবং সারসংক্ষেপ করছেন তা উল্লেখ করবেন না।",
        "ফাইলের নাম, পথ, ফাংশনের নাম, কমান্ড ও ত্রুটির বার্তা হুবহু রাখুন।",
        "ব্যবহারকারীর চাওয়া আর প্রস্তাবকের প্রস্তাব আলাদা করুন: মডেলের কথা ব্যবহারকারীর কথা হিসেবে লিখবেন না।",
        "ব্যবহারকারী যা প্রত্যাখ্যান করেছেন তাকে গ্রহণীত বলবেন না: প্রত্যাখ্যান "
        'করা হলে সেটি "ব্যবহারকারীর জানানো সমস্যা"-তে যাবে, "যা বাৎরাহৃত '
        'হয়েছে"-তে নয়।',
        "ব্যবহারকারী বলেছেন কাজ করছে না, তাহলে তা এখনও বাকি: সমাধান হয়ে গেছে বলবেন না।",
        '"কীভাবে এগোবেন"-এ অবস্থার বর্ণনা নয়, ১ বা ২টি নির্দিষ্ট পদক্ষেপ লিখুন।',
        'খালি অংশে "(কিছু নেই)" লিখুন; কোনো অংশ বাদ দেবেন না।',
    ],
    "pa": [
        "ਸਾਰ ਦੀ ਵਿਖਿਆਂ ਨਾ ਕਰੋ ਅਤੇ ਇਹ ਨਾ ਲਿਖੋ ਕਿ ਤੁਸੀਂ ਸਾਰ ਲੈ ਰਹੇ ਹੋ।",
        "ਫਾਈਲ ਦੇ ਨਾਮ, ਪਾਥ, ਫੰਕਸ਼ਨ ਦੇ ਨਾਮ, ਕਮਾਂਡ ਅਤੇ ਗਲਤੀ ਸੁਨੇਹਾ ਬਿਲਕੁਲ ਜਿਵੇਂ ਦੇ ਰੱਖੋ।",
        "ਵਰਤੋਂਕਾਰ ਨੇ ਕੀ ਮੰਗਿਆ ਅਤੇ ਹਿੱਸਦਾਰ ਨੇ ਕੀ ਪ੍ਰਸਤਾਵ ਕੀਤਾ, ਦੋਹਾਂ ਅੱਗੇ "
        "ਕਰੋ: ਮਾਡਲ ਦੀ ਗੱਲ ਨੂੰ ਵਰਤੋਂਕਾਰ ਦੀ ਗੱਲ ਵਜੋਂ ਲਿਖੋ ਨਾ।",
        "ਵਰਤੋਂਕਾਰ ਦੁਆਰਾ ਠੁਕਰਾ ਕੀ ਕੁਝ ਨੂੰ ਸਵੀਕਾਰ ਕਰਨ ਵਜੋਂ ਨਹੀਂ ਕਹੋ: "
        'ਠੁਕਰਾ ਗਿਆ ਹੋਇਆ ਤਾਂ ਉਹ "ਵਰਤੋਂਕਾਰ ਦੁਆਰਾ ਦੱਸੇ ਸਮੱਸਿਆਵਾਂ" ਵਿੱਚ '
        'ਜਾਂਦਾ ਹੈ, "ਜੋ ਸੌਂਪਿਆ ਗਿਆ" ਵਿੱਚ ਨਹੀਂ।',
        "ਜੇ ਵਰਤੋਂਕਾਰ ਨੇ ਕਿਹਾ ਕਿ ਕੰਮ ਨਹੀਂ ਕਰਦਾ, ਤਾਂ ਉਹ ਅਜੇ ਬਾਕੀ ਹੈ: ਹੱਲ ਹੋਇਆ ਮੰਨੋ ਨਾ।",
        '"ਅੱਗੇ ਕਿਵੇਂ ਵਧੀਏ" ਵਿੱਚ ਹਾਲਤ ਦਾ ਵਰਣਨ ਨਹੀਂ, 1 ਜਾਂ 2 ਠੋਸ ਕਦਮ ਲਿਖੋ।',
        'ਖਾਲੀ ਵਿਭਾਗ ਵਿੱਚ "(ਕੁਝ ਨਹੀਂ)" ਲਿਖੋ; ਕੋਈ ਵਿਭਾਗ ਛੱਡੋ ਨਾ।',
    ],
    "ta": [
        "சுருக்கத்தை விமர்சிக்காதீர்கள், சுருக்குவதைக் குறிப்பிடாதீர்கள்.",
        "கோப்பு பெயர்கள், பாதைகள், செயல்பாடு பெயர்கள், கட்டளைகள் மற்றும் தவறு செய்திகளைச் சரியாகவே வைத்திருக்கவும்.",
        "பயனர் கேட்டதையும் பங்கேற்பாளர் முன்மொழிந்ததையும் வேறுபடுத்துங்கள்; "
        "மாதிரியின் கூற்றை பயனரின் கூற்றாக எழுதாதீர்கள்.",
        "பயனர் மறுக்கியதை ஏற்றுக்கொண்டதாகக் கூறாதீர்கள்: மறுக்கப்பட்டது "
        '"பயனர் தெரிவித்த சிக்கல்கள்" பகுதியில் செல்லும், "வழங்கப்பட்டவை" '
        "இல்லை.",
        "பயனர் அது வேலை செய்யவில்லை என்றால் அது இன்னும் நடக்கவேண்டியதே: தீர்க்கப்பட்டதாகக் கொள்ளாதீர்கள்.",
        '"எப்படி தொடர" பகுதியில் நிலையின் விளக்கம் அல்ல, 1 அல்லது 2 தெளிவான செயலைத் தருங்கள்.',
        'பொருத்தமற்ற பகுதியில் "(எதுவும் இல்லை)" என எழுதுங்கள்; எந்தப் பகுதியையும் விடுப்படாதீர்கள்.',
    ],
    "te": [
        "సారాంశానికి విమర్శించవద్దు, సారాంశం చేస్తున్నట్లు చెప్పవద్దు.",
        "ఫైల్ పేర్లు, పాథలు, ఫంక్షన్ పేర్లు, కమాండ్లు మరియు లోపం సందేశాలను సరిగ్గా ఉంచండి.",
        "వినియోగదారు ఏమి అడిగారని, భాగస్వామి ఏమి ప్రతిపాదించారని వేరుచేయండి: మోడల్ మాటను వినియోగదారి మాటగా రాయవద్దు.",
        "వినియోగదారు తీసివేసినదాన్ని అంగీకరించినట్టు చెప్పవద్దు: తీసివేసిన "
        'దానిని "వినియోగదారు తెలియజేసిన సమస్యలు"లో పెట్టండి, '
        '"అందించబడినవి"లో కాదు.',
        "వినియోగదారు పనిచేయడం లేదు అన్నట్లయితే అది ఇంకా మిగిలిందే: పరిష్కరించినట్టు భావించవద్దు.",
        '"ఎలా కొనసాగించాలి"లో అవస్థ వివరణ కాకుండా 1 లేదా 2 నిర్దిష్ట చర్య ఇవ్వండి.',
        'ఖాళీ విభాగంలో "(ఏమీ లేదు)" అని రాయండి; ఏ విభాగాన్నీ వదిలేరు.',
    ],
    "mr": [
        "सारांशावर टीका करू नका आणि सारांश करत आहे असे सांगू नका.",
        "फाइलचे नावे, मार्ग, फंक्शनचे नावे, कमांड आणि त्रुटी संदेश जसेच्या तसेच ठेवा.",
        "वापरकर्त्याने काय मागितले आणि सहभागीने काय प्रस्तावित केले यांत "
        "भेद करा: मॉडेलने जे बोले ते वापरकर्त्याचे म्हणून लिहू नका.",
        "वापरकर्त्याने नकार दिलेल्या गोष्टीला स्वीकृत मानू नका: नकार दिल्यास "
        'ती "वापरकर्त्याने कळवलेल्या समस्या" मध्ये जाते, "जे सुपुर्द '
        'केले" मध्ये नाही.',
        "वापरकर्त्याने काम करत नाही असे सांगितल्यास ते अजून बाकी आहे: हल झाले मानू नका.",
        '"पुढे कसे जायचे" मध्ये अवस्थेचे वर्णन नव्हे, 1 किंवा 2 ठोस पावलं द्या.',
        'रिकाम्या विभागात "(काहीही नाही)" लिहा; कोणताही विभाग हटवू नका.',
    ],
    "qu": [
        "Kay sumariypaq mana rikuchiniqta ama kayta rikuchiniqta willaychu.",
        "Archivo sut'in, ñan, function sut'in, kamachiy, jach'akuq willaykunata chaskchaspa.",
        "Riqsiminlla mink'a ruwaqta, hinaqta huk isk'ay chinkanchata "
        "runch'akuy: mana modelpa willayninta riksiminpa rinaspa.",
        "Riqsiminlla mana chaskchasqanta mana allichisqa ruwaqta chaskchaychu: "
        'mana chaskchasqa chayqa "Riqsiminlla willarin mana allichisqa '
        'samas"pi rinq, "Qatiqchasqa"pi mana.',
        "Riqsiminlla mana allichisqa nisqapas icha manaraq allichisqa huch'uychu.",
        '"Qayna purichinaqpa imayna"pi willaypi mana chaskchasqa 1 utaq 2 ruray ruway.',
        "Ch'usk'i kaqk'aq \"(ima mana rayku)\" nispa rillay; kaqk'ata mana huch'uychu.",
    ],
    "ay": [
        "Chayta yachaychu, manam chayta llamk'aykuchuqta willaychu.",
        "Archivo sut'in, ñan, function sut'in, kamachiy, jach'ak'uy willaykunata chaskchaspa.",
        "Runaq mink'a ruwayta, hinaqta huk isk'ay chinkanchata "
        "runch'akuy: mana modelpa willayninta runaqpa rinaspa.",
        "Runaq mana chaskchasqanta mana allichisqa ruwaqta chaskchaychu: "
        'mana chaskchasqa chayqa "Runaq willarin mana allichisqa samas"pi '
        'rinq, "Qatiqchasqa"pi mana.',
        "Runaq mana allichisqa nisqapas icha manaraq allichisqa huch'uychu.",
        '"Qayna purichinaqpa imayna"pi willaypi mana chaskchasqa 1 utaq 2 ruray ruway.',
        "Ch'usk'i kaqk'aq \"(ima mana rayku)\" nispa rillay; kaqk'ata mana huch'uychu.",
    ],
    "ur": [
        "خلاصے پر تبصرہ نہ کریں اور یہ نہ کہیں کہ آپ خلاصہ کر رہے ہیں۔",
        "فائل کے نام، راستے، فنکشن کے نام، کمانڈز اور غلطی کے پیغامات بالکل جیسے ہیں رکھیں۔",
        "صارف کی مانگ اور شریک کنندہ کا تجویز الگ کریں: ماڈل کی بات کو کبھی صارف کی بات نہ لکھیں۔",
        "صارف کی نظر مانده شدہ چیز کو قبول شدہ نہ کہیں: نظر مانده ہو تو وہ "
        "«صارف کی بتائی ہوئی مسائل» میں جائے، «جو پیش کیا گیا» میں نہیں۔",
        "اگر صارف نے کہا کہ کام نہیں کر رہا تو وہ اب بھی باقی ہے: حل شدہ نہ سمجھیں۔",
        "«آگے کیسے بڑھیں» میں حالت کی تفصیل نہیں، 1 یا 2 واضح قدم لکھیں۔",
        "خالی حصے میں «(کوئی نہیں)» لکھیں؛ کوئی حصہ ہٹائیں نہیں۔",
    ],
}

# Textos que dependen del idioma y no se pueden derivar de las secciones.
EXTRA: dict[str, str] = {
    "es": (
        "Incluye también: (1) el objetivo exacto de la tarea y lo que pidió el "
        "usuario; (2) los nombres de los ficheros entregados o adjuntados; "
        "(3) las decisiones y los requisitos técnicos; (4) lo que quedó PENDIENTE "
        "o falló (si el último mensaje dice que el código no funciona, sigue "
        "pendiente: no lo des por resuelto). Mantén el resumen corto: cabe en "
        "unos 2000 tokens."
    ),
    "en": (
        "Also: (1) the exact goal of the task and what the user asked for; "
        "(2) the names of the delivered or attached files; (3) the decisions and "
        "the technical requirements; (4) what is still PENDING or failed (if the "
        "last message says the code does not work, it is still pending: do not "
        "call it resolved). Keep the summary short: it fits in about 2000 tokens."
    ),
    "pt": (
        "Inclui também: (1) o objetivo exato da tarefa e o que o utilizador "
        "pediu; (2) os nomes dos ficheiros entregues ou anexados; (3) as "
        "decisões e os requisitos técnicos; (4) o que ficou PENDENTE ou "
        "falhou (se a última mensagem disser que o código não funciona, "
        "continua pendente: não o dês por resolvido). Mantém o resumo curto: "
        "cabe em cerca de 2000 tokens."
    ),
    "fr": (
        "Inclue aussi : (1) l'objectif exact de la tâche et ce que l'utilisateur "
        "a demandé ; (2) les noms des fichiers fournis ou joints ; (3) les "
        "décisions et les exigences techniques ; (4) ce qui reste EN COURS ou a "
        "échoué (si le dernier message dit que le code ne fonctionne pas, cela "
        "reste en cours : ne le considère pas comme réglé). Garde le résumé "
        "court : il tient en environ 2000 tokens."
    ),
    "de": (
        "Nimm außerdem auf: (1) das genaue Ziel der Aufgabe und was verlangt "
        "wurde; (2) die Namen der gelieferten oder angehängten Dateien; (3) die "
        "Entscheidungen und die technischen Anforderungen; (4) was noch OFFEN "
        "oder fehlgeschlagen ist (steht in der letzten Nachricht, dass der Code "
        "nicht funktioniert, ist es weiterhin offen: nicht als erledigt "
        "behandeln). Halte die Zusammenfassung kurz: sie passt in etwa 2000 "
        "Tokens."
    ),
    "it": (
        "Includi anche: (1) l'obiettivo esatto del compito e cosa ha chiesto "
        "l'utente; (2) i nomi dei file consegnati o allegati; (3) le decisioni "
        "e i requisiti tecnici; (4) ciò che è ancora in SOSPESO o fallito (se "
        "l'ultimo messaggio dice che il codice non funziona, è ancora in sospeso: "
        "non darlo per risolto). Tieni il riassunto breve: sta in circa 2000 "
        "token."
    ),
    "ja": (
        "併せて、次も残してください: (1) タスクの正確な目的とユーザーが求めたこと; "
        "(2) 納品または添付されたファイル名; (3) 決定事項と技術要件; (4) まだ"
        "未完了または失敗している点 (最後のメッセージでコードが動かないと"
        "書かれているなら、それは未完了です: 解決済みとしないこと)。要約は"
        "短くまとめてください (約2000トークンに収まる量)。"
    ),
    "zh": (
        "还要包含：(1) 任务的准确目标以及用户提出的要求；(2) 已交付或附件的"
        "文件名；(3) 已作出的决定和技术要求；(4) 仍然待办或失败的内容 (如果最后"
        "一条消息说代码不能运行，那仍然是待办：不要当成已解决)。总结要简短，"
        "大约 2000 个 token 即可。"
    ),
    "ko": (
        "추가로 다음을 담으세요: (1) 작업의 정확한 목표와 사용자가 요구한 "
        "것; (2) 전달되었거나 첨부된 파일 이름; (3) 결정 사항과 기술 요구 "
        "사항; (4) 아직 남았거나 실패한 것 (마지막 메시지가 코드가 동작하지 "
        "않는다고 하면 아직 남은 것입니다: 해결된 것으로 처리하지 마세요). "
        "요약은 짧게, 약 2000 토큰 분량으로 작성하세요."
    ),
    "ru": (
        "Также укажи: (1) точную цель задачи и то, что просил пользователь; "
        "(2) имена переданных или прикреплённых файлов; (3) принятые решения и "
        "технические требования; (4) что ещё НЕ ГОТОВО или сломалось (если в "
        "последнем сообщении сказано, что код не работает, это ещё не готово: "
        "не считай это решённым). Итог держи коротким: он помещается примерно в "
        "2000 токенов."
    ),
    "ar": (
        "أضف أيضًا: (1) الهدف الدقيق للمهمة وما طلبه المستخدم؛ (2) أسماء الملفات "
        "المسلَّمة أو المرفقة؛ (3) القرارات والمتطلبات التقنية؛ (4) ما يزال "
        "قيد الانتظار أو قد فشل (إذا قال آخر إن الشيفرة لا تعمل ف，仍然 ذلك "
        "قيد الانتظار: لا تعتبره محلولًا). اجعل الملخّص قصيرًا: نحو 2000 رمز."
    ),
    "hi": (
        "यह भी शामिल करें: (1) कार्य का सटीक उद्देश्य और उपयोगकर्ता ने क्या "
        "माँगा; (2) दिए गए या संलग्न फ़ाइलों के नाम; (3) निर्णय और तकनीकी "
        "आवश्यकताएँ; (4) क्या अभी लंबित या विफल है (यदि अंतिम संदेश कहता है कि "
        "कोड काम नहीं करता, तो वह अभी लंबित है: उसे हल हुआ मत समझें)। सार को "
        "संक्षिप्त रखें: यह लगभग 2000 टोकन में आ जाए।"
    ),
    "id": (
        "Sertakan juga: (1) tujuan persis dari tugas dan apa yang diminta "
        "pengguna; (2) nama berkas yang diserahkan atau dilampirkan; (3) "
        "keputusan dan persyaratan teknis; (4) apa yang masih TERTUNDA atau "
        "gagal (jika pesan terakhir mengatakan kodenya tidak berfungsi, itu "
        "masih tertunda: jangan anggap sudah beres). Jaga ringkasan tetap "
        "ringkas: cukup sekitar 2000 token."
    ),
    "tr": (
        "Ayrıca şunları ekle: (1) görevin tam amacı ve kullanıcının ne istediği; "
        "(2) teslim edilen veya eklenen dosyaların adları; (3) kararlar ve "
        "teknik gereksinimler; (4) hâlâ BEKLEMEDE olan ya da başarısız olan "
        "kısımlar (son mesajda kodun çalışmadığı söyleniyorsa hâlâ beklemededir: "
        "çözülmüş sayma). Özeti kısa tut: yaklaşık 2000 jetona sığar."
    ),
    "vi": (
        "Cũng hãy bao gồm: (1) mục tiêu chính xác của nhiệm vụ và điều người "
        "dùng yêu cầu; (2) tên các tệp đã bàn giao hoặc đính kèm; (3) các quyết "
        "định và yêu cầu kỹ thuật; (4) những gì còn TỐI CHƯA XỬ LÝ hoặc đã "
        "thất bại (nếu tin nhắn cuối nói mã không chạy thì nó vẫn còn tồn "
        "đọng: đừng coi là đã giải quyết). Giữ phần tóm tắt ngắn gọn: khoảng "
        "2000 token là đủ."
    ),
    "bn": (
        "এছাড়াও যোগ করুন: (1) কাজের সঠিক লক্ষ্য এবং ব্যবহারকারী কী চেয়েছিলেন; "
        "(2) হস্তান্তর বা সংযুক্ত ফাইলের নাম; (3) সিদ্ধান্ত ও প্রযুক্তিগত "
        "শর্তাবলি; (4) কী এখনও বাকি বা ব্যর্থ (শেষ বার্তায় কোড কাজ না করলে তা "
        "এখনও বাকি: সমাধান হয়ে গেছে বলবেন না)। সারসংক্ষেপ সংক্ষিপ্ত রাখুন: "
        "প্রায় ১২০০ টোকেনের মধ্যে ধরে।"
    ),
    "pa": (
        "ਇਹ ਵੀ ਸ਼ਾਮਲ ਕਰੋ: (1) ਕੰਮ ਦਾ ਸਹੀ ਉਦੇਸ਼ ਅਤੇ ਵਰਤੋਂਕਾਰ ਨੇ ਕੀ ਮੰਗਿਆ; "
        "(2) ਪੁਰਵਲੇ ਜਾ ਜੁੜੇ ਗਏ ਫਾਈਲਾਂ ਦੇ ਨਾਮ; (3) ਫੈਸਲੇ ਅਤੇ ਤਕਨੀਕੀ "
        "ਲੋੜਾਂ; (4) ਜੋ ਅਜੇ ਬਾਕੀ ਜਾਂ ਅਸਫਲ ਹੈ (ਜੇ ਆਖ਼ਰੀ ਸੁਨੇਹਾ ਕਹੇਂਦਾ ਹੈ ਕਿ ਕੋਡ ਕੰਮ ਨਹੀਂ "
        "ਕਰਦਾ, ਤਾਂ ਉਹ ਅਜੇ ਬਾਕੀ ਹੈ: ਪੂਰਾ ਹੋਇਆ ਮੰਨੋ ਨਾ)। ਸਾਰ ਛੋਟਾ ਰੱਖੋ: ਲਗਭਗ 2000 "
        "ਟੋਕਨ ਵਿੱਚ ਸਮਾਇਣਾ।"
    ),
    "ta": (
        "இதுவும் சேர்க்கவும்: (1) பணியின் சரியான நோக்கம் மற்றும் பயனர் என்ன "
        "கேட்டார்; (2) வழங்கப்பட்ட அல்லது இணைக்கப்பட்ட கோப்புகளின் பெயர்கள்; "
        "(3) முடிவுகள் மற்றும் தொழில்நுட்பத் தேவைகள்; (4) இன்னும் நடக்கவேண்டியது "
        "அல்லது தோல்வியடைந்தது (கடைசி செய்தி குறியீடு வேலை செய்யவில்லை என்றால் "
        "அது இன்னும் நடக்கவேண்டியது: முடிந்ததாகக் கொள்ளாதீர்கள்). சுருக்கத்தை "
        "சுருக்கமாக வைத்திருக்கவும்: சுமார் 2000 டோகன் போதுமானது."
    ),
    "te": (
        "ఇతర కూడా జోడించండి: (1) పని యొక్క ఖచ్చితమైన లక్ష్యం మరియు వినియోగదారు "
        "ఏమి అడిగారు; (2) అందించబడిన లేదా అటాచ్ చేయబడిన ఫైల్ పేర్లు; "
        "(3) నిర్ణయాలు మరియు సాంకేతిక అవసరాలు; (4) ఇంకా మిగిలినది లేదా వ failures "
        "ఏమిటైనా (చివరి సందేశంలో కోడ్ పనిచేయడం లేదని ఉంటే అది ఇంకా "
        "మిగిలిందే: పరిష్కరించినట్టు భావించవద్దు). సారాంశాన్ని సంక్షిప్తంగా "
        "ఉంచండి: సుమారు 2000 టోకెన్‌లో సరిపోతుంది."
    ),
    "mr": (
        "हेही समाविष्ट करा: (1) कामाचे अचूक उद्देश्य आणि वापरकर्त्याने काय मागितले; "
        "(2) पुरवलेल्या किंवा जोडलेल्या फाइल्सची नावे; (3) निर्णय आणि तांत्रिक "
        "आवश्यकता; (4) अजून बाकी किंवा अयशस्वी झालेले (शेवटच्या संदेशात कोड काम "
        "करत नाही असे म्हटले असल्यास ते अजून बाकी आहे: पूर्ण झाले असे मानू नका). सारांश "
        "लहान ठेवा: सुमारे 2000 टोकनांत बसतो."
    ),
    "qu": (
        "Kayta-pas qillara: (1) ruranaqpa ch'inchasqa munasqa, imayna ch'inchasqa "
        "llank'aychantaq; (2) qatiqchasqa mana churillchasqa archivo sut'in; "
        "(3) decisions y teknikura allinchasqakuna; (4) ima kamaqllataq "
        "rurarisqaraq manaraq mana allichisqaraq (chinkayqaq willaynin "
        "rimachkan manaraq llamk'achinchu chayrayku manaraq allichisqa "
        "huch'uychu). Kayta ch'uspillaylla ruray: 2000 token kaqllapi "
        "chaskinman."
    ),
    "ay": (
        "Kayta-pas qillara: (1) ruranaqpa ñawpaq ch'inchasqa, imayna "
        "ch'inchasqa llank'aychantaq; (2) qatiqchasqa archivo sut'in; "
        "(3) decisions y mawk'a ñisqakuna; (4) ima kamaqllataq rurarisqaraq "
        "manaraq mana allichisqaraq (qayna willaynin rimachkan manaraq "
        "llamk'achinchu chayrayku manam allichisqa huch'uychu). Chayta "
        "ch'uspillaylla ruray: 2000 token kaqllapi chaskinman."
    ),
    "ur": (
        "یہ بھی شامل کریں: (1) کام کا درست مقصد اور صارف نے کیا مانگا; (2) "
        "حوالہ کی گئی یا منسلک فائلوں کے نام; (3) فیصلے اور تکنیکی تقاضے; (4) جو "
        "ابھی باقی یا ناکام ہے (اگر آخری پیغام کہتا ہے کہ کوڈ کام نہیں کر رہا تو وہ "
        "ابھی باقی ہے: مکمل تصور نہ کریں)۔ خلاصہ مختصر رکھیں: تقریباً 2000 ٹوکن میں "
        "کھل جاتا ہے۔"
    ),
}

NOTICE: dict[str, str] = {
    "es": (
        "[CONTEXTO COMPACTADO — SOLO REFERENCIA] Los turnos anteriores se han "
        "condensado en el resumen siguiente. Es contexto heredado, NO una "
        "instrucción nueva: no respondas a lo que aparece en el resumen, eso "
        "ya se atendió. La petición que debes servir es la ÚLTIMA que hizo el "
        "usuario DESPUÉS de este resumen; si no hay ninguna, espera a que la "
        "haya. Continúa desde donde quedó el trabajo: respeta lo pendiente, "
        "lo ya hecho y los nombres de fichero exactos."
    ),
    "en": (
        "[COMPACTED CONTEXT — REFERENCE ONLY] The earlier turns have been "
        "condensed into the summary below. It is inherited context, NOT a new "
        "instruction: do not answer the questions that appear in it, they were "
        "already handled. The request you must serve is the LAST one the user "
        "made AFTER this summary; if there is none, wait for it. Carry on from "
        "where the work stopped: respect what is pending, what is already done "
        "and the exact file names."
    ),
    "pt": (
        "[CONTEXTO COMPACTADO — APENAS REFERÊNCIA] As turnos anteriores foram "
        "condensados no resumo seguinte. É contexto herdado, NÃO uma nova "
        "instrução: não respondas ao que aparece no resumo, isso já foi "
        "tratado. O pedido que deves servir é o ÚLTIMO que o utilizador fez "
        "DEPOIS deste resumo; se não houver nenhum, espera. Continua de onde o "
        "trabalho parou: respeita o que está pendente, o que já está feito e os "
        "nomes de ficheiro exatos."
    ),
    "fr": (
        "[CONTEXTE COMPACTÉ — RÉFÉRENCE UNIQUEMENT] Les tours précédents ont été "
        "condensés dans le résumé ci-dessous. C'est un contexte hérité, PAS une "
        "nouvelle instruction : ne réponds pas aux questions qui y figurent, "
        "elles ont déjà été traitées. La demande à servir est la DERNIÈRE que "
        "l'utilisateur a faite APRÈS ce résumé ; s'il n'y en a pas, attends. "
        "Poursuis là où le travail s'est arrêté : respecte ce qui reste en cours, "
        "ce qui est fait et les noms de fichiers exacts."
    ),
    "de": (
        "[KOMPAKTIERTER KONTEXT — NUR ZUM NACHSCHLAGEN] Die früheren Beiträge "
        "wurden in der folgenden Zusammenfassung verdichtet. Das ist "
        "übernommener Kontext, KEINE neue Anweisung: beantworte die darin "
        "stehenden Fragen nicht, sie sind bereits erledigt. Die Anfrage, die du "
        "bedienen sollst, ist die LETZTE der Nutzerin/des Nutzers NACH dieser "
        "Zusammenfassung; gibt es keine, warte darauf. Mach dort weiter, wo die "
        "Arbeit stehen blieb: beachte, was offen ist, was erledigt ist und die "
        "genauen Dateinamen."
    ),
    "it": (
        "[CONTESTO COMPATTATO — SOLO PER CONSULTAZIONE] I turni precedenti sono "
        "stati condensati nel riepilogo seguente. È contesto ereditato, NON una "
        "nuova istruzione: non rispondere alle domande che compaiono, sono già "
        "state prese in carico. La richiesta da servire è l'ULTIMA fatta "
        "dall'utente DOPO questo riepilogo; se non ce n'è, aspetta. Riprendi da "
        "dove il lavoro si era fermato: rispetta ciò che è in sospeso, ciò che è "
        "già fatto e i nomi esatti dei file."
    ),
    "ja": (
        "[圧縮された文脈 — 参照のみ] これまでのやり取りは、以下の要約にまとめ"
        "られています。これは引き継がれた文脈であり、新しい指示ではありませ"
        "ん: 要約に書かれた質問に答え直さないでください (すでに扱った内容"
        "です)。あなたが応えるべき依頼は、この要約の後にユーザーが最後に行った"
        "ものです。それが無い場合は、依頼を待ってください。作業が中断した場所から"
        "続けてください: 未完了の部分、完了済みの部分、正確なファイル名を尊重して"
        "ください。"
    ),
    "zh": (
        "[已压缩的上下文 — 仅供参考] 之前的对话已压缩为下面的总结。这是继承来的"
        "上下文，不是新的指令：不要去回答总结里出现的问题，那些都已经处理过。"
        "你应当回应的请求是用户在这份总结之后最后提出的那一个；如果没有，"
        "就等待。继续之前中断的工作：尊重待办事项、已完成的部分以及准确的文件名。"
    ),
    "ko": (
        "[압축된 맥락 — 참고용] 앞선 대화는 아래 요약으로 압축되었습니다. 이것은 "
        "이어받은 맥락이지 새 지시가 아닙니다: 요약에 나오는 질문에 다시 답하지 "
        "마세요. 이미 다뤄진 내용입니다. 당신이 처리해야 할 요청은 이 요약 "
        "이후 사용자가 마지막으로 한 요청입니다. 그것이 없으면 기다리세요. "
        "작업이 멈춘 곳에서 이어가세요: 남은 일, 이미 끝난 일, 정확한 파일 "
        "이름을 지키세요."
    ),
    "ru": (
        "[СЖАТЫЙ КОНТЕКСТ — ТОЛЬКО ДЛЯ СПРАВКИ] Предыдущие реплики сведены в "
        "итог ниже. Это унаследованный контекст, а НЕ новая инструкция: не "
        "отвечай на вопросы из него, они уже решены. Запрос, который надо "
        "выполнить, — ПОСЛЕДНИЙ запрос пользователя ПОСЛЕ этого итога; если его "
        "нет, подожди. Продолжай с того места, где работа остановилась: "
        "уважай невыполненное, выполненное и точные имена файлов."
    ),
    "ar": (
        "[سياق مضغوط — للاطلاع فقط] جُمعت الأدوار السابقة في الملخّص أدناه. هذا "
        "سياق موروث وليس تعليمة جديدة: لا تجيب عن الأسئلة الواردة فيه، فقد "
        "عولجت بالفعل. الطلب الذي عليك تنفيذه هو آخر ما طلبه المستخدم بعد هذا "
        "الملخّص؛ فإن لم يوجد، فانتظر. تابع من حيث توقف العمل: احترم ما هو "
        "قيد الانتظار وما أُنجز وأسماء الملفات الدقيقة."
    ),
    "hi": (
        "[संपीड़ित संदर्भ — केवल संदर्भ के लिए] पिछले संवाद को नीचे दिए सार में "
        "इकट्ठा किया गया है। यह विरासत में मिला संदर्भ है, नया निर्देश नहीं: सार "
        "में दिए प्रश्नों का दोबारा उत्तर न दें, वे पहले ही निपट चुके हैं। आपको "
        "जो अनुरोध पूरा करना है वह इस सार के बाद उपयोगकर्ता का अंतिम अनुरोध है; "
        "यदि वह नहीं है, तो प्रतीक्षा करें। काम जहाँ रुका था वहीं से जारी रखें: "
        "लंबित काम, पूरा हुआ काम और सटीक फ़ाइल नामों का सम्मान करें।"
    ),
    "id": (
        "[KONTEKS YANG DIPADATKAN — HANYA UNTUK REFERENSI] Putaran sebelumnya "
        "telah diringkas ke ringkasan di bawah ini. Ini konteks warisan, BUKAN "
        "instruksi baru: jangan menjawab ulang pertanyaan yang muncul di "
        " dalamnya, itu sudah ditangani. Permintaan yang harus kamu layani "
        "adalah permintaan TERAKHIR pengguna SETELAH ringkasan ini; jika tidak "
        "ada, tunggu. Lanjutkan dari tempat pekerjaan berhenti: hormati yang "
        "masih tertunda, yang sudah selesai, dan nama berkas yang tepat."
    ),
    "tr": (
        "[SIKIŞTIRILMIŞ BAĞLAM — YALNIZCA REFERANS] Önceki konuşmalar aşağıdaki "
        "özette birleştirildi. Bu devralınmış bağlamdır, yeni bir talimat "
        "değildir: özette geçen soruları tekrar yanıtlama, onlar zaten "
        "görüşüldü. Senin görevin, bu özetten SONRA kullanıcının yaptığı son "
        "istektir; yoksa bekleme. İşi kaldığın yerden sürdür: bekleyen kısımları, "
        "tamamlananları ve dosya adlarını birebir koru."
    ),
    "vi": (
        "[NGỮ CẢNH ĐÃ NÉN — CHỈ ĐỂ THAM KHẢO] Các lượt trước đã được gộp lại "
        "thành phần tóm tắt dưới đây. Đây là ngữ cảnh được thừa kế, KHÔNG phải "
        "chỉ dẫn mới: đừng trả lời lại những câu hỏi có trong đó, chúng đã được "
        "xử lý rồi. Yêu cầu mà bạn phải phục vụ là yêu cầu CUỐI CÙNG của người "
        "dùng SAU phần tóm tắt này; nếu không có thì hãy chờ. Tiếp tục từ chỗ "
        "công việc bị dừng: tôn trọng việc còn tồn đọng, việc đã xong và tên tệp "
        "chính xác."
    ),
    "bn": (
        "[সংকোচিত প্রসঙ্গ — শুধু রেফারেন্সের জন্য] আগের বাক্যগুলি নিচের সারসংক্ষেপে "
        "সংক্ষিপ্ত করা হয়েছে। এটি উত্তরাধিকারসূত্র পাওয়া প্রসঙ্গ, নতুন নির্দেশনা "
        "নয়: সারসংক্ষেপে থাকা প্রশ্নের পুনরায় উত্তর দেবেন না, সেগুলো আগেই "
        "নিষ্পত্তি হয়েছে। আপনার সেবা করতে হবে সারসংক্ষেপের পরে ব্যবহারকারীর সর্বশেষ "
        "অনুরোধটি; তা না থাকলে অপেক্ষা করুন। কাজ যেখানে থেমে গিয়েছিল সেখান থেকেই "
        "চালিয়ে যান: বাকি কাজ, সম্পন্ন কাজ এবং সঠিক ফাইলের নাম মেনে চলুন।"
    ),
    "pa": (
        "[ਸੰਕੁਚਿਤ ਸੰਦਰਭ — ਸਿਰਫ਼ ਹਵਾਲੇ ਲਈ] ਆਧੇ ਗੱਲਾਂ ਹੇਠ ਦਿੱਤੇ ਸਾਰਸੰਖ ਵਿੱਚ "
        "ਸੰਖੇਪ ਦਿੱਤੀਆਂ ਗਈਆਂ ਹਨ। ਇਹ ਵਿਰਾਸਤ ਵਿੱਚ ਮਿਲਿਆ ਸੰਦਰਭ ਹੈ, ਨਵੀਂ ਹਦਾਵਾਂ ਨਹੀਂ: "
        "ਸਾਰਸੰਖ ਵਿੱਚ ਲਿਖੇ ਸਵਾਲਾਂ ਦਾ ਦੁਬਾਰਾ ਜਵਾਬ ਨਾ ਦਿਓ, ਉਹ ਪਹਿਲਾਂ ਹੀ ਨਿਪਟ ਗਏ ਹਨ। ਆਪਨੇ ਜੋ ਬੇਨਤੀ ਪੂਰੀ "
        "ਕਰਨੀ ਹੈ ਉਹ ਇਸ ਸਾਰਸੰਖ ਤੋਂ ਬਾਅਦ ਵਰਤੋਂਕਾਰ ਦੀ ਆਖ਼ਰੀ ਬੇਨਤੀ ਹੈ; ਜੇ ਨਹੀਂ ਤਾਂ ਇੰਤਜ਼ਾਰ ਕਰੋ। "
        "ਕੰਮ ਜਿੱਥੇ ਰੁਕਿਆ ਸੀ, ਉੱਥੇ ਤੋਂ ਹੀ ਚੁਰਾ ਕਰੋ: ਬਾਕੀ ਕੰਮ, ਪੂਰਾ ਹੋਇਆ ਕੰਮ ਅਤੇ ਸਹੀ ਫਾਈਲ ਨਾਮ "
        "ਮੰਨੋ।"
    ),
    "ta": (
        "[சுருக்கப்பட்ட சூழல் — கேவலம் சுந்தாரத்திற்கு] முந்தைய சுரவாடல்கள் கீழுள்ள "
        "சுருக்கத்தில் சுருக்கப்பட்டுள்ளன. இது வாரசத்வங்க பெற்ற சூழல், புதிய "
        "கட்டளை அல்ல: சுருக்கத்தில் உள்ள கேள்விகளுக்கு மீண்டும் பதிலளிக்காதீர்கள், "
        "அவை ஏற்கனவே கையாளப்பட்டவை. நீங்கள் நிறைவேற்ற வேண்டிய கோரிக்கை இந்தச் "
        "சுருக்கத்திற்குப் பிறகு பயனர் கடைசியாகக் கொடுத்த கோரிக்கையாகும்; அது "
        "இல்லை என்றால் காத்திருங்கள். வேலை நிறுத்திய இடத்திலிருந்தே "
        "தொடருங்கள்: நடக்கவேண்டியது, முடிந்ததை, சரியான கோப்பு பெயர்களை "
        "மதிப்பிடுங்கள்."
    ),
    "te": (
        "[సంకుచిత సందర్భం — కేవలం సూచన కోసం] మునుపటి చర్చలు కింది సారాంశంలో "
        "సంకలించబడ్డాయి. ఇది వారసత్వంగా వచ్చిన సందర్భం, కొత్త సూచన కాదు: "
        "సారాంశంలోని ప్రశ్నలకు మళ్లీ సమాధానం ఇవ్వవద్దు, అవి అప్పటికే "
        "పరిష్కరించబడ్డాయి. మీరు నిర్వర్తించాల్సిన అభ్యర్థన ఈ సారాంశం తర్వాత "
        "వినియోగదారు చేసిన చివరి అభ్యర్థన; అది లేకపోతే వేచి ఉండండి. పని ఎక్కడ "
        "ఆగిందో అక్కడి నుంచే కొనసాగించండి: మిగిలిన పని, పూర్తైన పని మరియు "
        "ఖచ్చితమైన ఫైల్ పేర్లను గౌరవించండి."
    ),
    "mr": (
        "[संकुचित संदर्भ — फक्त संदर्भासाठी] आधीच्या संवादांचा खालील सारांशात "
        "संक्षिप्तीकरण करण्यात आले आहे. हा वारसा मिळालेला संदर्भ आहे, नवीन सूचना "
        "नाही: सारांशातील प्रश्नांची पुन्हा उत्तरे देवू नका, ते आधीच निवारले "
        "आहेत. तुम्ही पुरवायची विनंती ही सारांशानंतर वापरकर्त्याने केलेली शेवटची "
        "विनंती आहे; नसल्यास थांबा. काम जिथे थांबले होते तिथूनच पुढे चाला: "
        "बाकी असलेले, पूर्ण झालेले आणि अचूक फाइलची नावे पाळा."
    ),
    "qu": (
        "[CHAKRAYTA CONTEXT — LLAPANTAQ URAYLLARAYPAQ] Qayna rimaqkuna kaypi "
        "sumarisqa. Kaykaq kawsayman rinasqa contextmi, mana musuq "
        "kamachiychu: kaypi qillarisqa sutas mana kutipaychu (kaykuna llamk'arisqa "
        "ñaw). Qam ruranaqpaqmi kaykaq yachaychu: kayta sumarisqamanta "
        "rimaykunamanta kan qayna rimasqanpi munasqa, mana karqanchu chayrayku "
        "waitay. Rurana kaypi sasachisqa chaypi qallarin chayta sinrinta "
        "ruray: mana rurarisqata, rurarisqata, willaynin sut'inkunata "
        "chaskchaspa."
    ),
    "ay": (
        "[COMPRIMIDO CONTEXT — LLAPANAMANTA UYARIYPaq] Qayna rimasqakuna chaypi "
        "sumarisqa. Kaykaq kawsayman rinasqa contexto, mana musuq "
        "kamachiychu: chaypi qillarisqa sutas mana kutipaychu (kaykuna "
        "ruracrisqa ñaw). Runaqpaq ruranaqpa kaypi kaqllarisqa mink'a "
        "qhipa mink'a; mana karqanchu chayrayku suyay. Rurana sasachisqa "
        "chaypi qallarin chayta sinrinta ruray: mana rurarisqata, rurarisqata "
        "y archivo sut'in chaskchaspa."
    ),
    "ur": (
        "[کمپریس شدہ سیاق — صرف حوالہ کے لیے] پچھلے مکالمے نیچے کے خلاصے میں "
        "جمع کر دیے گئے ہیں۔ یہ میراثی سیاق ہے، نئی ہدایت نہیں: خلاصے میں "
        "درج سوالوں کا دوبارہ جواب نہ دیں، وہ پہلے ہی نمٹا دیے گئے ہیں۔ آپ کو "
        "جو درخواست پوری کرنی ہے وہ اس خلاصے کے بعد صارف کی آخری درخواست ہے؛ اگر "
        "نہ ہو تو انتظار کریں۔ کام جہاں رکا تھا وہیں سے آگے بڑھیں: باقی کام، مکمل "
        "کام اور درست فائل کے نام کا احترام کریں۔"
    ),
}

SYSTEM_NOTICE: dict[str, str] = {
    "es": (
        "IMPORTANTE: el historial de esta conversación empieza con un RESUMEN de "
        "lo que se habló antes (los mensajes originales ya no están). Ese "
        "resumen es el estado real de la conversación: continúalo como si lo "
        "hubieras escrito tú, respeta lo que se decidió y lo que quedó "
        "PENDIENTE (si el resumen dice que algo está terminado pero el código no "
        "funcionaba, corrígelo). El resumen es contexto heredado, NO una petición "
        "nueva: la petición que debes atender es la última que hizo el usuario."
    ),
    "en": (
        "IMPORTANT: the history of this conversation starts with a SUMMARY of "
        "what was said before (the original messages are gone). That summary is "
        "the real state of the conversation: carry on as if you had written it "
        "yourself, respect the decisions that were made and what is still "
        "PENDING (if the summary says something is finished but the code did not "
        "work, fix it). The summary is inherited context, NOT a new request: the "
        "request you must serve is the last one the user made."
    ),
    "pt": (
        "IMPORTANTE: o histórico desta conversa começa com um RESUMO do que foi "
        "dito antes (as mensagens originais já não existem). Esse resumo é o "
        "estado real da conversa: continua como se o tivesses escrito tu, "
        "respeita as decisões tomadas e o que está PENDENTE (se o resumo disser "
        "que algo acabou mas o código não funcionava, corrige). O resumo é "
        "contexto herdado, NÃO um novo pedido: o pedido que deves atender é o "
        "último que o utilizador fez."
    ),
    "fr": (
        "IMPORTANT : l'historique de cette conversation commence par un RÉSUMÉ de "
        "ce qui a été dit avant (les messages d'origine ont disparu). Ce résumé "
        "est l'état réel de la conversation : poursuis comme si tu l'avais écrit "
        "toi-même, respecte les décisions prises et ce qui reste EN COURS (si le "
        "résumé dit que quelque chose est terminé mais que le code ne fonctionnait "
        "pas, corrige-le). Le résumé est un contexte hérité, PAS une nouvelle "
        "demande : la demande à servir est la dernière faite par l'utilisateur."
    ),
    "de": (
        "WICHTIG: Der Verlauf dieses Gesprächs beginnt mit einer ZUSAMMENFASSUNG "
        "dessen, was vorher besprochen wurde (die ursprünglichen Nachrichten "
        "sind nicht mehr da). Diese Zusammenfassung ist der tatsächliche Stand: "
        "arbeite weiter, als hättest du sie selbst geschrieben, beachte die "
        "getroffenen Entscheidungen und was noch OFFEN ist (steht im Protokoll, "
        "dass etwas fertig sei, der Code aber nicht lief, dann korrigiere es). "
        "Die Zusammenfassung ist übernommener Kontext, KEINE neue Anfrage: die "
        "Anfrage, die du bedienen sollst, ist die letzte der Nutzerin/des Nutzers."
    ),
    "it": (
        "IMPORTANTE: la cronologia di questa conversazione inizia con un "
        "RIEPILOGO di quanto detto prima (i messaggi originali non ci sono più). "
        "Quel riepilogo è lo stato reale: continua come se l'avessi scritto tu, "
        "rispetta le decisioni prese e ciò che è ancora in SOSPESO (se il "
        "riepilogo dice che qualcosa è finito ma il codice non funzionava, "
        "correggilo). Il riepilogo è contesto ereditato, NON una nuova "
        "richiesta: la richiesta da servire è l'ultima fatta dall'utente."
    ),
    "ja": (
        "重要: この会話の履歴は、前に話した内容の要約 (元のメッセージは残り"
        "ません) から始まります。その要約が会話の実際の状態です: 自分で書いた"
        "ように続けて下去 decided ことと未完了のことに従ってください (要約に"
        "完了と書かれていても、コードが動かなかったなら直してください)。要約は"
        "引き継がれた文脈であり、新しい依頼ではありません: 応えるべき依頼は"
        "ユーザーが最後に行ったものです。"
    ),
    "zh": (
        "重要：本对话的历史以一份总结开头（原始消息已不存在）。这份总结就是"
        "对话的真实状态：像自己写的一样继续下去，遵守已经作出的决定和仍然"
        "待办的部分 (如果总结说某件事已完成但代码其实跑不通，就去修正)。总结是"
        "继承来的上下文，不是新的请求：你应当回应的是用户最后提出的那个请求。"
    ),
    "ko": (
        "중요: 이 대화의 기록은 앞서 나눈 대화의 요약으로 시작합니다 (원래 "
        "메시지는 남아 있지 않습니다). 그 요약이 대화의 실제 상태입니다. 직접 "
        "쓴 것처럼 이어가고, 내린 결정과 아직 남은 일을 지키세요 (요약에 "
        "완료라고 되어 있어도 코드가 동작하지 않았다면 고치세요). 요약은 "
        "이어받은 맥락이지 새 요청이 아닙니다: 처리해야 할 요청은 사용자가 "
        "마지막으로 한 요청입니다."
    ),
    "ru": (
        "ВАЖНО: история этого разговора начинается с ИТОГА того, что говорили "
        "раньше (исходных сообщений больше нет). Этот итог — реальное "
        "состояние разговора: продолжай так, будто написал его сам, соблюдай "
        "принятые решения и то, что ещё НЕ ГОТОВО (если в итоге сказано, что "
        "что-то закончено, но код не работал — исправь). Итог — унаследованный "
        "контекст, а НЕ новый запрос: выполнять надо последний запрос "
        "пользователя."
    ),
    "ar": (
        "مهم: يبدأ سجل هذه المحادثة بملخّص لما قيل سابقًا (لم تبق الرسائل "
        "الأصلية). ذلك الملخّص هو الحالة الحقيقية للمحادثة: تابع كما لو كنت "
        "أنت من كتبه، والتزم بالقرارات وما زال قيد الانتظار (إذا قال الملخّص "
        "إن شيئًا انتهى لكن الشيفرة لم تعمل، فصحّحه). الملخّص سياق موروث وليس "
        "طلبًا جديدًا: الطلب الذي عليك تنفيذه هو آخر ما طلبه المستخدم."
    ),
    "hi": (
        "महत्वपूर्ण: इस बातचीत का इतिहास पहले कही गई बातों के सार (मूल संदेश अब "
        "नहीं हैं) से शुरू होता है। वह सार बातचीत की वास्तविक स्थिति है: ऐसे "
        "जारी रखें जैसे आपने स्वयं लिखा हो, लिए गए निर्णयों और जो अब लंबित है "
        "उसका पालन करें (यदि सार में कुछ पूरा बताया गया है पर कोड नहीं चला, तो "
        "उसे ठीक करें)। सार विरासत में मिला संदर्भ है, नया अनुरोध नहीं: पूरा करने "
        "वाला अनुरोध उपयोगकर्ता का अंतिम अनुरोध है।"
    ),
    "id": (
        "PENTING: riwayat percakapan ini dimulai dengan RINGKASAN dari apa yang "
        "dikatakan sebelumnya (pesan aslinya sudah tidak ada). Ringkasan itu "
        "adalah keadaan sebenarnya: lanjutkan seolah-olah kamu yang menulisnya, "
        "hormati keputusan yang diambil dan apa yang masih TERTUNDA (jika "
        "ringkasan bilang sesuatu selesai padahal kodenya tidak jalan, perbaiki). "
        "Ringkasan adalah konteks warisan, BUKAN permintaan baru: permintaan "
        "yang harus kamu layani adalah permintaan terakhir pengguna."
    ),
    "tr": (
        "ÖNEMLİ: Bu sohbetin geçmişi, daha önce konuşulanların ÖZETİ ile "
        "başlar (özgün mesajlar artık yok). Bu özet sohbetin gerçek durumudur: "
        "kendin yazmış gibi devam et, alınan kararlara ve hâlâ BEKLEMEKTE olan "
        "kısımlara uy (özet bir şeyin bittiğini söylese de kod çalışmıyorsa, "
        "düzelt). Özet devralınmış bağlamdır, yeni bir istek değildir: "
        "sunulacak istek, kullanıcının yaptığı son istektir."
    ),
    "vi": (
        "QUAN TRỌNG: lịch sử cuộc trò chuyện này bắt đầu bằng một BẢN TÓM "
        "TẮT về những gì đã nói trước đó (các tin nhắn gốc không còn). Bản tóm tắt "
        "đó là trạng thái thật của cuộc trò chuyện: tiếp tục như thể chính bạn đã "
        "viết, tôn trọng các quyết định đã đưa ra và những gì còn TỒN ĐỌNG (nếu "
        "bản tóm tắt nói đã xong mà mã vẫn không chạy thì hãy sửa). Bản tóm tắt là "
        "ngữ cảnh được thừa kế, KHÔNG phải yêu cầu mới: yêu cầu cần phục vụ là "
        "yêu cầu cuối cùng của người dùng."
    ),
    "bn": (
        "গুরুত্বপূর্ণ: এই কথোপকথনের ইতিহাস আগের কথোপকথনের একটি সারসংক্ষেপ দিয়ে "
        "শুরু হয় (মূল বার্তাগুলি আর নেই)। সেই সারসংক্ষেপই কথোপকথনের প্রকৃত অবস্থা: "
        "নিজে লিখেছি বলে মনে করে এগিয়ে যান, নেওয়া সিদ্ধান্ত ও যা এখনও বাকি তা "
        "মেনে চলুন (সারসংক্ষেপে কিছু শেষ বলে থাকলেও কোড কাজ না করলে তা ঠিক করুন)। "
        "সারসংক্ষেপ একটি উত্তরাধিকারসূত্র পাওয়া প্রসঙ্গ, নতুন অনুরোধ নয়: সেবা করতে "
        "হবে ব্যবহারকারীর সর্বশেষ অনুরোধটি।"
    ),
    "pa": (
        "ਜ਼ਰੂਰੀ: ਇਸ ਗੱਲਬਾਤ ਦਾ ਇਤਿਹਾਸ ਆਧੇ ਗੱਲਬਾਤ ਦੇ ਸਾਰ ਨਾਲ ਸ਼ੁਰੂ ਹੁੰਦਾ ਹੈ (ਮੂਲ "
        "ਸੁਨੇਹੇ ਹੁਣ ਨਹੀਂ ਹਨ)। ਉਹ ਸਾਰ ਹੀ ਗੱਲਬਾਤ ਦਾ ਅਸਲੀ ਹਾਲਤ ਹੈ: ਜਿਵੇਂ ਤੁਸੀਂ ਆਪਣੇ ਹੱਥ ਲਿਖਿਆ ਹੋ, "
        "ਅਗੇ ਵਧੋ, ਲੈ ਗਏ ਫੈਸਲਿਆਂ ਅਤੇ ਜੋ ਅਜੇ ਬਾਕੀ ਹੈ ਉਸਨੂੰ ਮੰਨੋ (ਜੇ ਸਾਰ ਵਿੱਚ ਕੁਝ ਪੂਰਾ ਹੋਇਆ ਕਿਤੇ ਕਿ ਪਰ ਕੋਡ ਨਹੀਂ "
        "ਚੱਲਿਆ, ਤਾਂ ਸੁਧਾਰੋ)। ਸਾਰ ਵਿਰਾਸਤ ਵਿੱਚ ਮਿਲਿਆ ਸੰਦਰਭ ਹੈ, ਨਵੀਂ ਬੇਨਤੀ ਨਹੀਂ: ਪੂਰੀ ਕਰਨੀ "
        "ਬੇਨਤੀ ਵਰਤੋਂਕਾਰ ਦੀ ਆਖ਼ਰੀ ਬੇਨਤੀ ਹੈ।"
    ),
    "ta": (
        "முக்கியம்: இந்த உரையாடலின் வரலாறு முந்தைய பேச்சுகளின் சுருக்கத்தால் "
        "தொடங்குகிறது (அசல் செய்திகள் இல்லை). அந்த சுருக்கமே உரையாடலின் உண்மையான "
        "நிலை: நீங்களே எழுதியதைபோல் தொடருங்கள், எடுத்த முடிவுகளையும் இன்னும் "
        "நடக்கவேண்டியதையும் மதிப்பிடுங்கள் (சுருக்கத்தில் ஏதாவது முடிந்ததாக இருந்தாலும் "
        "குறியீடு வேலை செய்யவில்லை என்றால் சரிசெய்யுங்கள்). சுருக்கம் வாரசத்வங்க "
        "பெற்ற சூழல், புதிய கோரிக்கை அல்ல: நிறைவேற்ற வேண்டியது பயனரின் கடைசி "
        "கோரிக்கை."
    ),
    "te": (
        "ముఖ్యం: ఈ సంభాషణ చరిత్ర మునుపటి సంభాషణ సారాంశంతో మొదలవుతుంది (మూల "
        "సందేశాలు ఇప్పటి లేవు). ఆ సారాంశమే సంభాషణ యొక్క నిజమైన స్థితి: మీరే రాసినట్లు "
        "కొనసాగించండి, తీసుకున్న నిర్ణయాలను మరియు ఇంకా మిగిలిన వాటిని గౌరవించండి "
        "(సారాంశంలో ఏదైనా పూర్తైనట్లు ఉన్నా కోడ్ పనిచేయకపోతే దాన్ని సరిచేయండి). "
        "సారాంశం వారసత్వంగా వచ్చిన సందర్భం, కొత్త అభ్యర్థన కాదు: నిర్వర్తించాల్సినది "
        "వినియోగదారు చేసిన చివరి అభ్యర్థన."
    ),
    "mr": (
        "महत्त्वाचे: या संवादाचा इतिहास आधीच्या बोलणीच्या सारांशाने सुरू होतो "
        "(मूळ संदेश आता नाहीत). तोच सारांश संवादाची वास्तविक स्थिती आहे: तुम्हीच "
        "लिहिल्यास सुरुवात करा, घेतलेले निर्णय आणि अजून बाकी असलेले भाग पाळा (सारांशात "
        "काही पूर्ण झाल्याचे म्हटले असले तरी कोड काम करत नसेल तर दुरुस्त करा). सारांश "
        "वारसत मिळालेला संदर्भ आहे, नवीन विनंती नाही: पुरवायची विनंती वापरकर्त्याने "
        "केलेली शेवटची विनंती आहे."
    ),
    "qu": (
        "YUYAY: Kay qatipaypa yachaynin qayna rimasqakunamanta sumarisqawan "
        "qallarin. Kay sumariyapas qatipaypa kawsaymi: qam rill sipas ruray, "
        "allinasqakunata y mana rurarisqata chaskchaspa (sumariyapi ima "
        "rurarisqa nisqapas icha manaraq llamk'achinchu karqanchu chayrayku "
        "allichiy). Kay sumariyapas kawsayman rinasqa contextmi, mana musuq "
        "munaqmi: qam ruranaqpaqmi kay qayna rimasqanpi munasqa."
    ),
    "ay": (
        "YUYAY: Kay qatipaypa yachaynin qayna rimasqakunamanta sumarisqawan "
        "qallarin. Kay sumariyapas qatipaypa kawsaymi: qam rill sipas ruray, "
        "allinasqakunata y mana rurarisqata chaskchaspa (sumariyapi ima "
        "rurarisqa nisqapas icha manaraq llamk'achinchu karqanchu chayrayku "
        "allichiy). Kay sumariyapas kawsayman rinasqa contexto, mana musuq "
        "mink'a: runaqpaq ruranaqpa kaypi kaqllarisqa mink'a."
    ),
    "ur": (
        "اہم: اس گفتگو کی تاریخ پچھلی گفتگو کے خلاصے سے شروع ہوتی ہے (اصل "
        "پیغامات اب نہیں)۔ یہی خلاصہ گفتگو کا اصل حال ہے: اپنے لکھا ہو "
        "جیسے آگے بڑھیں، کیے گئے فیصلوں اور باقی کام کا خیال رکھیں (اگر خلاصے میں "
        "کچھ مکمل بتایا گیا ہے لیکن کوڈ نہیں چلا تو اسے درست کریں)۔ خلاصہ میراثی "
        "سیاق ہے، نئی درخواست نہیں: پوری کرنے والی درخواست صارف کی آخری درخواست ہے۔"
    ),
}


def main() -> int:
    faltan = []
    for fichero in sorted(LANG.glob("*.json")):
        if fichero.name == "index.json":
            continue
        codigo = fichero.stem
        if codigo not in SECCIONES:
            faltan.append(codigo)
            continue
        datos = json.loads(fichero.read_text(encoding="utf-8"))
        chat = datos.get("chat")
        if chat is None:
            print(f"AVISO: {fichero.name} no tiene la seccion 'chat'")
            continue

        secciones = "\n".join(SECCIONES[codigo])
        reglas = "\n".join(f"- {r}" for r in REGLAS[codigo])
        chat["compaction_prompt"] = f"{INTRO[codigo]}\n\n{secciones}\n\n{TITULOS[codigo]}\n{reglas}"
        chat["compaction_prompt_extra"] = EXTRA[codigo]
        chat["compaction_context_notice"] = NOTICE[codigo]
        chat["compaction_system_notice"] = SYSTEM_NOTICE[codigo]
        fichero.write_text(json.dumps(datos, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"OK {fichero.name}")
    if faltan:
        print(f"FALTAN traducciones para: {', '.join(faltan)}")
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

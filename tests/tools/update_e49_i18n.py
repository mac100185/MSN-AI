#!/usr/bin/env python3
"""
Anade las claves de la ronda E49 a los 22 idiomas:

  chat.compaction_context_notice   (el resumen es contexto heredado)
  chat.compaction_system_notice    (la sala avisa de que hay un resumen)
  chat.compaction_prompt_extra     (el resumen no se da por cerrado)
  chat.previous_versions           (versiones que el modelo reescribio)

Por que (medido el 29/11/2026 en la sala de expertos):
  - El mensaje de compactacion salia en el prompt como un turno "user"
    mas: el modelo lo leia como si el usuario lo hubiera escrito y
    respondia como si fuera lo primero ("Aqui tienes una version
    completa..."). Los participantes no "recordaban" nada y el usuario
    tuvo que readjuntar el codigo cuatro veces.
  - Ademas, el resumen decia "no quedan preguntas pendientes" cuando el
    ultimo mensaje compactado decia justo lo contrario ("tu codigo no
    funciona"). El resumen tiene que recogir lo pendiente.

Ademas, la clave chat.compaction_prompt se reescribe para que pida
explicitamente los nombres de fichero y el estado pendiente.
"""

import collections
import json
import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))

T = {
    "es": {
        "context": "Contexto heredado: lo que sigue es un RESUMEN de la conversación anterior (los mensajes concretos ya no están). Continúa desde ahí: es el estado real de la conversación, no una pregunta nueva.",
        "system": "IMPORTANTE: el historial de esta conversación empieza con un RESUMEN de lo que se habló antes (los mensajes originales ya no están). Ese resumen es el estado real de la conversación: continúalo como si lo hubieras escrito tú, respeta lo que se decidió y lo que quedó PENDIENTE (si el resumen dice que algo está terminado pero el código no funcionaba, corrígelo).",
        "extra": "Incluye también: (1) el objetivo exacto de la tarea y lo que pidió el usuario; (2) los nombres de los ficheros entregados o adjuntados; (3) las decisiones y los requisitos técnicos; (4) lo que quedó PENDIENTE o falló (si el último mensaje dice que el código no funciona, sigue pendiente: no lo des por resuelto).",
        "prompt": "Resume esta conversación de forma fiel y compacta, en {lang}. Escribe solo el resumen: no lo comentes.",
        "previous": "Versiones anteriores ({count})",
    },
    "en": {
        "context": "Inherited context: what follows is a SUMMARY of the earlier conversation (the original messages are gone). Continue from there: it is the real state of the conversation, not a new question.",
        "system": "IMPORTANT: the history of this conversation starts with a SUMMARY of what was said before (the original messages are gone). That summary is the real state of the conversation: carry on as if you had written it yourself, respect the decisions that were made and what is still PENDING (if the summary says something is finished but the code did not work, fix it).",
        "extra": "Also include: (1) the exact goal of the task and what the user asked for; (2) the names of the delivered or attached files; (3) the decisions and the technical requirements; (4) what is still PENDING or failed (if the last message says the code does not work, it is still pending: do not call it resolved).",
        "prompt": "Summarize this conversation faithfully and compactly, in {lang}. Write only the summary: do not comment on it.",
        "previous": "Previous versions ({count})",
    },
    "ar": {
        "context": "سياق موروث: ما يلي هو ملخص للمحادثة السابقة (الرسائل الأصلية لم تعد موجودة). تابع من هناك: هذا هو الوضع الحقيقي للمحادثة وليس سؤالا جديدا.",
        "system": "مهم: يبدأ سجل هذه المحادثة بملخص لما قيل سابقا (الرسائل الأصلية لم تعد موجودة). هذا الملخص هو الوضع الحقيقي للمحادثة: تابعه كأنك أنت من كتبه، واحترم القرارات المتخذة وما بقي معلقا (إذا قال الملخص أن شيئا اكتمل بينما كان الكود لا يعمل، أصلحه).",
        "extra": "أضف أيضا: (1) الهدف الدقيق للمهمة وما طلبه المستخدم؛ (2) أسماء الملفات المسلَّمة أو المرفقة؛ (3) القرارات والمتطلبات التقنية؛ (4) ما بقي معلقا أو فاشلا (إذا قال آخر رسالة أن الكود لا يعمل، فلم يزل معلقا: لاعتبره منجزا).",
        "prompt": "لخّص هذه المحادثة بإخلاص و اختصار، باللغة {lang}. اكتب الملخص فقط ولا تعلّق عليه.",
        "previous": "نسخ سابقة ({count})",
    },
    "ay": {
        "context": "Kunttexto heredado: lo que sigue ase un RESUMEN de la conversación anterior (los mensajes originales ya no están). Kontinúa chay: ase el estado real de la conversación, mana una pregunta nueva.",
        "system": "IMPORTANTE: el historial de esta conversación empieza con un RESUMEN de lo que se habló antes (los mensajes originales ya no están). Ese resumen es el estado real de la conversación: continuálo como si lo hubieras escrito tú, respetá las decisiones y lo que quedó PENDIENTE (si el resumen dice que algo está terminado pero el código no funcionaba, corrijelo).",
        "extra": "También incluye: (1) el objetivo exacto de la tarea y lo que pidió el usuario; (2) los nombres de los ficheros entregados o adjuntados; (3) las decisiones y los requisitos técnicos; (4) lo que quedó PENDIENTE o falló (si el último mensaje dice que el código no funciona, sigue pendiente: no lo des por resuelto).",
        "prompt": "Resume esta conversación de forma fiel y compacta, en {lang}. Escribe solo el resumen: no lo comentes.",
        "previous": "Versiones anteriores ({count})",
    },
    "bn": {
        "context": "উত্তরাধিকৃত প্রসঙ্গ: নিচে আগের কথোপকথনের একটি সারসংক্ষেপ (মূল বার্তাগুলো আর নেই)। সেখান থেকেই চালিয়ে যান: এটিই কথোপকথনের প্রকৃত অবস্থা, নতুন প্রশ্ন নয়।",
        "system": "গুরুত্বপূর্ণ: এই কথোপকথনের ইতিহাস আগে যা বলা হয়েছিল তার একটি সারসংক্ষেপ দিয়ে শুরু হয় (মূল বার্তাগুলো আর নেই)। সেই সারসংক্ষেপই কথোপকথনের প্রকৃত অবস্থা: নিজে লিখেছেন বলে মনে করে সেখান থেকেই এগিয়ে যান, নেওয়া সিদ্ধান্ত মেনে নিন এবং যা এখনো বাকি আছে তা মাথায় রাখুন (সারসংক্ষেপে কিছু শেষ হয়ে গেছে বলা থাকলেও কোড কাজ করছিল না, তা ঠিক করুন)।",
        "extra": "এর সঙ্গে রাখুন: (১) কাজের সঠিক লক্ষ্য এবং ব্যবহারকারী কী চেয়েছিলেন; (২) দেওয়া বা সংযুক্ত ফাইলগুলোর নাম; (৩) নেওয়া সিদ্ধান্ত ও প্রযুক্তিগত শর্ত; (৪) যা এখনো বাকি বা ব্যর্থ হয়েছে (শেষ বার্তায় বলা হয়েছে কোড কাজ করছে না, তা এখনো বাকি: সমাধান হয়ে গেছে বলবেন না)।",
        "prompt": "এই কথোপকথনটি বিশ্বস্তভাবে ও সংক্ষেপে {lang} ভাষায় সারসংক্ষেপ করুন। শুধু সারসংক্ষেপটি লিখুন, তার ব্যাখ্যা দেবেন না।",
        "previous": "পূর্ববর্তী সংস্করণ ({count})",
    },
    "de": {
        "context": "Übernommener Kontext: Das Folgende ist eine ZUSAMMENFASSUNG des früheren Gesprächs (die ursprünglichen Nachrichten sind nicht mehr da). Mach dort weiter: Das ist der tatsächliche Stand des Gesprächs, keine neue Frage.",
        "system": "WICHTIG: Der Verlauf dieses Gesprächs beginnt mit einer ZUSAMMENFASSUNG dessen, was vorher besprochen wurde (die ursprünglichen Nachrichten sind nicht mehr da). Diese Zusammenfassung ist der tatsächliche Stand: arbeite weiter, als hättest du sie selbst geschrieben, beachte die getroffenen Entscheidungen und was noch OFFEN ist (steht im Protokoll, dass etwas fertig sei, der Code aber nicht lief, dann korrigiere es).",
        "extra": "Nimm außerdem auf: (1) das genaue Ziel der Aufgabe und was der Nutzer verlangt hat; (2) die Namen der gelieferten oder angehängten Dateien; (3) die Entscheidungen und die technischen Anforderungen; (4) was noch OFFEN oder fehlgeschlagen ist (steht in der letzten Nachricht, dass der Code nicht funktioniert, ist es weiterhin offen: nicht als erledigt behandeln).",
        "prompt": "Fasse dieses Gespräch treu und kompakt auf {lang} zusammen. Schreibe nur die Zusammenfassung: kommentiere sie nicht.",
        "previous": "Frühere Versionen ({count})",
    },
    "fr": {
        "context": "Contexte hérité : ce qui suit est un RÉSUMÉ de la conversation précédente (les messages d'origine ont disparu). Continue à partir de là : c'est l'état réel de la conversation, pas une nouvelle question.",
        "system": "IMPORTANT : l'historique de cette conversation commence par un RÉSUMÉ de ce qui a été dit avant (les messages d'origine ont disparu). Ce résumé est l'état réel de la conversation : poursuis comme si tu l'avais écrit toi-même, respecte les décisions prises et ce qui reste EN COURS (si le résumé dit que quelque chose est terminé mais que le code ne fonctionnait pas, corrige-le).",
        "extra": "Inclue aussi : (1) l'objectif exact de la tâche et ce que l'utilisateur a demandé ; (2) les noms des fichiers fournis ou joints ; (3) les décisions et les exigences techniques ; (4) ce qui reste EN COURS ou a échoué (si le dernier message dit que le code ne fonctionne pas, cela reste en cours : ne le considère pas comme réglé).",
        "prompt": "Résume cette conversation de façon fidèle et compacte, en {lang}. Écris uniquement le résumé : ne le commente pas.",
        "previous": "Versions précédentes ({count})",
    },
    "hi": {
        "context": "विरासत में मिला संदर्भ: आगे दिया गया पहले की बातचीत का सारांश है (मूल संदेश अब नहीं हैं)। वहीं से आगे बढ़ें: यही बातचीत की वास्तविक स्थिति है, कोई नया सवाल नहीं।",
        "system": "महत्वपूर्ण: इस बातचीत का इतिहास पहले की गई बातों के सारांश से शुरू होता है (मूल संदेश अब नहीं हैं)। वही सारांश बातचीत की वास्तविक स्थिति है: ऐसे आगे बढ़ें जैसे आपने स्वयं लिखा हो, लिए गए निर्णयों का पालन करें और जो अभी बाकी है उसे ध्यान में रखें (यदि सारांश में कुछ पूरा बताया गया है पर कोड काम नहीं कर रहा था, तो उसे सुधारें)।",
        "extra": "इनके साथ यह भी शामिल करें: (1) काम का सटीक उद्देश्य और उपयोगकर्ता ने क्या माँगा; (2) दिए गए या संलग्न फ़ाइलों के नाम; (3) लिए गए निर्णय और तकनीकी आवश्यकताएँ; (4) जो अभी बाकी है या विफल रहा (यदि अंतिम संदेश कहता है कि कोड काम नहीं कर रहा, तो वह अभी भी बाकी है: उसे पूरा मत समझें)।",
        "prompt": "इस बातचीत का {lang} में विश्वसनीय और संक्षिप्त सारांश लिखें। केवल सारांश लिखें: उसकी टिप्पणी न करें।",
        "previous": "पुराने संस्करण ({count})",
    },
    "id": {
        "context": "Konteks warisan: yang berikut adalah RINGKASAN percakapan sebelumnya (pesan aslinya sudah tidak ada). Lanjutkan dari sana: itulah keadaan percakapan yang sebenarnya, bukan pertanyaan baru.",
        "system": "PENTING: riwayat percakapan ini dimulai dengan RINGKASAN dari yang dibicarakan sebelumnya (pesan aslinya sudah tidak ada). Ringkasan itu adalah keadaan sebenarnya: lanjutkan seolah-olah kamu yang menulisnya, hormati keputusan yang telah diambil dan apa yang masih BELUM SELESAI (kalau ringkasan bilang sesuatu sudah selesai tapi kodenya tidak jalan, perbaikilah).",
        "extra": "Sertakan juga: (1) tujuan tugas yang tepat dan apa yang diminta pengguna; (2) nama berkas yang diserahkan atau dilampirkan; (3) keputusan yang diambil dan persyaratan teknis; (4) apa yang masih BELUM SELESAI atau gagal (kalau pesan terakhir menyebut kodenya tidak berfungsi, itu masih belum selesai: jangan dianggap selesai).",
        "prompt": "Ringkas percakapan ini dengan setia dan ringkas, dalam {lang}. Tulis hanya ringkasannya: jangan mengomentari.",
        "previous": "Versi sebelumnya ({count})",
    },
    "ja": {
        "context": "引き継ぎの文脈：以下は前の会話の要約です（元のメッセージはもうありません）。そこから続けてください。これが会話の実際の状態であり、新しい質問ではありません。",
        "system": "重要：この会話の履歴は、以前何を話していたかの要約から始まります（元のメッセージはもうありません）。その要約が会話の実際の状態です。自分で書いたかのように続き、決まった決定を尊重し、まだ残っている作業を忘れないでください（要約では完成としているがコードが動いていないなら、修正してください）。",
        "extra": "あわせて次を含めてください：（1）タスクの正確な目的と用户在望んだこと、（2）納品または添付されたファイル名、（3）決定事項と技術要件、（4）まだ残った・失敗している作業（最後のメッセージが「コードが動いていない」と言っているなら、それはまだ残っています：完了扱いしないでください）。",
        "prompt": "この会話を忠実かつ簡潔に {lang} で要約してください。要約だけを書くこと：解説はしないでください。",
        "previous": "以前のバージョン（{count}件）",
    },
    "ko": {
        "context": "이어받은 맥락: 다음은 이전 대화의 요약입니다(원본 메시지는 더 이상 없습니다). 거기서 이어서 진행하세요. 이것이 대화의 실제 상태이며 새 질문이 아닙니다.",
        "system": "중요: 이 대화의 기록은 이전에 나눈 대화의 요약으로 시작됩니다(원본 메시지는 더 이상 없습니다). 그 요약이 대화의 실제 상태입니다. 직접 쓴 것처럼 이어서 진행하고, 내린 결정과 아직 남은 일을 지키세요(요약이 끝났다고 해도 코드가 동작하지 않았다면 고치세요).",
        "extra": "다음도 포함하세요: (1) 작업의 정확한 목표와 사용자가 요청한 것, (2) 전달하거나 첨부한 파일 이름, (3) 내린 결정과 기술 요구사항, (4) 아직 남았거나 실패한 것(마지막 메시지가 코드가 동작하지 않는다고 했다면 아직 남은 것입니다: 해결된 것으로 여기지 마세요).",
        "prompt": "이 대화를 충실하고 간결하게 {lang}로 요약하세요. 요약만 쓰고 설명은 덧붙이지 마세요.",
        "previous": "이전 버전 ({count})",
    },
    "mr": {
        "context": "कडून करून आलेले संदर्भ: पुढे दिलेले आहे ते आधीच्या संवादाचा सारांश आहे (मूळ संदेश आता नाहीत). तिथून पुढे जा: हेच संवादाची खरी स्थिती आहे, नवीन प्रश्न नाही.",
        "system": "महत्त्वाचे: या संवादाचा इतिहास आधी बोललेल्या गोष्टींच्या सारांशाने सुरू होतो (मूळ संदेश आता नाहीत). तोच सारांश संवादाची खरी स्थिती आहे: तुम्ही स्वतः लिहिले असे करून पुढे जा, घेतलेले निर्णय पाळा आणि बाकी राहिलेले काम लक्षात ठेवा (सारांशात काही पूर्ण झाल्याचे म्हणाले असेल, पण कोड चालत नसेल, तर ते दुरस्त करा).",
        "extra": "यासोबत हेही नोंदवा: (1) कामाचा नेमके ध्येय आणि वापरकर्त्याने काय मागितले; (2) दिलेल्या किंवा जोडलेल्या फाइल्सची नावे; (3) घेतलेले निर्णय आणि तांत्रिक आवश्यकता; (4) अद्याप बाकी किंवा अयशस्वी असलेले काम (शेवटच्या संदेशात कोड चालत नाही असे म्हणाले असेल, तर ते अद्याप बाकी आहे: पूर्ण झाल्याचे मानू नका).",
        "prompt": "हा संवाद {lang} मध्ये प्रामाणिकपणे आणि संक्षिप्तपणे सारांशित करा. फक्त सारांश लिहा: त्यावर टीका करू नका.",
        "previous": "आधीच्या आवृत्त्या ({count})",
    },
    "pa": {
        "context": "ਪਰਵਰਤੀ ਸੰਦਰਭ ਪ੍ਰਕਾਰ: ਹੇਠਾਂ ਦਿੱਤਾ ਗੱਲ ਦੀ ਗੱਲਬਾਤ ਦਾ ਸਾਰ (ਅਸਲੀ ਸੁਨੇਹੇ ਹੁਣ ਨਹੀਂ ਹਨ)। ਉੱਥੋਂ ਅੱਗੇ ਵਧੋ: ਇਹੀ ਗੱਲਬਾਤ ਦਾ ਅਸਲੀ ਹਾਲਤ ਹੈ, ਨਵਾਂ ਸਵਾਲ ਨਹੀਂ।",
        "system": "ਜ਼ਰੂਰੀ: ਇਸ ਗੱਲਬਾਤ ਦਾ ਇਤਿਹਾਸ ਪਹਿਲਾਂ ਹੋਈ ਗੱਲਬਾਤ ਦੇ ਸਾਰ ਨਾਲ ਸ਼ੁਰੂ ਹੁੰਦਾ ਹੈ (ਅਸਲੀ ਸੁਨੇਹੇ ਹੁਣ ਨਹੀਂ ਹਨ)। ਉਹੀ ਸਾਰ ਗੱਲਬਾਤ ਦਾ ਅਸਲੀ ਹਾਲਤ ਹੈ: ਜਿਵੇਂ ਤੁਸੀਂ ਆਪ ਲਿਖਿਆ ਹੋ, ਅੱਗੇ ਵਧੋ, ਲਏ ਗਏ ਫੈਸਲੇ ਨੂੰ ਮੰਨੋ ਅਤੇ ਜੋ ਅਜੇ ਬਾਕੀ ਹੈ ਉਸ ਨੂੰ ਧਿਆਨ ਵਿੱਚ ਰੱਖੋ (ਜੇ ਸਾਰ ਕਹਿੰਦਾ ਹੈ ਕਿ ਕੁਝ ਪੂਰਾ ਹੋ ਗਿਆ ਪਰ ਕੋਡ ਕੰਮ ਨਹੀਂ ਕਰਦਾ, ਤਾਂ ਉਸ ਨੂੰ ਠੀਕ ਕਰੋ)।",
        "extra": "ਇਹ ਵੀ ਸ਼ਾਮਲ ਕਰੋ: (1) ਕੰਮ ਦਾ ਸਹੀ ਉਦੇਸ਼ ਅਤੇ ਵਰਤੋਂਕਾਰ ਨੇ ਕੀ ਮੰਗਿਆ; (2) ਦਿੱਤੇ ਜਾਂ ਜੋੜੇ ਗਏ ਫਾਈਲਾਂ ਦੇ ਨਾਮ; (3) ਲਏ ਗਏ ਫੈਸਲੇ ਅਤੇ ਤਕਨੀਕੀ ਲੋੜਾਂ; (4) ਜੋ ਅਜੇ ਬਾਕੀ ਜਾਂ ਅਸਫਲ ਹੈ (ਜੇ ਆਖਰੀ ਸੁਨੇਹਾ ਕਹਿੰਦੀ ਹੈ ਕਿ ਕੋਡ ਕੰਮ ਨਹੀਂ ਕਰਦਾ, ਤਾਂ ਅਜੇ ਵੀ ਬਾਕੀ ਹੈ: ਪੂਰਾ ਹੋਇਆ ਨਾ ਮੰਨੋ)।",
        "prompt": "ਇਸ ਗੱਲਬਾਤ ਦਾ {lang} ਵਿੱਚ ਪ੍ਰਾਮਾਣਿਕ ਅਤੇ ਸੰਖੇਪ ਸਾਰ ਲਿਖੋ। ਸਿਰਫ਼ ਸਾਰ ਲਿਖੋ: ਉਸ ਦਾ ਟਿੱਪਣੀ ਨਾ ਕਰੋ।",
        "previous": "ਪਹਿਲਾਂ ਦੇ ਸੰਸਕਰਨ ({count})",
    },
    "pt": {
        "context": "Contexto herdado: o que se segue é um RESUMO da conversa anterior (as mensagens originais já não existem). Continua a partir daí: é o estado real da conversa, não uma nova pergunta.",
        "system": "IMPORTANTE: o histórico desta conversa começa com um RESUMO do que foi dito antes (as mensagens originais já não existem). Esse resumo é o estado real da conversa: continua como se o tivesses escrito tu, respeita as decisões tomadas e o que está PENDENTE (se o resumo disser que algo acabou mas o código não funcionava, corrige).",
        "extra": "Inclui também: (1) o objetivo exato da tarefa e o que o utilizador pediu; (2) os nomes dos ficheiros entregues ou anexados; (3) as decisões e os requisitos técnicos; (4) o que ficou PENDENTE ou falhou (se a última mensagem disser que o código não funciona, continua pendente: não o dês por resolvido).",
        "prompt": "Resume esta conversa de forma fiel e compacta, em {lang}. Escreve apenas o resumo: não o comentes.",
        "previous": "Versões anteriores ({count})",
    },
    "qu": {
        "context": "Kawsaynin waqaychay: chayqa kulli willakuyata qillqan (hunt'a willakuna mana kachkan chayraq). Chaymanta kuyuriy; kayllamanta pay llapan willakunam, mana musuq rikuchiychu.",
        "system": "IMPORTANTE: kaypa willakuy willayninpi mana huk willakuyamanta qillqasqa qillqan (hunt'a willakuna mana kachkan chayraq). Kayllamanta pay llapan willakunam, ima rayku willakuyta ruraykunki, chayta payllapas wilayta qam payllamanta qillqarayku.",
        "extra": "Kayta hunt'a qillqay: (1) llamk'aypa allin akllaynin, imayna willakuyta ruqakipasqa; (2) qillqarayku willay willakuykunapa sutin; (3) ruqasqa willakuyta, rimay willakuyta; (4) manaraq llapan willayta manaraq llallarin willayta (qhipa willaypi willakuyta mana k'umarin willayta willaymi, chayrayku manaraqmi llapan; mana ruraykuychu).",
        "prompt": "Kayta willakuyta imayna llapan, {lang} pi, willayta qillqay. Mayllata qillqay: mana willayta yachaychataq llapan.",
        "previous": "Ñawpaqkuna willakuykunapa ({count})",
    },
    "ru": {
        "context": "Унаследованный контекст: дальше идёт КРАТКОЕ СОДЕРЖАНИЕ прошлого разговора (исходных сообщений больше нет). Продолжай оттуда: это реальное состояние разговора, а не новый вопрос.",
        "system": "ВАЖНО: история этого разговора начинается с КРАТКОГО СОДЕРЖАНИЯ того, что обсуждалось раньше (исходных сообщений больше нет). Это краткое содержание и есть реальное состояние разговора: продолжай так, будто сам его написал, учитывай принятые решения и то, что ещё НЕ ДОДЕЛАНО (если в кратком содержании сказано, что всё готово, а код не работал — исправь это).",
        "extra": "Также укажи: (1) точную цель задачи и что просил пользователь; (2) имена переданных или прикреплённых файлов; (3) принятые решения и технические требования; (4) что осталось НЕ ДОДЕЛАННЫМ или сломанным (если последнее сообщение говорит, что код не работает, это всё ещё не сделано: не считай это решённым).",
        "prompt": "Кратко и точно перескажи этот разговор на языке {lang}. Напиши только краткое содержание, не комментируй его.",
        "previous": "Предыдущие версии ({count})",
    },
    "ta": {
        "context": "மரபுரிய சூழல்: கீழ் வருவது முந்தைய உரையாடலின் சுருக்கம் (மூலச் செய்திகள் இல்லை). அங்கிருந்து தொடர்: இதுவே உரையாடலின் உண்மையான நிலை, புதிய கேள்வி அல்ல.",
        "system": "முக்கியம்: இந்த உரையாடலின் வரலாறு முந்தைய பேச்சின் சுருக்கத்தால் தொடங்குகிறது (மூலச் செய்திகள் இல்லை). அந்தச் சுருக்கமே உண்மையான நிலை: நீயே எழுதியதுபோல் தொடர், எடுத்த முடிவுகளை மதிப்பு மற்றும் இன்னும் நிறைவேறாததை நினைவில் கொள் (சுருக்கத்தில் ஏதாவது முடிந்தது என்று இருந்தாலும், கோடு வேலை செய்யவில்லை என்றால், அதைத் திருத்து).",
        "extra": "இதையும் சேர்க்கவும்: (1) பணியின் சரியான நோக்கம், பயனாளர் என்ன கேட்டார்; (2) வழங்கப்பட்ட அல்லது இணைக்கப்பட்ட கோப்புகளின் பெயர்கள்; (3) எடுத்த முடிவுகள் மற்றும் நுட்ப ஆவசியங்கள்; (4) இன்னும் நிறைவேறாத அல்லது தோல்வியான பணி (கடைசி செய்தி கோடு வேலை செய்யவில்லை என்றால், அது இன்னும் நிறைவேறாதது: முடிந்ததாகக் கொள்கிறேன்).",
        "prompt": "இந்த உரையாடலை நம்பகமாகவும் சுருக்கமாகவும் {lang} மொழியில் சுருக்கு செய். சுருக்கத்தை மட்டும் எழுது: அதை விளக்காதே.",
        "previous": "முந்தைய பதிப்புகள் ({count})",
    },
    "te": {
        "context": "వారసత్వుగా వచ్చిన సందర్భం: కింద ఉన్నది మునుపటి సంభాషణ యొక్క సారాంశం (మూల సందేశాలు లేవు). అక్కడి నుంచే కొనసాగించు: ఇదే సంభాషణ యొక్క నిజమైన స్థితి, కొత్త ప్రశ్న కాదు.",
        "system": "ముఖ్యం: ఈ సంభాషణ చరిత్ర మునుపటి మాటల సారాంశంతో మొదలవుతుంది (మూల సందేశాలు లేవు). ఆ సారాంశమే నిజమైన స్థితి: మీరే రాసినట్లు కొనసాగించు, తీసుకున్న నిర్ణయాలను పాటించు, ఇంకా మిగిలినదాన్ని గుర్తుంచుకో (సారాంశంలో ఏదైనా పూర్తైందని ఉంటే, కోడ్ పనిచేయకపోతే, దాన్ని సరిచేయి).",
        "extra": "వీటిని కూడా చేర్చు: (1) పని యొక్క నిజమైన లక్ష్యం, వినియోగకుడు ఏమి అడిగాడు; (2) అందించబడిన లేదా అతటించబడిన ఫైళ్ల పేర్లు; (3) తీసుకున్న నిర్ణయాలు, సాంకేతిక అవసరాలు; (4) ఇంకా మిగిలినది లేదా విఫలమైనది (చివరి సందేశంలో కోడ్ పనిచేయదని ఉంటే, అది ఇంకా మిగిలినదే: పూర్తైందని భావించకుండా).",
        "prompt": "ఈ సంభాషణను నిజాయితీగా, సంక్షిప్తంగా {lang} లో సారాంశం చేయి. సారాంశాన్ని మాత్రమే రాయి: దానిపై వివరణ వద్దు.",
        "previous": "మునుపటి సంస్కరణలు ({count})",
    },
    "tr": {
        "context": "Devralınan bağlam: aşağıdaki, önceki konuşmanın ÖZETİDİR (özgün mesajlar artık yok). Oradan devam et: bu, konuşmanın gerçek durumudur; yeni bir soru değil.",
        "system": "ÖNEMLİ: bu konuşmanın geçmişi, daha önce konuşulanların bir ÖZETİYLE başlar (özgün mesajlar artık yok). O özet, konuşmanın gerçek durumudur: sanki sen yazmışsın gibi devam et, alınan kararlara uy ve HÂLÂ tamamlanmamış olanı aklında tut (özet bir şeyin bittiğini söylüyorsa ama kod çalışmıyorsa, düzelt).",
        "extra": "Ayrıca şunları da ekle: (1) işin tam amacı ve kullanıcının ne istediği; (2) teslim edilen veya eklenen dosyaların adları; (3) alınan kararlar ve teknik gereksinimler; (4) hâlâ tamamlanmamış ya da başarısız olan iş (son mesaj kodun çalışmadığını söylüyorsa, hâlâ eksiktir: çözülmüş sayma).",
        "prompt": "Bu konuşmayı sadık ve özlü biçimde {lang} dilinde özetle. Yalnızca özeti yaz: üzerine yorum yapma.",
        "previous": "Önceki sürümler ({count})",
    },
    "ur": {
        "context": "ورثے کا تساقط: نیچے دیا گیا پچھلی گفتگو کا خلاصہ ہے (اصل پیغام اب موجود نہیں)۔ وہیں سے آگے بڑھیں: یہی گفتگو کی حقیقی حالت ہے، نیا سوال نہیں۔",
        "system": "اہم: اس گفتگو کی تاریخ پہلے ہوئی باتوں کے خلاصے سے شروع ہوتی ہے (اصل پیغام اب موجود نہیں)۔ وہی خلاصہ گفتگو کی حقیقی حالت ہے: جیسے آپ نے خود لکھا ہو، آگے بڑھیں، لیے گئے فیصلوں کا احترام کریں اور جو ابھی باقی ہے اسے یاد رکھیں (خلاصے میں کوئی چیز مکمل کہی گئی ہو مگر کوڈ کام نہ کر رہا ہو تو اسے درست کریں)۔",
        "extra": "یہ بھی شامل کریں: (1) کام کا اصل مقصد اور صارف نے کیا مانگا؛ (2) فراہم کردہ یا منسلک فائلوں کے نام؛ (3) لیے گئے فیصلے اور تکنیکی تقاضے؛ (4) جو ابھی باقی ہے یا ناکام رہا (آخری پیغام میں کوڈ کام نہیں کر رہا کہا گیا تو وہ ابھی باقی ہے: مکمل شدہ نہ سمجھیں)۔",
        "prompt": "اس گفتگو کا {lang} میں وفادار اور مختصر خلاصہ لکھیں۔ صرف خلاصہ لکھیں: اس پر تبصرہ نہ کریں۔",
        "previous": "پچھلے ورژن ({count})",
    },
    "vi": {
        "context": "Ngữ cảnh được thừa kế: phía dưới là BẢN TÓM TẮT của cuộc trò chuyện trước đó (các tin nhắn gốc đã không còn). Hãy tiếp tục từ đó: đó là trạng thái thực sự của cuộc trò chuyện, không phải một câu hỏi mới.",
        "system": "QUAN TRỌNG: lịch sử của cuộc trò chuyện này bắt đầu bằng BẢN TÓM TẮT của những gì đã nói trước đó (các tin nhắn gốc đã không còn). Bản tóm tắt đó chính là trạng thái thực sự: hãy tiếp tục như thể bạn đã tự viết nó, tôn trọng các quyết định đã đưa ra và việc còn DỞ DANG (nếu bản tóm tắt nói đã xong mà mã không chạy, hãy sửa lại).",
        "extra": "Cũng hãy nêu: (1) mục tiêu chính xác của công việc và điều người dùng đã yêu cầu; (2) tên các tệp đã giao hoặc đính kèm; (3) các quyết định đã đưa ra và yêu cầu kỹ thuật; (4) những gì còn DỞ DANG hoặc đã hỏng (nếu tin nhắn cuối nói mã không chạy, nó vẫn còn dở dang: đừng coi là đã xong).",
        "prompt": "Tóm tắt trung thực và súc tích cuộc trò chuyện này bằng {lang}. Chỉ viết phần tóm tắt, đừng bình luận.",
        "previous": "Các phiên bản trước ({count})",
    },
    "zh": {
        "context": "继承的上下文：以下是之前对话的摘要（原始消息已不在）。请从那里继续：这就是对话的真实状态，不是新的提问。",
        "system": "重要：本对话的历史以之前所谈内容的摘要开始（原始消息已不在）。该摘要就是对话的真实状态：请像你自己写的一样继续，遵守已作出的决定，并记住仍未完成的部分（若摘要说某事已完成但代码并不工作，请修正它）。",
        "extra": "同时请写明：(1) 任务的确切目标以及用户的要求；(2) 已交付或已附加的文件名；(3) 已作出的决定和技术要求；(4) 仍未完成或失败的部分（若最后一条消息说代码无法运行，那仍未完成：不要视为已解决）。",
        "prompt": "请用{lang}忠实地、简洁地总结这段对话。只写摘要，不要评注。",
        "previous": "之前的版本（{count} 个）",
    },
}

# Donde va cada clave.
UBICACION = {
    "context": ("chat", "compaction_context_notice"),
    "system": ("chat", "compaction_system_notice"),
    "extra": ("chat", "compaction_prompt_extra"),
    "prompt": ("chat", "compaction_prompt"),
    "previous": ("chat", "previous_versions"),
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
        "Claves anadidas: chat.compaction_context_notice, "
        "chat.compaction_system_notice, chat.compaction_prompt_extra; "
        "chat.compaction_prompt reescrita"
    )


if __name__ == "__main__":
    main()

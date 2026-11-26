#!/usr/bin/env python3
"""
Anade y actualiza las claves de la ronda E36 en los 22 idiomas.

Nuevas (dentro de la seccion "chat"):
  continue_instruction            (la instruccion explicita de continuacion)
  continue_instruction_open_fence  (el bloque de codigo quedo abierto)

Actualizada:
  continue_prompt  (ademas de "no repetir", dice que mantenga la numeracion
   y que siga dentro del bloque de codigo si estaba dentro)

Las claves se escriben DENTRO del objeto "chat": la funcion t() de la app
resuelve "chat.continue_instruction" como translations["chat"]["continue_instruction"].
"""
import json
import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))

T = {
"es": {
 "continue_instruction": "IMPORTANTE: en este turno NO estás respondiendo a una pregunta nueva. Tu respuesta anterior se cortó porque se acabó el espacio. Lo que hay a continuación es el FINAL (solo el final) de tu respuesta anterior; el principio no se muestra aquí. Debes CONTINUAR ese texto exactamente donde termina: no respondas de nuevo, no repitas nada, no rehagas títulos ni números anteriores, mantén la numeración que estabas usando y no cambies el formato. Si estabas dentro de un bloque de código, sigue dentro de él y no lo cierres hasta terminarlo. Escribe SOLO la parte que falta.",
 "continue_instruction_open_fence": "El bloque de código que tenías abierto sigue abierto: sigue escribiendo su contenido y ciérralo con ``` solo cuando lo termines.",
 "continue_prompt": "Continúa tu respuesta anterior exactamente donde se cortó, sin repetir lo ya escrito, manteniendo la numeración y el formato (y, si estabas dentro de un bloque de código, sigue dentro de él).",
},
"en": {
 "continue_instruction": "IMPORTANT: in this turn you are NOT answering a new question. Your previous answer was cut off because it ran out of space. What follows is the END (only the end) of your previous answer; the beginning is not shown here. You must CONTINUE that text exactly where it stops: do not answer again, do not repeat anything, do not redo earlier headings or numbers, keep the numbering you were using and do not change the format. If you were inside a code block, stay inside it and do not close it until you finish it. Write ONLY the missing part.",
 "continue_instruction_open_fence": "The code block you had open is still open: keep writing its content and close it with ``` only when you finish it.",
 "continue_prompt": "Continue your previous answer exactly where it was cut off, without repeating what you already wrote, keeping the numbering and the format (and, if you were inside a code block, stay inside it).",
},
"ar": {
 "continue_instruction": "مهم: في هذا الدور أنت لا تجيب عن سؤال جديد. انقطع ردك السابق لأن المساحة نفدت. ما يلي هو النهاية (النهاية فقط) لردك السابق؛ بدايته غير معروضة هنا. عليك أن تُكمل ذلك النص بالضبط من حيث توقف: لا تجب من جديد، ولا تكرر شيئًا، ولا تُعيد العناوين أو الأرقام السابقة، وحافظ على الترقيم الذي كنت تستخدمه ولا تغيّر التنسيق. إذا كنت داخل كتلة كود، فابقَ داخلها ولا تغلقها حتى تنتهي منها. اكتب الجزء الناقص فقط.",
 "continue_instruction_open_fence": "كتلة الكود التي كان مفتوحًا ما زالت مفتوحة: تابع كتابة محتواها وأغلقها بـ ``` فقط عندما تنتهي منها.",
 "continue_prompt": "أكمل إجابتك السابقة من النقطة التي توقفت عندها بالضبط، دون إعادة ما كتبته، مع الحفاظ على الترقيم والتنسيق (وإذا كنت داخل كتلة كود، فابقَ داخلها).",
},
"ay": {
 "continue_instruction": "YUYATA: kay uta turnopi mana kachamañ qichayta atiñchu. Qayna kachamañyki mana k'itiñakuy uta qicharxkapunu. Chaymanta qhipa iskayllapi (iskayllamanta) qayna kachamañki qhaqsimu; qayllara mana churarquktu. Chayta chimpaykullaspa chimpaylla: mana kutichaymanta kachamañachu, mana mayta ruraykipas, mana ñawpaq qillqaqk'ayk'uman mana ruraykipas, qayna kachamañkima uyariwchasqan tachuri qicharquy, rikuch'ayk'ama mana tikraykipas. Kodigo wark'ana ukha llama ruraykapti, chayllapi ukha ruraykullaychu, usqanchaymanta mana wiñaykullaspa. Mayllapa qillqanllapa qillqanki.",
 "continue_instruction_open_fence": "Kodigo wark'ana wich'qataq wich'qa qayllu: chayllapi qillqanki, usqanchaymanta ``` wichq'aytaq ruraykullaychu.",
 "continue_prompt": "Chaymanta qichaykipas, may chaymanta qichaykita qichayta, mana chaymanta ruraykipas, tachuri qicharquy rikuch'aykama ruraykipas (kodigo wark'ana ukha ruraykapti, chayllapi ruraykullaychu).",
},
"bn": {
 "continue_instruction": "গুরুত্বপূর্ণ: এই টার্নে আপনি নতুন প্রশ্নের উত্তর দিচ্ছেন না। আপনার আগের উত্তর জায়গা শেষ হওয়ায় অসম্পূর্ণ হয়েছিল। নিচে যা দেওয়া আছে তা আপনার আগের উত্তরের শেষ (শুধু শেষ অংশ); তার শুরু এখানে দেখানো হয়নি। আপনাকে সেই লেখা ঠিক যেখানে থেমে গেছে সেখান থেকেই চালিয়ে যেতে হবে: নতুন করে উত্তর দেবেন না, কিছুই পুনরায় লিখবেন না, আগের শিরোনাম বা নম্বর নতুন করে করবেন না, আগে ব্যবহৃত নম্বরিং ঠিক রাখবেন এবং বিন্যাস বদলাবেন না। আপনি যদি একটি কোড ব্লকের ভেতরে থাকেন, সেই ব্লকের ভেতরেই থাকুন এবং শেষ না হওয়া পর্যন্ত সেটি বন্ধ করবেন না। শুধু অনুপস্থিত অংশটি লিখুন।",
 "continue_instruction_open_fence": "যে কোড ব্লকটি খোলা ছিল তা এখনও খোলা: তার বিষয়বস্তু লেখা চালিয়ে যান এবং শেষ না হওয়া পর্যন্ত ``` দিয়ে সেটি বন্ধ করবেন না।",
 "continue_prompt": "আগের উত্তর যেখানে থেমে গিয়েছিল ঠিক সেখান থেকেই চালিয়ে যান, আগে যা লিখেছেন তা পুনরায় লিখবেন না, নম্বরিং ও বিন্যাস ঠিক রেখে (আর আপনি যদি কোড ব্লকের ভেতরে থাকেন তাহলে সেই ব্লকের ভেতরেই থাকুন)।",
},
"de": {
 "continue_instruction": "WICHTIG: In diesem Zug beantwortest du KEINE neue Frage. Deine vorherige Antwort wurde abgeschnitten, weil der Platz ausging. Was folgt, ist das ENDE (nur das Ende) deiner vorherigen Antwort; ihr Anfang wird hier nicht gezeigt. Du musst diesen Text genau dort fortsetzen, wo er endet: Antworte nicht erneut, wiederhole nichts, wiederhole keine früheren Überschriften oder Nummern, behalte die Nummerierung bei und ändere das Format nicht. Wenn du in einem Codeblock warst, bleibe darin und schließe ihn erst, wenn du ihn fertig hast. Schreibe NUR den fehlenden Teil.",
 "continue_instruction_open_fence": "Der Codeblock, den du offen hattest, ist noch offen: Schreibe seinen Inhalt weiter und schließe ihn erst mit ```, wenn du fertig bist.",
 "continue_prompt": "Setze deine vorherige Antwort genau dort fort, wo sie abgeschnitten wurde, ohne das bereits Geschriebene zu wiederholen, und behalte Nummerierung und Format bei (und, wenn du in einem Codeblock warst, bleibe darin).",
},
"fr": {
 "continue_instruction": "IMPORTANT : dans ce tour, tu ne réponds PAS à une nouvelle question. Ta réponse précédente a été coupée faute de place. Ce qui suit est la FIN (uniquement la fin) de ta réponse précédente ; son début n'est pas affiché ici. Tu dois CONTINUER ce texte exactement là où il s'arrête : ne réponds pas à nouveau, ne répète rien, ne refais pas les titres ni les numéros précédents, garde la numérotation que tu utilisais et ne change pas la mise en forme. Si tu étais dans un bloc de code, reste-y et ne le ferme pas avant de l'avoir terminé. N'écris QUE la partie manquante.",
 "continue_instruction_open_fence": "Le bloc de code que tu avais ouvert est toujours ouvert : continue d'écrire son contenu et ne le ferme avec ``` que lorsque tu l'as terminé.",
 "continue_prompt": "Continue ta réponse précédente exactement là où elle a été coupée, sans répéter ce que tu as déjà écrit, en conservant la numérotation et la mise en forme (et, si tu étais dans un bloc de code, reste-y).",
},
"hi": {
 "continue_instruction": "महत्वपूर्ण: इस टर्न में आप नए प्रश्न का उत्तर नहीं दे रहे हैं। आपका पिछला उत्तर जगह समाप्त होने के कारण कट गया था। नीचे जो दिया गया है वह आपके पिछले उत्तर का अंत (केवल अंत) है; उसका आरंभ यहाँ नहीं दिखाया गया है। आपको उसी लेख को ठीक वहीं से जारी रखना है जहाँ वह रुका: दोबारा उत्तर मत दें, कुछ भी दोहराएँ नहीं, पहले के शीर्षकों या क्रमांकों को दोबारा मत बनाएँ, जो क्रमांकिंग आप इस्तेमाल कर रहे थे उसे बनाए रखें और प्रारूप न बदलें। यदि आप किसी कोड ब्लॉक के अंदर थे, तो उसी ब्लॉक में रहें और उसे पूरा करने से पहले बंद न करें। केवल जो हिस्सा कम है वही लिखें।",
 "continue_instruction_open_fence": "आपने जिस कोड ब्लॉक को खोला था वह अभी भी खुला है: उसी का सामग्री लिखना जारी रखें और पूरा होने पर ही ``` से बंद करें।",
 "continue_prompt": "अपने पिछले उत्तर को ठीक वहीं से जारी रखें जहाँ वह कटा था, जो लिख चुके हैं उसे दोहराएँ बिना, क्रमांकिंग और प्रारूप बनाए रखें (और यदि आप कोड ब्लॉक के अंदर थे तो उसी में रहें)।",
},
"id": {
 "continue_instruction": "PENTING: pada giliran ini kamu TIDAK menjawab pertanyaan baru. Jawaban sebelumnya terpotong karena kehabisan tempat. Yang ditampilkan di bawah ini adalah AKHIR (hanya akhir) dari jawaban sebelumnya; awalannya tidak ditampilkan di sini. Kamu harus MELANJUTKAN teks itu tepat dari tempat berhenti: jangan menjawab lagi, jangan mengulang apa pun, jangan membuat ulang judul atau nomor sebelumnya, pertahankan penomoran yang sedang kamu pakai dan jangan mengubah formatnya. Jika kamu berada di dalam blok kode, tetaplah di dalam blok itu dan jangan menutupnya sampai selesai. Tulis HANYA bagian yang kurang.",
 "continue_instruction_open_fence": "Blok kode yang masih kamu buka masih terbuka: teruskan menulis isinya dan tutup dengan ``` baru setelah selesai.",
 "continue_prompt": "Lanjutkan jawaban sebelumnya tepat dari tempat terpotong, tanpa mengulang apa yang sudah ditulis, dengan mempertahankan penomoran dan formatnya (dan, jika kamu berada di dalam blok kode, tetaplah di sana).",
},
"ja": {
 "continue_instruction": "重要: このターンでは新しい質問に答えないでください。前回の回答は空間が足りず途中で切れています。以下に示されるのは前回の回答の末尾（末尾のみ）です。先頭部分はここには表示されていません。その文章が途切れている場所から厳密に続けてください。新たな回答をし直すこと、何かを繰り返すこと、以前の見出しや番号を作り直すこと、系列产品番号の採番を保つこと、書式を変えることは禁止です。コードブロックの中にいた場合はそのままブロックの中に残り、書き終えるまでブロックを閉じないでください。欠けている部分だけを書いてください。",
 "continue_instruction_open_fence": "開いていたコードブロックはそのまま開いています。その内容を書き続けて、書き終えてから ``` で閉じてください。",
 "continue_prompt": "前の回答が切れた場所からちょうど続けて、すでに書いた内容を繰り返さずに、採番と書式を保って続きを書いてください（コードブロックの中にいた場合はそのままブロックの中に続けてください）。",
},
"ko": {
 "continue_instruction": "중요: 이번 턴에서는 새로운 질문에 답하는 것이 아닙니다. 이전 답변이 공간 부족으로 잘렸습니다. 아래에 있는 내용은 이전 답변의 끝부분(끝부분만)이며, 앞부분은 여기 표시되지 않습니다. 그 글자가 끊긴 지점에서 정확히 이어서 쓰세요. 다시 답하지 말고, 무엇도 반복하지 말고, 이전 제목이나 번호를 다시 만들지 말고, 쓰고 있던 번호 매기기를 유지하고 형식을 바꾸지 마세요. 코드 블록 안에 있었다면 그대로 블록 안에 머물러요, 다 쓰기 전까지 블록을 닫지 마세요. 빠진 부분만 쓰세요.",
 "continue_instruction_open_fence": "열어 둔 코드 블록은 그대로 열려 있습니다. 그 내용을 계속 쓰고, 다 쓴 뒤에 ``` 로 닫으세요.",
 "continue_prompt": "이전 답변이 잘린 지점부터 정확히 이어서, 이미 쓴 내용을 반복하지 않고 번호 매기기와 형식을 유지해 이어 쓰세요(코드 블록 안에 있었다면 그 블록 안에서 계속하세요).",
},
"mr": {
 "continue_instruction": "महत्त्वाचे: या टर्नमध्ये तुम्ही नवीन प्रश्नाला उत्तर देत नाही. तुमचे मागील उत्तर जागा संपण्यामुळे तुटले होते. खालील जे दिले आहे ते तुमच्या मागील उत्तराचा शेवटचा भाग (फक्त शेवट) आहे; त्याची सुरुवात येथे दाखवलेली नाही. तुम्ही तेच लेख जिथे थांबले आहे तिथून नेमके पुढे चालवायचे आहे: पुन्हा उत्तर देऊ नका, काहीही पुन्हा करू नका, आधीचे शीर्षक किंवा क्रमांक पुन्हा तयार करू नका, वापरत असलेली क्रमांक पद्धत ठेवा आणि रूपरूप बदलू नका. तुम्ही कोड ब्लॉकमध्ये होता, तर त्याच ब्लॉकमध्येच रहा आणि तो पूर्ण न होपर्यंत बंद करू नका. फक्त उणीव असलेला भाग लिहा.",
 "continue_instruction_open_fence": "तुम्ही उघडे ठेवलेला कोड ब्लॉक अजून उघडाच आहे: त्याचा मजकूर लिहिणे चालू ठेवा आणि पूर्ण झाल्यावरच ``` ने बंद करा.",
 "continue_prompt": "तुमचे मागील उत्तर जिथे तुटले होते तिथून नेमके पुढे चालवा, आधी लिहिलेले न पुन्हा करता, क्रमांक पद्धत आणि रूपरूप जपून (आणि तुम्ही कोड ब्लॉकमध्ये होता, तर त्याच ब्लॉकमध्येच रहा).",
},
"pa": {
 "continue_instruction": "ਜ਼ਰੂਰੀ: ਇਸ ਟਰਨ ਵਿੱਚ ਤੁਸੀਂ ਨਵਾਂ ਸਵਾਲ ਦਾ ਜਵਾਬ ਨਹੀਂ ਦੇ ਰਹੇ। ਤੁਹਾਡੇ ਪਿਛਲੇ ਜਵਾਬ ਦੀ ਜਗ੍ਹਾ ਖ਼ਤਮ ਹੋਣ ਕਰਕੇ ਕੱਟ ਗਿਆ ਸੀ। ਹੇਠਾਂ ਜੋ ਦਿੱਤਾ ਗਿਆ ਹੈ ਉਹ ਤੁਹਾਡੇ ਪਿਛਲੇ ਜਵਾਬ ਦਾ ਅੰਤ (ਸਿਰਫ਼ ਅੰਤ) ਹੈ; ਉਸਦਾ ਸ਼ੁਰੂ ਇੱਥੇ ਨਹੀਂ ਦਿਖਾਇਆ ਗਿਆ। ਤੁਹਾਨੂੰ ਉਸੇ ਲਿਖਤ ਨੂੰ ਜਿੱਥੇ ਰੁਕਿਆ ਸੀ ਉੱਥੇ ਹੀ ਠੀਕ ਅੱਗੇ ਚਲਾਉਣਾ ਹੈ: ਦੁਬਾਰਾ ਜਵਾਬ ਨਾ ਦਿਓ, ਕੁਝ ਵੀ ਦੁਹਰਾ ਨਾ ਲਿਖੋ, ਪਿਛਲੇ ਸਿਰਲੇਖ ਜਾਂ ਨੰਬਰ ਦੁਹਰਾ ਨਾ ਬਣਾਓ, ਆਪਣੀ ਵਰਤੀ ਨੰਬਰਿੰਗ ਬਣਾ ਰੱਖੋ ਅਤੇ ਰੂਪ ਨਾ ਬਦਲੋ। ਜੇ ਤੁਸੀਂ ਕੋਡ ਬਲਾਕ ਦੇ ਅੰਦਰ ਸੀ, ਤਾਂ ਉਸੇ ਬਲਾਕ ਵਿੱਚ ਹੀ ਰਹੋ ਅਤੇ ਉਹ ਪੂਰਾ ਨਾ ਹੋਣ ਤੱਕ ਬੰਦ ਨਾ ਕਰੋ। ਸਿਰਫ਼ ਗੁਮਾਂਦਾ ਹਿੱਸਾ ਲਿਖੋ।",
 "continue_instruction_open_fence": "ਜਿਸ ਕੋਡ ਬਲਾਕ ਨੂੰ ਤੁਸੀਂ ਖੁੱਲ੍ਹਾ ਰੱਖਿਆ ਸੀ ਉਹ ਅਜੇ ਵੀ ਖੁੱਲ੍ਹਾ ਹੈ: ਉਸਦਾ ਸਮੱਗਰੀ ਲਿਖਦਾ ਰਹੋ ਅਤੇ ਪੂਰਾ ਹੋਣ ਤੱਬ ਹੀ ``` ਨਾਲ ਬੰਦ ਕਰੋ।",
 "continue_prompt": "ਆਪਣੇ ਪਿਛਲੇ ਜਵਾਬ ਨੂੰ ਜਿੱਥੇ ਕੱਟਿਆ ਸੀ ਉੱਥੇ ਹੀ ਠੀਕ ਅੱਗੇ ਚਲਾਓ, ਜੋ ਲਿਖ ਚੁੱਕੇ ਹੋ ਉਹ ਦੁਹਰਾ ਨਾ ਲਿਖੋ, ਨੰਬਰਿੰਗ ਅਤੇ ਰੂਪ ਬਣਾ ਰੱਖ ਕੇ (ਅਤੇ ਜੇ ਤੁਸੀਂ ਕੋਡ ਬਲਾਕ ਵਿੱਚ ਸੀ, ਤਾਂ ਉਸੇ ਬਲਾਕ ਵਿੱਚੋ ਹੀ ਚੱਲੋ)।",
},
"pt": {
 "continue_instruction": "IMPORTANTE: neste turno NÃO estás a responder a uma pergunta nova. A tua resposta anterior foi cortada por falta de espaço. O que se segue é o FIM (apenas o fim) da tua resposta anterior; o início não é mostrado aqui. Deves CONTINUAR esse texto exatamente onde parou: não respondas de novo, não repitas nada, não refaças títulos nem números anteriores, mantém a numeração que estavas a usar e não alteres o formato. Se estavas dentro de um bloco de código, continua dentro dele e não o feches até o terminares. Escreve APENAS a parte em falta.",
 "continue_instruction_open_fence": "O bloco de código que tinhas aberto continua aberto: continua a escrever o seu conteúdo e fecha-o com ``` só quando o terminares.",
 "continue_prompt": "Continua a tua resposta anterior exatamente onde foi cortada, sem repetir o que já escreveste, mantendo a numeração e o formato (e, se estavas dentro de um bloco de código, continua dentro dele).",
},
"qu": {
 "continue_instruction": "ALLINAKUSHA: kaypi kanchas manarañ kichayta atiñchu. Chayqa kanchaykikin llapan t'isqapas mana kanchakuqmi. Chaypaqta rikurichkan kaqta chaypaq ñawpaq manarañ rikuchisqachu. Chayta kaypi rikurichkanpi sach'a manarañ purichina, kayta qam qichayta atiñchu, imapas manarañ ruraykipaschu, ñawpaq qillqaqk'ayk'uta manarañ ruraykipaschu, qillqasqa yupaykinta chinkasqata ruraykaspaschu, chayllamapas manarañ tikraykipaschu. Kodigo wark'ana ukha ruraykapti, chayllapi ukha ruraykullaychu, usqanchaymanta mana wiñaykullaspa. Pisiylla qillqanllapa qillqanki.",
 "continue_instruction_open_fence": "Kodigo wark'ana qhatunki chayllara wich'qa qayllu: chayllapi qillqanki, usqanchaymanta ``` wichq'aytaq ruraykullaychu.",
 "continue_prompt": "Chaymanta qichaykipas, may chaymanta qichaykita qichayta, mana chaymanta ruraykipas, yupaykinta chinkasqata ruraykipas (kodigo wark'ana ukha ruraykapti, chayllapi ruraykullaychu).",
},
"ru": {
 "continue_instruction": "ВАЖНО: в этом ходе ты НЕ отвечаешь на новый вопрос. Твой предыдущий ответ был обрезан из-за нехватки места. Ниже приведён КОНЕЦ (только конец) твоего предыдущего ответа; его начало здесь не показано. Ты должен ПРОДОЛЖИТЬ этот текст ровно там, где он остановился: не отвечай заново, ничего не повторяй, не переделывай прежние заголовки и номера, сохраняй ту нумерацию, которую использовал, и не меняй форматирование. Если ты был внутри блока кода, оставайся внутри него и не закрывай его, пока не закончишь. Пиши ТОЛЬКО недостающую часть.",
 "continue_instruction_open_fence": "Блок кода, который ты оставил открытым, всё ещё открыт: продолжай писать его содержимое и закрывай его через ``` только когда закончишь.",
 "continue_prompt": "Продолжи свой предыдущий ответ ровно там, где он был обрезан, не повторяя уже написанное, сохраняя нумерацию и форматирование (и, если ты был внутри блока кода, оставайся внутри него).",
},
"ta": {
 "continue_instruction": "முக்கியம்: இந்தச் சுற்றில் நீ புதிய கேள்விக்கு பதிலளிப்பதில்லை. உன் முந்தைய பதில் இடம் தீர்ந்ததால் விடுபட்டுவிட்டது. கீழே கொடுக்கப்பட்டுள்ளது உன் முந்தைய பதிலின் முடிவு (முடிவு மட்டும்); அதன் தொடக்கம் இங்கு காட்டப்படவில்லை. அது நிற்கும் இடத்திலிருந்து சரியாகத் தொடர வேண்டும்: மீண்டும் பதிலளிக்காது, எதையும் மீண்டும் எழுதாது, முந்தைய தலைப்பெயர்களையோ எண்களையோ மீண்டும் உருவாக்காது, நீ பயன்படுத்திய எண்ணாக்கத்தைத் தக்கவைத்துக்கொள், வடிவத்தை மாற்றாது. நீ குறியீட்டு தொகுதியின் உள்ளிருந்தால், அதே தொகுதியிலேயே இரு, அதை முடித்தவரை மூடாது. காணாத பகுதியை மட்டும் எழுது.",
 "continue_instruction_open_fence": "நீ திறந்துவைத்த குறியீட்டுத் தொகுதி இன்னும் திறந்தே உள்ளது: அதன் உள்ளடக்கத்தை எழுதுவதைத் தொடர், முடிந்ததும் ``` மூலம் மட்டுமே மூடு.",
 "continue_prompt": "உன் முந்தைய பதில் விடுபட்ட இடத்திலிருந்து சரியாகத் தொடர்; நீ ஏற்கனவே எழுதியதை மீண்டும் எழுதாது; எண்ணாக்கத்தையும் வடிவத்தையும் தக்கவைத்துக்கொள் (நீ குறியீட்டு தொகுதியினுள்ளிருந்தால், அதே தொகுதியிலேயே தொடர்).",
},
"te": {
 "continue_instruction": "ముఖ్యమైనది: ఈ టర్న్‌లో మీరు కొత్త ప్రశ్నకు సమాధానం ఇవ్వడం లేదు. మీ మునుపటి సమాధానం స్థలం కొదువడివల్ల ఛిద్రింది. కింద ఇవ్వబడినది మీ మునుపటి సమాధానం చివరి భాగం (చివరి భాగం మాత్రమే); దాని ప్రారంభం ఇక్కడ చూపించబడలేదు. ఆ భాగం ఆగిన స్థానం నుంచే ఖచ్చితంగా కొనసాగించాలి: మళ్లీ సమాధానం ఇవ్వవద్దు, ఏదైనా మళ్లీ రాయవద్దు, మునుపటి శీర్షికలు లేదా సంఖ్యలు మళ్లీ రూపొందించవద్దు, మీరు ఉపయోగిస్తున్న సంఖ్యలను అలాగే ఉంచండి, ఫార్మాట్‌ను మార్చవద్దు. మీరు కోడ్ బ్లాక్‌లో ఉంటే అదే బ్లాక్‌లోనే ఉండండి, అది పూర్తయే వద్దు మూసవద్దు. లేపటి భాగమే రాయండి.",
 "continue_instruction_open_fence": "మీరు తెరిచి ఉంచిన కోడ్ బ్లాక్ ఇంకా తెరిచి ఉంది: దాని విషయాన్ని రాయడం కొనసాగించండి, పూర్తయిన తర్వాతే ``` తో మూసండి.",
 "continue_prompt": "మీ మునుపటి సమాధానం ఛిద్రిందిన స్థానం నుంచే ఖచ్చితంగా కొనసాగించండి, మీరు ఇప్పటికే రాసినదాన్ని మళ్లీ రాయకండి, సంఖ్యలను మరియు ఫార్మాట్‌ను అలాగే ఉంచండి (మీరు కోడ్ బ్లాక్‌లో ఉంటే అదే బ్లాక్‌లోనే కొనసాగించండి).",
},
"tr": {
 "continue_instruction": "ÖNEMLİ: Bu turda yeni bir soruya yanıt vermiyorsun. Önceki yanıtın, yer kalmadığı için kesildi. Aşağıda verilen şey, önceki yanıtının SONUDUR (yalnızca sonu); başlangıcı burada gösterilmiyor. O metni kaldığı yerden tam olarak DEVAM ettirmelisin: yeniden yanıt verme, hiçbir şeyi tekrarlama, önceki başlıkları veya numaraları yeniden üretme, kullandığın numaralandırmayı koru ve biçimi değiştirme. Bir kod bloğunun içindeysen aynı bloğun içinde kal ve onu bitirene kadar kapatma. Yalnızca eksik kalan kısmı yaz.",
 "continue_instruction_open_fence": "Açık bıraktığın kod bloğu hâlâ açık: içeriğini yazmayı sürdür ve yalnızca bitirdiğinde ``` ile kapat.",
 "continue_prompt": "Önceki yanıtının kesildiği yerden tam olarak devam et, yazdıklarını tekrarlama, numaralandırmayı ve biçimi koru (ve bir kod bloğunun içindeysen aynı bloğun içinde devam et).",
},
"ur": {
 "continue_instruction": "اہم: اس ٹرن میں آپ نئے سوال کا جواب نہیں دے رہے۔ آپ کا پچھلا جواب جگہ ختم ہونے کی وجہ سے کٹ گیا تھا۔ نیچے جو دیا گیا ہے وہ آپ کے پچھلے جواب کا آخری حصہ (صرف آخری حصہ) ہے؛ اس کا آغاز یہاں نہیں دکھایا گیا۔ آپ کو اسی متن کو جہاں رکا ہے وہیں سے بالکل براہ راست جاری رکھنا ہے: دوبارہ جواب نہ دیں، کچھ بھی دہرائیں نہیں، پچھلے عنوانات یا نمبر دوبارہ نہ بنائیں، جو نمبر شمار استعمال کر رہے ہیں اسے برقرار رکھیں اور انداز تبدیل نہ کریں۔ اگر آپ کوڈ بلاک کے اندر تھے تو اسی بلاک کے اندر رہیں اور مکمل کیے بغیر اسے بند نہ کریں۔ صرف کم پڑا حصہ لکھیں۔",
 "continue_instruction_open_fence": "آپ نے کھلا چھوڑا ہوا کوڈ بلاک اب بھی کھلا ہے: اس کا مواد لکھنا جاری رکھیں اور مکمل ہونے کے بعد ہی ``` سے بند کریں۔",
 "continue_prompt": "اپنے پچھلے جواب کو وہیں سے بالکل براہ راست جاری رکھیں جہاں سے کٹا گیا تھا، جو لکھ چکے ہیں اسے دہرائیں نہیں، نمبر شمار اور انداز برقرار رکھیں (اور اگر آپ کوڈ بلاک کے اندر تھے تو اسی بلاک کے اندر رہیں)۔",
},
"vi": {
 "continue_instruction": "QUAN TRỌNG: ở lượt này bạn KHÔNG đang trả lời một câu hỏi mới. Câu trả lời trước của bạn đã bị cắt vì hết chỗ. Những gì đưa ra dưới đây là PHẦN CUỐI (chỉ phần cuối) của câu trả lời trước; phần đầu không được hiển thị ở đây. Bạn phải TIẾP TỤC đoạn văn bán đúng chỗ nó dừng lại: đừng trả lời lại, đừng lặp lại bất cứ điều gì, đừng làm lại các tiêu đề hay số đã viết, giữ nguyên cách đánh số bạn đang dùng và đừng đổi định dạng. Nếu bạn đang ở trong một khối mã thì hãy ở lại trong khối đó và đừng đóng nó cho tới khi viết xong. Chỉ viết phần còn thiếu.",
 "continue_instruction_open_fence": "Khối mã bạn đang mở vẫn còn mở: hãy tiếp tục viết nội dung của nó và chỉ đóng lại bằng ``` khi đã viết xong.",
 "continue_prompt": "Tiếp tục câu trả lời trước của bạn đúng chỗ nó bị cắt, không lặp lại những gì đã viết, giữ nguyên cách đánh số và định dạng (và nếu bạn đang ở trong một khối mã thì hãy ở lại trong khối đó).",
},
"zh": {
 "continue_instruction": "重要：此轮你不是在回答新问题。你上一条回答因空间不足而被截断。下面给出的是你上一条回答的结尾（仅结尾），开头并未在此显示。你必须从它停下的位置准确续写：不要重新回答，不要重复任何内容，不要重写此前的标题或编号，保持你一直在用的编号方式，也不要改变格式。如果你之前在代码块里，请继续留在该代码块内，写完之前不要关闭它。只写缺失的部分。",
 "continue_instruction_open_fence": "你之前打开的代码块仍然处于打开状态：继续写它的内容，只有写完后才用 ``` 关闭。",
 "continue_prompt": "从上一条回答被截断处准确续写，不重复已写内容，保持编号与格式（如果你之前在代码块内，则继续留在该代码块内）。",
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

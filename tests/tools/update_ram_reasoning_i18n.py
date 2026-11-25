#!/usr/bin/env python3
"""
Anade y actualiza las claves de la ronda E32 en los 22 idiomas.

Nuevas:
  chat.reasoning_only_answer
  settings.reasoning_effort_default_short
  settings.reasoning_effort_low_short
  settings.reasoning_effort_medium_short
  settings.reasoning_effort_high_short
  settings.reasoning_effort_max_short
  expert_room.recommended_ram
  expert_room.machine_ram
  expert_room.recommended_ram_short

Modificadas:
  expert_room.minimum_ram
  expert_room.minimum_ram_short
  expert_room.blocked_ram_weights
  expert_room.blocked_ram_context
"""
import collections
import json
import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))

T = {
"es": {
 "chat.reasoning_only_answer": "{model} no dejó espacio para la respuesta: solo produjo razonamiento. Esto es lo que generó:",
 "settings.reasoning_effort_default_short": "Sin nivel",
 "settings.reasoning_effort_low_short": "Bajo",
 "settings.reasoning_effort_medium_short": "Medio",
 "settings.reasoning_effort_high_short": "Alto",
 "settings.reasoning_effort_max_short": "Máximo",
 "expert_room.minimum_ram": "RAM mínima para esta sala: <b>{ram}</b> (modelos {weights} + contexto mínimo).",
 "expert_room.recommended_ram": "RAM recomendada para el contexto completo de la sala: <b>{ram}</b>.",
 "expert_room.machine_ram": "Este equipo tiene <b>{total}</b> de RAM; la app puede usar {budget}.",
 "expert_room.minimum_ram_short": "⚠️ Esta sala necesita <b>{needed}</b> y el presupuesto de la app es {available}: no cabe.",
 "expert_room.recommended_ram_short": "⚠️ El contexto completo de la sala pediría <b>{needed}</b> y el presupuesto es {available}: el contexto de los participantes se reducirá.",
 "expert_room.blocked_ram_weights": "⛔ Los modelos locales de esta sala ocupan {size} de RAM y el presupuesto de la app es {available}. No caben: quita algún participante o usa modelos más pequeños.",
 "expert_room.blocked_ram_context": "⛔ Los modelos locales de esta sala necesitan {size} de RAM (modelos y memoria de contexto) y el presupuesto de la app es {available}. No caben: quita algún participante o usa modelos más pequeños.",
},
"en": {
 "chat.reasoning_only_answer": "{model} left no room for the answer: it only produced reasoning. This is what it generated:",
 "settings.reasoning_effort_default_short": "No level",
 "settings.reasoning_effort_low_short": "Low",
 "settings.reasoning_effort_medium_short": "Medium",
 "settings.reasoning_effort_high_short": "High",
 "settings.reasoning_effort_max_short": "Maximum",
 "expert_room.minimum_ram": "Minimum RAM for this room: <b>{ram}</b> (models {weights} + minimum context).",
 "expert_room.recommended_ram": "Recommended RAM for the room's full context: <b>{ram}</b>.",
 "expert_room.machine_ram": "This machine has <b>{total}</b> of RAM; the app can use {budget}.",
 "expert_room.minimum_ram_short": "⚠️ This room needs <b>{needed}</b> and the app's budget is {available}: it does not fit.",
 "expert_room.recommended_ram_short": "⚠️ The room's full context would need <b>{needed}</b> and the budget is {available}: the participants' context will be reduced.",
 "expert_room.blocked_ram_weights": "⛔ The local models in this room take up {size} of RAM and the app's budget is {available}. They do not fit: remove a participant or use smaller models.",
 "expert_room.blocked_ram_context": "⛔ The local models in this room need {size} of RAM (models and context memory) and the app's budget is {available}. They do not fit: remove a participant or use smaller models.",
},
"de": {
 "chat.reasoning_only_answer": "{model} hat keinen Platz für die Antwort gelassen: nur Denken erzeugt. Das hat er erzeugt:",
 "settings.reasoning_effort_default_short": "Keine Stufe",
 "settings.reasoning_effort_low_short": "Niedrig",
 "settings.reasoning_effort_medium_short": "Mittel",
 "settings.reasoning_effort_high_short": "Hoch",
 "settings.reasoning_effort_max_short": "Maximum",
 "expert_room.minimum_ram": "Minimaler RAM für diesen Raum: <b>{ram}</b> (Modelle {weights} + Minimalkontext).",
 "expert_room.recommended_ram": "Empfohlener RAM für den vollen Kontext des Raums: <b>{ram}</b>.",
 "expert_room.machine_ram": "Dieser Rechner hat <b>{total}</b> RAM; die App kann {budget} nutzen.",
 "expert_room.minimum_ram_short": "⚠️ Dieser Raum braucht <b>{needed}</b> und das Budget der App ist {available}: passt nicht.",
 "expert_room.recommended_ram_short": "⚠️ Der volle Kontext des Raums bräuchte <b>{needed}</b> und das Budget ist {available}: der Kontext der Teilnehmer wird reduziert.",
 "expert_room.blocked_ram_weights": "⛔ Die lokalen Modelle dieses Raums belegen {size} RAM und das Budget der App ist {available}. Sie passen nicht: entferne einen Teilnehmer oder nimm kleinere Modelle.",
 "expert_room.blocked_ram_context": "⛔ Die lokalen Modelle dieses Raums brauchen {size} RAM (Modelle und Kontextspeicher) und das Budget der App ist {available}. Sie passen nicht: entferne einen Teilnehmer oder nimm kleinere Modelle.",
},
"fr": {
 "chat.reasoning_only_answer": "{model} n'a pas laissé de place pour la réponse : il n'a produit que du raisonnement. Voici ce qu'il a produit :",
 "settings.reasoning_effort_default_short": "Sans niveau",
 "settings.reasoning_effort_low_short": "Bas",
 "settings.reasoning_effort_medium_short": "Moyen",
 "settings.reasoning_effort_high_short": "Élevé",
 "settings.reasoning_effort_max_short": "Maximum",
 "expert_room.minimum_ram": "RAM minimale pour cette salle : <b>{ram}</b> (modèles {weights} + contexte minimal).",
 "expert_room.recommended_ram": "RAM recommandée pour le contexte complet de la salle : <b>{ram}</b>.",
 "expert_room.machine_ram": "Cette machine dispose de <b>{total}</b> de RAM ; l'application peut utiliser {budget}.",
 "expert_room.minimum_ram_short": "⚠️ Cette salle a besoin de <b>{needed}</b> et le budget de l'application est {available} : cela ne rentre pas.",
 "expert_room.recommended_ram_short": "⚠️ Le contexte complet de la salle demanderait <b>{needed}</b> et le budget est {available} : le contexte des participants sera réduit.",
 "expert_room.blocked_ram_weights": "⛔ Les modèles locaux de cette salle occupent {size} de RAM et le budget de l'application est {available}. Ils ne rentrent pas : retirez un participant ou utilisez des modèles plus petits.",
 "expert_room.blocked_ram_context": "⛔ Les modèles locaux de cette salle ont besoin de {size} de RAM (modèles et mémoire de contexte) et le budget de l'application est {available}. Ils ne rentrent pas : retirez un participant ou utilisez des modèles plus petits.",
},
"pt": {
 "chat.reasoning_only_answer": "{model} não deixou espaço para a resposta: só produziu raciocínio. Isto é o que gerou:",
 "settings.reasoning_effort_default_short": "Sem nível",
 "settings.reasoning_effort_low_short": "Baixo",
 "settings.reasoning_effort_medium_short": "Médio",
 "settings.reasoning_effort_high_short": "Alto",
 "settings.reasoning_effort_max_short": "Máximo",
 "expert_room.minimum_ram": "RAM mínima para esta sala: <b>{ram}</b> (modelos {weights} + contexto mínimo).",
 "expert_room.recommended_ram": "RAM recomendada para o contexto completo da sala: <b>{ram}</b>.",
 "expert_room.machine_ram": "Esta máquina tem <b>{total}</b> de RAM; a app pode usar {budget}.",
 "expert_room.minimum_ram_short": "⚠️ Esta sala precisa de <b>{needed}</b> e o orçamento da app é {available}: não cabe.",
 "expert_room.recommended_ram_short": "⚠️ O contexto completo da sala pediria <b>{needed}</b> e o orçamento é {available}: o contexto dos participantes será reduzido.",
 "expert_room.blocked_ram_weights": "⛔ Os modelos locais desta sala ocupam {size} de RAM e o orçamento da app é {available}. Não cabem: remova um participante ou use modelos menores.",
 "expert_room.blocked_ram_context": "⛔ Os modelos locais desta sala precisam de {size} de RAM (modelos e memória de contexto) e o orçamento da app é {available}. Não cabem: remova um participante ou use modelos menores.",
},
"ru": {
 "chat.reasoning_only_answer": "{model} не оставил места для ответа: он выдал только рассуждения. Вот что он сгенерировал:",
 "settings.reasoning_effort_default_short": "Без уровня",
 "settings.reasoning_effort_low_short": "Низкий",
 "settings.reasoning_effort_medium_short": "Средний",
 "settings.reasoning_effort_high_short": "Высокий",
 "settings.reasoning_effort_max_short": "Максимум",
 "expert_room.minimum_ram": "Минимум RAM для этой комнаты: <b>{ram}</b> (модели {weights} + минимальный контекст).",
 "expert_room.recommended_ram": "Рекомендуемый RAM для полного контекста комнаты: <b>{ram}</b>.",
 "expert_room.machine_ram": "На этом компьютере <b>{total}</b> RAM; приложение может использовать {budget}.",
 "expert_room.minimum_ram_short": "⚠️ Этой комнате нужно <b>{needed}</b>, а бюджет приложения — {available}: не помещается.",
 "expert_room.recommended_ram_short": "⚠️ Полный контекст комнаты потребовал бы <b>{needed}</b>, а бюджет — {available}: контекст участников будет урезан.",
 "expert_room.blocked_ram_weights": "⛔ Локальные модели этой комнаты занимают {size} RAM, а бюджет приложения — {available}. Не помещаются: уберите участника или используйте меньшие модели.",
 "expert_room.blocked_ram_context": "⛔ Локальным моделям этой комнаты нужно {size} RAM (модели и память контекста), а бюджет приложения — {available}. Не помещаются: уберите участника или используйте меньшие модели.",
},
"zh": {
 "chat.reasoning_only_answer": "{model} 没有为回答留出空间：它只生成了推理。以下是它生成的内容：",
 "settings.reasoning_effort_default_short": "无级别",
 "settings.reasoning_effort_low_short": "低",
 "settings.reasoning_effort_medium_short": "中",
 "settings.reasoning_effort_high_short": "高",
 "settings.reasoning_effort_max_short": "最高",
 "expert_room.minimum_ram": "此房间所需最小内存：<b>{ram}</b>（模型 {weights} + 最小上下文）。",
 "expert_room.recommended_ram": "房间完整上下文推荐的内存：<b>{ram}</b>。",
 "expert_room.machine_ram": "本机共有 <b>{total}</b> 内存；应用可使用 {budget}。",
 "expert_room.minimum_ram_short": "⚠️ 此房间需要 <b>{needed}</b>，而应用预算为 {available}：无法容纳。",
 "expert_room.recommended_ram_short": "⚠️ 房间的完整上下文需要 <b>{needed}</b>，而预算为 {available}：参与者的上下文将被压缩。",
 "expert_room.blocked_ram_weights": "⛔ 此房间的本地模型占用 {size} 内存，而应用预算为 {available}。无法容纳：请移除一位参与者或使用更小的模型。",
 "expert_room.blocked_ram_context": "⛔ 此房间的本地模型需要 {size} 内存（模型和上下文），而应用预算为 {available}。无法容纳：请移除一位参与者或使用更小的模型。",
},
"ja": {
 "chat.reasoning_only_answer": "{model} は回答の余地を残さず、推論だけを出力しました。生成された内容は次のとおりです:",
 "settings.reasoning_effort_default_short": "なし",
 "settings.reasoning_effort_low_short": "低",
 "settings.reasoning_effort_medium_short": "中",
 "settings.reasoning_effort_high_short": "高",
 "settings.reasoning_effort_max_short": "最大",
 "expert_room.minimum_ram": "このルームに必要な最小メモリ: <b>{ram}</b>（モデル {weights} + 最小コンテキスト）。",
 "expert_room.recommended_ram": "ルームのフルコンテキストに推奨されるメモリ: <b>{ram}</b>。",
 "expert_room.machine_ram": "このマシンには <b>{total}</b> のメモリがあります。アプリが使用できるのは {budget} です。",
 "expert_room.minimum_ram_short": "⚠️ このルームには <b>{needed}</b> が必要ですが、アプリの予算は {available} です。収まりません。",
 "expert_room.recommended_ram_short": "⚠️ ルームのフルコンテキストには <b>{needed}</b> が必要ですが、予算は {available} です。参加者のコンテキストは縮小されます。",
 "expert_room.blocked_ram_weights": "⛔ このルームのローカルモデルは {size} のメモリを使い、アプリの予算は {available} です。収まりません: 参加者を外すか、より小さいモデルを使ってください。",
 "expert_room.blocked_ram_context": "⛔ このルームのローカルモデルには {size} のメモリ（モデルとコンテキスト）が必要ですが、アプリの予算は {available} です。収まりません: 参加者を外すか、より小さいモデルを使ってください。",
},
"ko": {
 "chat.reasoning_only_answer": "{model}이(가) 답변을 둘 공간이 없어 추론만 생성했습니다. 생성된 내용은 다음과 같습니다:",
 "settings.reasoning_effort_default_short": "없음",
 "settings.reasoning_effort_low_short": "낮음",
 "settings.reasoning_effort_medium_short": "중간",
 "settings.reasoning_effort_high_short": "높음",
 "settings.reasoning_effort_max_short": "최대",
 "expert_room.minimum_ram": "이 방에 필요한 최소 메모리: <b>{ram}</b> (모델 {weights} + 최소 컨텍스트).",
 "expert_room.recommended_ram": "방의 전체 컨텍스트에 권장되는 메모리: <b>{ram}</b>.",
 "expert_room.machine_ram": "이 컴퓨터에는 <b>{total}</b> 메모리가 있습니다. 앱은 {budget}을(를) 사용할 수 있습니다.",
 "expert_room.minimum_ram_short": "⚠️ 이 방에는 <b>{needed}</b>이(가) 필요하지만 앱 예산은 {available}입니다. 들어가지 않습니다.",
 "expert_room.recommended_ram_short": "⚠️ 방의 전체 컨텍스트에는 <b>{needed}</b>이(가) 필요하지만 예산은 {available}입니다. 참가자의 컨텍스트가 줄어듭니다.",
 "expert_room.blocked_ram_weights": "⛔ 이 방의 로컬 모델은 {size} 메모리를 사용하고 앱 예산은 {available}입니다. 들어가지 않습니다: 참가자를 빼거나 더 작은 모델을 사용하세요.",
 "expert_room.blocked_ram_context": "⛔ 이 방의 로컬 모델에는 {size} 메모리(모델 및 컨텍스트 메모리)가 필요하지만 앱 예산은 {available}입니다. 들어가지 않습니다: 참가자를 빼거나 더 작은 모델을 사용하세요.",
},
"tr": {
 "chat.reasoning_only_answer": "{model} yanıt için yer bırakmadı: yalnızca akıl yürüttü. Ürettiği şey:",
 "settings.reasoning_effort_default_short": "Seviye yok",
 "settings.reasoning_effort_low_short": "Düşük",
 "settings.reasoning_effort_medium_short": "Orta",
 "settings.reasoning_effort_high_short": "Yüksek",
 "settings.reasoning_effort_max_short": "En fazla",
 "expert_room.minimum_ram": "Bu oda için gereken en az RAM: <b>{ram}</b> (modeller {weights} + en küçük bağlam).",
 "expert_room.recommended_ram": "Odanın tam bağlamı için önerilen RAM: <b>{ram}</b>.",
 "expert_room.machine_ram": "Bu makinede <b>{total}</b> RAM var; uygulama {budget} kullanabilir.",
 "expert_room.minimum_ram_short": "⚠️ Bu oda <b>{needed}</b> gerektiriyor, uygulama bütçesi ise {available}: sığmıyor.",
 "expert_room.recommended_ram_short": "⚠️ Odanın tam bağlamı <b>{needed}</b> isterdi, bütçe ise {available}: katılımcıların bağlamı küçültülecek.",
 "expert_room.blocked_ram_weights": "⛔ Bu odadaki yerel modeller {size} RAM kullanıyor, uygulama bütçesi ise {available}. Sığmıyor: bir katılımcıyı çıkarın veya daha küçük modeller kullanın.",
 "expert_room.blocked_ram_context": "⛔ Bu odadaki yerel modeller {size} RAM gerektiriyor (modeller ve bağlam belleği), uygulama bütçesi ise {available}. Sığmıyor: bir katılımcıyı çıkarın veya daha küçük modeller kullanın.",
},
"vi": {
 "chat.reasoning_only_answer": "{model} không còn chỗ cho câu trả lời: nó chỉ tạo ra phần suy luận. Đây là những gì nó tạo ra:",
 "settings.reasoning_effort_default_short": "Không mức",
 "settings.reasoning_effort_low_short": "Thấp",
 "settings.reasoning_effort_medium_short": "Vừa",
 "settings.reasoning_effort_high_short": "Cao",
 "settings.reasoning_effort_max_short": "Tối đa",
 "expert_room.minimum_ram": "RAM tối thiểu cho phòng này: <b>{ram}</b> (mô hình {weights} + ngữ cảnh tối thiểu).",
 "expert_room.recommended_ram": "RAM khuyến nghị cho ngữ cảnh đầy đủ của phòng: <b>{ram}</b>.",
 "expert_room.machine_ram": "Máy này có <b>{total}</b> RAM; ứng dụng có thể dùng {budget}.",
 "expert_room.minimum_ram_short": "⚠️ Phòng này cần <b>{needed}</b> trong khi ngân sách của ứng dụng là {available}: không vừa.",
 "expert_room.recommended_ram_short": "⚠️ Ngữ cảnh đầy đủ của phòng sẽ cần <b>{needed}</b> trong khi ngân sách là {available}: ngữ cảnh của các bên sẽ bị giảm.",
 "expert_room.blocked_ram_weights": "⛔ Các mô hình cục bộ trong phòng này chiếm {size} RAM, ngân sách của ứng dụng là {available}. Không vừa: hãy bỏ một bên tham gia hoặc dùng mô hình nhỏ hơn.",
 "expert_room.blocked_ram_context": "⛔ Các mô hình cục bộ trong phòng này cần {size} RAM (mô hình và bộ nhớ ngữ cảnh), ngân sách của ứng dụng là {available}. Không vừa: hãy bỏ một bên tham gia hoặc dùng mô hình nhỏ hơn.",
},
"id": {
 "chat.reasoning_only_answer": "{model} tidak menyediakan ruang untuk jawaban: ia hanya menghasilkan penalaran. Inilah yang dihasilkannya:",
 "settings.reasoning_effort_default_short": "Tanpa level",
 "settings.reasoning_effort_low_short": "Rendah",
 "settings.reasoning_effort_medium_short": "Sedang",
 "settings.reasoning_effort_high_short": "Tinggi",
 "settings.reasoning_effort_max_short": "Maksimal",
 "expert_room.minimum_ram": "RAM minimum untuk ruang ini: <b>{ram}</b> (model {weights} + konteks minimum).",
 "expert_room.recommended_ram": "RAM yang disarankan untuk konteks penuh ruang ini: <b>{ram}</b>.",
 "expert_room.machine_ram": "Mesin ini punya <b>{total}</b> RAM; aplikasi dapat memakai {budget}.",
 "expert_room.minimum_ram_short": "⚠️ Ruang ini butuh <b>{needed}</b> sedangkan anggaran aplikasi adalah {available}: tidak muat.",
 "expert_room.recommended_ram_short": "⚠️ Konteks penuh ruang ini akan butuh <b>{needed}</b> sedangkan anggaran adalah {available}: konteks peserta akan dipangkas.",
 "expert_room.blocked_ram_weights": "⛔ Model lokal di ruang ini memakai {size} RAM sedangkan anggaran aplikasi adalah {available}. Tidak muat: keluarkan satu peserta atau gunakan model yang lebih kecil.",
 "expert_room.blocked_ram_context": "⛔ Model lokal di ruang ini butuh {size} RAM (model dan memori konteks) sedangkan anggaran aplikasi adalah {available}. Tidak muat: keluarkan satu peserta atau gunakan model yang lebih kecil.",
},
"ar": {
 "chat.reasoning_only_answer": "لم يترك {model} مساحة للإجابة: أنتج تفكيرًا فقط. وهذا ما أنتجه:",
 "settings.reasoning_effort_default_short": "بدون مستوى",
 "settings.reasoning_effort_low_short": "منخفض",
 "settings.reasoning_effort_medium_short": "متوسط",
 "settings.reasoning_effort_high_short": "عالٍ",
 "settings.reasoning_effort_max_short": "الأقصى",
 "expert_room.minimum_ram": "أدنى ذاكرة لغرفة  : <b>{ram}</b> (النماذج {weights} + أقل سياق).",
 "expert_room.recommended_ram": "الذاكرة الموصى بها للسياق الكامل للغرفة  : <b>{ram}</b>.",
 "expert_room.machine_ram": "هذا الجهاز لديه <b>{total}</b> من الذاكرة ؛ يمكن للتطبيق استخدام {budget}.",
 "expert_room.minimum_ram_short": "⚠️ تحتاج هذه الغرفة إلى <b>{needed}</b> وميزانية التطبيق هي {available}  : لا تتسع.",
 "expert_room.recommended_ram_short": "⚠️ كان سياق الغرفة الكامل سيحتاج <b>{needed}</b> والميزانية هي {available}  : سيتم تقليل سياق المشاركين.",
 "expert_room.blocked_ram_weights": "⛔ النماذج المحلية في هذه الغرفة تشغل {size} من الذاكرة وميزانية التطبيق هي {available}. لا تتسع  : أزل مشاركًا أو استخدم نماذج أصغر.",
 "expert_room.blocked_ram_context": "⛔ تحتاج النماذج المحلية في هذه الغرفة إلى {size} من الذاكرة (النماذج وذاكرة السياق) وميزانية التطبيق هي {available}. لا تتسع  : أزل مشاركًا أو استخدم نماذج أصغر.",
},
"hi": {
 "chat.reasoning_only_answer": "{model} ने उत्तर के लिए जगह नहीं छोड़ी: उसने केवल तर्क उत्पन्न किया। यह उसने उत्पन्न किया:",
 "settings.reasoning_effort_default_short": "कोई स्तर नहीं",
 "settings.reasoning_effort_low_short": "कम",
 "settings.reasoning_effort_medium_short": "मध्यम",
 "settings.reasoning_effort_high_short": "अधिक",
 "settings.reasoning_effort_max_short": "अधिकतम",
 "expert_room.minimum_ram": "इस कक्ष के लिए न्यूनतम RAM: <b>{ram}</b> (मॉडल {weights} + न्यूनतम संदर्भ)।",
 "expert_room.recommended_ram": "कक्ष के पूर्ण संदर्भ के लिए अनुशंसित RAM: <b>{ram}</b>।",
 "expert_room.machine_ram": "इस मशीन में <b>{total}</b> RAM है; ऐप {budget} का उपयोग कर सकता है।",
 "expert_room.minimum_ram_short": "⚠️ इस कक्ष को <b>{needed}</b> चाहिए और ऐप का बजट {available} है: यह समा नहीं होगा।",
 "expert_room.recommended_ram_short": "⚠️ कक्ष के पूर्ण संदर्भ को <b>{needed}</b> चाहिए और बजट {available} है: प्रतिभागियों का संदर्भ कम हो जाएगा।",
 "expert_room.blocked_ram_weights": "⛔ इस कक्ष के स्थानीय मॉडल {size} RAM लेते हैं और ऐप का बजट {available} है। यह समा नहीं होगा: एक प्रतिभागी हटाएँ या छोटे मॉडल उपयोग करें।",
 "expert_room.blocked_ram_context": "⛔ इस कक्ष के स्थानीय मॉडलों को {size} RAM चाहिए (मॉडल और संदर्भ मेमोरी) और ऐप का बजट {available} है। यह समा नहीं होगा: एक प्रतिभागी हटाएँ या छोटे मॉडल उपयोग करें।",
},
"bn": {
 "chat.reasoning_only_answer": "{model} উত্তরের জন্য জায়গা রাখেনি: এটি শুধু যুক্তি তৈরি করেছে। এটি যা তৈরি করেছে:",
 "settings.reasoning_effort_default_short": "কোনো স্তর নয়",
 "settings.reasoning_effort_low_short": "কম",
 "settings.reasoning_effort_medium_short": "মাঝারি",
 "settings.reasoning_effort_high_short": "বেশি",
 "settings.reasoning_effort_max_short": "সর্বোচ্চ",
 "expert_room.minimum_ram": "এই রুমের জন্য সর্বনিম্ন RAM: <b>{ram}</b> (মডেল {weights} + ন্যূনতম প্রসঙ্গ)।",
 "expert_room.recommended_ram": "রুমের সম্পূর্ণ প্রসঙ্গের জন্য প্রস্তাবিত RAM: <b>{ram}</b>।",
 "expert_room.machine_ram": "এই মেশিনে <b>{total}</b> RAM আছে; অ্যাপ <b>{budget}</b> ব্যবহার করতে পারে।",
 "expert_room.minimum_ram_short": "⚠️ এই রুমের <b>{needed}</b> দরকার এবং অ্যাপের বাজেট {available}: এটি ধরবে না।",
 "expert_room.recommended_ram_short": "⚠️ রুমের সম্পূর্ণ প্রসঙ্গের জন্য <b>{needed}</b> দরকার হতো এবং বাজেট {available}: অংশগ্রহণকারীদের প্রসঙ্গ কমানো হবে।",
 "expert_room.blocked_ram_weights": "⛔ এই রুমের স্থানীয় মডেলগুলো {size} RAM নেয় এবং অ্যাপের বাজেট {available}। এটি ধরবে না: একজন অংশগ্রহণকারী সরান বা ছোট মডেল ব্যবহার করুন।",
 "expert_room.blocked_ram_context": "⛔ এই রুমের স্থানীয় মডেলগুলোর {size} RAM দরকার (মডেল ও প্রসঙ্গ মেমোরি) এবং অ্যাপের বাজেট {available}। এটি ধরবে না: একজন অংশগ্রহণকারী সরান বা ছোট মডেল ব্যবহার করুন।",
},
"mr": {
 "chat.reasoning_only_answer": "{model} ने उत्तरासाठी जागा ठेवली नाही: त्याने फक्त विचारची निर्मिती केली. त्याने जे तयार केले ते:",
 "settings.reasoning_effort_default_short": "स्तर नाही",
 "settings.reasoning_effort_low_short": "कमी",
 "settings.reasoning_effort_medium_short": "मध्यम",
 "settings.reasoning_effort_high_short": "जास्त",
 "settings.reasoning_effort_max_short": "कमाल",
 "expert_room.minimum_ram": "या खोलीसाठी किमान RAM: <b>{ram}</b> (मॉडेल {weights} + किमान संदर्भ).",
 "expert_room.recommended_ram": "खोलीच्या संपूर्ण संदर्भासाठी शिफारस केलेला RAM: <b>{ram}</b>.",
 "expert_room.machine_ram": "या मशीनवर <b>{total}</b> RAM आहे; अ‍ॅप {budget} वापरू शकतो.",
 "expert_room.minimum_ram_short": "⚠️ या खोलीला <b>{needed}</b> लागेल आणि अ‍ॅपचा बजेट {available} आहे: बसणार नाही.",
 "expert_room.recommended_ram_short": "⚠️ खोलीच्या संपूर्ण संदर्भाला <b>{needed}</b> लागले असते आणि बजेट {available} आहे: सहभागींचा संदर्भ कमी केला जाईल.",
 "expert_room.blocked_ram_weights": "⛔ या खोलीतील स्थानिक मॉडेल {size} RAM घेतातात आणि अ‍ॅपचा बजेट {available} आहे. बसणार नाही: एक सहभागी काढा किंवा लहान मॉडेल वापरा.",
 "expert_room.blocked_ram_context": "⛔ या खोलीतील स्थानिक मॉडेलना {size} RAM लागते (मॉडेल आणि संदर्भ मेमरी) आणि अ‍ॅपचा बजेट {available} आहे. बसणार नाही: एक सहभागी काढा किंवा लहान मॉडेल वापरा.",
},
"pa": {
 "chat.reasoning_only_answer": "{model} ਨੇ ਜਵਾਬ ਲਈ ਥਾਂ ਨਹੀਂ ਛੱਡੀ: ਇਸ ਨੇ ਸਿਰਫ਼ ਸੋਚ ਪੈਦਾ ਕੀਤੀ. ਇਸ ਨੇ ਜੋ ਪੈਦਾ ਕੀਤਾ:",
 "settings.reasoning_effort_default_short": "ਕੋਈ ਪੱਧਰ ਨਹੀਂ",
 "settings.reasoning_effort_low_short": "ਘੱਟ",
 "settings.reasoning_effort_medium_short": "ਮੱਧਮ",
 "settings.reasoning_effort_high_short": "ਵੱਧ",
 "settings.reasoning_effort_max_short": "ਵੱਧ ਤੋਂ",
 "expert_room.minimum_ram": "ਇਸ ਕਮਰੇ ਲਈ ਘੱਟੋ-ਘੱਟ RAM: <b>{ram}</b> (ਮਾਡਲ {weights} + ਘੱਟੋ-ਘੱਟ ਸੰਦਰਭ)।",
 "expert_room.recommended_ram": "ਕਮਰੇ ਦੇ ਪੂਰੇ ਸੰਦਰਭ ਲਈ ਸਿਫ਼ਾਰਸ਼ ਕੀਤਾ RAM: <b>{ram}</b>।",
 "expert_room.machine_ram": "ਇਸ ਮਸ਼ੀਨ 'ਤੇ <b>{total}</b> RAM ਹੈ; ਐਪ {budget} ਵਰਤ ਸਕਦੀ ਹੈ।",
 "expert_room.minimum_ram_short": "⚠️ ਇਸ ਕਮਰੇ ਨੂੰ <b>{needed}</b> ਚਾਹੀਦਾ ਹੈ ਅਤੇ ਐਪ ਦਾ ਬਜਟ {available} ਹੈ: ਨਹੀਂ ਸਮਾਉਂਗਾ।",
 "expert_room.recommended_ram_short": "⚠️ ਕਮਰੇ ਦੇ ਪੂਰੇ ਸੰਦਰਭ ਨੂੰ <b>{needed}</b> ਚਾਹੀਦਾ ਹੁੰਦਾ ਅਤੇ ਬਜਟ {available} ਹੈ: ਭਾਗ ਲੈਣ ਵਾਲਿਆਂ ਦਾ ਸੰਦਰਭ ਘਟਾਇਆ ਜਾਵੇਗਾ।",
 "expert_room.blocked_ram_weights": "⛔ ਇਸ ਕਮਰੇ ਦੇ ਸਥਾਨਕ ਮਾਡਲ {size} RAM ਲੈਂਦੇ ਹਨ ਅਤੇ ਐਪ ਦਾ ਬਜਟ {available} ਹੈ. ਨਹੀਂ ਸਮਾਉਂਗਾ: ਇੱਕ ਭਾਗੀਦਾਰ ਹਟਾਓ ਜਾਂ ਛੋਟੇ ਮਾਡਲ ਵਰਤੋ.",
 "expert_room.blocked_ram_context": "⛔ ਇਸ ਕਮਰੇ ਦੇ ਸਥਾਨਕ ਮਾਡਲਾਂ ਨੂੰ {size} RAM ਚਾਹੀਦਾ ਹੈ (ਮਾਡਲ ਅਤੇ ਸੰਦਰਭ ਮੈਮੋਰੀ) ਅਤੇ ਐਪ ਦਾ ਬਜਟ {available} ਹੈ. ਨਹੀਂ ਸਮਾਉਂਗਾ: ਇੱਕ ਭਾਗੀਦਾਰ ਹਟਾਓ ਜਾਂ ਛੋਟੇ ਮਾਡਲ ਵਰਤੋ.",
},
"ta": {
 "chat.reasoning_only_answer": "{model} பதிலுக்கு இடம் விடவில்லை: அது சுந்தனையை மட்டுமே உருவாக்கியது. அது உருவாக்கியது:",
 "settings.reasoning_effort_default_short": "நிலை இல்லை",
 "settings.reasoning_effort_low_short": "குறைவு",
 "settings.reasoning_effort_medium_short": "நடுத்தரம்",
 "settings.reasoning_effort_high_short": "அதிகம்",
 "settings.reasoning_effort_max_short": "அதிகபட்சம்",
 "expert_room.minimum_ram": "இந்த அறைக்கு குறைந்தபட்ச RAM: <b>{ram}</b> (மாதிரிகள் {weights} + குறைந்தபட்ச சூழல்).",
 "expert_room.recommended_ram": "அறை முழு சூழலுக்கு பரிந்துரைக்கப்படும் RAM: <b>{ram}</b>.",
 "expert_room.machine_ram": "இந்த இயந்திரத்தில் <b>{total}</b> RAM உள்ளது; பயன்பாடு {budget} பயன்படுத்தலாம்.",
 "expert_room.minimum_ram_short": "⚠️ இந்த அறைக்கு <b>{needed}</b> தேவை, பயன்பாட்டின் வரவடைவு {available}: பொருந்தாது.",
 "expert_room.recommended_ram_short": "⚠️ அறை முழு சூழலுக்கு <b>{needed}</b> தேவைப்படும், வரவடைவு {available}: பங்கேற்பாளர்களின் சூழல் குறைக்கப்படும்.",
 "expert_room.blocked_ram_weights": "⛔ இந்த அறையின் உள்ளூர்ப் மாதிரிகள் {size} RAM ஆக்குகின்றன, பயன்பாட்டின் வரவடைவு {available}. பொருந்தாது: ஒரு பங்கேற்பாளரை நீக்கவும் அல்லது சிறிய மாதிரிகளைப் பயன்படுத்தவும்.",
 "expert_room.blocked_ram_context": "⛔ இந்த அறையின் உள்ளூர்ப் மாதிரிகளுக்கு {size} RAM தேவை (மாதிரிகள் + சூழல் நினைவு), பயன்பாட்டின் வரவடைவு {available}. பொருந்தாது: ஒரு பங்கேற்பாளரை நீக்கவும் அல்லது சிறிய மாதிரிகளைப் பயன்படுத்தவும்.",
},
"te": {
 "chat.reasoning_only_answer": "{model} సమాధానానికి స్థానం వదలలేదు: అది కేవలం ఆలోచనను మాత్రమే ఉత్పత్తి చేసింది. అది ఉత్పత్తి చేసినది:",
 "settings.reasoning_effort_default_short": "స్థాయి లేదు",
 "settings.reasoning_effort_low_short": "తక్కువ",
 "settings.reasoning_effort_medium_short": "మధ్యస్థం",
 "settings.reasoning_effort_high_short": "ఎక్కువ",
 "settings.reasoning_effort_max_short": "గరిష్టం",
 "expert_room.minimum_ram": "ఈ గదికి కనీసం RAM: <b>{ram}</b> (మోడళ్లు {weights} + కనీసం సందర్భం).",
 "expert_room.recommended_ram": "గది పూర్తి సందర్భానికి సిఫార్సు చేసిన RAM: <b>{ram}</b>.",
 "expert_room.machine_ram": "ఈ యంత్రిలో <b>{total}</b> RAM ఉంది; యాప్ {budget} ఉపయోగించవచ్చు.",
 "expert_room.minimum_ram_short": "⚠️ ఈ గదికి <b>{needed}</b> అవసరం, యాప్ బడ్జెట్ {available}: సరిపోదు.",
 "expert_room.recommended_ram_short": "⚠️ గది పూర్తి సందర్భానికి <b>{needed}</b> అవసరమవుతుంది, బడ్జెట్ {available}: పాల్గొనేవారి సందర్భం తగ్గుతుంది.",
 "expert_room.blocked_ram_weights": "⛔ ఈ గదిలోని స్థానిక మోడళ్లు {size} RAM తీసుకుంటాయి, యాప్ బడ్జెట్ {available}. సరిపోదు: ఒక పాల్గొనేవారిని తీసేయండి లేదా చిన్న మోడళ్లను ఉపయోగించండి.",
 "expert_room.blocked_ram_context": "⛔ ఈ గదిలోని స్థానిక మోడళ్లకు {size} RAM అవసరం (మోడళ్లు + సందర్భ గذاكرة), యాప్ బడ్జెట్ {available}. సరిపోదు: ఒక పాల్గొనేవారిని తీసేయండి లేదా చిన్న మోడళ్లను ఉపయోగించండి.",
},
"ur": {
 "chat.reasoning_only_answer": "{model} نے جواب کے لیے جگہ نہیں چھوڑی: اس نے صرف سوچ کی تخلیق کی۔ اس نے جو بنایا:",
 "settings.reasoning_effort_default_short": "کوئی سطح نہیں",
 "settings.reasoning_effort_low_short": "کم",
 "settings.reasoning_effort_medium_short": "درمیانہ",
 "settings.reasoning_effort_high_short": "زیادہ",
 "settings.reasoning_effort_max_short": "زیادہ سے زیادہ",
 "expert_room.minimum_ram": "اس کمروں کے لیے کم از کم RAM: <b>{ram}</b> (ماڈلز {weights} + کم سیاق)۔",
 "expert_room.recommended_ram": "کمرے کے مکمل سیاق کے لیے تجویز کردہ RAM: <b>{ram}</b>۔",
 "expert_room.machine_ram": "اس مشین پر <b>{total}</b> RAM ہے؛ ایپ {budget} استعمال کر سکتی ہے۔",
 "expert_room.minimum_ram_short": "⚠️ اس کمرے کو <b>{needed}</b> درکار ہے اور ایپ کا بجٹ {available} ہے: یہ جم نہیں ہوگا۔",
 "expert_room.recommended_ram_short": "⚠️ کمرے کے مکمل سیاق کو <b>{needed}</b> درکار ہوتا اور بجٹ {available} ہے: شرکاء کا سیاق کم ہو جائے گا۔",
 "expert_room.blocked_ram_weights": "⛔ اس کمرے کے مقامی ماڈلز {size} RAM لیتے ہیں اور ایپ کا بجٹ {available} ہے۔ یہ جم نہیں ہوگا: ایک شرکاء ہٹائیں یا چھوٹے ماڈلز استعمال کریں۔",
 "expert_room.blocked_ram_context": "⛔ اس کمرے کے مقامی ماڈلز کو {size} RAM درکار ہے (ماڈلز + سیاق میموری) اور ایپ کا بجٹ {available} ہے۔ یہ جم نہیں ہوگا: ایک شرکاء ہٹائیں یا چھوٹے ماڈلز استعمال کریں۔",
},
"qu": {
 "chat.reasoning_only_answer": "{model} mana chaynatapaq mana rurayqan chinkaqtaq manaraq rurichisqa: payllamanta ruraylla. Payllaykama:",
 "settings.reasoning_effort_default_short": "Mana suyay",
 "settings.reasoning_effort_low_short": "Pisi",
 "settings.reasoning_effort_medium_short": "Chawpi",
 "settings.reasoning_effort_high_short": "Hatun",
 "settings.reasoning_effort_max_short": "Hatunmanta",
 "expert_room.minimum_ram": "Kay wasi kam RAM: <b>{ram}</b> (modelokuna {weights} + pisi willay).",
 "expert_room.recommended_ram": "Wasi hunt'a willaypaq willasqa RAM: <b>{ram}</b>.",
 "expert_room.machine_ram": "Kay makinapi <b>{total}</b> RAM kaq kan; aplicasyon <b>{budget}</b> llamk'achina.",
 "expert_room.minimum_ram_short": "⚠️ Kay wasi <b>{needed}</b> munasqa, aplicasyonpaq presupuesto {available}: mana tinkichqachu.",
 "expert_room.recommended_ram_short": "⚠️ Wasi hunt'a willay <b>{needed}</b> munasqa, presupuesto {available}: utaqkuna wataqkunapa willaypi pisiyachkan.",
 "expert_room.blocked_ram_weights": "⛔ Kay wasipi llamk'aq modelokuna {size} RAM hap'isqa, aplicasyonpaq presupuesto {available}: mana tinkichqachu: hina wataqta utqurichu utaq hatun mana llamk'aqta llamk'achi.",
 "expert_room.blocked_ram_context": "⛔ Kay wasipi llamk'aq modelokunaman {size} RAM munasqa (modelokuna + willaypaq yachaynin), aplicasyonpaq presupuesto {available}: mana tinkichqachu: hina wataqta utqurichu utaq hatun mana llamk'aqta llamk'achi.",
},
"ay": {
 "chat.reasoning_only_answer": "{model} mana aru pachapasita kiti chimpu: payllawaskan llasaqta. Payllawaskanmi:",
 "settings.reasoning_effort_default_short": "Mana nivel",
 "settings.reasoning_effort_low_short": "Pisi",
 "settings.reasoning_effort_medium_short": "Chawpi",
 "settings.reasoning_effort_high_short": "Hatun",
 "settings.reasoning_effort_max_short": "Hatunmanta",
 "expert_room.minimum_ram": "Kay wasi patapasita RAM: <b>{ram}</b> (modelokuna {weights} + pisi yachaynin).",
 "expert_room.recommended_ram": "Wasi hunt'a yachayninpaq willasqa RAM: <b>{ram}</b>.",
 "expert_room.machine_ram": "Kay makinapa <b>{total}</b> RAM kaq kan; aplicasyun <b>{budget}</b> llamkachina.",
 "expert_room.minimum_ram_short": "⚠️ Kay wasi <b>{needed}</b> munasqa, aplicasyunpaq presupuesto {available}: mana tinkichqachu.",
 "expert_room.recommended_ram_short": "⚠️ Wasi hunt'a yachaynin <b>{needed}</b> munasqa, presupuesto {available}: wataqkunapa yachaynin pisiyachkan.",
 "expert_room.blocked_ram_weights": "⛔ Kay wasipi llamk'aq modelokuna {size} RAM hap'isqa, aplicasyunpaq presupuesto {available}: mana tinkichqachu: hina wataqta utqurichu utaq hatun mana llamk'aqta llamkachi.",
 "expert_room.blocked_ram_context": "⛔ Kay wasipi llamk'aq modelokunaman {size} RAM munasqa (modelokuna + yachay yachaynin), aplicasyunpaq presupuesto {available}: mana tinkichqachu: hina wataqta utqurichu utaq hatun mana llamk'aqta llamkachi.",
},
}


def set_key(data, dotted, value):
    parts = dotted.split(".")
    node = data
    for p in parts[:-1]:
        if p not in node or not isinstance(node[p], dict):
            node[p] = {}
        node = node[p]
    node[parts[-1]] = value


def main():
    lang_dir = os.path.join(ROOT, "lang")
    cambios = 0
    for code, claves in T.items():
        path = os.path.join(lang_dir, f"{code}.json")
        if not os.path.exists(path):
            print(f"  ! falta {code}.json")
            continue
        with open(path, encoding="utf-8") as f:
            data = json.load(f, object_pairs_hook=collections.OrderedDict)
        for dotted, valor in claves.items():
            actual = data
            partes = dotted.split(".")
            existe = True
            for p in partes[:-1]:
                if p not in actual or not isinstance(actual[p], dict):
                    existe = False
                    break
                actual = actual[p]
            if not existe or partes[-1] not in actual:
                cambios += 1
            set_key(data, dotted, valor)
        with open(path, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
            f.write("\n")
        print(f"  ✓ {code}.json ({len(claves)} claves)")
    print(f"\nListo. {cambios} claves nuevas.")


if __name__ == "__main__":
    main()

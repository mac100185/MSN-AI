#!/usr/bin/env python3
"""
Anade la clave "prompt_generator.required_fields" a los 22 idiomas.

Por que (QA.5): el README dice que el generador de prompts necesita como
minimo Rol, Contexto y Tareas, pero el codigo NO lo comprobaba: con el
formulario en blanco el boton "Generar Prompt"aba un prompt VACIO y lo
mostraba como si fuera valido. El usuario lo guardaba en la biblioteca y
se encontraba con un prompt sin contenido.

Ahora la app avisa de los campos que faltan y no genera nada.

Uso: python3 tests/tools/update_prompt_required_i18n.py
"""
import collections
import json
import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
LANG = os.path.join(ROOT, "lang")

# El texto menciona los tres campos que son obligatorios. Se listan con
# comas porque en algunos idiomas la lista necesita otra puntuacion.
TEXTO = {
    "es": "Completa al menos el Rol, el Contexto y las Tareas para generar el prompt.",
    "en": "Fill in at least the Role, the Context and the Tasks to generate the prompt.",
    "ar": "املأ على الأقل الحقل Role و Context و Tasks لإنشاء الموجّه.",
    "ay": "Uñay role, context ukut maymanta tasks chaskichiyta chayta kikinchiyta kikin.",
    "bn": "প্রম্পট তৈরি করতে অন্তত Role, Context এবং Tasks পূরণ করুন।",
    "de": "Fülle mindestens Rolle, Kontext und Aufgaben aus, um den Prompt zu erzeugen.",
    "fr": "Renseignez au moins le Rôle, le Contexte et les Tâches pour générer le prompt.",
    "hi": "प्रॉम्प्ट बनाने के लिए कम से कम Role, Context और Tasks भरें।",
    "id": "Isi setidaknya Peran, Konteks, dan Tugas untuk membuat prompt.",
    "ja": "プロンプトを生成するには、少なくとも役割・背景・タスクを入力してください。",
    "ko": "프롬프트를 생성하려면 최소한 역할, 맥락, 작업을 입력하세요.",
    "mr": "प्रॉम्प्ट तयार करण्यासाठी किमान Role, Context आणि Tasks भरा.",
    "pa": "ਪ੍ਰੋਮਪਟ ਬਣਾਉਣ ਲਈ ਘੱਟੋਂ Role, Context ਅਤੇ Tasks ਭਰੋ।",
    "pt": "Preencha pelo menos o Papel, o Contexto e as Tarefas para gerar o prompt.",
    "qu": "Role, Context, Tasks imakllatan chayta kikinchiyta kikin.",
    "ru": "Заполните хотя бы поля Роль, Контекст и Задачи, чтобы создать промпт.",
    "ta": "புரொம்ப்டை உருவாக்க Role, Context மற்றும் Tasks களை குறைந்தது நிரப்பவும்.",
    "te": "ప్రామ్ప్ట్‌ను సృష్టించడానికి కనీసం Role, Context మరియు Tasks ను నింపండి.",
    "tr": "Prompt'u oluşturmak için en az Rol, Bağlam ve Görevler alanlarını doldurun.",
    "ur": "پرامپٹ بنانے کے لیے کم از کم Role، Context اور Tasks بھریں۔",
    "vi": "Điền ít nhất Vai trò, Ngữ cảnh và Nhiệm vụ để tạo prompt.",
    "zh": "至少填写角色、背景和任务后再生成提示词。",
}


def main():
    cambios = 0
    for nombre in sorted(os.listdir(LANG)):
        if not nombre.endswith(".json") or nombre == "index.json":
            continue
        codigo = nombre[:2]
        if codigo not in TEXTO:
            print(f"  ⚠️  {nombre}: sin traduccion, se salta")
            continue
        ruta = os.path.join(LANG, nombre)
        with open(ruta, encoding="utf-8") as f:
            datos = json.load(f, object_pairs_hook=collections.OrderedDict)

        generador = datos.setdefault("prompt_generator", collections.OrderedDict())
        anterior = generador.get("required_fields")
        generador["required_fields"] = TEXTO[codigo]

        with open(ruta, "w", encoding="utf-8") as f:
            json.dump(datos, f, ensure_ascii=False, indent=2)
            f.write("\n")

        if anterior != TEXTO[codigo]:
            cambios += 1
            estado = "actualizado"
        else:
            estado = "sin cambios"
        print(f"  ✅ {nombre}: {estado}")

    print(f"\n  {cambios} ficheros actualizados.")


if __name__ == "__main__":
    main()

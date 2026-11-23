#!/usr/bin/env python3
"""Mide si el razonamiento que aparece en la conversacion esta truncado
respecto a la longitud que el servidor dijo haber generado.

El log del navegador (que el usuario copio) y la longitud registrada por la
app deben coincidir. Si no, la app esta recortando por el camino.
"""
import re

LOG = "tmp_msn/logs.txt"

# Con gestor de contexto: el fichero se cierra siempre, aunque el script
# falle despues (ruff SIM115).
with open(LOG, encoding="utf-8") as fh:
    texto = fh.read()

# 1) Longitudes que registro la app.
registro = re.findall(
    r"Razonamiento (?:publicado aparte|separado del mensaje) \((\d+) caracteres\)",
    texto,
)
print("Longitudes registradas por la app:")
for i, n in enumerate(registro):
    print(f"  #{i+1}: {n} caracteres")

# 2) Bloques de la conversacion copiada por el usuario.
#    Formato: "IA (modelo) HH:MM\n<texto>" ... "----------" / separadores.
bloques = re.split(r"-{10,}\n-{10,}\n", texto)
print(f"\nBloques de conversacion encontrados: {len(bloques)}")

for i, bloque in enumerate(bloques):
    # Localizar "IA (modelo) HH:MM"
    for m in re.finditer(r"IA \(([^)]+)\) (\d{2}:\d{2})\n", bloque):
        modelo = m.group(1)
        inicio = m.end()
        # El mensaje termina en la siguiente "IA (" o "Tú " o al final.
        siguiente = re.search(r"\n(IA \(|Tú \d{2}:\d{2})", bloque[inicio:])
        fin = inicio + (siguiente.start() if siguiente else len(bloque) - inicio)
        cuerpo = bloque[inicio:fin]
        # El separador "-----...-----" marca el fin del mensaje.
        cuerpo = re.split(r"\n-{5,}", cuerpo)[0]
        print(
            f"\n  Bloque {i+1} · {modelo} · {len(cuerpo)} caracteres visibles"
        )
        fin_muestra = cuerpo[-160:].replace("\n", "\\n")
        print(f"    final: …{fin_muestra}")

#!/bin/bash
# Batería de pruebas de MSN-AI.
#
# Uso:
#   bash tests/run.sh              # unitarias + integración (rápido, sin dependencias)
#   bash tests/run.sh --live       # además, prueba contra el Ollama real
#   bash tests/run.sh --e2e        # además, pruebas end-to-end en navegador
#   bash tests/run.sh --e2e-all    # E2E completas, incluidas las lentas
#   bash tests/run.sh --watch      # repite las unitarias cada 5 s
#
# Requisitos:
#   node      (obligatorio)
#   python3   (opcional: solo para las herramientas de i18n de tests/tools/)
#   Chrome    (opcional: solo para --e2e; se puede indicar con CHROME_PATH)
#   Ollama    (opcional: solo para --live)

set -u

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TESTS="$REPO/tests"
UNIT="$TESTS/unit"
LIVE_DIR="$TESTS/live"
E2E="$TESTS/e2e"
TOOLS="$TESTS/tools"

RUN_LIVE=0
RUN_E2E=0
RUN_E2E_ALL=0
WATCH=0

for arg in "$@"; do
  case "$arg" in
    --live) RUN_LIVE=1 ;;
    --e2e) RUN_E2E=1 ;;
    --e2e-all) RUN_E2E=1; RUN_E2E_ALL=1 ;;
    --watch) WATCH=1 ;;
    -h|--help)
      sed -n '2,20p' "$0" | sed 's/^# \{0,1\}//'
      exit 0 ;;
    *) echo "Opción desconocida: $arg"; exit 2 ;;
  esac
done

# --------------------------------------------------------------- watch
if [ "$WATCH" = "1" ]; then
  echo "🔄 Modo watch: se repetirá cada 5 segundos (Ctrl+C para salir)"
  while true; do
    clear
    node "$UNIT/test_rate_limiter.js" 2>&1 | grep -E "^(  ✅|  ❌|===|RESULTADO)"
    node "$UNIT/test_expert_room.js" 2>&1 | grep -E "^(  ✅|  ❌|===|RESULTADO)"
    node "$UNIT/test_fixes_E1_E6.js" 2>&1 | grep -E "^(  ✅|  ❌|===|RESULTADO)"
    node "$UNIT/test_fixes_E7_E10.js" 2>&1 | grep -E "^(  ✅|  ❌|===|RESULTADO)"
    node "$UNIT/test_fixes_E11_E14.js" 2>&1 | grep -E "^(  ✅|  ❌|===|RESULTADO)"
    node "$UNIT/test_fixes_E15.js" 2>&1 | grep -E "^(  ✅|  ❌|===|RESULTADO)"
    node "$UNIT/test_despliegues.js" 2>&1 | grep -E "^(  ✅|  ❌|===|RESULTADO)"
    node "$UNIT/test_despliegues_windows_e42.js" 2>&1 | grep -E "^(  ✅|  ❌|===|RESULTADO)"
    node "$UNIT/test_higiene_pruebas.js" 2>&1 | grep -E "^(  ✅|  ❌|===|RESULTADO)"
    node "$UNIT/test_fixes_E17.js" 2>&1 | grep -E "^(  ✅|  ❌|===|RESULTADO)"
    node "$UNIT/test_fixes_E18.js" 2>&1 | grep -E "^(  ✅|  ❌|===|RESULTADO)"
    node "$UNIT/test_fixes_E20_E21.js" 2>&1 | grep -E "^(  ✅|  ❌|===|RESULTADO)"
    node "$UNIT/test_fixes_E22.js" 2>&1 | grep -E "^(  ✅|  ❌|===|RESULTADO)"
    node "$UNIT/test_fixes_E23.js" 2>&1 | grep -E "^(  ✅|  ❌|===|RESULTADO)"
    node "$UNIT/test_fixes_E25.js" 2>&1 | grep -E "^(  ✅|  ❌|===|RESULTADO)"
    node "$UNIT/test_fixes_E26.js" 2>&1 | grep -E "^(  ✅|  ❌|===|RESULTADO)"
    node "$UNIT/test_fixes_E28.js" 2>&1 | grep -E "^(  ✅|  ❌|===|RESULTADO)"
    node "$UNIT/test_fixes_E29.js" 2>&1 | grep -E "^(  ✅|  ❌|===|RESULTADO)"
    node "$UNIT/test_fixes_E30.js" 2>&1 | grep -E "^(  ✅|  ❌|===|RESULTADO)"
    node "$UNIT/test_fixes_E31.js" 2>&1 | grep -E "^(  ✅|  ❌|===|RESULTADO)"
    node "$UNIT/test_fixes_E32.js" 2>&1 | grep -E "^(  ✅|  ❌|===|RESULTADO)"
    node "$UNIT/test_fixes_E33.js" 2>&1 | grep -E "^(  ✅|  ❌|===|RESULTADO)"
    node "$UNIT/test_fixes_E34.js" 2>&1 | grep -E "^(  ✅|  ❌|===|RESULTADO)"
    node "$UNIT/test_fixes_E35.js" 2>&1 | grep -E "^(  ✅|  ❌|===|RESULTADO)"
    node "$UNIT/test_fixes_E36.js" 2>&1 | grep -E "^(  ✅|  ❌|===|RESULTADO)"
    node "$UNIT/test_fixes_E37.js" 2>&1 | grep -E "^(  ✅|  ❌|===|RESULTADO)"
    node "$UNIT/test_fixes_E38.js" 2>&1 | grep -E "^(  ✅|  ❌|===|RESULTADO)"
    node "$UNIT/test_fixes_E39.js" 2>&1 | grep -E "^(  ✅|  ❌|===|RESULTADO)"
    node "$UNIT/test_fixes_E40.js" 2>&1 | grep -E "^(  ✅|  ❌|===|RESULTADO)"
    node "$UNIT/test_fixes_E41.js" 2>&1 | grep -E "^(  ✅|  ❌|===|RESULTADO)"
    node "$UNIT/test_fixes_E43.js" 2>&1 | grep -E "^(  ✅|  ❌|===|RESULTADO)"
    node "$UNIT/test_fixes_E44.js" 2>&1 | grep -E "^(  ✅|  ❌|===|RESULTADO)"
    node "$UNIT/test_fixes_E45.js" 2>&1 | grep -E "^(  ✅|  ❌|===|RESULTADO)"
    node "$UNIT/test_fixes_E46.js" 2>&1 | grep -E "^(  ✅|  ❌|===|RESULTADO)"
    node "$UNIT/test_fixes_E47.js" 2>&1 | grep -E "^(  ✅|  ❌|===|RESULTADO)"
    node "$UNIT/test_fixes_E48.js" 2>&1 | grep -E "^(  ✅|  ❌|===|RESULTADO)"
    node "$UNIT/test_fixes_E49.js" 2>&1 | grep -E "^(  ✅|  ❌|===|RESULTADO)"
    node "$UNIT/test_auditor_export_txt.js" 2>&1 | grep -E "^(  ✅|  ❌|===|RESULTADO)"
    sleep 5
  done
fi

echo "╔══════════════════════════════════════════════════════════════╗"
echo "║   MSN-AI — Batería de pruebas                                  ║"
echo "╚══════════════════════════════════════════════════════════════╝"
echo

TOTAL=0
FALLOS=0
# Las E2E se cuentan aparte: son muchas y no forman parte de los "grupos"
# de la suite (que son los que se numeran).
E2E_TOTAL=0
# Grupos que existen pero no se ejecutan (la prueba en vivo sin --live).
OMITIDAS=0

run() {
  # run <etiqueta> <fichero> [patrón de filtrado]
  local etiqueta="$1" fichero="$2"
  local salida rc
  salida="$(node "$fichero" 2>&1)"
  rc=$?
  echo "$salida" | grep -E "^(  ✅|  ❌|=== |===$|RESULTADO)"
  if [ "$rc" != "0" ]; then
    FALLOS=$((FALLOS + 1))
    echo "  ⚠️  $etiqueta: el proceso terminó con código $rc"
  fi
  TOTAL=$((TOTAL + 1))
  echo
}

# --- 1. Sintaxis -----------------------------------------------------------
echo "▸ 1/107 Comprobando la sintaxis de msn-ai.js"
if node --check "$REPO/msn-ai.js" 2>&1; then
  echo "  ✅ msn-ai.js sin errores de sintaxis"
else
  echo "  ❌ Error de sintaxis en msn-ai.js"
  exit 1
fi
# Este grupo tambien cuenta (no va por `run`): el total del final tiene que
# coincidir con el numero de etiquetas.
TOTAL=$((TOTAL + 1))
echo

# --- 2..5 Pruebas automaticas ---------------------------------------------
echo "▸ 2/107 Pruebas unitarias del limitador (bugs A, B, C, D, E, F)"
run "limitador" "$UNIT/test_rate_limiter.js"

echo "▸ 3/107 Pruebas de integracion de la sala de expertos"
run "integracion" "$UNIT/test_expert_room.js"

echo "▸ 4/107 Pruebas de las correcciones E1-E6 (contexto, prefijo, i18n, thinking)"
run "E1-E6" "$UNIT/test_fixes_E1_E6.js"

echo "▸ 5/107 Pruebas de las correcciones E7-E10 y posteriores (debate, 410, RAM, razonamiento)"
run "E7-E10" "$UNIT/test_fixes_E7_E10.js"

echo "▸ 6/107 Pruebas de las correcciones E11-E14 (historial, zumbido, monitor, retiro)"
run "E11-E14" "$UNIT/test_fixes_E11_E14.js"

echo "▸ 7/107 Pruebas de las correcciones E15 (cabecera con el modelo, respuesta parcial)"
run "E15" "$UNIT/test_fixes_E15.js"

echo "▸ 8/107 Pruebas de las correcciones E17 (velocidad, presupuesto, contexto por RAM)"
run "E17" "$UNIT/test_fixes_E17.js"

echo "▸ 9/107 Pruebas de las correcciones E18 (respuestas cortadas por el límite)"
run "E18" "$UNIT/test_fixes_E18.js"

echo "▸ 10/107 Pruebas de las correcciones E20-E21 (presupuesto medido, compactación)"
run "E20-E21" "$UNIT/test_fixes_E20_E21.js"

echo "▸ 11/107 Pruebas de las correcciones E22 (tiempos de espera, CPU, compactación)"
run "E22" "$UNIT/test_fixes_E22.js"

echo "▸ 12/107 Pruebas de las correcciones E23 (matemáticas, respuestas cortadas, carril local)"
run "E23" "$UNIT/test_fixes_E23.js"

echo "▸ 13/107 Pruebas de las correcciones E24 (system prompt propio de cada sala)"
run "E24" "$UNIT/test_fixes_E24.js"

echo "▸ 14/107 Pruebas de las correcciones E25 (contexto, adjuntos y presupuesto de las salas)"
run "E25" "$UNIT/test_fixes_E25.js"

echo "▸ 15/107 Pruebas de las correcciones E26 (RAM, contexto y bloqueo de salas)"
run "E26" "$UNIT/test_fixes_E26.js"

echo "▸ 16/107 Pruebas de las correcciones E28 (adjuntos, OCR, contexto y carril local)"
run "E28" "$UNIT/test_fixes_E28.js"

echo "▸ 17/107 Pruebas de las correcciones E29 (presupuesto, respuestas vacías y cortadas)"
run "E29" "$UNIT/test_fixes_E29.js"

echo "▸ 18/107 Pruebas de las correcciones E30 (nivel de esfuerzo del razonamiento)"
run "E30" "$UNIT/test_fixes_E30.js"

echo "▸ 19/107 Pruebas de las correcciones E31 (nivel por chat y por participante)"
run "E31" "$UNIT/test_fixes_E31.js"

echo "▸ 20/107 Pruebas de las correcciones E32 (nivel, estilos, parpadeo y RAM)"
run "E32" "$UNIT/test_fixes_E32.js"

echo "▸ 21/107 Pruebas de las correcciones E33 (boton de la sala, turnos, cloud y nivel)"
run "E33" "$UNIT/test_fixes_E33.js"

echo "▸ 22/107 Pruebas de las correcciones E34 (niveles honestos por modelo)"
run "E34" "$UNIT/test_fixes_E34.js"

echo "▸ 23/107 Pruebas de las correcciones E35 (la respuesta cortada no es un error)"
run "E35" "$UNIT/test_fixes_E35.js"

echo "▸ 24/107 Pruebas de las correcciones E36 (la continuacion por prefill)"
run "E36" "$UNIT/test_fixes_E36.js"

echo "▸ 25/107 Pruebas de las correcciones E37 (continuacion que no cabe y adjuntos)"
run "E37" "$UNIT/test_fixes_E37.js"

echo "▸ 26/107 Pruebas de las correcciones E38 (stream partido, error fuera y repeticion)"
run "E38" "$UNIT/test_fixes_E38.js"

echo "▸ 27/107 Pruebas de las correcciones E39 (el boton Continuar)"
run "E39" "$UNIT/test_fixes_E39.js"

echo "▸ 28/107 Pruebas de las correcciones E40 (la continuation se avisa y la racha se corta en vivo)"
run "E40" "$UNIT/test_fixes_E40.js"

echo "▸ 29/107 Pruebas de las correcciones E41 (la respuesta corrupta se limpia)"
run "E41" "$UNIT/test_fixes_E41.js"

echo "▸ 30/107 Pruebas de las correcciones E43 (la continuacion no rompe el codigo)"
run "E43" "$UNIT/test_fixes_E43.js"

echo "▸ 31/107 Pruebas de las correcciones E44 (la presentacion del codigo)"
run "E44" "$UNIT/test_fixes_E44.js"

echo "▸ 32/107 Pruebas de las correcciones E45 (el buscador y los ejemplos)"
run "E45" "$UNIT/test_fixes_E45.js"

echo "▸ 33/107 Pruebas de las correcciones E46 (el turno avisa y el degradado se corta)"
run "E46" "$UNIT/test_fixes_E46.js"

echo "▸ 34/107 Pruebas de las correcciones E47 (consola limpia, buscador y costura)"
run "E47" "$UNIT/test_fixes_E47.js"

echo "▸ 35/107 Pruebas de las correcciones E48 (persistencia, costura y buscador)"
run "E48" "$UNIT/test_fixes_E48.js"

echo "▸ 36/107 Pruebas de las correcciones E49 (arranque, resumen y contexto)"
run "E49" "$UNIT/test_fixes_E49.js"

echo "▸ 37/107 Pruebas de las correcciones E50 (la continuacion no rompe el codigo)"
run "E50" "$UNIT/test_fixes_E50.js"

echo "▸ 38/107 Pruebas de las correcciones E51 (el modelo ve su entrega y el resumen recuerda)"
run "E51" "$UNIT/test_fixes_E51.js"

echo "▸ 39/107 Pruebas de las correcciones E53 (el codigo ensambla, el scroll y los avisos)"
run "E53" "$UNIT/test_fixes_E53.js"

echo "▸ 40/107 Pruebas del corte por presupuesto (E53: el turno no se gasta entero)"
run "E53-presupuesto" "$UNIT/test_fixes_E53_presupuesto.js"

echo "▸ 41/107 Pruebas del primer turno (E53: que decide la app el razonamiento)"
run "E53-primer-turno" "$UNIT/test_fixes_E53_primer_turno.js"

echo "▸ 42/107 Pruebas del estado 'apagado automaticamente' (E53: visible y reversible)"
run "E53-auto-off" "$UNIT/test_fixes_E53_auto_off.js"

echo "▸ 43/107 Pruebas de las fases de la sala (E53: orden fijo y modo debate)"
run "E53-sala-fases" "$UNIT/test_fixes_E53_sala_fases.js"

echo "▸ 44/107 Pruebas del streaming de la sala (E53: el texto aparece al escribir)"
run "E53-sala-streaming" "$UNIT/test_fixes_E53_sala_streaming.js"

echo "▸ 45/107 Revision de las fases de la sala (E53: lo que se coló)"
run "E53-sala-revision" "$UNIT/test_fixes_E53_sala_revision.js"

echo "▸ 46/107 Los fallos de la QA del 02/12/2026 (E53: el boton Continuar y el aviso pegado)"
run "E53-qa-continuar" "$UNIT/test_fixes_E53_qa_continuar.js"

echo "▸ 47/107 Pruebas del boton Continuar del chat individual (E54: el boton y el scroll)"
run "E54-continuar-dom" "$UNIT/test_fixes_E54_continuar_dom.js"

echo "▸ 48/107 Pruebas del contexto segun donde corran los modelos (E55: la nube no tiene tope)"
run "E55-contexto-nube" "$UNIT/test_fixes_E55_contexto_nube.js"


echo "▸ 49/107 Pruebas del coste de render (E56: el streaming no repite el trabajo)"
run "E56-coste-render" "$UNIT/test_fixes_E56_coste_render.js"

# --- QA: el recorrido de la app (E57) -----------------------------------
echo "▸ 50/107 QA.1: las cifras del README cuadran con el codigo"
run "readme-cifras" "$UNIT/test_readme_cifras.js"

echo "▸ 51/107 QA.2: el inventario de controles (cada boton esta cableado y traducido)"
run "qa-inventario" "$UNIT/test_qa_inventario.js"

echo "▸ 52/107 QA.3: el mapa de cobertura (cada control tiene su prueba)"
run "qa-mapa" "$UNIT/test_qa_mapa.js"

echo "▸ 53/107 QA.4: la configuracion (las tres pestanas y sus campos)"
run "qa-ajustes" "$UNIT/test_qa_ajustes.js"

echo "▸ 54/107 QA.5: el control del razonamiento (interruptor y niveles)"
run "qa-razonamiento" "$UNIT/test_qa_razonamiento.js"

echo "▸ 55/107 QA.6: el generador de prompts y su biblioteca"
run "qa-prompts" "$UNIT/test_qa_prompts.js"

echo "▸ 56/107 QA.7: el chat individual (barra, lista y ciclo del chat)"
run "qa-chat" "$UNIT/test_qa_chat.js"

echo "▸ 57/107 QA.8: la sala de expertos (crear, prompt propio, debate)"
run "qa-sala" "$UNIT/test_qa_sala.js"

echo "▸ 58/107 QA.9: los modales (editar, borrar, conflictos, resumen)"
run "qa-modales" "$UNIT/test_qa_modales.js"

echo "▸ 59/107 QA.10: la continuacion (scroll, aviso y coherencia del historial)"
run "qa-continuacion" "$UNIT/test_qa_continuacion.js"

echo "▸ 60/107 QA.11: el codigo incompleto se detecta (el modelo lo entrega roto)"
run "qa-codigo-incompleto" "$UNIT/test_qa_codigo_incompleto.js"

echo "▸ 61/107 QA.12: la coherencia de las conversaciones (con las de la QA)"
run "qa-coherencia" "$UNIT/test_qa_coherencia.js"




echo "▸ 62/107 QA.13: el parser de sintaxis (E57: la linea exacta del error)"
run "qa-parser-sintaxis" "$UNIT/test_qa_parser_sintaxis.js"

echo "▸ 63/107 QA.14: las librerías dentro del proyecto (E58: sin internet)"
run "qa-vendor-e58" "$UNIT/test_qa_vendor_e58.js"

echo "▸ 64/107 QA.15: la continuación automática de la respuesta cortada"
run "qa-auto-continuar-e58" "$UNIT/test_qa_auto_continuar_e58.js"

echo "▸ 65/107 QA.16: el informe del hardware y del sistema operativo (E59)"
run "qa-informe-entorno-e59" "$UNIT/test_qa_informe_entorno_e59.js"

echo "▸ 66/107 QA.17: la costura de la continuacion y el codigo roto (E60)"
run "qa-costura-e60" "$UNIT/test_qa_costura_continuacion_e60.js"

echo "▸ 67/107 QA.18: el control de los extractores de codigo (E61)"
run "qa-extractores-e61" "$UNIT/test_lint_extractores_e61.js"

echo "▸ 68/107 QA.19: el boton Continuar que pide una correccion de codigo (E62)"
run "qa-corregir-codigo-e62" "$UNIT/test_qa_corregir_codigo_e62.js"

echo "▸ 69/107 QA.20: el corte de la repeticion no pierde lo ya escrito (E64)"
run "qa-corte-repeticion-e64" "$UNIT/test_qa_corte_repeticion_e64.js"

echo "▸ 70/107 QA.21: las pruebas se adaptan a la ronda de QA (E63)"
run "qa-evidencia-adaptativa-e63" "$UNIT/test_qa_evidencia_adaptativa_e63.js"

echo "▸ 71/107 Auditoría del ambito (referencias cruzadas entre metodos)"
run "ambito" "$UNIT/verify_ambito.js"

echo "▸ 72/107 Auditoría de los despliegues (Docker, Linux, Windows, macOS)"
run "despliegues" "$UNIT/test_despliegues.js"

echo "▸ 73/107 Auditoría del despliegue de Windows (E42: listo para QA)"
run "windows-e42" "$UNIT/test_despliegues_windows_e42.js"

echo "▸ 74/107 Auditoría de la higiene de las pruebas (no dejan basura)"
run "higiene" "$UNIT/test_higiene_pruebas.js"

echo "▸ 75/107 Auditoría del auditor de exports (modelos con ':' y finales HTML)"
run "auditor" "$UNIT/test_auditor_export_txt.js"

# --- 13. Migracion del prompt de fabrica -----------------------------------
echo "▸ 76/107 Auditoría del propio runner (los grupos están bien numerados)"
run "auditor-runner" "$UNIT/test_auditor_runner.js"

echo "▸ 77/107 Auditoría de seguridad (OWASP): la API de chats, el path traversal y el XSS"
run "seguridad" "$TOOLS/auditar_seguridad.mjs"

echo "▸ 78/107 Verificando la migración del prompt de fábrica (hashes)"
run "migracion" "$UNIT/verify_prompt_migration.js"

# --- 13. Servidor Ollama real ---------------------------------------------
echo "▸ 79/107 Pruebas de la ronda de QA del 04/12/2026 (E65: niveles, STOP, render, limpiar y presupuesto)"
run "E65" "$UNIT/test_fixes_E65.js"

echo "▸ 80/107 El recorte de presupuesto solo aplica a los modelos locales (E66)"
run "E66" "$UNIT/test_fixes_E66.js"

echo "▸ 81/107 La app no se congela con una respuesta larga (E67)"
run "E67" "$UNIT/test_fixes_E67.js"

echo "▸ 82/107 La valla pegada al encabezado, el recorte en la nube y el scroll (E68)"
run "E68" "$UNIT/test_fixes_E68.js"

echo "▸ 83/107 La racha degenerada, los prefijos ajenos y el congelamiento (E69)"
run "E69" "$UNIT/test_fixes_E69.js"

# E70: la REVISION desde contexto fresco.
#
# Quien escribe el codigo y quien lo revisa en el mismo contexto tiene un
# sesgo: ya se sabe lo que se quiso hacer y se lee como se quiso hacer. En
# la ronda E69 el agente introdujo DOS regresiones propias y las detecto
# porque los tests fallaron, no porque las viera.
#
# Este revisor lee el cambio SIN ese contexto (solo el diff, el codigo
# alrededor y las reglas del repo) y comprueba lo verificable: que las
# variables de los metodos tocados esten declaradas (el bug de la ronda
# E69), que las llamadas a metodos nuevos sean defensivas, que no haya
# referencias cruzadas nuevas, que las cifras del README cuadren y que
# ningun comentario tenga llaves desequilibradas.
#
# NO juzga el estilo ni la arquitectura: una revision no puede ser
# automatica en eso. Y una revision limpia con CERO hallazgos es un
# resultado VALIDO (no se inventa ninguno para justificar la invocacion).
echo "▸ Revisión desde contexto fresco (E70)"
if node "$REPO/tools/revisar_codigo.js" 2>&1 | grep -E "^(  ✅|  ❌|✅|❌)"; then
  :
fi
REVISION_RC=${PIPESTATUS[0]}
if [ "$REVISION_RC" != "0" ]; then
  TOTAL=$((TOTAL + 1))
  FALLIDOS=$((FALLIDOS + 1))
  echo "  ❌ la revisión desde contexto fresco ha encontrado problemas"
  echo
fi

echo "▸ 84/107 El analizador de ámbito con tree-sitter (E71)"
run "E71-ambito" "$UNIT/test_ambito_js.js"

echo "▸ 85/107 El resaltado de sintaxis (E72)"
run "E72-resaltado" "$UNIT/test_resaltado_e72.js"

echo "▸ 86/107 El servidor sirve los módulos de ES (E72)"
run "E72-modulos" "$UNIT/test_servidor_modulos_e72.js"

echo "▸ 87/107 El comentario de bloque que el modelo deja abierto (E72)"
run "E72-comentario" "$UNIT/test_comentario_abierto_e72.js"

echo "▸ 88/107 La ronda de QA en la nube: respuesta vacia, comentario y degeneracion (E72)"
run "E72-nube" "$UNIT/test_qa_ronda_nube_e72.js"

echo "▸ 89/107 La ronda de QA del 09/12/2026: el '&' suelto, la correccion y el resaltado (E73)"
run "E73-ronda-nube" "$UNIT/test_fixes_E73.js"

echo "▸ 90/107 La ronda de QA del 09/12/2026: el script sin cerrar y la correccion (E74)"
run "E74-ronda-nube" "$UNIT/test_fixes_E74.js"

echo "▸ 91/107 La app con mucha cantidad de codigo generado (E75)"
run "E75-codigo-grande" "$UNIT/test_fixes_E75.js"

echo "▸ 92/107 La ronda de QA del 10/12/2026: el detector de rachas que cortaba el codigo (E77)"
run "E77-racha-del-simulador" "$UNIT/test_fixes_E77.js"

echo "▸ 93/107 La sala de expertos: el bloque se quedaba sin palabras clave (E79)"
run "E79-sala-sin-palabras-clave" "$UNIT/test_fixes_E79.js"

echo "▸ 94/107 La ronda de QA del 11/12/2026: la sala recortaba el mensaje del usuario (E80)"
run "E80-ronda-nube" "$UNIT/test_fixes_E80.js"

echo "▸ 95/107 La ronda de QA del 12/12/2026: el codigo pegado se destruia al pintarse (E81)"
run "E81-codigo-pegado" "$UNIT/test_fixes_E81.js"

echo "▸ 96/107 La bateria de formas de pegado: un .json o un .yaml tampoco se destruyen (E81)"
run "E81-bateria-pegado" "$UNIT/test_fixes_E81_extra.js"

echo "▸ 97/107 La sala de expertos perdia turnos: un participante pensaba mucho y entregaba nada (E82)"
run "E82-turno-desperdiciado" "$UNIT/test_fixes_E82.js"

echo "▸ 98/107 La ronda de QA del 13/12/2026: los nombres de descarga y el recorte del mensaje ajeno (E83)"
run "E83-nombres-y-ajeno" "$UNIT/test_fixes_E83.js"

echo "▸ 99/107 La ronda de QA del 15/12/2026: el HTML del modelo se pintaba como pagina web (E84)"
run "E84-html-vivo" "$UNIT/test_fixes_E84.js"

echo "▸ 100/107 La ronda de QA del 16/12/2026 (Windows): el HTML del modelo se partia en dos (E85)"
run "E85-html-y-lanzador" "$UNIT/test_fixes_E85.js"

echo "▸ 101/107 El multimedia y las herramientas de los modelos (E86)"
run "E86-multimedia-y-herramientas" "$UNIT/test_fixes_E86.js"

echo "▸ 102/107 El registro de herramientas, los permisos y el catálogo progresivo (E87)"
run "E87-registro-y-permisos" "$UNIT/test_fixes_E87.js"

echo "▸ 103/107 El servidor: ficheros, web, MCP propio y MCP de otras apps (E87)"
run "E87-servidor-herramientas" "$UNIT/test_servidor_herramientas.js"

echo "▸ 104/107 La ronda de QA del 18/12/2026: las herramientas que no funcionaban (E88)"
run "E88-herramientas" "$UNIT/test_fixes_E88.js"

echo "▸ 105/107 La ronda de QA del 18/12/2026: el mensaje del usuario en la sala (E89)"
run "E89-mensaje-usuario" "$UNIT/test_fixes_E89.js"

echo "▸ 106/107 El recorte del prompt NO vacia el mensaje del usuario (E89)"
run "E89-recorte-sala" "$UNIT/test_fixes_E89_sala.js"

echo "▸ 107/107 Prueba contra el servidor Ollama real"
if [ "$RUN_LIVE" = "1" ]; then
  if curl -s --max-time 3 http://127.0.0.1:11434/api/version > /dev/null 2>&1; then
    run "live" "$LIVE_DIR/ollama_live.test.js"
  else
    echo "  ⚠️  Ollama no responde en 127.0.0.1:11434 — prueba live omitida"
    OMITIDAS=$((OMITIDAS + 1))
  fi
else
  echo "  ℹ️  Omitida (añade --live para ejecutarla contra Ollama real)"
  OMITIDAS=$((OMITIDAS + 1))
fi
echo

# --- Pruebas end-to-end en navegador ---------------------------------------
if [ "$RUN_E2E" = "1" ]; then
  echo "══════════════════════════════════════════════════════════════"
  echo "  PRUEBAS END-TO-END EN NAVEGADOR"
  echo "══════════════════════════════════════════════════════════════"
  echo

  PUERTO_E2E="${E2E_PORT:-8097}"
  SERVIDOR_PID=""

  # Si el script se interrumpe (Ctrl+C) o termina con error, el servidor de
  # pruebas se cierra igualmente: si se queda huerfano sigue escuchando en el
  # puerto 8097 y ocupa RAM (63 MB) sin que nadie lo use.
  cleanup_server() {
    if [ -n "$SERVIDOR_PID" ] && kill -0 "$SERVIDOR_PID" 2>/dev/null; then
      kill "$SERVIDOR_PID" 2>/dev/null
      wait "$SERVIDOR_PID" 2>/dev/null
    fi
  }
  trap cleanup_server EXIT INT TERM

  # Si una ejecucion ANTERIOR dejo un servidor de pruebas huerfano (se
  # interrumpio el runner), el puerto 8097 sigue ocupado y el arranque de
  # esta falla con EADDRINUSE. Ademas ese huerfano se queda ocupando RAM
  # (unos 63 MB) sin que nadie lo use: es justo el tipo de ruido que el
  # usuario ve en el monitor de procesos.
  #
  # Solo se cierra si el proceso que ocupa el puerto es el servidor de
  # pruebas de ESTE proyecto: nunca se toca un proceso ajeno.
  liberar_puerto() {
    command -v lsof > /dev/null 2>&1 || return 0
    local pids
    pids=$(lsof -nP -iTCP:"$PUERTO_E2E" -sTCP:LISTEN -t 2>/dev/null)
    [ -z "$pids" ] && return 0
    for pid in $pids; do
      if ps -p "$pid" -o command= 2>/dev/null | grep -q "servidor.mjs"; then
        echo "  ℹ️  Cerrando el servidor de pruebas huerfano (PID $pid)"
        kill "$pid" 2>/dev/null
        for _ in 1 2 3 4 5 6 7 8 9 10; do
          kill -0 "$pid" 2>/dev/null || break
          sleep 0.2
        done
        kill -9 "$pid" 2>/dev/null
      fi
    done
  }
  liberar_puerto

  node "$E2E/servidor.mjs" > /tmp/msnai-tests-servidor.log 2>&1 &
  SERVIDOR_PID=$!
  sleep 1
  if ! kill -0 "$SERVIDOR_PID" 2>/dev/null; then
    echo "  ❌ No se pudo arrancar el servidor de pruebas"
    FALLOS=$((FALLOS + 1))
  else
    export E2E_PORT="$PUERTO_E2E"
    export E2E_BASE_URL="http://127.0.0.1:${PUERTO_E2E}"

    E2E_RAPIDAS="verify_migracion_razonamiento.mjs verify_chat_thinking.mjs verify_vivo_y_export.mjs verify_thinking_e2e.mjs verify_compaction_marker.mjs verify_matematicas.mjs verify_prompt_sala.mjs verify_recorte_cards.mjs verify_sala_ram.mjs verify_reasoning_effort.mjs verify_reasoning_per_model.mjs verify_reasoning_niveles_honestos.mjs verify_respuesta_cortada.mjs verify_stream_partido.mjs verify_continuar_e39.mjs verify_continuar_ux_e40.mjs verify_texto_corrupto_e41.mjs verify_e32_ui_ram.mjs verify_e33_ui_turnos.mjs verify_continuar_sala_e43.mjs verify_codigo_presentacion_e44.mjs verify_continuar_bloque_e44.mjs verify_buscador_e45.mjs verify_e46.mjs verify_e47.mjs verify_cosura_e47.mjs verify_persistencia_e48.mjs verify_e49.mjs verify_continuacion_e50.mjs verify_consola_limpia_e50.mjs verify_e51_resumen_ux.mjs verify_auto_off_e53.mjs verify_orden_sala_e53.mjs verify_continuar_e53.mjs verify_contexto_nube_e55.mjs verify_coste_render_e56.mjs verify_qa_interfaz.mjs verify_continuar_scroll_e57.mjs verify_parser_sintaxis_e57.mjs verify_sin_internet_e58.mjs verify_bugs_qa_e58.mjs verify_qa_ronda_e58.mjs verify_costura_e60.mjs verify_corregir_codigo_e62.mjs verify_codigo_html_e64.mjs verify_continuar_degenera_e64.mjs verify_rendimiento_e67.mjs verify_valla_encabezado_e68.mjs verify_congelamiento_e69.mjs qa_escenarios_usuario_e69.mjs verify_resaltado_e72.mjs verify_resaltado_ux_e72.mjs verify_mensaje_desaparece_e72.mjs verify_continuar_bloque_e72.mjs verify_escenario_cloud_e72.mjs verify_prompts_reales_e72.mjs qa_real_prompts_e73.mjs qa_real_prompts_e74.mjs qa_codigo_grande_e75.mjs qa_sala_codigo_grande_e75.mjs qa_banners_e77.mjs qa_ronda_limpia_e78.mjs qa_palabras_clave_e79.mjs qa_ronda_e80.mjs qa_ronda_e81.mjs qa_ronda_e81_flujo.mjs qa_ronda_e82.mjs qa_ronda_e83.mjs qa_ronda_e84.mjs qa_ronda_e85.mjs qa_ronda_e86.mjs qa_ronda_e87.mjs qa_herramientas_e88.mjs qa_calidad_ronda.mjs"
    E2E_LENTAS="verify_carril_local_e53.mjs diag_ui.mjs diag_contexto_razonamiento.mjs verify_cpu_y_cola.mjs verify_razonamiento_off.mjs verify_corte_temprano_e53.mjs verify_streaming_sala_e53.mjs qa_real_e38.mjs qa_real_continuar_e39.mjs qa_real_e51_resumen.mjs qa_real_sala_cloud_e51.mjs qa_real_escenarios_app_e51.mjs qa_real_codigo_ensambla_e53.mjs qa_herramientas_reales_e86.mjs qa_herramientas_vivo_e88.mjs qa_herramientas_rol_qa_e88.mjs qa_sala_mensaje_usuario_e89.mjs qa_herramientas_rol_qa_e89.mjs qa_sala_contexto_e89.mjs"

    for f in $E2E_RAPIDAS; do
      echo "▸ E2E: $f"
      node "$E2E/$f" 2>&1 | grep -E "^(  ✅|  ❌|=== |===$|⚠️)"
      rc=${PIPESTATUS[0]}
      # E49: se dice QUE prueba ha fallado. Antes solo se contaba ("1 grupos
      # con error") y no habia forma de saber cual era.
      if [ "$rc" != "0" ]; then
        echo "  ⚠️  E2E $f: el proceso terminó con código $rc"
        FALLOS=$((FALLOS + 1))
      fi
      E2E_TOTAL=$((E2E_TOTAL + 1))
      echo
    done

    if [ "$RUN_E2E_ALL" = "1" ]; then
      for f in $E2E_LENTAS; do
        echo "▸ E2E (lenta): $f"
        node "$E2E/$f" 2>&1 | grep -E "^(  ✅|  ❌|=== |===$|⚠️)"
        rc=${PIPESTATUS[0]}
        [ "$rc" != "0" ] && FALLOS=$((FALLOS + 1))
        E2E_TOTAL=$((E2E_TOTAL + 1))
        echo
      done
    else
      echo "  ℹ️  E2E lentas omitidas (añade --e2e-all)"
      echo
    fi

    kill "$SERVIDOR_PID" 2>/dev/null
    wait "$SERVIDOR_PID" 2>/dev/null

    # E44: las pruebas que hablan con un modelo local de verdad lo dejan
    # CARGADO en la RAM (Ollama los mantiene unos minutos). Al terminar se le
    # pide que los descarguen: si no, el equipo del usuario se queda con
    # varios GB ocupados y parece que la app no carga los modelos.
    echo "▸ Liberando los modelos que las pruebas dejaron en la RAM"
    node "$REPO/tests/tools/liberar_modelos_ollama.mjs" 2>&1 | grep -E "^(  ✅|  ❌|  ⚠️|  ℹ️)"
    echo
  fi
fi

# --- Resumen ---------------------------------------------------------------
echo "════════════════════════════════════════════════════════════════"
# El resumen dice exactamente cuantos grupos se han ejecutado: los de la
# suite (los numerados) y, aparte, las E2E de navegador.
RESUMEN="$TOTAL grupos"
[ "$OMITIDAS" -gt 0 ] && RESUMEN="$RESUMEN ($OMITIDAS omitida)"
[ "$E2E_TOTAL" -gt 0 ] && RESUMEN="$RESUMEN + $E2E_TOTAL E2E"
if [ "$FALLOS" = "0" ]; then
  echo "✅ TODAS LAS PRUEBAS PASAN ($RESUMEN)"
  echo "════════════════════════════════════════════════════════════════"
  exit 0
else
  echo "❌ HAY PRUEBAS QUE FALLAN ($FALLOS grupos con error)"
  echo "════════════════════════════════════════════════════════════════"
  exit 1
fi

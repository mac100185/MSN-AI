# Pruebas de MSN-AI

Batería de pruebas unitarias, de integración y end-to-end. Vive en el
repositorio a propósito: varios de los bugs que se han corregido eran
**silenciosos** (no daban error, solo un comportamiento incorrecto) y sin una
batería de regresión vuelven en cuanto se toca el código.

---

## Uso rápido

```bash
# Suite automática (rápida, sin dependencias externas)
bash tests/run.sh

# Además, contra el servidor Ollama real
bash tests/run.sh --live

# Además, pruebas end-to-end en navegador (arranca su propio servidor)
bash tests/run.sh --e2e

# E2E completas, incluidas las lentas (varios minutos)
bash tests/run.sh --e2e-all

# Repetir las unitarias cada 5 s, para observar cambios en vivo
bash tests/run.sh --watch
```

Salida esperada: `✅ TODAS LAS PRUEBAS PASAN` y código de salida `0`.

> **Si lanzas una E2E suelta y falla con `timeout esperando: carga`**, no es la
> app: falta el servidor de pruebas. Ver
> [Las E2E necesitan la app servida](#las-e2e-necesitan-la-app-servida).

---

## Estructura

```
tests/
  run.sh                 punto de entrada único
  README.md              este documento
  unit/                  pruebas automáticas (Node puro, sin dependencias)
    test_rate_limiter.js       bugs A–F: lógica del limitador de peticiones
    test_expert_room.js        integración: paralelismo, cancelación, aislamiento de fallos
    test_fixes_E1_E6.js        contexto adaptativo, prefijo de identidad, i18n, thinking
    test_fixes_E7_E10.js       debate, HTTP 410, presupuesto de RAM, razonamiento, exportación
    test_fixes_E11_E14.js      historial sin errores, zumbido en blanco, monitor, retiro persistente
    test_fixes_E15.js          cabecera con el modelo (exportar/imprimir), respuesta parcial
    test_despliegues.js        auditoría de Docker, Linux, Windows y macOS
    test_despliegues_windows_e42.js  auditoría del despliegue de Windows para QA
    test_higiene_pruebas.js    las pruebas no dejan basura en el equipo del usuario
    test_auditor_runner.js    auditoría del propio runner (los grupos están bien numerados)
    test_fixes_E45.js         el buscador del chat y los ejemplos de muchos lenguajes
    test_fixes_E46.js         el turno que se queda sin respuesta, el resaltado ampliado y el markdown
    test_fixes_E47.js         la consola sin 404, el buscador, la costura de la continuación y las descargas
    test_fixes_E48.js         la persistencia de los chats en disco, la costura y el marcador de compactación
    test_fixes_E49.js         el arranque, el resumen como contexto y el peso del historial
    test_fixes_E50.js         la continuación no parte el código ni lo pega
    test_fixes_E51.js         el modelo ve su entrega, el resumen recuerda y el presupuesto del razonamiento
    test_fixes_E43.js         la continuación no rompe el código (recorte por líneas)
    test_fixes_E17.js          velocidad de generación, presupuesto y contexto por RAM
    test_fixes_E18.js          respuestas cortadas por el límite de generación
    test_fixes_E20_E21.js      presupuesto medido del modelo y compactación
    test_fixes_E22.js          tiempo de espera, detección de CPU, compactación
    test_fixes_E23.js          matemáticas, respuestas cortadas y carril local
    test_fixes_E24.js          system prompt propio de cada sala de expertos
    test_fixes_E25.js          contexto, adjuntos y presupuesto de las salas
    test_fixes_E26.js          RAM minima, reparto justo del contexto y bloqueo de salas
    verify_prompt_migration.js migración del prompt de fábrica por hash
    qa_helpers.js           utilidades de la batería QA (extracción de métodos
                             reales, doble de DOM, traductor)
    test_readme_cifras.js   las cifras del README contra el código real
    test_qa_inventario.js   el inventario de controles (cableado, i18n, cobertura)
    test_qa_mapa.js         el mapa de cobertura (cada control tiene su prueba)
    test_qa_ajustes.js      la pestaña de Configuración y sus campos
    test_qa_razonamiento.js el control del razonamiento (interruptor y niveles)
    test_qa_prompts.js      el generador de prompts y su biblioteca
    test_qa_chat.js         el chat individual (barra, lista y ciclo del chat)
    test_qa_sala.js         la sala de expertos (crear, prompt propio, debate)
    test_qa_modales.js      los modales (editar, borrar, conflictos, resumen)
    test_qa_continuacion.js  la continuación (scroll, aviso e historial)
    test_qa_codigo_incompleto.js  el código con llaves descuadradas
    test_qa_coherencia.js      la coherencia de las conversaciones reales
    test_qa_parser_sintaxis.js  el parser de sintaxis (la línea exacta del error)
    test_qa_vendor_e58.js      las librerías dentro del proyecto (sin internet)
    test_qa_auto_continuar_e58.js  la continuación automática de la respuesta
                                  cortada por el presupuesto
    test_qa_informe_entorno_e59.js  el informe del hardware y del sistema
                                  operativo que sale al arrancar
    test_qa_costura_continuacion_e60.js  la costura de la continuación y el
                                  código roto dentro de un bloque HTML
    test_lint_extractores_e61.js  el control de los extractores de código
    test_qa_corregir_codigo_e62.js  el botón Continuar que pide una corrección
                                  de código (y no se queda en bucle)
    test_qa_corte_repeticion_e64.js  el corte de la repetición degenerada no
                                  borra lo que ya estaba escrito
    test_qa_evidencia_adaptativa_e63.js  las pruebas se adaptan a la ronda de
                                  QA (nada de ficheros de una ronda fija)
    extraer_metodo.js           el extractor COMPARTIDO (el que hay que usar)
    verificar_dockerignore.py    comprueba qué entra (y qué no) en la imagen
  qa/                    el mapa de cobertura de la app
    cobertura.json          qué prueba cubre cada control (lo comprueba
                             test_qa_mapa.js: si un control no está aquí, el
                             grupo falla)
  live/                  prueba contra el servidor Ollama real
    ollama_live.test.js
    qa_real_prompts_e73.mjs  los prompts EXACTOS de la ronda de la QA
                               contra los modelos cloud REALES (E73): el
                               '&' suelto no da un 'Continuar' fantasma, el
                               boton pide la correccion, la sala no se
                               auto-continua una respuesta degenerada y el
                               JavaScript dentro del HTML se resalta
    qa_captura_e73.mjs       una captura de la app con la respuesta real
                               (la presentacion, de un vistazo)
    qa_real_prompts_e74.mjs  los prompts EXACTOS de la tercera ronda de la QA
                               contra los modelos cloud REALES (E74): el
                               '<script>' sin cerrar se avisa, la correccion
                               fallida no deja un callejon sin salida y el
                               mensaje del streaming es igual al final
  e2e/                   pruebas en navegador (Chrome DevTools Protocol)
    helper_cdp.mjs            cliente CDP, descubrimiento del navegador, servidor estático
                               (además guarda la consola del navegador en
                               /tmp/msn_console_e2e.log: sin ella, un fallo
                               transitorio de un proveedor se queda sin
                               explicación)
    servidor.mjs              servidor estático para las E2E
    verify_qa_interfaz.mjs        el recorrido de la app: pulsa todos los
                                  botones, la consola tiene que quedar limpia
    verify_continuar_scroll_e57.mjs  la continuación no congela la app ni
                                  pierde el scroll del bloque de código
    verify_parser_sintaxis_e57.mjs  el parser de sintaxis: la línea exacta
                                  del error y cero falsos positivos
    verify_sin_internet_e58.mjs     la app con el CDN bloqueado: formatea,
                                  resalta y analiza el código igual
    verify_bugs_qa_e58.mjs         los bugs de la QA del 03/12/2026: el
                                  código roto a propósito, el aviso de
                                  espera y el tamaño del almacenamiento
    verify_qa_ronda_e58.mjs       ronda de QA: la sala con código con
                                  errores, el fichero largo, la coherencia
                                  de lo que entrega el modelo
    verify_corregir_codigo_e62.mjs  el botón Continuar que pide una corrección
                                  del bloque roto (y no se queda en bucle)
    verify_codigo_html_e64.mjs   un HTML con su JavaScript dentro NO se
                                  acusa de código roto
    verify_continuar_degenera_e64.mjs  al continuar una respuesta degenerada
                                  no se pierde lo ya escrito
                                  del bloque roto (y no se queda en bucle)
    verify_thinking_e2e.mjs        bloque plegable y control de `think` en salas
    verify_texto_corrupto_e41.mjs   la respuesta corrupta del modelo se limpia (E41)
    verify_continuar_ux_e40.mjs     la continuación avisa y la racha se corta en vivo (E40)
    verify_chat_thinking.mjs        bloque plegable en el chat individual
    verify_vivo_y_export.mjs        publicación en vivo, exportación e impresión
    verify_migracion_razonamiento.mjs  migración de los chats antiguos
    verify_cpu_y_cola.mjs           detección de CPU y presupuesto en la cola
    verify_matematicas.mjs         renderizado de las fórmulas LaTeX
    verify_prompt_sala.mjs          system prompt propio de cada sala (E24)
    verify_sala_ram.mjs             RAM, contexto y bloqueo de salas (E26)
    verify_recorte_cards.mjs        recorte de la descripción de las tarjetas
    verify_codigo_presentacion_e44.mjs  la presentación del código en el chat (E44)
    verify_continuar_bloque_e44.mjs   al continuar, el modelo sabe que el bloque sigue abierto (E44)
    verify_buscador_e45.mjs       el buscador del chat y los ejemplos de muchos lenguajes (E45)
    verify_e46.mjs           el aviso de estado del turno, el resaltado ampliado y el markdown (E46)
    verify_e47.mjs           la consola sin 404, el buscador que encuentra la palabra y la costura (E47)
    verify_cosura_e47.mjs    la continuación no rompe el codigo que escribio el modelo (E47)
    verify_persistencia_e48.mjs  los chats no se pierden al reiniciar, el resaltado y el marcador (E48)
    verify_e49.mjs            el arranque limpio, el resumen como contexto y el historial (E49)
    verify_continuacion_e50.mjs  la continuación no borra el código ya escrito (E50)
    verify_consola_limpia_e50.mjs  la consola del navegador está limpia al arrancar (E50)
    verify_e51_resumen_ux.mjs  la experiencia del resumen: aviso, entrada desactivada, orden
                               cronológico, scroll operativo y el aviso de la cabecera con
                               las respuestas incompletas (E51)
    qa_real_e51_resumen.mjs   QA de mesa (modelo real): el modelo NO rehace el trabajo
                               cuando su entrega se recorta y el resumen recuerda los
                               problemas que reportó el usuario (E51)
    qa_real_sala_cloud_e51.mjs  QA de mesa (modelos reales de la sala): el participante
                               entrega un archivo utilizable y, si la respuesta se
                               corta, la continuación por prefill deja el código
                               completo y balanceado (E51)
    qa_real_escenarios_app_e51.mjs  QA de los CINCO escenarios del producto (chat
                               individual local y en la nube, sala solo nube, sala
                               solo local y sala mixta) sobre la APP real (E51)
    qa_real_codigo_ensambla_e53.mjs  QA del codigo entregado: la respuesta se corta
                               a proposito, se pulsa "Continuar" y se comprueba que
                               el HTML final tiene el JavaScript con sintaxis
                               valida (E53)
    verify_corte_temprano_e53.mjs  el turno que se come el presupuesto se CORTA
                               antes de tiempo y la respuesta llega igual (E53)
    verify_auto_off_e53.mjs       el estado "apagado automaticamente" se ve
                               (selector y aviso) y forzar el razonamiento lo
                               retira (E53)
    qa_real_sala_repetida_e53.mjs  la sala repetida: el segundo turno ya va sin
                               razonamiento (por eso es mucho mas rapido) (E53)
    diag_contexto_razonamiento.mjs   qué se envía realmente al modelo
    diag_ui.mjs                     estado de la interfaz al arrancar
    qa_codigo_grande_e75.mjs     el software GRANDE en un solo archivo (E75):
                               con el prompt REAL de la QA del 09/12/2026
                               (el tunel de viento), el bloque se pinta
                               entero, el render en vivo no se dispara, la
                               respuesta NO desaparece, el fichero se
                               descarga EXACTO, la exportacion no lo
                               pierde, un HTML entregado SIN valla se ve
                               como codigo, un fichero a medias se puede
                               continuar sin perder nada, un fichero de otro
                               lenguaje y un fichero que llega de una vez.
                               E76: un '>' a pelo en el texto NO se acusa
                               (el caso REAL de la QA del 10/12/2026: la
                               respuesta es correcta y no debe salir el
                               boton "Continuar")
    qa_sala_codigo_grande_e75.mjs  lo mismo en la SALA DE EXPERTOS (E75): con
                               el prompt REAL de la QA (prince of persia),
                               el bloque grande llega entero y resaltado, el
                               pintado en vivo no se dispara, el bloque no
                               queda anidado y con DOS participantes los dos
                               bloques se ven enteros
    qa_banners_e77.mjs         el fichero con BANNERS DE SECCION (E77): el
                               caso REAL de la QA del 10/12/2026 (el
                               simulador de vuelo del f22). El detector de
                               rachas veia una racha donde no la habia y
                               cortaba la respuesta en el 87 %: el usuario
                               se quedaba sin codigo, sin ficheros
                               descargables y sin palabras clave
    qa_ronda_limpia_e78.mjs    la ronda en la que la QA NO reporto fallos
                               (E78), replicada con sus tres prompts
                               EXACTOS: la maqueta del cerebro humano (70
                               KB), el .drawio (XML) y la sala de expertos
                               del Hub del F22. Se comprueba que los
                               mensajes llegan enteros, que las palabras
                               clave se pintan, que lo que se descarga es
                               exacto y con el nombre que dijo el modelo, que
                               la sala no re-pinta el chat entero y que
                               cambiar de chat a mitad de la ronda no
                               pierde nada
    qa_palabras_clave_e79.mjs  el bloque de codigo con un "<script>" NO se
                               queda SIN palabras clave (E79): reproduce la
                               carrera del bug (el render en vivo reutiliza
                               el HTML del prefijo y deja la cola a medias;
                               el render final lo reutilizaba y el bloque se
                               quedaba plano PARA SIEMPRE)
    qa_ronda_e80.mjs           la ronda de QA del 11/12/2026 (E80) con sus
                               prompts EXACTOS: el simulador 3D de la
                               neurona (188 KB de codigo), el simulador del
                               ojo y la sala de expertos del Mig-29 con el
                               fichero pegado. Se comprueba que los DOS
                               participantes de la sala reciben el mensaje
                               del usuario ENTERO (antes a uno le llegaba
                               recortado y los dos trabajaban sobre ficheros
                               DISTINTOS), que el chat individual con el
                               fichero pegado lo recibe entero, que la
                               correccion de un bloque roto NO se queda sin
                               respuesta (sin razonamiento, sin prefill y
                               con el historial reducido) y que el render de
                               un chat de 30 mensajes NO bloquea el hilo
                               principal (antes: 4 014 ms)
    qa_ronda_e81.mjs           la ronda de QA del 12/12/2026 (E81) con los
                               prompts EXACTOS y los ficheros REALES que
                               la QA pego: el .drawio con DOS documentos
                               <mxfile> y el HTML del simulador de vuelo.
                               Se comprueba que el codigo pegado se ve como
                               un bloque POR DOCUMENTO (antes: 16 bloques y
                               5 lineas perdidas), que el fichero sale
                               ENTERO, que la prosa del usuario no se toca
                               y que el codigo con un texto en otro idioma
                               NO se mutila
    qa_ronda_e81_flujo.mjs     la MISMA ronda pero con el FLUJO COMPLETO de
                               la app (mensaje -> modelo -> respuesta ->
                               pintado) y el servidor doblado: el chat
                               individual con el .drawio pegado, la sala de
                               expertos con el HTML pegado (los DOS
                               participantes reciben el mensaje entero) y la
                               continuacion con un prompt enorme sin
                               razonamiento
    qa_ronda_e82.mjs           la ronda de QA del 12/12/2026 (E82) con la sala
                               de expertos del F-117 y sus DOS modelos en la
                               nube: los dos participantes reciben el
                               mensaje del usuario ENTERO, cada uno entrega
                               su bloque de codigo ENTERO, y un
                               participante que piensa una barbaridad y
                               entrega casi nada se detecta (el turno
                               siguiente va sin razonamiento, que es lo que
                               evita perder la ronda)
    qa_ronda_e86.mjs           el MULTIMEDIA y las HERRAMIENTAS (E86) contra un
                               modelo de mentira: la imagen que entrega el
                               modelo se PINTA, la llamada a la herramienta se
                               ve, la app devuelve el resultado con un turno
                               "tool" y la respuesta final llega — en el chat
                               individual y en la sala
    qa_herramientas_reales_e86.mjs  (LENTA) el ciclo de herramientas contra el
                               servidor Ollama DE VERDAD (un modelo que
                               declare la capacidad "tools"): el modelo pide
                               la herramienta, la app la ejecuta, le devuelve
                               el resultado y el modelo contesta. Se salta si
                               no hay ningun modelo con esa capacidad
    qa_herramientas_e88.mjs        la ronda de QA del 18/12/2026 en macOS (E88) con
                               los prompts EXACTO que mando la QA (el de buscar
                               en internet, el de "dime si tienes acceso a
                               herramientas" y el de la sala de expertos) y un
                               modelo de doble que se comporta como el de la QA
                               (argumentos con otro nombre, descubre y no
                               llama, usa APIs de Node). Ademas prueba TODAS las
                               herramientas con TODAS sus opciones (57 llamadas),
                               contra el servidor de verdad
    qa_herramientas_vivo_e88.mjs (LENTA) la misma ronda contra un modelo DE VERDAD
                               (del servidor Ollama): el prompt exacto de la QA
                               ("dime la hora actual y dime tambien que
                               herramientas tienes"), con las herramientas
                               ENCENDIDAS. Comprueba que el modelo llama a la
                               herramienta, que la app le devuelve el
                               resultado, que la respuesta se PINTA y que el
                               modelo no dice "no tengo acceso a
                               herramientas". Se salta si el servidor no tiene
                               ningun modelo con la capacidad "tools"
    qa_herramientas_rol_qa_e88.mjs (LENTA) la ronda de la QA COMO QA, contra
                               modelos de verdad (en la nube): los prompts
                               EXACTOS que mando la QA ("dime si tienes acceso a
                               herramientas", "ok, lista los archivos",
                               "muestren la ruta del disco en el que tienen
                               acceso") en el chat individual y en una sala con
                               dos participantes. Comprueba que CADA uno
                               responde, que no dicen "no tengo acceso a
                               herramientas" (que es lo que contestaba el
                               gemma4 de la QA), que el texto llega entero al
                               chat, que las llamadas se ejecutan (ninguna se
                               queda con "ok" a null) y que la consola queda
                               limpia
    qa_sala_mensaje_usuario_e89.mjs (LENTA) la sala de expertos NO puede perder el
                               mensaje del usuario: con el "num_ctx" de 4096
                               (el que guarda el dialogo de Ajustes) y varias
                               rondas, se comprueba que LOS DOS participantes
                               reciben la pregunta (no un turno vacio)
    qa_herramientas_rol_qa_e89.mjs (LENTA) la ronda del 18/12/2026 COMO QA, con
                               los prompts EXACTOS que mando la QA ("dime si
                               tienes acceso a herramientas", "ok, lista los
                               archivos", "muestren la ruta del disco") en el
                               chat individual y en la sala, con el "num_ctx"
                               de 4096. Comprueba que cada turno entrega
                               texto, que nadie dice "no tengo acceso" ni
                               "no has escrito ninguna instruccion", que
                               ninguna llamada se queda con "ok" a null y
                               que el sandbox de ficheros es la carpeta de
                               trabajo (workspace/)
    qa_sala_contexto_e89.mjs (LENTA) la sala con el "num_ctx" de 4096 (el valor
                               que el dialogo de Ajustes dejaba guardado, que
                               es como lo encontro la QA): varias rondas con
                               los modelos de verdad, comprobando que el
                               mensaje del usuario llega a TODOS los
                               participantes y que ninguno contesta "no has
                               escrito ninguna instruccion"
    qa_ronda_e85.mjs           la ronda de QA del 16/12/2026 en WINDOWS (E85) con
                               los prompts EXACTO que mando la QA (se sacan del
                               export de chats): los chats individuales (funciones
                               cuadraticas, una imagen, un PDF y un fichero de
                               texto) y las DOS salas de expertos (la local y la de
                               la nube). Comprueba que el codigo se pinta entero,
                               que el HTML del modelo NO se pinta como pagina web
                               (el bug de la ronda: media respuesta se veia como
                               un bloque de codigo sin palabras clave) y que los
                               nombres de descarga no se repiten
    qa_ronda_e84.mjs           la ronda de QA del 15/12/2026 (E84) con los
                               prompts EXACTO que mando la QA (se sacan del
                               export de chats): los dos chats individuales (la
                               novela y el visor .drawio) y la sala de expertos
                               (el reproductor de MP3). Comprueba que el codigo
                               se pinta entero, que el HTML del modelo NO se
                               pinta como pagina web (el bug de la ronda: los
                               botones del modelo quedaban vivos y su codigo se
                               perdia) y que el historial no lleva marcadores
                               que confundan al modelo (E83)
    qa_ronda_e83.mjs           la ronda de QA del 13/12/2026 (E83) con los
                               prompts EXACTOS que mando la QA (se sacan
                               del export de chats, no se reescriben): los
                               dos chats individuales y la sala de expertos
                               "Enciclopedia 3D". Comprueba que el historial
                               de la sala NO lleva el marcador "la app
                               recorta por el limite de contexto" (el que
                               hizo que minimax creyera que el
                               `enciclopedia.html` habia llegado cortado a
                               mitad del `<script>` y rehiciera el proyecto
                               entero) y que los nombres de descarga NO se
                               pisan entre mensajes (el sistema ponia
                               "enciclopedia-2 (1).html")
    qa_calidad_ronda.mjs        la PUERTA DE CALIDAD de la ronda: mira toda la
                               evidencia que dejo la QA (los chats
                               exportados y los ficheros que se descargo)
                               y comprueba que cada mensaje se pinta
                               como dice su texto (los bloques del DOM
                               son los del texto, sin lineas perdidas),
                               que cada fichero descargado es
                               EXACTAMENTE un bloque del chat, que el
                               codigo pegado va DENTRO de un bloque (no
                               hecho pedazos), que los turnos
                               desperdiciados se detectan (y solo
                               ellos), que pintar el chat no congela
                               la app, que los NOMBRES DE DESCARGA no se
                               pisan entre mensajes (el sistema no pondra
                               su "(1)") y que el historial de la sala
                               NO lleva el marcador que hace creer al
                               modelo que su codigo esta cortado
    limpiar_caches.sh          limpia las cachés antes de las pruebas (los
                               chats del servidor de pruebas, el perfil del
                               navegador y las de la app): sin esto, una
                               prueba puede leer lo que dejo otra
  tools/                 utilidades de mantenimiento
    update_*_i18n.py       scripts que añaden claves a los 22 idiomas
    medir_*.py             mediciones que documentan el comportamiento real
    liberar_modelos_ollama.mjs  descarga de la RAM los modelos que dejaron las E2E
    auditar_seguridad.mjs  auditoría de seguridad (OWASP Testing Guide) sobre los
                            DOS servidores (Node y Python) y sobre la app
```

---

## Qué cubre cada grupo

| Grupo | Cubre | Nº pruebas |
|---|---|---|
| `test_rate_limiter.js` | Bugs A–F: carriles, cancelación, reintentos, concurrencia | 24 |
| `test_expert_room.js` | Integración de la sala: paralelismo, aislamiento de fallos | 10 |
| `test_fixes_E1_E6.js` | Contexto adaptativo, prefijo de identidad, i18n, bloque plegable | 43 |
| `test_fixes_E7_E10.js` | Debate, 410, RAM real, razonamiento, exportación, impresion | 132 |
| `test_fixes_E11_E14.js` | Historial sin errores, zumbido en blanco, monitor, retiro persistente | 29 |
| `test_fixes_E15.js` | Cabecera con el modelo (exportar/imprimir), respuesta parcial, i18n | 21 |
| `test_despliegues.js` | Auditoría de despliegues: versión única, Docker, permisos, servidor | 56 |
| `test_fixes_E17.js` | Velocidad de generación, presupuesto de tokens, contexto por RAM | 26 |
| `test_fixes_E18.js` | Respuestas cortadas por el límite de generación | 17 |
| `test_fixes_E20_E21.js` | Presupuesto medido del modelo, compactación, compatibilidad | 38 |
| `test_fixes_E22.js` | Tiempo de espera por trabajo real, detección de CPU, compactación | 38 |
| `test_fixes_E23.js` | Matemáticas LaTeX, respuestas cortadas, RAM y carril local | 51 |
| `test_fixes_E24.js` | System prompt propio de cada sala, viaje en exportar/importar | 20 |
| `test_fixes_E25.js` | Contexto real de la sala, adjuntos duplicados, reloj del razonamiento, tope por tiempo | 42 |
| `test_fixes_E26.js` | RAM mínima, reparto justo del contexto, bloqueo de salas inviables | 34 |
| `test_fixes_E28.js` | Adjuntos duplicados, OCR, contexto ajustado y carril local | 32 |
| `test_fixes_E29.js` | Presupuesto: respuestas vacías, cortadas y a medias; compactación | 37 |
| `test_fixes_E30.js` | Nivel de esfuerzo del razonamiento (`think` de Ollama 0.40) | 40 |
| `test_fixes_E31.js` | Nivel de razonamiento por chat y por participante de sala | 21 |
| `test_fixes_E32.js` | Nivel legible, estilos de los botones, parpadeo del texto y RAM de la sala | 50 |
| `test_fixes_E33.js` | Botón de nivel en la sala, turnos que no se pisan, salas solo-cloud, contrato de razonamiento y bucle de refresco | 42 |
| `test_fixes_E34.js` | Niveles de razonamiento honestos por modelo (lo que el servidor admite de verdad) | 62 |
| `test_fixes_E35.js` | La respuesta cortada se conserva, se marca y se puede continuar (sin tirarla) | 29 |
| `test_fixes_E36.js` | La continuación por prefill (el modelo ve el final de su respuesta), pegada sin duplicar lineas, 404 del asset inexistente y 400 del probe de compactación | 39 |
| `test_fixes_E37.js` | La continuación que no cabe (prompt garantizado), los adjuntos que no se acumulan, la sala con el mismo prompt para todos y las estadísticas honestas | 55 |
| `test_fixes_E38.js` | El stream NDJSON partido (el buffer entre chunks), el aviso de error fuera del mensaje, la repetición degenerada, el tiempo de espera con prefill y la incoherencia de `truncated`/`truncatedReason` | 37 |
| `test_fixes_E39.js` | El turno del usuario en la continuación de la sala, la continuación sin texto (reintento sin razonamiento y mensaje marcado), la pregunta que no se pierde al continuar, la forma de los turnos que acepta el servidor y la red de seguridad ante `done_reason: "load"` | 24 |
| `test_fixes_E40.js` | La continuación avisa de que el modelo está trabajando (aviso, título, botón de detener) y la repetición degenerada se corta en vivo (no al final del stream) | 24 |
| `test_fixes_E41.js` | La respuesta corrupta del modelo se limpia (basura de otro idioma, plantilla del modelo, respuesta reescrita) y se marca como incompleta, sin tocar una respuesta limpia, una legitima en otro idioma ni la sangria de un bloque de codigo | 19 |
| `test_auditor_export_txt.js` | El auditor de exports no falla: los nombres de modelo con `:` no partan la respuesta, un final `</html>` no se marca como cortado y el aviso de "incompleta" no tapa el final real | 8 |
| `test_despliegues_windows_e42.js` | El despliegue de Windows listo para QA: el servidor solo escucha en esta maquina, los nombres de fichero exportados son validos en Windows, Docker publica la URL que usa el navegador, el loopback IPv6 se reconoce, los `.ps1` se pueden desbloquear (incluso con GPO de empresa), y las rutas con espacios no rompen el arranque | 44 |
| `test_higiene_pruebas.js` | Las pruebas no dejan basura en el equipo: el navegador headless tiene las descargas denegadas, las pruebas que exportan interceptan el click y el perfil del navegador se borra al terminar | 9 |
| `test_fixes_E43.js` | La continuación no rompe el código: el recorte de adjuntos se hace por líneas completas (la cola empieza en una línea entera), la marca de recorte dice que el archivo NO está roto, la continuación en la sala se pinta y se guarda, las vallas de código pegadas al texto se separan y el fichero de código se ensambla (HTML + CSS + JS en un `index.html` que funciona) | 55 |
| `test_fixes_E44.js` | La presentación del código: los bloques se protegen ANTES de `marked` (un ejemplo de markdown con vallas dentro ya no parte el chat), el resaltado con `hljs`, el bloque ocupa el ancho y tiene altura máxima con desplazamiento, el nombre del fichero lo decide el modelo (sin robar nombres de otra extensión y distinguiendo los repetidos por su sección), y al continuar una respuesta cortada dentro de un bloque el modelo sabe que el bloque sigue abierto (las vallas se cuentan por su longitud, no con un conteo ingenuo) | 45 |
| `test_fixes_E46.js` | El turno que se queda sin respuesta avisa al usuario (y dice cuánto va a tardar), el detector de respuestas degradadas corta también los bloques de líneas repetidos (el caso real: "## 33. Many" x 79), la corrupción de otro alfabeto se limpia incluso al final del texto, los lenguajes que faltan en highlight.js se piden bajo demanda y el markdown se puede ver renderizado | 29 |
| `test_fixes_E45.js` | El buscador del chat actual no rompe el HTML (resalta solo en nodos de texto, como Open WebUI), navega entre coincidencias como el Ctrl+F del navegador (Enter, Shift+Enter, F3, Escape, contador), los ejemplos de muchos lenguajes se presentan bien (sin la sangria del markdown, sin bloques acumulados, con un nombre de descarga distinto cada uno), el streaming no bloquea el hilo principal (el throttle se adapta al coste del render), exportar un chat con un PDF de 27 MB no congela la app y **el CSS esta bien formado** (comentarios cerrados, llaves balanceadas y ningun selector que sea texto suelto: un comentario roto hacia que el parser se comiera todas las reglas siguientes) | 49 |
| `test_fixes_E47.js` | La consola del navegador sin errores de carga (la ruta del CSS que no existe y los 404 de los lenguajes que highlight.js no tiene: solo se pide lo que existe, con lista blanca y tabla de alias), el buscador del chat encuentra la palabra mientras se escribe (el texto no se parte al limpiar el resaltado y la busqueda es sobre el texto continuo, no nodo por nodo), la continuacion no rompe el codigo del modelo (un token cortado no se parte con un salto de linea y la sangria se conserva), la corrupcion en medio de una respuesta terminada NO obliga a "Continuar" (solo si esta en la cola o si la respuesta se reescribe) y las descargas no se llaman todas igual | 46 |
| `test_fixes_E48.js` | Los chats no se pierden al reiniciar (se guardan tambien en el disco del usuario, a traves de la API del servidor local, y se restauran si el navegador borro sus datos), la costura de la continuacion no rompe el codigo (el token partido se pega entero, la sangria se conserva y el reinicio del modelo no duplica el documento), el resaltado del buscador se queda al cerrar el modal, el marcador de compactacion dice hasta donde llego el corte, las claves nuevas estan en los 22 idiomas y **todos los despliegues** (macOS, Linux, Windows y Docker) usan un servidor con la API (tambien el de Python, para los equipos sin Node) | 36 |
| `test_fixes_E49.js` | El arranque no llena la lista de chats (se reutiliza el chat vacío y se limpian los sobrantes), el resumen llega como CONTEXTO (rol `system`, no un turno del usuario) y el system prompt lo declara, el código del otro participante no se copia al historial (con los datos reales del export: de 39.122 a 6.059 caracteres), las versiones que el modelo reescribe se conservan y las claves nuevas están en los 22 idiomas | 26 |
| `test_fixes_E50.js` | La continuación no parte el código por un token cortado, no lo pega en medio y el final del mensaje conserva el salto de línea | 20 |
| `test_fixes_E53.js` | El prefill de la continuacion es el texto EXACTO del modelo (sin el salto artificial que la app anade con las estadisticas: partia el codigo a media linea), el texto que se pega se normaliza igual que el prefill (si no, el modelo ve una cosa y el usuario recibe otra), una valla con texto dentro de un bloque no lo rompe (CommonMark), una respuesta con el bloque de codigo abierto NO se marca como completa, el scroll interno de los bloques se conserva al repintar, el aviso de "esto puede tardar 13 minutos" no se queda pegado, el techo de tokens en la nube no se recorta por el tiempo de espera minimo, el modelo ve su propia entrega cuando le pides que la revise y el recorte del contexto conserva el principio Y el final del codigo | 38 |
| `test_fixes_E53_auto_off.js` | El estado "apagado automáticamente" (el modelo se come el presupuesto de generación pensando) es **visible**: el selector lo dice, el aviso dura lo suficiente y sale al abrir el chat, y **forzar el razonamiento retira la marca** (en el chat individual y en la sala, por participante), con las dos claves nuevas presentes en los 22 idiomas | 19 |
| `test_fixes_E53_primer_turno.js` | Qué decide la app el razonamiento en el **primer turno** (sin mediciones no se apaga; el usuario puede forzarlo; y la causa de "siempre empieza apagado" es la marca por modelo, que sobrevive a la recarga) | 13 |
| `test_fixes_E53_presupuesto.js` | El turno que se come el presupuesto en razonamiento se **corta antes de tiempo** (no se paga entero para nada): la decisión de cortar es una función aislada, no corta si ya hay respuesta en camino, no corta con presupuestos pequeños, respeta la norma medida de cada modelo, el razonamiento se mide con su factor real de chars/token, el corte no se confunde con la cancelación del usuario, la petición pide UN solo `num_predict`, y el presupuesto **no se infla** cuando el modelo se come el presupuesto razonando (con su migración para los usuarios que ya lo tienen guardado) | 65 |
| `test_fixes_E51.js` | El modelo ve su entrega entera (o sabe que el recorte lo hizo la app), el código del otro participante no desaparece del historial, el resumen tiene las 10 secciones que hacen que el modelo recuerde (y pide 2000 tokens para que no se corte), el resumen se comunica y desactiva la entrada, el chat sigue con scroll tras resumir, el aviso de la cabecera lleva a las respuestas incompletas, el modelo que se come el presupuesto de generación pensando deja de razonar, **el selector de modelo cambia de verdad el modelo del chat** (antes la app pedía al modelo antiguo) y **no hay XSS almacenado** al importar un chat o unos prompts | 48 |
| `test_fixes_E53_sala_fases.js` | La sala de expertos como una **reunion de expertos**: cada participante ocupa **su sitio** (el orden en pantalla es el de la sala, no el de llegada: el patron de Open WebUI con `modelIdx`), el **modo debate** (cada uno ve lo que dijeron los anteriores) va **activo por defecto en las salas solo nube** (el contexto lo da el proveedor) y es **opcional con locales** (aqui lo acota la RAM), el contexto se reparte segun la naturaleza de la maquina, y los marcadores de hueco no se exportan ni van al historial | 28 |
| `test_fixes_E53_sala_streaming.js` | El **streaming de la sala**: el lector del stream reconstruye la **MISMA forma** que la respuesta completa (si no, las cinco ramas de reintento dejan de funcionar), el texto parcial se pinta **en su hueco** (y no en el de otro), un **re-render no lo pierde**, se pinta como maximo **una vez por frame** (si no, con 3 participantes la app se congela) y el razonamiento va en su propio campo | 27 |
| `test_fixes_E53_sala_revision.js` | La **revision** de las tres fases: el slot del rate limiter se aguanta hasta que el modelo **termina de generar** (si no, el carril local deja entrar a otro modelo mientras este sigue en RAM y la RAM se desborda), el pintado tiene throttle adaptativo, el techo de presupuesto usa el contexto **que se envia**, al cancelar se conservan el texto y el razonamiento ya escritos, el razonamiento no se pierde cuando el turno acaba en error, y el hueco reservado **no se guarda** con los chats | 20 |
| `test_fixes_E53_qa_continuar.js` | Los fallos que reporto la QA el 02/12/2026: el aviso de "esto puede tardar 13 minutos" **no se queda pegado**, la continuacion **no se cuelga en bucle** (31 peticiones identicas) y avisa de por que se para, el modal del prompt generado **no tapa el chat** durante la generacion, la continuacion **se pinta en su mensaje** (no en el ultimo) y el scroll de los bloques se conserva **por contenido**, y en la nube el contexto es el **que declara el proveedor** (no el tope de por defecto) | 21 |
| `test_fixes_E54_continuar_dom.js` | El boton **"Continuar" del chat individual**: el reintento sin razonamiento **repinta en SU mensaje** (no en el ultimo), el boton de "Continuar" **desaparece** al completar la respuesta, el mensaje en escritura se suelta al terminar, el **render completo conserva el scroll interno** de los bloques de codigo (la sala usa la misma clave por contenido) y el **reinicio de un bloque a media linea** se limpia (el codigo que entrega el modelo tiene que compilar) | 29 |
| `test_fixes_E55_contexto_nube.js` | El **contexto segun donde corran los modelos**: la nube usa el del **proveedor** (131 072) y los locales el **tope de RAM**; las salas **mixtas** mantienen el tope para **todos** (el historial compartido tiene que caber en el mas pequeno) y las **solo cloud** no; el techo de generacion **no se hunde** en la nube (con 30 000 tokens de historial: 72 000 en vez de 2 768) | 21 |
| `test_fixes_E56_coste_render.js` | El **coste del render en vivo**: el troceado no parte los bloques de codigo (ni las vallas "pegadas" ni las listas "sueltas") y al juntar los trozos se recupera el texto EXACTO; la clave de la cache no colisiona (se comprueba con el texto entero, no solo con el hash) y la cache tiene **tope de memoria** (no de entradas) | 18 |
| `verify_coste_render_e56.mjs` (E2E) | **Evaluacion del coste de render**: falla si el render en vivo de un mensaje largo pasa de 40 ms, si el troceado deja de dar el mismo resultado que el render entero, si tras el repintado el DOM pierde texto o el bloque de codigo, o si el boton de descarga pierde el nombre del fichero | 8 |
| `auditar_seguridad.mjs` (en `tests/tools/`) | Auditoría de seguridad (OWASP Testing Guide) sobre los DOS servidores (Node y Python) y sobre la app: CSRF en la API de chats (con `Origin`, con `Sec-Fetch-Site` y desde la red), path traversal, ficheros ocultos del proyecto (`.git`, `.env`) también con `HEAD`, listado de directorios, el servidor NO expone el proyecto entero (ni los chats exportados ni el código fuente), cabeceras de seguridad (`nosniff`, `X-Frame-Options`, `Referrer-Policy`), denegales de servicio, XSS almacenado (título de sala, nombre del modelo, atributos de adjunto, id de prompt), ausencia de claves en el código y ausencia de peticiones salientes del servidor | 60 |
| `test_readme_cifras.js` | **Las cifras del README contra el codigo real**: las lineas del frontend, las claves de traduccion (y que los 22 idiomas tengan las mismas), los scripts, los assets, el numero de grupos y de E2E, que el README no afirme cosas falsas (Prism.js, el timeout de 30 s) y que **todas las rutas de despliegue que documenta existan de verdad**. Si el codigo crece, este grupo falla y obliga a actualizar el README en la misma vez | 41 |
| `test_qa_inventario.js` | **El inventario de la app**: cada control del HTML esta cableado (ningun boton muerto), cada boton tiene forma de identificarse, cada clave de traduccion que usa la app existe en los **22** idiomas con los mismos marcadores de interpolacion, y **cada control aparece en al menos una prueba**. Tambien comprueba que no haya metodos de la clase que no usen ni la app ni las pruebas | 18 |
| `test_qa_mapa.js` | **El mapa de cobertura** (`tests/qa/cobertura.json`): cada control tiene que estar apuntado a la prueba que lo cubre, esa prueba tiene que existir y **nombrar de verdad** ese control (el mapa no puede mentir), y todas las pruebas del mapa tienen que ejecutarse en el runner | 8 |
| `test_qa_ajustes.js` | **La configuracion**: cada campo de las tres pestanas guarda lo que el usuario escribe, los valores fuera de rango se acotan o se ignoran (num_ctx, min_p, seed, RAM, timeout) y los ajustes **sobreviven a un guardado y una recarga**. Tambien que el boton del modelo de la cabecera (que estaba muerto) abra la configuracion | 30 |
| `test_qa_razonamiento.js` | **El control del razonamiento**: el interruptor funciona con cualquier modelo, los **niveles solo se ofrecen donde el modelo los admite**, un nivel que el modelo ignora no se le vuelve a pedir (en modo automatico) y el nivel propio de cada chat o de cada participante manda sobre el general | 22 |
| `test_qa_prompts.js` | **El generador de prompts y su biblioteca**: los 11 campos se leen, el prompt se genera, se guarda con sus metadatos, editar no duplica, borrar funciona, la busqueda filtra por nombre/descripcion/categoria y la biblioteca se exporta e importa | 28 |
| `test_qa_chat.js` | **El chat individual**: crear un chat, el tamano de la fuente (con sus topes), el contador del buscador, exportar e **importar** (chats y salas), y que los 36 controles del chat esten cableados | 24 |
| `test_qa_sala.js` | **La sala de expertos**: no se crea con menos de 2 modelos, guarda su **system prompt propio**, el debate viene activo en las salas solo cloud y se puede forzar, el contexto sale del proveedor en la nube y de la RAM cuando hay locales, y el turno de cada participante queda reservado | 22 |
| `test_qa_modales.js` | **Los modales**: todos existen, tienen boton de cerrar, el global cierra la "x" y el fondo, los que dejan estado pendiente tienen su propio cierre, y confirmar/cancelar hacen lo que dicen | 22 |
| `verify_qa_interfaz.mjs` (E2E) | **El recorrido de la app en un navegador real**: pulsa **todos** los botones seguros y comprueba que la consola queda limpia (sin errores ni 404), que la app sigue viva, que todos los modales se cierran, que todos los campos admiten escritura y que cada boton que vacia un campo vacia **su** campo | 14 |
| `test_qa_continuacion.js` | **La continuation**: el scroll del bloque de codigo sobrevive a un bloque que CRECE (la clave por contenido no encaja y el scroll se perdia), la continuation **no repinta el chat entero** (con 36 mensajes eran 285 ms de DOM y hasta 738 ms de hilo principal bloqueado), el aviso de espera se quita al terminar, el historial **no mezcla** la pregunta nueva con la instruccion de "continua tu respuesta anterior" (el modelo se confundia y gastaba el presupuesto de razonamiento en decidir que hacer) y la costura del texto no parte el codigo | 24 |
| `test_qa_codigo_incompleto.js` | **El codigo incompleto**: el detector encuentra los ficheros reales que la QA descarga (2 de 16 con llaves descuadradas) SIN marcar los que estan bien, y el app avisa y ofrece Continuar | 15 |
| `test_qa_parser_sintaxis.js` | **El parser de sintaxis** (tree-sitter, el motor de Zed): la lista de gramáticas es la REAL del paquete (16, sin pedir ficheros inexistentes), los alias no apuntan a nada, el recorrido del árbol encuentra el error sin saltarse hermanos, la app avisa con la línea y la columna exactas, retira los falsos positivos del detector de llaves y lo usa en el chat individual, en la sala y en la continuación | 63 |
| `verify_parser_sintaxis_e57.mjs` (E2E) | **El parser de sintaxis en un navegador real**: el runtime y la gramática se descargan sin errores en la consola, un código con una llave sin cerrar da el error en la línea EXACTA, un código correcto no da ninguna alarma, y una regex, una cadena o un comentario con llaves tampoco. Además, un TypeScript etiquetado como `js` no se acusa y un falso positivo del detector de llaves se retira | 22 |
| `test_qa_vendor_e58.js` | **Las librerías dentro del proyecto**: que estén las que hacen falta (markdown, saneado, resaltado, parser, PDF y OCR), que el manifiesto cuadre con lo que hay en disco, que la app pida lo local primero y el CDN de respaldo, que el HTML no cargue nada del CDN, que los dos servidores sirvan la carpeta (y que no sea una puerta al código fuente) y que las licencias estén | 22 |
| `verify_sin_internet_e58.mjs` (E2E) | **La app sin internet**: con el CDN bloqueado, la app arranca, el markdown se formatea, el código se resalta, el parser da la línea exacta del error, no hay errores en la consola y **no se pide nada fuera del propio servidor** | 16 |
| `verify_bugs_qa_e58.mjs` (E2E) | **Los bugs de la QA del 03/12/2026**: el código roto a propósito no se avisa (y el mensaje no se marca como incompleto: no hay bucle de «Continuar»), el aviso de espera usa el tiempo esperado y no el máximo, el texto analizado no se guarda en el mensaje y el chat individual cuenta las continuaciones | 14 |
| `verify_corregir_codigo_e62.mjs` (E2E) | **El botón «Continuar» que pide una corrección**, contra la app real en un navegador: que la continuación mande los datos del bloque roto, que la instrucción pida **corregir** (y no «continúa donde lo cortaste»), que el bloque corregido sustituya al roto, que el mensaje deje de estar marcado como incompleto (el botón desaparece) y que, si el modelo no corrige, tampoco se vuelva a ofrecer | 16 |
| `verify_codigo_html_e64.mjs` (E2E) | **Un HTML con su JavaScript dentro no se acusa de roto**: el botón «Continuar» NO aparece para un documento que compila (el caso real de la QA del 04/12/2026: ocho respuestas cuyo JavaScript compilaba y la app las acusaba), y SÍ aparece para un JavaScript realmente roto | 8 |
| `verify_continuar_degenera_e64.mjs` (E2E) | **Continuar una respuesta degenerada no pierde lo escrito**: el modelo se enrolla (el caso real de la QA: «ctx Aura: undefined;» 11 veces) y el mensaje **conserva** los 25 102 caracteres que ya tenía, la racha se quita y el botón «Continuar» sigue disponible | 6 |
| `verify_qa_ronda_e58.mjs` (E2E) | **Ronda de QA sobre los registros del 03/12/2026**: la sala con dos participantes y código con errores a propósito no genera avisos ni bucles de «Continuar», el mensaje largo se entrega entero, el aviso de espera usa el tiempo esperado, la atribución ajena se convierte en mención y ningún mensaje guarda un texto gigante | 13 |
| `test_qa_auto_continuar_e58.js` | **La continuación automática**: una respuesta cortada por el presupuesto se continúa sola (hasta 3 veces, y solo mientras el modelo avanza), pero solo en la nube; si el corte fue porque el código está roto o el modelo es local, no se toca (decide el usuario) | 12 |
| `test_qa_informe_entorno_e59.js` | **El informe del equipo**: que el script exista y sea ejecutable (macOS/Linux) y tenga su equivalente en Windows, que los tres lanzadores lo llamen al arrancar y que su fallo **no** pare el arranque, que el informe tenga las secciones de diagnóstico (sistema, CPU, memoria, GPU, disco, red, software) y que **los datos sean ciertos**: la RAM que informa es la real de la máquina y el tamaño de la app no incluye `tmp_msn/` | 63 |
| `test_qa_costura_continuacion_e60.js` | **La costura de la continuación**: que al continuar una respuesta se quite el texto que el modelo repite del final (si no, la línea queda partida y el código descargado no compila), que el chat individual lo haga igual que la sala, que el parser vea el JavaScript **dentro** de un bloque HTML (una llave sin cerrar en un `<script>` no la veía) y que el registro de consola diga el motivo real del corte, y que el fragmento final en otro idioma se limpie | 43 |
| `test_lint_extractores_e61.js` | **El control de los extractores**: que ningún comentario de `msn-ai.js` tenga llaves desequilibradas (rompen los extractores de los tests), que el extractor compartido saque bien todos los métodos y que ningún test con extractor débil extraiga un método frágil | 5 |
| `test_qa_corregir_codigo_e62.js` | **El botón «Continuar» que pide una corrección**: que cuando lo que falta es un ARREGLO (un bloque cerrado con un error de sintaxis) se le pida al modelo el bloque corregido y no «continúa donde lo cortaste», que el bloque corregido sustituya al roto, que el botón **desaparezca** (no se queda pegado) y que, si el modelo no corrige o el código sigue roto, **no se vuelva a ofrecer** (no hay bucle de pulsaciones). También que el parser siga en segundo plano (no bloquea el hilo principal) | 42 |
| `test_qa_corte_repeticion_e64.js` | **El corte de la repetición degenerada no borra lo ya escrito**: el caso real de la QA (el modelo se metió en un bucle al continuar un juego y la app perdió 25 102 caracteres), que el buffer conserve lo escrito, que la racha sea lo único que se quite y que un turno normal no cambie | 12 |
| `test_qa_coherencia.js` | **La coherencia de las conversaciones**, comprobado sobre las conversaciones REALES que exportó la QA: ninguna valla de codigo sin cerrar, ninguna repeticion degenerada, el codigo que se descarga es **IDENTICO** a lo que entrego el modelo, el codigo roto se puede identificar y en la sala los participantes se alternan | 8 |
| `test_fixes_E65.js` | **La ronda de QA del 04/12/2026**: que un nivel de razonamiento que la app no conoce (xhigh, minimal, ultra) se muestre **legible** y no como la clave cruda, que al pulsar STOP en la sala **no** se reintente ni se muestre un error, que los mensajes se monten en un **fragmento** (un solo layout, no uno por mensaje: el render tardaba 509 ms), que «Limpiar chat» **pida confirmación** antes de vaciar, que en la **nube** el primer intento pida el techo (pedir de menos solo producia cortes y obligaba a pulsar «Continuar» tres veces) y que el auto-continuar **también funcione en la sala** (antes solo en el chat individual) | 26 |
| `test_fixes_E66.js` | **En la nube no se recorta el presupuesto, y el tiempo de espera es de inactividad**: que el `num_predict` cloud **se omita** (lo pone el API de Ollama, y el limite real es del proveedor y por modelo: no se inventa un numero), que se aplique al chat individual, a la sala y a los reintentos, que el techo cloud siga acotado por el contexto declarado, que el **cloud de una sala MIXTA si se recorte** (manda el local mas pequeno), que la app **sepa en que escenario esta** (`cloud`/`mixed`/`local`), que el tiempo de espera cloud sea de INACTIVIDAD (un reloj que se reinicia con cada trozo, como el `sock_read` de Open WebUI) y que el aviso de espera sea **CALCULADO** (con la velocidad medida), sin inventar cifras cuando no hay mediciones | 41 |
| `test_fixes_E67.js` | **La ronda de QA del 04/12/2026 (la app se congelaba)**: que la búsqueda de nombres de fichero **NO** sea O(n²) (la regex sin límite tardaba 105 s con una linea de 280 000 chars; ahora 94 ms), que las **estadisticas de generación NO se cuelen en el texto** del mensaje (6 de 30 los tenian), que un bloque de codigo **sin cerrar** se marque como incompleto (antes se escapaba: sin aviso de «Continuar» y con el fichero descargado roto) y que todo eso se compruebe tambien sobre la **evidencia real** de la QA (que se descubre, no se fija) | 17 |
| `test_fixes_E68.js` | **La ronda de QA del 04/12/2026 (la valla pegada al encabezado y el recorte en la nube)**: que una valla pegada a un encabezado markdown («```## `juego.html`») **no** se tome por la apertura de un bloque de codigo (el «```html» de dentro quedaba tragado: el parser no lo revisaba y la descarga salia como `code.txt`), que el lenguaje sea la **primera palabra** del info string y tenga que empezar por una letra («##» no es un lenguaje; «c#» y «c++» si), que la marca de codigo roto **se retire** cuando el modelo reescribe su respuesta (dejaba el estado incoherente y el boton «Continuar» no se ofrecia), que en una sala **solo nube** el historial **NO** se recorte (el recorte inyectaba el marcador interno que dos participantes citaron textualmente), que el aviso de espera de la nube **no invente** un «HASTA 12 minutos» (su reloj es de inactividad) y que el scroll interno de un bloque que **crece** se conserve en la sala (respaldo por posicion) | 29 |
| `test_fixes_E69.js` | **La ronda de QA del 08/12/2026 (todo con modelos en la nube)**: que la racha degenerada REAL («code present,» x1 439 = 21 KB de basura) se detecte comparando **tokens completos** (no solo palabras: el codigo legitimo de un juego repite el par «ctx lineTo» cientos de veces y se recortaba, dejando el mensaje con 273 caracteres), que la palabra pegada («invokeinvoke» x524) se detecte, que el relleno de una respuesta normal **NO** se marque, que una tabla de markdown legitima no se marque y que al **continuar** lo ya escrito **NO** se borre nunca (una racha en el texto previo hacia que el mensaje se quedara con 40 caracteres en vez de 126 000) | 12 |
| `test_resaltado_e72.js` | **El resaltado de sintaxis (E72)**: que las **31 consultas** de tree-sitter compilen ENTERAS contra las gramáticas de la app (el podador antiguo perdía el nombre de la captura y no veía las alternancias de primer nivel: **el resaltado no tenía ni una palabra clave**), que `#lua-match?` se traduzca a `#match?` (el runtime del navegador lo compila pero **no lo evalúa**: capturaba de más) y que el patrón de Lua se convierta bien a regex (dentro de un conjunto, la clase se expande **sin corchetes**), que las directivas no soportadas se quiten por grupo (para no romper el balance de paréntesis), que el bloque resaltado tenga palabras clave, cadenas y comentarios **con clases distintas**, que las clases CSS y los alias de lenguaje estén, y que shiki esté vendorizado con sus 185 lenguajes | 38 |
| `test_fixes_E73.js` | **La ronda de QA del 09/12/2026 (la segunda, con los arreglos de la E72 ya instalados)**: que un **"&" suelto en HTML** (`<h1>Calculadora Cientifica & Grafica</h1>`, el caso REAL de la QA) **no** se acuse como error de sintaxis (tree-sitter es mas estricto que el navegador: la app marcaba como INCOMPLETA una respuesta CORRECTA y el usuario pulso «Continuar» siete veces seguidas), que una entidad VALIDA (`&amp;`) siga acusando el error de verdad, que el boton «Continuar» **pida el bloque CORREGIDO** y no mas prosa (la rama de correccion era CODIGO MUERTO: `continuarRespuesta` borraba el motivo antes de que `continuarEnChat` lo leyera), que una respuesta **degenerada no se auto-continue** en la sala, que el analisis se haga sobre el texto que se ve (no sobre el que tenia la cola degenerada) y que el JavaScript de un `<script>` dentro de un bloque HTML **se resalte** (las palabras clave se pintaban), que el **`&` de anidamiento de CSS** (función estándar de los navegadores desde 2023) tampoco se acuse y una **guardia de falsos positivos**: 14 construcciones VÁLIDAS (HTML moderno, CSS con variables, JavaScript moderno, TypeScript, Python 3.10, JSON, Go, Rust y Java) que el parser NO puede acusar | 55 |
| `test_fixes_E74.js` | **La ronda de QA del 09/12/2026 (la tercera, con los arreglos de la E72 y la E73 ya instalados)**: que una **correccion fallida no deje un callejon sin salida** (el boton «Continuar» se queda mientras queden intentos y el intento fallido cuenta: el usuario tuvo que escribir a mano «tu codigo presenta errores corrigelo»), que un **`<script>` o un `<style>` sin cerrar** se avise (el fichero que entrega el modelo se come el resto del documento y no funciona: se mira el ARBOL de tree-sitter, sin falsos positivos con un `<script>` dentro de una cadena o de un comentario) y que se compruebe con la **evidencia real de la QA** (los dos mensajes con el `<script>` sin cerrar se detectan y los cuatro ficheros que la QA descargo estan bien; si la ronda de evidencia no trae ese caso, la comprobacion se omite) | 18-21 |
| `test_fixes_E75.js` | **La ronda de QA del 09/12/2026 (la cuarta: el caso del software GRANDE en un solo archivo)**: que un **documento HTML entregado SIN valla** de markdown se envuelva en una valla (si no, el markdown lo renderiza como una pagina web y el saneador se come el `<script>`: el usuario pierde el codigo), que en la **vista en vivo** un bloque grande se pinte SIN resaltar (el HTML resaltado es unas 17 veces mas grande y el frame se va a 300 ms: 512 KB de codigo son 8,7 MB de HTML y 983 ms por frame) y que al terminar el turno se vuelva a pintar resaltado, que la **cache de trozos** no reutilice el HTML plano de la vista en vivo en el render FINAL (el bloque se quedaba SIN palabras clave para siempre: 0 "span"), que el **reuso por prefijo** (E69) no se use en el render final (era el que devolvia el prefijo plano de la vista en vivo), que el repintado **no anide** el `<pre>` dentro del `<code>` (el bloque se quedaba sin estilo ni barra de desplazamiento) y que el repintado **no resalte** un bloque grande mientras hay un turno en marcha (el repintado es asincrono: el flag del render ya estaba quitado). **E76** (la ronda del 10/12/2026): que el parser **no acuse un ">" a pelo en el texto** de un HTML (el navegador lo acepta, tree-sitter no: la respuesta se marcaba como INCOMPLETA y el modelo reescribia el fichero entero) y que **si** acuse el ">" que esta dentro de una etiqueta, que la sala **no re-pinta el chat entero** al terminar un participante (440 ms de JS y mas de un segundo de hilo principal bloqueado) y que el boton "Continuar" tampoco | 44 |
| `test_fixes_E77.js` | **La ronda de QA del 10/12/2026 (tarde: el simulador de vuelo del f22)**: que un fichero grande con **BANNERS DE SECCION** no se acuse de degenerado (el detector de rachas tokenizaba el banner de comentario y creia que el modelo se habia enrollado: cortaba la respuesta en 9 306 de 73 355 caracteres, el 87 % del codigo bueno, y el usuario se quedaba con un fichero a medias que ademas salia sin palabras clave), y que las degeneraciones REALES se sigan detectando ("code present," x1 439, "invoke" pegado x524, "## 33. Many" x79) | 9 |
| `test_fixes_E79.js` | **La sala de expertos: el bloque se quedaba SIN palabras clave para siempre**. El render EN VIVO reutiliza el HTML del prefijo ya resaltado (para que el frame sea barato) y deja la cola nueva sin resaltar; ese HTML "a medias" se guardaba en la cache de trozos y el render FINAL lo reutilizaba (el texto del ultimo frame del streaming ya traia todo el codigo). Ademas el prefijo se habia resaltado con el `<script>` AUN SIN CERRAR, asi que el JavaScript de dentro no se segmentaba y salia con 0 palabras clave. Ahora un trozo con codigo se marca en el render en vivo (el final lo vuelve a pintar) y un trozo **sin** codigo se sigue compartiendo (la prosa no se re-renderiza por gusto) | 6 |
| `test_fixes_E80.js` | **La ronda de QA del 11/12/2026 (el Hub del f22, todo en la nube)**: que la sala **no recorte el mensaje del usuario para un participante y si para otro** (el codigo ajeno se marca siempre, el propio se recorta y la ultima entrega propia tiene mas margen: con los topes antiguos los dos participantes trabajaban sobre ficheros DISTINTOS y el propio modelo decia "el mensaje llego vacio"), que el **aviso de recorte del log diga la verdad** (la condicion estaba invertida: avisaba cuando el prompt cabia), que una **correccion de codigo no se quede sin respuesta** (el prompt llevaba el bloque roto Y los ficheros pegados, y con `think: "max"` el modelo devolvia 0 caracteres: ahora el historial se reduce, el prefill se queda vacio y no se pide razonamiento), que si la correccion **falla el mensaje vuelva a como estaba** (la basura del modelo se pegaba dentro del bloque y el fichero descargado no compilaba), que dos lineas de codigo que empiezan igual **no se fusionen** (la app "arreglaba" reinicios del modelo y se comia una declaracion), que el saneo **no corte el final de un bloque abierto** y que el render de un chat grande **no bloquee el hilo principal** (se inserta por lotes) | 24 |
| `test_fixes_E81.js` | **La ronda de QA del 12/12/2026: el codigo pegado se DESTRUIA al pintarse**. Cuando el usuario pega su fichero (el .drawio, el .html, un .js) SIN vallas de markdown, el markdown lo destrozaba: las lineas INDENTADAS salen como "indented code blocks" (un `<pre>` por racha, asi que el .drawio de la QA se rompia en 16 bloques en vez de 2) y las etiquetas XML/HTML las quita DOMPurify (se perdian 5 lineas). Ahora el mensaje del usuario se protege: cada documento de marcado se envuelve en su propia valla y sale como un bloque con el codigo ENTERO; un fichero de codigo de cualquier lenguaje tambien; y la prosa normal del usuario no se toca nunca. Ademas el saneo de "texto corrupto" **no toca el codigo** (dentro de un bloque el texto es literal: `total中文` es un identificador VALIDO y se estaba mutilando) y una **continuacion con un prompt enorme** se pide SIN razonamiento (el modelo se lo gastaba todo pensando sobre 72 685 tokens y devolvia 270 tokens de texto) | 22 |
| `test_fixes_E81_extra.js` | **La bateria de formas de pegado**: un `.json`, un `.yaml`, un `.sql`, un `.py`, un `.css`, un `.js` o un `.sh` pegados SIN vallas tienen que salir como UN bloque de codigo con el contenido ENTERO (el `.json` con un `<div>` dentro perdia la etiqueta: DOMPurify la quitaba), y la PROSA del usuario (lista, cita, tabla, titulos, enlaces, negritas) NO puede convertirse nunca en un bloque de codigo | 37 |
| `test_fixes_E82.js` | **La sala de expertos perdia turnos**: un participante (`minimax-m3.1-flash:cloud`) respondio con **644 caracteres tras 84 522 de razonamiento** (medido el 12/12/2026 en los chats de la QA: la sala de expertos del F-117) y sin entregar el codigo que le habian pedido: el usuario tuvo que reclamarlo en la ronda siguiente. No se detectaba porque la deteccion que habia solo se activa con `done_reason: length` (la respuesta cortada) y aqui el modelo **paro por su cuenta**; ademas un turno que termina bien borra la marca de se come el presupuesto. Ahora se mira el **razonamiento frente a la respuesta** (sin mirar por que se corto): si el modelo penso 20 veces mas de lo que entrego, el turno se da por perdido, se marca el modelo para que el turno siguiente vaya sin razonamiento, y **no se borra la marca** en ese mismo turno. Los topes son conservadores: con las cifras de la ronda solo salta el turno perdido | 22 |
| `test_fixes_E83.js` | **La ronda de QA del 13/12/2026: dos bugs**. (1) **Los nombres de descarga se pisaban entre mensajes del mismo chat** y el sistema ponia su "(1)" (`enciclopedia-2 (1).html`): la cuenta iba por nombre BASE pero el nombre ENTREGADO no se apuntaba, asi que otro bloque que ya se llamaba "enciclopedia-2" lo recibia tal cual. Ahora se apuntan los nombres entregados y el siguiente libre se busca en la FAMILIA ("enciclopedia-3.html", no "enciclopedia-2-2.html"), sin romper lo que ya funcionaba (E47: "index.html", "index-2.html", "index-3.html"). (2) **El mensaje de OTRO participante se recortaba a media frase con el marcador "la app recorta por el limite de contexto"**: el modelo lo leia como "el codigo que me han dado esta cortado", concluyo que el `enciclopedia.html` habia llegado cortado a mitad del `<script>` y **rehizo el proyecto entero** (42 093 caracteres) para "arreglar" un fichero que nunca estuvo roto. Ahora el recorte ajeno cae en un salto de linea y lleva una marca HONESTA ("extracto del mensaje: N de M caracteres"), que no dice que la app haya roto nada ni menciona el codigo; se conservan el principio y el final (como en open-webui), y la entrega PROPIA conserva la suya (E51) | 37 |
| `test_fixes_E84.js` | **La ronda de QA del 15/12/2026: el HTML del modelo se pintaba como una PAGINA WEB dentro del chat**. Las protecciones de codigo (E75 y E81) abandonaban en cuanto el texto tenia una valla (`t.includes("```")`), asi que un mensaje con un bloque de codigo Y un documento de marcado FUERA de ese bloque dejaba el documento SIN proteger: DOMPurify deja `<button>` (su lista de tags permitidos) y veta `<style>`, asi que se veian los BOTONES VIVOS del modelo (la barra de herramientas del visor, tal cual en la captura de la QA) y el codigo de ese visor no estaba en ninguna parte: no se podia copiar ni descargar. Ahora `mapaDeVallas` dice que lineas estan dentro de una valla (con los mismos criterios que `protectCodeBlocks`) y la proteccion trabaja FUERA de ellas; ademas, un documento con elementos interactivos (`<button>`, `<input>`, `<canvas>`...) se envuelve siempre, aunque sea pequeno. Los 22 mensajes reales de la QA siguen dando el MISMO numero de bloques | 14 |
| `test_fixes_E85.js` | **La ronda de QA del 16/12/2026, en WINDOWS**: (1) una respuesta que HABLA de HTML ya no se parte (el ancla `<!DOCTYPE html>`/`<html>` tiene que estar al principio de una linea; antes se buscaba en cualquier punto y media respuesta se veia como un bloque de codigo gigante SIN palabras clave); (2) un turno agotado con el codigo A MEDIAS ya ofrece «Continuar» (antes el mensaje llevaba el aviso de error pero no el boton, y el usuario se quedaba con un fichero cortado a media linea); (3) el lanzador de Windows ya no comprueba la salud del servidor en la RAIZ (que da 404 en los dos servidores del proyecto: por eso avisaba de que el servidor estaba caido cuando estaba perfecto, y volcaba el HTML de la pagina de error) y ya no deja un `False` suelto en la consola | 18 |
| `test_fixes_E88.js` | **La ronda de QA del 18/12/2026 en macOS: las 31 herramientas no funcionaban**. (1) El modelo escribia los argumentos con OTRO nombre (`buscar_web{"texto":…}` → «consulta vacia»; `ejecutar_codigo{"code":…}`; `preguntar_a_experto{"consulta":…}` sin modelo) y repetia el error hasta tres veces: ahora los argumentos se **normalizan** (alias por parametro real + coerción de tipos) y el error dice **que parametro falta y que se acepta**. (2) El modelo **descubria** una herramienta y **no la llamaba** (se quedaba con su prosa): la ficha dice como llamarla (con la llamada preparada) y hay un **recordatorio**. (3) El listado del prompt se parte en **declaradas y «por el puente»** (con el catalogo progresivo solo se declaran 10 de 31: el modelo lo creia y se **invento** la respuesta de un «experto»), y avisa de que **no se invente** el resultado de una herramienta. (4) `buscar_web` ya **busca de verdad** (DuckDuckGo devuelve una pagina de anti-bot: ahora hay GitHub y Wikipedia, que no necesitan clave). (5) `ejecutar_codigo` ya explica que es JavaScript de **navegador** (no de Node) y tiene un `process.cwd()` minimo (el modelo lo usaba para pedir la ruta del disco y fallaba tres veces). (6) El error de la herramienta ya sale **en el log** (antes solo el nombre). (7) La respuesta NDJSON de `/api/chat` se lee (antes `res.json()` petaba con «Unexpected non-whitespace character after JSON»). (8) `preguntar_a_experto` avisa si el modelo **no existe** y lista los que hay. (9) El error de una ruta dice **cual es la raiz valida**. (10) La sala de expertos **no se queda sin respuesta** cuando un participante se gasta el turno en herramientas. (11) La **cuota del navegador** ya no hace perder los chats (se guardan los mas recientes, con el activo siempre dentro) y el recorte no bloquea el hilo principal | 59 |
| `tools/revisar_codigo.js` | **La revision desde contexto fresco**: lee el cambio sin el contexto de quien lo escribio (el sesgo de «ya se que queria hacer y se lee como se queria hacer») y comprueba lo verificable: que las variables de los metodos tocados esten declaradas (**el bug de la ronda E69**: `index` en vez de `messageIndex`, un `ReferenceError` que abortaba la ronda entera), que las llamadas a metodos nuevos sean defensivas, que no haya referencias cruzadas nuevas, que las cifras del README cuadren y que ningun comentario tenga llaves desequilibradas (rompen los extractores). **No juzga el estilo**: una revision limpia con cero hallazgos es un resultado valido | 7 |
| `verify_ambito.js` | Auditoría de referencias cruzadas entre métodos | 3 |
| `verify_prompt_migration.js` | Migración del prompt de fábrica en los 22 idiomas | 1 |
| `ollama_live.test.js` | Comportamiento contra el servidor Ollama real | 10 |
| E2E | Bloque plegable, en vivo, exportación, impresión, CPU, matemáticas, prompt por sala, recorte, RAM y contexto, migración, nivel de razonamiento (global y por modelo), estilos y RAM (E32), botón de la sala, turnos y contrato de razonamiento (E33), respuesta cortada y adjuntos que no se acumulan (E35-E37), stream partido y repetición degenerada (E38), botón Continuar en sala y chat (E39), señal visual de la continuación y corte en vivo de la racha (E40), limpieza de la respuesta corrupta en sala y chat (E41), continuación en la sala: se ve, se avisa, el botón reaparece si se vuelve a cortar y el turno se cierra (E43), presentación del código: resaltado, ancho, altura y nombre del fichero (E44), al continuar una respuesta cortada dentro de un bloque el modelo recibe el aviso de que el bloque sigue abierto (E44) y el buscador del chat con navegación, los ejemplos de muchos lenguajes y el streaming que no bloquea (E45), la consola sin 404, el buscador que encuentra la palabra al escribirla, la costura que no rompe el código y los nombres de descarga únicos (E47) y los chats que no se pierden al reiniciar, el resaltado que se queda al cerrar el modal y el marcador de compactación (E48), la continuación que no borra el código (E50) y la experiencia del resumen con el aviso de la cabecera de respuestas incompletas (E51), que la app NO se congele con una respuesta larga (E67: el mensaje de 336 310 chars tardaba 218 451 ms en formatearse), que el bloque que CRECE no se re-resalte entero (E69: 194 ms por frame, ahora 0-1 ms) y la **QA de escenarios de usuario** (E69: los tres escenarios de uso —individual cloud, individual local y sala cloud— desde la perspectiva de quien usa la app), el **resaltado de sintaxis** (E72: tree-sitter con el parser de verdad, shiki para los lenguajes sin gramática, las palabras clave resaltadas, el bloque con su propio scroll, el markdown que no rompe el chat, el coste de render y que el repintado NO entre en bucle), la **replicación de los prompts REALES de la ronda del 09/12/2026** (E73: el "&" suelto no da un «Continuar» fantasma, el botón pide la corrección, la sala no se auto-continúa una respuesta degenerada y el JavaScript dentro del HTML se resalta) y la **tercera vuelta de la misma ronda** (E74: el `<script>` sin cerrar se avisa, la corrección fallida no deja un callejón sin salida y el mensaje del streaming es EXACTO igual al final) | ~420 |

Total de comprobaciones automáticas: **más de 1.600**.

> **Cuántos grupos hay.** La suite tiene **107 grupos** numerados (del `1/107`
> al `107/107`). Por defecto se ejecutan **106**: el último es la prueba contra
> el servidor Ollama real, que solo corre con `--live`. Las E2E de navegador
> se cuentan aparte (74 con `--e2e`, más las 19 lentas con `--e2e-all`)
> porque no forman parte de la suite numerada.
>
> El runner se audita a sí mismo (`test_auditor_runner.js`): comprueba que
> las etiquetas van del 1 al último sin repeticiones, que el denominador
> coincide con el número de grupos y que cada grupo tiene su prueba. Sin
> esa auditoría, añadir un grupo puede dejar dos etiquetas con el mismo
> número (pasó en la E45) y el resumen puede decir una cosa y las etiquetas
> otra.

> **Por qué hay pruebas del auditor de exports.** La herramienta que revisa
> los `.txt` exportados por el usuario también puede equivocarse, y entonces
> oculta bugs reales de la app (falso negativo) o genera ruido que tapa los
> hallazgos (falso positivo). En la ronda E41 se encontraron dos fallos
> suyos: partía la respuesta por el primer `:`, que en `bonsai-2:4b` está
> dentro del nombre del modelo, y marcaba como cortada cualquier respuesta
> que terminara en `</html>`. `test_auditor_export_txt.js` fija ambos
> comportamientos con ejemplos reales.

---

## El mapa de cobertura de la app (QA)

La app tiene **114 controles** (botones, campos, selectores y áreas de
texto). Cada uno está apuntado en `tests/qa/cobertura.json` a la prueba que
lo cubre:

```json
{
  "controles": {
    "send-button": { "testeado_por": "tests/unit/test_qa_chat.js" },
    "ai-status-btn": { "testeado_por": "tests/e2e/verify_qa_interfaz.mjs",
                       "dinamico": true }
  }
}
```

El grupo `test_qa_mapa.js` comprueba tres cosas:

1. **Que el mapa está completo**: todo control del HTML está en el mapa. Si
   añades un botón a la app y no lo apuntas, el grupo falla.
2. **Que el mapa no miente**: la prueba nombrada tiene que existir y
   **mencionar de verdad** ese control. Un mapa que apunta a una prueba que
   no lo toca se considera mentira y falla.
3. **Que las pruebas se ejecutan**: todas las pruebas del mapa tienen que
   estar en `tests/run.sh`. Si no se ejecutan, el mapa promete cobertura que
   no existe.

`"dinamico": true` significa que la prueba recorre **todos** los controles
en tiempo de ejecución en vez de nombrarlos uno a uno (es el caso de la
E2E del recorrido). Ese fichero tiene que llevar el testigo
`QA-DINAMICO-TODOS` en su cabecera.

Además, `test_qa_inventario.js` comprueba que **cada control aparezca en
alguna prueba**: si un control no se nombra en ningún fichero de `tests/`,
el grupo falla y dice cuál es.

### Cómo añadir un control nuevo

1. Añade el control al HTML.
2. Añádelo a `tests/qa/cobertura.json` apuntando a la prueba que lo va a
   probar (o a la E2E, si el recorrido dinámico lo cubre).
3. Escribe esa prueba: nombra el control y comprueba que hace algo.
4. Si es un botón nuevo, añádelo también a la lista de la E2E
   `verify_qa_interfaz.mjs` si hay que pulsarlo (o márcalo como "no pulsar"
   si borra o descarga algo).

## Requisitos

| Nivel | Requiere |
|---|---|
| Unitarias e integración | `node` (probado con Node 20+) |
| `--live` | `node` + Ollama escuchando en `127.0.0.1:11434` |
| `--e2e` | `node` + Chrome o Chromium |

Si Chrome no está en una ruta habitual, se indica:

```bash
CHROME_PATH="/ruta/a/Chrome" bash tests/run.sh --e2e
```

El helper busca, por orden: `CHROME_PATH`, el Chromium de Playwright
(`~/Library/Caches/ms-playwright`), Google Chrome, Chromium y Edge.

### Variables de entorno

| Variable | Por defecto | Para qué |
|---|---|---|
| `CHROME_PATH` | (auto) | Ruta al ejecutable del navegador |
| `E2E_PORT` | `8097` | Puerto del servidor de pruebas |
| `E2E_BASE_URL` | `http://127.0.0.1:8097` | URL de la app servida |
| `E2E_CDP_PORT` | `9333` | Puerto del Chrome DevTools Protocol |

---

## Ejecutar un solo fichero

```bash
node tests/unit/test_rate_limiter.js
node tests/unit/test_fixes_E7_E10.js
```

### Las E2E necesitan la app servida

⚠️ **Una E2E no arranca el servidor de pruebas por su cuenta**: espera a que la
app esté servida en `E2E_BASE_URL` y, si no lo está, **falla con un error que no
dice nada del servidor**:

```
Error: timeout esperando: carga
    at waitFor (.../tests/e2e/helper_cdp.mjs:235:9)
```

Ese `timeout esperando: carga` **no significa que la app esté rota**: significa
que no había nadie sirviéndola. Es el fallo más desconcertante de la batería,
porque parece un error de la aplicación.

> **No es un defecto del código de la app.** Se comprobó con `git stash` sobre
> el commit anterior: las E2E fallan igual si se lanzan sueltas. Lo que falta
> no es el código, es el **servidor de pruebas**, que arranca el runner, no
> cada script.

Para lanzar una E2E suelta hay que **arrancar primero el servidor**:

```bash
# 1. Arrancar el servidor de pruebas (en otra terminal, o con &)
node tests/e2e/servidor.mjs &

# 2. Ahora sí, la E2E suelta
E2E_PORT=8097 node tests/e2e/verify_e51_resumen_ux.mjs
```

Y hay que **cerrarlo al terminar** (si no, sigue escuchando en el puerto 8097
y ocupa unos 63 MB de RAM sin que nadie lo use):

```bash
pkill -f "tests/e2e/servidor.mjs"
```

El runner (`tests/run.sh --e2e`) ya lo hace bien: levanta
`tests/e2e/servidor.mjs`, exporta `E2E_PORT` y `E2E_BASE_URL`, y ejecuta las
E2E **en secuencia** (comparten el puerto del Chrome DevTools Protocol, así que
en paralelo se pisan). Al terminar, cierra el servidor él mismo (incluido si
se interrumpe con Ctrl+C).

### La evidencia de la QA se DESCUBRE, no se apunta a un nombre fijo

`tmp_msn/` es una carpeta **temporal**: no se versiona (está en el `.gitignore`) y
los ficheros de cada ronda de pruebas se **borran y se sustituyen** por los de la
ronda siguiente. Por eso **ninguna prueba puede apuntar a un fichero concreto**
(`msn-ai-chats-2026-12-03.json`, `mario-2.html`, `har.har`…): en cuanto la QA
cambia sus ficheros, esas pruebas dejarían de comprobar nada (o fallarían sin
motivo).

Para eso está **`tests/unit/evidencia_qa.js`**, que *descubre* lo que hay en cada
ronda:

```js
const { evidenciaQA } = require("./evidencia_qa.js");
const ev = evidenciaQA(REPO);
// ev.exportChats  → el export de chats MÁS RECIENTE (o null)
// ev.har          → el HAR MÁS RECIENTE (o null)
// ev.descargados  → los ficheros de código que descargó el usuario
// ev.hayEvidencia → si hay algo que mirar
// ev.aviso        → por qué no hay evidencia (para el mensaje de la prueba)
```

Y la regla que se aplica en **todas** las pruebas que la usan:

- **Si hay evidencia**, se comprueba contra ella (y el resultado depende solo de
  invariantes, no de cifras de una ronda: «el detector no acusa código que
  funciona», «el código descargado es idéntico al que entregó el modelo»…).
- **Si no hay evidencia** (la carpeta no existe, o la QA aún no ha enviado sus
  registros), la comprobación **se salta con un aviso**: no falla. La evidencia
  de la QA es una *entrada externa* que llega por rondas; una prueba no puede
  exigir que esté siempre a mano.

Lo vigila el grupo **E63** (`test_qa_evidencia_adaptativa_e63.js`): comprueba que
el descubridor existe y funciona, que **ninguna** prueba usa el nombre de un
fichero de una ronda concreta ni una ruta absoluta de la carpeta de pruebas, y que
las que usan la evidencia se saltan cuando no la hay.

> Cuando la QA envíe una ronda nueva, **no hay que tocar ninguna prueba**: se
> sustituyen los ficheros de `tmp_msn/logs_pruebas/` y la batería sigue
> comprobando lo mismo sobre la evidencia nueva.

### Las pruebas NO deben dejar basura en tu equipo

Las E2E abren un Chrome *headless* real. Ese navegador **sí puede descargar
ficheros**, y si una prueba deja que la app pulse el botón "Exportar", el
fichero aparece en tu **carpeta de Descargas** (con nombres larguísimos y
numeritos "(12)", "(13)"...). Ya pasó: se llegaron a acumular 30 ficheros
`chat-*.txt` en la carpeta de descargas del usuario.

Ahora está blindado por dos vias:

1. `helper_cdp.mjs` **deniega todas las descargas** del navegador de pruebas
   (`Browser.setDownloadBehavior` con `behavior: "deny"`), asi que ninguna
   prueba puede escribir en tu disco.
2. Las pruebas que exportan interceptan el `click` del enlace y capturan el
   contenido por JavaScript (que es lo que hay que comprobar).

`tests/unit/test_higiene_pruebas.js` vigila las dos cosas, para que una
prueba nueva no rompa el pacto. Si añades una E2E que exporte, **no pulses
el enlace**: intercepta `HTMLAnchorElement.prototype.click` (mira
`verify_vivo_y_export.mjs`).

Lo mismo con el resto: el perfil del Chrome headless se crea en
`/tmp/cdp-profile-msnai-<pid>` y se borra al terminar la prueba (y también
si la interrumpes con Ctrl+C). Si alguna vez ves `/tmp` lleno de carpetas
`cdp-profile-msnai-*`, es que una prueba murió sin limpiar.

**Los modelos locales también se descargan de la RAM al terminar.** Algunas
E2E hablan con un modelo local de verdad (razonamiento, cola, botón
Continuar) y Ollama lo mantiene cargado unos minutos (`keep_alive`). Al
terminar la batería, el runner llama a
`tests/tools/liberar_modelos_ollama.mjs`, que le pide a Ollama que descargue
los modelos cargados (`keep_alive: 0`). Así el equipo del usuario no se
queda con varios GB ocupados y no parece que "la app no carga los modelos".
No borra nada del disco: solo libera la RAM. Si Ollama no está arrancado, no
hace nada y no es un error.

Se puede lanzar a mano cuando quieras:

```bash
node tests/tools/liberar_modelos_ollama.mjs
#  ✅ Liberado de la RAM: llama3.2:latest
```

Si se ejecutan **a mano**, hay que arrancar el servidor primero:

```bash
# 1. Servidor de la app (déjalo en primer plano o con &)
node tests/e2e/servidor.mjs &

# 2. La E2E que quieras
node tests/e2e/verify_chat_thinking.mjs
node tests/e2e/verify_sala_ram.mjs
```

Y hay que fijar las variables de entorno, si no el script busca el puerto por
defecto (8097) que puede no ser el del servidor arrancado:

```bash
export E2E_PORT=8097
export E2E_BASE_URL="http://127.0.0.1:8097"
export CHROME_PATH="$HOME/Library/Caches/ms-playwright/chromium-1248/chrome-mac-x64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing"
node tests/e2e/verify_sala_ram.mjs
```

### Las E2E que van contra el servidor de verdad (y las que no)

La batería **mezcla** las dos cosas, y conviene saber cuál es cuál:

| Tipo | E2E | Nota |
|------|-----|------|
| **Servidor simulado** | `verify_texto_corrupto_e41`, `verify_continuar_ux_e40`, `verify_respuesta_cortada`, `verify_stream_partido`, `verify_recorte_cards` | Interceptan `fetch` y devuelven una respuesta preparada. **Deterministas**: dan el mismo resultado siempre. |
| **Servidor real** | `verify_thinking_e2e` (fase A), `verify_chat_thinking`, `verify_sala_ram`, `qa_real_e38`, `qa_real_continuar_e39`, `qa_real_e51_resumen`, `qa_real_sala_cloud_e51`, `diag_*`, `verify_razonamiento_off`, `verify_cpu_y_cola`, `verify_vivo_y_export` | Hablan con el Ollama de verdad. Dependen de lo que conteste el modelo. |

Por qué importa: **una E2E que va contra el servidor real y depende de que el
modelo razone (o de que conteste entero) es inherentemente inestable**. Un modelo
en la nube no razona en todas las llamadas, y a veces devuelve el texto corrupto
(medido el 27/11/2026: 4 de cada 10 llamadas de `minimax-m3.1-flash:cloud`).
La fase A de `verify_thinking_e2e` fallaba 1 de cada 3 suites completas por
eso; ahora usa un servidor simulado y la FASE B (que sí necesita el modelo
local) sigue con el servidor real.

**Regla**: si lo que hay que comprobar es lo que hace la app, se simula. Si lo
que hay que comprobar es cómo se comporta el servidor, se va contra él, y esa
E2E va en el grupo **lento** (`--e2e-all`).

Si el puerto se queda ocupado de una ejecución anterior:

```bash
lsof -ti:8097 | xargs kill -9
lsof -ti:9333 | xargs kill -9
```

**Comprueba de que el servidor responde** antes de culpar a la app:

```bash
curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:8097/msn-ai.html
# 200 = todo bien
```

### El servidor se cierra solo

El runner levanta `tests/e2e/servidor.mjs` y lo cierra al terminar, **también
si se interrumpe** (`Ctrl+C`): hay un `trap` que lo mata al salir. Un
servidor de pruebas huerfano se queda escuchando en el 8097 y ocupa ~63 MB de
RAM sin que nadie lo use, así que si crees que la memoria sube después de
las pruebas, esto es lo primero que hay que mirar:

```bash
lsof -ti:8097 | xargs kill -9
```

Para lo mismo al terminar a mano, `Ctrl+C` en la terminal del servidor es
suficiente; si se quedó en segundo plano, el `kill` de arriba.

**Desde la E37 el runner tambien limpia el huerfano**: antes de arrancar, si
el puerto 8097 esta ocupado, comprueba que lo ocupa el servidor de pruebas de
este proyecto y lo cierra (`ℹ️  Cerrando el servidor de pruebas huerfano
(PID ...)`). Asi una ejecucion interrumpida no rompe la siguiente ni deja
procesos ocupando RAM. Nunca se toca un proceso ajeno al proyecto.

### Los perfiles de Chrome headless tambien se limpian

Cada prueba E2E abre un Chrome headless con un perfil temporal en
`/tmp/cdp-profile-msnai-<pid>`. **Desde la E38 ese perfil se borra al
terminar** (al salir con normalidad y tambien con `Ctrl+C`).

Antes se acumulaban: las 307 ejecuciones anteriores habian dejado **1,1 GB**
de perfiles en `/tmp`, y el usuario lo veia como ruido que crecia con cada
ronda de pruebas. Para limpiar los que quedaran de una vez:

```bash
rm -rf /tmp/cdp-profile-msnai-*
```

### Herramientas para analizar las pruebas del usuario

Cuando el usuario trae los registros de sus pruebas (un `.har` de DevTools, la
exportacion JSON de los chats o los `.txt` exportados), hay dos scripts que
los revisan y sacan la lista de anomalias sin tener que leerlos a mano:

```bash
# Resumen de las peticiones a /api/ del HAR: endpoints, estados, respuestas
# vacias, lineas NDJSON rotas y errores declarados por el servidor.
python3 tests/tools/analizar_har.py ruta/al/har.har

# Auditoria del export JSON de los chats: aviso de error dentro del
# contenido, razonamiento mezclado, repeticiones degeneradas, estado
# truncado incoherente y metricas en medio del texto.
python3 tests/tools/auditar_export.py ruta/al/msn-ai-chats-AAAA-MM-DD.json

# Auditoria del export .txt (el fichero que recibe el usuario): respuesta
# cortada a mitad de frase SIN el aviso de "respuesta incompleta".
python3 tests/tools/auditar_export_txt.py carpeta/con/los/exports
```

En las pruebas de la E38 (26/11/2026) estos dos scripts revelaron el fallo
real: las ocho respuestas NDJSON del HAR eran **100 % lineas JSON validas**
(la app las partia mal) y el export mostraba tres mensajes con el aviso de
error **dentro** del texto del modelo.

---

## Cómo se escriben las pruebas

No hay framework de test: cada fichero extrae los métodos reales de
`msn-ai.js` con expresiones regulares, los evalúa y los ejercita contra
fakes. Es a propósito — el proyecto no tiene dependencias de npm y así la
batería funciona en cualquier máquina con Node.

Padrón:

```js
function check(nombre, cond, detalle = "") {
  if (cond) { passed++; console.log(`  ✅ ${nombre}`); }
  else      { failed++;  console.log(`  ❌ ${nombre}`); }
}
```

Para añadir un método nuevo a la batería, basta con incluir su nombre en la
lista `methods` del fichero correspondiente (se extrae y se enlaza
automáticamente).

Las comprobaciones de "el código hace X" que no se pueden ejecutar sin
navegador se hacen sobre el **código fuente** (`src.includes(...)`), que es
lo que protege contra regresiones como la declaración duplicada de una
variable o el `ReferenceError` que rompía el streaming.

---

## Bugs que esta batería ha cazado

Ninguno de estos daba error visible:

| Bug | Síntoma |
|---|---|
| Timeout consumido en la cola | Un modelo esperaba 171 s detrás de otro y fallaba con `TimeoutError` sin llegar a generar nada |
| `think:false` a un modelo sin razonamiento | HTTP 400 "does not support thinking" |
| `think:false` en modo automático | El razonamiento de los modelos locales **nunca** aparecía |
| `contentChars` fuera de ámbito | **Todos** los chats individuales fallaban al terminar el stream |
| `json.message.thinking` en `/api/generate` | El razonamiento se descartaba siempre en el chat individual |
| Claves de almacenamiento distintas | La conversación se perdía en cada recarga |
| Razonamiento dentro de `content` | Se reenviaba al modelo y se exportaba como HTML crudo |
| `num_predict` compartido | La respuesta salía cortada a mitad de frase |
| Publicación solo al final | El bloque de razonamiento aparecía de golpe |
| Impresión en texto plano | Markdown sin renderizar y estado de los bloques perdido |
| `num_ctx` desbordado | La cache KV no cabía en la RAM: el equipo intercambiaba paginas y cada modelo bajaba a 0,7 tok/s (10 veces más lento) |
| Parámetros leidos como miles | `"752.39M"` se contaba como 752 **billones**: el contexto se recortaba a lo imposible |
| `locales` reasignado | `const` reasignada: el chat individual lanzaba una excepción al ajustar el carril local |
| LaTeX sin renderizar | Las fórmulas se veían en crudo (`$\rightarrow$`) en las salas de expertos |
| Sondeo en la cola de generaciones | 23 peticiones esperando detrás de un `GET /api/tags` que no genera nada |
| Presupuesto con otro contexto que el enviado | La sala pedía 8.000 tokens con un `num_ctx` de 6.298: HTTP 400 y el modelo no contestaba nunca |
| Adjunto enviado dos veces | El PDF de 9 páginas iba en el mensaje **y** desde IndexedDB: el contexto se doblaba |
| Relojes mezclados al medir el razonamiento | `Date.now() - performance.now()` daba ~1,8 billones de ms: el modelo quedaba marcado "lento" para siempre y dejaba de razonar |
| Contexto repartido a partes iguales | Añadir un modelo grande **reducía** el contexto de los pequeños |
| Sala creada sin avisar de la RAM | El usuario descubría que el documento se le recortaba a la mitad al leer la respuesta |
| Nivel de razonamiento que el servidor descarta en silencio | El usuario elegía "Bajo" y el modelo razonaba igual: Ollama **no da error**, aplica el valor por defecto del modelo |
| Acumulador de texto por chat | Con dos turnos a la vez en el mismo chat, el segundo vaciaba el buffer del primero: las respuestas se pisaban |
| Boton caido de la barra | La barra usaba `float` y el `ul` era mas estrecho que sus botones: el tercero se caia a la linea siguiente y no se veia |
| Refresco recursivo del selector | La app se congelaba: el "then" se llamaba a si mismo con la peticion ya cacheada |
| Respuesta medida dos veces | El perfil del modelo aprendia respuestas el doble de largas y el presupuesto del turno siguiente se calculaba mal |

---

## Mediciones (no son pruebas: son medidas del mundo real)

En `tests/tools/` hay herramientas que **miden** el comportamiento del servidor
real. No fallan ni pasan: describen lo que pasa, para decidir con datos.

| Herramienta | Qué mide |
|---|---|
| `medir_razonamiento_off.py` | Si apagar el razonamiento (`think=false`) compensa en los modelos **locales**, con un contexto realista (documento + pregunta) |
| `medir_razonamiento_corto.py` | Si se puede acortar el razonamiento de `qwen3.5:4b` desde el prompt |
| `medir_razonamiento_modelos.py` | **Cómo entrega cada modelo local su razonamiento y su respuesta** (que campo usa, cuanto razonamiento, cuanto presupuesto se come) |
| `medir_presupuesto_real.py` | Si el **razonamiento cuenta contra `num_predict`** (y cuanto es el presupuesto real de cada turno) |
| `medir_lineas_por_token.py` | Si cada linea del stream NDJSON equivale a un token (para saber si el conteo de lineas sirve como reloj de presupuesto) |
| `medir_corte_temprano.py` | **Cuánto ahorra el corte temprano** con el umbral real de la app |
| `medir_reintento_sala_cloud.py` | Si el **reintento sin razonamiento** de la sala cloud funciona (y con qué presupuesto) |
| `medir_espera_sala.py` | Cuánto se espera hoy en la sala **sin streaming** (y cuanto ahorraria el corte temprano) |
| `medir_ronda_sala.py` | Una **ronda** de la sala: en paralelo (lo de hoy) frente a **por turnos** (lo del debate), y cuanto contexto recibe cada participante |
| `medir_debate_sala.py` | El **coste real** del modo debate (cada uno ve las respuestas de los anteriores) |
| `medir_debate_aislado.py` | Aislado: nube sola (sin competencia de CPU) frente a local solo (contencion de CPU) |
| `medir_contexto_debate.py` | Cuanto contexto recibe cada participante en el debate (y si cabe) |
| `verificar_streaming_sala.py` | Que el **streaming de la sala** llega en varias partes y bien formado (nube y local), y que el contenido coincide con el de la peticion sin streaming |
| `medir_ctx.py`, `medir_locales.py`, `medir_truncamiento.py` | Contexto real que pide el servidor, modelos locales que hay y respuestas truncadas |

### El presupuesto: UNO, no dos (E53, 01/12/2026)

La pregunta mas importante sobre el presupuesto es: **¿hay un presupuesto para el
razonamiento y otro para la respuesta?** La respuesta es **NO: hay UNO**.

- En Ollama, `num_predict` es el **total** de tokens generados: el
  razonamiento y la respuesta se lo reparten. No hay dos campos ni dos
  presupuestos.
- **El CLI de Ollama no pone limite**: usa `num_predict = -1`, que significa
  "genera hasta el final" (`api/types.go`, `DefaultOptions`). Por eso en la
  terminal se ven el razonamiento Y la respuesta completos: no hay nada que
  los separe y nada que se agote. La app, en cambio, si lo pone (para poder
  avisar al usuario y medir las estadisticas), y por eso tiene este problema.
- En Ollama 0.40 el campo `think` tambien admite **niveles**
  (`"low"`, `"medium"`, `"high"`, `"max"`), pero son una instruccion
  *semantica* ("razona mas o menos"), **no** un presupuesto de tokens.

**Medido** (el 01/12/2026, `tests/tools/medir_presupuesto_real.py`, Ollama
0.40.17 en CPU) con `qwen3-vl:2b`, el modelo que peor se porta:

| `num_predict` | `eval_count` del servidor | Razonamiento | Respuesta | Tiempo |
|---|---|---|---|---|
| 300 | **300** (exacto) | 1 369 chars | **0** | 25,2 s |
| 1500 | **1500** (exacto) | 6 425 chars | **0** | 114,3 s |
| 4000 | 2 673 | 9 439 chars | 1 971 chars | 224,9 s |

Conclusiones:

1. **El razonamiento CUENTA contra `num_predict`**: con el presupuesto
   agotado, el servidor informa `eval_count` exactamente igual a
   `num_predict`. Eso permite medir el presupuesto **durante** el turno.
2. **Cada modelo se porta de forma distinta** (medido con 8 modelos): hay
   los que razonan 200 tokens y los que razonan 2 200. Por eso la app
   aprende la "norma" de cada modelo (`getModelObservedReasoning`) y no
   aplica el mismo corte a todos.
3. Los caracteres por token del **razonamiento** son ~4,3 (no los ~3,4 del
   texto normal): el razonamiento es ingles denso y empaqueta mas
   caracteres por token. Medirlo con el factor equivocado hacia que el corte
   salte antes de tiempo y se pierdan respuestas que iban a llegar.
4. Una linea del stream **no** es un token (medido: 802 lineas = 920
   tokens), asi que el conteo de lineas no sirve como reloj de presupuesto:
   se mide por caracteres.

**Lo que hace la app con esto** (E53):

- Si el modelo se gasta el presupuesto **razonando** y no deja nada de
  respuesta, el turno se **corta antes de tiempo** y se reintenta **sin
  razonamiento** (la unica palanca que ofrece Ollama). Antes se pagaba el
  turno entero para nada (114 s con 1500 tokens) y solo despues se
  reintentaba.
- El corte **no** se dispara si ya hay respuesta en camino, ni con
  presupuestos pequenos (un modelo puede razonar 172 tokens de un
  presupuesto de 300 y responder sin problema), ni por debajo de la norma
  medida del modelo.

- El corte **no** se confunde con la cancelacion del usuario (el boton
  rojo): el corte reintenta solo; el boton rojo para en seco.

**Y el presupuesto NO se infla por culpa del razonamiento** (E53): si el
modelo se come el presupuesto *razonando*, el "suelo" (el minimo que se le
pide) NO sube, porque el modelo no necesita mas tokens: necesita menos
razonamiento. Antes el suelo subia y, como el techo del cloud lo
multiplica por 3, el turno siguiente pedia 72 000 tokens para un modelo que
respondia de sobra con 8 000. Hay una migracion que retira el suelo ya
inflado a los usuarios que lo tengan guardado.

Para repetir la medición:

```bash
python3 tests/tools/medir_presupuesto_real.py [modelo ...]
python3 tests/tools/medir_corte_temprano.py [modelo ...]
```

### Cómo se mide lo de apagar el razonamiento

```bash
# el script mide, no juzga: imprime los numeros
python3 tests/tools/medir_razonamiento_off.py [modelo ...]

# y el mismo recorrido por la APP (navegador real, Ollama real)
node tests/e2e/verify_razonamiento_off.mjs
```

Resultado medido el 25/11/2026 en un MacBook Pro **Intel** (Ollama 0.40.17
**en CPU**, 16 GB de RAM), con un documento de 9 páginas de contexto y
`num_predict: 3000`:

| Modelo | Razonamiento ON | Razonamiento OFF |
|---|---|---|
| `qwen3.5:0.8b` | 310,8 s — 11 389 chars de razonamiento, **0** de respuesta, **cortada** | **66,3 s** — **4 918 chars de respuesta, completa** |
| `qwen3.5:4b` | 819,2 s — 7 505 de razonamiento + 4 359 de respuesta, cortada | 793,7 s — **11 578 chars de respuesta** (todo el presupuesto), cortada |
| `gemma4:latest` | 624,4 s — **25,3 s hasta el primer token**, 8 892 chars | 602,6 s — **0,7 s hasta el primer token**, 10 653 chars |
| `llama3.2:latest` | **HTTP 400** (no puede razonar: `{"values":[false]}`) | 291,2 s — 4 062 chars, completa |
| `qwen3-vl:2b` | 471,6 s — 10 092 de razonamiento, **0** de respuesta | 457,5 s — **11 010 de razonamiento, 0** (ignora `think=false`) |

Conclusiones:

1. **Apagar el razonamiento no es una comodidad**: con el razonamiento activo,
   el modelo small se queda **sin respuesta** (310 s para nada). Apagado, el
   mismo modelo responde en 66 s.
2. El presupuesto de generacion es **compartido**: el razonamiento se come los
   tokens de la respuesta. Con el mismo techo, la respuesta pasa de 4 359 a
   11 578 chars (2,7 veces mas) al apagar el razonamiento.
3. **La primera carga en RAM es brutal en CPU**: `qwen3.5:4b` tardo **905 s**
   en cargarse y `gemma4:latest` **641 s**. La heuristica de tamaño de la app
   decia 11 s (79 veces menos). Por eso ahora la app **mide** la primera
   llamada tambien en el chat individual y avisa de que la primera carga
   puede tardar mucho mas de lo estimado.
4. **`qwen3-vl:2b` razona siempre**, pidas lo que pidas: su plantilla es la
   variante *thinking* y no admite `/no_think`
   (`model/renderers/qwen3vl.go`). No es un fallo de la app: la app lo
   detecta, no pays un reintento inutil y entrega el razonamiento como
   respuesta para que el turno no quede en blanco.

> Aviso: estas medidas dependen **mucho** del equipo (CPU frente a GPU, RAM
> libre, si el modelo esta ya en RAM). En una maquina con GPU, o con el
> modelo ya cargado, los numeros son otros. Para repetirlas en otro equipo,
> `tests/tools/medir_razonamiento_off.py` es el script.

---

## Mantenimiento de los 22 idiomas

Los scripts de `tests/tools/` añaden claves a los 22 ficheros de `lang/`:

```bash
python3 tests/tools/update_reasoning_i18n.py
```

Conviene ejecutarlos tras añadir una clave nueva y comprobar que los 22
ficheros la tienen (las pruebas E1-E6 lo verifican).

Las mediciones (`tests/tools/medir_*.py`) documentan el comportamiento real
de los modelos en esta máquina: sirven de referencia para decidir los valores
por defecto (tiempo de espera, presupuesto de RAM, factor de RAM por disco).

---

## Cómo extraer código de msn-ai.js en una prueba (E61)

Para comprobar el codigo de un metodo, la prueba saca su texto de
`msn-ai.js`. **No se cuenta llaves a pelo**: ese contador ve las llaves de
los COMENTARIOS, de las CADENAS y de las EXPRESIONES REGULARES, y se
equivoca. Cuando se equivoca, el test comprueba OTRO codigo: falla sin que
nadie haya tocado nada, o peor, pasa sin comprobar lo que debe.

Pasos por los que ha pasado (03/12/2026):

- Un comentario con una llave de cierre suelta (al explicar un error de
  sintaxis) hizo que `sendToAI` terminara antes de tiempo: **cuatro** grupos
  de pruebas (E33, E35, E40, E53) fallaron a la vez, sin que nada de lo que
  comprobaban hubiera cambiado.
- Un acento grave dentro de una expresion regular
  (`/[{};=<>[\]()`|\x60]/`) es el **inicio** de una plantilla: el contador se
  comia el resto del fichero.

**Hay que usar el extractor compartido**, que salta comentarios, cadenas,
plantillas y expresiones regulares:

```js
const { textoDe, textoDeClase, extraer } = require("./extraer_metodo");

const bloque = textoDe(src, "continuarEnChat");   // metodo del prototipo
const clase = textoDeClase(src, "sendToAI");       // metodo de la clase
const fn = extraer(src, "continuarEnChat");        // el metodo como funcion
```

Y hay un **test que lo vigila** (`test_lint_extractores_e61.js`):

1. Que **ningún comentario** de `msn-ai.js` tenga llaves desequilibradas.
   Esto siempre se puede arreglar (reescribiendo el texto) y es la causa raiz
   del fallo. Si aparece uno, el mensaje dice la linea exacta.
2. Que el extractor compartido saque bien **todos** los metodos.
3. Que ningun test con un extractor debil extraiga un metodo fragil (los que
   tienen llaves sin cerrar dentro de una cadena, como las de LaTeX).

**Regla practica para los comentarios**: escribe "la llave de cierre" en
vez de la llave. Suena menos preciso, pero no engaña a nadie.

---

## Si algo falla: qué significa cada error

| Síntoma | Causa | Qué hacer |
|---|---|---|
| `timeout esperando: carga` | **No hay servidor de pruebas levantado.** La E2E no arranca el servidor por su cuenta | Arrancar `node tests/e2e/servidor.mjs &` y exportar `E2E_BASE_URL` (ver [Las E2E necesitan la app servida](#las-e2e-necesitan-la-app-servida)) |
| `ReferenceError: MSNAI is not defined` | Un método nuevo se usó en el código pero no se añadió a la lista `methods` del fichero de pruebas | Añadir el nombre del método a `METODOS` en el test correspondiente |
| `TypeError: this.<metodo> is not a function` | Ídem: el método se extrajo pero se llamó sin comprobación defensiva | O bien añadirlo a `METODOS`, ollamar al método de forma defensiva (`typeof this.x === "function" ? … : …`) |
| `ReferenceError: OllamaRateLimiter is not defined` | Falta extraer la clase `OllamaRateLimiter` en el `new Function` | Usar el patrón de `test_fixes_E23.js`: `extractRateLimiterClass()` + `new Function("MSNAI", …)` |
| `SyntaxError` en `msn-ai.js` | Se rompió la sintaxis al editar | `node --check msn-ai.js` lo detecta al instante |
| `EADDRINUSE` / puerto ocupado | Quedó un servidor o un Chrome de una ejecución anterior | `lsof -ti:8097 \| xargs kill -9` y `lsof -ti:9333 \| xargs kill -9` |
| La E2E pasa sola y falla en la suite (o al revés) | Las E2E comparten el puerto del CDP: **nunca en paralelo** | El runner ya las ejecuta en secuencia; si se lanzan a mano, una detrás de otra |

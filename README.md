# 🚀 MSN-AI - Windows Live Messenger con IA Local

![MSN-AI](assets/general/logo.png)

> *Donde la nostalgia se encuentra con la inteligencia artificial moderna*

**Versión 3.1.7** | **Licencia GPL-3.0** | **Por Alan Mac-Arthur García Díaz**

<p align="center">
  <img src="assets/screenshots/msn-ai-v3.1.0.png" alt="MSN-AI v3.1.0 - Interfaz principal" width="850"/>
</p>

Las novedades de cada versión están en el
[CHANGELOG.md](CHANGELOG.md).

---

## 📋 Tabla de Contenidos

- [🎯 ¿Qué es MSN-AI?](#-qué-es-msn-ai)
- [✨ Características Principales](#-características-principales)
- [🚀 Inicio Rápido](#-inicio-rápido)
- [📋 Requisitos del Sistema](#-requisitos-del-sistema)
- [🌍 Instalación por Plataforma](#-instalación-por-plataforma)
- [🧠 Comandos de Ollama](#-comandos-de-ollama-para-gestionar-modelos)
- [🎮 Guía de Uso](#-guía-de-uso)
- [⚙️ Configuración](#️-configuración)
- [🧪 Pruebas](#-pruebas)
- [🏗️ Arquitectura del Proyecto](#️-arquitectura-del-proyecto)
- [📊 Estadísticas del Proyecto](#-estadísticas-del-proyecto)
- [🤝 Contribuir](#-contribuir)
- [📞 Contacto y Soporte](#-contacto-y-soporte)
- [⚖️ Licencia](#️-licencia)


---

## 🎯 ¿Qué es MSN-AI?

MSN-AI es una aplicación web que combina la interfaz nostálgica de **Windows Live Messenger** con modelos de **IA local y en la nube** ejecutados a través de Ollama.

**Dos ediciones disponibles:**

| **🐳 Docker Edition** | **💻 Local Edition** |
|----------------------|---------------------|
| Instalación de 1 comando | Instalación tradicional |
| Cero configuración manual | Máximo control |
| Compatible universal | Rendimiento nativo |
| Ideal para nuevos usuarios | Ideal para desarrolladores |

---

## ✨ Características Principales

### 🎨 Interfaz y Experiencia
- **Interfaz** de Windows Live Messenger (WLM/MSN)
- **5 sonidos originales** de MSN (login, logout, message_in, message_out, nudge)
- **Estados de presencia** - Online 🟢, Away 🟡, Busy 🔴, Invisible ⚪
- **30 emoticones integrados** - 2 categorías (Naturales y Amor)
- **Animaciones MSN** - Efectos visuales clásicos.

### 🤖 Inteligencia Artificial
- **IA local integrada** - Compatible con todos los modelos de Ollama.
- **IA en la nube** - Modelos cloud de Ollama (con API Key o signin).
- **Detección automática de modelos** - Carga dinámica de modelos disponibles.
- **Multi-chat simultáneo** - La IA responde en varios chats a la vez.
- **Salas de Expertos (Expert Rooms)** 🏢 - Chats grupales con múltiples modelos de IA respondiendo secuencialmente.
- **Debate por turnos** 🗣️ - En una sala **solo cloud** los participantes se consultan **por turnos**: cada uno ve lo que dijeron los anteriores, como una reunión de expertos. En salas con modelos locales el debate viene **desactivado por defecto** (el límite de contexto ahí es físico) pero se activa con el botón 🗣️ de la sala, que avisa de lo que cuesta en contexto.
- **Streaming en la sala** ⏱️ - El texto de cada participante aparece **mientras se escribe**, en su sitio dentro de la sala (no al final cuando llega). Cada participante ocupa su turno aunque todavía no haya hablado: se ve un hueco reservado.
- **System Prompt para Salas Grupales** 🤖 - Instrucciones contextuales automáticas para cada modelo participante con variables dinámicas `{{MODEL_NAME}}` y `{{PARTICIPANT_LIST}}`.
- **System prompt por sala** 📝 - Cada sala de expertos puede tener el suyo: se define al crearla (en el mismo modal donde se eligen los participantes) y se puede cambiar después. Así conviven salas de temas distintos, y el prompt **viaja con la sala** al exportarla, importarla o imprimirla.
- **Detener respuesta** ⏹️ - Aborta generación en curso (funciona en chats individuales y salas de expertos).
- **Botón «Continuar»** ⏯️ - Cuando una respuesta se corta por el límite de generación, el botón la retoma **sin perder el hilo**: el modelo recibe lo que ya había dicho, el bloque de código abierto no se rompe y la numeración sigue donde estaba. En la sala, el botón aparece en el turno del participante que se cortó.
- **Aviso de continuation** 🔔 - Mientras se pide la continuación se ve que el modelo está trabajando (el título parpadea y hay un botón rojo para detener), como en una respuesta normal.
- **Notificación de estado a IA** - La IA sabe cuando cambias tu estado.
- **Parámetros Avanzados de Ollama** 🎛️ - Configuración avanzada para controlar las respuestas:
  - **num_ctx** - Tamaño del contexto (por defecto automático: el que declara el modelo, acotado entre 8192 y 32768 tokens)
  - **seed** - Semilla para reproducibilidad (0-2147483647)
  - **min_p** - Umbral de probabilidad mínima (0-1)
  - **stop sequences** - Secuencias de parada personalizadas
  - **responseFormat** - Formato de salida (texto o JSON)
- **Métricas de Generación** 📊 - Estadísticas visibles de cada respuesta:
  - Tiempo total de generación
  - Tokens de entrada/salida
  - Velocidad en tokens/segundo
- **Modelos de Razonamiento** 🧠 - Soporte para modelos con capacidad de reasoning (deepseek-r1, qwen3, gpt-oss)
- **Fórmulas en LaTeX** ➗ - Las matemáticas (`$...$` y `$$...$$`) se renderizan en el chat y en la impresión: `$\rightarrow$` se ve como `→`. Sin dependencias externas y sin tocar el código ni los precios en dólares.
- **Planificación de memoria real** 🧮 - La app mide la RAM **libre** del equipo que ejecuta Ollama y calcula cuántos modelos locales caben a la vez y con cuánto contexto, para que la memoria no se intercambie con el disco (el equipo va 10 veces más rápido así).
- **RAM y contexto de las salas, antes de crearlas** 📊 - Al elegir los participantes de una sala, la app te dice **cuánto contexto le toca a cada uno** (y si le llega un documento largo), **cuánta RAM mínima necesita la máquina** y **te impide crear una sala** que no cabría en la memoria. El contexto se reparte de forma justa: cada modelo recibe lo que necesita de verdad, no la mitad, y añadir uno grande ya no castiga a los pequeños. Solo se aplica a modelos locales servidos en esta misma máquina: las salas solo en cloud, o con Ollama en otro equipo, no se restringen.
- **Paralelismo local medido** 📊 - En un servidor con GPU los modelos locales se sirven en paralelo; si van por CPU, de uno en uno (en paralelo cada uno va 10 veces más lento). La app lo **mide** y avisa, y se puede forzar desde Ajustes.
- **API Key para Modelos Cloud** 🔐 - Autenticación segura para modelos Ollama Cloud

### 💬 Gestión de Chats
- **Persistencia automática** - localStorage del navegador **y copia en disco** (`~/.msn-ai/chats.json`): si el navegador limpia su caché, los chats se recuperan del servidor local. En el **primer arranque** (aún no hay copia) el servidor contesta «no hay chats» con un 200, así que la consola del navegador queda limpia.
- **Búsqueda avanzada** - En todos los chats o dentro de uno específico.
- **Buscador del chat actual** 🔎 - Como el `Ctrl+F` del navegador: resalta **solo en el texto** (nunca dentro de un atributo), cuenta las coincidencias («3 de 12») y navega entre ellas con `Enter`, `Shift+Enter` y `F3`. El resaltado se queda al cerrar el modal y se puede limpiar.
- **Ordenar historial** - Por fecha ascendente/descendente.
- **Indicadores de no leídos** - Resalta chats nuevos en verde.
- **Limpiar chat** - Borra mensajes sin eliminar el chat.
- **Cerrar chat** - Cierra vista sin eliminar (con confirmación)
- **Eliminar chat** - Elimina permanentemente (con modal)
- **Imprimir chat** - Versión imprimible con estilos.
- **Resumir conversación** - Sustituye los mensajes antiguos por un resumen para dejar sitio al resto de la conversación (como el `/compact` de Zed). Solo aparece si el servidor de Ollama lo admite.

### 🔍 Revisión del código que entrega el modelo
- **El código roto se avisa, no se descubre al abrirlo** - Cuando el modelo entrega un bloque que no puede funcionar (una llave sin cerrar, un paréntesis que se cierra antes de tiempo), la app lo detecta y lo dice: **«falta } (línea 42, columna 4)»**. Aparece el botón **Continuar** para pedirle el resto. Funciona igual en el chat individual y en la sala de expertos.
- **Si pediste código con errores, no te avisa** - Cuando pides «ejemplos de errores de sintaxis» o «una calculadora **que tenga errores**», el modelo entrega código roto **a propósito**: eso no es un fallo y no hay que seguir pidiendo «Continuar» (la app lo sabe por lo que pediste).
- **Parser de verdad (tree-sitter)** - El mismo motor de análisis sintáctico que usa **Zed**, en WebAssembly. Se baja **bajo demanda**: solo la gramática del lenguaje que aparece en el bloque, y con la versión fijada. Si no hay red, la app sigue funcionando igual (el detector de llaves sigue actuando).
- **34 lenguajes con gramática** - Bash, C, C#, C++, CSS, Dart, Elixir, Go, HTML, INI, Java, JavaScript, JSON, Kotlin, Lua, PHP, PowerShell, Python, Regex, Ruby, Rust, Scala, Solidity, Swift, TOML, TSX, TypeScript, Vue, Zig… Para los que no hay (YAML, SQL, Markdown…), el detector de llaves sigue funcionando.
- **Cero falsos positivos** - Antes de acusar a un bloque, se comprueba que no sea un **error de etiquetado**: un bloque de TypeScript puesto como `js` se revisa también con la gramática de TSX y, si está bien, no se avisa de nada. Y si el detector de llaves se equivoca, el aviso se retira solo.
- **El botón «Continuar» sabe lo que falta** - Si lo que falta es **texto**, se le pide al modelo que siga escribiendo donde se cortó (como siempre). Pero si lo que falta es un **arreglo** (un bloque cerrado con un error de sintaxis en medio), «continuar» no arregla nada: el modelo seguía escribiendo prosa y el bloque roto se quedaba roto. En ese caso la app le pide al modelo **el bloque corregido** y lo **sustituye** por el que estaba roto. Así el botón no se queda pegado ni hay que pulsarlo ocho veces seguidas.
- **Si la corrección tampoco funciona, se para** - Si el modelo devuelve el mismo código, o el código corregido sigue roto, la app **deja de ofrecer «Continuar»** en ese mensaje y te dice qué hacer (copiar el bloque y corregirlo a mano, o pedir una versión nueva). No hay bucles de pulsaciones.
- **Cada bloque se descarga con su propio nombre** - Si el modelo dice cómo se llama el fichero («Guárdalo como `index.html`»), ese es el nombre; si no, se pone uno por lenguaje («`styles.css`», «`script.js`»…). Cuando dos bloques acabarían con el mismo nombre, el segundo lleva un sufijo («`script-2.js`»), así que nunca te aparecen «index (1).html» en la carpeta de descargas ni dos botones que dicen lo mismo.

### 🎨 Resaltado de sintaxis (como el de Zed)
- **Tres motores, el mejor para cada bloque** - **tree-sitter** (el motor de Zed) para los 31 lenguajes que tienen gramática: resalta con el **parser de verdad**, así que distingue una palabra clave de un identificador que se le parece. **shiki** (las gramáticas de TextMate, las mismas de VS Code) para los ~185 restantes. **highlight.js** como último recurso.
- **Las palabras clave se resaltan de verdad** - `const`, `def`, `fn`, `return`… salen con su color, y los operadores y la puntuación con el suyo (antes, con el resaltado por regex, `const` y una variable parecida se veían igual).
- **Todo en local** - Las gramáticas de tree-sitter, sus **consultas de resaltado** (las de Neovim) y el módulo de shiki van dentro de `vendor/`: funciona sin internet.
- **Se carga en segundo plano** - El primer pintado usa el resaltado que ya está; cuando el motor bueno llega, el chat se repinta solo. No se nota.
- **La comprobación de sintaxis y el resaltado usan el mismo motor** - Si el código está mal, el aviso y el resaltado coinciden (antes eran dos motores distintos).

### 🖼️ Multimedia y herramientas
- **El modelo puede entregar imágenes, audio y video** 🖼️ - Si el modelo genera una imagen (o un audio), la app la **pinta** en el chat, con su enlace de descarga. Antes la imagen se recibia y se tiraba: el usuario leia un mensaje de texto donde deberia haber un dibujo. El tipo se deduce de los **bytes** (lo mismo que hace el servidor), asi que un audio se reproduce como audio.
- **El HTML con `<img>`, `<audio>` o `<video>` no lo borra la app** - El saneador de HTML permitia las etiquetas pero **no sus atributos**: una imagen sin `src` no pintaba nada. Ahora `src`, `controls`, `type` y `poster` pasan el filtro.
- **El modelo puede pedir herramientas** 🔧 - La app declara al modelo lo que puede pedir (la hora, una cuenta, el contenido de un adjunto) **solo si el modelo las admite** (lo declara el servidor) y solo si lo has encendido en los ajustes. La app ejecuta la herramienta, le devuelve el resultado y el modelo contesta con la respuesta final.
- **Herramientas de la app** - `hora_actual`, `calcular` (sin `eval`: hay un analizador propio que solo hace cuentas), `listar_modelos`, `listar_adjuntos`, `leer_adjunto`, `buscar_en_adjuntos` y `resumen_conversacion`. Todas son locales y de solo lectura.
- **Tus propias herramientas** - En los ajustes (JSON) puedes añadir herramientas que devuelven un texto fijo o que llaman a una URL.
- **En el chat individual y en la sala** - El ciclo completo funciona en los dos sitios, con modelos locales y de la nube.

### 🔧 El registro de herramientas, los permisos y el catálogo progresivo
- **31 herramientas, todas en un solo registro** - Las siete primeras (hora, calculadora, adjuntos…), las once de **Prioridad 1** (preguntar al usuario, memoria, buscar en los chats, reaccionar con un emoji, notas, tareas, avisar, temporizador, voz, leer resultados largos) y las once de **Prioridad 2** (ficheros del disco, buscar en internet, **MCP**, ejecutar código, preguntar a otro modelo). Cada una con su JSON Schema y su descripción de **cuándo** usarla.
- **El modelo sabe lo que tiene** - En el prompt va el listado de herramientas disponibles (una línea cada una): el modelo no adivina, sabe qué puede pedir.
- **Catálogo progresivo** 🧭 - Con 31 herramientas los schemas no caben en el contexto de un modelo local de 8k (serían casi 2 500 tokens en cada turno). Así que el modelo recibe solo las "calientes" y dos puentes (**buscar_herramienta** y **usar_herramienta**): si necesita otra, la busca y la llama. Es lo que hacen las seis apps de ejemplo de las que se ha estudiado el diseño.
- **Los permisos los pide el usuario** 🔐 - Las herramientas que tocan el disco, internet, la red o ejecutan código **no se ejecutan solas**: el modelo pide permiso, aparece una tarjeta con lo que va a hacer y tres botones («Permitir una vez», «Permitir siempre», «Denegar»), y el turno **se queda abierto** esperando. Sin un «sí», la herramienta no se ejecuta y el modelo recibe el aviso.
- **Herramientas propias y MCP** - Puedes definir tus propias herramientas en JSON (texto fijo o una llamada HTTP) y conectar servidores MCP de otras aplicaciones. El modelo **solo** puede llamar a los que tú hayas configurado: nunca a una dirección cualquiera.
- **Nuestro propio MCP** 🔌 - La app también es un servidor MCP (`/api/mcp`): otras aplicaciones pueden usar sus herramientas (leer tus chats, buscar en tus ficheros, buscar en internet) como si fueran las tuyas.
- **Carpeta de trabajo `workspace/`** 📁 - Los ficheros del disco que tocan los LLM están **confinados** a `workspace/` (dentro del proyecto), no al proyecto entero: un modelo con la herramienta «escribir_archivo» **no puede borrar el código de la app**. La carpeta se crea sola y su contenido **no se versiona** en git (es trabajo tuyo). Se puede cambiar con la variable `MSN_AI_WORKSPACE`.
- **La sala no pierde tu mensaje** 🗣️ - En una sala de expertos, **todos** los participantes reciben tu pregunta. Antes, con la sala llena, el mensaje se recortaba a vacío y los participantes contestaban «no has escrito ninguna instrucción» (reportado por la QA el 18/12/2026).

### 🗺️ Hoja de ruta
- **CodeMirror 6 en los bloques de código** - Poder abrir un bloque en un editor de verdad (con números de línea, edición y copiado) en vez de solo leerlo. Queda para una versión posterior: es un *editor*, no un resaltador, y necesita un `EditorView` por bloque con su ciclo de vida (sobre todo mientras el modelo escribe).

### ⏱️ Tiempos y continuaciones
- **El aviso de espera dice lo que va a tardar de verdad** - «Con este modelo esto puede tardar **unos 40 segundos**» (o «**hasta 12 minutos**» si todavía no se sabe lo rápido que es). Antes decía siempre el tiempo *máximo* de espera (12 minutos en los modelos cloud que razonan) y la respuesta llegaba a los 20 segundos.
- **La respuesta cortada se continúa sola (una vez)** - Si el modelo se queda sin presupuesto a mitad de un fichero largo, la app **continúa por su cuenta** (solo en la nube, y solo una vez) en lugar de obligarte a pulsar «Continuar» varias veces. Si vuelve a cortarse, el botón sigue ahí para que decides tú.

### 📦 Funciona SIN internet
- **Todo lo que la app necesita va dentro del proyecto** - Markdown (`marked`), saneado (`DOMPurify`), resaltado (`highlight.js` con sus 192 lenguajes, más `tree-sitter` y `shiki`), lectura de PDF (`pdf.js`), OCR (`tesseract`) y el parser de sintaxis (`tree-sitter`). Sin conexión, la app sigue **formateando el markdown, resaltando el código, leyendo PDF y comprobando si el código está roto**.
- **El CDN queda como respaldo** - Si un fichero falta en la carpeta `vendor/`, la app lo pide a internet. Así una instalación incompleta o muy antigua sigue funcionando con conexión.
- **Sin peticiones inesperadas** - La app solo habla con su propio servidor: no pide nada a ningún host de fuera (lo comprueba una prueba end-to-end que **bloquea el CDN** y verifica que todo sigue funcionando).
- **Cómo actualizar las librerías** - `python3 tests/tools/vendor_descargar.py` las vuelve a bajar y rehace el manifiesto con los hashes.

### 🧠 Control del razonamiento
- **Presupuesto ajustado al modelo** - La app mide lo que cada modelo necesita de verdad (razonamiento y respuesta por separado) y se le pide en el primer intento. Si la respuesta sale cortada, reintenta con el techo completo.
- **Niveles de razonamiento que no mienten** - El interruptor de encendido y apagado del razonamiento funciona con cualquier modelo. Los **niveles** (`Bajo`, `Medio`, `Alto`, `Máximo`) solo se ofrecen donde sirven: la app lee en `/api/show` qué controles admite cada modelo y **solo ofrece y solo manda lo que ese modelo admite**. Con solo modelos locales (que solo aceptan encender y apagar) el ajuste general muestra los niveles **deshabilitados** y explica por que; con un chat concreto el selector ofrece `Razona` / `Sin razonamiento` / `Sin nivel (decide el modelo)`. Si un modelo acepta el nivel pero no lo hace caso, se marca en la propia lista (no se bloquea el selector) y la app deja de pedir ese nivel en concreto.

### 📁 Gestión de Archivos
- **Subir archivos TXT** - Carga archivos de texto directamente.
- **Subir archivos PDF** - Procesamiento completo con extracción de texto.
- **Subir archivos JPG, PNG, GIF, SVG** - Procesamiento completo de imágenes.
- **OCR integrado** - Tesseract.js para PDFs escaneados.
- **Fragmentación inteligente** - División automática en chunks.
- **Persistencia en IndexedDB** - Almacenamiento de archivos adjuntos.
- **Descarga de archivos** - Recupera archivos en formato original.
- **Preview de archivos** - Vista previa antes de enviar.
- **Límite de 10MB** - Por archivo para rendimiento óptimo.

### 📝 Edición de Texto
- **Ajuste de tamaño** - 10px a 32px con botones ±
- **Formato de texto** - Negrita, cursiva, subrayado.
- **Dictado por voz** 🎤 - Web Speech API con reconocimiento continuo, feedback visual/auditivo, y soporte multiidioma.
- **Emoticones mejorados** 😊 - 2 categorías (Naturales y Amor) con cierre automático al seleccionar.
- **Zumbido/Nudge** 📳 - Como MSN original.

### 🎨 Generador de Prompts Profesional
- **Formulario avanzado** con 11 campos especializados:
  - 👤 Rol del LLM.
  - 📝 Contexto.
  - 👥 Audiencia.
  - 📋 Tareas (múltiples líneas).
  - ℹ️ Instrucciones.
  - 💬 Empatía y Tono.
  - ❓ Clarificación.
  - 🔄 Refinamiento.
  - 🚫 Límites.
  - ⚠️ Consecuencias.
  - ✨ Ejemplo de Respuesta.
- **Generación automática** de prompts estructurados.
- **Visualización profesional** con formato.
- **Modo edición** para modificar prompts existentes.

### 📚 Gestor de Prompts Guardados
- **Biblioteca completa** de prompts con metadatos:
  - Nombre personalizado.
  - Descripción detallada.
  - Categoría personalizable.
  - Tags/etiquetas múltiples.
  - Fecha de creación.
- **Sistema de filtrado**:
  - Por categoría.
  - Por búsqueda de texto.
  - Visualización tipo Pinterest.
- **Gestión avanzada**:
  - Ver detalles completos.
  - Editar prompts guardados.
  - Usar directamente en chat.
  - Cargar en formulario.
  - Eliminar individual o todos.
- **Import/Export** de prompts (JSON).
- **Contador** de prompts guardados.
- **Almacenamiento** en localStorage.

### 📤 Import/Export
- **Exportar todos** - JSON completo con configuración.
- **Exportar seleccionados** - Con checkboxes.
- **Exportar chat actual** - Conversación individual.
- **Exportar prompts** - Biblioteca completa.
- **Importación inteligente** - Resolución automática de conflictos.
- **Importar prompts** - Desde archivo JSON.

### 🌍 Sistema Multiidioma (22 idiomas)
🇪🇸 Español | 🇬🇧 Inglés | 🇩🇪 Alemán | 🇫🇷 Francés | 🇸🇦 Árabe | 🇨🇳 Chino | 🇮🇳 Hindi | 🇧🇩 Bengalí | 🇵🇹 Portugués | 🇷🇺 Ruso | 🇯🇵 Japonés | 🇰🇷 Coreano | 🇮🇩 Indonesio | 🇹🇷 Turco | 🇵🇰 Urdu | 🇻🇳 Vietnamita | 🇮🇳 Tamil | 🇮🇳 Telugu | 🇮🇳 Maratí | 🇮🇳 Panyabí | 🇵🇪 Quechua | 🇧🇴 Aymara

- **Detección automática** del idioma del navegador.
- **Cambio manual** desde configuración.
- **Persistencia** entre sesiones.
- **Traducción completa** de toda la interfaz y notificaciones.
- **System Prompt multiidioma** - Traducción automática del system prompt al cambiar idioma.
- **Sin texto hardcodeado** - Todas las notificaciones usan el sistema i18n.
- **Interpolación inteligente** - Variables dinámicas en mensajes traducidos.

### 🐳 Docker Edition
- **Instalación simplificada** - Un comando para instalar.
- **Scripts de gestión** - Inicio, parada, estado, logs, limpieza.
- **Health checks automáticos** - Monitoreo de servicios.
- **Volúmenes persistentes** - Datos y configuración.
- **Opción Nuclear** - Reset completo de MSN-AI.

### 💻 Local Edition
- **Rendimiento nativo** - Sin overhead de contenedores.
- **Scripts automáticos** - Para Linux, Windows y macOS.
- **Detector de hardware** - Recomienda modelos según tu sistema.
- **Accesos directos** - Lanzadores en escritorio.

---

## 🚀 Inicio Rápido

### 🐳 Docker Edition (Recomendado)

#### 🐧/🍎 Linux / macOS
```bash
git clone https://github.com/mac100185/MSN-AI.git
cd MSN-AI

chmod +x start-docker.sh
./start-docker.sh --auto

```

**Instalación de modelos IA Cloud (Opcional):**
```bash
# Para Linux
cd linux  
./docker-install-cloud-models.sh

# Para macOS
cd ../macos
./docker-install-cloud-models-mac.sh
```

**Memoria disponible para Ollama (opcional):**

El contenedor de Ollama tiene un límite de memoria de 4 GB por defecto. Si
trabajas con modelos grandes, ajústalo (la app usa este valor para calcular
cuántos modelos locales puede cargar en paralelo):

```bash
# Ejemplo: 16 GB para Ollama
OLLAMA_MEMORY_LIMIT=16G ./start-docker.sh --auto
```

#### 🪟 Windows (PowerShell)
```powershell
git clone https://github.com/mac100185/MSN-AI.git
cd MSN-AI
cd windows
Set-ExecutionPolicy -ExecutionPolicy RemoteSigned -Scope CurrentUser
Unblock-File -Path .\start-msnai-docker.ps1
.\start-msnai-docker.ps1 --auto
```

> 💡 Si has descargado el proyecto como **ZIP** en lugar de clonar el
> repositorio, Windows marca los `.ps1` como "de Internet" y la politica de
> ejecucion los bloquea. Desbloquea **todos** de una vez:
>
> ```powershell
> Get-ChildItem -Path . -Recurse -Filter *.ps1 | Unblock-File
> ```
>
> (Con `git clone` no hace falta: Git no marca los ficheros.)
>
> 💡 Si `Set-ExecutionPolicy` falla con un mensaje de **GPO de la empresa**
> ("MachinePolicy or GroupPolicy"), no puedes cambiar la politica: arranca
> el proyecto con el bypass, que solo vale para esa ejecucion:
>
> ```powershell
> powershell -ExecutionPolicy Bypass -File .\start-msnai-docker.ps1 --auto
> ```

**Instalación de modelos IA Cloud (Opcional):**
```powershell
Unblock-File -Path .\docker-install-cloud-models.ps1
.\docker-install-cloud-models.ps1
```

#### Scripts de gestión Docker:

**Linux:**
```bash
cd linux
./docker-start.sh              # Iniciar
./docker-status.sh             # Estado
./docker-logs.sh --follow      # Logs en tiempo real
./docker-stop.sh               # Detener
./docker-cleanup.sh -a         # Eliminación total
./docker-check-config.sh       # Verificar configuración
./docker-diagnostics.sh        # Diagnóstico completo
./docker-test-ai.sh            # Probar IA
```

**macOS:**
```bash
cd macos
./docker-diagnostics-mac.sh    # Diagnóstico para macOS
./docker-check-signin-mac.sh   # Verificar signin cloud
# Resto de scripts en carpeta linux/
```

#### Acceso:
- Local: `http://localhost:8000/msn-ai.html`
- Remoto: `http://[IP-SERVIDOR]:8000/msn-ai.html`

### 💻 Local Edition - Un comando
#### 🐧 Linux / 🍎 macOS
```bash
git clone https://github.com/mac100185/MSN-AI.git
cd MSN-AI
chmod +x start.sh
./start.sh --auto          # Iniciar MSN-AI (detecta el SO y delega)
```

> 💡 `start.sh` de la **raíz** es el lanzador universal: detecta si el sistema
> es Linux o macOS y delega en `linux/start-msnai.sh` o en
> `macos/start-msnai-mac.sh`. No hace falta entrar en ninguna subcarpeta.

#### 🪟 Windows
```powershell
git clone https://github.com/mac100185/MSN-AI.git
cd MSN-AI
Set-ExecutionPolicy -ExecutionPolicy RemoteSigned -Scope CurrentUser
Unblock-File -Path .\start.ps1
.\start.ps1 --auto       # Iniciar MSN-AI
```

> 💡 `start.ps1` delega en `windows\start-msnai.ps1`. Si has descargado el
> proyecto como **ZIP**, desbloquea **todos** los scripts:
>
> ```powershell
> Get-ChildItem -Path . -Recurse -Filter *.ps1 | Unblock-File
> ```
>
> 💡 Si `Set-ExecutionPolicy` falla por la **GPO de la empresa**, arranca
> con el bypass (solo vale para esa ejecucion):
>
> ```powershell
> powershell -ExecutionPolicy Bypass -File .\start.ps1 --auto
> ```


### 📋 El informe del equipo (al arrancar)

Al arrancar, el lanzador imprime en la terminal un **informe detallado del
hardware y del sistema operativo** donde se está ejecutando la app:

```
── Sistema ──────────────────────────────────────────────────────────
  Sistema operativo  : macOS 26.7.3 (build 25G342)
  Núcleo            : 25.6.0
  Arquitectura       : x86_64
  ...
── Memoria ──────────────────────────────────────────────────────────
  Total              : 16.0 GB
  Usada              : 9.7 GB
  Disponible         : 6.3 GB
  Swap               : 941.5 MB de 2.0 GB
── GPU ──────────────────────────────────────────────────────────
  Modelo             : Intel UHD Graphics 630
  VRAM               : 1536 MB
  Metal              : Metal 3
...
── Software ──────────────────────────────────────────────────────────
  Ollama             : 0.40.17 (http://localhost:11434)
  Modelos en RAM     : qwen3.5:0.8b
  RAM de los modelos : 547.5 MB
```

Sirve para **saber si un fallo es del equipo o de la app**: sin RAM, sin GPU,
un disco casi lleno, Ollama yendo por CPU en vez de por GPU… todo eso hace que
las respuestas tarden una eternidad o se corten, y sin el informe es imposible
saberlo.

El informe se guarda también en `tmp_msn/informe-entorno.txt` para poder
adjuntarlo al reporte del error. Funciona igual en **Windows**, **macOS** y
**Linux**, y **nunca detiene el arranque**: si algún dato no se puede leer, esa
línea se omite y la app arranca igual.

> 💡 Se puede generar otra vez cuando haga falta, sin arrancar la app:
>
> ```bash
> bash tools/informe_entorno.sh . 8000     # macOS / Linux
> ```
>
> ```powershell
> powershell -ExecutionPolicy Bypass -File tools\informe_entorno.ps1 -ProjectRoot "." -Port 8000
> ```

> 💡 En **Docker** también sale, pero **la RAM y la CPU que muestra son las del
> contenedor**, no las de tu equipo: el informe lo avisa para que no se lea mal.
> Lo que de verdad limita la app es lo que pongas en `docker-compose.yml`
> (`memory:` y `cpus:`).

**Nota:** el informe cuenta lo que ocupa la app **sin** `tmp_msn/` (donde se
guardan las copias de referencia y las pruebas, que no son parte de la app).

### 💻 Local Edition - Por sistema operativo individual
#### 🐧 Linux
```bash
git clone https://github.com/mac100185/MSN-AI.git
cd MSN-AI
cd linux
chmod +x *.sh
./ai_check_all.sh              # Detecta hardware (opcional)
./start-msnai.sh --auto        # Iniciar MSN-AI
./create-desktop-shortcut.sh   # Crear lanzador
```

#### 🍎 macOS
```bash
git clone https://github.com/mac100185/MSN-AI.git
cd MSN-AI
cd macos
chmod +x *.sh
./ai_check_all_mac.sh          # Detecta hardware (opcional)
./start-msnai-mac.sh --auto    # Iniciar MSN-AI
./create-desktop-shortcut-mac.sh  # Crear un acceso directo en el escritorio
```

#### 🪟 Windows
```powershell
git clone https://github.com/mac100185/MSN-AI.git
cd MSN-AI
cd windows
Set-ExecutionPolicy -ExecutionPolicy RemoteSigned -Scope CurrentUser
Unblock-File -Path .\start-msnai.ps1
Unblock-File -Path .\ai_check_all.ps1
Unblock-File -Path .\create-desktop-shortcut.ps1
.\ai_check_all.ps1             # Detecta hardware (opcional)
.\start-msnai.ps1 --auto       # Iniciar MSN-AI
.\create-desktop-shortcut.ps1  # Crear acceso directo
```

**Acceso:**
- Local: `http://localhost:8000/msn-ai.html`

**Nota importante:** Si el puerto 8000 está en uso, MSN-AI intentará usar el puerto 8001 y así sucesivamente hasta encontrar uno disponible. Si por lo tanto los chats estarán disponibles en el puerto libre encontrado. Por ejemplo si creaste chats en el puerto 8000 y si luego MSN-AI pasa al 8001, los chats del puerto 8000 no estarán disponibles en el puerto 8001.

### ⏹️ Detener Correctamente

**En Docker:**
```bash
cd linux  # Linux o macOS
./docker-stop.sh
```
**En Windows usar la GUI de Docker para detener MSN-AI**

**En Local:**
```bash
Ctrl + C  # En la terminal donde se ejecutó (Windows, Linux, macOS)
```

**Emergencia Docker:**
```bash
cd linux  # Linux o macOS
./docker-cleanup.sh -a  # Reset completo MSN-AI
```

**Emergencia Local:**
```bash
# Linux/macOS
pkill -f "start-msnai"
pkill -f "python.*http.server"

# Windows
Get-Process -Name "python" | Where-Object {$_.CommandLine -like "*http.server*"} | Stop-Process
```

---

## 📋 Requisitos del Sistema

> 🌐 **La app NO necesita internet.** Las librerías que usa (el resaltado de
> código, el renderizador de markdown, el saneador de HTML, el lector de PDF,
> el OCR y el parser de sintaxis) van **dentro del proyecto**, en la carpeta
> `vendor/`. Se puede trabajar con LLMs locales en un PC **sin conexión**:
> el markdown se formatea, el código se resalta y se comprueba si está roto.
>
> Internet solo hace falta para:
> - **Bajar los modelos** de Ollama (la primera vez).
> - **Usar modelos en la nube** (por definición van a internet).
> - **Actualizar las librerías** (`python3 tests/tools/vendor_descargar.py`).
>
> El CDN queda como **respaldo**: si faltara un fichero en `vendor/`, la app
> lo pediría a internet en vez de romperse.

### 🐳 Docker Edition
- **Docker Engine** 20.10+ o Docker Desktop
- **SO**: Linux (Ubuntu 18.04+, Debian 10+), Windows 10/11, macOS 10.14+
- **RAM**: 2GB+ (16GB recomendado para modelos grandes)
- **Disco**: 10GB+ libre (la app ocupa ~50 MB con las librerías dentro)
- **GPU**: NVIDIA (opcional, para aceleración)

### 💻 Local Edition

**Linux:**
- Ubuntu 18.04+, Debian 10+, Fedora 32+ o compatible
- **Python 3** o **Node.js 18+** (uno de los dos; se usa como servidor web local)
- Ollama instalado

**Windows:**
- Windows 10/11 (64-bit)
- PowerShell 5.1+
- **Python 3** o **Node.js 18+** (uno de los dos; se usa como servidor web local)
- Ollama instalado

> 💡 Los scripts de Windows (`windows/*.ps1`) se guardan en **UTF-8 con BOM**,
> que es lo que hace que Windows PowerShell 5.1 los lea correctamente (sin
> BOM los lee como ANSI y los acentos se ven rotos). Además solo usan
> caracteres que la consola de Windows puede dibujar, así que se leen bien
> tanto en la consola clásica como en Windows Terminal.

**macOS:**
- macOS 10.14+ (Mojave o superior)
- **Python 3** (`xcode-select --install` lo instala) **o Node.js 18+**
- Ollama instalado

> 💡 El servidor web local puede ser Python o Node.js. El proyecto incluye
> `tools/server.mjs`, un servidor estático **sin dependencias** que no necesita
> instalar nada ni tener conexión a internet. Si no hay ninguno de los dos, el
> lanzador lo indica con el comando exacto para instalarlo.

### 🌐 Común para Ambas Ediciones
- **Navegador**: Chrome 80+, Firefox 75+, Safari 14+, Edge 80+
- **JavaScript** habilitado
- **localStorage** disponible

### ⚡ Aceleración por GPU:Apple Silicon en macOS

> 🔴 **Esto es lo primero que hay que comprobar si los modelos locales van
> muy lentos.** En macOS, **Ollama solo usa la GPU en los Mac con Apple
> Silicon** (M1/M2/M3/M4). Su backend de Metal **no funciona en los Mac con
> chip Intel**, aunque el equipo tenga una GPU discreta con Metal 3 (por
> ejemplo, un AMD Radeon Pro).
>
> **En un Mac con chip Intel, Ollama trabaja siempre en CPU.** La diferencia
> medida es de **5 a 20 veces**: un modelo de 4B pasa de ~60 tok/s a ~3 tok/s.
> Con esa velocidad, un modelo que razona puede tardar **minutos** en
> responder y agotar el tiempo de espera (la app lo avisa con un aviso
> explícito).
>
> Cómo saber en cuál de los dos casos estás:
>
> ```bash
> # Si esto devuelve "arm64", tienes Apple Silicon (GPU acelerada).
> # Si devuelve "x86_64", tienes un Mac con chip Intel (solo CPU).
> uname -m
>
> # Y esto muestra si Ollama ha detectado alguna GPU:
> #   "inference compute" id=cpu   -> SIN GPU (esperado en Intel)
> #   "inference compute" id=GPU   -> con GPU
> tail -n 50 ~/.ollama/logs/server.log | grep "inference compute"
> ```
>
> En un Mac con chip Intel, las opciones son:
> 1. **Usar modelos cloud** (`:cloud`), que no dependen de tu hardware.
> 2. **Usar modelos pequeños** (≤ 4B) y aceptar la lentitud.
> 3. **Migrar a un equipo con Apple Silicon** (o a Docker con GPU NVIDIA).

### 🤖 Modelos de IA Recomendados

**GPU con 4GB+ VRAM:**
- `mistral:7b` (Local)
- `llama3.2:latest` (Local)
- `qwen2.5:7b` (Local)
- `qwen3-vl:235b-cloud` (Nube)
- `gpt-oss:120b-cloud` (Nube)
- `qwen3-coder:480b-cloud` (Nube)
- `deepseek-v3.1:671b-cloud` (Nube)
- `gpt-oss:20b-cloud` (Nube)
- `qwen3-vl:235b-instruct-cloud` (Nube)
- `minimax-m2:cloud` (Nube)
- `kimi-k2:1t-cloud` (Nube)
- `kimi-k2-thinking:cloud` (Nube)
- `glm-4.6:cloud` (Nube)
- `mistral-large-3:675b-cloud` (Nube)
- `cogito-2.1:671b-cloud` (Nube)
- `cogito-2.1:671b-cloud` (Nube)
- `gemini-3-pro-preview:latest` (Nube)
- `ministral-3:3b-cloud` (Nube)
- `ministral-3:8b-cloud` (Nube)
- `ministral-3:14b-cloud` (Nube)
- Modelos cloud de Ollama (requieren autenticación por signin)

**CPU o GPU NVIDIA con 8GB+ RAM:**
- `phi3:mini` (Local - 3.8GB)
- `gemma2:2b` (Local - 1.6GB)
- `tinyllama` (Local - 637MB)
- `qwen2.5:3b` (Local - 1.9GB)
- `qwen3-vl:235b-cloud` (Nube)
- `gpt-oss:120b-cloud` (Nube)
- `qwen3-coder:480b-cloud` (Nube)
- `deepseek-v3.1:671b-cloud` (Nube)
- `gpt-oss:20b-cloud` (Nube)
- `qwen3-vl:235b-instruct-cloud` (Nube)
- `minimax-m2:cloud` (Nube)
- `kimi-k2:1t-cloud` (Nube)
- `kimi-k2-thinking:cloud` (Nube)
- `glm-4.6:cloud` (Nube)
- `mistral-large-3:675b-cloud` (Nube)
- `cogito-2.1:671b-cloud` (Nube)
- `cogito-2.1:671b-cloud` (Nube)
- `gemini-3-pro-preview:latest` (Nube)
- `ministral-3:3b-cloud` (Nube)
- `ministral-3:8b-cloud` (Nube)
- `ministral-3:14b-cloud` (Nube)
- Modelos cloud de Ollama (requieren autenticación por signin)

**Apple Silicon (M1/M2/M3/M4):**
- `llama3.2:latest` (Local)
- `mistral:7b` (Local)
- `qwen2.5:7b` (Local)
- `deepseek-r1:7b` (Local)
- `qwen3-vl:235b-cloud` (Nube)
- `gpt-oss:120b-cloud` (Nube)
- `qwen3-coder:480b-cloud` (Nube)
- `deepseek-v3.1:671b-cloud` (Nube)
- `gpt-oss:20b-cloud` (Nube)
- `qwen3-vl:235b-instruct-cloud` (Nube)
- `minimax-m2:cloud` (Nube)
- `kimi-k2:1t-cloud` (Nube)
- `kimi-k2-thinking:cloud` (Nube)
- `glm-4.6:cloud` (Nube)
- `mistral-large-3:675b-cloud` (Nube)
- `cogito-2.1:671b-cloud` (Nube)
- `cogito-2.1:671b-cloud` (Nube)
- `gemini-3-pro-preview:latest` (Nube)
- `ministral-3:3b-cloud` (Nube)
- `ministral-3:8b-cloud` (Nube)
- `ministral-3:14b-cloud` (Nube)
- Modelos cloud de Ollama (requieren autenticación por signin)

**Nota:** Cualquier modelo disponible en https://ollama.com/search es compatible con MSN-AI

---

## 🌍 Instalación por Plataforma

### 🐳 Docker Linux

```bash
git clone https://github.com/mac100185/MSN-AI.git
cd MSN-AI
cd linux
chmod +x start-msnai-docker.sh
./start-msnai-docker.sh --auto
```

**GPU NVIDIA (Opcional):**
```bash
sudo apt-get install -y nvidia-container-toolkit
sudo systemctl restart docker
# Luego ejecutar instalación normal
```

### 🐳 Docker Windows

```powershell
git clone https://github.com/mac100185/MSN-AI.git
cd MSN-AI
cd windows
Set-ExecutionPolicy -ExecutionPolicy RemoteSigned -Scope CurrentUser
Unblock-File -Path .\start-msnai-docker.ps1
.\start-msnai-docker.ps1 --auto
```

> 💡 Si has descargado el proyecto como **ZIP** en lugar de clonar el
> repositorio, Windows marca los `.ps1` como "de Internet" y la politica de
> ejecucion los bloquea. Desbloquea **todos** de una vez:
>
> ```powershell
> Get-ChildItem -Path . -Recurse -Filter *.ps1 | Unblock-File
> ```
>
> (Con `git clone` no hace falta: Git no marca los ficheros.)
>
> 💡 Si `Set-ExecutionPolicy` falla con un mensaje de **GPO de la empresa**
> ("MachinePolicy or GroupPolicy"), no puedes cambiar la politica: arranca
> el proyecto con el bypass, que solo vale para esa ejecucion:
>
> ```powershell
> powershell -ExecutionPolicy Bypass -File .\start-msnai-docker.ps1 --auto
> ```

### 🐳 Docker macOS

```bash
git clone https://github.com/mac100185/MSN-AI.git
cd MSN-AI
cd macos
chmod +x start-msnai-docker-mac.sh
./start-msnai-docker-mac.sh --auto
```

### 💻 Linux Local

```bash
# 1. Instalar dependencias
sudo apt update
sudo apt install -y python3 curl git                     # Ubuntu/Debian
# sudo dnf install -y python3 curl git                   # Fedora/RHEL

# 2. Instalar Ollama (si no está instalado)
curl -fsSL https://ollama.com/install.sh | sh

# 3. Clonar y configurar
git clone https://github.com/mac100185/MSN-AI.git
cd MSN-AI
cd linux
chmod +x *.sh

# 4. Detectar hardware y configurar modelos (opcional)
./ai_check_all.sh

# 5. Iniciar MSN-AI
./start-msnai.sh --auto

# 6. Crear lanzador en escritorio (opcional)
./create-desktop-shortcut.sh
```

### 💻 Windows Local

```powershell
# 1. Descargar e instalar Ollama desde https://ollama.com

# 2. Clonar repositorio
git clone https://github.com/mac100185/MSN-AI.git
cd MSN-AI
cd windows

# 3. Configurar PowerShell
Set-ExecutionPolicy -ExecutionPolicy RemoteSigned -Scope CurrentUser

# 4. Desbloquear scripts
Unblock-File -Path .\start-msnai.ps1
Unblock-File -Path .\ai_check_all.ps1
Unblock-File -Path .\create-desktop-shortcut.ps1

# 5. Detectar hardware (opcional)
.\ai_check_all.ps1

# 6. Iniciar MSN-AI
.\start-msnai.ps1 --auto

# 7. Crear acceso directo (opcional)
.\create-desktop-shortcut.ps1
```

### 💻 macOS Local

```bash
# 1. Descargar e instalar Ollama desde https://ollama.com

# 2. Clonar repositorio
git clone https://github.com/mac100185/MSN-AI.git
cd MSN-AI
cd macos

# 3. Dar permisos
chmod +x *.sh

# 4. Detectar hardware (opcional)
./ai_check_all_mac.sh

# 5. Iniciar MSN-AI
./start-msnai-mac.sh --auto

# 6. Crear aplicación en escritorio (opcional)
./create-desktop-shortcut-mac.sh
```

> ⚠️ **Comprueba tu arquitectura antes**: `uname -m`. Si devuelve `arm64`
> tienes Apple Silicon y Ollama usará la GPU. Si devuelve `x86_64`, tienes un
> Mac con chip Intel y **Ollama solo podrá usar la CPU** (5–20 veces más
> lento). Ver [Aceleración por GPU](#-aceleración-por-gpuapple-silicon-en-macos).
>
> 💡 No hace falta instalar Python: el proyecto incluye `tools/server.mjs`, un
> servidor web en Node.js sin dependencias. Si tienes Node.js (viene de serie
> en macOS), se usará automáticamente.

---

## 🧠 Comandos de Ollama para Gestionar Modelos

### 📥 Descargar / Crear modelos
```bash
ollama pull <nombre-del-modelo>        # Descarga un modelo
ollama create <nombre> -f <Modelfile>  # Crea modelo personalizado
```

### ▶️ Ejecutar modelos
```bash
ollama run <nombre-del-modelo>         # Ejecuta en modo interactivo
ollama run <nombre> "tu prompt aquí"   # Ejecuta con prompt
```

### 📋 Listar modelos
```bash
ollama list                            # Muestra modelos descargados
```

### 🗑️ Eliminar modelos
```bash
ollama rm <nombre-del-modelo>          # Elimina un modelo
```

### 🔄 Copiar modelos
```bash
ollama cp <origen> <destino>           # Copia modelo con nuevo nombre
```

### ℹ️ Información del modelo
```bash
ollama show <nombre-del-modelo>        # Información detallada
ollama show --modelfile <nombre>       # Muestra Modelfile
ollama show --parameters <nombre>      # Muestra parámetros
ollama show --license <nombre>         # Muestra licencia
ollama show --template <nombre>        # Muestra plantilla de prompt
```

### ⚙️ Gestión del servicio
```bash
ollama serve                           # Inicia servidor manualmente
```

### 🔑 Configuración de API Key (para modelos cloud)
```bash
ollama signin                          # Iniciar sesión en Ollama
ollama signout                         # Cerrar sesión
```

---

## 🖥️ Notas por Sistema Operativo

| Sistema       | Instalación típica                              | Acceso al CLI                     | Notas                                                                 |
|---------------|--------------------------------------------------|-----------------------------------|-----------------------------------------------------------------------|
| **Linux**     | `curl -fsSL https://ollama.com/install.sh \| sh` | Disponible en `$PATH`             | Requiere `systemd` o inicio manual del daemon (`ollama serve`).      |
| **macOS**     | Descargar desde [ollama.com](https://ollama.com) | Disponible en terminal            | Se ejecuta como app en segundo plano; CLI integrado automáticamente. **La GPU solo se usa en Apple Silicon** (ver [Aceleración por GPU](#-aceleración-por-gpuapple-silicon-en-macos)). |
| **Windows**   | Descargar desde [ollama.com](https://ollama.com) | Disponible en PowerShell o CMD    | Requiere Windows 10/11 (64-bit); servicio en segundo plano.         |

> 💡 **Importante**: En **Windows y macOS**, el comando `ollama` está disponible en la terminal una vez instalado y en ejecución.

> 💡 **Memoria y modelos en paralelo**: la app calcula cuántos modelos locales
> puede cargar a la vez leyendo la RAM **real** de la máquina donde corre
> Ollama. Los lanzadores publican esos datos en `host-info.json`; si no está
> disponible, la app degrada a la detección del navegador (que es aproximada).
> En Docker, el presupuesto es el límite de memoria del contenedor de Ollama
> (`OLLAMA_MEMORY_LIMIT`, 4G por defecto).

---

## 🎮 Guía de Uso

### 🎭 Cambiar Estado
1. Clic en selector de estado (parte superior de contactos)
2. Selecciona: Online 🟢 | Away 🟡 | Busy 🔴 | Invisible ⚪
3. **Bonus**: Activa "Notificar cambios a IA" en configuración

### 💬 Gestión de Chats

**Crear chat:**
- Clic en botón **"+"** en la lista de contactos
- Empieza a conversar inmediatamente

**Crear sala de expertos:**
1. Clic en botón **"🏢"** (Nueva Sala de Expertos) en la lista de contactos
2. Ingresa nombre personalizado para la sala
3. Selecciona 2 o más modelos de IA que participarán
4. **Revisa el panel de memoria**: te dice cuántos modelos caben a la vez, cuánto
   contexto le toca a cada participante, si un documento largo les llegara entero, y
   cuánta RAM mínima necesita la máquina. Si la sala no cabe, el botón **"Crear Sala"**
   queda desactivado y te explica por qué.
5. Ajusta el **system prompt** de la sala si el tema lo pide (arranca con el general).
   Se define **en este mismo modal**, junto a la lista de participantes, y se puede
   cambiar después: así conviven salas de temas distintos. El prompt **viaja con la
   sala** al exportarla, importarla o imprimirla.
6. Clic en "Crear Sala"
7. Escribe tu consulta - cada modelo responderá secuencialmente
8. Las respuestas aparecen etiquetadas: "IA (nombre-del-modelo)", en su sitio dentro
   de la sala, y **se escriben en vivo** (el texto aparece mientras llega)
9. Perfecto para comparar respuestas o consultar opiniones múltiples

**Características de salas de expertos:**
- Icono 🏢 diferenciador en la lista
- Sección agrupada "Salas de Expertos"
- **Debate por turnos**: en las salas solo cloud (por defecto) cada participante ve
  las respuestas de los anteriores, como una reunión. Con modelos locales el botón
  🗣️ de la sala lo activa o desactiva, y avisa de lo que cuesta en contexto
- **Streaming en vivo**: el texto de cada participante se ve mientras se escribe
- **Turno reservado**: cada participante ocupa su sitio en la sala aunque todavía
  no haya hablado, para que se vea quién está trabajando
- Retry automático en errores HTTP 429
- Manejo individual de errores por modelo
- Botón ⏹️ detiene todas las respuestas pendientes
- Botón ⏯️ **Continuar** para retomar la respuesta de un participante que se cortó
- Botón 🎚️ **Razonamiento por participante**: abre la lista y fija el nivel de
  razonamiento de cada modelo (solo las opciones que ese modelo admite)
- Exportación e importación incluyen el **system prompt** de la sala
- **Contexto repartido de forma justa**: con modelos locales la RAM es el límite, y el
  contexto no se reparte a partes iguales sino según lo que cada modelo necesita. Por eso
  la app te avisa de cuánto le toca a cada uno y no te deja crear una sala inviable
- **En las salas solo cloud no hay tope de contexto**: el límite lo pone el proveedor,
  no tu máquina

**Buscar:**
- Barra superior: busca por nombre en todos los chats
- Botón lupa 🔍: abre el buscador del chat actual (como el `Ctrl+F` del
  navegador). Resalta **solo en el texto** (sin romper los atributos del
  HTML), cuenta las coincidencias («3 de 12») y permite navegar entre ellas
  con `Enter`, `Shift+Enter` y `F3`. El resaltado se mantiene al cerrar el
  modal y se quita con el botón de limpiar.

**Ordenar:**
- Clic en botón de ordenar (lista de chats)
- Alterna ascendente/descendente por fecha

**Exportar:**
- Botón "Exportar": todos los chats a JSON
- Botón "Seleccionar": checkboxes para exportar algunos
- Menú chat (⋮) → "Exportar": chat individual
- Las **salas de expertos** se exportan **con su system prompt**, y también
  al imprimir o al exportar a texto plano

**Importar:**
- Botón "Importar" → Selecciona archivo JSON
- Resolución automática de conflictos
- Las salas importadas recuperan **su system prompt**

**Otras acciones:**
- **Limpiar**: borra mensajes, mantiene chat
- **Cerrar**: cierra vista (con confirmación)
- **Eliminar**: elimina permanentemente (con modal)
- **Imprimir**: versión imprimible con estilos

### 🤖 System Prompt para Salas de Expertos

Hay **dos** niveles de system prompt:

**1. El prompt general (configuración)** - La plantilla que se aplica a todas
las salas por defecto:

1. Clic en configuración ⚙️
2. Pestaña «Avanzado» → "System Prompt para Salas de Chat Grupales"
3. Verás un editor de texto con la plantilla predeterminada
4. **Variables dinámicas disponibles:**
   - `{{MODEL_NAME}}`: Se reemplaza automáticamente con el nombre de cada modelo
   - `{{PARTICIPANT_LIST}}`: Se reemplaza con la lista de todos los participantes

**2. El prompt de cada sala (propio)** - Cada sala puede tener el suyo:

1. Al crear la sala, el modal de participantes incluye un editor con el prompt
   inicial (arranca con el general)
2. Se puede cambiar después, desde el propio panel de la sala
3. El prompt **viaja con la sala**: se exporta, se importa y se imprime
4. Así conviven salas de tema 1, tema 2, tema 3… cada una con sus instrucciones

**Características del System Prompt:**
- ✅ **Traducción automática**: Al cambiar idioma, el prompt general se actualiza automáticamente
- ✅ **Personalizable**: Edita el contenido según tus necesidades
- ✅ **Botón Restaurar (🔄)**: Vuelve a la plantilla predeterminada del idioma actual
- ✅ **Instrucciones incluidas**:
  - Identificación obligatoria con formato `[NOMBRE_MODELO]:`
  - Conciencia de entorno multi-agente
  - Protocolo de respuesta colaborativa
  - Reglas de formato y límites
  - Ejemplos de uso

**Personalizar el prompt general:**
1. Edita el texto en el editor
2. Mantén las variables `{{MODEL_NAME}}` y `{{PARTICIPANT_LIST}}`
3. Guarda cambios con el botón "💾 Guardar"
4. Los cambios se aplican inmediatamente a nuevas salas

**Restaurar predeterminado:**
1. Clic en botón "🔄 Restaurar" junto al título
2. Se carga la plantilla predeterminada del idioma actual
3. Personalización anterior se reemplaza

**Nota**: El system prompt se envía automáticamente a cada modelo al inicio de la conversación en salas de expertos, mejorando significativamente la calidad y coordinación de las respuestas.

### 📝 Generador de Prompts Profesional

**Crear prompt estructurado:**
1. Clic en "Generador de Prompts" en barra de herramientas
2. Completa campos (mínimo: Rol, Contexto, Tareas)
3. Clic en "Generar Prompt"
4. Revisa prompt en modal
5. Opciones:
   - **Copiar**: al portapapeles
   - **Usar en Chat**: inserta en área de texto
   - **Guardar**: abre modal para guardar en biblioteca

**Editar prompt existente:**
1. Abre biblioteca de prompts guardados
2. Clic en "Editar" en el prompt deseado
3. Modifica campos necesarios
4. Clic en "Actualizar Prompt"

### 📚 Gestión de Prompts Guardados

**Guardar prompt:**
1. Después de generar, clic en "Guardar"
2. Completa metadatos:
   - Nombre del prompt
   - Descripción
   - Categoría
   - Tags (separados por comas)
3. Clic en "Guardar Prompt"

**Buscar y filtrar:**
- Campo de búsqueda: por nombre, descripción o tags
- Selector de categoría: filtra por categoría específica
- Visualización tipo Pinterest

**Acciones disponibles:**
- **Ver Detalles**: información completa
- **Editar**: modifica prompt guardado
- **Usar en Chat**: inserta directamente
- **Cargar en Formulario**: para edición
- **Eliminar**: borra individual
- **Eliminar Todos**: limpia biblioteca (con confirmación)

**Import/Export:**
- **Exportar Todos**: descarga biblioteca en JSON
- **Importar**: carga prompts desde JSON

### 📝 Edición de Texto

**Escribir mensaje:**
- Escribe en área de texto
- Presiona **Enter** o clic "Enviar"
- Sonidos automáticos: envío 📤 y recepción 📥

**Ajustar tamaño de fuente:**
- Botones **A-** y **A+**
- Rango: 10px a 32px (pasos de 2px)

**Emoticones:**
- Clic en botón 😊
- Selecciona categoría (Naturales/Amor)
- 30 emojis disponibles

**Formato de texto:**
- Negrita (**B**), Cursiva (*I*), Subrayado (U)
- Selecciona texto y aplica formato

**Zumbido/Nudge:**
- Clic en botón 📳
- Envía "sacudida" como MSN original
- Animación y sonido incluidos

**Dictado por voz:**
1. Clic en botón 🎤 para iniciar grabación
2. Permite permisos de micrófono (primera vez)
3. Botón se vuelve rojo pulsante durante grabación
4. Notificación: "🎤 Grabando... Hable ahora"
5. Habla naturalmente - transcribe en tiempo real
6. Clic nuevamente en 🎤 para detener
7. Texto aparece automáticamente en el área de mensaje

**Características del dictado:**
- Reconocimiento continuo sin pausas
- Feedback visual (botón rojo) y auditivo (sonidos)
- Soporte para español e inglés según configuración
- Detección automática de conexión a internet
- Mensajes claros si no hay internet disponible
- Manejo robusto de errores con notificaciones específicas
- Traducciones en los 22 idiomas del sistema

**Nota importante:** El dictado por voz requiere conexión a internet, ya que utiliza la Web Speech API de Google Chrome/Edge

**Subir archivo:**
- **TXT**: botón 📄, selecciona .txt
- **PDF**: botón PDF, selecciona .pdf (máx. 10MB)
- Contenido procesado y guardado en IndexedDB
- Descarga posterior disponible

### 🌍 Cambiar Idioma
1. Clic en configuración ⚙️
2. Selector de idioma
3. Selecciona entre 22 idiomas
4. Interfaz se traduce instantáneamente (100% de cobertura)
5. **Todas las notificaciones** se muestran en el idioma seleccionado
6. **Mensajes dinámicos** con interpolación de variables traducidos
7. Preferencia se guarda automáticamente

**Mejoras en v3.0.3:**
- ✅ Eliminado todo texto hardcodeado en notificaciones
- ✅ 593 claves de traducción por idioma
- ✅ Mensajes de estado, archivos y salas de expertos completamente traducidos
- ✅ Interpolación inteligente: tamaños, cantidades, páginas y nombres en cada idioma

---

## ⚙️ Configuración

Accede desde el botón **⚙️** de la interfaz. Los ajustes se reparten en tres
pestañas:

### Pestaña «General»
- 🔊 **Sonidos** - Activar/desactivar efectos MSN
- 📢 **Notificar cambios de estado** - La IA recibe la notificación
- 🌍 **Idioma** - 22 idiomas disponibles
- 🤖 **Modelo de IA** - Selector dinámico de los modelos que expone Ollama

### Pestaña «Conexión»
- 🌐 **Servidor Ollama** - URL (autodetección o manual). Apunta a la máquina
  donde corre Ollama si el servidor está en otro equipo.
- 🔑 **API Key** - Para los modelos `:cloud` de Ollama
- ⏱️ **Intervalo mínimo entre peticiones** - El limitador de la app
  (por defecto 3000 ms). Evita los `429 Too Many Requests`.
- 🔌 **Probar conexión** - Verifica Ollama y sus modelos

### Pestaña «Avanzado»
- 🔢 **Tokens máximos** - Tope de tokens por respuesta (por defecto 4000)
- 📐 **Tamaño del contexto (`num_ctx`)** - `0` = automático: se usa el
  contexto real que declara el modelo, acotado entre 8192 y 32768. Fijar un
  valor bajo truncaba las respuestas de las salas (el prompt del sistema más
  los tokens de respuesta ya superaban el límite).
- 🧠 **Razonamiento del modelo** - Interruptor de encendido y apagado, que
  funciona con **cualquier** modelo.
- 🎚️ **Nivel de razonamiento** - `Bajo` / `Medio` / `Alto` / `Máximo`. Solo se
  ofrecen y solo se mandan donde el modelo los admite: la app lo lee de
  `/api/show`. Con un modelo que solo acepta encender y apagar, el selector
  aparece **deshabilitado** y explica por qué.
- 🧵 **Modelos locales en paralelo** - `Automático` (la app decide con la
  medición), `Siempre` o `Nunca`. En CPU, servirlos en paralelo los hace 10
  veces más lentos.
- ⏱️ **Timeout de la API** - Tiempo máximo de espera (por defecto 180 s)
- 🔁 **Enviar el razonamiento en el historial** - Desactivado por defecto:
  Ollama no tiene canal de entrada de reasoning, así que reenviarlo solo
  gasta contexto.
- 🔧 **Permitir que los modelos usen herramientas** - Desactivado por defecto.
  Cuando está encendido, se le declaran al modelo las herramientas que
  admite (el servidor lo publica en `/api/show`): la hora, una cuenta, el
  contenido de un adjunto… La app las ejecuta y le devuelve el resultado.
- 🧰 **Herramientas propias (JSON)** - Herramientas adicionales: una que
  devuelve un texto fijo (`"kind": "texto"`) o una que llama a una URL
  (`"kind": "http"`, con `GET` o `POST`).
- 📊 **Mostrar estadísticas** - Tokens, tiempo y velocidad al final de cada
  respuesta
- 🧮 **RAM del servidor de Ollama** - `0` = detección automática (la publica
  el lanzador en `host-info.json`). Fíjalo a mano si Ollama está en otro equipo
- 🎲 **Semilla (`seed`)** - Reproducibilidad de la respuesta
- 📉 **`min_p`** - Umbral de probabilidad mínima
- ⏹️ **Secuencias de parada** - Separadas por comas
- 🧾 **Formato de respuesta** - Texto o JSON
- 🤖 **System Prompt para Salas Grupales** - Editor de instrucciones
  contextuales con variables dinámicas `{{MODEL_NAME}}` y `{{PARTICIPANT_LIST}}`,
  botón de restauración, y traducción automática

> 💡 **El razonamiento se puede afinar por chat y por sala.** El ajuste de
> arriba es el valor general; en un **chat individual** hay un selector junto
> a los botones de emoji y en una **sala de expertos** hay un botón que abre
> la lista de participantes para fijar el nivel de cada uno. En ambos casos
> solo aparecen las opciones que ese modelo admite.

**Persistencia:** Todas las configuraciones se guardan automáticamente en
`localStorage`.

---

## 🧪 Pruebas

El proyecto incluye una batería de pruebas propia (sin dependencias de npm):
**107 grupos** de comprobaciones automáticas que cubren el limitador de
peticiones, las salas de expertos, el control del razonamiento, la migración
de los idiomas, la exportación y la impresión, el render en vivo, la
persistencia, la seguridad y **el recorrido completo de la app**.

Entre ellos hay una **batería QA** que comprueba la app entera:

| Grupo | Qué comprueba |
|---|---|
| **Las cifras del README** | Que lo que dice el README coincide con el código (líneas, traducciones, scripts, assets, grupos de pruebas) y que **todas las rutas de despliegue que documenta existen**. Si el código crece, el grupo falla y obliga a actualizar el README |
| **El inventario de controles** | Que **ningún botón esté muerto**, que todos se identifiquen y que cada clave de traducción exista en los **22 idiomas** con sus marcadores |
| **El mapa de cobertura** | Que **cada control de la app tenga una prueba** que lo cubra (`tests/qa/cobertura.json`). El mapa no puede mentir: la prueba nombrada tiene que mencionar ese control |
| **La configuración** | Que cada campo guarde lo que se escribe, que los valores fuera de rango se acoten y que los ajustes sobrevivan a una recarga |
| **El control del razonamiento** | Que el interruptor funcione con cualquier modelo y que los **niveles solo se ofrezcan donde el modelo los admite** |
| **El generador de prompts** | Los 11 campos, el guardado con sus metadatos, la edición, el borrado, la búsqueda y la importación/exportación |
| **El chat individual** | Crear, buscar, ordenar, exportar, importar, la fuente, el zumbido y el dictado |
| **La sala de expertos** | Que no se cree con menos de 2 modelos, que guarde **su system prompt**, el debate por turnos y el contexto según dónde corran los modelos |
| **Los modales** | Que todos se cierren y que confirmar/cancelar hagan lo que dicen |
| **La continuación** | Que al continuar una respuesta **no se repinte el chat entero** (eso bloqueaba el hilo principal hasta 738 ms y dejaba las barras de desplazamiento sin responder), que el scroll del bloque de código **no se pierda** aunque haya crecido, y que el historial **no mezcle** la pregunta nueva con la instrucción de "continúa tu respuesta anterior" |
| **El código incompleto** | Que se detecte un bloque de código al que le falta una llave (el modelo lo entrega así y el usuario lo descarga sin saber por qué no funciona) y que aparezca el botón de **Continuar** con el motivo |
| **La coherencia de las conversaciones** | Sobre las conversaciones reales de la QA: que ninguna entrega una valla de código sin cerrar, que no haya repeticiones degeneradas, que **el código descargado sea idéntico al que entregó el modelo** y que en la sala los participantes se alternen |
| **El recorrido en navegador** (E2E) | Pulsa **todos** los botones y comprueba que la consola queda limpia, que la app sigue viva y que los modales se cierran |

```bash
# Suite automática (rápida, sin dependencias externas)
bash tests/run.sh

# Además, contra el servidor Ollama real
bash tests/run.sh --live

# Además, pruebas end-to-end en navegador (arranca su propio servidor)
bash tests/run.sh --e2e
```

Por defecto se ejecutan **106 grupos**: el último (el `107/107`) es la prueba
contra el servidor Ollama real, que solo corre con `--live`. Las E2E de
navegador son **74** (más 17 lentas con `--e2e-all`) y van aparte: no forman
parte de los grupos.

> ⏱️ **Cuanto tardan.** La tanda de E2E tarda entre 10 y 20 minutos (son 74
> pruebas de navegador, cada una abre su propio Chrome). Las **lentas**
> (`--e2e-all`) esperan a modelos de verdad y pueden tardar mas de una hora
> entre todas: no hace falta lanzarlas para cada cambio. Para saber cuanto
> tarda cada una sin adivinar: `sh tests/e2e/medir_tiempos.sh`.

Detalle de qué cubre cada grupo y cómo añadir pruebas: **[tests/README.md](tests/README.md)**.

> ⚠️ **Las E2E no arrancan el servidor de pruebas por su cuenta.** El runner
> (`tests/run.sh --e2e`) lo levanta; si lanzas una E2E suelta tienes que
> arrancar antes `tests/e2e/servidor.mjs` o la prueba falla con un error de
> tiempo de espera. Está explicado en [tests/README.md](tests/README.md).

> 🗺️ **Cada control de la app tiene una prueba.** El mapa de cobertura
> (`tests/qa/cobertura.json`) dice qué prueba cubre cada botón, campo o
> opción, y la batería lo comprueba: si añades un control a la app sin
> probarlo, la suite falla. Está explicado en
> [tests/README.md](tests/README.md#el-mapa-de-cobertura-de-la-app-qa).

> Varios de los bugs corregidos eran **silenciosos** (no daban error, solo un
> comportamiento incorrecto: el razonamiento que no aparecía, el tiempo de
> espera que se consumía en la cola, la clave de almacenamiento que no
> coincidía). La batería de pruebas es lo que los hace visibles.

---

## 🏗️ Arquitectura del Proyecto

```
MSN-AI/
├── 📄 msn-ai.html              # HTML (1.332 líneas) - Estructura
├── 📄 msn-ai.js                # JavaScript (44.005 líneas) - Lógica
├── 📄 herramientas.js          # El REGISTRO de herramientas (catálogo progresivo, permisos)
├── 📄 herramientas-p1.js       # Las herramientas de Prioridad 1 (preguntar, memoria, notas…)
├── 📄 herramientas-p2.js       # Las herramientas de Prioridad 2 (ficheros, web, MCP, código)
├── 📄 styles.css               # CSS (2.806 líneas) - Estilos
├── 📄 VERSION                  # Versión (fuente única de verdad para los lanzadores)
├── 📄 host_info.sh             # Detección de RAM/CPU del host donde corre Ollama
├── 📄 start.sh                 # Wrapper universal (Linux/macOS)
├── 📄 start.ps1                # Wrapper universal (Windows)
├── 📄 start-docker.sh          # Lanzador Docker (Linux/macOS)
├── 📄 start-docker.ps1         # Lanzador Docker (Windows)
├── 📄 README.md                # Este archivo
├── 📄 AGENTS.md                # Reglas permanentes para los agentes (y para quien trabaje aquí)
├── 📄 CHANGELOG.md             # Historial de cambios
├── 📄 LICENSE                  # Licencia GPL-3.0
├── 📄 .gitignore               # Archivos ignorados por Git
├── 📄 .dockerignore            # Archivos ignorados por Docker
├── 📄 pyproject.toml            # Configuración de ruff (Python)
├── 📄 jsconfig.json             # Configuración del editor (JavaScript)
├── 📄 pyrightconfig.json        # Configuración de Pyright (Python)
│
├── 📁 vendor/                  # Librerías del proyecto (para funcionar SIN internet)
│   ├── marked/                 # Renderizador de markdown
│   ├── dompurify/              # Saneador de HTML (imprescindible)
│   ├── highlightjs/            # Resaltador de código (+ 192 lenguajes)
│   ├── tree-sitter/            # Parser de sintaxis (gramáticas de 34 lenguajes)
│   │   └── queries/            # Consultas de resaltado (las de Neovim)
│   ├── shiki/                  # Resaltador de TextMate (+ 185 lenguajes)
│   ├── pdfjs/                  # Lector de PDF
│   ├── tesseract/              # OCR (núcleo + datos de idioma)
│   ├── manifiesto.json         # Qué hay en cada sitio (con sus hashes)
│   └── README.md               # Qué es esto y cómo se actualiza
│
├── 📁 tools/                   # Utilidades sin dependencias
│   ├── server.mjs              # Servidor web en Node.js (sin npm) + API de chats
│   ├── server.py               # Servidor web en Python (el que usa Docker) + API
│   ├── chats-api.mjs           # API de chats en disco (usada por los dos)
│   ├── informe_entorno.sh      # Informe del hardware y del SO (macOS/Linux)
│   ├── informe_entorno.ps1     # El mismo informe para Windows
│   └── update_*.py             # Utilidades de traducción (i18n)
│
├── 📁 types/                   # Tipos globales para el editor
│   └── globals.d.ts
│
├── 📁 tests/                   # Batería de pruebas propia (sin npm)
│   ├── run.sh                  # Runner: 105 grupos + E2E
│   ├── unit/                   # 55 pruebas unitarias
│   ├── e2e/                    # 71 pruebas en navegador real
│   ├── tools/                  # Auditores y medidores
│   ├── live/                   # Pruebas contra el Ollama real
│   └── README.md               # Qué cubre cada grupo y cómo añadir pruebas
│
├── 📁 lang/                    # Sistema multiidioma (22 idiomas)
│   ├── index.json              # Índice de idiomas disponibles
│   ├── es.json, en.json, de.json, fr.json
│   ├── ar.json, zh.json, hi.json, bn.json
│   ├── pt.json, ru.json, ja.json, ko.json
│   ├── id.json, tr.json, ur.json, vi.json
│   ├── ta.json, te.json, mr.json, pa.json
│   └── qu.json, ay.json
│
├── 📁 assets/                  # Recursos multimedia (108 archivos)
│   ├── sounds/                 # 5 archivos WAV originales
│   ├── background/             # Fondos de ventanas
│   ├── chat-window/            # Elementos de chat
│   ├── contacts-window/        # Elementos de contactos
│   ├── general/                # Logo y recursos generales
│   ├── scrollbar/              # Elementos de scrollbar
│   ├── status/                 # Iconos de estado
│   └── screenshots/            # Capturas de pantalla
│
├── 📁 docker/                  # Configuración Docker
│   ├── Dockerfile              # Imagen de MSN-AI
│   ├── docker-compose.yml      # Orquestación de servicios
│   ├── docker-entrypoint.sh    # Script de entrada
│   ├── healthcheck.sh          # Verificación de salud
│   └── scripts/                # Scripts de configuración
│       ├── ai-setup-docker.sh  # Setup automático de IA
│       └── setup-ollama-env.sh # Configuración de Ollama
│
├── 📁 linux/                   # Scripts para Linux (18 archivos)
│   ├── start-msnai.sh          # Iniciar local
│   ├── start-msnai-docker.sh   # Iniciar Docker
│   ├── docker-start.sh         # Iniciar contenedores
│   ├── docker-stop.sh          # Detener contenedores
│   ├── docker-status.sh        # Estado de contenedores
│   ├── docker-logs.sh          # Ver logs
│   ├── docker-cleanup.sh       # Limpieza completa
│   ├── docker-check-config.sh  # Verificar configuración
│   ├── docker-check-signin.sh  # Verificar signin cloud
│   ├── docker-diagnostics.sh   # Diagnóstico completo
│   ├── docker-start-debug.sh   # Arranque con depuración
│   ├── docker-test-ai.sh       # Probar IA
│   ├── docker-install-cloud-models.sh # Instalar modelos cloud
│   ├── ai_check_all.sh         # Detectar hardware
│   ├── configure-api-key.sh    # Configurar API Key
│   ├── create-desktop-shortcut.sh # Crear lanzador
│   └── test-msnai.sh           # Tests de componentes
│
├── 📁 macos/                   # Scripts para macOS (9 archivos)
│   ├── start-msnai-mac.sh      # Iniciar local
│   ├── start-msnai-docker-mac.sh # Iniciar Docker
│   ├── docker-diagnostics-mac.sh # Diagnóstico
│   ├── docker-check-signin-mac.sh # Verificar signin
│   ├── docker-install-cloud-models-mac.sh # Modelos cloud
│   ├── ai_check_all_mac.sh     # Detectar hardware
│   ├── configure-api-key.sh    # Configurar API Key
│   ├── create-desktop-shortcut-mac.sh # Crear app
│   └── docker-start-debug-mac.sh # Debug Docker
│
└── 📁 windows/                 # Scripts para Windows (9 archivos)
    ├── start-msnai.ps1         # Iniciar local
    ├── start-msnai-docker.ps1  # Iniciar Docker
    ├── docker-start-debug.ps1  # Debug Docker
    ├── docker-diagnostics.ps1  # Diagnóstico
    ├── docker-install-cloud-models.ps1 # Modelos cloud
    ├── ai_check_all.ps1        # Detectar hardware
    ├── configure-api-key.ps1   # Configurar API Key
    ├── create-desktop-shortcut.ps1 # Crear acceso directo
    └── host_info.ps1           # Detección de RAM/CPU del host
```

### 📊 Tecnologías Utilizadas

**Frontend:**
- HTML5, CSS3, JavaScript (ES6+)
- marked.js v12.0.2 - Conversión de Markdown
- DOMPurify v3.0.5 - Sanitización HTML
- Highlight.js v11.10.0 - Resaltado de sintaxis (tercer recurso)
- tree-sitter 0.25.10 - Resaltado exacto y parser de sintaxis (como Zed)
- Shiki v1.29.2 - Resaltado de TextMate (+ 185 lenguajes, como VS Code)
- PDF.js v3.11.174 - Procesamiento de PDFs
- Tesseract.js v5.0.4 - OCR para PDFs escaneados

**Backend/IA:**
- Ollama - Servidor de IA local
- Modelos compatibles: Mistral, Llama, Phi3, Qwen, Gemma, etc.
- API REST para comunicación con IA

**Servidor web local:**
- Node.js 18+ (`tools/server.mjs`) - Servidor preferido: sin dependencias,
  sirve la app y expone la API de chats en disco
- Python 3 (`tools/server.py`) - Servidor alternativo: es el que usa la imagen
  de Docker
- `python -m http.server` - Último recurso, si no hay ni Node ni Python

**Almacenamiento:**
- localStorage - Configuración, chats y prompts (con copia en disco)
- IndexedDB - Archivos adjuntos (TXT, PDF, imágenes)
- Disco (`~/.msn-ai/chats.json`) - Copia de los chats, escrita por el
  servidor local, para que no se pierdan al limpiar la caché del navegador

**Despliegue:**
- Docker - Containerización
- Docker Compose v2 - Orquestación

---

## 📊 Estadísticas del Proyecto

### Código Fuente
- **48.143 líneas totales** de código frontend
  - HTML: 1.332 líneas
  - JavaScript: 44.005 líneas
  - CSS: 2.806 líneas

### Scripts
- **45 scripts** de automatización total
  - 38 scripts Shell (.sh) para Linux/macOS
  - 12 scripts PowerShell (.ps1) para Windows
  - Scripts de instalación, actualización, limpieza y gestión

### Internacionalización
- **22 idiomas** completamente traducidos (100 % cobertura)
- **23 archivos JSON** (22 idiomas + el índice de idiomas disponibles)
- **593 claves** de traducción por idioma, agrupadas en **30 grupos**
- **Sistema de notificaciones** completamente traducido sin texto hardcodeado
- **Interpolación de variables** en 22 idiomas ({size}, {count}, {pages}, {filename}, {status})

### Recursos Multimedia
- **108 archivos** en carpeta assets/
  - 5 sonidos WAV originales de MSN
  - 103 imágenes (iconos, fondos, capturas)

### Funcionalidades
- **200+ métodos** en la clase `MSNAI` (`msn-ai.js`), más los módulos sueltos
- **26 parámetros** de configuración, 9 de ellos avanzados de Ollama (num_ctx,
  seed, min_p, stop sequences, responseFormat, temperature, top_k, top_p y el
  máximo de tokens)
- **11 campos** en generador de prompts profesional
- **4 estados** de presencia (Online, Away, Busy, Invisible)
- **30 emoticones** integrados en 2 categorías (Naturales y Amor)
- **Salas de expertos** con múltiples modelos de IA, que responden por turnos
- **Dictado por voz** continuo con Web Speech API de Chrome/Edge
- **Sistema de detención** para respuestas individuales y grupales
- **Rate Limiter inteligente** (clase OllamaRateLimiter) con:
  - Cola de prioridades (high, normal, low)
  - **Carriles por destino**: cada proveedor cloud y el pool local son carriles independientes
  - **Concurrencia real**: modelos cloud en paralelo (hasta 3), modelos locales secuenciales (RAM compartida)
  - **Intervalo mínimo por carril**: consultar a un proveedor no bloquea a los demás
  - Reintentos automáticos con backoff exponencial ante errores transitorios (429/5xx/red)
  - Cancelación de peticiones en cola al abortar un chat (sin peticiones fantasma)
  - Prevención de sobrecarga (429 Too Many Requests)
- **OCR para PDFs** escaneados con Tesseract.js
- **Procesamiento de imágenes** multimodal con análisis visual por IA
- **IndexedDB** para almacenamiento persistente de archivos binarios
- **Markdown renderer** con syntax highlighting (Highlight.js)
- **Sistema de chunks** para archivos grandes (>100KB)
- **Sanitización HTML** con DOMPurify para seguridad
- **System Prompt dinámico** con variables {{MODEL_NAME}} y {{PARTICIPANT_LIST}}

### Pruebas
- **107 grupos** de comprobaciones automáticas (**106 grupos** por defecto; el último es
  contra el Ollama real) y **74 E2E** de navegador (más 17 lentas con
  `--e2e-all`)
- Auditorías propias: seguridad (OWASP), ámbito, despliegues, higiene de la
  suite, exports y numeración del runner

### Compatibilidad
- **3 sistemas operativos**: Linux, Windows, macOS
- **4 navegadores**: Chrome, Firefox, Safari, Edge
- **2 ediciones**: Docker y Local
- **∞ modelos de IA**: Todos los de Ollama

---

## 🤝 Contribuir

¡Las contribuciones son bienvenidas! Aquí está cómo puedes ayudar:

> 📋 **Antes de tocar nada, lee [`AGENTS.md`](AGENTS.md).** Contiene las
> reglas permanentes de este repositorio: cómo se hacen los commits, cómo se
> escriben las pruebas (y por qué **no** se pueden contar llaves a mano), los
> tres escenarios de ejecución de la app (local, nube y mixto) y el ciclo de
> trabajo de una ronda de QA. Están ahí porque no son evidentes y costaría
> volver a descubrirlas.

### 🔧 Desarrollo

1. **Fork** el repositorio
2. **Crea** una rama para tu feature:
   ```bash
   git checkout -b feature/nueva-funcionalidad
   ```
3. **Desarrolla** siguiendo las convenciones del proyecto
4. **Commit** tus cambios:
   ```bash
   git commit -m 'feat: Añade nueva funcionalidad'
   ```
5. **Push** a tu rama:
   ```bash
   git push origin feature/nueva-funcionalidad
   ```
6. **Abre** un Pull Request con descripción detallada

### 📝 Convenciones de Commits

- ✨ `feat:` Nueva funcionalidad
- 🐛 `fix:` Corrección de bug
- 📚 `docs:` Cambios en documentación
- 🎨 `style:` Cambios de formato/estilo
- ♻️ `refactor:` Refactorización de código
- ⚡ `perf:` Mejoras de rendimiento
- ✅ `test:` Añadir o modificar tests
- 🔧 `chore:` Tareas de mantenimiento

### 🏷️ Versionado

La versión vive en el fichero **`VERSION`** de la raíz del repositorio y es la
**fuente única de verdad**: todos los lanzadores (Linux, macOS, Windows, Docker)
la leen de ahí, así que nunca pueden desincronizarse entre sí.

Al publicar una versión nueva:

```bash
echo "3.1.7" > VERSION
```

y se actualiza la cabecera correspondiente del `CHANGELOG.md`.

### 🔍 Calidad del código

El proyecto usa tres analizadores, todos con configuración en el repositorio
para que el resultado no dependa del editor:

```bash
# JavaScript: sintaxis y pruebas
node --check msn-ai.js
bash tests/run.sh

# Shell (lanzadores y scripts de despliegue)
shellcheck -S warning $(find . -name "*.sh" -not -path "./tmp_msn/*")

# Python (scripts de mantenimiento en tests/tools/)
ruff check tests/tools/
ruff format --check tests/tools/
```

> 💡 La configuración de **ruff** está en `pyproject.toml`. Sin ella, cada
> editor aplicaba un conjunto de reglas distinto y aparecían avisos (como
> "Import block is un-sorted") que en un editor sí y en otro no.

### 🐛 Reportar Bugs

**GitHub Issues**: https://github.com/mac100185/MSN-AI/issues

Incluye en tu reporte:
- Sistema operativo y versión
- Navegador y versión
- Pasos para reproducir el bug
- Comportamiento esperado vs actual
- Logs/capturas de pantalla si es posible

### 💡 Sugerir Features

**GitHub Discussions**: https://github.com/mac100185/MSN-AI/discussions

Al sugerir una feature:
- Describe el problema que resuelve
- Explica tu solución propuesta
- Incluye mockups/ejemplos si es posible
- Menciona casos de uso reales

---

## 🔐 Seguridad

La app se sirve en `http://localhost:PUERTO` (en Docker, también en la red
local). Como el navegador no protege las peticiones entre sitios, el
servidor tiene que hacerlo. Estas son las medidas que hay:

| Riesgo | Medida |
|---|---|
| **CSRF** (un sitio cualquiera borra o lee los chats del usuario) | La API de los chats solo acepta peticiones del propio origen: se comparan `Sec-Fetch-Site` (que no se puede falsear desde JavaScript), `Origin` y el `Host` de la petición. En un servidor local se exige además que el `Host` sea de esta máquina (evita el "DNS rebinding"). |
| **Fuga de datos del proyecto** (chats exportados, registros, repositorios clonados, código fuente) | El servidor **solo** sirve lo que la app necesita: la página, su código, sus estilos, las imágenes y los ficheros de idioma. Todo lo demás da 404. |
| **Ficheros ocultos** (`.git/config`, `.env`) | Se deniega cualquier ruta con un segmento oculto, en `GET` y en `HEAD`. |
| **Listado de directorios** | No se genera ningún índice de ficheros. |
| **Path traversal** (`/../../etc/passwd`) | Se normaliza la ruta y se comprueba que no salga del directorio servido. |
| **XSS** (el modelo o un chat importado ejecuta JavaScript) | El Markdown se limpia con DOMPurify, el código se inserta con `textContent`, y los datos que vienen de un fichero importado (título de la sala, nombre del modelo, atributos de los adjuntos, id de un prompt) se escapan. |
| **Clickjacking** | `X-Frame-Options: SAMEORIGIN` y `X-Content-Type-Options: nosniff` en todas las respuestas. |
| **Claves de API** | Se guardan en el navegador (`localStorage`), nunca en el código ni en la URL. |

Todo esto se comprueba automáticamente:

```bash
node tests/tools/auditar_seguridad.mjs
```

La auditoría sigue la **OWASP Web Security Testing Guide** (A01 a A10) sobre
los **dos** servidores (el de Node, que usan macOS, Linux y Windows, y el de
Python, que usa Docker) y sobre la app. Está en la suite numerada (grupo 77
de 107).

---

## 📞 Contacto y Soporte

**Desarrollador**: Alan Mac-Arthur García Díaz
**Email**: alan.mac.arthur.garcia.diaz@gmail.com
**Repositorio**: https://github.com/mac100185/MSN-AI

### 🆘 Obtener Ayuda

- **Issues**: Para bugs y problemas técnicos
- **Discussions**: Para preguntas y sugerencias
- **Email**: Para soporte directo o consultas privadas

### 🌟 Agradecimientos

Si MSN-AI te resulta útil, considera:
- ⭐ Dar una estrella al repositorio
- 🐛 Reportar bugs que encuentres
- 💡 Sugerir mejoras
- 🔀 Contribuir con código
- 📢 Compartir el proyecto

---

## ⚖️ Licencia

Este proyecto está licenciado bajo **GNU General Public License v3.0**.

### 🔑 GPL-3.0 en Resumen:

- ✅ **Libertad de usar** para cualquier propósito
- ✅ **Libertad de estudiar** (código fuente disponible)
- ✅ **Libertad de modificar** y adaptar
- ✅ **Libertad de distribuir** copias
- ⚖️ **Copyleft**: Las modificaciones deben ser GPL-3.0

Ver [LICENSE](LICENSE) para el texto completo de la licencia.

### 🤝 Créditos y Reconocimientos

- **[androidWG/WLMOnline](https://github.com/androidWG/WLMOnline)** - Proyecto base para la interfaz
- **Microsoft Corporation** - Windows Live Messenger original (Fair Use educativo)
- **[Ollama](https://ollama.ai)** - IA local accesible y fácil de usar
- **Proyecto Escargot** - Preservación del espíritu de MSN
- **Comunidad Open Source** - Por las librerías utilizadas

### 📜 Derechos de Terceros

- **Assets de Microsoft**: Uso bajo Fair Use para preservación histórica y fines educativos (Propiedad y licenciado por Microsoft)
- **Sonidos originales**: Utilizados con fines educativos y nostálgicos Propiedad y licenciado por Microsoft.
- **Marcas registradas**: Son propiedad de sus respectivos dueños, este proyecto no tiene derechos sobre ellas.

---

**MSN-AI v3.1.7** - *Donde la nostalgia se encuentra con la inteligencia artificial moderna*

**Desarrollado con ❤️ por Alan Mac-Arthur García Díaz**

**Licenciado bajo GPL-3.0 | 2024-2026**

---

⭐ **¿Te gusta el proyecto? ¡Deja una estrella en GitHub!**

[![GitHub stars](https://img.shields.io/github/stars/mac100185/MSN-AI?style=social)](https://github.com/mac100185/MSN-AI)
[![License: GPL v3](https://img.shields.io/badge/License-GPLv3-blue.svg)](https://www.gnu.org/licenses/gpl-3.0)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](https://github.com/mac100185/MSN-AI/pulls)

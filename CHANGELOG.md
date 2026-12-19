# Changelog - MSN-AI

Todos los cambios notables de este proyecto serán documentados en este archivo.

El formato está basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.0.0/),
y este proyecto se adhiere al [Versionado Semántico](https://semver.org/lang/es/).

**Repositorio oficial**: https://github.com/mac100185/MSN-AI

---

## [3.1.7] - 2026-12-18

Ronda E89: **el mensaje del usuario no llegaba a los participantes de la sala
de expertos** y **los LLM trabajaban sobre el codigo de la propia app**.

Lo que se arregla, en una linea cada cosa:

- Los participantes de la sala **reciben la pregunta del usuario** (les
  llegaba vacia: contestaban «Parece que no has escrito ninguna instruccion
  en tu ultimo mensaje»).
- La **carpeta de trabajo** de los LLM es `workspace/` (dentro del
  proyecto), no el proyecto entero: no pueden tocar el codigo de la app.
- El **numero de herramientas** que se declara en el prompt es el real, para
  que los participantes no discutan si hay 30 o 33.
- La busqueda de ficheros dice **que la raiz ES la carpeta de trabajo**, para
  que el modelo no busque una subcarpeta que no existe.

### 🐛 La sala de expertos perdia el mensaje del usuario (E89)

**Sintoma** (el de la QA): «no todos los llm reciben las instrucciones del
usuario, es como si se perdieran los mensajes del usuario y solo algunos
llm (participantes) lo recibieran».

En el chat exportado se ve como el gemma4 contestaba:

> Parece que no has escrito ninguna instruccion en tu ultimo mensaje. Quedo a
> la espera de que me indiques que accion prefieres realizar...

y en otra ronda, el **saludo de inicio** (es decir, no vio ninguna
pregunta):

> Hola. Estoy listo para participar en la discusion. Por favor, plantea el
> tema o la pregunta para que podamos empezar a analizarlo y encontrar la
> mejor respuesta posible.

**Causa**: eran **dos** bugs encadenados, y solo se ven en el HAR (no en la
consola):

1. **El «num_ctx» de fabrica (4096) acoraba el contexto de la nube**. El
   dialogo de Ajustes muestra 4096 como valor por defecto (es lo que el
   usuario ve al abrirlo) y lo guarda al pulsar «Guardar» — que es
   exactamente lo que hizo la QA al habilitar las herramientas. En una sala
   **en la nube** ese valor sustituia al contexto que da el proveedor (131
   072 tokens), asi que el presupuesto de la sala se quedaba en **2 867
   tokens**: el prompt (con el listado de herramientas) lo pasaba de sobra.

2. **Al recortar, lo primero que se sacrificaba era el mensaje del
   usuario**. El recorte hacia el mensaje del usuario *antes* que el
   historial, y como el exceso era mayor que su longitud, lo recortaba a
   **CERO caracteres**: el participante recibia un turno de usuario **vacio**.
   El historial viejo (que el modelo ya tiene y no necesita) se conservaba
   mientras se tiraba justo lo que el modelo necesitaba para responder.

**Arreglo**:

- En la nube manda el **contexto del proveedor** (E54/E55: «la restriccion de
  contexto existe en funcion de los modelos LOCALES; en la nube no hay cache
  KV que pagar y el limite es del proveedor»). El valor manual de «num_ctx»
  sigue mandando cuando el usuario lo pone a mano (E1/E55: «si el usuario
  fija el contexto a mano, manda, tambien en la nube»).
- El **4096 de fabrica** ya no se cuela: el dialogo de Ajustes mostraba 4096
  como si fuera el valor real y lo guardaba al pulsar «Guardar» (que es lo que
  hizo la QA al habilitar las herramientas). La app **ya tenia** una
  migracion que pasaba el 4096 guardado a automatico, pero al guardar los
  ajustes el 4096 volvia a escribirse y la migracion ya no podia
  arreglarlo. Ahora el dialogo muestra el valor real (`0` = automatico).
- Al recortar, se **suelta primero el historial viejo** y el mensaje del
  usuario es lo **ultimo** que se toca. Y aunque haya que recortarlo,
  **nunca se deja en blanco**: se conservan al menos sus primeros 400
  caracteres (si el recorte no deja nada, se avisa en la consola).
- El tope de **adjuntos** de la sala usa ahora el mismo contexto que el
  prompt (antes usaba el «restringido»: con el 4096 colado, los adjuntos
  del usuario se recortaban a 5 850 caracteres aunque el prompt tuviera el
  contexto del proveedor).

**Verificado** con los prompts EXACTO de la QA y los dos modelos de verdad
(`gemma4:31b-cloud` y `minimax-m3.1-flash:cloud`): con el «num_ctx» de
4096 y varias rondas, **0 de 19** peticiones llegaron con el mensaje del
usuario vacio (antes: casi todas las de la segunda mitad de la ronda).

### 📁 La carpeta de trabajo de los LLM (E89)

**Requisito del usuario**: «la ruta de trabajo de los llm debe ser una carpeta
de trabajo dentro del proyecto llamada "workspace" [...] es importante para
evitar que los llm dañen los archivos de la APP (aplicar el sandbox)».

**Que es ahora**: el sandbox de las herramientas de ficheros es
`workspace/` (dentro del proyecto), no el proyecto entero. Con la raiz en el
proyecto, un LLM con la herramienta «escribir_archivo» podia **borrar el
codigo de la propia app** (`msn-ai.js`, `CHANGELOG.md`…).

- La carpeta se **crea sola** si no existe (el usuario no tiene que hacer
  nada).
- Se puede cambiar con la variable `MSN_AI_WORKSPACE` (manda sobre el
  valor por defecto).
- Su **contenido no se versiona** en git (`.gitignore`): es trabajo del
  usuario, se puede borrar y no forma parte del proyecto. La carpeta vacia si
  se versiona (con su `.gitkeep`).

### 🔎 La busqueda con la FRASE del usuario (E89)

**Que pasaba** (medido en el HAR de la QA): el modelo pedia «teoria
funcionamiento Large Language Models LLM arquitectura transform» y la
busqueda contestaba «no hay ningun motor de busqueda disponible».

La busqueda de **Wikipedia** es de texto completo: con una frase larga no
encuentra **nada** (0 resultados); con las palabras sueltas («Large Language
Models») encuentra la ficha. Lo mismo pasa con la API de GitHub, que busca
**repositorios con palabras**.

**Que es ahora**: los dos proveedores proban **dos formas** de la consulta:
la entera y, si no hay resultados, solo las palabras significativas (se
quitan los conectores: «que», «para», «funcionamiento», «the», «and»…).
La frase del modelo ahora encuentra la ficha de «Modelo de lenguaje de gran
tamaño».

### 🧮 El numero de herramientas, el real (E89)

En la ronda de la QA los dos participantes discutieron: el gemma4 decia
**38** herramientas y el minimax **30** (las hay **31**). Los dos contaban
a mano de un listado.

**Que es ahora**: el listado del prompt dice el numero exacto («31 en
total; estas 10 las puedes llamar por su nombre…»), y la herramienta de
listar ficheros dice que **la raiz ES la carpeta de trabajo** (el modelo
buscaba una subcarpeta llamada `workspace` dentro de la raiz, que es justo
la raiz).

### 🧪 Verificado (E89)

- **26 comprobaciones unitarias** nuevas
  (`tests/unit/test_fixes_E89.js` y `tests/unit/test_fixes_E89_sala.js`):
  que el 4096 de fabrica no acote la nube, que los Ajustes muestren el
  valor real, que el recorte suelte el historial antes que el mensaje del
  usuario, que el mensaje nunca se quede en blanco, que el sandbox sea
  `workspace/` y que su contenido no se versione.
- **Tres pruebas de navegador** nuevas, con los modelos de verdad:
  - `qa_sala_mensaje_usuario_e89.mjs`: la sala con el «num_ctx» de 4096 y
    varias rondas, se comprueba que **ningun** participante recibe el
    mensaje vacio.
  - `qa_sala_contexto_e89.mjs`: lo mismo, pero con el valor guardado tal
    cual (4096) y tres rondas seguidas: el mensaje del usuario tiene que
    llegar **intacto** a los 19 turnos.
  - `qa_herramientas_rol_qa_e89.mjs`: **la ronda hecha COMO QA**: los tres
    prompts que mando la QA («dime si tienes acceso a herramientas», «ok,
    lista los archivos», «muestren la ruta del disco») en el chat
    individual **y** en la sala. Comprueba que cada turno entrega texto,
    que nadie dice «no tengo acceso a herramientas» ni «no has escrito
    ninguna instruccion», que ninguna llamada se queda con «ok» a null, que
    el sandbox es `workspace/` y que desde ahi no se puede leer el codigo
    de la app.
- **Suite completa en verde dos veces**: 106 grupos (1 omitida, el de Ollama
  real) + 75 E2E.

---

## [3.1.6] - 2026-12-18

Ronda E88: **las herramientas que la QA puso a prueba y no funcionaban**. La
QA probó las 31 herramientas en macOS (con modelos en la nube) y dejo las
conversaciones, el HAR y la consola. Salieron **13 fallos**, y todos estaban
en la app (no en los modelos).

Lo que se arregla, en una linea cada cosa:

- El modelo que escribe los argumentos con **otro nombre** (`texto` por
  `consulta`, `code` por `codigo`) ya no come un error: la app los
  **normaliza** sola.
- El modelo que **descubre** una herramienta y **no la llama** (se queda con
  su prosa) recibe un **recordatorio** y la llama.
- `buscar_web` ya **busca de verdad** (DuckDuckGo devuelve una pagina de
  anti-bot; ahora hay proveedores sin clave).
- `ejecutar_codigo` ya **explica que es JavaScript de navegador** (no de
  Node) y tiene un `process.cwd()` minimo.
- La app ya **dice como se llama** cada herramienta, y **avisa** de que no se
  invente el resultado de una que no ha ejecutado.
- La sala de expertos ya **no se queda sin respuesta** cuando un
  participante se gasta el turno en herramientas.
- La **cuota del navegador** ya no hace perder los chats: se guardan los mas
  recientes.

### 🐛 La ronda de QA del 18/12/2026 (macOS): las herramientas (E88)

**La evidencia**: los tres chats que dejo la QA (`dime si tienes acceso a
herramientas`, `busca en internet los proyectos de github` y la sala de
expertos), el HAR (294 peticiones, con las llamadas a herramientas y sus
resultados) y la consola del navegador.

**Lo que se rompió al leerlos**:

| # | Lo que pasó | Cómo se arregla | Por qué |
| --- | --- | --- | --- |
| 1 | `buscar_web{"texto":…}` → «consulta vacia» | Los argumentos se **normalizan** (alias + tipos) | El modelo escribe el nombre que le suena, no el del schema |
| 2 | `leer_resultado{"desde":"16000"}` → devolvia el principio | Los numeros en texto **se convierten** | `Number.isFinite("16000")` es `false` |
| 3 | El modelo decia «voy a buscar» y **no buscaba** | La ficha dice **como llamarla** + **recordatorio** | La ficha no explicaba el puente |
| 4 | `buscar_web` → «1. here https://duckduckgo.com/» | Proveedores **sin clave** (GitHub, Wikipedia) | DuckDuckGo lite responde con un reto anti-bot |
| 5 | `ejecutar_codigo` → «process is not defined» (×3) | La descripcion lo dice y se inyecta `process.cwd()` | Es un Web Worker de **navegador**, no de Node |
| 6 | El error de la herramienta **no salia en el log** | El mensaje va **en el texto** | `console.warn(msg, e)` solo guarda el 1.er argumento |
| 7 | `preguntar_a_experto` sin modelo → error inutil (×3) | El error **lista los modelos** | El modelo no sabia qué modelos habia |
| 8 | `ok` **ausente** en los toolCalls exportados | `ok: null` inicial | Se exportaba como `ok=None` |
| 9 | El usuario pidio «la ruta del disco» (`pwd`) y **nada** la daba | Accion `raiz` + `getRaizWorkspace()` | Las herramientas de ficheros devolvian rutas relativas |
| 10 | El modelo **se invento** la respuesta de un «experto» | El listado dice **como se llama** cada una y **que no se invente** | El prompt listaba las 30 como si todas se pudieran llamar por su nombre, pero solo se declaraban 10 |
| 11 | `preguntar_a_experto` → «Unexpected non-whitespace character after JSON» | Se lee el cuerpo como texto y se tolera **NDJSON** | `res.json()` peta con una respuesta por lineas |
| 12 | En la sala, un participante **no entrego nada** | Se le pide un **resumen** antes de cerrar el turno | Se gasto el turno en herramientas y se quedo con la prosa |
| 13 | La **cuota del navegador** llena → «no se pudo guardar» | Se guardan los chats **mas recientes** | Antes solo se avisaba y el usuario perdia la copia del navegador |
| 14 | Las busquedas que se quedan **sin ejecutar** quedan con «ok» a null | Se marcan y **se le dice al modelo** | El turno llegaba al tope de 4 rondas y las últimas llamadas se quedaban a medias (el modelo pedía 9 búsquedas, se ejecutaban 7) |
| 15 | La busqueda con la **frase entera** del usuario no encontraba nada | Se buscan también las **palabras significativas** | La API de GitHub busca repos con palabras, no con frases («people search osint» da 48 resultados; la frase entera da 0) |

### 🔧 Los argumentos que el modelo escribe mal (E88)

**Que pasaba**: el modelo escribia los argumentos con OTRO nombre:

```json
{"name": "usar_herramienta", "arguments": {
  "nombre": "buscar_web", "argumentos": {"texto": "proyectos de github"}}}
```

y la herramienta contestaba «consulta vacia». El modelo no entendia el
error y lo repetia (hasta tres veces en el mismo turno).

**Que es ahora**: los argumentos se **normalizan** antes de ejecutar:

- **ALIAS**: si el parametro real no ha llegado pero hay uno parecido, se
  usa el parecido (`texto` → `consulta`, `code` → `codigo`, `consulta` →
  `pregunta`).
- **TIPOS**: si el esquema dice `number` y el modelo mando un texto
  (`"16000"`), se convierte.
- **FALTANTES**: si aun falta un parametro obligatorio, el error **dice cual
  falta** y **que se acepta**:

  > a la herramienta «buscar_web» le falta el parametro «consulta». Acepta:
  > consulta (o texto, query, q, busqueda…).

El mapeo es **por parametro real**: si la herramienta no declara ese
parametro, el alias no se aplica (asi `consulta` no se convierte en
`pregunta` en una herramienta que ya tenga `consulta`).

Es el patron de open-webui (*coercion de args al schema*) y de
deepseek-harness (validacion estricta con un error util).

### 🧭 El listado dice COMO se llama cada herramienta (E88)

**Que pasaba**: con el catalogo progresivo solo se **declaran** 10
herramientas (8 «calientes» + los dos puentes), pero el prompt **listaba las
30** como si todas se pudieran llamar por su nombre.

El modelo lo creia. En la ronda de la QA, el gemma4 llamo a
`preguntar_a_experto` por su nombre, **no pudo**, y se **invento** la
respuesta del «experto»:

> **Respuesta del experto (`llama3.1`):** *«No existe ningún registro
> histórico ni actual de un Papa llamado León XIV…»*

Cuando el usuario le pregunto de donde la habia sacado, el modelo admite:
«I hallucinated the process of using the tool».

**Que es ahora**: el listado se parte en **dos grupos** con la sintaxis
exacta:

```
Herramientas disponibles (puedes llamarlas cuando la tarea lo pida):
- hora_actual: La fecha y la hora de ahora. [tiempo]
- calcular: Calcula una expresion matematica. [calculo]
…

Estas herramientas TAMBIEN existen, pero no las puedes llamar por su nombre:
tienes que pedirlas con "buscar_herramienta" (que te da la ficha con sus
parametros) y ejecutarlas con "usar_herramienta" (indicando nombre y
argumentos). NUNCA digas que has usado una de ellas si no te ha devuelto su
resultado: si la herramienta falla, dilo tal cual.
- listar_archivos: Lista los ficheros y carpetas de un directorio. [archivos]
…
```

Y la ficha de `buscar_herramienta` incluye la **llamada preparada**
(`siguiente_llamada`), para que el modelo no tenga que inventar los
argumentos.

### 🔎 La busqueda en internet que funciona de verdad (E88)

**Que pasaba**: sin clave de Brave, el servidor usaba DuckDuckGo lite, que
ahora responde con una **pagina de reto** (anti-bot). El patron no encontraba
nada y el modelo se llevaba un «1. here https://duckduckgo.com/» (que no es
un resultado).

**Que es ahora**: hay **tres** proveedores sin clave y se prueban en orden:

1. **Brave** (si hay clave: `MSN_AI_WEB_SEARCH_KEY`).
2. **GitHub**, cuando la consulta habla de GitHub **o de PROYECTOS** (la
   pregunta de la QA era justo esa: «proyectos de github que permitan
   realizar busquedas de personas»).
3. **Wikipedia**.
4. La **respuesta instantanea** de DuckDuckGo (tampoco necesita clave).
5. DuckDuckGo lite al final (su pagina lite no sirve para nada, pero se
   deja).

Dos detalles que costaron sangre:

- La **pagina de reto se descarta**: sus enlaces apuntan al propio
  buscador, asi que el patron los encontraba y los devolvia como si fueran
  resultados («here https://duckduckgo.com/»). Ahora se detectan y se
  tiran.
- La API de GitHub busca **repositorios con PALABRAS**, no con frases: la
  pregunta de la QA tal cual devuelve 0 resultados, pero «people search
  osint» devuelve 48. Asi que se prueban **las dos formas**: la consulta
  entera y, si no hay nada, solo las palabras significativas (se quitan los
  conectores: «que», «para», «permitan», «de», «las»…).

### 🛑 Las herramientas que no se ejecutan se dicen (E88)

**Que pasaba**: en la ronda EN VIVO (con el prompt exacto de la QA: «busca en
internet los proyectos de github que permitan realizar busquedas de
personas»), el modelo pidio **9** busquedas. Se ejecutaron **7** y las **2
ultimas** quedaron con «ok» a null: el turno habia llegado al tope de rondas
(4) y se quedaron a medias, **sin decir nada**. El usuario veia en el chat
que el modelo habia pedido una herramienta que no se habia ejecutado, y el
modelo decia «voy a buscar varias alternativas» sin explicar que no las
habia buscado.

**Que es ahora**: al llegar al tope, las llamadas pendientes se marcan
explicitamente como **no ejecutadas** (con el motivo) y **se le dice al
modelo**, para que lo explique en vez de dejar el turno a medias.

### 💻 El entorno de codigo dice que es de NAVEGADOR (E88)

**Que pasaba**: el modelo escribia `process.cwd()` (la forma de pedir la ruta
del directorio de trabajo) y el entorno contestaba «Error: process is not
defined». Lo intentaba tres veces seguidas.

**Que es ahora**:

- La **descripcion** de la herramienta lo dice: *«OJO: es JavaScript de
  NAVEGADOR, no de Node: no existen process (salvo cwd), require, module,
  fs, Buffer ni child_process, y no hay red.»*
- El **error** lo explica: *«este entorno no tiene process ni require (es
  JavaScript de navegador, no de Node)»*.
- Se inyecta un **`process.cwd()` minimo** con la ruta REAL del sandbox (la
  que pedia el usuario: «muestren la ruta del disco en el que tienen
  acceso»).

### 🏠 La sala de expertos no se queda sin respuesta (E88)

**Que pasaba**: en la sala de expertos de la QA, el gemma4 respondio y el
minimax **no**. En su hueco appeared:

> 🤷 minimax-m3.1-flash:cloud: El modelo consumió todo su presupuesto
> razonando y no llegó a responder.

y el usuario tuvo que preguntar «¿qué pasó, no entregaste tu respuesta?».

El mensaje era **falso**: el modelo sí que habia gastado el turno, pero en
**herramientas**, no en razonamiento.

**Que es ahora**: si un participante ha usado herramientas y no entrega
texto, se le pide **una vez** que escriba la respuesta final con lo que
tiene (sin llamar a ninguna herramienta mas). Si tampoco contesta, el aviso
al usuario dice la verdad.

### 💾 La cuota del navegador ya no hace perder los chats (E88)

**Que pasaba**: con el localStorage lleno (5 MB), `saveChats` solo avisaba
por la consola («❌ [Chats] no se pudo guardar en el navegador
(QuotaExceededError)») y el usuario se quedaba **sin copia en el
navegador**: al reiniciar, perdia los chats (la copia del disco no siempre
esta al dia).

**Que es ahora**: se guardan los chats **mas recientes** (los que el usuario
esta usando), con el chat **activo** siempre dentro. El recorte se mide
**una vez** (una serializacion por chat) y se reintenta **acotado** (recortando
a la mitad): la version anterior serializaba todos los chats en cada
intento y **bloqueaba el hilo principal mas de un segundo** (medido:
«HILO PRINCIPAL BLOQUEADO por 1287 ms»).

La copia del **disco** conserva todos los chats (ahi no hay cuota).

### 🧪 Verificado (E88)

- **69 comprobaciones unitarias** nuevas (`tests/unit/test_fixes_E88.js`):
  que los argumentos se normalicen (alias y tipos), que el error de un
  parametro que falta diga cual falta, que la ficha diga como llamar a la
  herramienta, que el listado se parta en declaradas y «por el puente», que
  se avise de que no se invente, que la respuesta NDJSON se lea, que
  `preguntar_a_experto` avise si el modelo no existe, que el error de una
  ruta diga cual es la raiz valida, que la sala pida un resumen, y que el
  que el recorte de la cuota guarde el chat activo sin bloquear el hilo, que
  las llamadas que no se ejecutan se digan y que la pagina de reto del
  buscador se descarte.
- **Una prueba de navegador** nueva (`tests/e2e/qa_herramientas_e88.mjs`):
  replica los **prompts EXACTOS** de la QA (el de buscar en internet, el de
  «dime si tienes acceso a herramientas» y el de la sala de expertos) con un
  modelo de doble que se comporta como el de la QA (argumentos mal escritos,
  descubre y no llama, usa APIs de Node), y prueba **TODAS las herramientas
  con TODAS sus opciones** (57 llamadas).
- La **prueba de calidad** de la ronda (`qa_calidad_ronda.mjs`) ya no falla
  cuando la evidencia de la QA **no tiene bloques de codigo** (esta ronda
  fue sobre las herramientas).
- **Dos pruebas de navegador** nuevas contra **modelos de verdad**:
  - `qa_herramientas_vivo_e88.mjs`: el prompt exacto de la QA ("dime la
    hora actual y dime tambien que herramientas tienes") con las
    herramientas **encendidas**, contra el modelo que tenga la capacidad
    "tools". Comprueba que el modelo llama a la herramienta, que la app le
    devuelve el resultado, que la respuesta se pinta y que el modelo **no
    dice "no tengo acceso a herramientas"**.
  - `qa_herramientas_rol_qa_e88.mjs`: **la ronda hecha COMO QA**: los tres
    prompts que mando la QA ("dime si tienes acceso a herramientas", "ok,
    lista los archivos", "muestren la ruta del disco en el que tienen
    acceso") en el chat individual **y** en una sala de expertos con dos
    participantes. Comprueba que cada uno responde, que ninguno dice "no
    tengo acceso", que el texto llega entero, que las llamadas se ejecutan
    y que la consola queda limpia.

  Verificado en verde contra `gemma4:31b-cloud` y `minimax-m3.1-flash:cloud`
  (los dos de la QA): el modelo responde "La ruta del directorio de trabajo
  al que tengo acceso es: `/Users/quanium/Proyectos/MSN-AI`" y lista los
  ficheros.
- Un **cronometro** para las E2E (`tests/e2e/medir_tiempos.sh`): dice
  cuanto tarda cada una, para no esperar a ciegas.
- **Suite completa en verde dos veces**: 105 grupos (1 omitida, el de Ollama
  real) + 74 E2E.

---

## [3.1.5] - 2026-12-17

Ronda E87: **el registro de herramientas, los permisos y el catálogo
progresivo**. Con esto el LLM deja de responder y empieza a **actuar**: 31
herramientas en el chat individual y en la sala de expertos, con el modelo
**sabiendo lo que tiene** y **pidiendo permiso** para lo que lo requiere.

Lo que se arregla, en una linea cada cosa:

- El modelo **sabe qué herramientas tiene**: el listado va en el prompt.
- Con muchas herramientas, el modelo recibe solo las "calientes" y dos
  **puentes** para descubrir el resto (si no, se va un 30 % del contexto de
  un modelo local de 8k en cada turno).
- Las herramientas que tocan el disco, internet o ejecutan código **piden
  permiso** al usuario, con una tarjeta y tres decisiones.
- Se pueden **añadir herramientas propias** y **conectar servidores MCP** de
  otras aplicaciones.
- La app es **servidor MCP** también: otras aplicaciones pueden usar sus
  herramientas.

### 🔧 El registro de herramientas (E87)

**Que era**: siete herramientas metidas a mano en `msn-ai.js`, con su
ejecutor propio. Cada vez que hacia falta una, se tocaba el fichero mas
grande del proyecto.

**Que es ahora**: un **registro** (`herramientas.js`), donde cada
herramienta es un objeto:

```js
{ nombre, descripcion, categoria, parametros, permiso, disponible, ejecutar }
```

Y **31 herramientas** registradas:

| Grupo | Herramientas |
| --- | --- |
| Integradas (E86) | `hora_actual`, `calcular`, `listar_modelos`, `listar_adjuntos`, `leer_adjunto`, `buscar_en_adjuntos`, `resumen_conversacion` |
| Prioridad 1 | `preguntar_usuario`, `memoria`, `buscar_chats`, `ver_chat`, `reaccionar_a_mensaje`, `notas`, `tareas`, `notificar`, `temporizador`, `voz`, `leer_resultado` |
| Prioridad 2 | `listar_archivos`, `leer_archivo`, `escribir_archivo`, `buscar_en_archivos`, `buscar_web`, `extraer_web`, `mcp_listar_servidores`, `mcp_listar_herramientas`, `mcp_ejecutar`, `ejecutar_codigo`, `preguntar_a_experto` |
| Puentes | `buscar_herramienta`, `usar_herramienta` |

**Los JSON Schema se han mejorado** (comparados con los de las apps de
ejemplo): la descripcion dice **para que se usa** (no solo que hace), cada
parametro tiene su descripcion, y **ninguno** usa `$ref` ni `$defs` (varias
CLIs de agentes aplanan o pierden la composicion de JSON Schema: el modelo se
equivoca).

Ademas, `leer_adjunto` ahora acepta el **id** o el nombre y se puede leer
**por partes** (`desde_caracter`), y `listar_adjuntos` devuelve el id y si
el fichero es una imagen.

### 🐛 La app NO ARRANCABA con el servidor de verdad (E87)

**Sintoma** (log de la QA del 17/12/2026): al abrir la app con el servidor
real, la consola dice:

```
GET http://localhost:8000/herramientas.js  404 (Not Found)
Refused to execute script from 'http://localhost:8000/herramientas.js'
  because its MIME type ('text/plain') is not executable
Uncaught (in promise) TypeError: this.attachReaccionesBlock is not a function
```

y la app se queda **sin arrancar**: al abrir un chat, `renderMessages`
revienta.

**Causa**: el servidor de verdad NO sirve todo el proyecto: tiene una lista
de recursos publicos (por seguridad: asi no se sirven el codigo fuente, el
`.env` ni el repositorio git). Los ficheros nuevos del registro de
herramientas (`herramientas.js`, `herramientas-p1.js` y
`herramientas-p2.js`) no estaban en esa lista, asi que el servidor
contaba 404 y el navegador se negaba a ejecutarlos. Sin ellos, la app se
quedaba sin el registro entero.

**Arreglo**: los tres ficheros estan en la lista de recursos publicos de
los DOS servidores (el de Python y el de Node).

**Y para que no vuelva a pasar**: dos comprobaciones nuevas.

- El grupo de pruebas del servidor comprueba que **el servidor real**
  (con su lista de recursos publicos) sirve **todos** los ficheros que
  declara `msn-ai.html`, con su MIME correcto, y que el codigo del
  servidor NO se sirve.
- Las pruebas de navegador han pasado a usar **el mismo filtro de recursos
  publicos** que el servidor de verdad. Antes usaban un servidor de
  pruebas permisivo (sirvia cualquier fichero del repositorio), y por eso
  este fallo no se veia: en las pruebas, los tres ficheros se servian.

### 🧭 El catálogo progresivo (E87)

**El problema, medido**: con 31 herramientas, los schemas son unos 2 500
tokens. En el contexto minimo de la app (8 192) eso es **un 30 % en cada
turno**, y con un modelo local el turno se queda sin sitio para la
respuesta.

**La solucion** (la misma en las seis apps de ejemplo que se han
estudiado): no se le mandan todas. Se le mandan las **"calientes"** (las
que no piden permiso) y dos puentes:

- `buscar_herramienta(consulta)`: busca por nombre o por lo que hace y
  devuelve la ficha con sus parametros.
- `usar_herramienta(nombre, argumentos)`: la ejecuta (con los mismos
  permisos y las mismas reglas que una llamada directa).

Ademas, **el listado completo va en el prompt** (una linea por
herramienta): el modelo sabe lo que tiene aunque no reciba todos los
schemas.

### 🔐 Los permisos los pide el usuario (E87)

**Que pasa**: hay herramientas que actuAN en nombre del usuario (leer un
fichero, llamar a internet, ejecutar codigo). Antes no habia nada de eso, y
con un modelo que puede llamar a 31 herramientas, "puede hacer cualquier
cosa" no es una opcion.

**Como funciona**: cada herramienta declara que permiso necesita
(`archivos`, `red`, `ejecucion` o `externo`; las de solo lectura no
necesitan ninguno). Cuando el modelo llama a una que lo necesita y el
usuario no la ha autorizado todavia:

1. Se pinta una **tarjeta** en el chat con la herramienta, sus argumentos y
   el motivo.
2. El turno **se queda abierto** (el boton de detener sigue funcionando) y
   la app **espera** al usuario.
3. El usuario decide: **Permitir una vez**, **Permitir siempre** (se
   guarda la autorizacion) o **Denegar**.
4. Con permiso, la herramienta se ejecuta y el modelo continua. Sin
   permiso, el modelo recibe el aviso y sigue sin ella.

Las decisiones se guardan en los ajustes (`herramientasAutorizadas`).

### 🌍 Los servidores MCP, de las dos maneras (E87)

- **Consumir MCP de otras aplicaciones**: se configuran en los ajustes
  (un array JSON de `{nombre, url}`) y el modelo puede llamar a sus
  herramientas con `mcp_listar_herramientas` y `mcp_ejecutar`. El servidor
  local hace de proxy (`/api/mcp-proxy`) y **solo** llama a los servidores
  que el usuario ha puesto: nunca a una direccion cualquiera (seria un
  SSRF).
- **Servir nuestro MCP**: `POST /api/mcp` habla JSON-RPC 2.0 y expone
  `hora_actual`, `calcular`, `listar_modelos`, los ficheros, los chats del
  usuario y la web. Otra aplicacion puede usar todo eso como si fueran sus
  propias herramientas.

### 🗄️ El servidor, con cuatro rutas nuevas (E87)

Los dos servidores (el de Python y el de Node) tienen las mismas
cuatro rutas, con la misma comprobacion de origen (CSRF) que ya tenia la de
los chats:

- `POST /api/archivos` - Listar, leer, escribir y buscar ficheros del
  equipo del usuario, **confinados** a un directorio raiz (la variable
  `MSN_AI_WORKSPACE`, o el directorio que sirve el servidor). Se rechazan
  las rutas que se salen de la raiz y los ficheros ocultos.
- `POST /api/web` - Buscar en internet (Brave si hay clave, DuckDuckGo si
  no) y extraer el texto de una pagina.
- `POST /api/mcp` - **Nuestro** servidor MCP.
- `POST /api/mcp-proxy` - El cliente MCP (reenvia a un servidor externo ya
  configurado).

### 🧪 Verificado (E87)

- **41 comprobaciones unitarias** nuevas (`tests/unit/test_fixes_E87.js`):
  que esten las 31 herramientas, que cada una tenga un JSON Schema decente
  (descripcion, parametros descritos, sin `$ref`), que el listado llegue al
  prompt, que el catalogo progresivo entre en juego, que una herramienta con
  permiso **no** se ejecute sin autorizacion y que con autorizacion si, y
  que el resultado largo se pueda releer.
- **Una prueba de navegador** nueva (`tests/e2e/qa_ronda_e87.mjs`): con un
  modelo de mentira que pide una herramienta con permiso, se comprueba que
  la tarjeta aparece, que el turno sigue abierto, que al pulsar «Permitir
  una vez» la tarjeta desaparece, que el resultado vuelve al modelo con un
  turno `tool` y que la respuesta final llega.
- **Una prueba del servidor** nueva
  (`tests/unit/test_servidor_herramientas.js`): las cuatro rutas en los dos
  servidores, el sandbox (que `..` no sale de la raiz, que los ocultos se
  rechazan, que escribir sin permiso no se hace), el 403 por origen, la
  **paridad** entre Python y Node y que **el servidor real sirva todos los
  ficheros que declara la pagina** (con su MIME).
- **Suite completa en verde dos veces**: 104 grupos (1 omitida, el de Ollama
  real) + 73 E2E.

---

## [3.1.4] - 2026-12-16

Ronda E86: **los modelos pueden entregar multimedia y usar herramientas**, en
el chat individual y en las salas de expertos, con modelos locales y de la
nube.

Lo que se arregla, en una linea cada cosa:

- Una **imagen (o un audio, o un video)** que entrega el modelo ya se
  **pinta** en el chat: antes la app la recibia y la tiraba.
- El modelo puede **pedir herramientas** (la hora, una cuenta, el contenido
  de un adjunto) y la app se las **ejecuta** y le devuelve el resultado.
- El HTML con `<img>`, `<audio>` o `<video>` que escribe el modelo ya no
  lo borra el saneador de la app.

### ✨ El multimedia que entrega el modelo ya no se pierde (E86)

**Sintoma**: un modelo que genera una imagen (o un audio) la entrega en el
campo `images` de la respuesta de la API (en base64 PURO, sin la cabecera
`data:`). La app **ignoraba ese campo**: el usuario recibia un mensaje de
texto donde deberia haber un dibujo. Y si el modelo escribia la imagen en
markdown (`![...](...)`), el saneador de HTML (DOMPurify) le quitaba la
etiqueta `img` y sus atributos: tambien se perdia.

**Arreglo**:

- El multimedia se extrae de las TRES formas de respuesta que hay
  (`/api/chat` con `message.images`, `/api/generate` con `images` en la raiz
  y la forma que devuelve el lector de la sala) y se pinta debajo del texto,
  con su enlace de descarga.
- El tipo se deduce de los **bytes magicos** (lo mismo que hace el
  servidor): asi un audio en el campo `images` se reproduce como audio y no
  se intenta pintar como imagen.
- El saneador permite `img`, `audio`, `video`, `source`, `figure` y
  `figcaption`, y sus atributos (`src`, `controls`, `type`, `poster`...).
  Antes las etiquetas estaban en la lista y **sus atributos no**: una
  imagen sin `src` no pinta nada.

### ✨ El modelo puede usar herramientas (E86)

**Que es**: el modelo pide datos antes de responder ("dime la hora",
"calcula esto", "busca esta palabra en los adjuntos"), la app los pide y
se lo devuelve con un turno `tool`; el modelo continua y da la respuesta
final.

**Como funciona**:

- Las herramientas se declaran al modelo **solo si el modelo las admite**
  (lo publica el servidor en `/api/show`, en el campo `capabilities`) y
  solo si el usuario las ha encendido en los ajustes. A un modelo que no
  las admite no se le mandan.
- La sala de expertos ya usaba `/api/chat`, asi que alli el ciclo es
  directo. El **chat individual usaba `/api/generate`, que NO tiene campo
  `tools`** (ver `api/types.go` de Ollama): con herramientas el turno va por
  `/api/chat`, con los turnos (`role`, `content`)equivalent al prompt de
  texto plano. En una **continuacion** no se cambia el endpoint (la
  continuacion se apoya en el prefill y `/api/chat` no lo admite): ahi el
  turno va sin herramientas.
- Tope de **4 rondas** por turno: un modelo que pide la misma herramienta
  sin parar se corta (y se avisa en la consola).
- **El chat muestra lo que hizo la app** - Bajo la llamada a la
  herramienta se ve su **resultado** (lo que se le devolvio al modelo),
  para que el usuario sepa que hizo la app en su nombre. Es lo que hace
  Open WebUI (el bloque de la llamada muestra el resultado al lado).

**Herramientas de la app** (todas locales y de solo lectura):

| Herramienta | Que hace |
| --- | --- |
| `hora_actual` | La fecha y la hora de ahora (ISO 8601 y hora local) |
| `calcular` | Una expresion matematica (`+ - * / % ^`, parentesis y 15 funciones) |
| `listar_modelos` | Los modelos del servidor, con su tamano y sus capacidades |
| `listar_adjuntos` | Los adjuntos de la conversacion |
| `leer_adjunto` | El contenido de un adjunto de texto |
| `buscar_en_adjuntos` | Una palabra en los adjuntos, con su linea |
| `resumen_conversacion` | Cuantos mensajes hay y cuantos caracteres |

Ademas, el usuario puede definir **las suyas** en los ajustes (JSON): una
que devuelve un texto fijo o una que llama a una URL (`GET` o `POST`).

La calculadora **no usa `eval`**: el texto viene del modelo y con `eval`
ejecutaria codigo arbitrario. Hay un analizador propio que solo sabe
hacer cuentas.

### 🐛 La app se colgaba al terminar una ronda de herramientas (E86)

**Sintoma**: en el chat individual, en cuanto el modelo pedia una
herramienta, el turno **se quedaba colgado para siempre**: el chat leia
un stream ya cerrado **111 950 veces** seguidas (medido el 16/12/2026 en la
prueba de navegador de esta ronda).

**Causa**: la bandera que dice "sigue leyendo la respuesta del modelo"
(`continuarConHerramientas`) se ponia a `true` al pedir la herramienta y
**nunca se reiniciaba**: en cada vuelta del bucle de lectura hacia
`continue` y nunca llegaba a la comprobacion de "el stream ha terminado".

**Arreglo**: la bandera se reinicia al usarla.

### 🐛 La calculadora recibia el codigo en vez de la cuenta (E86)

**Sintoma**: `evaluarExpresionMatematica("(12+3)*4/2")` fallaba con "La
expresion solo admite numeros y operadores", y `max(3,9)` decia que no
conoce `ma`.

**Causa**: dos, las dos en el mismo sitio. La funcion interna del parser
se llamaba `expresion`, **el mismo nombre que el parametro**: una
declaracion de funcion tapa al parametro y el parser recibia el codigo de
la funcion en vez de la cuenta. Y la "x" de multiplicar se cambiaba por
"*" en todo el texto, turningo `max` en `ma*`.

**Arreglo**: las funciones del parser se renombran (`parseExpresion`...) y
la "x" solo se cambia cuando separa numeros.

### 🧪 Verificado (E86)

- **69 comprobaciones unitarias** nuevas (`tests/unit/test_fixes_E86.js`):
  el tipo del multimedia por bytes magicos, la extraccion de imagenes y
  llamadas a herramientas, el pintado, la calculadora (y que no use
  `eval`), la ejecucion de las herramientas, el catalogo, la paridad de los
  22 idiomas y los ajustes.
- **Una prueba de navegador** nueva (`tests/e2e/qa_ronda_e86.mjs`): un
  modelo de mentira que entrega una imagen y pide una herramienta; se
  comprueba que la imagen se pinta, que la llamada se ve, que la app
  devuelve el resultado con un turno `tool` y que la respuesta final llega
  — en el chat individual y en la sala.
- **Una prueba contra el servidor de verdad**
  (`tests/e2e/qa_herramientas_reales_e86.mjs`): con un modelo real que
  declara la capacidad `tools`, el modelo pide la herramienta, la app la
  ejecuta, le devuelve el resultado y el modelo contesta. Comprobado con
  `gemma4:31b-cloud`: «La hora actual es la 1:48 a.m. del 17 de diciembre
  de 2026». La prueba se salta si no hay ningun modelo con esa capacidad.
- **Suite completa en verde dos veces**: 102 grupos (1 omitida, el de Ollama
  real) + 72 E2E.

---

## [3.1.3] - 2026-12-16

Ronda de QA en **Windows** (con modelos locales y de nube, chats individuales
y las dos salas de expertos), con los prompts EXACTO que usa la QA: una
enciclopedia 3D, un visor de imagenes, un reproductor de MP3, un visor de
diagramas `.drawio` y el analisis de una imagen y de un PDF.

Lo que se arregla, en una linea cada cosa:

- Una respuesta que **habla de HTML** ya no se parte: el usuario veia media
  respuesta como un bloque de codigo gigante y **sin palabras clave**.
- Un turno que se agota con el codigo **a medias** ya ofrece «Continuar».
- El lanzador de **Windows** ya no avisa de que el servidor esta caido
  cuando esta perfecto (y ya no vuelca el HTML de la pagina de error).
- El **informe de entorno** ya dice si Ollama va a usar la GPU (con una
  Intel en Windows, va por CPU: es la causa de los tiempos de espera).

### 🐛 Una respuesta que habla de HTML se partia en dos (E85)

**Sintoma** (medido el 16/12/2026 en los chats de la QA): la respuesta de
`llama3.2:latest` que analizaba un visor de imagenes se partia. La primera
mitad se veia como prosa y la segunda, como un **bloque de codigo gigante**,
sin palabras clave (no era codigo: era la prosa del modelo con sus marcas de
markdown dentro).

**Causa**: `envolverHtmlSinValla` (E75) busca el `<!DOCTYPE html>` o el
`<html>` en **cualquier punto** del texto, incluso dentro de una frase o de
un codigo en linea. Con una respuesta que explica un HTML («...con la
etiqueta `<html>` y define el lenguaje...») el lanzador creia que el modelo
habia entregado un documento entero y envolvia **todo lo que venia
despues** en una valla.

**Arreglo**: el ancla tiene que estar al **principio de una linea** (lo
escribe el modelo asi cuando entrega un documento: `<!DOCTYPE html>` o
`<html lang="es">`). Si no lo esta, no es un documento: es una frase que
habla de HTML. Un documento de verdad sigue protegiéndose igual.

### 🐛 Un turno agotado con el codigo a medias no ofrecia «Continuar» (E85)

**Sintoma**: la respuesta de `qwen3.5:0.8b` al pedir un ejemplo de
funciones cuadraticas se corto en `// Calculamos deriv` (la peticion agoto
el tiempo). El mensaje llevaba el aviso de error, pero **no** el boton de
«Continuar»: el usuario se quedaba con un fichero roto a media linea y sin
forma de pedir el resto.

**Arreglo**: si el turno acaba en error pero el contenido tiene una **valla
de codigo abierta**, la respuesta esta incompleta y se marca como tal (con
su boton de «Continuar»). El aviso de error se conserva **aparte**, como ya
hacia E38: no se pega al contenido, que es lo que el modelo recibe en los
turnos siguientes.

### 🐛 El lanzador de Windows avisaba de que el servidor estaba caido (E85)

**Sintoma** (medido el 16/12/2026 en el informe de la QA, Windows): al
arrancar, el lanzador decia

```
Advertencia: El servidor puede no estar respondiendo correctamente
Error: <!DOCTYPE html> ... :root { color-scheme: light dark; } ...
```

y a continuacion voluaba por pantalla el **HTML de la pagina de error** (con
su CSS). El servidor estaba **perfecto**: la app funciono toda la sesion.

**Causa**: la comprobacion de salud pedia la **raiz** (`/`). Los dos
servidores del proyecto responden 404 a proposito en `/` (por seguridad no se
sirve el proyecto entero, y el de Node convierte `/` en `/index.html`, que no
existe). Con la raiz, `Invoke-WebRequest` fallaba siempre.

Lo de mas: cuando el servidor se detiene de verdad, el lanzador acababa
anunciando «esta ejecutandose!» con la URL **a medias** (`/msn-ai.html` sin
host) y dejava un `False` suelto en la consola.

**Arreglo**:
- la comprobacion pide la **pagina de la app** (`/msn-ai.html`);
- el aviso de error imprime solo el mensaje de la excepcion (no el cuerpo
  de la respuesta);
- la URL base se deja puesta siempre, y el valor de retorno del navegador
  se descarta (para que no salga un `False` suelto);
- y hay una comprobacion nueva en `test_despliegues.js` que falla si algún
  lanzador vuelve a pedir la raiz.

### 📋 El informe de entorno dice si Ollama va a usar la GPU (E85)

**Lo que faltaba** (medido el 16/12/2026 en el informe de la QA, Windows): el
equipo tenia una **Intel Arc 140T** (4 GB de VRAM, 15 GB de memoria
compartida) y el informe solo decia el modelo de la GPU. Se leia como «tiene
GPU, todo bien», cuando en realidad **esa GPU no la usa Ollama en Windows**.

En Windows, Ollama solo acelera con **NVIDIA (CUDA)** o **AMD (ROCm)**; con
Intel no hay backend estable (el de SYCL es de Linux y experimental). Con
una GPU Intel, **todos los modelos locales van por CPU**: tardan muchisimo
mas y se agotan los tiempos de espera. Y eso fue exactamente lo que se vio
en los chats de la QA: la respuesta de `qwen3.5:0.8b` cortada a media
linea y un participante de la sala local con «el modelo agoto el tiempo
pensando antes de responder».

Sin ese dato no se puede distinguir «el equipo va lento» de «la app va
lento».

Ahora el informe anade una linea **«Aceleracion de Ollama»**:

- Windows con NVIDIA → «si (NVIDIA/CUDA)»; con AMD → «si (AMD/ROCm, si el
  driver esta instalado)»; con **Intel** → «**NO**: los modelos iran por
  CPU».
- En un portatil con la Intel integrada **y** la NVIDIA dedicada, se mira
  **todas** las GPU y se describe la que Ollama usaria (si no, el informe
  diria «va por CPU» cuando en realidad va por GPU: igual de engañoso).
- macOS: «si» solo en Apple Silicon. En un Mac con chip **Intel** → «NO»,
  que es justo lo que la app ya sabe (medido en la maquina de desarrollo:
  cargar `qwen3.5:4b` tardo 905 s).

Ademas, la comprobacion de que Ollama responde se **reintenta** (3 intentos):
antes bastaba un fallo de 2 s para que el informe dijera «Ollama no
responde» en un equipo que estaba perfecto (el lanzador veia los 9 modelos y
la app funciono toda la sesion).

### 🧪 Verificado

- **101 grupos** de comprobaciones (antes 99) y **71 E2E** de navegador real
  (antes 70), todos en verde, y la suite completa se pasa **dos veces**.
- La puerta de calidad revisa toda la evidencia de la ronda (los 8 chats, el
  HAR, la consola y los ficheros descargados): los bloques del DOM son los
  del texto, los ficheros descargados son byte a byte un bloque del chat, los
  nombres no se repiten, ningun mensaje pinta el HTML del modelo como pagina
  web, ningun bloque de codigo contiene prosa y el render no congela el hilo
  principal.
- Cada ronda replica los **prompts EXACTO** de la QA (se sacan del export de
  chats, no se reescriben), en los chats individuales y en las dos salas.

### 📚 Documentación

- El `CHANGELOG.md` lleva una entrada por ronda, con el **porque** de cada
  cambio (y ahora la regla es explicita en `AGENTS.md`: el CHANGELOG se
  actualiza en cada ronda).

---

## [3.1.2] - 2026-12-15

Cinco rondas de QA (E80 a E84) contra los modelos **en la nube** (salas
individuales y sala de expertos), con los prompts EXACTOS que uso la QA:
construir software grande en un solo archivo (una novela en formato de libro
de 20 paginas, un visor de diagramas `.drawio`, un reproductor de MP3) y la
sala de expertos.

Lo que se arregla, en una linea cada cosa:

- El **codigo pegado por el usuario** ya no se destruye al pintarse (antes:
  16 bloques en vez de 2, y 5 lineas perdidas).
- La **sala de expertos** ya no recorta el mensaje del usuario para un
  participante y si para otro.
- La **sala** ya no pierde turnos: un participante que piensa una barbaridad
  y entrega casi nada se detecta.
- Los **nombres de descarga** ya no se pisan entre mensajes (el sistema
  ponia su "(1)") y el historial ya no hace creer al modelo que su codigo
  esta cortado.
- El **HTML del modelo** ya no se pinta como una pagina web dentro del chat.

### 🐛 La sala recortaba el mensaje del usuario para un solo participante (E80)

**Sintoma**: en la sala de expertos, los dos participantes recibian el
mensaje del usuario de forma distinta: uno entero y otro a la mitad. Los
Los dos trabajaban sobre ficheros DISTINTOS, y el que recibia el fragmento
entrego un codigo que no encajaba con lo que el usuario tenia delante.

**Causa** (medida el 11/12/2026 en la sala del Hub del F22): el historial
compartido se recortaba con topes distintos segun quien lo leia, y el
mensaje del usuario (el codigo que hay que corregir) era lo primero que
se comia el presupuesto.

**Arreglo**: el codigo de OTRO participante se marca SIEMPRE (con un
extracto legible), el ultimo va aparte y entero, y la entrega propia se
recorta con principio y final (la estructura y la logica que hay que
arreglar estan en los dos extremos).

### 🐛 El codigo pegado por el usuario se destruia al pintarse (E81)

**Sintoma**: el usuario pegaba su fichero (el `.drawio`, el `.html`, un
`.js`) SIN vallas de markdown y el chat lo destrozaba: las lineas
**indentadas** salian como "indented code blocks" (un `<pre>` por racha, asi
que el `.drawio` de la QA se rompia en **16 bloques** en vez de 2) y las
etiquetas XML/HTML las quitaba DOMPurify (se perdian **5 lineas**).

**Arreglo**: cada documento de marcado pegado se envuelve en su propia
valla y sale como un bloque con el codigo ENTERO; un fichero de codigo de
cualquier lenguaje tambien; y la prosa normal del usuario no se toca
nunca. Ademas el saneo de "texto corrupto" ya no toca el codigo (dentro de
un bloque el texto es literal: `total中文` es un identificador VALIDO y se
estaba mutilando).

**INDICIO DE LAS APPS DE REFERENCIA**: Open WebUI (una de las apps de
`tmp_msn/bases/`) distingue en su renderizador los bloques de codigo que
vienen de una VALLA de los que salen de una racha INDENTADA
(`token.codeBlockStyle !== 'indented'`): sabe que un bloque indentado
puede estar PARTIDO en varios, que es justo lo que rompia el chat.

### 🐛 La sala de expertos perdia turnos (E82)

**Sintoma**: un participante (`minimax-m3.1-flash:cloud`) respondio con **644
caracteres tras 84 522 de razonamiento**, sin entregar el codigo que le
habian pedido: el usuario tuvo que reclamarlo en la ronda siguiente
("no entregaste tu codigo...").

**Por que no se detectaba**: la deteccion que ya habia solo se activa con
`done_reason: length` (la respuesta cortada) y aqui el modelo **paro por su
cuenta**; ademas un turno que termina bien borra la marca de "se come el
presupuesto", asi que hacia lo que queria otra vez.

**Arreglo**: se mira el **razonamiento frente a la respuesta** (sin mirar
por que se corto): si el modelo penso 20 veces mas de lo que entrego, el
turno se da por perdido, se marca el modelo para que el turno siguiente
vaya sin razonamiento, y **no se borra la marca** en ese mismo turno.

### 🐛 Los nombres de descarga y el historial que confundia al modelo (E83)

**Sintoma 1 (los nombres)**: la cuenta de nombres iba por nombre BASE, pero
el nombre que se **entregaba** no se apuntaba. Otro bloque que ya se
llamaba `enciclopedia-2` lo recibia tal cual y se chocaba con el que ya se
habia entregado: la QA se llevo un `enciclopedia-2 (1).html` (un fichero
distinto, de 2 253 caracteres, no los 65 336 del segundo).

**Sintoma 2 (el historial)**: el mensaje de un participante se recortaba a
media frase con el marcador *"la app recorta por el limite de contexto"*.
Ese marcador es justo lo que el modelo lee como "el CODIGO que me han dado
esta cortado". Consecuencia medida (turno de las 23:15 de minimax):

> "En mis entregas anteriores aparece el aviso del sistema: *«»*. Eso
> significa que el `enciclopedia.html` que recibiste quedo cortado a mitad
> del `<script>`"

y minimax **rehizo el proyecto entero** (42 093 caracteres) para "arreglar"
un fichero que nunca estuvo roto.

**Arreglo**: los nombres entregados se apuntan y el siguiente libre se
busca en la FAMILIA (`enciclopedia-2.html` es de la familia `enciclopedia`,
asi que el siguiente es `enciclopedia-3.html` y no `enciclopedia-2-2.html`);
y el mensaje ajeno se recorta por lineas, con principio y final, con una
marca HONESTA ("extracto del mensaje: N de M caracteres"), que no dice que
la app haya roto nada. La entrega PROPIA conserva su aviso (E51): el
modelo tiene que saber que SU entrega esta recortada.

### 🐛 El HTML del modelo se pintaba como una pagina web dentro del chat (E84)

**Sintoma** (en la captura de pantalla de la QA): dentro del chat, debajo
del bloque de codigo, se veia la barra de herramientas del visor del
modelo ("Abrir", "Biblioteca", "Guardar .drawio", "PNG", "Presentar") como
HTML **VIVO**, con sus botones pulsables y sin su estilo.

**Causa**: las tres protecciones de codigo abandonaban en cuanto el texto
tenia una valla (`if (!t || t.includes("```")) return t;`). Un mensaje
puede tener un bloque de codigo Y un documento de marcado FUERA de ese
bloque (el modelo entrega el motor en un bloque y el visor aparte), y
entonces el documento se quedaba SIN proteger: DOMPurify deja pasar
`<button>` (esta en su lista de tags permitidos) y veta `<style>`, y el
codigo de ese visor no estaba en **ningun** sitio (no se podia copiar ni
descargar).

**Arreglo**: `mapaDeVallas` dice que lineas estan dentro de una valla (con
los mismos criterios que `protectCodeBlocks`) y la proteccion trabaja
**fuera** de ellas; ademas, un documento con elementos INTERACTIVOS
(`<button>`, `<input>`, `<canvas>`...) se envuelve siempre, aunque sea
pequeno.

**INDICIO DE LAS APPS DE REFERENCIA**: Open WebUI trata el HTML crudo del
modelo como **TEXTO**, nunca como una pagina web: en su renderizador
(`HTMLToken.svelte`) el token HTML se sanea con DOMPurify y solo se pinta
en el modo "documento" explicito.

### 🧪 Verificado

- **99 grupos** de comprobaciones (antes 84) y **70 E2E** de navegador real
  (antes 68), todos en verde, y la suite completa se pasa **dos veces**.
- Cada ronda replica los **prompts EXACTO** de la QA (se sacan del export de
  chats, no se reescriben) y comprueba, en el navegador de verdad, que lo
  que se pinta es lo que dice el texto, que el HTML del modelo no se pinta
  vivo, y que el historial no lleva marcadores que confundan al modelo.
- La **puerta de calidad** revisa toda la evidencia de la ronda (los tres
  chats, el HAR, la consola y los ficheros descargados): los bloques del DOM
  son los del texto, los ficheros descargados son byte a byte un bloque del
  chat, los nombres no se repiten y el render no congela el hilo principal.

### 📚 Documentación

- El README ya no lleva el bloque de novedades en la cabecera: esa
  informacion vive en el CHANGELOG (que es donde se escribe una entrada por
  ronda, con el **porque** de cada cambio).

---

## [3.1.1] - 2026-12-11

Correccion del bug que la ronda de QA del 10/12/2026 no habia reportado
(la QA no vio ningun fallo, pero la revision de las conversaciones de la
sala de expertos si lo destapo).

### 🐛 El bloque de codigo de la sala de expertos se quedaba SIN palabras clave

**Sintoma**: en la sala de expertos, el bloque de codigo que entrega un
participante se pintaba **sin palabras clave** (el texto plano, con el
color del tema). En el chat individual el mismo bloque se pintaba bien.
Era **intermitente** (dependia de si el ultimo frame del streaming habia
llegado a pintarse antes de que terminara el turno).

**Causa** (medida el 10/12/2026 en el navegador real, con el simulador del
Hub del F22 que pide la QA):

1. Mientras el modelo escribe, el render **en vivo** reutiliza el HTML del
   prefijo ya resaltado (para que el frame sea barato) y deja la cola
   nueva sin resaltar.
2. Ese HTML "a medias" se guardaba en la cache de **trozos**.
3. El render **final** (al terminar el turno) encontraba esa entrada y
   devolvia su HTML a medias: el bloque se quedaba sin palabras clave
   **para siempre** (hasta recargar el chat).
4. Y era peor de lo que parecia: el prefijo se habia resaltado cuando el
   `<script>` **aun no estaba cerrado**, asi que el JavaScript de dentro
   no se segmentaba (la segmentacion por `<script>...</script>` necesita el
   cierre) y salia con 0 palabras clave.

**Arreglo**: un trozo que lleva codigo se marca en el render en vivo, asi
que el render final lo vuelve a pintar (con el `<script>` ya cerrado y el
JavaScript resaltado con su motor). Los trozos **sin** codigo (la prosa)
se siguen compartiendo: el coste del final no cambia.

Comprobado en el navegador real: antes 0 palabras clave en el render
final, ahora 12-76 (segun que motor este listo). Y con el arreglo
desactivado a proposito, la prueba nueva falla exactamente en eso.

**Ademas**: el test del manifiesto de `vendor/` ya no falla porque macOS
cree un `.DS_Store` al abrir la carpeta en el Finder (se ignora, como los
`.md`).

---

## [3.1.0] - 2026-12-10

Esta version cierra **cinco rondas de QA** (E73 a E78) contra los modelos en
la nube, con los prompts EXACTOS que uso la QA: construir software grande en
un solo archivo (el simulador de tunel de viento, el hub del F16, la maqueta
del cerebro humano) y la sala de expertos.

Lo que se arregla, en una linea cada cosa:

- El **codigo con ">" a pelo** en el texto de un HTML ya no se acusa de
  estar roto (el navegador lo acepta: tree-sitter no) → la respuesta
  correcta ya no ofrece un "Continuar" que no arregla nada.
- El **detector de rachas** ya no confunde el banner de comentario de un
  fichero grande con una degeneracion del modelo → no se tira el 87 % del
  codigo bueno.
- La **sala de expertos** ya no re-pinta el chat entero cada vez que un
  participante termina (440 ms de JS y mas de un segundo de hilo principal
  bloqueado): se sustituye el mensaje en su sitio (1 ms).
- El **codigo grande** se pinta sin resaltar mientras el modelo escribe (el
  HTML resaltado es 17 veces mas grande y el frame se iba a 300-983 ms) y
  se vuelve a pintar resaltado al terminar el turno.
- Un **documento entregado sin valla** de markdown ya no se pierde (el
  saneador se comia el `<script>`).

### 🐛 La ronda de QA del 10/12/2026 (tarde): sin fallos, y comprobado (E78)

La QA no reporto ni un fallo en esta ronda (la maqueta del cerebro humano,
la arquitectura de red de un centro de datos en .drawio y la sala de expertos
del Hub del F22). Se ha revisado enteramente:

- **Los 16 ficheros que descargo son IDENTICOS** a los bloques que entrego
  el modelo (la maqueta del cerebro, las cuatro versiones del F22 y el XML
  del diagrama). La app no toca el codigo.
- **Las respuestas estan completas y son coherentes**: 14 respuestas, ninguna
  cortada por longitud, ninguna vacia, ningun error HTTP y sin bucles de
  continuacion. La sala coordina a los dos participantes (cada uno responde a
  la mencion del otro) y los cuatro ficheros del F22 son versiones
  sucesivas cada vez mejores.
- **Las palabras clave se pintan** en todos los ficheros (276 en la maqueta
  del cerebro, 186-317 en las del F22) y el XML se resalta con su propia
  gramatica.
- **Los errores de las rondas anteriores no han vuelto**: ni una respuesta
  cortada por el detector de rachas, ni un ">" a pelado acusado, ni un
  bloqueo del hilo principal (0 en esta ronda, frente a los 20 de la
  anterior) ni un render lento (0, frente a 40).
- **Los nombres de descarga son unicos** incluso cuando un mensaje lleva
  varios bloques ("code.txt" y "code-completo.txt"), y el boton usa el
  nombre que dijo el modelo ("cerebro.html", "data.xml", "f22.html").

Se ha replificado la ronda con sus tres prompts EXACTOS en una E2E nueva
(`qa_ronda_limpia_e78.mjs`).

### 🐛 La ronda de QA del 10/12/2026 (tarde): el detector de rachas cortaba el codigo bueno (E77)

La QA entrego otra ronda (`tmp_msn/logs_pruebas/`): el simulador de vuelo del
f22 (74 KB de codigo con su CSS y su JavaScript), el hub del F16, la sala de
expertos del "Prince Quest" y su consola del navegador.

El sintoma que reporto la QA: "se tuvo que solicitar a un llm que continue
tras detectarse que el codigo estaba erroneo, sin embargo **durante la espera
de la respuesta se borro el texto a continuacion del bloque de codigo erroneo,
incluso parte del codigo dentro del bloque tambien se vio cortado. Al final
el modelo no respondio y se perdio el codigo**".

**La causa era el detector de repeticiones** (el que corta la cola degenerada
de una respuesta en la que el modelo se enrolla). El fichero del f22 lleva un
banner de comentario en cada seccion:

    /* ============ 0. UTILIDADES MATEMÁTICAS ============ */

El detector tokeniza el texto (palabras y signos; los espacios son
separadores) y busca un bloque de 2-12 tokens repetido 12+ veces. El PRIMER
bloque de la racha era "== 0. UTILIDADES MATEMÁTICAS" (el final del banner y
el titulo) y los SIGUIENTES eran puros "=" (el banner entero, repetido en
cada seccion del fichero): como solo se exigia una PALABRA en el primer
bloque, la racha se daba por buena.

Consecuencia (medida en el HAR de la QA): la respuesta se cortaba en 9 306
de 73 355 caracteres (el 87 % del codigo bueno, tirado) y en la correccion se
tiraron otros 54 792. El usuario se quedaba con un fichero a medias, que
ademas no funcionaba (el "<script>" sin cerrar) y **sin palabras clave
pintadas**, y tenia que pedir la correccion otra vez.

Ahora, una racha de **solo puntuacion** no se considera una degeneracion
(los bloques que se anaden a la racha tambien tienen que tener una palabra):
un banner de seccion es un separador, no un modelo enrollado. Las
degeneraciones de verdad se siguen detectando ("code present," x1 439,
"invoke" pegado x524, "## 33. Many" x79...).

Ademas, el recorte automatico que hace la app al terminar el turno ahora
respeta el texto que el usuario ya tiene en pantalla (E64) y las
degeneraciones reales se cortan (verificado con las 16 respuestas de la
ronda: sin el arreglo se cortaban 2 respuestas y se perdian **118 841
caracteres** de codigo; con el arreglo, ninguna).

### 🐛 La ronda de QA del 10/12/2026: la sala de expertos y el codigo grande (E76)

La QA entrego una ronda nueva (`tmp_msn/logs_pruebas/`): tres chats (dos
simuladores de Javascript grandes en un solo archivo y una sala de expertos
cloud) con su consola del navegador, su HAR y los ficheros que descargo. Los
registros de la consola son los que mas hablan: **20 avisos de "HILO
PRINCIPAL BLOQUEADO" (de hasta 1 779 ms), 40 de "RENDER TOTAL MUY LENTO" y 59
de "Limpieza del DOM lenta"**. Lo que fallaba:

- **Un ">" a pelo en el TEXTO de un HTML lo hacia pasar por roto**. El
  navegador lo acepta ("<td>Postquemador (AB) requiere gases > 90 %</td>" se
  pinta tal cual) pero la gramatica de tree-sitter para HTML es mas estricta
  y lo marca como ERROR. La app acusaba una respuesta CORRECTA, la marcaba
  como INCOMPLETA y ofrecia un "Continuar" que no arreglaba nada: el modelo
  reescribia el fichero entero y el usuario tenia que seguir pidiendo mas
  codigo (en la sala: una correccion y dos continuaciones sobre el mismo
  fichero). Es el mismo caso que el "&" suelto de la E73, con el mismo
  remedio: si el nodo ERROR es el texto de un elemento (su padre es
  "element"), no se acusa. Los errores de verdad se siguen viendo: un
  "<script>" sin cerrar en el fichero de la QA (que no funcionaba) se sigue
  acusando.

- **La sala se re-pintaba ENTERA cada vez que un participante terminaba**.
  Con 18 mensajes y varios bloques grandes (85 568 nodos del DOM y 4,6 MB
  de HTML en la sala de la QA) ese render costaba 440 ms de JS y bloqueaba
  el hilo principal mas de un segundo: la app se congelaba cada vez que un
  participante acababa. Ahora la respuesta del participante se sustituye
  **en su sitio** (el hueco esta en el mismo indice) y el hueco reservado se
  **inserta** sin re-pintar nada mas: 5 ms en vez de 440 ms (medido con los
  datos reales de la QA).

- **El boton "Continuar" tambien re-pintaba el chat entero** (281,90 ms de
  "Limpieza del DOM lenta" en el log de la QA). Ahora se repinta solo el
  mensaje.

Ademas, el criterio de la prueba que comprueba la evidencia de la QA
cuenta los "<script>" de verdad (los que estan dentro de una cadena de
Javascript no son etiquetas): con el criterio viejo daba por rotos dos
ficheros de la QA que estan BIEN.

### 🐛 La ronda de QA del 09/12/2026, cuarta vuelta: el software GRANDE en un solo archivo (E75)

La QA escribio lo mismo en las dos pruebas: "siempre pide construir software
relativamente grande en un solo archivo ... y alli es donde el app presenta
errores". El HTML que la QA descargo (`tmp_msn/logs_pruebas/`) son 9-23 KB,
pero el modelo entrega **decenas de miles de caracteres** y la app tiene que
pintarlos mientras se escriben. Medido en el navegador real con un fichero
de 512 KB:

| codigo | HTML resaltado | con resaltado | sin resaltado |
|---|---|---|---|
| 30 KB | 521 KB (17x) | 161 ms | 17 ms |
| 61 KB | 1,04 MB | 176 ms | 28 ms |
| 122 KB | 2,08 MB | 317 ms | 85 ms |
| 512 KB | 8,68 MB | 983 ms | 207 ms |

El HTML resaltado es unas **17 veces** mas grande que el codigo (un `<span>`
por token) y el navegador tiene que maquetarlo en CADA frame: la app se
congela y el usuario ve el chat dar tirones. Los bugs encontrados:

- **El fichero entregado SIN valla de markdown se perdia**. El modelo entrego
  el HTML CRUDO (sin ```` ```html ````): el markdown lo renderizaba como una
  pagina web y el saneador se comia el `<script>` (930 nodos en el DOM, sin
  bloque de codigo y sin boton de descarga). Ahora un documento HTML que
  llega sin valla se **envuelve en una valla** (si el documento es de
  2 000 caracteres o mas y empieza por `<!DOCTYPE html>` o `<html`).

- **La vista en vivo pintaba el bloque grande resaltado ENTERO**. Con 512 KB
  eran 983 ms por frame (el hilo principal bloqueado el 40 % del tiempo).
  Ahora, en la vista en vivo, un bloque de mas de 20 000 caracteres se pinta
  **sin resaltar** (el HTML es 17 veces mas grande) y se vuelve a pintar
  resaltado cuando el turno termina (que es cuando el usuario lo va a leer).
  El HTML del bloque en vivo pasa de 2,5 MB a 173 KB y el frame mas lento de
  118 ms a 21 ms.

- **La SALA DE EXPERTOS no tenia esa suspension**. El pintado en vivo de la
  sala (`pintarHuecoSalaAhora`) no suspendia el resaltado: con el fichero
  grande de la QA el HTML en vivo era de **2,5 MB** (14 veces mas grande) y
  la memoria del navegador subia a 60 MB. Ahora la sala usa el mismo camino
  que el chat individual.

- **El render FINAL reutilizaba el HTML plano de la vista en vivo** (el
  bloque se quedaba **SIN palabras clave para siempre**: era el bug que
  reporto la QA, "no se pintaban las palabras clave"). Dos causas:
  la cache de trozos guardaba el HTML plano del vivo y el render final lo
  encontraba (mismo texto, misma clave), y el **reuso por prefijo** (E69) le
  devolvia al render final el prefijo plano de la vista en vivo. Ahora la
  entrada de la cache lleva marcada si va sin resaltar, el reuso por prefijo
  solo se usa **mientras el bloque crece** y el render final pinta el
  bloque resaltado entero.

- **El repintado anidaba el `<pre>` dentro del `<code>`**. Al repintar un
  bloque sin motor nuevo, se metia el `<pre><code>` COMPLETO dentro del
  `<code>` que ya estaba en la pagina: el bloque se quedaba sin estilo ni
  barra de desplazamiento. Ahora solo se mete el contenido.

- **El repintado resaltaba el bloque grande EN MITAD del streaming**. El
  repintado es asincrono (llega 120 ms despues, cuando el motor termina de
  cargar), asi que el flag del render ya estaba quitado y el bloque grande
  se pintaba resaltado (un frame de ~1 s) mientras el modelo seguia
  escribiendo. Ahora el repintado mira si hay algun turno en marcha.

Ademas, las E2E se escapaban del navegador de la prueba ANTERIOR (que
seguia vivo en el puerto del CDP): la prueba se conectaba a un navegador que
se estaba muriendo y el fallo aparecia como "0 palabras clave" (que no
tiene nada que ver con la causa). Ahora el runner cierra el navegador de la
prueba anterior (solo los que usan el perfil de las pruebas: nunca uno del
usuario) y las E2E dicen claro cuando la app no carga.

La ronda se ha replicado con los **prompts EXACTOS** de la QA (el simulador
de tunel de viento en el chat individual y el "prince of persia" en la sala
de expertos) en dos E2E nuevas (`qa_codigo_grande_e75.mjs` y
`qa_sala_codigo_grande_e75.mjs`), con un fichero real de 173 KB, y se
comprueban tambien:

- El caso del **fichero a medias** (que ofrece el boton de "Continuar" y,
  al continuar, deja el bloque entero y resaltado).
- La **sala con DOS participantes** (que es lo que paso en la QA: gemma4 y
  minimax entregando codigo a la vez: los dos bloques se ven enteros y
  resaltados).
- Un fichero grande de **otro lenguaje** (Python: el camino del resaltado
  es distinto) y el fichero que llega **de una sola vez** (no en 24
  fragmentos).
- Que la respuesta **no desaparezca** (el sintoma de la QA: "se pintaba en
  el chat, pero luego esta desaparecia"): se mide en cada frame y el chat
  no puede quedarse vacio.

Lo que queda (y es el precio de pintar el bloque resaltado): al terminar
el turno, el bloque de 173 KB se pinta **resaltado** y eso cuesta un frame
lento (0,5-1 s: son 173 KB de codigo y 2,5 MB de HTML resaltado). Es UN
frame, al final del turno, cuando el usuario ya esta leyendo el codigo;
mientras el modelo escribe, los frames son agiles (86-107 ms medidos, con
la comprobacion en la E2E).

### 🐛 La ronda de QA del 09/12/2026, tercera vuelta (E74)

Los registros de la QA (`tmp_msn/logs_pruebas/`: el HAR, la consola del
navegador, los chats exportados y los ficheros que el usuario descargo) son
de la ronda **posterior** a los arreglos de la E72 y la E73: la consola ya
sale con `🌳 [Resaltado] 1 bloque(s) repintado(s)` y el HAR ya muestra el
prompt de **correccion** ("Tu trabajo es CORREGIRLO"), o sea que los dos
arreglos anteriores estaban instalados. Los cuatro bugs que quedaban:

- **Una correccion fallida dejaba al usuario en un CALLEJON SIN SALIDA**.
  Cuando se pide al modelo que corrija un bloque y no lo consigue (se
  degenera, o devuelve el mismo bloque), la app quitaba el boton
  "Continuar" y dejaba solo un aviso: "El modelo no ha conseguido corregir
  el codigo. Copia el bloque y corrigelo, o pide una version nueva". No
  habia forma de pedir la correccion otra vez. El usuario tuvo que
  **escribir a mano** "tu codigo presenta errores corrigelo" (esta en el
  export de chats de la QA). Ahora el intento fallido **cuenta** (el tope
  son los dos intentos de la E62) y el boton **se queda** mientras queden
  intentos, con un aviso que lo explica.

- **Un "<script>" (o un "<style>") SIN CERRAR no se avisaba**. El modelo
  entrego un fichero HTML con el "<script>" abierto: el JavaScript se come
  el resto del documento ("</body></html>" dentro del script) y el fichero
  **no funciona**. La app no se enteraba por dos motivos a la vez: la
  gramatica de HTML de tree-sitter marca un error que cubre el 100 % del
  bloque (y ese error se descarta como "desajuste de lenguaje"), y el
  codigo incrustado no se puede sacar (no hay etiqueta de cierre). Ahora se
  mira el **arbol**: la gramatica construye un nodo "script_element"
  cuando la etiqueta cierra, asi que una etiqueta suelta es una etiqueta
  sin cerrar. Sin falsos positivos: un "<script>" dentro de una cadena o de
  un comentario no es una etiqueta, y un fichero de JavaScript etiquetado
  como "```html" no tiene ninguna.

- **El mensaje que ve el usuario MIENTRAS el modelo escribe no era el
  mismo que el final**. El render troceado (el del streaming) y el render
  entero (el del final) se diferenciaban: cuando un bloque de codigo va
  seguido de texto sin linea en blanco, el marcador del bloque queda
  dentro de un parrafo y el "<div>" del bloque acaba DENTRO del "<p>"
  (HTML invalido): el navegador lo arregla cerrando el parrafo, y queda un
  "<p></p>" vacio delante del bloque. Medido con el texto real de la QA:
  379 103 caracteres en el render entero frente a 379 100 en el troceado
  (los 3 del "<p></p>"). Ahora el bloque se saca del parrafo y los dos
  renders dan **exactamente** lo mismo.

- **La marca de "la valla de markdown no cierra" se perdia**. Al reescribir
  la marca del bloque roto con el error del parser, se perdia el dato de
  "la valla no cierra" (el parser revisa el CONTENIDO del bloque: que este
  bien escrito no dice nada de la valla que lo envuelve). Con el aviso
  anterior (de la E72) funcionaba; con el error nuevo, el aviso de la
  valla se podia retirar. Ahora la marca se conserva.

Ademas, la ronda se ha replicado con los **prompts EXACTOS** de la QA (la
sala de expertos del "prince of persia", el simulador de tunel de viento y
la mejora de la propuesta con adjunto) en una E2E nueva
(`qa_real_prompts_e74.mjs`) y con los **modelos REALES** en la nube
(`tests/live/qa_real_prompts_e74.mjs`).

### 🐛 La ronda de QA del 09/12/2026, segunda vuelta y media (E73)

Los registros de la QA (`tmp_msn/logs_pruebas/`: el HAR, la consola del
navegador y los chats exportados) son de la ronda **posterior** a los
arreglos de la E72: la consola ya sale con `🌳 [Resaltado] 1 bloque(s)
repintado(s)`, o sea que el arreglo del repintado estaba instalado. Los
cinco bugs que quedaban:

- **Un "&" suelto en HTML se acusa como error de sintaxis** (y el boton
  "Continuar" que sale no lleva a ninguna parte). gemma4:31b-cloud entrego una
  calculadora CIENTIFICA CORRECTA; el parser acuso un error en la **linea
  137, columna 32**: era el "&" de `<h1>Calculadora Cientifica & Grafica</h1>`.
  Tree-sitter es mas estricto que el navegador (que lo trata como texto), y
  la app marcaba la respuesta como INCOMPLETA: el usuario pulso "Continuar"
  **siete veces seguidas** y el error no se movio nunca. Ahora un "&" que no
  abre una entidad **no se acusa** (una entidad VALIDA, `&amp;`, si se sigue
  accusing: el problema esta en otro sitio).

- **El boton "Continuar" pedia MAS PROSA en vez de la CORRECCION**. La rama
  de "devuelve el bloque corregido" (E62) era **CODIGO MUERTO**: `continuarRespuesta`
  borra `truncatedReason` antes de llamar a `continuarEnChat` (lo hizo la E38
  para no dejar un estado contradictorio), y `continuarEnChat` leia el motivo
  de ahi. El HAR lo confirma: el prompt que llego al modelo fue el de
  continuacion ("Debes CONTINUAR ese texto exactamente donde termina"), no el
  de correccion ("Tu trabajo es CORREGIRLO"). El modelo seguia escribiendo
  prosa ("el archivo `cientifica.html` esta listo para ser utilizado", siete
  veces seguidas) y el bloque roto se quedaba roto. Ahora el motivo y el
  bloque roto viajan en un **contexto** que `continuarRespuesta` pasa a
  `continuarEnChat`/`continuarEnSala`.

- **Una respuesta DEGENERADA se auto-continuaba en la sala**. En
  `continuarEnSala` el motivo "repetition" (degeneracion) se pisaba con
  "length" (presupuesto), y la app continuaba sola una respuesta en la que
  el modelo ya estaba en mal estado (minimax: "BALL-OBJEKT" x13, y la
  continuacion se degenero otra vez). Ahora el motivo lo trae la respuesta
  del modelo y la degeneracion NO se continua sola.

- **El analisis de sintaxis corria ANTES de quitar la cola degenerada**: el
  aviso y el bloque guardado hablaban de un codigo que ya no existia (63 676
  caracteres guardados frente a 27 715 en pantalla, y un error en una linea
  que ya no estaba). Ahora el parser espera a que la cola se quite y se
  vuelve a analizar el texto que el usuario ve.

- **El JavaScript dentro de un bloque "```html" NO se resaltaba**. La
  gramatica de HTML de tree-sitter trata el contenido de un `<script>` como
  texto plano: no captura nada dentro, asi que las palabras clave del
  JavaScript (que es el 80 % de una web) no se pintaban. Ahora el bloque se
  **parte en trozos** y cada trozo se resalta con el motor de SU lenguaje
  (html, javascript, css), como hacen Open WebUI y openclaw con su
  `ignoreIllegals`.

- **El "&" de ANIDAMIENTO de CSS tampoco es un error**. Misma familia que
  el "&" suelto del HTML: `.card { &:hover { ... } }` es una funcion estandar
  de los navegadores desde 2023, pero la gramatica de tree-sitter-css (mas
  antigua) lo marca como ERROR. La app acusaba un CSS CORRECTO y ofrecia un
  "Continuar" que no llevaba a ninguna parte.

Ademas, la ronda se ha replicado con los **prompts EXACTOS** de la QA
("elabora una calculadora cientifica que permita tambien hacer calculo
avanzada y graficos", la sala de expertos del juego de billar) en una E2E
nueva (`qa_real_prompts_e73.mjs`) y con los **modelos REALES** en la nube
(`tests/live/qa_real_prompts_e73.mjs`).

Y se anade una **guardia de falsos positivos** al grupo E73: 14
construcciones VALIDAS (HTML moderno, CSS con variables, JavaScript moderno,
TypeScript, Python 3.10, JSON, Go, Rust y Java) que el parser NO puede
acusar. Es la prueba que habria detectado toda esta familia de bugs.

### 🐛 La ronda de QA del 09/12/2026, segunda vuelta (E72)

Los mismos sintomas, con los arreglos de la primera vuelta ya instalados
(la consola muestra `🌳 [Resaltado] 1 bloque(s) repintado(s)`, o sea que
la QA ya tenia el arreglo del repintado). Los tres bugs que quedaban:

- **La sala NO cerraba el comentario de bloque abierto**: el cierre
  automatico estaba en `sanearYRepintar` (el camino con streaming) y la
  sala va por otro (`sendToAIWithoutStreaming`). Con el `/*` sin cerrar en
  el final, el **prefill de la continuacion terminaba dentro del
  comentario** y el modelo no sabia que continuar: se ponia a repetir la
  estructura (`── Entrada ─` x13, `════ RENDERIZADO` x13, `─ Plataformas
  móviles` x14) una y otra vez. Medido: **6 continuaciones seguidas**, con
  el prompt creciendo de 17 210 a 32 147 caracteres. Ahora el cierre se
  aplica en **los dos caminos**.

- **Una respuesta DEGENERADA se auto-continuaba**: al comprobar el corte
  por presupuesto *antes* que la degeneracion, la respuesta degenerada se
  marcaba como `"length"` (el motivo del corte por presupuesto) y la app
  la continuaba sola. Degenerarse no es "quedarse sin presupuesto": es
  que el modelo esta en mal estado, y seguir ahi solo lo empeora. Ahora
  la degeneracion se comprueba **antes** y se marca con su propio motivo
  (`"repetition"`), que la app **no** continua sola.

- **Un turno SIN respuesta (solo razonamiento) se quedaba sin salida**:
  el modelo se gaste todo el presupuesto pensando (68 652 caracteres de
  razonamiento y **0 de respuesta**) y el mensaje se quedaba con
  `truncated: false`: **sin boton "Continuar"**, sin forma de pedir la
  respuesta. Ademas el razonamiento se copiaba al CONTENIDO (68 000
  caracteres donde el usuario esperaba la respuesta), asi que el bloque
  de codigo que el modelo deliveria no aparecia por ningun lado ("se
  pintaba en el chat, pero luego desaparecia").
  Ahora el razonamiento **se queda en su bloque plegable** (donde el
  usuario lo vio crecer) y el mensaje se marca como incompleto, para que
  aparezca el boton "Continuar".

### 🐛 Los bugs de la ronda de QA del 09/12/2026 (E72)

Todos con modelos **solo en la nube** (minimax-m3.1-flash:cloud y
gemma4:31b-cloud), en chats individuales y en sala de expertos.

- **La respuesta "desaparecía" y las palabras clave no se pintaban**: cuando
  llegaba el motor de resaltado (tree-sitter o shiki), la app **rehacía el
  chat entero** (lo vaciaba con `innerHTML = ""` y lo reconstruía). Eso pasaba
  **una vez por motor** (medido: 10 repintados en un chat de 12 mensajes),
  con lo que el chat se veía vacío mientras se reconstruía (el navegador no
  pinta hasta que el JS termina), el hilo principal se bloqueaba (hasta
  539 ms) y el bloque podía quedarse con el resaltado viejo.
  **Ahora se re-resaltan SOLO los bloques de código cuyo lenguaje acaba de
  obtener su motor**, en su sitio, sin tocar el chat.

- **El comentario de bloque que el modelo deja abierto**: el modelo entregaba
  un fichero JavaScript con un `/*` sin cerrar (y la valla de markdown
  abierta). Eso hacía tres cosas:
  1. el historial quedaba mal formado (el mensaje del usuario quedaba
     **dentro** del comentario del modelo);
  2. el modelo **reescribía el fichero entero** desde el principio (medido:
     el segundo mensaje era un 97,8 % igual al primero) y volvía a terminar
     con el comentario abierto;
  3. el fichero descargado **no compilaba**.
  **Ahora la app cierra el comentario automáticamente** (es el mismo criterio
  que ya se aplicaba con las vallas de markdown) y se le dice al modelo que
  no lo vuelva a abrir.

- **El parser de sintaxis revocaba el aviso de "el bloque no cierra"**: el
  parser revisa el **contenido** del bloque, no si la valla que lo envuelve
  está cerrada. Con la valla abierta, el bloque "no tenía error de
  sintaxis" → el parser retiraba el aviso → **el botón «Continuar» no
  aparecía** y el usuario tenía que escribir a mano el mensaje de
  continuación (que es lo que pasó: "tu respuesta no ha entregado tu código
  completo"). **Ahora el parser no puede retirar ese aviso.**

- **«Continuar» pedía seguir escribiendo cuando lo que faltaba era un
  arreglo**: "el bloque está abierto" solo significa "el modelo se cortó
  dentro" si el corte fue por el **presupuesto**. Si el modelo terminó
  bien (`done_reason: stop`) y dejó el bloque abierto, el código está mal
  terminado: ahora se le pide el **bloque corregido** (una iteración en vez
  de varias).

### 🎨 Resaltado de sintaxis (E72)

- **El resaltado pasa a tener tres motores, y usa el mejor para cada
  bloque**: `tree-sitter` (el motor de **Zed**) para los 31 lenguajes que
  tienen gramática, `shiki` (las gramáticas de **TextMate**, las mismas de
  VS Code) para los ~185 restantes, y `highlight.js` como último recurso.
  Lo que pedía la QA («resaltar sus palabras clave… como lo hace zed») era
  justo lo que el resaltado por regex no podía dar.

- **Las palabras clave se resaltan de verdad**. Antes, con `highlight.js`,
  `const` y un identificador parecido se veían igual.

- **Las consultas de resaltado de tree-sitter** (las de Neovim, que no
  vienen en ningún paquete de npm) se vendorizan en
  `vendor/tree-sitter/queries/`, **con la herencia ya resuelta** y
  traducidas al runtime del navegador:

  - `#lua-match?` se traduce a `#match?` (el runtime del navegador
    compila `#lua-match?` pero **no lo evalúa**: el patrón capturaba de
    más, marcando como «tipo» cualquier identificador), convirtiendo el
    patrón de Lua a regex.

  - El podador de consultas se reescribió: el anterior solo seguía los
    paréntesis, así que perdía el nombre de la captura (`@keyword` se
    quedaba sin `@`) y **no veía las alternancias de primer nivel**, que
    es exactamente como Neovim escribe las palabras clave. El resultado
    era que el resaltado no tenía ni una palabra clave.

  - Las 31 consultas **compilan enteras** contra las gramáticas de la app.

- **Shiki vendorizado para trabajar sin internet** (8 MB): se baja el
  paquete completo de npm, se resuelven las versiones por sus propias
  dependencias y **se reescriben los especificadores «pelados»**
  (`@shikijs/core`, `hast-util-to-html`…) a rutas locales, porque el
  navegador no los resuelve y la app no tiene «import map». Se usa el
  motor de regex de JavaScript, así que no hace falta el WASM de
  Oniguruma (456 KB).

- **Se carga en segundo plano**: el primer pintado usa el resaltado que ya
  está; cuando el motor bueno llega, el chat se repinta solo. Es el mismo
  patrón que ya usaba la app para los lenguajes de `highlight.js`.

- **La comprobación de sintaxis y el resaltado usan el mismo motor**: si
  el código está mal, el aviso y el resaltado coinciden.

- **El servidor de Python sirve los módulos de ES** (`tools/server.py`): los
  ficheros `.mjs` (los de shiki) se mandaban con el tipo que saliera de
  la tabla `mimetypes` de Python, que **no tiene `.mjs` hasta la versión
  3.12**. La imagen de Docker usa Python 3.11 y en Windows no existe
  `/etc/mime.types`, así que el navegador habría rechazado el módulo
  («Expected a JavaScript module script but the server responded with a
  MIME type of application/octet-stream») y el resaltado no habría
  funcionado en esas instalaciones. Ahora el tipo se declara a mano.

- **Hoja de ruta**: **CodeMirror 6** en los bloques de código (un editor de
  verdad, con números de línea y edición). Queda para una versión
  posterior: es un *editor*, no un resaltador, y necesita un `EditorView`
  por bloque con su ciclo de vida (sobre todo mientras el modelo escribe).

### 📚 Documentación

- **`AGENTS.md`: las reglas permanentes, ahora versionadas en el
  repositorio**. Hasta ahora vivían solo en la conversación: se perdían al
  compactar la sesión o al retomar el proyecto otro agente. Ahora están en un
  fichero del repo, con el **porqué** de cada una:
  - las reglas de git (solo commits locales, nunca push, formato del
    mensaje);
  - la app y su entorno (sin npm ni build, `vendor/` versionado, la app
    tiene que funcionar **sin internet**);
  - los **tres escenarios de ejecución** (local, nube y mixto) y por qué las
    restricciones de contexto **no** son las mismas en cada uno;
  - cómo se escriben las pruebas: los extractores válidos
    (`extraer_metodo.js`, `qa_helpers.js`), por qué **no** se pueden contar
    llaves a mano, por qué los métodos nuevos deben ser defensivos y por qué
    un método de clase sin usar es código muerto;
  - las cuatro reglas de implementación que han generado los bugs más
    caros: no borrar lo que el usuario ya tiene en pantalla, no dar falsos
    positivos con un detector, medir el coste de render en el navegador real
    y no inventar cifras;
  - el **ciclo de trabajo de una ronda** (reproducir antes de arreglar, la
    suite dos veces, el servidor de E2E que se muere solo, la revisión
    desde contexto fresco, la limpieza del entorno);
  - cómo leer los registros de la QA (qué mira cada fichero) y la regla de
    que una afirmación sobre un bug necesita evidencia.

- **`tools/revisar_codigo.js`: la revisión desde contexto fresco** (la
  técnica más transferible del estudio de ECC). Quien escribe el código y
  quien lo revisa en el mismo contexto tiene un **sesgo**: ya se sabe lo que
  se quiso hacer y se lee como se quiso hacer. En la ronda E69 el agente
  introdujo **dos regresiones propias** y las detectó porque **los tests
  fallaron**, no porque las viera.

  El revisor lee el cambio sin ese contexto (solo el diff, el código
  alrededor y las reglas del repo) y comprueba lo **verificable**: que las
  variables de los métodos tocados estén declaradas, que las llamadas a
  métodos nuevos sean defensivas, que no haya referencias cruzadas nuevas,
  que las cifras del README cuadren y que ningún comentario tenga llaves
  desequilibradas.

  **Verificado contra el bug real de la ronda E69**: con el `index`
  indefinido en `createAndAppendMessageElement` lo detecta; sin él, da un
  veredicto limpio. No juzga el estilo ni la arquitectura (eso no se puede
  automatizar y aquí solo daría ruido) y **una revisión con cero hallazgos
  es un resultado válido**: no se inventa ninguno para justificar la
  invocación.

  Está integrado en `tests/run.sh`: se ejecuta en cada ronda.

  Se añade también `tools/actualizar_cifras_readme.js` (actualiza las
  cifras de líneas del README de una vez) y `tools/revisar_caracteres.js`
  (comprueba que un Markdown solo tiene caracteres del español: varios
  caracteres de otros alfabetos se colaron al escribir y pasaron
  desapercibidos).

### 🐛 Corregido

- **Un byte NUL dentro de `msn-ai.js`**. El separador de la clave de cache del
  markdown (para que el mismo texto con distinta peticion de nombre de
  fichero de un HTML distinto) estaba escrito como un **NUL literal**
  (`\0`) dentro del fichero, no como el escape `\u0000`. Con el byte
  dentro, `grep` y `git diff` trataban `msn-ai.js` como un fichero
  **binario**: no se podia buscar en el, ni ver el diff, ni revisarlo con
  normalidad.

- **`soloNube` se usaba sin estar declarado** (en `updateReasoningEffortUI`).
  Era una variable de **otro** metodo: con `getRoomScenario` montado la rama
  no se llegaba a ejecutar, pero en las pruebas que montan los metodos
  **aislados** (sin el) saltaba un `ReferenceError`. Ahora el escenario se
  calcula con la misma funcion que en el resto de la app, con su alternativa
  (`getEscenarioDeSala`) por si el metodo principal no esta. Lo encontro el
  analizador de ambito nuevo (ver mas abajo).

- **La ronda de QA del 08/12/2026 (todo con modelos LLM en la nube)**. De los
  25 turnos del registro, la app fallaba en siete puntos:

  - **La app se colgaba al anadir un mensaje**: un `ReferenceError: index is
    not defined` en `createAndAppendMessageElement` (se usaba `index` en vez
    del parametro `messageIndex`). La excepcion interrumpia la ronda
    **antes de que los participientes dijeran nada**: la sala se quedaba
    sin respuesta y el usuario creia que el modelo no contestaba.
  - **Las rachas degeneradas no se detectaban**: el detector exigia
    repeticiones separadas por **espacio**, asi que no pillaba las rachas
    reales de la ronda («code present,» x1 439 = 21 KB de basura guardada sin
    marcar; «invokeinvoke» x524). Ahora se comparan **tokens completos**
    (palabras con sus numeros y sus signos), de modo que una racha se
    detecta y **el codigo legitimo no se confunde con ella** (el codigo de un
    juego con 1 200 lineas «ctx.lineTo(N, M);» repite el par de palabras
    «ctx lineTo» cientos de veces: comparar solo las palabras recortaba la
    respuesta y el mensaje se quedaba con 273 caracteres).
  - **Al continuar una respuesta, se perdia lo ya escrito**: una racha
    detectada en el texto **previo** (que el usuario ya tenia en pantalla)
    hacia que el corte se aplicara desde el principio de esa racha y el
    mensaje se quedara con 40 caracteres en vez de 126 000. Ahora el corte
    solo afecta a lo que el modelo escribe AHORA: lo ya escrito nunca se
    borra (principio de E64).
  - **El chat individual no pedia el idioma**: en la sala el prompt de
    fabrica dice «Responde en español», pero en el chat individual no habia
    NADA (el modelo contestaba en ingles). Ahora la instruccion de idioma se
    antepone al prompt del chat individual, en el idioma de la interfaz.
  - **El prefijo de atribucion ajeno se limpiaba solo al principio del
    mensaje**: un turno entero de otro participante insertado a MITAD
    sobrevivia y el usuario lo leia como si el modelo hubiera hablado por
    el otro.
  - **El marcador interno** («[codigo js: 180 lineas, 6200 caracteres]»)
    podia guardarse como contenido: un modelo que lo imitaba entregaba su
    codigo como marcador y el usuario leia el marcador en vez del codigo.
  - **El nombre del fichero descargado no era el que pidio el usuario**:
    se pedia «prince.html» y se descargaba «index-3.html». Ahora se mira
    tambien el mensaje del usuario.

- **El app se congelaba con una respuesta larga** (E69). Medido en el
  navegador real: `hljs.highlight(33 406 chars)` tardaba **78 ms** y el
  layout del HTML resultante otros **116 ms**: **194 ms por frame**, porque
  el bloque que CRECE no se puede cachear por contenido. Ahora se reaprovecha
  el resaltado del **prefijo** ya conocido (el patron de deepseek-harness) y
  solo se escapa la cola nueva: el frame baja de 194 ms a **0-1 ms**,
  conservando el resaltado y el texto exacto.

### ✨ Añadido

- **El analizador de ambito con tree-sitter** (`tools/ambito_js.js`, E71). La
  comprobacion que atrapa el bug de la ronda E69 («`index`» en vez de
  «`messageIndex`», un `ReferenceError` que abortaba la ronda) se hacia con
  **expresiones regulares** que limpiaban las cadenas y los comentarios a
  mano. Eso daba **dos falsos positivos**:

  - la `n` de una expresion regular (`/\r\n?/g`) parecia una variable sin
    declarar;
  - el `err` de un `.catch((err) => { ... })` parecia no estar declarado (los
    parentesis anidados rompen el regex de los parametros de flecha).

  Un revisor que avisa de errores que **no existen** deja de ser creible: es
  la forma mas rapida de que nadie lo lea. Ahora el ambito se **PARSEA** con
  tree-sitter (el mismo motor que usa el editor Zed, que ya estaba
  versionado en `vendor/`): se sabe exactamente que es una cadena, un
  comentario, una expresion regular o un identificador, y el ambito sale del
  arbol y no de contar llaves.

  Con el parser se han encontrado ademas **cero** identificadores sin
  declarar en las 34 000+ lineas de `msn-ai.js`, y el **unico** que habia
  (`soloNube`, que se usaba sin declarar en `updateReasoningEffortUI`) es un
  **bug real** de la app que ya esta corregido.

  Ademas, la comprobacion de las traducciones ya **no** prohibe tocar
  `lang/` (eso rechazaba cambios legitimos: anadir una clave nueva en los 22
  idiomas): ahora comprueba la invariante real, que los 22 idiomas tengan
  las mismas claves que el espanol.

  El grupo nuevo es el **84/85** de la suite (`tests/unit/test_ambito_js.js`).

- **La app ya no se congela con una respuesta larga (E67)**. La ronda de QA
  del 04/12/2026 (todo con modelos LLM **en la nube**) reporto que «la APP se
  congeló en 2 oportunidades, se tuvo que detener el servidor, y aún así no se
  recuperó el APP» (colgaba cuando el `gpt-oss:120b-cloud` respondía).
  - **La causa** (medida en el navegador real, fase por fase) NO era el
    render: era la **búsqueda de nombres de fichero**. La regex
    `/([A-Za-z0-9_][A-Za-z0-9_.\-]*\.[A-Za-z0-9]{1,6})\b/g` es **O(n²)**
    con una linea larga: el `[A-Za-z0-9_.\-]*` greedy se come la linea
    entera y luego retrocede **posición a posición** buscando el punto que no
    está. Con una linea de 280 000 chars (un audio en base64) tardaba **105
    segundos**:
    - 10 000 chars → 137 ms
    - 40 000 chars → 2 219 ms
    - 80 000 chars → 8 875 ms
    - 280 000 chars → **105 000 ms**
    - Con el nombre limitado a 64 caracteres (un nombre de fichero no pasa
      de 64): **94 ms**
    - El mensaje completo tardaba **218 451 ms** en formatearse (lo que dice
      el log de la QA: «Formato lento en mensaje 5: 218451.20ms para 336310
      caracteres»). Ahora tarda **196 ms**: **1 100 veces más rápido**.
  - **Las estadísticas de generación ya no van dentro del texto.** 6 de los 30
    mensajes de IA del export de la QA tenían el pie «📊 Estadísticas de
    generación: ...» pegado al final del **contenido**: el usuario lo veía
    dentro de su respuesta, estaba en el fichero descargado y en el export, y
    en el mensaje grande acababa **dentro** del bloque de codigo sin cerrar.
    Ahora van a un campo aparte (`stats`), que la interfaz pinta en su sitio.
  - **Un bloque de codigo SIN CERRAR ahora se detecta.** El detector solo
    miraba los bloques **cerrados** (el regex exigia la valla de cierre), asi
    que un bloque abierto se escapaba: el mensaje **no** estaba marcado como
    incompleto, el usuario no recibia el aviso de «Continuar» y el fichero
    descargado no funcionaba. Ahora se detecta (sin falsos positivos).
  - Además, el **botón «Descargar todo»** llevaba los bloques del *trozo* y
    no los del *mensaje* (con el troceo, un mensaje con 2 bloques de codigo
    perdia el segundo en la descarga).

- **La sala de expertos continúa sola las respuestas cortadas** (E65).
  La continuación automática (E58) solo se llamaba desde el chat individual:
  en la sala **no se llamaba nunca** (0 apariciones de «🔄 [Auto-continuar]»
  en el registro de 847 líneas de la QA del 04/12/2026). Medido en esa
  ronda: en una sala de expertos **cloud** los **tres** participantes se
  cortaron por el presupuesto y el usuario tuvo que pulsar «Continuar» a
  mano en cada uno (tres clics para una sola ronda). Ahora la sala
  continúa sola las respuestas que se cortaron, **al final de la ronda** y
  **de una en una** (durante la ronda el chat está «ocupado» y dos
  participantes en paralelo se pisarían). Solo afecta a los modelos de
  nube: en un local la continuación puede tardar minutos y decide el
  usuario.

- **Las pruebas se adaptan a la evidencia de cada ronda de QA** (E63).
  `tmp_msn/` es una carpeta **temporal**: no se versiona y sus ficheros se
  borran y se sustituyen en cada ronda de pruebas del equipo de QA. Varias
  pruebas apuntaban a ficheros concretos (`msn-ai-chats-2026-12-02.json`,
  `mario-2.html`, `har.har`) y dos E2E tenían incluso una **ruta absoluta** a la
  carpeta de un usuario. En cuanto la QA cambiaba sus ficheros, esas pruebas
  dejaban de comprobar nada (en silencio) o fallaban sin motivo.
  Ahora hay un **descubridor** (`tests/unit/evidencia_qa.js`) que encuentra en
  cada ronda el export de chats más reciente, el HAR más reciente y los
  ficheros de código que se descargó el usuario; y las comprobaciones se
  hicieron **invariantes** (valen para cualquier ronda) en vez de cifras
  fijas. Si no hay evidencia, la comprobación **se salta con un aviso**: no
  falla. Lo vigila el grupo E63.

- **El botón «Continuar» sabe si lo que falta es texto o un ARREGLO**
  (E62). El botón pedía siempre «continúa tu respuesta donde se cortó», pero
  cuando lo que faltaba no era texto sino una **corrección** (un bloque de
  código CERRADO con un error de sintaxis en medio), continuar no arreglaba
  nada: el modelo seguía escribiendo prosa, el bloque roto se quedaba roto y
  el botón se quedaba **pegado** con el aviso «El código entregado tiene un
  error de sintaxis (línea 331, columna 5)». La QA lo pulsó **ocho veces
  seguidas** (el mensaje pasó de 28 310 a 85 562 caracteres). Ahora, cuando
  lo que falta es un arreglo, la app le pide al modelo **el bloque
  corregido** (con el bloque roto dentro y la línea y la columna del error)
  y **sustituye** el bloque roto por el corregido. Si el modelo no corrige,
  o el código corregido sigue roto, el botón **deja de ofrecerse** y se
  avisa al usuario: no hay bucles de pulsaciones. Funciona igual en el chat
  individual y en la sala de expertos.

- **Un extractor de código COMPARTIDO para las pruebas (E61)** y un test que
  lo vigila. La suite sacaba el texto de los métodos de `msn-ai.js` contando
  llaves a pelo, y ese contador ve las llaves de los comentarios, de las
  cadenas y de las expresiones regulares: cuando se equivoca, el test
  comprueba otro código (falla sin que nadie haya tocado nada, o peor,
  pasa sin comprobar lo que debe). Pasó dos veces el 03/12/2026: un
  comentario con una llave suelta hizo fallar **cuatro** grupos de pruebas a
  la vez, y un acento grave dentro de una expresión regular se comió el
  resto del fichero. Ahora hay `tests/unit/extraer_metodo.js` (que salta
  comentarios, cadenas, plantillas y regexes) y un test que comprueba que
  ningún comentario tiene llaves desequilibradas, que el extractor
  compartido funciona con todos los métodos y que ningún test débil extraiga
  un método frágil. Las 10 minas que había en el código ya están
  arregladas.

- **El fragmento final en otro idioma se limpia** (E60). A veces el modelo
  suelta al final una frase en otro idioma que se le ha escapado del
  razonamiento: en la sala de expertos, la respuesta de minimax terminaba con
  una línea en inglés (« hopefully the simulator will fulfill the requested
  functionality.») que no era parte de la respuesta. Ahora se quita, pero
  solo si la cola no tiene ni una palabra en español, tiene varias en
  inglés, y el resto de la respuesta es claramente español: una respuesta
  que el usuario pidió en inglés no se toca.

- **Una herramienta de QA para reproducir la costura**:
  `node tools/qa_comprobar_cositura.js` toma el fichero que descargó la QA
  (con la costura rota), le aplica la unión corregida y comprueba que su
  JavaScript compila.

- **El chat individual ya quita el texto que el modelo repite al continuar**
  (E60). Este era el motivo de que el usuario tuviera que pedir «Continuar»
  varias veces seguidas en las salas individuales y de que el código
  descargado no funcionara: al continuar, el modelo repite el final de lo
  que ya había escrito y la app lo concatenaba a pelo. La línea quedaba
  partida — «ctx.fillRect(x + 11, y +.fillRect(x + 11, y + 9, 4, 5);» — y el
  JavaScript no compilaba. De los once ficheros que descargó la QA, dos no
  compilaban por esto. La sala lo tenía bien; el chat individual no. Ahora
  los dos quitan el solape, y el texto repetido no llega a verse (el
  principio del fragmento se retiene hasta que se sabe si lo repite).

- **El parser ve el JavaScript y el CSS que hay dentro de un bloque HTML**
  (E60). El parser de HTML da un error que cubre todo el bloque (el código
  de un `<script>` no es HTML) y la app lo descartaba como «desajuste de
  lenguaje»: una llave de cierre que faltara dentro del `<script>` no se
  avisaba y el usuario se bajaba un fichero roto sin ninguna pista. Ahora
  el JavaScript de dentro se analiza con su gramática y el aviso dice la
  línea y la columna exactas.

- **El registro de consola dice el motivo real del corte** (E60). Antes
  ponía siempre «se agotó el presupuesto de generación», incluso cuando el
  motivo era el código incompleto (el modelo había terminado bien). Quien
  leía el registro se llevaba una conclusión equivocada.

- **Menos bloqueos de la interfaz** (E60). Al enviar un mensaje se
  rehacía el chat entero **dos veces** seguidas, y los mensajes que no
  habían cambiado se reconstruían desde cero. Medido en los registros de la
  QA: 68 renders completos sumaban 5,8 segundos de hilo principal
  bloqueado (máximo: 506 ms de golpe). Ahora se renderiza una vez y los
  mensajes que no han cambiado reutilizan su nodo.

- **Al arrancar se imprime el informe del hardware y del sistema operativo**
  (E59). QA lo pide para poder adjuntarlo a los reportes de error: sin él no
  hay forma de saber si un fallo es del equipo (sin RAM, sin GPU, Ollama yendo
  por CPU, el disco casi lleno) o de la app. Al arrancar (`./start.sh --auto`
  en Windows, macOS o Linux) sale un bloque con el sistema, la CPU, la
  memoria (total, usada, disponible y swap), la GPU, el disco, la red y el
  software (Node, Python, Ollama y los modelos que están cargados en RAM, con
  la RAM que ocupan). Se guarda una copia en `tmp_msn/informe-entorno.txt`.
  Hay un script para macOS/Linux (`tools/informe_entorno.sh`) y otro para
  Windows (`tools/informe_entorno.ps1`), y **nunca detienen el arranque**: si
  un dato no se puede leer, esa línea se omite. También sale en la edición
  **Docker** (que avisa de que, dentro del contenedor, la RAM y la CPU son
  las del contenedor y no las del equipo: lo que manda es el `memory:` del
  `docker-compose.yml`).

- **La imagen de Docker incluye las librerias del proyecto.** El
  `.dockerignore` excluia los `.gz` (los datos del idioma del OCR, que son
  `.gz`): en la imagen, el OCR no tendria datos. Ahora entran. Y hay una
  herramienta nueva (`tests/tools/verificar_dockerignore.py`) que comprueba
  que TODO lo critico entra en la imagen (los ficheros existen de verdad y
  ningun patron los deja fuera) y que lo que no debe entrar (`.env`,
  `tmp_msn/`, `.git/`, los repositorios de referencia) sigue fuera.
  Como el daemon de Docker no se puede ejecutar en una maquina sin
  Docker, la comprobacion simula su logica de patrones.

- **La continuacion automatica encadena hasta 3 veces (E58).** La
  continuacion automatica de la respuesta cortada (que se anadio en esta
  misma ronda) ahora continua sola hasta 3 veces seguidas, mientras el modelo
  siga avanzando. Si el modelo deja de traer texto, se para y el boton
  "Continuar" queda disponible. Asi, en el caso real de la QA (el modelo
  entregando un fichero de 37 000 caracteres: 8 000 -> 24 000 -> 72 000
  tokens), el usuario no pulsa nada.

- **En la nube NO se recorta el presupuesto, y el tiempo de espera es de
  INACTIVIDAD (E66).** Tres cosas, todas por el mismo motivo: **un modelo en
  la nube no corre en esta maquina**, asi que los limites de hardware local
  (RAM, CPU) no se le pueden aplicar.
  - **Sin recorte.** El techo cloud era `maxTokens` × 2 (8 000 con el valor por
    defecto). Ese ajuste es un limite de HARDWARE (en un local lento, 32 000
    tokens son 2 200 s de espera) y se estaba aplicando a modelos que **no
    corrian aqui**: con un modelo de nube que declara 131 072 de contexto, la
    respuesta se cortaba a los 8 000 tokens y el usuario tenia que pulsar
    «Continuar» una y otra vez (medido el 04/12/2026 en la sala de expertos
    cloud: los tres participantes se cortaron y hubo tres pulsaciones en una
    sola ronda). Ahora, en la nube, el techo es **el contexto que declara el
    proveedor** y el `num_predict` **NO SE MANDA**: lo pone el API de Ollama
    (`DefaultOptions()` lo deja en `-1`) y es el **proveedor** el que impone
    su limite real, que es **POR MODELO**. Aplica igual al chat individual y
    a la sala, **también en los reintentos**.
    - Medido el 04/12/2026 contra el proxy de Ollama Cloud: `num_predict: -1`
      responde HTTP 400 («max_tokens must be positive, got: -1»), y `0` igual.
      Con el contexto declarado del minimax (1 000 000) responde HTTP 400
      («exceeds model's maximum output tokens (131072) for model
      gpt-oss:120b»): el limite lo impone el proveedor y es por modelo (en el
      codigo de Ollama, `MaxOutputTokens`, en cmd/launch/models.go:
      kimi-k2.6 262 144, qwen3.5 32 768, glm-5.1 131 072, minimax-m2.7
      128 000). Los tres modelos que se probaron en la QA coinciden en
      131 072 **por casualidad**: ese numero no era una norma y la app no
      puede inventarlo.
    - Omitir la opción es además **mejor** que mandarle un tope grande: el
      proxy NO desplaza el contexto y la respuesta conserva el principio del
      prompt (medido: con `num_predict: 1024` el modelo se quedaba corto y
      no llegaba; omitiendo, la respuesta llegó completa).
  - **El tiempo de espera es de INACTIVIDAD, no un tope total.** Un modelo en
    la nube **siempre** responde: primero con su razonamiento y luego con su
    respuesta. Lo que hay que detectar es que **no llegue NADA**. Con un tope
    total, una respuesta larga se cortaba a mitad y el usuario la perdia.
    Ahora hay un **reloj de inactividad** (10 min sin que llegue ni una letra)
    que se reinicia con cada trozo recibido: si el modelo esta escribiendo, la
    respuesta **nunca** se corta. Es el mismo patron que usa Open WebUI
    (`sock_read` en `backend/open_webui/utils/session_pool.py`). En los
    locales se mantiene el calculo por velocidad (ahi el limite es fisico).
  - **El aviso de espera es CALCULADO en los dos casos.** El calculo de
    minutos no se cumplia porque usaba el **tope** (131 072 tokens) y de ahi
    salian los «12 minutos» que la QA vio con respuestas de 20 segundos. Sin
    el tope en la ecuacion, y con la velocidad **medida** del modelo (la app
    mide la de los de nube tambien), el calculo vuelve a ser cierto: el aviso
    vuelve a **llevar cantidad**. Y cuando **no** hay mediciones (el primer
    turno de un modelo), no se inventa ninguna: se dice el maximo real de
    espera o el aviso generico.
  - Los **locales** conservan su recorte (ahi el tiempo de espera en CPU es el
    cuello de botella) y las **salas mixtas** tambien: el historial es
    compartido y tiene que caber en el mas pequeno. Las **salas solo-nube**
    tampoco tienen recorte.
  - **La app sabe en que escenario esta** (E66). Las decisiones (presupuesto,
    contexto, tiempo de espera, reparto de RAM, modo debate) estaban
    repartidas por el codigo, cada una con su propio criterio, y por eso una
    sala **mixta** se podia llegar a tratar como local en un sitio y como nube
    en otro. Ahora hay **una sola clasificacion** (`getRoomScenario`, con tres
    estados: `cloud`, `mixed`, `local`) que decide en un solo sitio, y el
    **modal de crear la sala le dice al usuario en que escenario esta** (con
    las 5 claves nuevas en los 22 idiomas), para que entienda por que su
    sala recorta el contexto (y por que una sala con los mismos modelos en la
    nube no lo hace).
    - La sala **mixta** es la que antes se confundia: ahora el cloud de una
      sala mixta **si** se recorta (el historial compartido lo manda el local
      mas pequeno: si no, los participantes no verian lo mismo).
  - De paso, el razonamiento ya no se desactiva solo en la nube: se compara el
    **trabajo real** del modelo (lo medido, o su ajuste de Ajustes) y no el
    tope del proveedor (comparar el tope hacia que «131 072 tokens son
    3277 s y no cabe» apagase el razonamiento en modelos que responden en 50 s).

- **Ronda de QA sobre los registros del 04/12/2026 (E65).** Cuatro fallos
  en la app y uno de fondo, encontrados leyendo la consola del navegador
  (847 líneas), el HAR (208 entradas) y el export de la sala:
  - **El nivel de razonamiento desconocido se veía como una CLAVE CRUDA.**
    El servidor puede informar niveles que la app no conocía (`xhigh`,
    `minimal`, `ultra`) y el desplegable enseñaba
    `settings.reasoning_effort_xhigh_short` en vez de un nombre. Ahora hay
    un helper (`etiquetaNivelRazonamiento`) que usa la traducción si la hay
    y, si no, el nombre del nivel; y las tres tradiciones nuevas están en
    los **22 idiomas**.
  - **Pulsar STOP en la sala acababa en un error.** El modelo se había
    comido todo el presupuesto razonando, la app decidió reintentar sin
    razonamiento, el usuario pulsó el botón rojo **en ese momento** y la
    app mandó otra petición (que también se abortaba) mostrando «HTTP 200:
    empty response». Ahora, antes de reintentar, se comprueba si el usuario
    paró: si es así, se aborta como cancelación (sin error en el chat).
  - **El render era lentísimo y congelaba la app.** «RENDER TOTAL MUY
    LENTO: 509.70 ms - ESTE ES EL PROBLEMA» y el hilo principal bloqueado
    696 ms con 14 mensajes: el navegador hacía un layout **por mensaje**.
    Ahora los mensajes se montan en un fragmento y se insertan **de una
    vez** (un solo layout).
  - **«Limpiar chat» vaciaba la conversación sin preguntar.** Es un clic
    destructivo y no se puede deshacer: el usuario lo pulsó en tres chats
    de la ronda del 04/12/2026 y perdió el contenido (los tres chats
    salieron vacíos en la exportación). Ahora **pide confirmación** (con su
    clave en los 22 idiomas), como el resto de acciones destructivas.
  - **En la nube el primer intento se pedía con 512 tokens y se cortaba**
    (el fallo de fondo). El presupuesto se dimensionaba a la baja con la
    medición de una ronda anterior MUY corta (74 de razonamiento + 69 de
    respuesta), así que los tres participantes de la sala cloud se cortaron
    y el usuario tuvo que pulsar «Continuar» tres veces. En la nube,
    `num_predict` es un **máximo**: pedir de más no cuesta nada (no hay RAM
    local ni cuello de botella de CPU) y pedir de menos obliga a repetir
    (que es lo que cuesta tiempo y dinero). Ahora el primer intento en la
    nube pide el **techo completo**; en los locales se conserva el
    dimensionado optimista (ahí pedir más son más minutos de espera).
  - **Cinco E2E median cosas que dependen del equipo donde se ejecutan.**
    No era la app: los E2E usaban «el primer modelo disponible» (que en una
    máquina con modelos cloud instalados es uno de nube) y esperaban «el
    último mensaje tiene contenido» (que se cumple con el mensaje del
    usuario, antes de que llegue la respuesta). Con la continuación
    automática en la nube, esa espera medía antes de tiempo. Ahora los E2E
    son **deterministas**: desactivan solo la continuación automática
    cuando miden la ruta manual, esperan a la **respuesta del
    participante** (no a un mensaje cualquiera) y fijan el contexto cuando
    la comprobación es sobre el tamaño del prompt.

- **Ronda de QA sobre los registros del 03/12/2026 (E58).** Dos E2E
  nuevas que reproducen lo que hicieron la QA y buscan problemas del mismo
  tipo: la sala con dos participantes cloud y codigo con errores a proposito
  (sin avisos, sin bucles de "Continuar"), el chat individual con un
  fichero de 30 000 caracteres (se entrega entero y con el bloque cerrado),
  el aviso de espera con un modelo ya medido (usa el tiempo esperado), la
  coherencia de lo que entrega el modelo (la atribucion ajena se convierte
  en mencion) y el almacenamiento (ningun mensaje guarda un texto gigante).

- **Correcciones de la ronda de QA del 03/12/2026 (E58).**
  - **El codigo roto A PROPOSITO ya no se avisa.** En la sala de expertos
    el usuario pidio "ejemplos de errores de sintaxis" y "una calculadora
    pero que el codigo tenga errores": los dos participantes deliverieron
    codigo roto a proposito, la app lo detecto (bien) pero marco los
    mensajes como incompletos y ofrecio "Continuar". El usuario lo pulso
    seis veces seguidas (un bucle). Ahora la app mira lo que pediste: si
    pediste codigo con errores, no hay nada que avisar ni que continuar.
  - **El aviso de espera dice el tiempo ESPERADO, no el maximo.** Decia
    "puede tardar unos 12 minutos" en modelos cloud que respondian en 20
    segundos (el 12 era el tope de espera, no la prediccion). Ahora dice
    "unos 40 segundos" cuando ya se sabe la velocidad del modelo, y "hasta
    N minutos" solo cuando todavia no se sabe (el primer turno).
  - **La respuesta cortada se continua sola (una vez, solo en la nube).**
    La QA tuvo que pulsar "Continuar" varias veces seguidas en los chats
    individuales (el modelo entrega un fichero largo y se queda sin
    presupuesto a mitad). Con la continuacion automatica, el usuario
    recibe la respuesta completa sin clics; si vuelve a cortarse, el boton
    sigue ahi.
  - **El chat individual cuenta las continuaciones** (como la sala), asi
    que el usuario y la exportacion saben cuantas hubo.
  - **El texto analizado ya no se guarda en el mensaje.** Se guardaba
    entero en cada mensaje (el campo "_analisisSintaxisTexto"): doblaba el
    tamano del chats.json y de las exportaciones. Ahora su huella va en una
    tabla WeakMap, que no se serializa.
  - **El aviso del parser ya no dice "ERROR no es valido"** (el nodo
    generico de tree-sitter no dice nada): dice la linea y la columna.
  - **La heuristica de "desajuste de lenguaje" era demasiado agresiva:**
    descartaba errores REALES en bloques cortos (un 30 % del bloque). Ahora
    solo se descarta lo que el parser no entiende desde la primera
    construccion (un "```js" a un fichero de Python).

- **34 gramáticas de sintaxis en vez de 16 (E58).** El set de VS Code
  (las gramáticas que usa Zed) solo tiene 16, y el runtime tree-sitter
  moderno (0.27) NO carga el otro set de gramáticas ("need dylink
  section"). El runtime 0.25.10 sí carga los dos, así que ahora hay 34
  lenguajes con gramática: se añaden **json** (el segundo lenguaje que más
  escribe un modelo, y para el que el detector de llaves no sirve porque el
  JSON no tiene llaves), **toml, lua, c, vue, html, kotlin, swift, dart,
  solidity, elixir, scala** y más.
  - Verificado en el navegador (03/12/2026) que cada gramática carga y
    parsea; las que no son compatibles con el runtime (yaml, elm, ql) se
    han dejado fuera en vez de dejar un fichero que falla al cargarlo.
  - El CDN de respaldo sabe de qué set sale cada gramática (pedir al set
    equivocado devolvía un 404).

- **La app funciona SIN internet (E58).** Todo lo que la app necesita para
  pintar una respuesta venia del CDN: el resaltado (highlight.js), el
  renderizador de markdown (marked), el saneador (DOMPurify), la lectura de
  PDF (pdf.js), el OCR (tesseract) y el parser de sintaxis (tree-sitter).
  En un PC con solo LLMs locales y SIN conexion eso significaba: el
  markdown sin formatear, el codigo sin resaltar, los PDF escaneados
  ilegibles y sin forma de saber si el codigo del modelo estaba roto.
  - Ahora las librerias van en la carpeta `vendor/` del proyecto, con la
    version fijada (33 MB: 21 MB son las 16 gramaticas del parser).
  - El CDN queda como **respaldo**: si un fichero no esta, se pide a
    internet. Una instalacion incompleta o muy antigua sigue funcionando.
  - Un manifiesto (`vendor/manifiesto.json`) dice que ficheros hay en
    local: la app nunca pide un fichero que no existe (ni un 404 en la
    consola).
  - Los servidores (Node y Python) sirven la carpeta, y la imagen de
    Docker la incluye (con los datos del OCR, que son `.gz`).
  - Pruebas: `tests/unit/test_qa_vendor_e58.js` (grupo nuevo) y
    `tests/e2e/verify_sin_internet_e58.mjs`, que **bloquea el CDN** y
    comprueba que la app arranca, que el markdown se formatea, que el
    codigo se resalta, que el parser da la linea exacta y que no pide
    NADA fuera de su propio servidor. El runner pasa de 71 a 72 grupos
    y de 39 a 40 E2E.
  - `tests/tools/vendor_descargar.py`: vuelve a bajar las librerias y
    rehace el manifiesto (con los hashes) para poder actualizarlas.

- **Parser de sintaxis del código que entrega el modelo (E57).** Cuando el
  modelo entrega un bloque que no puede funcionar (una llave sin cerrar), la
  app lo decía pero sin decir **dónde**. Ahora usa **tree-sitter**, el mismo
  motor de análisis sintáctico que usa **Zed**, en WebAssembly:
  - El aviso dice la **línea y la columna exactas**: «falta `}` (línea 42,
    columna 4)», y aparece el botón **Continuar** para pedir el resto.
  - Se baja **bajo demanda**: solo la gramática del lenguaje que aparece en
    el bloque, con la versión fijada. Sin red, la app sigue igual (el
    detector de llaves no necesita nada).
  - **16 lenguajes** con gramática (Bash, C#, C++, CSS, Go, INI, Java,
    JavaScript, PHP, PowerShell, Python, Regex, Ruby, Rust, TSX y
    TypeScript). La lista es la real del paquete: antes se pedían ficheros
    que no existían y el navegador lo avisaba con un 404 en la consola.
  - **Cero falsos positivos**: un bloque de TypeScript etiquetado como `js`
    se revisa también con la gramática de TSX, y si el detector de llaves se
    equivoca, el aviso se retira solo.
  - Funciona igual en el **chat individual**, en la **sala de expertos** y en
    las **continuaciones** (antes la sala no revisaba nada).
  - Pruebas: `tests/unit/test_qa_parser_sintaxis.js` (grupo nuevo) y
    `tests/e2e/verify_parser_sintaxis_e57.mjs` (E2E nueva, en un navegador
    real). El runner pasa de 70 a 71 grupos y de 38 a 39 E2E.

- **Batería QA que recorre TODOS los botones y opciones de la app.** La
  app tiene 114 controles y solo 32 estaban tocados por alguna prueba: el
  72 % de la superficie no se probaba nunca. Ahora hay diez grupos nuevos
  (el runner pasa de 58 a 67) y una E2E más:
  - `tests/unit/test_readme_cifras.js`: las cifras del README contra el
    código real y **las rutas de despliegue que documenta existen**.
  - `tests/unit/test_qa_inventario.js`: ningún botón muerto, todos se
    identifican y toda clave de traducción existe en los 22 idiomas.
  - `tests/unit/test_qa_mapa.js`: el mapa de cobertura
    (`tests/qa/cobertura.json`) — cada control tiene que tener una prueba
    que lo cubra y que lo nombre de verdad.
  - `tests/unit/test_qa_ajustes.js`, `test_qa_razonamiento.js`,
    `test_qa_prompts.js`, `test_qa_chat.js`, `test_qa_sala.js` y
    `test_qa_modales.js`: la configuración, el control del razonamiento, el
    generador de prompts, el chat individual, la sala de expertos y los
    modales.
  - `tests/e2e/verify_qa_interfaz.mjs`: pulsa **todos** los botones en un
    navegador real y comprueba que la consola queda limpia, que la app
    sigue viva y que los modales se cierran.
  - `tests/unit/qa_helpers.js`: el harness compartido (extrae los métodos
    **reales** de `msn-ai.js` y los monta sobre un doble de DOM: si la
    app cambia, las pruebas fallan).
  - `tests/unit/test_qa_continuacion.js`: la continuación (scroll, aviso
    de espera, historial y costura del texto).
  - `tests/unit/test_qa_codigo_incompleto.js`: el detector de código
    incompleto, comprobado con los ficheros REALES que descargó la QA.
  - `tests/e2e/verify_continuar_scroll_e57.mjs`: en un navegador real, que
    la continuación no pierda el scroll ni congele la app.
  - `tests/unit/test_fixes_E68.js`: la valla pegada al encabezado, el
    recorte del historial en la nube, el aviso de espera sin cifra inventada
    y el scroll de los bloques que crecen.
  - `tests/e2e/verify_valla_encabezado_e68.mjs`: en un navegador real, que
    el bloque de código que entrega el modelo se detecte, se revise con el
    parser y se descargue con su nombre.

### 🛠 Arreglado

- **La valla pegada a un encabezado ya no rompe el código que entrega el
  modelo** (E68). La ronda de QA del 04/12/2026 (todo con modelos LLM **en
  la nube**) descargó un fichero que no compilaba, y al pasárselo a los
  propios modelos para que lo analizaran ellos detectaron los errores
  «introducidos».
  - **La causa**: el modelo escribio una linea que era un **encabezado
    markdown con una valla pegada delante**:
    ```
    ```## `juego.html` — entrega final integrada
    ```
    Esa linea se tomaba como la **apertura de un bloque de codigo** (con el
    lenguaje «##», que no existe). Las tres consecuencias:
    - el ```` ```html ```` de dentro quedaba **tragado** dentro del bloque
      «##»;
    - el **parser de sintaxis no lo revisaba** (no hay gramatica «##»), así
      que el error de sintaxis de la linea 480 **no se detectaba** y el
      usuario no recibia el aviso de «Continuar»;
    - la **descarga salia como `code.txt`** con el HTML dentro, en vez de
      `juego.html`.
  - **Ahora** la valla pegada a un encabezado se quita (el encabezado se
    queda como texto), el bloque de codigo de verdad se detecta con su
    lenguaje, **el parser lo revisa** (y encuentra el error), y **la
    descarga usa el nombre del fichero** que menciona el modelo.
  - El **lenguaje de un bloque** es ahora la **primera palabra** del info
    string (como en opencode y deepseek-harness) y tiene que empezar por una
    letra: «##», «1» o «-» no son lenguajes, pero «c#», «f#» y «c++» sí.
  - Un «#include» de C **no** se toca (no es un encabezado).

- **La marca de código roto ya no queda obsoleta cuando el modelo reescribe
  su respuesta** (E68). Al reescribir, se guardaba la version anterior
  (bien, para que el usuario pueda recuperarla) pero **la marca
  `truncatedCodigo` se quedaba**: apuntaba a un bloque que ya no estaba en
  el mensaje y dejaba el estado en «`truncated: false` con
  `truncatedCodigo` presente», un estado que el resto del codigo nunca
  genera. El efecto para el usuario: **el boton «Continuar» no se ofrecia**
  aunque el codigo nuevo siguiera roto (y el aviso de error apuntaba a una
  linea que ya no existia).

- **En la nube, el historial de la sala ya no se recorta** (E68). El
  recorte por limite de contexto solo tiene sentido cuando hay un **local**
  (la RAM de este equipo es el limite fisico). La sala recortaba el
  historial **siempre** (3 000/8 000 chars), tambien en la nube, donde no
  hay ningun limite fisico.
  - El efecto era grave: el recorte inyecta la NOTA «[la app recorta por el
    limite de contexto]» en el contexto compartido, y **dos participantes la
    citaron textualmente** en su respuesta («la plataforma está recortando
    el código»), atribuyendo a la plataforma un problema que era del codigo
    roto.
  - Ahora, en una sala **solo nube**, el historial se manda entero (y el
    limite de contexto lo pone el proveedor). El criterio es el mismo que
    usa el presupuesto: `getRoomScenario` (cloud / mixed / local).

- **El aviso de espera de la nube ya no inventa una cifra** (E68). Decía
  «Con este modelo esto puede tardar HASTA 12 minutos…» mientras la
  respuesta llegaba en **20 segundos**: en la nube el reloj es de
  **inactividad** (se reinicia con cada trozo), así que el modelo nunca se
  queda esperando 12 minutos. Sin mediciones previas, en la nube se usa
  ahora el aviso **generico** («puede tardar un poco… puedes detenerlo con
  el boton rojo»); con mediciones, la cifra es el **calculo** real. En un
  **local** el maximo si se dice (allí es el tope real de espera).

- **El scroll interno de los bloques de codigo ya no se pierde en la sala
  de expertos** (E68). Se guardaba solo por contenido (hash), y el bloque
  que **crece** cambia su hash en cada fragmento: su scroll se perdia y el
  bloque volvia al principio mientras el modelo escribia («las barras de
  desplazamiento fallan y no funcionan durante la generacion de la
  respuesta»). Ahora hay tambien el **respaldo por posicion** (como ya
  tenia el chat individual).

- **El marcador interno de la app ya no se ve como texto del modelo**
  (E68). Si un modelo lo habia repetido (de una ronda anterior), se
  limpia al guardar: el usuario no debe leer «[la app recorta por el limite
  de contexto]» como si fuera parte de la respuesta.

- **El corte de la repetición degenerada ya no borra lo que ya estaba
  escrito** (E64). Al continuar una respuesta, el modelo se metió en un
  bucle («ctx Aura: undefined;» 11 veces seguidas, en el registro de la
  consola de la QA del 04/12/2026). El detector lo vio y cortó la racha
  (bien hecho)… pero metió el recorte en el **buffer del turno**, que en
  una continuación es el **mensaje entero**: el mensaje se quedó con los
  1 860 caracteres nuevos y **perdió los 25 102** que ya estaban
  escritos. El mensaje empezó a mitad de código (sin la valla de
  apertura) y el fichero descargado no compilaba; el usuario se quejó de
  ello: «¿por qué respondes con tu código desordenado?». Ahora:
  - la racha se detecta en el texto **nuevo** (que es donde está), y el
    corte se aplica sobre el **final** del texto completo del turno;
  - en una continuación, el corte se **aplaza** (el buffer va por detrás
    del texto pendiente: el solape se decide después) y lo aplica quien
    continúa;
  - antes de las comprobaciones finales, el texto pendiente se **vuelca**
    (si no, la racha finale se quedaba en el mensaje).
- **La app ya no acusa de «código roto» un HTML que compila** (E64). El
  detector de llaves contaba el bloque entero (el HTML con su JavaScript
  dentro) y los «</div>» del HTML parecían el inicio de una expresión
  regular: el detector se metía en modo «regex» y contaba mal las llaves
  del JavaScript. En la ronda del 04/12/2026 acusaba de «2 llaves de más,
  1 paréntesis de más» **ocho respuestas cuyo JavaScript compilaba**
  (los juegos que el usuario recibió): el botón «Continuar» salía sin
  motivo. Ahora, en un bloque HTML se mira **el JavaScript de dentro de
  los `<script>`**, y el «<» ya no se toma como el inicio de una regex.

- **Los nombres de descarga ya no se repiten** (E63). Este era el fallo que
  reportaba la QA («la descarga de las porciones de código tienen un
  comportamiento de usar el mismo nombre para cada descarga»). La causa no
  era el nombre en sí, sino la **cache de render**: se indexaba solo por el
  TEXTO del trozo, así que cuando el modelo repetía un trozo (el mismo
  fragmento dos veces), el segundo trozo reutilizaba el HTML del primero y
  sus bloques se quedaban con los nombres del primero. Con la evidencia de
  la ronda del 03/12/2026, **16 de 66 nombres salían repetidos**. Ahora la
  clave incluye la posición del trozo, y el nombre del bloque se empareja
  con su bloque del texto completo **por posición** (no por código: dos
  bloques pueden tener el mismo código).
- **El render en vivo es 2,3 veces más rápido** (E63). El sufijo de la clave
  de cache (los nombres de los bloques del mensaje) se rehacía **en cada
  trozo**: con 219 trozos y 66 bloques eran 14 454 concatenaciones de
  cadenas por frame. Ahora se calcula una vez por mensaje. Con el mensaje
  real de la QA, el render en vivo bajó de **41 ms a 18 ms** (y de 38 ms a
  21 ms mientras el modelo escribe).
- **La coherencia de las conversaciones ya no depende de la ronda**
  (E63). El export de la QA traía 40 bloques de más de 200 caracteres y solo
  9 estaban descargados: la comprobación «el código que se descarga es
  idéntico al que entregó el modelo» iba en el sentido equivocado (exigía
  que el usuario se descargara todo) y fallaba con la evidencia nueva. Ahora
  va en el sentido que importa: **cada fichero descargado tiene que ser
  idéntico a un bloque de la respuesta**, y si es una versión *parcial* de un
  bloque, eso sí se acusa (es código corrompido). Un fichero que no se parece
  a nada del export solo se informa.
- **Un mensaje con la valla sin cerrar ya no es un fallo si la app lo ha
  marcado** (E63). Un mensaje `truncated` puede (y debe) tener el bloque de
  código a medias: eso es lo que entregó el modelo y lo que la app avisa. Lo
  que no puede pasar es que un mensaje que la app da por **terminado** tenga
  una valla sin cerrar.
- **La consola ya no enseña un 404 en el primer arranque** (E62). La app
  pide al servidor los chats que tiene guardados; en una maquina nueva (o
  con el fichero borrado) no hay ninguno y el servidor contestaba **404**, así
  que el navegador anotaba «Failed to load resource: 404» en la consola. Era
  justo lo que reportaba la QA: «el simple echo de cargar por primera vez el
  APP, en la consola se presentan errores 400, 404». Ahora los dos servidores
  (el de Node y el de Python) contestan **200** con la lista vacía.
- **Una E2E que fallaba sola 1 de cada 4 veces** (E62). La de los razonamientos
  instalaba el doble del `fetch` **después** de cargar la página, y la
  recarga que hace para aplicar los ajustes lo echaba: la app llamaba al
  modelo real de la nube y el bloque de razonamiento no llegaba (la prueba
  esperaba 300 s y fallaba). Ahora el doble se instala con
  `Page.addScriptToEvaluateOnNewDocument` y se comprueba que sigue puesto
  después de recargar.
- **La E2E de la consola limpia fallaba por el identificador del chat**
  (E62). Buscaba «404» o «400» en **todo** el texto de la consola, y el
  identificador del chat de bienvenida lleva la marca de tiempo: a veces
  contiene «404» («welcome-1796340494209»). Ahora se mira el **nivel** de la
  línea de consola (solo cuentan las de nivel error).
- **La carpeta de chats de las pruebas E2E se vacía al arrancar el
  servidor** (E62). Los chats que dejaban las pruebas anteriores se
  acumulaban y algunas comprobaciones dependen de cuántos chats hay: al
  ejecutar la suite dos veces seguidas, la comprobación de «la app abre con
  UNA conversación, no veinte en blanco» fallaba sola.
- **El botón «Continuar» ya no se queda pegado en la sala de expertos**
  (E62). Cuando el modelo no devolvía el bloque corregido (o el bloque roto
  ya no se encontraba en el mensaje), el mensaje se quedaba marcado como
  incompleto para siempre: el botón «Continuar» no se iba nunca. Ahora el
  mensaje se desmarca, se avisa al usuario y el botón desaparece.
- **Un límite de correcciones** (E62). Si el mismo bloque se ha pedido
  corregir **dos veces** y sigue roto, la app deja de pedirlo: avisa y para.
  Así el bucle de pulsaciones es imposible, no improbable.
- **El chat individual no se quedaba «respondiendo» al corregir el código**
  (E62). La rama de corrección limpiaba los recursos del streaming *después*
  de un `return`, así que nunca se ejecutaba: el chat se quedaba con el
  estado «respondiendo» y el mensaje corregido no se repintaba. Ahora los
  recursos se limpian **antes** de repintar.
- **Las traducciones del aviso «no se ha podido corregir» estaban mal en seis
  idiomas** (E62). `id`, `ja`, `pa`, `qu`, `ur`, `vi` y `zh` tenían el texto
  largo de la *instrucción* al modelo (un bloque que el usuario no debería ver
  en un aviso de error) en vez del aviso corto. La herramienta que escribe
  las claves (`tests/tools/anadir_claves_i18n.py`) tenía además dos listas de
  idiomas (la segunda pisaba a la primera) y un texto en aymara con caracteres
  chinos. Arregladas las dos cosas.
- **La continuación ya no congela la app.** Al continuar una respuesta se
  repintaba el CHAT ENTERO: con 36 mensajes eran 285 ms de DOM y hasta
  **738 ms de hilo principal bloqueado** (85 avisos en los logs de la QA
  del 02/12/2026). Durante ese bloqueo el navegador no respondía, y por eso
  las barras de desplazamiento de los bloques de código "dejaban de
  funcionar". Ahora solo se repinta **el mensaje que ha cambiado** (igual
  que hace el streaming), como en Open WebUI, que actualiza el mensaje en
  sitio.
- **El scroll del bloque de código ya no se pierde al continuar.** La clave
  del scroll era POR CONTENIDO, así que un bloque que crecía (al
  continuarlo) no encajaba y su barra volvía al principio. Ahora hay una
  clave POR POSICIÓN de respaldo: el bloque recupera donde estaba.
- **El aviso de espera ya no se queda pegado.** La continuación va por un
  camino distinto al turno normal y no quitaba el aviso "Con este modelo
  esto puede tardar unos N minutos". Ahora se quita al pintar el estado
  final (en el chat individual y en la sala).
- **La continuación ya no mezcla la pregunta nueva con la instrucción de
  "continúa tu respuesta anterior".** El historial incluía los mensajes
  posteriores (la pregunta nueva del usuario y las respuestas de los
  demás) mientras el system prompt decía "en este turno NO estás
  respondiendo a una pregunta nueva". El modelo se confundía y gastaba el
  presupuesto de razonamiento decidiendo qué hacer (2.198 caracteres de
  razonamiento en una respuesta de 230). Ahora el historial se corta en el
  mensaje que se continúa, como hace Open WebUI.
- **El código incompleto se detecta y se avisa.** El modelo puede cerrar
  su turno con "stop" y entregar un bloque al que le falta una llave: ese
  fichero no puede funcionar y el usuario no tenía forma de saberlo (2 de
  los 16 ficheros que descargó la QA estaban así). Ahora la app lo detecta
  (sin falsos positivos: solo avisa si las llaves NO cuadran), marca la
  respuesta como incompleta para que aparezca el botón de **Continuar** y
  explica el motivo.
- **El system prompt de la sala se exporta y se imprime Resuelto.** Salía
  con los marcadores sin sustituir ("Eres {{MODEL_NAME}}...", "Participantes:
  {{PARTICIPANT_LIST}}"), que no le dicen nada a quien lee el archivo.
- **El botón del modelo de la cabecera estaba muerto.** `#model-selector`
  es un botón visible, con flecha de desplegable, que no tenía ningún
  manejador: se le daba clic y no pasaba nada. Ahora abre la pestaña
  «General» de la configuración y deja el cursor en el selector de modelo.
- **El limitador de peticiones mentía en sus cuentas.** `getStats()`
  devolvía `requestsLastMinute` de una lista global que ya no llevaba
  nada: el contador salía **siempre en 0**. Ahora se cuenta desde los
  carriles.
- **El generador de prompts no comprobaba los campos obligatorios.** El
  README dice que hacen falta Rol, Contexto y Tareas, pero con el
  formulario en blanco se generaba un prompt **vacío** que se podía
  guardar en la biblioteca sin que el usuario se enterara. Ahora avisa de
  los campos que faltan y no genera nada.
- **85 claves de traducción faltaban en 20 idiomas.** El usuario veía
  `errors.image_paste_failed` en pantalla en vez de un mensaje. Además,
  `qu.json` se había quedado sin el marcador `{count}` en el aviso de la
  sala de expertos.

### 🛠 Arreglado

- **El detector de código completo ya no confunde una regex con una llave
  rota.** Una expresión regular como `/\{notClosed/` (una llave escapada
  dentro de una clase de caracteres) la markaba como "código incompleto",
  con el aviso equivocado. Ahora el detector reconoce las regex, y con
  ellas: las cadenas, los comentarios, las clases de caracteres y las
  divisiones. Comprobado con 13 lenguajes (Python, Shell, CSS, Rust, Go,
  Ruby, JSON, HTML, JS) sin un solo falso positivo, y sigue acertando 16 de
  16 con los ficheros reales de la QA.
- **El extractor de métodos de las pruebas entendía las cadenas y los
  comentarios, pero no las regex.** Una comilla dentro de una clase de
  caracteres (`/[&<>"']/g`) abría una cadena que no se cerraba nunca y el
  método se extraía truncado: cinco grupos de pruebas fallaban. Ahora el
  extractor aplica las mismas reglas que el detector.

### 🧪 Verificado

- **Los 14 ficheros que descargó la QA son IDÉNTICOS byte a byte a lo que
  entregó el modelo** (comparados uno a uno contra el export de los chats).
  **La app NO corrompe el código al descargar**: el que no funcionaba era el
  código del modelo.
- **El HAR de la QA (16,9 MB, 184 peticiones) no tiene ni un 4xx ni un 5xx**
  (los 204 son cancelaciones del usuario) y **las 78 respuestas NDJSON se
  parsean sin una sola línea rota**. La red no era el problema: el problema
  estaba en la capa de interfaz (el repintado y el historial).
- **El detector de código incompleto acierta 16 de 16** con los ficheros
  reales de la QA: marca los 2 que tienen llaves descuadradas y ninguno de
  los 14 que compilan.
- **La contradicción del historial, confirmada con el HAR**: la última
  petición de la sala llevaba en el system prompt "…Escribe SOLO la parte
  que falta" (la instrucción de continuación) Y en el historial la
  pregunta nueva del usuario ("ambas propuestas son aceptadas, gracias por
  su apoyo"). El modelo no sabía si contestar o continuar, y se lo gastaba
  en el razonamiento (2.198 caracteres de razonamiento en una respuesta de
  230). Corregido.

### 📚 Documentación

- **Auditoría completa del `README.md`**: el README había quedado desfasado
  respecto al código (los datos se habían escrito cuando el proyecto era
  mucho más pequeño) y tenía partes rotas. Ahora:
  - **Ruta de despliegue corregida**: la sección «Local Edition - Un comando»
    para Linux/macOS mandaba a `cd linux` y ejecutar `./start.sh`, un fichero
    que **no existe**. Ahora se usa el lanzador universal de la **raíz**
    (`./start.sh --auto`), que detecta el sistema y delega en
    `linux/start-msnai.sh` o `macos/start-msnai-mac.sh`.
  - **Artefactos de edición eliminados**: un `</text>` y un `<old_text
    line=883>` literales que rompían el renderizado de la sección
    «Configuración».
  - **Estadísticas reales**: el frontend pasó de 16.373 a **33.075 líneas**
    (HTML 1.284, JavaScript 29.296, CSS 2.495); las claves de traducción son
    **546** (30 grupos), no 431.
  - **Prism.js → Highlight.js**: el README se contradecía a sí mismo (decía
    Prism.js en un sitio y Highlight.js en otro). El código usa `hljs`.
  - **«Tecnologías Utilizadas» al día**: el servidor preferido es **Node.js**
    (`tools/server.mjs`), Python es el alternativo y `python -m http.server`
    el último recurso. Los chats se guardan **también en disco**
    (`~/.msn-ai/chats.json`), no solo en `localStorage`.
  - **Árbol de directorios completo**: `tools/server.py`, `tools/chats-api.mjs`,
    `types/`, `tests/`, `jsconfig.json`, `pyrightconfig.json` y
    `windows/host_info.ps1` faltaban en el listado.
  - **Funciones recientes documentadas**: botón «Continuar» (y su aviso
    visual), debate por turnos en las salas, streaming en vivo de la sala con
    turno reservado, razonamiento por chat y por participante, contexto sin
    tope en las salas solo cloud, persistencia de los chats en disco y el
    buscador del chat actual con contador y navegación de coincidencias.
  - **«Configuración» desglosada** por las tres pestañas reales (General,
    Conexión y Avanzado), con los parámetros que existen de verdad (el timeout
    es de 180 s, no de 30 s).
  - **Números de la suite corregidos**: 58 grupos (57 por defecto) y 36 E2E de
    navegador, no «más de 200 comprobaciones». La auditoría OWASP está en el
    grupo 56 de 58, no en el 45 de 47.
  - Nota de que **las E2E no arrancan el servidor de pruebas por su cuenta**:
    hay que lanzar `tests/e2e/servidor.mjs` antes de lanzarlas sueltas.

### ✨ Añadido

- **`tests/tools/verificar_streaming_sala.py`**: comprueba, contra el Ollama
  real, que el **streaming** de la sala llega en varias partes y bien formado
  (en un modelo de nube y en uno local), y que el contenido sin streaming
  coincide con el que llega por streaming.
- **`tests/unit/test_fixes_E53_sala_streaming.js`**: 25 comprobaciones sobre
  el streaming de la sala (que el lector del stream reconstruya la MISMA
  forma que la respuesta completa, que el texto parcial se pinte en SU
  hueco y no en el de otro, que un re-render no lo pierda, y que se pinte
  como maximo una vez por frame).
- **`tests/e2e/verify_streaming_sala_e53.mjs`**: comprueba contra la app
  real que el texto de la sala **aparece mientras se escribe** (no al
  final), que la respuesta llega completa y que el cursor de "escribiendo"
  desaparece al terminar.
- **`tests/tools/medir_presupuesto_real.py`**: mide si el razonamiento
  **cuenta** contra `num_predict` y cuanto presupuesto real consume cada
  modelo local.
- **`tests/tools/medir_lineas_por_token.py`**: mide si cada linea del
  stream NDJSON equivale a un token (para saber si el conteo de lineas sirve
  como reloj de presupuesto).
- **`tests/tools/medir_corte_temprano.py`**: mide **cuánto ahorra** el corte
  temprano con el umbral real de la app.
- **`tests/tools/medir_razonamiento_modelos.py`**: mide **cómo entrega cada
  modelo local** su razonamiento y su respuesta (que campo usa, cuánto
  razonamiento, cuánto presupuesto se come).
- **`tests/tools/medir_reintento_sala_cloud.py`**: mide si el **reintento sin
  razonamiento** de la sala cloud funciona, y con qué opciones (las mismas
  que usa la QA).
- **`tests/unit/test_fixes_E53_presupuesto.js`**: 65 comprobaciones sobre
  el corte por presupuesto (que no corte con respuesta en camino, que
  respete presupuestos pequeños y la norma de cada modelo, que el corte no
  se confunda con la cancelación del usuario, que el presupuesto no se
  infla por el razonamiento, ...).
- **`tests/e2e/verify_corte_temprano_e53.mjs`**: comprueba contra la app y
  el Ollama reales que el turno se corta y la respuesta llega igualmente.
- **`tests/unit/test_fixes_E54_continuar_dom.js`**: 29 comprobaciones sobre
  el boton "Continuar" del chat individual (que el reintento repinte en SU
  mensaje, que el boton desaparezca al completar, que el render completo
  conserve el scroll de los bloques de codigo y que el reinicio de una
  valla a media linea se limpie).
- **`tests/tools/update_e53_continue_i18n.py`**: genera la traduccion de
  `chat.continue_no_text` en los 22 idiomas.
- **`tests/unit/test_fixes_E55_contexto_nube.js`**: 21 comprobaciones sobre
  el **contexto segun donde corran los modelos** (la nube usa el del
  proveedor; los locales, el tope de RAM; las salas mixtas, el tope para
  todos).
- **`tests/e2e/verify_contexto_nube_e55.mjs`**: comprueba contra la app
  real el `num_ctx` y el `num_predict` que se envian en los cinco
  escenarios (chat individual cloud y local, sala solo cloud, sala mixta).
- **`tests/unit/test_fixes_E56_coste_render.js`**: 18 comprobaciones sobre
  el troceado del mensaje (que no parte los bloques de codigo ni las
  listas, y que al juntarlo se recupera el texto EXACTO) y sobre las
  caches (que no colisionan y que tienen tope de memoria).
- **`tests/e2e/verify_coste_render_e56.mjs`**: **evaluacion del coste de
  render**: falla si el render en vivo de un mensaje largo pasa de 40 ms,
  si el troceado deja de dar el mismo resultado que el render entero, o si
  el boton de descarga pierde el nombre del fichero.

### 🛠 Arreglado

#### 🎨 El render en vivo no repite el trabajo del texto ya escrito (E56)

El render en vivo era lo que **congelaba la app**. Medido con los chats
reales de la QA (un mensaje de 59 881 chars), cada frame del streaming
costaba **153 ms**:

| Etapa | ms | % |
|---|---|---|
| `restoreCodeBlocks` (re-resalta el codigo con hljs) | **88** | 58 % |
| `DOMPurify.sanitize` (411 KB de HTML) | **44** | 29 % |
| `addCodeBlockButtons` | 13 | 9 % |
| `marked.parse` | 3 | 2 % |

Con 414 avisos de "hilo principal con retraso" (111,7 s acumulados en una
sesion) y 351 renders "lentos" (33 s), la app se quedaba sin responder
justo cuando mas texto habia.

**Tres cambios:**

1. **El resaltado se cachea por contenido** (`renderCodeBlock`). Un bloque
   de codigo CERRADO no cambia mientras el modelo escribe el resto: antes
   se re-resaltaba en cada frame (50 ms solo el bloque de 59 000 chars).
2. **El mensaje se divide en trozos** (`dividirTextoEnTrozos`) y cada uno se
   renderiza (y se cachea) por separado: en cada frame solo cambia el
   ultimo. El corte se hace en lineas en blanco fuera de las vallas de
   codigo (las "pegadas" tambien cuentan) y nunca antes de una lista o
   una cita (que seguirian siendo dos listas).
3. **El saneado se hace por partes**: se sanea la PROSA (la que sale de
   marked) y los bloques de codigo y las formulas se insertan despues.
   Su contenido ya va escapado (`escapeHtml` / `latexToHtml`), asi que
   DOMPurify no tenia nada que hacer ahi y solo recorria 400 KB por frame.

**Resultado medido** (el mismo mensaje de 49 340 chars):

| | antes | ahora |
|---|---|---|
| Render en vivo (con cache) | 153 ms | **2,4 ms** |
| Render mientras el modelo escribe | 153 ms | **12,8 ms** |
| Repintado en el DOM (el frame) | 153 ms | **6,1 ms** |
| Primer render (sin cache) | 153 ms | 99 ms |

**Y el resultado es IDENTICO**: el render troceado da exactamente el mismo
HTML que el render del texto entero, comprobado con los 60 mensajes
reales de la QA (100 % iguales). Sin esa comprobacion, el troceado
habria mostrado el codigo de OTRO mensaje (la clave de la cache no
distinguia dos mensajes con el mismo texto de trozo).

La cache tiene tope de MEMORIA (4 MB, no de entradas: un bloque de 60 000
chars son 400 KB de HTML) y se comprueba con el texto EXACTO, no solo con
la clave: una colision de hash no puede devolver el render de otro texto.

#### 🎨 Y el DOM ya no se rehace entero (E56, parte 2)

Con el render troceado, el markdown ya era barato, pero el frame seguia
costando **44 ms** por otra razon: `contentDiv.innerHTML = ...` rehacia
las 411 KB de DOM y su layout en cada frame (37 ms).

Ahora cada trozo va en su propio `<div class="msg-trozo">` (con
`display: contents`, que NO genera caja: el layout es EXACTAMENTE el de
antes, medido: 585 px con y sin los envoltorios) y el repintado en vivo
sustituye **solo el trozo que ha cambiado** (el ultimo, que es el que
esta escribiendo el modelo).

| | antes | ahora |
|---|---|---|
| Repintado en vivo del frame | 44 ms | **6,1 ms** |

**Total: de 153 ms a 6 ms por frame (25 veces menos)** en el peor caso
(un mensaje de 50 000 chars con un bloque de codigo enorme), y de 153 ms
a 2,4 ms en el caso habitual.

#### 🌐 La nube no hereda el tope de contexto de la RAM (E55)

Es lo que se acordo: **la restriccion de contexto existe en funcion de los
modelos LOCALES**. En la nube no hay cache KV que pagar y el limite es del
proveedor.

| Escenario | Contexto que se pide |
|---|---|
| Chat individual con llm **local** | el tope de RAM (32 768 o menos) |
| Chat individual con llm **cloud** | el que declara el proveedor (hasta 131 072) |
| Sala de expertos **solo cloud** | el que declara el proveedor |
| Sala de expertos **mixta** o **solo local** | el tope de RAM, **para todos** (el historial compartido tiene que caber en el mas pequeno) |

El bug: el tope de 32 768 tokens es un tope de RAM, pero se aplicaba a
**todo**. En el chat individual con un modelo cloud eso hacia que el techo
de generacion se calculara contra 32 768 tokens de contexto, mientras se
enviaban 131 072: en un chat largo (el historial ya lleva 30 000 tokens) el
techo se hundia a **2 768 tokens**, la respuesta salia cortada y el usuario
tenia que pulsar "Continuar" una y otra vez (lo que reporto la QA el
02/12/2026: "se tubo que solicitar a un llm que continue entregando su
respuesta en varias oportunidades seguidas").

Con el contexto del proveedor, el mismo caso da **72 000 tokens** de
presupuesto: 26 veces mas, y el codigo largo entra en una sola respuesta.

Cambios:
- `getEffectiveContextSize` ya no aplica el tope de RAM a los modelos
  cloud (el `maxContextSize` es un tope de RAM). El camino restringido se
  puede pedir explicitamente con `soloRestringido` (lo usan las salas con
  locales).
- `getSafeNumPredict` y `getBudgetCeiling` calculan con el contexto **que
  se envia** (en el chat individual faltaba: la sala ya lo hacia).
- `getRoomDebateContextSize` mantiene la restriccion para **todos** los
  participantes de una sala mixta (si no, el historial compartido no cabria
  en el local mas pequeno y el debate se romperia).

Verificado contra la app real (`verify_contexto_nube_e55.mjs`): el chat
individual con cloud pide `num_ctx=131072`, con local `num_ctx=4096`, la
sala solo cloud 131 072 y la mixta 32 768 (cloud) / 4 096 (local).

#### 🆘 La ronda E54: el boton "Continuar" del chat individual y el codigo que no compilaba (E54)

La ronda de QA (02/12/2026) se centro en los **modelos en la nube**, en el
chat individual y en la sala de expertos. Al revisar **todos** los ficheros
de `tmp_msn/logs_pruebas/` (la consola del navegador, el HAR de 282
peticiones, los tres chats exportados y los 16 ficheros de codigo que
descargó la QA) aparecieron cinco fallos, cuatro de ellos con una causa
concreta en el codigo:

##### 1. El boton "Continuar" no repintaba el mensaje que continuaba

En una **continuación**, el mensaje que el modelo sigue **no es el ultimo**
del chat (detras hay mas mensajes). La app lo repintaba siempre en el
ultimo: el texto nuevo aparecia en otro mensaje y el usuario veia que "el
boton Continuar no hace nada".

- El mensaje que se esta escribiendo se apunta ahora (`mensajeEnEscritura`)
  y el repintado lo usa (`getMensajeEnEscritura`).
- `sendToAI` **no borra** ese puntero cuando el turno es una continuacion:
  el reintento sin razonamiento lo necesita (al borrarlo, el reintento
  pintaba el texto en el mensaje equivocado y el mensaje continuado se
  quedaba con el texto viejo en pantalla).
- Al terminar la continuacion, el mensaje **se repinta** (igual que hacia
  la sala): sin esto, el boton de "Continuar" se quedaba en la pantalla con
  una respuesta ya completa, y al pulsarlo no pasaba nada.

##### 2. El scroll interno de los bloques de codigo se perdia

El scroll de cada `<pre>` se guardaba **por indice**: al anadirse un bloque
nuevo, los indices se desplazaban y el scroll del bloque que el usuario
estaba leyendo se aplicaba a otro. Ahora se guarda **por contenido** del
bloque (`claveBloqueCodigo`), y el **render completo** (que tira el DOM)
tambien lo conserva (`capturarScrollBloques` / `restaurarScrollBloques`).
La sala, que usaba el criterio por indice, se unifica con el chat.

##### 3. El boton azul "Copiar al Chat" que tapaba el chat

Cada bloque de codigo recibia **dos** botones de copiar: el de la barra de
herramientas ("Copiar") y, **encima del codigo**, un boton azul con la
etiqueta "Copiar al Chat" (que es la del boton del modal del generador de
prompts: este copia al portapapeles, no al chat). Era el "boton azul
llamado 'Copiar al Chat'" que reporto la QA durante la generacion.

- El boton flotante **ya no se anade** cuando el bloque tiene barra de
  herramientas.
- El que queda (bloques sin barra) usa su propia etiqueta (`buttons.copy_code`).
- Faltaban dos claves en los 22 idiomas: `buttons.copied` y
  `buttons.copy_code` (la consola avisaba: *"Traduccion no encontrada:
  'buttons.copied' en idioma 'es'"*).

##### 4. El codigo que entregaba el modelo no compilaba

En `billar-8.html` (el fichero que la QA descargo y paso a los modelos
para que lo revisaran) el modelo habia **reiniciado un bloque de codigo a
media linea**:

```js
ctx.arcTo(x, y + height, x```javascript
ctx.arcTo(x, y + height, x, y, r);
```

En markdown esa valla no cierra nada (para cerrar tiene que ir sola en su
linea), asi que se quedaba **dentro** del bloque: el HTML descargado
llevaba un "```javascript" partiendo un `ctx.arcTo` por la mitad y **no
compilaba** (`SyntaxError: missing ) after argument list`).

Ahora `limpiarReiniciosDeValla` deshace el reinicio: si la linea
siguiente **repite** el principio de la linea (que es lo que hace el modelo
al reiniciar), se quita la valla y se unen las dos lineas. Solo se toca lo
que se puede comprobar (valla al final de una linea con codigo delante,
dentro de un bloque abierto, y la linea siguiente repitiendo el prefijo):
un "```" de verdad en el codigo del modelo se respeta.

Verificado con el fichero real: antes `node --check` daba error de
sintaxis; despues, el mismo fichero es JavaScript valido.

##### 5. El aviso "puede tardar N minutos" se quedaba pegado

El aviso lo ponia `sendToAI` y solo lo quitaba `sendMessage`, y solo si el
turno terminaba bien. Con un reintento (o un corte) se quedaba **pegado**
en el mensaje: 3 de los 7 mensajes del chat de la QA lo tenian. Ahora
`sendToAI` lo limpia en su **propio** `finally`.

#### 🎯 La sala de expertos: orden fijo, debate y texto en vivo (E53)

El usuario propuso que los participantes de una sala se comporten como una
**reunion de expertos**: se procesan en paralelo (lo rapido) pero la
**respuesta se muestra por turnos**, y el texto **aparece mientras se
escribe** (no 60 s despues, de golpe).

Son tres cambios, medidos con el Ollama real:

**Fase 1 — el orden fijo (cada participante ocupa SU sitio).**

- **La causa**: la respuesta se anadia al final cuando *llegaba*
  (`chat.messages.push`), asi que el orden en pantalla era el de LLEGADA: si
  el segundo participante era mas rapido, salia primero y el usuario leia
  las respuestas desordenadas.
- **Ahora**: cada participante **reserva su hueco** antes de que se le
  mande la peticion (`reserveRoundSlot`) y su respuesta se coloca en el
  (`placeRoundMessage`), no al final. Los huecos de los que aun estan
  pensando se pintan como "«modelo» esta pensando…", para que el usuario
  vea que el resto tambien trabaja.
- Es el mismo patron que usa **Open WebUI** con su `modelIdx`.
- Verificado en la app real: el orden final es `usuario -> modelo LENTO ->
  modelo RAPIDO` (el lento llega el ultimo y aun asi sale en su sitio).

**Fase 2 — el modo debate (cada uno ve lo que dijeron los anteriores).**

- **La causa**: cada modelo recibia solo los mensajes del usuario y los
  suyos propios, asi que **nadie veia a nadie**: el debate era imposible y
  el mismo hilo se mantenia N veces divergente, uno por modelo.
- **Ahora** hay un conmutador **#debate-mode-room-btn** en la sala:
  - En las salas **solo nube** va **ACTIVADO POR DEFECTO**: el contexto lo
    da el proveedor (medido: 100 000-1 000 000 tokens) y no hay cache KV
    que pagar: no hay limite fisico.
  - En las salas **con modelos locales** es **OPCIONAL**: ahi el contexto
    lo acota la RAM y la CPU del equipo donde corre Ollama, y cada
    respuesta ajena se come contexto.
- Que dependa de la **naturaleza de la maquina** es lo que hace que la app
  se adapte a cualquier equipo.
- **Medido**: con 2 modelos cloud, la ronda por turnos tarda **14,9 s**
  frente a **37,0 s** en paralelo (el turno lento compite con el rapido y
  al serializar el segundo ya no compite). Con un modelo local: 144,1 s
  por turnos frente a 153,2 s en paralelo (menos contencion de CPU).
- El historial compartido se **FILTRA** (no se duplica): se quitan las
  respuestas propias etiquetadas `[modelo]:` de la ronda actual.

**Fase 3 — el texto en vivo (streaming en la sala).**

- **La causa**: la sala pedia la respuesta **entera de golpe**
  (`stream: false`): el usuario se comia 60 s de silencio mirando un hueco
  que decia "esta pensando…" sin mas.
- **Ahora** la sala pide la respuesta en **streaming** y la pinta en el
  hueco del participante **mientras llega**, con un cursor que indica que
  el modelo sigue escribiendo.
- El pintado se agenda con `requestAnimationFrame` (una vez por frame como
  maximo): con 3 participantes, rehacer el DOM en cada token congela la
  interfaz.
- El texto parcial **sobrevive a un re-render**: si otro participante
  termina mientras este escribe, lo escrito no desaparece.
- **Ademas**: al cancelar, el hueco ya no se queda huerfano con el
  "esta pensando…": si el modelo habia escrito algo, ese texto se
  conserva y se marca como interrumpido (son segundos de GPU/CPU
  pagados); si no, el marcador se retira.

**Criterio de la app**: las salas **solo nube**, las **mixtas** y las de
**locales** se comportan igual en lo que se ve (orden fijo, streaming,
aviso de quien esta pensando). Lo que cambia es **el debate** (activo por
defecto solo en la nube) y **el contexto** (el proveedor manda en la nube;
la RAM manda en los locales).

#### 🔧 Lo que se coló en las tres fases (E53, revisión del 01/12/2026)

Las tres fases se dieron por buenas y **no lo eran**: la revision del
codigo encontro seis fallos reales, cuatro de ellos **introducidos** por
las fases.

**1. El slot del rate limiter se liberaba antes de tiempo (el mas grave).**

- Con `stream: true`, `fetch()` resuelve en cuanto llegan las **cabeceras**
  (medido: 5,1 s), pero el modelo sigue generando (24 s). Como la plaza del
  limiter se liberaba al resolver el fetch, el **carril local dejaba entrar
  a otro modelo mientras el primero seguia en RAM**: en una sala de 3
  locales, los 3 se cargaban a la vez y la RAM se desbordaba (justo lo que
  el carril local existe para evitar).
- Antes (con `stream: false`) no pasaba: el fetch no resolvia hasta que el
  servidor mandaba el body entero (19,5 s en la misma prueba).
- **Arreglo**: el body se lee **dentro** de la funcion que el limiter
  ejecuta, asi que la plaza se queda ocupada hasta que se ha leido todo.
- **Verificado** contra la app real: con 2 locales, el maximo de locales en
  vuelo es **1** y el segundo espera en la cola (2 342 muestras con cola).

**2. El pintado en vivo no tenia throttle (la app se congelaba).**

- El chat individual ya lo tenia (E45: con 39 276 caracteres el markdown
  tardaba 192 ms). La sala no: se repintaba en cada fragmento.
- **Arreglo**: throttle adaptativo por hueco (si el ultimo render costo X
  ms, se espera a que se shore el doble).

**3. El techo de presupuesto se calculaba con el contexto equivocado.**

- Se enviaba el contexto de debate (131 072 en la nube) pero el techo se
  calculaba con el de por defecto (32 768): el modelo se cortaba antes de
  tiempo y el usuario tenia que pulsar "Continuar" (lo que se quejaba la QA).
- **Arreglo**: `getBudgetCeiling` acepta el contexto efectivo.

**4. Al cancelar, el trabajo pagado se perdia.**

- El hueco reservado se quedaba **huerfano** ("esta pensando..." para
  siempre) y el texto y el razonamiento ya escritos se perdian.
- **Arreglo**: se conservan (marcados como interrumpidos) y, si no habia
  nada escrito, el marcador se retira.

**5. El razonamiento se perdia cuando el turno acababa en error.**

- Un modelo que se pasa el turno entero pensando (medido: 936 caracteres
  de razonamiento y CERO de respuesta) lo vio crecer el usuario en
  pantalla y, al terminar, el mensaje de error lo hacia desaparecer.
- **Arreglo**: el stream interrumpido adjunta lo leido al error y la sala
  lo conserva en el mensaje.

**6. El hueco reservado se guardaba con los chats.**

- Al recargar, un participante se quedaba **pensando para siempre** (sin
  poder hacer nada).
- **Arreglo**: los huecos son estado temporal y no se guardan.

Pruebas: se anaden `test_fixes_E53_sala_revision.js` (20 comprobaciones
sobre estos seis fallos) y `verify_carril_local_e53.mjs` (que comprueba
contra la app real que el carril local serializa y la RAM no se desborda).

#### 🎯 El razonamiento "apagado automaticamente" ahora se ve y se puede deshacer (E53)

El usuario observo que **"tanto salas individuales como grupales, el primer
turno siempre inicia con el razonamiento apagado"** y no tenia forma de
saber por que.

- **La causa**: no era que la app apagase el razonamiento de entrada (eso
  no pasa: sin mediciones, la app pide `think = undefined`, o sea "decide
  el modelo"). Era la **marca de "este modelo se come el presupuesto de
  generacion pensando"**: cuando un modelo se come el presupuesto
  razonando (medido: `minimax-m3.1-flash:cloud` con 32 874 caracteres de
  razonamiento y 0 de respuesta), la app lo marca y deja de pedirle
  razonamiento.

  Esa marca es **por modelo** y **se guarda en `localStorage`**, asi que
  sobrevive a la recarga: por eso "el primer turno" de cada sesion ya
  empieza sin razonamiento y parece una regla en vez de un estado
  aprendido.

- **El estado era INVISIBLE**: el selector ponia "General" y ahi se
  acababa. El usuario no tenia ni idea de que existia una marca.

- **Correccion** (tres cosas):

  1. **El aviso dura 9 s** (estaba en 3 s, que no dan tiempo a leerlo) y
     **sale al abrir un chat** con un modelo marcado (antes solo salia una
     vez por sesion, y si el modelo ya venia marcado de antes no salia en
     absoluto).
  2. **El selector muestra el estado**: la opcion dice "General (apagado
     automaticamente)" y el tooltip explica el motivo y como volver a
     activarlo. En la sala, tambien en el panel por participante.
  3. **Forzar el razonamiento retira la marca**: si el usuario elige
     "Razona" (o un nivel), la marca se borra y el siguiente turno cuenta
     con razonamiento. Antes la marca seguia ahi y la app se lo volvia a
     apagar sin avisar en cuanto el modelo tenia un turno malo.

- Traducido a los **22 idiomas**.

- Ademas se corrigio un fallo propio: el `title` del selector se
  sobrescribia despues de construir las opciones, asi que el aviso se
  perdia. Ahora la funcion que construye las opciones es la unica que
  deja el `title` en su sitio.

#### 🎯 El presupuesto se inflaba cuando el modelo se comia el razonamiento (E53)

Bug encontrado en la consola de la E2E de la sala cloud (01/12/2026):

```
[ExpertRoom] minimax-m3.1-flash:cloud gastó todo el presupuesto en
razonamiento (95381 caracteres) y no dejó sitio para la respuesta.
Se reintenta sin razonamiento (think=false).
[Presupuesto] minimax-m3.1-flash:cloud: se cortó con 24000 tokens.
Los siguientes turnos pedirán al menos 33600.
```

- **La app guardaba como "suelo" del presupuesto** (el minimo que se le
  pide al modelo) el presupuesto que se habia comido el **razonamiento**.
  Pero eso esta al reves: el modelo no necesita **mas** tokens, necesita
  **menos razonamiento**.
- Y como el techo del cloud multiplica el suelo por 3, el turno siguiente
  pedia **72 000 tokens** (24 000 x 3) para un modelo que respondia de
  sobra con 8 000. Cada turno de la sala se volvia mas caro de lo
  necesario.
- **Correccion**: los dos motivos de corte se separan. Si la respuesta
  **iba en camino** y se corto, el suelo sube (el modelo necesita mas
  tokens). Si el presupuesto se lo comio el **razonamiento**, el suelo NO
  sube: se guarda aparte, como dato, en `sueloRazonamiento`.
- El **reintento sin razonamiento** recibe un margen (x1,5 del presupuesto
  gastado) **solo en ese reintento**: con el mismo presupuesto la
  respuesta podria volver a cortarse. Ese margen no se persiste (que era
  justo el bug).
- **Migracion**: los usuarios que ya tienen el suelo inflado guardado en
  el navegador lo pierden. Solo se toca el suelo de los modelos que ya
  son "comedores de presupuesto"; los suelos de verdad (respuestas
  cortadas) se conservan.

#### 🎯 El turno que se come el presupuesto en razonamiento (E53)

El sintoma: un turno fallido **se paga entero**. El modelo razona, se queda
sin sitio para la respuesta y el usuario espera minutos (114 s solo con 1500
tokens, medido) para no recibir nada. La app lo detectaba al **final** del
turno y reintentaba sin razonamiento, pero para entonces el turno fallido ya
se habia pagado.

- **La causa de fondo**: en Ollama, el razonamiento y la respuesta
  **COMPARTEN el mismo presupuesto** (`num_predict`). No hay dos
  presupuestos: hay uno. (Medido: con presupuesto 300 el servidor informa
  `eval_count = 300` exactos.) El CLI de Ollama no lo nota porque usa
  `num_predict = -1` ("genera hasta el final"), asi que en la terminal se
  ven el razonamiento y la respuesta completos.

- **Corrección**: el turno se **corta antes de tiempo**. En cuanto el
  razonamiento ha consumido una parte importante del presupuesto y **no hay
  ni una letra de respuesta**, se para la peticion y se reintenta **sin
  razonamiento** (la unica palanca que ofrece Ollama).

- El corte es **por modelo**, no una heuristica ciega: cada modelo razona
  distinto (medido con 8 modelos: hay los que razonan 200 tokens y los que
  razonan 2 200). La app aprende la norma de cada modelo
  (`getModelObservedReasoning`) y no le corta antes de tiempo a quien
  normalmente razona mucho y aun asi responde.

- El razonamiento se mide con **su propio factor de caracteres por token**
  (~4,3, no los ~3,4 del texto normal): con el factor equivocado el corte
  saltaba antes de tiempo y se perdian respuestas que iban a llegar (el
  caso real de `qwen3-vl:2b` con 4000 tokens, que razonaba 2 204 tokens y
  luego respondia).

- El corte **no** se dispara si ya hay respuesta en camino, ni con
  presupuestos pequenos (un modelo puede razonar 172 tokens de un
  presupuesto de 300 y responder sin problema), ni por debajo de la norma
  medida del modelo.

- El corte **no** se confunde con la cancelacion del usuario (el boton
  rojo): el corte reintenta solo; el boton rojo para en seco.

- La estimacion de tokens admite ahora un factor configurable
  (`estimateTokens(texto, {charsPorToken})`); el valor por defecto (3,4) no
  cambia, asi que el calculo del contexto sigue igual.

#### 🎯 La ronda E53: el codigo que entrega el modelo tiene que ensamblar (E53)
La ronda de QA (01/12/2026) reporto cuatro cosas. La causa de la primera
estaba en **tres** ficheros que QA descargo y que **no funcionaban**: se
midieron y los tres estaban rotos por la misma causa.

- **"EN LAS SALAS INDIVIDUALES, SE TUBO QUE SOLICITAR A UN LLM QUE CONTINÚE
  ENTREGANDO SU RESPUESTA EN VARIAS OPORTUNIDADES SEGUIDAS, AL FINAL
  TERMINÓ DE ENTREGAR SU PROPUESTA DE CÓDIGO EL CUAL NO FUNCIONÓ"**.

  La causa: la app anade las estadisticas al final del mensaje ("...codigo"
  + "\n\n" + "Estadísticas de generación: ...") y, al quitarlas para
  construir el **prefill** de la continuación, dejaba un salto de línea que
  el modelo **nunca había escrito**. El modelo veía que la línea había
  terminado y hacía una de estas dos cosas:

  - continuaba en la línea siguiente, dejando el código partido a media
    línea ("setInterval(move" + "Ghosts, 300);" → error de sintaxis);
  - reiniciaba el bloque de código metiendo una valla en medio
    ("document.getElementById('" + "```javascript" + "game-container')").

  - **Corrección**: el prefill es ahora el texto **EXACTO** que escribió el
    modelo (sin las estadisticas ni el salto que las precede). Y el texto
    que se pega se **normaliza igual que el prefill**: antes el prefill
    normalizaba las vallas y el pegado no, así que el modelo veía una cosa
    y el usuario recibía otra.

- **EL MODELO NO VEÍA SU PROPIA ENTREGA** ("revisa tu código, pacman no
  puede avanzar" → *"No dispongo del archivo completo actual, solo de los
  fragmentos mostrados"*). Dos causas:

  1. El código del modelo se sustituía **siempre** por una marca ("[código
     html: 400 líneas...]") al armar el historial. Los mensajes antiguos
     pueden seguir resumidos (son decenas de KB por turno), pero el
     **último** es justo el que el usuario está pidiendo corregir: ahora se
     envía con su código.
  2. Cuando el prompt no dejaba sitio para generar, el historial se
     recortaba **línea a línea**, partiendo el mensaje más antiguo por la
     mitad: el modelo recibía un fragmento de su entrega anterior. Ahora se
     sueltan **intervenciones completas**.

  - Además, el recorte del contexto conserva el **principio y el final** del
    código (no solo el principio): la lógica que hay que corregir suele
    estar al final del archivo. Es lo que hace la sala (que ya lo hacía bien)
    y lo que hacen el resto de aplicaciones: el historial que se reenvía al
    modelo lleva el contenido.

- **UNA RESPUESTA CON EL BLOQUE DE CÓDIGO ABIERTO NO SE MARCABA COMO
  COMPLETA.** Al terminar una continuación, la app quitaba la marca de
  "incompleta" sin comprobar que el bloque de código hubiera quedado
  cerrado: el usuario se encontraba un fichero a medio hacer y sin botón de
  "Continuar". Ahora se comprueba.

- **UNA VALLA CON TEXTO DENTRO DE UN BLOQUE ROMPÍA EL BLOQUE.** En
  CommonMark la valla de cierre no puede llevar "info string": si lo lleva,
  es texto del bloque. El modelo metió un "```javascript" dentro de su
  "```html" y la app lo tomaba por un cierre: el bloque se partía a partir
  de ahí y la mitad del documento se quedaba fuera.

- **"EL MENSAJE: 'CON ESTE MODELO ESTO PUEDE TARDAR UNOS 13 MINUTOS.
  PUEDES DETENERLO CON EL BOTÓN ROJO' QUEDA PEGADO EN LOS DIFERENTES
  CHATS"**. El aviso se escribía en el mensaje y **solo se quitaba en el
  camino de éxito**: si el turno terminaba con error o lo cancelaba el
  usuario, el aviso se quedaba para siempre. Ahora se limpia en el
  `finally`.

- **"DURANTE EL TIEMPO EN QUE SE PIDE CONTINUAR, LAS BARRAS DE
  DESPLAZAMIENTO DE LOS OBJETOS INTERNOS DEJAN DE FUNCIONAR"**. Al
  repintar el mensaje durante el streaming, el contenido se reemplaza
  entero y los `<pre>` se recrean: su barra de desplazamiento volvía a 0
  en cada fotograma. Ahora se guardan las posiciones y se restauran.

- **MENOS VUELTAS DE "CONTINUAR"**. El techo de tokens se recortaba por
  el tiempo de espera **mínimo**, aunque el tiempo de espera se **ajusta**
  al presupuesto que se pide (hasta 45 minutos) y el usuario está avisado.
  En la nube eso hacía que la respuesta se cortara siempre en el mismo
  sitio: con `gemma4:31b-cloud` el techo se quedaba en 4 320 tokens y un
  juego de billar (que necesita unas 10 000) se cortaba **tres veces**.
  Ahora, en la nube, el techo no se recorta por el tiempo y el margen del
  "suelo" (con qué se cortó el modelo) es del 300 % en vez del 190 %.

  En los modelos **locales** el recorte se mantiene: la CPU es el cuello de
  botella y pedir más es pedir más minutos de espera.

  Como referencia, esto es lo que hace Ollama: su `num_predict = -1` (el
  valor por defecto del servidor) significa "genera hasta que se cumpla
  una condición de parada", y por eso en la terminal la respuesta nunca se
  corta.

- **Pruebas**: 38 comprobaciones nuevas en `test_fixes_E53.js` y una QA
  nueva con modelo real (`qa_real_codigo_ensambla_e53.mjs`) que corta la
  respuesta a propósito, pulsa "Continuar" y comprueba que el HTML final
  tiene el JavaScript con sintaxis válida, que el scroll interno aguanta y
  que el modelo recibe su código. Además, el `helper_cdp` guarda ahora la
  consola del navegador en `/tmp/msn_console_e2e.log` (sin ella, un fallo
  transitorio de un proveedor se queda sin explicación).

#### 🔐 La ronda E52: el modelo elegido es el que se usa, y el servidor no expone el proyecto (E52)
Revisando los cambios de E51 con los **cinco escenarios** del producto (chat
individual local y en la nube, sala solo nube, sala solo local y sala mixta) y
con la **guía de pruebas de seguridad del OWASP**, salieron dos bugs reales de
la app y tres fallos de seguridad que la auditoría anterior no cubría.

- **EL DESPLEGABLE DE MODELO NO CAMBIABA EL MODELO DEL CHAT (grave).** Solo
  cambiaba la preferencia global; el chat conservaba el modelo con el que se
  creó y **ese** era el que se usaba al pedir la respuesta. Medido con la app
  real: el usuario elegía `minimax-m3.1-flash:cloud` en el desplegable y la
  petición se hacía a `qwen3-vl:2b` (un modelo **local**). Esto explica el
  reporte del usuario de que "los modelos no se cargaban en la RAM": estaba
  pidiendo un modelo en la nube y la app le contestaba con el local, que se
  descarga a la RAM.
  - **Corrección**: al cambiar el modelo se actualiza el modelo del chat
    abierto (y se guarda, para que sobreviva al reinicio). Las salas de
    expertos no se tocan: cada una tiene los suyos.

- **XSS ALMACENADO (OWASP A03).** Un `.json` importado es contenido **no
  confiable** y se pintaba sin escapar en cuatro sitios: el título de la sala
  (`innerHTML`), el nombre del modelo del mensaje, los atributos del adjunto
  (`data-attachment-id`, `data-attachment-key`) y el id de un prompt (dentro
  de un `onclick`). Un `<img src=x onerror=...>` ejecutaba JavaScript.

- **EL SERVIDOR SERVÍA EL PROYECTO ENTERO.** Por el puerto salían los chats
  exportados del usuario (`tmp_msn/`), los registros de las pruebas, los
  repositorios clonados (`tmp_msn/bases/`) y el código fuente. En Docker el
  servidor está atado a `0.0.0.0`, así que era legible desde la red local.
  - **Corrección**: ahora solo se sirve lo que la app necesita (la página, su
    código, sus estilos, las imágenes y los ficheros de idioma).

- **EL SERVIDOR DE PYTHON ABAJO LOS FICHEROS OCULTOS SOLO EN `GET`.** Un
  `HEAD "/.env"` devolvía 200 y confirmaba que el fichero existe. Además
  generaba un índice con **todos** los ficheros de cada directorio
  (incluidos los ocultos). Ahora se comprueban los dos métodos y no se listan
  directorios.

- **LA COMPROBACIÓN DE ORIGEN ERA DEMASIADO SIMPLE.** Rechazaba cualquier
  origen que no fuera `localhost`, lo que rompía la app en Docker (el
  servidor está atado a `0.0.0.0` y el usuario puede abrirla desde otro
  equipo). Ahora se comparan tres señales, de la más fuerte a la más débil:
  `Sec-Fetch-Site` (no la puede falsear el JavaScript de la página), `Origin`
  frente al `Host` de la petición, y la ausencia de `Origin` (curl o
  scripts). En un servidor local se exige además que el `Host` sea de esta
  máquina, para que un "DNS rebinding" no pueda usar la API.

- **CABECERAS DE SEGURIDAD** en todas las respuestas: `X-Content-Type-Options`
  (`nosniff`), `X-Frame-Options` (`SAMEORIGIN`, contra el clickjacking) y
  `Referrer-Policy` (`no-referrer`: la app carga marked, DOMPurify y
  highlight.js de un CDN).

- **Pruebas**: la auditoría de seguridad crece a 60 comprobaciones y cubre
  ahora las categorías A01, A02, A03, A04, A05, A07, A08, A09 y A10 sobre
  los **dos** servidores y sobre la app. Se añaden 8 pruebas de regresión
  (el selector de modelo y los cuatro XSS).

#### 🌅 La ronda E49: el arranque no llena la lista, el resumen se recuerda y el contexto no se come al modelo (E49)
La ronda de QA (29/11/2026) reporto cuatro cosas. El usuario exporto la
sala **antes y despues** de resumirla, lo que permitio medir exactamente lo
que pasaba.

- **"AL APERTURAR LA APP POR PRIMERA VEZ EN UN ENTORNO LIMPIO, ESTE ABRE
  MAS DE 20 CHATS INDIVIDUALES EN BLANCO. EL USUARIO ELIMINO MANUALMENTE
  TODAS LAS SALAS DE CHAT INDIVIDUALES."** El motivo: **cada arranque
  creaba un chat nuevo** ("Nuevo chat 12", "Nuevo chat 13"...) y lo
  guardaba. Tras un uso normal se acumulaban decenas de chats vacios.
  - **Correccion**: al arrancar se **reutiliza** el ultimo chat vacio (o el
    de bienvenida) en vez de crear otro, y los chats vacios que se han
    quedado se limpian (se conservan 5; no se toca ninguno con
    mensajes, con adjuntos, con el titulo puesto a mano ni ninguna sala).

- **"LA OPCION DE RESUMEN DE CHAT FUNCIONA CORRECTAMENTE, SIN EMBARGO AL
  CONTINUAR CON LA CONVERSACION LOS PARTICIPANTES NO 'RECUERDAN' NADA
  ANTES DEL RESUMEN"** (el usuario tuvo que readjuntar el codigo cuatro
  veces). Medido en el HAR: el resumen **si se mandaba** (1653 caracteres,
  integros, en las 8 peticiones posteriores), pero:
  1. Iba como un turno **`role: "user"`**: el modelo lo leia como si el
     usuario lo hubiera escrito y respondia como si fuera lo primero
     ("Aqui tienes una version completa..."). **Ahora va como
     `role: "system"`**: es contexto heredado, no una pregunta.
  2. El **system prompt** de la sala no decia que existia un resumen.
     Ahora lo dice (y recuerda que lo pendiente sigue pendiente).
  3. El **prompt del resumen** no pedia los nombres de fichero ni lo que
     quedava pendiente: el modelo cerraba el resumen con "no quedan
     preguntas pendientes" cuando el ultimo mensaje decia justo lo
     contrario ("tu codigo no funciona"). Ahora lo pide expresamente (en
     los 22 idiomas).
  4. El **adjunto** se degradaba a 400 caracteres para los turnos
     siguientes (tras resumir, el modelo se quedaba sin el codigo).
     Ahora, tras una compactacion, los adjuntos se **vuelven a mandar
     enteros**, y el extracto de los demas es de 1200 caracteres.

- **"LA CANTIDAD DE ITERACIONES HA LLAMADO LA ATENCION A QA, QUIZAS EL
  PORCENTAJE DE ENVIO DE TOKENS ... ESTE INTERFIERIENDO"**. La respuesta
  es que **no era el presupuesto de generacion, era el HISTORIAL**: el
  prompt de la sala llego a **44.617 caracteres** (varios participantes
  con un bloque de HTML de 28 KB cada uno) y el modelo respondia con **106
  tokens**: se quedaba sin sitio para pensar.
  - **Correccion**: en el historial compartido, el **codigo de otro
    participante no se copia**: se deja una marca con su tamano ("[codigo
    html: 1.204 lineas, 28.431 caracteres]"). Con los datos reales del
    export del usuario, el historial paso de **39.122 a 6.059 caracteres**
    (6,5 veces menos).

- **LAS VERSIONES QUE EL MODELO REESCRIBE NO SE PIERDEN.** Cuando el
  modelo reinicia la respuesta (escribe el documento otra vez), la app se
  queda con la version nueva (una sola version coherente es mejor que
  tres copias), pero **la anterior se guarda plegada** en el mensaje: el
  usuario puede haberse copiado o descargado esa version (pasó el
  29/11/2026 con un `index.html` que se descargo y luego dejo de estar en
  el historial).

- **LO QUE NO ERA UN FALLO DE LA APP** (comprobado en el HAR): dos de los
  veinte ficheros descargados tienen JavaScript roto (`continue` fuera de
  bucle y una variable declarada dos veces). El fragmento `ción = cx * dx`
  lo escribio **el propio modelo en su razonamiento** (repetia el
  fragmento al planear el codigo), no la app: el texto almacenado es byte
  a byte lo que devolvio el servidor.

- **EL RAZONAMIENTO QUE SE COME EL PRESUPUESTO.** Medido el 29/11/2026 con
  `qwen3-vl:2b` en local: 7.800 tokens de razonamiento y **162
  caracteres** de respuesta. El modelo terminaba "bien" (`done_reason:
  stop`), asi que la app lo daba por bueno y el usuario se quedaba con un
  parrafo y ninguna pista. Ahora la respuesta se marca como incompleta
  (el usuario puede continuarla), se avisa por consola y el siguiente
  turno de ese modelo va **sin razonamiento**.

- **LA SUITE DICE QUE PRUEBA HA FALLADO.** El runner contaba ("1 grupos con
  error") pero no decia cual. Ahora lo dice (`E2E <fichero>: el proceso
  termino con codigo N`). Ademas, la E2E del razonamiento en vivo (que usa
  un modelo **cloud**, con latencia variable) espera lo mismo que la app
  (10 minutos) y acepta los casos que la app ya ha avisado.

### 🛠 Arreglado

#### 💾 La ronda E48: los chats no se pierden, la costura no rompe el codigo y el buscador se queda (E48)
La ronda de QA (29/11/2026) reporto cuatro cosas y, al revisar el export de
la sala (37,9 MB), el HAR y el log del navegador, aparecieron cuatro mas.

- **"AL CERRAR LA APP Y VOLVERLA A INICIAR, SE PIERDEN TODOS LOS CHATS, ES
  COMO SI SE HUBIERA LIMPIADO LA CACHE DEL NAVEGADOR".** El log de arranque
  lo confirma: `📦 Object store 'attachments' creado` (el IndexedDB se
  creaba **de cero**) y `Estado guardado en localStorage: (ninguno, es el
  primer arranque)`. El navegador habia borrado sus datos (Safari con
  "borrar el historial al cerrar", ventana privada, ITP o el cuota de 5 MB
  lleno) y los chats, que vivian **solo** en el localStorage, se fueron con
  ellos.
  - **Correccion**: los chats se guardan **tambien en el disco**, en
    `~/.msn-ai/chats.json`, a traves de una API del servidor local
    (`/api/msn-chats`, en `tools/chats-api.mjs`). Al arrancar, la app
    compara las dos copias y se queda con la **mas reciente**: si el
    navegador no tiene nada (o tiene una copia mas vieja), se restaura la
    del disco.
  - Ademas, `saveChats()` ya no puede romper la app: si el navegador no
    tiene sitio (cuota llena), **avisa al usuario** en vez de lanzar una
    excepcion en silencio.
  - Los lanzadores de macOS, Linux, Windows **y Docker** usan ahora un
    servidor con esa API. Y como **no todos los equipos tienen Node**
    (macOS no lo trae de serie y la imagen de Docker es
    `python:3.11-slim`), se escribio tambien `tools/server.py`: el
    servidor de Python del proyecto tiene **la misma API**, asi que la
    copia en disco existe en cualquier despliegue.

- **"EL BOTON DE BUSCAR EN EL CHAT ACTUAL NO FUNCIONA CORRECTAMENTE,
  RESALTA LA PALABRA BUSCADA, PERO NO LA MANTIENE RESALTADA SI SE CIERRA
  EL MODAL, LA OPCION DE LIMPIAR NO SE PUEDE VERIFICAR, EL BOTON BUSCAR DEL
  MODAL NO FUNCIONA".** El "Buscar" y el "Limpiar" funcionan (comprobado en
  un navegador real); lo que no funcionaba era que **al cerrar el modal se
  quitaba el resaltado**. Ahora el resaltado **se queda** (para quitarlo
  esta el boton "Limpiar Resaltado", que deja el campo vacio y el contador a
  cero para que se pueda comprobar).

- **"EN LA SALA DE EXPERTOS CLOUD SE TUVO QUE SOLICITAR A UN LLM QUE
  CONTINUE ENTREGANDO SU RESPUESTA EN VARIAS OPORTUNIDADES SEGUIDAS, AL
  FINAL TERMINO DE ENTREGAR SU PROPUESTA DE CODIGO, PERO ESTE NO
  FUNCIONO".** Reconstruyendo la costura con las respuestas crudas del HAR
  (6 llamadas al servidor) se vio que la app **introducia** la corrupcion:
  - Se metia un `\n` en la costura y se partia un token a media palabra
    (`"        ai"` + `"        Score: 0,"` -> `"ai\nScore: 0,"`), que
    rompe el JavaScript.
  - Se perdia la **sangria** del fragmento nuevo.
  - Y lo mas grave: cuando el modelo **reinicia** la respuesta (escribe el
    documento otra vez), la app **concatenaba las dos versiones**: el
    usuario recibia un fichero con **tres copias** del codigo y la prosa
    del modelo metida dentro.
  - **Correccion**: la costura pega el token partido **entero** y conserva
    la sangria; y se **detecta el reinicio** (si el fragmento nuevo
    repite un trozo largo de lo ya escrito, se conserva solo lo unico y se
    pega la version mas reciente). Con los datos reales del HAR: el
    resultado pasa de 92.972 caracteres con 3 copias del documento a
    **28.430 con una sola** (que es el codigo que el modelo entrego al
    final, y que ya compila).
  - Ademas, el texto fusionado **se vuelve a limpiar** (basura de otro
    idioma y repeticiones degeneradas) y el **razonamiento** del primer
    intento **no se tira** al reintentar sin razonamiento (se perdian
    57.989 caracteres).

- **"LA OPCION DE RESUMEN DE CHAT NO FUNCIONA CORRECTAMENTE, NO SE MARCA
  LA LINEA HASTA DONDE SE REALIZO".** El marcador de compactacion decia
  *cuantos* mensajes se habian sustituido, pero no **hasta donde** llegaba
  el corte. Ahora la linea divisoria dice el ultimo mensaje que se
  sustituyo (con su hora y su modelo), como el punto de "/compact" de Zed.

- **La respuesta ya no "pierde" el aviso de estar cortada.** El export y el
  .txt registraban una respuesta **completa** como "cortada" (5 caracteres
  de otro alfabeto en medio de 10.857) y, al revés, una respuesta que se
  habia partido **cinco veces** aparecia como completa. Ahora:
  - La corrupcion **en medio** de una respuesta coherente se limpia sin
    marcar la respuesta como incompleta (solo si esta en la cola, o si el
    modelo reescribe la respuesta).
  - El .txt exportado deja constancia de **cuantas veces** se tuvo que
    continuar cada respuesta.

- **Las descargas ya no se llaman igual** (E47) y **el buscador encuentra
  la palabra** (E47) siguen funcionando.

#### 🔇 La ronda E47: la consola limpia, el buscador que encuentra la palabra y la costura que no rompe el codigo (E47)
La ronda de QA (28/11/2026) reporto cuatro cosas y, al revisar el export de
las conversaciones (37,8 MB) y el HAR, aparecieron dos mas.

- **"EN LOS MENSAJES DE LA CONSOLA DEL BROWSER SE PRESENTAN MENSAJES DE
  CARGA FALLIDA DE ARCHIVOS .JS O SIMILARES".** El origen eran **siete 404**
  (medidos en el HAR de las pruebas):
  - `build/highlight.min.css`: esa ruta **no existe** en el CDN (la que
    funciona es `build/styles/github.min.css`). Ademas estaba cargada dos
    veces. Corregida: se quita la rota y el tema se pide una sola vez.
  - `languages/cobol.min.js`, `rpg`, `abap`, `pascal`, `asm` y
    `objective-c`: la app pedia al CDN el lenguaje **tal cual lo escribia
    el modelo**, y highlight.js 11.10 **no tiene** esos lenguajes (ni
    `mermaid`, `vue`, `zig`…). Cada uno era un 404 en la consola.
    - **Correccion**: una **lista blanca de los 192 lenguajes** que si
      existen y una **tabla de alias** (`ps1` → `powershell`, `yml` →
      `yaml`, `sh` → `bash`, `objc` → `objectivec`, `asm` → `x86asm`…). Solo
      se pide lo que existe; lo que no existe se queda en texto plano, que
      es lo correcto. La consola queda **limpia**.

- **"EL BOTON DE BUSCAR EN EL CHAT ACTUAL NO FUNCIONA CORRECTAMENTE,
  RESALTA LA PRIMER LETRA DE LA PALABRA BUSCADA PERO LUEGO ELIMINA EL
  RESALTADO Y NO SE LOCALIZA LA PALABRA BUSCADA".** Causa encontrada
  reproduciéndola en un navegador real: al desenvolver el `<mark>` el texto
  quedaba **partido en varios nodos de texto** (`M` + `ARCA`). La palabra
  dejaba de existir para el buscador: al escribir `MA` ya no encontraba
  nada. Es decir, **la primera busqueda funcionaba y las siguientes no**.
  - **Correccion**: al limpiar el resaltado se **fusionan los nodos de
    texto** (`Node.normalize()`), y la busqueda se hace sobre el **texto
    continuo** del chat en vez de nodo por nodo. Como bonus, ahora una
    palabra **partida por el resaltado de codigo** (`myVar` →
    `<span>my</span><span>Var</span>`) tambien se encuentra, y la
    navegacion entre coincidencias (Enter / Shift+Enter / F3, contador
    "2 de 7") funciona como el Ctrl+F del navegador.

- **LA CONTINUACION ROMPIA EL CODIGO QUE GENERABA EL MODELO.** Analizando
  el export de la sala de expertos (con las respuestas crudas del HAR
  delante) se vieron dos roturas **introducidas por la app**:
  - Un token cortado a mitad (`num_predict` se agoto) se partia con un
    salto de linea: `mov $` + `60, %rax` quedaba `mov $\n60, %rax`, que
    ya no ensambla. **Correccion**: la costura **no mete nada** entre las
    dos partes.
  - La **sangria** del principio del fragmento se perdia (un `.trim()`), de
    modo que la linea siguiente del HTML se quedaba pegada a la anterior y
    el bloque quedaba descuadrado (41 `<div>` y 43 `</div>`). Ya lo
    complained el usuario: *"al descargar el codigo generado y hacerlo
    funcionar se presentan errores"* y los propios modelos de la sala
   (encontraban errores introducidos). **Correccion**: se conserva la sangria.

- **UNA RESPUESTA TERMINABA OBLIGABA A PULSAR "CONTINUAR".** La sala
  devolvio una respuesta **completa** de 10.857 caracteres con 5
  caracteres CJK en medio, y la app la marcaba como *"llegó corrupta,
  puedes continuar"*: el usuario pulsaba Continuar sobre algo ya acabado
  y el modelo se ponia a escribir otra vez.
  - **Correccion**: la corrupcion **en medio** de una respuesta coherente se
    limpia **sin** marcar la respuesta como incompleta. Si esta en la
    **cola** (la respuesta se corto ahi) o si el modelo **reescribe** la
    respuesta desde el principio (la repetir, que es el sintoma de la
    E41), si se marca y se puede continuar.

- **LAS DESCARGAS SE LLAMABAN TODAS IGUAL.** El usuario se encontraba con
  `index.html`, `index (1).html`, `index (2).html`… `index (5).html` en la
  carpeta de descargas: el sistema ponia los numeros porque dos ficheros
  tenian el mismo nombre. **Correccion**: el nombre se hace unico dentro
  de la sesion (`index.html`, `index-2.html`, `index-3.html`).

- **LAS VALLAS DE CODIGO CON TEXTO SE PARTIAN.** Un ```python
  title="Ejemplo.py"``` se partia en dos lineas, lo que rompia el bloque
  (en el `.txt` exportado aparecia la valla desnuda y el texto de al lado
  como un parrafo suelto). En CommonMark el info string puede ser
  cualquier cosa: **se deja intacto**.

#### 🆘 La ronda E46: el turno que se queda sin respuesta y el resaltado (E46)
La ronda de QA (28/11/2026) reporto cuatro cosas.

- **"EN UN CHAT INDIVIDUAL LOCAL SE VE EL RAZONAMIENTO Y LAS ESTADISTICAS
  PERO NO LA RESPUESTA, Y OLLAMA SIGUE TRABAJANDO".** Medido en el registro:
  `bonsai-2:4b` se gasto **todo** el presupuesto razonando (2.065 caracteres
  de razonamiento, **0 tokens de respuesta**), la app detectaba el caso y
  reintentaba sin razonamiento (bien), pero **el usuario no se enteraba**:
  el mensaje se quedaba VACIO y el tiempo de espera calculado era de
  **2.700 s (45 minutos)**. El usuario tiro de la consulta a mano a los
  577 s pensando que la app se habia colgado.
  - **Correccion**: ahora hay un **aviso de estado** (distinto del de error,
    con su propio estilo) que dice en pantalla *"El modelo gastó todo su
    presupuesto razonando y no llegó a responder. Se reintenta sin
    razonamiento…"*, y **cuánto va a tardar** cuando la espera es larga
    (*"Con este modelo esto puede tardar unos 45 minutos"*). Sin eso, el
    mensaje a medias era indistinguible de una app colgada.
  - Y cuando el turno termina **sin respuesta**, el mensaje lo dice
    claro en vez de dejar un pie de estadisticas como si fuera la
    respuesta.

- **"EL DETECTOR DE RESPUESTAS DEGRADADAS FUNCIONA A VECES Y EN OTRAS
  NO".** Medido con el export de las pruebas: `minimax-m3.1-flash:cloud`
  devolvio una respuesta de **40.422 caracteres** con `"## 33. Many"`
  repetido **79 veces** (y antes `"## 33. English : strings"` repetido) y
  **la app lo guardo TODO**. El detector solo buscaba **la misma palabra**
  repetida 20 veces ("ethical" x 3.343), asi que un bucle de *lineas* se
  le escapaba.
  - **Correccion**: se detecta tambien el **bloque de lineas repetido**
    (1, 2, 3 o 4 lineas repetidas 10, 6, 4 o 3 veces). Se ignoran las
    lineas vacias, porque el modelo separa sus repeticiones con una linea
    en blanco. La deteccion sigue funcionando **en vivo** (durante el
    streaming), asi que el usuario no ve la racha.

- **"LA CORRUPCION DE OTRO ALFABETO NO SE LIMPIA SIEMPRE".** El detector
  exigia una letra latina **despues** del fragmento corrupto, asi que la
  corrupcion **al final del texto** (que es como llega en el streaming:
  `"se相对于"`, `"datos来自"`, `"sistema常用"`) **no se limpiaba nunca**.
  Ahora basta con que el fragmento este pegado a una palabra latina por
  detras, y se deja un espacio para que las palabras no se peguen
  ("una特征villeza" -> "una villeza"). Los 7 casos reales del HAR se
  limpian y un texto legitimo en chino no se toca.

- **"EL RESALTADO DE PALABRAS RESERVADAS ES MUY-POOR"** y **"PARA EL
  MARKDOWN, UN BOTON QUE MUESTRE EL RENDERIZADO"**. El bundle de
  highlight.js que se carga por CDN es el "comun": solo trae **36
  lenguajes** (PowerShell, Dockerfile, Mermaid, Vue, Svelte, awk, sed,
  LaTeX, Prolog... se quedaban sin resaltar).
  - **Correccion**: los lenguajes que falten se piden **bajo demanda** al
    CDN (solo el que aparece) y, cuando llegan, el chat se repinta con el
    resaltado. La URL es la del paquete `cdn-assets` (la que llama a
    `hljs.registerLanguage`): la del paquete `highlight.js/lib` es
    CommonJS y no funciona en el navegador.
  - **Y en un bloque de markdown hay un boton "👁 Ver renderizado"** (al
    lado del de copiar) que sustituye el codigo por el documento ya
    renderizado (titulos, listas, tablas), que es justo lo que se quiere
    ver cuando el modelo escribe un manual.

#### 🆘 La ronda E45: el buscador del chat y los ejemplos de codigo (E45)
La ronda de QA (28/11/2026) reporto tres cosas. **La primera no era lo que
parecia**: los titulos de los botones no tenian la respuesta del modelo
puesta a proposito: **se la comian**.

- **"LAS RESPUESTAS DE LOS PARTICIPANTES SE ESCRIBEN EN LOS TITULOS DE LOS
  BOTONES COPIAR, DESCARGAR Y DESCARGAR TODO".** La causa real era **el
  buscador**: hacia `messagesArea.innerHTML.replace(...)` sobre TODO el
  HTML, **atributos incluidos**. Al caer dentro de un `title="..."` o de un
  `data-code="..."`, el `<mark style="...">` traia comillas que cerraban el
  atributo, el HTML se rompia y **el boton se comia el resto del markup**: el
  codigo del modelo y el texto que venia detras.
  - **Correccion**: el buscador resalta **solo en los nodos de texto** (con un
    `TreeWalker`, el mismo metodo que usa **Open WebUI**), nunca en un
    atributo. Al limpiar se desenvuelve el `<mark>` (no se restaura el HTML
    entero: asi no se pierde el estado de los bloques de razonamiento).
  - Ademas, el `title` deja de estar permitido entre los atributos que
    DOMPurify deja pasar, para que ningun HTML del modelo pueda inyectar
    titulos en el chat.

- **"EL BUSCADOR NO RESALTA LA PALABRA Y NO HAY NAVEGACION ENTRE LAS
  COINCIDENCIAS"**. Ahora el buscador del chat actual funciona como el
  **Ctrl+F de un navegador**:
  - **Ctrl+F** (o Cmd+F) abre el buscador del chat actual (se intercepta
    para que no salga la barra del navegador, que no funciona dentro de la
    ventana de la app).
  - **Enter** va a la siguiente coincidencia y **Shift+Enter** a la anterior;
    **F3** (o Ctrl+G) tambien navega; **Escape** limpia y cierra.
  - Se busca **mientras se escribe** y hay un **contador** ("3 de 12"), con
    la coincidencia actual distinguida del resto.
  - La clave de traduccion del contador esta en los **22 idiomas**.
  - La busqueda **sobrevive a un re-render** del chat (si llega un mensaje
    mientras se busca, las marcas se vuelven a aplicar).

- **LA APP SE CONGELABA CON MENSAJES LARGOS (y era el streaming, no el
  render).** Durante el streaming la app repintaba el markdown **completo**
  cada 50 ms. Con la respuesta real de QA (44.473 caracteres) ese render
  cuesta **138 ms**: el hilo principal estaba ocupado el **275 %** del
  tiempo (o sea, siempre), y por ahi venia el congelamiento que reporto el
  usuario.
  - **Correccion**: el throttle del streaming **se adapta al coste real** del
    ultimo render (entre 50 ms y 400 ms). Con el mismo mensaje, el hilo
    principal pasa del 275 % al **40 %**: el texto sigue creciendo en
    pantalla (2-5 veces por segundo, que es lo que se ve) y la app
    responde.

- **EXPORTAR UN CHAT CON UN PDF GRANDE CONGELABA LA APP.** Medido el
  28/11/2026 con el PDF de la prueba (27 MB, 361 paginas): el monitor de
  la app avisaba *"HILO PRINCIPAL BLOQUEADO por 2.382 ms"* justo despues de
  exportar. Tres causas:
  1. El base64 se hacia **concatenando 27 millones de caracteres de uno en
     uno** (2.246 ms medidos). Ahora se hace **por trozos de 32 KB**: 392 ms
     (5,7 veces mas rapido, con el mismo resultado).
  2. El JSON se serializaba **DOS veces** (una para medir el tamano y otra
     para el fichero). Ahora **una vez**.
  3. No se cedia el hilo en ningun momento, asi que el aviso "Exportando..."
     no llegaba a pintar. Ahora se cede antes de la parte pesada.
  - Ademas, si la exportacion pasa de 5 MB, el usuario **recibe un aviso**
    (con traduccion en los 22 idiomas) para que sepa que va a tardar.
  - El mismo arreglo se ha aplicado a **"Exportar chats seleccionados"**,
    que tenia el mismo doble serializado.

- **"LOS EJEMPLOS DE MUCHOS LENGUAJES NO SE PRESENTAN BIEN EN MARKDOWN Y
  ALGUNOS ACUMULAN EN UN SOLO BLOQUE"**. Medido con la respuesta real de
  QA (100 ejemplos de lenguajes):
  - **La sangria del markdown se colaba en el codigo.** Los participantes
    escriben las vallas indentadas ("   ```java") y el contenido tambien.
    En markdown esa sangria se le quita a las lineas del bloque; aqui no se
    quitaba, asi que **cada linea del codigo salia con 3 o 4 espacios de
    mas**. Ahora se quita la sangria de la valla (y la sangria PROPIA del
    codigo se conserva).
  - **Los bloques se acumulaban en uno solo.** La valla de cierre se
    buscaba con una heuristica de "numero par de vallas" que, cuando la
    respuesta se cortaba a media linea, unia todos los bloques siguientes en
    uno (con el resaltado del primer lenguaje). Ahora la valla de cierre es
    la **primera valida** (regla de CommonMark) y la excepcion se limita a
    los bloques de **documentacion** (un ejemplo de markdown con vallas
    dentro).
  - **Cada descarga tiene ahora un nombre distinto y util.** Con 100
    ejemplos salian "code.txt", "code (1).txt", "code (2).txt"... Ahora el
    nombre se completa con lo que el modelo escribe justo antes del bloque
    ("6. **Prolog**" -> "code-prolog.txt"), y el fichero **ensamblado**
    ("Descargar todo") se llama distinto del bloque suelto
    ("index.html" y "index-completo.html"), para que el sistema no ponga
    el "(1)" que se quejaba el usuario.

#### 🆘 La ronda E44: como se presenta el codigo (E44)
La ronda de QA (28/11/2026) reporto seis cosas sobre la **presentacion del
codigo** en la sala de expertos y en los chats individuales. Todas tenian la
misma raiz: **el markdown se le daba a `marked` tal cual**, y `marked` (que
entiende los bloques de codigo por su cuenta) hacia lo que le pedian.

- **"EL MARKDOWN SE PRESENTA MAL CUANDO SE CONTINUA UNA RESPUESTA".** El
  bloque de codigo se partia al continuar la respuesta. Causa: la valla de
  cierre (`` ``` ``) se queda pegada al texto y `marked` la toma como parte
  del codigo; ademas, un `\r` suelto rompia el markdown entero.
  - **Correccion**: los bloques de codigo se **extraen antes** de `marked`
    (metodo nuevo `protectCodeBlocks`), se vuelven a poner **despues**
    (`restoreCodeBlocks`), y el texto se normaliza (`\r\n` -> `\n`).
  - El orden importa: **el codigo se protege ANTES que las matematicas**,
    porque dentro de un bloque de codigo un `$\rightarrow$` es codigo, no una
    formula.

- **"LOS EJEMPLOS DE MARKDOWN DESTRUYEN LA PRESENTACION DEL RESTO DEL
  CHAT".** Cuando el modelo enseña un ejemplo de markdown (que lleva vallas
  dentro), `marked` cerraba el bloque en la valla INTERNA y el resto de la
  respuesta se renderizaba como parrafo.
  - **Correccion**: el cierre de un bloque se busca de forma que el texto
    que queda despues tenga un numero **par** de vallas. Asi el ejemplo se
    muestra entero. Tambien funciona con las vallas de 4 backticks
    (`````markdown ````), que es como el modelo envuelve un manual.

- **"EL CONTENIDO DEL BLOQUE SE QUEDA PEGADO A LA IZQUIERDA Y DEJA UN HUECO
  VACIO A LA DERECHA".** El `<code>` era `display: inline`, asi que no
  ocupaba el ancho del bloque.
  - **Correccion**: `.message-content pre code` es `display: block` con
    `width: max-content` y `min-width: 100%`.

- **"EL BLOQUE DE CODIGO NO TIENE ALTURA MAXIMA Y EMPUJA EL RESTO DEL
  CHAT".** Un bloque de 200 lineas ocupaba media pantalla.
  - **Correccion**: `max-height: 420px` con desplazamiento vertical **y**
    horizontal (las lineas largas no se cortan), igual que el bloque de
    razonamiento.

- **"EL CODIGO NO SE RESALTA" (el usuario lo compara con Zed).** No habia
  resaltado: **`marked` v12 IGNORA `setOptions({highlight})`**.
  - **Correccion**: renderer propio (`renderCodeBlock`) que usa
    `hljs.highlight(code, {language, ignoreIllegals: true})` — el mismo
    enfoque que usa **Open WebUI**. Se carga el tema `github.min.css` de
    `highlight.js` y hay un CSS de respaldo por si el CDN no esta.

- **"LA DESCARGA USA SIEMPRE EL MISMO NOMBRE Y EL SISTEMA ANADE
  '(1)', '(2)'..."**. Medido con la respuesta real de la prueba: se
  descargaron `code (1).txt`, `index.php`, `main (1).cpp`, `query (2).sql`...
  - **Correccion**: el nombre lo decide **el modelo** ("Archivo:
    culebrita.cpp"), con tres reglas:
    1. Solo se usa un nombre cuya **extension encaja** con el lenguaje del
       bloque (un bloque bash **no** se llama `conio.h` porque ese nombre
       ande por ahi; un `#include <unistd.h>` no es un fichero del
       documento).
    2. Si varios bloques comparten nombre, se distinguen con el **titulo de
       su seccion**: `esquema-mysql.sql`, `esquema-sql-server.sql`,
       `esquema-oracle.sql` (en vez de `esquema (1).sql`).
    3. Si no hay nada mejor, se usa el nombre del lenguaje con un sufijo
       numerico (`main-2.cpp`), **nunca** el "(1)" que pone el sistema.
  - Ademas, el fichero descargado **lleva su tipo MIME** (un `.html` se
    abre como HTML, no como texto plano) y **no lleva punto colgando** si no
    tiene extension (un `Dockerfile`).

#### 🆘 La ronda E43: la continuacion NO rompe el codigo (E43)
La ronda de QA (28/11/2026) reporto dos cosas y las dos tenian causas
distintas. **La primera conclusion del usuario era incorrecta** (y esa es la
parte importante de esta ronda): el codigo generado NO lo habia roto el boton
"Continuar".

- **SALA DE EXPERTOS CLOUD: "el codigo tiene errores, los han encontrado los
  LLM de la sala".** Medido con los registros de la prueba (HAR de 14 MB +
  export de la sala):
  - El codigo que la app tiene esta **COMPLETO**: 69.897 caracteres, HTML
    balanceado y las diez funciones de utilidad que la sala echa de menos
    (`extractTextFromItems`, `getPageTitle`, `extractAssets`, `findSignals`,
    `detectMetadata`, `extractOutline`, `highlightText`, `escapeHTML`,
    `escapeRegExp`) todas definidas. Comprobado con el MISMO marked +
    DOMPurify que usa la app: el bloque renderizado sale integro y el boton
    de copiar/descargar entrega los 69.897 caracteres.
  - Lo que paso es que el usuario **copio el codigo a mano** (seleccionando
    70.000 caracteres en el navegador) y **perdio 590 lineas** por el medio.
  - Y al adjuntar ese archivo a la sala, **la app lo recorto A MEDIA LINEA**
    (dejo un "        <div" sin cerrar). El modelo recibio HTML partido,
    concluyo que "el archivo esta truncado" y **reescribio el proyecto
    entero desde cero** (16.377 caracteres de respuesta). El usuario, al
    leer ese analisis, concluyo que la logica del boton "Continuar" habia
    roto el codigo.
  - **Correcciones**:
    - El recorte de adjuntos y PDF se hace ahora **por lineas completas**
      (nuevo metodo `cortarPorLineas`, con dos modos: "inicio" y "cola").
      Verificado con el archivo real de la prueba: antes el recorte dejaba 1
      linea partida; ahora, 0.
    - La cola del recorte **empieza en una linea completa** del original (si
      no, el modelo recibia "div class=..." sin el "<").
    - La marca de recorte dice **las tres cosas**: que se ha recortado, que
      lo que llega son fragmentos completos y que **el archivo original NO
      esta truncado ni roto** (era justo esa confusion la que prolia).
    - `reducePromptForContext` recorta ahora **en varias vueltas**, porque
      la marca nueva es mas larga y el prompt se quedaba por encima del
      limite (el servidor lo rechazaba con un HTTP 400).
  - **Y para que el usuario no vuelva a perder lineas copiando a mano**: el
    boton de descargar del bloque de codigo ahora se llama **"index.html"**
    (antes "code_1735689012345.html"), y hay un boton nuevo **"Descargar
    todo"** que baja todos los bloques de codigo del mensaje de una vez.

- **SALA DE EXPERTOS LOCAL: "el modelo completa la respuesta, aparecen las
  estadisticas, pero sigue procesando y no termina".** Medido: la respuesta
  **si** se completaba (1829 caracteres) y **si** se guardaba; el turno
  **si** se cerraba. Lo que faltaba era la SENAL: en la sala la continuacion
  se hace **sin streaming** (el texto llega de golpe al final), asi que
  habia 20-30 s (modelo local en CPU) sin ninguna indicacion de que el
  modelo estuviera escribiendo.
  - Nuevo aviso **"Escribiendo…"** sobre el mensaje mientras continua (con
    estilo propio y traduccion en los **22 idiomas**).
  - Ademas, la continuacion en la sala ahora **repinta el mensaje**, **guarda
    el texto** y **actualiza el bloque de razonamiento** (antes el texto
    nuevo se quedaba solo en memoria y el razonamiento no se repintaba).

- **Pruebas**:
  - `tests/unit/test_fixes_E43.js` (30 comprobaciones): el recorte por
    lineas (con el caso real del `index_1.txt` de la prueba), el nombre del
    fichero de codigo y el comportamiento de la continuacion en la sala.
  - `tests/e2e/verify_continuar_sala_e43.mjs` (15 comprobaciones, en
    navegador real): la continuacion se ve, el boton de "Continuar"
    reaparece si la continuacion se vuelve a cortar, el aviso de
    "Escribiendo…" sale, y el turno se cierra.
  - **Prueba fragil arreglada**: `verify_stream_partido.mjs` media el mensaje
    1,2 s despues de que empezara a llegar texto, y fallaba sin motivo si
    el stream tardaba un poco mas (medido: fallo 1 de cada 2 suites E2E
    completas). Ahora espera a que el turno **termine**.
  - Actualizados `test_fixes_E25.js` y `test_fixes_E37.js` (el recorte usa
    el nuevo helper).

- **Como lo hace openclaw** (la pregunta que se planteo): NO usa prefill
  (su API no lo permite). Usa un bucle de turnos con presupuesto por turno,
  un aviso en el transcript cuando se alcanza el limite de salida ("The
  model response reached the provider's output limit... Continue with a
  shorter response") y compactacion del transcript. La idea que si se
  aplica aqui es la del aviso explicito al modelo.

- **Bug de markdown encontrado al auditar los 6 exports de la prueba**: un
  modelo que cierra el bloque de codigo escribiendo "```Guarda el archivo
  como index.html" (la valla y el texto en la MISMA linea) hace que marked
  meta ese texto **dentro** del bloque de codigo (y que la propia valla
  "```" aparezca dentro del bloque). El usuario ve el texto en
  monoespaciado y el markdown "no se renderiza bien" (que es lo que se
  venia reportando en las salas).
  - Verificado con el marked 12.0.2 que usa la app: antes el texto queda
    dentro del `<pre>`; despues de normalizar, es un parrafo.
  - Nuevo metodo `normalizarVallasCodigo()`: una valla de cierre tiene que
    estar sola en su linea; si tiene texto detras, se le mete un salto de
    linea. Se aplica en **tres** sitios: al renderizar, al construir el
    prefill (si no, el `openFence` se calculaba sobre un conteo de vallas
    que marked no cuenta igual) y al exportar (para que el fichero se lea
    igual que se ve en pantalla).

- **Auditoria de los 6 exports de la prueba** (2 salas + 4 chats
  individuales): sin respuestas vacias, sin errores dentro del contenido,
  sin repeticiones degeneradas y sin lineas duplicadas. Los unicos
  hallazgos fueron el de las vallas (arriba) y texto en otro alfabeto
  pegado en el **razonamiento** de dos respuestas de minimax
  (el razonamiento se conserva tal cual: es el modelo pensandolo, no el
  texto que se le envia).

- **El boton de descarga del bloque de codigo** (detalle en el CHANGELOG):
  - El nombre del fichero ya no es un numero: `code_1735689012345.html` ->
    `index.html` (HTML), `styles.css` (CSS), `script.js` (JS),
    `main.py` (Python), `README.md` (Markdown)... segun el lenguaje del
    bloque (mapa de 24 lenguajes).
  - Nuevo boton **"Descargar todo"** en el primer bloque del mensaje: baja
    todos los bloques de una vez (que es lo que hace falta cuando el
    modelo entrega 70.000 caracteres que no se pueden copiar a mano).
  - Y el fichero que sale **se puede usar**: si el mensaje trae el HTML,
    el CSS y el JS en bloques separados, se ensamblan en un unico
    `index.html` con el CSS en su `<style>` y el JS en su `<script>`.
    Verificado con un navegador real: el fichero se abre, el CSS se aplica,
    el JS se ejecuta y los botones responden. Antes el fichero llevaba el
    CSS y el JS como texto plano (no funcionaba).
  - Si no hay HTML (por ejemplo, solo Python), se descarga un `.txt` con
    todos los bloques y su lenguaje: no se finge que sea ejecutable.


#### 🧹 Las pruebas ya no dejan basura en el equipo del usuario
La prueba E2E que exporta un chat (`verify_vivo_y_export.mjs`) interceptaba
el blob para leer su contenido, pero **dejaba que la app pulsara el enlace
de descarga**. El navegador guardaba el fichero **de verdad** en la carpeta
de **Descargas** del usuario. Como la prueba se ejecuto muchas veces, se
llegaron a acumular **30 ficheros** `chat-*.txt` ahi, con nombres
larguisimos y numeritos "(12)", "(13)"...

- **Ahora el navegador de las pruebas tiene las descargas DENEGADAS**
  (`Browser.setDownloadBehavior` con `behavior: "deny"` en
  `tests/e2e/helper_cdp.mjs`): ninguna prueba puede escribir en el disco del
  usuario, aunque se le escape un click.
- **Y las pruebas que exportan interceptan el `click` del enlace**,
  capturando el contenido por JavaScript (que es lo que hay que comprobar).
- **Prueba de regresion**: `tests/unit/test_higiene_pruebas.js` (9
  comprobaciones) vigila las dos barreras, que ninguna prueba que exporte
  se quede sin proteger, y que el perfil del navegador headless se borre
  al terminar.
- El README de las pruebas explica el pacto, para que una prueba nueva no
  lo rompa.
- **Verificado**: despues del cambio, la suite E2E completa se ejecuta y la
  carpeta de Descargas del usuario sigue igual (0 ficheros nuevos).
- Los 30 ficheros acumulados se han enviado a la Papelera (no se ha tocado
  nada mas de esa carpeta).

#### 🆘 La ronda E42: el despliegue de Windows queda listo para QA (E42)
La proxima ronda de pruebas la hara el equipo de QA **en una maquina con
Windows**. Al revisar el despliegue de Windows de arriba abajo aparecieron
**cinco fallos reales** que habrian hecho la prueba frustrante desde el
primer minuto (pantalla en blanco, avisos del Firewall, ficheros que no se
pueden crear) y **un fallo que rompia la proteccion de RAM** en Docker.

- **El servidor local escuchaba en TODAS las interfaces.** `python -m http.server`
  sin `--bind` y el servidor Node sin `host` escuchan en `::` / `0.0.0.0`. En
  Windows eso dispara el aviso del Firewall de Windows Defender (que parece un
  fallo de la app) y, peor: **expone la carpeta del proyecto a toda la red
  local**, con los chats exportados dentro.
  - Ahora el servidor Node acepta la direccion de escucha (4.º argumento,
    por defecto `127.0.0.1`) y todos los lanzadores (Windows, macOS y Linux)
    atan el servidor de Python al loopback.
  - Docker **si** mantiene `0.0.0.0` (dentro del contenedor es obligatorio).
  - La URL sigue siendo `http://localhost:PORT`, asi que el origen no cambia
    y no se pierde nada de `localStorage` ni de IndexedDB. Verificado: Node y
    Chrome headless alcanzan el servidor atado a `127.0.0.1` a traves de
    `localhost`.

- **Los nombres de fichero exportados eran invalidos en Windows.** La
  exportacion usaba el titulo del chat tal cual, y `:` `<` `>` `"` `/` `\`
  `|` `?` `*` son **ilegales en Windows**: la descarga fallaba o creaba
  ficheros con nombre vacio.
  - Nuevo metodo `sanitizeFileName(nombre)`: sustituye los caracteres
    ilegales, quita los de control, convierte los espacios en `_`, elimina
    los puntos y espacios del final, recorta a 120 caracteres y, si el
    titulo esta vacio, usa `chat`.
  - Se aplica a la exportacion a `.txt` y a la de `.json`.

- **Docker publicaba la URL interna del contenedor.** `host_info.json`
  decia `ollama_server: "http://ollama:11434"` (la direccion **dentro** del
  contenedor) mientras el navegador usa `http://localhost:11434`. La app
  descarta el fichero porque cree que describe otro servidor, asi que **se
  perdia el limite de RAM del contenedor** y **la proteccion de salas de
  expertos (el bloqueo por RAM) dejaba de funcionar** en Docker.
  - `host_info.sh` acepta ahora la URL que ve el navegador (3.er parametro,
    por defecto la misma) y el entrypoint de Docker se la pasa.
  - `windows/host_info.ps1` acepta lo mismo con `-PublicUrl`.

- **`localhost` en Windows resuelve a IPv6 primero.** `::1` no estaba
  reconocido como "esta misma maquina", asi que la app podia Creer que
  estaba hablando con un servidor remoto. Ahora `::1` y `[::1]` se
  reconocen tanto al decidir si el acceso es remoto como al comparar el
  servidor de Ollama con `host-info.json`.

- **Los `.ps1` descargados vienen bloqueados por la politica de ejecucion**
  (Windows marca los ficheros de internet como "de Internet"). `start.ps1`
  delegaba en `windows\start-msnai.ps1`, que seguia bloqueado: la app no
  arrancaba y el motivo no estaba claro.
  - El lanzador raiz avisa del aviso y explica, con los dos pasos exactos,
    como desbloquear todo el arbol.
  - Ademas se detecta el caso de la **GPO de la empresa**, que IMPIDE
    cambiar la politica con `Set-ExecutionPolicy`: se ofrece la alternativa
    `powershell -ExecutionPolicy Bypass -File .\start.ps1 --auto`, que vale
    solo para esa ejecucion y no cambia nada del equipo.
  - El README trae el bloque de comandos para desbloquearlo y la
    alternativa del bypass.

- **Windows no comprobaba que el servidor respondiera antes de abrir el
  navegador**: pestana en blanco sin explicacion. Ahora hay un bucle de 10
  intentos con `Invoke-WebRequest` y un mensaje claro si el arranque falla.

- **Auditoria propia del despliegue de Windows**: nuevo
  `tests/unit/test_despliegues_windows_e42.js` (41 comprobaciones) que
  vigila todo lo anterior, mas que los `.ps1` conserve el BOM UTF-8 (sin el,
  PowerShell 5.1 los lee como ANSI y los acentos salen rotos) y que no
  usen emojis ni simbolos que la consola legacy de Windows no dibuja.

- **Las rutas con ESPACIOS rompian el arranque en Windows.** Este era el
  fallo mas silencioso de todos: `Start-Process -ArgumentList` **une los
  elementos del array con un espacio y NO los entrecomilla**, asi que en un
  equipo de QA con la carpeta de usuario "C:\Users\Juan Perez\" el servidor
  de Node recibia la ruta partida en varios trozos, no encontraba
  `server.mjs` y **la app abria una pestana en blanco sin decir nada**.
  - Ahora los argumentos que pueden llevar espacios (la ruta del servidor y
    la del proyecto) se entrecomillan a mano, que es la forma que recomienda
    la documentacion de PowerShell.
  - Comprobado tambien que ningun otro `.ps1` pasa una ruta suelta a
    `Start-Process` (el acceso directo del escritorio ya lo hacia bien).
  - Verificado de verdad: el servidor arrancado con los mismos argumentos
    que usa el lanzador de Windows sirve la app por `localhost` (mismo origen,
    asi que no se pierde ni `localStorage` ni IndexedDB) y sigue bloqueando
    el path traversal.

#### 🆘 La ronda E41: la respuesta corrupta del modelo se limpia (E41)
La ronda de QA (mismos pasos que las pruebas del 27/11/2026) destapo **tres fallos que no estaban en los logs**: dos del propio auditor de exports y uno de la app.

- **La respuesta puede llegar CORRUPTA del modelo en la nube.** Medido contra el servidor real con `minimax-m3.1-flash:cloud`: **4 de cada 10 llamadas** devolvian el texto con basura de otro idioma ("Busco grandeza y市场价 spectator impact", "emotionally，移动 and motion"), con la plantilla del modelo asomando ("</think>") y con la respuesta **reescribiendose desde el principio**. No es un fallo de la app (el servidor devuelve el texto asi) ni depende de `think` ni del streaming: pasa igual con `think=false`.
  - No es solo cosmetico: la basura **se reenvia como prefill de la continuacion**, asi que se propaga al turno siguiente y al historial.
  - Ahora la respuesta se limpia antes de mostrarse: se quitan los caracteres de ancho cero, las etiquetas de razonamiento residuales, los trozos de otro alfabeto **pegados** dentro de la frase (una respuesta legitima en otro idioma, con las palabras separadas por espacios, no se toca) y el principio repetido cuando el modelo reescribe la respuesta.
  - El mensaje se marca como incompleto (`truncatedReason: "corrupted"`), aparece el aviso ("La respuesta llegó con texto corrupto del modelo...") y se ofrece **Continuar**, que es la manera correcta de seguir.
  - Aviso nuevo `chat.response_corrupted` en los **22 idiomas**.

- **El auditor de exports (herramienta de QA) tenia dos fallos propios** que ocultaban bugs reales de la app:
  - Partia cada bloque por el **primer `:`**, que en `bonsai-2:4b` o `lfm3-vl:latest` esta **dentro del nombre del modelo**. Analizaba `4b):\n\n...` en vez de la respuesta real: de esos modelos no miraba nunca la respuesta.
  - Marcaba como **cortada** cualquier respuesta que terminara en `</html>`, que es como acaba una pagina web completa.
  - Ademas, el aviso "[⚠️ Respuesta incompleta]" va al final del mensaje y **tapaba el final real** de la respuesta al comprobar si estaba cortada.
  - Con las correcciones, sobre los exports de las pruebas del 27/11/2026: las 24 respuestas de la sala cloud y las 6 de los chats individuales terminan bien, y la unica respuesta cortada (193 814 caracteres) sale marcada **con aviso**.
  - Nuevo: `tests/unit/test_auditor_export_txt.js` (8 comprobaciones; 4 fallan con el auditor viejo).

- **La prueba E2E del razonamiento plegado era INESTABLE.** Iba contra el modelo real de la nube y daba por hecho que el modelo razonaria en esa llamada: un modelo en la nube no razona siempre (y a veces devuelve el texto corrupto), asi que el bloque de razonamiento a veces no llegaba y la prueba fallaba sola. Medido: fallo 1 de cada 3 suites completas.
  - Ahora la FASE A va contra un **servidor simulado** que devuelve siempre razonamiento: lo que hay que comprobar es lo que hace la app con el razonamiento, no si el modelo ha decidido razonar esa vez. La FASE B (que necesita el modelo local de verdad) sigue usando el servidor real.
  - Verificado: 5 vueltas seguidas en verde.

- **`verify_cpu_y_cola.mjs` fallaba sin motivo y tardaba 15 minutos.** La prueba creaba una sala con `qwen3.5:4b` + `llama3.2:latest` (dos modelos LOCALES). En un equipo de 16 GB con Ollama en CPU el **guard de RAM** no deja crear esa sala (medido: 6,41 GB necesarios frente a 6,38 GB de presupuesto), asi que el mensaje se iba a otro chat y la prueba acababa fallando por dos razones que no eran las que queria comprobar.
  - Ahora usa dos modelos locales **pequeños** (la prueba es sobre el TIEMPO DE ESPERA en la cola, no sobre el tamano de los modelos) y, si la sala no se puede crear, **se omite con el aviso del guard** en vez de fallar.
  - La ronda paso de **900 s a 29 s** y ahora comprueba de verdad lo que queria: los dos modelos responden y el que espera en cola conserva su presupuesto.

#### 🆘 La ronda E40: la continuacion avisa y la racha se corta en vivo (E40)
El usuario reporto dos cosas de la experiencia de usuario (pruebas del 27/11/2026) que tenian el mismo origen: **la continuacion no era un turno mas**.

- **Al pulsar "Continuar" no habia ninguna senal de que el modelo estuviera trabajando.** En un turno normal se ve el aviso "IA esta pensando...", el titulo del chat parpadea en azul y aparece el boton rojo de cancelar. Con la continuacion no salia NADA de eso: el modelo tardaba 20-30 s en silencio y el usuario no podia ni cancelarlo.
  - Ahora la continuacion marca el chat como ocupado (un set propio, `continuationChats`, para que el `finally` del primer intento no apague la senal a media continuacion), enciende el aviso de "pensando", hace parpadear el titulo, muestra el boton de detener y repinta la lista de chats.
  - El boton de detener **tambien corta una continuacion** (antes solo miraba `respondingChats`). En la sala hacia falta registrar los controladores de abort de la continuacion: `sendToAIWithoutStreaming` solo guarda el suyo si el array existe, y ese array se borraba al terminar el turno anterior.
- **La repeticion degenerada se cortaba AL FINAL del stream.** El usuario veia la racha (cientos de veces la misma palabra) pintandose entera y solo se corregia cuando terminaba la generacion (o al pulsar "Continuar"). Ahora se detecta **en vivo** (cada 4 tokens se mira la cola del texto, que es donde esta siempre la racha), se corta en el momento, **se aborta la peticion** (el modelo ya no produce nada util y cada token cuesta dinero) y el mensaje se marca como incompleto para ofrecer "Continuar".
  - Detalle: el corte tiene que parar el **bucle de lectura entero**, no solo el de lineas: el navegador puede tener el stream ya en su buffer y seguir sirviendo lineas (medido: el aviso salia 6 veces seguidas y el texto seguia creciendo con la racha).
  - El corte por racha **no** se confunde con "el usuario ha cancelado" (no aparece el aviso de "[detenido]").

#### 🆘 La ronda E39: el boton "Continuar" vuelve a funcionar (E39)
El usuario reporto que el boton "Continuar" no funcionaba. Revisando el HAR, la consola del navegador y los seis ficheros exportados de las pruebas del 27/11/2026 aparecieron **dos fallos distintos**, uno en la sala de expertos y otro en el chat individual.

- **En la SALA DE EXPERTOS la continuacion NUNCA funciono.** El boton daba error ("HTTP 200: empty response") las **cinco** veces que se pulso. El HAR lo explica: la peticion era `[system, assistant(gemma4), assistant(prefill)]` y el servidor contestaba **HTTP 200 con `done_reason: "load"` y contenido VACIO en 0,2 s**. La causa: el historial compartido deja el ultimo mensaje del usuario fuera ("se envia aparte, al final"), pero en una continuacion ese "final" es el PREFILL (un turno `assistant`), asi que el turno del usuario se quedaba sin poner en ningun sitio y la conversacion terminaba en **dos turnos `assistant` seguidos**.
  - Comprobado contra el servidor real: la conversacion tiene que terminar en **UN** turno `assistant`. Con `system + assistant` o con `system + assistant + assistant` el servidor devuelve `done_reason: "load"` y nada; con `system + user + assistant` (la forma de Open WebUI) continua correctamente.
  - El mismo invariante aparece documentado en otra app de referencia: **hermes-agent** avisa de que *"Anthropic Sonnet/Opus 4.6+ reject a trailing assistant-role prefill (400) — use user-role priming for those"* (`batch_runner.py`). Algunos proveedores lo rechazan con un 400 claro; el proxy de la nube de Ollama lo rechaza con un 200 y la respuesta vacia (que es mucho mas dificil de diagnosticar).
  - Ahora la continuacion mete el **turno del usuario** justo antes del prefill (`getLastUserMessageForContinuation`): la forma pasa a `[system, assistant, user, assistant]`.
- **En el CHAT INDIVIDUAL una continuacion sin texto dejaba el mensaje "completo".** Dos modelos locales (`lfm3-vl:latest` y `bonsai-2:4b`) se gastaron **todo** el presupuesto razonando en la continuacion y devolvieron 0 tokens de respuesta. Como el mensaje ya tenia texto, no se lanzaba el error de "respuesta vacia" y el bloque de "respuesta cortada" (que exige contenido nuevo) tampoco lo marcaba: el mensaje se quedaba con `truncated: false` y el texto cortado. El usuario veia una respuesta **incompleta sin boton de Continuar**, y la exportacion la presentaba como si estuviera completa (medido en los `.txt` de las pruebas: dos respuestas cortadas a mitad de frase sin ningun aviso).
  - Ahora una continuacion que no trae texto nuevo **vuelve a marcar el mensaje como incompleto** (el boton sigue disponible) y **se reintenta sin razonamiento** (`think=false`), que es la unica palanca que ofrece Ollama (razonamiento y respuesta comparten presupuesto).
- **La pregunta del usuario tampoco se perdia en el chat individual.** El mismo error que en la sala: el ultimo mensaje del usuario se sacaba del historial ("se envia aparte, al final del prompt"), pero en una continuacion lo que va al final es el PREFILL, no la pregunta. El modelo continuaba su respuesta **sin saber que le habian preguntado** (medido en el prompt real del HAR: *"Historial de conversación: [vacio] + instruccion + Asistente: <final de la tabla>"*). Ahora la pregunta se queda en el historial cuando lo que se continua es una respuesta.
- **Red de seguridad ante `done_reason: "load"`.** Segun la documentacion de la API de Ollama, es la respuesta que devuelve cuando no hay mensajes que procesar ("*If the messages array is empty, the model will be loaded into memory*"). La app lo detecta, lo explica en la consola y **reintenta una vez** si la peticion lleva turno de usuario.
- **Un turno de usuario VACIO tampoco lo procesa el servidor** (comprobado: `[system, user(""), assistant]` devuelve contenido vacio). Ahora la app nunca manda un turno de usuario vacio: usa una frase de reserva.
- **Las pruebas E2E ya no son intermitentes.** `init()` termina con `createNewChat()`, que crea un chat nuevo y lo selecciona: una prueba que interactuaba antes de eso perdia el chat que habia creado (fallos en `verify_prompt_sala` y `verify_compaction_marker`). La app expone ahora `appReady` y las E2E la esperan (`waitForAppReady`). Tres ejecuciones seguidas de la suite E2E completa: 0 fallos.

Verificado contra el servidor real: con el codigo anterior la continuacion de la sala **no entrega nada** (180 s de espera y el mensaje igual); con el nuevo, el modelo continua la lista de números del 1 al 8 en **2,4 s**.

#### 🆘 La ronda E38: el stream partido ya no tira la respuesta (E38)
- **Un chunk de red NO es una linea NDJSON.** La app hacia `chunk.split("\n")` **sobre cada chunk de red**, de modo que si el servidor partia un objeto JSON entre dos lecturas, la app intentaba parsear un JSON **parcial** y el turno entero se perdia. Medido el 26/11/2026 con `qwen3.5:0.8b`: el servidor devolvio **2 112 lineas PERFECTAMENTE VALIDAS** (HTTP 200, 329 834 bytes) y la app fallo con *"Expected ',' or ']' after array element in JSON at position 4089"*. El modelo habia respondido (6 766 caracteres) y la app tiro su respuesta: el usuario veia *"No se pudo obtener respuesta"* y tenia que repreguntar.
  - Ahora el resto del stream se **acumula entre chunks** y la ultima linea incompleta se guarda para el siguiente (el patron canonico de Open WebUI: `src/lib/apis/chats/index.ts`: `buffer += decoder.decode(value,{stream:true}); const lines = buffer.split('\n'); buffer = lines.pop() ?? ''`).
  - Verificado con el NDJSON **real** del HAR de las pruebas, partido en trozos de 1, 7, 64, 1000 y 4096 caracteres: se recuperan **2 111 de 2 111 lineas** en los cinco casos.
- **El tiempo de espera tambien cubria el PREFILL.** El calculo solo miraba los tokens que se pedian generar, no los del prompt: con `llama3.2:latest` en local, el prompt eran **60 334 caracteres (~17 745 tokens)** y la espera maxima eran 360 s, mientras que el prefill de ese prompt **en CPU ya tardaba 98 s**. La peticion moria por tiempo agotado **sin haber generado ni un token** (dos veces seguidas en las pruebas). Ahora la espera incluye el prefill (a 1,5 veces la velocidad de generacion, con un margen del 25 %).
- **La repeticion degenerada se corta y se avisa.** `minimax-m3.1-flash:cloud` se metio en un bucle con **3 343 apariciones seguidas de "ethical"** (158 530 caracteres). La app lo guardaba tal cual y lo reenviaba como **prefill** de la continuacion, con lo que el modelo seguia por el mismo camino. Ahora la racha se detecta (20 apariciones consecutivas de la misma palabra), se corta la respuesta en ese punto (conservando lo util), se marca como incompleta y se ofrece el boton de **Continuar**.

### 🐛 Corregido

- **EL RUNNER DE PRUEBAS SE CONTABA MAL.** Al añadir el grupo de la E45 se
  duplico una etiqueta ("37/38" dos veces) y el resumen anunciaba "37
  grupos" mientras las etiquetas llegaban a "38/38". Un runner que se
  contradice a si mismo no sirve para saber si la bateria esta completa.
  - Ahora las **40 etiquetas** van correlativas (del `1/40` al `40/40`), el
    denominador coincide con el numero de grupos, y el resumen dice
    exactamente cuantos se han ejecutado: *"39 grupos (1 omitida) + 29 E2E"*
    (la prueba en vivo solo corre con `--live`).
  - Y hay una **auditoria del propio runner**
    (`tests/unit/test_auditor_runner.js`) que comprueba lo mismo en cada
    ejecucion: si alguien vuelve a desincronizarlo, la bateria falla sola.
- **EL CSS ROTO HACEIA QUE EL SELECTOR DE NIVEL SE VIERA COMO UN SELECT
  PELADO.** Al anadir el bloque del buscador (E45) se rompio el comentario de
  la seccion siguiente ("NIVEL DE RAZONAMIENTO"): el texto que colgaba se
  parseaba como un **selector invalido** y el parser se comia **todas** las
  reglas siguientes. El `<select>` del nivel de razonamiento se quedaba sin
  fondo, sin borde redondeado, sin cursor y con el texto mas grande.
  - Zed lo avisaba ("17 error(s) en styles.css") y se tomo por un falso
    positivo del LSP: **no lo era**. Ahora hay una prueba
    (`test_fixes_E45.js`) que vigila que el CSS no tenga comentarios sin
    cerrar, que las llaves esten balanceadas y que ningun selector sea texto
    suelto.
- **El `title` ya no se puede colar desde el HTML del modelo.** DOMPurify
  permitia el atributo `title` en las etiquetas que deja pasar: un modelo que
  escribiera HTML crudo podia meter un texto arbitrario en los titulos de los
  botones del chat. Los titulos los pone la app (despues de sanear), asi que
  quitar `title` de la lista no rompe nada.
- **"LA CONTINUACION DEL SALA SALE CON EL MARKDOWN MAL FORMATEADO" (la causa
  raiz estaba en la CONTINUACION, no en el render).** Al continuar una
  respuesta cortada **por dentro de un bloque de codigo**, el modelo no
  cerraba la valla y **todo lo que venia despues se quedaba dentro del
  bloque**: el titulo de la seccion siguiente y el parrafo se veian como
  codigo. Dos bugs lo causaban:
  1. `buildContinuationPrefill` **solo** calculaba el estado de las vallas
     en el camino de la COLA (respuestas largas). Con una respuesta **corta**
     (la de QA: 7.156 caracteres, menos que el limite de 14.000) el prefill
     era la respuesta entera y `openFence` salia **siempre a null**: la app
     **nunca** le decia al modelo "el bloque de codigo que tenias abierto
     sigue abierto".
  2. El conteo de vallas era **ingenuo** (`/```/g`): una valla de **CUATRO
     backticks** (como envuelve el modelo un documento de markdown) se
     contaba como una sola, y una valla de 3 cerraba un bloque abierto con 4.
  - **Correccion**: metodo nuevo `analizarVallas` (el estado de las vallas
    como lo lleva CommonMark: se respeta la longitud y la info string), que
    se usa **siempre**, tambien en el camino corto. Con eso, el prompt
    lleva el aviso "el bloque de codigo que tenias abierto sigue abierto:
    sigue escribiendo su contenido y cierralo con ``` solo cuando lo
    termines" (ya existia en los 22 idiomas; lo que faltaba era activarlo).
- **Las vallas de 4 backticks ya no se parten.** `normalizarVallasCodigo`
  (E43) partia "````markdown" en "```" + "`markdown", rompiendo el bloque
  entero. Ahora respeta la longitud de la valla.
- **El lenguaje del bloque se muestra con su nombre.** "js" se ve como
  "JavaScript", "csharp" como "C#", "py" como "Python" (como lo hace Zed al
  identificar el lenguaje). Ademas, los lenguajes que faltaban en el mapa
  de ficheros (PowerShell, Swift, Kotlin, Dart, Lua, R, Ruby, Perl,
  Objective-C, GraphQL, Diff) ya tienen su extension.
- **La consola ya no muestra un 404 al abrir la app.** Chrome DevTools pide
  solo `/.well-known/appspecific/com.chrome.devtools.json` para ver si puede
  conectarse; el servidor respondia 404 y el usuario lo leia como un error
  de la app (en el registro del servidor aparecian dos 404 en el primer
  arranque). Ahora el servidor responde con un JSON vacio y el 404 desaparece.
- **Las pruebas ya no dejan modelos cargados en la RAM.** Las E2E que hablan
  con un modelo local de verdad lo dejan cargado en Ollama (`keep_alive`), y
  al terminar la bateria el equipo del usuario se quedaba con varios GB
  ocupados (parecia que "la app no carga los modelos en RAM"). El runner
  llama ahora a `tests/tools/liberar_modelos_ollama.mjs`, que le pide a
  Ollama que descargue los modelos cargados. No borra nada del disco: solo
  libera la RAM.
- **El aviso de error ya no va pegado al texto del modelo.** Antes se hacia `contenido += "\n\n---\n\n" + errorMsg`, lo que contaminaba tres cosas: lo que veia el usuario (la respuesta terminaba en un aviso de la app), lo que se exportaba y **lo que el modelo recibia en los turnos siguientes** (leeria su propio aviso de error como parte de su respuesta). El aviso se guarda ahora aparte (`message.errorNotice`) y se pinta como bloque independiente, debajo del contenido.
- **La tolerancia al error de parseo dependia del texto de V8.** Se comprobaba `!e.message.includes("Unexpected")`, pero V8 moderno redacta *"Expected ',' or ']' after array element in JSON..."*: la red de seguridad nunca se activaba. Ahora se distingue por tipo (`e instanceof SyntaxError`).
- **El estado del mensaje ya no se contradice.** Al continuar una respuesta se borraba `truncated` pero **no** `truncatedReason`, dejando mensajes con `truncated: false` y `truncatedReason: "length"` a la vez (medido en la exportacion de las pruebas). Ahora se borran los dos, y tambien el aviso de error anterior.
- **Dos herramientas para analizar las pruebas del usuario**: `tests/tools/analizar_har.py` (resumen de las peticiones a `/api/` del HAR: endpoints, estados, respuestas vacias, lineas NDJSON rotas) y `tests/tools/auditar_export.py` (auditoria del export JSON de los chats: aviso de error dentro del contenido, razonamiento mezclado, repeticiones degeneradas, estado truncado incoherente). Con ellas se vio el fallo real de la E38 en segundos: las ocho respuestas NDJSON del HAR eran **100 % lineas JSON validas** y el export mostraba tres mensajes con el aviso de error **dentro** del texto del modelo.

### ✨ Añadido

#### 🆘 La ronda E37: la continuacion que no cabe y los adjuntos que se acumulan (E37)
- **La continuacion ya no se queda en las estadisticas.** Al pulsar "Continuar" en un chat individual, el modelo se comia todo el presupuesto y devolvia **0 tokens de respuesta**: solo se veian las estadisticas del proceso. La causa (comprobada con el HAR de las pruebas): la app **recargaba los adjuntos** del chat y **reconstruia el prompt con el historial COMPLETO**, asi que el prompt llego a **217 976 tokens para un contexto de 32 768**.
  - El prompt de la continuacion se arma ahora **por partes** (`documento`, `historial`, `prefill`) y se ajusta en tres pasos: (1) se sueltan las intervenciones **mas antiguas** del historial (por intervencion, no por linea: un mensaje de 30 000 caracteres no se reduce quitando lineas), (2) se reduce la cola del prefill y (3) hay una **garantia** de que el prompt cabe (el prefill se recorta a la medida exacta). Con los datos reales de las pruebas, el prompt paso de 217 976 a **12 163 tokens** y el modelo genero 8 585 caracteres continuando el HTML donde se habia cortado.
  - Al continuar **no se recargan los adjuntos ni el PDF**: el modelo ya los leyo en el turno anterior y el prompt de la continuacion no los usa.
- **Los adjuntos ya no se acumulan.** `chat.attachments` guardaba todos los PDF del chat y los mandaba **enteros en cada turno** (691 577 caracteres con tres PDF de 405 paginas). Ahora:
  - el contenido de un adjunto se manda **la primera vez**; en los turnos siguientes solo se manda una **referencia** con su nombre y un **extracto corto** (para que el modelo pueda distinguir un documento de otro);
  - si el usuario **nombra** un adjunto ya leido ("analiza el punto 3 de *informe.pdf*"), se vuelve a mandar su contenido entero;
  - se marca como leido **solo si el turno termina bien**: si la peticion falla, el adjunto sigue pendiente y el usuario no lo tiene que volver a adjuntar.
  - Es el mismo criterio que usa Open WebUI, donde los archivos **pertenecen al mensaje** y no al chat (`backend/open_webui/utils/middleware.py`: *"Chat attachments are already replayed from each user message's files"*).
  - Además, el contenido de los documentos tiene **tope** (el 60 % del presupuesto de entrada): los adjuntos que no caben se mandan como referencia. Asi, tambien los chats antiguos (con tres PDF de 405 páginas) tienen un prompt acotado.

#### 🆘 La E37 tambien funciona con modelos LOCALES (y en salas mixtas) (E37)
Las correcciones de la E37 no son solo para la nube. Medido con las **fórmulas reales de la app** y los datos del servidor (Ollama 0.40.17 en un MacBook Pro Intel de 16 GB):

| Escenario | Contexto por participante | Documento de 9 páginas |
|---|---|---|
| Chat individual, 1 local | 32 768 tokens | **cabe entero** |
| Sala local, 2 modelos | 12 550 tokens | se **recorta** (17 921 caracteres) |
| Sala local, 3 modelos | 4 096 tokens | se **recorta** (5 848 caracteres) |
| Sala mixta (local + cloud) | 32 768 tokens (local) / 32 768 (cloud) | **cabe entero** en los dos |
| Sala solo cloud | 32 768 tokens | **cabe entero** |

Y la **continuación** cabe en todos los escenarios (verificado con una respuesta real de 126 000 caracteres): el prefill se ajusta al contexto (14 000 → 10 665 → 3 481 caracteres segun el caso) y el prompt final queda siempre por debajo del presupuesto.

En la revision aparecieron **dos fallos que afectaban a las salas locales** y que ya estan corregidos:

- **Un documento que no cabia se degradaba a referencia**, con lo que el modelo local respondia **sin ver el documento** (solo con su nombre y un extracto). Ahora se **recorta** (conservando la cabecera y el pie, que es lo que el modelo usa para situarse) y solo si no cabe ni recortado se manda la referencia. Es imprescindible en las salas locales, donde el contexto por participante baja a 4 096 tokens con tres modelos.
- **La garantia final de la continuacion podia AGRANDAR el prefill** que el paso anterior acababa de reducir, con lo que el prompt volvia a no caber (y la garantia era falsa). Ahora el recorte final solo puede **reducir** el prefill nunca mas. Verificado con un barrido de **64 combinaciones** de contexto, historial y tamaño de respuesta: el prompt final cabe siempre.
- **En la sala, todos los participantes reciben lo mismo.** El primer participante marcaba el adjunto como leido y el segundo recibia solo la referencia: los prompts del **mismo turno** eran distintos (medido: 56 015 caracteres para uno y 28 401 para el otro) y los dos modelos acababan respondiendo sobre documentos distintos. Ahora la decision se toma **una vez para toda la ronda** y se les pasa a todos.
- **Las estadisticas de la app ya no se cuelan en el mensaje.** Se concatenaban al final de `message.content`, asi que al continuar quedaban **en medio** del texto (con la respuesta partida en dos) y el modelo leia sus propias estadisticas como parte de su respuesta. Ahora se quitan del historial y del prefill (`stripMetrics`).
- **Las estadisticas son honestas con los modelos en la nube.** Los que Ollama sirve como proxy no devuelven `eval_duration` (la generacion ocurre en remoto): antes se mostraba "Tiempo de evaluacion: 0.00s" y "Velocidad: 0 tokens/segundo", que parece un fallo. Ahora se muestra "-" cuando el dato no existe.

#### 🆘 La ronda E36: la continuacion ahora CONTINUA de verdad (E36)
- **La continuacion se manda como PREFILL**, no como una peticion mas. Antes la app reenviaba el turno parcial del propio modelo **recortado a los primeros 6000 caracteres** y con el prefijo `"[modelo]: "`, asi que el modelo **no veia el final de su propia respuesta**. De ahi los tres sintomas que vio el usuario: volvia a abrir el bloque de codigo (`class="language-css"`), rehacia el punto 6 cuando el 7 ya estaba escrito, y no concatenaba limpio.
  - Ahora, en la **sala**, el final de la respuesta se envia como **ultimo turno `assistant`** (prefill): es lo que hace el renderizador de Ollama (`model/renderers/qwen35.go`: `prefill := lastMessage && message.Role == "assistant"`, que escribe el turno SIN cerrarlo para que la generacion lo siga) y es lo mismo que hace Open WebUI (`backend/open_webui/utils/middleware.py`: `form_data['messages'] = [...messages, assistant_message]`).
  - En el **chat individual** (que usa `/api/generate`) el prompt plano termina con `"Asistente: <final de la respuesta>"`, que es el prefill de `/api/generate`.
  - Si el final completo no cabe en el contexto (una respuesta de 130 000 caracteres son ~38 000 tokens) se envia solo la **cola** (el 25 % del contexto), cortada en un salto de linea. Medido contra `minimax-m3.1-flash:cloud` con la respuesta real de las pruebas: el modelo **sigue dentro del bloque de codigo**, **no lo reabre** y **no rehace los titulos**.
- **La instruccion de continuacion es explicita** (`chat.continue_instruction`, en los 22 idiomas): deja claro que no es una pregunta nueva, que lo que va a continuacion es el final de su respuesta anterior, que no repita nada, que no rehaga titulos ni numeros, que mantenga la numeracion y que, si estaba dentro de un bloque de codigo, siga dentro. Con una instruccion vaga el modelo se negaba a continuar (`minimax-m3.1-flash:cloud` pedia el proyecto completo en vez de seguir escribiendo).
- **La pegada ya no duplica lineas**: si el modelo reescribe la ultima linea que ya estaba escrita (para tener contexto), se busca el solapamiento mas largo entre el final de lo escrito y el principio de lo nuevo y se elimina solo esa parte (`appendWithOverlap`).
- **La continuacion pide el techo del presupuesto**, no el dimensionado optimista: con el dimensionado se volvia a cortar en el mismo sitio y el usuario tenia que pulsar "Continuar" una y otra vez (medido: 4 pulsaciones seguidas).
- **El razonamiento de la continuacion se SUMA** al del turno anterior en vez de sustituirlo.

#### 🆘 La ronda E35: la respuesta cortada deja de ser un error (E35)
- **Boton "Continuar"** en las respuestas que llegan cortadas (chat individual y sala de expertos): el modelo ve su respuesta parcial en el historial y **sigue escribiendo donde lo dejo**, sin razonar (`think=false`). Es lo que hacen Open WebUI ("Continuar") y el resto de apps de referencia; la app oficial de Ollama no impone `num_predict` en el chat (`DefaultOptions()` deja `NumPredict: -1`) y simply no reintenta.
- El aviso de "respuesta incompleta" se pinta **aparte del texto** (debaixo, con su boton) y no dentro: el texto es lo que el modelo dijo y lo que se le reenvia en los turnos siguientes (si el aviso fuera parte del texto, el modelo leeria "⚠️ Respuesta incompleta" como parte de su respuesta).
- La continuacion **respeta el interruptor de razonamiento** del chat (y, en las salas, el del participante): si el usuario ha puesto "Razona" o un nivel, la continuacion razona igual que el resto del turno; si ha puesto "Sin razonamiento", no razona. El boton lo explica en su ayuda.
- La exportacion a `.txt` marca tambien la respuesta incompleta, y al imprimir el boton no sale.
- La continuacion se pide **sin razonamiento**: con `think=false` la respuesta completa tardo 18 s (2634 tokens) frente a 51 s de razonamiento que no cabian en el presupuesto.

#### 🔘 El interruptor de "Razona" se descartaba en silencio (E35)
- El valor "on" (Razona) y "off" (Sin razonamiento) son **controles booleanos**, no niveles con nombre, pero se filtraban como si lo fueran: en cuanto el modelo publicaba su contrato (`{"values":[false,true]}`), "on" no estaba en la lista y se descartaba **sin avisar**. Efecto: la continuacion de una respuesta cortada se quedaba sin razonamiento aunque el usuario hubiera pedido razonar, y el boton "Razona" no hacia nada en los modelos con contrato.
- Ahora `nivelAdmisiblePorModelo` acepta siempre "on" y "off"; el filtro de admisibilidad solo se aplica a los niveles con nombre (low, medium, high, max).

#### 🧠 La ronda E34: los niveles de razonamiento se ofrecen donde de verdad sirven (E34)
- **El ajuste general de nivel ya no puede mentir.** Antes ofrecia siempre los cuatro niveles (`Bajo`, `Medio`, `Alto`, `Máximo`) aunque **ningun modelo disponible los admitiera**. Medido contra el servidor real (Ollama 0.40.17, `/api/show`): **ningun modelo local admite niveles** — su contrato es `{"values":[false,true]}`, es decir, solo encender y apagar — y de los de la nube, `gemma4:31b-cloud` tambien solo admite encender/apagar; solo `minimax-m3.1-flash:cloud` (sin descriptor propio) acepta los niveles legacy del servidor.
  - Ahora la app **consulta el contrato de razonamiento de todos los modelos al conectar** (~0,1 s por modelo, tambien en la nube) y **deshabilita los niveles que ningun modelo admite**, con una nota que explica el alcance. Si el nivel general elegido ya no lo admite nadie, se limpia y se avisa.
  - El nivel que hereda un chat se calcula **por modelo**: un modelo que no admite el nivel general hereda "sin nivel" (decide el modelo) en vez de recibir un nivel que el servidor descartaria en silencio.
- **"Sin nivel (decide el modelo)" vuelve a existir** en el selector del chat y en el de cada participante de una sala. La E31 lo ofrecia y la E33 lo perdio al rehacer el selector: con un nivel general puesto, el usuario **no podia quitarlo** en un chat concreto.
- **El selector del chat ya no se bloquea nunca.** Antes, cuando un modelo se marcaba como "ignora el nivel", el selector **entero** quedaba deshabilitado: el usuario no podia ni encender ni apagar el razonamiento de ese chat. Ahora la marca es **por nivel** (un modelo puede respetar `low` e ignorar `high`: medido con `minimax-m3.1-flash:cloud`, "low" -> 0 caracteres de razonamiento y "medium" -> 144) y el nivel que no se respeta se **marca en la propia lista** en vez de desaparecer.
- La consulta a `/api/show` tiene **limite de tiempo** (8 s): un modelo en la nube que no respondia dejaba la promesa pendiente para siempre.

#### 🛠️ La ronda E33: el boton de la sala, los turnos que se pisan y el nivel que no hacia nada (E33)
- **El nivel de razonamiento ahora se ajusta al modelo de verdad**. El fallo era de la **app**, no de los modelos: la app mandaba un nivel (`low`, `medium`...) a modelos que **solo admiten encendido/apagado**. Ollama **no da error**: descarta el nivel en silencio y aplica el valor por defecto del modelo, que suele ser "razonar a tope" (`model/renderers/thinking.go`, `ResolveThinking`). Por eso el nivel no tenia ningun efecto y el razonamiento se comia el presupuesto de generacion.
  - Ahora la app **lee el contrato de cada modelo** en `/api/show` (campo `thinking`) y **solo ofrece y solo manda lo que el modelo admite**.
  - Verificado contra el servidor real (Ollama 0.40.17): `qwen3-vl:2b`, `qwen3.5:0.8b`, `qwen3.5:4b`, `bonsai-2:4b`, `gemma4:latest` y `gemma4:31b-cloud` declaran `{"values":[false,true]}` (**ninguno admite niveles**) y `llama3.2:latest` declara `{"values":[false]}`. Para esos modelos el selector ofrece **"Razona" / "Sin razonamiento"**, que si funcionan.
  - Si el usuario ha elegido un nivel que su modelo no admite, la app **no se lo manda** (seria descartarlo en silencio): razona como el modelo decida y **avisa** de por que.
- **Los ids `left` y `right` estaban duplicados** en el HTML (uno en la lista de chats y otro en la barra del chat). Se han separado (`iconbar-left` / `iconbar-right`), porque `getElementById` solo devolvia uno de los dos.

#### 🛠️ La ronda E32: el texto ya no parpadea y la RAM se dice bien (E32)
- **El texto ya no parpadea** al escribir en una sala de expertos. La causa: `renderMessages()` reconstruía el area de mensajes con **cualquier** chat, no solo con el que estaba abierto. Una sala que terminaba de responder en segundo plano (o un chat individual que se actualizaba) tapaba lo que el usuario estaba leyendo y lo volvía a pintar. Ahora **solo se pinta el chat abierto**; el estado vive en `chat.messages` y se ve al volver al chat.
- **La RAM de la sala se dice bien** (el cálculo anterior era incoherente):
  - Antes se multiplicaba el **contexto declarado** del modelo (32 768 tokens) por los bytes por token: para dos modelos de 3-4 B eso daba ~8,6 GB **solo de cache KV** y el modal anunciaba "necesitas 14 GB" para una sala que la app ejecutaba sin problema.
  - Ahora el calculo usa el **mismo reparto de contexto** que la sala aplica de verdad, y separa dos cifras: el **piso** (lo que hace falta sí o sí: pesos + contexto mínimo de 4 096 tokens) y lo **recomendado** (el contexto completo que la sala pide). Si el piso no cabe, se avisa; si solo no cabe lo recomendado, el contexto se recorta y se dice.
  - Y se compara con la **RAM total del equipo** (16 GB), no con la RAM libre en el momento del arranque (8,88 GB), que es un número que envejece y que el usuario no entiende como "cuánta RAM tiene mi equipo".
- **Un turno nunca queda en blanco**: si el modelo consume todo su presupuesto razonando y no llega a responder, se entrega lo que pensó (marcado como respuesta incompleta) en vez de dejar el hueco.
- **Se detectan los modelos que razonan aunque se les pida `think=false`**: el reintento "sin razonamiento" era un turno entero tirado (medido con `qwen3.5:0.8b`: 5 558 caracteres de razonamiento y 0 de respuesta, dos veces seguidas). Ahora se anotan y no se vuelven a pagar.
- El aviso del razonamiento **dice lo que pasó**: antes un caso de presupuesto agotado (147 s de 720 s disponibles) se anunciaba como "su razonamiento no deja sitio para la respuesta", que no encajaba con la cifra.
- Traducido a los 22 idiomas.

### 🐛 Corregido

#### 🔇 Errores 400 y 404 en la consola al cargar la app (E36)
- **404**: `.msn-button:active` referenciaba `assets/general/button_border_down.png`, que **no existe** en el proyecto (los assets reales son `button_border.png`, `button_border_focus.png` y `button_border_disabled.png`, todos de 21x21). Cada pulsacion de un boton de ese estilo pedia un asset inexistente. Ahora usa `button_border_focus.png` y marca la pulsacion con el desplazamiento clasico de Windows.
- **400**: el probe de compactacion mandaba a proposito un cuerpo invalido a `POST /v1/responses/compact` para ver si la ruta existia. Funcionaba, pero **dejaba un 400 rojo en la consola del navegador** cada vez que se abria el menu contextual. Ahora se consulta primero `GET /api/version` (que responde 200 y no ensucia nada) y se decide por version: la ruta compacta existe desde **Ollama v0.34.0** (commit `3f77cb6df`, 2026-09-04). Si el servidor no responde a `/api/version` (no es Ollama), se recurre al probe POST de siempre.
- El motivo por el que no se puede compactar **se explica en palabras**: antes se veia el motivo tecnico tal cual ("endpoint-missing", "http-404"...).

#### 🎨 El boton "Continuar" tenia un aspecto raro (E36)
- Combinaba un fondo amarillo plano (`#ffe9a8`) con un `border-image` de 21x21 y un `border-radius` de 3 px: el borde no encajaba con el fondo y rompia la armonia de los botones del proyecto. Ahora usa el mismo lenguaje visual que el resto (`.msn-button`: `button_inside.png` + `button_border.png` con `border-image`), con su estado de hover y de pulsacion.

#### ✂️ El streaming se cortaba y salia un mensaje de error (E35)
- **Medido con el HAR de las pruebas del 26/11/2026** (modelos en la nube): la app hacia **tres peticiones por turno** y el texto ya escrito desaparecia. Secuencia real de `minimax-m3.1-flash:cloud` con un PDF de 361 paginas:
  - 1) `num_predict: 8000` -> `done_reason: length`, **34 881 caracteres de razonamiento** y solo 1631 de respuesta (51 s).
  - 2) `num_predict: 9828` -> `done_reason: length` otra vez, 37 395 de razonamiento y 7680 de respuesta (57 s).
  - 3) `think: false` -> `done_reason: stop`, 11 887 caracteres de respuesta (18 s).
  - El texto de la respuesta se sustitutia por el aviso de error y el usuario veia el corte "de golpe", aunque el modelo siguiera trabajando.
- **Ahora la respuesta cortada con texto NO es un error**: se conserva tal cual, se marca y se ofrece "Continuar". No hay reintento automatico (tres peticiones por turno era el coste) ni mensaje de error.
- **La sala tambien**: antes reintentaba con mas presupuesto y luego sin razonamiento (tres peticiones). Ahora solo reintenta cuando **no hay texto** (ahi no se tira nada); con texto, se conserva y se ofrece "Continuar".
- El presupuesto ya no crece a lo bruto por el camino: el perfil del modelo se sigue aprendiendo, pero una respuesta cortada no dispara una escalada de peticiones.

#### 🧊 La app se congelaba al pedir el contrato de un modelo sin descriptor (E34)
- Un modelo que el servidor declara **sin descriptor** (los de la nube sin contrato propio) se guarda en el mapa de contratos. La app preguntaba por el descriptor usando "¿tiene descriptor?" en vez de "¿ya se ha consultado?", asi que volvia a pedirlo, la peticion cacheada resolvia al instante y el refresco **se llamaba a si mismo en bucle**: el hilo principal se quedaba bloqueado y **la APP dejaba de responder** (la E2E se colgaba sin poder ni imprimir un resultado). Ahora la comprobacion es "**ya se ha consultado**", que es lo unico que evita el bucle.

#### 🔎 Los diagnosticos del editor (Zed) quedan limpios (E34)
- **Cuatro avisos reales** en `msn-ai.js`:
  - `sendToAIWithRetry` documentaba `@returns {Promise<string>}` pero **devuelve un objeto** (`{content, thinking, truncated?}`) desde la E12: el JSDoc mentia y el editor lo marcaba.
  - `sendMessage` guardaba la respuesta en una variable (`response`) que **no se leia nunca**, y calculaba un presupuesto (`safeNumPredict`) que **no se usaba**: codigo muerto.
  - `renderMessages` media el tiempo del scroll y **no lo usaba**: codigo muerto.
  - Se restaban dos `Date` directamente (`new Date(a) - new Date(b)`): funciona en JS, pero el editor lo avisa. Ahora se comparan con `getTime()`.
- **21 avisos de "variable declarada y nunca usada"** en los scripts de pruebas (imports de `CDP` y `sleep` sin usar, constantes de fixtures): eliminados.
- **Las librerias del CDN** (`marked`, `hljs`, `DOMPurify`, `pdfjsLib`, `Tesseract`) y los **globales de Node** de los scripts de pruebas se declaran en `types/globals.d.ts` (sin efecto en tiempo de ejecucion): asi el editor no las marca como "no encontradas" y el aviso deja de tapar los problemas de verdad.
- Se anade **`jsconfig.json`** para que el analizador use el lenguaje del proyecto (ES2022 + DOM) en vez de deducirlo: el proyecto es JavaScript puro y no se compila.
- Los elementos del DOM que se usan como `<input>`/`<textarea>` (`selectionStart`, `select()`) llevan su tipo, para que el editor no los marque como `HTMLElement`.
- El shell sigue limpio (`shellcheck` sin avisos) y los 22 idiomas siguen siendo JSON valido.

#### 🐍 Los scripts de Python (tests/tools) no dan avisos (E34)
- `medir_razonamiento_off.py` tenia **`import functools` DOS veces**: el editor lo marcaba ("functools is imported more than once") y ruff lo bloqueaba (F811 + I001, "Import block is un-sorted or un-formatted"). Ademas `pedir()` devolve un diccionario con valores de tipos distintos y la resta de tiempos (`off["t_total"] - on["t_total"]`) no se podia comprobar.
- Los **333 avisos de basedpyright** (parametros sin anotar, tipos `Any`) que el editor (Zed) mostraba en los scripts de mantenimiento se eliminan con una seccion `[tool.basedpyright]` en `pyproject.toml`, igual que ya se hacia con ruff: se desactivan las reglas de estilo de codigo sin tipos y **se dejan las que detectan fallos** (redeclaraciones, imports duplicados, imports sin usar, errores de tipo en el uso de la API).
- La bateria comprueba ahora que **no haya imports duplicados** (sin depender de ruff: se detecta con un recorrido del propio fichero), que los `from X import` tambien esten ordenados, y el fichero marcado queda formateado con el estilo que declara el proyecto (`ruff format`).

#### 🎨 El boton de nivel por participante no aparecia en las salas de expertos (E33)
- **La causa**: la barra de acciones del chat se alineaba con `float: right` y su `ul` (84 px) era **mas estrecho que sus tres botones** (114 px). El tercero —el de nivel— **se caia a la linea siguiente** (medido: `y=85` en vez de `y=52`) y quedaba fuera de la barra, debajo del area de mensajes: el usuario no lo veia.
- **La solucion**: la barra ahora es **flex** (el orden del DOM es el orden en pantalla, el boton no se cae nunca) y el boton de nivel queda **a la izquierda del de limpiar**, en el mismo renglon. Ademas se corrigieron los **ids duplicados** `left`/`right` (el panel de chats y la barra del chat los compartian).

#### 💬 Las respuestas de los chats individuales se sobreescribian (E33)
- **La causa**: el acumulador de texto era **por chat**. Con dos turnos a la vez en el mismo chat, el segundo vaciaba el buffer del primero y los dos textos se mezclaban: la respuesta de un turno se pisaba con la del otro.
- **La solucion**: cada turno tiene **su propio acumulador y su propio mensaje de IA**. El acumulado por chat queda como simple espejo para la interfaz.

#### ☁️ Una sala solo en la nube no se trata como una local (E33)
- Una sala **sin modelos locales** no depende del hardware de este equipo, pero la app le aplicaba el plan de residencia local y **le bajaba el carril local a 1**: los chats individuales locales que el usuario tuviera abiertos a la vez se ponian en serie. Ahora una sala solo-cloud **no toca el carril local**.

#### 🧊 La app se congelaba al recalcular el nivel (E33)
- Al pedir el contrato del modelo y rehacer el selector al llegar, el refresco **se llamaba a si mismo en bucle**: la peticion ya cacheada resolvia al instante, y cada repeticion pedia otra. El hilo principal se quedaba bloqueado y **la APP dejaba de responder**. Ahora el contrato **solo se pide si aun no se conoce**, asi que el refresco ocurre una vez.

#### 🧮 La respuesta se media dos veces (E33)
- El contenido generado se sumaba **dos veces** al acumulado (`+= tokenContent` y luego `+= tokenBatch`). El perfil del modelo aprendia respuestas **el doble de largas**, y con el se calculaba el presupuesto del turno siguiente.

#### 📐 El tiempo de carga en RAM se mide tambien en el chat individual (E33)
- La app solo cronometraba la **primera llamada a un modelo en las salas**. En el chat individual se usaba siempre una heuristica de tamano (3,5 s por GB), que en un MacBook Pro **Intel** con Ollama en **CPU** era **79 veces mas optimista** que la realidad: cargar `qwen3.5:4b` tardo **905 s** y la app anunciaba **11 s**. Ahora la primera llamada tambien se mide en el chat individual (y se guarda), y el modal de sala avisa de que la primera carga puede tardar bastante mas de lo estimado si el modelo no esta en RAM.

#### 💤 El monitor ya no confunde la suspension con un fallo (E33)
- El aviso "**HILO PRINCIPAL BLOQUEADO por 6819330ms**" (113 minutos) que aparecio en las pruebas **no era un fallo de la app**: la laptop se habia dormido y el navegador no pudo ejecutar el temporizador del monitor. En Javascript no hay ninguna operacion de la app que tarde eso. Ahora un hueco de **varios segundos** se informa como "el equipo se suspendio", y los huecos de 1 a 5 s siguen siendo fallos reales.

#### 🧠 El razonamiento de los modelos locales, medido (E33)
- Con un documento de 9 paginas de contexto y `num_predict: 3000`, en un MacBook Pro **Intel** con Ollama 0.40.17 **en CPU** (16 GB de RAM):

| Modelo | Razonamiento ON | Razonamiento OFF |
|---|---|---|
| `qwen3.5:0.8b` | 310,8 s — 11 389 chars de razonamiento, **0** de respuesta, cortada | **66,3 s** — **4 918 chars de respuesta, completa** |
| `qwen3.5:4b` | 819,2 s — 7 505 de razonamiento + 4 359 de respuesta | 793,7 s — **11 578 chars de respuesta** (2,7 veces mas) |
| `gemma4:latest` | 624,4 s — **25,3 s hasta el primer token** | 602,6 s — **0,7 s hasta el primer token**, 10 653 chars |
| `llama3.2:latest` | **HTTP 400** (no puede razonar: `{"values":[false]}`) | 291,2 s — 4 062 chars, completa |
| `qwen3-vl:2b` | 471,6 s — 10 092 de razonamiento, **0** de respuesta | 457,5 s — **11 010 de razonamiento, 0 de respuesta** (ignora `think=false`) |

- **Apagar el razonamiento no es una comodidad**: con el razonamiento activo, `qwen3.5:0.8b` tarda 310 s en **no entregar nada**. Apagado, el mismo modelo responde en 66 s.
- El presupuesto de generacion es **compartido**: el razonamiento se come los tokens de la respuesta, asi que el mismo techo da 2,7 veces mas de respuesta con el razonamiento apagado.
- El primer token con razonamiento tarda **25 s** (el usuario ve la burbuja vacia); apagado, **0,7 s**. Eso explica el "aparece de golpe" del razonamiento.
- **`qwen3-vl:2b` razona SIEMPRE**, se le pida `think=false` (11 010 chars de razonamiento y 0 de respuesta en los dos casos). No es un fallo de la app: la variante instalada es la de *thinking* y su plantilla no admite `/no_think` (`model/renderers/qwen3vl.go`: `isThinking: true`). La app lo detecta (`modelIgnoraThink`), deja de pagar un reintento inutil y **entrega el razonamiento como respuesta** para que el turno no quede en blanco.
- Herramienta reproducible: `python3 tests/tools/medir_razonamiento_off.py`.
- Verificado **por la app de verdad** (navegador + Ollama real): el selector ofrece "Sin razonamiento", la peticion llega al servidor con `think=false` y la respuesta llega completa (`tests/e2e/verify_razonamiento_off.mjs`).

#### 🎨 La interfaz del nivel de razonamiento (E32)
- El selector de nivel mostraba literalmente **"General ({value})"**: el aplicador genérico de `data-i18n` no sustituye marcadores. Ahora el texto se monta en JS y dice **qué nivel se hereda** ("General: Alto", "General: Sin nivel").
- El botón de nivel por participante se ha movido a la **barra de la derecha, a la izquierda del de limpiar**, y usa el icono del MSN (el mismo del indicador "La IA está pensando") en vez de un emoji sobre fondo blanco.
- Los botones del modal de sala (**"Usar el prompt general"**, **"Cancelar"**, **"Crear Sala"**) **parecen botones**: se les ha puesto el borde redondeado azul y el relleno blanco del MSN (`.msn-button`).
- El selector de nivel del chat individual **tiene el mismo aspecto que los botones de emoticonos** (misma altura, misma tipografía, mismo color).

#### 🧠 El nivel de razonamiento, por chat y por participante (E31)
- El nivel de razonamiento ya **no es solo un ajuste general**: se puede cambiar **por chat** y **por participante de sala**.
  - **Chat individual**: un selector junto a los botones de la zona de texto (al lado de los emojis). Aparece solo si el modelo del chat **razona**; si no razona, no aparece (no hay nada que configurar).
  - **Sala de expertos**: un botón (🧠) en la cabecera que abre un panel con **un selector por participante**. Es justo el valor de la sala: un participante puede razonar a fondo mientras otro responde rápido.
- Cada control ofrece **Heredar** (el ajuste general), **Sin nivel** y los cuatro niveles.
- **Los modelos que no razonan se informan**, no se dejan en blanco: en el panel aparece "Este modelo no razona" y no hay selector.
- **Los modelos que aceptan el nivel pero no lo hacen caso** (medido con `qwen3.5:0.8b`) se marcan y su selector queda deshabilitado con el motivo.
- El nivel **se guarda con el chat** (individual) o **por participante** (sala), asi que sobrevive al cierre de la app y a la exportacion/importacion.
- Traducido a los 22 idiomas.

#### 🧠 El nivel de esfuerzo del razonamiento (E30)
- **Nuevo ajuste** en Ajustes → Avanzado: **Nivel de razonamiento** con cuatro niveles (**Bajo**, **Medio**, **Alto**, **Máximo**) más la opción de no poner nivel (que es el comportamiento de siempre: decide el modelo).
- **No es un presupuesto de tokens**: es una instruccion semantica de "piensa mas o menos". Es justo la palanca que faltaba para los modelos que se gastan el presupuesto razonando y devuelven la respuesta vacia (E29).
- Medido contra el servidor real (Ollama 0.40.17) con `minimax-m3.1-flash:cloud`: **"low" → 0 caracteres de razonamiento**, "medium" → 144, "high" → 151.
- **El contrato del servidor es exacto**: solo admite `low`, `medium`, `high`, `max`, `true` y `false`. Cualquier otra cosa es un HTTP 400 ("invalid think value"), asi que la app normaliza el valor y nunca envia uno invalido.
- **Un modelo que no razona no admite ningun valor de razonamiento** (`false` si; `true` o un nivel, no: HTTP 400 "does not support thinking"). La app lo comprueba antes de enviar nada.
- **En "Bajo" el modo automatico no desactiva el razonamiento**: "razona poco" es justo lo que se ha pedido, y es lo que arregla los modelos locales que se quedaban sin respuesta.
- **Aplica a los dos caminos**: chat individual y salas de expertos.
- **Compatible con servidores antiguos**: si el servidor no reconoce el nivel (Ollama anterior a 0.40), la app reintenta con `think=true` y avisa por consola. El usuario no se queda sin respuesta por un detalle de version.
- **No todos los modelos hacen caso del nivel** (medido): `minimax-m3.1-flash:cloud` con "low" no genero NINGUNO (0 caracteres de razonamiento frente a 144 con "medium"), pero el local `qwen3.5:0.8b` acepta el valor y **razona igual** (9580 caracteres y la respuesta vacia). Cuando la app detecta que un modelo lo ignora, **deja de pedírselo** y avisa: no sirve de nada y cuesta un turno entero.
- El selector se **deshabilita** cuando el razonamiento esta apagado ("Nunca"), para no engaar al usuario.
- Traducido a los 22 idiomas.

#### ➗ Las matemáticas se renderizan en el chat
- Las formulas en LaTeX (`$...$` y `$$...$$`) **ya no se ven en crudo**: `$\rightarrow$` se muestra como `→`. Antes marked v12 las dejaba tal cual, y el proyecto no usaba KaTeX ni MathJax.
- Renderizador propio, **sin dependencias nuevas**: cubre simbolos, griegas, flechas, operadores, fracciones, raices, sub y superindices, y deja el texto tal cual cuando no entiende algo (el usuario ve siempre lo que escribio el modelo).
- El codigo **no se toca**: un `$` dentro de un ejemplo es texto, no una formula. Tampoco se confunden los precios (`$100 y $200`).
- El render afecta al chat, a la **impresion** (que clona el DOM ya renderizado) y a la vista previa.
- Se ha anadido el grupo de pruebas `tests/unit/test_fixes_E23.js` y la prueba de navegador `tests/e2e/verify_matematicas.mjs`.

#### ⚙️ Ajuste de "modelos locales en paralelo" (22 idiomas)
- Nuevo ajuste en Ajustes: **Automatic** (recomendado) / **Siempre** (si caben en la RAM) / **Nunca** (de uno en uno).
- Por defecto decide la app, con datos: si el servidor de Ollama va por **GPU**, se sirven en paralelo los que caben en la RAM; si va por **CPU**, de uno en uno.
- Y la app **mide**: si un modelo se comprueba mas lento con otros en paralelo, lo anota y deja de abrir el carril (el aviso sale en consola y en la interfaz).

#### 🗜️ Resumir la conversación (compactación, como el "/compact" de Zed)
- Nueva acción en el menú contextual del chat: **"Resumir conversación"**. Sustituye los mensajes antiguos por un resumen, dejando sitio para seguir conversando.
- **Es manual, no automático**, y por un motivo concreto: en un equipo lento, compactar sería un turno más de espera, que es justo el problema que se quiere evitar. El usuario decide cuándo le viene bien perder el detalle.
- **Evaluación previa de compatibilidad**, antes de ofrecer nada:
  - El **servidor** de Ollama tiene que admitir el endpoint de compactación (`POST /v1/responses/compact`). La comprobación es **barata**: no llama a ningún modelo, solo distingue un 404 (no existe) de un 400 (existe). El resultado se cachea por servidor.
  - El **modelo** tiene que admitir el mecanismo del servidor: Ollama resume con una llamada a la herramienta interna `create_summary`, así que un modelo sin soporte de herramientas falla. Medido: `llama3.2:latest` falla; `gemma4:latest` funciona.
- **El resumen lo hace el MISMO modelo del chat**: no hay que configurar nada nuevo ni pagar por otro modelo. Si el modelo no puede usar el mecanismo del servidor, se recurre al resumen propio de la app, que también usa ese mismo modelo y sí se puede pedir en el idioma del usuario.
- El resumen se guarda **una vez** en el historial, como mensaje de sistema: en una sala de expertos **todos los participantes lo ven igual**, así que el debate no se desincroniza (si cada modelo resumiera por su cuenta, cada uno tendría una versión distinta de la conversación).
- Si el resumen falla, **la conversación no se modifica**.

#### 📐 El presupuesto de tokens se ajusta al comportamiento real de cada modelo
- La app **mide** lo que cada modelo necesita de verdad (tokens de razonamiento y de respuesta, por separado) y se lo pide en el primer intento, en vez de un número fijo a ciegas.
- Medido en esta máquina: el razonamiento llega a ser el **87 %** del total (`qwen3.5:4b`), y el código anterior duplicaba el presupuesto a ciegas (`4000 × 2`) suponiendo "razonamiento ≈ respuesta". Esa suposición era la causa de las respuestas cortadas.
- **Es un primer intento optimista, no una reducción permanente**: si la respuesta llega cortada, el reintento (E18) pide el techo completo del usuario. Los turnos normales van más rápido y los excepcionalmente largos conservan su presupuesto entero.
- Solo cuentan las respuestas **completas**: una respuesta cortada no dice cuánto necesitaría el modelo.

#### 🧪 La batería de pruebas pasa a formar parte del proyecto
- Los tests estaban en `tmp_msn/`, que está en `.gitignore`: se habrían perdido y **nadie más podría ejecutarlos**. Ahora viven en `tests/`, versionados.
- **Punto de entrada único**: `bash tests/run.sh` (rápido, sin dependencias), con `--live` (contra Ollama real), `--e2e` (navegador) y `--e2e-all` (E2E lentas incluidas).
- **Las pruebas end-to-end ya no dependen de una instalación concreta**: el cliente del Chrome DevTools Protocol, el descubrimiento del navegador y el servidor estático se comparten en `tests/e2e/helper_cdp.mjs` (estaban duplicados en seis ficheros), y la ruta del navegador y los puertos se configuran por variables de entorno (`CHROME_PATH`, `E2E_PORT`, `E2E_BASE_URL`, `E2E_CDP_PORT`).
- El servidor de pruebas ya **no depende de Python**: lo sirve Node.
- **Documentación**: `tests/README.md` explica qué cubre cada grupo, cómo ejecutar uno suelto, cómo añadir pruebas y qué bugs ha cazado la batería.
- Se conservan también las **herramientas de mantenimiento** (`tests/tools/`): los scripts que añaden claves a los 22 idiomas (ahora con rutas portables) y las mediciones que documentan el comportamiento real de los modelos.

#### 🖥️ Detección de ejecución en CPU de Ollama
- Cuando `/api/ps` informa `size_vram = 0`, el servidor está ejecutando los modelos locales **en la CPU y no en la GPU**. Se detecta al arrancar, al abrir el modal de sala y en cada ronda.
- Se avisa al usuario con un mensaje accionable: en CPU un modelo local va de 30–60 tok/s a **3,2 tok/s** (medido), entre 5 y 20 veces más lento.
- **En CPU los modelos locales se sirven de uno en uno**: en paralelo ambos compiten por el mismo ancho de banda de memoria y cada uno va más lento (medido: uno tardaba 171 s y el otro se quedaba sin presupuesto).

#### 🔒 El razonamiento ya no se le reenvía al modelo
- **Nuevo ajuste `settings.send_reasoning`** (22 idiomas) en Ajustes → Avanzado: `No` (por defecto) / `Sí`.
- **Por defecto el razonamiento NO se envía al modelo** en ninguno de los dos caminos.
  - En el chat individual el razonamiento se anteponía **dentro del contenido del mensaje** (HTML `<details>`), de modo que la siguiente petición reenviaba al modelo su propio razonamiento y el HTML del bloque.
  - En las salas de expertos ya se enviaban solo respuestas, pero ahora el comportamiento es **explícito y el mismo** en ambos caminos.
- **Por qué no se envía** (medido en esta máquina):
  - Ollama no tiene canal de entrada de reasoning: el razonamiento solo puede reenviarse como texto plano y el modelo **no puede continuar** su proceso de razonamiento con él. Se paga el contexto sin obtener el beneficio.
  - Coste desproporcionado: el razonamiento de `qwen3.5:4b` mide 785–3309 caracteres según el presupuesto.
  - El modelo ve su propio HTML y puede imitarlo o tratar el razonamiento como parte de la respuesta.
  - El prompt de debate está pensado para compartir **respuestas**: compartir razonamientos rompería esa premisa.
- **El razonamiento se guarda en un campo propio** (`message.thinking`), igual que en las salas. Consecuencias: el historial que ve el modelo queda limpio, el chat exportado ya no contiene HTML crudo y el bloque plegable se puede mostrar sin tocar el contenido.
- **Medición del ahorro**: en una segunda vuelta del chat individual, la petición pasó de **2105 a 966 bytes** (−54 %) al dejar de arrastrar el razonamiento.
- Si se activa la opción, el razonamiento se envía marcado como `[razonamiento interno]` y acotado (1200 caracteres en el chat individual, 800–2000 en las salas) para que no se coma el contexto.
- **Migración de los chats antiguos**: los mensajes que tenían el HTML del razonamiento dentro del contenido se separan al arrancar (`migrateLegacyThinking`), con soporte para los dos formatos antiguos (con y sin `div.thinking-body`).

#### 🧠 Control del razonamiento del modelo (plegable y desactivable)
- **El razonamiento ya no se muestra junto a la respuesta**
  - El bloque de razonamiento se renderiza como `<details>`/`<summary>`: **nace plegado**, con el mismo comportamiento que en un editor, y se despliega con un clic.
  - DOMPurify tenía una lista blanca de etiquetas que **no incluía `details` ni `summary`**, así que las eliminaba y el razonamiento quedaba siempre visible encima de la respuesta.
  - El razonamiento se guarda en un **campo propio del mensaje** (`message.thinking`), no dentro de `content`: así no se malformatea al pasar por Markdown ni se exporta como HTML crudo.
- **Ajuste `settings.model_thinking` (22 idiomas)**: `auto` (recomendado) / `on` / `off`.
  - `auto`: los modelos **locales** que razonan reciben `think:false`; los cloud deciden.
  - Motivo medido en esta máquina: `qwen3.5:4b` razona a 3,2–4,4 tokens/s y **consume el presupuesto entero** — con `num_predict=800` tardó 194 s y devolvió **0 caracteres** de respuesta (con 4000 tokens serían ~900 s).
- **Ajuste `settings.api_timeout` (22 idiomas)**: tiempo de espera por respuesta en segundos (10–3600, 180 por defecto). Antes era un valor fijo no ajustable.
- **El timeout se adapta al modelo**: los que generan razonamiento reciben un margen **4 veces mayor** (720 s en vez de 180 s), y cada intento de reintento tiene **su propia ventana** (antes heredaba la ya agotada y fallaba siempre).
- **Mensajes de error específicos**: `error_timeout_thinking` (el modelo agotó el tiempo pensando) y `error_empty_response` (consumió el presupuesto sin responder).

#### 🏢 Salas de expertos como debate real
- **Historial compartido entre participantes (E9)**
  - Antes cada modelo recibía únicamente los mensajes del usuario y los suyos propios: **ninguno veía lo que decían los demás**, así que era imposible matizar o corregir a otro experto y el debate no existía.
  - Ahora todos los participantes reciben el mismo hilo, con cada intervención etiquetada como `[modelo]:` para que se distinga lo propio de lo ajeno.
  - El contexto se acota: se excluye el bloque de razonamiento y los mensajes de error, y solo se conservan las últimas rondas de cada participante ajeno.
- **Nuevo prompt de debate (22 idiomas)**
  - Sustituye al prompt anterior, que era excessivamente verboso (1731 tokens en español) y además estaba **contradictorio con el código**: exigía el prefijo `[{{MODEL_NAME}}]:` que las correcciones E2/E3 ya eliminaban.
  - Dos fases explícitas: sin aportes previos (respuesta completa) y con aportes ya (no repetir, confirmar, corregir y añadir lo que falte), más la posibilidad de dirigirse a otro participante con `@`.
  - Mucho más compacto: **993 caracteres en español** (antes 6326). Son ~1560 tokens menos por petición y por modelo, en cada ronda de cada sala.
- **Migración precisa del prompt de fábrica**
  - Los prompts de fábrica se reconocen por **hash exacto** (uno por idioma), de modo que solo se actualizan si el usuario no lo había personalizado.
  - La migración se aplica al arrancar la aplicación: no hace falta abrir los ajustes ni cambiar de idioma.

#### 🏠 Detección del host y planificación de RAM de las salas de expertos
- **El lanzador mide el equipo donde corre Ollama**
  - `host_info.sh` (macOS/Linux/Docker) y `windows/host_info.ps1` publican `host-info.json` en la raíz servida con la RAM total, la RAM disponible, el número de CPUs y el tope de modelos residentes (`OLLAMA_MAX_LOADED_MODELS`).
  - En Docker el límite real del contenedor `ollama` se extrae del `compose` y se propaga al `host-info.json`, de modo que la app no razona sobre la RAM del anfitrión.
  - **El navegador no puede saberlo**: `navigator.deviceMemory` solo existe en Chromium, viene cuantizado y describe la máquina del *cliente*; la API de Ollama no expone ni la RAM ni su configuración.
- **La app consume esos datos con degradación por niveles**
  - `exact` (el `host-info.json` cuya URL de Ollama coincide con la configurada) → `approximate` (el navegador) → `manual` (el usuario indica la RAM del servidor) → `unknown` (valor prudente).
  - **Validación cruzada de la URL**: si el `host-info.json` describe otro servidor, se descarta en lugar de aplicar una RAM que no es la del servidor en uso.
- **Retención adaptativa de los modelos locales (A)**
  - Antes, varias salas con más de un modelo local usaban **siempre 30 s** de retención para no saturar la RAM. Medido en esta máquina, eso provocaba que los modelos se descargaran entre rondas y **cada ronda volviera a pagar ~19 s de carga** (en un debate de 5 rondas, ~95 s perdidos).
  - Ahora los modelos que caben en el presupuesto real se mantienen cargados (**10 min**) y las rondas siguientes no pagan la carga; los que no caben se descargan tras responder (30 s).
- **Concurrencia local adaptativa (B)**
  - El carril local del limitador estaba fijado en **1 petición en vuelo** por una suposición conservadora. Con el presupuesto real se sabe cuántos modelos caben y se sirven **en paralelo**.
  - El techo global de concurrencia se eleva cuando el plan de RAM permite más paralelismo, para que el cálculo de RAM no quede anulado.
- **El modal de sala informa de la memoria (C)**
  - Cada modelo de la lista muestra su **tamaño real** (o ☁️ si es cloud).
  - Un resumen indica total ocupado, presupuesto disponible, **cuántos caben en paralelo** y **el tiempo estimado** hasta que están cargados (con la primera llamada cronometrada en real; si no hay medición, se estima a ~3,5 s por GB).
- **Aviso cuando el propio servidor limita la paralelización (D)**
  - Si `OLLAMA_MAX_LOADED_MODELS` es menor que los locales elegidos, se avisa en el modal y al crear la sala.
  - Si los locales no caben todos en el presupuesto, se avisa de que se servirán **por turnos**.
- **Ajuste manual de la RAM del servidor**
  - Nuevo campo en Ajustes → Avanzado (`settings.server_ram`): 0 = detección automática. Solo hace falta rellenarlo cuando Ollama está en **otro equipo**.

### 🔧 Corregido

#### 📐 El presupuesto de tokens: respuestas vacías, cortadas y a medias (E29)
- **El problema**: en la sesion del 24/11/2026 varios modelos devolvieron la respuesta **vacia** (todo el presupuesto se lo gastaron razonando), otros la devolvieron **cortada**, y la app pago **2-3 peticiones por turno** para acabar con la misma respuesta. Medido en el HAR:
  - `qwen3.5:0.8b` con 2304 tokens -> 0 caracteres de respuesta y 8446 de razonamiento; con 8000 tokens -> 0 y 31292 (659 s de espera).
  - `minimax-m3.1-flash:cloud` se corto con 8385 tokens y volvio a cortarse con 12578; con 16000 completo.
- **Causa 1 - la escalera pagaba un intento de mas antes de llegar al bueno**: cuando el modelo se gasta el presupuesto **razonando**, pedir mas tokens es inutil (vuelve a repartirlos igual). Ahora se detecta en el **primer** intento y se reintenta **de inmediato** con `think=false`, sin pagar antes un intento intermedio de 150-660 s.
- **Causa 2 - el techo cloud no daba margen**: el suelo (el presupuesto con el que el modelo **ya se corto**) crecia solo un 50 %. En cloud es un **190 %**: el corte dice "necesita mas", no "necesita esto y poco mas".
- **Causa 3 - el primer intento cloud usaba el dimensionado optimista**: con el suelo ya aprendido, el primer intento pide **el techo completo**. Antes pedia lo mismo que se habia cortado y se cortaba otra vez (3 peticiones por turno).
- **Causa 4 - el reintento sin razonamiento pedia poco**: sin razonamiento, todo el presupuesto es para la respuesta, asi que ahora se pide **el techo** (no el minimo ni el dimensionado). Afecta al chat individual y a la sala.
- **Causa 5 - el techo se quedaba sin sitio**: con un prompt que ocupaba todo el contexto (un PDF con OCR), el presupuesto caia a **256 tokens** y la respuesta era inservible. Ahora:
  - el chat individual **suelta las intervenciones mas antiguas del historial** hasta dejar un hueco util para generar (la pregunta del usuario se conserva siempre);
  - la sala recorta el prompt con `reducePromptForContext`.
  - Y el techo **nunca supera el contexto disponible**: pedir mas de lo que cabe hace que Ollama recorte el historial en silencio.
- **Causa 6 - la deteccion de compactacion era demasiado laxa**: un regex (`/input|required|model/i`) daba falsos positivos con casi cualquier 400 de Ollama (todos mencionan "model"). Ahora se exige la **forma** del error de la API (`error.type === "invalid_request_error"`).
- **Causa 7 - una respuesta que se cortaba antes y "terminaba bien" se mostraba como completa**: un reintento con `think=false` puede devolver `done: stop` y aun asi dejar el texto a medias. Cuando el intento anterior **tenia texto** y se corto, la respuesta se marca como incompleta. Si el intento anterior estaba **vacio** (todo fue razonamiento), el reintento es la respuesta completa y **no** se marca (seria un falso positivo).
- **El resumen propio de la app** (el que se usa cuando el servidor de Ollama no admite la compactacion) ahora se pide **sin razonamiento**: con razonamiento, un modelo que razona se gastaba los 1200 tokens del resumen pensando y devolvia la respuesta vacia, y la compactacion fallaba. Si aun asi vuelve vacio, se reintenta una vez sin razonamiento.
- Se ha anadido el grupo de pruebas `tests/unit/test_fixes_E29.js` (37 comprobaciones) y se ha registrado en `tests/run.sh`.

#### 🏠 Las salas de expertos avisan de la RAM y del contexto ANTES de crearse (E26)
- **El problema**: con modelos locales, el contexto se reparte entre los participantes de la RAM. Una sala con tres modelos pequenos daba 6298 tokens a cada uno y otra con dos medianos solo 4096: un documento de 9 paginas (~7.000 tokens) no cabia, se recortaba a la mitad, y **el usuario no se enteraba**. Anadir un modelo grande REDUCIA el contexto de los demas.
- **Capa 1 - Avisar**: el modal de nueva sala muestra el **contexto que le toca a cada participante** (con su nivel), cuanto de un documento largo le llegara, y la **RAM minima** que necesita la maquina (modelos + memoria de contexto + margen del sistema).
- **Capa 2 - Repartir justo**: el contexto ya no se reparte a partes iguales. Cada modelo recibe lo que **necesita de verdad** (sus respuestas medidas, o el contexto que declara), repartido en proportion a esa necesidad. Medido: el 0.8B (que gasta 50 KB/token) recibe 8.057 tokens y el 4B (132 KB/token) 5.596, en vez de que el pequeño acaparase 11k y el grande se quedase en el minimo.
- **Capa 3 - Restringir**: no se puede crear una sala cuyos modelos locales no caben en la RAM de la maquina (ni siquiera con el contexto minimo). El boton de crear se desactiva y se explica por que. **Solo aplica a modelos locales servidos en esta maquina**: una sala solo de cloud, o un servidor de Ollama remoto, no se restringen nunca (no hay dato fiable).
- **Capa 4 - Contexto adaptativo**: el contexto de cada modelo se ajusta a lo que ha demostrado necesitar, en vez de reservarle su maximo declarado. Un modelo que responde en 900 tokens no reserva 32k, y esa RAM se queda para los demas.
- El mensaje de bloqueo es util y esta traducido a los 22 idiomas.
- Se ha anadido el grupo de pruebas `tests/unit/test_fixes_E26.js` (34 comprobaciones) y la prueba de navegador `tests/e2e/verify_sala_ram.mjs`.

#### 🏢 Las salas de expertos locales volvian a fallar (contexto, adjuntos y presupuesto)
- **Sintoma**: en una sala con modelos LOCALES las respuestas eran cortas, incompletas o directamente inexistentes, mientras que los chats individuales con los mismos modelos funcionaban con normalidad. Las dos salas del usuario fallaron de forma distinta, y la sala en la nube funcionaba.
- **Causa 1 — el presupuesto se calculaba con un contexto distinto del que se enviaba**: el `num_predict` se calculaba con el contexto del modelo solo (32k) pero el `num_ctx` enviado era el recortado por RAM (4-6k en una sala con varios locales). El HAR lo muestra: `num_predict=8000` con `num_ctx=6298`. Resultado: **HTTP 400 "the prompt is longer than the context length"** y el modelo no contestaba nunca.
- **Causa 2 — el documento se enviaba DOS veces**: el PDF de 9 paginas aparecia con `Contexto PDF`=1 **y** `Archivo PDF`=1 en el mismo prompt (una vez dentro del mensaje del usuario y otra desde IndexedDB). Con un contexto reducido eso duplicaba el peso del documento.
- **Causa 3 — el prompt no se ajustaba al contexto**: un documento de 9 paginas son ~7.000 tokens y el contexto de una sala local puede quedar en 4-6k. Ahora el prompt se recorta antes de enviarse (conservando la cabecera y el pie del documento, donde esta la pregunta) y, si aun asi no cabe, se reintenta con el prompt recortado en lugar de rendirse.
- **Causa 4 — el razonamiento se desactivaba solo a partir de la segunda ronda**: el tiempo de razonamiento se media restando dos relojes distintos (epoch y rendimiento), lo que daba ~1.795.000.000.000 ms. El modelo quedaba marcado como "razonamiento lentisimo" **para siempre** y el modo automatico le pedia la respuesta sin razonamiento.
- **Causa 5 — el presupuesto no estaba acotado por el tiempo de espera**: un modelo local en CPU (4 tok/s) recibia 8.000 tokens = 2.000 s de espera, y la app se quedaba congelada esperando. Ahora el presupuesto nunca pide mas tokens de los que caben en el tiempo de espera del modelo.
- **El mensaje de error ahora es util**: en vez del generico "No se pudo obtener respuesta en este momento", el usuario ve que el contenido enviado es mas largo que el contexto del modelo (22 idiomas).
- Se ha anadido el grupo de pruebas `tests/unit/test_fixes_E25.js` (42 comprobaciones).

#### 🎨 El recorte de las tarjetas de prompt sin avisos de compatibilidad
- `-webkit-line-clamp` se usaba sin su equivalente estándar (aviso: *"Also define the standard property 'line-clamp' for compatibility"*), y al añadirlo el validador señalaba la propiedad con prefijo.
- **Medido en el navegador**: la propiedad estándar `line-clamp` **no funciona sola**: necesita `display: -webkit-box` y `-webkit-box-orient`, asi que no hay forma de recortar a dos lineas sin propiedades con prefijo.
- El recorte se hace ahora con el **alto maximo** (2 lineas x 1,4 de interlineado = 2,8em) y `overflow: hidden`: **exactamente la misma geometria** (2 lineas, 26 px) y **sin ninguna propiedad con prefijo**.
- Los **puntos suspensivos** los anade la app (`markClippedDescriptions`) **solo cuando el texto se corta de verdad**: una descripcion corta no los muestra.
- 22 idiomas sin cambios.

#### 📝 Cada sala de expertos puede tener SU PROPIO system prompt
- El system prompt de las salas estaba **centralizado** en Ajustes: todas las salas hablaban igual. Ahora, **en el modal donde se eligen los participantes** hay un campo con el system prompt de esa sala, relleno con el general para que solo haya que cambiarlo si la sala es de otro tema (arte barroco, un plan de negocio, ...).
- **El prompt viaja con la sala**: se guarda con ella, se exporta (JSON y .txt), se importa y se imprime. Una sala exportada deja ver como estaba configurada.
- Se puede **cambiar despues** desde el menú contextual del chat ("Editar el system prompt de la sala"). En los chats individuales la opción no aparece.
- Si el campo se deja vacío, la sala usa el prompt general de Ajustes.
- Las variables `{{MODEL_NAME}}` y `{{PARTICIPANT_LIST}}` siguen funcionando igual.
- 22 idiomas con las claves nuevas (`tests/tools/update_room_prompt_i18n.py`).

#### 🧠 La sala de expertos locales iba lentísima: el contexto no cabía en la RAM
- **La causa no era la serialización, era la memoria.** La app pedia `num_ctx = 32768` a cada modelo local: la cache KV no cabe en la RAM del equipo y el sistema **intercambia paginas**. Medido en esta maquina con tres modelos locales:
  - con `num_ctx = 32768`: resident **7,91 GB** con solo 7,85 GB libres -> swap -> **0,7 tok/s** cada uno;
  - con `num_ctx = 4096`: resident **4,15 GB** -> sin swap -> **5,5-7 tok/s** cada uno.
  - Es decir, **10 veces mas lento** por culpa del contexto, no del carril.
- **El presupuesto de RAM se calcula con la RAM LIBRE** (`available_ram_bytes` de `host-info.json`), no solo con la total: nunca se planifica cargar mas de lo que hay libre.
- **El contexto se reparte entre los modelos locales que van a estar cargados a la vez**, no se calcula para uno solo y se multiplica por tres.
- **El tamaño de los parametros se lee bien**: `"752.39M"` (millones) se contaba como 752 **billones**, y su cache KV se calculaba 1000 veces mas grande de lo que es (el contexto se recortaba a lo imposible).
- **El plan de residencia y el tope de contexto usan la misma cuenta** (peso + cache KV minima), asi que ya no se contradicen: dos modelos que si caben ya no se descartan.

#### ✂️ Las respuestas se cortaban SIEMPRE en el primer intento (y se pagaba dos veces)
- Medido en el HAR de las pruebas: `num_predict 8000` -> respuesta cortada, y a continuacion `num_predict 24000` -> respuesta completa. **La peticion se hacia DOS veces en cada ronda**.
- Ahora, cuando una respuesta llega cortada, **el presupuesto con el que se corto se guarda como suelo del modelo**: el siguiente turno empieza pidiendo al menos eso, y el techo crece con lo que el modelo ha demostrado necesitar.
- El reintento pide ese techo aprendido, en vez de un multiplo a ciegas.

#### 🏁 El sondeo de la lista de modelos competia con las generaciones
- `GET /api/tags` se encolaba en el mismo carril local que las generaciones: con la cola llena, las peticiones de los modelos esperaban detras de un sondeo que no genera nada (se llegaron a ver 23 peticiones esperando).
- Ahora el sondeo va **fuera de la cola**.

#### 📐 El paralelismo local se decide con datos, no con suposiciones
- Se mantiene el criterio de **servir de uno en uno en CPU**, pero con la medicion que lo respalda: en esta maquina, tres modelos locales en paralelo tardan **363 s frente a 93 s** en serie (cada uno va 10 veces mas lento: el cuello de botella es la CPU, no la RAM).
- Con **GPU** si se abre el carril con los modelos que caben en la RAM.
- El usuario puede forzarlo con el nuevo ajuste, y la app **mide y avisa** si el paralelismo le hace dano al modelo.

#### ⏱️ Los turnos locales se agotaban SIEMPRE (el tiempo de espera era mathematicsamente insuficiente)
- **Este era el motivo de que "algunos modelos no respondieran"**. El tiempo de espera era un número fijo (720 s para un modelo que razona) mientras se pedía un presupuesto que, a la velocidad real del modelo, **no cabía nunca**.
- Medido en esta máquina (Mac con chip Intel, Ollama 0.35 en CPU): `qwen3.5:4b` va a **3,7 tok/s**. Pedir 8000 tokens son **2162 s de trabajo** en 720 s de espera: la petición no podía completarse ni por casualidad. En el HAR de las pruebas, `gemma4:latest` y `qwen3.5:4b` agotan **exactamente** los 720 s y `llama3.2:latest` los 360 s: no era que tardaran, es que se les cortaba.
- **Ahora el tiempo de espera se calcula para el trabajo que se le pide al modelo**: con la velocidad ya medida, la espera es `presupuesto ÷ velocidad`, con un margen del 25 %. Se mantiene un mínimo (el de siempre) y un tope máximo de 45 minutos, para que la espera nunca sea un bloqueo infinito.
- Verificado en vivo: un turno de `llama3.2:latest` que antes se cortaba a los 360 s **devuelve la respuesta completa** (4566 caracteres).
- La predicción de "el razonamiento cabe" (E17) pasa a compararse con el **presupuesto real de la petición** y no con el techo: antes se desactivaba el razonamiento usando el techo (8000 tokens) cuando el turno real pedía mucho menos.

#### 🧊 La app se quedaba colgada y los modelos locales iban en paralelo (la detección de CPU se borraba sola)
- La detección de CPU se perdía **cada vez que `/api/ps` devolvía la lista vacía** (el caso normal entre turnos, o justo después de que Ollama descargase los modelos). "No hay modelos cargados" se confundía con "el servidor usa la GPU".
- Con la detección perdida, la app volvía a servir **varios modelos locales en paralelo** en una máquina con Ollama en CPU: los tres modelos medidos bajaron a **0,86 tok/s cada uno** (frente a 4,9 tok/s de uno en uno), la RAM no daba, el sistema empezaba a intercambiar páginas y la pantalla se bloqueaba.
- Ahora la detección tiene **tres estados** (CPU confirmada / GPU confirmada / *no se sabe*) y **es pegajosa**: solo se descarta cuando se ve un modelo con VRAM.
- Además, en macOS con **chip Intel** se sabe que Ollama va por CPU **sin necesidad de `/api/ps`**: su backend de Metal no funciona ahí. Es un dato del hardware, no una medición, así que está disponible desde el primer turno (antes había que esperar a que un modelo estuviera cargado).
- El límite de "un modelo local a la vez" es ahora **global**: antes solo se aplicaba dentro de las salas de expertos, y los chats individuales compartían carril con ellas.

#### 🧠 Las mediciones de los modelos se perdían al recargar la página
- La velocidad medida y el perfil de consumo de cada modelo vivían **solo en memoria**. Cada recarga (y el usuario recarga mucho: cambia de modelo, abre la consola, prueba otra cosa) empezaba de cero, sin saber lo que ya se había medido.
- El ciclo era visible: pedir 8000 tokens → agotarse → recargar → volver a pedir 8000 tokens.
- Ahora las mediciones (velocidad, perfil de consumo, modelos que ya han resultado lentos) **se guardan en `localStorage`** y sobreviven a la recarga.

#### 🗜️ La compactación: comprobación correcta, resumen en el idioma del usuario y marca visible
- **La comprobación de compatibilidad era demasiado optimista**: daba "compactación admitida" con **cualquier** HTTP 400. Ahora se mira **el cuerpo de la respuesta**: si el servidor se queja de que falta el `input` (o del `model`), la ruta existe y la compactación está admitida; cualquier otro 400 se trata como "no se sabe" y **no se ofrece una función que va a fallar**.
- **El resumen del servidor salía siempre en inglés**: su prompt interno es inglés, así que una conversación 100 % en español se resumía en inglés (verificado en vivo: *"The user asked for an explanation of synthetic DNA storage..."*). Ese resumen se ve en el chat y lo leen todos los participantes de la sala. Ahora se detecta y se rehace con el resumen propio de la app, que se pide en el idioma del usuario (y usa **el mismo modelo**).
- **No había ninguna marca visible de que se hubiera resumido**: el usuario veía el chat más corto y sin explicación. Ahora aparece un **punto divisorio** (🗜️ "Conversación resumida · N mensajes"), con el resumen **plegado** debajo, como el "/compact" de Zed. La exportación a `.txt` incluye la misma marca con los límites del resumen.

#### ⏳ La cola no avisaba y la app parecía congelada
- Cuando una petición tiene que esperar a que terminen otras, no se decía nada: el usuario veía la app quieta y sin explicación. Medido: una cola de **11 peticiones pendientes**.
- Ahora se avisa ("hay N petición(es) en cola: esperando a que termine la anterior"), para que quede claro que la app **sigue trabajando**.

#### 🧪 Verificado

##### 📊 La batería de pruebas crece con las correcciones
- Nuevo grupo `tests/unit/test_fixes_E22.js` (**38 comprobaciones**): tiempo de espera adapted al trabajo pedido, detección de CPU que no se borra sola, límite de un modelo local a la vez, persistencia de las mediciones, comprobación de la compactación, idioma del resumen, marca visual y aviso de cola.
- Nueva prueba end-to-end `tests/e2e/verify_compaction_marker.mjs`: comprueba en un navegador real que el marcador se pinta, dice cuántos mensajes se sustituieron, nace plegado, se despliega al pulsarlo, inserta el texto **sin interpretarlo como HTML** y no se duplica al re-renderizar.
- Batería completa: **438 comprobaciones** en 12 grupos, todas en verde.

#### 💬 El modo "Automático" del razonamiento avisaba al usuario solo por consola
- Cuando el modo automático desactiva el razonamiento por su cuenta (porque no cabe en el tiempo de espera, o porque el modelo ya ha demostrado que es lento), el usuario se encontraba con una respuesta directa **sin explicación de por qué**.
- Ahora se avisa **en una línea**, con el motivo, y solo una vez por modelo: no se repite en cada turno porque el motivo no cambia. El aviso indica que se puede forzar con «Siempre».

#### 🖥️ Con Ollama en OTRO servidor, la app recortaba su contexto con la RAM equivocada (E19)
- El tope de contexto por RAM (E17) usaba el presupuesto de RAM general, que
  cuando la deteccion no es exacta cae a la **RAM del navegador** (la del
  equipo donde se abre la app).
- Con Ollama en otro equipo eso es **la RAM equivocada**: la app recortaba
  el contexto de un servidor del que no sabe nada usando la RAM del portatil
  del cliente. En un portatil de 8 GB son 6 GB de presupuesto, y un servidor
  con 64 GB se quedaba con un contexto artificialmente corto.
- Ahora el recorte por RAM solo se aplica cuando se conoce la RAM **del
  equipo que ejecuta ese servidor de Ollama**:
  - deteccion exacta (`host-info.json` del lanzador, que siempre mide el
    Ollama de su propia maquina; en Docker, el limite del contenedor de
    Ollama), o
  - el ajuste manual del usuario, que se presume que describe el servidor.
- Con un Ollama remoto y deteccion aproximada **no se recorta nada**: es
  preferible un contexto alto del modelo que uno recortado por un dato que
  no aplica.

#### ✂️ Un participante de la sala entregaba la respuesta CORTADA a mitad (E18)
- Cuando un modelo agota el presupuesto de generacion, Ollama responde con
  `done_reason: "length"`: la respuesta llega **incompleta**, cortada a mitad
  de frase. La app solo detectaba la respuesta **vacia**, asi que un turno
  cortado se mostraba como si estuviera completo y el usuario no tenia por
  que sospechar nada.
- Medido: `minimax-m3.1-flash:cloud` devolvio `done_reason: "length"` con
  `eval_count = 8000` (exactamente el `num_predict` pedido) y **28.286
  caracteres de razonamiento**: se gasto el presupuesto pensando y le falto
  sitio para terminar. La respuesta se cortaba a mitad de una lista
  ("8. **Lenguaje, tono y**") y el usuario se quedaba sin respuesta.
- Ahora:
  - La sala de expertos **detecta la respuesta cortada** y reintenta: primero
    con mas presupuesto (si cabe en el tiempo de espera) y, si sigue corta,
    **sin razonamiento** (todo el presupuesto para la respuesta).
  - El chat individual con streaming tambien la detecta y reintenta igual.
  - Si aun asi queda incompleta, el mensaje **lo dice**: se marca con
    "⚠️ Respuesta incompleta: el modelo agoto el limite de generacion" (en
    los 22 idiomas), para que el usuario sepa que lo que lee esta a medias y
    por que.

#### 🐌 El modelo local tardaba 12 minutos en responder, turno tras turno (E17)
- La app **medía** la velocidad de generacion (tok/s) y la mostraba en las
  estadisticas, pero **no la guardaba**: sin ella no podia saber si el
  presupuesto de generacion que pedia cabia en el tiempo de espera.
- Medido en este equipo (Mac con chip Intel, Ollama en CPU):
  `llama3.2` 8,5 tok/s, `gemma4` 4,9-5,0 tok/s, `qwen3.5:4b` 3,7-5,6 tok/s.
  Con `num_predict = 8000` eso son **24-36 minutos de generacion pedida**
  con un tiempo de espera de 720 s: la peticion no podia completarse nunca y
  solo la salvaba que el modelo acabara antes.
- El **chat individual no registraba** cuanto tardaba el razonamiento (solo
  lo hacian las salas de expertos), asi que la app nunca aprendia que un
  modelo era lento y se lo volvia a pedir en cada turno.
- Un modelo que tardaba **693 s de los 720 s disponibles** (el 96 %) no se
  marcaba nunca como lento: solo se marcaba al *superar* el presupuesto.
- Ahora:
  - La velocidad medida se guarda por modelo y se usa para **predecir** si el
    razonamiento cabe antes de enviar la peticion. Si no cabe, se pide sin
    razonamiento en vez de perder el turno entero.
  - El chat individual registra el tiempo del turno, y un razonamiento que se
    come mas del 70 % del presupuesto marca el modelo como lento.
  - El reintento de las salas con mas presupuesto solo se hace si ese
    presupuesto sigue cabiendo en el tiempo de espera.
- **El presupuesto `num_predict` NO se recorta**: es un techo, no una reserva
  (Ollama se detiene al acabar el modelo), y recortarlo truncaba respuestas
  que hasta ahora llegaban completas.

#### 📐 El contexto (num_ctx) se pedia siempre a 32768, sin mirar la RAM
- La app ya sabia la RAM real del equipo (`host-info.json`) pero
  `getEffectiveContextSize` no la usaba: pedia 32768 tokens de contexto
  siempre, aunque la cache KV de ese modelo no cupiera.
- Ahora, en los modelos **locales**, el contexto se limita a lo que la RAM
  disponible puede sostener (la estimacion por token sale de los parametros
  que declara Ollama: ~0,033 MB por cada billon). Nunca sube el contexto, el
  ajuste manual del usuario manda y nunca baja del minimo configurado.

#### 🧪 Una prueba end-to-end era inestable (medía la respuesta a medias)
- La prueba "la respuesta llega COMPLETA" esperaba solo a que hubiera más de
  40 caracteres, así que podía medir la respuesta **mientras se transmitía**:
  en una ejecución midió 90 caracteres de 929 y falló sin que hubiera ningún
  fallo real.
- Ahora espera a que la app termine de responder (`respondingChats` vacío)
  antes de medir. Además, la medición pasó de 90 a más de 5000 caracteres:
  antes no verificaba realmente que la respuesta completa llegara.

#### 🪟 Los scripts de Windows no dibujaban bien en la consola
- Los `.ps1` usaban **emojis y símbolos** que la consola de Windows heredada
  (CP437/CP850) no puede representar: salían como caracteres rotos.
  Ahora usan marcas ASCII (`[OK]`, `[!]`, `>`).
- `windows/host_info.ps1` era el **único `.ps1` sin BOM**: Windows PowerShell
  5.1 lee un `.ps1` sin BOM como ANSI (CP1252), así que sus acentos y el
  em dash salían como `detecciÃ³n`. Todos los `.ps1` tienen ahora BOM, que
  es lo que garantiza que se lean como UTF-8.
- `host_info.ps1` escribía el JSON con `Out-File -Encoding utf8`, que en
  Windows PowerShell 5.1 **añade un BOM** (y aplica un ancho de línea que
  puede recortar el JSON). Ahora usa `File.WriteAllText` con UTF-8 sin BOM.

#### 🐍 Herramientas Python: imports desordenados y sin configuración
- Los scripts de `tests/tools/` tenian el bloque de imports **sin ordenar**
  (aviso `I001` de ruff: "Import block is un-sorted"). Ahora estan ordenados
  y se elimino tambien un `import sys` que no se usaba.
- **No habia ninguna configuracion de ruff** en el proyecto, asi que cada
  editor aplicaba un conjunto de reglas distinto (y por eso aparecian avisos
  que en un editor si y en otro no). Se anade `pyproject.toml` con la
  configuracion usada.
- Los scripts con shebang **no eran ejecutables**: ahora tienen permiso de
  ejecucion.
- `medir_truncamiento.py` abria el log sin gestor de contexto (el fichero se
  quedaba abierto).

#### 🐚 Segundo pase de revisión de despliegues (ShellCheck)
- 🔴 `docker/docker-entrypoint.sh` mostraba **siempre el código de salida 0**
  en caso de error: `echo "Código de salida: $?"` leía el estado del `echo`
  anterior, no el de `main`. Ahora se captura el código real y se propaga con
  `exit $rc`.
- 🔴 `sudo tail ... > fichero` (4 sitios en los scripts de diagnóstico) **no
  hace lo que parece**: la redirección la hace la shell del usuario, no el
  proceso con `sudo`. Corregido a `... | sudo tee`.
- 🔴 `linux/start-msnai.sh` ignoraba el parámetro `file_path` de `open_app` y
  abría siempre `$(pwd)/msn-ai.html` escrito a mano.
- 🟡 `macos/start-msnai-mac.sh` asignaba una variable `BROWSER` **que no se
  leía nunca** (y cuyos valores contenían espacios y comillas: si se hubiera
  usado sin comillas, habría roto).
- 🟡 20 declaraciones `local X=$(cmd)` **enmascaraban el código de salida**
  del comando (`local` siempre devuelve 0).
- 🟡 `linux/docker-cleanup.sh` tenía `FORCE_ALL` como variable muerta.
- Resultado: **0 avisos de ShellCheck** en todos los scripts de despliegue
  (antes 29).

#### 🖥️ El aviso de "Ollama va en la CPU" era engañoso en los Mac con chip Intel
- Decía "revisa que Ollama detecte la GPU", pero **en macOS Ollama solo usa
  la GPU en los Apple Silicon**: su backend de Metal no funciona en los Mac
  con chip Intel, aunque tengan una GPU discreta con Metal 3. No hay nada que
  reconfigurar.
- Ahora `host-info.json` publica también la **arquitectura** del host y la
  app da el consejo correcto según el caso: en un Mac Intel dice que es un
  límite de Ollama en macOS y recomienda usar modelos `:cloud` o pequeños; en
  el resto de plataformas mantiene el aviso de revisar la instalación.

#### 📦 Los despliegues: revisión completa (Docker, Linux, Windows, macOS)

Se revisaron los cuatro destinos de despliegue y se corrigieron los defectos
encontrados.

**Versiones incoherentes (el defecto más visible)**
- Los lanzadores imprimían **tres versiones distintas**: `v2.1.0` (los wrappers
  universales), `v1.0.0` (los lanzadores por sistema operativo) y `1.0.0` (la
  imagen de Docker). La app real está en **3.0.4**. El usuario veía "v2.1.0" y
  acto seguido "v1.0.0" en la misma consola.
- Ahora hay una **fuente única de verdad**: el fichero `VERSION` en la raíz.
  Los 16 scripts de Linux, macOS, Windows y Docker lo leen de ahí.

**Docker**
- 🔴 **`.dockerignore` no excluía `tmp_msn/`**: los **77 MB de los
  instaladores originales de MSN Messenger** (binarios proprietary de
  Microsoft) se horneaban en la imagen. Además de inflar la imagen, Eso
  redistribuye material de terceros en una imagen pública.
- 🔴 **`/app` seguía siendo de `root:root`**: `WORKDIR` lo crea como root y
  `COPY --chown` solo cambia la pertenencia de lo copiado, no la del
  directorio destino. El entrypoint publica `host-info.json` justo ahí, así
  que **nunca se generaba** y la planificación de RAM se degradaba en
  silencio (el fallo se descartaba con `2>/dev/null`).
- Se elimina la instalación de Node.js + `http-server` de npm (una descarga de
  red y un paquete global) y se usa el servidor del propio proyecto.
- El límite de memoria del contenedor de Ollama es configurable
  (`OLLAMA_MEMORY_LIMIT`, 4G por defecto). Antes estaba fijo y se quedaba
  corto con modelos grandes. El detector de RAM lo lee del compose, así que
  había que arreglar también el patrón de extracción (no confundía la
  variable de entorno con el valor).

**Linux / macOS / Windows**
- 🔴 **`start.sh` usaba rutas relativas**: ejecutado desde otro directorio
  fallaba con "No se encuentra linux/start-msnai.sh". Ahora resuelve la ruta
  del propio script (como ya hacían `start.ps1` y los lanzadores por SO).
- 🔴 **`host_info.sh` exigía Python para escribir el fichero**: sin Python (o
  Node) `host-info.json` **no se generaba nunca** y el fallo era silencioso.
- 🟡 **macOS no tenía alternativa a Python**: sin Python, el lanzador
  intentaba `brew install python3` (descarga de red) y, si fallaba, caía al
  "modo directo" (`file://`), donde la app no funciona bien. Ahora usa
  `tools/server.mjs`, un servidor estático en Node.js **sin dependencias**
  (Node viene de serie en macOS y Windows).
- 🟡 El fallback de Linux era `npx http-server`, que **descarga un paquete de
  npm en cada uso**: necesitaba red y fallaba sin conexión. Sustituido por el
  servidor del proyecto.
- 🟡 `host_info.sh` ahora **escapa** los valores al serializar el JSON: una
  URL con comillas producía un JSON inválido y la app descartaba todos los
  datos.
- 🟡 En Windows, `host-info.json` se escribía con `Out-File -Encoding utf8`,
  que en Windows PowerShell 5.1 **añade un BOM**. Ahora se escribe con
  UTF-8 sin BOM.

**Documentación**
- 🔴 **Faltaba lo más importante para macOS**: que **Ollama solo usa la GPU
  en los Mac con Apple Silicon**. Su backend de Metal no funciona en los Mac
  con chip Intel, aunque tengan una GPU discreta con Metal 3. En un Intel, todo
  va por CPU: **5–20 veces más lento** (medido: 3,2 tok/s frente a ~60).
  Es la causa del "el modelo no responde" que reportan los usuarios de Intel.
- Se corrigen los **datos estadísticos** del README, que estaban
  desactualizados (líneas de código, scripts, assets y claves de traducción).
- Se documentan el nuevo `VERSION`, el servidor en Node.js y el límite de
  memoria de Docker.

#### 📄 La cabecera de la exportación y de la impresión no indicaba el modelo (E15)
- En el **chat individual** la cabecera no decía con qué modelo se estaba conversando: al exportar a `.txt` había que **anotar el modelo a mano**, y al imprimir salía **"Modelos: —"**.
- Ahora la cabecera se construye con un único helper (`getChatHeaderInfo`), el mismo para exportar e imprimir, así que no pueden desincronizarse:
  - chat individual → `Modelo: gemma4:31b-cloud`
  - sala de expertos → `Participantes: gemma4:31b-cloud, minimax-m3.1-flash:cloud`
- **Cada respuesta se atribuye a su modelo** también en el chat individual (`IA (gemma4:31b-cloud)`), no solo en las salas. Para ello los mensajes guardan ahora el modelo que los respondió (antes solo se conocía el del chat).
- Las etiquetas de la cabecera (`Modelo`, `Participantes`, `Fecha`) están **traducidas a los 22 idiomas** (antes estaban en español fijo dentro del código).

#### 💥 La respuesta parcial se perdía cuando la petición fallaba a mitad (E15)
- Al agotarse el tiempo de espera (o fallar la petición), el mensaje de error **sustituía por completo** a la respuesta que ya se había generado y mostrado: el usuario se quedaba sin nada. Medido en un log real: **112 tokens generados y perdidos** al agotarse el tiempo de espera.
- Ahora la respuesta parcial **se conserva** y el aviso del error se añade al final, separado por una línea. Solo se marca como error (y queda fuera del historial del modelo) cuando **no** hay contenido alguno.

#### 💥 Un `ReferenceError` tumbaba cualquier respuesta que tardara más de 1 s
- El aviso de "Lectura lenta" usaba una variable `now` que **no existía en ese ámbito**: solo se rompía cuando una lectura tardaba más de 1 s, y entonces **caía la respuesta entera** con `now is not defined` (y el usuario veía "No se pudo obtener respuesta").
- Por eso las pruebas end-to-end no lo cazaban: en ellas las lecturas tardaban menos de 1 s.
- El aviso se ha movido a un método comprobable por separado (`shouldWarnSlowRead`), con su propia prueba de regresión.

#### 🧠 Los errores del modelo contaminaban el historial de la conversación (E11)
- Cuando un modelo fallaba, su mensaje de error ("⚠️ no se pudo obtener respuesta") se reenviaba al modelo **como si fuera su respuesta**. El modelo lo leía, lo comentaba y se desvíaba del tema: en un log real, el siguiente turno de `qwen3.5:4b` empieza con "el turno anterior del asistente mostró un mensaje de error" y de ahí en adelante comenta el error en lugar de responder.
- Ahora **los mensajes de error se marcan** (`isError`) y **quedan fuera del historial** que ve el modelo, en los cuatro caminos: chat individual, cambio de estado, zumbido individual y zumbido en sala de expertos.

#### 🔕 El zumbido en sala de expertos dejaba el turno EN BLANCO (E12)
- El zumbido usaba el objeto `{content, thinking}` completo como contenido del mensaje. El renderizador recibía un objeto en vez de texto, devolvía cadena vacía y **el turno no se veía** (sin error visible: solo un `warning` en consola).
- Ahora se extrae el texto y el razonamiento se conserva en su campo propio, como en el resto de la aplicación.

#### 📉 El monitor confundía la congelación de la pestaña con un bloqueo del hilo (E13)
- Informaba de "HILO PRINCIPAL BLOQUEADO por **140192 ms**" y "por **169333 ms**": en realidad la pestaña había estado congelada por el sistema (App Nap) y el hueco medido era el tiempo en segundo plano, no trabajo de la aplicación (el streaming continuaba con normalidad mientras tanto).
- Ahora se contabiliza el tiempo que la pestaña estuvo oculta y **se resta** del hueco medido: solo se informa de bloqueos reales.
- Además, un retraso de 150 ms–1 s (el jitter normal del renderizado de Markdown) se avisa como **aviso**, no como error.

#### 🗑️ Los modelos retirados por el servidor volvían a aparecer tras recargar (E14)
- El retiro por `HTTP 410` solo se guardaba en memoria: al recargar la página, el modelo retirado volvía a los selectores y a fallar en cada intento.
- Ahora **se persiste** (`msnai-retired-models`) y el **chat individual** también retira el modelo cuando recibe un 410 (antes solo lo hacía la sala de expertos), con un mensaje propio que no habla de "eliminarse de la sala".

#### 🖨️ La impresión mostraba el Markdown como texto plano y no respetaba el estado de los bloques
- La impresión se rehacia a mano con `message.content` (texto plano) y con un bloque de razonamiento siempre visible.
- Ahora **clona el DOM real** del área de mensajes: el Markdown va renderizado (encabezados, listas, código, tablas) y **cada bloque de razonamiento conserva el estado en el que está** (desplegado o plegado), tal como aparece en pantalla.
- Se acompañan las hojas de estilo de la aplicación, con unas pocas reglas de impresión encima (fondo blanco, sin partir un mensaje entre dos páginas, el bloque de razonamiento sin el alto máximo de 320 px).

#### 📄 La exportación a .txt no delimitaba el bloque de razonamiento
- Ahora el razonamiento va entre `[Razonamiento]` y `[/Razonamiento]`, de modo que se distingue dónde acaba el razonamiento y empieza la respuesta (y se ve si el texto está truncado).
- La exportación incluye también el título y la fecha de cualquier chat, no solo de las salas de expertos.

#### ⚠️ La consola se inundaba de avisos de "Lectura lenta"
- Medido: **1282 avisos** en una sola sesión. Con un modelo local en CPU (3,2 tok/s) cada lectura tarda ~150 ms, así que el aviso salía en cada fragmento.
- El umbral sube a 1 s y se avisa como mucho **una vez cada 10 s**.

#### 🖼️ Renderizar durante el streaming estaba registrado como error
- Al pulsar otro chat mientras uno responde, se registraba un `ERROR` con un volcado de pila de 8 líneas. En las salas de expertos además se **abortaba el render**, con lo que al volver a la sala se veía una vista anticuada o vacía.
- Ahora se renderiza igualmente (no hay conflictos: el render reconstruye el área a partir de `chat.messages`, la misma fuente que usa el aviso incremental) y se avisa con una línea.
- Además, al re-renderizar **se conserva el estado de los bloques de razonamiento** que el usuario tenía desplegados.

#### 🧠 El razonamiento aparecía de golpe y la respuesta salía cortada
- **El razonamiento se publica EN VIVO**: antes solo se publicaba al terminar el stream (o cuando llegaba el primer token de respuesta). Como durante la fase de razonamiento **no llegan tokens de respuesta**, el contador no avanzaba y el bloque aparecía de golpe al final, sin que el usuario viera que el modelo estaba trabajando. Ahora se publica en cada fragmento de razonamiento (medido: **505 publicaciones** con el tamaño creciendo de 22 a 4102 caracteres).
- **El presupuesto de generación no dejaba sitio a la respuesta**: el razonamiento y la respuesta comparten el mismo `num_predict`. Medido: `minimax-m3.1-flash:cloud` gastó **15750 caracteres** de razonamiento y la respuesta salió **cortada a mitad de frase**. Para los modelos que razonan se **duplica** el presupuesto, de modo que el razonamiento tiene su propio espacio y la respuesta llega completa.

#### 🔄 El razonamiento se activaba y desactivaba entre rondas
- El modo automático desactivaba el razonamiento en cuanto una vuelta tardaba más que el **presupuesto base** (180 s). Medido: `qwen3.5:4b` tardó 192 s en razonar, que cabe de sobra en el presupuesto **real** (720 s, el tiempo de espera ampliado), pero se comparaba contra los 180 s y se apagaba de un turno al siguiente.
- Ahora se compara contra el presupuesto real y, si el razonamiento tardó 192 s, **se mantiene activado**.

#### 📤 Exportar e imprimir no incluían el razonamiento
- El razonamiento se guarda en un campo propio del mensaje, así que la exportación en texto y la impresión (que solo usaban `message.content`) lo perdían en silencio.
- Ahora ambos incluyen el razonamiento, con un bloque `[Razonamiento]` en el TXT y un apartado distinguido en la impresión (con el contenido escapado, que antes se inyectaba sin escapar).

#### ⏱️ El tiempo de espera se consumía esperando en la cola
- La señal de tiempo de espera se creaba **antes** de encolar la petición en el limitador, así que la espera en la cola consumía el presupuesto del modelo.
- **Medido** en una sala con 3 modelos: `qwen3.5:4b` tardaba 171 s y `llama3.2:latest` esperaba detrás; a este último solo le quedaban ~9 s de los 180 s y fallaba con `TimeoutError` **sin haber llegado a generar nada**.
- Ahora el reloj arranca cuando la petición sale de la cola. La cancelación del usuario sigue siendo inmediata también mientras espera (se le pasa el abortador al limitador).

#### ⏱️ Los modelos locales se quedaban sin presupuesto
- El límite de 180 s era insuficiente para un modelo local: medido, `llama3.2:latest` tardaba 129 s con un prompt de sala y 180 s con el historial de la segunda ronda, y agotaba el tiempo de espera.
- Los modelos **locales** reciben ahora el **doble** de presupuesto (×2) y los que razonan el **cuádruple** (×4). Los márgenes no se multiplican en cadena: un local que razona recibe ×4, no ×8.

#### 🧠 El razonamiento de los modelos locales quedaba desactivado
- El modo automático enviaba `think: false` a los modelos locales con capacidad de razonamiento, así que **su razonamiento nunca aparecía** (el usuario no veía nada que desplegar).
- Ahora el modo automático **activa** el razonamiento. Si un modelo demuestra que su razonamiento no cabe en el presupuesto de tiempo (se mide en una vuelta anterior o se agota el tiempo de espera), se desactiva **solo para ese modelo** y se avisa por consola.
- **Medido** en esta máquina con `qwen3.5:4b` (que razona): con `think:true` y `num_predict=4000` tarda **703 s** y devuelve 7707 caracteres de razonamiento más 567 de respuesta; con `num_predict=1500` tarda 489 s y devuelve **0 caracteres**. Una instrucción en el system prompt para razonar breve **no funciona**: el modelo razona igual o más (6152 caracteres).
- El chat individual también reintenta ahora sin razonamiento cuando la respuesta llega vacía (antes dejaba un turno en blanco con el aviso de error).

#### 🏷️ El título de la sala se sobrescribía con el primer mensaje
- Tras la primera ronda, la sala perdía el título que había puesto el usuario y lo sustituía por el texto de su mensaje.
- Ahora el título manual se respeta (`titleManuallySet`).

#### 📉 Falsos positivos del monitor del hilo principal
- El monitor informaba de "hilo principal bloqueado" en casi todos los casos: **126 de 135 avisos fueron exactamente 999–1001 ms**, que es la firma del recorte de temporizadores que hace el navegador en las pestañas que no están visibles.
- Ahora no informa cuando la pestaña está oculta.

#### 💬 El chat individual se rompía al terminar la respuesta (ReferenceError)
- `contentChars` se declaraba con `let` **dentro** del `try` interno del streaming, pero se consultaba **fuera** de ese bloque: al terminar el stream saltaba un `ReferenceError` y **todos los chats individuales fallaban** con "No se pudo obtener respuesta en este momento".
- El error original ahora se registra en consola (antes solo se veía el mensaje genérico, que hacía imposible depurar).

#### 🧠 El razonamiento nunca se acumulaba en el chat individual
- `/api/generate` devuelve el razonamiento en el **nivel superior** (`json.thinking`), no dentro del mensaje (`json.message.thinking`, que es el formato de `/api/chat`). El chat individual usa `/api/generate`, así que el razonamiento **se descartaba siempre** y el bloque plegable no aparecía nunca.

#### 🚫 HTTP 400 al pedir razonamiento a un modelo que no razona
- En modo `on` se enviaba `think: true` a **todos** los modelos. Ollama responde **HTTP 400** (`"llama3.2:latest" does not support thinking`) a cualquier modelo sin la capability `thinking`.
- Ahora `think: true` solo se envía a quien lo declara. (Medido: `think: false` sí lo aceptan los modelos sin razonamiento.)
- El error HTTP **incluye ahora el mensaje del servidor** en lugar de un escueto "HTTP 400: Bad Request".

#### 🏷️ La cabecera mostraba "(No disponible)" con Ollama funcionando
- `updateAvailableModels()` llamaba a `updateModelStatus()` **antes** de `updateModelSelect()`, y en la primera ejecución `selectedModel` todavía estaba vacío: la cabecera se quedaba con "(No disponible)" aunque el modelo existiese.

#### 🚫 El `alert()` de "Ajustes guardados" bloqueaba el renderer
- Un `alert()` nativo congela la página entera. Se sustituye por el aviso flotante que ya usa la app.

#### 🧹 Los razonamientos se malformateaban al reenviarlos al grupo
- El historial compartido etiquetaba cada intervención como `[modelo]: `. Algún modelo imitaba ese formato y se autoatribuía las palabras de otro participante (`llama3.2:latest` respondía como `[qwen3.5:4b]: ...`).
- Ahora ese prefijo se convierte en mención `@nombre`: se conserva la intención de dirigirse a ese participante, pero **la atribución la lleva la interfaz**.

#### 💬 El mensaje del usuario se enviaba dos veces (E10)
- En las salas de expertos y en el chat normal, el mensaje del usuario estaba **dentro del historial y además se enviaba como mensaje final**.
- El modelo recibía la misma pregunta dos veces: gastaba contexto de sobra y se confundía sobre cuál era el tema real.
- Ahora se envía una sola vez.

#### 🗑️ Modelos retirados por el servidor (E7)
- Ollama y los proveedores cloud responden **HTTP 410** cuando un modelo es retirado (`"X was retired on ..."`). La app mostraba un error genérico y lo reintentaba en cada ronda.
- Ahora se muestra el mensaje real del servidor, **el modelo se retira de la sala** y deja de ofrecerse en los selectores.

#### 🧠 Respuestas vacías por presupuesto de razonamiento (E8)
- Los modelos con capacidad de razonamiento consumen el **mismo `num_predict` que la respuesta**. Si se lo gastan todo pensando, la respuesta llega vacía (`done_reason: "length"`) y la sala mostraba un turno en blanco sin explicación.
- Ahora se reintenta una vez con más presupuesto y, si tampoco hay respuesta, se informa con un error claro.

#### 🌐 El prompt de la sala no se sobrescribe si falla la carga de idiomas
- `t()` devuelve la propia clave cuando no encuentra la traducción. Con la migración ejecutándose al arrancar, un fallo de red al cargar `lang/xxx.json` habría guardado literalmente `settings.default_group_chat_system_prompt` como prompt del sistema.
- Ahora se detecta ese caso y se conserva el prompt guardado.

### 🧪 Verificado
- **198 pruebas automáticas** en verde (`bash tests/run.sh`), incluidas 82 nuevas para el razonamiento plegable, el control de `think`, el timeout adaptable, el plan de RAM y la migración de los chats antiguos.
- **Medición del comportamiento real de los modelos locales** (con el prompt de sala, historial incluido):
  - `qwen3.5:4b` con `think:false` → 75 s, 802 caracteres de respuesta.
  - `qwen3.5:4b` con `think:true` y `num_predict=4000` → **703 s**, 7707 de razonamiento + 567 de respuesta.
  - `qwen3.5:4b` con `think:true` y `num_predict=1500` → 489 s, **0** de respuesta.
  - `llama3.2:latest` → 103–129 s, 1324–2054 caracteres.
  - La velocidad (3,2 tok/s) es independiente de `num_ctx` (4096, 8192 y 32768 dan lo mismo): el problema no es el contexto.
- **Comprobación de que la app no trunca**: los longitudes del razonamiento registrados por la app coinciden exactamente con los del texto visible (por ejemplo 15750 y 4180 caracteres). Lo que se cortaba era la **respuesta**, por el presupuesto de tokens compartido, ya corregido.
### 🧪 Verificado
- **208 pruebas automáticas** en verde (`bash tests/run.sh`), incluidas 92 nuevas para el razonamiento plegable, el control de `think`, el timeout adaptable, el plan de RAM, la migración de los chats antiguos y la exportación/impresión.
- **Verificación end-to-end en navegador** (Chromium por CDP, contra Ollama real):
  - El razonamiento **se publica en vivo** (324 publicaciones, 14 → 2219 caracteres) y el bloque **nace plegado** (`display:none`, sin atributo `open`), sin que el razonamiento aparezca en el texto visible del mensaje.
  - La respuesta llega **completa** con el razonamiento presente (957 caracteres).
  - La exportación en texto incluye el razonamiento **con los dos límites** (`[Razonamiento]` … `[/Razonamiento]`) y la respuesta.
  - La impresión **renderiza el Markdown** (encabezados y listas, no texto plano), incluye el bloque de razonamiento, aplica las hojas de estilo de la app y **conserva el atributo `open`** del bloque según esté desplegado o plegado.
  - El payload enviado a `/api/chat` **no** lleva `think:false` para el local que razona: el razonamiento se conserva.
  - Con el servidor en CPU se detecta (`serverRunsOnCpu`), se avisa y el carril local baja a 1 en vuelo.
  - **Una sala con 2 modelos locales responde de los dos** (90 s en total) sin timeouts, con el segundo esperando en cola.
  - **El razonamiento no aparece en ninguna petición** al modelo (chat individual ni sala de expertos) y **sí** aparece cuando se activa `settings.sendReasoning`.
  - Un chat guardado con el HTML del razonamiento dentro del contenido se migra correctamente al arrancar.
  - Comprobación automática de que `loadChats` y `saveChats` usan la misma clave de almacenamiento (si no, la conversación se pierde al recargar).
- **Medición real del comportamiento de los modelos que razonan** (`qwen3.5:4b`):
  - `num_predict=200` → 74 s, **0 caracteres** de respuesta, 785 de razonamiento, 3,2 tok/s.
  - `num_predict=800` → 194 s, **0 caracteres** de respuesta, 3309 de razonamiento, 4,4 tok/s.
  - `think:false` → 52 s, **613 caracteres** de respuesta, `done:stop`.
  - `think:"low"`, `num_think`, `think_budget`, `reasoning_budget` → **ignorados** por Ollama 0.35.1: no existe presupuesto de razonamiento aparte.
- **Verificación end-to-end en navegador** (Chromium por CDP, contra Ollama real):
  - El bloque de razonamiento **nace plegado** (`display:none`, sin atributo `open`), el razonamiento **no** aparece en el texto visible del mensaje y se despliega con un clic.
  - El payload enviado a `/api/chat` lleva `"think":false` para el local que razona y **sin `think`** para el que no lo soporta.
  - El chat individual y la sala de expertos funcionan con el bloque plegado.
- **Huella real de memoria** (`/api/ps`): `qwen3.5:4b` ocupa **4,21 GB** en RAM con 3,32 GB en disco; `llama3.2:latest` **5,99 GB** con 2,02 GB en disco. El plan de RAM usaba el tamaño en disco y **subestimaba ~2×**: ahora usa la huella real y, si el modelo no está cargado, aplica un factor empírico de 1,6.
- **Medición real del coste de la carga en RAM**: en frío, `llama3.2:latest` tarda 8,6 s y `qwen3.5:4b` 10,6 s; con retención de 30 s los modelos se descargaban entre rondas (0 residentes tras 35 s) y con 5 min se mantenían (2 residentes).
- **Concurrencia real**: una ronda con 2 locales tardaba 80,3 s en serie frente a 69,1 s en paralelo (−14 %). El cuello de botella real es la **generación compartida** (61 de los 80 s), no la carga: por eso la retención larga (A) aporta más que el paralelismo (B).
- **Prueba end-to-end contra Ollama real** (2 modelos, 2 rondas): ambos modelos citan y matizan al otro con `@nombre` — antes la tasa era **0/3**.
- Arranque en navegador sin excepciones; el nivel de detección se registra en consola (`🖥️ [HostInfo] Nivel de detección: exact`).

---

## [3.0.3] - 2025-01-15

### 🔧 Corregido

#### 🌍 Sistema de Traducciones Multiidioma
- **Corrección completa de mensajes sin traducir en notificaciones**
  - Eliminados todos los textos hardcodeados en español e inglés de `showNotification()`
  - Eliminados todos los fallbacks hardcodeados (`|| "texto"`) en mensajes visibles al usuario
  - **Nuevas claves de traducción agregadas (22 idiomas cada una):**
    - `text_file_too_large`: Error de archivo de texto demasiado grande
    - `status_change_noticed`: Notificación de cambio de estado (sin pregunta)
    - `status_change_noticed_help`: Notificación de cambio de estado (con oferta de ayuda)
    - `sending_large_file`: Mensaje de envío de archivo grande (>100KB)
    - `sending_file`: Mensaje de envío de archivo normal (>50KB)
    - `sending_large_pdf`: Mensaje de envío de PDF grande con páginas
    - `sending_pdf`: Mensaje de envío de PDF normal con páginas
    - `consulting_experts`: Mensaje de consulta a múltiples expertos en salas
  - **Correcciones en mensajes con interpolación de variables:**
    - Reconocimiento de voz: notificaciones de inicio y detención
    - Procesamiento de imágenes: carga y procesamiento
    - Procesamiento de PDFs: envío con páginas y tamaño
    - Salas de expertos: consulta de múltiples modelos
    - Archivos de texto: validación de tamaño
  - **Total de traducciones agregadas:** 176 (8 claves × 22 idiomas)
  - **Idiomas actualizados:** es, en, de, fr, pt, ru, zh, ja, ko, ar, hi, bn, ta, te, mr, pa, ur, tr, id, vi, ay, qu
  - Mejora significativa en la experiencia multiidioma
  - Todos los mensajes ahora respetan el idioma seleccionado por el usuario
  - Interpolación correcta de variables dinámicas ({size}, {count}, {pages}, {filename}, {status})

### 📊 Estadísticas Actualizadas

#### Código Base
- **12,759 líneas totales** de código frontend
  - HTML: 939 líneas (msn-ai.html)
  - JavaScript: 10,054 líneas (msn-ai.js)
  - CSS: 1,766 líneas (styles.css)
  - 582 funciones y métodos totales
  - 85+ métodos principales en clase MSNAI

#### Sistema de Traducciones
- **458+ claves** de traducción por idioma
- **10,076 traducciones totales** (458 × 22 idiomas)
- **176 traducciones nuevas** en v3.0.3 (8 claves × 22 idiomas)
- **100% cobertura** en notificaciones del sistema
- Sin texto hardcodeado en mensajes visibles al usuario

### 💡 Notas Técnicas v3.0.3

#### Mejoras en el Sistema i18n
- **Eliminación de fallbacks hardcodeados:** Todos los mensajes usan `this.t()` sin fallbacks `|| "texto"`
- **Interpolación inteligente:** Variables dinámicas se procesan correctamente en todos los idiomas
- **Placeholders compatibles:** {size}, {count}, {pages}, {filename}, {status} funcionan en 22 idiomas
- **Detección de idioma:** El sistema respeta la preferencia del usuario en tiempo real

#### Áreas Corregidas
1. **Reconocimiento de voz:** Mensajes de inicio/detención/error completamente traducidos
2. **Procesamiento de archivos:** Notificaciones de carga para TXT, PDF e imágenes
3. **Salas de expertos:** Mensaje de consulta a múltiples modelos traducido
4. **Cambio de estado:** Notificaciones contextuales con y sin oferta de ayuda
5. **Validación de archivos:** Errores de tamaño máximo en todos los idiomas

---

## [3.0.4] - 2026-04-14

### ✨ Añadido

#### 🎛️ Parámetros Avanzados de Ollama
- **num_ctx (Tamaño de Contexto)**
  - Configuración de longitud de contexto del modelo
  - Rango configurable: 512-32768 tokens
  - Valor por defecto: 4096 tokens
  - Interfaz de usuario con input numérico
  - Traducciones en 22 idiomas

- **seed (Semilla para Reproducibilidad)**
  - Control de reproducibilidad de salidas
  - Rango: 0-2147483647
  - Valor 0 = aleatorio
  - Útil para depuración y pruebas

- **min_p (Umbral de Probabilidad Mínima)**
  - Filtrado de tokens según probabilidad acumulada
  - Rango: 0-1, paso 0.05
  - Valor por defecto: 0.0
  - Control de diversidad de respuestas

- **stop Sequences (Secuencias de Parada Personalizadas)**
  - Input de texto para secuencias personalizadas
  - Soporte para múltiples secuencias separadas por comas
  - Útil para controlar salidas del modelo

- **responseFormat (Salida JSON Estructurada)**
  - Selector dropdown para formato de respuesta
  - Opciones: "Texto (normal)" y "JSON"
  - Habilita salidas estructuradas para integración

#### 🔐 Autenticación para Modelos Cloud
- **Soporte completo de API Key para Ollama Cloud**
  - Input seguro para API Key en configuración
  - Headers de autorización con Bearer token
  - Mensajes de error 401 mejorados con instrucciones
  - Enlace a https://ollama.com/settings/keys
  - Funciona con modelos cloud: qwen3-vl, gpt-oss, etc.

#### 🧠 Soporte para Modelos de Razonamiento
- **Detección de thinking en streaming**
  - Detección del campo "thinking" en respuestas de Ollama
  - Acumulación de contenido de razonamiento
  - Soporte para modelos: deepseek-r1, qwen3, gpt-oss
  - Preparado para visualización futura

### 📊 Métricas y Estadísticas

#### 📈 Métricas de Uso Visibles
- **Estadísticas de generación mostradas al usuario**
  - Tiempo total de generación
  - Tokens de entrada procesados
  - Tokens de salida generados
  - Tiempo de evaluación
  - Velocidad en tokens/segundo
  - Configurable (Sí/No) en panel de ajustes

#### 🔍 Detección de Respuestas Truncadas
- **Verificación de done_reason**
  - Detección de truncamiento por: max_tokens, length, eos
  - Warning cuando la respuesta no termina normalmente
  - Logging para debugging
  - Mejora en experiencia de usuario

### 🔧 Mejorado

#### 🚀 Manejo de Errores en Streaming
- **Detección y manejo de errores durante streaming**
  - Detección de json.error en chunks
  - Propagación correcta de errores
  - Limpieza de recursos con bloque finally
  - Manejo de AbortError para respuestas parciales
  - Mensajes de error amigables

#### 💬thub Rate Limiter
- **Sistema de rate limiting adaptativo**
  - Ajuste dinámico de intervalos basado en errores 429
  - Duplicación de intervalo en errores consecutivos
  - Reducción gradual en éxito (85% del actual)
  - Máximo intervalo: 20 segundos

### 📊 Estadísticas Actualizadas

#### Código Base
- **12,759+ líneas totales** de código frontend
  - HTML: 939 líneas (msn-ai.html)
  - JavaScript: 10,054 líneas (msn-ai.js)
  - CSS: 1,766 líneas (styles.css)
  - 590+ funciones y métodos totales
  - 90+ métodos principales en clase MSNAI

#### Sistema de Configuración
- **15+ nuevos parámetros** de configuración
- **100% cobertura** de traducciones
- **22 idiomas** soportados

### 💡 Notas Técnicas v3.0.4

#### Integración con Ollama API
- **Endpoints utilizados:**
  - `/api/generate` - Generación con streaming
  - `/api/chat` - Chat sin streaming
  - `/api/tags` - Listado de modelos
- **Headers personalizados:**
  - Authorization: Bearer {apiKey} para modelos cloud
  - Content-Type: application/json
- **Parámetros enviados en options:**
  - num_ctx, seed, min_p, stop, format

#### Modelos Compatibles
- **Modelos estándar:** llama3, mistral, codellama, etc.
- **Modelos de visión:** qwen2.5-vl, llava (con procesamiento de imágenes)
- **Modelos de razonamiento:** deepseek-r1, qwen3, gpt-oss (con thinking)
- **Modelos cloud:** qwen3-vl:235b-cloud, gpt-oss:120b-cloud (con API key)

---

## [3.0.2] - 2025-01-14

### ✨ Añadido

#### 🤖 System Prompt para Salas de Expertos
- **Sistema de instrucciones contextuales para modelos de IA en salas grupales**
  - System Prompt configurable desde el panel de Configuración
  - Plantilla predeterminada traducida en 22 idiomas
  - Variables dinámicas que se reemplazan automáticamente:
    - `{{MODEL_NAME}}`: Nombre del modelo participante
    - `{{PARTICIPANT_LIST}}`: Lista de todos los participantes activos
  - Instrucciones detalladas para cada modelo:
    - Identificación obligatoria con formato `[NOMBRE_MODELO]:`
    - Conciencia de entorno multi-agente
    - Protocolo de respuesta y comportamiento colaborativo
    - Reglas de formato Markdown
    - Límites y restricciones claras
  - Editor de texto enriquecido (textarea) en configuración
  - Botón "🔄 Restaurar" para resetear al template predeterminado
  - Actualización automática al cambiar de idioma
  - Detección inteligente de personalizaciones del usuario
  - Inyección automática como mensaje `system` en API de Ollama
  - Mejora significativa en la calidad de respuestas grupales
  - Reducción de respuestas duplicadas o conflictivas
  - Mejor coordinación entre modelos participantes

### 🔧 Mejorado

#### 🌍 Sistema Multi-idioma Mejorado
- **Traducción dinámica del System Prompt**
  - Actualización automática del system prompt al cambiar idioma
  - Mantiene personalizaciones del usuario entre cambios de idioma
  - Detección de templates predeterminados vs. personalizados
  - Función `isDefaultSystemPrompt()` con patrones multilingües
  - Traducción completa en 22 idiomas:
    - Español, Inglés, Francés, Alemán, Portugués
    - Ruso, Chino, Japonés, Coreano
    - Hindi, Árabe, Turco, Vietnamita, Indonesio
    - Urdu, Bengalí, Tamil, Telugu, Marathi, Punjabi
    - Aymara, Quechua

### 📚 Documentación

- System Prompt para salas de expertos
- Variables dinámicas y su uso
- Guía de personalización del system prompt
- Notas sobre traducción automática

---

## [3.0.1] - 2025-01-13

### ✨ Añadido

#### 🏢 Salas de Expertos (Expert Rooms)
- **Sistema completo de chats grupales con múltiples modelos de IA**
  - Crear salas con 2 o más modelos de IA simultáneamente
  - Cada modelo responde secuencialmente a las consultas del usuario
  - Interfaz dedicada para selección de modelos participantes
  - Nombre personalizable para cada sala
  - Visualización diferenciada en la lista de chats con icono 🏢
  - Indicador de cantidad de expertos y mensajes
  - Agrupación automática en sección "Salas de Expertos"
  - Respuestas etiquetadas por modelo: "IA (nombre-del-modelo)"
  - Procesamiento secuencial con delay para evitar saturación
  - Sistema de retry automático para errores HTTP 429
  - Manejo robusto de errores por modelo individual
  - Exportación e impresión con información de participantes

#### 🛑 Sistema de Detención de Respuestas Mejorado
- **Detención de respuestas de IA optimizada**
  - Botón de detener con animación pulsante (roja)
  - Funciona correctamente en chats individuales
  - Funciona correctamente en salas de expertos
  - Detiene todas las solicitudes pendientes en salas grupales
  - Sistema de abort controllers para cada modelo
  - Limpieza automática de recursos al detener
  - Prevención de doble llamadas recursivas
  - Estado consistente del botón en todos los escenarios
  - Actualización visual instantánea al detener
  - Manejo de eventos `onerror` y `onend` sin conflictos

#### 🎤 Dictado por Voz Robusto (Web Speech API)
- **Sistema completo de reconocimiento de voz mejorado**
  - Botón toggle para iniciar/detener grabación
  - Feedback visual: botón rojo pulsante mientras graba
  - Feedback auditivo: sonido al iniciar y detener
  - Notificaciones en pantalla del estado de grabación
  - Transcripción en tiempo real al campo de texto
  - Reconocimiento continuo sin pausas
  - Resultados provisionales y finales
  - Detección proactiva de conexión a internet
  - Mensajes claros sobre requisito de internet
  - Timeout de seguridad (5 segundos)
  - Manejo robusto de errores de red
  - Detección de errores específicos:
    - "no-speech" - No se detectó voz
    - "audio-capture" - No se pudo acceder al micrófono
    - "not-allowed" - Permiso denegado
    - "network" - Error de conexión
    - "aborted" - Cancelado por usuario
    - "service-not-allowed" - Servicio no disponible
  - Soporte para español e inglés según configuración
  - Traducción completa en 22 idiomas
  - Manejo gracioso cuando no hay internet disponible

#### 😊 Selector de Emoticones Mejorado
- **Sistema de emoticones optimizado**
  - Cierre automático al seleccionar un emoticón
  - Cierre del otro picker al abrir uno diferente
  - Comportamiento toggle correcto en ambos botones
  - Prevención de propagación de eventos
  - Cierre al hacer clic fuera de los pickers
  - Inserción de emoticón en posición del cursor
  - Dos categorías: Naturales (😊 😄 😁...) y Amor (❤️ 💖 💕...)
  - 20+ emoticones naturales y 17+ de amor

### 🔧 Mejorado

#### 🌍 Sistema de Traducciones Completo
- **Traducciones expandidas a 22 idiomas**
  - Todas las notificaciones de voz traducidas
  - Mensajes de error de red traducidos
  - Mensajes de estado de grabación traducidos
  - Mensajes de permisos traducidos
  - Tooltips de botones traducidos
  - Consistencia en todos los idiomas:
    - 🇪🇸 Español | 🇬🇧 Inglés | 🇩🇪 Alemán | 🇫🇷 Francés
    - 🇸🇦 Árabe | 🇨🇳 Chino | 🇮🇳 Hindi | 🇧🇩 Bengalí
    - 🇵🇹 Portugués | 🇷🇺 Ruso | 🇯🇵 Japonés | 🇰🇷 Coreano
    - 🇮🇩 Indonesio | 🇹🇷 Turco | 🇵🇰 Urdu | 🇻🇳 Vietnamita
    - 🇮🇳 Tamil | 🇮🇳 Telugu | 🇮🇳 Maratí | 🇮🇳 Panyabí
    - 🇵🇪 Quechua | 🇧🇴 Aymara

#### ⚡ Optimizaciones de Rendimiento
- **Mejoras en el manejo de estados**
  - Flags adicionales para prevenir condiciones de carrera
  - Limpieza automática de recursos de reconocimiento de voz
  - Validaciones de existencia de elementos DOM
  - Prevención de llamadas recursivas en stopVoiceInput
  - Mejor manejo de promesas combinadas (timeout + abort)
  - Sistema de abort controllers por sala de expertos
  - Verificación de estado antes de operaciones críticas

#### 🎨 Mejoras de Interfaz
- **UX mejorada en múltiples áreas**
  - Animación `pulse-stop` en botones activos
  - Cambio de color del botón de voz mientras graba
  - Tooltips dinámicos según estado de grabación
  - Notificaciones con iconos y colores según tipo
  - Sistema de notificaciones no bloqueante
  - Agrupación visual de salas de expertos
  - Indicadores de estado "respondiendo" en salas
  - Preview de última actividad en cada chat

### 🐛 Corregido

#### ✅ Correcciones Críticas
- **Botón de detener respuesta**
  - ✅ Ahora funciona correctamente en chats individuales
  - ✅ Ahora funciona correctamente en salas de expertos
  - ✅ Detiene todas las respuestas pendientes en salas
  - ✅ No deja estados inconsistentes
  - ✅ Limpia correctamente los abort controllers
  - ✅ Actualiza visibilidad del botón en todos los casos

- **Dictado por voz**
  - ✅ No genera errores de red silenciosos
  - ✅ Maneja correctamente la falta de internet
  - ✅ No ejecuta código duplicado en eventos
  - ✅ Limpia recursos al detener manualmente
  - ✅ No muestra errores cuando se cancela intencionalmente
  - ✅ Restaura correctamente el estado del botón
  - ✅ Traducciones disponibles en todos los idiomas

- **Selectores de emoticones**
  - ✅ Se cierran al seleccionar un emoticón
  - ✅ No quedan abiertos después de selección
  - ✅ Solo un picker abierto a la vez
  - ✅ Comportamiento toggle consistente
  - ✅ Eventos no se propagan incorrectamente

#### 🔧 Correcciones Menores
- ✅ Prevención de doble procesamiento en eventos `onend`
- ✅ Validación de elementos DOM antes de manipular
- ✅ Flags de error para evitar procesamiento duplicado
- ✅ Limpieza de timeouts en todos los flujos
- ✅ Manejo de excepciones en operaciones asíncronas

### 📚 Documentación
- README.md actualizado con nuevas funcionalidades
- Documentación de salas de expertos
- Guía de uso del dictado por voz
- Notas sobre requisitos de internet para voz
- Ejemplos de uso de emoticones mejorados

### 🔒 Seguridad
- Validación de permisos de micrófono
- Manejo seguro de abort controllers
- Prevención de memory leaks en reconocimiento de voz
- Limpieza automática de referencias a objetos

### 🎯 Mejoras Técnicas
- Implementación de `voiceRecognition` y `isRecording` en constructor
- Flag `voiceRecognitionError` para control de flujo
- Flag `voiceRecognitionStarted` para verificar inicio exitoso
- Array `expertRoomAbortControllers` para salas de expertos
- Función `closeAllPickers()` centralizada para emoticones
- Sistema de timeout con `Promise.race()` para solicitudes
- Verificación de `navigator.onLine` antes de iniciar voz
- Configuración de idioma automática según settings

---

## [2.1.1] - 2025-10-23

### ✨ Añadido

#### 🎨 Generador de Prompts Profesional
- **Sistema completo de generación de prompts** estructurados
  - Formulario avanzado con 11 campos especializados:
    - 👤 Rol del LLM
    - 📝 Contexto
    - 👥 Audiencia
    - 📋 Tareas (múltiples líneas)
    - ℹ️ Instrucciones
    - 💬 Empatía y Tono
    - ❓ Clarificación
    - 🔄 Refinamiento
    - 🚫 Límites
    - ⚠️ Consecuencias
    - ✨ Ejemplo de Respuesta
  - Generación automática de prompts estructurados
  - Visualización en modal con formato profesional
  - Modo edición para modificar prompts existentes

#### 📚 Gestor de Prompts Guardados
- **Biblioteca completa de prompts**
  - Guardar prompts con metadatos completos:
    - Nombre personalizado
    - Descripción detallada
    - Categoría (personalizable)
    - Tags/etiquetas múltiples
    - Fecha de creación
  - Sistema de filtrado:
    - Por categoría
    - Por búsqueda de texto
    - Visualización en tarjetas tipo Pinterest
  - Gestión avanzada:
    - Ver detalles completos del prompt
    - Editar prompts guardados
    - Usar prompt directamente en el chat
    - Cargar en formulario para edición
    - Eliminar prompts individuales
    - Eliminar todos los prompts (con confirmación)
  - Import/Export:
    - Exportar todos los prompts (JSON)
    - Importar prompts desde archivo
    - Compatibilidad de formato garantizada
  - Contador de prompts guardados
  - Almacenamiento en localStorage

#### 🖥️ Accesos Directos de Escritorio
- **Script de acceso directo para Linux** (`create-desktop-shortcut.sh`)
  - Crea archivo `.desktop` en el escritorio automáticamente
  - Lanzador compatible con GNOME, KDE, XFCE y otros entornos
  - Detección automática del directorio Desktop/Escritorio
  - Configuración de iconos y permisos automática
  - Integración con el sistema de aplicaciones de Linux

- **Script de acceso directo para macOS** (`create-desktop-shortcut-mac.sh`)
  - Crea aplicación `.app` nativa en el escritorio
  - Integración completa con el sistema macOS
  - Conversión automática de icono PNG a ICNS
  - Abre Terminal automáticamente al ejecutar
  - Manejo de permisos y seguridad de macOS

- **Características comunes de ambos scripts**
  - Instalación de un solo comando
  - Verificaciones de integridad del proyecto
  - Modo interactivo con confirmaciones
  - Prueba del acceso directo después de crearlo
  - Instrucciones detalladas de uso
  - Manejo de errores con soluciones alternativas

### 🔧 Mejorado
- **Interfaz de usuario** - Mejoras visuales en modales
- **Rendimiento** - Optimización de caché de Markdown
- **Documentación** - README.md completamente actualizado

### 🐛 Corregido
- ✅ Mejoras en la detección de modelos de IA
- ✅ Optimización del renderizado de prompts
- ✅ Correcciones menores de estilo CSS

---

## [2.1.0] - 2025-01-19

### 🎯 Instalación Simplificada (MAJOR)
**¡Versión limpia sin configuración de firewall para máxima simplicidad!**

#### ✨ Añadido

##### 🚀 Instalación y Despliegue
- **Instalación de un solo comando**
  - Configuración automática local y remota sin firewall
  - Auto-detección inteligente de IP del servidor
  - Detección automática de modelos Ollama instalados
  - Zero-config: Sin configuración adicional requerida

- **🐳 Docker Edition optimizada**
  - Contenedores Docker con configuración automática
  - Scripts de gestión dedicados (`docker-start.sh`, `docker-stop.sh`, etc.)
  - Health checks automáticos para todos los servicios
  - Volúmenes persistentes para datos y chats
  - Docker Compose v2 (sin warnings de versión obsoleta)

- **🌐 Acceso Universal**
  - Local: `http://localhost:8000/msn-ai.html`
  - Remoto: `http://[IP-SERVIDOR]:8000/msn-ai.html`
  - Auto-detección del tipo de acceso en JavaScript
  - URLs de Ollama configuradas automáticamente

##### 🎭 Estados de Presencia
- **Selector de estados de usuario** como MSN clásico
  - 🟢 Online - Disponible
  - 🟡 Away - Ausente
  - 🔴 Busy - Ocupado
  - ⚪ Invisible - Aparecer desconectado
- **Notificación de estado a la IA** (opcional)
  - La IA recibe notificación automática cuando cambias tu estado
  - La IA responde contextualmente al cambio de estado
  - Configurable desde el modal de configuración
  - Persistencia del estado entre sesiones
  - Mensajes de sistema diferenciados visualmente

##### 📝 Edición de Texto Avanzada
- **Ajuste de tamaño de fuente**
  - Botones para aumentar/disminuir tamaño de texto
  - Rango: 10px a 32px (ajustable en pasos de 2px)
  - Persistencia de preferencia entre sesiones
  - Mejora la accesibilidad
- **Emoticones integrados**
  - Categoría Naturales 😊 (15 emojis)
  - Categoría Amor ❤️ (15 emojis)
  - Picker desplegable con selección visual
  - Inserción directa en el área de texto
- **Formato de texto**
  - Negrita, Cursiva, Subrayado
  - Editor de texto con botones dedicados
  - Aplicación de formato mediante comandos de documento
- **Dictado por voz** 🎤
  - Transcripción de voz a texto con Web Speech API
  - Compatible con Chrome, Edge y navegadores modernos
  - Requiere permisos de micrófono
  - Indicador visual durante la grabación
  - Manejo de errores y permisos denegados
- **Subir archivos de texto**
  - Carga archivos .txt directamente al chat
  - Ideal para consultas largas o código
  - Preview del contenido antes de enviar
- **Subir archivos PDF** 📄
  - Carga y procesamiento de archivos PDF
  - Extracción de texto con PDF.js
  - OCR integrado con Tesseract.js para PDFs escaneados
  - Soporte para múltiples idiomas (español e inglés)
  - Fragmentación inteligente de texto en chunks
  - Límite de 10MB por archivo
  - Vista previa del nombre y número de páginas
  - Contexto PDF temporal (no se guarda en historial)
- **Zumbido/Nudge manual** 📳
  - Botón para enviar "sacudidas" como MSN original
  - Animación de vibración auténtica
  - Sonido característico de MSN
  - La IA responde al nudge contextualmente

##### 🔍 Búsqueda y Organización Mejorada
- **Búsqueda avanzada en dos niveles**
  - Búsqueda general: filtra lista de chats por título
  - Búsqueda específica: busca dentro del chat activo
  - Resaltado de coincidencias en mensajes
  - Botón para limpiar búsqueda
  - Búsqueda en tiempo real (sin necesidad de presionar Enter)
- **Ordenar historial de chats**
  - Organización por fecha ascendente/descendente
  - Icono visual que indica el orden actual
  - Persistencia del orden entre sesiones
  - Toggle fácil con un clic
- **Exportación flexible de chats**
  - Exportar todos los chats (formato JSON)
  - Exportar solo chats seleccionados (con checkboxes)
  - Exportar chat individual activo
  - Incluye configuración y metadatos

##### 🛠️ Funcionalidades Adicionales de Chat
- **Limpiar chat** - Borra mensajes sin eliminar el chat completo
- **Cerrar chat** - Cierra la vista sin eliminar historial (con confirmación)
- **Imprimir chat** - Genera versión imprimible de la conversación con estilos
- **Modal de confirmación** para eliminar chats (previene errores accidentales)
- **Modal de información** con datos de contacto y documentación completa
- **Sistema de selección múltiple** - Checkboxes para exportación selectiva
- **Indicadores de no leídos** - Resalta chats con mensajes nuevos en verde
- **Multi-chat simultáneo** - La IA responde en varios chats mientras navegas
- **Detener respuesta** - Botón para abortar generación de IA en curso
- **Importación inteligente** - Resolución automática de conflictos al importar
- **Agrupación por modelo** - Los chats se agrupan por modelo de IA utilizado
- **Cambio automático de modelo** - Al seleccionar un chat, cambia al modelo usado

##### 🌍 Sistema Multi-idioma
- **22 idiomas soportados**
  - Español (es), Inglés (en), Alemán (de), Francés (fr)
  - Árabe (ar), Chino (zh), Hindi (hi), Bengalí (bn)
  - Portugués (pt), Ruso (ru), Japonés (ja), Coreano (ko)
  - Indonesio (id), Turco (tr), Urdu (ur), Vietnamita (vi)
  - Tamil (ta), Telugu (te), Maratí (mr), Panyabí (pa)
  - Quechua (qu), Aymara (ay)
- **Detección automática de idioma del navegador**
- **Selector de idioma en configuración**
- **Traducción completa de interfaz**
- **Persistencia de preferencia de idioma**
- **Archivos JSON de traducción** en directorio `lang/`

##### 🔒 Seguridad y Renderizado
- **Renderizado seguro de Markdown**
  - Integración con marked.js para conversión de Markdown
  - Sanitización con DOMPurify para prevenir XSS
  - Resaltado de sintaxis con Highlight.js
  - Soporte para bloques de código con lenguajes
  - Listas, tablas, enlaces y formato completo

#### 🔧 Mejorado

##### Interface y UX
- **Interface MSN-AI (arquitectura modularizada)**
  - `msn-ai.html` (827 líneas) - Estructura HTML semántica
  - `msn-ai.js` (4,697 líneas) - Lógica JavaScript modular y robusta
  - `styles.css` (1,666 líneas) - Estilos CSS completos y responsivos
  - **Total: 7,190 líneas de código**
  - Auto-configuración mejorada para acceso local y remoto
  - Carga automática de modelos disponibles
  - Auto-selección del primer modelo disponible
  - Logging detallado para diagnóstico
  - Manejo robusto de errores de conexión
  - Sistema de eventos para componentes UI
  - Gestión de estados de respuesta múltiple

##### Configuración
- **Modal de configuración expandido**
  - Opción para activar/desactivar sonidos
  - Opción para notificar cambios de estado a la IA
  - Selector de idioma de interfaz (22 idiomas)
  - Configuración de servidor Ollama (autodetección o manual)
  - Selector de modelo de IA con carga dinámica
  - Botón "Probar Conexión" para verificar Ollama
  - Timeout de API configurable
  - Persistencia de todas las configuraciones

##### Scripts de Instalación
- **Scripts Docker mejorados**
  - `docker-start.sh` - Inicio automático
  - `docker-stop.sh` - Detención segura
  - `docker-status.sh` - Monitor de estado
  - `docker-logs.sh` - Visualización de logs
  - `docker-cleanup.sh` - Limpieza completa
  - `docker-check-config.sh` - Verificación de configuración
  - `docker-test-ai.sh` - Test de IA en Docker
  - `ai-setup-docker.sh` - Configuración automática de hardware y modelos
- **Scripts locales optimizados**
  - `start-msnai.sh` - Instalación local Linux
  - `start-msnai-mac.sh` - Instalación local macOS
  - `start-msnai.ps1` - Instalación Windows PowerShell
  - `start-msnai-docker.sh` - Instalación Docker Linux
  - `start-msnai-docker-mac.sh` - Instalación Docker macOS
  - `start-msnai-docker.ps1` - Instalación Docker Windows
  - `ai_check_all.sh` - Verificación IA Linux
  - `ai_check_all_mac.sh` - Verificación IA macOS
  - `ai_check_all.ps1` - Verificación IA Windows
  - Eliminación de configuración automática de firewall
  - Mensajes informativos mejorados
  - Verificación automática de conectividad

#### 🗑️ Eliminado
- Configuración automática de firewall UFW (simplificación)
- Scripts relacionados con SSH recovery (innecesarios)
- Dependencias de configuración manual de puertos
- Complejidad innecesaria en scripts de instalación
- Referencias a directorio `backup/` (no existente)
- Inconsistencias de versiones en documentación
- Warnings de versión obsoleta en Docker Compose

#### 🐛 Corregido
- ✅ Problema de detección de modelos Ollama
- ✅ Indicador de conexión siempre en rojo (ahora funcional)
- ✅ Conflictos entre localStorage y auto-detección
- ✅ Error en método `renderChats()` (corregido a `renderChatList()`)
- ✅ Verificaciones DOM en `updateSettingsUI()`
- ✅ Inconsistencias en versiones de documentación (unificado a v2.1.0)
- ✅ Descripción incorrecta de arquitectura (ahora modular en 3 archivos)
- ✅ Healthcheck circular dependency en Docker
- ✅ Error "docker-compose: command not found" (scripts actualizados a Docker Compose v2)
- ✅ Warnings de versión obsoleta en docker-compose.yml
- ✅ Problemas de encoding en archivos de idioma
- ✅ Búsqueda dentro de chat no resaltaba correctamente
- ✅ Botón de detener respuesta no se ocultaba correctamente
- ✅ Conflictos al importar chats duplicados
- ✅ Scroll automático al fondo al recibir respuestas
- ✅ Detección de scroll manual del usuario

#### 📚 Documentación Actualizada
- **README.md** - Expandido con todas las funcionalidades UI y 22 idiomas
- **CHANGELOG.md** - Registro detallado de cambios y mejoras (este archivo)
- **Coherencia 100%** entre código (HTML/JS/CSS) y documentación
- **Métricas actualizadas** - Líneas de código, funcionalidades, idiomas

### 💡 Notas Técnicas v3.0.2

#### Arquitectura del System Prompt
- **Inyección de Contexto**: El system prompt se inyecta como primer mensaje con `role: "system"` según especificación de Ollama API
- **Reemplazo de Variables**: Las variables `{{MODEL_NAME}}` y `{{PARTICIPANT_LIST}}` se procesan antes de enviar a cada modelo
- **Gestión de Estado**: Sistema inteligente para detectar y preservar personalizaciones del usuario
- **Sincronización**: Actualización automática en cambios de idioma si el prompt es un default

#### Mejoras de Rate Limiting
- Sistema de rate limiting ya integrado trabaja en conjunto con el system prompt
- Prevención de bloqueos por exceso de peticiones a la API
- Manejo robusto de errores 429 con backoff exponencial

### 💡 Notas Técnicas v2.1.1
- **Firewall**: MSN-AI funciona con firewall deshabilitado para simplicidad máxima
- **Puertos**: 8000 (Web) y 11434 (Ollama) quedan automáticamente disponibles
- **Seguridad**: Para entornos de producción, configurar firewall manualmente según necesidades
- **Arquitectura**: Aplicación modularizada en 3 archivos (HTML + JS + CSS)
- **Total líneas de código**: 9,375 líneas (827 HTML + 6,882 JS + 1,666 CSS)
- **Idiomas**: 22 archivos JSON de traducción en directorio `lang/`
- **Compatibilidad**: Navegadores modernos (Chrome, Edge, Firefox, Safari)
- **Almacenamiento**: localStorage del navegador e IndexedDB para archivos
- **Librerías externas**:
  - marked.js (v12.0.2) - Conversión de Markdown
  - DOMPurify (v3.0.5) - Sanitización HTML
  - Highlight.js (v11.10.0) - Resaltado de sintaxis
  - PDF.js (v3.11.174) - Procesamiento de PDFs
  - Tesseract.js (v5.0.4) - OCR para PDFs escaneados

### 📊 Estadísticas v2.1.1
- **60+ características** completamente funcionales
- **22 idiomas** soportados con traducciones completas
- **42 scripts** de automatización (32 Shell + 10 PowerShell)
- **11 campos** en generador de prompts profesional
- **5 sonidos auténticos** de MSN integrados
- **4 estados de presencia** implementados (Online, Away, Busy, Invisible)
- **2 categorías de emoticones** disponibles (30 emojis totales)
- **9,375 líneas** de código frontend
- **3 archivos principales** (HTML, JS, CSS) modularizados
- **4 volúmenes Docker** para persistencia de datos
- **3 servicios Docker** (msn-ai, ollama, ai-setup)
- **2 modos de instalación** (Docker y Local)
- **102 archivos multimedia** en carpeta assets/

---

### 📊 Estadísticas v3.0.2

#### Nuevas Funcionalidades
- **1** nueva función principal: System Prompt configurable
- **2** nuevas funciones auxiliares: `updateGroupChatSystemPrompt()`, `isDefaultSystemPrompt()`
- **1** nuevo botón de UI: Restaurar system prompt
- **44** nuevas claves de traducción (2 por idioma × 22 idiomas)
- **~150** líneas de código JavaScript agregadas
- **~20** líneas de HTML agregadas

#### Mejoras de Experiencia
- ✅ Traducción automática del system prompt al cambiar idioma
- ✅ Respeto a personalizaciones del usuario
- ✅ Interfaz intuitiva con botón de restauración
- ✅ Mejor calidad de respuestas en salas grupales

---

## [1.0.0] - 2025-01-15

### 🎉 Versión Inicial
**Primera versión estable de MSN-AI con interfaz nostálgica de Windows Live Messenger**

#### ✨ Características Principales
- **🎨 Interfaz auténtica** de Windows Live Messenger 8.5
- **🤖 Integración con Ollama** para IA local (Mistral, Llama, Phi3, etc.)
- **💾 Persistencia de chats** con localStorage del navegador
- **🔊 Sonidos originales** de MSN Messenger (5 sonidos incluidos)
- **📤 Import/Export** de conversaciones en formato JSON
- **🌐 Instalación local** con servidor Python/HTTP integrado
- **💬 Gestión básica de chats** (crear, seleccionar, eliminar)
- **🔍 Búsqueda básica** en lista de chats
- **⚙️ Configuración** de servidor Ollama y modelo de IA

#### 🚀 Scripts Incluidos (Local)
- `start-msnai.sh` - Instalación local Linux
- `start-msnai-mac.sh` - Instalación local macOS
- `start-msnai.ps1` - Instalación Windows PowerShell
- `ai_check_all.sh` - Verificación y configuración de IA Linux
- `ai_check_all_mac.sh` - Verificación IA macOS
- `ai_check_all.ps1` - Verificación IA Windows
- `test-msnai.sh` - Tests de componentes
- `create-desktop-shortcut.ps1` - Crear acceso directo Windows

#### 🎵 Assets Incluidos
- Sonidos originales MSN (login, mensajes, nudge, etc.)
- Imágenes de interfaz auténticas
- Fondos y elementos visuales de Windows Live Messenger

#### 📏 Métricas v1.0.0
- **25+ características** básicas funcionales
- **1 idioma** soportado (Español)
- **8 scripts** de instalación y gestión
- **5 sonidos** integrados
- **~3,500 líneas** de código frontend

---

## 🔮 Próximas versiones

### [2.2.0] - En desarrollo
- 🎨 Personalización de temas y colores
- 📱 Mejoras en responsive design para móviles
- 🔐 Cifrado opcional de conversaciones (AES-256)
- 🗂️ Organización de chats por carpetas/categorías
- 📊 Estadísticas de uso y analytics local
- 🔄 Sincronización entre dispositivos (opcional)
- 🎯 Asistente de mejora de prompts con IA
- 📝 Plantillas de prompts predefinidas por categoría
- 🌟 Sistema de favoritos y destacados
- 🔍 Búsqueda avanzada con filtros múltiples
- 🖼️ Soporte para envío de imágenes al chat
- 🎨 Editor de prompts con vista previa en tiempo real

### [3.0.0] - Futuro
- 🎥 Soporte para imágenes en conversaciones (modelos multimodales)
- 🤖 Múltiples IAs simultáneas (debates entre modelos)
- 🎮 Modo de juego: Adivina quién (IA vs IA)
- 🌐 API REST para integración externa
- 📦 Plugins y extensiones de comunidad
- 🔌 Sistema de extensiones con marketplace
- 🎤 Síntesis de voz (TTS) para respuestas de IA
- 📹 Videollamadas simuladas con avatares IA
- 🌍 Modo colaborativo multi-usuario
- 💼 Modo empresarial con gestión de equipos

---

## 🏆 Hitos del Proyecto

### Diciembre 2024
- 🎄 Concepción del proyecto MSN-AI
- 📐 Diseño de arquitectura inicial
- 🎨 Prototipo de interfaz nostálgica

### Enero 2025
- 🚀 **v1.0.0** - Primera versión estable (15 de enero)
- 🎭 **v2.1.0** - Versión con múltiples mejoras (19 de enero)
- 📚 Documentación completa y profesional
- 🌍 Sistema multi-idioma implementado (22 idiomas)
- 🐳 Docker Edition optimizada

### Octubre 2025
- 📝 **v2.1.1** - Sistema de generador de prompts profesional (23 de octubre)
- 💾 Gestor completo de biblioteca de prompts
- 🖥️ Accesos directos para escritorio (Linux y macOS)
- 🔧 Mejoras continuas en estabilidad y UX
- 📊 Documentación actualizada con estadísticas completas

---

## 📋 Notas de Desarrollo

### Convenciones de Commits
- ✨ `feat:` Nueva funcionalidad
- 🐛 `fix:` Corrección de bug
- 📚 `docs:` Cambios en documentación
- 🎨 `style:` Cambios de formato/estilo
- ♻️ `refactor:` Refactorización de código
- ⚡ `perf:` Mejoras de rendimiento
- ✅ `test:` Añadir o modificar tests
- 🔧 `chore:` Tareas de mantenimiento
- 🚀 `deploy:` Cambios relacionados con despliegue

### Versionado Semántico
- **MAJOR** (X.0.0): Cambios incompatibles con versiones anteriores
- **MINOR** (x.Y.0): Nueva funcionalidad compatible con versiones anteriores
- **PATCH** (x.y.Z): Correcciones de bugs compatibles

---

**🚀 MSN-AI** - Donde la nostalgia se encuentra con la inteligencia artificial moderna

**Desarrollado con ❤️ por Alan Mac-Arthur García Díaz**

**Licencia GPL-3.0 • 2024-2025**

---

📧 **Contacto**: mac100185@gmail.com
🐙 **GitHub**: https://github.com/mac100185/MSN-AI
⭐ **Si te gusta el proyecto, deja una estrella en GitHub!**

---

## 📜 Licencia

Este proyecto está licenciado bajo la Licencia Pública General GNU v3.0 (GPL-3.0).

**Derechos**: © 2024-2025 Alan Mac-Arthur García Díaz

Para más información sobre la licencia, consulta el archivo [LICENSE](LICENSE) en la raíz del proyecto.

---

---

## 🔄 Registro de Actualizaciones

| Versión | Fecha | Tipo | Descripción |
|---------|-------|------|-------------|
| 3.1.1 | 2026-12-11 | Patch | El bloque de codigo de la sala de expertos se quedaba sin palabras clave (el render final reutilizaba el HTML a medias del render en vivo) |
| 3.1.0 | 2026-12-10 | Minor | Cinco rondas de QA (E73-E78): el codigo grande en chats individuales y en la sala de expertos, el resaltado, los falsos positivos del parser y del detector de rachas |
| 2.1.1 | 2025-10-23 | Minor | Generador de prompts + Gestor de biblioteca + Accesos directos |
| 2.1.0 | 2025-01-19 | Minor | Instalación simplificada + Multi-idioma + Docker optimizado |
| 1.0.0 | 2025-01-15 | Major | Primera versión estable |

---

*Última actualización: 11 de diciembre de 2026*

*Este changelog se mantiene actualizado con cada versión.*

# AGENTS.md — MSN-AI

Reglas permanentes para cualquier agente (o persona) que trabaje en este
repositorio.

**Por qué existe este fichero.** Estas reglas vivían solo en la conversación:
cada vez que la sesión se compactaba o que otro agente retomaba el proyecto,
se perdían. Un repositorio con 346 commits, 99 grupos de pruebas y
reglas no obvias necesita que sus reglas estén **versionadas junto al código**.

**Alcance.** Estas reglas son para el trabajo *en* este repositorio. No
describen la app (eso está en `README.md`) ni el historial de correcciones
(eso está en `CHANGELOG.md`).

---

## 1. Reglas de git

### 1.1 Solo commits locales. El push, solo si el propietario pide una release

```bash
GIT_EDITOR=true git commit -m "..."   # sí
git push                                # NO, nunca (salvo que lo pida)
```

**Por qué:** el repositorio remoto es del usuario y cada ronda de QA se
entrega como commits locales. Un push publicaría código sin revisar por
el equipo de QA.

**Excepción (la release):** cuando el propietario pide expresamente
publicar una version, se hace el push. Entonces el proceso es el de
siempre: comprobar que la suite esta en verde, subir la version del
fichero `VERSION` (la fuente de verdad: ningun lanzador lleva su propia
version escrita a mano), crear el tag `vX.Y.Z`, subir `main` y el tag, y
publicar el Release de GitHub con las notas de la version.

**Cómo comprobarlo antes de terminar una ronda:**

```bash
git --no-pager log --oneline origin/main..HEAD | wc -l   # commits sin subir
```

### 1.2 Formato del mensaje de commit

Conventional Commits en español, con el identificador de la ronda entre
paréntesis:

```
fix(qa): el nombre del fichero era el que pidio el usuario (E69)
test(qa): el grupo E69 comprueba tambien la evidencia real de la QA
```

**Por qué:** la serie de rondas (E1…E69) es la columna vertebral del
historial. El sufijo `(E69)` permite localizar de un vistazo todo lo que
tocó una ronda concreta.

### 1.3 `git` siempre con paginador desactivado

```bash
git --no-pager log --oneline -5
git --no-optional-locks status
GIT_EDITOR=true git rebase ...
```

**Por qué:** sin `--no-pager`, un comando de lectura se queda esperando la
confirmación del paginador en un terminal interactivo y cuelga la sesión.

---

## 2. La app y su entorno

### 2.1 Sin npm, sin build, sin dependencias de red

Todo el frontend es JS plano (`msn-ai.js`, 34 000+ líneas), `msn-ai.html` y
`styles.css`. Las librerías de terceros viven **versionadas** en `vendor/`.

**Por qué:** la app tiene que funcionar en un PC **sin conexión a internet**
(escenario de modelos locales). Si algo se descarga en tiempo de ejecución,
se rompe en ese escenario. Nunca introduzcas una dependencia de red.

### 2.2 Los datos de la QA son una entrada externa

`tmp_msn/` es **temporal**: está en el `.gitignore` (línea 14) y los ficheros
de cada ronda se borran y se sustituyen por los de la ronda siguiente.

**Consecuencia obligatoria:** ninguna prueba puede apuntar a un fichero
concreto de una ronda (`mario-2.html`, `msn-ai-chats-2026-12-02.json`). Hay
que **descubrir** la evidencia:

```js
const { evidenciaQA } = require("./evidencia_qa.js");
const ev = evidenciaQA(REPO);
if (!ev.hayEvidencia) {
  console.log(`  ℹ️  ${ev.aviso}`);   // se salta, no falla
}
```

**Por qué:** una prueba que apunta a un nombre fijo deja de comprobar nada
en cuanto la QA renombra sus ficheros, y falla (o peor, se salta en
silencio) sin motivo.

### 2.3 Los tres escenarios de ejecución

La app se comporta de forma distinta según quién ejecuta el modelo, y **las
restricciones de contexto NO son las mismas**:

| Escenario | Contexto | Presupuesto |
|---|---|---|
| Chat individual, **modelo cloud** | el que declara el proveedor | **no se recorta** |
| Chat individual, **modelo local** | el de la máquina | se recorta por RAM y CPU |
| Sala de expertos, **solo cloud** | el que declara el proveedor | **no se recorta** |
| Sala de expertos, **solo local** | el del local más pequeño | se recorta |
| Sala de expertos, **mixta** | el del local más pequeño (manda el más pequeño) | se recorta |

**Por qué:** en la nube no hay RAM local ni cuello de botella de CPU que
pagar; el límite real es el del proveedor y lo pone su API (el `num_predict`
se **omite**, no se inventa). Recortar el presupuesto de un modelo cloud es
lo que obligaba al usuario a pulsar «Continuar» tres o cuatro veces.

La app **debe saber en qué escenario está** (`getEscenarioDeSala`,
`getRoomScenario`): no se puede decidir el presupuesto sin eso.

### 2.4 El tiempo de espera se calcula, no se inventa

El aviso «Con este modelo esto puede tardar unos N minutos» sale de una
**medición** (velocidad real × tokens que faltan), nunca de un número
escrito a mano.

- En la **nube** el reloj es de **inactividad**: se reinicia con cada trozo
  que llega (como el `sock_read` de Open WebUI).
- En un **local** el límite es de hardware: pedir más tokens son más
  minutos de espera en la CPU.

**Por qué:** un mensaje que decía «12 minutos» cuando la respuesta llegó en
20 segundos hacía que el usuario pensara que la app estaba colgada.

---

## 3. Escribir pruebas

### 3.1 Los extractores: nunca contar llaves a pelo

```js
const { montar, montarConDependencias, textoDe } = require("./extraer_metodo");
const { crearApp, crearDom } = require("./qa_helpers.js");
```

**Prohibido** contar llaves manualmente ni hacer `src.slice(src.indexOf(...) + NNNN)`.

**Por qué:** ese contador ve las llaves de los **comentarios**, de las
**cadenas** y de las **expresiones regulares**, y se equivoca. Ha pasado
varias veces: un comentario con `}` hizo que `sendToAI` terminara antes de
tiempo y **fallaron cuatro grupos de pruebas a la vez** sin que nadie hubiera
tocado nada. Un acento grave dentro de una regex (`/[{};=<>[\]()`|\`]/`) es
el inicio de una plantilla: el contador se comía el resto del fichero.

### 3.2 Los métodos nuevos deben ser DEFENSIVOS

```js
// Mal: revienta si el método no está montado (los tests lo montan aislado)
const cola = this.calcularColaDegenerada(turno, fullResponse, racha);

// Bien
const cola = typeof this.calcularColaDegenerada === "function"
  ? this.calcularColaDegenerada(turno, fullResponse, racha)
  : valorPorDefecto;
```

**Por qué:** 50 de los ficheros de pruebas extraen los métodos **por
separado** y los montan en un objeto mínimo. Si un método nuevo llama a
otro que no está montado, el test falla con «is not a function» y el error
no señala el método real.

### 3.3 Un método de clase con 2 espacios de indentación es superficie

`test_qa_inventario.js` considera **código muerto** cualquier método
declarado en la clase con 2 espacios de indentación que no se use desde
ningún sitio (las pruebas también cuentan como uso).

**Por qué:** es la red que avisa de un botón que sepaint pero no se conecta.
Si necesitas un método auxiliar de la clase, decláralo como
`function () {}` en un objeto, o como `MSNAI.prototype.x = function () {}`.

### 3.4 Si `verify_ambito.js` marca una referencia nueva, añádela a `CONOCIDOS`

Ese test tiene una lista de referencias cruzadas que el limpiador no sabe
resolver. Si aparece un candidato **nuevo**, el test falla.

**Por qué:** es exactamente el síntoma de un bug de alcance: una
referencia que sobrevive donde no debería.

### 3.5 Las cifras del README se comprueban contra el código

`test_readme_cifras.js` falla si el README dice un número de líneas que ya
no es real.

```bash
node tools/actualizar_cifras_readme.js   # las actualiza todas de una vez
```

**Por qué:** el README se escribió a mano y se quedó desfasado (decía
16 373 líneas cuando ya eran 33 075). Se actualiza **siempre** después de
editar `msn-ai.js`.

---

## 4. Reglas de implementación

### 4.1 Nunca borres lo que el usuario ya tiene en pantalla

Si un texto degenerado (una racha, una corrupción) se detecta **después** de
que el modelo ya lo escribió, el corte solo puede afectar a lo que el modelo
escribe **ahora**. Lo ya entregado se conserva siempre.

**Por qué:** es el principio de E64. Sin él, continuar una respuesta
larguísima la reducía de 126 000 caracteres a 40: el usuario perdía todo lo
que ya había leído.

### 4.2 Un detector nuevo no puede dar falsos positivos

Un detector que confunde contenido **legítimo** con basura es peor que no
tenerlo: recorta respuestas buenas.

Al añadir un detector, comprueba **como mínimo**:

1. el caso real que motiva el detector (se detecta);
2. un caso legítimo parecido (no se marca);
3. el tiempo que tarda (si va en el bucle de render, cada milisegundo cuenta).

**Por qué:** en la ronda E69, el detector de rachas comparaba solo *palabras*
y marcaba el código legítimo de un juego (`ctx.lineTo(N, M);` repetido 1 200
veces): el mensaje se quedó con 273 caracteres en vez de 25 420.

### 4.3 Render: el coste se mide, no se supone

El coste de un frame se mide **en el navegador real**, no se estima:

```js
const t0 = performance.now();
// ... la operación ...
console.log(performance.now() - t0);
```

**Por qué:** el congelamiento de la ronda E67 no era del render: era una
regex O(n²) que tardaba 105 segundos con una línea de 280 000 caracteres.

### 4.4 Idioma

Español en el código, los comentarios y la documentación. Las **cadenas de
la interfaz** van en `lang/*.json` (22 idiomas, las mismas claves en todos:
lo comprueba `test_readme_cifras.js`).

---

## 5. El ciclo de trabajo de una ronda

La app se corrige por **rondas de QA**. Cada ronda tiene su identificador
(`E69`, `E70`…) y su grupo de pruebas.

### 5.1 Reproducir antes de arreglar

Un bug se arregla con **una prueba que falla antes** del arreglo. Sin esa
prueba no se sabe si el arreglo funciona.

```bash
# 1) La prueba nueva falla (esto es lo que se quiere ver antes de tocar nada)
node tests/unit/test_fixes_E69.js

# 2) Se corrige

# 3) La suite completa en verde
bash tests/run.sh

# 4) Y las E2E (con navegador real)
bash tests/e2e/asegurar_servidor.sh 8097   # el servidor se muere solo
bash tests/run.sh --e2e
```

### 5.2 El servidor de las E2E se muere solo

`tests/e2e/servidor.mjs` se queda zombi y deja el puerto 8097 ocupado.
Entonces **todas** las E2E fallan con «timeout esperando: carga» y parece
un fallo de la app cuando en realidad no hay nadie sirviendo la página.

```bash
bash tests/e2e/asegurar_servidor.sh 8097
```

Ese script **solo** cierra un proceso que sea del propio proyecto: nunca
toca un proceso ajeno.

### 5.3 La suite completa, dos veces

```bash
bash tests/run.sh --e2e     # ~5 minutos
```

Se ejecuta **dos veces seguidas**: la segunda vez se ve si un cambio ha
dejado la suite inestable (lo que antes se detectaba en la ronda de QA, en
la máquina del usuario).

### 5.4 La revisión desde contexto fresco

```bash
node tools/revisar_codigo.js          # revisa el cambio sin commitear
node tools/revisar_codigo.js <fichero> # revisa un fichero concreto
```

**Por qué existe.** Quien escribe el código y quien lo revisa en el mismo
contexto tiene un **sesgo**: ya se sabe lo que se quiso hacer y se lee como
se quiso hacer. En la ronda E69 el agente introdujo **dos regresiones
propias** (un falso positivo del detector de rachas y una pérdida de lo ya
escrito al continuar) y las detectó porque **los tests fallaron**, no
porque las viera al releer el código.

El revisor lee el cambio **sin ese contexto**: solo el diff, el código
alrededor y las reglas del repo. Comprueba lo verificable:

| Comprobación | Qué atrapa |
|---|---|
| `node --check` | El código no compila |
| Variables declaradas | **El bug de la ronda E69**: `index` en vez de `messageIndex` (un `ReferenceError` que abortaba la ronda) |
| Llamadas defensivas | Un método nuevo que llama a otro sin comprobar que existe (los tests lo montan aislado) |
| `verify_ambito.js` | Referencias cruzadas nuevas sin registrar |
| Cifras del README | Documentación desfasada |
| Llaves en comentarios | Rompen los extractores (y con ellos, cuatro grupos de pruebas) |

**Lo que NO hace, y es importante:** no juzga el estilo, ni la
arquitectura, ni la legibilidad. Eso no se puede comprobar de forma
automática y aquí solo daría ruido. **Una revisión limpia con cero
hallazgos es un resultado válido**: no se inventa ninguno para justificar
que se le invocó.

Está integrado en `tests/run.sh`: se ejecuta en cada ronda, antes de la
suite.

### 5.5 La QA: la prueba final no conoce el código

Antes de dar la ronda por cerrada, una prueba **simula el uso desde la
perspectiva de quien usa la app** (no de quien loTruca: enviar un
mensaje, ver la respuesta, comprobar que no hay avisos de error, que el
fichero se llama como se pidió…

**Por qué:** las pruebas que comprueban la implementación pasan aunque la app
se comporte mal. La prueba de QA es la que se parece a lo que hará el
equipo de pruebas.

### 5.6 El CHANGELOG se actualiza en CADA ronda

**Es obligatorio.** Una ronda que arregla algo y no lo escribe en el
`CHANGELOG.md` esta a medias: el CHANGELOG es el registro de por que se
arreglo cada cosa, y sin el la correccion se pierde en cuanto se compacta
la sesion.

Al cerrar cada ronda:

1. Se escribe la entrada de la ronda en `CHANGELOG.md`, con el **sintoma**
   (lo que ve el usuario), la **causa** (medida, no supuesta) y el
   **arreglo**, citando la evidencia (`tmp_msn/logs_pruebas/`).
2. Si la ronda cambia la version, se suben `VERSION` (la fuente unica de
   verdad), el pie de `msn-ai.html`, el `docker-compose.yml` y la cabecera
   del `README.md`. Un test (`test_despliegues.js`) comprueba que ningun
   lanzador lleva su propia version escrita a mano.
3. El README **no** lleva un bloque de novedades en la cabecera: esa
   informacion vive en el CHANGELOG. En el README solo va una linea que
   apunte a el.

```bash
# Al terminar la ronda, antes de dar por cerrada:
node tools/actualizar_cifras_readme.js     # las cifras del README
node tests/unit/test_readme_cifras.js      # que cuadran
node tests/unit/test_despliegues.js       # que la version es coherente
```

**Por qué**: el CHANGELOG es lo que lee el usuario para saber qué ha
cambiado entre versiones. Con las rondas E80 a E84 se acumularon 15
commits sin una sola linea en el CHANGELOG: el README anunciaba novedades
de la v3.1.1 y el CHANGELOG se quedaba en la v3.1.1 mientras el codigo
llevaba cinco rondas por delante.

### 5.7 Limpiar el entorno al terminar

Las pruebas dejan basura en el disco y en la memoria:

```bash
rm -rf /tmp/cdp-profile-msnai-*   # perfiles de Chrome (43 MB cada uno)
ollama ps                            # modelos cargados en RAM
ls ~/Downloads                       # el usuario ve esta carpeta
```

**Por qué:** el usuario se quejó de la basura acumulada y de procesos que
no reconocía en su monitor.

---

## 6. Documentación

- `README.md`: lo que hace la app y cómo se despliega. Sus **cifras** las
  comprueba `test_readme_cifras.js`.
- `tests/README.md`: qué prueba cada grupo y cuántos hay.
- `CHANGELOG.md`: una entrada por ronda, con el **porqué** de cada cambio
  (no solo el qué). **Se actualiza en cada ronda** (ver 5.6).
- `.zed/settings.json`: los servidores de lenguaje que se desactivan en este
  proyecto, **con el motivo medido** (246 MB de RAM entre Tailwind y ESLint
  que no aportan nada aquí).

---

## 7. Cómo leer los registros de la QA

`tmp_msn/logs_pruebas/` trae: el **HAR** (lo que se pidió y lo que se
recibió), la **consola** del navegador, el **export de chats** (con las
respuestas enteras de los modelos), y los **ficheros descargados** por el
usuario.

Para investigar una ronda:

1. `har.har` → qué se pidió de verdad (el prompt, el `num_predict`, el
   `done_reason`). Es la fuente de verdad de lo que hizo la app.
2. `localhost-*.log` → la consola del navegador: errores, avisos y
  señales de la app.
3. `msn-ai-chats-*.json` y los `chat-*.txt` → **las respuestas de los
   modelos**, para leer la coherencia de la conversación y ver si la app
   las corrompió.
4. Los `.html` descargados → para comprobar que el código entregado
   funciona.

**Regla:** una afirmación sobre un bug necesita **evidencia** de estos
ficheros. Si se afirma algo sin citar el HAR o el log, es una hipótesis.

---

## 8. Lo que NO hay que hacer

| No | Por qué |
|---|---|
| `git push` | El usuario hace el push; el agente nunca |
| Contar llaves a mano en las pruebas | Se rompe con un `}` en un comentario |
| Apuntar a un fichero concreto de `tmp_msn/` | La QA los renombra cada ronda |
| Instalar dependencias de red | La app tiene que funcionar sin internet |
| Recortar el presupuesto de un modelo cloud | El límite lo pone el proveedor |
| Inventar cifras de tiempo o de tamaño | Se calculan con mediciones |
| Fabricar un hallazgo en una revisión | Una revisión limpia con cero hallazgos es válida |
| Marcar texto legítimo como degenerado | Es peor que no detectarlo |

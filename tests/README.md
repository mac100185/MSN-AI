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
    test_fixes_E17.js          velocidad de generación, presupuesto y contexto por RAM
    test_fixes_E18.js          respuestas cortadas por el límite de generación
    test_fixes_E20_E21.js      presupuesto medido del modelo y compactación
    test_fixes_E22.js          tiempo de espera, detección de CPU, compactación
    test_fixes_E23.js          matemáticas, respuestas cortadas y carril local
    test_fixes_E24.js          system prompt propio de cada sala de expertos
    test_fixes_E25.js          contexto, adjuntos y presupuesto de las salas
    test_fixes_E26.js          RAM minima, reparto justo del contexto y bloqueo de salas
    verify_prompt_migration.js migración del prompt de fábrica por hash
  live/                  prueba contra el servidor Ollama real
    ollama_live.test.js
  e2e/                   pruebas en navegador (Chrome DevTools Protocol)
    helper_cdp.mjs            cliente CDP, descubrimiento del navegador, servidor estático
    servidor.mjs              servidor estático para las E2E
    verify_thinking_e2e.mjs        bloque plegable y control de `think` en salas
    verify_chat_thinking.mjs        bloque plegable en el chat individual
    verify_vivo_y_export.mjs        publicación en vivo, exportación e impresión
    verify_migracion_razonamiento.mjs  migración de los chats antiguos
    verify_cpu_y_cola.mjs           detección de CPU y presupuesto en la cola
    verify_matematicas.mjs         renderizado de las fórmulas LaTeX
    verify_prompt_sala.mjs          system prompt propio de cada sala (E24)
    verify_sala_ram.mjs             RAM, contexto y bloqueo de salas (E26)
    verify_recorte_cards.mjs        recorte de la descripción de las tarjetas
    diag_contexto_razonamiento.mjs   qué se envía realmente al modelo
    diag_ui.mjs                     estado de la interfaz al arrancar
  tools/                 utilidades de mantenimiento
    update_*_i18n.py       scripts que añaden claves a los 22 idiomas
    medir_*.py             mediciones que documentan el comportamiento real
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
| `test_despliegues.js` | Auditoría de despliegues: versión única, Docker, permisos, servidor | 52 |
| `test_fixes_E17.js` | Velocidad de generación, presupuesto de tokens, contexto por RAM | 26 |
| `test_fixes_E18.js` | Respuestas cortadas por el límite de generación | 17 |
| `test_fixes_E20_E21.js` | Presupuesto medido del modelo, compactación, compatibilidad | 38 |
| `test_fixes_E22.js` | Tiempo de espera por trabajo real, detección de CPU, compactación | 38 |
| `test_fixes_E23.js` | Matemáticas LaTeX, respuestas cortadas, RAM y carril local | 51 |
| `test_fixes_E24.js` | System prompt propio de cada sala, viaje en exportar/importar | 20 |
| `test_fixes_E25.js` | Contexto real de la sala, adjuntos duplicados, reloj del razonamiento, tope por tiempo | 42 |
| `test_fixes_E26.js` | RAM mínima, reparto justo del contexto, bloqueo de salas inviables | 34 |
| `verify_prompt_migration.js` | Migración del prompt de fábrica en los 22 idiomas | 1 |
| `ollama_live.test.js` | Comportamiento contra el servidor Ollama real | 10 |
| E2E | Bloque plegable, en vivo, exportación, impresión, CPU, matemáticas, prompt por sala, recorte, migración | ~70 |

Total de comprobaciones automáticas: **más de 500**.

---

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
node tests/e2e/verify_vivo_y_export.mjs
```

Las E2E necesitan la app servida. El runner la levanta por su cuenta; si se
ejecutan a mano:

```bash
node tests/e2e/servidor.mjs &
node tests/e2e/verify_chat_thinking.mjs
```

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

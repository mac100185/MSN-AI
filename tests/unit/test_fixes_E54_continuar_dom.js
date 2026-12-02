/**
 * E54: el boton "Continuar" del chat INDIVIDUAL (el de la QA del 02/12/2026).
 *
 * La QA reporto, en el chat individual con un modelo en la nube:
 *
 *   "el boton continuar no funciona, brinda el mensaje recursivo: 'Respuesta
 *    incompleta: el modelo agoto el limite de generacion' ... el boton de
 *    continuar fue presionado varias veces, parece que se queda congelado".
 *
 * La revision del codigo encontro TRES causas distintas, todas en la ruta de
 * continuacion del chat individual (la de la sala ya repintaba el mensaje):
 *
 *  A) `sendToAI` BORRABA el mensaje que se estaba escribiendo en su `finally`.
 *     En una continuacion el turno puede seguir (el reintento sin
 *     razonamiento vuelve a llamar a `sendToAI` con el MISMO turno), asi que
 *     el reintento repintaba en el mensaje equivocado (el ultimo del chat) y
 *     el mensaje continuado se quedaba con el texto viejo en pantalla.
 *
 *  B) Al terminar la continuacion NO se repintaba el mensaje. El aviso de
 *     "Respuesta incompleta" (con su boton "Continuar") vive FUERA del
 *     contenido, asi que sobrevive al repintado en vivo: el boton se quedaba
 *     en pantalla con una respuesta YA COMPLETA. Al pulsarlo, la app
 *     encontraba que el mensaje no estaba truncado y no hacia NADA (de ahi el
 *     "mensaje recursivo" y el boton que "no funciona").
 *
 *  C) El render COMPLEto (que hace `actualizarMensajeEnDOM`) tiraba el DOM y
 *     con el el scroll interno de los bloques de codigo: el usuario perdia de
 *     golpe la posicion dentro de un bloque de 400 lineas ("las barras de
 *     desplazamiento de los objetos internos dejan de funcionar").
 *
 * Ademas, la sala (que si repintaba) guardaba el scroll de los bloques por
 * INDICE, no por contenido: al anadirse un bloque nuevo los indices se
 * desplazaban y el scroll iba a otro bloque.
 */
const fs = require("fs");
const path = require("path");

const REPO = path.join(__dirname, "..", "..");
const src = fs.readFileSync(path.join(REPO, "msn-ai.js"), "utf8");

let passed = 0,
  failed = 0;
function check(name, cond, detail = "") {
  if (cond) {
    passed++;
    console.log(`  ✅ ${name}${detail ? ` — ${detail}` : ""}`);
  } else {
    failed++;
    console.log(`  ❌ ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

function matchBrace(openIdx) {
  let depth = 0;
  for (let i = openIdx; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}") {
      depth--;
      if (depth === 0) return i;
    }
  }
  throw new Error("no se encontro la llave de cierre");
}

/** Extrae un metodo de la clase (no un `MSNAI.prototype.x = function`). */
function extractMethodSource(name) {
  for (const patron of [
    `MSNAI.prototype.${name} = function`,
    `MSNAI.prototype.${name} = async function`,
    `\n  async ${name}(`,
    `\n  ${name}(`,
  ]) {
    const i = src.indexOf(patron);
    if (i === -1) continue;
    const firma = src.indexOf(") {", i);
    if (firma === -1) continue;
    const braceIdx = src.indexOf("{", firma);
    return src.slice(i, matchBrace(braceIdx) + 1);
  }
  throw new Error(`no existe el metodo ${name}`);
}

/** Extrae un `MSNAI.prototype.x = function`. */
function extractFnSource(name) {
  let i = src.indexOf(`MSNAI.prototype.${name} = function`);
  const idxAsync = src.indexOf(`MSNAI.prototype.${name} = async function`);
  if (i === -1) i = idxAsync;
  if (i === -1) throw new Error(`no existe la funcion ${name}`);
  const braceIdx = src.indexOf("{", i);
  return src.slice(i, matchBrace(braceIdx) + 1);
}

/** Convierte el codigo extraido en una funcion ejecutable. */
function toFunction(code) {
  return new Function(
    code.replace(
      /^(MSNAI\.prototype\.[A-Za-z0-9_]+ = )?(async )?function/,
      (_m, _proto, asy) => `return ${asy || ""}function`,
    ),
  )();
}

/** Extrae un metodo de clase como funcion (this se fija al llamar). */
function extractMethod(name) {
  const code = extractMethodSource(name);
  // Un metodo de clase: "claveBloqueCodigo(pre, indice) { ... }".
  const firma = code.indexOf("(");
  const cuerpo = code.slice(firma);
  return new Function(`return function${cuerpo}`)();
}

// ===================================================================
console.log("\n=== E54.1: el reintento repinta en SU mensaje ===\n");
// ===================================================================
{
  // El `finally` de sendToAI NO puede borrar el mensaje en escritura si el
  // turno es una continuacion (el reintento la necesita).
  const enviar = src.slice(
    src.indexOf("  async sendToAI("),
    src.indexOf("  async sendToAI(") + 100000,
  );
  const bloque = enviar.slice(
    enviar.indexOf("delete this.mensajeEnEscritura[chatId]") - 400,
    enviar.indexOf("delete this.mensajeEnEscritura[chatId]") + 80,
  );
  check(
    "el borrado del mensaje en escritura esta CONDICIONADO",
    /if \(!turno \|\| !turno\.conservarBuffer\)/.test(bloque),
    "solo se borra si el turno NO es una continuacion",
  );
  check(
    "y la condicion mira que sea una continuacion",
    /conservarBuffer/.test(bloque),
  );

  // Comportamiento: getMensajeEnEscritura tiene que devolver el indice del
  // mensaje QUE SE ESTA ESCRIBIENDO, aunque no sea el ultimo del chat.
  const getIndice = extractMethod("getMensajeEnEscritura");
  const app = { mensajeEnEscritura: {} };
  const toBinding = getIndice.bind(app);

  const tengah = { type: "ai", content: "TEXTO DEL MEDIO" };
  const ultimo = { type: "ai", content: "TEXTO DEL ULTIMO" };
  const chat = { id: "c1", messages: [{ type: "user" }, tengah, ultimo] };
  app.mensajeEnEscritura.c1 = tengah;
  check(
    "con el mensaje en escritura, devuelve ESE (no el ultimo)",
    toBinding(chat) === 1,
    `indice=${toBinding(chat)} (esperado 1)`,
  );

  // Sin la pista (p. ej. si se perdiera), cae al ultimo mensaje de la IA.
  delete app.mensajeEnEscritura.c1;
  check(
    "sin pista, cae al ultimo mensaje de la IA",
    toBinding(chat) === 2,
    `indice=${toBinding(chat)} (esperado 2)`,
  );

  // Y si el mensaje que se continua sigue marcado como truncado, la
  // BUSQUEDA por mensaje incompleto ya no decide: la pista del turno
  // (mensajeEnEscritura) es la que manda. Sin ella, el fallback es el
  // ultimo mensaje de la IA.
  const chat2 = {
    id: "c2",
    messages: [
      { type: "user" },
      { type: "ai", content: "CORTADO", truncated: true },
      { type: "ai", content: "POSTERIOR" },
    ],
  };
  check(
    "sin la pista del turno, el fallback es el ultimo mensaje de la IA",
    toBinding(chat2) === 2,
    `indice=${toBinding(chat2)} (esperado 2)`,
  );

  // Un hueco reservado (sala) o un error no cuentan como "mensaje en
  // escritura": el texto del modelo va al anterior.
  const chat3 = {
    id: "c3",
    messages: [
      { type: "user" },
      { type: "ai", content: "RESPUESTA" },
      { type: "ai", content: "", isPendingSlot: true },
    ],
  };
  check(
    "un hueco reservado de la sala no es el mensaje en escritura",
    toBinding(chat3) === 1,
    `indice=${toBinding(chat3)} (esperado 1)`,
  );
}

// ===================================================================
console.log("\n=== E54.2: el boton Continuar desaparece al completar ===\n");
// ===================================================================
{
  const continuar = src.slice(
    src.indexOf("MSNAI.prototype.continuarEnChat"),
    src.indexOf("MSNAI.prototype.continuarEnChat") + 14000,
  );
  check(
    "la continuacion del chat individual REPINTA el mensaje al terminar",
    /this\.actualizarMensajeEnDOM\(chat, mensaje\)/.test(continuar),
  );
  check(
    "y lo hace DESPUES de limpiar los recursos del streaming",
    continuar.indexOf("cleanupStreamResources") <
      continuar.indexOf("actualizarMensajeEnDOM(chat, mensaje)"),
  );

  // La sala ya lo hacia: las dos rutas se comportan igual.
  const sala = src.slice(
    src.indexOf("MSNAI.prototype.continuarEnSala"),
    src.indexOf("MSNAI.prototype.continuarEnSala") + 14000,
  );
  check(
    "la sala tambien repinta el mensaje (las dos rutas iguales)",
    /this\.actualizarMensajeEnDOM\(chat, mensaje\)/.test(sala),
  );

  // El estado de "mensaje en escritura" lo suelta quien posee el ciclo de
  // vida de la continuacion (no sendToAI, que puede seguir con el reintento).
  const resp = src.slice(
    src.indexOf("MSNAI.prototype.continuarRespuesta"),
    src.indexOf("MSNAI.prototype.continuarRespuesta") + 9000,
  );
  check(
    "al terminar la continuacion se suelta el mensaje en escritura",
    /delete this\.mensajeEnEscritura\[chatId\]/.test(resp),
  );
}

// ===================================================================
console.log("\n=== E54.3: el render completo conserva el scroll ===\n");
// ===================================================================
{
  check(
    "hay un metodo que captura el scroll de los bloques de codigo",
    /capturarScrollBloques\(messagesArea\) \{/.test(src),
  );
  check(
    "y otro que lo restaura",
    /restaurarScrollBloques\(messagesArea, scrolls\) \{/.test(src),
  );
  const render = src.slice(
    src.indexOf("  renderMessages(chat) {"),
    src.indexOf("  renderMessages(chat) {") + 40000,
  );
  check(
    "el render captura el scroll ANTES de tirar el DOM",
    render.indexOf("capturarScrollBloques") <
      render.indexOf('messagesArea.innerHTML = ""'),
  );
  check(
    "y lo restaura DESPUES de reconstruir los mensajes",
    render.indexOf("restaurarScrollBloques") >
      render.indexOf("messagesArea.appendChild(messageElement)"),
  );
  check(
    "la clave del bloque es POR CONTENIDO (no por indice)",
    /claveBloqueCodigo\(pre, indice\) \{/.test(src),
  );
}

// ===================================================================
console.log("\n=== E54.4: la sala usa la misma clave que el chat ===\n");
// ===================================================================
{
  const sala = src.slice(
    src.indexOf("  pintarHuecoSalaAhora(chat, estado) {"),
    src.indexOf("  pintarHuecoSalaAhora(chat, estado) {") + 6000,
  );
  check(
    "la sala guarda el scroll con la clave de contenido",
    /scrollsBloques\.set\(this\.claveBloqueCodigo\(pre, indice\)/.test(sala),
  );
  check(
    "y lo recupera con la misma clave",
    /scrollsBloques\.get\(this\.claveBloqueCodigo\(pre, indice\)\)/.test(sala),
  );
  check(
    "la sala ya NO usa el indice plano (se desplazaba al anadir un bloque)",
    !/const guardado = scrollsBloques\[indice\]/.test(sala),
  );
}

// ===================================================================
console.log("\n=== E54.5: el reinicio de bloque a media linea se limpia ===\n");
// ===================================================================
{
  const limpiar = extractFnSource("limpiarReiniciosDeValla");
  const app = { limpiarReiniciosDeValla: toFunction(limpiar) };

  check(
    "hay un metodo que limpia el reinicio de una valla",
    /limpiarReiniciosDeValla = function/.test(src),
  );

  // El caso REAL de las pruebas de QA (billar-8.html): el modelo metio un
  // "```javascript" partiendo un "ctx.arcTo" por la mitad. El fichero
  // descargado no compilaba ("missing ) after argument list").
  const roto =
    "```html\n" +
    "<script>\n" +
    "  ctx.arcTo(x, y + height, x```javascript\n" +
    "  ctx.arcTo(x, y + height, x, y, r);\n" +
    "</script>\n" +
    "```";
  const limpio = app.limpiarReiniciosDeValla(roto);
  check(
    "la valla rota se quita",
    !limpio.includes("```javascript"),
    limpio.split("\n")[2],
  );
  check(
    "y las dos lineas se unen en UNA sola",
    limpio.includes("ctx.arcTo(x, y + height, x, y, r);"),
    limpio.split("\n")[2].trim(),
  );
  check(
    "la linea repetida no queda duplicada",
    (limpio.match(/ctx\.arcTo/g) || []).length === 1,
    `${(limpio.match(/ctx\.arcTo/g) || []).length} apariciones`,
  );
  check(
    "el bloque sigue bien cerrado",
    (limpio.match(/```/g) || []).length === 2,
  );

  // Lo que NO se debe tocar.
  const intactos = [
    ["una valla en su propia linea", "```html\n<p>x</p>\n```\n"],
    ["una valla al final de una linea FUERA de bloque", "texto ```js\nmas\n"],
    ["markdown con vallas dentro (4 backticks)", "````md\n```js\ncode\n```\n````\n"],
    ["un texto sin vallas", "hola\nque tal\n"],
  ];
  for (const [nombre, texto] of intactos) {
    check(
      `no se toca: ${nombre}`,
      app.limpiarReiniciosDeValla(texto) === texto,
    );
  }

  // Y una valla al final de una linea DENTRO de un bloque, sin repeticion
  // detras: es un cierre legitimo y no se toca.
  const cierre = "```html\n<p>x</p>```\n";
  check(
    "no se toca: un cierre legitimo dentro de un bloque",
    app.limpiarReiniciosDeValla(cierre) === cierre,
  );
}

// ===================================================================
console.log("\n=== E54.6: la sintaxis sigue siendo valida ===\n");
// ===================================================================
{
  check(
    "msn-ai.js sigue siendo JS valido",
    (() => {
      try {
        new Function(src);
        return true;
      } catch (e) {
        return false;
      }
    })(),
  );
}

console.log(`\n✅ E54: ${passed} correctas, ${failed} fallidas\n`);
if (failed > 0) process.exit(1);

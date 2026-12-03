/**
 * E57: el PARSER de sintaxis (tree-sitter) en un navegador de verdad.
 *
 * El detector de llaves dice "1 llave sin cerrar" pero no dice DONDE. Con
 * tree-sitter (el mismo motor que usa Zed) se sabe la linea y la columna
 * exactas del fallo.
 *
 * Lo que se comprueba aqui, en un Chrome real:
 *
 *  A. El runtime y las gramaticas se BAJAN del CDN y cargan sin errores en
 *     la consola (la QA reporto "mensajes de carga fallida de archivos .js
 *     o similares": era la lista de gramaticas pidiendo ficheros que no
 *     existen).
 *  B. Un codigo con una llave sin cerrar da el error en la linea EXACTA.
 *  C. Un codigo correcto no da ninguna alarma (cero falsos positivos).
 *  D. Una regex con llaves, un comentario con llaves y una cadena con
 *     llaves NO son errores.
 *  E. Un bloque de TypeScript etiquetado como "js" no se acusa (el modelo
 *     etiqueta mal a veces y no hay que avisar de un codigo que esta bien).
 *  F. La app marca la respuesta como incompleta con el aviso correcto.
 *
 * Si no hay red (el CDN no se puede bajar), la prueba se OMITE: el parser
 * es una mejora y la app tiene que funcionar igual sin el.
 *
 * Ejecutar con: node tests/e2e/verify_parser_sintaxis_e57.mjs
 * (el servidor de pruebas lo arranca el runner: tests/e2e/servidor.mjs)
 */
import {
  APP_URL,
  connect,
  findTarget,
  launchChrome,
  sleep,
  waitFor,
  waitForAppReady,
} from "./helper_cdp.mjs";

let fallos = 0;
const fallosDetalle = [];
function check(nombre, cond, detalle = "") {
  if (cond) console.log(`  ✅ ${nombre}${detalle ? ` — ${detalle}` : ""}`);
  else {
    fallos++;
    fallosDetalle.push(nombre);
    console.log(`  ❌ ${nombre}${detalle ? ` — ${detalle}` : ""}`);
  }
}

console.log("=== E57: el parser de sintaxis (tree-sitter) ===\n");

const chrome = launchChrome();
if (!chrome) {
  console.log(
    "⚠️  No se encuentra Chrome/Chromium: prueba E2E omitida.\n" +
      "    Define CHROME_PATH con la ruta al ejecutable para ejecutarla.",
  );
  process.exit(0);
}
const cdp = await connect(await findTarget());
await cdp.send("Page.enable");
await cdp.send("Runtime.enable");
await cdp.send("Page.navigate", { url: APP_URL });
await waitFor(
  cdp,
  `!!(window.msnai && window.msnai.availableModels)`,
  40000,
  "carga",
);
await waitForAppReady(cdp).catch(() => {});

// ===================================================================
console.log("\n--- E57.1: los metodos del parser estan en la app ---\n");

const metodos = await cdp.evaluate(`(() => {
  const app = window.msnai;
  return {
    runtime: typeof app.cargarRuntimeParser === "function",
    lenguaje: typeof app.cargarParserLenguaje === "function",
    analizar: typeof app.analizarSintaxis === "function",
    buscar: typeof app.buscarErrorSintaxis === "function",
    revisar: typeof app.revisarCodigoConParser === "function",
    aplicar: typeof app.aplicarAnalisisSintaxis === "function",
    lista: (app.constructor && app.constructor.LENGUAJES_PARSER) || [],
  };
})()`);

check("el runtime se puede cargar", metodos.runtime);
check("se puede cargar una gramatica", metodos.lenguaje);
check("se puede analizar un bloque", metodos.analizar);
check("se busca el error en el arbol", metodos.buscar);
check("se revisan los bloques de una respuesta", metodos.revisar);
check("el veredicto se aplica al mensaje", metodos.aplicar);
check(
  "la lista de gramaticas no esta vacia",
  Array.isArray(metodos.lista) && metodos.lista.length > 0,
  `${(metodos.lista || []).length} gramaticas`,
);

// ===================================================================
console.log("\n--- E57.2: el runtime y la gramatica se descargan ---\n");

const carga = await cdp.evaluate(`(async () => {
  const app = window.msnai;
  const errores = [];
  const origError = console.error;
  console.error = (...a) => { errores.push(String(a[0])); origError(...a); };
  const mod = await app.cargarRuntimeParser();
  const parser = mod ? await app.cargarParserLenguaje("javascript") : null;
  console.error = origError;
  return { mod: !!mod, parser: !!parser, errores };
})()`);

if (!carga.mod || !carga.parser) {
  console.log(
    "\n⚠️  No se pudo descargar el runtime o la gramática (¿sin red?): " +
      "el resto de la prueba se omite.\n" +
      "    La app funciona igual sin el parser (el detector de llaves sigue " +
      "actuando).",
  );
  console.log(
    `\nRESULTADO: ${fallos === 0 ? "TODO EN VERDE" : fallos + " fallos"}` +
      (fallosDetalle.length ? `\nFALLOS: ${fallosDetalle.join(" | ")}` : ""),
  );
  process.exit(fallos === 0 ? 0 : 1);
}

check(
  "el runtime de tree-sitter carga",
  carga.mod,
);
check("la gramatica de javascript carga", carga.parser);
check(
  "sin errores en la consola al cargar",
  carga.errores.length === 0,
  carga.errores.join(" | "),
);

// ===================================================================
console.log("\n--- E57.3: el error se encuentra en la linea EXACTA ---\n");

const casos = await cdp.evaluate(`(async () => {
  const app = window.msnai;
  const B = String.fromCharCode(96);
  const F = B + B + B;

  const roto = "function a() {\\n  if (x) {\\n    return 1;\\n  }";
  const bueno = "function a() {\\n  if (x) {\\n    return 1;\\n  }\\n}";
  const regex = "const re = /\\\\{notClosed/;\\nconst x = 1;";
  const cadena = 'const s = "}{";\\nconst y = 2;';
  const comentario = "// }\\n/* { */\\nconst z = 3;";
  const typescript = "const a: number = 1;\\ninterface X { y: string }\\nfunction f(x: X): number { return x.y.length; }";

  const r1 = await app.analizarSintaxis(roto, "javascript");
  const r2 = await app.analizarSintaxis(bueno, "javascript");
  const r3 = await app.analizarSintaxis(regex, "javascript");
  const r4 = await app.analizarSintaxis(cadena, "javascript");
  const r5 = await app.analizarSintaxis(comentario, "javascript");
  const r6 = await app.analizarSintaxis(typescript, "javascript");
  const r7 = await app.analizarSintaxis("def f():\\n    return 1", "python");
  const pythonEtiquetadoJs = "def sumar(a, b):\\n    total = a + b\\n    for i in range(10):\\n        total += i * 2\\n    return total\\n\\nclass Cos:\\n    def __init__(self):\\n        self.valor = 0";
  const r8 = await app.analizarSintaxis(pythonEtiquetadoJs, "javascript");
  const r9 = await app.analizarSintaxis("const a = ;", "javascript");
  const r10 = await app.analizarSintaxis("function a() {\\n  return 1;\\n}\\n}", "javascript");

  return {
    roto: r1, bueno: r2, regex: r3, cadena: r4, comentario: r5,
    typescript: r6, python: r7, pythonComoJs: r8,
    expresion: r9, llaveDeMas: r10,
  };
})()`);

check(
  "el codigo roto da error",
  !!casos.roto,
  casos.roto ? `linea ${casos.roto.fila}, columna ${casos.roto.columna}` : "",
);
check(
  "y la linea es la correcta (la 4: donde deberia ir la llave que falta)",
  casos.roto && casos.roto.fila === 4,
  casos.roto ? `linea ${casos.roto.fila}` : "",
);
check(
  "dice que FALTA el simbolo",
  casos.roto && casos.roto.falta === true,
  casos.roto ? `falta=${casos.roto.falta} tipo=${casos.roto.tipo}` : "",
);
check(
  "un codigo correcto no da ninguna alarma",
  casos.bueno === null,
  casos.bueno ? `falso positivo: ${JSON.stringify(casos.bueno)}` : "",
);
check(
  "una regex con llaves NO es un error",
  casos.regex === null,
  casos.regex ? `falso positivo: ${JSON.stringify(casos.regex)}` : "",
);
check(
  "una cadena con llaves NO es un error",
  casos.cadena === null,
  casos.cadena ? `falso positivo: ${JSON.stringify(casos.cadena)}` : "",
);
check(
  "un comentario con llaves NO es un error",
  casos.comentario === null,
  casos.comentario ? `falso positivo: ${JSON.stringify(casos.comentario)}` : "",
);
check(
  "TypeScript etiquetado como js NO se acusa (gramatica de reserva)",
  casos.typescript === null,
  casos.typescript
    ? `falso positivo: ${JSON.stringify(casos.typescript)}`
    : "",
);
check(
  "python tambien se analiza (su propia gramatica)",
  casos.python === null,
  casos.python ? `falso positivo: ${JSON.stringify(casos.python)}` : "",
);
check(
  "python etiquetado como js NO se acusa (desajuste de lenguaje)",
  casos.pythonComoJs === null,
  casos.pythonComoJs
    ? `falso positivo: ${JSON.stringify(casos.pythonComoJs)}`
    : "",
);

// E58: el set de tree-sitter-wasms (json, toml, lua, c...). El JSON es
// el segundo lenguaje que mas escribe un modelo (y el detector de llaves
// no sirve para el: el JSON no tiene llaves).
const json = await cdp.evaluate(`(async () => {
  const app = window.msnai;
  const parser = await app.cargarParserLenguaje("json");
  const roto = parser
    ? app.buscarErrorSintaxis(parser, '{\\n  "a": 1,\\n  "b": [1, 2')
    : null;
  const bueno = parser
    ? app.buscarErrorSintaxis(parser, '{\\n  "a": 1,\\n  "b": [1, 2]\\n}')
    : "sin parser";
  const toml = await app.cargarParserLenguaje("toml");
  return { parser: !!parser, roto, bueno, toml: !!toml };
})()`);

check("la gramatica de JSON carga", json.parser === true);
check(
  "un JSON cortado avisa del simbolo que falta",
  !!json.roto && json.roto.falta === true,
  json.roto ? `linea ${json.roto.fila} tipo ${json.roto.tipo}` : "sin error",
);
check("un JSON correcto no da error", json.bueno === null);
check("y tambien la de TOML", json.toml === true);
check(
  "un error LOCALIZADO si se acusa (una expresion que falta)",
  !!casos.expresion,
  casos.expresion ? `linea ${casos.expresion.fila}` : "no se acusa",
);
check(
  "una llave de mas tambien se acusa",
  !!casos.llaveDeMas,
  casos.llaveDeMas ? `linea ${casos.llaveDeMas.fila}` : "no se acusa",
);

// ===================================================================
console.log("\n--- E57.4: la app marca la respuesta y avisa ---\n");

const aviso = await cdp.evaluate(`(async () => {
  const app = window.msnai;
  const B = String.fromCharCode(96);
  const F = B + B + B;

  const id = "e57-parser-" + Date.now();
  const modelo = app.availableModels[0] ? app.availableModels[0].name : "test";
  const chat = {
    id, type: "chat", isExpertRoom: false, title: "E57 parser",
    titleManuallySet: true, date: new Date().toISOString(),
    model: modelo, attachments: [],
    messages: [{
      type: "ai", model: modelo, timestamp: new Date().toISOString(),
      content: "Aqui tienes el fichero:\\n\\n" + F + "js\\n" +
        "function a() {\\n  if (x) {\\n    return 1;\\n  }" + "\\n" + F,
    }],
  };
  app.chats.unshift(chat);
  app.selectChat(id);

  const mensaje = chat.messages[0];
  const v = await app.aplicarAnalisisSintaxis(chat, mensaje);

  // Y el caso contrario: un codigo que las llaves darian por roto pero que
  // el parser da por bueno (una regex con una llave escapada).
  const id2 = "e57-parser-ok-" + Date.now();
  const chat2 = {
    id: id2, type: "chat", isExpertRoom: false, title: "E57 parser ok",
    titleManuallySet: true, date: new Date().toISOString(),
    model: modelo, attachments: [],
    messages: [{
      type: "ai", model: modelo, timestamp: new Date().toISOString(),
      content: F + "js\\nconst re = /\\\\{notClosed/;\\n" + F,
      truncated: true, truncatedReason: "codigo-incompleto",
      truncatedNotice: "El codigo entregado esta incompleto",
    }],
  };
  app.chats.unshift(chat2);
  const mensaje2 = chat2.messages[0];
  await app.aplicarAnalisisSintaxis(chat2, mensaje2);

  return {
    veredicto: v,
    truncado: !!mensaje.truncated,
    motivo: mensaje.truncatedReason || "",
    aviso: mensaje.truncatedNotice || "",
    hayBoton: !!document.querySelector(".message-truncated-btn"),
    falsoPositivo: {
      truncado: !!mensaje2.truncated,
      motivo: mensaje2.truncatedReason || "",
    },
  };
})()`);

check(
  "el parser encuentra el error en el mensaje",
  !!aviso.veredicto && !!aviso.veredicto.error,
  aviso.veredicto && aviso.veredicto.error
    ? `linea ${aviso.veredicto.error.fila}`
    : "",
);
check(
  "la respuesta se marca como incompleta",
  aviso.truncado === true && aviso.motivo === "codigo-incompleto",
  `truncated=${aviso.truncado} motivo=${aviso.motivo}`,
);
check(
  "el aviso dice la linea exacta",
  /línea 4/.test(aviso.aviso) || /linea 4/.test(aviso.aviso),
  aviso.aviso,
);
check(
  "el aviso esta en el idioma del usuario (no sale la clave)",
  !aviso.aviso.includes("{token}") && !aviso.aviso.includes("code_syntax"),
  aviso.aviso,
);
check(
  "aparece el boton de Continuar",
  aviso.hayBoton === true,
);
check(
  "un falso positivo del detector de llaves se retira",
  aviso.falsoPositivo.truncado === false,
  `truncated=${aviso.falsoPositivo.truncado} motivo=${aviso.falsoPositivo.motivo}`,
);

// ===================================================================
console.log("\n--- E57.5: la consola queda limpia ---\n");

const consola = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const Grammar = app.constructor.LENGUAJES_PARSER;
  return {
    gramaticas: Grammar,
    // El nombre del fichero que se pide al CDN tiene que existir en el
    // paquete (si no, el navegador avisa con un 404).
    nombres: Grammar.map((g) => "tree-sitter-" + g + ".wasm"),
  };
})()`);

check(
  "los nombres de fichero no llevan guion bajo (el paquete usa guiones)",
  !consola.nombres.some((n) => n.includes("c_sharp")),
  consola.nombres.join(", "),
);

// ===================================================================
console.log(
  `\nRESULTADO: ${fallos === 0 ? "TODO EN VERDE" : fallos + " fallos"}` +
    (fallosDetalle.length ? `\nFALLOS: ${fallosDetalle.join(" | ")}` : ""),
);
process.exit(fallos === 0 ? 0 : 1);

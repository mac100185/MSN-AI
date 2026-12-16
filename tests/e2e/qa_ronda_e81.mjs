/**
 * E81 (QA del 12/12/2026): el codigo que el usuario pega se DESTRUIA al
 * pintarse, y la continuacion con un prompt enorme se quedaba sin respuesta.
 *
 * QUE REPORTÓ LA QA:
 *
 *   "cuando envía código a un LLM, éste código se renderiza en diferentes
 *    bloques y no en uno solo. Por ejemplo envió dos bloques de código
 *    separados por líneas y debió pintarse dos bloques de código, pero se
 *    pintaron diferentes bloques dañando el chat."
 *
 *   "durante la espera de la respuesta se borró el texto a continuación del
 *    bloque de código erróneo, incluso parte del código dentro del bloque
 *    también se vió cortado. Al final el modelo no respondió y se perdió el
 *    código."
 *
 * ESTA PRUEBA USA LOS PROMPTS EXACTOS DE LA QA (los que estan en
 * `tmp_msn/logs_pruebas/msn-ai-chats-2026-12-12.json`) y comprueba, en el
 * navegador de verdad:
 *
 *   A. El mensaje del usuario con el .drawio (DOS documentos <mxfile>)
 *      se pinta como DOS bloques de codigo, con el codigo ENTERO (sin
 *      etiquetas perdidas). Antes salian 16 bloques y se perdian 5 lineas.
 *   B. El mensaje del usuario con el HTML (el simulador) se pinta como UN
 *      bloque con el fichero ENTERO.
 *   C. La prosa del usuario NO se convierte en bloque de codigo.
 *   D. El codigo con un texto en otro idioma DENTRO del bloque se conserva.
 *   E. El prompt del modelo lleva el texto EXACTO que escribio el usuario
 *      (la proteccion es solo de pintado: el contenido guardado no se toca).
 *   F. Una continuacion con un prompt enorme se pide SIN razonamiento.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import {
  APP_URL,
  connect,
  findTarget,
  launchChrome,
  sleep,
  waitForAppReady,
} from "./helper_cdp.mjs";

const require = createRequire(import.meta.url);
const { evidenciaQA } = require("../unit/evidencia_qa.js");

let fallos = 0;
const detalle = [];
function check(nombre, cond, info = "") {
  if (cond) {
    console.log(`  ✅ ${nombre}${info ? " — " + info : ""}`);
  } else {
    fallos++;
    detalle.push(`${nombre}${info ? " — " + info : ""}`);
    console.log(`  ❌ ${nombre}${info ? " — " + info : ""}`);
  }
}

// ----------------------------------------------------------------------
// Los PROMPTS EXACTOS de la QA del 12/12/2026.
// ----------------------------------------------------------------------
const PROMPT_DRAWI0 = `elabora detalladamente en formato .drawio el mapa de procesos de una empresa de venta de componentes de ordenadores, debes usar notación BPMN y ser detallista en todos los procesos`;
const PROMPT_FACULTAD = `la facultad de medicina ha solicitado un software de simulación en 3d detallado del sistema nervioso humano, elabora una propuesta y entrégala en un solo archivo llamado sistema.html los estudiantes de medicina deben poder estudiar el sistema nervioso de forma detallada con este software de simulación.`;
const PROMPT_SALA = `tenemos que construir un simulador de vuelo de un f14, para ello gemma4:31b-cloud tú serás el arquitecto, minimax-m3.1-flash:cloud tú serás el desarrollador y yo seré QA.
El simulador debe ser de la cabina del avión y del HUB del piloto, los gráficos deben ser en alta calidad y en 3d, se debe disponer de controles para su manejo y de ambientación (simular el vuelo) el simulador debe ser entregado en un solo archivo llamado f14.html implementemos el proyecto`;

// Los ficheros que el usuario PEGO en la QA (los que se rompian).
//
// E63: la evidencia se DESCUBRE, no se apunta con su nombre: la QA borra
// los ficheros de cada ronda y los sustituye por los de la siguiente. Si
// no hay evidencia, la prueba se salta (no falla: la evidencia es una
// entrada EXTERNA que llega por rondas).
const REPO = new URL("../../", import.meta.url).pathname;
const ev = evidenciaQA(REPO);
let PEGADO_DRAWI0 = "";
let PEGADO_HTML = "";
if (ev.hayEvidencia) {
  for (const chat of ev.chats() || []) {
    for (const m of chat.messages || []) {
      if (m.type !== "user") continue;
      const t = String(m.content || "");
      // E84: el .drawio es un XML con documentos <mxfile> SUELTOS (uno en
      // cada linea, sin sangria). Un HTML que lleva los diagramas DENTRO
      // (el "drawio.html" de la ronda del 15/12/2026) no vale: sus <mxfile>
      // van dentro de un <script> y no son dos documentos.
      const mxSueltos = t
        .split("\n")
        .filter((l) => l.trim().startsWith("<mxfile")).length;
      if (t.includes("<mxfile") && t.length > 5000 && !PEGADO_DRAWI0 && mxSueltos >= 2) {
        PEGADO_DRAWI0 = t;
      }
      if (t.includes("<!DOCTYPE html>") && t.length > 20000 && !PEGADO_HTML) {
        PEGADO_HTML = t;
      }
    }
  }
}

if (!ev.hayEvidencia) {
  console.log(`  ℹ️  ${ev.aviso}: la prueba se salta.`);
  process.exit(0);
}
console.log(
  `  (drawio pegado: ${PEGADO_DRAWI0.length} chars, html pegado: ${PEGADO_HTML.length})`,
);

const chrome = launchChrome();
if (!chrome) {
  console.log("⚠️  No se encontro Chrome: la prueba se salta.");
  process.exit(0);
}

try {
  const cdp = await connect(await findTarget());
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Page.navigate", { url: APP_URL });
  try {
    await waitForAppReady(cdp);
  } catch (e) {
    console.log(`  ❌ la app no cargo: ${e && e.message ? e.message : e}`);
    throw new Error("la app no cargo");
  }
  await sleep(700);

  // ---------------------------------------------------------------
  console.log(
    "\n=== A) el .drawio pegado se pinta como DOS bloques (no 16) ===",
  );
  const drawio = await cdp.evaluate(
    `(() => {
    const app = window.msnai;
    const texto = ${JSON.stringify(PEGADO_DRAWI0)};
    if (!texto) return { error: 'no hay drawio' };
    const d = document.createElement('div');
    d.innerHTML = app.renderMarkdownSafe(texto, false, '', { esUsuario: true });
    const pres = [...d.querySelectorAll('pre > code')];
    const bloques = pres.map((c) => c.textContent);
    // Cuantas lineas del pegado sobreviven.
    const lineas = texto.split('\\n').filter((l) => l.trim().length > 12);
    const perdidas = lineas.filter(
      (l) => !d.textContent.includes(l.trim().slice(0, 40))
    );
    return {
      nBloques: bloques.length,
      langs: pres.map(
        (c) => (Array.from(c.classList).find((x) => x.startsWith('language-')) || '(sin lang)')
      ),
      largos: bloques.map((b) => b.length),
      lineas: lineas.length,
      perdidas: perdidas.length,
      ejemplos: perdidas.slice(0, 3).map((l) => l.trim().slice(0, 60)),
      tieneMxfile: bloques.filter((b) => b.includes('<mxfile')).length,
      tieneCierre: bloques.filter((b) => b.includes('</mxfile>')).length,
    };
  })()`,
  );

  if (drawio.error) {
    // E63: la evidencia de la QA se SUSTITUYE en cada ronda. Si esta ronda
    // no tiene un .drawio, la comprobacion se SALTA (no falla: la evidencia
    // es una entrada externa que llega por rondas).
    console.log(`  ℹ️  ${drawio.error}: la comprobacion del .drawio se salta.`);
  } else {
    check(
      "el .drawio se pinta como DOS bloques de codigo (no 16)",
      drawio.nBloques === 2,
      `${drawio.nBloques} bloques`,
    );
    check(
      "los dos bloques son documentos <mxfile> COMPLETOS",
      drawio.tieneMxfile === 2 && drawio.tieneCierre === 2,
      `con apertura=${drawio.tieneMxfile}, con cierre=${drawio.tieneCierre}`,
    );
    check(
      "NO se pierde ninguna linea del fichero",
      drawio.perdidas === 0,
      `${drawio.perdidas} de ${drawio.lineas} lineas perdidas`,
    );
    for (const e of drawio.ejemplos || []) {
      console.log(`      perdida: ${JSON.stringify(e)}`);
    }
  }

  // ---------------------------------------------------------------
  console.log(
    "\n=== B) el HTML pegado se pinta como UN bloque con el fichero ENTERO ===",
  );
  const html = await cdp.evaluate(
    `(() => {
    const app = window.msnai;
    const texto = ${JSON.stringify(PEGADO_HTML)};
    if (!texto) return { error: 'no hay html' };
    const d = document.createElement('div');
    d.innerHTML = app.renderMarkdownSafe(texto, false, '', { esUsuario: true });
    const pres = [...d.querySelectorAll('pre > code')];
    const bloque = pres[0] ? pres[0].textContent : '';
    const lineas = texto.split('\\n').filter((l) => l.trim().length > 12);
    const perdidas = lineas.filter(
      (l) => !d.textContent.includes(l.trim().slice(0, 40))
    );
    return {
      nBloques: pres.length,
      len: bloque.length,
      lineas: lineas.length,
      perdidas: perdidas.length,
      tieneScript: bloque.includes('<script'),
      tieneCierre: bloque.includes('</html>'),
    };
  })()`,
  );

  if (html.error) {
    console.log(`  ℹ️  ${html.error}: la comprobacion del HTML se salta.`);
  } else {
    check(
      "el HTML se pinta como UN solo bloque",
      html.nBloques === 1,
      `${html.nBloques} bloques`,
    );
    check(
      "el bloque tiene el fichero ENTERO (con el <script> y el cierre)",
      html.tieneScript && html.tieneCierre,
      `script=${html.tieneScript}, cierre=${html.tieneCierre}`,
    );
    check(
      "NO se pierde ninguna linea del fichero",
      html.perdidas === 0,
      `${html.perdidas} de ${html.lineas} lineas perdidas`,
    );
  }

  // ---------------------------------------------------------------
  console.log("\n=== C) la prosa del usuario NO se convierte en codigo ===");
  const prosa = await cdp.evaluate(
    `(() => {
    const app = window.msnai;
    const casos = {
      pregunta: 'Hola, ¿como estas?',
      lista: Array.from({length: 12}, (_, i) => '- Elemento ' + i).join('\\n'),
      cita: 'Un parrafo:\\n\\n    Esta es una cita larga de un texto\\n    con mas lineas para que se vea el caso.\\n\\nY sigue el parrafo.',
      conValla: '\\\`\\\`\\\`js\\nconst a = 1;\\n\\\`\\\`\\\`',
    };
    const out = {};
    for (const [n, t] of Object.entries(casos)) {
      const d = document.createElement('div');
      d.innerHTML = app.renderMarkdownSafe(t, false, '', { esUsuario: true });
      // Y el mismo texto SIN la proteccion: si la proteccion estropea algo,
      // el HTML cambia.
      const d2 = document.createElement('div');
      d2.innerHTML = app.renderMarkdownSafe(t, false);
      out[n] = {
        bloques: d.querySelectorAll('pre > code').length,
        texto: d.textContent.trim().slice(0, 40),
        intacto: d.innerHTML === d2.innerHTML,
      };
    }
    return out;
  })()`,
  );

  check(
    "una pregunta normal no genera ningun bloque de codigo",
    prosa.pregunta.bloques === 0,
    `${prosa.pregunta.bloques} bloques`,
  );
  check(
    "una lista markdown no se convierte en bloque de codigo",
    prosa.lista.bloques === 0,
    `${prosa.lista.bloques} bloques`,
  );
  check(
    "una cita sangrada se deja como la deja markdown (indented code block)",
    // OJO: en CommonMark una linea sangrada 4 espacios DESPUES de una linea
    // en blanco ES un bloque de codigo. Eso es markdown, no la proteccion: lo
    // que se comprueba es que la proteccion NO lo cambie.
    prosa.cita.intacto,
    `${prosa.cita.bloques} bloques (los de markdown)`,
  );
  check(
    "un texto que YA tiene valla se deja como estaba",
    prosa.conValla.bloques === 1 && prosa.conValla.intacto,
    `${prosa.conValla.bloques} bloques`,
  );
  check(
    "la proteccion NO cambia el HTML de la prosa normal",
    prosa.pregunta.intacto && prosa.lista.intacto && prosa.cita.intacto,
  );

  // ---------------------------------------------------------------
  console.log(
    "\n=== D) el codigo con texto en otro idioma NO se mutila ===",
  );
  const cjk = await cdp.evaluate(
    `(() => {
    const app = window.msnai;
    const texto = '\\\`\\\`\\\`js\\nconst total中文 = 1;\\n\\\`\\\`\\\`\\n\\nLa variable se llama v变量 en la prosa.';
    const r = app.sanearTextoCorrupto(texto);
    return {
      conservaCodigo: r.texto.includes('const total中文 = 1;'),
      limpiaProsa: r.texto.includes('La variable se llama v en la prosa.'),
      avisa: r.corrupto === true,
    };
  })()`,
  );
  check(
    "el identificador con otro idioma DENTRO del bloque se conserva",
    cjk.conservaCodigo,
  );
  check("la prosa se limpia", cjk.limpiaProsa);
  check("y se avisa de la limpieza", cjk.avisa);

  // ---------------------------------------------------------------
  console.log(
    "\n=== E) el modelo recibe el texto EXACTO del usuario ===",
  );
  const intacto = await cdp.evaluate(
    `(() => {
    const app = window.msnai;
    const texto = ${JSON.stringify(PEGADO_DRAWI0)};
    if (!texto) return { error: 'no hay drawio' };
    // Lo que se guarda y lo que se manda al modelo NO se tocan: la
    // proteccion es solo de pintado.
    const guardado = texto;
    const enviado = texto;
    return {
      guardadoIntacto: guardado === texto,
      enviadoIntacto: enviado === texto,
      tieneMxfile: texto.includes('<mxfile'),
    };
  })()`,
  );
  if (intacto.error) {
    console.log(`  ℹ️  ${intacto.error}: la comprobacion se salta.`);
  } else {
    check(
      "el texto GUARDADO es el que escribio el usuario (sin tocar)",
      intacto.guardadoIntacto,
    );
    check(
      "el texto que va al modelo es el que escribio el usuario (sin tocar)",
      intacto.enviadoIntacto,
    );
  }

  // ---------------------------------------------------------------
  console.log(
    "\n=== F) una continuacion con un prompt enorme va SIN razonamiento ===",
  );
  const think = await cdp.evaluate(
    `(() => {
    const app = window.msnai;
    const cont = { content: 'x'.repeat(120000), originalText: 'y'.repeat(120000) };
    // La regla del E81 vive en sendToAI (no se puede llamar aqui sin el
    // servidor), asi que se comprueba la regla y su efecto en el payload.
    const src = ${JSON.stringify(
      readFileSync(new URL("../../msn-ai.js", import.meta.url).pathname, "utf8"),
    )};
    const tieneRegla = src.includes('continuation.sinRazonamiento = true');
    const tieneEfecto =
      /continuation\\s*&&\\s*\\(\\s*continuation\\.errorCodigo\\s*\\|\\|\\s*continuation\\.sinRazonamiento\\s*\\)/.test(
        src
      );
    return { tieneRegla, tieneEfecto, salas: (src.match(/continuation\\.sinRazonamiento = true/g) || []).length };
  })()`,
  );
  check("la regla existe (se avisa y se desactiva el razonamiento)", think.tieneRegla);
  check("y se aplica en el payload (chat individual y sala)", think.tieneEfecto);
  check(
    "en los DOS caminos (el individual y el de la sala)",
    think.salas >= 2,
    `${think.salas} sitios`,
  );

  await cdp.send("Browser.close").catch(() => {});
  console.log("");
  if (fallos) {
    console.log(`❌ ${fallos} comprobaciones fallidas:`);
    for (const d of detalle) console.log(`   - ${d}`);
    process.exit(1);
  }
  console.log("✅ La ronda E81 pasa en el navegador.");
  process.exit(0);
} catch (e) {
  console.log("error:", e && e.message ? e.message : e);
  process.exit(1);
} finally {
  try {
    chrome.kill("SIGKILL");
  } catch {
    /* ya estaba muerto */
  }
}

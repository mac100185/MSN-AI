/**
 * DESCUBRE la evidencia que el equipo de QA deja en tmp_msn/logs_pruebas/.
 *
 * POR QUE EXISTE (E63):
 *
 *   tmp_msn/ es una carpeta TEMPORAL: no se versiona (esta en el
 *   .gitignore) y los ficheros de cada ronda de pruebas se BORRAN y se
 *   sustituyen por los de la ronda siguiente. Una prueba que apunte a un
 *   fichero concreto ("mario-2.html", "msn-ai-chats-2026-12-02.json")
 *   deja de comprobar nada en cuanto la QA cambia sus ficheros, y si el
 *   nombre cambia, la prueba falla sin motivo (o, peor, se salta en
 *   silencio y nadie se entera de que ya no comprueba nada).
 *
 *   Lo que hay que hacer es DESCUBRIR lo que hay en cada ronda:
 *
 *     - el export de chats mas reciente (msn-ai-chats-*.json);
 *     - el HAR mas reciente (*.har);
 *     - la consola mas reciente (*.log);
 *     - los ficheros de codigo que descargo el usuario (*.html, *.js...);
 *     - las exportaciones de texto de los chats (chat-*.txt).
 *
 *   Y si no hay nada (la carpeta no existe, o la QA aun no ha enviado sus
 *   registros), la comprobacion se SALTA con un aviso: no falla. La
 *   evidencia de la QA es una ENTRADA EXTERNA que llega por rondas; una
 *   prueba no puede exigir que este siempre a mano.
 *
 * USO:
 *
 *   const { evidenciaQA } = require("./evidencia_qa.js");
 *   const ev = evidenciaQA(REPO);
 *   if (!ev.hayEvidencia) {
 *     console.log(`  ℹ️  ${ev.aviso}`);
 *   } else {
 *     // ... ev.exportChats, ev.har, ev.descargados ...
 *   }
 *
 * Las E2E (ESM) lo usan con createRequire:
 *
 *   import { createRequire } from "node:module";
 *   const require = createRequire(import.meta.url);
 *   const { evidenciaQA } = require("../unit/evidencia_qa.js");
 */
const fs = require("fs");
const path = require("path");

/** Extensiones de los ficheros de codigo que descarga el usuario. */
const EXT_CODIGO = [
  ".html",
  ".htm",
  ".js",
  ".mjs",
  ".cjs",
  ".css",
  ".py",
  ".ts",
  ".tsx",
  ".jsx",
  ".java",
  ".c",
  ".h",
  ".cpp",
  ".hpp",
  ".go",
  ".rs",
  ".php",
  ".rb",
  ".sh",
  ".ps1",
  ".sql",
  ".swift",
  ".kt",
  ".dart",
  ".vue",
  ".svelte",
  ".yaml",
  ".yml",
  ".toml",
  ".xml",
];

/** Lo que NO es codigo descargado (aunque tenga extension de codigo). */
function esRuido(nombre) {
  return (
    /^msn-ai-chats-/i.test(nombre) || // el export de chats
    /\.har$/i.test(nombre) || // el HAR
    /\.log$/i.test(nombre) || // la consola
    /\.txt$/i.test(nombre) || // las exportaciones de texto
    /^package(-lock)?\.json$/i.test(nombre) ||
    /^tsconfig/i.test(nombre)
  );
}

/** Lista el contenido de una carpeta (sin fallar si no existe). */
function listar(carpeta) {
  try {
    return fs.readdirSync(carpeta);
  } catch {
    return [];
  }
}

/** El fichero mas reciente (por fecha de modificacion; si no, por nombre). */
function masReciente(carpeta, ficheros) {
  if (!ficheros.length) return null;
  let mejor = ficheros[0];
  let mejorT = -1;
  for (const f of ficheros) {
    let t = 0;
    try {
      t = fs.statSync(path.join(carpeta, f)).mtimeMs;
    } catch {
      t = 0;
    }
    if (t > mejorT) {
      mejorT = t;
      mejor = f;
    }
  }
  return path.join(carpeta, mejor);
}

/**
 * Descubre la evidencia de la ronda de QA que hay ahora mismo.
 *
 * @param {string} repo - La raiz del repositorio
 * @returns {object} La evidencia encontrada
 */
function evidenciaQA(repo) {
  const carpeta = path.join(repo, "tmp_msn", "logs_pruebas");
  const existe = fs.existsSync(carpeta);
  const nombres = existe ? listar(carpeta) : [];

  // --- El export de chats (el que la QA descarga de la app) ---------------
  const exportsChats = nombres.filter((f) => /^msn-ai-chats-.*\.json$/i.test(f));
  const exportChats = masReciente(carpeta, exportsChats);

  // --- El HAR (las peticiones que hizo el navegador) ---------------------
  const hars = nombres.filter((f) => /\.har$/i.test(f));
  const har = masReciente(carpeta, hars);

  // --- La consola --------------------------------------------------------
  const logs = nombres.filter((f) => /\.log$/i.test(f));
  const consola = masReciente(carpeta, logs);

  // --- Las exportaciones de texto de los chats ---------------------------
  const textos = nombres.filter((f) => /^chat-.*\.txt$/i.test(f));
  const textoChat = masReciente(carpeta, textos);

  // --- Los ficheros de codigo que descargo el usuario --------------------
  const descargados = nombres.filter(
    (f) => EXT_CODIGO.includes(path.extname(f).toLowerCase()) && !esRuido(f),
  );

  const hayEvidencia =
    existe && (exportsChats.length > 0 || hars.length > 0 || descargados.length > 0);

  let aviso = `no hay evidencia de la QA en ${carpeta}: se omite la comprobacion`;
  if (!existe) {
    aviso =
      `la carpeta ${carpeta} no existe (la QA aun no ha enviado sus registros): ` +
      `se omite la comprobacion`;
  } else if (!hayEvidencia) {
    aviso = `la carpeta ${carpeta} esta vacia: se omite la comprobacion`;
  }

  return {
    carpeta,
    existe,
    hayEvidencia,
    aviso,
    exportChats,
    exportsChats,
    har,
    hars,
    consola,
    textoChat,
    descargados,
    /** Los chats del export (null si no hay export). */
    chats() {
      if (!exportChats) return null;
      try {
        const datos = JSON.parse(fs.readFileSync(exportChats, "utf8"));
        return Array.isArray(datos) ? datos : datos.chats || [];
      } catch {
        return null;
      }
    },
    /** Un resumen para el aviso de la prueba. */
    resumen() {
      const partes = [];
      if (exportsChats.length) partes.push(`${exportsChats.length} export(s)`);
      if (hars.length) partes.push(`${hars.length} HAR`);
      if (descargados.length) partes.push(`${descargados.length} fichero(s) de codigo`);
      return partes.length ? partes.join(", ") : "sin evidencia";
    },
  };
}

module.exports = { evidenciaQA, esRuido, EXT_CODIGO };

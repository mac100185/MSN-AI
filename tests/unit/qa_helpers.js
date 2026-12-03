/**
 * Utilidades comunes de la bateria QA.
 *
 * Los tests QA no arrancan un navegador: extraen los metodos REALES de
 * msn-ai.js y los montan sobre un doble (stub) minimo, para poder
 * comprobar que un boton hace lo que tiene que hacer sin depender de
 * Chrome ni de Ollama.
 *
 * Por que extraer en vez de reimplementar: si la prueba reimplementa la
 * logica, prueba su propia copia y no la app. Si la extrae, la prueba
 * falla cuando la app cambia, que es justo lo que se quiere.
 */
const fs = require("fs");
const path = require("path");

const REPO = path.join(__dirname, "..", "..");
const SRC = fs.readFileSync(path.join(REPO, "msn-ai.js"), "utf8");
const HTML = fs.readFileSync(path.join(REPO, "msn-ai.html"), "utf8");

// ---------------------------------------------------------------
// El informeor de resultados (mismo formato que el resto de la suite)
// ---------------------------------------------------------------
function crearInformador(titulo) {
  const estado = { passed: 0, failed: 0, fallos: [] };
  const check = (name, cond, detail = "") => {
    if (cond) {
      estado.passed++;
      console.log(`  ✅ ${name}${detail ? ` — ${detail}` : ""}`);
    } else {
      estado.failed++;
      estado.fallos.push(name);
      console.log(`  ❌ ${name}${detail ? ` — ${detail}` : ""}`);
    }
    return !!cond;
  };
  const seccion = (t) => console.log(`\n=== ${t} ===\n`);
  const resumen = () => {
    console.log(
      `\nRESULTADO: ${estado.passed} pruebas correctas, ${estado.failed} fallidas`,
    );
    if (estado.failed) {
      console.log(`FALLOS: ${estado.fallos.join(" | ")}`);
    }
    return estado;
  };
  return { check, seccion, resumen, estado, titulo };
}

// ---------------------------------------------------------------
// Extraccion de metodos del codigo real
// ---------------------------------------------------------------

/**
 * Devuelve el indice de la llave que cierra la que esta en openIdx.
 *
 * OJO: tiene que entender las CADENAS y los COMENTARIOS, porque el codigo
 * de la app tiene llaves dentro de cadenas (una expresion regular como
 * "/\\\\{notClosed/", un selector de CSS...). Sin esto, un metodo con esas
 * llaves NUNCA se cierra y no se puede extraer.
 */
function matchBrace(src, openIdx) {
  let depth = 0;
  let modo = null; // null | linea | bloque | regex | regex-clase | cadena
  let escapado = false;
  let ultimoSignificativo = "";
  for (let i = openIdx; i < src.length; i++) {
    const ch = src[i];
    const siguiente = i + 1 < src.length ? src[i + 1] : "";
    if (modo === "linea") {
      if (ch === "\n") modo = null;
      continue;
    }
    if (modo === "bloque") {
      if (ch === "*" && siguiente === "/") {
        modo = null;
        i++;
      }
      continue;
    }
    if (modo === "regex") {
      if (escapado) escapado = false;
      else if (ch === "\\") escapado = true;
      else if (ch === "[") modo = "regex-clase";
      else if (ch === "/") modo = null;
      continue;
    }
    if (modo === "regex-clase") {
      if (ch === "]") modo = "regex";
      continue;
    }
    if (modo) {
      // una cadena
      if (escapado) escapado = false;
      else if (ch === "\\") escapado = true;
      else if (ch === modo) modo = null;
      continue;
    }
    if (ch === "/" && siguiente === "/") {
      modo = "linea";
      i++;
      continue;
    }
    if (ch === "/" && siguiente === "*") {
      modo = "bloque";
      i++;
      continue;
    }
    // Una REGEX puede llevar comillas dentro de su clase de caracteres
    // ("/[&<>\"']/g"): si no se reconoce como regex, la comilla abre una
    // cadena que no se cierra nunca y el metodo se desborda.
    if (ch === "/" && esInicioDeRegex(ultimoSignificativo)) {
      modo = "regex";
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      modo = ch;
      continue;
    }
    if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) return i;
    }
    if (!/\s/.test(ch)) ultimoSignificativo = ch;
  }
  throw new Error("no se encontro la llave de cierre");
}

/**
 * Una "/" empieza una REGEX (y no es una division) cuando lo que viene
 * antes es un operador o un corchete de apertura.
 */
function esInicioDeRegex(anterior) {
  if (!anterior) return true;
  return "(,=:[!&|?{};+-*%<>~^".includes(anterior);
}

/**
 * Extrae un metodo de la clase MSNAI (o una funcion suelta) del codigo
 * real. Devuelve { params, cuerpo, esAsync } o null si no existe.
 */
function extraerMetodo(nombre, fuente = SRC) {
  const patrones = [
    `MSNAI.prototype.${nombre} = function`,
    `MSNAI.prototype.${nombre} = async function`,
    `\n  async ${nombre}(`,
    `\n  ${nombre}(`,
    `\nfunction ${nombre}(`,
  ];
  for (const patron of patrones) {
    const i = fuente.indexOf(patron);
    if (i === -1) continue;
    const firma = fuente.indexOf(") {", i);
    if (firma === -1) continue;
    const llave = fuente.indexOf("{", firma);
    if (llave === -1) continue;
    let cuerpo;
    try {
      cuerpo = fuente.slice(llave, matchBrace(fuente, llave) + 1);
    } catch {
      continue;
    }
    // Hay metodos "envueltos" al final del fichero (un parche que llama al
    // original). El original es el metodo de la clase: si lo que se ha
    // extraido llama a "original<Nombre>", se busca el de la clase.
    // OJO: el nombre va con mayuscula ("originalCreateNewChat"), asi que
    // la busqueda no distingue mayusculas.
    if (new RegExp(`original${nombre}`, "i").test(cuerpo)) {
      const patronClase = [`\n  async ${nombre}(`, `\n  ${nombre}(`];
      for (const pc of patronClase) {
        const j = fuente.indexOf(pc);
        if (j === -1) continue;
        const f = fuente.indexOf(") {", j);
        if (f === -1) continue;
        const ll = fuente.indexOf("{", f);
        let c;
        try {
          c = fuente.slice(ll, matchBrace(fuente, ll) + 1);
        } catch {
          continue;
        }
        return {
          params: fuente.slice(fuente.indexOf("(", j) + 1, f).trim(),
          cuerpo: c,
          esAsync: /async\s/.test(fuente.slice(j, f)),
          inicio: j,
        };
      }
      // No se ha encontrado el original: el parche no sirve para probar.
      continue;
    }
    const params = fuente
      .slice(fuente.indexOf("(", i) + 1, firma)
      .trim();
    const esAsync = /async\s/.test(fuente.slice(i, firma));
    return { params, cuerpo, esAsync, inicio: i };
  }
  return null;
}

/**
 * Monta un metodo real sobre un objeto (la app). Si el metodo no existe
 * devuelve null, para que la prueba pueda avisar de que se ha renombrado.
 */
function montar(app, nombre, fuente = SRC) {
  const m = extraerMetodo(nombre, fuente);
  if (!m) return null;
  const Fn = m.esAsync
    ? Object.getPrototypeOf(async function () {}).constructor
    : Function;
  app[nombre] = new Fn(m.params, m.cuerpo).bind(app);
  return app[nombre];
}

/** Monta varios metodos de una vez. */
function montarTodos(app, nombres, fuente = SRC) {
  const montados = [];
  for (const n of nombres) {
    if (montar(app, n, fuente)) montados.push(n);
  }
  return montados;
}

/**
 * Monta los metodos indicados Y los que estos necesitan (la cadena de
 * dependencias: lo que el metodo llama con "this.algo(...)").
 *
 * POR QUE EXISTE (E62): al montar un metodo a mano se montan solo sus
 * dependencias DIRECTAS, pero un metodo puede necesitar a otro que este en
 * el fichero (por ejemplo, protectCodeBlocks llama a asignarNombresFichero,
 * que a su vez llama a otras cuatro). Si falta una, el metodo falla con
 * "no es una funcion" DENTRO de un try/catch: el error se traga y el metodo
 * devuelve null, y la prueba falla sin decir por que.
 *
 * Con esta funcion se monta todo lo que hace falta y la prueba dice que
 * metodos se han montado.
 *
 * @param {object} app - La app
 * @param {string[]} nombres - Metodos que se quieren montar
 * @param {string} [fuente] - El codigo fuente
 * @returns {string[]} Los metodos que se han montado (incluidas las deps)
 */
function montarConDependencias(app, nombres, fuente = SRC) {
  const cola = Array.isArray(nombres) ? [...nombres] : [nombres];
  const vistos = new Set();
  const montados = [];
  while (cola.length) {
    const n = cola.shift();
    if (vistos.has(n)) continue;
    vistos.add(n);
    if (montar(app, n, fuente)) montados.push(n);
    // Se mira el cuerpo del metodo (ya montado o no): sus llamadas a
    // "this.algo(...)" son dependencias que tambien hay que montar.
    const m = extraerMetodo(n, fuente);
    if (!m) continue;
    for (const d of m.cuerpo.matchAll(/\bthis\.([A-Za-z0-9_$]+)\s*\(/g)) {
      const dep = d[1];
      if (vistos.has(dep)) continue;
      // Si la app YA tiene ese metodo, es un DOBLE (un stub del banco de
      // pruebas): no se monta el real, que necesitaria mas estado del que
      // el doble resuelve (por ejemplo, el traductor "t" de verdad busca
      // this.availableLanguages y el doble no la tiene).
      if (typeof app[dep] === "function") continue;
      cola.push(dep);
    }
  }
  return montados;
}

// ---------------------------------------------------------------
// El doble de DOM
// ---------------------------------------------------------------

/**
 * Un elemento de doble: registra lo que se le hace (addEventListener,
 * value, style, classList...) para poder comprobarlo.
 */
class ElementoDoble {
  constructor(id = "", tag = "div") {
    this.id = id;
    this.tagName = (tag || "div").toUpperCase();
    this.style = {};
    this.dataset = {};
    this.children = [];
    this.parentNode = null;
    this._listeners = {};
    this._value = "";
    this._textContent = "";
    this._innerHTML = "";
    this.checked = false;
    this.disabled = false;
    this.hidden = false;
    this.className = "";
    this.title = "";
    this.classList = {
      add: (...c) => {
        this.className = [...new Set([...this.className.split(" "), ...c])]
          .filter(Boolean)
          .join(" ");
      },
      remove: (...c) => {
        this.className = this.className
          .split(" ")
          .filter((x) => x && !c.includes(x))
          .join(" ");
      },
      contains: (c) => this.className.split(" ").includes(c),
      toggle: (c) => {
        if (this.classList.contains(c)) this.classList.remove(c);
        else this.classList.add(c);
      },
    };
  }
  get value() {
    return this._value;
  }
  set value(v) {
    this._value = v;
  }
  get textContent() {
    return this._textContent;
  }
  set textContent(v) {
    this._textContent = String(v ?? "");
  }
  get innerHTML() {
    return this._innerHTML;
  }
  set innerHTML(v) {
    this._innerHTML = String(v ?? "");
  }
  addEventListener(evento, handler) {
    if (!this._listeners[evento]) this._listeners[evento] = [];
    this._listeners[evento].push(handler);
  }
  removeEventListener(evento, handler) {
    if (!this._listeners[evento]) return;
    this._listeners[evento] = this._listeners[evento].filter((h) => h !== handler);
  }
  /** Dispara los manejadores de un evento (los llama en orden). */
  async disparar(evento, ...args) {
    const hs = this._listeners[evento] || [];
    for (const h of hs) await h(...args);
    return hs.length;
  }
  /** Nº de manejadores registrados (0 = boton muerto). */
  numHandlers() {
    return Object.values(this._listeners).reduce((n, l) => n + l.length, 0);
  }
  appendChild(hijo) {
    this.children.push(hijo);
    hijo.parentNode = this;
    return hijo;
  }
  removeChild(hijo) {
    this.children = this.children.filter((c) => c !== hijo);
    return hijo;
  }
  remove() {
    if (this.parentNode) this.parentNode.removeChild(this);
  }
  /**
   * Los dobles no tienen arbol: para los selectores de clase o id se
   * devuelve un elemento de ejemplo (para que el codigo pueda engancharle
   * manejadores sin petar). Para los selectores de etiqueta se devuelve
   * null, que es lo que pasaria de verdad si no existiera.
   */
  querySelector(sel) {
    if (typeof sel === "string" && /^[.#]/.test(sel)) {
      const n = new ElementoDoble("", "div");
      n.className = sel.replace(/^[.#]/, "");
      return n;
    }
    return null;
  }
  querySelectorAll() {
    return [];
  }
  closest() {
    return null;
  }
  focus() {}
  blur() {}
  click() {
    return this.disparar("click");
  }
  getBoundingClientRect() {
    return { top: 0, left: 0, width: 0, height: 0, bottom: 0, right: 0 };
  }
  scrollIntoView() {}
}

/**
 * Un DOM minimo con los ids REALES del HTML: todo lo que la app busca
 * con getElementById existe, y lo que no existe devuelve null (igual que
 * en el navegador).
 */
function crearDom(opciones = {}) {
  const { soloIds = null, html = HTML } = opciones;
  const ids = new Set(
    soloIds ||
      [...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]),
  );
  const elementos = new Map();
  const document = {
    getElementById(id) {
      if (!ids.has(id)) return null;
      if (!elementos.has(id)) {
        const tag = (html.match(
          new RegExp(`<(\\w+)[^>]*\\bid="${id}"`),
        ) || [])[1];
        elementos.set(id, new ElementoDoble(id, tag || "div"));
      }
      return elementos.get(id);
    },
    createElement(tag) {
      return new ElementoDoble("", tag);
    },
    createTextNode(texto) {
      const n = new ElementoDoble("", "#text");
      n.textContent = texto;
      return n;
    },
    querySelector() {
      return null;
    },
    querySelectorAll() {
      return [];
    },
    addEventListener() {},
    removeEventListener() {},
    body: new ElementoDoble("body", "body"),
    documentElement: new ElementoDoble("html", "html"),
    readyState: "complete",
  };
  return { document, elementos, ElementoDoble };
}

/**
 * Monta una app con el DOM minimo, los stubs de siempre y los metodos
 * reales que le pidan.
 */
function crearApp({ metodos = [], stubs = {}, dom = null } = {}) {
  const d = dom || crearDom();
  global.document = d.document;
  global.window = {
    // La app mira donde se esta sirviendo (para decidir si el servidor de
    // Ollama es local o externo).
    location: {
      hostname: "127.0.0.1",
      protocol: "http:",
      href: "http://127.0.0.1:8000/msn-ai.html",
      origin: "http://127.0.0.1:8000",
    },
    addEventListener: () => {},
    removeEventListener: () => {},
    setTimeout: (fn) => fn(),
    clearTimeout: () => {},
    setInterval: () => 0,
    clearInterval: () => {},
    ...(global.window || {}),
  };
  global.window.location = {
    hostname: "127.0.0.1",
    protocol: "http:",
    href: "http://127.0.0.1:8000/msn-ai.html",
    origin: "http://127.0.0.1:8000",
  };
  global.localStorage = global.localStorage || crearLocalStorage();
  global.navigator = global.navigator || { language: "es-ES" };
  global.fetch = global.fetch || (async () => ({ ok: true, json: async () => ({}) }));
  // La app usa confirm() nativo para preguntar antes de borrar. En Node no
  // existe: se pone uno que responde "si" (las pruebas que necesitan el
  // "no" lo cambian).
  global.confirm = global.confirm || (() => true);
  global.alert = global.alert || (() => {});
  // La clase OllamaRateLimiter vive fuera del ambito de los metodos
  // extraidos. Lo que usan de ella es estatico: getRemoteHost (que decide
  // si un modelo es de nube por el sufijo ":cloud").
  global.OllamaRateLimiter = global.OllamaRateLimiter || {
    getRemoteHost(model) {
      if (typeof model !== "string") return null;
      if (/:cloud$|-cloud$/.test(model)) return "https://ollama.com";
      return null;
    },
  };
  // FileReader no existe en Node. Se pone uno que lee el texto del
  // "fichero" (un objeto con .text()) y avisa por el mismo camino que el
  // navegador (reader.onload).
  global.FileReader =
    global.FileReader ||
    class {
      readAsText(fichero) {
        const fin = () => {
          if (typeof this.onload === "function") {
            this.onload({ target: { result: this._texto } });
          }
        };
        Promise.resolve(fichero.text()).then((t) => {
          this._texto = t;
          fin();
        });
      }
    };

  const app = {
    settings: {},
    chats: [],
    currentChatId: null,
    t: (k) => k,
    showNotification: () => {},
    saveChats: () => {},
    saveSettings: () => {},
    updateSettingsUI: () => {},
    // Ayudantes de presentacion: no son lo que se prueba, pero los metodos
    // reales los llaman. Sin ellos, la prueba se para en un "no es una
    // funcion" que no dice nada del comportamiento que se quiere probar.
    playSound: () => {},
    renderMessages: () => {},
    renderChatList: () => {},
    updateUI: () => {},
    updateChatList: () => {},
    updateButtons: () => {},
    updateModelStatus: () => {},
    updateModelHeadersVisual: () => {},
    updateReasoningEffortUI: () => {},
    scrollToBottom: () => {},
    addSystemMessage: () => {},
    initAttachmentsDB: async () => {},
    getAllAttachments: async () => [],
    getAttachmentBlob: async () => null,
    ...stubs,
  };
  montarTodos(app, metodos);
  return app;
}

/** Un localStorage de mentira que se puede inspeccionar. */
function crearLocalStorage() {
  const datos = new Map();
  return {
    getItem: (k) => (datos.has(k) ? datos.get(k) : null),
    setItem: (k, v) => datos.set(k, String(v)),
    removeItem: (k) => datos.delete(k),
    clear: () => datos.clear(),
    _datos: datos,
  };
}

/**
 * Un traductor que usa el ESPAÑOL REAL de lang/es.json (con los marcadores
 * de interpolacion). Con esto, las pruebas pueden comprobar el texto que
 * ve el usuario, no solo la clave.
 */
function crearTraductor(idioma = "es") {
  const datos = JSON.parse(
    fs.readFileSync(path.join(REPO, "lang", `${idioma}.json`), "utf8"),
  );
  const resolver = (clave) => {
    const partes = clave.split(".");
    let actual = datos;
    for (const p of partes) {
      if (!actual || typeof actual !== "object") return clave;
      actual = actual[p];
    }
    return typeof actual === "string" ? actual : clave;
  };
  return function t(clave, vars) {
    let texto = resolver(clave);
    if (vars && typeof vars === "object") {
      for (const [k, v] of Object.entries(vars)) {
        texto = texto.split(`{${k}}`).join(String(v));
      }
    }
    return texto;
  };
}

module.exports = {
  REPO,
  SRC,
  HTML,
  crearInformador,
  extraerMetodo,
  matchBrace,
  montar,
  montarTodos,
  montarConDependencias,
  crearDom,
  crearApp,
  crearLocalStorage,
  crearTraductor,
  ElementoDoble,
};

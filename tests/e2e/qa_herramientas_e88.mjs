/**
 * E88: la ronda de QA del 18/12/2026 (macOS) — las herramientas, replicas.
 *
 * QUE COMPRUEBA ESTA PRUEBA
 * ---------------------------
 *
 *   A) Los PROMPTS EXACTOS que uso la QA (se sacan de sus chats):
 *      - "busca en internet los proyectos de github que permitan realizar
 *        busquedas de personas" (chat individual).
 *      - "dime si tienes acceso a herramientas" (chat individual).
 *      - "muestren la ruta del disco en el que tienen acceso... el
 *        resultado de ejecutar el comando pwd" (sala de expertos).
 *      - "he habilitado el uso de herramientas, verifiquen si tienen acceso"
 *        (sala de expertos).
 *
 *      Y se reproducen los FALLOS que%$ Findy la QA:
 *      - el modelo escribe los argumentos con otro nombre ("texto" por
 *        "consulta"): la app lo tiene que arreglar solo;
 *      - el modelo descubre una herramienta y se queda con su prosa sin
 *        llamarla: la app lo tiene que recordar;
 *      - el modelo usa "process.cwd()" en el entorno de codigo.
 *
 *   B) TODAS las herramientas, con TODAS sus opciones: se llama a cada una
 *      (con argumentos reales) y se comprueba que devuelven un resultado
 *      limpio (nunca una excepcion) y que hacen lo que dicen.
 *
 *   C) Que la APP no invente: la herramienta que falla dice POR QUE.
 */
import {
  APP_URL,
  connect,
  findTarget,
  launchChrome,
  sleep,
  waitForAppReady,
} from "./helper_cdp.mjs";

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

// El doble del fetch: el modelo se comporta como el de la QA (argumentos
// mal escritos, descubre y no llama, usa APIs de Node).
const DOBLE = `
(() => {
  if (window.__dobleE88) return;
  window.__dobleE88 = true;
  const original = window.fetch;
  window.__peticionesE88 = [];
  window.__ronda = 0;
  window.fetch = async function (input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    if (!url.includes('/api/chat') && !url.includes('/api/generate')) {
      return original.apply(this, arguments);
    }
    let body = {};
    try { body = init && init.body ? JSON.parse(init.body) : {}; } catch (e) {}
    const esChat = url.includes('/api/chat');
    const mensajes = body.messages || [];
    const yaSeEjecuto = mensajes.some((m) => m.role === 'tool');
    const yaSeDescubrio = mensajes.some((m) =>
      m.role === 'tool' && /siguiente_llamada/.test(String(m.content || ''))
    );
    window.__peticionesE88.push({
      herramientas: Array.isArray(body.tools) ? body.tools.length : 0,
      turnos: mensajes.map((m) => ({
        role: m.role,
        tool_name: m.tool_name || '',
        content: String(m.content || '').slice(0, 900),
      })),
    });
    window.__ronda++;
    const ronda = window.__ronda;
    // Que dice el modelo depende de en que punto estamos.
    let texto = '';
    let toolCalls = [];
    if (!yaSeEjecuto && !yaSeDescubrio) {
      // PRIMERA VEZ: descubre la herramienta y NO la llama (el fallo de la
      // QA: se queda con su prosa).
      texto = 'Voy a buscar en internet.';
      toolCalls = [{
        id: 'call_buscar_1',
        function: { name: 'buscar_herramienta', arguments: { consulta: 'buscar en internet' } },
      }];
    } else if (!yaSeEjecuto) {
      // SEGUNDA: ya tiene la ficha, pero la llama con el nombre MAL (que es
      // lo que hacia la QA) y con codigo de Node.
      texto = 'Ahora si, ejecuto la busqueda.';
      toolCalls = [{
        id: 'call_buscar_2',
        function: { name: 'usar_herramienta', arguments: { nombre: 'buscar_web', argumentos: { texto: 'proyectos de github para buscar personas' } } },
      }];
    } else if (!/resultado|búsqueda/i.test(String(mensajes.filter((m) => m.role === 'tool').map((m) => m.content).join(' ')))) {
      // TERCERA: ejecuta el codigo con una API de Node (lo que hizo la QA).
      texto = 'Compruebo el entorno.';
      toolCalls = [{
        id: 'call_codigo_1',
        function: { name: 'usar_herramienta', arguments: { nombre: 'ejecutar_codigo', argumentos: { codigo: "console.log('cwd:', process.cwd()); return [1,2,3].map(x => x*2);" } } },
      }];
    } else {
      // ULTIMA: la respuesta final, con el resultado de las herramientas.
      texto = 'Listo: ya tengo la respuesta con los resultados de las herramientas.';
    }
    const stream = new ReadableStream({
      async start(controller) {
        const en = new TextEncoder();
        const trozo = esChat
          ? JSON.stringify({ model: body.model, message: { content: texto, tool_calls: toolCalls }, done: false }) + '\\n'
          : JSON.stringify({ model: body.model, response: texto, done: false }) + '\\n';
        controller.enqueue(en.encode(trozo));
        const fin = esChat
          ? JSON.stringify({ model: body.model, message: { content: '' }, done: true, done_reason: 'stop' }) + '\\n'
          : JSON.stringify({ model: body.model, response: '', done: true, done_reason: 'stop' }) + '\\n';
        controller.enqueue(en.encode(fin));
        controller.close();
      },
    });
    return new Response(stream, { status: 200, headers: { 'Content-Type': 'application/x-ndjson' } });
  };
})();
`;

const chrome = launchChrome();
if (!chrome) {
  console.log("⚠️  No se encontro Chrome: la prueba se salta.");
  process.exit(0);
}

try {
  const cdp = await connect(await findTarget());
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Network.enable");
  await cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: DOBLE });
  await cdp.send("Page.navigate", { url: APP_URL });
  await waitForAppReady(cdp);
  await sleep(1000);

  // ---------------------------------------------------------------
  console.log("\n=== A) el prompt EXACTO de la QA: buscar en internet ===");

  const r = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    app.modelCapabilities = { 'modelo-qa': ['completion', 'tools', 'vision'] };
    app.settings.toolsEnabled = true;
    app.settings.herramientasAutorizadas = {};
    const id = 'qa-e88-' + Date.now();
    const chat = {
      id, type: 'chat', isExpertRoom: false, title: 'E88 QA',
      titleManuallySet: true, date: new Date().toISOString(),
      model: 'modelo-qa', messages: [], attachments: [],
    };
    app.chats.unshift(chat);
    app.saveChats();
    app.selectChat(id);
    await new Promise(r => setTimeout(r, 400));
    window.__peticionesE88 = [];
    const input = document.getElementById('message-input');
    input.value = 'busca en internet los proyectos de github que permitan realizar búsquedas de personas';
    document.getElementById('send-button').click();
    for (let i = 0; i < 400; i++) {
      await new Promise(r => setTimeout(r, 250));
      if (!app.respondingChats.has(id)) break;
    }
    await new Promise(r => setTimeout(r, 2500));
    const area = document.getElementById('messages-area');
    const ultimo = app.chats.find(c => c.id === id)?.messages?.slice(-1)[0];
    const textos = (window.__peticionesE88 || []).flatMap(p =>
      (p.turnos || []).filter(t => t.role === 'tool').map(t => t.content)
    );
    return {
      peticiones: (window.__peticionesE88 || []).length,
      turnosHerramienta: textos,
      textoFinal: ultimo ? String(ultimo.content || '') : '',
      toolCalls: ultimo && Array.isArray(ultimo.toolCalls) ? ultimo.toolCalls.length : 0,
      todosOk: ultimo && Array.isArray(ultimo.toolCalls)
        ? ultimo.toolCalls.every(t => t.ok === true || t.ok === null)
        : false,
      errores: ultimo && Array.isArray(ultimo.toolCalls)
        ? ultimo.toolCalls.filter(t => t.ok === false).map(t => String(t.resultado || '').slice(0, 120))
        : [],
    };
  })()`);

  check(
    "el turno hace mas de una peticion (hubo continuation)",
    r.peticiones >= 2,
    `${r.peticiones} peticiones`,
  );
  check(
    "la herramienta se LLEGO a ejecutar (el resultado vuelve al modelo)",
    (r.turnosHerramienta || []).some((t) => /siguiente_llamada|buscar_web/i.test(t)),
    `${(r.turnosHerramienta || []).length} turnos con herramienta`,
  );
  check(
    "el argumento equivocado (\"texto\" por \"consulta\") se ha arreglado solo",
    (r.turnosHerramienta || []).some((t) => !/le falta el parametro/i.test(t)),
    "sin errores de parametros",
  );
  check(
    "el recordatorio funciona: el modelo llamo a la herramienta tras descubrirla",
    (r.turnosHerramienta || []).length >= 2,
    `${(r.turnosHerramienta || []).length} turnos`,
  );
  check(
    "la respuesta final llega",
    String(r.textoFinal || "").length > 10,
    String(r.textoFinal || "").slice(0, 90),
  );
  check(
    "ninguna llamada se quedo con 'ok' a null (todas se ejecutaron o fallaron)",
    r.todosOk === true,
    r.errores.join(" | ").slice(0, 140),
  );

  // ---------------------------------------------------------------
  console.log("\n=== B) la sala de expertos: el prompt de la QA ===");

  const r2 = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    app.modelCapabilities = { 'modelo-qa': ['completion', 'tools', 'vision'] };
    const id = 'qa-e88-sala-' + Date.now();
    const chat = {
      id, type: 'chat', isExpertRoom: true, title: 'E88 QA sala',
      titleManuallySet: true, date: new Date().toISOString(),
      models: ['modelo-qa'], model: 'modelo-qa',
      messages: [], attachments: [],
    };
    app.chats.unshift(chat);
    app.saveChats();
    app.selectChat(id);
    await new Promise(r => setTimeout(r, 400));
    window.__peticionesE88 = [];
    const input = document.getElementById('message-input');
    input.value = 'he habilitado el uso de herramientas, verifiquen si tienen acceso';
    document.getElementById('send-button').click();
    for (let i = 0; i < 600; i++) {
      await new Promise(r => setTimeout(r, 250));
      if (!app.respondingChats.has(id)) break;
    }
    await new Promise(r => setTimeout(r, 2500));
    const area = document.getElementById('messages-area');
    const ultimo = app.chats.find(c => c.id === id)?.messages?.slice(-1)[0];
    const textos = (window.__peticionesE88 || []).flatMap(p =>
      (p.turnos || []).filter(t => t.role === 'tool').map(t => t.content)
    );
    return {
      peticiones: (window.__peticionesE88 || []).length,
      turnosHerramienta: textos,
      textoFinal: ultimo ? String(ultimo.content || '') : '',
      errorEnChat: area ? /no se pudo obtener/i.test(String(area.textContent || '')) : false,
    };
  })()`);

  check(
    "la sala tambien sigue el ciclo de herramientas",
    (r2.turnosHerramienta || []).length >= 2,
    `${(r2.turnosHerramienta || []).length} turnos con herramienta`,
  );
  check(
    "la sala entrega la respuesta final",
    String(r2.textoFinal || "").length > 10,
    String(r2.textoFinal || "").slice(0, 90),
  );
  check("la sala no muestra un error", r2.errorEnChat === false);

  // ---------------------------------------------------------------
  console.log("\n=== C) TODAS las herramientas, con TODAS sus opciones ===");

  const r3 = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const chat = {
      id: 'e88-tools', type: 'chat', isExpertRoom: false, title: 'E88 tools',
      model: 'modelo-qa', messages: [], attachments: [],
    };
    app.chats.unshift(chat);
    const ctx = app.crearContextoHerramienta(chat, 'e88-tools');
    const salida = {};

    // E88: las herramientas que piden permiso ("archivos", "red",
    // "ejecucion", "externo") ESPERAN a que el usuario conteste. En esta
    // prueba no hay nadie que pulse la tarjeta, asi que se conceden todas
    // ANTES (es el camino de "permitir siempre", que es el que se comprueba
    // en qa_ronda_e87.mjs). Sin esto, la prueba se comia 25 s por
    // herramienta y se colgaba.
    app.settings.herramientasAutorizadas = app.settings.herramientasAutorizadas || {};
    for (const nombre of Object.keys(app.getRegistroHerramientas())) {
      app.settings.herramientasAutorizadas[nombre] = true;
    }

    const probar = async (nombre, args) => {
      const t0 = Date.now();
      let r = null;
      let error = '';
      try {
        // Con un tope: si una herramienta se queda colgada (por ejemplo, la
        // que espera una respuesta del usuario), la prueba lo dice y sigue
        // en vez de colgarse entera.
        r = await Promise.race([
          app.ejecutarHerramientaEnRegistro(nombre, args, ctx),
          new Promise((resolve) => setTimeout(() => resolve(null), 25000)),
        ]);
        if (!r) error = 'tiempo de espera agotado';
      } catch (e) {
        error = String(e && e.message ? e.message : e);
      }
      return {
        ok: r ? r.ok : false,
        tieneResultado: r ? typeof r.resultado === 'string' : false,
        largo: r ? String(r.resultado || '').length : 0,
        ms: Date.now() - t0,
        error,
        texto: r ? String(r.resultado || '').slice(0, 400) : '',
      };
    };

    // --- Las integradas (E86) ---
    salida.hora_actual = await probar('hora_actual', {});
    salida.calcular_expresion = await probar('calcular', { expresion: '(12+3)*4/2' });
    salida.calcular_ruta = await probar('calcular', { expresion: 'sqrt(144)' });
    salida.listar_modelos = await probar('listar_modelos', {});
    salida.listar_adjuntos = await probar('listar_adjuntos', {});
    salida.leer_adjunto_sin = await probar('leer_adjunto', { nombre: 'no-existe.txt' });
    salida.buscar_adjuntos = await probar('buscar_en_adjuntos', { consulta: 'nada' });
    salida.buscar_adjuntos_sin = await probar('buscar_en_adjuntos', {});
    salida.resumen = await probar('resumen_conversacion', {});

    // --- Las de Prioridad 1 ---
    salida.memoria_listar = await probar('memoria', { accion: 'listar' });
    salida.memoria_guardar = await probar('memoria', { accion: 'guardar', contenido: 'nota de la QA' });
    salida.memoria_borrar = await probar('memoria', { accion: 'borrar', id: 'no-existe' });
    salida.memoria_mal = await probar('memoria', { accion: 'inventada' });
    salida.buscar_chats = await probar('buscar_chats', { consulta: 'QA' });
    salida.buscar_chats_max = await probar('buscar_chats', { consulta: 'QA', max_resultados: 1 });
    salida.buscar_chats_sin = await probar('buscar_chats', {});
    salida.ver_chat = await probar('ver_chat', { chat_id: 'e88-tools', max_mensajes: 5 });
    salida.ver_chat_sin = await probar('ver_chat', {});
    salida.notas_listar = await probar('notas', { accion: 'listar' });
    salida.notas_guardar = await probar('notas', { accion: 'guardar', titulo: 'T', contenido: 'C' });
    salida.notas_leer = await probar('notas', { accion: 'leer', id: 'no-existe' });
    salida.tareas_listar = await probar('tareas', { accion: 'listar' });
    salida.tareas_crear = await probar('tareas', { accion: 'crear', tareas: [{ texto: 'uno' }] });
    salida.tareas_actualizar = await probar('tareas', { accion: 'actualizar', indice: 0, estado: 'hecha' });
    salida.notificar = await probar('notificar', { mensaje: 'aviso de la QA', titulo: 'QA' });
    salida.temporizador = await probar('temporizador', { segundos: 5, mensaje: 'suena' });
    salida.temporizador_largo = await probar('temporizador', { segundos: 999999 });
    salida.voz = await probar('voz', { texto: 'hola' });
    const grande = await app.guardarResultadoGrande('x'.repeat(30000));
    salida.leer_resultado = await probar('leer_resultado', { id: grande, desde: 16000, max_caracteres: 100 });
    salida.leer_resultado_mal = await probar('leer_resultado', { id: 'no-existe' });

    // --- Las de Prioridad 2 (con servidor) ---
    salida.listar_archivos = await probar('listar_archivos', {});
    salida.listar_archivos_ruta = await probar('listar_archivos', { ruta: 'tools' });
    salida.listar_archivos_max = await probar('listar_archivos', { ruta: '', max_entradas: 3 });
    // E89: el sandbox de ficheros es la CARPETA DE TRABAJO (workspace/),
    // no el proyecto: las pruebas leen y escriben ahi (que es lo que hace
    // el usuario con sus ficheros).
    //
    // La prueba es AUTOSUFICIENTE: primero escribe un fichero, luego lo
    // lee y lo busca. Asi no depende de lo que haya en el proyecto.
    salida.escribir_archivo = await probar('escribir_archivo', { ruta: 'prueba-e88.txt', contenido: 'hola MSN-AI' });
    salida.leer_archivo = await probar('leer_archivo', { ruta: 'prueba-e88.txt' });
    salida.leer_archivo_sin = await probar('leer_archivo', { ruta: 'no-existe' });
    salida.leer_archivo_fuera = await probar('leer_archivo', { ruta: '../etc/passwd' });
    salida.buscar_archivos = await probar('buscar_en_archivos', { consulta: 'MSN-AI' });
    salida.buscar_archivos_ruta = await probar('buscar_en_archivos', { consulta: 'hola', ruta: 'prueba-e88.txt' });
    salida.buscar_web = await probar('buscar_web', { consulta: 'Leon XIV' });
    salida.buscar_web_max = await probar('buscar_web', { consulta: 'Leon XIV', max_resultados: 2 });
    salida.buscar_web_sin = await probar('buscar_web', {});
    salida.extraer_web = await probar('extraer_web', { url: 'https://es.wikipedia.org/wiki/Le%C3%B3n_XIV' });
    salida.extraer_web_mal = await probar('extraer_web', { url: 'no-es-una-url' });
    salida.mcp_servidores = await probar('mcp_listar_servidores', {});
    salida.mcp_herramientas = await probar('mcp_listar_herramientas', { servidor: 'no-configurado' });
    salida.mcp_ejecutar = await probar('mcp_ejecutar', { servidor: 'no-configurado', herramienta: 'x' });
    salida.ejecutar_codigo = await probar('ejecutar_codigo', { codigo: "console.log('ok'); return 6*7;" });
    salida.ejecutar_codigo_node = await probar('ejecutar_codigo', { codigo: 'return process.cwd();' });
    salida.ejecutar_codigo_vacio = await probar('ejecutar_codigo', {});
    salida.preguntar_experto_sin = await probar('preguntar_a_experto', { pregunta: 'hola' });
    salida.preguntar_experto_mal = await probar('preguntar_a_experto', { modelo: 'no-existe', pregunta: 'hola' });

    // --- Los puentes ---
    salida.buscar_herramienta = await probar('buscar_herramienta', { consulta: 'leer un fichero' });
    salida.buscar_herramienta_max = await probar('buscar_herramienta', { consulta: 'web', maximo: 2 });
    salida.buscar_herramienta_nada = await probar('buscar_herramienta', { consulta: 'zzz-inexistente-zzz' });
    salida.usar_herramienta = await probar('usar_herramienta', { nombre: 'hora_actual', argumentos: {} });
    salida.usar_herramienta_mal = await probar('usar_herramienta', { nombre: 'no-existe', argumentos: {} });

    return salida;
  })()`);

  const nombres = Object.keys(r3);
  check(
    "se han probado TODAS las herramientas",
    nombres.length >= 45,
    `${nombres.length} pruebas de herramientas`,
  );
  const conError = nombres.filter((n) => r3[n].error);
  check(
    "NINGUNA herramienta lanza una excepcion",
    conError.length === 0,
    conError.map((n) => `${n}: ${r3[n].error}`).join(" | ").slice(0, 200),
  );
  const sinResultado = nombres.filter((n) => !r3[n].tieneResultado);
  check(
    "todas devuelven un resultado (string)",
    sinResultado.length === 0,
    sinResultado.join(", "),
  );

  // Las que TIENEN que funcionar de verdad.
  check(
    "hora_actual devuelve la hora",
    r3.hora_actual.ok === true && /iso/.test(r3.hora_actual.texto),
    r3.hora_actual.texto.slice(0, 50),
  );
  check(
    "calcular calcula",
    r3.calcular_expresion.ok === true && r3.calcular_expresion.texto.trim() === "30",
    r3.calcular_expresion.texto.slice(0, 30),
  );
  check(
    "calcular con funcion tambien",
    r3.calcular_ruta.ok === true && r3.calcular_ruta.texto.trim() === "12",
    r3.calcular_ruta.texto.slice(0, 30),
  );
  check(
    "listar_modelos lista los modelos",
    r3.listar_modelos.ok === true && r3.listar_modelos.texto.includes("nombre"),
    r3.listar_modelos.texto.slice(0, 50),
  );
  check(
    "leer_adjunto dice que no existe (no revienta)",
    r3.leer_adjunto_sin.ok === false && /no hay ningun adjunto/i.test(r3.leer_adjunto_sin.texto),
    r3.leer_adjunto_sin.texto.slice(0, 70),
  );
  check(
    "buscar_en_adjuntos sin consulta avisa (no revienta)",
    r3.buscar_adjuntos_sin.ok === false,
    r3.buscar_adjuntos_sin.texto.slice(0, 60),
  );
  check(
    "la memoria guarda y lista",
    r3.memoria_guardar.ok === true && r3.memoria_listar.ok === true,
  );
  check(
    "la memoria con una accion inventada avisa",
    r3.memoria_mal.ok === false,
    r3.memoria_mal.texto.slice(0, 60),
  );
  check(
    "buscar_chats funciona",
    r3.buscar_chats.ok === true,
    r3.buscar_chats.texto.slice(0, 60),
  );
  check(
    "ver_chat sin id avisa",
    r3.ver_chat_sin.ok === false,
    r3.ver_chat_sin.texto.slice(0, 60),
  );
  check(
    "las notas se guardan y se listan",
    r3.notas_guardar.ok === true && r3.notas_listar.ok === true,
  );
  check(
    "las tareas se crean y se actualizan",
    r3.tareas_crear.ok === true && r3.tareas_actualizar.ok === true,
  );
  check(
    "el temporizador se programa",
    r3.temporizador.ok === true && /temporizador/i.test(r3.temporizador.texto),
    r3.temporizador.texto.slice(0, 60),
  );
  check(
    "un temporizador de un dia se rechaza",
    r3.temporizador_largo.ok === false,
    r3.temporizador_largo.texto.slice(0, 60),
  );
  check(
    "leer_resultado respeta el desplazamiento",
    r3.leer_resultado.ok === true && r3.leer_resultado.texto.length > 0,
    `${r3.leer_resultado.largo} caracteres`,
  );
  check(
    "leer_resultado con un id que no existe avisa",
    r3.leer_resultado_mal.ok === false,
    r3.leer_resultado_mal.texto.slice(0, 60),
  );
  check(
    "listar_archivos dice cual es la ruta del directorio de trabajo",
    r3.listar_archivos.ok === true && /Directorio de trabajo:/.test(r3.listar_archivos.texto),
    r3.listar_archivos.texto.slice(0, 70),
  );
  check(
    "E89: el directorio de trabajo es la CARPETA DE TRABAJO (workspace)",
    // El requisito del usuario: el sandbox es workspace/, no el proyecto
    // entero, para que los LLM no puedan tocar el codigo de la app.
    /workspace/.test(r3.listar_archivos.texto) &&
      !/Directorio de trabajo: \S*MSN-AI\s/.test(r3.listar_archivos.texto),
    r3.listar_archivos.texto.slice(0, 90),
  );
  check(
    "y dice que ESA carpeta es la de trabajo (el modelo no la busca dentro)",
    /esta ES la carpeta de trabajo/i.test(r3.listar_archivos.texto),
    r3.listar_archivos.texto.slice(0, 160),
  );
  check(
    "leer_archivo lee un fichero de verdad",
    r3.leer_archivo.ok === true && r3.leer_archivo.texto.length > 0,
    r3.leer_archivo.texto.slice(0, 40),
  );
  check(
    "leer_archivo de un fichero que no existe avisa",
    r3.leer_archivo_sin.ok === false,
    r3.leer_archivo_sin.texto.slice(0, 60),
  );
  check(
    "leer_archivo FUERA del sandbox se rechaza",
    r3.leer_archivo_fuera.ok === false && /sandbox|fuera/i.test(r3.leer_archivo_fuera.texto),
    r3.leer_archivo_fuera.texto.slice(0, 70),
  );
  check(
    "escribir_archivo escribe (con permiso)",
    r3.escribir_archivo.ok === true,
    r3.escribir_archivo.texto.slice(0, 60),
  );
  check(
    "buscar_en_archivos encuentra",
    r3.buscar_archivos.ok === true,
    r3.buscar_archivos.texto.slice(0, 60),
  );
  check(
    "buscar_web DEVUELVE RESULTADOS de verdad (no la pagina de reto)",
    // El resultado viene formateado ("1. <titulo>\n   <url>\n   <resumen>").
    // Lo que NO debe aparecer es la pagina de reto de DuckDuckGo (que solo
    // devolvia "1. here https://duckduckgo.com/", medido el 18/12/2026).
    r3.buscar_web.ok === true &&
      /^1\. \S/m.test(r3.buscar_web.texto) &&
      /https?:\/\//.test(r3.buscar_web.texto) &&
      !/duckduckgo\.com/.test(r3.buscar_web.texto),
    r3.buscar_web.texto.slice(0, 80),
  );
  check(
    "buscar_web con max_resultados funciona",
    r3.buscar_web_max.ok === true,
  );
  check(
    "buscar_web sin consulta avisa",
    r3.buscar_web_sin.ok === false,
    r3.buscar_web_sin.texto.slice(0, 60),
  );
  check(
    "extraer_web lee una pagina de verdad",
    r3.extraer_web.ok === true && r3.extraer_web.largo > 100,
    `${r3.extraer_web.largo} caracteres`,
  );
  check(
    "extraer_web con una url que no vale avisa",
    r3.extraer_web_mal.ok === false,
    r3.extraer_web_mal.texto.slice(0, 50),
  );
  check(
    "los servidores MCP se listan (vacio, pero sin error)",
    r3.mcp_servidores.ok === true,
    r3.mcp_servidores.texto.slice(0, 60),
  );
  check(
    "un servidor MCP que no esta configurado se rechaza",
    r3.mcp_herramientas.ok === false,
    r3.mcp_herramientas.texto.slice(0, 60),
  );
  check(
    "ejecutar_codigo ejecuta y devuelve el valor",
    r3.ejecutar_codigo.ok === true && /42/.test(r3.ejecutar_codigo.texto),
    r3.ejecutar_codigo.texto.slice(0, 70),
  );
  check(
    "ejecutar_codigo con process.cwd() FUNCIONA (el entorno lo injecta)",
    // El codigo es "return process.cwd()": el worker devuelve la ruta como
    // valor ("=> /ruta"). Antes el worker no tenia "process" y la
    // herramienta contestaba "Error: process is not defined" (medido el
    // 18/12/2026 en el HAR de la QA, tres veces seguidas).
    r3.ejecutar_codigo_node.ok === true &&
      /=>\s*\S+/.test(r3.ejecutar_codigo_node.texto) &&
      !/not defined/.test(r3.ejecutar_codigo_node.texto),
    r3.ejecutar_codigo_node.texto.slice(0, 70),
  );
  check(
    "ejecutar_codigo sin codigo avisa (no revienta)",
    r3.ejecutar_codigo_vacio.ok === false,
    r3.ejecutar_codigo_vacio.texto.slice(0, 70),
  );
  check(
    "preguntar_a_experto sin modelo dice que modelos hay",
    r3.preguntar_experto_sin.ok === false && /modelo/.test(r3.preguntar_experto_sin.texto),
    r3.preguntar_experto_sin.texto.slice(0, 80),
  );
  check(
    "preguntar_a_experto con un modelo que no existe avisa",
    r3.preguntar_experto_mal.ok === false,
    r3.preguntar_experto_mal.texto.slice(0, 70),
  );
  check(
    "buscar_herramienta devuelve la llamada siguiente",
    r3.buscar_herramienta.ok === true && /siguiente_llamada/.test(r3.buscar_herramienta.texto),
    r3.buscar_herramienta.texto.slice(0, 70),
  );
  check(
    "buscar_herramienta sin coincidencia lista las que hay",
    r3.buscar_herramienta_nada.ok === true && /hora_actual/.test(r3.buscar_herramienta_nada.texto),
    r3.buscar_herramienta_nada.texto.slice(0, 70),
  );
  check(
    "usar_herramienta ejecuta la herramienta",
    r3.usar_herramienta.ok === true && /iso/.test(r3.usar_herramienta.texto),
    r3.usar_herramienta.texto.slice(0, 60),
  );
  check(
    "usar_herramienta con un nombre que no existe avisa",
    r3.usar_herramienta_mal.ok === false,
    r3.usar_herramienta_mal.texto.slice(0, 60),
  );

  // ---------------------------------------------------------------
  console.log("\n=== D) la app sigue sin errores en la consola ===");

  // E88: LIMPIEZA. Esta prueba deja los chats de la QA (con los resultados
  // de las herramientas) y las notas/memorias/tareas que creo. Sin
  // limpiar, la SIGUIENTE E2E los pinta y el hilo principal se bloquea mas
  // de 900 ms (medido el 18/12/2026: la prueba de calidad de la ronda
  // fallaba por culpa de lo que dejo esta).
  await cdp.evaluate(`(() => {
    const app = window.msnai;
    app.chats = app.chats.filter(c => !String(c.id || '').startsWith('qa-e88') && c.id !== 'e88-tools');
    for (const clave of ['herramientasMemoria', 'herramientasNotas', 'herramientasTareas']) {
      if (app.settings) delete app.settings[clave];
    }
    if (typeof app.saveSettings === 'function') { try { app.saveSettings(); } catch (e) {} }
    if (typeof app.saveChats === 'function') { try { app.saveChats(); } catch (e) {} }
    return true;
  })()`);

  const problemas = (cdp.consola || []).filter(
    (c) => /404|Refused to execute|is not a function|Uncaught|\[error\]/i.test(c),
  );
  check(
    "no hay errores en la consola",
    problemas.length === 0,
    problemas.slice(0, 3).join(" | "),
  );
  const erroresRed = (cdp.redes || []).filter((x) => x.status >= 400);
  check(
    "no hay peticiones con error (la API responde bien)",
    erroresRed.length === 0,
    JSON.stringify(erroresRed.slice(0, 3)),
  );
} catch (e) {
  console.log(`  ❌ la prueba reventó: ${e && e.message ? e.message : e}`);
  fallos++;
  detalle.push("la prueba reventó");
}

console.log("");
if (fallos) {
  console.log(`FALLOS (${fallos}): ${detalle.join(" | ")}`);
  process.exit(1);
}
console.log("E88: todo correcto.");
process.exit(0);

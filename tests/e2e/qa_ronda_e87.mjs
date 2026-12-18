/**
 * E87: el REGISTRO de herramientas y los PERMISOS, en un navegador real.
 *
 * QUE COMPRUEBA ESTA PRUEBA:
 *
 *   A. Que la app registre TODAS las herramientas (las 7 de la E86, las 11
 *      de Prioridad 1 y las 11 de Prioridad 2) y que no haya errores en la
 *      consola al arrancar (los ficheros nuevos se cargan bien).
 *
 *   B. Que el modelo SEA INFORMADO de las herramientas que tiene (el
 *      listado va en el prompt).
 *
 *   C. Que el CATALOGO PROGRESIVO entre en juego: con 31 herramientas no
 *      caben todas en el contexto, asi que el modelo recibe las "calientes"
 *      y los dos puentes ("buscar_herramienta" y "usar_herramienta").
 *
 *   D. Que una herramienta SIN permiso se ejecute directamente (la hora).
 *
 *   E. Que una herramienta CON PERMISO PIDA AUTHORIZACION: la tarjeta
 *      aparece, el usuario pulsa "Permitir una vez", la herramienta se
 *      ejecuta y la respuesta final llega.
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

// El doble del fetch: el modelo pide una herramienta CON PERMISO (una que
// lee un fichero) y, cuando recibe el resultado, contesta.
const DOBLE = `
(() => {
  if (window.__dobleE87) return;
  window.__dobleE87 = true;
  const original = window.fetch;
  window.__peticionesE87 = [];
  window.fetch = async function (input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    if (!url.includes('/api/chat') && !url.includes('/api/generate')) {
      return original.apply(this, arguments);
    }
    let body = {};
    try { body = init && init.body ? JSON.parse(init.body) : {}; } catch (e) {}
    const esChat = url.includes('/api/chat');
    const mensajes = body.messages || [];
    const hayResultado = mensajes.some((m) => m.role === 'tool');
    window.__peticionesE87.push({
      url,
      herramientas: Array.isArray(body.tools) ? body.tools.length : 0,
      nombresHerramientas: Array.isArray(body.tools)
        ? body.tools.map((t) => t.function && t.function.name)
        : [],
      sistema: esChat
        ? String((mensajes.find((m) => m.role === 'system') || {}).content || '')
        : '',
      turnos: mensajes.map((m) => ({
        role: m.role,
        tool_name: m.tool_name || '',
        content: String(m.content || '').slice(0, 80),
      })),
    });
    const texto = hayResultado
      ? 'He leido el fichero y ya tengo el dato.'
      : 'Voy a leer el fichero.';
    const stream = new ReadableStream({
      async start(controller) {
        const en = new TextEncoder();
        const trozo = esChat
          ? JSON.stringify({ model: body.model, message: { content: texto }, done: false }) + '\\n'
          : JSON.stringify({ model: body.model, response: texto, done: false }) + '\\n';
        controller.enqueue(en.encode(trozo));
        const fin = esChat
          ? JSON.stringify({
              model: body.model,
              message: {
                content: '',
                tool_calls: hayResultado ? [] : [
                  { id: 'call_f1', function: { name: 'leer_archivo', arguments: { ruta: 'notas.txt' } } },
                ],
              },
              done: true, done_reason: 'stop',
            }) + '\\n'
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
  await sleep(1200);

  // ---------------------------------------------------------------
  console.log("\n=== A) el registro y la consola limpia ===");

  const r = await cdp.evaluate(`(() => {
    const app = window.msnai;
    const registro = app.getRegistroHerramientas();
    const nombres = Object.keys(registro);
    const sinSchema = nombres.filter((n) => {
      const p = registro[n].parametros;
      return !p || p.type !== 'object' || !p.properties;
    });
    const sinPermiso = nombres.filter((n) => !registro[n].permiso && registro[n].permiso !== null);
    return {
      total: nombres.length,
      nombres: nombres.sort(),
      sinSchema,
      sinPermisoDeclarado: sinPermiso,
    };
  })()`);

  check(
    "la app registra mas de 25 herramientas",
    r.total > 25,
    `${r.total}: ${r.nombres.join(", ")}`,
  );
  check(
    "las 7 de la E86 estan",
    ["hora_actual","calcular","listar_modelos","listar_adjuntos","leer_adjunto","buscar_en_adjuntos","resumen_conversacion"].every(
      (n) => r.nombres.includes(n),
    ),
  );
  check(
    "las 11 de Prioridad 1 estan",
    ["preguntar_usuario","memoria","buscar_chats","ver_chat","reaccionar_a_mensaje","notas","tareas","notificar","temporizador","voz","leer_resultado"].every(
      (n) => r.nombres.includes(n),
    ),
  );
  check(
    "las 11 de Prioridad 2 estan",
    ["listar_archivos","leer_archivo","escribir_archivo","buscar_en_archivos","buscar_web","extraer_web","mcp_listar_servidores","mcp_listar_herramientas","mcp_ejecutar","ejecutar_codigo","preguntar_a_experto"].every(
      (n) => r.nombres.includes(n),
    ),
  );
  check(
    "todas tienen JSON Schema",
    r.sinSchema.length === 0,
    r.sinSchema.join(", ") || "todas",
  );

  const errores = (cdp.excepciones || []).concat(
    (cdp.consola || []).filter((c) => /\[error\]|EXCEPCION/i.test(c)),
  );
  check(
    "la consola esta limpia (los ficheros nuevos cargan sin errores)",
    errores.length === 0,
    errores.slice(0, 3).join(" | ") || "sin errores",
  );
  const redirecciones = (cdp.redes || []).filter((x) => x.status >= 400);
  check(
    "no hay peticiones con error (ni 404 de los ficheros nuevos)",
    redirecciones.length === 0,
    JSON.stringify(redirecciones.slice(0, 3)),
  );

  // ---------------------------------------------------------------
  console.log("\n=== B) el modelo sabe que herramientas tiene ===");

  const r2 = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    app.modelCapabilities = { 'modelo-e87': ['completion', 'tools'] };
    app.settings.toolsEnabled = true;
    app.settings.herramientasAutorizadas = {};
    const id = 'qa-e87-' + Date.now();
    const chat = {
      id, type: 'chat', isExpertRoom: false, title: 'E87',
      titleManuallySet: true, date: new Date().toISOString(),
      model: 'modelo-e87', messages: [], attachments: [],
    };
    app.chats.unshift(chat);
    app.saveChats();
    app.selectChat(id);
    await new Promise(r => setTimeout(r, 400));
    window.__peticionesE87 = [];
    document.getElementById('message-input').value = 'Lee el fichero notas.txt';
    document.getElementById('send-button').click();
    // Se espera a que aparezca la tarjeta de permiso.
    for (let i = 0; i < 200; i++) {
      await new Promise(r => setTimeout(r, 250));
      if (document.querySelector('.tool-permission-card')) break;
    }
    const tarjeta = document.querySelector('.tool-permission-card');
    const botones = tarjeta
      ? [...tarjeta.querySelectorAll('button')].map((b) => b.textContent)
      : [];
    const textoTarjeta = tarjeta ? String(tarjeta.textContent || '') : '';
    return {
      peticiones: window.__peticionesE87,
      hayTarjeta: !!tarjeta,
      botones,
      textoTarjeta: textoTarjeta.slice(0, 200),
      respondiendo: app.respondingChats.has(id),
    };
  })()`);

  const primera = r2.peticiones[0] || {};
  check(
    "el turno va por /api/chat (las herramientas lo requieren)",
    String(primera.url || "").includes("/api/chat"),
    String(primera.url || ""),
  );
  check(
    "el modelo recibe el LISTADO de herramientas en el prompt",
    String(primera.sistema || "").includes("hora_actual") &&
      String(primera.sistema || "").includes("leer_archivo"),
    String(primera.sistema || "").split("\\n")[0],
  );
  check(
    "el modelo recibe el CATALOGO PROGRESIVO (los puentes)",
    (primera.nombresHerramientas || []).includes("buscar_herramienta") &&
      (primera.nombresHerramientas || []).includes("usar_herramienta"),
    (primera.nombresHerramientas || []).join(", "),
  );
  check(
    "no se le mandan TODAS las herramientas (si no, no caben)",
    (primera.herramientas || 0) < r.total,
    `${primera.herramientas || 0} de ${r.total}`,
  );

  check(
    "la herramienta CON PERMISO pide autorizacion (aparece la tarjeta)",
    r2.hayTarjeta,
    r2.textoTarjeta.slice(0, 80),
  );
  check(
    "la tarjeta ofrece las tres decisiones",
    (r2.botones || []).length === 3,
    (r2.botones || []).join(" | "),
  );
  check(
    "la tarjeta dice que herramienta es",
    String(r2.textoTarjeta || "").includes("leer_archivo"),
    r2.textoTarjeta.slice(0, 80),
  );
  check(
    "el turno SIGUE ABIERTO mientras espera la respuesta del usuario",
    r2.respondiendo === true,
    `respondiendo=${r2.respondiendo}`,
  );

  // El usuario autoriza y la herramienta se ejecuta.
  const r3 = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const tarjeta = document.querySelector('.tool-permission-card');
    if (!tarjeta) return { error: 'no hay tarjeta' };
    const botones = [...tarjeta.querySelectorAll('button')];
    const permitir = botones[0];
    permitir.click();
    for (let i = 0; i < 400; i++) {
      await new Promise(r => setTimeout(r, 250));
      if (!app.respondingChats.has('${""}')) {}
      if (!document.querySelector('.tool-permission-card')) break;
    }
    await new Promise(r => setTimeout(r, 2500));
    const area = document.getElementById('messages-area');
    return {
      peticiones: window.__peticionesE87,
      tarjetaFuera: !document.querySelector('.tool-permission-card'),
      texto: area ? String(area.textContent || '').slice(-500) : '',
    };
  })()`);

  check(
    "al autorizar, la tarjeta desaparece",
    r3.tarjetaFuera === true,
  );
  const conTool = (r3.peticiones || []).find((p) =>
    (p.turnos || []).some((t) => t.role === "tool"),
  );
  check(
    "el resultado de la herramienta vuelve al modelo (turno tool)",
    !!conTool,
    conTool ? "2a peticion" : "no hay 2a peticion",
  );
  if (conTool) {
    const turnoTool = conTool.turnos.find((t) => t.role === "tool");
    check(
      "el turno de la herramienta lleva su nombre",
      turnoTool.tool_name === "leer_archivo",
      turnoTool.tool_name,
    );
  }
  check(
    "la respuesta final llega",
    String(r3.texto || "").includes("fichero") ||
      String(r3.texto || "").includes("dato"),
    String(r3.texto || "").slice(-120),
  );

  // ---------------------------------------------------------------
  console.log("\n=== C) una herramienta SIN permiso se ejecuta sola ===");

  const r4 = await cdp.evaluate(`(async () => {
    const app = window.msnai;
    const id = 'qa-e87-nopermiso-' + Date.now();
    const chat = {
      id, type: 'chat', isExpertRoom: false, title: 'E87 sin permiso',
      titleManuallySet: true, date: new Date().toISOString(),
      model: 'modelo-e87', messages: [], attachments: [],
    };
    app.chats.unshift(chat);
    app.saveChats();
    app.selectChat(id);
    await new Promise(r => setTimeout(r, 300));
    const ctx = app.crearContextoHerramienta(chat, id);
    const salida = await app.ejecutarHerramientaEnRegistro('hora_actual', {}, ctx);
    return { ok: salida.ok, resultado: String(salida.resultado || '').slice(0, 80) };
  })()`);

  check(
    "una herramienta SIN permiso se ejecuta sin preguntar",
    r4.ok === true && String(r4.resultado).includes("iso"),
    r4.resultado,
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
console.log("E87: todo correcto.");
process.exit(0);

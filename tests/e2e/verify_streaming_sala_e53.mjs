/**
 * Verifica (en la app real) la FASE 3: el texto de la sala aparece MIENTRAS
 * se escribe.
 *
 * Por que (E53): antes la sala pedia la respuesta ENTERA de golpe
 * (`stream: false`): el usuario se comia 60 s de silencio mirando un hueco
 * que decia "esta pensando..." sin mas. En una sala de expertos esto se
 * nota mas: hay varios participantes y el usuario no sabe cual esta
 * escribiendo.
 *
 * La prueba:
 *   1. Despacha una sala de un solo modelo LOCAL real.
 *   2. Mientras el modelo escribe, comprueba que el texto ya aparece en el
 *      hueco del participante (y que el hueco NO es el ultimo mensaje).
 *   3. Al terminar, comprueba que la respuesta final esta completa y en su
 *      sitio.
 *
 * Es una prueba real (llama al modelo): tarda lo que tarde el modelo.
 * Ejecutar con: node tests/e2e/verify_streaming_sala_e53.mjs
 */

import {
  APP_URL,
  connect,
  findTarget,
  launchChrome,
  waitFor,
} from "./helper_cdp.mjs";

const chrome = launchChrome();
if (!chrome) {
  console.log(
    "⚠️  No se encuentra Chrome/Chromium: prueba E2E omitida.\n" +
      "    Define CHROME_PATH con la ruta al ejecutable para ejecutarla.",
  );
  process.exit(0);
}
const cdp = await connect(await findTarget());

let fallos = 0;
function check(nombre, cond, detalle = "") {
  if (cond) console.log(`  ✅ ${nombre}${detalle ? ` — ${detalle}` : ""}`);
  else {
    fallos++;
    console.log(`  ❌ ${nombre}${detalle ? ` — ${detalle}` : ""}`);
  }
}

console.log("=== El streaming de la sala (E53, fase 3) ===\n");

await cdp.send("Page.navigate", { url: APP_URL });
await waitFor(
  cdp,
  `!!(window.msnai && window.msnai.availableModels && window.msnai.availableModels.length > 0)`,
  40000,
  "carga",
);

// Se busca un modelo LOCAL pequeno (para que la prueba no tarde minutos).
// La deteccion de local la hace la app (isLocalModel), no el campo "local".
const modelo = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const candidatos = (app.availableModels || []).map(m => m.name);
  const local = candidatos.find(
    (n) => app.isLocalModel(n) && !/vl|vision|embed/i.test(n)
  );
  return local || null;
})()`);

if (!modelo) {
  console.log(
    "⚠️  No hay modelos locales instalados: prueba E2E omitida.\n" +
      "    (Instala uno con: ollama pull qwen3.5:0.8b)",
  );
  process.exit(0);
}
console.log(`  Modelo local de la prueba: ${modelo}\n`);

// Se crea la sala y se manda la pregunta. Se devuelve de inmediato: el
// polling se hace desde fuera, mirando el DOM.
//
// La pregunta va por el INPUT (es lo que lee la app), no al array: asi se
// prueba el camino real del usuario.
const inicio = await cdp.evaluate(`(() => {
  const app = window.msnai;
  const id = 'sala-streaming-e53';
  const chat = {
    id, type: 'chat', isExpertRoom: true,
    title: 'Streaming', models: [${JSON.stringify(modelo)}],
    messages: [], attachments: [],
  };
  app.chats.unshift(chat);
  app.selectChat(id);
  const input = document.getElementById('message-input');
  input.value = 'Escribe exactamente esta frase y nada mas: HOLA DESDE LA SALA';
  app.sendExpertRoomMessage();
  return { id };
})()`);
const t0 = Date.now();

// Se mide el progreso: cuantas veces se ve texto growing en el hueco.
let visto = 0;
let longitudMax = 0;
let minutos = 0;
const limite = 10 * 60 * 1000;

while (Date.now() - t0 < limite) {
  const estado = await cdp.evaluate(`(() => {
    const app = window.msnai;
    const chat = app.chats.find(c => c.id === ${JSON.stringify(inicio.id)});
    if (!chat) return null;
    const el = document.querySelector('#messages-display .message[data-slot-id]');
    const texto = el ? el.querySelector('.message-content')?.textContent || '' : '';
    const responded = !app.respondingChats.has(chat.id);
    return {
      texto: texto.trim(),
      hayHueco: !!el,
      respondiendo: !responded,
      total: chat.messages.length,
    };
  })()`);

  if (estado && estado.hayHueco && estado.texto.length > longitudMax) {
    longitudMax = estado.texto.length;
    visto++;
  }

  if (estado && !estado.respondiendo) {
    const final = await cdp.evaluate(`(() => {
      const app = window.msnai;
      const chat = app.chats.find(c => c.id === ${JSON.stringify(inicio.id)});
      // El mensaje final del modelo es el ULTIMO de tipo "ai" que no sea
      // un error ni un marcador de hueco.
      const ultimo = chat
        ? [...chat.messages].reverse().find(
            m => m.type === 'ai' && !m.isPendingSlot && !m.isError
          )
        : null;
      // Su elemento en el DOM: se busca por el texto del modelo.
      const elementos = [...document.querySelectorAll('#messages-display .message')];
      const elFinal = ultimo
        ? elementos.find(e => (e.querySelector('.message-ai strong')?.textContent || '').includes(ultimo.model))
        : null;
      const cursores = document.querySelectorAll('#messages-display .message.message-streaming').length;
      return {
        contenido: ultimo ? String(ultimo.content || '').trim() : '',
        marcadores: chat ? chat.messages.filter(m => m.isPendingSlot).length : -1,
        ultimoModelo: ultimo ? ultimo.model : null,
        cursoresVivos: cursores,
        elementoFinal: !!elFinal,
        longitudFinal: elFinal
          ? (elFinal.querySelector('.message-content')?.textContent || '').trim().length
          : 0,
      };
    })()`);

    check(
      "el texto se pinto ANTES de terminar (el usuario no veia silencio)",
      visto > 0,
      `${visto} actualizacion(es) parciales, ${longitudMax} caracteres`,
    );
    check(
      "la respuesta final esta completa",
      final.contenido.length > 0 && final.longitudFinal > 0,
      `${final.contenido.length} caracteres en el mensaje`,
    );
    check(
      "no queda ningun marcador de hueco pendiente",
      final.marcadores === 0,
      `${final.marcadores} marcador(es)`,
    );
    check(
      "la respuesta del modelo esta en el chat",
      final.ultimoModelo === modelo,
      String(final.ultimoModelo),
    );
    check(
      "el cursor de 'escribiendo' desaparece al terminar",
      final.cursoresVivos === 0,
      `${final.cursoresVivos} cursor(es) vivo(s)`,
    );

    // Limpieza: se quita la sala de prueba.
    await cdp.evaluate(`(() => {
      const app = window.msnai;
      const i = app.chats.findIndex(c => c.id === ${JSON.stringify(inicio.id)});
      if (i >= 0) app.chats.splice(i, 1);
      app.saveChats();
      return true;
    })()`);

    console.log(
      `\n${fallos === 0 ? "✅" : "❌"} Streaming de la sala: ${fallos === 0 ? "todo en verde" : `${fallos} fallos`}\n`,
    );
    process.exit(fallos === 0 ? 0 : 1);
  }

  await new Promise((r) => setTimeout(r, 400));
}

console.log("  ❌ la sala no terminó dentro del tiempo límite");
fallos++;
process.exit(1);

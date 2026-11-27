/**
 * Prueba end-to-end del recorte de la descripcion de las tarjetas de prompt.
 *
 * El recorte a dos lineas se hace con el alto maximo (sin prefijos de
 * proveedor), y los puntos suspensivos los anade la app SOLO cuando el texto
 * se corta de verdad. Esta prueba comprueba las dos cosas en un navegador
 * real.
 *
 * Ejecutar con: node tests/e2e/verify_recorte_cards.mjs
 */
import {
  APP_URL,
  connect,
  findTarget,
  launchChrome,
  waitFor,
  waitForAppReady,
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

console.log("=== RECORTE DE LAS TARJETAS DE PROMPT ===\n");

await cdp.send("Page.navigate", { url: APP_URL });
await waitFor(
  cdp,
  `!!(window.msnai && window.msnai.translationsReady)`,
  40000,
  "carga",
);

// E39: la app tiene que estar LISTA (chats cargados, modelos
// disponibles y ningun createNewChat() pendiente del arranque).
await waitForAppReady(cdp);

const resultado = await cdp.evaluate(`(() => {
  const app = window.msnai;

  // Dos prompts: uno con descripcion larga (se recorta) y otro corto.
  const largo =
    "Esta descripcion es deliberadamente larga para comprobar que la tarjeta " +
    "la recorta a dos lineas exactas y que anade los puntos suspensivos, sin " +
    "que se corte a mitad de una palabra.";
  const prompts = [
    {
      id: "p-largo",
      name: "Prompt largo",
      description: largo,
      date: Date.now(),
      category: "prueba",
    },
    {
      id: "p-corto",
      name: "Prompt corto",
      description: "Corto.",
      date: Date.now(),
      category: "prueba",
    },
  ];
  localStorage.setItem("msnai-saved-prompts", JSON.stringify(prompts));

  // El gestor de prompts tiene que estar visible: si no, los elementos no
  // tienen diseno y no se pueden medir.
  const modal = document.getElementById("prompt-manager-modal");
  if (modal) modal.style.display = "block";
  app.loadSavedPrompts();

  const descripciones = Array.from(
    document.querySelectorAll("#saved-prompts-list .prompt-card-description"),
  );
  const medir = (el) => {
    const cs = getComputedStyle(el);
    const alto = el.getBoundingClientRect().height;
    return {
      lineas: Math.round(alto / parseFloat(cs.lineHeight)),
      recortada: el.scrollHeight > el.clientHeight,
      marcada: el.classList.contains("is-clipped"),
      puntos: getComputedStyle(el, "::after").content,
      alto: Math.round(alto),
    };
  };

  const conPrefijo = /-webkit-line-clamp\\s*:/.test(
    Array.from(document.styleSheets)
      .flatMap((s) => {
        try {
          return Array.from(s.cssRules).map((r) => r.cssText);
        } catch {
          return [];
        }
      })
      .join("\\n"),
  );

  return {
    largo: descripciones[0] ? medir(descripciones[0]) : null,
    corto: descripciones[1] ? medir(descripciones[1]) : null,
    conPrefijo,
  };
})()`);

console.log("  " + JSON.stringify(resultado, null, 2).replace(/\n/g, "\n  ") + "\n");

check("la descripción larga se recorta a dos lineas", resultado.largo?.lineas === 2, `${resultado.largo?.lineas} lineas`);
check("y el texto se corta de verdad", resultado.largo?.recortada === true);
check("y se marca para mostrar los puntos suspensivos", resultado.largo?.marcada === true);
check(
  "los puntos suspensivos se dibujan de verdad",
  resultado.largo?.puntos?.includes("…"),
  resultado.largo?.puntos,
);
check("la descripción corta NO se recorta", resultado.corto?.lineas === 1, `${resultado.corto?.lineas} linea`);
check("y no lleva la marca de los puntos", resultado.corto?.marcada === false);
check(
  "ni puntos suspensivos de mentira",
  !resultado.corto?.puntos?.includes("…"),
  resultado.corto?.puntos,
);
check("el CSS no usa ninguna propiedad con prefijo", resultado.conPrefijo === false);

console.log(
  fallos === 0 ? "\n=== TODO EN VERDE ===\n" : `\n=== ${fallos} FALLOS ===\n`,
);
process.exit(fallos === 0 ? 0 : 1);

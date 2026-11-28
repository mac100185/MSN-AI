#!/usr/bin/env node
/**
 * E44: libera los modelos que quedaron CARGADOS en la RAM por las pruebas.
 *
 * Por que: algunas pruebas E2E hablan con un modelo local de verdad (para
 * comprobar el razonamiento, la cola y el boton de Continuar). Ollama los
 * mantiene en memoria unos minutos ("keep_alive"), asi que al terminar la
 * bateria el equipo del usuario se queda con varios GB ocupados y parece
 * que la app "no carga los modelos en RAM".
 *
 * Que hace: pregunta a Ollama que modelos estan cargados y les pide que se
 * descarguen (keep_alive = 0). No borra nada del disco: solo libera la RAM.
 *
 * Si Ollama no esta arrancado, no hace nada y no es un error.
 *
 * Uso: node tests/tools/liberar_modelos_ollama.mjs [http://127.0.0.1:11434]
 */
const OLLAMA = process.argv[2] || "http://127.0.0.1:11434";

/** Pide a Ollama la lista de modelos cargados en memoria. */
async function modelosCargados() {
  const r = await fetch(`${OLLAMA}/api/ps`, { signal: AbortSignal.timeout(5000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const datos = await r.json();
  return Array.isArray(datos.models) ? datos.models : [];
}

/** Le pide a Ollama que descargue un modelo de la RAM. */
async function descargar(modelo) {
  const r = await fetch(`${OLLAMA}/api/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: modelo,
      keep_alive: 0,
      prompt: "",
      stream: false,
    }),
    signal: AbortSignal.timeout(10000),
  });
  return r.ok;
}

async function main() {
  let cargados = [];
  try {
    cargados = await modelosCargados();
  } catch (e) {
    console.log(
      `  ℹ️  Ollama no responde (${e.message}): no hay modelos que liberar.`,
    );
    return;
  }

  if (!cargados.length) {
    console.log("  ℹ️  No hay ningun modelo cargado en la RAM.");
    return;
  }

  for (const m of cargados) {
    const nombre = m.name || m.model;
    try {
      const ok = await descargar(nombre);
      console.log(
        ok
          ? `  ✅ Liberado de la RAM: ${nombre}`
          : `  ⚠️  No se pudo liberar: ${nombre}`,
      );
    } catch (e) {
      console.log(`  ⚠️  No se pudo liberar ${nombre}: ${e.message}`);
    }
  }
}

main().catch((e) => {
  console.log(`  ⚠️  ${e.message}`);
});

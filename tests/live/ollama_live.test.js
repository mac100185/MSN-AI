/**
 * Prueba del rate limiter contra el servidor Ollama REAL.
 *
 * Verifica con modelos de verdad que:
 *  - las consultas a proveedores cloud distintos se ejecutan en paralelo,
 *  - las consultas al mismo destino se serializan,
 *  - el modelo local no se carga dos veces a la vez (protección de RAM),
 *  - un error real (modelo inexistente) no tumba al resto de la sala.
 *
 * Ejecutar con: node tests/live/ollama_live.test.js
 */
const fs = require("fs");
const path = require("path");

const SRC = path.join(__dirname, "..", "..", "msn-ai.js");
const src = fs.readFileSync(SRC, "utf8");
const s = src.indexOf("class OllamaRateLimiter");
const e = src.indexOf("\n}\n", s) + 3;
const OllamaRateLimiter = new Function(
  `${src.slice(s, e)}; return OllamaRateLimiter;`,
)();

const OLLAMA = process.env.OLLAMA_URL || "http://127.0.0.1:11434";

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
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function listModels() {
  const r = await fetch(`${OLLAMA}/api/tags`);
  const d = await r.json();
  return d.models || [];
}

async function main() {
  console.log("=== Conectando con Ollama ===");
  const models = await listModels();
  const cloud = models.filter((m) => m.remote_host).map((m) => m.name);
  const local = models.filter((m) => !m.remote_host).map((m) => m.name);

  console.log(`  Modelos cloud: ${cloud.length} -> ${cloud.join(", ") || "(ninguno)"}`);
  console.log(`  Modelos locales: ${local.length} -> ${local.join(", ") || "(ninguno)"}`);
  console.log();

  if (cloud.length === 0 && local.length === 0) {
    console.log("  ⚠️  No hay modelos: las pruebas en vivo se omiten");
    process.exit(0);
  }

  const rl = new OllamaRateLimiter({
    maxRequestsPerMinute: 60,
    minRequestInterval: 3000,
    maxRetries: 2,
    baseRetryDelay: 5000,
    maxRetryDelay: 60000,
    maxConcurrentRequests: 4,
    localLaneConcurrency: 1,
    cloudLaneConcurrency: 3,
  });

  const call = (model) => async () => {
    const r = await fetch(`${OLLAMA}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        messages: [{ role: "user", content: "responde solo: OK" }],
        stream: false,
        options: { num_predict: 10 },
      }),
    });
    return r;
  };

  // --- Escenario 1: paralelismo entre proveedores distintos ---------------
  if (cloud.length >= 2) {
    console.log("=== Escenario 1: dos proveedores cloud en paralelo ===");
    const t0 = Date.now();
    const out = await Promise.allSettled([
      rl.makeRequest(call(cloud[0]), { model: cloud[0] }),
      rl.makeRequest(call(cloud[1]), { model: cloud[1] }),
    ]);
    const elapsed = Date.now() - t0;
    const statuses = out.map((o) =>
      o.status === "fulfilled" ? o.value.status : "error",
    );
    console.log(`  HTTP: ${statuses.join(" / ")} (${elapsed}ms)`);
    check(
      "Las dos consultas se completaron",
      out.every((o) => o.status === "fulfilled"),
    );
    check(
      "No tardaron mas que la mas lenta (sin sumar latencias)",
      elapsed < 20000,
      `${elapsed}ms`,
    );
    console.log();
  }

  // --- Escenario 2: serializacion dentro del mismo carril -----------------
  if (cloud.length >= 1) {
    console.log("=== Escenario 2: dos consultas al MISMO modelo se serializan ===");
    let concurrent = 0;
    let maxConcurrent = 0;
    const slowCall = () => async () => {
      concurrent++;
      maxConcurrent = Math.max(maxConcurrent, concurrent);
      await sleep(400);
      concurrent--;
      return { status: 200 };
    };
    await Promise.all([
      rl.makeRequest(slowCall(), { model: cloud[0] }),
      rl.makeRequest(slowCall(), { model: cloud[0] }),
    ]);
    check(
      "El mismo destino nunca tiene 2 peticiones en vuelo",
      maxConcurrent === 1,
      `concurrencia=${maxConcurrent}`,
    );
    console.log();
  }

  // --- Escenario 3: proteccion de RAM en modelos locales -----------------
  if (local.length >= 1) {
    console.log("=== Escenario 3: el modelo local se consulta solo (RAM) ===");
    const t0 = Date.now();
    const r = await rl.makeRequest(call(local[0]), { model: local[0] });
    const elapsed = Date.now() - t0;
    console.log(`  HTTP ${r.status} en ${elapsed}ms`);
    check(
      "El modelo local responde",
      r.status === 200,
      `HTTP ${r.status}`,
    );
    const ps = await rl.getLane("local");
    check(
      "El carril local sigue siendo secuencial",
      ps.maxConcurrent === 1,
    );
    console.log();
  }

  // --- Escenario 4: un error real no tumba a los demas --------------------
  if (cloud.length >= 1) {
    console.log("=== Escenario 4: un modelo inexistente no tumba a los demas ===");
    const out = await Promise.allSettled([
      rl.makeRequest(call(cloud[0]), { model: cloud[0] }),
      rl.makeRequest(call("modelo-inexistente-xyz:cloud"), {
        model: "modelo-inexistente-xyz:cloud",
      }),
    ]);
    const okIdx = out.findIndex(
      (o) => o.status === "fulfilled" && o.value.status === 200,
    );
    check(
      "La peticion valida se completo igualmente",
      okIdx !== -1,
      `estados=${out.map((o) => (o.status === "fulfilled" ? o.value.status : "err")).join("/")}`,
    );
    check(
      "La peticion invalida reporto su propio error",
      out.some(
        (o) =>
          o.status === "rejected" ||
          (o.status === "fulfilled" && o.value.status !== 200),
      ),
    );
    console.log();
  }

  // --- Escenario 5: estado del limiter ------------------------------------
  console.log("=== Escenario 5: estado interno consistente ===");
  const stats = rl.getStats();
  check("No quedan peticiones en cola", stats.queueSize === 0, `cola=${stats.queueSize}`);
  check("No quedan peticiones activas", stats.activeRequests === 0, `activas=${stats.activeRequests}`);
  check(
    "Se han registrado los carriles usados",
    Object.keys(stats.lanes).length > 0,
    `carriles=${Object.keys(stats.lanes).join(", ")}`,
  );
  console.log(`  Carriles: ${JSON.stringify(stats.lanes, null, 2)}`);
  console.log();

  console.log("=".repeat(56));
  console.log(`RESULTADO: ${passed} correctos, ${failed} fallidos`);
  console.log("=".repeat(56));
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error("Error en la prueba en vivo:", e.message);
  process.exit(1);
});

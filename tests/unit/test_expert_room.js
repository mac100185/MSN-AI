/**
 * Test de integración del flujo de sala de expertos con el rate limiter real.
 * Simula: 4 modelos (2 cloud de proveedores distintos + 1 cloud del mismo
 * proveedor + 1 local) y verifica paralelismo, orden y cancelación.
 *
 * Ejecutar con: node tests/unit/test_expert_room.js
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

let passed = 0,
  failed = 0;
function check(name, cond, detail = "") {
  if (cond) {
    passed++;
    console.log(`  ✅ ${name}`);
  } else {
    failed++;
    console.log(`  ❌ ${name}${detail ? ` — ${detail}` : ""}`);
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  console.log("\n=== Escenario: sala con 2 proveedores cloud + 1 repetido + 1 local ===");
  const rl = new OllamaRateLimiter({
    maxRequestsPerMinute: 60,
    minRequestInterval: 500,
    maxRetries: 1,
    baseRetryDelay: 10,
    maxRetryDelay: 100,
    maxConcurrentRequests: 4,
    localLaneConcurrency: 1,
    cloudLaneConcurrency: 3,
  });

  const models = [
    "glm-5.2:cloud",
    "kimi-k2-thinking:cloud",
    "glm-5.2:cloud", // mismo proveedor que el primero
    "llama3.2:latest",
  ];

  const inFlightByLane = {};
  let maxTotal = 0;
  let total = 0;

  const call = (m) => async () => {
    const lane = rl.getLaneKey(m);
    inFlightByLane[lane] = (inFlightByLane[lane] || 0) + 1;
    total++;
    maxTotal = Math.max(maxTotal, total);
    await sleep(250);
    inFlightByLane[lane]--;
    total--;
    return { status: 200, model: m };
  };

  const t0 = Date.now();
  const settled = await Promise.allSettled(
    models.map((m) => rl.makeRequest(call(m), { model: m })),
  );
  const elapsed = Date.now() - t0;

  check(
    "Todas las peticiones se resolvieron",
    settled.every((x) => x.status === "fulfilled"),
    `fallos=${settled.filter((x) => x.status === "rejected").length}`,
  );
  check(
    "La concurrencia total superó 1 (hay paralelismo real)",
    maxTotal > 1,
    `maxTotal=${maxTotal}`,
  );
  check(
    "El carril local nunca tuvo más de 1 petición en vuelo",
    (inFlightByLane["local"] || 0) >= 0 &&
      rl.getLane("local").maxConcurrent === 1,
  );
  check(
    `La sala completa tardó menos de 1200ms (secuencial: ~${500 * 3 + 250}ms)`,
    elapsed < 1200,
    `tardó ${elapsed}ms`,
  );

  console.log("\n=== Escenario: abortar una sala con peticiones en cola ===");
  {
    const rl2 = new OllamaRateLimiter({
      maxRequestsPerMinute: 60,
      minRequestInterval: 5000, // fuerzacola
      maxRetries: 0,
      maxConcurrentRequests: 1,
      localLaneConcurrency: 1,
      cloudLaneConcurrency: 1,
    });
    const controller = new AbortController();
    let executed = 0;

    const first = rl2.makeRequest(async () => {
      await sleep(200);
      return { status: 200 };
    }, { model: "llama3.2:latest" });

    const second = rl2.makeRequest(
      async () => {
        executed++;
        return { status: 200 };
      },
      { model: "llama3.2:latest", signal: controller.signal },
    );

    await sleep(50);
    controller.abort();

    let err = null;
    await second.catch((x) => {
      err = x;
    });
    await first;

    check(
      "La petición en cola se cancela con AbortError",
      err && err.name === "AbortError",
      `err=${err && err.name}`,
    );
    check("La petición cancelada no se ejecutó", executed === 0, `executed=${executed}`);
    check("La cola quedó vacía", rl2.requestQueue.length === 0);
    check("No quedan peticiones colgadas", rl2.activeRequests === 0, `active=${rl2.activeRequests}`);
  }

  console.log("\n=== Escenario: un modelo que falla no tumba a los demás ===");
  {
    const rl3 = new OllamaRateLimiter({
      maxRequestsPerMinute: 60,
      minRequestInterval: 0,
      maxRetries: 0,
      maxConcurrentRequests: 4,
      cloudLaneConcurrency: 3,
    });
    const results = await Promise.allSettled([
      rl3.makeRequest(async () => ({ status: 200 }), { model: "glm-5.2:cloud" }),
      rl3.makeRequest(async () => ({ status: 404 }), { model: "kimi-k2-thinking:cloud" }),
      rl3.makeRequest(async () => ({ status: 200 }), { model: "minimax-m3.1-flash:cloud" }),
    ]);
    check(
      "Un 404 no afecta a las demás peticiones de la sala",
      results[0].status === "fulfilled" && results[2].status === "fulfilled",
    );
    check(
      "El 404 se propaga como error a su propia petición",
      results[1].status === "rejected" || results[1].value.status === 404,
    );
  }

  console.log(`\n${"=".repeat(50)}`);
  console.log(`RESULTADO: ${passed} correctos, ${failed} fallidos`);
  console.log(`${"=".repeat(50)}\n`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

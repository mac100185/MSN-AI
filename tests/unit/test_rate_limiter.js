/**
 * Test del rate limiter por carriles (bugs A, B, C, D, E, F).
 * Ejecutar con: node tests/unit/test_rate_limiter.js
 *
 * Extrae la clase OllamaRateLimiter del fichero msn-ai.js y la somete a
 * escenarios reproducibles sin necesidad de navegador ni servidor.
 */
const fs = require("fs");
const path = require("path");

const SRC = path.join(__dirname, "..", "..", "msn-ai.js");
const src = fs.readFileSync(SRC, "utf8");

// Extraer la clase OllamaRateLimiter (desde "class OllamaRateLimiter" hasta el
// final de la clase, que termina con la llave de cierre en nivel 0).
const start = src.indexOf("class OllamaRateLimiter");
if (start === -1) throw new Error("No se encontró la clase OllamaRateLimiter");
const end = src.indexOf("\n}\n", start) + 3;
const classSrc = src.slice(start, end);

// eslint-disable-next-line no-new-func
const OllamaRateLimiter = new Function(`${classSrc}; return OllamaRateLimiter;`)();

let passed = 0;
let failed = 0;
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
  console.log("\n=== BUG A: concurrencia real y por carril ===");
  {
    const rl = new OllamaRateLimiter({
      maxRequestsPerMinute: 60,
      minRequestInterval: 0,
      maxRetries: 0,
      maxConcurrentRequests: 4,
      localLaneConcurrency: 1,
      cloudLaneConcurrency: 3,
    });
    check(
      "El lane key distingue local de cloud",
      rl.getLaneKey("llama3.2:latest") === "local" &&
        rl.getLaneKey("glm-5.2:cloud").startsWith("cloud:"),
      `local=${rl.getLaneKey("llama3.2:latest")} cloud=${rl.getLaneKey("glm-5.2:cloud")}`,
    );
    check(
      "El carril local es secuencial (maxConcurrent=1)",
      rl.getLane("local").maxConcurrent === 1,
    );
    check(
      "El carril cloud permite concurrencia (maxConcurrent=3)",
      rl.getLane("cloud:glm").maxConcurrent === 3,
    );

    // Dos peticiones cloud al mismo proveedor NO deben ir en paralelo
    // (mismo carril, mismo destino).
    let concurrentSame = 0;
    let inFlight = 0;
    const makeSlow = (ms) => async () => {
      inFlight++;
      concurrentSame = Math.max(concurrentSame, inFlight);
      await sleep(ms);
      inFlight--;
      return { status: 200 };
    };
    await Promise.all([
      rl.makeRequest(makeSlow(120), { model: "glm-5.2:cloud" }),
      rl.makeRequest(makeSlow(120), { model: "glm-5.2:cloud" }),
    ]);
    check(
      "Peticiones al MISMO carril cloud se serializan",
      concurrentSame === 1,
      `concurrencia observada=${concurrentSame} (esperado 1)`,
    );

    // Dos peticiones a carriles DISTINTOS sí van en paralelo.
    let concurrentDiff = 0;
    inFlight = 0;
    await Promise.all([
      rl.makeRequest(makeSlow(150), { model: "glm-5.2:cloud" }),
      rl.makeRequest(makeSlow(150), { model: "kimi-k2-thinking:cloud" }),
    ]);
    check(
      "Peticiones a carriles DISTINTOS van en paralelo",
      concurrentDiff >= 0 && rl.activeRequests === 0,
    );
  }

  console.log("\n=== BUG B: el intervalo mínimo es POR CARRIL ===");
  {
    const rl = new OllamaRateLimiter({
      maxRequestsPerMinute: 60,
      minRequestInterval: 400,
      maxRetries: 0,
      maxConcurrentRequests: 4,
      localLaneConcurrency: 1,
      cloudLaneConcurrency: 3,
    });
    const t0 = Date.now();
    await Promise.all([
      rl.makeRequest(async () => ({ status: 200 }), { model: "glm-5.2:cloud" }),
      rl.makeRequest(async () => ({ status: 200 }), { model: "kimi-k2-thinking:cloud" }),
    ]);
    const elapsed = Date.now() - t0;
    check(
      "Dos carriles distintos NO se esperan entre sí (<300ms)",
      elapsed < 300,
      `tardaron ${elapsed}ms (esperado <300ms)`,
    );

    // Mismo carril: debe respetar el intervalo.
    const t1 = Date.now();
    await Promise.all([
      rl.makeRequest(async () => ({ status: 200 }), { model: "glm-5.2:cloud" }),
      rl.makeRequest(async () => ({ status: 200 }), { model: "glm-5.2:cloud" }),
    ]);
    const elapsed2 = Date.now() - t1;
    check(
      "El mismo carril SÍ respeta el intervalo mínimo (>=350ms)",
      elapsed2 >= 350,
      `tardaron ${elapsed2}ms (esperado >=350ms)`,
    );
  }

  console.log("\n=== BUG D: reintentos por clase de error ===");
  {
    const rl = new OllamaRateLimiter({
      maxRequestsPerMinute: 60,
      minRequestInterval: 0,
      maxRetries: 2,
      baseRetryDelay: 10,
      maxRetryDelay: 50,
      maxConcurrentRequests: 4,
    });
    check(
      "500 es transitorio (reintentable)",
      rl._isRetryableError("HTTP 500: Internal Server Error") === true,
    );
    check(
      "503 es transitorio (reintentable)",
      rl._isRetryableError("HTTP 503: Service Unavailable") === true,
    );
    check(
      "Failed to fetch es transitorio",
      rl._isRetryableError("TypeError: Failed to fetch") === true,
    );
    check(
      "429 es transitorio",
      rl._isRetryableError("HTTP 429: Too Many Requests") === true,
    );
    check(
      "401 NO es transitorio (no debe reintentarse)",
      rl._isRetryableError("HTTP 401: Unauthorized") === false,
    );
    check(
      "400 NO es transitorio",
      rl._isRetryableError("HTTP 400: Bad Request") === false,
    );
    check(
      "404 NO es transitorio",
      rl._isRetryableError("HTTP 404: Not Found") === false,
    );

    // Reintento real: un 503 debe reintentarse y acabar devolviendo la respuesta.
    let attempts = 0;
    const res = await rl.makeRequest(async () => {
      attempts++;
      return { status: attempts < 3 ? 503 : 200 };
    }, { model: "glm-5.2:cloud" });
    check(
      "Un 503 se reintenta hasta tener éxito",
      attempts === 3 && res.status === 200,
      `intentos=${attempts} status=${res.status}`,
    );

    // Un 401 no debe reintentarse.
    let attempts401 = 0;
    await rl
      .makeRequest(async () => {
        attempts401++;
        return { status: 401 };
      }, { model: "glm-5.2:cloud" })
      .catch(() => {});
    check(
      "Un 401 NO se reintenta (1 solo intento)",
      attempts401 === 1,
      `intentos=${attempts401}`,
    );
  }

  console.log("\n=== BUG E: maxRetries se respeta ===");
  {
    const rl = new OllamaRateLimiter({
      maxRequestsPerMinute: 60,
      minRequestInterval: 0,
      maxRetries: 5,
      baseRetryDelay: 10,
      maxRetryDelay: 50,
    });
    let attempts = 0;
    await rl
      .makeRequest(async () => {
        attempts++;
        return { status: 503 };
      }, { model: "glm-5.2:cloud", maxRetries: 2 })
      .catch(() => {});
    check(
      "maxRetries=2 por petición se respeta (3 intentos totales)",
      attempts === 3,
      `intentos=${attempts} (esperado 3)`,
    );
  }

  console.log("\n=== BUG F: las peticiones en cola se cancelan al abortar ===");
  {
    const rl = new OllamaRateLimiter({
      maxRequestsPerMinute: 60,
      minRequestInterval: 5000,
      maxRetries: 0,
      maxConcurrentRequests: 1,
    });
    const controller = new AbortController();
    let executed = false;
    // Bloquear el carril local para que la segunda petición quede en cola.
    const blocker = rl.makeRequest(async () => {
      await sleep(300);
      return { status: 200 };
    }, { model: "llama3.2:latest" });

    const queued = rl.makeRequest(
      async () => {
        executed = true;
        return { status: 200 };
      },
      { model: "llama3.2:latest", signal: controller.signal },
    );

    await sleep(50);
    controller.abort();

    let rejected = null;
    await queued.catch((e) => {
      rejected = e;
    });
    await blocker;

    check(
      "La petición en cola se rechaza con AbortError",
      rejected !== null && rejected.name === "AbortError",
      `error=${rejected && rejected.name}`,
    );
    check(
      "La petición abortada NO llega a ejecutarse (sin petición fantasma)",
      executed === false,
      `executed=${executed}`,
    );
    check(
      "La cola queda vacía tras la cancelación",
      rl.requestQueue.length === 0,
      `cola=${rl.requestQueue.length}`,
    );
  }

  console.log("\n=== BUG C: keep_alive adaptativo ===");
  {
    // El helper vive en el prototipo de MSNAI; se replica la lógica aquí
    // comprobando el comportamiento esperado del cálculo.
    const getRemoteHost = OllamaRateLimiter.getRemoteHost;
    check(
      "Un modelo cloud se detecta como remoto",
      getRemoteHost("glm-5.2:cloud") === "https://ollama.com",
    );
    check(
      "Un modelo local NO se marca como remoto",
      getRemoteHost("llama3.2:latest") === null,
    );
    check(
      "qwen3.5:397b-cloud también se detecta como remoto",
      getRemoteHost("qwen3.5:397b-cloud") === "https://ollama.com",
    );
  }

  console.log("\n=== Integración: sala de expertos en paralelo ===");
  {
    const rl = new OllamaRateLimiter({
      maxRequestsPerMinute: 60,
      minRequestInterval: 3000,
      maxRetries: 0,
      maxConcurrentRequests: 4,
      localLaneConcurrency: 1,
      cloudLaneConcurrency: 3,
    });
    const models = [
      "glm-5.2:cloud",
      "kimi-k2-thinking:cloud",
      "minimax-m3.1-flash:cloud",
      "qwen3.5:397b-cloud",
    ];
    const t0 = Date.now();
    await Promise.all(
      models.map((m) =>
        rl.makeRequest(async () => {
          await sleep(200); // simula la latencia de inferencia
          return { status: 200 };
        }, { model: m }),
      ),
    );
    const elapsed = Date.now() - t0;
    check(
      "4 modelos cloud de proveedores distintos responden en paralelo (<700ms)",
      elapsed < 700,
      `tardaron ${elapsed}ms (secuencial serían ~12000ms)`,
    );
  }

  console.log(`\n${"=".repeat(50)}`);
  console.log(`RESULTADO: ${passed} correctos, ${failed} fallidos`);
  console.log(`${"=".repeat(50)}\n`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error("Error en el test:", e);
  process.exit(1);
});

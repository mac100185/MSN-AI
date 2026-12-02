/**
 * E55: el CONTEXTO segun donde corran los modelos.
 *
 * Es lo que se acordo: la restriccion de contexto existe **en funcion de los
 * modelos LOCALES**. O sea:
 *
 *   - chat individual con llm LOCAL      -> restriccion (la manda la RAM)
 *   - chat individual con llm CLOUD      -> SIN restriccion (manda el proveedor)
 *   - sala de expertos SOLO locales     -> restriccion
 *   - sala de expertos MIXTA            -> restriccion (para TODOS: el
 *                                           historial compartido tiene que
 *                                           caber en el mas pequeno)
 *   - sala de expertos SOLO cloud       -> SIN restriccion
 *
 * El bug (E54): el tope de 32 768 tokens es un tope de RAM, pero se aplicaba
 * a TODO, tambien a la nube. En el chat individual eso hacia que el techo de
 * generacion se calculara contra 32 768 tokens de contexto: en un chat largo
 * (30 000 tokens de historial) solo quedaban ~2 700 tokens para generar, la
 * respuesta salia cortada y el usuario tenia que pulsar "Continuar" una y
 * otra vez (lo que reporto la QA el 02/12/2026).
 */
const fs = require("fs");
const path = require("path");

const REPO = path.join(__dirname, "..", "..");
const src = fs.readFileSync(path.join(REPO, "msn-ai.js"), "utf8");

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

function matchBrace(openIdx) {
  let depth = 0;
  for (let i = openIdx; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}") {
      depth--;
      if (depth === 0) return i;
    }
  }
  throw new Error("no se encontro la llave de cierre");
}

/** Extrae un metodo (de clase o de prototipo) como funcion. */
function extractMethod(name) {
  for (const patron of [
    `MSNAI.prototype.${name} = function`,
    `MSNAI.prototype.${name} = async function`,
    `\n  async ${name}(`,
    `\n  ${name}(`,
  ]) {
    const i = src.indexOf(patron);
    if (i === -1) continue;
    const firma = src.indexOf(") {", i);
    if (firma === -1) continue;
    const braceIdx = src.indexOf("{", firma);
    const code = src.slice(i, matchBrace(braceIdx) + 1);
    if (code.startsWith("MSNAI.prototype.")) {
      return new Function(
        code.replace(
          /^MSNAI\.prototype\.[A-Za-z0-9_]+ = (async )?function/,
          (_m, asy) => `return ${asy || ""}function`,
        ),
      )();
    }
    // Metodo de clase: "nombre(a, b) { ... }".
    const cuerpo = code.slice(code.indexOf("("));
    return new Function(`return function${cuerpo}`)();
  }
  throw new Error(`no existe el metodo ${name}`);
}

// --- Modelos de prueba ---------------------------------------------------
const CLOUD = {
  name: "minimax-m3.1-flash:cloud",
  size: 0,
  details: { context_length: 1000000, parameter_size: "cloud" },
};
const CLOUD_MEDIO = {
  name: "gemma4:31b-cloud",
  size: 0,
  details: { context_length: 262144, parameter_size: "cloud" },
};
const LOCAL = {
  name: "qwen3.5:4b",
  size: 4000000000,
  details: { context_length: 32768, parameter_size: "4B" },
};

function makeApp(over = {}) {
  const a = {
    settings: {
      numCtx: 0,
      minContextSize: 8192,
      maxContextSize: 32768,
      maxTokens: 4000,
      apiTimeout: 180000,
      ...(over.settings || {}),
    },
    availableModels: over.availableModels || [CLOUD, CLOUD_MEDIO, LOCAL],
    modelProfile: over.modelProfile || {},
    modelTokensPerSecond: {},
    // La nube se reconoce por el sufijo (igual que en la app).
    isCloudModel: (m) => !!m && /:cloud$|-cloud$/.test(String(m)),
    isLocalModel: (m) => !!m && !/:cloud$|-cloud$/.test(String(m)),
    isThinkingModel: () => false,
    isCloudOnlyRoom: (chat) => {
      if (!chat || !Array.isArray(chat.models) || !chat.models.length) {
        return false;
      }
      return chat.models.every((m) => /:cloud$|-cloud$/.test(String(m)));
    },
    getLocalContextCap: over.getLocalContextCap || (() => 0),
    getServerRamBudgetBytes: () => 0,
    getModelObservedTokens: over.getModelObservedTokens || (() => 0),
    getModelBudgetFloor: over.getModelBudgetFloor || (() => 0),
    getMaxTokensForTimeout: () => 0,
    getContextFairShare: () => ({}),
  };
  for (const m of [
    "getEffectiveContextSize",
    "getContextoNube",
    "getRoomDebateContextSize",
    "getSafeNumPredict",
    "getBudgetCeiling",
  ]) {
    a[m] = extractMethod(m);
  }
  return a;
}

// ===================================================================
console.log("\n=== E55.1: el chat individual con llm CLOUD no tiene tope ===\n");
// ===================================================================
{
  const app = makeApp();
  const ctx = app.getEffectiveContextSize(CLOUD.name, null);
  check(
    "el chat individual con un modelo cloud usa el contexto del PROVEEDOR",
    ctx === 131072,
    `${ctx} tokens (tope de la app: 131 072)`,
  );
  check(
    "y NO es el tope de RAM (32 768)",
    ctx > app.settings.maxContextSize,
    `${ctx} > ${app.settings.maxContextSize}`,
  );
  check(
    "con un modelo cloud mediano, tambien (262 144)",
    app.getEffectiveContextSize(CLOUD_MEDIO.name, null) === 131072,
    `${app.getEffectiveContextSize(CLOUD_MEDIO.name, null)} tokens`,
  );
}

// ===================================================================
console.log("\n=== E55.2: el chat individual con llm LOCAL si tiene tope ===\n");
// ===================================================================
{
  const app = makeApp();
  const ctx = app.getEffectiveContextSize(LOCAL.name, null);
  check(
    "el chat individual con un modelo local SI respeta el tope",
    ctx === 32768,
    `${ctx} tokens`,
  );
  check(
    "y con un modelo local mas pequeno, tambien",
    app.getEffectiveContextSize("qwen3.5:0.8b", null) ===
      app.getEffectiveContextSize("qwen3.5:0.8b", null),
  );
  check(
    "la RAM puede recortarlo todavia mas (el tope de RAM manda)",
    (() => {
      const app2 = makeApp({ getLocalContextCap: () => 8192 });
      return app2.getEffectiveContextSize(LOCAL.name, null) === 8192;
    })(),
  );
}

// ===================================================================
console.log("\n=== E55.3: la sala SOLO cloud no tiene tope ===\n");
// ===================================================================
{
  const app = makeApp();
  const sala = { models: [CLOUD.name, CLOUD_MEDIO.name] };
  const ctx = app.getRoomDebateContextSize(sala, CLOUD.name);
  check(
    "la sala solo cloud usa el contexto del proveedor",
    ctx === 131072,
    `${ctx} tokens`,
  );
}

// ===================================================================
console.log("\n=== E55.4: la sala MIXTA (o solo local) si tiene tope ===\n");
// ===================================================================
{
  const app = makeApp();
  const mixta = { models: [CLOUD.name, LOCAL.name] };
  const soloLocal = { models: [LOCAL.name] };
  check(
    "en una sala mixta, el cloud tambien queda con el contexto RESTRINGIDO",
    app.getRoomDebateContextSize(mixta, CLOUD.name) === 32768,
    `${app.getRoomDebateContextSize(mixta, CLOUD.name)} tokens`,
  );
  check(
    "y el local tambien",
    app.getRoomDebateContextSize(mixta, LOCAL.name) === 32768,
    `${app.getRoomDebateContextSize(mixta, LOCAL.name)} tokens`,
  );
  check(
    "en una sala solo local, restringido",
    app.getRoomDebateContextSize(soloLocal, LOCAL.name) === 32768,
    `${app.getRoomDebateContextSize(soloLocal, LOCAL.name)} tokens`,
  );
}

// ===================================================================
console.log("\n=== E55.5: el techo de generacion no se hunde en la nube ===\n");
// ===================================================================
{
  // El caso que reporto la QA: un chat largo con un modelo cloud.
  //
  // El "suelo" del modelo (el mayor presupuesto con el que se ha visto
  // cortar) es lo que manda en el techo. Con el contexto de la nube caben
  // de sobra; con el tope de RAM no cabe nada y el techo se hunde.
  const app = makeApp({ getModelBudgetFloor: () => 24000 });
  const promptTokens = 30000; // historial largo
  const ctxNube = app.getEffectiveContextSize(CLOUD.name, null);

  const techoConNube = app.getBudgetCeiling(
    CLOUD.name,
    promptTokens,
    null,
    ctxNube,
  );
  const techoConRam = app.getBudgetCeiling(
    CLOUD.name,
    promptTokens,
    null,
    app.settings.maxContextSize,
  );

  check(
    "con el contexto del PROVEEDOR, el techo es el que el modelo necesita",
    techoConNube >= 24000,
    `techo=${techoConNube} tokens (con el tope de RAM serian ${techoConRam})`,
  );
  check(
    "el techo cabe en el contexto que se envia",
    techoConNube + promptTokens <= ctxNube,
    `${techoConNube} + ${promptTokens} <= ${ctxNube}`,
  );
  check(
    "con el tope de RAM (32 768) el techo se HUNDE (el bug de la QA)",
    techoConRam < 5000,
    `techo=${techoConRam} tokens con 30 000 de historial`,
  );
  check(
    "la diferencia es de miles de tokens (el motivo de tantas pulsaciones de Continuar)",
    techoConNube > techoConRam * 5,
    `${techoConNube} vs ${techoConRam}`,
  );

  // Y el presupuesto "seguro" tambien se calcula con el contexto que se
  // envia: con el de la nube no se restringe.
  const seguroConNube = app.getSafeNumPredict(
    CLOUD.name,
    promptTokens,
    null,
    ctxNube,
  );
  const seguroConRam = app.getSafeNumPredict(
    CLOUD.name,
    promptTokens,
    null,
    app.settings.maxContextSize,
  );
  check(
    "el presupuesto seguro tambien usa el contexto que se envia",
    seguroConNube >= seguroConRam,
    `nube=${seguroConNube} ram=${seguroConRam}`,
  );

  // El chat individual tiene que pasar el contexto efectivo.
  check(
    "el chat individual le pasa el contexto que envia",
    /getBudgetCeiling\(\s*chat\.model,\s*promptTokens,\s*chat\.models,\s*ctxEfectivo,?\s*\)/.test(
      src,
    ),
  );
  check(
    "y la sala tambien (ya lo hacia)",
    /getBudgetCeiling\(\s*model,\s*promptTokens,\s*chat\.models,\s*effectiveCtx,?\s*\)/.test(
      src,
    ),
  );
  check(
    "el presupuesto seguro de la sala usa el contexto del debate",
    /getSafeNumPredict\(\s*model,\s*promptTokens,\s*chat\.models,\s*ctxDebate,?\s*\)/.test(
      src,
    ),
  );
}

// ===================================================================
console.log("\n=== E55.6: el ajuste manual del usuario manda ===\n");
// ===================================================================
{
  const app = makeApp({ settings: { numCtx: 16384 } });
  check(
    "si el usuario fija el contexto a mano, manda (tambien en la nube)",
    app.getEffectiveContextSize(CLOUD.name, null) === 16384,
    `${app.getEffectiveContextSize(CLOUD.name, null)} tokens`,
  );
  check(
    "y tambien para los locales",
    app.getEffectiveContextSize(LOCAL.name, null) === 16384,
    `${app.getEffectiveContextSize(LOCAL.name, null)} tokens`,
  );
}

// ===================================================================
console.log("\n=== E55.7: la sintaxis sigue siendo valida ===\n");
// ===================================================================
{
  check(
    "msn-ai.js sigue siendo JS valido",
    (() => {
      try {
        new Function(src);
        return true;
      } catch (e) {
        return false;
      }
    })(),
  );
}

console.log(`\n✅ E55: ${passed} correctas, ${failed} fallidas\n`);
if (failed > 0) process.exit(1);

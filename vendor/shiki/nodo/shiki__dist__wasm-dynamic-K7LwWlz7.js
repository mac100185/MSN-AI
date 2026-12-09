import { warnDeprecated } from './@shikijs__core__dist__index.mjs';

const getWasmInlined = async (info) => {
  warnDeprecated('`getWasmInlined` is deprecated. Use `import("./shiki__dist__wasm.mjs")` instead.');
  return import('./shiki__dist__wasm.mjs').then((wasm) => wasm.default(info));
};

export { getWasmInlined as g };

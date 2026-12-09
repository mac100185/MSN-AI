import { bundledLanguages } from './shiki__dist__langs.mjs';
export { bundledLanguagesAlias, bundledLanguagesBase, bundledLanguagesInfo } from './shiki__dist__langs.mjs';
import { bundledThemes } from './shiki__dist__themes.mjs';
export { bundledThemesInfo } from './shiki__dist__themes.mjs';
export { g as getWasmInlined } from './shiki__dist__wasm-dynamic-K7LwWlz7.js';
import { createdBundledHighlighter, createSingletonShorthands, warnDeprecated } from './@shikijs__core__dist__index.mjs';
export * from './@shikijs__core__dist__index.mjs';
import { createOnigurumaEngine } from './@shikijs__engine-oniguruma__dist__index.mjs';

const createHighlighter = /* @__PURE__ */ createdBundledHighlighter({
  langs: bundledLanguages,
  themes: bundledThemes,
  engine: () => createOnigurumaEngine(import('./shiki__dist__wasm.mjs'))
});
const {
  codeToHtml,
  codeToHast,
  codeToTokens,
  codeToTokensBase,
  codeToTokensWithThemes,
  getSingletonHighlighter,
  getLastGrammarState
} = /* @__PURE__ */ createSingletonShorthands(
  createHighlighter
);
const getHighlighter = (options) => {
  warnDeprecated("`getHighlighter` is deprecated. Use `createHighlighter` or `getSingletonHighlighter` instead.");
  return createHighlighter(options);
};

export { bundledLanguages, bundledThemes, codeToHast, codeToHtml, codeToTokens, codeToTokensBase, codeToTokensWithThemes, createHighlighter, getHighlighter, getLastGrammarState, getSingletonHighlighter };

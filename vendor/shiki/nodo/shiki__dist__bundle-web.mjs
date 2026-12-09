import { bundledThemes } from './shiki__dist__themes.mjs';
export { bundledThemesInfo } from './shiki__dist__themes.mjs';
export { g as getWasmInlined } from './shiki__dist__wasm-dynamic-K7LwWlz7.js';
import { createdBundledHighlighter, createSingletonShorthands, warnDeprecated } from './@shikijs__core__dist__index.mjs';
export * from './@shikijs__core__dist__index.mjs';
import { createOnigurumaEngine } from './@shikijs__engine-oniguruma__dist__index.mjs';

const bundledLanguagesInfo = [
  {
    "id": "angular-html",
    "name": "Angular HTML",
    "import": () => import('./@shikijs__langs__dist__angular-html.mjs')
  },
  {
    "id": "angular-ts",
    "name": "Angular TypeScript",
    "import": () => import('@shikijs/langs/angular-ts')
  },
  {
    "id": "astro",
    "name": "Astro",
    "import": () => import('./@shikijs__langs__dist__astro.mjs')
  },
  {
    "id": "blade",
    "name": "Blade",
    "import": () => import('@shikijs/langs/blade')
  },
  {
    "id": "c",
    "name": "C",
    "import": () => import('./@shikijs__langs__dist__c.mjs')
  },
  {
    "id": "coffee",
    "name": "CoffeeScript",
    "aliases": [
      "coffeescript"
    ],
    "import": () => import('./@shikijs__langs__dist__coffee.mjs')
  },
  {
    "id": "cpp",
    "name": "C++",
    "aliases": [
      "c++"
    ],
    "import": () => import('./@shikijs__langs__dist__cpp.mjs')
  },
  {
    "id": "css",
    "name": "CSS",
    "import": () => import('./@shikijs__langs__dist__css.mjs')
  },
  {
    "id": "glsl",
    "name": "GLSL",
    "import": () => import('./@shikijs__langs__dist__glsl.mjs')
  },
  {
    "id": "graphql",
    "name": "GraphQL",
    "aliases": [
      "gql"
    ],
    "import": () => import('./@shikijs__langs__dist__graphql.mjs')
  },
  {
    "id": "haml",
    "name": "Ruby Haml",
    "import": () => import('./@shikijs__langs__dist__haml.mjs')
  },
  {
    "id": "handlebars",
    "name": "Handlebars",
    "aliases": [
      "hbs"
    ],
    "import": () => import('./@shikijs__langs__dist__handlebars.mjs')
  },
  {
    "id": "html",
    "name": "HTML",
    "import": () => import('./@shikijs__langs__dist__html.mjs')
  },
  {
    "id": "html-derivative",
    "name": "HTML (Derivative)",
    "import": () => import('./@shikijs__langs__dist__html-derivative.mjs')
  },
  {
    "id": "http",
    "name": "HTTP",
    "import": () => import('./@shikijs__langs__dist__http.mjs')
  },
  {
    "id": "imba",
    "name": "Imba",
    "import": () => import('@shikijs/langs/imba')
  },
  {
    "id": "java",
    "name": "Java",
    "import": () => import('./@shikijs__langs__dist__java.mjs')
  },
  {
    "id": "javascript",
    "name": "JavaScript",
    "aliases": [
      "js"
    ],
    "import": () => import('./@shikijs__langs__dist__javascript.mjs')
  },
  {
    "id": "jinja",
    "name": "Jinja",
    "import": () => import('./@shikijs__langs__dist__jinja.mjs')
  },
  {
    "id": "jison",
    "name": "Jison",
    "import": () => import('@shikijs/langs/jison')
  },
  {
    "id": "json",
    "name": "JSON",
    "import": () => import('./@shikijs__langs__dist__json.mjs')
  },
  {
    "id": "json5",
    "name": "JSON5",
    "import": () => import('./@shikijs__langs__dist__json5.mjs')
  },
  {
    "id": "jsonc",
    "name": "JSON with Comments",
    "import": () => import('./@shikijs__langs__dist__jsonc.mjs')
  },
  {
    "id": "jsonl",
    "name": "JSON Lines",
    "import": () => import('@shikijs/langs/jsonl')
  },
  {
    "id": "jsx",
    "name": "JSX",
    "import": () => import('./@shikijs__langs__dist__jsx.mjs')
  },
  {
    "id": "julia",
    "name": "Julia",
    "aliases": [
      "jl"
    ],
    "import": () => import('./@shikijs__langs__dist__julia.mjs')
  },
  {
    "id": "less",
    "name": "Less",
    "import": () => import('./@shikijs__langs__dist__less.mjs')
  },
  {
    "id": "markdown",
    "name": "Markdown",
    "aliases": [
      "md"
    ],
    "import": () => import('./@shikijs__langs__dist__markdown.mjs')
  },
  {
    "id": "marko",
    "name": "Marko",
    "import": () => import('@shikijs/langs/marko')
  },
  {
    "id": "mdc",
    "name": "MDC",
    "import": () => import('@shikijs/langs/mdc')
  },
  {
    "id": "mdx",
    "name": "MDX",
    "import": () => import('@shikijs/langs/mdx')
  },
  {
    "id": "php",
    "name": "PHP",
    "import": () => import('./@shikijs__langs__dist__php.mjs')
  },
  {
    "id": "postcss",
    "name": "PostCSS",
    "import": () => import('./@shikijs__langs__dist__postcss.mjs')
  },
  {
    "id": "pug",
    "name": "Pug",
    "aliases": [
      "jade"
    ],
    "import": () => import('./@shikijs__langs__dist__pug.mjs')
  },
  {
    "id": "python",
    "name": "Python",
    "aliases": [
      "py"
    ],
    "import": () => import('./@shikijs__langs__dist__python.mjs')
  },
  {
    "id": "r",
    "name": "R",
    "import": () => import('./@shikijs__langs__dist__r.mjs')
  },
  {
    "id": "regexp",
    "name": "RegExp",
    "aliases": [
      "regex"
    ],
    "import": () => import('./@shikijs__langs__dist__regexp.mjs')
  },
  {
    "id": "sass",
    "name": "Sass",
    "import": () => import('./@shikijs__langs__dist__sass.mjs')
  },
  {
    "id": "scss",
    "name": "SCSS",
    "import": () => import('./@shikijs__langs__dist__scss.mjs')
  },
  {
    "id": "shellscript",
    "name": "Shell",
    "aliases": [
      "bash",
      "sh",
      "shell",
      "zsh"
    ],
    "import": () => import('./@shikijs__langs__dist__shellscript.mjs')
  },
  {
    "id": "sql",
    "name": "SQL",
    "import": () => import('./@shikijs__langs__dist__sql.mjs')
  },
  {
    "id": "stylus",
    "name": "Stylus",
    "aliases": [
      "styl"
    ],
    "import": () => import('./@shikijs__langs__dist__stylus.mjs')
  },
  {
    "id": "svelte",
    "name": "Svelte",
    "import": () => import('./@shikijs__langs__dist__svelte.mjs')
  },
  {
    "id": "ts-tags",
    "name": "TypeScript with Tags",
    "aliases": [
      "lit"
    ],
    "import": () => import('./@shikijs__langs__dist__ts-tags.mjs')
  },
  {
    "id": "tsx",
    "name": "TSX",
    "import": () => import('./@shikijs__langs__dist__tsx.mjs')
  },
  {
    "id": "typescript",
    "name": "TypeScript",
    "aliases": [
      "ts"
    ],
    "import": () => import('./@shikijs__langs__dist__typescript.mjs')
  },
  {
    "id": "vue",
    "name": "Vue",
    "import": () => import('./@shikijs__langs__dist__vue.mjs')
  },
  {
    "id": "vue-html",
    "name": "Vue HTML",
    "import": () => import('./@shikijs__langs__dist__vue-html.mjs')
  },
  {
    "id": "wasm",
    "name": "WebAssembly",
    "import": () => import('@shikijs/langs/wasm')
  },
  {
    "id": "wgsl",
    "name": "WGSL",
    "import": () => import('./@shikijs__langs__dist__wgsl.mjs')
  },
  {
    "id": "xml",
    "name": "XML",
    "import": () => import('./@shikijs__langs__dist__xml.mjs')
  },
  {
    "id": "yaml",
    "name": "YAML",
    "aliases": [
      "yml"
    ],
    "import": () => import('./@shikijs__langs__dist__yaml.mjs')
  }
];
const bundledLanguagesBase = Object.fromEntries(bundledLanguagesInfo.map((i) => [i.id, i.import]));
const bundledLanguagesAlias = Object.fromEntries(bundledLanguagesInfo.flatMap((i) => i.aliases?.map((a) => [a, i.import]) || []));
const bundledLanguages = {
  ...bundledLanguagesBase,
  ...bundledLanguagesAlias
};

const createHighlighter = /* @__PURE__ */ createdBundledHighlighter({
  langs: bundledLanguages,
  themes: bundledThemes,
  engine: () => createOnigurumaEngine(import('./shiki__dist__wasm.mjs'))
});
const {
  codeToHtml,
  codeToHast,
  codeToTokensBase,
  codeToTokens,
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

export { bundledLanguages, bundledLanguagesAlias, bundledLanguagesBase, bundledLanguagesInfo, bundledThemes, codeToHast, codeToHtml, codeToTokens, codeToTokensBase, codeToTokensWithThemes, createHighlighter, getHighlighter, getLastGrammarState, getSingletonHighlighter };

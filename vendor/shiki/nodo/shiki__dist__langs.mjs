const bundledLanguagesInfo = [
  {
    "id": "abap",
    "name": "ABAP",
    "import": () => import('./@shikijs__langs__dist__abap.mjs')
  },
  {
    "id": "actionscript-3",
    "name": "ActionScript",
    "import": () => import('@shikijs/langs/actionscript-3')
  },
  {
    "id": "ada",
    "name": "Ada",
    "import": () => import('./@shikijs__langs__dist__ada.mjs')
  },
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
    "id": "apache",
    "name": "Apache Conf",
    "import": () => import('./@shikijs__langs__dist__apache.mjs')
  },
  {
    "id": "apex",
    "name": "Apex",
    "import": () => import('./@shikijs__langs__dist__apex.mjs')
  },
  {
    "id": "apl",
    "name": "APL",
    "import": () => import('@shikijs/langs/apl')
  },
  {
    "id": "applescript",
    "name": "AppleScript",
    "import": () => import('@shikijs/langs/applescript')
  },
  {
    "id": "ara",
    "name": "Ara",
    "import": () => import('@shikijs/langs/ara')
  },
  {
    "id": "asciidoc",
    "name": "AsciiDoc",
    "aliases": [
      "adoc"
    ],
    "import": () => import('./@shikijs__langs__dist__asciidoc.mjs')
  },
  {
    "id": "asm",
    "name": "Assembly",
    "import": () => import('./@shikijs__langs__dist__asm.mjs')
  },
  {
    "id": "astro",
    "name": "Astro",
    "import": () => import('./@shikijs__langs__dist__astro.mjs')
  },
  {
    "id": "awk",
    "name": "AWK",
    "import": () => import('./@shikijs__langs__dist__awk.mjs')
  },
  {
    "id": "ballerina",
    "name": "Ballerina",
    "import": () => import('@shikijs/langs/ballerina')
  },
  {
    "id": "bat",
    "name": "Batch File",
    "aliases": [
      "batch"
    ],
    "import": () => import('./@shikijs__langs__dist__bat.mjs')
  },
  {
    "id": "beancount",
    "name": "Beancount",
    "import": () => import('@shikijs/langs/beancount')
  },
  {
    "id": "berry",
    "name": "Berry",
    "aliases": [
      "be"
    ],
    "import": () => import('./@shikijs__langs__dist__berry.mjs')
  },
  {
    "id": "bibtex",
    "name": "BibTeX",
    "import": () => import('./@shikijs__langs__dist__bibtex.mjs')
  },
  {
    "id": "bicep",
    "name": "Bicep",
    "import": () => import('@shikijs/langs/bicep')
  },
  {
    "id": "blade",
    "name": "Blade",
    "import": () => import('@shikijs/langs/blade')
  },
  {
    "id": "bsl",
    "name": "1C (Enterprise)",
    "aliases": [
      "1c"
    ],
    "import": () => import('./@shikijs__langs__dist__bsl.mjs')
  },
  {
    "id": "c",
    "name": "C",
    "import": () => import('./@shikijs__langs__dist__c.mjs')
  },
  {
    "id": "cadence",
    "name": "Cadence",
    "aliases": [
      "cdc"
    ],
    "import": () => import('./@shikijs__langs__dist__cadence.mjs')
  },
  {
    "id": "cairo",
    "name": "Cairo",
    "import": () => import('@shikijs/langs/cairo')
  },
  {
    "id": "clarity",
    "name": "Clarity",
    "import": () => import('@shikijs/langs/clarity')
  },
  {
    "id": "clojure",
    "name": "Clojure",
    "aliases": [
      "clj"
    ],
    "import": () => import('./@shikijs__langs__dist__clojure.mjs')
  },
  {
    "id": "cmake",
    "name": "CMake",
    "import": () => import('./@shikijs__langs__dist__cmake.mjs')
  },
  {
    "id": "cobol",
    "name": "COBOL",
    "import": () => import('./@shikijs__langs__dist__cobol.mjs')
  },
  {
    "id": "codeowners",
    "name": "CODEOWNERS",
    "import": () => import('@shikijs/langs/codeowners')
  },
  {
    "id": "codeql",
    "name": "CodeQL",
    "aliases": [
      "ql"
    ],
    "import": () => import('./@shikijs__langs__dist__codeql.mjs')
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
    "id": "common-lisp",
    "name": "Common Lisp",
    "aliases": [
      "lisp"
    ],
    "import": () => import('./@shikijs__langs__dist__common-lisp.mjs')
  },
  {
    "id": "coq",
    "name": "Coq",
    "import": () => import('@shikijs/langs/coq')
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
    "id": "crystal",
    "name": "Crystal",
    "import": () => import('./@shikijs__langs__dist__crystal.mjs')
  },
  {
    "id": "csharp",
    "name": "C#",
    "aliases": [
      "c#",
      "cs"
    ],
    "import": () => import('./@shikijs__langs__dist__csharp.mjs')
  },
  {
    "id": "css",
    "name": "CSS",
    "import": () => import('./@shikijs__langs__dist__css.mjs')
  },
  {
    "id": "csv",
    "name": "CSV",
    "import": () => import('./@shikijs__langs__dist__csv.mjs')
  },
  {
    "id": "cue",
    "name": "CUE",
    "import": () => import('@shikijs/langs/cue')
  },
  {
    "id": "cypher",
    "name": "Cypher",
    "aliases": [
      "cql"
    ],
    "import": () => import('./@shikijs__langs__dist__cypher.mjs')
  },
  {
    "id": "d",
    "name": "D",
    "import": () => import('@shikijs/langs/d')
  },
  {
    "id": "dart",
    "name": "Dart",
    "import": () => import('./@shikijs__langs__dist__dart.mjs')
  },
  {
    "id": "dax",
    "name": "DAX",
    "import": () => import('@shikijs/langs/dax')
  },
  {
    "id": "desktop",
    "name": "Desktop",
    "import": () => import('@shikijs/langs/desktop')
  },
  {
    "id": "diff",
    "name": "Diff",
    "import": () => import('./@shikijs__langs__dist__diff.mjs')
  },
  {
    "id": "docker",
    "name": "Dockerfile",
    "aliases": [
      "dockerfile"
    ],
    "import": () => import('./@shikijs__langs__dist__docker.mjs')
  },
  {
    "id": "dotenv",
    "name": "dotEnv",
    "import": () => import('./@shikijs__langs__dist__dotenv.mjs')
  },
  {
    "id": "dream-maker",
    "name": "Dream Maker",
    "import": () => import('@shikijs/langs/dream-maker')
  },
  {
    "id": "edge",
    "name": "Edge",
    "import": () => import('@shikijs/langs/edge')
  },
  {
    "id": "elixir",
    "name": "Elixir",
    "import": () => import('./@shikijs__langs__dist__elixir.mjs')
  },
  {
    "id": "elm",
    "name": "Elm",
    "import": () => import('./@shikijs__langs__dist__elm.mjs')
  },
  {
    "id": "emacs-lisp",
    "name": "Emacs Lisp",
    "aliases": [
      "elisp"
    ],
    "import": () => import('./@shikijs__langs__dist__emacs-lisp.mjs')
  },
  {
    "id": "erb",
    "name": "ERB",
    "import": () => import('./@shikijs__langs__dist__erb.mjs')
  },
  {
    "id": "erlang",
    "name": "Erlang",
    "aliases": [
      "erl"
    ],
    "import": () => import('./@shikijs__langs__dist__erlang.mjs')
  },
  {
    "id": "fennel",
    "name": "Fennel",
    "import": () => import('@shikijs/langs/fennel')
  },
  {
    "id": "fish",
    "name": "Fish",
    "import": () => import('./@shikijs__langs__dist__fish.mjs')
  },
  {
    "id": "fluent",
    "name": "Fluent",
    "aliases": [
      "ftl"
    ],
    "import": () => import('./@shikijs__langs__dist__fluent.mjs')
  },
  {
    "id": "fortran-fixed-form",
    "name": "Fortran (Fixed Form)",
    "aliases": [
      "f",
      "for",
      "f77"
    ],
    "import": () => import('./@shikijs__langs__dist__fortran-fixed-form.mjs')
  },
  {
    "id": "fortran-free-form",
    "name": "Fortran (Free Form)",
    "aliases": [
      "f90",
      "f95",
      "f03",
      "f08",
      "f18"
    ],
    "import": () => import('./@shikijs__langs__dist__fortran-free-form.mjs')
  },
  {
    "id": "fsharp",
    "name": "F#",
    "aliases": [
      "f#",
      "fs"
    ],
    "import": () => import('./@shikijs__langs__dist__fsharp.mjs')
  },
  {
    "id": "gdresource",
    "name": "GDResource",
    "import": () => import('@shikijs/langs/gdresource')
  },
  {
    "id": "gdscript",
    "name": "GDScript",
    "import": () => import('./@shikijs__langs__dist__gdscript.mjs')
  },
  {
    "id": "gdshader",
    "name": "GDShader",
    "import": () => import('./@shikijs__langs__dist__gdshader.mjs')
  },
  {
    "id": "genie",
    "name": "Genie",
    "import": () => import('@shikijs/langs/genie')
  },
  {
    "id": "gherkin",
    "name": "Gherkin",
    "import": () => import('@shikijs/langs/gherkin')
  },
  {
    "id": "git-commit",
    "name": "Git Commit Message",
    "import": () => import('./@shikijs__langs__dist__git-commit.mjs')
  },
  {
    "id": "git-rebase",
    "name": "Git Rebase Message",
    "import": () => import('./@shikijs__langs__dist__git-rebase.mjs')
  },
  {
    "id": "gleam",
    "name": "Gleam",
    "import": () => import('./@shikijs__langs__dist__gleam.mjs')
  },
  {
    "id": "glimmer-js",
    "name": "Glimmer JS",
    "aliases": [
      "gjs"
    ],
    "import": () => import('./@shikijs__langs__dist__glimmer-js.mjs')
  },
  {
    "id": "glimmer-ts",
    "name": "Glimmer TS",
    "aliases": [
      "gts"
    ],
    "import": () => import('./@shikijs__langs__dist__glimmer-ts.mjs')
  },
  {
    "id": "glsl",
    "name": "GLSL",
    "import": () => import('./@shikijs__langs__dist__glsl.mjs')
  },
  {
    "id": "gnuplot",
    "name": "Gnuplot",
    "import": () => import('@shikijs/langs/gnuplot')
  },
  {
    "id": "go",
    "name": "Go",
    "import": () => import('./@shikijs__langs__dist__go.mjs')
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
    "id": "groovy",
    "name": "Groovy",
    "import": () => import('./@shikijs__langs__dist__groovy.mjs')
  },
  {
    "id": "hack",
    "name": "Hack",
    "import": () => import('@shikijs/langs/hack')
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
    "id": "haskell",
    "name": "Haskell",
    "aliases": [
      "hs"
    ],
    "import": () => import('./@shikijs__langs__dist__haskell.mjs')
  },
  {
    "id": "haxe",
    "name": "Haxe",
    "import": () => import('./@shikijs__langs__dist__haxe.mjs')
  },
  {
    "id": "hcl",
    "name": "HashiCorp HCL",
    "import": () => import('./@shikijs__langs__dist__hcl.mjs')
  },
  {
    "id": "hjson",
    "name": "Hjson",
    "import": () => import('@shikijs/langs/hjson')
  },
  {
    "id": "hlsl",
    "name": "HLSL",
    "import": () => import('./@shikijs__langs__dist__hlsl.mjs')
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
    "id": "hxml",
    "name": "HXML",
    "import": () => import('@shikijs/langs/hxml')
  },
  {
    "id": "hy",
    "name": "Hy",
    "import": () => import('./@shikijs__langs__dist__hy.mjs')
  },
  {
    "id": "imba",
    "name": "Imba",
    "import": () => import('@shikijs/langs/imba')
  },
  {
    "id": "ini",
    "name": "INI",
    "aliases": [
      "properties"
    ],
    "import": () => import('./@shikijs__langs__dist__ini.mjs')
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
    "id": "jsonnet",
    "name": "Jsonnet",
    "import": () => import('@shikijs/langs/jsonnet')
  },
  {
    "id": "jssm",
    "name": "JSSM",
    "aliases": [
      "fsl"
    ],
    "import": () => import('./@shikijs__langs__dist__jssm.mjs')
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
    "id": "kotlin",
    "name": "Kotlin",
    "aliases": [
      "kt",
      "kts"
    ],
    "import": () => import('./@shikijs__langs__dist__kotlin.mjs')
  },
  {
    "id": "kusto",
    "name": "Kusto",
    "aliases": [
      "kql"
    ],
    "import": () => import('./@shikijs__langs__dist__kusto.mjs')
  },
  {
    "id": "latex",
    "name": "LaTeX",
    "import": () => import('./@shikijs__langs__dist__latex.mjs')
  },
  {
    "id": "lean",
    "name": "Lean 4",
    "aliases": [
      "lean4"
    ],
    "import": () => import('./@shikijs__langs__dist__lean.mjs')
  },
  {
    "id": "less",
    "name": "Less",
    "import": () => import('./@shikijs__langs__dist__less.mjs')
  },
  {
    "id": "liquid",
    "name": "Liquid",
    "import": () => import('./@shikijs__langs__dist__liquid.mjs')
  },
  {
    "id": "log",
    "name": "Log file",
    "import": () => import('./@shikijs__langs__dist__log.mjs')
  },
  {
    "id": "logo",
    "name": "Logo",
    "import": () => import('@shikijs/langs/logo')
  },
  {
    "id": "lua",
    "name": "Lua",
    "import": () => import('./@shikijs__langs__dist__lua.mjs')
  },
  {
    "id": "luau",
    "name": "Luau",
    "import": () => import('@shikijs/langs/luau')
  },
  {
    "id": "make",
    "name": "Makefile",
    "aliases": [
      "makefile"
    ],
    "import": () => import('./@shikijs__langs__dist__make.mjs')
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
    "id": "matlab",
    "name": "MATLAB",
    "import": () => import('./@shikijs__langs__dist__matlab.mjs')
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
    "id": "mermaid",
    "name": "Mermaid",
    "aliases": [
      "mmd"
    ],
    "import": () => import('./@shikijs__langs__dist__mermaid.mjs')
  },
  {
    "id": "mipsasm",
    "name": "MIPS Assembly",
    "aliases": [
      "mips"
    ],
    "import": () => import('./@shikijs__langs__dist__mipsasm.mjs')
  },
  {
    "id": "mojo",
    "name": "Mojo",
    "import": () => import('@shikijs/langs/mojo')
  },
  {
    "id": "move",
    "name": "Move",
    "import": () => import('@shikijs/langs/move')
  },
  {
    "id": "narrat",
    "name": "Narrat Language",
    "aliases": [
      "nar"
    ],
    "import": () => import('./@shikijs__langs__dist__narrat.mjs')
  },
  {
    "id": "nextflow",
    "name": "Nextflow",
    "aliases": [
      "nf"
    ],
    "import": () => import('./@shikijs__langs__dist__nextflow.mjs')
  },
  {
    "id": "nginx",
    "name": "Nginx",
    "import": () => import('./@shikijs__langs__dist__nginx.mjs')
  },
  {
    "id": "nim",
    "name": "Nim",
    "import": () => import('./@shikijs__langs__dist__nim.mjs')
  },
  {
    "id": "nix",
    "name": "Nix",
    "import": () => import('./@shikijs__langs__dist__nix.mjs')
  },
  {
    "id": "nushell",
    "name": "nushell",
    "aliases": [
      "nu"
    ],
    "import": () => import('./@shikijs__langs__dist__nushell.mjs')
  },
  {
    "id": "objective-c",
    "name": "Objective-C",
    "aliases": [
      "objc"
    ],
    "import": () => import('./@shikijs__langs__dist__objective-c.mjs')
  },
  {
    "id": "objective-cpp",
    "name": "Objective-C++",
    "import": () => import('@shikijs/langs/objective-cpp')
  },
  {
    "id": "ocaml",
    "name": "OCaml",
    "import": () => import('./@shikijs__langs__dist__ocaml.mjs')
  },
  {
    "id": "pascal",
    "name": "Pascal",
    "import": () => import('./@shikijs__langs__dist__pascal.mjs')
  },
  {
    "id": "perl",
    "name": "Perl",
    "import": () => import('./@shikijs__langs__dist__perl.mjs')
  },
  {
    "id": "php",
    "name": "PHP",
    "import": () => import('./@shikijs__langs__dist__php.mjs')
  },
  {
    "id": "plsql",
    "name": "PL/SQL",
    "import": () => import('@shikijs/langs/plsql')
  },
  {
    "id": "po",
    "name": "Gettext PO",
    "aliases": [
      "pot",
      "potx"
    ],
    "import": () => import('./@shikijs__langs__dist__po.mjs')
  },
  {
    "id": "polar",
    "name": "Polar",
    "import": () => import('@shikijs/langs/polar')
  },
  {
    "id": "postcss",
    "name": "PostCSS",
    "import": () => import('./@shikijs__langs__dist__postcss.mjs')
  },
  {
    "id": "powerquery",
    "name": "PowerQuery",
    "import": () => import('@shikijs/langs/powerquery')
  },
  {
    "id": "powershell",
    "name": "PowerShell",
    "aliases": [
      "ps",
      "ps1"
    ],
    "import": () => import('./@shikijs__langs__dist__powershell.mjs')
  },
  {
    "id": "prisma",
    "name": "Prisma",
    "import": () => import('@shikijs/langs/prisma')
  },
  {
    "id": "prolog",
    "name": "Prolog",
    "import": () => import('./@shikijs__langs__dist__prolog.mjs')
  },
  {
    "id": "proto",
    "name": "Protocol Buffer 3",
    "aliases": [
      "protobuf"
    ],
    "import": () => import('./@shikijs__langs__dist__proto.mjs')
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
    "id": "puppet",
    "name": "Puppet",
    "import": () => import('@shikijs/langs/puppet')
  },
  {
    "id": "purescript",
    "name": "PureScript",
    "import": () => import('@shikijs/langs/purescript')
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
    "id": "qml",
    "name": "QML",
    "import": () => import('@shikijs/langs/qml')
  },
  {
    "id": "qmldir",
    "name": "QML Directory",
    "import": () => import('@shikijs/langs/qmldir')
  },
  {
    "id": "qss",
    "name": "Qt Style Sheets",
    "import": () => import('@shikijs/langs/qss')
  },
  {
    "id": "r",
    "name": "R",
    "import": () => import('./@shikijs__langs__dist__r.mjs')
  },
  {
    "id": "racket",
    "name": "Racket",
    "import": () => import('./@shikijs__langs__dist__racket.mjs')
  },
  {
    "id": "raku",
    "name": "Raku",
    "aliases": [
      "perl6"
    ],
    "import": () => import('./@shikijs__langs__dist__raku.mjs')
  },
  {
    "id": "razor",
    "name": "ASP.NET Razor",
    "import": () => import('@shikijs/langs/razor')
  },
  {
    "id": "reg",
    "name": "Windows Registry Script",
    "import": () => import('@shikijs/langs/reg')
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
    "id": "rel",
    "name": "Rel",
    "import": () => import('@shikijs/langs/rel')
  },
  {
    "id": "riscv",
    "name": "RISC-V",
    "import": () => import('@shikijs/langs/riscv')
  },
  {
    "id": "rst",
    "name": "reStructuredText",
    "import": () => import('./@shikijs__langs__dist__rst.mjs')
  },
  {
    "id": "ruby",
    "name": "Ruby",
    "aliases": [
      "rb"
    ],
    "import": () => import('./@shikijs__langs__dist__ruby.mjs')
  },
  {
    "id": "rust",
    "name": "Rust",
    "aliases": [
      "rs"
    ],
    "import": () => import('./@shikijs__langs__dist__rust.mjs')
  },
  {
    "id": "sas",
    "name": "SAS",
    "import": () => import('@shikijs/langs/sas')
  },
  {
    "id": "sass",
    "name": "Sass",
    "import": () => import('./@shikijs__langs__dist__sass.mjs')
  },
  {
    "id": "scala",
    "name": "Scala",
    "import": () => import('./@shikijs__langs__dist__scala.mjs')
  },
  {
    "id": "scheme",
    "name": "Scheme",
    "import": () => import('./@shikijs__langs__dist__scheme.mjs')
  },
  {
    "id": "scss",
    "name": "SCSS",
    "import": () => import('./@shikijs__langs__dist__scss.mjs')
  },
  {
    "id": "sdbl",
    "name": "1C (Query)",
    "aliases": [
      "1c-query"
    ],
    "import": () => import('./@shikijs__langs__dist__sdbl.mjs')
  },
  {
    "id": "shaderlab",
    "name": "ShaderLab",
    "aliases": [
      "shader"
    ],
    "import": () => import('./@shikijs__langs__dist__shaderlab.mjs')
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
    "id": "shellsession",
    "name": "Shell Session",
    "aliases": [
      "console"
    ],
    "import": () => import('./@shikijs__langs__dist__shellsession.mjs')
  },
  {
    "id": "smalltalk",
    "name": "Smalltalk",
    "import": () => import('@shikijs/langs/smalltalk')
  },
  {
    "id": "solidity",
    "name": "Solidity",
    "import": () => import('./@shikijs__langs__dist__solidity.mjs')
  },
  {
    "id": "soy",
    "name": "Closure Templates",
    "aliases": [
      "closure-templates"
    ],
    "import": () => import('./@shikijs__langs__dist__soy.mjs')
  },
  {
    "id": "sparql",
    "name": "SPARQL",
    "import": () => import('@shikijs/langs/sparql')
  },
  {
    "id": "splunk",
    "name": "Splunk Query Language",
    "aliases": [
      "spl"
    ],
    "import": () => import('./@shikijs__langs__dist__splunk.mjs')
  },
  {
    "id": "sql",
    "name": "SQL",
    "import": () => import('./@shikijs__langs__dist__sql.mjs')
  },
  {
    "id": "ssh-config",
    "name": "SSH Config",
    "import": () => import('@shikijs/langs/ssh-config')
  },
  {
    "id": "stata",
    "name": "Stata",
    "import": () => import('@shikijs/langs/stata')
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
    "id": "swift",
    "name": "Swift",
    "import": () => import('./@shikijs__langs__dist__swift.mjs')
  },
  {
    "id": "system-verilog",
    "name": "SystemVerilog",
    "import": () => import('./@shikijs__langs__dist__system-verilog.mjs')
  },
  {
    "id": "systemd",
    "name": "Systemd Units",
    "import": () => import('@shikijs/langs/systemd')
  },
  {
    "id": "talonscript",
    "name": "TalonScript",
    "aliases": [
      "talon"
    ],
    "import": () => import('./@shikijs__langs__dist__talonscript.mjs')
  },
  {
    "id": "tasl",
    "name": "Tasl",
    "import": () => import('@shikijs/langs/tasl')
  },
  {
    "id": "tcl",
    "name": "Tcl",
    "import": () => import('./@shikijs__langs__dist__tcl.mjs')
  },
  {
    "id": "templ",
    "name": "Templ",
    "import": () => import('@shikijs/langs/templ')
  },
  {
    "id": "terraform",
    "name": "Terraform",
    "aliases": [
      "tf",
      "tfvars"
    ],
    "import": () => import('./@shikijs__langs__dist__terraform.mjs')
  },
  {
    "id": "tex",
    "name": "TeX",
    "import": () => import('./@shikijs__langs__dist__tex.mjs')
  },
  {
    "id": "toml",
    "name": "TOML",
    "import": () => import('./@shikijs__langs__dist__toml.mjs')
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
    "id": "tsv",
    "name": "TSV",
    "import": () => import('./@shikijs__langs__dist__tsv.mjs')
  },
  {
    "id": "tsx",
    "name": "TSX",
    "import": () => import('./@shikijs__langs__dist__tsx.mjs')
  },
  {
    "id": "turtle",
    "name": "Turtle",
    "import": () => import('./@shikijs__langs__dist__turtle.mjs')
  },
  {
    "id": "twig",
    "name": "Twig",
    "import": () => import('./@shikijs__langs__dist__twig.mjs')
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
    "id": "typespec",
    "name": "TypeSpec",
    "aliases": [
      "tsp"
    ],
    "import": () => import('./@shikijs__langs__dist__typespec.mjs')
  },
  {
    "id": "typst",
    "name": "Typst",
    "aliases": [
      "typ"
    ],
    "import": () => import('./@shikijs__langs__dist__typst.mjs')
  },
  {
    "id": "v",
    "name": "V",
    "import": () => import('@shikijs/langs/v')
  },
  {
    "id": "vala",
    "name": "Vala",
    "import": () => import('@shikijs/langs/vala')
  },
  {
    "id": "vb",
    "name": "Visual Basic",
    "aliases": [
      "cmd"
    ],
    "import": () => import('./@shikijs__langs__dist__vb.mjs')
  },
  {
    "id": "verilog",
    "name": "Verilog",
    "import": () => import('./@shikijs__langs__dist__verilog.mjs')
  },
  {
    "id": "vhdl",
    "name": "VHDL",
    "import": () => import('./@shikijs__langs__dist__vhdl.mjs')
  },
  {
    "id": "viml",
    "name": "Vim Script",
    "aliases": [
      "vim",
      "vimscript"
    ],
    "import": () => import('./@shikijs__langs__dist__viml.mjs')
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
    "id": "vyper",
    "name": "Vyper",
    "aliases": [
      "vy"
    ],
    "import": () => import('./@shikijs__langs__dist__vyper.mjs')
  },
  {
    "id": "wasm",
    "name": "WebAssembly",
    "import": () => import('@shikijs/langs/wasm')
  },
  {
    "id": "wenyan",
    "name": "Wenyan",
    "aliases": [
      "\u6587\u8A00"
    ],
    "import": () => import('@shikijs/langs/wenyan')
  },
  {
    "id": "wgsl",
    "name": "WGSL",
    "import": () => import('./@shikijs__langs__dist__wgsl.mjs')
  },
  {
    "id": "wikitext",
    "name": "Wikitext",
    "aliases": [
      "mediawiki",
      "wiki"
    ],
    "import": () => import('./@shikijs__langs__dist__wikitext.mjs')
  },
  {
    "id": "wolfram",
    "name": "Wolfram",
    "aliases": [
      "wl"
    ],
    "import": () => import('./@shikijs__langs__dist__wolfram.mjs')
  },
  {
    "id": "xml",
    "name": "XML",
    "import": () => import('./@shikijs__langs__dist__xml.mjs')
  },
  {
    "id": "xsl",
    "name": "XSL",
    "import": () => import('@shikijs/langs/xsl')
  },
  {
    "id": "yaml",
    "name": "YAML",
    "aliases": [
      "yml"
    ],
    "import": () => import('./@shikijs__langs__dist__yaml.mjs')
  },
  {
    "id": "zenscript",
    "name": "ZenScript",
    "import": () => import('@shikijs/langs/zenscript')
  },
  {
    "id": "zig",
    "name": "Zig",
    "import": () => import('./@shikijs__langs__dist__zig.mjs')
  }
];
const bundledLanguagesBase = Object.fromEntries(bundledLanguagesInfo.map((i) => [i.id, i.import]));
const bundledLanguagesAlias = Object.fromEntries(bundledLanguagesInfo.flatMap((i) => i.aliases?.map((a) => [a, i.import]) || []));
const bundledLanguages = {
  ...bundledLanguagesBase,
  ...bundledLanguagesAlias
};

export { bundledLanguages, bundledLanguagesAlias, bundledLanguagesBase, bundledLanguagesInfo };

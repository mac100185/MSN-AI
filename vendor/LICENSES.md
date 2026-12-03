# Licencias de las librerías de terceros de la carpeta `vendor/`

Estas librerías se distribuyen **dentro** del proyecto MSN-AI (que está
bajo **GPL-3.0**). Todas ellas son de licencia libre **compatible** con
la GPL-3.0: ninguna exige cambiar la licencia del proyecto.

| Librería | Versión | Licencia | Origen |
|---|---|---|---|
| marked | 12.0.2 | MIT | https://github.com/markedjs/marked |
| DOMPurify | 3.0.5 | Apache-2.0 / MPL-2.0 | https://github.com/cure53/DOMPurify |
| highlight.js | 11.10.0 | BSD-3-Clause | https://github.com/highlightjs/highlight.js |
| pdf.js (pdfjs-dist) | 3.11.174 | Apache-2.0 | https://github.com/mozilla/pdf.js |
| tesseract.js | 5.0.4 | Apache-2.0 | https://github.com/naptha/tesseract.js |
| tesseract.js-core | 5.0.0 | Apache-2.0 | https://github.com/naptha/tesseract.js-core |
| tesseract.js-data (eng, spa) | 1.0.0 | Apache-2.0 | https://github.com/naptha/tesseract-data |
| web-tree-sitter | 0.27.2 | MIT | https://github.com/tree-sitter/tree-sitter/tree-sitter/web-tree-sitter |
| tree-sitter-wasm (gramáticas de VS Code) | 0.3.1 | MIT / Apache-2.0 | https://github.com/microsoft/vscode/tree/main/extensions/tree-sitter-wasm |

## Sobre las gramáticas de tree-sitter

Cada gramática (bash, c-sharp, cpp, css, go, ini, java, javascript, php,
powershell, python, regex, ruby, rust, tsx, typescript) es un proyecto
independiente y upstream, con su propia licencia (MIT o Apache-2.0). Son
**las mismas gramáticas que usa Zed**, el editor: el set que publica
Microsoft en `vscode/tree-sitter-wasm`.

## Aviso

Las librerías son propiedad de sus autores y se distribuyen tal cual,
con sus licencias originales. Este proyecto no las modifica: los
ficheros de `vendor/` son copias byte a byte de los paquetes publicados
en npm (los hashes están en `manifiesto.json`).

Si alguna de estas licencias exigiera algo incompatible con la GPL-3.0,
se quitaría el fichero de `vendor/` y la app volvería al CDN (que es
exactamente el mecanismo de respaldo que ya tiene).

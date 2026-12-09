/*
 * Punto de entrada de shiki para la app.
 *
 * El bundle de shiki (`bundle-web.mjs`) trae los ~200 lenguajes
 * con `import()` DINAMICO a rutas como
 * `@shikijs/langs/javascript`. Esos especificadores "pelados"
 * no los resuelve el navegador, asi que el vendorizador los ha
 * reescrito a rutas locales.
 *
 * Este modulo solo reexporta el bundle ya reescrito.
 */
export * from "./nodo/shiki__dist__bundle-web.mjs";

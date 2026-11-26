// Declaraciones de los globales que la app y las pruebas usan.
//
// Motivo: son librerias que se cargan desde el CDN en `msn-ai.html`
// (`marked`, `hljs`, `DOMPurify`, `pdfjsLib`, `Tesseract`) y los globales de
// Node que usan los scripts de pruebas (`require`, `__dirname`, `module`,
// `process`). Sin esto, el editor (Zed) los marca como "no encontrados" y
// el aviso tapa los problemas de verdad.
//
// Este fichero NO tiene efecto en tiempo de ejecucion: solo lo usa el
// analizador estatico (referenciado con `/// <reference ...>`).

/** Markdown (CDN). */
declare const marked: any;
/** Resaltador de sintaxis (CDN). */
declare const hljs: any;
/** Saneado de HTML (CDN). */
declare const DOMPurify: any;
/** Lector de PDF (CDN). */
declare const pdfjsLib: any;
/** OCR (CDN). */
declare const Tesseract: any;

// --- Node (scripts de pruebas) ---------------------------------------------
declare function require(id: string): any;
declare const __dirname: string;
declare const __filename: string;
declare const module: { exports: any };
declare const process: any;

# vendor/ — las librerías del proyecto, dentro del proyecto

Esta carpeta contiene las librerías de terceros que la app usa, **con la
versión fijada**, para que la app funcione **sin internet**.

## Por qué

Antes, todo lo que la app necesita para pintar una respuesta venía del
CDN (`cdn.jsdelivr.net`):

| Librería                | Para qué                              | Tamaño |
|-------------------------|---------------------------------------|--------|
| `marked`                | renderizar el markdown del modelo      | 35 KB  |
| `dompurify`             | sanear el HTML (imprescindible)       | 21 KB  |
| `highlight.js`          | resaltar el código (tercer recurso)  | 125 KB + 192 lenguajes |
| `tree-sitter`           | **comprobar si el código está roto** y **resaltar** | 38 MB  |
| `shiki`                 | **resaltar** los ~185 lenguajes que no tienen gramática | 8 MB |
| `pdfjs`                 | leer los PDF adjuntos                  | 1,4 MB |
| `tesseract`             | OCR de los PDF escaneados              | 7,7 MB |

Sin internet eso significaba: el markdown sin formatear, el código sin
resaltar, los PDF escaneados ilegibles y **sin forma de saber si el código
que entrega el modelo tiene errores**. Es justo el caso de uso que importa:
un PC con **solo LLMs locales y sin conexión**.

Ahora el CDN queda como **respaldo**: si un fichero no está en esta
carpeta (o el `manifiesto.json` no lo lista), la app lo pide al CDN. Así
una instalación incompleta o muy antigua sigue funcionando con internet.

## Cómo funciona

1. `manifiesto.json` dice qué ficheros hay aquí (ruta → hash SHA-256).
2. Al arrancar, la app lee ese manifiesto (`cargarManifiestoVendor`).
3. Cada petición local se decide con el manifiesto: si el fichero está,
   se pide en local; si no, al CDN.

Así la app **nunca pide un fichero que no existe** (el navegador lo
enseña en la consola como un 404).

## Actualizar una librería

```bash
# Editar la URL en tests/tools/vendor_descargar.py y ejecutar:
python3 tests/tools/vendor_descargar.py --forzar

# Comprobar que todo esta bien:
python3 tests/tools/vendor_descargar.py --verificar
```

El script **vuelve a bajar los ficheros y rehace el manifiesto** con los
hashes nuevos.

## Lo que se baja con otras herramientas

Las tres carpetas grandes del resaltado las baja su propio script (porque
cada una tiene su propio grafo de dependencias):

```bash
# Las CONSULTAS de resaltado de tree-sitter (las de Neovim), con la
# herencia ya resuelta y traducidas al runtime del navegador:
python3 tests/tools/vendor_queries.py

# Shiki (las gramaticas de TextMate), con los imports reescritos a rutas
# locales para que el navegador los pueda resolver sin "import map":
python3 tests/tools/vendor_shiki.py
```

Los dos se ejecutan **después** de `vendor_descargar.py`, que es el que
hace el manifiesto (el índice de lo que hay aquí). La cache de los
paquetes descargados va en `tmp_msn/`, no aquí.

## Licencias

Todas estas librerías son de licencia libre (MIT, BSD o Apache-2.0),
**compatibles con la GPL-3.0** de este proyecto. Los detalles y las
atribuciones están en [LICENSES.md](LICENSES.md).

## Nota sobre el tamaño

La carpeta pesa unos **57 MB** (de los cuales 38 MB son las 34 gramáticas del
parser). Es lo que hace que la app no dependa de internet. En el
repositorio, git los guarda comprimidos: el clon ocupa bastante menos.

#!/bin/sh
# E80: limpiar las cachés antes de las pruebas (la app guarda los chats en
# el disco y en el navegador: si no se limpian, una prueba puede leer lo que
# dejó otra y "pasar" sin haber probado nada, o(find_xrefs_to_name) lo
# contrario: fallar por datos viejos).
#
#   - la carpeta de chats del servidor de pruebas (helper_cdp.mjs)
#   - el perfil de Chrome de las E2E (/tmp/cdp-profile-msnai-*)
#   - la carpeta de chats del proyecto (tmp_msn/chats)
#   - las caches de la app en el home del usuario

set -e

TMPDIR_MAC="$(node -e 'console.log(require("os").tmpdir())')"

echo "Limpiando las cachés de las pruebas..."

# 1) Los chats del servidor de pruebas.
rm -rf "${TMPDIR_MAC}/msn-ai-e2e-chats" 2>/dev/null || true
rm -rf /tmp/msn-ai-e2e-chats 2>/dev/null || true

# 2) Los perfiles de Chrome de las E2E (el navegador guarda los chats en
#    IndexedDB y el localStorage).
rm -rf /tmp/cdp-profile-msnai-* 2>/dev/null || true
rm -rf "${TMPDIR_MAC}"/cdp-profile-msnai-* 2>/dev/null || true

# 3) La carpeta de chats del proyecto.
rm -rf "$(dirname "$0")/../tmp_msn/chats" 2>/dev/null || true

# 4) Las caches de la app en el home del usuario.
rm -rf "$HOME/.cache/msn-ai"* 2>/dev/null || true
rm -rf "$HOME/Library/Caches/msn-ai"* 2>/dev/null || true

echo "Cachés limpias."

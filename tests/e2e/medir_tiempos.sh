#!/bin/sh
# Mide cuanto tarda cada E2E y lo dice (para saber que esperar).
#
#   sh tests/e2e/medir_tiempos.sh [fichero_de_salida]
#
# No cambia nada: es solo un cronometro alrededor de la tanda.
set -e
SALIDA="${1:-/tmp/msnai-tiempos-e2e.txt}"
: > "$SALIDA"

E2E_PORT="${E2E_PORT:-8097}"
export E2E_PORT
export E2E_BASE_URL="http://127.0.0.1:${E2E_PORT}"

cd "$(dirname "$0")/../.."

for f in tests/e2e/*.mjs; do
  nombre="$(basename "$f")"
  case "$nombre" in
    servidor.mjs|helper_cdp.mjs|limpiar_caches.sh|medir_tiempos.sh) continue ;;
  esac
  inicio=$(node -e 'console.log(Date.now())')
  node "$f" > /dev/null 2>&1 || true
  fin=$(node -e 'console.log(Date.now())')
  ms=$((fin - inicio))
  printf "%6d ms  %s\n" "$ms" "$nombre" >> "$SALIDA"
  printf "%6d ms  %s\n" "$ms" "$nombre"
done

echo ""
echo "Las mas lentas:"
sort -rn "$SALIDA" | head -12

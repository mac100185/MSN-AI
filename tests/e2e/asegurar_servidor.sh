#!/usr/bin/env bash
# Relanza el servidor estatico de las pruebas E2E si no responde.
#
# El servidor de pruebas se muere solo tras varias ejecuciones (los Chrome
# headless lo cierran y el proceso se queda zombi). Sin el, TODAS las pruebas
# E2E fallan con "timeout esperando: carga" y parece un fallo de la app
# cuando en realidad no hay nadie sirviendo la pagina.
#
# Uso: bash tests/e2e/asegurar_servidor.sh [puerto]
set -u

PUERTO="${1:-${E2E_PORT:-8097}}"
URL="http://127.0.0.1:${PUERTO}/msn-ai.html"

esta_vivo() {
  curl -s -m 3 -o /dev/null -w "%{http_code}" "$URL" 2>/dev/null | grep -q "200"
}

if esta_vivo; then
  echo "servidor E2E ya en marcha en el puerto ${PUERTO}"
  exit 0
fi

# Se cierra SOLO el proceso de pruebas de este proyecto (nunca uno ajeno).
PIDS=$(lsof -nP -iTCP:"${PUERTO}" -sTCP:LISTEN -t 2>/dev/null || true)
for pid in $PIDS; do
  CMD=$(ps -p "$pid" -o command= 2>/dev/null || true)
  case "$CMD" in
    *tests/e2e/servidor.mjs*) kill "$pid" 2>/dev/null || true ;;
  esac
done
sleep 1

cd "$(dirname "$0")/../.." || exit 1
nohup node tests/e2e/servidor.mjs > /tmp/msn_e2e_server.log 2>&1 &

for _ in $(seq 1 40); do
  if esta_vivo; then
    echo "servidor E2E relanzado en el puerto ${PUERTO}"
    exit 0
  fi
  sleep 0.25
done

echo "ERROR: el servidor E2E no responde en ${URL}" >&2
tail -20 /tmp/msn_e2e_server.log >&2
exit 1

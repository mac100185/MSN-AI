#!/bin/bash
# ==============================================================================
# MSN-AI — Detección de datos del host donde se ejecuta Ollama
# ==============================================================================
# El navegador NO puede leer la RAM del servidor de Ollama:
#   - navigator.deviceMemory solo existe en Chromium, viene CUANTIZADO y
#     describe la maquina del CLIENTE (no la del servidor).
#   - La API de Ollama no expone RAM ni configuracion del servidor
#     (/api/system, /api/info, /api/env... no existen).
#
# Este script se ejecuta en la maquina del SERVIDOR (lo invoca el lanzador),
# asi que puede leerlo todo con exactitud. Publica el resultado en
# host-info.json, dentro del directorio servido por el servidor web, de modo
# que la app lo descargue desde el mismo origen (sin CORS).
#
# La app valida que la URL de Ollama registrada aqui coincida con la que
# really usa: si no coincide, descarta los datos y degrada a otras fuentes.
#
# Uso:  bash host_info.sh [URL_OLLAMA] [RUTA_SALIDA] [URL_A_PUBLICAR]
# Ej.:  bash host_info.sh http://localhost:11434 ./host-info.json
#
# URL_OLLAMA    : el servidor que se CONSULTA (/api/version) y, por defecto,
#                 el que se publica en el JSON.
# URL_A_PUBLICAR: opcional. Es la URL que usara el NAVEGADOR para hablar con
#                 ese mismo servidor. Solo hace falta cuando son distintas:
#                 en Docker, el contenedor habla con "http://ollama:11434" pero
#                 el navegador usa "http://localhost:11434" (el puerto publicado).
#                 Sin esto, la app descarta el fichero porque cree que
#                 describe OTRO servidor, y se pierde el limite de RAM del
#                 contenedor (la proteccion de salas de expertos deja de
#                 funcionar).
# ==============================================================================

OLLAMA_URL="${1:-http://127.0.0.1:11434}"
OUTPUT="${2:-./host-info.json}"
OLLAMA_URL_PUBLICADA="${3:-$OLLAMA_URL}"

# --- RAM total --------------------------------------------------------------
# En un contenedor hay que mirar el limite del cgroup, que es el presupuesto
# real disponible (no la RAM de la maquina anfitriona).
TOTAL_RAM=0
CGROUP_LIMIT=0

detect_cgroup_limit() {
    # cgroup v2
    if [ -f /sys/fs/cgroup/memory.max ]; then
        local v
        v=$(cat /sys/fs/cgroup/memory.max 2>/dev/null)
        if [ -n "$v" ] && [ "$v" != "max" ]; then
            CGROUP_LIMIT=$v
            return
        fi
    fi
    # cgroup v1
    if [ -f /sys/fs/cgroup/memory/memory.limit_in_bytes ]; then
        local v
        v=$(cat /sys/fs/cgroup/memory/memory.limit_in_bytes 2>/dev/null)
        # Los limites "sin limite" son valores enormes (>= 2^60).
        if [ -n "$v" ] && [ "$v" -gt 0 ] 2>/dev/null && [ "$v" -lt 1152921504606846976 ]; then
            CGROUP_LIMIT=$v
        fi
    fi
}

case "$(uname -s)" in
    Darwin*)
        TOTAL_RAM=$(sysctl -n hw.memsize 2>/dev/null || echo 0)
        ;;
    Linux*)
        detect_cgroup_limit
        TOTAL_RAM=$(awk '/MemTotal/ {print $2 * 1024}' /proc/meminfo 2>/dev/null | head -1)
        TOTAL_RAM=${TOTAL_RAM:-0}
        ;;
esac
[ -z "$TOTAL_RAM" ] && TOTAL_RAM=0

# Si estamos en un contenedor con limite, ese es el presupuesto real.
if [ "$CGROUP_LIMIT" -gt 0 ] 2>/dev/null; then
    TOTAL_RAM=$CGROUP_LIMIT
fi

# Override explicito (p.ej. Docker, donde Ollama corre en otro contenedor y
# su limite se extrae del compose). Tiene prioridad sobre todo lo demas.
if [ -n "${HOST_INFO_TOTAL_RAM:-}" ] && [ "${HOST_INFO_TOTAL_RAM}" -gt 0 ] 2>/dev/null; then
    TOTAL_RAM=$HOST_INFO_TOTAL_RAM
fi

# --- RAM disponible ---------------------------------------------------------
AVAIL_RAM=0
case "$(uname -s)" in
    Darwin*)
        PAGE_SIZE=$(sysctl -n hw.pagesize 2>/dev/null || echo 4096)
        FREE_PAGES=$(vm_stat 2>/dev/null | awk '/Pages free/ {gsub("\\.","",$3); print $3}')
        INACT_PAGES=$(vm_stat 2>/dev/null | awk '/Pages inactive/ {gsub("\\.","",$3); print $3}')
        AVAIL_RAM=$(( (${FREE_PAGES:-0} + ${INACT_PAGES:-0}) * PAGE_SIZE ))
        ;;
    Linux*)
        AVAIL_RAM=$(awk '/MemAvailable/ {print $2 * 1024}' /proc/meminfo 2>/dev/null | head -1)
        AVAIL_RAM=${AVAIL_RAM:-0}
        ;;
esac
[ -z "$AVAIL_RAM" ] && AVAIL_RAM=0

# --- Nucleos de CPU ---------------------------------------------------------
CORES=0
case "$(uname -s)" in
    Darwin*) CORES=$(sysctl -n hw.ncpu 2>/dev/null || echo 0) ;;
    Linux*)  CORES=$(nproc 2>/dev/null || echo 0) ;;
esac
[ -z "$CORES" ] && CORES=0

# --- Configuracion real del proceso Ollama en marcha ------------------------
# ps eww (macOS) y /proc/<pid>/environ (Linux) exponen el entorno del proceso.
OLLAMA_PID=$(pgrep -f "ollama serve" 2>/dev/null | head -1)
[ -z "$OLLAMA_PID" ] && OLLAMA_PID=$(pgrep -x "ollama" 2>/dev/null | head -1)

read_ollama_env() {
    local val=""
    if [ -n "$OLLAMA_PID" ]; then
        case "$(uname -s)" in
            Darwin)
                val=$(ps eww -p "$OLLAMA_PID" 2>/dev/null | tr ' ' '\n' | grep "^$1=" | head -1 | cut -d= -f2-)
                ;;
            Linux)
                val=$(tr '\0' '\n' < "/proc/$OLLAMA_PID/environ" 2>/dev/null | grep "^$1=" | head -1 | cut -d= -f2-)
                ;;
        esac
    fi
    echo "$val"
}

MAX_LOADED=$(read_ollama_env OLLAMA_MAX_LOADED_MODELS)
NUM_PARALLEL=$(read_ollama_env OLLAMA_NUM_PARALLEL)
KEEP_ALIVE=$(read_ollama_env OLLAMA_KEEP_ALIVE)

# --- Version de Ollama -----------------------------------------------------
OLLAMA_VER=$(curl -s --max-time 2 "$OLLAMA_URL/api/version" 2>/dev/null | sed -n 's/.*"version":"\([^"]*\)".*/\1/p')
[ -z "$OLLAMA_VER" ] && OLLAMA_VER=""

# --- Serializacion ----------------------------------------------------------
# "null" = la variable no esta definida y Ollama usa su valor por defecto.
json_or_null() {
    if [ -z "$1" ]; then echo "null"; else echo "\"$(json_escape "$1")\""; fi
}

# Escapa los caracteres que romperian el JSON (comillas y barras).
# Sin esto, un valor con comillas (por ejemplo, una URL mal formada)
# produciria un JSON invalido y la app descartaria todos los datos.
json_escape() {
    printf '%s' "$1" | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g'
}

CONTENT=$(cat <<JSON
{
  "schema": 1,
  "os": "$(uname -s)",
  "arch": "$(uname -m)",
  "ollama_server": "$(json_escape "$OLLAMA_URL_PUBLICADA")",
  "total_ram_bytes": $TOTAL_RAM,
  "available_ram_bytes": $AVAIL_RAM,
  "cpu_cores": $CORES,
  "ollama_version": $(json_or_null "$OLLAMA_VER"),
  "ollama_max_loaded_models": $(json_or_null "$MAX_LOADED"),
  "ollama_num_parallel": $(json_or_null "$NUM_PARALLEL"),
  "ollama_keep_alive": $(json_or_null "$KEEP_ALIVE"),
  "detected_at": "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
}
JSON
)

if echo "$CONTENT" | python3 -c "import json,sys; json.load(sys.stdin)" 2>/dev/null ||
   echo "$CONTENT" | python -c "import json,sys; json.load(sys.stdin)" 2>/dev/null ||
   echo "$CONTENT" | node -e "JSON.parse(require('fs').readFileSync(0,'utf8'))" 2>/dev/null; then
    printf '%s\n' "$CONTENT" > "$OUTPUT"
    echo "   ✅ Datos del host detectados -> $OUTPUT"
else
    # Sin Python ni Node no se puede VALIDAR el JSON, pero el contenido es
    # generado por este script (no viene de fuera), asi que se escribe
    # igualmente: la app lo valida en el navegador y, si algo no cuadra,
    # degrada sola a la deteccion por navegador.
    #
    # Antes, sin Python, el fichero NO se escribia nunca y el fallo era
    # silencioso: la planificacion de RAM se degradaba sin avisar.
    printf '%s\n' "$CONTENT" > "$OUTPUT" 2>/dev/null && \
        echo "   ✅ Datos del host detectados -> $OUTPUT (sin validador JSON)" || {
        echo "   ⚠️  No se pudo generar host-info.json (se usará la detección por navegador)"
        exit 0
    }
fi

#!/bin/bash
# ==============================================================================
# MSN-AI — Informe del entorno (hardware y sistema operativo)
# ==============================================================================
# Que pide QA: al arrancar la app hay que poder decir en que equipo se esta
# ejecutando, para adjuntar ese informe a los reportes de error.
#
# Este script imprime el informe en la terminal y lo guarda en un fichero
# (tmp_msn/informe-entorno.txt) para poder adjuntarlo.
#
# Reglas:
#   - NUNCA falla: si un comando no existe o da error, esa linea se omite.
#     Un launcher que se para por un dato que no ha podido leer seria peor.
#   - Es rapido: todo lo que se usa son comandos del sistema (sin instalar
#     nada). Lo mas lento es "system_profiler" en macOS (~0,5 s).
#   - No imprime secretos: nada de variables de entorno ni de credenciales.
#
# Uso:  bash tools/informe_entorno.sh [RAIZ_PROYECTO] [PUERTO_APP]
# Ej.:  bash tools/informe_entorno.sh . 8080
# ==============================================================================

set +e

PROJECT_ROOT="${1:-.}"
PUERTO_APP="${2:-}"

# --- Utilidades ---------------------------------------------------------------
# Redondea bytes a una unidad legible (B, KB, MB, GB, TB).
human_bytes() {
    local b="${1:-0}"
    [ -z "$b" ] && b=0
    awk -v b="$b" 'BEGIN {
        split("B KB MB GB TB PB", u, " ");
        i = 1;
        while (b >= 1024 && i < 6) { b /= 1024; i++ }
        printf (i == 1 ? "%d %s" : "%.1f %s"), b, u[i]
    }'
}

# Convierte "2048.00M" (formato de vm.swapusage) a bytes.
# El "M" se perdia al quedarse solo con los digitos: 2048M son 2 GB, no 2 MB.
swap_a_bytes() {
    printf '%s' "${1:-}" | awk '{
        v = $0 + 0;
        if (index($0, "K") || index($0, "k")) v = v * 1024;
        else if (index($0, "G") || index($0, "g")) v = v * 1024 * 1024 * 1024;
        else if (index($0, "T") || index($0, "t")) v = v * 1024 * 1024 * 1024 * 1024;
        else v = v * 1024 * 1024;
        printf "%d", v;
    }'
}

# Tamano de la app (todo el proyecto menos tmp_msn/ y .git/).
# No se usa "du --exclude": BSD du (macOS) no lo soporta y devolvia 22 GB
# contando las copias de referencia que el usuario tiene clonadas.
tamano_app() {
    local dir="${1:-.}" total=0 entry sz base
    for entry in "$dir"/* "$dir"/.[!.]*; do
        [ -e "$entry" ] || continue
        base="$(basename "$entry")"
        case "$base" in tmp_msn | .git) continue ;; esac
        sz="$(du -sk "$entry" 2>/dev/null | cut -f1)"
        [ -n "$sz" ] && total=$((total + sz))
    done
    echo $((total * 1024))
}

linea() { printf '%s\n' "──────────────────────────────────────────────────────────────────────"; }
titulo() { printf '%s\n' "── $1 ──────────────────────────────────────────────────────────"; }
campo() { printf '  %-18s : %s\n' "$1" "$2"; }

INFORME=""
emitir() {
    printf '%s\n' "$1"
    INFORME="${INFORME}${1}"$'\n'
}

# ==============================================================================
# SISTEMA
# ==============================================================================
emitir "╔══════════════════════════════════════════════════════════════════════╗"
emitir "║  🖥️  INFORME DEL ENTORNO (adjúntalo a los reportes de error)          ║"
emitir "╚══════════════════════════════════════════════════════════════════════╝"

OS_NAME=""
OS_VERSION=""
OS_BUILD=""
KERNEL="$(uname -r 2>/dev/null)"
ARCH="$(uname -m 2>/dev/null)"

case "$(uname -s 2>/dev/null)" in
    Darwin*)
        OS_NAME="$(sw_vers -productName 2>/dev/null)"
        OS_VERSION="$(sw_vers -productVersion 2>/dev/null)"
        OS_BUILD="$(sw_vers -buildVersion 2>/dev/null)"
        ;;
    Linux*)
        if [ -r /etc/os-release ]; then
            OS_NAME=$(. /etc/os-release 2>/dev/null; echo "${PRETTY_NAME:-${NAME:-Linux}}")
            OS_VERSION="${VERSION_ID:-}"
        fi
        [ -z "$OS_NAME" ] && OS_NAME="Linux"
        ;;
    *)
        OS_NAME="$(uname -s 2>/dev/null)"
        ;;
esac

emitir ""
titulo "Sistema"
[ -n "$OS_NAME" ] && campo "Sistema operativo" "$OS_NAME ${OS_VERSION:+$OS_VERSION}${OS_BUILD:+ (build $OS_BUILD)}"
campo "Núcleo" "$KERNEL"
campo "Arquitectura" "$ARCH"
campo "Equipo" "$(hostname 2>/dev/null)"
campo "Fecha (local)" "$(date '+%Y-%m-%d %H:%M:%S %Z' 2>/dev/null)"
campo "Fecha (UTC)" "$(date -u '+%Y-%m-%dT%H:%M:%SZ' 2>/dev/null)"

# Tiempo de arranque (uptime).
if [ "$(uname -s 2>/dev/null)" = "Darwin" ]; then
    UPTIME=$(sysctl -n kern.boottime 2>/dev/null | awk -F'[ ,]' '{print $4}')
    if [ -n "$UPTIME" ]; then
        UPTIME_S=$(($(date +%s) - UPTIME))
        campo "Arranque" "hace $((UPTIME_S / 3600)) h $(((UPTIME_S % 3600) / 60)) min"
    fi
else
    UPTIME_S=$(awk '{print int($1)}' /proc/uptime 2>/dev/null)
    [ -n "$UPTIME_S" ] && campo "Arranque" "hace $((UPTIME_S / 3600)) h $(((UPTIME_S % 3600) / 60)) min"
fi

# Contenedor: cambia el techo de RAM y como se detectan los recursos.
CONTENEDOR="no"
[ -f /.dockerenv ] && CONTENEDOR="sí (Docker)"
if [ -r /proc/1/cgroup ]; then
    grep -qaE 'docker|containerd|kubepods' /proc/1/cgroup 2>/dev/null && CONTENEDOR="sí (contenedor)"
fi
campo "Contenedor" "$CONTENEDOR"

# ==============================================================================
# CPU
# ==============================================================================
emitir ""
titulo "CPU"
CPU_MODEL=""
CORES_FIS=""
CORES_LOG=""
FREQ=""

if [ "$(uname -s 2>/dev/null)" = "Darwin" ]; then
    CPU_MODEL="$(sysctl -n machdep.cpu.brand_string 2>/dev/null)"
    CORES_FIS="$(sysctl -n hw.physicalcpu 2>/dev/null)"
    CORES_LOG="$(sysctl -n hw.logicalcpu 2>/dev/null)"
    FREQ_HZ="$(sysctl -n hw.cpufrequency 2>/dev/null)"
    [ -n "$FREQ_HZ" ] && FREQ="$(awk -v h="$FREQ_HZ" 'BEGIN{printf "%.2f GHz", h/1000000000}')"
else
    if [ -r /proc/cpuinfo ]; then
        CPU_MODEL="$(awk -F': ' '/model name/ {print $2; exit}' /proc/cpuinfo 2>/dev/null)"
        [ -z "$CPU_MODEL" ] && CPU_MODEL="$(awk -F': ' '/^Hardware/ {print $2; exit}' /proc/cpuinfo 2>/dev/null)"
        CORES_FIS="$(grep -c '^processor' /proc/cpuinfo 2>/dev/null)"
        CPU_MHZ="$(awk -F': ' '/cpu MHz/ {print $2; exit}' /proc/cpuinfo 2>/dev/null)"
        [ -n "$CPU_MHZ" ] && FREQ="${CPU_MHZ} MHz"
    fi
    CORES_LOG="$CORES_FIS"
    command -v nproc >/dev/null 2>&1 && CORES_LOG="$(nproc 2>/dev/null)"
fi

[ -n "$CPU_MODEL" ] && campo "Modelo" "$CPU_MODEL"
[ -n "$CORES_FIS" ] && campo "Núcleos" "$CORES_FIS físicos / ${CORES_LOG:-?} lógicos"
[ -n "$FREQ" ] && campo "Frecuencia" "$FREQ"

if [ "$(uname -s 2>/dev/null)" = "Darwin" ]; then
    LOADAVG="$(sysctl -n vm.loadavg 2>/dev/null | tr -d '{}' | sed 's/[[:space:]]\{1,\}/ /g' | sed 's/^ //;s/ $//')"
    [ -n "$LOADAVG" ] && campo "Carga media" "$LOADAVG"
else
    LOADAVG="$(awk '{print $1" "$2" "$3}' /proc/loadavg 2>/dev/null)"
    [ -n "$LOADAVG" ] && campo "Carga media" "$LOADAVG"
fi

# Aceleraciones: si el Ollama local va por CPU o por GPU depende de esto.
FLAGS=""
if [ "$(uname -s 2>/dev/null)" = "Darwin" ]; then
    FLAGS="Metal, NEON (ARM)"
    [ "$(uname -m 2>/dev/null)" = "x86_64" ] && FLAGS="AVX2, FMA, Metal"
else
    FLAGS="$(awk -F': ' '/^flags/ {print $2; exit}' /proc/cpuinfo 2>/dev/null | tr ' ' '\n' | grep -xE 'avx|avx2|avx512f|fma|sse4_2|neon' | tr '\n' ',' | sed 's/,$//')"
fi
[ -n "$FLAGS" ] && campo "Aceleraciones" "$FLAGS"

# ==============================================================================
# MEMORIA
# ==============================================================================
emitir ""
titulo "Memoria"
RAM_TOTAL=0
RAM_DISP=0
RAM_USADA=0

if [ "$(uname -s 2>/dev/null)" = "Darwin" ]; then
    RAM_TOTAL="$(sysctl -n hw.memsize 2>/dev/null)"
    PAGE_SIZE="$(sysctl -n hw.pagesize 2>/dev/null || echo 4096)"
    FREE_PAGES="$(vm_stat 2>/dev/null | awk '/Pages free/ {gsub("\\.","",$3); print $3}')"
    INACT_PAGES="$(vm_stat 2>/dev/null | awk '/Pages inactive/ {gsub("\\.","",$3); print $3}')"
    SPEC_PAGES="$(vm_stat 2>/dev/null | awk '/Pages speculative/ {gsub("\\.","",$3); print $3}')"
    RAM_DISP=$(( (${FREE_PAGES:-0} + ${INACT_PAGES:-0} + ${SPEC_PAGES:-0}) * PAGE_SIZE ))
    # El swap de macOS viene con unidad (2048.00M), no en bytes.
    SWAP_TOTAL="$(sysctl -n vm.swapusage 2>/dev/null | sed -n 's/.*total = \([0-9.]*[KMGT]\{0,1\}\).*/\1/p')"
    SWAP_USADA="$(sysctl -n vm.swapusage 2>/dev/null | sed -n 's/.*used = \([0-9.]*[KMGT]\{0,1\}\).*/\1/p')"
    [ -n "$SWAP_TOTAL" ] && SWAP_TOTAL="$(swap_a_bytes "$SWAP_TOTAL")"
    [ -n "$SWAP_USADA" ] && SWAP_USADA="$(swap_a_bytes "$SWAP_USADA")"
else
    RAM_TOTAL="$(awk '/MemTotal/ {print $2 * 1024; exit}' /proc/meminfo 2>/dev/null)"
    RAM_DISP="$(awk '/MemAvailable/ {print $2 * 1024; exit}' /proc/meminfo 2>/dev/null)"
    RAM_USADA="$(awk '/MemTotal/ {t=$2} /MemAvailable/ {a=$2} END {print (t-a) * 1024}' /proc/meminfo 2>/dev/null)"
    SWAP_TOTAL="$(awk '/SwapTotal/ {print $2 * 1024; exit}' /proc/meminfo 2>/dev/null)"
    SWAP_USADA="$(awk '/SwapCached/ {print $2 * 1024; exit}' /proc/meminfo 2>/dev/null)"
fi
RAM_USADA=$(( RAM_TOTAL - RAM_DISP ))
[ "$RAM_USADA" -lt 0 ] 2>/dev/null && RAM_USADA=0

campo "Total" "$(human_bytes "${RAM_TOTAL:-0}")"
campo "Usada" "$(human_bytes "${RAM_USADA:-0}")"
campo "Disponible" "$(human_bytes "${RAM_DISP:-0}")"
[ -n "${SWAP_TOTAL:-}" ] && [ "${SWAP_TOTAL:-0}" -gt 0 ] 2>/dev/null && \
    campo "Swap" "$(human_bytes "${SWAP_USADA:-0}") de $(human_bytes "$SWAP_TOTAL")"

# El limite del cgroup manda en un contenedor (es el presupuesto real).
CGROUP=""
if [ -f /sys/fs/cgroup/memory.max ]; then
    CGROUP="$(cat /sys/fs/cgroup/memory.max 2>/dev/null)"
elif [ -f /sys/fs/cgroup/memory/memory.limit_in_bytes ]; then
    CGROUP="$(cat /sys/fs/cgroup/memory/memory.limit_in_bytes 2>/dev/null)"
fi
if [ -n "$CGROUP" ] && [ "$CGROUP" != "max" ] && [ "$CGROUP" -gt 0 ] 2>/dev/null && [ "$CGROUP" -lt 1152921504606846976 ]; then
    campo "Límite (contenedor)" "$(human_bytes "$CGROUP")"
fi

# ==============================================================================
# GPU
# ==============================================================================
emitir ""
titulo "GPU"
if [ "$(uname -s 2>/dev/null)" = "Darwin" ]; then
    GPU_MODEL="$(system_profiler SPDisplaysDataType 2>/dev/null | awk -F': ' '/Chipset Model/ {print $2; exit}')"
    [ -z "$GPU_MODEL" ] && GPU_MODEL="$(system_profiler SPDisplaysDataType 2>/dev/null | awk '/^ +[A-Za-z].*:$/ {gsub(/[ :]/,"",$0); print; exit}')"
    GPU_VRAM="$(system_profiler SPDisplaysDataType 2>/dev/null | awk -F': ' '/VRAM/ {print $2; exit}')"
    METAL="$(system_profiler SPDisplaysDataType 2>/dev/null | grep -i 'Metal Support' | sed 's/.*: //' | head -1)"
    [ -n "$GPU_MODEL" ] && campo "Modelo" "$GPU_MODEL"
    [ -n "$GPU_VRAM" ] && campo "VRAM" "$GPU_VRAM"
    [ -n "$METAL" ] && campo "Metal" "$METAL"
else
    if command -v nvidia-smi >/dev/null 2>&1; then
        GPU_MODEL="$(nvidia-smi --query-gpu=name --format=csv,noheader 2>/dev/null | head -1)"
        GPU_VRAM="$(nvidia-smi --query-gpu=memory.total --format=csv,noheader 2>/dev/null | head -1)"
        [ -n "$GPU_MODEL" ] && campo "Modelo (NVIDIA)" "$GPU_MODEL"
        [ -n "$GPU_VRAM" ] && campo "VRAM" "$GPU_VRAM"
    fi
    if command -v lspci >/dev/null 2>&1; then
        PCI_GPU="$(lspci 2>/dev/null | grep -Ei 'vga compatible|3d controller|display controller' | head -2 | sed 's/^[0-9a-f:]* //' | tr '\n' ';')"
        [ -n "$PCI_GPU" ] && campo "Tarjeta (PCI)" "${PCI_GPU%;}"
    fi
    if [ -z "$GPU_MODEL" ] && [ -z "$PCI_GPU" ]; then
        campo "GPU" "no detectada (o sin herramientas para verla)"
    fi
fi

# E85: QUE VA A HACER OLLAMA CON ESA GPU.
#
# Esto es lo que faltaba en el informe del 16/12/2026 (QA, Windows): el
# equipo tenia una Intel Arc 140T y el informe daba la impresion de que la
# GPU se estaba usando. NO se usa: Ollama en Windows solo acelera con NVIDIA
# (CUDA) o AMD (ROCm); Intel no tiene backend estable en Windows.
#
# Sin este dato, quien lee el informe no puede distinguir "el equipo va
# lento" de "la app va lento" (con una GPU Intel, los modelos locales van
# por CPU y se agotan los tiempos de espera).
emitir ""
if [ "$(uname -s 2>/dev/null)" = "Darwin" ]; then
    # E85: en macOS, Ollama SOLO usa la GPU en los Mac con Apple Silicon. En
    # un Mac con chip INTEL el backend de Metal no funciona (medido en la
    # maquina de desarrollo: "Mac con chip Intel, Ollama en CPU"; cargar
    # qwen3.5:4b tardo 905 s). La app ya lo sabe (serverIsKnownToRunOnCpu).
    case "$(uname -m 2>/dev/null)" in
        arm64|aarch64)
            campo "Aceleracion de Ollama" "si (Apple Silicon + Metal: Ollama la usara)" ;;
        x86_64)
            campo "Aceleracion de Ollama" "NO (Mac con chip INTEL: Ollama no puede usar la GPU, va POR CPU y tardara mucho mas)" ;;
        *)
            [ -n "$METAL" ] \
                && campo "Aceleracion de Ollama" "si (Metal: Ollama la usara)" \
                || campo "Aceleracion de Ollama" "no se sabe (arquitectura desconocida)" ;;
    esac
else
    case "$GPU_MODEL$PCI_GPU" in
        *NVIDIA*|*GeForce*|*RTX*|*Tesla*)
            campo "Aceleracion de Ollama" "si (NVIDIA/CUDA: Ollama la usara)" ;;
        *AMD*|*Radeon*)
            campo "Aceleracion de Ollama" "si (AMD/ROCm: Ollama la usara si el driver ROCm esta instalado)" ;;
        *Intel*|*Arc*|*Iris*)
            campo "Aceleracion de Ollama" "NO (Ollama no acelera con Intel: los modelos locales iran POR CPU y tardaran mucho mas)" ;;
        "")
            campo "Aceleracion de Ollama" "no se sabe (sin GPU detectable: los modelos iran por CPU)" ;;
        *)
            campo "Aceleracion de Ollama" "no se sabe (GPU no reconocida: si no es NVIDIA ni AMD, los modelos iran por CPU)" ;;
    esac
fi

# ==============================================================================
# DISCO
# ==============================================================================
emitir ""
titulo "Disco"
# Las columnas de "df -h" son: Filesystem, Size, Used, Avail, Capacity, Mounted.
# (En macOS con APFS hay columnas extra: iused, ifree, %iused. Por eso el punto
# de montaje se toma con $NF y no con una posicion fija.)
#
# En APFS el sistema (/) y el proyecto (/) pueden estar en volumenes distintos
# del mismo disco: se muestra el punto de montaje para que se entienda.
DF_OUT="$(df -h / 2>/dev/null | awk 'NR==2 {print $4" libres de "$2" ("$5" usado), en "$NF}')"
campo "Sistema (/)" "$DF_OUT"
if [ -d "$PROJECT_ROOT" ]; then
    # Mismo formato que el sistema: si el proyecto esta en otro disco, se ve.
    DF_PROY="$(df -h "$PROJECT_ROOT" 2>/dev/null | awk 'NR==2 {print $4" libres de "$2" ("$5" usado), en "$NF}')"
    campo "Proyecto" "$DF_PROY"
    # El tamaño de la app SIN tmp_msn/ (ahi esta lo que el usuario ha
    # clonado para referencia: no es parte de la app y desorienta).
    PROY_TAM="$(human_bytes "$(tamano_app "$PROJECT_ROOT")")"
    campo "Tamaño de la app" "$PROY_TAM (sin tmp_msn/)"
fi

# ==============================================================================
# RED
# ==============================================================================
emitir ""
titulo "Red"
IP=""
if [ "$(uname -s 2>/dev/null)" = "Darwin" ]; then
    for IFACE in en0 en1 en2; do
        IP="$(ipconfig getifaddr "$IFACE" 2>/dev/null)"
        [ -n "$IP" ] && break
    done
else
    IP="$(hostname -I 2>/dev/null | awk '{print $1}')"
    [ -z "$IP" ] && IP="$(ip -4 addr show scope global 2>/dev/null | awk '/inet /{print $2}' | sed 's|/.*||' | head -1)"
fi
[ -n "$IP" ] && campo "IP local" "$IP" || campo "IP local" "no detectada"
[ -n "$PUERTO_APP" ] && campo "Puerto de la app" "$PUERTO_APP"

# ==============================================================================
# SOFTWARE
# ==============================================================================
emitir ""
titulo "Software"
VERSION_FILE="$PROJECT_ROOT/VERSION"
if [ -r "$VERSION_FILE" ]; then
    campo "MSN-AI" "v$(tr -d ' \n\r' < "$VERSION_FILE" 2>/dev/null)"
fi

NODE_V="$(node --version 2>/dev/null)"
[ -n "$NODE_V" ] && campo "Node.js" "$NODE_V"
PY_V="$(python3 --version 2>/dev/null | awk '{print $2}')"
[ -z "$PY_V" ] && PY_V="$(python --version 2>/dev/null | awk '{print $2}')"
[ -n "$PY_V" ] && campo "Python" "$PY_V"

OLLAMA_URL="${OLLAMA_URL:-http://localhost:11434}"
# E85: se reintenta. Ollama puede estar ocupado (sirviendo un modelo) o
# justo arrancando: un solo intento de 2 s daba "no responde" en un equipo
# que estaba PERFECTO (medido el 16/12/2026 en el informe de la QA).
OLLAMA_V=""
for _intento in 1 2 3; do
    OLLAMA_V="$(curl -s --max-time 5 "$OLLAMA_URL/api/version" 2>/dev/null | sed -n 's/.*"version":"\([^"]*\)".*/\1/p')"
    [ -n "$OLLAMA_V" ] && break
    [ "$_intento" -lt 3 ] && sleep 2
done
[ -n "$OLLAMA_V" ] && campo "Ollama" "$OLLAMA_V ($OLLAMA_URL)" || campo "Ollama" "no responde en $OLLAMA_URL (tras 3 intentos)"

# Modelos cargados en RAM (importa: es lo que ocupa la memoria).
if [ -n "$OLLAMA_V" ]; then
    PS_OUT="$(curl -s --max-time 2 "$OLLAMA_URL/api/ps" 2>/dev/null)"
    # "grep -o" y no "sed": con varios modelos el sed (voraz) solo sacaba el ultimo.
    MODELOS_CARGADOS="$(printf '%s' "$PS_OUT" | grep -o '"name"[[:space:]]*:[[:space:]]*"[^"]*"' | sed 's/.*"\([^"]*\)"$/\1/' | head -5 | tr '\n' ',')"
    if [ -n "$MODELOS_CARGADOS" ]; then
        campo "Modelos en RAM" "${MODELOS_CARGADOS%,}"
    else
        campo "Modelos en RAM" "ninguno (Ollama no tiene ninguno cargado)"
    fi
    # VRAM: suma de todos los modelos cargados (no solo el primero).
    VRAM_TOTAL="$(printf '%s' "$PS_OUT" | grep -o '"size_vram"[[:space:]]*:[[:space:]]*[0-9]*' | grep -o '[0-9]*$' | awk '{s+=$1} END {print s+0}')"
    [ -n "$VRAM_TOTAL" ] && [ "$VRAM_TOTAL" -gt 0 ] 2>/dev/null && \
        campo "VRAM en uso" "$(human_bytes "$VRAM_TOTAL")"
    # RAM que ocupen los modelos cargados: es lo que decide si una sala de
    # expertos con modelos locales cabe en esta maquina (proteccion de RAM).
    RAM_MODELOS="$(printf '%s' "$PS_OUT" | grep -o '"size"[[:space:]]*:[[:space:]]*[0-9]*' | grep -o '[0-9]*$' | awk '{s+=$1} END {print s+0}')"
    [ -n "$RAM_MODELOS" ] && [ "$RAM_MODELOS" -gt 0 ] 2>/dev/null && \
        campo "RAM de los modelos" "$(human_bytes "$RAM_MODELOS")"
fi

# ==============================================================================
# NOTAS PARA QUIEN ANALICE EL INFORME
# ==============================================================================
emitir ""
titulo "Notas"
emitir "  · La RAM disponible es la que puede usar Ollama para los modelos locales."
emitir "  · Si Ollama va por CPU (sin GPU o sin el driver), las respuestas tardan mucho más."
emitir "  · Mira la linea \"Aceleracion de Ollama\": dice si esta GPU se usa o no."
if [ "$CONTENEDOR" != "no" ]; then
    # En un contenedor lo que se ve NO es el equipo del usuario: es la maquina
    # virtual o el limite del contenedor. Sin esta nota, QA podria leer "8 GB"
    # y pensar que el equipo de pruebas tiene 8 GB.
    emitir "  · ⚠️ ESTAS EN UN CONTENEDOR: la RAM y la CPU de arriba son las del"
    emitir "    contenedor, no las de tu equipo. Para lo que veas en 'docker-compose.yml'"
    emitir "    (memory:, cpus:) es el limite REAL que tiene la app."
fi
emitir "  · Copia este bloque en el reporte del error: con él se sabe si el problema"
emitir "    es del equipo (sin RAM, sin GPU) o de la app."
emitir ""

# --- Guardar el informe -------------------------------------------------------
OUT_DIR="$PROJECT_ROOT/tmp_msn"
if mkdir -p "$OUT_DIR" 2>/dev/null; then
    OUT="$OUT_DIR/informe-entorno.txt"
    printf '%s\n' "$INFORME" > "$OUT" 2>/dev/null && \
        emitir "  💾 Informe guardado en: $OUT"
fi

exit 0

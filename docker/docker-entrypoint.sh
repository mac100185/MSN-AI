#!/bin/bash
# Docker Entrypoint Script for MSN-AI
# Version: 1.0.0
# Author: Alan Mac-Arthur García Díaz
# Email: alan.mac.arthur.garcia.diaz@gmail.com
# License: GNU General Public License v3.0
# Description: Intelligent startup script for MSN-AI container

set -eo pipefail

# Enable verbose mode if DEBUG is set
if [ "${DEBUG:-0}" = "1" ]; then
    set -x
fi

# Environment variables with defaults
MSN_AI_PORT=${MSN_AI_PORT:-8000}
OLLAMA_HOST=${OLLAMA_HOST:-ollama:11434}
# La version llega desde el compose (que la toma del fichero VERSION). Si no
# llega, se lee el propio fichero, que tambien esta en la imagen.
MSN_AI_VERSION=${MSN_AI_VERSION:-}
if [ -z "$MSN_AI_VERSION" ] && [ -f /app/VERSION ]; then
    MSN_AI_VERSION="$(head -1 /app/VERSION | tr -d ' \r\n')"
fi
[ -z "$MSN_AI_VERSION" ] && MSN_AI_VERSION="3.1.0"

echo "🐳 MSN-AI v$MSN_AI_VERSION - Docker Container Starting..."
echo "============================================="
echo "📧 Desarrollado por: Alan Mac-Arthur García Díaz"
echo "⚖️ Licencia: GPL-3.0"
echo "🐳 Modo: Docker Container"
echo "============================================="

# Function to wait for Ollama service
wait_for_ollama() {
    echo "🔄 Esperando a que Ollama esté listo..."
    echo "   Host: ${OLLAMA_HOST}"
    local max_attempts=60
    local attempt=1

    while [ $attempt -le $max_attempts ]; do
        # First check basic connectivity
        if curl -s --connect-timeout 5 --max-time 10 "http://${OLLAMA_HOST}/" >/dev/null 2>&1; then
            # Then check API
            if curl -s --connect-timeout 5 --max-time 10 "http://${OLLAMA_HOST}/api/tags" >/dev/null 2>&1; then
                echo "✅ Ollama está listo y respondiendo (intento $attempt)"
                return 0
            else
                if [ $((attempt % 10)) -eq 0 ]; then
                    echo "⏳ Intento $attempt/$max_attempts - API de Ollama iniciándose..."
                fi
            fi
        else
            if [ $((attempt % 10)) -eq 0 ]; then
                echo "⏳ Intento $attempt/$max_attempts - Esperando conexión con Ollama..."
            fi
        fi

        sleep 3
        attempt=$((attempt + 1))
    done

    echo "⚠️ Ollama no responde después de $((max_attempts * 3)) segundos"
    echo ""
    echo "ℹ️  Esto puede ser normal si:"
    echo "   - Es la primera ejecución (Ollama aún descargando modelos)"
    echo "   - Recursos del sistema limitados (CPU/RAM)"
    echo "   - El contenedor Ollama aún está iniciando"
    echo ""
    echo "📝 MSN-AI continuará sin IA (funcionalidad limitada)"
    echo "   Las capacidades de IA estarán disponibles cuando Ollama responda"
    return 1
}

# Function to setup directories
setup_directories() {
    echo "📁 Configurando directorios..."

    # Ensure data directories exist
    mkdir -p /app/data/chats || {
        echo "⚠️ No se pudo crear /app/data/chats"
        return 1
    }
    mkdir -p /app/data/logs || {
        echo "⚠️ No se pudo crear /app/data/logs"
        return 1
    }
    mkdir -p /app/data/config || {
        echo "⚠️ No se pudo crear /app/data/config"
        return 1
    }

    # Set permissions
    chmod 755 /app/data/chats || echo "⚠️ No se pudieron establecer permisos en chats"
    chmod 755 /app/data/logs || echo "⚠️ No se pudieron establecer permisos en logs"
    chmod 755 /app/data/config || echo "⚠️ No se pudieron establecer permisos en config"

    echo "✅ Directorios configurados correctamente"
    ls -la /app/data/
    return 0
}

# Function to check assets
check_assets() {
    echo "🎨 Verificando assets..."

    local missing_assets=0

    # Check critical files
    if [ ! -f "/app/msn-ai.html" ]; then
        echo "❌ Archivo principal msn-ai.html no encontrado"
        missing_assets=$((missing_assets + 1))
    fi

    # Check sounds directory
    if [ ! -d "/app/assets/sounds" ]; then
        echo "❌ Directorio de sonidos no encontrado"
        missing_assets=$((missing_assets + 1))
    else
        # Check sound files
        local sounds=("login.wav" "message_in.wav" "message_out.wav" "nudge.wav" "calling.wav")
        for sound in "${sounds[@]}"; do
            if [ ! -f "/app/assets/sounds/$sound" ]; then
                echo "⚠️ Sonido faltante: $sound"
            fi
        done
    fi

    if [ $missing_assets -eq 0 ]; then
        echo "✅ Todos los assets están presentes"
    else
        echo "⚠️ Se encontraron $missing_assets assets faltantes"
    fi

    return $missing_assets
}

# Function to start web server
start_web_server() {
    echo "🌍 Iniciando servidor web en puerto $MSN_AI_PORT..."

    # Change to app directory to serve files
    cd /app || {
        echo "❌ Error: No se puede acceder al directorio /app"
        echo "   Contenido del directorio actual:"
        ls -la
        exit 1
    }

    # Verify critical files exist
    if [ ! -f "msn-ai.html" ]; then
        echo "❌ Error crítico: No se encuentra msn-ai.html en /app"
        echo "   Contenido de /app:"
        ls -la /app/ | head -20
        echo ""
        echo "💡 Esto indica un problema en la construcción de la imagen Docker"
        echo "   Reconstruye la imagen: docker compose build --no-cache"
        exit 1
    fi

    echo "✅ Archivo principal encontrado: msn-ai.html"
    echo "   Tamaño: $(stat -c%s msn-ai.html 2>/dev/null || echo 'unknown') bytes"

    # Detectar los datos del host para la app (RAM, config de Ollama).
    #
    # En Docker, Ollama corre en OTRO contenedor (servicio "ollama"), asi que
    # el presupuesto de memoria relevante es el limite de ese contenedor, no
    # el del contenedor de la app (512M). El limite esta declarado en
    # docker-compose.yml, que forma parte de la imagen, asi que se puede
    # leer aqui y pasarselo al detector.
    if [ -f "/app/host_info.sh" ]; then
        OLLAMA_RAM_LIMIT=""
        if [ -f "/app/docker/docker-compose.yml" ]; then
            # Extrae el limite "memory:" del servicio ollama.
            #
            # El valor puede ser una expresion de variable de entorno
            # ("${OLLAMA_MEMORY_LIMIT:-4G}"), asi que no se puede filtrar
            # todo lo que no sea digito o letra: hay que quedarse con el
            # PRIMER grupo numero+unidad de la linea.
            OLLAMA_RAM_LIMIT=$(awk '
                /^  ollama:/ { in_ollama=1; next }
                /^  [a-zA-Z]/ { in_ollama=0 }
                in_ollama && /memory:/ {
                    if (match($0, /[0-9]+[KMGTkmgt]?[bB]?/)) {
                        print substr($0, RSTART, RLENGTH);
                    }
                    exit
                }
            ' /app/docker/docker-compose.yml 2>/dev/null)
        fi
        if [ -n "$OLLAMA_RAM_LIMIT" ]; then
            # Convierte "4G" / "512M" / "1048576K" / "8GB" a bytes.
            case "$OLLAMA_RAM_LIMIT" in
                *GB|*gb) HOST_INFO_TOTAL_RAM=$(( ${OLLAMA_RAM_LIMIT%[Gg][Bb]} * 1024 * 1024 * 1024 )) ;;
                *MB|*mb) HOST_INFO_TOTAL_RAM=$(( ${OLLAMA_RAM_LIMIT%[Mm][Bb]} * 1024 * 1024 )) ;;
                *KB|*kb) HOST_INFO_TOTAL_RAM=$(( ${OLLAMA_RAM_LIMIT%[Kk][Bb]} * 1024 )) ;;
                *G|*g)  HOST_INFO_TOTAL_RAM=$(( ${OLLAMA_RAM_LIMIT%[Gg]} * 1024 * 1024 * 1024 )) ;;
                *M|*m)  HOST_INFO_TOTAL_RAM=$(( ${OLLAMA_RAM_LIMIT%[Mm]} * 1024 * 1024 )) ;;
                *K|*k)  HOST_INFO_TOTAL_RAM=$(( ${OLLAMA_RAM_LIMIT%[Kk]} * 1024 )) ;;
                *)      HOST_INFO_TOTAL_RAM=$OLLAMA_RAM_LIMIT ;;
            esac
            export HOST_INFO_TOTAL_RAM
            echo "   ℹ️  Limite de memoria del contenedor de Ollama: $OLLAMA_RAM_LIMIT ($HOST_INFO_TOTAL_RAM bytes)"
        fi
        # El contenedor habla con Ollama por "ollama:11434" (la red interna de
        # Docker), pero el NAVEGADOR usa "http://localhost:11434" (el puerto
        # publicado). El fichero tiene que declarar la del navegador: si no,
        # la app cree que describe otro servidor, lo descarta, y se pierde el
        # limite de RAM del contenedor (que es justo lo que protege las salas
        # de expertos de cargar modelos que no caben).
        OLLAMA_URL_PUBLICA="${OLLAMA_PUBLIC_URL:-http://localhost:11434}"
        bash /app/host_info.sh "http://${OLLAMA_HOST}" /app/host-info.json "$OLLAMA_URL_PUBLICA" 2>/dev/null || true
    fi

    # Informe del hardware y del sistema operativo (E59), como en los
    # lanzadores de macOS, Linux y Windows.
    #
    # DENTRO de un contenedor lo que se ve es el limite del contenedor (o la
    # maquina virtual de Docker Desktop), no el equipo del usuario: el
    # informe lo avisa, para que QA no lo lea como "mi equipo tiene 8 GB".
    if [ -f "/app/tools/informe_entorno.sh" ]; then
        bash /app/tools/informe_entorno.sh /app "$MSN_AI_PORT" 2>/dev/null || true
    fi

    # Try Python first
    #
    # E48: se usa tools/server.py (y no "python3 -m http.server") porque
    # tiene la API que guarda los chats en el disco del contenedor, para que
    # no se pierdan cuando el navegador borre sus datos. La imagen es
    # "python:3.11-slim" (sin Node), asi que esta es la via normal.
    if command -v python3 >/dev/null 2>&1 && [ -f /app/tools/server.py ]; then
        echo "🐍 Usando Python 3 HTTP Server (con la API de los chats)"
        echo "   Comando: python3 /app/tools/server.py $MSN_AI_PORT /app 0.0.0.0"
        exec python3 /app/tools/server.py "$MSN_AI_PORT" /app 0.0.0.0
    elif command -v python3 >/dev/null 2>&1; then
        echo "🐍 Usando Python 3 HTTP Server"
        echo "   Comando: python3 -m http.server $MSN_AI_PORT --bind 0.0.0.0"
        exec python3 -m http.server "$MSN_AI_PORT" --bind 0.0.0.0
    elif command -v python >/dev/null 2>&1 && [ -f /app/tools/server.py ]; then
        echo "🐍 Usando Python HTTP Server (con la API de los chats)"
        echo "   Comando: python /app/tools/server.py $MSN_AI_PORT /app 0.0.0.0"
        exec python /app/tools/server.py "$MSN_AI_PORT" /app 0.0.0.0
    elif command -v python >/dev/null 2>&1; then
        echo "🐍 Usando Python HTTP Server"
        echo "   Comando: python -m http.server $MSN_AI_PORT --bind 0.0.0.0"
        exec python -m http.server "$MSN_AI_PORT" --bind 0.0.0.0
    elif command -v node >/dev/null 2>&1 && [ -f /app/tools/server.mjs ]; then
        # Servidor Node.js incluido en la imagen (sin dependencias, sin red).
        # Dentro del contenedor hay que atar a 0.0.0.0 (no a 127.0.0.1) para
        # que se pueda alcanzar desde fuera: por eso se lo indica.
        echo "📗 Usando Node.js HTTP Server"
        echo "   Comando: node /app/tools/server.mjs $MSN_AI_PORT /app 0.0.0.0"
        exec node /app/tools/server.mjs "$MSN_AI_PORT" /app 0.0.0.0
    else
        echo "❌ No se encontró servidor web disponible"
        echo "   Servidores buscados: python3, python, node"
        exit 1
    fi
}

# Function to log startup info
log_startup_info() {
    echo ""
    echo "🎉 MSN-AI Container iniciado exitosamente!"
    echo "=========================================="
    echo "📱 Puerto: $MSN_AI_PORT"
    echo "🤖 Ollama: $OLLAMA_HOST"
    echo "📁 Datos: /app/data"
    echo "🐳 Container: $(hostname)"
    echo "👤 Usuario: $(whoami)"
    echo "⏰ Inicio: $(date)"
    echo ""
    echo "🌐 Accede a MSN-AI desde tu navegador:"
    echo "   http://localhost:$MSN_AI_PORT/msn-ai.html"
    echo ""
    echo "💡 Para detener el contenedor:"
    echo "   docker-compose down"
    echo ""
    echo "⚠️ IMPORTANTE: Los chats se guardan en volumes persistentes"
    echo "=============================================="
}

# Trap to handle container shutdown
cleanup() {
    echo ""
    echo "🛑 Deteniendo MSN-AI Container..."
    echo "✅ Limpieza completada"
    echo "👋 ¡Gracias por usar MSN-AI v$MSN_AI_VERSION!"
    exit 0
}

trap cleanup SIGTERM SIGINT

# Main execution flow
main() {
    echo "🔧 Iniciando secuencia de arranque..."
    echo "   PID: $$"
    echo "   Usuario: $(whoami)"
    echo "   Directorio actual: $(pwd)"
    echo ""

    # Give system a moment to stabilize
    echo "⏳ Esperando estabilización del sistema (5 segundos)..."
    sleep 5
    echo ""

    # Setup directories
    if ! setup_directories; then
        echo "❌ Error configurando directorios"
        echo "⚠️  Continuando de todas formas..."
    fi
    echo ""

    # Check assets
    if check_assets; then
        echo "✅ Verificación de assets completada"
    else
        echo "⚠️ Algunos assets faltan, pero continuando..."
    fi
    echo ""

    # Wait for Ollama (optional but important)
    echo "🔄 Verificando disponibilidad de IA..."
    if wait_for_ollama; then
        echo "✅ Sistema de IA disponible"
    else
        echo "ℹ️  Sistema de IA no disponible (esto es normal al inicio)"
        echo "   MSN-AI funcionará sin capacidades de IA"
        echo "   Los modelos pueden instalarse más tarde"
    fi
    echo ""

    # Log startup information
    log_startup_info

    # Start web server (this blocks)
    echo "🚀 Iniciando servidor web..."
    echo "   Puerto: $MSN_AI_PORT"
    echo "   Bind: 0.0.0.0"
    echo ""
    start_web_server
}

# Check if running as intended user
if [ "$(id -u)" = "0" ]; then
    echo "⚠️ Ejecutándose como root, esto no es recomendado"
    if command -v gosu >/dev/null 2>&1; then
        echo "   Cambiando a usuario msnai..."
        exec gosu msnai "$0" "$@"
    else
        echo "   gosu no disponible, continuando como root (no recomendado)"
    fi
fi

echo ""
echo "🚀 Ejecutando función principal..."
echo ""

# Run main function with error handling
#
# El codigo de salida se captura INMEDIATAMENTE: si se usara "$?" dentro
# del "if ! main ...", se estaria leyendo el estado del "echo" anterior
# (siempre 0) y el diagnostico no diria nada. Ademas se propaga con
# "exit $rc" en lugar de "exit 1", que perdia el codigo real.
main "$@"
rc=$?
if [ "$rc" -ne 0 ]; then
    echo ""
    echo "❌ Error en la función principal"
    echo "   Código de salida: $rc"
    echo ""
    echo "💡 Soluciones sugeridas:"
    echo "   1. Verifica los logs: docker logs msn-ai-app"
    echo "   2. Revisa recursos del sistema: docker stats"
    echo "   3. Ejecuta diagnóstico: bash linux/docker-diagnostics.sh"
    echo ""
    exit $rc
fi

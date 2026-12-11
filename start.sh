#!/bin/bash
# MSN-AI - Universal Start Script Wrapper
# Author: Alan Mac-Arthur García Díaz
# License: GNU General Public License v3.0
# Description: Detects OS and redirects to appropriate start script
#
# La version se lee del fichero VERSION (fuente unica de verdad). Antes cada
# lanzador imprimia una version distinta (2.1.0 aqui, 1.0.0 en los lanzadores
# por sistema operativo), lo que desconcertaba al usuario.

# Directorio del propio script: permite ejecutarlo desde cualquier sitio
# (antes se usaban rutas relativas y solo funcionaba desde la raiz del repo).
SCRIPT_DIR="$(cd "$(dirname "$0")" 2>/dev/null && pwd)"
[ -z "$SCRIPT_DIR" ] && SCRIPT_DIR="."

MSN_AI_VERSION="$(cat "$SCRIPT_DIR/VERSION" 2>/dev/null | head -1 | tr -d ' \r\n')"
[ -z "$MSN_AI_VERSION" ] && MSN_AI_VERSION="3.1.1"

echo "🚀 MSN-AI v$MSN_AI_VERSION - Universal Launcher"
echo "======================================"
echo "📧 Desarrollado por: Alan Mac-Arthur García Díaz"
echo "⚖️ Licencia: GPL-3.0"
echo ""

# Detect operating system
OS_TYPE=$(uname -s)

case "$OS_TYPE" in
    Linux*)
        echo "🐧 Sistema operativo: Linux"
        echo "📂 Redirigiendo a: linux/start-msnai.sh"
        echo ""

        if [ -f "$SCRIPT_DIR/linux/start-msnai.sh" ]; then
            chmod +x "$SCRIPT_DIR/linux/start-msnai.sh"
            exec bash "$SCRIPT_DIR/linux/start-msnai.sh" "$@"
        else
            echo "❌ Error: No se encuentra linux/start-msnai.sh"
            exit 1
        fi
        ;;

    Darwin*)
        echo "🍎 Sistema operativo: macOS"
        echo "📂 Redirigiendo a: macos/start-msnai-mac.sh"
        echo ""

        if [ -f "$SCRIPT_DIR/macos/start-msnai-mac.sh" ]; then
            chmod +x "$SCRIPT_DIR/macos/start-msnai-mac.sh"
            exec bash "$SCRIPT_DIR/macos/start-msnai-mac.sh" "$@"
        else
            echo "❌ Error: No se encuentra macos/start-msnai-mac.sh"
            exit 1
        fi
        ;;

    CYGWIN*|MINGW*|MSYS*)
        echo "🪟 Sistema operativo: Windows (Git Bash/MSYS)"
        echo "⚠️  Para Windows, use PowerShell y ejecute:"
        echo "   windows\\start-msnai.ps1"
        echo ""
        echo "💡 O abra PowerShell y ejecute:"
        echo "   .\\windows\\start-msnai.ps1 --auto"
        exit 1
        ;;

    *)
        echo "❌ Sistema operativo no soportado: $OS_TYPE"
        echo ""
        echo "💡 Sistemas soportados:"
        echo "   - Linux: bash linux/start-msnai.sh"
        echo "   - macOS: bash macos/start-msnai-mac.sh"
        echo "   - Windows: powershell windows\\start-msnai.ps1"
        exit 1
        ;;
esac

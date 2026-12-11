# MSN-AI - Universal Start Script Wrapper for Windows
# Author: Alan Mac-Arthur García Díaz
# License: GNU General Public License v3.0
# Description: Redirects to appropriate Windows start script
#
# La version se lee del fichero VERSION (fuente unica de verdad).
#
# IMPORTANTE: Si descargaste el proyecto como ZIP (y no con git clone),
# Windows marca los .ps1 como "de Internet" y la politica de ejecucion los
# bloquea. Desbloquealos TODOS antes de continuar:
#
#   Get-ChildItem -Path . -Recurse -Filter *.ps1 | Unblock-File
#
# Este script delega en windows\start-msnai.ps1, que tambien necesita estar
# desbloqueado: por eso el aviso de arriba habla de todo el arbol.

$MSN_AI_VERSION = $null
$versionFile = Join-Path $PSScriptRoot "VERSION"
if (Test-Path $versionFile) {
    $MSN_AI_VERSION = (Get-Content $versionFile -ErrorAction SilentlyContinue |
                        Select-Object -First 1)
}
if (-not $MSN_AI_VERSION) { $MSN_AI_VERSION = "3.1.0" }
$MSN_AI_VERSION = "$MSN_AI_VERSION".Trim()

Write-Host "[START] MSN-AI v$MSN_AI_VERSION - Windows Launcher" -ForegroundColor Cyan
Write-Host "======================================" -ForegroundColor Cyan
Write-Host "[INFO] Desarrollado por: Alan Mac-Arthur García Díaz" -ForegroundColor White
Write-Host "[LICENSE] Licencia: GPL-3.0" -ForegroundColor White
Write-Host "======================================" -ForegroundColor Cyan
Write-Host ""

Write-Host "[WINDOWS] Sistema operativo: Windows" -ForegroundColor Green
Write-Host "[REDIRECT] Redirigiendo a: windows\start-msnai.ps1" -ForegroundColor Yellow
Write-Host ""

# Check if the Windows script exists
$windowsScript = Join-Path $PSScriptRoot "windows\start-msnai.ps1"

if (Test-Path $windowsScript) {
    # Execute the Windows-specific script.
    #
    # Si el .ps1 delegado esta BLOQUEADO (descargado como ZIP: Windows lo
    # marca como "de Internet" y la politica de ejecucion lo veta), el error
    # que sale es generico y no dice que hacer. Se captura y se explica.
    try {
        & $windowsScript @args
    }
    catch {
        $mensaje = "$($_.Exception.Message)"
        # Se cubren los dos motivos por los que Windows veta el script:
        #  - la politica de ejecucion del usuario ("Running scripts is disabled")
        #  - la GPO de la empresa ("MachinePolicy or GroupPolicy"), que IMPIDE
        #    cambiarla con Set-ExecutionPolicy
        if ($mensaje -match "execution of scripts is disabled|scripts is disabled|ps1 cannot be loaded|machinepolicy|grouppolicy|unauthorizedaccess|access is denied|no se puede cargar|signar el|firmar el") {
            Write-Host ""
            Write-Host "[ERROR] Windows tiene bloqueada la ejecucion de scripts de PowerShell" -ForegroundColor Red
            Write-Host ""
            Write-Host "[INFO] Opcion 1: desbloquear los scripts de este proyecto" -ForegroundColor Yellow
            Write-Host "   1. Set-ExecutionPolicy -ExecutionPolicy RemoteSigned -Scope CurrentUser" -ForegroundColor White
            Write-Host "   2. Get-ChildItem -Path . -Recurse -Filter *.ps1 | Unblock-File" -ForegroundColor White
            Write-Host "   (el paso 2 solo hace falta si descargaste el proyecto como ZIP)" -ForegroundColor DarkGray
            Write-Host ""
            Write-Host "[INFO] Opcion 2 (si la empresa tiene GPO y no deja cambiar la politica):" -ForegroundColor Yellow
            Write-Host "   powershell -ExecutionPolicy Bypass -File .\start.ps1 --auto" -ForegroundColor White
            Write-Host "   (el Bypass vale solo para esa ejecucion y no cambia nada del equipo)" -ForegroundColor DarkGray
            Write-Host ""
            exit 1
        }
        throw
    }
} else {
    Write-Host "[ERROR] Error: No se encuentra windows\start-msnai.ps1" -ForegroundColor Red
    Write-Host ""
    Write-Host "[INFO] Asegúrate de que la estructura del proyecto esté intacta" -ForegroundColor Yellow
    exit 1
}

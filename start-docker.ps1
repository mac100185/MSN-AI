# MSN-AI - Universal Docker Start Script Wrapper for Windows
# Author: Alan Mac-Arthur García Díaz
# License: GNU General Public License v3.0
# Description: Redirects to appropriate Windows docker start script
#
# La version se lee del fichero VERSION (fuente unica de verdad).

$MSN_AI_VERSION = $null
$versionFile = Join-Path $PSScriptRoot "VERSION"
if (Test-Path $versionFile) {
    $MSN_AI_VERSION = (Get-Content $versionFile -ErrorAction SilentlyContinue |
                        Select-Object -First 1)
}
if (-not $MSN_AI_VERSION) { $MSN_AI_VERSION = "3.1.1" }
$MSN_AI_VERSION = "$MSN_AI_VERSION".Trim()

Write-Host "[DOCKER] MSN-AI v$MSN_AI_VERSION - Docker Windows Launcher" -ForegroundColor Cyan
Write-Host "============================================" -ForegroundColor Cyan
Write-Host "[INFO] Desarrollado por: Alan Mac-Arthur García Díaz" -ForegroundColor White
Write-Host "[LICENSE] Licencia: GPL-3.0" -ForegroundColor White
Write-Host "============================================" -ForegroundColor Cyan
Write-Host ""

Write-Host "[WINDOWS] Sistema operativo: Windows" -ForegroundColor Green
Write-Host "[REDIRECT] Redirigiendo a: windows\start-msnai-docker.ps1" -ForegroundColor Yellow
Write-Host ""

# Check if the Windows docker script exists
$windowsDockerScript = Join-Path $PSScriptRoot "windows\start-msnai-docker.ps1"

if (Test-Path $windowsDockerScript) {
    # Execute the Windows-specific docker script
    & $windowsDockerScript @args
} else {
    Write-Host "[ERROR] Error: No se encuentra windows\start-msnai-docker.ps1" -ForegroundColor Red
    Write-Host ""
    Write-Host "[INFO] Asegúrate de que la estructura del proyecto esté intacta" -ForegroundColor Yellow
    exit 1
}

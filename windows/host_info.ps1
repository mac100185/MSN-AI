# ==============================================================================
# MSN-AI - Deteccion de datos del host donde se ejecuta Ollama (Windows)
# ==============================================================================
# El navegador NO puede leer la RAM del servidor de Ollama, y la API de Ollama
# no la expone. Este script se ejecuta en la maquina del SERVIDOR (lo invoca
# el lanzador) y publica el resultado en host-info.json, dentro del directorio
# servido por el servidor web, para que la app lo descargue desde el mismo
# origen.
#
# La app valida que la URL de Ollama registrada aqui coincida con la que
# realmente usa; si no coincide, descarta los datos y degrada a otras fuentes.
#
# Uso:  powershell -ExecutionPolicy Bypass -File host_info.ps1 `
#         [-OllamaUrl "http://localhost:11434"] [-Output ".\host-info.json"] `
#         [-PublicUrl "http://localhost:11434"]
#
# PublicUrl es opcional: es la URL que usara el NAVEGADOR para hablar con ese
# mismo servidor. Solo hace falta cuando son distintas (Docker: el contenedor
# usa "http://ollama:11434" y el navegador "http://localhost:11434"). Sin esto,
# la app descarta el fichero porque cree que describe otro servidor y se pierde
# el limite de RAM (la proteccion de salas de expertos deja de funcionar).
# ==============================================================================
param(
    [string]$OllamaUrl = "http://localhost:11434",
    [string]$Output    = ".\host-info.json",
    [string]$PublicUrl = ""
)

if (-not $PublicUrl) { $PublicUrl = $OllamaUrl }

$ErrorActionPreference = "SilentlyContinue"

# --- RAM total --------------------------------------------------------------
$totalRam = [int64]0
try {
    $cs = Get-CimInstance Win32_ComputerSystem
    if ($cs.TotalPhysicalMemory) { $totalRam = [int64]$cs.TotalPhysicalMemory }
} catch {}

# --- RAM disponible ---------------------------------------------------------
$availRam = [int64]0
try {
    $os = Get-CimInstance Win32_OperatingSystem
    if ($os.FreePhysicalMemory) { $availRam = [int64]$os.FreePhysicalMemory * 1024 }
} catch {}

# --- Nucleos de CPU ---------------------------------------------------------
$cores = 0
try {
    if ($env:NUMBER_OF_PROCESSORS) { $cores = [int]$env:NUMBER_OF_PROCESSORS }
    else { $cores = [int](Get-CimInstance Win32_ComputerSystem).NumberOfLogicalProcessors }
} catch {}

# --- Configuracion de Ollama ------------------------------------------------
# En Windows no es trivial leer el entorno de OTRO proceso, asi que se
# consultan: 1) el entorno actual (el lanzador lo hereda), 2) el registro de
# usuario y de maquina (donde Ollama.app / el servicio leen sus variables).
function Get-OllamaEnvVar([string]$Name) {
    $v = [Environment]::GetEnvironmentVariable($Name, "Process")
    if ($v) { return $v }
    $v = [Environment]::GetEnvironmentVariable($Name, "User")
    if ($v) { return $v }
    $v = [Environment]::GetEnvironmentVariable($Name, "Machine")
    if ($v) { return $v }
    return $null
}

$maxLoaded   = Get-OllamaEnvVar "OLLAMA_MAX_LOADED_MODELS"
$numParallel = Get-OllamaEnvVar "OLLAMA_NUM_PARALLEL"
$keepAlive   = Get-OllamaEnvVar "OLLAMA_KEEP_ALIVE"

# --- Version de Ollama ------------------------------------------------------
$ollamaVersion = $null
try {
    $ver = Invoke-RestMethod -Uri "$OllamaUrl/api/version" -TimeoutSec 2
    if ($ver.version) { $ollamaVersion = [string]$ver.version }
} catch {}

# --- Serializacion ----------------------------------------------------------
function Json-OrNull($Value) {
    if ($null -eq $Value -or "$Value" -eq "") { return "null" }
    return '"' + ($Value -replace '\\', '\\\\' -replace '"', '\"') + '"'
}

$info = [ordered]@{
    schema                = 1
    os                    = "Windows"
    arch                  = $env:PROCESSOR_ARCHITECTURE
    ollama_server         = $PublicUrl
    total_ram_bytes       = $totalRam
    available_ram_bytes   = $availRam
    cpu_cores             = $cores
    ollama_version        = (Json-OrNull $ollamaVersion)
    ollama_max_loaded_models = (Json-OrNull $maxLoaded)
    ollama_num_parallel   = (Json-OrNull $numParallel)
    ollama_keep_alive     = (Json-OrNull $keepAlive)
    detected_at           = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
}

$json = $info | ConvertTo-Json -Depth 4
try {
    # Se escribe con File.WriteAllText y UTF-8 SIN BOM en vez de con
    # Out-File: en Windows PowerShell 5.1, "Out-File -Encoding utf8" anade un
    # BOM al principio del fichero y aplica un ancho de linea que puede
    # recortar el JSON. Un JSON con BOM o truncado no lo parsea la app y la
    # deteccion del host se pierde en silencio.
    $utf8SinBom = New-Object System.Text.UTF8Encoding($false)
    [System.IO.File]::WriteAllText($Output, $json, $utf8SinBom)
    Write-Host "   [OK] Datos del host detectados -> $Output" -ForegroundColor Green
} catch {
    Write-Host "   [!] No se pudo generar host-info.json (se usara la deteccion por navegador)" -ForegroundColor Yellow
}

# ==============================================================================
# MSN-AI - Informe del entorno (hardware y sistema operativo) para Windows
# ==============================================================================
# Equivalente a tools/informe_entorno.sh (macOS/Linux), con el MISMO formato
# de salida para que QA pueda comparar los dos informes sin translate.
#
# Que pide QA: al arrancar la app hay que poder decir en que equipo se esta
# ejecutando, para adjuntar ese informe a los reportes de error.
#
# Reglas:
#   - NUNCA falla: si un dato no se puede leer, esa linea se omite. Un
#     lanzador que se para por un dato que no ha podido leer seria peor.
#   - Es rapido: todo lo que se usa son cmdlet de PowerShell (sin instalar
#     nada).
#   - No imprime secretos: nada de variables de entorno ni de credenciales.
#
# Uso:  powershell -ExecutionPolicy Bypass -File tools\informe_entorno.ps1 `
#         [-ProjectRoot "."] [-Port "8080"]
# Ej.:  powershell -ExecutionPolicy Bypass -File tools\informe_entorno.ps1 -ProjectRoot "." -Port 8080
# ==============================================================================
param(
    [string]$ProjectRoot = ".",
    [string]$Port        = "",
    [string]$OllamaUrl   = "http://localhost:11434"
)

$ErrorActionPreference = "SilentlyContinue"
$ProgressPreference    = "SilentlyContinue"

# --- Acumuladores ------------------------------------------------------------
$lineas = New-Object System.Collections.Generic.List[string]

function Add-Line([string]$Texto) {
    $lineas.Add($Texto)
    Write-Host $Texto
}

function Titulo([string]$Texto) {
    Add-Line ""
    Add-Line ("-- " + $Texto + " " + ("-" * [Math]::Max(0, 70 - $Texto.Length)))
}

function Campo([string]$Etiqueta, $Valor) {
    if ($null -eq $Valor) { return }
    $v = "$Valor"
    if ([string]::IsNullOrWhiteSpace($v)) { return }
    Add-Line ("  {0,-18} : {1}" -f $Etiqueta, $v)
}

function Human-Bytes([double]$Bytes) {
    if ($Bytes -le 0) { return "0 B" }
    $u = @("B", "KB", "MB", "GB", "TB")
    $i = 0
    $b = $Bytes
    while ($b -ge 1024 -and $i -lt 4) { $b = $b / 1024; $i++ }
    if ($i -eq 0) { return ("{0} {1}" -f [int]$b, $u[$i]) }
    return ("{0:0.0} {1}" -f $b, $u[$i])
}

# ==============================================================================
# SISTEMA
# ==============================================================================
Add-Line ""
Add-Line "=============================================================="
Add-Line "  INFORME DEL ENTORNO (adjuntalo a los reportes de error)"
Add-Line "=============================================================="

$os        = $null
$cs        = $null
$cpu       = $null

try { $os = Get-CimInstance Win32_OperatingSystem } catch {}
try { $cs = Get-CimInstance Win32_ComputerSystem } catch {}
try { $cpu = Get-CimInstance Win32_Processor } catch {}

Titulo "Sistema"
if ($os) {
    Campo "Sistema operativo" ("Windows " + $os.Caption)
    Campo "Version"         $os.Version
    Campo "Build"           $os.BuildNumber
}
Campo "Arquitectura" $env:PROCESSOR_ARCHITECTURE
Campo "Equipo"        $env:COMPUTERNAME
Campo "Usuario"       $env:USERNAME
Campo "Fecha (local)" (Get-Date).ToString("yyyy-MM-dd HH:mm:ss")
Campo "Fecha (UTC)"   (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")

# Tiempo de arranque: el "uptime" del sistema.
try {
    $proc = Get-CimInstance Win32_OperatingSystem
    if ($proc.LastBootUpTime) {
        $up = (Get-Date) - $proc.LastBootUpTime
        Campo "Arranque" ("hace {0} h {1} min" -f [int]$up.TotalHours, [int]$up.Minutes)
    }
} catch {}

# Contenedor: cambia el techo de RAM y como se detectan los recursos.
$contenedor = "no"
try {
    if (Test-Path "C:\.dockerenv") { $contenedor = "si (Docker)" }
    elseif (Test-Path Env:\CONTAINER) { $contenedor = "si (contenedor)" }
} catch {}
Campo "Contenedor" $contenedor

# ==============================================================================
# CPU
# ==============================================================================
Titulo "CPU"
if ($cpu -and $cpu.Count -gt 0) {
    $c0 = $cpu[0]
    Campo "Modelo"        $c0.Name
    Campo "Nucleos"       ("{0} fisicos / {1} logicos" -f $c0.NumberOfCores, $c0.NumberOfLogicalProcessors)
    if ($c0.MaxClockSpeed) {
        Campo "Frecuencia" ("{0:0.00} GHz" -f ([double]$c0.MaxClockSpeed / 1000))
    }
} elseif ($cs) {
    Campo "Nucleos" ("{0} logicos" -f $cs.NumberOfLogicalProcessors)
}

# Carga media: no hay equivalente en Windows; se muestra el uso de CPU.
try {
    $carga = (Get-Counter "\Processor(_Total)\% Processor Time" -ErrorAction SilentlyContinue).CounterSamples[0].CookedValue
    if ($carga) { Campo "Uso de CPU" ("{0:0} %" -f $carga) }
} catch {}

# ==============================================================================
# MEMORIA
# ==============================================================================
Titulo "Memoria"
$ramTotal = [int64]0
$ramLibre = [int64]0
if ($os) {
    if ($os.TotalVisibleMemorySize) { $ramTotal = [int64]$os.TotalVisibleMemorySize * 1024 }
    if ($os.FreePhysicalMemory)    { $ramLibre  = [int64]$os.FreePhysicalMemory * 1024 }
}
if ($ramTotal -le 0 -and $cs -and $cs.TotalPhysicalMemory) {
    $ramTotal = [int64]$cs.TotalPhysicalMemory
}
$ramUsada = $ramTotal - $ramLibre
if ($ramUsada -lt 0) { $ramUsada = 0 }

Campo "Total"      (Human-Bytes $ramTotal)
Campo "Usada"      (Human-Bytes $ramUsada)
Campo "Disponible" (Human-Bytes $ramLibre)

# Archivo de paginacion: es el "swap" de Windows.
try {
    $pf = Get-CimInstance Win32_PageFileUsage
    if ($pf -and $pf.Count -gt 0) {
        $pfUsado = 0
        $pfTotal = 0
        foreach ($p in $pf) {
            $pfUsado += [int64]$p.CurrentUsage * 1024
            $pfTotal += [int64]$p.AllocatedBaseSize * 1024
        }
        Campo "Swap" ((Human-Bytes $pfUsado) + " de " + (Human-Bytes $pfTotal))
    }
} catch {}

# ==============================================================================
# GPU
# ==============================================================================
Titulo "GPU"
$hayGpu = $false
$gpuNombre = ""
$gpusVistas = @()
try {
    $gpus = Get-CimInstance Win32_VideoController
    foreach ($g in $gpus) {
        # La Microsoft Basic Render Driver es la de por defecto: no informa nada.
        if ($g.Name -match "Basic Render|Basic Display|Remote Display") { continue }
        $hayGpu = $true
        $gpusVistas += $g
        if (-not $gpuNombre) { $gpuNombre = $g.Name }
    }
} catch {}
if (-not $hayGpu) {
    Campo "GPU" "no detectada (o sin permisos para verla)"
}

# E85: QUE VA A HACER OLLAMA CON ESA GPU.
#
# Esto es lo que faltaba en el informe del 16/12/2026 (QA): el equipo
# tenia una Intel Arc 140T (4 GB de VRAM, 15 GB de memoria compartida) y el
# informe daba la impresion de que la GPU se estaba usando. NO se usa:
#
#   - Ollama en WINDOWS solo acelera con NVIDIA (CUDA) o AMD (ROCm).
#   - Intel NO tiene backend estable en Windows (el de SYCL es de Linux y
#     experimental).
#
# Con una GPU Intel, TODOS los modelos locales van por CPU: las respuestas
# tardan muchisimo mas y se agotan los tiempos de espera (en la ronda del
# 16/12/2026 la respuesta de qwen3.5:0.8b se corto a media linea por
# eso, y un participante de la sala local devolvio "el modelo agoto el
# tiempo pensando antes de responder").
#
# Sin este dato, quien lee el informe no puede distinguir "el equipo va
# lento" de "la app va lenta".
#
# OJO: se miran TODAS las GPU, no solo la primera. En un portatil con la
# Intel integrada y la NVIDIA dedicada (lo mas comun), Ollama usa la NVIDIA:
# si se mirase solo la Intel, el informe diria "va por CPU" cuando en
# realidad va por GPU (al reves, igual de engañoso).
if ($hayGpu) {
    $gpuAceleradora = $null
    foreach ($g in $gpusVistas) {
        if ($g.Name -match "NVIDIA|GeForce|RTX|Quadro|Tesla") { $gpuAceleradora = $g; break }
    }
    if (-not $gpuAceleradora) {
        foreach ($g in $gpusVistas) {
            if ($g.Name -match "AMD|Radeon|RX ") { $gpuAceleradora = $g; break }
        }
    }

    # La GPU que se describe es la que Ollama usaria (si la hay); si no, la
    # primera (que es la integrada, y ya se avisara de que no sirve).
    $gpuDescrita = $gpuAceleradora
    if (-not $gpuDescrita) { $gpuDescrita = $gpusVistas[0] }
    Campo "Modelo" $gpuDescrita.Name
    if ($gpuDescrita.AdapterRAM) { Campo "VRAM" (Human-Bytes ([double]$gpuDescrita.AdapterRAM)) }
    if ($gpuDescrita.DriverVersion) { Campo "Driver" $gpuDescrita.DriverVersion }
    if ($gpusVistas.Count -gt 1) {
        Campo "Otras GPU" (($gpusVistas | ForEach-Object { $_.Name }) -join "; ")
    }

    if ($gpuAceleradora) {
        if ($gpuAceleradora.Name -match "NVIDIA|GeForce|RTX|Quadro|Tesla") {
            $aceleracion = "si (NVIDIA/CUDA: Ollama la usara)"
        }
        else {
            $aceleracion = "si (AMD/ROCm: Ollama la usara si el driver ROCm esta instalado)"
        }
    }
    elseif ($gpuNombre -match "Intel|Arc |Iris|UHD|Iris Xe") {
        $aceleracion = "NO (Ollama en Windows solo acelera con NVIDIA o AMD: esta GPU es INTEL, asi que los modelos locales iran POR CPU y tardaran mucho mas)"
    }
    else {
        $aceleracion = "no se sabe (GPU no reconocida; si no es NVIDIA ni AMD, los modelos iran por CPU)"
    }
    Campo "Aceleracion de Ollama" $aceleracion
}

# ==============================================================================
# DISCO
# ==============================================================================
Titulo "Disco"
try {
    $raiz = Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='C:'"
    if ($raiz) {
        $libre = [double]$raiz.FreeSpace
        $tam   = [double]$raiz.Size
        $usado = 0
        if ($tam -gt 0) { $usado = [int](($tam - $libre) / $tam * 100) }
        $textoDisco = "{0} libres de {1} ({2}% usado)" -f (Human-Bytes $libre), (Human-Bytes $tam), $usado
        Campo "Sistema (C:)" $textoDisco
    }
} catch {}

if (Test-Path $ProjectRoot) {
    try {
        # La letra de unidad de donde vive el proyecto (p. ej. "C").
        $unidad = (Get-Item $ProjectRoot -ErrorAction SilentlyContinue).PSDrive.Name
        if ($unidad) {
            $raiz = Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='$($unidad):'"
            if ($raiz) {
                $libre = [double]$raiz.FreeSpace
                $tam   = [double]$raiz.Size
                $usado = 0
                if ($tam -gt 0) { $usado = [int](($tam - $libre) / $tam * 100) }
                $textoDisco = "{0} libres de {1} ({2}% usado)" -f (Human-Bytes $libre), (Human-Bytes $tam), $usado
                # Si el proyecto esta en otra unidad, se dice cual es: si no,
                # parece que el disco del sistema y el del proyecto son el mismo.
                if ($unidad -ne "C") { $textoDisco = "$textoDisco, en la unidad $($unidad.ToUpper()):" }
                Campo "Proyecto" $textoDisco
            }
        }
    } catch {}

    # Tamano de la app SIN tmp_msn/ (ahi esta lo que el usuario ha clonado
    # para referencia: no es parte de la app y desorienta).
    try {
        $bytes = 0
        Get-ChildItem -Path $ProjectRoot -Force -ErrorAction SilentlyContinue |
            Where-Object { $_.Name -ne "tmp_msn" -and $_.Name -ne ".git" } |
            ForEach-Object {
                if ($_.PSIsContainer) {
                    $suma = (Get-ChildItem -Path $_.FullName -Recurse -Force -File -ErrorAction SilentlyContinue |
                                Measure-Object -Property Length -Sum)
                    if ($suma.Sum) { $bytes += [int64]$suma.Sum }
                } else {
                    $bytes += [int64]$_.Length
                }
            }
        Campo "Tamano de la app" ((Human-Bytes $bytes) + " (sin tmp_msn/)")
    } catch {}
}

# ==============================================================================
# RED
# ==============================================================================
Titulo "Red"
$ip = "no detectada"
try {
    $adapt = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
        Where-Object { $_.IPAddress -notlike "127.*" -and $_.IPAddress -notlike "169.254.*" } |
        Select-Object -First 1
    if ($adapt) { $ip = $adapt.IPAddress }
} catch {}
Campo "IP local" $ip
if ($Port) { Campo "Puerto de la app" $Port }

# ==============================================================================
# SOFTWARE
# ==============================================================================
Titulo "Software"
try {
    $vf = Join-Path $ProjectRoot "VERSION"
    if (Test-Path $vf) {
        Campo "MSN-AI" ("v" + ((Get-Content $vf -Raw -ErrorAction SilentlyContinue) -replace "\s", ""))
    }
} catch {}

try {
    $nodeCmd = Get-Command node -ErrorAction SilentlyContinue
    if ($nodeCmd) { Campo "Node.js" (& node --version 2>$null) }
} catch {}
try {
    $pyCmd = Get-Command python -ErrorAction SilentlyContinue
    if ($pyCmd) { Campo "Python" (& python --version 2>$null) }
} catch {}

$ollamaVersion = $null
# E85: se reintenta. Ollama puede estar ocupado (sirviendo un modelo) o
# justo arrancando: un solo intento de 2 s daba "no responde" en un equipo
# que estaba PERFECTO (medido el 16/12/2026 en el informe de la QA: el
# lanzador veia los 9 modelos y la app funciono toda la sesion, pero el
# informe decia que Ollama no respondia).
for ($intento = 1; $intento -le 3 -and -not $ollamaVersion; $intento++) {
    try {
        $ver = Invoke-RestMethod -Uri "$OllamaUrl/api/version" -TimeoutSec 5
        if ($ver.version) { $ollamaVersion = [string]$ver.version }
    } catch {
        if ($intento -lt 3) { Start-Sleep -Seconds 2 }
    }
}
if ($ollamaVersion) {
    Campo "Ollama" ("$ollamaVersion ($OllamaUrl)")
} else {
    Campo "Ollama" "no responde en $OllamaUrl (tras 3 intentos)"
}

# Modelos cargados en RAM (importa: es lo que ocupa la memoria).
if ($ollamaVersion) {
    try {
        $ps = Invoke-RestMethod -Uri "$OllamaUrl/api/ps" -TimeoutSec 2
        $nombres = @()
        $ramModelos = [int64]0
        $vramModelos = [int64]0
        if ($ps.models) {
            foreach ($m in $ps.models) {
                if ($m.name -and $nombres.Count -lt 5) { $nombres += $m.name }
                if ($m.size)     { $ramModelos  += [int64]$m.size }
                if ($m.size_vram){ $vramModelos += [int64]$m.size_vram }
            }
        }
        if ($nombres.Count -gt 0) {
            Campo "Modelos en RAM" ($nombres -join ", ")
        } else {
            Campo "Modelos en RAM" "ninguno (Ollama no tiene ninguno cargado)"
        }
        if ($vramModelos -gt 0) { Campo "VRAM en uso" (Human-Bytes $vramModelos) }
        if ($ramModelos  -gt 0) { Campo "RAM de los modelos" (Human-Bytes $ramModelos) }
    } catch {}
}

# ==============================================================================
# NOTAS PARA QUIEN ANALICE EL INFORME
# ==============================================================================
Titulo "Notas"
Add-Line "  - La RAM disponible es la que puede usar Ollama para los modelos locales."
Add-Line "  - Si Ollama va por CPU (sin GPU o sin el driver), las respuestas tardan mucho mas."
Add-Line "  - Mira la linea 'Aceleracion de Ollama': dice si esta GPU se usa o no."
Add-Line "  - Copia este bloque en el reporte del error: con el se sabe si el problema"
Add-Line "    es del equipo (sin RAM, sin GPU) o de la app."
Add-Line ""

# --- Guardar el informe -------------------------------------------------------
try {
    $outDir = Join-Path $ProjectRoot "tmp_msn"
    if (-not (Test-Path $outDir)) { New-Item -ItemType Directory -Path $outDir -Force | Out-Null }
    $out = Join-Path $outDir "informe-entorno.txt"
    # UTF-8 SIN BOM: con BOM, algunos editores y el propio bloque pegado en un
    # reporte salen con un caracter raro al principio.
    $utf8SinBom = New-Object System.Text.UTF8Encoding($false)
    [System.IO.File]::WriteAllText($out, ($lineas -join "`r`n"), $utf8SinBom)
    Add-Line ("  Informe guardado en: " + $out)
} catch {
    Write-Host "   [!] No se pudo guardar el informe (sigue estando en pantalla)" -ForegroundColor Yellow
}

exit 0

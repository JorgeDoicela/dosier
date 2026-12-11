# Preparacion UNICA de un proyecto en un servidor IIS. La ejecuta un ADMINISTRADOR (no el usuario
# de despliegue). Crea las carpetas, el pool y las aplicaciones, y da al usuario de despliegue solo
# los permisos que necesita. NO se ha ejecutado aun: revisar cada paso antes de correrlo.
#
# Uso (PowerShell como administrador):
#   .\preparar-sitio.ps1 -Proyecto GestionMecanica -UsuarioDespliegue svc-vita-deploy -SitioIis 'Default Web Site' -Entorno prod
#
# Carpetas de trabajo y respaldo (C:\despliegue\<Proyecto>-<Entorno>, C:\respaldos-despliegue\...): se crean SIN herencia.
# Bajo C:\ los "Usuarios autenticados" heredan Modificar en las subcarpetas y cualquiera podria cambiar el paquete o
# los respaldos que se restauran solos. Si ya existen, se valida el arbol (propietarios y uniones) y, si algo no
# cuadra, el script SE DETIENE: no repara con icacls /T (seguiria uniones). Mismo criterio que plantilla-python-clean-iis.
#
# Solo ASCII a proposito (Windows PowerShell 5.1).
param(
    [Parameter(Mandatory = $true)][string]$Proyecto,
    [Parameter(Mandatory = $true)][string]$UsuarioDespliegue,
    [string]$SitioIis = 'Default Web Site',
    [string]$Raiz = 'C:\inetpub\wwwroot',
    # Igual que desplegar.ps1 -Entorno: las carpetas de trabajo quedan en <Proyecto>-<Entorno>. Vacio = <Proyecto>.
    [string]$Entorno = ''
)
$ErrorActionPreference = 'Stop'
Import-Module WebAdministration

if ($Proyecto -notmatch '^[A-Za-z0-9]+$') { throw 'Proyecto: solo letras y numeros.' }
if ($Entorno -and $Entorno -notmatch '^[A-Za-z0-9]+$') { throw 'Entorno: solo letras y numeros.' }

$api = Join-Path $Raiz "api$Proyecto"
$app = Join-Path $Raiz "app$Proyecto"
$pool = "pool-$Proyecto"

$Sufijo = if ($Entorno) { "-$Entorno" } else { '' }
$trabajo = "C:\despliegue\$Proyecto$Sufijo"
$respaldo = "C:\respaldos-despliegue\$Proyecto$Sufijo"
$icacls = "$env:windir\system32\icacls.exe"

# --- Carpetas de trabajo y respaldo protegidas -----------------------------------------------------------------
$SidAdmin = 'S-1-5-32-544'; $SidSystem = 'S-1-5-18'
function Sid-De([string]$Nombre) {
    try { return (New-Object Security.Principal.NTAccount($Nombre)).Translate([Security.Principal.SecurityIdentifier]).Value } catch { return $null }
}
# Propietarios aceptados dentro de trabajo/respaldo: solo Administradores, SYSTEM y la cuenta de despliegue (el pool no escribe ahi).
$Permitidos = @($SidAdmin, $SidSystem, (Sid-De $UsuarioDespliegue)) | Where-Object { $_ }
function Dueno([string]$Ruta) { (Get-Acl -LiteralPath $Ruta).GetOwner([Security.Principal.SecurityIdentifier]).Value }
function Es-Union([string]$Ruta) { [bool]([IO.File]::GetAttributes($Ruta) -band [IO.FileAttributes]::ReparsePoint) }
function Validar-Arbol([string]$Raiz) {
    if (Es-Union $Raiz) { throw "$Raiz es una union o enlace: revisar a mano." }
    if ((Dueno $Raiz) -notin @($SidAdmin, $SidSystem)) { throw "${Raiz}: propietario no permitido ($(Dueno $Raiz)). Revisar a mano." }
    $pila = New-Object System.Collections.Stack; $pila.Push($Raiz)
    while ($pila.Count) {
        foreach ($e in [IO.Directory]::EnumerateFileSystemEntries($pila.Pop())) {
            if (Es-Union $e) { throw "Union o enlace inesperado: $e. Revisar a mano." }
            if ((Dueno $e) -notin $Permitidos) { throw "${e}: propietario no permitido ($(Dueno $e)). Revisar a mano." }
            if ([IO.Directory]::Exists($e)) { $pila.Push($e) }
        }
    }
}
function Crear-Protegida([string]$Ruta) {
    $sec = New-Object Security.AccessControl.DirectorySecurity
    $sec.SetAccessRuleProtection($true, $false)
    foreach ($sid in $SidAdmin, $SidSystem) {
        $s = New-Object Security.Principal.SecurityIdentifier($sid)
        $sec.AddAccessRule((New-Object Security.AccessControl.FileSystemAccessRule($s, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow')))
    }
    $sec.SetOwner((New-Object Security.Principal.SecurityIdentifier($SidAdmin)))
    [void][IO.Directory]::CreateDirectory($Ruta, $sec)
    Validar-Arbol $Ruta   # si otro la creo en medio, su propietario no seria Administradores: se detiene
    if (-not (Get-Acl -LiteralPath $Ruta).AreAccessRulesProtected) { throw "$Ruta no quedo protegida." }
}
function Asegurar-Carpeta([string]$Ruta) {
    if (-not (Test-Path -LiteralPath $Ruta)) { Crear-Protegida $Ruta; return }
    if ((Es-Union $Ruta) -or ((Dueno $Ruta) -notin @($SidAdmin, $SidSystem))) { throw "${Ruta}: union o propietario no permitido. Revisar a mano." }
    # Primero se cierra la raiz (sin /T y con /L: no recorre ni sigue uniones), despues se valida el arbol.
    & $icacls $Ruta /L /inheritance:r /grant:r '*S-1-5-32-544:(OI)(CI)F' /grant:r '*S-1-5-18:(OI)(CI)F' | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "icacls fallo al restringir $Ruta" }
    Validar-Arbol $Ruta
}
foreach ($padre in 'C:\despliegue', 'C:\respaldos-despliegue') {
    if (-not (Test-Path -LiteralPath $padre)) { Crear-Protegida $padre }
    elseif ((Es-Union $padre) -or ((Dueno $padre) -notin @($SidAdmin, $SidSystem))) { throw "$padre no es una carpeta de Administradores o SYSTEM: revisar a mano." }
}
foreach ($d in $trabajo, $respaldo) { Asegurar-Carpeta $d }

# Carpetas de IIS: bajo C:\inetpub heredan permisos sin Modificar para usuarios (no hace falta protegerlas).
New-Item -ItemType Directory -Force -Path $api, $app | Out-Null

# Pool propio, sin codigo administrado: la API .NET corre con el modulo ASP.NET Core.
if (-not (Test-Path "IIS:\AppPools\$pool")) { New-WebAppPool -Name $pool | Out-Null }
Set-ItemProperty "IIS:\AppPools\$pool" -Name managedRuntimeVersion -Value ''

foreach ($par in @(@("api$Proyecto", $api), @("app$Proyecto", $app))) {
    $ruta = "IIS:\Sites\$SitioIis\$($par[0])"
    if (-not (Test-Path $ruta)) { New-WebApplication -Name $par[0] -Site $SitioIis -PhysicalPath $par[1] -ApplicationPool $pool | Out-Null }
}

# El usuario de despliegue escribe en las carpetas del proyecto y en sus carpetas de trabajo, nada mas.
foreach ($carpeta in @($trabajo, $respaldo)) {
    # Recomprobacion justo antes de conceder (y /L: actua sobre la carpeta, nunca sobre el destino de una union).
    if ((Es-Union $carpeta) -or ((Dueno $carpeta) -notin @($SidAdmin, $SidSystem))) { throw "${carpeta}: cambio inesperado. Revisar a mano." }
}
foreach ($carpeta in @($api, $app, $trabajo, $respaldo)) {
    & $icacls $carpeta /L /grant "${UsuarioDespliegue}:(OI)(CI)M" | Out-Null
}
# El pool lee el codigo y escribe logs y subidas de la API.
icacls $api /grant "IIS AppPool\${pool}:(OI)(CI)RX" | Out-Null
foreach ($sub in @('logs', 'Uploads')) {
    $d = Join-Path $api $sub
    New-Item -ItemType Directory -Force -Path $d | Out-Null
    icacls $d /grant "IIS AppPool\${pool}:(OI)(CI)M" | Out-Null
}

Write-Output "Listo: $api y $app sobre el pool $pool."
Write-Output "FALTA (manual): crear $api\appsettings.Production.json con ConnectionStrings:Principal (ver docs/despliegue.md)."
Write-Output "Despues de crearlo, limitar su lectura: icacls $api\appsettings.Production.json /inheritance:r /grant 'IIS AppPool\${pool}:R' 'Administrators:F'"

# Utilidades compartidas por los scripts de infra/. Si usas un perfil aislado de Azure CLI,
# define AZURE_CONFIG_DIR en tu sesión antes de ejecutar los scripts.

function Get-DemoConfig {
  param([string]$Path = (Join-Path $PSScriptRoot '..' 'config' 'local.json'))
  if (-not (Test-Path $Path)) {
    throw "Falta $Path. Copia config/environment.sample.json a config/local.json y completa los valores."
  }
  Get-Content $Path -Raw | ConvertFrom-Json
}

function Assert-AzureCli {
  if (-not (Get-Command az -ErrorAction SilentlyContinue)) { throw 'Azure CLI no está instalado.' }
  $tenant = az account show --query tenantId -o tsv 2>$null
  if (-not $tenant) { throw 'No hay sesión de Azure CLI. Ejecuta az login (o define AZURE_CONFIG_DIR).' }
  return $tenant
}

# Estado del ambiente generado por los scripts (IDs). Vive en .local/, ignorado por git.
$script:StatePath = Join-Path $PSScriptRoot '..' '.local' 'state.json'

function Get-DemoState([string]$Key) {
  if (-not (Test-Path $script:StatePath)) { throw "Falta $($script:StatePath). Ejecuta infra/workspace.ps1." }
  $s = Get-Content $script:StatePath -Raw | ConvertFrom-Json
  if (-not $Key) { return $s }
  $n = $s.$Key
  if (-not $n) { throw "No hay estado '$Key' en .local/state.json. Ejecuta infra/workspace.ps1 -StateKey $Key -LakehouseName <nombre>." }
  # Los Lakehouses adicionales comparten el workspace del estado principal
  [pscustomobject]@{ workspaceId = $s.workspaceId; lakehouseId = $n.lakehouseId; lakehouseName = $n.lakehouseName; sqlServer = $n.sqlServer; sqlEndpointId = $n.sqlEndpointId }
}

function Save-DemoState([hashtable]$Values, [string]$Key) {
  New-Item -ItemType Directory -Force (Split-Path $script:StatePath) | Out-Null
  $cur = if (Test-Path $script:StatePath) { Get-Content $script:StatePath -Raw | ConvertFrom-Json -AsHashtable } else { @{} }
  if ($Key) {
    $sub = if ($cur[$Key]) { $cur[$Key] } else { @{} }
    foreach ($k in $Values.Keys) { $sub[$k] = $Values[$k] }
    $cur[$Key] = $sub
  } else {
    foreach ($k in $Values.Keys) { $cur[$k] = $Values[$k] }
  }
  $cur | ConvertTo-Json -Depth 6 | Set-Content $script:StatePath -Encoding utf8
}
$script:TokenCache = @{}
function Get-AzToken([string]$Resource) {
  $hit = $script:TokenCache[$Resource]
  if ($hit -and $hit.Expires -gt (Get-Date)) { return $hit.Token }
  $t = az account get-access-token --resource $Resource --query accessToken -o tsv
  if (-not $t) { throw "No se pudo obtener un token para $Resource." }
  $script:TokenCache[$Resource] = @{ Token = $t; Expires = (Get-Date).AddMinutes(30) }
  return $t
}

# Llamada a la API REST de Fabric. Sigue operaciones de larga duración (202) hasta que terminan.
function Invoke-Fabric {
  param([string]$Method = 'GET', [Parameter(Mandatory)][string]$Path, $Body, [int]$TimeoutSec = 900, [switch]$NoWait)
  $h = @{ Authorization = "Bearer $(Get-AzToken 'https://api.fabric.microsoft.com')"; 'Content-Type' = 'application/json' }
  $p = @{ Method = $Method; Uri = "https://api.fabric.microsoft.com/v1$Path"; Headers = $h
          SkipHttpErrorCheck = $true; ResponseHeadersVariable = 'rh'; StatusCodeVariable = 'sc' }
  if ($null -ne $Body) { $p.Body = ($Body | ConvertTo-Json -Depth 30) }
  $resp = Invoke-RestMethod @p
  if ($sc -ge 400) { throw "Fabric API $sc en $Method ${Path}: $($resp | ConvertTo-Json -Depth 6 -Compress)" }
  if ($sc -ne 202 -or $NoWait) { if ($NoWait) { return [pscustomobject]@{ Status = $sc; Location = ($rh['Location'] | Select-Object -First 1); Body = $resp } }; return $resp }
  $loc = $rh['Location'] | Select-Object -First 1
  $deadline = (Get-Date).AddSeconds($TimeoutSec)
  while ((Get-Date) -lt $deadline) {
    Start-Sleep -Seconds 5
    $op = Invoke-RestMethod -Uri $loc -Headers @{ Authorization = $h.Authorization } -SkipHttpErrorCheck
    if ($op.status -eq 'Succeeded') {
      try { return Invoke-RestMethod -Uri "$loc/result" -Headers @{ Authorization = $h.Authorization } } catch { return $op }
    }
    if ($op.status -eq 'Failed') { throw "Operación fallida en ${Path}: $($op | ConvertTo-Json -Depth 6 -Compress)" }
  }
  throw "Tiempo agotado esperando $Path."
}


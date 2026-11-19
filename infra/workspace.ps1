#requires -Version 7
<#
.SYNOPSIS Crea (de forma idempotente) el workspace en la capacidad indicada y el Lakehouse con esquemas.
          Guarda los IDs en .local/state.json (ignorado por git).
.EXAMPLE  pwsh infra/workspace.ps1
#>
param([string]$LakehouseName, [string]$StateKey)
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot/lib.ps1"
[void](Assert-AzureCli)
$c = Get-DemoConfig
$lhNombre = if ($LakehouseName) { $LakehouseName } else { $c.fabric.lakehouseName }

$cap = (Invoke-Fabric -Path '/capacities').value | Where-Object { $_.displayName -eq $c.fabric.capacityName }
if (-not $cap) { throw "No se encontró la capacidad '$($c.fabric.capacityName)' (o no tienes permisos sobre ella)." }
if ($cap.state -ne 'Active') { throw "La capacidad está '$($cap.state)'. Ejecuta: pwsh infra/capacity.ps1 -Action Resume" }

$ws = (Invoke-Fabric -Path '/workspaces').value | Where-Object { $_.displayName -eq $c.fabric.workspaceName }
if (-not $ws) {
  Write-Host "Creando workspace $($c.fabric.workspaceName)"
  $ws = Invoke-Fabric -Method POST -Path '/workspaces' -Body @{ displayName = $c.fabric.workspaceName; capacityId = $cap.id }
} elseif ($ws.capacityId -ne $cap.id) {
  Write-Host 'Asignando el workspace a la capacidad'
  Invoke-Fabric -Method POST -Path "/workspaces/$($ws.id)/assignToCapacity" -Body @{ capacityId = $cap.id } | Out-Null
}

$lh = (Invoke-Fabric -Path "/workspaces/$($ws.id)/lakehouses").value | Where-Object { $_.displayName -eq $lhNombre }
if (-not $lh) {
  Write-Host "Creando Lakehouse $lhNombre"
  $lh = Invoke-Fabric -Method POST -Path "/workspaces/$($ws.id)/lakehouses" -Body @{
    displayName = $lhNombre; creationPayload = @{ enableSchemas = $true } }
}
if (-not $lh.id) { $lh = (Invoke-Fabric -Path "/workspaces/$($ws.id)/lakehouses").value | Where-Object { $_.displayName -eq $lhNombre } }

Write-Host 'Esperando el SQL analytics endpoint'
$deadline = (Get-Date).AddMinutes(10)
do {
  $det = Invoke-Fabric -Path "/workspaces/$($ws.id)/lakehouses/$($lh.id)"
  $st = $det.properties.sqlEndpointProperties.provisioningStatus
  if ($st -eq 'Success') { break }
  Start-Sleep -Seconds 10
} while ((Get-Date) -lt $deadline)
if ($st -ne 'Success') { throw "El SQL endpoint no quedó listo (estado: $st)." }

Save-DemoState @{
  workspaceId   = $ws.id
  lakehouseId   = $lh.id
  lakehouseName = $lhNombre
  sqlServer     = $det.properties.sqlEndpointProperties.connectionString
  sqlEndpointId = $det.properties.sqlEndpointProperties.id
} -Key $StateKey
Write-Host 'Listo. IDs guardados en .local/state.json'


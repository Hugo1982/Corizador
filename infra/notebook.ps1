#requires -Version 7
<#
.SYNOPSIS Despliega (crea o actualiza) un notebook en el workspace, enlazado al Lakehouse, y opcionalmente lo ejecuta.
          Los marcadores <lakehouse-id>, <lakehouse-name> y <workspace-id> del archivo se sustituyen en memoria.
.EXAMPLE  pwsh infra/notebook.ps1 -Run
#>
param(
  [string]$File = (Join-Path $PSScriptRoot '..' 'notebooks' 'nb_carga_catalogo.py'),
  [string]$Name = 'nb_carga_catalogo',
  [string]$StateKey,
  [switch]$Run,
  [int]$TimeoutMin = 30
)
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot/lib.ps1"
[void](Assert-AzureCli)
$c = Get-DemoConfig
$s = Get-DemoState -Key $StateKey

$src = (Get-Content $File -Raw -Encoding utf8).Replace('<lakehouse-id>', $s.lakehouseId).Replace('<lakehouse-name>', $s.lakehouseName).Replace('<workspace-id>', $s.workspaceId)
$src = $src -replace "`r`n", "`n"
$definition = @{
  format = 'fabricGitSource'
  parts  = @(@{ path = 'notebook-content.py'; payload = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($src)); payloadType = 'InlineBase64' })
}

$nb = (Invoke-Fabric -Path "/workspaces/$($s.workspaceId)/notebooks").value | Where-Object { $_.displayName -eq $Name }
if (-not $nb) {
  Write-Host "Creando notebook $Name"
  $null = Invoke-Fabric -Method POST -Path "/workspaces/$($s.workspaceId)/notebooks" -Body @{ displayName = $Name; definition = $definition }
  $nb = (Invoke-Fabric -Path "/workspaces/$($s.workspaceId)/notebooks").value | Where-Object { $_.displayName -eq $Name }
} else {
  Write-Host "Actualizando notebook $Name"
  $null = Invoke-Fabric -Method POST -Path "/workspaces/$($s.workspaceId)/notebooks/$($nb.id)/updateDefinition" -Body @{ definition = $definition }
}
Save-DemoState @{ "notebook_$Name" = $nb.id } -Key $StateKey

if ($Run) {
  Write-Host 'Ejecutando el notebook (la primera sesión de Spark tarda un par de minutos)'
  $job = Invoke-Fabric -Method POST -Path "/workspaces/$($s.workspaceId)/items/$($nb.id)/jobs/instances?jobType=RunNotebook" -Body @{ executionData = @{} } -NoWait
  $loc = $job.Location
  if (-not $loc) { throw 'La API no devolvió la ubicación del trabajo.' }
  $deadline = (Get-Date).AddMinutes($TimeoutMin)
  $h = @{ Authorization = "Bearer $(Get-AzToken 'https://api.fabric.microsoft.com')" }
  do {
    Start-Sleep -Seconds 15
    $st = Invoke-RestMethod -Uri $loc -Headers $h
    Write-Host "  estado: $($st.status)"
  } while (($st.status -in @('NotStarted', 'InProgress')) -and ((Get-Date) -lt $deadline))
  if ($st.status -ne 'Completed') { throw "El notebook terminó en '$($st.status)': $($st.failureReason | ConvertTo-Json -Compress)" }
  Write-Host 'Notebook completado.'
}

#requires -Version 7
<#
.SYNOPSIS Consulta, reanuda o pausa la capacidad de Fabric configurada.
.EXAMPLE  pwsh infra/capacity.ps1 -Action Resume
#>
param(
  [ValidateSet('Status', 'Resume', 'Pause')][string]$Action = 'Status',
  [int]$TimeoutSec = 900
)
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot/lib.ps1"
[void](Assert-AzureCli)
$c = Get-DemoConfig
$base = "https://management.azure.com/subscriptions/$($c.subscriptionId)/resourceGroups/$($c.fabric.capacityResourceGroup)/providers/Microsoft.Fabric/capacities/$($c.fabric.capacityName)"
$api = 'api-version=2023-11-01'

function Get-State { (az rest --method get --url "${base}?$api" --query properties.state -o tsv) }

function Wait-State([string]$target) {
  $deadline = (Get-Date).AddSeconds($TimeoutSec)
  do {
    $s = Get-State
    Write-Host "  estado: $s"
    if ($s -eq $target) { return }
    Start-Sleep -Seconds 15
  } while ((Get-Date) -lt $deadline)
  throw "La capacidad no llegó a '$target' en $TimeoutSec s."
}

switch ($Action) {
  'Status' { Get-State }
  'Resume' {
    if ((Get-State) -ne 'Active') { az rest --method post --url "${base}/resume?$api" | Out-Null }
    Wait-State 'Active'
  }
  'Pause' {
    if ((Get-State) -ne 'Paused') { az rest --method post --url "${base}/suspend?$api" | Out-Null }
    Wait-State 'Paused'
  }
}

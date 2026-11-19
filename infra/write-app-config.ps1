#requires -Version 7
<#
.SYNOPSIS Genera cotizador-app/packages/functions/src/app-config.ts (ignorado por git) a partir de
          config/local.json y .local/state.json. Es el único lugar donde viven los valores del ambiente.
.EXAMPLE  pwsh infra/write-app-config.ps1
#>
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot/lib.ps1"
$c = Get-DemoConfig
$s = Get-DemoState

$endpoint = "https://$($c.foundry.accountName).cognitiveservices.azure.com"
$destino = Join-Path $PSScriptRoot '..' 'cotizador-app' 'packages' 'functions' 'src' 'app-config.ts'
@"
// Generado por infra/write-app-config.ps1. No se versiona: contiene valores de tu ambiente.
export const APP_CONFIG = {
  foundryEndpoint: '$endpoint',
  foundryApiVersion: '2025-04-01-preview',
  deploymentExtraccion: '$($c.foundry.extractionDeployment)',
  deploymentSeleccion: '$($c.foundry.matchingDeployment)',
  sqlServer: '$($s.sqlServer)',
  sqlDatabase: '$($c.fabric.lakehouseName)',
} as const;
"@ | Set-Content -Path $destino -Encoding utf8
Write-Host "Escrito: $((Resolve-Path $destino).Path)"

#requires -Version 7
<#
.SYNOPSIS Sube un archivo local a la carpeta Files/ del Lakehouse (OneLake).
.EXAMPLE  pwsh infra/upload-onelake.ps1 -LocalPath .\catalogo.csv -RemotePath catalogo/catalogo.csv
#>
param(
  [Parameter(Mandatory)][string]$LocalPath,
  [Parameter(Mandatory)][string]$RemotePath,
  [string]$StateKey
)
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot/lib.ps1"
[void](Assert-AzureCli)
$s = Get-DemoState -Key $StateKey
if (-not (Test-Path $LocalPath)) { throw "No existe $LocalPath" }

$remote = $RemotePath.Replace('\', '/').TrimStart('/')
$root = "https://onelake.dfs.fabric.microsoft.com/$($s.workspaceId)/$($s.lakehouseId)/Files"
$h = @{ Authorization = "Bearer $(Get-AzToken 'https://storage.azure.com')"; 'x-ms-version' = '2023-11-03' }

$dir = ($remote -split '/')[0..(($remote -split '/').Count - 2)] -join '/'
if ($dir) { Invoke-RestMethod -Method Put -Uri "$root/${dir}?resource=directory" -Headers $h -SkipHttpErrorCheck | Out-Null }

$bytes = [System.IO.File]::ReadAllBytes((Resolve-Path $LocalPath))
Invoke-RestMethod -Method Put -Uri "$root/${remote}?resource=file" -Headers $h | Out-Null
Invoke-RestMethod -Method Patch -Uri "$root/${remote}?action=append&position=0" -Headers $h -Body $bytes -ContentType 'application/octet-stream' | Out-Null
Invoke-RestMethod -Method Patch -Uri "$root/${remote}?action=flush&position=$($bytes.Length)" -Headers $h | Out-Null
Write-Host "Subido: Files/$remote ($($bytes.Length) bytes)"

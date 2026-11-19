#requires -Version 7
<#
.SYNOPSIS Crea (de forma idempotente) el grupo de recursos, el recurso de Azure AI Foundry,
          los deployments de modelos y el permiso para que la app los use sin llaves.
.PARAMETER PrincipalType
          User (por defecto, para la demo: la cuenta de quien despliega la app) o ServicePrincipal (producción).
.EXAMPLE  pwsh infra/foundry.ps1
          pwsh infra/foundry.ps1 -PrincipalObjectId <objectId-del-service-principal> -PrincipalType ServicePrincipal
#>
param(
  [string]$PrincipalObjectId,
  [ValidateSet('User', 'ServicePrincipal')][string]$PrincipalType = 'User'
)
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot/lib.ps1"
[void](Assert-AzureCli)
$c = Get-DemoConfig
$sub = $c.subscriptionId; $rg = $c.resourceGroup; $loc = $c.location; $acc = $c.foundry.accountName

Write-Host "Grupo de recursos $rg ($loc)"
az group create -n $rg -l $loc --subscription $sub -o none

$id = az cognitiveservices account show -n $acc -g $rg --subscription $sub --query id -o tsv 2>$null
if (-not $id) {
  Write-Host "Creando recurso Foundry $acc"
  az cognitiveservices account create -n $acc -g $rg -l $loc --subscription $sub `
    --kind AIServices --sku S0 --custom-domain $acc --yes -o none
  $id = az cognitiveservices account show -n $acc -g $rg --subscription $sub --query id -o tsv
}

# Solo autenticación con Microsoft Entra (sin llaves)
az resource update --ids $id --set properties.disableLocalAuth=true -o none

$existing = @(az cognitiveservices account deployment list -n $acc -g $rg --subscription $sub --query '[].name' -o tsv)
foreach ($d in $c.foundry.deployments) {
  if ($existing -contains $d.name) { Write-Host "Deployment $($d.name) ya existe"; continue }
  Write-Host "Desplegando $($d.name) = $($d.model) $($d.version) ($($d.sku), $($d.capacity)K TPM)"
  az cognitiveservices account deployment create -n $acc -g $rg --subscription $sub `
    --deployment-name $d.name --model-name $d.model --model-version $d.version --model-format OpenAI `
    --sku-name $d.sku --sku-capacity $d.capacity -o none
}

if (-not $PrincipalObjectId) {
  if ($PrincipalType -ne 'User') { throw 'Con -PrincipalType ServicePrincipal indica -PrincipalObjectId.' }
  $PrincipalObjectId = az ad signed-in-user show --query id -o tsv
}
Write-Host "Asignando el rol Cognitive Services OpenAI User a la identidad de la app ($PrincipalType)"
az role assignment create --assignee-object-id $PrincipalObjectId --assignee-principal-type $PrincipalType `
  --role 'Cognitive Services OpenAI User' --scope $id -o none

$endpoint = az cognitiveservices account show -n $acc -g $rg --subscription $sub --query properties.endpoint -o tsv
Write-Host "Listo. Endpoint: $endpoint"

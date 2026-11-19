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

#requires -Version 7
<# Activa los hooks versionados y, si existe la lista local de bloqueo, exige su presencia. #>
$ErrorActionPreference = 'Stop'
$root = (git rev-parse --show-toplevel).Trim()
Push-Location $root
try {
  git config --local core.hooksPath .githooks
  git update-index --add --chmod=+x .githooks/pre-commit .githooks/pre-push 2>$null
  $dir = if ($env:REPO_GUARD_DIR) { $env:REPO_GUARD_DIR } else { Join-Path $HOME '.repo-guard' }
  if (Test-Path (Join-Path $dir '*.denylist.txt')) {
    git config --local repo-guard.requireDenylist true
    Write-Host "Hooks activos. Lista local de bloqueo requerida ($dir)."
  } else {
    Write-Host 'Hooks activos (solo reglas genéricas: no se encontró lista local de bloqueo).'
  }
} finally { Pop-Location }

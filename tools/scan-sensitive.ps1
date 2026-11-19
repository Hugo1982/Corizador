#requires -Version 7
<#
.SYNOPSIS
  Escáner de datos sensibles del repo: reglas genéricas + lista local de bloqueo.

.DESCRIPTION
  Modos (se pueden combinar):
    -Staged    contenido en el índice de git (pre-commit)
    -All       archivos versionados y no ignorados del árbol de trabajo
    -History   líneas añadidas en todo el historial (antes de publicar)
    -SelfTest  prueba las reglas con datos sintéticos

  La lista local de bloqueo vive FUERA del repo: $HOME\.repo-guard\*.denylist.txt
  (o la carpeta de REPO_GUARD_DIR). Una entrada por línea; prefijo "re:" para regex.
  Nunca se imprime el valor encontrado, solo archivo, línea y regla.

  Exclusiones: línea con "guard:allow", o entradas en .guard-allowlist con el
  formato  regla|glob  (regla "*" = todas). Código de salida: 0 limpio, 1 hallazgos, 2 error.
#>
[CmdletBinding()]
param(
  [switch]$Staged,
  [switch]$All,
  [switch]$History,
  [switch]$SelfTest,
  [string]$DenylistDir = $(if ($env:REPO_GUARD_DIR) { $env:REPO_GUARD_DIR } else { Join-Path $HOME '.repo-guard' })
)

$ErrorActionPreference = 'Stop'

$GuidRx = '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}'

$Rules = @(
  @{ Name = 'guid';              Rx = "\b$GuidRx\b" }
  @{ Name = 'hex32';             Rx = '(?<![0-9a-fA-F])[0-9a-fA-F]{32}(?![0-9a-fA-F])' }
  @{ Name = 'email';             Rx = '[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}'; Ignore = '(?i)@users\.noreply\.github\.com|@example\.(com|org|net)|@contoso\.com$|^git@github\.com|@noreply\.github\.com' }
  @{ Name = 'tenant-domain';     Rx = 'onmicrosoft\.com' }
  @{ Name = 'fabric-host';       Rx = '[a-z0-9]{16,}\.pbidedicated\.windows\.net|[a-z0-9-]+\.webapp\.fabricapps\.net' }
  @{ Name = 'publishable-key';   Rx = '\bpk-[A-Za-z0-9]{12,}' }
  @{ Name = 'jwt';               Rx = 'eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}' }
  @{ Name = 'bearer-token';      Rx = 'Bearer\s+[A-Za-z0-9._~+/=-]{30,}' }
  @{ Name = 'github-token';      Rx = '\bgh[pousr]_[A-Za-z0-9]{20,}' }
  @{ Name = 'api-key';           Rx = '\bsk-[A-Za-z0-9]{20,}' }
  @{ Name = 'storage-secret';    Rx = '(AccountKey|SharedAccessKey|SharedAccessSignature)\s*=\s*[A-Za-z0-9+/=%&.-]{10,}|[?&]sig=[A-Za-z0-9%]{20,}' }
  @{ Name = 'private-key';       Rx = '-----BEGIN [A-Z ]*PRIVATE KEY-----' }
  @{ Name = 'secret-assignment'; Rx = '(?i)\b(client_?secret|password|passwd|pwd|api[_-]?key)\b["'']?\s*[:=]\s*["'']?(?![<$@%{(])[^\s"''<>`]{8,}'; Ignore = 'process\.env|ctx\.|\.Secrets\.' }
  @{ Name = 'local-path';        Rx = '[A-Za-z]:\\Users\\[^\\\s"'']+|/Users/[^/\s]+/|/home/[^/\s]+/' }
  @{ Name = 'azure-endpoint';    Rx = 'https://[a-z0-9][a-z0-9-]{2,}\.(services\.ai|cognitiveservices|openai)\.azure\.com' }
  @{ Name = 'azure-profile-dir'; Rx = '\.azure-[a-z0-9]+' }
)

$BlockedPaths = @(
  '(^|/)\.env($|\.)', '\.deployments\.json$', 'local\.settings\.json$', '(^|/)config/local\.json$',
  '\.(pem|pfx|p12|key)$', '(^|/)Productos[^/]*\.csv$', '(^|/)Skill\.txt$', '(^|/)\.local/', '(^|/)private/', '\.local$'
)

# Las reglas se precompilan: con más de 15 patrones la caché estática de .NET los recompilaría en cada línea.
foreach ($r in $Rules) {
  $r.Rx = [regex]::new($r.Rx)
  if ($r.Ignore) { $r.Ignore = [regex]::new($r.Ignore) }
}

function Get-RepoRoot { (git rev-parse --show-toplevel 2>$null).Trim() }

function Read-Denylist {
  param([string]$Dir)
  $items = @()
  if (-not (Test-Path $Dir)) { return $items }
  foreach ($f in Get-ChildItem $Dir -Filter '*.denylist.txt' -File) {
    $n = 0
    foreach ($line in Get-Content $f.FullName -Encoding utf8) {
      $n++
      $t = $line.Trim()
      if (-not $t -or $t.StartsWith('#')) { continue }
      $rx = if ($t.StartsWith('re:')) { $t.Substring(3) } else { [regex]::Escape($t) }
      $items += [pscustomobject]@{ Id = "$($f.BaseName)#$n"; Rx = [regex]::new($rx, 'IgnoreCase') }
    }
  }
  return $items
}

function Read-Allowlist {
  param([string]$Root)
  $p = Join-Path $Root '.guard-allowlist'
  $out = @()
  if (Test-Path $p) {
    foreach ($l in Get-Content $p -Encoding utf8) {
      $t = $l.Trim()
      if (-not $t -or $t.StartsWith('#')) { continue }
      $parts = $t.Split('|', 2)
      if ($parts.Count -eq 2) { $out += [pscustomobject]@{ Rule = $parts[0].Trim(); Glob = $parts[1].Trim() } }
    }
  }
  return $out
}

function Test-Allowed {
  param($Allow, [string]$Rule, [string]$Path)
  foreach ($a in $Allow) {
    if (($a.Rule -eq '*' -or $a.Rule -eq $Rule) -and ($Path -like $a.Glob)) { return $true }
  }
  return $false
}

function Test-BlockedPath {
  param([string]$Path)
  foreach ($rx in $BlockedPaths) { if ($Path -match $rx) { return $true } }
  return $false
}

function Find-InLine {
  param([string]$Line, $Deny)
  if ($Line -match 'guard:allow') { return @() }
  $hits = @()
  foreach ($rule in $Rules) {
    foreach ($m in $rule.Rx.Matches($Line)) {
      if ($rule.Ignore -and $rule.Ignore.IsMatch($m.Value)) { continue }
      $hits += $rule.Name
      break
    }
  }
  foreach ($d in $Deny) { if ($d.Rx.IsMatch($Line)) { $hits += "denylist:$($d.Id)" } }
  return $hits
}

function Test-TextBlob {
  param([string]$Text, [string]$Path, $Deny, $Allow, [string]$Where = '')
  # Prefiltro: una sola pasada compilada sobre todo el texto; solo se analiza línea por línea si hay una coincidencia posible.
  if ($script:QuickRx -and -not $script:QuickRx.IsMatch($Text)) { return @() }
  $findings = @()
  $i = 0
  foreach ($line in ($Text -split "`r?`n")) {
    $i++
    foreach ($h in (Find-InLine -Line $line -Deny $Deny)) {
      $ruleKey = ($h -split ':')[0]
      if (Test-Allowed -Allow $Allow -Rule $ruleKey -Path $Path) { continue }
      $findings += [pscustomobject]@{ Where = $Where; Path = $Path; Line = $i; Rule = $h }
    }
  }
  return $findings
}

function Test-IsBinary {
  param([byte[]]$Bytes)
  $n = [Math]::Min($Bytes.Length, 8192)
  for ($k = 0; $k -lt $n; $k++) { if ($Bytes[$k] -eq 0) { return $true } }
  return $false
}

function Get-NormalizedPath { param([string]$p) ($p -replace '\\', '/') }

function Invoke-Scan {
  param([string]$Root, [switch]$Staged, [switch]$All, [switch]$History, [string]$DenylistDir)

  Push-Location $Root
  try {
    $deny = Read-Denylist -Dir $DenylistDir
    $allow = Read-Allowlist -Root $Root
    $partes = @($Rules | ForEach-Object { "(?:$($_.Rx.ToString()))" }) + @($deny | ForEach-Object { "(?:$($_.Rx.ToString()))" })
    $script:QuickRx = [regex]::new('(?:' + ($partes -join '|') + ')', [System.Text.RegularExpressions.RegexOptions]::Compiled -bor [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
    $require = (git config --local --get repo-guard.requireDenylist 2>$null)
    if ($deny.Count -eq 0) {
      if ($require -eq 'true') { Write-Error "Lista local de bloqueo no encontrada en '$DenylistDir' y repo-guard.requireDenylist=true."; exit 2 }
      Write-Warning 'Sin lista local de bloqueo: solo se aplican las reglas genéricas.'
    }

    $findings = @()
    $selfPath = 'tools/scan-sensitive.ps1'

    if ($Staged) {
      $paths = @(git diff --cached --name-only --diff-filter=ACMR -z) -join '' -split "`0" | Where-Object { $_ }
      foreach ($p in $paths) {
        $np = Get-NormalizedPath $p
        if ($np -eq $selfPath -or $np -eq '.guard-allowlist') { continue }
        if (Test-BlockedPath $np) { $findings += [pscustomobject]@{ Where = 'staged'; Path = $np; Line = 0; Rule = 'blocked-file' }; continue }
        $tmp = [System.IO.Path]::GetTempFileName()
        try {
          git show ":$p" > $tmp 2>$null
          $bytes = [System.IO.File]::ReadAllBytes($tmp)
          if (-not (Test-IsBinary $bytes)) {
            $findings += Test-TextBlob -Text ([System.Text.Encoding]::UTF8.GetString($bytes)) -Path $np -Deny $deny -Allow $allow -Where 'staged'
          }
        } finally { Remove-Item $tmp -Force -ErrorAction SilentlyContinue }
      }
    }

    if ($All) {
      $files = @(git ls-files -z; git ls-files -o --exclude-standard -z) -join '' -split "`0" | Where-Object { $_ } | Sort-Object -Unique
      foreach ($p in $files) {
        $np = Get-NormalizedPath $p
        if ($np -eq $selfPath -or $np -eq '.guard-allowlist') { continue }
        if (Test-BlockedPath $np) { $findings += [pscustomobject]@{ Where = 'tree'; Path = $np; Line = 0; Rule = 'blocked-file' }; continue }
        $full = Join-Path $Root $p
        if (-not (Test-Path $full -PathType Leaf)) { continue }
        $bytes = [System.IO.File]::ReadAllBytes($full)
        if (Test-IsBinary $bytes) { continue }
        $findings += Test-TextBlob -Text ([System.Text.Encoding]::UTF8.GetString($bytes)) -Path $np -Deny $deny -Allow $allow -Where 'tree'
      }
    }

    if ($History) {
      $hasCommits = (git rev-parse --verify HEAD 2>$null)
      if ($hasCommits) {
        $commit = ''; $path = ''; $ln = 0
        foreach ($line in (git log --all -p --no-color --format='@@commit %H' -U0 2>$null)) {
          if ($line.StartsWith('@@commit ')) { $commit = $line.Substring(9, 8); continue }
          if ($line.StartsWith('+++ b/')) {
            $path = Get-NormalizedPath $line.Substring(6)
            if ($path -ne $selfPath -and $path -ne '.guard-allowlist' -and (Test-BlockedPath $path)) {
              $findings += [pscustomobject]@{ Where = "history@$commit"; Path = $path; Line = 0; Rule = 'blocked-file' }
            }
            continue
          }
          if ($line.StartsWith('+++') -or $line.StartsWith('---')) { continue }
          if ($line.StartsWith('@@ ')) { if ($line -match '\+(\d+)') { $ln = [int]$Matches[1] - 1 }; continue }
          if ($line.StartsWith('+')) {
            $ln++
            if ($path -eq $selfPath -or $path -eq '.guard-allowlist') { continue }
            if ($script:QuickRx -and -not $script:QuickRx.IsMatch($line)) { continue }
            foreach ($h in (Find-InLine -Line $line.Substring(1) -Deny $deny)) {
              $ruleKey = ($h -split ':')[0]
              if (Test-Allowed -Allow $allow -Rule $ruleKey -Path $path) { continue }
              $findings += [pscustomobject]@{ Where = "history@$commit"; Path = $path; Line = $ln; Rule = $h }
            }
          }
        }
      }
    }

    return $findings
  } finally { Pop-Location }
}

function Invoke-SelfTest {
  $fail = 0
  $deny = @([pscustomobject]@{ Id = 'selftest#1'; Rx = [regex]::new('zzz-valor-bloqueado', 'IgnoreCase') })
  $cases = @(
    @{ Text = "id = $([guid]::NewGuid())";                         Expect = 'guid' }
    @{ Text = "mail = user$('@')tailspin$('.')com";                 Expect = 'email' }
    @{ Text = "tenant = demo$('.')onmicrosoft$('.')com";           Expect = 'tenant-domain' }
    @{ Text = "key = pk-$('A'*14)";                                 Expect = 'publishable-key' }
    @{ Text = "url = https://$('a'*20).pbidedicated$('.')windows$('.')net/x"; Expect = 'fabric-host' }
    @{ Text = "ruta = C:\Users\alguien\proyecto";                  Expect = 'local-path' }
    @{ Text = "password = $('S3cr3t'+'Valor123')";                  Expect = 'secret-assignment' }
    @{ Text = "ep = https://miservicio.openai$('.')azure$('.')com"; Expect = 'azure-endpoint' }
    @{ Text = "x = zzz-valor-bloqueado";                           Expect = 'denylist:selftest#1' }
    @{ Text = "ok = 188380978+stuba83@users.noreply.github.com";   Expect = $null }
    @{ Text = "ep = https://<recurso>.services.ai.azure.com";      Expect = $null }
    @{ Text = "id = $([guid]::NewGuid()) # guard:allow";           Expect = $null }
  )
  foreach ($c in $cases) {
    $hits = @(Find-InLine -Line $c.Text -Deny $deny)
    $ok = if ($c.Expect) { $hits -contains $c.Expect } else { $hits.Count -eq 0 }
    if (-not $ok) { $fail++; Write-Host "FALLA: esperaba '$($c.Expect)', obtuvo '$($hits -join ',')'" -ForegroundColor Red }
  }
  foreach ($p in 'rayfin/.env', 'rayfin/.deployments.json', 'config/local.json', 'data/Productos.csv', 'Skill.txt') {
    if (-not (Test-BlockedPath $p)) { $fail++; Write-Host "FALLA: '$p' deberia estar bloqueado" -ForegroundColor Red }
  }
  if (Test-BlockedPath 'config/environment.sample.json') { $fail++; Write-Host 'FALLA: el sample no debe bloquearse' -ForegroundColor Red }
  if ($fail -eq 0) { Write-Host "SelfTest OK ($($cases.Count) casos de texto + rutas)" -ForegroundColor Green; exit 0 }
  exit 1
}

if ($SelfTest) { Invoke-SelfTest }
if (-not ($Staged -or $All -or $History)) { Write-Host 'Uso: scan-sensitive.ps1 -Staged | -All | -History | -SelfTest'; exit 2 }

$root = Get-RepoRoot
if (-not $root) { Write-Error 'No es un repo git.'; exit 2 }
$res = @(Invoke-Scan -Root $root -Staged:$Staged -All:$All -History:$History -DenylistDir $DenylistDir)
if ($res.Count -gt 0) {
  Write-Host "`nSe encontraron $($res.Count) posible(s) dato(s) sensible(s) (no se muestra el valor):" -ForegroundColor Red
  $res | Sort-Object Where, Path, Line, Rule -Unique | ForEach-Object { Write-Host ("  [{0}] {1}:{2}  regla={3}" -f $_.Where, $_.Path, $_.Line, $_.Rule) -ForegroundColor Red }
  Write-Host "`nCorrige el archivo, o usa 'guard:allow' en la línea / .guard-allowlist si es un falso positivo." -ForegroundColor Yellow
  exit 1
}
Write-Host 'Escaneo limpio.' -ForegroundColor Green
exit 0




# poki_harvest_archive.ps1
# Harvest a Poki HTML5 game into the AHAgames archive layout.
#
#   <OutDir>\<Name>.zip        original package, zip root = the origin host path tree
#   <OutDir>\gameInfo.json     metadata (optional; built by a project-local JSON builder)
#   <OutDir>\art\              portal artwork, extensions fixed by magic bytes
#   <OutDir>\_verify\          runtime evidence + provenance snapshots
#
# Usage:
#   pwsh -File poki_harvest_archive.ps1 -Slug cube-builder -Name Cube_Builder `
#        -ContentGameId <portal content id> -OutDir <archive folder>
#
# Notes / pitfalls this script already handles:
#   * curl.exe on this host fails TLS with CRYPT_E_REVOCATION_OFFLINE -> use --ssl-no-revoke.
#   * The Poki portal page and the games.poki.com wrapper are both needed: the first
#     yields the wrapper URL, the wrapper yields the real CDN gameUri.
#   * Never trust a URL suffix for the image format (Poki serves JPEG from an `f=png`
#     transform); every asset is re-typed from its magic bytes.
#   * Keep this file ASCII-only: PowerShell 5.1 decodes BOM-less files as ANSI and
#     mangles non-ASCII literals.
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)][string]$Slug,
  [Parameter(Mandatory = $true)][string]$Name,
  [Parameter(Mandatory = $true)][int]$ContentGameId,
  [Parameter(Mandatory = $true)][string]$OutDir,
  [string]$Lang = 'zh',
  [string]$ToolsDir = $PSScriptRoot
)

$ErrorActionPreference = 'Stop'
$UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

function Get-Text([string]$Url, [string]$Referer) {
  $h = @{ 'User-Agent' = $UA }
  if ($Referer) { $h['Referer'] = $Referer }
  return (Invoke-WebRequest -Uri $Url -UseBasicParsing -Headers $h).Content
}

function Get-File([string]$Url, [string]$Path, [string]$Referer) {
  $hdr = @('-H', "Referer: $Referer", '-H', "User-Agent: $UA", '-H', 'Accept: */*')
  & curl.exe -sS -L --fail --ssl-no-revoke --retry 3 --retry-delay 2 @hdr -o $Path $Url
  if ($LASTEXITCODE -ne 0) { throw "download failed ($LASTEXITCODE): $Url" }
  return (Get-Item $Path).Length
}

function Get-RealExt([string]$Path) {
  $fs = [IO.File]::OpenRead($Path); $b = New-Object byte[] 12
  $n = $fs.Read($b, 0, 12); $fs.Close()
  if ($b[0] -eq 0x89 -and $b[1] -eq 0x50) { return 'png' }
  if ($b[0] -eq 0xFF -and $b[1] -eq 0xD8) { return 'jpg' }
  $a = -join ($b[0..($n - 1)] | ForEach-Object { if ($_ -ge 32 -and $_ -lt 127) { [char]$_ } else { '.' } })
  if ($a -like 'RIFF*WEBP') { return 'webp' }
  if ($a -like 'GIF8*') { return 'gif' }
  if ($a.Substring(4, 4) -eq 'ftyp') { return 'mp4' }
  return 'bin'
}

# ---------------------------------------------------------------- 1. portal page
Write-Host "[1/6] portal page https://poki.com/$Lang/g/$Slug"
$pageUrl = "https://poki.com/$Lang/g/$Slug"
$page = Get-Text $pageUrl $null
New-Item -ItemType Directory -Force -Path "$OutDir\_verify" | Out-Null
$page | Out-File -Encoding utf8 "$OutDir\_verify\poki_page.$Lang.html"

$m = [regex]::Match($page, '"content"\s*:\s*"(https://games\.poki\.com/[^"]+)"')
if (-not $m.Success) { throw 'content URL not found in portal page' }
$wrapperUrl = $m.Groups[1].Value
Write-Host "      content wrapper: $wrapperUrl"

# ---------------------------------------------------------------- 2. wrapper -> real gameUri
Write-Host '[2/6] games.poki.com wrapper'
$wrapper = Get-Text $wrapperUrl 'https://poki.com/'
$wrapper | Out-File -Encoding utf8 "$OutDir\_verify\poki_games_wrapper.html"
$m = [regex]::Match($wrapper, '"gameUri"\s*:\s*"([^"]+)"')
if (-not $m.Success) { throw 'gameUri not found in wrapper' }
$gameUri = $m.Groups[1].Value
$base = ($gameUri -split '\?')[0]
$base = $base.Substring(0, $base.LastIndexOf('/') + 1)
Write-Host "      game base: $base"

# ---------------------------------------------------------------- 3. mirror payload
Write-Host '[3/6] mirror payload'
$hostPath = ([uri]$base).Host + $([uri]$base).AbsolutePath.TrimEnd('/')
$pkg = Join-Path $OutDir "_stage\ziproot\$($hostPath -replace '/', '\')"
New-Item -ItemType Directory -Force -Path $pkg | Out-Null

$candidates = @('index.html', 'index.js', 'index.pck', 'index.wasm',
  'index.icon.png', 'index.apple-touch-icon.png', 'index.png',
  'index.audio.worklet.js', 'index.audio.position.worklet.js',
  'index.worker.js', 'index.side.wasm', 'index.svg', 'index.manifest.json')
$kept = @()
foreach ($f in $candidates) {
  $dest = Join-Path $pkg $f
  try {
    $len = Get-File ($base + $f) $dest 'https://games.poki.com/'
    $kept += $f
    Write-Host ("      OK   {0,-34} {1}" -f $f, $len)
  }
  catch {
    if (Test-Path $dest) { Remove-Item $dest -Force }
    Write-Host ("      skip {0}" -f $f)
  }
}
if ($kept -notcontains 'index.html') { throw 'index.html missing - mirror incomplete' }

# ---------------------------------------------------------------- 4. artwork
Write-Host '[4/6] artwork'
$art = Join-Path $OutDir 'art'
New-Item -ItemType Directory -Force -Path $art | Out-Null
$rec = ($page -replace '\\u002F', '/') | Select-String -Pattern 'og:image"\s+content="([^"]+)"' -AllMatches
$ogImage = if ($rec.Matches.Count) { $rec.Matches[0].Groups[1].Value } else { $null }
$thumb = [regex]::Match($wrapper, '"thumb"\s*:\s*"([^"]+)"').Groups[1].Value
$targets = @()
if ($ogImage) { $targets += @{ u = $ogImage; f = 'og-image.1200x1200' } }
if ($thumb) { $targets += @{ u = $thumb; f = 'preview.1x1.h264' } }
foreach ($t in $targets) {
  $tmp = Join-Path $art ($t.f + '.src')
  Get-File $t.u $tmp 'https://poki.com/' | Out-Null
  $ext = Get-RealExt $tmp
  Move-Item $tmp (Join-Path $art ($t.f + '.' + $ext)) -Force
  Write-Host ("      {0}.{1}" -f $t.f, $ext)
}
Write-Host '      NOTE: icon/tile/preview paths are per-game; fill from the game record'

# ---------------------------------------------------------------- 5. game record
Write-Host '[5/6] game record'
$stateJs = Join-Path $ToolsDir 'poki_extract_state.js'
if (Test-Path $stateJs) {
  & node $stateJs "$OutDir\_verify\poki_page.$Lang.html" "$OutDir\_verify\poki_game_record.json"
  if ($LASTEXITCODE -ne 0) { Write-Warning 'game record extraction failed' }
}

# ---------------------------------------------------------------- 6. archive
Write-Host '[6/6] archive'
$zipPath = Join-Path $OutDir "$Name.zip"
if (Test-Path $zipPath) { Remove-Item $zipPath -Force }
& tar.exe -a -c -f $zipPath -C (Join-Path $OutDir '_stage\ziproot') ([uri]$base).Host
Write-Host ("      {0}  {1} bytes  {2} entries" -f $zipPath, (Get-Item $zipPath).Length,
  (& tar.exe -tf $zipPath | Measure-Object).Count)

$buildJs = Join-Path $ToolsDir 'poki_build_gameinfo.js'
if (Test-Path $buildJs) {
  & node $buildJs $OutDir
}

Write-Host ''
Write-Host "DONE. contentGameId=$ContentGameId slug=$Slug -> $OutDir"
Write-Host 'Staging left at <OutDir>\_stage for the runtime check; delete it once verified.'

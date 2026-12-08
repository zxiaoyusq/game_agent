param([switch]$Clean)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path.TrimEnd('\')
$analysis = Join-Path $root 'analysis'
$latest = Join-Path $analysis 'v232_online_candidate'
$final = Join-Path $latest 'release_aha_final_r3'
if (!(Test-Path -LiteralPath (Join-Path $final 'index.html')) -or !(Test-Path -LiteralPath (Join-Path $root 'One_Connect_Pro_V232_AHA_Final_r3.zip'))) { throw 'Final build and ZIP must exist before cleanup.' }

# Protect tracked source, original reference screenshots, artwork and all report links.
$tracked = @(git -C $root -c core.quotepath=false ls-files) | ForEach-Object { $_.Replace('/','\') }
if ($LASTEXITCODE -ne 0) { throw 'Cannot establish Git ownership.' }
Write-Host 'Inventory: protect Git files and report references.'
$protected = [Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
$referenceHtml = @(Get-ChildItem -LiteralPath $root -File -Filter '*.html')
$art = Join-Path $root '美术换皮准备'
if (Test-Path -LiteralPath $art) { $referenceHtml += Get-ChildItem -LiteralPath $art -Recurse -File -Filter '*.html' }
foreach ($h in $referenceHtml) {
    $raw = Get-Content -LiteralPath $h.FullName -Raw
    foreach ($m in [regex]::Matches($raw, '(?i)(?:src|href)\s*=\s*["'']([^"'']+)["'']')) {
        $v = $m.Groups[1].Value
        if ($v.StartsWith('data:') -or $v -match '^[a-z]+:|^#') { continue }
        try { $p = [IO.Path]::GetFullPath((Join-Path $h.DirectoryName ([uri]::UnescapeDataString($v)))) } catch { continue }
        if ($p.StartsWith($root+'\',[StringComparison]::OrdinalIgnoreCase)) { [void]$protected.Add($p) }
    }
}
$targets = [Collections.Generic.List[object]]::new()
$seen = [Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
function Add-Target([string]$Path,[string]$Reason) {
    if (!(Test-Path -LiteralPath $Path)) { return }
    $p=(Resolve-Path -LiteralPath $Path).Path
    if (!$p.StartsWith($root+'\',[StringComparison]::OrdinalIgnoreCase)) { throw "Outside project: $p" }
    if ($p -eq $final -or $p.StartsWith($final+'\',[StringComparison]::OrdinalIgnoreCase) -or $p -eq (Join-Path $latest 'game')) { throw "Protected final/source: $p" }
    $rel=$p.Substring($root.Length+1)
    if (@($tracked | Where-Object { $_ -eq $rel -or $_.StartsWith($rel+'\',[StringComparison]::OrdinalIgnoreCase) }).Count) { return }
    if (@($protected | Where-Object { $_ -eq $p -or $_.StartsWith($p+'\',[StringComparison]::OrdinalIgnoreCase) }).Count) { return }
    $item=Get-Item -LiteralPath $p -Force
    $cursor=$item
    while ($cursor -and $cursor.FullName -ne $root) {
        if ($cursor.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw "Linked path: $($cursor.FullName)" }
        if ($cursor -is [IO.FileInfo]) { $cursor=$cursor.Directory } else { $cursor=$cursor.Parent }
    }
    if ($seen.Add($p)) {
        $bytes=0L
        if ($item.PSIsContainer) {
            foreach($entry in (Get-ChildItem -LiteralPath $p -Recurse -Force)) {
                if ($entry.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw "Nested linked path: $($entry.FullName)" }
                if (!$entry.PSIsContainer) {$bytes+=$entry.Length}
            }
        } else {$bytes=$item.Length}
        $targets.Add([pscustomobject]@{Path=$p;Directory=$item.PSIsContainer;Reason=$Reason;Bytes=[long]$bytes})
        if($targets.Count % 50 -eq 0) {Write-Host "Inventory: $($targets.Count) validated targets."}
    }
}

# Historical generated game versions, never the tracked V230 source or current V232 source.
Get-ChildItem -LiteralPath $analysis -Directory | Where-Object { $_.Name -match '^ui_iteration_candidate_v\d+(?:_(?:final|starfield_ab|work\d+|rc\d+))?$' -and $_.Name -ne 'ui_iteration_candidate_v230_rc4' } | ForEach-Object { Add-Target $_.FullName 'retired iteration copy' }
# Explicitly identified test/probe output directories, not source deliveries or report video.
$obsolete=@('cache_safe_mumu_run','compressed_priority_probe','current_cache_corrupt_fixture','dsh_performance_inventory','performance','priority_guard_probe','priority_queue_probe','progressive_board_priority_probe','progressive_boot_probe','v232_home_premerge_probe','offline_compile_check','offline_install_failure','offline_stage_20261030','first_three_endtoend','fresh_regression_a0471ac','perf_control_20261031','perf_current_20261031','perf_original_20261031','preinstalled_current','preinstalled_iteration','preinstalled_iteration_72','preinstalled_original','sw_collision_case','sw_default_update','sw_reuse_update','sw_update_case','sw_update_case_v2','sw_update_case_v3','sw_update_case_v4','sw_update_case_v5','update_new_1','update_new_2','update_old_1','update_old_2','rollback-fixture-lz267nny','rollback-fixture-vkzkiyjj','offline_corrupt_update_fixture','offline_failed_update_fixture','offline_failed_v2_fixture','offline_timeout_fixture','offline_verified_fixture','offline_verified_v2_fixture','offline_worker_only_fixture')
foreach ($name in $obsolete) { Add-Target (Join-Path $analysis $name) 'retired QA fixture/probe' }

# Generated archives, old preview builds and screenshots under the three known release projects.
foreach ($name in @('v232_online_candidate','v231_ui_v2_candidate','v231_retention_candidate','v230_oneconnectpro_candidate','v230_i18n_candidate')) {
    $base=Join-Path $analysis $name
    if (!(Test-Path -LiteralPath $base)) { continue }
    Get-ChildItem -LiteralPath $base -Directory | Where-Object { $_.Name -match '^(release(?:_.*)?|p[0-9]_preview|preview(?:_v\d+)?)$' -and $_.FullName -ne $final } | ForEach-Object { Add-Target $_.FullName 'retired build output' }
    Get-ChildItem -LiteralPath $base -File | Where-Object { $_.Extension -in '.zip','.png','.jpg' -or $_.Name -match '^(browser-performance\.json|dsh-(progress-\d+|snapshot(?:-after-goal)?|home-goal-receipt)\.json)$' } | ForEach-Object { Add-Target $_.FullName 'old QA capture/archive' }
}
Get-ChildItem -LiteralPath $analysis -File | Where-Object { $_.Extension -in '.zip','.png','.jpg' -or ($_.Extension -in '.json','.jsonl' -and $_.Name -match '(?i)(probe|compare|performance|snapshot|diagnostic|_latest|_trace|_inspect|_benchmark)') } | ForEach-Object { Add-Target $_.FullName 'retired root QA output/archive' }
foreach($name in @('package_consistency_candidate','package_partial13','ui_iteration_candidate_v230_rc4','v230_optimization_20261110')) {
    $base=Join-Path $analysis $name
    if(Test-Path -LiteralPath $base -PathType Container){
        Get-ChildItem -LiteralPath $base -File | Where-Object {$_.Extension -eq '.zip' -or ($name -eq 'v230_optimization_20261110' -and $_.Extension -in '.png','.cpuprofile')} | ForEach-Object {Add-Target $_.FullName 'retired V230 archive/QA output'}
    }
}
foreach($name in @('before','release-candidate')) {Add-Target (Join-Path (Join-Path $analysis 'v230_optimization_20261110') $name) 'retired V230 build output'}
$dist=Join-Path $root 'dist'
if(Test-Path -LiteralPath $dist -PathType Container){Get-ChildItem -LiteralPath $dist -File -Filter '*.zip' | Where-Object {$_.Name -match '^One_Connect_optimized(?:_offline(?:_v\d+)?)?_20261030\.zip$'} | ForEach-Object {Add-Target $_.FullName 'retired historical ZIP'}}
foreach($base in @((Join-Path $root 'working'),(Join-Path $latest 'dsh-deliveries'))) {
    if(Test-Path -LiteralPath $base -PathType Container){Get-ChildItem -LiteralPath $base -File | Where-Object {$_.Name -match '^codex-queue-[0-9a-f]{32}\.(json|md)$'} | ForEach-Object {Add-Target $_.FullName 'completed development queue record'}}
}
Add-Target (Join-Path $latest 'launch_preview_p1.cmd') 'retired preview launcher'
Add-Target (Join-Path $root 'tests\android_preview\out') 'generated Android test output'

# Include cache directories separately, but avoid duplicate descendants of retired targets.
Write-Host 'Inventory: caches.'
$cacheRoots=@($root,(Join-Path $root 'tools'),(Join-Path $root 'tests'),(Join-Path $root 'tests\fixtures\gravity-more'),$latest)
foreach($parent in @(Get-ChildItem -LiteralPath $analysis -Directory | Where-Object {!$seen.Contains($_.FullName)})) {
    $localTools=Join-Path $parent.FullName 'tools'
    if(Test-Path -LiteralPath $localTools -PathType Container){$cacheRoots+=$localTools}
}
@($cacheRoots | ForEach-Object {if(Test-Path -LiteralPath $_ -PathType Container){Get-ChildItem -LiteralPath $_ -Directory -Force -Filter '__pycache__'}}) | ForEach-Object {
    $p=$_.FullName
    if (!@($targets | Where-Object { $_.Directory -and $p.StartsWith($_.Path+'\',[StringComparison]::OrdinalIgnoreCase) }).Count) { Add-Target $p 'Python bytecode cache' }
}

$sum=($targets | Measure-Object Bytes -Sum).Sum
Write-Host ('Cleanup: {0} targets, {1:N2} MB; root {2}' -f $targets.Count,($sum/1MB),$root)
$targets | Group-Object Reason | ForEach-Object { Write-Host ('  {0}: {1} targets, {2:N2} MB' -f $_.Name,$_.Count,(($_.Group | Measure-Object Bytes -Sum).Sum/1MB)) }
if (!$Clean) { $targets | Select-Object Path,Reason,Bytes; Write-Host 'Preview only. Use -Clean to remove these validated generated outputs.'; exit 0 }
foreach ($target in $targets) {
    if (!(Test-Path -LiteralPath $target.Path)) { continue }
    $resolved=(Resolve-Path -LiteralPath $target.Path).Path
    if ($resolved -ne $target.Path -or !$resolved.StartsWith($root+'\',[StringComparison]::OrdinalIgnoreCase)) { throw "Target changed: $resolved" }
    if ($target.Directory) { Remove-Item -LiteralPath $resolved -Recurse -Force -ErrorAction Stop } else { Remove-Item -LiteralPath $resolved -Force -ErrorAction Stop }
}
if (@($targets | Where-Object { Test-Path -LiteralPath $_.Path }).Count) { throw 'Some retired targets remain.' }
Write-Host ('Deleted {0} targets, {1:N2} MB. Final release and source preserved.' -f $targets.Count,($sum/1MB))

# docs/bench/install.ps1
#
# Install the ClientHub Harness2 bench (`--bench ch`) into WSL. Idempotent.
#
#   pwsh -NoProfile -File docs\bench\install.ps1
#   pwsh -NoProfile -File docs\bench\install.ps1 -Distro rea-noble -Harness2 /root/harness2
#
# Nothing here touches the ClientHub product tree: the bench lives in WSL, the repository
# only carries the sources and the patch.

[CmdletBinding()]
param(
    [string]$Distro    = 'rea-noble',
    [string]$Harness2  = '/root/harness2',
    [string]$BenchRoot = '/root/harness2-clienthub'
)

$ErrorActionPreference = 'Stop'

$RepoRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$BenchSrc = Join-Path $RepoRoot 'docs\bench'

function To-WslPath([string]$Path) {
    $p = $Path -replace '\\', '/'
    if ($p -match '^([A-Za-z]):/(.*)$') {
        return "/mnt/$($matches[1].ToLower())/$($matches[2])"
    }
    return $p
}

function Invoke-Wsl {
    param([string[]]$WslArgs)
    & wsl -d $Distro -- @WslArgs
    if ($LASTEXITCODE -ne 0) {
        throw "wsl command failed (exit $LASTEXITCODE): $($WslArgs -join ' ')"
    }
}

$srcWsl    = To-WslPath $BenchSrc
$rootWsl   = To-WslPath $RepoRoot
$patchWsl  = "$srcWsl/clienthub-adapter.patch"
$py        = "$Harness2/.venv/bin/python"

Write-Host "== 1. prerequisites =="
Invoke-Wsl @('test', '-x', $py)
Invoke-Wsl @('mkdir', '-p', "$BenchRoot/adapter", "$BenchRoot/base", "$BenchRoot/specs",
             "$BenchRoot/sources", "$BenchRoot/template", "$BenchRoot/runs", "$BenchRoot/work")
Write-Host "   harness2 venv: $py"

Write-Host "== 2. grading template (node_modules + chromium) =="
& wsl -d $Distro -- test -x "$BenchRoot/template/node_modules/.bin/playwright"
if ($LASTEXITCODE -ne 0) {
    Invoke-Wsl @('cp', "$rootWsl/package.json", "$BenchRoot/template/package.json")
    Invoke-Wsl @('cp', "$rootWsl/package-lock.json", "$BenchRoot/template/package-lock.json")
    Invoke-Wsl @('bash', '-lc', "cd $BenchRoot/template && npm ci --no-audit --no-fund")
    # --with-deps installs the shared libraries Chromium needs; without them every test
    # fails at launch and the grader would have no way to tell that from a bad change.
    Invoke-Wsl @('bash', '-lc', "cd $BenchRoot/template && npx playwright install --with-deps chromium")
} else {
    Write-Host '   already installed'
}

Write-Host "== 3. adapter sources =="
Invoke-Wsl @('cp', "$srcWsl/adapter/clienthub.py",          "$BenchRoot/adapter/clienthub.py")
Invoke-Wsl @('cp', "$srcWsl/adapter/grade.py",             "$BenchRoot/adapter/grade.py")
Invoke-Wsl @('cp', "$srcWsl/adapter/build_base_harness.py", "$BenchRoot/build_base_harness.py")
Invoke-Wsl @('cp', "$srcWsl/adapter/resolve_manifest.py",  "$BenchRoot/resolve_manifest.py")
Invoke-Wsl @('cp', "$srcWsl/adapter/acceptance.py",        "$BenchRoot/acceptance.py")
Invoke-Wsl @('cp', "$srcWsl/adapter/ladder.py",            "$BenchRoot/ladder.py")
Invoke-Wsl @('cp', "$srcWsl/adapter/sensitivity.py",       "$BenchRoot/sensitivity.py")
Invoke-Wsl @('cp', "$srcWsl/adapter/loop.py",              "$BenchRoot/loop.py")
Invoke-Wsl @('mkdir', '-p', "$BenchRoot/prompts")
Invoke-Wsl @('cp', '-r', "$srcWsl/adapter/prompts/.", "$BenchRoot/prompts/")

Write-Host "== 4. register the bench in the pinned clone =="
Invoke-Wsl @('cp', "$BenchRoot/adapter/clienthub.py", "$Harness2/harness2/benchmarks/clienthub.py")
Invoke-Wsl @('cp', "$BenchRoot/adapter/grade.py",    "$Harness2/harness2/benchmarks/grade.py")

& wsl -d $Distro -- git -C $Harness2 apply --reverse --check $patchWsl 2>$null
if ($LASTEXITCODE -eq 0) {
    Write-Host '   patch already applied'
} else {
    Invoke-Wsl @('git', '-C', $Harness2, 'apply', '--whitespace=nowarn', $patchWsl)
    Write-Host '   patch applied'
}

Write-Host "== 5. manifest and base harness =="
Invoke-Wsl @($py, "$BenchRoot/resolve_manifest.py")
Invoke-Wsl @($py, "$BenchRoot/build_base_harness.py")

Write-Host ''
Write-Host 'Installed. Next:'
Write-Host "  wsl -d $Distro -- bash -lc `"cd $Harness2 && HARNESS2_SOLVER_MODEL=lmstudio/qwen2.5-coder-7b-instruct HARNESS2_JUDGE_MODEL=deterministic .venv/bin/harness2 --bench ch --k 1 --mode parallel --max-tasks 4 --dry-run`""
Write-Host "  wsl -d $Distro -- $py $BenchRoot/sensitivity.py"
Write-Host "  wsl -d $Distro -- $py $BenchRoot/loop.py"
Write-Host "  wsl -d $Distro -- $py $BenchRoot/acceptance.py"

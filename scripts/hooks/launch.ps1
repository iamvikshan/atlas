param([Parameter(Mandatory)][string]$Hook)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Continue'
$ProgressPreference = 'SilentlyContinue'

$bun = Get-Command bun -CommandType Application -ErrorAction SilentlyContinue
if (-not $bun) {
    [Console]::Error.WriteLine("atlas: Bun is unavailable; skipping $Hook hook.")
    exit 0
}

$runner = Join-Path $PSScriptRoot 'run.ts'
try {
    & $bun.Path run $runner $Hook
    $status = if ($null -ne $LASTEXITCODE) { [int]$LASTEXITCODE } else { 0 }
    if ($status -ne 0) {
        [Console]::Error.WriteLine("atlas: $Hook hook runner failed with code $status; allowing tool flow to continue.")
    }
}
catch {
    [Console]::Error.WriteLine("atlas: $Hook hook runner failed to start: $($_.Exception.Message); allowing tool flow to continue.")
}

exit 0

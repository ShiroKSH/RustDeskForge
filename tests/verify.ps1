$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$target = if ($env:CARGO_TARGET_DIR) { $env:CARGO_TARGET_DIR } else { Join-Path $root 'target' }
$testTarget = Join-Path $target 'verification'
$report = Join-Path ([System.IO.Path]::GetTempPath()) ('RustDeskForge-' + [guid]::NewGuid().ToString('N'))
[void][System.IO.Directory]::CreateDirectory($report)
$previous = $env:FORGE_TEST_DIR
Push-Location $root
try {
    cargo build --locked --release --features verify --target-dir $testTarget
    if ($LASTEXITCODE -ne 0) { throw 'Build failed' }
    $env:FORGE_TEST_DIR = $report
    $binary = Join-Path $testTarget 'release\RustDeskForge.exe'
    $stdout = Join-Path $report 'verification.log'
    $stderr = Join-Path $report 'errors.log'
    $process = Start-Process -FilePath $binary -WindowStyle Hidden -PassThru -RedirectStandardOutput $stdout -RedirectStandardError $stderr
    if (-not $process.WaitForExit(90000)) { throw 'Window check timeout' }
    Get-Content -LiteralPath $stdout
    Get-Content -LiteralPath $stderr
    if ($process.ExitCode -ne 0 -or -not (Test-Path -LiteralPath (Join-Path $report 'passed.txt'))) { throw 'Window check failed' }
    if ((Get-Item -LiteralPath $stderr).Length -ne 0) { throw 'See errors.log' }
    if (Select-String -LiteralPath $stdout -Pattern 'probe script' -Quiet) { throw 'Script failure' }
    if (@(Get-ChildItem -LiteralPath $report -Filter 'sample-*.png').Count -ne 10) { throw 'Missing samples' }
    Write-Output 'All checks passed'
}
finally {
    $env:FORGE_TEST_DIR = $previous
    Pop-Location
    Write-Output $report
}

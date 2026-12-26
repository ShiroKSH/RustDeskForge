param(
    [string]$Executable = 'target\release\RustDeskForge.exe',
    [string]$Output = 'dist'
)
$ErrorActionPreference = 'Stop'
Push-Location (Split-Path -Parent $PSScriptRoot)
try {
    $bin = Get-Item -LiteralPath $Executable
    if ($bin.Name -cne 'RustDeskForge.exe' -or $bin.VersionInfo.ProductName -cne 'RustDeskForge') {
        throw 'Expected RustDeskForge.exe'
    }
    $bytes = [System.IO.File]::ReadAllBytes($bin.FullName)
    if ([System.Text.Encoding]::ASCII.GetString($bytes).Contains('FORGE_TEST_DIR')) {
        throw 'Do not distribute a verification build'
    }
    $destination = [System.IO.Directory]::CreateDirectory($Output).FullName
    $app = Join-Path $destination 'RustDeskForge.exe'
    $archive = Join-Path $destination 'RustDeskForge-Windows-x64.zip'
    Copy-Item -LiteralPath $bin.FullName -Destination $app
    $files = @(
        'README.md', 'README.ru.md', 'CHANGELOG.md', 'CONTRIBUTING.md', 'DEVELOPMENT.md',
        'LICENSE', 'THIRD_PARTY_NOTICES.txt', 'examples/Sunset.png', 'assets/mark.png',
        'docs/download.svg', 'docs/studio.png', 'docs/launcher.png', 'docs/wide.png'
    )
    $files += Get-ChildItem -LiteralPath 'docs/themes' -Filter '*.jpg' | ForEach-Object { 'docs/themes/' + $_.Name }
    $stream = [System.IO.File]::Open($archive, [System.IO.FileMode]::Create)
    $zip = [System.IO.Compression.ZipArchive]::new($stream, [System.IO.Compression.ZipArchiveMode]::Create)
    try {
        foreach ($file in $files) {
            $source = (Get-Item -LiteralPath $file).FullName
            [void][System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $source, "RustDeskForge/$file")
        }
        [void][System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $app, 'RustDeskForge/RustDeskForge.exe')
    } finally {
        $zip.Dispose()
        $stream.Dispose()
    }
    $sums = foreach ($path in @($app, $archive)) {
        $hash = (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash.ToLowerInvariant()
        "$hash  $([System.IO.Path]::GetFileName($path))"
    }
    $sums | Set-Content -LiteralPath (Join-Path $destination 'SHA256SUMS.txt') -Encoding ascii
} finally {
    Pop-Location
}

param(
    [string] $BaseUrl
)

$ErrorActionPreference = "Stop"

$repoRoot = $PSScriptRoot
$manifestPath = Join-Path $repoRoot "module.json"
$scriptsPath = Join-Path $repoRoot "scripts"
$dist = Join-Path $repoRoot "dist"

if (-not (Test-Path -LiteralPath $manifestPath)) {
    throw "Module manifest not found: $manifestPath"
}

if (-not (Test-Path -LiteralPath $scriptsPath)) {
    throw "Scripts folder not found: $scriptsPath"
}

$manifest = Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json
if ($manifest.id -ne "rotd-codex-bridge") {
    throw "Manifest id must be rotd-codex-bridge. Found: $($manifest.id)"
}

$version = $manifest.version
$zipPath = Join-Path $dist "rotd-codex-bridge-$version-forge-upload.zip"
$releaseManifestPath = Join-Path $dist "module.json"
$stage = Join-Path ([System.IO.Path]::GetTempPath()) "rotd-codex-bridge-package-$([System.Guid]::NewGuid().ToString('N'))"
$stageModule = Join-Path $stage "rotd-codex-bridge"

New-Item -ItemType Directory -Force -Path $dist | Out-Null
New-Item -ItemType Directory -Force -Path $stageModule | Out-Null

Copy-Item -LiteralPath $manifestPath -Destination (Join-Path $stageModule "module.json")
Copy-Item -LiteralPath $scriptsPath -Destination (Join-Path $stageModule "scripts") -Recurse

if ($BaseUrl) {
    $normalizedBaseUrl = $BaseUrl.TrimEnd("/")
    $manifest | Add-Member -NotePropertyName "url" -NotePropertyValue $normalizedBaseUrl -Force
    $manifest | Add-Member -NotePropertyName "manifest" -NotePropertyValue "$normalizedBaseUrl/module.json" -Force
    $manifest | Add-Member -NotePropertyName "download" -NotePropertyValue "$normalizedBaseUrl/rotd-codex-bridge-$version-forge-upload.zip" -Force

    $manifestJson = $manifest | ConvertTo-Json -Depth 20
    Set-Content -LiteralPath (Join-Path $stageModule "module.json") -Value $manifestJson -Encoding UTF8
    Set-Content -LiteralPath $releaseManifestPath -Value $manifestJson -Encoding UTF8
}

Compress-Archive -Path $stageModule -DestinationPath $zipPath -Force

$zip = [System.IO.Compression.ZipFile]::OpenRead($zipPath)
try {
    $required = @(
        "rotd-codex-bridge/module.json",
        "rotd-codex-bridge/scripts/bridge.js"
    )
    $entries = $zip.Entries | ForEach-Object { $_.FullName.Replace("\", "/") }
    foreach ($entry in $required) {
        if ($entries -notcontains $entry) {
            throw "Packaged zip is missing $entry"
        }
    }
}
finally {
    $zip.Dispose()
}

Write-Host "Created $zipPath"
if ($BaseUrl) {
    Write-Host "Created $releaseManifestPath"
    Write-Host "Manifest URL: $($BaseUrl.TrimEnd('/'))/module.json"
}

<#
.SYNOPSIS
    Builds a self-contained portable release archive for OpenResearch.
.PARAMETER Version
    Version tag without leading 'v' (default: reads from root package.json or 1.0.0).
.PARAMETER SkipBuild
    Skip running `npm run build` inside client/ (requires client/dist to exist).
#>
[CmdletBinding()]
param(
    [string]$Version = '',
    [switch]$SkipBuild
)

$ErrorActionPreference = 'Stop'

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RootDir = Split-Path -Parent $ScriptDir
Set-Location $RootDir

if (-not $Version) {
    $pkgJsonPath = Join-Path $RootDir 'package.json'
    if (Test-Path $pkgJsonPath) {
        $pkg = Get-Content $pkgJsonPath -Raw | ConvertFrom-Json
        $Version = $pkg.version
    }
    if (-not $Version) {
        $Version = '1.0.0'
    }
}
$Version = $Version -replace '^v', ''

$clientDir = Join-Path $RootDir 'client'
$clientDist = Join-Path $clientDir 'dist'
$serverDir = Join-Path $RootDir 'server'

if (-not (Test-Path (Join-Path $serverDir 'index.js'))) {
    throw "server/index.js not found at $serverDir"
}

if (-not $SkipBuild) {
    Write-Host '[build-release] Ensuring client dependencies and building client/dist...' -ForegroundColor Cyan
    Push-Location $clientDir
    try {
        if (-not (Test-Path 'node_modules')) {
            & npm.cmd install
            if ($LASTEXITCODE -ne 0) { throw 'client npm install failed' }
        }
        & npm.cmd run build
        if ($LASTEXITCODE -ne 0) { throw 'client build failed' }
    } finally {
        Pop-Location
    }
}

if (-not (Test-Path (Join-Path $clientDist 'index.html'))) {
    throw "client/dist/index.html not found. Build the client before packaging."
}

$distReleaseDir = Join-Path $RootDir 'dist-release'
$packageName = "OpenResearch-v$Version-portable"
$stageDir = Join-Path $distReleaseDir $packageName
$zipPath = Join-Path $distReleaseDir "$packageName.zip"

if (Test-Path $stageDir) {
    Remove-Item -Path $stageDir -Recurse -Force
}
if (Test-Path $zipPath) {
    Remove-Item -Path $zipPath -Force
}

New-Item -ItemType Directory -Force -Path $stageDir | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $stageDir 'client') | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $stageDir 'server') | Out-Null

Write-Host '[build-release] Staging client/dist...' -ForegroundColor Cyan
Copy-Item -Path $clientDist -Destination (Join-Path $stageDir 'client\dist') -Recurse -Force

Write-Host '[build-release] Staging server/ (excluding runtime data, uploads, logs, and dev junk)...' -ForegroundColor Cyan
$serverDest = Join-Path $stageDir 'server'
Get-ChildItem -Path $serverDir -Force | Where-Object {
    $_.Name -notin @('node_modules', 'data', 'uploads', '.env') -and $_.Extension -ne '.log'
} | ForEach-Object {
    Copy-Item -Path $_.FullName -Destination (Join-Path $serverDest $_.Name) -Recurse -Force
}

# Create clean empty runtime folders
New-Item -ItemType Directory -Force -Path (Join-Path $serverDest 'data') | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $serverDest 'uploads') | Out-Null

Write-Host '[build-release] Copying launchers, README, and LICENSE...' -ForegroundColor Cyan
foreach ($file in @('Start-OpenResearch.bat', 'Start-OpenResearch.sh', 'README.md', 'LICENSE')) {
    $src = Join-Path $RootDir $file
    if (Test-Path $src) {
        Copy-Item -Path $src -Destination (Join-Path $stageDir $file) -Force
    }
}

Write-Host "[build-release] Creating zip archive: $zipPath" -ForegroundColor Cyan
Compress-Archive -Path (Join-Path $stageDir '*') -DestinationPath $zipPath -Force

# Clean up staging directory so dist-release/ stays tidy
Remove-Item -Path $stageDir -Recurse -Force

$zipSizeKB = [Math]::Round((Get-Item $zipPath).Length / 1KB, 1)
Write-Host "[build-release] Done! Created $zipPath ($zipSizeKB KB)" -ForegroundColor Green

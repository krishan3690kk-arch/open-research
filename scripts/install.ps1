<#
.SYNOPSIS
    One-command local installer & launcher for OpenResearch (Windows PowerShell).
.PARAMETER NoLaunch
    Install and build only without starting the server.
.PARAMETER Port
    Port to listen on (default: 3847).
#>
[CmdletBinding()]
param(
    [switch]$NoLaunch,
    [int]$Port = 3847
)

$ErrorActionPreference = 'Stop'

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RootDir = Split-Path -Parent $ScriptDir
Set-Location $RootDir

Write-Host '[OpenResearch] Checking Node.js...' -ForegroundColor Cyan
$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
if (-not $nodeCmd) {
    Write-Error 'Node.js 18+ is required. Install it from https://nodejs.org/ and re-run this script.'
    exit 1
}

$nodeVersion = (& node -v).Trim()
$major = [int](($nodeVersion -replace '^v', '').Split('.')[0])
if ($major -lt 18) {
    Write-Error "Node.js 18+ is required (found $nodeVersion)."
    exit 1
}
Write-Host "[OpenResearch] Using Node.js $nodeVersion" -ForegroundColor Green

Write-Host '[OpenResearch] Installing server dependencies...' -ForegroundColor Cyan
Push-Location (Join-Path $RootDir 'server')
try {
    & npm.cmd install
    if ($LASTEXITCODE -ne 0) { throw 'server npm install failed' }
} finally {
    Pop-Location
}

Write-Host '[OpenResearch] Installing client dependencies...' -ForegroundColor Cyan
Push-Location (Join-Path $RootDir 'client')
try {
    & npm.cmd install
    if ($LASTEXITCODE -ne 0) { throw 'client npm install failed' }
    Write-Host '[OpenResearch] Building client bundle...' -ForegroundColor Cyan
    & npm.cmd run build
    if ($LASTEXITCODE -ne 0) { throw 'client build failed' }
} finally {
    Pop-Location
}

$dataDir = Join-Path $RootDir 'server\data'
$uploadsDir = Join-Path $RootDir 'server\uploads'
New-Item -ItemType Directory -Force -Path $dataDir, $uploadsDir | Out-Null

Write-Host '[OpenResearch] Installation complete!' -ForegroundColor Green

if ($NoLaunch) {
    Write-Host '[OpenResearch] Run .\Start-OpenResearch.bat or npm start to launch.' -ForegroundColor Yellow
    exit 0
}

$env:PORT = "$Port"
$url = "http://localhost:$Port"
Write-Host "[OpenResearch] Launching server at $url ..." -ForegroundColor Cyan
Start-Job -ScriptBlock {
    param($u)
    Start-Sleep -Seconds 2
    Start-Process $u
} -ArgumentList $url | Out-Null

& node (Join-Path $RootDir 'server\index.js')

@echo off
setlocal EnableDelayedExpansion
title OpenResearch Server

cd /d "%~dp0"

if "%PORT%"=="" set "PORT=3847"

where node >nul 2>nul
if errorlevel 1 (
    echo [OpenResearch] Node.js 18+ is required but was not found on PATH.
    echo Download it from https://nodejs.org/ and run this launcher again.
    pause
    exit /b 1
)

if not exist "server\index.js" (
    echo [OpenResearch] Could not find server\index.js in "%CD%".
    pause
    exit /b 1
)

if not exist "server\node_modules\express" (
    echo [OpenResearch] Installing server dependencies...
    pushd server
    call npm install --omit=dev
    if errorlevel 1 (
        popd
        echo [OpenResearch] Failed to install server dependencies.
        pause
        exit /b 1
    )
    popd
)

if not exist "client\dist\index.html" (
    if exist "client\package.json" (
        echo [OpenResearch] Built UI not found. Building client...
        pushd client
        if not exist "node_modules" call npm install
        call npm run build
        popd
    )
)

echo.
echo [OpenResearch] Starting server at http://localhost:%PORT%
echo [OpenResearch] Close this window or press Ctrl+C to stop.
echo.

start "" cmd /c "timeout /t 2 /nobreak >nul & start http://localhost:%PORT%"
node server\index.js
pause

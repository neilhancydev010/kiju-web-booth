@echo off
title KIJU WEB BOOTH — Launcher
echo ============================================
echo   KIJU WEB BOOTH (Offline USB Edition)
echo ============================================
echo.

where node >nul 2>nul
if %errorlevel% neq 0 (
    echo [ERROR] Node.js is not installed. Please install Node.js LTS from nodejs.org
    pause
    exit /b 1
)

if not exist node_modules (
    echo [SETUP] Installing dependencies (one-time)...
    call npm install
    if %errorlevel% neq 0 (
        echo [ERROR] npm install failed. Connect to internet once to install express and ws.
        pause
        exit /b 1
    )
)

where adb >nul 2>nul
if %errorlevel% equ 0 (
    echo [USB] Setting up ADB reverse tunnel (phone localhost:3000 -> PC localhost:3000)...
    adb reverse tcp:3000 tcp:3000
    if %errorlevel% equ 0 (
        echo [USB] Tunnel active! Open http://localhost:3000/camera on your phone.
    ) else (
        echo [USB] No phone detected via ADB yet. You can still use PC Webcam mode (press C in booth).
    )
) else (
    echo [INFO] 'adb' not found in PATH.
    echo        To use your phone over USB without SSL warnings, install Android Platform-Tools
    echo        and add adb to PATH, then run: adb reverse tcp:3000 tcp:3000
    echo        (PC Webcam fallback is available immediately inside /booth by pressing C)
)

echo.
echo [SERVER] Starting Kiju Booth on http://localhost:3000/booth ...
start "" "http://localhost:3000/booth"
node server.js
pause

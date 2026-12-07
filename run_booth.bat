@echo off
title Kiju PhotoBooth Server
cd /d "%~dp0"

echo ==========================================
echo        KIJU PHOTOBOOTH LAUNCHER
echo ==========================================
echo.

if not exist "node_modules" (
    echo [1/3] Installing dependencies...
    call npm install
    if errorlevel 1 (
        echo ERROR: npm install failed. Check Node.js installation.
        pause
        exit /b 1
    )
)

echo [2/3] Checking Android USB tunnel (ADB)...
set "ADB_BIN="
where adb >nul 2>nul
if %errorlevel%==0 set "ADB_BIN=adb"
if not defined ADB_BIN if exist "%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe" set "ADB_BIN=%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe"
if not defined ADB_BIN if exist "%~dp0adb\adb.exe" set "ADB_BIN=%~dp0adb\adb.exe"

if defined ADB_BIN (
    echo Found ADB: %ADB_BIN%
    "%ADB_BIN%" reverse tcp:3000 tcp:3000
    if %errorlevel%==0 (
        echo Phone USB tunnel active on port 3000!
    ) else (
        echo WARNING: Phone not detected over USB. Check cable and USB Debugging.
    )
) else (
    echo WARNING: ADB not found. Phone USB tunnel skipped.
    echo You can still press C inside the booth to use the laptop webcam.
)

echo.
echo [3/3] Starting Kiju PhotoBooth server...
echo Keep this window OPEN while using the booth.
echo.

start "" /b cmd /c "timeout /t 2 /nobreak >nul && start http://localhost:3000/booth"
node server.js
pause

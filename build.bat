@echo off
chcp 65001 >nul
setlocal EnableExtensions
cd /d "%~dp0"

REM ============================================================
REM  Ditto - Windows distribution build (NSIS installer)
REM
REM  Runs: typecheck -> electron-vite build -> electron-builder NSIS
REM  Output: release\Ditto-<version>-Setup.exe
REM ============================================================

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js was not found in PATH.
  goto :fail
)
where npm >nul 2>nul
if errorlevel 1 (
  echo [ERROR] npm was not found in PATH.
  goto :fail
)

if not exist "node_modules\electron-builder" (
  echo [1/4] Installing dependencies...
  call npm install || goto :fail
) else (
  echo [1/4] Dependencies already installed.
)

echo [2/4] Type checking...
call npm run typecheck || goto :fail

echo [3/4] Building production bundles...
call npm run build || goto :fail

echo [4/4] Packaging Windows NSIS installer...
set "CSC_IDENTITY_AUTO_DISCOVERY=false"
call "node_modules\.bin\electron-builder.cmd" --win nsis --x64 --publish never || goto :fail

echo Writing SHA-256 checksum...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$hash = (Get-FileHash 'release\Ditto-0.1.0-Setup.exe' -Algorithm SHA256).Hash; Set-Content -Path 'release\Ditto-0.1.0-Setup.exe.sha256' -Value ($hash + '  Ditto-0.1.0-Setup.exe') -Encoding ASCII" || goto :fail

echo.
echo ============================================================
echo  Windows installer ready
echo    Output: "%~dp0release\Ditto-0.1.0-Setup.exe"
echo  The installer is unsigned; Windows SmartScreen may warn.
echo ============================================================
endlocal
exit /b 0

:fail
echo.
echo [FAILED] Windows distribution build did not complete.
endlocal
exit /b 1

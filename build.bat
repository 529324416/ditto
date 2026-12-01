@echo off
chcp 65001 >nul
setlocal EnableExtensions
cd /d "%~dp0"

REM ============================================================
REM  Ditto - Windows distribution build (NSIS installer)
REM
REM  Usage:
REM    build.bat                  use the package.json version
REM    build.bat -v 0.1.2         set package.json to 0.1.2 first
REM    build.bat --version 0.1.2  same as -v
REM
REM  Runs: version -> dependencies -> python base -> typecheck
REM        -> electron-vite build -> electron-builder NSIS
REM  The NSIS installer is per-machine and always asks for administrator
REM  approval (UAC) before installing.
REM  Output: release\Ditto-<version>-Setup.exe (+ .sha256)
REM ============================================================

set "APP_VERSION_ARG="

:parse_args
if "%~1"=="" goto :args_done
if /I "%~1"=="-v" goto :read_version
if /I "%~1"=="--version" goto :read_version
echo [ERROR] Unknown argument: %~1
echo Usage: build.bat [-v ^<version^>]
goto :fail

:read_version
if "%~2"=="" (
  echo [ERROR] %~1 requires a version, for example: build.bat -v 0.1.2
  goto :fail
)
set "APP_VERSION_ARG=%~2"
shift
shift
goto :parse_args

:args_done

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
  echo [1/6] Installing dependencies...
  call npm install || goto :fail
) else (
  echo [1/6] Dependencies already installed.
)

if defined APP_VERSION_ARG (
  echo [2/6] Setting package version to %APP_VERSION_ARG%...
  call node "build\set-version.mjs" "%APP_VERSION_ARG%" || goto :fail
) else (
  echo [2/6] Reading package.json version...
)

set "VERSION_FILE=%TEMP%\ditto-build-version.txt"
node -p "require('./package.json').version" > "%VERSION_FILE%" || goto :fail
set /p APP_VERSION=<"%VERSION_FILE%"
del "%VERSION_FILE%" >nul 2>nul
if not defined APP_VERSION (
  echo [ERROR] Could not read the version from package.json.
  goto :fail
)

REM Validate (or apply) the resolved version through the same semver path.
if not defined APP_VERSION_ARG (
  call node "build\set-version.mjs" "%APP_VERSION%" || goto :fail
)
echo       Version: %APP_VERSION%

echo [3/6] Preparing the bundled Python base...
call npm run python:fetch || goto :fail

echo [4/6] Type checking...
call npm run typecheck || goto :fail

echo [5/6] Building production bundles...
call npm run build || goto :fail

echo [6/6] Packaging Windows NSIS installer (administrator mode required)...
REM Keep the "installer always elevates" contract even if the config is edited.
node -e "const n=((require('./package.json').build||{}).nsis||{}); if (n.perMachine !== true) { console.error('[ERROR] nsis.perMachine must be true so the installer always requires administrator mode.'); process.exit(1) }" || goto :fail
set "CSC_IDENTITY_AUTO_DISCOVERY=false"
call "node_modules\.bin\electron-builder.cmd" --win nsis --x64 --publish never || goto :fail

set "INSTALLER=release\Ditto-%APP_VERSION%-Setup.exe"
if not exist "%INSTALLER%" (
  echo [ERROR] Expected installer not found: %INSTALLER%
  goto :fail
)

echo Writing SHA-256 checksum...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$p = '%INSTALLER%'; $hash = (Get-FileHash $p -Algorithm SHA256).Hash; $name = Split-Path $p -Leaf; Set-Content -Path ($p + '.sha256') -Value ($hash + '  ' + $name) -Encoding ASCII" || goto :fail

echo.
echo ============================================================
echo  Windows installer ready
echo    Version: %APP_VERSION%
echo    Output:  "%~dp0%INSTALLER%"
echo  The installer installs for all users and requires administrator
echo  approval (UAC). It is unsigned; Windows SmartScreen may warn.
echo ============================================================
endlocal
exit /b 0

:fail
echo.
echo [FAILED] Windows distribution build did not complete.
endlocal
exit /b 1

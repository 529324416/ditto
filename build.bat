@echo off
chcp 65001 >nul
setlocal EnableExtensions EnableDelayedExpansion
cd /d "%~dp0"

REM ============================================================
REM  Ditto - Windows portable build (no installer)
REM
REM  Output is a plain folder that already contains Ditto.exe and
REM  every runtime file. Zip the folder to distribute it.
REM
REM  Change OUT_DIR below to build somewhere else. It accepts an
REM  absolute path (e.g. D:\Builds\Ditto) or a relative path.
REM ============================================================

set "OUT_DIR=%~dp0dist"
set "ARCH=x64"

REM Optional one-off override: build.bat "D:\Builds\Ditto"
if not "%~1"=="" set "OUT_DIR=%~1"

REM Set to 0 to skip the TypeScript gate for a faster local build.
set "RUN_TYPECHECK=1"

REM ---------- environment checks ----------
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
)

REM Refuse to delete the project root or an empty path.
if "%OUT_DIR%"=="" (
  echo [ERROR] OUT_DIR is empty.
  goto :fail
)
if /I "%OUT_DIR%\"=="%~dp0" (
  echo [ERROR] OUT_DIR must not be the project root.
  goto :fail
)

REM ---------- clean previous output ----------
if exist "%OUT_DIR%" (
  echo [0/4] Removing previous output: "%OUT_DIR%"
  rmdir /s /q "%OUT_DIR%"
  if exist "%OUT_DIR%" (
    echo [ERROR] Could not remove "%OUT_DIR%". Close any app running from it and retry.
    goto :fail
  )
)
mkdir "%OUT_DIR%" || goto :fail

REM ---------- typecheck + production build ----------
if "%RUN_TYPECHECK%"=="1" (
  echo [2/4] Type checking...
  call npm run typecheck || goto :fail
) else (
  echo [2/4] Type checking skipped.
)

echo [3/4] Building production bundles...
call npm run build || goto :fail

REM ---------- portable package ----------
echo [4/4] Packaging portable folder...
set "TMP_OUT=%OUT_DIR%\.builder"
set "CSC_IDENTITY_AUTO_DISCOVERY=false"

call "node_modules\.bin\electron-builder.cmd" --win --%ARCH% --dir --publish never --config.directories.output="%TMP_OUT%" || goto :fail

if not exist "%TMP_OUT%\win-unpacked\Ditto.exe" (
  echo [ERROR] electron-builder did not produce win-unpacked\Ditto.exe.
  goto :fail
)

robocopy "%TMP_OUT%\win-unpacked" "%OUT_DIR%" /E /NFL /NDL /NJH /NJS /NP >nul
if errorlevel 8 (
  echo [ERROR] Failed to copy the portable files into "%OUT_DIR%".
  goto :fail
)

rem A launcher that avoids the Electron-as-Node trap: some terminals export
rem ELECTRON_RUN_AS_NODE=1, which makes Ditto.exe exit silently.
(
  echo @echo off
  echo set "ELECTRON_RUN_AS_NODE="
  echo cd /d "%%~dp0"
  echo start "" "Ditto.exe"
) > "%OUT_DIR%\Start Ditto.bat"

rem Optional fully portable profile: keeps settings / workspace registry in
rem .\data next to the exe instead of %APPDATA%\Ditto.
(
  echo @echo off
  echo set "ELECTRON_RUN_AS_NODE="
  echo cd /d "%%~dp0"
  echo start "" "Ditto.exe" --user-data-dir="%%~dp0data"
) > "%OUT_DIR%\Start Ditto (portable data).bat"

rmdir /s /q "%TMP_OUT%"

echo.
echo ============================================================
echo  Portable build ready
echo    Folder : "%OUT_DIR%"
echo    Entry  : "%OUT_DIR%\Ditto.exe"
echo    Launch : "%OUT_DIR%\Start Ditto.bat" (clears ELECTRON_RUN_AS_NODE)
echo    Portable data: "%OUT_DIR%\Start Ditto (portable data).bat"
echo  Zip this folder as-is to distribute it. No installer needed.
echo ============================================================
endlocal
exit /b 0

:fail
echo.
echo [FAILED] Portable build did not complete.
endlocal
exit /b 1

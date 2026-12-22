@echo off
setlocal
set "APP_DIR=%~dp0"
set "LAUNCHER=%APP_DIR%launcher\start-pet.ps1"
if not exist "%LAUNCHER%" (
  echo Launcher not found: "%LAUNCHER%"
  echo Log: "%APP_DIR%startup.log"
  pause
  exit /b 6
)

powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "%LAUNCHER%" -Mode Repo -AppRoot "%APP_DIR%." -ForceElevate
set "RC=%ERRORLEVEL%"
if not "%RC%"=="0" (
  echo.
  echo Startup failed with code %RC%.
  echo Log: "%APP_DIR%startup.log"
  pause
)
exit /b %RC%

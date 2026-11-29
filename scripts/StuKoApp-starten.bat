@echo off
chcp 65001 >nul
title StuKoApp Server
cd /d "%~dp0"

echo.
echo ========================================================
echo   StuKoApp wird gestartet / Starting StuKoApp...
echo   Dieses Fenster bitte offen lassen, solange gearbeitet
echo   wird. Zum Beenden einfach das Fenster schliessen.
echo ========================================================
echo.

REM Browser nach kurzer Pause automatisch oeffnen
start "" cmd /c "timeout /t 2 /nobreak >nul && start http://localhost:8080"

if exist "runtime\node.exe" (
  "runtime\node.exe" server\dist\main.js
) else (
  node server\dist\main.js
)

pause

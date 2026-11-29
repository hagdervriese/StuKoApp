@echo off
chcp 65001 >nul
title StuKoApp stoppen
cd /d "%~dp0"

if exist "runtime\node.exe" (
  "runtime\node.exe" server\dist\stop.js
) else (
  node server\dist\stop.js
)

timeout /t 2 /nobreak >nul

@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo This needs Node.js, which is free. The download page will open now.
  echo Install it, then double-click Start again.
  start https://nodejs.org/en/download
  pause
  exit /b
)
node demo.js
echo.
pause

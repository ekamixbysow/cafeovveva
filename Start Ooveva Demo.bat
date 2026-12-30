@echo off
title Ooveva demo
cd /d "%~dp0"
where node >nul 2>nul || (echo This demo needs Node.js, from nodejs.org & pause & exit /b)
start "" cmd /c "timeout /t 2 >nul & start http://localhost:4190/staff"
node system\server.js
pause

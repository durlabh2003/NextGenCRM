@echo off
REM One-click setup for Windows: installs dependencies, creates .env, database tables and demo data.
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo Node.js is not installed. Install the LTS version from https://nodejs.org and run this file again.
  pause
  exit /b 1
)
node scripts\setup.mjs
pause

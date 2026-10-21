@echo off
REM Starts the CRM in development mode at http://localhost:3000
cd /d "%~dp0"
if not exist node_modules (
  echo Dependencies are missing - running setup first...
  node scripts\setup.mjs || (pause & exit /b 1)
)
start "" http://localhost:3000
npm run dev

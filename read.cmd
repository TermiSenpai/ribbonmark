@echo off
rem Opens the reading version. Double click to use it. The first time it prepares everything.
cd /d "%~dp0"
node -e "const [a, b] = process.versions.node.split('.').map(Number); process.exit(a > 24 || (a === 24 && b >= 11) ? 0 : 1)" 2>nul
if errorlevel 1 (
  echo Ribbonmark needs Node 24.11 or later. Install it and open this file again.
  start "" https://nodejs.org
  pause
  exit /b 1
)
node scripts\read.ts %*
if errorlevel 1 pause

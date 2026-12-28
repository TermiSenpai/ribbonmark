@echo off
rem Opens the reading version. Double click to use it.
cd /d "%~dp0"
node scripts\read.ts %*
if errorlevel 1 pause

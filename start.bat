@echo off
cd /d "%~dp0"
node --disable-warning=ExperimentalWarning backend/server/index.js
pause

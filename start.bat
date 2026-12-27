@echo off
rem Starts Deptharama on this computer and opens it in the browser. Needs Node.js. Close this window to stop it.
cd /d "%~dp0"
start "" http://localhost:8140
node tools\serve.mjs 8140
pause

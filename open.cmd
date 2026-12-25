@echo off
cd /d "%~dp0"
start "Taveuni" /min node server.js
curl -s -o nul --retry 20 --retry-delay 1 --retry-connrefused http://127.0.0.1:4317/
set "CHROME=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if exist "%CHROME%" (start "" "%CHROME%" --app=http://127.0.0.1:4317/) else (start "" http://127.0.0.1:4317/)

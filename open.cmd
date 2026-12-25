@echo off
cd /d "%~dp0"
node build\win-tools.mjs
if exist shell\Taveuni.exe (start "" shell\Taveuni.exe) else (start "Taveuni" /min node server.js)

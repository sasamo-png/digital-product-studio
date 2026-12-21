@echo off
cd /d "%~dp0"
title Digital Product Studio
start "" /min node.exe scripts\desktop.cjs
timeout /t 2 /nobreak >nul
start "" "http://127.0.0.1:3320/"

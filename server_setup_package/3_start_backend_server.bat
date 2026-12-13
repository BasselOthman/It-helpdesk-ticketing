@echo off
title Start Central Backend Server - Enterprise IT Platform
color 0A
cd /d "%~dp0..\backend"
if exist "run_server.bat" (
    call run_server.bat
) else (
    if exist "venv\Scripts\python.exe" (
        "venv\Scripts\python.exe" run_server.py
    ) else (
        python run_server.py
    )
)
pause

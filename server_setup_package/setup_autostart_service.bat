@echo off
title Configure 24/7 Auto-Start & Crash Recovery
color 0A
setlocal enabledelayedexpansion
cd /d "%~dp0"

echo ===============================================================================
echo      IT Desk - 24/7 AUTO-START & CRASH RECOVERY SETUP
echo ===============================================================================
echo.

net session >nul 2>&1
if %ERRORLEVEL% neq 0 (
    echo [ERROR] Please RIGHT-CLICK this file and select "RUN AS ADMINISTRATOR"!
    pause
    exit /b 1
)

:: 1. Locate Backend Folder
set "BACKEND_DIR=%~dp0..\backend"
if not exist "%BACKEND_DIR%\app\main.py" set "BACKEND_DIR=C:\USB_Transfer_Folder\backend"
if not exist "%BACKEND_DIR%\app\main.py" set "BACKEND_DIR=C:\ITSupport\backend"

echo [1/3] Backend Folder: "%BACKEND_DIR%"

:: 2. Create the Self-Healing Background Starter Script
set "START_SCRIPT=%BACKEND_DIR%\start_service.bat"
(
echo @echo off
echo title Enterprise Central Backend Service
echo cd /d "%BACKEND_DIR%"
echo :loop
echo "C:\Users\Administrator\AppData\Local\Programs\Python\Python310\python.exe" -m uvicorn app.main:app --host 0.0.0.0 --port 8000
echo echo [RESTARTING] Backend process stopped. Auto-restarting in 5 seconds...
echo timeout /t 5 /nobreak ^>nul
echo goto loop
) > "%START_SCRIPT%"
echo [OK] Self-healing start_service.bat created.

:: 3. Configure PostgreSQL Service for Automatic Boot & Crash Recovery
echo [2/3] Configuring PostgreSQL service for 24/7 auto-boot...
for /f "tokens=*" %%S in ('powershell -NoProfile -Command "(Get-Service -Name '*postgres*').Name"') do (
    if not "%%S"=="" (
        sc.exe config "%%S" start= auto >nul 2>&1
        sc.exe failure "%%S" reset= 86400 actions= restart/5000/restart/5000/restart/5000 >nul 2>&1
        net start "%%S" >nul 2>&1
        echo [OK] Configured PostgreSQL service '%%S' to start automatically on boot.
    )
)

:: 4. Register in Windows Task Scheduler (Runs on Boot without User Login)
echo [3/3] Registering Backend Service in Windows Task Scheduler (ONSTART)...
schtasks /delete /tn "ITSupportBackendAutoStart" /f >nul 2>&1
schtasks /create /tn "ITSupportBackendAutoStart" /tr "\"%START_SCRIPT%\"" /sc ONSTART /ru "SYSTEM" /rl HIGHEST /f >nul 2>&1

if %ERRORLEVEL% equ 0 (
    echo [OK] Task Scheduler registered successfully.
    echo [*] Starting backend service now in the background...
    schtasks /run /tn "ITSupportBackendAutoStart" >nul 2>&1
) else (
    echo [WARNING] Could not register with SYSTEM account. Trying current administrator...
    schtasks /create /tn "ITSupportBackendAutoStart" /tr "\"%START_SCRIPT%\"" /sc ONSTART /rl HIGHEST /f >nul 2>&1
    schtasks /run /tn "ITSupportBackendAutoStart" >nul 2>&1
)

echo.
echo ===============================================================================
echo  SUCCESS: 24/7 RESILIENCE IS ACTIVE!
echo ===============================================================================
echo  1. Database: Starts automatically as a Windows Service when power restores.
echo  2. Backend:  Starts automatically on boot via Task Scheduler (no login needed).
echo  3. Self-Healing: Automatically restarts within 5 seconds if a crash occurs.
echo ===============================================================================
echo.
pause

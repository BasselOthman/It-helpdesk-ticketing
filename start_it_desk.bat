@echo off
title IT Desk ? Internal IT Operations
setlocal enabledelayedexpansion
cd /d "%~dp0"

echo ===============================================================================
echo                          IT DESK ? DESKTOP SYSTEM
echo ===============================================================================
echo.

:: Check if IT_Desk.exe exists; if not, compile it with Windows csc.exe
if not exist "%~dp0IT_Desk.exe" (
    echo [INFO] IT_Desk.exe not found. Compiling launcher with Windows C# compiler...
    for %%C in ("C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe" "C:\Windows\Microsoft.NET\Framework\v4.0.30319\csc.exe") do (
        if exist %%C (
            %%C /nologo /target:winexe /out:"%~dp0IT_Desk.exe" "%~dp0Launcher.cs"
            goto compiled
        )
    )
    :compiled
)

:: Check if IT_Desk_NotificationAgent.exe exists; if not, compile it
if not exist "%~dp0IT_Desk_NotificationAgent.exe" (
    echo [INFO] IT_Desk_NotificationAgent.exe not found. Compiling Notification Agent...
    for %%C in ("C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe" "C:\Windows\Microsoft.NET\Framework\v4.0.30319\csc.exe") do (
        if exist %%C (
            %%C /nologo /target:winexe /out:"%~dp0IT_Desk_NotificationAgent.exe" /reference:System.dll,System.Drawing.dll,System.Windows.Forms.dll,System.Web.Extensions.dll,System.Core.dll "%~dp0ITDeskNotificationAgent.cs"
            goto compiled_agent
        )
    )
    :compiled_agent
)

echo [1] Launch IT Desk Desktop App (Default - Automatic)
echo [2] Start Backend Server in visible console (LAN Host / Debug Mode)
echo [3] Launch / Repair Background Notification Agent
echo [4] Run Setup & Verify Environment
echo [5] Exit
echo.

:: Choice with 5-second default timeout to option 1
choice /C 12345 /N /T 4 /D 1 /M "Select option [1-5] (defaults to [1] in 4s): "
set opt=%errorlevel%

if "%opt%"=="1" (
    echo Starting IT Desk Desktop Application...
    start "" "%~dp0IT_Desk.exe"
    exit /b 0
)

if "%opt%"=="2" (
    echo Starting Central Backend Server...
    call "%~dp0backend\run_server.bat"
    exit /b 0
)

if "%opt%"=="3" (
    echo Launching Background Notification Agent...
    start "" "%~dp0IT_Desk_NotificationAgent.exe"
    exit /b 0
)

if "%opt%"=="4" (
    call "%~dp0install_it_desk.bat"
    exit /b 0
)

if "%opt%"=="5" (
    exit /b 0
)

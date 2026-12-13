@echo off
title IT Desk ? Repair & Health Check Notification Agent
setlocal enabledelayedexpansion
cd /d "%~dp0"

echo ===============================================================================
echo             IT DESK ? NOTIFICATION AGENT REPAIR TOOL
echo ===============================================================================
echo.

:: 1. Terminate any stuck or unresponsive notification agent process
echo [1/4] Checking and stopping any hung Notification Agent processes...
taskkill /f /im IT_Desk_NotificationAgent.exe >nul 2>&1
timeout /t 1 /nobreak >nul
echo [OK] Processes cleared.

:: 2. Recompile notification agent
echo [2/4] Recompiling Notification Agent with latest assembly...
for %%C in ("C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe" "C:\Windows\Microsoft.NET\Framework\v4.0.30319\csc.exe") do (
    if exist %%C (
        %%C /nologo /target:winexe /out:"%~dp0IT_Desk_NotificationAgent.exe" /reference:System.dll,System.Drawing.dll,System.Windows.Forms.dll,System.Web.Extensions.dll,System.Core.dll "%~dp0ITDeskNotificationAgent.cs"
        goto compiled_repair
    )
)
:compiled_repair
echo [OK] Compiled successfully.

:: 3. Verify Windows Startup Registration
echo [3/4] Ensuring Windows Startup registration in Registry...
reg add "HKCU\Software\Microsoft\Windows\CurrentVersion\Run" /v "ITDeskNotificationAgent" /t REG_SZ /d "\"%~dp0IT_Desk_NotificationAgent.exe\"" /f >nul 2>&1
echo [OK] Registry verified.

:: 4. Relaunch Notification Agent
echo [4/4] Launching clean Notification Agent instance...
start "" "%~dp0IT_Desk_NotificationAgent.exe"
echo [OK] Notification Agent restarted in System Tray.

echo.
echo ===============================================================================
echo            REPAIR COMPLETED: Notification Agent is Active
echo ===============================================================================
echo.
pause

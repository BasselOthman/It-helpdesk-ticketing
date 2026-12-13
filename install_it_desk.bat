@echo off
title IT Desk Setup
color 0B
setlocal enabledelayedexpansion
cd /d "%~dp0"

echo ===============================================================================
echo            IT DESK WORKSTATION SETUP (v2.6)
echo ===============================================================================
echo.
echo Configuring IT Desk and Always-On Notification Agent...
echo.

:: 1. Verify pre-compiled executables exist
if not exist "%~dp0IT_Desk.exe" (
    echo [*] Compiling IT Desk native launcher...
    for %%C in ("C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe" "C:\Windows\Microsoft.NET\Framework\v4.0.30319\csc.exe") do (
        if exist %%C (
            %%C /nologo /target:winexe /out:"%~dp0IT_Desk.exe" /reference:System.dll,System.Drawing.dll,System.Windows.Forms.dll,System.Core.dll,System.Security.dll "%~dp0Launcher.cs"
        )
    )
)

if not exist "%~dp0IT_Desk_NotificationAgent.exe" (
    echo [*] Compiling Notification Agent...
    for %%C in ("C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe" "C:\Windows\Microsoft.NET\Framework\v4.0.30319\csc.exe") do (
        if exist %%C (
            %%C /nologo /target:winexe /out:"%~dp0IT_Desk_NotificationAgent.exe" /reference:System.dll,System.Drawing.dll,System.Windows.Forms.dll,System.Web.Extensions.dll,System.Core.dll "%~dp0ITDeskNotificationAgent.cs"
        )
    )
)

if not exist "%~dp0IT_Desk.exe" (
    echo [ERROR] IT_Desk.exe could not be found or built!
    pause
    exit /b 1
)
echo [1/4] Executables verified (IT_Desk.exe and IT_Desk_NotificationAgent.exe).

:: 2. Auto-detect Central Server IP from server_config.json
set "DETECTED_HOST="
if exist "%~dp0server_config.json" (
    for /f "tokens=2 delims=:, " %%A in ('findstr /i "server_host" "%~dp0server_config.json"') do (
        set "DETECTED_HOST=%%~A"
        set "DETECTED_HOST=!DETECTED_HOST:"=!"
        set "DETECTED_HOST=!DETECTED_HOST: =!"
    )
)

if not "!DETECTED_HOST!"=="" (
    echo [2/4] Central IT Server detected: !DETECTED_HOST!
    setx IT_DESK_SERVER_HOST "!DETECTED_HOST!" >nul 2>&1
) else (
    echo [2/4] Central IT Server will be auto-discovered via network launcher.
)

:: 3. Create Enterprise Desktop Shortcut (compatible with Local and Roaming/Redirected Desktops)
echo [3/4] Creating Desktop Shortcut: "Followup.lnk"...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$wsh = New-Object -ComObject WScript.Shell; $desktopCandidates = @([Environment]::GetFolderPath('Desktop'), (Join-Path $env:USERPROFILE 'Desktop'), [Environment]::GetFolderPath('CommonDesktopDirectory')); if ($env:OneDrive) { $desktopCandidates += (Join-Path $env:OneDrive 'Desktop') }; $desktopCandidates = $desktopCandidates | Where-Object { $_ -and (Test-Path $_) } | Select-Object -Unique; $legacyShortcuts = @('IT Desk.lnk', 'IT Desk.lnk', 'IT_Desk.lnk'); foreach ($desk in $desktopCandidates) { foreach ($old in $legacyShortcuts) { $p = Join-Path $desk $old; if (Test-Path $p) { try { Remove-Item $p -Force } catch {} } }; try { $sc = $wsh.CreateShortcut([IO.Path]::Combine($desk, 'Followup.lnk')); $sc.TargetPath = '%~dp0IT_Desk.exe'; $sc.WorkingDirectory = '%~dp0'; if (Test-Path '%~dp0app_icon.ico') { $sc.IconLocation = '%~dp0app_icon.ico,0' }; $sc.Description = 'Followup - IT Department Operations & Ticket Management'; $sc.Save(); Write-Host '  -> Desktop shortcut ready:' $sc.FullName } catch {} }"

:: 4. Register Notification Agent in Windows Startup & Launch
echo [4/4] Configuring Always-On Background Notification Agent...
reg add "HKCU\Software\Microsoft\Windows\CurrentVersion\Run" /v "ITDeskNotificationAgent" /t REG_SZ /d "\"%~dp0IT_Desk_NotificationAgent.exe\"" /f >nul 2>&1

powershell -NoProfile -ExecutionPolicy Bypass -Command "$wsh = New-Object -ComObject WScript.Shell; $startup = [Environment]::GetFolderPath('Startup'); $sc = $wsh.CreateShortcut([IO.Path]::Combine($startup, 'ITDeskNotificationAgent.lnk')); $sc.TargetPath = '%~dp0IT_Desk_NotificationAgent.exe'; $sc.WorkingDirectory = '%~dp0'; $sc.Save()" >nul 2>&1

tasklist /fi "imagename eq IT_Desk_NotificationAgent.exe" 2>nul | find /i "IT_Desk_NotificationAgent.exe" >nul
if %ERRORLEVEL% neq 0 (
    start "" "%~dp0IT_Desk_NotificationAgent.exe"
    echo   -> Notification Agent active in Windows System Tray.
) else (
    echo   -> Notification Agent is already running.
)

echo.
echo ===============================================================================
echo                IT DESK WORKSTATION SETUP COMPLETE!
echo ===============================================================================
echo  - Followup Desktop App: Ready on Desktop
echo  - Always-On Notification Agent: Active in System Tray (auto-starts on boot)
echo  - Real-Time Ticket Chat and Push Alerts: Enabled
echo ===============================================================================
echo.
pause

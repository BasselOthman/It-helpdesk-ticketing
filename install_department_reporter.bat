@echo off
title Department Reporter Setup
color 0A
setlocal enabledelayedexpansion
cd /d "%~dp0"

echo ===============================================================================
echo        DEPARTMENT REPORTER INSTALLER (v2.6)
echo ===============================================================================
echo.
echo Installing Department Reporter on this workstation...
echo.

:: 1. Verify pre-compiled launcher exists
if not exist "%~dp0Department_Reporter.exe" (
    echo [*] Launcher executable not found. Compiling native launcher...
    for %%C in ("C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe" "C:\Windows\Microsoft.NET\Framework\v4.0.30319\csc.exe") do (
        if exist %%C (
            %%C /nologo /target:winexe /out:"%~dp0Department_Reporter.exe" "%~dp0DepartmentReporterLauncher.cs"
        )
    )
)

if not exist "%~dp0Department_Reporter.exe" (
    echo [ERROR] Department_Reporter.exe could not be found or built!
    pause
    exit /b 1
)
echo [1/3] Department_Reporter.exe is verified.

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
    echo [2/3] Central IT Server detected: !DETECTED_HOST!
    setx IT_DESK_SERVER_HOST "!DETECTED_HOST!" >nul 2>&1
) else (
    echo [2/3] Central IT Server will be auto-discovered via network launcher.
)

:: 3. Create Enterprise Desktop Shortcut (compatible with Local and Roaming/Redirected Desktops)
echo [3/3] Creating Desktop Shortcut: "IT Help Desk.lnk"...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$wsh = New-Object -ComObject WScript.Shell; $desktopCandidates = @([Environment]::GetFolderPath('Desktop'), (Join-Path $env:USERPROFILE 'Desktop'), [Environment]::GetFolderPath('CommonDesktopDirectory')); if ($env:OneDrive) { $desktopCandidates += (Join-Path $env:OneDrive 'Desktop') }; $desktopCandidates = $desktopCandidates | Where-Object { $_ -and (Test-Path $_) } | Select-Object -Unique; $legacyShortcuts = @('Report IT Problem.lnk', 'Department Problem Reporter.lnk', 'Report Problem.lnk', 'Department_Reporter.lnk'); foreach ($desk in $desktopCandidates) { foreach ($old in $legacyShortcuts) { $p = Join-Path $desk $old; if (Test-Path $p) { try { Remove-Item $p -Force } catch {} } }; try { $sc = $wsh.CreateShortcut([IO.Path]::Combine($desk, 'IT Help Desk.lnk')); $sc.TargetPath = '%~dp0Department_Reporter.exe'; $sc.WorkingDirectory = '%~dp0'; if (Test-Path '%~dp0app_icon.ico') { $sc.IconLocation = '%~dp0app_icon.ico,0' }; $sc.Description = 'Report a technical problem to company IT Help Desk'; $sc.Save(); Write-Host '  -> Shortcut successfully created:' $sc.FullName } catch {} }"

echo.
echo ===============================================================================
echo            DEPARTMENT REPORTER INSTALLED SUCCESSFULLY!
echo ===============================================================================
echo  - Double click "Report IT Problem" on Desktop to open the reporting console.
echo  - Live chat and instant alerts are active.
echo  - Zero IT installation or programming tools required on department PCs.
echo ===============================================================================
echo.
pause

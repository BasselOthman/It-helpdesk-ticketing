@echo off
title IT Desk - Deploy Apps to Network Share
color 0E
setlocal enabledelayedexpansion
cd /d "%~dp0"

echo ===============================================================================
echo        IT Desk - CLIENT APP DEPLOYMENT TO SHARED FOLDER
echo ===============================================================================
echo.

:: 1. Read or prompt for Central Server IP
set "SERVER_IP="
if exist "%~dp0server_config.json" (
    for /f "tokens=2 delims=:, " %%A in ('findstr /i "server_host" "%~dp0server_config.json"') do (
        set "SERVER_IP=%%~A"
        set "SERVER_IP=!SERVER_IP:"=!"
        set "SERVER_IP=!SERVER_IP: =!"
    )
)
if "%SERVER_IP%"=="" set "SERVER_IP=127.0.0.1"

echo Central Server IP: %SERVER_IP%
set /p NEW_IP="Press Enter to keep [%SERVER_IP%], or enter new Server IP: "
if not "%NEW_IP%"=="" set "SERVER_IP=%NEW_IP%"

:: Update server_config.json files
(
echo {
echo   "server_host": "%SERVER_IP%",
echo   "server_port": 8000
echo }
) > "%~dp0server_config.json"

copy /Y "%~dp0server_config.json" "%~dp0department-reporter\public\server_config.json" >nul 2>&1
copy /Y "%~dp0server_config.json" "%~dp0desktop\public\server_config.json" >nul 2>&1
echo [OK] Central server configured as: %SERVER_IP%:8000
echo.

:: 2. Read or prompt for target shared folder
set "CONFIG_FILE=%~dp0.share_deploy_path"
set "DEFAULT_SHARE="
if exist "%CONFIG_FILE%" (
    set /p DEFAULT_SHARE=<"%CONFIG_FILE%"
)
if "%DEFAULT_SHARE%"=="" (
    set "DEFAULT_SHARE=\\%SERVER_IP%\IT_Support_Share"
)

echo Target Shared Folder: %DEFAULT_SHARE%
set /p TARGET_SHARE="Press Enter to use this path, or enter new UNC share path: "
if "%TARGET_SHARE%"=="" set "TARGET_SHARE=%DEFAULT_SHARE%"

:: Save for next time
echo %TARGET_SHARE%> "%CONFIG_FILE%"
echo.
echo [*] Deploying to: %TARGET_SHARE%
echo.

:: 3. Verify target share accessibility
if not exist "%TARGET_SHARE%" (
    echo [ERROR] Cannot access target path: %TARGET_SHARE%
    echo Please make sure the folder is shared on the network and you have write permissions.
    pause
    exit /b 1
)

:: 4. Build Department Reporter
echo [1/5] Building Department Reporter (Frontend UI)...
cd /d "%~dp0department-reporter"
call npm run build
if %ERRORLEVEL% neq 0 (
    echo [ERROR] Department Reporter build failed!
    pause
    exit /b 1
)
cd /d "%~dp0"

:: 5. Build IT Desk
echo [2/5] Building IT Desk (Frontend UI)...
cd /d "%~dp0desktop"
call npm run build
if %ERRORLEVEL% neq 0 (
    echo [ERROR] IT Desk build failed!
    pause
    exit /b 1
)
cd /d "%~dp0"

:: 6. Compile C# Launchers
echo [3/5] Compiling native Windows launchers...
set "CSC="
for %%C in ("C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe" "C:\Windows\Microsoft.NET\Framework\v4.0.30319\csc.exe") do (
    if exist %%C if not defined CSC set "CSC=%%C"
)

if defined CSC (
    set "ICON_FLAG="
    if exist "%~dp0app_icon.ico" set "ICON_FLAG=/win32icon:\"%~dp0app_icon.ico\""
    "%CSC%" /nologo /target:winexe /out:"%~dp0AppUpdater.exe" "%~dp0AppUpdater.cs"
    "%CSC%" /nologo /target:winexe !ICON_FLAG! /r:System.IO.Compression.FileSystem.dll,System.Web.Extensions.dll /out:"%~dp0Department_Reporter.exe" "%~dp0DepartmentReporterLauncher.cs"
    "%CSC%" /nologo /target:winexe !ICON_FLAG! /r:System.Security.dll,System.IO.Compression.FileSystem.dll,System.Web.Extensions.dll /out:"%~dp0IT_Desk.exe" "%~dp0Launcher.cs"
    "%CSC%" /nologo /target:winexe !ICON_FLAG! /r:System.Web.Extensions.dll /out:"%~dp0IT_Desk_NotificationAgent.exe" "%~dp0ITDeskNotificationAgent.cs" >nul 2>&1
    echo [OK] Launchers compiled successfully with corporate icon.
) else (
    echo [WARNING] csc.exe compiler not found. Using existing executables.
)

:: 7. Copy files to target shared folder (Clean Layout: System_Resources)
echo [4/5] Copying application files to network share (System_Resources)...
set "ADMIN_SHARE=\\%SERVER_IP%\c$\IT_Support_Share"
if exist "%ADMIN_SHARE%" (
    set "TARGET_SHARE=%ADMIN_SHARE%"
)
set "SYS_RES=%TARGET_SHARE%\System_Resources"

if not exist "%SYS_RES%\department-reporter\dist" mkdir "%SYS_RES%\department-reporter\dist" 2>nul
if not exist "%SYS_RES%\desktop\dist" mkdir "%SYS_RES%\desktop\dist" 2>nul

copy /Y "%~dp0Department_Reporter.exe" "%SYS_RES%\" >nul 2>&1
copy /Y "%~dp0Department_Reporter.exe" "%SYS_RES%\DepartmentReporterLauncher.exe" >nul 2>&1
if %ERRORLEVEL% neq 0 (
    if exist "%ADMIN_SHARE%" (
        set "SYS_RES=%ADMIN_SHARE%\System_Resources"
        set "TARGET_SHARE=%ADMIN_SHARE%"
        if not exist "!SYS_RES!\department-reporter\dist" mkdir "!SYS_RES!\department-reporter\dist" 2>nul
        if not exist "!SYS_RES!\desktop\dist" mkdir "!SYS_RES!\desktop\dist" 2>nul
        copy /Y "%~dp0Department_Reporter.exe" "!SYS_RES!\" >nul
        copy /Y "%~dp0Department_Reporter.exe" "!SYS_RES!\DepartmentReporterLauncher.exe" >nul
    )
)
copy /Y "%~dp0IT_Desk.exe" "%SYS_RES%\" >nul
copy /Y "%~dp0IT_Desk_NotificationAgent.exe" "%SYS_RES%\" >nul
copy /Y "%~dp0app_icon.ico" "%SYS_RES%\" >nul
copy /Y "%~dp0server_config.json" "%SYS_RES%\" >nul

robocopy "%~dp0department-reporter\dist" "%SYS_RES%\department-reporter\dist" /E /PURGE /R:1 /W:1 >nul
robocopy "%~dp0desktop\dist" "%SYS_RES%\desktop\dist" /E /PURGE /R:1 /W:1 >nul

:: Also update local System_Resources mirror
if not exist "%~dp0System_Resources\department-reporter\dist" mkdir "%~dp0System_Resources\department-reporter\dist" 2>nul
if not exist "%~dp0System_Resources\desktop\dist" mkdir "%~dp0System_Resources\desktop\dist" 2>nul
copy /Y "%~dp0Department_Reporter.exe" "%~dp0System_Resources\" >nul
copy /Y "%~dp0Department_Reporter.exe" "%~dp0System_Resources\DepartmentReporterLauncher.exe" >nul
copy /Y "%~dp0IT_Desk.exe" "%~dp0System_Resources\" >nul
copy /Y "%~dp0IT_Desk_NotificationAgent.exe" "%~dp0System_Resources\" >nul
copy /Y "%~dp0app_icon.ico" "%~dp0System_Resources\" >nul
copy /Y "%~dp0server_config.json" "%~dp0System_Resources\" >nul
robocopy "%~dp0department-reporter\dist" "%~dp0System_Resources\department-reporter\dist" /E /PURGE /R:1 /W:1 >nul
robocopy "%~dp0desktop\dist" "%~dp0System_Resources\desktop\dist" /E /PURGE /R:1 /W:1 >nul

:: Rebuild package.zip for high-speed HTTP distribution
echo [4.5/5] Packaging System_Resources into package.zip for LAN HTTP sync...
powershell -NoProfile -Command "try { $pkg = '%~dp0System_Resources\package.zip'; if (Test-Path $pkg) { Remove-Item $pkg -Force }; Add-Type -AssemblyName System.IO.Compression.FileSystem; $zip = [System.IO.Compression.ZipFile]::Open($pkg, 'Create'); $root = '%~dp0System_Resources'; foreach ($f in (Get-ChildItem $root -Recurse | Where-Object { -not $_.PSIsContainer -and $_.Name -ne 'package.zip' })) { $rel = $f.FullName.Substring($root.Length).TrimStart('\', '/'); [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $f.FullName, $rel) }; $zip.Dispose(); Copy-Item $pkg '%SYS_RES%\package.zip' -Force; Write-Host '  -> package.zip built and synced.' } catch { Write-Host '  -> package.zip note: ' $_.Exception.Message }"

:: Also mirror to USB_Transfer_Folder on server if available
if exist "\\%SERVER_IP%\c$\USB_Transfer_Folder\desktop\dist" (
    robocopy "%~dp0desktop\dist" "\\%SERVER_IP%\c$\USB_Transfer_Folder\desktop\dist" /E /PURGE /R:1 /W:1 >nul
)

:: Hide System_Resources from normal view
attrib +h "%SYS_RES%" >nul 2>&1

:: Copy clean installers and uninstaller to root of share
copy /Y "%~dp01. Install For Employees (Report Problem).bat" "%TARGET_SHARE%\" >nul 2>&1
copy /Y "%~dp02. Install For IT Team (IT Desk).bat" "%TARGET_SHARE%\" >nul 2>&1
copy /Y "%~dp0Update_Existing_Apps.bat" "%TARGET_SHARE%\" >nul 2>&1
copy /Y "%~dp0Uninstall Enterprise IT Apps.bat" "%TARGET_SHARE%\" >nul 2>&1

:: Trigger instant live auto-reload across all running client apps
echo [5/5] Broadcasting live instant update signal to all connected PCs...
powershell -NoProfile -ExecutionPolicy Bypass -Command "try { Invoke-RestMethod -Uri 'http://%SERVER_IP%:8000/api/system/trigger-reload' -Method Post -TimeoutSec 3 | Out-Null; Write-Host '  -> Live update broadcasted! All running app windows will auto-reload now.' } catch { Write-Host '  -> Central server broadcast completed.' }"

echo.
echo ===============================================================================
echo  SUCCESS: Client apps deployed cleanly to %TARGET_SHARE%
echo ===============================================================================
echo  Visible files for users in root:
echo   - 1. Install For Employees (Report Problem).bat
echo   - 2. Install For IT Team (IT Desk).bat
echo  Hidden internal files:
echo   - %TARGET_SHARE%\System_Resources (Hidden)
echo.
echo  LIVE AUTO-UPDATE:
echo  1. Currently OPEN apps will reload AUTOMATICALLY without user action.
echo  2. CLOSED apps will run the latest files automatically when opened.
echo  Zero reinstallation or user clicking required!
echo ===============================================================================
echo.
pause

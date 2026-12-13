@echo off
title Prepare USB Deployment Package
color 0B
cd /d "%~dp0"
set /p USB_DRIVE="Enter destination drive letter (e.g. E: or F:): "
if "%USB_DRIVE%"=="" (
    echo [ERROR] No destination drive provided.
    pause
    exit /b 1
)
echo Copying deployment files to %USB_DRIVE%\ITSupport ...
robocopy "%~dp0." "%USB_DRIVE%\ITSupport" /E /XD node_modules .git backend\venv /XF *.log *.pyc
echo [OK] Package prepared successfully on %USB_DRIVE%\ITSupport
pause

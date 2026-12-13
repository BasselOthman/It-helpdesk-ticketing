@echo off
title Configure Windows Firewall - Enterprise IT Platform
color 0B
net session >nul 2>&1
if %ERRORLEVEL% neq 0 (
    echo [ERROR] Please RIGHT-CLICK this file and select "RUN AS ADMINISTRATOR"!
    pause
    exit /b 1
)

echo ===============================================================================
echo          Enterprise IT Platform - WINDOWS FIREWALL CONFIGURATION
echo ===============================================================================
echo.
echo Allowing inbound TCP traffic for Central IT Desk Backend (Port 8000)...
netsh advfirewall firewall delete rule name="IT Desk Backend (Port 8000)" >nul 2>&1
netsh advfirewall firewall add rule name="IT Desk Backend (Port 8000)" dir=in action=allow protocol=TCP localport=8000 profile=any
echo [OK] Firewall rule created for TCP Port 8000.
echo.
pause

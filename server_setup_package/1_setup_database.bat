@echo off
title Initialize PostgreSQL Database - Enterprise IT Platform
color 0B
cd /d "%~dp0"
echo ===============================================================================
echo        Enterprise IT Platform - POSTGRESQL DATABASE INITIALIZATION
echo ===============================================================================
echo.
echo Executing init_db.sql against local PostgreSQL instance...
psql -U postgres -f "%~dp0init_db.sql"
if %ERRORLEVEL% equ 0 (
    echo [OK] Database 'it_support_db' and user 'it_support_user' created successfully.
) else (
    echo [NOTE] If user/db already exists or postgres password required, verify credentials.
)
echo.
pause

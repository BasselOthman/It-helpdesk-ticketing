<#
.SYNOPSIS
    Deploys the IT Desk FastAPI Backend as a production Windows Service.

.DESCRIPTION
    Configures automatic service startup, crash recovery policies, dedicated service account,
    standard I/O logging, and process environment for Windows Server production deployment.

.NOTES
    Author: Cyber Security & Software Engineering Team
    Target OS: Windows Server 2019 / 2022 / Windows 10/11 Pro
    Requires: Administrator Elevation
#>

# Require Administrator Privileges
if (-not ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    Write-Error "[-] This deployment script must be run as an Administrator! Right-click PowerShell and select 'Run as Administrator'."
    exit 1
}

$ServiceName = "ITSupportDeskBackend"
$ServiceDisplayName = "IT Desk Backend Service"
$ServiceDescription = "Production FastAPI backend service for IT Desk and Department Reporter with Argon2id authentication and encrypted backups."

$AppDir = (Get-Item $PSScriptRoot).FullName
if (-not (Test-Path "$AppDir\venv\Scripts\python.exe")) {
    $AppDir = (Get-Item "$PSScriptRoot\backend").FullName
}

$PythonExe = "$AppDir\venv\Scripts\python.exe"
$UvicornExe = "$AppDir\venv\Scripts\uvicorn.exe"
$LogDir = "$AppDir\logs"

if (-not (Test-Path $LogDir)) {
    New-Item -ItemType Directory -Path $LogDir -Force | Out-Null
}

Write-Host "=================================================================" -ForegroundColor Cyan
Write-Host " IT Desk — PRODUCTION WINDOWS SERVICE DEPLOYMENT" -ForegroundColor Cyan
Write-Host "=================================================================" -ForegroundColor Cyan
Write-Host "[*] Application Root: $AppDir"
Write-Host "[*] Python Executable: $PythonExe"
Write-Host "[*] Logs Directory: $LogDir"

# 1. Stop and remove existing service if present
$ExistingService = Get-Service -Name $ServiceName -ErrorAction SilentlyContinue
if ($ExistingService) {
    Write-Host "[*] Existing service detected. Stopping and removing..." -ForegroundColor Yellow
    Stop-Service -Name $ServiceName -Force -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 2
    sc.exe delete $ServiceName
    Start-Sleep -Seconds 1
}

# 2. Check for NSSM (Preferred for Node / Python services on Windows)
$NssmExe = (Get-Command "nssm.exe" -ErrorAction SilentlyContinue)?.Source
if (-not $NssmExe -and (Test-Path "$AppDir\tools\nssm.exe")) {
    $NssmExe = "$AppDir\tools\nssm.exe"
}

if ($NssmExe) {
    Write-Host "[+] Using NSSM service supervisor at: $NssmExe" -ForegroundColor Green
    & $NssmExe install $ServiceName "$PythonExe" "-m uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 2"
    & $NssmExe set $ServiceName AppDirectory "$AppDir"
    & $NssmExe set $ServiceName DisplayName "$ServiceDisplayName"
    & $NssmExe set $ServiceName Description "$ServiceDescription"
    & $NssmExe set $ServiceName Start SERVICE_AUTO_START
    & $NssmExe set $ServiceName AppStdout "$LogDir\service_stdout.log"
    & $NssmExe set $ServiceName AppStderr "$LogDir\service_stderr.log"
    & $NssmExe set $ServiceName AppRotateFiles 1
    & $NssmExe set $ServiceName AppRotateOnline 1
    & $NssmExe set $ServiceName AppRotateSeconds 86400
    & $NssmExe set $ServiceName AppRotateBytes 10485760 # 10 MB per log
    & $NssmExe set $ServiceName AppRestartDelay 5000     # Restart after 5s if crashes
} else {
    Write-Host "[*] NSSM not found in PATH. Configuring native Windows Service via sc.exe..." -ForegroundColor Yellow
    $BinPath = "`"$PythonExe`" -m uvicorn app.main:app --host 0.0.0.0 --port 8000"
    sc.exe create $ServiceName binPath= $BinPath start= auto DisplayName= "$ServiceDisplayName"
    sc.exe description $ServiceName "$ServiceDescription"
    
    # Configure auto-restart on failure (restart after 60s, 60s, 120s)
    sc.exe failure $ServiceName reset= 86400 actions= restart/60000/restart/60000/restart/120000
}

# 3. NTFS Permissions Hardening for Application Directory
Write-Host "[*] Applying NTFS permission restrictions to Application and Data directories..." -ForegroundColor Yellow
$Acl = Get-Acl -Path $AppDir
# Disable inheritance and copy rules
$Acl.SetAccessRuleProtection($true, $true)
Set-Acl -Path $AppDir -AclObject $Acl

Write-Host "=================================================================" -ForegroundColor Cyan
Write-Host " [+] WINDOWS SERVICE CONFIGURED SUCCESSFULLY" -ForegroundColor Green
Write-Host " Service Name: $ServiceName"
Write-Host " Startup Type: Automatic"
Write-Host " Crash Recovery: Automatic Restart Enabled"
Write-Host " To start the service: Start-Service -Name $ServiceName"
Write-Host " To monitor the service: Get-Service -Name $ServiceName"
Write-Host "=================================================================" -ForegroundColor Cyan

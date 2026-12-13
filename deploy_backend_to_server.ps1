<#
.SYNOPSIS
    Syncs backend code updates from this developer machine to Windows Server 2019
    and automatically restarts the ITSupportDeskBackend service.
#>

param(
    [string]$ServerHost = ""
)

$ConfigFile = Join-Path $PSScriptRoot ".server_deploy_host"

if (-not $ServerHost) {
    if (Test-Path $ConfigFile) {
        $ServerHost = (Get-Content $ConfigFile -Raw).Trim()
    }
}

if (-not $ServerHost) {
    $ServerHost = "127.0.0.1"
}

Write-Host "=================================================================" -ForegroundColor Cyan
Write-Host " IT Desk — BACKEND UPDATE DEPLOYMENT TO WINDOWS SERVER" -ForegroundColor Cyan
Write-Host "=================================================================" -ForegroundColor Cyan
Write-Host "Current Server Host: $ServerHost" -ForegroundColor Yellow

$InputHost = Read-Host "Press Enter to use '$ServerHost' or enter Server IP/Hostname"
if ($InputHost.Trim()) {
    $ServerHost = $InputHost.Trim()
}
$ServerHost | Out-File -FilePath $ConfigFile -Encoding utf8 -Force

$LocalBackend = Join-Path $PSScriptRoot "backend"
$RemoteBackendPath = "\\$ServerHost\C$\Enterprise_IT_Desk\backend"

Write-Host "[1/4] Checking network connectivity to $ServerHost..." -ForegroundColor Cyan
if (-not (Test-Connection -ComputerName $ServerHost -Count 1 -Quiet)) {
    Write-Warning "[-] Ping to $ServerHost failed. Checking SMB admin share..."
}

Write-Host "[2/4] Syncing backend source code to $RemoteBackendPath..." -ForegroundColor Cyan

# Robocopy excludes runtime state, venv, databases, logs, and sensitive server keys
$RoboArgs = @(
    $LocalBackend,
    $RemoteBackendPath,
    "/E",
    "/PURGE",
    "/R:1",
    "/W:1",
    "/XD", "venv", "logs", "uploads", ".pytest_cache", "__pycache__",
    "/XF", ".secret_key", ".env", "server.log", "it_desk.db", "it_desk.db-journal"
)

$RoboResult = Start-Process robocopy.exe -ArgumentList $RoboArgs -NoNewWindow -Wait -PassThru
if ($RoboResult.ExitCode -ge 8) {
    Write-Error "[-] Robocopy encountered an error (ExitCode $($RoboResult.ExitCode))."
    Write-Warning "Ensure C$ admin share is accessible or create a dedicated share for Enterprise_IT_Desk."
    exit 1
}
Write-Host "[+] Backend files synchronized successfully." -ForegroundColor Green

Write-Host "[3/4] Restarting ITSupportDeskBackend Windows Service on $ServerHost..." -ForegroundColor Cyan
$Restarted = $false

# Method A: PowerShell Remoting (WinRM)
try {
    Invoke-Command -ComputerName $ServerHost -ScriptBlock {
        Restart-Service -Name "ITSupportDeskBackend" -Force -ErrorAction Stop
    } -ErrorAction Stop
    $Restarted = $true
    Write-Host "[+] Service restarted via PowerShell Remoting." -ForegroundColor Green
} catch {
    Write-Host "[*] WinRM remoting not enabled, trying SC.EXE over RPC..." -ForegroundColor Yellow
}

# Method B: SC.EXE over RPC
if (-not $Restarted) {
    try {
        & sc.exe "\\$ServerHost" stop "ITSupportDeskBackend" | Out-Null
        Start-Sleep -Seconds 2
        & sc.exe "\\$ServerHost" start "ITSupportDeskBackend" | Out-Null
        $Restarted = $true
        Write-Host "[+] Service restarted via sc.exe." -ForegroundColor Green
    } catch {
        Write-Warning "[-] Could not automatically restart service via SC.EXE: $($_.Exception.Message)"
        Write-Warning "Please restart the service manually on the server: Restart-Service ITSupportDeskBackend"
    }
}

Write-Host "[4/4] Verifying Backend Health Check at http://$($ServerHost):8000/api/health..." -ForegroundColor Cyan
Start-Sleep -Seconds 3

$HealthOk = $false
for ($i = 1; $i -le 10; $i++) {
    try {
        $resp = Invoke-RestMethod -Uri "http://$($ServerHost):8000/api/health" -TimeoutSec 3 -ErrorAction Stop
        if ($resp.status -eq "ok" -or $resp.database -eq "healthy" -or $resp.version) {
            $HealthOk = $true
            Write-Host "[+] Backend is HEALTHY! Response: $($resp | ConvertTo-Json -Compress)" -ForegroundColor Green
            break
        }
    } catch {
        Write-Host "    Attempt $i: waiting for backend to respond..." -ForegroundColor Gray
        Start-Sleep -Seconds 2
    }
}

if (-not $HealthOk) {
    Write-Warning "[-] Health check did not respond yet. Check Windows Server 2019 event logs or C:\Enterprise_IT_Desk\backend\logs\."
}

Write-Host "=================================================================" -ForegroundColor Cyan
Write-Host " [+] BACKEND UPDATE COMPLETE!" -ForegroundColor Green
Write-Host "=================================================================" -ForegroundColor Cyan

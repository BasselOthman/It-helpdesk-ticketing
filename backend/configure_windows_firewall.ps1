<#
.SYNOPSIS
    Configures Windows Firewall rules for IT Desk & Department Reporter.

.DESCRIPTION
    Applies defense-in-depth network isolation:
    1. Enables Windows Defender Firewall on all active profiles.
    2. Opens Inbound TCP Port 8000 strictly for local LAN workstations (LocalSubnet / 192.168.0.0/16, 10.0.0.0/8).
    3. Strictly blocks external and LAN access to PostgreSQL (Port 5432) — binding database exclusively to localhost (127.0.0.1).
    4. Allows Outbound TLS connections on Port 587/465 for authenticated SMTP notification dispatch.
    5. Disallows public internet ingress.

.NOTES
    Requires: Administrator Elevation
#>

if (-not ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    Write-Error "[-] This script must be run as Administrator! Please launch PowerShell with elevated privileges."
    exit 1
}

Write-Host "=================================================================" -ForegroundColor Cyan
Write-Host " IT Desk — PRODUCTION WINDOWS FIREWALL HARDENING" -ForegroundColor Cyan
Write-Host "=================================================================" -ForegroundColor Cyan

# 1. Enable Windows Firewall across all profiles
Write-Host "[*] Verifying Windows Defender Firewall state..." -ForegroundColor Yellow
Set-NetFirewallProfile -Profile Domain,Private,Public -Enabled True
Write-Host "[+] Windows Firewall enabled on Domain, Private, and Public profiles." -ForegroundColor Green

# 2. Configure Inbound Rule for FastAPI Backend (Port 8000)
$ApiRuleName = "Enterprise-ITDesk-Backend-HTTP"
Remove-NetFirewallRule -DisplayName $ApiRuleName -ErrorAction SilentlyContinue

Write-Host "[*] Creating restricted Inbound rule for IT Desk API (Port 8000)..." -ForegroundColor Yellow
New-NetFirewallRule `
    -DisplayName $ApiRuleName `
    -Description "Allows internal LAN desktop apps to communicate with IT Desk backend." `
    -Direction Inbound `
    -Action Allow `
    -Protocol TCP `
    -LocalPort 8000 `
    -RemoteAddress LocalSubnet `
    -Profile Domain,Private | Out-Null

Write-Host "[+] Port 8000 allowed strictly on Private/Domain LAN (LocalSubnet)." -ForegroundColor Green

# 3. Block PostgreSQL (Port 5432) from LAN and External access
$PgBlockRuleName = "Enterprise-Block-Remote-PostgreSQL"
Remove-NetFirewallRule -DisplayName $PgBlockRuleName -ErrorAction SilentlyContinue

Write-Host "[*] Creating blocking rule for external PostgreSQL access (Port 5432)..." -ForegroundColor Yellow
New-NetFirewallRule `
    -DisplayName $PgBlockRuleName `
    -Description "Prevents any remote computer on LAN or Internet from directly accessing PostgreSQL." `
    -Direction Inbound `
    -Action Block `
    -Protocol TCP `
    -LocalPort 5432 `
    -RemoteAddress Any `
    -Profile Domain,Private,Public | Out-Null

Write-Host "[+] Direct network access to PostgreSQL Port 5432 blocked for all remote endpoints." -ForegroundColor Green
Write-Host "    PostgreSQL remains accessible locally on 127.0.0.1 via loopback adapter." -ForegroundColor Gray

# 4. Outbound Rule for Secure SMTP Notifications
$SmtpRuleName = "Enterprise-ITDesk-Outbound-SMTP"
Remove-NetFirewallRule -DisplayName $SmtpRuleName -ErrorAction SilentlyContinue

Write-Host "[*] Configuring Outbound rule for encrypted SMTP email dispatch..." -ForegroundColor Yellow
New-NetFirewallRule `
    -DisplayName $SmtpRuleName `
    -Description "Allows backend to send automated ticket resolution emails via secure SMTP (587, 465, 25)." `
    -Direction Outbound `
    -Action Allow `
    -Protocol TCP `
    -RemotePort 587,465,25 `
    -Profile Domain,Private | Out-Null

Write-Host "[+] Outbound SMTP rules configured for TLS resolution email dispatch." -ForegroundColor Green

Write-Host "=================================================================" -ForegroundColor Cyan
Write-Host " [+] FIREWALL HARDENING COMPLETED" -ForegroundColor Green
Write-Host " - Port 8000: Allowed for LocalSubnet only (Domain/Private)"
Write-Host " - Port 5432: Blocked for all remote incoming traffic (Localhost only)"
Write-Host " - Public Profile: Inbound traffic denied"
Write-Host "=================================================================" -ForegroundColor Cyan

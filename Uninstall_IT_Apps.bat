<# :
@echo off
setlocal
pushd "%~dp0" 2>nul
title Clean App Uninstaller
color 0C
set "SCRIPT_DIR=%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$content = [System.IO.File]::ReadAllText('%~f0', [System.Text.Encoding]::UTF8); & ([ScriptBlock]::Create($content))"
set EXITCODE=%ERRORLEVEL%
popd 2>nul
pause
exit /b %EXITCODE%
#>

Write-Host "===============================================================================" -ForegroundColor Red
Write-Host "        APPLICATION UNINSTALLER" -ForegroundColor Red
Write-Host "===============================================================================" -ForegroundColor Red
Write-Host ""
Write-Host "Removing all Enterprise IT Help Desk and Followup applications..." -ForegroundColor Yellow
Write-Host "Please wait a few seconds..." -ForegroundColor Yellow
Write-Host ""

# 1. Terminate running instances
Write-Host "  -> [1/4] Terminating active application processes..." -ForegroundColor Cyan
try {
    Get-Process -Name 'Department_Reporter', 'IT_Desk', 'IT_Desk_NotificationAgent' -ErrorAction SilentlyContinue | ForEach-Object {
        try { $_.Kill(); $_.WaitForExit(1500) } catch {}
    }
} catch {}

# 2. Remove Windows startup registration & scheduled tasks
Write-Host "  -> [2/4] Removing startup entries and scheduled tasks..." -ForegroundColor Cyan
try {
    schtasks /delete /tn "ITDeskNotificationAgent" /f 2>$null | Out-Null
} catch {}
try {
    Remove-ItemProperty -Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run' -Name 'ITDeskNotificationAgent' -Force -ErrorAction SilentlyContinue
} catch {}

# 3. Clean shortcuts
Write-Host "  -> [3/4] Cleaning Desktop, Start Menu, and Taskbar shortcuts..." -ForegroundColor Cyan
$wsh = New-Object -ComObject WScript.Shell
$desktopCandidates = @([Environment]::GetFolderPath('Desktop'))
if ($env:USERPROFILE) {
    $pDesk = Join-Path $env:USERPROFILE 'Desktop'
    if ((Test-Path $pDesk) -and ($pDesk -ne $desktopCandidates[0])) { $desktopCandidates += $pDesk }
}
if ($env:OneDrive) {
    $odDesk = Join-Path $env:OneDrive 'Desktop'
    if (Test-Path $odDesk) { $desktopCandidates += $odDesk }
}
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if ($isAdmin) {
    $cDesk = [Environment]::GetFolderPath('CommonDesktopDirectory')
    if (Test-Path $cDesk) { $desktopCandidates += $cDesk }
}
$desktopCandidates = $desktopCandidates | Select-Object -Unique

$shortcutsToRemove = @(
    'IT Help Desk.lnk',
    'Report IT Problem.lnk',
    'Department Problem Reporter.lnk',
    'Report Problem.lnk',
    'Department_Reporter.lnk',
    'Followup.lnk',
    'IT Desk.lnk',
    'IT Desk.lnk',
    'IT_Desk.lnk',
    'ITDeskNotificationAgent.lnk'
)

foreach ($desk in $desktopCandidates) {
    foreach ($sName in $shortcutsToRemove) {
        $p = Join-Path $desk $sName
        if (Test-Path $p) {
            try { Remove-Item $p -Force -ErrorAction SilentlyContinue } catch {}
        }
    }
}

# Start Menu programs
$progRoots = @([Environment]::GetFolderPath('Programs'))
if ($isAdmin) {
    $cProg = [Environment]::GetFolderPath('CommonPrograms')
    if (Test-Path $cProg) { $progRoots += $cProg }
}
foreach ($pRoot in $progRoots) {
    $menuDir = Join-Path $pRoot 'Enterprise IT'
    if (Test-Path $menuDir) {
        try { Remove-Item $menuDir -Recurse -Force -ErrorAction SilentlyContinue } catch {}
    }
}

# Startup folder
$startup = [Environment]::GetFolderPath('Startup')
$agentStartup = Join-Path $startup 'ITDeskNotificationAgent.lnk'
if (Test-Path $agentStartup) {
    try { Remove-Item $agentStartup -Force -ErrorAction SilentlyContinue } catch {}
}

# Taskbar and Start pins
$taskbarDir = Join-Path $env:APPDATA 'Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar'
if (Test-Path $taskbarDir) {
    foreach ($sName in $shortcutsToRemove) {
        $p = Join-Path $taskbarDir $sName
        if (Test-Path $p) { try { Remove-Item $p -Force -ErrorAction SilentlyContinue } catch {} }
    }
}

# 4. Remove Application Files
Write-Host "  -> [4/4] Removing local application files..." -ForegroundColor Cyan
$foldersToRemove = @(
    (Join-Path $env:LOCALAPPDATA 'Enterprise IT'),
    (Join-Path $env:LOCALAPPDATA 'Department_Reporter'),
    (Join-Path $env:LOCALAPPDATA 'ITDesk_AppProfile')
)
foreach ($f in $foldersToRemove) {
    if (Test-Path $f) {
        try { Remove-Item $f -Recurse -Force -ErrorAction SilentlyContinue } catch {}
    }
}

# Refresh shell icon cache
try {
    Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public class ShellRefresh { [DllImport("shell32.dll")] public static extern void SHChangeNotify(int wEventId, int uFlags, IntPtr dwItem1, IntPtr dwItem2); }'
    [ShellRefresh]::SHChangeNotify(0x08000000, 0x1000, [IntPtr]::Zero, [IntPtr]::Zero)
} catch {}

Write-Host ""
Write-Host "===============================================================================" -ForegroundColor Green
Write-Host "                 UNINSTALLATION COMPLETE!" -ForegroundColor Green
Write-Host "===============================================================================" -ForegroundColor Green
Write-Host " All Enterprise applications, shortcuts, and background agents have been"
Write-Host " completely removed from this PC."
Write-Host ""
Write-Host " You can cleanly reinstall at any time by running:"
Write-Host "  - 1. Install For Employees (Report Problem).bat"
Write-Host "  - 2. Install For IT Team (IT Desk).bat"
Write-Host "===============================================================================" -ForegroundColor Green
Write-Host ""
exit 0

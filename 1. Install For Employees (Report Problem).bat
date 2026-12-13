<# :
@echo off
setlocal
pushd "%~dp0" 2>nul
title IT Help Desk Setup
color 0A
set "SCRIPT_DIR=%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$content = [System.IO.File]::ReadAllText('%~f0', [System.Text.Encoding]::UTF8); & ([ScriptBlock]::Create($content))"
set EXITCODE=%ERRORLEVEL%
popd 2>nul
pause
exit /b %EXITCODE%
#>

Write-Host "===============================================================================" -ForegroundColor Green
Write-Host "       IT HELP DESK INSTALLER" -ForegroundColor Green
Write-Host "===============================================================================" -ForegroundColor Green
Write-Host ""
Write-Host "Installing and configuring IT Help Desk..." -ForegroundColor Cyan
Write-Host ""

# 1. Terminate running instances
try {
    Get-Process -Name 'Department_Reporter' -ErrorAction SilentlyContinue | ForEach-Object {
        try { $_.Kill(); $_.WaitForExit(1000) } catch {}
    }
} catch {}

# 2. Multi-Candidate Source Discovery
$candList = @()
$scriptDir = $env:SCRIPT_DIR
if (-not $scriptDir -or -not (Test-Path $scriptDir)) {
    $scriptDir = (Get-Location).Path
}
if ($scriptDir) {
    $candList += (Join-Path $scriptDir 'System_Resources')
    $candList += $scriptDir.TrimEnd('\', '/')
    try {
        $par = Split-Path $scriptDir.TrimEnd('\', '/') -Parent
        if ($par) { $candList += (Join-Path $par 'System_Resources') }
    } catch {}
}
$candList += '\\127.0.0.1\IT_Support_Share\System_Resources'
$candList += '\\TicketSystem\IT_Support_Share\System_Resources'
$candList += '\\TicketSystem.JM.local\IT_Support_Share\System_Resources'
$candList += 'C:\IT_Support_Share\System_Resources'
$candList += 'D:\Gitdata\System_Resources'
$envHost = [Environment]::GetEnvironmentVariable('IT_DESK_SERVER_HOST', 'User')
if ($envHost) {
    $candList += ('\\' + $envHost + '\IT_Support_Share\System_Resources')
}

$share = $null
foreach ($cand in $candList) {
    if ($cand -and (Test-Path (Join-Path $cand 'Department_Reporter.exe'))) {
        $share = $cand
        break
    } elseif ($cand -and (Test-Path $cand) -and (Test-Path (Join-Path $cand 'System_Resources\Department_Reporter.exe'))) {
        $share = (Join-Path $cand 'System_Resources')
        break
    }
}

# High-Speed HTTP Fallback (if network share is unreachable)
if (-not $share) {
    Write-Host "  -> Network share unreachable, downloading installation package from Central Server via HTTP..." -ForegroundColor Yellow
    [System.Net.ServicePointManager]::SecurityProtocol = [System.Net.SecurityProtocolType]'Tls12,Tls11,Tls'
    $httpUrls = @(
        'http://127.0.0.1:8000/System_Resources/package.zip',
        'http://ticketsystem:8000/System_Resources/package.zip',
        'http://ticketsystem.jm.local:8000/System_Resources/package.zip'
    )
    if ($envHost) {
        $httpUrls = @("http://${envHost}:8000/System_Resources/package.zip") + $httpUrls
    }
    $tempZip = Join-Path $env:TEMP 'ITSupport_package.zip'
    $tempDir = Join-Path $env:TEMP 'ITSupport_System_Resources'
    if (Test-Path $tempDir) { Remove-Item $tempDir -Recurse -Force -ErrorAction SilentlyContinue }
    
    foreach ($u in $httpUrls) {
        try {
            $wc = New-Object System.Net.WebClient
            $wc.Proxy = $null
            $wc.DownloadFile($u, $tempZip)
            if (Test-Path $tempZip) {
                Add-Type -AssemblyName System.IO.Compression.FileSystem
                [System.IO.Compression.ZipFile]::ExtractToDirectory($tempZip, $tempDir)
                if (Test-Path (Join-Path $tempDir 'Department_Reporter.exe')) {
                    $share = $tempDir
                    break
                }
            }
        } catch {}
    }
}

if (-not $share) {
    Write-Host ""
    Write-Host "[ERROR] Could not locate installation assets via Network Share or HTTP." -ForegroundColor Red
    Write-Host "Please ensure you are connected to the company network (127.0.0.1)." -ForegroundColor Red
    exit 1
}

Write-Host "  -> Source: $share" -ForegroundColor Gray

# 3. Target Directories (Standard C:\ITSupport + Compatibility Bridge)
$stdRoot = 'C:\ITSupport'
$stdLauncher = Join-Path $stdRoot 'Launcher'
$stdDept = Join-Path $stdRoot 'DepartmentReporter'
$stdVersions = Join-Path $stdDept 'versions\1.0.17'
$stdLogs = Join-Path $stdDept 'update_logs'

try {
    New-Item -ItemType Directory -Path $stdLauncher -Force -ErrorAction SilentlyContinue | Out-Null
    New-Item -ItemType Directory -Path $stdVersions -Force -ErrorAction SilentlyContinue | Out-Null
    New-Item -ItemType Directory -Path $stdLogs -Force -ErrorAction SilentlyContinue | Out-Null
    '1.0.17' | Out-File -FilePath (Join-Path $stdDept 'current_version.txt') -Encoding ascii -Force -ErrorAction SilentlyContinue
    & icacls.exe $stdRoot /grant 'Users:(OI)(CI)F' /t /q 2>$null | Out-Null
} catch {}

$localDir = Join-Path $env:LOCALAPPDATA 'Enterprise IT\IT Help Desk'
$legacyDir = Join-Path $env:LOCALAPPDATA 'Enterprise IT\Report IT Problem'
if (!(Test-Path $localDir)) { New-Item -ItemType Directory -Path $localDir -Force | Out-Null }
if (!(Test-Path $legacyDir)) { New-Item -ItemType Directory -Path $legacyDir -Force | Out-Null }

function Safe-Copy([string]$src, [string]$dst) {
    if (-not (Test-Path $src)) { return }
    $dDir = Split-Path $dst -Parent
    if (!(Test-Path $dDir)) { try { New-Item -ItemType Directory -Path $dDir -Force | Out-Null } catch {} }
    if (Test-Path $dst) { try { (Get-Item $dst -Force).IsReadOnly = $false } catch {} }
    $done = $false
    for ($i = 0; $i -lt 3; $i++) {
        try { Copy-Item -Path $src -Destination $dst -Force -ErrorAction Stop; $done = $true; break }
        catch { Start-Sleep -Milliseconds 300 }
    }
    if ($done) { return }
    if (Test-Path $dst) {
        $tempOld = $dst + '.old_' + [Guid]::NewGuid().ToString().Substring(0,8) + '.tmp'
        try { Move-Item -Path $dst -Destination $tempOld -Force -ErrorAction Stop }
        catch {
            $pName = [System.IO.Path]::GetFileNameWithoutExtension($dst)
            Get-Process -Name $pName -ErrorAction SilentlyContinue | ForEach-Object { try { $_.Kill(); $_.WaitForExit(1000) } catch {} }
            Move-Item -Path $dst -Destination $tempOld -Force -ErrorAction SilentlyContinue
        }
        Copy-Item -Path $src -Destination $dst -Force
        try { Remove-Item -Path $tempOld -Force -ErrorAction SilentlyContinue } catch {}
    } else {
        Copy-Item -Path $src -Destination $dst -Force
    }
}

# 4. Copy Binaries & Web Assets
Write-Host "  -> [1/4] Installing application binaries to C:\ITSupport\Launcher..." -ForegroundColor Cyan
Safe-Copy (Join-Path $share 'Department_Reporter.exe') (Join-Path $stdLauncher 'Department_Reporter.exe')
Safe-Copy (Join-Path $share 'Department_Reporter.exe') (Join-Path $stdLauncher 'DepartmentReporterLauncher.exe')
Safe-Copy (Join-Path $share 'app_icon.ico') (Join-Path $stdLauncher 'app_icon.ico')
Safe-Copy (Join-Path $share 'server_config.json') (Join-Path $stdLauncher 'server_config.json')

# Compatibility copies
Safe-Copy (Join-Path $share 'Department_Reporter.exe') (Join-Path $localDir 'Department_Reporter.exe')
Safe-Copy (Join-Path $share 'app_icon.ico') (Join-Path $localDir 'app_icon.ico')
Safe-Copy (Join-Path $share 'server_config.json') (Join-Path $localDir 'server_config.json')
Safe-Copy (Join-Path $share 'Department_Reporter.exe') (Join-Path $legacyDir 'Department_Reporter.exe')
Safe-Copy (Join-Path $share 'app_icon.ico') (Join-Path $legacyDir 'app_icon.ico')
Safe-Copy (Join-Path $share 'server_config.json') (Join-Path $legacyDir 'server_config.json')

Write-Host "  -> [2/4] Installing web application assets to C:\ITSupport\DepartmentReporter\versions\1.0.17..." -ForegroundColor Cyan
$distSrc = Join-Path $share 'department-reporter\dist'
if (-not (Test-Path $distSrc)) { $distSrc = Join-Path $share 'dist' }
$distDest = Join-Path $localDir 'department-reporter\dist'
$distLegacy = Join-Path $legacyDir 'department-reporter\dist'
if (Test-Path $distSrc) {
    robocopy $distSrc $stdVersions /MIR /NP /NFL /NDL /R:1 /W:1 | Out-Null
    robocopy $distSrc $distDest /MIR /NP /NFL /NDL /R:1 /W:1 | Out-Null
    robocopy $distSrc $distLegacy /MIR /NP /NFL /NDL /R:1 /W:1 | Out-Null
}

[Environment]::SetEnvironmentVariable('IT_DESK_SERVER_HOST', '127.0.0.1', 'User')

# 5. Desktop Shortcuts Creation (Targeting C:\ITSupport\Launcher)
Write-Host "  -> [3/4] Updating Desktop Shortcuts with Golden Corporate Logo..." -ForegroundColor Cyan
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
$desktopCandidates = $desktopCandidates | Select-Object -Unique

$shortcutTargetExe = if (Test-Path (Join-Path $stdLauncher 'Department_Reporter.exe')) { Join-Path $stdLauncher 'Department_Reporter.exe' } else { Join-Path $localDir 'Department_Reporter.exe' }
$shortcutWorkDir   = if (Test-Path (Join-Path $stdLauncher 'Department_Reporter.exe')) { $stdLauncher } else { $localDir }
$shortcutIconPath  = if (Test-Path (Join-Path $stdLauncher 'app_icon.ico')) { Join-Path $stdLauncher 'app_icon.ico' } else { Join-Path $localDir 'app_icon.ico' }

$legacyShortcutNames = @('Report IT Problem.lnk', 'Department Problem Reporter.lnk', 'Report Problem.lnk', 'Department_Reporter.lnk')
foreach ($desk in $desktopCandidates) {
    foreach ($oldName in $legacyShortcutNames) {
        $oldPath = Join-Path $desk $oldName
        if (Test-Path $oldPath) {
            try { Remove-Item $oldPath -Force -ErrorAction SilentlyContinue } catch {}
        }
    }
    try {
        $sc1 = $wsh.CreateShortcut((Join-Path $desk 'IT Help Desk.lnk'))
        $sc1.TargetPath = $shortcutTargetExe
        $sc1.WorkingDirectory = $shortcutWorkDir
        $sc1.IconLocation = $shortcutIconPath + ',0'
        $sc1.Description = 'Enterprise IT IT Help Desk'
        $sc1.Save()
    } catch {}
}

# Clean old Taskbar pins
$taskbarDir = Join-Path $env:APPDATA 'Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar'
if (Test-Path $taskbarDir) {
    foreach ($oldName in $legacyShortcutNames) {
        $oldTb = Join-Path $taskbarDir $oldName
        if (Test-Path $oldTb) { try { Remove-Item $oldTb -Force -ErrorAction SilentlyContinue } catch {} }
    }
}

# 6. Start Menu Registration
Write-Host "  -> [4/4] Registering in Start Menu & Windows Search..." -ForegroundColor Cyan
$menuDir = Join-Path ([Environment]::GetFolderPath('Programs')) 'Enterprise IT'
if (!(Test-Path $menuDir)) {
    try { New-Item -ItemType Directory -Path $menuDir -Force -ErrorAction SilentlyContinue | Out-Null } catch {}
}
if (Test-Path $menuDir) {
    foreach ($oldName in $legacyShortcutNames) {
        $oldMenuPath = Join-Path $menuDir $oldName
        if (Test-Path $oldMenuPath) {
            try { Remove-Item $oldMenuPath -Force -ErrorAction SilentlyContinue } catch {}
        }
    }
    try {
        $sc2 = $wsh.CreateShortcut((Join-Path $menuDir 'IT Help Desk.lnk'))
        $sc2.TargetPath = Join-Path $localDir 'Department_Reporter.exe'
        $sc2.WorkingDirectory = $localDir
        $sc2.IconLocation = (Join-Path $localDir 'app_icon.ico') + ',0'
        $sc2.Description = 'Enterprise IT IT Help Desk'
        $sc2.Save()
    } catch {}
}

# Refresh Windows Explorer Icon Cache
try {
    Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public class ShellRefresh { [DllImport("shell32.dll")] public static extern void SHChangeNotify(int wEventId, int uFlags, IntPtr dwItem1, IntPtr dwItem2); }'
    [ShellRefresh]::SHChangeNotify(0x08000000, 0x1000, [IntPtr]::Zero, [IntPtr]::Zero)
} catch {}

Write-Host ""
Write-Host "===============================================================================" -ForegroundColor Green
Write-Host "            INSTALLATION COMPLETED SUCCESSFULLY!" -ForegroundColor Green
Write-Host "===============================================================================" -ForegroundColor Green
Write-Host " APPLICATION DOWNLOADED LOCALLY TO:"
Write-Host " $localDir"
Write-Host ""
Write-Host " WHERE TO FIND THE APP ON THIS PC:"
Write-Host ' 1. On your Desktop: "IT Help Desk" (Golden Company Logo).'
Write-Host ' 2. In Windows Start Menu: Search for "IT Help Desk" or "Enterprise".'
Write-Host ""
Write-Host " NOTE:"
Write-Host " The app opens even when disconnected from the network."
Write-Host " When connected to LAN, it automatically syncs with the central IT Help Desk."
Write-Host "===============================================================================" -ForegroundColor Green
Write-Host ""
exit 0

<# :
@echo off
setlocal
pushd "%~dp0" 2>nul
title Instant Brand and Shortcut Refresh
color 0E
set "SCRIPT_DIR=%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$content = [System.IO.File]::ReadAllText('%~f0', [System.Text.Encoding]::UTF8); & ([ScriptBlock]::Create($content))"
set EXITCODE=%ERRORLEVEL%
popd 2>nul
pause
exit /b %EXITCODE%
#>

Write-Host "===============================================================================" -ForegroundColor Yellow
Write-Host "        INSTANT SHORTCUT & ICON REFRESH" -ForegroundColor Yellow
Write-Host "===============================================================================" -ForegroundColor Yellow
Write-Host ""
Write-Host "Refreshing Desktop shortcuts to `"IT Help Desk`" with official Golden Logo..." -ForegroundColor Cyan
Write-Host "Please wait a few seconds..." -ForegroundColor Cyan
Write-Host ""

# 1. Terminate running instances
try {
    Get-Process -Name 'Department_Reporter', 'IT_Desk', 'IT_Desk_NotificationAgent' -ErrorAction SilentlyContinue | ForEach-Object {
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
    Write-Host "[ERROR] Could not access installation assets via Network Share or HTTP." -ForegroundColor Red
    Write-Host "Please ensure you are connected to the company network (127.0.0.1)." -ForegroundColor Red
    exit 1
}

Write-Host "  -> Source: $share" -ForegroundColor Gray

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

# 3. Standard C:\ITSupport Setup
$stdRoot = 'C:\ITSupport'
$stdLauncher = Join-Path $stdRoot 'Launcher'
$stdDept = Join-Path $stdRoot 'DepartmentReporter'
$stdIT = Join-Path $stdRoot 'ITDesk'
try {
    New-Item -ItemType Directory -Path $stdLauncher -Force -ErrorAction SilentlyContinue | Out-Null
    New-Item -ItemType Directory -Path (Join-Path $stdDept 'versions\1.0.17') -Force -ErrorAction SilentlyContinue | Out-Null
    New-Item -ItemType Directory -Path (Join-Path $stdDept 'update_logs') -Force -ErrorAction SilentlyContinue | Out-Null
    '1.0.17' | Out-File -FilePath (Join-Path $stdDept 'current_version.txt') -Encoding ascii -Force -ErrorAction SilentlyContinue
    
    New-Item -ItemType Directory -Path (Join-Path $stdIT 'versions\2.0.9') -Force -ErrorAction SilentlyContinue | Out-Null
    New-Item -ItemType Directory -Path (Join-Path $stdIT 'update_logs') -Force -ErrorAction SilentlyContinue | Out-Null
    '2.0.9' | Out-File -FilePath (Join-Path $stdIT 'current_version.txt') -Encoding ascii -Force -ErrorAction SilentlyContinue
    & icacls.exe $stdRoot /grant 'Users:(OI)(CI)F' /t /q 2>$null | Out-Null
} catch {}

# Copy to C:\ITSupport\Launcher
Safe-Copy (Join-Path $share 'Department_Reporter.exe') (Join-Path $stdLauncher 'Department_Reporter.exe')
Safe-Copy (Join-Path $share 'Department_Reporter.exe') (Join-Path $stdLauncher 'DepartmentReporterLauncher.exe')
Safe-Copy (Join-Path $share 'IT_Desk.exe') (Join-Path $stdLauncher 'IT_Desk.exe')
Safe-Copy (Join-Path $share 'IT_Desk_NotificationAgent.exe') (Join-Path $stdLauncher 'IT_Desk_NotificationAgent.exe')
Safe-Copy (Join-Path $share 'app_icon.ico') (Join-Path $stdLauncher 'app_icon.ico')
Safe-Copy (Join-Path $share 'server_config.json') (Join-Path $stdLauncher 'server_config.json')

$distDeptSrc = Join-Path $share 'department-reporter\dist'
if (-not (Test-Path $distDeptSrc)) { $distDeptSrc = Join-Path $share 'dist' }
if (Test-Path $distDeptSrc) {
    robocopy $distDeptSrc (Join-Path $stdDept 'versions\1.0.17') /MIR /NP /NFL /NDL /R:1 /W:1 | Out-Null
}

$distItSrc = Join-Path $share 'desktop\dist'
if (-not (Test-Path $distItSrc)) { $distItSrc = Join-Path $share 'dist' }
if (Test-Path $distItSrc) {
    robocopy $distItSrc (Join-Path $stdIT 'versions\2.0.9') /MIR /NP /NFL /NDL /R:1 /W:1 | Out-Null
}

# 4. Update Legacy / Compatibility Directories
$helpDeskDirs = @(
    (Join-Path $env:LOCALAPPDATA 'Enterprise IT\IT Help Desk'),
    (Join-Path $env:LOCALAPPDATA 'Enterprise IT\Report IT Problem')
)
Write-Host "  -> [1/4] Updating IT Help Desk binaries & assets..." -ForegroundColor Cyan
foreach ($hd in $helpDeskDirs) {
    if (!(Test-Path $hd)) { try { New-Item -ItemType Directory -Path $hd -Force | Out-Null } catch {} }
    Safe-Copy (Join-Path $share 'Department_Reporter.exe') (Join-Path $hd 'Department_Reporter.exe')
    Safe-Copy (Join-Path $share 'app_icon.ico') (Join-Path $hd 'app_icon.ico')
    Safe-Copy (Join-Path $share 'server_config.json') (Join-Path $hd 'server_config.json')
    $dstDist = Join-Path $hd 'department-reporter\dist'
    if (Test-Path $distDeptSrc) {
        robocopy $distDeptSrc $dstDist /MIR /NP /NFL /NDL /R:1 /W:1 | Out-Null
    }
}

$followupPrimary = Join-Path $env:LOCALAPPDATA 'Enterprise IT\Followup'
$followupLegacy  = Join-Path $env:LOCALAPPDATA 'Enterprise IT\IT Desk'
$hasFollowup = (Test-Path (Join-Path $followupPrimary 'IT_Desk.exe')) -or (Test-Path (Join-Path $followupLegacy 'IT_Desk.exe')) -or (Test-Path (Join-Path $share 'IT_Desk.exe'))
if ($hasFollowup) {
    Write-Host "  -> [2/4] Updating Followup (IT Desk) binaries & assets..." -ForegroundColor Cyan
    $itDirs = @($followupPrimary, $followupLegacy)
    foreach ($itD in $itDirs) {
        if (!(Test-Path $itD)) { try { New-Item -ItemType Directory -Path $itD -Force | Out-Null } catch {} }
        Safe-Copy (Join-Path $share 'IT_Desk.exe') (Join-Path $itD 'IT_Desk.exe')
        Safe-Copy (Join-Path $share 'IT_Desk_NotificationAgent.exe') (Join-Path $itD 'IT_Desk_NotificationAgent.exe')
        Safe-Copy (Join-Path $share 'app_icon.ico') (Join-Path $itD 'app_icon.ico')
        Safe-Copy (Join-Path $share 'server_config.json') (Join-Path $itD 'server_config.json')
        $itDstDist = Join-Path $itD 'desktop\dist'
        if (Test-Path $distItSrc) {
            robocopy $distItSrc $itDstDist /MIR /NP /NFL /NDL /R:1 /W:1 | Out-Null
        }
    }
}

# 5. Refresh Shortcuts on Desktop (Targeting C:\ITSupport\Launcher)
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

$primaryHdDir = $stdLauncher
$targetExe = if (Test-Path (Join-Path $stdLauncher 'Department_Reporter.exe')) { Join-Path $stdLauncher 'Department_Reporter.exe' } else { Join-Path $env:LOCALAPPDATA 'Enterprise IT\IT Help Desk\Department_Reporter.exe' }
$targetIcon = if (Test-Path (Join-Path $stdLauncher 'app_icon.ico')) { Join-Path $stdLauncher 'app_icon.ico' } else { Join-Path $env:LOCALAPPDATA 'Enterprise IT\IT Help Desk\app_icon.ico' }

$legacyShortcuts = @('Report IT Problem.lnk', 'Department Problem Reporter.lnk', 'Report Problem.lnk', 'Department_Reporter.lnk')
foreach ($desk in $desktopCandidates) {
    foreach ($old in $legacyShortcuts) {
        $oldP = Join-Path $desk $old
        if (Test-Path $oldP) { try { Remove-Item $oldP -Force -ErrorAction SilentlyContinue } catch {} }
    }
    try {
        $sc = $wsh.CreateShortcut((Join-Path $desk 'IT Help Desk.lnk'))
        $sc.TargetPath = $targetExe
        $sc.WorkingDirectory = $primaryHdDir
        $sc.IconLocation = $targetIcon + ',0'
        $sc.Description = 'Enterprise IT IT Help Desk'
        $sc.Save()
    } catch {}

    # If IT Staff app is present, also refresh Followup shortcut
    if ($hasFollowup) {
        $legacyItShortcuts = @('IT Desk.lnk', 'IT Desk.lnk', 'IT_Desk.lnk')
        foreach ($old in $legacyItShortcuts) {
            $oldP = Join-Path $desk $old
            if (Test-Path $oldP) { try { Remove-Item $oldP -Force -ErrorAction SilentlyContinue } catch {} }
        }
        try {
            $itTargetExe = if (Test-Path (Join-Path $stdLauncher 'IT_Desk.exe')) { Join-Path $stdLauncher 'IT_Desk.exe' } else { Join-Path $followupPrimary 'IT_Desk.exe' }
            $scF = $wsh.CreateShortcut((Join-Path $desk 'Followup.lnk'))
            $scF.TargetPath = $itTargetExe
            $scF.WorkingDirectory = $stdLauncher
            $scF.IconLocation = $targetIcon + ',0'
            $scF.Description = 'Enterprise IT Followup (IT Desk)'
            $scF.Save()
        } catch {}
    }
}

# 6. Start Menu Registration
Write-Host "  -> [4/4] Updating Start Menu & Shell Cache..." -ForegroundColor Cyan
$menuDir = Join-Path ([Environment]::GetFolderPath('Programs')) 'Enterprise IT'
if (!(Test-Path $menuDir)) {
    try { New-Item -ItemType Directory -Path $menuDir -Force -ErrorAction SilentlyContinue | Out-Null } catch {}
}
if (Test-Path $menuDir) {
    foreach ($old in $legacyShortcuts) {
        $oldMenu = Join-Path $menuDir $old
        if (Test-Path $oldMenu) { try { Remove-Item $oldMenu -Force -ErrorAction SilentlyContinue } catch {} }
    }
    try {
        $scM = $wsh.CreateShortcut((Join-Path $menuDir 'IT Help Desk.lnk'))
        $scM.TargetPath = $targetExe
        $scM.WorkingDirectory = $primaryHdDir
        $scM.IconLocation = $targetIcon + ',0'
        $scM.Description = 'Enterprise IT IT Help Desk'
        $scM.Save()
    } catch {}

    if ($hasFollowup) {
        try {
            $scMF = $wsh.CreateShortcut((Join-Path $menuDir 'Followup.lnk'))
            $scMF.TargetPath = Join-Path $followupPrimary 'IT_Desk.exe'
            $scMF.WorkingDirectory = $followupPrimary
            $scMF.IconLocation = (Join-Path $followupPrimary 'app_icon.ico') + ',0'
            $scMF.Description = 'Enterprise IT Followup (IT Desk)'
            $scMF.Save()
        } catch {}
    }
}

# Refresh Windows Explorer Icon Cache
try {
    Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public class ShellRefresh { [DllImport("shell32.dll")] public static extern void SHChangeNotify(int wEventId, int uFlags, IntPtr dwItem1, IntPtr dwItem2); }'
    [ShellRefresh]::SHChangeNotify(0x08000000, 0x1000, [IntPtr]::Zero, [IntPtr]::Zero)
} catch {}

Write-Host ""
Write-Host "===============================================================================" -ForegroundColor Green
Write-Host "            SHORTCUTS AND ICONS UPDATED SUCCESSFULLY!" -ForegroundColor Green
Write-Host "===============================================================================" -ForegroundColor Green
Write-Host ' Your Desktop now features the official "IT Help Desk" golden company icon!'
if ($hasFollowup) {
    Write-Host ' IT Team "Followup" application was also updated with the golden icon!'
}
Write-Host "===============================================================================" -ForegroundColor Green
Write-Host ""
exit 0

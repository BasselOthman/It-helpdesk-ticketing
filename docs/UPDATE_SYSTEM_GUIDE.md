# Automated Update System Operator & Architecture Guide

## 1. Overview & System Purpose

The Enterprise IT Automated Update System provides **zero-intervention, atomic, cryptographically verified updates** across the client application ecosystem. Developers publish new releases from a development machine using a single controlled command, and all workstations automatically receive and activate updates the next time the application is closed and reopened—**with zero manual installation, extraction, or IT contact required by employees.**

```
Developer Workstation                          Central Network Share (127.0.0.1)                          Client Workstations
┌──────────────────────┐                       ┌──────────────────────────────────────────────┐            ┌────────────────────────────────────┐
│                      │                       │  \\127.0.0.1\IT_Support_Share\System_Res    │            │ C:\ITSupport\                    │
│ python               │  Atomic Staging       │  ├── release_manifest.json (Committed LAST)  │  HTTP/SMB  │ ├── Launcher\                      │
│ publish_release.py   │──────────────────────>│  ├── it_desk_dist.zip                        │───────────>│ │   ├── IT_Desk.exe                │
│                      │  & Hash Validation    │  ├── department_reporter_dist.zip            │            │ │   ├── Department_Reporter.exe    │
│                      │                       │  ├── IT_Desk.exe                             │            │ │   ├── IT_Desk_NotificationAgent  │
│                      │                       │  ├── Department_Reporter.exe                 │            │ │   └── AppUpdater.exe       │
└──────────────────────┘                       │  ├── IT_Desk_NotificationAgent.exe           │            │ ├── ITDesk\versions\<ver>\         │
                                               │  └── AppUpdater.exe                    │            │ └── DepartmentReporter\versions\   │
                                               └──────────────────────────────────────────────┘            └────────────────────────────────────┘
```

---

## 2. Components Covered

The update system independently manages and updates all 6 client-side components:

| Component | Identifier in Manifest | Distribution Payload | Target Workstation Path | Update Coordinator |
|---|---|---|---|---|
| **IT Desk Frontend** | `it_desk_frontend` | `it_desk_dist.zip` | `C:\ITSupport\ITDesk\versions\<version>\` | `IT_Desk.exe` (Embedded client) |
| **Department Reporter Frontend** | `department_reporter_frontend` | `department_reporter_dist.zip` | `C:\ITSupport\DepartmentReporter\versions\<version>\` | `Department_Reporter.exe` (Embedded client) |
| **IT Desk Launcher** | `it_desk_launcher` | `IT_Desk.exe` | `C:\ITSupport\Launcher\IT_Desk.exe` | `AppUpdater.exe` (Out-of-process) |
| **Department Reporter Launcher** | `department_reporter_launcher` | `Department_Reporter.exe` | `C:\ITSupport\Launcher\Department_Reporter.exe` | `AppUpdater.exe` (Out-of-process) |
| **Notification Agent** | `notification_agent` | `IT_Desk_NotificationAgent.exe` | `C:\ITSupport\Launcher\IT_Desk_NotificationAgent.exe` | `AppUpdater.exe` (Out-of-process) |
| **Companion Updater** | `updater` | `AppUpdater.exe` | `C:\ITSupport\Launcher\AppUpdater.exe` | Directly updated when idle |

> [!NOTE]
> Backend server processes and the PostgreSQL database are strictly server-side components. Workstation client updates **never** touch backend databases or execute automatic migrations.

---

## 3. Central Release Manifest (`release_manifest.json`)

The central distribution server publishes a signed JSON manifest that acts as the single source of truth for all releases:

```json
{
  "schema_version": "1.0",
  "release_id": "REL-20261123-094441",
  "published_at": "2026-11-23T09:44:41.123456Z",
  "min_backend_version": "2.0.0",
  "components": {
    "it_desk_frontend": {
      "version": "2.0.9",
      "timestamp": 1795425778753,
      "archive": "it_desk_dist.zip",
      "archive_size": 1366517,
      "archive_sha256": "5eb12d4a5442d5034a680e4bf302f61555420c59a2f8787ba5ee9a319d7310df"
    },
    "department_reporter_frontend": {
      "version": "1.0.17",
      "timestamp": 1795425782426,
      "archive": "department_reporter_dist.zip",
      "archive_size": 1323386,
      "archive_sha256": "e844f9aed9b02af21d40c3cc958218ecc50e83cc9617491901aa7045e1bb51d9"
    },
    "it_desk_launcher": {
      "version": "2.0.9",
      "file": "IT_Desk.exe",
      "size": 106496,
      "sha256": "893c5d63f0a1e3e4b7..."
    },
    "department_reporter_launcher": {
      "version": "1.0.17",
      "file": "Department_Reporter.exe",
      "size": 99840,
      "sha256": "12f8a4e5c8b2d1f9..."
    },
    "notification_agent": {
      "version": "2.0.9",
      "file": "IT_Desk_NotificationAgent.exe",
      "size": 116736,
      "sha256": "65a45b2f126b3b44de..."
    },
    "updater": {
      "version": "1.0.0",
      "file": "AppUpdater.exe",
      "size": 12288,
      "sha256": "857ef7f9b834930a..."
    }
  }
}
```

---

## 4. Workstation Update Flow

### 4.1. On Application Launch
1. **Network Discovery**: Queries central backend via HTTP (`http://127.0.0.1:8000/System_Resources/release_manifest.json`) with a 3.5s timeout. If HTTP fails, queries UNC SMB share `\\127.0.0.1\IT_Support_Share\System_Resources\release_manifest.json`.
2. **Offline Resilience**: If both HTTP and SMB are unreachable, the launcher silently logs `"Manifest unavailable. System running in resilient offline mode."` and immediately boots the existing local version.
3. **Companion Updater Sync**: Verifies `AppUpdater.exe`. If missing or hash differs, stages and replaces it.
4. **Launcher Self-Update**:
   - Compares SHA-256 of the running `.exe` against the manifest.
   - If a new version exists:
     - Downloads `IT_Desk.exe` to `IT_Desk.exe.staged`.
     - Validates SHA-256 hash.
     - Spawns `AppUpdater.exe --mode update-launcher --target IT_Desk.exe --staged IT_Desk.exe.staged --sha256 <hash> --relaunch --pid <current_pid>`.
     - Current launcher exits immediately (`Environment.Exit(0)`).
     - Updater waits for process exit, backs up target to `.prev`, replaces binary, and relaunches the new launcher.
5. **Notification Agent Update (IT Desk Only)**:
   - Compares SHA-256 of `IT_Desk_NotificationAgent.exe`.
   - If outdated, stages replacement and invokes `AppUpdater.exe --mode update-agent`.
   - Updater closes or terminates running agent instances cleanly, swaps binary with `.prev` backup, and restarts a single instance.
6. **Frontend Update**:
   - Reads `C:\ITSupport\<App>\current_version.txt`.
   - If manifest version != current version:
     - Downloads component archive (`it_desk_dist.zip` or `department_reporter_dist.zip`) to local `staging\`.
     - Computes SHA-256 and compares with manifest. **If mismatch, staged file is deleted and update is aborted.**
     - Extracts to temporary directory `staging\extract_<guid>\`.
     - Validates `index.html` presence and size.
     - Moves directory to `versions\<manifestVer>\`.
     - Writes `previous_version.txt` and updates `current_version.txt`.
     - Prunes versions older than the latest 3.
7. **Health Check & Startup Rollback**:
   - Starts embedded static server.
   - Probes `http://127.0.0.1:{port}/index.html`.
   - If probe fails, reads `previous_version.txt`, reverts `current_version.txt`, and restarts static server using the previous working version.
8. **UI Presentation**:
   - Launches application window via Microsoft Edge or Google Chrome in dedicated `--app` mode with obsidian & corporate gold branding.

---

## 5. Publishing Releases (Developer PC)

### 5.1. Normal Publishing Workflow (Builds Frontends + Compiles Binaries + Publishes)

```bash
# Publish directly to production network share
python scripts/publish_release.py --production
```

### 5.2. Fast Binary-Only or Config-Only Publishing (Skip Frontend Re-Build)

```bash
# Re-compiles C# executables and commits new manifest without re-running npm build
python scripts/publish_release.py --production --skip-build
```

### 5.3. Publishing to a Custom or Staging Directory

```bash
python scripts/publish_release.py --target-dir "D:\Custom_Share\System_Resources"
```

---

## 6. Verification & Automated Testing

A comprehensive integration test suite is located at `test_update_system.py`. It runs 9 automated end-to-end scenarios in an isolated sandbox without affecting real workstations or the production share:

```bash
python test_update_system.py
```

### Test Scenarios Covered:
1. `test_01_fresh_workstation_initialization`: Zero-state provisioning.
2. `test_02_normal_startup_up_to_date`: Zero-write idempotent startup when up to date.
3. `test_03_frontend_update_and_staging`: Staging, SHA-256 validation, activation, and `previous_version.txt` tracking.
4. `test_04_launcher_self_update`: Out-of-process binary replacement, `.prev` backup, and relaunch.
5. `test_05_notification_agent_update`: Running process cleanup and replacement.
6. `test_06_corrupted_manifest_handling`: Malformed JSON handling without client crashes.
7. `test_07_sha256_hash_mismatch_rejection`: Immediate abort and cleanup on corrupted payload.
8. `test_08_offline_network_failure_fallback`: Uninterrupted local startup when server/share is unreachable.
9. `test_09_startup_health_check_and_rollback`: Automatic recovery from corrupted frontend version.

---

## 7. Troubleshooting & Recovery

| Issue | Cause | Automatic Recovery / Resolution |
|---|---|---|
| Workstation shows older version after update | Workstation has not closed and reopened yet | Version automatically activates the next time the app is launched. Background sync prepares `versions\<ver>` in advance. |
| Download failed due to network glitch | Network interrupted during download | Archive in `staging\` is verified by SHA-256; if incomplete, it is deleted and the client continues running the existing version. |
| New frontend has syntax error or blank screen | Health check probe failed on `index.html` | Launcher automatically rolls back `current_version.txt` to `previous_version.txt` and restarts the UI server. |
| Running launcher `.exe` locked | Windows file lock on running executable | Handled by `AppUpdater.exe`. The launcher exits so its PID releases the lock, updater backs up to `.prev`, replaces binary, and relaunches. |
| Network share unreachable | Workstation offsite or VPN disconnected | Launcher boots seamlessly in offline mode from local `C:\ITSupport\<App>\versions\<current_version>`. |

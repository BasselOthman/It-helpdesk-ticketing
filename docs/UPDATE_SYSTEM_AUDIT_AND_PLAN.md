# Enterprise IT Ecosystem — Update System Audit & Architecture Plan

## Phase 1: Audit of Existing Update System

### 1. Current State Assessment
| Component | Existing Mechanism | Shortcoming / Limitation | Risk Level |
| :--- | :--- | :--- | :--- |
| **IT Desk Frontend** | Downloads `package.zip` or copies SMB `dist`. Compares `version.json` string. | No SHA-256 hash or manifest verification. Full zip download even for single-line changes. | **Medium** |
| **Department Reporter Frontend** | Same as IT Desk. | No integrity validation, no atomic staging. | **Medium** |
| **IT Desk Launcher (`Launcher.cs`)** | In-place rename to `.old_*.tmp` while running (`SafeUpdateBinary`). | Running process continues running old code; no restart coordinator; potential file loss if rename succeeds but copy fails. | **High** |
| **Department Reporter Launcher** | Same as IT Desk. | Same as IT Desk launcher. | **High** |
| **Notification Agent** | Launcher copies binary over `.old_*.tmp`. | Agent runs independently in the background; never notified to restart; continues running old code until PC reboots. | **High** |
| **Release Tracking** | Single timestamp in `version.json`. | No cryptographic hashes, no file manifest, no component-level independence. | **High** |
| **Publishing Workflow** | Batch script `deploy_apps_to_share.bat` robocopies directly to production share. | Non-atomic. Workstations polling during copy can read partial files or corrupted zips. | **High** |
| **Rollback & Offline** | Workstation uses local files if offline, but no automatic health-check rollback if update is broken. | Broken release requires manual IT intervention. | **High** |

---

## Phase 2: Target Update Architecture

### 1. Release Manifest Schema (`release_manifest.json`)
The central release manifest provides cryptographic integrity, independent component versions, and atomic publication detection:
- `schema_version`: `"1.0"`
- `release_id`: UUID or timestamped identifier
- `min_backend_version`: Semantic version compatibility gate
- `components`:
  - `it_desk_frontend`: `{ version, semver, package_file, size, sha256 }`
  - `department_reporter_frontend`: `{ version, semver, package_file, size, sha256 }`
  - `it_desk_launcher`: `{ version, file, size, sha256 }`
  - `department_reporter_launcher`: `{ version, file, size, sha256 }`
  - `notification_agent`: `{ version, file, size, sha256 }`
  - `updater`: `{ version, file, size, sha256 }`

### 2. Standalone Safe Updater Bootstrapper (`AppUpdater.exe`)
A lightweight, dependency-free C# executable (~150 lines) compiled alongside launchers:
- **Purpose**: Safely replaces running launcher or notification agent executables on Windows without race conditions or locks.
- **Workflow**:
  1. Launcher downloads & verifies staged replacement (`*.staged`) with SHA-256 hash.
  2. Launcher spawns `AppUpdater.exe --update-launcher --target <path> --staged <path> --relaunch --pid <current_pid>`.
  3. Launcher exits cleanly, releasing all file handles and mutexes.
  4. `AppUpdater.exe` waits for the process to exit (`WaitForExit()`).
  5. Backs up target to `*.prev`.
  6. Replaces target with staged binary.
  7. Relaunches target and verifies successful startup.
  8. If replacement fails, restores `*.prev` and restarts previous launcher.

### 3. Automatic Frontend Updates & Health Checks
- Download to `C:\ITSupport\<App>\staging\<newVer>\`.
- Validate all files against manifest hashes.
- Move to `C:\ITSupport\<App>\versions\<newVer>\`.
- Atomically update `current_version.txt`.
- Retain previous working version `versions\<prevVer>\`.
- On launch, perform health check. If frontend fails to serve, automatically revert `current_version.txt` to `<prevVer>`.

### 4. Notification Agent Update & Single-Instance Restart
- Staged binary validated with SHA-256.
- Graceful shutdown signal sent to running agent (`IT_Desk_NotificationAgent.exe --exit` or named mutex/event).
- Replaces binary with backup.
- Relaunches agent via Windows WMI/Shell.
- Verifies agent PID and mutex within 3 seconds. Rollback if startup fails.

### 5. Single Controlled Publishing Workflow (`publish_release.py`)
- Single command on developer PC:
  `python scripts/publish_release.py [--test | --production]`
- Step 1: Builds frontends (Vite).
- Step 2: Compiles C# binaries (`csc.exe`).
- Step 3: Computes SHA-256 hashes & packages component archives.
- Step 4: Generates `release_manifest.json`.
- Step 5: Stages all assets in `System_Resources_staging/`.
- Step 6: Validates staged assets against manifest.
- Step 7: Atomically promotes staging to active `System_Resources/` and writes `release_manifest.json` as the final step.

### 6. Isolation and Safety Enforcement
- During all development and testing phases, publish exclusively to `d:\Gitdata\test_distribution\` (isolated simulated share).
- Zero writes to production `\\127.0.0.1\IT_Support_Share` until Phase 8 explicit approval.

# IT Desk — Device Migration & New Laptop Setup Guide

This guide details everything you need to seamlessly migrate the **IT Desk** system to your new laptop with zero data loss, zero dependency conflicts, and complete hardware MAC address re-binding.

---

## 📋 What Has Been Configured For Your Migration

1. **Self-Contained Portable Environment**:
   - All backend dependencies are documented in `backend/requirements.txt` and `requirements.txt`.
   - `backend/app/database.py` has been updated to resolve absolute file paths to `backend/it_desk.db`, ensuring no split-database or working-directory issues occur regardless of how or where the app is launched.
   - Automated 5:00 PM daily backups and emergency restore snapshots are safely stored in `backups/`.

2. **Smart Python & Launcher Detection**:
   - `Launcher.cs` and `IT_Desk.exe` dynamically search for virtual environments (`backend\venv`), Python 3.10–3.14+, `py` launcher, and system-wide installations without any hardcoded usernames or machine paths.
   - Recompiled native `IT_Desk.exe` using the Windows .NET Framework C# compiler.

3. **Dynamic Workstation Hardware Binding**:
   - The backend now features `/api/workstation/info` to automatically identify the new laptop's real Hostname, Operating System, IP Address, and Hardware MAC Address.
   - The React desktop UI has been upgraded with fallback support to automatically bind to the new laptop's physical identity even outside Electron mode.

4. **1-Click New Device Setup Assistant**:
   - Created `setup_new_laptop.bat` which automatically checks Python, creates an isolated virtual environment (`backend\venv`), installs required packages, compiles `IT_Desk.exe`, runs an automated 4-point health check, and creates a desktop shortcut.

5. **Version Control & Repository Hygiene**:
   - Created `.gitignore` excluding bulky `node_modules/`, temporary logs, and lock files while preserving the database, backups, and compiled `desktop/dist/` build.
   - Initialized Git repository for clean code tracking and remote synchronization.

---

## 🚀 Moving to Your New Laptop (2 Easy Options)

### Option A: Direct Copy via USB Drive / Network Share / Zip (Recommended)
Because IT Desk is self-contained:
1. Copy the entire `EnterpriseJM` folder onto a USB flash drive or zip it and transfer it to your new laptop.
2. Extract or paste it anywhere on your new laptop (e.g., `C:\IT_Desk` or `D:\EnterpriseJM`).
3. Follow the **3-Minute Setup on New Laptop** below.

### Option B: Via Git Remote (GitHub / GitLab / Azure DevOps)
1. On this laptop, create a repository on your Git server and run:
   ```cmd
   git add .
   git commit -m "chore: configure portable environment and migration assistant"
   git remote add origin <YOUR_REMOTE_GIT_URL>
   git branch -M main
   git push -u origin main
   ```
2. On your new laptop, clone the repository:
   ```cmd
   git clone <YOUR_REMOTE_GIT_URL>
   cd EnterpriseJM
   ```

---

## ⚡ 3-Minute Setup on the New Laptop

### Step 1: Ensure Python is Installed
- If Python 3.10+ is already installed, make sure it is added to your system PATH.
- If not installed, download from [python.org/downloads](https://www.python.org/downloads/). During installation, check the box:
  > **☑ Add python.exe to PATH**

*(Note: Node.js is **NOT** required for running IT Desk — the UI is already pre-compiled in `desktop/dist/`. Node.js is only needed if you plan to edit React source code).*

### Step 2: Run 1-Click Setup
In the project folder, double-click:
```
setup_new_laptop.bat
```
The assistant will automatically:
- Detect Python and create an isolated virtual environment (`backend\venv`)
- Install all backend requirements (`fastapi`, `uvicorn`, `sqlalchemy`, `openpyxl`, `websockets`, `pydantic`)
- Verify or recompile `IT_Desk.exe`
- Run the 4-point health check (`backend\health_check.py`)
- Offer to create a desktop shortcut

### Step 3: Launch IT Desk
Double-click:
```
IT_Desk.exe
```
*(or double-click `start_it_desk.bat`)*

---

## 🔑 Zero-Login MAC Address Binding on New Laptop

On the new laptop, the physical MAC address will be different:
1. Open IT Desk.
2. Click **Settings** in the left sidebar.
3. Under **Zero-Login MAC Address Mapping**, you will see your new laptop's detected MAC address (e.g., `30:C0:01:05:14:52`).
4. Click **"Assign this computer's MAC to [Your Name]"** (e.g. Abdullah, Manar, Admin, or IT Team).
5. From then on, every time you open the app on that laptop, it automatically logs you in as your profile with no passwords required!

---

## 🌐 LAN Server Notes (If Hosting for Other Workstations)

If this new laptop will act as the **central server** for the other 3 IT team members:
1. Keep `start_it_desk.bat` or `backend\run_server.bat` running on this machine (or allow `IT_Desk.exe` to manage the background server on port 8000).
2. Ensure Windows Firewall allows inbound connections on port 8000:
   - In PowerShell (Admin):
     ```powershell
     New-NetFirewallRule -DisplayName "IT Desk Server Port 8000" -Direction Inbound -LocalPort 8000 -Protocol TCP -Action Allow
     ```
3. Other teammates on the LAN can open IT Desk -> Settings -> **Central Server Connection** and enter your new laptop's local IP address (e.g., `192.168.1.10`).

---

## 🗄️ Database & Automated 5:00 PM Backups
- The database is located at `backend/it_desk.db`.
- Automatic daily backups run every day after 5:00 PM into `backups/`:
  - `backups/it_desk_backup_YYYY-MM-DD_HHMMSS.db`
  - `backups/IT_Desk_Tasks_YYYY-MM-DD_HHMMSS.xlsx`
  - `backups/backups_manifest.json`
- In Settings, the **"Restore"** button rolls back to any prior snapshot with 1 click.

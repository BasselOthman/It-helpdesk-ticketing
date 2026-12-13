# Production Deployment Guide

**IT Support & Ticketing Platform (v2.6.0)**

---

## 1. Server Environment Prerequisites

| Component | Minimum Requirement | Recommended Production Specification |
| :--- | :--- | :--- |
| **Operating System** | Windows Server 2019 / Windows 10 Pro 64-bit | Windows Server 2022 Standard |
| **CPU / Processor** | 4 Cores (2.4 GHz+) | 8 Cores (3.0 GHz+) |
| **Memory (RAM)** | 8 GB RAM | 16 GB RAM |
| **Storage** | 50 GB free SSD storage | 100+ GB NVMe SSD (dedicated volume) |
| **Database Engine** | PostgreSQL 18.x 64-bit | PostgreSQL 18.x 64-bit |
| **Runtime Environment** | Python 3.10.x 64-bit | Python 3.10.11 64-bit |
| **.NET Framework** | .NET Framework 4.8 | .NET Framework 4.8 |
| **Local Web Browser** | Microsoft Edge 110+ or Google Chrome 110+ | Microsoft Edge (Evergreen WebView2 runtime) |

---

## 2. PostgreSQL 18 Database Setup

### Step 2.1: Install PostgreSQL 18
Download and install PostgreSQL 18 from the official PostgreSQL repository. Ensure `pg_dump`, `pg_restore`, and `psql` command-line tools are selected during installation.

### Step 2.2: Initialize Database and User Credentials
Open an administrative Command Prompt and run the database initialization script:
```cmd
cd d:\Gitdata\server_setup_package
1_setup_database.bat
```

Alternatively, execute `init_db.sql` directly:
```cmd
psql -U postgres -f d:\Gitdata\server_setup_package\init_db.sql
```

The script initializes:
- Database: `it_support_db`
- User: `it_support_user`
- Password: Defined in `backend/.env` (`DB_PASSWORD`)
- Ownership and permissions granted to `it_support_user`.

### Step 2.3: Configure Listen Addresses and Client Authentication
In `C:\Program Files\PostgreSQL\18\data\postgresql.conf`:
```ini
listen_addresses = '*'
max_connections = 100
shared_buffers = 1GB
```

In `C:\Program Files\PostgreSQL\18\data\pg_hba.conf`, allow LAN client connections:
```ini
# TYPE  DATABASE        USER             ADDRESS                 METHOD
host    it_support_db   it_support_user  192.168.1.0/24          scram-sha-256
host    it_support_db   it_support_user  127.0.0.1/32            scram-sha-256
```
Restart the PostgreSQL service via `net stop postgresql-x64-18 && net start postgresql-x64-18`.

---

## 3. Backend Deployment & 24/7 Autostart Service

### Step 3.1: Python Virtual Environment Setup
From the repository root:
```cmd
cd d:\Gitdata\backend
python -m venv venv
venv\Scripts\python.exe -m pip install --upgrade pip
venv\Scripts\python.exe -m pip install -r requirements.txt
```

### Step 3.2: Configure Environment Variables
Copy and customize the production environment file:
```cmd
copy .env.example .env
```
Ensure database credentials, secret key, and server host configurations are set. *(See [ENVIRONMENT.md](file:///d:/Gitdata/ENVIRONMENT.md) for details)*.

### Step 3.3: Configure 24/7 Autostart and Crash Recovery
Run the autostart configuration tool as Administrator:
```cmd
cd d:\Gitdata\server_setup_package
setup_autostart_service.bat
```
This utility:
1. Generates `backend\start_service.bat` with an automatic restart loop.
2. Configures the PostgreSQL service with auto-recovery policies (`reset= 86400 actions= restart/5000/restart/5000/restart/5000`).
3. Registers a high-priority scheduled task (`IT_Support_Backend`) set to execute at system boot without requiring an active Windows user login.

---

## 4. Windows Firewall & Network Configuration

Open the required inbound firewall ports for the central backend:
```cmd
cd d:\Gitdata\server_setup_package
2_allow_network_and_firewall.bat
```
This script adds the following Windows Advanced Firewall rule:
- **Rule Name**: `IT Desk Backend (Port 8000)`
- **Protocol**: TCP
- **Direction**: Inbound
- **Port**: 8000
- **Action**: Allow

---

## 5. Network Shared Folder Deployment

To allow 1-click deployment across all employee workstations without manual USB transfers:

1. On the application server, share the repository folder as a Windows Network Share:
   - **Share Name**: `\\SERVER\ITSupport`
   - **Permissions**:
     - `Domain Users` or `Everyone`: **Read-Only**
     - `IT Department`: **Full Control**
2. Deploy the server discovery file `server_config.json` at the root of the share:
   ```json
   {
     "server_host": "127.0.0.1",
     "server_port": 8000
   }
   ```

---

## 6. Client Workstation Installation

### 6.1 IT Department Workstations
On each IT specialist computer:
1. Navigate to the network share: `\\SERVER\ITSupport`.
2. Double-click `install_it_desk.bat`.
3. The installer compiles `IT_Desk.exe`, creates a desktop shortcut, and registers the **Always-On Notification Agent** in Windows Startup (`HKCU\Run`).

### 6.2 Department Employee Workstations
On employee computers:
1. Navigate to `\\SERVER\ITSupport`.
2. Double-click `install_department_reporter.bat`.
3. The installer places a **Report IT Problem** shortcut on the user's Desktop.
4. Employees can immediately report issues and chat with IT technicians.

---

## 7. Notification Agent Maintenance & Repair

If an IT specialist's notification agent is accidentally closed or disabled in Task Manager:
1. Run `repair_notification_agent.bat` from the desktop or network folder.
2. The repair utility:
   - Kills any hung or unresponsive background instances.
   - Verifies the agent executable integrity.
   - Re-registers `HKCU\Software\Microsoft\Windows\CurrentVersion\Run`.
   - Spawns a fresh notification agent into the Windows System Tray.

---

## 8. Application Updates & Zero-Downtime Patching

To update the frontend or backend without reinstalling client workstations:

1. **Frontend Updates (UI, translations, styling)**:
   - Build updated assets: `npm --prefix desktop run build` and `npm --prefix department-reporter run build`.
   - Distribute the updated `dist/` folders to `\\SERVER\ITSupport\desktop\dist\` and `\\SERVER\ITSupport\department-reporter\dist\`.
   - When users open their applications, the embedded static server immediately serves the updated build.
2. **Backend Updates (endpoints, models)**:
   - Apply any database migrations: `venv\Scripts\alembic upgrade head`.
   - Restart the backend service via Task Manager or `taskkill /f /im python.exe`.
   - The autostart service restarts the backend in under 3 seconds.

---

## 9. Troubleshooting & Diagnostics

### Symptom: Client Cannot Connect to Server (`Offline / Disconnected`)
1. Verify backend process is listening: `netstat -ano | findstr :8000`.
2. Test network connectivity from client: `Test-NetConnection -ComputerName 127.0.0.1 -Port 8000`.
3. If blocked, re-run `server_setup_package\2_allow_network_and_firewall.bat` as Administrator.

### Symptom: Notification Agent Shows Red Icon (Disconnected)
1. Right-click the tray icon and check **Connection Status**.
2. Verify WebSocket endpoint responds: Browse to `http://<SERVER_IP>:8000/api/health`.
3. Ensure no local proxy or antivirus software intercepts localhost WebSocket traffic.

---

## 10. Disaster Recovery & Emergency Restore

### Restoring from an Automated Encrypted Backup
1. Backups are stored in `d:\Gitdata\backups\` (e.g., `it_desk_pg_backup_YYYY-MM-DD_HHMMSS.sql.enc`).
2. Log in as Administrator to `IT_Desk.exe` -> **Settings** -> **Daily Backups & Restore**.
3. Locate the desired snapshot and click **Restore**.
4. The system automatically creates a pre-restore safety snapshot before decrypting and applying the backup.

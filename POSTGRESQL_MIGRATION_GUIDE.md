# Centralized PostgreSQL Database & Production Migration Guide
## IT Desk & Department Reporter Unified Architecture

---

## 1. Overview & Architecture

Both **IT Desk** and **Department Reporter** now share a single, centralized **PostgreSQL** relational database (`it_support_db`) through the unified FastAPI backend. Neither desktop client communicates directly with PostgreSQL; all transactions, authentication, notifications, and ticket workflows flow through the backend API.

```
┌─────────────────────────────────┐       ┌─────────────────────────────────┐
│     Department Reporter App     │       │       IT Desk Desktop App       │
│    (Department Staff Clients)   │       │     (IT Specialist Stations)    │
└────────────────┬────────────────┘       └────────────────┬────────────────┘
                 │ HTTP (REST)                             │ HTTP & WebSockets
                 │                                         │
                 ▼                                         ▼
┌───────────────────────────────────────────────────────────────────────────┐
│                       FastAPI Backend Central Server                      │
│                  (Port 8000 / LAN 0.0.0.0 / Connection Pool)               │
└─────────────────────────────────────┬─────────────────────────────────────┘
                                      │ SQLAlchemy 2.0 (Pooled Connections)
                                      │ pool_size=10, max_overflow=20, pre_ping=True
                                      ▼
┌───────────────────────────────────────────────────────────────────────────┐
│                     Centralized PostgreSQL Database                       │
│                        Database: `it_support_db`                          │
│                      Application User: `it_support_user`                  │
└───────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Configuration & Environment Variables

All database connection parameters are fully decoupled from application code and configured via environment variables.

### Configuration File: `backend/.env`
```ini
# Database Connection Parameters
DB_HOST=localhost
DB_PORT=5432
DB_NAME=it_support_db
DB_USER=it_support_user
DB_PASSWORD=<YOUR_SECURE_DB_PASSWORD>
DATABASE_URL=postgresql://it_support_user:<YOUR_SECURE_DB_PASSWORD>@localhost:5432/it_support_db

# Connection Pooling Configuration
DB_POOL_SIZE=10
DB_MAX_OVERFLOW=20
DB_POOL_RECYCLE=1800
DB_POOL_TIMEOUT=30

# Server & Localization
TIMEZONE=Africa/Cairo
SERVER_HOST=0.0.0.0
SERVER_PORT=8000

# Automated Backups & Disaster Recovery
BACKUP_DIR=d:/Gitdata/backups
# Optional Secondary / Offsite storage (e.g. NAS or USB drive):
# BACKUP_SECONDARY_DIR=E:/IT_Desk_Offsite_Backups
BACKUP_RETENTION_DAYS=30
BACKUP_SCHEDULE_HOURS=6
```

An example template without passwords is provided at `backend/.env.example` and `.env.example`.

---

## 3. Database Schema & Normalization

The database schema is fully normalized with relational foreign keys and performance indexes:

1. **`departments`**: Official 17 company operating departments with unique department codes (e.g., `FIN`, `ENG`, `HR`, `ADM`, `SAL`, `IT`).
2. **`department_staff`**: Company employees organized by department, supporting the 2-dropdown dynamic login system. Linked via `department_id`.
3. **`employees`**: IT technicians and administrators with PBKDF2 hashed credentials, MAC address hardware authorization, and role management.
4. **`device_assets`**: Permanent hardware registry (`LAP-001`, `DES-001`, `PRN-002`, `MON-001`, `NET-001`, `OTH-001`). Device records are permanent—multiple tickets on the same equipment reference the same record.
5. **`tasks` (Tickets)**: Complete ticket records with unique integer task numbers, intelligent human-readable references, foreign keys to departments, reporters, devices, and technicians.
6. **`work_sessions`**: Precise time tracking for IT specialists. Records every start, pause, resume, and completion with server-controlled timestamps.
7. **`activity_logs`**: Immutable append-only audit trail recording every state change, assignment, priority adjustment, and work session.
8. **`notification_events`**: Durable transactional outbox ensuring alerts are never lost even when IT workstations are offline.
9. **`workstation_acknowledgments`**: Independent acknowledgment tracking per IT computer.
10. **`workstations`**: Registry of active IT department computers.
11. **`authorized_devices`**: Hardware MAC and Hostname whitelist restricting access to authorized IT PCs.
12. **`user_sessions`**: Cryptographically secure token sessions for authenticated staff.

---

## 4. Intelligent Ticket Reference Format

Every ticket is automatically assigned an intelligent, collision-free human-readable code:
$$\text{IT}-\text{<DEPT>}-\text{YYYYMMDD}-\text{HHMM}-\text{<SEQ3>}$$

**Example:** `IT-ACC-20261111-0842-001` or `IT-FIN-20261111-0935-001`

- Generated entirely on the backend.
- Concurrency-safe: uses atomic PostgreSQL sequences and transactional serialization to guarantee zero collisions even during simultaneous submissions.
- Separate from internal UUID primary keys.

---

## 5. Automated Backups & Disaster Recovery

### Backup Capabilities
1. **Automated Daily Backup at 17:00 (5:00 PM)**: Automatically creates a full PostgreSQL binary dump (`.sql` / Custom format) and formatted 10-column Excel snapshot (`.xlsx`).
2. **6-Hour Periodic Backups**: Background task takes automated snapshots every 6 hours.
3. **Dual-Destination Replication**: If `BACKUP_SECONDARY_DIR` is set (e.g. secondary disk, NAS share), backups are copied immediately to offsite storage.
4. **Automated Pruning**: Backups older than `BACKUP_RETENTION_DAYS` (default 30) are automatically cleaned up.
5. **Pre-Restore Safety Copy**: Prior to restoring any backup, the system takes an instantaneous safety snapshot of the active state.

### How to Run Backups
- **Via IT Desk UI**: Go to **Settings** → **Backups** → Click **"Create Backup Now"**.
- **Via API**: `POST /api/backups/create`
- **Via Python**:
  ```powershell
  backend\venv\Scripts\python.exe -c "import sys; sys.path.insert(0, 'backend'); from app.backup_service import perform_database_backup; print(perform_database_backup())"
  ```

### How to Restore Backups
- **Interactive CLI tool**:
  ```powershell
  backend\venv\Scripts\python.exe backend\restore_postgres_backup.py
  ```
- **Via IT Desk UI**: Go to **Settings** → **Backups** → Click **"Restore"** on any listed backup.

---

## 6. Future Migration to Dedicated 24/7 Company Server

When ready to migrate from this development PC to the dedicated company server:

### Step 1: Export Database on Development PC
Run a manual backup to export the latest PostgreSQL state:
```powershell
backend\venv\Scripts\python.exe -c "import sys; sys.path.insert(0, 'backend'); from app.backup_service import perform_database_backup; res = perform_database_backup(note='Pre-Migration Snapshot'); print(res)"
```
Locate the generated `.sql` file in `d:\Gitdata\backups\`.

### Step 2: Set Up Dedicated Server
1. Install PostgreSQL 16+ or 18 on the dedicated server.
2. Open PowerShell or psql on the server:
   ```sql
   CREATE USER it_support_user WITH PASSWORD 'YourServerStrongPassword!' CREATEDB;
   CREATE DATABASE it_support_db OWNER it_support_user ENCODING 'UTF8';
   GRANT ALL PRIVILEGES ON DATABASE it_support_db TO it_support_user;
   ```
3. Grant public schema ownership:
   ```sql
   \c it_support_db
   GRANT ALL ON SCHEMA public TO it_support_user;
   ALTER SCHEMA public OWNER TO it_support_user;
   ```

### Step 3: Restore Database Dump on Dedicated Server
Copy the `.sql` backup file to the server and execute:
```cmd
"C:\Program Files\PostgreSQL\18\bin\pg_restore.exe" -h localhost -p 5432 -U it_support_user -d it_support_db --clean --if-exists "C:\Path\To\it_desk_pg_backup_XXXX.sql"
```
*(Enter the application password when prompted, or set `set PGPASSWORD=YourServerStrongPassword!`)*

### Step 4: Configure Server Backend `.env`
Copy `backend/.env.example` to `backend/.env` on the dedicated server:
```ini
DB_HOST=localhost
DB_PORT=5432
DB_NAME=it_support_db
DB_USER=it_support_user
DB_PASSWORD=YourServerStrongPassword!
DATABASE_URL=postgresql://it_support_user:YourServerStrongPassword!@localhost:5432/it_support_db
SERVER_HOST=0.0.0.0
SERVER_PORT=8000
```

### Step 5: Configure 24/7 Auto-Start (Windows Service)
To ensure the backend runs 24/7 and restarts automatically if the server reboots:
1. Using NSSM (Non-Sucking Service Manager) or Windows Task Scheduler:
   ```cmd
   nssm install ITDeskBackend "C:\Gitdata\backend\venv\Scripts\python.exe" "-m uvicorn app.main:app --host 0.0.0.0 --port 8000"
   nssm set ITDeskBackend AppDirectory "C:\Gitdata\backend"
   nssm start ITDeskBackend
   ```
2. Verify firewall allows inbound TCP on port 8000:
   ```powershell
   New-NetFirewallRule -DisplayName "IT Desk Backend Port 8000" -Direction Inbound -LocalPort 8000 -Protocol TCP -Action Allow
   ```

### Step 6: Connect Client Applications
Point client computers to the dedicated server's LAN IP address or DNS name:
- In `desktop/src/context/AppContext.tsx` or config: set `SERVER_IP=192.168.1.XX` (or server hostname).
- In `ITDeskNotificationAgent.cs`: config `ServerHost = "192.168.1.XX"`.
- In `department-reporter`: set API URL to `http://192.168.1.XX:8000`.

---

## 7. Verification & Health Check

Verify complete operational readiness anytime by running:
```powershell
backend\venv\Scripts\python.exe backend\test_postgresql_integration.py
```
Or check the live endpoint:
```
GET http://localhost:8000/api/health
```
Response:
```json
{
  "status": "healthy",
  "database": {
    "status": "connected",
    "dialect": "postgresql",
    "host": "localhost",
    "database": "it_support_db",
    "pool_size": 10
  }
}
```

# IT Support & Ticketing Platform (v2.6.0)

A commercial-grade, multi-application technical support and enterprise ticketing desktop platform designed for high-reliability internal company operations.

The platform consists of **two desktop applications**, an **always-on notification agent**, and a **modular FastAPI backend** backed by PostgreSQL 18:

1. **Application 1: IT Desk (`IT_Desk.exe`)**  
   Used exclusively by IT department staff to manage tickets, assign technicians, run live work session timers, communicate via real-time ticket chat, manage backups, and export/import 10-column Excel records.
2. **Application 2: Department Problem Reporter (`Department_Reporter.exe`)**  
   Installed across all company departments (Engineering, Finance, HR, Sales, Production, Warehouse, etc.) enabling employees to report technical issues in under 1 minute with bilingual Arabic/English interfaces.
3. **Background Service: Always-On IT Notification Agent (`IT_Desk_NotificationAgent.exe`)**  
   A standalone Windows background tray agent running in each IT specialist's Windows session. Maintains persistent WebSocket connectivity, starts automatically at login, retrieves missed alerts on reconnect, plays sound chimes, and presents a topmost visual alert window with per-workstation independent acknowledgment tracking.
4. **Central Backend & Database (`backend/`)**  
   Modular FastAPI REST & WebSocket service powered by SQLAlchemy ORM and PostgreSQL 18 (with automatic SQLite fallback). Features Argon2id password hashing, JWT sessions, Windows DPAPI hardware encryption, transactional outbox email delivery, and automated 5:00 PM encrypted backups.

---

## 🏛️ System Architecture

```
   [ Department Reporter EXE ]
   (Installed across company)
               |
               | HTTP REST API + WebSockets (/ws)
               v
   +-------------------------------------------------------------+
   |             Central FastAPI Backend & Database              |
   |           (PostgreSQL 18 Engine + Modular Routers)          |
   |                                                             |
   |  - Authentication: Argon2id + JWT + DPAPI Session Cache     |
   |  - Tickets: Collision-Proof References (IT-DEPT-YYYYMMDD-*) |
   |  - Real-Time Hub: Authenticated WebSocket Broadcasting      |
   |  - Durable Notifications: Per-Workstation Acknowledgment    |
   |  - Transactional Outbox: Dedicated Management Resolution    |
   |    Emails (exclusively to manager@example.com)     |
   |  - Automated Safety: Daily 5:00 PM AES-256 Encrypted Backups|
   +-------------------------------------------------------------+
               |                               |
       WebSocket Live Sync                     | WebSocket Live Broadcast
               |                               v
   [ IT Desk Desktop EXE ]        [ Always-On IT Notification Agent ]
   - Task Details & Timers        - Runs in user session & system tray
   - 10-Column Excel 1:1 Hub      - Always active (even if IT Desk is CLOSED)
   - Real-Time Chat & Attachments - Native Windows Alerts + Audio Chimes
   - Hardware Authorization Map   - Persistent Topmost Alert Dialog
   - Settings & Backup Manager    - Workstation-Specific Acknowledgment
                                  - Startup & Reconnect Catch-Up Engine
```

---

## 🚀 Applications & Components

### 1. `IT_Desk.exe` (IT Department Operations Portal)
- **Target Users**: IT department specialists and administrators.
- **Key Capabilities**:
  - **Live Task Board**: Immediate visibility into pending, active, on-hold, and completed tasks.
  - **Work Session Timers**: 1-click Start, Pause, Resume, and Complete actions tracking precise elapsed and working duration down to the second.
  - **Intelligent References**: Unique format `IT-<DEPT>-YYYYMMDD-HHMM-<DEVICE_ID>` with automatic collision avoidance (`-2`, `-3`).
  - **Real-Time Ticket Chat**: Full communication between IT and reporting employees with read receipts and attachment downloads.
  - **Enterprise 10-Column Excel Sync**: 1-click import and export matching company standard columns.
  - **Settings & Administration**: Modular management tabs for server connection, user accounts (RBAC), SMTP configuration, hardware authorization, and database recovery.

### 2. `Department_Reporter.exe` (Company-Wide Reporting Client)
- **Target Users**: Employees across all 17 official company departments.
- **Key Capabilities**:
  - **Bilingual Interface**: Full Arabic (`dir="rtl"`) and English language support with instant toggle.
  - **Fast Submission**: 1-minute ticket creation with smart department and device type selectors.
  - **My Tickets Dashboard**: Real-time status tracking and interactive chat with IT technicians.
  - **Idempotency Protection**: Client-side idempotency keys prevent accidental duplicate ticket creation.
  - **Zero External Dependencies**: Self-contained Windows executable requiring no Python or Node.js on employee PCs.

### 3. `IT_Desk_NotificationAgent.exe` (Always-On Windows Notification Agent)
- **Target Users**: Installed on all IT specialist workstations.
- **Key Capabilities**:
  - **Independent Lifecycle**: Operates continuously in the Windows System Tray, surviving IT Desk application restarts.
  - **Multi-Tier Alerts**: Audible sound chime, Windows toast, and topmost styled alert dialog.
  - **Per-Workstation Durable Acknowledgment**: Acknowledging an alert on Workstation 1 marks it acknowledged for Workstation 1 while remaining active on Workstations 2, 3, and 4.
  - **Offline Catch-Up**: Automatically polls `GET /api/notifications/pending?workstation_id=...` on reconnect to fetch alerts missed while offline.

---

## 📦 Quick Start & Installation

### IT Workstation Setup
Run the automated installer from the repository root:
```cmd
install_it_desk.bat
```
This script:
1. Compiles `IT_Desk.exe` and `IT_Desk_NotificationAgent.exe` using .NET Framework 4.8 `csc.exe`.
2. Registers the notification agent in Windows Startup (`HKCU\Run` and Task Scheduler).
3. Creates a desktop shortcut for **IT Desk**.
4. Launches the Notification Agent into the System Tray immediately.

To repair or restart the notification agent at any time:
```cmd
repair_notification_agent.bat
```

### Department Workstation Setup
Run the department installer on employee PCs:
```cmd
install_department_reporter.bat
```
This script:
1. Compiles `Department_Reporter.exe`.
2. Discovers or prompts for the central IT server IP address.
3. Creates a **Report IT Problem** shortcut on the desktop.

---

## 🛠️ Testing & Quality Verification

Run the comprehensive test suites from the project root:

```powershell
# 1. PostgreSQL Database & Workflow Integration Suite (17 Comprehensive Tests)
.\backend\venv\Scripts\python.exe backend/test_postgresql_integration.py

# 2. Production Security Hardening & RBAC Tests
.\backend\venv\Scripts\python.exe -m pytest backend/test_production_security_hardening.py

# 3. Real-Time Chat & Transactional Outbox Email Tests
.\backend\venv\Scripts\python.exe -m pytest backend/test_chat_and_email_system.py

# 4. Complete End-to-End System Verification
.\backend\venv\Scripts\python.exe -m pytest backend/test_complete_system_verification.py
```

---

## 📁 Project Structure

```
d:\Gitdata\
├── IT_Desk.exe                       # Compiled IT Desk Windows Executable
├── Department_Reporter.exe           # Compiled Department Reporter Executable
├── IT_Desk_NotificationAgent.exe     # Compiled Always-On Notification Agent
├── Launcher.cs                       # C# launcher & IPC server for IT Desk
├── DepartmentReporterLauncher.cs     # C# launcher for Department Reporter
├── ITDeskNotificationAgent.cs        # C# Notification Agent & topmost alert window
├── install_it_desk.bat               # IT workstation 1-click installer
├── install_department_reporter.bat   # Department employee 1-click installer
├── repair_notification_agent.bat     # Notification agent repair utility
├── start_it_desk.bat                 # Multi-option developer batch launcher
├── backend/                          # FastAPI REST & WebSocket Backend
│   ├── app/
│   │   ├── core/                     # Constants, Security, Lifecycle, WebSocket Manager
│   │   ├── routers/                  # Modular API routers (tasks, reports, chat, auth, etc.)
│   │   ├── database.py               # PostgreSQL & SQLite SQLAlchemy configuration
│   │   ├── models.py                 # ORM Database Models
│   │   ├── schemas.py                # Pydantic v2 Validation Schemas
│   │   ├── ticket_service.py         # Collision-proof ticket reference generator
│   │   ├── email_service.py          # Outbox worker & email dispatch engine
│   │   ├── backup_service.py         # AES-256 encrypted database backup engine
│   │   └── main.py                   # FastAPI Application Coordinator
│   ├── run_server.py                 # Backend server runner (Uvicorn)
│   └── run_server.bat                # Backend startup batch script
├── desktop/                          # Application 1: IT Desk React SPA
│   ├── src/
│   │   ├── components/               # Header, Sidebar, TicketChat, Modals
│   │   ├── context/                  # AppContext & LanguageContext
│   │   ├── pages/                    # Views: Home, AllTasks, TaskDetails, Messages
│   │   │   └── settings/             # Modular settings tabs (Server, Users, Email, etc.)
│   │   └── services/                 # apiClient.ts, authService.ts
│   └── dist/                         # Compiled production frontend bundle
├── department-reporter/              # Application 2: Department Reporter React SPA
│   ├── src/
│   │   ├── components/               # Welcome, ReportProblemScreen, MyTicketsScreen
│   │   ├── context/                  # LanguageContext (bilingual Arabic/English RTL)
│   │   └── services/                 # apiClient.ts
│   └── dist/                         # Compiled production frontend bundle
├── server_setup_package/             # Server installation & 24/7 service scripts
└── backups/                          # Encrypted database backups and Excel manifests
```

---

## 📚 Technical Documentation Index

For in-depth technical documentation, refer to:
- [ARCHITECTURE.md](file:///d:/Gitdata/ARCHITECTURE.md) — Comprehensive system architecture, IPC, and communication flows.
- [DATABASE.md](file:///d:/Gitdata/DATABASE.md) — PostgreSQL database schema, tables, relationships, and backup procedures.
- [DEPLOYMENT.md](file:///d:/Gitdata/DEPLOYMENT.md) — Production Windows Server deployment, firewall, and service setup.
- [CONTRIBUTING.md](file:///d:/Gitdata/CONTRIBUTING.md) — Development setup, coding guidelines, testing, and Git workflow.
- [ENVIRONMENT.md](file:///d:/Gitdata/ENVIRONMENT.md) — Environment variables reference guide (server and client).

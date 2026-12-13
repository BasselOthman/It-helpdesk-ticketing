<div align="center">

# 🛠️ Enterprise IT Support & Ticketing Platform

**A full-stack, LAN-ready IT Helpdesk & Ticketing System Template**  
*Built for high-reliability internal IT operations with real-time WebSockets, bilingual EN/AR employee reporting, an always-on Windows tray agent, and automated encrypted backups.*

[![FastAPI](https://img.shields.io/badge/Backend-FastAPI-009688?style=for-the-badge&logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![React](https://img.shields.io/badge/Frontend-React_18-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![PostgreSQL](https://img.shields.io/badge/Database-PostgreSQL_18-4169E1?style=for-the-badge&logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![Electron](https://img.shields.io/badge/Desktop-Electron-47848F?style=for-the-badge&logo=electron&logoColor=white)](https://www.electronjs.org/)
[![.NET](https://img.shields.io/badge/Agent-.NET_4.8-512BD4?style=for-the-badge&logo=dotnet&logoColor=white)](https://dotnet.microsoft.com/)
[![License: MIT](https://img.shields.io/badge/License-MIT-F59E0B?style=for-the-badge)](LICENSE)

[Architecture](#-system-architecture) • [Components](#-platform-components) • [Quick Start](#-quick-start) • [Customize Template](#-customize-this-template) • [Documentation](#-documentation)

</div>

---

## ✨ Highlights

- **⚡ Real-Time Everything**: Live ticket updates, technician presence, and bidirectional ticket chat over authenticated WebSockets (`/ws`).
- **🌐 Bilingual Employee Portal**: Full **English & Arabic (`RTL`)** support with 1-minute issue submission and client-side idempotency protection.
- **🔔 Always-On Windows Tray Agent**: Runs independently of the main desktop app, catches up on missed alerts after reconnect, plays audio chimes, and tracks per-workstation acknowledgments.
- **🔒 Enterprise Security**: Argon2id password hashing, JWT sessions, Windows DPAPI session caching, Role-Based Access Control (RBAC), and optional hardware MAC workstation authorization.
- **📊 10-Column Excel Hub**: 1-click import and export tailored for IT operations reporting.
- **💾 Automated Safety**: Daily 5:00 PM & periodic AES-256 encrypted database backups with retention management.
- **📧 Transactional Email Outbox**: Reliable SMTP delivery with retry queue and management resolution summaries.

---

## 🏛️ System Architecture

```mermaid
flowchart LR
    subgraph Clients["Employee & IT Workstations"]
        DR["Department Reporter<br/>(Bilingual EN/AR Web/Desktop)"]
        ITD["IT Desk App<br/>(Electron + React)"]
        NA["Notification Agent<br/>(Windows System Tray)"]
    end

    subgraph Core["Central FastAPI Server"]
        API["FastAPI REST + WebSocket Hub<br/>(JWT + Argon2id + RBAC)"]
        OUT["Transactional Email Outbox<br/>(SMTP Worker)"]
        BKP["Backup Engine<br/>(AES-256 Daily 5 PM)"]
    end

    DB[("PostgreSQL 18<br/>(SQLite Fallback)")]

    DR -->|"HTTP REST + /ws"| API
    ITD <-->|"HTTP REST + /ws"| API
    NA <-->|"Persistent /ws + Catch-Up"| API
    API <--> DB
    API --> OUT
    API --> BKP
```

---

## 🧩 Platform Components

| Component | Target Users | Stack | Key Capabilities |
| :--- | :--- | :--- | :--- |
| **IT Desk** (`desktop/`) | IT Technicians & Admins | React, TypeScript, Electron, Vite | Live task board, work-session timers, ticket chat, 10-column Excel sync, RBAC & device management, backup manager |
| **Department Reporter** (`department-reporter/`) | All Company Employees | React, TypeScript, Vite | Bilingual EN/AR (`RTL`) UI, <1-min ticket creation, department/device selectors, live ticket tracking & chat |
| **Notification Agent** (`ITDeskNotificationAgent.cs`) | IT Workstations | C# (.NET Framework 4.8) | Runs in Windows System Tray, survives app restarts, sound chimes, topmost alert dialog, offline catch-up |
| **Central Backend** (`backend/`) | Central Server | FastAPI, SQLAlchemy, PostgreSQL / SQLite | Collision-proof ticket IDs (`IT-DEPT-YYYYMMDD-HHMM-*`), WebSocket hub, encrypted backups, outbox emailer |

---

## 🚀 Quick Start

### 1. Backend Setup (Python 3.10+)

```powershell
cd backend
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt

# Configure environment
copy .env.example .env
# Edit .env with your DATABASE_URL, SECRET_KEY, and SMTP settings

# Start the API server
python run_server.py
```

> **Note:** Out of the box, the backend runs on `http://127.0.0.1:8000` and automatically falls back to SQLite if PostgreSQL is not configured—great for local testing!

### 2. IT Desk Frontend (`desktop/`)

```powershell
cd desktop
npm install
npm run dev
```

### 3. Department Reporter Frontend (`department-reporter/`)

```powershell
cd department-reporter
npm install
npm run dev
```

### 4. Windows Launchers & Production Deployment

- Use `server_setup_package/` scripts to initialize PostgreSQL, configure Windows Firewall rules, and register a 24/7 auto-start service.
- Use `install_it_desk.bat` and `install_department_reporter.bat` to compile the C# `.cs` launchers/agent with `.NET Framework 4.8` (`csc.exe`) and create desktop shortcuts.

---

## 🎨 Customize This Template

Before deploying to your organization, review these key customization points:

1. **Branding & Themes**: Update `desktop/src/brand/brandSystem.ts` and `department-reporter/src/brand/brandSystem.ts` with your company name, colors, and logos (`public/`).
2. **Departments**: Edit `OFFICIAL_DEPARTMENTS` in `backend/app/core/constants.py` to match your organization's departments.
3. **Default Admin Account**: Change the default bootstrap credentials in `backend/app/core/lifecycle.py` (or immediately after first login).
4. **Server Address**: Copy `server_config.example.json` to `server_config.json` (and in `desktop/public/` & `department-reporter/public/`) with your LAN server IP/hostname.
5. **Email & Backups**: Configure SMTP credentials and backup encryption keys in `backend/.env` (see `backend/.env.example`).

---

## 🧪 Testing

Run the backend test suites from the repository root:

```powershell
# PostgreSQL & workflow integration tests
.\backend\venv\Scripts\python.exe -m pytest backend/test_postgresql_integration.py

# Security hardening & RBAC tests
.\backend\venv\Scripts\python.exe -m pytest backend/test_production_security_hardening.py

# Real-time chat & email outbox tests
.\backend\venv\Scripts\python.exe -m pytest backend/test_chat_and_email_system.py

# End-to-end system verification
.\backend\venv\Scripts\python.exe -m pytest backend/test_complete_system_verification.py
```

---

## 📁 Project Structure

```text
it-support-ticketing-template/
├── backend/                        # FastAPI REST & WebSocket server
│   ├── app/
│   │   ├── core/                   # Constants, security, lifecycle, WebSocket manager
│   │   ├── routers/                # Modular API routers (tasks, reports, chat, auth, etc.)
│   │   ├── database.py             # PostgreSQL & SQLite SQLAlchemy setup
│   │   ├── models.py               # ORM models
│   │   ├── schemas.py              # Pydantic v2 schemas
│   │   ├── ticket_service.py       # Collision-proof ticket reference generator
│   │   ├── email_service.py        # Transactional outbox & SMTP worker
│   │   └── backup_service.py       # AES-256 encrypted backup engine
│   └── run_server.py               # Uvicorn entry point
├── desktop/                        # IT Desk App (Electron + React + TypeScript)
├── department-reporter/            # Employee Problem Reporter (React + TypeScript + EN/AR)
├── server_setup_package/           # PostgreSQL init & Windows Server auto-start scripts
├── scripts/                        # Release publisher & favicon generator
├── docs/                           # Update system guides & architecture notes
├── Launcher.cs                     # C# launcher & IPC host for IT Desk
├── DepartmentReporterLauncher.cs   # C# launcher for Department Reporter
├── ITDeskNotificationAgent.cs      # C# always-on Windows tray notification agent
├── AppUpdater.cs                   # C# atomic self-updater
└── server_config.example.json      # Example client server configuration
```

---

## 📚 Documentation

- [ARCHITECTURE.md](ARCHITECTURE.md) — System architecture, IPC, and real-time communication flows
- [DATABASE.md](DATABASE.md) — PostgreSQL schema, tables, relationships, and backup procedures
- [DEPLOYMENT.md](DEPLOYMENT.md) — Production Windows Server deployment, firewall, and service setup
- [ENVIRONMENT.md](ENVIRONMENT.md) — Server and client environment variables reference
- [MIGRATION_GUIDE.md](MIGRATION_GUIDE.md) — Database and workstation migration guide
- [POSTGRESQL_MIGRATION_GUIDE.md](POSTGRESQL_MIGRATION_GUIDE.md) — SQLite to PostgreSQL migration steps
- [PRODUCTION_SYSTEM_GUIDE.md](PRODUCTION_SYSTEM_GUIDE.md) — Operations and maintenance guide
- [CONTRIBUTING.md](CONTRIBUTING.md) — Development setup, coding guidelines, and Git workflow

---

## 📄 License

Distributed under the **MIT License**. See [LICENSE](LICENSE) for more information.

# System Architecture & Technical Specifications

**IT Support & Ticketing Platform (v2.6.0)**

---

## 1. System Overview

The platform is designed as an enterprise-grade, distributed client-server ecosystem consisting of two native Windows desktop applications, an always-on background tray notification agent, and a high-performance Python FastAPI backend backed by PostgreSQL 18.

```mermaid
flowchart TD
    subgraph Clients["Windows Workstations"]
        DR["Department Problem Reporter<br/>(Department_Reporter.exe)<br/>Employees across 17 Departments"]
        ITD["IT Desk Operations Portal<br/>(IT_Desk.exe)<br/>IT Specialists & Admins"]
        NA["Always-On Notification Agent<br/>(IT_Desk_NotificationAgent.exe)<br/>System Tray on IT Machines"]
    end

    subgraph Server["Central Windows Application Server"]
        subgraph Backend["FastAPI Backend Service (Port 8000)"]
            AuthR["app/routers/auth.py<br/>Argon2id + JWT Auth"]
            TaskR["app/routers/tasks.py<br/>Task Lifecycle & Timers"]
            ChatR["app/routers/chat.py<br/>Real-Time Chat & Attachments"]
            NotifR["app/routers/notifications.py<br/>Durable Notification Queue"]
            RepR["app/routers/reports.py<br/>Department Problem Reports"]
            AdminR["app/routers/admin.py<br/>Backups, Excel, Outbox & Audit"]
            WSMgr["app/core/websocket_manager.py<br/>WebSocket Connection Hub"]
            OutboxW["app/email_service.py<br/>Transactional Outbox Worker"]
            BackupW["app/core/lifecycle.py<br/>5:00 PM Backup Scheduler"]
        end

        subgraph Storage["Data Tier"]
            PG[("PostgreSQL 18 Database<br/>it_support_db (Port 5432)")]
            FS[("File System Storage<br/>backend/uploads/<br/>backups/")]
        end

        subgraph Mail["Enterprise SMTP Relay"]
            SMTP["Office 365 / Exchange SMTP<br/>Single Recipient:<br/>manager@example.com"]
        end
    end

    DR -->|"REST API (HTTP 8000)<br/>Idempotent Ticket Creation"| RepR
    DR <-->|"WebSocket (/ws)<br/>Ticket Chat & Updates"| WSMgr

    ITD -->|"REST API (HTTP 8000)<br/>Authenticated Operations"| Backend
    ITD <-->|"WebSocket (/ws)<br/>Real-Time Sync"| WSMgr

    NA -->|"REST (ACK & Catch-Up)"| NotifR
    NA <-->|"WebSocket (/ws)<br/>Live Alert Broadcast"| WSMgr
    NA -.->|"Deep-Link IPC (HTTP 8888)"| ITD

    Backend -->|"SQLAlchemy ORM (QueuePool)"| PG
    Backend -->|"Attachments & AES Backups"| FS
    OutboxW -->|"SMTP STARTTLS / SSL"| SMTP
```

---

## 2. Desktop Application Architecture

Both desktop clients utilize a hybrid architecture:
1. **Host Executable**: A lightweight C# executable (`Launcher.cs` / `DepartmentReporterLauncher.cs`) compiled targeting .NET Framework 4.8.
2. **Embedded Static Server**: An internal `HttpListener` listening on loopback (`127.0.0.1:8888` for IT Desk, `127.0.0.1:8889` for Department Reporter) serving the Vite React SPA bundle with full SPA routing fallback (`index.html`).
3. **Application Mode Frame**: Launches Microsoft Edge or Google Chrome with `--app="http://127.0.0.1:PORT"` and an isolated user data profile directory, providing a frameless native application experience without browser address bars or navigation controls.
4. **Local Inter-Process Communication (IPC)**:
   - `Launcher.cs` exposes `/api/navigate?ticket={number}` to accept deep links from the notification agent.
   - When the user clicks an alert in the notification agent, the agent sends an HTTP GET request to `http://127.0.0.1:8888/api/navigate?ticket={number}`.
   - The React frontend polls `http://127.0.0.1:8888/api/pending-navigation` on startup and window focus, instantly jumping to the target ticket.

---

## 3. Backend Service Architecture

The backend is built with FastAPI and modularized into decoupled functional layers:

```
backend/app/
├── core/
│   ├── constants.py           # 17 Official departments, priorities, allowed origins
│   ├── websocket_manager.py   # ConnectionManager singleton handling connected sockets
│   ├── security.py            # Argon2id password hashing, JWT creation/verification, RBAC
│   └── lifecycle.py           # Startup seed accounts and 5:00 PM backup background scheduler
├── routers/
│   ├── tasks.py               # Ticket lifecycle: start, pause, resume, complete, reopen
│   ├── reports.py             # Department reporting endpoint with idempotency checks
│   ├── chat.py                # Ticket chat messages, read receipts, attachment uploads
│   ├── auth.py                # Login, token refresh, logout, user account management
│   ├── notifications.py       # Notification feeds, per-workstation acknowledgments
│   ├── organization.py        # Departments, staff directory, device assets
│   ├── admin.py               # Email configuration, Excel/CSV sync, system backups, audit logs
│   └── websocket.py           # Authenticated /ws endpoint handshake and message loop
├── database.py                # SQLAlchemy engine, QueuePool configuration, session lifecycle
├── models.py                  # Declarative SQLAlchemy ORM models
├── schemas.py                 # Pydantic v2 schemas with ConfigDict(from_attributes=True)
├── ticket_service.py          # Intelligent collision-proof ticket code generator
├── email_service.py           # Transactional outbox worker and SMTP sender
├── backup_service.py          # AES-256 encrypted database dumps & Excel snapshots
└── main.py                    # Application coordinator with lifespan async context manager
```

---

## 4. Database Engine & Dual Support

The application seamlessly supports both **PostgreSQL 18** (primary production database) and **SQLite with WAL mode** (offline developer fallback).

- **Production PostgreSQL**:
  - Connection URL: `postgresql+psycopg2://it_support_user:***@localhost:5432/it_support_db`
  - Connection Pool: `QueuePool(pool_size=20, max_overflow=10, pool_pre_ping=True, pool_recycle=3600)`
  - Sequence Isolation: Native PostgreSQL sequence `task_number_seq` guarantees strictly sequential ticket numbers (1001, 1002, ...) across concurrent submissions.
- **SQLite Fallback**:
  - Automatically activated if `USE_SQLITE=true` or if PostgreSQL is unreachable.
  - Enabled with Write-Ahead Logging (`PRAGMA journal_mode=WAL`) and `PRAGMA synchronous=NORMAL` for concurrent reader/writer safety.

---

## 5. WebSocket Communication Hub

The WebSocket endpoint `/ws` provides bidirectional real-time synchronization between the central backend and all connected clients.

### Connection Handshake
1. **Query Parameters**: Client connects with `ws://server:8000/ws?token=<jwt>&workstation_id=<uuid_or_mac>&app_type=<it_desk|reporter|agent>`.
2. **Authentication**:
   - `it_desk` connections validate the JWT token; departmental connections validate employee identity.
   - The connection manager records client metadata, workstation ID, and role in an in-memory registry.

### Event Broadcasting Protocol
All WebSocket frames use standard JSON payloads:
```json
{
  "type": "TICKET_CREATED",
  "data": {
    "ticket_id": "a89cd871-...",
    "ticket_number": 1070,
    "ticket_code": "IT-FIN-20261117-0846-02",
    "emp_name": "Ahmed Mohamed",
    "department": "Finance Management",
    "priority": "High"
  },
  "timestamp": "2026-11-17T08:46:08"
}
```

### Event Types
- `TICKET_CREATED`: Broadcast to IT Desk and all Notification Agents.
- `TASK_STATUS_CHANGED`: Broadcast when a ticket is assigned, started, paused, completed, or reopened.
- `CHAT_MESSAGE`: Delivered to the assigned technician and reporting employee; updates unread counts.
- `MESSAGES_READ`: Broadcast read receipts with timestamp and viewer name.
- `WORKSTATION_ACK`: Synchronizes acknowledgment status across notification agents.

---

## 6. Always-On IT Notification Agent

The notification agent (`IT_Desk_NotificationAgent.exe`) runs as a dedicated WinForms background process in the Windows System Tray:

1. **Auto-Start**:
   - Configured via `HKCU\Software\Microsoft\Windows\CurrentVersion\Run` and Windows Task Scheduler on login.
2. **Persistent Alert Window**:
   - Creates a topmost, non-stealing focus dialog using `Win32.SetWindowPos(HWND_TOPMOST)`.
   - Displays incoming ticket details, department, priority, and reporter name.
   - Includes a queue navigator (`Alert 1 of 3: Next / Prev`) when multiple alerts arrive.
3. **Per-Workstation Durable Acknowledgment**:
   - Notification records exist in the `notification_events` table.
   - Acknowledgments are tracked in `workstation_acknowledgments` with `(notification_id, workstation_id, acknowledged_at)`.
   - Acknowledging on IT Workstation 1 clears the alert on Workstation 1 while preserving the alert on Workstations 2, 3, and 4.
4. **Offline Catch-Up**:
   - Upon WebSocket reconnection or PC wake, the agent calls `GET /api/notifications/pending?workstation_id={mac}`.
   - Retrieves all notifications created since the workstation was last online that remain unacknowledged.

---

## 7. Email Processing & Transactional Outbox Pattern

To ensure zero dropped emails during mail server downtime, network latency, or server restarts, email notifications use the **Transactional Outbox Pattern**:

```mermaid
sequenceDiagram
    participant IT as IT Technician
    participant API as /api/tasks/{id}/complete
    participant DB as PostgreSQL Database
    participant Worker as Background Outbox Worker
    participant SMTP as Microsoft 365 SMTP Relay
    participant Mgmt as manager@example.com

    IT->>API: Complete Ticket (Resolution Notes)
    activate API
    API->>DB: UPDATE tasks SET status='Completed'
    API->>DB: INSERT INTO email_outbox (status='queued', recipient='manager@example.com')
    API->>IT: 200 OK (Task Completed)
    deactivate API

    Worker->>DB: SELECT * FROM email_outbox WHERE status IN ('queued', 'failed') FOR UPDATE
    Worker->>SMTP: Connect SMTP (STARTTLS 587) & Send Email
    alt SMTP Succeeded
        Worker->>DB: UPDATE email_outbox SET status='sent', sent_at=NOW()
        SMTP->>Mgmt: Deliver Resolution Email
    else SMTP Failed (Network / Auth / Timeout)
        Worker->>DB: UPDATE email_outbox SET status='failed', retry_count+=1, next_retry_at=NOW()+30s
    end
```

### Resolution Email Delivery: Dual Delivery (Management & Reporting Employee)
- Automated resolution emails are delivered to the management recipient configured in Settings (`manager@example.com`) and also to the reporting employee (dual delivery approved v2.6.1).
- Deduplication prevents duplicate delivery if the reporting employee's address matches the management recipient.
- Emails are never sent on ticket creation, technician assignment, or chat messages to prevent inbox flooding.
- The outbox worker runs on a 30-second polling interval with exponential backoff (max 10 retries).

---

## 8. Authentication & Hardware Authorization

The platform employs a layered security model:

1. **Password Hashing**: Passwords stored using **Argon2id** (memory cost 65536, time cost 3, parallelism 4) with zero plain text persistence.
2. **JWT Sessions**: Short-lived access tokens (15-60 min) paired with refresh tokens (30 days) signed with HMAC-SHA256 using an auto-generated 256-bit secret key.
3. **Windows DPAPI Session Protection**:
   - The desktop launcher persists authenticated sessions via Windows Data Protection API (`ProtectedData.Protect` with `DataProtectionScope.CurrentUser`).
   - Sessions are bound to the logged-in Windows user account and hardware DPAPI keys.
4. **Hardware Access Control**:
   - In production, IT Desk operations require hardware authorization.
   - Workstation identity is validated against `authorized_devices` using MAC address and hostname matching.

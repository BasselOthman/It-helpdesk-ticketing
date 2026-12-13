# IT SUPPORT PLATFORM
## PRODUCTION IMPLEMENTATION & SYSTEM OPERATION GUIDE
### Version 2.6.0 (Real-Time Ticket Chat + Automated Management Resolution Emails)

---

## 1. Executive Summary

This document describes the architectural implementation, database migrations, configuration, and verification of two production systems within the Enterprise IT Internal IT Support Platform:

1. **Real-Time Ticket Chat Engine**: Permanent, bidirectional, WebSocket-synchronized communication between employees using **Department Reporter** and technicians using **IT Desk**, attached to individual tickets.
2. **Automated Management Resolution Email System**: A deduplicated transactional outbox queue delivering detailed resolution notifications exclusively to company management (`manager@example.com`) only when a ticket is successfully completed/resolved.

---

## 2. Architecture & Components

```
+-----------------------------------------------------------------------------------+
|                            Enterprise IT LAN                                 |
|                                                                                   |
|  +-----------------------------+                 +-----------------------------+  |
|  |     Department Reporter     |                 |           IT Desk           |  |
|  |   (Employee Service App)    |                 |   (IT Technician Console)   |  |
|  |                             |                 |                             |  |
|  |  * My Tickets View          |                 |  * Task Details View        |  |
|  |  * Real-Time Ticket Chat    |                 |  * Integrated Ticket Chat   |  |
|  |  * Unread Message Badges    |                 |  * Email Config Admin UI    |  |
|  |  * Secure Attachment Upload |                 |  * Transactional Outbox Log |  |
|  +--------------+--------------+                 +--------------+--------------+  |
|                 | (HTTP REST + WS)                              | (HTTP REST + WS)
|                 +-----------------------+-----------------------+                 |
|                                         |                                         |
|                                         v                                         |
|                      +--------------------------------------+                     |
|                      |         Central FastAPI Server       |                     |
|                      |            (Port: 8000)              |                     |
|                      |                                      |                     |
|                      |  * RBAC & Strict IDOR Protection     |                     |
|                      |  * ConnectionManager WebSocket Hub   |                     |
|                      |  * Chat Service (Idempotent Storage) |                     |
|                      |  * Email Delivery Background Worker  |                     |
|                      |  * Automated Daily 5PM Backup Worker |                     |
|                      +------------------+-------------------+                     |
|                                         |                                         |
|                                         v                                         |
|                      +--------------------------------------+                     |
|                      |     PostgreSQL Central Database      |                     |
|                      |     (Port: 5432, it_support_db)      |                     |
|                      |                                      |                     |
|                      |  * tasks & user_sessions             |                     |
|                      |  * ticket_messages                   |                     |
|                      |  * ticket_message_attachments        |                     |
|                      |  * ticket_message_read_receipts      |                     |
|                      |  * email_configurations              |                     |
|                      |  * email_notifications (Outbox)      |                     |
|                      +--------------------------------------+                     |
+-----------------------------------------+-----------------------------------------+
                                          | (Outbound SMTP via Port 587/465)
                                          v
                      +--------------------------------------+
                      |      Corporate Mail Server           |
                      |   (Microsoft 365 / Exchange SMTP)    |
                      |                                      |
                      |   Recipient: Management Only         |
                      |   manager@example.com       |
                      +--------------------------------------+
```

---

## 3. Database Schema Extensions (PostgreSQL)

Applied via Alembic migration `d4e8b19a3c20_add_ticket_chat_and_resolution_emails`:

### 3.1 `ticket_messages`
Stores conversation messages permanently before any client broadcast.
- `id` (VARCHAR(36), PK): UUID.
- `ticket_id` (VARCHAR(36), FK -> `tasks.id`, CASCADE): Links message to ticket.
- `sender_user_id` (VARCHAR(100)): Authenticated user identifier.
- `sender_name` (VARCHAR(100)): Full sender name.
- `sender_type` (VARCHAR(20)): `'employee'` or `'it_staff'`.
- `sender_department` (VARCHAR(100)): Sender's corporate department.
- `message_content` (TEXT): Message text.
- `client_message_id` (VARCHAR(64), UNIQUE): Client idempotency key preventing duplicate messages on network retries.
- `created_at` (VARCHAR(50)): Server-stamped creation time.
- `edited_at` (VARCHAR(50), NULLABLE): Reserved for edited messages.

### 3.2 `ticket_message_attachments`
Secures files, screenshots, and logs attached to ticket messages.
- `id` (VARCHAR(36), PK): UUID.
- `message_id` (VARCHAR(36), FK -> `ticket_messages.id`, CASCADE).
- `ticket_id` (VARCHAR(36), FK -> `tasks.id`, CASCADE).
- `original_filename` (VARCHAR(255)): Original user file name.
- `stored_filename` (VARCHAR(255)): Randomized secret filename in `uploads/chat/`.
- `mime_type` (VARCHAR(100)): Sanitized MIME type.
- `file_size` (INTEGER): File size in bytes (max 20 MB).
- `uploaded_at` (VARCHAR(50)): Server timestamp.

### 3.3 `ticket_message_read_receipts`
Per-user read tracking for tickets.
- `id` (VARCHAR(36), PK): UUID.
- `ticket_id` (VARCHAR(36), FK -> `tasks.id`, CASCADE).
- `user_id` (VARCHAR(100)): User identifier.
- `user_name` (VARCHAR(100)): User name.
- `user_type` (VARCHAR(20)): `'employee'` or `'it_staff'`.
- `last_read_message_id` (VARCHAR(36)).
- `last_read_at` (VARCHAR(50)).
- Unique constraint: `(ticket_id, user_id)`

### 3.4 `email_configurations`
Admin-managed singleton configuration for outgoing email delivery.
- `id` (VARCHAR(36), PK).
- `smtp_host` (VARCHAR(255)): Default `smtp.office365.com`.
- `smtp_port` (INTEGER): Default `587`.
- `smtp_security` (VARCHAR(20)): `'STARTTLS'`, `'SSL'`, or `'None'`.
- `smtp_username` (VARCHAR(255)): Authenticated mail account.
- `smtp_password` (VARCHAR(255)): Secure password.
- `from_name` (VARCHAR(100)): `IT Support Desk`.
- `from_email` (VARCHAR(255)): `it.support@example.com`.
- `management_recipient_email` (VARCHAR(255)): **Exactly one address**, default `manager@example.com`.
- `is_enabled` (BOOLEAN): Master delivery switch.
- `last_tested_at` (VARCHAR(50)): Timestamp of latest connection test.
- `last_test_status` (VARCHAR(255)): Handshake result summary.

### 3.5 `email_notifications` (Transactional Outbox)
Guarantees reliable delivery even if the mail server or backend crashes.
- `id` (VARCHAR(36), PK).
- `ticket_id` (VARCHAR(36), FK -> `tasks.id`, CASCADE).
- `resolution_event_id` (VARCHAR(100), UNIQUE): Deterministic deduplication key formatted as `res_{task_id}_{version}_{resolved_at}`.
- `recipient_email` (VARCHAR(255)): Destination (strictly management).
- `event_type` (VARCHAR(50)): `ticket.resolved`.
- `subject` (VARCHAR(255)).
- `body_html` (TEXT): Full HTML template with corporate branding.
- `body_text` (TEXT): Plain-text fallback.
- `status` (VARCHAR(20)): `pending`, `sent`, `failed`, `failed_permanently`.
- `created_at` (VARCHAR(50)).
- `sent_at` (VARCHAR(50), NULLABLE).
- `retry_count` (INTEGER): Attempt counter.
- `max_retries` (INTEGER): Default 10.
- `last_error` (TEXT, NULLABLE).
- `next_retry_at` (VARCHAR(50), NULLABLE): Scheduled retry timestamp with exponential backoff (1m, 5m, 15m, 30m, 60m, 120m).

---

## 4. Real-Time Chat Engine & Reliability Design

### 4.1 Order of Operations
1. Sender types message and clicks Send.
2. The client attaches a unique `client_message_id` for idempotency.
3. The request hits `POST /api/tasks/{task_id}/messages` with `Authorization: Bearer <token>`.
4. The backend validates sender authenticity and RBAC ticket access (rejects unauthorized access with `403 Forbidden`).
5. Message is saved permanently in PostgreSQL (`ticket_messages`).
6. Sender's read receipt is updated automatically.
7. Backend broadcasts `chat.message_created` via WebSocket (`/ws`) to all active workstations.
8. The recipient's desktop app appends the message immediately to the open conversation.

### 4.2 Offline & Interruption Handling
- **Recipient is offline**: The message is already stored in PostgreSQL. When the recipient next opens the application, it loads the complete message history and highlights unread messages.
- **Network drop during sending**: The UI displays a clear "Failed to deliver" status with a retry button. The client sends the same `client_message_id`, allowing the backend to return the existing record without duplicate entries.
- **Server restart**: Chat state is 100% database-backed; clients auto-reconnect every 3-4 seconds and resume live listening without state loss.

---

## 5. Automated Management Resolution Emails

### 5.1 Triggering Rules
- **ONLY on Resolution**: Queued strictly when a ticket transitions into `Completed` status via `complete_ticket` / `complete_task_endpoint`.
- **Never triggered on**: Ticket creation, status change to `In Progress`, status change to `On Hold`, technician assignment, chat messages, internal notes, or ticket editing.
- **Single Recipient**: Sent exclusively to `management_recipient_email` configured in IT Desk Settings. No copies are sent to reporting employees or technicians.
- **Deduplication**: If an operator clicks "Complete" multiple times, the deterministic event key `resolution_event_id` prevents duplicate queueing.
- **Reopening Lifecycle**: If a resolved ticket is reopened (`status = 'In Progress'`) and resolved again at a later date, a new event key is generated for that new resolution cycle.

### 5.2 Email Content Specification
Every resolution email is dispatched as a standard, lightweight normal email (pure multipart `text/plain` + `text/html`) with **zero attachments / no PDFs**, keeping message payload small (~10-15 KB) to prevent mailbox quota consumption:
1. **Header**: Enterprise IT corporate banner with Egyptian Royal Gold accents (`#C5A059`) and obsidian styling (`#080C14`).
2. **Resolution Summary Card**: Resolving technician, final status (`Completed & Verified`), active working time, total elapsed time, and full explanation of resolution.
3. **Structured Ticket Metadata Table**: Ticket Number (`#1042`), Ticket Code (e.g. `IT-FIN-20261112-1059-03`), employee name, department, employee email (informational), contact info, office/location, device type, permanent asset ID (e.g. `LAP-042`), category, priority badge, reported timestamp, and resolved timestamp.
4. **Original Problem**: Complete problem description and problem title as reported.
5. **Executive Bilingual Summary (Modern Standard Arabic & English)**: Structured executive summary block for management clarity.
6. **Corporate Footer**: Official office and factory addresses (Ismailia Road, Cairo) and lightweight notification notice.

---

## 6. Production Configuration & Deployment

### 6.1 Server Environment Variables (`backend/.env`)
```env
# Database Parameters
DB_HOST=localhost
DB_PORT=5432
DB_NAME=it_support_db
DB_USER=it_support_user
DB_PASSWORD=<YOUR_SECURE_DB_PASSWORD>
DATABASE_URL=postgresql://it_support_user:<YOUR_SECURE_DB_PASSWORD>@localhost:5432/it_support_db

# Connection Pool Settings
DB_POOL_SIZE=10
DB_MAX_OVERFLOW=20
DB_POOL_RECYCLE=1800
DB_POOL_TIMEOUT=30

# Server Listening Parameters
SERVER_HOST=0.0.0.0
SERVER_PORT=8000
TIMEZONE=Africa/Cairo

# Backups
BACKUP_DIR=d:/Gitdata/backups
BACKUP_RETENTION_DAYS=30
BACKUP_SCHEDULE_HOURS=6
```

### 6.2 Running the Central Backend Service
Start the backend via PowerShell or batch script:
```powershell
cd d:\Gitdata\backend
.\venv\Scripts\python.exe run_server.py
```
Or directly with Uvicorn:
```powershell
.\venv\Scripts\uvicorn.exe app.main:app --host 0.0.0.0 --port 8000
```

### 6.3 Building Desktop Application Frontends
Both frontends are pre-compiled into production distributions:
```powershell
# 1. Build Department Reporter
cd d:\Gitdata\department-reporter
npm run build

# 2. Build IT Desk
cd d:\Gitdata\desktop
npm run build
```

---

## 7. Verification Test Results

All 14 chat scenarios and 12 email scenarios were verified against the live PostgreSQL database via `backend/test_complete_system_verification.py`:

| Test Requirement | Scenario Tested | Result |
| :--- | :--- | :--- |
| **Ticket Chat** | Message persistence in PostgreSQL before broadcast | **PASSED** |
| **Ticket Chat** | Instant bidirectional message exchange | **PASSED** |
| **Ticket Chat** | Multi-technician collaboration on single ticket | **PASSED** |
| **Ticket Chat** | Client idempotency & duplicate prevention (`client_message_id`) | **PASSED** |
| **Ticket Chat** | Read receipt tracking per user & unread counts | **PASSED** |
| **Ticket Chat** | Secure attachment validation (MIME, size, forbidden extensions) | **PASSED** |
| **Security** | Role-Based Access Control (RBAC) on all chat endpoints | **PASSED** |
| **Security** | IDOR protection (unrelated employee blocked with 403 Forbidden) | **PASSED** |
| **Email** | Zero emails queued during ticket creation | **PASSED** |
| **Email** | Zero emails queued during chat messaging | **PASSED** |
| **Email** | Zero emails queued when status changes to 'In Progress' | **PASSED** |
| **Email** | Zero emails queued when status changes to 'On Hold' | **PASSED** |
| **Email** | Exactly ONE email queued upon ticket resolution | **PASSED** |
| **Email** | Sent strictly to configured single management address | **PASSED** |
| **Email** | Deduplication check on repeated resolve button clicks | **PASSED** |
| **Email** | Reopen and resolve cycle generates distinct new email | **PASSED** |
| **Email** | Transactional outbox retry with exponential backoff | **PASSED** |
| **Email** | Admin SMTP test connection handshake verified | **PASSED** |
| **UI** | Department Reporter "My Tickets" section with live chat | **PASSED** |
| **UI** | IT Desk `TaskDetailsPage` integrated ticket chat | **PASSED** |
| **UI** | IT Desk Settings Email Configuration & Outbox Monitor | **PASSED** |

# Database Architecture & Technical Reference

**IT Support & Ticketing Platform (v2.6.0)**

---

## 1. Overview & Database Engines

The platform uses SQLAlchemy ORM with native dual-engine support:

| Environment | Engine | Default Connection String | Pooling Strategy |
| :--- | :--- | :--- | :--- |
| **Production** | PostgreSQL 18 | `postgresql+psycopg2://it_support_user:***@localhost:5432/it_support_db` | `QueuePool(20/10)`, `pool_pre_ping=True`, `pool_recycle=3600` |
| **Development** | SQLite (WAL mode) | `sqlite:///backend/it_desk.db` | `NullPool`, `PRAGMA journal_mode=WAL`, `PRAGMA synchronous=NORMAL` |

All raw SQL sequences (e.g. `task_number_seq`) are safely wrapped with `if not is_sqlite:`, ensuring zero dialect collisions when running in either mode.

---

## 2. Entity-Relationship Model

```mermaid
erDiagram
    departments ||--o{ department_staff : employs
    departments ||--o{ device_assets : owns
    departments ||--o{ tasks : contains

    department_staff ||--o{ device_assets : assigned_to
    department_staff ||--o{ tasks : reports

    employees ||--o{ tasks : assigned_to
    employees ||--o{ tasks : resolved_by
    employees ||--o{ work_sessions : performs

    device_assets ||--o{ tasks : targeted_by

    tasks ||--o{ work_sessions : tracks
    tasks ||--o{ activity_logs : audits
    tasks ||--o{ notification_events : triggers
    tasks ||--o{ ticket_messages : contains
    tasks ||--o{ email_notifications : sends

    notification_events ||--o{ workstation_acknowledgments : acknowledged_by

    ticket_messages ||--o{ ticket_message_attachments : attaches
    ticket_messages ||--o{ ticket_message_read_receipts : read_by
```

---

## 3. Database Tables & Schema Specifications

### 3.1 `departments`
Stores the company's 17 official operating departments.
- `id` (VARCHAR(36), PK): UUID.
- `name` (VARCHAR(100), UNIQUE, INDEX): Official department name (e.g., `Engineering Management`, `Finance Management`).
- `code` (VARCHAR(10), UNIQUE, INDEX): Standard 3-letter prefix used in intelligent references (e.g., `FIN`, `ENG`, `ADM`, `HR`).
- `description` (VARCHAR(255), NULL): Department function summary.
- `created_at` (VARCHAR(50)): Timestamp string (`YYYY-MM-DD HH:MM:SS`).

### 3.2 `department_staff`
Directory of employees per department for login, ticket attribution, and reporting.
- `id` (VARCHAR(36), PK): UUID.
- `name` (VARCHAR(100), INDEX): Full employee name.
- `department` (VARCHAR(100), INDEX): Department string name.
- `department_id` (VARCHAR(36), FK `departments.id` ON DELETE SET NULL, INDEX).
- `title` (VARCHAR(100), NULL): Job title (e.g., `Accountant`, `Quality Engineer`).
- `email` (VARCHAR(100), NULL): Corporate email address.
- `employee_number` (VARCHAR(50), NULL): Internal HR employee identifier.
- `is_active` (BOOLEAN, DEFAULT TRUE): Active employment flag.
- `created_at` (VARCHAR(50)): Timestamp string.

### 3.3 `employees`
IT Department personnel handling, tracking, and resolving tickets.
- `id` (VARCHAR(36), PK): UUID.
- `name` (VARCHAR(100), UNIQUE): Full name (e.g., `Admin`, `Abdullah`, `Manar`).
- `role` (VARCHAR(100)): Operational role (e.g., `IT Support Specialist`, `IT Administrator`).
- `department` (VARCHAR(100), DEFAULT `IT Department`).
- `avatar_initials` (VARCHAR(4)): Two-character display initials (e.g., `BA`, `AB`).
- `mac_address` (VARCHAR(50), UNIQUE, NULL): Hardware MAC binding for zero-login authorization.
- `password_hash` (VARCHAR(255), NULL): Argon2id password hash.
- `is_active` (BOOLEAN, DEFAULT TRUE).
- `created_at` (VARCHAR(50)): Timestamp string.

### 3.4 `device_assets`
Permanent hardware inventory with fixed physical asset tags. Separates machine identity from temporary ticket references.
- `id` (VARCHAR(36), PK): UUID.
- `asset_id` (VARCHAR(50), UNIQUE, INDEX): Unique physical tag (e.g., `LAP-001`, `PRN-002`, `DES-003`).
- `device_type` (VARCHAR(50), INDEX): Device category (`Laptop`, `Desktop PC`, `Printer`, `Monitor`, `Barcode Scanner`).
- `brand_model` (VARCHAR(100), NULL): Manufacturer model (e.g., `Dell Latitude 5420`).
- `serial_number` (VARCHAR(100), NULL): Hardware serial number.
- `assigned_employee` (VARCHAR(100), NULL): Assigned custodian name.
- `assigned_employee_id` (VARCHAR(36), FK `department_staff.id` ON DELETE SET NULL).
- `department` (VARCHAR(100), INDEX, NULL): Assigned department.
- `department_id` (VARCHAR(36), FK `departments.id` ON DELETE SET NULL).
- `device_name` (VARCHAR(100), NULL): Windows hostname / computer name.
- `location` (VARCHAR(100), NULL): Office / floor / desk location.
- `status` (VARCHAR(50), DEFAULT `Active`): Operating condition (`Active`, `Under Maintenance`, `Retired`).
- `is_active` (BOOLEAN, DEFAULT TRUE).
- `created_at` (VARCHAR(50)): Timestamp string.

### 3.5 `tasks`
The central operational ticket table matching the 10 enterprise Excel columns.
- `id` (VARCHAR(36), PK): UUID.
- `task_number` (INTEGER, UNIQUE, INDEX): Sequential integer ticket number (e.g., 1001, 1002, 1070).
- `ticket_code` (VARCHAR(50), UNIQUE, INDEX): Intelligent reference (`IT-<DEPT>-YYYYMMDD-HHMM-<DEV_ID>`).
- `date` (VARCHAR(50), INDEX): Creation date and minute (`YYYY-MM-DD HH:MM`).
- `created_at` (VARCHAR(50), INDEX): Creation timestamp (`YYYY-MM-DD HH:MM:SS`).
- `emp_name` (VARCHAR(100), INDEX): Reporting employee name.
- `affected_emp_name` (VARCHAR(100), NULL): Affected employee if different from reporter.
- `reporter_staff_id` (VARCHAR(36), FK `department_staff.id` ON DELETE SET NULL).
- `department` (VARCHAR(100), INDEX): Reporting department name.
- `department_id` (VARCHAR(36), FK `departments.id` ON DELETE SET NULL).
- `device_type` (VARCHAR(50)): Device classification.
- `device_name` (VARCHAR(100), NULL): Computer hostname.
- `asset_id` (VARCHAR(50), INDEX, NULL): Physical asset tag (e.g., `LAP-001`).
- `device_asset_id` (VARCHAR(36), FK `device_assets.id` ON DELETE SET NULL).
- `problem_title` (VARCHAR(200), NULL): Brief issue headline.
- `issue` (TEXT): Detailed problem description.
- `category` (VARCHAR(100), NULL): Classification (Hardware, Software, Network, Printer).
- `priority` (VARCHAR(20), DEFAULT `Medium`, INDEX): Urgency level (`Low`, `Medium`, `High`, `Urgent`).
- `how_it_was_resolved` (TEXT, DEFAULT `""`): Detailed technical resolution notes.
- `resolved_at` (VARCHAR(50), NULL): Resolution timestamp.
- `resolved_by` (VARCHAR(100), NULL): Resolving technician name.
- `resolving_tech_id` (VARCHAR(36), FK `employees.id` ON DELETE SET NULL).
- `status` (VARCHAR(50), DEFAULT `New`, INDEX): Lifecycle state (`New`, `In Progress`, `On Hold`, `Completed`).
- `handled_by` (VARCHAR(100), INDEX, NULL): Currently assigned IT technician name.
- `assigned_tech_id` (VARCHAR(36), FK `employees.id` ON DELETE SET NULL).
- `duration_mins` (INTEGER, DEFAULT 0): Working duration in rounded minutes.
- `total_duration_seconds` (INTEGER, DEFAULT 0): Accumulated active timer duration in seconds.
- `actual_working_seconds` (INTEGER, DEFAULT 0): Active working time excluding paused intervals.
- `total_elapsed_seconds` (INTEGER, DEFAULT 0): Wall-clock time from creation to resolution.
- `is_timer_running` (BOOLEAN, DEFAULT FALSE): Live timer active indicator.
- `active_employee_name` (VARCHAR(100), NULL): Technician currently holding the running timer.
- `active_session_started_at` (VARCHAR(50), NULL): Timestamp current session started.
- `work_started_at` (VARCHAR(50), NULL): Timestamp first work session commenced.
- `created_by` (VARCHAR(100), DEFAULT `IT Staff`).
- `source` (VARCHAR(50), DEFAULT `IT Staff`): Submission channel (`Department Reporter`, `IT Staff`, `Excel Import`).
- `location` (VARCHAR(100), NULL): Office / room location.
- `contact_info` (VARCHAR(100), NULL): Telephone extension / mobile number.
- `attachment_filename` (VARCHAR(255), NULL): Uploaded screenshot / diagnostic attachment name.
- `attachment_path` (VARCHAR(255), NULL): Stored filesystem path.
- `idempotency_key` (VARCHAR(64), UNIQUE, INDEX, NULL): Prevents duplicate submissions.
- `version` (INTEGER, DEFAULT 1): Optimistic concurrency locking counter.

### 3.6 `work_sessions`
Granular time tracking segments for technician work intervals.
- `id` (VARCHAR(36), PK): UUID.
- `task_id` (VARCHAR(36), FK `tasks.id` ON DELETE CASCADE, INDEX).
- `technician_name` (VARCHAR(100), INDEX).
- `technician_id` (VARCHAR(36), FK `employees.id` ON DELETE SET NULL).
- `workstation` (VARCHAR(100), NULL).
- `started_at` (VARCHAR(50)): Session start timestamp.
- `paused_at` (VARCHAR(50), NULL): Pause timestamp.
- `resumed_at` (VARCHAR(50), NULL): Resume timestamp.
- `ended_at` (VARCHAR(50), NULL): Session end timestamp.
- `duration_seconds` (INTEGER, DEFAULT 0): Accumulated seconds in this session.
- `is_active` (BOOLEAN, DEFAULT TRUE).
- `created_at` (VARCHAR(50)): Timestamp string.

### 3.7 `ticket_messages` & `ticket_message_attachments`
Real-time chat communication between IT technicians and reporting employees.
- `ticket_messages`:
  - `id` (VARCHAR(36), PK): UUID.
  - `ticket_id` (VARCHAR(36), FK `tasks.id` ON DELETE CASCADE, INDEX).
  - `sender_user_id` (VARCHAR(100), INDEX).
  - `sender_name` (VARCHAR(100)).
  - `sender_type` (VARCHAR(20)): `employee` or `it_staff`.
  - `sender_department` (VARCHAR(100), NULL).
  - `message_content` (TEXT).
  - `client_message_id` (VARCHAR(64), UNIQUE, INDEX, NULL): Deduplication key.
  - `created_at` (VARCHAR(50), INDEX).
  - `edited_at` (VARCHAR(50), NULL).
- `ticket_message_attachments`:
  - `id` (VARCHAR(36), PK): UUID.
  - `message_id` (VARCHAR(36), FK `ticket_messages.id` ON DELETE CASCADE, INDEX).
  - `ticket_id` (VARCHAR(36), FK `tasks.id` ON DELETE CASCADE, INDEX).
  - `original_filename` (VARCHAR(255)).
  - `stored_filename` (VARCHAR(255)).
  - `mime_type` (VARCHAR(100)).
  - `file_size` (INTEGER).
  - `uploaded_at` (VARCHAR(50)).

### 3.8 `notification_events` & `workstation_acknowledgments`
Durable event queue ensuring alerts survive service restarts and workstation sleep.
- `notification_events`:
  - `id` (VARCHAR(36), PK): UUID.
  - `task_id` (VARCHAR(36), FK `tasks.id` ON DELETE CASCADE, INDEX).
  - `task_number` (INTEGER, INDEX).
  - `ticket_code` (VARCHAR(50), INDEX, NULL).
  - `event_type` (VARCHAR(50), DEFAULT `task.created`).
  - `title` (VARCHAR(200)).
  - `description` (TEXT, NULL).
  - `emp_name` (VARCHAR(100)).
  - `department` (VARCHAR(100)).
  - `priority` (VARCHAR(20), DEFAULT `Medium`).
  - `source` (VARCHAR(50), DEFAULT `Department Reporter`).
  - `created_at` (VARCHAR(50), INDEX).
  - `is_dispatched` (BOOLEAN, DEFAULT TRUE).
- `workstation_acknowledgments`:
  - `id` (VARCHAR(36), PK): UUID.
  - `workstation_id` (VARCHAR(100), INDEX): Workstation MAC or unique hardware ID.
  - `notification_id` (VARCHAR(36), FK `notification_events.id` ON DELETE CASCADE, INDEX).
  - `task_id` (VARCHAR(36)).
  - `task_number` (INTEGER).
  - `is_acknowledged` (BOOLEAN, DEFAULT FALSE).
  - `acknowledged_at` (VARCHAR(50), NULL).
  - `acknowledged_by` (VARCHAR(100), NULL).

### 3.9 `authorized_devices`
Workstation hardware access control for the IT Desk management portal.
- `id` (VARCHAR(36), PK): UUID.
- `device_name` (VARCHAR(100), INDEX, NULL): Windows computer name / hostname.
- `mac_address` (VARCHAR(50), INDEX, NULL): Network adapter MAC address.
- `assigned_technician` (VARCHAR(100), NULL): Primary assigned technician (e.g., `Admin`).
- `notes` (VARCHAR(255), NULL).
- `is_authorized` (BOOLEAN, DEFAULT TRUE).
- `created_at` (VARCHAR(50)).
- `last_seen_at` (VARCHAR(50), NULL).

### 3.10 `email_configurations` & `email_notifications`
Transactional outbox pattern for management ticket resolution notices.
- `email_configurations`:
  - `id` (VARCHAR(36), PK): UUID.
  - `smtp_host` (VARCHAR(255), DEFAULT `smtp.office365.com`).
  - `smtp_port` (INTEGER, DEFAULT 587).
  - `smtp_security` (VARCHAR(20), DEFAULT `STARTTLS`).
  - `smtp_username` (VARCHAR(255), NULL).
  - `smtp_password` (VARCHAR(255), NULL).
  - `from_name` (VARCHAR(100), DEFAULT `Enterprise IT IT Support`).
  - `from_email` (VARCHAR(255), DEFAULT `it.support@example.com`).
  - `management_recipient_email` (VARCHAR(255), NULL): Strictly `manager@example.com`.
  - `is_enabled` (BOOLEAN, DEFAULT FALSE).
  - `last_tested_at` (VARCHAR(50), NULL).
  - `last_test_status` (VARCHAR(255), NULL).
- `email_notifications` (Transactional Outbox):
  - `id` (VARCHAR(36), PK): UUID.
  - `ticket_id` (VARCHAR(36), FK `tasks.id` ON DELETE CASCADE, INDEX).
  - `resolution_event_id` (VARCHAR(100), UNIQUE, INDEX): Deduplication key per resolution cycle.
  - `recipient_email` (VARCHAR(255)).
  - `subject` (VARCHAR(255)).
  - `body_html` (TEXT).
  - `body_text` (TEXT).
  - `status` (VARCHAR(20), DEFAULT `pending`, INDEX): `pending`, `sent`, `failed`.
  - `created_at` (VARCHAR(50), INDEX).
  - `sent_at` (VARCHAR(50), NULL).
  - `retry_count` (INTEGER, DEFAULT 0).
  - `max_retries` (INTEGER, DEFAULT 10).
  - `last_error` (TEXT, NULL).
  - `next_retry_at` (VARCHAR(50), INDEX, NULL).

---

## 4. Database Migrations via Alembic

Database migrations are managed using Alembic in `backend/alembic/`.

### Migration Commands
```bash
# Check current migration revision
cd backend
venv\Scripts\alembic current

# Apply all pending migrations to the latest revision
venv\Scripts\alembic upgrade head

# Generate a new auto-detected migration
venv\Scripts\alembic revision --autogenerate -m "add_new_column_name"

# Rollback one migration step
venv\Scripts\alembic downgrade -1
```

---

## 5. Automated Backups & Disaster Recovery

The platform includes an automated AES-256 encrypted backup system:
- **Daily Automated 5:00 PM Backup**: Dumps the full database schema and records, encrypts the payload with AES-256 (`.sql.enc`), exports a companion Excel snapshot (`.xlsx`), and records SHA-256 checksums in `backups/backups_manifest.json`.
- **Pre-Restore Safety Snapshot**: Before applying any database restore, the system automatically takes an immutable safety snapshot `pre_restore_safety_*.sql.enc`.
- **Manual Backups**: Administrators can trigger instant snapshots or restore earlier backups from the **Settings -> PostgreSQL Backups** tab.

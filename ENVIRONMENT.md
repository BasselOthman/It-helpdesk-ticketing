# Environment Variables Reference Guide

**IT Support & Ticketing Platform (v2.6.0)**

---

> [!CAUTION]
> **Security Requirement**: Never commit production passwords, cryptographic secret keys, database credentials, or SMTP secrets to source control or public repositories. Use local `.env` files protected by `.gitignore`.

---

## 1. Backend Server Configuration

These variables are defined in `backend/.env` (or inherited from system environment variables) on the central application server hosting the FastAPI backend.

| Variable Name | Type | Default Value | Description |
| :--- | :--- | :--- | :--- |
| `SERVER_HOST` | String | `0.0.0.0` | IP address or interface the FastAPI Uvicorn server binds to. `0.0.0.0` binds to all local network adapters. |
| `SERVER_PORT` | Integer | `8000` | TCP port on which the FastAPI REST API and WebSocket endpoints listen. |
| `BACKEND_DIR` | String | *Auto-detected* | Absolute directory path of the backend application root. |
| `UPLOADS_DIR` | String | `backend/uploads` | Filesystem directory storing user-submitted ticket screenshots and chat file attachments. |
| `LOG_LEVEL` | String | `info` | Logging verbosity level (`debug`, `info`, `warning`, `error`). |

---

## 2. PostgreSQL & Database Configuration

Controls database engine selection, connection parameters, and SQLAlchemy connection pooling.

| Variable Name | Type | Default Value | Description |
| :--- | :--- | :--- | :--- |
| `DATABASE_URL` | String | *Constructed from parameters* | Complete SQLAlchemy database connection URL (e.g., `postgresql+psycopg2://user:pass@host:port/dbname`). Overrides individual `DB_*` variables if set. |
| `DB_ENGINE` | String | `postgresql` | Database dialect to activate. Set to `sqlite` for offline development fallback; leave empty or `postgresql` for production. |
| `DB_HOST` | String | `localhost` | Hostname or LAN IP of the PostgreSQL 18 server. |
| `DB_PORT` | Integer | `5432` | Port of the PostgreSQL service. |
| `DB_NAME` | String | `it_support_db` | Name of the production PostgreSQL database. |
| `DB_USER` | String | `it_support_user` | Operating database user account. |
| `DB_PASSWORD` | String | *(Protected Secret)* | Database user authentication password. |
| `DB_POOL_SIZE` | Integer | `10` | Base number of persistent connections maintained in the SQLAlchemy `QueuePool`. |
| `DB_MAX_OVERFLOW` | Integer | `20` | Maximum temporary connections permitted beyond `DB_POOL_SIZE` during traffic bursts. |
| `DB_POOL_RECYCLE` | Integer | `1800` | Connection lifetime in seconds before recycling (prevents stale socket drops). |
| `DB_POOL_TIMEOUT` | Integer | `30` | Seconds to wait before timing out when requesting a connection from the pool. |

---

## 3. Cryptography & Authentication Configuration

Governs password hashing, JWT token generation, and hardware session binding.

| Variable Name | Type | Default Value | Description |
| :--- | :--- | :--- | :--- |
| `SECRET_KEY` | String | *(Auto-generated 256-bit)* | Cryptographic HMAC secret key used to sign and verify JWT session tokens. |
| `ALGORITHM` | String | `HS256` | JWT signing algorithm. |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | Integer | `60` | Lifespan of short-lived JWT access tokens in minutes. |
| `REFRESH_TOKEN_EXPIRE_DAYS` | Integer | `30` | Lifespan of persistent refresh tokens in days. |

---

## 4. Automated Backup & Disaster Recovery

Controls the daily automated 5:00 PM encrypted backup engine.

| Variable Name | Type | Default Value | Description |
| :--- | :--- | :--- | :--- |
| `BACKUP_DIR` | String | `backups/` | Local directory storing AES-256 encrypted database dumps (`.sql.enc`) and Excel manifests (`.xlsx`). |
| `BACKUP_SECONDARY_DIR` | String | `""` | Optional network share or secondary drive path (e.g., `D:\NAS_Backups\ITDesk`) for automated off-server backup replication. |
| `BACKUP_RETENTION_DAYS` | Integer | `30` | Number of days to retain daily backups before automated pruning. |
| `BACKUP_SCHEDULE_HOURS` | Integer | `6` | Polling frequency in hours for the automated backup scheduler worker. |
| `PG_DUMP_PATH` | String | *Auto-detected* | Absolute path to PostgreSQL `pg_dump.exe` executable. |
| `PG_RESTORE_PATH` | String | *Auto-detected* | Absolute path to PostgreSQL `pg_restore.exe` executable. |
| `PSQL_PATH` | String | *Auto-detected* | Absolute path to PostgreSQL `psql.exe` CLI tool. |

---

## 5. Client & Desktop Workstation Configuration

These variables can be configured on client workstations (or distributed via `server_config.json`) to control how `IT_Desk.exe`, `Department_Reporter.exe`, and `IT_Desk_NotificationAgent.exe` locate the server.

| Variable Name | Target Application | Default Value | Description |
| :--- | :--- | :--- | :--- |
| `IT_DESK_SERVER_HOST` | IT Desk, Reporter, Notification Agent | `localhost` | Hostname or LAN IP of the central application server (e.g., `127.0.0.1`). |
| `IT_DESK_SERVER_PORT` | IT Desk, Reporter, Notification Agent | `8000` | Port of the central FastAPI backend. |

### Configuration Discovery Hierarchy
When client applications launch, they resolve the central server address using the following priority order:
1. `localStorage` user-configured value (set via **Settings -> Central Server & PostgreSQL**).
2. Local `server_config.json` placed next to the executable.
3. System environment variable `IT_DESK_SERVER_HOST`.
4. Hostname of the current window (`window.location.hostname`).
5. Fallback default: `localhost:8000`.

---

## 6. Example Production `.env` Template

Create a file named `backend/.env` with the following template:

```ini
# ==============================================================================
# Production Backend Environment Configuration
# ==============================================================================

# Server Network Binding
SERVER_HOST=0.0.0.0
SERVER_PORT=8000
LOG_LEVEL=info

# PostgreSQL 18 Database
DB_ENGINE=postgresql
DB_HOST=127.0.0.1
DB_PORT=5432
DB_NAME=it_support_db
DB_USER=it_support_user
DB_PASSWORD=YourSecureProductionPasswordHere!

# Database Connection Pool
DB_POOL_SIZE=15
DB_MAX_OVERFLOW=20
DB_POOL_RECYCLE=1800
DB_POOL_TIMEOUT=30

# Cryptography & Security
SECRET_KEY=generate_a_random_secure_64_character_hex_string_here
ALGORITHM=HS256
ACCESS_TOKEN_EXPIRE_MINUTES=60
REFRESH_TOKEN_EXPIRE_DAYS=30

# Backup Retention & Secondary Replication
BACKUP_RETENTION_DAYS=30
BACKUP_SECONDARY_DIR=
```

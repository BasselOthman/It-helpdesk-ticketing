# Developer & Contributor Guide

**IT Support & Ticketing Platform (v2.6.0)**

---

## 1. Safety Principles & Non-Negotiable Rules

The platform is actively in production across company departments. When modifying the codebase, adhere strictly to these principles:

> [!IMPORTANT]
> **Preserving existing application functionality is paramount.**  
> Code elegance or theoretical refactoring must never compromise existing production behavior.

### Preserved Invariants:
1. **Zero Breaking Changes**: Public API endpoints, database columns, and WebSocket event payloads must remain backward-compatible.
2. **Dedicated Management Email Destination**: Automated resolution summaries are sent **strictly and exclusively** to `manager@example.com` on ticket completion. Never introduce additional recipients or send emails on ticket creation or chat events.
3. **Enterprise 10-Column Excel Format**: The 10 standard columns (`Number`, `Date`, `Emp Name`, `Department`, `Device`, `Issue`, `How Resolved`, `Status`, `Handled By`, `Duration`) must maintain exact order and column semantics across all imports and exports.
4. **Bilingual Arabic/English RTL**: All Arabic translations, RTL layout classes (`dir="rtl"`), and language toggles in Department Reporter and IT Desk must remain intact.
5. **Collision-Proof Reference Numbers**: All generated ticket references must conform to `IT-<DEPT>-YYYYMMDD-HHMM-<DEV_ID>` with automatic sequential collision counters (`-2`, `-3`).

---

## 2. Development Environment Setup

### Prerequisites
- **Python 3.10.x** (64-bit)
- **Node.js LTS (v18 or higher)** and **NPM (v9 or higher)**
- **.NET Framework 4.8 Developer Pack** (providing `C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe`)
- **Git for Windows**
- **PostgreSQL 18** (or use built-in SQLite WAL fallback for local prototyping)

### Step 1: Clone and Configure Branch
```bash
git clone <repository-url>
cd Gitdata
git checkout -b feature/your-feature-name
```

### Step 2: Configure Python Virtual Environment
```powershell
cd backend
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install --upgrade pip
pip install -r requirements.txt
```

### Step 3: Install Frontend Dependencies
```powershell
# Install IT Desk desktop dependencies
npm --prefix desktop install

# Install Department Reporter dependencies
npm --prefix department-reporter install
```

---

## 3. Running Components in Development

### Running the Backend Service
```powershell
cd backend
.\venv\Scripts\python.exe run_server.py
```
The FastAPI backend will start at `http://127.0.0.1:8000`.  
- Interactive API Documentation (Swagger UI): `http://127.0.0.1:8000/docs`
- Health Endpoint: `http://127.0.0.1:8000/api/health`

### Running the IT Desk Frontend (Vite Dev Server)
```powershell
npm --prefix desktop run dev
```
Accessible at `http://localhost:5173`.

### Running the Department Reporter Frontend (Vite Dev Server)
```powershell
npm --prefix department-reporter run dev
```
Accessible at `http://localhost:5174`.

---

## 4. Building Production Assets & Executables

### Step 1: Build Frontend Single-Page Applications
```powershell
# Build IT Desk production bundle (outputs to desktop/dist/)
npm --prefix desktop run build

# Build Department Reporter production bundle (outputs to department-reporter/dist/)
npm --prefix department-reporter run build
```

### Step 2: Compile C# Desktop Executables
Use the 64-bit .NET Framework C# compiler (`csc.exe`):
```powershell
$csc = "C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe"

# 1. Compile IT Desk Launcher
& $csc /nologo /target:winexe /out:IT_Desk.exe /reference:System.dll,System.Drawing.dll,System.Windows.Forms.dll,System.Core.dll,System.Security.dll Launcher.cs

# 2. Compile Department Problem Reporter Launcher
& $csc /nologo /target:winexe /out:Department_Reporter.exe /reference:System.dll,System.Drawing.dll,System.Windows.Forms.dll,System.Core.dll DepartmentReporterLauncher.cs

# 3. Compile Always-On Notification Agent
& $csc /nologo /target:winexe /out:IT_Desk_NotificationAgent.exe /reference:System.dll,System.Drawing.dll,System.Windows.Forms.dll,System.Web.Extensions.dll,System.Core.dll ITDeskNotificationAgent.cs
```

---

## 5. Automated Testing & Verification Standards

Before committing any changes, run all test suites and ensure 100% pass rates:

```powershell
# 1. PostgreSQL Integration & Workflow Suite (17 Comprehensive Tests)
.\backend\venv\Scripts\python.exe backend/test_postgresql_integration.py

# 2. Security Hardening & RBAC Tests
.\backend\venv\Scripts\python.exe -m pytest backend/test_production_security_hardening.py

# 3. Chat System & Transactional Outbox Email Tests
.\backend\venv\Scripts\python.exe -m pytest backend/test_chat_and_email_system.py

# 4. End-to-End System Verification
.\backend\venv\Scripts\python.exe -m pytest backend/test_complete_system_verification.py
```

### Required Test Criteria:
- All 17 PostgreSQL integration tests pass.
- All 13 pytest verification suites pass with 0 warnings or errors.
- Both React applications compile with 0 TypeScript/Vite errors.
- All three C# executables compile with 0 compiler errors.

---

## 6. Commit Message & Pull Request Standards

Follow the Conventional Commits specification:
- `feat(scope)`: New feature or capability.
- `fix(scope)`: Bug fix or defect correction.
- `refactor(scope)`: Internal code cleanup with zero behavioral changes.
- `test(scope)`: New test case or test suite update.
- `docs(scope)`: Documentation improvements or additions.

### Pre-Commit Checklist:
- [ ] No secrets, passwords, or production credentials in code or commit history.
- [ ] Working tree tested against both PostgreSQL and SQLite.
- [ ] Arabic and English RTL layouts visually verified.
- [ ] All automated test suites executed and passing.
- [ ] Git branch clean and rebased against the latest `main`.

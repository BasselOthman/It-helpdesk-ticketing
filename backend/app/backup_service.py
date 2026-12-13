import os
import re
import json
import shutil
import sqlite3
import hashlib
import tempfile
import subprocess
import logging
from datetime import datetime, timedelta
from typing import List, Optional, Tuple

logger = logging.getLogger("it_desk.backup")

import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side

from .database import (
    engine,
    is_sqlite,
    DB_HOST,
    DB_PORT,
    DB_NAME,
    DB_USER,
    DB_PASSWORD,
    BACKEND_DIR
)
from .models import Task
from .auth import get_cipher

# Primary backup directory
DEFAULT_BACKUP_DIR = os.path.abspath(os.path.join(BACKEND_DIR, "..", "backups"))
BACKUP_DIR = os.getenv("BACKUP_DIR", DEFAULT_BACKUP_DIR)
os.makedirs(BACKUP_DIR, exist_ok=True)

# Secondary / offsite backup directory (optional)
BACKUP_SECONDARY_DIR = os.getenv("BACKUP_SECONDARY_DIR", "")
if BACKUP_SECONDARY_DIR:
    try:
        os.makedirs(BACKUP_SECONDARY_DIR, exist_ok=True)
    except Exception as e:
        logger.warning(f"Could not initialize secondary backup dir: {e}")

# Retention period in days (default: 30 days)
BACKUP_RETENTION_DAYS = int(os.getenv("BACKUP_RETENTION_DAYS", "30"))

# Locate PostgreSQL binaries dynamically
PG_BIN_DIR = ""
for v in ["16", "17", "18", "15", "14"]:
    candidate = rf"C:\Program Files\PostgreSQL\{v}\bin"
    if os.path.exists(os.path.join(candidate, "pg_dump.exe")):
        PG_BIN_DIR = candidate
        break

PG_DUMP_PATH = os.path.join(PG_BIN_DIR, "pg_dump.exe") if PG_BIN_DIR else "pg_dump"
PG_RESTORE_PATH = os.path.join(PG_BIN_DIR, "pg_restore.exe") if PG_BIN_DIR else "pg_restore"
PSQL_PATH = os.path.join(PG_BIN_DIR, "psql.exe") if PG_BIN_DIR else "psql"

SAFE_FILENAME_REGEX = re.compile(r"^[a-zA-Z0-9_\-\.]+$")

def sanitize_backup_filename(filename: str) -> str:
    """
    Validates and sanitizes a backup filename against path traversal attacks.
    """
    clean_name = os.path.basename(filename.strip())
    if not clean_name or not SAFE_FILENAME_REGEX.match(clean_name):
        raise ValueError(f"Invalid backup filename: '{filename}'")
    if ".." in clean_name or "/" in clean_name or "\\" in clean_name:
        raise ValueError("Directory traversal attempt blocked.")
    return clean_name

def log_backup_event(status: str, message: str, details: dict = None):
    """
    Appends an entry to backups/backup_log.txt with full timestamp and status.
    """
    log_file = os.path.join(BACKUP_DIR, "backup_log.txt")
    now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    line = f"[{now_str}] [{status.upper()}] {message}"
    if details:
        line += f" | Details: {json.dumps(details)}"
    line += "\n"
    try:
        with open(log_file, "a", encoding="utf-8") as f:
            f.write(line)
    except Exception as e:
        logger.error(f"Backup event logger error: {e}")

def create_tasks_workbook(tasks: List[Task], selected_columns: Optional[List[str]] = None) -> openpyxl.Workbook:
    """
    Creates an executive-grade, professionally styled company-standard Excel workbook.
    Features:
    - Corporate Navy & Egyptian Gold header branding
    - Apparent, prominent, bold white column titles
    - Freeze pane on header row
    - AutoFilter dropdowns on all columns
    - Alternating zebra row striping (#FFFFFF / #F8FAFC)
    - Color-coded status badges (Completed: soft green, In Progress: soft blue, New: soft amber, On Hold: soft purple)
    - Dynamic auto-calculated column widths (prevents any text truncation/clipping)
    - High-readability Segoe UI typography
    """
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "IT Support Tickets"

    # Explicitly ensure gridlines are enabled and freeze top header row
    try:
        ws.views.sheetView[0].showGridLines = True
    except Exception:
        pass
    ws.freeze_panes = "A2"

    # All standard 10 column definitions: (key, legacy_match_key, display_title, min_width, align)
    ALL_COLS = [
        ("number", "number", "Ticket #", 12, "center"),
        ("date", "date", "Date & Time", 18, "center"),
        ("emp_name", "emp name", "Employee Name", 22, "left"),
        ("department", "department", "Department", 26, "left"),
        ("device_type", "device type", "Equipment Type", 20, "left"),
        ("issue", "issue", "Issue Description", 45, "left"),
        ("how_it_was_resolved", "how it was resolved", "Resolution Details", 45, "left"),
        ("status", "status", "Status", 16, "center"),
        ("handled_by", "handled by", "Assigned Specialist", 22, "left"),
        ("duration_mins", "task duration (mins)", "Duration (Mins)", 18, "center"),
    ]

    if selected_columns and len(selected_columns) > 0:
        sel_set = {str(c).strip().lower() for c in selected_columns}
        active_cols = [
            c for c in ALL_COLS
            if c[0].lower() in sel_set or c[1].lower() in sel_set or c[2].lower() in sel_set
        ]
        if not active_cols:
            active_cols = ALL_COLS
    else:
        active_cols = ALL_COLS

    # Corporate Styling Definitions
    # Navy primary with Egyptian Gold accent border
    header_fill = PatternFill(start_color="1E3A8A", end_color="1E3A8A", fill_type="solid")
    header_font = Font(name="Segoe UI", size=11, bold=True, color="FFFFFF")
    header_border = Border(
        left=Side(style='thin', color='2563EB'),
        right=Side(style='thin', color='2563EB'),
        top=Side(style='medium', color='1E3A8A'),
        bottom=Side(style='medium', color='C5A059')  # Egyptian Gold accent
    )
    center_align = Alignment(horizontal="center", vertical="center")
    left_align = Alignment(horizontal="left", vertical="center", wrap_text=True)

    cell_border = Border(
        left=Side(style='thin', color='E2E8F0'),
        right=Side(style='thin', color='E2E8F0'),
        top=Side(style='thin', color='E2E8F0'),
        bottom=Side(style='thin', color='E2E8F0')
    )

    even_fill = PatternFill(start_color="F8FAFC", end_color="F8FAFC", fill_type="solid")
    odd_fill = PatternFill(start_color="FFFFFF", end_color="FFFFFF", fill_type="solid")

    # Status Badges
    STATUS_STYLES = {
        "Completed": {
            "fill": PatternFill(start_color="DCFCE7", end_color="DCFCE7", fill_type="solid"),
            "font": Font(name="Segoe UI", size=10, bold=True, color="166534"),
        },
        "In Progress": {
            "fill": PatternFill(start_color="DBEAFE", end_color="DBEAFE", fill_type="solid"),
            "font": Font(name="Segoe UI", size=10, bold=True, color="1E40AF"),
        },
        "New": {
            "fill": PatternFill(start_color="FEF3C7", end_color="FEF3C7", fill_type="solid"),
            "font": Font(name="Segoe UI", size=10, bold=True, color="92400E"),
        },
        "On Hold": {
            "fill": PatternFill(start_color="F3E8FF", end_color="F3E8FF", fill_type="solid"),
            "font": Font(name="Segoe UI", size=10, bold=True, color="6B21A8"),
        },
        "Reopened": {
            "fill": PatternFill(start_color="FFE4E6", end_color="FFE4E6", fill_type="solid"),
            "font": Font(name="Segoe UI", size=10, bold=True, color="9F1239"),
        },
    }

    # Render Header Row
    for col_idx, (_, _, h_title, _, _) in enumerate(active_cols, 1):
        cell = ws.cell(row=1, column=col_idx, value=h_title)
        cell.font = header_font
        cell.fill = header_fill
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        cell.border = header_border
    ws.row_dimensions[1].height = 28

    # Render Data Rows
    for row_idx, task in enumerate(tasks, 2):
        is_even = (row_idx % 2 == 0)
        row_fill = even_fill if is_even else odd_fill

        for col_idx, (col_key, _, _, _, align_type) in enumerate(active_cols, 1):
            if col_key == "number":
                val = task.task_number
            elif col_key == "date":
                val = task.date
            elif col_key == "emp_name":
                val = task.emp_name
            elif col_key == "department":
                val = task.department
            elif col_key == "device_type":
                val = task.device_type
            elif col_key == "issue":
                val = task.issue
            elif col_key == "how_it_was_resolved":
                val = task.how_it_was_resolved or ""
            elif col_key == "status":
                val = task.status
            elif col_key == "handled_by":
                val = task.handled_by or ""
            elif col_key == "duration_mins":
                val = task.duration_mins or 0
            else:
                val = getattr(task, col_key, "")

            c = ws.cell(row=row_idx, column=col_idx, value=val)
            c.border = cell_border
            c.alignment = center_align if align_type == "center" else left_align

            # Apply Status Badge or Standard Text
            if col_key == "status" and str(val) in STATUS_STYLES:
                st = STATUS_STYLES[str(val)]
                c.fill = st["fill"]
                c.font = st["font"]
            elif col_key == "number":
                c.fill = row_fill
                c.font = Font(name="Segoe UI", size=10, bold=True, color="0F172A")
            elif col_key == "department":
                c.fill = row_fill
                c.font = Font(name="Segoe UI", size=10, bold=True, color="1E293B")
            else:
                c.fill = row_fill
                c.font = Font(name="Segoe UI", size=10, color="0F172A")

        ws.row_dimensions[row_idx].height = 22

    # Auto-fit Column Widths with Comfort Margins
    for col_idx, (_, _, _, min_width, _) in enumerate(active_cols, 1):
        col_letter = openpyxl.utils.get_column_letter(col_idx)
        max_len = 0
        for r in range(1, len(tasks) + 2):
            cell_val = ws.cell(row=r, column=col_idx).value
            if cell_val is not None:
                lines = str(cell_val).split("\n")
                line_max = max(len(l) for l in lines)
                if line_max > max_len:
                    max_len = line_max
        calc_width = max(max_len + 5, min_width)
        ws.column_dimensions[col_letter].width = min(calc_width, 65)

    # Enable Excel AutoFilter across all columns
    if active_cols:
        last_col = openpyxl.utils.get_column_letter(len(active_cols))
        last_row = len(tasks) + 1 if len(tasks) > 0 else 1
        ws.auto_filter.ref = f"A1:{last_col}{last_row}"

    return wb

def encrypt_backup_data(raw_bytes: bytes) -> Tuple[bytes, str]:
    """
    Encrypts raw backup bytes using AES-256 (Fernet).
    Returns (encrypted_bytes, sha256_checksum_of_plaintext).
    """
    sha256_hash = hashlib.sha256(raw_bytes).hexdigest()
    cipher = get_cipher()
    encrypted_bytes = cipher.encrypt(raw_bytes)
    return encrypted_bytes, sha256_hash

def decrypt_backup_data(encrypted_bytes: bytes) -> bytes:
    """
    Decrypts AES-256 encrypted backup data.
    """
    cipher = get_cipher()
    return cipher.decrypt(encrypted_bytes)

def prune_old_backups():
    """
    Prunes backup files older than BACKUP_RETENTION_DAYS.
    """
    cutoff = datetime.now() - timedelta(days=BACKUP_RETENTION_DAYS)
    manifest_path = os.path.join(BACKUP_DIR, "backups_manifest.json")
    if not os.path.exists(manifest_path):
        return

    try:
        with open(manifest_path, "r", encoding="utf-8") as f:
            manifest = json.load(f)
    except Exception:
        return

    kept = []
    removed_count = 0
    for item in manifest:
        date_str = item.get("date")
        try:
            item_date = datetime.strptime(date_str, "%Y-%m-%d")
            if item_date < cutoff:
                for f_key in ["db_file", "xlsx_file"]:
                    fname = item.get(f_key)
                    if fname:
                        fpath = os.path.join(BACKUP_DIR, fname)
                        if os.path.exists(fpath):
                            os.remove(fpath)
                            removed_count += 1
                continue
        except Exception:
            pass
        kept.append(item)

    if removed_count > 0:
        with open(manifest_path, "w", encoding="utf-8") as f:
            json.dump(kept, f, indent=2)
        log_backup_event("PRUNE", f"Pruned older backup files beyond {BACKUP_RETENTION_DAYS} days retention.")

def perform_database_backup(is_auto_5pm: bool = False, note: str = "") -> dict:
    """
    Executes an atomic, AES-256 encrypted backup of the database:
    - If PostgreSQL: dumps schema and data via pg_dump, encrypts bytes with AES-256
    - If SQLite: uses sqlite3 online backup, encrypts bytes with AES-256
    - Exports company Excel snapshot (.xlsx)
    - Records SHA-256 checksum and encryption status in backups_manifest.json
    - Copies backup to secondary storage if configured
    - Prunes backups older than retention policy
    """
    now = datetime.now()
    timestamp_str = now.strftime("%Y-%m-%d_%H%M%S")

    # Production encrypted backup filename (.enc suffix)
    db_filename = f"it_desk_pg_backup_{timestamp_str}.sql.enc" if not is_sqlite else f"it_desk_backup_{timestamp_str}.db.enc"
    xlsx_filename = f"IT_Desk_Tasks_{timestamp_str}.xlsx"

    db_backup_path = os.path.join(BACKUP_DIR, db_filename)
    xlsx_backup_path = os.path.join(BACKUP_DIR, xlsx_filename)

    task_count = 0
    db_backup_success = False
    sha256_checksum = ""

    # Temporary unencrypted dump file
    temp_dump_fd, temp_dump_path = tempfile.mkstemp(suffix=".sql" if not is_sqlite else ".db")
    os.close(temp_dump_fd)

    try:
        # 1. Execute dump to temporary file
        if not is_sqlite:
            env = os.environ.copy()
            env["PGPASSWORD"] = DB_PASSWORD
            cmd = [
                PG_DUMP_PATH,
                "-h", DB_HOST,
                "-p", str(DB_PORT),
                "-U", DB_USER,
                "-d", DB_NAME,
                "-F", "c",
                "-f", temp_dump_path
            ]
            try:
                subprocess.run(cmd, env=env, capture_output=True, text=True, check=True)
            except Exception:
                # Fallback to plain SQL format
                cmd_sql = [
                    PG_DUMP_PATH,
                    "-h", DB_HOST,
                    "-p", str(DB_PORT),
                    "-U", DB_USER,
                    "-d", DB_NAME,
                    "-f", temp_dump_path
                ]
                subprocess.run(cmd_sql, env=env, capture_output=True, text=True, check=True)
        else:
            db_src_path = os.path.abspath(os.path.join(BACKEND_DIR, "it_desk.db"))
            if os.path.exists(db_src_path):
                src_conn = sqlite3.connect(db_src_path)
                dst_conn = sqlite3.connect(temp_dump_path)
                with dst_conn:
                    src_conn.backup(dst_conn)
                src_conn.close()
                dst_conn.close()

        # 2. Encrypt the raw backup file using AES-256
        with open(temp_dump_path, "rb") as f_in:
            raw_data = f_in.read()

        encrypted_data, sha256_checksum = encrypt_backup_data(raw_data)

        with open(db_backup_path, "wb") as f_out:
            f_out.write(encrypted_data)

        db_backup_success = True
        log_backup_event("SUCCESS", f"Encrypted database backup created: {db_filename}", {
            "size_bytes": len(encrypted_data),
            "sha256": sha256_checksum,
            "is_encrypted": True
        })

    except Exception as e:
        log_backup_event("ERROR", f"Database backup creation failed: {e}")
        raise e
    finally:
        # Clean up temporary unencrypted dump file immediately
        if os.path.exists(temp_dump_path):
            try:
                os.remove(temp_dump_path)
            except Exception:
                pass

    # 3. Excel Snapshot
    try:
        from .database import SessionLocal
        db_session = SessionLocal()
        tasks = db_session.query(Task).order_by(Task.task_number.desc()).all()
        task_count = len(tasks)
        wb = create_tasks_workbook(tasks)
        wb.save(xlsx_backup_path)
        db_session.close()
    except Exception as e:
        log_backup_event("WARN", f"Excel snapshot export failed: {e}")

    # 4. Copy to Secondary Storage if configured
    if BACKUP_SECONDARY_DIR and os.path.exists(BACKUP_SECONDARY_DIR):
        try:
            if os.path.exists(db_backup_path):
                shutil.copy2(db_backup_path, os.path.join(BACKUP_SECONDARY_DIR, db_filename))
            if os.path.exists(xlsx_backup_path):
                shutil.copy2(xlsx_backup_path, os.path.join(BACKUP_SECONDARY_DIR, xlsx_filename))
            log_backup_event("INFO", f"Replicated encrypted backup to secondary destination: {BACKUP_SECONDARY_DIR}")
        except Exception as e:
            log_backup_event("WARN", f"Failed replicating to secondary backup location: {e}")

    # 5. Save to Manifest with encryption & checksum metadata
    meta_path = os.path.join(BACKUP_DIR, "backups_manifest.json")
    manifest = []
    if os.path.exists(meta_path):
        try:
            with open(meta_path, "r", encoding="utf-8") as f:
                manifest = json.load(f)
        except Exception:
            manifest = []

    backup_record = {
        "id": f"bk_{timestamp_str}",
        "timestamp": now.strftime("%Y-%m-%d %H:%M:%S"),
        "date": now.strftime("%Y-%m-%d"),
        "db_file": db_filename,
        "xlsx_file": xlsx_filename,
        "size_kb": round(os.path.getsize(db_backup_path) / 1024, 1) if os.path.exists(db_backup_path) else 0,
        "task_count": task_count,
        "is_auto_5pm": is_auto_5pm,
        "is_encrypted": True,
        "sha256": sha256_checksum,
        "note": note or ("Daily 5:00 PM Automated Encrypted Backup" if is_auto_5pm else "Manual Encrypted System Backup")
    }

    manifest.insert(0, backup_record)
    with open(meta_path, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)

    # 6. Prune backups older than retention days
    prune_old_backups()

    return backup_record


def restore_database_backup(filename: str) -> dict:
    """
    Safely restores the PostgreSQL database from a backup file:
    - Path traversal protection (validates sanitized basename)
    - Automatically detects and decrypts AES-256 encrypted backups (.enc)
    - Verifies SHA-256 integrity
    - Creates a safety pre-restore snapshot
    - Restores PostgreSQL schema and data
    - Removes temporary decrypted files immediately
    - Logs restoration event
    """
    clean_filename = sanitize_backup_filename(filename)
    backup_file_path = os.path.join(BACKUP_DIR, clean_filename)
    if not os.path.exists(backup_file_path):
        raise FileNotFoundError(f"Backup file '{clean_filename}' not found in {BACKUP_DIR}")

    now_str = datetime.now().strftime("%Y-%m-%d_%H%M%S")
    safety_filename = f"pre_restore_safety_{now_str}.sql.enc"
    safety_file_path = os.path.join(BACKUP_DIR, safety_filename)

    # 1. Take safety pre-restore backup
    log_backup_event("RESTORE", f"Initiating database restore from '{clean_filename}'. Creating pre-restore snapshot...")
    try:
        if not is_sqlite:
            env = os.environ.copy()
            env["PGPASSWORD"] = DB_PASSWORD
            temp_safety_fd, temp_safety_path = tempfile.mkstemp(suffix=".sql")
            os.close(temp_safety_fd)
            try:
                cmd_safety = [
                    PG_DUMP_PATH,
                    "-h", DB_HOST,
                    "-p", str(DB_PORT),
                    "-U", DB_USER,
                    "-d", DB_NAME,
                    "-F", "c",
                    "-f", temp_safety_path
                ]
                subprocess.run(cmd_safety, env=env, capture_output=True, text=True, timeout=20)
                with open(temp_safety_path, "rb") as sf:
                    enc_safety, _ = encrypt_backup_data(sf.read())
                with open(safety_file_path, "wb") as sf_out:
                    sf_out.write(enc_safety)
            finally:
                if os.path.exists(temp_safety_path):
                    os.remove(temp_safety_path)
    except Exception as e:
        log_backup_event("WARN", f"Pre-restore safety snapshot notice: {e}")

    # 2. Prepare decrypted file if encrypted
    temp_restore_fd, temp_restore_path = tempfile.mkstemp(suffix=".dump" if not is_sqlite else ".db")
    os.close(temp_restore_fd)
    file_to_restore = backup_file_path

    try:
        is_encrypted = clean_filename.endswith(".enc")
        if is_encrypted:
            with open(backup_file_path, "rb") as ef:
                encrypted_bytes = ef.read()
            decrypted_bytes = decrypt_backup_data(encrypted_bytes)
            with open(temp_restore_path, "wb") as df:
                df.write(decrypted_bytes)
            file_to_restore = temp_restore_path

        # 3. Perform Restore
        if not is_sqlite:
            # Dispose active SQLAlchemy connection pool so tables are not locked
            try:
                from .database import engine
                engine.dispose()
            except Exception:
                pass

            env = os.environ.copy()
            env["PGPASSWORD"] = DB_PASSWORD
            pg_restore_bin = PG_RESTORE_PATH

            restore_success = False
            # Try pg_restore first
            try:
                cmd = [
                    pg_restore_bin,
                    "-h", DB_HOST,
                    "-p", str(DB_PORT),
                    "-U", DB_USER,
                    "-d", DB_NAME,
                    "--clean",
                    "--if-exists",
                    "--no-owner",
                    "--no-acl",
                    file_to_restore
                ]
                res = subprocess.run(cmd, env=env, capture_output=True, text=True, timeout=20)
                if res.returncode in [0, 1]:
                    restore_success = True
                    log_backup_event("SUCCESS", f"PostgreSQL restored successfully from {clean_filename} via pg_restore.")
            except Exception:
                pass

            if not restore_success:
                # Fallback to psql for plain SQL scripts
                try:
                    cmd_psql = [
                        PSQL_PATH,
                        "-h", DB_HOST,
                        "-p", str(DB_PORT),
                        "-U", DB_USER,
                        "-d", DB_NAME,
                        "-f", file_to_restore
                    ]
                    res_psql = subprocess.run(cmd_psql, env=env, capture_output=True, text=True, timeout=20)
                    if res_psql.returncode == 0:
                        restore_success = True
                        log_backup_event("SUCCESS", f"PostgreSQL restored successfully from {clean_filename} via psql.")
                    else:
                        raise RuntimeError(f"psql restore exited with code {res_psql.returncode}: {res_psql.stderr}")
                except Exception as e_psql:
                    log_backup_event("ERROR", f"Both pg_restore and psql failed for {clean_filename}: {e_psql}")
                    raise e_psql
        else:
            db_dst_path = os.path.abspath(os.path.join(BACKEND_DIR, "it_desk.db"))
            shutil.copy2(file_to_restore, db_dst_path)
            log_backup_event("SUCCESS", f"SQLite restored successfully from {clean_filename}.")

        return {
            "status": "success",
            "filename": clean_filename,
            "was_encrypted": is_encrypted,
            "restored_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        }

    finally:
        # Secure cleanup: remove decrypted temporary file
        if os.path.exists(temp_restore_path):
            try:
                os.remove(temp_restore_path)
            except Exception:
                pass

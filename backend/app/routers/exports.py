import io
import csv
import uuid
from datetime import datetime
from typing import Optional, Dict, Any

from fastapi import APIRouter, Depends, HTTPException, Query, UploadFile, File, Request, Response
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session
from sqlalchemy import func, or_
import openpyxl

from ..database import get_db
from ..models import Task, Department
from ..ticket_service import generate_intelligent_ticket_code
from ..backup_service import create_tasks_workbook
from ..core.security import get_current_user, get_current_admin_user, log_security_event
from ..core.websocket_manager import manager

router = APIRouter(tags=["exports"])

# ----------------- EXCEL & CSV EXPORT & IMPORT -----------------

def _parse_export_datetime(raw: Optional[str], is_end_of_bound: bool = False) -> Optional[datetime]:
    """Parses ISO or space-separated date/time strings for export filtering."""
    if not raw or not raw.strip():
        return None
    val = raw.strip()
    if len(val) >= 19 and val[10] in ("T", " "):
        val = val[:19]
    formats = ("%Y-%m-%dT%H:%M:%S", "%Y-%m-%d %H:%M:%S", "%Y-%m-%dT%H:%M", "%Y-%m-%d %H:%M", "%Y-%m-%d")
    for fmt in formats:
        try:
            dt = datetime.strptime(val, fmt)
            if is_end_of_bound:
                if fmt == "%Y-%m-%d":
                    dt = dt.replace(hour=23, minute=59, second=59, microsecond=999999)
                elif fmt in ("%Y-%m-%dT%H:%M", "%Y-%m-%d %H:%M"):
                    dt = dt.replace(second=59, microsecond=999999)
            return dt
        except ValueError:
            continue
    return None


def _get_filtered_export_tasks(
    db: Session,
    department: Optional[str] = None,
    device: Optional[str] = None,
    device_type: Optional[str] = None,
    employee: Optional[str] = None,
    handled_by: Optional[str] = None,
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
):
    query = db.query(Task)
    if department and department.strip() and department.strip().lower() != "all":
        query = query.filter(func.lower(Task.department) == department.strip().lower())
    dev_target = device or device_type
    if dev_target and dev_target.strip() and dev_target.strip().lower() != "all":
        val = dev_target.strip().lower()
        query = query.filter(or_(
            func.lower(Task.device_type) == val,
            func.lower(Task.device_name) == val
        ))
    if employee and employee.strip() and employee.strip().lower() != "all":
        query = query.filter(func.lower(Task.emp_name) == employee.strip().lower())
    if handled_by and handled_by.strip() and handled_by.strip().lower() != "all":
        query = query.filter(func.lower(Task.handled_by) == handled_by.strip().lower())

    tasks = query.order_by(Task.task_number.asc()).all()
    from_dt = _parse_export_datetime(date_from, is_end_of_bound=False)
    to_dt = _parse_export_datetime(date_to, is_end_of_bound=True)
    if from_dt is not None or to_dt is not None:
        filtered = []
        for task in tasks:
            task_dt = _parse_export_datetime(task.date or task.created_at, is_end_of_bound=False)
            if task_dt is None:
                continue
            if from_dt is not None and task_dt < from_dt:
                continue
            if to_dt is not None and task_dt > to_dt:
                continue
            filtered.append(task)
        return filtered
    return tasks


@router.get("/api/export/csv")
def export_csv(
    request: Request,
    token: Optional[str] = Query(None),
    columns: Optional[str] = Query(None),
    department: Optional[str] = Query(None),
    device: Optional[str] = Query(None),
    device_type: Optional[str] = Query(None),
    employee: Optional[str] = Query(None),
    handled_by: Optional[str] = Query(None),
    date_from: Optional[str] = Query(None),
    date_to: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: Dict[str, Any] = Depends(get_current_user)
):
    """
    Exports all tasks into the company-standard CSV file matching the 10 columns or selected columns.
    Encoded with UTF-8-SIG (UTF-8 with BOM) to guarantee perfect rendering in Excel.
    Supports filtering by department, device, employee, handled_by, and date/time range.
    """
    ALL_COLS = [
        ("number", "number", "Ticket #"),
        ("date", "date", "Date & Time"),
        ("emp_name", "emp name", "Employee Name"),
        ("department", "department", "Department"),
        ("device_type", "device type", "Equipment Type"),
        ("issue", "issue", "Issue Description"),
        ("how_it_was_resolved", "how it was resolved", "Resolution Details"),
        ("status", "status", "Status"),
        ("handled_by", "handled by", "Assigned Specialist"),
        ("duration_mins", "task duration (mins)", "Duration (Mins)"),
    ]

    if columns:
        sel_set = {str(c).strip().lower() for c in columns.split(",")}
        active_cols = [
            c for c in ALL_COLS 
            if c[0].lower() in sel_set or c[1].lower() in sel_set or c[2].lower() in sel_set
        ]
        if not active_cols:
            active_cols = ALL_COLS
    else:
        active_cols = ALL_COLS

    tasks = _get_filtered_export_tasks(
        db,
        department=department,
        device=device,
        device_type=device_type,
        employee=employee,
        handled_by=handled_by,
        date_from=date_from,
        date_to=date_to,
    )
    output = io.StringIO()
    writer = csv.writer(output, quoting=csv.QUOTE_MINIMAL, lineterminator="\r\n")
    writer.writerow([c[2] for c in active_cols])

    for task in tasks:
        row_vals = []
        for col_item in active_cols:
            col_key = col_item[0]
            if col_key == "number":
                row_vals.append(task.task_number)
            elif col_key == "date":
                row_vals.append(task.date)
            elif col_key == "emp_name":
                row_vals.append(task.emp_name)
            elif col_key == "department":
                row_vals.append(task.department)
            elif col_key == "device_type":
                row_vals.append(task.device_type)
            elif col_key == "issue":
                row_vals.append(task.issue)
            elif col_key == "how_it_was_resolved":
                row_vals.append(task.how_it_was_resolved or "")
            elif col_key == "status":
                row_vals.append(task.status)
            elif col_key == "handled_by":
                row_vals.append(task.handled_by or "")
            elif col_key == "duration_mins":
                row_vals.append(task.duration_mins or 0)
            else:
                row_vals.append(getattr(task, col_key, ""))
        writer.writerow(row_vals)

    csv_bytes = output.getvalue().encode("utf-8-sig")
    filename = f"IT_Desk_Tasks_{datetime.now().strftime('%Y%m%d')}.csv"
    log_security_event(
        db, "CSV_EXPORT", "Low",
        user_id=current_user.get("user_id"),
        username=current_user.get("username"),
        details=f"Exported {len(tasks)} tasks to CSV",
        ip_address=request.client.host if request.client else None
    )
    return Response(
        content=csv_bytes,
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": f"attachment; filename={filename}",
            "X-Date-Filter-Applied": "1",
        }
    )


@router.get("/api/export/excel")
def export_excel(
    request: Request,
    token: Optional[str] = Query(None),
    columns: Optional[str] = Query(None),
    department: Optional[str] = Query(None),
    device: Optional[str] = Query(None),
    device_type: Optional[str] = Query(None),
    employee: Optional[str] = Query(None),
    handled_by: Optional[str] = Query(None),
    date_from: Optional[str] = Query(None),
    date_to: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: Dict[str, Any] = Depends(get_current_user)
):
    tasks = _get_filtered_export_tasks(
        db,
        department=department,
        device=device,
        device_type=device_type,
        employee=employee,
        handled_by=handled_by,
        date_from=date_from,
        date_to=date_to,
    )
    col_list = [c.strip() for c in columns.split(",")] if columns else None
    wb = create_tasks_workbook(tasks, selected_columns=col_list)

    output = io.BytesIO()
    wb.save(output)
    output.seek(0)

    filename = f"IT_Desk_Tasks_{datetime.now().strftime('%Y%m%d')}.xlsx"
    log_security_event(
        db, "EXCEL_EXPORT", "Low",
        user_id=current_user.get("user_id"),
        username=current_user.get("username"),
        details=f"Exported {len(tasks)} tasks to Excel",
        ip_address=request.client.host if request.client else None
    )
    return StreamingResponse(
        output,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={
            "Content-Disposition": f"attachment; filename={filename}",
            "X-Date-Filter-Applied": "1",
        }
    )


@router.post("/api/import/excel")
async def import_excel(
    request: Request,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: Dict[str, Any] = Depends(get_current_admin_user)
):
    fname = (file.filename or "").lower()
    if not fname.endswith((".xlsx", ".xls", ".csv", ".txt")):
        raise HTTPException(status_code=400, detail="Only Excel (.xlsx, .xls) or CSV (.csv, .txt) files are allowed.")

    contents = await file.read()
    rows = []
    if fname.endswith((".csv", ".txt")):
        try:
            text_data = contents.decode("utf-8-sig")
        except UnicodeDecodeError:
            text_data = contents.decode("latin-1")
        rows = [tuple(row) for row in csv.reader(io.StringIO(text_data))]
    else:
        try:
            wb = openpyxl.load_workbook(io.BytesIO(contents))
        except Exception as e:
            raise HTTPException(status_code=400, detail=f"Invalid Excel file: {str(e)}")
        ws = wb.active
        rows = list(ws.iter_rows(values_only=True))

    imported_count = 0
    if len(rows) < 2:
        return {"imported_count": 0, "message": "No data found"}

    for r in rows[1:]:
        if not r or len(r) < 6:
            continue
        task_num = int(r[0]) if r[0] else None
        if not task_num:
            max_num = db.query(func.max(Task.task_number)).scalar() or 1000
            task_num = max_num + 1

        existing = db.query(Task).filter(Task.task_number == task_num).first()
        if existing:
            continue

        date_val = str(r[1]) if len(r) > 1 and r[1] else datetime.now().strftime("%Y-%m-%d %H:%M")
        emp_name = str(r[2]) if len(r) > 2 and r[2] else "Employee"
        dept = str(r[3]) if len(r) > 3 and r[3] else "General"
        dev_type = str(r[4]) if len(r) > 4 and r[4] else "Desktop PC"
        issue = str(r[5]) if len(r) > 5 and r[5] else "Imported Issue"
        resolved = str(r[6]) if len(r) > 6 and r[6] else ""
        status = str(r[7]) if len(r) > 7 and r[7] else ("Completed" if resolved else "New")
        handled_by = str(r[8]) if len(r) > 8 and r[8] else None
        duration_mins = int(r[9]) if len(r) > 9 and r[9] else 0

        dept_obj = db.query(Department).filter(func.lower(Department.name) == dept.lower()).first()

        t = Task(
            id=str(uuid.uuid4()),
            task_number=task_num,
            ticket_code=generate_intelligent_ticket_code(db, dept, device_type=dev_type),
            date=date_val,
            created_at=date_val + ":00" if len(date_val) == 16 else date_val,
            emp_name=emp_name,
            affected_emp_name=emp_name,
            department=dept,
            department_id=dept_obj.id if dept_obj else None,
            device_type=dev_type,
            issue=issue,
            how_it_was_resolved=resolved,
            status=status,
            handled_by=handled_by,
            duration_mins=duration_mins,
            total_duration_seconds=duration_mins * 60,
            actual_working_seconds=duration_mins * 60,
            priority="Medium",
            created_by=current_user.get("username", "Excel Import"),
            source="Excel Import"
        )
        db.add(t)
        imported_count += 1

    db.commit()
    log_security_event(
        db, "EXCEL_IMPORT", "Medium",
        user_id=current_user.get("user_id"),
        username=current_user.get("username"),
        details=f"Admin imported {imported_count} tasks from {file.filename}",
        ip_address=request.client.host if request.client else None
    )
    await manager.broadcast("tasks.imported", {"count": imported_count})
    return {"imported_count": imported_count, "message": f"Successfully imported {imported_count} tasks"}


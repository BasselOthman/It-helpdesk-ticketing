import uuid
from datetime import datetime
from typing import List, Optional, Dict, Any

from fastapi import APIRouter, Depends, HTTPException, Request, Query
from sqlalchemy.orm import Session
from sqlalchemy import desc, func, or_

from ..database import get_db
from ..models import (
    Department, 
    DepartmentStaff, 
    DeviceAsset, 
    Employee, 
    Task,
    UserAccount,
    UserSessionRecord
)
from ..schemas import (
    DepartmentItem,
    DepartmentStaffOut,
    DepartmentStaffCreate,
    DeviceAssetOut,
    DeviceAssetCreate,
    TaskOut,
    EmployeeOut,
    MacMappingRequest,
    UserStatusUpdateRequest
)
from ..core.security import (
    get_current_user,
    get_current_it_staff,
    get_current_admin_user,
    log_security_event
)
from ..core.websocket_manager import manager

router = APIRouter(tags=["organization"])


@router.get("/api/departments", response_model=List[DepartmentItem])
def get_departments(include_inactive: bool = Query(False), db: Session = Depends(get_db)):
    """
    Returns official company departments.
    By default returns active departments. Set include_inactive=True to return all.
    """
    q = db.query(Department)
    if not include_inactive:
        q = q.filter(or_(Department.is_active == True, Department.is_active == None))
    return q.order_by(Department.name).all()


@router.put("/api/departments/{dept_id}/status", response_model=DepartmentItem)
def update_department_status(
    dept_id: str,
    req: UserStatusUpdateRequest,
    db: Session = Depends(get_db),
    current_user: Dict[str, Any] = Depends(get_current_admin_user)
):
    """
    Admin-only: Activate or deactivate a department.
    Deactivating hides the department from new ticket forms while preserving all historical references.
    """
    dept = db.query(Department).filter(or_(Department.id == dept_id, Department.code == dept_id, func.lower(Department.name) == dept_id.lower())).first()
    if not dept:
        raise HTTPException(status_code=404, detail="Department not found.")
    
    dept.is_active = req.is_active
    db.commit()
    db.refresh(dept)

    log_security_event(
        db, "DEPARTMENT_STATUS_CHANGED", "Medium",
        user_id=current_user.get("user_id"),
        username=current_user.get("username"),
        resource_type="department",
        resource_id=dept.id,
        action="update_department_status",
        details=f"Admin set department '{dept.name}' active status to {req.is_active}"
    )

    return dept


@router.delete("/api/departments/{dept_id}")
def delete_department_endpoint(
    dept_id: str,
    db: Session = Depends(get_db),
    current_user: Dict[str, Any] = Depends(get_current_admin_user)
):
    """
    Admin-only: Prevent deletion if any staff, devices, or tickets reference this department.
    """
    dept = db.query(Department).filter(or_(Department.id == dept_id, Department.code == dept_id, func.lower(Department.name) == dept_id.lower())).first()
    if not dept:
        raise HTTPException(status_code=404, detail="Department not found.")

    # Check dependencies
    has_staff = db.query(DepartmentStaff).filter(
        or_(DepartmentStaff.department_id == dept.id, func.lower(DepartmentStaff.department) == dept.name.lower())
    ).count() > 0

    has_devices = db.query(DeviceAsset).filter(
        or_(DeviceAsset.department_id == dept.id, func.lower(DeviceAsset.department) == dept.name.lower())
    ).count() > 0

    has_tasks = db.query(Task).filter(
        or_(Task.department_id == dept.id, func.lower(Task.department) == dept.name.lower())
    ).count() > 0

    if has_staff or has_devices or has_tasks:
        raise HTTPException(
            status_code=400,
            detail=f"Cannot delete department '{dept.name}' because existing employees, devices, or historical tickets reference it. Deactivate the department instead using PUT /api/departments/{dept.id}/status to preserve historical records."
        )

    dept_name = dept.name
    db.delete(dept)
    db.commit()

    log_security_event(
        db, "DEPARTMENT_DELETED", "High",
        user_id=current_user.get("user_id"),
        username=current_user.get("username"),
        resource_type="department",
        resource_id=dept_id,
        action="delete_department",
        details=f"Admin deleted unreferenced department '{dept_name}'"
    )

    return {"status": "success", "message": f"Department '{dept_name}' has been deleted."}


@router.put("/api/employees/{emp_id}/status", response_model=EmployeeOut)
def update_employee_status(
    emp_id: str,
    req: UserStatusUpdateRequest,
    db: Session = Depends(get_db),
    current_user: Dict[str, Any] = Depends(get_current_admin_user)
):
    """
    Admin-only: Activate or deactivate an IT technician.
    Deactivating preserves their identity in historical tickets, resolutions, and audit records.
    Historical work is never automatically reassigned.
    """
    emp = db.query(Employee).filter(or_(Employee.id == emp_id, func.lower(Employee.name) == emp_id.lower())).first()
    if not emp:
        raise HTTPException(status_code=404, detail="Employee not found.")
    
    if emp.name.lower() == "admin" and not req.is_active:
        raise HTTPException(status_code=403, detail="The primary administrator account ('Admin') cannot be deactivated.")

    emp.is_active = req.is_active
    if not req.is_active:
        db.query(UserSessionRecord).filter(UserSessionRecord.employee_name == emp.name).update({"is_revoked": True})
        matching_user = db.query(UserAccount).filter(func.lower(UserAccount.full_name) == emp.name.lower()).first()
        if matching_user:
            matching_user.is_active = False
    else:
        matching_user = db.query(UserAccount).filter(func.lower(UserAccount.full_name) == emp.name.lower()).first()
        if matching_user:
            matching_user.is_active = True

    db.commit()
    db.refresh(emp)

    log_security_event(
        db, "TECHNICIAN_STATUS_CHANGED", "High",
        user_id=current_user.get("user_id"),
        username=current_user.get("username"),
        resource_type="employee",
        resource_id=emp.id,
        action="update_technician_status",
        details=f"Admin set technician '{emp.name}' active status to {req.is_active}. Historical assignments and work sessions preserved intact."
    )

    return emp


@router.get("/api/departments/{dept_name}/staff", response_model=List[DepartmentStaffOut])
def get_department_staff(dept_name: str, db: Session = Depends(get_db)):
    """
    Returns staff for a specific department (used for the dependent 2nd dropdown in login).
    """
    return db.query(DepartmentStaff).filter(
        func.lower(DepartmentStaff.department) == dept_name.lower().strip(),
        DepartmentStaff.is_active == True
    ).order_by(DepartmentStaff.name).all()


@router.get("/api/company-staff", response_model=List[DepartmentStaffOut])
def get_all_company_staff(include_inactive: bool = Query(False), db: Session = Depends(get_db)):
    """
    Returns company staff across all departments.
    By default returns active staff; pass include_inactive=true to include deactivated staff.
    """
    q = db.query(DepartmentStaff)
    if not include_inactive:
        q = q.filter(DepartmentStaff.is_active == True)
    return q.order_by(DepartmentStaff.department, DepartmentStaff.name).all()


@router.post("/api/company-staff", response_model=DepartmentStaffOut)
def add_company_staff(
    staff_in: DepartmentStaffCreate, 
    db: Session = Depends(get_db),
    current_user: Dict[str, Any] = Depends(get_current_admin_user)
):
    """
    Adds a new staff member to a department.
    """
    name_clean = staff_in.name.strip()
    dept_clean = staff_in.department.strip()
    existing = db.query(DepartmentStaff).filter(
        func.lower(DepartmentStaff.name) == name_clean.lower(),
        func.lower(DepartmentStaff.department) == dept_clean.lower()
    ).first()
    if existing:
        return existing
    
    dept_obj = db.query(Department).filter(func.lower(Department.name) == dept_clean.lower()).first()
    new_staff = DepartmentStaff(
        id=str(uuid.uuid4()),
        name=name_clean,
        department=dept_clean,
        department_id=dept_obj.id if dept_obj else None,
        title=staff_in.title.strip() if staff_in.title else "Employee",
        email=staff_in.email.strip() if staff_in.email else None,
        is_active=True,
        created_at=datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    )
    db.add(new_staff)
    db.commit()
    db.refresh(new_staff)
    return new_staff


# ----------------- PERMANENT DEVICE ASSETS INVENTORY -----------------

@router.get("/api/device-assets", response_model=List[DeviceAssetOut])
def get_device_assets(department: Optional[str] = None, db: Session = Depends(get_db)):
    """
    Returns company permanent device assets, optionally filtered by department.
    """
    q = db.query(DeviceAsset)
    if department:
        q = q.filter(func.lower(DeviceAsset.department) == department.strip().lower())
    return q.order_by(DeviceAsset.asset_id).all()


@router.get("/api/departments/{dept_name}/devices", response_model=List[DeviceAssetOut])
def get_devices_by_department(dept_name: str, db: Session = Depends(get_db)):
    """
    Returns registered permanent device assets for a department.
    """
    return db.query(DeviceAsset).filter(
        func.lower(DeviceAsset.department) == dept_name.strip().lower()
    ).order_by(DeviceAsset.asset_id).all()


@router.post("/api/device-assets", response_model=DeviceAssetOut)
def create_device_asset(
    asset_in: DeviceAssetCreate, 
    db: Session = Depends(get_db),
    current_user: Dict[str, Any] = Depends(get_current_it_staff)
):
    """
    Registers or updates a permanent device asset.
    """
    existing = db.query(DeviceAsset).filter(DeviceAsset.asset_id == asset_in.asset_id.strip()).first()
    if existing:
        existing.device_type = asset_in.device_type
        existing.brand_model = asset_in.brand_model
        existing.serial_number = asset_in.serial_number
        existing.assigned_employee = asset_in.assigned_employee
        existing.department = asset_in.department
        existing.location = asset_in.location
        existing.status = asset_in.status or "Active"
        if asset_in.device_name is not None:
            existing.device_name = asset_in.device_name.strip() if asset_in.device_name else None
        if asset_in.anydesk_id is not None:
            existing.anydesk_id = asset_in.anydesk_id.strip() if asset_in.anydesk_id else None
        if asset_in.remote_provider is not None:
            existing.remote_provider = asset_in.remote_provider.strip()
        db.commit()
        db.refresh(existing)
        return existing
    
    dept_obj = db.query(Department).filter(func.lower(Department.name) == (asset_in.department or "").strip().lower()).first()
    staff_obj = db.query(DepartmentStaff).filter(func.lower(DepartmentStaff.name) == (asset_in.assigned_employee or "").strip().lower()).first()

    new_asset = DeviceAsset(
        id=str(uuid.uuid4()),
        asset_id=asset_in.asset_id.strip(),
        device_type=asset_in.device_type.strip(),
        brand_model=asset_in.brand_model.strip() if asset_in.brand_model else None,
        serial_number=asset_in.serial_number.strip() if asset_in.serial_number else None,
        assigned_employee=asset_in.assigned_employee.strip() if asset_in.assigned_employee else None,
        assigned_employee_id=staff_obj.id if staff_obj else None,
        department=asset_in.department.strip() if asset_in.department else None,
        department_id=dept_obj.id if dept_obj else None,
        device_name=asset_in.device_name.strip() if asset_in.device_name else None,
        anydesk_id=asset_in.anydesk_id.strip() if asset_in.anydesk_id else None,
        remote_provider=asset_in.remote_provider.strip() if asset_in.remote_provider else "anydesk",
        location=asset_in.location.strip() if asset_in.location else None,
        status=asset_in.status or "Active",
        created_at=datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    )
    db.add(new_asset)
    db.commit()
    db.refresh(new_asset)
    return new_asset


@router.delete("/api/device-assets/{asset_id}")
def delete_device_asset(
    asset_id: str,
    db: Session = Depends(get_db),
    current_user: Dict[str, Any] = Depends(get_current_it_staff)
):
    """
    Deletes a permanent device asset from inventory.
    """
    asset = db.query(DeviceAsset).filter(
        or_(DeviceAsset.id == asset_id, DeviceAsset.asset_id == asset_id)
    ).first()
    if not asset:
        raise HTTPException(status_code=404, detail="Device asset not found")
    
    db.delete(asset)
    db.commit()
    return {"status": "success", "message": f"Asset {asset_id} deleted."}


@router.get("/api/device-assets/{asset_id}/history", response_model=List[TaskOut])
@router.get("/api/devices/{asset_id}/history", response_model=List[TaskOut])
def get_device_repair_history(asset_id: str, db: Session = Depends(get_db)):
    """
    Returns the complete problem & ticket history for a permanent device asset.
    Allows IT to view all past issues associated with the device.
    """
    return db.query(Task).filter(
        or_(
            Task.asset_id == asset_id,
            Task.device_name == asset_id,
            Task.device_asset_id == asset_id
        )
    ).order_by(desc(Task.task_number)).all()


@router.get("/api/employees", response_model=List[EmployeeOut])
def get_employees(db: Session = Depends(get_db), current_user: Dict[str, Any] = Depends(get_current_user)):
    return db.query(Employee).all()


@router.post("/api/employees/map-mac")
async def map_mac_address(
    req: MacMappingRequest,
    request: Request,
    db: Session = Depends(get_db),
    current_user: Dict[str, Any] = Depends(get_current_admin_user)
):
    emp = db.query(Employee).filter(Employee.name == req.employee_name).first()
    if not emp:
        raise HTTPException(status_code=404, detail="Employee not found")

    old_mac = emp.mac_address
    emp.mac_address = req.mac_address.upper()
    db.commit()

    log_security_event(
        db, "EMPLOYEE_MAC_MAPPED", "Medium",
        user_id=current_user.get("user_id"),
        username=current_user.get("username"),
        details=f"Mapped MAC address for {emp.name}: {old_mac} -> {emp.mac_address}",
        ip_address=request.client.host if request.client else None
    )

    await manager.broadcast("mac.mapped", {"name": emp.name, "mac_address": emp.mac_address})
    return {"status": "success", "employee": emp.name, "mac_address": emp.mac_address}

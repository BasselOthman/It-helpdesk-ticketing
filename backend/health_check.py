import sys
import os
import subprocess

# Auto-delegate to backend\venv when invoked with global Python outside the virtualenv
if os.environ.get("IT_DESK_HEALTH_REEXEC") != "1":
    _venv_py = os.path.join(os.path.dirname(os.path.abspath(__file__)), "venv", "Scripts", "python.exe")
    if os.path.exists(_venv_py) and os.path.normcase(os.path.abspath(sys.executable)) != os.path.normcase(os.path.abspath(_venv_py)):
        try:
            __import__("fastapi")
            __import__("dotenv")
        except ImportError:
            _env = os.environ.copy()
            _env["IT_DESK_HEALTH_REEXEC"] = "1"
            raise SystemExit(subprocess.call([_venv_py, os.path.abspath(__file__)], env=_env))

print("--- IT Desk Environment Health Check ---")
print(f"Python Executable: {sys.executable}")
print(f"Python Version: {sys.version.split()[0]}")

errors = []

# 1. Dependency Check
required_modules = [
    "fastapi",
    "uvicorn",
    "sqlalchemy",
    "openpyxl",
    "pydantic",
    "websockets",
    "multipart"
]

print("\n[1/4] Checking Python Modules:")
for mod in required_modules:
    try:
        __import__(mod)
        print(f"  [OK] {mod}")
    except ImportError as e:
        print(f"  [MISSING] {mod} ({e})")
        errors.append(f"Missing Python package: {mod}")

# 2. Database Connection Check
print("\n[2/4] Checking Database:")
try:
    backend_dir = os.path.dirname(os.path.abspath(__file__))
    sys.path.insert(0, backend_dir)
    from app.database import engine
    from app.models import Task, Employee
    from sqlalchemy.orm import Session
    
    with Session(engine) as session:
        task_count = session.query(Task).count()
        emp_count = session.query(Employee).count()
        print(f"  [OK] Database connected at: {engine.url}")
        print(f"  [OK] Tasks: {task_count}, Employees: {emp_count}")
except Exception as e:
    print(f"  [FAIL] Database check failed: {e}")
    errors.append(f"Database error: {e}")

# 3. Static UI Build Check
print("\n[3/4] Checking Desktop UI Build:")
root_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
dist_index = os.path.join(root_dir, "desktop", "dist", "index.html")
if os.path.exists(dist_index):
    sz = os.path.getsize(dist_index)
    print(f"  [OK] desktop/dist/index.html exists ({sz} bytes)")
else:
    print("  [WARN] desktop/dist/index.html not found. UI needs compilation if developing.")

# 4. Workstation Identity Check
print("\n[4/4] Hardware Identity Detection:")
try:
    import uuid
    import socket
    import platform
    mac = ':'.join(['{:02X}'.format((uuid.getnode() >> elements) & 0xff) for elements in range(0, 2*6, 2)][::-1])
    hostname = socket.gethostname()
    print(f"  [OK] Detected Hostname: {hostname}")
    print(f"  [OK] Detected MAC: {mac}")
    print(f"  [OK] Operating System: {platform.system()} {platform.release()}")
except Exception as e:
    print(f"  [WARN] Hardware detection error: {e}")

print("\n----------------------------------------")
if errors:
    print(f"STATUS: FAILED with {len(errors)} error(s).")
    for err in errors:
        print(f"  ! {err}")
    sys.exit(1)
else:
    print("STATUS: ALL CHECKS PASSED! Ready to run.")
    sys.exit(0)

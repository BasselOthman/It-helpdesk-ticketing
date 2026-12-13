import os
import time
import uuid
import logging
import asyncio
from datetime import datetime
from contextlib import asynccontextmanager
from typing import Optional

from fastapi import FastAPI, Depends, Header, Request
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.exceptions import RequestValidationError
from starlette.exceptions import HTTPException as StarletteHTTPException
from sqlalchemy.orm import Session
from sqlalchemy.exc import SQLAlchemyError

from .core.logging_config import (
    setup_logging,
    get_correlation_id,
    set_correlation_id,
    reset_correlation_id,
    sanitize_sensitive_data
)

# Initialize structured logging with sensitive data scrubbing
logger = setup_logging()

from .database import (
    engine, 
    Base, 
    get_db, 
    check_database_connection
)
from .models import Task, DeviceAsset, Employee
from .core.constants import ALLOWED_ORIGIN_REGEX
from .core.websocket_manager import manager
from .core.security import get_current_user_optional
from .core.lifecycle import startup_seed, automated_backup_worker
from .email_service import email_delivery_worker

# Import modular routers
from .routers import (
    tasks_router,
    reports_router,
    chat_router,
    auth_router,
    notifications_router,
    organization_router,
    admin_router,
    websocket_router
)

# Initialize database tables
Base.metadata.create_all(bind=engine)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """
    Application lifespan manager handling startup initialization and background workers.
    """
    # 1. Database seed and sequence initialization
    await startup_seed()

    # 2. Start resilient background workers
    backup_task = asyncio.create_task(automated_backup_worker())
    email_task = asyncio.create_task(email_delivery_worker(get_db))

    yield

    # 3. Graceful shutdown
    backup_task.cancel()
    email_task.cancel()
    try:
        await asyncio.gather(backup_task, email_task, return_exceptions=True)
    except Exception:
        pass


app = FastAPI(
    title="IT Desk API — Production Hardened", 
    version="2.6.0",
    lifespan=lifespan
)

# Production Hardened CORS: allow localhost, local machine IPs, and LAN subnets
app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=ALLOWED_ORIGIN_REGEX,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["*"],
    expose_headers=["X-Correlation-ID", "X-Response-Time-Ms", "X-Date-Filter-Applied"]
)

# ----------------- CORRELATION ID & DIAGNOSTIC MIDDLEWARE -----------------

@app.middleware("http")
async def correlation_id_middleware(request: Request, call_next):
    """
    Assigns or preserves an end-to-end correlation ID for every request.
    Attaches the ID to request.state and the outgoing response header.
    Propagates the ID to logging contextvars for structured diagnostics.
    """
    correlation_id = request.headers.get("X-Correlation-ID") or str(uuid.uuid4())
    request.state.correlation_id = correlation_id
    start_time = time.time()

    token = set_correlation_id(correlation_id)
    try:
        response = await call_next(request)
    finally:
        reset_correlation_id(token)

    duration_ms = round((time.time() - start_time) * 1000, 2)
    response.headers["X-Correlation-ID"] = correlation_id
    response.headers["X-Response-Time-Ms"] = str(duration_ms)

    if not request.url.path.startswith("/api/health") and request.url.path != "/health":
        logger.debug(f"{request.method} {request.url.path} -> {response.status_code} ({duration_ms}ms)")

    return response


# ----------------- CENTRALIZED EXCEPTION HANDLERS -----------------

@app.exception_handler(StarletteHTTPException)
async def http_exception_handler(request: Request, exc: StarletteHTTPException):
    """
    Handles standard HTTP exceptions:
    - Preserves standard HTTP status code and response envelope.
    - Attaches X-Correlation-ID header.
    - Logs 4xx client errors at WARNING and 5xx server errors at ERROR.
    """
    cid = getattr(request.state, "correlation_id", None) or get_correlation_id()
    headers = dict(exc.headers) if exc.headers else {}
    headers["X-Correlation-ID"] = cid

    if exc.status_code >= 500:
        logger.error(f"HTTP {exc.status_code} error on {request.method} {request.url.path}: {exc.detail}")
    elif exc.status_code != 404:
        logger.warning(f"HTTP {exc.status_code} on {request.method} {request.url.path}: {exc.detail}")

    return JSONResponse(status_code=exc.status_code, content={"detail": exc.detail}, headers=headers)


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    """
    Handles request validation errors (422):
    - Sanitizes any sensitive credentials from logged validation errors.
    - Returns standard 422 validation response with X-Correlation-ID.
    """
    cid = getattr(request.state, "correlation_id", None) or get_correlation_id()
    clean_err = sanitize_sensitive_data(str(exc.errors()))
    logger.warning(f"Validation error on {request.method} {request.url.path}: {clean_err}")
    return JSONResponse(
        status_code=422,
        content={"detail": exc.errors()},
        headers={"X-Correlation-ID": cid}
    )


@app.exception_handler(SQLAlchemyError)
async def sqlalchemy_exception_handler(request: Request, exc: SQLAlchemyError):
    """
    Handles database exceptions securely:
    - Logs full database error and stack trace securely to the server log for IT developers.
    - Returns sanitized 500 message to clients to prevent schema/internal detail exposure.
    - Attaches X-Correlation-ID for traceability.
    """
    cid = getattr(request.state, "correlation_id", None) or get_correlation_id()
    logger.error(f"Database error on {request.method} {request.url.path}: {exc}", exc_info=True)
    return JSONResponse(
        status_code=500,
        content={
            "detail": "A database error occurred. Please contact IT support.",
            "correlation_id": cid
        },
        headers={"X-Correlation-ID": cid}
    )


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    """
    Catch-all handler for unhandled internal exceptions:
    - Logs full stack trace securely to the server log.
    - Returns sanitized 500 message to clients to prevent internal exposure.
    - Attaches X-Correlation-ID for developer tracing.
    """
    cid = getattr(request.state, "correlation_id", None) or get_correlation_id()
    logger.critical(f"Unhandled server exception on {request.method} {request.url.path}: {exc}", exc_info=True)
    return JSONResponse(
        status_code=500,
        content={
            "detail": "An internal server error occurred. Please contact IT support.",
            "correlation_id": cid
        },
        headers={"X-Correlation-ID": cid}
    )

# ----------------- HEALTH CHECK ENDPOINTS -----------------

@app.get("/health")
@app.get("/api/health")
def get_system_health(
    request: Request,
    authorization: Optional[str] = Header(None),
    db: Session = Depends(get_db)
):
    """
    Health check endpoint reporting database connectivity and status.
    Detailed system metrics are restricted to authenticated users.
    """
    db_status = check_database_connection()
    try:
        user_ctx = get_current_user_optional(
            request=request, 
            authorization=authorization, 
            token=None, 
            x_workstation_mac=None, 
            x_workstation_host=None, 
            db=db
        )
    except Exception:
        user_ctx = None

    resp = {
        "status": "healthy" if db_status.get("status") == "connected" else "degraded",
        "timestamp": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "database": db_status
    }

    if user_ctx:
        try:
            task_count = db.query(Task).count()
            device_count = db.query(DeviceAsset).count()
            emp_count = db.query(Employee).count()
        except Exception:
            task_count = 0
            device_count = 0
            emp_count = 0

        resp["database"] = db_status
        resp["counts"] = {
            "tasks": task_count,
            "devices": device_count,
            "it_employees": emp_count
        }

    return resp


# ----------------- REGISTER MODULAR ROUTERS -----------------

app.include_router(tasks_router)
app.include_router(reports_router)
app.include_router(chat_router)
app.include_router(auth_router)
app.include_router(notifications_router)
app.include_router(organization_router)
app.include_router(admin_router)
app.include_router(websocket_router)

# Mount System Resources for robust client auto-updates and installer package downloads
sys_res_candidates = [
    r"C:\IT_Support_Share\System_Resources",
    r"C:\USB_Transfer_Folder\System_Resources",
    os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "System_Resources")),
    r"D:\Gitdata\System_Resources",
]
sys_res_dir = next((p for p in sys_res_candidates if os.path.exists(p) and os.path.isdir(p)), None)
if sys_res_dir:
    app.mount("/System_Resources", StaticFiles(directory=sys_res_dir), name="system_resources")

# Mount Department Reporter Frontend UI (Follow-up / Problem Reporter) for browser access
reporter_candidates = [
    os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "department-reporter", "dist")),
    os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "department-reporter", "dist")),
    r"C:\IT_Support_Share\department-reporter\dist",
    r"C:\USB_Transfer_Folder\department-reporter\dist",
    r"D:\Gitdata\department-reporter\dist",
]
reporter_dist = next((p for p in reporter_candidates if os.path.exists(p) and os.path.isdir(p)), None)
reporter_index_html = os.path.join(reporter_dist, "index.html") if reporter_dist else None

if reporter_dist:
    @app.get("/report")
    async def redirect_report_slash():
        return RedirectResponse(url="/report/", status_code=307)
    app.mount("/report", StaticFiles(directory=reporter_dist, html=True), name="frontend_reporter")

# Mount Desktop Frontend UI (IT Desk) for browser and mobile access
candidate_paths = [
    os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "desktop", "dist")),
    os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "desktop", "dist")),
    r"C:\IT_Support_Share\desktop\dist",
    r"C:\USB_Transfer_Folder\desktop\dist",
    r"D:\Gitdata\desktop\dist",
]
frontend_dist = next((p for p in candidate_paths if os.path.exists(p) and os.path.isdir(p)), None)

if frontend_dist:
    index_html = os.path.join(frontend_dist, "index.html")
    @app.get("/desk")
    async def redirect_desk_slash():
        return RedirectResponse(url="/desk/", status_code=307)
    app.mount("/desk", StaticFiles(directory=frontend_dist, html=True), name="frontend_desk")
    app.mount("/", StaticFiles(directory=frontend_dist, html=True), name="frontend")

if frontend_dist or reporter_dist:
    @app.exception_handler(404)
    async def custom_404_handler(request: Request, exc):
        path = request.url.path
        if path.startswith("/api/") or path.startswith("/ws"):
            return JSONResponse(status_code=404, content={"detail": "Not Found"})
        if reporter_dist and path == "/report":
            return RedirectResponse(url="/report/", status_code=307)
        if reporter_index_html and path.startswith("/report/") and os.path.exists(reporter_index_html):
            return FileResponse(reporter_index_html)
        if frontend_dist and path == "/desk":
            return RedirectResponse(url="/desk/", status_code=307)
        if frontend_dist and os.path.exists(index_html):
            return FileResponse(index_html)
        return JSONResponse(status_code=404, content={"detail": "Not Found"})

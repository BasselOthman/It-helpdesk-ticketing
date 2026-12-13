from .tasks import router as tasks_router
from .reports import router as reports_router
from .chat import router as chat_router
from .auth import router as auth_router
from .admin_users import router as admin_users_router
from .devices import router as devices_router
from .notifications import router as notifications_router
from .organization import router as organization_router
from .admin import router as admin_router
from .admin_email import router as admin_email_router
from .exports import router as exports_router
from .backups import router as backups_router
from .websocket import router as websocket_router

__all__ = [
    "tasks_router",
    "reports_router",
    "chat_router",
    "auth_router",
    "admin_users_router",
    "devices_router",
    "notifications_router",
    "organization_router",
    "admin_router",
    "admin_email_router",
    "exports_router",
    "backups_router",
    "websocket_router",
]

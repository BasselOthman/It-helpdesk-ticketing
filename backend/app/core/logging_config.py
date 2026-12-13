import os
import re
import sys
import logging
from logging.handlers import RotatingFileHandler
from contextvars import ContextVar
from typing import Optional

# ----------------- CORRELATION ID CONTEXT -----------------

# ContextVar storing the current request correlation ID across async tasks
_correlation_id_ctx: ContextVar[str] = ContextVar("correlation_id", default="-")


def get_correlation_id() -> str:
    """Return the active request correlation ID or '-' if outside a request context."""
    return _correlation_id_ctx.get()


def set_correlation_id(correlation_id: str):
    """Set the active request correlation ID for the current context."""
    return _correlation_id_ctx.set(correlation_id)


def reset_correlation_id(token) -> None:
    """Reset the correlation ID to the previous context state."""
    try:
        _correlation_id_ctx.reset(token)
    except Exception:
        _correlation_id_ctx.set("-")


# ----------------- SENSITIVE DATA REDACTION -----------------

# Regex patterns to detect and scrub sensitive values from log strings
SENSITIVE_PATTERNS = [
    # Passwords in JSON, query strings, or key-value pairs
    (re.compile(r'(?i)(["\']?(?:password|passwd|pwd|pass|secret|smtp_password)["\']?\s*[:=]\s*["\'])([^"\']+)(["\'])'), r'\1***REDACTED***\3'),
    # Bearer tokens & Authorization headers
    (re.compile(r'(?i)(Bearer\s+)[A-Za-z0-9_\-\.]+'), r'\1***REDACTED***'),
    # Access and refresh tokens
    (re.compile(r'(?i)(["\']?(?:access_token|refresh_token|token|api_key|secret_key)["\']?\s*[:=]\s*["\'])([^"\']+)(["\'])'), r'\1***REDACTED***\3'),
    # Database connection strings containing user:password@host (supports passwords with @ or URL-encoded)
    (re.compile(r'(?i)(postgresql(?:\+[a-z0-9]+)?:\/\/[^:]+:)(.+?)(@[a-zA-Z0-9_\-\.]+(?::\d+)?\/)'), r'\g<1>***REDACTED***\g<3>'),
    # Base64 encoded file attachments (data:image/...;base64,... or long base64 chunks)
    (re.compile(r'(?i)(data:[^;]+;base64,)[A-Za-z0-9+/=]{30,}'), r'\1***ATTACHMENT_DATA_REDACTED***'),
    (re.compile(r'(?i)(["\']?(?:file_base64|attachment_base64)["\']?\s*[:=]\s*["\'])([^"\']{30,})(["\'])'), r'\1***ATTACHMENT_DATA_REDACTED***\3'),
]


def sanitize_sensitive_data(message: str) -> str:
    """
    Sanitize sensitive information (passwords, tokens, credentials, attachment blobs)
    from a string before logging or returning in diagnostic contexts.
    """
    if not isinstance(message, str):
        return str(message)
    sanitized = message
    for pattern, replacement in SENSITIVE_PATTERNS:
        sanitized = pattern.sub(replacement, sanitized)
    return sanitized


# ----------------- LOGGING FILTERS & FORMATTERS -----------------

class SensitiveDataFilter(logging.Filter):
    """
    Log filter that:
    1. Injects the active correlation ID into every log record.
    2. Redacts passwords, tokens, credentials, and attachments from log records.
    """
    def filter(self, record: logging.LogRecord) -> bool:
        # Inject correlation_id if not already set on the record
        if not hasattr(record, "correlation_id") or record.correlation_id == "-":
            record.correlation_id = get_correlation_id()

        # Sanitize record message
        if isinstance(record.msg, str):
            record.msg = sanitize_sensitive_data(record.msg)

        # Sanitize record args if passed as tuple / dict
        if record.args:
            if isinstance(record.args, tuple):
                record.args = tuple(
                    sanitize_sensitive_data(a) if isinstance(a, str) else a
                    for a in record.args
                )
            elif isinstance(record.args, dict):
                record.args = {
                    k: sanitize_sensitive_data(v) if isinstance(v, str) else v
                    for k, v in record.args.items()
                }

        return True


# ----------------- LOGGING INITIALIZATION -----------------

_logging_configured = False


def setup_logging(
    log_file_path: Optional[str] = None,
    log_level: int = logging.INFO,
    max_bytes: int = 5 * 1024 * 1024,  # 5 MB
    backup_count: int = 5
) -> logging.Logger:
    """
    Initializes structured logging for the IT Desk backend:
    - Injects [CID:<correlation_id>] for end-to-end request tracing.
    - Sanitizes sensitive tokens, passwords, and SMTP credentials.
    - Configures a rotating file handler to prevent unbounded log file growth.
    - Configures a standard stream handler for stdout.
    """
    global _logging_configured
    if _logging_configured:
        return logging.getLogger("it_desk")

    # Determine log file location
    if not log_file_path:
        backend_dir = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
        log_file_path = os.path.join(backend_dir, "server.log")

    log_dir = os.path.dirname(log_file_path)
    if log_dir and not os.path.exists(log_dir):
        os.makedirs(log_dir, exist_ok=True)

    # Standard log format with correlation ID
    log_format = "[%(asctime)s] [%(levelname)s] [%(name)s] [CID:%(correlation_id)s] %(message)s"
    date_format = "%Y-%m-%d %H:%M:%S"
    formatter = logging.Formatter(log_format, datefmt=date_format)

    sensitive_filter = SensitiveDataFilter()

    # 1. Rotating File Handler (5 MB per file, max 5 files = 25 MB max total)
    file_handler = RotatingFileHandler(
        log_file_path,
        maxBytes=max_bytes,
        backupCount=backup_count,
        encoding="utf-8"
    )
    file_handler.setLevel(log_level)
    file_handler.setFormatter(formatter)
    file_handler.addFilter(sensitive_filter)

    # 2. Console Stream Handler
    stream_handler = logging.StreamHandler(sys.stdout)
    stream_handler.setLevel(log_level)
    stream_handler.setFormatter(formatter)
    stream_handler.addFilter(sensitive_filter)

    # Configure root logger
    root_logger = logging.getLogger()
    root_logger.setLevel(log_level)

    # Remove existing default handlers to prevent duplicate lines
    for handler in list(root_logger.handlers):
        root_logger.removeHandler(handler)

    root_logger.addHandler(file_handler)
    root_logger.addHandler(stream_handler)

    # Configure it_desk logger namespace
    app_logger = logging.getLogger("it_desk")
    app_logger.setLevel(log_level)

    # Silence overly verbose external loggers
    logging.getLogger("passlib").setLevel(logging.WARNING)
    logging.getLogger("urllib3").setLevel(logging.WARNING)
    logging.getLogger("uvicorn.access").setLevel(logging.INFO)

    _logging_configured = True
    app_logger.info("Structured logging initialized successfully with sensitive data scrubbing.")
    return app_logger


def get_logger(name: str) -> logging.Logger:
    """Return a logger prefixed with the it_desk namespace."""
    if not name.startswith("it_desk"):
        name = f"it_desk.{name}"
    return logging.getLogger(name)

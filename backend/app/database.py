import os
import logging
from urllib.parse import quote_plus
from dotenv import load_dotenv
from sqlalchemy import create_engine, event, text
from sqlalchemy.orm import declarative_base, sessionmaker
from sqlalchemy.exc import OperationalError

# Configure logger
logger = logging.getLogger("it_desk.database")

# 1. Load environment configuration from backend/.env or root .env
BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ROOT_DIR = os.path.dirname(BACKEND_DIR)

dotenv_path = os.path.join(BACKEND_DIR, ".env")
if not os.path.exists(dotenv_path):
    dotenv_path = os.path.join(ROOT_DIR, ".env")
if os.path.exists(dotenv_path):
    load_dotenv(dotenv_path)

# 2. Extract database connection parameters
DB_ENGINE = os.getenv("DB_ENGINE", "").lower()
DB_HOST = os.getenv("DB_HOST", "localhost")
DB_PORT = os.getenv("DB_PORT", "5432")
DB_NAME = os.getenv("DB_NAME", "it_support_db")
DB_USER = os.getenv("DB_USER", "it_support_user")
DB_PASSWORD = os.getenv("DB_PASSWORD")

# Pool settings
DB_POOL_SIZE = int(os.getenv("DB_POOL_SIZE", "10"))
DB_MAX_OVERFLOW = int(os.getenv("DB_MAX_OVERFLOW", "20"))
DB_POOL_RECYCLE = int(os.getenv("DB_POOL_RECYCLE", "1800"))
DB_POOL_TIMEOUT = int(os.getenv("DB_POOL_TIMEOUT", "30"))

# Construct DATABASE_URL if not provided, or use SQLite if explicitly requested
DEFAULT_SQLITE_PATH = os.path.join(BACKEND_DIR, "it_desk.db").replace(os.sep, "/")
DATABASE_URL = os.getenv("DATABASE_URL")

if DB_ENGINE == "sqlite":
    DATABASE_URL = f"sqlite:///{DEFAULT_SQLITE_PATH}"
elif not DATABASE_URL:
    if not DB_PASSWORD:
        raise RuntimeError(
            "Database configuration error: neither DATABASE_URL nor DB_PASSWORD is set. "
            "Configure credentials in backend/.env or environment variables."
        )
    DATABASE_URL = f"postgresql://{quote_plus(DB_USER)}:{quote_plus(DB_PASSWORD)}@{DB_HOST}:{DB_PORT}/{DB_NAME}"

# If DB_NAME is explicitly set to an isolated database (e.g. for testing)
# and DATABASE_URL still points to the default production DB, synchronize DATABASE_URL
if DB_ENGINE != "sqlite" and DB_NAME != "it_support_db" and "it_support_db" in DATABASE_URL:
    if DB_PASSWORD:
        DATABASE_URL = f"postgresql://{quote_plus(DB_USER)}:{quote_plus(DB_PASSWORD)}@{DB_HOST}:{DB_PORT}/{DB_NAME}"
    else:
        DATABASE_URL = DATABASE_URL.replace("/it_support_db", f"/{DB_NAME}")

# 3. Create SQLAlchemy Engine with production connection pooling & pre-ping
is_sqlite = DATABASE_URL.startswith("sqlite")

engine_kwargs = {}
if is_sqlite:
    engine_kwargs["connect_args"] = {"check_same_thread": False}
else:
    engine_kwargs["pool_size"] = DB_POOL_SIZE
    engine_kwargs["max_overflow"] = DB_MAX_OVERFLOW
    engine_kwargs["pool_recycle"] = DB_POOL_RECYCLE
    engine_kwargs["pool_timeout"] = DB_POOL_TIMEOUT
    engine_kwargs["pool_pre_ping"] = True  # Auto-reconnect after server restart or dropped LAN sockets

engine = create_engine(DATABASE_URL, **engine_kwargs)

# SQLite pragmas for WAL mode if running in SQLite fallback mode
if is_sqlite:
    @event.listens_for(engine, "connect")
    def set_sqlite_pragma(dbapi_connection, connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA journal_mode=WAL")
        cursor.execute("PRAGMA synchronous=NORMAL")
        cursor.close()

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()

def get_db():
    """
    FastAPI dependency that yields a database session and safely closes it.
    """
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

def check_database_connection():
    """
    Diagnostic helper to test database connectivity.
    Returns status dict indicating health, host, database name, and dialect.
    """
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        return {
            "status": "connected",
            "dialect": engine.dialect.name,
            "host": DB_HOST if not is_sqlite else "local_file",
            "database": DB_NAME if not is_sqlite else "it_desk.db",
            "pool_size": DB_POOL_SIZE if not is_sqlite else "N/A"
        }
    except OperationalError as oe:
        logger.error(f"Database connection failed: {oe}")
        return {
            "status": "error",
            "dialect": engine.dialect.name,
            "error": str(oe)
        }
    except Exception as e:
        logger.error(f"Unexpected database error: {e}")
        return {
            "status": "error",
            "error": str(e)
        }

import os
import sys

# 1. Ensure backend directory is in sys.path
backend_dir = os.path.dirname(os.path.abspath(__file__))
if backend_dir not in sys.path:
    sys.path.insert(0, backend_dir)

# 2. Enforce isolated test database for all pytest executions to protect production data
os.environ["DB_NAME"] = "it_support_test_db"
os.environ["TESTING"] = "1"
if "DATABASE_URL" in os.environ and "it_support_db" in os.environ["DATABASE_URL"]:
    os.environ["DATABASE_URL"] = os.environ["DATABASE_URL"].replace("/it_support_db", "/it_support_test_db")

import pytest
from app.database import engine, Base, SessionLocal
from app import models
from app.migrate import sync_postgres_retention_schema
from app.auth import hash_password


@pytest.fixture(scope="session", autouse=True)
def setup_test_database():
    """
    Ensure all tables and baseline test fixtures exist on the isolated test database
    before any tests run.
    """
    Base.metadata.create_all(bind=engine)

    # Ensure newer schema columns and constraints exist on pre-existing test DBs
    db = SessionLocal()
    try:
        sync_postgres_retention_schema(db)
        admin = db.query(models.UserAccount).filter(models.UserAccount.username == "admin").first()
        if not admin:
            admin = models.UserAccount(
                username="admin",
                password_hash=hash_password("Admin@123"),
                full_name="System Administrator",
                department="IT Management",
                role="IT Administrator & Lead",
                is_admin=True,
                is_active=True
            )
            db.add(admin)
            db.commit()
    finally:
        db.close()

    yield


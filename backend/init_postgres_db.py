import psycopg2
from psycopg2.extensions import ISOLATION_LEVEL_AUTOCOMMIT
import os
import sys
import getpass

def init_postgres(admin_pwd=None, app_user=None, app_pwd=None, db_name="it_support_db"):
    admin_pwd = admin_pwd or os.getenv("PG_ADMIN_PASSWORD")
    app_user = app_user or os.getenv("DB_USER", "it_support_user")
    app_pwd = app_pwd or os.getenv("DB_PASSWORD")

    if not admin_pwd:
        raise ValueError("Missing PostgreSQL admin password. Set PG_ADMIN_PASSWORD or pass admin_pwd.")
    if not app_pwd:
        raise ValueError("Missing application DB password. Set DB_PASSWORD or pass app_pwd.")

    print(f"Connecting to PostgreSQL as postgres on localhost:5432...")
    try:
        conn = psycopg2.connect(
            host="localhost",
            port=5432,
            user="postgres",
            password=admin_pwd,
            connect_timeout=5
        )
        conn.set_isolation_level(ISOLATION_LEVEL_AUTOCOMMIT)
        cur = conn.cursor()
    except Exception as e:
        print(f"Failed to connect to PostgreSQL as admin: {e}")
        return False

    # 1. Create or update application user
    cur.execute("SELECT 1 FROM pg_roles WHERE rolname = %s;", (app_user,))
    if not cur.fetchone():
        print(f"Creating application user '{app_user}'...")
        cur.execute(f"CREATE USER {app_user} WITH PASSWORD %s CREATEDB;", (app_pwd,))
        print(f"User '{app_user}' created successfully.")
    else:
        print(f"User '{app_user}' already exists. Updating password...")
        cur.execute(f"ALTER USER {app_user} WITH PASSWORD %s;", (app_pwd,))

    # 2. Create database if it does not exist
    cur.execute("SELECT 1 FROM pg_database WHERE datname = %s;", (db_name,))
    if not cur.fetchone():
        print(f"Creating database '{db_name}' owned by '{app_user}'...")
        cur.execute(f"CREATE DATABASE {db_name} OWNER {app_user} ENCODING 'UTF8';")
        print(f"Database '{db_name}' created successfully.")
    else:
        print(f"Database '{db_name}' already exists.")

    # 3. Grant privileges
    cur.execute(f"GRANT ALL PRIVILEGES ON DATABASE {db_name} TO {app_user};")
    conn.close()

    # 4. Connect to the database itself and grant schema privileges
    try:
        db_conn = psycopg2.connect(
            host="localhost",
            port=5432,
            user="postgres",
            password=admin_pwd,
            dbname=db_name,
            connect_timeout=5
        )
        db_conn.set_isolation_level(ISOLATION_LEVEL_AUTOCOMMIT)
        db_cur = db_conn.cursor()
        db_cur.execute(f"GRANT ALL ON SCHEMA public TO {app_user};")
        db_cur.execute(f"ALTER SCHEMA public OWNER TO {app_user};")
        db_conn.close()
    except Exception as e:
        print(f"Warning setting schema privileges: {e}")

    # 5. Verify application user connection
    try:
        app_conn = psycopg2.connect(
            host="localhost",
            port=5432,
            user=app_user,
            password=app_pwd,
            dbname=db_name,
            connect_timeout=5
        )
        app_cur = app_conn.cursor()
        app_cur.execute("SELECT current_user, current_database(), version();")
        res = app_cur.fetchone()
        print("VERIFICATION SUCCESSFUL!")
        print(f"  Connected as: {res[0]}")
        print(f"  Database:     {res[1]}")
        print(f"  Version:      {res[2]}")
        app_conn.close()
        return True
    except Exception as e:
        print(f"Failed to connect as application user: {e}")
        return False

if __name__ == "__main__":
    a_pwd = os.getenv("PG_ADMIN_PASSWORD") or getpass.getpass("Enter PostgreSQL superuser (postgres) password: ")
    u_pwd = os.getenv("DB_PASSWORD") or getpass.getpass("Enter application DB password for it_support_user: ")
    success = init_postgres(admin_pwd=a_pwd, app_pwd=u_pwd)
    sys.exit(0 if success else 1)

-- Enterprise IT Platform - Database Initialization Script
-- IMPORTANT: Replace REPLACE_WITH_STRONG_PASSWORD with a strong password before executing.
CREATE USER it_support_user WITH PASSWORD 'REPLACE_WITH_STRONG_PASSWORD';
ALTER USER it_support_user CREATEDB;
CREATE DATABASE it_support_db OWNER it_support_user;
GRANT ALL PRIVILEGES ON DATABASE it_support_db TO it_support_user;

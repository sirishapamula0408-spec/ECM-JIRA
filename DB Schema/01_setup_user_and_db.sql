-- =============================================================
-- 01_setup_user_and_db.sql
-- Run this as the POSTGRES SUPERUSER:
--   psql -U postgres -h localhost -f 01_setup_user_and_db.sql
-- =============================================================

-- 1. Create the jira_lite role with its password
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'jira_lite') THEN
    CREATE ROLE jira_lite WITH LOGIN PASSWORD 'jira_lite_dev' CREATEDB;
  ELSE
    ALTER ROLE jira_lite WITH LOGIN PASSWORD 'jira_lite_dev' CREATEDB;
  END IF;
END$$;

-- 2. Create the two databases owned by jira_lite
--    (These statements cannot run inside a transaction block,
--     so they're at top level.)
CREATE DATABASE jira_lite      OWNER jira_lite;
CREATE DATABASE jira_lite_test OWNER jira_lite;

-- 3. Grant privileges
GRANT ALL PRIVILEGES ON DATABASE jira_lite      TO jira_lite;
GRANT ALL PRIVILEGES ON DATABASE jira_lite_test TO jira_lite;

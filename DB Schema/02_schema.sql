-- =============================================================
-- 02_schema.sql
-- Creates all tables in the jira_lite database.
-- Run as jira_lite user:
--   psql -U jira_lite -h localhost -d jira_lite -f 02_schema.sql
-- =============================================================

-- Drop existing tables (in dependency order) so this is re-runnable
DROP TABLE IF EXISTS password_reset_tokens CASCADE;
DROP TABLE IF EXISTS activity              CASCADE;
DROP TABLE IF EXISTS filters               CASCADE;
DROP TABLE IF EXISTS workflows             CASCADE;
DROP TABLE IF EXISTS roadmap_epics         CASCADE;
DROP TABLE IF EXISTS sprints               CASCADE;
DROP TABLE IF EXISTS comments              CASCADE;
DROP TABLE IF EXISTS issues                CASCADE;
DROP TABLE IF EXISTS project_members       CASCADE;
DROP TABLE IF EXISTS projects              CASCADE;
DROP TABLE IF EXISTS profile               CASCADE;
DROP TABLE IF EXISTS members               CASCADE;
DROP TABLE IF EXISTS users                 CASCADE;

-- =======================
-- users
-- =======================
CREATE TABLE users (
  id             SERIAL PRIMARY KEY,
  email          TEXT NOT NULL UNIQUE,
  password_hash  TEXT NOT NULL,
  created_at     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- =======================
-- members (team members)
-- =======================
CREATE TABLE members (
  id          SERIAL PRIMARY KEY,
  name        TEXT NOT NULL,
  email       TEXT NOT NULL,
  role        TEXT NOT NULL,
  status      TEXT NOT NULL,
  task_count  INTEGER NOT NULL DEFAULT 0,
  invited_by  TEXT
);

-- =======================
-- profile
-- =======================
CREATE TABLE profile (
  id          SERIAL PRIMARY KEY,
  full_name   TEXT NOT NULL,
  job_title   TEXT NOT NULL,
  department  TEXT NOT NULL,
  timezone    TEXT NOT NULL,
  avatar_url  TEXT NOT NULL DEFAULT '',
  user_id     INTEGER REFERENCES users(id) ON DELETE SET NULL
);

-- =======================
-- projects
-- =======================
CREATE TABLE projects (
  id            SERIAL PRIMARY KEY,
  name          TEXT NOT NULL,
  key           TEXT NOT NULL UNIQUE,
  type          TEXT NOT NULL DEFAULT 'Scrum',
  lead          TEXT NOT NULL,
  avatar_color  TEXT NOT NULL DEFAULT '#0052cc',
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- =======================
-- project_members
-- =======================
CREATE TABLE project_members (
  id           SERIAL PRIMARY KEY,
  project_id   INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  member_id    INTEGER NOT NULL REFERENCES members(id)  ON DELETE CASCADE,
  role         TEXT NOT NULL DEFAULT 'Member',
  assigned_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (project_id, member_id)
);

-- =======================
-- sprints
-- =======================
CREATE TABLE sprints (
  id          SERIAL PRIMARY KEY,
  name        TEXT NOT NULL,
  date_range  TEXT NOT NULL,
  is_started  INTEGER NOT NULL DEFAULT 0
);

-- =======================
-- issues
-- =======================
CREATE TABLE issues (
  id           SERIAL PRIMARY KEY,
  issue_key    TEXT NOT NULL,
  title        TEXT NOT NULL,
  description  TEXT NOT NULL,
  priority     TEXT NOT NULL CHECK (priority IN ('Low', 'Medium', 'High')),
  assignee     TEXT NOT NULL,
  status       TEXT NOT NULL CHECK (status IN ('Backlog', 'To Do', 'In Progress', 'Code Review', 'Done')),
  issue_type   TEXT NOT NULL CHECK (issue_type IN ('Story', 'Bug', 'Task')),
  sprint_id    INTEGER REFERENCES sprints(id)  ON DELETE SET NULL,
  project_id   INTEGER REFERENCES projects(id) ON DELETE SET NULL,
  created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- =======================
-- comments
-- =======================
CREATE TABLE comments (
  id          SERIAL PRIMARY KEY,
  issue_id    INTEGER NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
  author      TEXT NOT NULL,
  text        TEXT NOT NULL,
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- =======================
-- roadmap_epics
-- =======================
CREATE TABLE roadmap_epics (
  id          SERIAL PRIMARY KEY,
  name        TEXT NOT NULL,
  phase       TEXT NOT NULL,
  start_date  TEXT NOT NULL,
  end_date    TEXT NOT NULL,
  project_id  INTEGER REFERENCES projects(id) ON DELETE SET NULL
);

-- =======================
-- workflows
-- =======================
CREATE TABLE workflows (
  id               SERIAL PRIMARY KEY,
  issue_type       TEXT NOT NULL,
  workflow_name    TEXT NOT NULL,
  workflow_status  TEXT NOT NULL
);

-- =======================
-- filters
-- =======================
CREATE TABLE filters (
  id           SERIAL PRIMARY KEY,
  name         TEXT NOT NULL,
  description  TEXT NOT NULL DEFAULT '',
  owner_email  TEXT NOT NULL,
  criteria     JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_starred   INTEGER NOT NULL DEFAULT 0,
  created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- =======================
-- activity
-- =======================
CREATE TABLE activity (
  id           SERIAL PRIMARY KEY,
  actor        TEXT NOT NULL,
  action       TEXT NOT NULL,
  happened_at  TEXT NOT NULL
);

-- =======================
-- password_reset_tokens
-- =======================
CREATE TABLE password_reset_tokens (
  id          SERIAL PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token       TEXT NOT NULL UNIQUE,
  expires_at  TIMESTAMP NOT NULL,
  used        INTEGER NOT NULL DEFAULT 0,
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Useful indexes
CREATE INDEX idx_issues_project   ON issues(project_id);
CREATE INDEX idx_issues_sprint    ON issues(sprint_id);
CREATE INDEX idx_issues_assignee  ON issues(assignee);
CREATE INDEX idx_issues_status    ON issues(status);
CREATE INDEX idx_comments_issue   ON comments(issue_id);
CREATE INDEX idx_pm_project       ON project_members(project_id);
CREATE INDEX idx_pm_member        ON project_members(member_id);

-- C. PostgreSQL CREATE TABLE script (DDL)

-- Types for PostgreSQL (replacing MySQL ENUMs)
CREATE TYPE task_status AS ENUM ('pending', 'in-progress', 'completed');
CREATE TYPE task_priority AS ENUM ('low', 'medium', 'high', 'urgent');
CREATE TYPE notification_type AS ENUM ('task_assigned', 'task_updated', 'project_update', 'mention', 'deadline', 'system');
CREATE TYPE learning_resource_type AS ENUM ('link', 'video', 'doc', 'pdf');
CREATE TYPE project_status AS ENUM ('planning', 'active', 'completed', 'on-hold');
CREATE TYPE timesheet_status AS ENUM ('pending', 'approved', 'rejected');
CREATE TYPE milestone_status AS ENUM ('pending', 'completed');
CREATE TYPE risk_severity AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');

-- Function to handle ON UPDATE CURRENT_TIMESTAMP behavior
CREATE OR REPLACE FUNCTION update_modified_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ language 'plpgsql';

-- =============================================
-- VENTURES TABLE
-- =============================================
CREATE TABLE ventures (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  slug VARCHAR(50) NOT NULL UNIQUE,
  logo_url VARCHAR(255),
  primary_color VARCHAR(7) DEFAULT '#6366f1',
  description TEXT,
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE TRIGGER update_ventures_modtime BEFORE UPDATE ON ventures FOR EACH ROW EXECUTE PROCEDURE update_modified_column();

-- =============================================
-- ACCESS LEVELS TABLE
-- =============================================
CREATE TABLE access_levels (
  id SERIAL PRIMARY KEY,
  level_number INTEGER NOT NULL UNIQUE,
  level_name VARCHAR(50) NOT NULL,
  description TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- =============================================
-- USERS TABLE
-- =============================================
CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  employee_id VARCHAR(20) UNIQUE,
  full_name VARCHAR(100) NOT NULL,
  email VARCHAR(150) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  -- Stores an HMAC-SHA256 hex digest of the OTP, not the OTP itself (64 hex
  -- chars) — see backend/src/utils/otp.js. Widened from VARCHAR(10), which
  -- only fit the plaintext 6-digit code.
  otp VARCHAR(64),
  otp_expires_at TIMESTAMP NULL,
  -- Failed-guess counter for the current OTP and the lockout it can trigger.
  otp_attempts INTEGER NOT NULL DEFAULT 0,
  otp_locked_until TIMESTAMP NULL,
  reset_password_token VARCHAR(255),
  reset_password_expires_at TIMESTAMP NULL,
  access_level INTEGER NOT NULL DEFAULT 8,
  venture_id INTEGER,
  department VARCHAR(100),
  designation VARCHAR(100),
  phone VARCHAR(20),
  avatar_url VARCHAR(255),
  is_active BOOLEAN DEFAULT TRUE,
  -- TRUE for accounts created by self-registration that wait for admin approval
  -- (is_active is FALSE until then). Distinguishes "pending" from "deactivated".
  pending_approval BOOLEAN NOT NULL DEFAULT FALSE,
  is_verified BOOLEAN DEFAULT FALSE,
  notification_preferences JSONB,
  -- Cost/billing rate per hour: the ONE source every cost, budget, invoice and
  -- client-portal figure is computed from (backend/src/utils/rates.js). NULL =
  -- not set: hours are shown, money is not invented. Visible/settable by L<=3.
  hourly_rate NUMERIC(10, 2),
  last_login TIMESTAMP NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (access_level) REFERENCES access_levels(level_number) ON UPDATE CASCADE,
  FOREIGN KEY (venture_id) REFERENCES ventures(id) ON DELETE SET NULL
);
CREATE TRIGGER update_users_modtime BEFORE UPDATE ON users FOR EACH ROW EXECUTE PROCEDURE update_modified_column();

-- =============================================
-- SESSIONS TABLE
-- =============================================
CREATE TABLE sessions (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL,
  token_hash VARCHAR(255) NOT NULL,
  ip_address VARCHAR(45),
  user_agent TEXT,
  expires_at TIMESTAMP NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- =============================================
-- PROJECTS TABLE
-- =============================================
CREATE TABLE projects (
  id SERIAL PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  description TEXT,
  status project_status DEFAULT 'planning',
  priority task_priority DEFAULT 'medium',
  category VARCHAR(100) DEFAULT 'General',
  client_name VARCHAR(255),
  client_email VARCHAR(255),
  budget DECIMAL(15, 2) DEFAULT 0.00,
  venture_id INTEGER,
  start_date DATE,
  end_date DATE,
  created_by INTEGER,
  tags JSONB,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (venture_id) REFERENCES ventures(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
);
CREATE TRIGGER update_projects_modtime BEFORE UPDATE ON projects FOR EACH ROW EXECUTE PROCEDURE update_modified_column();

-- =============================================
-- PROJECT MEMBERS TABLE
-- =============================================
CREATE TABLE project_members (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  role VARCHAR(100) DEFAULT 'Contributor',
  -- Optional per-project override of users.hourly_rate.
  rate NUMERIC(10, 2),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  UNIQUE (project_id, user_id)
);

-- =============================================
-- PROJECT MILESTONES TABLE
-- =============================================
CREATE TABLE project_milestones (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL,
  title VARCHAR(255) NOT NULL,
  description TEXT,
  due_date DATE,
  status milestone_status DEFAULT 'pending',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

-- =============================================
-- TASKS TABLE
-- =============================================
CREATE TABLE tasks (
  id SERIAL PRIMARY KEY,
  title VARCHAR(255) NOT NULL,
  description TEXT,
  status task_status DEFAULT 'pending',
  priority task_priority DEFAULT 'medium',
  assigned_to INTEGER NOT NULL,
  assigned_by INTEGER NOT NULL,
  venture_id INTEGER,
  project_id INTEGER,
  parent_task_id INTEGER,
  due_date TIMESTAMP NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (assigned_to) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (assigned_by) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (venture_id) REFERENCES ventures(id) ON DELETE SET NULL,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE SET NULL,
  FOREIGN KEY (parent_task_id) REFERENCES tasks(id) ON DELETE CASCADE
);
CREATE TRIGGER update_tasks_modtime BEFORE UPDATE ON tasks FOR EACH ROW EXECUTE PROCEDURE update_modified_column();

-- =============================================
-- TASK ASSIGNEES TABLE
-- ---------------------------------------------
-- A task has a primary owner (tasks.assigned_to) and may additionally be
-- shared with any number of collaborators. Every read path that answers
-- "which tasks can this user see?" joins through here, so this table is
-- required — the Tasks, KPI, analytics and client-portal endpoints all
-- reference it.
-- =============================================
CREATE TABLE task_assignees (
  task_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  PRIMARY KEY (task_id, user_id),
  FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- =============================================
-- TIMESHEETS TABLE
-- =============================================
CREATE TABLE timesheets (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL,
  task_id INTEGER,
  project_id INTEGER,
  venture_id INTEGER,
  hours_worked DECIMAL(5, 2) NOT NULL,
  date DATE NOT NULL,
  notes TEXT,
  status timesheet_status DEFAULT 'pending',
  approved_by INTEGER,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE SET NULL,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE SET NULL,
  FOREIGN KEY (venture_id) REFERENCES ventures(id) ON DELETE SET NULL,
  FOREIGN KEY (approved_by) REFERENCES users(id) ON DELETE SET NULL
);
CREATE TRIGGER update_timesheets_modtime BEFORE UPDATE ON timesheets FOR EACH ROW EXECUTE PROCEDURE update_modified_column();

-- =============================================
-- DOCUMENTS TABLE
-- =============================================
CREATE TABLE documents (
  id SERIAL PRIMARY KEY,
  file_name VARCHAR(255) NOT NULL,
  original_name VARCHAR(255) NOT NULL,
  mime_type VARCHAR(100),
  size INTEGER,
  path VARCHAR(255),
  venture_id INTEGER,
  project_id INTEGER,
  uploaded_by INTEGER,
  -- Clients (L9) only ever see documents of their projects that staff flagged.
  client_visible BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (venture_id) REFERENCES ventures(id) ON DELETE SET NULL,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE SET NULL,
  FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE SET NULL
);
CREATE TRIGGER update_documents_modtime BEFORE UPDATE ON documents FOR EACH ROW EXECUTE PROCEDURE update_modified_column();

-- =============================================
-- MESSAGES TABLE
-- =============================================
CREATE TABLE messages (
  id SERIAL PRIMARY KEY,
  sender_id INTEGER NOT NULL,
  receiver_id INTEGER NULL,
  venture_id INTEGER NULL,
  content TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (receiver_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (venture_id) REFERENCES ventures(id) ON DELETE CASCADE
);

-- =============================================
-- NOTIFICATIONS TABLE
-- =============================================
CREATE TABLE notifications (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL,
  type notification_type DEFAULT 'system',
  title VARCHAR(255) NOT NULL,
  message TEXT,
  link VARCHAR(255),
  is_read BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- =============================================
-- AUDIT LOGS TABLE
-- =============================================
CREATE TABLE audit_logs (
  id SERIAL PRIMARY KEY,
  user_id INTEGER,
  action_type VARCHAR(100) NOT NULL,
  entity_type VARCHAR(50) NOT NULL,
  entity_id INTEGER,
  details TEXT,
  ip_address VARCHAR(45),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
);

-- =============================================
-- LEARNING HUB TABLES
-- =============================================
CREATE TABLE learning_checklist_items (
  id SERIAL PRIMARY KEY,
  title VARCHAR(255) NOT NULL,
  description TEXT,
  category VARCHAR(100) DEFAULT 'General',
  sort_order INTEGER DEFAULT 0,
  due_days INTEGER NULL,
  venture_id INTEGER NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (venture_id) REFERENCES ventures(id) ON DELETE SET NULL
);

CREATE TABLE learning_intern_progress (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL,
  checklist_item_id INTEGER NOT NULL,
  completed BOOLEAN DEFAULT FALSE,
  completed_at TIMESTAMP NULL,
  UNIQUE (user_id, checklist_item_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (checklist_item_id) REFERENCES learning_checklist_items(id) ON DELETE CASCADE
);

CREATE TABLE learning_resources (
  id SERIAL PRIMARY KEY,
  title VARCHAR(255) NOT NULL,
  description TEXT,
  url VARCHAR(500) NOT NULL,
  category VARCHAR(100) DEFAULT 'General',
  resource_type learning_resource_type DEFAULT 'link',
  added_by INTEGER NULL,
  venture_id INTEGER NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (added_by) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (venture_id) REFERENCES ventures(id) ON DELETE SET NULL
);

CREATE TABLE learning_feedback (
  id SERIAL PRIMARY KEY,
  manager_id INTEGER NOT NULL,
  intern_id INTEGER NOT NULL,
  note TEXT NOT NULL,
  rating SMALLINT NULL,
  week_label VARCHAR(50) NULL,
  venture_id INTEGER NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (manager_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (intern_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (venture_id) REFERENCES ventures(id) ON DELETE SET NULL
);

-- =============================================
-- STRATEGY / ANALYTICS MODULE
-- =============================================
CREATE TABLE okrs (
  id SERIAL PRIMARY KEY,
  venture_id INTEGER,
  objective VARCHAR(255) NOT NULL,
  progress INTEGER DEFAULT 0,
  color VARCHAR(20) DEFAULT '#8b5cf6',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (venture_id) REFERENCES ventures(id) ON DELETE SET NULL
);
CREATE TRIGGER update_okrs_modtime BEFORE UPDATE ON okrs FOR EACH ROW EXECUTE PROCEDURE update_modified_column();

CREATE TABLE key_results (
  id SERIAL PRIMARY KEY,
  okr_id INTEGER,
  text TEXT NOT NULL,
  is_done BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (okr_id) REFERENCES okrs(id) ON DELETE CASCADE
);

CREATE TABLE strategic_risks (
  id SERIAL PRIMARY KEY,
  venture_id INTEGER,
  risk_name VARCHAR(255) NOT NULL,
  severity risk_severity DEFAULT 'MEDIUM',
  mitigation TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (venture_id) REFERENCES ventures(id) ON DELETE SET NULL
);

-- =============================================
-- ANNOUNCEMENTS TABLE
-- =============================================
CREATE TABLE announcements (
  id SERIAL PRIMARY KEY,
  title VARCHAR(255) NOT NULL,
  content TEXT,
  type VARCHAR(50) DEFAULT 'general',
  venture_id INTEGER NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (venture_id) REFERENCES ventures(id) ON DELETE SET NULL
);

-- B2: full-text search indexes (same as backend/migrations/0007_search.sql)
CREATE INDEX IF NOT EXISTS idx_fts_tasks ON tasks
  USING GIN (to_tsvector('simple', coalesce(title, '') || ' ' || coalesce(description, '')));
CREATE INDEX IF NOT EXISTS idx_fts_projects ON projects
  USING GIN (to_tsvector('simple', coalesce(name, '') || ' ' || coalesce(description, '') || ' ' || coalesce(client_name, '')));
CREATE INDEX IF NOT EXISTS idx_fts_documents ON documents
  USING GIN (to_tsvector('simple', regexp_replace(coalesce(original_name, ''), '[^[:alnum:]]+', ' ', 'g')));
CREATE INDEX IF NOT EXISTS idx_fts_announcements ON announcements
  USING GIN (to_tsvector('simple', coalesce(title, '') || ' ' || coalesce(content, '')));
CREATE INDEX IF NOT EXISTS idx_fts_users ON users
  USING GIN (to_tsvector('simple', coalesce(full_name, '') || ' ' || coalesce(designation, '') || ' ' || coalesce(department, '')));
CREATE INDEX IF NOT EXISTS idx_fts_messages ON messages
  USING GIN (to_tsvector('simple', content));

-- B2: assistant tables (same as backend/migrations/0008_assistant.sql)
CREATE TABLE IF NOT EXISTS assistant_conversations (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title VARCHAR(200) NOT NULL DEFAULT 'New conversation',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_assistant_conv_user ON assistant_conversations(user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS assistant_messages (
  id SERIAL PRIMARY KEY,
  conversation_id INTEGER NOT NULL REFERENCES assistant_conversations(id) ON DELETE CASCADE,
  role VARCHAR(10) NOT NULL CHECK (role IN ('user', 'assistant')),
  -- Anthropic content blocks, replayed verbatim on the next turn.
  content JSONB NOT NULL,
  -- Plain text shown in the UI (NULL for tool_result turns).
  text TEXT,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_assistant_msg_conv ON assistant_messages(conversation_id, id);

CREATE TABLE IF NOT EXISTS assistant_usage (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day DATE NOT NULL DEFAULT CURRENT_DATE,
  messages INTEGER NOT NULL DEFAULT 0,
  input_tokens BIGINT NOT NULL DEFAULT 0,
  output_tokens BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, day)
);

-- B2: scheduler tables (same as backend/migrations/0009_scheduler.sql)
CREATE TABLE IF NOT EXISTS scheduler_runs (
  job VARCHAR(40) NOT NULL,
  run_key VARCHAR(40) NOT NULL,
  ran_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (job, run_key)
);

CREATE TABLE IF NOT EXISTS scheduler_alerts (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  finding_key VARCHAR(80) NOT NULL,
  sent_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, finding_key)
);

-- =============================================
-- FENIXA SOLUTIONS END-TO-END SOFTWARE SUITE (0010)
-- =============================================
CREATE TABLE IF NOT EXISTS software_epics (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  venture_id INTEGER NOT NULL REFERENCES ventures(id) ON DELETE CASCADE,
  key VARCHAR(30) NOT NULL,
  title VARCHAR(255) NOT NULL,
  summary TEXT,
  prd_content TEXT,
  status VARCHAR(50) NOT NULL DEFAULT 'in_progress',
  priority VARCHAR(20) NOT NULL DEFAULT 'medium',
  owner_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS sprints (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  venture_id INTEGER NOT NULL REFERENCES ventures(id) ON DELETE CASCADE,
  name VARCHAR(150) NOT NULL,
  goal TEXT,
  status VARCHAR(50) NOT NULL DEFAULT 'planned',
  start_date DATE,
  end_date DATE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS sprint_notes (
  id SERIAL PRIMARY KEY,
  sprint_id INTEGER NOT NULL REFERENCES sprints(id) ON DELETE CASCADE,
  author_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category VARCHAR(50) NOT NULL DEFAULT 'went_well',
  content TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS software_releases (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  venture_id INTEGER NOT NULL REFERENCES ventures(id) ON DELETE CASCADE,
  version_name VARCHAR(100) NOT NULL,
  description TEXT,
  status VARCHAR(50) NOT NULL DEFAULT 'unreleased',
  release_date DATE,
  release_notes TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE tasks ADD COLUMN IF NOT EXISTS issue_key VARCHAR(30);
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS issue_type VARCHAR(30) DEFAULT 'task';
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS story_points INTEGER DEFAULT NULL;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS sprint_id INTEGER REFERENCES sprints(id) ON DELETE SET NULL;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS epic_id INTEGER REFERENCES software_epics(id) ON DELETE SET NULL;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS release_id INTEGER REFERENCES software_releases(id) ON DELETE SET NULL;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS estimate_hours NUMERIC(6, 2) DEFAULT NULL;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS time_spent_hours NUMERIC(6, 2) DEFAULT NULL;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS resolution VARCHAR(50) DEFAULT NULL;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS environment VARCHAR(50) DEFAULT NULL;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS steps_to_reproduce TEXT DEFAULT NULL;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS acceptance_criteria TEXT DEFAULT NULL;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS board_order NUMERIC(10, 4) DEFAULT 0;

CREATE TABLE IF NOT EXISTS task_comments (
  id SERIAL PRIMARY KEY,
  task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  author_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS task_links (
  id SERIAL PRIMARY KEY,
  source_task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  target_task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  link_type VARCHAR(50) NOT NULL DEFAULT 'relates_to',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (source_task_id, target_task_id, link_type)
);

-- =============================================
-- PHASE 1: WORK ITEMS, WORKFLOWS, SDLC & WORK REPORTS (0011-0014)
-- =============================================
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS severity VARCHAR(20) DEFAULT 'medium';
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS reporter_id INTEGER REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS owner_id INTEGER REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS reviewer_id INTEGER REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS labels JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS custom_fields JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS start_date DATE;

CREATE TABLE IF NOT EXISTS task_watchers (
  task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (task_id, user_id)
);

CREATE TABLE IF NOT EXISTS task_activity (
  id SERIAL PRIMARY KEY,
  task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  actor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  action VARCHAR(60) NOT NULL,
  field_name VARCHAR(60),
  old_value TEXT,
  new_value TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS workflows (
  id SERIAL PRIMARY KEY,
  venture_id INTEGER REFERENCES ventures(id) ON DELETE CASCADE,
  project_id INTEGER REFERENCES projects(id) ON DELETE CASCADE,
  name VARCHAR(150) NOT NULL,
  description TEXT,
  work_item_type VARCHAR(40),
  is_template BOOLEAN NOT NULL DEFAULT FALSE,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  version INTEGER NOT NULL DEFAULT 1,
  status VARCHAR(30) NOT NULL DEFAULT 'draft',
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS workflow_statuses (
  id SERIAL PRIMARY KEY,
  workflow_id INTEGER NOT NULL REFERENCES workflows(id) ON DELETE CASCADE,
  key VARCHAR(60) NOT NULL,
  name VARCHAR(100) NOT NULL,
  description TEXT,
  category VARCHAR(20) NOT NULL DEFAULT 'todo',
  color VARCHAR(20) NOT NULL DEFAULT '#64748b',
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_initial BOOLEAN NOT NULL DEFAULT FALSE,
  is_terminal BOOLEAN NOT NULL DEFAULT FALSE,
  allow_reopen BOOLEAN NOT NULL DEFAULT TRUE,
  pos_x INTEGER NOT NULL DEFAULT 0,
  pos_y INTEGER NOT NULL DEFAULT 0,
  UNIQUE (workflow_id, key)
);

CREATE TABLE IF NOT EXISTS workflow_transitions (
  id SERIAL PRIMARY KEY,
  workflow_id INTEGER NOT NULL REFERENCES workflows(id) ON DELETE CASCADE,
  from_status_id INTEGER REFERENCES workflow_statuses(id) ON DELETE CASCADE,
  to_status_id INTEGER NOT NULL REFERENCES workflow_statuses(id) ON DELETE CASCADE,
  name VARCHAR(100) NOT NULL,
  allowed_levels JSONB NOT NULL DEFAULT '[1,2,3,4,5,6,7]'::jsonb,
  required_fields JSONB NOT NULL DEFAULT '[]'::jsonb,
  require_comment BOOLEAN NOT NULL DEFAULT FALSE,
  require_attachment BOOLEAN NOT NULL DEFAULT FALSE,
  require_approval BOOLEAN NOT NULL DEFAULT FALSE,
  approval_mode VARCHAR(20) NOT NULL DEFAULT 'single',
  min_approvals INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS workflow_approvals (
  id SERIAL PRIMARY KEY,
  task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  transition_id INTEGER NOT NULL REFERENCES workflow_transitions(id) ON DELETE CASCADE,
  requested_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  approver_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  step_order INTEGER NOT NULL DEFAULT 1,
  status VARCHAR(20) NOT NULL DEFAULT 'pending',
  comment TEXT,
  decided_at TIMESTAMP,
  expires_at TIMESTAMP,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS workflow_transition_history (
  id SERIAL PRIMARY KEY,
  task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  workflow_id INTEGER REFERENCES workflows(id) ON DELETE SET NULL,
  from_status VARCHAR(60),
  to_status VARCHAR(60) NOT NULL,
  actor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  comment TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS sdlc_methodologies (
  id SERIAL PRIMARY KEY,
  slug VARCHAR(40) NOT NULL UNIQUE,
  name VARCHAR(100) NOT NULL,
  category VARCHAR(20) NOT NULL,
  description TEXT,
  default_phases JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_system BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS project_methodologies (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  methodology_slug VARCHAR(40) NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  custom_phases JSONB NOT NULL DEFAULT '[]'::jsonb,
  active_phase_key VARCHAR(60),
  configured_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS project_phases (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  phase_key VARCHAR(60) NOT NULL,
  name VARCHAR(120) NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  status VARCHAR(30) NOT NULL DEFAULT 'pending',
  owner_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  entry_criteria TEXT,
  exit_criteria TEXT,
  required_deliverables JSONB NOT NULL DEFAULT '[]'::jsonb,
  approval_required BOOLEAN NOT NULL DEFAULT FALSE,
  approved_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  approved_at TIMESTAMP,
  completion_pct INTEGER NOT NULL DEFAULT 0,
  UNIQUE (project_id, phase_key)
);

CREATE TABLE IF NOT EXISTS work_reports (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  venture_id INTEGER REFERENCES ventures(id) ON DELETE CASCADE,
  project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL,
  report_date DATE NOT NULL,
  work_completed TEXT NOT NULL,
  work_in_progress TEXT,
  pending_work TEXT,
  planned_next_work TEXT,
  blockers TEXT,
  dependencies TEXT,
  estimated_hours NUMERIC(6, 2),
  actual_hours NUMERIC(6, 2),
  commit_links JSONB NOT NULL DEFAULT '[]'::jsonb,
  notes TEXT,
  status VARCHAR(30) NOT NULL DEFAULT 'draft',
  reviewer_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  reviewer_feedback TEXT,
  reviewed_at TIMESTAMP,
  submitted_at TIMESTAMP,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (user_id, project_id, report_date)
);

CREATE TABLE IF NOT EXISTS work_report_tasks (
  report_id INTEGER NOT NULL REFERENCES work_reports(id) ON DELETE CASCADE,
  task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  timesheet_id INTEGER REFERENCES timesheets(id) ON DELETE SET NULL,
  PRIMARY KEY (report_id, task_id)
);

ALTER TABLE projects ADD COLUMN IF NOT EXISTS health_status VARCHAR(30) DEFAULT 'on_track';
ALTER TABLE projects ADD COLUMN IF NOT EXISTS health_reason TEXT;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS lifecycle_state VARCHAR(30) DEFAULT 'active';
ALTER TABLE projects ADD COLUMN IF NOT EXISTS objectives TEXT;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS sponsor_id INTEGER REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS closure_checklist JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS archived_at TIMESTAMP;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS workflow_id INTEGER REFERENCES workflows(id) ON DELETE SET NULL;

-- =============================================
-- PHASE 2: ADVANCED PROJECT PLANNING (0015)
-- =============================================
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS wbs_code VARCHAR(40);
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS planned_start DATE;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS planned_end DATE;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS baseline_start DATE;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS baseline_end DATE;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS baseline_hours NUMERIC(6, 2);
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS dependency_type VARCHAR(10) DEFAULT 'FS';
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS lag_days INTEGER DEFAULT 0;

CREATE TABLE IF NOT EXISTS work_calendars (
  id SERIAL PRIMARY KEY,
  venture_id INTEGER REFERENCES ventures(id) ON DELETE CASCADE,
  name VARCHAR(120) NOT NULL,
  working_days JSONB NOT NULL DEFAULT '[1,2,3,4,5]'::jsonb,
  hours_per_day NUMERIC(4, 2) NOT NULL DEFAULT 8.00,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS calendar_holidays (
  id SERIAL PRIMARY KEY,
  calendar_id INTEGER NOT NULL REFERENCES work_calendars(id) ON DELETE CASCADE,
  holiday_date DATE NOT NULL,
  name VARCHAR(120) NOT NULL,
  UNIQUE (calendar_id, holiday_date)
);

CREATE TABLE IF NOT EXISTS resource_allocations (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  venture_id INTEGER REFERENCES ventures(id) ON DELETE CASCADE,
  week_start DATE NOT NULL,
  allocated_hours NUMERIC(5, 2) NOT NULL,
  notes TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (user_id, project_id, week_start)
);

CREATE TABLE IF NOT EXISTS project_baselines (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name VARCHAR(120) NOT NULL,
  snapshot JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- =============================================
-- PHASE 3: QUALITY, DEVSECOPS & ITSM (0016)
-- =============================================
CREATE TABLE IF NOT EXISTS test_cases (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  venture_id INTEGER NOT NULL REFERENCES ventures(id) ON DELETE CASCADE,
  requirement_task_id INTEGER REFERENCES tasks(id) ON DELETE SET NULL,
  title VARCHAR(255) NOT NULL,
  preconditions TEXT,
  steps JSONB NOT NULL DEFAULT '[]'::jsonb,
  expected_result TEXT,
  priority VARCHAR(20) NOT NULL DEFAULT 'medium',
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS test_executions (
  id SERIAL PRIMARY KEY,
  test_case_id INTEGER NOT NULL REFERENCES test_cases(id) ON DELETE CASCADE,
  release_id INTEGER REFERENCES software_releases(id) ON DELETE SET NULL,
  executed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'passed',
  environment VARCHAR(40) DEFAULT 'qa',
  defect_task_id INTEGER REFERENCES tasks(id) ON DELETE SET NULL,
  notes TEXT,
  executed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS security_checks (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  release_id INTEGER REFERENCES software_releases(id) ON DELETE SET NULL,
  check_type VARCHAR(40) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'pending',
  findings_summary TEXT,
  verified_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  verified_at TIMESTAMP,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS service_tickets (
  id SERIAL PRIMARY KEY,
  venture_id INTEGER REFERENCES ventures(id) ON DELETE CASCADE,
  project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL,
  requester_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  assignee_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  ticket_key VARCHAR(30) NOT NULL,
  title VARCHAR(255) NOT NULL,
  description TEXT,
  category VARCHAR(30) NOT NULL DEFAULT 'incident',
  severity VARCHAR(10) NOT NULL DEFAULT 'sev3',
  status VARCHAR(30) NOT NULL DEFAULT 'open',
  sla_due_at TIMESTAMP,
  resolved_at TIMESTAMP,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- =============================================
-- PHASE 4: AUTOMATION & FEATURE FLAGS (0017)
-- =============================================
CREATE TABLE IF NOT EXISTS feature_flags (
  id SERIAL PRIMARY KEY,
  key VARCHAR(80) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  description TEXT,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  venture_id INTEGER REFERENCES ventures(id) ON DELETE CASCADE,
  min_level INTEGER NOT NULL DEFAULT 1,
  max_level INTEGER NOT NULL DEFAULT 9,
  updated_by INTEGER,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS automation_rules (
  id SERIAL PRIMARY KEY,
  venture_id INTEGER REFERENCES ventures(id) ON DELETE CASCADE,
  project_id INTEGER REFERENCES projects(id) ON DELETE CASCADE,
  name VARCHAR(150) NOT NULL,
  trigger_event VARCHAR(60) NOT NULL,
  conditions JSONB NOT NULL DEFAULT '{}'::jsonb,
  action_type VARCHAR(60) NOT NULL,
  action_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS automation_runs (
  id SERIAL PRIMARY KEY,
  rule_id INTEGER NOT NULL REFERENCES automation_rules(id) ON DELETE CASCADE,
  entity_type VARCHAR(40) NOT NULL,
  entity_id INTEGER NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'success',
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  executed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);


-- Stage 2: Atomic project issue key counters (0018)
CREATE TABLE IF NOT EXISTS project_issue_counters (
  project_id INTEGER PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
  prefix VARCHAR(16) NOT NULL DEFAULT 'FEN',
  last_seq INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

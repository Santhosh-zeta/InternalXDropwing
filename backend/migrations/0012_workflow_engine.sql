-- Migration 0012: Configurable Workflow & Approval Engine (Phase 1)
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
  status VARCHAR(30) NOT NULL DEFAULT 'draft', -- draft, published, archived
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
  category VARCHAR(20) NOT NULL DEFAULT 'todo', -- todo, in_progress, done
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
  approval_mode VARCHAR(20) NOT NULL DEFAULT 'single', -- single, any, all, sequential
  min_approvals INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS workflow_approvals (
  id SERIAL PRIMARY KEY,
  task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  transition_id INTEGER NOT NULL REFERENCES workflow_transitions(id) ON DELETE CASCADE,
  requested_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  approver_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  step_order INTEGER NOT NULL DEFAULT 1,
  status VARCHAR(20) NOT NULL DEFAULT 'pending', -- pending, approved, rejected, expired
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

CREATE INDEX IF NOT EXISTS idx_workflows_venture ON workflows(venture_id);
CREATE INDEX IF NOT EXISTS idx_workflows_project ON workflows(project_id);
CREATE INDEX IF NOT EXISTS idx_workflow_statuses_wf ON workflow_statuses(workflow_id);
CREATE INDEX IF NOT EXISTS idx_workflow_transitions_wf ON workflow_transitions(workflow_id);
CREATE INDEX IF NOT EXISTS idx_workflow_approvals_task ON workflow_approvals(task_id, status);
CREATE INDEX IF NOT EXISTS idx_workflow_history_task ON workflow_transition_history(task_id, created_at DESC);

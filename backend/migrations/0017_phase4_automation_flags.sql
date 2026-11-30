-- Migration 0017: Event-Driven Automation Rules & Feature Flag System (Phase 4)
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
  trigger_event VARCHAR(60) NOT NULL, -- task_status_changed, ticket_created, work_report_submitted, security_check_failed
  conditions JSONB NOT NULL DEFAULT '{}'::jsonb,
  action_type VARCHAR(60) NOT NULL, -- notify_managers, notify_assignees, set_priority, assign_user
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
  status VARCHAR(20) NOT NULL DEFAULT 'success', -- success, failed, skipped
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  executed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_automation_rules_venture_event ON automation_rules(venture_id, trigger_event, is_active);
CREATE INDEX IF NOT EXISTS idx_automation_runs_rule ON automation_runs(rule_id, executed_at DESC);

INSERT INTO feature_flags (key, name, description, enabled, min_level, max_level) VALUES
('fenixa_engineering', 'Fenixa Engineering Suite', 'Enable Scrum, Backlog, PRDs, QA, Releases & SDLC pages for Fenixa Solutions', TRUE, 1, 8),
('itsm_service_desk', 'ITSM Service Desk', 'Enable incident and support ticket management with SLAs', TRUE, 1, 9),
('work_reports', 'Daily Work-Done Reports', 'Enable daily employee work-done reporting and manager review', TRUE, 1, 8),
('workflows', 'Configurable Workflow Engine', 'Enable custom workflows and multi-approver transition gates', TRUE, 1, 8),
('planning_gantt', 'Advanced Planning & Gantt', 'Enable WBS, Critical Path Method, baselines, and resource capacity', TRUE, 1, 8)
ON CONFLICT (key) DO NOTHING;

-- Migration 0014: Daily Work-Done Reporting & Project Enhancements (Phase 1)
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
  status VARCHAR(30) NOT NULL DEFAULT 'draft', -- draft, submitted, under_review, approved, changes_requested, resubmitted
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

CREATE INDEX IF NOT EXISTS idx_work_reports_venture_date ON work_reports(venture_id, report_date DESC);
CREATE INDEX IF NOT EXISTS idx_work_reports_user_date ON work_reports(user_id, report_date DESC);
CREATE INDEX IF NOT EXISTS idx_work_reports_status ON work_reports(status);

ALTER TABLE projects ADD COLUMN IF NOT EXISTS health_status VARCHAR(30) DEFAULT 'on_track';
ALTER TABLE projects ADD COLUMN IF NOT EXISTS health_reason TEXT;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS lifecycle_state VARCHAR(30) DEFAULT 'active';
ALTER TABLE projects ADD COLUMN IF NOT EXISTS objectives TEXT;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS sponsor_id INTEGER REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS closure_checklist JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS archived_at TIMESTAMP;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS workflow_id INTEGER REFERENCES workflows(id) ON DELETE SET NULL;

-- Migration 0015: Advanced Project Planning, WBS, Baselines, Calendars & Capacity (Phase 2)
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

CREATE INDEX IF NOT EXISTS idx_work_calendars_venture ON work_calendars(venture_id);
CREATE INDEX IF NOT EXISTS idx_resource_allocations_project_week ON resource_allocations(project_id, week_start);
CREATE INDEX IF NOT EXISTS idx_resource_allocations_user_week ON resource_allocations(user_id, week_start);
CREATE INDEX IF NOT EXISTS idx_project_baselines_project ON project_baselines(project_id, created_at DESC);

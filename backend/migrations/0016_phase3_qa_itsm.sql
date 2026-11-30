-- Migration 0016: Quality Traceability, DevSecOps Security Gates & ITSM Service Desk (Phase 3)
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
  status VARCHAR(20) NOT NULL DEFAULT 'passed', -- passed, failed, blocked, skipped
  environment VARCHAR(40) DEFAULT 'qa',
  defect_task_id INTEGER REFERENCES tasks(id) ON DELETE SET NULL,
  notes TEXT,
  executed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS security_checks (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  release_id INTEGER REFERENCES software_releases(id) ON DELETE SET NULL,
  check_type VARCHAR(40) NOT NULL, -- threat_model, sast, dast, dependency_audit, pen_test
  status VARCHAR(20) NOT NULL DEFAULT 'pending', -- pending, passed, failed, waived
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
  category VARCHAR(30) NOT NULL DEFAULT 'incident', -- incident, service_request, change, problem
  severity VARCHAR(10) NOT NULL DEFAULT 'sev3', -- sev1, sev2, sev3, sev4
  status VARCHAR(30) NOT NULL DEFAULT 'open', -- open, triaged, in_progress, resolved, closed
  sla_due_at TIMESTAMP,
  resolved_at TIMESTAMP,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_test_cases_project ON test_cases(project_id);
CREATE INDEX IF NOT EXISTS idx_test_executions_case ON test_executions(test_case_id, executed_at DESC);
CREATE INDEX IF NOT EXISTS idx_security_checks_project ON security_checks(project_id);
CREATE INDEX IF NOT EXISTS idx_service_tickets_venture ON service_tickets(venture_id, status);
CREATE INDEX IF NOT EXISTS idx_service_tickets_requester ON service_tickets(requester_id);

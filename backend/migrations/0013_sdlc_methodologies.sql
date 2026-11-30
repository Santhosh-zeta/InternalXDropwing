-- Migration 0013: Universal SDLC Methodology Engine (Phase 1)
CREATE TABLE IF NOT EXISTS sdlc_methodologies (
  id SERIAL PRIMARY KEY,
  slug VARCHAR(40) NOT NULL UNIQUE,
  name VARCHAR(100) NOT NULL,
  category VARCHAR(20) NOT NULL, -- traditional, modern, hybrid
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
  status VARCHAR(30) NOT NULL DEFAULT 'pending', -- pending, in_progress, completed, blocked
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

CREATE INDEX IF NOT EXISTS idx_project_methodologies_project ON project_methodologies(project_id, version DESC);
CREATE INDEX IF NOT EXISTS idx_project_phases_project ON project_phases(project_id, sort_order);

INSERT INTO sdlc_methodologies (slug, name, category, description, default_phases) VALUES
('waterfall', 'Waterfall', 'traditional', 'Sequential phase-gated SDLC with deliverable baselines and sign-offs.', '["Initiation","Requirements","Analysis","Design","Implementation","Testing","Deployment","Maintenance"]'::jsonb),
('v-model', 'V-Model', 'traditional', 'Verification & Validation model linking every specification phase to testing.', '["Business Requirements","System Requirements","Architecture Design","Module Design","Implementation","Unit Testing","Integration Testing","System Testing","Acceptance Testing"]'::jsonb),
('spiral', 'Spiral', 'traditional', 'Risk-driven iterative cycles combining objective setting, risk analysis, and engineering.', '["Objective Definition","Planning","Risk Analysis","Engineering","Evaluation","Iteration Review"]'::jsonb),
('iterative', 'Iterative', 'traditional', 'Repeated cycles of design, implementation, testing, and evaluation.', '["Iteration Planning","Design","Implementation","Testing","Evaluation","Feedback"]'::jsonb),
('incremental', 'Incremental', 'traditional', 'Delivering verified product slices in planned increments.', '["Increment Definition","Increment Scope","Development","Testing","Increment Delivery","Increment Acceptance"]'::jsonb),
('prototyping', 'Prototyping', 'traditional', 'Rapidly building and refining interactive prototypes with client feedback.', '["Initial Requirements","Prototype Creation","Prototype Evaluation","Client Feedback","Refinement","Final Approval"]'::jsonb),
('rad', 'RAD', 'traditional', 'Rapid Application Development using timeboxing and user design workshops.', '["Requirements Planning","User Design","Rapid Construction","Timeboxing","Cutover"]'::jsonb),
('big-bang', 'Big Bang', 'traditional', 'Direct implementation and testing with explicit risk visibility.', '["Flexible Planning","Implementation","Testing","Delivery"]'::jsonb),
('agile', 'Agile', 'modern', 'Adaptive iterative delivery with continuous customer feedback.', '["Product Backlog","Sprint Planning","Incremental Delivery","Continuous Feedback","Review"]'::jsonb),
('scrum', 'Scrum', 'modern', 'Timeboxed sprints with backlog grooming, daily standups, reviews, and retrospectives.', '["Product Backlog","Sprint Planning","Sprint Execution","Sprint Review","Sprint Retrospective"]'::jsonb),
('kanban', 'Kanban', 'modern', 'Continuous pull-based flow with WIP limits and cycle-time tracking.', '["Backlog","Ready","In Progress","Review","Done"]'::jsonb),
('scrumban', 'Scrumban', 'modern', 'Hybrid of Scrum cadence and Kanban continuous flow with WIP limits.', '["Backlog","Sprint Cadence","In Progress (WIP)","Verification","Done"]'::jsonb),
('xp', 'Extreme Programming (XP)', 'modern', 'Engineering-excellence practices: TDD, pair programming, CI, and small releases.', '["Planning Game","TDD & Pair Programming","Continuous Integration","Refactoring","Small Releases"]'::jsonb),
('lean', 'Lean Software', 'modern', 'Value-stream optimization, waste elimination, and flow efficiency.', '["Value Stream Mapping","Build","Measure","Eliminate Waste","Deliver"]'::jsonb),
('devops', 'DevOps', 'modern', 'End-to-end continuous delivery and operations lifecycle.', '["Plan","Code","Build","Test","Release","Deploy","Operate","Monitor"]'::jsonb),
('devsecops', 'DevSecOps', 'modern', 'Security-integrated DevOps with threat modeling and security gates.', '["Security Requirements","Threat Modeling","Secure Build","Security Testing","Vulnerability Remediation","Security Gate","Deploy & Monitor"]'::jsonb),
('hybrid', 'Hybrid', 'hybrid', 'Customizable mix of sequential phase gates and agile execution tracks.', '["Initiation & Governance","Architecture & Design","Agile Delivery Sprints","QA & Gate Approval","Release & Operations"]'::jsonb)
ON CONFLICT (slug) DO NOTHING;

-- Seed Script for PostgreSQL Migration

-- 1. Ventures
INSERT INTO ventures (id, name, slug, primary_color, description) VALUES
(1, 'Dropwing Design Studio', 'dropwing', '#8B5CF6', 'Creative design studio specializing in brand identity and UI/UX'),
(2, 'Fenixa Solutions', 'fenixa', '#06B6D4', 'Software development and SaaS solutions'),
(3, 'PerSyniX', 'persynix', '#F59E0B', 'AI & ML solutions platform'),
(4, 'Grovia', 'grovia', '#10B981', 'Marketing and growth solutions')
ON CONFLICT (id) DO NOTHING;

-- Reset sequence for ventures
SELECT setval('ventures_id_seq', (SELECT MAX(id) FROM ventures));

-- 2. Access Levels
INSERT INTO access_levels (level_number, level_name, description) VALUES
(1, 'Super Admin', 'Full system access — all ventures, all data, all settings'),
(2, 'Managing Director', 'Strategic oversight across all ventures'),
(3, 'Admin', 'Administrative access to assigned venture'),
(4, 'CXO', 'C-level executive with cross-departmental visibility'),
(5, 'Manager', 'Team management and reporting access'),
(6, 'Executive Staff', 'Senior staff with expanded task access'),
(7, 'Staff', 'Standard employee access'),
(8, 'Intern', 'Limited access for internship period'),
(9, 'Client', 'External client portal access')
ON CONFLICT (level_number) DO NOTHING;

-- SDLC Methodology Templates (0013)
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

-- Feature Flags (0017)
INSERT INTO feature_flags (key, name, description, enabled, min_level, max_level) VALUES
('fenixa_engineering', 'Fenixa Engineering Suite', 'Enable Scrum, Backlog, PRDs, QA, Releases & SDLC pages for Fenixa Solutions', TRUE, 1, 8),
('itsm_service_desk', 'ITSM Service Desk', 'Enable incident and support ticket management with SLAs', TRUE, 1, 9),
('work_reports', 'Daily Work-Done Reports', 'Enable daily employee work-done reporting and manager review', TRUE, 1, 8),
('workflows', 'Configurable Workflow Engine', 'Enable custom workflows and multi-approver transition gates', TRUE, 1, 8),
('planning_gantt', 'Advanced Planning & Gantt', 'Enable WBS, Critical Path Method, baselines, and resource capacity', TRUE, 1, 8)
ON CONFLICT (key) DO NOTHING;

-- 3. Users
-- Intentionally NO user rows are seeded here: a seeded account with a known
-- password in a public repo is a standing backdoor. The first Super Admin is
-- created on first boot by backend/src/services/bootstrap.js from the
-- BOOTSTRAP_ADMIN_EMAIL / BOOTSTRAP_ADMIN_PASSWORD env vars, or at any time with
-- `npm run create-admin` in backend/.

-- 4. Initial Strategy OKRs
INSERT INTO okrs (venture_id, objective, progress, color) VALUES
(1, 'Establish Global Brand Presence', 40, '#8B5CF6'),
(2, 'Accelerate Enterprise AI Adoption', 35, '#06B6D4'),
(3, 'Optimize Supply Chain Analytics', 50, '#F59E0B'),
(4, 'Expand Grovia Market Reach', 45, '#10B981');

-- Reset sequence for okrs
SELECT setval('okrs_id_seq', (SELECT MAX(id) FROM okrs));

INSERT INTO key_results (okr_id, text, is_done) VALUES
(1, 'Deploy new core engine', TRUE),
(1, 'Acquire 10 enterprise clients', FALSE),
(2, 'Deploy new core engine', TRUE),
(2, 'Acquire 10 enterprise clients', FALSE);

-- 5. Announcements
INSERT INTO announcements (title, content, type) VALUES
('Q3 Townhall Meeting Scheduled', 'Please join us next Friday at 2 PM for the quarterly townhall. Calendar invites have been sent out.', 'update'),
('Submit Timesheets', 'Don''t forget to submit your weekly timesheets by Friday 5 PM.', 'reminder');


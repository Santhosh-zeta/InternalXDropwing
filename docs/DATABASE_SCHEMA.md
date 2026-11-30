# InternalX — Database Schema

PostgreSQL 16 schema managed via checksummed, idempotent SQL migrations in `backend/migrations/` (`0001_baseline.sql` through `0010_fenixa_software_suite.sql`), kept in sync with `deployment/postgres/init/` (verified by `backend/tests/schema-equivalence.test.js`).

## Tables by Domain

### 1. Identity, Tenancy & Sessions
- `ventures`: Seeded ventures (`dropwing`, `fenixa`, `persynix`, `grovia`).
- `access_levels`: Seeded 9-tier RBAC (`1` Super Admin through `9` Client).
- `users`: User accounts, bcrypt `password_hash`, `access_level`, `venture_id`, `hourly_rate`, `is_active`, `pending_approval`, `invite_token_hash`, `otp_code`, `otp_attempts`.
- `sessions`: SHA-256 `token_hash` for server-side JWT revocation and expiry cleanup.

### 2. Core Work & Operations
- `projects`: Venture-scoped projects with `status`, `budget`, `hourly_rate`, `tags` (JSONB), `owner_id`.
- `project_members`: Project-level membership (`user_id`, `project_id`, `role`).
- `project_milestones`: Project milestones and target dates.
- `tasks`: Unified work items with `venture_id`, `project_id`, `parent_task_id`, `assigned_to`, `assigned_by`, `status`, `priority`, `due_date`, plus Fenixa agile columns (`issue_key`, `issue_type`, `story_points`, `sprint_id`, `epic_id`, `release_id`, `estimate_hours`, `time_spent_hours`, `resolution`, `environment`, `steps_to_reproduce`, `acceptance_criteria`, `board_order`).
- `task_assignees`: Multi-assignee join table (`task_id`, `user_id`).
- `timesheets`: Time entries (`user_id`, `project_id`, `task_id`, `venture_id`, `hours`, `status`, `approved_by`).
- `documents`: Uploaded files (`project_id`, `venture_id`, `uploaded_by`, `file_path`, `client_visible`).

### 3. Fenixa Software Engineering Suite (`0010_fenixa_software_suite.sql`)
- `software_epics`: Epics & Markdown PRDs (`project_id`, `venture_id`, `key`, `title`, `summary`, `prd_content`, `status`, `priority`, `owner_id`).
- `sprints`: Agile sprint cycles (`project_id`, `venture_id`, `name`, `goal`, `status`, `start_date`, `end_date`).
- `sprint_notes`: Sprint retrospective notes (`sprint_id`, `author_id`, `category`, `content`).
- `software_releases`: Release versions (`project_id`, `venture_id`, `version_name`, `description`, `status`, `release_date`, `release_notes`).
- `task_comments`: Issue discussion threads (`task_id`, `author_id`, `content`).
- `task_links`: Issue dependency links (`source_task_id`, `target_task_id`, `link_type`).

### 4. Collaboration, Strategy, Learning & Governance
- `messages`: Global, venture, and DM chat messages.
- `notifications`: In-app notifications and preference flags on `users`.
- `audit_logs`: Immutable log of privileged actions.
- `announcements`: Venture/global announcements.
- `okrs`, `key_results`, `strategic_risks`: Strategy & OKR tracking.
- `learning_checklist_items`, `learning_intern_progress`, `learning_resources`, `learning_feedback`: Intern Learning Hub.

### 5. AI Assistant & Scheduler
- `assistant_conversations`, `assistant_messages`, `assistant_usage`: Ask InternalX history and token/cost tracking.
- `scheduler_runs`, `scheduler_alerts`: Advisory-locked cron execution and alert deduplication.

### 6. Phase 1–4 Enterprise Modules (`0011`–`0017`)
- **Work Items & Workflows (`0011`–`0012`)**: `task_watchers`, `task_activity`, `workflows`, `workflow_statuses`, `workflow_transitions`, `workflow_approvals`, `workflow_transition_history`.
- **SDLC & Work Reports (`0013`–`0014`)**: `sdlc_methodologies` (17 templates), `project_methodologies`, `project_phases`, `work_reports`, `work_report_tasks`.
- **Planning (`0015`)**: `work_calendars`, `calendar_holidays`, `resource_allocations`, `project_baselines`.
- **Quality, ITSM & Automation (`0016`–`0017`)**: `test_cases`, `test_executions`, `security_checks`, `service_tickets`, `feature_flags`, `automation_rules`, `automation_runs`.

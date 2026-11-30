-- D. PostgreSQL Index Script

-- In PostgreSQL, foreign keys do NOT automatically create indexes.
-- It is highly recommended to index foreign keys to improve JOIN performance and cascading deletes.

-- users
CREATE INDEX idx_users_access_level ON users(access_level);
CREATE INDEX idx_users_venture_id ON users(venture_id);

-- sessions
CREATE INDEX idx_sessions_user_id ON sessions(user_id);
-- Every authenticated request looks a session up by token_hash
-- (src/services/session.service.js#isSessionActive) — this is the hottest
-- query in the app and was previously an unindexed sequential scan.
CREATE INDEX idx_sessions_token_hash ON sessions(token_hash);
-- Backs both the "AND expires_at > CURRENT_TIMESTAMP" half of that same
-- lookup and the hourly cleanup sweep's "WHERE expires_at <= CURRENT_TIMESTAMP".
CREATE INDEX idx_sessions_expires_at ON sessions(expires_at);


-- projects & members
CREATE INDEX idx_projects_venture_id ON projects(venture_id);
CREATE INDEX idx_projects_created_by ON projects(created_by);
CREATE INDEX idx_project_members_project_id ON project_members(project_id);
CREATE INDEX idx_project_members_user_id ON project_members(user_id);
CREATE INDEX idx_project_milestones_project_id ON project_milestones(project_id);

-- tasks
CREATE INDEX idx_tasks_assigned_to ON tasks(assigned_to);
CREATE INDEX idx_tasks_assigned_by ON tasks(assigned_by);
CREATE INDEX idx_tasks_venture_id ON tasks(venture_id);
CREATE INDEX idx_tasks_project_id ON tasks(project_id);
CREATE INDEX idx_tasks_parent_task_id ON tasks(parent_task_id);

-- timesheets
CREATE INDEX idx_timesheets_user_id ON timesheets(user_id);
CREATE INDEX idx_timesheets_task_id ON timesheets(task_id);
CREATE INDEX idx_timesheets_project_id ON timesheets(project_id);
CREATE INDEX idx_timesheets_venture_id ON timesheets(venture_id);

-- documents
CREATE INDEX idx_documents_venture_id ON documents(venture_id);
CREATE INDEX idx_documents_project_id ON documents(project_id);
CREATE INDEX idx_documents_uploaded_by ON documents(uploaded_by);

-- messages
CREATE INDEX idx_messages_sender_id ON messages(sender_id);
CREATE INDEX idx_messages_receiver_id ON messages(receiver_id);
CREATE INDEX idx_messages_venture_id ON messages(venture_id);

-- notifications
CREATE INDEX idx_notifications_user_id ON notifications(user_id);
CREATE INDEX idx_notifications_is_read ON notifications(is_read);

-- audit_logs
CREATE INDEX idx_audit_logs_user_id ON audit_logs(user_id);

-- learning hub
CREATE INDEX idx_learning_checklist_venture_id ON learning_checklist_items(venture_id);
CREATE INDEX idx_learning_intern_progress_user_id ON learning_intern_progress(user_id);
CREATE INDEX idx_learning_intern_progress_item_id ON learning_intern_progress(checklist_item_id);
CREATE INDEX idx_learning_resources_added_by ON learning_resources(added_by);
CREATE INDEX idx_learning_resources_venture_id ON learning_resources(venture_id);
CREATE INDEX idx_learning_feedback_manager_id ON learning_feedback(manager_id);
CREATE INDEX idx_learning_feedback_intern_id ON learning_feedback(intern_id);

-- strategy (okrs)
CREATE INDEX idx_okrs_venture_id ON okrs(venture_id);
CREATE INDEX idx_key_results_okr_id ON key_results(okr_id);
CREATE INDEX idx_strategic_risks_venture_id ON strategic_risks(venture_id);

-- announcements
CREATE INDEX idx_announcements_venture_id ON announcements(venture_id);

-- Task assignees: both directions are hot — "tasks for a user" on every
-- dashboard load, "assignees of a task" on every task detail view.
CREATE INDEX IF NOT EXISTS idx_task_assignees_user ON task_assignees(user_id);
CREATE INDEX IF NOT EXISTS idx_task_assignees_task ON task_assignees(task_id);

-- Fenixa Software Suite indexes (0010)
CREATE INDEX IF NOT EXISTS idx_software_epics_project ON software_epics(project_id);
CREATE INDEX IF NOT EXISTS idx_software_epics_venture ON software_epics(venture_id);
CREATE INDEX IF NOT EXISTS idx_sprints_project ON sprints(project_id);
CREATE INDEX IF NOT EXISTS idx_sprints_venture ON sprints(venture_id);
CREATE INDEX IF NOT EXISTS idx_sprints_status ON sprints(status);
CREATE INDEX IF NOT EXISTS idx_sprint_notes_sprint ON sprint_notes(sprint_id);
CREATE INDEX IF NOT EXISTS idx_software_releases_project ON software_releases(project_id);
CREATE INDEX IF NOT EXISTS idx_software_releases_venture ON software_releases(venture_id);
CREATE INDEX IF NOT EXISTS idx_tasks_sprint_id ON tasks(sprint_id);
CREATE INDEX IF NOT EXISTS idx_tasks_epic_id ON tasks(epic_id);
CREATE INDEX IF NOT EXISTS idx_tasks_release_id ON tasks(release_id);
CREATE INDEX IF NOT EXISTS idx_tasks_issue_key ON tasks(issue_key);
CREATE INDEX IF NOT EXISTS idx_tasks_issue_type ON tasks(issue_type);
CREATE INDEX IF NOT EXISTS idx_task_comments_task ON task_comments(task_id);
CREATE INDEX IF NOT EXISTS idx_task_links_source ON task_links(source_task_id);
CREATE INDEX IF NOT EXISTS idx_task_links_target ON task_links(target_task_id);

-- Phase 1 indexes (0011-0014)
CREATE INDEX IF NOT EXISTS idx_task_watchers_user ON task_watchers(user_id);
CREATE INDEX IF NOT EXISTS idx_task_activity_task ON task_activity(task_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_workflows_venture ON workflows(venture_id);
CREATE INDEX IF NOT EXISTS idx_workflows_project ON workflows(project_id);
CREATE INDEX IF NOT EXISTS idx_workflow_statuses_wf ON workflow_statuses(workflow_id);
CREATE INDEX IF NOT EXISTS idx_workflow_transitions_wf ON workflow_transitions(workflow_id);
CREATE INDEX IF NOT EXISTS idx_workflow_approvals_task ON workflow_approvals(task_id, status);
CREATE INDEX IF NOT EXISTS idx_workflow_history_task ON workflow_transition_history(task_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_project_methodologies_project ON project_methodologies(project_id, version DESC);
CREATE INDEX IF NOT EXISTS idx_project_phases_project ON project_phases(project_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_work_reports_venture_date ON work_reports(venture_id, report_date DESC);
CREATE INDEX IF NOT EXISTS idx_work_reports_user_date ON work_reports(user_id, report_date DESC);
CREATE INDEX IF NOT EXISTS idx_work_reports_status ON work_reports(status);

-- Phase 2 indexes (0015)
CREATE INDEX IF NOT EXISTS idx_work_calendars_venture ON work_calendars(venture_id);
CREATE INDEX IF NOT EXISTS idx_resource_allocations_project_week ON resource_allocations(project_id, week_start);
CREATE INDEX IF NOT EXISTS idx_resource_allocations_user_week ON resource_allocations(user_id, week_start);
CREATE INDEX IF NOT EXISTS idx_project_baselines_project ON project_baselines(project_id, created_at DESC);

-- Phase 3 indexes (0016)
CREATE INDEX IF NOT EXISTS idx_test_cases_project ON test_cases(project_id);
CREATE INDEX IF NOT EXISTS idx_test_executions_case ON test_executions(test_case_id, executed_at DESC);
CREATE INDEX IF NOT EXISTS idx_security_checks_project ON security_checks(project_id);
CREATE INDEX IF NOT EXISTS idx_service_tickets_venture ON service_tickets(venture_id, status);
CREATE INDEX IF NOT EXISTS idx_service_tickets_requester ON service_tickets(requester_id);

-- Phase 4 indexes (0017)
CREATE INDEX IF NOT EXISTS idx_automation_rules_venture_event ON automation_rules(venture_id, trigger_event, is_active);
CREATE INDEX IF NOT EXISTS idx_automation_runs_rule ON automation_runs(rule_id, executed_at DESC);

-- Stage 2 indexes (0018)
CREATE UNIQUE INDEX IF NOT EXISTS uq_tasks_project_issue_key ON tasks(project_id, issue_key) WHERE issue_key IS NOT NULL;

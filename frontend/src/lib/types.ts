/**
 * Shapes returned by the API. The backend answers every request with
 * `{ success, data, message? }`; list endpoints may add extras such as
 * `unreadCount` (see `EnvelopeWith`). Fields the UI does not read are
 * intentionally left out.
 */
export interface Envelope<T> {
  success: boolean;
  data: T;
  message?: string;
}
export type EnvelopeWith<T, Extra> = Envelope<T> & Extra;

/** Request body for create/update calls. */
export type Payload = Record<string, unknown>;

export type TaskStatus = 'pending' | 'in-progress' | 'completed';
export type Priority = 'low' | 'medium' | 'high' | 'urgent';

export interface TaskAssignee {
  id: number;
  name: string;
  avatar: string;
}

export interface Task {
  id: number;
  title: string;
  description: string;
  status: TaskStatus;
  priority: Priority;
  assigned_by: number;
  venture_id: number;
  due_date: string;
  created_at: string;
  assignees: TaskAssignee[];
  assigned_by_name: string;
  assigned_by_avatar: string;
  venture_name: string;
  primary_color: string;
  project_id?: number;
  project_name?: string;
  parent_task_id?: number;
  parent_task_title?: string;
}

export interface TeamMember {
  id: number;
  full_name: string;
  email: string;
  access_level: number;
  level_name?: string;
  venture_id: number | null;
  venture_name?: string;
  primary_color?: string;
  department?: string;
  designation?: string;
  employee_id?: string;
  is_active: number | boolean;
  personal_email?: string;
  phone?: string;
  emergency_contact?: string;
  avatar_url?: string;
  last_login?: string | null;
  pending_approval?: boolean;
  created_at?: string;
  roles?: { id: number; role_name: string }[];
}

export interface ProjectMember {
  user_id: number;
  full_name?: string;
  avatar_url?: string;
  role?: string;
}

export interface Milestone {
  title: string;
  description: string;
  due_date: string;
  status: string;
}

export interface Project {
  id: number;
  name: string;
  description?: string;
  status: string;
  priority?: string;
  category?: string;
  budget?: number | string | null;
  venture_id?: number;
  venture_name?: string;
  venture_color?: string | null;
  task_count?: number;
  completed_task_count?: number;
  start_date?: string | null;
  end_date?: string | null;
  client_name?: string;
  client_email?: string;
  progress?: number;
  members?: ProjectMember[];
  tags?: string | string[];
  milestones?: Milestone[];
}

export interface AppNotification {
  id: number;
  type: 'task_assigned' | 'task_updated' | 'project_update' | 'mention' | 'deadline' | 'system';
  title: string;
  message: string;
  link?: string;
  is_read: boolean;
  created_at: string;
}

export interface AuditLog {
  id: number;
  user_id: number | null;
  user_name?: string | null;
  user_email?: string | null;
  action_type: string;
  entity_type: string;
  entity_id: number;
  details?: unknown;
  created_at: string;
}

export interface Announcement {
  id: number;
  title: string;
  content?: string;
  body?: string;
  author_name?: string;
  created_at: string;
}

export interface VelocityPoint {
  name: string;
  completed: number;
}

export interface Analytics {
  budgetDistribution: { venture: string; color: string; total_budget: number }[];
  monthlyPerformance?: { name: string; tasks: number; projects: number }[];
  taskVelocity: VelocityPoint[];
  userDistribution: { name: string; value: number; color: string }[];
  recentActivity?: { id?: number; action: string; created_at: string }[];
  announcements?: Announcement[];
}

export interface Venture {
  id: number;
  name: string;
  slug: string;
  primary_color?: string | null;
}

/** A task as shown in a person's activity list (`GET /team-members/:id`). */
export interface UserTaskActivity {
  id: number;
  title: string;
  status: TaskStatus;
  priority: Priority;
  updated_at: string;
}

/** A chat message, as returned by the API and broadcast over the socket. */
export interface ChatMessage {
  id: number;
  sender_id: number;
  sender_name: string;
  content: string;
  created_at: string;
  receiver_id?: number | null;
  venture_id?: number | null;
  /** Socket payloads carry the room as `ventureId` (a venture id or 'global'). */
  ventureId?: number | 'global' | null;
  venture_name?: string | null;
}

// ==========================================
// FENIXA SOFTWARE SUITE TYPES
// ==========================================

export type IssueType = 'epic' | 'story' | 'task' | 'bug' | 'subtask';
export type SprintStatus = 'planned' | 'active' | 'completed';
export type ReleaseStatus = 'unreleased' | 'released' | 'archived';
export type RetroCategory = 'went_well' | 'to_improve' | 'action_item';
export type IssueLinkType = 'blocks' | 'is_blocked_by' | 'relates_to' | 'duplicates';

export interface IssueLink {
  id: number;
  link_type: IssueLinkType;
  source_task_id: number;
  target_task_id: number;
  target_key?: string;
  target_title: string;
  target_status: TaskStatus;
  target_type: IssueType;
}

export interface IssueSubtask {
  id: number;
  issue_key?: string;
  title: string;
  status: TaskStatus;
  priority: Priority;
  assigned_to?: number;
  assigned_to_name?: string;
}

export interface SoftwareEpic {
  id: number;
  project_id: number;
  venture_id: number;
  key: string;
  title: string;
  summary?: string;
  prd_content?: string;
  status: 'draft' | 'in_review' | 'approved' | 'in_progress' | 'completed';
  priority: Priority;
  owner_name?: string;
  owner_avatar?: string;
  project_name?: string;
  venture_name?: string;
  total_issues: number;
  completed_issues: number;
  total_points: number;
  completed_points: number;
  created_at: string;
}

export interface SoftwareSprint {
  id: number;
  project_id: number;
  venture_id: number;
  name: string;
  goal?: string;
  status: SprintStatus;
  start_date?: string;
  end_date?: string;
  project_name?: string;
  total_issues: number;
  completed_issues: number;
  total_points: number;
  completed_points: number;
  created_at: string;
}

export interface SprintRetroNote {
  id: number;
  sprint_id: number;
  author_id: number;
  author_name: string;
  author_avatar?: string;
  category: RetroCategory;
  content: string;
  created_at: string;
}

export interface SoftwareRelease {
  id: number;
  project_id: number;
  venture_id: number;
  version_name: string;
  description?: string;
  status: ReleaseStatus;
  release_date?: string;
  release_notes?: string;
  project_name?: string;
  total_issues: number;
  completed_issues: number;
  created_at: string;
}

export interface SoftwareIssue {
  id: number;
  title: string;
  description?: string;
  status: TaskStatus;
  priority: Priority;
  assigned_to?: number;
  assigned_by?: number;
  assigned_to_name?: string;
  assigned_to_avatar?: string;
  venture_id: number;
  project_id: number;
  project_name?: string;
  issue_key?: string;
  issue_type: IssueType;
  story_points?: number;
  sprint_id?: number;
  sprint_name?: string;
  sprint_status?: SprintStatus;
  epic_id?: number;
  epic_title?: string;
  epic_key?: string;
  release_id?: number;
  release_version?: string;
  estimate_hours?: number;
  time_spent_hours?: number;
  resolution?: string;
  environment?: string;
  steps_to_reproduce?: string;
  acceptance_criteria?: string;
  board_order?: number;
  assignees: TaskAssignee[];
  comment_count?: number;
  subtask_count?: number;
  created_at: string;
  due_date?: string;
}

export interface TaskComment {
  id: number;
  task_id: number;
  author_id: number;
  author_name: string;
  author_avatar?: string;
  content: string;
  created_at: string;
}

export interface SoftwareMetricsData {
  types: { type: string; count: number }[];
  statuses: { status: string; count: number }[];
  velocity: { id: number; name: string; committed_points: number; completed_points: number }[];
}

// ==========================================
// PHASE 1: WORKFLOWS, SDLC & WORK REPORTS
// ==========================================

export interface WorkflowStatusDef {
  id?: number;
  key: string;
  name: string;
  category: 'todo' | 'in_progress' | 'done';
  color: string;
  sort_order: number;
  is_initial?: boolean;
  is_terminal?: boolean;
  allow_reopen?: boolean;
  pos_x?: number;
  pos_y?: number;
}

export interface WorkflowTransitionDef {
  id?: number;
  from_status_id?: number | null;
  to_status_id?: number;
  from_key?: string | null;
  to_key?: string;
  name: string;
  allowed_levels?: number[];
  require_comment?: boolean;
  require_approval?: boolean;
}

export interface WorkflowDef {
  id: number;
  venture_id?: number | null;
  project_id?: number | null;
  name: string;
  description?: string;
  status: 'draft' | 'published' | 'archived';
  version: number;
  venture_name?: string;
  project_name?: string;
  status_count?: number;
  transition_count?: number;
  statuses?: WorkflowStatusDef[];
  transitions?: WorkflowTransitionDef[];
}

export interface WorkflowApproval {
  id: number;
  task_id: number;
  task_title: string;
  issue_key?: string;
  transition_name: string;
  requester_name: string;
  status: 'pending' | 'approved' | 'rejected';
  created_at: string;
}

export interface SdlcTemplate {
  id: number;
  slug: string;
  name: string;
  category: 'traditional' | 'modern' | 'hybrid';
  description: string;
  default_phases: string[];
}

export interface ProjectPhase {
  id: number;
  project_id: number;
  phase_key: string;
  name: string;
  sort_order: number;
  status: 'pending' | 'in_progress' | 'completed' | 'blocked';
  owner_name?: string;
  approver_name?: string;
  approval_required: boolean;
  completion_pct: number;
  entry_criteria?: string;
  exit_criteria?: string;
}

export interface WorkReport {
  id: number;
  user_id: number;
  employee_name?: string;
  venture_id?: number;
  venture_name?: string;
  project_id?: number | null;
  project_name?: string;
  report_date: string;
  work_completed: string;
  work_in_progress?: string;
  pending_work?: string;
  planned_next_work?: string;
  blockers?: string;
  dependencies?: string;
  estimated_hours?: number;
  actual_hours?: number;
  status: 'draft' | 'submitted' | 'under_review' | 'approved' | 'changes_requested' | 'resubmitted';
  reviewer_feedback?: string;
  reviewer_name?: string;
}

// ==========================================
// PHASE 2: ADVANCED PROJECT PLANNING
// ==========================================

export interface WbsItem {
  id: number;
  title: string;
  status: TaskStatus;
  priority: Priority;
  wbs_code: string;
  planned_start?: string;
  planned_end?: string;
  baseline_start?: string;
  baseline_end?: string;
  estimate_hours?: number;
  time_spent_hours?: number;
  dependency_type?: 'FS' | 'SS' | 'FF' | 'SF';
  lag_days?: number;
  assigned_to_name?: string;
  es: number;
  ef: number;
  slack: number;
  isCritical: boolean;
  durationDays: number;
  scheduleVarianceDays: number;
}

export interface ProjectBaseline {
  id: number;
  project_id: number;
  name: string;
  created_by_name?: string;
  created_at: string;
}

export interface CapacityMember {
  id: number;
  full_name: string;
  department?: string;
  designation?: string;
  allocated_hours: number;
  weekly_capacity: number;
  available_hours: number;
  utilization_pct: number;
}

export interface PortfolioProject {
  id: number;
  name: string;
  status: string;
  health_status?: string;
  lifecycle_state?: string;
  venture_name?: string;
  start_date?: string;
  end_date?: string;
  total_tasks: number;
  completed_tasks: number;
}

// ==========================================
// PHASE 3: QUALITY, DEVSECOPS & ITSM
// ==========================================

export interface TestCase {
  id: number;
  project_id: number;
  requirement_task_id?: number | null;
  requirement_title?: string;
  requirement_key?: string;
  title: string;
  expected_result?: string;
  priority: Priority;
  last_status?: 'passed' | 'failed' | 'blocked' | 'skipped' | null;
  execution_count?: number;
}

export interface TraceabilityRow {
  id: number;
  issue_key?: string;
  title: string;
  issue_type: string;
  status: string;
  test_cases: { test_case_id: number; title: string; last_status?: string | null }[];
}

export interface SecurityCheck {
  id: number;
  project_id: number;
  release_version?: string;
  check_type: 'threat_model' | 'sast' | 'dast' | 'dependency_audit' | 'pen_test';
  status: 'pending' | 'passed' | 'failed' | 'waived';
  findings_summary?: string;
  verified_by_name?: string;
}

export interface ServiceTicket {
  id: number;
  ticket_key: string;
  title: string;
  description?: string;
  category: 'incident' | 'service_request' | 'change' | 'problem';
  severity: 'sev1' | 'sev2' | 'sev3' | 'sev4';
  status: 'open' | 'triaged' | 'in_progress' | 'resolved' | 'closed';
  requester_name?: string;
  assignee_name?: string;
  project_name?: string;
  sla_due_at?: string;
  sla_breached?: boolean;
  created_at: string;
}

// ==========================================
// PHASE 4: AUTOMATION & FEATURE FLAGS
// ==========================================

export interface FeatureFlag {
  id: number;
  key: string;
  name: string;
  description?: string;
  enabled: boolean;
  venture_name?: string;
}

export interface AutomationRule {
  id: number;
  name: string;
  trigger_event: string;
  action_type: string;
  is_active: boolean;
  project_name?: string;
  venture_name?: string;
  run_count?: number;
}

export interface AutomationRun {
  id: number;
  rule_id: number;
  rule_name: string;
  trigger_event: string;
  entity_type: string;
  entity_id: number;
  status: 'success' | 'failed' | 'skipped';
  executed_at: string;
}

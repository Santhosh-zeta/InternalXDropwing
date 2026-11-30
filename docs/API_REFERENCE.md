# InternalX — API Reference

Base URL: `/api`. All endpoints except `/api/health`, `/api/ready`, and public `/api/auth/*` routes require authentication via `internalx_token` httpOnly cookie or `Authorization: Bearer <jwt>`.

## Mounted Route Modules (`backend/src/server.js`)

| Prefix | Route File | Purpose |
| :--- | :--- | :--- |
| `/api/auth` | `auth.routes.js` | Config, login, OTP verify, Google OAuth, register, forgot/reset password, logout, `/me` |
| `/api/team-members` | `user.routes.js`, `team_rate.routes.js` | User directory, invites, approvals, updates, deletion, venture list, `PUT /:id/rate` |
| `/api/projects` | `project.routes.js` | Project CRUD, membership, milestones |
| `/api/tasks` | `task.routes.js` | Task CRUD, multi-assignees, subtasks |
| `/api/software` | `software.routes.js` | Fenixa-only Epics/PRDs, Sprints, Retros, Releases, Issues, Comments, Links, Subtasks, Watchers, Activity, Metrics |
| `/api/sdlc` | `sdlc.routes.js` | Fenixa-only Universal SDLC Methodology Engine (17 templates & phase gates) |
| `/api/workflows` | `workflow.routes.js` | Configurable Workflow & Approval Engine (draft/publish, project assignment, backend-enforced transitions) |
| `/api/work-reports` | `work_report.routes.js` | Daily Work-Done Reporting (draft/submit/review, missing reports, CSV export) |
| `/api/planning` | `planning.routes.js` | Advanced Project Planning (WBS, CPM critical path, baselines, calendars, capacity, portfolio) |
| `/api/quality` | `quality.routes.js` | Fenixa-only QA Test Cases, Executions, V-Model Traceability Matrix & DevSecOps Security Gates |
| `/api/itsm` | `itsm.routes.js` | ITSM Service Desk (incidents, service requests, SLA tracking, scoped L9 client support) |
| `/api/automation` | `automation.routes.js` | Enterprise Feature Flags (L1/L2) & Declarative Event-Driven Automation Rules/Runs (L1–L5) |
| `/api/timesheets` | `timesheet.routes.js` | Time logging, submission, manager approval/rejection |
| `/api/documents` | `document.routes.js` | Document metadata upload & listing |
| `/uploads` | `uploads.routes.js` | Authenticated document downloads; static `/uploads/avatars` |
| `/api/invoices` | `invoice.routes.js` | Timesheet-derived invoice generation |
| `/api/budget` | `budget.routes.js` | Project budget & rate-based cost rollups |
| `/api/platform-metrics` | `analytics.routes.js` | Global & venture dashboard metrics |
| `/api/strategy` | `strategy.routes.js` | OKRs, key results, strategic risks |
| `/api/kpis` | `kpis.routes.js` | Department KPIs |
| `/api/client-portal` | `client_portal.routes.js` | L9 Client portal data |
| `/api/chat` | `chat.routes.js` | Chat channels & message history/sending |
| `/api/notifications` | `notifications.routes.js` | Notification list, read state, user preferences |
| `/api/learning` | `learning.routes.js` | Learning Hub checklists, resources, feedback |
| `/api/search` | `search.routes.js` | Scoped full-text search |
| `/api/assistant` | `assistant.routes.js` | Ask InternalX SSE chat & notes-to-tasks |
| `/api/action-logs` | `audit.routes.js` | Audit log viewer (L1/L2) |
| `/api/admin` | `admin.routes.js` | `/system-status` self-check diagnostics (L1/L2) |
| `/api/health`, `/api/ready` | `server.js` | Liveness and DB+migration readiness probes |

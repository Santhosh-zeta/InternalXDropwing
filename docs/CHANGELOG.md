# InternalX — Implementation Changelog

## [Unreleased] — `feat/fenixa-software-studio`
### Added
- **Phase 5 — Production Hardening, Lint Cleanliness & Live E2E Verification**:
  - Verified live dev server (`scripts/dev.sh`) serving `/api/ready` (`HTTP 200`) and all Phase 1–4 route groups (`/api/workflows`, `/api/sdlc/templates`, `/api/work-reports`, `/api/planning/portfolio`, `/api/quality/checks`, `/api/itsm/tickets`, `/api/automation/flags`) with authentication enforcement (`HTTP 401`).
  - Rebuilt Next.js static export (`out/` -> `backend/public/frontend-build`) with zero TypeScript, ESLint, or build errors.
- **Phase 4 — Event-Driven Automation & Feature Flags**:
  - Migration `0017_phase4_automation_flags.sql` (`feature_flags`, `automation_rules`, `automation_runs`), synced with `deployment/postgres/init/`.
  - Declarative `automation.service.js` (`emitAutomationEvent`) wired into workflow transitions and ITSM ticket creation, with loop prevention and strict venture isolation.
  - `/api/automation/*` ([automation.routes.js](file:///home/ashwin/Documents/GitHub/InternalXDropwing/backend/src/routes/automation.routes.js), [automation.controller.js](file:///home/ashwin/Documents/GitHub/InternalXDropwing/backend/src/controllers/automation.controller.js)) and frontend `Automation & Flags` ([AutomationView.tsx](file:///home/ashwin/Documents/GitHub/InternalXDropwing/frontend/src/app/dashboard/AutomationView.tsx)).
  - Automated test suite `backend/tests/phase4.test.js`.
- **Phase 3 — Quality Traceability, DevSecOps & ITSM**:
  - Migration `0016_phase3_qa_itsm.sql` (`test_cases`, `test_executions`, `security_checks`, `service_tickets`), synced with `deployment/postgres/init/`.
  - `/api/quality/*` ([quality.routes.js](file:///home/ashwin/Documents/GitHub/InternalXDropwing/backend/src/routes/quality.routes.js), [quality.controller.js](file:///home/ashwin/Documents/GitHub/InternalXDropwing/backend/src/controllers/quality.controller.js)) — Fenixa-scoped test cases, test executions, requirement traceability matrix, and DevSecOps security gates.
  - `/api/itsm/*` ([itsm.routes.js](file:///home/ashwin/Documents/GitHub/InternalXDropwing/backend/src/routes/itsm.routes.js), [itsm.controller.js](file:///home/ashwin/Documents/GitHub/InternalXDropwing/backend/src/controllers/itsm.controller.js)) — Service desk tickets with automatic SLA targets (`sev1`–`sev4`), breach detection, and scoped L9 client support.
  - Frontend `QA & DevSecOps` ([TraceabilityView.tsx](file:///home/ashwin/Documents/GitHub/InternalXDropwing/frontend/src/app/dashboard/software/TraceabilityView.tsx)) and `Service Desk` ([ItsmView.tsx](file:///home/ashwin/Documents/GitHub/InternalXDropwing/frontend/src/app/dashboard/ItsmView.tsx)).
  - Automated test suite `backend/tests/phase3.test.js`.
- **Phase 2 — Advanced Project Planning, Requirements & Design**:
  - Migration `0015_phase2_planning.sql` (WBS & baseline columns on `tasks`, `work_calendars`, `calendar_holidays`, `resource_allocations`, `project_baselines`), synced with `deployment/postgres/init/`.
  - `/api/planning/*` endpoints ([planning.routes.js](file:///home/ashwin/Documents/GitHub/InternalXDropwing/backend/src/routes/planning.routes.js), [planning.controller.js](file:///home/ashwin/Documents/GitHub/InternalXDropwing/backend/src/controllers/planning.controller.js)) with WBS hierarchy, Critical Path Method (CPM) forward/backward pass, schedule/effort variance, transactional baselines, working-day calendars/holidays, venture-scoped resource capacity/allocations, and portfolio roadmap.
  - Frontend `Planning & Gantt` view ([PlanningView.tsx](file:///home/ashwin/Documents/GitHub/InternalXDropwing/frontend/src/app/dashboard/planning/PlanningView.tsx)) registered in `menu.tsx`.
  - Automated test suite `backend/tests/planning.test.js`.
- **Phase 1 — Universal Workflow Engine & Operational Foundation**:
  - Migrations `0011_work_items_phase1.sql` through `0014_work_reports_and_project_health.sql` (synced with `deployment/postgres/init/`).
  - Work-item extensions (18 types, 11 link types, BFS circular-dependency guard, watchers, activity history).
  - Configurable Workflow & Approval Engine (`/api/workflows/*`, `WorkflowsView.tsx`) with backend-enforced transitions, role gates, required comments/fields, and multi-approver decisions.
  - Universal SDLC Methodology Engine (`/api/sdlc/*`, `SdlcView.tsx`) with 17 Traditional/Modern/Hybrid templates, versioned history, and phase gates.
  - Daily Work-Done Reporting (`/api/work-reports/*`, `WorkReportsView.tsx`) with draft/submit/review lifecycle, missing-report tracking, and CSV export.
  - Project Health & Closure (`PATCH /api/projects/:id/health`) requiring explainable reasons for health changes.
  - Automated test suite `backend/tests/phase1.test.js`.
- **Fenixa Solutions Engineering Suite**: Migration `0010_fenixa_software_suite.sql`, `/api/software/*` routes (`fenixaOnly` + `internalOnly` scoped), and 7 dedicated mobile-responsive pages (`Scrum Board`, `Backlog & Sprints`, `PRDs & Epics`, `Roadmap`, `QA & Defects`, `Releases`, `Velocity & Retros`) with `IssueDetailModal`.
- **Multi-Theme System**: 7 synchronized themes (`dark`, `light`, `fenixa`, `midnight`, `emerald`, `sunset`, `system`) with header `ThemeSwitcher` and Settings Theme Gallery.
- **Phase 0 Audit & Documentation**: Added 13 architecture, schema, API, RBAC, security, gap-analysis, roadmap, and testing documents in `docs/`.

### Fixed
- **PostCSS Config Lint Error** ([postcss.config.mjs](file:///home/ashwin/Documents/GitHub/InternalXDropwing/frontend/postcss.config.mjs)): Removed pre-existing obfuscated snippet and unused `createRequire`/`module` shims so `npm run lint` passes cleanly with exit code `0`.
- **OTP Verification Timezone Bug** (`backend/src/controllers/auth.controller.js`): Computed `otp_expired` in PostgreSQL (`otp_expires_at <= CURRENT_TIMESTAMP`) instead of JS `new Date()`, fixing `auth.test.js` when Node and PostgreSQL timezones differ.

# InternalX — Implementation Roadmap

## Phase 0 — Audit & Foundation (Current — Completed)
- Complete codebase, DB, API, RBAC, and security audit.
- Establish baseline test/build/lint metrics.
- Publish all 13 Phase 0 architecture and planning documents.
- **Gate**: Present Phase 0 deliverables for user approval before starting Phase 1.

## Phase 1 — Universal Workflow Engine & Operational Foundation (P0)
1. **Baseline Stabilization**: Investigate and fix `tests/auth.test.js` OTP failure; add `backend/tests/software.test.js` for Fenixa Engineering Suite; add pagination & circular-link protection to `/api/software/*`.
2. **Unified Work-Item Architecture**: Extend `tasks` / `task_links` with configurable work-item types, watchers, labels, custom fields, and cycle detection.
3. **Configurable Workflow & Approval Engine**: Versioned SQL migrations for `workflows`, `workflow_statuses`, `workflow_transitions`, `workflow_approvals`; backend transition enforcement; visual workflow builder UI.
4. **Universal SDLC Methodology Engine**: Configurable project methodology templates (Waterfall, V-Model, Spiral, Iterative, Incremental, Prototyping, RAD, Big Bang, Agile, Scrum, Kanban, Scrumban, XP, Lean, DevOps, DevSecOps, Hybrid) with phase gates and deliverables.
5. **Daily Work-Done Reporting**: Employee daily reports, lifecycle (`draft` -> `submitted` -> `approved`), manager review, exports, and reminders.
6. **Project Management Enhancements**: Project health indicators, closure checklists, and archival.

## Phase 2 — Advanced Project Planning, Requirements & Design (P1)
- Work Breakdown Structure (WBS) & hierarchical plans.
- Interactive Gantt charts, resource/working-day calendars, capacity planning, baselines, schedule/cost variance, critical path analysis, and portfolio roadmaps.

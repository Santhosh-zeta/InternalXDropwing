# InternalX — Current State Audit (Phase 0 Baseline)

**Audit Date**: 2026-11-30  
**Branch**: `feat/fenixa-software-studio`

## 1. Baseline Build, Lint, Type-Check & Test Results

| Check | Command | Result | Notes |
| :--- | :--- | :--- | :--- |
| **Backend Tests** | `TEST_DATABASE_URL=.../internalx_test npm test` | **26/27 suites passed** (`394/395` tests) | 1 pre-existing failure in `tests/auth.test.js` (`login + OTP › the correct OTP completes login and sets a strict httpOnly cookie`, received `401` instead of `200`). `schema-equivalence.test.js` passed. |
| **Frontend TypeCheck** | `cd frontend && npx tsc --noEmit` | **Passed** (0 errors) | Clean across all pages and `dashboard/software/*`. |
| **Frontend Lint** | `cd frontend && npm run lint` | **Exited 1** (1 error, 6 warnings) | All errors/warnings are in pre-existing `frontend/postcss.config.mjs`. `src/` has 0 errors. |
| **Frontend Build** | `cd frontend && npm run build` | **Passed** (9/9 static pages) | Next.js 16.4.5 Turbopack static export succeeded. |
| **Mobile (Flutter)** | `which flutter` | **Cannot be verified** | Flutter SDK is not installed in this environment. |

## 2. Classification Summary

- **Fully Implemented & Verified**: Invite-only onboarding, 9-level RBAC (`scope.js`), projects/tasks/timesheets/documents, invoices/budget/strategy/KPIs/client portal, Socket.IO chat, AI assistant (Anthropic/OpenAI/Gemini), global search, Learning Hub, audit logs, 7 UI themes, and Fenixa Engineering Suite (Scrum Board, Backlog & Sprints, PRDs & Epics, Roadmap, QA & Defects, Releases, Velocity & Retros).
- **Implemented but Needs Enhancement**:
  - `backend/src/controllers/software.controller.js`: Needs `express-validator` schemas, pagination on large lists, circular link prevention on `task_links`, and automated Jest test coverage (`software.test.js`).
  - `frontend/postcss.config.mjs`: Pre-existing ESLint failure.
  - `frontend/src/app/dashboard/InvoicesView.tsx`: Single currency/USD formatting, no payment status tracking (`docs/HANDOFF.md`).
- **Partially Implemented / Missing (Target Phases)**:
  - Configurable Workflow & Approval Engine (`Phase 1`).
  - Universal SDLC Methodology Templates (`Phase 1`).
  - Daily Work-Done Reporting (`Phase 1`).
  - Project Health, Closure Checklist, and WBS/Gantt/Critical Path (`Phase 1–2`).
- **Cannot Be Verified**: Mobile Flutter app compilation/analysis (`mobile/`).

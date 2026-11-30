# InternalX — Architecture Decisions (ADR Log)

## ADR-001: Modular Monolith over Microservices
- **Decision**: Retain the Express 4 modular monolith (`routes` -> `controllers` -> `services` -> `pg` pool) with static Next.js export served on the same origin.
- **Rationale**: Simplifies deployment, eliminates cross-service auth/CORS complexity, and allows transactional PostgreSQL queries across ventures, projects, and audit logs.

## ADR-002: Database-Backed Per-Request Scope (`scope.js`)
- **Decision**: Re-query user level, active status, venture, and project membership on every request via `withScope` rather than trusting JWT payload claims.
- **Rationale**: Ensures immediate effect for demotions, venture transfers, and account deactivation.

## ADR-003: Fenixa Engineering Suite Isolation & Task Table Extension
- **Decision**: Extend `tasks` with agile columns (`issue_key`, `issue_type`, `story_points`, `sprint_id`, `epic_id`, `release_id`, etc.) and gate `/api/software/*` + the `Engineering` sidebar group exclusively to Fenixa Solutions (`slug = 'fenixa'`) and L1/L2 oversight.
- **Rationale**: Preserves a single unified `tasks` table for cross-cutting features (search, timesheets, AI assistant, notifications) while keeping Fenixa's Jira-like SDLC workflows isolated from other ventures.

## ADR-004: Phase 1 Unified Work-Item & Workflow Engine Direction
- **Decision**: Evolve `tasks` + `task_links` + `task_comments` into a configurable work-item foundation with a backend-enforced workflow engine (`workflows`, `workflow_statuses`, `workflow_transitions`, `workflow_approvals`) and configurable SDLC methodology templates, rather than creating disconnected per-methodology tables.
- **Rationale**: Prevents duplicate task systems and guarantees backend-enforced status transitions and approval gates across all methodologies.

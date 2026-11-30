# InternalX — Testing Strategy

## 1. Backend Integration & Unit Tests (`backend/tests/`)
- **Framework**: Jest 30 + Supertest (`--runInBand --forceExit`) against a dedicated disposable PostgreSQL database (`TEST_DATABASE_URL`).
- **Existing Coverage**: 27 test suites (395 tests) covering auth, OTP/rate limiters, CSRF, IDOR matrix, data isolation/leaks, scope unit logic, money/rates, schema equivalence, AI providers/assistant, search, digest, and uploads.
- **Required Additions (Phase 1)**:
  - `software.test.js`: Verify `fenixaOnly` isolation (Dropwing/PerSyniX/Grovia/Client rejected with 403), epic/sprint/release/issue/subtask/link CRUD, and circular-link rejection.
  - `workflow.test.js`: Verify backend transition enforcement, role-based transition gates, and approval thresholds.
  - `work-reports.test.js`: Verify daily report lifecycle and venture/manager scoping.

## 2. Frontend Verification (`frontend/`)
- **Static Checks**: `npx tsc --noEmit`, `npm run lint`, and `npm run build` (Next.js static export).
- **E2E Smoke Suite**: Playwright (`frontend/e2e/smoke.mjs`) against a booted server at 1440px and 390px viewports across L1, L3, L5, L7, and L9 accounts.

## 3. Mobile Verification (`mobile/`)
- Run `flutter analyze` and `flutter test` in an environment with Flutter SDK 3.x installed before releasing mobile builds.

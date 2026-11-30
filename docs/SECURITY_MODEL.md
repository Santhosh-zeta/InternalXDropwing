# InternalX — Security Model

## Implemented Controls

1. **Authentication & Sessions**:
   - Passwords hashed with `bcryptjs`; invites use 72-hour single-use hashed tokens (`invite_token_hash`); login requires email + password + 6-digit OTP (`otp_attempts` lockout).
   - HS256 JWTs stored in `httpOnly; SameSite=Strict` cookies (`internalx_token`) on web, or `Authorization: Bearer` on mobile, with server-side revocation in `sessions`.
2. **Authorization & Multi-Venture Isolation**:
   - `withScope` re-reads `access_level`, `venture_id`, `is_active`, and `project_members` from PostgreSQL on every request—never trusting JWT claims or request body IDs.
   - `/api/software/*` enforces `internalOnly` and `fenixaOnly` (`ventures.slug = 'fenixa'` or `scope.global`), plus `resolveProjectAndVenture` and `taskWhere`/`projectWhere` on all queries.
3. **HTTP & Transport Hardening** (`backend/src/server.js`):
   - `helmet` with strict CSP (`useDefaults: false`), HSTS, `same-origin` CORP/COOP, HTTPS redirect in production, CORS allowlist, and CSRF origin guard (`csrf.middleware.js`).
   - Dedicated auth rate limiters + global per-user `apiLimiter` (`rateLimit.middleware.js`).
4. **File & Data Protection**:
   - Upload allowlists and magic-byte validation (`upload.middleware.js`), authenticated document downloads (`uploads.routes.js`), Pino log redaction, and `audit_logs` for privileged actions.
5. **Known Gaps Identified in Audit**:
   - `tests/auth.test.js` currently has 1 failing OTP verification test in baseline (`Expected: 200, Received: 401`) requiring investigation.
   - No malware scanning on uploaded files; local disk storage only.
   - `express-validator` schemas are not uniformly applied to all newer `/api/software/*` payloads (currently using controller-level allowlist checks).

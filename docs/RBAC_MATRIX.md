# InternalX — RBAC Matrix

Enforced server-side on every request by `backend/src/utils/scope.js` (`scopeFor`, `withScope`, `internalOnly`, `atLeast`, and SQL predicates) and `backend/src/utils/canManageUser.js`.

| Level | Role | Scope Tier | Visibility & Key Permissions |
| :-: | :--- | :--- | :--- |
| **1** | **Super Admin** | Global | All ventures, all rows, user/rate management, audit logs, system status, Fenixa Engineering |
| **2** | **Managing Director** | Global | All ventures, all rows, user management (below L2), audit logs, system status, Fenixa Engineering |
| **3** | **Admin** | Venture Admin | Own venture only; manages L4–L9 users & hourly rates in own venture; Fenixa Engineering (if Fenixa) |
| **4** | **CXO** | Venture Admin | Own venture only; strategy, OKRs, KPIs, budget, approvals; Fenixa Engineering (if Fenixa) |
| **5** | **Manager** | Venture Admin | Own venture only; project/task management, timesheet approvals, reports, sprint/issue deletion (if Fenixa) |
| **6** | **Executive Staff** | Staff | Own venture, member projects only, assigned/created tasks, own timesheets; Fenixa Engineering (if Fenixa) |
| **7** | **Staff** | Staff | Own venture, member projects only, assigned/created tasks, own timesheets; Fenixa Engineering (if Fenixa) |
| **8** | **Intern** | Staff | Own venture, member projects only, assigned/created tasks, own timesheets, Learning Hub; read/comment/retro in Fenixa Engineering |
| **9** | **Client** | Client | Assigned projects only, client-assigned tasks, `client_visible` documents, own project invoices; no internal chat, no staff directory, no Fenixa Engineering |

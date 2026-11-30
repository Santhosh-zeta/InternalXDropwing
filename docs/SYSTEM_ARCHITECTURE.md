# InternalX — System Architecture

## 1. Overview

**InternalX** is a modular-monolith, multi-venture enterprise operating system for **Dropwing Groups** (Dropwing Design Studio, Fenixa Solutions, PerSyniX, Grovia). It serves a Next.js 16 static web application and a Flutter 3 mobile application from a single Express 4 + Socket.IO backend backed by PostgreSQL 16.

```
┌───────────────────────────┐       ┌───────────────────────────┐
│  Web Client (Next.js 16)  │       │  Mobile Client (Flutter 3)│
│  Static Export (out/)     │       │  Riverpod + Dio + GoRouter│
│  httpOnly Cookie Auth     │       │  Bearer JWT Auth          │
└─────────────┬─────────────┘       └─────────────┬─────────────┘
              │ Same-origin HTTP/WS               │ HTTPS / WSS
              ▼                                   ▼
┌───────────────────────────────────────────────────────────────┐
│               Express 4 + Socket.IO (Node 20+)                │
│  Helmet/CSP · CSRF · Rate Limiters · Pino · Scope Middleware  │
│  20 Mounted API Routers · AI Assistant · In-Process Scheduler │
└─────────────────────────────┬─────────────────────────────────┘
                              │ pg Pool
                              ▼
┌───────────────────────────────────────────────────────────────┐
│                        PostgreSQL 16                          │
│      32 Tables · Checksummed SQL Migrations (0001–0010)       │
└───────────────────────────────────────────────────────────────┘
```

## 2. Core Platform Layers

### Web Application (`frontend/`)
- **Framework**: Next.js 16 (`output: "export"`), React 19, TypeScript 5, Tailwind CSS v4.
- **Routing**: Auth routes (`/login`, `/register`, `/forgot-password`, `/reset-password`) and a unified dashboard shell (`/dashboard?view=<id>`) driven by `frontend/src/app/dashboard/menu.tsx`.
- **Theming**: 7 runtime themes (`dark`, `light`, `fenixa`, `midnight`, `emerald`, `sunset`, `system`) via CSS custom properties in `globals.css`, `frontend/src/lib/theme.ts`, `ThemeSwitcher.tsx`, and `PreferencesTab.tsx`.
- **State & Networking**: `AuthUserContext`, `RequireAuth`, `SocketProvider`, and Axios (`frontend/src/lib/api.ts`) with `withCredentials: true`.

### Backend API (`backend/`)
- **Entrypoint**: `backend/src/server.js` validates environment config (`config/env.js`), runs pending SQL migrations (`migrate.js`), bootstraps initial Super Admin (`services/bootstrap.js`), starts hourly session cleanup (`services/session.service.js`), starts the cron scheduler (`services/scheduler.js`), and serves `backend/public/frontend-build`.
- **Data Isolation**: `backend/src/utils/scope.js` (`withScope`, `internalOnly`, `atLeast`, SQL predicates) re-reads user level, venture, and project membership from PostgreSQL on every request.
- **Real-Time**: `backend/src/socket.js` authenticates Socket.IO connections via `auth.token`, `Bearer` header, or `internalx_token` cookie, joining `dm_<userId>`, `global`, and allowed `venture_<id>` rooms.
- **AI Layer**: `backend/src/services/ai/` abstracts Anthropic, OpenAI, and Google Gemini for `services/assistant/` (SSE streaming chat, scoped read-only tools, notes-to-tasks) and `services/digest.js`.

### Mobile Application (`mobile/`)
- **Architecture**: Feature-first clean layout (`mobile/lib/features/*`) across 22 modules using Riverpod, GoRouter, Dio (`Authorization: Bearer`), Freezed, Hive, and Firebase Messaging, plus an offline `DemoInterceptor`.

### Deployment (`Dockerfile`, `docker-compose.yml`, `deployment/`)
- Multi-stage Docker build (non-root `node` user, `tini`, `read_only: true`, `cap_drop: ALL`, loopback port `127.0.0.1:5000`), PostgreSQL 16 (`pgdata` volume), persistent `uploads` volume, backup/restore scripts (`deployment/backup/`), and Cloudflare Tunnel config (`deployment/cloudflare/`).

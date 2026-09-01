# ECM-JIRA Application Architecture

**Describes the code as of `main` @ `8954753` (September 2026).**

This document was originally a *restructuring proposal*: a "current state
assessment" of a monolithic prototype plus a "target architecture" to move it
toward. That restructure is finished. The document has been rewritten to
describe what exists, because a target column that has become the current column
is not documentation, it is fiction. The original plan is preserved, dated and
marked historical, in [`PROJECT_PLAN.md`](PROJECT_PLAN.md).

---

## 1. Tech stack

Read from `package.json`. Versions are the declared ranges.

| Layer | Technology | Version |
|---|---|---|
| UI framework | React | `^19.2.0` |
| Build tool / dev server | Vite | `^7.3.1` |
| Component library | MUI (`@mui/material`) | `^7.3.9` |
| Styling engine | Emotion (`@emotion/react`, `@emotion/styled`) | `^11.14` |
| Typeface | `@fontsource-variable/inter` | `^5.3.0` (SIL OFL, self-hosted) |
| Routing | React Router (`react-router-dom`) | `^7.13.0` |
| Rich text | TipTap (`@tiptap/react`, `starter-kit`, `pm`) | `^3.27.3` |
| Backend framework | Express | `^5.2.1` |
| Database driver | `pg` (node-postgres) | `^8.13.1` |
| Database | PostgreSQL | see below |
| Auth | `jsonwebtoken` | `^9.0.3` |
| SSO | `openid-client` `6.8.4`, `@node-saml/node-saml` `5.1.0` | |
| Realtime | `ws` | `^8.21.0` |
| Object storage | `@aws-sdk/client-s3` | `3.1084.0` (optional; local disk otherwise) |
| Mail | `nodemailer` | `^8.0.1` |
| Images | `sharp` | `0.35.3` |
| Test runner | Vitest | `^4.0.18` |
| Lint | ESLint `^9.39.1` (flat config) + stylelint `^16.26.1` | |
| Runtime | Node.js | CI pins **20**; local development on **24** |

**PostgreSQL version is not consistent across environments.** `docker-compose.yml`
and `docker-compose.prod.yml` pin `postgres:16-alpine`; CI's test service is
`postgres:16`; the local install this project is developed against is **18.3**.
All three work in practice — the DDL sticks to long-stable features — but nobody
has audited it for version sensitivity, and local development and CI are not on
the same major version. Worth reconciling.

Styling is **CSS custom properties + co-located stylesheets**, not a CSS-in-JS
system and not Tailwind. `src/styles/variables.css` is the token source of truth;
`src/theme/muiTheme.js` mirrors it in **px** so MUI components land on the same
scale (there is a test that fails when the two diverge).

---

## 2. Repository layout

```
ECM-JIRA/
├── index.html                 Vite entry
├── vite.config.js             dev proxy (/api, /ws) + Vitest two-project config
├── eslint.config.js           flat config, 4 blocks
├── stylelint.config.mjs       typography-token rule
├── docker-compose.yml         local postgres
├── docker-compose.prod.yml    app + postgres (+ optional nginx)
├── Dockerfile                 multi-stage: build frontend → run API serving /dist
├── nginx.conf.example
├── .env.example
│
├── scripts/
│   ├── backup-db.sh           cron-friendly pg_dump + retention
│   ├── scan-secrets.mjs       in-repo secret scanner
│   └── typography-baseline.mjs
│
├── server/
│   ├── index.js               288 lines — middleware chain + 89 mounts, no handlers
│   ├── config.js              every env var, + validateConfig/assertValidConfig
│   ├── db.js                  2,291 lines — pool, ?→$n shim, initializeDatabase()
│   ├── seed.js                demo data, gated on SEED_DEMO_DATA
│   ├── serveStatic.js         production SPA serving
│   ├── openapi.js             OpenAPI 3.0 document
│   ├── middleware/            12 files
│   ├── routes/                75 routers, all mounted
│   ├── services/              28 domain services
│   ├── utils/                 7 shared helpers
│   ├── uploads/               local attachment store (gitignored)
│   ├── __tests__/             169 unit suites (mocked db)
│   └── test/                  3 integration suites (real PostgreSQL)
│
└── src/
    ├── main.jsx               BrowserRouter mount
    ├── App.jsx                303 lines — providers + 50 routes, no page logic
    ├── constants.js
    ├── index.css              :root { font-size: 14px }
    ├── api/                   59 modules; client.js is the shared wrapper
    ├── context/               7 contexts × 2 files
    ├── hooks/                 11 hooks
    ├── utils/                 12 pure helpers
    ├── services/              realtimeClient.js (WebSocket client)
    ├── theme/muiTheme.js
    ├── styles/                variables, theme, layout, shared, interactions
    ├── components/            17 subdirectories, 77 files
    ├── pages/                 42 page directories, CSS co-located
    └── test/                  170 frontend suites
```

Two tombstones remain: `src/api/appApi.js` (604 bytes) and `src/App.css`
(1,058 bytes) contain **only a deprecation comment** and have zero importers
anywhere in the repo. They are safe to delete; the refactor that replaced them
completed everything except the final `rm`.

---

## 3. Request path

```
Browser (5173 in dev, via Vite proxy)
   │  fetch  →  src/api/client.js  (injects Authorization: Bearer <jwt>)
   │  ws     →  src/services/realtimeClient.js
   ▼
Express (4000)   ── server/index.js, in registration order ──────────────
   1. requestLogger        correlation id + structured logging
   2. securityHeaders      CSP and friends            (in-house)
   3. corsAllowList        CORS_ALLOWED_ORIGINS       (in-house — the `cors`
                                                       package was removed)
   4. ipAllowlist          IP_ALLOWLIST               (no-op when unset)
   5. express.json         limit 25mb, keeps req.rawBody for webhook HMAC
   6. rateLimit on /api    600 req / 60s per IP
   ─────────────────────────────────────────────────────────────────────
   PUBLIC mounts (before auth):
     /api/health, /api/ready        liveness / readiness
     /api/auth                      + a tighter 60/60s limiter
     /api/invitations               token accept only (public sub-router)
     /api/public                    API-token auth, per-route scopes
     /api/inbound-email  (POST /)   shared-secret, open when unset
     /api/git/webhook               HMAC, open when unset
     /scim/v2                       SCIM 2.0 — 501 unless SCIM_TOKEN set
     /api/openapi.json, /api/docs   spec + HTML browser
   ─────────────────────────────────────────────────────────────────────
   PROTECTED mounts (73 of them), all behind:
     const protect = [authGuard, loadUserRoles, resolveWorkspace]
   ─────────────────────────────────────────────────────────────────────
   Static serving  (only when shouldServeStatic(): NODE_ENV=production
                    or SERVE_STATIC) — express.static(/dist) + SPA
                    fallback whose regex excludes /api
   errorHandler
   ▼
server/db.js  →  pg Pool (max 10)  →  PostgreSQL
```

Two things attach after `app.listen()` rather than to the app:

- **WebSocket hub** — `createRealtimeServer(server)` from
  `server/services/realtime.js`, a `ws` server on path **`/ws`**, JWT-authenticated,
  with rooms and presence.
- **Scheduler** — `startScheduler()` for time-based automation, every 60s by
  default (`SCHEDULER_INTERVAL_MS`). Skipped under test.

There is **no `helmet`, no `morgan`, no `cookie-parser`, no `express.urlencoded`,
and no `cors`**. Every one of those concerns is an in-house, dependency-free
module in `server/middleware/`.

---

## 4. Backend

### 4.1 Mounting model

`server/index.js` contains 89 `app.use()` calls and **zero route handlers**. All
75 routers in `server/routes/` are imported and mounted; none are orphaned.

Routers fall into two shapes:

- **Own-prefix** — `/api/issues`, `/api/sprints`, `/api/projects`, `/api/auth`, …
  The router declares relative paths.
- **Bare `/api` with absolute sub-paths** — 42 protected routers plus 3 public
  ones. `labels.js` declares `/projects/:id/labels` and `/issues/:id/labels`
  itself and is mounted at `/api`. This is how issue- and project-scoped features
  avoid a prefix collision with the core routers.

Consequence worth knowing: several prefixes stack. `/api/issues` is mounted four
times (`issues`, `comments`, `watchers`, `votes`) and `/api/invitations` twice
(public, then protected). Express falls through them in registration order, so
**mount order is behaviour**, not style.

### 4.2 Authorization — two tiers

`server/middleware/authorize.js`.

- **Workspace roles** via `requireRole(...)`, using `loadUserRoles` (reads the
  `members` table by email).
- **Project roles** via `loadProjectRole` + `requireProjectRole(...)` (reads
  `project_members`), or the newer `requireProjectRead` / `requireProjectWrite`
  wrappers. Workspace Admin/Owner bypass project checks.

One `ROLE_RANK` map covers both tiers:

```
Viewer 1  <  Member 2  <  Admin 3  <  Lead 4  <  Owner 5
```

Note the project-level `Lead` outranks the workspace `Admin` **string** — a
project Lead gets full project-admin rights. Workspace ownership is a separate
`is_owner` boolean that bypasses `requireRole` outright; it is a flag, not an
assignable role.

**`requireRole` appears zero times in `server/index.js`.** Mount-level middleware
provides authentication and workspace scoping only; every role check lives inside
its own router. A new router mounted under `protect` is authenticated but
otherwise ungated until you say so.

### 4.3 Database layer

`server/db.js` owns a `pg` connection pool (`max: 10`, 30s idle, 5s connect) with
`SIGINT`/`SIGTERM` shutdown hooks.

- **`convertPlaceholders()`** rewrites SQLite-style `?` to PostgreSQL `$1,$2,…`,
  respecting `?` inside single-quoted literals. Route files write `?`; the
  conversion is transparent.
- **`run()`** auto-appends `RETURNING id` to INSERTs and returns
  `{ lastID, changes }`. On a table with no `id` column, supply an explicit
  `RETURNING <col>` so it doesn't inject one.
- `all()`, `get()`, `withTransaction()`, `columnExists()`, `tableExists()`,
  `getSetting()`, `setSetting()` round out the surface.
- **`initializeDatabase()`** is the whole migration story: it runs on every boot
  and creates all 106 tables idempotently. There is no `server/migrations/`
  directory and no migration runner — a `schema_migrations` table exists but the
  schema is defined imperatively in `db.js`.

Demo seeding (`server/seed.js`) runs only when `SEED_DEMO_DATA=true`, and only
into empty tables.

### 4.4 Error handling and validation

`asyncHandler` wraps every async handler and forwards rejections to
`errorHandler`. `errorHandler` is deliberately blunt: **everything reaching it
becomes `500 { error: 'Internal server error' }`** — it does not inspect
`err.status`. 4xx responses must be returned explicitly from the handler.

Validation is **shared helper functions**, not middleware:
`server/utils/validation.js` exports `isPresent`, `requireFields`, `oneOf`,
`isEmail`, `maxLengthError` and a set of `*_MAX` length constants, called from
inside handlers. `server/utils/httpError.js` (`sendError`) keeps the error body
shape from drifting.

---

## 5. Frontend

### 5.1 Composition

`src/App.jsx` is 303 lines and holds the provider tree plus 50 `<Route>`
definitions — no page logic. Nesting, outermost first:

```
ErrorBoundary
└── AuthProvider
    └── ThemeProvider          (also installs the MUI ThemeProvider)
        └── IssueProvider
            └── SprintProvider
                └── AppDataProvider
                    └── MemberProvider
                        └── NotificationProvider
                            └── <AppContent />   ← Routes
```

Each of the seven contexts is **two files** — `<X>Context.jsx` (context object +
`use<X>()` hook, no components) and `<X>Provider.jsx` (the provider, nothing
else). This is not a stylistic preference: `react-refresh/only-export-components`
is an ESLint error here, and a mixed module opts the app out of Vite fast
refresh. Hook names are idiomatic rather than mechanical — `useIssues`,
`useSprints`, `useMembers`, `useNotifications`, `useAppData`, `useAuth`,
`useTheme`.

42 page directories under `src/pages/`, each with co-located CSS. Permissions are
read through `src/hooks/usePermissions.js`, which returns capability booleans;
`src/components/auth/RequireRole.jsx` gates on them declaratively. This is
presentation only — the server enforces independently.

### 5.2 API layer

`src/api/client.js` is a `fetch` wrapper that injects the JWT from
local/session storage, parses JSON, and throws an `Error` carrying `status` and
`data` on a non-OK response. It does **not** auto-stringify — callers pass
`body: JSON.stringify(...)`.

Of the 59 modules in `src/api/`, 57 import it. The two that don't are `client.js`
itself and `appApi.js`, the dead tombstone.

Six of those 57 — `attachmentApi`, `auditLogApi`, `biExportApi`, `dashboardApi`,
`importExportApi`, `worklogApi` — use `api()` for their normal calls but drop to
a **raw `fetch` with the Bearer header** for binary/CSV/NDJSON downloads, because
`api()` always parses JSON and would corrupt the payload. A plain `<a href>`
cannot carry the auth header, hence fetch-to-Blob.

### 5.3 Styling and typography

`src/styles/variables.css` holds the tokens; `theme.css` the light/dark values;
`layout.css` the `.workspace` / `.sidebar` / `.topbar` / `.page` grid;
`shared.css` and `interactions.css` the cross-page primitives.

The type scale is Atlassian's, expressed in **px**:

| | |
|---|---|
| Root | **14px** (`src/index.css`), line-height 1.4286 — deliberately not Atlassian's 16px, because changing it rescales every `rem` in the app |
| Body | `--font-size-base: 14px` — which *is* Atlassian's `font.body`, so only the root value diverges |
| Scale | sm 12 / base 14 / md 16 / lg 20 / xl 24 / xxl 28 / xxxl 32 |
| Metric tier | `--font-size-metric-lg/md/sm` = 28 / 24 / 16 — a separate semantic tier for KPI numerals |
| Heading weight | `--font-weight-heading: 653`, Atlassian's optical weight, exact because Inter is a variable font |
| Retired | the `xs` 11px step; former consumers use `sm` |

`src/theme/muiTheme.js` restates the same numbers in px for MUI. Before it
existed, MUI used its defaults — Roboto (never loaded) and a rem scale that
multiplied against the 14px root into 21px / 29.75px / 12.25px. px is
deliberate: a rem-based theme re-scales the moment the root changes.

Both are enforced. See [`CONTRIBUTING.md`](../CONTRIBUTING.md#the-four-automated-gates).

---

## 6. Security posture

The 2026-03 version of this document carried a "Current vs Target" table. Every
row of it has since been built, so it is replaced with what is actually deployed
and what is genuinely still open.

### 6.1 Built

| Area | Implementation |
|---|---|
| Authentication | **JWT bearer tokens.** `authGuard` verifies on every protected route; `src/api/client.js` injects the header. Tokens carry a `jti` and are revocable per-session via `user_sessions`. Lifetime `JWT_EXPIRES_IN`, default `7d`. |
| API protection | `protect = [authGuard, loadUserRoles, resolveWorkspace]` on all 73 protected mounts. |
| Authorization | Two-tier RBAC (§4.2) — workspace roles + project roles, plus issue-level security schemes. |
| Password storage | PBKDF2-HMAC-SHA512, 100,000 iterations, 64-byte key, per-user salt (`server/middleware/validate.js`). |
| CORS | In-house `server/middleware/corsAllowList.js`. The `cors` npm package was removed entirely and is absent from `package-lock.json`. |
| Security headers | In-house `server/middleware/securityHeaders.js` (CSP etc.). No `helmet`. |
| Rate limiting | 600/60s on `/api`, 60/60s on `/api/auth`, plus a login-lockout tracker (5 failures / 15 min → 15 min lock) with an injection seam for test isolation. |
| Secret validation | Two checks at boot, both in `server/config.js`. `assertRequiredEnv` exits the process in **every** environment if `JWT_SECRET` or `DATABASE_URL` is missing or blank. `assertValidConfig` is fatal only under `NODE_ENV=production`, where it also rejects a short or placeholder `JWT_SECRET`. |
| Error handling | Centralised `errorHandler` collapses everything to `500 { error: 'Internal server error' }`, so no stack trace or driver message escapes through it. One route bypasses that: `GET /api/ready` returns the raw driver string on failure (`res.status(503).json({ status: 'unavailable', error: err?.message })`, `server/routes/health.js:26`) — on a public, unauthenticated endpoint. |
| XSS | One allow-list sanitiser, `src/utils/sanitizeHtml.js`, on every `dangerouslySetInnerHTML` path. |
| Audit | Tamper-evident `audit_log`: each entry stores `prev_hash` + `hash`, forming a SHA-256 chain from a genesis hash. `audit_checkpoint` records the hash of the last purged entry so a retention-purged chain still verifies. |
| Signup control | Deny-list (`blocked_signups`) under every policy, plus an `open` / `invite_only` workspace setting. |
| Scanning | `npm audit`, gitleaks and an in-repo scanner, on push/PR and weekly. |

### 6.2 Open, by configuration default

These are not bugs, but they are sharp edges that ship "off":

| | |
|---|---|
| **CORS is permissive when unset — including in the shipped production compose.** | An empty `CORS_ALLOWED_ORIGINS` reflects whatever `Origin` is presented (or `*` with none), preserving dev behaviour. But `docker-compose.prod.yml` passes `CORS_ORIGIN` into the app container and **never sets `CORS_ALLOWED_ORIGINS`** — and no code reads `CORS_ORIGIN`. So the production compose file looks like it configures CORS while actually leaving it wide open. Set `CORS_ALLOWED_ORIGINS`. |
| **Two inbound webhook receivers are unauthenticated when unset.** | `POST /api/git/webhook` and `POST /api/inbound-email` are mounted ahead of auth and verify a shared secret only when `GIT_WEBHOOK_SECRET` / `INBOUND_EMAIL_TOKEN` are configured. Neither variable appears in `.env.example` at all, so both are unset by default. |
| **`/scim/v2` sits outside `/api`** | so the `/api` rate limiter does not cover it. Its own `scimAuth` returns 501 unless `SCIM_TOKEN` is set. |

### 6.3 Genuinely incomplete

- **Google/GitHub OAuth is a scaffold.** `GET /api/auth/oauth/:provider` builds an
  authorize URL, but the callback returns `501` **even when fully configured** —
  the token exchange is written out as a comment block, not as code
  (`server/routes/auth.js`). OIDC and SAML are the working SSO paths.
- **Two dead environment variables.** `CORS_ORIGIN` (see §6.2 — it is worse than
  cosmetic) and `VITE_API_URL`, which appears in `.env.example` but has no
  `import.meta.env.VITE_API_URL` reader anywhere in `src/`.
- **`members.task_count` is a dead column, and one caller still trusts it.** It is
  written once on INSERT and never updated — no `UPDATE` touches it anywhere. For
  real users the value is always `0`; the only non-zero values are hardcoded demo
  numbers written by `server/seed.js`. `GET /api/members` knows this and derives
  the real count from `issues` (`server/routes/members.js:162-177`). But
  `server/routes/dashboard.js:23` still does
  `SELECT id, name, role, task_count FROM members ORDER BY task_count DESC LIMIT 4`,
  so that dashboard widget ranks members by a column that is `0` for everyone —
  it is effectively returning four arbitrary members. Do not read the stored
  column expecting a real number.

---

## 7. Data model

`initializeDatabase()` creates **106 tables**. Listing all of them here would rot
immediately; `server/db.js` is the authoritative source. Grouped by domain:

| Domain | Tables |
|---|---|
| Identity & access | `users`, `members`, `workspaces`, `workspace_members`, `workspace_settings`, `project_members`, `user_sessions`, `oauth_identities`, `api_tokens`, `invitations`, `blocked_signups`, `password_reset_tokens`, `security_policy`, `permission_schemes`, `permission_grants`, `security_levels`, `scim_groups`, `scim_group_members` |
| Core issue tracking | `issues`, `issue_history`, `issue_labels`, `labels`, `issue_links`, `issue_custom_field_values`, `custom_fields`, `attachments`, `worklogs`, `comments`, `comment_reactions`, `issue_votes`, `watchers`, `mentions`, `components`, `issue_components`, `issue_versions`, `issue_assets` |
| Agile | `sprints`, `sprint_scope`, `sprint_retros`, `sprint_templates`, `board_configs`, `cross_project_boards`, `roadmap_epics`, `roadmap_dependencies`, `releases`, `goals`, `key_results`, `member_capacity`, `team_capacity` |
| Workflow & config | `workflows`, `workflow_transitions`, `workflow_layouts`, `project_workflows`, `issue_statuses`, `issue_priorities`, `issue_type_schemes`, `screen_schemes`, `screen_scheme_fields`, `field_configurations`, `approval_rules`, `approvals` |
| Automation & events | `automation_rules`, `automation_logs`, `webhooks`, `webhook_logs`, `notification_rules`, `notification_schemes`, `notifications`, `notification_preferences`, `email_log`, `inbound_email_log`, `inbound_email_settings` |
| Knowledge | `wiki_pages`, `wiki_page_versions`, `issue_wiki_links`, `kb_articles`, `kb_categories` |
| Service management | `queues`, `sla_policies`, `request_types`, `portal_requests`, `incidents`, `incident_timeline`, `oncall_schedules`, `oncall_shifts`, `assets`, `asset_types` |
| Reporting & views | `saved_reports`, `shared_dashboards`, `filters`, `filter_favorites`, `list_views`, `project_favorites` |
| Integrations | `git_links`, `ci_builds`, `deployments`, `installed_apps`, `marketplace_apps`, `plugin_manifests` |
| Platform | `projects`, `activity`, `audit_log`, `user_audit_log`, `audit_checkpoint`, `profile`, `schema_migrations` |

### Constrained columns

`issues.status` — `Backlog`, `To Do`, `In Progress`, `Code Review`, `In Testing`,
`In Rework`, `In UAT`, `Done`, `Cancelled`. The original five were `Backlog`,
`To Do`, `In Progress`, `Code Review`, `Done`; JL-306 added the four QA-lifecycle
statuses — `In Testing`, `In Rework`, `In UAT` and `Cancelled` — for the
configurable "QA Lifecycle" workflow. The legacy five-step flow is unchanged.

`issues.priority` — `Low`, `Medium`, `High`.

`issues.issue_type` — `Epic`, `Story`, `Bug`, `Task`, `Sub-task`. The original
CHECK allowed only `Story`/`Bug`/`Task`; JL-76 widened it via `DROP CONSTRAINT IF
EXISTS` + `ADD CONSTRAINT`.

The frontend mirrors all three in `src/constants.js` (`ISSUE_STATUSES`,
`PRIORITIES`, `ISSUE_TYPES`), and the backend in `server/middleware/validate.js`
(`validStatuses`, `validPriorities`, `validIssueTypes`). Both must be changed
together — they are two independent copies of the same list.

Cascade behaviour: deleting an issue cascades to labels, links, worklogs,
attachments, custom-field values and sub-tasks (`ON DELETE CASCADE`);
`activity.issue_id` is `ON DELETE SET NULL`.

---

## 8. Testing and CI

Vitest is configured in `vite.config.js` as **two projects** — `client` (jsdom,
`src/**`) and `server` (node, `server/**`). This is a performance fix with
correctness consequences; the details, and the guard test that protects them, are
in [`CONTRIBUTING.md`](../CONTRIBUTING.md#testing).

| Suite | Location | Files | Style |
|---|---|---|---|
| Frontend | `src/test/` | 170 | `@testing-library/react`, jsdom |
| Backend unit | `server/__tests__/` | 169 | `vi.mock('../db.js')` + `supertest` |
| Backend integration | `server/test/` | 3 | real PostgreSQL, isolated `test_<hex>` schema per suite |

`.github/workflows/ci.yml` runs three jobs on every push and PR: `lint`, `test`
(against a `postgres:16` service) and `build`. **The `lint` job carries
`continue-on-error: true` and does not block.** `test` and `build` do.

---

## 9. Deployment

`shouldServeStatic(env)` in `server/serveStatic.js` returns true when
`NODE_ENV === 'production'` or `SERVE_STATIC` is `'1'`/`'true'`. When it does,
`setupStaticServing(app)` registers `express.static('/dist')` plus an SPA
history-fallback whose regex explicitly excludes `/api`. Registered after every
API mount, so the catch-all can never intercept the API. In development this is a
no-op — Vite serves the frontend and proxies `/api` and `/ws` to port 4000.

- `Dockerfile` — multi-stage: build the Vite frontend, then run the API serving `/dist`.
- `docker-compose.prod.yml` — app + postgres, plus an optional `nginx` service
  under the `proxy` profile.
- `nginx.conf.example` — HTTPS / reverse-proxy termination.
- `scripts/backup-db.sh` — cron-friendly `pg_dump` (custom format, gzipped) into
  `./backups` with `RETENTION_DAYS` pruning; restore with `pg_restore`.

---

## 10. Historical note

The March 2026 restructure split a 3,068-line `App.jsx` and a 583-line
`server/index.js` into the layout above, introduced Context state, JWT auth,
per-domain API modules and the test suites. All nine phases landed; two of the
"success criteria" did not, and are recorded honestly here rather than quietly
dropped:

| Criterion | Target | Actual |
|---|---|---|
| `App.jsx` size | < 100 lines | **303** |
| `server/index.js` size | < 60 lines | **288** |

Both files are now purely declarative — providers and routes in one, middleware
and mounts in the other — so the intent of the criterion (no logic in the shell)
holds even though the line counts do not. The app grew from 9 pages to 42 and
from 10 routers to 75; a 60-line file cannot mount 75 routers.

See [`PROJECT_PLAN.md`](PROJECT_PLAN.md) for the full original plan.

# ECM JIRA Clone

A full-stack agile project-management tool: React 19 + Vite single-page app on the
front, Express 5 + PostgreSQL REST API on the back.

- **Frontend:** React 19, Vite 7, Material UI 7, React Router 7 — `src/`
- **Backend:** Express 5, `pg` (node-postgres), JWT auth — `server/`
- **Tests:** Vitest 4, two projects (`client` jsdom / `server` node)

---

## Prerequisites

| Requirement | Notes |
|---|---|
| **Node.js 20+** | CI pins Node 20 (`.github/workflows/ci.yml`). Local development is on Node 24. There is no `engines` field in `package.json`, so nothing enforces this. |
| **PostgreSQL** | See the version note below. |

### PostgreSQL version — a real discrepancy, read this

Three different major versions are in play, and nothing reconciles them:

| Where | Version | Source |
|---|---|---|
| Local development | **18.3** | the PostgreSQL install this project is actually developed against |
| `docker compose up` | **16** | `docker-compose.yml` → `image: postgres:16-alpine` |
| Production compose | **16** | `docker-compose.prod.yml` → `image: postgres:16-alpine` |
| CI test service | **16** | `.github/workflows/ci.yml` → `image: postgres:16` |

In practice all three work today — the DDL in `server/db.js` sticks to
long-stable features (`CREATE TABLE IF NOT EXISTS`, `jsonb`, `NOW()`,
`ON CONFLICT`) — but nobody has audited it for version sensitivity, and if you
develop on 18 while CI runs 16 you are not testing what you ship. Either bump the
pins to 18 or install 16 locally; don't assume the gap stays harmless.

---

## Setup

```bash
git clone <repo> && cd ECM-JIRA
npm install
cp .env.example .env
```

### 1. Configure `.env`

Two variables are mandatory. **`server/index.js` exits with status 1 at boot if
either is missing or blank — in every environment, not just production**
(`REQUIRED_ENV_VARS` in `server/config.js`). Note that although `DATABASE_URL`
has a fallback value in `config.js`, that fallback never applies to a real boot:
the presence check runs against `process.env` first.

```bash
# Generate a strong secret. There is no in-code fallback for this one at all.
JWT_SECRET=$(node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))")

DATABASE_URL=postgresql://jira_lite:jira_lite_dev@localhost:5432/jira_lite
```

A second, stricter check (`assertValidConfig`) then runs. It is **fatal only in
`NODE_ENV=production`**, where it rejects a `JWT_SECRET` that is too short or
left at the dev placeholder `ecm-jira-dev-secret-change-in-production`.
Development and test runs only warn about those.

Everything else is optional, and each unset group degrades differently:

| Unset | Effect |
|---|---|
| `SMTP_*` | mail is logged to the console instead of sent |
| `OIDC_*` / `SAML_*` | those SSO endpoints return `501` |
| `S3_*` | **not** a 501 — attachments silently fall back to local disk under `server/uploads/` (`server/services/storage.js`) |
| `GIT_WEBHOOK_SECRET` / `INBOUND_EMAIL_TOKEN` | the matching inbound webhook accepts **unauthenticated** POSTs (see [Security](#two-inbound-webhook-receivers-are-open-by-default)) |

Note that `.env.example` does **not** ship SCIM dark: it sets
`SCIM_TOKEN=dev-scim-token-change-me`, which *enables* `/scim/v2`. Blank it if you
don't want SCIM reachable.

> **Two variables in `.env.example` are dead — no code reads either.**
> - `CORS_ORIGIN` — the real one is `CORS_ALLOWED_ORIGINS` (comma-separated),
>   read in `server/config.js` and passed to `corsAllowList()` in
>   `server/index.js`. Worse, `docker-compose.prod.yml` *also* passes
>   `CORS_ORIGIN` into the production container and never sets
>   `CORS_ALLOWED_ORIGINS` — so production looks configured and is actually in
>   permissive CORS mode.
> - `VITE_API_URL` — there is no `import.meta.env.VITE_API_URL` anywhere in
>   `src/`. The frontend reaches the API through the Vite proxy and relative
>   `/api` paths.

### 2. Start PostgreSQL

```bash
docker compose up -d          # starts postgres on :5432 with the credentials above
```

That container creates the `jira_lite` database and its role for you.

If instead you point `DATABASE_URL` at a PostgreSQL you already run, create the
role and database yourself first — the app creates tables, not databases:

```sql
CREATE ROLE jira_lite LOGIN PASSWORD 'jira_lite_dev';
CREATE DATABASE jira_lite OWNER jira_lite;
```

**Either way, create the test database separately.** `docker-compose.yml` sets
only `POSTGRES_DB: jira_lite`, so `jira_lite_test` is *not* created on the docker
path — and the backend suites will fail without it:

```bash
docker compose exec postgres createdb -U jira_lite jira_lite_test
# or, against a local install:  createdb -U jira_lite jira_lite_test
```

That is `TEST_DATABASE_URL` (default `…/jira_lite_test`). Each suite provisions
its own isolated `test_<hex>` schema inside it, so suites run in parallel without
colliding.

### 3. Run

```bash
npm run dev
```

- Frontend: <http://localhost:5173>
- API: <http://localhost:4000>

Vite proxies `/api` and the `/ws` WebSocket to port 4000 (`vite.config.js`), so
you always browse via 5173 in development.

**There is no migration step.** `initializeDatabase()` in `server/db.js` runs on
every boot and is idempotent — it creates all 106 tables with
`CREATE TABLE IF NOT EXISTS` and guards column additions. Starting the server
against an empty database is the whole setup.

### 4. First account

The database starts empty. Sign up through the UI at <http://localhost:5173>.

**The first account to sign up becomes the workspace Owner** (role `Admin`,
`is_owner = TRUE`). Everyone who self-signs-up afterwards lands as a `Viewer`
unless they were invited with a role. Sign up first, then invite.

To load demo projects, sprints and issues instead, set `SEED_DEMO_DATA=true`
before starting. Seeding never runs unless that is explicitly `"true"`, and it
only inserts into empty tables.

---

## npm scripts

Every script in `package.json`:

| Script | What it does |
|---|---|
| `npm run dev` | Vite (5173) + Express (4000) together, via `concurrently` |
| `npm run dev:client` | Vite only |
| `npm run dev:server` | Express only, under `nodemon` |
| `npm run server` | Express only, plain `node` (no watch) |
| `npm run build` | Production build to `/dist` |
| `npm run preview` | Serve the built `/dist` with Vite's preview server |
| `npm run lint` | **ESLint _and_ stylelint** — both must pass |
| `npm run lint:css` | stylelint alone (the typography-token gate) |
| `npm run test` | Vitest, single run, both projects |
| `npm run test:watch` | Vitest in watch mode |
| `npm run scan:secrets` | In-repo secret scanner over tracked files |
| `npm run typography:baseline` | Regenerate `src/test/typography-baseline.json` (refuses to raise the total) |

Useful one-offs:

```bash
npx vitest run --project client        # frontend suites only
npx vitest run --project server        # backend suites only
npx vitest run path/to/file.test.js    # one file
```

---

## What's in it

42 pages under `src/pages/`, 50 routes in `src/App.jsx`, 75 route modules under
`server/routes/`. The feature set spans issue tracking (sub-tasks, labels,
links, worklogs, custom fields, attachments, bulk ops, import/export),
agile (backlog, board, sprints, roadmap, releases, goals), collaboration
(mentions, notifications with SSE, watchers, activity feed, wiki, knowledge base,
approvals), reporting (dashboards, report builder, portfolio, BI export),
service management (portal, queues, SLAs, incidents, on-call, assets/CMDB) and
administration (two-tier RBAC, workflow editor, schemes, webhooks, automation,
audit log, API tokens, SCIM, SSO).

`docs/ARCHITECTURE.md` describes how it is put together.

### Health and API docs

| Endpoint | Purpose |
|---|---|
| `GET /api/health` | Liveness |
| `GET /api/ready` | Readiness |
| `GET /api/openapi.json` | OpenAPI 3.0 spec |
| `GET /api/docs` | Self-contained HTML API browser |

All four are public (no auth). The full endpoint surface is in the OpenAPI
document rather than duplicated here — a hand-maintained list of 75 routers
would be wrong within a week.

---

## Authentication

JWT bearer tokens. `server/middleware/authGuard.js` verifies the token on every
protected route; `src/api/client.js` injects `Authorization: Bearer <token>`
from local/session storage on the way out.

Passwords are PBKDF2-HMAC-SHA512, 100,000 iterations, 64-byte key, per-user salt
(`server/middleware/validate.js`).

Token lifetime is `JWT_EXPIRES_IN` (default `7d`). Tokens carry a `jti` and can
be revoked per-session via the `user_sessions` table.

### SSO

- **OIDC** and **SAML 2.0** (`openid-client` / `@node-saml/node-saml`) are live
  and config-gated — they return `501` until their `OIDC_*` / `SAML_*` variables
  are set.
- **Google/GitHub OAuth is a scaffold, not a feature.** The authorize endpoint
  builds a URL, but `GET /api/auth/oauth/:provider/callback` returns `501`
  *even when fully configured* — the token exchange is written out as a comment,
  not as code (`server/routes/auth.js`). Setting `GOOGLE_CLIENT_ID` /
  `GITHUB_CLIENT_ID` will not give you working social login.

---

## Deployment

Production runs a single Node container serving both the REST API and the built
frontend. When `NODE_ENV=production` (or `SERVE_STATIC=1`), Express serves
`/dist` via `express.static` with an SPA history-fallback that excludes `/api`
(`server/serveStatic.js`).

```bash
# Build + run the full stack (app + postgres):
JWT_SECRET=$(openssl rand -hex 32) \
  docker compose -f docker-compose.prod.yml up -d --build

# With an nginx TLS-terminating reverse proxy:
docker compose -f docker-compose.prod.yml --profile proxy up -d --build
```

- `Dockerfile` — multi-stage: builds the Vite frontend, then runs the API serving `/dist`.
- `docker-compose.prod.yml` — app + postgres (+ optional `nginx` under the `proxy` profile).
- `nginx.conf.example` — HTTPS/reverse-proxy termination. **Edit this file in
  place; do not copy it to `nginx.conf`.** `docker-compose.prod.yml` bind-mounts
  the `.example` file itself to `/etc/nginx/conf.d/default.conf`, so a copy named
  `nginx.conf` is never read.

### Backups

`scripts/backup-db.sh` runs `pg_dump` (custom format) and gzips the result into
`./backups` as `jira_lite-<timestamp>.dump.gz`, with configurable retention
(`RETENTION_DAYS`, default 14). Cron it:

```bash
30 2 * * * DATABASE_URL=postgresql://... /path/to/scripts/backup-db.sh >> backup.log 2>&1
```

Restore needs a **decompress step first** — `pg_restore` cannot read the `.gz`:

```bash
gunzip -c backups/jira_lite-<timestamp>.dump.gz > /tmp/restore.dump
pg_restore --clean --if-exists -d "$DATABASE_URL" /tmp/restore.dump
```

---

## Security

### Secret handling & rotation

- **Never commit secrets.** `.env` is gitignored; only `.env.example` (placeholders)
  is tracked.
- **Startup validation.** See [Setup](#1-configure-env) — production boots refuse
  a weak or default `JWT_SECRET`.
- **Rotation.** Rotate `JWT_SECRET`, database credentials and SMTP secrets
  periodically and immediately after suspected exposure. Rotating `JWT_SECRET`
  invalidates every existing session.

### Request-level hardening

`server/index.js` wires these before any route, all dependency-free and in-house
(there is no `helmet`, and the `cors` package was removed entirely):

| Middleware | File | Default |
|---|---|---|
| `requestLogger` | `middleware/requestLogger.js` | correlation id + structured logs |
| `securityHeaders` | `middleware/securityHeaders.js` | CSP and friends |
| `corsAllowList` | `middleware/corsAllowList.js` | **permissive when `CORS_ALLOWED_ORIGINS` is empty** — set it in production |
| `ipAllowlist` | `middleware/ipAllowlist.js` | no-op when `IP_ALLOWLIST` is empty |
| `rateLimit` on `/api` | `middleware/rateLimit.js` | 600 req / 60s per IP |
| `rateLimit` on `/api/auth` | same | 60 req / 60s per IP |

Login brute-force lockout (5 failures / 15 min → 15 min lock) is **not** in that
chain. `server/middleware/loginLockout.js` is a tracker consumed inside the login
handler in `server/routes/auth.js`, not an `app.use` — which is why it can be
swapped out per-test.

Note that `/scim/v2` is mounted **outside** `/api` and is therefore not covered
by the API rate limiter.

### Two inbound webhook receivers are open by default

`POST /api/git/webhook` and `POST /api/inbound-email` are mounted ahead of the
auth middleware and verify a shared secret **only when one is configured**. With
`GIT_WEBHOOK_SECRET` / `INBOUND_EMAIL_TOKEN` unset, both accept unauthenticated
POSTs — and neither variable appears in `.env.example` at all, so unset is what
you get unless you add them yourself. Do that before exposing this server to a
network.

### Scanning

`.github/workflows/security-scan.yml` runs `npm audit --audit-level=high` plus
gitleaks and an in-repo scanner, on push/PR and weekly. Run the latter locally:

```bash
npm run scan:secrets
```

---

## Contributing

See [`CONTRIBUTING.md`](CONTRIBUTING.md) — in particular the four conventions
that are enforced by automated gates and will fail your build: plain `<h1>` page
titles, typography tokens, the context two-file split, and the single-sanitiser
rule.

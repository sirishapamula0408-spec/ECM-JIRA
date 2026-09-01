# Contributing to ECM JIRA Clone

This guide captures the **established, de-facto conventions** of this codebase so
new work stops drifting. It documents how things are *actually done here* today —
not aspirational rules. When in doubt, grep for an existing example and match it.

> Companion docs: `README.md` (setup), `docs/ARCHITECTURE.md` (how it fits
> together), `CLAUDE.md` (working notes for AI agents).

---

## Table of contents

- [Workflow](#workflow)
- [The four automated gates](#the-four-automated-gates)
- [Backend conventions](#backend-conventions)
- [API conventions](#api-conventions)
  - [Error shape](#error-shape)
  - [Status codes](#status-codes)
  - [Pagination](#pagination)
  - [Known deviations](#known-deviations-to-converge-over-time)
- [Frontend conventions](#frontend-conventions)
- [Testing](#testing)
- [Linting](#linting)

---

## Workflow

- **One ticket → one feature branch**, named `feature/JL-<id>-<slug>` or
  `fix/JL-<id>-<slug>`.
- **Tests are the gate.** A change ships when `npm run test` is green — that runs
  both Vitest projects (`client` and `server`). Behaviour-preserving changes must
  keep the same pass count.
- **Commit messages: `JL-NNN: summary`.** This is the dominant and current
  convention — 231 of 676 commits, and *all* of the 60 most recent. A
  conventional-commit form (`feat(worklogs): …`, `fix(…): …`, `docs: …`) appears
  in 102 older commits and still reads fine, but new work should match what the
  log actually looks like today. Docs-only commits use `docs: …`.
- **Don't do mass response-shape rewrites.** Changing an existing endpoint's JSON
  body is a behaviour change with real blast radius. Document the target shape and
  converge new code toward it instead (see [Known deviations](#known-deviations-to-converge-over-time)).

### What CI actually blocks

`.github/workflows/ci.yml` has three jobs. Know which ones can stop you:

| Job | Blocking? |
|---|---|
| `test` (Vitest, against a real `postgres:16` service) | **yes** |
| `build` (`npm run build`) | **yes** |
| `lint` (`npm run lint`) | **no** — carries `continue-on-error: true` |

Because the lint job is non-blocking, the stylelint typography gate does **not**
currently stop a merge in CI. Its Vitest counterpart
(`src/test/TypographyTokens.JL394.test.js`) runs under the blocking `test` job
and does. Run `npm run lint` locally anyway — the non-blocking flag is a
leftover, not a licence.

---

## The four automated gates

These are the conventions that will fail a build. Each is enforced by a test that
enumerates the filesystem, so a file you add tomorrow is covered on day one.

### 1. A page title is a plain `<h1>`

`src/test/PageHeadingLevel.JL409.test.js` checks **every directory under
`src/pages/`** (currently 42). The shared `.page h1` rule in
`src/styles/layout.css` owns the treatment.

- Write `<h1>Backlog</h1>`. Nothing else.
- **Not** `<Typography component="h1">` — the test greps for exactly this and
  fails on it, because it emits an emotion class the shared rule then has to
  out-specify.
- **Not** `<Typography variant="h4">` as a title either. The test does not match
  on `variant`; this one is caught only indirectly, by the separate "the page has
  at least one `<h1>`" assertion. It is still wrong — it bypasses `.page h1` — but
  don't rely on the gate to tell you.
- Four pages root *outside* `.page` — `AcceptInvitePage`, `ResetPasswordPage`,
  `AssetsPage`, `PortalPage`. Those use `<h1 className="page-title-standalone">`,
  against one shared rule in `layout.css`. Do not restate the rule per page.

The test has two exclusion sets. `NOT_A_PAGE` is empty on purpose — every
directory under `src/pages/` is checked, and adding an entry is a decision you
have to justify in review. `NOT_A_PAGE_TITLE` holds one entry, `NotFoundPage`.

### 2. Every font declaration resolves to a token

`src/styles/variables.css` is the source of truth. Any `font-size`,
`font-weight` or `font-family` in `src/**/*.css` must be `var(--font-*)`.

The rule lives once, in `src/test/typographyRule.mjs`, and is imported by both
enforcers — a rule stated twice is exactly how the four predecessors drifted:

- **stylelint** (`stylelint.config.mjs`, via `npm run lint`) checks it with a real
  CSS parser.
- **`src/test/TypographyTokens.JL394.test.js`** counts per file, so it also
  catches a new violation inside an already-exempt file, and fails when a
  violation is fixed without the baseline shrinking.

`src/test/typography-baseline.json` is now **`{"total": 0, "files": {}}`** — the
257 legacy violations are cleared, so with no baselined files left, every
stylesheet under `src/` is hard-gated **except the two token-definition sites**,
`src/index.css` and `src/styles/variables.css`, which are permanently exempt
(`DEFINITION_SITES` in `typographyRule.mjs`) because they are where the literal
values are allowed to live. The baseline can only shrink;
`npm run typography:baseline` refuses to raise it.

The scale itself (see `variables.css` for the full reasoning):

| Token | Value | |
|---|---|---|
| `--font-family-sans` | `'Inter Variable', …` | self-hosted via `@fontsource-variable/inter` (SIL OFL) |
| `--font-size-sm` … `--font-size-xxxl` | 12 / 14 / 16 / 20 / 24 / 28 / 32 px | `base` is 14px |
| `--font-size-metric-lg/md/sm` | 28 / 24 / 16 px | a **separate tier** for KPI numerals — reach for these on a stat card, not the heading sizes |
| `--font-weight-heading` | **653** | Atlassian's optical heading weight, expressible only because Inter is a variable font |

Two things not to "fix":

- **The `xs` (11px) step is retired.** Former consumers use `sm`. Don't re-add it.
- **The root font-size is 14px, deliberately** (`src/index.css`). Atlassian uses a
  never-reset 16px root; we do not, and changing it would rescale every `rem` in
  the app. This is why `variables.css` and `src/theme/muiTheme.js` are both
  expressed in **px** — a rem-based theme re-scales the moment someone touches the
  root, which is how the drift happened the first time. Note the body size does
  *not* diverge: `--font-size-base` is 14px, which **is** Atlassian's `font.body`.
  Only the root value differs.

`src/test/MuiThemeTokens.JL408.test.js` fails if `muiTheme.js` and the CSS tokens
diverge. Change one, change the other.

### 3. Context modules are split in two

`react-refresh/only-export-components` is configured as
`["error", { allowConstantExport: true }]` by `reactRefresh.configs.vite`. A
module that exports a component alongside a **function** (a hook, say) opts the
app out of Vite fast refresh and fails lint; a plain constant alongside a
component is tolerated. A context module exports both a component and a hook, so
each of the seven contexts is two files:

```
src/context/<X>Context.jsx    the context object + the use<X>() hook. Exports NO components.
src/context/<X>Provider.jsx   the <X>Provider component. Exports NOTHING else.
```

Consumers import the hook from `<X>Context`, the provider from `<X>Provider`.
`src/components/common/useConfirm.jsx` is split out of `ConfirmDialog.jsx` for the
same reason. Guarded by `src/test/ContextModuleSplit.JL407.test.js`.

### 4. There is exactly one HTML sanitiser

`src/utils/sanitizeHtml.js`. Exactly three production files use
`dangerouslySetInnerHTML` — `RichTextEditor.jsx`, `IssueDetailPage.jsx` and
`KnowledgeBasePage.jsx` — and all three sanitise first. `TipTapEditor.jsx` also
imports it, for its onChange output and content comparison rather than for an
innerHTML sink.

It is a dependency-free allow-list (tags, per-tag attributes, URL schemes) and
carries the JL-344 attribute-breakout defence, the JL-358 control-character URL
normalisation and the JL-368 URL-scheme allow-list.

**Do not add a second one.** There used to be a DOM-based sanitiser in
`src/utils/editorContent.js`; it was deleted because the two allow-lists drifted
and a fix to one never reached the other's consumers. Need a new tag or
attribute? Extend `ALLOWED_TAGS` / `ALLOWED_ATTRS` in that one module and add a
case to `src/test/sanitizeHtml.test.jsx`. `editorContent.js` now holds only pure
text helpers (`decodeEntities`, `htmlToPlainText`, `isEmptyDoc`, `looksLikeHtml`).

---

## Backend conventions

**SQL placeholders — always `?`.** Route SQL uses SQLite-style `?` placeholders.
`convertPlaceholders()` in `server/db.js` rewrites them to PostgreSQL `$1,$2,…`
transparently (it respects `?` inside single-quoted string literals). Never write
`$1` by hand in a route.

```js
const row = await get('SELECT id FROM issues WHERE project_id = ? AND key = ?', [projectId, key])
```

**Wrap every async handler in `asyncHandler`.** From
`server/middleware/errorHandler.js`. It forwards rejected promises to the global
`errorHandler`. All 169 async route handlers in the codebase use it — match them.

(An older version of this guide claimed an unwrapped handler would *hang* the
request. That was true on Express 4; it is not true here. Express 5's router
auto-forwards a rejected promise to `next(error)`, so an unwrapped handler still
reaches `errorHandler`. The wrapper is a consistency convention that keeps the
codebase independent of that router behaviour — not a hang fix.)

```js
import { asyncHandler } from '../middleware/errorHandler.js'
router.post('/things', asyncHandler(async (req, res) => { /* ... */ }))
```

Note that `errorHandler` is deliberately blunt: **anything reaching it becomes
`500 { error: 'Internal server error' }`**. It does not read `err.status`. So a
4xx must be returned explicitly from the handler — throwing an error with a status
on it will surface as a 500.

**Authorization via middleware, not ad-hoc checks.** From
`server/middleware/authorize.js`:

- `requireRole('Admin')` — minimum **workspace** role.
- `loadProjectRole` then `requireProjectRole('Admin')` — **project** role.
  Workspace Admin/Owner bypass project checks.
- `requireProjectRead(resolveId)` / `requireProjectWrite(resolveId)` — convenience
  wrappers that resolve the project id from the request and apply the check in one
  step. 12 of the 75 routers use them; prefer them for new project-scoped routes.

One `ROLE_RANK` map covers both tiers, and the ordering has a wrinkle worth
knowing: `Viewer 1 < Member 2 < Admin 3 < Lead 4 < Owner 5`. The project-level
`Lead` therefore outranks the workspace `Admin` string. Workspace Owner is a
separate `is_owner` flag that bypasses `requireRole` outright.

`server/index.js` applies only `const protect = [authGuard, loadUserRoles,
resolveWorkspace]` at mount level — **`requireRole` appears zero times there.**
All role gating lives inside the individual routers. If you add a router, its
per-route guards are yours to write; mounting it under `protect` gets you
authentication and workspace scoping, nothing more.

**Migrations are idempotent.** There is no migration runner and no
`server/migrations/` directory — `initializeDatabase()` in `server/db.js` runs on
every boot and must be safe to re-run:

- Tables: `CREATE TABLE IF NOT EXISTS …`.
- New columns: guard with the `columnExists(table, column)` helper (or
  `ALTER TABLE … ADD COLUMN IF NOT EXISTS`).
- Constraint changes: `DROP CONSTRAINT IF EXISTS` then `ADD CONSTRAINT`.
- Seed rows: `INSERT … ON CONFLICT DO NOTHING`.

**PostgreSQL literals.** Use `TRUE` / `FALSE` for booleans (not `0`/`1`), `NOW()`
for timestamps, and `::jsonb` for JSON casts.

**The `run()` RETURNING-id pitfall.** The `run()` wrapper auto-appends
`RETURNING id` to `INSERT` statements and returns `{ lastID, changes }`. This
breaks on tables with **no `id` column** (e.g. `issue_labels`, composite PK). For
those, add an explicit `RETURNING <col>` so the wrapper detects it and doesn't
inject `RETURNING id`:

```js
await run('INSERT INTO issue_labels (issue_id, label_id) VALUES (?, ?) RETURNING label_id', [i, l])
```

---

## API conventions

### Error shape

The canonical error body is a JSON object with a single human-readable `error`
string. The frontend depends on this: `src/api/client.js` reads `payload?.error`
as the thrown `Error`'s message, and attaches the whole body as `error.data`.

```jsonc
// 4xx / 5xx
{ "error": "Issue not found" }
```

For **field-level validation** failures, add an `errors` array alongside `error`:

```jsonc
{ "error": "Validation failed", "errors": ["title is required", "priority is invalid"] }
```

Prefer the shared helper `server/utils/httpError.js` — it is byte-identical to the
inline form and keeps the shape from drifting:

```js
import { sendError } from '../utils/httpError.js'

if (!name) return sendError(res, 400, 'Label name is required')
return sendError(res, 400, 'Validation failed', { errors })
```

Do **not** introduce `{ message: … }`, bare strings, or `{ success: false, error }`
for errors in new code.

Validation itself is **helper functions, not middleware** — `isPresent`,
`requireFields`, `oneOf`, `isEmail`, `maxLengthError` and the `*_MAX` length
constants in `server/utils/validation.js`, called from inside the handler.

### Status codes

| Code | Use for |
|------|---------|
| **200** | Successful read, **update**, or delete (see below) |
| **201** | Resource **created** (`POST` that inserts a row) |
| **400** | Validation / bad input |
| **401** | Unauthenticated (missing/invalid token) — handled by `authGuard` |
| **403** | Authenticated but not authorized (`requireRole` / `requireProjectRole`) |
| **404** | Resource not found |
| **409** | Conflict (duplicate, or a violated invariant — e.g. closing a parent with open sub-tasks, last-Admin protection) |
| **501** | A config-gated feature with no config (SSO, SCIM, OAuth) |

**Delete responses — recommended: `200 { success: true }`.** This is the dominant
existing convention. `204 No Content` is RESTfully correct but is the minority
here — don't convert existing `200 { success: true }` endpoints to `204` (that's a
breaking shape change for any client reading the body).

### Pagination

Reuse `server/utils/pagination.js` — do not hand-roll limit/offset parsing.

- `parsePagination(req.query, { defaultLimit, maxLimit })` returns clamped,
  bind-safe `{ limit, offset }`. Accepts `limit`, `offset`, and a convenience
  1-based `page` (offset wins over page).
- `isPaginationRequested(req.query)` is true only when `limit`/`offset`/`page` is
  present — use it to keep the **legacy unbounded array response** when no paging
  param is supplied, so you don't break existing callers.
- Expose totals via **response headers**, keeping the body a plain array:
  `X-Total-Count`, `X-Limit`, `X-Offset`.

Reference implementation: `GET /api/issues` in `server/routes/issues.js`.

### Known deviations (to converge over time)

The codebase predates these being written down. **Do not do a mass rewrite** —
just don't add *new* deviations, and prefer the canonical form when you're already
editing a handler:

- **Delete bodies** vary: mostly `200 { success: true }`, but also `{ ok: true }`,
  richer `{ ok: true, deleted: … }`, and a few `204`.
- **List shapes** vary (bare arrays, `{ items, total }`, header-based,
  cursor-based `{ …, nextCursor, hasMore }` for activity feeds). Canonical target
  for new offset lists is header-based. Cursor pagination is a legitimate separate
  pattern for infinite-scroll feeds — keep it where it exists.
- A few endpoints return `{ success: false, error }`; new code uses `sendError`.

---

## Frontend conventions

- **MUI-first.** New UI uses Material UI **v7** components. Global theme tokens
  live in `src/theme/muiTheme.js`; existing CSS layout classes (`.workspace`,
  `.sidebar`, `.topbar`, `.page`) remain for the responsive grid.
- **Co-locate page CSS** with its JSX in `src/pages/<PageName>/`.
- **API access goes through `src/api/client.js`.** `api(path, options)` injects the
  JWT Bearer token from local/session storage and parses JSON. It does **not**
  auto-stringify — pass `body: JSON.stringify(...)` yourself. On a non-OK response
  it throws an `Error` with `error.status` and `error.data` attached. 57 of the 59
  modules in `src/api/` wrap it.
  - The exception: **binary/large downloads** (CSV/JSON export, attachment
    download, timesheets) use a raw `fetch` with the Bearer header, because
    `api()` always parses JSON and would corrupt a CSV/NDJSON payload. Six modules
    do this — `attachmentApi`, `auditLogApi`, `biExportApi`, `dashboardApi`,
    `importExportApi`, `worklogApi` — and each uses `api()` for its normal calls.
- **State** is React Context. Provider nesting in `App.jsx`, outermost first:
  `ErrorBoundary → Auth → Theme → Issue → Sprint → AppData → Member → Notification`.
  Reuse the existing contexts rather than adding new global stores; if you must
  add one, follow the [two-file split](#3-context-modules-are-split-in-two).
- **Permissions** come from `usePermissions(projectId?)`, which returns capability
  booleans (`canEditIssue`, `canManageMembers`, `isAdmin`, …). Gate create/edit/
  delete UI with it, or with `src/components/auth/RequireRole.jsx`. Viewers get
  read-only UI. This is presentation only — the server enforces independently.
- Reuse shared primitives like `src/components/common/EmptyState.jsx` for "no data"
  states instead of ad-hoc markup.
- `src/api/appApi.js` and `src/App.css` still exist but contain **only a
  deprecation comment** and have zero importers. Don't add to them; don't cite
  them as examples.

---

## Testing

Framework: **Vitest 4**, configured in `vite.config.js` as **two projects**:

| Project | Environment | Includes | Setup |
|---|---|---|---|
| `client` | `jsdom` | `src/**/*.{test,spec}.{js,jsx}` | `./src/test/setup.js` |
| `server` | `node` | `server/**/*.{test,spec}.js` | `./src/test/setup.env.js` |

Both run green on `main` @ `8954753`: **client 170 files / 1,651 tests**,
**server 172 files / 2,256 tests**. The client project is much the slower of the
two (~14 min vs ~3 min) because jsdom setup dominates — use `--project server`
when you are only touching the backend.

This split is load-bearing, not cosmetic. A single global `jsdom` environment made
every backend suite pay a full jsdom instantiation it never used — measured at 66s
of setup against 4.8s of actual test time on a 12-file sample — which starved the
worker pool and produced nondeterministic *"Test timed out in 5000ms"* and
*"Failed to start forks worker"* failures. Consequences to respect:

- **Each project sets `globals: true` itself.** Projects do **not** inherit it from
  the root `test` block; a suite using bare `vi`/`expect` fails to collect without it.
- `testTimeout` and `hookTimeout` are **20s**, not the 5s default.
- Pool size is capped by top-level `maxWorkers: 8`. `poolOptions.forks.maxForks`
  was **removed in Vitest 4** and is now silently ignored — don't reach for it.
- Backend suites deliberately do **not** load `@testing-library/jest-dom`.

`src/test/VitestConfigProjects.JL377.test.js` guards all of the above.

**Two backend test styles — pick by what you're testing:**

- **Unit / route-handler tests → `server/__tests__/` (169 files).** These **mock
  the database** with `vi.mock('../db.js')` and exercise routes via `supertest`
  against a tiny Express app that stubs auth/role middleware. Fast, no DB. See
  `collaboration-modules.test.js` for the canonical `createApp` + mocked
  `run/all/get` pattern. Pure helpers (`httpError.js`, `pagination.js`,
  `validation.js`) get a plain unit test here.
- **Integration / schema tests → `server/test/` (3 files).** These run against
  **real PostgreSQL** using `createTestDb()`, which provisions a unique isolated
  schema (`test_<hex>`) per suite so suites run in parallel without collisions;
  `cleanTestDb()` drops it. Requires `TEST_DATABASE_URL`.

**`// @vitest-environment node` in a `src/` test.** Frontend suites default to
jsdom. A source-scanning suite under `src/test/` — one that walks the filesystem
to enforce a convention rather than rendering anything — should carry that pragma
on line 1, so it does not pay for a DOM it never touches and cannot trip over
browser-externalized `node:` builtins. `PageHeadingLevel.JL409`,
`TypographyTokens.JL394`, `MuiThemeTokens.JL408` and `VitestConfigProjects.JL377`
all do. `ContextModuleSplit.JL407` reads the filesystem without it and currently
passes anyway — treat that as an omission to copy from, not a pattern. Server
suites need no pragma; that project is already `node`.

**Run a subset:**
```bash
npx vitest run --project client              # frontend only
npx vitest run --project server              # backend only
npx vitest run server/__tests__/http-error-JL181.test.js
npx vitest run -t "sendError"
```

---

## Linting

```bash
npm run lint      # eslint . && stylelint "src/**/*.css"  — BOTH must pass
npm run lint:css  # stylelint alone
```

Both halves pass clean on `main` @ `8954753` with zero findings, so any output
you see is yours.

ESLint uses **flat config** (`eslint.config.js`) with four blocks:

1. `src/**/*.{js,jsx}` — browser globals, React hooks + React-refresh plugins.
   `no-unused-vars` ignores `^[A-Z_]` vars and `^_` args.
2. `server/**/*.js` — Node globals, `ecmaVersion: 'latest'`. It was `2020`, which
   silently failed to parse numeric separators (`60_000`) and top-level await, so
   `server/config.js`, `server/middleware/rateLimit.js` and two test files went
   **unlinted entirely**. Don't lower it. `argsIgnorePattern: '^_'` matters here
   too: an Express error handler must keep four params to be recognised as error
   middleware, so `errorHandler`'s `_next` is deliberately unused.
3. `src/test/**` — browser **and** Node globals (frontend tests execute under Node).
4. `server/**/*.test.js` + `server/__tests__/**` + `server/test/**` — Node **and**
   Vitest globals.

stylelint (`stylelint.config.mjs`) enforces only the typography-token rule; see
[gate 2](#2-every-font-declaration-resolves-to-a-token).

### If ESLint won't start

A `Cannot find module './xhtml'` crash is a **corrupt `acorn-jsx` install**, not a
code or config problem — see `techdocs/gates.md`. `package.json` pins it via
`overrides: { "acorn-jsx": "5.3.2" }`; a clean `npm ci` fetches a complete copy.

> In a worktree whose `node_modules` is a junction to a shared store, do **not**
> run `npm ci` / `npm install` — it mutates the store for every other worktree.
> Verify lint in a standalone clone or rely on CI.

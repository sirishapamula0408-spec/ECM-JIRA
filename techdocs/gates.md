# Automated Gates: ESLint & the flaky JL-93 lockout test (JL-172)

> **Historical incident record. Written 11 July 2026; re-verified 1 September 2026.**
>
> Both faults below were fixed, and both fixes are still in the code. This is
> kept because the *reasoning* is still load-bearing — particularly the
> shared-`node_modules` warning in §1 and the state-isolation seam in §2, either
> of which someone could undo without realising why it exists.
>
> **What changed since it was written** (details in each section):
>
> - `npm run lint` is no longer `eslint .` alone. It is
>   `eslint . && stylelint "src/**/*.css"` — the typography-token gate (JL-416)
>   rides on the same command.
> - The corrupt `acorn-jsx` no longer reproduces in this workspace; the shared
>   store now has a complete copy including `xhtml.js`.
> - The CI `lint` job **is still `continue-on-error: true`**, so lint still does
>   not block. But `npm run lint` now passes clean (verified below), which was
>   the last precondition §1 left open for making it blocking.
> - The suite totals quoted in §2 are long superseded. The backend suite was
>   91 files / 1,293 tests then; it is **172 files / 2,256 tests** now, alongside
>   **170 frontend files / 1,651 tests**.
>
> For the current state of the gates, see
> [`../CONTRIBUTING.md`](../CONTRIBUTING.md#the-four-automated-gates).

This document explains two CI/local-tooling issues that undermined the automated
quality gates, their root causes, and how to verify each is healthy.

---

## 1. ESLint fails locally with `Cannot find module './xhtml'`

**Status: resolved.** The pin is still in `package.json` and must stay.

### Symptom

Running the lint gate locally blows up before linting a single file:

```
$ npm run lint
Oops! Something went wrong! :(
ESLint: 9.39.3
Error: Cannot find module './xhtml'
Require stack:
- .../node_modules/acorn-jsx/index.js
- .../node_modules/espree/dist/espree.cjs
- .../node_modules/eslint/lib/languages/js/index.js
  ...
```

### Root cause

The failure is **not** a code or config problem — it is a **corrupt `acorn-jsx`
install in the local `node_modules`**. `acorn-jsx/index.js` does
`require('./xhtml')`, but the `xhtml.js` file is missing from the installed
package (a partial/incomplete extraction). ESLint's parser (`espree`) depends on
`acorn-jsx`, so ESLint cannot even start.

In this workspace the situation was aggravated because `node_modules` is a
**Windows junction to a shared store** used across the whole worktree pipeline.
The corrupt `acorn-jsx` lived in that shared store, so it could not be repaired
from inside an individual worktree (and must never be repaired with
`npm install` there — an install mutates the shared store for every worktree).

### The fix that CI relies on (JL-99)

`package.json` pins the package via an `overrides` block:

```json
"overrides": {
  "acorn-jsx": "5.3.2"
}
```

A **clean install from the lockfile (`npm ci`)** honors this override and fetches
a *complete* `acorn-jsx@5.3.2` (including `xhtml.js`). This is exactly what CI
does. `npm ci` deletes `node_modules` and reinstalls deterministically from
`package-lock.json`, so it cannot inherit the partial extraction that a plain
`npm install` (or a shared junction) can leave behind.

### Current state (verified 1 Sep 2026)

The shared store now contains a complete `acorn-jsx` — `xhtml.js` is present —
so the symptom does not reproduce. **Leave the `overrides` entry in place**: it
is what makes the resolution deterministic, and removing it invites the same
partial extraction back.

> ⚠️ Still true: do **not** run `npm install` / `npm ci` inside a pipeline
> worktree whose `node_modules` is a junction to the shared store — it mutates
> the store for every other worktree. A worktree with its own real
> `node_modules` directory is fine to install into.

### CI status

`.github/workflows/ci.yml` has a dedicated **`lint` job** that runs:

```yaml
- run: npm ci
- run: npm run lint
```

So `npm run lint` **is** wired into CI. The job is **still** marked
`continue-on-error: true`, i.e. it surfaces lint problems but does **not** block
the pipeline. The `test` and `build` jobs do block.

**Can it be made blocking now? Yes — and the last prerequisite is now met.**
The original blocker was a working parser in CI (in place since JL-99), and the
local corruption is gone too. The remaining step was "a single green run
confirming the codebase is actually clean under the current ruleset".

That was run on 1 September 2026 against `main` @ `8954753`, in a standalone
worktree with its own `node_modules`:

```
$ npm run lint
> eslint . && stylelint "src/**/*.css"
$ echo $?
0
```

Both halves pass with zero findings. Deleting the `continue-on-error: true` line
from the `lint` job should now be safe.

One thing that has changed since this was written, and raises the stakes:
`npm run lint` is now `eslint . && stylelint "src/**/*.css"`, and stylelint
carries the typography-token hard gate (JL-416) over every stylesheet under
`src/` bar the two token-definition sites. So **the stylelint gate currently does not block CI either.** Its Vitest
counterpart, `src/test/TypographyTokens.JL394.test.js`, runs under the blocking
`test` job and does — which is the only reason the typography ratchet has held.
Flipping the lint job to blocking would close that asymmetry.

---

## 2. Flaky JL-93 login-lockout integration test

**Status: resolved.** Both halves of the fix are still in the code —
`setLoginLockout` at `server/routes/auth.js:41` and the `30000` timeout at
`server/__tests__/security-middleware-JL93.test.js:319`.

### Symptom

`server/__tests__/security-middleware-JL93.test.js` → the test
*"429s once the identity is locked out after repeated bad passwords"* passed in
isolation but could fail intermittently under the **full parallel backend
suite**.

### Root cause

Two coupled factors:

1. **Shared mutable singleton.** The login route (`server/routes/auth.js`) used
   the process-wide `loginLockout` singleton from
   `server/middleware/loginLockout.js` directly. That singleton holds in-memory
   failure counters. Any auth-touching suite in the same worker could leave
   state on it, so the test's determinism depended on nothing else ever mutating
   the shared instance — a fragile assumption under parallel execution.
2. **Contention-driven duration.** The test performs **6 sequential `supertest`
   round-trips**, each spinning up a real HTTP server. In isolation the test took
   ~1.3s; under the full 91-file suite of the day, CPU contention inflated it to
   **7–8s** — enough to blow the 5s default per-test timeout on a busy box.

### The fix (JL-172)

Both factors addressed without weakening the assertion (still: 5 bad logins →
`401`, 6th → `429` with `Retry-After` and the "too many failed login" error):

- **State isolation via an injection seam.** `server/routes/auth.js` keeps the
  active lockout tracker in a swappable module-level variable and exports
  `setLoginLockout(instance)` (call with no args to restore the shared default).
  Production always uses the default singleton. The test's `beforeEach` injects a
  fresh `createLoginLockout()` instance and `afterEach` restores the default, so
  the route counts failures against a `Map` no other suite can see.
- **Timeout headroom.** The slow supertest test carries an explicit `30000`ms
  timeout.

Note that the second factor has since been addressed globally as well: JL-377
raised the project-wide `testTimeout`/`hookTimeout` to **20s** and split the
suite into `client`/`server` Vitest projects so backend tests no longer pay for
a jsdom environment they never use. The per-test `30000` remains as belt and
braces.

### How to verify

```bash
# Isolated — 15 tests in the file:
npx vitest run server/__tests__/security-middleware-JL93.test.js

# Full backend project — the lockout test must pass consistently:
npx vitest run --project server
```

Verified for JL-172 at the time: 3 consecutive full-suite runs all green
(1,293/1,293), the lockout test passing every time at 7.1s / 7.3s / 8.3s.

Re-verified 1 September 2026 on `main` @ `8954753`: `npx vitest run --project
server` → **172 files / 2,256 tests, all passing**, 161s wall clock. The flake
has not returned. Those totals supersede the 91-file / 1,293-test figures above.

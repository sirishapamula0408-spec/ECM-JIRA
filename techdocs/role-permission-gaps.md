# RBAC Gap Analysis — Current vs Target Role Model

Analyzed against `origin/main` (4951f67, 2026-07). Target model: Owner > Admin > Member > Viewer (workspace) + Lead/Admin/Member/Viewer (project).

**Target summary**
1. Only Admin/Owner may access ALL projects; Member/Viewer only projects they are explicitly members of.
2. Member/Viewer see left nav EXCEPT Teams and project-access management (Admin-only). Admin/Owner see everything incl. Users.
3. Member: create/edit/DELETE issues, tasks, stories, epics within their projects. No settings/access/teams/users management.
4. Viewer: strictly read-only.

## Capability Matrix — CURRENT vs TARGET

| Action | Owner/Admin (cur → tgt) | Member (cur → tgt) | Viewer (cur → tgt) |
|---|---|---|---|
| See ALL projects in listing | **No** → Yes | No (own only) → No | No (own only) → No |
| Open any project/issue by id (`GET /projects/:id`, `GET /issues/:id`) | Yes → Yes | **Yes (any)** → own projects only | **Yes (any)** → own projects only |
| List all issues (`GET /api/issues`) | Yes → Yes | **All projects** → own projects | **All projects** → own projects |
| Create/edit issue, task, story, epic | Yes → Yes | Yes (any project) → yes, own projects | No (backend) / **UI shown on Backlog** → No |
| Delete issue/epic | Yes → Yes | Backend: yes (`requireRole('Member')`); **UI: hidden (`canDeleteIssue: isProjectAdmin`)** → Yes (own projects) | No → No |
| Labels create/rename/delete, set issue labels | Yes → Yes | Yes → Yes | **Yes (routes ungated)** → No |
| Comment reactions, sprint retros | Yes → Yes | Yes → Yes | **Yes (ungated)** → No |
| See Teams nav / open /teams | Yes → Yes | **Yes** → No | **Yes** → No |
| Open Project Settings incl. Access tab UI | Yes → Yes | **Yes (page not permission-gated)** → No | **Yes** → No |
| Manage project members (API) | Yes → Yes | No (`requireProjectRole('Admin')`) ✓ | No ✓ |
| Users admin area | Yes ✓ | No ✓ (`canManageUsers`) | No ✓ |
| Manage sprints | Yes → Yes | No (`requireRole('Admin')`) ✓ | No ✓ |

## GAPS

### 1. Admin/Owner do NOT see all projects (backend)
`GET /api/projects/` (`server/routes/projects.js:68-115`) filters every user — including workspace Admin/Owner — to projects where they are a `project_members` row or the lead. There is no Admin/Owner branch.
**Target:** Admin/Owner see ALL (workspace-scoped) projects. **Fix:** add an isAdmin/isOwner branch in `router.get('/')` that skips the membership join (keep JL-96 workspace scoping + JL-219 archived filter).

### 2. Member/Viewer can read ANY project/issue by direct access (backend)
- `GET /api/projects/:id` (`projects.js:119`) — no membership check.
- `GET /api/projects/:id/members` (`projects.js:321`) — ungated.
- `GET /api/issues` (`issues.js:209`) and `GET /api/issues/:id` (`issues.js:265`) — return issues across ALL projects with no project-membership scoping. Same for `GET /:id/history` (823), `/:id/epic-children` (847), `/:parentId/subtasks` (871).
**Target:** non-admin users only see/access projects they belong to. **Fix:** membership guard (member-of-project OR workspace Admin/Owner) on project detail/children; scope issue list + detail to the caller's projects.

### 3. Mutations gated by WORKSPACE role only, not project membership (backend)
`POST /api/issues` (315), `PATCH /:id` (485), `PATCH /:id/status` (712), `POST /:parentId/subtasks` (890), `POST /bulk` (963), `DELETE /:id` (1127), `POST /:id/clone` (1146) all use `requireRole('Member')` (workspace role). Same pattern in `comments.js` (82/214/244), `worklogs.js` (68/87/95), `attachments.js` (127/223), `issueLinks.js` (53/85). Consequences: a workspace **Member can create/edit/delete issues in projects they are not a member of** (violates target #1/#3 scoping), and a workspace-Viewer holding a project Member role is wrongly blocked. Epics are `issue_type='Epic'` rows in the same routes (JL-76), so this covers epics too.
**Fix:** resolve the issue's `project_id` → load project role (`loadProjectRole` in `server/middleware/authorize.js:70`) → require project Member+ (workspace Admin/Owner bypass already exists in `requireProjectRole`, `authorize.js:96-113`).

### 4. Teams nav + project-access management exposed to Member/Viewer (frontend)
- `src/components/layout/Sidebar.jsx` — `productItems` includes `{ label: 'Teams', path: '/teams' }` unconditionally; rendering even force-allows it: `const isAllowed = hasProjects || item.label === 'Teams' || item.label === 'Users'`. Only Users is gated (`canManageUsers`).
- `src/App.jsx:193` — `<Route path="/teams" element={<TeamsPage />} />` has no `RequireRole` guard (contrast `/users` at 194-201).
- `src/pages/ProjectSettingsPage/ProjectSettingsPage.jsx` — imports **no** `usePermissions`; the Access tab (member add/remove/role-edit UI, lines ~611/783-988) renders for any user. Backend rejects the mutations, but the management UI is fully exposed.
**Target:** Teams and project-access management are Admin-only in nav/UI. **Fix:** gate Teams sidebar item + `/teams` route behind `isAdmin`; gate ProjectSettings Access tab (or whole settings page) behind `canManageProjectSettings`.

### 5. Members cannot delete issues/epics in the UI (frontend + consistency)
`src/hooks/usePermissions.js:81` — `canDeleteIssue: isProjectAdmin`. Target #3 says Members can delete within their projects. Additionally `canDeleteIssue` is not actually wired to any UI: `src/pages/BacklogPage/BacklogPage.jsx` (bulk Delete action, line ~164) uses no permission check at all. Backend `DELETE /api/issues/:id` already permits workspace Members (`issues.js:1127`) — so today the UI hides delete from Members while, conversely, ungated UI paths expose it to Viewers.
**Fix:** `canDeleteIssue: effectiveRank >= ROLE_RANK.Member`; wire it into BacklogPage bulk toolbar / issue delete affordances; keep backend at project-Member+ (per gap 3).

### 6. Viewer mutation leaks — ungated backend routes (backend)
- `server/routes/labels.js` — `POST /projects/:projectId/labels` (34), `PUT .../labels/:labelId` (61), `DELETE .../labels/:labelId` (117), `PUT /issues/:issueId/labels` (136): **no role gate at all**.
- `server/routes/comments.js:163` — `POST /:id/reactions`: ungated.
- `server/routes/sprints.js` — `POST /:id/retros` (299), `DELETE /:sprintId/retros/:retroId` (337): ungated (other sprint routes are `requireRole('Admin')`).
- Minor/decide: `watchers.js` (22/40) and `votes.js` (30/48) are ungated; these are self-scoped (watch/vote) and may deliberately stay open to Viewers — product call.
**Fix:** add `requireRole('Member')` minimum (project-scoped per gap 3) to labels/reactions/retros mutations.

### 7. Viewer read-only UI not enforced (frontend)
`src/pages/BacklogPage/BacklogPage.jsx` imports no `usePermissions` — inline create forms, the bulk action toolbar (Status/Assignee/Priority/Sprint/**Delete**), and sprint menus render for Viewers. `IssueDetailPage` gates via `canEditIssue` (line 221) and `BoardPage` via `canManageProjectSettings` (line 32), but Backlog (and any similar ungated surfaces) contradict the CLAUDE.md claim that "all pages gate create/edit/delete actions".
**Fix:** apply `canCreateIssue`/`canEditIssue`/`canDeleteIssue` gating on BacklogPage (+ audit Roadmap/ActiveSprint for the same).

## What is already correct
- Project member add/remove/role-edit endpoints: `requireProjectRole('Admin')` with last-admin guard + audit (JL-212/213) — `projects.js:335/372/416`.
- Users admin area: `canManageUsers` (Admin/Owner) in Sidebar + `RequireRole` on `/users` (JL-195).
- Sprint management Admin-only; custom-field/component definitions Admin-only.
- Workspace Admin/Owner bypass of project checks (`authorize.js`), Lead ranked above Admin (JL-210).

## Proposed tickets
(a) Admin/Owner see ALL projects in listing — gap 1 (backend)
(b) Enforce project-membership on read endpoints — gap 2 (backend)
(c) Project-scoped mutation authorization — gap 3 (backend)
(d) Hide Teams + project-access UI from Member/Viewer — gap 4 (frontend)
(e) Members can delete issues/tasks/stories/epics — gap 5 (frontend)
(f) Close Viewer mutation leaks (labels/reactions/retros) — gap 6 (backend)
(g) Viewer read-only UI enforcement on Backlog etc. — gap 7 (frontend)

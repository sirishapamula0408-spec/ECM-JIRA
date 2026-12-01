# Proposed Backlog 2 — Quick Wins (2026-07-17)

Product/engineering analysis of `origin/main` looking for genuinely easy (~half a day or less), high-value improvements that are **not yet built and not already ticketed**.

Method: full sweep of the existing JL backlog (JL-1..JL-213 via JQL) to exclude anything implemented or ticketed — including the User Management epic (JL-190..197), pagination (JL-205/206), bulk delete (JL-207/209), quick-wins JL-198..204 and JL-157..169, and the RBAC batch (JL-210..213) — then code-level verification on `origin/main` (route surface in `server/index.js` + targeted greps of routes/pages/components) that each proposal is truly absent.

## Proposals (all created as Jira tickets)

| JL key | Title | Area | Size | Type | Labels |
|---|---|---|---|---|---|
| [JL-214](https://sedin.atlassian.net/browse/JL-214) | Issue voting — vote/unvote endpoints + vote count on issue detail | Issues (backend + small UI) | ~half day | Story | quick-win, backend |
| [JL-215](https://sedin.atlassian.net/browse/JL-215) | Flag issue as impediment — toggle + flag indicator on board and backlog cards | Board / Backlog | ~half day | Story | quick-win, frontend |
| [JL-216](https://sedin.atlassian.net/browse/JL-216) | Drag-and-drop and paste-to-attach files on issue detail | Issue detail (frontend only) | ~half day | Story | quick-win, frontend |
| [JL-217](https://sedin.atlassian.net/browse/JL-217) | Comment/activity feed sort-order toggle (newest vs oldest first) | Issue detail (frontend only) | ~2-3 h | Task | quick-win, polish |
| [JL-218](https://sedin.atlassian.net/browse/JL-218) | Component edit endpoint (PATCH) + inline edit in Project Settings | Components (backend + UI) | ~half day | Task | quick-win, backend |
| [JL-219](https://sedin.atlassian.net/browse/JL-219) | Project archive — archive/unarchive toggle, hidden from active lists | Projects | ~half day | Story | quick-win, backend |
| [JL-220](https://sedin.atlassian.net/browse/JL-220) | Accessibility: skip-to-content link + focus reset on route change | App shell (a11y) | ~2-3 h | Task | quick-win, polish |
| [JL-221](https://sedin.atlassian.net/browse/JL-221) | Unread notification count in browser tab title | Notifications (frontend only) | ~2-3 h | Task | quick-win, polish |

## Evidence of the gaps (verified on origin/main)

- **JL-214 voting:** no `vote` match anywhere in `server/` or `src/`; watchers (JL-43) exist but voting was never built or ticketed.
- **JL-215 flag:** no `flagged`/`impediment` concept in `server/db.js` issues schema or any page; only unrelated matches (virus-scan "flagged").
- **JL-216 drop/paste attach:** zero `onPaste` handlers in `src/`; no `onDrop` in `IssueDetailPage.jsx` (existing `onDrop` hits are board/backlog card DnD). Upload API (`src/api/attachmentApi.js`) already exists, so this is UI-only.
- **JL-217 comment sort:** activity entries hard-coded newest-first at `src/pages/IssueDetailPage/IssueDetailPage.jsx` (~line 878), no toggle.
- **JL-218 component edit:** `server/routes/components.js` exposes only GET/POST/DELETE — no update route; ProjectSettingsPage imports only `fetchProjectComponents, createComponent, deleteComponent`.
- **JL-219 project archive:** no `archiv*` concept in `server/routes/` or `src/pages/`; the only removal path is destructive `DELETE /api/projects/:id`.
- **JL-220 skip link:** `src/App.jsx` has `<main role="main">` but no skip link exists in the repo and no focus management on route change (WCAG 2.4.1 gap).
- **JL-221 tab-title badge:** `usePageTitle` (JL-202) sets per-page titles but never includes `unreadCount` from `NotificationContext`; count is invisible when the tab is backgrounded.

## Explicitly rejected as duplicates / already built

Password visibility toggle and remember-me (LoginPage has both), forgot password (JL-83), Teams page member search (built), backlog panel expand/collapse (built), avatar upload (ProfilePage has FileReader upload), due-date badges (JL-167), page titles (JL-202), notification preferences/cleanup (JL-200/201), label editing (JL-199), attachment validation (JL-203), board quick filters/swimlanes (JL-85), comment reactions/threading (JL-139).

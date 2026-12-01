# Proposed Quick-Win Backlog (2026-07-17)

Easy, high-value improvements identified from a read-only review of `server/routes/*` and `src/pages/*`.
All are roughly a half-day or less, independently shippable, and verified as **not** already covered by the
existing JL backlog (including the Quick Wins theme JL-157..169 and the User Management epic JL-190..197).
All were created in Jira project **JL** with labels `quick-win` + area.

| # | Title | Area | Size | JL key | Rationale |
|---|-------|------|------|--------|-----------|
| 1 | Change password for logged-in users (endpoint + Profile Security section) | backend | ~0.5d | [JL-198](https://sedin.atlassian.net/browse/JL-198) | `auth.js` has register/login/forgot/reset, but a signed-in user has no way to change their password. |
| 2 | Label edit: rename/recolor endpoint + inline edit in LabelPicker | backend | ~0.5d | [JL-199](https://sedin.atlassian.net/browse/JL-199) | `labels.js` has no PUT/PATCH — the only "edit" today is delete + recreate, which strips the label from every issue. |
| 3 | Notification preferences UI — surface existing preferences API | frontend | ~0.5d | [JL-200](https://sedin.atlassian.net/browse/JL-200) | `GET/PUT /api/notifications/preferences` (in-app/email/digest) exists since JL-42 but no page renders it; users can't control notifications. |
| 4 | Notification cleanup: dismiss single + "Clear read" bulk action | frontend | ~0.5d | [JL-201](https://sedin.atlassian.net/browse/JL-201) | `DELETE /api/notifications/:id` exists but is unused by the UI; the list grows forever with no cleanup. |
| 5 | Per-page browser tab titles (`usePageTitle` hook) | polish | ~0.25d | [JL-202](https://sedin.atlassian.net/browse/JL-202) | `document.title` is never set anywhere — every tab says "ECM Project Tracker", making multi-tab work, history, and bookmarks useless. |
| 6 | Attachment upload validation — size cap + type allowlist, clear errors | backend | ~0.5d | [JL-203](https://sedin.atlassian.net/browse/JL-203) | `attachments.js` has zero validation; oversized uploads only die at the opaque global 25 MB JSON limit, and executables are accepted. |
| 7 | Server-side length caps + trim for text fields (issues/projects/sprints) | backend | ~0.5d | [JL-204](https://sedin.atlassian.net/browse/JL-204) | The global 25 MB JSON limit means any endpoint accepts multi-MB titles today; presence/enum checks exist but no length caps or trimming. |

## Ideas considered and rejected (already covered or not easy)

- Clone issue, star projects, comment edit/delete, copy issue link, assign-to-me, recently viewed,
  keyboard shortcuts, bulk watch, overdue indicators, relative timestamps, "my open issues" chip —
  all already ticketed under Theme 14 (JL-157..169).
- `/api/health` readiness probe — covered by JL-98 (observability).
- Pagination on list endpoints — covered by JL-100.
- Password policies / enforced 2FA — covered by JL-134; SMTP reset delivery by JL-83.
- Board quick filters / WIP limits — covered by JL-85; label filtering falls under JL-75/JL-85.
- Login password show/hide + autocomplete a11y — already implemented in `LoginPage.jsx`.
- Structured sprint dates (replace free-text `date_range`) — touches burndown/report work (JL-49/JL-86), not a quick win.
- Empty-state component adoption — JL-71 already introduced `EmptyState` (on its branch); re-ticketing would duplicate.

// JL-495 — what kind of event an activity row records.
//
// The Activity page has a Type column and a Type filter, and both read
// `activity.activity_type`. No issue writer has ever set that column: every
// issue event is stored as 'general' (the column default), member events as
// 'member'. So the Type column was blank on every row, and the filter's Issues /
// Comments / Sprints options matched nothing at all.
//
// The event is already in the row, though: writers phrase `action` the same way
// every time ("created KEY (title)", "moved KEY to STATUS", "commented on KEY",
// "removed member x", "changed x role from A to B"). Classifying the text covers
// the rows that exist as well as new ones, with no backfill and no writer change
// that could drift. One table here drives both the label on a row and the SQL
// for the filter, so the two cannot disagree.

/**
 * Ordered: the first match wins. `test` classifies a row in JS, `where` is the
 * same rule as a parameterised WHERE fragment for the Type filter.
 */
export const ACTIVITY_KINDS = [
  {
    kind: 'member',
    label: 'Member',
    test: (action, type) => type === 'member',
    where: { sql: 'activity_type = ?', params: ['member'] },
  },
  {
    kind: 'created',
    label: 'Created',
    test: (action) => /^created\s/i.test(action),
    where: { sql: 'action ILIKE ?', params: ['created %'] },
  },
  {
    kind: 'transitioned',
    label: 'Transitioned',
    test: (action) => /^(moved|closed|reopened|resolved)\s/i.test(action),
    where: { sql: '(action ILIKE ? OR action ILIKE ? OR action ILIKE ? OR action ILIKE ?)', params: ['moved %', 'closed %', 'reopened %', 'resolved %'] },
  },
  {
    kind: 'commented',
    label: 'Commented',
    test: (action) => /^commented\b/i.test(action),
    where: { sql: 'action ILIKE ?', params: ['commented%'] },
  },
  {
    kind: 'assigned',
    label: 'Assigned',
    test: (action) => /^(assigned|unassigned)\b/i.test(action),
    where: { sql: '(action ILIKE ? OR action ILIKE ?)', params: ['assigned%', 'unassigned%'] },
  },
  {
    kind: 'attached',
    label: 'Attached',
    test: (action) => /^attached\b/i.test(action),
    where: { sql: 'action ILIKE ?', params: ['attached%'] },
  },
]

/** Everything none of the rules above claims. */
export const OTHER_KIND = { kind: 'updated', label: 'Updated' }

const BY_KIND = new Map(ACTIVITY_KINDS.map((k) => [k.kind, k]))

/** @returns {{ kind: string, label: string }} */
export function classifyActivity(action, activityType) {
  const text = String(action || '').trim()
  const match = ACTIVITY_KINDS.find((k) => k.test(text, activityType))
  return match ? { kind: match.kind, label: match.label } : { ...OTHER_KIND }
}

/** Valid values for ?type= on GET /api/activity. */
export const ACTIVITY_KIND_VALUES = [...ACTIVITY_KINDS.map((k) => k.kind), OTHER_KIND.kind]

/**
 * Parameterised WHERE fragment for one kind ({ sql, params }), or null when
 * `kind` is not one. 'updated' is "none of the others", so it negates every
 * rule; COALESCE keeps a NULL activity_type from turning the negation into
 * NULL (which a WHERE treats as false).
 */
export function activityKindClause(kind) {
  if (BY_KIND.has(kind)) return BY_KIND.get(kind).where
  if (kind === OTHER_KIND.kind) {
    const parts = ACTIVITY_KINDS.map((k) => k.where)
    return {
      sql: `NOT (${parts.map((w) => w.sql.replace('activity_type = ?', "COALESCE(activity_type, '') = ?")).join(' OR ')})`,
      params: parts.flatMap((w) => w.params),
    }
  }
  return null
}

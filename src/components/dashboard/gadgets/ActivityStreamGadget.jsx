import { useEffect, useState, useRef } from 'react'
import { ActivityItem } from '../../activity/ActivityItem'
import { EmptyState } from '../../common/EmptyState'
import { activityRowsOf, fetchActivity } from '../../../api/dashboardApi'

/*
 * JL-472: the empty state is the shared <EmptyState> (JL-244), not a local
 * <p> + <small>.
 *
 * The bespoke version had no icon, no heading element, and used <small> for
 * what is a description rather than fine print — and it carried its own colour
 * and padding, which meant its dark-theme treatment had to be remembered
 * separately and never was. EmptyState brings all of that, and this gadget now
 * looks like every other empty state in the app instead of like itself.
 */
const EMPTY_ICON = (
  <svg viewBox="0 0 40 40" width="40" height="40" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 20h6l4-9 6 18 4-11 2.5 4H36" />
  </svg>
)

/** How many events the gadget shows. */
export const ACTIVITY_STREAM_LIMIT = 20

/*
 * JL-495 — the gadget fetches its own, scoped feed.
 *
 * It used to show the app-wide `activity` loaded once at sign-in and refresh
 * with fetchActivity(); both checked Array.isArray() on a response that is an
 * object ({ activities, … }), so the list was always empty and the gadget said
 * "No activity yet" on a workspace full of issues. It also ignored the
 * dashboard's Project filter. It now asks the server for the newest
 * ACTIVITY_STREAM_LIMIT events in the dashboard's scope (projectId, and the
 * Assignee filter as the actor), on mount, when the scope changes, and every
 * refreshInterval. `activity` from the page is only the first paint.
 */
export function ActivityStreamGadget({ activity: initialActivity, config, projectId = null, actor = null }) {
  const [items, setItems] = useState(() => activityRowsOf(initialActivity))
  const refreshInterval = config?.refreshInterval || 30000
  const intervalRef = useRef(null)

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        const data = await fetchActivity({ projectId: projectId || undefined, actor: actor || undefined, limit: ACTIVITY_STREAM_LIMIT })
        if (!cancelled) setItems(activityRowsOf(data))
      } catch { /* keep what is shown; the next refresh retries */ }
    }
    load()
    intervalRef.current = setInterval(load, refreshInterval)
    return () => { cancelled = true; clearInterval(intervalRef.current) }
  }, [projectId, actor, refreshInterval])

  if (items.length === 0) {
    return (
      <EmptyState
        icon={EMPTY_ICON}
        title="No activity yet"
        description="Create some issues or invite teammates to see activity here."
      />
    )
  }

  return (
    <div className="activity-stream-gadget">
      <ul className="activity-list">
        {items.slice(0, ACTIVITY_STREAM_LIMIT).map((item) => (
          <ActivityItem key={item.id} item={item} />
        ))}
      </ul>
    </div>
  )
}

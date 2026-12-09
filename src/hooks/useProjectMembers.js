import { useEffect, useState } from 'react'
import { fetchProjectMembers } from '../api/projectApi'

const EMPTY = []

/**
 * The people who can be assigned work in a project: its project members,
 * without deactivated ones. Assignee pickers use this, never the whole
 * workspace list.
 *
 * Keyed by project, so a previous project's team is never returned while the
 * next one loads. `loaded` is true once the list for `projectId` has arrived
 * (an empty list after a failed request also counts as loaded).
 */
export function useProjectMembers(projectId) {
  const [state, setState] = useState({ projectId: null, list: EMPTY })

  useEffect(() => {
    if (!projectId) return undefined
    let cancelled = false
    fetchProjectMembers(projectId)
      .then((rows) => {
        if (cancelled) return
        const list = (Array.isArray(rows) ? rows : []).filter((m) => m && m.name && m.status !== 'Deactivated')
        setState({ projectId, list })
      })
      .catch(() => { if (!cancelled) setState({ projectId, list: EMPTY }) })
    return () => { cancelled = true }
  }, [projectId])

  const loaded = Boolean(projectId) && state.projectId === projectId
  return { members: loaded ? state.list : EMPTY, loaded }
}

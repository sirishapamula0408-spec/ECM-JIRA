import { useEffect, useState } from 'react'
import { fetchProjectMembers } from '../api/projectApi'

const EMPTY = []

// Project roles that are read-only inside the project (ROLE_RANK 1 in
// server/middleware/authorize.js): they cannot edit an issue, so they are not
// offered as assignees.
const READ_ONLY_PROJECT_ROLES = new Set(['Viewer', 'Release Monitor'])
// Workspace roles that bypass project roles entirely and can edit anywhere.
const BYPASS_WORKSPACE_ROLES = new Set(['Admin', 'Owner'])

/**
 * Can this project-member row be assigned work? Mirrors the server's write
 * rule (resolveProjectAccess): the project role decides inside the project,
 * except that a workspace Admin/Owner can always edit.
 */
export function isAssignable(member) {
  if (BYPASS_WORKSPACE_ROLES.has(member?.global_role)) return true
  return !READ_ONLY_PROJECT_ROLES.has(member?.project_role)
}

/**
 * A project's members, without deactivated ones.
 *
 * - `members`    — everyone on the project (e.g. the Backlog's people filter).
 * - `assignable` — the subset an Assignee picker offers: project Viewers and
 *                  Release Monitors are left out (see isAssignable).
 *
 * Keyed by project, so a previous project's team is never returned while the
 * next one loads. `loaded` is true once the list for `projectId` has arrived
 * (an empty list after a failed request also counts as loaded).
 */
export function useProjectMembers(projectId) {
  const [state, setState] = useState({ projectId: null, list: EMPTY, assignable: EMPTY })

  useEffect(() => {
    if (!projectId) return undefined
    let cancelled = false
    fetchProjectMembers(projectId)
      .then((rows) => {
        if (cancelled) return
        const list = (Array.isArray(rows) ? rows : []).filter((m) => m && m.name && m.status !== 'Deactivated')
        setState({ projectId, list, assignable: list.filter(isAssignable) })
      })
      .catch(() => { if (!cancelled) setState({ projectId, list: EMPTY, assignable: EMPTY }) })
    return () => { cancelled = true }
  }, [projectId])

  const loaded = Boolean(projectId) && state.projectId === projectId
  return {
    members: loaded ? state.list : EMPTY,
    assignable: loaded ? state.assignable : EMPTY,
    loaded,
  }
}

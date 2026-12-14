// JL-480: the session cookie is sent automatically; sessionHeaders() adds the
// CSRF token and workspace header, the same ones api() sends.
import { api, sessionHeaders } from './client.js'

// JL-235: trigger a CSV download for a report endpoint. Uses a raw fetch with
// the Bearer header because the shared api() client always parses JSON, which
// would corrupt the CSV payload. Appends format=csv to the given path.
export async function downloadReportCsv(path, filename) {
  const sep = path.includes('?') ? '&' : '?'
  const res = await fetch(`${path}${sep}format=csv`, {
    headers: sessionHeaders(),
  })
  if (!res.ok) throw new Error('CSV export failed')
  const blob = await res.blob()
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

export const fetchDashboard = () => api('/api/dashboard')
export const fetchReports = (projectId) =>
  api(projectId ? `/api/reports?projectId=${projectId}` : '/api/reports')
// JL-49: Burndown / Burnup chart data for a sprint.
export const fetchBurndown = (sprintId, unit = 'points') =>
  api(`/api/reports/burndown?sprintId=${sprintId}&unit=${unit}`)
export const fetchBurnup = (sprintId, unit = 'points') =>
  api(`/api/reports/burnup?sprintId=${sprintId}&unit=${unit}`)

// JL-51: Cycle Time Analytics (per-issue cycle/lead days + percentile summary).
export const fetchCycleTime = (projectId, filters = {}) => {
  const query = new URLSearchParams()
  if (projectId) query.set('projectId', projectId)
  if (filters.issueType) query.set('issueType', filters.issueType)
  if (filters.priority) query.set('priority', filters.priority)
  if (filters.assignee) query.set('assignee', filters.assignee)
  const qs = query.toString()
  return api(`/api/reports/cycle-time${qs ? `?${qs}` : ''}`)
}

// JL-87: Sprint Report + Created-vs-Resolved report
export const fetchSprintReport = (sprintId) => api(`/api/reports/sprint/${sprintId}`)

export const fetchCreatedResolved = ({ projectId, days = 30 } = {}) => {
  const query = new URLSearchParams()
  if (projectId) query.set('projectId', projectId)
  if (days) query.set('days', days)
  const qs = query.toString()
  return api(`/api/reports/created-resolved${qs ? `?${qs}` : ''}`)
}
// JL-53: Capacity Planning — per-assignee committed points vs capacity.
export const fetchCapacity = (sprintId) =>
  api(`/api/reports/capacity?sprintId=${sprintId}`)

export const setCapacity = ({ sprintId, assignee, capacityPoints }) =>
  api('/api/reports/capacity', {
    method: 'PUT',
    body: JSON.stringify({ sprintId, assignee, capacityPoints }),
  })

// JL-154: cross-project portfolio roll-up (per-project KPIs + aggregate).
export const fetchPortfolioSummary = () => api('/api/portfolio/summary')

// JL-155: Time-in-status metrics + control chart (issue_history based).
export const fetchTimeInStatus = (projectId) =>
  api(`/api/projects/${projectId}/reports/time-in-status`)

export const fetchControlChart = (projectId, window) => {
  const qs = window ? `?window=${window}` : ''
  return api(`/api/projects/${projectId}/reports/control-chart${qs}`)
}

export const fetchRoadmap = () => api('/api/roadmap')
export const fetchWorkflows = () => api('/api/workflows')
/**
 * JL-495: the rows of a GET /api/activity response.
 *
 * The endpoint has returned { activities, total, … } since JL-44's pagination,
 * but the app shell and the dashboard's Activity Stream both kept checking
 * Array.isArray(response), which is never true, so the gadget always fell back
 * to an empty list and said "No activity yet". Accepts either shape.
 */
export function activityRowsOf(response) {
  if (Array.isArray(response)) return response
  return Array.isArray(response?.activities) ? response.activities : []
}

export const fetchActivity = (params = {}) => {
  const query = new URLSearchParams()
  if (params.type) query.set('type', params.type)
  if (params.projectId) query.set('projectId', params.projectId)
  if (params.actor) query.set('actor', params.actor)
  // JL-423: the team dimension for a team profile’s "Worked on" feed.
  if (params.teamId) query.set('teamId', params.teamId)
  if (params.limit) query.set('limit', params.limit)
  if (params.offset) query.set('offset', params.offset)
  if (params.cursor) query.set('cursor', params.cursor)
  if (params.dateFrom) query.set('dateFrom', params.dateFrom)
  if (params.dateTo) query.set('dateTo', params.dateTo)
  const qs = query.toString()
  return api(`/api/activity${qs ? `?${qs}` : ''}`)
}

/**
 * JL-495 — Activity Type column, linked keys, Dashboard Activity Stream (UI audit #6).
 *
 *  - Type was blank on every row: the page showed the raw activity_type and hid
 *    'general', which is what every issue event is stored as. The server now
 *    classifies each row from its action text (server/services/activityKind.js).
 *  - The Dashboard's Activity Stream said "No activity yet" on a busy workspace:
 *    it checked Array.isArray() on a { activities, … } response.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { classifyActivity, activityKindClause, ACTIVITY_KIND_VALUES } from '../../server/services/activityKind.js'

vi.mock('../api/dashboardApi', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, fetchActivity: vi.fn() }
})

import { activityRowsOf, fetchActivity } from '../api/dashboardApi'
import { ActivityStreamGadget, ACTIVITY_STREAM_LIMIT } from '../components/dashboard/gadgets/ActivityStreamGadget'

describe('JL-495 — classifyActivity', () => {
  it.each([
    ['created ALPHA-1 (Login page)', 'general', 'created', 'Created'],
    ['moved ALPHA-1 to IN PROGRESS', 'general', 'transitioned', 'Transitioned'],
    ['closed ALPHA-1', 'general', 'transitioned', 'Transitioned'],
    ['commented on ALPHA-1', 'general', 'commented', 'Commented'],
    ['assigned ALPHA-1 to Ada', 'general', 'assigned', 'Assigned'],
    ['attached spec.pdf to ALPHA-1', 'general', 'attached', 'Attached'],
    ['removed member x@y.test', 'member', 'member', 'Member'],
    ['changed x@y.test role from Viewer to Admin', 'member', 'member', 'Member'],
    ['created a new project Marketing', 'general', 'created', 'Created'],
    ['renamed the board', 'general', 'updated', 'Updated'],
    ['', null, 'updated', 'Updated'],
  ])('%s → %s', (action, type, kind, label) => {
    expect(classifyActivity(action, type)).toEqual({ kind, label })
  })

  it('has a parameterised filter clause for every kind, and none for an unknown value', () => {
    for (const kind of ACTIVITY_KIND_VALUES) {
      const clause = activityKindClause(kind)
      // Values travel as parameters; the only literal is COALESCE's empty string.
      expect(clause.sql.replace(/COALESCE\(activity_type, ''\)/g, '')).not.toMatch(/'/)
      expect((clause.sql.match(/\?/g) || []).length).toBe(clause.params.length)
    }
    expect(activityKindClause('issue')).toBeNull()
  })

  it("'updated' negates every other rule", () => {
    const { sql, params } = activityKindClause('updated')
    expect(sql.startsWith('NOT (')).toBe(true)
    const others = ACTIVITY_KIND_VALUES.filter((k) => k !== 'updated').flatMap((k) => activityKindClause(k).params)
    expect(params).toEqual(others)
  })
})

describe('JL-495 — activityRowsOf', () => {
  it('reads the paginated { activities } shape and a bare array alike', () => {
    expect(activityRowsOf({ activities: [{ id: 1 }], total: 1 })).toEqual([{ id: 1 }])
    expect(activityRowsOf([{ id: 2 }])).toEqual([{ id: 2 }])
    expect(activityRowsOf(null)).toEqual([])
    expect(activityRowsOf({})).toEqual([])
  })
})

describe('JL-495 — Dashboard Activity Stream', () => {
  const ROW = {
    id: 7, actor: 'Ada', action: 'moved OICL-87 to DONE', happened_at: 'Just now',
    created_at: new Date(Date.now() - 5 * 60_000).toISOString(),
  }

  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    fetchActivity.mockReset()
    fetchActivity.mockResolvedValue({ activities: [ROW], total: 1, hasMore: false })
  })
  afterEach(() => vi.useRealTimers())

  const renderGadget = (props = {}) => render(
    <MemoryRouter>
      <ActivityStreamGadget activity={[]} config={{ refreshInterval: 30000 }} {...props} />
    </MemoryRouter>,
  )

  it('shows activity from a { activities } response instead of "No activity yet"', async () => {
    renderGadget()
    expect(await screen.findByRole('link', { name: 'OICL-87' })).toHaveAttribute('href', '/browse/OICL-87')
    expect(screen.queryByText('No activity yet')).not.toBeInTheDocument()
  })

  it("fetches in the dashboard's scope: project and member", async () => {
    renderGadget({ projectId: '6', actor: 'Ada' })
    await waitFor(() => expect(fetchActivity).toHaveBeenCalledWith({ projectId: '6', actor: 'Ada', limit: ACTIVITY_STREAM_LIMIT }))
  })

  it('refetches when the scope changes', async () => {
    const view = renderGadget({ projectId: '6' })
    await waitFor(() => expect(fetchActivity).toHaveBeenCalledTimes(1))
    view.rerender(
      <MemoryRouter>
        <ActivityStreamGadget activity={[]} config={{ refreshInterval: 30000 }} projectId="9" />
      </MemoryRouter>,
    )
    await waitFor(() => expect(fetchActivity).toHaveBeenLastCalledWith(expect.objectContaining({ projectId: '9' })))
  })

  it('shows a relative time with the exact time on hover, not the stored "Just now"', async () => {
    renderGadget()
    await screen.findByRole('link', { name: 'OICL-87' })
    const time = document.querySelector('.activity-copy time')
    expect(time).not.toBeNull()
    expect(time.textContent).not.toBe('Just now')
    expect(time.getAttribute('title')).toBeTruthy()
  })

  it('keeps the empty state when the scope truly has no activity', async () => {
    fetchActivity.mockResolvedValue({ activities: [], total: 0 })
    renderGadget({ projectId: '6' })
    await waitFor(() => expect(fetchActivity).toHaveBeenCalled())
    expect(screen.getByText('No activity yet')).toBeInTheDocument()
  })
})

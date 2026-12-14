/**
 * JL-494 — Profile: Active sessions & devices (UI audit #5).
 *
 * The section rendered every session the API returned (428 rows for one user).
 * It now renders at most SESSIONS_PAGE_SIZE rows a page, marks and pins the
 * current session, offers "Revoke all other sessions", and keeps ended
 * sessions in a collapsed history that is only fetched when opened.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

vi.mock('../api/authApi', () => ({
  fetchSessions: vi.fn(),
  fetchSessionHistory: vi.fn(),
  revokeSession: vi.fn(() => Promise.resolve({ success: true })),
  revokeAllSessions: vi.fn(() => Promise.resolve({ success: true })),
}))

import { fetchSessions, fetchSessionHistory, revokeSession, revokeAllSessions } from '../api/authApi'
import { SessionsSection, SESSIONS_PAGE_SIZE } from '../pages/ProfilePage/SessionsSection'

const session = (id, extra = {}) => ({
  id, browser: 'Chrome', os: 'Windows', ip: `10.0.0.${id}`,
  createdAt: '2026-12-01T10:00:00Z', lastSeenAt: '2026-12-01T10:00:00Z', current: false, ...extra,
})

// 25 sessions; the current one deliberately NOT first in the API order.
const MANY = Array.from({ length: 25 }, (_, i) => session(i + 1, { current: i === 17 }))

const dataRows = () => screen.getAllByRole('row').filter((r) => r.closest('tbody') && !r.closest('details'))

beforeEach(() => {
  vi.clearAllMocks()
  fetchSessions.mockResolvedValue(MANY)
  fetchSessionHistory.mockResolvedValue([])
})

describe('JL-494 — bounded session list', () => {
  it('renders one page of 10 rows, not every session', async () => {
    render(<SessionsSection />)
    await screen.findByText('This device')
    expect(SESSIONS_PAGE_SIZE).toBe(10)
    expect(dataRows()).toHaveLength(10)
    expect(screen.getByText('1–10 of 25')).toBeInTheDocument()
  })

  it('pages forward and back', async () => {
    render(<SessionsSection />)
    await screen.findByText('This device')
    const pager = screen.getByRole('navigation', { name: 'Active session pages' })
    fireEvent.click(within(pager).getByRole('button', { name: 'Next' }))
    expect(screen.getByText('11–20 of 25')).toBeInTheDocument()
    fireEvent.click(within(pager).getByRole('button', { name: 'Next' }))
    expect(screen.getByText('21–25 of 25')).toBeInTheDocument()
    expect(dataRows()).toHaveLength(5)
    expect(within(pager).getByRole('button', { name: 'Next' })).toBeDisabled()
    fireEvent.click(within(pager).getByRole('button', { name: 'Previous' }))
    expect(screen.getByText('11–20 of 25')).toBeInTheDocument()
  })

  it('shows no pager for a single page', async () => {
    fetchSessions.mockResolvedValue([session(1, { current: true }), session(2)])
    render(<SessionsSection />)
    await screen.findByText('This device')
    expect(screen.queryByRole('navigation', { name: 'Active session pages' })).not.toBeInTheDocument()
  })
})

describe('JL-494 — current session', () => {
  it('is pinned first, marked, and has no Revoke button', async () => {
    render(<SessionsSection />)
    await screen.findByText('This device')
    const first = dataRows()[0]
    expect(first).toHaveAttribute('aria-current', 'true')
    expect(within(first).getByText('This device')).toBeInTheDocument()
    expect(within(first).queryByRole('button', { name: /^Revoke/ })).not.toBeInTheDocument()
    expect(screen.getAllByRole('row').filter((r) => r.getAttribute('aria-current') === 'true')).toHaveLength(1)
  })
})

describe('JL-494 — revoking', () => {
  it('revokes one session by id, named so a screen reader can tell rows apart', async () => {
    render(<SessionsSection />)
    await screen.findByText('This device')
    fireEvent.click(screen.getByRole('button', { name: 'Revoke Chrome on Windows session from 10.0.0.1' }))
    await waitFor(() => expect(revokeSession).toHaveBeenCalledWith(1))
    expect(fetchSessions).toHaveBeenCalledTimes(2)
  })

  it('"Revoke all other sessions" counts the others and calls revoke-all', async () => {
    render(<SessionsSection />)
    const button = await screen.findByRole('button', { name: 'Revoke all other sessions (24)' })
    fetchSessions.mockResolvedValue([MANY[17]])
    fireEvent.click(button)
    await waitFor(() => expect(revokeAllSessions).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(dataRows()).toHaveLength(1))
    expect(screen.queryByRole('button', { name: /Revoke all other sessions/ })).not.toBeInTheDocument()
  })
})

describe('JL-494 — session history', () => {
  it('is collapsed and not fetched until opened, then lists ended sessions', async () => {
    fetchSessionHistory.mockResolvedValue([
      session(90, { endedReason: 'revoked' }),
      session(91, { endedReason: 'expired' }),
    ])
    const { container } = render(<SessionsSection />)
    await screen.findByText('This device')
    expect(fetchSessionHistory).not.toHaveBeenCalled()

    const details = container.querySelector('details.sessions-history')
    expect(details.open).toBe(false)
    details.open = true
    fireEvent(details, new Event('toggle'))

    await waitFor(() => expect(fetchSessionHistory).toHaveBeenCalledTimes(1))
    expect(await within(details).findByText('Signed out')).toBeInTheDocument()
    expect(within(details).getByText('Expired')).toBeInTheDocument()
  })
})

describe('JL-494 — notification preferences layout', () => {
  const css = readFileSync(
    resolve(dirname(fileURLToPath(import.meta.url)), '../pages/ProfilePage/ProfilePage.css'), 'utf8',
  ).replace(/\r\n/g, '\n').replace(/\/\*[\s\S]*?\*\//g, '')

  it('stacks each Profile panel instead of laying heading, text and controls out in a row', () => {
    const panel = css.match(/\n\.profile-form-panel\s*\{([^}]*)\}/)[1]
    expect(panel).toMatch(/flex-direction:\s*column/)
  })

  it('renders switch labels in sentence case, not as uppercase field captions', () => {
    const rule = css.match(/\.profile-form-panel \.MuiFormControlLabel-root\s*\{([^}]*)\}/)[1]
    expect(rule).toMatch(/text-transform:\s*none/)
  })
})

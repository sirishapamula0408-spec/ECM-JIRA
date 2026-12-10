// On an issue page the project tabs follow the issue's project.
//
// /browse/OICL-7 has no project in its URL, so the strip used to fall back to
// the unscoped /list, /backlog and /reports. A restricted Member or Viewer
// (JL-196) may not open those, so clicking List from an issue sent them to the
// Dashboard. The tabs now link into the issue's own project.
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { IssueContext } from '../context/IssueContext'

vi.mock('../api/projectApi', () => ({
  fetchProjectById: vi.fn(() => Promise.resolve({ id: 4, name: 'OICL' })),
}))
vi.mock('../context/SprintContext', () => ({
  useSprints: () => ({ sprints: [] }),
}))

import { ProjectTopPanel } from '../components/layout/ProjectTopPanel'

const ISSUES = [
  { id: 70, key: 'OICL-7', projectId: 4, title: 'Docs' },
  { id: 12, key: 'MOB-3', projectId: 2, title: 'Other' },
]

const renderAt = (path, issues = ISSUES) =>
  render(
    <IssueContext.Provider value={{ issues }}>
      <MemoryRouter initialEntries={[path]}>
        <ProjectTopPanel hasProjects />
      </MemoryRouter>
    </IssueContext.Provider>,
  )

const href = (name) => screen.getByRole('link', { name }).getAttribute('href')

describe('project tabs on an issue page', () => {
  it('links List, Backlog, Reports and Summary into the issue\'s project on /browse/KEY', () => {
    renderAt('/browse/OICL-7')
    expect(href(/^list$/i)).toBe('/projects/4/list')
    expect(href(/^backlog$/i)).toBe('/projects/4/backlog')
    expect(href(/^reports$/i)).toBe('/projects/4/reports')
    expect(href(/^summary$/i)).toBe('/projects/4')
  })

  it('picks the right project when several are loaded', () => {
    renderAt('/browse/MOB-3')
    expect(href(/^list$/i)).toBe('/projects/2/list')
  })

  it('keeps the unscoped links when the issue is not loaded', () => {
    renderAt('/browse/NOPE-1')
    expect(href(/^list$/i)).toBe('/list')
    expect(href(/^summary$/i)).toBe('/dashboard')
  })

  it('still renders without an IssueProvider', () => {
    render(
      <MemoryRouter initialEntries={['/browse/OICL-7']}>
        <ProjectTopPanel hasProjects />
      </MemoryRouter>,
    )
    expect(href(/^list$/i)).toBe('/list')
  })

  it('does not add the project breadcrumb to an issue page', () => {
    renderAt('/browse/OICL-7')
    expect(screen.queryByRole('navigation', { name: /breadcrumb/i })).not.toBeInTheDocument()
  })
})

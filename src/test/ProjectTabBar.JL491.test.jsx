/**
 * JL-491 — project tab bar (UI audit #2).
 *
 *  - The board had no tab: Summary, Backlog, Reports, List, Releases, Settings.
 *  - aria-current came from NavLink's prefix match, so Summary (/projects/6)
 *    also announced itself as the current page on /projects/6/board.
 *  - /workflow-editor rendered the strip with unscoped links that do not belong
 *    to the (workspace-wide) editor.
 * The /browse/KEY links were fixed separately (ProjectTopPanelIssuePage.test).
 */
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { IssueContext } from '../context/IssueContext'

vi.mock('../api/projectApi', () => ({
  fetchProjectById: vi.fn(() => Promise.resolve({ id: 6, name: 'Alpha' })),
}))
vi.mock('../context/SprintContext', () => ({ useSprints: () => ({ sprints: [] }) }))

import { ProjectTopPanel } from '../components/layout/ProjectTopPanel'

const ISSUES = [{ id: 1, key: 'ALP-7', projectId: 6 }]

function renderAt(path) {
  return render(
    <IssueContext.Provider value={{ issues: ISSUES }}>
      <MemoryRouter initialEntries={[path]}>
        <ProjectTopPanel hasProjects />
      </MemoryRouter>
    </IssueContext.Provider>,
  )
}

const strip = () => screen.getByRole('navigation', { name: 'Project Views' })
const tab = (name) => within(strip()).getByRole('link', { name })

describe('JL-491 — Board tab', () => {
  beforeEach(() => vi.clearAllMocks())

  it('offers a Board tab inside a project, linking to that project’s board', () => {
    renderAt('/projects/6/backlog')
    expect(tab(/^board$/i)).toHaveAttribute('href', '/projects/6/board')
  })

  it('places Board after Backlog, as Jira does', () => {
    renderAt('/projects/6')
    const labels = within(strip()).getAllByRole('link').map((a) => a.textContent.trim())
    expect(labels.slice(0, 3)).toEqual(['Summary', 'Backlog', 'Board'])
  })

  it('links Board into the issue’s project on /browse/KEY', () => {
    renderAt('/browse/ALP-7')
    expect(tab(/^board$/i)).toHaveAttribute('href', '/projects/6/board')
  })

  it('points Board at the unscoped /board outside a project', () => {
    renderAt('/backlog')
    expect(tab(/^board$/i)).toHaveAttribute('href', '/board')
  })
})

describe('JL-491 — exactly one tab is the current page', () => {
  it('marks Board, and not Summary, on the board', () => {
    renderAt('/projects/6/board')
    expect(tab(/^board$/i)).toHaveAttribute('aria-current', 'page')
    expect(tab(/^summary$/i)).not.toHaveAttribute('aria-current')
    expect(within(strip()).getAllByRole('link').filter((a) => a.getAttribute('aria-current'))).toHaveLength(1)
  })

  it('marks Summary on the project root only', () => {
    renderAt('/projects/6')
    expect(tab(/^summary$/i)).toHaveAttribute('aria-current', 'page')
    expect(tab(/^board$/i)).not.toHaveAttribute('aria-current')
  })

  it('keeps the visual active class in step with aria-current', () => {
    renderAt('/projects/6/list')
    for (const a of within(strip()).getAllByRole('link')) {
      expect(a.classList.contains('active')).toBe(a.getAttribute('aria-current') === 'page')
    }
  })

  it('marks no tab on an issue page (the issue is not one of the views)', () => {
    renderAt('/browse/ALP-7')
    expect(within(strip()).getAllByRole('link').filter((a) => a.getAttribute('aria-current'))).toHaveLength(0)
  })
})

describe('JL-491 — no project tabs on the workflow editor', () => {
  it('does not render the strip at /workflow-editor', () => {
    renderAt('/workflow-editor')
    expect(screen.queryByRole('navigation', { name: 'Project Views' })).not.toBeInTheDocument()
  })

  it('does not render it on a nested editor path either', () => {
    renderAt('/workflow-editor/12')
    expect(screen.queryByRole('navigation', { name: 'Project Views' })).not.toBeInTheDocument()
  })

  it('still renders inside a project (positive control)', () => {
    renderAt('/projects/6/settings')
    expect(strip()).toBeInTheDocument()
  })
})

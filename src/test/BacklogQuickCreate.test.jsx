// Inline "+ Create" on the Backlog page.
// - The Backlog section had no create row, so a project with no sprint offered
//   no inline way to create (reported as "the Lead cannot create issues").
// - The sprint row sent no projectId, which the server refuses with 400.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const handleCreate = vi.fn().mockResolvedValue({})
let SPRINTS = []

vi.mock('../hooks/usePermissions', () => ({
  // A project Lead: create/edit/delete and sprint management, not a workspace Admin.
  usePermissions: () => ({ loaded: true, isAdmin: false, canCreateIssue: true, canEditIssue: true, canDeleteIssue: true, canManageSprints: true, canExportIssues: true }),
}))
vi.mock('../context/SprintContext', () => ({
  useSprints: () => ({ sprints: SPRINTS, handleCreateSprint: vi.fn(), handleStartSprint: vi.fn(), handleUpdateSprint: vi.fn(), handleDeleteSprint: vi.fn() }),
}))
vi.mock('../context/IssueContext', () => ({
  useIssues: () => ({ issues: [], handleMove: vi.fn(), handleCreate, reloadIssues: vi.fn() }),
}))
vi.mock('../context/MemberContext', () => ({
  // No profile row, as for a freshly provisioned account.
  useMembers: () => ({ profile: null, currentMember: { email: 'lead@example.com' }, members: [] }),
}))
vi.mock('../api/projectApi', () => ({ fetchProjectMembers: vi.fn(async () => []) }))
vi.mock('../api/issueConfigApi', () => ({ fetchProjectStatuses: vi.fn(async () => []), fetchProjectPriorities: vi.fn(async () => []) }))
vi.mock('../api/labelApi', () => ({ fetchProjectLabels: vi.fn(async () => []) }))
vi.mock('../api/dependencyApi', () => ({ fetchProjectDependencies: vi.fn(async () => ({ byId: {}, edges: [], cycles: [], blockedCount: 0 })) }))
vi.mock('../api/issueApi', () => ({ bulkChangeIssues: vi.fn() }))
vi.mock('../api/watcherApi', () => ({ watchIssue: vi.fn(), unwatchIssue: vi.fn() }))

import { BacklogPage } from '../pages/BacklogPage/BacklogPage'

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/projects/:projectId/backlog" element={<BacklogPage />} />
        <Route path="/backlog" element={<BacklogPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => { handleCreate.mockClear(); SPRINTS = [] })

describe('Backlog inline create', () => {
  it('a project with no sprint still offers + Create in the Backlog section, filed under that project', async () => {
    renderAt('/projects/9/backlog')
    fireEvent.click(screen.getByRole('button', { name: 'Create issue in backlog' }))
    fireEvent.change(screen.getByLabelText('New backlog issue summary'), { target: { value: 'New item' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create' }))
    await waitFor(() => expect(handleCreate).toHaveBeenCalledTimes(1))
    expect(handleCreate.mock.calls[0][0]).toMatchObject({
      projectId: 9, title: 'New item', status: 'Backlog', sprintId: null, assignee: 'lead@example.com',
    })
  })

  it("the sprint row sends the sprint's project", async () => {
    SPRINTS = [{ id: 10, projectId: 9, name: 'TP Sprint 1', dateRange: '', isStarted: false }]
    renderAt('/projects/9/backlog')
    fireEvent.click(screen.getByRole('button', { name: 'Expand TP Sprint 1' }))
    const createButtons = screen.getAllByRole('button', { name: /^\+\s*Create$/ })
    fireEvent.click(createButtons[0])
    fireEvent.change(screen.getByPlaceholderText('What needs to be done?'), { target: { value: 'Sprint item' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create' }))
    await waitFor(() => expect(handleCreate).toHaveBeenCalledTimes(1))
    expect(handleCreate.mock.calls[0][0]).toMatchObject({ projectId: 9, status: 'To Do', sprintId: 10 })
  })

  it('the all-projects backlog has no Backlog create row (no single project to file into)', () => {
    renderAt('/backlog')
    expect(screen.queryByRole('button', { name: 'Create issue in backlog' })).not.toBeInTheDocument()
  })
})

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

// "That sprint belongs to another project": the modal defaulted the sprint to
// sprints[0] — the first sprint of ANY project — and kept a sprint picked for
// the previous project after the Project changed. The issue must be filed under
// the project chosen in the dialog, with a sprint from that project (or none,
// for Backlog).

const handleCreate = vi.fn().mockResolvedValue({})
vi.mock('../context/IssueContext', () => ({ useIssues: () => ({ handleCreate }) }))
vi.mock('../context/MemberContext', () => ({ useMembers: () => ({ profile: { full_name: 'T' }, members: [] }) }))
vi.mock('../context/SprintContext', () => ({
  useSprints: () => ({
    // The other project's sprint comes first, as it did in the bug.
    sprints: [
      { id: 5, name: 'TP Sprint 1', projectId: 9 },
      { id: 7, name: 'ECM Sprint 1', projectId: 1 },
    ],
  }),
}))
vi.mock('../context/AppDataContext', () => ({ useAppData: () => ({ setAppError: vi.fn() }) }))
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ authUser: { email: 't@t.com' } }) }))
vi.mock('../api/projectApi', () => ({
  fetchProjects: vi.fn().mockResolvedValue([
    { id: 1, name: 'ECM Platform', key: 'ECM' },
    { id: 9, name: 'Test Project', key: 'TP' },
  ]),
  // Each project's team; the Assignee list must show only the chosen one's.
  fetchProjectMembers: vi.fn(async (projectId) => (Number(projectId) === 1
    ? [{ id: 11, name: 'Ecm Dev', email: 'ecm.dev@example.com', status: 'Active' }]
    : [
        { id: 21, name: 'Tp Lead', email: 'tp.lead@example.com', status: 'Active' },
        { id: 22, name: 'Tp Gone', email: 'tp.gone@example.com', status: 'Deactivated' },
        // Read-only project roles cannot work on issues: not assignable.
        { id: 23, name: 'Tp Viewer', email: 'tp.viewer@example.com', status: 'Active', project_role: 'Viewer', global_role: 'Member' },
        { id: 24, name: 'Tp Monitor', email: 'tp.monitor@example.com', status: 'Active', project_role: 'Release Monitor', global_role: 'Member' },
      ])),
}))
vi.mock('../api/issueTypeSchemeApi', () => ({
  fetchProjectIssueTypes: vi.fn().mockResolvedValue({ allowedTypes: ['Epic', 'Story', 'Bug', 'Task', 'Sub-task'], defaultType: 'Story' }),
}))
vi.mock('../components/issues/RichTextEditor', () => ({
  RichTextEditor: ({ value, onChange }) => (
    <textarea aria-label="description" value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}))

import { CreateIssueModal } from '../components/issues/CreateIssueModal'

const selectWithOption = (name) => screen.getByRole('option', { name }).closest('select')

async function openModal() {
  const view = render(
    <MemoryRouter initialEntries={['/dashboard']}>
      <CreateIssueModal onClose={() => {}} />
    </MemoryRouter>,
  )
  await waitFor(() => expect(selectWithOption(/Test Project/).value).toBe('1'))
  fireEvent.change(screen.getByPlaceholderText('What needs to be done?'), { target: { value: 'Title' } })
  fireEvent.change(screen.getByLabelText('description'), { target: { value: 'Desc' } })
  return view
}

async function submitAndGetPayload(container) {
  fireEvent.submit(container.querySelector('form'))
  await waitFor(() => expect(handleCreate).toHaveBeenCalledTimes(1))
  return handleCreate.mock.calls[0][0]
}

beforeEach(() => handleCreate.mockClear())

describe('Create Issue modal — project and sprint', () => {
  it.each(['Epic', 'Story', 'Bug', 'Task', 'Sub-task'])(
    'a Backlog %s is created under the project chosen in the dialog, with no sprint',
    async (type) => {
      const { container } = await openModal()
      fireEvent.change(selectWithOption(/Test Project/), { target: { value: '9' } })
      fireEvent.click(container.querySelector(`[data-type="${type}"]`))
      const payload = await submitAndGetPayload(container)
      expect(payload).toMatchObject({ projectId: 9, issueType: type, status: 'Backlog', sprintId: null })
    },
  )

  it('leaving Backlog defaults to a sprint of the chosen project, not the first sprint overall', async () => {
    const { container } = await openModal()
    fireEvent.change(selectWithOption('Backlog'), { target: { value: 'To Do' } })
    const payload = await submitAndGetPayload(container)
    expect(payload).toMatchObject({ projectId: 1, status: 'To Do', sprintId: 7 })
  })

  it("the Assignee list is the chosen project's team only, and follows a project change", async () => {
    const { container } = await openModal()
    const assigneeSelect = () => container.querySelectorAll('.create-issue-row select')[0]
    const names = () => [...assigneeSelect().options].map((o) => o.textContent)
    await waitFor(() => expect(names()).toEqual(['Ecm Dev']))
    expect(assigneeSelect().value).toBe('Ecm Dev')

    fireEvent.change(selectWithOption(/Test Project/), { target: { value: '9' } })
    // Deactivated members, project Viewers and Release Monitors are left out;
    // the other project's people are gone.
    await waitFor(() => expect(names()).toEqual(['Tp Lead']))
    expect(assigneeSelect().value).toBe('Tp Lead')

    const payload = await submitAndGetPayload(container)
    expect(payload).toMatchObject({ projectId: 9, assignee: 'Tp Lead' })
  })

  it('changing the project replaces a sprint picked for the previous project', async () => {
    const { container } = await openModal()
    fireEvent.change(selectWithOption(/Test Project/), { target: { value: '9' } })
    fireEvent.change(selectWithOption('Backlog'), { target: { value: 'To Do' } })
    fireEvent.change(selectWithOption(/Test Project/), { target: { value: '1' } })
    const payload = await submitAndGetPayload(container)
    expect(payload).toMatchObject({ projectId: 1, status: 'To Do', sprintId: 7 })
  })
})

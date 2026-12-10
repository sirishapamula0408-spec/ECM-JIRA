import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

// User complaint: "while copying the summary the Create issue page got
// closed". Drag-selecting text in the Summary field and releasing the mouse
// outside the dialog sends the click to the backdrop, which closed the dialog
// and threw the form away. Only a press AND release on the backdrop may close.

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

const onClose = vi.fn()

async function openModal() {
  const view = render(
    <MemoryRouter initialEntries={['/dashboard']}>
      <CreateIssueModal onClose={onClose} />
    </MemoryRouter>,
  )
  await screen.findByRole('option', { name: /Test Project/ })
  const summary = screen.getByPlaceholderText('What needs to be done?')
  fireEvent.change(summary, { target: { value: 'Summary the user is copying' } })
  return { ...view, summary, backdrop: view.container.querySelector('.overlay') }
}

beforeEach(() => onClose.mockClear())

describe('Create issue dialog — closing from the backdrop', () => {
  it('stays open when a text selection started in Summary ends on the backdrop', async () => {
    const { summary, backdrop } = await openModal()
    // Press in the field, drag out, release over the backdrop: the browser
    // dispatches the click to the backdrop (the common ancestor).
    fireEvent.mouseDown(summary)
    fireEvent.mouseUp(backdrop)
    fireEvent.click(backdrop)
    expect(onClose).not.toHaveBeenCalled()
    expect(summary).toBeInTheDocument()
    expect(summary.value).toBe('Summary the user is copying')
  })

  it('stays open for a press that starts anywhere inside the dialog', async () => {
    const { container, backdrop } = await openModal()
    fireEvent.mouseDown(container.querySelector('form'))
    fireEvent.click(backdrop)
    expect(onClose).not.toHaveBeenCalled()
  })

  it('stays open for a plain click inside the dialog', async () => {
    const { summary } = await openModal()
    fireEvent.mouseDown(summary)
    fireEvent.click(summary)
    expect(onClose).not.toHaveBeenCalled()
  })

  it('still closes on a real backdrop click', async () => {
    const { backdrop } = await openModal()
    fireEvent.mouseDown(backdrop)
    fireEvent.click(backdrop)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('a stray drag does not arm the next click', async () => {
    const { summary, backdrop } = await openModal()
    fireEvent.mouseDown(summary)
    fireEvent.click(backdrop)
    // A click with no press of its own (e.g. synthetic) does not close either.
    fireEvent.click(backdrop)
    expect(onClose).not.toHaveBeenCalled()
  })
})

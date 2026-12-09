import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'


/* ================================================================
   The issue page's Assignee picker lists the issue's PROJECT team,
   not every workspace member. Deactivated project members are left
   out, and a current assignee who is not on the team stays shown.
   ================================================================ */

const { mockHandleUpdate, mockState, mockFetchProjectMembers } = vi.hoisted(() => ({
  mockHandleUpdate: vi.fn().mockResolvedValue(undefined),
  mockState: { issue: null },
  mockFetchProjectMembers: vi.fn(),
}))

// ---- API mocks (everything IssueDetailPage fetches on mount) ----
vi.mock('../api/issueApi', () => ({
  fetchIssueById: vi.fn().mockResolvedValue(null),
  fetchComments: vi.fn().mockResolvedValue([]),
  createComment: vi.fn().mockResolvedValue({}),
  fetchSubtasks: vi.fn().mockResolvedValue({ subtasks: [], progress: { total: 0, done: 0, percent: 0 } }),
  createSubtask: vi.fn().mockResolvedValue({}),
  getIssueHistory: vi.fn().mockResolvedValue([]),
  fetchEpicChildren: vi.fn().mockResolvedValue({ children: [], rollup: { total: 0, done: 0, percent: 0 } }),
  fetchIssues: vi.fn().mockResolvedValue([]),
}))
vi.mock('../api/projectApi', () => ({
  fetchProjectById: vi.fn().mockResolvedValue({ name: 'Test Project' }),
  fetchProjectMembers: mockFetchProjectMembers,
}))
vi.mock('../api/watcherApi', () => ({
  fetchWatchers: vi.fn().mockResolvedValue({ isWatching: false, count: 0, watchers: [] }),
  watchIssue: vi.fn().mockResolvedValue({}),
  unwatchIssue: vi.fn().mockResolvedValue({}),
}))
vi.mock('../api/approvalApi', () => ({
  fetchIssueApprovals: vi.fn().mockResolvedValue([]),
  submitApproval: vi.fn().mockResolvedValue({}),
  // JL-360: the page now checks whether the next transition needs approval.
  checkApproval: vi.fn().mockResolvedValue({ required: false }),
}))
vi.mock('../api/labelApi', () => ({
  fetchProjectLabels: vi.fn().mockResolvedValue([]),
  createLabel: vi.fn().mockResolvedValue({}),
  fetchIssueLabels: vi.fn().mockResolvedValue([]),
  setIssueLabels: vi.fn().mockResolvedValue([]),
}))
vi.mock('../api/attachmentApi', () => ({
  fetchAttachments: vi.fn().mockResolvedValue([]),
  uploadAttachment: vi.fn().mockResolvedValue({}),
  deleteAttachment: vi.fn().mockResolvedValue({}),
  downloadAttachment: vi.fn().mockResolvedValue(undefined),
}))
vi.mock('../api/issueLinkApi', () => ({
  fetchIssueLinks: vi.fn().mockResolvedValue([]),
  createIssueLink: vi.fn().mockResolvedValue({}),
  deleteIssueLink: vi.fn().mockResolvedValue({}),
  LINK_TYPES: ['blocks', 'is blocked by', 'duplicates', 'is duplicated by', 'relates to'],
}))
vi.mock('../api/gitIntegrationApi', () => ({
  fetchGitLinks: vi.fn().mockResolvedValue([]),
  createGitLink: vi.fn().mockResolvedValue({}),
  deleteGitLink: vi.fn().mockResolvedValue({}),
  fetchDeployments: vi.fn().mockResolvedValue([]),
  GIT_LINK_TYPES: ['branch', 'commit', 'pull_request'],
  GIT_LINK_TYPE_LABELS: { branch: 'Branch', commit: 'Commit', pull_request: 'Pull request' },
  PR_STATE_LABELS: { open: 'Open', merged: 'Merged', closed: 'Closed' },
}))
vi.mock('../api/worklogApi', () => ({
  fetchWorklogs: vi.fn().mockResolvedValue({
    worklogs: [],
    summary: { estimateText: null, spentText: null, remainingText: null, percent: null },
  }),
  logWork: vi.fn().mockResolvedValue({}),
  setEstimate: vi.fn().mockResolvedValue({}),
}))
vi.mock('../api/customFieldApi', () => ({
  fetchIssueCustomFields: vi.fn().mockResolvedValue([]),
  setIssueCustomField: vi.fn().mockResolvedValue({}),
  createCustomField: vi.fn().mockResolvedValue({}),
  deleteCustomField: vi.fn().mockResolvedValue({}),
}))
vi.mock('../api/cicdApi', () => ({
  fetchCiBuilds: vi.fn().mockResolvedValue([]),
}))

// ---- Context mocks (current user = "Test User") ----
vi.mock('../context/IssueContext', () => ({
  useIssues: () => ({
    issues: mockState.issue ? [mockState.issue] : [],
    handleMove: vi.fn(),
    handleUpdate: mockHandleUpdate,
  }),
  IssueProvider: ({ children }) => children,
}))
vi.mock('../context/MemberContext', () => ({
  // The WORKSPACE list: has people who are not on the issue's project.
  useMembers: () => ({
    members: [
      { id: 1, name: 'Test User', email: 'test@test.com' },
      { id: 2, name: 'Alice', email: 'alice@test.com' },
      { id: 3, name: 'Outsider Olga', email: 'olga@test.com' },
      { id: 4, name: 'Gone Gary', email: 'gary@test.com' },
    ],
    profile: { full_name: 'Test User' },
    currentMember: { workspaceRole: 'Admin', isOwner: false, projectRoles: [] },
  }),
  MemberProvider: ({ children }) => children,
}))
vi.mock('../context/SprintContext', () => ({
  useSprints: () => ({ sprints: [] }),
  SprintProvider: ({ children }) => children,
}))
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ authUser: { email: 'test@test.com' }, isAuthenticated: true }),
  AuthProvider: ({ children }) => children,
}))
vi.mock('../hooks/usePermissions', () => ({
  usePermissions: () => ({
    loaded: true, isAdmin: true, isOwner: false,
    canCreateIssue: true, canEditIssue: true, canDeleteIssue: true,
    canManageSprints: true, canManageProjectSettings: true,
    canManageMembers: true, canInviteMembers: true,
    canDeleteProject: true, canCreateProject: true,
    canEditWorkflows: true, canAddComment: true,
    workspaceRole: 'Admin',
  }),
}))

import { IssueDetailPage } from '../pages/IssueDetailPage/IssueDetailPage'

const baseIssue = {
  id: 1,
  key: 'TP-1',
  title: 'Fix the flux capacitor',
  description: 'It broke',
  status: 'To Do',
  priority: 'Medium',
  issueType: 'Task',
  assignee: 'Alice',
  projectId: 1,
}

function renderPage(issue) {
  mockState.issue = issue
  return render(
    <MemoryRouter initialEntries={[`/issues/${issue.id}`]}>
      <Routes>
        <Route path="/issues/:issueId" element={<IssueDetailPage />} />
      </Routes>
    </MemoryRouter>
  )
}

function assigneeRow(container) {
  return [...container.querySelectorAll('.id-detail-row')]
    .find((r) => r.querySelector('dt')?.textContent === 'Assignee')
}

async function openAssignee(issue) {
  const utils = renderPage(issue)
  await screen.findByText('Fix the flux capacitor')
  await waitFor(() => expect(mockFetchProjectMembers).toHaveBeenCalledWith(1))
  fireEvent.click(assigneeRow(utils.container).querySelector('.id-inline-display'))
  const select = assigneeRow(utils.container).querySelector('select')
  // Wait for the project team to arrive.
  await waitFor(() => expect([...select.options].map((o) => o.value)).toContain('Test User'))
  return [...select.options].map((o) => o.value)
}

describe('IssueDetailPage — Assignee picker is scoped to the project team', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockHandleUpdate.mockResolvedValue(undefined)
    mockFetchProjectMembers.mockResolvedValue([
      { id: 1, name: 'Test User', email: 'test@test.com', status: 'Active', project_role: 'Lead', global_role: 'Member' },
      { id: 2, name: 'Alice', email: 'alice@test.com', status: 'Active', project_role: 'Member', global_role: 'Member' },
      { id: 4, name: 'Gone Gary', email: 'gary@test.com', status: 'Deactivated', project_role: 'Member', global_role: 'Member' },
      { id: 5, name: 'Viewer Vic', email: 'vic@test.com', status: 'Active', project_role: 'Viewer', global_role: 'Member' },
      { id: 6, name: 'Monitor Mo', email: 'mo@test.com', status: 'Active', project_role: 'Release Monitor', global_role: 'Member' },
      // A workspace Admin can edit anywhere, whatever their project role.
      { id: 7, name: 'Admin Ada', email: 'ada@test.com', status: 'Active', project_role: 'Viewer', global_role: 'Admin' },
    ])
  })

  it("offers only the project's active members who can work on issues", async () => {
    const options = await openAssignee({ ...baseIssue, assignee: 'Alice' })
    expect(options).toEqual(['', 'Test User', 'Alice', 'Admin Ada'])
    expect(options).not.toContain('Outsider Olga')
    expect(options).not.toContain('Gone Gary')
  })

  it('leaves out project Viewers and Release Monitors', async () => {
    const options = await openAssignee({ ...baseIssue, assignee: 'Alice' })
    expect(options).not.toContain('Viewer Vic')
    expect(options).not.toContain('Monitor Mo')
  })

  it('keeps a current assignee who is not on the team selectable', async () => {
    const options = await openAssignee({ ...baseIssue, assignee: 'Outsider Olga' })
    expect(options).toEqual(['', 'Outsider Olga', 'Test User', 'Alice', 'Admin Ada'])
  })

  it('keeps a current read-only assignee selectable as-is', async () => {
    const options = await openAssignee({ ...baseIssue, assignee: 'Viewer Vic' })
    expect(options).toEqual(['', 'Viewer Vic', 'Test User', 'Alice', 'Admin Ada'])
  })
})

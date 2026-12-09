import { describe, it, expect } from 'vitest'
import { isAssignable } from '../hooks/useProjectMembers'

// Who an Assignee picker offers, from a GET /api/projects/:id/members row.
// Mirrors resolveProjectAccess in server/middleware/authorize.js: the project
// role decides inside the project; workspace Admin/Owner always can edit.
describe('isAssignable', () => {
  const row = (project_role, global_role = 'Member') => ({ name: 'X', project_role, global_role })

  it.each(['Lead', 'Admin', 'Member'])('offers a project %s', (role) => {
    expect(isAssignable(row(role))).toBe(true)
  })

  it.each(['Viewer', 'Release Monitor'])('leaves out a project %s', (role) => {
    expect(isAssignable(row(role))).toBe(false)
  })

  it('leaves out a workspace Viewer who is a project Viewer', () => {
    expect(isAssignable(row('Viewer', 'Viewer'))).toBe(false)
  })

  it('offers a workspace Viewer who holds a writable project role', () => {
    expect(isAssignable(row('Member', 'Viewer'))).toBe(true)
  })

  it.each(['Admin', 'Owner'])('offers a workspace %s even with a read-only project role', (ws) => {
    expect(isAssignable(row('Viewer', ws))).toBe(true)
    expect(isAssignable(row('Release Monitor', ws))).toBe(true)
  })
})

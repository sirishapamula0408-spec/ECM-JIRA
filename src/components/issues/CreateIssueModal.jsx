import { useState, useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { useIssues } from '../../context/IssueContext'
import { useMembers } from '../../context/MemberContext'
import { useSprints } from '../../context/SprintContext'
import { useAppData } from '../../context/AppDataContext'
import { useAuth } from '../../context/AuthContext'
import { fetchProjects } from '../../api/projectApi'
import { useProjectMembers } from '../../hooks/useProjectMembers'
import { fetchProjectIssueTypes } from '../../api/issueTypeSchemeApi'
import { ISSUE_STATUSES, ISSUE_TYPES, PRIORITIES } from '../../constants'
import { RichTextEditor } from './RichTextEditor'
import './CreateIssueModal.css'
import { avatarStyle } from '../../utils/avatarColour'
import { sprintsForProject } from '../../utils/sprints'
import { canCreateInProject } from '../../hooks/usePermissions'
import { useBackdropClose } from '../../hooks/useBackdropClose'
import { useModalDialog } from '../../hooks/useModalDialog'

const TYPE_META = {
  Epic:       { icon: '\u{1F3F0}', label: 'Epic' },
  Story:      { icon: '\u{1F4D7}', label: 'Story' },
  Bug:        { icon: '\u{1F41B}', label: 'Bug' },
  Task:       { icon: '\u2705',     label: 'Task' },
  'Sub-task': { icon: '\u{1F517}', label: 'Sub-task' },
}

const PRIORITY_COLORS = {
  High:   'high',
  Medium: 'medium',
  Low:    'low',
}

export function CreateIssueModal({ onClose }) {
  const { handleCreate } = useIssues()
  const { profile, currentMember } = useMembers()
  const { sprints } = useSprints()
  const { setAppError } = useAppData()
  const { authUser } = useAuth()

  const reporterName = authUser?.email || profile?.full_name || 'Current User'

  // JL-320: the project the user is currently viewing (from a /projects/:id route),
  // so the Project dropdown defaults to it instead of always the first project.
  const location = useLocation()
  const activeProjectId = (location.pathname.match(/\/projects\/([^/]+)/) || [])[1] || null

  const [projects, setProjects] = useState([])
  // JL-116: issue-type scheme — the effective allowed types for the selected project.
  const [allowedTypes, setAllowedTypes] = useState(ISSUE_TYPES)
  const [form, setForm] = useState({
    projectId: '',
    title: '',
    description: '',
    issueType: 'Story',
    priority: 'Medium',
    status: 'Backlog',
    assignee: profile?.full_name || '',
    sprintId: null,
    // JL-77: expanded optional fields
    dueDate: '',
    startDate: '',
    components: '',
    environment: '',
    storyPoints: '',
  })
  const [createAnother, setCreateAnother] = useState(false)
  const [saving, setSaving] = useState(false)
  const [submitError, setSubmitError] = useState('')
  const [successMessage, setSuccessMessage] = useState('')

  // Fetch projects on mount and default to the active project (the one being
  // viewed) when opened from a project page, else the first project (JL-320).
  useEffect(() => {
    fetchProjects().then((all) => {
      // JL-488: offer only projects the user may create in. Without this a
      // Release Monitor who is a Member elsewhere could pick the monitored
      // project and be refused only on save. Before the member loads, the
      // server's check stands alone.
      const data = currentMember ? (all || []).filter((p) => canCreateInProject(currentMember, p.id)) : (all || [])
      setProjects(data)
      if (data.length > 0) {
        const match = activeProjectId
          ? data.find((p) => String(p.id) === String(activeProjectId))
          : null
        setForm((c) => ({ ...c, projectId: (match ? match.id : data[0].id) }))
      }
    }).catch(() => {})
  }, [activeProjectId, currentMember])

  // JL-116: when the selected project changes, load its effective issue-type
  // scheme and constrain the type picker (defaulting to the scheme's default).
  useEffect(() => {
    if (!form.projectId) {
      setAllowedTypes(ISSUE_TYPES)
      return
    }
    let cancelled = false
    fetchProjectIssueTypes(form.projectId)
      .then((data) => {
        if (cancelled) return
        const types = Array.isArray(data?.allowedTypes) && data.allowedTypes.length
          ? data.allowedTypes
          : ISSUE_TYPES
        setAllowedTypes(types)
        // Keep the current type if still allowed, otherwise fall back to the
        // scheme's default (or the first allowed type).
        setForm((c) => (
          types.includes(c.issueType)
            ? c
            : { ...c, issueType: data?.defaultType && types.includes(data.defaultType) ? data.defaultType : types[0] }
        ))
      })
      .catch(() => {
        if (!cancelled) setAllowedTypes(ISSUE_TYPES)
      })
    return () => { cancelled = true }
  }, [form.projectId])

  // The Assignee list is the chosen project's team (minus read-only roles),
  // not every workspace member.
  const { assignable: team } = useProjectMembers(form.projectId)

  // Once the team is known, keep the assignee only if they are on it; otherwise
  // default to the signed-in user when they are on the team, else the first
  // member. A project with no members leaves the current value alone.
  useEffect(() => {
    if (team.length === 0) return
    const list = team
    const myEmail = String(currentMember?.email || authUser?.email || '').toLowerCase()
    setForm((c) => {
      if (list.some((m) => m.name === c.assignee)) return c
      const me = list.find((m) => String(m.email || '').toLowerCase() === myEmail)
      return { ...c, assignee: (me || list[0]).name }
    })
  // eslint-disable-next-line react-hooks/exhaustive-deps -- reacts to the team loading only
  }, [team])

  // When profile loads after mount, default assignee.
  // JL-407: `form.assignee` is read but deliberately not a dependency. It is a
  // guard against overwriting a choice, not a trigger — listing it would refire
  // this effect the moment the user cleared the Assignee field and immediately
  // put their own name back, making the field impossible to empty. The trigger is
  // the profile arriving, and that is the only dependency.
  useEffect(() => {
    if (profile?.full_name && !form.assignee) {
      setForm((c) => ({ ...c, assignee: profile.full_name }))
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- see above
  }, [profile])

  // Sprint-status logic: disable sprint when Backlog.
  // JL-407: same reasoning as the effect above — this reacts to the *status
  // transition*, so `form.status` is the whole dependency list on purpose.
  // `form.sprintId` is a guard: adding it would re-select the first sprint every
  // time the user chose "no sprint" outside Backlog. `sprints` is read only to
  // pick that default, and refiring when the sprint list happens to load would
  // silently overwrite a sprint the user had already picked.
  useEffect(() => {
    if (form.status === 'Backlog') {
      setForm((c) => ({ ...c, sprintId: null }))
    } else if (form.sprintId === null) {
      // Auto-select the chosen project's first sprint when moving out of
      // Backlog. It must come from the project's own list — `sprints[0]` is
      // the first sprint of ANY project, which the dropdown cannot show and the
      // server refuses with "That sprint belongs to another project".
      const first = sprintsForProject(sprints, form.projectId)[0]
      if (first) setForm((c) => ({ ...c, sprintId: first.id }))
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- see above
  }, [form.status])

  // When the project changes, a sprint picked for the previous project no
  // longer fits: replace it with the new project's first sprint (or none),
  // instead of silently submitting the old project's sprint.
  useEffect(() => {
    setForm((c) => {
      if (c.sprintId === null) return c
      const list = sprintsForProject(sprints, c.projectId)
      if (list.some((s) => s.id === c.sprintId)) return c
      return { ...c, sprintId: c.status === 'Backlog' ? null : (list[0]?.id ?? null) }
    })
  // eslint-disable-next-line react-hooks/exhaustive-deps -- reacts to the project choice only
  }, [form.projectId])

  function update(field, value) {
    setForm((c) => ({ ...c, [field]: value }))
  }

  async function submit(event) {
    event.preventDefault()
    setSubmitError('')
    setSuccessMessage('')
    setSaving(true)

    try {
      const payload = {
        projectId: form.projectId || undefined,
        title: form.title,
        description: form.description,
        issueType: form.issueType,
        priority: form.priority,
        status: form.status,
        assignee: form.assignee,
        sprintId: form.status === 'Backlog' ? null : form.sprintId,
        // JL-77: expanded optional fields (omit empties)
        reporter: reporterName,
        dueDate: form.dueDate || undefined,
        startDate: form.startDate || undefined,
        components: form.components.trim() || undefined,
        environment: form.environment.trim() || undefined,
        storyPoints: form.storyPoints === '' ? null : Number(form.storyPoints),
      }
      await handleCreate(payload)

      if (createAnother) {
        // Reset title + description, keep type/priority/assignee/sprint/status
        setForm((c) => ({ ...c, title: '', description: '' }))
        setSuccessMessage('Issue created successfully!')
        setTimeout(() => setSuccessMessage(''), 3000)
      } else {
        onClose()
      }
    } catch (createError) {
      setSubmitError(createError.message || 'Failed to create issue')
      setAppError(createError.message)
    } finally {
      setSaving(false)
    }
  }

  const backdrop = useBackdropClose(onClose)
  const { dialogRef, handleDialogKeyDown } = useModalDialog(onClose)
  return (
    <div className="overlay" role="presentation" {...backdrop}>
      <form
        className="create-issue-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-issue-title"
        ref={dialogRef}
        onKeyDown={handleDialogKeyDown}
        onClick={(e) => e.stopPropagation()}
        onSubmit={submit}
      >
        {/* Header */}
        <div className="create-issue-header">
          <h2 id="create-issue-title">Create issue</h2>
          <button
            type="button"
            className="create-issue-close"
            onClick={onClose}
            aria-label="Close"
          >
            &#x2715;
          </button>
        </div>

        {/* Success toast */}
        {successMessage && (
          <div className="create-issue-success">{'\u2714'} {successMessage}</div>
        )}

        {/* Body */}
        <div className="create-issue-body">
          {/* Error */}
          {submitError && <p className="create-issue-error">{submitError}</p>}

          {/* Project */}
          <div className="create-issue-field">
            <label htmlFor="create-issue-project">Project <span className="create-issue-required">*</span></label>
            <select
              id="create-issue-project"
              value={form.projectId}
              onChange={(e) => update('projectId', Number(e.target.value))}
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>{p.name} ({p.key})</option>
              ))}
            </select>
          </div>

          {/* Issue Type toggle */}
          <div className="create-issue-field">
            <span className="create-issue-label-text" id="create-issue-type-label">Issue Type</span>
            <div className="create-issue-type-selector" role="group" aria-labelledby="create-issue-type-label">
              {allowedTypes.map((type) => {
                const meta = TYPE_META[type] || { icon: '\u{1F4CC}', label: type }
                const isActive = form.issueType === type
                return (
                  <button
                    key={type}
                    type="button"
                    data-type={type}
                    aria-pressed={isActive}
                    className={`create-issue-type-btn${isActive ? ' create-issue-type-btn--active' : ''}`}
                    onClick={() => update('issueType', type)}
                  >
                    <span className="create-issue-type-icon" aria-hidden="true">{meta.icon}</span>
                    {meta.label}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Status */}
          <div className="create-issue-field">
            <label htmlFor="create-issue-status">Status</label>
            <select
              id="create-issue-status"
              value={form.status}
              onChange={(e) => update('status', e.target.value)}
            >
              {ISSUE_STATUSES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>

          <hr className="create-issue-separator" />

          {/* Summary */}
          <div className="create-issue-field">
            <label htmlFor="create-issue-summary">
              Summary <span className="create-issue-required">*</span>
            </label>
            <input
              id="create-issue-summary"
              required
              placeholder="What needs to be done?"
              value={form.title}
              onChange={(e) => update('title', e.target.value)}
            />
          </div>

          {/* Description */}
          <div className="create-issue-field">
            <label>
              Description <span className="create-issue-required">*</span>
            </label>
            <RichTextEditor
              required
              rows={6}
              placeholder="Add a description..."
              value={form.description}
              onChange={(val) => update('description', val)}
            />
          </div>

          <hr className="create-issue-separator" />

          {/* Assignee + Reporter */}
          <div className="create-issue-row">
            <div className="create-issue-field">
              <label htmlFor="create-issue-assignee">Assignee</label>
              <select
                id="create-issue-assignee"
                value={form.assignee}
                onChange={(e) => update('assignee', e.target.value)}
              >
                {/* Only the chosen project's team. Until it loads (or for a
                    project with no members) the current value stays shown. */}
                {!team.some((m) => m.name === form.assignee) && form.assignee && (
                  <option value={form.assignee}>{form.assignee}</option>
                )}
                {team.map((m) => (
                  <option key={m.id} value={m.name}>{m.name}</option>
                ))}
              </select>
            </div>

            <div className="create-issue-field">
              <label>Reporter</label>
              <div className="create-issue-reporter">
                <span className="create-issue-reporter-avatar" style={avatarStyle(reporterName)}>
                  {reporterName.charAt(0).toUpperCase()}
                </span>
                <span>{reporterName}</span>
              </div>
            </div>
          </div>

          {/* Priority + Sprint */}
          <div className="create-issue-row">
            <div className="create-issue-field">
              <label htmlFor="create-issue-priority">Priority</label>
              <select
                id="create-issue-priority"
                value={form.priority}
                onChange={(e) => update('priority', e.target.value)}
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </div>

            <div className="create-issue-field">
              <label htmlFor="create-issue-sprint">Sprint</label>
              <select
                id="create-issue-sprint"
                value={form.sprintId ?? ''}
                disabled={form.status === 'Backlog'}
                onChange={(e) => {
                  const val = e.target.value
                  update('sprintId', val === '' ? null : Number(val))
                }}
              >
                <option value="">{form.status === 'Backlog' ? 'N/A (Backlog)' : 'None'}</option>
                {/* JL-165: only the chosen project's sprints. */}
                {sprintsForProject(sprints, form.projectId).map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
          </div>

          {/* JL-77: Start + Due date */}
          <div className="create-issue-row">
            <div className="create-issue-field">
              <label htmlFor="create-issue-start-date">Start date</label>
              <input
                id="create-issue-start-date"
                type="date"
                value={form.startDate}
                onChange={(e) => update('startDate', e.target.value)}
              />
            </div>
            <div className="create-issue-field">
              <label htmlFor="create-issue-due-date">Due date</label>
              <input
                id="create-issue-due-date"
                type="date"
                value={form.dueDate}
                onChange={(e) => update('dueDate', e.target.value)}
              />
            </div>
          </div>

          {/* JL-77: Components + Environment */}
          <div className="create-issue-field">
            <label htmlFor="create-issue-components">Components</label>
            <input
              id="create-issue-components"
              placeholder="Comma-separated, e.g. API, UI"
              value={form.components}
              onChange={(e) => update('components', e.target.value)}
            />
          </div>
          <div className="create-issue-field">
            <label htmlFor="create-issue-environment">Environment</label>
            <input
              id="create-issue-environment"
              placeholder="e.g. Production, Chrome 120"
              value={form.environment}
              onChange={(e) => update('environment', e.target.value)}
            />
          </div>

          {/* Story Points (optional) */}
          <div className="create-issue-row">
            <div className="create-issue-field">
              <label htmlFor="create-issue-story-points">Story Points</label>
              <input
                id="create-issue-story-points"
                type="number"
                min="0"
                step="1"
                placeholder="e.g. 5"
                value={form.storyPoints}
                onChange={(e) => update('storyPoints', e.target.value)}
              />
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="create-issue-footer">
          <label className="create-issue-footer-left">
            <input
              type="checkbox"
              checked={createAnother}
              onChange={(e) => setCreateAnother(e.target.checked)}
            />
            Create another
          </label>

          <div className="create-issue-footer-actions">
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              Cancel
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={saving || !form.title.trim() || !form.description.trim()}
            >
              {saving ? 'Creating...' : 'Create'}
            </button>
          </div>
        </div>
      </form>
    </div>
  )
}

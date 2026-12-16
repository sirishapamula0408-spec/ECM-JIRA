import { useState, useCallback, useEffect } from 'react'
import { ISSUE_STATUSES } from '../../constants'
import {
  createWorkflowTransition,
  updateWorkflowTransition,
  deleteWorkflowTransition,
} from '../../api/workflowTransitionApi'
import { useUnsavedChangesWarning } from '../../hooks/useUnsavedChangesWarning'

// ── Status properties (read-only summary + delete) ──
export function StatusProperties({ node, transitions, isAdmin, onDelete, categoryStyle }) {
  const style = categoryStyle(node.category)
  const from = transitions.filter((t) => t.fromStatus === node.name)
  const to = transitions.filter((t) => t.toStatus === node.name)
  return (
    <>
      <h3 className="wfe-properties-title">Status Properties</h3>
      <div className="wfe-prop-group">
        <span className="wfe-prop-label">Name</span>
        <span className="wfe-prop-value">{node.name}</span>
      </div>
      <div className="wfe-prop-group">
        <span className="wfe-prop-label">Category</span>
        <span className="wfe-category-badge" style={{ backgroundColor: style.bg, color: style.color }}>
          {style.label}
        </span>
      </div>
      <div className="wfe-prop-group">
        <span className="wfe-prop-label">Transitions from</span>
        {from.length === 0 ? <span className="muted">None</span> : from.map((t) => (
          <div key={t.id} className="wfe-transition-item">→ {t.toStatus}</div>
        ))}
      </div>
      <div className="wfe-prop-group">
        <span className="wfe-prop-label">Transitions to</span>
        {to.length === 0 ? <span className="muted">None</span> : to.map((t) => (
          <div key={t.id} className="wfe-transition-item">← {t.fromStatus}</div>
        ))}
      </div>
      {isAdmin && node.id != null && (
        <button type="button" className="wfe-delete-btn" onClick={onDelete}>
          ✕ Delete status
        </button>
      )}
    </>
  )
}

// ── Transition properties (edit validators / post-functions via PATCH) ──
export function TransitionProperties({ trans, isAdmin, onSaved, onDelete }) {
  const [requiredField, setRequiredField] = useState('')
  const [setField, setSetField] = useState('')
  const [setValue, setSetValue] = useState('')
  const [commentText, setCommentText] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  useEffect(() => {
    const req = (trans.validators || []).find((v) => v.type === 'required_field')
    setRequiredField(req?.field || '')
    const sf = (trans.postFunctions || []).find((f) => f.type === 'set_field')
    setSetField(sf?.field || '')
    setSetValue(sf?.value || '')
    const cm = (trans.postFunctions || []).find((f) => f.type === 'add_comment')
    setCommentText(cm?.text || '')
  }, [trans])

  const savedRequired = (trans.validators || []).find((v) => v.type === 'required_field')?.field || ''
  const savedSet = (trans.postFunctions || []).find((f) => f.type === 'set_field')
  const savedComment = (trans.postFunctions || []).find((f) => f.type === 'add_comment')?.text || ''
  const hasUnsavedEdits = Boolean(isAdmin) && (
    requiredField !== savedRequired ||
    setField !== (savedSet?.field || '') ||
    setValue !== (savedSet?.value || '') ||
    commentText !== savedComment
  )
  useUnsavedChangesWarning(hasUnsavedEdits)

  const handleSave = async () => {
    setBusy(true)
    setErr('')
    const validators = requiredField ? [{ type: 'required_field', field: requiredField }] : []
    const postFunctions = []
    if (setField) postFunctions.push({ type: 'set_field', field: setField, value: setValue })
    if (commentText.trim()) postFunctions.push({ type: 'add_comment', text: commentText.trim() })
    try {
      await updateWorkflowTransition(trans.id, { validators, postFunctions })
      onSaved?.()
    } catch (e) {
      setErr(e?.message || 'Failed to save transition')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <h3 className="wfe-properties-title">Transition Properties</h3>
      <div className="wfe-prop-group">
        <span className="wfe-prop-label">From → To</span>
        <span className="wfe-prop-value">{trans.fromStatus} → {trans.toStatus}</span>
      </div>
      {err && <div className="alert alert-error" style={{ color: '#bf2600', marginBottom: 8 }}>{err}</div>}
      {isAdmin ? (
        <>
          <label className="wfe-prop-field">Require field before transition
            <select value={requiredField} onChange={(e) => setRequiredField(e.target.value)}>
              <option value="">None</option>
              <option value="assignee">assignee</option>
              <option value="resolution">resolution</option>
              <option value="priority">priority</option>
            </select>
          </label>
          <label className="wfe-prop-field">Post-function — set field
            <div style={{ display: 'flex', gap: 8 }}>
              <select value={setField} onChange={(e) => setSetField(e.target.value)}>
                <option value="">None</option>
                <option value="assignee">assignee</option>
                <option value="resolution">resolution</option>
                <option value="priority">priority</option>
              </select>
              <input type="text" value={setValue} onChange={(e) => setSetValue(e.target.value)} placeholder="value" disabled={!setField} />
            </div>
          </label>
          <label className="wfe-prop-field">Post-function — add comment
            <input type="text" value={commentText} onChange={(e) => setCommentText(e.target.value)} placeholder="Comment text" />
          </label>
          <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
            <button type="button" className="btn btn-primary" onClick={handleSave} disabled={busy}>
              {busy ? 'Saving…' : 'Save changes'}
            </button>
          </div>
          <button type="button" className="wfe-delete-btn" style={{ marginTop: 12 }} onClick={onDelete}>
            ✕ Delete transition
          </button>
        </>
      ) : (
        <>
          <div className="wfe-prop-group">
            <span className="wfe-prop-label">Validators</span>
            {(trans.validators || []).length === 0 ? <span className="muted">—</span> : (trans.validators || []).map((v, i) => (
              <div key={i} className="wfe-transition-item">required: {v.field}</div>
            ))}
          </div>
          <div className="wfe-prop-group">
            <span className="wfe-prop-label">Post-functions</span>
            {(trans.postFunctions || []).length === 0 ? <span className="muted">—</span> : (trans.postFunctions || []).map((f, i) => (
              <div key={i} className="wfe-transition-item">
                {f.type === 'set_field' ? `set ${f.field}=${f.value}` : `comment: ${f.text}`}
              </div>
            ))}
          </div>
        </>
      )}
    </>
  )
}

// JL-79: Panel to list/add/remove configurable workflow transitions for a project.
export function WorkflowRulesPanel({ isAdmin, projectId, statuses, transitions, loading, error, onChanged }) {
  const statusOptions = statuses && statuses.length > 0 ? statuses : ISSUE_STATUSES

  const [editingId, setEditingId] = useState(null)
  const [fromStatus, setFromStatus] = useState('')
  const [toStatus, setToStatus] = useState('')
  const [requiredField, setRequiredField] = useState('')
  const [setField, setSetField] = useState('')
  const [setValue, setSetValue] = useState('')
  const [commentText, setCommentText] = useState('')
  const [formError, setFormError] = useState('')

  const resetForm = useCallback(() => {
    setEditingId(null)
    setFromStatus(''); setToStatus(''); setRequiredField('')
    setSetField(''); setSetValue(''); setCommentText('')
  }, [])

  const buildBody = () => {
    const validators = requiredField ? [{ type: 'required_field', field: requiredField }] : []
    const postFunctions = []
    if (setField) postFunctions.push({ type: 'set_field', field: setField, value: setValue })
    if (commentText.trim()) postFunctions.push({ type: 'add_comment', text: commentText.trim() })
    return { validators, postFunctions }
  }

  const handleAdd = async () => {
    setFormError('')
    if (!projectId || !fromStatus || !toStatus || fromStatus === toStatus) return
    try {
      await createWorkflowTransition(projectId, { fromStatus, toStatus, ...buildBody() })
      resetForm()
      onChanged?.()
    } catch (e) {
      setFormError(e.message || 'Failed to add transition')
    }
  }

  const startEdit = (t) => {
    setFormError('')
    setEditingId(t.id)
    setFromStatus(t.fromStatus)
    setToStatus(t.toStatus)
    const req = (t.validators || []).find((v) => v.type === 'required_field')
    setRequiredField(req?.field || '')
    const sf = (t.postFunctions || []).find((f) => f.type === 'set_field')
    setSetField(sf?.field || '')
    setSetValue(sf?.value || '')
    const cm = (t.postFunctions || []).find((f) => f.type === 'add_comment')
    setCommentText(cm?.text || '')
  }

  const handleUpdate = async () => {
    setFormError('')
    if (!editingId) return
    try {
      await updateWorkflowTransition(editingId, buildBody())
      resetForm()
      onChanged?.()
    } catch (e) {
      setFormError(e.message || 'Failed to update transition')
    }
  }

  const handleDelete = async (id) => {
    setFormError('')
    try {
      await deleteWorkflowTransition(id)
      if (editingId === id) resetForm()
      onChanged?.()
    } catch (e) {
      setFormError(e.message || 'Failed to delete transition')
    }
  }

  const isEditing = editingId !== null

  return (
    <div className="wfe-rules-panel" style={{ padding: '16px', borderTop: '1px solid var(--jira-border, #dfe1e6)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
        <h3 className="wfe-sidebar-heading" style={{ margin: 0 }}>Transition rules</h3>
      </div>
      <p className="muted" style={{ marginTop: 0 }}>
        When no transitions are configured for a project, all status changes are allowed.
      </p>
      {!isAdmin && (
        <p className="wfe-rules-readonly-hint muted" style={{ marginTop: 0 }}>
          Workspace Admins can configure transition rules.
        </p>
      )}

      {(formError || error) && <div className="alert alert-error" style={{ color: '#bf2600', marginBottom: 8 }}>{formError || error}</div>}

      {loading ? (
        <p className="muted">Loading…</p>
      ) : transitions.length === 0 ? (
        <p className="muted">No transition rules yet — all status changes are currently allowed. Add a transition to start restricting.</p>
      ) : (
        <ul className="wfe-rule-list" aria-label="Transition rules">
          {transitions.map((t) => (
            <li key={t.id} className="wfe-rule-card">
              <div className="wfe-rule-head">
                <span className="wfe-rule-path">
                  {t.fromStatus} → {t.toStatus}
                </span>
                {isAdmin && (
                  <span className="wfe-rule-actions">
                    <button type="button" className="btn btn-ghost" onClick={() => startEdit(t)}
                      aria-label={`Edit transition ${t.fromStatus} to ${t.toStatus}`}>Edit</button>
                    <button type="button" className="btn btn-ghost" onClick={() => handleDelete(t.id)}
                      aria-label={`Remove transition ${t.fromStatus} to ${t.toStatus}`}>Remove</button>
                  </span>
                )}
              </div>
              <dl className="wfe-rule-meta">
                <dt>Validators</dt>
                <dd>
                  {(t.validators || []).map((v, i) => (
                    <span key={i} className="chip">required: {v.field}</span>
                  ))}
                  {(!t.validators || t.validators.length === 0) && <span className="muted">—</span>}
                </dd>
                <dt>Post-functions</dt>
                <dd>
                  {(t.postFunctions || []).map((f, i) => (
                    <span key={i} className="chip">
                      {f.type === 'set_field' ? `set ${f.field}=${f.value}` : `comment: ${f.text}`}
                    </span>
                  ))}
                  {(!t.postFunctions || t.postFunctions.length === 0) && <span className="muted">—</span>}
                </dd>
              </dl>
            </li>
          ))}
        </ul>
      )}

      {isAdmin && projectId && (
        <div className="wfe-rules-add" style={{ display: 'grid', gap: 8, maxWidth: 520 }}>
          <strong>{isEditing ? 'Edit transition' : 'Add transition'}</strong>
          {isEditing ? (
            <div className="wfe-rules-fromto" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <span className="chip">{fromStatus}</span>
              <span aria-hidden="true">→</span>
              <span className="chip">{toStatus}</span>
            </div>
          ) : (
            <div style={{ display: 'flex', gap: 8 }}>
              <select aria-label="From status" value={fromStatus} onChange={(e) => setFromStatus(e.target.value)}>
                <option value="">From status…</option>
                {statusOptions.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <select aria-label="To status" value={toStatus} onChange={(e) => setToStatus(e.target.value)}>
                <option value="">To status…</option>
                {statusOptions.filter((s) => s !== fromStatus).map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
          )}
          <label>Validator — require field before transition (optional)
            <select value={requiredField} onChange={(e) => setRequiredField(e.target.value)}>
              <option value="">None</option>
              <option value="assignee">assignee</option>
              <option value="resolution">resolution</option>
              <option value="priority">priority</option>
            </select>
          </label>
          <label>Post-function — set field (optional)
            <div style={{ display: 'flex', gap: 8 }}>
              <select value={setField} onChange={(e) => setSetField(e.target.value)}>
                <option value="">None</option>
                <option value="assignee">assignee</option>
                <option value="resolution">resolution</option>
                <option value="priority">priority</option>
              </select>
              <input type="text" value={setValue} onChange={(e) => setSetValue(e.target.value)} placeholder="value" disabled={!setField} />
            </div>
          </label>
          <label>Post-function — add comment (optional)
            <input type="text" value={commentText} onChange={(e) => setCommentText(e.target.value)} placeholder="Comment text" />
          </label>
          <div style={{ display: 'flex', gap: 8 }}>
            {isEditing ? (
              <>
                <button type="button" className="btn btn-primary" onClick={handleUpdate}>
                  Save changes
                </button>
                <button type="button" className="btn btn-ghost" onClick={resetForm}>
                  Cancel
                </button>
              </>
            ) : (
              <button type="button" className="btn btn-primary" onClick={handleAdd} disabled={!fromStatus || !toStatus || fromStatus === toStatus}>
                Add transition
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

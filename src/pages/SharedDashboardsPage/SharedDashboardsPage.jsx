import { useEffect, useState, useCallback } from 'react'
import {
  fetchSharedDashboards, createSharedDashboard, updateSharedDashboard,
  deleteSharedDashboard, cloneSharedDashboard,
} from '../../api/sharedDashboardApi'
import { useAuth } from '../../context/AuthContext'
import { GadgetBoard } from '../../components/dashboard/GadgetBoard'
import { usePermissions } from '../../hooks/usePermissions'
import { RelativeTime } from '../../components/common/RelativeTime'
import { EmptyState } from '../../components/common/EmptyState'
import { useConfirm } from '../../components/common/useConfirm'
import './SharedDashboardsPage.css'
import { usePageTitle } from '../../hooks/usePageTitle'

export function SharedDashboardsPage() {
  usePageTitle('Shared Dashboards')
  const { authUser } = useAuth()
  const { canCreateIssue: canManageDashboards } = usePermissions()
  const { confirm, confirmDialog } = useConfirm()
  const [dashboards, setDashboards] = useState([])
  const [showCreate, setShowCreate] = useState(false)
  const [form, setForm] = useState({ name: '', description: '', visibility: 'private' })
  const [editing, setEditing] = useState(null)
  const [viewing, setViewing] = useState(null)

  const load = useCallback(() => {
    fetchSharedDashboards()
      .then((data) => setDashboards(Array.isArray(data) ? data : []))
      .catch(() => setDashboards([]))
  }, [])

  useEffect(load, [load])

  const saveLayout = useCallback(async (id, layout) => {
    const updated = await updateSharedDashboard(id, { layout })
    setDashboards((prev) => prev.map((d) => (d.id === id ? updated : d)))
    setViewing((v) => (v && v.id === id ? updated : v))
  }, [])

  async function handleCreate() {
    if (!form.name.trim()) return
    try {
      await createSharedDashboard(form)
      setShowCreate(false)
      setForm({ name: '', description: '', visibility: 'private' })
      load()
    } catch {
      // ignore
    }
  }

  async function handleUpdate() {
    if (!editing) return
    try {
      await updateSharedDashboard(editing.id, {
        name: form.name,
        description: form.description,
        visibility: form.visibility,
      })
      setEditing(null)
      setForm({ name: '', description: '', visibility: 'private' })
      load()
    } catch {
      // ignore
    }
  }

  async function handleDelete(id) {
    const ok = await confirm({
      title: 'Delete dashboard?',
      message: 'This shared dashboard will be permanently deleted.',
      confirmLabel: 'Delete',
      danger: true,
    })
    if (!ok) return
    // JL-342: the API now returns 403 (not owner) / 404 (already gone) instead
    // of a false success. A 403 surfaces via the api client's permission-denied
    // snackbar; either way, re-fetch so the list reflects the server's truth.
    try {
      await deleteSharedDashboard(id)
    } catch {
      // error already surfaced by the api client (403 snackbar); fall through to refresh
    }
    load()
  }

  async function handleClone(id) {
    await cloneSharedDashboard(id)
    load()
  }

  function startEdit(d) {
    setEditing(d)
    setForm({ name: d.name, description: d.description, visibility: d.visibility })
  }

  const myDashboards = dashboards.filter((d) => d.owner_email === authUser?.email)
  const sharedWithMe = dashboards.filter((d) => d.owner_email !== authUser?.email)

  if (viewing) {
    const isOwner = viewing.owner_email === authUser?.email
    return (
      <section className="page shared-dashboards-page">
        <div className="sd-header">
          <div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setViewing(null); load() }}>
              ← Back to dashboards
            </button>
            <h1>{viewing.name}</h1>
          </div>
        </div>
        {viewing.description && <p className="sd-card-desc">{viewing.description}</p>}
        <GadgetBoard
          layout={Array.isArray(viewing.layout) ? viewing.layout : []}
          readOnly={!isOwner}
          onSave={(layout) => saveLayout(viewing.id, layout)}
        />
      </section>
    )
  }

  return (
    <section className="page shared-dashboards-page">
      <div className="sd-header">
        <h1>Shared Dashboards</h1>
        {canManageDashboards && (
          <button type="button" className="btn btn-primary" onClick={() => setShowCreate(true)}>
            + New Dashboard
          </button>
        )}
      </div>

      {(showCreate || editing) && (
        <div className="sd-form">
          <h3>{editing ? 'Edit Dashboard' : 'New Dashboard'}</h3>
          <input className="sd-input" placeholder="Dashboard name" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
          <input className="sd-input" placeholder="Description (optional)" value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />
          <select className="sd-input" value={form.visibility} onChange={(e) => setForm((f) => ({ ...f, visibility: e.target.value }))}>
            <option value="private">Private</option>
            <option value="public">Public (visible to all)</option>
          </select>
          <div className="sd-form-actions">
            <button type="button" className="btn btn-primary btn-sm" onClick={editing ? handleUpdate : handleCreate}>
              {editing ? 'Save' : 'Create'}
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setShowCreate(false); setEditing(null) }}>Cancel</button>
          </div>
        </div>
      )}

      <div className="sd-section">
        <h2>My Dashboards</h2>
        {myDashboards.length === 0 ? (
          <EmptyState
            icon="📊"
            title="No dashboards yet"
            description="Build a dashboard of gadgets and share it with your team, or keep it private."
            action={canManageDashboards ? (
              <button type="button" className="btn btn-primary" onClick={() => setShowCreate(true)}>
                + New Dashboard
              </button>
            ) : null}
          />
        ) : (
          <div className="sd-grid">
            {myDashboards.map((d) => (
              <div key={d.id} className="sd-card">
                <div className="sd-card-header">
                  <strong>{d.name}</strong>
                  <span className={`sd-visibility-badge sd-visibility-badge--${d.visibility}`}>{d.visibility}</span>
                </div>
                {d.description && <p className="sd-card-desc">{d.description}</p>}
                <div className="sd-card-meta">
                  Updated <RelativeTime value={d.updated_at} />
                </div>
                <div className="sd-card-actions">
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setViewing(d)}>Open</button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => startEdit(d)}>Edit</button>
                  {canManageDashboards && (
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => handleClone(d.id)}>Clone</button>
                  )}
                  <button type="button" className="btn btn-ghost btn-sm sd-delete-btn" onClick={() => handleDelete(d.id)}>Delete</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {sharedWithMe.length > 0 && (
        <div className="sd-section">
          <h2>Shared with Me</h2>
          <div className="sd-grid">
            {sharedWithMe.map((d) => (
              <div key={d.id} className="sd-card">
                <div className="sd-card-header">
                  <strong>{d.name}</strong>
                  <span className="sd-visibility-badge sd-visibility-badge--public">shared</span>
                </div>
                {d.description && <p className="sd-card-desc">{d.description}</p>}
                <div className="sd-card-meta">
                  By {d.owner_email} &middot; Updated <RelativeTime value={d.updated_at} />
                </div>
                <div className="sd-card-actions">
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setViewing(d)}>Open</button>
                  {canManageDashboards && (
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => handleClone(d.id)}>Clone</button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      {confirmDialog}
    </section>
  )
}

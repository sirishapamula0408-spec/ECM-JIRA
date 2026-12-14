import { useEffect, useState } from 'react'
import { fetchSessions, fetchSessionHistory, revokeSession, revokeAllSessions } from '../../api/authApi'

/*
 * JL-494 — Active sessions & devices.
 *
 * The section used to render every session row the API returned, and the API
 * returned every non-revoked row ever created: an expired session was never
 * told apart from a live one, so one account showed 428 "active" sessions and
 * the page grew by thousands of pixels. The server now lists only sessions
 * that are still usable (not revoked, not expired). This side bounds what it
 * renders regardless: 10 rows a page, and ended sessions in a separate,
 * collapsed history that is only fetched when opened.
 */
export const SESSIONS_PAGE_SIZE = 10

function formatWhen(value) {
  return value ? new Date(value).toLocaleString() : '—'
}

/** Prev/Next for a client-side page of rows. Renders nothing for one page. */
function Pager({ page, total, onPage, label }) {
  const pages = Math.ceil(total / SESSIONS_PAGE_SIZE)
  if (pages <= 1) return null
  const first = page * SESSIONS_PAGE_SIZE + 1
  const last = Math.min(total, (page + 1) * SESSIONS_PAGE_SIZE)
  return (
    <nav className="sessions-pager" aria-label={label}>
      <button type="button" className="btn btn-ghost" disabled={page === 0} onClick={() => onPage(page - 1)}>Previous</button>
      <span className="sessions-pager-status">{first}–{last} of {total}</span>
      <button type="button" className="btn btn-ghost" disabled={page >= pages - 1} onClick={() => onPage(page + 1)}>Next</button>
    </nav>
  )
}

function pageOf(rows, page) {
  return rows.slice(page * SESSIONS_PAGE_SIZE, (page + 1) * SESSIONS_PAGE_SIZE)
}

function SessionHistory() {
  const [open, setOpen] = useState(false)
  const [rows, setRows] = useState(null)
  const [page, setPage] = useState(0)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open || rows !== null) return
    let cancelled = false
    fetchSessionHistory()
      .then((data) => { if (!cancelled) setRows(Array.isArray(data) ? data : []) })
      .catch((err) => { if (!cancelled) { setRows([]); setError(err?.message || 'Failed to load session history') } })
    return () => { cancelled = true }
  }, [open, rows])

  return (
    <details className="sessions-history" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Session history</summary>
      {error && <p className="sessions-error">{error}</p>}
      {open && rows === null && <p className="sessions-muted">Loading…</p>}
      {rows && rows.length === 0 && !error && <p className="sessions-muted">No ended sessions.</p>}
      {rows && rows.length > 0 && (
        <>
          <table className="sessions-table">
            <thead>
              <tr><th>Device</th><th>IP address</th><th>Signed in</th><th>Ended</th></tr>
            </thead>
            <tbody>
              {pageOf(rows, page).map((s) => (
                <tr key={s.id}>
                  <td>{s.browser} on {s.os}</td>
                  <td><code>{s.ip || '—'}</code></td>
                  <td>{formatWhen(s.createdAt)}</td>
                  <td>{s.endedReason === 'revoked' ? 'Signed out' : 'Expired'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pager page={page} total={rows.length} onPage={setPage} label="Session history pages" />
          <p className="sessions-muted">Showing the {rows.length} most recent ended sessions.</p>
        </>
      )}
    </details>
  )
}

export function SessionsSection() {
  const [sessions, setSessions] = useState([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [page, setPage] = useState(0)

  async function load() {
    try {
      const data = await fetchSessions()
      const list = Array.isArray(data) ? data : []
      // The current session first, whatever order the server used.
      setSessions([...list.filter((s) => s.current), ...list.filter((s) => !s.current)])
    } catch (err) {
      setError(err?.message || 'Failed to load sessions')
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => { load() }, [])

  // Keep the page in range after a revoke shrinks the list.
  const pageCount = Math.max(1, Math.ceil(sessions.length / SESSIONS_PAGE_SIZE))
  const safePage = Math.min(page, pageCount - 1)

  async function handleRevoke(id) {
    setBusy(true); setError('')
    try { await revokeSession(id); await load() }
    catch (err) { setError(err?.message || 'Failed to revoke session') }
    finally { setBusy(false) }
  }

  async function handleRevokeAll() {
    setBusy(true); setError('')
    try { await revokeAllSessions(); setPage(0); await load() }
    catch (err) { setError(err?.message || 'Failed to sign out other sessions') }
    finally { setBusy(false) }
  }

  const others = sessions.filter((s) => !s.current).length

  return (
    <article className="panel profile-form-panel sessions-panel">
      <div className="sessions-head">
        <div>
          <h3>Active sessions &amp; devices</h3>
          <p>Review where you&apos;re signed in. Revoke any session you don&apos;t recognize.</p>
        </div>
        {others > 0 && (
          <button className="btn btn-ghost sessions-revoke-all" type="button" onClick={handleRevokeAll} disabled={busy}>
            {busy ? 'Please wait…' : `Revoke all other sessions (${others})`}
          </button>
        )}
      </div>

      {error && <p className="sessions-error" role="alert">{error}</p>}

      <table className="sessions-table">
        <thead>
          <tr><th>Device</th><th>IP address</th><th>Signed in</th><th><span className="sessions-sr">Actions</span></th></tr>
        </thead>
        <tbody>
          {!loading && sessions.length === 0 && (
            <tr><td colSpan={4} className="sessions-muted">No active sessions.</td></tr>
          )}
          {pageOf(sessions, safePage).map((s) => (
            <tr key={s.id} className={s.current ? 'sessions-row-current' : undefined}
              aria-current={s.current ? 'true' : undefined}>
              <td>
                {s.browser} on {s.os}
                {s.current && <span className="pill pill-green sessions-current-pill">This device</span>}
              </td>
              <td><code>{s.ip || '—'}</code></td>
              <td>{formatWhen(s.lastSeenAt || s.createdAt)}</td>
              <td className="sessions-actions">
                {!s.current && (
                  <button className="btn btn-ghost" type="button" onClick={() => handleRevoke(s.id)} disabled={busy}
                    aria-label={`Revoke ${s.browser} on ${s.os} session${s.ip ? ` from ${s.ip}` : ''}`}>Revoke</button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <Pager page={safePage} total={sessions.length} onPage={setPage} label="Active session pages" />

      <SessionHistory />
    </article>
  )
}

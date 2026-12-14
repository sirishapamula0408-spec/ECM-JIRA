// JL-133: Session / device management.
//
// JWTs are stateless; we keep a lightweight `user_sessions` row keyed by the
// token's `jti` (see auth.js login) so a user can list and revoke their active
// sessions/devices. authGuard performs a best-effort revoked check on the jti.

import { Router } from 'express'
import { all, get, run } from '../db.js'
import { asyncHandler } from '../middleware/errorHandler.js'

const router = Router()

/**
 * Pure, unit-testable heuristic UA parser for display purposes only.
 * Returns { browser, os } with best-effort labels (never throws).
 *
 * @param {string} ua
 * @returns {{ browser: string, os: string }}
 */
export function parseUserAgent(ua) {
  const s = String(ua || '')

  let browser = 'Unknown'
  if (/Edg\//i.test(s)) browser = 'Edge'
  else if (/OPR\/|Opera/i.test(s)) browser = 'Opera'
  else if (/Chrome\//i.test(s)) browser = 'Chrome'
  else if (/Firefox\//i.test(s)) browser = 'Firefox'
  else if (/Version\/.*Safari/i.test(s) || (/Safari/i.test(s) && !/Chrome/i.test(s))) browser = 'Safari'
  else if (/curl\//i.test(s)) browser = 'curl'
  else if (/PostmanRuntime/i.test(s)) browser = 'Postman'

  let os = 'Unknown'
  if (/Windows/i.test(s)) os = 'Windows'
  else if (/Mac OS X|Macintosh/i.test(s)) os = 'macOS'
  else if (/Android/i.test(s)) os = 'Android'
  else if (/iPhone|iPad|iPod|iOS/i.test(s)) os = 'iOS'
  else if (/Linux/i.test(s)) os = 'Linux'

  return { browser, os }
}

/**
 * JL-494: when a session stops being usable. Rows recorded since JL-494 carry
 * the JWT's own expiry; older rows have none, so they are given the longest
 * lifetime startSession ever issues (30 days, "remember me"). That can only
 * over-count a legacy session as active for a few weeks, never hide a live one.
 */
export const SESSION_EXPIRY_SQL = "COALESCE(expires_at, created_at + INTERVAL '30 days')"

/** History is for recognising a device, not an audit trail: the last 50. */
export const SESSION_HISTORY_LIMIT = 50

function toSession(r, req) {
  const { browser, os } = parseUserAgent(r.user_agent)
  return {
    id: r.id,
    ip: r.ip,
    userAgent: r.user_agent,
    browser,
    os,
    createdAt: r.created_at,
    lastSeenAt: r.last_seen_at,
    expiresAt: r.expires_at ?? null,
    // Flag the session backing the token used for THIS request.
    current: Boolean(req.user.jti && r.jti === req.user.jti),
  }
}

// GET /api/sessions — the caller's own active sessions/devices: not revoked
// and (JL-494) not expired. The current session is listed first.
router.get('/', asyncHandler(async (req, res) => {
  const rows = await all(
    `SELECT id, jti, user_agent, ip, created_at, last_seen_at, expires_at, revoked
     FROM user_sessions
     WHERE LOWER(user_email) = LOWER(?) AND revoked = FALSE
       AND ${SESSION_EXPIRY_SQL} > NOW()
     ORDER BY (jti = ?) DESC NULLS LAST, last_seen_at DESC NULLS LAST, created_at DESC`,
    [req.user.email, req.user.jti || ''],
  )
  res.json((rows || []).map((r) => toSession(r, req)))
}))

// GET /api/sessions/history — JL-494: the caller's ended sessions (signed out,
// revoked or expired), newest first, capped at SESSION_HISTORY_LIMIT.
router.get('/history', asyncHandler(async (req, res) => {
  const rows = await all(
    `SELECT id, jti, user_agent, ip, created_at, last_seen_at, expires_at, revoked
     FROM user_sessions
     WHERE LOWER(user_email) = LOWER(?)
       AND (revoked = TRUE OR ${SESSION_EXPIRY_SQL} <= NOW())
     ORDER BY created_at DESC
     LIMIT ${SESSION_HISTORY_LIMIT}`,
    [req.user.email],
  )
  res.json((rows || []).map((r) => ({
    ...toSession(r, req),
    endedReason: r.revoked ? 'revoked' : 'expired',
  })))
}))

// DELETE /api/sessions/:id — revoke a single session. Owner only.
router.delete('/:id', asyncHandler(async (req, res) => {
  const id = Number(req.params.id)
  if (!Number.isInteger(id)) {
    res.status(400).json({ error: 'Invalid session id' })
    return
  }

  const existing = await get('SELECT id, user_email FROM user_sessions WHERE id = ?', [id])
  if (!existing) {
    res.status(404).json({ error: 'Session not found' })
    return
  }
  if (String(existing.user_email).toLowerCase() !== String(req.user.email).toLowerCase()) {
    res.status(403).json({ error: 'You can only revoke your own sessions' })
    return
  }

  await run('UPDATE user_sessions SET revoked = TRUE WHERE id = ?', [id])
  res.json({ success: true })
}))

// POST /api/sessions/revoke-all — "sign out everywhere": revoke all of the
// caller's active sessions EXCEPT the one backing the current request.
router.post('/revoke-all', asyncHandler(async (req, res) => {
  const currentJti = req.user.jti || ''
  await run(
    `UPDATE user_sessions SET revoked = TRUE
     WHERE LOWER(user_email) = LOWER(?) AND revoked = FALSE AND COALESCE(jti, '') <> ?`,
    [req.user.email, currentJti],
  )
  res.json({ success: true })
}))

export default router

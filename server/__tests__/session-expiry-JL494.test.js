// @vitest-environment node
// JL-494: the Profile page listed 428 "active" sessions for one user, because
// a user_sessions row was never told apart from a live one once its JWT had
// expired. Against PostgreSQL (like session-cookie-JL480): a new session
// records its JWT's expiry, GET /api/sessions lists only sessions that are
// still usable, and GET /api/sessions/history holds the ended ones.
import { describe, it, expect, beforeAll } from 'vitest'
import express from 'express'
import request from 'supertest'
import jwt from 'jsonwebtoken'
import { initializeDatabase, get, run } from '../db.js'
import authRoutes from '../routes/auth.js'
import sessionRoutes, { SESSION_HISTORY_LIMIT } from '../routes/sessions.js'
import { errorHandler } from '../middleware/errorHandler.js'
import { parseCookies, SESSION_COOKIE } from '../utils/session.js'

const email = `jl494_${Date.now()}@gmail.com`
const password = 'password123'
const CURRENT_JTI = `jl494-current-${Date.now()}`

let authApp
let sessionsApp
beforeAll(async () => {
  await initializeDatabase()
  authApp = express()
  authApp.use(express.json())
  authApp.use('/api/auth', authRoutes)
  authApp.use(errorHandler)

  // Route-level: a fixed req.user, exactly as authGuard would leave it.
  sessionsApp = express()
  sessionsApp.use(express.json())
  sessionsApp.use((req, _res, next) => { req.user = { id: 0, email, jti: CURRENT_JTI }; next() })
  sessionsApp.use('/api/sessions', sessionRoutes)
  sessionsApp.use(errorHandler)
})

const jar = (res) => parseCookies((res.headers['set-cookie'] || []).map((c) => c.split(';')[0]).join('; '))

/** Insert a session row with explicit timestamps (SQL interval strings). */
async function seed(label, { created = '0 days', expires = null, revoked = false } = {}) {
  await run(
    `INSERT INTO user_sessions (user_email, jti, user_agent, ip, created_at, expires_at, revoked)
     VALUES (?, ?, ?, ?, NOW() - CAST(? AS INTERVAL), ${expires ? 'NOW() + CAST(? AS INTERVAL)' : 'NULL'}, ?)`,
    expires
      ? [email, `${label}-${Date.now()}`, label, '10.0.0.1', created, expires, revoked]
      : [email, `${label}-${Date.now()}`, label, '10.0.0.1', created, revoked],
  )
}

describe('a new session records when its JWT expires', () => {
  it('signup + login: expires_at equals the token exp', async () => {
    const signup = await request(authApp).post('/api/auth/signup').send({ email, password })
    expect(signup.status).toBe(201)

    for (const remember of [false, true]) {
      const res = await request(authApp).post('/api/auth/login').send({ email, password, remember })
      expect(res.status).toBe(200)
      const { jti, exp } = jwt.decode(jar(res)[SESSION_COOKIE])
      const row = await get('SELECT expires_at FROM user_sessions WHERE jti = ?', [jti])
      expect(new Date(row.expires_at).getTime()).toBe(exp * 1000)
    }
  })
})

describe('GET /api/sessions lists only usable sessions; history holds the rest', () => {
  beforeAll(async () => {
    await run('UPDATE user_sessions SET revoked = TRUE WHERE LOWER(user_email) = LOWER(?)', [email])
    await run(
      `INSERT INTO user_sessions (user_email, jti, user_agent, ip, expires_at)
       VALUES (?, ?, 'current', '::1', NOW() + INTERVAL '1 day')`,
      [email, CURRENT_JTI],
    )
    await seed('live', { expires: '2 days' })
    await seed('expired', { created: '3 days', expires: '-1 day' })
    await seed('revoked', { expires: '2 days', revoked: true })
    await seed('legacy-recent', { created: '5 days' }) // no expires_at, < 30 days old
    await seed('legacy-old', { created: '45 days' }) // no expires_at, > 30 days old
  })

  it('active: current first, then live and recent legacy; never expired or revoked', async () => {
    const res = await request(sessionsApp).get('/api/sessions')
    expect(res.status).toBe(200)
    const agents = res.body.map((s) => s.userAgent)
    expect(agents[0]).toBe('current')
    expect(res.body[0].current).toBe(true)
    expect(agents.sort()).toEqual(['current', 'legacy-recent', 'live'])
  })

  it('history: the expired, revoked and old legacy rows, with why each ended', async () => {
    const res = await request(sessionsApp).get('/api/sessions/history')
    expect(res.status).toBe(200)
    const byAgent = Object.fromEntries(res.body.map((s) => [s.userAgent, s.endedReason]))
    expect(byAgent).toMatchObject({ expired: 'expired', revoked: 'revoked', 'legacy-old': 'expired' })
    expect(byAgent.live).toBeUndefined()
    expect(byAgent.current).toBeUndefined()
    expect(res.body.length).toBeLessThanOrEqual(SESSION_HISTORY_LIMIT)
  })

  it('revoke-all leaves only the current session active', async () => {
    const res = await request(sessionsApp).post('/api/sessions/revoke-all').send({})
    expect(res.status).toBe(200)
    const after = await request(sessionsApp).get('/api/sessions')
    expect(after.body.map((s) => s.userAgent)).toEqual(['current'])
  })
})

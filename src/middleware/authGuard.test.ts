import { Hono } from 'hono'
import { beforeEach, describe, expect, it } from 'vitest'
import type { TestDb } from '../testing/createTestDb'
import { createSeededDb, createTestEnv, signToken } from '../testing/testApi'
import type { AppEnv } from '../types'
import { authGuard, optionalAuthGuard } from './authGuard'
import { permissionGuard } from './permissionGuard'

const app = new Hono<AppEnv>()
app.get('/private', authGuard, (c) => c.json(c.get('user')))
app.get('/public', optionalAuthGuard, (c) => c.json({ email: c.get('user')?.email ?? null }))
app.get('/users', authGuard, permissionGuard('users:write'), (c) => c.text('ok'))
app.get('/unknown', authGuard, permissionGuard('not:granted'), (c) => c.text('ok'))

describe('authGuard', () => {
  let db: TestDb

  const request = (path: string, token?: string) =>
    app.request(
      path,
      { headers: token ? { Cookie: `portfolio_auth=${token}` } : {} },
      createTestEnv(db),
    )

  beforeEach(() => {
    db = createSeededDb()
  })

  it('loads the user, roles and permissions for a valid token', async () => {
    const response = await request('/private', await signToken())
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({
      id: 1,
      email: 'user1@example.test',
      roles: ['SUPER_ADMIN'],
      permissions: expect.arrayContaining(['users:write', 'roles:write', 'articles:write']),
    })
  })

  it('rejects requests without a token', async () => {
    expect((await request('/private')).status).toBe(401)
  })

  it.each([
    ['another issuer', { iss: 'someone-else' }],
    ['another audience', { aud: 'someone-else' }],
    ['a non-positive user id', { id: 0 }],
    ['a non-numeric user id', { id: '1' }],
    ['an expired session', { exp: Math.floor(Date.now() / 1000) - 1 }],
    ['a user that no longer exists', { id: 999 }],
  ])('rejects a token with %s', async (_name, claims) => {
    expect((await request('/private', await signToken(claims))).status).toBe(401)
  })

  it('rejects a token signed with another secret', async () => {
    expect((await request('/private', await signToken({}, 'another-secret'))).status).toBe(401)
  })

  it('rejects an unsigned token', async () => {
    const [, payload] = (await signToken()).split('.')
    const header = btoa(JSON.stringify({ alg: 'none', typ: 'JWT' })).replace(/=+$/, '')
    expect((await request('/private', `${header}.${payload}.`)).status).toBe(401)
  })

  it('rejects a disabled user', async () => {
    db.sqlite.exec('UPDATE users SET is_active = 0')
    expect((await request('/private', await signToken())).status).toBe(403)
  })

  it('lets anonymous visitors through optionalAuthGuard but still rejects bad tokens', async () => {
    expect(await (await request('/public')).json()).toEqual({ email: null })
    expect((await request('/public', 'not-a-token')).status).toBe(401)
  })

  it('enforces permissions', async () => {
    const token = await signToken()
    expect((await request('/users', token)).status).toBe(200)
    expect((await request('/unknown', token)).status).toBe(403)
  })
})

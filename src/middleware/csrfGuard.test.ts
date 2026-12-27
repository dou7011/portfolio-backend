import { beforeEach, describe, expect, it } from 'vitest'
import app from '../index'
import type { TestDb } from '../testing/createTestDb'
import { createSeededDb, createTestEnv, signToken } from '../testing/testApi'

// 透過正式的 app 入口測試，連同 csrfGuard 是否有掛上一起驗證
describe('csrfGuard', () => {
  let db: TestDb

  const write = async (path: string, { cookie, header }: { cookie?: string; header?: string } = {}) => {
    const cookies = [`portfolio_auth=${await signToken()}`]
    if (cookie !== undefined) cookies.push(`portfolio_csrf=${cookie}`)
    const headers = new Headers({ 'Content-Type': 'application/json', Cookie: cookies.join('; ') })
    if (header !== undefined) headers.set('X-CSRF-Token', header)
    return app.request(path, { method: 'POST', headers, body: '{"name":"NEW_ROLE"}' }, createTestEnv(db))
  }
  const countNewRoles = () =>
    db.sqlite.prepare("SELECT COUNT(*) AS n FROM roles WHERE name = 'NEW_ROLE'").get().n

  beforeEach(() => {
    db = createSeededDb()
  })

  it.each([
    ['both are missing', {}],
    ['the header is missing', { cookie: 'token' }],
    ['the cookie is missing', { header: 'token' }],
    ['both are empty', { cookie: '', header: '' }],
    ['they do not match', { cookie: 'token', header: 'other' }],
  ])('blocks a signed-in write when %s', async (_name, tokens) => {
    const response = await write('/api/roles', tokens)
    expect(response.status).toBe(403)
    expect(await response.json()).toMatchObject({ code: 'CSRF_FAILED' })
    expect(countNewRoles()).toBe(0)
  })

  it('allows a write when the cookie and the header match', async () => {
    expect((await write('/api/roles', { cookie: 'token', header: 'token' })).status).toBe(201)
    expect(countNewRoles()).toBe(1)
  })

  it('does not require a token for reads, sign-in, sign-out or view counts', async () => {
    const read = await app.request('/api/articles', {}, createTestEnv(db))
    expect(read.status).toBe(200)
    expect((await write('/api/auth/login')).status).toBe(400)
    expect((await write('/api/auth/logout')).status).toBe(200)
    expect((await write('/api/articles/no-such-article/view')).status).toBe(404)
  })
})

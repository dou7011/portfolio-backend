import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createTestDb, type TestDb } from '../../testing/createTestDb'
import { createTestEnv } from '../../testing/testApi'
import { hashPassword } from '../../utils/crypto'
import authApp from './auth.route'

const EMAIL = 'owner@example.test'
const PASSWORD = 'correct-password'
const OWNER_IP = '203.0.113.10'
const ATTACKER_IP = '198.51.100.7'

describe('login lockout', () => {
  let db: TestDb

  const login = (password: string, ip: string) =>
    authApp.request(
      '/login',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': ip },
        body: JSON.stringify({ email: EMAIL, password }),
      },
      createTestEnv(db),
    )

  const failTimes = async (times: number, ip: string) => {
    const statuses: number[] = []
    for (let i = 0; i < times; i++) statuses.push((await login('wrong-password', ip)).status)
    return statuses
  }

  beforeEach(async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-01-01T00:00:00Z') })
    db = createTestDb()
    db.sqlite
      .prepare('INSERT INTO users (email, password_hash) VALUES (?, ?)')
      .run(EMAIL, await hashPassword(PASSWORD))
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('locks the source after 5 failures, even with the correct password', async () => {
    expect(await failTimes(5, ATTACKER_IP)).toEqual([401, 401, 401, 401, 423])
    expect((await login(PASSWORD, ATTACKER_IP)).status).toBe(423)
  })

  it('does not lock the owner out when someone else fails repeatedly', async () => {
    await failTimes(6, ATTACKER_IP)
    expect((await login(PASSWORD, OWNER_IP)).status).toBe(200)
  })

  it('does not let a successful login clear another source\'s lock', async () => {
    await failTimes(5, ATTACKER_IP)
    await login(PASSWORD, OWNER_IP)
    expect((await login(PASSWORD, ATTACKER_IP)).status).toBe(423)
  })

  it('starts counting from zero once the lock expires', async () => {
    await failTimes(5, OWNER_IP)
    vi.setSystemTime(new Date('2026-01-01T00:15:01Z'))
    expect((await login('wrong-password', OWNER_IP)).status).toBe(401)
    expect((await login(PASSWORD, OWNER_IP)).status).toBe(200)
  })

  it('counts concurrent failures', async () => {
    await Promise.all(Array.from({ length: 5 }, () => login('wrong-password', ATTACKER_IP)))
    expect((await login(PASSWORD, ATTACKER_IP)).status).toBe(423)
  })

  it('treats one IPv6 /64 as a single source', async () => {
    for (let i = 1; i <= 5; i++) await login('wrong-password', `2001:db8:0:1::${i}`)
    expect((await login(PASSWORD, '2001:db8::1:aaaa:bbbb:cccc:dddd')).status).toBe(423)
    expect((await login(PASSWORD, '2001:db8:0:2::1')).status).toBe(200)
  })

  it('keeps the session valid for 12 hours from login, whatever the time of day', async () => {
    vi.setSystemTime(new Date('2026-01-01T15:59:00Z')) // 台灣時間 23:59
    const cookies = (await login(PASSWORD, OWNER_IP)).headers.getSetCookie()
    expect(cookies).toHaveLength(2)
    expect(cookies.every((cookie) => cookie.includes('Max-Age=43200'))).toBe(true)
  })
})

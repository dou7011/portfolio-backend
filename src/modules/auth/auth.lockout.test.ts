// 專案未安裝 @types/node；僅測試使用 Node 內建模組，以 SQLite 模擬 D1
// @ts-ignore
import { readFileSync } from 'node:fs'
// @ts-ignore
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { hashPassword } from '../../utils/crypto'
import authApp from './auth.route'

const schema = readFileSync('schema.sql', 'utf8')
const EMAIL = 'owner@example.test'
const PASSWORD = 'correct-password'
const OWNER_IP = '203.0.113.10'
const ATTACKER_IP = '198.51.100.7'

// 以 SQLite 執行真正的 SQL，只模擬本流程用到的 D1 介面
const createDb = () => {
  const sqlite = new DatabaseSync(':memory:')
  sqlite.exec(schema)
  const prepare = (sql: string, args: unknown[] = []) => ({
    bind: (...values: unknown[]) => prepare(sql, values),
    all: async () => ({ results: sqlite.prepare(sql).all(...args) }),
    first: async () => sqlite.prepare(sql).get(...args) ?? null,
    run: async () => sqlite.prepare(sql).run(...args),
  })
  const batch = (statements: ReturnType<typeof prepare>[]) => Promise.all(statements.map((s) => s.all()))
  return { sqlite, binding: { prepare, batch } }
}

describe('login lockout', () => {
  let db: ReturnType<typeof createDb>

  const login = (password: string, ip: string) =>
    authApp.request(
      '/login',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': ip },
        body: JSON.stringify({ email: EMAIL, password }),
      },
      {
        DB: db.binding,
        JWT_SECRET: 'test-secret',
        JWT_ISSUER: 'issuer',
        JWT_AUDIENCE: 'audience',
        LOGIN_RATE_LIMITER: { limit: async () => ({ success: true }) },
      },
    )

  const failTimes = async (times: number, ip: string) => {
    const statuses: number[] = []
    for (let i = 0; i < times; i++) statuses.push((await login('wrong-password', ip)).status)
    return statuses
  }

  beforeEach(async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-01-01T00:00:00Z') })
    db = createDb()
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
})

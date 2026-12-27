import type { Env, Hono } from 'hono'
import { sign } from 'hono/jwt'
import { createTestDb, readSql, type TestDb } from './createTestDb'

export const SUPER_ADMIN_ROLE = 1
export const OWNER_ID = 1

/** Worker 環境變數的測試值，資料庫使用傳入的 SQLite。 */
export const createTestEnv = (db: TestDb) => ({
  DB: db.binding,
  JWT_SECRET: 'test-secret',
  JWT_ISSUER: 'issuer',
  JWT_AUDIENCE: 'audience',
  ALLOWED_ORIGINS: 'https://site.example.test',
  LOGIN_RATE_LIMITER: { limit: async () => ({ success: true }) },
})

/** 建立含角色與權限的資料庫，並加入一位 SUPER_ADMIN（id 為 OWNER_ID）。 */
export const createSeededDb = () => {
  const db = createTestDb()
  db.sqlite.exec(readSql('seed.sql'))
  addUser(db, OWNER_ID, SUPER_ADMIN_ROLE)
  return db
}

export const addUser = (db: TestDb, id: number, roleId: number) =>
  db.sqlite.exec(`
    INSERT INTO users (id, email, password_hash) VALUES (${id}, 'user${id}@example.test', 'x');
    INSERT INTO user_roles (user_id, role_id) VALUES (${id}, ${roleId});
  `)

export const signToken = (claims: Record<string, unknown> = {}, secret = 'test-secret') =>
  sign(
    {
      id: OWNER_ID,
      iss: 'issuer',
      aud: 'audience',
      exp: Math.floor(Date.now() / 1000) + 60,
      ...claims,
    },
    secret,
    'HS256',
  )

type RequestOptions = {
  method?: string
  body?: object
  /** 以指定使用者登入；省略時為匿名訪客。 */
  userId?: number
}

export const sendRequest = async <E extends Env>(
  app: Hono<E>,
  db: TestDb,
  path: string,
  { method = 'GET', body, userId }: RequestOptions = {},
) => {
  const headers = new Headers({ 'Content-Type': 'application/json' })
  if (userId !== undefined) {
    headers.set('Cookie', `portfolio_auth=${await signToken({ id: userId })}`)
  }
  return app.request(path, { method, headers, body: body && JSON.stringify(body) }, createTestEnv(db))
}

// Auth 服務，封裝登入流程的商業邏輯與 JWT 簽發。
import { sign } from 'hono/jwt'
import type { D1Database } from '@cloudflare/workers-types'
import { verifyPassword } from '../../utils/crypto'

// 設定鎖定規則 (可以寫在環境變數或 config 裡)
const MAX_FAILED_ATTEMPTS = 5;        // 同一來源對同一帳號允許連續錯誤 5 次
const LOCKOUT_DURATION_SECONDS = 900; // 鎖定 15 分鐘 (900秒)

interface JwtConfig {
  secret: string
  issuer: string
  audience: string
}

interface LoginAttempt {
  email: string
  password: string
  source: string
}

/**
 * 認證模組 Service 層。
 *
 * 負責登入流程的核心邏輯：查詢帳號、驗證密碼、建立 JWT，並處理登入鎖定防護。
 * 鎖定以「帳號 + 來源」計算，避免他人故意輸錯密碼把帳號擁有者鎖在外面。
 */
export const loginUserService = async (
  db: D1Database,
  jwt: JwtConfig,
  { email, password, source }: LoginAttempt
): Promise<{ token: string; maxAge: number }> => {
  // 1. 查詢帳號
  const { results } = await db.prepare(
    'SELECT * FROM users WHERE email = ? AND is_active = 1'
  ).bind(email).all()

  if (results.length === 0) {
    throw new Error('AUTH_FAILED')
  }

  const user = results[0] as any
  const nowTimestamp = Math.floor(Date.now() / 1000)

  // 2. 檢查「此帳號 + 此來源」是否處於鎖定狀態，其他來源的失敗不影響這裡
  const attempt = await db.prepare(
    'SELECT failed_count, expires_at FROM login_attempts WHERE user_id = ? AND source = ? AND expires_at > ?'
  ).bind(user.id, source, nowTimestamp).first<{ failed_count: number; expires_at: number }>()

  if (attempt && attempt.failed_count >= MAX_FAILED_ATTEMPTS) {
    const remainMinutes = Math.ceil((attempt.expires_at - nowTimestamp) / 60)
    // 拋出帶有剩餘時間的錯誤
    throw new Error(`ACCOUNT_LOCKED:${remainMinutes}`)
  }

  // 3. 驗證密碼
  const isValid = await verifyPassword(password, user.password_hash as string)

  if (!isValid) {
    // 先清掉過期紀錄（到期即重新計數），再由資料庫累加，避免並行請求漏算
    const [, updated] = await db.batch<{ failed_count: number }>([
      db.prepare('DELETE FROM login_attempts WHERE expires_at <= ?').bind(nowTimestamp),
      db.prepare(`
        INSERT INTO login_attempts (user_id, source, failed_count, expires_at)
        VALUES (?, ?, 1, ?)
        ON CONFLICT (user_id, source) DO UPDATE SET
          failed_count = failed_count + 1,
          expires_at = excluded.expires_at
        RETURNING failed_count
      `).bind(user.id, source, nowTimestamp + LOCKOUT_DURATION_SECONDS),
    ])

    // 若剛好觸發鎖定，回傳鎖定錯誤；否則回傳一般驗證失敗
    if (updated.results[0].failed_count >= MAX_FAILED_ATTEMPTS) {
      throw new Error(`ACCOUNT_LOCKED:${Math.ceil(LOCKOUT_DURATION_SECONDS / 60)}`)
    }
    throw new Error('AUTH_FAILED')
  }

  // 4. 密碼正確：登入成功，清除此來源的失敗紀錄
  if (attempt) {
    await db.prepare(
      'DELETE FROM login_attempts WHERE user_id = ? AND source = ?'
    ).bind(user.id, source).run()
  }

  // 5. 簽發 JWT
  const nowMs = Date.now()
  const nowSec = Math.floor(nowMs / 1000)
  const twTimeMs = nowMs + (8 * 60 * 60 * 1000)
  const twDate = new Date(twTimeMs)
  twDate.setUTCHours(24, 0, 0, 0)
  
  const exp = Math.floor((twDate.getTime() - (8 * 60 * 60 * 1000)) / 1000)
  const maxAge = Math.max(exp - nowSec, 1) // 確保至少大於 0 秒

  const payload = {
    iss: jwt.issuer,
    aud: jwt.audience,
    iat: nowSec,
    nbf: nowSec,
    jti: crypto.randomUUID(),
    exp,
    id: Number(user.id),
    email: user.email,
  }

  const token = await sign(payload, jwt.secret, 'HS256')
  return { token, maxAge }
}
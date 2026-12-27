import type { D1Database, D1PreparedStatement } from '@cloudflare/workers-types'
import type { Context } from 'hono'
import { PERMISSIONS } from '../constants/permissions'
import type { AuthUser } from '../types'
import { logger } from './logger'
import { fail } from './response'

// 同時具備這些權限才能管理帳號與角色，也才有能力把權限加回來
const ADMIN_PERMISSIONS = [PERMISSIONS.USERS_WRITE, PERMISSIONS.ROLES_WRITE]

// 檢查不通過時會出現在 SQLite 的錯誤訊息裡，用來和其他資料庫錯誤區分
const ADMIN_REQUIRED = 'ADMIN_REQUIRED'

class AdminRequiredError extends Error {
  constructor() {
    super('無法執行：這會移除你自己或最後一位管理員的管理權限')
  }
}

/**
 * 不通過時刻意讓 json_extract 讀取無效路徑而出錯；D1 的 batch 是單一交易，會因此全部還原。
 */
const adminCheckStmt = (db: D1Database, actor: AuthUser) => {
  const actorIsAdmin = ADMIN_PERMISSIONS.every((permission) => actor.permissions.includes(permission))

  return db.prepare(`
    WITH admins AS (
      SELECT u.id
      FROM users u
      JOIN user_roles ur ON ur.user_id = u.id
      JOIN role_permissions rp ON rp.role_id = ur.role_id
      JOIN permissions p ON p.id = rp.permission_id
      WHERE u.is_active = 1 AND p.action IN (${ADMIN_PERMISSIONS.map(() => '?').join(', ')})
      GROUP BY u.id
      HAVING COUNT(DISTINCT p.action) = ${ADMIN_PERMISSIONS.length}
    )
    SELECT json_extract('{}', CASE
      WHEN NOT EXISTS (SELECT 1 FROM admins) THEN '${ADMIN_REQUIRED}'
      WHEN ? = 1 AND NOT EXISTS (SELECT 1 FROM admins WHERE id = ?) THEN '${ADMIN_REQUIRED}'
      ELSE '$'
    END)
  `).bind(...ADMIN_PERMISSIONS, actorIsAdmin ? 1 : 0, actor.id)
}

/**
 * 執行會影響帳號或角色的變更；如果執行後沒有啟用中的管理員，
 * 或操作者失去自己的管理權限，就全部還原並拋出 AdminRequiredError。
 */
export const batchKeepingAdmin = async (
  db: D1Database,
  actor: AuthUser,
  statements: D1PreparedStatement[]
) => {
  try {
    return await db.batch([...statements, adminCheckStmt(db, actor)])
  } catch (error) {
    if (error instanceof Error && error.message.includes(ADMIN_REQUIRED)) throw new AdminRequiredError()
    throw error
  }
}

/**
 * 帳號與角色變更失敗時的共用回應：違反管理員保護回傳 409，其餘記錄後回傳 500。
 */
export const failAdminChange = (c: Context, source: string, error: unknown, message: string) => {
  if (error instanceof AdminRequiredError) return fail(c, 409, 'CONFLICT', error.message)

  logger.error(source, error)
  return fail(c, 500, 'INTERNAL_ERROR', message)
}

// Users 控制器，負責接收使用者管理相關的 HTTP 請求並輸出標準化回應。
import { Context } from 'hono'
import { getAllUsersService, getUserByIdService, createUserService, updateUserService, deleteUserService } from './users.service'
import type { AppEnv } from '../../types'
import { failAdminChange } from '../../utils/adminGuard'
import { logger } from '../../utils/logger'
import { fail, ok, created } from '../../utils/response'
import { parseJsonBody } from '../../utils/parseJsonBody'

/**
 * 處理讀取使用者列表的 HTTP 請求與回應。
 */
export const getUsersController = async (c: Context<AppEnv>) => {
  try {
    const formattedUsers = await getAllUsersService(c.env.DB)
    return ok(c, { data: formattedUsers })
  } catch (error: unknown) {
    logger.error('getUsersController', error)
    return fail(c, 500, 'INTERNAL_ERROR', '獲取使用者失敗')
  }
}

/**
 * 處理讀取單一使用者的 HTTP 請求與回應。
 */
export const getUserController = async (c: Context<AppEnv>) => {
  const userId = c.req.param('id')
  if (!userId) {
    return fail(c, 400, 'BAD_REQUEST', '請提供使用者 ID')
  }

  try {
    const user = await getUserByIdService(c.env.DB, userId)
    if (!user) {
      return fail(c, 404, 'NOT_FOUND', '找不到對應的使用者')
    }
    return ok(c, { data: user })
  } catch (error: unknown) {
    logger.error('getUserController', error)
    return fail(c, 500, 'INTERNAL_ERROR', '獲取使用者失敗')
  }
}

/**
 * 處理建立使用者與角色指派的 HTTP 請求與回應。
 */
export const createUserController = async (c: Context<AppEnv>) => {
  const body = await parseJsonBody<{ email?: string; password?: string; isActive?: number; roleIds?: number[] }>(c)
  if (!body) {
    return fail(c, 400, 'BAD_REQUEST', '請提供有效的 JSON 請求內容')
  }

  if (typeof body.email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email) ||
    typeof body.password !== 'string' || body.password.length < 8 ||
    typeof body.isActive !== 'number' || ![0, 1].includes(body.isActive) ||
    (body.roleIds !== undefined && (!Array.isArray(body.roleIds) || body.roleIds.some(id => !Number.isInteger(id) || id <= 0)))) {
    return fail(c, 400, 'BAD_REQUEST', '欄位格式錯誤：請提供有效電子郵件、至少 8 碼密碼、isActive 只能為 0 或 1，且 roleIds 需為正整數陣列')
  }

  try {
    await createUserService(c.env.DB, body.email, body.password, body.isActive, body.roleIds)
    return created(c, { message: '使用者建立與角色指派成功！' })
  } catch (error: any) {
    logger.error('createUserController', error)
    if (error.message === 'EMAIL_ALREADY_EXISTS') {
      return fail(c, 409, 'CONFLICT', '該信箱已被註冊')
    }
    return fail(c, 500, 'INTERNAL_ERROR', '系統錯誤')
  }
}

/**
 * 處理編輯使用者與角色指派的 HTTP 請求與回應。
 */
export const updateUserController = async (c: Context<AppEnv>) => {
  const userId = c.req.param('id')
  if (!userId) return fail(c, 400, 'BAD_REQUEST', '請提供使用者 ID')

  const body = await parseJsonBody<{ isActive?: number; password?: string; roleIds?: number[] }>(c)
  if (!body) {
    return fail(c, 400, 'BAD_REQUEST', '請提供有效的 JSON 請求內容')
  }

  if (typeof body.isActive !== 'number' || ![0, 1].includes(body.isActive) ||
    (body.password !== undefined && (typeof body.password !== 'string' || body.password.length < 8)) ||
    (body.roleIds !== undefined && (!Array.isArray(body.roleIds) || body.roleIds.some(id => !Number.isInteger(id) || id <= 0)))) {
    return fail(c, 400, 'BAD_REQUEST', '欄位格式錯誤：isActive 只能為 0 或 1，密碼至少 8 碼，roleIds 需為正整數陣列')
  }

  const actor = c.get('user')
  if (Number(userId) === actor.id && body.isActive === 0) {
    return fail(c, 409, 'CONFLICT', '不能停用自己目前登入的帳號')
  }

  try {
    const updated = await updateUserService(c.env.DB, actor, userId, {
      isActive: body.isActive,
      password: body.password,
      roleIds: body.roleIds,
    })
    if (!updated) {
      return fail(c, 404, 'NOT_FOUND', '找不到對應的使用者')
    }
    return ok(c, { message: '使用者與角色更新成功！' })
  } catch (error: unknown) {
    return failAdminChange(c, 'updateUserController', error, '更新失敗')
  }
}

/**
 * 處理移除使用者的 HTTP 請求與回應。
 */
export const deleteUserController = async (c: Context<AppEnv>) => {
  const userId = c.req.param('id')
  if (!userId) {
    return fail(c, 400, 'BAD_REQUEST', '請提供有效的使用者 ID')
  }

  const actor = c.get('user')
  if (Number(userId) === actor.id) {
    return fail(c, 409, 'CONFLICT', '不能刪除自己目前登入的帳號')
  }

  try {
    const deleted = await deleteUserService(c.env.DB, actor, userId)
    if (!deleted) {
      return fail(c, 404, 'NOT_FOUND', '找不到對應的使用者')
    }
    return ok(c, { message: '使用者已成功移除！' })
  } catch (error: unknown) {
    return failAdminChange(c, 'deleteUserController', error, '移除失敗')
  }
}

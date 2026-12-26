// Auth 控制器，負責將 HTTP 請求轉成登入與當前使用者資料的回應。
import { Context } from 'hono'
import { loginUserService } from './auth.service'
import type { AppEnv } from '../../types'
import { logger } from '../../utils/logger'
import { fail, ok } from '../../utils/response'
import { parseJsonBody } from '../../utils/parseJsonBody'
import { getLoginSource } from '../../utils/loginSource'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'

/**
 * 處理登入的 HTTP 請求與回應。
 */
export const loginController = async (c: Context<AppEnv>) => {
  const body = await parseJsonBody<{ email?: string; password?: string }>(c)
  if (!body) {
    return fail(c, 400, 'BAD_REQUEST', '請提供有效的 JSON 請求內容')
  }

  const { email, password } = body

  if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password.trim()) {
    return fail(c, 400, 'BAD_REQUEST', '請提供信箱與密碼')
  }

  try {
    const { token, maxAge } = await loginUserService(
      c.env.DB,
      { secret: c.env.JWT_SECRET, issuer: c.env.JWT_ISSUER, audience: c.env.JWT_AUDIENCE },
      { email, password, source: getLoginSource(c.req.header('cf-connecting-ip')) }
    )
    const isSecure = new URL(c.req.url).protocol === 'https:'
    const sameSite = isSecure ? 'None' : 'Lax'

    setCookie(c, 'portfolio_auth', token, {
      httpOnly: true,
      secure: isSecure,
      sameSite,
      path: '/',
      maxAge,
    })
    const csrfToken = crypto.randomUUID()
    setCookie(c, 'portfolio_csrf', csrfToken, {
      secure: isSecure,
      sameSite,
      path: '/',
      maxAge,
    })
    return ok(c, { message: '登入成功', data: { csrfToken } })
  } catch (error: any) {
    logger.error('loginController', error)
    if (error.message === 'AUTH_FAILED') {
      return fail(c, 401, 'UNAUTHORIZED', '帳號或密碼錯誤')
    }
    if (typeof error.message === 'string' && error.message.startsWith('ACCOUNT_LOCKED:')) {
      const remainMinutes = Number(error.message.split(':')[1])
      const message = Number.isFinite(remainMinutes)
        ? `登入失敗次數過多，請在 ${remainMinutes} 分鐘後再試`
        : '登入失敗次數過多，請稍後再試'
      return fail(c, 423, 'ACCOUNT_LOCKED', message)
    }
    return fail(c, 500, 'INTERNAL_ERROR', '系統錯誤，請稍後再試')
  }
}

export const logoutController = (c: Context<AppEnv>) => {
  const isSecure = new URL(c.req.url).protocol === 'https:'
  const sameSite = isSecure ? 'None' : 'Lax'
  const expiredCookieOptions = {
    path: '/',
    maxAge: 0,
    expires: new Date(0),
    secure: isSecure,
    sameSite,
  } as const

  deleteCookie(c, 'portfolio_auth', expiredCookieOptions)
  deleteCookie(c, 'portfolio_csrf', expiredCookieOptions)
  c.header('Clear-Site-Data', '"cookies"')
  return ok(c, { message: '已登出', data: null })
}

/**
 * 處理 /me 的 HTTP 請求與回應。
 */
export const getMeController = async (c: Context<AppEnv>) => {
  const user = c.get('user')
  const csrfToken = getCookie(c, 'portfolio_csrf')

  return ok(c, {
    data: {
      id: user.id,
      email: user.email,
      roles: user.roles,
      permissions: user.permissions,
      csrfToken,
    },
  })
}
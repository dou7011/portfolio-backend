import { beforeEach, describe, expect, it, vi } from 'vitest'
import rolesApp from '../modules/roles/roles.route'
import usersApp from '../modules/users/users.route'
import type { TestDb } from '../testing/createTestDb'
import { OWNER_ID, SUPER_ADMIN_ROLE, addUser, createSeededDb, sendRequest } from '../testing/testApi'

const CONTENT_EDITOR_ROLE = 3
const CUSTOM_ROLE = 9

describe('admin protection', () => {
  let db: TestDb

  const users = (userId: number, method: string, path: string, body?: object) =>
    sendRequest(usersApp, db, path, { userId, method, body })
  const roles = (method: string, path: string, body?: object) =>
    sendRequest(rolesApp, db, path, { userId: OWNER_ID, method, body })
  const count = (sql: string) => db.sqlite.prepare(`SELECT COUNT(*) AS n FROM ${sql}`).get().n
  const addUserWithPermission = (id: number, action: string) => {
    db.sqlite.exec(`
      INSERT INTO roles (id, name) VALUES (${CUSTOM_ROLE}, 'CUSTOM');
      INSERT INTO role_permissions (role_id, permission_id)
        SELECT ${CUSTOM_ROLE}, id FROM permissions WHERE action = '${action}';
    `)
    addUser(db, id, CUSTOM_ROLE)
  }

  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    db = createSeededDb()
  })

  it('does not let users delete their own account', async () => {
    addUser(db, 2, SUPER_ADMIN_ROLE)
    expect((await users(OWNER_ID, 'DELETE', '/1')).status).toBe(409)
    expect(count('users')).toBe(2)
  })

  it('does not let anyone disable their own account, admin or not', async () => {
    addUserWithPermission(2, 'users:write')
    expect((await users(OWNER_ID, 'PUT', '/1', { isActive: 0 })).status).toBe(409)
    expect((await users(2, 'PUT', '/2', { isActive: 0 })).status).toBe(409)
    expect(count('users WHERE is_active = 1')).toBe(2)
  })

  it('does not let an admin drop their own admin role, even when another admin exists', async () => {
    addUser(db, 2, SUPER_ADMIN_ROLE)
    const body = { isActive: 1, roleIds: [CONTENT_EDITOR_ROLE] }
    expect((await users(OWNER_ID, 'PUT', '/1', body)).status).toBe(409)
    expect(count(`user_roles WHERE user_id = 1 AND role_id = ${SUPER_ADMIN_ROLE}`)).toBe(1)
  })

  it.each([
    ['delete', 'users:delete', 'DELETE', undefined],
    ['disable', 'users:write', 'PUT', { isActive: 0 }],
  ])('does not let a non-admin %s the last admin', async (_name, permission, method, body) => {
    addUserWithPermission(2, permission)
    expect((await users(2, method, '/1', body)).status).toBe(409)
    expect(count('users WHERE id = 1 AND is_active = 1')).toBe(1)
  })

  it('does not let the admin role be emptied or deleted', async () => {
    const before = count(`role_permissions WHERE role_id = ${SUPER_ADMIN_ROLE}`)
    const body = { name: 'SUPER_ADMIN', permissionIds: [1] }
    expect((await roles('PUT', `/${SUPER_ADMIN_ROLE}`, body)).status).toBe(409)
    expect((await roles('DELETE', `/${SUPER_ADMIN_ROLE}`)).status).toBe(409)
    expect(count(`role_permissions WHERE role_id = ${SUPER_ADMIN_ROLE}`)).toBe(before)
  })

  it('reports other database errors as server errors', async () => {
    const body = { isActive: 1, roleIds: [SUPER_ADMIN_ROLE, 999] }
    expect((await users(OWNER_ID, 'PUT', '/1', body)).status).toBe(500)
    expect(count('user_roles WHERE user_id = 1')).toBe(1)
  })

  it('still allows ordinary changes', async () => {
    addUser(db, 2, SUPER_ADMIN_ROLE)
    addUser(db, 3, CONTENT_EDITOR_ROLE)
    const ownRoles = { isActive: 1, roleIds: [SUPER_ADMIN_ROLE, CONTENT_EDITOR_ROLE] }
    expect((await users(OWNER_ID, 'PUT', '/1', ownRoles)).status).toBe(200)
    expect((await users(OWNER_ID, 'PUT', '/3', { isActive: 0 })).status).toBe(200)
    expect((await users(OWNER_ID, 'DELETE', '/2')).status).toBe(200)
    expect((await users(OWNER_ID, 'DELETE', '/999')).status).toBe(404)
    expect((await roles('PUT', `/${CONTENT_EDITOR_ROLE}`, { name: 'EDITOR' })).status).toBe(200)
    expect((await roles('PUT', `/${CONTENT_EDITOR_ROLE}`, { name: 'SUPER_ADMIN' })).status).toBe(409)
    expect((await roles('DELETE', `/${CONTENT_EDITOR_ROLE}`)).status).toBe(200)
    expect(count('users')).toBe(2)
  })
})

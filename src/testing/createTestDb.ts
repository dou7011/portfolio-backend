// 專案未安裝 @types/node；僅測試使用 Node 內建模組，以 SQLite 模擬 D1
// @ts-ignore
import { readFileSync } from 'node:fs'
// @ts-ignore
import { DatabaseSync } from 'node:sqlite'

export const readSql = (path: string): string => readFileSync(path, 'utf8')

/**
 * 以 SQLite 執行真正的 schema 與 SQL，只模擬本專案用到的 D1 介面。
 */
export const createTestDb = () => {
  const sqlite = new DatabaseSync(':memory:')
  sqlite.exec(readSql('schema.sql'))

  const prepare = (sql: string, args: unknown[] = []) => {
    const all = () => ({ results: sqlite.prepare(sql).all(...args) })
    return {
      bind: (...values: unknown[]) => prepare(sql, values),
      allSync: all,
      all: async () => all(),
      first: async () => sqlite.prepare(sql).get(...args) ?? null,
      run: async () => sqlite.prepare(sql).run(...args),
    }
  }

  // 與 D1 相同：整批在同一個交易內依序執行，任一語句出錯就全部還原
  const batch = async (statements: ReturnType<typeof prepare>[]) => {
    sqlite.exec('BEGIN')
    try {
      const results = statements.map((statement) => statement.allSync())
      sqlite.exec('COMMIT')
      return results
    } catch (error) {
      sqlite.exec('ROLLBACK')
      throw error
    }
  }

  return { sqlite, binding: { prepare, batch } }
}

export type TestDb = ReturnType<typeof createTestDb>

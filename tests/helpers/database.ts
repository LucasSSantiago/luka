import testUtils from '@adonisjs/core/services/test_utils'
import db from '@adonisjs/lucid/services/db'
import type { SqliteConfig } from '@adonisjs/lucid/types/database'

export async function setupTestDatabase(connectionName: string) {
  const previousConnection = db.primaryConnectionName
  const connection: SqliteConfig = {
    client: 'better-sqlite3',
    connection: { filename: ':memory:' },
    pool: { min: 1, max: 1 },
    useNullAsDefault: true,
    migrations: { paths: ['database/migrations'], naturalSort: true },
    schemaGeneration: { enabled: false },
  }
  db.config.connections[connectionName] = connection
  db.manager.add(connectionName, connection)
  db.primaryConnectionName = connectionName

  const cleanup = async () => {
    db.primaryConnectionName = previousConnection
    await db.manager.release(connectionName)
    delete db.config.connections[connectionName]
  }

  try {
    await testUtils.db(connectionName).migrate()
  } catch (error) {
    await cleanup()
    throw error
  }

  return cleanup
}

import type { Express } from 'express'
import { readConfig, type ServerConfig } from '../../src/config'
import { createApp } from '../../src/createApp'
import { openDatabase, type Database } from '../../src/db'
import { runMigrations } from '../../src/migrator'

export const ADMIN_TOKEN = 'test-admin-token-0123456789abcdef0123'

export interface TestApp {
  app: Express
  db: Database
  config: ServerConfig
}

/**
 * A fresh app on a fresh database: in-memory SQLite, or with TEST_DB_DIALECT=mysql the MySQL
 * database named by DB_* (all its tables are dropped first).
 */
export async function createTestApp(overrides: Partial<ServerConfig> = {}): Promise<TestApp> {
  const mysql = process.env.TEST_DB_DIALECT === 'mysql'
  const base = readConfig({
    ...process.env,
    NODE_ENV: 'test',
    DB_DIALECT: mysql ? 'mysql' : 'sqlite',
    ADMIN_TOKEN,
  })
  const config: ServerConfig = { ...base, staticDir: '', rateLimitScale: 100, ...overrides }
  const db = openDatabase(config)
  if (mysql) await db.sequelize.getQueryInterface().dropAllTables()
  await runMigrations(db.sequelize)
  return { app: createApp(db, config), db, config }
}

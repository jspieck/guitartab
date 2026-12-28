import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { configProblems, readConfig } from '../src/config'
import { currentLogFile, installLogger, tailLog } from '../src/logger'
import { migrationStatus } from '../src/migrator'
import { pruneOldRows } from '../src/retention'
import { createTestApp, type TestApp } from './helpers/testApp'

const DAY_MS = 24 * 60 * 60 * 1000

describe('retention', () => {
  let t: TestApp
  beforeAll(async () => {
    t = await createTestApp()
  })
  afterAll(() => t.db.sequelize.close())

  it('deletes reports after 30 days and feedback after 365', async () => {
    const now = Date.now()
    const at = (days: number) => new Date(now - days * DAY_MS)
    const base = {
      message: 'm',
      stack: '',
      source: 'other',
      appVersion: '1',
      layout: '',
      userAgent: '',
      fingerprint: 'f',
    }
    await t.db.ErrorReport.bulkCreate([
      { ...base, createdAt: at(31) },
      { ...base, createdAt: at(29) },
    ])
    await t.db.Feedback.bulkCreate([
      { message: 'old', contact: '', mood: '', appVersion: '1', createdAt: at(366) },
      { message: 'new', contact: '', mood: '', appVersion: '1', createdAt: at(31) },
    ])
    expect(await pruneOldRows(t.db, t.config, now)).toEqual({ reports: 1, feedback: 1, accounts: 0 })
    expect(await t.db.ErrorReport.count()).toBe(1)
    expect((await t.db.Feedback.findAll({ raw: true })).map((row) => row.message)).toEqual(['new'])
  })

  it('records the applied migrations', async () => {
    expect(await migrationStatus(t.db.sequelize)).toEqual({
      applied: [
        '20261206-01-reports-and-feedback',
        '20261213-01-accounts-and-library',
        '20261213-02-shares',
        '20261228-01-usage-counts',
      ],
      pending: [],
    })
  })
})

describe('config', () => {
  it('uses MySQL outside tests and reads every DB_* variable', () => {
    const config = readConfig({
      NODE_ENV: 'production',
      DB_HOST: 'db',
      DB_PORT: '3307',
      DB_NAME: 'n',
      DB_USER: 'u',
      DB_PASSWORD: 'p',
    })
    expect(config.db).toMatchObject({
      dialect: 'mysql',
      host: 'db',
      port: 3307,
      name: 'n',
      user: 'u',
      password: 'p',
    })
    expect(config.migrateOnStart).toBe(true)
    expect(config.reportRetentionDays).toBe(30)
  })

  it('refuses a production start without DB_USER or with a short ADMIN_TOKEN', () => {
    const env = { NODE_ENV: 'production', ADMIN_TOKEN: 'short' }
    expect(configProblems(readConfig(env), env)).toEqual([
      'DB_USER is not set',
      'ADMIN_TOKEN is shorter than 32 characters',
    ])
  })

  it('DB_MIGRATE_ON_START=false turns migrations on start off', () => {
    expect(readConfig({ DB_MIGRATE_ON_START: 'false' }).migrateOnStart).toBe(false)
  })
})

describe('static files', () => {
  it('serves the built app when STATIC_DIR is set, with the cache rules of .htaccess', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'serenetab-static-'))
    fs.mkdirSync(path.join(dir, 'assets'))
    fs.writeFileSync(path.join(dir, 'index.html'), '<div id="app"></div>')
    fs.writeFileSync(path.join(dir, 'assets', 'index-abc.js'), 'export {}')
    const t = await createTestApp({ staticDir: dir })
    try {
      const page = await request(t.app).get('/')
      expect(page.status).toBe(200)
      expect(page.headers['cache-control']).toBe('no-cache')
      const asset = await request(t.app).get('/assets/index-abc.js')
      expect(asset.headers['cache-control']).toContain('immutable')
      expect((await request(t.app).get('/api/health')).status).toBe(200)
    } finally {
      await t.db.sequelize.close()
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('logger', () => {
  it('writes console output to the file, rotates it and tails it', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'serenetab-log-'))
    const file = path.join(dir, 'app.log')
    const originals = { log: console.log, info: console.info, warn: console.warn, error: console.error }
    const quiet = () => {}
    Object.assign(console, { log: quiet, info: quiet, warn: quiet, error: quiet })
    try {
      installLogger(
        { NODE_ENV: 'production', LOG_FILE: file, LOG_MAX_BYTES: '300' },
        { handleCrashes: false },
      )
      for (let i = 0; i < 12; i++) console.info(`line ${i}`)
      console.error('last one')
      expect(currentLogFile()).toBe(file)
      expect(fs.existsSync(`${file}.1`)).toBe(true)
      expect(tailLog(2)).toMatch(/INFO +line 11\n.*ERROR last one$/)
    } finally {
      Object.assign(console, originals)
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
})

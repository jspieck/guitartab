import request from 'supertest'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { REPORT_LIMITS } from '../../src/types/backendApi'
import { withTimeout } from '../src/http'
import { reportFingerprint } from '../src/routes/public'
import { ADMIN_TOKEN, createTestApp, type TestApp } from './helpers/testApp'

let t: TestApp

const report = (overrides: Record<string, unknown> = {}) => ({
  message: 'Cannot read properties of undefined',
  stack:
    'TypeError: Cannot read properties of undefined\n    at play (https://x/assets/editor-core-AbCd1234.js:1:200)',
  source: 'window',
  appVersion: '0.0.0+abc1234',
  layout: 'desktop',
  ...overrides,
})

beforeAll(async () => {
  t = await createTestApp()
})

afterAll(() => t.db.sequelize.close())

beforeEach(async () => {
  await t.db.ErrorReport.destroy({ where: {} })
  await t.db.Feedback.destroy({ where: {} })
})

describe('GET /api/health', () => {
  it('reports ok, version and uptime with a reachable database', async () => {
    const res = await request(t.app).get('/api/health')
    expect(res.status).toBe(200)
    expect(res.body).toMatchObject({ status: 'ok', db: 'ok', version: '0.0.0+dev' })
    expect(typeof res.body.uptime).toBe('number')
    expect(res.headers['cache-control']).toBe('no-store')
  })

  it('answers 503 when the database fails', async () => {
    const query = vi.spyOn(t.db.sequelize, 'query').mockRejectedValueOnce(new Error('down'))
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await request(t.app).get('/api/health')
    expect(res.status).toBe(503)
    expect(res.body).toMatchObject({ status: 'error', db: 'error' })
    query.mockRestore()
    error.mockRestore()
  })

  it('gives up on a hanging database after the timeout', async () => {
    vi.useFakeTimers()
    try {
      const hanging = withTimeout(new Promise(() => {}), 3000)
      const outcome = expect(hanging).rejects.toThrow('timeout')
      await vi.advanceTimersByTimeAsync(3000)
      await outcome
    } finally {
      vi.useRealTimers()
    }
  })

  it('sends security headers but no X-Powered-By', async () => {
    const res = await request(t.app).get('/api/health')
    expect(res.headers['x-powered-by']).toBeUndefined()
    expect(res.headers['x-content-type-options']).toBe('nosniff')
    expect(res.headers['content-security-policy']).toContain("default-src 'none'")
  })
})

describe('POST /api/reports', () => {
  it('stores a report with the user agent and a fingerprint', async () => {
    const res = await request(t.app).post('/api/reports').set('User-Agent', 'TestBrowser/1.0').send(report())
    expect(res.status).toBe(204)
    const rows = await t.db.ErrorReport.findAll({ raw: true })
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      message: report().message,
      source: 'window',
      layout: 'desktop',
      userAgent: 'TestBrowser/1.0',
    })
    expect(rows[0].fingerprint).toMatch(/^[0-9a-f]{40}$/)
  })

  it('accepts a report without stack, source and layout', async () => {
    const res = await request(t.app).post('/api/reports').send({ message: 'x', appVersion: '1' })
    expect(res.status).toBe(204)
    expect(await t.db.ErrorReport.findOne({ raw: true })).toMatchObject({
      stack: '',
      source: 'other',
      layout: '',
    })
  })

  it.each([
    ['no message', { message: undefined }],
    ['an empty message', { message: '  ' }],
    ['no version', { appVersion: undefined }],
    ['an unknown source', { source: 'server' }],
    ['a field it does not know (song data)', { song: 'x' }],
    ['a message over the limit', { message: 'x'.repeat(REPORT_LIMITS.message + 1) }],
    ['a stack over the limit', { stack: 'x'.repeat(REPORT_LIMITS.stack + 1) }],
  ])('rejects %s with 400', async (_name, overrides) => {
    const res = await request(t.app).post('/api/reports').send(report(overrides))
    expect(res.status).toBe(400)
    expect(res.body).toEqual({ code: 'VALIDATION_INVALID' })
    expect(await t.db.ErrorReport.count()).toBe(0)
  })

  it('rejects a body over 16 KB with 413 and malformed JSON with 400', async () => {
    const big = await request(t.app)
      .post('/api/reports')
      .send(report({ stack: 'x'.repeat(20_000) }))
    expect(big.status).toBe(413)
    expect(big.body).toEqual({ code: 'PAYLOAD_TOO_LARGE' })
    const broken = await request(t.app)
      .post('/api/reports')
      .set('Content-Type', 'application/json')
      .send('{"message":')
    expect(broken.status).toBe(400)
    expect(broken.body).toEqual({ code: 'VALIDATION_INVALID' })
  })
})

describe('POST /api/reports limits', () => {
  it('drops reports above the daily cap', async () => {
    const capped = await createTestApp({ reportsPerDayMax: 2 })
    try {
      for (let i = 0; i < 2; i++)
        expect((await request(capped.app).post('/api/reports').send(report())).status).toBe(204)
      const res = await request(capped.app).post('/api/reports').send(report())
      expect(res.status).toBe(429)
    } finally {
      await capped.db.sequelize.close()
    }
  })

  it('limits one IP to 20 reports per 10 minutes', async () => {
    const own = await createTestApp()
    try {
      const statuses: number[] = []
      for (let i = 0; i < 21; i++) {
        statuses.push(
          (await request(own.app).post('/api/reports').set('X-Forwarded-For', '203.0.113.9').send(report()))
            .status,
        )
      }
      expect(statuses.slice(0, 20).every((status) => status === 204)).toBe(true)
      expect(statuses[20]).toBe(429)
      // Another client is not affected.
      expect(
        (await request(own.app).post('/api/reports').set('X-Forwarded-For', '203.0.113.10').send(report()))
          .status,
      ).toBe(204)
    } finally {
      await own.db.sequelize.close()
    }
  })
})

describe('reportFingerprint', () => {
  it('ignores line numbers and chunk hashes, but not the message', () => {
    const a = reportFingerprint(
      'boom',
      'Error: boom\n    at f (https://x/assets/editor-core-AbCd1234.js:1:200)',
    )
    const b = reportFingerprint(
      'boom',
      'Error: boom\n    at f (https://x/assets/editor-core-ZyXw9876.js:7:31)',
    )
    const c = reportFingerprint(
      'bang',
      'Error: bang\n    at f (https://x/assets/editor-core-AbCd1234.js:1:200)',
    )
    expect(a).toBe(b)
    expect(a).not.toBe(c)
  })
})

describe('POST /api/feedback', () => {
  it('stores a message with contact and mood', async () => {
    const res = await request(t.app)
      .post('/api/feedback')
      .send({ message: 'Love the tab view', contact: 'me@example.org', mood: 'happy', appVersion: '1' })
    expect(res.status).toBe(204)
    expect(await t.db.Feedback.findOne({ raw: true })).toMatchObject({
      message: 'Love the tab view',
      contact: 'me@example.org',
      mood: 'happy',
    })
  })

  it('rejects an empty message or an unknown mood', async () => {
    expect((await request(t.app).post('/api/feedback').send({ message: '', appVersion: '1' })).status).toBe(
      400,
    )
    expect(
      (await request(t.app).post('/api/feedback').send({ message: 'x', mood: 'angry', appVersion: '1' }))
        .status,
    ).toBe(400)
  })

  it('limits one IP to 5 messages per hour', async () => {
    const own = await createTestApp()
    try {
      const send = () => request(own.app).post('/api/feedback').send({ message: 'hi', appVersion: '1' })
      for (let i = 0; i < 5; i++) expect((await send()).status).toBe(204)
      const res = await send()
      expect(res.status).toBe(429)
      expect(res.headers['retry-after']).toBeDefined()
    } finally {
      await own.db.sequelize.close()
    }
  })
})

describe('admin endpoints', () => {
  const auth = { Authorization: `Bearer ${ADMIN_TOKEN}` }

  it('need the token', async () => {
    expect((await request(t.app).get('/api/admin/reports')).status).toBe(401)
    expect((await request(t.app).get('/api/admin/reports').set('Authorization', 'Bearer wrong')).status).toBe(
      401,
    )
  })

  it('do not exist without ADMIN_TOKEN', async () => {
    const without = await createTestApp({ adminToken: '' })
    try {
      expect((await request(without.app).get('/api/admin/reports').set(auth)).status).toBe(404)
    } finally {
      await without.db.sequelize.close()
    }
  })

  it('group reports by fingerprint, most frequent first', async () => {
    await request(t.app).post('/api/reports').send(report())
    await request(t.app).post('/api/reports').send(report())
    await request(t.app)
      .post('/api/reports')
      .send(report({ message: 'other' }))
    const res = await request(t.app).get('/api/admin/reports').set(auth)
    expect(res.status).toBe(200)
    expect(res.body.map((group: { count: number }) => group.count)).toEqual([2, 1])
    expect(res.body[0].example.message).toBe(report().message)
  })

  it('list feedback and answer the log as text', async () => {
    await request(t.app).post('/api/feedback').send({ message: 'hello', appVersion: '1' })
    const feedback = await request(t.app).get('/api/admin/feedback').set(auth)
    expect(feedback.body.map((row: { message: string }) => row.message)).toEqual(['hello'])
    const logs = await request(t.app).get('/api/admin/logs').set(auth)
    expect(logs.status).toBe(200)
    expect(logs.headers['content-type']).toMatch(/^text\/plain/)
  })
})

it('answers unknown API paths with a JSON 404', async () => {
  const res = await request(t.app).get('/api/nothing')
  expect(res.status).toBe(404)
  expect(res.body).toEqual({ code: 'NOT_FOUND' })
})

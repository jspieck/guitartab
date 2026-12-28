import request from 'supertest'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { USAGE_EVENTS } from '../../src/types/backendApi'
import { pruneOldRows } from '../src/retention'
import { countUsage, usageByMonth } from '../src/usage'
import { ADMIN_TOKEN, createTestApp, type TestApp } from './helpers/testApp'

/** Usage totals (Big win 36). */

let t: TestApp

beforeAll(async () => {
  t = await createTestApp()
})
afterAll(() => t.db.sequelize.close())
beforeEach(() => t.db.UsageCount.destroy({ where: {} }))

const send = (body: object) => request(t.app).post('/api/usage').send(body)

describe('POST /api/usage', () => {
  it('adds to the totals of the day, each name once per request', async () => {
    expect((await send({ events: ['start', 'phone'] })).status).toBe(204)
    expect((await send({ events: ['start', 'start'] })).status).toBe(204)
    const rows = await t.db.UsageCount.findAll({ raw: true, order: ['name'] })
    expect(rows.map(({ name, count }) => [name, count])).toEqual([
      ['phone', 1],
      ['start', 2],
    ])
  })

  it('stores a day, a name and a number, nothing else', async () => {
    await send({ events: ['start'] }).set('User-Agent', 'TestBrowser/1.0')
    const row = await t.db.UsageCount.findOne({ raw: true })
    expect(Object.keys(row ?? {}).sort()).toEqual(['count', 'day', 'name'])
    expect(row?.day).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it.each([
    ['an unknown name', { events: ['my-song-title'] }],
    ['no events', { events: [] }],
    ['extra fields', { events: ['start'], user: 'x' }],
    ['too many events', { events: [...USAGE_EVENTS, 'start'] }],
  ])('rejects %s', async (_name, body) => {
    expect((await send(body)).status).toBe(400)
    expect(await t.db.UsageCount.count()).toBe(0)
  })

  it('loses no count when several first events of a day arrive together', async () => {
    await Promise.all(Array.from({ length: 8 }, () => countUsage(t.db, ['play'])))
    expect((await t.db.UsageCount.findOne({ raw: true }))?.count).toBe(8)
  })
})

describe('usage by month', () => {
  const now = Date.UTC(2026, 11, 31, 12)

  it('sums the days of each month, newest first, back to the first month asked for', async () => {
    await t.db.UsageCount.bulkCreate([
      { day: '2026-12-30', name: 'start', count: 5 },
      { day: '2026-12-01', name: 'start', count: 2 },
      { day: '2026-11-01', name: 'jam', count: 1 },
      { day: '2026-10-31', name: 'jam', count: 9 },
    ])
    expect(await usageByMonth(t.db, 2, now)).toEqual([
      { month: '2026-12', counts: { start: 7 } },
      { month: '2026-11', counts: { jam: 1 } },
    ])
  })

  it('is only for the site owner', async () => {
    expect((await request(t.app).get('/api/admin/usage')).status).toBe(401)
    await send({ events: ['start'] })
    const res = await request(t.app).get('/api/admin/usage').set('Authorization', `Bearer ${ADMIN_TOKEN}`)
    expect(res.status).toBe(200)
    expect(res.body[0].counts).toEqual({ start: 1 })
  })

  it('is deleted after 25 months', async () => {
    await t.db.UsageCount.bulkCreate([
      { day: '2024-10-01', name: 'start', count: 1 },
      { day: '2024-12-31', name: 'start', count: 1 },
    ])
    await pruneOldRows(t.db, t.config, now)
    expect((await t.db.UsageCount.findAll({ raw: true })).map((row) => row.day)).toEqual(['2024-12-31'])
  })
})

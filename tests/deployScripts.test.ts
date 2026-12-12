import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { planRetiredAssets } from '../scripts/deploy/keep-old-assets.mjs'
import {
  REQUIRED_HEADERS,
  assetProblems,
  headerProblems,
  healthProblems,
} from '../scripts/deploy/live-smoke.mjs'
import { htaccessContentSecurityPolicy } from '../vite.config'

const DAY = 24 * 60 * 60 * 1000
const htaccess = readFileSync('public/.htaccess', 'utf8')

describe('keeping the files of earlier deploys (Big win 33)', () => {
  const now = new Date('2026-11-14T12:00:00Z')

  it('keeps files the new build dropped and dates them', () => {
    const plan = planRetiredAssets({
      previousFiles: ['index-old.js', 'shared-1.js', 'Modal-old.css'],
      currentFiles: ['index-new.js', 'shared-1.js'],
      previousRecord: {},
      now,
      maxAgeDays: 30,
    })
    expect(plan.keep).toEqual(['Modal-old.css', 'index-old.js'])
    expect(plan.record).toEqual({ 'Modal-old.css': now.toISOString(), 'index-old.js': now.toISOString() })
    expect(plan.dropped).toEqual([])
  })

  it('carries the first retirement date over and drops files older than the limit', () => {
    const plan = planRetiredAssets({
      previousFiles: ['a.js', 'b.js', 'c.js', 'back.js'],
      currentFiles: ['c.js', 'back.js'],
      previousRecord: {
        'a.js': new Date(now.getTime() - 31 * DAY).toISOString(),
        'b.js': new Date(now.getTime() - 29 * DAY).toISOString(),
        // In the build again (a rollback): current, no record.
        'back.js': new Date(now.getTime() - 5 * DAY).toISOString(),
      },
      now,
      maxAgeDays: 30,
    })
    expect(plan.keep).toEqual(['b.js'])
    expect(plan.dropped).toEqual(['a.js'])
    expect(plan.record).toEqual({ 'b.js': new Date(now.getTime() - 29 * DAY).toISOString() })
  })
})

describe('the live smoke test checks the backend (Big win 47)', () => {
  const ok = { status: 'ok', db: 'ok', version: '0.0.0+abc1234' }

  it('accepts a static site without a backend unless one is required', () => {
    expect(healthProblems(404, null, { required: false })).toEqual({ problems: [], present: false })
    expect(healthProblems(404, null, { required: true }).problems).toHaveLength(1)
  })

  it('fails on a database error and on an old server version', () => {
    expect(healthProblems(200, ok, { required: true, expectedVersion: '0.0.0+abc1234' }).problems).toEqual([])
    expect(
      healthProblems(503, { ...ok, status: 'error', db: 'error' }, { required: false }).problems[0],
    ).toMatch(/503/)
    expect(healthProblems(200, ok, { required: true, expectedVersion: '0.0.0+def5678' }).problems[0]).toMatch(
      /not restarted/,
    )
  })
})

describe('the live smoke test and .htaccess agree', () => {
  /** The headers .htaccess sets on every answer, as the live site would send them. */
  const htaccessHeaders = () => {
    const headers = new Headers({ 'cache-control': 'no-cache' })
    for (const [, name, value] of htaccess.matchAll(/Header always set ([\w-]+) "([^"]+)"/g))
      headers.set(name, value)
    return headers
  }

  it('.htaccess sets every header the smoke test requires', () => {
    expect(headerProblems(htaccessHeaders(), { https: true })).toEqual([])
    for (const name of Object.keys(REQUIRED_HEADERS)) expect(htaccessHeaders().has(name)).toBe(true)
  })

  it('reports missing headers, HSTS and caching', () => {
    const problems = headerProblems(new Headers(), { https: true })
    expect(problems).toContain('header x-content-type-options missing')
    expect(problems).toContain('no Content-Security-Policy (or -Report-Only) header')
    expect(problems.some((problem) => problem.startsWith('Strict-Transport-Security'))).toBe(true)
    expect(problems).toContain('start page is not served no-cache')
    expect(
      headerProblems(new Headers(), { https: false }).some((problem) => problem.startsWith('Strict')),
    ).toBe(false)
  })

  it('checks build files for 200 and immutable caching', () => {
    const answer = (status: number, cache: string) => ({
      status,
      headers: new Headers({ 'cache-control': cache }),
    })
    expect(assetProblems('assets/a.js', answer(200, 'public, max-age=31536000, immutable'))).toEqual([])
    expect(assetProblems('assets/a.js', answer(404, ''))).toEqual(['assets/a.js: 404'])
    expect(assetProblems('assets/a.js', answer(200, 'max-age=60'))).toEqual([
      'assets/a.js: not cached as immutable',
    ])
  })

  it('vite preview enforces the CSP of .htaccess, which allows what the app needs', () => {
    const csp = htaccessContentSecurityPolicy(htaccess)
    expect(htaccess).toContain(`"${csp}"`)
    // The playback timer is a blob: worker, the Ogg decoder fallback is WASM; no inline scripts.
    expect(csp).toMatch(/worker-src[^;]*blob:/)
    expect(csp).toMatch(/script-src 'self' 'wasm-unsafe-eval';/)
    expect(() => htaccessContentSecurityPolicy('# nothing')).toThrow()
  })
})

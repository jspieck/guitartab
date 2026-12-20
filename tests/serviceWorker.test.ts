import { describe, expect, it } from 'vitest'
import {
  appCacheName,
  parseRange,
  partialHeaders,
  precacheList,
  PUBLIC_PRECACHE,
  routeOf,
  staleCaches,
} from '../site/serviceWorker/core'
import { buildServiceWorker, serviceWorkerSource } from '../site/serviceWorker/plugin'

const ORIGIN = 'https://serenetab.example'
const route = (path: string, mode = 'cors', method = 'GET', origin = ORIGIN) =>
  routeOf(new URL(path, origin), ORIGIN, method, mode)

describe('service worker routes (Big win 22)', () => {
  it('serves the editor page network first, with any query', () => {
    expect(route('/', 'navigate')).toBe('app')
    expect(route('/index.html', 'navigate')).toBe('app')
    expect(route('/?layout=compact', 'navigate')).toBe('app')
    expect(route('/getting-started.html', 'navigate')).toBe('page')
  })

  it('leaves the API, share pages, version polling, other sites and non-GET alone', () => {
    expect(route('/api/songs')).toBe('pass')
    expect(route('/s/abc123', 'navigate')).toBe('pass')
    expect(route('/version.json')).toBe('pass')
    expect(route('/sw.js')).toBe('pass')
    expect(route('/account.html', 'navigate')).toBe('pass')
    expect(route('/assets/a.js', 'cors', 'POST')).toBe('pass')
    expect(routeOf(new URL('https://cdn.example/x.js'), ORIGIN, 'GET', 'cors')).toBe('pass')
  })

  it('stores the hashed SoundFont, never the SF2, and build files cache first', () => {
    expect(route('/audio/GeneralUser-GS.6472519c.sf3')).toBe('soundfont')
    expect(route('/audio/GeneralUser-GS.sf2')).toBe('pass')
    expect(route('/audio/MuseScore_General.sf3')).toBe('pass')
    expect(route('/assets/editor-core-f0fa5a9a.js')).toBe('immutable')
    expect(route('/examples/bach.mid')).toBe('fresh')
    expect(route('/favicon.svg')).toBe('fresh')
  })
})

describe('range requests from the stored SoundFont', () => {
  it('parses one byte range, open ranges and suffixes', () => {
    expect(parseRange('bytes=0-99', 1000)).toEqual({ start: 0, end: 99 })
    expect(parseRange('bytes=900-', 1000)).toEqual({ start: 900, end: 999 })
    expect(parseRange('bytes=-100', 1000)).toEqual({ start: 900, end: 999 })
    expect(parseRange('bytes=950-2000', 1000)).toEqual({ start: 950, end: 999 })
  })

  it('refuses what it cannot satisfy', () => {
    expect(parseRange('bytes=1000-', 1000)).toBeNull()
    expect(parseRange('bytes=5-2', 1000)).toBeNull()
    expect(parseRange('bytes=-', 1000)).toBeNull()
    expect(parseRange('items=0-1', 1000)).toBeNull()
    expect(parseRange('bytes=0-1,4-5', 1000)).toBeNull()
  })

  it('answers with Content-Range and the slice length', () => {
    expect(partialHeaders({ start: 7770708, end: 7993955 }, 7993956)).toMatchObject({
      'Content-Range': 'bytes 7770708-7993955/7993956',
      'Content-Length': '223248',
    })
  })
})

describe('precache and versions', () => {
  it('lists the page, the public files and every build file but maps and the account page', () => {
    const list = precacheList(
      [
        'index.html',
        'assets/index-1.js',
        'assets/index-1.js.map',
        'assets/account-2.js',
        'version.json',
        'sw.js',
      ],
      PUBLIC_PRECACHE,
    )
    expect(list[0]).toBe('/')
    expect(list).toContain('/assets/index-1.js')
    expect(list).toContain('/manifest.webmanifest')
    expect(list).not.toContain('/assets/index-1.js.map')
    expect(list).not.toContain('/assets/account-2.js')
    expect(list).not.toContain('/version.json')
  })

  it('drops older app caches and keeps the SoundFont', () => {
    const current = appCacheName('1.0.0+bbbbbbb')
    expect(
      staleCaches(['serenetab-app-1.0.0+aaaaaaa', current, 'serenetab-soundfont', 'other'], current),
    ).toEqual(['serenetab-app-1.0.0+aaaaaaa'])
  })

  it('builds sw.js as one classic script with the version and file list', async () => {
    expect(serviceWorkerSource()).not.toMatch(/^\s*(import|export) /m)
    const code = await buildServiceWorker('1.0.0+abcdef1', ['/', '/assets/a-1.js'])
    expect(code).toContain('1.0.0+abcdef1')
    expect(code).toContain('/assets/a-1.js')
    // parses as a classic script (no module syntax)
    expect(() => new Function(code)).not.toThrow()
  })
})

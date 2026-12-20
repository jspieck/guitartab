/**
 * The service worker's decisions (Big win 22), pure so Vitest can check them; `worker.ts` does
 * the caching. Both are bundled into `dist/sw.js` by `site/serviceWorker/plugin.ts`.
 */

/** Cache names start with this; the app cache adds the build's version. */
export const CACHE_PREFIX = 'serenetab-'
export const SOUNDFONT_CACHE = `${CACHE_PREFIX}soundfont`
export const appCacheName = (version: string): string => `${CACHE_PREFIX}app-${version}`

/**
 * How a request is answered:
 * - `app`: the editor's page (`/`, `/index.html`, any query): network first, the cached page offline
 * - `page`: another HTML page (help, legal): network first, the cached copy offline
 * - `soundfont`: the hashed SF3, from the cache when it is there (range requests sliced from it)
 * - `immutable`: hashed build files: cache first
 * - `fresh`: other same-origin files: network first, cache fallback
 * - `pass`: not touched (other origins, the API, share pages, version polling, the big SF2)
 */
export type Route = 'app' | 'page' | 'soundfont' | 'immutable' | 'fresh' | 'pass'

const PASS_PATHS = ['/version.json', '/assets.json', '/sw.js', '/admin.html', '/account.html']
const HASHED_SOUNDFONT = /^\/audio\/[^/]+\.[0-9a-f]{8}\.sf3$/

export function routeOf(url: URL, origin: string, method: string, mode: string): Route {
  if (method !== 'GET' || url.origin !== origin) return 'pass'
  const path = url.pathname
  if (path.startsWith('/api/') || path.startsWith('/s/') || PASS_PATHS.includes(path)) return 'pass'
  if (mode === 'navigate') {
    if (path === '/' || path === '/index.html') return 'app'
    return path.endsWith('.html') ? 'page' : 'pass'
  }
  if (HASHED_SOUNDFONT.test(path)) return 'soundfont'
  // the SF2 fallback (32 MB) and anything else in /audio/: never stored
  if (path.startsWith('/audio/')) return 'pass'
  if (path.startsWith('/assets/')) return 'immutable'
  return 'fresh'
}

/** An inclusive byte range of a file of `total` bytes. */
export interface ByteRange {
  start: number
  end: number
}

/**
 * Parses a `Range: bytes=…` header (one range; the SoundFont stream asks for one at a time).
 * Null when it can't be satisfied (→ 416).
 */
export function parseRange(header: string, total: number): ByteRange | null {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim())
  if (!match || total <= 0 || (match[1] === '' && match[2] === '')) return null
  if (match[1] === '') {
    // suffix: the last n bytes
    const length = Math.min(Number(match[2]), total)
    return length > 0 ? { start: total - length, end: total - 1 } : null
  }
  const start = Number(match[1])
  const end = match[2] === '' ? total - 1 : Math.min(Number(match[2]), total - 1)
  return start <= end ? { start, end } : null
}

/** Headers of a 206 answer for `range` of a file of `total` bytes. */
export function partialHeaders(range: ByteRange, total: number): Record<string, string> {
  return {
    'Content-Range': `bytes ${range.start}-${range.end}/${total}`,
    'Content-Length': String(range.end - range.start + 1),
    'Content-Type': 'application/octet-stream',
    'Accept-Ranges': 'bytes',
  }
}

/** Old app caches to delete when a new version takes over (the SoundFont cache stays). */
export function staleCaches(names: readonly string[], current: string): string[] {
  return names.filter((name) => name.startsWith(`${CACHE_PREFIX}app-`) && name !== current)
}

/** Public files the app needs offline besides the build's own (`assets/`). */
export const PUBLIC_PRECACHE = [
  'favicon.svg',
  'manifest.webmanifest',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'legal.css',
]

/**
 * What the worker stores on install: the editor's page and every file of the build (the lazy
 * chunks too, so dialogs and importers open offline), root-relative. Source maps and the account
 * page's own files are left out.
 */
export function precacheList(bundleFiles: readonly string[], publicFiles: readonly string[]): string[] {
  const assets = bundleFiles
    .filter((name) => name.startsWith('assets/') && !name.endsWith('.map'))
    .filter((name) => !/^assets\/account-[^/]*$/.test(name))
    .sort()
  return ['/', ...publicFiles.map((name) => `/${name}`), ...assets.map((name) => `/${name}`)]
}

/** Messages between the page (`services/offline/serviceWorkerClient.ts`) and the worker. */
export type WorkerRequest =
  { type: 'status'; soundFont?: string } | { type: 'cache-soundfont'; url: string; bytes: number }

export interface WorkerStatus {
  version: string
  /** the app's files are stored (the install finished) */
  app: boolean
  /** the asked SoundFont is stored whole */
  soundFont: boolean
}

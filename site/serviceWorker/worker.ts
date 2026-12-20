import {
  appCacheName,
  parseRange,
  partialHeaders,
  routeOf,
  SOUNDFONT_CACHE,
  staleCaches,
  type WorkerRequest,
  type WorkerStatus,
} from './core'

/**
 * The service worker (Big win 22), bundled into `dist/sw.js` by `plugin.ts` with the build's
 * version and file list. It makes the editor open and play offline:
 * - install: stores the editor's page and every build file in `serenetab-app-<version>`
 * - activate: takes over at once and deletes older app caches (hashed files of an older tab
 *   that are no longer cached still come from the server, which keeps them 30 days)
 * - the page is always asked from the network first, so a deploy shows up on the next load as
 *   before; the cached copy answers only offline (or after 5 s without an answer)
 * - the SoundFont is stored whole once the page asks (`cache-soundfont`, after the instruments
 *   loaded), and the stream's range requests are then answered from it
 *
 * Written against small local types: the WebWorker lib can't be mixed with the DOM lib that
 * the rest of `site/` sees.
 */

declare const __SW_VERSION__: string
declare const __SW_PRECACHE__: string[]

interface ExtendableEvent extends Event {
  waitUntil(promise: Promise<unknown>): void
}
interface FetchEvent extends ExtendableEvent {
  request: Request
  respondWith(response: Promise<Response> | Response): void
}
interface MessageEventLike extends ExtendableEvent {
  data: WorkerRequest
  ports: readonly MessagePort[]
}
interface WorkerScope {
  location: Location
  addEventListener(type: 'install' | 'activate', listener: (event: ExtendableEvent) => void): void
  addEventListener(type: 'fetch', listener: (event: FetchEvent) => void): void
  addEventListener(type: 'message', listener: (event: MessageEventLike) => void): void
  skipWaiting(): Promise<void>
  clients: { claim(): Promise<void> }
}

const scope = self as unknown as WorkerScope
const APP_CACHE = appCacheName(__SW_VERSION__)
const PAGE_TIMEOUT_MS = 5000

scope.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(APP_CACHE)
      // past the HTTP cache: index.html must be the one that names these files
      .then((cache) => cache.addAll(__SW_PRECACHE__.map((url) => new Request(url, { cache: 'reload' }))))
      .then(() => scope.skipWaiting()),
  )
})

scope.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(staleCaches(names, APP_CACHE).map((name) => caches.delete(name))))
      .then(() => scope.clients.claim()),
  )
})

scope.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  switch (routeOf(url, scope.location.origin, request.method, request.mode)) {
    case 'app':
      event.respondWith(networkFirst(request, '/'))
      return
    case 'page':
      event.respondWith(networkFirst(request, url.pathname))
      return
    case 'soundfont':
      event.respondWith(soundFont(request, url.pathname))
      return
    case 'immutable':
      event.respondWith(cacheFirst(request))
      return
    case 'fresh':
      event.respondWith(networkFirst(request, url.pathname + url.search))
      return
    default:
  }
})

/** The network's answer (stored under `key`), else the stored copy, else the network's error. */
async function networkFirst(request: Request, key: string): Promise<Response> {
  const cache = await caches.open(APP_CACHE)
  try {
    const response = await withTimeout(fetch(request), request.mode === 'navigate' ? PAGE_TIMEOUT_MS : 0)
    // a redirected answer can't stand in for a navigation later
    if (response.ok && response.type === 'basic' && !response.redirected)
      await cache.put(key, response.clone())
    return response
  } catch (error) {
    const stored = (await cache.match(key)) ?? (await caches.match(key, { ignoreSearch: true }))
    if (stored) return stored
    throw error
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  if (ms <= 0) return promise
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms)
    promise.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (error) => {
        clearTimeout(timer)
        reject(error)
      },
    )
  })
}

async function cacheFirst(request: Request): Promise<Response> {
  const stored = await caches.match(request)
  if (stored) return stored
  const response = await fetch(request)
  if (response.ok && response.type === 'basic') {
    const cache = await caches.open(APP_CACHE)
    await cache.put(request, response.clone())
  }
  return response
}

async function soundFont(request: Request, path: string): Promise<Response> {
  const stored = await (await caches.open(SOUNDFONT_CACHE)).match(path)
  if (!stored) return fetch(request)
  const header = request.headers.get('Range')
  if (header == null) return stored
  const blob = await stored.blob()
  const range = parseRange(header, blob.size)
  if (range == null)
    return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${blob.size}` } })
  return new Response(blob.slice(range.start, range.end + 1), {
    status: 206,
    headers: partialHeaders(range, blob.size),
  })
}

/** Stores the whole SoundFont (and only that one: an older hashed file is dropped). */
async function storeSoundFont(url: string, bytes: number): Promise<boolean> {
  const path = new URL(url, scope.location.origin).pathname
  const cache = await caches.open(SOUNDFONT_CACHE)
  if (await cache.match(path)) return true
  const response = await fetch(path, { cache: 'no-store' })
  if (!response.ok || response.status !== 200) return false
  const blob = await response.blob()
  if (blob.size !== bytes) return false
  for (const old of await cache.keys()) await cache.delete(old)
  await cache.put(path, new Response(blob, { headers: { 'Content-Type': 'application/octet-stream' } }))
  return true
}

async function status(soundFontUrl?: string): Promise<WorkerStatus> {
  const app = await caches.has(APP_CACHE)
  let stored = false
  if (soundFontUrl) {
    const path = new URL(soundFontUrl, scope.location.origin).pathname
    stored = (await (await caches.open(SOUNDFONT_CACHE)).match(path)) != null
  }
  return { version: __SW_VERSION__, app, soundFont: stored }
}

scope.addEventListener('message', (event) => {
  const message = event.data
  const port = event.ports[0]
  if (!port || typeof message !== 'object' || message == null) return
  const reply = (work: Promise<WorkerStatus>) =>
    work.then(
      (answer) => port.postMessage(answer),
      () => port.postMessage({ version: __SW_VERSION__, app: false, soundFont: false }),
    )
  if (message.type === 'status') event.waitUntil(reply(status(message.soundFont)))
  if (message.type === 'cache-soundfont')
    event.waitUntil(reply(storeSoundFont(message.url, message.bytes).then(() => status(message.url))))
})

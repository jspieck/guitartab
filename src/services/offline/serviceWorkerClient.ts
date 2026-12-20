import { watch } from 'vue'
import { offlineState } from '../../stores/offlineState'
import { soundFontState } from '../../stores/soundFontState'
import { showNotification } from '../../stores/notificationState'

/**
 * The page's side of offline support (Big win 22; the worker is `site/serviceWorker/`):
 * registers `sw.js` once the editor and its instruments are up, asks the worker to keep the
 * SoundFont, and follows the connection for the footer and a banner.
 *
 * Production builds only: the dev server (and every e2e test on it) has no service worker,
 * so a cached file can never hide a hot reload. `?nosw` skips it in a build too.
 */

/** The worker's messages (as in site/serviceWorker/core.ts, which lives outside the app's tsconfig). */
type WorkerRequest =
  { type: 'status'; soundFont?: string } | { type: 'cache-soundfont'; url: string; bytes: number }
interface WorkerStatus {
  version: string
  app: boolean
  soundFont: boolean
}

const SOUNDFONT: { url: string; bytes: number } | null =
  typeof __SOUND_FONT_MANIFEST__ === 'undefined' || __SOUND_FONT_MANIFEST__ == null
    ? null
    : {
        url: `${import.meta.env.BASE_URL}audio/${__SOUND_FONT_MANIFEST__.soundFont}`,
        bytes: __SOUND_FONT_MANIFEST__.bytes,
      }

export function canUseServiceWorker(
  env: { prod: boolean; search: string } = { prod: import.meta.env.PROD, search: location.search },
): boolean {
  return (
    env.prod &&
    typeof navigator !== 'undefined' &&
    'serviceWorker' in navigator &&
    globalThis.isSecureContext === true &&
    !new URLSearchParams(env.search).has('nosw')
  )
}

/** Sends `message` to the worker and waits for its answer (null after `timeoutMs`). */
function ask(worker: ServiceWorker, message: WorkerRequest, timeoutMs: number): Promise<WorkerStatus | null> {
  return new Promise((resolve) => {
    const channel = new MessageChannel()
    const timer = setTimeout(() => resolve(null), timeoutMs)
    channel.port1.onmessage = (event: MessageEvent<WorkerStatus>) => {
      clearTimeout(timer)
      resolve(event.data)
    }
    worker.postMessage(message, [channel.port2])
  })
}

/** Resolves once the instruments settled (loaded or failed), so the cache doesn't compete with them. */
function soundFontSettled(): Promise<void> {
  const settled = () => soundFontState.status !== 'loading'
  if (settled()) return Promise.resolve()
  return new Promise((resolve) => {
    const stop = watch(settled, (done) => {
      if (!done) return
      stop()
      resolve()
    })
  })
}

function whenIdle(): Promise<void> {
  return new Promise((resolve) => {
    if ('requestIdleCallback' in window) window.requestIdleCallback(() => resolve(), { timeout: 5000 })
    else setTimeout(resolve, 1000)
  })
}

function savesData(): boolean {
  return (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true
}

async function keepSoundFont(worker: ServiceWorker): Promise<void> {
  // the whole SF3 is stored only where it was streamed (the SF2 fallback is 32 MB)
  if (SOUNDFONT == null || !soundFontState.streaming || soundFontState.status !== 'ready' || savesData())
    return
  const status = await ask(worker, { type: 'cache-soundfont', ...SOUNDFONT }, 10 * 60_000)
  offlineState.soundFont = status?.soundFont === true
}

/** Registers the worker; the footer then says "Offline ready". */
export async function registerServiceWorker(): Promise<void> {
  if (!canUseServiceWorker()) return
  await soundFontSettled()
  await whenIdle()
  await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`)
  const registration = await navigator.serviceWorker.ready
  const worker = registration.active
  if (worker == null) return
  const status = await ask(worker, { type: 'status', soundFont: SOUNDFONT?.url }, 10_000)
  offlineState.app = status?.app === true
  offlineState.soundFont = status?.soundFont === true
  if (!offlineState.soundFont) await keepSoundFont(worker)
}

/** Follows the connection; a banner says what still works when it goes. */
export function followConnection(): void {
  const update = () => {
    const online = navigator.onLine !== false
    if (online === offlineState.online) return
    offlineState.online = online
    if (online) return
    showNotification(
      offlineState.app
        ? "You're offline. Editing, playback and your drafts keep working in this browser."
        : "You're offline. Editing and drafts keep working; tools not opened yet need the connection.",
    )
  }
  window.addEventListener('online', update)
  window.addEventListener('offline', update)
  update()
}

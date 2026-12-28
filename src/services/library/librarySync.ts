import { toRaw } from 'vue'
import type { AccountUser, LibrarySongMeta } from '../../types/backendApi'
import { libraryState } from '../../stores/libraryState'
import { showNotification } from '../../stores/notificationState'
import {
  compressGtContent,
  hasSongContent,
  packGtText,
  serializeSongContent,
  unpackGtText,
  withPracticePart,
} from '../../utils/gtSerialization'
import { typedEventBus } from '../../utils/typedEventBus'
import {
  accountApi,
  base64ToBytes,
  bytesToBase64,
  deviceLabel,
  errorText,
  libraryApi,
} from '../backend/accountApi'
import { DIALOGS, openDialog } from '../dialogs/dialogs'
import { currentPracticeMemory } from '../practiceMemory'
import { confirmReplaceUnsavedSong, isSongDirty, markSongSaved } from '../songAutosave'
import { loadGtBytes } from '../songImport'
import { showUserError } from '../userNotifications'

/**
 * Offline-first sync of library songs (Big win 48), loaded lazily after startup when the build
 * has a backend.
 *
 * The editor's song stays the primary copy (autosave keeps drafts as before). When a library
 * song is open, every edit is queued in an outbox in localStorage (latest content per song) and
 * sent a few seconds later as a new version based on the version the editor had. Offline, the
 * outbox waits and is sent when the browser is online again, at the next start, or when the tab
 * comes back to the front. If the server has a newer version than the one the edits are based
 * on (edited on two devices), nothing is merged or overwritten: the edits are saved as a
 * separate copy, tagged, and the editor continues with that copy.
 */

const OUTBOX_KEY = 'serenetab_library_outbox'
const KNOWN_KEY = 'serenetab_library_known'
const PUSH_DELAY_MS = 3000
const RETRY_MS = 30_000
const NEWER_CHECK_MS = 60_000
const KNOWN_MAX = 100
export const CONFLICT_TAG = 'edited on two devices'

interface OutboxEntry {
  userId: string
  songId: string
  baseRevision: number
  title: string
  /** The .gt document, LZ-packed for Web Storage. */
  packed: string
  queuedAt: number
}

type Outbox = Record<string, OutboxEntry>

/** Song content hash → library song, so a song that comes back (reload, draft) is linked again. */
type Known = Record<string, { songId: string; revision: number; title: string; at: number }>

let started = false
let pushTimer: ReturnType<typeof setTimeout> | null = null
let retryTimer: ReturnType<typeof setTimeout> | null = null
let flushing: Promise<void> | null = null
let opening = false
/** The document last sent or loaded for the open song; equal content isn't sent again. */
let lastDocument: string | null = null
let lastNewerCheck = 0

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

function writeJson(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value))
    return true
  } catch (error) {
    console.warn(`[library] could not store ${key}:`, error)
    return false
  }
}

/** The outbox while the browser's storage is full or blocked: the edits are still sent. */
let unstoredOutbox: Outbox | null = null

function readOutbox(): Outbox {
  return unstoredOutbox ?? readJson<Outbox>(OUTBOX_KEY, {})
}

function writeOutbox(outbox: Outbox): void {
  unstoredOutbox = writeJson(OUTBOX_KEY, outbox) ? null : outbox
  const userId = libraryState.user?.id
  libraryState.pendingSongs = Object.values(outbox).filter((entry) => entry.userId === userId).length
}

/** FNV-1a over the song's text plus its length: enough to recognise the same song again. */
export function contentHash(text: string): string {
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return `${(hash >>> 0).toString(16)}-${text.length}`
}

function remember(content: string, open: { songId: string; revision: number; title: string }): void {
  const known = readJson<Known>(KNOWN_KEY, {})
  for (const [hash, entry] of Object.entries(known)) if (entry.songId === open.songId) delete known[hash]
  known[contentHash(content)] = { ...open, at: Date.now() }
  const entries = Object.entries(known)
    .sort((a, b) => b[1].at - a[1].at)
    .slice(0, KNOWN_MAX)
  writeJson(KNOWN_KEY, Object.fromEntries(entries))
}

function currentDocument(): string {
  return withPracticePart(serializeSongContent(), currentPracticeMemory())
}

function setOpen(
  song: Pick<LibrarySongMeta, 'id' | 'revision' | 'title'>,
  document = currentDocument(),
): void {
  libraryState.open = { songId: song.id, revision: song.revision, title: song.title }
  lastDocument = document
  remember(serializeSongContent(), libraryState.open)
}

// ---------------------------------------------------------------------------------------------
// Account

export async function refreshAccount(): Promise<AccountUser | null> {
  const [me, options] = await Promise.all([accountApi.me(), accountApi.options()])
  if (options.ok) libraryState.emailLinks = options.data.emailLinks
  if (me.ok) libraryState.user = me.data.user
  else if (me.code === 'UNAUTHORIZED') libraryState.user = null
  libraryState.checked = true
  writeOutbox(readOutbox())
  return libraryState.user
}

/** After any successful sign-in: send what waited for it. */
export function signedIn(user: AccountUser): void {
  libraryState.user = user
  libraryState.checked = true
  writeOutbox(readOutbox())
  void flushOutbox()
}

export async function signOut(): Promise<void> {
  await accountApi.logout()
  libraryState.user = null
  libraryState.open = null
  libraryState.status = 'idle'
  lastDocument = null
  writeOutbox(readOutbox())
}

// ---------------------------------------------------------------------------------------------
// Sending edits

function onSongChanged(): void {
  if (!libraryState.open || opening) return
  if (pushTimer) clearTimeout(pushTimer)
  libraryState.status = 'pending'
  pushTimer = setTimeout(() => {
    pushTimer = null
    void queueCurrentSong()
  }, PUSH_DELAY_MS)
}

/** Puts the open song's current content into the outbox and sends it. */
export async function queueCurrentSong(): Promise<void> {
  const open = libraryState.open
  const user = libraryState.user
  if (!open) return
  const document = currentDocument()
  if (document === lastDocument) {
    if (libraryState.status === 'pending') libraryState.status = 'saved'
    return
  }
  if (!user) {
    libraryState.status = 'signed-out'
    return
  }
  const outbox = readOutbox()
  const waiting = outbox[open.songId]
  outbox[open.songId] = {
    userId: user.id,
    songId: open.songId,
    // An entry still waiting keeps its base: the server hasn't seen any of these edits yet.
    baseRevision: waiting?.baseRevision ?? open.revision,
    title: open.title,
    packed: packGtText(document),
    queuedAt: Date.now(),
  }
  writeOutbox(outbox)
  await flushOutbox()
}

export function flushOutbox(): Promise<void> {
  flushing ??= sendOutbox().finally(() => {
    flushing = null
  })
  return flushing
}

function scheduleRetry(): void {
  if (retryTimer) return
  retryTimer = setTimeout(() => {
    retryTimer = null
    void flushOutbox()
  }, RETRY_MS)
}

function dropEntry(songId: string, packed: string): void {
  const outbox = readOutbox()
  if (outbox[songId]?.packed === packed) delete outbox[songId]
  writeOutbox(outbox)
}

/** The server saved `entry` as `song`: newer edits waiting for the same song build on it. */
function savedEntry(entry: OutboxEntry, song: LibrarySongMeta, document: string): void {
  const outbox = readOutbox()
  const waiting = outbox[entry.songId]
  if (waiting?.packed === entry.packed) delete outbox[entry.songId]
  else if (waiting) waiting.baseRevision = song.revision
  writeOutbox(outbox)
  const open = libraryState.open
  if (open?.songId === song.id) {
    open.revision = song.revision
    open.title = song.title
    libraryState.savedAt = Date.now()
    lastDocument = document
    remember(document.split('%%%').slice(0, 6).join('%%%'), open)
    // Saved in the library: the song is no longer "unsaved" (only if nothing changed meanwhile).
    if (currentDocument() === document && isSongDirty()) markSongSaved()
  }
}

async function sendOutbox(): Promise<void> {
  const user = libraryState.user
  if (!user) {
    if (Object.keys(readOutbox()).length && libraryState.open) libraryState.status = 'signed-out'
    return
  }
  // Read again after each one: an edit queued while a save was in flight waits in the outbox too.
  // (Every pass sends or drops its entry, or returns.)
  const nextEntry = () => Object.values(readOutbox()).find((entry) => entry.userId === user.id)
  for (let entry = nextEntry(); entry != null; entry = nextEntry()) {
    const document = unpackGtText(entry.packed)
    if (!document) {
      dropEntry(entry.songId, entry.packed)
      continue
    }
    libraryState.status = 'saving'
    const data = bytesToBase64(compressGtContent(document))
    const result = await libraryApi.update(entry.songId, data, entry.baseRevision, deviceLabel())
    if (result.ok) savedEntry(entry, result.data.song, document)
    else if (!(await handleSendFailure(entry, document, result))) return
  }
  if (libraryState.open) libraryState.status = 'saved'
}

/** What a failed send means; true when the outbox can go on with the next song. */
async function handleSendFailure(
  entry: OutboxEntry,
  document: string,
  result: Extract<Awaited<ReturnType<typeof libraryApi.update>>, { ok: false }>,
): Promise<boolean> {
  if (result.code === 'NETWORK' || result.code === 'RATE_LIMITED' || result.status >= 500) {
    libraryState.status = 'offline'
    scheduleRetry()
    return false
  }
  if (result.code === 'UNAUTHORIZED') {
    libraryState.user = null
    libraryState.status = 'signed-out'
    return false
  }
  if (result.code === 'CONFLICT' || result.code === 'NOT_FOUND')
    return saveAsCopy(entry, document, result.code)
  libraryState.status = 'error'
  showUserError(`"${entry.title}" couldn't be saved to your library: ${errorText(result.code)}`)
  // The quota may free up; a file the server refuses won't get better.
  if (result.code !== 'QUOTA_EXCEEDED') dropEntry(entry.songId, entry.packed)
  return false
}

/** Edited on two devices (or deleted on the other): keep both, as a separate copy. */
async function saveAsCopy(
  entry: OutboxEntry,
  document: string,
  reason: 'CONFLICT' | 'NOT_FOUND',
): Promise<boolean> {
  const original = await libraryApi.meta(entry.songId)
  const folder = original.ok ? original.data.song.folder : ''
  const result = await libraryApi.create(bytesToBase64(compressGtContent(document)), {
    folder,
    tags: reason === 'CONFLICT' ? [CONFLICT_TAG] : [],
    device: deviceLabel(),
  })
  if (!result.ok) {
    libraryState.status = result.code === 'NETWORK' ? 'offline' : 'error'
    if (result.code === 'NETWORK') scheduleRetry()
    else showUserError(`"${entry.title}" couldn't be saved to your library: ${errorText(result.code)}`)
    return false
  }
  const copy = result.data.song
  const outbox = readOutbox()
  const waiting = outbox[entry.songId]
  delete outbox[entry.songId]
  // Edited again meanwhile: that edit belongs to the copy.
  if (waiting != null && waiting.packed !== entry.packed)
    outbox[copy.id] = { ...waiting, songId: copy.id, baseRevision: copy.revision, title: copy.title }
  writeOutbox(outbox)
  if (libraryState.open?.songId === entry.songId) {
    setOpen(copy, document)
    libraryState.savedAt = Date.now()
  }
  showNotification(
    reason === 'CONFLICT'
      ? `"${entry.title}" was also changed on another device. Your version is saved as a separate copy; both are in your library.`
      : `"${entry.title}" was deleted on another device. Your edits are saved in your library as a new song.`,
    'info',
    { label: 'Library', run: () => void openDialog(DIALOGS.LIBRARY) },
  )
  return true
}

// ---------------------------------------------------------------------------------------------
// Opening, saving, newer versions

/** Opens a library song (or one of its versions) in the editor. Returns false if it didn't open. */
export async function openLibrarySong(songId: string, revision?: number): Promise<boolean> {
  const result = revision == null ? await libraryApi.get(songId) : await libraryApi.revision(songId, revision)
  if (!result.ok) {
    showUserError(`Couldn't open the song: ${errorText(result.code)}`)
    return false
  }
  const { song, data } = result.data
  if (!confirmReplaceUnsavedSong(song.title)) return false
  if (pushTimer) {
    // The last seconds of edits to the song that was open still wait for their timer.
    clearTimeout(pushTimer)
    pushTimer = null
    void queueCurrentSong()
  }
  opening = true
  try {
    loadGtBytes(base64ToBytes(data))
  } catch (error) {
    showUserError(`Couldn't open "${song.title}": ${error instanceof Error ? error.message : String(error)}`)
    return false
  } finally {
    opening = false
  }
  if (revision == null) {
    setOpen(song)
  } else {
    // An old version is shown, not linked: saving it over the newest would surprise.
    libraryState.open = null
    lastDocument = null
  }
  libraryState.status = revision == null ? 'saved' : 'idle'
  return true
}

/** Saves the editor's song as a new library song and links it. */
export async function saveCurrentSongToLibrary(
  folder = '',
  tags?: string[],
): Promise<LibrarySongMeta | null> {
  const document = currentDocument()
  libraryState.status = 'saving'
  const result = await libraryApi.create(bytesToBase64(compressGtContent(document)), {
    folder,
    tags,
    device: deviceLabel(),
  })
  if (!result.ok) {
    libraryState.status = 'error'
    showUserError(`Couldn't save to your library: ${errorText(result.code)}`)
    return null
  }
  setOpen(result.data.song, document)
  libraryState.status = 'saved'
  libraryState.savedAt = Date.now()
  if (currentDocument() === document && isSongDirty()) markSongSaved()
  showNotification(`Saved "${result.data.song.title}" to your library. Edits are saved there automatically.`)
  return result.data.song
}

/** Stops saving the open song to the library (the library copy stays). */
export function unlinkOpenSong(): void {
  libraryState.open = null
  libraryState.status = 'idle'
  lastDocument = null
}

/** A newer version on the server (saved on another device) is offered, never loaded by itself. */
export async function checkForNewerVersion(force = false): Promise<void> {
  const open = libraryState.open
  if (!open || !libraryState.user) return
  if (!force && Date.now() - lastNewerCheck < NEWER_CHECK_MS) return
  lastNewerCheck = Date.now()
  if (readOutbox()[open.songId]) return
  const result = await libraryApi.meta(open.songId)
  if (!result.ok || libraryState.open?.songId !== open.songId) return
  const song = result.data.song
  if (song.deletedAt) {
    unlinkOpenSong()
    showNotification(`"${song.title}" was deleted from your library on another device.`)
  } else if (song.revision > open.revision) {
    showNotification(`A newer version of "${song.title}" was saved on another device.`, 'info', {
      label: 'Load it',
      run: () => void openLibrarySong(song.id),
    })
  }
}

function onSongLoaded(): void {
  if (opening) return
  if (pushTimer) {
    clearTimeout(pushTimer)
    pushTimer = null
  }
  const content = serializeSongContent()
  const known = readJson<Known>(KNOWN_KEY, {})[contentHash(content)]
  if (known) {
    libraryState.open = { songId: known.songId, revision: known.revision, title: known.title }
    lastDocument = currentDocument()
    libraryState.status = 'saved'
    void checkForNewerVersion(true)
  } else {
    unlinkOpenSong()
  }
}

/** Whether the editor's song is the open library song's last saved content. */
export function openSongIsSaved(): boolean {
  return lastDocument != null && hasSongContent(lastDocument, serializeSongContent())
}

function onVisible(): void {
  if (document.visibilityState !== 'visible') return
  void flushOutbox()
  void checkForNewerVersion()
}

function onOnline(): void {
  void flushOutbox()
}

/** Called once after startup (App.vue) when the build has a backend. */
export async function startLibrarySync(): Promise<void> {
  if (started) return
  started = true
  typedEventBus.on('song-data-changed', onSongChanged)
  typedEventBus.on('song-loaded', onSongLoaded)
  window.addEventListener('online', onOnline)
  document.addEventListener('visibilitychange', onVisible)
  // Before the account check: a song restored across a reload is linked again.
  onSongLoaded()
  await refreshAccount()
  await flushOutbox()
  // `?library=<id>` (the account page's "Open in the editor").
  const params = new URLSearchParams(window.location.search)
  const songId = params.get('library')
  if (songId) {
    params.delete('library')
    const search = params.toString()
    history.replaceState(
      history.state,
      '',
      `${window.location.pathname}${search ? `?${search}` : ''}${window.location.hash}`,
    )
    if (libraryState.user) await openLibrarySong(songId)
    else void openDialog(DIALOGS.LIBRARY)
  }
}

/** Tests: forget everything. */
export function resetLibrarySyncForTests(): void {
  if (started) {
    typedEventBus.off('song-data-changed', onSongChanged)
    typedEventBus.off('song-loaded', onSongLoaded)
    window.removeEventListener('online', onOnline)
    document.removeEventListener('visibilitychange', onVisible)
  }
  started = false
  for (const timer of [pushTimer, retryTimer]) if (timer) clearTimeout(timer)
  pushTimer = retryTimer = null
  flushing = null
  unstoredOutbox = null
  opening = false
  lastDocument = null
  lastNewerCheck = 0
  Object.assign(toRaw(libraryState), {
    checked: false,
    user: null,
    open: null,
    status: 'idle',
    savedAt: 0,
    pendingSongs: 0,
  })
}

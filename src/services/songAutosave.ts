import { loadGtBytes } from './songImport'
import { undoHistory } from './editor/editCommands'
import Song from '../stores/song'
import {
  compressGtContent,
  decompressGtContent,
  hasSongContent,
  packGtText,
  serializeSongContent,
  unpackGtText,
  withPracticePart,
} from '../utils/gtSerialization'
import { currentPracticeMemory } from './practiceMemory'
import { typedEventBus } from '../utils/typedEventBus'

/**
 * Autosave, crash recovery and the unsaved-changes guard.
 *
 * - "Dirty" means the song content differs from the last clean point (load,
 *   new song, save), so re-renders, view toggles or undoing back to the saved
 *   state never count as unsaved changes.
 * - While dirty, a snapshot is written 3 s after the last edit (and immediately
 *   when the page is hidden). Duplicates are skipped; the newest 10 are kept.
 * - On startup, the newest snapshot taken after the last clean point is offered
 *   for recovery. All kept snapshots stay available as drafts.
 */

export interface AutosaveSnapshot {
  id: string
  savedAt: number
  title: string
  bytes: Uint8Array
}

export interface SnapshotStore {
  /** Gets ready to write: a draft made while the tab closes has no time to open a database. */
  prepare?(): Promise<unknown>
  put(snapshot: AutosaveSnapshot): Promise<void>
  /** Newest first. */
  list(): Promise<AutosaveSnapshot[]>
  delete(ids: string[]): Promise<void>
  clear(): Promise<void>
}

/** Remembers when the song was last clean, across page loads. */
export interface CleanMarker {
  get(): number
  set(time: number): void
}

const MAX_SNAPSHOTS = 10
const DEBOUNCE_MS = 3000
const DB_NAME = 'guitartab-autosave'
const STORE_NAME = 'snapshots'
const CLEAN_MARKER_KEY = 'guitartab:autosave:cleanAt'

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'))
  })
}

export function createIndexedDbSnapshotStore(): SnapshotStore {
  let dbPromise: Promise<IDBDatabase> | null = null
  const open = () => {
    dbPromise ??= new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1)
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(STORE_NAME)) {
          request.result.createObjectStore(STORE_NAME, { keyPath: 'id' })
        }
      }
      request.onsuccess = () => {
        // Closed by the browser (site data cleared, disk trouble): the next draft opens it again.
        request.result.onclose = () => (dbPromise = null)
        resolve(request.result)
      }
      request.onerror = () => {
        // Kept, one failure would switch autosave off until the next reload.
        dbPromise = null
        reject(request.error ?? new Error('Failed to open autosave database'))
      }
    })
    return dbPromise
  }
  const store = async (mode: IDBTransactionMode) =>
    (await open()).transaction(STORE_NAME, mode).objectStore(STORE_NAME)

  return {
    prepare: open,
    async put(snapshot) {
      const objectStore = await store('readwrite')
      const written = requestToPromise(objectStore.put(snapshot))
      // Commits without waiting for this page, which may be closing.
      objectStore.transaction.commit?.()
      await written
    },
    async list() {
      const records = (await requestToPromise((await store('readonly')).getAll())) as AutosaveSnapshot[]
      return records.sort((left, right) => right.savedAt - left.savedAt)
    },
    async delete(ids) {
      const objectStore = await store('readwrite')
      await Promise.all(ids.map((id) => requestToPromise(objectStore.delete(id))))
    },
    async clear() {
      await requestToPromise((await store('readwrite')).clear())
    },
  }
}

export function createMemorySnapshotStore(): SnapshotStore {
  let snapshots: AutosaveSnapshot[] = []
  return {
    async put(snapshot) {
      snapshots = [snapshot, ...snapshots.filter((existing) => existing.id !== snapshot.id)]
    },
    async list() {
      return [...snapshots].sort((left, right) => right.savedAt - left.savedAt)
    },
    async delete(ids) {
      snapshots = snapshots.filter((snapshot) => !ids.includes(snapshot.id))
    },
    async clear() {
      snapshots = []
    },
  }
}

function createLocalStorageCleanMarker(): CleanMarker {
  return {
    get() {
      try {
        return Number(localStorage.getItem(CLEAN_MARKER_KEY)) || 0
      } catch {
        return 0
      }
    },
    set(time) {
      try {
        localStorage.setItem(CLEAN_MARKER_KEY, String(time))
      } catch {
        // Private mode / blocked storage: recovery still works within the session.
      }
    },
  }
}

interface AutosaveDependencies {
  store: SnapshotStore
  cleanMarker: CleanMarker
  readContent: () => string
  readTitle: () => string
  now: () => number
  debounceMs: number
}

const defaults = (): AutosaveDependencies => ({
  store: createIndexedDbSnapshotStore(),
  cleanMarker: createLocalStorageCleanMarker(),
  readContent: serializeSongContent,
  readTitle: () => Song.songDescription?.title || 'Untitled',
  now: () => Date.now(),
  debounceMs: DEBOUNCE_MS,
})

let deps: AutosaveDependencies | null = null
const dependencies = () => (deps ??= defaults())

/** Content at the last clean point; null when the current song was never saved (e.g. a restored draft). */
let baseline: string | null = null
let lastSnapshotContent: string | null = null
let changeCounter = 0
let dirtyCache: { counter: number; dirty: boolean } | null = null
let debounceTimer: ReturnType<typeof setTimeout> | null = null
let snapshotCounter = 0
/** Clean marker as it was when this page session started (before any load or save). */
let startupCleanAt = 0

/** Swap storage, clock and content source (tests). Resets all state. */
export function configureAutosave(overrides: Partial<AutosaveDependencies> = {}): void {
  cancelPendingAutosave()
  deps = { ...defaults(), ...overrides }
  baseline = null
  lastSnapshotContent = null
  dirtyCache = null
  changeCounter = 0
  startupCleanAt = 0
  persistenceAsked = false
}

function cancelPendingAutosave(): void {
  if (debounceTimer) {
    clearTimeout(debounceTimer)
    debounceTimer = null
  }
}

export function isSongDirty(): boolean {
  if (dirtyCache?.counter === changeCounter) {
    return dirtyCache.dirty
  }
  const dirty = baseline == null || dependencies().readContent() !== baseline
  dirtyCache = { counter: changeCounter, dirty }
  return dirty
}

function setBaselineToCurrentSong(): void {
  cancelPendingAutosave()
  baseline = dependencies().readContent()
  changeCounter += 1
  dirtyCache = null
}

/** The song now matches a file (loaded, created or saved): nothing is unsaved. */
export function markSongSaved(): void {
  setBaselineToCurrentSong()
  dependencies().cleanMarker.set(dependencies().now())
}

/**
 * Asks before another song replaces one with unsaved changes. Loading clears the undo history,
 * so unlike other destructive edits this can't be offered as "Undo" afterwards. On yes the
 * edits are written to the drafts as well.
 */
export function confirmReplaceUnsavedSong(
  incoming: string,
  ask: (message: string) => boolean = (message) => window.confirm(message),
): boolean {
  if (!isSongDirty()) {
    return true
  }
  const message =
    `Open "${incoming}"? The current song has unsaved changes.\n\n` +
    'They stay available under "Recover drafts", but opening a song clears the undo history.'
  if (!ask(message)) {
    return false
  }
  void flushAutosave().catch(reportAutosaveError)
  return true
}

/** Write a snapshot now if there are unsaved changes not yet captured. */
export async function flushAutosave(): Promise<void> {
  cancelPendingAutosave()
  if (!isSongDirty()) {
    return
  }
  const { readContent, readTitle, store, now } = dependencies()
  const content = readContent()
  if (content === lastSnapshotContent) {
    return
  }
  autosaveHooks.beforeSnapshot?.(content)
  lastSnapshotContent = content
  snapshotCounter += 1
  const savedAt = now()
  const snapshot: AutosaveSnapshot = {
    id: `autosave-${savedAt}-${snapshotCounter}`,
    savedAt,
    title: readTitle(),
    // with the speed and loop, which restoring the draft brings back
    bytes: compressGtContent(withPracticePart(content, currentPracticeMemory())),
  }
  try {
    await store.put(snapshot)
  } catch (error) {
    // Not saved after all: the next flush must not skip this content as a duplicate.
    if (lastSnapshotContent === content) lastSnapshotContent = null
    throw error
  }
  const overflow = (await store.list()).slice(MAX_SNAPSHOTS)
  if (overflow.length > 0) {
    await store.delete(overflow.map((snapshot) => snapshot.id))
  }
  autosaveHooks.onSnapshot?.(content)
  keepDraftsStored()
}

/**
 * `onSnapshot`: set by the lazy tab sync (Big win 22), every song state written as a draft.
 * `beforeSnapshot`: set by the phone's recent songs; called at once, before another song loads.
 */
export const autosaveHooks: {
  onSnapshot?: (content: string) => void
  beforeSnapshot?: (content: string) => void
} = {}

let persistenceAsked = false

/**
 * After the first draft: asks the browser not to clear the site's storage when space runs low
 * (Big win 22). Chromium decides silently, Firefox asks the user once; a no once is final.
 */
function keepDraftsStored(storage: StorageManager | undefined = globalThis.navigator?.storage): void {
  if (persistenceAsked || !storage?.persist) return
  persistenceAsked = true
  void storage
    .persisted()
    .then((persisted) => persisted || storage.persist())
    .catch(() => {})
}

function reportAutosaveError(error: unknown): void {
  console.error('Autosave failed', error)
}

/** Song content may have changed: re-check dirtiness and autosave after a pause. */
export function scheduleAutosave(): void {
  changeCounter += 1
  cancelPendingAutosave()
  // (a failure shows when the draft is written, which tries again)
  void dependencies()
    .store.prepare?.()
    .catch(() => {})
  debounceTimer = setTimeout(() => {
    debounceTimer = null
    void flushAutosave().catch(reportAutosaveError)
  }, dependencies().debounceMs)
}

export async function listDrafts(): Promise<AutosaveSnapshot[]> {
  return dependencies().store.list()
}

/**
 * The draft to offer on startup: the newest snapshot taken after the song was
 * last clean in a previous session, unless it equals what is loaded now.
 */
export async function getRecoverableDraft(): Promise<AutosaveSnapshot | null> {
  const [latest] = await listDrafts()
  if (!latest || latest.savedAt <= startupCleanAt) {
    return null
  }
  const draft = decompressGtContent(latest.bytes)
  if (draft != null && hasSongContent(draft, dependencies().readContent())) {
    return null
  }
  return latest
}

/** Hide the startup offer without deleting anything (drafts stay listed). */
export function dismissRecoverableDraft(): void {
  dependencies().cleanMarker.set(dependencies().now())
}

/** Loads a draft; returns false (and leaves the current song as it was) when it can't be read. */
export function restoreAutosave(snapshot: Pick<AutosaveSnapshot, 'bytes'>): boolean {
  // Loading marks the song clean; a restored draft is not, so keep the marker
  // where it was and the draft stays recoverable after another crash.
  const cleanAt = dependencies().cleanMarker.get()
  try {
    loadGtBytes(snapshot.bytes)
  } catch (error) {
    console.error('Draft could not be restored', error)
    void import('./userNotifications').then(({ showUserError }) => {
      showUserError('This draft is damaged and could not be restored.')
    })
    return false
  }
  dependencies().cleanMarker.set(cleanAt)
  undoHistory.clear()
  // A restored draft is not saved anywhere yet: keep it dirty, but do not
  // snapshot the identical content again.
  baseline = null
  lastSnapshotContent = dependencies().readContent()
  changeCounter += 1
  dirtyCache = null
  typedEventBus.emit('song-data-changed')
  return true
}

/**
 * Loads a song that isn't the user's (a share link, Big win 49) without taking away the offer of
 * their own unsaved draft at the next start: the clean marker stays where it was.
 */
export function loadKeepingDraftOffer(load: () => void): void {
  const cleanAt = dependencies().cleanMarker.get()
  try {
    load()
  } finally {
    dependencies().cleanMarker.set(cleanAt)
  }
}

export async function discardAutosaves(): Promise<void> {
  lastSnapshotContent = null
  await dependencies().store.clear()
}

function handleBeforeUnload(event: BeforeUnloadEvent): void {
  if (!isSongDirty()) {
    return
  }
  // Capture the last edits even if the debounce has not fired yet.
  void flushAutosave().catch(reportAutosaveError)
  event.preventDefault()
  try {
    // Older browsers only show the prompt when returnValue is set.
    event.returnValue = ''
  } catch {
    // Read-only outside browsers; preventDefault() is enough.
  }
}

function handlePageHide(): void {
  if (debounceTimer) {
    void flushAutosave().catch(reportAutosaveError)
  }
}

/**
 * Start tracking. The song present at startup (empty or demo) is the clean
 * baseline; the persisted clean marker is read, not moved, so a draft from a
 * crashed session is still offered.
 */
export function setupAutosaveListeners(): void {
  startupCleanAt = dependencies().cleanMarker.get()
  if (baseline == null) {
    setBaselineToCurrentSong()
  }
  typedEventBus.on('song-data-changed', scheduleAutosave)
  window.addEventListener('beforeunload', handleBeforeUnload)
  window.addEventListener('pagehide', handlePageHide)
}

const ACROSS_RELOAD_KEY = 'guitartab:songAcrossReload'

/**
 * Reloads the page and brings the open song back as it was, saved or not, without the
 * leave-page question (for "A new version is available" and a chunk that failed to load,
 * Big win 33). Unsaved changes also go to the drafts first, in case the session storage is
 * full or blocked; then the reload asks as usual and the drafts offer them.
 */
export async function reloadKeepingSong(
  reload: () => void = () => window.location.reload(),
  storage: Storage = sessionStorage,
): Promise<void> {
  const dirty = isSongDirty()
  if (dirty) await flushAutosave().catch(reportAutosaveError)
  try {
    const song = packGtText(withPracticePart(dependencies().readContent(), currentPracticeMemory()))
    storage.setItem(ACROSS_RELOAD_KEY, JSON.stringify({ dirty, song }))
    window.removeEventListener('beforeunload', handleBeforeUnload)
  } catch {
    // Too big or blocked: fall back to the drafts.
  }
  reload()
}

/** After `reloadKeepingSong`: loads the song it carried (once). True when it did. */
export function restoreSongAcrossReload(storage: Storage = sessionStorage): boolean {
  let saved: { dirty?: boolean; song?: string } | null
  try {
    const raw = storage.getItem(ACROSS_RELOAD_KEY)
    storage.removeItem(ACROSS_RELOAD_KEY)
    saved = raw == null ? null : JSON.parse(raw)
  } catch {
    return false
  }
  const text = typeof saved?.song === 'string' ? unpackGtText(saved.song) : null
  if (text == null) return false
  const bytes = compressGtContent(text)
  // Unsaved changes stay unsaved; a saved song is loaded as clean as it was.
  if (saved?.dirty) return restoreAutosave({ bytes })
  try {
    loadGtBytes(bytes)
    return true
  } catch (error) {
    console.error('Song could not be brought back after the reload', error)
    return false
  }
}

export function teardownAutosaveListeners(): void {
  typedEventBus.off('song-data-changed', scheduleAutosave)
  window.removeEventListener('beforeunload', handleBeforeUnload)
  window.removeEventListener('pagehide', handlePageHide)
  cancelPendingAutosave()
}

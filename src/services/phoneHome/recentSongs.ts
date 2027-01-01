import { reactive, toRaw } from 'vue'
import { sharedSongState } from '../../stores/sharedSongState'
import type { MeasureMetaInfo } from '../../types/song'
import { compressGtContent, serializeSongContent, withPracticePart } from '../../utils/gtSerialization'
import { markerSections } from '../../utils/markerSections'
import { typedEventBus } from '../../utils/typedEventBus'
import { songKey } from '../offline/tabSync'
import { autosaveHooks, confirmReplaceUnsavedSong } from '../songAutosave'
import { loadGtBytes } from '../songImport'
import { showUserError } from '../userNotifications'

/**
 * The songs opened or written on this phone, for its start screen (`PhoneHome.vue`): each with
 * its last state, whether or not it was saved as a file. Kept in this browser only.
 */

/** What the list shows of a song, without the song itself. */
export interface RecentSong {
  id: string
  /** Hash of its content: the same file opened again is the same entry. */
  key: string
  usedAt: number
  title: string
  artist: string
  /** The tracks' names, each once. */
  tracks: string[]
  /** The first track's instrument, for the picture. */
  instrument?: string
  bars: number
  sections: { start: number; end: number; colour?: { red: number; green: number; blue: number } }[]
}

export interface RecentStore {
  /** In any order. */
  list(): Promise<RecentSong[]>
  read(id: string): Promise<Uint8Array | undefined>
  /** `bytes` is a .gt file; left out when only the entry changed. */
  write(entry: RecentSong, bytes?: Uint8Array): Promise<void>
  remove(ids: readonly string[]): Promise<void>
}

export const MAX_RECENT_SONGS = 50
/** After a change, or after a song opened: not while it is still being laid out. */
const SAVE_DELAY_MS = 2000

export const recentSongsState = reactive({
  /** Newest first. */
  songs: [] as RecentSong[],
  loaded: false,
})

// ---------- Storage ----------

const SONGS = 'songs'
const FILES = 'files'

function settled<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'))
  })
}

function finished(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error ?? new Error('IndexedDB transaction aborted'))
  })
}

function indexedDbStore(): RecentStore {
  let opened: Promise<IDBDatabase> | null = null
  const database = () => {
    opened ??= new Promise((resolve, reject) => {
      const request = indexedDB.open('guitartab-recent', 1)
      request.onupgradeneeded = () => {
        request.result.createObjectStore(SONGS, { keyPath: 'id' })
        request.result.createObjectStore(FILES)
      }
      request.onsuccess = () => {
        request.result.onclose = () => (opened = null)
        resolve(request.result)
      }
      request.onerror = () => {
        opened = null
        reject(request.error ?? new Error('Failed to open the recent songs'))
      }
    })
    return opened
  }
  const transaction = async (mode: IDBTransactionMode) => (await database()).transaction([SONGS, FILES], mode)
  return {
    list: async () => settled((await transaction('readonly')).objectStore(SONGS).getAll()),
    read: async (id) => settled((await transaction('readonly')).objectStore(FILES).get(id)),
    async write(entry, bytes) {
      const writing = await transaction('readwrite')
      writing.objectStore(SONGS).put(entry)
      if (bytes) writing.objectStore(FILES).put(bytes, entry.id)
      const done = finished(writing)
      // Commits without waiting for this page, which may be closing.
      writing.commit?.()
      await done
    },
    async remove(ids) {
      const writing = await transaction('readwrite')
      for (const id of ids) {
        writing.objectStore(SONGS).delete(id)
        writing.objectStore(FILES).delete(id)
      }
      await finished(writing)
    },
  }
}

let store = indexedDbStore()

// ---------- What a song is ----------

/** The song's text holds something to play or sing: an untouched empty song isn't listed. */
export function hasMusic(content: string): boolean {
  return /"fret":\s*\d|"(chord|lyrics|slash)":\s*(?!null|false|\{\}|\[\])/.test(content.split('%%%')[1] ?? '')
}

/** The entry of a song, read from its .gt text (the editor may already show another one). */
export function describeSong(content: string): Omit<RecentSong, 'id' | 'key' | 'usedAt'> {
  const parts = content.split('%%%')
  const info = JSON.parse(parts[0]) ?? {}
  const meta = JSON.parse(parts[2]) as MeasureMetaInfo[]
  const tracks = JSON.parse(parts[3]) as { name?: string }[]
  const mixer = JSON.parse(parts[4]) as ({ instrument?: string } | null)[]
  // An empty song's author is "Unknown".
  const artist = [info.artist, info.author].find((name) => name && name !== 'Unknown')
  return {
    title: info.title || 'Untitled',
    artist: artist ?? '',
    tracks: [...new Set(tracks.map((track) => track.name?.trim() ?? '').filter(Boolean))],
    instrument: mixer[0]?.instrument,
    bars: meta.length,
    sections: markerSections(meta).map(({ startBlock, endBlock }) => ({
      start: startBlock,
      end: endBlock,
      colour: meta[startBlock].marker?.color,
    })),
  }
}

// ---------- Following the open song ----------

/** The open song: its entry, and the content that entry has. */
interface OpenSong {
  id: string | null
  key: string | null
}

let open: OpenSong = { id: null, key: null }
/** The entry being opened, until the editor says the song is there. */
let opening: string | null = null
let timer: ReturnType<typeof setTimeout> | null = null
let stop: (() => void) | null = null

function later(): void {
  if (timer != null) clearTimeout(timer)
  timer = setTimeout(() => saveOpenSong(), SAVE_DELAY_MS)
}

function onSongLoaded(): void {
  open = { id: opening, key: null }
  later()
}

function report(error: unknown): void {
  console.error('[recent songs]', error)
}

/** Puts the open song, as it is now, at the top of the list. */
export function saveOpenSong(content = serializeSongContent()): void {
  if (timer != null) clearTimeout(timer)
  timer = null
  if (!recentSongsState.loaded) return later()
  // Somebody else's song behind a link isn't this person's until they keep a copy.
  if (sharedSongState.id != null || !hasMusic(content)) return
  const key = songKey(content)
  const song = open
  if (song.key === key) return
  const same = recentSongsState.songs.find((entry) => (song.id ? entry.id === song.id : entry.key === key))
  song.id ??= same?.id ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
  song.key = key
  const entry: RecentSong = { id: song.id, key, usedAt: Date.now(), ...describeSong(content) }
  // The part after the song marks today's file format (songImport.ts); 0 is no practice memory,
  // so the speed and loop come from where the browser remembers them.
  const bytes = same?.key === key ? undefined : compressGtContent(withPracticePart(content, 0))
  const songs = [entry, ...recentSongsState.songs.filter(({ id }) => id !== entry.id)]
  recentSongsState.songs = songs.slice(0, MAX_RECENT_SONGS)
  void store.write(entry, bytes).catch((error) => {
    // Not kept after all: the next save must not skip it.
    if (song.key === key) song.key = null
    report(error)
  })
  const dropped = songs.slice(MAX_RECENT_SONGS).map(({ id }) => id)
  if (dropped.length > 0) void store.remove(dropped).catch(report)
}

/** Writes what the timer would have written in a moment. */
function savePending(): void {
  if (timer != null) saveOpenSong()
}

/** Starts keeping the list; safe to call again. Returns a function that stops. */
export function startRecentSongs(): () => void {
  if (stop) return stop
  typedEventBus.on('song-loaded', onSongLoaded)
  typedEventBus.on('song-data-changed', later)
  window.addEventListener('pagehide', savePending)
  // Another song is about to replace this one: its last edits, while they are still there.
  autosaveHooks.beforeSnapshot = saveOpenSong
  // The song that is open already (the first visit's demo, a file the system passed on).
  later()
  void store
    .list()
    .then((songs) => {
      recentSongsState.songs = songs.sort((a, b) => b.usedAt - a.usedAt)
    })
    .catch(report)
    .finally(() => (recentSongsState.loaded = true))
  stop = () => {
    savePending()
    typedEventBus.off('song-loaded', onSongLoaded)
    typedEventBus.off('song-data-changed', later)
    window.removeEventListener('pagehide', savePending)
    autosaveHooks.beforeSnapshot = undefined
    stop = null
  }
  return stop
}

/** Opens a song of the list; false when it stays closed (asked and declined, or unreadable). */
export async function openRecentSong(id: string): Promise<boolean> {
  // Open already: as it is, with its undo steps.
  if (open.id === id) return true
  const entry = recentSongsState.songs.find((song) => song.id === id)
  if (entry == null || !confirmReplaceUnsavedSong(entry.title)) return false
  savePending()
  try {
    const bytes = await store.read(id)
    if (bytes == null) throw new Error(`No file for ${id}`)
    opening = id
    loadGtBytes(bytes)
    return true
  } catch (error) {
    report(error)
    showUserError(`"${entry.title}" could not be opened.`)
    return false
  } finally {
    opening = null
  }
}

/** Takes a song off the list. Returns what puts it back. */
export async function forgetRecentSong(id: string): Promise<() => Promise<void>> {
  const entry = recentSongsState.songs.find((song) => song.id === id)
  const bytes = await store.read(id)
  recentSongsState.songs = recentSongsState.songs.filter((song) => song.id !== id)
  await store.remove([id])
  return async () => {
    if (entry == null) return
    await store.write(toRaw(entry), bytes)
    recentSongsState.songs = [...recentSongsState.songs, entry].sort((a, b) => b.usedAt - a.usedAt)
  }
}

/** Tests: another storage, nothing open. */
export function resetRecentSongsForTests(next: RecentStore): void {
  stop?.()
  if (timer != null) clearTimeout(timer)
  timer = null
  store = next
  open = { id: null, key: null }
  recentSongsState.songs = []
  recentSongsState.loaded = false
}

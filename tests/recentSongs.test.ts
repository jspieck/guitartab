import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { layoutModeState } from '../src/stores/layoutModeState'
import { sharedSongState } from '../src/stores/sharedSongState'
import Song from '../src/stores/song'
import { dayLabel } from '../src/services/phoneHome/dayLabel'
import {
  describeSong,
  forgetRecentSong,
  hasMusic,
  MAX_RECENT_SONGS,
  openRecentSong,
  recentSongsState,
  resetRecentSongsForTests,
  startRecentSongs,
  type RecentSong,
  type RecentStore,
} from '../src/services/phoneHome/recentSongs'
import { newSong } from '../src/services/newSong'
import { setFret } from '../src/services/editor/noteCommands'
import { undoHistory } from '../src/services/editor/editCommands'
import {
  configureAutosave,
  confirmReplaceUnsavedSong,
  createMemorySnapshotStore,
  isSongDirty,
  markSongSaved,
  setupAutosaveListeners,
  teardownAutosaveListeners,
} from '../src/services/songAutosave'
import { importSongBytes } from '../src/services/songImport'
import { typedEventBus } from '../src/utils/typedEventBus'
import { serializeSongContent, serializeSongToGtBytes } from '../src/utils/gtSerialization'

vi.mock('../src/services/audio/audioGraph', () =>
  import('./helpers/legacyMocks').then((m) => m.audioGraphModule),
)
vi.mock('../src/services/playback', () => import('./helpers/legacyMocks').then((m) => m.playbackModule))
vi.mock('../src/services/midi/liveInput', () =>
  import('./helpers/legacyMocks').then((m) => m.liveInputModule),
)

const globalWithWindow = globalThis as { window?: EventTarget }
globalWithWindow.window ??= new EventTarget()
Object.assign(globalWithWindow.window, { confirm: () => true })

function memoryStore(): RecentStore & { files: Map<string, Uint8Array>; songs: Map<string, RecentSong> } {
  const songs = new Map<string, RecentSong>()
  const files = new Map<string, Uint8Array>()
  return {
    songs,
    files,
    list: async () => [...songs.values()],
    read: async (id) => files.get(id),
    write: async (entry, bytes) => {
      // as IndexedDB does: no proxies, no functions
      songs.set(entry.id, structuredClone(entry))
      if (bytes) files.set(entry.id, bytes)
    },
    remove: async (ids) => ids.forEach((id) => (songs.delete(id), files.delete(id))),
  }
}

let store: ReturnType<typeof memoryStore>
const titles = () => recentSongsState.songs.map((song) => song.title)
const settle = () => vi.advanceTimersByTimeAsync(2100)

/** A new song with one note, as if written in the editor. */
function write(title: string, fret = 3): void {
  newSong(() => true)
  Song.songDescription.title = title
  setFret(0, 0, 0, 0, 2, fret)
  typedEventBus.emit('song-data-changed')
}

beforeEach(async () => {
  vi.useFakeTimers({ now: new Date(2026, 11, 31, 12) })
  Song.initEmptySong()
  store = memoryStore()
  configureAutosave({
    store: createMemorySnapshotStore(),
    cleanMarker: { get: () => 0, set: () => {} },
  })
  setupAutosaveListeners()
  resetRecentSongsForTests(store)
  startRecentSongs()
  await vi.advanceTimersByTimeAsync(0)
})

afterEach(() => {
  resetRecentSongsForTests(memoryStore())
  teardownAutosaveListeners()
  sharedSongState.id = null
  vi.useRealTimers()
})

describe('recent songs', () => {
  it('leave out an empty song and keep one with a note, with its tracks and bars', async () => {
    newSong(() => true)
    await settle()
    expect(titles()).toEqual([])
    write('First')
    await settle()
    expect(recentSongsState.songs).toHaveLength(1)
    expect(recentSongsState.songs[0]).toMatchObject({
      title: 'First',
      artist: '',
      tracks: ['Guitar'],
      bars: 12,
    })
    expect(store.files.size).toBe(1)
  })

  it('edits change the same entry; another song is a second one on top', async () => {
    write('First')
    await settle()
    setFret(0, 0, 0, 1, 2, 5)
    typedEventBus.emit('song-data-changed')
    await settle()
    expect(titles()).toEqual(['First'])
    write('Second')
    await settle()
    expect(titles()).toEqual(['Second', 'First'])
  })

  it('the last edits are kept when another song opens at once', async () => {
    write('First')
    await settle()
    setFret(0, 0, 0, 0, 2, 9)
    typedEventBus.emit('song-data-changed')
    write('Second')
    await settle()
    const first = recentSongsState.songs.find((song) => song.title === 'First')!
    expect(await openRecentSong(first.id)).toBe(true)
    expect(Song.measures[0][0][0][0]!.notes[2]!.fret).toBe(9)
  })

  it('opening one brings the song back, clean, under its own entry', async () => {
    write('First')
    await settle()
    const content = serializeSongContent()
    write('Second')
    await settle()
    markSongSaved()
    vi.setSystemTime(new Date(2027, 0, 2))
    expect(await openRecentSong(recentSongsState.songs[1].id)).toBe(true)
    expect(serializeSongContent()).toBe(content)
    expect(isSongDirty()).toBe(false)
    await settle()
    expect(titles()).toEqual(['First', 'Second'])
  })

  it('the same file opened again is the same entry', async () => {
    write('First')
    const bytes = serializeSongToGtBytes()
    importSongBytes('first.gt', bytes)
    await settle()
    importSongBytes('first.gt', bytes)
    await settle()
    expect(titles()).toEqual(['First'])
  })

  it('a damaged one says so and leaves the open song as it is', async () => {
    write('First')
    await settle()
    const id = recentSongsState.songs[0].id
    write('Second')
    await settle()
    markSongSaved()
    store.files.set(id, new Uint8Array([1, 2, 3]))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await openRecentSong(id)).toBe(false)
    expect(Song.songDescription.title).toBe('Second')
    await settle()
    expect(titles()).toEqual(['Second', 'First'])
  })

  it('a removed one is gone, and comes back with undo', async () => {
    write('First')
    await settle()
    const putBack = await forgetRecentSong(recentSongsState.songs[0].id)
    expect(titles()).toEqual([])
    expect(store.files.size).toBe(0)
    await putBack()
    expect(titles()).toEqual(['First'])
    expect(store.files.size).toBe(1)
  })

  it('a song behind a share link is not listed', async () => {
    sharedSongState.id = 'abc'
    write('Theirs')
    await settle()
    expect(titles()).toEqual([])
  })

  it('the oldest make room', async () => {
    for (let i = 0; i <= MAX_RECENT_SONGS; i += 1) {
      write(`Song ${i}`)
      await settle()
    }
    expect(recentSongsState.songs).toHaveLength(MAX_RECENT_SONGS)
    expect(titles()).not.toContain('Song 0')
    expect(store.files.size).toBe(MAX_RECENT_SONGS)
  })

  it('names the artist, each track once and the sections', () => {
    newSong(() => true)
    Song.songDescription.artist = 'Someone'
    Song.tracks.push({ ...Song.tracks[0] }, { ...Song.tracks[0], name: 'Bass' })
    Song.measureMeta[4].marker = { text: 'Verse', color: { red: 1, green: 2, blue: 3 } }
    expect(describeSong(serializeSongContent())).toMatchObject({
      artist: 'Someone',
      tracks: ['Guitar', 'Bass'],
      sections: [{ start: 4, end: 12, colour: { red: 1, green: 2, blue: 3 } }],
    })
    expect(hasMusic(serializeSongContent())).toBe(false)
  })
})

describe('new song', () => {
  it('is empty and clean, and a phone goes to Edit', () => {
    write('First')
    layoutModeState.compact = true
    expect(newSong(() => true)).toBe(true)
    expect(Song.songDescription.title).toBe('Untitled')
    expect(hasMusic(serializeSongContent())).toBe(false)
    expect(isSongDirty()).toBe(false)
    expect(undoHistory.peek()).toBeFalsy()
    expect(layoutModeState.mode).toBe('edit')
    layoutModeState.compact = false
    layoutModeState.mode = 'play'
  })

  it('asks before it replaces unsaved changes', () => {
    write('First')
    const ask = vi.fn(() => false)
    expect(newSong(ask)).toBe(false)
    expect(ask).toHaveBeenCalledOnce()
    expect(Song.songDescription.title).toBe('First')
    expect(confirmReplaceUnsavedSong('x', () => true)).toBe(true)
  })
})

describe('day label', () => {
  const now = new Date(2026, 11, 31, 1).getTime()
  it.each([
    [new Date(2026, 11, 31, 0, 30), 'Today'],
    [new Date(2026, 11, 30, 23, 59), 'Yesterday'],
    [new Date(2026, 11, 12), '12 Dec'],
    [new Date(2025, 11, 12), '12 Dec 2025'],
  ])('%s is %s', (date, label) => expect(dayLabel(date.getTime(), now)).toBe(label))
})

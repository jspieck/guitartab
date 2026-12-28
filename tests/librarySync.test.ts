// @vitest-environment happy-dom
import LZString from 'lz-string'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { inspectGtBytes, inspectGtText } from '../src/utils/gtDocument'

/**
 * The library sync (Big win 48) against a fake server: edits of the open library song go
 * through a localStorage outbox, wait offline, never overwrite a newer server version (they
 * become a tagged copy) and don't conflict with themselves while a save is in flight.
 */

const editor = vi.hoisted(() => ({ content: 'song-v1', loads: [] as string[] }))
const notifications = vi.hoisted(() => [] as string[])

vi.mock('../src/utils/gtSerialization', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/utils/gtSerialization')>()
  return { ...actual, serializeSongContent: () => editor.content }
})
vi.mock('../src/services/practiceMemory', () => ({ currentPracticeMemory: () => undefined }))
vi.mock('../src/services/songAutosave', () => ({
  confirmReplaceUnsavedSong: () => true,
  isSongDirty: () => false,
  markSongSaved: vi.fn(),
}))
vi.mock('../src/services/songImport', () => ({
  loadGtBytes: (bytes: Uint8Array) => {
    editor.content = LZString.decompressFromUint8Array(bytes) ?? ''
    editor.loads.push(editor.content)
  },
}))
vi.mock('../src/services/dialogs/dialogs', () => ({
  DIALOGS: { LIBRARY: { id: 'libraryModal' } },
  openDialog: vi.fn(),
}))
vi.mock('../src/services/userNotifications', () => ({
  showUserError: (text: string) => notifications.push(text),
}))
vi.mock('../src/stores/notificationState', () => ({
  showNotification: (text: string) => notifications.push(text),
}))

const { libraryState } = await import('../src/stores/libraryState')
const sync = await import('../src/services/library/librarySync')
const { typedEventBus } = await import('../src/utils/typedEventBus')

interface FakeSong {
  id: string
  revision: number
  content: string
  tags: string[]
  deletedAt: string | null
}

/** A tiny stand-in for /api/songs and /api/auth/me. */
function fakeServer() {
  const songs = new Map<string, FakeSong>()
  const requests: { method: string; path: string; body: Record<string, unknown> | undefined }[] = []
  let offline = false
  let nextId = 1
  let holdPut: Promise<void> | null = null
  const meta = (song: FakeSong) => ({
    id: song.id,
    title: song.content,
    artist: '',
    trackCount: 1,
    folder: '',
    tags: song.tags,
    revision: song.revision,
    sizeBytes: 1,
    createdAt: '2026-12-13T00:00:00.000Z',
    updatedAt: '2026-12-13T00:00:00.000Z',
    deletedAt: song.deletedAt,
  })
  const json = (status: number, body?: unknown) =>
    new Response(body === undefined ? null : JSON.stringify(body), { status })
  const decode = (data: string) =>
    LZString.decompressFromUint8Array(Uint8Array.from(atob(data), (char) => char.charCodeAt(0))) ?? ''
  const fetchMock = vi.fn(async (url: string, init: RequestInit) => {
    const method = init.method ?? 'GET'
    const path = url.replace(/^\/api\//, '')
    const body = init.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : undefined
    requests.push({ method, path, body })
    if (offline) throw new TypeError('Failed to fetch')
    if (path === 'auth/me') return json(200, { user: { id: 'u1', email: 'ann@example.org' } })
    if (path === 'auth/options') return json(200, { emailLinks: true })
    if (method === 'POST' && path === 'songs') {
      const song: FakeSong = {
        id: `s${nextId++}`,
        revision: 1,
        content: decode(String(body!.data)),
        tags: (body!.tags as string[]) ?? [],
        deletedAt: null,
      }
      songs.set(song.id, song)
      return json(201, { song: meta(song) })
    }
    return songRequest(method, path, body)
  })
  /** GET/PUT of one song. */
  const songRequest = async (method: string, path: string, body: Record<string, unknown> | undefined) => {
    const [, id, rest] = /^songs\/([^/]+)(\/meta)?$/.exec(path) ?? []
    const song = songs.get(id)
    if (!song) return json(404, { code: 'NOT_FOUND' })
    if (method === 'GET' && rest === '/meta') return json(200, { song: meta(song) })
    if (method === 'GET') {
      const bytes = LZString.compressToUint8Array(song.content)
      return json(200, { song: meta(song), data: btoa(String.fromCharCode(...bytes)) })
    }
    if (method === 'PUT') {
      if (holdPut) await holdPut
      if (body!.baseRevision !== song.revision) return json(409, { code: 'CONFLICT', song: meta(song) })
      song.revision += 1
      song.content = decode(String(body!.data))
      return json(200, { song: meta(song) })
    }
    return json(400, { code: 'VALIDATION_INVALID' })
  }
  return {
    songs,
    requests,
    fetchMock,
    add(content: string, revision = 1) {
      const song = { id: `s${nextId++}`, revision, content, tags: [], deletedAt: null }
      songs.set(song.id, song)
      return song
    },
    setOffline(value: boolean) {
      offline = value
    },
    hold() {
      let release!: () => void
      holdPut = new Promise((resolve) => (release = resolve))
      return () => {
        holdPut = null
        release()
      }
    },
  }
}

let server: ReturnType<typeof fakeServer>

function outbox(): Record<string, { baseRevision: number; userId: string }> {
  return JSON.parse(localStorage.getItem('serenetab_library_outbox') ?? '{}')
}

beforeEach(async () => {
  vi.stubEnv('VITE_BACKEND_URL', '/')
  localStorage.clear()
  notifications.length = 0
  editor.content = 'song-v1'
  editor.loads.length = 0
  server = fakeServer()
  vi.stubGlobal('fetch', server.fetchMock)
  sync.resetLibrarySyncForTests()
  await sync.refreshAccount()
})

afterEach(() => {
  sync.resetLibrarySyncForTests()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('library sync', () => {
  it('opens a library song and sends edits as a new version based on the open one', async () => {
    const song = server.add('song-v1')
    expect(await sync.openLibrarySong(song.id)).toBe(true)
    expect(libraryState.open).toMatchObject({ songId: song.id, revision: 1 })
    editor.content = 'song-v2'
    await sync.queueCurrentSong()
    const put = server.requests.find((r) => r.method === 'PUT')
    expect(put?.body).toMatchObject({ baseRevision: 1 })
    expect(server.songs.get(song.id)).toMatchObject({ revision: 2, content: 'song-v2' })
    expect(libraryState.open?.revision).toBe(2)
    expect(libraryState.status).toBe('saved')
    expect(outbox()).toEqual({})
  })

  it("doesn't send unchanged content", async () => {
    const song = server.add('song-v1')
    await sync.openLibrarySong(song.id)
    await sync.queueCurrentSong()
    expect(server.requests.filter((r) => r.method === 'PUT')).toHaveLength(0)
  })

  it('keeps edits in the outbox while offline and sends them when back online', async () => {
    const song = server.add('song-v1')
    await sync.openLibrarySong(song.id)
    server.setOffline(true)
    editor.content = 'offline edit'
    await sync.queueCurrentSong()
    expect(libraryState.status).toBe('offline')
    expect(outbox()[song.id]).toMatchObject({ baseRevision: 1, userId: 'u1' })
    editor.content = 'second offline edit'
    await sync.queueCurrentSong()
    // Still based on version 1: the server has seen none of these edits.
    expect(outbox()[song.id].baseRevision).toBe(1)
    server.setOffline(false)
    await sync.flushOutbox()
    expect(server.songs.get(song.id)).toMatchObject({ revision: 2, content: 'second offline edit' })
    expect(outbox()).toEqual({})
    expect(libraryState.status).toBe('saved')
  })

  it('keeps both copies when the song was changed on another device', async () => {
    const song = server.add('song-v1')
    await sync.openLibrarySong(song.id)
    // Another device saves version 2 meanwhile.
    server.songs.get(song.id)!.revision = 2
    server.songs.get(song.id)!.content = 'other device'
    editor.content = 'my edit'
    await sync.queueCurrentSong()
    expect(server.songs.get(song.id)!.content).toBe('other device')
    const copy = [...server.songs.values()].find((s) => s.id !== song.id)!
    expect(copy).toMatchObject({ content: 'my edit', tags: [sync.CONFLICT_TAG] })
    expect(libraryState.open).toMatchObject({ songId: copy.id, revision: 1 })
    expect(notifications.join()).toContain('also changed on another device')
    expect(outbox()).toEqual({})
  })

  it('an edit made while a save is in flight builds on the saved version (no conflict with itself)', async () => {
    const song = server.add('song-v1')
    await sync.openLibrarySong(song.id)
    const release = server.hold()
    editor.content = 'edit 1'
    const first = sync.queueCurrentSong()
    await vi.waitFor(() => expect(server.requests.some((r) => r.method === 'PUT')).toBe(true))
    editor.content = 'edit 2'
    const second = sync.queueCurrentSong()
    release()
    await first
    await second
    await sync.flushOutbox()
    expect(server.songs.get(song.id)).toMatchObject({ revision: 3, content: 'edit 2' })
    expect(server.songs.size).toBe(1)
    expect(libraryState.open?.revision).toBe(3)
  })

  it('an edit queued while a save is in flight is sent right after it', async () => {
    const song = server.add('song-v1')
    await sync.openLibrarySong(song.id)
    const release = server.hold()
    editor.content = 'edit 1'
    const first = sync.queueCurrentSong()
    await vi.waitFor(() => expect(server.requests.some((r) => r.method === 'PUT')).toBe(true))
    editor.content = 'edit 2'
    const second = sync.queueCurrentSong()
    release()
    await Promise.all([first, second])
    expect(server.songs.get(song.id)).toMatchObject({ revision: 3, content: 'edit 2' })
    expect(outbox()).toEqual({})
    expect(libraryState.status).toBe('saved')
  })

  it('an edit made while a conflict copy is saved goes into the copy', async () => {
    const song = server.add('song-v1')
    await sync.openLibrarySong(song.id)
    Object.assign(server.songs.get(song.id)!, { revision: 2, content: 'other device' })
    const release = server.hold()
    editor.content = 'my edit'
    const first = sync.queueCurrentSong()
    await vi.waitFor(() => expect(server.requests.some((r) => r.method === 'PUT')).toBe(true))
    editor.content = 'my second edit'
    const second = sync.queueCurrentSong()
    release()
    await Promise.all([first, second])
    const copies = [...server.songs.values()].filter((s) => s.id !== song.id)
    expect(copies).toMatchObject([{ content: 'my second edit', revision: 2 }])
    expect(server.songs.get(song.id)!.content).toBe('other device')
    expect(outbox()).toEqual({})
  })

  it('sends edits even when the browser cannot store them, and keeps them while offline', async () => {
    const song = server.add('song-v1')
    await sync.openLibrarySong(song.id)
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => {
        throw new DOMException('full', 'QuotaExceededError')
      },
    })
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      editor.content = 'song-v2'
      await sync.queueCurrentSong()
      expect(server.songs.get(song.id)).toMatchObject({ revision: 2, content: 'song-v2' })

      server.setOffline(true)
      editor.content = 'song-v3'
      await sync.queueCurrentSong()
      expect(libraryState).toMatchObject({ status: 'offline', pendingSongs: 1 })
      server.setOffline(false)
      await sync.flushOutbox()
      expect(server.songs.get(song.id)).toMatchObject({ revision: 3, content: 'song-v3' })
      expect(libraryState).toMatchObject({ status: 'saved', pendingSongs: 0 })
    } finally {
      vi.unstubAllGlobals()
      warn.mockRestore()
    }
  })

  it('edits still waiting for their timer are sent when another library song is opened', async () => {
    const song = server.add('song-v1')
    const other = server.add('other song')
    await sync.startLibrarySync()
    await sync.openLibrarySong(song.id)
    editor.content = 'last edit'
    typedEventBus.emit('song-data-changed')
    await sync.openLibrarySong(other.id)
    await sync.flushOutbox()
    expect(server.songs.get(song.id)).toMatchObject({ revision: 2, content: 'last edit' })
    expect(server.songs.get(other.id)).toMatchObject({ revision: 1, content: 'other song' })
    expect(libraryState.open).toMatchObject({ songId: other.id })
  })

  it('opening another song unlinks; a library song coming back is linked again', async () => {
    const song = server.add('song-v1')
    await sync.openLibrarySong(song.id)
    sync.resetLibrarySyncForTests()
    await sync.startLibrarySync()
    // startLibrarySync recognised the open content as the library song.
    expect(libraryState.open?.songId).toBe(song.id)
    editor.content = 'an imported file'
    typedEventBus.emit('song-loaded')
    expect(libraryState.open).toBeNull()
    editor.content = 'song-v1'
    typedEventBus.emit('song-loaded')
    expect(libraryState.open?.songId).toBe(song.id)
  })

  it("never sends another user's waiting edits", async () => {
    const song = server.add('song-v1')
    localStorage.setItem(
      'serenetab_library_outbox',
      JSON.stringify({
        [song.id]: {
          userId: 'someone-else',
          songId: song.id,
          baseRevision: 1,
          title: 'x',
          packed: 'x',
          queuedAt: 0,
        },
      }),
    )
    await sync.flushOutbox()
    expect(server.requests.filter((r) => r.method === 'PUT')).toHaveLength(0)
  })

  it('offers a newer version saved on another device instead of loading it', async () => {
    const song = server.add('song-v1')
    await sync.openLibrarySong(song.id)
    server.songs.get(song.id)!.revision = 4
    await sync.checkForNewerVersion(true)
    expect(notifications.join()).toContain('A newer version')
    expect(editor.loads).toHaveLength(1)
  })
})

describe('the .gt check the server uses', () => {
  const valid = ['{"title":"T","artist":"A"}', '[[[],[]]]', '[{},{}]', '[{}]', '[25]', '[]'].join('%%%')

  it('reads title, artist and tracks from a valid document', () => {
    expect(inspectGtText(valid)).toMatchObject({ title: 'T', artist: 'A', trackCount: 1 })
    expect(inspectGtBytes(LZString.compressToUint8Array(valid))).toMatchObject({ title: 'T' })
    expect(inspectGtText(`${valid}%%%{"speed":0.8}`)).not.toBeNull()
  })

  it('refuses wrong structure: missing parts, bars that do not match, broken JSON, junk bytes', () => {
    expect(inspectGtText('{}%%%[]')).toBeNull()
    expect(inspectGtText(valid.replace('[[[],[]]]', '[[[]]]'))).toBeNull()
    expect(inspectGtText(valid.replace('[{}]', '[{]'))).toBeNull()
    expect(inspectGtBytes(new Uint8Array([1, 2, 3, 4]))).toBeNull()
    expect(inspectGtBytes(new Uint8Array([1, 2, 3]))).toBeNull()
  })
})

// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Share links (Big win 49), the app's side: link helpers, and the viewer of `/s/<id>` against
 * a fake server (it opens the song at the owner's bar, loop and speed, says why a link doesn't
 * open, leaves when another song is opened, saves a copy and reports).
 */

const editor = vi.hoisted(() => ({ loads: 0, dirty: false, keptDraftOffer: 0 }))
const spies = vi.hoisted(() => ({
  loopBars: vi.fn(),
  setPlaybackRate: vi.fn(),
  scroll: vi.fn(),
  openDialog: vi.fn(),
  notifications: [] as string[],
  saveCopy: vi.fn(async () => ({ id: 'mine' })),
  refreshAccount: vi.fn(async () => null),
}))

vi.mock('../src/stores/song', () => ({
  default: { measureMeta: new Array(8).fill({}), currentTrackId: 0, currentVoiceId: 0 },
}))
vi.mock('../src/services/songImport', () => ({
  loadGtBytes: () => {
    editor.loads += 1
  },
}))
vi.mock('../src/services/songAutosave', () => ({
  isSongDirty: () => editor.dirty,
  loadKeepingDraftOffer: (load: () => void) => {
    editor.keptDraftOffer += 1
    load()
  },
}))
vi.mock('../src/services/sectionLoops', () => ({ loopBars: spies.loopBars }))
vi.mock('../src/stores/practiceState', () => ({
  clampPlaybackRate: (rate: number) => Math.min(1.5, Math.max(0.25, rate)),
  setPlaybackRate: spies.setPlaybackRate,
}))
vi.mock('../src/services/editor/navigationController', () => ({ scrollToSvgBlock: spies.scroll }))
vi.mock('../src/services/dialogs/dialogs', () => ({
  DIALOGS: { LIBRARY: { id: 'libraryModal' }, REPORT_SHARE: { id: 'reportShareModal' } },
  openDialog: spies.openDialog,
}))
vi.mock('../src/stores/notificationState', () => ({
  showNotification: (text: string) => spies.notifications.push(text),
}))
vi.mock('../src/services/library/librarySync', () => ({
  refreshAccount: spies.refreshAccount,
  saveCurrentSongToLibrary: spies.saveCopy,
}))

const { sharedSongState, isShareLinkPage } = await import('../src/stores/sharedSongState')
const { libraryState } = await import('../src/stores/libraryState')
const { typedEventBus } = await import('../src/utils/typedEventBus')
const viewer = await import('../src/services/sharing/sharedSongView')
const { errorText, shareIdFromPath, shareUrl } = await import('../src/services/backend/accountApi')
const { describeShareView, shareIsLive } = await import('../src/services/sharing/shareLinks')
const { previewCrop } = await import('../src/services/sharing/sharePreview')

const ID = 'AbCdEfGhIjKlMn_-'

function fakeServer(answer: { status: number; body: unknown }) {
  const requests: { method: string; url: string; body?: unknown }[] = []
  const fetchMock = vi.fn(async (url: string, init: RequestInit) => {
    requests.push({
      method: init.method ?? 'GET',
      url,
      body: init.body ? JSON.parse(String(init.body)) : undefined,
    })
    if (url.endsWith('/report')) return new Response(null, { status: 201 })
    return new Response(JSON.stringify(answer.body), { status: answer.status })
  })
  vi.stubGlobal('fetch', fetchMock)
  return requests
}

function sharedSong(view: object = {}) {
  return {
    status: 200,
    body: {
      share: {
        id: ID,
        title: 'Wonderwall',
        artist: 'Oasis',
        trackCount: 2,
        revision: 3,
        sharedBy: 'Ann',
        updatedAt: '2026-12-13T00:00:00.000Z',
        expiresAt: null,
        bar: null,
        loop: null,
        speed: null,
        ...view,
      },
      data: btoa('song'),
    },
  }
}

beforeEach(() => {
  vi.stubEnv('VITE_BACKEND_URL', '/')
  vi.stubGlobal('requestAnimationFrame', (run: () => void) => {
    run()
    return 0
  })
  history.replaceState(null, '', `/s/${ID}`)
  Object.assign(editor, { loads: 0, dirty: false, keptDraftOffer: 0 })
  for (const spy of [spies.loopBars, spies.setPlaybackRate, spies.scroll, spies.openDialog, spies.saveCopy])
    spy.mockClear()
  spies.notifications.length = 0
  libraryState.user = null
  libraryState.checked = true
  viewer.resetSharedSongViewForTests()
})

afterEach(() => {
  viewer.resetSharedSongViewForTests()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('link helpers', () => {
  it('reads the share id from the page address and builds the link', () => {
    expect(shareIdFromPath(`/s/${ID}`)).toBe(ID)
    expect(shareIdFromPath(`/s/${ID}/`)).toBe(ID)
    expect(shareIdFromPath('/s/short')).toBeNull()
    expect(shareIdFromPath(`/x/${ID}`)).toBeNull()
    expect(shareUrl(ID, 'https://tabs.example.org')).toBe(`https://tabs.example.org/s/${ID}`)
    expect(isShareLinkPage('/s/anything')).toBe(true)
    expect(isShareLinkPage('/')).toBe(false)
  })

  it('describes what a link opens with', () => {
    expect(describeShareView({ bar: 4 })).toBe('from bar 5')
    expect(describeShareView({ bar: 4, loop: { start: 4, end: 7 }, speed: 75 })).toBe(
      'loop bars 5–8 · 75 % speed',
    )
    expect(describeShareView({ loop: { start: 2, end: 2 }, speed: 100 })).toBe('loop bar 3')
    expect(describeShareView({})).toBe('')
  })

  it('knows expired and taken-down links', () => {
    const base = { id: ID, songId: 's', views: 0, previewRevision: null, createdAt: '' }
    expect(shareIsLive({ ...base, expiresAt: null, takenDownAt: null })).toBe(true)
    expect(shareIsLive({ ...base, expiresAt: '2000-01-01T00:00:00Z', takenDownAt: null })).toBe(false)
    expect(shareIsLive({ ...base, expiresAt: null, takenDownAt: '2026-12-01T00:00:00Z' })).toBe(false)
  })

  it('crops the top of the sheet to the preview’s 1200 × 630', () => {
    expect(previewCrop(1000, 5000)).toEqual({ width: 1000, height: 525, scale: 1.2 })
    expect(previewCrop(1200, 300)).toEqual({ width: 1200, height: 300, scale: 1 })
  })

  it('has a text for every share error', () => {
    for (const code of ['SHARE_EXPIRED', 'SHARE_TAKEN_DOWN', 'SHARE_BLOCKED', 'SHARE_LIMIT'] as const)
      expect(errorText(code)).not.toMatch(/Something went wrong/)
  })
})

describe('the viewer of a share link', () => {
  it('opens the song at the owner’s loop and speed without touching the draft offer', async () => {
    const requests = fakeServer(sharedSong({ loop: { start: 2, end: 4 }, speed: 75 }))
    await viewer.openSharedSongFromPage()
    expect(requests[0]).toMatchObject({ method: 'GET', url: `/api/public/shares/${ID}` })
    expect(editor.loads).toBe(1)
    expect(editor.keptDraftOffer).toBe(1)
    expect(sharedSongState).toMatchObject({ id: ID, status: 'ready', title: 'Wonderwall', sharedBy: 'Ann' })
    expect(spies.setPlaybackRate).toHaveBeenCalledWith(0.75)
    expect(spies.loopBars).toHaveBeenCalledWith(2, 4)
    expect(spies.scroll).toHaveBeenCalledWith(0, 0, 2)
  })

  it('moves the cursor to the start bar, clamped to the song', async () => {
    fakeServer(sharedSong({ bar: 50 }))
    const moves: { blockId: number }[] = []
    const onMove = (position: { blockId: number }) => moves.push(position)
    typedEventBus.on('navigation.setClickedPos', onMove)
    await viewer.openSharedSong(ID)
    typedEventBus.off('navigation.setClickedPos', onMove)
    expect(moves).toEqual([expect.objectContaining({ blockId: 7, beatId: 0 })])
    expect(spies.loopBars).not.toHaveBeenCalled()
  })

  it('says why a link does not open', async () => {
    fakeServer({ status: 410, body: { code: 'SHARE_EXPIRED' } })
    expect(await viewer.openSharedSong(ID)).toBe(false)
    expect(sharedSongState.status).toBe('error')
    expect(sharedSongState.error).toMatch(/expired/)
    fakeServer({ status: 404, body: { code: 'NOT_FOUND' } })
    await viewer.openSharedSong(ID)
    expect(sharedSongState.error).toBe('This link does not exist or was turned off.')
    expect(editor.loads).toBe(0)
  })

  it('leaves the viewer when another song is opened, and goes back to the app’s address', async () => {
    fakeServer(sharedSong())
    await viewer.openSharedSong(ID)
    typedEventBus.emit('song-loaded')
    expect(sharedSongState.id).toBeNull()
    expect(location.pathname).toBe('/')
  })

  it('tells once that edits stay on this device, only after a real edit', async () => {
    fakeServer(sharedSong())
    await viewer.openSharedSong(ID)
    typedEventBus.emit('song-data-changed')
    expect(spies.notifications).toEqual([])
    editor.dirty = true
    typedEventBus.emit('song-data-changed')
    typedEventBus.emit('song-data-changed')
    expect(spies.notifications).toHaveLength(1)
    expect(spies.notifications[0]).toMatch(/stay on this device/)
  })

  it('saves a copy to the library when signed in, else asks to sign in', async () => {
    fakeServer(sharedSong())
    await viewer.openSharedSong(ID)
    await viewer.saveSharedCopy()
    expect(spies.openDialog).toHaveBeenCalledWith({ id: 'libraryModal' })
    expect(spies.saveCopy).not.toHaveBeenCalled()
    expect(sharedSongState.id).toBe(ID)

    libraryState.user = {
      id: 'u',
      email: 'bob@example.org',
      displayName: '',
      hasPassword: true,
      createdAt: '',
    }
    await viewer.saveSharedCopy()
    expect(spies.saveCopy).toHaveBeenCalledWith('', ['shared with me'])
    expect(sharedSongState.id).toBeNull()
  })

  it('opens the report dialog for this link', async () => {
    fakeServer(sharedSong())
    await viewer.openSharedSong(ID)
    viewer.reportSharedSong()
    expect(spies.openDialog).toHaveBeenCalledWith({ id: 'reportShareModal' }, { shareId: ID })
  })
})

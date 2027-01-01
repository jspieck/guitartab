import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  TabSync,
  songKey,
  type ChannelLike,
  type ReadOnlyMode,
  type TabMessage,
} from '../src/services/offline/tabSync'
import { LONG_LINK_CHARS, songFromLink, songLinkFor } from '../src/services/offline/songLink'
import { draftFileNames, looksLikePrivateWindow, safeFileName } from '../src/services/offline/draftSafety'
import { canUseServiceWorker } from '../src/services/offline/serviceWorkerClient'
import { editsBlocked, leaveReadOnly, readOnlyState, setReadOnly } from '../src/stores/readOnlyState'
import { notificationState } from '../src/stores/notificationState'
import type { ReadOnlyReason } from '../src/stores/readOnlyState'

// Legacy singletons that need a browser; see tests/helpers/legacyMocks.ts.
vi.mock('../src/services/audio/audioGraph', () =>
  import('./helpers/legacyMocks').then((m) => m.audioGraphModule),
)
vi.mock('../src/services/playback', () => import('./helpers/legacyMocks').then((m) => m.playbackModule))
vi.mock('../src/services/midi/liveInput', () =>
  import('./helpers/legacyMocks').then((m) => m.liveInputModule),
)

/** A BroadcastChannel between simulated tabs: delivers to every other member, in order. */
function makeBus() {
  const members: ChannelLike[] = []
  const queue: [ChannelLike, TabMessage][] = []
  let delivering = false
  const deliver = () => {
    if (delivering) return
    delivering = true
    while (queue.length) {
      const [to, message] = queue.shift()!
      to.onmessage?.({ data: structuredClone(message) })
    }
    delivering = false
  }
  return {
    channel(): ChannelLike {
      const channel: ChannelLike = {
        onmessage: null,
        postMessage(message) {
          for (const member of members) if (member !== channel) queue.push([member, message])
          deliver()
        },
        close() {
          members.splice(members.indexOf(channel), 1)
        },
      }
      members.push(channel)
      return channel
    },
  }
}

/** One simulated tab: its song text, its own read-only mode. */
function makeTab(bus: ReturnType<typeof makeBus>, id: string, content: string) {
  const state = {
    content,
    reason: null as ReadOnlyReason | null,
    leave: null as (() => void) | null,
    loads: 0,
    playing: false,
  }
  const mode: ReadOnlyMode = {
    reason: () => state.reason,
    set: (reason, _title, onLeave) => {
      state.reason = reason
      state.leave = onLeave ?? null
    },
  }
  const holder: { sync?: TabSync } = {}
  const song = {
    content: () => state.content,
    document: () => `${state.content}%%%{"speed":1}`,
    title: () => 'Riff',
    load: (document: string) => {
      state.loads += 1
      state.content = document.split('%%%').slice(0, 6).join('%%%')
      holder.sync?.songLoaded()
    },
    stopPlaying: () => {
      const was = state.playing
      state.playing = false
      return was
    },
  }
  const sync = new TabSync(bus.channel(), song, id, mode)
  holder.sync = sync
  return { state, sync, editHere: () => state.leave?.() }
}

const SONG = ['{"title":"Riff"}', '[[]]', '[]', '[]', '[]', '[]'].join('%%%')
const EDITED = SONG.replace('Riff', 'Riff, edited')

describe('two tabs on one song (Big win 22)', () => {
  it('hashes equal content equally and different content differently', () => {
    expect(songKey(SONG)).toBe(songKey(`${SONG}`))
    expect(songKey(SONG)).not.toBe(songKey(EDITED))
  })

  it('makes the second tab that opens the same song read-only', () => {
    const bus = makeBus()
    const first = makeTab(bus, 'a', SONG)
    const second = makeTab(bus, 'b', SONG)
    first.sync.songLoaded()
    second.sync.songLoaded()
    expect(first.state.reason).toBeNull()
    expect(second.state.reason).toBe('other-tab')
  })

  it('stops the other tabs when one starts playing, whatever their songs', () => {
    const bus = makeBus()
    const first = makeTab(bus, 'a', SONG)
    const second = makeTab(bus, 'b', EDITED)
    first.state.playing = true
    second.state.playing = true
    second.sync.playing()
    expect(first.state.playing).toBe(false)
    expect(second.state.playing).toBe(true)
    expect(notificationState.text).toContain('another tab started playing')
  })

  it('leaves a tab with another song alone', () => {
    const bus = makeBus()
    const first = makeTab(bus, 'a', SONG)
    const second = makeTab(bus, 'b', EDITED)
    first.sync.songLoaded()
    second.sync.songLoaded()
    expect(second.state.reason).toBeNull()
  })

  it("recognises another tab's draft (its snapshots count as the same song)", () => {
    const bus = makeBus()
    const first = makeTab(bus, 'a', SONG)
    first.sync.songLoaded()
    first.state.content = EDITED
    first.sync.snapshot(EDITED)
    const second = makeTab(bus, 'b', EDITED)
    second.sync.songLoaded()
    expect(second.state.reason).toBe('other-tab')
  })

  it('"Edit here" moves the editing over with the other tab\'s current state', () => {
    const bus = makeBus()
    const first = makeTab(bus, 'a', SONG)
    first.sync.songLoaded()
    const second = makeTab(bus, 'b', SONG)
    second.sync.songLoaded()
    // the first tab edits on (no draft written yet)
    first.state.content = EDITED
    second.editHere()
    expect(second.state.reason).toBeNull()
    expect(second.state.content).toBe(EDITED)
    expect(first.state.reason).toBe('other-tab')
    // and back
    first.editHere()
    expect(first.state.reason).toBeNull()
    expect(second.state.reason).toBe('other-tab')
  })

  it('offers the last state of an editing tab that closes', () => {
    const bus = makeBus()
    const first = makeTab(bus, 'a', SONG)
    first.sync.songLoaded()
    const second = makeTab(bus, 'b', SONG)
    second.sync.songLoaded()
    first.state.content = EDITED
    first.sync.closing()
    first.sync.close()
    expect(notificationState.action?.label).toBe('Edit here')
    expect(second.state.reason).toBe('other-tab')
    second.editHere()
    expect(second.state.reason).toBeNull()
    expect(second.state.content).toBe(EDITED)
  })

  it('a read-only tab that opens another song can edit it', () => {
    const bus = makeBus()
    makeTab(bus, 'a', SONG).sync.songLoaded()
    const second = makeTab(bus, 'b', SONG)
    second.sync.songLoaded()
    second.state.content = EDITED
    second.sync.songLoaded()
    expect(second.state.reason).toBeNull()
  })
})

describe('read-only mode', () => {
  afterEach(() => setReadOnly(null))

  it('blocks edits, says why with a button, and the button leaves', () => {
    expect(editsBlocked()).toBe(false)
    const onLeave = vi.fn()
    setReadOnly('link', 'Riff', onLeave)
    expect(editsBlocked(100_000)).toBe(true)
    expect(notificationState.text).toContain('opened from a link')
    expect(notificationState.action?.label).toBe('Edit a copy')
    // not again within 4 s
    notificationState.text = ''
    expect(editsBlocked(101_000)).toBe(true)
    expect(notificationState.text).toBe('')
    leaveReadOnly()
    expect(readOnlyState.reason).toBeNull()
    expect(onLeave).toHaveBeenCalledOnce()
  })
})

describe('song links without an account', () => {
  it('round-trips a .gt text through the fragment', () => {
    const document = `${SONG}%%%{"speed":0.75}`
    const link = songLinkFor(document, 'https://serenetab.example/')
    expect(link.startsWith('https://serenetab.example/#song=')).toBe(true)
    // the fragment survives being parsed as a URL unchanged
    expect(songFromLink(new URL(link).hash)).toBe(document)
  })

  it('refuses a cut-off or foreign fragment', () => {
    const link = songLinkFor(SONG, '/')
    expect(songFromLink(link.slice(1, 40))).toBeNull()
    expect(songFromLink('#song=not-lz')).toBeNull()
    expect(songFromLink('#other')).toBeNull()
  })

  it('keeps a typical song well under the long-link hint', () => {
    const bars = JSON.stringify(
      Array.from({ length: 16 }, () => [[{ notes: [null, { fret: 3 }], duration: 'q' }]]),
    )
    expect(songLinkFor(SONG.replace('[[]]', bars), '/').length).toBeLessThan(LONG_LINK_CHARS)
  })
})

describe('keeping the drafts', () => {
  it('names zipped drafts by time and title, uniquely and safely', () => {
    const at = new Date(2026, 11, 20, 9, 5, 7).getTime()
    expect(
      draftFileNames([
        { savedAt: at, title: 'AC/DC: Back in Black?' },
        { savedAt: at, title: 'AC/DC: Back in Black?' },
        { savedAt: at, title: '' },
      ]),
    ).toEqual([
      '2026-12-20 09.05.07 AC DC Back in Black.gt',
      '2026-12-20 09.05.07 AC DC Back in Black (2).gt',
      '2026-12-20 09.05.07 Untitled.gt',
    ])
    expect(safeFileName('x'.repeat(100))).toHaveLength(60)
  })

  const chrome =
    'Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
  const probe = (overrides: Partial<Parameters<typeof looksLikePrivateWindow>[0]>) =>
    looksLikePrivateWindow({
      userAgent: chrome,
      quota: async () => 300e9,
      heapLimit: 4e9,
      hasServiceWorker: true,
      directory: async () => ({}),
      ...overrides,
    })

  it("guesses a private window from the browser's tells, and says no when unsure", async () => {
    expect(await probe({})).toBe(false)
    expect(await probe({ quota: async () => 1.2e9 })).toBe(true)
    expect(await probe({ quota: async () => undefined })).toBe(false)
    // a small normal profile (the Claude app's browser pane): not private
    expect(await probe({ quota: async () => 5.8e9, heapLimit: 4.4e9 })).toBe(false)
    expect(
      await probe({
        userAgent: 'Mozilla/5.0 (X11; rv:133.0) Gecko/20100101 Firefox/133.0',
        hasServiceWorker: false,
      }),
    ).toBe(true)
    expect(await probe({ userAgent: 'Mozilla/5.0 (X11; rv:133.0) Gecko/20100101 Firefox/133.0' })).toBe(false)
    const safari =
      'Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15'
    expect(await probe({ userAgent: safari, directory: () => Promise.reject(new Error('unknown')) })).toBe(
      true,
    )
    expect(await probe({ userAgent: safari })).toBe(false)
  })
})

describe('service worker registration', () => {
  beforeEach(() => vi.stubGlobal('navigator', { serviceWorker: {} }))
  afterEach(() => vi.unstubAllGlobals())

  it('registers only in a production build in a secure context, unless ?nosw', () => {
    vi.stubGlobal('isSecureContext', true)
    expect(canUseServiceWorker({ prod: true, search: '' })).toBe(true)
    expect(canUseServiceWorker({ prod: false, search: '' })).toBe(false)
    expect(canUseServiceWorker({ prod: true, search: '?nosw' })).toBe(false)
    vi.stubGlobal('isSecureContext', false)
    expect(canUseServiceWorker({ prod: true, search: '' })).toBe(false)
  })
})

describe('edits in read-only mode', () => {
  beforeEach(async () => {
    const { default: Song } = await import('../src/stores/song')
    const { undoHistory } = await import('../src/services/editor/editCommands')
    Song.initEmptySong()
    undoHistory.clear()
  })
  afterEach(() => setReadOnly(null))

  it('refuses note entry, undo and redo, and takes back a live change', async () => {
    const { default: Song } = await import('../src/stores/song')
    const { setFret } = await import('../src/services/editor/noteCommands')
    const { executeCommand, undoHistory } = await import('../src/services/editor/editCommands')
    setFret(0, 0, 0, 0, 5, 3, false)
    expect(Song.measures[0][0][0][0].notes[5]?.fret).toBe(3)

    setReadOnly('other-tab', 'Riff')
    setFret(0, 0, 0, 0, 4, 7, false)
    expect(Song.measures[0][0][0][0].notes[4]).toBeUndefined()
    undoHistory.undo()
    expect(Song.measures[0][0][0][0].notes[5]?.fret).toBe(3)

    // a drag applies live and then records: read-only takes it back
    const live = { value: 1 }
    const command = { label: 'Drag', apply: () => (live.value = 2), invert: () => (live.value = 1) }
    command.apply()
    executeCommand(command, { alreadyApplied: true })
    expect(live.value).toBe(1)

    setReadOnly(null)
    undoHistory.undo()
    expect(Song.measures[0][0][0][0].notes[5]).toBeUndefined()
  })
})

describe('persistent storage for the drafts', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('asks once, after the first draft is written, and tells the tab sync', async () => {
    const { autosaveHooks, configureAutosave, createMemorySnapshotStore, flushAutosave, scheduleAutosave } =
      await import('../src/services/songAutosave')
    const persist = vi.fn(async () => true)
    vi.stubGlobal('navigator', { storage: { persisted: async () => false, persist } })
    let content = 'v1'
    configureAutosave({
      store: createMemorySnapshotStore(),
      cleanMarker: { get: () => 0, set: () => {} },
      readContent: () => content,
      readTitle: () => 'Riff',
      debounceMs: 10_000,
    })
    const written: string[] = []
    autosaveHooks.onSnapshot = (snapshot) => written.push(snapshot)
    content = 'v2'
    scheduleAutosave()
    await flushAutosave()
    content = 'v3'
    scheduleAutosave()
    await flushAutosave()
    await Promise.resolve()
    expect(written).toEqual(['v2', 'v3'])
    expect(persist).toHaveBeenCalledOnce()
    autosaveHooks.onSnapshot = undefined
  })
})

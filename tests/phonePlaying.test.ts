// @vitest-environment happy-dom
import { nextTick } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const playback = vi.hoisted(() => ({
  togglePlayback: vi.fn(),
  songPosition: () => ({ blockId: 5, positionInBlock: 0 }),
  playPosition: { block: 0, positionInBlock: 0 },
}))
const goToBar = vi.hoisted(() => vi.fn())
vi.mock('../src/services/playback', () => ({ default: playback, playback }))
vi.mock('../src/services/phoneTransport', () => ({ goToBar }))

import { HIDE_AFTER_MS, startAutoHide } from '../src/services/phonePlaying/autoHide'
import { sectionStep, silentWav, startLockScreenControls } from '../src/services/phonePlaying/lockScreen'
import { startScreenWakeLock } from '../src/services/phonePlaying/screenWakeLock'
import { frettedSpan } from '../src/services/practiceDock'
import { firstRunHintState } from '../src/stores/firstRunHintState'
import { layoutModeState, setPhoneMode } from '../src/stores/layoutModeState'
import { phoneShellState } from '../src/stores/phoneShellState'
import { playbackTransportState } from '../src/stores/playbackTransportState'
import { clampNeckZoom } from '../src/stores/practiceDockState'
import { songState } from '../src/stores/songState'

let stop = () => {}

beforeEach(() => {
  vi.useFakeTimers()
  firstRunHintState.open = false
  phoneShellState.sheet = null
  layoutModeState.compact = true
  layoutModeState.mode = 'play'
  playbackTransportState.isPlaying = false
})
afterEach(() => {
  stop()
  stop = () => {}
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

async function play(playing = true): Promise<void> {
  playbackTransportState.isPlaying = playing
  await nextTick()
}

describe('the bars while the song plays', () => {
  it('go after a while and come back when it stops', async () => {
    stop = startAutoHide()
    vi.advanceTimersByTime(HIDE_AFTER_MS * 2)
    expect(layoutModeState.reading).toBe(false)
    await play()
    vi.advanceTimersByTime(HIDE_AFTER_MS - 1)
    expect(layoutModeState.reading).toBe(false)
    vi.advanceTimersByTime(1)
    expect(layoutModeState.reading).toBe(true)
    await play(false)
    expect(layoutModeState.reading).toBe(false)
  })

  it('wait for the last touch, and go again after a tap brought them back', async () => {
    stop = startAutoHide()
    await play()
    vi.advanceTimersByTime(HIDE_AFTER_MS - 100)
    document.dispatchEvent(new Event('pointerdown'))
    vi.advanceTimersByTime(HIDE_AFTER_MS - 100)
    expect(layoutModeState.reading).toBe(false)
    vi.advanceTimersByTime(100)
    expect(layoutModeState.reading).toBe(true)
    document.dispatchEvent(new Event('pointerdown'))
    expect(layoutModeState.reading).toBe(true)
    layoutModeState.reading = false
    await nextTick()
    vi.advanceTimersByTime(HIDE_AFTER_MS)
    expect(layoutModeState.reading).toBe(true)
  })

  it('stay while editing and while a sheet is open', async () => {
    stop = startAutoHide()
    setPhoneMode('edit')
    await play()
    vi.advanceTimersByTime(HIDE_AFTER_MS)
    expect(layoutModeState.reading).toBe(false)
    setPhoneMode('practice')
    phoneShellState.sheet = 'speed'
    await nextTick()
    vi.advanceTimersByTime(HIDE_AFTER_MS)
    expect(layoutModeState.reading).toBe(false)
    phoneShellState.sheet = null
    await nextTick()
    vi.advanceTimersByTime(HIDE_AFTER_MS)
    expect(layoutModeState.reading).toBe(true)
  })

  it('come back with a key and when the phone layout goes', async () => {
    stop = startAutoHide()
    await play()
    vi.advanceTimersByTime(HIDE_AFTER_MS)
    document.dispatchEvent(new Event('keydown'))
    expect(layoutModeState.reading).toBe(false)
    vi.advanceTimersByTime(HIDE_AFTER_MS)
    expect(layoutModeState.reading).toBe(true)
    stop()
    expect(layoutModeState.reading).toBe(false)
  })
})

describe('the screen', () => {
  function stubWakeLock() {
    const locks: { released: boolean; release: () => Promise<void> }[] = []
    const request = vi.fn(async () => {
      const lock = {
        released: false,
        release: async () => {
          lock.released = true
        },
      }
      locks.push(lock)
      return lock
    })
    vi.stubGlobal('navigator', { wakeLock: { request } })
    return { locks, request }
  }
  const settle = () => vi.advanceTimersByTimeAsync(0)

  it('stays on while playing only', async () => {
    const { locks } = stubWakeLock()
    stop = startScreenWakeLock()
    expect(locks).toHaveLength(0)
    await play()
    await settle()
    expect(locks.map((lock) => lock.released)).toEqual([false])
    await play(false)
    await settle()
    expect(locks.map((lock) => lock.released)).toEqual([true])
  })

  it('is asked for again after the page was hidden or the browser refused', async () => {
    const { locks, request } = stubWakeLock()
    request.mockRejectedValueOnce(new Error('NotAllowedError'))
    stop = startScreenWakeLock()
    await play()
    await settle()
    expect(locks).toHaveLength(0)
    document.dispatchEvent(new Event('pointerdown'))
    await settle()
    expect(locks).toHaveLength(1)
    locks[0].released = true // what the browser does to a hidden page
    document.dispatchEvent(new Event('visibilitychange'))
    await settle()
    expect(locks).toHaveLength(2)
  })

  it('goes off when the song was paused before the browser answered', async () => {
    const { locks } = stubWakeLock()
    stop = startScreenWakeLock()
    playbackTransportState.isPlaying = true
    await nextTick()
    playbackTransportState.isPlaying = false
    await settle()
    expect(locks.every((lock) => lock.released)).toBe(true)
  })
})

describe('the lock screen', () => {
  const sections = [2, 6, 10].map((startBlock, i) => ({ text: '', startBlock, endBlock: [6, 10, 14][i] }))

  it('steps through the sections', () => {
    expect(sectionStep(sections, 3, 14, 1)).toBe(6)
    expect(sectionStep(sections, 12, 14, 1)).toBe(12)
    expect(sectionStep(sections, 7, 14, -1)).toBe(6)
    expect(sectionStep(sections, 6, 14, -1)).toBe(2)
    expect(sectionStep(sections, 1, 14, -1)).toBe(0)
    expect(sectionStep([], 5, 14, 1)).toBe(9)
    expect(sectionStep([], 2, 14, -1)).toBe(0)
  })

  it('has a silent sound long enough for the controls', async () => {
    const view = new DataView(await silentWav().arrayBuffer())
    const rate = view.getUint32(24, true)
    expect(view.getUint32(40, true) / rate).toBeGreaterThan(5)
    expect(view.byteLength).toBe(44 + view.getUint32(40, true))
    expect(new Uint8Array(view.buffer, 44).every((sample) => sample === 128)).toBe(true)
  })

  it('plays, pauses and jumps, and stops the song when the phone takes the sound away', async () => {
    const handlers: Record<string, (() => void) | null> = {}
    const session = {
      metadata: null as { title: string } | null,
      playbackState: 'none',
      setActionHandler: (action: string, run: (() => void) | null) => (handlers[action] = run),
    }
    class FakeAudio extends EventTarget {
      loop = false
      play = vi.fn(async () => {})
      pause = vi.fn(() => this.dispatchEvent(new Event('pause')))
    }
    let element!: FakeAudio
    vi.stubGlobal('navigator', { mediaSession: session })
    vi.stubGlobal('MediaMetadata', function (this: object, init: object) {
      Object.assign(this, init)
    })
    vi.stubGlobal('Audio', function () {
      return (element = new FakeAudio())
    })
    songState.songDescription.title = 'Open Road'
    stop = startLockScreenControls()
    expect(session.metadata?.title).toBe('Open Road')
    await play()
    expect(element.play).toHaveBeenCalledOnce()
    expect(session.playbackState).toBe('playing')
    handlers.play?.()
    expect(playback.togglePlayback).not.toHaveBeenCalled()
    handlers.nexttrack?.()
    expect(goToBar).toHaveBeenCalledOnce()
    element.dispatchEvent(new Event('pause'))
    expect(playback.togglePlayback).toHaveBeenCalledOnce()
    await play(false)
    // our own pause of the silence is not another toggle
    expect(element.pause).toHaveBeenCalled()
    expect(playback.togglePlayback).toHaveBeenCalledOnce()
    stop()
    expect(handlers.play).toBeNull()
    expect(session.metadata).toBeNull()
  })
})

describe('the zoomed neck', () => {
  const note = (neckFret: number) => ({ string: 0, neckFret, pitch: 0 })
  it('follows the fretted notes, not the open strings', () => {
    expect(frettedSpan([note(0), note(7), note(5)], [note(9)])).toEqual([5, 9])
    expect(frettedSpan([note(0)], [])).toBeNull()
  })
  it('zooms from the whole neck to a third', () => {
    expect([0, 1.234, 9, NaN].map(clampNeckZoom)).toEqual([1, 1.23, 3, 1])
  })
})

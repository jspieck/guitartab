import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../src/services/audio/audioGraph', () => ({ audioGraph: { getCurrentTime: () => 10 } }))
vi.mock('../src/services/editor/playbackController', () => ({
  hasBeenJumped: () => false,
  setJumped: vi.fn(),
  movePlayBackBarToBeat: vi.fn(),
  movePlayBackBarToPosition: vi.fn(),
  movePlayBackBarToPosInBlock: vi.fn(),
}))
vi.mock('../src/services/editor/navigationController', () => ({ scrollToSvgPos: vi.fn() }))
vi.mock('../src/stores/song', async () => {
  const { createSongMock } = await import('./helpers/songMock')
  const tracks = [
    { strings: [40, 45, 50, 55, 59, 64], capo: 0 },
    { strings: [40, 45, 50, 55, 59, 64], capo: 0 },
  ]
  return { default: createSongMock({ tracks, measures: [[[[{ duration: 'q' }]]], [[[{ duration: 'q' }]]]] }) }
})

import Song from '../src/stores/song'
import Settings from '../src/stores/settingsState'
import { tabLayout } from '../src/stores/tabLayoutState'
import { playhead } from '../src/services/playback/playhead'
import * as playbackController from '../src/services/editor/playbackController'

/**
 * Bug: after a track switch while playing, the playhead vanished. The first beat of the new
 * track was reached before its rows were laid out, and the animation loop stopped for good.
 */
describe('playhead after a track switch', () => {
  let frames: FrameRequestCallback[]

  beforeEach(() => {
    frames = []
    vi.stubGlobal('window', { requestAnimationFrame: (cb: FrameRequestCallback) => frames.push(cb) })
    Settings.songPlaying = true
    Song.currentTrackId = 0
    Song.currentVoiceId = 0
    playhead.reset()
    vi.mocked(playbackController.movePlayBackBarToPosInBlock).mockClear()
  })

  afterEach(() => {
    Settings.songPlaying = false
    playhead.start() // runs one frame: sees songPlaying false and stops
    vi.unstubAllGlobals()
  })

  const queue = (time: number) =>
    playhead.queueBeat({
      notes: [],
      time,
      block: 0,
      voiceId: 0,
      beat: 0,
      nextBlock: 0,
      nextBeat: 0,
      nextTime: time + 1,
    })

  it('keeps animating when a reached beat has no row laid out yet', () => {
    tabLayout.blockToRow = []
    queue(1)
    playhead.start()
    expect(frames).toHaveLength(1)
  })

  it('drops the old track beats at once and shows the song position until a new beat arrives', () => {
    tabLayout.blockToRow = []
    queue(1)
    Song.currentTrackId = 1
    playhead.followTrackChange(() => ({ blockId: 3, positionInBlock: 0.5 }))
    playhead.start()
    expect(playhead.block).toBe(-1) // the old track's beat was not taken
    expect(playbackController.movePlayBackBarToPosInBlock).toHaveBeenCalledWith(1, 3, 0, 32, 0)
    expect(frames).toHaveLength(1)
  })

  it('a hidden page (no frames): pausing knows the beat, starting again leaves one loop', () => {
    tabLayout.blockToRow = []
    playhead.start()
    queue(1)
    playhead.catchUp()
    expect(playhead.block).toBe(0)
    queue(2) // left over from before the pause
    playhead.start()
    expect(playhead.block).toBe(-1)
    expect(frames).toHaveLength(2)
    frames[0](0) // the old loop's frame, when the page shows again
    expect(frames).toHaveLength(2)
    frames[1](0)
    expect(frames).toHaveLength(3)
  })
})

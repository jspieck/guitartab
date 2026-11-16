import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Song from '../src/stores/song'
import { selectionState, resetSelectionState } from '../src/stores/selectionState'
import { playbackLoopState } from '../src/stores/playbackLoopState'
import { sequencerState, setSequencerIndicator } from '../src/stores/sequencerState'
import {
  applyRangeAsLoop,
  clearRange,
  currentLoopInterval,
  extendRange,
  startRange,
} from '../src/services/editor/rangeSelection'
import { switchTrack } from '../src/services/editor/trackLoading'
import { DeleteTrackModalHandler } from '../src/services/dialogs/deleteTrackModalHandler'
import { editorStateProblems } from '../src/services/editor/editorStateCheck'

vi.mock('../src/services/audio/audioGraph', () =>
  import('./helpers/legacyMocks').then((m) => m.audioGraphModule),
)
vi.mock('../src/services/playback', () => import('./helpers/legacyMocks').then((m) => m.playbackModule))
vi.mock('../src/services/midi/liveInput', () =>
  import('./helpers/legacyMocks').then((m) => m.liveInputModule),
)
// layout and rendering are not under test here
vi.mock('../src/services/editor/layoutInvalidation', () => ({ redrawTrack: vi.fn() }))
vi.mock('../src/services/editor/renderCommands', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/services/editor/renderCommands')>()),
  requestTrackDeleteRender: vi.fn(),
}))

/**
 * State that holds a track number (loop, cursor, sequencer indicator) when the shown track
 * changes. Bugs: the loop vanished on a track switch, the sequencer indicator kept an old
 * track row, deleting a track left the loop and indicator on stale track numbers.
 */

const beat = (duration: string, fret?: number) => ({
  ...Song.defaultMeasure(),
  duration: duration as never,
  notes: fret == null ? [] : [{ ...Song.defaultNote(), fret }],
})

/** Adds a track by copying track 0's structure (bars of whole rests). */
function addTrack(): number {
  const id = Song.measures.length
  Song.measures.push(Song.measures[0].map((voices) => voices.map(() => [beat('wr')])))
  Song.tracks.push({ ...Song.tracks[0], name: `Track ${id + 1}` })
  Song.playBackInstrument.push({ ...Song.playBackInstrument[0] })
  return id
}

describe('track switching keeps track-bound state consistent', () => {
  beforeEach(() => {
    Song.initEmptySong()
    resetSelectionState()
    clearRange()
    Song.currentTrackId = 0
    Song.currentVoiceId = 0
    setSequencerIndicator(0, 0)
    // track 0, bar 0: q(5) q- h(7); bar 1: w-
    Song.measures[0][0][0] = [beat('q', 5), beat('qr'), beat('h', 7)]
    Song.measures[0][1][0] = [beat('wr')]
    addTrack()
    // track 1, bar 0: h q q (other beat numbers at the same times)
    Song.measures[1][0][0] = [beat('h', 1), beat('q', 2), beat('q', 3)]
  })

  // whatever happened, cursor, loop and indicator point at the shown track
  afterEach(() => {
    expect(editorStateProblems()).toEqual([])
  })

  function loopTrack0Beat1ToBar1(): void {
    startRange(0, 0, 0, 1)
    extendRange(0, 1, 0, 0)
    applyRangeAsLoop()
  }

  it('keeps the loop on a track switch, re-anchored on the new track at the same times', () => {
    loopTrack0Beat1ToBar1()
    const before = currentLoopInterval()!
    switchTrack(1, 0)

    const after = currentLoopInterval()
    expect(after).not.toBeNull()
    expect(playbackLoopState.active).toBe(true)
    // song time unchanged, so playback loops exactly as before
    expect(after).toMatchObject({
      trackId: 1,
      startBlock: before.startBlock,
      startRatio: before.startRatio,
      endBlock: before.endBlock,
      endRatio: before.endRatio,
    })
    // 0.25 into bar 0 lies inside track 1's half note (beat 0)
    expect(after!.startBeat).toBe(0)
    expect(selectionState.rangeStart).toMatchObject({ trackId: 1, blockId: 0, beatId: 0 })
    expect(selectionState.rangeEnd).toMatchObject({ trackId: 1, blockId: 1, beatId: 0 })
  })

  it('keeps the loop when switching back and forth', () => {
    loopTrack0Beat1ToBar1()
    switchTrack(1, 0)
    switchTrack(0, 0)
    expect(currentLoopInterval()).toMatchObject({ trackId: 0, startBlock: 0, startBeat: 1, endBlock: 1 })
  })

  it('drops a range that is only a start click', () => {
    startRange(0, 0, 0, 1)
    switchTrack(1, 0)
    expect(selectionState.rangeStart).toBeNull()
  })

  it('moves the sequencer indicator to the new track row, keeping its bar', () => {
    setSequencerIndicator(0, 1)
    switchTrack(1, 0)
    expect(sequencerState.indicator).toEqual({ trackId: 1, blockId: 1 })
  })

  it('deleting a track before the shown one shifts cursor, loop and indicator down', () => {
    addTrack() // track 2
    switchTrack(2, 0)
    loopTrack0Beat1ToBar1()
    // the loop was set on track 0's beats; re-anchor it on the shown track 2
    switchTrack(1, 0)
    switchTrack(2, 0)

    new DeleteTrackModalHandler()['handleTrackDeletion'](0)

    expect(Song.currentTrackId).toBe(1)
    expect(selectionState.cursor.trackId).toBe(1)
    expect(currentLoopInterval()?.trackId).toBe(1)
    expect(sequencerState.indicator.trackId).toBe(1)
  })

  it('deleting the shown track moves everything to the track before it', () => {
    loopTrack0Beat1ToBar1()
    switchTrack(1, 0)

    new DeleteTrackModalHandler()['handleTrackDeletion'](1)

    expect(Song.currentTrackId).toBe(0)
    expect(selectionState.cursor.trackId).toBe(0)
    expect(currentLoopInterval()).toMatchObject({ trackId: 0, startBeat: 1 })
    expect(sequencerState.indicator.trackId).toBe(0)
  })

  it('deleting a track after the shown one changes nothing', () => {
    loopTrack0Beat1ToBar1()
    new DeleteTrackModalHandler()['handleTrackDeletion'](1)
    expect(Song.currentTrackId).toBe(0)
    expect(currentLoopInterval()).toMatchObject({ trackId: 0, startBeat: 1 })
  })
})

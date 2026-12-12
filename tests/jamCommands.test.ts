import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toRaw } from 'vue'
import Song from '../src/stores/song'
import { songInvariantProblems } from '../src/utils/songInvariants'
import { undoHistory } from '../src/services/editor/editCommands'
import { currentLoopInterval } from '../src/services/editor/rangeSelection'
import { parseProgression } from '../src/services/jam/chordProgression'
import {
  addJamTracks,
  createJamSong,
  songChordLibrary,
  songChordProgression,
  songMeter,
} from '../src/services/jam/jamCommands'
import { diagramOf } from '../src/data/songBuilder'

vi.mock('../src/utils/frameTasks', () => ({
  default: { mutate: (fn: () => void) => fn(), measure: (fn: () => void) => fn() },
}))
vi.mock('../src/services/audio/audioGraph', () =>
  import('./helpers/legacyMocks').then((m) => m.audioGraphModule),
)
vi.mock('../src/services/playback', () => import('./helpers/legacyMocks').then((m) => m.playbackModule))
vi.mock('../src/services/midi/liveInput', () =>
  import('./helpers/legacyMocks').then((m) => m.liveInputModule),
)

const ALL = { guitar: true, keys: true, bass: true, drums: true }
const snapshot = () =>
  JSON.stringify({
    measures: toRaw(Song.measures),
    tracks: toRaw(Song.tracks),
    meta: toRaw(Song.measureMeta),
  })
const invariants = () =>
  songInvariantProblems({
    measures: toRaw(Song.measures),
    measureMeta: toRaw(Song.measureMeta),
    tracks: toRaw(Song.tracks),
  })

describe('jam commands', () => {
  beforeEach(() => {
    Song.initEmptySong()
    undoHistory.clear()
  })

  it('opens a jam as a new song looping its progression', () => {
    createJamSong({
      bars: parseProgression('Am F C G').bars,
      meter: '4/4',
      tempo: 120,
      style: 'rock',
      parts: ALL,
    })
    expect(Song.tracks.map((track) => track.name)).toEqual(['Rhythm Guitar', 'Organ', 'Bass', 'Drums'])
    expect(Song.numMeasures).toBe(5)
    expect(Song.bpm).toBe(120)
    expect(undoHistory.canUndo()).toBe(false)
    expect(currentLoopInterval()).toMatchObject({ startBlock: 0, endBlock: 3 })
    expect(invariants()).toEqual([])
  })

  it('adds tracks to the song as one undo step, extending it to the progression', () => {
    const before = snapshot()
    const tracksBefore = Song.tracks.length
    const barsBefore = Song.numMeasures
    const progression = parseProgression('Am F C G', 4).bars
    expect(progression.length).toBeGreaterThan(barsBefore)
    addJamTracks({ bars: progression, style: 'rock', parts: { ...ALL, keys: false } })
    expect(Song.tracks.length).toBe(tracksBefore + 3)
    expect(Song.numMeasures).toBe(Math.max(barsBefore, progression.length))
    expect(Song.tracks.slice(tracksBefore).map((track) => track.channel.index)).toEqual([1, 3, 9])
    expect(Song.playBackInstrument).toHaveLength(Song.tracks.length)
    expect(invariants()).toEqual([])
    expect(currentLoopInterval()).toMatchObject({ startBlock: 0, endBlock: progression.length - 1 })

    undoHistory.undo()
    expect(snapshot()).toBe(before)
    expect(Song.playBackInstrument).toHaveLength(tracksBefore)
    undoHistory.redo()
    expect(Song.tracks.length).toBe(tracksBefore + 3)
    expect(invariants()).toEqual([])
    expect(undoHistory.canUndo()).toBe(true)
    undoHistory.undo()
    expect(undoHistory.canUndo()).toBe(false)
  })

  it('repeats a short progression over a longer song', () => {
    const bars = Song.numMeasures
    addJamTracks({
      bars: parseProgression('E A').bars,
      style: 'metal',
      parts: { ...ALL, keys: false, guitar: false },
    })
    expect(Song.numMeasures).toBe(bars)
    const bass = Song.measures[Song.tracks.length - 2]
    expect(bass).toHaveLength(bars)
    expect(invariants()).toEqual([])
  })

  it('refuses a song in a time signature the styles do not play', () => {
    for (const meta of Song.measureMeta) {
      meta.numerator = 5
      meta.denominator = 4
    }
    expect(songMeter()).toBeNull()
    expect(() => addJamTracks({ bars: parseProgression('Am').bars, style: 'rock', parts: ALL })).toThrow(
      /time signature/,
    )
  })

  it('reads the song chords and their shapes', () => {
    const shape = diagramOf('Am', { 1: 0, 2: 2, 3: 2, 4: 1, 5: 0 })
    Song.measures[0][1][0][0].chord = shape
    Song.measures[0][3][0][0].chord = diagramOf('F', { 0: 1, 1: 3, 2: 3, 3: 2, 4: 1, 5: 1 })
    Song.chordsMap[0] = new Map([['Am', shape]])
    expect(songChordProgression()).toBe(`| Am | Am | Am | F |${' F |'.repeat(Song.numMeasures - 4)}`)
    expect(songChordLibrary().get('Am')?.frets).toEqual(shape.frets)
  })
})

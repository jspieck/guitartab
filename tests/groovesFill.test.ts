// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toRaw } from 'vue'

/** Filling bars of the song with grooves (Big win 52): real editor commands, one undo step each. */

vi.mock('../src/utils/frameTasks', () => ({
  default: { mutate: (fn: () => void) => fn(), measure: (fn: () => void) => fn() },
}))
vi.mock('../src/services/audio/audioGraph', () =>
  import('./helpers/legacyMocks').then((m) => m.audioGraphModule),
)
vi.mock('../src/services/audio/samplePlayer', () => ({ samplePlayer: { playFret: vi.fn(() => null) } }))
vi.mock('../src/services/playback', () => import('./helpers/legacyMocks').then((m) => m.playbackModule))
vi.mock('../src/services/midi/liveInput', () =>
  import('./helpers/legacyMocks').then((m) => m.liveInputModule),
)

import Song from '../src/stores/song'
import { selectionState } from '../src/stores/selectionState'
import { GROOVES, libraryGroove } from '../src/data/grooves'
import { grooveMeters, type MeterName, parseMeter } from '../src/data/grooves/format'
import { DEFAULT_FILL_OPTIONS, grooveSource } from '../src/data/grooves/plan'
import { undoHistory } from '../src/services/editor/editCommands'
import { extendRange, startRange } from '../src/services/editor/rangeSelection'
import { loadSongIntoEditor } from '../src/services/editor/trackLoading'
import { takeSongInvariantFailures } from '../src/services/editor/songInvariantCheck'
import { fillDrums, grooveTrack, sectionName, targetBars } from '../src/services/grooves/fillCommands'
import { isDrumTrack } from '../src/services/drumMixer'
import { songInvariantProblems } from '../src/utils/songInvariants'
import { insertBars } from '../src/services/editor/measureStructureCommands'

const song = () =>
  JSON.stringify([
    toRaw(Song.tracks),
    toRaw(Song.measures),
    toRaw(Song.measureMeta),
    Song.chordsMap.length,
    Song.playBackInstrument,
  ])
const rock = grooveSource(libraryGroove('rock-eighths'))
const hitsIn = (trackId: number, blockId: number) =>
  toRaw(Song.measures)[trackId][blockId][0].flatMap((beat) =>
    Array.from(beat.notes ?? []).flatMap((note) => (note ? [note.fret] : [])),
  )
const marker = (text: string) => ({ text, color: { red: 1, green: 2, blue: 3 } })

/** An empty song of `bars` bars: one guitar track, or one drum track. */
function load(bars: number, meter: MeterName = '4/4', drums = false): void {
  Song.initEmptySong()
  if (drums) {
    Song.tracks[0].primaryChannel = 9
    Song.tracks[0].channel = { index: 9, effectChannel: 9 }
  }
  Song.measureMeta.length = Math.min(Song.measureMeta.length, bars)
  Song.measures[0].length = Song.measureMeta.length
  loadSongIntoEditor(0)
  if (Song.measureMeta.length < bars) insertBars(1, bars - Song.measureMeta.length)
  Song.measureMeta.forEach((meta, blockId) => {
    Object.assign(meta, parseMeter(meter))
    Song.measures[0][blockId].forEach((_, voiceId) => Song.initEmptyMeasure(0, blockId, voiceId))
  })
  undoHistory.clear()
}

beforeEach(() => load(8))

describe('filling with a groove', () => {
  it('a song without drums gets a drum track; one undo takes both back, redo brings both', () => {
    const before = song()
    const result = fillDrums(rock, targetBars('song')!, DEFAULT_FILL_OPTIONS)
    expect(result).toEqual({ trackId: 1, addedTrack: true, filled: 8, skipped: [] })
    expect(isDrumTrack(1)).toBe(true)
    expect(Song.currentTrackId).toBe(0)
    expect(hitsIn(1, 7).length).toBeGreaterThan(5)
    const after = song()
    undoHistory.undo()
    expect(song()).toBe(before)
    expect(undoHistory.undo()).toBeFalsy()
    undoHistory.redo()
    expect(song()).toBe(after)
    expect(takeSongInvariantFailures()).toEqual([])
  })

  it('32 bars of a drum track are one undo that restores the song exactly', () => {
    load(32, '4/4', true)
    // something to lose: another groove, whose drums are not all on the default lines
    fillDrums(grooveSource(libraryGroove('bossa')), { first: 0, last: 31 }, DEFAULT_FILL_OPTIONS)
    Song.measures[0][3][0][0].text = 'Here'
    const before = song()
    expect(fillDrums(rock, targetBars('song')!, DEFAULT_FILL_OPTIONS)?.filled).toBe(32)
    expect(Song.measures[0][3][0][0].text).toBeUndefined()
    const after = song()
    expect(after).not.toBe(before)
    undoHistory.undo()
    expect(song()).toBe(before)
    undoHistory.redo()
    expect(song()).toBe(after)
  })

  it('fills the selected bars, the section or the song', () => {
    load(8, '4/4', true)
    expect(targetBars('section')).toBeNull()
    Song.measureMeta[2].marker = marker('Verse')
    Song.measureMeta[5].marker = marker('Chorus')
    Object.assign(selectionState.cursor, { trackId: 0, blockId: 6, beatId: 0 })
    expect(targetBars('selection')).toEqual({ first: 6, last: 6 })
    expect(targetBars('section')).toMatchObject({ first: 5, last: 7 })
    expect(sectionName()).toBe('Chorus')
    expect(targetBars('song')).toEqual({ first: 0, last: 7 })
    startRange(0, 3, 0, 0)
    extendRange(0, 1, 0, 0)
    expect(targetBars('selection')).toEqual({ first: 1, last: 3 })
    fillDrums(rock, targetBars('selection')!, DEFAULT_FILL_OPTIONS)
    const filled = Song.measures[0].flatMap((_, blockId) => (hitsIn(0, blockId).length > 0 ? [blockId] : []))
    expect(filled).toEqual([1, 2, 3])
  })

  it('leaves bars in other time signatures as they are and names them', () => {
    Object.assign(Song.measureMeta[2], { numerator: 7, denominator: 8 })
    const result = fillDrums(rock, { first: 2, last: 2 }, DEFAULT_FILL_OPTIONS)
    expect(result).toBeNull()
    expect(grooveTrack()).toBe(-1)
    expect(undoHistory.peek()).toBeFalsy()
  })

  const cases = GROOVES.flatMap((groove) => grooveMeters(groove).map((meter) => [groove.id, meter] as const))
  it.each(cases)('%s in %s keeps the song checks, straight, busy and with intro and ending', (id, meter) => {
    const source = grooveSource(libraryGroove(id))
    load(16, meter, true)
    const problemsBefore = songInvariantProblems(toRaw(Song) as never)
    for (const options of [
      { ...DEFAULT_FILL_OPTIONS, intro: true, ending: true },
      { ...DEFAULT_FILL_OPTIONS, density: 'busy', hands: 'toms' },
      { ...DEFAULT_FILL_OPTIONS, density: 'sparse', hands: 'ride', fillEvery: 8 },
    ] as const) {
      expect(fillDrums(source, { first: 0, last: 15 }, options)?.filled).toBe(16)
      expect(songInvariantProblems(toRaw(Song) as never)).toEqual(problemsBefore)
      expect(takeSongInvariantFailures()).toEqual([])
    }
    const before = song()
    undoHistory.undo()
    undoHistory.redo()
    expect(song()).toBe(before)
  })
})

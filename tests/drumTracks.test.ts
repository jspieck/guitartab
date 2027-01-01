// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toRaw } from 'vue'
import type { Beat } from '../src/types/song'

/** Drum tracks in the editor: hits, the step grid and the drum map, each as one undo step. */

vi.mock('../src/utils/frameTasks', () => ({
  default: { mutate: (fn: () => void) => fn(), measure: (fn: () => void) => fn() },
}))
vi.mock('../src/services/audio/audioGraph', () =>
  import('./helpers/legacyMocks').then((m) => m.audioGraphModule),
)
const { playFret } = vi.hoisted(() => ({ playFret: vi.fn(() => null) }))
vi.mock('../src/services/audio/samplePlayer', () => ({ samplePlayer: { playFret } }))
vi.mock('../src/services/playback', () => import('./helpers/legacyMocks').then((m) => m.playbackModule))
vi.mock('../src/services/midi/liveInput', () =>
  import('./helpers/legacyMocks').then((m) => m.liveInputModule),
)

import Song from '../src/stores/song'
import { selectionState } from '../src/stores/selectionState'
import { undoHistory } from '../src/services/editor/editCommands'
import { loadSongIntoEditor } from '../src/services/editor/trackLoading'
import {
  drumHitCounts,
  drumMapOf,
  setDrumMap,
  toggleDrumAtCursor,
  toggleDrumHit,
} from '../src/services/editor/drumTracks'
import { drumGridOf, setDrumGridCells } from '../src/services/editor/drumGridEditing'
import {
  fittingStep,
  GRID_STEPS,
  type HitStrength,
  readDrumGrid,
  stepFitsBar,
  splitIntoNoteValues,
  writeDrumGrid,
} from '../src/utils/drumGrid'
import { songInvariantProblems } from '../src/utils/songInvariants'
import { takeSongInvariantFailures } from '../src/services/editor/songInvariantCheck'

const [KICK, SNARE, HAT, COWBELL] = [36, 38, 42, 56]
const here = { trackId: 0, blockId: 0, voiceId: 0 }
const beats = () => Song.measures[0][0][0]
const text = () =>
  beats().map((beat) => {
    const hits = Array.from(beat.notes ?? []).flatMap((note) => (note ? [note.fret] : []))
    return `${beat.duration}${beat.dotted ? '.' : ''}${hits.length > 0 ? `:${hits.join('+')}` : ''}`
  })
const song = () => JSON.stringify([toRaw(Song.measures), Song.tracks[0].drumMap, Song.tracks[0].numStrings])
/** One cell of the grid in bar 1. */
const setDrumGridCell = (
  at: typeof here,
  stepTicks: number,
  step: number,
  midi: number,
  on: boolean | HitStrength,
) =>
  setDrumGridCells(at, stepTicks, [{ blockId: at.blockId, step, midi }], on === true ? 'normal' : on || null)
const hit = (beatId: number, midi: number, on?: boolean) => toggleDrumHit({ ...here, beatId }, midi, on)

/** One empty bar of a drum track (General MIDI's percussion channel). */
function loadDrumBar(numerator = 4, denominator = 4): void {
  Song.initEmptySong()
  Song.tracks[0].primaryChannel = 9
  Song.tracks[0].channel = { index: 9, effectChannel: 9 }
  Object.assign(Song.measureMeta[0], { numerator, denominator })
  Song.measures[0][0].forEach((_, voiceId) => Song.initEmptyMeasure(0, 0, voiceId))
  loadSongIntoEditor(0)
}

beforeEach(() => {
  loadDrumBar()
  undoHistory.clear()
  playFret.mockClear()
  Object.assign(selectionState.cursor, { ...here, beatId: 0, string: 0 })
})

describe('drum hits', () => {
  it('turns a hit on and off, plays it only when it starts, and undoes in one step', () => {
    const empty = song()
    expect(hit(0, KICK)).toBe(true)
    expect(playFret).toHaveBeenCalledTimes(1)
    expect(beats()[0].notes[drumMapOf(0)!.indexOf(KICK)]).toMatchObject({ fret: KICK, string: 0 })
    undoHistory.undo()
    expect(song()).toBe(empty)
    undoHistory.redo()
    expect(hit(0, KICK)).toBe(false)
    expect(playFret).toHaveBeenCalledTimes(1)
    expect(drumHitCounts(0).size).toBe(0)
  })

  it('`on` sets a hit whatever it was', () => {
    expect(hit(0, SNARE, true)).toBe(true)
    expect(hit(0, SNARE, true)).toBe(true)
    expect(drumHitCounts(0).get(SNARE)).toBe(1)
    expect(hit(0, SNARE, false)).toBe(false)
    expect(hit(0, SNARE, false)).toBe(false)
    expect(drumHitCounts(0).size).toBe(0)
  })

  it('a drum without a line gets one, and the other hits move with their lines', () => {
    hit(0, KICK)
    hit(0, HAT)
    const before = song()
    const lines = Song.tracks[0].numStrings
    hit(0, COWBELL)
    expect(Song.tracks[0].numStrings).toBe(lines + 1)
    for (const midi of [KICK, HAT, COWBELL]) {
      const line = drumMapOf(0)!.indexOf(midi)
      expect(beats()[0].notes[line]).toMatchObject({ fret: midi, string: line })
    }
    undoHistory.undo()
    expect(song()).toBe(before)
  })

  it('a hit at the cursor moves the cursor to its line; other tracks refuse', () => {
    expect(toggleDrumAtCursor(SNARE)).toBe(true)
    expect(drumHitCounts(0).get(SNARE)).toBe(1)
    Song.playBackInstrument[0].instrument = 'guitar'
    Song.tracks[0].channel.index = 0
    expect(toggleDrumAtCursor(SNARE)).toBe(false)
    expect(hit(0, SNARE)).toBe(false)
    expect(drumMapOf(0)).toBeNull()
    expect(setDrumMap(0, [KICK])).toBe(false)
    expect(setDrumGridCell(here, 4, 0, KICK, true)).toBe(false)
  })
})

describe('the drum map', () => {
  it('reordering moves the hits, removing a drum deletes its hits, undo brings both back', () => {
    hit(0, KICK)
    hit(1, SNARE)
    hit(1, HAT)
    const before = song()
    const map = [...drumMapOf(0)!].reverse()
    expect(setDrumMap(0, map)).toBe(true)
    expect(beats()[0].notes[map.indexOf(KICK)]).toMatchObject({ fret: KICK, string: map.indexOf(KICK) })
    undoHistory.undo()
    expect(song()).toBe(before)

    selectionState.cursor.string = drumMapOf(0)!.length - 1
    setDrumMap(0, [SNARE, HAT])
    expect([...drumHitCounts(0)].sort()).toEqual([
      [SNARE, 1],
      [HAT, 1],
    ])
    expect(beats()[0].duration.endsWith('r')).toBe(true)
    expect(selectionState.cursor.string).toBe(1)
    undoHistory.undo()
    expect(song()).toBe(before)
    expect(setDrumMap(0, [])).toBe(false)
  })
})

describe('the step grid', () => {
  it('writes a bar from its cells and reads the same cells back', () => {
    const cells: [number, number][] = [
      [2, SNARE],
      [2, HAT],
      [5, KICK],
      [12, SNARE],
    ]
    for (const [step, midi] of cells) setDrumGridCell(here, GRID_STEPS.s, step, midi, true)
    expect(text()).toEqual(['er', `e.:${SNARE}+${HAT}`, `q.:${KICK}`, 'sr', `q:${SNARE}`])
    const { hits, offGrid, steps } = drumGridOf(here, GRID_STEPS.s)
    expect(steps).toBe(16)
    expect(offGrid).toBe(false)
    expect(hits.flatMap((drums, step) => [...drums.keys()].map((midi) => [step, midi]))).toEqual(cells)

    const before = song()
    setDrumGridCell(here, GRID_STEPS.s, 5, KICK, false)
    expect(drumHitCounts(0).has(KICK)).toBe(false)
    undoHistory.undo()
    expect(song()).toBe(before)
  })

  it('keeps the note and the beat data of hits that stay', () => {
    setDrumGridCell(here, GRID_STEPS.e, 0, SNARE, true)
    beats()[0].text = 'Fill'
    beats()[0].notes.find((note) => note != null)!.ghost = true
    setDrumGridCell(here, GRID_STEPS.e, 3, KICK, true)
    expect(beats()[0].text).toBe('Fill')
    expect(beats()[0].notes.find((note) => note != null)?.ghost).toBe(true)
  })

  it('a step outside the bar changes nothing', () => {
    const before = song()
    expect(setDrumGridCell(here, GRID_STEPS.s, 16, KICK, true)).toBe(false)
    expect(song()).toBe(before)
  })

  it.each([
    [3, 16],
    [5, 16],
    [7, 16],
    [7, 32],
    [9, 32],
    [3, 4],
    [7, 8],
  ])('never overfills a %i/%i bar, with any step', (numerator, denominator) => {
    for (const stepTicks of Object.values(GRID_STEPS)) {
      if (!stepFitsBar(stepTicks, (numerator * 64) / denominator)) continue
      loadDrumBar(numerator, denominator)
      const problemsBefore = songInvariantProblems(toRaw(Song) as never)
      const { steps } = drumGridOf(here, stepTicks)
      for (let step = 0; step < steps; step += 1) setDrumGridCell(here, stepTicks, step, KICK, true)
      expect(songInvariantProblems(toRaw(Song) as never), `step ${stepTicks}`).toEqual(problemsBefore)
      expect(takeSongInvariantFailures()).toEqual([])
    }
  })

  it('marks hits between the steps, and moves them onto the grid when writing', () => {
    const make = { beat: () => Song.defaultMeasure(), note: () => Song.defaultNote() }
    const triplet = [0, 1, 2].map(() => {
      const beat: Beat = { ...make.beat(), duration: 'e', tuplet: 3 }
      beat.notes = [{ ...make.note(), fret: KICK }]
      return beat
    })
    const grid = readDrumGrid(triplet, 16, GRID_STEPS.s)
    expect(grid.offGrid).toBe(true)
    const written = writeDrumGrid(
      triplet,
      grid.hits,
      { barTicks: 16, stepTicks: GRID_STEPS.s },
      () => 0,
      make,
    )
    expect(written.every((beat) => beat.tuplet == null)).toBe(true)
    expect(readDrumGrid(written, 16, GRID_STEPS.s)).toEqual({ ...grid, offGrid: false })
  })

  it('writes ghosts and accents, and changes only how hard a hit is', () => {
    setDrumGridCell(here, GRID_STEPS.s, 0, SNARE, 'ghost')
    setDrumGridCell(here, GRID_STEPS.s, 4, SNARE, 'accent')
    const strengths = () => drumGridOf(here, GRID_STEPS.s).hits.flatMap((drums) => [...drums.values()])
    expect(strengths()).toEqual(['ghost', 'accent'])
    setDrumGridCell(here, GRID_STEPS.s, 0, SNARE, 'accent')
    expect(strengths()).toEqual(['accent', 'accent'])
    expect(setDrumGridCell(here, GRID_STEPS.s, 0, SNARE, 'accent')).toBe(false)
    setDrumGridCell(here, GRID_STEPS.s, 0, SNARE, 'normal')
    expect(strengths()).toEqual(['normal', 'accent'])
  })

  it('writes triplets as complete groups and reads the same cells back', () => {
    for (const step of [0, 2, 3, 5, 6, 9, 10, 11]) setDrumGridCell(here, GRID_STEPS.e3, step, HAT, true)
    expect(text()).toEqual([
      ...[`q:${HAT}`, `e:${HAT}`, `q:${HAT}`, `e:${HAT}`, `q:${HAT}`],
      ...[`e:${HAT}`, `e:${HAT}`, `e:${HAT}`],
    ])
    expect(beats().map((beat) => beat.tuplet)).toEqual([3, 3, 3, 3, null, 3, 3, 3])
    const { hits, offGrid } = drumGridOf(here, GRID_STEPS.e3)
    expect(offGrid).toBe(false)
    expect(hits.flatMap((drums, step) => (drums.size > 0 ? [step] : []))).toEqual([0, 2, 3, 5, 6, 9, 10, 11])
    expect(takeSongInvariantFailures()).toEqual([])
    expect(fittingStep([{ beats: beats(), barTicks: 64 }])).toBe('e3')
  })

  it('every pattern of triplet sixteenths keeps the bar whole', () => {
    for (let mask = 0; mask < 64; mask += 1) {
      loadDrumBar(2, 4)
      const cells = [0, 1, 2, 3, 4, 5].filter((bit) => mask & (1 << bit))
      const painted = cells.map((step) => ({ blockId: 0, step: step + 3, midi: SNARE }))
      if (painted.length > 0) expect(setDrumGridCells(here, GRID_STEPS.s3, painted, 'normal')).toBe(true)
      const { hits } = drumGridOf(here, GRID_STEPS.s3)
      expect(hits.flatMap((drums, step) => (drums.size > 0 ? [step - 3] : []))).toEqual(cells)
      expect(takeSongInvariantFailures(), `mask ${mask}`).toEqual([])
    }
  })

  it('splits any length into note values that add up', () => {
    const ticks = { w: 64, h: 32, q: 16, e: 8, s: 4, t: 2 } as Record<string, number>
    for (let length = 2; length <= 128; length += 1) {
      const sum = splitIntoNoteValues(length).reduce(
        (total, { duration, dotted }) => total + ticks[duration] * (dotted ? 1.5 : 1),
        0,
      )
      // One tick is shorter than the shortest note: only that may be left over.
      expect(length - sum, String(length)).toBeLessThanOrEqual(1)
      expect(length - sum).toBeGreaterThanOrEqual(0)
    }
  })
})

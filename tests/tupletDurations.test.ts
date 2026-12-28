// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import { toRaw } from 'vue'
import type { Beat } from '../src/types/song'

/**
 * Every length change on every beat of every tuplet: the group must stay complete and the bar
 * exactly full, or the change is refused and nothing moves. Exhaustive, because the rules for
 * dotted lengths inside tuplets (`changeBeatDuration`) have a branch per remainder.
 */

vi.mock('../src/utils/frameTasks', () => ({
  default: { mutate: (fn: () => void) => fn(), measure: (fn: () => void) => fn() },
}))
vi.mock('../src/services/audio/audioGraph', () =>
  import('./helpers/legacyMocks').then((m) => m.audioGraphModule),
)
vi.mock('../src/services/audio/samplePlayer', () => ({ samplePlayer: { playFret: () => null } }))
vi.mock('../src/services/playback', () => import('./helpers/legacyMocks').then((m) => m.playbackModule))
vi.mock('../src/services/midi/liveInput', () =>
  import('./helpers/legacyMocks').then((m) => m.liveInputModule),
)

import Song from '../src/stores/song'
import { selectionState } from '../src/stores/selectionState'
import { noteInputState } from '../src/stores/noteInputState'
import { undoHistory } from '../src/services/editor/editCommands'
import { clearRange } from '../src/services/editor/rangeSelection'
import { loadSongIntoEditor } from '../src/services/editor/trackLoading'
import { handleKeyDown } from '../src/services/editor/keyboardDispatch'
import { noteLengthSpecialSelect } from '../src/services/editor/durationModifierCommands'
import { takeSongInvariantFailures } from '../src/services/editor/songInvariantCheck'
import { songInvariantProblems } from '../src/utils/songInvariants'
import { voiceTicks } from '../src/services/editor/barFilling'
import Duration from '../src/utils/duration'

function beat(duration: string, fret: number | null, extra: Partial<Beat> = {}): Beat {
  const made = Song.defaultMeasure()
  made.duration = duration as Beat['duration']
  made.notes = fret == null ? [] : [{ ...Song.defaultNote(), fret }, null, null, null, null, null]
  return Object.assign(made, extra)
}

/** `pairs`: also a second change on top of every first one. */
const CASES: { tuplet: number; duration: string; rest: string; pairs?: boolean }[] = [
  { tuplet: 3, duration: 'q', rest: 'hr' },
  { tuplet: 3, duration: 'e', rest: 'hr', pairs: true },
  { tuplet: 3, duration: 's', rest: 'hr' },
  { tuplet: 5, duration: 'e', rest: 'hr' },
  { tuplet: 5, duration: 's', rest: 'hr', pairs: true },
  { tuplet: 6, duration: 'e', rest: 'hr' },
  { tuplet: 7, duration: 's', rest: 'hr' },
  // The shortest notes: dots leave less than a 128th over, which no rest can fill.
  { tuplet: 3, duration: 'z', rest: 'hr', pairs: true },
  { tuplet: 5, duration: 'o', rest: 'hr', pairs: true },
]
const LENGTHS = ['h', 'q', 'e', 's', 't', '.', '..'] as const

const bar = () => toRaw(Song.measures)[0][0][0]
const text = () =>
  bar()
    .map((b) => `${b.duration}${b.dotted ? '.' : ''}${b.doubleDotted ? '..' : ''}/${b.tuplet ?? 0}`)
    .join(' ')

function setUp({ tuplet, duration, rest }: (typeof CASES)[number], notes: boolean[]): void {
  Song.initEmptySong()
  Song.numMeasures = 1
  Song.measures[0].length = 1
  Song.measureMeta.length = 1
  const beats = notes.map((note, i) =>
    beat(note ? duration : `${duration}r`, note ? i + 1 : null, { tuplet }),
  )
  const group = Duration.tupletToNumOfSubstitutedNotes(tuplet) * Duration.getDurationOfType(duration)
  Song.measures[0][0] = [[...beats, beat(rest, null)], [beat('wr', null)]]
  // the group and the half rest, filled up to a whole bar by loading
  expect(group).toBeLessThanOrEqual(32)
  loadSongIntoEditor(0)
  undoHistory.clear()
  clearRange()
  selectionState.hasExplicitSelection = true
}

function change(beatId: number, length: (typeof LENGTHS)[number]): void {
  Object.assign(selectionState.cursor, { trackId: 0, blockId: 0, voiceId: 0, beatId, string: 0 })
  noteInputState.noteLength = Duration.typeToString(Duration.getDurationOfType(bar()[beatId].duration))
  if (length === '.' || length === '..') {
    noteLengthSpecialSelect(length === '.' ? 'dotted' : 'doubleDotted', 3, null)
  } else {
    handleKeyDown(new KeyboardEvent('keydown', { key: length, code: `Key${length.toUpperCase()}` }))
  }
}

describe('dots on short plain notes', () => {
  it('refuses a dot that leaves less than a 128th over', () => {
    Song.initEmptySong()
    Song.numMeasures = 1
    Song.measures[0].length = 1
    Song.measureMeta.length = 1
    // 1.75 ticks from two rests of 1 leaves a quarter of a tick.
    const short = [beat('t', 1), beat('zr', null), beat('zr', null), beat('t', 2)]
    Song.measures[0][0] = [[...short, beat('hr', null)], [beat('wr', null)]]
    loadSongIntoEditor(0)
    undoHistory.clear()
    clearRange()
    const start = text()
    change(1, '..')
    expect(text()).toBe(start)
    expect(takeSongInvariantFailures()).toEqual([])
    expect(songInvariantProblems(toRaw(Song) as never)).toEqual([])
    expect(voiceTicks(0, 0, 0)).toBeCloseTo(64, 6)
    expect(bar().every((b) => b.duration.replace('r', '').length === 1)).toBe(true)
  })
})

describe('changing lengths inside a tuplet', () => {
  it.each(CASES)('$tuplet-tuplet of $duration', (testCase) => {
    const { tuplet } = testCase
    // (pairs only where there are rests to take: without any, nearly every change is refused)
    const layouts = [
      ...(testCase.pairs ? [] : [new Array<boolean>(tuplet).fill(true)]),
      Array.from({ length: tuplet }, (_, i) => i === 0),
      Array.from({ length: tuplet }, (_, i) => i % 2 === 0),
    ]
    const failures: string[] = []
    let changed = 0
    for (const notes of layouts) {
      for (let beatId = 0; beatId < tuplet; beatId += 1) {
        for (const first of LENGTHS) {
          for (const second of testCase.pairs ? [null, ...LENGTHS] : [null]) {
            setUp(testCase, notes)
            const start = text()
            const frets = notes.flatMap((note, i) => (note ? [i + 1] : []))
            change(beatId, first)
            if (second != null) change(beatId, second)
            const after = text()
            if (after !== start) changed += 1
            const where = `${start} | beat ${beatId}: ${first} ${second ?? ''} -> ${after}`
            const problems = [...takeSongInvariantFailures(), ...songInvariantProblems(toRaw(Song) as never)]
            if (problems.length > 0) failures.push(`${where}\n  ${problems[0]}`)
            else if (Math.abs(voiceTicks(0, 0, 0) - 64) > 0.01)
              failures.push(`${where}\n  holds ${voiceTicks(0, 0, 0)} of 64 ticks`)
            const kept = bar().flatMap((b) => (b.notes ?? []).flatMap((note) => (note ? [note.fret] : [])))
            if (kept.join() !== frets.join()) failures.push(`${where}\n  notes ${kept} instead of ${frets}`)
            while (undoHistory.canUndo()) undoHistory.undo()
            if (text() !== start) failures.push(`${where}\n  undo gives ${text()}`)
            takeSongInvariantFailures()
          }
        }
      }
    }
    expect(failures.slice(0, 6).join('\n'), `${failures.length} broken`).toBe('')
    expect(changed).toBeGreaterThan(3)
  })
})

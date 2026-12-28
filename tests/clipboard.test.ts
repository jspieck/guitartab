// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toRaw } from 'vue'
import type { Beat } from '../src/types/song'

/** Copy, cut and paste: which beats, where they land, and the edges (bar lines, tuplets, other tracks). */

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
import { undoHistory } from '../src/services/editor/editCommands'
import { applyRangeAsLoop, clearRange, extendRange, startRange } from '../src/services/editor/rangeSelection'
import { loadSongIntoEditor, switchTrack } from '../src/services/editor/trackLoading'
import { createNewTrack } from '../src/services/editor/measureStructureCommands'
import {
  clipboardBeats,
  copyRange,
  cutRange,
  pasteAsNewBars,
  pasteRange,
} from '../src/services/editor/clipboard'
import { setDrumMap, toggleDrumHit } from '../src/services/editor/drumTracks'
import { songInvariantProblems } from '../src/utils/songInvariants'

function beat(code: string): Beat {
  // 'q5' = quarter on fret 5, 'e3:5' = eighth triplet, 'q.5' dotted, 'hr' = rest
  const [, duration, dot, tuplet, fret] = /^([whqest]r?)(\.?)(?:(\d):)?(\d*)$/.exec(code)!
  const made = Song.defaultMeasure()
  made.duration = duration as Beat['duration']
  made.dotted = dot === '.'
  made.tuplet = tuplet ? Number(tuplet) : null
  made.notes = fret ? new Array(6).fill(null) : []
  if (fret) made.notes[0] = { ...Song.defaultNote(), string: 0, fret: Number(fret) }
  return made
}

function load(...bars: string[]): void {
  Song.initEmptySong()
  Song.numMeasures = bars.length
  Song.measures[0].length = bars.length
  Song.measureMeta.length = bars.length
  bars.forEach((codes, blockId) => {
    Song.measures[0][blockId] = [codes.split(' ').map(beat), [beat('wr')]]
  })
  loadSongIntoEditor(0)
  undoHistory.clear()
  clearRange()
}

const bar = (blockId: number, trackId = 0) =>
  Song.measures[trackId][blockId][0]
    .map((b) => {
      const note = Array.from(b.notes ?? []).find((candidate) => candidate != null)
      const tuplet = b.tuplet ? `${b.tuplet}:` : ''
      return `${b.duration}${b.dotted ? '.' : ''}${tuplet}${note ? `${note.fret}${note.tied ? '~' : ''}` : ''}`
    })
    .join(' ')
const bars = () => Song.measures[0].map((_, blockId) => bar(blockId))
const cursor = (blockId: number, beatId: number, trackId = 0) =>
  Object.assign(selectionState.cursor, { trackId, voiceId: 0, blockId, beatId, string: 0 })
function select(from: [number, number], to: [number, number]): void {
  startRange(0, from[0], 0, from[1])
  extendRange(0, to[0], 0, to[1])
}
const problems = () => songInvariantProblems(toRaw(Song) as never)

beforeEach(() => {
  selectionState.hasExplicitSelection = true
})

describe('copy', () => {
  it('takes the range over bars, either way round, or the beat at the cursor', () => {
    load('q1 q2 q3 q4', 'q5 q6 q7 q8', 'q9 q10 q11 q12')
    select([0, 2], [2, 0])
    copyRange()
    const frets = () => clipboardBeats().map((b) => b.notes[0]?.fret)
    expect(frets()).toEqual([3, 4, 5, 6, 7, 8, 9])
    select([2, 0], [0, 2])
    copyRange()
    expect(frets()).toEqual([3, 4, 5, 6, 7, 8, 9])
    clearRange()
    cursor(1, 1)
    copyRange()
    expect(frets()).toEqual([6])
  })

  it('takes whole tuplets, but not the tuplet next door', () => {
    load('e3:1 e3:2 e3:3 e3:4 e3:5 e3:6 hr')
    cursor(0, 4)
    copyRange()
    expect(clipboardBeats().map((b) => b.notes[0]?.fret)).toEqual([4, 5, 6])
  })

  it('is a snapshot: later edits do not reach it', () => {
    load('q1 q2 hr')
    cursor(0, 0)
    copyRange()
    Song.measures[0][0][0][0].notes[0]!.fret = 9
    expect(clipboardBeats()[0].notes[0]?.fret).toBe(1)
  })
})

describe('cut', () => {
  it('leaves rests of the same lengths, as one undo step, and can be pasted', () => {
    load('q1 e2 e3 h4', 'w5')
    select([0, 1], [0, 2])
    cutRange()
    expect(bars()).toEqual(['q1 er er h4', 'w5'])
    clearRange()
    cursor(1, 0)
    pasteRange()
    expect(bar(1)).toBe('e2 e3 hr.')
    undoHistory.undo()
    undoHistory.undo()
    expect(bars()).toEqual(['q1 e2 e3 h4', 'w5'])
  })

  it('without a range it cuts the beat at the cursor', () => {
    load('q1 q2 hr')
    cursor(0, 1)
    cutRange()
    expect(bar(0)).toBe('q1 qr hr')
    expect(clipboardBeats()).toHaveLength(1)
  })
})

describe('paste', () => {
  const copied = (from: [number, number], to: [number, number]) => {
    select(from, to)
    copyRange()
    clearRange()
  }

  it('splits a note at the bar line with a tie', () => {
    load('h1 h2', 'q5 q6 q7 q8', 'wr')
    copied([0, 0], [0, 0])
    cursor(1, 3)
    pasteRange()
    expect(bars().slice(1)).toEqual(['q5 q6 q7 q1', 'q1~ hr.'])
  })

  it('stops at the end of the range and of the song', () => {
    load('q1 q2 q3 q4', 'q5 q6 q7 q8')
    copied([0, 0], [0, 3])
    select([1, 1], [1, 2])
    applyRangeAsLoop()
    pasteRange()
    expect(bar(1)).toBe('q5 q1 q2 q8')
    clearRange()
    cursor(1, 2)
    pasteRange()
    expect(bar(1)).toBe('q5 q1 q1 q2')
  })

  it.each(['q9 h8 q7', 'e9 e8 h.7', 'h.9 q8'])(
    'of triplets over the bar line into "%s" stays a whole song',
    (target) => {
      load('q3:1 q3:2 q3:3 hr', target, 'w4')
      copied([0, 0], [0, 2])
      for (let beatId = 0; beatId < target.split(' ').length; beatId += 1) {
        const before = bars()
        cursor(1, beatId)
        pasteRange()
        expect(problems(), `beat ${beatId}: ${bars().join(' | ')}`).toEqual([])
        if (undoHistory.peek()) undoHistory.undo()
        expect(bars()).toEqual(before)
      }
    },
  )

  const addTrack = (name: string, numStrings: number, strings: number[]) => {
    createNewTrack(1, { name, channel: name === 'Drums' ? 0 : 33, numStrings, strings })
    undoHistory.clear()
  }
  const pasteInto = (trackId: number) => {
    switchTrack(trackId, 0)
    cursor(0, 0, trackId)
    pasteRange()
    expect(problems()).toEqual([])
  }

  it('onto a track with fewer strings moves notes to a free string at their pitch, or leaves them out', () => {
    load('q1 q2 q3 q4')
    const put = (beatId: number, string: number, fret: number) =>
      (Song.measures[0][0][0][beatId].notes[string] = { ...Song.defaultNote(), string, fret })
    put(0, 4, 1) // C4 (60): the bass's G string (43), fret 17
    put(1, 5, 20) // C6: nowhere on the bass
    Song.measures[0][0][0][2].notes = new Array(6).fill(null)
    put(2, 5, 20) // alone: its beat becomes a rest
    copied([0, 0], [0, 3])
    addTrack('Bass', 4, [28, 33, 38, 43])
    pasteInto(1)
    expect(bar(0, 1)).toBe('q1 q2 qr q4')
    const beats = Song.measures[1][0][0]
    expect(beats[0].notes[3]).toMatchObject({ string: 3, fret: 17 })
    expect(beats[1].notes.filter((note) => note != null)).toHaveLength(1)
    // the clipboard itself is untouched: back on the guitar everything is there
    pasteInto(0)
    expect(Song.measures[0][0][0][1].notes[5]?.fret).toBe(20)
  })

  it('drum hits go to their drum’s line, adding a line in the same undo step', () => {
    load('q1 q2 q3 q4')
    addTrack('Drums', 6, [0, 0, 0, 0, 0, 0])
    switchTrack(1, 0)
    toggleDrumHit({ trackId: 1, blockId: 0, voiceId: 0, beatId: 0 }, 56)
    cursor(0, 0, 1)
    copyRange()
    setDrumMap(1, [42, 36])
    const before = JSON.stringify([Song.measures[1], Song.tracks[1].drumMap])
    pasteInto(1)
    const line = Song.tracks[1].drumMap!.indexOf(56)
    expect(line).toBeGreaterThanOrEqual(0)
    expect(Song.measures[1][0][0][0].notes[line]).toMatchObject({ fret: 56, string: line })
    undoHistory.undo()
    expect(JSON.stringify([Song.measures[1], Song.tracks[1].drumMap])).toBe(before)
  })

  it('refuses notes on a drum track and hits on a guitar, and records nothing', () => {
    load('q1 q2 q3 q4')
    addTrack('Drums', 6, [0, 0, 0, 0, 0, 0])
    copied([0, 0], [0, 3])
    const before = JSON.stringify(Song.measures)
    pasteInto(1)
    pasteAsNewBars()
    expect(JSON.stringify(Song.measures)).toBe(before)
    expect(undoHistory.peek()).toBeFalsy()
  })

  it('as new bars makes room for all of it before the cursor, in one undo step', () => {
    load('q1 q2 q3 q4', 'q5 q6 q7 q8')
    copied([0, 2], [1, 2])
    cursor(1, 1)
    pasteAsNewBars()
    expect(bars()).toEqual(['q1 q2 q3 q4', 'q3 q4 q5 q6', 'q7 hr.', 'q5 q6 q7 q8'])
    expect(selectionState.cursor).toMatchObject({ blockId: 1, beatId: 0 })
    undoHistory.undo()
    expect(bars()).toEqual(['q1 q2 q3 q4', 'q5 q6 q7 q8'])
  })
})

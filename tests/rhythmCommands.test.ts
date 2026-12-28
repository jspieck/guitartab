// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import type { Beat } from '../src/types/song'

/** Rhythm entry at the cursor: inserting and deleting beats, tuplets, slash beats. */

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
import Song from '../src/stores/song'
import { selectionState } from '../src/stores/selectionState'
import { noteInputState } from '../src/stores/noteInputState'
import { notificationState } from '../src/stores/notificationState'
import { undoHistory } from '../src/services/editor/editCommands'
import { applyRangeAsLoop, clearRange, extendRange, startRange } from '../src/services/editor/rangeSelection'
import { loadSongIntoEditor } from '../src/services/editor/trackLoading'
import {
  deleteBeatAtCursor,
  insertBeatAtCursor,
  setTupletAtCursor,
  toggleSlashBeats,
} from '../src/services/editor/rhythmCommands'

/** 'q5' = quarter on fret 5, 'e3:5' = in a triplet, 'qr' = rest, '~' = tied to the note before. */
function beat(code: string): Beat {
  const [, duration, tuplet, fret, tied] = /^([whqest]r?)(?:(\d):)?(\d*)(~?)$/.exec(code)!
  const made = Song.defaultMeasure()
  made.duration = duration as Beat['duration']
  made.tuplet = tuplet ? Number(tuplet) : null
  made.notes = fret ? [{ ...Song.defaultNote(), fret: Number(fret), tied: tied !== '' }] : []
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
  notificationState.text = ''
}

const bar = (blockId = 0) =>
  Song.measures[0][blockId][0]
    .map((b) => {
      const note = b.notes?.[0]
      const fret = note ? `${note.fret}${note.tied ? '~' : ''}` : ''
      return `${b.duration}${b.tuplet ? `${b.tuplet}:` : ''}${fret}`
    })
    .join(' ')
const cursor = (blockId: number, beatId: number) =>
  Object.assign(selectionState.cursor, { trackId: 0, voiceId: 0, blockId, beatId, string: 0 })

describe('inserting a beat', () => {
  it.each([
    // the room comes from the rests at the end, and what is left of them stays
    ['q1 q2 hr', 1, 'q', 'q1 qr q2 qr'],
    ['q1 q2 hr', 0, 'e', 'er q1 q2 qr er'],
    ['q1 q2 qr qr', 1, 'h', 'q1 hr q2'],
    ['q1 q2 hr', 2, 'h', 'q1 q2 hr'],
    ['e3:1 e3:2 e3:3 q4 hr', 3, 'q', 'e3:1 e3:2 e3:3 qr q4 qr'],
  ] as const)('%s, before beat %i, a %s', (before, beatId, length, after) => {
    load(before)
    cursor(0, beatId)
    noteInputState.noteLength = length
    expect(insertBeatAtCursor()).toBe(true)
    expect(bar()).toBe(after)
    undoHistory.undo()
    expect(bar()).toBe(before)
  })

  it.each([
    ['q1 q2 q3 q4', 1, 'q', 'No room in this bar'],
    ['q1 q2 q3 qr', 1, 'h', 'No room in this bar'],
    ['q1 qr h2', 0, 'q', 'No room in this bar'],
    ['h1 q2 er3: er3: er3:', 0, 'q', 'No room in this bar'],
    ['e3:1 e3:2 e3:3 q4 hr', 1, 'q', 'inside a tuplet'],
  ] as const)('is refused in %s, before beat %i, a %s', (before, beatId, length, message) => {
    load(before)
    cursor(0, beatId)
    noteInputState.noteLength = length
    expect(insertBeatAtCursor()).toBe(false)
    expect(bar()).toBe(before)
    expect(notificationState.text).toContain(message)
    expect(undoHistory.canUndo()).toBe(false)
  })
})

describe('deleting a beat', () => {
  it.each([
    ['q1 q2 q3 q4', 1, 'q1 q3 q4 qr'],
    ['q1 q2 h3', 2, 'q1 q2 hr'],
    ['w1', 0, 'wr'],
  ])('%s, beat %i', (before, beatId, after) => {
    load(before)
    cursor(0, beatId)
    expect(deleteBeatAtCursor()).toBe(true)
    expect(bar()).toBe(after)
    expect(selectionState.cursor.beatId).toBeLessThan(Song.measures[0][0][0].length)
    undoHistory.undo()
    expect(bar()).toBe(before)
  })

  it('a note tied to the deleted one becomes a note of its own, in the next bar too', () => {
    load('h1 h1~', 'q5 q6 h7')
    cursor(0, 0)
    deleteBeatAtCursor()
    expect(bar()).toBe('h1 hr')

    load('h1 h2', 'h2~ h3')
    cursor(0, 1)
    deleteBeatAtCursor()
    expect([bar(0), bar(1)]).toEqual(['h1 hr', 'h2 h3'])
    undoHistory.undo()
    expect([bar(0), bar(1)]).toEqual(['h1 h2', 'h2~ h3'])
  })

  it('is refused inside a tuplet', () => {
    load('e3:1 e3:2 e3:3 q4 hr')
    cursor(0, 1)
    expect(deleteBeatAtCursor()).toBe(false)
    expect(notificationState.text).toContain('Remove the tuplet')
    expect(bar()).toBe('e3:1 e3:2 e3:3 q4 hr')
  })
})

describe('tuplets at the cursor', () => {
  it('makes one, replaces it by another count and removes it with the same count, one undo step each', () => {
    load('q1 q2 hr')
    cursor(0, 0)
    setTupletAtCursor(3)
    expect(bar()).toBe('e3:1 er3: er3: q2 hr')
    setTupletAtCursor(5)
    expect(bar()).toBe('s5:1 sr5: sr5: sr5: sr5: q2 hr')
    setTupletAtCursor(5)
    expect(bar()).toBe('q1 q2 hr')
    undoHistory.undo()
    undoHistory.undo()
    expect(bar()).toBe('e3:1 er3: er3: q2 hr')
    undoHistory.undo()
    expect(bar()).toBe('q1 q2 hr')
  })
})

describe('slash beats', () => {
  const slashes = () => Song.measures[0].map((voices) => voices[0].map((b) => (b.slash ? '/' : '.')).join(''))

  it('at the cursor, and over a range that starts and ends inside bars', () => {
    load('q1 q2 q3 q4', 'h1 h2', 'q1 q2 hr')
    cursor(0, 1)
    toggleSlashBeats()
    expect(slashes()).toEqual(['./..', '..', '...'])
    toggleSlashBeats()
    expect(slashes()).toEqual(['....', '..', '...'])

    startRange(0, 0, 0, 2)
    extendRange(0, 2, 0, 0)
    applyRangeAsLoop()
    toggleSlashBeats()
    expect(slashes()).toEqual(['..//', '//', '/..'])
    undoHistory.undo()
    expect(slashes()).toEqual(['....', '..', '...'])
  })
})

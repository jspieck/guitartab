// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import type { Beat } from '../src/types/song'

/** Bars: what moves with inserted bars, and fitting bars to a shorter or longer time signature. */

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
import { notificationState } from '../src/stores/notificationState'
import { recordBarEdit, undoHistory } from '../src/services/editor/editCommands'
import { clearRange } from '../src/services/editor/rangeSelection'
import { loadSongIntoEditor } from '../src/services/editor/trackLoading'
import { insertBars } from '../src/services/editor/measureStructureCommands'
import { fitBarsToTimeSignature } from '../src/services/editor/timeSignatureCommands'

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

const bars = () => Song.measures[0].map((_, blockId) => bar(blockId))
const tieOrigins = () =>
  Song.measures[0].flatMap((voices) =>
    voices[0].flatMap((b) => {
      const note = b.notes?.[0]
      return note?.tied ? [`${note.tiedTo.blockId}.${note.tiedTo.beatId}`] : []
    }),
  )

describe('inserting bars', () => {
  it('moves the ties, tempo changes and clefs behind them, and leaves those in front', () => {
    load('h1 h2', 'h2~ h3', 'h4 h5', 'h5~ h6')
    Song.measures[0][1][0][0].notes[0]!.tiedTo = { blockId: 0, beatId: 1 }
    Song.measures[0][3][0][0].notes[0]!.tiedTo = { blockId: 2, beatId: 1 }
    const tempo = (blockId: number) => ({ blockId, position: 0, bpm: 90 }) as never
    Song.measureMeta[1].automations = [tempo(1)]
    Song.measureMeta[3].automations = [tempo(3)]
    const automations = () => Song.measureMeta.flatMap((m) => (m.automations ?? []).map((a) => a.blockId))

    insertBars(2, 2)
    expect(bars()).toEqual(['h1 h2', 'h2~ h3', 'wr', 'wr', 'h4 h5', 'h5~ h6'])
    expect(tieOrigins()).toEqual(['0.1', '4.1'])
    expect(automations()).toEqual([1, 5])

    undoHistory.undo()
    expect(bars()).toEqual(['h1 h2', 'h2~ h3', 'h4 h5', 'h5~ h6'])
    expect(tieOrigins()).toEqual(['0.1', '2.1'])
    expect(automations()).toEqual([1, 3])
    undoHistory.redo()
    expect(tieOrigins()).toEqual(['0.1', '4.1'])
  })

  it('brings the cursor back when undoing takes its bar away, and ignores places that do not exist', () => {
    load('w1')
    insertBars(1, 2)
    cursor(2, 0)
    undoHistory.undo()
    expect(selectionState.cursor).toMatchObject({ blockId: 0, beatId: 0 })
    for (const [at, count] of [
      [-1, 1],
      [2, 1],
      [0, 0],
    ])
      insertBars(at, count)
    expect(bars()).toEqual(['w1'])
  })
})

describe('fitting bars to a time signature', () => {
  function fit(numerator: number, denominator: number): boolean {
    let fitted = false
    recordBarEdit('Time signature', { trackId: 0, blockIds: [0, 1, 2], allTracks: true }, () => {
      const change = Song.measureMeta.findIndex((meta, blockId) => blockId > 0 && meta.timeMeterPresent)
      for (const meta of Song.measureMeta.slice(0, change < 0 ? undefined : change))
        Object.assign(meta, { numerator, denominator })
      fitted = fitBarsToTimeSignature(0)
      return fitted
    })
    return fitted
  }

  it('cuts what no longer fits, fills gaps, and stops at the next time signature', () => {
    load('q1 q2 q3 q4', 'h1 h2', 'q1 q2 q3 q4')
    Song.measureMeta[2].timeMeterPresent = true
    cursor(0, 3)
    expect(fit(3, 4)).toBe(true)
    expect(bars()).toEqual(['q1 q2 q3', 'h1 qr', 'q1 q2 q3 q4'])
    expect(selectionState.cursor.beatId).toBeLessThan(3)
    undoHistory.undo()
    expect(bars()).toEqual(['q1 q2 q3 q4', 'h1 h2', 'q1 q2 q3 q4'])

    expect(fit(5, 4)).toBe(true)
    expect(bars()).toEqual(['q1 q2 q3 q4 qr', 'h1 h2 qr', 'q1 q2 q3 q4'])
  })

  it('is refused when it would cut a tuplet, not when a tuplet fits or goes as a whole', () => {
    load('q1 q2 q3 e3:4 e3:5 e3:6', 'w1', 'w1')
    expect(fit(7, 8)).toBe(false)
    expect(notificationState.text).toContain('Remove the tuplet')
    expect(bar()).toBe('q1 q2 q3 e3:4 e3:5 e3:6')
    expect(fit(3, 4)).toBe(true)
    expect(bar()).toBe('q1 q2 q3')
  })
})

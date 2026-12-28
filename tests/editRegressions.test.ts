// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toRaw } from 'vue'
import type { Beat } from '../src/types/song'

/**
 * Bugs found in the stability sweep of 2026-12-27: what an edit left behind outside the bar it
 * changed (tie origins, tuplet ids, other tracks, audio buses). Every test also runs the song
 * invariants after each command (tests/setup.ts).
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
import { audioGraph } from '../src/services/audio/audioGraph'
import { cloneData, executeCommand, undoHistory } from '../src/services/editor/editCommands'
import { clearRange } from '../src/services/editor/rangeSelection'
import { loadSongIntoEditor, switchTrack } from '../src/services/editor/trackLoading'
import {
  deleteBeatAtCursor,
  insertBeatAtCursor,
  setTupletAtCursor,
  toggleTieAtCursor,
} from '../src/services/editor/rhythmCommands'
import {
  addBlock,
  createNewTrack,
  insertBars,
  removeBlock,
} from '../src/services/editor/measureStructureCommands'
import { copyRange, pasteRange, splitIntoNoteValues } from '../src/services/editor/clipboard'
import { padBarWithRests } from '../src/services/editor/barFilling'
import { fitBarsToTimeSignature } from '../src/services/editor/timeSignatureCommands'
import Duration from '../src/utils/duration'
import { handleKeyDown } from '../src/services/editor/keyboardDispatch'
import { toggleDrumHit } from '../src/services/editor/drumTracks'
import { AddTrackModalHandler } from '../src/services/dialogs/addTrackModalHandler'
import { DeleteTrackModalHandler } from '../src/services/dialogs/deleteTrackModalHandler'
import { addTracksCommand } from '../src/services/trackInsertion'
import { songInvariantProblems } from '../src/utils/songInvariants'

function beat(duration: string, frets: Record<number, number> = {}, extra: Partial<Beat> = {}): Beat {
  const made = Song.defaultMeasure()
  made.duration = duration as Beat['duration']
  made.notes = Object.keys(frets).length > 0 ? new Array(6).fill(null) : []
  for (const [string, fret] of Object.entries(frets))
    made.notes[Number(string)] = { ...Song.defaultNote(), string: Number(string), fret }
  return Object.assign(made, extra)
}

const triplet = (fret: number) => [1, 2, 3].map((i) => beat('e', { 0: fret + i }, { tuplet: 3 }))

function tied(duration: string, fret: number, blockId: number, beatId: number): Beat {
  const made = beat(duration, { 0: fret })
  Object.assign(made.notes[0]!, { tied: true, tiedTo: { blockId, beatId } })
  return made
}

function load(bars: Beat[][], numerator = 4): void {
  Song.initEmptySong()
  Song.numMeasures = bars.length
  Song.measures[0].length = bars.length
  Song.measureMeta.length = bars.length
  for (const meta of Song.measureMeta) meta.numerator = numerator
  bars.forEach((beats, blockId) => {
    Song.measures[0][blockId] = [beats, [beat(numerator === 3 ? 'h' : 'w')]]
    Song.measures[0][blockId][1][0].duration = numerator === 3 ? 'hr' : 'wr'
    if (numerator === 3) Song.measures[0][blockId][1][0].dotted = true
  })
  loadSongIntoEditor(0)
  undoHistory.clear()
  clearRange()
}

const cursor = (blockId: number, beatId: number, string = 0) =>
  Object.assign(selectionState.cursor, { trackId: 0, voiceId: 0, blockId, beatId, string })
/** 'e3' = eighth in a triplet, 'qr' = quarter rest, 'q:5' = quarter on fret 5. */
const bar = (blockId: number, trackId = 0) =>
  Song.measures[trackId][blockId][0].map((b) => {
    const frets = Array.from(b.notes ?? []).flatMap((note) => (note != null ? [note.fret] : []))
    return `${b.duration}${b.tuplet ?? ''}${frets.length > 0 ? `:${frets.join(',')}` : ''}`
  })
const tieOf = (blockId: number, beatId = 0) => {
  const { tiedTo } = Song.measures[0][blockId][0][beatId].notes[0]!
  return [tiedTo.blockId, tiedTo.beatId]
}
const snapshot = () => JSON.stringify(toRaw(Song.measures))
const problems = () => songInvariantProblems(toRaw(Song) as never)

async function press(key: string): Promise<void> {
  handleKeyDown(new KeyboardEvent('keydown', { key, code: `Key${key.toUpperCase()}`, cancelable: true }))
  await vi.dynamicImportSettled()
}

beforeEach(() => {
  selectionState.hasExplicitSelection = true
})

describe('tuplet ids', () => {
  it('a new tuplet never shares its id with one of the loaded song', () => {
    load([
      [...triplet(1), ...triplet(5), beat('hr')],
      [beat('q', { 0: 9 }), beat('q', { 0: 8 }), beat('hr')],
    ])
    cursor(1, 0)
    setTupletAtCursor(3)
    cursor(1, 3)
    setTupletAtCursor(3)
    const ids = [0, 1].flatMap((block) =>
      Song.measures[0][block][0].filter((b) => b.tuplet != null).map((b) => b.tupletId),
    )
    expect(new Set(ids).size).toBe(4)
  })

  it('removing a loaded triplet keeps the ones made since, and gives it its own length', () => {
    load([
      [...triplet(1), beat('q', { 0: 9 }), beat('hr')],
      [beat('h', { 0: 9 }), beat('hr')],
    ])
    cursor(1, 0)
    setTupletAtCursor(3)
    cursor(1, 3)
    setTupletAtCursor(3)
    cursor(0, 0)
    setTupletAtCursor(3)
    expect(bar(0)).toEqual(['q:2', 'q:9', 'hr'])
    expect(problems()).toEqual([])
  })

  it('a tuplet brought back by undo can be removed again at its full length', () => {
    load([[beat('q', { 0: 5 }), beat('qr'), beat('hr')]])
    cursor(0, 0)
    setTupletAtCursor(3)
    expect(bar(0)).toEqual(['e3:5', 'er3', 'er3', 'qr', 'hr'])
    setTupletAtCursor(3)
    undoHistory.undo()
    cursor(0, 0)
    setTupletAtCursor(3)
    expect(bar(0)).toEqual(['q:5', 'qr', 'hr'])
  })

  it('makes a tuplet of a tied note whose origin was not recorded', () => {
    load([[beat('q', { 0: 5 }), beat('q', { 0: 5 }), beat('hr')]])
    Object.assign(Song.measures[0][0][0][1].notes[0]!, { tied: true, tiedTo: { blockId: -1, beatId: -1 } })
    cursor(0, 1)
    expect(setTupletAtCursor(3)).toBe(true)
    expect(bar(0)).toEqual(['q:5', 'e3:5', 'e3:5', 'e3:5', 'hr'])
    expect(problems()).toEqual([])
  })
})

describe('lengths of loaded tuplets', () => {
  const group = (count: number, duration: string, frets = 1, extra: Partial<Beat> = {}) =>
    Array.from({ length: count }, (_, i) => beat(duration, { 0: frets + i }, { tuplet: count, ...extra }))
  const remove = (beatId: number) => {
    cursor(0, beatId)
    setTupletAtCursor(Song.measures[0][0][0][beatId].tuplet!)
    return bar(0)
  }

  it('one of two triplets in a row gives back a quarter, not a half', () => {
    load([[...triplet(1), ...triplet(5), beat('hr')]])
    expect(remove(0)).toEqual(['q:2', 'e3:6', 'e3:7', 'e3:8', 'hr'])
    expect(problems()).toEqual([])
  })

  it('5- and 6-tuplets give back four of their notes', () => {
    load([[...group(6, 's'), ...group(5, 's', 8), beat('hr')]])
    expect(remove(6)).toEqual([...[1, 2, 3, 4, 5, 6].map((fret) => `s6:${fret}`), 'q:8', 'hr'])
    expect(remove(0)).toEqual(['q:1', 'q:8', 'hr'])
  })

  it('a tuplet worth a dotted note keeps its own length and the bar is filled up', () => {
    load([[...group(3, 'e', 1, { dotted: true }), beat('er'), beat('hr')]])
    expect(remove(0)).toEqual(['e:1', 'er', 'hr', 'qr'])
    expect(problems()).toEqual([])
  })
})

describe('rounding of tuplet lengths', () => {
  const sextuplet = () => {
    load([[beat('q', { 0: 1 }), beat('hr'), beat('q', { 0: 2 })]])
    cursor(0, 0)
    setTupletAtCursor(6)
  }

  it('a time signature change adds no beats to a bar that is full but for rounding', () => {
    sextuplet()
    const before = bar(0)
    expect(fitBarsToTimeSignature(0)).toBe(true)
    expect(bar(0)).toEqual(before)
  })

  it('a gap after a tuplet is one rest', () => {
    expect([15.9999999, 16, 16.0000001].map((ticks) => Duration.greatestNoteValueIn(ticks))).toEqual([
      16, 16, 16,
    ])
    expect(splitIntoNoteValues(23.9999999)).toEqual([{ noteSize: 16, dotted: true }])
    sextuplet()
    Song.measures[0][0][0].pop()
    padBarWithRests(0, 0, 0)
    expect(bar(0).slice(-2)).toEqual(['hr', 'qr'])
  })
})

describe('ties into later bars', () => {
  /** Bar 1 ends in a half note that rings on through bars 2 and 3. */
  const ringing = () => [
    [beat('q', { 1: 1 }), beat('qr'), beat('h', { 0: 5 })],
    [tied('w', 5, 0, 2)],
    [tied('w', 5, 0, 2)],
  ]

  it.each([
    ['a shorter note', () => press('e'), [0, 3]],
    ['a longer note', () => press('h'), [0, 1]],
    ['a triplet', () => setTupletAtCursor(3), [0, 4]],
  ])('follow their note when %s moves it; undo puts them back', async (_name, edit, origin) => {
    load(ringing())
    const before = snapshot()
    cursor(0, 0)
    await edit()
    expect(tieOf(1)).toEqual(origin)
    expect(problems()).toEqual([])
    const after = snapshot()
    undoHistory.undo()
    expect(snapshot()).toBe(before)
    undoHistory.redo()
    expect(snapshot()).toBe(after)
  })

  it('follow their note when a beat before it is deleted or inserted; undo puts them back', () => {
    load([[beat('q', { 1: 1 }), beat('h', { 0: 5 }), tied('q', 5, 0, 1)], [tied('w', 5, 0, 1)]])
    const before = snapshot()
    cursor(0, 0)
    deleteBeatAtCursor()
    // the bar now ends in a rest: the note after it no longer continues anything
    expect(tieOf(0, 1)).toEqual([0, 0])
    expect(Song.measures[0][1][0][0].notes[0]).toMatchObject({ fret: 5, tied: false })
    undoHistory.undo()
    expect(snapshot()).toBe(before)
    load([[beat('q', { 0: 5 }), tied('q', 5, 0, 0), beat('hr')]])
    cursor(0, 0)
    expect(insertBeatAtCursor()).toBe(true)
    expect(bar(0)[1]).toBe('q:5')
    expect(tieOf(0, 2)).toEqual([0, 1])
  })

  it('a tied note pasted after a rest is a note of its own', () => {
    load([[beat('hr'), beat('hr')], [beat('w', { 0: 7 })], [beat('h', { 0: 5 }), tied('h', 5, 2, 0)]])
    cursor(2, 1)
    copyRange()
    cursor(0, 1)
    pasteRange()
    expect(bar(0)).toEqual(['hr', 'h:5'])
    expect(Song.measures[0][0][0][1].notes[0]!.tied).toBe(false)
    expect(problems()).toEqual([])
  })

  it('un-ties a note whose origin was not recorded', () => {
    load([[beat('h', { 0: 5 }), beat('h', { 0: 5 })]])
    Object.assign(Song.measures[0][0][0][1].notes[0]!, { tied: true, tiedTo: { blockId: -1, beatId: -1 } })
    cursor(0, 1)
    toggleTieAtCursor()
    expect(bar(0)).toEqual(['h:5', 'hr'])
  })
})

describe('new bars and tracks in other time signatures', () => {
  const waltz = () =>
    load(
      [
        [beat('h', { 0: 1 }), beat('qr')],
        [beat('h', { 0: 2 }), beat('qr')],
      ],
      3,
    )

  it('a bar added to a 3/4 song is three quarters long, on every track', () => {
    waltz()
    createNewTrack(1, { name: 'Bass', channel: 33, numStrings: 4, strings: [28, 33, 38, 43] })
    addBlock()
    expect(Song.measures.map((bars) => bars[2][0].length)).toEqual([6, 6])
    expect(problems()).toEqual([])
  })

  it.each([
    [7, 16, ['er', 'er', 'er', 'sr']],
    [5, 4, new Array(10).fill('er')],
    [4, 4, new Array(8).fill('er')],
  ])('an empty bar of %i/%i is full', (numerator, denominator, durations) => {
    Song.initEmptySong()
    Object.assign(Song.measureMeta[0], { numerator, denominator })
    Song.initEmptyMeasure(0, 0, 0)
    expect(Song.measures[0][0][0].map((b) => b.duration)).toEqual(durations)
  })

  it('added and inserted bars keep the key signature', () => {
    waltz()
    for (const meta of Song.measureMeta) Object.assign(meta, { keySignature: 2, keyMinor: true })
    addBlock()
    insertBars(1, 1)
    expect(Song.measureMeta.map((meta) => [meta.keySignature, meta.keyMinor])).toEqual(
      new Array(4).fill([2, true]),
    )
  })
})

describe('tracks and the undo history', () => {
  const bass = { name: 'Bass', channel: 33, numStrings: 4, strings: [28, 33, 38, 43] }

  it('undoing "Remove bar" gives a track added since the bar too', () => {
    load([[beat('wr')], [beat('w', { 0: 1 })]])
    removeBlock()
    createNewTrack(1, bass)
    undoHistory.undo()
    expect(Song.measures.map((bars) => bars.length)).toEqual([2, 2])
    expect(bar(1)).toEqual(['w:1'])
    expect(problems()).toEqual([])
  })

  it('a track added from the dialog cannot be overwritten by a redo', () => {
    load([[beat('w', { 0: 1 })]])
    addBlock()
    undoHistory.undo()
    expect(undoHistory.canRedo()).toBe(true)
    const dialog = new AddTrackModalHandler()
    dialog.openModal()
    dialog.selectInstrument('guitar')
    expect(Song.tracks).toHaveLength(2)
    expect(undoHistory.canRedo()).toBe(false)
  })

  it('redoing added tracks puts them where they were and moves later tracks back', () => {
    load([[beat('w', { 0: 1 })]])
    const parts = {
      tracks: [{ ...cloneData(Song.tracks[0]), name: 'Jam' }],
      measures: [cloneData(Song.measures[0])],
      chords: [new Map()],
    }
    executeCommand(addTracksCommand('Add tracks', parts, 1))
    createNewTrack(2, bass)
    switchTrack(2, 0)
    undoHistory.undo()
    expect(Song.tracks.map((track) => track.name)).toEqual([Song.tracks[0].name, 'Bass'])
    switchTrack(1, 0)
    undoHistory.redo()
    expect(Song.tracks.map((track) => track.name)).toEqual([Song.tracks[0].name, 'Jam', 'Bass'])
    expect(Song.currentTrackId).toBe(2)
    expect(selectionState.cursor.trackId).toBe(2)
    expect(problems()).toEqual([])
  })

  it('changing a drum track into a guitar is undoable, together with the hits before it', () => {
    load([[beat('q', { 0: 5 }), beat('qr'), beat('hr')]])
    createNewTrack(1, { name: 'Drums', channel: 0, numStrings: 6, strings: [0, 0, 0, 0, 0, 0] })
    const first = { trackId: 1, blockId: 0, voiceId: 0, beatId: 0 }
    toggleDrumHit(first, 49, true)
    const before = snapshot()
    const drums = cloneData(Song.tracks[1])
    const dialog = new AddTrackModalHandler()
    dialog.openModal(1)
    dialog.selectInstrument('guitar')
    expect(Song.tracks[1].numStrings).toBe(6)
    expect(Song.playBackInstrument[1].instrument).not.toBe('drums')
    expect(problems()).toEqual([])
    undoHistory.undo()
    expect(cloneData(Song.tracks[1])).toEqual(drums)
    expect(Song.playBackInstrument[1].instrument).toBe('drums')
    expect(snapshot()).toBe(before)
    undoHistory.undo()
    expect(problems()).toEqual([])
    undoHistory.redo()
    undoHistory.redo()
    expect(Song.tracks[1].drumMap).toBeUndefined()
    expect(problems()).toEqual([])
  })

  it('deleting a track takes its chord library along and rebuilds the audio buses', () => {
    load([[beat('w', { 0: 1 })]])
    createNewTrack(1, bass)
    Song.addChord(0, { name: 'Am', frets: [0, 1, 2, 2, 0, -1] } as never)
    Song.addChord(1, { name: 'E5', frets: [-1, 2, 2, 0] } as never)
    const rebuilt = vi.spyOn(audioGraph, 'updateBusses')
    const dialog = new DeleteTrackModalHandler()
    dialog.openModal({ trackId: 0 })
    dialog.confirm()
    expect(Song.chordsMap.map((chords) => [...chords.keys()])).toEqual([['E5']])
    expect(rebuilt).toHaveBeenCalledWith(Song.playBackInstrument)
    expect(problems()).toEqual([])
  })
})

describe('loading a song after a longer one', () => {
  it('forgets the mixer settings of tracks the new song does not have', () => {
    load([[beat('w', { 0: 1 })]])
    createNewTrack(1, { name: 'Bass', channel: 33, numStrings: 4, strings: [28, 33, 38, 43] })
    Song.playBackInstrument[1].solo = true
    load([[beat('w', { 0: 2 })]])
    // playback plays only soloed tracks when any entry is soloed
    expect(Song.playBackInstrument.map((instrument) => instrument.solo)).toEqual([false])
  })
})

describe('inserting bars where something starts', () => {
  const meta = (blockId: number) => {
    const { numerator, denominator, timeMeterPresent, bpm } = Song.measureMeta[blockId]
    return [`${numerator}/${denominator}`, timeMeterPresent, bpm]
  }

  it('before the first bar, the new first bar takes the tempo and time signature', () => {
    load([[beat('w', { 0: 1 })], [beat('w', { 0: 2 })]])
    Object.assign(Song.measureMeta[0], { bpm: 140, timeMeterPresent: true })
    const before = JSON.stringify(Song.measureMeta)
    insertBars(0, 2)
    expect([0, 1, 2, 3].map(meta)).toEqual([
      ['4/4', true, 140],
      ['4/4', false, undefined],
      ['4/4', false, undefined],
      ['4/4', false, undefined],
    ])
    undoHistory.undo()
    expect(JSON.parse(JSON.stringify(Song.measureMeta))).toEqual(JSON.parse(before))
    undoHistory.redo()
    expect(meta(0)).toEqual(['4/4', true, 140])
  })

  it('before a time signature change, the sign goes to the new bar', () => {
    const threeFour = () => [beat('q', { 0: 1 }), beat('q', { 0: 2 }), beat('q', { 0: 3 })]
    load([threeFour(), threeFour()], 3)
    Object.assign(Song.measureMeta[0], { numerator: 6, denominator: 8 })
    Song.measureMeta[1].timeMeterPresent = true
    Song.measureMeta[1].bpm = 90
    insertBars(1, 1)
    // the tempo change stays with its own bar
    expect([1, 2].map(meta)).toEqual([
      ['3/4', true, undefined],
      ['3/4', false, 90],
    ])
    undoHistory.undo()
    expect(meta(1)).toEqual(['3/4', true, 90])
  })
})

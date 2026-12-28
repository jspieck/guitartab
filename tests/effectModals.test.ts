import { beforeEach, describe, expect, it, vi } from 'vitest'
import Song from '../src/stores/song'
import { undoHistory } from '../src/services/editor/editCommands'
import {
  ArtificialModalHandler,
  ClefModalHandler,
  DirectionModalHandler,
  GraceModalHandler,
  KeySignatureModalHandler,
  MarkerModalHandler,
  RepeatAlternativeModalHandler,
  RepetitionModalHandler,
  StrokeModalHandler,
  TempoModalHandler,
  TextModalHandler,
  TremoloPickingModalHandler,
} from '../src/services/dialogs/effectModals'
import { TimeMeterModalHandler } from '../src/services/dialogs/timeMeterModalHandler'
import { setFret } from '../src/services/editor/noteCommands'
import { AddChordModalHandler } from '../src/services/dialogs/addChordModalHandler'

// Legacy singletons that need a browser; see tests/helpers/legacyMocks.ts.
vi.mock('../src/services/audio/audioGraph', () =>
  import('./helpers/legacyMocks').then((m) => m.audioGraphModule),
)
vi.mock('../src/services/playback', () => import('./helpers/legacyMocks').then((m) => m.playbackModule))
vi.mock('../src/services/midi/liveInput', () =>
  import('./helpers/legacyMocks').then((m) => m.liveInputModule),
)
const at = { trackId: 0, blockId: 1, voiceId: 0, beatId: 0 }

describe('edit dialogs (EditModalHandler)', () => {
  beforeEach(() => {
    Song.initEmptySong()
    undoHistory.clear()
  })

  it('fills the form from the song when opened, and applies as one undo step', () => {
    Song.measures[0][1][0][0].text = 'Old'
    const text = new TextModalHandler()
    text.openModal(at)
    expect(text.form.text).toBe('Old')

    text.form.text = 'New'
    text.apply()
    expect(Song.measures[0][1][0][0].text).toBe('New')
    undoHistory.undo()
    expect(Song.measures[0][1][0][0].text).toBe('Old')
  })

  it('resets the form between openings', () => {
    const text = new TextModalHandler()
    Song.measures[0][1][0][0].text = 'Here'
    text.openModal(at)
    text.openModal({ ...at, blockId: 2 })
    expect(text.form.text).toBe('')
  })

  it('repeat endings round-trip through the bit mask; none checked removes them', () => {
    Song.measureMeta[1].repeatAlternative = 0b101
    const endings = new RepeatAlternativeModalHandler()
    endings.openModal(at)
    expect(endings.form.endings.slice(0, 3)).toEqual([true, false, true])

    endings.form.endings = endings.form.endings.map(() => false)
    endings.apply()
    expect(Song.measureMeta[1].repeatAlternative).toBeUndefined()
  })

  it('tempo is clamped and defaults to the song tempo', () => {
    Song.bpm = 120
    const tempo = new TempoModalHandler()
    tempo.openModal(at)
    expect(tempo.form.bpm).toBe(120)
    tempo.form.bpm = 5000
    tempo.apply()
    expect(Song.measureMeta[1].bpm).toBe(300)
  })

  it('a stroke on a range covers every selected bar in one step', () => {
    const beats = [1, 2].map((blockId) => ({ ...at, blockId, beat: Song.measures[0][blockId][0][0] }))
    const stroke = new StrokeModalHandler()
    stroke.openModal({ notes: [], beats, blocks: [1, 2] })
    stroke.form.strokeType = 'down'
    stroke.apply()
    expect(beats.map(({ beat }) => beat.effects.stroke?.strokeType)).toEqual(['down', 'down'])
    undoHistory.undo()
    expect(beats.map(({ beat }) => beat.effects.stroke)).toEqual([undefined, undefined])
    expect(undoHistory.canUndo()).toBe(false)
  })

  it('add chord from the toolbar puts the chord on the beat and in the library, as one undo step', () => {
    const dialog = new AddChordModalHandler()
    dialog.openModal(at)
    dialog.updateChordRoot('A')
    dialog.updateChordType('min')
    dialog.saveChord()

    expect(Song.measures[0][1][0][0].chord?.name).toBe('Amin')
    expect(Song.measures[0][1][0][0].chord?.frets).toEqual([0, 1, 2, 2, 0, 0])
    expect(Song.chordsMap[0].has('Amin')).toBe(true)
    undoHistory.undo()
    expect(Song.measures[0][1][0][0].chord).toBeUndefined()
    expect(Song.chordsMap[0].has('Amin')).toBe(false)
    expect(undoHistory.canUndo()).toBe(false)
  })

  it('editing a library chord fills the form from it', () => {
    const dialog = new AddChordModalHandler()
    dialog.openModal({ trackId: 0 })
    dialog.updateChordRoot('G')
    dialog.updateChordType('maj')
    dialog.saveChord()
    const stored = Song.chordsMap[0].get('Gmaj')!

    const editor = new AddChordModalHandler()
    editor.openModal({ trackId: 0, existingChord: stored })
    const state = editor.getModalState()
    expect(state.chordProperties.name).toBe('Gmaj')
    expect(state.chordProperties.currentNotes).toEqual([3, 2, 0, 0, 0, 3])
    // Stored frets are absolute, highest string first: G major is 3 0 0 0 2 3.
    expect(stored.frets).toEqual([3, 0, 0, 0, 2, 3])
    expect(stored.capo).toBe(1)
    expect(Song.measures[0][1][0][0].chord).toBeUndefined()
  })
})

/** Two notes in different bars, as the dialogs get them from a range selection. */
function selectedNotes() {
  setFret(0, 1, 0, 0, 2, 5, true)
  setFret(0, 2, 0, 1, 3, 7, true)
  const places = [
    { trackId: 0, blockId: 1, voiceId: 0, beatId: 0, string: 2 },
    { trackId: 0, blockId: 2, voiceId: 0, beatId: 1, string: 3 },
  ]
  return {
    notes: places.map((place) => ({ ...place, note: Song.getNote(place)! })),
    beats: places.map((place) => ({ ...place, beat: Song.getBeat(place) })),
    blocks: [1, 2],
    isVariableSet: false,
  }
}

const song = () => JSON.parse(JSON.stringify([Song.measures, Song.measureMeta, Song.tracks]))

describe('every edit dialog shows again what it wrote, and is one exact undo step', () => {
  beforeEach(() => {
    Song.initEmptySong()
    undoHistory.clear()
  })

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  type AnyHandler = { openModal: (params: any) => void; form: any; apply: () => void }
  const red = { red: 1, green: 2, blue: 3 }
  const grace = { fret: 3, duration: 'e', transition: 'hammer', setOnBeat: 'on', dead: true }
  const cases: [string, new () => AnyHandler, 'bar' | 'notes', object][] = [
    ['text', TextModalHandler, 'bar', { text: 'Let it ring' }],
    ['marker', MarkerModalHandler, 'bar', { text: 'Chorus', color: red }],
    ['repeat count', RepetitionModalHandler, 'bar', { count: 3 }],
    ['navigation signs', DirectionModalHandler, 'bar', { targets: ['Coda'], jumps: ['DaCapoAlFine'] }],
    ['tempo', TempoModalHandler, 'bar', { bpm: 77 }],
    ['key signature', KeySignatureModalHandler, 'bar', { fifths: -3, minor: true }],
    ['clef', ClefModalHandler, 'bar', { clef: 'bass' }],
    ['stroke', StrokeModalHandler, 'notes', { strokeType: 'down', strokeLength: 16 }],
    ['harmonic', ArtificialModalHandler, 'notes', { style: 'P.H.' }],
    ['grace note', GraceModalHandler, 'notes', grace],
    ['tremolo picking', TremoloPickingModalHandler, 'notes', { length: 's' }],
  ]

  it.each(cases)('%s', (_name, Handler, opensOn, values) => {
    const params = opensOn === 'bar' ? at : selectedNotes()
    const before = song()
    const handler = new Handler()
    handler.openModal(params)
    Object.assign(handler.form, values)
    handler.apply()
    const after = song()
    expect(after).not.toEqual(before)

    const reopened = new Handler()
    reopened.openModal(params)
    expect(reopened.form).toMatchObject(values)

    undoHistory.undo()
    expect(song()).toEqual(before)
    undoHistory.redo()
    expect(song()).toEqual(after)
  })

  it('the key holds up to the next key change', () => {
    Song.measureMeta[3].keySignature = 2
    const key = new KeySignatureModalHandler()
    key.openModal(at)
    Object.assign(key.form, { fifths: -99, minor: true })
    key.apply()
    expect(Song.measureMeta.slice(0, 4).map((bar) => bar.keySignature)).toEqual([0, -7, -7, 2])
    expect(Song.measureMeta[3].keyMinor).toBeUndefined()
  })

  it('nonsense in the repeat count means once, and empty signs leave nothing behind', () => {
    const repeat = new RepetitionModalHandler()
    repeat.openModal(at)
    repeat.form.count = Number.NaN
    repeat.apply()
    expect(Song.measureMeta[1].repeatClose).toBe(1)

    const signs = new DirectionModalHandler()
    signs.openModal(at)
    signs.apply()
    expect(Song.measureMeta[1]).not.toHaveProperty('directionTargets')
    expect(Song.measureMeta[1]).not.toHaveProperty('directionJumps')
  })
})

describe('the time signature dialog', () => {
  beforeEach(() => {
    Song.initEmptySong()
    undoHistory.clear()
  })
  const open = (blockId: number) => {
    const dialog = new TimeMeterModalHandler()
    dialog.openModal({ trackId: 0, voiceId: 0, blockId })
    return dialog
  }
  const signatures = () => Song.measureMeta.slice(0, 5).map((bar) => `${bar.numerator}/${bar.denominator}`)

  it('changes the bars up to the next change on every track, as one undo step', () => {
    Object.assign(Song.measureMeta[3], { timeMeterPresent: true })
    const before = song()
    const dialog = open(1)
    dialog.updateNumerator(3)
    dialog.updateDenominator(8)
    expect(dialog.handleSubmit()).toBe(true)
    expect(signatures()).toEqual(['4/4', '3/8', '3/8', '4/4', '4/4'])
    expect(Song.measureMeta[1].timeMeterPresent).toBe(true)
    expect(open(2).getModalState()).toMatchObject({ numerator: 3, denominator: 8 })
    undoHistory.undo()
    expect(song()).toEqual(before)
  })

  it('refuses to cut a tuplet and leaves the song as it was', () => {
    const triplet = [0, 1, 2].map(() => ({ ...Song.defaultMeasure(), duration: 'h' as const, tuplet: 3 }))
    Song.measures[0][1][0].splice(0, Infinity, ...triplet)
    const before = song()
    const dialog = open(1)
    dialog.updateNumerator(2)
    expect(dialog.handleSubmit()).toBe(false)
    expect(song()).toEqual(before)
    expect(undoHistory.peek()).toBeFalsy()
  })
})
